import * as THREE from 'three';
import type { Pt } from '../../shared/map.ts';
import type { Text } from '../../shared/game.ts';
import { onLang, say } from './lang.ts';

const RANGE = 30;

/** Name tags as HTML, floating above the things of a game (the emergency buttons). Places have none: see PlaceName. */
export class Labels {
  private items: { el: HTMLElement; pos: THREE.Vector3; name: Text }[];
  private v = new THREE.Vector3();

  constructor(root: HTMLElement, things: { name: Text; at: Pt; y: number }[]) {
    this.items = things.map(({ name, at, y }) => {
      const el = document.createElement('span');
      el.className = 'meeting'; el.textContent = say(name); el.hidden = true;
      root.append(el);
      return { el, pos: new THREE.Vector3(at[0], y, at[1]), name };
    });
    onLang(() => { for (const i of this.items) i.el.textContent = say(i.name); });
  }

  update(camera: THREE.Camera, x: number, z: number, game: boolean) {
    for (const { el, pos } of this.items) {
      const seen = game && Math.hypot(pos.x - x, pos.z - z) < RANGE && this.v.copy(pos).project(camera).z < 1 && Math.abs(this.v.x) < 1 && Math.abs(this.v.y) < 1;
      if (el.hidden === seen) el.hidden = !seen;
      if (seen) el.style.transform = `translate(${((this.v.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((0.5 - this.v.y * 0.5) * innerHeight).toFixed(1)}px) translate(-50%, -50%)`;
    }
  }
}

/** The name of a place appears for a few seconds when the player comes there, and fades away. */
export class PlaceName {
  private here = '';
  private shown = '';
  private times = new Map<string, number>();
  constructor(private el: HTMLElement) { onLang(() => { this.here = this.shown = ''; this.times.clear(); }); }

  /** About twice a second. The same name has to come twice: someone running past a corner is not there. */
  at(name: string) {
    const now = performance.now(), sure = name === this.here;
    this.here = name;
    if (!sure || !name || name === this.shown) return;
    this.shown = name;
    if (now - (this.times.get(name) ?? -Infinity) < 30_000) return; // going to and fro
    this.times.set(name, now);
    this.el.textContent = name;
    this.el.classList.remove('show'); void this.el.offsetWidth; this.el.classList.add('show'); // starts the animation again
  }
  /** On the first page: the next walk begins with a name. */
  forget() { this.here = this.shown = ''; this.times.clear(); this.el.classList.remove('show'); }
}
