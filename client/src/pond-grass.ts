import * as THREE from 'three';
import type { CollisionWorld } from '../../shared/collision.ts';
import { distToSegment } from '../../shared/collision.ts';
import { deckHeight } from '../../shared/bridge.ts';
import { cementDeckHeight } from '../../shared/pirtola-bridge.ts';
import type { GameMap } from '../../shared/map.ts';
import { random } from '../../shared/trees.ts';
import { onWidenedRoad } from '../../shared/roads.ts';
import { afterGround, BANK_MID, pondRims } from './ground.ts';
import { plantMaterial } from './trees.ts';

const CHUNK = 40; // meters; far chunks are not drawn

/** One tuft of long blades that rise, bend over and hang down towards +z. `hang`: 0 = stands, 1 = hangs far over the edge. */
function tuft(hang: number): THREE.BufferGeometry {
  const pos: number[] = [], normal: number[] = [], color: number[] = [], leaf: number[] = [], rnd = random(hang ? 77 : 78);
  for (let i = 0; i < 11; i++) {
    // Every blade turns its own way, most of them towards the water
    const turn = (rnd() - 0.5) * (hang ? 2.5 : 5.5), dx = Math.sin(turn), dz = Math.cos(turn), x0 = (rnd() - 0.5) * 0.62, z0 = (rnd() - 0.5) * 0.24, w = 0.013 + rnd() * 0.01;
    const long = 0.65 + rnd() * 0.7, up = (0.36 - hang * 0.14) * long, out = (0.1 + hang * 0.24) * long, fall = hang * (0.12 + rnd() * 0.42);
    // Root, knee and tip of the blade
    const a = [x0, -0.05, z0], b = [x0 + dx * out * 0.5, up, z0 + dz * out * 0.5], c = [x0 + dx * out * 1.35, up * (1.25 - hang * 0.45) - fall, z0 + dz * out * 1.35];
    const add = (p: number[], k: number, shade: number) => { pos.push(p[0] + dz * k, p[1], p[2] - dx * k); normal.push(0, 1, 0); color.push(shade, shade, shade); leaf.push(1); };
    const tone = 0.85 + rnd() * 0.3;
    add(a, -w, 0.55 * tone); add(a, w, 0.55 * tone); add(b, -w * 0.8, 0.9 * tone);
    add(a, w, 0.55 * tone); add(b, w * 0.8, 0.9 * tone); add(b, -w * 0.8, 0.9 * tone);
    add(b, -w * 0.8, 0.9 * tone); add(b, w * 0.8, 0.9 * tone); add(c, 0, 1.2 * tone);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('leaf', new THREE.Float32BufferAttribute(leaf, 1));
  return g;
}

/** Long grass along the edge of every pond; it hides the straight line between ground and bank. */
export class PondGrass {
  private chunks: { mesh: THREE.InstancedMesh; center: THREE.Vector3; radius: number }[] = [];

  constructor(scene: THREE.Scene, map: GameMap, world: CollisionWorld, private range: number) {
    const rnd = random(909), o = new THREE.Object3D(), c = new THREE.Color(), material = plantMaterial();
    const onWide = onWidenedRoad(world.roads);
    const lists = new Map<string, { matrix: THREE.Matrix4; color: THREE.Color }[]>();
    for (const { rim, shore } of pondRims(map)) rim.forEach((a, i) => {
      const j = (i + 1) % rim.length, b = rim[j], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const plant = (perMeter: number, hang: number, from: number, to: number, size: number) => {
        for (let n = Math.round(len * perMeter); n > 0; n--) {
          // k = along the edge; down = from the rim (0) to the line below the water (1), negative on the ground outside
          const k = rnd(), down = from + rnd() * (to - from), turn = (rnd() - 0.5) * 0.9, big = size * (0.7 + rnd() * 0.6), tone = [rnd(), rnd()];
          const x0 = a[0] + (b[0] - a[0]) * k, z0 = a[1] + (b[1] - a[1]) * k, sx = shore[i][0] + (shore[j][0] - shore[i][0]) * k, sz = shore[i][1] + (shore[j][1] - shore[i][1]) * k;
          const x = x0 + (sx - x0) * down, z = z0 + (sz - z0) * down;
          const onDrain = distToSegment(x, z, [-244.6, 33.0], [-223.65, -93.11]) < 1.25 || distToSegment(x0, z0, [-244.6, 33.0], [-223.65, -93.11]) < 1.25;
          if (onDrain || world.onRoad(x0, z0, 0.75) || world.onRoad(x, z, 0.75) || onWide(x0, z0, 0.75) || onWide(x, z, 0.75) || world.insideBuilding(x, z) || deckHeight(x, z) >= 0 || cementDeckHeight(x, z) >= 0) continue;
          o.position.set(x, down > 0 ? BANK_MID * down * 2 : 0, z);
          o.rotation.y = Math.atan2(sx - x0, sz - z0) + turn; o.scale.set(big, big, big); o.updateMatrix();
          const key = `${hang},${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
          if (!lists.has(key)) lists.set(key, []);
          lists.get(key)!.push({ matrix: o.matrix.clone(), color: c.setHSL(0.225 + tone[0] * 0.06, 0.46, 0.19 + tone[1] * 0.1).clone() });
        }
      };
      plant(3, 0, -0.55, -0.02, 0.85);  // behind the edge
      plant(4.4, 1, -0.05, 0.13, 1);      // hanging over it
      plant(1.6, 1, 0.13, 0.38, 0.7);      // a few on the bank
    });
    const shapes = [tuft(0), tuft(1)];
    for (const [key, list] of lists) {
      const mesh = afterGround(new THREE.InstancedMesh(shapes[Number(key[0])], material, list.length));
      list.forEach((t, i) => { mesh.setMatrixAt(i, t.matrix); mesh.setColorAt(i, t.color); });
      mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      this.chunks.push({ mesh, center: mesh.boundingSphere!.center, radius: mesh.boundingSphere!.radius });
      scene.add(mesh);
    }
  }

  update(x: number, z: number) {
    for (const { mesh, center, radius } of this.chunks) mesh.visible = Math.hypot(center.x - x, center.z - z) - radius < this.range;
  }
}
