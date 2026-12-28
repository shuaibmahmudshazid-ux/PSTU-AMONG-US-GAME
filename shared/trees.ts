// Where every tree stands. Shared, because trunks stop players and so must be the same for everyone.
import type { CollisionWorld } from './collision.ts';
import { pointInRing } from './collision.ts';
import type { GameMap, Pt, TreeKind } from './map.ts';

/** late: added by hand after the others, and drawn after them, so that no other tree changes its look. */
export interface Tree { at: Pt; kind: TreeKind; scale: number; late?: boolean }
export const TRUNK: Record<TreeKind, number> = { tree: 0.24, avenue: 0.27, painted: 0.23, palm: 0.24, banana: 0.17, debdaru: 0.13 };

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Paris Road, walking from First Gate: ordinary trees on the left, coconut palms on the right between road and pond. */
const PARIS: { from: Pt; to: Pt; trees: number[]; palms: number[] } = {
  from: [-354.25, 7.69], to: [-199.53, 28.35], // meters along the road
  trees: [9, 20, 31, 42, 53, 64, 75, 86, 97, 108, 128, 140], palms: Array.from({ length: 23 }, (_, i) => 10 + i * 6),
};
/** Kept low, so that the front of a building can be seen from far away. `out` = direction its front faces. */
const LOW_TREES: { front: Pt; out: Pt; deep: number; left: number; right: number; size: number }[] = [
  { front: [-277.2, -128.9], out: [-0.109, 0.994], deep: 26, left: 40, right: 50, size: 0.4 }, // Zia Hall, seen from the playground
];
const PALMS: Pt[] = [[-176.4, -96.2], [-175.2, -75.6]]; // beside the library front

/** `world` must not hold any trunks yet. */
export function plantTrees(map: GameMap, world: CollisionWorld): Tree[] {
  const rnd = random(20020708), size = random(8), trees: Tree[] = [];
  const add = (x: number, z: number, kind: TreeKind) => trees.push({ at: [x, z], kind, scale: 0.75 + size() * 0.55 });
  for (const { line, spacing, kind } of map.rows) line.slice(1).forEach((b, i) => {
    const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = spacing * 0.4; s < len; s += spacing) {
      const x = a[0] + ((b[0] - a[0]) * s) / len + (rnd() - 0.5) * 0.4, z = a[1] + ((b[1] - a[1]) * s) / len + (rnd() - 0.5) * 0.4;
      if (world.isFree(x, z) && !world.onRoad(x, z, 0.3)) add(x, z, kind);
    }
  });
  for (const [x, z] of PALMS) add(x, z, 'palm');
  const planted = trees.map((t) => t.at), { minX, maxX, minZ, maxZ } = map.bounds, r = 2.4;
  const hasRoom = (x: number, z: number) => !map.areas.some((a) => pointInRing(x, z, a.ring)) && !world.onRoad(x, z, 1.6)
    && world.isFree(x, z) && world.isFree(x + r, z) && world.isFree(x - r, z) && world.isFree(x, z + r) && world.isFree(x, z - r);
  for (const { ring, spacing: step, kind } of map.trees) {
    // Jittered grid: even cover without visible rows. Palms stay in straight rows.
    const jitter = kind === 'palm' ? 0.25 : 0.8, xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    for (let gx = Math.max(minX + 2, Math.min(...xs)); gx < Math.min(maxX - 2, Math.max(...xs)); gx += step) {
      for (let gz = Math.max(minZ + 2, Math.min(...zs)); gz < Math.min(maxZ - 2, Math.max(...zs)); gz += step) {
        const x = gx + rnd() * step * jitter, z = gz + rnd() * step * jitter;
        if (pointInRing(x, z, ring) && hasRoom(x, z) && !planted.some((p) => Math.abs(p[0] - x) < 3 && Math.abs(p[1] - z) < 3)) add(x, z, kind);
      }
    }
  }
  // Last, so that all other trees keep their places and sizes.
  const { from: [x0, z0], to: [x1, z1] } = PARIS, len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len;
  // The map has palms on the left. They are taken out only now, because planting them decides where later trees stand.
  const others = trees.filter(({ at: [x, z], kind }) => {
    const along = (x - x0) * dx + (z - z0) * dz, right = (z - z0) * dx - (x - x0) * dz;
    return kind !== 'palm' || along < 0 || along > len || right > 0 || right < -6;
  });
  trees.splice(0, trees.length, ...others);
  const beside = (along: number, right: number, kind: TreeKind) => {
    const x = x0 + dx * along - dz * right, z = z0 + dz * along + dx * right;
    if (world.isFree(x, z) && !trees.some((t) => Math.hypot(t.at[0] - x, t.at[1] - z) < 3)) { add(x, z, kind); trees.at(-1)!.late = true; }
  };
  for (const s of PARIS.trees) beside(s, -3.2, 'tree');
  for (const s of PARIS.palms) beside(s, 2.9, 'palm');
  for (const t of trees) for (const { front, out, deep, left, right, size } of LOW_TREES) {
    const x = t.at[0] - front[0], z = t.at[1] - front[1], ahead = x * out[0] + z * out[1], aside = x * out[1] - z * out[0];
    if (ahead > -4 && ahead < deep && aside > -left && aside < right) t.scale *= size;
  }
  return trees;
}
