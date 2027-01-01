// Things along the main road (Main Gate to the TSC), placed by eye after looking at the street.
// Shared by the renderer and collision. Map meters: x = east, z = south.
import type { Obstacle } from './collision.ts';
import type { Pt } from './map.ts';

export interface Fence { line: Pt[]; height: number; style: 'grey' | 'brick' | 'red-white' }
/** East side: red-framed white wall from Main Gate up to before Admin Building (with open site gateway at z = 157.5..164.5); grey wall past teachers' lane. */
export const FENCES: Fence[] = [
  { style: 'red-white', height: 1.7, line: [[-204.9, 209], [-203.39, 164.5]] },
  { style: 'red-white', height: 1.7, line: [[-203.16, 157.5], [-202.8, 147], [-202.2, 140]] },
  { style: 'grey', height: 1.7, line: [[-202.1, 138], [-199.8, 101.5], [-199.6, 78.6], [-197.2, 75.4], [-141, 79.3]] },
  { style: 'brick', height: 1.15, line: [[-187, 5.5], [-191.6, 6], [-190.8, 24.5], [-186, 25]] },
];

export const POLES: { east: Pt[]; west: Pt[] } = {
  east: [[-210, 205], [-206.4, 174], [-203.4, 143.3], [-201.1, 112.7], [-197.5, 60.5], [-192.4, 24.6], [-191, 3.2], [-188.6, -25], [-184.9, -52], [-178.5, -95.1]],
  west: [[-219.5, 142.8], [-211.2, 58], [-203.3, 7], [-201.5, -32.8]],
};
export const BOLLARDS: Pt[] = [[-224, 172], [-221.9, 161.8], [-219.6, 152], [-216.6, 122.2], [-215.6, 119], [-213.5, 86], [-213.4, 80.4]];
export const FOUNTAIN = { at: [-218, 106] as Pt, radius: 2.5 };
export const BUST: Pt = [-223.8, 111.5];
export const PLAQUE: Pt = [-214, 100.5];
export const MAILBOX: Pt = [-213.4, 98.8];
export const STATUE: Pt = [-221, 75.5];
export const PLANTERS: Pt[] = [[-179.4, -74.6], [-179.2, -78], [-177.3, -93.7]];
export const FLOWER_RING = { at: [-203.5, -26.2] as Pt, radius: 1.5 };

const square = ([x, z]: Pt, r: number): Pt[] => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
const round = ([x, z]: Pt, r: number): Pt[] =>
  Array.from({ length: 12 }, (_, i): Pt => [x + Math.cos((i / 6) * Math.PI) * r, z + Math.sin((i / 6) * Math.PI) * r]);

/** The boundary walls. Apart from the rest, because the trees were planted before these walls were moved. */
export const roadsideWalls = (fences = FENCES): Obstacle[] => fences.flatMap(({ line, height }) => line.slice(1).map((b, i) => {
    const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = ((b[1] - a[1]) / len) * 0.12, nz = (-(b[0] - a[0]) / len) * 0.12;
    return { height, ring: [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]] as Pt[] };
  }));

export function roadsideObstacles(): Obstacle[] {
  return [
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
