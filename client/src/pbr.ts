import * as THREE from 'three';
import { SUN } from './sky.ts';

// A lamp shines a few meters, but three.js works out all lamps for every pixel of the picture, also where nothing of their
// light arrives. Those are skipped here; the picture is the same. Before any shader is made.
{
  const part = 'getPointLightInfo( pointLight, geometryPosition, directLight );', [head, tail] = THREE.ShaderChunk.lights_fragment_begin.split(part);
  if (tail) THREE.ShaderChunk.lights_fragment_begin = head + part + tail.replace('RE_Direct( directLight,', 'if ( directLight.visible ) RE_Direct( directLight,');
}

/** Shared night/sunset indoor window glow strength (0 = day, 0.38 = sunset, 1.0 = night). */
export const windowGlow = { value: 0 };

/** Signs and lamps with a light of their own: how strongly they glow by day, at dusk and at night. Set by environment.ts. */
export const nightSigns: { material: THREE.MeshStandardMaterial; day: number; dusk: number; night: number }[] = [];
export function lightsUp(material: THREE.MeshStandardMaterial, day: number, dusk: number, night: number) {
  nightSigns.push({ material, day, dusk, night }); material.emissiveIntensity = day;
  return material;
}

/**
 * Gives every glowing material a shader program that no other colour of glow uses. Some phones keep the glow of the
 * last material drawn with a program: the orange of the task signs then covered the bridge, the lamp posts and walls.
 */
export function separateGlow(root: THREE.Object3D) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
      if (!m.emissive?.getHex() || Object.hasOwn(m, 'customProgramCacheKey')) continue;
      const key = `glow${m.emissive.getHexString()}*${m.emissiveIntensity}${m.onBeforeCompile}`;
      m.customProgramCacheKey = () => key;
    }
  });
}

/** Polished metal throws the moon back like a lamp. At night it is duller. */
export const polished: { material: THREE.MeshStandardMaterial; day: number; shine: number }[] = [];

