import * as THREE from 'three';
import type { GameMap } from '../../shared/map.ts';
import { isReplacedByOuterGate } from '../../shared/outer-gates.ts';
import { Painter } from './paint.ts';
import { canvasTexture } from './textures.ts';

// Everyday shop words, not the names of real shops.
const WORDS = ['মুদি দোকান', 'ফার্মেসি', 'চা ঘর', 'লাইব্রেরি', 'হোটেল', 'টেলিকম', 'ফলের দোকান', 'স্টেশনারি'];
const BOARD = ['#1f6f4a', '#b3261e', '#22408f', '#c26a12', '#7a1f5c', '#0f6f86', '#2d7a2a', '#8a2a1a'];
const WALLS = [0xd8d2c0, 0xb9c7bd, 0xc9b38f, 0xa9b8c4, 0xd9c9b2, 0xbfae98, 0xcfd3cf, 0xc7a58c];
const CLOTH = [0xc93a2b, 0x2f6fb0, 0x2f8a52, 0xd58a26, 0xc93a2b, 0x7c8f9a, 0x2f6fb0, 0xb8542e];
const TIN = [0xa9b0b3, 0x9c7f6d, 0xb4b8b6, 0x8fa39a, 0xa88c78, 0xa9b0b3, 0x97a3ab, 0xb08d78];
const GOODS = [0xd9a441, 0xa3352b, 0x5e9a3c, 0xe07b2a, 0xc9b27a, 0x7d2f4a];

