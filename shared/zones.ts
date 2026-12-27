// The parts of the campus where a game is played. The server picks one by chance for every game; an invisible
// wall keeps everybody inside. Each has its own meeting table and its own tasks (see tasks.ts).
import type { Obstacle } from './collision.ts';
import type { Text } from './game.ts';
import type { Pt } from './map.ts';

export type Rect = [minX: number, minZ: number, maxX: number, maxZ: number];
export type ZoneId = 'gate' | 'pond' | 'library' | 'field' | 'halls';
/** table: the emergency button, in the middle of the circle where every round starts. */
export interface PlayZone { id: ZoneId; name: Text; rect: Rect; table: Pt }

export const ZONES: PlayZone[] = [
  { id: 'gate', name: ['মেইন গেট ও অ্যাডমিন', 'Main Gate & Admin'], rect: [-285, 68, -150, 213], table: [-211, 138] },
  { id: 'pond', name: ['পুকুর ও নীল কমল', 'Pond & Nil Komol'], rect: [-216, -42, -34, 86], table: [-205, 66] },
  { id: 'library', name: ['লাইব্রেরি ও সিএসই', 'Library & CSE'], rect: [-242, -126, -78, -24], table: [-188.5, -88] },
  { id: 'field', name: ['খেলার মাঠ', 'Playground'], rect: [-352, -130, -226, 24], table: [-285, -50] },
  { id: 'halls', name: ['হল পাড়া', 'The halls'], rect: [-235, -194, -34, -88], table: [-170, -104] },
];
export const ZONE_BY_ID = new Map<string, PlayZone>(ZONES.map((z) => [z.id, z]));

export const TABLE = { radius: 0.75, height: 0.8 };
export const tableObstacles = (): Obstacle[] => ZONES.map(({ table: [x, z] }) => ({
  ring: Array.from({ length: 10 }, (_, i): Pt => [x + Math.sin(i * 0.2 * Math.PI) * TABLE.radius, z + Math.cos(i * 0.2 * Math.PI) * TABLE.radius]), height: 0, top: TABLE.height,
}));

export const inRect = (x: number, z: number, [x0, z0, x1, z1]: Rect, margin = 0) => x >= x0 + margin && x <= x1 - margin && z >= z0 + margin && z <= z1 - margin;
