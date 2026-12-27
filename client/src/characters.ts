import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The students of the campus: big heads, big eyes, drawn with a dark outline. Everything is calculated here, no
// pictures. The clothes take the player's colour; `LOOKS` in shared/game.ts holds the names, in the same order.

type Range = [start: number, length: number];
const HEAD = { x: 0.42, y: 0.39, z: 0.4, at: 1.27 };
const INK = 0x1c1418, WHITE = 0xfaf6ee, GOLD = 0xf0c14b, SHOE = 0x3a2a26;
const shade = (hex: number, k: number) => { const c = new THREE.Color(hex); return (k < 1 ? c.multiplyScalar(k) : c.lerp(new THREE.Color(0xffffff), k - 1)).getHex(); };

/** Collects coloured shapes; each may bring its own ink line, a slightly larger shape seen from inside. */
class Clay {
  private list: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, color: number, ink = 0.014) {
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (ink) {
      const o = g.clone(), p = o.attributes.position, n = o.attributes.normal;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * ink, p.getY(i) + n.getY(i) * ink, p.getZ(i) + n.getZ(i) * ink);
      for (let i = 0; i < p.count; i += 3) for (const a of [p, n]) { // turned inside out
        const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)];
        a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, x, y, z);
      }
      this.push(o, INK);
    }
    this.push(g, color);
    return this;
  }
  private push(g: THREE.BufferGeometry, hex: number) {
    const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    this.list.push(g.setAttribute('color', new THREE.BufferAttribute(a, 3)));
  }
  build() { return mergeGeometries(this.list)!; }

  ball(size: number[], at: number[], color: number, ink?: number, turn = [0, 0, 0]) {
    return this.add(smooth(new THREE.SphereGeometry(1, size[0] > 0.3 ? 24 : 12, size[0] > 0.3 ? 16 : 9).scale(size[0], size[1], size[2]).rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(at[0], at[1], at[2])), color, ink);
  }
  /** Turned on a wheel: [radius, height] from low to high. arc 0 looks forward. */
  turned(line: number[][], color: number, { arc = [0, Math.PI * 2] as Range, deep = 0.88, ink = 0.014, shape = (_: THREE.Vector3) => {} } = {}) {
    const g = new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), 22, arc[0], arc[1]).scale(1, 1, deep), v = new THREE.Vector3(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { shape(v.fromBufferAttribute(p, i)); p.setXYZ(i, v.x, v.y, v.z); }
    return this.add(g, color, ink);
  }
  /** Soft rope through points, thinner at the end. */
  rope(points: number[][], r: number, color: number, end = 0.3) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(curve, 12, r, 8), p = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 8; j++) { const k = i * 9 + j, t = i / 12; curve.getPointAt(t, c); v.fromBufferAttribute(p, k).sub(c).multiplyScalar(Math.sin(Math.PI * (0.12 + 0.85 * t)) * (1 - t * (1 - end)) * 1.25).add(c); p.setXYZ(k, v.x, v.y, v.z); }
    g.computeVertexNormals(); return this.add(g, color);
  }
  /** Flat shape lying on the head like a sticker: angles from the nose, in radians. */
  sticker(x: number, y: number, w: number, h: number, color: number, layer: number, lift = 1) {
    const pos: number[] = [], normal: number[] = [], n = 16, at = (a: number, k: number) => {
      const s = x + Math.cos(a) * w * k, t = y + Math.sin(a) * h * k, d = new THREE.Vector3(Math.sin(s) * Math.cos(t), Math.sin(t), Math.cos(s) * Math.cos(t)), r = lift + layer * 0.006;
      pos.push(d.x * HEAD.x * r, d.y * HEAD.y * r + HEAD.at, d.z * HEAD.z * r); normal.push(d.x, d.y + 0.25, d.z);
    };
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; at(0, 0); at(a, 1); at(b, 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    return this.add(g, color, 0);
  }
  /** A shell around the head (hair, hood, scarf) with an opening for the face; `edge` gives its half-width in
   *  radians for each direction around the nose (0 = up, PI = down), so the rim is always clean. */
  shell(size: number, color: number, edge: Edge, shape = (_: THREE.Vector3, __: THREE.Vector3) => {}, ink = 0.014) {
    const around = 44, rings = 11, pos: number[] = [], index: number[] = [], d = new THREE.Vector3(), v = new THREE.Vector3();
    for (let j = 0; j <= rings + 1; j++) for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2, e = edge(a), t = j < 2 ? e : e + (Math.PI - e) * ((j - 1) / rings) ** 1.15, r = j ? size : 0.95;
      d.set(Math.sin(t) * Math.sin(a), Math.sin(t) * Math.cos(a), Math.cos(t));
      v.set(d.x * HEAD.x * r, d.y * HEAD.y * r, d.z * HEAD.z * r); shape(v, d);
      pos.push(v.x, v.y + HEAD.at, v.z);
      if (j <= rings) { const n = (i + 1) % around, k = j * around; index.push(k + i, k + n, k + around + i, k + n, k + around + n, k + around + i); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
    for (let i = 0; i < around; i++) g.attributes.normal.setXYZ((rings + 1) * around + i, 0, 0, -1); // where all lines meet
    return this.add(g, color, ink);
  }
  rim(size: number, edge: Edge, r: number, color: number) {
    const pts = Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2, t = edge(a); return new THREE.Vector3(Math.sin(t) * Math.sin(a) * HEAD.x * size, Math.sin(t) * Math.cos(a) * HEAD.y * size + HEAD.at, Math.cos(t) * HEAD.z * size); });
    return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 44, r, 6, true), color, 0.008);
  }
}
type Edge = (a: number) => number;
/** Opening from its half-width above, beside, at the jaw and below the nose. */
const opening = (up: number, side: number, jaw: number, down: number, teeth = 0, points = 5): Edge => (a) => {
  const t = Math.abs(a > Math.PI ? a - Math.PI * 2 : a), m = THREE.MathUtils.smoothstep, k = Math.max(0, 1 - t / 1.35);
  return up + (side - up) * m(t, 0.3, 1.57) + (jaw - side) * m(t, 1.57, 2.35) + (down - jaw) * m(t, 2.35, 3.1) + (teeth ? teeth * (Math.abs(Math.sin(a * points + 0.5)) - 0.5) * Math.sqrt(k) : 0);
};
/** Normals that also match across the seam of a sphere. */
function smooth(g: THREE.BufferGeometry) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, sum = new Map<string, THREE.Vector3>(), key = (i: number) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(n, i), k = key(i), s = sum.get(k); if (s) s.add(v); else sum.set(k, v); }
  for (let i = 0; i < p.count; i++) { const v = sum.get(key(i))!; const l = v.length() || 1; n.setXYZ(i, v.x / l, v.y / l, v.z / l); }
  return g;
}

