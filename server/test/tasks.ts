// Fake players finish the tasks. Usage: npm run test:tasks (own server on port 2597, clocks 10x faster, two tasks each).
import { spawn } from 'node:child_process';
import { Client } from '@colyseus/sdk';
import { CollisionWorld, pointInRing } from '../../shared/collision.ts';
import { map } from '../../shared/map.ts';
import { winner, type Role } from '../../shared/rules.ts';
import { startSpot } from '../../shared/game.ts';
import { ZONES } from '../../shared/zones.ts';
import { TASK_BY_ID, TASK_RANGE, TASKS } from '../../shared/tasks.ts';
import { KEY_RUN, Predictor, TICK } from '../../shared/physics.ts';
import { Paths } from './path.ts';

let failed = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) failed++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 5000) => { for (let t = 0; t < ms; t += 20) { if (f()) return true; await wait(20); } return f(); };
const world = new CollisionWorld(map), pond = ZONES.find((z) => z.id === 'pond')!, paths = new Paths(world.fenced(pond.rect), pond);

check('rules: all tasks done means the crew wins', winner(2, 5, 0) === 'crew' && winner(2, 5, 3) === '' && winner(2, 2, 3) === 'impostor');
for (const zone of ZONES) {
  const inside = world.fenced(zone.rect), p = new Paths(inside, zone), list = TASKS.filter((t) => t.zone === zone.id), spots = Array.from({ length: 15 }, (_, i) => startSpot(inside, zone.table, i, 15).at);
  const ways = list.map((t) => [t.id, Math.min(...spots.map(([x, z]) => p.distance(x, z, t.id)))] as const);
  check(`${zone.name}: 8 tasks, every one within reach of all 15 places`, list.length === 8 && ways.every(([, d]) => d >= 0), ways.map(([id, d]) => `${id} ${d.toFixed(0)}m`).join(', '));
  check(`${zone.name}: places around the table are free and not on top of each other`, spots.every(([x, z], i) => inside.isFree(x, z) && Math.hypot(x - zone.table[0], z - zone.table[1]) < 7 && spots.every(([a, b], j) => i === j || Math.hypot(a - x, b - z) > 0.6)));
  let out = 0;
  for (let n = 0; n < 60; n++) { let [x, z] = spots[n % 15], a = n; for (let i = 0; i < 1200; i++) { if (Math.random() < 0.02) a = Math.random() * 6.28; [x, z] = inside.move(x, z, Math.sin(a) * 0.4, Math.cos(a) * 0.4); if (!inside.isFree(x, z) || x < zone.rect[0] || x > zone.rect[2] || z < zone.rect[1] || z > zone.rect[3]) out++; } }
  check(`${zone.name}: nobody gets out`, out === 0);
}
check('no box stands in a wall, tree, road or water', TASKS.filter(({ at: [x, z], id }) => {
  const ok = !world.onRoad(x, z, 0.2) && !world.inWater(x, z) && !map.buildings.some((b) => [-0.35, 0.35].some((d) => pointInRing(x + d, z, b.outer) || pointInRing(x, z + d, b.outer))) && world.trees.every((t) => Math.hypot(t.at[0] - x, t.at[1] - z) > 1);
  if (!ok) console.log('     bad place:', id, world.onRoad(x, z, 0.2) ? 'road' : world.inWater(x, z) ? 'water' : 'tree or wall');
  return !ok;
}).length === 0);

