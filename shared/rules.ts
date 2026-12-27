// Rules of the impostor game. No network and no drawing, so they can be tested alone.
import type { CollisionWorld } from './collision.ts';
import { ZONE_BY_ID } from './zones.ts';

export const TIMES = { talk: 20, vote: 60, result: 7, firstKill: 15, kill: 25, call: 15 }; // seconds

/** What the host may choose in the lobby. zone: an id from zones.ts, or '' for a random one. Times in seconds. */
export interface Settings { zone: string; vote: number; kill: number }
export const CHOICES = { vote: [30, 45, 60, 90, 120], kill: [15, 20, 25, 30, 40, 60] };
export const isSettings = (v: any): v is Settings =>
  !!v && typeof v === 'object' && (v.zone === '' || (typeof v.zone === 'string' && ZONE_BY_ID.has(v.zone))) && CHOICES.vote.includes(v.vote) && CHOICES.kill.includes(v.kill);

export const KILL_RANGE = 2.2, REPORT_RANGE = 4.5;
export const SKIP = 'skip';
/** At the table of the zone everyone may call a meeting `CALLS_EACH` times per game, but not in the first
 *  `TIMES.call` seconds of a round. */
export const CALL_RANGE = 2.6, CALLS_EACH = 1;
export const CHAT_LENGTH = 120;

export type Winner = 'crew' | 'impostor' | '';
/** Sent to one player only, never to the room. `cooldown`: seconds until a kill is possible, `callIn`: until
 *  a meeting may be called, `calls`: how often this player still may. */
export interface Role { impostor: boolean; mates: string[]; cooldown: number; calls: number; callIn: number; tasks: { id: string; done: boolean }[] } // an impostor's tasks are only for show
export interface Chat { from: string; text: string; ghost: boolean }

export const impostorCount = (players: number) => (players >= 13 ? 3 : 2);

/** Impostors win as soon as they are at least as many as the others, the crew also by finishing all tasks. */
export function winner(impostors: number, crew: number, tasksLeft = 1): Winner {
  return impostors === 0 || tasksLeft === 0 ? 'crew' : impostors >= crew ? 'impostor' : '';
}

/** Who is thrown out: the single highest count. A tie, or most votes for skipping, throws out nobody. */
export function tally(votes: Iterable<string>): string {
  const count = new Map<string, number>();
  for (const v of votes) count.set(v, (count.get(v) ?? 0) + 1);
  const top = Math.max(0, ...count.values()), first = [...count].filter(([, n]) => n === top);
  return first.length === 1 && first[0][0] !== SKIP ? first[0][0] : '';
}

interface Spot { x: number; y: number; z: number }
/** Near enough, and no building or wall between. */
export const canReach = (world: CollisionWorld, a: Spot, b: Spot, range: number) =>
  Math.hypot(a.x - b.x, a.z - b.z) <= range && Math.abs(a.y - b.y) < 2 && world.clearFraction([a.x, a.y + 1, a.z], [b.x, b.y + 1, b.z]) === 1;

export const cleanChat = (v: unknown) => (typeof v === 'string'
  ? [...v.slice(0, 1000).normalize('NFC').replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, CHAT_LENGTH).join('') : '');
