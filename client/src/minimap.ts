import { lang, placeName } from './lang.ts';
import type { GameMap, Pt } from '../../shared/map.ts';
import { drawnWidth } from '../../shared/roads.ts';
import type { PlayZone, Rect } from '../../shared/zones.ts';

const MAX_ZOOM = 10;
const COLORS = { academic: '#c9603f', hall: '#d99f2b', campus: '#a98f63', construction: '#9b958a', other: '#8d9693' };

function draw(map: GameMap, scale: number): HTMLCanvasElement {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const c = document.createElement('canvas');
  c.width = (maxX - minX) * scale; c.height = (maxZ - minZ) * scale;
  const g = c.getContext('2d')!;
  g.scale(scale, scale); g.translate(-minX, -minZ);
  paint(g, map);
  return c;
}

/** The campus in meters; the canvas is already turned to them. */
function paint(g: CanvasRenderingContext2D, map: GameMap) {
  const { minX, maxX, minZ, maxZ } = map.bounds;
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
    g.lineWidth = Math.max(drawnWidth(r), 3); g.strokeStyle = '#fdfaf0'; g.stroke();
  }
  map.houses.forEach((h) => fill([h.ring], '#a9a59a'));
  map.buildings.forEach((b) => fill([b.outer, ...b.holes], COLORS[b.kind]));
}

export interface MapPeer { name: string; x: number; z: number; heading: number; color: number }

export class MapView {
  onTeleport = (_x: number, _z: number) => {};
  nameAt = (_x: number, _z: number) => '';
  private pin: { x: number; z: number } | null = null; // chosen place; the button below the map goes there
  private eye = 0; // where the camera looks
  travel = false; // a click takes the player there: while exploring, never in a game
  zone: PlayZone | null = null; // during a game
  marks: Pt[] = []; // open tasks
  peers: MapPeer[] = []; // other players shown in explore-together mode
  private image: HTMLCanvasElement;
  private bigBase: HTMLCanvasElement | null = null;
  private bigZoneKey = '';
  private small: CanvasRenderingContext2D;
  private big: CanvasRenderingContext2D;
  private fit = { k: 1, ox: 0, oy: 0 };
  private look = { zoom: 1, x: 0, z: 0 }; // zoom 1 = everything; x, z = the middle
  private fingers = new Map<number, { x: number; y: number }>();
  private moved = 0; // pixels since the first finger came down
  private at = { x: 0, z: 0, heading: 0 };
  private drawn = '';

