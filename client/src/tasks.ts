import * as THREE from 'three';
import { TASK_BY_ID, TASK_RANGE, TASK_SECONDS, TASKS, type Task } from '../../shared/tasks.ts';
import { lang, num, onLang, say, tr } from './lang.ts';
import type { Lobby } from './lobby.ts';
import type { Net } from './net.ts';
import { Painter } from './paint.ts';
import { sound } from './sound.ts';
import { GAMES } from './task-games.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const YELLOW = 0xffc93c, SCREEN = { wires: 0xe2453c, order: 0xb87a4a, fill: 0x3f8ef0, aim: 0x3fb86a, clean: 0x7fd0c0, code: 0xd9e2e6 };

/** Task boxes on the campus, the list, and the window with the little game. */
export class Tasks {
  private marks = new Map<string, THREE.Object3D>();
  private practice = new Set<string>(); // done while alone
  private near: Task | null = null;
  private open: Task | null = null;
  private stopGame?: () => void;
  private openedAt = 0;
  private solved = false;
  private timers: number[] = [];
  private shown = '';
  private age = 0;

  constructor(scene: THREE.Scene, private net: Net, private lobby: Lobby) {
    const p = new Painter();
    for (const t of TASKS) { // a small yellow stand with a slanted screen
      p.at(t.at[0], t.at[1], t.a);
      p.box([-0.32, 0.32], [0, 0.08], [-0.25, 0.25], 0x3a4247);
      p.box([-0.09, 0.09], [0.08, 0.95], [-0.12, 0.06], 0x59646a);
      p.box([-0.34, 0.34], [0.9, 1.45], [-0.14, 0.08], YELLOW);
      p.box([-0.27, 0.27], [0.99, 1.37], [0.08, 0.1], 0x14262e);
      p.box([-0.2, 0.2], [1.06, 1.3], [0.1, 0.11], SCREEN[t.kind]);
    }
    const boxes = p.mesh(); boxes.receiveShadow = true;
    const sign = new Painter(); // floating "!"
    sign.box([-0.09, 0.09], [0.32, 0.95], [-0.05, 0.05], YELLOW); sign.box([-0.09, 0.09], [0.05, 0.2], [-0.05, 0.05], YELLOW);
    const mark = sign.mesh();
    (mark.material as THREE.MeshLambertMaterial).emissive.set(0x7a5200);
    for (const t of TASKS) {
      const m = mark.clone(); m.position.set(t.at[0], 1.7, t.at[1]); m.visible = false;
      scene.add(m); this.marks.set(t.id, m);
    }
    scene.add(boxes);
    $('tasks').addEventListener('click', () => { // phones show one task until the box is touched
      const open = $('tasks').classList.toggle('open');
      $('tasks').setAttribute('aria-expanded', String(open));
    });
    onLang(() => this.close()); // the little games are written when they open
    $('use').addEventListener('click', () => this.start());
    $('task-close').addEventListener('click', () => this.close());
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.repeat) return;
      if (e.code === 'KeyE' && !this.open) this.start();
      if (e.code === 'Escape' && this.open) this.close();
    });
  }

  get busy() { return !!this.open; }
  private get playing() { return !!this.net.room && this.net.state?.phase === 'playing' && !!this.net.role; }
  private get list() {
    if (this.playing) return this.net.role!.tasks;
    return this.lobby.solo && !this.net.room ? TASKS.map((t) => ({ id: t.id, done: this.practice.has(t.id) })) : [];
  }
  private get fake() { return this.playing && this.net.role!.impostor; }
  /** Places still to visit, for the map; alone only the nearest of the whole campus. */
  get todo() {
    const { me } = this.net, all = this.list.filter((t) => !t.done).map((t) => TASK_BY_ID.get(t.id)!.at);
    return this.playing ? all : all.sort((a, b) => Math.hypot(a[0] - me.x, a[1] - me.z) - Math.hypot(b[0] - me.x, b[1] - me.z)).slice(0, 6);
  }

  private start() {
    if (!this.near || this.open) return;
    const t = this.open = this.near;
    this.solved = false; this.openedAt = performance.now();
    if (this.net.room) this.net.send('task', t.id);
    $('task-title').textContent = say(t.title); $('task-place').textContent = say(t.place);
    $('task-body').replaceChildren(); $('task-panel').hidden = false; $('reveal').hidden = true;
    const { hint, stop } = GAMES[t.kind]($('task-body'), () => this.finish(t));
    $('task-hint').textContent = hint; this.stopGame = stop;
  }

  private finish(t: Task) {
    if (this.solved || this.open !== t) return;
    this.solved = true; sound.play('task');
    $('task-body').inert = true;
    $('task-hint').textContent = tr('হয়ে গেছে!', 'Done!');
    if (!this.net.room) { this.practice.add(t.id); this.later(() => this.close(), 900); return; }
    // The server wants a little time between start and end; ask again if an answer got lost.
    const wait = Math.max(0, TASK_SECONDS * 1000 + 400 - (performance.now() - this.openedAt));
    for (const extra of [0, 1500, 4000]) this.later(() => this.net.send('done', t.id), wait + extra);
    this.later(() => this.close(), wait + 7000);
  }
  private later(f: () => void, ms: number) { this.timers.push(window.setTimeout(f, ms)); }

  close() {
    this.stopGame?.(); this.stopGame = undefined; this.open = null;
    this.timers.forEach(clearTimeout); this.timers = [];
    $('task-panel').hidden = true; $('task-body').inert = false; $('task-body').replaceChildren();
  }

  /** Every frame. */
  update(dt: number) {
    const { me } = this.net, list = this.list;
    this.age += dt;
    // A meeting, a kill or the end of the game shuts the window; so does the server's yes.
    if (this.open) {
      const mine = list.find((t) => t.id === this.open!.id);
      if (!mine || (this.net.room && mine.done) || Math.hypot(me.x - this.open.at[0], me.z - this.open.at[1]) > TASK_RANGE + 0.5) this.close();
    }
    this.near = null;
    let best = TASK_RANGE;
    const todo = new Set(list.filter((o) => !o.done).map((o) => o.id));
    for (const t of TASKS) {
      const m = this.marks.get(t.id)!, open = todo.has(t.id), d = Math.hypot(me.x - t.at[0], me.z - t.at[1]);
      m.visible = open;
      if (!open) continue;
      m.position.y = 1.7 + Math.sin(this.age * 3) * 0.08; m.rotation.y = this.age * 1.5;
      if (d < best && !this.fake) { best = d; this.near = t; }
    }
    $('use').hidden = !list.length || this.fake; $<HTMLButtonElement>('use').disabled = !this.near || this.busy;
    this.draw(list);
  }

  private draw(list: { id: string; done: boolean }[]) {
    const { me } = this.net, s = this.net.state;
    const rows = list.map((t) => ({ ...TASK_BY_ID.get(t.id)!, done: t.done })).map((t) => ({ ...t, m: Math.round(Math.hypot(me.x - t.at[0], me.z - t.at[1]) / 5) * 5 }));
    const total = this.playing ? s!.tasksTotal : list.length, done = this.playing ? s!.tasksDone : this.practice.size;
    const now = JSON.stringify([lang, rows.map((r) => [r.id, r.done, r.m]), total, done, this.fake]);
    if (now === this.shown) return;
    this.shown = now;
    $('tasks').hidden = !list.length;
    if (!list.length) return;
    rows.sort((a, b) => Number(a.done) - Number(b.done) || a.m - b.m);
    $('tasks-title').textContent = this.playing ? num(tr(`সবার টাস্ক: ${done} / ${total}`, `Everyone's tasks: ${done} / ${total}`)) : num(tr(`অনুশীলন: ${done} / ${total}`, `Practice: ${done} / ${total}`));
    $('tasks-bar').style.width = `${total ? (done / total) * 100 : 0}%`;
    $('tasks-note').hidden = !this.fake;
    $('tasks-list').replaceChildren(...rows.slice(0, 5).map((r) => {
      const li = document.createElement('li'), where = document.createElement('small');
      li.className = r.done ? 'done' : ''; li.textContent = say(r.title);
      where.textContent = r.done ? tr('হয়ে গেছে', 'done') : `${say(r.place)} · ${num(r.m)} ${tr('মি', 'm')}`;
      li.append(where);
      return li;
    }));
  }
}
