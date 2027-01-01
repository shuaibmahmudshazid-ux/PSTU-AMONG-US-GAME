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
        // Subtle outdoor ground-level dust & dry-earth settling on lower walls/bases (y = 0..1.25m, organic uneven height)
        vec3 atmoN = normalize(vAtmoWorldN);
        float wallFace = 1.0 - abs(atmoN.y);
        if (wallFace > 0.2 && vAtmoWorldPos.y > 0.0 && vAtmoWorldPos.y < 1.35) {
          float dNoise = 0.5 + 0.3 * sin(vAtmoWorldPos.x * 1.7 + vAtmoWorldPos.z * 2.1) + 0.2 * sin(vAtmoWorldPos.x * 5.3 - vAtmoWorldPos.z * 4.7);
          float dustBand = (1.0 - smoothstep(0.05, 0.75 + dNoise * 0.55, vAtmoWorldPos.y)) * wallFace;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.46, 0.41, 0.32), dustBand * 0.22);
        }
        // Fresnel atmospheric rim light (sky + warm sun graze)
        vec3 atmoV = normalize(cameraPosition - vAtmoWorldPos);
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

/**
 * Adds GPU Parallax Occlusion Mapping (5-step steep parallax relief + linear refinement) to any MeshStandardMaterial.
 * Gives brick walls, courtyard tiles, building surfaces & roads true 3D extruded depth relief with ZERO extra triangles
 * and automatically fades out past 34m so far geometry costs 0ms.
 */