interface Style { girl: boolean; skin: number; eye: number; hair: number; dress: (c: Clay, color: number, s: Style) => void; legs?: number; sleeve?: (color: number) => number }

const face = (c: Clay, s: Style) => {
  c.ball([HEAD.x, HEAD.y, HEAD.z], [0, HEAD.at, 0], s.skin);
  for (const k of [-1, 1]) {
    c.sticker(k * 0.37, -0.12, 0.155, 0.235, INK, 1).sticker(k * 0.37, -0.15, 0.118, 0.185, s.eye, 2).sticker(k * 0.37, -0.1, 0.07, 0.11, INK, 3)
      .sticker(k * 0.37 - 0.045, -0.02, 0.05, 0.06, 0xffffff, 4).sticker(k * 0.37 + 0.045, -0.24, 0.028, 0.032, 0xffffff, 4)
      .sticker(k * 0.38, 0.205, s.girl ? 0.1 : 0.125, s.girl ? 0.016 : 0.026, shade(s.hair, 0.6), 1)
      .sticker(k * 0.68, -0.34, 0.11, 0.06, s.girl ? 0xf2948c : 0xe09a78, 1);
    if (s.girl) c.sticker(k * 0.53, -0.015, 0.05, 0.03, INK, 2);
  }
  c.sticker(0, -0.44, 0.085, 0.045, 0x8a3b34, 1).sticker(0, -0.415, 0.1, 0.045, s.skin, 2);
};
const SHORT = (up = 0.36, points = 5) => opening(up, 0.92, 1.25, 2.05, 0.16, points), LONG = (up = 0.36, points = 6) => opening(up, 0.86, 0.98, 1.5, 0.16, points);
const long = (down: number, wide = 1) => (v: THREE.Vector3, d: THREE.Vector3) => { const k = THREE.MathUtils.smoothstep(-d.y, -0.15, 0.9) * THREE.MathUtils.smoothstep(-d.z, -0.75, -0.1); v.y -= k * down; v.x *= 1 + k * (wide - 1); v.z -= k * 0.06; };

