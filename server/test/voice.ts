// The server's side of voice chat with fake players. Usage: npm run test:voice (own server on port 2596, clocks 10x faster).
import { spawn } from 'node:child_process';
import { Client } from '@colyseus/sdk';
import { CollisionWorld } from '../../shared/collision.ts';
import { map } from '../../shared/map.ts';
import type { Role } from '../../shared/rules.ts';
import { KEY_RUN, Predictor, TICK } from '../../shared/physics.ts';
import { isLetter, loudness, reach, VOICE, type Letter, type VoiceState } from '../../shared/voice.ts';

let failed = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) failed++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 5000) => { for (let t = 0; t < ms; t += 20) { if (f()) return true; await wait(20); } return f(); };
const curve = Array.from({ length: 60 }, (_, i) => loudness(i * 0.5));
check('volume falls all the way with distance', curve[0] === 1 && curve.every((v, i) => !i || v <= curve[i - 1]) && loudness(VOICE.max) === 0,
  [3, 6, 10, 15, 20, 22].map((d) => `${d}m ${(loudness(d) * 100).toFixed(0)}%`).join(', '));
check('rules: the living never hear ghosts in a game or meeting', (['playing', 'talk', 'vote', 'result'] as const).every((p) => reach(p, true, false) === 'none' && reach(p, false, true) !== 'none'));
check('rules: near in the game, everyone in a meeting', reach('playing', true, true) === 'near' && reach('vote', true, true) === 'all' && reach('lobby', true, true) === 'all');
check('broken signals are refused', !isLetter(null) && !isLetter({ id: 'a', key: 'b' }) && !isLetter({ id: 'a', key: 'b', signal: { type: 'offer', n: 1, sdp: 'x'.repeat(7000) } }));

process.env.VOICE_TURN = 'turn:turn.example.test:3478'; process.env.VOICE_TURN_SECRET = 'test-secret';
const { iceServers } = await import('../src/voice.ts');
const turn = iceServers('p1').at(-1)!;
check('TURN login runs out and does not show the secret', /^\d+:p1$/.test(turn.username!) && !JSON.stringify(iceServers('p1')).includes('test-secret') && turn.credential!.length === 28);

