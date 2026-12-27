// Sound effects and music, all made here from tones and noise: no files to load and nobody's copyright.
export type Effect = 'click' | 'step' | 'jump' | 'land' | 'join' | 'leave' | 'tick' | 'go' | 'crew' | 'impostor' | 'kill' | 'killed'
  | 'alarm' | 'body' | 'vote' | 'voted' | 'out' | 'chat' | 'task' | 'wrong' | 'win' | 'lose';
export type Mood = '' | 'calm' | 'tense' | 'meeting';
export interface SoundSettings { music: number; effects: number; on: boolean } // volumes 0..1

const KEY = 'pstu-sound', note = (n: number) => 440 * 2 ** ((n - 69) / 12); // MIDI number -> Hz
const unit = (v: unknown, or: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : or);
interface Tone { at?: number; dur: number; gain: number; type?: OscillatorType; to?: number; attack?: number; out?: AudioNode }
interface Hiss { at?: number; dur: number; gain: number; freq: number; to?: number; q?: number; kind?: BiquadFilterType; out?: AudioNode }

/** Chords as MIDI numbers, one per bar; `melody` are the notes that fit over all of them. */
const TUNES = {
  calm: { beat: 0.36, chords: [[48, 64, 67, 71], [45, 60, 64, 67], [41, 60, 65, 69], [43, 59, 62, 67]], melody: [72, 74, 76, 79, 81, 84], play: 0.42, level: 0.9 },
  tense: { beat: 0.55, chords: [[38, 57, 62, 65], [38, 57, 62, 65], [34, 58, 62, 65], [33, 57, 61, 64]], melody: [69, 70, 74, 77], play: 0.12, level: 0.85 },
  meeting: { beat: 0.3, chords: [[40, 59, 64], [40, 59, 64], [36, 60, 64], [35, 59, 63]], melody: [71, 76], play: 0.05, level: 0.45 },
};

class Sound {
  settings: SoundSettings = { music: 0.5, effects: 0.8, on: true };
  private ctx?: AudioContext;
  private effects!: GainNode;
  private music!: GainNode;
  private echo!: DelayNode;
  private noise!: AudioBuffer;
  private mood: Mood = '';
  private track?: GainNode;   // of the running mood, so one fades into the next
  private step = 0;           // eighth notes since the mood began
  private nextAt = 0;
  private quiet = false;
  private lastAt = new Map<Effect, number>();

