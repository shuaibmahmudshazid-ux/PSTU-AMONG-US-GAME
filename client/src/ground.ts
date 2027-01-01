import { BRIDGE_ROAD, onBridge } from '../../shared/bridge.ts';
import { CEMENT_BRIDGES, CEMENT_BRIDGE_ROADS, onCementBridge } from '../../shared/pirtola-bridge.ts';
import { distToSegment, pointInRing } from '../../shared/collision.ts';
import * as THREE from 'three';
import type { GameMap, Pt } from '../../shared/map.ts';
import { canvasTexture } from './textures.ts';
import { campusEnvMap, enableParallaxRelief, enhanceAtmosphere, heightToNormal } from './pbr.ts';
import { type RoadShape, type RoadType, roadTypeOf } from '../../shared/roads.ts';
import { clock, daylight, SKY, SUN } from './sky.ts';
import { WATER_Y } from './water-reflection.ts';

const area = (ring: Pt[]) => ring.reduce((s, [x, z], i) => {
  const [nx, nz] = ring[(i + 1) % ring.length];
  return s + x * nz - nx * z;
}, 0);
const oriented = (ring: Pt[], positive: boolean) => (area(ring) > 0 === positive ? ring : [...ring].reverse());

/**
 * Sharp corners fold some triangles over. Those come first, below the others: three.js would otherwise draw every
 * layer twice, first the backs and then the fronts, to get the same picture.
 */
function foldedFirst(pos: number[], idx: number[]) {
  const back: number[] = [], front: number[] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    const up = (pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]) - (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]);
    (up < 0 ? back : front).push(idx[i], idx[i + 1], idx[i + 2]);
  }
  return { list: [...back, ...front], folded: back.length };
}

/** Greens of the grass, for the painted ground and for turf.ts on top of it. */
export const GRASS = { country: 0x707f46, campus: 0x61793b, field: 0x6b8141, verge: 0x667d3e };

/** Flat shapes at y = 0. Colours carry an alpha, so edges can fade into the layer below. */
class Layer {
  private pos: number[] = []; private color: number[] = []; private idx: number[] = [];

  private point(x: number, z: number, c: THREE.Color, a: number) { this.pos.push(x, 0, z); this.color.push(c.r, c.g, c.b, a); return this.pos.length / 3 - 1; }

  fill(ring: Pt[], hex: number) {
    const v = oriented(ring, false).map(([x, z]) => new THREE.Vector2(x, -z)), c = new THREE.Color(hex);
    const i = this.pos.length / 3;
    for (const p of v) this.point(p.x, -p.y, c, 1);
    for (const t of THREE.ShapeUtils.triangulateShape(v, [])) this.idx.push(i + t[0], i + t[1], i + t[2]);
  }

  /** Strip along a line with mitred corners, round ends, and an edge that fades out over `feather` meters. With a `shape`, `width` is added to its edges. */
  strip(line: Pt[], width: number, feather: number, hex: number, closed = false, shape?: RoadShape) {
    const c = new THREE.Color(hex), n = line.length, inner = shape ? Math.min(shape.left[0], shape.right[0], shape.left.at(-1)!, shape.right.at(-1)!) + width : width / 2, outer = inner + feather;
    const pts = closed ? [...line, line[0]] : line, rows: number[][] = [];
    const dir = (s: Pt, e: Pt) => new THREE.Vector2(e[0] - s[0], e[1] - s[1]).normalize();
    pts.forEach((p, i) => {
      const prev = closed ? line[(i - 1 + n) % n] : pts[i - 1], next = closed ? line[(i + 1) % n] : pts[i + 1];
      const d1 = prev ? dir(prev, p) : dir(p, next!), d2 = next ? dir(p, next) : d1;
      const t = d1.clone().add(d2).normalize(), k = Math.min(1.8, 1 / Math.max(0.2, t.dot(d1)));
      const l = shape ? shape.left[i] + width : inner, w = shape ? shape.right[i] + width : inner;
      rows.push([-l - feather, -l, w, w + feather].map((o, j) => this.point(p[0] - t.y * o * k, p[1] + t.x * o * k, c, j === 0 || j === 3 ? 0 : 1)));
    });
    rows.slice(1).forEach((r, i) => {
      const q = rows[i];
      for (let j = 0; j < 3; j++) this.idx.push(q[j], q[j + 1], r[j], q[j + 1], r[j + 1], r[j]);
    });
    if (closed) return;
    for (const [x, z] of [line[0], line[n - 1]]) {
      const mid = this.point(x, z, c, 1), sides = 20, ring: number[][] = [];
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        ring.push([inner, outer].map((r, j) => this.point(x + Math.cos(a) * r, z + Math.sin(a) * r, c, 1 - j)));
      }
      ring.slice(1).forEach((r, k) => { const q = ring[k]; this.idx.push(mid, r[0], q[0], q[0], r[0], q[1], q[1], r[0], r[1]); });
    }
  }

  /** Soft contact shadow on the ground along the outside of a wall ring (interior on the left of each edge). */
  contact(ring: Pt[], width: number, alpha: number) {
    const c = new THREE.Color(0x1c2416), n = ring.length;
    const normal = (a: Pt, b: Pt) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return new THREE.Vector2((b[1] - a[1]) / l, -(b[0] - a[0]) / l); };
    const rows = ring.map((p, i) => {
      const n1 = normal(ring[(i - 1 + n) % n], p), n2 = normal(p, ring[(i + 1) % n]), m = n1.clone().add(n2).normalize();
      const k = width * Math.min(1.5, 1 / Math.max(0.3, m.dot(n1)));
      return [this.point(p[0], p[1], c, alpha), this.point(p[0] + m.x * k, p[1] + m.y * k, c, 0)];
    });
    rows.forEach((q, i) => { const r = rows[(i + 1) % n]; this.idx.push(q[0], q[1], r[0], q[1], r[1], r[0]); });
  }

  /** `folded`: with the triangles that are folded over, see foldedFirst(). */
  mesh(material: THREE.Material, order: number, folded = true): THREE.Mesh {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, i) => this.pos[(i >> 1) * 3 + (i % 2) * 2]), 2));
    const all = foldedFirst(this.pos, this.idx);
    g.setIndex(folded ? all.list : all.list.slice(all.folded));
    const m = new THREE.Mesh(g, material);
    m.renderOrder = order; m.receiveShadow = true;
    return m;
  }
}

