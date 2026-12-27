// Fills a room with fake players that walk about, to try the game alone.
// Usage: npm run fake -- ABCD 7 [minutes]
import { Client } from '@colyseus/sdk';
import { CollisionWorld } from '../../shared/collision.ts';
import { map } from '../../shared/map.ts';
import { DEFAULT_PORT } from '../../shared/game.ts';
import { canReach, KILL_RANGE, REPORT_RANGE, type Role } from '../../shared/rules.ts';
import { ZONE_BY_ID } from '../../shared/zones.ts';
import { Paths } from './path.ts';
import { KEY_JUMP, Predictor, TICK } from '../../shared/physics.ts';

const [code = '', count = '7', minutes = '10'] = process.argv.slice(2);
const NAMES = ['Rafi', 'Mim', 'Tanvir', 'Nusrat', 'Sakib', 'Jui', 'Arif', 'Priya', 'Hasan', 'Tisha', 'Nayeem', 'Sadia', 'Rony', 'Lamia'];
const world = new CollisionWorld(map);
let zone = '', inside = world, paths: Paths;
const bots = await Promise.all(Array.from({ length: Math.min(14, Number(count)) }, async (_, i) => {
  const room: any = await new Client(process.env.SERVER ?? `ws://localhost:${DEFAULT_PORT}`).joinById(code.toUpperCase(), { name: NAMES[i] });
  const p = new Predictor(world), b = { room, p, a: Math.random() * 6.28, go: false, role: null as Role | null, killAt: 0, task: '', doneAt: 0 };
  room.onMessage('role', (r: Role) => { b.role = r; b.killAt = performance.now() + r.cooldown * 1000 + 3000; });
  room.onMessage('killed', () => {}); room.onMessage('chat', () => {});
  room.onStateChange((s: any) => { const me = s.players.get(room.sessionId); if (me) p.confirm(me); });
  return b;
}));
console.log(`${bots.length} fake players in ${code.toUpperCase()}`);
const timer = setInterval(() => {
  const now = bots[0].room.state, place = now.phase === 'playing' ? ZONE_BY_ID.get(now.zone) : undefined;
  if (place && place.id !== zone) { zone = place.id; inside = world.fenced(place.rect); paths = new Paths(inside, place); }
  for (const b of bots) {
    b.p.world = place ? inside : world;
    const s = b.room.state, me = s.players?.get(b.room.sessionId);
    if (!me) continue;
    if (['talk', 'vote', 'result', 'ended'].includes(s.phase)) {
      if (s.phase === 'vote' && me.alive && !me.voted && Math.random() < 0.004) {
        const living = [...s.players.entries()].filter(([id, p]: any) => p.alive && id !== b.room.sessionId);
        b.room.send('vote', Math.random() < 0.4 ? 'skip' : living[Math.floor(Math.random() * living.length)][0]);
      }
      continue;
    }
    if (s.phase === 'playing' && me.alive) {
      for (const [id, c] of s.corpses) if (Math.random() < 0.02 && !b.role?.impostor && canReach(world, me, c, REPORT_RANGE)) b.room.send('report', id);
      if (b.role?.impostor && performance.now() > b.killAt) { // hunts the nearest
        const near = [...s.players.entries()].filter(([id, p]: any) => p.alive && id !== b.room.sessionId && !b.role!.mates.includes(id))
          .map(([id, p]: any) => ({ id, p, d: Math.hypot(p.x - me.x, p.z - me.z) })).sort((q, r) => q.d - r.d)[0];
        if (near) { b.a = Math.atan2(near.p.x - me.x, near.p.z - me.z); b.go = true; if (canReach(world, me, near.p, KILL_RANGE)) b.room.send('kill', near.id); }
      }
    }
    if (place && s.phase === 'playing' && b.role && !b.role.impostor) { // works on the nearest open task
      const open = b.role.tasks.filter((t) => !t.done).map((t) => t.id), now = performance.now();
      if (!open.includes(b.task)) {
        b.doneAt = 0;
        b.task = open.map((id) => ({ id, d: paths.distance(me.x, me.z, id) })).filter((t) => t.d >= 0).sort((q, r) => q.d - r.d)[0]?.id ?? '';
      }
      const way = b.task ? paths.next(b.p.x, b.p.z, b.task) : null;
      if (way) { b.doneAt = 0; b.room.send('step', b.p.step(way[0], way[1], 0)); continue; }
      if (b.task) {
        if (!b.doneAt) { b.room.send('task', b.task); b.doneAt = now + 5000 + Math.random() * 4000; }
        else if (now > b.doneAt) { b.room.send('done', b.task); b.doneAt = 0; }
        continue;
      }
    }
    if (Math.random() < 0.015) { b.a = Math.random() * 6.28; b.go = Math.random() < 0.65; }
    const jump = Math.random() < 0.01 ? KEY_JUMP : 0, go = b.go ? 1 : 0;
    if (go || jump || !b.p.resting) b.room.send('step', b.p.step(Math.sin(b.a) * go, Math.cos(b.a) * go, jump));
  }
}, TICK * 1000);
setTimeout(async () => { clearInterval(timer); await Promise.all(bots.map((b) => b.room.leave())); process.exit(); }, Number(minutes) * 60000);
