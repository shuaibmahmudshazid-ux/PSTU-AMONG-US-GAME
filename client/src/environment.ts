import * as THREE from 'three';
import { clock, daylight, moveSun, setTwilight, SKY } from './sky.ts';
import { getGatePbrKit, updateCampusEnvMap, windowGlow, nightSigns, polished } from './pbr.ts';
import { POLES } from '../../shared/roadside.ts';
import { LAMPS, NORTH_POLES } from '../../shared/campus-props.ts';
import { canvasTexture } from './textures.ts';

/** Warm campus streetlamp & landmark night-light anchors [x, y, z, color, intensity, distance]. */
const GREEN = 0x2cff62; // under the roof of Main Gate
const NIGHT_LAMPS: [number, number, number, number, number, number][] = [
  [-223.6, 5.7, 215.3, GREEN, 7, 16], [-216.2, 5.7, 216.1, GREEN, 7, 16],  // Main Gate, one over each lane
  [-229.0, 3.6, 109.6, 0xffd690, 12, 22],  // Admin Building golden porch
  [-219.0, 3.8, 108.0, 0xffe0a8, 8, 18],   // Admin courtyard & bollards
  [-354.4, 5.0, 48.4, 0xfff2dc, 12, 24],   // Obodan Chinho memorial
  [-346.5, 4.4, 68.5, 0xffe2b0, 10, 22],   // Transport Section Bus Shed north lamp
  [-346.5, 4.4, 82.0, 0xffe2b0, 10, 22],   // Transport Section Bus Shed south lamp
  [-356.0, 4.5, 86.0, 0xeef4ff, 8, 20],    // Transport Building courtyard
  [-205.5, 3.3, -36.5, 0xffe4b8, 11, 20],  // Health Care Centre porch & solar table
  [-195.2, 5.8, -56.2, 0xffe0a4, 12, 24],  // TSC entrance streetlamp
  [-204.0, 3.5, -47.0, 0xf2f4ff, 7, 16],   // TSC mural ambient lamp
  [-176.0, 4.8, -80.0, 0xffe2b0, 10, 22],  // Central Library & CSE
  [-231.0, 4.2, -94.5, 0xffe0b0, 9, 20],   // Shahid Minar
  [-126.0, 4.5, 52.0, 0xffd898, 10, 22],   // Nil Komol Bridge pavilion
  ...POLES.east.map(([x, z]): [number, number, number, number, number, number] => [x, 6.8, z, 0xffd896, 9, 22]),
  ...POLES.west.map(([x, z]): [number, number, number, number, number, number] => [x, 6.8, z, 0xffd896, 9, 22]),
  ...NORTH_POLES.map(([x, z]): [number, number, number, number, number, number] => [x, 6.8, z, 0xffd896, 8, 20]),
  ...LAMPS.map(([x, z]): [number, number, number, number, number, number] => [x, 3.0, z, 0xffe0a4, 7, 16]),
];

