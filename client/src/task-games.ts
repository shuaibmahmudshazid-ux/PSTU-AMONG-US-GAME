import { num, tr } from './lang.ts';
import { sound } from './sound.ts';
import type { TaskKind } from '../../shared/tasks.ts';

/** Builds one little game in `box` and calls `done` when it is solved. Returns the hint and a function that stops it. */
type Game = (box: HTMLElement, done: () => void) => { hint: string; stop?: () => void };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const button = (className = '', text = '') => Object.assign(el('button', className, text), { type: 'button' as const });
const shuffle = <T,>(list: T[]) => {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
};
const flash = (e: HTMLElement) => { sound.play('wrong'); return e.animate([{ background: '#a8241f' }, { background: '#a8241f', offset: 0.6 }, {}], 450); };
/** Calls `f` with the seconds passed, every frame, until stopped. */
const loop = (f: (dt: number) => void) => {
  let id = 0, last = performance.now();
  const run = (now: number) => { id = requestAnimationFrame(run); f(Math.min(0.1, (now - last) / 1000)); last = now; };
  id = requestAnimationFrame(run);
  return () => cancelAnimationFrame(id);
};

const wires: Game = (box, done) => {
  const colors = ['#e2453c', '#3f8ef0', '#f0c531', '#3fb86a'], names = ['A', 'B', 'C', 'D'];
  const root = el('div', 'wires'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const side = (cls: string) => shuffle([0, 1, 2, 3]).map((c) => {
    const b = button(cls, names[c]);
    b.style.background = colors[c]; b.dataset.c = String(c); b.setAttribute('aria-label', tr(`তার ${names[c]}, ${cls === 'from' ? 'বাম' : 'ডান'}`, `Wire ${names[c]}, ${cls === 'from' ? 'left' : 'right'}`));
    return b;
  });
  const left = side('from'), right = side('to'), columns = [el('div'), el('div')];
  columns[0].append(...left); columns[1].append(...right);
  root.append(columns[0], svg, columns[1]); box.append(root);
  let picked: HTMLButtonElement | null = null, joined = 0;
  const line = (a: HTMLElement, x: number, y: number) => {
    const r = svg.getBoundingClientRect(), p = a.getBoundingClientRect(), l = document.createElementNS(svg.namespaceURI, 'line') as SVGLineElement;
    const set = (k: string, v: number) => l.setAttribute(k, String(v));
    set('x1', 0); set('y1', p.top + p.height / 2 - r.top); set('x2', x - r.left); set('y2', y - r.top);
    l.style.stroke = a.style.background;
    return l;
  };
  let loose: SVGLineElement | null = null;
  const pick = (b: HTMLButtonElement | null) => { picked = b; left.forEach((o) => o.classList.toggle('picked', o === b)); loose?.remove(); loose = null; };
  const join = (to: HTMLButtonElement) => {
    if (!picked || to.disabled) return;
    if (picked.dataset.c !== to.dataset.c) { flash(to.parentElement!); pick(null); return; }
    const p = to.getBoundingClientRect(), from = picked;
    pick(null);
    svg.append(line(from, svg.getBoundingClientRect().right, p.top + p.height / 2));
    from.disabled = to.disabled = true;
    if (++joined === 4) done();
  };
  left.forEach((b) => {
    b.addEventListener('pointerdown', (e) => { if (!b.disabled) { pick(b); b.setPointerCapture(e.pointerId); } });
    b.addEventListener('pointermove', (e) => { if (picked === b && b.hasPointerCapture(e.pointerId)) { loose?.remove(); svg.append(loose = line(b, e.clientX, e.clientY)); } });
    b.addEventListener('pointerup', (e) => {
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLButtonElement>('.to');
      loose?.remove(); loose = null;
      if (over) join(over);
    });
    b.addEventListener('click', (e) => { if (!e.detail && !b.disabled) pick(b); }); // keyboard
  });
  right.forEach((b) => b.addEventListener('click', () => join(b)));
  return { hint: tr('একই রঙের তার জোড়া দাও: টেনে নাও, অথবা দুটোতে পরপর চাপো।', 'Join wires of the same colour: drag, or press one and then the other.') };
};

const order: Game = (box, done) => {
  const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8]), root = el('div', 'books'), tints = ['#a8512f', '#2f6f8b', '#4b7a3a', '#8a5a9c'];
  let next = 1;
  root.append(...nums.map((n) => {
    const b = button('', num(n));
    b.style.background = tints[n % 4];
    b.addEventListener('click', () => {
      if (n !== next) { flash(b); next = 1; for (const o of root.children) (o as HTMLButtonElement).disabled = false; return; }
      b.disabled = true;
      if (++next > 8) done();
    });
    return b;
  }));
  box.append(root);
  return { hint: tr('১ থেকে ৮ পর্যন্ত পরপর চাপো। ভুল হলে আবার শুরু।', 'Press 1 to 8 in order. A mistake starts you over.') };
};

