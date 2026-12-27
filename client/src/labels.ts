import * as THREE from 'three';
import type { GameMap, Pt } from '../../shared/map.ts';
import type { Text } from '../../shared/game.ts';
import { onLang, placeName, say } from './lang.ts';
import { labelHeight } from './world.ts';

const MAX_VISIBLE = 9, MAX_PHONE = 4, MAX_TOP_VIEW = 28;
const phone = matchMedia('(pointer: coarse), (max-width: 767px)'); // as in style.css

interface LabelItem {
  el: HTMLElement;
  pos: THREE.Vector3;
  range: number;
  major: boolean;
  name: () => string;
  halfW: number;
  hidden: boolean;
  dist: number;
  sx: number;
  sy: number;
}

/** Place names as HTML, floating above the nearest named things (zero forced layout reflows!). */
export class Labels {
  private items: LabelItem[] = [];
  private shown: LabelItem[] = [];
  private v = new THREE.Vector3();
  private rootW = 0;
  private rootH = 0;

  constructor(map: GameMap, root: HTMLElement, extra: { name: Text; at: Pt; y: number }[] = []) {
    const add = (name: () => string, cls: string, x: number, y: number, z: number, range: number) => {
      const txt = name();
      if (!txt) return;
      const el = document.createElement('span');
      el.className = cls; el.textContent = txt; el.hidden = true;
      root.append(el);
      this.items.push({ el, pos: new THREE.Vector3(x, y, z), range, major: range >= 90, name, halfW: txt.length * 4 + 10, hidden: true, dist: 0, sx: 0, sy: 0 });
    };
    for (const b of map.buildings) add(() => placeName(b.name), 'building', b.center[0], labelHeight(b), b.center[1], b.kind === 'other' ? 60 : 130);
    for (const w of map.water) add(() => placeName(w.name), 'water', w.center[0], 1.5, w.center[1], 90);
    for (const a of map.areas) add(() => placeName(a.name), 'area', a.center[0], 2, a.center[1], 90);
    for (const p of map.points) add(() => placeName(p.name), p.kind, p.at[0], p.kind === 'place' ? 2.5 : 9.5, p.at[1], p.kind === 'place' ? 35 : 130);
    for (const e of extra) add(() => say(e.name), 'meeting', e.at[0], e.y, e.at[1], 30);
    onLang(() => {
      for (const i of this.items) {
        const txt = i.name();
        i.el.textContent = txt;
        i.halfW = txt.length * 4 + 10;
      }
    });
    const measure = () => { this.rootW = root.clientWidth || innerWidth; this.rootH = root.clientHeight || innerHeight; };
    measure();
    addEventListener('resize', measure);
    visualViewport?.addEventListener('resize', measure);
  }

  update(camera: THREE.Camera, x: number, z: number, topView: boolean) {
    const w = this.rootW || innerWidth, h = this.rootH || innerHeight;
    const isPhone = phone.matches;
    const cand = this.shown;
    cand.length = 0;

    for (let idx = 0; idx < this.items.length; idx++) {
      const i = this.items[idx];
      const d = Math.hypot(i.pos.x - x, i.pos.z - z);
      if (!(topView ? i.major : d < i.range)) continue;
      this.v.copy(i.pos).project(camera);
      if (this.v.z >= 1 || this.v.x < -1 || this.v.x > 1 || this.v.y < -1 || this.v.y > 1) continue;
      i.dist = d;
      i.sx = this.v.x;
      i.sy = this.v.y;
      cand.push(i);
    }

    cand.sort((a, b) => a.dist - b.dist);
    const limit = topView ? MAX_TOP_VIEW : isPhone ? MAX_PHONE : MAX_VISIBLE;
    const checkOverlap = topView || isPhone;
    const boxes: number[] = []; // flat [cx, cy, hw] triples to avoid sub-array allocations
    const picked = new Set<LabelItem>();

    for (let idx = 0; idx < cand.length && picked.size < limit; idx++) {
      const i = cand[idx];
      if (checkOverlap) {
        const cx = i.sx * w * 0.5, cy = i.sy * h * 0.5, hw = i.halfW;
        let overlap = false;
        for (let b = 0; b < boxes.length; b += 3) {
          if (Math.abs(boxes[b] - cx) < boxes[b + 2] + hw && Math.abs(boxes[b + 1] - cy) < 26) { overlap = true; break; }
        }
        if (overlap) continue;
        boxes.push(cx, cy, hw);
      }
      picked.add(i);
    }

    for (let idx = 0; idx < this.items.length; idx++) {
      const i = this.items[idx];
      const hide = !picked.has(i);
      if (hide !== i.hidden) { i.hidden = hide; i.el.hidden = hide; }
      if (!hide) {
        const px = (i.sx * 0.5 + 0.5) * w, py = (0.5 - i.sy * 0.5) * h;
        i.el.style.transform = `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) translate(-50%,-50%)`;
      }
    }
  }
}