/** Builds ALL campus streetlamp glowing bulbs, wide atmospheric mist halos & warm ground light pools in 3 draw calls! */
function createCampusLampVisuals(): { group: THREE.Group; poolMat: THREE.MeshBasicMaterial; haloMat: THREE.ShaderMaterial } {
  const group = new THREE.Group();
  const kit = getGatePbrKit();

  // 1. Soft radial warm light-pool texture for the ground beneath every lamp across the whole campus
  const poolTex = canvasTexture(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0.0, 'rgba(255, 224, 158, 0.56)');
    grad.addColorStop(0.38, 'rgba(255, 204, 120, 0.26)');
    grad.addColorStop(0.75, 'rgba(255, 188, 96, 0.07)');
    grad.addColorStop(1.0, 'rgba(255, 180, 90, 0.0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
  });

  // Batched instanced ground pools (1 draw call for all 40+ lamps!)
  const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, NIGHT_LAMPS.length);
  pools.renderOrder = -5;
  pools.frustumCulled = false;

  // Batched instanced glowing LED lamp bulbs atop every pole (fog: false so distant campus lights shine clearly from afar!)
  const bulbGeo = new THREE.SphereGeometry(0.19, 8, 6);
  const bulbMat = kit.warmLight.clone(); bulbMat.emissiveIntensity = 1.3;
  bulbMat.fog = false;
  const poleLamps = [...POLES.east, ...POLES.west, ...NORTH_POLES];
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, poleLamps.length);
  bulbs.frustumCulled = false;

  // Batched camera-facing atmospheric glow halo sprites radiating outward around EVERY lamp & landmark light (1 draw call!)
  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uOpacity: { value: 0.85 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // Billboard quad centered at the instance's world origin
        vec3 center = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float size = length(vec3(instanceMatrix[0].xyz));
        vec4 mvCenter = viewMatrix * modelMatrix * vec4(center, 1.0);
        mvCenter.xy += position.xy * size;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        if (d > 1.0) discard;
        // Soft exponential atmospheric night-mist glow (bright warm core -> wide velvety amber aura)
        float core = exp(-d * d * 7.5);
        float aura = pow(1.0 - d, 2.4) * 0.42;
        vec3 col = mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.94, 0.78), core);
        gl_FragColor = vec4(col, (core * 0.75 + aura) * uOpacity);
      }
    `,
  });
  const haloGeo = new THREE.PlaneGeometry(1, 1);
  const halos = new THREE.InstancedMesh(haloGeo, haloMat, NIGHT_LAMPS.length);
  halos.renderOrder = 18;
  halos.frustumCulled = false;

  const m = new THREE.Matrix4();
  const tint = new THREE.Color();
  NIGHT_LAMPS.forEach(([x, y, z, color, , dist], i) => {
    const r = dist * 0.82;
    m.makeScale(r, 1, r).setPosition(x, 0.12, z); // above the grass
    pools.setMatrixAt(i, m); pools.setColorAt(i, color === GREEN ? tint.setRGB(0.1, 0.6, 0.25) : tint.setRGB(1, 1, 1));
    const hs = color === GREEN ? 0 : y > 5.0 ? 5.6 : 4.2; // the halo is warm
    m.makeScale(hs, hs, hs).setPosition(x, y > 5.0 ? 7.65 : y, z);
    halos.setMatrixAt(i, m);
  });
  pools.instanceMatrix.needsUpdate = true;
  halos.instanceMatrix.needsUpdate = true;

  poleLamps.forEach(([x, z], i) => {
    m.makeTranslation(x, 7.65, z);
    bulbs.setMatrixAt(i, m);
  });
  bulbs.instanceMatrix.needsUpdate = true;

  group.add(pools, bulbs, halos);
  group.visible = false;
  return { group, poolMat, haloMat };
}

export type TimeMode = 'auto' | 'sunrise' | 'day' | 'sunset' | 'night';
export type WeatherMode = 'auto' | 'clear' | 'snow' | 'rain';
export type ActiveTime = 'sunrise' | 'day' | 'sunset' | 'night';
export type ActiveWeather = 'clear' | 'snow' | 'rain';

/** Resolves real local clock -> sunrise / day / sunset / night. */
export function resolveTime(mode: TimeMode, now = new Date()): ActiveTime {
  if (mode !== 'auto') return mode;
  const h = now.getHours() + now.getMinutes() / 60;
  if (h >= 7.0 && h < 16.5) return 'day';
  if (h >= 5.5 && h < 7.0) return 'sunrise';
  if (h >= 16.5 && h < 18.5) return 'sunset';
  return 'night';
}

/** The lights of the campus: on in the last half hour of the sunset and at night, off from sunrise on. A sunset chosen in the settings has them on. */
export function resolveLamps(mode: TimeMode, now = new Date()): boolean {
  const time = resolveTime(mode, now);
  return time === 'night' || (time === 'sunset' && (mode !== 'auto' || now.getHours() >= 18));
}

/** Resolves real local calendar season -> Winter (Dec-Feb) snow, Monsoon (Jun-Sep) rain, else clear. */
export function resolveWeather(mode: WeatherMode, now = new Date()): ActiveWeather {
  if (mode !== 'auto') return mode;
  const m = now.getMonth(); // 0=Jan .. 11=Dec
  if (m === 11 || m === 0 || m === 1) return 'snow';
  if (m >= 5 && m <= 8) return 'rain';
  return 'clear';
}

/** Ultra-lightweight GPU-animated snowfall or rain particle volume following the camera (1 draw call, 0 CPU loop). */
function createPrecipitation(count: number, kind: 'snow' | 'rain'): THREE.Points {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 3);
  let s = kind === 'snow' ? 733 : 919;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const spanXZ = 54, spanY = 26;
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rnd() - 0.5) * spanXZ;
    pos[i * 3 + 1] = rnd() * spanY;
    pos[i * 3 + 2] = (rnd() - 0.5) * spanXZ;
    seed[i * 3] = rnd();
    seed[i * 3 + 1] = 0.65 + rnd() * 0.7;
    seed[i * 3 + 2] = rnd() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));

  const isSnow = kind === 'snow';
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: clock,
      uCam: { value: new THREE.Vector3() },
      uNight: { value: 0 },
    },
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform vec3 uCam;
      varying float vAlpha;
      void main() {
        vec3 span = vec3(54.0, 26.0, 54.0);
        vec3 p = position;
        // Continuous downward drift + gentle wind sway wrapped seamlessly around the camera!
        float fallSpeed = ${isSnow ? '2.1' : '18.5'} * aSeed.y;
        p.y -= uTime * fallSpeed;
        p.x += ${isSnow ? 'sin(uTime * 0.9 + aSeed.z) * 1.4 + uTime * 0.65' : 'uTime * 1.8'};
        p.z += ${isSnow ? 'cos(uTime * 0.75 + aSeed.z) * 1.1' : '0.0'};
        vec3 rel = mod(p - uCam + span * 0.5, span) - span * 0.5;
        vec3 worldPos = uCam + rel;
        // Keep flakes above ground y = 0.1
        worldPos.y = mod(p.y, span.y) + 0.15;
        vec4 mv = viewMatrix * vec4(worldPos, 1.0);
        float dist = max(-mv.z, 1.0);
        gl_PointSize = clamp((${isSnow ? '125.0' : '95.0'} * aSeed.y) / dist, ${isSnow ? '2.0, 9.5' : '1.5, 6.0'});
        vAlpha = smoothstep(28.0, 12.0, dist) * smoothstep(0.15, 1.6, worldPos.y);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: isSnow
      ? `
        uniform float uNight;
        varying float vAlpha;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          float soft = smoothstep(0.5, 0.08, r);
          vec3 col = mix(vec3(0.98, 0.99, 1.0), vec3(0.84, 0.92, 1.0), uNight);
          gl_FragColor = vec4(col, soft * vAlpha * 0.88);
        }
      `
      : `
        uniform float uNight;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          if (abs(uv.x) > 0.11) discard;
          float streak = (1.0 - abs(uv.y) * 2.0) * (1.0 - abs(uv.x) / 0.11);
          vec3 col = mix(vec3(0.82, 0.90, 0.98), vec3(0.55, 0.68, 0.86), uNight);
          gl_FragColor = vec4(col, streak * vAlpha * 0.48);
        }
      `,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 20;
  pts.visible = false;
  return pts;
}

/** GPU-animated atmospheric dust & fireflies: sunlit floating campus dust + low-drifting ground dust by day, glowing fireflies at night (1 draw call). */
function createAmbientParticles(count: number): THREE.Points {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 3);
  let s = 577;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const spanXZ = 46, spanY = 10;
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rnd() - 0.5) * spanXZ;
    // Concentrate ~60% of dust lower near roads & walkways (0.2..3.5m), rest drifting higher in sunlight
    const low = i % 5 < 3;
    pos[i * 3 + 1] = low ? 0.2 + rnd() * 3.4 : 0.6 + rnd() * spanY;
    pos[i * 3 + 2] = (rnd() - 0.5) * spanXZ;
    seed[i * 3] = rnd();
    seed[i * 3 + 1] = 0.55 + rnd() * 0.95;
    seed[i * 3 + 2] = rnd() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: clock,
      uCam: { value: new THREE.Vector3() },
      uNight: { value: 0 },
      uWarm: { value: 0 },
    },
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime, uNight;
      uniform vec3 uCam;
      varying float vAlpha, vPulse, vKind;
      void main() {
        vec3 span = vec3(46.0, 10.0, 46.0);
        vec3 p = position;
        float t = uTime * (0.38 + 0.32 * aSeed.y);
        p.x += sin(t + aSeed.z) * 1.9 + uTime * (0.35 + 0.25 * aSeed.x);
        p.z += cos(t * 0.8 + aSeed.z * 1.3) * 1.7 + uTime * 0.14;
        p.y += sin(t * 1.1 + aSeed.x * 6.28) * 0.55;
        vec3 rel = mod(p - uCam + span * 0.5, span) - span * 0.5;
        vec3 worldPos = uCam + rel;
        worldPos.y = mod(p.y, span.y) + 0.2;
        vec4 mv = viewMatrix * vec4(worldPos, 1.0);
        float dist = max(-mv.z, 1.0);
        // Ultra-tiny PM2.5 airborne micro-dust by day (1-2.2px specks), soft glowing fireflies at night
        float baseSz = mix(7.5 + aSeed.x * 5.5, 68.0, uNight);
        gl_PointSize = clamp((baseSz * aSeed.y) / dist, 0.8, mix(2.3, 7.5, uNight));
        vKind = aSeed.x;
        // Faint intermittent sunlit glint ("majhe majhe halka visible") for daytime dust; pulsing glow for night fireflies
        float dustGlint = pow(max(0.0, sin(uTime * 0.85 + aSeed.z * 6.0) * sin(uTime * 0.37 + aSeed.x * 11.0)), 2.8);
        float fireflyPulse = pow(0.5 + 0.5 * sin(uTime * 2.6 + aSeed.z * 5.0), 2.5);
        vPulse = mix(dustGlint, fireflyPulse, uNight);
        vAlpha = smoothstep(mix(16.0, 25.0, uNight), 4.5, dist) * smoothstep(0.18, 0.9, worldPos.y);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uNight, uWarm;
      varying float vAlpha, vPulse, vKind;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        float glow = exp(-r * r * mix(4.2, 5.2, vKind));
        vec3 dustCol = mix(vec3(0.95, 0.90, 0.78), vec3(1.0, 0.78, 0.52), uWarm);
        vec3 fireflyCol = vec3(0.88, 1.0, 0.42);
        vec3 col = mix(dustCol, fireflyCol, uNight);
        float strength = mix(0.22 + 0.10 * uWarm, 0.95, uNight);
        gl_FragColor = vec4(col, glow * vAlpha * vPulse * strength);
      }
    `,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 19;
  return pts;
}

