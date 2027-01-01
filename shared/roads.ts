// How wide the roads really are. The map only knows a rough width; the bitumen roads are made wider where there is room.
// Shared, because the trees beside them move aside, and trunks stop players.
import type { CollisionWorld } from './collision.ts';
import type { GameMap, Pt } from './map.ts';
import type { Tree } from './trees.ts';

export type RoadType = 'asphalt' | 'pitch' | 'concrete' | 'brick' | 'earth';
type Road = GameMap['roads'][number];
const HALL_CONCRETE_IDS = new Set([
  'w367201587', // Pirtola / Zero point Bridge
  'w367207567', // Keramat Ali Hall Road (from Pirtola Bridge to the end of Hall Road)
  'w1064499084', // Bijoy-24 Hall road
  'w342378106', // Pirtola Bazar road
]);
export function roadTypeOf(r: Road): RoadType {
  if (r.kind === 'secondary') return 'asphalt'; // Dumki - Bauphal - Dashmina - Galachipa Highway (with dashed centerline)
  if (r.surface === 'sett' || r.surface === 'paving_stones') return 'brick'; // Paris Road & Taltola Road (HBB red brick)
  if (HALL_CONCRETE_IDS.has(r.id) || r.surface === 'concrete') return 'concrete'; // Pirtola Bridge to end of Hall Road
  if (r.surface === 'grass' || r.surface === 'mud' || r.surface === 'fine_gravel' || r.surface === 'wood') return 'earth';
  if (r.kind === 'path' && !r.surface) return 'earth';
  return 'pitch'; // All main campus roads (University Road, Hospital Road, Sher-e-Bangla Hall Rd, etc.) = dark bitumen pitch!
}

/** Wanted distance from the middle to the edge. */
const wanted = (r: Road) => r.width / 2 + (r.kind === 'secondary' ? 3.5 : r.width >= 8 ? 3.5 : r.width >= 4 ? 3 : 1.3);
const widened = (r: Road) => roadTypeOf(r) === 'pitch' || roadTypeOf(r) === 'asphalt';
export const drawnWidth = (r: Road) => (widened(r) ? wanted(r) * 2 : r.width);

/** A road as it is drawn: points every few meters, and the distance to the edge on both sides of each. Right = +90 degrees (x east, z south). */
export interface RoadShape { id: string; line: Pt[]; left: number[]; right: number[] }
const STEP = 3, VERGE = 0.7; // VERGE: ground left beside water
const HIGHWAY_END = 'w1027457674'; // stops at the edge of the highway instead of in its middle

/** Before any trunk is known to `world`: trees give way to roads, not the other way round. */
export function shapeRoads(map: GameMap, world: CollisionWorld): Map<string, RoadShape> {
  const shapes = new Map<string, RoadShape>();
  for (const r of map.roads) {
    if (!widened(r) || r.bridge) continue;
    const points = r.points.slice(), line: Pt[] = [];
    if (r.id === HIGHWAY_END) { const a = points.at(-2)!, b = points.at(-1)!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; points[points.length - 1] = [b[0] - ((b[0] - a[0]) / l) * 3, b[1] - ((b[1] - a[1]) / l) * 3]; }
    points.slice(1).forEach((b, i) => { const a = points[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP)); for (let k = 0; k < n; k++) line.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
    line.push(points.at(-1)!);
    const half = r.width / 2, want = wanted(r);
    /** Free room beside every point, at most `most` of it. */
    const roomOn = (s: 1 | -1, most: number[]) => line.map(([x, z], i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * s, nz = ((b[0] - a[0]) / l) * s;
      let o = half;
      while (o < most[i] && world.isFree(x + nx * (o + 0.1), z + nz * (o + 0.1)) && !world.inWater(x + nx * (o + VERGE), z + nz * (o + VERGE))) o += 0.1;
      return Math.min(o, most[i]);
    });
    const near = (f: (v: number[]) => number, v: number[]) => v.map((_, i) => f(v.slice(Math.max(0, i - 3), i + 4)));
    const soft = (room: number[]) => near((v) => v.reduce((p, q) => p + q, 0) / v.length, near((v) => Math.min(...v), room)); // narrows and widens gently
    // Where a pond or a house takes room on one side, the other side gets it
    const all = line.map(() => want), left = roomOn(-1, all), right = roomOn(1, all), share = (other: number[]) => other.map((o) => want + Math.min(want - o, 3));
    const sides = { left: soft(roomOn(-1, share(right))), right: soft(roomOn(1, share(left))) };
    shapes.set(r.id, { id: r.id, line, ...sides });
  }
  return shapes;
}

/** Finds out whether something stands on a widened road or closer than `gap` to it, and how far it has to move to its edge. */
function inTheWayOf(shapes: Map<string, RoadShape>) {
  const all = [...shapes.values()];
  return ([x, z]: Pt, gap: number) => {
    for (const { line, left, right } of all) for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      if (Math.abs(x - a[0]) > 12 || Math.abs(z - a[1]) > 12) continue;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, u = (x - a[0]) * dx + (z - a[1]) * dz, v = (z - a[1]) * dx - (x - a[0]) * dz;
      if (u < -0.6 || u > l + 0.6) continue;
      const edge = (v < 0 ? left : right)[i] + gap;
      if (Math.abs(v) < edge) return { dx, dz, out: (edge + 0.05 - Math.abs(v)) * Math.sign(v || 1) };
    }
    return null;
  };
}

/** True if (x, z) lies on a widened pitch/asphalt road or within `gap` meters of its edge. */
export function onWidenedRoad(shapes: Map<string, RoadShape>) {
  const inTheWay = inTheWayOf(shapes);
  return (x: number, z: number, gap = 0): boolean => inTheWay([x, z], gap) !== null;
}

/** For bushes: the nearest place at least `gap` beside the widened roads, or null where there is none. */
export function besideRoads(shapes: Map<string, RoadShape>) {
  const inTheWay = inTheWayOf(shapes);
  return (at: Pt, gap: number): Pt | null => {
    for (let i = 0; i < 4; i++) { // where roads meet, leaving one can lead onto another
      const hit = inTheWay(at, gap);
      if (!hit) return at;
      at = [at[0] - hit.dz * hit.out, at[1] + hit.dx * hit.out];
    }
    return inTheWay(at, gap - 0.1) ? null : at;
  };
}

/** Trees that would stand on a widened road move out to its edge; where there is no room they are left out. */
export function clearRoads(trees: Tree[], shapes: Map<string, RoadShape>, world: CollisionWorld): Tree[] {
  const GAP = 0.8, inTheWay = inTheWayOf(shapes);
  return trees.flatMap((t) => {
    const hit = inTheWay(t.at, GAP);
    if (!hit) return [t];
    const at: Pt = [t.at[0] - hit.dz * hit.out, t.at[1] + hit.dx * hit.out];
    return world.isFree(...at) && !inTheWay(at, GAP - 0.1) ? [{ ...t, at }] : [];
  });
}
