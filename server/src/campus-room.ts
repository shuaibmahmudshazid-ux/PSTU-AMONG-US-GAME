import { randomInt } from 'node:crypto';
import { ErrorCode, Room, ServerError, type Client } from '@colyseus/core';
import { schema, t, type SchemaType } from '@colyseus/schema';
import { CollisionWorld } from '../../shared/collision.ts';
import { map } from '../../shared/map.ts';
import {
  cleanName, COLORS, COUNTDOWN, isLook, lobbySpot, MAX_PLAYERS, MIN_PLAYERS, REJOIN_SECONDS, startSpot, WALKING, type Phase,
} from '../../shared/game.ts';
import {
  CALL_RANGE, CALLS_EACH, canReach, cleanChat, impostorCount, isSettings, KILL_RANGE, REPORT_RANGE, SKIP, tally, TIMES, winner, type Chat, type Role, type Winner,
} from '../../shared/rules.ts';
import { TASK_BY_ID, TASK_RANGE, TASK_SECONDS, TASKS, TASKS_EACH } from '../../shared/tasks.ts';
import { type PlayZone, ZONE_BY_ID, ZONES } from '../../shared/zones.ts';
import { type Account, checkLogin } from './login.ts';
import { VoiceDesk } from './voice.ts';
import { atRest, isStep, place, pushApart, simulate, TICK, type Step } from '../../shared/physics.ts';

// Everything here is sent to every player. Who is an impostor, and who voted for whom, must stay out of it
// until everyone may know: those live in `Private` and go to single players as messages.
export const Player = schema({
  name: t.string(), color: t.uint8(), look: t.uint8(), online: t.boolean(), alive: t.boolean(), voted: t.boolean(),
  x: t.float32(), y: t.float32(), z: t.float32(), vx: t.float32(), vy: t.float32(), vz: t.float32(), heading: t.float32(), seq: t.uint32(),
}, 'Player');
export type Player = SchemaType<typeof Player>;
export const Corpse = schema({ x: t.float32(), y: t.float32(), z: t.float32(), heading: t.float32(), color: t.uint8(), look: t.uint8() }, 'Corpse');
export const State = schema({
  zone: t.string(), // where this game is played, '' in the lobby
  pick: t.string(), voteTime: t.uint8(), killTime: t.uint8(), // the host's settings; pick = zone, '' = by chance
  phase: t.string(), countdown: t.uint8(), host: t.string(), players: t.map(Player), corpses: t.map(Corpse),
  caller: t.string(), found: t.string(),          // meeting: who called it, and whose body was found ('' = emergency button)
  votes: t.map('string'), out: t.string(), outImpostor: t.boolean(), // result of a vote: voter -> choice, and who was thrown out
  tasksDone: t.uint8(), tasksTotal: t.uint8(),    // of the whole crew together
  winner: t.string(), impostors: t.array('string'), // filled when the game is over
}, 'State');
export type State = SchemaType<typeof State>;

const world = new CollisionWorld(map); // read-only, shared by all rooms
const fenced = new Map(ZONES.map((z) => [z.id as string, world.fenced(z.rect)]));
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I and O: they look like digits
const codes = new Set<string>();
const MAX_SAVED = 10; // steps that may arrive together after a network hiccup
const HASTE = Number(process.env.HASTE) || 1; // tests run the clocks faster
const EACH = Number(process.env.TASKS) || TASKS_EACH, POOL = process.env.TASK_POOL?.split(','); // for tests, like ZONE

interface Private {
  queue: Step[]; saved: number; quiet: number; // quiet: seconds since the last step
  impostor: boolean; killAt: number; calls: number; vote: string; chatAt: number;
  tasks: Map<string, boolean>; doing: string; doingAt: number; // times are on the room clock, in ms
}

export class CampusRoom extends Room<{ state: State }> {
  maxClients = MAX_PLAYERS;
  maxMessagesPerSecond = 90;
  patchRate = 50;
  private hidden = new Map<string, Private>();
  private accounts = new Map<string, string>(); // Google account -> player
  private waiting = new Map<string, { reject: Function }>(); // lost players who may still come back
  private voice = new VoiceDesk(() => this.clients, { get: (id) => this.state.players.get(id) }, () => this.state.phase as Phase);
  private zone: PlayZone = ZONES[0];
  private played = ''; // the zone of the last game
  private callAt = 0; // no emergency meeting before this time
  private timer?: { clear(): void };

  static async onAuth(token: string) { return checkLogin(token); }