export function enableParallaxRelief(
  mat: THREE.MeshStandardMaterial,
  heightMap: THREE.Texture,
  depth = 0.02,
  tag = 'pom',
): THREE.MeshStandardMaterial {
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile?.(shader, renderer);
    shader.uniforms.uPomHeight = { value: heightMap };
    shader.uniforms.uPomDepth = { value: depth };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPomWorldPos;\nvarying vec3 vPomWorldN;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vPomWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vPomWorldN = normalize(mat3(modelMatrix) * objectNormal);`);
    const mapFrag = THREE.ShaderChunk.map_fragment.replace(/vMapUv/g, '(vMapUv + pomDelta)');
    const roughFrag = THREE.ShaderChunk.roughnessmap_fragment.replace(/vRoughnessMapUv/g, '(vRoughnessMapUv + pomDelta)');
    const normFrag = THREE.ShaderChunk.normal_fragment_maps.replace(/vNormalMapUv/g, '(vNormalMapUv + pomDelta)');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uPomHeight;
        uniform float uPomDepth;
        varying vec3 vPomWorldPos;
        varying vec3 vPomWorldN;

        vec3 computePom(vec2 uv, vec3 wPos, vec3 wN) {
          float dist = length(cameraPosition - wPos);
          if (dist > 34.0 || uPomDepth <= 0.0001) return vec3(0.0, 0.0, 1.0);
          float fade = 1.0 - smoothstep(18.0, 34.0, dist);
          vec3 dp1 = dFdx(wPos);
          vec3 dp2 = dFdy(wPos);
          vec2 duv1 = dFdx(uv);
          vec2 duv2 = dFdy(uv);
          float det = duv1.x * duv2.y - duv1.y * duv2.x;
          if (abs(det) < 1e-7) return vec3(0.0, 0.0, 1.0);
          float invDet = 1.0 / det;
          vec3 T = normalize((dp1 * duv2.y - dp2 * duv1.y) * invDet);
          vec3 B = normalize((-dp1 * duv2.x + dp2 * duv1.x) * invDet);
          vec3 V = normalize(cameraPosition - wPos);
          vec3 viewTS = vec3(dot(V, T), dot(V, B), dot(V, wN));
          float nz = max(abs(viewTS.z), 0.38);
          vec2 p = (viewTS.xy / nz) * (uPomDepth * fade);
          const float STEPS = 7.0;
          float layerDepth = 1.0 / STEPS;
          vec2 stepUv = p / STEPS;
          vec2 curUv = uv;
          float curLayer = 0.0;
          float curH = 1.0 - texture2D(uPomHeight, curUv).g;
          for (int i = 0; i < 7; i++) {
            if (curLayer >= curH) break;
            curUv -= stepUv;
            curH = 1.0 - texture2D(uPomHeight, curUv).g;
            curLayer += layerDepth;
          }
          vec2 prevUv = curUv + stepUv;
          float afterD = curH - curLayer;
          float beforeD = (1.0 - texture2D(uPomHeight, prevUv).g) - (curLayer - layerDepth);
          float weight = clamp(afterD / (afterD - beforeD + 1e-5), 0.0, 1.0);
          vec2 finalUv = mix(curUv, prevUv, weight);
          float depthVal = 1.0 - texture2D(uPomHeight, finalUv).g;
          // Subtle self-occlusion darkening inside deep recessed mortar / cracks / gravel crevices
          float ao = 1.0 - depthVal * 0.24 * fade;
          return vec3(finalUv - uv, ao);
        }`)
      .replace('#include <map_fragment>', `
        vec3 pomRes = vec3(0.0, 0.0, 1.0);
        #ifdef USE_MAP
          pomRes = computePom(vMapUv, vPomWorldPos, normalize(vPomWorldN));
        #endif
        vec2 pomDelta = pomRes.xy;
        ${mapFrag}
        diffuseColor.rgb *= pomRes.z;`)
      .replace('#include <roughnessmap_fragment>', roughFrag)
      .replace('#include <normal_fragment_maps>', normFrag);
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : 'std'}_${tag}_${depth.toFixed(3)}`;
  return mat;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** Converts a grayscale height canvas into a tangent-space normal map via Sobel filter. */
export function heightToNormal(heightCanvas: HTMLCanvasElement, strength = 2.5): THREE.CanvasTexture {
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
let pmremGen: THREE.PMREMGenerator | undefined;
let pmremTarget: THREE.WebGLRenderTarget | undefined;
let hdriScene: THREE.Scene | undefined;

/** Binds a PMREM-prefiltered HDRI environment map to `scene.environment` for physically accurate IBL & reflections. */
export function initSceneHdri(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  hdriScene = scene;
  pmremGen = new THREE.PMREMGenerator(renderer);
  pmremGen.compileEquirectangularShader();
  rebuildPmrem();
}

function rebuildPmrem() {
  if (!pmremGen || !hdriScene) return;
  const prev = pmremTarget;
  pmremTarget = pmremGen.fromEquirectangular(campusEnvMap());
  hdriScene.environment = pmremTarget.texture;
  prev?.dispose();
}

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
  if (hdriScene) {
    hdriScene.environmentIntensity = mode === 'night' ? 0.35 : mode === 'sunset' || mode === 'sunrise' ? 0.72 : 0.62;
    rebuildPmrem();
  }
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
      const hv = 196 + Math.floor(rnd() * 48);
      hg.fillStyle = `rgb(${hv},${hv},${hv})`;
      hg.fillRect(x + 1, y + 1, rw - 2, rh - 2);
      hg.strokeStyle = '#505050';
      hg.lineWidth = 2.5;
      hg.strokeRect(x, y, rw, rh);

      // High-contrast roughness: baked clay bricks catch subtle sunlight (0.50..0.74) while mortar stays chalky matte (0.96)
      const rv = Math.round(THREE.MathUtils.clamp(roughBase - 0.22 + (rnd() - 0.5) * 0.22, 0.44, 0.78) * 255);
      rg.fillStyle = `rgb(${rv},${rv},${rv})`;
      rg.fillRect(x + 1, y + 1, rw - 2, rh - 2);
    }
  }

  // Procedural FBM clay grit, surface pores, weathering & baked crevice AO into mortar/brick seams
  const imgA = ag.getImageData(0, 0, w, h);
  const imgH = hg.getImageData(0, 0, w, h);
  const imgR = rg.getImageData(0, 0, w, h);
  const ad = imgA.data, hd = imgH.data, rd = imgR.data;
  for (let py = 0; py < h; py += 2) {
    for (let px = 0; px < w; px += 2) {
      const n = fbm2D((px / w) * 8, (py / h) * 8, 8, 3, seed + 5);
      const grit = fbm2D((px / w) * 28, (py / h) * 28, 28, 2, seed + 31);
      const grain = 0.84 + n * 0.22 + (grit - 0.5) * 0.16;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const idx = ((py + dy) * w + (px + dx)) * 4;
          const isMortar = hd[idx] < 100;
          const ao = isMortar ? 0.78 : 1.0;
          ad[idx] = Math.min(255, Math.round(ad[idx] * grain * ao));
          ad[idx + 1] = Math.min(255, Math.round(ad[idx + 1] * grain * ao));
          ad[idx + 2] = Math.min(255, Math.round(ad[idx + 2] * grain * ao));
          hd[idx] = Math.min(255, Math.max(0, Math.round(hd[idx] * (0.84 + grit * 0.32))));
          hd[idx + 1] = hd[idx + 2] = hd[idx];
          if (!isMortar) {
            const rv = Math.min(255, Math.max(95, Math.round(rd[idx] * (0.80 + n * 0.42))));
            rd[idx] = rd[idx + 1] = rd[idx + 2] = rv;
          }
        }
      }
    }
  }
  ag.putImageData(imgA, 0, 0);
  hg.putImageData(imgH, 0, 0);
  rg.putImageData(imgR, 0, 0);

  for (let i = 0; i < 10; i++) {
    const sx = rnd() * w, sy = rnd() * h * 0.4, sl = 70 + rnd() * 140;
    const grad = ag.createLinearGradient(0, sy, 0, sy + sl);
    grad.addColorStop(0, '#2b1e162c');
    grad.addColorStop(1, '#2b1e1600');
    ag.fillStyle = grad;
    ag.fillRect(sx, sy, 8 + rnd() * 16, sl);
  }

  const map = finalizeColorTex(albedoC, aniso);
  const heightMap = finalizeDataTex(heightC, aniso);
  const normalMap = heightToNormal(heightC, 4.2);
  normalMap.anisotropy = aniso;
  const roughnessMap = finalizeDataTex(roughC, aniso);

  return enableParallaxRelief(enhanceAtmosphere(new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughnessMap,
    roughness: 1.0,
    metalness: 0.06,
    envMap: campusEnvMap(),
    envMapIntensity: 0.68,
  }), 0.16, 'brick'), heightMap, 0.024, 'brickPom');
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

      const rv = 112 + Math.floor(rnd() * 48); // smooth glazed terracotta tile face vs matte grout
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
      rg.fillStyle = '#686868'; // glossy ceramic dot inlay
      rg.fillRect(cx - dot / 2, cy - dot / 2, dot, dot);
    }
  }

  // Fine outdoor dust grain
  for (let k = 0; k < 3200; k++) {
    const px = rnd() * S, py = rnd() * S;
    ag.fillStyle = rnd() < 0.5 ? '#00000014' : '#ffffff16';
    ag.fillRect(px, py, 2, 2);
  }

  const map = finalizeColorTex(albedoC, aniso);
  const heightMap = finalizeDataTex(heightC, aniso);
  const normalMap = heightToNormal(heightC, 3.4);
  normalMap.anisotropy = aniso;
  const roughnessMap = finalizeDataTex(roughC, aniso);

  return enableParallaxRelief(new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap,
    roughness: 1.0,
    metalness: 0.06,
    envMap: campusEnvMap(),
    envMapIntensity: 0.78,
  }), heightMap, 0.018, 'plazaPom');
}

/** Subtle micro-textured stucco / concrete plaster PBR material (albedo + normal + roughness). */
export function makePlasterPbr(hex: number, seed = 19, aniso = 8): THREE.MeshStandardMaterial {
  const S = 256;
  const [albedoC, ag] = makeCanvas(S, S);
  const [heightC, hg] = makeCanvas(S, S);
  const [roughC, rg] = makeCanvas(S, S);
  const rnd = makeRnd(seed);
  const col = new THREE.Color(hex);
  ag.fillStyle = `#${col.getHexString()}`;
  ag.fillRect(0, 0, S, S);
  hg.fillStyle = '#808080';
  hg.fillRect(0, 0, S, S);
  rg.fillStyle = '#dadada';
  rg.fillRect(0, 0, S, S);

  for (let i = 0; i < 4500; i++) {
    const x = rnd() * S, y = rnd() * S;
    ag.fillStyle = rnd() < 0.5 ? '#0000000f' : '#ffffff12';
    ag.fillRect(x, y, 2, 2);
    hg.fillStyle = rnd() < 0.5 ? '#666666' : '#9c9c9c';
    hg.fillRect(x, y, 2, 2);
    rg.fillStyle = rnd() < 0.5 ? '#c4c4c4' : '#efefef';
    rg.fillRect(x, y, 3, 3);
  }
  const map = finalizeColorTex(albedoC, aniso);
  const normalMap = heightToNormal(heightC, 1.6);
  const roughnessMap = finalizeDataTex(roughC, aniso);
  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughnessMap,
    roughness: 1.0,
    metalness: 0.02,
    envMap: campusEnvMap(),
    envMapIntensity: 0.34,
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

