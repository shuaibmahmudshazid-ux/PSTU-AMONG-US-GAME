// Where every tree stands. Shared, because trunks stop players and so must be the same for everyone.
import type { CollisionWorld } from './collision.ts';
import { pointInRing } from './collision.ts';
import type { GameMap, Pt, TreeKind } from './map.ts';

export interface Tree { at: Pt; kind: TreeKind; scale: number }
export const TRUNK: Record<TreeKind, number> = { tree: 0.24, avenue: 0.27, painted: 0.23, palm: 0.24, banana: 0.17, debdaru: 0.13 };

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
  return trees;
}
