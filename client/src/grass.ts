import * as THREE from 'three';
import type { GameMap, Pt } from '../../shared/map.ts';
import { deckHeight } from '../../shared/bridge.ts';
import { onLibrary, PATH } from '../../shared/library.ts';
import { pointInRing, type CollisionWorld } from '../../shared/collision.ts';
import { plantMaterial } from './trees.ts';

const STEP = 0.95; // meters between tufts

interface BoundedRing { ring: Pt[]; minX: number; maxX: number; minZ: number; maxZ: number }
function toBounded(ring: Pt[]): BoundedRing {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return { ring, minX, maxX, minZ, maxZ };
}
const inBounded = (x: number, z: number, list: BoundedRing[]) =>
  list.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && pointInRing(x, z, b.ring));

/** Grass tufts in a square that follows the player, with AABB pre-filtering and dynamic quality budget. */
export class Grass {
  private maxSide: number;
  private side: number;
  private mesh: THREE.InstancedMesh;
  private cells: Int32Array;
  private bare: BoundedRing[];
  private mown: BoundedRing[];
  private last = { x: Infinity, z: Infinity };
  private o = new THREE.Object3D();
  private c = new THREE.Color();
  private enabled = true;

  constructor(scene: THREE.Scene, map: GameMap, private world: CollisionWorld, maxCount: number, initialCount = maxCount) {
    this.maxSide = Math.max(1, Math.floor(Math.sqrt(Math.max(1, maxCount))));
    const n = this.maxSide * this.maxSide, pos: number[] = [], normal: number[] = [], color: number[] = [], leaf: number[] = [];
    for (let i = 0; i < 5; i++) { // 5 wider blades look just as lush with 17% fewer tris
      const a = i * 1.26 + (i % 2) * 0.35, c = Math.cos(a), s = Math.sin(a), h = 0.25 + (i % 3) * 0.07, out = 0.05 + (i % 2) * 0.07;
      const at = (r: number, w: number, y: number) => pos.push(c * r - s * w, y, s * r + c * w);
      at(out, -0.032, 0); at(out, 0.032, 0); at(out + 0.14, 0, h);
      for (const k of [0.75, 0.75, 1.2]) { normal.push(0, 1, 0); color.push(k, k, k); leaf.push(1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setAttribute('leaf', new THREE.Float32BufferAttribute(leaf, 1));
    this.mesh = new THREE.InstancedMesh(g, plantMaterial(), n);
    this.mesh.setColorAt(0, this.c);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.cells = new Int32Array(n * 2).fill(1e9);
    this.bare = [...map.areas.filter((a) => a.surface).map((a) => toBounded(a.ring)), toBounded(PATH.map(onLibrary))];
    this.mown = map.areas.filter((a) => !a.surface).map((a) => toBounded(a.ring));
    this.side = this.maxSide;
    this.setCount(initialCount);
    scene.add(this.mesh);
  }

  get object(): THREE.Object3D { return this.mesh; }

  setCount(count: number) {
    this.enabled = count > 0;
    if (!this.enabled) {
      this.mesh.visible = false;
      this.mesh.count = 0;
      return;
    }
    const nextSide = Math.min(this.maxSide, Math.max(1, Math.floor(Math.sqrt(count))));
    if (nextSide !== this.side) {
      this.side = nextSide;
      this.cells.fill(1e9);
      this.last.x = Infinity;
    }
    this.mesh.count = this.side * this.side;
  }

  update(x: number, z: number, topView: boolean) {
    if (!this.enabled) { this.mesh.visible = false; return; }
    this.mesh.visible = !topView;
    if (topView || Math.hypot(x - this.last.x, z - this.last.z) < 2.4) return;
    this.last.x = x; this.last.z = z;
    const n = this.side, cx = Math.floor(x / STEP - n / 2), cz = Math.floor(z / STEP - n / 2);
    const mod = (v: number) => ((v % n) + n) % n;
    let changed = false;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = i * n + j, gx = cx + mod(i - cx), gz = cz + mod(j - cz);
      if (this.cells[k * 2] === gx && this.cells[k * 2 + 1] === gz) continue;
      changed = true;
      this.cells[k * 2] = gx; this.cells[k * 2 + 1] = gz;
      const r = (s: number) => { const v = Math.sin(gx * 127.1 + gz * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
      const px = (gx + r(1)) * STEP, pz = (gz + r(2)) * STEP;
      const grows = this.world.isFree(px, pz) && deckHeight(px, pz) < 0 && !this.world.onRoad(px, pz, 0.7) && !inBounded(px, pz, this.bare);
      this.o.position.set(px, 0, pz); this.o.rotation.y = r(3) * 6.28;
      this.o.scale.setScalar(!grows ? 0 : inBounded(px, pz, this.mown) ? 0.35 + r(4) * 0.2 : 0.5 + r(4) * 0.6);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(k, this.o.matrix);
      this.mesh.setColorAt(k, this.c.setHSL(0.23 + r(5) * 0.05, 0.46, 0.33 + r(6) * 0.1));
    }
    if (changed) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor!.needsUpdate = true;
    }
  }
}
