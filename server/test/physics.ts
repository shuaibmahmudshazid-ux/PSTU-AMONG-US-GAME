// Checks movement without a server. Usage: npm run test:physics
import { deckHeight, LENGTH, onBridge, TOP } from '../../shared/bridge.ts';
import { CollisionWorld, pointInRing } from '../../shared/collision.ts';
import { map } from '../../shared/map.ts';
import { BENCHES } from '../../shared/campus-props.ts';
import { FENCES, PLANTERS } from '../../shared/roadside.ts';
import { startSpot } from '../../shared/game.ts';
import { ZONE_BY_ID } from '../../shared/zones.ts';
import { TASKS } from '../../shared/tasks.ts';
import { atRest, type Body, KEY_JUMP, KEY_RUN, place, pushApart, RUN, simulate, TICK, WALK } from '../../shared/physics.ts';

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) failed++; };
const t0 = performance.now(), world = new CollisionWorld(map);
console.log(`     world ready in ${(performance.now() - t0).toFixed(0)} ms, ${world.trees.length} trees`);
const body = (x: number, z: number): Body => { const b = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }; place(b, [x, z]); return b; };
const go = (b: Body, n: number, dx = 0, dz = 0, keys = 0) => { for (let i = 0; i < n; i++) simulate(world, b, [0, dx, dz, keys]); };
const speed = (b: Body) => Math.hypot(b.vx, b.vz);
/** Walks at a point and reports the highest and the closest it got. */
const towards = (b: Body, x: number, z: number, n: number, keys: (b: Body, d: number) => number) => {
  let near = Infinity, high = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(x - b.x, z - b.z);
    if (d < 0.2) { simulate(world, b, [0, 0, 0, 0]); near = Math.min(near, d); continue; }
    simulate(world, b, [0, Math.round(((x - b.x) / d) * 100), Math.round(((z - b.z) / d) * 100), keys(b, d)]);
    near = Math.min(near, Math.hypot(x - b.x, z - b.z)); high = Math.max(high, b.y);
  }
  return { near, high };
};

// Speed builds up and dies down.
const { table } = ZONE_BY_ID.get('pond')!, open = startSpot(world, table, 2, 8).at, b = body(...open);
go(b, 1, 0, -100, KEY_RUN); const first = speed(b);
go(b, 14, 0, -100, KEY_RUN);
check('speed builds up to a run', first < 2 && Math.abs(speed(b) - RUN) < 0.05, `${first.toFixed(1)} then ${speed(b).toFixed(2)} m/s`);
const z0 = b.z; go(b, 15);
check('stops within a metre or so', atRest(world, b) && Math.abs(b.z - z0) < 1.3, `${Math.abs(b.z - z0).toFixed(2)} m`);
go(b, 12, 100, 100); check('diagonal is not faster', speed(b) <= WALK + 0.01, speed(b).toFixed(2));

// Jump.
const j = body(...open); let top = 0, ticks = 0;
simulate(world, j, [0, 0, 0, KEY_JUMP]);
while (!atRest(world, j) && ticks++ < 200) { top = Math.max(top, j.y); simulate(world, j, [0, 0, 0, KEY_JUMP]); if (j.y === 0) break; }
check('jump height', top > 0.7 && top < 1, `${top.toFixed(2)} m, ${(ticks * TICK).toFixed(2)} s in the air`);

// Things to jump on, and things that must stop you.
for (const [name, at, h] of [['bench', BENCHES[1].at, 0.47], ['planter', [PLANTERS[0][0] + 0.9, PLANTERS[0][1]], 0.5]] as const) {
  const [x, z] = at, from = world.nearestFree(x + 3.2, z), walk = body(...from), jump = body(...from);
  const a = towards(walk, x, z, 90, () => 0);
  check(`${name}: walking does not get on it`, a.high === 0 && a.near > 0.2, `${a.near.toFixed(2)} m away`);
  towards(jump, x, z, 90, (q, d) => (q.y === 0 && d < 2.2 ? KEY_JUMP : 0));
  check(`${name}: jumping does`, Math.abs(jump.y - h) < 0.01 && atRest(world, jump), `y ${jump.y.toFixed(2)}`);
  towards(jump, ...from, 90, () => 0); // back the way it came
  check(`${name}: steps off again`, jump.y === 0 && world.isFree(jump.x, jump.z));
}
{ // Just behind the bench seat there is nothing to stand on.
  const { at: [x, z], a } = BENCHES[1], q = body(x - Math.sin(a) * 0.65, z - Math.cos(a) * 0.65); q.y = Math.fround(0.47);
  go(q, 30); check('slips off an edge', q.y === 0 && atRest(world, q) && world.isFree(q.x, q.z));
}
const [f0, f1] = FENCES[2].line.slice(1), fence = [(f0[0] + f1[0]) / 2, (f0[1] + f1[1]) / 2], jumper = body(...world.nearestFree(fence[0] - 3, fence[1]));
go(jumper, 90, 100, 0, KEY_RUN | KEY_JUMP);
check('low brick wall cannot be jumped', jumper.x < fence[0], `x ${jumper.x.toFixed(2)}, wall ${fence[0].toFixed(2)}`);

