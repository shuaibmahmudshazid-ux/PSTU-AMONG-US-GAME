// Real voice between real (headless) Chrome pages, with a sound file as microphone. Nothing is played aloud.
// Usage: npm run test:voice:browser   (needs Chrome or Edge; own servers on ports 2595 and 5195; CHROME=path to choose)
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@colyseus/sdk';
import { CollisionWorld } from '../../shared/collision.ts';
import { map } from '../../shared/map.ts';
import type { Role } from '../../shared/rules.ts';
import { KEY_RUN, Predictor, TICK } from '../../shared/physics.ts';
import { loudness } from '../../shared/voice.ts';

const PORT = 2595, WEB = 5195;
const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
if (!chrome) { console.error('Chrome not found: set CHROME to its path'); process.exit(1); }
let failed = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) failed++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean | Promise<boolean>, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await wait(100); } return f(); };

const dir = mkdtempSync(join(tmpdir(), 'pstu-voice-')), wav = join(dir, 'speech.wav');
{ // something like speech: a buzzing voice in syllables
  const rate = 48000, n = rate * 4, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate; phase += (130 + 25 * Math.sin(t * 5)) / rate;
    let v = 0;
    for (let h = 1; h < 22; h++) v += Math.sin(phase * h * 6.283) / h * (1 + 1.5 * Math.exp(-(((h * 130 - 650) / 250) ** 2)));
    b.writeInt16LE(Math.round(v * 6500 * Math.max(0, Math.sin(t * 3.5 * 6.283)) ** 0.6), 44 + i * 2);
  }
  writeFileSync(wav, b);
}

