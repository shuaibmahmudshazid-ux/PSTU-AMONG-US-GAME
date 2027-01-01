import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { random, type Tree } from '../../shared/trees.ts';
import { clock, daylight, SUN } from './sky.ts';

const CHUNK = 90;      // meters; each chunk is one draw call and is culled as a whole
const FOG_END = 460;

const BARK = 0x5c4330, LIME = 0xf1efe8, RED = 0xc3352b;

/** Procedural 256x256 alpha-cutout leafy branch/sprig cluster texture (generated once in <3ms). */
let leafTexCache: THREE.CanvasTexture | undefined;
function leafClusterTexture(): THREE.CanvasTexture {
  if (leafTexCache) return leafTexCache;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, S, S);

  let s = 313;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;

  // Fine dark twigs radiating from center
  g.strokeStyle = '#3b2d20';
  g.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.4;
    g.beginPath();
    g.moveTo(S / 2, S / 2);
    g.lineTo(S / 2 + Math.cos(a) * 86, S / 2 + Math.sin(a) * 86);
    g.stroke();
  }

  // 72 overlapping elliptical leaves (white-neutral grayscale tinted by instanceColor so every tree has unique hues)
  const leaves: { x: number; y: number; a: number; rx: number; ry: number; shade: number }[] = [];
  for (let i = 0; i < 72; i++) {
    const ang = rnd() * Math.PI * 2;
    const rad = Math.sqrt(rnd()) * 98;
    const x = S / 2 + Math.cos(ang) * rad;
    const y = S / 2 + Math.sin(ang) * rad;
    const rx = 14 + rnd() * 14;
    const ry = 7 + rnd() * 7;
    const shade = Math.round(168 + (1 - rad / 115) * 30 + rnd() * 55);
    leaves.push({ x, y, a: ang + (rnd() - 0.5) * 1.1, rx, ry, shade });
  }
  // Draw darker inner leaves first, brighter outer sunlit leaves on top
  leaves.sort((a, b) => a.shade - b.shade);
  for (const l of leaves) {
    g.save();
    g.translate(l.x, l.y);
    g.rotate(l.a);
    const v = Math.min(255, l.shade);
    g.fillStyle = `rgb(${Math.round(v * 0.94)},${v},${Math.round(v * 0.88)})`;
    g.beginPath();
    g.ellipse(0, 0, l.rx, l.ry, 0, 0, Math.PI * 2);
    g.fill();
    // Subtle leaf highlight & central vein
    g.strokeStyle = `rgba(255,255,235,0.22)`;
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(-l.rx * 0.7, 0);
    g.lineTo(l.rx * 0.7, 0);
    g.stroke();
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return (leafTexCache = tex);
}

/** Part of a tree. Leaves take instance colour and sway; bark keeps its own colour. */
function part(g: THREE.BufferGeometry, hex: number, leaf: boolean, center?: THREE.Vector3, keepUv = false) {
  const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, n = p.count;
  flat.computeVertexNormals();
  flat.computeBoundingBox();
  const { min, max } = flat.boundingBox!, c = new THREE.Color(hex), color: number[] = [], v = new THREE.Vector3(), normal = flat.attributes.normal;
  for (let i = 0; i < n; i++) {
    const k = leaf ? 0.58 + 0.56 * ((p.getY(i) - min.y) / (max.y - min.y || 1)) : 1;
    color.push(c.r * k, c.g * k, c.b * k);
    if (!center) continue;
    v.fromBufferAttribute(p, i).sub(center).normalize().multiplyScalar(1.4).add(new THREE.Vector3().fromBufferAttribute(normal, i)).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
  }
  flat.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  flat.setAttribute('leaf', new THREE.Float32BufferAttribute(new Array(n).fill(leaf ? 1 : 0), 1));
  if (!keepUv) {
    if (!flat.attributes.uv) flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(n * 2).fill(0.5), 2));
  }
  return flat;
}

const trunk = (r0: number, r1: number, y0: number, y1: number, sides: number, hex = BARK) =>
  part(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides, 1, true).translate(0, (y0 + y1) / 2, 0), hex, false);

