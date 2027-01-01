// Size and place of the main gate, estimated from a photo. Shared by the renderer and collision.
import type { GameMap, Pt } from './map.ts';

/** Local space: x = right when seen from the highway, z = towards the highway. Meters. After photos of both sides. */
export const GATE = {
  block: { x0: -11, x1: -7.2, z0: -1.4, z1: 1.4, height: 9.1 },    // wide, with the name and the emblem
  column: { x0: -0.35, x1: 0.35, z0: -0.35, z1: 0.35, height: 6.9 },
  post: { x0: -0.55, x1: 0.55, z0: 0.35, z1: 1.05, height: 3.4 },      // "Main Gate", on the side of the highway
  tower: { x0: 7.3, x1: 8.2, z0: -1.4, z1: 1.4, height: 9.4 },
  room: { x0: 8.6, x1: 11.4, z0: -2.2, z1: -0.15, height: 2.38 },      // guard room tucked behind east wing wall (window opens through panel #2)
  beam: { x0: -9.4, x1: 9.5, z0: -2.1, z1: 2.6, y0: 6.9, y1: 8.05 },
  wall: { depth: 0.35, height: 2.38 },
  leafHeight: 3.4,
};

/** Decorative wing walls on both sides of Main Gate, in world meters (Apr 2025 Street View). */
export const MAIN_GATE_WINGS: { side: 'west' | 'east'; end: Pt; panels: number }[] = [
  { side: 'west', end: [-246.3, 205.2], panels: 6 },
  { side: 'east', end: [-197.8, 234.8], panels: 6 },
];

/** Gate leaves. x = hinge. Those of the lane beside the block stand open towards the campus; the other lane is closed, dir = where its leaves reach. */
export const LEAVES: { x: number; length: number; dir?: 1 | -1 }[] = [
  { x: GATE.block.x1 + 0.08, length: 3.3 }, { x: GATE.column.x0 - 0.08, length: 3.3 },
  { x: GATE.column.x1 + 0.04, length: 3.42, dir: 1 }, { x: GATE.tower.x0 - 0.04, length: 3.42, dir: -1 },
];

export interface GatePose { at: Pt; angle: number }

/** Stands across University Road, facing away from the campus. */
export function mainGatePose(map: GameMap): GatePose | null {
  const at = map.points.find((p) => p.name === 'Main Gate')?.at;
  if (!at) return null;
  for (const r of map.roads) {
    const i = r.points.findIndex((p) => p[0] === at[0] && p[1] === at[1]);
    if (i > 0) return { at, angle: Math.atan2(at[0] - r.points[i - 1][0], at[1] - r.points[i - 1][1]) };
  }
  return { at, angle: 0 };
}

export function gateToWorld({ at, angle }: GatePose, x: number, z: number): Pt {
  const s = Math.sin(angle), c = Math.cos(angle);
  return [at[0] + x * c + z * s, at[1] - x * s + z * c];
}

export function mainGateObstacles(map: GameMap): { ring: Pt[]; height: number }[] {
  const pose = mainGatePose(map);
  if (!pose) return [];
  const box = (x0: number, x1: number, z0: number, z1: number, height: number) => ({
    height,
    ring: ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as Pt[]).map(([x, z]) => gateToWorld(pose, x, z)),
  });
  const { block, column, post, tower, room, wall } = GATE;
  const wing = (a: Pt, b: Pt) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = ((b[1] - a[1]) / len) * (wall.depth / 2), nz = (-(b[0] - a[0]) / len) * (wall.depth / 2);
    return { height: wall.height, ring: [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]] as Pt[] };
  };
  return [
    ...[block, column, post, tower, room].map((b) => box(b.x0, b.x1, b.z0, b.z1, b.height)),
    ...MAIN_GATE_WINGS.map((w) => wing(gateToWorld(pose, w.side === 'west' ? block.x0 : tower.x1, 0), w.end)),
    ...LEAVES.map((l) => (l.dir ? box(Math.min(l.x, l.x + l.dir * l.length), Math.max(l.x, l.x + l.dir * l.length), -0.04, 0.04, 0) : box(l.x - 0.04, l.x + 0.04, -l.length, 0, 0))), // height 0: see-through for the camera
  ];
}
