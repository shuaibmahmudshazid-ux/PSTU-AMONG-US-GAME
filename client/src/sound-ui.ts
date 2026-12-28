import type { Net } from './net.ts';
import { onLang, tr } from './lang.ts';
import { sound } from './sound.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Full screen, where the browser can do it (iPhones cannot). */
function fullScreen() {
  const buttons = ['full', 'full-home'].map((id) => $(id));
  if (!document.fullscreenEnabled) { for (const b of buttons) b.hidden = true; return; }
  const show = () => { $('full').textContent = document.fullscreenElement ? tr('ফুলস্ক্রিন বন্ধ করো', 'Leave full screen') : tr('ফুলস্ক্রিন করো', 'Full screen'); };
  for (const b of buttons) b.addEventListener('click', () => {
    (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {});
  });
  document.addEventListener('fullscreenchange', show); onLang(show); show();
}

/** The windows for sound and for the other settings. In a room both are part of the voice window. */
export class SoundUi {
  constructor() {
    const windows = ['sound', 'options'].map((n) => ({ box: $(`${n}-box`), panel: $(`${n}-panel`), name: n })), close = () => { for (const w of windows) w.panel.hidden = true; };
    for (const { box, panel, name } of windows) {
      for (const at of ['home', 'solo']) $(`${name}-${at}`).addEventListener('click', () => { const open = panel.hidden; close(); panel.append(box); panel.hidden = !open; });
      $(`${name}-close`).addEventListener('click', close);
    }
    $('voice-more').addEventListener('click', () => { close(); for (const { box } of windows) $('voice-panel').insertBefore(box, $('voice-list')); });
    addEventListener('keydown', (e) => { if (e.code === 'Escape') close(); });
    const music = $<HTMLInputElement>('sound-music'), effects = $<HTMLInputElement>('sound-effects'), on = $<HTMLInputElement>('sound-on');
    const show = () => {
      const s = sound.settings;
      music.value = String(Math.round(s.music * 100)); effects.value = String(Math.round(s.effects * 100)); on.checked = s.on;
      music.disabled = effects.disabled = !s.on;
      for (const b of ['sound-home', 'sound-solo']) $(b).classList.toggle('off', !s.on || !(s.music || s.effects));
    };
    music.addEventListener('input', () => { sound.set({ music: Number(music.value) / 100 }); show(); });
    effects.addEventListener('input', () => { sound.set({ effects: Number(effects.value) / 100 }); show(); });
    effects.addEventListener('change', () => sound.play('task')); // hear the new volume
    on.addEventListener('change', () => { sound.set({ on: on.checked }); show(); });
    for (const e of [music, effects, on]) e.addEventListener('change', () => e.blur()); // the keys walk again
    addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest('button') : null;
      if (b && b.id !== 'jump' && b.id !== 'kill') sound.play('click');
    });
    show(); fullScreen();
  }
}

/** Turns what the server tells into sounds. Nothing here may tell a player more than the screen does. */
export class SoundEvents {
  private phase = ''; private count = -1; private people = 0; private voted = 0; private role = false;
  private walked = 0; private flying = false;

  constructor(private net: Net) {}

  /** After every state from the server. */
  receive() {
    const { net } = this, s = net.state, phase = net.room && s?.players ? s.phase : '';
    const people = phase ? net.players.size : 0, voted = phase === 'vote' ? [...net.players.values()].filter((p) => p.voted).length : 0;
    if (phase !== this.phase) {
      if (phase === 'playing' && this.phase === 'countdown') sound.play('go');
      if (phase === 'talk') sound.play(s!.found ? 'body' : 'alarm');
      if (phase === 'vote') sound.play('vote');
      if (phase === 'result' && s!.out) sound.play('out');
      if (phase === 'ended') sound.play((s!.winner === 'crew') !== !!net.role?.impostor ? 'win' : 'lose');
      if (!['playing', 'talk', 'vote', 'result', 'ended'].includes(phase)) this.role = false;
    } else {
      if (phase === 'lobby' && people !== this.people) sound.play(people > this.people ? 'join' : 'leave');
      if (voted > this.voted) sound.play('voted');
      if (s?.countdown !== this.count && (phase === 'countdown' || (phase === 'vote' && s!.countdown > 0 && s!.countdown <= 10))) sound.play('tick');
    }
    if (phase === 'playing' && net.role && !this.role) { this.role = true; const kind = net.role.impostor ? 'impostor' : 'crew'; setTimeout(() => sound.play(kind), 450); }
    this.phase = phase; this.count = s?.countdown ?? -1; this.people = people; this.voted = voted;
  }

  /** Every frame. speed in m/s, air = height of the feet above the ground. */
  update(dt: number, speed: number, air: number, still: boolean, talking: boolean) {
    const { phase } = this;
    sound.setMood(phase === 'talk' || phase === 'vote' ? 'meeting' : phase === 'playing' ? 'tense' : phase === 'result' || phase === 'ended' ? '' : 'calm');
    sound.duck(talking);
    if (still) { this.walked = 0; this.flying = false; return; }
    const flying = air > 0.08;
    if (flying !== this.flying) { sound.play(flying ? 'jump' : 'land'); this.flying = flying; this.walked = 0; }
    if (flying || speed < 0.8) return;
    this.walked += speed * dt;
    if (this.walked > 0.9 + speed * 0.12) { this.walked = 0; sound.play('step'); }
  }
}
