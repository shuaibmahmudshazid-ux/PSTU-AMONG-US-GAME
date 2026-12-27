// Voice chat: who may hear whom, and how loud. The server decides, the browser only follows.
import type { Phase } from './game.ts';

/** none = not at all, near = only close by and quieter with distance, all = everywhere at full volume. */
export type Reach = 'none' | 'near' | 'all';
interface Rule { living: Reach; ghostsHearLiving: Reach; ghosts: Reach; livingHearGhosts: Reach }

// ---- Settings -------------------------------------------------------------------------------------------
export const VOICE = {
  full: 3,        // metres: full volume up to here
  max: 22,        // metres: silent from here
  slack: 3,       // metres further before the sound is really switched off, so it does not flicker at the edge
  behindWall: 0.45, // volume left with a building in between
  bitrate: 32000, // bit/s for each listener
};
const MEETING: Rule = { living: 'all', ghostsHearLiving: 'all', ghosts: 'all', livingHearGhosts: 'none' }; // like the text chat
const TOGETHER: Rule = { living: 'all', ghostsHearLiving: 'all', ghosts: 'all', livingHearGhosts: 'all' };
export const VOICE_RULES: Record<Phase, Rule> = {
  lobby: TOGETHER, tour: TOGETHER, countdown: TOGETHER,
  playing: { living: 'near', ghostsHearLiving: 'near', ghosts: 'all', livingHearGhosts: 'none' },
  talk: MEETING, vote: MEETING, result: MEETING,
  ended: TOGETHER,
};
// ---------------------------------------------------------------------------------------------------------

export function reach(phase: Phase, listenerAlive: boolean, speakerAlive: boolean): Reach {
  const r = VOICE_RULES[phase];
  return !r ? 'none' : listenerAlive ? (speakerAlive ? r.living : r.livingHearGhosts) : speakerAlive ? r.ghostsHearLiving : r.ghosts;
}

/** 1 close by, falling quickly at first and reaching 0 at VOICE.max. */
export function loudness(distance: number): number {
  const { full, max } = VOICE;
  if (distance <= full) return 1;
  if (distance >= max) return 0;
  const t = (distance - full) / (max - full);
  return (full / (full + 0.7 * (distance - full))) * (1 - t * t);
}

/** One other player as told by the server. A new `key` means: throw the old connection away. */
export interface VoicePeer { id: string; key: string; hear: Reach; send: boolean }
export interface IceServer { urls: string[]; username?: string; credential?: string }
export interface VoiceState { session: number; ice: IceServer[]; relay: boolean; peers: VoicePeer[] }
export type Signal = { type: 'offer' | 'answer'; n: number; sdp: string } | { type: 'restart' };
export interface Letter { id: string; key: string; signal: Signal } // id: receiver when sent, sender when received

export const MAX_SDP = 6000, MAX_MESSAGE = 16384;
export const isLetter = (v: any): v is Letter => !!v && typeof v.id === 'string' && typeof v.key === 'string' && !!v.signal
  && (v.signal.type === 'restart' || ((v.signal.type === 'offer' || v.signal.type === 'answer')
    && Number.isInteger(v.signal.n) && typeof v.signal.sdp === 'string' && v.signal.sdp.length <= MAX_SDP));