export type SurfaceKind = 'metal' | 'chrome' | 'concrete' | 'plaster' | 'stone' | 'wood' | 'paint';
const surfaceCache = new Map<SurfaceKind, { roughnessMap: THREE.CanvasTexture; normalMap: THREE.CanvasTexture | null; normalScale: number; uvScale: number }>();

/**
 * Distinct procedural 256x256 roughness + normal maps per material family (baked once, 0 FPS cost).
 * Every material type gets its own unique visual pattern AND its own real physical roughness range:
 * - chrome:   mirror-clean polished metal / ACP gold (roughness 0.08..0.16, smooth)
 * - metal:    fine directional brushed steel/aluminum hairlines (roughness 0.20..0.44)
 * - stone:    diagonal granite/marble veins + mica crystal flecks (roughness 0.14..0.34)
 * - paint:    smooth enamel/powder-coat satin with ultra-fine micro-peel (roughness 0.36..0.58)
 * - wood:     elongated wavy wood-grain fibers (roughness 0.58..0.82)
 * - concrete: poured concrete form seams + sand aggregate grit + pores (roughness 0.76..0.96)
 * - plaster:  fine stippled stucco / roller-paint micro-pebble (roughness 0.80..0.94)
 */
export function getSurfaceMaps(kind: SurfaceKind, aniso = 4) {
  const hit = surfaceCache.get(kind);
  if (hit) return hit;
  const S = 256;
  const [rc, rg] = makeCanvas(S, S);
  const [hc, hg] = makeCanvas(S, S);
  const rImg = rg.createImageData(S, S);
  const hImg = hg.createImageData(S, S);
  const rd = rImg.data, hd = hImg.data;
  const seed = { chrome: 211, metal: 313, stone: 523, paint: 641, wood: 739, concrete: 419, plaster: 827 }[kind];
  const rnd = makeRnd(seed);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const u = x / S, v = y / S;
      let rVal = 0.7, hVal = 0.5;

      if (kind === 'chrome') {
        // Mirror-polished gold/chrome: ultra-smooth with whisper-subtle metallic sheen variation
        const sheen = fbm2D(u * 3, v * 16, 16, 2, seed);
        rVal = THREE.MathUtils.clamp(0.09 + sheen * 0.07 + rnd() * 0.015, 0.08, 0.17);
        hVal = 0.5;
      } else if (kind === 'metal') {
        // Long razor-fine directional brushed steel/aluminum streaks (no blobs!)
        const streak = fbm2D(u * 2, v * 96, 96, 2, seed);
        const micro = Math.sin(v * Math.PI * 128 + fbm2D(u * 4, v * 4, 4, 2, seed + 5) * 4) * 0.5 + 0.5;
        rVal = THREE.MathUtils.clamp(0.20 + streak * 0.18 + micro * 0.05 + rnd() * 0.02, 0.18, 0.45);
        hVal = THREE.MathUtils.clamp(0.5 + (streak - 0.5) * 0.65 + (micro - 0.5) * 0.2, 0, 1);
      } else if (kind === 'stone') {
        // Sharp marble/granite diagonal veins + sparkling crystalline mica flecks
        const warp = fbm2D(u * 4, v * 4, 4, 3, seed) * 2.4;
        const vein = Math.pow(Math.abs(Math.sin((u * 3 + v * 2 + warp) * Math.PI)), 0.35);
        const crystal = rnd() > 0.94 ? -0.10 : (rnd() - 0.5) * 0.04;
        rVal = THREE.MathUtils.clamp(0.14 + (1 - vein) * 0.18 + crystal, 0.10, 0.36);
        hVal = THREE.MathUtils.clamp(0.5 + (vein - 0.5) * 0.45 + crystal, 0, 1);
      } else if (kind === 'paint') {
        // Clean outdoor satin enamel / powder-coat with very fine micro-peel (not blotchy!)
        const peel = fbm2D(u * 36, v * 36, 36, 2, seed);
        const sheen = fbm2D(u * 4, v * 4, 4, 2, seed + 31);
        rVal = THREE.MathUtils.clamp(0.36 + sheen * 0.14 + peel * 0.06 + rnd() * 0.02, 0.32, 0.60);
        hVal = THREE.MathUtils.clamp(0.5 + (peel - 0.5) * 0.32, 0, 1);
      } else if (kind === 'wood') {
        // Elongated wavy wood-grain fibers & ring lines
        const wave = fbm2D(u * 3, v * 8, 8, 2, seed) * 1.6;
        const rings = Math.sin((u * 14 + wave) * Math.PI * 2) * 0.5 + 0.5;
        const fiber = fbm2D(u * 48, v * 6, 48, 2, seed + 13);
        rVal = THREE.MathUtils.clamp(0.58 + rings * 0.16 + fiber * 0.08, 0.54, 0.84);
        hVal = THREE.MathUtils.clamp(0.5 + (rings - 0.5) * 0.45 + (fiber - 0.5) * 0.35, 0, 1);
      } else if (kind === 'concrete') {
        // Poured concrete: faint shuttering seam + sand aggregate grit + tiny air pores
        const seam = (y % 128 < 2) ? -0.35 : 0;
        const grit = fbm2D(u * 32, v * 32, 32, 2, seed + 19);
        const weather = fbm2D(u * 5, v * 5, 5, 3, seed);
        const pore = rnd() < 0.035 ? -0.38 : (rnd() - 0.5) * 0.14;
        rVal = THREE.MathUtils.clamp(0.76 + weather * 0.14 + grit * 0.08 + (seam < 0 ? 0.08 : 0), 0.72, 0.98);
        hVal = THREE.MathUtils.clamp(0.5 + (grit - 0.5) * 0.45 + pore + seam, 0, 1);
      } else {
        // Fine stippled stucco / roller-painted plaster wall (high-frequency micro-pebble)
        const stipple = fbm2D(u * 52, v * 52, 52, 2, seed);
        const roll = fbm2D(u * 8, v * 8, 8, 2, seed + 23);
        rVal = THREE.MathUtils.clamp(0.80 + roll * 0.09 + stipple * 0.05, 0.78, 0.95);
        hVal = THREE.MathUtils.clamp(0.5 + (stipple - 0.5) * 0.48 + (rnd() - 0.5) * 0.12, 0, 1);
      }

      const rv = Math.round(rVal * 255), hv = Math.round(hVal * 255);
      rd[i] = rd[i + 1] = rd[i + 2] = rv; rd[i + 3] = 255;
      hd[i] = hd[i + 1] = hd[i + 2] = hv; hd[i + 3] = 255;
    }
  }
  rg.putImageData(rImg, 0, 0);
  hg.putImageData(hImg, 0, 0);

  const roughnessMap = finalizeDataTex(rc, aniso);
  const strength = { chrome: 0, metal: 1.4, stone: 1.1, paint: 0.9, wood: 1.8, concrete: 2.3, plaster: 1.5 }[kind];
  const normalMap = strength > 0 ? heightToNormal(hc, strength) : null;
  if (normalMap) normalMap.anisotropy = aniso;
  const normalScale = { chrome: 0, metal: 0.11, stone: 0.09, paint: 0.08, wood: 0.22, concrete: 0.28, plaster: 0.18 }[kind];
  const uvScale = { chrome: 0.6, metal: 0.95, stone: 0.48, paint: 1.15, wood: 0.75, concrete: 0.36, plaster: 0.85 }[kind];
  const entry = { roughnessMap, normalMap, normalScale, uvScale };
  surfaceCache.set(kind, entry);
  return entry;
}

