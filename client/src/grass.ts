import * as THREE from 'three';
import type { GameMap, Pt } from '../../shared/map.ts';
import { deckHeight } from '../../shared/bridge.ts';
import { onLibrary, PATH } from '../../shared/library.ts';
import { pointInRing, type CollisionWorld } from '../../shared/collision.ts';
import { plantMaterial } from './trees.ts';

const STEP = 0.85; // meters between tufts

/** Grass tufts in a square that follows the player. Every map cell always grows the same tuft. */
export class Grass {
  private side: number;
  private mesh: THREE.InstancedMesh;
  private cells: Int32Array;
  private bare: { ring: Pt[] }[];
  private mown: GameMap['areas'];
  private last = { x: Infinity, z: Infinity };
  private o = new THREE.Object3D();
  private c = new THREE.Color();

  constructor(scene: THREE.Scene, map: GameMap, private world: CollisionWorld, count: number) {
    this.side = Math.floor(Math.sqrt(count));
    const n = this.side * this.side, pos: number[] = [], normal: number[] = [], color: number[] = [], leaf: number[] = [];
    for (let i = 0; i < 6; i++) { // six bent blades
      const a = i * 1.05 + (i % 2) * 0.4, c = Math.cos(a), s = Math.sin(a), h = 0.24 + (i % 3) * 0.07, out = 0.05 + (i % 2) * 0.07;
      const at = (r: number, w: number, y: number) => pos.push(c * r - s * w, y, s * r + c * w);
      at(out, -0.028, 0); at(out, 0.028, 0); at(out + 0.13, 0, h);
      for (const k of [0.75, 0.75, 1.2]) { normal.push(0, 1, 0); color.push(k, k, k); leaf.push(1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setAttribute('leaf', new THREE.Float32BufferAttribute(leaf, 1));
    this.mesh = new THREE.InstancedMesh(g, plantMaterial(), n);
    this.mesh.setColorAt(0, this.c);
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    this.cells = new Int32Array(n * 2).fill(1e9);
    this.bare = [...map.areas.filter((a) => a.surface), { ring: PATH.map(onLibrary) }];
    this.mown = map.areas.filter((a) => !a.surface);
    scene.add(this.mesh);
  }

  update(x: number, z: number, topView: boolean) {
    this.mesh.visible = !topView;
    if (topView || Math.hypot(x - this.last.x, z - this.last.z) < 1.5) return;
    this.last = { x, z };
    const n = this.side, cx = Math.floor(x / STEP - n / 2), cz = Math.floor(z / STEP - n / 2);
    const mod = (v: number) => ((v % n) + n) % n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = i * n + j, gx = cx + mod(i - cx), gz = cz + mod(j - cz); // the cell this tuft now stands for
      if (this.cells[k * 2] === gx && this.cells[k * 2 + 1] === gz) continue;
      this.cells[k * 2] = gx; this.cells[k * 2 + 1] = gz;
      const r = (s: number) => { const v = Math.sin(gx * 127.1 + gz * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
      const px = (gx + r(1)) * STEP, pz = (gz + r(2)) * STEP;
      const grows = this.world.isFree(px, pz) && deckHeight(px, pz) < 0 && !this.world.onRoad(px, pz, 0.7) && !this.bare.some((a) => pointInRing(px, pz, a.ring));
      this.o.position.set(px, 0, pz); this.o.rotation.y = r(3) * 6.28;
      this.o.scale.setScalar(!grows ? 0 : this.mown.some((a) => pointInRing(px, pz, a.ring)) ? 0.35 + r(4) * 0.2 : 0.5 + r(4) * 0.6);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(k, this.o.matrix);
      this.mesh.setColorAt(k, this.c.setHSL(0.23 + r(5) * 0.05, 0.46, 0.33 + r(6) * 0.1));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