const coat = (c: Clay, color: number, hem = 0.4) => c.turned([[0.02, hem - 0.01], [0.29, hem], [0.27, 0.5], [0.235, 0.66], [0.24, 0.8], [0.17, 0.91], [0.05, 0.95]], color);
const gown = (c: Clay, color: number, hem = 0.3, wide = 0.42) => c.turned([[0.02, hem + 0.02], [wide, hem], [wide * 0.93, hem + 0.06], [wide * 0.72, 0.5], [0.2, 0.67], [0.22, 0.8], [0.15, 0.91], [0.05, 0.95]], color);
const belt = (c: Clay, y: number, r: number, color: number, h = 0.05) => c.turned([[r - 0.01, y], [r, y + 0.005], [r, y + h], [r - 0.01, y + h + 0.005]], color, { ink: 0 });
const front = (c: Clay, w: number, h: number, y: number, z: number, color: number, tilt = 0) => c.add(new THREE.BoxGeometry(w, h, 0.03).rotateX(tilt).translate(0, y, z), color, 0);
const buttons = (c: Clay, z: number, ys: number[]) => ys.forEach((y) => c.ball([0.018, 0.018, 0.012], [0, y, z], GOLD, 0));
const cape = (c: Clay, color: number, low: number, wide: number, gap = 0.75) => c.turned([[wide, low], [wide * 0.86, low + 0.2], [0.285, 0.74], [0.2, 0.93]], color, { arc: [gap, Math.PI * 2 - gap * 2], deep: 0.95 });
const bag = (c: Clay, color: number) => c.ball([0.2, 0.22, 0.13], [0, 0.68, -0.27], color).ball([0.13, 0.09, 0.05], [0, 0.6, -0.39], shade(color, 1.15), 0.01).ball([0.205, 0.07, 0.1], [0, 0.84, -0.27], shade(color, 0.75), 0);
const bow = (c: Clay, x: number, y: number, z: number, s: number, color: number) => { for (const k of [-1, 1]) c.ball([s, s * 0.62, s * 0.4], [x + k * s * 0.9, y, z], color, 0.01, [0, 0, k * 0.35]); return c.ball([s * 0.35, s * 0.35, s * 0.35], [x, y, z + s * 0.2], shade(color, 0.75), 0); };
const flower = (c: Clay, x: number, y: number, z: number, s: number, color: number) => { for (let i = 0; i < 5; i++) c.ball([s * 0.55, s * 0.55, s * 0.35], [x + Math.sin(i * 1.257) * s * 0.7, y + Math.cos(i * 1.257) * s * 0.7, z], color, 0.008); return c.ball([s * 0.4, s * 0.4, s * 0.3], [x, y, z + s * 0.25], GOLD, 0); };
/** Hood: a wide shell with a soft point behind, and a hem around the face. */
const hood = (c: Clay, color: number, trim: number) => {
  const e = opening(0.66, 0.86, 0.95, 1);
  return c.shell(1.19, color, e, (v, d) => { const k = THREE.MathUtils.smoothstep(d.y - d.z * 0.7, 0.55, 1.3); v.y += k * 0.09; v.z -= k * 0.13; if (d.y < 0) v.x *= 1 - d.y * d.y * 0.1; }, 0.016).rim(1.19, e, 0.024, trim);
};
const brimHat = (c: Clay, color: number, band: number, brim: number, line: number[][], bend = 0) => {
  const y = 1.5;
  c.turned([[0.3, y - 0.01], [brim, y - 0.05], [brim + 0.01, y - 0.03], [0.32, y + 0.03]], color, { deep: 0.97, shape: (v) => { v.y -= Math.abs(v.x) > 0.3 ? (Math.abs(v.x) - 0.3) * 0.22 : 0; } });
  c.turned([[0.385, y], ...line], color, { deep: 0.97, shape: (v) => { const k = Math.max(0, v.y - y - 0.15); v.x += k * k * bend; v.z -= k * k * Math.abs(bend) * 0.6; } });
  return c.turned([[0.39, y + 0.005], [0.392, y + 0.02], [0.375, y + 0.09], [0.36, y + 0.1]], band, { deep: 0.97, ink: 0 });
};

