import * as THREE from 'three';
import large from './assets/sky.webp';
import small from './assets/sky-small.webp';

/** Seconds since the start; drives water, wind, snow, and twinkling stars. */
export const clock = { value: 0 };
/** How much of the sun shines through leaves: 1 by day, little at night. */
export const daylight = { value: 1 };
export const SKY = 0xc3cfde; // haze on the horizon of the picture, also the fog colour: the ground fades into the sky
/** Towards the sun, at night towards the moon. Everything that is lit looks at this one vector, which moveSun() turns. */
export const SUN = new THREE.Vector3(-60, 110.7, 80).normalize();
const TOP = 0x5f8fc9, SUN_U = 0.595, SUN_V = 0.532; // where the sun stands in the picture: 0..1 from left to right, 0..1 from the horizon up

/**
 * Where the sun really stands over Dumki (22.5 degrees north) at an hour of the local clock; `moon`: a full moon, which
 * stands where the sun is not. x = east, y = up, z = south. `low`: never closer to the horizon than this, in degrees.
 */
export function moveSun(hour: number, day: Date, low: number, moon = false) {
  const RAD = Math.PI / 180, n = Math.floor((day.getTime() - new Date(day.getFullYear(), 0, 0).getTime()) / 864e5), b = (n - 81) * (360 / 365) * RAD;
  const tilt = 23.44 * Math.sin(b) * (moon ? -1 : 1) * RAD, drift = (9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)) / 60;
  const past = (hour + drift - (moon ? 0 : 12)) * 15 * RAD, lat = 22.46 * RAD; // angle since it stood highest
  const up = Math.sin(lat) * Math.sin(tilt) + Math.cos(lat) * Math.cos(tilt) * Math.cos(past);
  const east = -Math.cos(tilt) * Math.sin(past), north = Math.cos(lat) * Math.sin(tilt) - Math.sin(lat) * Math.cos(tilt) * Math.cos(past);
  const height = Math.max(low * RAD, Math.asin(Math.max(-1, Math.min(1, up)))), flat = Math.hypot(east, north) || 1;
  SUN.set((east / flat) * Math.cos(height), Math.sin(height), (-north / flat) * Math.cos(height));
}

/** Colours of the sky while the sun is low: near the ground, high up, around the sun, behind the far trees, and added low on the side of the sun. */
const TWILIGHT = {
  sunset: [[0.95, 0.50, 0.26], [0.24, 0.28, 0.48], [1.0, 0.68, 0.30], [0.90, 0.52, 0.30], [0, 0, 0]],
  sunrise: [[0.55, 0.62, 0.76], [0.15, 0.25, 0.47], [0.95, 0.66, 0.40], [0.56, 0.59, 0.68], [0.42, 0.13, -0.14]],
} as const;
export function setTwilight(uniforms: Record<string, THREE.IUniform>, sunrise: boolean) {
  TWILIGHT[sunrise ? 'sunrise' : 'sunset'].forEach((c, i) => (uniforms.twilight.value[i] as THREE.Vector3).fromArray(c));
}

/**
 * Dynamic sky dome: photographed CC0 daytime sky (Greg Zaal & Jarod Guest, polyhaven.com)
 * smoothly blended with golden sunset, deep starlit night + glowing moon, and winter/monsoon haze.
 */
