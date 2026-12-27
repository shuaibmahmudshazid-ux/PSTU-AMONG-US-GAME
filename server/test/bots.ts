// Plays the rules through with fake players. Usage: npm test (starts its own server on port 2599).
import { spawn } from 'node:child_process';
import { Client } from '@colyseus/sdk';
import { CollisionWorld } from '../../shared/collision.ts';
import { map } from '../../shared/map.ts';
import { MAX_PLAYERS, MIN_PLAYERS } from '../../shared/game.ts';
import { inRect, ZONE_BY_ID } from '../../shared/zones.ts';
import { atRest, KEY_JUMP, KEY_RUN, Predictor, RUN, TICK } from '../../shared/physics.ts';

const PORT = 2599, LAG = 60;
const server = spawn(process.execPath, ['--import', './json-hook.mjs', 'src/index.ts'], { env: { ...process.env, PORT: String(PORT), LOGIN: 'off', LAG: String(LAG) }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise<void>((ok) => server.stdout.on('data', (d) => { if (String(d).includes('ready')) ok(); }));
console.info = () => {}; // the SDK reports its reconnection attempts here

let failed = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) failed++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 4000) => { for (let t = 0; t < ms; t += 25) { if (f()) return true; await wait(25); } return f(); };
const client = () => new Client(`ws://localhost:${PORT}`);
const refused = (p: Promise<unknown>) => p.then(() => false, () => true);