const fill: Game = (box, done) => {
  const root = el('div', 'fill'), tube = el('div', 'tube'), water = el('i'), mark = el('b'), b = button('', tr('চেপে ধরে রাখো', 'Hold down'));
  const goal = 0.62 + Math.random() * 0.2;
  let level = 0, open = false, stopped = false;
  mark.style.bottom = `${goal * 100}%`;
  tube.append(water, mark); root.append(tube, b); box.append(root);
  const release = () => {
    if (!open || stopped) return;
    open = false;
    if (level >= goal && level <= goal + 0.12) { stopped = true; done(); }
  };
  b.addEventListener('pointerdown', (e) => { open = true; b.setPointerCapture(e.pointerId); });
  b.addEventListener('pointerup', release); b.addEventListener('pointercancel', release);
  b.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); open = true; } });
  b.addEventListener('keyup', release); b.addEventListener('blur', release);
  const stop = loop((dt) => {
    if (stopped) return;
    level = Math.max(0, level + dt * (open ? 0.27 : -0.5));
    if (level > 1) { level = 0; open = false; flash(tube); }
    water.style.height = `${level * 100}%`;
  });
  return { hint: tr('বাটন চেপে ধরো। পানি সবুজ দাগের মধ্যে এলে ছেড়ে দাও।', 'Hold the button. Let go when the water is in the green band.'), stop };
};

const aim: Game = (box, done) => {
  const root = el('div', 'aim'), bar = el('div', 'bar'), zone = el('b'), needle = el('i'), score = el('p', '', num('0 / 3')), b = button('', tr('থামাও', 'Stop'));
  let t = Math.random(), hits = 0, at = 0;
  const move = () => { at = 0.08 + Math.random() * 0.64; zone.style.left = `${at * 100}%`; };
  move();
  bar.append(zone, needle); root.append(bar, score, b); box.append(root);
  const where = () => 1 - Math.abs((t % 2) - 1);
  b.addEventListener('click', () => {
    if (hits >= 3) return;
    const x = where();
    if (x < at || x > at + 0.2) { flash(bar); return; }
    score.textContent = `${++hits} / 3`;
    if (hits === 3) done(); else move();
  });
  const stop = loop((dt) => { if (hits < 3) t += dt * (0.75 + hits * 0.15); needle.style.left = `${where() * 100}%`; });
  return { hint: tr('কাঁটা সবুজ ঘরে থাকলে "থামাও" চাপো। ৩ বার।', 'Press "Stop" while the needle is in the green. 3 times.'), stop };
};

const clean: Game = (box, done) => {
  const root = el('div', 'clean');
  let left = 12;
  const wipe = (d: Element | null) => {
    if (!(d instanceof HTMLButtonElement) || d.parentElement !== root || d.disabled) return;
    const n = Number(d.dataset.n) - 1;
    d.dataset.n = String(n); d.style.opacity = String(0.35 + n * 0.3);
    if (n <= 0) { d.disabled = true; if (!--left) done(); }
  };
  for (let i = 0; i < 12; i++) {
    const d = button(); d.dataset.n = '2'; d.setAttribute('aria-label', tr(`ময়লা ${num(i + 1)}`, `Dirt ${i + 1}`));
    d.style.left = `${(i % 4) * 24 + 4 + Math.random() * 9}%`; d.style.top = `${Math.floor(i / 4) * 31 + 4 + Math.random() * 10}%`;
    d.addEventListener('click', (e) => { if (!e.detail) wipe(d); }); // keyboard
    root.append(d);
  }
  let last: Element | null = null, px = 0, py = 0;
  const rub = (e: PointerEvent) => { // also what lies between two events of a fast finger
    const n = Math.ceil(Math.hypot(e.clientX - px, e.clientY - py) / 8) || 1;
    for (let i = 1; i <= n; i++) {
      const over = document.elementFromPoint(px + ((e.clientX - px) * i) / n, py + ((e.clientY - py) * i) / n);
      if (over !== last) wipe(last = over);
    }
    px = e.clientX; py = e.clientY;
  };
  root.addEventListener('pointerdown', (e) => { last = null; px = e.clientX; py = e.clientY; root.setPointerCapture(e.pointerId); rub(e); });
  root.addEventListener('pointermove', (e) => { if (root.hasPointerCapture(e.pointerId)) rub(e); });
  box.append(root);
  return { hint: tr('ময়লার ওপর ঘষো। প্রতিটা দাগ দুবার মুছতে হবে।', 'Rub the dirt. Every spot needs two wipes.') };
};

const code: Game = (box, done) => {
  const goal = Array.from({ length: 5 }, () => Math.floor(Math.random() * 10)).join(''), root = el('div', 'code');
  const paper = el('p', 'paper', goal), typed = el('p', 'typed', '_____'), keys = el('div', 'keys');
  let text = '';
  const press = (k: string) => {
    if (text === goal) return;
    text = k === '←' ? text.slice(0, -1) : text + k;
    if (text.length === 5 && text !== goal) { flash(typed); text = ''; }
    typed.textContent = text.padEnd(5, '_');
    if (text === goal) done();
  };
  for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '←', '0']) {
    const b = button('', k);
    if (k === '←') b.setAttribute('aria-label', tr('মোছো', 'Delete'));
    b.addEventListener('click', () => press(k)); keys.append(b);
  }
  const key = (e: KeyboardEvent) => { if (/^\d$/.test(e.key) && !e.repeat) press(e.key); else if (e.key === 'Backspace') press('←'); };
  addEventListener('keydown', key);
  root.append(paper, typed, keys); box.append(root);
  return { hint: tr('কাগজের কোডটা কিপ্যাডে চাপো।', 'Type the code from the paper on the keypad.'), stop: () => removeEventListener('keydown', key) };
};

export const GAMES: Record<TaskKind, Game> = { wires, order, fill, aim, clean, code };
