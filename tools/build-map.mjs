// Converts raw OSM data to the game map (meters). x = east, z = south, y = up.
// Usage: node tools/build-map.mjs
import { readFileSync, writeFileSync } from 'node:fs';

import * as extras from './map-extras.mjs';

const here = (p) => new URL(p, import.meta.url);
const raw = JSON.parse(readFileSync(here('./data/osm-raw.json'), 'utf8')).elements;
const overrides = JSON.parse(readFileSync(here('./map-overrides.json'), 'utf8'));

const ORIGIN = { lat: 22.4648, lon: 90.3845 };
const BOUNDS = { minX: -440, maxX: 580, minZ: -260, maxZ: 290 };
const M_LAT = 110740;
const M_LON = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const DEFAULT_LEVELS = 2;
const ROAD_WIDTH = {
  secondary: 8, unclassified: 6, residential: 5, living_street: 4.5,
  service: 4, footway: 2.4, path: 2.4, bridleway: 2.4,
};

const r2 = (n) => Math.round(n * 100) / 100;
const project = (p) => [r2((p.lon - ORIGIN.lon) * M_LON), r2(-(p.lat - ORIGIN.lat) * M_LAT)];
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const inBounds = ([x, z]) => x >= BOUNDS.minX && x <= BOUNDS.maxX && z >= BOUNDS.minZ && z <= BOUNDS.maxZ;