const kids: ChildProcess[] = [];
process.on('exit', () => kids.forEach((k) => k.kill()));
const start = (cmd: string, args: string[], env: object, cwd: string, ready: RegExp, err = false) => new Promise<string>((ok, no) => {
  const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  kids.push(p);
  let text = '';
  const read = (d: unknown) => { text += String(d).replace(/\x1b\[[\d;]*m/g, ''); const m = ready.exec(text); if (m) ok(m[1] ?? ''); };
  p.stdout!.on('data', read); p.stderr!.on('data', (d) => { if (err) read(d); else text += String(d); });
  p.on('exit', (c) => no(new Error(`${cmd} stopped (${c}): ${text.slice(-300)}`)));
});

/** Builds the game as for the internet (VITE_TEST only makes `window.game` visible) and serves it. */
async function serveBuild() {
  const out = join(dir, 'site');
  await promisify(execFile)(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', out, '--logLevel', 'error'], { cwd: '../client', env: { ...process.env, VITE_SERVER_URL: `ws://localhost:${PORT}`, VITE_TEST: '1' } });
  const types: Record<string, string> = { js: 'text/javascript', css: 'text/css', html: 'text/html' };
  await new Promise<void>((ok) => createServer(async (q, r) => {
    const name = q.url === '/' ? 'index.html' : /^\/assets\/[\w.-]+$/.test(q.url!) ? q.url!.slice(1) : '';
    try { const body = await readFile(join(out, name)); r.setHeader('content-type', types[name.split('.').pop()!] ?? 'application/octet-stream'); r.end(body); } catch { r.statusCode = 404; r.end(); }
  }).listen(WEB, ok));
}

const [, , url] = await Promise.all([
  start(process.execPath, ['--import', './json-hook.mjs', 'src/index.ts'], { PORT: String(PORT), LOGIN: 'off', HASTE: '4', ZONE: 'pond' }, '.', /ready/),
  serveBuild(),
  start(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(dir, 'profile')}`, '--no-first-run', '--mute-audio', '--window-size=480,360', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', 'about:blank'],
  {}, '.', /DevTools listening on (\S+)/, true),
]);

// A few lines of the Chrome DevTools protocol instead of a browser-testing package.
const ws = new WebSocket(url), answers = new Map<number, (m: any) => void>();
await new Promise((ok) => { ws.onopen = ok; });
let count = 0;
ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); answers.get(m.id)?.(m); answers.delete(m.id); };
const cdp = (method: string, params: object = {}, sessionId?: string) => new Promise<any>((ok, no) => {
  const id = ++count;
  answers.set(id, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

class Page {
  id = ''; context = ''; session = '';
  static async open(permission: string, address = `http://localhost:${WEB}/`) {
    const p = new Page();
    p.context = (await cdp('Target.createBrowserContext')).browserContextId;
    if (permission) await p.allow(permission, address);
    const { targetId } = await cdp('Target.createTarget', { url: address, browserContextId: p.context });
    p.session = (await cdp('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    await p.ready();
    return p;
  }
  allow(setting: string, address = `http://localhost:${WEB}/`) { return cdp('Browser.setPermission', { permission: { name: 'microphone' }, setting, origin: new URL(address).origin, browserContextId: this.context }); }
  async ready() {
    await until(() => this.run('!!window.game?.net').catch(() => false), 30000);
    // Drawing costs a lot without a graphics card and is not what is tested here.
    await this.run('game.renderer.render = () => {}; window.go = null; game.input.direction = () => { if (!window.go) return [0, 0]; const [x, z, stop] = window.go, dx = x - game.net.me.x, dz = z - game.net.me.z, d = Math.hypot(dx, dz); return d < stop ? (window.go = null, [0, 0]) : [dx / d, dz / d]; }; game.input.runLocked = true');
  }
  async run(code: string): Promise<any> {
    const body = code.includes(';') ? `{ ${code} }` : `(${code})`;
    const r = await cdp('Runtime.evaluate', { expression: `(async () => ${body})()`, awaitPromise: true, returnByValue: true }, this.session);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async enter(code = '') { await this.run(code ? `game.net.join('${code}', 'Page')` : `game.net.create('Page')`); this.id = await this.run('game.net.id'); }
  click(id: string) { return this.run(`document.getElementById('${id}').click()`); }
  async goTo(x: number, z: number, stop: number) { await this.run(`window.go = [${x}, ${z}, ${stop}]`); await until(() => this.run('!window.go'), 15000); await wait(400); }
  kill(id: string) { return this.run(`game.net.send('kill', '${id}')`); }
  /** What this page hears of a player: loudest level arriving, volume it is played at, and whether it is marked as talking. */
  hears(id: string) {
    return this.run(`const l = game.voice.links.get('${id}'); if (!l) return null; let level = 0, talk = false; for (let i = 0; i < 10; i++) { await new Promise((r) => setTimeout(r, 100)); level = Math.max(level, l.level.value); talk ||= game.voice.talking().has('${id}'); } return { level, volume: l.gain.gain.value, talk, connected: l.connected }`);
  }
  /** Bytes of sound sent to a player in one second. */
  sends(id: string) {
    return this.run(`const l = game.voice.links.get('${id}'), read = async () => [...(await l.pc.getStats()).values()].filter((s) => s.type === 'outbound-rtp').reduce((n, s) => n + s.bytesSent, 0); const a = await read(); await new Promise((r) => setTimeout(r, 1000)); return (await read()) - a`);
  }
}
const heard = (h: any) => !!h && h.connected && h.level > 0.02 && h.volume > 0.02 && h.talk;

console.info = () => {};
try {
  const world = new CollisionWorld(map);
  const [a, b, c, stranger] = await Promise.all([Page.open('granted'), Page.open('granted'), Page.open('denied'), Page.open('granted')]);
  await a.enter();
  const code = await a.run('game.net.room.roomId');
  await Promise.all([b.enter(code), c.enter(code), stranger.enter()]);
  const linked = (p: Page, n: number) => until(() => p.run(`[...game.voice.links.values()].filter((l) => l.connected).length === ${n}`), 15000);
  const t0 = Date.now(), joined = (await Promise.all([a, b, c].map((p) => linked(p, 2)))).every(Boolean);
  check('joining a room connects the voices by itself', joined, `${Date.now() - t0} ms`);
  check('the microphone is not opened without asking the player', await a.run("game.voice.mic === 'off' && !game.voice.settings.mic"));
  check('silence before that', !(await b.hears(a.id)).talk);

  await Promise.all([a, b, c, stranger].map((p) => p.click('voice-mic')));
  check('microphone opens', await until(() => a.run("game.voice.live && document.getElementById('voice-mic').classList.contains('live')")));
  check('refused permission is explained, the rest goes on', await until(() => c.run("game.voice.mic === 'denied' && !document.getElementById('voice-note').hidden")));
  await wait(1200);
  let [ab, ba, ca, cb] = await Promise.all([a.hears(b.id), b.hears(a.id), c.hears(a.id), c.hears(b.id)]);
  check('two speak at once, all hear them', heard(ab) && heard(ba) && heard(ca) && heard(cb), [ab, ba, ca, cb].map((h) => h.level.toFixed(2)).join(' '));
  check('own voice shows as talking', await until(() => a.run('game.voice.talking().has(game.net.id)'), 3000));
  check('another room hears nothing', await stranger.run('game.voice.links.size === 0 && game.voice.talking().size <= 1'));
  await c.allow('granted'); await c.click('voice-mic');
  check('permission given later: works without a reload', await until(async () => heard(await a.hears(c.id)), 8000));

  await a.click('voice-mic'); await wait(600);
  check('microphone off: nothing arrives, nothing is sent', !(await b.hears(a.id)).talk && (await a.sends(b.id)) < 50);
  await a.click('voice-mic'); await wait(800);
  await b.run("game.voice.toggleMute('" + a.id + "')"); await wait(500);
  check('muting one player', (await b.hears(a.id)).volume < 0.01 && heard(await b.hears(c.id)));
  await b.run("game.voice.toggleMute('" + a.id + "')");
  await b.click('voice-deaf'); await wait(400);
  check('muting everybody', await b.run('game.voice.master.gain.value < 0.02 && game.voice.talking().size <= 1'));
  await b.click('voice-deaf');
  await a.run("game.voice.setMode('push')"); await wait(600);
  const quiet = await b.hears(a.id);
  const key = (type: string) => cdp('Input.dispatchKeyEvent', { type, code: 'KeyV', key: 'v' }, a.session);
  await key('keyDown'); await wait(500); const loud = await b.hears(a.id); await key('keyUp'); await wait(700); const after = await b.hears(a.id);
  check('push-to-talk: only while V is held', !quiet.talk && heard(loud) && !after.talk);
  await a.run("game.voice.setMode('open')");

  // The game: five simple players fill the room.
  const bots = await Promise.all(Array.from({ length: 5 }, async (_, i) => {
    const room: any = await new Client(`ws://localhost:${PORT}`).joinById(code, { name: `Bot${i}` });
    const t = { room, id: room.sessionId as string, p: new Predictor(world), role: null as Role | null };
    room.onMessage('role', (r: Role) => { t.role = r; }); for (const m of ['killed', 'chat', 'voice', 'signal']) room.onMessage(m, () => {});
    room.onStateChange((s: any) => { const me = s.players.get(room.sessionId); if (me) t.p.confirm(me); });
    room.send('sync');
    return t;
  }));
  const state = () => bots[0].room.state, spot = (id: string) => state().players.get(id);
  await a.run("game.net.send('start')");
  await until(() => state().phase === 'playing' && bots.every((t) => t.role), 15000);
  await a.goTo(-203, 60, 0.6);
  const seen: string[] = []; let falls = true, last = 2, fits = true;
  for (const z of [57, 50, 44]) { // walks away on the straight road
    await b.goTo(-203, z, 0.6);
    const h = await a.hears(b.id), d = Math.hypot(spot(a.id).x - spot(b.id).x, spot(a.id).z - spot(b.id).z);
    falls &&= heard(h) && h.volume < last; fits &&= Math.abs(h.volume - loudness(d)) < 0.03; last = h.volume;
    seen.push(`${d.toFixed(0)}m ${(h.volume * 100).toFixed(0)}%`);
  }
  check('quieter with real distance on the map', falls && fits, seen.join(', '));
  await b.goTo(-200.5, 32, 0.6); await wait(600);
  const far = await a.hears(b.id), sent = await b.sends(a.id);
  check('out of range: silent, no sound is even sent, line stays open', far.volume < 0.01 && !far.talk && sent < 50 && far.connected, `${sent} bytes/s`);
  await b.goTo(-203, 55, 0.6);
  check('coming back: heard again at once', heard(await a.hears(b.id)));
  const stats = await a.run(`let out = {}; for (const s of (await game.voice.links.get('${b.id}').pc.getStats()).values()) { if (s.type === 'inbound-rtp') out = { ...out, delay: s.jitterBufferDelay / s.jitterBufferEmittedCount * 1000, repaired: s.concealedSamples / s.totalSamplesReceived, lost: s.packetsLost }; } return out`);
  check('short delay, hardly any gaps', stats.delay < 150 && stats.lost < 20, `buffer ${stats.delay.toFixed(0)} ms, lost ${stats.lost}; ${(await a.sends(b.id)) * 8 / 1000 | 0} kbit/s while talking`);

  // The line to the game server breaks for a moment, then a page is reloaded.
  const old = await a.run(`game.voice.links.get('${b.id}').info.key`);
  await b.run('game.net.room.connection.transport.ws.close()');
  const dropped = await until(() => b.run('game.net.lost'), 3000);
  const back = await until(() => b.run('!game.net.lost && !!game.net.room'), 15000); await wait(800);
  check('short break: same voice connection goes on', dropped && back && heard(await a.hears(b.id)) && (await a.run(`game.voice.links.get('${b.id}').info.key`)) === old);
  await cdp('Page.reload', {}, b.session); await wait(500); await b.ready();
  check('reloaded page: back in the room, voice and microphone too', await until(async () => (await b.run('game.net.id')) === b.id && heard(await a.hears(b.id)), 15000));

  // Death and meeting.
  const pages = [a, b, c], role = async (p: Page) => (await p.run('game.net.role.impostor')) as boolean, bad = await Promise.all(pages.map(role));
  const dead = pages[bad.indexOf(false)], live = pages.filter((p) => p !== dead), killer = bots.find((t) => t.role!.impostor);
  const chase = async () => {
    const t = spot(dead.id);
    if (!killer) { const k = pages[bad.indexOf(true)]; await k.goTo(t.x, t.z, 1.3); await k.kill(dead.id); return; }
    for (let i = 0; i < 200; i++) { const dx = t.x - killer.p.x, dz = t.z - killer.p.z, d = Math.hypot(dx, dz); if (d < 1.3) break; killer.room.send('step', killer.p.step(dx / d, dz / d, KEY_RUN)); await wait(TICK * 1000); }
    killer.room.send('kill', dead.id);
  };
  await until(async () => { await chase(); await wait(150); return !spot(dead.id).alive; }, 20000);
  const { x, z } = spot(dead.id);
  await live[0].goTo(x, z, 2.5); await wait(500);
  const [byLiving, byGhost, leak] = await Promise.all([live[0].hears(dead.id), dead.hears(live[0].id), dead.sends(live[0].id)]);
  check('a ghost hears the living, they get nothing from the ghost', !spot(dead.id).alive && !byLiving.talk && heard(byGhost) && leak < 50, `${leak} bytes/s`);
  await live[0].run(`game.net.send('report', '${dead.id}')`);
  await until(() => state().phase === 'talk' || state().phase === 'vote'); await wait(800);
  const [m1, m2, m3] = await Promise.all([live[0].hears(live[1].id), live[1].hears(live[0].id), live[0].hears(dead.id)]);
  check('meeting: the living hear each other at full volume, not the dead', heard(m1) && heard(m2) && m1.volume > 0.95 && !m3.talk);
  check('the voice buttons are reachable in the meeting', await live[0].run("document.getElementById('meeting').contains(document.getElementById('voice'))"));

  // Leaving, and devices that fail.
  await live[1].run('game.net.leave()'); await wait(600);
  check('leaving closes the connections and the microphone', await live[1].run('game.voice.links.size === 0 && !game.voice.stream') && await live[0].run(`!game.voice.links.has('${live[1].id}')`));
  await stranger.run("game.voice.stream.getTracks().forEach((t) => { t.stop(); t.dispatchEvent(new Event('ended')); })");
  check('microphone pulled out: opens the next one', await until(() => stranger.run("game.voice.mic === 'ready' && game.voice.stream.getAudioTracks()[0].readyState === 'live'"), 5000));
  await stranger.run("navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('', 'NotFoundError'); }; game.voice.openMic()");
  check('no microphone at all: said so', await until(() => stranger.run("game.voice.mic === 'missing'"), 3000));
  const lan = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  if (lan) {
    const p = await Page.open('', `http://${lan}:${WEB}/`);
    await p.enter(); await wait(500); await p.click('voice-mic'); await wait(300);
    check('page without https: says that the microphone needs it', await p.run("game.voice.mic === 'insecure'"));
  }
  await Promise.all(bots.map((t) => t.room.leave()));
} catch (e) { failed++; console.error(e); }
ws.close();
for (const k of kids) { k.removeAllListeners('exit'); k.kill(); }
await wait(800);
try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* Chrome still holds a file in the temp folder */ }
console.log(failed ? `${failed} FAILED` : 'All passed');
process.exit(failed ? 1 : 0);
