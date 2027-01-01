// Shared footprint & collision for the under-construction 10-story Girls' Hall complex (replaces placeholder buildings e1, e2, e3).
import type { Obstacle } from './collision.ts';
import type { Pt } from './map.ts';

export const GIRLS_HALL_IDS = new Set(['e1', 'e2', 'e3']);

/** Exact 3-wing U-shaped 10-story hall layout in world meters (x = east, z = south), wrapping east/south/north around PSTU Gymnasium. */
export const GIRLS_HALL = {
  floors: 10,
  floorH: 3.15,
  parapetH: 1.25,
  // North / Back 10-story wing (left tall block seen from Central Playground in Photos 1-3, 5-6, 8)
  north: { x0: -202.0, x1: -151.0, z0: -191.5, z1: -178.0 },
  // South / Front 10-story wing (right/front tall block with iconic red-brick west end wall in Photos 1-9)
  south: { x0: -205.5, x1: -151.0, z0: -136.5, z1: -123.0 },
  // East connecting 10-story wing (visible rising behind South wing in Photo 6 & Photo 8)
  east: { x0: -164.5, x1: -151.0, z0: -178.0, z1: -136.5 },
  // Compound red-brick & white-pier boundary wall segments (with entrance opening opposite University Road)
  walls: [
    [[-208.5, -142.0], [-211.5, -114.5], [-182.5, -109.6]] as Pt[],
    [[-176.0, -109.6], [-150.0, -109.6]] as Pt[],
  ],
} as const;

const rect = (x0: number, x1: number, z0: number, z1: number, height: number): Obstacle => ({
  height,
  ring: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as Pt[],
});

export function girlsHallObstacles(): Obstacle[] {
  const g = GIRLS_HALL;
  const H = g.floors * g.floorH + g.parapetH;
  const wallObs: Obstacle[] = g.walls.flatMap((line) =>
    line.slice(1).map((b, i) => {
      const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = ((b[1] - a[1]) / len) * 0.16, nz = (-(b[0] - a[0]) / len) * 0.16;
      return { height: 2.1, ring: [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]] as Pt[] };
    }),
  );
  return [
    rect(g.north.x0, g.north.x1, g.north.z0, g.north.z1, H),
    rect(g.south.x0, g.south.x1, g.south.z0, g.south.z1, H),
    rect(g.east.x0, g.east.x1, g.east.z0, g.east.z1, H),
    rect(-160.5, -155.5, -114.0, -109.8, 2.8), // Corner guardroom box
    ...wallObs,
  ];
}