/** Manages real-time Day / Sunset / Night lighting, sky, fog, emissive bloom boost, and Snow / Rain weather. */
export class Environment {
  timeMode: TimeMode;
  weatherMode: WeatherMode;
  activeTime: ActiveTime = 'day';
  activeWeather: ActiveWeather = 'clear';
  lampsOn = false;
  sunMoved = true; // the shadows have to be drawn again
  private lastSun = -Infinity;

  private snow: THREE.Points;
  private rain: THREE.Points;
  private motes: THREE.Points;
  private skyUniforms: Record<string, THREE.IUniform>;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private lampPool: THREE.PointLight[] = [];
  private lampVisuals: THREE.Group;
  private poolMat: THREE.MeshBasicMaterial;
  private haloMat: THREE.ShaderMaterial;
  private onModeChange?: (mode: ActiveTime) => void;
  /** Makes the shaders for the lights that are on right now, without stopping the game. */
  prepare?: () => Promise<void>;
  private lastCheck = 0;
  private lastLampX = Infinity;
  private lastLampZ = Infinity;

  constructor(
    private scene: THREE.Scene,
    private renderer: THREE.WebGLRenderer,
    sky: THREE.Mesh,
    touch: boolean,
    onModeChange?: (mode: ActiveTime) => void,
  ) {
    this.onModeChange = onModeChange;
    this.timeMode = (localStorage.getItem('pstu_time') as TimeMode) || 'auto';
    this.weatherMode = (localStorage.getItem('pstu_weather') as WeatherMode) || 'auto';
    this.skyUniforms = (sky.material as THREE.ShaderMaterial).uniforms;
    this.hemi = scene.children.find((o) => o instanceof THREE.HemisphereLight) as THREE.HemisphereLight;
    this.sun = scene.getObjectByName('sun') as THREE.DirectionalLight;

    // Static always-on glowing bulbs + atmospheric halos + warm ground pools for EVERY lamp across the entire campus (3 draw calls!)
    const vis = createCampusLampVisuals();
    this.lampVisuals = vis.group;
    this.poolMat = vis.poolMat;
    this.haloMat = vis.haloMat;
    scene.add(this.lampVisuals);

    // 5 pooled lightweight PointLights softly enhance 3D vertical surfaces near the 5 closest lamps (no flashlight effect!)
    // As many on phones: with fewer, walls and roads there were darker than on a computer.
    for (let i = 0; i < 5; i++) {
      const pl = new THREE.PointLight(0xffd898, 0, 22, 1.5);
      pl.visible = false;
      this.lampPool.push(pl);
      scene.add(pl);
    }

    this.snow = createPrecipitation(touch ? 650 : 1400, 'snow');
    this.rain = createPrecipitation(touch ? 650 : 1400, 'rain');
    this.motes = createAmbientParticles(touch ? 150 : 480);
    scene.add(this.snow, this.rain, this.motes);
    this.apply();
  }

