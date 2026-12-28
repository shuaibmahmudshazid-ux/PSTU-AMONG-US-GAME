// Facade styles and entrances of the campus buildings, matched to the photos in /photos (see photos/SOURCES.md).
import { CANOPY, FRONT, LIBRARY, LIBRARY_AT, onLibrary, PATH, PIERS, POTS } from '../../shared/library.ts';
import * as THREE from 'three';
import type { Building, Pt } from '../../shared/map.ts';
import { canvasTexture } from './textures.ts';
import { campusEnvMap, getGatePbrKit } from './pbr.ts';
import { BushBatch } from './trees.ts';

export interface Style {
  /** Paints one bay (about 3.2 m) by one floor (3.2 m) on a 512 x 512 canvas. */
  paint: (g: CanvasRenderingContext2D) => void;
  solid: number; brick?: boolean;            // walls too short for a window
  parapet: number; cornice: number;          // roof edge; cornice = overhang in meters
  band?: { color: number; h: number; d: number };                  // slab edge at every floor
  column?: { color: number; every: number; w: number; d: number; brick?: boolean };
  shade?: number;                            // concrete sunshade above every window
  plinth?: number;
  panel?: { color: number; every: number };  // full-height coloured strip
}

const S = 512;
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
function brickFill(g: CanvasRenderingContext2D, base: number) {
  const c = new THREE.Color(base);
  g.fillStyle = css(c.clone().lerp(new THREE.Color(0xd8c4b0), 0.35).getHex()); g.fillRect(0, 0, S, S);
  for (let row = 0; row < 32; row++) {
    for (let i = -1; i < 12; i++) {
      const k = 0.9 + (((row * 7 + ((i + 12) % 12) * 5) % 8) / 8) * 0.2;
      g.fillStyle = css(c.clone().multiplyScalar(k).getHex());
      g.fillRect((i + (row % 2 ? 0.5 : 0)) * (S / 12) + 1, row * 16 + 1, S / 12 - 2, 14);
    }
  }
}
interface Win { x: number; y: number; w: number; h: number; frame: string; glass: string; panes?: number; grille?: string; surround?: string; sill?: string }
function window_(g: CanvasRenderingContext2D, o: Win) {
  const { x, y, w, h } = o;
  if (o.surround) { g.fillStyle = o.surround; g.fillRect(x - 18, y - 18, w + 36, h + 36); }
  g.fillStyle = o.frame; g.fillRect(x - 6, y - 6, w + 12, h + 12);
  const sky = g.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#0b1116'); sky.addColorStop(0.18, o.glass); sky.addColorStop(1, '#1a2329');
  g.fillStyle = sky; g.fillRect(x, y, w, h);
  g.fillStyle = '#ffffff18'; g.beginPath(); g.moveTo(x + w * 0.15, y + h); g.lineTo(x + w * 0.5, y); g.lineTo(x + w * 0.7, y); g.lineTo(x + w * 0.35, y + h); g.fill();
  g.fillStyle = o.frame;
  for (let i = 1; i < (o.panes ?? 2); i++) g.fillRect(x + (w * i) / (o.panes ?? 2) - 5, y, 10, h);
  g.fillRect(x, y + h * 0.28, w, 7);
  if (o.grille) {
    g.fillStyle = o.grille;
    for (let i = 14; i < w; i += 18) g.fillRect(x + i, y, 4, h);
    for (let j = 24; j < h; j += 44) g.fillRect(x, y + j, w, 4);
  }
  g.fillStyle = '#00000050'; g.fillRect(x, y, w, 16); g.fillRect(x, y, 10, h); // recess shadow
  if (o.sill) { g.fillStyle = o.sill; g.fillRect(x - 24, y + h + 6, w + 48, 16); }
}
const plaster = (color: string, win: Win, extra?: (g: CanvasRenderingContext2D) => void) => (g: CanvasRenderingContext2D) => {
  g.fillStyle = color; g.fillRect(0, 0, S, S);
  g.fillStyle = '#6b655810'; // faint rain streaks
  for (let i = 0; i < 9; i++) g.fillRect((i * 173) % S, 0, 14 + (i % 3) * 12, S);
  extra?.(g); window_(g, win);
};
const bricks = (color: number, win: Win, extra?: (g: CanvasRenderingContext2D) => void) => (g: CanvasRenderingContext2D) => {
  brickFill(g, color); extra?.(g); window_(g, win);
};

