// Things along the main road (Main Gate to the TSC), placed by eye after looking at the street.
// Shared by the renderer and collision. Map meters: x = east, z = south.
import type { Obstacle } from './collision.ts';
import type { Pt } from './map.ts';

export interface Fence { line: Pt[]; height: number; style: 'grey' | 'brick' }
/** East side: grey wall with piers. The gap at z = 138..140 is the gate to the teachers' lane. */
export const FENCES: Fence[] = [
  { style: 'grey', height: 1.7, line: [[-204.9, 209], [-204.2, 147], [-203.5, 140]] },
  { style: 'grey', height: 1.7, line: [[-203.3, 138], [-201, 89.5], [-200, 73.6], [-141, 77.8]] },
  { style: 'brick', height: 1.15, line: [[-187, 5.5], [-191.6, 6], [-190.8, 24.5], [-186, 25]] },
];

export const POLES: { east: Pt[]; west: Pt[] } = {
  east: [[-210, 205], [-208.6, 174], [-205.6, 143], [-202.8, 112], [-197.7, 60.5], [-192.4, 24.9], [-191, 3.2], [-188.6, -25], [-185.7, -52], [-181.6, -96.4]],
  west: [[-218.2, 143], [-210.3, 58.2], [-203.3, 7], [-200.4, -33.1]],
};
export const BOLLARDS: Pt[] = [[-221.6, 172], [-220.6, 162], [-219.6, 152], [-216.1, 124], [-215.6, 119], [-213.5, 86], [-213, 80]];
export const FOUNTAIN = { at: [-218, 106] as Pt, radius: 2.5 };
export const BUST: Pt = [-223.8, 111.5];
export const PLAQUE: Pt = [-214, 100.5];
export const MAILBOX: Pt = [-213.4, 98.8];
export const STATUE: Pt = [-221, 75.5];
export const PLANTERS: Pt[] = [[-182.1, -71.8], [-181.2, -78], [-180.6, -94.6]];
export const FLOWER_RING = { at: [-202.8, -28] as Pt, radius: 1.5 };

const square = ([x, z]: Pt, r: number): Pt[] => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
const round = ([x, z]: Pt, r: number): Pt[] =>
  Array.from({ length: 12 }, (_, i): Pt => [x + Math.cos((i / 6) * Math.PI) * r, z + Math.sin((i / 6) * Math.PI) * r]);

export function roadsideObstacles(): Obstacle[] {
  const walls = FENCES.flatMap(({ line, height }) => line.slice(1).map((b, i) => {
    const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = ((b[1] - a[1]) / len) * 0.12, nz = (-(b[0] - a[0]) / len) * 0.12;
    return { height, ring: [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]] as Pt[] };
  }));
  return [
    ...walls,
    ...[...POLES.east, ...POLES.west].map((p) => ({ ring: square(p, 0.14), height: 0 })), // height 0: the camera ignores it
    { ring: round(FOUNTAIN.at, FOUNTAIN.radius), height: 0.5 },
    { ring: round(FLOWER_RING.at, FLOWER_RING.radius), height: 0.5 },
    ...PLANTERS.flatMap((p) => [{ ring: round(p, 1.5), height: 0.5, top: 0.5 }, { ring: square(p, 0.12), height: 0 }]), // and the plant in it
    { ring: square(BUST, 0.6), height: 1.6 },
    { ring: square(PLAQUE, 0.6), height: 1.2 },
    { ring: square(MAILBOX, 0.25), height: 1.2 },
    { ring: square(STATUE, 1.6), height: 1.2 },
  ];
}
