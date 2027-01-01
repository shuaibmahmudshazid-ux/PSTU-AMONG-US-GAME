// Pure 2D collision with no rendering code, so the game server can run the same file.
import { buildingHeight, type GameMap, type Pt } from './map.ts';
import { mainGateObstacles } from './main-gate.ts';
import { firstGateObstacles } from './first-gate.ts';
import { minarGround, minarObstacles } from './shahid-minar.ts';
import { roadsideObstacles, roadsideWalls } from './roadside.ts';
import { campusObstacles, campusWalls } from './campus-props.ts';
import { isReplacedByOuterGate, outerGateObstacles, REPLACED_OUTER_BUILDING_IDS } from './outer-gates.ts';
import { newBuildingObstacles } from './new-building.ts';
import { GIRLS_HALL_IDS, girlsHallObstacles } from './girls-hall.ts';
import { wallsOfThen } from './planting.ts';
import { libraryObstacles } from './library.ts';
import { bridgeObstacles, deckHeight } from './bridge.ts';
import { cementBridgeObstacles, cementDeckHeight } from './pirtola-bridge.ts';
import { inRect, type Rect, tableObstacles } from './zones.ts';
import { taskObstacles } from './tasks.ts';
import { clearWalls, plantTrees, TRUNK, type Tree } from './trees.ts';
import { plantTunnel } from './tunnel.ts';
import { clearRoads, type RoadShape, shapeRoads } from './roads.ts';
import solids from './solids.json';

export const PLAYER_RADIUS = 0.45;
const CELL = 16;
const MAX_STEP = 0.3;
const ROAD_MARGIN = 3;
const STEP = 0.01; // rounding room when standing on something
const cellOf = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

