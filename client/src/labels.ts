import * as THREE from 'three';
import type { GameMap, Pt } from '../../shared/map.ts';
import type { Text } from '../../shared/game.ts';
import { onLang, placeName, say } from './lang.ts';
import { labelHeight } from './world.ts';

const MAX_VISIBLE = 9, MAX_PHONE = 4, MAX_TOP_VIEW = 28;
const phone = matchMedia('(pointer: coarse), (max-width: 767px)'); // as in style.css

/** Place names as HTML, floating above the nearest named things. */
export class Labels {
  private items: { el: HTMLElement; pos: THREE.Vector3; range: number; major: boolean; name: () => string }[] = [];
  private v = new THREE.Vector3();

  constructor(map: GameMap, private root: HTMLElement, extra: { name: Text; at: Pt; y: number }[] = []) {
    const add = (name: () => string, cls: string, x: number, y: number, z: number, range: number) => {
      if (!name()) return;
      const el = document.createElement('span');
      el.className = cls; el.textContent = name(); el.hidden = true;
      root.append(el);
      this.items.push({ el, pos: new THREE.Vector3(x, y, z), range, major: range >= 90, name });
    };
    for (const b of map.buildings) add(() => placeName(b.name), 'building', b.center[0], labelHeight(b), b.center[1], b.kind === 'other' ? 60 : 130);
    for (const w of map.water) add(() => placeName(w.name), 'water', w.center[0], 1.5, w.center[1], 90);
    for (const a of map.areas) add(() => placeName(a.name), 'area', a.center[0], 2, a.center[1], 90);
    for (const p of map.points) add(() => placeName(p.name), p.kind, p.at[0], p.kind === 'place' ? 2.5 : 9.5, p.at[1], p.kind === 'place' ? 35 : 130);
    for (const e of extra) add(() => say(e.name), 'meeting', e.at[0], e.y, e.at[1], 30);
    onLang(() => { for (const i of this.items) i.el.textContent = i.name(); });
  }

  update(camera: THREE.Camera, x: number, z: number, topView: boolean) {
    // Read once: asking for the size after moving a label makes the browser lay out the page again.
    const width = this.root.clientWidth, height = this.root.clientHeight;
    const shown = this.items
      .map((i) => ({ i, d: Math.hypot(i.pos.x - x, i.pos.z - z) }))
      .filter(({ i, d }) => (topView ? i.major : d < i.range) && this.v.copy(i.pos).project(camera).z < 1 && Math.abs(this.v.x) < 1 && Math.abs(this.v.y) < 1)
      .sort((a, b) => a.d - b.d)
      .slice(0, topView ? MAX_TOP_VIEW : phone.matches ? MAX_PHONE * 3 : MAX_VISIBLE);
    const visible = new Set<object>(), boxes: number[][] = [];
    for (const { i } of shown) {
      if (!topView && phone.matches && visible.size >= MAX_PHONE) break;
      if (topView || phone.matches) { // skip a name that would cover one already placed
        this.v.copy(i.pos).project(camera);
        const x = this.v.x * width / 2, y = this.v.y * height / 2, w = i.el.textContent!.length * 4 + 10;
        if (boxes.some((b) => Math.abs(b[0] - x) < b[2] + w && Math.abs(b[1] - y) < 26)) continue;
        boxes.push([x, y, w]);
      }
      visible.add(i);
    }
    for (const i of this.items) {
      const hidden = !visible.has(i);
      if (i.el.hidden !== hidden) i.el.hidden = hidden;
      if (hidden) continue;
      this.v.copy(i.pos).project(camera);
      const px = (this.v.x * 0.5 + 0.5) * width, py = (0.5 - this.v.y * 0.5) * height;
      i.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }
}