  setTimeMode(mode: TimeMode) {
    this.timeMode = mode;
    localStorage.setItem('pstu_time', mode);
    void this.change();
  }

  setWeatherMode(mode: WeatherMode) {
    this.weatherMode = mode;
    localStorage.setItem('pstu_weather', mode);
    void this.change();
  }

  /** Every shader depends on how many lamps are on. The new ones are made first, or the game would stand still for seconds. */
  private async change() {
    const lit = resolveLamps(this.timeMode), was = this.lampPool[0].visible;
    if (this.prepare && lit !== was) {
      for (const pl of this.lampPool) pl.visible = lit;
      const ready = this.prepare();
      for (const pl of this.lampPool) pl.visible = was;
      await ready;
    }
    this.apply();
  }

  apply() {
    this.activeTime = resolveTime(this.timeMode);
    this.activeWeather = resolveWeather(this.weatherMode);
    this.lampsOn = resolveLamps(this.timeMode);

    const isNight = this.activeTime === 'night';
    const isSunset = this.activeTime === 'sunset';
    const isSunrise = this.activeTime === 'sunrise'; // cool air and shadows, soft gold only where the sun shines
    const isSnow = this.activeWeather === 'snow';
    const isRain = this.activeWeather === 'rain';

    this.turnSun();
    daylight.value = isNight ? 0.3 : isSunset || isSunrise ? 0.7 : 1;

    // 1. Sky uniforms & reflection envMap (updates all PBR windows, metals & roads in <0.5ms!)
    this.skyUniforms.nightMix.value = isNight ? 1 : 0;
    this.skyUniforms.sunsetMix.value = isSunset || isSunrise ? 1 : 0;
    setTwilight(this.skyUniforms, isSunrise);
    this.skyUniforms.overcastMix.value = isRain ? 0.85 : isSnow ? 0.55 : 0;

    // 2. Directional sun / moon & Hemisphere ambient lighting
    if (isNight) {
      this.sun.color.setHex(0x9db8e2); // soft moonlight: dark, but everything can be made out
      this.sun.intensity = 0.85;
      this.hemi.color.setHex(0x5a7299);
      this.hemi.groundColor.setHex(0x3a404c);
      this.hemi.intensity = 1.5;
      this.renderer.toneMappingExposure = 1.08;
    } else if (isSunrise) {
      this.sun.color.setHex(0xffd2a0); // first soft gold
      this.sun.intensity = 2.15;
      this.hemi.color.setHex(0xa9c4ee);
      this.hemi.groundColor.setHex(0x4b545e);
      this.hemi.intensity = 1.2;
      this.renderer.toneMappingExposure = 1.02;
    } else if (isSunset) {
      this.sun.color.setHex(0xff9b54); // warm golden sunset
      this.sun.intensity = 2.25;
      this.hemi.color.setHex(0xffb88c);
      this.hemi.groundColor.setHex(0x4a3b34);
      this.hemi.intensity = 1.15;
      this.renderer.toneMappingExposure = 1.02;
    } else {
      this.sun.color.setHex(isSnow ? 0xedf4ff : 0xfff0d0);
      this.sun.intensity = isRain ? 1.85 : isSnow ? 2.35 : 2.75;
      this.hemi.color.setHex(isSnow ? 0xdceaff : 0xd4e8ff);
      this.hemi.groundColor.setHex(isSnow ? 0x8a929a : 0x7a7652);
      this.hemi.intensity = isRain ? 1.25 : 1.45;
      this.renderer.toneMappingExposure = 1.04;
    }

    // 3. Atmospheric fog & background color (main campus lights stay visible from afar; only very distant horizon fades to soft night dark)
    const fogHex = isNight ? 0x1a2740 : isSunrise ? 0xb3bccd : isSunset ? 0xc87a58 : isRain ? 0x9aa8b4 : isSnow ? 0xcfdbe6 : SKY;
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) {
      fog.color.setHex(fogHex);
      fog.near = isNight ? 65 : isSnow || isRain ? 55 : 110;
      fog.far = isNight ? 310 : isSnow || isRain ? 340 : 560;
    }
    (this.scene.background as THREE.Color).setHex(fogHex);

