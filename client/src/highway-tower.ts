import * as THREE from 'three';
import { FLOOR_HEIGHT, type GameMap } from '../../shared/map.ts';
import { Painter } from './paint.ts';

export const HIGHWAY_TOWER_ID = 'e17';
const CONCRETE = 0x868785, LIGHT = 0x9a9b98, DARK = 0x6f706e, MAROON = 0x5e2529, RAIL = 0x7c2f33, GLOOM = 0x2f2a2a;
type R = [number, number];

/** The tall house across the highway from Main Gate, still being built: bare concrete, open balconies with dark red walls. */
export function createHighwayTower(map: GameMap): THREE.Group {
  const group = new THREE.Group(), b = map.buildings.find((o) => o.id === HIGHWAY_TOWER_ID);
  if (!b) return group;
  const xs = b.outer.map((p) => p[0]), zs = b.outer.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, U = (Math.max(...xs) - Math.min(...xs)) / 2, V = (Math.max(...zs) - Math.min(...zs)) / 2;
  const F = FLOOR_HEIGHT, top = b.levels * F, cut = 3, back = V - cut, p = new Painter();
  // The front looks at the campus. u = to the right for someone who looks at it, v = towards them
  p.at(cx, cz, Math.PI);

  // Ground floor: pillars around a dark hall, a blue sheet, and rubble walls
  p.box([-U + 2, U - 2], [0, F], [-V + 2, back - 2], GLOOM);
  for (let i = 0; i <= 6; i++) for (const v of [-V + 0.3, back - 0.4, V - 0.3]) { const u = -U + 0.3 + ((2 * U - 0.6) * i) / 6; if (v < back || u > -U + cut) p.box([u - 0.25, u + 0.25], [0, F], [v - 0.25, v + 0.25], CONCRETE); }
  p.box([1.2, 7.2], [0.1, 2.7], [V - 0.75, V - 0.7], 0x2f6fa8); p.box([-U + 0.5, U - 0.5], [0, 0.12], [-V, V], DARK);
  for (let u = -8.6; u < -3.8; u += 0.4) p.box([u, u + 0.22], [F + 0.1, F + 2.5], [V + 0.26, V + 0.34], 0x8b979c); // corrugated sheets over the first floor

  // The body, and the slanted corner on the left
  p.box([-U, U], [F, top], [-V, back], CONCRETE);
  p.add(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-U, -back), new THREE.Vector2(-U + cut, -back), new THREE.Vector2(-U + cut, -V)]), { depth: top - F, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, F, 0), LIGHT);
  // Front: walls between the bays, floors, and what stands behind the balconies
  const bays: R[] = [[-8.7, -6.4], [-5.5, -3.1], [-2.4, 0], [1.6, 3.5], [4.2, 6.5], [8, 11.4]], edge = -U + cut;
  p.box([edge, U], [F, top], [back, V - 1.5], MAROON);
  let from = edge;
  for (const [u0, u1] of [...bays, [U, U] as R]) { p.box([from, u0], [F, top], [V - 1.5, V - (from < 1 && u0 > 1 && u0 < 2 ? 0.9 : 0)], from < 1 && u0 > 1 && u0 < 2 ? DARK : LIGHT); from = u1; }
  for (let f = 1; f <= b.levels; f++) {
    const y = f * F;
    p.box([edge, U], [y - 0.32, y], [V - 1.5, V + 0.04], CONCRETE);
    if (f === b.levels) break;
    for (const [u0, u1] of bays) {
      p.box([u0 - 0.08, u1 + 0.08], [y - 0.12, y + 0.08], [V, V + 0.24], LIGHT);
      p.box([u0, u1], [y + 0.08, y + 0.72], [V + 0.1, V + 0.16], RAIL);
      for (const h of [0.88, 1.04]) p.box([u0, u1], [y + h, y + h + 0.05], [V + 0.11, V + 0.15], RAIL);
      p.box([u0 + 0.3, u0 + 1.1], [y, y + 2.1], [V - 1.5, V - 1.44], GLOOM); // a door without a door
    }
    // Small windows in the other walls
    for (const s of [-1, 1]) for (const v of [-6.6, -3.6, -0.6, 3]) { p.box([s * U - 0.05, s * U + 0.05], [y + 0.9, y + 2.1], [v - 0.55, v + 0.55], GLOOM); p.box([s * U - 0.2, s * U + 0.2], [y + 2.15, y + 2.25], [v - 0.7, v + 0.7], LIGHT); }
    for (const u of [-9.5, -5.7, -1.9, 1.9, 5.7, 9.5]) p.box([u - 0.8, u + 0.8], [y + 0.8, y + 2.2], [-V - 0.05, -V + 0.05], MAROON);
    p.box([-U - 0.04, U + 0.04], [y - 0.16, y], [-V - 0.04, back], LIGHT);
  }

  // Roof: a parapet with openings, and the head of the stairs
  const rail = (u0: number, u1: number, v0: number, v1: number) => {
    const along = Math.abs(u1 - u0) > Math.abs(v1 - v0), a = along ? u0 : v0, len = along ? u1 - u0 : v1 - v0, n = Math.max(1, Math.round(len / 2.6));
    const part = (s: R, y: R) => (along ? p.box(s, y, [v0 - 0.1, v0 + 0.1], LIGHT) : p.box([u0 - 0.1, u0 + 0.1], y, s, LIGHT));
    part([a, a + len], [top, top + 0.4]); part([a, a + len], [top + 0.95, top + 1.15]);
    for (let i = 0; i < n; i++) part([a + (len * i) / n, a + (len * (i + 0.6)) / n], [top + 0.4, top + 0.95]);
  };
  rail(edge, U, V - 0.1, V - 0.1); rail(-U, U, -V + 0.1, -V + 0.1); rail(-U + 0.1, -U + 0.1, -V, back); rail(U - 0.1, U - 0.1, -V, V);
  p.box([-1, 4], [top, top + 2.9], [1, 6], LIGHT); p.box([-1.4, 4.4], [top + 2.9, top + 3.1], [0.6, 6.4], CONCRETE);
  for (const u of [-0.2, 1.3, 2.8]) p.box([u, u + 0.7], [top + 1.5, top + 2.3], [5.98, 6.05], GLOOM);

  // On the slanted corner, turned with it
  p.at(cx + U - cut / 2, cz - V + cut / 2, Math.PI * 0.75);
  p.box([-2.12, 2.12], [top + 0.0, top + 1.15], [-0.2, 0], LIGHT);
  for (let f = 1; f < b.levels; f++) { p.box([-0.35, 0.35], [f * F + 1.1, f * F + 1.9], [-0.05, 0.05], GLOOM); p.box([-0.45, 0.45], [f * F + 1.0, f * F + 1.08], [0, 0.12], CONCRETE); }
  const mesh = p.mesh(); (mesh.material as THREE.MeshStandardMaterial).roughness = 0.9;
  group.add(mesh);
  return group;
}