/** Road ribbon layer with road-aligned UVs (u = across width 0..1, v = distance along road). */
class RoadLayer {
  private pos: number[] = []; private uv: number[] = []; private color: number[] = []; private idx: number[] = [];

  private point(x: number, z: number, u: number, v: number, c: THREE.Color, a: number) {
    this.pos.push(x, 0.005, z); this.uv.push(u, v); this.color.push(c.r, c.g, c.b, a);
    return this.pos.length / 3 - 1;
  }

  strip(line: Pt[], width: number, feather: number, hex: number, vScale: number, uScale = 1, shape?: RoadShape) {
    if (line.length < 2) return;
    const c = new THREE.Color(hex), inner = shape ? Math.min(shape.left[0], shape.right[0], shape.left.at(-1)!, shape.right.at(-1)!) + width : width / 2, outer = inner + feather, rows: number[][] = [];
    const dir = (s: Pt, e: Pt) => new THREE.Vector2(e[0] - s[0], e[1] - s[1]).normalize();
    let dist = 0;
    line.forEach((p, i) => {
      if (i > 0) dist += Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]);
      const prev = line[i - 1], next = line[i + 1];
      const d1 = prev ? dir(prev, p) : dir(p, next!), d2 = next ? dir(p, next) : d1;
      const t = d1.clone().add(d2).normalize(), k = Math.min(1.6, 1 / Math.max(0.25, t.dot(d1)));
      const v = dist / vScale;
      const l = shape ? shape.left[i] + width : inner, w = shape ? shape.right[i] + width : inner;
      const offs: [number, number, number][] = [
        [-l - feather, 0, 0], [-l, 0.04 * uScale, 1], [w, 0.96 * uScale, 1], [w + feather, 1 * uScale, 0],
      ];
      rows.push(offs.map(([o, u, a]) => this.point(p[0] - t.y * o * k, p[1] + t.x * o * k, u, v, c, a)));
    });
    rows.slice(1).forEach((r, i) => {
      const q = rows[i];
      for (let j = 0; j < 3; j++) this.idx.push(q[j], q[j + 1], r[j], q[j + 1], r[j + 1], r[j]);
    });
    // Round caps at endpoints (CCW in XZ so normals point +Y front-facing, off-center UV so dashes stay crisp)
    for (const [x, z] of [line[0], line[line.length - 1]]) {
      const mid = this.point(x, z, 0.22 * uScale, 0.22, c, 1), sides = 16, ring: number[][] = [];
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        ring.push([inner, outer].map((r, j) => this.point(x + Math.cos(a) * r, z + Math.sin(a) * r, (0.22 + 0.1 * Math.cos(a)) * uScale, 0.22 + 0.1 * Math.sin(a), c, 1 - j)));
      }
      ring.slice(1).forEach((r, k) => { const q = ring[k]; this.idx.push(mid, r[0], q[0], q[0], r[0], q[1], q[1], r[0], r[1]); });
    }
  }

  mesh(material: THREE.Material, order: number): THREE.Mesh | null {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(foldedFirst(this.pos, this.idx).list);
    const m = new THREE.Mesh(g, material);
    m.renderOrder = order; m.receiveShadow = true;
    return m;
  }
}

/**
 * The layers lie on top of each other: grass, earth, shoulders, roads. Without this the graphics card would work out all of
 * them for each pixel, most of them only to be painted over, and that was half of its work. First every place gets the number
 * of the highest layer that covers it fully (in the upper bits of the stencil; the lower ones belong to player.ts), and then
 * layers below that number skip it. The picture is exactly the same. `meshes`: from the lowest to the highest.
 */
function onlyVisible(scene: THREE.Scene, meshes: THREE.Mesh[]) {
  meshes.forEach((mesh, i) => {
    const from = mesh.material as THREE.MeshStandardMaterial, ref = (i + 1) << 4;
    mesh.material = Object.assign(from.clone(), {
      onBeforeCompile: from.onBeforeCompile, customProgramCacheKey: from.customProgramCacheKey,
      stencilWrite: true, stencilRef: ref, stencilFunc: THREE.GreaterEqualStencilFunc, stencilFuncMask: 0xf0, stencilWriteMask: 0,
    });
    if (!i) return;
    const { position, color } = mesh.geometry.attributes, index = mesh.geometry.index!, full: number[] = [];
    for (let k = 0; k < index.count; k += 3) {
      const corners = [0, 1, 2].map((j) => index.getX(k + j));
      if (corners.every((c) => color.getW(c) === 1)) full.push(...corners);
    }
    if (!full.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', position); g.setIndex(full);
    const mark = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      colorWrite: false, depthWrite: false, transparent: true, fog: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true,
      stencilWrite: true, stencilRef: ref, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp, stencilWriteMask: 0xf0,
    }));
    mark.renderOrder = -21 + i * 0.01; // after all solid things, before the lowest layer
    mark.layers.set(1);                // the mirror of the ponds has no stencil
    scene.add(mark);
  });
}