    // 4. All campus lights, atmospheric halos & indoor building windows glow warmly from late sunset through night!
    const kit = getGatePbrKit();
    kit.warmLight.emissiveIntensity = isNight ? 1.7 : this.lampsOn ? 1.4 : 0; // soft: nothing may dazzle
    windowGlow.value = isNight ? 0.34 : this.lampsOn ? 0.22 : 0.0;
    for (const s of nightSigns) s.material.emissiveIntensity = isNight ? s.night : this.lampsOn ? s.dusk : s.day;
    for (const { material, day, shine } of polished) { material.roughness = isNight ? 0.75 : this.lampsOn ? 0.5 : day; material.envMapIntensity = isNight ? 0.5 : shine; }
    this.lampVisuals.visible = this.lampsOn;
    this.poolMat.opacity = isNight ? 0.6 : 0.36;
    this.haloMat.uniforms.uOpacity.value = isNight ? 0.36 : 0.22;
    for (const pl of this.lampPool) pl.visible = this.lampsOn;
    this.lastLampX = Infinity; // force immediate lamp snap on next update
    this.onModeChange?.(this.activeTime);

    // 5. Precipitation & ambient particle visibility
    this.snow.visible = isSnow;
    this.rain.visible = isRain;
    this.motes.visible = !isRain;
    (this.snow.material as THREE.ShaderMaterial).uniforms.uNight.value = isNight ? 1 : 0;
    (this.rain.material as THREE.ShaderMaterial).uniforms.uNight.value = isNight ? 1 : 0;
    const mUni = (this.motes.material as THREE.ShaderMaterial).uniforms;
    mUni.uNight.value = isNight ? 1 : 0;
    mUni.uWarm.value = isSunset || isSunrise ? 1 : 0;
  }

  /** Puts the sun (at night the moon) where the clock says. A time chosen in the settings has its own hour. */
  private turnSun(now = new Date()) {
    this.lastSun = performance.now();
    const clockHour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600, time = this.activeTime;
    const real = this.timeMode === 'auto' || resolveTime('auto', now) === time;
    moveSun(real ? clockHour : { sunrise: 6.9, day: 10, sunset: 16.9, night: 22 }[time], now, { sunrise: 11, day: 24, sunset: 11, night: 30 }[time], time === 'night', { sunrise: 1, day: 0, sunset: -1, night: 0 }[time]);
    updateCampusEnvMap(this.activeTime);
    this.sunMoved = true;
  }

  update(camera: THREE.PerspectiveCamera) {
    const camPos = camera.position;
    if (this.motes.visible) {
      (this.motes.material as THREE.ShaderMaterial).uniforms.uCam.value.copy(camPos);
    }
    if (this.activeWeather === 'snow') {
      (this.snow.material as THREE.ShaderMaterial).uniforms.uCam.value.copy(camPos);
    } else if (this.activeWeather === 'rain') {
      (this.rain.material as THREE.ShaderMaterial).uniforms.uCam.value.copy(camPos);
    }
    // Keep pooled PointLights smoothly assisting 3D walls near the closest already-lit campus lamps
    if (this.lampsOn) {
      if (Math.hypot(camPos.x - this.lastLampX, camPos.z - this.lastLampZ) > 3.0) {
        this.lastLampX = camPos.x;
        this.lastLampZ = camPos.z;
        const mult = this.activeTime === 'night' ? 0.55 : 0.3;
        const ranked = NIGHT_LAMPS
          .map((l) => ({ l, d2: (l[0] - camPos.x) ** 2 + (l[2] - camPos.z) ** 2 }))
          .sort((a, b) => a.d2 - b.d2);
        for (let i = 0; i < this.lampPool.length; i++) {
          const [lx, ly, lz, col, inten, dist] = ranked[i].l;
          const pl = this.lampPool[i];
          pl.position.set(lx, ly, lz);
          pl.color.setHex(col);
          pl.intensity = inten * mult;
          pl.distance = dist;
        }
      }
    }
    // Re-check real local clock every 30 seconds in Auto mode
    const now = performance.now();
    if (now - this.lastSun > 60_000) this.turnSun(); // a quarter of a degree
    if (this.timeMode === 'auto' && now - this.lastCheck > 30000) {
      this.lastCheck = now;
      if (resolveTime('auto') !== this.activeTime || resolveLamps('auto') !== this.lampsOn) void this.change();
    }
  }
}