const STYLES: Style[] = [
  // ---- boys
  { girl: false, skin: 0xe0a57c, eye: 0x4a3020, hair: 0x23232c, dress: (c, color, s) => { // student in a blazer
    coat(c, color, 0.42); front(c, 0.13, 0.26, 0.77, 0.2, WHITE, -0.1); front(c, 0.045, 0.24, 0.75, 0.222, 0xb3262c, -0.08); buttons(c, 0.245, [0.56, 0.49]);
    c.shell(1.1, s.hair, SHORT(0.34, 5));
    for (const [x, y, z, a] of [[0, 1.68, -0.05, 0.2], [0.17, 1.65, -0.08, -0.5], [-0.18, 1.64, -0.05, 0.7], [0.1, 1.6, -0.3, -0.2], [-0.13, 1.56, -0.34, 0.3]]) c.ball([0.09, 0.13, 0.1], [x, y, z], s.hair, 0.012, [-0.4, 0, a]);
    bag(c, 0x4b3a33);
  } },
  { girl: false, skin: 0xc98d62, eye: 0x2d5fa8, hair: 0x4a2f22, dress: (c, color, s) => { // cadet with a peaked cap
    coat(c, color, 0.36); belt(c, 0.54, 0.268, 0x3a2a26); buttons(c, 0.226, [0.82, 0.74, 0.66]); front(c, 0.07, 0.06, 0.567, 0.245, GOLD);
    for (const k of [-1, 1]) c.ball([0.1, 0.035, 0.09], [k * 0.21, 0.885, 0], GOLD, 0.008);
    c.shell(1.07, s.hair, SHORT(0.42, 7));
    c.turned([[0.4, 1.46], [0.41, 1.5], [0.46, 1.62], [0.44, 1.68], [0.2, 1.72], [0.01, 1.72]], color, { deep: 0.95 }); c.turned([[0.405, 1.46], [0.415, 1.47], [0.422, 1.53], [0.41, 1.54]], shade(color, 0.45), { deep: 0.95, ink: 0 });
    c.turned([[0.36, 1.455], [0.54, 1.42], [0.545, 1.435], [0.37, 1.49]], 0x26222a, { arc: [-0.95, 1.9], deep: 0.98 }); c.ball([0.055, 0.06, 0.025], [0, 1.58, 0.42], GOLD, 0.008);
  } },
  { girl: false, skin: 0xd9a077, eye: 0x3a7d44, hair: 0x6b4226, dress: (c, color, s) => { // ranger in a hooded cloak
    coat(c, shade(color, 1.35), 0.44); belt(c, 0.54, 0.262, 0x4a3324); front(c, 0.07, 0.06, 0.567, 0.24, GOLD); cape(c, color, 0.3, 0.42, 0.62); c.ball([0.05, 0.05, 0.03], [0, 0.88, 0.2], GOLD, 0.008);
    c.shell(1.05, s.hair, opening(0.36, 1.1, 1.3, 2, 0.16, 5)); hood(c, color, GOLD);
  } },
  { girl: false, skin: 0xb97f56, eye: 0x7a4a1e, hair: 0x2c1f1a, dress: (c, color, s) => { // traveller with a scarf and a big bag
    coat(c, shade(color, 0.8), 0.32); belt(c, 0.52, 0.272, 0x5b4030); c.turned([[0.2, 0.84], [0.27, 0.87], [0.27, 0.95], [0.19, 0.98]], WHITE, { deep: 0.95 }); c.ball([0.06, 0.15, 0.03], [0.12, 0.76, 0.24], WHITE, 0.01, [0, 0, 0.15]);
    c.shell(1.05, s.hair, opening(0.4, 1.1, 1.3, 2, 0.16, 7)); hood(c, color, shade(color, 1.5)); bag(c, 0x7a5233); c.add(new THREE.CapsuleGeometry(0.07, 0.34, 4, 10).rotateZ(Math.PI / 2).translate(0, 0.95, -0.36), 0xc9a36a);
  } },
  { girl: false, skin: 0xe8b38c, eye: 0x5b3f8f, hair: 0x2a2530, dress: (c, color, s) => { // magician with a top hat
    coat(c, color, 0.4); c.turned([[0.34, 0.27], [0.29, 0.5], [0.24, 0.62]], color, { arc: [1.1, Math.PI * 2 - 2.2] }); front(c, 0.15, 0.28, 0.76, 0.197, WHITE, -0.1); bow(c, 0, 0.88, 0.2, 0.05, 0xb3262c); buttons(c, 0.24, [0.56, 0.49]);
    c.shell(1.07, s.hair, SHORT(0.4, 6));
    brimHat(c, color, GOLD, 0.52, [[0.36, 1.56], [0.36, 1.84], [0.41, 1.97], [0.4, 1.99], [0.01, 1.99]]);
  } },
  // ---- girls
  { girl: true, skin: 0xf0bd98, eye: 0x2f8a7a, hair: 0xc93a3a, dress: (c, color, s) => { // red hair, straw-hat shape, flower
    gown(c, color); belt(c, 0.64, 0.212, WHITE); gownHem(c); bow(c, 0, 0.86, 0.2, 0.065, GOLD);
    c.shell(1.1, s.hair, LONG(0.38, 6), long(0.24, 1.08)); for (const k of [-1, 1]) c.rope([[k * 0.4, 1.2, 0.08], [k * 0.46, 1, 0.1], [k * 0.42, 0.78, 0.13]], 0.09, s.hair);
    brimHat(c, shade(color, 0.85), WHITE, 0.62, [[0.36, 1.6], [0.3, 1.73], [0.16, 1.8], [0.01, 1.81]]); flower(c, 0.27, 1.6, 0.3, 0.08, WHITE);
  } },
  { girl: true, skin: 0xe6ad88, eye: 0x9a3c6a, hair: 0xe98aa6, dress: (c, color, s) => { // pink hair, apron and little cap
    gown(c, color); c.turned([[0.405, 0.35], [0.33, 0.5], [0.222, 0.67], [0.238, 0.84]], WHITE, { arc: [-0.62, 1.24], deep: 0.93, ink: 0 }); belt(c, 0.645, 0.232, WHITE); bow(c, 0, 0.7, -0.25, 0.12, WHITE);
    c.shell(1.1, s.hair, LONG(0.34, 7), long(0.3, 1.12)); c.ball([0.3, 0.13, 0.17], [0, 1.67, 0.02], WHITE, 0.014, [-0.25, 0, 0]); c.ball([0.055, 0.05, 0.02], [0, 1.69, 0.195], color, 0);
  } },
  { girl: true, skin: 0xf2c4a0, eye: 0xb8332e, hair: 0xf0c94a, dress: (c, color, s) => { // fair hair and bunny ears
    gown(c, color, 0.34, 0.38); belt(c, 0.64, 0.212, shade(color, 0.5)); buttons(c, 0.215, [0.8, 0.73]); c.turned([[0.16, 0.88], [0.24, 0.87], [0.22, 0.94], [0.12, 0.96]], WHITE, { deep: 0.95 });
    c.shell(1.12, s.hair, LONG(0.38, 5), long(0.12, 1.1));
    for (const k of [-1, 1]) c.ball([0.085, 0.24, 0.055], [k * 0.19, 1.85, -0.03], WHITE, 0.014, [0, 0, -k * 0.2]).ball([0.045, 0.17, 0.02], [k * 0.19, 1.85, 0.018], 0xf2a7b0, 0, [0, 0, -k * 0.2]);
    c.ball([0.09, 0.09, 0.08], [0, 0.5, -0.3], WHITE);
  } },
  { girl: true, skin: 0xcf9468, eye: 0x3a5fc0, hair: 0x2b2f52, dress: (c, color, s) => { // star mage with a bent hat
    gown(c, WHITE, 0.3, 0.38); belt(c, 0.64, 0.212, GOLD); cape(c, color, 0.27, 0.45, 0.6); bow(c, 0, 0.87, 0.21, 0.06, GOLD);
    c.shell(1.09, s.hair, LONG(0.38, 7), long(0.2, 1.05)); for (const k of [-1, 1]) c.rope([[k * 0.38, 1.2, 0.12], [k * 0.4, 1, 0.17], [k * 0.33, 0.8, 0.2]], 0.075, s.hair);
    brimHat(c, color, GOLD, 0.6, [[0.35, 1.6], [0.25, 1.75], [0.15, 1.92], [0.06, 2.05], [0.01, 2.1]], 0.55); star(c, 0, 1.66, 0.37, 0.075);
  } },
  { girl: true, skin: 0xd59c72, eye: 0x4a2f20, hair: 0x2a1d1a, dress: (c, color) => { // student with a hijab
    gown(c, shade(color, 0.78), 0.2, 0.36); buttons(c, 0.21, [0.62]);
    c.shell(1.1, color, opening(0.56, 0.74, 0.8, 0.8), (v, d) => { if (d.y < -0.4) v.y -= (-0.4 - d.y) * 0.05; }).rim(1.1, opening(0.56, 0.74, 0.8, 0.8), 0.012, shade(color, 0.8));
    c.turned([[0.37, 0.66], [0.36, 0.69], [0.27, 0.86], [0.24, 1.0], [0.3, 1.1]], color, { deep: 0.95, shape: (v) => { if (v.z > 0) v.y -= (1 - Math.min(1, Math.abs(v.x) / 0.3)) * 0.05 * (v.y < 0.8 ? 1 : 0); } }); c.ball([0.028, 0.028, 0.018], [0.13, 0.93, 0.23], GOLD, 0);
    bag(c, 0x8a5b78);
  }, sleeve: (color) => shade(color, 0.78) },
];
function gownHem(c: Clay) { c.turned([[0.415, 0.3], [0.425, 0.305], [0.405, 0.35], [0.395, 0.355]], WHITE, { ink: 0 }); }
function star(c: Clay, x: number, y: number, z: number, r: number) {
  const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, k = i % 2 ? r * 0.45 : r; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * k, Math.cos(a) * k); }
  c.add(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }).rotateX(-0.35).translate(x, y, z), GOLD, 0);
}