try {
  const world = new CollisionWorld(map);
  const host: any = await client().create('campus', { name: 'Host' }), code = host.roomId, bots: any[] = [host];
  const state = () => host.state;
  const join = async (n: number) => { while (bots.length < n) bots.push(await client().joinById(code, { name: ` Bot<${bots.length}> ` })); };
  check('room code is 4 letters', /^[A-Z]{4}$/.test(code), code);

  await join(MIN_PLAYERS - 1);
  await until(() => state().players.size === MIN_PLAYERS - 1);
  host.send('start'); await wait(500);
  check('7 players: start refused', state().phase === 'lobby');

  await join(MIN_PLAYERS);
  await until(() => state().players.size === MIN_PLAYERS);
  bots[3].send('start'); await wait(400);
  check('only the host can start', state().phase === 'lobby');
  host.send('start');
  check('8 players: countdown starts', await until(() => state().phase === 'countdown'));
  await bots.pop().leave();
  check('8th player leaves: countdown stops', await until(() => state().phase === 'lobby'));

  await join(MAX_PLAYERS);
  await until(() => state().players.size === MAX_PLAYERS);
  const all = () => [...state().players.values()] as any[];
  check('16th player refused', await refused(client().joinById(code, {})));
  check('every colour is different', new Set(all().map((p) => p.color)).size === MAX_PLAYERS);
  check('names are cleaned', all()[1].name === 'Bot1', all()[1].name);
  const taken = all()[1].color; host.send('color', taken); await wait(300);
  check('taken colour refused', state().players.get(host.sessionId).color !== taken);
  const own = () => state().players.get(host.sessionId).look;
  host.send('look', 7); check('a character can be chosen', await until(() => own() === 7));
  for (const bad of [-1, 10, 2.5, '3', null]) host.send('look', bad);
  await wait(300); check('unknown characters refused', own() === 7);

  host.send('start');
  check('game begins', await until(() => state().phase === 'playing', 8000));
  const zone = ZONE_BY_ID.get(state().zone)!, inside = world.fenced(zone.rect);
  check('the server picked a zone, all stand around its table', all().every((p) => Math.hypot(p.x - zone.table[0], p.z - zone.table[1]) < 8), zone.name[1]);
  check('joining a running game refused', await refused(client().joinById(code, {})));

  host.send('look', 2); await wait(200); check('no new character during a game', own() === 7);

  // Everyone runs around for 8 seconds, with prediction, over a slow line.
  await until(() => bots.every((b) => b.state.phase === 'playing'));
  const runners = bots.map((room) => {
    const p = new Predictor(inside), me = room.state.players.get(room.sessionId);
    p.confirm(me);
    const r = { room, p, a: Math.random() * 6.28, worst: 0, pushed: 0, met: 0 };
    room.onStateChange(() => { const s = room.state.players.get(room.sessionId); if (!s) return;
      // Being pushed by another player cannot be predicted, so those moments are counted apart.
      const off = p.confirm(s), close = [...room.state.players.values()].some((q: any) => q !== s && Math.hypot(q.x - s.x, q.z - s.z) < 1.5);
      if (close) r.met = performance.now();
      if (performance.now() - r.met < 400) r.pushed = Math.max(r.pushed, off); else r.worst = Math.max(r.worst, off);
    });
    return r;
  });
  let bytes = 0;
  const count = bots[1].onMessageCallback; // every frame from the server passes through here
  const events = bots[1].connection.events, old = events.onmessage;
  events.onmessage = (e: any) => { bytes += e.data.byteLength ?? 0; (old ?? count).call(bots[1], e); };
  const t0 = performance.now(); let n = 0;
  while (performance.now() - t0 < 8000) {
    for (; n < (performance.now() - t0) / 1000 / TICK; n++) for (const r of runners) {
      if (Math.random() < 0.03) r.a = Math.random() * 6.28;
      r.room.send('step', r.p.step(Math.sin(r.a), Math.cos(r.a), KEY_RUN | (Math.random() < 0.03 ? KEY_JUMP : 0)));
    }
    await wait(8);
  }
  await wait(200);
  const worst = Math.max(...runners.map((r) => r.worst)), pushed = Math.max(...runners.map((r) => r.pushed));
  runners.forEach((r) => r.room.send('step', r.p.step(0, 1, KEY_JUMP))); // the last thing heard: a jump
  await wait(1500);
  check('silent players land and stop', all().every((p) => atRest(world, p)));
  const spread = bots.slice(1).flatMap((b) => [...b.state.players.entries()].map(([id, p]: any) => { const q = state().players.get(id); return Math.hypot(p.x - q.x, p.z - q.z); }));
  check('all 15 see the same positions', spread.length === 14 * 15 && Math.max(...spread) < 0.001);
  check('nobody left the zone', all().every((p) => inRect(p.x, p.z, zone.rect)));
  check('everyone really moved', all().every((p) => p.seq > 200));
  check('nobody in a wall or pond', all().every((p) => world.isFree(p.x, p.z, p.y)));
  check('prediction matches the server', worst < 0.05, `worst jump ${worst.toFixed(3)} m`);
  check('pushes stay small', pushed < 1, `biggest correction ${pushed.toFixed(2)} m`);
  console.log(`     download per player: ${(bytes / 9.5 / 1024).toFixed(1)} KB/s`);

  // A changed client sends 60 running steps (2 seconds) at once, and some nonsense.
  const cheat = runners[2], from = { x: cheat.p.x, z: cheat.p.z }, t1 = performance.now();
  for (let i = 0; i < 60; i++) cheat.room.send('step', cheat.p.step(1, 0, KEY_RUN));
  cheat.room.send('step', ['x', 1e9, null, 5]); cheat.room.send('step', null);
  await wait(400);
  const now = state().players.get(cheat.room.sessionId), far = Math.hypot(now.x - from.x, now.z - from.z), limit = RUN * ((performance.now() - t1) / 1000 + 0.4);
  check('speed cheat limited', far <= limit, `${far.toFixed(1)} m, limit ${limit.toFixed(1)} m`);

  // The host's line breaks; another player takes over, and the old host comes back.
  const id = host.sessionId, spy = bots[4];
  host.reconnection.minDelay = host.reconnection.delay = 1500;
  host.connection.close(4010);
  check('dropped player is marked offline', await until(() => spy.state.players.get(id)?.online === false));
  check('new host chosen', spy.state.host !== id && spy.state.host !== '');
  check('dropped player gets back in', await until(() => spy.state.players.get(id)?.online === true, 8000));

  bots.find((b) => b.sessionId === spy.state.host).send('stop');
  check('host can end the game', await until(() => spy.state.phase === 'lobby') && spy.state.zone === '');
  const seen = [zone.id as string]; // starting again and again
  for (let i = 0; i < 2; i++) {
    bots.find((b) => b.sessionId === spy.state.host).send('start');
    await until(() => spy.state.phase === 'playing', 8000); seen.push(spy.state.zone);
    bots.find((b) => b.sessionId === spy.state.host).send('stop'); await until(() => spy.state.phase === 'lobby');
  }
  for (let i = 0; i < 2; i++) {
    const boss = bots.find((b) => b.sessionId === spy.state.host);
    boss.send('set', { zone: 'field', vote: 60, kill: 25 }); boss.send('start');
    await until(() => spy.state.phase === 'playing', 8000);
    if (i) check('the zone chosen by the host, also twice', spy.state.zone === 'field' && Math.hypot(spy.state.players.get(spy.sessionId).x + 285, spy.state.players.get(spy.sessionId).z + 50) < 8);
    boss.send('stop'); await until(() => spy.state.phase === 'lobby');
  }
  check('the next game is somewhere else', seen.every((id, i) => ZONE_BY_ID.has(id) && id !== seen[i - 1]), seen.join(', '));
  await bots.pop().leave();
  await wait(300);
  check('room opens again', !(await refused(client().joinById(code, {}).then((r) => bots.push(r)))));
  await Promise.all(bots.map((b) => b.leave()));
  await wait(300);
  check('empty room is gone', await refused(client().joinById(code, {})));
} catch (e) { failed++; console.error(e); }
server.kill();
console.log(failed ? `${failed} FAILED` : 'All passed');
process.exit(failed ? 1 : 0);
