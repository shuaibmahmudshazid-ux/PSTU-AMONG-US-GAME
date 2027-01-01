import { createBridge } from './bridge.ts';
import { createCementBridges } from './pirtola-bridge.ts';
import { LIBRARY_AT, LIBRARY_TOP } from '../../shared/library.ts';
import * as THREE from 'three';
import { buildingHeight, FLOOR_HEIGHT, PARAPET, type Building, type GameMap, type Pt } from '../../shared/map.ts';
import { pointInRing } from '../../shared/collision.ts';
import { createMainGate } from './main-gate.ts';
import { createHighwayTower, HIGHWAY_TOWER_ID } from './highway-tower.ts';
import { ADMIN_BUILDING_ID, createAdminBuilding } from './admin-building.ts';
import { createTransportSection, TRANSPORT_IDS } from './transport-section.ts';
import { createHealthCentre, HEALTH_CENTRE_ID } from './health-centre.ts';
import { createFirstGate } from './first-gate.ts';
import { createShahidMinar } from './shahid-minar.ts';
import { createRoadside } from './roadside.ts';
import { createDetails, drawnOutline, STYLES, styleOf, type Style, type StyleName } from './facades.ts';
import { Painter } from './paint.ts';
import { canvasTexture, weather } from './textures.ts';
import { applySurfaceNoise, campusEnvMap, getGatePbrKit, makeFacadePbrMaterial } from './pbr.ts';
import { addGround, afterGround, trimBuried } from './ground.ts';
import { createBazaar } from './bazaar.ts';
import { createOuterGateBuildings } from './outer-gates.ts';
import { createNewBuilding } from './new-building.ts';
import { createGirlsHall } from './girls-hall.ts';
import { GIRLS_HALL_IDS } from '../../shared/girls-hall.ts';
import { createCentralMosqueExtension } from './central-mosque.ts';
import { createEastSideFaculties } from './east-faculties.ts';
import { REPLACED_OUTER_BUILDING_IDS } from '../../shared/outer-gates.ts';
import { createCampusDetails } from './campus.ts';
import { createSherEBanglaHall } from './sher-e-bangla.ts';
import type { RoadShape } from '../../shared/roads.ts';
import { SKY, SUN } from './sky.ts';

const area = (ring: Pt[]) => ring.reduce((s, [x, z], i) => {
  const [nx, nz] = ring[(i + 1) % ring.length];
  return s + x * nz - nx * z;
}, 0);
const oriented = (ring: Pt[], positive: boolean) => (area(ring) > 0 === positive ? ring : [...ring].reverse());

/** Collects triangles of many shapes so each layer is a single draw call. */
class Batch {
  pos: number[] = []; normal: number[] = []; color: number[] = []; uv: number[] = []; index: number[] = [];

  wall(a: Pt, b: Pt, y0: number, y1: number, c: THREE.Color, bays = 1, floors = 1) {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (!len) return;
    const i = this.pos.length / 3;
    this.pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
    this.uv.push(0, 0, bays, 0, bays, floors, 0, floors);
    for (let k = 0; k < 4; k++) {
      this.normal.push(dz / len, 0, -dx / len);
      const shade = k < 2 && y0 < 0.5 && y1 > 2 ? 0.8 : 1; // walls darken a little towards the ground
      this.color.push(c.r * shade, c.g * shade, c.b * shade);
    }
    this.index.push(i, i + 3, i + 1, i + 1, i + 3, i + 2);
  }

  flat(outer: Pt[], holes: Pt[][], y: number, c: THREE.Color, down = false) {
    const v = (r: Pt[]) => r.map(([x, z]) => new THREE.Vector2(x, -z));
    const o = v(oriented(outer, false)), h = holes.map((r) => v(oriented(r, true)));
    const i = this.pos.length / 3;
    for (const p of [o, ...h].flat()) {
      this.pos.push(p.x, y, -p.y); this.normal.push(0, down ? -1 : 1, 0);
      this.color.push(c.r, c.g, c.b); this.uv.push(0, 0);
    }
    for (const t of THREE.ShapeUtils.triangulateShape(o, h)) this.index.push(i + t[0], i + t[down ? 2 : 1], i + t[down ? 1 : 2]);
  }

  mesh(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.index);
    const m = new THREE.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

/** Pale brick pattern, tinted by the vertex colour. One tile is 1 m wide and 0.8 m high. */
const tintBrick = () => canvasTexture(256, 256, (g) => {
  g.fillStyle = '#d8d0c8'; g.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    for (let i = -1; i < 4; i++) {
      const k = 225 + ((row * 7 + ((i + 4) % 4) * 5) % 6) * 6;
      g.fillStyle = `rgb(${k},${k},${k})`;
      g.fillRect(i * 64 + (row % 2 ? 32 : 0) + 1, row * 32 + 2, 62, 28);
    }
  }
});

