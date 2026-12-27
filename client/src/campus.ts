import * as THREE from 'three';
import type { Pt } from '../../shared/map.ts';
import {
  BENCHES, BUSES, CAMPUS_FENCES, EASYBIKES, FLOODLIGHTS, FLOWER_BED, GOALS, LAMPS, MEMORIAL, NORTH_POLES,
} from '../../shared/campus-props.ts';
import { Painter } from './paint.ts';

const WHITE = 0xf0eee6, STEEL = 0xaeb4b5, BRICK = 0x9c4a35;

/** Walls, benches, lamps, goals, buses and gardens seen on Street View away from the main road. */
export function createCampusDetails(): THREE.Group {
  const group = new THREE.Group(), p = new Painter();
  let seed = 23;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wires: number[] = [], mesh: number[] = [], meshUv: number[] = [];

  for (const { line, height, style } of CAMPUS_FENCES) line.slice(1).forEach((b, i) => {
    const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 3));
    p.at(a[0], a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0])); // x runs along the wall
    const at = (s: number, y: number) => [a[0] + ((b[0] - a[0]) * s) / len, y, a[1] + ((b[1] - a[1]) * s) / len];
    if (style === 'mesh') {
      for (let k = 0; k <= n; k++) p.box([(k * len) / n - 0.04, (k * len) / n + 0.04], [0, height + 0.25], [-0.04, 0.04], 0x1f7a45);
      for (const y of [0.15, height / 2, height]) p.box([0, len], [y, y + 0.05], [-0.025, 0.025], 0x2a8a50);
      const q = [at(0, 0.15), at(len, 0.15), at(len, height), at(0, height)], uv = [[0, 0], [len * 4, 0], [len * 4, height * 4], [0, height * 4]];
      for (const k of [0, 1, 2, 0, 2, 3]) { mesh.push(...q[k]); meshUv.push(...uv[k]); }
      return;
    }
    const brick = style === 'brick';
    p.box([0, len], [0, height], [-0.08, 0.08], brick ? 0x93503c : 0xe6e4dc);
    p.box([0, len], [0, 0.35], [-0.11, 0.11], brick ? 0x77736a : 0xb9b5aa);
    p.box([0, len], [height, height + 0.1], [-0.16, 0.16], 0xb5b1a6);
    for (let k = 0; k <= n; k++) {
      const x = (k * len) / n;
      p.box([x - 0.16, x + 0.16], [0, height + 0.18], [-0.16, 0.16], brick ? 0xa9a59a : 0xf2f0ea);
      if (brick && height > 1.7) p.rod([x, height, 0], [x, height + 0.6, 0.3], 0.03, 0x5c5a55, 4);
    }
    if (brick && height > 1.7) for (const y of [0.35, 0.6]) wires.push(...at(0, height + y), ...at(len, height + y)); // barbed wire
  });

  for (const { at, a, style } of BENCHES) {
    p.at(at[0], at[1], a);
    if (style === 'red') { p.box([-0.9, 0.9], [0.38, 0.48], [-0.25, 0.25], 0xb0432f); for (const x of [-0.65, 0.65]) p.box([x - 0.1, x + 0.1], [0, 0.38], [-0.2, 0.2], 0xd9d4c8); continue; }
    const seat = style === 'green' ? 0x1f8a4c : 0x55595c, back = style === 'green' ? 0xc8382b : 0x55595c;
    for (const z of [-0.18, 0, 0.18]) p.box([-0.9, 0.9], [0.42, 0.47], [z - 0.07, z + 0.07], seat);
    for (const y of [0.62, 0.82]) p.box([-0.9, 0.9], [y, y + 0.12], [-0.3, -0.25], back);
    for (const x of [-0.8, 0.8]) { p.box([x - 0.04, x + 0.04], [0, 0.95], [-0.31, -0.25], 0x26302b); p.box([x - 0.04, x + 0.04], [0, 0.42], [0.16, 0.22], 0x26302b); }
  }
  for (const [x, z] of LAMPS) {
    p.at(x, z); p.drum(0, 0, 0.14, 0.12, [0, 0.35], 0x3a3f42, 8); p.drum(0, 0, 0.05, 0.04, [0.35, 2.7], STEEL, 8); p.ball(0, 2.88, 0, 0.23, 0xfffdf0, 1);
  }
  for (const [x, z] of FLOODLIGHTS) {
    p.at(x, z, Math.atan2(-285 - x, -50 - z)); p.drum(0, 0, 0.16, 0.09, [0, 11], STEEL, 8); p.box([-1, 1], [10.6, 10.7], [-0.05, 0.05], STEEL);
    for (const u of [-0.7, 0, 0.7]) p.box([u - 0.25, u + 0.25], [10.72, 11.15], [0, 0.2], 0xf4f6f2);
  }
  for (const { at, a } of GOALS) {
    p.at(at[0], at[1], a);
    for (const x of [-3.65, 3.65]) { p.box([x - 0.06, x + 0.06], [0, 2.44], [-0.06, 0.06], 0xffffff); p.rod([x, 2.4, 0], [x, 0, -1.6], 0.03, 0xe6e6e6, 4); }
    p.box([-3.71, 3.71], [2.38, 2.5], [-0.06, 0.06], 0xffffff);
  }
  for (const { at, a } of BUSES) { // blue and white university bus; the front is +z
    p.at(at[0], at[1], a);
    p.box([-1.2, 1.2], [0.45, 1.35], [-4.6, 4.6], 0x1f63ae); p.box([-1.2, 1.2], [1.35, 1.5], [-4.6, 4.6], 0xf4f4f0);
    p.box([-1.17, 1.17], [1.5, 2.45], [-4.55, 4.5], 0x1d2b33); p.box([-1.2, 1.2], [2.45, 2.95], [-4.6, 4.55], 0x2a7cc9);
    for (let z = -4.5; z < 4.6; z += 1.3) for (const x of [-1.2, 1.14]) p.box([x, x + 0.06], [1.5, 2.45], [z - 0.06, z + 0.06], 0x2a7cc9);
    for (const z of [-2.9, 2.9]) for (const x of [-1.05, 1.05]) p.add(new THREE.CylinderGeometry(0.48, 0.48, 0.34, 14).rotateZ(Math.PI / 2).translate(x, 0.48, z), 0x1a1a1c);
    for (const x of [-0.85, 0.85]) p.box([x - 0.18, x + 0.18], [0.8, 1], [4.6, 4.65], 0xfff6cf);
    p.box([-0.9, 0.9], [2.55, 2.85], [4.55, 4.6], 0xf4f4f0);
  }
  EASYBIKES.forEach(({ at, a }, i) => { // three-wheeled easy bikes
    const body = [0x1d8a5a, 0xc23a2c, 0x2563a8][i % 3];
    p.at(at[0], at[1], a);
    p.box([-0.55, 0.55], [0.35, 0.75], [-1.25, 0.5], body); p.box([-0.32, 0.32], [0.35, 0.95], [0.5, 1.2], body);
    p.box([-0.52, 0.52], [0.75, 0.85], [-1, -0.55], 0x3a2a24); p.box([-0.52, 0.52], [0.85, 1.3], [-1.2, -1.08], 0x3a2a24);
    p.box([-0.62, 0.62], [1.72, 1.8], [-1.35, 0.95], body); p.box([-0.5, 0.5], [0.95, 1.5], [0.86, 0.89], 0x9fc0cc);
    for (const x of [-0.55, 0.55]) for (const z of [-1.25, 0.8]) p.rod([x, 0.7, z], [x, 1.75, z], 0.025, 0x33383a, 4);
    for (const [x, z] of [[-0.5, -0.85], [0.5, -0.85], [0, 0.95]]) p.add(new THREE.CylinderGeometry(0.27, 0.27, 0.1, 12).rotateZ(Math.PI / 2).translate(x, 0.27, z), 0x1b1b1d);
  });

  { // Memorial wall at the first gate: red brick, stepped shoulders, low white railing
    const { at, radius, a } = MEMORIAL;
    p.at(at[0], at[1], a);
    p.box([-1.9, 1.9], [0, 0.9], [-0.6, -0.2], 0x8e2f27); p.box([-1.2, 1.2], [0.9, 1.7], [-0.6, -0.2], 0x8e2f27);
    for (const s of [-1, 1]) p.quad([s * 1.2, 0.9, -0.2], [s * 1.9, 0.9, -0.2], [s * 1.2, 1.7, -0.2], [s * 1.2, 1.7, -0.2], 0x8e2f27);
    p.box([-0.65, 0.65], [0.85, 1.45], [-0.2, -0.16], WHITE); p.box([-0.55, 0.55], [0.92, 1.38], [-0.16, -0.15], 0x39423f);
    for (let k = 0; k <= 26; k++) {
      const t = (k / 26) * Math.PI * 2, x = Math.cos(t) * radius, z = Math.sin(t) * radius;
      p.box([x - 0.035, x + 0.035], [0, 0.8], [z - 0.035, z + 0.035], 0xf6f5ef);
      const u = ((k + 1) / 26) * Math.PI * 2;
      if (k < 26) for (const y of [0.35, 0.75]) p.rod([x, y, z], [Math.cos(u) * radius, y, Math.sin(u) * radius], 0.03, y > 0.5 ? 0xb8483a : 0xf6f5ef, 4);
    }
  }
  { // Oval flower bed in the garden of Sher e Bangla Hall
    const { at, rx, rz } = FLOWER_BED;
    p.at(at[0], at[1]);
    p.add(new THREE.CylinderGeometry(1, 1, 0.35, 28).scale(rx, 1, rz).translate(0, 0.175, 0), 0x9a5a4a);
    p.add(new THREE.CylinderGeometry(1, 1, 0.37, 28).scale(rx - 0.3, 1, rz - 0.3).translate(0, 0.19, 0), 0x5a4634);
    for (let i = 0; i < 70; i++) {
      const t = rnd() * 6.28, r = Math.sqrt(rnd()) * 0.88, x = Math.cos(t) * rx * r, z = Math.sin(t) * rz * r;
      p.ball(x, 0.5, z, 0.24, 0x4c8a3a); p.ball(x, 0.76, z, 0.1, [0xf0a020, 0xf0c93a, 0xd8352c][i % 3]);
    }
  }
  /** Clipped or leafy hedge along a line. */
  const hedge = (a: Pt, b: Pt, colors: number[], size: number) => {
    const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (size * 1.1));
    for (let k = 0; k <= n; k++) {
      p.at(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, rnd() * 6);
      p.ball(0, size * 0.6, 0, size * (0.8 + rnd() * 0.35), colors[Math.floor(rnd() * colors.length)]);
    }
  };
  const croton = [0x5f7a2a, 0x8a7a2a, 0xb08a2c, 0x4c6f2c, 0x9a4a2a];
  hedge([-181, 26.7], [-112, 34.2], croton, 0.65); hedge([-90, 36.2], [-52, 40], croton, 0.65); // garden edge north of Nil Komol
  for (const x of [507.6, 514.4]) hedge([x, -20], [x, -62], [0x7a3358, 0x8a3f64, 0x5f2a48], 0.42); // purple hedges, Keramat Ali Hall
  hedge([-318, -108.4], [-246, -97.2], [0x4f8a38, 0x5c9640], 0.35);

  // Poles and wires on the road north of Nil Komol
  NORTH_POLES.forEach(([x, z], i) => {
    p.at(x, z); p.drum(0, 0, 0.15, 0.1, [0, 8.4], STEEL, 7); p.box([-0.05, 0.05], [7.8, 7.9], [-0.9, 0.9], STEEL);
    const q = NORTH_POLES[i + 1];
    if (q) for (const [dz, y] of [[-0.8, 7.95], [0, 8.3], [0.8, 7.95]]) for (let k = 0; k < 6; k++) for (const t of [k / 6, (k + 1) / 6])
      wires.push(x + (q[0] - x) * t, y - 2.2 * t * (1 - t), z + dz + (q[1] - z) * t);
  });
  { // Volleyball net, and stumps on the cricket pitch
    p.at(538, -52);
    for (const z of [-4.6, 4.6]) p.box([-0.05, 0.05], [0, 2.5], [z - 0.05, z + 0.05], 0x3a5f8a);
    p.box([-0.01, 0.01], [2.35, 2.42], [-4.6, 4.6], WHITE); p.box([-0.01, 0.01], [1.5, 1.55], [-4.6, 4.6], WHITE);
    for (let z = -4.4; z < 4.5; z += 0.4) p.box([-0.008, 0.008], [1.5, 2.4], [z, z + 0.02], 0xd8d8d0);
    for (const [x, z] of [[-289, -58.5], [-287, -42]]) { p.at(x, z, 0.12); for (const u of [-0.11, 0, 0.11]) p.box([u - 0.02, u + 0.02], [0, 0.72], [-0.02, 0.02], 0xe8d6a8); }
  }
  { // Second gate by the bazaar: brick pillars with an open steel gate
    for (const [x, z] of [[-31.6, 77.6], [-30.6, 86.6]] as Pt[]) { p.at(x, z); p.box([-0.35, 0.35], [0, 2.6], [-0.35, 0.35], BRICK); p.box([-0.45, 0.45], [2.6, 2.8], [-0.45, 0.45], WHITE); }
  }

  const main = p.mesh(), lines = new THREE.BufferGeometry(), net = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  net.setAttribute('position', new THREE.Float32BufferAttribute(mesh, 3)); net.setAttribute('uv', new THREE.Float32BufferAttribute(meshUv, 2)); net.computeVertexNormals();
  const link = document.createElement('canvas'); link.width = link.height = 64;
  const g = link.getContext('2d')!; g.strokeStyle = '#2a8a50'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
  const t = new THREE.CanvasTexture(link); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  group.add(main, new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x2c2f33 })),
    new THREE.Mesh(net, new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
  return group;
}
