// Size and place of the main gate, estimated from a photo. Shared by the renderer and collision.
import type { GameMap, Pt } from './map.ts';

/** Local space: x = right when seen from the highway, z = towards the highway. Meters. */
export const GATE = {
  block: { x0: -7.5, x1: -4.6, depth: 1.3, height: 7.6 },
  booth: { x0: -1.2, x1: 1.2, depth: 2.4, height: 4.4 },
  pillar: { x0: 4.9, x1: 5.9, depth: 1.5, height: 8.3 },
  pier: { x0: 7.1, x1: 7.7, depth: 0.7, height: 3.5 },
  beam: { x0: -6.8, x1: 7.2, z0: -1.2, z1: 1.5, y0: 6.1, y1: 6.8 },
  wall: { depth: 0.35, height: 2.05 },
  leafHeight: 3.2,
};

/** Decorative wing walls on both sides of Main Gate, in world meters (Apr 2025 Street View). */
export const MAIN_GATE_WINGS: { side: 'west' | 'east'; end: Pt; panels: number }[] = [
  { side: 'west', end: [-247.8, 207.2], panels: 6 },
  { side: 'east', end: [-197.8, 234.8], panels: 6 },
];

/** Gate leaves, all standing open towards the campus. x = hinge. */
export const LEAVES = [
  { x: GATE.block.x1 + 0.08, length: 1.65 },
  { x: GATE.booth.x0 - 0.08, length: 1.65 },
  { x: GATE.booth.x1 + 0.08, length: 1.8 },
  { x: GATE.pillar.x0 - 0.08, length: 1.8 },
  { x: GATE.pier.x0 - 0.05, length: 1.1 },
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
  const { block, booth, pillar, pier, wall } = GATE;
  const wing = (a: Pt, b: Pt) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = ((b[1] - a[1]) / len) * (wall.depth / 2), nz = (-(b[0] - a[0]) / len) * (wall.depth / 2);
    return { height: wall.height, ring: [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]] as Pt[] };
  };
  return [
    ...[block, booth, pillar, pier].map((b) => box(b.x0, b.x1, -b.depth / 2, b.depth / 2, b.height)),
    ...MAIN_GATE_WINGS.map((w) => wing(gateToWorld(pose, w.side === 'west' ? block.x0 : pier.x1, 0), w.end)),
    ...LEAVES.map((l) => box(l.x - 0.04, l.x + 0.04, -l.length, 0, 0)), // height 0: see-through for the camera
  ];
}
