import { lang, placeName } from './lang.ts';
import type { GameMap, Pt } from '../../shared/map.ts';
import type { PlayZone, Rect } from '../../shared/zones.ts';

const COLORS = { academic: '#c9603f', hall: '#d99f2b', campus: '#a98f63', construction: '#9b958a', other: '#8d9693' };

function draw(map: GameMap, scale: number): HTMLCanvasElement {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const c = document.createElement('canvas');
  c.width = (maxX - minX) * scale; c.height = (maxZ - minZ) * scale;
  const g = c.getContext('2d')!;
  g.scale(scale, scale); g.translate(-minX, -minZ);
  const fill = (rings: Pt[][], color: string) => {
    g.beginPath();
    for (const r of rings) { r.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); }
    g.fillStyle = color; g.fill('evenodd');
  };
  g.fillStyle = '#c9d8ac'; g.fillRect(minX, minZ, maxX - minX, maxZ - minZ);
  map.campus.forEach((r) => fill([r], '#aecb88'));
  const surface = { grass: '#c6e39b', paved: '#dba792', tile: '#f1eee6', sand: '#e3d7b6', crops: '#7fb562' };
  map.areas.forEach((a) => fill([a.ring], surface[a.surface ?? 'grass']));
  map.water.forEach((w) => fill([w.ring], '#4fa3c4'));
  g.lineCap = g.lineJoin = 'round';
  for (const r of map.roads) {
    g.beginPath(); r.points.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
    g.lineWidth = Math.max(r.width, 3); g.strokeStyle = '#fdfaf0'; g.stroke();
  }
  map.houses.forEach((h) => fill([h.ring], '#a9a59a'));
  map.buildings.forEach((b) => fill([b.outer, ...b.holes], COLORS[b.kind]));
  return c;
}

export interface MapPeer { name: string; x: number; z: number; heading: number; color: number }

export class MapView {
  onTeleport = (_x: number, _z: number) => {};
  zone: PlayZone | null = null; // during a game
  marks: Pt[] = []; // open tasks
  peers: MapPeer[] = []; // other players shown in explore-together mode
  private image: HTMLCanvasElement;
  private bigBase: HTMLCanvasElement | null = null;
  private bigZoneKey = '';
  private small: CanvasRenderingContext2D;
  private big: CanvasRenderingContext2D;
  private fit = { k: 1, ox: 0, oy: 0 };
  private at = { x: 0, z: 0, heading: 0 };
  private lastDraw = 0;
  private lastSmall = { x: Infinity, z: Infinity, h: Infinity, peers: -1, marks: -1, zone: '' };

  constructor(private map: GameMap, small: HTMLCanvasElement, private bigCanvas: HTMLCanvasElement, private panel: HTMLElement) {
    this.image = draw(map, 1.5);
    small.width = small.height = 240;
    this.small = small.getContext('2d')!;
    this.big = bigCanvas.getContext('2d')!;
    small.addEventListener('click', () => this.toggle());
    panel.querySelector('button')!.addEventListener('click', () => this.toggle());
    addEventListener('resize', () => { this.bigBase = null; if (this.open) this.drawBig(); });
    visualViewport?.addEventListener('resize', () => { this.bigBase = null; if (this.open) this.drawBig(); });
    addEventListener('keydown', (e) => e.code === 'Escape' && this.open && this.toggle());
    bigCanvas.addEventListener('click', (e) => {
      const r = bigCanvas.getBoundingClientRect();
      const px = (e.clientX - r.left) * (bigCanvas.width / r.width), py = (e.clientY - r.top) * (bigCanvas.height / r.height);
      this.onTeleport((px - this.fit.ox) / this.fit.k, (py - this.fit.oy) / this.fit.k);
      this.toggle();
    });
  }

  get open() { return !this.panel.hidden; }
  toggle() {
    this.panel.hidden = !this.panel.hidden;
    if (this.open) this.drawBig();
  }