/** Deterministic PRNG so procedural PBR maps look identical on every load. */
function makeRnd(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Tileable 2D value noise in [0, 1] with smooth Hermite interpolation. */
function tileNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const h = (ix: number, iy: number) => {
    const px = ((ix % period) + period) % period;
    const py = ((iy % period) + period) % period;
    const n = Math.sin(px * 127.1 + py * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Tileable multi-octave Fractional Brownian Motion (procedural FBM noise) in [0, 1]. */
export function fbm2D(x: number, y: number, period: number, octaves = 3, seed = 1): number {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(x * freq, y * freq, period * freq, seed + i * 19) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Injects lightweight Fresnel rim lighting + height-based Volumetric Fog with sun Mie scattering
 * into any MeshStandardMaterial (zero extra draw calls).
 */
export function enhanceAtmosphere(
  mat: THREE.MeshStandardMaterial,
  fresnelStrength = 0.22,
  tag = 'atmo',
): THREE.MeshStandardMaterial {
  const prevCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile?.(shader, renderer);
    shader.uniforms.uSunDir = { value: SUN };
    shader.uniforms.uFresnel = { value: fresnelStrength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAtmoWorldPos;\nvarying vec3 vAtmoWorldN;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vAtmoWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vAtmoWorldN = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;\nuniform float uFresnel;\nvarying vec3 vAtmoWorldPos;\nvarying vec3 vAtmoWorldN;')
      .replace('#include <fog_fragment>', `
        // Fresnel atmospheric rim light (sky + warm sun graze)
        vec3 atmoV = normalize(cameraPosition - vAtmoWorldPos);
        vec3 atmoN = normalize(vAtmoWorldN);
        float rim = pow(1.0 - max(dot(atmoN, atmoV), 0.0), 3.6);
        float sunSide = clamp(dot(atmoN, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 rimCol = mix(vec3(0.55, 0.72, 0.92), vec3(1.0, 0.90, 0.72), sunSide);
        gl_FragColor.rgb += rimCol * rim * uFresnel * smoothstep(220.0, 12.0, length(cameraPosition - vAtmoWorldPos));
        #ifdef USE_FOG
          // Volumetric height-attenuated fog + sun Mie scattering haze
          float vDist = vFogDepth;
          float heightFactor = exp(-max(vAtmoWorldPos.y, 0.0) * 0.032);
          float baseFog = smoothstep(fogNear, fogFar, vDist);
          float volFog = clamp(baseFog * (0.72 + 0.55 * heightFactor), 0.0, 1.0);
          vec3 viewRay = normalize(vAtmoWorldPos - cameraPosition);
          float mie = pow(max(dot(viewRay, uSunDir), 0.0), 6.0);
          float fogBright = clamp((fogColor.r + fogColor.g + fogColor.b) * 0.65, 0.0, 1.0);
          vec3 volCol = mix(fogColor, vec3(1.0, 0.92, 0.76), mie * 0.42 * fogBright);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, volCol, volFog);
        #endif
      `);
  };
  mat.customProgramCacheKey = () => `${tag}_${fresnelStrength.toFixed(2)}`;
  return mat;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** Converts a grayscale height canvas into a tangent-space normal map via Sobel filter. */
function heightToNormal(heightCanvas: HTMLCanvasElement, strength = 2.5): THREE.CanvasTexture {
  const { width: w, height: h } = heightCanvas;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [outCanvas, outCtx] = makeCanvas(w, h);
  const dst = outCtx.createImageData(w, h);
  const at = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const inv = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * w + x) * 4;
      dst.data[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      dst.data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      dst.data[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      dst.data[idx + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function finalizeColorTex(c: HTMLCanvasElement, aniso = 8): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

function finalizeDataTex(c: HTMLCanvasElement, aniso = 8): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

let envMapCache: THREE.CanvasTexture | undefined;
let envCanvasCache: HTMLCanvasElement | undefined;

/** The sun or the moon in the reflections, in the direction where it really stands. */
function paintEnvSun(g: CanvasRenderingContext2D, from: number, to: number, stops: [number, string][]) {
  const x = (Math.atan2(SUN.z, SUN.x) / (Math.PI * 2) + 0.5) * 512, y = 128 - (Math.asin(SUN.y) / Math.PI) * 256;
  for (const at of [x - 512, x, x + 512]) { // the left edge goes on at the right one
    const f = g.createRadialGradient(at, y, from, at, y, to);
    for (const [k, color] of stops) f.addColorStop(k, color);
    g.fillStyle = f;
    g.fillRect(at - to, y - to, to * 2, to * 2);
  }
}

function paintEnvCanvas(c: HTMLCanvasElement, mode: 'sunrise' | 'day' | 'sunset' | 'night') {
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  if (mode === 'night') {
    grad.addColorStop(0.0, '#1a2740');
    grad.addColorStop(0.36, '#26364f');
    grad.addColorStop(0.49, '#3a4c68');
    grad.addColorStop(0.54, '#1f2833');
    grad.addColorStop(1.0, '#12171d');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    // Warm distant campus streetlamp bokeh dots along the night horizon for realistic metallic/glass glints
    for (let x = 18; x < 512; x += 46) {
      const f = g.createRadialGradient(x, 128, 1, x, 128, 14);
      f.addColorStop(0, '#ffd89899');
      f.addColorStop(1, '#ffd89800');
      g.fillStyle = f;
      g.fillRect(x - 16, 112, 32, 32);
    }
    // Cool moon reflection
    paintEnvSun(g, 2, 28, [[0, '#dceaffcc'], [1, '#6a94d400']]);
    return;
  }
  if (mode === 'sunrise') {
    grad.addColorStop(0.0, '#3c5684');
    grad.addColorStop(0.32, '#7f9cc4');
    grad.addColorStop(0.48, '#ccd6e6');
    grad.addColorStop(0.53, '#2c343a');
    grad.addColorStop(1.0, '#1a1e22');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    paintEnvSun(g, 5, 64, [[0, '#fff0d8'], [0.3, '#ffcf9ecc'], [1, '#ffcf9e00']]);
    return;
  }
  if (mode === 'sunset') {
    grad.addColorStop(0.0, '#2c3862');
    grad.addColorStop(0.32, '#8a5862');
    grad.addColorStop(0.48, '#f08b4c');
    grad.addColorStop(0.53, '#3a2b24');
    grad.addColorStop(1.0, '#1c1816');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    paintEnvSun(g, 5, 64, [[0, '#fff2c8'], [0.3, '#ff9844cc'], [1, '#ff984400']]);
    return;
  }
  grad.addColorStop(0.0, '#4c84c8');
  grad.addColorStop(0.28, '#88b6e0');
  grad.addColorStop(0.46, '#d4e2ee');
  grad.addColorStop(0.50, '#f3dec0'); // sunlit horizon haze
  grad.addColorStop(0.55, '#3b5234'); // campus tree canopy band
  grad.addColorStop(0.72, '#5e6b48');
  grad.addColorStop(1.0, '#3a382e');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);

  const rnd = makeRnd(401);
  for (let i = 0; i < 28; i++) {
    const x = rnd() * 512, y = 24 + rnd() * 78, rx = 24 + rnd() * 48, ry = 7 + rnd() * 14;
    const f = g.createRadialGradient(x, y, 2, x, y, rx);
    f.addColorStop(0, '#ffffff66');
    f.addColorStop(1, '#ffffff00');
    g.save();
    g.translate(x, y);
    g.scale(1, ry / rx);
    g.fillStyle = f;
    g.beginPath();
    g.arc(0, 0, rx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  paintEnvSun(g, 4, 52, [[0, '#fffdf2'], [0.22, '#ffefc8cc'], [1, '#ffefc800']]);
}

let envMode = '';
const envSun = new THREE.Vector3();
/** Repaints the shared reflections for the time of day, and again whenever the sun or moon has moved on by about four degrees. */
export function updateCampusEnvMap(mode: 'sunrise' | 'day' | 'sunset' | 'night') {
  if (mode === envMode && envSun.dot(SUN) > 0.9975) return;
  envMode = mode; envSun.copy(SUN);
  const t = campusEnvMap();
  paintEnvCanvas(envCanvasCache!, mode);
  t.dispose(); // three.js keeps the reflections it once worked out from a picture until the picture is thrown away
  t.needsUpdate = true;
}

/** Equirectangular campus sky + sun + tree-line reflection map for PBR materials. */
export function campusEnvMap(): THREE.CanvasTexture {
  if (envMapCache) return envMapCache;
  const [c] = makeCanvas(512, 256);
  envCanvasCache = c;
  paintEnvCanvas(c, 'day');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return (envMapCache = t);
}

/** Builds a realistic brick PBR material (albedo + Sobel normal + roughness). One tile = 1 m x 0.6 m. */
export function makeBrickPbr(
  palette: string[],
  mortar: string,
  seed: number,
  aniso = 8,
  roughBase = 0.78,
): THREE.MeshStandardMaterial {
  const w = 256, h = 160;
  const [albedoC, ag] = makeCanvas(w, h);
  const [heightC, hg] = makeCanvas(w, h);
  const [roughC, rg] = makeCanvas(w, h);
  const rnd = makeRnd(seed);

  // Mortar base: recessed (dark height) and very rough (bright roughness)
  ag.fillStyle = mortar;
  ag.fillRect(0, 0, w, h);
  hg.fillStyle = '#282828';
  hg.fillRect(0, 0, w, h);
  rg.fillStyle = '#ececec';
  rg.fillRect(0, 0, w, h);

  const rows = 8, cols = 4, bw = w / cols, bh = h / rows, gap = 2;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (bw / 2);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + off + gap / 2;
      const y = r * bh + gap / 2;
      const rw = bw - gap, rh = bh - gap;

      // Brick albedo with subtle per-brick variation & top-edge highlight
      ag.fillStyle = palette[Math.floor(rnd() * palette.length)];
      ag.fillRect(x, y, rw, rh);
      ag.fillStyle = '#ffffff16';
      ag.fillRect(x, y, rw, 3);
      ag.fillStyle = '#0000001e';
      ag.fillRect(x, y + rh - 3, rw, 3);

      // Brick height (raised above mortar, slight variation per brick)
      const hv = 192 + Math.floor(rnd() * 44);
      hg.fillStyle = `rgb(${hv},${hv},${hv})`;
      hg.fillRect(x + 1, y + 1, rw - 2, rh - 2);
      hg.strokeStyle = '#707070';
      hg.lineWidth = 2;
      hg.strokeRect(x, y, rw, rh);

      // Brick roughness (slightly smoother than mortar)
      const rv = Math.round((roughBase + (rnd() - 0.5) * 0.14) * 255);
      rg.fillStyle = `rgb(${rv},${rv},${rv})`;
      rg.fillRect(x, y, rw, rh);
    }
  }

  // Procedural FBM weathering & baked crevice AO into mortar/brick seams
  const imgA = ag.getImageData(0, 0, w, h);
  const imgH = hg.getImageData(0, 0, w, h);
  const ad = imgA.data, hd = imgH.data;
  for (let py = 0; py < h; py += 2) {
    for (let px = 0; px < w; px += 2) {
      const n = fbm2D((px / w) * 8, (py / h) * 8, 8, 3, seed + 5);
      const grain = 0.88 + n * 0.24;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const idx = ((py + dy) * w + (px + dx)) * 4;
          // Recessed mortar gets subtle crevice AO darkening
          const ao = hd[idx] < 100 ? 0.82 : 1.0;
          ad[idx] = Math.min(255, Math.round(ad[idx] * grain * ao));
          ad[idx + 1] = Math.min(255, Math.round(ad[idx + 1] * grain * ao));
          ad[idx + 2] = Math.min(255, Math.round(ad[idx + 2] * grain * ao));
          hd[idx] = Math.min(255, Math.max(0, Math.round(hd[idx] * (0.9 + n * 0.2))));
          hd[idx + 1] = hd[idx + 2] = hd[idx];
        }
      }
    }
  }
  ag.putImageData(imgA, 0, 0);
  hg.putImageData(imgH, 0, 0);

  for (let i = 0; i < 10; i++) {
    const sx = rnd() * w, sy = rnd() * h * 0.4, sl = 70 + rnd() * 140;
    const grad = ag.createLinearGradient(0, sy, 0, sy + sl);
    grad.addColorStop(0, '#2b1e1624');
    grad.addColorStop(1, '#2b1e1600');
    ag.fillStyle = grad;
    ag.fillRect(sx, sy, 8 + rnd() * 16, sl);
  }

  const map = finalizeColorTex(albedoC, aniso);
  const normalMap = heightToNormal(heightC, 2.8);
  normalMap.anisotropy = aniso;
  const roughnessMap = finalizeDataTex(roughC, aniso);

  return enhanceAtmosphere(new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.88, 0.88),
    roughnessMap,
    roughness: 1.0,
    metalness: 0.04,
    envMap: campusEnvMap(),
    envMapIntensity: 0.38,
  }), 0.16, 'brick');
}

/** Real-photo PSTU Admin Building courtyard: red terracotta square tiles with small white diamond/square dot inlays at corners. */
export function makeAdminPlazaPbr(aniso = 8): THREE.MeshStandardMaterial {
  const S = 256;
  const [albedoC, ag] = makeCanvas(S, S);
  const [heightC, hg] = makeCanvas(S, S);
  const [roughC, rg] = makeCanvas(S, S);
  const rnd = makeRnd(77);

  ag.fillStyle = '#d4c8b8'; // pale grout
  ag.fillRect(0, 0, S, S);
  hg.fillStyle = '#383838';
  hg.fillRect(0, 0, S, S);
  rg.fillStyle = '#dcdcdc';
  rg.fillRect(0, 0, S, S);

  const n = 8, step = S / n, pad = 1.5;
  const tones = ['#c86238', '#be5a32', '#cf6b40', '#b8532c', '#c45e36'];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = i * step + pad, y = j * step + pad, sz = step - pad * 2;
      ag.fillStyle = tones[Math.floor(rnd() * tones.length)];
      ag.fillRect(x, y, sz, sz);
      // subtle terracotta texture highlight
      ag.fillStyle = '#ffffff14';
      ag.fillRect(x, y, sz, 3);

      const hv = 210 + Math.floor(rnd() * 24);
      hg.fillStyle = `rgb(${hv},${hv},${hv})`;
      hg.fillRect(x + 1, y + 1, sz - 2, sz - 2);

      const rv = 155 + Math.floor(rnd() * 35);
      rg.fillStyle = `rgb(${rv},${rv},${rv})`;
      rg.fillRect(x, y, sz, sz);
    }
  }

  // Iconic white square dot inlays at every tile intersection (matching photos/administrative-building/front.jpg!)
  const dot = 5;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const cx = i * step, cy = j * step;
      ag.fillStyle = '#f2eee6';
      ag.fillRect(cx - dot / 2, cy - dot / 2, dot, dot);
      hg.fillStyle = '#e8e8e8';
      hg.fillRect(cx - dot / 2, cy - dot / 2, dot, dot);
      rg.fillStyle = '#909090'; // slightly smoother ceramic dot
      rg.fillRect(cx - dot / 2, cy - dot / 2, dot, dot);
    }
  }

  // Fine outdoor dust grain
  for (let k = 0; k < 3200; k++) {
    const px = rnd() * S, py = rnd() * S;
    ag.fillStyle = rnd() < 0.5 ? '#00000012' : '#ffffff14';
    ag.fillRect(px, py, 2, 2);
  }

  const map = finalizeColorTex(albedoC, aniso);
  const normalMap = heightToNormal(heightC, 2.2);
  normalMap.anisotropy = aniso;
  const roughnessMap = finalizeDataTex(roughC, aniso);

  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap,
    roughness: 1.0,
    metalness: 0.05,
    envMap: campusEnvMap(),
    envMapIntensity: 0.45,
  });
}

