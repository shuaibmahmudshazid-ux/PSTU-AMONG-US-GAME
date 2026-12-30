// Granade Road: a tunnel of very tall trees up to just before the Second Gate, so thick that the sky is not seen.
// Shared, because the trunks stop players. The shape of the trees is in client/src/trees.ts.
import { type CollisionWorld, distToSegment } from './collision.ts';
import type { Pt } from './map.ts';
import type { RoadShape } from './roads.ts';
import type { Tree } from './trees.ts';

const FROM: Pt = [-204.56, 67.14], TO: Pt = [-34.54, 81.58];
const LEN = Math.hypot(TO[0] - FROM[0], TO[1] - FROM[1]), DX = (TO[0] - FROM[0]) / LEN, DZ = (TO[1] - FROM[1]) / LEN;
const START = 11, END = LEN - 8, SPACING = 6; // meters along the road; clear of the roads that meet it at both ends
const ROAD = 'w367198706'; // University Road runs over the same line

export const inTunnel = (x: number, z: number) => distToSegment(x, z, FROM, TO) < 9;

/** The trees that stood here make room for the tall ones. */
export function plantTunnel(trees: Tree[], shapes: Map<string, RoadShape>, world: CollisionWorld): Tree[] {
  const kept = trees.filter(({ at: [x, z] }) => distToSegment(x, z, FROM, TO) > 10);
  const shape = shapes.get(ROAD);
  if (!shape) return trees;
  for (let s = START; s <= END; s += SPACING) for (const side of [-1, 1]) { // -1 = left, walking to the gate
    const x = FROM[0] + DX * s, z = FROM[1] + DZ * s;
    let i = 0;
    shape.line.forEach((p, k) => { if (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(shape.line[i][0] - x, shape.line[i][1] - z)) i = k; });
    const out = (side < 0 ? shape.left : shape.right)[i] + 0.6, at: Pt = [x - DZ * out * side, z + DX * out * side];
    if (!world.insideBuilding(...at)) kept.push({ at, kind: 'tunnel', scale: 1, late: true, turn: Math.atan2(DX * side, DZ * side) }); // boughs over the road
  }
  return kept;
}
