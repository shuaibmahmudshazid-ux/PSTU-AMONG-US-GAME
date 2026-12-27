import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { random, type Tree } from '../../shared/trees.ts';
import { clock } from './sky.ts';

const CHUNK = 90;      // meters; each chunk is one draw call and is culled as a whole
const FOG_END = 460;

const BARK = 0x6b5038, LIME = 0xf1efe8, RED = 0xc3352b;

/** Part of a tree. Leaves take the colour of each instance and sway; the rest keeps its own colour. */
function part(g: THREE.BufferGeometry, hex: number, leaf: boolean, center?: THREE.Vector3) {
  const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, n = p.count;
  flat.computeVertexNormals();
  flat.computeBoundingBox();
  const { min, max } = flat.boundingBox!, c = new THREE.Color(hex), color: number[] = [], v = new THREE.Vector3(), normal = flat.attributes.normal;
  for (let i = 0; i < n; i++) {
    const k = leaf ? 0.62 + 0.6 * ((p.getY(i) - min.y) / (max.y - min.y || 1)) : 1; // darker underneath
    color.push(c.r * k, c.g * k, c.b * k);
    if (!center) continue;
    v.fromBufferAttribute(p, i).sub(center).normalize().multiplyScalar(1.4).add(new THREE.Vector3().fromBufferAttribute(normal, i)).normalize();
    normal.setXYZ(i, v.x, v.y, v.z); // round shading with a hint of facets
  }
  flat.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  flat.setAttribute('leaf', new THREE.Float32BufferAttribute(new Array(n).fill(leaf ? 1 : 0), 1));
  flat.deleteAttribute('uv');
  return flat;
}
const trunk = (r0: number, r1: number, y0: number, y1: number, sides: number, hex = BARK) =>
  part(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides, 1, true).translate(0, (y0 + y1) / 2, 0), hex, false);

/** Crown made of a few lumpy balls: [x, y, z, radius]. */
function crown(balls: number[][], detail: number) {
  const center = new THREE.Vector3(0, balls.reduce((s, b) => s + b[1], 0) / balls.length - 0.6, 0);
  const merged = mergeGeometries(balls.map(([x, y, z, r], n) => {
    const g = new THREE.IcosahedronGeometry(r, n ? Math.min(detail, 1) : detail), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = 1 + 0.11 * Math.sin(a * 2.7 + n * 2) * Math.cos(c * 3.1 + b * 2.3);
      p.setXYZ(i, a * k + x, b * k * 0.86 + y, c * k + z);
    }
    return g;
  }))!;
  return part(merged, 0xffffff, true, center);
}
const treeGeometry = (near: boolean) => mergeGeometries([
  trunk(0.24, 0.13, 0, 3.8, near ? 6 : 3),
  near ? crown([[0, 5.2, 0, 2.1], [1.3, 4.6, 0.5, 1.35], [-1.1, 4.7, 0.9, 1.3], [-0.2, 4.5, -1.4, 1.35]], 1) : crown([[0, 5, 0, 2.5]], 0),
])!;
/** Tall street tree with a bare trunk, limewashed at the foot under a red ring. */
const avenueGeometry = (near: boolean) => mergeGeometries([
  trunk(0.27, 0.25, 0, 1.05, near ? 8 : 4, LIME), trunk(0.255, 0.25, 1.05, 1.22, near ? 8 : 4, RED), trunk(0.24, 0.13, 1.22, 6.8, near ? 8 : 4),
  ...(near ? [part(new THREE.CylinderGeometry(0.05, 0.1, 2.6, 5, 1, true).rotateZ(-0.7).translate(0.85, 5.9, 0), BARK, false), part(new THREE.CylinderGeometry(0.05, 0.1, 2.4, 5, 1, true).rotateX(0.7).translate(0, 5.6, 0.8), BARK, false)] : []),
  near ? crown([[0, 8.8, 0, 2.2], [1.7, 7.5, 0.3, 1.5], [-1.4, 7.7, -0.8, 1.5], [0.1, 7.2, 1.7, 1.4]], 1) : crown([[0, 8.2, 0, 2.6]], 0),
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

/** Weeping mast tree, planted in rows. */
const debdaruGeometry = (near: boolean) => mergeGeometries([
  trunk(0.13, 0.1, 0, 0.9, 5, LIME), trunk(0.1, 0.09, 0.9, 1.6, 5),
  near ? crown([[0, 2.6, 0, 1], [0, 1.7, 0, 0.95], [0.1, 3.6, 0, 0.85], [-0.05, 4.6, 0.05, 0.6], [0, 5.3, 0, 0.35]], 1)
    : part(new THREE.IcosahedronGeometry(1, 0).scale(0.95, 2.4, 0.95).translate(0, 3.2, 0), 0xffffff, true),
])!;

/** Lambert material where only the leaves take the instance colour, and sway in the wind. */
export function plantMaterial() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = clock;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float leaf; uniform float wind;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb = color.rgb * mix(vec3(1.0), instanceColor.rgb, leaf);\n#endif')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        float phase = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
        transformed.xz += leaf * vec2(sin(wind * 1.3 + phase + position.y * 0.4), cos(wind * 1.05 + phase * 1.7 + position.x)) * 0.014 * position.y;
        #endif`);
  };
  return material;
}