const area = (ring) => ring.reduce((s, [x, z], i) => {
  const [nx, nz] = ring[(i + 1) % ring.length];
  return s + x * nz - nx * z;
}, 0) / 2;
const openRing = (pts) => {
  const out = pts.filter((p, i) => i === 0 || !same(p, pts[i - 1]));
  if (out.length > 1 && same(out[0], out.at(-1))) out.pop();
  return out;
};
const inside = ([x, z], ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
const centroid = (ring) => {
  const a = area(ring);
  if (Math.abs(a) < 0.01) return ring[0];
  let cx = 0, cz = 0;
  ring.forEach(([x, z], i) => {
    const [nx, nz] = ring[(i + 1) % ring.length];
    const k = x * nz - nx * z;
    cx += (x + nx) * k; cz += (z + nz) * k;
  });
  return [r2(cx / (6 * a)), r2(cz / (6 * a))];
};

/** Joins the member ways of a multipolygon into closed rings. */
function stitch(ways) {
  const left = ways.map((w) => w.slice());
  const rings = [];
  while (left.length) {
    const ring = left.pop();
    while (!same(ring[0], ring.at(-1))) {
      const i = left.findIndex((w) => same(w[0], ring.at(-1)) || same(w.at(-1), ring.at(-1)));
      if (i < 0) break;
      const next = left.splice(i, 1)[0];
      if (!same(next[0], ring.at(-1))) next.reverse();
      ring.push(...next.slice(1));
    }
    rings.push(openRing(ring));
  }
  return rings.filter((r) => r.length >= 3);
}

const EDGES = [
  { in: (p) => p[0] >= BOUNDS.minX, axis: 0, at: BOUNDS.minX },
  { in: (p) => p[0] <= BOUNDS.maxX, axis: 0, at: BOUNDS.maxX },
  { in: (p) => p[1] >= BOUNDS.minZ, axis: 1, at: BOUNDS.minZ },
  { in: (p) => p[1] <= BOUNDS.maxZ, axis: 1, at: BOUNDS.maxZ },
];
const cut = (a, b, e) => {
  const t = (e.at - a[e.axis]) / (b[e.axis] - a[e.axis]);
  const p = [r2(a[0] + (b[0] - a[0]) * t), r2(a[1] + (b[1] - a[1]) * t)];
  p[e.axis] = e.at;
  return p;
};
function clipRing(ring) {
  for (const e of EDGES) {
    const out = [];
    ring.forEach((b, i) => {
      const a = ring.at(i - 1);
      if (e.in(a) !== e.in(b)) out.push(cut(a, b, e));
      if (e.in(b)) out.push(b);
    });
    ring = out;
    if (!ring.length) return [];
  }
  return openRing(ring);
}
function clipLine(line) {
  let parts = [line];
  for (const e of EDGES) {
    const next = [];
    for (const part of parts) {
      let cur = [];
      part.forEach((b, i) => {
        const a = part[i - 1];
        if (a && e.in(a) !== e.in(b)) {
          const c = cut(a, b, e);
          if (e.in(a)) { cur.push(c); next.push(cur); cur = []; } else cur = [c];
        }
        if (e.in(b)) cur.push(b);
      });
      if (cur.length > 1) next.push(cur);
    }
    parts = next.filter((p) => p.length > 1);
  }
  return parts;
}

const map = {
  attribution: '© OpenStreetMap contributors (ODbL)',
  origin: ORIGIN, bounds: BOUNDS,
  campus: [], buildings: [], water: [], areas: [], roads: [], points: [], trees: [], rows: [], houses: [],
};

for (const el of raw) {
  const id = el.type[0] + el.id;
  const fix = overrides[id] ?? {};
  if (fix.hide) continue;
  const t = el.tags ?? {};
  const name = fix.name ?? t['name:en'] ?? t.name ?? '';

  if (el.type === 'node') {
    const at = project(el);
    if (!name || !inBounds(at)) continue;
    const kind = t.barrier === 'gate' ? 'gate' : t.historic === 'memorial' ? 'memorial' : 'place';
    map.points.push({ id, name, kind, at: fix.at ?? at });
    continue;
  }

  let outers, holes = [];
  if (el.type === 'relation') {
    const ways = (role) => el.members
      .filter((m) => m.geometry && (role === 'inner') === (m.role === 'inner'))
      .map((m) => m.geometry.map(project));
    outers = stitch(ways('outer'));
    holes = stitch(ways('inner'));
  } else {
    const line = el.geometry.map(project);
    if (t.highway) {
      for (const points of clipLine(line)) {
        map.roads.push({
          id, name, kind: t.highway, points,
          width: Math.min(parseFloat(t.width) || ROAD_WIDTH[t.highway] || 3, 10),
          surface: t.surface ?? '', bridge: t.bridge === 'yes',
        });
      }
      continue;
    }
    if (!same(line[0], line.at(-1))) continue;
    outers = [openRing(line)];
  }

  if (t.amenity === 'university' && !t.building) { map.campus.push(...outers); continue; }

  for (const outer of outers) {
    if (outer.length < 3) continue;
    if (t.building) {
      if (!inBounds(centroid(outer))) continue;
      const tagged = Math.floor(parseFloat(t['building:levels']));
      const levels = fix.levels ?? (tagged > 0 ? tagged : null);
      map.buildings.push({
        id, name,
        kind: /faculty|annex|library|administrative/i.test(name) ? 'academic'
          : /\bhall\b/i.test(name) && !/cinema/i.test(name) ? 'hall'
          : t.building === 'university' ? 'campus' : 'other',
        levels: levels ?? DEFAULT_LEVELS, levelsKnown: levels !== null,
        outer, holes: holes.filter((h) => inside(h[0], outer)), center: centroid(outer),
      });
    } else {
      const ring = clipRing(outer);
      if (ring.length < 3) continue;
      const item = { id, name, ring, center: centroid(ring) };
      if (t.natural === 'water') map.water.push(item);
      else if (t.leisure || t.landuse) map.areas.push(item);
    }
  }
}

// A named point inside an unnamed building is that building's name.
map.points = map.points.filter((p) => {
  const b = map.buildings.find((b) => inside(p.at, b.outer));
  if (b && !b.name) b.name = p.name;
  return !b && !map.buildings.some((b) => b.name === p.name);
});

const boxRing = ([w, n, e, s]) => [[w, n], [e, n], [e, s], [w, s]];
const osmBuildings = [...map.buildings];
for (const { box, ...b } of extras.buildings) {
  const outer = boxRing(box);
  for (const o of osmBuildings) {
    if (outer.some((p) => inside(p, o.outer)) || o.outer.some((p) => inside(p, outer))) {
      console.warn(`Extra ${b.id} overlaps ${o.id} ${o.name}`);
    }
  }
  map.buildings.push({ ...b, levelsKnown: false, outer, holes: [], center: centroid(outer) });
}
for (const { box, ...w } of extras.water) map.water.push({ ...w, ring: boxRing(box), center: centroid(boxRing(box)) });
for (const a of extras.areas) map.areas.push({ ...a, center: centroid(a.ring) });
map.trees = extras.trees;
map.rows = extras.treeRows;
for (const w of extras.ponds) map.water.push({ ...w, center: centroid(w.ring) });
for (const r of extras.roads) map.roads.push({ surface: '', bridge: false, ...r });
map.points.push(...extras.points);

// Shops and houses: put one wherever its whole footprint is clear.
const segDist = ([x, z], a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** Map point of a house: u along its front, v towards the street. */
const spot = (h, u, v) => [r2(h.at[0] + Math.cos(h.a) * u + Math.sin(h.a) * v), r2(h.at[1] - Math.sin(h.a) * u + Math.cos(h.a) * v)];
function place(h, gap) {
  const n = 7, big = { u: h.w / 2 + 0.4, v: h.d / 2 + 0.4 };
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const p = spot(h, big.u * ((2 * i) / n - 1), big.v * ((2 * j) / n - 1));
    if (!inBounds(p) || map.buildings.some((b) => inside(p, b.outer)) || map.water.some((w) => inside(p, w.ring))
      || map.areas.some((a) => inside(p, a.ring))
      || map.roads.some((r) => r.points.some((q, k) => k && segDist(p, r.points[k - 1], q) < r.width / 2 + 0.5))) return;
  }
  const near = (o) => {
    const c = Math.cos(o.a), s = Math.sin(o.a);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const p = spot(h, (h.w / 2) * ((2 * i) / n - 1), (h.d / 2) * ((2 * j) / n - 1)), x = p[0] - o.at[0], z = p[1] - o.at[1];
      if (Math.abs(x * c - z * s) < o.w / 2 + gap && Math.abs(x * s + z * c) < o.d / 2 + gap) return true;
    }
    return false;
  };
  if (map.houses.some(near)) return;
  map.houses.push({ ...h, at: h.at.map(r2), a: r2(h.a), w: r2(h.w), d: r2(h.d), ring: [spot(h, -h.w / 2, -h.d / 2), spot(h, h.w / 2, -h.d / 2), spot(h, h.w / 2, h.d / 2), spot(h, -h.w / 2, h.d / 2)] });
}
for (const { line, width } of extras.shopStreets) line.slice(1).forEach((b, i) => {
  const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  for (const side of [-1, 1]) {
    const out = [t[1] * side, -t[0] * side]; // towards the street
    for (let s = 2; s < len - 1;) {
      const w = 3.4 + rnd() * 1.6, d = 4 + rnd() * 2, off = width / 2 + 1.2 + d / 2;
      place({ kind: 'shop', at: [a[0] + t[0] * (s + w / 2) - out[0] * off, a[1] + t[1] * (s + w / 2) - out[1] * off], a: Math.atan2(out[0], out[1]), w, d, h: r2(2.7 + rnd() * 0.7), tone: Math.floor(rnd() * 8) }, 0.12);
      s += w + (rnd() < 0.18 ? 2.6 : 0.3); // now and then a way through
    }
  }
});
for (const { box: [w, n, e, s], spacing } of extras.houseBlocks) {
  for (let x = w; x < e; x += spacing) for (let z = n; z < s; z += spacing) {
    place({ kind: 'house', at: [x + rnd() * spacing * 0.5, z + rnd() * spacing * 0.5], a: Math.floor(rnd() * 4) * 1.5708 + (rnd() - 0.5) * 0.3, w: 6 + rnd() * 4, d: 5 + rnd() * 2, h: r2(2.6 + rnd() * 0.5), tone: Math.floor(rnd() * 8) }, 2);
  }
}

writeFileSync(here('../shared/pstu-map.json'), JSON.stringify(map));
console.log(Object.fromEntries(Object.entries(map).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length])));
const unknown = map.buildings.filter((b) => !b.levelsKnown);
console.log(`Floor count unknown (${unknown.length}):`, unknown.filter((b) => b.name).map((b) => `${b.id} ${b.name}`).join(', '));
console.log('Unnamed buildings:', map.buildings.filter((b) => !b.name).length);