/** Angled tapered branch from (x0,y0,z0) to (x1,y1,z1). */
function branch(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number, hex = BARK) {
  const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1);
  const dir = b.clone().sub(a), len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, 5, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  const mid = a.add(b).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  return part(g, hex, false);
}

/**
 * Builds an ultra-lightweight realistic leafy crown from intersecting alpha-tested leaf-card quads
 * around cluster centers `[x, y, z, radius]`, with spherical normals + core-to-tip ambient occlusion.
 */
function leafCrown(clusters: [number, number, number, number][], cardsPerCluster: number, flat = false) {
  const center = new THREE.Vector3(
    clusters.reduce((s, b) => s + b[0], 0) / clusters.length,
    clusters.reduce((s, b) => s + b[1], 0) / clusters.length - 0.5,
    clusters.reduce((s, b) => s + b[2], 0) / clusters.length,
  );
  const pos: number[] = [], norm: number[] = [], uv: number[] = [], col: number[] = [], leaf: number[] = [];
  let s = 97;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), nVec = new THREE.Vector3();

  // Compute vertical bounds for smooth canopy AO gradient
  let minY = Infinity, maxY = -Infinity;
  for (const [, y, , r] of clusters) { minY = Math.min(minY, y - r); maxY = Math.max(maxY, y + r); }
  const spanY = Math.max(1, maxY - minY);

  for (const [cx, cy, cz, rad] of clusters) {
    for (let k = 0; k < cardsPerCluster; k++) {
      // Distribute leaf cards organically inside and around the cluster sphere
      const theta = (k / cardsPerCluster) * Math.PI * 2 + rnd() * 0.9;
      const phi = (rnd() - 0.42) * Math.PI * 0.72;
      const dist = rad * (0.25 + rnd() * 0.58);
      const px = cx + Math.cos(theta) * Math.cos(phi) * dist;
      const py = cy + Math.sin(phi) * dist * 0.82;
      const pz = cz + Math.sin(theta) * Math.cos(phi) * dist;
      const size = rad * (0.95 + rnd() * 0.55);

      if (flat) e.set(-Math.PI / 2 + (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.8, rnd() * Math.PI * 2); // lies like a roof
      else e.set((rnd() - 0.5) * 1.35, rnd() * Math.PI * 2, (rnd() - 0.5) * 1.15);
      q.setFromEuler(e);

      const corners: [number, number, number, number][] = [
        [-size, -size, 0, 0], [size, -size, 1, 0], [size, size, 1, 1], [-size, size, 0, 1],
      ];
      const worldCorners = corners.map(([lx, ly]) => v.set(lx, ly, 0).applyQuaternion(q).add(new THREE.Vector3(px, py, pz)).clone());

      for (const idx of [0, 1, 2, 0, 2, 3]) {
        const wc = worldCorners[idx];
        pos.push(wc.x, wc.y, wc.z);
        uv.push(corners[idx][2], corners[idx][3]);
        // Spherical outward normal so the whole leafy crown catches smooth sunlight
        nVec.copy(wc).sub(center).normalize();
        norm.push(nVec.x, nVec.y, nVec.z);
        // Canopy Ambient Occlusion: darker inside/underneath, brighter at sunlit upper tips
        const yFrac = THREE.MathUtils.clamp((wc.y - minY) / spanY, 0, 1);
        const rFrac = THREE.MathUtils.clamp(wc.distanceTo(center) / (rad * 2.2), 0, 1);
        const ao = 0.50 + 0.42 * yFrac + 0.22 * rFrac;
        col.push(ao, ao, ao);
        leaf.push(1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('leaf', new THREE.Float32BufferAttribute(leaf, 1));
  return g;
}

/** Realistic broad-canopy campus tree (mango / rain tree / banyan silhouette) — only ~106 tris near, ~26 tris far! */
const treeGeometry = (near: boolean) => mergeGeometries([
  trunk(0.28, 0.16, 0, 2.7, near ? 6 : 4),
  ...(near ? [
    branch(0, 2.3, 0, 1.35, 4.1, 0.45, 0.13, 0.06),
    branch(0, 2.5, 0, -1.25, 4.3, 0.65, 0.13, 0.06),
    branch(0, 2.4, 0, -0.25, 4.2, -1.35, 0.12, 0.06),
    branch(0, 2.7, 0, 0.2, 4.8, 0.15, 0.11, 0.05),
  ] : []),
  near
    ? leafCrown([[0, 5.1, 0, 1.55], [1.45, 4.3, 0.5, 1.25], [-1.35, 4.45, 0.7, 1.25], [-0.25, 4.3, -1.45, 1.25], [0.7, 4.9, -0.7, 1.15]], 5)
    : leafCrown([[0, 4.7, 0, 2.2]], 5),
])!;

/** Tall street avenue tree with limewashed foot, red band, forked branches & airy leafy crown. */
const avenueGeometry = (near: boolean) => mergeGeometries([
  trunk(0.28, 0.25, 0, 1.05, near ? 7 : 4, LIME),
  trunk(0.255, 0.25, 1.05, 1.22, near ? 7 : 4, RED),
  trunk(0.24, 0.15, 1.22, 5.8, near ? 7 : 4),
  ...(near ? [
    branch(0, 5.2, 0, 1.65, 7.2, 0.35, 0.12, 0.05),
    branch(0, 5.4, 0, -1.45, 7.4, -0.75, 0.12, 0.05),
    branch(0, 5.5, 0, 0.15, 7.1, 1.65, 0.11, 0.05),
    branch(0, 5.8, 0, 0.05, 8.2, -0.1, 0.10, 0.05),
  ] : []),
  near
    ? leafCrown([[0, 8.5, 0, 1.65], [1.75, 7.4, 0.35, 1.35], [-1.55, 7.6, -0.8, 1.35], [0.15, 7.2, 1.75, 1.3]], 6)
    : leafCrown([[0, 7.9, 0, 2.45]], 5),
])!;

/** Boughs of one tunnel tree. +x reaches over the road, and past its middle into the tree across. */
const VAULT: [number, number, number, number][] = [
  [-1.1, 8.3, 0, 1.6], [1, 9.6, -1.7, 1.6], [1.2, 9.9, 1.7, 1.6], [3.2, 10.9, 0, 1.7], [4.8, 11.5, -1.8, 1.6], [5, 11.7, 1.7, 1.6], [6.6, 12, 0, 1.6], [1.2, 11.5, 0, 1.7],
];
/** Very tall tree of Granade Road: it leans its boughs over the road until the sky is gone. */
const tunnelGeometry = (near: boolean) => mergeGeometries([
  trunk(0.34, 0.31, 0, 1.05, near ? 7 : 4, LIME),
  trunk(0.31, 0.3, 1.05, 1.22, near ? 7 : 4, RED),
  trunk(0.29, 0.19, 1.22, 8.4, near ? 7 : 4),
  ...(near ? [
    branch(0, 6.6, 0, -1.2, 8.4, 0, 0.11, 0.05),
    branch(0, 7.2, 0, 3.2, 10.9, 0, 0.17, 0.08),
    branch(3.2, 10.9, 0, 6.6, 11.9, 0, 0.08, 0.03),
    branch(0, 7.8, 0, 1.2, 9.8, 1.9, 0.12, 0.05),
    branch(0, 7.8, 0, 1, 9.5, -1.9, 0.12, 0.05),
    branch(0, 8.4, 0, 1.2, 11.6, 0, 0.13, 0.05),
  ] : []),
  leafCrown(VAULT, near ? 5 : 2, true),
  leafCrown(VAULT, near ? 2 : 1),
])!;

/** Weeping mast tree (Debdaru), planted in rows — slender layered leafy spire. */
const debdaruGeometry = (near: boolean) => mergeGeometries([
  trunk(0.12, 0.09, 0, 0.68, 5, LIME),
  trunk(0.09, 0.065, 0.68, 2.85, 5),
  near
    ? leafCrown([[0, 1.65, 0, 0.64], [0, 2.4, 0, 0.58], [0, 3.15, 0, 0.49], [0, 3.85, 0, 0.34]], 5)
    : leafCrown([[0, 2.55, 0, 0.86], [0, 3.6, 0, 0.52]], 3),
])!;

/** Long folded leaves around a stem. droop = how far the tips hang down. */
function fronds(count: number, y: number, length: number, width: number, droop: number, joints: number) {
  const pos: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 2) * 0.2, c = Math.cos(a), s = Math.sin(a), lift = i % 2 ? 1.3 : 0.55;
    const at = (t: number, side: number) => {
      const r = length * t, h = y + lift * length * 0.42 * t - droop * t * t, w = width * side * Math.sin(Math.PI * Math.min(0.97, t * 0.86 + 0.1));
      return [c * r - s * w, h - Math.abs(w) * 0.45, s * r + c * w];
    };
    for (let k = 0; k < joints; k++) for (const side of [-1, 1]) {
      const [m0, m1, e0, e1] = [at(k / joints, 0), at((k + 1) / joints, 0), at(k / joints, side), at((k + 1) / joints, side)];
      pos.push(...m0, ...e0, ...m1, ...m1, ...e0, ...e1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return part(g, 0xffffff, true);
}

const palmGeometry = (near: boolean, painted = false) => mergeGeometries([
  ...(painted ? [[0, 0.7, 0x2f8fc4], [0.7, 1.4, 0xf0cf3a], [1.4, 2.1, 0xd84a92]].map(([a, b, c]) => trunk(0.23, 0.21, a, b, near ? 7 : 4, c)) : []),
  trunk(painted ? 0.2 : 0.24, 0.13, painted ? 2.1 : 0, 7.4, near ? 7 : 4, 0x8a7a64),
  fronds(near ? 12 : 7, 7.4, 3.3, 0.42, 2.6, near ? 4 : 2),
  ...(near ? [part(new THREE.IcosahedronGeometry(0.32, 0).translate(0.2, 7.1, 0.15), 0x7a8a3a, false), part(new THREE.IcosahedronGeometry(0.28, 0).translate(-0.2, 7.05, -0.12), 0x8a7a3a, false)] : []),
])!;
const bananaGeometry = (near: boolean) => mergeGeometries([trunk(0.17, 0.11, 0, 2.1, near ? 6 : 3, 0x8a9a55), fronds(near ? 7 : 5, 2, 2.3, 0.42, 1.5, near ? 3 : 2)])!;

/** Shared shader injection for wind sway, Subsurface Scattering (SSS), Fresnel rim & volumetric fog. */
function injectFoliageShader(material: THREE.MeshLambertMaterial, isLeafCard: boolean) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = clock;
    shader.uniforms.sunDir = { value: SUN };
    shader.uniforms.daylight = daylight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float leaf; uniform float wind; varying float vLeaf; varying vec3 vWorldN; varying vec3 vWorldP;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb = color.rgb * mix(vec3(1.0), instanceColor.rgb, leaf);\n#endif\nvLeaf = leaf;\nvWorldN = normalize(mat3(modelMatrix) * normal);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        float phase = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
        transformed.xz += leaf * vec2(sin(wind * 1.3 + phase + position.y * 0.4), cos(wind * 1.05 + phase * 1.7 + position.x)) * 0.014 * position.y;
        #endif`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        #ifdef USE_INSTANCING
        vWorldP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
        vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    let frag = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 sunDir; uniform float daylight; varying float vLeaf; varying vec3 vWorldN; varying vec3 vWorldP;');
    if (isLeafCard) {
      // Bark/trunk (vLeaf < 0.5) stays solid opaque; leaf cards (vLeaf > 0.5) use the alpha-cutout leafy sprig texture!
      frag = frag.replace('#include <map_fragment>', `
        #ifdef USE_MAP
          if (vLeaf > 0.5) {
            vec4 sampledDiffuseColor = texture2D( map, vMapUv );
            diffuseColor *= sampledDiffuseColor;
          }
        #endif`);
    }
    frag = frag.replace('#include <fog_fragment>', `
        vec3 vDir = normalize(cameraPosition - vWorldP);
        vec3 nDir = normalize(vWorldN);
        float backLight = pow(clamp(dot(vDir, -sunDir), 0.0, 1.0), 3.0);
        float wrap = clamp(dot(nDir, sunDir) * 0.5 + 0.5, 0.0, 1.0);
        float fresnel = pow(1.0 - max(dot(nDir, vDir), 0.0), 3.2);
        gl_FragColor.rgb += vLeaf * daylight * (vec3(0.11, 0.17, 0.02) * backLight + vec3(0.016, 0.026, 0.004) * pow(wrap, 1.8) + vec3(0.014, 0.022, 0.008) * fresnel);
        #ifdef USE_FOG
          float heightFactor = exp(-max(vWorldP.y, 0.0) * 0.032);
          float volFog = clamp(smoothstep(fogNear, fogFar, vFogDepth) * (0.72 + 0.55 * heightFactor), 0.0, 1.0);
          float mie = pow(max(dot(normalize(vWorldP - cameraPosition), sunDir), 0.0), 6.0);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, vec3(1.0, 0.92, 0.76), mie * 0.42), volFog);
        #endif
      `);
    shader.fragmentShader = frag;
  };
  material.customProgramCacheKey = () => (isLeafCard ? 'leafCardSssVolFog' : 'plantSssVolFog');
  return material;
}

/** Foliage material for grass, palms, and banana fronds. */
export function plantMaterial() {
  return injectFoliageShader(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), false);
}

/** Alpha-tested realistic leaf-card foliage material for broad-canopy trees, avenue trees, debdaru, and bushes. */
let sharedCardMat: THREE.MeshLambertMaterial | undefined;
export function leafCardMaterial() {
  return (sharedCardMat ??= injectFoliageShader(new THREE.MeshLambertMaterial({
    map: leafClusterTexture(),
    alphaTest: 0.42,
    vertexColors: true,
    side: THREE.DoubleSide,
  }), true));
}

/** Collects realistic alpha-tested leafy bushes, hedges, potted shrubs, and flower clusters into ONE single draw call. */
export class BushBatch {
  private pos: number[] = [];
  private norm: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private leaf: number[] = [];
  private seed = 421;
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private c = new THREE.Color();

  private rnd() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }

  /** Adds a lush leafy bush or shrub centered at (x, y, z) with radius `r` and tint `hex`. */
  bush(x: number, y: number, z: number, r: number, hex = 0x3d7c30, cards = 5) {
    this.c.setHex(hex);
    const ctr = new THREE.Vector3(x, y - r * 0.25, z);
    for (let k = 0; k < cards; k++) {
      const ang = (k / cards) * Math.PI * 2 + this.rnd() * 0.7;
      const d = r * (0.12 + this.rnd() * 0.32);
      const px = x + Math.cos(ang) * d;
      const py = y + (this.rnd() - 0.35) * r * 0.45;
      const pz = z + Math.sin(ang) * d;
      const sz = r * (0.85 + this.rnd() * 0.4);
      this.e.set((this.rnd() - 0.5) * 1.15, this.rnd() * Math.PI * 2, (this.rnd() - 0.5) * 0.95);
      this.q.setFromEuler(this.e);

      const corners: [number, number, number, number][] = [
        [-sz, -sz, 0, 0], [sz, -sz, 1, 0], [sz, sz, 1, 1], [-sz, sz, 0, 1],
      ];
      const world = corners.map(([lx, ly]) => this.v.set(lx, ly, 0).applyQuaternion(this.q).add(new THREE.Vector3(px, py, pz)).clone());
      for (const idx of [0, 1, 2, 0, 2, 3]) {
        const w = world[idx];
        this.pos.push(w.x, w.y, w.z);
        this.uv.push(corners[idx][2], corners[idx][3]);
        const n = w.clone().sub(ctr).normalize();
        this.norm.push(n.x, n.y, n.z);
        const shade = 0.65 + 0.45 * THREE.MathUtils.clamp((w.y - (y - r)) / (r * 2), 0, 1);
        this.col.push(this.c.r * shade, this.c.g * shade, this.c.b * shade);
        this.leaf.push(1);
      }
    }
  }

  mesh(): THREE.Mesh | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('leaf', new THREE.Float32BufferAttribute(this.leaf, 1));
    const m = new THREE.Mesh(g, leafCardMaterial());
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

interface Chunk { center: THREE.Vector3; near: THREE.InstancedMesh; far: THREE.InstancedMesh }

export class Trees {
  private chunks: Chunk[] = [];
  count = 0;

  /** near: full detail inside this distance. */
  constructor(scene: THREE.Scene, trees: Tree[], private near: number) {
    const rnd = random(5), spots = new Map<string, Tree[]>();
    for (const t of trees) {
      const key = `${t.late ? 'late ' : ''}${t.kind},${Math.floor(t.at[0] / CHUNK)},${Math.floor(t.at[1] / CHUNK)}`, list = spots.get(key);
      if (list) list.push(t); else spots.set(key, [t]);
    }

    const shapes = {
      tree: { near: treeGeometry(true), far: treeGeometry(false), leafCard: true },
      avenue: { near: avenueGeometry(true), far: avenueGeometry(false), leafCard: true },
      painted: { near: palmGeometry(true, true), far: palmGeometry(false, true), leafCard: false },
      banana: { near: bananaGeometry(true), far: bananaGeometry(false), leafCard: false },
      palm: { near: palmGeometry(true), far: palmGeometry(false), leafCard: false },
      debdaru: { near: debdaruGeometry(true), far: debdaruGeometry(false), leafCard: true },
      tunnel: { near: tunnelGeometry(true), far: tunnelGeometry(false), leafCard: true },
    };
    const frondMat = plantMaterial();
    const cardMat = leafCardMaterial();
    const o = new THREE.Object3D(), c = new THREE.Color();

    // Natural tropical campus foliage palette (deep emerald, olive, sunlit green, occasional golden-blossom tree!)
    const palette = [ // hue, saturation, lightness
      [0.285, 0.42, 0.215], // mango, dark and glossy
      [0.255, 0.40, 0.235], // rain tree, olive
      [0.300, 0.38, 0.200], // deep forest green
      [0.270, 0.45, 0.245], // young leaves
      [0.310, 0.32, 0.210], // bluish green
      [0.215, 0.48, 0.275], // now and then one that turns yellow
    ] as const;

    for (const list of spots.values()) {
      const shape = shapes[list[0].kind];
      const material = shape.leafCard ? cardMat : frondMat;
      const near = new THREE.InstancedMesh(shape.near, material, list.length);
      list.forEach(({ at, scale: s, turn }, i) => {
        o.position.set(at[0], 0, at[1]);
        o.rotation.y = turn ?? rnd() * 6.28;
        o.scale.set(s * (0.92 + rnd() * 0.18), s * (0.9 + rnd() * 0.26), s * (0.92 + rnd() * 0.18));
        o.updateMatrix();
        near.setMatrixAt(i, o.matrix);
        const pick = shape.leafCard && rnd() < 0.08 ? palette[5] : palette[Math.floor(rnd() * 5)];
        near.setColorAt(i, c.setHSL(pick[0] + (rnd() - 0.5) * 0.03, pick[1], pick[2] + (rnd() - 0.5) * 0.05));
      });
      near.computeBoundingSphere();
      const far = new THREE.InstancedMesh(shape.far, material, list.length);
      far.instanceMatrix = near.instanceMatrix;
      far.instanceColor = near.instanceColor;
      far.boundingSphere = near.boundingSphere;
      this.chunks.push({ near, far, center: near.boundingSphere!.center });
      near.castShadow = far.castShadow = near.receiveShadow = true;
      near.matrixAutoUpdate = far.matrixAutoUpdate = false; // the trees stand in their instance matrices
      this.count += list.length;
      scene.add(near, far);
    }
  }

  update(x: number, z: number) {
    for (const { near, far, center } of this.chunks) {
      const d = Math.hypot(center.x - x, center.z - z) - CHUNK * 0.6;
      near.visible = d < this.near;
      far.visible = !near.visible && d < FOG_END;
    }
  }
}