/** Subtle micro-textured stucco / concrete plaster PBR material. */
export function makePlasterPbr(hex: number, seed = 19, aniso = 8): THREE.MeshStandardMaterial {
  const S = 256;
  const [albedoC, ag] = makeCanvas(S, S);
  const [heightC, hg] = makeCanvas(S, S);
  const rnd = makeRnd(seed);
  const col = new THREE.Color(hex);
  ag.fillStyle = `#${col.getHexString()}`;
  ag.fillRect(0, 0, S, S);
  hg.fillStyle = '#808080';
  hg.fillRect(0, 0, S, S);

  for (let i = 0; i < 4500; i++) {
    const x = rnd() * S, y = rnd() * S;
    ag.fillStyle = rnd() < 0.5 ? '#0000000f' : '#ffffff12';
    ag.fillRect(x, y, 2, 2);
    hg.fillStyle = rnd() < 0.5 ? '#666666' : '#9c9c9c';
    hg.fillRect(x, y, 2, 2);
  }
  const map = finalizeColorTex(albedoC, aniso);
  const normalMap = heightToNormal(heightC, 1.4);
  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.86,
    metalness: 0.02,
    envMap: campusEnvMap(),
    envMapIntensity: 0.28,
  });
}

/** Shared hyper-realistic architectural PBR material kit for the upgraded zone. */
export interface GatePbrKit {
  terracotta: THREE.MeshStandardMaterial;
  charcoalBrick: THREE.MeshStandardMaterial;
  granite: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  goldTrim: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  plasterCream: THREE.MeshStandardMaterial;
  plasterWhite: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  plazaTile: THREE.MeshStandardMaterial;
  warmLight: THREE.MeshStandardMaterial;
}

