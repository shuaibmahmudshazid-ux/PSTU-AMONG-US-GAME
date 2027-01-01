// Shared geometry & collision for the new 5-story twin-wing campus building inside the Main Gate east construction plot (a2).
import type { Obstacle } from './collision.ts';
import type { Pt } from './map.ts';

/** Footprint constants in world meters (x = east, z = south). Aligned to match the real Main Gate front photo & road wall. */
export const NEW_BUILDING = {
  x0: -198.8,       // West front facade (~4.5m behind red-white boundary wall, matching Photos 1-3 & Main Gate photo)
  x1: -160.8,       // East rear facade (38m total depth)
  zNorth0: 165.2,   // North wing north face (starts right beside open wall gateway z = 157.5..164.5)
  zNorth1: 183.4,   // North wing south face (18.2m wide)
  zSouth0: 195.2,   // South wing north face (11.8m open central beam atrium z = 183.4..195.2)
  zSouth1: 213.4,   // South wing south face (18.2m wide; aligns behind Main Gate east tower & guard-room window!)
  atriumBackX: -189.2, // Recessed central corridor core starts here
  floors: 5,
  floorH: 3.55,
  parapetH: 1.65,
  // North-side concrete porte-cochere canopy (Photo 4)
  porch: { x0: -184.5, x1: -173.5, z0: 158.0, z1: 165.2, h: 3.75 },
} as const;

const rect = (x0: number, x1: number, z0: number, z1: number, height: number): Obstacle => ({
  height,
  ring: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as Pt[],
});

export function newBuildingObstacles(): Obstacle[] {
  const b = NEW_BUILDING;
  const H = b.floors * b.floorH + b.parapetH;
  const p = b.porch;
  return [
    // North wing, South wing, and recessed central stairwell/corridor core
    rect(b.x0, b.x1, b.zNorth0, b.zNorth1, H),
    rect(b.x0, b.x1, b.zSouth0, b.zSouth1, H),
    rect(b.atriumBackX, b.x1, b.zNorth1, b.zSouth0, H),
    // Porte-cochere columns (allow walking under the canopy around the tractor)
    rect(p.x0, p.x0 + 0.55, p.z0, p.z0 + 0.55, p.h),
    rect(p.x1 - 0.55, p.x1, p.z0, p.z0 + 0.55, p.h),
    rect((p.x0 + p.x1) / 2 - 0.25, (p.x0 + p.x1) / 2 + 0.25, p.z0, p.z0 + 0.55, p.h),
    // Ground-level construction machinery & enclosures
    rect(-200.4, -195.0, 160.8, 164.0, 2.2), // Two concrete mixers & sheet cover
    rect(-182.5, -174.2, 160.0, 162.4, 2.1), // Tractor & trailer under porte-cochere
    rect(-202.8, -199.8, 187.8, 190.8, 1.6), // Front tin material box
    rect(-202.8, -200.0, 196.2, 198.8, 1.8), // Front small tin hut
    rect(-172.2, -168.2, 158.0, 160.6, 2.2), // Rear tin site shed
  ];
}