  constructor() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      this.settings = { music: unit(v.music, 0.5), effects: unit(v.effects, 0.8), on: v.on !== false };
    } catch { /* keep the defaults */ }
    // Browsers allow sound only after the first touch or key; phones stop it again after a call.
    for (const e of ['pointerdown', 'touchend', 'keydown']) addEventListener(e, () => this.wake(), { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => this.levels(0.1));
    setInterval(() => this.compose(), 100);
  }

  private wake() {
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') return;
      const c = this.ctx = new AudioContext(), soft = c.createDynamicsCompressor(), back = c.createGain();
      soft.threshold.value = -14; soft.ratio.value = 6; soft.connect(c.destination);
      this.effects = c.createGain(); this.effects.connect(soft);
      this.music = c.createGain(); this.music.connect(soft);
      this.echo = c.createDelay(1); this.echo.delayTime.value = 0.33; back.gain.value = 0.32;
      this.echo.connect(back).connect(this.echo); back.connect(this.music);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.levels(0);
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  set(change: Partial<SoundSettings>) {
    Object.assign(this.settings, change);
    localStorage.setItem(KEY, JSON.stringify(this.settings));
    this.levels(0.05);
  }
  /** Music steps back while somebody talks. */
  duck(on: boolean) { if (on !== this.quiet) { this.quiet = on; this.levels(on ? 0.08 : 0.6); } }

  private levels(time: number) {
    if (!this.ctx) return;
    const { on, music, effects } = this.settings, t = this.ctx.currentTime;
    const to = (g: GainNode, v: number) => { if (time) g.gain.setTargetAtTime(v, t, time); else g.gain.value = v; };
    to(this.effects, on ? effects ** 2 : 0);
    to(this.music, on && !document.hidden ? music ** 2 * (this.quiet ? 0.2 : 1) * 2.2 : 0);
  }

  private tone(freq: number, { at = 0, dur, gain, type = 'sine', to, attack = 0.005, out = this.effects }: Tone) {
    const c = this.ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  private hiss({ at = 0, dur, gain, freq, to, q = 1, kind = 'bandpass', out = this.effects }: Hiss) {
    const c = this.ctx!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.9); s.stop(t + dur + 0.02);
  }
  private run(notes: number[], gap: number, o: Tone) { notes.forEach((n, i) => this.tone(note(n), { ...o, at: (o.at ?? 0) + i * gap })); }

  play(e: Effect) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.settings.on || !this.settings.effects) return;
    const now = this.ctx.currentTime;
    if (now - (this.lastAt.get(e) ?? -1) < 0.05) return; // the same sound twice at once is only louder
    this.lastAt.set(e, now);
    if (e === 'step') this.footstep(); else this[e]();
  }
  private click() { this.tone(620, { dur: 0.06, gain: 0.16, type: 'triangle', to: 420 }); }
  private footstep() { this.hiss({ dur: 0.07, gain: 0.32, freq: 380 + Math.random() * 260, to: 180, q: 0.8 }); this.tone(95, { dur: 0.05, gain: 0.12, to: 60 }); }
  private jump() { this.tone(230, { dur: 0.17, gain: 0.2, type: 'triangle', to: 520 }); }
  private land() { this.tone(130, { dur: 0.12, gain: 0.32, to: 55 }); this.hiss({ dur: 0.1, gain: 0.3, freq: 500, to: 150 }); }
  private join() { this.run([67, 74], 0.08, { dur: 0.16, gain: 0.2, type: 'triangle' }); }
  private leave() { this.run([69, 62], 0.09, { dur: 0.16, gain: 0.18, type: 'triangle' }); }
  private tick() { this.tone(1150, { dur: 0.05, gain: 0.2, type: 'square', to: 900 }); }
  private go() { this.run([60, 67, 72], 0.09, { dur: 0.35, gain: 0.2, type: 'triangle' }); }
  private crew() { this.run([60, 64, 67, 72], 0.13, { dur: 0.75, gain: 0.2, type: 'triangle' }); }
  private impostor() {
    this.run([50, 53, 49], 0.34, { dur: 0.9, gain: 0.17, type: 'sawtooth', attack: 0.03 });
    this.tone(55, { dur: 1.9, gain: 0.4, to: 38, attack: 0.05 });
  }
  private kill() { this.hiss({ dur: 0.16, gain: 0.6, freq: 3200, to: 500 }); this.tone(170, { at: 0.06, dur: 0.3, gain: 0.5, to: 42 }); }
  private killed() {
    this.kill(); this.run([62, 58, 55, 50], 0.17, { at: 0.2, dur: 0.6, gain: 0.17, type: 'sawtooth' });
    this.tone(70, { at: 0.2, dur: 1.3, gain: 0.4, to: 32 });
  }
  private alarm() { for (let i = 0; i < 6; i++) this.tone(i % 2 ? 590 : 790, { at: i * 0.17, dur: 0.17, gain: 0.17, type: 'square' }); }
  private body() {
    this.tone(82, { dur: 1.1, gain: 0.5, to: 40 }); this.hiss({ dur: 0.5, gain: 0.35, freq: 1400, to: 250 });
    this.run([75, 74, 69], 0.2, { at: 0.1, dur: 0.6, gain: 0.16, type: 'sawtooth' });
  }
  private vote() { this.run([72, 76], 0.12, { dur: 0.3, gain: 0.18, type: 'triangle' }); }
  private voted() { this.tone(880, { dur: 0.09, gain: 0.13, type: 'triangle' }); }
  private out() { this.tone(500, { dur: 1.1, gain: 0.22, type: 'triangle', to: 70 }); this.hiss({ dur: 1, gain: 0.2, freq: 1600, to: 200 }); }
  private chat() { this.tone(980, { dur: 0.07, gain: 0.09, to: 1250 }); }
  private task() { this.run([72, 76, 79, 84], 0.075, { dur: 0.32, gain: 0.17, type: 'triangle' }); }
  private wrong() { this.run([46, 45], 0.1, { dur: 0.16, gain: 0.13, type: 'square' }); }
  private win() { this.run([60, 64, 67, 72, 67, 72, 76], 0.14, { dur: 0.55, gain: 0.19, type: 'triangle' }); this.run([48, 52, 55], 0, { at: 0.84, dur: 1.4, gain: 0.12, type: 'triangle' }); }
  private lose() { this.run([64, 63, 60, 55, 51], 0.22, { dur: 0.75, gain: 0.17, type: 'triangle' }); this.tone(65, { at: 0.8, dur: 1.4, gain: 0.35, to: 41 }); }

  setMood(mood: Mood) {
    if (mood === this.mood) return;
    this.mood = mood; this.step = 0; this.nextAt = 0;
    if (this.track && this.ctx) {
      const old = this.track; this.track = undefined;
      old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4); setTimeout(() => old.disconnect(), 5000);
    }
  }

  /** Writes the next moments of music a little ahead of time. */
  private compose() {
    const c = this.ctx, { mood } = this;
    if (!c || c.state !== 'running' || !mood || document.hidden || !this.settings.on || !this.settings.music) { this.nextAt = 0; return; }
    const tune = TUNES[mood];
    if (!this.track) {
      this.track = c.createGain(); this.track.gain.value = 0; this.track.gain.setTargetAtTime(tune.level, c.currentTime, 0.8);
      this.track.connect(this.music); this.track.connect(this.echo);
    }
    if (this.nextAt < c.currentTime) this.nextAt = c.currentTime + 0.1;
    for (; this.nextAt < c.currentTime + 0.35; this.nextAt += tune.beat, this.step++) {
      const at = this.nextAt - c.currentTime, i = this.step % 8, bar = Math.floor(this.step / 8), chord = tune.chords[bar % 4], out = this.track, long = tune.beat * 8;
      if (!i) for (const n of chord.slice(1)) this.tone(note(n), { at, dur: long * 1.15, gain: 0.045, type: 'triangle', attack: long * 0.3, out });
      if (mood === 'calm') {
        if (i % 4 === 0) this.tone(note(chord[0]), { at, dur: tune.beat * 3.4, gain: 0.17, out });
        if (i % 2) this.tone(note(chord[1 + ((i >> 1) % 3)] + 12), { at, dur: 0.5, gain: 0.045, type: 'triangle', out });
      } else if (mood === 'tense') {
        if (!i) this.tone(note(chord[0]), { at, dur: long, gain: 0.2, attack: 0.5, out });
        if (i % 4 === 0) for (const d of [0, 0.24]) this.tone(62, { at: at + d, dur: 0.2, gain: d ? 0.16 : 0.24, to: 40, out }); // a heartbeat
      } else {
        this.tone(note(chord[0]), { at, dur: 0.18, gain: i % 4 ? 0.09 : 0.17, type: 'triangle', out });
        if (i % 2) this.hiss({ at, dur: 0.03, gain: 0.05, freq: 6000, kind: 'highpass', out });
      }
      if (Math.random() < tune.play) this.tone(note(tune.melody[Math.floor(Math.random() * tune.melody.length)]), { at, dur: 0.9, gain: 0.07, out });
    }
  }
}

export const sound = new Sound();