interface Chunk { center: THREE.Vector3; near: THREE.InstancedMesh; far: THREE.InstancedMesh }

export class Trees {
  private chunks: Chunk[] = [];
  count = 0;

  /** near: full detail inside this distance. */
  constructor(scene: THREE.Scene, trees: Tree[], private near: number) {
    const rnd = random(5), spots = new Map<string, Tree[]>();
    for (const t of trees) {
      const key = `${t.kind},${Math.floor(t.at[0] / CHUNK)},${Math.floor(t.at[1] / CHUNK)}`, list = spots.get(key);
      if (list) list.push(t); else spots.set(key, [t]);
    }

    const shapes = {
      tree: { near: treeGeometry(true), far: treeGeometry(false) },
      avenue: { near: avenueGeometry(true), far: avenueGeometry(false) },
      painted: { near: palmGeometry(true, true), far: palmGeometry(false, true) },
      banana: { near: bananaGeometry(true), far: bananaGeometry(false) },
      palm: { near: palmGeometry(true), far: palmGeometry(false) },
      debdaru: { near: debdaruGeometry(true), far: debdaruGeometry(false) },
    };
    const material = plantMaterial();
    const o = new THREE.Object3D(), c = new THREE.Color();
    for (const list of spots.values()) {
      const shape = shapes[list[0].kind];
      const near = new THREE.InstancedMesh(shape.near, material, list.length);
      list.forEach(({ at, scale: s }, i) => {
        o.position.set(at[0], 0, at[1]);
        o.rotation.y = rnd() * 6.28;
        o.scale.set(s, s * (0.9 + rnd() * 0.3), s);
        o.updateMatrix();
        near.setMatrixAt(i, o.matrix);
        near.setColorAt(i, c.setHSL(0.23 + rnd() * 0.08, 0.44, 0.27 + rnd() * 0.1));
      });
      near.computeBoundingSphere();
      const far = new THREE.InstancedMesh(shape.far, material, list.length);
      far.instanceMatrix = near.instanceMatrix;
      far.instanceColor = near.instanceColor;
      far.boundingSphere = near.boundingSphere;
      this.chunks.push({ near, far, center: near.boundingSphere!.center });
      near.castShadow = far.castShadow = near.receiveShadow = true;
      this.count += list.length;
      scene.add(near, far);
    }
  }

  update(x: number, z: number, topView: boolean) {
    for (const { near, far, center } of this.chunks) {
      const d = Math.hypot(center.x - x, center.z - z) - CHUNK * 0.6;
      near.visible = !topView && d < this.near;
      far.visible = topView || (!near.visible && d < FOG_END);
    }
  }
}
