import * as THREE from 'three';
import large from './assets/sky.webp';
import small from './assets/sky-small.webp';
import nightLarge from './assets/sky-night.webp';
import nightSmall from './assets/sky-night-small.webp';
import sunriseLarge from './assets/sky-sunrise.webp';
import sunriseSmall from './assets/sky-sunrise-small.webp';
import sunsetLarge from './assets/sky-sunset.webp';
import sunsetSmall from './assets/sky-sunset-small.webp';

/** Seconds since the start; drives water, wind, snow, and twinkling stars. */
export const clock = { value: 0 };
/** How much of the sun shines through leaves: 1 by day, little at night. */
export const daylight = { value: 1 };
export const SKY = 0xc3cfde; // haze on the horizon of the picture, also the fog colour: the ground fades into the sky
/** Towards the sun, at night towards the moon. Everything that is lit looks at this one vector, which moveSun() turns. */
export const SUN = new THREE.Vector3(-60, 110.7, 80).normalize();
const TOP = 0x5f8fc9, SUN_U = 0.599, SUN_V = 0.541; // where the sun stands in the picture: 0..1 from left to right, 0..1 from the horizon up
const DAWN_SUN = [0.501, 0.159], DUSK_U = 0.669; // the same in the picture of the sunrise; the sunset was taken after the sun had gone, so only the middle of its glow
const NIGHT_NORTH = 0.188; // where north is in the picture of the night, worked out from its stars (Sirius, Canopus, the Pleiades, the clouds of Magellan)

/**
 * Where the sun really stands over Dumki (22.5 degrees north) at an hour of the local clock; `moon`: a full moon, which
 * stands where the sun is not. x = east, y = up, z = south. `low`: never closer to the horizon than this, in degrees.
 * `due`: the game's sunrise stands due east (1) and its sunset due west (-1), whatever the season; only the height is the real one.
 */
export function moveSun(hour: number, day: Date, low: number, moon = false, due = 0) {
  const RAD = Math.PI / 180, n = Math.floor((day.getTime() - new Date(day.getFullYear(), 0, 0).getTime()) / 864e5), b = (n - 81) * (360 / 365) * RAD;
  const tilt = 23.44 * Math.sin(b) * (moon ? -1 : 1) * RAD, drift = (9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)) / 60;
  const past = (hour + drift - (moon ? 0 : 12)) * 15 * RAD, lat = 22.46 * RAD; // angle since it stood highest
  const up = Math.sin(lat) * Math.sin(tilt) + Math.cos(lat) * Math.cos(tilt) * Math.cos(past);
  const east = -Math.cos(tilt) * Math.sin(past), north = Math.cos(lat) * Math.sin(tilt) - Math.sin(lat) * Math.cos(tilt) * Math.cos(past);
  const height = Math.max(low * RAD, Math.asin(Math.max(-1, Math.min(1, up)))), flat = Math.hypot(east, north) || 1;
  SUN.set((due || east / flat) * Math.cos(height), Math.sin(height), due ? 0 : (-north / flat) * Math.cos(height));
}

/** Colours of the sky while the sun is low: near the ground, high up, around the sun, behind the far trees, and added low on the side of the sun. */
const TWILIGHT = {
  sunset: [[0.95, 0.50, 0.26], [0.24, 0.28, 0.48], [1.0, 0.68, 0.30], [0.90, 0.52, 0.30], [0, 0, 0]],
  sunrise: [[0.55, 0.62, 0.76], [0.15, 0.25, 0.47], [0.95, 0.66, 0.40], [0.56, 0.59, 0.68], [0.42, 0.13, -0.14]],
} as const;
export function setTwilight(uniforms: Record<string, THREE.IUniform>, sunrise: boolean) {
  uniforms.dawn.value = sunrise ? 1 : 0;
  TWILIGHT[sunrise ? 'sunrise' : 'sunset'].forEach((c, i) => (uniforms.twilight.value[i] as THREE.Vector3).fromArray(c));
}

/**
 * Dynamic sky dome: photographed CC0 daytime sky (Greg Zaal & Jarod Guest, polyhaven.com)
 * smoothly blended with a photographed sunrise (146_hdrmaps_com_free_4K.hdr) and sunset (the_sky_is_on_fire_4k.hdr, without its houses and hills), a photographed night with the Milky Way (aarfontein_night_4k.hdr) + glowing moon, and winter/monsoon haze.
 */
