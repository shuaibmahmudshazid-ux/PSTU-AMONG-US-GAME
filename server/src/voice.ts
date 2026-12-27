// The server's half of voice chat. Sound goes directly between browsers; the server introduces them to each
// other and tells everyone who may be heard, from its own positions, roles of the living and the dead, and phase.
import { createHmac } from 'node:crypto';
import type { Client } from '@colyseus/core';
import type { Phase } from '../../shared/game.ts';
import { type IceServer, isLetter, reach, VOICE, type VoicePeer, type VoiceState } from '../../shared/voice.ts';

const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const { VOICE_STUN, VOICE_TURN, VOICE_TURN_SECRET, VOICE_TURN_USER, VOICE_TURN_PASSWORD, VOICE_RELAY } = process.env;
const RELAY = VOICE_RELAY === '1' && !!VOICE_TURN; // all sound through the TURN server: hides players' IP addresses from each other
const TURN_HOURS = 24;

/** Addresses for finding a way between two networks. The TURN secret stays here; browsers get a login that runs out. */
export function iceServers(id: string, now = Date.now()): IceServer[] {
  const stun = list(VOICE_STUN ?? 'stun:stun.l.google.com:19302'), turn = list(VOICE_TURN), out: IceServer[] = [];
  if (stun.length) out.push({ urls: stun });
  if (turn.length && VOICE_TURN_SECRET) {
    const username = `${Math.floor(now / 1000) + TURN_HOURS * 3600}:${id}`;
    out.push({ urls: turn, username, credential: createHmac('sha1', VOICE_TURN_SECRET).update(username).digest('base64') });
  } else if (turn.length) out.push({ urls: turn, username: VOICE_TURN_USER, credential: VOICE_TURN_PASSWORD });
  return out;
}

interface Speaker { session: number; ice: IceServer[]; told: string; letters: number; lettersAt: number }
interface Person { x: number; z: number; alive: boolean; online: boolean }

export class VoiceDesk {
  private speakers = new Map<string, Speaker>();
  private near = new Set<string>(); // pairs within earshot
  private count = 0;
  private wait = 0;
  private clients: () => Iterable<Client>;
  private players: { get(id: string): Person | undefined };
  private phase: () => Phase;

  constructor(clients: () => Iterable<Client>, players: { get(id: string): Person | undefined }, phase: () => Phase) {
    this.clients = clients; this.players = players; this.phase = phase;
  }

  /** A browser is ready. After a short break in the line it names its old session and keeps its connections. */
  join(client: Client, message: any) {
    const old = this.speakers.get(client.sessionId);
    if (old && old.session === message?.session) old.told = '';
    else this.speakers.set(client.sessionId, { session: ++this.count, ice: iceServers(client.sessionId), told: '', letters: old?.letters ?? 0, lettersAt: old?.lettersAt ?? 0 });
    this.tell();
  }
  leave(id: string) { if (this.speakers.delete(id)) this.tell(); }

  tick(dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.2;
    this.tell();
  }

  private key(a: string, b: string) {
    const s = this.speakers.get(a), t = this.speakers.get(b);
    return s && t && a !== b ? `${Math.min(s.session, t.session)}-${Math.max(s.session, t.session)}` : '';
  }

  /** Sends everyone their list, when it is not the one they have. */
  private tell() {
    const phase = this.phase(), here = [...this.speakers.keys()].filter((id) => this.players.get(id)), near = new Set<string>();
    here.forEach((a, i) => here.slice(i + 1).forEach((b) => {
      const p = this.players.get(a)!, q = this.players.get(b)!, key = this.key(a, b);
      if (Math.hypot(p.x - q.x, p.z - q.z) < VOICE.max + (this.near.has(key) ? VOICE.slack : 0)) near.add(key);
    }));
    this.near = near;
    const hears = (a: string, b: string, key: string) => {
      const p = this.players.get(a)!, q = this.players.get(b)!, r = reach(phase, p.alive, q.alive);
      return !p.online || !q.online || (r === 'near' && !near.has(key)) ? 'none' : r;
    };
    for (const client of this.clients()) {
      const me = client.sessionId, s = this.speakers.get(me);
      if (!s || !this.players.get(me)?.online) continue;
      const peers: VoicePeer[] = here.filter((id) => id !== me).map((id) => {
        const key = this.key(me, id);
        return { id, key, hear: hears(me, id, key), send: hears(id, me, key) !== 'none' };
      });
      const text = JSON.stringify(peers);
      if (text === s.told) continue;
      s.told = text;
      client.send('voice', { session: s.session, ice: s.ice, relay: RELAY, peers } satisfies VoiceState);
    }
  }

  /** Passes connection offers on, only between two current members of this room. */
  post(client: Client, letters: unknown) {
    const s = this.speakers.get(client.sessionId), now = Date.now();
    if (!s || !Array.isArray(letters)) return;
    s.letters = Math.max(0, s.letters - ((now - s.lettersAt) / 1000) * 10); s.lettersAt = now; // leaks 10 a second
    for (const l of letters.slice(0, 20)) {
      if (!isLetter(l) || l.key !== this.key(client.sessionId, l.id) || ++s.letters > 80) continue;
      const signal = l.signal.type === 'restart' ? { type: l.signal.type } : { type: l.signal.type, n: l.signal.n, sdp: l.signal.sdp };
      for (const c of this.clients()) if (c.sessionId === l.id) c.send('signal', { id: client.sessionId, key: l.key, signal });
    }
  }
}
