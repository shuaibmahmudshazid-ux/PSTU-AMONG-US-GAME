import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap } from '../../shared/map.ts';
import { GATE, gateToWorld, LEAVES, MAIN_GATE_WINGS, mainGatePose } from '../../shared/main-gate.ts';
import { brickTexture, canvasTexture, pstuLogoTexture } from './textures.ts';

const BLACK = 0x1c1d20, TERRACOTTA = 0xa8512f, PANEL = 0xebe6dc, FINIAL = 0xe5d3ad;

/** Steel gate leaf: spiked bars with ornamental bands. */
const leafTexture = () => canvasTexture(256, 512, (g) => {
  g.fillStyle = '#d9dde0';
  for (let x = 8; x < 250; x += 16) {
    g.fillRect(x, 24, 5, 488);
    g.beginPath(); g.moveTo(x - 3, 26); g.lineTo(x + 2.5, 2); g.lineTo(x + 8, 26); g.fill();
  }
  g.fillRect(0, 60, 12, 452); g.fillRect(244, 60, 12, 452);
  for (const y of [98, 208, 352, 470]) {
    g.fillStyle = '#c3c8cc'; g.fillRect(0, y, 256, 26);
    g.strokeStyle = '#8d9499'; g.lineWidth = 3;
    for (let x = 12; x < 256; x += 22) { g.beginPath(); g.arc(x, y + 13, 7, 0, 7); g.stroke(); }
  }
});