const WHITE = 0xe9e8e2, CONCRETE = 0xc9c5ba;
export const STYLES = {
  adminBrick: {
    paint: bricks(0xb04c2c, { x: 96, y: 130, w: 320, h: 230, frame: '#33241d', glass: '#33424a', panes: 3 }, (g) => {
      g.fillStyle = '#6d2c19'; g.fillRect(0, 96, S, 8); g.fillRect(0, 392, S, 8);
    }),
    solid: 0xb04c2c, brick: true, parapet: 0xb5512f, cornice: 0.7, plinth: 0x2a2624,
    column: { color: 0x5b4d48, every: 2, w: 0.9, d: 0.22, brick: true },
  },
  adminWhite: {
    paint: plaster('#e6e8ea', { x: 96, y: 140, w: 320, h: 230, frame: '#4a4d50', glass: '#33424a', panes: 3 }),
    solid: 0xe6e8ea, parapet: 0xdcdedf, cornice: 0.7, plinth: 0x2a2624, shade: 0xf0f1f1,
    column: { color: 0xeef0f1, every: 1, w: 0.4, d: 0.3 },
  },
  tan: {
    paint: bricks(0xd39a5c, { x: 136, y: 120, w: 240, h: 270, frame: '#2e2019', glass: '#35424a', panes: 2, sill: '#b9793f' }),
    solid: 0xd39a5c, brick: true, parapet: 0xdedbd0, cornice: 0.8, plinth: 0x26242a,
  },
  facultyWhite: {
    paint: plaster('#e3e1d8', { x: 70, y: 130, w: 372, h: 230, frame: '#6a625a', glass: '#3f4d52', panes: 4, sill: '#cfcabd' }),
    solid: 0xe3e1d8, parapet: 0xdedbd0, cornice: 0.6, plinth: 0x26242a, shade: 0xd8d5ca,
    column: { color: 0xeceae2, every: 1, w: 0.3, d: 0.2 }, band: { color: 0xeceae2, h: 0.3, d: 0.16 },
  },
  agriculture: {
    paint: plaster('#eeeadd', { x: 44, y: 120, w: 424, h: 230, frame: '#8d8161', glass: '#5a584a', panes: 4, grille: '#a99c78', sill: '#f7f4ea' }),
    solid: 0xa4553d, brick: true, parapet: 0xf3f0e6, cornice: 0.5, plinth: 0x3a3a38,
    column: { color: 0xf3f0e6, every: 1, w: 0.28, d: 0.24 }, band: { color: 0xf3f0e6, h: 0.3, d: 0.2 },
  },
  sherEBangla: {
    paint: bricks(0xa65a44, { x: 110, y: 110, w: 292, h: 220, frame: '#e8e6df', glass: '#3a464c', panes: 3, grille: '#cfcac0' }, (g) => {
      g.fillStyle = '#a9d0dd'; g.fillRect(70, 336, 372, 34); g.fillRect(70, 66, 372, 26);
    }),
    solid: 0xa65a44, brick: true, parapet: 0x9fcfe0, cornice: 0.5, plinth: 0x4a4744,
    column: { color: 0xc3dbe2, every: 1, w: 0.35, d: 0.45 },
  },
  keramat: {
    paint: bricks(0x8f7565, { x: 120, y: 130, w: 272, h: 220, frame: '#cfd2d0', glass: '#3c484c', panes: 3, surround: '#a08a7a', sill: '#a89383' }),
    solid: 0x8f7565, brick: true, parapet: 0x7f695c, cornice: 0.45, plinth: 0x5a5350,
    shade: 0x9a8576,
  },
  bijoyFront: {
    paint: plaster('#ece3d0', { x: 14, y: 90, w: 484, h: 230, frame: '#8a8f92', glass: '#46545a', panes: 5, grille: '#77848a' }),
    solid: 0xb8371f, parapet: 0xece6d8, cornice: 0.7, plinth: 0x8a3a28,
    column: { color: 0xb23a22, every: 1, w: 0.22, d: 0.3 }, band: { color: 0xb23a22, h: 0.12, d: 0.12 },
    panel: { color: 0x12724a, every: 3 },
  },
  bijoyRear: {
    paint: bricks(0xb57a68, { x: 70, y: 110, w: 372, h: 220, frame: '#d9dad6', glass: '#46545a', panes: 4, grille: '#a8adb0' }),
    solid: 0xe6ddd2, parapet: 0xe6ddd2, cornice: 0.5, plinth: 0x7a6a62,
    column: { color: 0xe9e2d8, every: 1, w: 0.3, d: 0.25 }, band: { color: 0xe9e2d8, h: 0.4, d: 0.2 },
  },
  library: {
    paint: (g) => brickFill(g, 0xd29c74),
    solid: 0xd29c74, brick: true, parapet: 0xd29c74, cornice: 0, plinth: 0x232326,
  },
  tsc: {
    paint: plaster('#e9ebec', { x: 90, y: 120, w: 332, h: 210, frame: '#8f969a', glass: '#506068', panes: 3, grille: '#9aa3a7' }, (g) => {
      g.strokeStyle = '#d3d6d7'; g.lineWidth = 3;
      for (let y = 0; y <= S; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
    }),
    solid: 0xe9ebec, parapet: 0xe3e6e7, cornice: 0.5, plinth: 0x6b2620, shade: 0xe3e6e7,
  },
  // Buildings without a clear photo use the common campus look: plaster with brick panels.
  campusMix: {
    paint: bricks(0xa9705c, { x: 130, y: 120, w: 252, h: 230, frame: '#e4e2da', glass: '#42525a', panes: 3, surround: '#dedacf', sill: '#dedacf' }),
    solid: 0xdedacf, parapet: 0xdedacf, cornice: 0.5, plinth: 0x5a5552,
    column: { color: 0xe4e0d5, every: 2, w: 0.35, d: 0.18 }, band: { color: 0xe4e0d5, h: 0.32, d: 0.14 },
  },
  mosque: {
    paint: (g) => { // red brick with a white pointed-arch window
      brickFill(g, 0xa03c2a);
      const arch = (inset: number) => {
        const l = 130 + inset, r = 382 - inset, top = 60 + inset * 1.3, spring = 210;
        g.beginPath(); g.moveTo(l, 440 - inset); g.lineTo(l, spring); g.quadraticCurveTo(l + 14, 110 + inset, 256, top);
        g.quadraticCurveTo(r - 14, 110 + inset, r, spring); g.lineTo(r, 440 - inset); g.closePath(); g.fill();
      };
      g.fillStyle = '#f1efe9'; arch(0);
      g.fillStyle = '#3c4a50'; arch(30);
      g.fillStyle = '#f1efe9'; g.fillRect(251, 90, 10, 330); g.fillRect(160, 214, 192, 12);
      g.fillStyle = '#6d2618'; // brick lattice beside the window
      for (let y = 40; y < 470; y += 22) for (const x of [70, 92, 408, 430]) g.fillRect(x, y, 12, 12);
    },
    solid: 0xa03c2a, brick: true, parapet: 0x8fbddb, cornice: 0.8, plinth: 0xe9e6de,
    band: { color: 0xf1efe9, h: 0.3, d: 0.12 },
  },
  health: {
    paint: bricks(0xbd5a34, { x: 116, y: 130, w: 280, h: 240, frame: '#2b1c14', glass: '#8a6428', panes: 3 }),
    solid: 0xbd5a34, brick: true, parapet: 0xb35531, cornice: 0.35, plinth: 0x24222a,
  },
  utility: {
    paint: bricks(0x96503e, { x: 150, y: 130, w: 212, h: 190, frame: '#8c8f8c', glass: '#4a4f50', panes: 3, grille: '#a8aaa4', surround: '#dcd8cc' }),
    solid: 0x96503e, brick: true, parapet: 0xd5d2c6, cornice: 0.6,
  },
  construction: {
    paint: (g) => { // bare concrete frame, open between the columns
      g.fillStyle = '#b9b3a7'; g.fillRect(0, 0, S, S);
      g.fillStyle = '#57534c'; g.fillRect(44, 70, S - 88, S - 70);
      g.fillStyle = '#6d685f'; g.fillRect(44, 380, S - 88, S - 380);
    },
    solid: 0xb9b3a7, parapet: 0xada799, cornice: 0,
  },
  house: {
    paint: plaster('#f4f2ea', { x: 140, y: 130, w: 232, h: 220, frame: '#7a6a58', glass: '#4a5a62', panes: 2, grille: '#8d8478', sill: '#d8d4c8' }),
    solid: WHITE, parapet: 0xd9d5c9, cornice: 0.35, plinth: 0x77706a, shade: CONCRETE,
  },
} satisfies Record<string, Style>;
export type StyleName = keyof typeof STYLES;

const ADMIN = 'r13756881', AGRI = 'r14787003', FISH = 'w1111267931', CSE = 'w1064494827';
const SHER = ['w1027321161', 'w1027321162'], KERAMAT = 'w1027457675', BIJOY = 'r13756983', TSC = 'w1064495989', MOSQUE = 'w367203036', HEALTH = 'w367202906';

/** Which facade an outer wall gets. a and b are its ends in map meters. */
export function styleOf(b: Building, a: Pt, e: Pt, courtyard: boolean): StyleName {
  const x = (a[0] + e[0]) / 2, z = (a[1] + e[1]) / 2, len = Math.hypot(e[0] - a[0], e[1] - a[1]);
  if (b.id === ADMIN) return courtyard ? 'adminWhite' : 'adminBrick'; // brick on every outer side since the repaint
  if (b.id === MOSQUE) return 'mosque';
  if (b.id === HEALTH) return 'health';
  if (b.id === 'e6') return 'utility';
  if (b.id === FISH) return x < -184 ? 'tan' : 'facultyWhite';
  if (b.id === CSE) return x < -179 ? 'tan' : 'facultyWhite';
  if (b.id === BIJOY) return !courtyard && z > -45 && len > 20 ? 'bijoyFront' : 'bijoyRear';
  if (b.id === AGRI) return 'agriculture';
  if (b.id === LIBRARY) return 'library';
  if (b.id === KERAMAT) return 'keramat';
  if (b.id === TSC) return 'tsc';
  if (SHER.includes(b.id)) return 'sherEBangla';
  if (b.kind === 'construction') return 'construction';
  if (b.kind !== 'other' || /dormitory|teachers/i.test(b.name)) return 'campusMix';
  return 'house';
}

/** Outline to draw. Differs from the map (and collision) only where the photo shows a porch or folded front. */
export function drawnOutline(b: Building): Pt[] {
  if (b.id === ADMIN) return b.outer.filter((_, i) => i !== 20 && i !== 21); // the porch is a separate canopy
  if (b.id === LIBRARY) { // west side, from south to north
    return [...b.outer, ...[...FRONT].reverse().map(onLibrary)];
  }
  return b.outer;
}

const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

/** Entrances, signs and roof shapes. y is up; every front has its own frame: u = along the wall, v = outwards. */
export function createDetails(roofOf: (id: string) => number): THREE.Group {
  const group = new THREE.Group();
  const pos: number[] = [], color: number[] = [];
  const paint = (g: THREE.BufferGeometry, hex: number, m = new THREE.Matrix4()) => {
    const flat = (g.index ? g.toNonIndexed() : g).applyMatrix4(m), p = flat.attributes.position, c = new THREE.Color(hex);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); color.push(c.r, c.g, c.b); }
  };
  type R = [number, number];
  const box = (u: R, y: R, v: R) => new THREE.BoxGeometry(u[1] - u[0], y[1] - y[0], v[1] - v[0])
    .translate((u[0] + u[1]) / 2, (y[0] + y[1]) / 2, (v[0] + v[1]) / 2);

  /** Frame at map point `at`, looking along `out` (map direction). */
  const front = (at: Pt, out: Pt) => {
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(out[0], out[1])).setPosition(at[0], 0, at[1]);
    const solid = (u: R, y: R, v: R, hex: number) => paint(box(u, y, v), hex, m);
    const sign = (text: string, w: number, h: number, u: number, y: number, v: number, fg: string, bg?: string, edge?: string, font = BANGLA) => {
      const pw = 1024, ph = Math.round((1024 * h) / w);
      const map = canvasTexture(pw, ph, (g) => {
        if (bg) { g.fillStyle = bg; g.fillRect(0, 0, pw, ph); }
        if (edge) { g.strokeStyle = edge; g.lineWidth = ph * 0.12; g.strokeRect(0, 0, pw, ph); }
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg;
        let size = ph * 0.62; g.font = `700 ${size}px ${font}`;
        size = Math.min(size, (size * pw * 0.9) / g.measureText(text).width); g.font = `700 ${size}px ${font}`;
        g.fillText(text, pw / 2, ph * 0.53);
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(u, y, v), new THREE.MeshLambertMaterial({ map, transparent: !bg, alphaTest: bg ? 0 : 0.2 }));
      mesh.applyMatrix4(m); group.add(mesh);
    };
    /** Upright block over an outline of [u, v] points. */
    const prism = (pts: Pt[], y: R, hex: number) => paint(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v))), { depth: y[1] - y[0], bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y[1], 0), hex, m);
    /** Dark doorway with glazed doors, flat on the wall. */
    const door = (w: number, h: number, v = 0.06) => {
      solid([-w / 2 - 0.15, w / 2 + 0.15], [0, h + 0.15], [0, v], 0xd8d2c4);
      solid([-w / 2, w / 2], [0.1, h], [v, v + 0.03], 0x1d2428);
      for (let i = 0; i <= 4; i++) solid([-w / 2 + (w * i) / 4 - 0.03, -w / 2 + (w * i) / 4 + 0.03], [0.1, h], [v + 0.03, v + 0.06], 0x9aa0a2);
      solid([-w / 2, w / 2], [h * 0.75, h * 0.75 + 0.06], [v + 0.03, v + 0.06], 0x9aa0a2);
    };
    const canopy = (w: number, y: number, h: number, depth: number, hex: number, posts: number) => {
      solid([-w / 2, w / 2], [y, y + h], [0, depth], hex);
      for (const u of [-w / 2 + 0.3, w / 2 - 0.3]) solid([u - 0.2, u + 0.2], [0, y], [depth - 0.5, depth - 0.1], posts);
    };
    return { solid, prism, sign, door, canopy };
  };
  const hipRoof = (x: number, z: number, y: number, w: number, walls: number, roof: number) => {
    const m = new THREE.Matrix4().setPosition(x, y, z);
    paint(box([-w / 2 + 0.6, w / 2 - 0.6], [0, 2.2], [-w / 2 + 0.6, w / 2 - 0.6]), walls, m);
    const cone = new THREE.ConeGeometry(w * 0.72, 1.7, 4).rotateY(Math.PI / 4).translate(0, 3.05, 0);
    paint(cone, roof, m);
  };
  const tank = (x: number, z: number, y: number, w: number, d: number, hex: number, h = 2.4) =>
    paint(box([-w / 2, w / 2], [0, h], [-d / 2, d / 2]), hex, new THREE.Matrix4().setPosition(x, y, z));

  // Administrative Building golden porch & courtyard are now rendered by bespoke PBR admin-building.ts.
  { // Central Library: canopy, gate and window in the folded front (the brick walls come with the building)
    const f = front(LIBRARY_AT, [-1, 0]), tan = 0xd29c74, dark = 0x1b1d1f;
    f.prism(PATH, [0, 0.05], 0xc3bcac);
    f.prism(CANOPY, [3.3, 4.9], tan); f.prism(CANOPY, [3.24, 3.31], 0xcfcabd);
    for (const [u, v] of PIERS) f.solid([u - 0.35, u + 0.35], [0, 3.3], [v - 0.35, v + 0.35], tan);
    for (let i = 0; i < 3; i++) f.solid([-2.9, 2.9], [0, 0.45 - i * 0.15], [2.4, 3.9 + i * 0.3], 0xa9825f);
    // Folding steel gate with the wooden door behind it.
    f.solid([-2.9, 2.9], [0.45, 3.24], [2.4, 3.3], dark);
    f.solid([-0.3, 1.1], [0.45, 2.6], [3.3, 3.34], 0x6b4a2c);
    for (const u of [-0.12, 0.5]) f.solid([u, u + 0.42], [1.2, 2.4], [3.34, 3.36], 0x9fb0a8);
    for (let u = -2.85; u <= 2.86; u += 0.19) if (u < -0.35 || u > 1.15) f.solid([u - 0.02, u + 0.02], [0.45, 3.2], [3.36, 3.4], 0x4a4d50);
    for (const y of [1.3, 2.3]) for (const [a, b] of [[-2.9, -0.35], [1.15, 2.9]]) f.solid([a, b], [y, y + 0.05], [3.36, 3.41], 0x4a4d50);
    f.sign('CENTRAL LIBRARY', 2.6, 0.42, 0.4, 2.98, 3.43, '#dfe9e2', '#1f5a48', undefined, 'Georgia, serif');
    // Window above the canopy.
    f.solid([-1.55, 1.55], [5.45, 7], [2.4, 2.54], 0x5a3f2e); f.solid([-1.45, 1.45], [5.55, 6.9], [2.54, 2.57], 0x23292c);
    for (const u of [-0.75, 0.05]) f.solid([u, u + 0.06], [5.55, 6.9], [2.57, 2.6], 0x0f1112);
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) f.solid([s * (0.9 + k * 0.1) - 0.01, s * (0.9 + k * 0.1) + 0.01], [5.55, 6.9], [2.57, 2.6], 0x8b8f8d);
    // Raised metal letters on the long slanted side of the canopy.
    const a = onLibrary(CANOPY[1]), b = onLibrary(CANOPY[2]), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const face = front([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]);
    face.sign('CENTRAL LIBRARY', len * 0.98, 1.15, 0, 4.12, 0.03, '#24382f', undefined, undefined, 'Arial, sans-serif');
    // Painted flower pots at the path with lush leafy shrubs.
    const libBushes = new BushBatch();
    for (const [x, z] of POTS) {
      const drum = (r0: number, r1: number, y0: number, y1: number, hex: number) => paint(new THREE.CylinderGeometry(r1, r0, y1 - y0, 14).translate(x, (y0 + y1) / 2, z), hex);
      drum(0.2, 0.32, 0, 0.3, 0xb5352c); drum(0.32, 0.42, 0.3, 0.45, 0xe0b53a); drum(0.42, 0.47, 0.45, 0.58, 0x2f7d46); drum(0.47, 0.5, 0.58, 0.68, 0xb5352c);
      libBushes.bush(x, 1.02, z, 0.52, 0x3d7c30, 6);
    }
    const libBushMesh = libBushes.mesh();
    if (libBushMesh) group.add(libBushMesh);
    tank(-163.5, -84, roofOf(LIBRARY), 4, 4.5, CONCRETE, 2.6); // stair house
  }
  { // Fisheries / NFS: curved cream canopy with "FACULTY OF FISHERIES AND NFS" + chrome Hilsa statue + soffit lights (Video 1!)
    const y = roofOf(FISH), f = front([-188.4, -10.9], [-1, 0]);
    const kit = getGatePbrKit();
    f.door(2.6, 2.7, 0.5);
    // Curved cream canopy + dark collapsible gate & glowing interior sign
    paint(new THREE.CylinderGeometry(3.15, 3.15, 0.62, 36).translate(-188.4, 3.32, -10.9), 0xe6e0d2);
    // Curved front signboard reading "FACULTY OF FISHERIES AND NFS" wrapped around the west arc of the canopy
    const fishArcTex = canvasTexture(1024, 140, (g) => {
      g.fillStyle = '#e8e2d4'; g.fillRect(0, 0, 1024, 140);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '800 54px Arial, sans-serif';
      g.fillStyle = '#2a221c'; g.fillText('FACULTY OF FISHERIES AND NFS', 515, 74);
      g.fillStyle = '#d4dbe0'; g.fillText('FACULTY OF FISHERIES AND NFS', 512, 71);
    });
    const arcMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(3.18, 3.18, 0.56, 32, 1, true, -Math.PI * 0.92, Math.PI * 0.84).translate(-188.4, 3.32, -10.9),
      new THREE.MeshStandardMaterial({ map: fishArcTex, roughness: 0.35, metalness: 0.25, envMap: campusEnvMap() }),
    );
    group.add(arcMesh);
    // Glowing LED soffit lights under the curved canopy + white light bar behind the Hilsa statue
    for (const dz of [-1.2, 0, 1.2]) {
      group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 10).translate(-190.6, 2.99, -10.9 + dz), kit.warmLight));
    }
    group.add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 2.4).translate(-188.9, 5.15, -10.9), kit.warmLight));
    // Gleaming chrome-metallic sculpted Hilsa (ইলিশ) fish statue on pedestal atop the canopy!
    const hilsa = new THREE.Group();
    hilsa.position.set(-190.9, 4.35, -10.9);
    const chrome = kit.steel;
    hilsa.add(
      new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12).scale(0.16, 0.36, 1.28), chrome), // streamlined body
      new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.72, 4).scale(0.22, 1, 1).rotateX(Math.PI / 2).translate(0, 0, -1.38), chrome), // forked tail
      new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.42, 4).scale(0.25, 1, 1.3).rotateX(-0.35).translate(0, 0.36, -0.1), chrome), // dorsal fin
      new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.65, 8).translate(0, -0.45, 0), kit.darkMetal), // mounting stand
    );
    group.add(hilsa);
    hipRoof(-183.5, -10.5, y, 6.5, 0xe3e1d8, 0xb8513c);
  }
  { // CSE & BA: illuminated white "IT" entrance canopy + glowing warm foyer + tiled pillars (Video 3, 00:10-00:14!)
    const y = roofOf(CSE), f = front([-179.8, -63.6], [-1, 0]);
    const kit = getGatePbrKit();
    f.door(3.4, 2.8);
    // White tiled entrance canopy & columns
    f.canopy(7.2, 3.0, 0.85, 2.8, 0xf2f4f6, 0xe8eaec);
    const itSignTex = canvasTexture(1024, 150, (g) => {
      g.fillStyle = '#f6f8fa'; g.fillRect(0, 0, 1024, 150);
      // Blue geometric cube icon + bold blue "IT" (exact match to Video 3!)
      g.fillStyle = '#1d4d8f';
      g.fillRect(36, 30, 76, 86);
      g.fillStyle = '#ffffff'; g.fillRect(54, 48, 40, 50);
      g.fillStyle = '#1d4d8f';
      g.font = '900 84px Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
      g.fillText('IT', 132, 78);
      g.fillStyle = '#2c3a4a'; g.font = '700 44px Arial, sans-serif';
      g.fillText('FACULTY OF CSE · PSTU', 260, 78);
    });
    const itSign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.0, 0.82).rotateY(-Math.PI / 2).translate(-182.63, 3.43, -63.6),
      new THREE.MeshStandardMaterial({ map: itSignTex, emissive: 0xdceeff, emissiveIntensity: 0.45, roughness: 0.25 }),
    );
    group.add(itSign);
    // Warm glowing foyer soffit lights under the IT canopy
    for (const dz of [-1.6, 0, 1.6]) {
      group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 10).translate(-181.2, 2.98, -63.6 + dz), kit.warmLight));
    }
    hipRoof(-181, -39.5, y, 6, 0xe3e1d8, 0xb8513c);
  }
  { // Agriculture Faculty: the main entrance faces the bridge
    const f = front([-100.56, 31.42], [-0.07, 1]);
    f.door(4, 2.7); f.canopy(7, 2.95, 0.35, 3, 0x1c8f6a, 0xf3f0e6);
    f.solid([-3.5, 3.5], [3.3, 4.3], [2.8, 3], 0x1c6b48);
    f.sign('একাডেমিক ভবন', 6.8, 0.95, 0, 3.8, 3.03, '#ffffff', '#1c6b48');
    const y = roofOf(AGRI);
    tank(-147, 24, y, 5, 4.5, 0x8a4a38); tank(-60, 31, y, 5, 4, 0x8a4a38);
  }
  { // Shaheed Ziaur Rahman Hall (Zia Hall in the map data, formerly Sher e Bangla Hall): name board on the roof edge
    const y = roofOf(SHER[0]), f = front([-277.2, -128.9], [-0.11, 1]);
    f.solid([-1.6, 1.6], [3.6, y - 0.4], [-0.5, 0.45], 0xa65a44);
    f.solid([-6.5, 6.5], [y - 0.5, y + 1.1], [0.2, 0.55], 0xf0ede4);
    f.sign('শহীদ জিয়াউর রহমান হল', 12.6, 1.4, 0, y + 0.3, 0.58, '#1c5c46', '#f0ede4');
    f.solid([-4, 4], [2.9, 3.3], [0, 3], 0x9fcfe0); f.door(3.6, 2.6, 0.5);
    for (const u of [-3.6, 3.6]) f.solid([u - 0.2, u + 0.2], [0, 2.9], [2.4, 2.8], 0xc3dbe2);
    tank(-281.5, -136, y, 4, 3, 0x8a5a48); tank(-271.5, -135, y, 4, 3, 0x8a5a48);
  }
  { // M Keramat Ali Hall
    const y = roofOf(KERAMAT), f = front([510.9, -70.2], [0, 1]);
    f.door(4, 2.7); f.canopy(8, 3, 0.6, 3, 0x7f695c, 0x8f7565);
    f.solid([-2.6, 2.6], [3.6, 4.6], [2.8, 2.95], 0x24398f);
    f.sign('এম. কেরামত আলী হল', 5.1, 0.95, 0, 4.1, 2.97, '#ffffff', '#24398f');
    tank(500, -70.5, y, 4.6, 4.6, 0x8f7565, 2.6); tank(545, -72, y, 5, 4, 0x7f695c);
  }
  { // Bijoy-24 Hall: red portal between the two green-striped wings
    const y = roofOf(BIJOY), f = front([286, -43.5], [0, 1]);
    f.door(3.4, 2.7);
    f.solid([-4.6, 4.6], [3.1, 4.7], [0, 3.6], 0xb8371f);
    for (const u of [-4.2, 4.2]) f.solid([u - 0.4, u + 0.4], [0, 3.1], [2.8, 3.6], 0xb8371f);
    f.sign('বিজয়-২৪ হল', 7.6, 1.2, 0, 3.9, 3.63, '#ffffff', '#8f2a18');
    hipRoof(277, -44, y, 6, 0xece6d8, 0xc7606a); hipRoof(296, -45, y, 6, 0xece6d8, 0xc7606a);
    tank(246, -44, y, 6, 4, 0x6d6a5c); tank(318, -46, y, 6, 4, 0x6d6a5c);
  }
  { // TSC: wide sign over the entrance and a blue metal roof
    const f = front([-197, -81.9], [0.99, 0.12]);
    f.solid([-3.6, 3.6], [0, 3.4], [-0.2, 0.55], 0x8a4a36); f.door(5, 2.9, 0.62);
    f.solid([-4.6, 4.6], [3.4, 4.6], [0, 2.8], 0xe3e6e7);
    f.sign('ছাত্র-শিক্ষক কেন্দ্র', 9.2, 1.2, 0, 4, 2.83, '#27336f', '#f2f2ee', '#8a4a36');
    const y = roofOf(TSC) + 0.05, [nw, ne, se, sw]: Pt[] = [[-222.3, -94], [-195.3, -90.6], [-198.2, -67.5], [-225.6, -70.9]];
    const mid = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], w = mid(nw, sw), e = mid(ne, se);
    const v = (p: Pt, h: number) => [p[0], y + h, p[1]];
    const tri = (hex: number, ...t: number[][]) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(t.flat(), 3)); paint(g, hex);
    };
    const quad = (hex: number, a: number[], b: number[], c: number[], d: number[]) => tri(hex, a, b, c, a, c, d);
    quad(0x3d86c6, v(nw, 0), v(w, 2.4), v(e, 2.4), v(ne, 0));
    quad(0x3d86c6, v(sw, 0), v(se, 0), v(e, 2.4), v(w, 2.4));
    tri(0xe3e6e7, v(nw, 0), v(sw, 0), v(w, 2.4)); tri(0xe3e6e7, v(ne, 0), v(e, 2.4), v(se, 0));
    const a = Math.atan2(-(e[1] - w[1]), e[0] - w[0]), len = Math.hypot(e[0] - w[0], e[1] - w[1]), c = mid(w, e);
    paint(new THREE.BoxGeometry(len, 0.12, 0.7), 0xc8423a, new THREE.Matrix4().makeRotationY(a).setPosition(c[0], y + 2.42, c[1]));

    // TSC South-East Corner Mural ("চির উন্নত মম শির"), PVC downpipe, purple-green shrub bed, east veranda & "T S C" canopy (Photo 2 & 3!)
    const seCorner: Pt = [-200.97, -48.83];
    const sWall = front([-204.2, -49.19], [-0.111, 0.994]); // south wall facing Health Care Centre
    // White plaster cover over the ground-floor window bay so the black mural sits cleanly on solid white plaster (like Photo 3!)
    sWall.solid([-3.25, 3.25], [0.46, 3.85], [0, 0.05], 0xeaecee);
    sWall.solid([-3.25, 3.25], [0, 0.46], [0, 0.07], 0x26292e); // dark charcoal base plinth
    // Black-and-white hand-painted Bangla revolutionary mural ("চির উন্নত মম শির")
    const muralTex = canvasTexture(1024, 520, (g) => {
      g.fillStyle = '#141518'; g.fillRect(0, 0, 1024, 520);
      // Subtle weathered wall texture & chalky scuffs
      g.fillStyle = '#ffffff0a';
      for (let i = 0; i < 420; i++) g.fillRect((i * 197) % 1024, (i * 97) % 520, 4, 3);
      g.fillStyle = '#d4d6d833';
      g.fillRect(884, 415, 28, 36); g.fillRect(840, 468, 36, 26);

      // Central stylized grey outstretched-arms silhouette & white flame halo
      g.fillStyle = '#7e8286';
      g.beginPath();
      g.moveTo(492, 118); g.quadraticCurveTo(455, 195, 310, 165); g.lineTo(314, 184);
      g.quadraticCurveTo(440, 224, 466, 278); g.lineTo(548, 278);
      g.quadraticCurveTo(574, 224, 700, 184); g.lineTo(696, 165);
      g.quadraticCurveTo(555, 195, 522, 118); g.closePath(); g.fill();
      // White stylized flame outline above center
      g.strokeStyle = '#f4f4f2'; g.lineWidth = 10; g.lineCap = 'round';
      g.beginPath();
      g.moveTo(456, 212); g.quadraticCurveTo(432, 118, 492, 34);
      g.quadraticCurveTo(476, 98, 512, 128); g.quadraticCurveTo(548, 98, 532, 34);
      g.quadraticCurveTo(592, 118, 568, 212); g.stroke();

      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f5f6f7';
      // Top flanking lines
      g.font = `700 34px ${BANGLA}`;
      g.fillText('জান দেবো', 385, 68);
      g.fillText('জুলাই দেবো না', 642, 66);
      // Center heroic calligraphy ("বল বীর / চির উন্নত / মম শির")
      g.font = `700 32px ${BANGLA}`;
      g.fillText('বল', 510, 128); g.fillText('বীর', 510, 162);
      g.font = `900 84px ${BANGLA}`;
      g.fillText('চির উন্নত', 512, 244);
      g.fillText('মম শির', 512, 336);
      // Bottom bold headline
      g.font = `700 44px ${BANGLA}`;
      g.fillText('চির বিপ্লবী শহীদ ওসমান হাদিদের', 512, 412);
      g.font = `700 40px ${BANGLA}`;
      g.fillText('চির উন্নত শিরই', 625, 454);
      g.fillText('নতুন বাংলাদেশের শক্তি', 506, 492);

      // Left graffiti & poetry column
      g.textAlign = 'left';
      g.font = `600 22px Arial, sans-serif`;
      g.fillText('#JusticeForHadi', 64, 62);
      g.fillText('#WeAreHadi', 64, 88);
      g.fillText('#Saluting_Our_Cultural_Hero', 64, 114);
      g.font = `700 36px ${BANGLA}`;
      g.fillText('দিল্লি না ঢাকা', 48, 156);
      g.fillText('ঢাকা ঢাকা', 136, 192);
      g.font = `500 18px ${BANGLA}`;
      g.fillText('যিনি বিপ্লবী, যিনি সংগ্রামী, তাঁর মৃত্যুটা হবে', 34, 232);
      g.fillText('একটা সংগ্রামের মধ্য দিয়ে—একটা গ্লোরির মৃত্যু।', 34, 256);
      g.fillText('“অনন্ত মহাকালে মোর যাত্রা, অসীম মহাকাশের অন্তে”', 32, 304);
      g.font = `600 22px ${BANGLA}`;
      g.fillText('দাসত্ব যে জমিনের নিশ্চল নিয়তি', 58, 350);
      g.fillText('লড়াই সেখানে সর্বোত্তম ইবাদত', 82, 378);

      // Right graffiti & poetry column
      g.textAlign = 'right';
      g.font = `600 16px Arial, sans-serif`;
      g.fillText('#FREE PALESTINE', 958, 32);
      g.font = `700 30px ${BANGLA}`;
      g.fillText('তুমি কে আমি কে', 974, 68);
      g.fillText('হাদি  হাদি', 956, 102);
      g.font = `600 26px ${BANGLA}`;
      g.fillText('গোলামী না আজাদী', 820, 108);
      g.fillText('আজাদী আজাদী', 842, 134);
      g.font = `500 18px ${BANGLA}`;
      g.fillText('যারা আল্লাহর পথে নিহত হয়, তাদেরকে মৃত বলো না', 964, 178);
      g.fillText('বরং তারা জীবিত; কিন্তু তোমরা অনুভব করতে পার না', 974, 204);
      g.font = `700 28px ${BANGLA}`;
      g.fillText('আপস না সংগ্রাম', 962, 326);
      g.fillText('সংগ্রাম সংগ্রাম', 968, 360);
      g.font = `600 22px ${BANGLA}`;
      g.fillText('পবিপ্রবি', 944, 466);
    });
    const muralMat = new THREE.MeshStandardMaterial({
      map: muralTex, roughness: 0.78, metalness: 0.04, envMap: campusEnvMap(), envMapIntensity: 0.25,
    });
    const muralMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.65, 2.86).translate(0, 2.22, 0.075), muralMat);
    muralMesh.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(-0.111, 0.994)).setPosition(-204.2, 0, -49.19));
    group.add(muralMesh);

    // White PVC rainwater downpipe at the exact southeast corner (Photo 3!)
    const kit = getGatePbrKit();
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, roofOf(TSC), 10).translate(seCorner[0] + 0.08, roofOf(TSC) / 2, seCorner[1] + 0.08), kit.plasterWhite);
    group.add(pipe);

    // Lush dark-purple/green ornamental shrub bed + bright yellow-green agave crown right in front of the mural (Photo 3!)
    const tscBushes = new BushBatch();
    const bedX = -204.1, bedZ = -46.8;
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const r = 0.65 + (i % 3) * 0.48;
      const bx = bedX + Math.cos(ang) * r * 1.45, bz = bedZ + Math.sin(ang) * r * 0.85;
      tscBushes.bush(bx, 0.36, bz, 0.42, i % 2 === 0 ? 0x3b2a34 : 0x2b4a2c, 4);
    }
    // Bright yellow-green spiky center agave/yucca crown
    tscBushes.bush(bedX, 0.68, bedZ, 0.46, 0xb8cc44, 6);
    const tscBushMesh = tscBushes.mesh();
    if (tscBushMesh) group.add(tscBushMesh);

    // East wall veranda step, red crate, blue water packs, & clean projecting "T S C" canopy sign (Photo 3!)
    const eWall = front([-199.6, -60.0], [0.993, 0.122]);
    // Raised tiled veranda along east side from southeast corner northwards
    eWall.solid([-11.2, 3.0], [0, 0.28], [0, 1.35], 0x9c6b58);
    // Red plastic crate & stacked mineral water bottle packs near corner
    eWall.solid([-10.8, -10.1], [0.28, 0.56], [0.2, 0.72], 0xc82a26);
    eWall.solid([-9.9, -9.1], [0.28, 0.82], [0.15, 0.75], 0x6eaad4);
    // Clean projecting "T S C" entrance canopy (white fascia + terracotta border + bold black "T S C")
    eWall.solid([-3.4, 3.4], [3.05, 3.92], [0, 3.4], 0xf2f2ee);
    eWall.solid([-3.45, 3.45], [2.98, 3.08], [0, 3.45], 0x8a422c);
    eWall.solid([-3.45, 3.45], [3.90, 4.00], [0, 3.45], 0x8a422c);
    for (const u of [-3.1, 3.1]) eWall.solid([u - 0.14, u + 0.14], [0, 3.05], [2.8, 3.1], 0xe4e6e8);
    eWall.sign('T  S  C', 5.4, 0.78, 0, 3.48, 3.43, '#1e2024', '#f2f2ee', '#8a422c', 'Arial, sans-serif');
    // Also sign on the south-facing side of the canopy (visible when walking up from the mural as in Photo 3!)
    const tscSideTex = canvasTexture(512, 110, (g) => {
      g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, 512, 110);
      g.strokeStyle = '#8a422c'; g.lineWidth = 10; g.strokeRect(5, 5, 502, 100);
      g.fillStyle = '#1b1d20'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '700 68px Arial, sans-serif';
      g.fillText('T   S   C', 256, 58);
    });
    const tscSouthSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.78).rotateY(-Math.PI / 2).translate(-3.43, 3.48, 1.7),
      new THREE.MeshStandardMaterial({ map: tscSideTex, roughness: 0.35 }),
    );
    tscSouthSign.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(0.993, 0.122)).setPosition(-199.6, 0, -60.0));
    group.add(tscSouthSign);

    // Warm glowing emissive streetlamp right beside the TSC entrance road (blooms at night like Photo 3!)
    const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 6.2, 8).translate(-195.8, 3.1, -56.2), kit.darkMetal);
    const lampArm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.07).translate(-195.25, 6.1, -56.2), kit.steel);
    const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.10, 0.22).translate(-194.8, 6.04, -56.2), kit.warmLight);
    group.add(lampPost, lampArm, lampHead);
  }
  hipRoof(-217.5, 2.5, roofOf(MOSQUE), 9, 0xf0efe8, 0x1f9a78); // Central Mosque: green roof seen from the air

  { // Central Mosque: bay window between tall white arches, then the entrance porch (u runs north)
    const at: Pt = [-206.3, 10.2], out: Pt = [0.998, 0.059], f = front(at, out);
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(out[0], out[1])).setPosition(at[0], 0, at[1]);
    const pointed = (w: number, h: number, grow: number) => {
      const s = new THREE.Shape(), k = w / 2 + grow, spring = h * 0.68;
      s.moveTo(-k, 0); s.lineTo(-k, spring); s.quadraticCurveTo(-k * 0.92, h * 0.88, 0, h + grow);
      s.quadraticCurveTo(k * 0.92, h * 0.88, k, spring); s.lineTo(k, 0); s.closePath();
      return s;
    };
    const archAt = (u: number, y: number, w: number, h: number, v: number, depth: number, hex: number, fill: number) => {
      paint(new THREE.ExtrudeGeometry(pointed(w, h, 0.32), { depth, bevelEnabled: false }).translate(u, y, v), hex, m);
      paint(new THREE.ExtrudeGeometry(pointed(w, h, 0), { depth: 0.04, bevelEnabled: false }).translate(u, y, v + depth), fill, m);
    };
    for (const u of [-4.2, 4.2]) { // brick shafts behind the arches
      f.solid([u - 1.5, u + 1.5], [0, 6.4], [0, 0.7], 0xa03c2a);
      f.solid([u - 1.53, u + 1.53], [5.1, 5.3], [0, 0.74], 0xf1efe9);
      archAt(u, 0, 2, 4.4, 0.7, 0.25, 0xf1efe9, 0x8e3425);
    }
    f.solid([-2, 2], [0, 6.4], [0, 1.1], 0xf1efe9);
    f.solid([-2.3, 2.3], [3.15, 3.5], [0, 1.6], 0x7fb0d4); f.solid([-2.3, 2.3], [6.4, 6.8], [0, 1.5], 0x8fbddb);
    archAt(0, 0.7, 2.6, 2.2, 1.1, 0.02, 0xf1efe9, 0x6f7d72); archAt(0, 3.8, 2.6, 2.3, 1.1, 0.02, 0xf1efe9, 0x3f5560);
    f.solid([-1.5, 1.5], [0.35, 0.6], [1.1, 1.4], 0xf1efe9);
    f.solid([9.5, 17.5], [3, 3.25], [0, 4], 0xe4e2da); // porch
    for (const u of [9.8, 17.2]) f.solid([u - 0.2, u + 0.2], [0, 3], [3.4, 3.8], 0xf1efe9);
    f.solid([10, 17], [0, 0.12], [0, 4], 0xb02a30);
    f.solid([12, 15], [0.1, 2.6], [0, 0.1], 0x2a2320);
    for (let u = 12; u <= 15; u += 0.3) f.solid([u - 0.03, u + 0.03], [0.1, 2.6], [0.1, 0.16], 0x9a8f80);
  }
  // Health Care Centre is now rendered as a bespoke PBR landmark in health-centre.ts.
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.72, metalness: 0.08, envMap: campusEnvMap(), envMapIntensity: 0.45,
  })));
  return group;
}