let kitCache: GatePbrKit | undefined;

export function getGatePbrKit(aniso = 8): GatePbrKit {
  if (kitCache) return kitCache;
  const envMap = campusEnvMap();

  const terracotta = makeBrickPbr(
    ['#b84f2b', '#ae4725', '#c15732', '#a64121', '#b54d2b'],
    '#ccb8a6',
    101,
    aniso,
    0.76,
  );
  const charcoalBrick = makeBrickPbr(
    ['#4f4440', '#463c38', '#584c47', '#3f3633', '#524743'],
    '#7c736d',
    203,
    aniso,
    0.82,
  );

  // Polished black granite with tiny mineral flecks
  const [gC, gg] = makeCanvas(256, 256);
  const grnd = makeRnd(311);
  gg.fillStyle = '#181a1e';
  gg.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    gg.fillStyle = grnd() < 0.7 ? '#2c303844' : '#6c74802c';
    gg.fillRect(grnd() * 256, grnd() * 256, 2, 2);
  }
  const granite = new THREE.MeshStandardMaterial({
    map: finalizeColorTex(gC, aniso),
    roughness: 0.22,
    metalness: 0.18,
    envMap,
    envMapIntensity: 0.95,
  });

  // Brushed golden metallic cladding (Admin Building iconic golden porch!)
  const [goldC, goldG] = makeCanvas(256, 256);
  goldG.fillStyle = '#ddb042';
  goldG.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    goldG.fillStyle = y % 4 === 0 ? '#ffffff18' : '#7a520818';
    goldG.fillRect(0, y, 256, 1);
  }
  const gold = new THREE.MeshStandardMaterial({
    map: finalizeColorTex(goldC, aniso),
    color: 0xf4cf6a,
    metalness: 0.76,
    roughness: 0.26,
    envMap,
    envMapIntensity: 1.25,
  });
  const goldTrim = new THREE.MeshStandardMaterial({
    color: 0xffdf82,
    metalness: 0.85,
    roughness: 0.18,
    envMap,
    envMapIntensity: 1.4,
  });

  // Reflective dark architectural window glass (glows softly with realistic indoor room lights at night/sunset!)
  const glass = new THREE.MeshStandardMaterial({
    color: 0x1e303a,
    metalness: 0.35,
    roughness: 0.08,
    envMap,
    envMapIntensity: 1.45,
  });
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.uWinGlow = windowGlow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWinW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWinW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWinGlow;\nvarying vec3 vWinW;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uWinGlow > 0.01) {
          vec3 cell = floor(vWinW / vec3(3.15, 3.2, 3.15));
          float h = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
          float h2 = fract(sin(dot(cell, vec3(269.5, 183.3, 191.9))) * 43758.5453);
          // ~82% of rooms lit at night with realistic warm-white / fluorescent tube-light luminosity
          if (h > 0.18) {
            float fy = fract(vWinW.y / 3.2);
            float roomGrad = 0.55 + 0.45 * smoothstep(0.25, 0.78, fy); // brighter near ceiling tube-light
            vec3 roomCol = mix(vec3(1.0, 0.76, 0.46), vec3(1.0, 0.88, 0.70), smoothstep(0.45, 0.85, h2));
            totalEmissiveRadiance += roomCol * (0.62 + 0.46 * h) * roomGrad * uWinGlow;
          }
        }`);
  };
  glass.customProgramCacheKey = () => 'archGlassLit';

  // Brushed stainless steel for gate leaves, flagpoles & frames
  const steel = new THREE.MeshStandardMaterial({
    color: 0xdce2e6,
    metalness: 0.88,
    roughness: 0.20,
    envMap,
    envMapIntensity: 1.35,
  });

  // Wrought iron / anodized aluminum window frames
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x2a2726,
    metalness: 0.55,
    roughness: 0.42,
    envMap,
    envMapIntensity: 0.7,
  });

  const plasterCream = makePlasterPbr(0xebe6dc, 41, aniso);
  const plasterWhite = makePlasterPbr(0xe8eaec, 43, aniso);
  const concrete = makePlasterPbr(0xbab4a8, 47, aniso);
  const plazaTile = makeAdminPlazaPbr(aniso);

  const warmLight = new THREE.MeshStandardMaterial({
    color: 0xfff8e2,
    emissive: 0xffd27a,
    emissiveIntensity: 2.4,
    toneMapped: false,
    roughness: 0.15,
    metalness: 0.0,
  });

  return (kitCache = {
    terracotta,
    charcoalBrick,
    granite,
    gold,
    goldTrim,
    glass,
    steel,
    darkMetal,
    plasterCream,
    plasterWhite,
    concrete,
    plazaTile,
    warmLight,
  });
}

/**
 * Generates an ultra-fast 128x128 roughness map + indoor room-light emissive mask from a painted building facade:
 * dark glass window pixels become glossy & reflective in daytime and glow with realistic room lighting at night!
 */
export function makeFacadePbrMaterial(map: THREE.CanvasTexture, isBrick: boolean): THREE.MeshStandardMaterial {
  const S = 128;
  const [c, g] = makeCanvas(S, S);
  const [ec, eg] = makeCanvas(S, S);
  g.drawImage(map.image as HTMLCanvasElement, 0, 0, S, S);
  const img = g.getImageData(0, 0, S, S);
  const eImg = eg.createImageData(S, S);
  const d = img.data, ed = eImg.data;
  for (let y = 0; y < S; y++) {
    // Subtle vertical room ceiling-light gradient (brighter near top of each window)
    const ceilingFactor = 0.65 + 0.35 * (1 - y / S);
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255;
      const lum = 0.299 * r + 0.587 * gr + 0.114 * b;
      const isGlass = lum < 0.36 && b >= r - 0.06;
      const rough = isGlass ? 28 : 216;
      d[i] = d[i + 1] = d[i + 2] = rough;
      d[i + 3] = 255;
      // Emissive window mask (white where glass is, black on brick/plaster walls)
      const em = isGlass ? Math.round(255 * ceilingFactor) : 0;
      ed[i] = ed[i + 1] = ed[i + 2] = em;
      ed[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  eg.putImageData(eImg, 0, 0);
  const roughnessMap = finalizeDataTex(c, 4);
  const emissiveMap = finalizeDataTex(ec, 4);

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map,
    bumpMap: map,
    bumpScale: isBrick ? 0.06 : 0.025,
    roughnessMap,
    roughness: 1.0,
    metalness: 0.12,
    emissive: new THREE.Color(0xffffff),
    emissiveMap,
    emissiveIntensity: 1.0,
    envMap: campusEnvMap(),
    envMapIntensity: 0.88,
  });
  // Per-room realistic night luminosity (~82% windows lit with warm-white / fluorescent tube tones, 0% in daytime!)
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWinGlow = windowGlow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWinGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 roomCell = floor(vAtmoWorldPos / vec3(3.2, 3.2, 3.2));
        float rh = fract(sin(dot(roomCell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
        float rh2 = fract(sin(dot(roomCell, vec3(269.5, 183.3, 191.9))) * 43758.5453);
        float roomOn = step(0.18, rh) * (0.62 + 0.46 * rh);
        vec3 roomTint = mix(vec3(1.0, 0.76, 0.46), vec3(1.0, 0.88, 0.70), smoothstep(0.42, 0.84, rh2));
        totalEmissiveRadiance *= roomTint * roomOn * uWinGlow;`);
  };
  return enhanceAtmosphere(mat, 0.18, isBrick ? 'facBrickLit' : 'facPlasterLit');
}
