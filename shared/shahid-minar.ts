// Shape and place of the Shahid Minar, measured on a photo. Shared by the renderer and collision.
// Seen from the front: x to the right, y up, z towards the viewer, in meters.
import type { Obstacle } from './collision.ts';
import type { GameMap, Pt } from './map.ts';

export const MINAR = {
  radius: 6.4,             // round floor
  thickness: 0.5, turn: 0.26, // the wings; their outer ends come forward by this angle
  outer: 3.9, inner: 0.4,  // where a wing begins and ends beside the middle
  pillar: 0.42, height: 7.5,
  disc: { y: 3.4, r: 1.6 },
  /** Direction the front looks at: 0 = south, -PI / 2 = west. It stands in a corner of the Central Playground and faces its middle. */
  facing: -0.9,
};

export function minarPose(map: GameMap): { at: Pt; angle: number } | null {
  const at = map.points.find((p) => p.kind === 'memorial')?.at;
  return at ? { at, angle: MINAR.facing } : null;
}
const placed = (map: GameMap, rings: Pt[][]): Pt[][] => {
  const pose = minarPose(map);
  if (!pose) return [];
  const s = Math.sin(pose.angle), c = Math.cos(pose.angle);
  return rings.map((r) => r.map(([x, z]): Pt => [pose.at[0] + x * c + z * s, pose.at[1] - x * s + z * c]));
};

export function minarObstacles(map: GameMap): Obstacle[] {
  const { inner, outer, thickness: t, turn, pillar: p } = MINAR, s = Math.sin(turn), c = Math.cos(turn);
  const wing = (side: 1 | -1): Pt[] => ([[inner, -t / 2], [outer, -t / 2], [outer, t / 2], [inner, t / 2]] as Pt[])
    .map(([x, z]): Pt => [side * (inner + (x - inner) * c - z * s), (x - inner) * s + z * c]);
  return placed(map, [wing(-1), wing(1), [[-p / 2, -p / 2], [p / 2, -p / 2], [p / 2, p / 2], [-p / 2, p / 2]]]).map((ring) => ({ ring, height: 3.5 }));
}

/** Ground kept clear of trees. It has the outline of the first model, so that no tree of the campus changed its place. */
export const minarGround = (map: GameMap): Obstacle[] => {
  const old = 2.95, s = Math.sin(old), c = Math.cos(old), at = minarPose(map)?.at;
  if (!at) return [];
  const turned = (r: Pt[]) => r.map(([x, z]): Pt => [at[0] + x * c + z * s, at[1] - x * s + z * c]);
  return [{ ring: turned(Array.from({ length: 28 }, (_, i): Pt => [Math.cos((i / 28) * Math.PI * 2) * 5.4, Math.sin((i / 28) * Math.PI * 2) * 4.4])), height: 0 }];
};