  private arrow(g: CanvasRenderingContext2D, x: number, y: number, heading: number, s: number) {
    g.save(); g.translate(x, y); g.rotate(Math.PI - heading);
    g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.7, s * 0.8); g.lineTo(0, s * 0.4); g.lineTo(-s * 0.7, s * 0.8); g.closePath();
    g.fillStyle = '#e4262a'; g.strokeStyle = '#fff'; g.lineWidth = s * 0.25; g.stroke(); g.fill(); g.restore();
  }

  /** A task: yellow dot with "!". */
  private mark(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
    g.beginPath(); g.arc(x, y, r, 0, 7);
    g.fillStyle = '#ffc93c'; g.strokeStyle = '#14262e'; g.lineWidth = r * 0.25; g.fill(); g.stroke();
    g.font = `800 ${r * 1.5}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#14262e';
    g.fillText('!', x, y + r * 0.08);
  }

  /** Everything outside the zone is darker. */
  private edge(g: CanvasRenderingContext2D, [x0, y0, x1, y1]: Rect, line: number) {
    g.beginPath(); g.rect(0, 0, g.canvas.width, g.canvas.height); g.rect(x0, y0, x1 - x0, y1 - y0);
    g.fillStyle = '#0d1b21a6'; g.fill('evenodd');
    g.strokeStyle = '#ffb03a'; g.lineWidth = line; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }

  /** The emergency button: red dot in a white ring. */
  private dot(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
    g.beginPath(); g.arc(x, y, r, 0, 7);
    g.fillStyle = '#e0281f'; g.strokeStyle = '#fff'; g.lineWidth = r * 0.45; g.fill(); g.stroke();
  }

  /** Another player in explore-together mode: colored dot with white ring and name tag. */
  private peer(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: number, name: string, showName: boolean) {
    const hex = `#${color.toString(16).padStart(6, '0')}`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = hex; g.strokeStyle = '#fff'; g.lineWidth = Math.max(2, r * 0.32); g.fill(); g.stroke();
    if (!showName || !name) return;
    const fs = Math.max(11, Math.round(r * 1.45));
    g.font = `700 ${fs}px system-ui, "Noto Sans Bengali", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'top';
    const w = g.measureText(name).width + 8, ty = y + r + 3;
    g.fillStyle = 'rgba(13, 27, 33, 0.82)';
    g.beginPath(); g.roundRect(x - w / 2, ty - 1, w, fs + 4, 4); g.fill();
    g.fillStyle = '#fff';
    g.fillText(name, x, ty + 1);
  }

  update(x: number, z: number, heading: number) {
    this.at = { x, z, heading };
    const now = performance.now();
    if (this.open) {
      if (now - this.lastDraw >= 90) { this.lastDraw = now; this.drawBig(); }
      return;
    }
    // Throttle 2D minimap redraws to ~15 FPS and skip when stationary (eliminates 60 Hz 2D canvas GPU uploads!)
    const zId = this.zone?.id ?? '';
    const moved = Math.hypot(x - this.lastSmall.x, z - this.lastSmall.z) > 0.35
      || Math.abs(heading - this.lastSmall.h) > 0.04
      || this.peers.length !== this.lastSmall.peers
      || this.marks.length !== this.lastSmall.marks
      || zId !== this.lastSmall.zone;
    if (!moved && !this.peers.length) return;
    if (now - this.lastDraw < 66) return;
    this.lastDraw = now;
    this.lastSmall = { x, z, h: heading, peers: this.peers.length, marks: this.marks.length, zone: zId };

    const S = 240, H = 120;
    const { minX, minZ } = this.map.bounds, g = this.small, span = 220; // meters shown
    g.fillStyle = '#c9d8ac'; g.fillRect(0, 0, S, S);
    const k = S / span;
    g.setTransform(k, 0, 0, k, H - x * k, H - z * k);
    g.drawImage(this.image, minX, minZ, this.image.width / 1.5, this.image.height / 1.5);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.zone) {
      const { rect: [x0, z0, x1, z1], table } = this.zone;
      this.edge(g, [H + (x0 - x) * k, H + (z0 - z) * k, H + (x1 - x) * k, H + (z1 - z) * k], 3.5);
      this.dot(g, H + (table[0] - x) * k, H + (table[1] - z) * k, 7);
    }
    for (const [mx, mz] of this.marks) { // those outside the picture sit on its edge
      const edge = (v: number) => Math.max(12, Math.min(S - 12, H + v * k));
      this.mark(g, edge(mx - x), edge(mz - z), 10);
    }
    for (const p of this.peers) {
      const px = H + (p.x - x) * k, py = H + (p.z - z) * k;
      const inside = px >= 12 && px <= S - 12 && py >= 12 && py <= S - 12;
      const cx = Math.max(12, Math.min(S - 12, px)), cy = Math.max(12, Math.min(S - 12, py));
      this.peer(g, cx, cy, inside ? 7 : 5.5, p.color, p.name, inside);
    }
    this.arrow(g, H, H, heading, 9.5);
  }

  private drawBig() {
    const c = this.bigCanvas, g = this.big, dpr = Math.min(devicePixelRatio, 2);
    const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    const zoneKey = `${w}x${h}:${this.zone?.id ?? ''}:${lang}`;
    if (!this.bigBase || this.bigZoneKey !== zoneKey) {
      this.bigZoneKey = zoneKey;
      const all = this.map.bounds, r = this.zone?.rect, { minX, maxX, minZ, maxZ } = r ? { minX: r[0] - 20, minZ: r[1] - 20, maxX: r[2] + 20, maxZ: r[3] + 20 } : all;
      const base = document.createElement('canvas');
      base.width = w; base.height = h;
      const bg = base.getContext('2d')!;
      const k = Math.min(w / (maxX - minX), h / (maxZ - minZ));
      const ox = (w - (maxX + minX) * k) / 2, oy = (h - (maxZ + minZ) * k) / 2;
      this.fit = { k, ox, oy };
      bg.fillStyle = '#c9d8ac'; if (r) bg.fillRect(0, 0, w, h);
      bg.drawImage(this.image, all.minX * k + ox, all.minZ * k + oy, (all.maxX - all.minX) * k, (all.maxZ - all.minZ) * k);
      bg.font = `600 ${11 * dpr}px system-ui, "Noto Sans Bengali", sans-serif`;
      bg.textAlign = 'center'; bg.textBaseline = 'middle'; bg.lineWidth = 3 * dpr;
      bg.strokeStyle = '#fffffff0'; bg.fillStyle = '#14262e';
      // Important names first; a name that would overlap another is skipped.
      const names = [
        ...this.map.points.filter((p) => p.kind !== 'place').map((p) => ({ name: placeName(p.name), at: p.at })),
        ...this.map.buildings.filter((b) => b.kind !== 'other').map((b) => ({ name: placeName(b.name), at: b.center })),
        ...this.map.water.map((w) => ({ name: placeName(w.name), at: w.center })),
        ...this.map.areas.map((a) => ({ name: placeName(a.name), at: a.center })),
        ...this.map.buildings.filter((b) => b.kind === 'other').map((b) => ({ name: placeName(b.name), at: b.center })),
      ].filter((n) => n.name);
      const used: number[][] = [];
      for (const n of names) {
        const x = n.at[0] * k + ox, y = n.at[1] * k + oy, tw = bg.measureText(n.name).width / 2 + 3 * dpr, th = 8 * dpr;
        if (used.some((u) => Math.abs(u[0] - x) < u[2] + tw && Math.abs(u[1] - y) < th * 2)) continue;
        used.push([x, y, tw]);
        bg.strokeText(n.name, x, y); bg.fillText(n.name, x, y);
      }
      if (this.zone) {
        const { rect: [x0, z0, x1, z1], table } = this.zone;
        this.edge(bg, [x0 * k + ox, z0 * k + oy, x1 * k + ox, z1 * k + oy], 3 * dpr);
        this.dot(bg, table[0] * k + ox, table[1] * k + oy, 7 * dpr);
      }
      this.bigBase = base;
    }
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const { k, ox, oy } = this.fit;
    g.clearRect(0, 0, w, h);
    g.drawImage(this.bigBase, 0, 0);
    for (const [x, z] of this.marks) this.mark(g, x * k + ox, z * k + oy, 9 * dpr);
    for (const p of this.peers) this.peer(g, p.x * k + ox, p.z * k + oy, 7.5 * dpr, p.color, p.name, true);
    this.arrow(g, this.at.x * k + ox, this.at.z * k + oy, this.at.heading, 10 * dpr);
  }
}