const spikeTexture = () => {
  const t = canvasTexture(64, 64, (g) => {
    g.fillStyle = '#4a2320';
    for (const x of [8, 24, 40, 56]) {
      g.fillRect(x - 2, 14, 4, 50);
      g.beginPath(); g.moveTo(x - 5, 18); g.lineTo(x, 1); g.lineTo(x + 5, 18); g.fill();
    }
    g.fillRect(0, 34, 64, 5);
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
};

/** Paints text as large as fits the canvas width. */
function fitText(g: CanvasRenderingContext2D, text: string, y: number, size: number, maxWidth: number, family: string) {
  const font = (s: number) => { g.font = `700 ${s}px ${family}`; };
  font(size);
  font(Math.min(size, (size * maxWidth) / g.measureText(text).width));
  g.fillText(text, g.canvas.width / 2, y);
}
const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

export function createMainGate(map: GameMap): THREE.Group | null {
  const pose = mainGatePose(map);
  if (!pose) return null;
  const bricks: THREE.BufferGeometry[] = [], solids: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.position.set(pose.at[0], 0, pose.at[1]);
  group.rotation.y = pose.angle;

  type Range = [number, number];
  const box = (x: Range, y: Range, z: Range) => {
    const g = new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]);
    return g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  };
  const brick = (x: Range, y: Range, z: Range) => {
    const g = box(x, y, z), uv = g.attributes.uv;
    const w = x[1] - x[0], h = y[1] - y[0], d = z[1] - z[0];
    [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([u, v], face) => {
      for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, (uv.getY(i) * v) / 0.6);
    });
    bricks.push(g);
  };
  const paint = (g: THREE.BufferGeometry, color: number) => {
    const c = new THREE.Color(color), n = g.attributes.position.count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    solids.push(g);
  };
  const solid = (x: Range, y: Range, z: Range, color: number) => paint(box(x, y, z), color);

  /** Brick tower with a black base and black grooves. */
  const tower = (p: { x0: number; x1: number; depth: number; height: number }, base: number, grooves: number[]) => {
    const d = p.depth / 2;
    solid([p.x0 - 0.02, p.x1 + 0.02], [0, base], [-d - 0.02, d + 0.02], BLACK);
    brick([p.x0, p.x1], [base, p.height], [-d, d]);
    for (const y of grooves) solid([p.x0 - 0.015, p.x1 + 0.015], [y, y + 0.06], [-d - 0.015, d + 0.015], BLACK);
  };
  const { block, booth, pillar, pier, beam, wall } = GATE;
  tower(block, 0.6, [2.35, 3.95, 5.5, 7.2]);
  tower(booth, 0.65, [2.85]);
  tower(pillar, 0.65, [2.7, 4.5, 6.0, 7.8]);
  tower(pier, 0.55, [2.6]);
  solid([booth.x0 - 0.04, booth.x1 + 0.04], [booth.height, booth.height + 0.06], [-1.24, 1.24], BLACK);

  // Roof beam, its black edge, ceiling lights and the round-ish centre column.
  brick([beam.x0, beam.x1], [beam.y0, beam.y1], [beam.z0, beam.z1]);
  solid([beam.x0 - 0.05, beam.x1 + 0.05], [beam.y1, beam.y1 + 0.09], [beam.z0 - 0.05, beam.z1 + 0.05], BLACK);
  brick([-0.26, 0.26], [booth.height, beam.y0], [-0.26, 0.26]);
  for (const x of [-3.8, -2.4, 1.6, 3.2, 4.3]) solid([x - 0.08, x + 0.08], [beam.y0 - 0.02, beam.y0], [0.7, 0.86], 0xfff6dc);

  // Guard booth windows, front and back.
  const z = booth.depth / 2;
  for (const side of [1, -1]) {
    const at = (a: number, b: number): Range => (side > 0 ? [z + a, z + b] : [-z - b, -z - a]);
    for (const x of [-0.62, 0.62]) {
      solid([x - 0.48, x + 0.48], [1.42, 2.78], at(0, 0.05), 0xe4e6e6);
      solid([x - 0.42, x - 0.02], [1.48, 2.72], at(0.03, 0.06), 0x6f858c);
      solid([x + 0.02, x + 0.42], [1.48, 2.72], at(0.03, 0.06), 0x6f858c);
      for (let y = 1.6; y < 2.7; y += 0.16) solid([x - 0.42, x + 0.42], [y, y + 0.025], at(0.05, 0.07), 0xcdd3d4);
    }
  }

  // Decorative wing walls: warm off-white plastered panels in a terracotta frame, with spherical finials and dark wrought-iron spikes.
  const spikes: THREE.BufferGeometry[] = [];
  const toLocal = ([wx, wz]: readonly [number, number]): [number, number] => {
    const dx = wx - pose.at[0], dz = wz - pose.at[1], c = Math.cos(pose.angle), s = Math.sin(pose.angle);
    return [dx * c - dz * s, dx * s + dz * c];
  };
  const m = new THREE.Matrix4();
  for (const w of MAIN_GATE_WINGS) {
    const start = toLocal(gateToWorld(pose, w.side === 'west' ? block.x0 : pier.x1, 0)), end = toLocal(w.end);
    const dx = end[0] - start[0], dz = end[1] - start[1], len = Math.hypot(dx, dz), rot = Math.atan2(-dz, dx);
    const d = wall.depth / 2, h = wall.height, n = w.panels, step = len / n;
    m.makeRotationY(rot).setPosition(start[0], 0, start[1]);
    const wbox = (x: Range, y: Range, z: Range, color: number) => paint(box(x, y, z).applyMatrix4(m), color);
    wbox([0, len], [0, 0.36], [-d - 0.02, d + 0.02], 0x2b3438);
    wbox([0, len], [0.36, h - 0.16], [-d + 0.06, d - 0.06], PANEL);
    wbox([0, len], [0.36, 0.56], [-d, d], TERRACOTTA);
    wbox([0, len], [h - 0.24, h], [-d - 0.04, d + 0.04], TERRACOTTA);
    for (let i = 0; i <= n; i++) {
      const x = Math.min(len - 0.14, Math.max(0.14, i * step));
      wbox([x - 0.14, x + 0.14], [0.36, h + 0.06], [-d - 0.03, d + 0.03], TERRACOTTA);
      if (i > 0) paint(new THREE.SphereGeometry(0.13, 10, 8).translate(x, h + 0.18, 0).applyMatrix4(m), FINIAL);
    }
    const s = new THREE.PlaneGeometry(len, 0.48);
    for (let i = 0; i < 4; i++) s.attributes.uv.setX(i, s.attributes.uv.getX(i) * Math.round(len / 0.55));
    spikes.push(s.translate(len / 2, h + 0.24, 0).applyMatrix4(m));
  }

  const leaves = LEAVES.map((l) => new THREE.PlaneGeometry(l.length, GATE.leafHeight)
    .rotateY(Math.PI / 2).translate(l.x, GATE.leafHeight / 2 + 0.05, -l.length / 2));

  const cutout = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide });
  const add = (parts: THREE.BufferGeometry[], material: THREE.Material) => group.add(new THREE.Mesh(mergeGeometries(parts), material));
  add(bricks, new THREE.MeshLambertMaterial({ map: brickTexture() }));
  add(solids, new THREE.MeshLambertMaterial({ vertexColors: true }));
  add(leaves, cutout(leafTexture()));
  add(spikes, cutout(spikeTexture()));

  const sign = (w: number, h: number, x: number, y: number, depth: number, texture: THREE.Texture) =>
    add([new THREE.PlaneGeometry(w, h).translate(x, y, depth + 0.03)], cutout(texture));
  sign(6, 0.72, 0, (beam.y0 + beam.y1) / 2 + 0.08, beam.z1 + 0.02, canvasTexture(1536, 184, (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#3a1c14'; g.translate(5, 5);
    fitText(g, 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 96, 130, 1500, BANGLA);
    g.fillStyle = '#fff'; g.translate(-5, -5);
    fitText(g, 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 96, 130, 1500, BANGLA);
  }));
  sign(2.7, 0.62, (block.x0 + block.x1) / 2, 4.85, block.depth / 2, canvasTexture(1024, 236, (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [o, color] of [[-5, '#1d0f09'], [0, '#f0cd8f']] as const) {
      g.fillStyle = color;
      g.setTransform(1, 0, 0, 1, -o, -o);
      fitText(g, 'Patuakhali Science and', 64, 92, 990, 'Arial, sans-serif');
      fitText(g, 'Technology University', 174, 92, 990, 'Arial, sans-serif');
    }
  }));
  sign(1.25, 1.35, 0, 3.62, z, pstuLogoTexture());
  sign(0.78, 0.5, 0, 1.02, z, canvasTexture(256, 164, (g) => {
    g.fillStyle = '#f7f7f4'; g.fillRect(0, 0, 256, 164);
    g.strokeStyle = '#222'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 154);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1d3f8f';
    fitText(g, 'বিশ্ববিদ্যালয় গেট', 82, 44, 220, BANGLA);
  }));
  return group;
}
