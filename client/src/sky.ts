import * as THREE from 'three';

/** Seconds since the start; drives water, clouds and wind. */
export const clock = { value: 0 };
export const SKY = 0xcfe2ea; // horizon, also the fog colour
export const SUN = new THREE.Vector3(-60, 95, 80).normalize();
const TOP = 0x4f93cf;

export function createSky(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { time: clock, low: { value: new THREE.Color(SKY) }, high: { value: new THREE.Color(TOP) }, sun: { value: SUN } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float time; uniform vec3 low, high, sun; varying vec3 vDir;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 c = mix(low, high, pow(smoothstep(0.0, 0.75, h), 0.6));
        vec2 p = d.xz / (h + 0.18) * 1.3 + time * 0.006;
        float n = noise(p) * 0.5 + noise(p * 2.1 + 3.7) * 0.28 + noise(p * 4.3 + 9.1) * 0.14 + noise(p * 8.7) * 0.08;
        float cloud = smoothstep(0.5, 0.78, n) * smoothstep(0.03, 0.25, h);
        c = mix(c, mix(vec3(0.78, 0.83, 0.88), vec3(1.0), smoothstep(0.55, 0.85, n)), cloud * 0.85);
        float s = max(dot(d, sun), 0.0);
        c += vec3(1.0, 0.86, 0.62) * (pow(s, 900.0) * 2.0 + pow(s, 24.0) * 0.18);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  return mesh;
}