  constructor(private map: GameMap, small: HTMLCanvasElement, private bigCanvas: HTMLCanvasElement, private panel: HTMLElement) {
    this.image = draw(map, 2);
    small.width = small.height = 360;
    this.small = small.getContext('2d')!;
    this.big = bigCanvas.getContext('2d')!;
    small.addEventListener('click', () => this.toggle());
    panel.querySelector('#close')!.addEventListener('click', () => this.toggle());
    addEventListener('resize', () => { this.bigBase = null; if (this.open) this.drawBig(); });
    visualViewport?.addEventListener('resize', () => { this.bigBase = null; if (this.open) this.drawBig(); });
    addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.code === 'Escape') this.toggle();
      if (e.code === 'Enter') this.go();
      if (e.code === 'Equal' || e.code === 'NumpadAdd') this.zoomBy(1.6);
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.zoomBy(1 / 1.6);
    });
    document.getElementById('map-travel')!.addEventListener('click', () => this.go());
    panel.querySelector('#map-in')!.addEventListener('click', () => this.zoomBy(1.6));
    panel.querySelector('#map-out')!.addEventListener('click', () => this.zoomBy(1 / 1.6));
    bigCanvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * 0.0016), this.pixel(e)); }, { passive: false });
    bigCanvas.addEventListener('pointerdown', (e) => {
      if (!this.fingers.size) this.moved = 0;
      this.fingers.set(e.pointerId, this.pixel(e)); bigCanvas.setPointerCapture(e.pointerId);
    });
    // One finger moves the map, two also zoom it.
    bigCanvas.addEventListener('pointermove', (e) => {
      const from = this.fingers.get(e.pointerId), to = this.pixel(e);
      if (!from) return;
      const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1], share = this.fingers.size > 1 ? 0.5 : 1;
      this.moved = Math.max(this.moved, other ? Infinity : Math.hypot(to.x - from.x, to.y - from.y));
      if (this.moved < this.slack) return; // still a tap
      this.look.x -= ((to.x - from.x) * share) / this.fit.k; this.look.z -= ((to.y - from.y) * share) / this.fit.k;
      this.fingers.set(e.pointerId, to);
      if (other) this.zoomBy(Math.hypot(to.x - other.x, to.y - other.y) / (Math.hypot(from.x - other.x, from.y - other.y) || 1), { x: (to.x + other.x) / 2, y: (to.y + other.y) / 2 });
      else this.drawBig();
    });
    const up = (e: PointerEvent) => {
      const tap = this.fingers.size === 1 && this.moved < this.slack && e.type === 'pointerup', p = this.pixel(e);
      if (!this.fingers.delete(e.pointerId) || !tap || !this.travel) return;
      const { pin, fit } = this, again = pin && Math.hypot(pin.x * fit.k + fit.ox - p.x, pin.z * fit.k + fit.oy - p.y) < this.slack * 2.5;
      if (again) { this.go(); return; } // a second tap on the pin
      this.choose({ x: (p.x - fit.ox) / fit.k, z: (p.y - fit.oy) / fit.k });
    };
    bigCanvas.addEventListener('pointerup', up); bigCanvas.addEventListener('pointercancel', up);
  }

  private choose(pin: { x: number; z: number } | null) {
    this.pin = pin;
    document.getElementById('map-go')!.hidden = !pin;
    if (pin) document.getElementById('map-name')!.textContent = this.nameAt(pin.x, pin.z);
    if (this.open) this.drawBig();
  }
  private go() { const { pin } = this; if (!pin || !this.travel) return; this.toggle(); this.onTeleport(pin.x, pin.z); }

  private get slack() { return 9 * Math.min(devicePixelRatio, 2); }
  private pixel(e: MouseEvent) {
    const c = this.bigCanvas, r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
  }
  /** `at` stays where it is on the screen; without it the player does, if in sight. */
  private zoomBy(by: number, at?: { x: number; y: number }) {
    const { k, ox, oy } = this.fit, c = this.bigCanvas, me = { x: this.at.x * k + ox, y: this.at.z * k + oy };
    const p = at ?? (me.x > 0 && me.y > 0 && me.x < c.width && me.y < c.height ? me : { x: c.width / 2, y: c.height / 2 });
    const zoom = Math.max(1, Math.min(MAX_ZOOM, this.look.zoom * by)), f = zoom / this.look.zoom, x = (p.x - ox) / k, z = (p.y - oy) / k;
    this.look = { zoom, x: x + (this.look.x - x) / f, z: z + (this.look.z - z) / f };
    this.drawBig();
  }

  get open() { return !this.panel.hidden; }
  toggle() {
    this.panel.hidden = !this.panel.hidden;
    this.fingers.clear();
    this.choose(null);
    // In a game the whole zone; while exploring the surroundings of the player
    if (this.open) { this.look = this.zone ? { zoom: 1, x: 0, z: 0 } : { zoom: 3, x: this.at.x, z: this.at.z }; this.drawBig(); }
  }

  private arrow(g: CanvasRenderingContext2D, x: number, y: number, heading: number, s: number) {
    g.save(); g.translate(x, y); g.rotate(Math.PI - heading);
    g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.7, s * 0.8); g.lineTo(0, s * 0.4); g.lineTo(-s * 0.7, s * 0.8); g.closePath();
    g.fillStyle = '#e4262a'; g.strokeStyle = '#fff'; g.lineWidth = s * 0.25; g.stroke(); g.fill(); g.restore();
  }

  /** What the camera sees: a fan of light in front of the arrow. */
  private sight(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
    g.save(); g.translate(x, y); g.rotate(Math.PI - this.eye);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, s); f.addColorStop(0, '#ffffffd0'); f.addColorStop(1, '#ffffff00');
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, s, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); g.closePath(); g.fillStyle = f; g.fill(); g.restore();
  }

  /** A task: yellow dot with "!". */
  private mark(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
    g.beginPath(); g.arc(x, y, r, 0, 7);
    g.fillStyle = '#ffc93c'; g.strokeStyle = '#14262e'; g.lineWidth = r * 0.25; g.fill(); g.stroke();
    g.font = `800 ${r * 1.5}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#14262e';
    g.fillText('!', x, y + r * 0.08);
  }

  /** The chosen place: a pin whose point stands on it. */
  private flag(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
    g.beginPath(); g.arc(x, y - r * 1.9, r, Math.PI * 0.8, Math.PI * 0.2); g.lineTo(x, y); g.closePath();
    g.fillStyle = '#e4262a'; g.strokeStyle = '#fff'; g.lineWidth = r * 0.22; g.stroke(); g.fill();
    g.beginPath(); g.arc(x, y - r * 1.9, r * 0.38, 0, 7); g.fillStyle = '#fff'; g.fill();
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

  update(x: number, z: number, heading: number, eye: number) {
    this.at = { x, z, heading }; this.eye = eye;
    if (this.open) { this.drawBig(); return; }
    const now = `${x},${z},${heading},${eye.toFixed(2)},${this.zone?.id},${this.marks.join()},${this.peers.map((p) => [p.x, p.z, p.color, p.name])}`;
    if (now === this.drawn) return; // the same picture again
    this.drawn = now;
    const { minX, minZ } = this.map.bounds, g = this.small, span = 220; // meters shown
    g.fillStyle = '#c9d8ac'; g.fillRect(0, 0, 360, 360);
    const k = 360 / span;
    g.setTransform(k, 0, 0, k, 180 - x * k, 180 - z * k);
    g.drawImage(this.image, minX, minZ, this.image.width / 2, this.image.height / 2);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.zone) {
      const { rect: [x0, z0, x1, z1], table } = this.zone;
      this.edge(g, [180 + (x0 - x) * k, 180 + (z0 - z) * k, 180 + (x1 - x) * k, 180 + (z1 - z) * k], 5);
      this.dot(g, 180 + (table[0] - x) * k, 180 + (table[1] - z) * k, 10);
    }
    for (const [mx, mz] of this.marks) { // those outside the picture sit on its edge
      const edge = (v: number) => Math.max(18, Math.min(342, 180 + v * k));
      this.mark(g, edge(mx - x), edge(mz - z), 15);
    }
    for (const p of this.peers) {
      const px = 180 + (p.x - x) * k, py = 180 + (p.z - z) * k;
      const inside = px >= 16 && px <= 344 && py >= 16 && py <= 344;
      const cx = Math.max(16, Math.min(344, px)), cy = Math.max(16, Math.min(344, py));
      this.peer(g, cx, cy, inside ? 10 : 8, p.color, p.name, inside);
    }
    this.sight(g, 180, 180, 80);
    this.arrow(g, 180, 180, heading, 14);
  }

  private drawBig() {
    const c = this.bigCanvas, g = this.big, dpr = Math.min(devicePixelRatio, 2);
    const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    const all = this.map.bounds, r = this.zone?.rect, { minX, maxX, minZ, maxZ } = r ? { minX: r[0] - 20, minZ: r[1] - 20, maxX: r[2] + 20, maxZ: r[3] + 20 } : all;
    const whole = Math.min(w / (maxX - minX), h / (maxZ - minZ)), { look } = this;
    // Not beyond the edge of the map
    const keep = (v: number, from: number, to: number, size: number) => { const half = size / (whole * look.zoom) / 2; return to - from <= half * 2 ? (from + to) / 2 : Math.max(from + half, Math.min(to - half, v)); };
    look.x = keep(look.x, minX, maxX, w); look.z = keep(look.z, minZ, maxZ, h);
    c.classList.toggle('travel', this.travel);
    const zoneKey = `${w}x${h}:${this.zone?.id ?? ''}:${lang}:${look.zoom},${look.x},${look.z}`;
    if (!this.bigBase || this.bigZoneKey !== zoneKey) {
      this.bigZoneKey = zoneKey;
      const base = document.createElement('canvas');
      base.width = w; base.height = h;
      const bg = base.getContext('2d')!;
      const k = whole * look.zoom, ox = w / 2 - look.x * k, oy = h / 2 - look.z * k;
      this.fit = { k, ox, oy };
      bg.fillStyle = '#c9d8ac'; if (r) bg.fillRect(0, 0, w, h);
      bg.setTransform(k, 0, 0, k, ox, oy); paint(bg, this.map); bg.setTransform(1, 0, 0, 1, 0, 0); // sharp at every zoom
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
        if (x < -tw || x > w + tw || y < -th || y > h + th) continue;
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
    if (this.pin) this.flag(g, this.pin.x * k + ox, this.pin.z * k + oy, 13 * dpr);
    this.sight(g, this.at.x * k + ox, this.at.z * k + oy, 46 * dpr);
    this.arrow(g, this.at.x * k + ox, this.at.z * k + oy, this.at.heading, 10 * dpr);
  }
}