export function pointInRing(x: number, z: number, ring: Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

export function distToSegment(x: number, z: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len = dx * dx + dz * dz;
  const t = len ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

/** height: what the camera cannot see through (0 = ignore). top: players can jump onto it at this height. */
export interface Obstacle { ring: Pt[]; height: number; top?: number }
interface Solid { ring: Pt[]; holes: Pt[][]; top: number }
interface Wall { a: Pt; b: Pt; height: number; top: number }

export class CollisionWorld {
  private grid = new Map<string, Wall[]>();
  private solids = new Map<string, Solid[]>();
  private trunks = new Map<string, { at: Pt; r: number }[]>();
  readonly trees: Tree[];
  readonly roads: Map<string, RoadShape>; // the widened ones
  private roadParts = new Map<string, { a: Pt; b: Pt; half: number }[]>();

  private map: GameMap;
  private obstacles: Obstacle[];
  private fence: Rect | null = null;
  // Task stands and meeting tables only exist while a game is played, which is when there is a fence.
  private props = { grid: new Map<string, Wall[]>(), solids: new Map<string, Solid[]>() };
  private playing = true;

  constructor(map: GameMap) {
    this.map = map;
    this.obstacles = [...firstGateObstacles(map), ...minarObstacles(map), ...roadsideObstacles(), ...campusObstacles(), ...outerGateObstacles(), ...newBuildingObstacles(), ...girlsHallObstacles(), ...libraryObstacles(), ...bridgeObstacles(), ...cementBridgeObstacles(),
      // Separate 4-story cream-beige rear building directly behind (west of) Health Care Centre (12.0m x 8.0m)
      { height: 12.8, ring: [[-229.1, -32.2], [-221.1, -31.5], [-220.1, -43.5], [-228.1, -44.2]] as Pt[] },
      // Central Mosque North Extension Wing (z = -24.0..-7.6)
      { height: 8.8, ring: [[-221.2, -23.8], [-200.9, -22.6], [-201.9, -6.6], [-222.2, -7.8]] as Pt[] },
      // CSIT hexagonal tree-bench planters north of CSIT porch
      { height: 0.6, top: 0.52, ring: [[-186.1, -68.2], [-185.0, -70.1], [-183.0, -70.1], [-181.9, -68.2], [-183.0, -66.3], [-185.0, -66.3]] as Pt[] },
      { height: 0.6, top: 0.52, ring: [[-184.8, -74.6], [-183.8, -76.4], [-181.8, -76.4], [-180.8, -74.6], [-181.8, -72.8], [-183.8, -72.8]] as Pt[] },
      ...map.houses.filter((h) => !isReplacedByOuterGate(h.at[0], h.at[1])).map((h) => ({ ring: h.ring, height: h.h + 0.6 }))];
    for (const o of this.obstacles) this.addObstacle(o);
    for (const b of map.buildings) if (!REPLACED_OUTER_BUILDING_IDS.has(b.id) && !GIRLS_HALL_IDS.has(b.id)) this.index(this.solids, b.outer, 0, { ring: b.outer, holes: b.holes, top: Infinity });
    for (const r of map.roads) r.points.slice(1).forEach((b, i) =>
      this.index(this.roadParts, [r.points[i], b], r.width / 2 + ROAD_MARGIN, { a: r.points[i], b, half: r.width / 2 }));
    for (const b of map.buildings) {
      if (REPLACED_OUTER_BUILDING_IDS.has(b.id) || GIRLS_HALL_IDS.has(b.id)) continue;
      const height = buildingHeight(b);
      for (const ring of [b.outer, ...b.holes]) {
        ring.forEach((a, i) => this.addWall({ a, b: ring[(i + 1) % ring.length], height, top: Infinity }));
      }
    }
    const addProps = (list: Obstacle[]) => { for (const o of list) this.addObstacle(o, this.props.grid, this.props.solids); };
    addProps([...taskObstacles(), ...tableObstacles(), ...minarGround(map), ...wallsOfThen(map)]);
    const planted = plantTrees(map, this); // while the props are there: no tree may stand in one
    this.props = { grid: new Map(), solids: new Map() }; addProps([...taskObstacles(), ...tableObstacles()]); // the ground of the Minar may be walked on
    for (const o of [...mainGateObstacles(map), ...roadsideWalls(), ...campusWalls()]) { this.obstacles.push(o); this.addObstacle(o); }
    const standing = planted.filter((t) => this.isFree(...t.at)); // none in a wall that was moved
    // Found by tools/solids.mjs. After the trees, so that these keep their places.
    for (const o of solids as Obstacle[]) this.addObstacle(o);
    this.roads = shapeRoads(map, this);
    this.trees = plantTunnel(clearWalls(clearRoads(standing, this.roads, this), map, this.roads, this), this.roads, this);
    this.playing = false;
    for (const { at, kind, scale } of this.trees) this.index(this.trunks, [at], 1, { at, r: TRUNK[kind] * scale + PLAYER_RADIUS });
  }

  private addObstacle({ ring, height, top = Infinity }: Obstacle, grid = this.grid, solids = this.solids) {
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; this.index(grid, [a, b], 1, { a, b, height, top }); });
    this.index(solids, ring, 1, { ring, holes: [], top });
  }

  /** The world of a game: nobody gets out of `rect`, and the task stands and tables are there. Shares everything, so it costs nothing. */
  fenced(rect: Rect): CollisionWorld {
    const w = Object.create(this) as CollisionWorld;
    w.fence = rect; w.playing = true;
    return w;
  }

  // One-meter margin: walls are found from a neighbouring cell too.
  private addWall(w: Wall) { this.index(this.grid, [w.a, w.b], 1, w); }

  /** Files an item under every grid cell its bounding box touches. */
  private index<T>(grid: Map<string, T[]>, pts: Pt[], margin: number, item: T) {
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    for (let i = Math.floor((Math.min(...xs) - margin) / CELL); i <= Math.floor((Math.max(...xs) + margin) / CELL); i++) {
      for (let j = Math.floor((Math.min(...zs) - margin) / CELL); j <= Math.floor((Math.max(...zs) + margin) / CELL); j++) {
        const key = `${i},${j}`;
        const cell = grid.get(key);
        if (cell) cell.push(item); else grid.set(key, [item]);
      }
    }
  }

  private wallsAt(x: number, z: number): Wall[] {
    const key = cellOf(x, z), walls = this.grid.get(key) ?? [], props = this.playing && this.props.grid.get(key);
    return props ? [...walls, ...props] : walls;
  }
  private solidsAt(x: number, z: number): Solid[] {
    const key = cellOf(x, z), solids = this.solids.get(key) ?? [], props = this.playing && this.props.solids.get(key);
    return props ? [...solids, ...props] : solids;
  }

  /** margin: at most ROAD_MARGIN meters. */
  onRoad(x: number, z: number, margin = 0): boolean {
    return (this.roadParts.get(cellOf(x, z)) ?? []).some((r) => distToSegment(x, z, r.a, r.b) <= r.half + margin);
  }

  /** Water blocks the player, except where a road or bridge crosses it. */
  inWater(x: number, z: number): boolean {
    return this.map.water.some((w) => pointInRing(x, z, w.ring)) && !this.onRoad(x, z) && deckHeight(x, z) < 0 && cementDeckHeight(x, z) < 0;
  }

  insideBuilding(x: number, z: number, y = 0): boolean {
    return this.solidsAt(x, z).some((s) => y < s.top - STEP && pointInRing(x, z, s.ring) && !s.holes.some((h) => pointInRing(x, z, h)));
  }

  /** Height of the ground, or of the low thing that someone at height y stands on or above. */
  floorAt(x: number, z: number, y: number): number {
    let floor = Math.max(0, deckHeight(x, z), cementDeckHeight(x, z));
    for (const { ring, top } of this.solidsAt(x, z)) {
      if (top > floor && y >= top - STEP && (pointInRing(x, z, ring)
        || ring.some((a, i) => distToSegment(x, z, a, ring[(i + 1) % ring.length]) < PLAYER_RADIUS - 0.001))) floor = top;
    }
    return floor;
  }

  /** Direction off the edge, for someone standing mostly beside a low thing instead of on it. */
  offEdge(x: number, z: number, y: number): Pt | null {
    let best = Infinity, out: Pt | null = null;
    for (const { ring, top } of this.solidsAt(x, z)) {
      if (Math.abs(y - top) > STEP) continue;
      if (pointInRing(x, z, ring)) return null;
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length], ex = b[0] - a[0], ez = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
        const px = x - a[0] - ex * t, pz = z - a[1] - ez * t, d = Math.hypot(px, pz);
        if (d < best) { best = d; out = d > 0.12 ? [px / d, pz / d] : null; }
      });
    }
    return out;
  }

  private nearWall(x: number, z: number, y: number): boolean {
    const r = PLAYER_RADIUS - 0.001;
    return this.wallsAt(x, z).some((w) => y < w.top - STEP && distToSegment(x, z, w.a, w.b) < r)
      || (this.trunks.get(cellOf(x, z)) ?? []).some((t) => Math.hypot(x - t.at[0], z - t.at[1]) < t.r - 0.001);
  }

  /** y = height of the feet. */
  isFree(x: number, z: number, y = 0): boolean {
    const { minX, maxX, minZ, maxZ } = this.map.bounds;
    return x > minX + 1 && x < maxX - 1 && z > minZ + 1 && z < maxZ - 1
      && (!this.fence || inRect(x, z, this.fence, PLAYER_RADIUS - 0.001)) && !this.nearWall(x, z, y) && !this.insideBuilding(x, z, y) && !this.inWater(x, z);
  }

  /** Moves a player by (dx, dz), sliding along walls and shores. */
  move(x: number, z: number, dx: number, dz: number, y = 0): Pt {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_STEP));
    for (let i = 0; i < steps; i++) [x, z] = this.step(x, z, dx / steps, dz / steps, y);
    return [x, z];
  }

  private step(x: number, z: number, dx: number, dz: number, y: number): Pt {
    let nx = x + dx, nz = z + dz;
    for (let pass = 0; pass < 3; pass++) {
      if (this.fence) {
        const [x0, z0, x1, z1] = this.fence;
        nx = Math.max(x0 + PLAYER_RADIUS, Math.min(x1 - PLAYER_RADIUS, nx)); nz = Math.max(z0 + PLAYER_RADIUS, Math.min(z1 - PLAYER_RADIUS, nz));
      }
      for (const { at, r } of this.trunks.get(cellOf(nx, nz)) ?? []) {
        const px = nx - at[0], pz = nz - at[1], d = Math.hypot(px, pz);
        if (d < r && d > 1e-6) { nx += (px / d) * (r - d); nz += (pz / d) * (r - d); }
      }
      for (const { a, b, top } of this.wallsAt(nx, nz)) {
        if (y >= top - STEP) continue; // jumped over the edge
        const ex = b[0] - a[0], ez = b[1] - a[1];
        const len = ex * ex + ez * ez;
        if (!len) continue;
        const t = Math.max(0, Math.min(1, ((nx - a[0]) * ex + (nz - a[1]) * ez) / len));
        const px = nx - a[0] - ex * t, pz = nz - a[1] - ez * t;
        const d = Math.hypot(px, pz);
        if (d < PLAYER_RADIUS && d > 1e-6) {
          nx += (px / d) * (PLAYER_RADIUS - d);
          nz += (pz / d) * (PLAYER_RADIUS - d);
        }
      }
    }
    // Rounded like the stored position before the check: rounding afterwards could put it a hair inside a wall.
    nx = Math.fround(nx); nz = Math.fround(nz);
    if (this.isFree(nx, nz, y)) return [nx, nz];
    if (this.isFree(nx, z, y)) return [nx, z];
    if (this.isFree(x, nz, y)) return [x, nz];
    return [x, z];
  }

  /** Closest free spot, searching outwards in rings. */
  nearestFree(x: number, z: number): Pt {
    for (let r = 0; r < 120; r += 1) {
      const n = Math.max(1, Math.ceil(r * 4));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const px = Math.fround(x + Math.cos(a) * r), pz = Math.fround(z + Math.sin(a) * r);
        if (this.isFree(px, pz)) return [px, pz];
      }
    }
    return [x, z];
  }

  /** Fraction (0..1) of a 3D segment that is clear of building walls. Used by the camera. */
  clearFraction(from: [number, number, number], to: [number, number, number]): number {
    const dx = to[0] - from[0], dz = to[2] - from[2];
    const seen = new Set<Wall>();
    const steps = Math.ceil(Math.hypot(dx, dz) / 2) + 1;
    for (let i = 0; i <= steps; i++) {
      for (const w of this.wallsAt(from[0] + (dx * i) / steps, from[2] + (dz * i) / steps)) seen.add(w);
    }
    let best = 1;
    for (const { a, b, height } of seen) {
      const ex = b[0] - a[0], ez = b[1] - a[1];
      const den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const ax = a[0] - from[0], az = a[1] - from[2];
      const t = (ax * ez - az * ex) / den;
      const u = (ax * dz - az * dx) / den;
      if (t > 0 && t < best && u >= 0 && u <= 1 && from[1] + (to[1] - from[1]) * t < height) best = t;
    }
    return best;
  }
}
