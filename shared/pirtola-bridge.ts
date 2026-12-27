// Small cast-concrete bridges over the Pirtola Bazar canal (Zero Point Bridge & southern canal bridge).
// Shared by the renderer and collision so players walk smoothly across the humped concrete deck.
import type { Obstacle } from './collision.ts';
import type { Pt } from './map.ts';

export interface CementBridge {
  id: string;
  from: Pt;
  to: Pt;
  /** How far along [from -> to] the 3D bridge deck extends (meters). */
  span: number;
  half: number;        // half deck width (meters)
  top: number;         // crest height above y = 0 (meters)
  ramp: number;        // ramp length at each end (meters)
  parapet: [number, number]; // [u0, u1] along deck where solid concrete parapet walls stand
  parapetH: number;    // height of solid parapet above deck
  parapetW: number;    // thickness of parapet wall
}

export const CEMENT_BRIDGES: CementBridge[] = [
  {
    id: 'w367201587', // Zero Point Bridge from Pirtola Bazar corner across the canal
    from: [44.55, 34.53],
    to: [65.67, 29.87],
    span: 14.8,
    half: 2.15,
    top: 0.45,
    ramp: 3.4,
    parapet: [1.4, 13.0],
    parapetH: 0.56,
    parapetW: 0.24,
  },
  {
    id: 'w1467287774', // Southern canal bridge on the Dumki-Board Bazar road
    from: [80.02, 189.33],
    to: [64.18, 186.25],
    span: 16.14,
    half: 2.9,
    top: 0.45,
    ramp: 3.2,
    parapet: [1.0, 15.1],
    parapetH: 0.62,
    parapetW: 0.26,
  },
];

export const CEMENT_BRIDGE_ROADS = new Set(CEMENT_BRIDGES.map((b) => b.id));

export function bridgeBasis(b: CementBridge) {
  const dx = b.to[0] - b.from[0], dz = b.to[1] - b.from[1], len = Math.hypot(dx, dz) || 1;
  return { dir: [dx / len, dz / len] as Pt, len };
}

export function onCementBridge(b: CementBridge, u: number, v: number): Pt {
  const { dir: [dx, dz] } = bridgeBasis(b);
  return [b.from[0] + dx * u - dz * v, b.from[1] + dz * u + dx * v];
}

/** Smoothly curved humped concrete deck height at distance u along the bridge. */
export function cementDeckAt(b: CementBridge, u: number): number {
  const t = Math.max(0, Math.min(1, u / b.ramp, (b.span - u) / b.ramp));
  return b.top * t * t * (3 - 2 * t);
}

/** Height of a cement bridge deck at (x, z), or -1 if not on any cement bridge. */
export function cementDeckHeight(x: number, z: number): number {
  for (const b of CEMENT_BRIDGES) {
    const { dir: [dx, dz] } = bridgeBasis(b);
    const px = x - b.from[0], pz = z - b.from[1];
    const u = px * dx + pz * dz, v = pz * dx - px * dz;
    if (u >= -0.2 && u <= b.span + 0.2 && Math.abs(v) <= b.half + 0.15) return cementDeckAt(b, u);
  }
  return -1;
}

/** Solid low concrete parapet obstacles along both sides of each cement bridge. */
export function cementBridgeObstacles(): Obstacle[] {
  const out: Obstacle[] = [];
  for (const b of CEMENT_BRIDGES) {
    const [u0, u1] = b.parapet;
    for (const side of [-1, 1]) {
      const v0 = side * (b.half - b.parapetW), v1 = side * (b.half + 0.04);
      const lo = Math.min(v0, v1), hi = Math.max(v0, v1);
      out.push({
        height: b.top + b.parapetH,
        ring: [onCementBridge(b, u0, lo), onCementBridge(b, u1, lo), onCementBridge(b, u1, hi), onCementBridge(b, u0, hi)],
      });
    }
  }
  return out;
}