  async onCreate(options?: { mode?: unknown }) {
    let code = '';
    do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (codes.has(code));
    codes.add(code);
    this.roomId = code;
    this.state = new State();
    this.state.phase = (options?.mode === 'tour' ? 'tour' : 'lobby') satisfies Phase; this.state.zone = this.state.pick = '';
    this.state.voteTime = TIMES.vote; this.state.killTime = TIMES.kill;
    this.clearGame();
    await this.setPrivate(true); // joined by code only

    this.onMessage('step', (client: Client, step: unknown) => {
      const p = this.hidden.get(client.sessionId);
      if (p && isStep(step) && p.queue.length < 30) p.queue.push(step);
    });
    this.onMessage('color', (client: Client, color: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p && (this.state.phase === 'lobby' || this.state.phase === 'tour') && Number.isInteger(color) && COLORS[color as number] && this.colorFree(color as number)) p.color = color as number;
    });
    this.onMessage('look', (client: Client, look: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p && (this.state.phase === 'lobby' || this.state.phase === 'tour') && isLook(look)) p.look = look;
    });
    this.onMessage('set', (client: Client, v: unknown) => {
      if (client.sessionId !== this.state.host || this.state.phase !== 'lobby' || !isSettings(v)) return;
      this.state.pick = v.zone; this.state.voteTime = v.vote; this.state.killTime = v.kill;
    });
    this.onMessage('start', (client: Client) => {
      if (client.sessionId === this.state.host && this.state.phase === 'lobby' && this.ready() >= MIN_PLAYERS) this.beginCountdown();
    });
    this.onMessage('stop', (client: Client) => {
      if (client.sessionId !== this.state.host || this.state.phase === 'lobby' || this.state.phase === 'tour') return;
      if (this.state.phase !== 'countdown') [...this.state.players.values()].forEach((p, i) => { place(p, lobbySpot(world, map, i)); p.heading = Math.PI; });
      this.toLobby();
    });
    this.onMessage('teleport', (client: Client, at: unknown) => {
      if (this.state.phase !== 'tour' || !Array.isArray(at) || at.length !== 2) return;
      const [x, z] = at, p = this.state.players.get(client.sessionId), h = this.hidden.get(client.sessionId);
      if (!p || !h || !Number.isFinite(x) || !Number.isFinite(z)) return;
      place(p, world.nearestFree(x, z));
      h.queue = [];
    });
    this.onMessage('sync', (client: Client) => this.sendRole(client)); // asked for after joining and after a page reload
    this.onMessage('kill', (client: Client, target: unknown) => this.kill(client.sessionId, String(target)));
    this.onMessage('report', (client: Client, id: unknown) => this.report(client.sessionId, String(id)));
    this.onMessage('call', (client: Client) => this.call(client.sessionId));
    this.onMessage('vote', (client: Client, choice: unknown) => this.vote(client.sessionId, String(choice)));
    this.onMessage('task', (client: Client, id: unknown) => this.beginTask(client.sessionId, String(id)));
    this.onMessage('done', (client: Client, id: unknown) => this.endTask(client, String(id)));
    this.onMessage('voice', (client: Client, message: unknown) => this.voice.join(client, message));
    this.onMessage('signal', (client: Client, letters: unknown) => this.voice.post(client, letters));
    this.onMessage('chat', (client: Client, text: unknown) => this.chat(client.sessionId, cleanChat(text)));
    this.setSimulationInterval((ms) => this.tick(ms / 1000), TICK * 1000);
  }

  onJoin(client: Client, options?: { name?: unknown; look?: unknown }) {
    const sub = (client.auth as Account | undefined)?.sub, old = sub && this.accounts.get(sub);
    if (old) { // one account, one player; only a lost one makes way
      if (!this.waiting.has(old)) throw new ServerError(ErrorCode.APPLICATION_ERROR, 'same account');
      this.waiting.get(old)!.reject();
    }
    if (sub) this.accounts.set(sub, client.sessionId);
    const p = new Player(), i = this.state.players.size;
    p.name = cleanName(options?.name) || `Player ${i + 1}`;
    p.color = COLORS.findIndex((_, c) => this.colorFree(c));
    p.look = isLook(options?.look) ? options.look : i % 10;
    p.online = p.alive = true; p.voted = false; p.seq = 0; p.heading = Math.PI;
    place(p, lobbySpot(world, map, i));
    this.state.players.set(client.sessionId, p);
    this.hidden.set(client.sessionId, { queue: [], saved: 0, quiet: 0, impostor: false, killAt: 0, calls: 0, vote: '', chatAt: 0, tasks: new Map(), doing: '', doingAt: 0 });
    if (!this.state.host) this.state.host = client.sessionId;
  }

  /** Lost connection: the player stays in the game for a while and may come back. */
  onDrop(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (!p) return; // was refused in onJoin
    p.online = false;
    this.hidden.get(client.sessionId)!.queue = [];
    this.check(client.sessionId);
    const back = this.allowReconnection(client, REJOIN_SECONDS); // onLeave runs when time is up
    this.waiting.set(client.sessionId, back);
    back.catch(() => {});
  }
  onReconnect(client: Client) {
    this.waiting.delete(client.sessionId);
    const p = this.state.players.get(client.sessionId);
    if (p) p.online = true;
    this.sendRole(client);
    if (!this.state.players.get(this.state.host)?.online) this.state.host = client.sessionId;
  }
  onLeave(client: Client) {
    this.waiting.delete(client.sessionId);
    for (const [sub, id] of this.accounts) if (id === client.sessionId) this.accounts.delete(sub);
    this.state.players.delete(client.sessionId);
    this.hidden.delete(client.sessionId);
    this.voice.leave(client.sessionId);
    this.check(client.sessionId);
  }
  onDispose() { codes.delete(this.roomId); }

  private ready() { return [...this.state.players.values()].filter((p) => p.online).length; }
  private colorFree(c: number) { return ![...this.state.players.values()].some((p) => p.color === c); }

  /** After someone went away: new host if needed, and no start with too few players. */
  private check(gone: string) {
    if (this.state.host === gone) {
      const next = [...this.state.players.entries()].find(([, p]) => p.online);
      if (next) this.state.host = next[0]; else if (!this.state.players.size) this.state.host = '';
    }
    if (this.state.phase === 'countdown' && this.ready() < MIN_PLAYERS) this.toLobby();
    if (this.inGame) this.countTasks();
    if (this.state.phase === 'playing') this.finished();
    if (this.state.phase === 'vote') this.allVoted();
  }

  private toLobby() {
    this.timer?.clear();
    this.clearGame();
    this.state.phase = 'lobby'; this.state.countdown = 0; this.state.zone = '';
    this.unlock();
  }

  /** Counts down in the state for everyone to see, then goes on. */
  private count(phase: Phase, seconds: number, then: () => void, haste = HASTE) {
    this.timer?.clear();
    this.state.phase = phase; this.state.countdown = seconds;
    this.timer = this.clock.setInterval(() => {
      if (--this.state.countdown > 0) return;
      this.timer?.clear();
      then();
    }, 1000 / haste);
  }

  private beginCountdown() {
    // The host's choice, or by chance, only not the same one twice in a row.
    const open = ZONES.filter((z) => z.id !== this.played);
    this.zone = ZONE_BY_ID.get(this.state.pick || (process.env.ZONE ?? '')) ?? open[randomInt(open.length)];
    this.state.zone = this.zone.id;
    this.count('countdown', COUNTDOWN, () => {
      this.lock(); // nobody new joins a running game
      this.clearGame();
      this.played = this.zone.id;
      const ids = [...this.state.players.entries()].filter(([, p]) => p.online).map(([id]) => id);
      for (let n = impostorCount(this.state.players.size); n > 0 && ids.length; n--) {
        this.hidden.get(ids.splice(randomInt(ids.length), 1)[0])!.impostor = true;
      }
      for (const h of this.hidden.values()) {
        const left = TASKS.filter((task) => task.zone === this.zone.id && (!POOL || POOL.includes(task.id))).map((task) => task.id);
        h.tasks = new Map(Array.from({ length: EACH }, () => [left.splice(randomInt(left.length), 1)[0], false]));
      }
      this.countTasks();
      this.gather();
      this.play(TIMES.firstKill);
    }, 1);
  }

  /** Forgets roles, bodies and votes. */
  private clearGame() {
    const s = this.state;
    s.corpses.clear(); s.votes.clear(); s.impostors.clear();
    s.caller = s.found = s.out = s.winner = ''; s.outImpostor = false; s.tasksDone = s.tasksTotal = 0;
    for (const p of s.players.values()) { p.alive = true; p.voted = false; }
    for (const h of this.hidden.values()) { h.impostor = false; h.calls = CALLS_EACH; h.vote = h.doing = ''; h.tasks = new Map(); }
  }

  /** Puts the living in a circle. */
  private gather() {
    const all = [...this.state.players.entries()].filter(([, p]) => p.alive);
    all.forEach(([id, p], i) => {
      const s = startSpot(fenced.get(this.zone.id)!, this.zone.table, i, all.length);
      place(p, s.at); p.heading = s.heading;
      this.hidden.get(id)!.queue = [];
    });
  }

  private play(wait: number) {
    this.timer?.clear();
    this.state.phase = 'playing'; this.state.countdown = 0;
    for (const h of this.hidden.values()) h.killAt = this.clock.elapsedTime + (wait * 1000) / HASTE;
    this.callAt = this.clock.elapsedTime + (TIMES.call * 1000) / HASTE;
    for (const c of this.clients) this.sendRole(c);
  }

  private get inGame() { return !['lobby', 'tour', 'countdown'].includes(this.state.phase); }

  /** Tells one player their own role, and an impostor who the others are. */
  private sendRole(client: Client) {
    const h = this.hidden.get(client.sessionId);
    if (!h || !this.inGame) return;
    client.send('role', {
      impostor: h.impostor, mates: h.impostor ? [...this.hidden].filter(([id, o]) => o.impostor && id !== client.sessionId).map(([id]) => id) : [],
      cooldown: h.impostor ? Math.max(0, h.killAt - this.clock.elapsedTime) / 1000 : 0,
      calls: h.calls, callIn: Math.max(0, this.callAt - this.clock.elapsedTime) / 1000,
      tasks: [...h.tasks].map(([id, done]) => ({ id, done })),
    } satisfies Role);
  }

  /** Adds up the crew's tasks. The dead go on with theirs; those of players who left no longer count. */
  private countTasks() {
    const all = [...this.hidden.values()].filter((h) => !h.impostor).flatMap((h) => [...h.tasks.values()]);
    this.state.tasksTotal = all.length; this.state.tasksDone = all.filter(Boolean).length;
  }

  private atTask(id: string, task: string) {
    const p = this.state.players.get(id), h = this.hidden.get(id), at = TASK_BY_ID.get(task)?.at;
    return this.state.phase === 'playing' && !!p && !!at && !!h && !h.impostor && h.tasks.get(task) === false
      && Math.hypot(p.x - at[0], p.z - at[1]) <= TASK_RANGE + 0.9;
  }
  private beginTask(id: string, task: string) {
    if (!this.atTask(id, task)) return;
    const h = this.hidden.get(id)!;
    h.doing = task; h.doingAt = this.clock.elapsedTime;
  }
  private endTask(client: Client, task: string) {
    const h = this.hidden.get(client.sessionId);
    if (!h || h.doing !== task || !this.atTask(client.sessionId, task) || this.clock.elapsedTime - h.doingAt < (TASK_SECONDS * 1000) / HASTE) return;
    h.tasks.set(task, true); h.doing = '';
    this.countTasks();
    this.sendRole(client);
    this.finished();
  }

  private kill(id: string, targetId: string) {
    const p = this.state.players.get(id), h = this.hidden.get(id), q = this.state.players.get(targetId), t = this.hidden.get(targetId);
    if (this.state.phase !== 'playing' || !p?.alive || !h?.impostor || !q?.alive || !t || t.impostor) return;
    // A little further than the button shows, because the killer sees others slightly late.
    if (h.killAt > this.clock.elapsedTime || !canReach(world, p, q, KILL_RANGE + 0.9)) return;
    q.alive = false;
    const c = new Corpse();
    c.x = q.x; c.z = q.z; c.y = world.floorAt(q.x, q.z, q.y); c.heading = q.heading; c.color = q.color; c.look = q.look;
    this.state.corpses.set(targetId, c);
    this.clients.getById(targetId)?.send('killed', id);
    h.killAt = this.clock.elapsedTime + (this.state.killTime * 1000) / HASTE;
    const killer = this.clients.getById(id);
    if (killer) this.sendRole(killer);
    this.finished();
  }

  private report(id: string, corpse: string) {
    const p = this.state.players.get(id), c = this.state.corpses.get(corpse);
    if (this.state.phase !== 'playing' || !p?.alive || !c || !canReach(world, p, c, REPORT_RANGE + 0.9)) return;
    this.meet(id, corpse);
  }

  /** The emergency button. */
  private call(id: string) {
    const p = this.state.players.get(id), h = this.hidden.get(id);
    if (this.state.phase !== 'playing' || !p?.alive || !h || h.calls < 1 || this.callAt > this.clock.elapsedTime) return;
    if (Math.hypot(p.x - this.zone.table[0], p.z - this.zone.table[1]) > CALL_RANGE + 0.9) return;
    h.calls--;
    this.meet(id, '');
  }

  private meet(id: string, corpse: string) {
    const s = this.state;
    s.caller = id; s.found = corpse; s.out = ''; s.outImpostor = false; s.votes.clear(); s.corpses.clear();
    for (const q of s.players.values()) q.voted = false;
    for (const h of this.hidden.values()) h.vote = h.doing = '';
    this.gather();
    this.count('talk', TIMES.talk, () => this.count('vote', this.state.voteTime, () => this.closeVote()));
  }

  private vote(id: string, choice: string) {
    const p = this.state.players.get(id), h = this.hidden.get(id);
    if (this.state.phase !== 'vote' || !p?.alive || !h || p.voted) return;
    if (choice !== SKIP && !this.state.players.get(choice)?.alive) return;
    h.vote = choice; p.voted = true;
    this.allVoted();
  }

  private allVoted() {
    if ([...this.state.players.values()].every((p) => p.voted || !p.alive || !p.online)) this.closeVote();
  }

  private closeVote() {
    const s = this.state;
    for (const [id, h] of this.hidden) if (h.vote) s.votes.set(id, h.vote);
    const out = tally([...s.votes.values()].filter((v) => v === SKIP || s.players.has(v))); // votes for someone who left do not count
    if (out) {
      s.players.get(out)!.alive = false;
      s.out = out; s.outImpostor = this.hidden.get(out)!.impostor;
    }
    this.count('result', TIMES.result, () => { if (!this.finished()) this.play(TIMES.firstKill); });
  }

  /** Ends the game if one side has won. */
  private finished(): boolean {
    let impostors = 0, crew = 0;
    for (const [id, p] of this.state.players) if (p.alive) { if (this.hidden.get(id)!.impostor) impostors++; else crew++; }
    const won: Winner = winner(impostors, crew, this.state.tasksTotal - this.state.tasksDone);
    if (!won) return false;
    this.timer?.clear();
    this.state.impostors.push(...[...this.hidden].filter(([, h]) => h.impostor).map(([id]) => id));
    this.state.winner = won; this.state.countdown = 0; this.state.phase = 'ended' satisfies Phase;
    return true;
  }

  /** Text during a meeting or free-roam campus tour. In a game, the dead are read only by the dead. */
  private chat(id: string, text: string) {
    const p = this.state.players.get(id), h = this.hidden.get(id), now = this.clock.elapsedTime;
    if (!p || !h || !text || now < h.chatAt) return;
    if (this.state.phase === 'tour') {
      h.chatAt = now + 500;
      const line: Chat = { from: p.name, text, ghost: false };
      for (const c of this.clients) c.send('chat', line);
      return;
    }
    if (!this.inGame || (p.alive && !['talk', 'vote', 'ended'].includes(this.state.phase))) return;
    h.chatAt = now + 600;
    const ghost = !p.alive && this.state.phase !== 'ended';
    for (const c of this.clients) if (!ghost || !this.state.players.get(c.sessionId)?.alive) c.send('chat', { from: p.name, text, ghost } satisfies Chat);
  }

  /** Runs the steps players sent, never more than real time allows, so a changed client cannot run faster. */
  private tick(dt: number) {
    const ground = this.inGame ? fenced.get(this.zone.id)! : world;
    const still = !WALKING.includes(this.state.phase as Phase);
    for (const [id, h] of this.hidden) {
      h.saved = Math.min(MAX_SAVED, h.saved + dt / TICK);
      const p = this.state.players.get(id)!;
      h.quiet = h.queue.length ? 0 : h.quiet + dt;
      while (h.saved >= 1 && h.queue.length) {
        const s = h.queue.shift()!;
        if (s[0] <= p.seq) continue;
        h.saved--;
        if (still) { p.seq = s[0]; continue; } // nobody walks during a meeting
        simulate(ground, p, s);
        if (s[1] || s[2]) p.heading = Math.atan2(s[1], s[2]);
        p.seq = s[0];
      }
      // Nothing heard for a while: still slow down and fall, so nobody hangs in the air.
      if (h.quiet > 0.4 && h.saved >= 1 && !atRest(ground, p)) { h.saved--; simulate(ground, p, [0, 0, 0, 0]); }
    }
    this.voice.tick(dt);
    if (!still) pushApart(ground, [...this.state.players.values()].filter((p) => p.alive)); // a ghost must not be felt
  }
}
