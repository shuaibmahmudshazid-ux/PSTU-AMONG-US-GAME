// The camera of the film: many slightly different pictures per frame give motion blur, depth of field and smooth
// edges at once; then glow, colour and grain.
import * as THREE from 'three';

export const W = 1920, H = 1080;
export interface Grade { exposure: number; contrast: number; saturation: number; shadow: number; light: number; vignette: number }
export interface View { from: number[]; to: number[]; fov: number; blur?: number; focus?: number; roll?: number; shake?: number }

const quad = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) => {
  const scene = new THREE.Scene(), material = new THREE.ShaderMaterial({ uniforms, fragmentShader, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', depthTest: false, depthWrite: false, blending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material); m.frustumCulled = false; scene.add(m);
  return { scene, uniforms };
};
const target = (w: number, h: number, depth = false) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
const halton = (i: number, b: number) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };

export class Lens {
  readonly camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 900);
  readonly canvas = document.createElement('canvas');
  readonly renderer: THREE.WebGLRenderer;
  readonly fx = { flash: 0, red: 0, fade: 1, split: 0 };
  private one = target(W, H, true); private sum = target(W, H); private a = target(W / 4, H / 4); private b = target(W / 4, H / 4); private c = target(W / 16, H / 16); private d = target(W / 16, H / 16);
  private add = pass('uniform sampler2D t; uniform float k; varying vec2 v; void main() { gl_FragColor = vec4(min(texture2D(t, v).rgb, vec3(12.0)) * k, 1.0); }', { t: { value: null }, k: { value: 1 } }, THREE.CustomBlending);
  private bright = pass('uniform sampler2D t; varying vec2 v; void main() { vec3 c = texture2D(t, v).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.75, 1.5, l), 1.0); }', { t: { value: null } });
  private soft = pass('uniform sampler2D t; uniform vec2 s; varying vec2 v; void main() { vec3 c = vec3(0.0); float n = 0.0; for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) / 24.0); c += texture2D(t, v + s * float(i)).rgb * w; n += w; } gl_FragColor = vec4(c / n, 1.0); }', { t: { value: null }, s: { value: new THREE.Vector2() } });
  private final = pass(`uniform sampler2D t, g1, g2; uniform float exposure, contrast, saturation, vignette, flash, red, fade, seed, split; uniform vec3 shadow, light; varying vec2 v;
    float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
    void main() {
      vec2 q = v - 0.5; vec2 o = q * dot(q, q) * (0.006 + split);
      vec3 c = vec3(texture2D(t, v + o).r, texture2D(t, v).g, texture2D(t, v - o).b);
      c += texture2D(g1, v).rgb * 0.35 + texture2D(g2, v).rgb * 0.45;
      c *= exposure;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(shadow, light, smoothstep(0.02, 0.6, l));
      c = max(mix(vec3(l), c, saturation), 0.0);
      c = pow(c / 0.18, vec3(contrast)) * 0.18;
      c = c * (1.0 + c / 6.0) / (1.0 + c * 0.75) * 1.25;
      c = mix(c, vec3(l * 1.6, l * 0.05, l * 0.03) + vec3(0.12, 0.0, 0.0), red);
      c *= 1.0 - vignette * smoothstep(0.25, 0.85, length(q * vec2(1.0, 0.8)) * 1.25);
      c = (c + flash) * fade;
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      gl_FragColor = vec4(c + (rnd(v * vec2(1920.0, 1080.0)) - 0.5) * 0.035, 1.0);
    }`, { t: { value: null }, g1: { value: null }, g2: { value: null }, exposure: { value: 1 }, contrast: { value: 1 }, saturation: { value: 1 }, vignette: { value: 0.4 }, flash: { value: 0 }, red: { value: 0 }, fade: { value: 1 }, seed: { value: 0 }, split: { value: 0 }, shadow: { value: new THREE.Color() }, light: { value: new THREE.Color() } });

  constructor() {
    this.canvas.width = W; this.canvas.height = H;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setSize(W, H, false); this.renderer.autoClear = false;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.shadowMap.autoUpdate = false;
  }

  begin() { this.renderer.setRenderTarget(this.sum); this.renderer.setClearColor(0, 1); this.renderer.clear(); }

  /** Picture i of n for one frame. */
  shoot(scene: THREE.Scene, view: View, t: number, i: number, n: number) {
    const { camera: c, renderer: r } = this, from = new THREE.Vector3(...view.from), to = new THREE.Vector3(...view.to);
    if (view.shake) { const s = view.shake; from.x += Math.sin(t * 31) * 0.03 * s; from.y += Math.sin(t * 43 + 1) * 0.03 * s; to.x += Math.sin(t * 27 + 2) * 0.05 * s; to.y += Math.sin(t * 37) * 0.05 * s; }
    const dir = to.clone().sub(from), focus = view.focus ?? dir.length(); dir.normalize();
    const right = dir.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), up = right.clone().cross(dir);
    const a = halton(i + 1, 2) * Math.PI * 2, rad = Math.sqrt(halton(i + 1, 3)) * (view.blur ?? 0), ox = Math.cos(a) * rad, oy = Math.sin(a) * rad;
    const aim = from.clone().addScaledVector(dir, focus);
    from.addScaledVector(right, ox).addScaledVector(up, oy);
    c.fov = view.fov; c.up.set(0, 1, 0); if (Math.abs(dir.y) > 0.98) c.up.set(Math.sin(view.roll ?? 0), 0, Math.cos(view.roll ?? 0));
    c.position.copy(from); c.lookAt(aim); if (view.roll && Math.abs(dir.y) <= 0.98) c.rotateZ(view.roll);
    c.setViewOffset(W, H, halton(i + 1, 5) - 0.5, halton(i + 1, 7) - 0.5, W, H); c.updateMatrixWorld();
    r.setRenderTarget(this.one); r.clear(); r.render(scene, c);
    this.add.uniforms.t.value = this.one.texture; this.add.uniforms.k.value = 1 / n;
    r.setRenderTarget(this.sum); r.render(this.add.scene, quad);
  }

  /** Blurs a and leaves the result there. */
  private glow(src: THREE.WebGLRenderTarget, a: THREE.WebGLRenderTarget, b: THREE.WebGLRenderTarget, first: boolean) {
    const r = this.renderer, s = this.soft.uniforms;
    if (first) { this.bright.uniforms.t.value = src.texture; r.setRenderTarget(a); r.render(this.bright.scene, quad); }
    for (const [from, to, x, y] of [[first ? a : src, b, 1 / a.width, 0], [b, a, 0, 1 / a.height]] as const) { s.t.value = from.texture; s.s.value.set(x, y); r.setRenderTarget(to); r.render(this.soft.scene, quad); }
  }

  develop(g: Grade, frame: number) {
    this.glow(this.sum, this.a, this.b, true); this.glow(this.a, this.c, this.d, false);
    const u = this.final.uniforms;
    Object.assign(u.t, { value: this.sum.texture }); u.g1.value = this.a.texture; u.g2.value = this.c.texture;
    u.exposure.value = g.exposure; u.contrast.value = g.contrast; u.saturation.value = g.saturation; u.vignette.value = g.vignette;
    u.shadow.value.set(g.shadow); u.light.value.set(g.light); u.seed.value = (frame % 97) * 1.37;
    for (const k of ['flash', 'red', 'fade', 'split'] as const) u[k].value = this.fx[k];
    this.renderer.setRenderTarget(null); this.renderer.render(this.final.scene, quad);
  }
}
