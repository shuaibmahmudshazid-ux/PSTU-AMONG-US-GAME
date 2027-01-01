// Where every tree stands. Shared, because trunks stop players and so must be the same for everyone.
import type { CollisionWorld } from './collision.ts';
import { distToSegment, pointInRing } from './collision.ts';
import { buildingHeight, type GameMap, type Pt, type TreeKind } from './map.ts';
import { besideRoads, type RoadShape } from './roads.ts';

/** late: added by hand after the others, and drawn after them, so that no other tree changes its look. */
export interface Tree { at: Pt; kind: TreeKind; scale: number; late?: boolean; turn?: number }
export const TRUNK: Record<TreeKind, number> = { tree: 0.24, avenue: 0.27, painted: 0.23, palm: 0.24, banana: 0.17, debdaru: 0.13, tunnel: 0.3 };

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
  { front: [-219.9, 215.7], out: [0.108, -0.994], deep: 16, left: 0, right: 15, size: 0.5 }, // the name on the back of Main Gate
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
  // Keep the open concrete drain (Lal Komol pond -> behind Shaheed Minar) and the new building's north construction yard clear of tree trunks
  const drainA: Pt = [-243.9, 29.2], drainB: Pt = [-223.65, -93.11];
  return trees.filter(({ at: [x, z] }) => distToSegment(x, z, drainA, drainB) > 2.2 && !(x > -204 && x < -157 && z > 155 && z < 167));
}

/** How far the leaves reach from the trunk, and how high the lowest hang, at scale 1 (the shapes are in client/src/trees.ts). */
const CROWN: Record<TreeKind, { reach: number; low: number }> = {
  tree: { reach: 4.5, low: 1.7 }, avenue: { reach: 4.8, low: 4.5 }, painted: { reach: 3.3, low: 5.5 }, palm: { reach: 3.3, low: 5.5 }, banana: { reach: 2.3, low: 1 }, debdaru: { reach: 1.85, low: 0.6 }, tunnel: { reach: 9, low: 6.5 },
};
const TOUCH = 0.45; // tips of leaves may go this far into a wall
const BLOCK = 90;   // squares of client/src/trees.ts: a tree that changed its square would change the looks of others

/** Trees whose leaves would grow into a building step away from it; where there is too little room they are smaller. */
export function clearWalls(trees: Tree[], map: GameMap, shapes: Map<string, RoadShape>, world: CollisionWorld): Tree[] {
  const walls = [...map.buildings.map((b) => ({ rings: [b.outer, ...b.holes], height: buildingHeight(b) })), ...map.houses.map((h) => ({ rings: [h.ring], height: h.h }))].map((w) => {
    const xs = w.rings[0].map((p) => p[0]), zs = w.rings[0].map((p) => p[1]);
    return { ...w, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
  });
  const beside = besideRoads(shapes), now = trees.slice(), square = (v: number) => Math.floor(v / BLOCK);
  trees.forEach((t, n) => {
    const { reach, low } = CROWN[t.kind], [x0, z0] = t.at, wide = reach * t.scale, far = wide + 4;
    const near: [Pt, Pt][] = [];
    for (const { rings, height, box } of walls) {
      if (height <= low * t.scale || x0 < box[0] - far || x0 > box[2] + far || z0 < box[1] - far || z0 > box[3] + far) continue;
      for (const ring of rings) ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if (distToSegment(x0, z0, a, b) < far) near.push([a, b]); });
    }
    if (!near.length) return;
    const room = (x: number, z: number) => { let d = far; for (const [a, b] of near) d = Math.min(d, distToSegment(x, z, a, b)); return d; };
    const need = wide - TOUCH;
    let best = room(x0, z0), at = t.at;
    if (best >= need) return;
    const others = now.filter((o, k) => k !== n && Math.abs(o.at[0] - x0) < 6 && Math.abs(o.at[1] - z0) < 6);
    for (let r = 0.25; r <= 4 && best < need; r += 0.25) for (let i = 0; i < 24; i++) {
      const p: Pt = [x0 + Math.cos((i / 12) * Math.PI) * r, z0 + Math.sin((i / 12) * Math.PI) * r], free = room(p[0], p[1]);
      if (free <= best + 0.05 || square(p[0]) !== square(x0) || square(p[1]) !== square(z0)) continue;
      if (!world.isFree(...p) || world.onRoad(...p, 0.3)) continue;
      if (others.some((o) => Math.hypot(o.at[0] - p[0], o.at[1] - p[1]) < Math.min(2, Math.hypot(o.at[0] - x0, o.at[1] - z0)))) continue;
      if (map.areas.some((a) => pointInRing(...p, a.ring)) || beside(p, 0.8) !== p) continue;
      best = free; at = p;
    }
    if (at !== t.at || best < need) now[n] = { ...t, at, scale: Math.max(t.scale * 0.6, Math.min(t.scale, (best + TOUCH) / reach)) };
  });
  return now;
}
