// Nil Komol Shetu: the wooden footbridge over the pond, from photos and the satellite picture.
// u = along the deck from the south shore, v = to the east, both in metres.
import type { Obstacle } from './collision.ts';
import type { Pt } from './map.ts';

export const BRIDGE_ROAD = 'w367352008';
const SOUTH: Pt = [-113.09, 69.6], DIR: Pt = [0.133, -0.9911];
export const LENGTH = 28.9, HALF = 1.5, TOP = 0.75, RAMP = 4.3;
export const PAVILION = { u: [14.3, 18.7], v: [-5.9, -HALF] } as const; // roofed resting place, west side
export const PARASOL = { u: [20.4, 24.4], v: [HALF, 5.3] } as const;     // open platform with the big umbrella, east side
/** Railings, as two lines with the platforms between. */
export const RAILS: Pt[][] = [
  [[0, -HALF], [PAVILION.u[0], -HALF], [PAVILION.u[0], PAVILION.v[0]], [PAVILION.u[1], PAVILION.v[0]], [PAVILION.u[1], -HALF], [LENGTH, -HALF]],
  [[0, HALF], [PARASOL.u[0], HALF], [PARASOL.u[0], PARASOL.v[1]], [PARASOL.u[1], PARASOL.v[1]], [PARASOL.u[1], HALF], [LENGTH, HALF]],
];
/** For Painter.at: x runs to the west, z along the deck. */
export const BRIDGE_POSE = [SOUTH[0], SOUTH[1], Math.atan2(DIR[0], DIR[1])] as const;

export const onBridge = ([u, v]: Pt): Pt => [SOUTH[0] + DIR[0] * u - DIR[1] * v, SOUTH[1] + DIR[1] * u + DIR[0] * v];
export const deckAt = (u: number) => TOP * Math.max(0, Math.min(1, u / RAMP, (LENGTH - u) / RAMP));

/** Height of the deck at a place on the map, or -1 beside the bridge. */
export function deckHeight(x: number, z: number): number {
  const px = x - SOUTH[0], pz = z - SOUTH[1], u = px * DIR[0] + pz * DIR[1], v = pz * DIR[0] - px * DIR[1];
  if (u < 0 || u > LENGTH) return -1;
  const inside = Math.abs(v) <= HALF || [PAVILION, PARASOL].some((p) => u >= p.u[0] && u <= p.u[1] && v >= p.v[0] && v <= p.v[1]);
  return inside ? deckAt(u) : -1;
}

const POLE: Pt = [22.4, 3.5];
export const PARASOL_AT = POLE;
export function bridgeObstacles(): Obstacle[] {
  const bar = ([u0, v0]: Pt, [u1, v1]: Pt): Obstacle => {
    const d = Math.hypot(u1 - u0, v1 - v0), a = ((v1 - v0) / d) * 0.05, b = ((u1 - u0) / d) * 0.05;
    return { ring: ([[u0 - a, v0 + b], [u1 - a, v1 + b], [u1 + a, v1 - b], [u0 + a, v0 - b]] as Pt[]).map(onBridge), height: 0 };
  };
  return [...RAILS.flatMap((line) => line.slice(1).map((b, i) => bar(line[i], b))), bar([POLE[0] - 0.05, POLE[1]], [POLE[0] + 0.05, POLE[1]])];
}