function addBuildings(scene: THREE.Scene, map: GameMap, maxAnisotropy: number) {
  const walls = new Map<StyleName, Batch>(), plain = new Batch(), brick = new Batch();
  const roof = new THREE.Color(0xb0aaa0), white = new THREE.Color(0xffffff);
  const color = (hex: number) => new THREE.Color(hex);
  const tanks = new Painter();
  /** Black water tanks and a stair house, on roofs that have room for them. */
  const addRoofItems = (b: Building, h: number) => {
    if (b.levels < 2 || b.kind === 'construction' || b.kind === 'academic') return;
    const free = (x: number, z: number, r: number) => [[-r, -r], [r, -r], [r, r], [-r, r]].every(([i, j]) =>
      pointInRing(x + i, z + j, b.outer) && !b.holes.some((o) => pointInRing(x + i, z + j, o)));
    const [cx, cz] = b.center;
    for (let r = 0; r < 60; r += 3) for (let a = 0; a < 6.28; a += 0.8) {
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (!free(x, z, 3.2)) continue;
      tanks.at(x, z, 0, h);
      tanks.box([-2.6, 0.4], [0, 2.3], [-1.6, 1.6], 0xcac5b8); tanks.box([-2.8, 0.6], [2.3, 2.45], [-1.8, 1.8], 0xb3aea2);
      for (const u of [-1.7, -0.4]) tanks.drum(u, 0, 0.55, 0.55, [2.45, 3.6], 0x23262a, 12);
      return;
    }
  };
  map.buildings.forEach((b) => {
    if (b.id === 'e8' || b.id === HIGHWAY_TOWER_ID || b.id === ADMIN_BUILDING_ID || TRANSPORT_IDS.has(b.id) || b.id === HEALTH_CENTRE_ID || REPLACED_OUTER_BUILDING_IDS.has(b.id) || GIRLS_HALL_IDS.has(b.id)) return; // rendered as bespoke landmarks
    const h = b.levels * FLOOR_HEIGHT, outer = drawnOutline(b);
    const rings = [{ ring: oriented(outer, true), yard: false }, ...b.holes.map((r) => ({ ring: oriented(r, false), yard: true }))];
    for (const { ring, yard } of rings) {
      ring.forEach((a, i) => {
        const e = ring[(i + 1) % ring.length], len = Math.hypot(e[0] - a[0], e[1] - a[1]);
        if (len < 0.01) return;
        const name = styleOf(b, a, e, yard), st: Style = STYLES[name];
        const bays = name === 'library' ? 0 : Math.round(len / 3.2), solid = color(st.solid);
        const t: Pt = [(e[0] - a[0]) / len, (e[1] - a[1]) / len];
        const at = (s: number, d: number): Pt => [a[0] + t[0] * s + t[1] * d, a[1] + t[1] * s - t[0] * d];
        /** Box standing out from the wall between s0 and s1. */
        const slab = (s0: number, s1: number, y0: number, y1: number, d: number, c: THREE.Color, asBrick = false) => {
          const [p, q, r, s] = [at(s0, 0), at(s0, d), at(s1, d), at(s1, 0)], k = asBrick ? brick : plain;
          const v = asBrick ? (y1 - y0) / 0.8 : 1;
          k.wall(p, q, y0, y1, c, d, v); k.wall(q, r, y0, y1, c, s1 - s0, v); k.wall(r, s, y0, y1, c, d, v);
          plain.flat([p, q, r, s], [], y1, c);
          if (y0 > 0.1) plain.flat([p, q, r, s], [], y0, c, true);
        };
        // A long wall of the Agriculture Faculty is plastered; its stair towers are brick.
        if (bays && !(name === 'agriculture' && len < 10)) {
          if (!walls.has(name)) walls.set(name, new Batch());
          walls.get(name)!.wall(a, e, 0, h, white, bays, b.levels);
          const w = len / bays, { band, column, shade, panel } = st;
          if (band) for (let f = 1; f < b.levels; f++) slab(0, len, f * FLOOR_HEIGHT - band.h / 2, f * FLOOR_HEIGHT + band.h / 2, band.d, color(band.color));
          if (panel) for (let n = 1; n < bays; n += panel.every) slab(n * w - 0.75, n * w + 0.75, 0, h, 0.36, color(panel.color));
          if (column) for (let n = 0; n <= bays; n += column.every) {
            const mid = Math.min(len - column.w / 2, Math.max(column.w / 2, n * w));
            slab(mid - column.w / 2, mid + column.w / 2, 0, h, column.d, color(column.color), column.brick);
          }
          if (shade) for (let f = 0; f < b.levels; f++) for (let n = 0; n < bays; n++) {
            slab((n + 0.12) * w, (n + 0.88) * w, f * FLOOR_HEIGHT + 2.5, f * FLOOR_HEIGHT + 2.62, 0.45, color(shade));
          }
        } else if (st.brick) brick.wall(a, e, 0, h, solid, len, h / 0.8);
        else plain.wall(a, e, 0, h, solid);
        if (st.plinth) slab(0, len, 0, 0.4, 0.05, color(st.plinth));

        const trim = color(st.parapet), o = st.cornice;
        const up = name === 'library' && Math.min(a[0], e[0]) < LIBRARY_AT[0] - 0.5 ? LIBRARY_TOP - h : PARAPET;
        if (name === 'library') brick.wall(a, e, h, h + up, trim, len, up / 0.8); else plain.wall(a, e, h, h + up, trim);
        plain.wall(e, a, h, h + up, trim);
        if (o) slab(-o * 0.4, len + o * 0.4, h - 0.12, h + 0.35, o, trim);
      });
    }
    plain.flat(outer, b.holes, h, roof);
    addRoofItems(b, h);
  });
  for (const [name, batch] of walls) {
    const t = canvasTexture(512, 512, (g) => { STYLES[name].paint(g); weather(g); });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, maxAnisotropy);
    scene.add(batch.mesh(makeFacadePbrMaterial(t, Boolean((STYLES[name] as Style).brick))));
  }
  const b = tintBrick();
  b.wrapS = b.wrapT = THREE.RepeatWrapping;
  const kit = getGatePbrKit(Math.min(8, maxAnisotropy));
  scene.add(
    brick.mesh(new THREE.MeshStandardMaterial({
      vertexColors: true, map: b, normalMap: kit.terracotta.normalMap, normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.84, metalness: 0.04, envMap: campusEnvMap(), envMapIntensity: 0.35,
    })),
    plain.mesh(new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.82, metalness: 0.04, envMap: campusEnvMap(), envMapIntensity: 0.32,
    })),
    tanks.mesh(), createDetails((id) => map.buildings.find((x) => x.id === id)!.levels * FLOOR_HEIGHT),
  );
}