/** Pirtala Bazar and the tin-roofed houses around the campus. */
export function createBazaar(map: GameMap): THREE.Group {
  const group = new THREE.Group(), p = new Painter();
  const roof = { pos: [] as number[], uv: [] as number[], color: [] as number[] };
  const signs = { pos: [] as number[], uv: [] as number[] };
  const v = new THREE.Vector3(), m = new THREE.Matrix4(), c = new THREE.Color();
  const face = (to: { pos: number[]; uv: number[] }, pts: number[][], uv: number[][]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) { v.fromArray(pts[i]).applyMatrix4(m); to.pos.push(v.x, v.y, v.z); to.uv.push(...uv[i]); }
  };
  /** Sheet of corrugated tin; the ridges run down the slope. */
  const sheet = (x0: number, x1: number, a: [number, number], b: [number, number], hex: number) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    face(roof, [[x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]]], [[x0, 0], [x1, 0], [x1, len], [x0, len]]);
    c.set(hex); for (let i = 0; i < 6; i++) roof.color.push(c.r, c.g, c.b);
  };
  map.houses.forEach((h, n) => {
    if (isReplacedByOuterGate(h.at[0], h.at[1])) return;
    const w = h.w / 2, d = h.d / 2, top = h.h, wall = WALLS[h.tone], t = h.tone;
    p.at(h.at[0], h.at[1], h.a); m.makeRotationY(h.a).setPosition(h.at[0], 0, h.at[1]);
    if (h.kind === 'shop') {
      p.box([-w, w], [0, 0.18], [-d, d], 0x9d968a);
      p.box([-w, w], [0.18, top], [-d, -d + 0.12], wall);
      for (const s of [-1, 1]) p.box(s < 0 ? [-w, -w + 0.12] : [w - 0.12, w], [0.18, top], [-d, d], wall);
      p.box([-w, w], [top - 0.55, top], [d - 0.12, d], wall);
      if ((n * 7) % 4) { // open: shelves with goods, a counter, sometimes a stall outside
        p.box([-w + 0.12, w - 0.12], [0.18, top - 0.1], [-d + 0.1, -d + 0.2], 0x4a3c30);
        for (let y = 0.7; y < 2.2; y += 0.5) {
          p.box([-w + 0.2, w - 0.2], [y, y + 0.05], [-d + 0.2, -d + 0.6], 0x8a6a48);
          for (let x = -w + 0.4; x < w - 0.3; x += 0.42) p.box([x, x + 0.3], [y + 0.05, y + 0.36], [-d + 0.25, -d + 0.5], GOODS[(n + Math.round(x * 5 + y * 9) + 60) % 6]);
        }
        p.box([-w + 0.3, w - 0.9], [0.18, 1.05], [d - 0.9, d - 0.4], t % 2 ? 0x9fb7c0 : 0x8a5f3a);
        if (t % 3 === 0) for (let i = 0; i < 3; i++) {
          const x = -w + 0.7 + i * ((h.w - 1.2) / 2.4);
          p.drum(x, d + 0.45, 0.36, 0.42, [0, 0.45], 0x9a7748, 8); p.add(new THREE.ConeGeometry(0.38, 0.3, 8).translate(x, 0.6, d + 0.45), GOODS[(n + i) % 6]);
        }
      } else { // shutter down
        p.box([-w + 0.12, w - 0.12], [0.18, top - 0.55], [d - 0.14, d - 0.08], 0x8d979b);
        for (let y = 0.4; y < top - 0.6; y += 0.28) p.box([-w + 0.12, w - 0.12], [y, y + 0.05], [d - 0.1, d - 0.05], 0x747e83);
      }
      sheet(-w - 0.15, w + 0.15, [-d - 0.2, top + 0.02], [d + 0.2, top + 0.45], TIN[t]);
      p.box([-w, w], [top, top + 0.38], [d - 0.1, d], wall);
      const y0 = top - 0.6; // cloth or tin awning over the pavement
      if (t % 2) sheet(-w, w, [d, y0], [d + 1.05, y0 - 0.4], TIN[(t + 3) % 8]);
      else p.quad([-w, y0, d], [w, y0, d], [w, y0 - 0.45, d + 1.1], [-w, y0 - 0.45, d + 1.1], CLOTH[t]);
      const k = (n * 5) % 8, bw = Math.min(w - 0.15, 1.7);
      face(signs, [[-bw, top - 0.5, d + 0.03], [bw, top - 0.5, d + 0.03], [bw, top + 0.3, d + 0.03], [-bw, top + 0.3, d + 0.03]], [[0, 1 - (k + 1) / 8], [1, 1 - (k + 1) / 8], [1, 1 - k / 8], [0, 1 - k / 8]]);
    } else {
      p.box([-w, w], [0, 0.35], [-d, d], 0x8f8578); p.box([-w, w], [0.35, top], [-d, d], wall);
      const ridge = top + 1.35, o = 0.55;
      sheet(-w - o, w + o, [d + o, top - 0.3], [0, ridge], TIN[t]); sheet(-w - o, w + o, [-d - o, top - 0.3], [0, ridge], TIN[t]);
      for (const x of [-w, w]) p.quad([x, top - 0.02, -d], [x, top - 0.02, d], [x, ridge - 0.12, 0], [x, ridge - 0.12, 0], wall);
      p.box([-0.5, 0.5], [0.35, 2.3], [d, d + 0.05], 0x5a4632);
      for (const x of [-w * 0.6, w * 0.6]) { p.box([x - 0.45, x + 0.45], [1.1, 2.1], [d, d + 0.05], 0x3d4a4a); p.box([x - 0.52, x + 0.52], [1.02, 1.1], [d, d + 0.1], 0xe5e0d2); }
    }
  });
  const make = (s: { pos: number[]; uv: number[]; color?: number[] }, map: THREE.Texture) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2));
    if (s.color) g.setAttribute('color', new THREE.Float32BufferAttribute(s.color, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map, vertexColors: !!s.color, side: THREE.DoubleSide }));
  };
  const tin = canvasTexture(128, 256, (g) => {
    const f = g.createLinearGradient(0, 0, 32, 0);
    for (const [k, col] of [[0, '#8f8f8f'], [0.5, '#ffffff'], [1, '#8f8f8f']] as const) f.addColorStop(k, col);
    for (let x = 0; x < 128; x += 32) { g.save(); g.translate(x, 0); g.fillStyle = f; g.fillRect(0, 0, 32, 256); g.restore(); }
    for (let i = 0; i < 22; i++) { g.fillStyle = i % 2 ? '#8a4a2222' : '#ffffff22'; g.fillRect((i * 53) % 128, (i * 97) % 256, 10 + (i % 4) * 8, 50); }
  });
  tin.wrapS = tin.wrapT = THREE.RepeatWrapping; tin.repeat.set(1.6, 0.4);
  const atlas = canvasTexture(512, 1024, (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    WORDS.forEach((word, i) => {
      g.fillStyle = BOARD[i]; g.fillRect(0, i * 128, 512, 128);
      g.strokeStyle = '#f5e6b8'; g.lineWidth = 6; g.strokeRect(8, i * 128 + 8, 496, 112);
      g.fillStyle = i % 2 ? '#fff3c9' : '#ffffff'; g.font = '700 66px "Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif'; g.fillText(word, 256, i * 128 + 68);
    });
  });
  group.add(p.mesh(), make(roof, tin), make(signs, atlas));
  return group;
}
