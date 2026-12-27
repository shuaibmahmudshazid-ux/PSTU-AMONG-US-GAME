import * as THREE from 'three';
import type { CollisionWorld } from '../../shared/collision.ts';
import { COLORS } from '../../shared/game.ts';
import { tr } from './lang.ts';
import type { NetPlayer } from './net.ts';
import { PlayerModel } from './player.ts';

const DELAY = 120;       // ms; others are drawn slightly in the past, between two known positions
const NAME_RANGE = 45, DRAW_RANGE = 260;

interface Sample { t: number; x: number; y: number; z: number; heading: number }
interface Other { model: PlayerModel; tag: HTMLElement; tagHidden: boolean; color: number; wear: number; samples: Sample[]; x: number; z: number; speed: number; seen: boolean; look: number; alive: boolean }

/** Bodies and name tags of the other players. */
export class Others {
  private all = new Map<string, Other>();
  private v = new THREE.Vector3();
  private tagsW = 0;
  private tagsH = 0;

  constructor(private scene: THREE.Scene, private tags: HTMLElement, private world: CollisionWorld) {
    const measure = () => { this.tagsW = tags.clientWidth || innerWidth; this.tagsH = tags.clientHeight || innerHeight; };
    measure();
    addEventListener('resize', measure);
    visualViewport?.addEventListener('resize', measure);
  }

  get count() { return this.all.size; }

  /** Call for every state from the server. */
  receive(players: Map<string, NetPlayer>, me: string, mates: string[] = []) {
    const now = performance.now();
    players.forEach((p, id) => {
      if (id === me) return;
      let o = this.all.get(id);
      if (o && (o.color !== p.color || o.wear !== p.look)) { this.remove(id); o = undefined; }
      if (!o) {
        const model = new PlayerModel(COLORS[p.color], p.look), tag = document.createElement('span');
        this.scene.add(model.root); this.tags.append(tag);
        model.root.rotation.y = p.heading;
        o = { model, tag, tagHidden: false, color: p.color, wear: p.look, samples: [], x: p.x, z: p.z, speed: 0, seen: false, look: 0, alive: true };
        this.all.set(id, o);
      }
      if (o.alive !== p.alive) o.model.ghost(!(o.alive = p.alive));
      o.tag.classList.toggle('mate', mates.includes(id));
      o.tag.textContent = p.online ? p.name : `${p.name} (${tr('অফলাইন', 'offline')})`;
      o.tag.classList.toggle('offline', !p.online);
      const last = o.samples.at(-1), next = { t: now, x: p.x, y: p.y, z: p.z, heading: p.heading };
      if (last && last.x === p.x && last.z === p.z && last.y === p.y && last.heading === p.heading) return;
      if (last && Math.hypot(last.x - p.x, last.z - p.z) > 5) { o.samples = [next]; o.model.root.rotation.y = p.heading; return; } // moved by the server
      if (last && now - last.t > 100) o.samples.push({ ...last, t: now - 50 }); // stood still until now
      o.samples.push(next);
      if (o.samples.length > 12) o.samples.shift();
    });
    for (const id of [...this.all.keys()]) if (!players.has(id)) this.remove(id);
  }

  /** Marks the names of those who are heard talking. */
  talking(ids: Set<string>) { for (const [id, o] of this.all) o.tag.classList.toggle('talking', ids.has(id)); }

  clear() { for (const id of [...this.all.keys()]) this.remove(id); }
  private remove(id: string) {
    const o = this.all.get(id)!;
    this.scene.remove(o.model.root); o.model.dispose(); o.tag.remove();
    this.all.delete(id);
  }

  update(dt: number, camera: THREE.Camera, x: number, z: number, scale: number, topView: boolean, ghosts: boolean) {
    if (!this.all.size) return;
    const t = performance.now() - DELAY, w = this.tagsW || innerWidth, h = this.tagsH || innerHeight;
    for (const o of this.all.values()) {
      const s = o.samples;
      while (s.length > 2 && s[1].t <= t) s.shift();
      const [a, b] = [s[0], s[1] ?? s[0]], k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
      const nx = a.x + (b.x - a.x) * k, nz = a.z + (b.z - a.z) * k, y = a.y + (b.y - a.y) * k, moved = Math.hypot(nx - o.x, nz - o.z);
      o.speed = THREE.MathUtils.damp(o.speed, dt && moved < 5 ? moved / dt : 0, 12, dt);
      o.x = nx; o.z = nz;
      const d = Math.hypot(nx - x, nz - z), root = o.model.root;
      const there = o.alive || ghosts; // the living never see a ghost
      root.visible = there && (topView || d < DRAW_RANGE);
      root.position.set(nx, y, nz); root.scale.setScalar(scale);
      if (root.visible) o.model.update(dt, o.speed, b.heading, y - this.world.floorAt(nx, nz, y));
      // Names never show through walls: that would give away who hides where.
      if ((o.look -= dt) <= 0) { o.look = 0.15; o.seen = d < NAME_RANGE && this.world.clearFraction([x, 1.7, z], [nx, 1.7, nz]) === 1; }
      this.v.set(nx, y + 2.25 * scale, nz).project(camera);
      const hide = !there || !(topView || o.seen) || this.v.z > 1 || Math.abs(this.v.x) > 1 || Math.abs(this.v.y) > 1;
      if (hide !== o.tagHidden) { o.tagHidden = hide; o.tag.hidden = hide; }
      if (!hide) o.tag.style.transform = `translate3d(${((this.v.x * 0.5 + 0.5) * w).toFixed(1)}px,${((0.5 - this.v.y * 0.5) * h).toFixed(1)}px,0) translate(-50%,-100%)`;
    }
  }
}
