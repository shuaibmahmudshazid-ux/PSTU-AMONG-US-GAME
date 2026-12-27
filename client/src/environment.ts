import * as THREE from 'three';
import { clock, SKY } from './sky.ts';
import { getGatePbrKit, updateCampusEnvMap, windowGlow } from './pbr.ts';
import { POLES } from '../../shared/roadside.ts';
import { LAMPS, NORTH_POLES } from '../../shared/campus-props.ts';
import { canvasTexture } from './textures.ts';

/** Warm campus streetlamp & landmark night-light anchors [x, y, z, color, intensity, distance]. */
const NIGHT_LAMPS: [number, number, number, number, number, number][] = [
  [-219.8, 5.6, 215.5, 0xffd28e, 10, 22],  // Main Gate beam downlights
  [-229.0, 3.6, 109.6, 0xffd690, 12, 22],  // Admin Building golden porch
  [-219.0, 3.8, 108.0, 0xffe0a8, 8, 18],   // Admin courtyard & bollards
  [-354.4, 3.6, 48.4, 0xfff2dc, 10, 20],   // Obodan Chinho memorial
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
  const bulbMat = kit.warmLight.clone();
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
  NIGHT_LAMPS.forEach(([x, y, z, , , dist], i) => {
    const r = dist * 0.82;
    m.makeScale(r, 1, r).setPosition(x, 0.045, z);
    pools.setMatrixAt(i, m);
    const hs = y > 5.0 ? 5.6 : 4.2;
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

export type TimeMode = 'auto' | 'day' | 'sunset' | 'night';
export type WeatherMode = 'auto' | 'clear' | 'snow' | 'rain';
export type ActiveTime = 'day' | 'sunset' | 'night';
export type ActiveWeather = 'clear' | 'snow' | 'rain';

/** Resolves real local clock -> day / sunset / night. */
export function resolveTime(mode: TimeMode, now = new Date()): ActiveTime {
  if (mode !== 'auto') return mode;
  const h = now.getHours() + now.getMinutes() / 60;
  if (h >= 7.0 && h < 16.5) return 'day';
  if ((h >= 5.5 && h < 7.0) || (h >= 16.5 && h < 18.5)) return 'sunset';
  return 'night';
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

/** Manages real-time Day / Sunset / Night lighting, sky, fog, emissive bloom boost, and Snow / Rain weather. */
export class Environment {
  timeMode: TimeMode;
  weatherMode: WeatherMode;
  activeTime: ActiveTime = 'day';
  activeWeather: ActiveWeather = 'clear';

  private snow: THREE.Points;
  private rain: THREE.Points;
  private skyUniforms: Record<string, THREE.IUniform>;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private lampPool: THREE.PointLight[] = [];
  private activeLampCount = 0;
  private bloomEnabled = false;
  private lampVisuals: THREE.Group;
  private poolMat: THREE.MeshBasicMaterial;
  private haloMat: THREE.ShaderMaterial;
  private onModeChange?: (mode: ActiveTime) => void;
  private lastCheck = 0;
  private lastLampX = Infinity;
  private lastLampZ = Infinity;
  private topIdx: number[] = [];
  private topDist: number[] = [];

  constructor(
    private scene: THREE.Scene,
    private renderer: THREE.WebGLRenderer,
    sky: THREE.Mesh,
    maxPointLights: number,
    precipCount: number,
    bloomEnabled: boolean,
    onModeChange?: (mode: ActiveTime) => void,
  ) {
    this.onModeChange = onModeChange;
    this.bloomEnabled = bloomEnabled;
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

    // Fixed small PointLight pool kept permanently visible (intensity=0 in daytime) so shaders NEVER recompile on Day/Night switch!
    const poolCount = Math.min(3, Math.max(0, maxPointLights));
    this.activeLampCount = poolCount;
    for (let i = 0; i < poolCount; i++) {
      const pl = new THREE.PointLight(0xffd898, 0, 22, 1.5);
      pl.visible = true;
      this.lampPool.push(pl);
      scene.add(pl);
    }

    this.snow = createPrecipitation(1000, 'snow');
    this.rain = createPrecipitation(1000, 'rain');
    this.snow.geometry.setDrawRange(0, Math.min(1000, precipCount));
    this.rain.geometry.setDrawRange(0, Math.min(1000, precipCount));
    scene.add(this.snow, this.rain);
    this.apply();
  }

  get weatherObjects(): THREE.Object3D[] {
    return [this.snow, this.rain];
  }

  /** Updates quality-driven budgets at runtime without triggering shader recompiles. */
  setQuality(maxPointLights: number, precipCount: number, bloomEnabled: boolean) {
    this.activeLampCount = Math.min(this.lampPool.length, Math.max(0, maxPointLights));
    this.bloomEnabled = bloomEnabled;
    this.snow.geometry.setDrawRange(0, Math.min(1000, precipCount));
    this.rain.geometry.setDrawRange(0, Math.min(1000, precipCount));
    for (let i = this.activeLampCount; i < this.lampPool.length; i++) {
      this.lampPool[i].intensity = 0;
    }
    this.lastLampX = Infinity;
    this.apply();
  }

  setTimeMode(mode: TimeMode) {
    this.timeMode = mode;
    localStorage.setItem('pstu_time', mode);
    this.apply();
  }

  setWeatherMode(mode: WeatherMode) {
    this.weatherMode = mode;
    localStorage.setItem('pstu_weather', mode);
    this.apply();
  }

  apply() {
    this.activeTime = resolveTime(this.timeMode);
    this.activeWeather = resolveWeather(this.weatherMode);

    const isNight = this.activeTime === 'night';
    const isSunset = this.activeTime === 'sunset';
    const isSnow = this.activeWeather === 'snow';
    const isRain = this.activeWeather === 'rain';

    // 1. Sky uniforms & reflection envMap (updates all PBR windows, metals & roads in <0.5ms!)
    this.skyUniforms.nightMix.value = isNight ? 1 : 0;
    this.skyUniforms.sunsetMix.value = isSunset ? 1 : 0;
    this.skyUniforms.overcastMix.value = isRain ? 0.85 : isSnow ? 0.55 : 0;
    updateCampusEnvMap(this.activeTime);

    // 2. Directional sun / moon & Hemisphere ambient lighting
    if (isNight) {
      this.sun.color.setHex(0x7ca2dc); // clear moonlight
      this.sun.intensity = 0.58;
      this.hemi.color.setHex(0x2c3f5e);
      this.hemi.groundColor.setHex(0x181c24);
      this.hemi.intensity = 0.64;
      this.renderer.toneMappingExposure = 1.0;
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
    const fogHex = isNight ? 0x0c1524 : isSunset ? 0xc87a58 : isRain ? 0x9aa8b4 : isSnow ? 0xcfdbe6 : SKY;
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) {
      fog.color.setHex(fogHex);
      fog.near = isNight ? 65 : isSnow || isRain ? 55 : 110;
      fog.far = isNight ? 310 : isSnow || isRain ? 340 : 560;
    }
    (this.scene.background as THREE.Color).setHex(fogHex);

    // 4. All campus lights, atmospheric halos & indoor building windows glow warmly from sunset through night!
    const kit = getGatePbrKit();
    kit.warmLight.emissiveIntensity = isNight ? 5.2 : isSunset ? 3.6 : 2.2;
    windowGlow.value = isNight ? 1.0 : isSunset ? 0.38 : 0.0;
    const useLamps = isNight || isSunset;
    this.lampVisuals.visible = useLamps;
    // Slightly enrich additive halos & ground pools when post-process Bloom is off so Low/Medium still glows warmly!
    const haloBoost = this.bloomEnabled ? 1.0 : 1.2;
    this.poolMat.opacity = isNight ? Math.min(1, 0.92 * haloBoost) : 0.50;
    this.haloMat.uniforms.uOpacity.value = isNight ? Math.min(1, 0.86 * haloBoost) : 0.44;
    if (!useLamps) {
      for (const pl of this.lampPool) pl.intensity = 0;
    }
    this.lastLampX = Infinity; // force immediate lamp snap on next update
    this.onModeChange?.(this.activeTime);

    // 5. Precipitation visibility
    this.snow.visible = isSnow;
    this.rain.visible = isRain;
    (this.snow.material as THREE.ShaderMaterial).uniforms.uNight.value = isNight ? 1 : 0;
    (this.rain.material as THREE.ShaderMaterial).uniforms.uNight.value = isNight ? 1 : 0;
  }

  update(camera: THREE.PerspectiveCamera, topView: boolean) {
    const camPos = camera.position;
    if (this.activeWeather === 'snow') {
      this.snow.visible = !topView;
      (this.snow.material as THREE.ShaderMaterial).uniforms.uCam.value.copy(camPos);
    } else if (this.activeWeather === 'rain') {
      this.rain.visible = !topView;
      (this.rain.material as THREE.ShaderMaterial).uniforms.uCam.value.copy(camPos);
    }
    // Keep pooled PointLights smoothly assisting 3D walls near the closest already-lit campus lamps (zero allocations!)
    const k = this.activeLampCount;
    if (k > 0 && this.activeTime !== 'day' && !topView) {
      if (Math.hypot(camPos.x - this.lastLampX, camPos.z - this.lastLampZ) > 3.5) {
        this.lastLampX = camPos.x;
        this.lastLampZ = camPos.z;
        const mult = this.activeTime === 'night' ? 1.0 : 0.45;
        this.topIdx.length = k;
        this.topDist.length = k;
        for (let i = 0; i < k; i++) { this.topIdx[i] = -1; this.topDist[i] = Infinity; }
        for (let i = 0; i < NIGHT_LAMPS.length; i++) {
          const l = NIGHT_LAMPS[i];
          const dx = l[0] - camPos.x, dz = l[2] - camPos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 >= this.topDist[k - 1]) continue;
          let slot = k - 1;
          while (slot > 0 && d2 < this.topDist[slot - 1]) {
            this.topDist[slot] = this.topDist[slot - 1];
            this.topIdx[slot] = this.topIdx[slot - 1];
            slot--;
          }
          this.topDist[slot] = d2;
          this.topIdx[slot] = i;
        }
        for (let i = 0; i < k; i++) {
          const idx = this.topIdx[i];
          if (idx < 0) continue;
          const [lx, ly, lz, col, inten, dist] = NIGHT_LAMPS[idx];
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
    if (this.timeMode === 'auto' && now - this.lastCheck > 30000) {
      this.lastCheck = now;
      if (resolveTime('auto') !== this.activeTime) this.apply();
    }
  }
}
