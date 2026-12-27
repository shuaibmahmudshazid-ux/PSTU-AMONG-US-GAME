// Rules and movement that the browser and the server must agree on.
import type { CollisionWorld } from './collision.ts';
import type { GameMap, Pt } from './map.ts';

export const MIN_PLAYERS = 8; // a game never starts with fewer
export const MAX_PLAYERS = 15;
export const COUNTDOWN = 5;   // seconds between Start and the game
export const REJOIN_SECONDS = 30;
export const DEFAULT_PORT = 2567;

/** talk, vote and result are the three parts of a meeting. tour is free-roam campus exploring with friends. */
export type Phase = 'lobby' | 'tour' | 'countdown' | 'playing' | 'talk' | 'vote' | 'result' | 'ended';
export const WALKING: Phase[] = ['lobby', 'tour', 'countdown', 'playing'];
export const COLORS = [
  0xe4572e, 0x2e6fe4, 0x2fa84f, 0xf2c230, 0x8e44c9, 0xf08bb4, 0x25b5c4, 0x8a5a34,
  0xf4f4f0, 0x33383d, 0x9bd13c, 0xb01f3a, 0x1f3f8f, 0xc9a6f0, 0x8d9aa3,
];

/** The same words in both languages. */
export type Text = [bn: string, en: string];
/** The characters, in the order of client/src/characters.ts. Several players may look alike: the colour tells them apart. */
export const LOOKS: { girl: boolean; name: Text }[] = [
  { girl: false, name: ['ছাত্র', 'Student'] }, { girl: false, name: ['ক্যাডেট', 'Cadet'] }, { girl: false, name: ['বনরক্ষী', 'Ranger'] }, { girl: false, name: ['পথিক', 'Traveller'] }, { girl: false, name: ['জাদুকর', 'Magician'] },
  { girl: true, name: ['ফুলের টুপি', 'Flower hat'] }, { girl: true, name: ['সেবিকা', 'Nurse'] }, { girl: true, name: ['খরগোশ', 'Bunny'] }, { girl: true, name: ['তারার জাদুকরী', 'Star mage'] }, { girl: true, name: ['ছাত্রী', 'Student with hijab'] },
];
export const isLook = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < LOOKS.length;

export const cleanName = (v: unknown) =>
  [...String(v ?? '').normalize('NFC').replace(/[\p{Cc}\p{Cf}<>]/gu, (c) => (c === '\u200c' || c === '\u200d' ? c : '')).replace(/\s+/g, ' ').trim()].slice(0, 16).join('');
export const cleanCode = (v: string) => v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

/** Waiting area outside the Main Gate, in rows of five. */
export function lobbySpot(world: CollisionWorld, map: GameMap, i: number): Pt {
  const [x, z] = map.points.find((p) => p.name === 'Main Gate')?.at ?? [0, 0];
  return world.nearestFree(x + ((i % 5) - 2) * 1.5, z + 9 + Math.floor(i / 5) * 1.6);
}
/** Circle around the meeting table of a zone, everyone facing the middle. */
export function startSpot(world: CollisionWorld, table: Pt, i: number, n: number): { at: Pt; heading: number } {
  const a = (i / n) * Math.PI * 2;
  return { at: world.nearestFree(table[0] + Math.sin(a) * 4, table[1] + Math.cos(a) * 4), heading: a + Math.PI };
}