export function createSky(phone: boolean): THREE.Mesh {
  const ready = { value: 0 }, picture: { value: THREE.Texture | null } = { value: null };
  new THREE.TextureLoader().load(phone ? small : large, (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    picture.value = t; ready.value = 1;
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      ready, picture, time: clock,
      low: { value: new THREE.Color(SKY) }, high: { value: new THREE.Color(TOP) },
      tree: { value: new THREE.Color(0x4f6b52) }, sun: { value: SUN },
      nightMix: { value: 0 }, sunsetMix: { value: 0 }, twilight: { value: TWILIGHT.sunset.map((c) => new THREE.Vector3(...c)) }, overcastMix: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }', // as far away as possible
    fragmentShader: `
      uniform float ready, time, nightMix, sunsetMix, overcastMix; uniform vec3 twilight[5];
      uniform sampler2D picture; uniform vec3 low, high, tree, sun;
      varying vec3 vDir;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float tops(vec2 c, float size) { return size * (0.35 + noise(c * 7.0) * 0.8 + noise(c * 38.0) * 0.45 + noise(c * 120.0) * 0.22); }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        // 1. Daytime sky (CC0 photo or smooth fallback gradient)
        vec3 c = mix(low, high, pow(smoothstep(0.0, 0.75, max(h, 0.0)), 0.6));
        if (ready > 0.5) {
          // The picture is turned and stretched until its sun stands where the sun stands now
          float up = asin(clamp(h, 0.0, 1.0)) / 1.5707963, at = clamp(asin(clamp(sun.y, 0.0, 1.0)) / 1.5707963, 0.2, 0.98);
          float v = up < at ? up / at * ${SUN_V} : ${SUN_V} + (up - at) / (1.0 - at) * (1.0 - ${SUN_V});
          c = texture2D(picture, vec2((atan(d.x, -d.z) - atan(sun.x, -sun.z)) / 6.2831853 + ${SUN_U}, clamp(v, 0.001, 0.999))).rgb;
        }
        c = mix(low, c, smoothstep(0.0, 0.11, h));
        c += vec3(1.0, 0.86, 0.62) * pow(max(dot(d, sun), 0.0), 40.0) * 0.14 * (1.0 - nightMix);

        // 2. Golden sunset / cool sunrise
        if (sunsetMix > 0.001) {
          vec3 sunsetCol = mix(twilight[0], twilight[1], pow(smoothstep(0.0, 0.65, max(h, 0.0)), 0.55));
          sunsetCol += twilight[2] * pow(max(dot(d, sun), 0.0), 12.0) * 0.45;
          float side = max(dot(normalize(d.xz + 1e-5), normalize(sun.xz)), 0.0);
          sunsetCol += twilight[4] * side * side * (1.0 - smoothstep(0.0, 0.42, h));
          c = mix(c, sunsetCol, sunsetMix * 0.88);
        }

        // 3. Winter / Monsoon overcast soft haze
        if (overcastMix > 0.001) {
          vec3 cloudCol = mix(vec3(0.68, 0.74, 0.80), vec3(0.11, 0.16, 0.24), nightMix);
          c = mix(c, cloudCol, overcastMix * 0.42);
        }

        // 4. Deep realistic midnight sky + twinkling stars + glowing moon!
        if (nightMix > 0.001) {
          vec3 nLow = vec3(0.042, 0.066, 0.115), nHigh = vec3(0.013, 0.024, 0.055);
          vec3 nightCol = mix(nLow, nHigh, pow(smoothstep(0.0, 0.65, max(h, 0.0)), 0.6));
          // Crisp procedural twinkling stars above horizon
          if (h > 0.04) {
            vec2 sUv = vec2(atan(d.x, d.z) * 48.0, asin(clamp(h, 0.0, 1.0)) * 48.0);
            vec2 cell = floor(sUv), f = fract(sUv) - 0.5;
            float rnd = hash(cell);
            if (rnd > 0.968) {
              float dist = length(f);
              float twinkle = 0.65 + 0.35 * sin(time * (2.0 + rnd * 5.0) + rnd * 62.0);
              float star = smoothstep(0.22, 0.02, dist) * twinkle * smoothstep(0.04, 0.18, h);
              nightCol += vec3(0.88, 0.94, 1.0) * star * 1.1;
            }
          }
          // Glowing moon disc & cool atmospheric halo
          vec3 moonDir = sun;
          float md = max(dot(d, moonDir), 0.0);
          nightCol += vec3(0.35, 0.52, 0.82) * pow(md, 18.0) * 0.22;
          nightCol += vec3(1.15, 1.18, 1.25) * smoothstep(0.9986, 0.9993, md);
          c = mix(c, nightCol, nightMix);
        }

        // Horizon silhouette tree line tinted to match time of day
        vec3 hz = mix(mix(low, twilight[3], sunsetMix * 0.7), vec3(0.04, 0.062, 0.105), nightMix);
        vec3 tr = mix(tree, vec3(0.018, 0.028, 0.042), nightMix * 0.95);
        vec2 ring = normalize(d.xz); float soft = max(fwidth(h), 0.0004);
        float far = tops(ring + 5.0, 0.026), near = tops(ring * 1.3 - 3.0, 0.017);
        c = mix(c, mix(hz, tr, 0.38), (1.0 - smoothstep(far - soft, far + soft, h)) * smoothstep(-0.002, 0.012, h));
        c = mix(c, mix(hz, tr, 0.62), (1.0 - smoothstep(near - soft, near + soft, h)) * smoothstep(-0.004, 0.009, h));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 100; // after all solid things, so that the sky is not worked out where they cover it
  mesh.frustumCulled = false;
  return mesh;
}