export function createSky(phone: boolean): THREE.Mesh {
  const ready = { value: 0 }, picture: { value: THREE.Texture | null } = { value: null };
  new THREE.TextureLoader().load(phone ? small : large, (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    picture.value = t; ready.value = 1;
  });
  const nightReady = { value: 0 }, nightPicture: { value: THREE.Texture | null } = { value: null }, nightMix = { value: 0 };
  const lowReady = { value: 0 }, lowPicture: { value: THREE.Texture | null } = { value: null }, lowSun = { value: new THREE.Vector2() }; // of the sunrise or the sunset, whichever it is now
  const sunsetMix = { value: 0 }, dawn = { value: 0 };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      ready, picture, nightReady, nightPicture, lowReady, lowPicture, lowSun, dawn, time: clock,
      low: { value: new THREE.Color(SKY) }, high: { value: new THREE.Color(TOP) },
      tree: { value: new THREE.Color(0x4f6b52) }, sun: { value: SUN },
      nightMix, sunsetMix, twilight: { value: TWILIGHT.sunset.map((c) => new THREE.Vector3(...c)) }, overcastMix: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }', // as far away as possible
    fragmentShader: `
      uniform float ready, nightReady, lowReady, time, nightMix, sunsetMix, overcastMix; uniform vec3 twilight[5]; uniform vec2 lowSun; uniform float dawn;
      uniform sampler2D picture, nightPicture, lowPicture; uniform vec3 low, high, tree, sun;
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
          if (lowReady > 0.5) { // the photographed sunrise or sunset, its sun also put where the sun stands now
            float up = asin(clamp(h, 0.0, 1.0)) / 1.5707963, at = clamp(asin(clamp(sun.y, 0.0, 1.0)) / 1.5707963, 0.06, 0.98);
            float v = up < at ? up / at * lowSun.y : lowSun.y + (up - at) / (1.0 - at) * (1.0 - lowSun.y);
            vec3 photo = texture2D(lowPicture, vec2((atan(d.x, -d.z) - atan(sun.x, -sun.z)) / 6.2831853 + lowSun.x, clamp(v, 0.001, 0.999))).rgb;
            c = mix(mix(twilight[3], photo, 0.35), photo, smoothstep(0.0, 0.07, h)); // into the haze on the horizon
            // The sun itself, exactly where light and shadows come from: burnt out in one picture, already gone in the other
            float off = degrees(acos(clamp(dot(d, sun), -1.0, 1.0))), veil = 1.0 - smoothstep(0.55, 0.85, overcastMix) * 0.85; // rain clouds cover it
            vec3 gold = mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.84, 0.56), dawn);
            c += gold * (exp(-off * off / 18.0) * 0.34 + exp(-off / 9.0) * 0.16) * veil * mix(1.0, 0.5, dawn);
            c = mix(c, vec3(3.2, 2.7, 1.9), (1.0 - smoothstep(0.7, 1.2, off)) * veil); // brighter than white, so that it stays the brightest spot
          }
        }

        // 3. Winter / Monsoon overcast soft haze
        if (overcastMix > 0.001) {
          vec3 cloudCol = mix(vec3(0.68, 0.74, 0.80), vec3(0.11, 0.16, 0.24), nightMix);
          c = mix(c, cloudCol, overcastMix * mix(0.42, 0.12 + 0.3 * smoothstep(0.55, 0.85, overcastMix), lowReady)); // snowfall leaves sunrise and sunset their gold, rain does not
        }

        // 4. Photographed night sky with the Milky Way + glowing moon
        if (nightMix > 0.001) {
          vec3 nLow = vec3(0.042, 0.066, 0.115), nHigh = vec3(0.013, 0.024, 0.055);
          vec3 nightCol = mix(nLow, nHigh, pow(smoothstep(0.0, 0.65, max(h, 0.0)), 0.6));
          if (nightReady > 0.5) {
            vec2 at = vec2(atan(d.x, -d.z) / 6.2831853 + ${NIGHT_NORTH}, clamp(asin(clamp(h, 0.0, 1.0)) / 1.5707963, 0.001, 0.999));
            vec3 photo = texture2D(nightPicture, at).rgb; photo *= photo; // saved as a square root, which keeps the dark parts smooth
            float star = smoothstep(0.12, 0.4, photo.g);
            photo *= 1.0 - star * (0.22 + 0.22 * sin(time * 2.6 + noise(at * vec2(420.0, 110.0)) * 40.0)); // twinkling
            photo += (hash(gl_FragCoord.xy * 0.013) - 0.5) * 0.0025; // no bands in the dark
            nightCol = mix(nLow, max(photo, 0.0), smoothstep(0.0, 0.12, h));
          }
          nightCol = mix(nightCol, vec3(0.030, 0.044, 0.072), smoothstep(0.55, 0.85, overcastMix) * 0.8); // rain clouds hide the stars, snowfall does not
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
  // The pictures of the night, the sunrise and the sunset are fetched when they are first needed
  const fetched = new Map<string, THREE.Texture | null>();
  const get = (url: string) => {
    if (!fetched.has(url)) {
      fetched.set(url, null);
      new THREE.TextureLoader().load(url, (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
        fetched.set(url, t);
      });
    }
    return fetched.get(url) ?? null;
  };
  mesh.onBeforeRender = () => {
    if (nightMix.value) { nightPicture.value = get(phone ? nightSmall : nightLarge); nightReady.value = nightPicture.value ? 1 : 0; }
    lowReady.value = 0;
    if (!sunsetMix.value) return;
    lowPicture.value = get(dawn.value ? (phone ? sunriseSmall : sunriseLarge) : phone ? sunsetSmall : sunsetLarge);
    lowReady.value = lowPicture.value ? 1 : 0;
    if (dawn.value) lowSun.value.fromArray(DAWN_SUN);
    else lowSun.value.set(DUSK_U, Math.min(0.98, Math.max(0.06, Math.asin(SUN.y) / (Math.PI / 2)))); // only turned, never stretched: its clouds keep their shape
  };
  mesh.renderOrder = 100; // after all solid things, so that the sky is not worked out where they cover it
  mesh.frustumCulled = false;
  return mesh;
}
