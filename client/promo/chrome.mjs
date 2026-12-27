// Headless Chrome, a static file server and a Vite build: shared by ui.mjs and record.mjs. No packages needed.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = dirname(fileURLToPath(import.meta.url)), client = join(here, '..');
export const temp = mkdtempSync(join(tmpdir(), 'pstu-promo-'));
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = [];
export function finish(code = 0) { kids.forEach((k) => k.kill()); setTimeout(() => { try { rmSync(temp, { recursive: true, force: true }); } catch { /* still in use */ } process.exit(code); }, 700); }

export function build(root, out, env = {}) {
  execFileSync(process.execPath, [join(client, 'node_modules/vite/bin/vite.js'), 'build', root, '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: client, env: { ...process.env, ...env }, stdio: 'inherit' });
}
export const run = (args, env, ready) => new Promise((ok) => {
  const p = spawn(process.execPath, args, { cwd: join(client, '../server'), env: { ...process.env, ...env } });
  kids.push(p); p.stdout.on('data', (d) => { if (String(d).includes(ready)) ok(); });
});
const TYPES = { js: 'text/javascript', css: 'text/css', html: 'text/html', png: 'image/png' };
export const serve = (dir, port, post) => new Promise((ok) => createServer(async (q, r) => {
  const path = decodeURIComponent(q.url.split('?')[0]);
  if (q.method === 'POST') { const parts = []; for await (const c of q) parts.push(c); await post(q.url, Buffer.concat(parts)); r.end(); return; }
  try { const b = await readFile(join(dir, path === '/' ? 'index.html' : path)); r.setHeader('content-type', TYPES[path.split('.').pop()] ?? (path === '/' ? 'text/html' : 'application/octet-stream')); r.end(b); } catch { r.statusCode = 404; r.end(); }
}).listen(port, '127.0.0.1', ok));

export async function chrome(url, width, height, scale = 1, mobile = false) {
  const exe = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
  const p = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${mkdtempSync(join(temp, 'c-'))}`, '--no-first-run', '--mute-audio', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling', '--disable-frame-rate-limit', '--disable-gpu-vsync', `--window-size=${width},${height}`, 'about:blank']);
  kids.push(p);
  const ws = new WebSocket(await new Promise((ok) => p.stderr.on('data', (d) => { const m = /listening on (\S+)/.exec(String(d)); if (m) ok(m[1]); })));
  await new Promise((ok) => { ws.onopen = ok; });
  let n = 0; const waiting = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') console.error(m.params.exceptionDetails.exception?.description); if (m.method === 'Runtime.consoleAPICalled') console.log(...m.params.args.map((a) => a.value ?? a.description)); waiting.get(m.id)?.(m); waiting.delete(m.id); };
  const cdp = (method, params = {}, sessionId) => new Promise((ok, no) => { waiting.set(++n, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result))); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' }), { sessionId: s } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  await cdp('Runtime.enable', {}, s);
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile }, s);
  if (mobile) await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, s);
  await cdp('Page.navigate', { url }, s);
  const js = async (code) => { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true }, s); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  return { js, cdp: (m, a) => cdp(m, a, s) };
}
