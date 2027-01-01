// Street furniture of the rest of the campus, placed by eye after Street View. Shared by the renderer and collision.
// Map meters: x = east, z = south. a = direction the front faces (atan2(x, z)).
import type { Obstacle } from './collision.ts';
import type { Pt } from './map.ts';

export interface Placed { at: Pt; a: number }
export interface CampusFence { line: Pt[]; height: number; style: 'white' | 'brick' | 'low-brick' | 'mesh' }
export const CAMPUS_FENCES: CampusFence[] = [
  { style: 'white', height: 1.98, line: [[-341, -127.3], [-361, 7.7], [-366.1, 47.8]] },           // west side of the campus into First Gate
  { style: 'low-brick', height: 2.2, line: [[-380, 106], [-361.2, 119.2], [-280.5, 180.4], [-246.3, 205.2]] }, // highway NW of Main Gate
  { style: 'low-brick', height: 2.2, line: [[-197.8, 234.8], [-189, 246.5], [-165, 263], [-149, 273.5], [-138, 279.5], [-125, 284]] }, // highway SE of Main Gate
  { style: 'brick', height: 1.6, line: [[-141, 79.3], [-134.6, 80.1], [-135.4, 104]] },             // corner of Teachers Housing Road
  { style: 'mesh', height: 2.2, line: [[80, 23.2], [109, 18.3]] },                                  // school field
  { style: 'mesh', height: 2.2, line: [[113, 17.6], [146, 12]] },
];

/** Benches around the playground, along Paris Road, in the hall garden and on the Keramat Ali Hall drive. */
export const BENCHES: (Placed & { style: 'green' | 'red' | 'steel' | 'pstu' | 'pstu-flat' })[] = [
  ...Array.from({ length: 6 }, (_, i) => ({ style: 'pstu' as const, at: [-316 + i * 14, -110.8 + i * 2.2] as Pt, a: -0.16 })),
  // 4 concrete PSTU benches along the south edge of Central Playground (tucked right beside the Paris Road trees, facing into the field)
  ...[25.5, 47.5, 69.5, 80.5].map((s) => ({
    style: 'pstu' as const,
    at: [-354.25 + 0.99123 * s - 0.13236 * -4.25, 7.69 + 0.13236 * s + 0.99123 * -4.25] as Pt,
    a: 3.01,
  })),
  // 1 concrete PSTU bench on the east edge of Central Playground (west of Central Mosque, facing west into the field)
  { style: 'pstu', at: [-243.0, 3.2], a: -1.735 },
  // 4 backless concrete sitting benches along the south side of Paris Road (between brick road and Lal Komol pond, centered between palms)
  ...[19, 43, 67, 91].map((s) => ({
    style: 'pstu-flat' as const,
    at: [-354.25 + 0.9912 * s - 0.1324 * 2.55, 7.69 + 0.1324 * s + 0.9912 * 2.55] as Pt,
    a: 3.01,
  })),
  { style: 'steel', at: [-262, -168], a: -1.2 }, { style: 'steel', at: [-263, -172], a: -1.2 },
  ...[-26, -38, -50].flatMap((z) => [{ style: 'red' as const, at: [505.8, z] as Pt, a: 1.57 }, { style: 'red' as const, at: [516.2, z] as Pt, a: -1.57 }]),
];
export const LAMPS: Pt[] = [
  ...[-20, -32, -44, -56].flatMap((z): Pt[] => [[506.4, z], [515.6, z]]),
  [-120.7, 40.8], [-107.2, 81.5], [-318, -106], [-262, -98],
];
export const FLOODLIGHTS: Pt[] = [[-326, -96], [-240, -84], [-343, -8], [-249, 4]];
export const GOALS: Placed[] = [{ at: [-283.5, -101], a: 0.13 }, { at: [-296, -3], a: 0.13 + Math.PI }];
export const BUSES: Placed[] = [{ at: [-341.6, 68], a: 0.05 }, { at: [-345.6, 68.4], a: 0.05 }, { at: [-341.4, 82], a: 0.05 }];
export const EASYBIKES: Placed[] = [
  { at: [-26.2, 86.5], a: 1.45 }, { at: [43.1, 52.5], a: 0.2 }, { at: [52.5, 75.5], a: 3.1 }, { at: [-227.5, 239], a: 0.9 }, { at: [-234, 234.6], a: 0.95 },
  { at: [-368.5, 50.2], a: 1.5 }, { at: [-118, 81.1], a: 1.65 }, { at: [56.6, 169.5], a: 0.1 },
];
export const MEMORIAL = { at: [-354.4, 48.4] as Pt, radius: 2.6, scale: 1.5, a: -0.75 };
export const FLOWER_BED = { at: [-275, -170] as Pt, rx: 6, rz: 3.6 };
export const NORTH_POLES: Pt[] = [[-183.2, 25.2], [-149.3, 27.7], [-118.2, 30.8], [-86.4, 34.2], [-49.6, 36.4]];

/** Corners of a w x d rectangle around a placed object. */
export const footprint = ({ at: [x, z], a }: Placed, w: number, d: number): Pt[] =>
  ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]).map(([i, j]) => [
    x + Math.cos(a) * i * (w / 2) + Math.sin(a) * j * (d / 2), z - Math.sin(a) * i * (w / 2) + Math.cos(a) * j * (d / 2)]);
const oval = ([x, z]: Pt, rx: number, rz: number): Pt[] =>
  Array.from({ length: 14 }, (_, i): Pt => [x + Math.cos((i / 7) * Math.PI) * rx, z + Math.sin((i / 7) * Math.PI) * rz]);

export const campusWalls = (fences = CAMPUS_FENCES): Obstacle[] => fences.flatMap(({ line, height, style }) => line.slice(1).map((b, i) => {
  const a = line[i], mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return { ring: footprint({ at: mid, a: Math.atan2(b[0] - a[0], b[1] - a[1]) }, 0.24, Math.hypot(b[0] - a[0], b[1] - a[1])), height: style === 'mesh' ? 0 : height };
}));
export function campusObstacles(): Obstacle[] {
  const post = (at: Pt, height = 0) => ({ ring: footprint({ at, a: 0 }, 0.26, 0.26), height });
  return [
    ...BENCHES.map((b) => b.style === 'pstu'
      ? { ring: footprint(b, 3.92, 1.07), height: 0, top: 0.69 }
      : b.style === 'pstu-flat'
        ? { ring: footprint(b, 3.6, 0.85), height: 0, top: 0.69 }
        : { ring: footprint(b, 1.8, 0.6), height: 0, top: 0.47 }),
    ...BUSES.map((b) => ({ ring: footprint(b, 2.5, 9.4), height: 3 })),
    ...EASYBIKES.map((b) => ({ ring: footprint(b, 1.3, 2.7), height: 0 })),
    ...[...LAMPS, ...FLOODLIGHTS, ...NORTH_POLES].map((p) => post(p)),
    ...GOALS.flatMap((g) => footprint(g, 7.3, 0.01).slice(0, 2).map((p) => post(p))),
    { ring: oval(MEMORIAL.at, MEMORIAL.radius * MEMORIAL.scale, MEMORIAL.radius * MEMORIAL.scale), height: 0.8 * MEMORIAL.scale },
    { ring: oval(FLOWER_BED.at, FLOWER_BED.rx, FLOWER_BED.rz), height: 0 },
  ];
}