/** Ensures a BufferGeometry has tri-planar box-projected UVs scaled for its material family. */
function ensureBoxUv(g: THREE.BufferGeometry, scale: number) {
  if (g.attributes.uv) return;
  const pos = g.attributes.position;
  if (!pos) return;
  if (!g.attributes.normal) g.computeVertexNormals();
  const norm = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i)), ay = Math.abs(norm.getY(i)), az = Math.abs(norm.getZ(i));
    if (ay >= ax && ay >= az) { uv[i * 2] = x * scale; uv[i * 2 + 1] = z * scale; }
    else if (ax >= az) { uv[i * 2] = z * scale; uv[i * 2 + 1] = y * scale; }
    else { uv[i * 2] = x * scale; uv[i * 2 + 1] = y * scale; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Picks the right surface family for a MeshStandardMaterial based on its physical properties & tint. */
function classifyMaterial(m: THREE.MeshStandardMaterial): SurfaceKind {
  if (m.metalness >= 0.75 && m.roughness <= 0.22) return 'chrome';
  if (m.metalness >= 0.30) return 'metal';
  if (m.roughness <= 0.32) return 'stone';
  if (m.roughness >= 0.83) return 'plaster';
  if (m.roughness >= 0.72) {
    // Distinguish warm wood/brown tones from neutral concrete
    const c = m.color;
    if (!m.vertexColors && c.r > 0.32 && c.r > c.g * 1.18 && c.g > c.b * 1.15) return 'wood';
    return 'concrete';
  }
  return 'paint';
}

/**
 * Automatically attaches material-specific procedural roughnessMap & normalMap noise
 * to every opaque MeshStandardMaterial in the scene that doesn't already have one.
 */
export function applySurfaceNoise(root: THREE.Object3D) {
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = [o.material].flat();
    let uvScale = 0;
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      if (m.transparent || m.emissiveIntensity > 1.0 || m.userData.noAutoNoise) continue;
      if (!m.roughnessMap) {
        const kind = classifyMaterial(m);
        const maps = getSurfaceMaps(kind);
        uvScale = maps.uvScale;
        if (!seen.has(m)) {
          seen.add(m);
          m.roughnessMap = maps.roughnessMap;
          // Roughness map itself encodes each material's real physical roughness range!
          m.roughness = 1.0;
          if (maps.normalMap && !m.normalMap && !m.bumpMap) {
            m.normalMap = maps.normalMap;
            m.normalScale.setScalar(maps.normalScale);
          }
          m.needsUpdate = true;
        }
      }
    }
    if (uvScale > 0) ensureBoxUv(o.geometry, uvScale);
  });
}
let glassMapsCache: { roughnessMap: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } | undefined;

