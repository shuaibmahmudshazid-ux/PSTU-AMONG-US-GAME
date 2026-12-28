import * as THREE from 'three';
import { BRIDGE_POSE, deckAt, HALF, LENGTH, PARASOL, PARASOL_AT, PAVILION, RAILS, TOP } from '../../shared/bridge.ts';
import { Painter } from './paint.ts';

const RED = 0xc02f2b, GREEN = 0x1f8a55, BLUE = 0x2458b8, DARK = 0x2a2422, ROOF = 0x1b8a74, WHITE = 0xf0eee6;
const PLANKS = [0x8b7258, 0x7d664e, 0x967c60, 0x84705a];

/** Nil Komol Shetu with its pavilion and umbrella. */
export function createBridge(): THREE.Mesh {
  const p = new Painter();
  p.at(...BRIDGE_POSE);
  const at = (u: number, v: number, y: number) => [-v, y, u];
  const box = (u: readonly [number, number], v: readonly [number, number], y: readonly [number, number], hex: number) => p.box([-v[1], -v[0]], [...y], [...u], hex);
  const rod = (u0: number, v0: number, y0: number, u1: number, v1: number, y1: number, r: number, hex: number) => p.rod(at(u0, v0, y0), at(u1, v1, y1), r, hex, 4);

  // Planks lie across the bridge; on the platforms they go on to the edge.
  const n = Math.round(LENGTH / 0.32), w = LENGTH / n;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) * w, h = deckAt(u), on = (s: typeof PAVILION | typeof PARASOL) => u > s.u[0] && u < s.u[1];
    box([i * w + 0.012, (i + 1) * w - 0.012], [on(PAVILION) ? PAVILION.v[0] : -HALF, on(PARASOL) ? PARASOL.v[1] : HALF], [h - 0.07, h], PLANKS[(i * 7 + (i >> 2)) % 4]);
  }
  for (const v of [-HALF + 0.12, HALF - 0.12]) { // beams under the deck
    const stops = [0.4, 4.3, LENGTH - 4.3, LENGTH - 0.4];
    stops.slice(1).forEach((b, i) => rod(stops[i], v, deckAt(stops[i]) - 0.17, b, v, deckAt(b) - 0.17, 0.09, DARK));
  }

  // Painted piles in pairs, with crossed braces between them (extending deep into the sunken pond bed).
  const pile = (u: number, v: number) => { const h = deckAt(u) - 0.07; box([u - 0.13, u + 0.13], [v - 0.13, v + 0.13], [-3.2, h * 0.45], RED); box([u - 0.13, u + 0.13], [v - 0.13, v + 0.13], [h * 0.45, h], BLUE); };
  const brace = (u0: number, v0: number, u1: number, v1: number) => { rod(u0, v0, 0.02, u1, v1, TOP - 0.12, 0.035, DARK); rod(u1, v1, 0.02, u0, v0, TOP - 0.12, 0.035, DARK); };
  let before = 0;
  for (let u = 3.4; u < LENGTH - 2; u += 2.75) {
    for (const v of [-HALF, HALF]) { pile(u, v); if (before) brace(before, v, u, v); }
    brace(u, -HALF, u, HALF);
    before = u;
  }
  for (const s of [PAVILION, PARASOL]) {
    const v = s === PAVILION ? s.v[0] : s.v[1];
    for (const u of [s.u[0], (s.u[0] + s.u[1]) / 2, s.u[1]]) pile(u, v);
    brace(s.u[0], v, s.u[1], v);
  }

  // Railings: red posts and hand rail, green bars.
  for (const line of RAILS) line.slice(1).forEach((b, i) => {
    const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(len / 1.45));
    for (let j = 0; j < k; j++) {
      const spot = (t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], [u0, v0] = spot(j / k), [u1, v1] = spot((j + 1) / k);
      const h0 = deckAt(u0), h1 = deckAt(u1);
      box([u0 - 0.045, u0 + 0.045], [v0 - 0.045, v0 + 0.045], [h0 - 0.1, h0 + 1], j % 3 === 1 ? GREEN : RED);
      if (j === k - 1) box([u1 - 0.045, u1 + 0.045], [v1 - 0.045, v1 + 0.045], [h1 - 0.1, h1 + 1], RED);
      for (const [y, r, hex] of [[1, 0.05, RED], [0.68, 0.032, GREEN], [0.36, 0.032, GREEN]]) rod(u0, v0, h0 + y, u1, v1, h1 + y, r, hex);
    }
  });

  { // Pavilion: red frame, blue boards under a green hipped roof with a small red one on top
    const [u0, u1] = PAVILION.u, [v0, v1] = PAVILION.v, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, y = TOP;
    for (const u of [u0, u1]) for (const v of [v0, v1]) box([u - 0.1, u + 0.1], [v - 0.1, v + 0.1], [y, y + 2.75], RED);
    for (const u of [cu - 0.75, cu + 0.75]) box([u - 0.06, u + 0.06], [v0 - 0.06, v0 + 0.06], [y, y + 2.75], RED);
    for (const u of [u0, u1]) box([u - 0.06, u + 0.06], [cv - 0.06, cv + 0.06], [y, y + 2.75], RED);
    const around = (y0: number, y1: number, d: number, hex: number) => {
      for (const v of [v0, v1]) box([u0 - d, u1 + d], [v - d, v + d], [y0, y1], hex);
      for (const u of [u0, u1]) box([u - d, u + d], [v0 - d, v1 + d], [y0, y1], hex);
    };
    around(y + 2.2, y + 2.28, 0.07, RED); around(y + 2.28, y + 2.75, 0.05, BLUE);
    for (const v of [v0]) for (let i = 1; i < 11; i++) box([u0 + i * 0.4 - 0.015, u0 + i * 0.4 + 0.015], [v - 0.015, v + 0.015], [y + 1, y + 2.2], RED); // lattice
    const roof = (r: number, top: number, y0: number, h: number, hex: number) =>
      p.add(new THREE.CylinderGeometry(top * Math.SQRT2, r * Math.SQRT2, h, 4, 1).rotateY(Math.PI / 4).translate(-cv, y0 + h / 2, cu), hex);
    roof(2.95, 2.95, y + 2.72, 0.1, RED); roof(2.9, 1, y + 2.82, 0.85, ROOF);
    roof(0.85, 0.85, y + 3.67, 0.4, BLUE); roof(1.3, 1.3, y + 4.05, 0.08, RED); roof(1.25, 0.1, y + 4.13, 0.6, 0xa82a30);
    p.ball(-cv, y + 4.8, cu, 0.12, RED);
    box([u0 + 0.3, u1 - 0.3], [v0 + 0.12, v0 + 0.5], [y + 0.4, y + 0.47], GREEN); // bench by the water
    for (const u of [u0 + 0.5, u1 - 0.5]) box([u - 0.05, u + 0.05], [v0 + 0.15, v0 + 0.45], [y, y + 0.4], DARK);
  }
  { // Big umbrella on its platform
    const [u, v] = PARASOL_AT, y = TOP, R = 2.1, colors = [GREEN, RED, WHITE, RED];
    p.rod(at(u, v, y), at(u, v, y + 3.25), 0.05, 0xb9bec0, 8);
    for (const [du, dv] of [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) rod(u, v, y + 0.5, u + du, v + dv, y, 0.025, 0xb9bec0);
    const rim = (i: number, r: number, h: number) => at(u + Math.cos((i * Math.PI) / 4) * r, v + Math.sin((i * Math.PI) / 4) * r, y + h);
    for (let i = 0; i < 8; i++) {
      const c = colors[i % 4], tip = at(u, v, y + 3.25);
      p.quad(tip, tip, rim(i, R * 0.6, 2.95), rim(i + 1, R * 0.6, 2.95), c);
      p.quad(rim(i, R * 0.6, 2.95), rim(i, R, 2.4), rim(i + 1, R, 2.4), rim(i + 1, R * 0.6, 2.95), c);
      p.quad(rim(i, R, 2.4), rim(i, R, 2.22), rim(i + 1, R, 2.22), rim(i + 1, R, 2.4), c);
    }
  }
  for (const u of [0.1, LENGTH - 0.1]) for (const v of [-HALF - 0.45, HALF + 0.45]) { // flower tubs at both ends
    p.drum(-v, u, 0.2, 0.28, [0, 0.4], RED, 8); p.ball(-v, 0.62, u, 0.32, 0x3f8f45, 1); p.ball(-v + 0.12, 0.85, u + 0.05, 0.09, 0xf2c230);
  }
  const mesh = p.mesh();
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
