import * as THREE from 'three';
import large from './assets/sky.webp';
import small from './assets/sky-small.webp';

/** Seconds since the start; drives water and wind. */
export const clock = { value: 0 };
export const SKY = 0xc3cfde; // haze on the horizon of the picture, also the fog colour: the ground fades into the sky
export const SUN = new THREE.Vector3(-60, 110.7, 80).normalize(); // as high as in the picture
const TOP = 0x5f8fc9, SUN_U = 0.595; // where the sun stands in the picture, 0..1 from left to right

/**
 * A photographed sky all around, turned so that its sun shines from where the shadows say. The picture is the upper half
 * of "Kloofendal 48d Partly Cloudy (Pure Sky)" by Greg Zaal and Jarod Guest, polyhaven.com, CC0 (free for any use).
 */
export function createSky(phone: boolean): THREE.Mesh {
  const ready = { value: 0 }, picture: { value: THREE.Texture | null } = { value: null };
  new THREE.TextureLoader().load(phone ? small : large, (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; // no seam behind the player
    picture.value = t; ready.value = 1;
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      ready, picture, turn: { value: SUN_U - Math.atan2(SUN.x, -SUN.z) / (Math.PI * 2) },
      low: { value: new THREE.Color(SKY) }, high: { value: new THREE.Color(TOP) }, tree: { value: new THREE.Color(0x4f6b52) }, sun: { value: SUN },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float ready, turn; uniform sampler2D picture; uniform vec3 low, high, tree, sun; varying vec3 vDir;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      // Tops of far trees: groups, single trees, leaves. Taken on a circle, so the line closes behind you.
      float tops(vec2 c, float size) { return size * (0.35 + noise(c * 7.0) * 0.8 + noise(c * 38.0) * 0.45 + noise(c * 120.0) * 0.22); }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 c = mix(low, high, pow(smoothstep(0.0, 0.75, h), 0.6));
        if (ready > 0.5) c = texture2D(picture, vec2(atan(d.x, -d.z) / 6.2831853 + turn, clamp(asin(clamp(h, 0.0, 1.0)) / 1.5707963, 0.001, 0.999))).rgb;
        c = mix(low, c, smoothstep(0.0, 0.11, h));
        c += vec3(1.0, 0.86, 0.62) * pow(max(dot(d, sun), 0.0), 40.0) * 0.12;
        // Two rows of trees on the horizon, the farther one paler, both standing in the haze.
        vec2 ring = normalize(d.xz); float soft = max(fwidth(h), 0.0004);
        float far = tops(ring + 5.0, 0.026), near = tops(ring * 1.3 - 3.0, 0.017);
        c = mix(c, mix(low, tree, 0.38), (1.0 - smoothstep(far - soft, far + soft, h)) * smoothstep(-0.002, 0.012, h));
        c = mix(c, mix(low, tree, 0.62), (1.0 - smoothstep(near - soft, near + soft, h)) * smoothstep(-0.004, 0.009, h));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  return mesh;
}
