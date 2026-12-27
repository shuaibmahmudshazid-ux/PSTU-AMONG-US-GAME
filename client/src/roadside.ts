import * as THREE from 'three';
import type { Pt } from '../../shared/map.ts';
import {
  BOLLARDS, BUST, FENCES, FLOWER_RING, FOUNTAIN, MAILBOX, PLANTERS, PLAQUE, POLES, STATUE,
} from '../../shared/roadside.ts';

const BRICK = 0x9c4a35, STEEL = 0xaeb4b5, CONCRETE = 0xa7a39a, WHITE = 0xece9e0;

/** Walls, power line, fountain, statue and flower beds along the main road. */
export function createRoadside(): THREE.Group {
  const group = new THREE.Group();
  const pos: number[] = [], color: number[] = [], m = new THREE.Matrix4();
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, c = new THREE.Color(hex);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); color.push(c.r, c.g, c.b); }
  };
  const box = (at: Pt, w: number, y0: number, y1: number, d: number, hex: number, angle = 0) =>
    paint(new THREE.BoxGeometry(w, y1 - y0, d).applyMatrix4(m.makeRotationY(angle).setPosition(at[0], (y0 + y1) / 2, at[1])), hex);
  const drum = (at: Pt, r0: number, r1: number, y0: number, y1: number, hex: number, sides = 16) =>
    paint(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides).translate(at[0], (y0 + y1) / 2, at[1]), hex);
  const ball = (x: number, y: number, z: number, r: number, hex: number) => paint(new THREE.IcosahedronGeometry(r, 0).translate(x, y, z), hex);

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const PETALS = [0xd8352c, 0xe8b820, 0xd84a92, 0xf08a24, 0xf4f0e0];
  const flowers = (x0: number, x1: number, z0: number, z1: number, n: number, petals = PETALS) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), h = 0.2 + rnd() * 0.3;
      ball(x, h * 0.5, z, 0.2, 0x4c8a3a);
      ball(x, h + 0.1, z, 0.1, petals[Math.floor(rnd() * petals.length)]);
    }
  };
  const pot = ([x, z]: Pt, plant = 0x4c8a3a) => {
    drum([x, z], 0.16, 0.26, 0, 0.36, 0x9c2f24, 8);
    ball(x, 0.6, z, 0.3, plant);
  };

  // Boundary walls
  for (const { line, height, style } of FENCES) {
    const [face, pier, cap] = style === 'grey' ? [0xc4c2bb, 0xd2d0c8, 0xb3b0a8] : [BRICK, WHITE, WHITE];
    line.slice(1).forEach((b, i) => {
      const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), angle = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      const at = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      box(at(0.5), len, 0, height, 0.16, face, angle);
      box(at(0.5), len, height, height + 0.1, 0.3, cap, angle);
      const n = Math.max(1, Math.round(len / 3));
      for (let k = 0; k <= n; k++) box(at(k / n), 0.28, 0, height + 0.02, 0.28, pier, angle);
    });
  }
  // Open steel gate to the teachers' lane, and flowers at the foot of the wall
  for (let k = 0; k < 9; k++) box([-203.2 + k * 0.17, 138], 0.03, 0.1, 1.6, 0.03, STEEL);
  for (const y of [0.15, 0.9, 1.55]) box([-202.5, 138], 1.5, y, y + 0.05, 0.05, STEEL);
  flowers(-204, -203, 95, 125, 34, [0xc9286e, 0xd84a92, 0xc9286e]);

  // Pavement on the lake side, with green and white posts
  for (const [a, b] of [[[-223.8, 188], [-219, 140]], [[-215.5, 127], [-214.6, 120]]] as [Pt, Pt][]) {
    box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 1.1, 0, 0.07, Math.hypot(b[0] - a[0], b[1] - a[1]), 0xc9c4b6, Math.atan2(b[0] - a[0], b[1] - a[1]));
  }
  for (const p of BOLLARDS) { drum(p, 0.11, 0.11, 0, 0.8, 0x1f6b45, 8); drum(p, 0.115, 0.115, 0.5, 0.65, 0xf4f4ee, 8); }

  // Power line
  const wire: number[] = [];
  const pole = ([x, z]: Pt, hex: number) => {
    drum([x, z], 0.15, 0.1, 0, 8.6, hex, 7);
    drum([x, z], 0.16, 0.16, 0, 0.6, 0x24262a, 7);
    box([x, z], 2, 7.9, 8.02, 0.1, STEEL);
  };
  POLES.east.forEach((p, i) => {
    pole(p, i % 2 ? CONCRETE : STEEL);
    const q = POLES.east[i + 1];
    if (!q) return;
    for (const [dx, y] of [[-0.9, 8.05], [0, 8.4], [0.9, 8.05], [0, 7]]) {
      const at = (t: number) => [p[0] + dx + (q[0] - p[0]) * t, y - 2.4 * t * (1 - t), p[1] + (q[1] - p[1]) * t];
      for (let k = 0; k < 6; k++) wire.push(...at(k / 6), ...at((k + 1) / 6));
    }
  });
  for (const p of POLES.west) pole(p, STEEL);
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  group.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x2c2f33 })));

  { // Administration forecourt: fountain, bust, plaque, letter box, flag pole
    const { at, radius } = FOUNTAIN;
    drum(at, radius, radius, 0, 0.45, 0x8aa83c, 28);
    drum(at, radius - 0.25, radius - 0.25, 0.4, 0.47, 0x2f7fb0, 28);
    box([at[0] - 0.6, at[1]], 0.3, 0.4, 2.3, 1.5, 0x26282b);
    drum(at, 0.12, 0.05, 0.4, 1.5, 0xdfeaf0, 8);
    box(BUST, 1.1, 0, 0.5, 1.1, BRICK); box(BUST, 0.6, 0.5, 1.5, 0.6, WHITE);
    drum([BUST[0], BUST[1]], 0.28, 0.12, 1.5, 1.85, 0xf6f5f0, 10); ball(BUST[0], 2.05, BUST[1], 0.2, 0xf6f5f0);
    box(PLAQUE, 0.6, 0, 1.15, 1.1, BRICK); box(PLAQUE, 0.7, 1.15, 1.25, 1.2, 0xc2553c);
    box([PLAQUE[0] + 0.32, PLAQUE[1]], 0.04, 0.35, 0.95, 0.8, 0xe6e4dc);
    drum(MAILBOX, 0.2, 0.2, 0, 1.15, 0xd3221e, 12); drum(MAILBOX, 0.23, 0.12, 1.15, 1.3, 0xd3221e, 12);
    drum([-221.5, 106.5], 0.05, 0.04, 0, 7.5, STEEL, 6);
    for (const p of [[-213.8, 103], [-213.8, 107], [-213.8, 111], [-213.8, 115], [-216.5, 98.6], [-219, 101], [-222, 103], [-225, 106]] as Pt[]) pot(p);
  }
  { // Freedom sculpture on its black plinth: a leaning figure with a raised arm and a flag
    const [x, z] = STATUE, metal = 0xb5c0be;
    box(STATUE, 3.2, 0, 0.35, 3.2, BRICK); box(STATUE, 2.6, 0.35, 1.25, 1.8, 0x1b1c1f);
    const rod = (a: number[], b: number[], r0: number, r1: number) => {
      const p = new THREE.Vector3(...a as [number, number, number]), q = new THREE.Vector3(...b as [number, number, number]);
      const dir = q.clone().sub(p), g = new THREE.CylinderGeometry(r1, r0, dir.length(), 7);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
      paint(g.translate(x + (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z + (a[2] + b[2]) / 2), metal);
    };
    rod([-0.7, 1.25, 0], [0, 2.8, 0], 0.16, 0.22); rod([0.6, 1.25, 0.2], [0, 2.8, 0], 0.16, 0.22);
    rod([0, 2.7, 0], [0.25, 4, 0], 0.26, 0.34); ball(x + 0.35, 4.4, z, 0.24, metal);
    rod([0.25, 3.9, 0], [1.25, 4.9, 0.1], 0.12, 0.08); rod([0.2, 3.85, 0], [-0.9, 3.4, 0.2], 0.12, 0.08);
    paint(new THREE.BoxGeometry(1.5, 0.7, 0.06).applyMatrix4(m.makeRotationZ(0.3).setPosition(x - 1.1, 3.7, z + 0.2)), metal);
    flowers(x - 4.6, x + 4.6, z + 4.6, z + 5.2, 12);
  }

  // Hedges around the mosque lawn
  const hedge = (a: Pt, b: Pt) => box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 0.7, 0, 0.55, Math.hypot(b[0] - a[0], b[1] - a[1]), 0x8fa83a, Math.atan2(b[0] - a[0], b[1] - a[1]));
  hedge([-204.7, 21], [-203.2, 3.8]); hedge([-205.2, 3.6], [-203.4, 3.6]); hedge([-225, 21], [-204.7, 21]);

  // Garden between the two faculties, the health centre's round bed, planters
  flowers(-189.8, -186.2, -28.5, -22.5, 60); flowers(-186, -150, -28.8, -28, 40); flowers(-186, -150, -22.6, -21.8, 40);
  drum(FLOWER_RING.at, 1.5, 1.2, 0, 0.3, 0x7a5c40, 16);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.28, [x, z] = FLOWER_RING.at;
    ball(x + Math.cos(a) * 1.2, 0.4, z + Math.sin(a) * 1.2, 0.17, i % 2 ? 0x4c8a3a : 0xf08a24);
  }
  pot(FLOWER_RING.at);
  for (const [x, z] of PLANTERS) {
    drum([x, z], 1.5, 1.5, 0, 0.5, 0x7d2f25, 8); drum([x, z], 1.25, 1.25, 0.45, 0.52, 0x5a4634, 8);
    drum([x, z], 0.14, 0.1, 0.5, 1.7, 0x6e5138, 6);
    paint(new THREE.IcosahedronGeometry(1.7, 1).scale(1, 0.75, 1).translate(x, 2.6, z), 0x3f7a2c);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  group.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
  return group;
}
