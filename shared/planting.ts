// The gate and the boundary walls as they stood when the trees were planted. Where a tree grows depends on everything
// around it: with the walls of today nearly all trees of the campus would stand somewhere else.
import { campusWalls, type CampusFence } from './campus-props.ts';
import type { Obstacle } from './collision.ts';
import { gateToWorld, mainGatePose } from './main-gate.ts';
import type { GameMap, Pt } from './map.ts';
import { type Fence, roadsideWalls } from './roadside.ts';

const FENCES: Fence[] = [
  { style: 'grey', height: 1.7, line: [[-204.9, 209], [-204.2, 147], [-203.5, 140]] },
  { style: 'grey', height: 1.7, line: [[-203.3, 138], [-201, 89.5], [-200, 73.6], [-141, 77.8]] },
  { style: 'brick', height: 1.15, line: [[-187, 5.5], [-191.6, 6], [-190.8, 24.5], [-186, 25]] },
];
const CAMPUS: CampusFence[] = [
  { style: 'white', height: 1.98, line: [[-339.2, -127], [-359.2, 8], [-366.1, 47.8]] },
  { style: 'low-brick', height: 2.2, line: [[-380, 106], [-362, 120.3], [-281.6, 182.1], [-247.8, 207.2]] },
  { style: 'low-brick', height: 2.2, line: [[-197.8, 234.8], [-189, 246.5], [-165, 263], [-149, 273.5], [-138, 279.5], [-125, 284]] },
  { style: 'brick', height: 1.6, line: [[-141, 77.8], [-134.6, 78.6], [-135.4, 104]] },
  { style: 'mesh', height: 2.2, line: [[80, 23.2], [109, 18.3]] },
  { style: 'mesh', height: 2.2, line: [[113, 17.6], [146, 12]] },
];

export function wallsOfThen(map: GameMap): Obstacle[] {
  const pose = mainGatePose(map), walls = [...roadsideWalls(FENCES), ...campusWalls(CAMPUS)];
  if (!pose) return walls;
  const box = (x0: number, x1: number, z0: number, z1: number): Obstacle => ({ height: 0, ring: ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as Pt[]).map(([x, z]) => gateToWorld(pose, x, z)) });
  const wing = (x: number, b: Pt): Obstacle => {
    const a = gateToWorld(pose, x, 0), l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = ((b[1] - a[1]) / l) * 0.175, nz = (-(b[0] - a[0]) / l) * 0.175;
    return { height: 0, ring: [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]] };
  };
  return [...walls, box(-7.5, -4.6, -0.65, 0.65), box(-1.2, 1.2, -1.2, 1.2), box(4.9, 5.9, -0.75, 0.75), box(7.1, 7.7, -0.35, 0.35), wing(-7.5, [-247.8, 207.2]), wing(7.7, [-197.8, 234.8])];
}