let through = 0, tried = 0;
for (const { at: [x, z] } of world.trees) {
  if (!world.isFree(x + 2, z)) continue;
  const q = body(x + 2, z); tried++;
  for (let i = 0; i < 20; i++) { simulate(world, q, [0, -100, 0, KEY_RUN]); if (Math.hypot(q.x - x, q.z - z) < 0.45) { through++; break; } }
}
check('nobody runs through a trunk', tried > 500 && !through, `${tried} trees`);
check('start and lobby spots are free', Array.from({ length: 15 }, (_, i) => startSpot(world, table, i, 15).at).every((p) => world.isFree(...p)));

// Overlapping players slide apart, also when they stand on exactly the same spot.
const crowd = Array.from({ length: 15 }, () => body(...startSpot(world, table, 0, 8).at));
for (let i = 0; i < 300; i++) pushApart(world, crowd);
const gaps = crowd.flatMap((p, i) => crowd.slice(i + 1).map((q) => Math.hypot(p.x - q.x, p.z - q.z)));
check('a pile of 15 spreads out', Math.min(...gaps) > 0.45 && crowd.every((p) => world.isFree(p.x, p.z)), `closest ${Math.min(...gaps).toFixed(2)} m`);

// Nil Komol Shetu: over the water in both directions, never off the side, onto both platforms.
const bridge = (u: number, v: number) => body(...onBridge([u, v]));
for (const [name, u, s] of [['north', -1, 1], ['south', LENGTH + 1, -1]] as const) {
  const b = bridge(u, 0), end = onBridge([u + s * (LENGTH + 2), 0]);
  let high = 0, off = 0, steps = 0;
  for (; steps < 300 && Math.hypot(end[0] - b.x, end[1] - b.z) > 0.5; steps++) {
    const d = Math.hypot(end[0] - b.x, end[1] - b.z);
    simulate(world, b, [0, Math.round(((end[0] - b.x) / d) * 100), Math.round(((end[1] - b.z) / d) * 100), KEY_RUN]);
    high = Math.max(high, b.y); off = Math.max(off, Math.abs(b.y - Math.max(0, deckHeight(b.x, b.z))));
  }
  check(`runs over the bridge to the ${name}`, steps < 130 && Math.abs(high - TOP) < 0.01 && off < 0.01 && b.y === 0, `${(steps * TICK).toFixed(1)} s, up to ${high.toFixed(2)} m, ${off.toFixed(3)} m off the planks`);
}
let wet = 0;
for (const [u, v] of [[6, 0], [12, 0], [16.5, -4], [22.4, 2.4], [27, 0]]) for (let a = 0; a < 6.28; a += 0.4) {
  const b = bridge(u, v);
  go(b, 60, Math.round(Math.sin(a) * 100), Math.round(Math.cos(a) * 100), KEY_RUN | KEY_JUMP);
  if (map.water.some((w) => pointInRing(b.x, b.z, w.ring)) && deckHeight(b.x, b.z) < 0) wet++;
}
check('nobody gets over the railing', !wet, `${wet} in the water`);
check('pavilion and umbrella can be entered', [[-4, 16.5], [3, 21.2]].every(([v, u]) => {
  const b = bridge(u, 0), t = onBridge([u, v]);
  for (let i = 0; i < 60; i++) { const d = Math.hypot(t[0] - b.x, t[1] - b.z) || 1; simulate(world, b, [0, Math.round(((t[0] - b.x) / d) * 100), Math.round(((t[1] - b.z) / d) * 100), 0]); }
  return Math.hypot(t[0] - b.x, t[1] - b.z) < 0.4;
}));

// Task stands and tables: only in the world of a game.
const game = world.fenced(ZONE_BY_ID.get('pond')!.rect), stand = TASKS.find((t) => t.zone === 'pond')!.at;
check('task stands and tables are solid in a game', !game.isFree(...stand) && !game.isFree(...table));
check('and not there while exploring', world.isFree(...stand) && world.isFree(...table));
// Things found by tools/solids.mjs: a bus, the tree bench and a wall of the Transport Section.
check('nobody walks into a parked bus', ([[-361.5, 80], [-358, 80.6], [-354, 74.2], [-344.5, 72.8]] as const).every(([x, z]) => !world.isFree(x, z)));

// Random running and jumping everywhere.
let bad = 0, sum = 0, n = 0; const t1 = performance.now();
for (let i = 0; i < 300; i++) {
  const c = map.buildings[i % map.buildings.length].center, q = body(...world.nearestFree(...c));
  let a = Math.random() * 6.28;
  for (let k = 0; k < 400; k++, n++) {
    if (Math.random() < 0.05) a = Math.random() * 6.28;
    simulate(world, q, [0, Math.round(Math.sin(a) * 100), Math.round(Math.cos(a) * 100), KEY_RUN | (Math.random() < 0.2 ? KEY_JUMP : 0)]);
    if (!world.isFree(q.x, q.z, q.y) || speed(q) > RUN + 0.01 || q.y > 1.8 || !Number.isFinite(q.x + q.y + q.z)) { bad++; break; }
  }
  for (let k = 0; k < 60; k++) simulate(world, q, [0, 0, 0, 0]);
  if (!atRest(world, q)) bad++;
}
sum = performance.now() - t1;
check('300 random runs stay legal', !bad, `${bad} bad, ${((sum / n) * 1000).toFixed(0)} µs per step`);
console.log(failed ? `${failed} FAILED` : 'All passed');
process.exit(failed ? 1 : 0);