function addLandmarks(scene: THREE.Scene, map: GameMap, maxAnisotropy: number, roads: Map<string, RoadShape>) {
  const mainGate = createMainGate(map, maxAnisotropy);
  if (mainGate) scene.add(mainGate);
  const admin = createAdminBuilding(map, maxAnisotropy);
  if (admin) scene.add(admin);
  const firstGate = createFirstGate(map);
  if (firstGate) scene.add(firstGate);
  const minar = createShahidMinar(map);
  if (minar) scene.add(minar);
  scene.add(createRoadside(roads), createCampusDetails(roads), createSherEBanglaHall(), createTransportSection(), createHealthCentre(), createCentralMosqueExtension(maxAnisotropy), createEastSideFaculties(maxAnisotropy), createBazaar(map), createOuterGateBuildings(), createNewBuilding(maxAnisotropy), createGirlsHall(maxAnisotropy), createHighwayTower(map));
}

export function buildScene(map: GameMap, maxAnisotropy: number, roads: Map<string, RoadShape>): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 110, 560);
  scene.add(new THREE.HemisphereLight(0xd4e8ff, 0x7a7652, 1.45));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.75);
  sun.name = 'sun';
  sun.position.copy(SUN);
  scene.add(sun, sun.target);
  addBuildings(scene, map, maxAnisotropy);
  addLandmarks(scene, map, maxAnisotropy, roads);
  const bridges = [createBridge(), createCementBridges()];
  scene.add(...bridges);
  scene.traverse((o) => { if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) o.castShadow = o.receiveShadow = true; });
  for (const bridge of bridges) bridge.traverse((o) => { if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) { afterGround(o); trimBuried(map, o); } });
  addGround(scene, map, maxAnisotropy, roads);
  applySurfaceNoise(scene);
  // Nothing built here ever moves (but the sun with its shadow does): its matrices are worked out once, not in every frame.
  scene.updateMatrixWorld(true);
  for (const root of scene.children) if (root !== sun && root !== sun.target) root.traverse((o) => { o.matrixAutoUpdate = false; });
  return scene;
}

export const labelHeight = (b: Building) => buildingHeight(b) + 2.5; // above the roof, clear of the signs
