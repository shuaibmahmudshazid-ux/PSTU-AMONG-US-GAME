// Front of the Central Library, measured by eye from the street and from above.
// It faces west, to Hospital Road. u = to the right (south) as seen from the road, v = out from the main block.
import type { Obstacle } from './collision.ts';
import type { Pt } from './map.ts';

export const LIBRARY = 'w367264590';
export const LIBRARY_AT: Pt = [-169, -86];
export const LIBRARY_TOP = 8.6; // the front stands higher than the block behind it
export const onLibrary = ([u, v]: Pt): Pt => [LIBRARY_AT[0] - v, LIBRARY_AT[1] + u];

/** Folded brick front from left to right: two splayed wings and a recess with the door. */
export const FRONT: Pt[] = [[-6.6, 0], [-6.6, 4.7], [-3.2, 3.3], [-3.2, 3.8], [-2, 2.5], [2, 2.5], [3.2, 3.8], [3.2, 3.3], [6.6, 4.7], [6.6, 0]];
export const CANOPY: Pt[] = [[-4.1, 3.4], [-4.1, 4.5], [1.9, 6.6], [3.5, 6.1], [3.9, 3.4]];
export const PIERS: Pt[] = [[-3.5, 4.1], [3.4, 4.1]];
export const PATH: Pt[] = [[-4.6, 13.6], [-3, 4.4], [3, 4.4], [4.6, 14.6]];
export const POTS: Pt[] = [[-178.7, -91.2], [-180, -80.3]];

const box = ([u, v]: Pt, r: number): Pt[] => ([[u - r, v - r], [u + r, v - r], [u + r, v + r], [u - r, v + r]] as Pt[]).map(onLibrary);
export function libraryObstacles(): Obstacle[] {
  return [
    { ring: FRONT.map(onLibrary), height: LIBRARY_TOP },
    ...PIERS.map((p) => ({ ring: box(p, 0.35), height: 0 })),
    { ring: ([[-2.9, 2.5], [2.9, 2.5], [2.9, 4.4], [-2.9, 4.4]] as Pt[]).map(onLibrary), height: 0, top: 0.45 }, // steps
    ...POTS.map(([x, z]) => ({ ring: ([[x - 0.4, z - 0.4], [x + 0.4, z - 0.4], [x + 0.4, z + 0.4], [x - 0.4, z + 0.4]] as Pt[]), height: 0 })),
  ];
}
