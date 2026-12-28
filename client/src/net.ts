import { tr } from './lang.ts';
import { Client, type Room } from '@colyseus/sdk';
import { DEFAULT_PORT, type Phase, WALKING } from '../../shared/game.ts';
import type { Chat, Role, Winner } from '../../shared/rules.ts';
import { type Body, KEY_JUMP, KEY_RUN, place, Predictor, TICK } from '../../shared/physics.ts';
import type { Input } from './input.ts';
import type { Letter, VoiceState } from '../../shared/voice.ts';
import type { CollisionWorld } from '../../shared/collision.ts';
import { ZONE_BY_ID } from '../../shared/zones.ts';

export interface NetPlayer extends Body { name: string; color: number; look: number; online: boolean; alive: boolean; voted: boolean; heading: number; seq: number }
interface Corpse { x: number; y: number; z: number; heading: number; color: number; look: number }
interface NetState {
  zone: string; pick: string; voteTime: number; killTime: number;
  phase: Phase; countdown: number; host: string; players: Map<string, NetPlayer>; corpses: Map<string, Corpse>;
  caller: string; found: string; votes: Map<string, string>; out: string; outImpostor: boolean; tasksDone: number; tasksTotal: number; winner: Winner; impostors: Iterable<string>;
}

const HOSTED = String(import.meta.env.VITE_SERVER_URL ?? '').trim().replace(/^http/, 'ws').replace(/\/+$/, '');
const URL_ = HOSTED || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:${DEFAULT_PORT}`;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const TOKEN = 'pstu-rejoin'; // lets a reloaded page back into its game

/** Render's proxy replaces the text of this answer, but keeps its number: 525, the framework's AUTH_FAILED. */
const needsLogin = (e: any) => e?.message === 'login needed' || [e?.code, e?.status, e?.statusCode].includes(525);
const explain = (e: unknown) => {
  const { code, message = '' } = (e ?? {}) as { code?: number; message?: string };
  if (needsLogin(e)) return tr('আগে Google দিয়ে লগইন করো।', 'Sign in with Google first.');
  if (message === 'same account') return tr('এই Google অ্যাকাউন্ট দিয়ে একজন আগেই রুমে আছে।', 'This Google account is already in the room.');
  if (/not found|no rooms|invalid room/i.test(message)) return tr('এই কোডে কোনো রুম নেই।', 'There is no room with this code.');
  if (/locked|full|already/i.test(message)) return tr('রুম ভর্তি, নয়তো খেলা শুরু হয়ে গেছে।', 'The room is full, or the game has already started.');
  return code && code >= 400 && code < 600 ? tr('রুমে ঢোকা গেল না।', 'Could not enter the room.') : tr('সার্ভারের সাথে যোগাযোগ করা যাচ্ছে না।', 'Cannot reach the server.');
};

/** The connection to one room. Own movement is predicted; the others are read from `state`. */
export class Net {
  room: Room<any, NetState> | null = null;
  lost = false;                       // line broken, trying again
  waking = false;                     // a free server sleeps when nobody plays; it needs about a minute
  error = '';
  role: Role | null = null;           // only the own role is known
  private fence = '';                 // zone the own movement is kept in
  private callAt = 0;
  private killAt = 0;
  onChat = (_c: Chat) => {};
  onKilled = (_by: string) => {};
  onVoice = (_s: VoiceState) => {};
  onSignal = (_l: Letter) => {};
  token = async () => '';             // proof of the Google login, '' without
  onLogin = () => {};                 // the server wants a new login
  onChange = () => {};                // room, phase or players may have changed
  onSnap = (_heading: number) => {};  // the server moved us (start or end of a game)
  readonly me: Predictor;
  private prev = { x: 0, y: 0, z: 0 };
  private slip = { x: 0, z: 0 };      // correction still being smoothed away
  private spare = 0;

  constructor(private world: CollisionWorld) { this.me = new Predictor(world); void this.wake(); } // already while the name is typed

  private async wake() {
    if (!HOSTED) return;
    const end = performance.now() + 100_000, slow = setTimeout(() => { this.waking = true; this.onChange(); }, 2500);
    while (performance.now() < end) {
      try { if ((await fetch(HOSTED.replace(/^ws/, 'http'), { cache: 'no-store', signal: AbortSignal.timeout(75_000) })).ok) break; } catch { /* not yet */ }
      await wait(2000);
    }
    clearTimeout(slow); this.waking = false; this.onChange();
  }

  get id() { return this.room?.sessionId ?? ''; }
  get state() { return this.room?.state; }
  get players(): Map<string, NetPlayer> { return this.state?.players ?? new Map(); }
  /** Where the game is played: known from the countdown on. */
  get zone() { return this.room ? ZONE_BY_ID.get(this.state?.zone ?? '') : undefined; }
  get alive() { return this.players.get(this.id)?.alive !== false; }
  get inTour() { return !!this.room && this.state?.phase === 'tour'; }
  get inGame() { return !!this.room && !!this.state?.phase && !['lobby', 'tour', 'countdown', 'ended'].includes(this.state.phase); }
  /** While a game is played its things stand on the campus: task stands and meeting tables. */
  get props() { return !!this.fence; }
  /** Exploring, alone or together: a click on the map takes the player there. */
  get exploring() { return !this.room || this.inTour; }
  /** Meetings and the end screen: nobody walks. */
  get still() { return !!this.room && !!this.state?.phase && !WALKING.includes(this.state.phase); }
  /** Seconds until the next kill is possible. */
  get callIn() { return Math.max(0, (this.callAt - performance.now()) / 1000); }
  get killIn() { return Math.max(0, (this.killAt - performance.now()) / 1000); }
  get isHost() { return !!this.room && this.state?.host === this.id; }

  create(name: string, look: number) { return this.enter((c) => c.create('campus', { name, look })); }
  createTour(name: string, look: number) { return this.enter((c) => c.create('campus', { name, look, mode: 'tour' })); }
  join(code: string, name: string, look: number) { return this.enter((c) => c.joinById(code, { name, look })); }
  async rejoin() {
    const token = sessionStorage.getItem(TOKEN);
    return !!token && this.enter((c) => c.reconnect(token), true);
  }

  private async enter(open: (c: Client) => Promise<Room<any, any>>, quiet = false): Promise<boolean> {
    this.error = '';
    try {
      await this.wake();
      const client = new Client(URL_);
      client.auth.token = await this.token();
      const room = await open(client);
      let placed = false;
      this.me.reset(); this.role = null;
      this.room = room; this.lost = false;
      const save = () => sessionStorage.setItem(TOKEN, room.reconnectionToken);
      save();
      room.onMessage('role', (r: Role) => { this.role = r; this.killAt = performance.now() + r.cooldown * 1000; this.callAt = performance.now() + r.callIn * 1000; this.onChange(); });
      room.onMessage('killed', (by: string) => this.onKilled(by));
      room.onMessage('chat', (c: Chat) => this.onChat(c));
      room.onMessage('voice', (s: VoiceState) => { if (this.room === room) this.onVoice(s); });
      room.onMessage('signal', (l: Letter) => { if (this.room === room) this.onSignal(l); });
      room.send('sync');
      room.onStateChange((s: NetState) => {
        if (s.phase === 'lobby') this.role = null;
        this.fit(s);
        const p = s.players.get(room.sessionId);
        if (p) {
          const { x, z } = this.me, off = this.me.confirm(p);
          if (!placed || off > 3) {
            placed = true;
            this.settle();
            this.onSnap(p.heading);
          } else if (off > 0.001) {
            this.slip.x += x - this.me.x; this.slip.z += z - this.me.z;
            this.prev.x += this.me.x - x; this.prev.z += this.me.z - z;
          }
        }
        this.onChange();
      });
      room.onDrop(() => { this.lost = true; this.onChange(); });
      // The new token is only there after this call, and a later page reload needs it.
      room.onReconnect(() => { this.lost = false; queueMicrotask(save); this.onChange(); });
      room.onLeave((code) => {
        if (this.room !== room) return;
        this.room = null; this.lost = false; this.fit();
        sessionStorage.removeItem(TOKEN);
        if (code !== 4000) this.error = tr('সংযোগ চলে গেছে।', 'The connection was lost.');
        this.onChange();
      });
      this.onChange();
      return true;
    } catch (e) {
      sessionStorage.removeItem(TOKEN);
      if (!quiet) this.error = explain(e);
      if (needsLogin(e)) this.onLogin();
      this.onChange();
      return false;
    }
  }

  /** During a game the same fence as on the server. */
  private fit(s?: NetState) {
    const zone = s && !['lobby', 'tour', 'countdown'].includes(s.phase) ? ZONE_BY_ID.get(s.zone) : undefined, id = zone?.id ?? '';
    if (id === this.fence) return;
    this.fence = id; this.me.world = zone ? this.world.fenced(zone.rect) : this.world;
  }

  leave() {
    const room = this.room;
    this.room = null; this.fit(); sessionStorage.removeItem(TOKEN);
    room?.leave();
    this.onChange();
  }
  send(type: 'start' | 'set' | 'stop' | 'color' | 'look' | 'kill' | 'report' | 'vote' | 'chat' | 'task' | 'done' | 'call' | 'voice' | 'signal' | 'teleport', value?: unknown) { if (!this.lost) this.room?.send(type, value); }

  /** Puts the player somewhere at once. Only when alone: in a room the server decides. */
  put(at: [number, number]) { place(this.me, at); this.settle(); }
  private settle() {
    const { x, y, z } = this.me;
    this.prev = { x, y, z }; this.slip = { x: 0, z: 0 };
  }

  /** Takes fixed movement steps, online or alone, and returns the smooth position [x, y, z] to draw. */
  move(dt: number, input: Input): [number, number, number] {
    const { me, prev, slip } = this, [dx, dz] = input.direction();
    this.spare = Math.min(this.spare + dt, TICK * 5);
    while (this.spare >= TICK) {
      this.spare -= TICK;
      prev.x = me.x; prev.y = me.y; prev.z = me.z;
      const jump = input.jumping;
      if (this.lost || this.still || (!dx && !dz && !jump && me.resting)) continue;
      const step = me.step(dx, dz, (input.running ? KEY_RUN : 0) | (jump ? KEY_JUMP : 0), !!this.room);
      this.room?.send('step', step);
      if (jump && me.vy > 0) input.jumped();
    }
    const k = this.spare / TICK, fade = Math.exp(-10 * dt);
    slip.x *= fade; slip.z *= fade;
    return [prev.x + (me.x - prev.x) * k + slip.x, prev.y + (me.y - prev.y) * k, prev.z + (me.z - prev.z) * k + slip.z];
  }
}