/** Shared procedural outdoor glass surface maps: subtle FBM dust/smudge/rain-streak roughness + micro-wave normal map. */
export function getGlassSurfaceMaps(aniso = 4) {
  if (glassMapsCache) return glassMapsCache;
  const S = 256;
  const [rc, rg] = makeCanvas(S, S);
  const [hc, hg] = makeCanvas(S, S);
  const rImg = rg.createImageData(S, S);
  const hImg = hg.createImageData(S, S);
  const rd = rImg.data, hd = hImg.data;
  const rnd = makeRnd(907);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const smudge = fbm2D((x / S) * 6, (y / S) * 6, 6, 3, 71);
      const streak = fbm2D((x / S) * 20, (y / S) * 3, 20, 2, 137);
      const grain = rnd();
      // Roughness ranges from 0.035 (crystal-clear glint) to 0.21 (subtle outdoor dust/smudge)
      const rough = Math.round(THREE.MathUtils.clamp(0.035 + smudge * 0.11 + streak * 0.045 + grain * 0.025, 0.03, 0.24) * 255);
      rd[i] = rd[i + 1] = rd[i + 2] = rough; rd[i + 3] = 255;
      // Subtle architectural glass waviness + micro-grain height for Sobel normal map
      const h = Math.round(THREE.MathUtils.clamp(0.5 + (smudge - 0.5) * 0.55 + (grain - 0.5) * 0.22, 0, 1) * 255);
      hd[i] = hd[i + 1] = hd[i + 2] = h; hd[i + 3] = 255;
    }
  }
  rg.putImageData(rImg, 0, 0);
  hg.putImageData(hImg, 0, 0);

  const roughnessMap = finalizeDataTex(rc, aniso);
  const normalMap = heightToNormal(hc, 1.35);
  normalMap.anisotropy = aniso;
  return (glassMapsCache = { roughnessMap, normalMap });
}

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

  // Reflective dark architectural window glass with subtle noise normal + roughness maps (glows softly at night/sunset!)
  const glassMaps = getGlassSurfaceMaps(aniso);
  const glass = new THREE.MeshStandardMaterial({
    color: 0x1e303a,
    metalness: 0.42,
    roughness: 1.0,
    roughnessMap: glassMaps.roughnessMap,
    normalMap: glassMaps.normalMap,
    normalScale: new THREE.Vector2(0.08, 0.08),
    envMap,
    envMapIntensity: 1.65,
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
 * Generates an ultra-fast 128x128 roughness map, metalness map & indoor room-light emissive mask from a painted building facade:
 * dark glass window pixels become mirror-glossy & catch bright sun glints in daytime (keeping exact window/grille designs)
 * and glow with realistic room lighting at night!
 */
export function makeFacadePbrMaterial(map: THREE.CanvasTexture, isBrick: boolean): THREE.MeshStandardMaterial {
  const S = 128;
  const [c, g] = makeCanvas(S, S);
  const [mc, mg] = makeCanvas(S, S);
  const [ec, eg] = makeCanvas(S, S);
  g.drawImage(map.image as HTMLCanvasElement, 0, 0, S, S);
  const img = g.getImageData(0, 0, S, S);
  const mImg = mg.createImageData(S, S);
  const eImg = eg.createImageData(S, S);
  const d = img.data, md = mImg.data, ed = eImg.data;
  const rnd = makeRnd(isBrick ? 613 : 619);
  for (let y = 0; y < S; y++) {
    // Subtle vertical room ceiling-light gradient (brighter near top of each window)
    const ceilingFactor = 0.65 + 0.35 * (1 - y / S);
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255;
      const lum = 0.299 * r + 0.587 * gr + 0.114 * b;
      const isGlass = lum < 0.38 && b >= r - 0.06;
      // Add organic FBM dust/smudge noise to glass roughness (0.04..0.19) so sunlight sparkles naturally
      const noise = isGlass ? fbm2D((x / S) * 10, (y / S) * 10, 10, 2, 71) * 0.11 + rnd() * 0.04 : 0;
      const rough = isGlass ? Math.round((0.04 + noise) * 255) : 218;
      const metal = isGlass ? 108 : 6;  // glossy glass reflectance (0.42), matte wall (0.02)
      d[i] = d[i + 1] = d[i + 2] = rough;
      d[i + 3] = 255;
      md[i] = md[i + 1] = md[i + 2] = metal;
      md[i + 3] = 255;
      // Emissive window mask (white where glass is, black on brick/plaster walls)
      const em = isGlass ? Math.round(255 * ceilingFactor) : 0;
      ed[i] = ed[i + 1] = ed[i + 2] = em;
      ed[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  mg.putImageData(mImg, 0, 0);
  eg.putImageData(eImg, 0, 0);
  const roughnessMap = finalizeDataTex(c, 4);
  const metalnessMap = finalizeDataTex(mc, 4);
  const emissiveMap = finalizeDataTex(ec, 4);
  const normalMap = heightToNormal(map.image as HTMLCanvasElement, isBrick ? 3.4 : 1.8);
  normalMap.anisotropy = 4;

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map,
    normalMap,
    normalScale: new THREE.Vector2(isBrick ? 1.15 : 0.55, isBrick ? 1.15 : 0.55),
    roughnessMap,
    roughness: 1.0,
    metalnessMap,
    metalness: 1.0,
    emissive: new THREE.Color(0xffffff),
    emissiveMap,
    emissiveIntensity: 1.0,
    envMap: campusEnvMap(),
    envMapIntensity: 1.60,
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
  return enableParallaxRelief(enhanceAtmosphere(mat, 0.18, isBrick ? 'facBrickLit' : 'facPlasterLit'), map, isBrick ? 0.016 : 0.006, isBrick ? 'facBrickPom' : 'facPlasterPom');
}
