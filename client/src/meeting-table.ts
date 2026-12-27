import * as THREE from 'three';
import type { Pt } from '../../shared/map.ts';
import { TABLE } from '../../shared/zones.ts';
import { Painter } from './paint.ts';

/** The table with the red button, in the middle of the circle where every round starts. */
export function createMeetingTable([x, z]: Pt): THREE.Group {
  const p = new Painter(), g = new THREE.Group();
  p.drum(0, 0, 0.55, 0.42, [0, 0.1], 0x4a5358, 20);
  p.drum(0, 0, 0.2, 0.16, [0.1, 0.72], 0x6d787d, 12);
  p.drum(0, 0, TABLE.radius - 0.08, TABLE.radius, [0.7, TABLE.height], 0x2c6577, 28);
  p.drum(0, 0, TABLE.radius - 0.1, TABLE.radius - 0.1, [TABLE.height, TABLE.height + 0.01], 0xe9eef0, 28);
  p.drum(0, 0, 0.3, 0.26, [TABLE.height, TABLE.height + 0.09], 0xffc93c, 20);
  const table = p.mesh(); table.castShadow = table.receiveShadow = true;
  const b = new Painter();
  b.drum(0, 0, 0.2, 0.17, [TABLE.height + 0.09, TABLE.height + 0.2], 0xe0281f, 20);
  const button = b.mesh();
  (button.material as THREE.MeshLambertMaterial).emissive.set(0x5a0a06);
  g.add(table, button);
  g.position.set(x, 0, z);
  return g;
}
