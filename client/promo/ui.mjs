// Takes pictures of the game's real screens, without background, for the video. Usage: node promo/ui.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, chrome, client, finish, here, run, serve, temp, wait } from './chrome.mjs';

const PORT = 2594, WEB = 5194, site = join(temp, 'site');
build('.', site, { VITE_SERVER_URL: `ws://localhost:${PORT}`, VITE_TEST: '1' });
await Promise.all([serve(site, WEB), run(['--import', './json-hook.mjs', 'src/index.ts'], { PORT: String(PORT), LOGIN: 'off' }, 'ready')]);

const SETUP = `
  while (!window.game?.net) await new Promise((r) => setTimeout(r, 100));
  localStorage.setItem('pstu-voice', '{}');
  const n = game.net; await n.create('রাফি', 0); await new Promise((r) => setTimeout(r, 1200));
  const names = ['রাফি','নাদিয়া','মিম','তানভীর','নুসরাত','সাকিব','জুঁই','আরিফ'], looks = [0,9,7,3,8,1,5,2], ids = [n.id, 'b','c','d','e','f','g','h'], colors = [0,1,3,5,4,2,6,10];
  const players = new Map(ids.map((id, i) => [id, { name: names[i], color: colors[i], look: looks[i], alive: true, voted: false, online: true, x: -188.5 + Math.sin(i) * 4, y: 0, z: -84 - i, heading: 0, seq: 0, vx: 0, vy: 0, vz: 0 }]));
  window.st = { zone: 'library', pick: '', voteTime: 60, killTime: 25, phase: 'playing', countdown: 0, host: 'b', caller: 'b', found: 'c', corpses: new Map(), votes: new Map(), out: '', outImpostor: false, winner: '', impostors: [], tasksDone: 11, tasksTotal: 30, players };
  Object.defineProperty(n, 'state', { configurable: true, get: () => window.st });
  n.role = { impostor: false, mates: [], cooldown: 0, calls: 1, callIn: 0, tasks: [{ id: 'library', done: false }, { id: 'cse', done: false }, { id: 'tsc', done: true }, { id: 'minar', done: false }, { id: 'audi', done: true }] };
  n.move = () => [n.me.x, 0, n.me.z]; n.me.x = -188.5; n.me.z = -82; n.me.y = 0; game.input.yaw = 0;
  document.getElementById('game').style.visibility = 'hidden';
  document.head.insertAdjacentHTML('beforeend', '<style>html,body{background:transparent!important}#labels,#tags,#stats,#attribution,#help,#info,#leave,#stop,#voice-note{display:none!important}#voice-mic{color:#fff!important}</style>');
  document.querySelectorAll('body > a, body > small, body > footer').forEach((e) => { e.style.display = 'none'; });
  n.onChange(); await new Promise((r) => setTimeout(r, 6000));`;

async function shoot(page, name, id) {
  const clip = id ? await page.js(`const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.x - 4, y: r.y - 4, width: r.width + 8, height: r.height + 8, scale: 1 }`) : undefined;
  const take = () => page.cdp('Page.captureScreenshot', { format: 'png', clip });
  const { data } = await take().catch(() => wait(500).then(take)); // now and then Chrome is too busy
  writeFileSync(join(here, 'ui', `${name}.png`), Buffer.from(data, 'base64'));
  console.log(name);
}
try {
  const [pc, phone] = await Promise.all([chrome(`http://localhost:${WEB}/`, 1280, 720, 2), chrome(`http://localhost:${WEB}/`, 844, 390, 2, true)]);
  await Promise.all([pc, phone].map(async (p) => { await p.cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }); await p.js(SETUP); }));
  await shoot(pc, 'hud-pc'); await shoot(phone, 'hud-phone');

  // The wires task, wire by wire.
  await pc.js(`const t = { x: -181.8, z: -58.4 }; game.net.me.x = t.x - 1; game.net.me.z = t.z; await new Promise((r) => setTimeout(r, 500)); document.getElementById('use').click(); await new Promise((r) => setTimeout(r, 400))`);
  await shoot(pc, 'task-0', 'task-panel');
  for (let i = 1; i <= 4; i++) {
    await pc.js(`const b = [...document.querySelectorAll('.wires .from')].find((e) => !e.disabled), c = [...document.querySelectorAll('.wires .to')].find((e) => e.dataset.c === b.dataset.c); b.click(); c.click(); await new Promise((r) => setTimeout(r, 300))`);
    await shoot(pc, `task-${i}`, 'task-panel');
  }
  // A meeting: votes come in, then the result.
  await pc.js(`game.tasks.close(); st.phase = 'vote'; st.countdown = 38; st.players.get('c').alive = false; game.net.onChange(); await new Promise((r) => setTimeout(r, 400));
    for (const [from, text] of [['নাদিয়া', 'হলের রাস্তায় মিমকে পেয়েছি!'], ['তানভীর', 'রাফি, তুমি কোথায় ছিলে?'], ['রাফি', 'আমি সিএসইতে টাস্ক করছিলাম'], ['নুসরাত', 'মিথ্যা! সিএসইতে কেউ ছিল না'], ['সাকিব', 'রাফি সন্দেহজনক...']]) game.net.onChat({ from, text, ghost: false });
    await new Promise((r) => setTimeout(r, 200))`);
  await shoot(pc, 'vote-0', 'meeting');
  for (const [i, ids] of [['b', 'd'], ['e'], ['f', 'g'], ['h']].entries()) {
    await pc.js(`for (const i of ${JSON.stringify(ids)}) st.players.get(i).voted = true; st.countdown -= 4; game.net.onChange(); await new Promise((r) => setTimeout(r, 200))`);
    await shoot(pc, `vote-${i + 1}`, 'meeting');
  }
  await pc.js(`const me = game.net.id; st.phase = 'result'; st.out = me; st.outImpostor = false; st.votes = new Map([['b', me], ['d', me], ['e', me], ['f', me], ['g', 'skip'], ['h', 'e'], [me, 'e']]); st.players.get(me).alive = false; game.net.onChange(); await new Promise((r) => setTimeout(r, 300))`);
  await shoot(pc, 'vote-5', 'meeting');
  finish();
} catch (e) { console.error(e); finish(1); }