const PORT = 2597;
const server = spawn(process.execPath, ['--import', './json-hook.mjs', 'src/index.ts'], { env: { ...process.env, PORT: String(PORT), LOGIN: 'off', HASTE: '10', TASKS: '2', ZONE: 'pond', TASK_POOL: 'pond,paris,store,fish' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise<void>((ok) => server.stdout.on('data', (d) => { if (String(d).includes('ready')) ok(); }));
console.info = () => {};
try {
  const client = () => new Client(`ws://localhost:${PORT}`), first = await client().create('campus', { name: 'P0' });
  const attach = (room: any) => {
    const b = { room, p: new Predictor(world), role: null as Role | null };
    room.onMessage('role', (r: Role) => { b.role = r; }); room.onMessage('killed', () => {}); room.onMessage('chat', () => {});
    room.onStateChange((s: any) => { const me = s.players.get(room.sessionId); if (me) b.p.confirm(me); });
    room.send('sync');
    return b;
  };
  type Bot = ReturnType<typeof attach>;
  const bots = [attach(first)], s = () => (bots[0].room as any).state;
  for (let i = 1; i < 8; i++) bots.push(attach(await client().joinById(first.roomId, { name: `P${i}` })));
  await until(() => s().players.size === 8);
  first.send('start');
  await until(() => s().phase === 'playing' && bots.every((b) => !!b.role), 8000);
  const crew = bots.filter((b) => !b.role!.impostor), bad = bots.filter((b) => b.role!.impostor);
  check('everyone has their own list, impostors too', bots.every((b) => b.role!.tasks.length === 2 && new Set(b.role!.tasks.map((t) => t.id)).size === 2));
  check('only crew tasks count', s().tasksTotal === 12 && s().tasksDone === 0);

  const walk = async (b: Bot, id: string) => {
    for (let i = 0; i < 1500; i++) {
      const d = paths.next(b.p.x, b.p.z, id);
      if (!d) return true;
      b.room.send('step', b.p.step(d[0], d[1], KEY_RUN));
      await wait(TICK * 1000 - 1);
    }
    return false;
  };
  const a = crew[0], mine = a.role!.tasks[0].id, other = TASKS.find((t) => !a.role!.tasks.some((o) => o.id === t.id) )!.id;
  a.room.send('task', mine); await wait(300); a.room.send('done', mine); await wait(150);
  check('nothing from far away', s().tasksDone === 0);
  const fake = bad[0].role!.tasks[0].id;
  const [there] = await Promise.all([walk(a, mine), walk(bad[0], fake)]);
  const at = TASK_BY_ID.get(mine)!.at;
  check('walks to the task', there && Math.hypot(a.p.x - at[0], a.p.z - at[1]) < TASK_RANGE, mine);
  await wait(150);
  a.room.send('done', mine); a.room.send('task', other); await wait(300); a.room.send('done', other); await wait(100);
  check('not without starting, not with a task of someone else', s().tasksDone === 0);
  a.room.send('task', mine); a.room.send('done', mine); await wait(120);
  check('not faster than possible', s().tasksDone === 0);
  bad[0].room.send('task', fake); await wait(300); bad[0].room.send('done', fake);
  a.room.send('task', mine); await wait(300); a.room.send('done', mine); a.room.send('done', mine);
  check('a finished task counts once, an impostor adds nothing', await until(() => s().tasksDone === 1) && await until(() => a.role!.tasks[0].done));
  await wait(150); check('still one', s().tasksDone === 1);

  await crew[5].room.leave();
  check('tasks of someone who left are taken off', await until(() => s().tasksTotal === 10));
  // The first victim finishes as a ghost.
  const ghost = crew[1], hunter = bad[1];
  for (let i = 0; i < 300 && s().players.get(ghost.room.sessionId).alive; i++) {
    const g = s().players.get(ghost.room.sessionId), dx = g.x - hunter.p.x, dz = g.z - hunter.p.z, d = Math.hypot(dx, dz);
    if (d > 1.4) hunter.room.send('step', hunter.p.step(dx / d, dz / d, KEY_RUN)); else hunter.room.send('kill', ghost.room.sessionId);
    await wait(TICK * 1000);
  }
  check('one crew member is dead', !s().players.get(ghost.room.sessionId).alive && s().phase === 'playing');
  await Promise.all(crew.slice(0, 5).map(async (b) => {
    for (const { id, done } of [...b.role!.tasks]) {
      if (done) continue;
      if (!(await walk(b, id))) console.log('     stuck on the way to', id, b.p.x.toFixed(1), b.p.z.toFixed(1));
      await wait(150); b.room.send('task', id); await wait(300); b.room.send('done', id); await wait(100);
    }
  }));
  check('all tasks done, also the ghost\'s: crew wins', await until(() => s().phase === 'ended') && s().winner === 'crew' && s().tasksDone === 10, `${s().tasksDone}/${s().tasksTotal}`);
  await Promise.all(bots.filter((b) => b !== crew[5]).map((b) => b.room.leave()));
} catch (e) { failed++; console.error(e); }
server.kill();
console.log(failed ? `${failed} FAILED` : 'All passed');
process.exit(failed ? 1 : 0);
