import data from './pstu-map.json';

/** [x, z] in meters. x = east, z = south. */
export type Pt = [number, number];
export interface Building {
  id: string; name: string; kind: 'academic' | 'hall' | 'campus' | 'construction' | 'other';
  levels: number; levelsKnown: boolean; outer: Pt[]; holes: Pt[][]; center: Pt;
}
export interface Zone {
  id: string; name: string; ring: Pt[]; center: Pt;
  surface?: 'paved' | 'tile' | 'sand' | 'crops';
}
/** painted = palm with a colourful trunk; avenue = tall street tree with a white and red trunk. */
export type TreeKind = 'tree' | 'palm' | 'debdaru' | 'painted' | 'avenue' | 'banana' | 'tunnel';
export interface TreeZone { kind: TreeKind; spacing: number; ring: Pt[] }
export interface TreeRow { kind: TreeKind; spacing: number; line: Pt[] }
/** Shop or tin-roofed house. a = direction its front faces (atan2(x, z)), h = wall height, tone = 0..7. */
export interface House { kind: 'shop' | 'house'; at: Pt; a: number; w: number; d: number; h: number; tone: number; ring: Pt[] }
export interface Road {
  id: string; name: string; kind: string; points: Pt[];
  width: number; surface: string; bridge: boolean;
}
export interface Place { id: string; name: string; kind: 'gate' | 'memorial' | 'place'; at: Pt }
export interface GameMap {
  attribution: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  campus: Pt[][]; buildings: Building[]; water: Zone[]; areas: Zone[]; roads: Road[]; points: Place[]; trees: TreeZone[]; rows: TreeRow[]; houses: House[];
}

export const map = data as unknown as GameMap;
export const FLOOR_HEIGHT = 3.2;
export const PARAPET = 0.7;
export const buildingHeight = (b: Building) => b.levels * FLOOR_HEIGHT + PARAPET;
