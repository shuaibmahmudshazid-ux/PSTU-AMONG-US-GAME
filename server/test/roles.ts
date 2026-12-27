// Plays the impostor game through with fake players. Usage: npm run test:roles (own server on port 2598, clocks 10x faster).
import { spawn } from 'node:child_process';
import { Client } from '@colyseus/sdk';
import { CollisionWorld } from '../../shared/collision.ts';
import { map } from '../../shared/map.ts';
import { CALL_RANGE, cleanChat, impostorCount, tally, winner, type Role } from '../../shared/rules.ts';
import { ZONE_BY_ID } from '../../shared/zones.ts';
import { KEY_RUN, Predictor, TICK } from '../../shared/physics.ts';

const PORT = 2598;
const server = spawn(process.execPath, ['--import', './json-hook.mjs', 'src/index.ts'], { env: { ...process.env, PORT: String(PORT), LOGIN: 'off', HASTE: '10', ZONE: 'pond' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise<void>((ok) => server.stdout.on('data', (d) => { if (String(d).includes('ready')) ok(); }));
console.info = () => {};
let failed = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) failed++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 5000) => { for (let t = 0; t < ms; t += 20) { if (f()) return true; await wait(20); } return f(); };
const world = new CollisionWorld(map);

const [x, z] = ZONE_BY_ID.get('pond')!.table, table = { x, z };

interface Bot { room: any; p: Predictor; role: Role | null; roles: number; killed: string; chats: any[]; raw: string }
const attach = (room: any): Bot => {
  const b: Bot = { room, p: new Predictor(world), role: null, roles: 0, killed: '', chats: [], raw: '' };
  room.onMessage('role', (r: Role) => { b.role = r; b.roles++; });
  room.onMessage('killed', (by: string) => { b.killed = by; });
  room.onMessage('chat', (c: any) => b.chats.push(c));
  room.onStateChange((s: any) => { const me = s.players.get(room.sessionId); if (me) b.p.confirm(me); });
  room.send('sync');
  return b;
};
const me = (b: Bot) => b.room.state.players.get(b.room.sessionId);
/** Runs next to a place. */
const goTo = async (b: Bot, at: () => { x: number; z: number }, stop: number) => {
  let aside = 0;
  for (let i = 0; i < 400; i++) {
    const t = at(), dx = t.x - b.p.x, dz = t.z - b.p.z, d = Math.hypot(dx, dz), { x: ox, z: oz } = b.p;
    if (d < stop) return true;
    const a = Math.atan2(dx, dz) + (aside-- > 0 ? 1.4 : 0); // goes around the table
    b.room.send('step', b.p.step(Math.sin(a), Math.cos(a), KEY_RUN));
    if (i > 10 && aside <= 0 && Math.hypot(b.p.x - ox, b.p.z - oz) < 0.05) aside = 12;
    await wait(TICK * 1000);
  }
  return false;
};

try {
  check('rules: number of impostors', impostorCount(8) === 2 && impostorCount(12) === 2 && impostorCount(13) === 3);
  check('rules: who wins', winner(0, 5) === 'crew' && winner(2, 2) === 'impostor' && winner(2, 3) === '');
  check('rules: counting votes', tally(['a', 'a', 'b']) === 'a' && tally(['a', 'b']) === '' && tally(['skip', 'skip', 'a']) === '' && tally([]) === '');
  check('rules: chat text is cleaned', cleanChat(`  a\n\u202eb${'x'.repeat(200)}`).length === 120 && cleanChat({}) === '');

  const client = () => new Client(`ws://localhost:${PORT}`);
  const first = await client().create('campus', { name: 'P0' }), bots = [attach(first)];
  for (let i = 1; i < 8; i++) bots.push(attach(await client().joinById(first.roomId, { name: `P${i}` })));
  const s = () => bots[0].room.state;
  const begin = async () => {
    bots.forEach((b) => { b.role = null; b.killed = ''; b.chats = []; });
    await until(() => s().players.size === 8 && s().phase === 'lobby');
    bots[0].room.send('start');
    return until(() => s().phase === 'playing' && bots.every((b) => !!b.role), 8000);
  };
  const teams = () => ({ bad: bots.filter((b) => b.role?.impostor), good: bots.filter((b) => !b.role?.impostor) });

  const wish = { zone: 'pond', vote: 30, kill: 40 }, now = () => [s().pick, s().voteTime, s().killTime].join();
  await until(() => s().players.size === 8);
  check('settings start as random zone, 60 and 25 seconds', now() === ',60,25');
  bots[1].room.send('set', wish); await wait(150);
  check('only the host may change them', now() === ',60,25');
  for (const v of [null, 'x', { ...wish, zone: 'moon' }, { ...wish, vote: 1 }, { ...wish, kill: 0 }, { ...wish, kill: '40' }, { vote: 30, kill: 40 }]) bots[0].room.send('set', v);
  await wait(150); check('nonsense is refused', now() === ',60,25');
  bots[0].room.send('set', wish);
  check('the host changes them, all see it', await until(() => bots.every((b) => b.room.state.pick === 'pond' && b.room.state.voteTime === 30 && b.room.state.killTime === 40)));

  check('game starts and everyone gets a role', await begin());
  bots[0].room.send('set', { ...wish, kill: 15 }); await wait(150);
  check('no change during a game', now() === 'pond,30,40');
  let { bad, good } = teams();
  check('two impostors who know each other', bad.length === 2 && bad[0].role!.mates[0] === bad[1].room.sessionId && bad[1].role!.mates[0] === bad[0].room.sessionId);
  check('crew learns nothing', good.every((b) => b.role!.mates.length === 0 && b.role!.cooldown === 0));
  check('shared state does not name impostors', s().impostors.length === 0 && !/impostor":true|mates/i.test(JSON.stringify(s().toJSON())));

  // Kills that must be refused.
  const alive = () => [...s().players.values()].filter((p: any) => p.alive).length;
  bad[0].room.send('kill', good[0].room.sessionId); await wait(200);
  check('no kill during the first wait', alive() === 8);
  await wait(1500);
  good[0].room.send('kill', good[1].room.sessionId); bad[0].room.send('kill', bad[1].room.sessionId); bad[0].room.send('kill', 'nobody'); bad[0].room.send('kill', null);
  await wait(200);
  check('crew cannot kill, impostors cannot kill each other', alive() === 8);
  const victim = good[0], witness = good[1], vid = victim.room.sessionId;
  await goTo(victim, () => ({ x: victim.p.x, z: victim.p.z - 40 }), 30).then(() => goTo(victim, () => ({ x: -203, z: 40 }), 2));
  bad[0].room.send('kill', vid); await wait(200);
  check('no kill from far away', alive() === 8, `${Math.hypot(me(bad[0]).x - me(victim).x, me(bad[0]).z - me(victim).z).toFixed(0)} m`);

  check('killer reaches the victim', await goTo(bad[0], () => me(victim), 1.5));
  bad[0].room.send('kill', vid);
  check('kill works and leaves a body', await until(() => !s().players.get(vid).alive && s().corpses.has(vid)));
  check('only the victim is told by whom', await until(() => victim.killed === bad[0].room.sessionId) && bots.every((b) => b === victim || !b.killed));
  check('kill wait starts again, as long as the host said', await until(() => bad[0].role!.cooldown > 3 && bad[0].role!.cooldown <= 4), bad[0].role!.cooldown);
  victim.room.send('report', vid); witness.room.send('report', vid); witness.room.send('vote', 'skip'); await wait(250);
  check('no report by the dead or from far away', s().phase === 'playing');
  const from = { x: me(victim).x, z: me(victim).z };
  await goTo(victim, () => ({ x: from.x, z: from.z - 6 }), 1); await wait(200);
  check('ghosts can walk', Math.hypot(me(victim).x - from.x, me(victim).z - from.z) > 3);

  await goTo(victim, () => table, CALL_RANGE); victim.room.send('call'); await wait(200);
  check('a ghost cannot call a meeting', s().phase === 'playing' && Math.hypot(me(victim).x - table.x, me(victim).z - table.z) < CALL_RANGE + 0.5);

  await goTo(witness, () => s().corpses.get(vid), 2.5); await wait(150);
  witness.room.send('report', vid);
  check('report opens a meeting', await until(() => s().phase === 'talk') && s().found === vid && s().caller === witness.room.sessionId && s().corpses.size === 0);
  await wait(150);
  const stand = { x: me(good[2]).x, z: me(good[2]).z };
  for (let i = 0; i < 15; i++) { good[2].room.send('step', [++good[2].p.seq, 100, 0, 1]); await wait(20); }
  check('nobody walks in a meeting', Math.hypot(me(good[2]).x - stand.x, me(good[2]).z - stand.z) < 0.01);
  witness.room.send('chat', '<b>hi</b>'); victim.room.send('chat', 'boo'); await wait(300);
  check('living chat reaches all, ghost chat only ghosts', bots.every((b) => b.chats.some((c) => c.text === '<b>hi</b>')) && bots.filter((b) => b.chats.some((c) => c.text === 'boo')).length === 1);

  check('voting opens, as long as the host said', await until(() => s().phase === 'vote') && s().countdown <= 30 && s().countdown > 20, s().countdown);
  victim.room.send('vote', 'skip'); witness.room.send('vote', vid); await wait(200);
  check('the dead neither vote nor get votes', !me(victim).voted && !me(witness).voted);
  const living = bots.filter((b) => b !== victim), accused = bad[0].room.sessionId;
  living.slice(0, 3).forEach((b) => b.room.send('vote', accused)); await wait(200);
  check('votes stay secret while voting', s().votes.size === 0 && living.slice(0, 3).every((b) => me(b).voted));
  living[0].room.send('vote', 'skip'); living.slice(3).forEach((b) => b.room.send('vote', accused));
  check('ends as soon as all have voted; no second vote', await until(() => s().phase === 'result') && s().out === accused && s().outImpostor && s().votes.get(living[0].room.sessionId) === accused);
  check('game goes on with one impostor', await until(() => s().phase === 'playing') && s().winner === '');

  // The last impostor reconnects, then leaves for good.
  const last = bad[1], had = last.roles;
  last.room.reconnection.minUptime = 0; last.room.reconnection.minDelay = last.room.reconnection.delay = 300;
  last.room.connection.close(4010);
  check('role is sent again after reconnecting', await until(() => last.roles > had, 6000) && last.role!.impostor);
  await last.room.leave();
  check('crew wins when no impostor is left', await until(() => s().phase === 'ended') && s().winner === 'crew');
  bots.splice(bots.indexOf(last), 1);

  // Second game: impostors kill until they win.
  const host = () => bots.find((b) => b.room.sessionId === bots.find((o) => o !== last)!.room.state.host)!;
  const st = () => bots[0].room.state;
  host().room.send('stop'); await until(() => st().phase === 'lobby');
  check('settings stay for the next game', st().voteTime === 30 && st().pick === 'pond');
  host().room.send('set', { zone: '', vote: 60, kill: 25 });
  check('lobby is clean again', st().corpses.size === 0 && st().winner === '' && [...st().players.values()].every((p: any) => p.alive));
  bots.push(attach(await client().joinById(first.roomId, { name: 'New' })));
  await until(() => st().players.size === 8);
  bots.forEach((b) => { b.role = null; });
  host().room.send('start');
  await until(() => st().phase === 'playing' && bots.every((b) => !!b.role), 8000);
  ({ bad, good } = teams());
  check('second game has new roles', bad.length === 2);
  // The emergency button.
  const caller = bots[3];
  check('one call each, not at once', bots.every((b) => b.role!.calls === 1 && b.role!.callIn > 0));
  await goTo(caller, () => table, CALL_RANGE);
  caller.room.send('call'); await wait(200);
  check('no emergency meeting right after the start', st().phase === 'playing');
  await wait(1500);
  const away = bots[4]; await goTo(away, () => ({ x: -203, z: 45 }), 1);
  away.room.send('call'); await wait(200);
  check('no call from far away', st().phase === 'playing');
  caller.room.send('call');
  check('button opens a meeting without a body', await until(() => st().phase === 'talk') && st().found === '' && st().caller === caller.room.sessionId);
  check('everybody comes back to the table', [...st().players.values()].every((p: any) => Math.hypot(p.x - table.x, p.z - table.z) < 6));
  await until(() => st().phase === 'vote'); bots.forEach((b) => b.room.send('vote', 'skip'));
  check('all skip: nobody goes, game goes on', await until(() => st().phase === 'result') && st().out === '' && await until(() => st().phase === 'playing'));
  await until(() => caller.role!.calls === 0);
  check('the caller has used theirs, the others not', caller.role!.calls === 0 && away.role!.calls === 1 && away.role!.callIn > 0);
  await goTo(caller, () => table, CALL_RANGE); await wait(1700);
  caller.room.send('call'); await wait(200);
  check('no second call', st().phase === 'playing');
  await wait(1600);
  for (const [i, g] of good.slice(0, 4).entries()) {
    const k = bad[i % 2];
    await goTo(k, () => me(g), 1.4); await until(() => { k.room.send('kill', g.room.sessionId); return !me(g).alive; }, 4000);
  }
  check('impostors win at equal numbers', await until(() => st().phase === 'ended') && st().winner === 'impostor' && st().impostors.length === 2);
  await Promise.all(bots.map((b) => b.room.leave()));
} catch (e) { failed++; console.error(e); }
server.kill();
console.log(failed ? `${failed} FAILED` : 'All passed');
process.exit(failed ? 1 : 0);