const PORT = 2596;
const server = spawn(process.execPath, ['--import', './json-hook.mjs', 'src/index.ts'], { env: { ...process.env, PORT: String(PORT), LOGIN: 'off', HASTE: '10', ZONE: 'pond' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise<void>((ok) => server.stdout.on('data', (d) => { if (String(d).includes('ready')) ok(); }));
console.info = () => {};
try {
  const world = new CollisionWorld(map), client = () => new Client(`ws://localhost:${PORT}`);
  const attach = (room: any) => {
    const b = { room, id: room.sessionId as string, p: new Predictor(world), role: null as Role | null, voice: null as VoiceState | null, mail: [] as Letter[], lists: 0 };
    room.onMessage('role', (r: Role) => { b.role = r; }); room.onMessage('killed', () => {}); room.onMessage('chat', () => {});
    room.onMessage('voice', (v: VoiceState) => { b.voice = v; b.lists++; }); room.onMessage('signal', (l: Letter) => b.mail.push(l));
    room.onStateChange((s: any) => { const me = s.players.get(room.sessionId); if (me) b.p.confirm(me); });
    room.send('sync');
    return b;
  };
  type Bot = ReturnType<typeof attach>;
  const peer = (a: Bot, b: Bot) => a.voice?.peers.find((p) => p.id === b.id);
  const first = await client().create('campus', { name: 'P0' }), bots = [attach(first)];
  for (let i = 1; i < 8; i++) bots.push(attach(await client().joinById(first.roomId, { name: `P${i}` })));
  const stranger = attach(await client().create('campus', { name: 'Other' }));
  const s = () => (first as any).state;
  await until(() => s().players?.size === 8);
  check('nobody is in the voice list without asking', bots.every((b) => !b.voice));
  bots.slice(0, 7).forEach((b) => b.room.send('voice', { session: 0 })); stranger.room.send('voice', { session: 0 });
  check('lobby: everyone hears everyone', await until(() => bots.slice(0, 7).every((b) => b.voice?.peers.length === 6 && b.voice.peers.every((p) => p.hear === 'all' && p.send))));
  check('someone without voice is not listed', !peer(bots[0], bots[7]) && !bots[7].voice);
  check('another room is empty', stranger.voice?.peers.length === 0);

  const letter = (to: Bot, key: string): Letter => ({ id: to.id, key, signal: { type: 'offer', n: 1, sdp: 'v=0' } });
  const [a, b, c] = bots, key = peer(a, b)!.key;
  a.room.send('signal', [letter(b, key)]);
  check('an offer reaches its receiver, with the true sender', await until(() => b.mail.length === 1) && b.mail[0].id === a.id && b.mail[0].key === key);
  a.room.send('signal', [letter(b, '1-99'), letter(stranger, key), { id: b.id, key }, 'x']); stranger.room.send('signal', [letter(a, key), letter(b, key)]); bots[7].room.send('signal', [letter(a, key)]);
  await wait(200);
  check('nothing with a wrong key, from outside the room or without voice', b.mail.length === 1 && !stranger.mail.length && !a.mail.length);
  for (let i = 0; i < 20; i++) c.room.send('signal', Array.from({ length: 20 }, () => letter(b, peer(c, b)!.key)));
  await wait(300);
  check('a flood is cut off', b.mail.length < 100, `${b.mail.length - 1} of 400 passed`);

  const session = a.voice!.session;
  a.voice = null; a.room.send('voice', { session });
  check('same session after a short break: connections stay', await until(() => !!a.voice) && a.voice!.session === session && peer(a, b)!.key === key);
  a.voice = null; a.room.send('voice', { session: 0 });
  check('reloaded page: new session, new keys for all', await until(() => !!a.voice && peer(b, a)?.key !== key) && a.voice!.session !== session && peer(a, b)!.key === peer(b, a)!.key);

  first.send('start');
  await until(() => s().phase === 'playing' && bots.every((x) => !!x.role), 8000);
  check('start of the game: all stand close', await until(() => peer(a, b)?.hear === 'near' && !!peer(a, b)?.send));
  const run = async (x: Bot, to: () => { x: number; z: number }, stop: number) => {
    for (let i = 0; i < 300; i++) { const t = to(), dx = t.x - x.p.x, dz = t.z - x.p.z, d = Math.hypot(dx, dz); if (d < stop) return; x.room.send('step', x.p.step(dx / d, dz / d, KEY_RUN)); await wait(TICK * 1000); }
  };
  const at = (x: Bot) => s().players.get(x.id), dist = () => Math.hypot(at(a).x - at(b).x, at(a).z - at(b).z);
  await run(a, () => ({ x: -200, z: 32 }), 1);
  check('far away: neither hears nor sends', await until(() => peer(a, b)?.hear === 'none' && !peer(a, b)?.send && peer(b, a)?.hear === 'none'), `${dist().toFixed(0)} m`);
  await run(a, () => at(b), 12);
  check('back in range: heard again, same connection', await until(() => peer(a, b)?.hear === 'near' && !!peer(b, a)?.send), `${dist().toFixed(0)} m`);
  const lists = a.lists; await wait(800);
  check('no needless messages while standing', a.lists === lists);

  const bad = bots.filter((x) => x.role!.impostor), killer = bad[0], dead = bots.find((x) => !x.role!.impostor && x !== bots[7])!;
  await until(() => { killer.room.send('kill', dead.id); return !at(dead).alive; }, 200);
  for (let i = 0; i < 100 && at(dead).alive; i++) { await run(killer, () => at(dead), 1.4); killer.room.send('kill', dead.id); await wait(60); }
  const live = bots.slice(0, 7).find((x) => x !== dead && x !== killer)!;
  await run(live, () => at(dead), 3);
  check('a ghost hears the living near it, they do not hear the ghost', !at(dead).alive && await until(() => peer(dead, live)?.hear === 'near' && peer(dead, live)?.send === false && peer(live, dead)?.hear === 'none' && !!peer(live, dead)?.send));
  live.room.send('report', dead.id);
  await until(() => s().phase === 'talk');
  check('meeting: all living hear each other, ghosts only listen', await until(() => live.voice!.peers.every((p) => (p.id === dead.id ? p.hear === 'none' && p.send : p.hear === 'all' && p.send)) && dead.voice!.peers.every((p) => p.hear === 'all' && !p.send)));

  const gone = bots.slice(0, 7).find((x) => x !== live && x !== dead && x !== first as any && x !== a)!;
  await gone.room.leave();
  check('someone who left is taken off the list', await until(() => !peer(live, gone)));
  await Promise.all([...bots.filter((x) => x !== gone), stranger].map((x) => x.room.leave()));
} catch (e) { failed++; console.error(e); }
server.kill();
console.log(failed ? `${failed} FAILED` : 'All passed');
process.exit(failed ? 1 : 0);