export interface Parts { body: THREE.BufferGeometry; leg: THREE.BufferGeometry; arm: THREE.BufferGeometry }
const made = new Map<string, Parts>();
/** Shapes of one character in one colour; made once and shared. */
export function character(look: number, color: number): Parts {
  const key = `${look},${color}`, old = made.get(key);
  if (old) return old;
  const s = STYLES[look] ?? STYLES[0], body = new Clay(), leg = new Clay(), arm = new Clay();
  face(body, s); s.dress(body, color, s);
  const trousers = s.legs ?? (s.girl ? WHITE : 0x2e3340);
  leg.add(new THREE.CapsuleGeometry(0.085, 0.24, 4, 10).translate(0, -0.16, 0), trousers).ball([0.105, 0.085, 0.15], [0, -0.345, 0.035], SHOE);
  arm.add(new THREE.CapsuleGeometry(0.075, 0.2, 4, 10).translate(0, -0.13, 0), s.sleeve?.(color) ?? shade(color, 0.9)).turned([[0.07, -0.29], [0.1, -0.28], [0.095, -0.22], [0.06, -0.21]], s.girl ? WHITE : shade(color, 0.6), { ink: 0.008 }).ball([0.07, 0.075, 0.07], [0, -0.34, 0], s.skin);
  const parts = { body: body.build(), leg: leg.build(), arm: arm.build() };
  made.set(key, parts);
  return parts;
}
