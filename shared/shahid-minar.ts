// Size and place of the Shahid Minar, estimated from a photo. Shared by the renderer and collision.
import type { GameMap, Pt } from './map.ts';

export const MINAR = {
  steps: 3, stepHeight: 0.28, stepDepth: 0.4,
  radiusX: 5.4, radiusZ: 4.4, // lowest step
  /** Compass direction the front looks at, in radians: 0 = south, PI = north. Faces Sher e Bangla Hall Road. */
  facing: 2.95,
};

export function minarPose(map: GameMap): { at: Pt; angle: number } | null {
  const at = map.points.find((p) => p.kind === 'memorial')?.at;
  return at ? { at, angle: MINAR.facing } : null;
}

export function minarObstacles(map: GameMap): { ring: Pt[]; height: number }[] {
  const pose = minarPose(map);
  if (!pose) return [];
  const s = Math.sin(pose.angle), c = Math.cos(pose.angle);
  const world = ([x, z]: Pt): Pt => [pose.at[0] + x * c + z * s, pose.at[1] - x * s + z * c];
  const oval = Array.from({ length: 28 }, (_, i): Pt => {
    const a = (i / 28) * Math.PI * 2;
    return [Math.cos(a) * MINAR.radiusX, Math.sin(a) * MINAR.radiusZ];
  });
  const walls: Pt[] = [[-2.5, -0.9], [3.2, -0.9], [3.2, 0.9], [-2.5, 0.9]];
  return [
    { ring: oval.map(world), height: MINAR.steps * MINAR.stepHeight },
    { ring: walls.map(world), height: 3.5 }, // keeps the camera out of the curved walls
  ];
}
