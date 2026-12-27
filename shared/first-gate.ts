// PSTU First Gate ("পশ্চিম গেট" / West Gate) and its Check Post guard room, from April 2025 Street View.
// Shared by the renderer and collision. Local space: x = south (right from outside), z = west (outward).
import type { Obstacle } from './collision.ts';
import type { GameMap, Pt } from './map.ts';

export const FIRST_GATE = {
  northPillar: { x0: -2.85, x1: -2.35, depth: 0.5, height: 2.45 },
  southPillar: { x0: 2.35, x1: 2.85, depth: 0.5, height: 2.45 },
  wicketPier: { x0: 4.05, x1: 4.45, depth: 0.44, height: 2.05 },
  portal: { x: 2.6, z: 0.28, top: 5.75, highBar: 5.37, lowBar: 4.25, radius: 0.095 },
  northWall: { x0: -6.8, x1: -2.85, depth: 0.3, low: 1.98, high: 2.35 },
  southWall: { x0: 4.45, x1: 7.4, depth: 0.3, low: 1.98, high: 2.05 },
  guard: { x0: 3.65, x1: 6.55, z0: -4.25, z1: -0.75, height: 2.95, plinth: 0.32, overhang: 0.65, fascia: 0.45 },
  leafHeight: 2.3,
};

/** Main vehicle leaves + south pedestrian wicket door, standing open inward (-z). */
export const FIRST_LEAVES = [
  { x: FIRST_GATE.northPillar.x1 + 0.05, length: 2.2, height: 2.3, wicket: false },
  { x: FIRST_GATE.southPillar.x0 - 0.05, length: 2.2, height: 2.3, wicket: false },
  { x: FIRST_GATE.wicketPier.x0 - 0.05, length: 1.0, height: 2.0, wicket: true },
];

export interface FirstGatePose { at: Pt; angle: number; label: string; mirror?: boolean }

/** Stands across University Road at both the west entrance (First Gate) and the east bazar entrance (Second Gate). */
export function portalGatePoses(map: GameMap): FirstGatePose[] {
  const r = map.roads.find((x) => x.id === 'w367198706');
  if (!r || r.points.length < 2) return [];
  const poses: FirstGatePose[] = [];
  // 1. First Gate ("পশ্চিম গেট") at the west entrance, facing outward (west) towards Dumki market.
  {
    const [a, b] = r.points, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const t = Math.max(0.1, (len - 6.0) / len);
    poses.push({ at: [a[0] + dx * t, a[1] + dz * t], angle: Math.atan2(-dx, -dz), label: 'পশ্চিম গেট' });
  }
  // 2. Second Gate ("দ্বিতীয় গেট") at the east entrance by Pirtola Bazar, facing outward (east) towards Market Road.
  {
    const a = r.points[r.points.length - 2], b = r.points[r.points.length - 1];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const t = Math.max(0.1, (len - 2.2) / len);
    poses.push({ at: [a[0] + dx * t, a[1] + dz * t], angle: Math.atan2(dx, dz), label: 'দ্বিতীয় গেট', mirror: true });
  }
  return poses;
}

export const firstGatePose = (map: GameMap): FirstGatePose | null => portalGatePoses(map)[0] ?? null;

export function firstGateToWorld({ at, angle, mirror }: FirstGatePose, x: number, z: number): Pt {
  const mx = mirror ? -x : x, s = Math.sin(angle), c = Math.cos(angle);
  return [at[0] + mx * c + z * s, at[1] - mx * s + z * c];
}

export function firstGateObstacles(map: GameMap): Obstacle[] {
  const { northPillar, southPillar, wicketPier, northWall, southWall, guard } = FIRST_GATE;
  return portalGatePoses(map).flatMap((pose) => {
    const box = (x0: number, x1: number, z0: number, z1: number, height: number): Obstacle => {
      const pts: Pt[] = pose.mirror
        ? [[x1, z0], [x0, z0], [x0, z1], [x1, z1]]
        : [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
      return { height, ring: pts.map(([x, z]) => firstGateToWorld(pose, x, z)) };
    };
    return [
      box(northPillar.x0, northPillar.x1, -northPillar.depth / 2, northPillar.depth / 2, northPillar.height),
      box(southPillar.x0, southPillar.x1, -southPillar.depth / 2, southPillar.depth / 2, southPillar.height),
      box(wicketPier.x0, wicketPier.x1, -wicketPier.depth / 2, wicketPier.depth / 2, wicketPier.height),
      box(northWall.x0, northWall.x1, -northWall.depth / 2, northWall.depth / 2, northWall.high),
      box(southWall.x0, southWall.x1, -southWall.depth / 2, southWall.depth / 2, southWall.high),
      box(guard.x0 - 0.15, guard.x1, guard.z0, guard.z1, guard.height + guard.fascia),
      ...FIRST_LEAVES.map((l) => box(l.x - 0.04, l.x + 0.04, -l.length, 0, 0)), // height 0: camera sees through open gate
    ];
  });
}