/** Repeating pale pattern, multiplied with the layer's colour. `size` = meters per tile. */
function pattern(size: number, strength: number, paint: (g: CanvasRenderingContext2D, rnd: () => number) => void, anisotropy: number) {
  let s = 5;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const map = canvasTexture(512, 512, (g) => paint(g, rnd));
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.setScalar(1 / size);
  map.anisotropy = anisotropy;
  // Derive organic roughness variation from the ground tile pattern
  const rc = document.createElement('canvas'); rc.width = rc.height = 128;
  const rg = rc.getContext('2d')!; rg.drawImage(map.image as HTMLCanvasElement, 0, 0, 128, 128);
  const rImg = rg.getImageData(0, 0, 128, 128), rd = rImg.data;
  for (let i = 0; i < rd.length; i += 4) {
    const lum = (rd[i] * 0.3 + rd[i + 1] * 0.59 + rd[i + 2] * 0.11) / 255;
    const rv = Math.round(THREE.MathUtils.clamp(0.74 + lum * 0.24, 0.72, 0.98) * 255);
    rd[i] = rd[i + 1] = rd[i + 2] = rv; rd[i + 3] = 255;
  }
  rg.putImageData(rImg, 0, 0);
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.setScalar(1 / size);
  roughnessMap.anisotropy = anisotropy;
  const material = new THREE.MeshStandardMaterial({
    map, bumpMap: map, bumpScale: 0.035, roughnessMap, roughness: 1.0, metalness: 0.0,
    envMap: campusEnvMap(), envMapIntensity: 0.22,
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, // see foldedFirst()
  });
  material.onBeforeCompile = (shader) => { // the same pattern, much larger, hides the repeats
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= mix(1.0, 1.7 * texture2D(map, vMapUv * 0.083 + 0.31).g * (0.55 + 0.6 * texture2D(map, vMapUv * 0.019).g), ${strength.toFixed(2)});`);
  };
  return enhanceAtmosphere(material, 0.06, `groundPbr${strength}`);
}

function roadMaterial(
  paint: (g: CanvasRenderingContext2D, rnd: () => number, hg: CanvasRenderingContext2D) => void,
  anisotropy: number,
  roughness = 0.82,
  bumpScale = 0.045,
  pomDepth = 0.024,
) {
  let s = 17;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const hCanvas = document.createElement('canvas'); hCanvas.width = hCanvas.height = 512;
  const hg = hCanvas.getContext('2d')!;
  hg.fillStyle = '#a8a8a8'; hg.fillRect(0, 0, 512, 512);
  const map = canvasTexture(512, 512, (g) => paint(g, rnd, hg));
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;
  const heightMap = new THREE.CanvasTexture(hCanvas);
  heightMap.wrapS = heightMap.wrapT = THREE.RepeatWrapping;
  heightMap.anisotropy = anisotropy;
  // Crisp tangent-space normal map derived from the dedicated heightMap (raised aggregate/bricks/slabs vs recessed grooves/cracks — zero blotch pimples!)
  const normalMap = heightToNormal(hCanvas, bumpScale * 34);
  normalMap.anisotropy = anisotropy;
  // Smooth subtle roughness variation from the dedicated heightMap (raised worn tops smoother, recessed mortar/cracks/shoulders matte)
  const S = 128;
  const rc = document.createElement('canvas'); rc.width = rc.height = S;
  const rg = rc.getContext('2d')!; rg.drawImage(hCanvas, 0, 0, S, S);
  const rImg = rg.getImageData(0, 0, S, S), rd = rImg.data;
  for (let i = 0; i < rd.length; i += 4) {
    const h = rd[i] / 255;
    const rv = Math.round(THREE.MathUtils.clamp(roughness + 0.10 - h * 0.20, 0.50, 0.96) * 255);
    rd[i] = rd[i + 1] = rd[i + 2] = rv; rd[i + 3] = 255;
  }
  rg.putImageData(rImg, 0, 0);
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = anisotropy;
  const isBrick = bumpScale >= 0.06;
  const nScale = isBrick ? 0.78 : 0.36;
  const mat = enhanceAtmosphere(new THREE.MeshStandardMaterial({
    map, normalMap, normalScale: new THREE.Vector2(nScale, nScale), roughnessMap, roughness: 1.0, metalness: 0.05,
    envMap: campusEnvMap(), envMapIntensity: roughness < 0.75 ? 0.58 : 0.42,
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, // see foldedFirst()
  }), roughness < 0.75 ? 0.12 : 0.08, `rd_${roughness}`);
  return enableParallaxRelief(mat, heightMap, pomDepth, isBrick ? 'rdBrickPom' : 'rdPom');
}

/** Fills a 512x512 height canvas with ultra-dense 1px fine crushed-stone micro-aggregate (realistic road grit, zero big dots!). */
function fillFineRoadGrit(hg: CanvasRenderingContext2D, rnd: () => number, base = 158, spread = 88) {
  const img = hg.getImageData(0, 0, 512, 512), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    // 100% dense pixel-level fine mineral aggregate (1px = ~1.5cm real crushed stone!)
    const g1 = rnd(), g2 = rnd();
    const v = Math.max(24, Math.min(248, Math.round(base + (g1 * 0.65 + g2 * 0.35 - 0.5) * spread)));
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  hg.putImageData(img, 0, 0);
}

/** Draws something at a random place, repeated over the edges so that the tile has no seam. */
const scatter = (g: CanvasRenderingContext2D, rnd: () => number, n: number, draw: (x: number, y: number) => void, reach = 40) => {
  for (let i = 0; i < n; i++) {
    const x = rnd() * 512, y = rnd() * 512, state = [rnd(), rnd()];
    for (const ox of new Set([0, x < reach ? 512 : x > 512 - reach ? -512 : 0])) for (const oy of new Set([0, y < reach ? 512 : y > 512 - reach ? -512 : 0])) {
      g.save(); g.translate(x + ox, y + oy); g.rotate(state[0] * 6.28); g.scale(0.6 + state[1] * 0.8, 0.6 + state[1] * 0.8); draw(state[0], state[1]); g.restore();
    }
  }
};
const blotches = (g: CanvasRenderingContext2D, rnd: () => number, n: number, r: number, dark: string, light: string) =>
  scatter(g, rnd, n, (a) => {
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r); f.addColorStop(0, a < 0.5 ? dark : light); f.addColorStop(1, `${(a < 0.5 ? dark : light).slice(0, 7)}00`);
    g.fillStyle = f; g.fillRect(-r, -r, r * 2, r * 2);
  }, r * 1.5);

/** Insets a clockwise polygon (area > 0) inward safely, clamping every vertex against opposite edges so narrow canals never self-intersect. */
function safeInset(ring: Pt[], want: number): Pt[] {
  const cw = oriented(ring, true), n = cw.length;
  const edgeNormal = (a: Pt, b: Pt): Pt => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l]; // inward normal for CW polygon in (x=east, z=south)
  };
  return cw.map((p, i) => {
    const prev = cw[(i - 1 + n) % n], next = cw[(i + 1) % n];
    const n1 = edgeNormal(prev, p), n2 = edgeNormal(p, next);
    let nx = n1[0] + n2[0], nz = n1[1] + n2[1];
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl; nz /= nl;
    const dot = Math.max(0.45, nx * n1[0] + nz * n1[1]);
    const miter = Math.min(1.35, 1 / dot);
    // Distance to closest non-adjacent edge bounds how far inward this vertex can safely go.
    let minOther = Infinity;
    for (let j = 0; j < n; j++) {
      if (j === i || (j + 1) % n === i) continue;
      minOther = Math.min(minOther, distToSegment(p[0], p[1], cw[j], cw[(j + 1) % n]));
    }
    const d = Math.min(want * miter, Math.max(0.25, minOther * 0.42));
    return [p[0] + nx * d, p[1] + nz * d];
  });
}

/**
 * For solid things that reach below y = 0 inside a pond. The ground is painted flat over all solid things, so its colour
 * would cover their lower part; "transparent" (they are not) puts them after it, and before the water.
 */
export function afterGround<T extends THREE.Mesh>(mesh: T): T {
  Object.assign(mesh.material as THREE.Material, { transparent: true, forceSinglePass: true });
  mesh.renderOrder = -8;
  return mesh;
}

/** Heights of the bank: halfway down, and where it goes on below the surface. */
export const BANK_MID = WATER_Y * 0.62;
const midY = BANK_MID, shoreY = WATER_Y * 1.24;

/** Edge of every pond (y = 0) and, corner by corner, the foot of its bank (y = shoreY). */
export function pondRims(map: GameMap) {
  return map.water.map((w) => {
    const rim = oriented(w.ring, true), xs = rim.map((p) => p[0]), zs = rim.map((p) => p[1]); // clockwise
    const isNarrow = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) < 14 || w.id === 'w367351090';
    return { rim, isNarrow, shore: safeInset(rim, isNarrow ? 0.95 : 1.55) };
  });
}

/** What is buried in the earth would show through the ground after afterGround(): it ends at the surface or at the bank instead. */
export function trimBuried(map: GameMap, mesh: THREE.Mesh) {
  const p = mesh.geometry.attributes.position, ponds = pondRims(map);
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) >= 0) continue;
    const x = p.getX(i), z = p.getZ(i), pond = ponds.find(({ rim }) => pointInRing(x, z, rim));
    let bank = 0;
    if (pond) { // the slope of buildPonds(): rim, middle, foot, bed
      const out = Math.min(...pond.rim.map((a, k) => distToSegment(x, z, a, pond.rim[(k + 1) % pond.rim.length]))), foot = pond.isNarrow ? 0.95 : 1.55, bed = pond.isNarrow ? 2.15 : 4;
      bank = out < foot / 2 ? (midY * out) / (foot / 2) : out < foot ? midY + ((shoreY - midY) * (out - foot / 2)) / (foot / 2)
        : shoreY + (WATER_Y - (pond.isNarrow ? 1.17 : 2.07) - shoreY) * Math.min(1, (out - foot) / (bed - foot));
    }
    p.setY(i, Math.max(p.getY(i), bank));
  }
}

/** Builds 3D sunken pond & canal basins (grassy rim -> wet muddy slope -> deep underwater bed) plus depth-tagged water geometry. */
function buildPonds(map: GameMap, aniso: number): { basin: THREE.Mesh; banks: THREE.Mesh; water: THREE.Mesh } {
  const bPos: number[] = [], bCol: number[] = [], bUv: number[] = [], bIdx: number[] = [];
  const wPos: number[] = [], wDepth: number[] = [], wIdx: number[] = [];
  const cRim = new THREE.Color(0x5a7836), cSlope = new THREE.Color(0x6d5a3b), cWet = new THREE.Color(0x463d2b), cBed = new THREE.Color(0x16241c);

  const pushB = (x: number, y: number, z: number, c: THREE.Color) => {
    bPos.push(x, y, z); bCol.push(c.r, c.g, c.b); bUv.push(x / 6, z / 6);
    return bPos.length / 3 - 1;
  };
  const pushW = (x: number, z: number, depth: number) => {
    wPos.push(x, WATER_Y, z); wDepth.push(depth);
    return wPos.length / 3 - 1;
  };

  for (const { rim: ring0, shore: ring1, isNarrow } of pondRims(map)) {
    const deepY = WATER_Y - (isNarrow ? 1.17 : 2.07);
    const ring2 = safeInset(ring0, isNarrow ? 2.15 : 4.0);  // deep pond bed edge at y = deepY
    const n = ring0.length;

    // 1. Sloped 3D pond bank: rim (0) -> mid-bank -> wet shore -> deep bed (deepY)
    const r0 = ring0.map(([x, z]) => pushB(x, 0, z, cRim));
    const rMid = ring0.map(([x, z], i) => pushB((x + ring1[i][0]) * 0.5, midY, (z + ring1[i][1]) * 0.5, cSlope));
    const r1 = ring1.map(([x, z]) => pushB(x, shoreY, z, cWet));
    const r2 = ring2.map(([x, z]) => pushB(x, deepY, z, cBed));

    const band = (top: number[], bot: number[]) => {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        bIdx.push(top[i], bot[i], top[j], top[j], bot[i], bot[j]);
      }
    };
    band(r0, rMid); band(rMid, r1); band(r1, r2);

    // Deep flat pond bottom (triangulated inner ring2)
    const bedV = oriented(ring2, false).map(([x, z]) => new THREE.Vector2(x, -z));
    const bedBase = bPos.length / 3;
    for (const p of bedV) pushB(p.x, deepY, -p.y, cBed);
    for (const t of THREE.ShapeUtils.triangulateShape(bedV, [])) bIdx.push(bedBase + t[0], bedBase + t[1], bedBase + t[2]);

    // 2. Water surface with smooth shore-to-center depth gradient
    // It starts where the bank dips into it (or a hair behind). From the rim on, it would lie inside the earth and shine
    // through the grass in front of the pond, because the ground hides nothing.
    const dip = 0.5 + 0.5 * ((WATER_Y - midY) / (shoreY - midY)) - 0.01;
    const wr0 = ring0.map(([x, z], i) => pushW(x + (ring1[i][0] - x) * dip, z + (ring1[i][1] - z) * dip, 0.35 * dip));
    const wr1 = ring1.map(([x, z]) => pushW(x, z, 0.35));
    const wr2 = ring2.map(([x, z]) => pushW(x, z, 1.0));
    const wBand = (a: number[], b: number[]) => {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        wIdx.push(a[i], b[i], a[j], a[j], b[i], b[j]);
      }
    };
    wBand(wr0, wr1); wBand(wr1, wr2);
    const wBase = wPos.length / 3;
    for (const p of bedV) pushW(p.x, -p.y, 1.0);
    for (const t of THREE.ShapeUtils.triangulateShape(bedV, [])) wIdx.push(wBase + t[0], wBase + t[1], wBase + t[2]);
  }

  // Earthy textured material for the 3D sunken pond banks & bed
  let s = 31;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const bankTex = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#dcd8cf'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = rnd() < 0.5 ? '#8e847448' : '#ffffff38';
      g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 3, 2 + rnd() * 2);
    }
  });
  bankTex.wrapS = bankTex.wrapT = THREE.RepeatWrapping;
  bankTex.anisotropy = aniso;

  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
  bGeo.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
  bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
  bGeo.setIndex(bIdx);
  bGeo.computeVertexNormals();
  const basinMat = new THREE.MeshStandardMaterial({ map: bankTex, vertexColors: true, roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide });
  basinMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBasinW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvBasinW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBasinW;\nfloat wet;')
      // Cut a clean channel through the sloped pond bank where the Paris Road concrete drain empties into Lal Komol pond,
      // and darken wet mud just above the water.
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 dp = vBasinW.xz - vec2(-242.15, 18.36);
          float dlx = dp.x * (-0.9865) - dp.y * 0.1637;
          float dlz = dp.x * 0.1637 + dp.y * (-0.9865);
          if (abs(dlx) < 0.56 && dlz > -9.8 && dlz < -7.8 && vBasinW.y > -1.48) discard;
        }
        float soak = 0.2 + 0.05 * sin(vBasinW.x * 1.9 + sin(vBasinW.z * 2.3)) + 0.04 * sin(vBasinW.z * 3.7 + vBasinW.x * 2.9) + 0.025 * sin((vBasinW.x - vBasinW.z) * 9.0);
        wet = 1.0 - smoothstep(soak * 0.55, soak * 1.35, vBasinW.y - (${WATER_Y.toFixed(2)}));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.34, 0.33, 0.36), wet);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.38, wet);');
  };
  basinMat.customProgramCacheKey = () => 'basinWet';
  const basin = new THREE.Mesh(bGeo, basinMat);
  basin.renderOrder = -16;
  basin.receiveShadow = true;
  // The ground is painted flat over everything solid, the banks too. So their upper side is painted again after it;
  // the first one still hides the water behind the edge of the pond that is closest to the camera.
  const bankMat = Object.assign(basinMat.clone(), { onBeforeCompile: basinMat.onBeforeCompile, customProgramCacheKey: basinMat.customProgramCacheKey, side: THREE.FrontSide, transparent: true });
  const banks = new THREE.Mesh(bGeo, bankMat);
  banks.renderOrder = -9;
  banks.receiveShadow = true;

  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  wGeo.setAttribute('aDepth', new THREE.Float32BufferAttribute(wDepth, 1));
  wGeo.setIndex(wIdx);
  const water = new THREE.Mesh(wGeo, createWater());
  water.name = 'campus-water';
  water.renderOrder = 1; // renders after opaque bridges/piles/banks so underwater piers & sloped mud show through
  return { basin, banks, water };
}

function createWater(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), time: clock, daylight, sun: { value: SUN },
      shallow: { value: new THREE.Color(0x4c5230) },
      deep: { value: new THREE.Color(0x1c2f22) },
      low: { value: new THREE.Color(SKY) },
      high: { value: new THREE.Color(0x5294c8) },
      tReflect: { value: null as THREE.Texture | null },
      tReflectMatrix: { value: new THREE.Matrix4() },
      hasReflect: { value: 0 },
    },
    vertexShader: `attribute float aDepth; uniform mat4 tReflectMatrix; varying vec3 vW; varying float vDepth; varying vec4 vReflUv;
      #include <fog_pars_vertex>
      void main() {
        vDepth = aDepth;
        vW = (modelMatrix * vec4(position, 1.0)).xyz;
        vReflUv = tReflectMatrix * vec4(vW, 1.0);
        vec4 mvPosition = viewMatrix * vec4(vW, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float time, hasReflect, daylight; uniform sampler2D tReflect; uniform vec3 sun, shallow, deep, low, high; varying vec3 vW; varying float vDepth; varying vec4 vReflUv;
      #include <fog_pars_fragment>
      float hash(vec2 c) { c = fract(c * vec2(123.34, 456.21)); c += dot(c, c + 45.32); return fract(c.x * c.y); }
      // Smooth random hills: height, and how steep they are to the east and south
      vec3 hills(vec2 c) {
        vec2 i = floor(c), f = fract(c), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
        float a = hash(i), b = hash(i + vec2(1, 0)), d = hash(i + vec2(0, 1)), e = hash(i + vec2(1, 1)), k = a - b - d + e;
        return vec3(a + (b - a) * u.x + (d - a) * u.y + k * u.x * u.y, du * (vec2(b - a, d - a) + k * u.yx));
      }
      void main() {
        vec2 p = vW.xz; float t = time;
        float far = clamp(length(vW - cameraPosition) / 95.0, 0.0, 1.0);
        // Wind ripples of several sizes, each drifting its own way; fine ones fade out where they would only shimmer
        vec2 s = vec2(0.0), q = p * 0.55, drift = vec2(0.22, 0.13);
        float size = 1.0, pixel = max(fwidth(p.x), fwidth(p.y));
        float gust = 0.55 + 0.9 * hills(p * 0.07 + t * 0.03).x; // calm and ruffled patches
        for (int i = 0; i < 4; i++) {
          s += hills(q + drift * t * sqrt(size)).yz * (1.0 - smoothstep(0.2, 0.7, pixel * size * 0.55));
          q = mat2(1.6, 1.2, -1.2, 1.6) * q + 7.3; size *= 2.0; drift = vec2(-drift.y, drift.x) * 1.05;
        }
        s *= 0.02 * gust * (1.0 - far * 0.5);
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
        vec3 v = normalize(cameraPosition - vW), r = reflect(-v, n);
        float fresnel = 0.17 + 0.78 * pow(1.0 - max(dot(v, n), 0.0), 3.2);
        // Fallback procedural horizon reflection + real-time planar mirror reflection when active!
        float a = atan(r.x, r.z), trees = 0.14 + 0.038 * sin(a * 23.0) + 0.025 * sin(a * 57.0 + 1.0);
        vec3 up = mix(vec3(0.06, 0.14, 0.06), mix(low, high, smoothstep(0.0, 0.6, max(r.y, 0.0))), smoothstep(trees - 0.03, trees + 0.05, r.y));
        if (hasReflect > 0.5 && vReflUv.w > 0.01) {
          vec2 ruv = vReflUv.xy / vReflUv.w + n.xz * 0.48;
          vec2 clamped = clamp(ruv, 0.002, 0.998);
          vec3 planar = texture2D(tReflect, clamped).rgb;
          float edge = smoothstep(0.0, 0.06, ruv.x) * smoothstep(1.0, 0.94, ruv.x) * smoothstep(0.0, 0.06, ruv.y) * smoothstep(1.0, 0.94, ruv.y);
          up = mix(up, planar, mix(0.86, 1.0, 1.0 - edge)); // past the rim of the mirror its last pixels go on, not a sky of another hour
        }
        // Murky pond water: olive near the banks, dark in the middle, with slow clouds of algae. It gets no light of its own.
        float d = smoothstep(0.0, 0.95, vDepth);
        float algae = hills(p * 0.13).x * 0.65 + hills(p * 0.41 + 19.0).x * 0.35;
        vec3 base = mix(shallow, deep, d) * (0.82 + 0.36 * algae) * (0.25 + 0.75 * daylight);
        float refl = clamp(fresnel * mix(0.6, 0.95, d), 0.0, 0.90);
        vec3 c = mix(base, up, refl);
        // Crisp sun glitter (blooms gently under UnrealBloomPass!) + animated shoreline foam edge
        c += vec3(1.15, 1.05, 0.84) * (pow(max(dot(r, sun), 0.0), 260.0) * 1.2 + pow(max(dot(r, sun), 0.0), 42.0) * 0.14) * (0.55 + 0.45 * d) * daylight;
        float alpha = mix(0.55, 0.98, smoothstep(0.0, 0.45, vDepth));
        gl_FragColor = vec4(c, max(alpha, refl * 0.85));
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

let grassMaterial: THREE.MeshStandardMaterial;
/** The material of the painted grass, for the tessellated grass that stands on it. Only after addGround(). */
export function grassGround(): THREE.MeshStandardMaterial {
  const m = grassMaterial.clone();
  m.onBeforeCompile = grassMaterial.onBeforeCompile;
  return Object.assign(m, { transparent: false, depthWrite: true, vertexColors: false, side: THREE.FrontSide, roughnessMap: null, roughness: 0.9 });
}

/** Ground, fields, 3D sunken ponds and textured roads. */
export function addGround(scene: THREE.Scene, map: GameMap, maxAnisotropy: number, shapes: Map<string, RoadShape>) {
  const { minX, maxX, minZ, maxZ } = map.bounds, m = 500, aniso = Math.min(8, maxAnisotropy);
  const [country, campus, grass, dirt, tiles, bank, shoulder, contact] = Array.from({ length: 8 }, () => new Layer());
  const roadLayers: Record<RoadType, RoadLayer> = {
    asphalt: new RoadLayer(), pitch: new RoadLayer(), concrete: new RoadLayer(), brick: new RoadLayer(), earth: new RoadLayer(),
  };

  country.fill([[minX - m, minZ - m], [maxX + m, minZ - m], [maxX + m, maxZ + m], [minX - m, maxZ + m]], GRASS.country);
  for (const ring of map.campus) campus.fill(ring, GRASS.campus);
  for (const a of map.areas) {
    if (a.surface === 'paved' || a.surface === 'tile') tiles.fill(a.ring, a.surface === 'tile' ? 0xf0ece2 : 0xcf8f76);
    else if (a.surface) dirt.fill(a.ring, a.surface === 'sand' ? 0xd0bf98 : 0x557339);
    else { grass.fill(a.ring, GRASS.field); grass.strip(a.ring, 0.1, 2.5, GRASS.verge, true); }
    if (a.surface === 'sand') dirt.strip(a.ring, 0.1, 2, 0xc4b88c, true);
    if (a.surface !== 'crops') continue;
    const [nw, ne, se, sw] = a.ring; // crop rows, west to east
    for (let t = 0.04; t < 0.98; t += 0.045) {
      const at = (p: Pt, q: Pt): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      dirt.strip([at(nw, sw), at(ne, se)], 0.6, 0.25, 0x9a8a55);
    }
  }
  const houses = map.houses.map((h) => h.ring);
  for (const r of houses) dirt.strip(r, 1, 2.2, 0xbdac84, true); // trodden earth around the houses
  for (const w of map.water) bank.strip(w.ring, 1.4, 1.9, 0x9b8959, true); // soft grassy-earth verge outside pond rim

  // Bridges have their own 3D decks above the deepened water, so only approaches outside the 3D decks are painted flat.
  const clippedRoads = map.roads.flatMap((r) => {
    if (r.id === BRIDGE_ROAD) return [{ ...r, points: [r.points[0], onBridge([0, 0])] }];
    if (CEMENT_BRIDGE_ROADS.has(r.id)) {
      const cb = CEMENT_BRIDGES.find((b) => b.id === r.id)!;
      const total = Math.hypot(cb.to[0] - cb.from[0], cb.to[1] - cb.from[1]);
      if (cb.span + 0.5 < total) return [{ ...r, points: [onCementBridge(cb, cb.span - 0.4, 0), cb.to] }];
      return [];
    }
    return [r];
  }).sort((a, b) => a.width - b.width);

  for (const s of shapes.values()) shoulder.strip(s.line, 0.25, 1.4, 0xc4b48f, false, s);
  const highways = new Set(map.roads.filter((r) => roadTypeOf(r) === 'asphalt').map((r) => r.id)); // with a dashed line in the middle
  for (const s of shapes.values()) if (highways.has(s.id)) roadLayers.asphalt.strip(s.line, -0.08, 0.35, 0xffffff, 9, 1, s); else roadLayers.pitch.strip(s.line, -0.08, 0.3, 0xffffff, 7.5, 1, s);
  for (const r of clippedRoads) if (!shapes.has(r.id)) shoulder.strip(r.points, r.width + 0.5, r.width > 3 ? 1.5 : 0.7, 0xc4b48f);
  for (const r of clippedRoads) {
    if (shapes.has(r.id)) continue; // drawn above
    const type = roadTypeOf(r);
    if (type === 'asphalt') roadLayers.asphalt.strip(r.points, r.width - 0.15, 0.35, 0xffffff, 9.0, 1);
    else if (type === 'pitch') roadLayers.pitch.strip(r.points, r.width - 0.16, 0.30, 0xffffff, 7.5, 1);
    else if (type === 'brick') roadLayers.brick.strip(r.points, r.width - 0.2, 0.3, 0xffffff, 2.4, Math.max(1, Math.round(r.width / 2.2)));
    else if (type === 'earth') roadLayers.earth.strip(r.points, r.width - 0.15, 0.45, 0xffffff, 4.5, 1);
    else {
      const tint = r.kind === 'footway' ? 0xeae5d9 : r.kind === 'unclassified' ? 0xdedbd2 : 0xebe7de;
      roadLayers.concrete.strip(r.points, r.width - 0.18, 0.28, tint, 4.6, 1);
    }
  }
  for (const b of map.buildings) for (const [i, r] of [b.outer, ...b.holes].entries()) contact.contact(oriented(r, i === 0), 1.9, 0.5);
  for (const r of houses) contact.contact(oriented(r, true), 1.2, 0.45);

  const grassMap = pattern(5, 0.75, (g, rnd) => {
    g.fillStyle = '#d6d6d0'; g.fillRect(0, 0, 512, 512);
    blotches(g, rnd, 34, 60, '#a9b09a55', '#ffffff50');
    for (const [c, n] of [['#9fae8a', 1700], ['#ffffe8', 1500], ['#7f9169', 900]] as const) {
      g.strokeStyle = c; g.lineWidth = 1.6; g.globalAlpha = 0.55;
      scatter(g, rnd, n, () => { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(3, -6, 1, -13); g.stroke(); }, 16);
    }
  }, aniso);
  grassMaterial = grassMap;
  const dirtMap = pattern(6, 0.6, (g, rnd) => {
    g.fillStyle = '#dedad2'; g.fillRect(0, 0, 512, 512);
    blotches(g, rnd, 40, 60, '#b7ab9850', '#ffffff48');
    scatter(g, rnd, 1500, (a) => { g.fillStyle = a < 0.5 ? '#a99f8d80' : '#ffffff80'; g.fillRect(0, 0, 2.5, 2); }, 6);
  }, aniso);
  const tileMap = pattern(2.4, 0.15, (g, rnd) => {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const k = 222 + Math.floor(rnd() * 30), s = 512 / 6;
      g.fillStyle = '#a7a298'; g.fillRect(i * s, j * s, s, s);
      g.fillStyle = `rgb(${k},${k},${k})`; g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
  }, aniso);

  // 1. Bitumen / Asphalt highway texture: dark weathered blacktop, dense fine aggregate, wheel tracks, cracks & dashed centerline
  const asphaltMat = roadMaterial((g, rnd, hg) => {
    g.fillStyle = '#5c6064'; g.fillRect(0, 0, 512, 512);
    fillFineRoadGrit(hg, rnd, 162, 108);
    // Dusty lighter shoulder edges
    for (const [x0, x1] of [[0, 44], [512, 468]] as const) {
      const f = g.createLinearGradient(x0, 0, x1, 0); f.addColorStop(0, '#968f8088'); f.addColorStop(1, '#968f8000');
      g.fillStyle = f; g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), 512);
    }
    // Darker dual wheel tracks (subtle shallow wear)
    for (const x of [142, 370]) {
      g.fillStyle = '#3a3d4033'; g.fillRect(x - 42, 0, 84, 512);
      hg.fillStyle = 'rgba(130,130,130,0.22)'; hg.fillRect(x - 38, 0, 76, 512);
    }
    blotches(g, rnd, 28, 56, '#43474b44', '#7e818433');
    // Dense fine 1px mineral aggregate grain in albedo
    scatter(g, rnd, 14000, (a) => { g.fillStyle = a < 0.55 ? '#3e414468' : '#8a8e915c'; g.fillRect(0, 0, 1.2, 1.2); }, 4);
    // Crisp thin recessed asphalt cracks
    g.strokeStyle = '#32353877'; g.lineWidth = 1.2;
    hg.strokeStyle = '#202020'; hg.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) {
      const cx = rnd() * 512, cy = rnd() * 512, a = rnd(), b = rnd(), ang = rnd() * 6.28;
      for (const ctx of [g, hg]) {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
        ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(-8, 9 * a); ctx.lineTo(10, -7 * b); ctx.lineTo(30, 5); ctx.stroke();
        ctx.restore();
      }
    }
    // Faded white dashed centerline (u = 0.5)
    g.fillStyle = '#e6e4dccc';
    g.fillRect(250, 32, 12, 168);
    g.fillRect(250, 288, 12, 168);
  }, aniso, 0.68, 0.045, 0.010);

  // 1b. Campus Pitch / Bitumen road texture: dense fine-grain dark charcoal pitch without highway dashes
  const pitchMat = roadMaterial((g, rnd, hg) => {
    g.fillStyle = '#4f5358'; g.fillRect(0, 0, 512, 512);
    fillFineRoadGrit(hg, rnd, 162, 112);
    for (const [x0, x1] of [[0, 38], [512, 474]] as const) {
      const f = g.createLinearGradient(x0, 0, x1, 0); f.addColorStop(0, '#8e887a77'); f.addColorStop(1, '#8e887a00');
      g.fillStyle = f; g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), 512);
    }
    for (const x of [150, 362]) {
      g.fillStyle = '#36393d33'; g.fillRect(x - 38, 0, 76, 512);
      hg.fillStyle = 'rgba(130,130,130,0.22)'; hg.fillRect(x - 34, 0, 68, 512);
    }
    blotches(g, rnd, 28, 54, '#3a3e4244', '#72767b36');
    scatter(g, rnd, 14000, (a) => { g.fillStyle = a < 0.55 ? '#35383c6a' : '#7e82865c'; g.fillRect(0, 0, 1.2, 1.2); }, 4);
    g.strokeStyle = '#2c2f3366'; g.lineWidth = 1.2;
    hg.strokeStyle = '#202020'; hg.lineWidth = 1.5;
    for (let i = 0; i < 7; i++) {
      const cx = rnd() * 512, cy = rnd() * 512, a = rnd(), b = rnd(), ang = rnd() * 6.28;
      for (const ctx of [g, hg]) {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
        ctx.beginPath(); ctx.moveTo(-28, 0); ctx.lineTo(-8, 8 * a); ctx.lineTo(10, -7 * b); ctx.lineTo(28, 5); ctx.stroke();
        ctx.restore();
      }
    }
  }, aniso, 0.70, 0.045, 0.010);

  // 2. Poured Concrete (CC/RCC) campus & Pirtola Bazar road texture: dense fine concrete grit + recessed expansion joints
  const concreteMat = roadMaterial((g, rnd, hg) => {
    g.fillStyle = '#c5c1b6'; g.fillRect(0, 0, 512, 512);
    fillFineRoadGrit(hg, rnd, 195, 68);
    for (const [x0, x1] of [[0, 36], [512, 476]] as const) {
      const f = g.createLinearGradient(x0, 0, x1, 0); f.addColorStop(0, '#9e958466'); f.addColorStop(1, '#9e958400');
      g.fillStyle = f; g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), 512);
    }
    blotches(g, rnd, 32, 65, '#9d988c40', '#ebe8df44');
    scatter(g, rnd, 11000, (a) => { g.fillStyle = a < 0.52 ? '#8b867b54' : '#f5f2e95c'; g.fillRect(0, 0, 1.3, 1.3); }, 4);
    // Crisp recessed transverse concrete slab expansion joint + longitudinal center seam
    g.strokeStyle = '#736f6588'; g.lineWidth = 3.0;
    hg.strokeStyle = '#181818'; hg.lineWidth = 4.5;
    for (const ctx of [g, hg]) { ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(512, 4); ctx.stroke(); }
    g.strokeStyle = '#85807544'; g.lineWidth = 1.8;
    hg.strokeStyle = '#404040'; hg.lineWidth = 3;
    for (const ctx of [g, hg]) { ctx.beginPath(); ctx.moveTo(256, 0); ctx.lineTo(256, 512); ctx.stroke(); }
    g.strokeStyle = '#77736a55'; g.lineWidth = 1.1;
    hg.strokeStyle = '#303030'; hg.lineWidth = 1.6;
    for (let i = 0; i < 7; i++) {
      const cx = rnd() * 512, cy = rnd() * 512, a = rnd(), b = rnd(), ang = rnd() * 6.28;
      for (const ctx of [g, hg]) {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
        ctx.beginPath(); ctx.moveTo(-28, 0); ctx.lineTo(-9, 8 * a); ctx.lineTo(8, -8 * b); ctx.lineTo(28, 5); ctx.stroke();
        ctx.restore();
      }
    }
  }, aniso, 0.84, 0.038, 0.011);

  // 3. Herringbone Red Brick Soling (HBB) texture: Keramat Ali Hall Road, Taltola Road, Paris Road
  const brickMat = roadMaterial((g, rnd, hg) => {
    g.fillStyle = '#c3b293'; g.fillRect(0, 0, 512, 512); // sandy mortar base
    hg.fillStyle = '#242424'; hg.fillRect(0, 0, 512, 512); // recessed mortar grooves
    const tones = ['#a4553d', '#984c36', '#b16349', '#8c4532', '#ab5c42', '#9b543e'];
    const cell = 32; // herringbone unit (each brick is 2x1 cells)
    for (let gy = -2; gy < 18; gy++) {
      for (let gx = -2; gx < 18; gx++) {
        const horiz = ((gx + gy) & 1) === 0;
        const x = gx * cell, y = gy * cell;
        const w = horiz ? cell * 2 - 3 : cell - 3;
        const h = horiz ? cell - 3 : cell * 2 - 3;
        g.fillStyle = tones[Math.floor(rnd() * tones.length)];
        g.fillRect(x + 1.5, y + 1.5, w, h);
        g.fillStyle = '#ffffff18'; g.fillRect(x + 1.5, y + 1.5, w, 3);
        const hv = 200 + Math.floor(rnd() * 44);
        hg.fillStyle = `rgb(${hv},${hv},${hv})`;
        hg.fillRect(x + 2.5, y + 2.5, w - 2, h - 2);
      }
    }
    blotches(g, rnd, 24, 58, '#8a745744', '#dfd2b555');
    scatter(g, rnd, 5000, (a) => { g.fillStyle = a < 0.5 ? '#6e3a2844' : '#e6d8b955'; g.fillRect(0, 0, 1.5, 1.5); }, 4);
  }, aniso, 0.80, 0.065, 0.022);

  // 4. Compacted Earth / Gravel path texture: ultra-dense fine gravel grit + subtle wheel ruts
  const earthMat = roadMaterial((g, rnd, hg) => {
    g.fillStyle = '#baa37d'; g.fillRect(0, 0, 512, 512);
    fillFineRoadGrit(hg, rnd, 150, 125);
    for (const x of [160, 352]) {
      g.fillStyle = '#99825c35'; g.fillRect(x - 34, 0, 68, 512);
      hg.fillStyle = 'rgba(105,105,105,0.28)'; hg.fillRect(x - 30, 0, 60, 512);
    }
    blotches(g, rnd, 36, 60, '#967d5948', '#d9c8a448');
    scatter(g, rnd, 12000, (a) => { g.fillStyle = a < 0.55 ? '#7c684862' : '#e8dec566'; g.fillRect(0, 0, 1.5, 1.3); }, 4);
  }, aniso, 0.92, 0.05, 0.012);

  const flat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  const { basin, banks, water } = buildPonds(map, aniso);

  const layers = [
    // What is folded over in the grass lay below the country, where nobody saw it
    country.mesh(grassMap, -20), campus.mesh(grassMap, -19.9), grass.mesh(grassMap, -19.8, false),
    dirt.mesh(dirtMap, -19), tiles.mesh(tileMap, -18), bank.mesh(dirtMap, -17), shoulder.mesh(dirtMap, -15),
  ];
  scene.add(...layers, basin, banks, contact.mesh(flat, -10), water);
  const roadMeshes = [
    roadLayers.earth.mesh(earthMat, -14),
    roadLayers.brick.mesh(brickMat, -13),
    roadLayers.concrete.mesh(concreteMat, -12),
    roadLayers.pitch.mesh(pitchMat, -11.5),
    roadLayers.asphalt.mesh(asphaltMat, -11),
  ];
  for (const rm of roadMeshes) if (rm) { scene.add(rm); layers.push(rm); }
  onlyVisible(scene, layers);
}
