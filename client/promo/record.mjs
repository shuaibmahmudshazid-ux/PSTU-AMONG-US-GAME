// Films the promo. Usage: node promo/record.mjs OUTDIR [from to] | stills t1,t2,...   (frames as jpg; N = pictures per frame)
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, chrome, finish, here, serve, temp, wait } from './chrome.mjs';
const [out, a, b] = process.argv.slice(2), site = join(temp, 'film'), WEB = 5190 + Math.floor(Math.random() * 3) * 7 + 40;
mkdirSync(out, { recursive: true });
build('promo', site); cpSync(join(here, 'ui'), join(site, 'ui'), { recursive: true });
await serve(site, WEB, (url, body) => writeFileSync(join(out, `${url.split('?')[1].padStart(5, '0')}.jpg`), body));
const page = await chrome(`http://localhost:${WEB}/?n=${process.env.N ?? 12}`, 1920, 1080);
try {
  for (let i = 0; i < 300 && !(await page.js('return !!window.ready')); i++) await wait(200);
  const list = a === 'stills' ? b.split(',').map((t) => Math.round(Number(t) * 30)) : Array.from({ length: (Number(b) || await page.js('return total')) - (Number(a) || 0) }, (_, i) => i + (Number(a) || 0));
  const t0 = Date.now();
  for (let i = 0; i < list.length; i += 5) { await page.js(`for (const n of ${JSON.stringify(list.slice(i, i + 5))}) await frame(n)`); if (i % 150 === 0) console.log(`${i + 5}/${list.length} ${((Date.now() - t0) / 1000).toFixed(0)}s`); }
  console.log(`done ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  finish();
} catch (e) { console.error(e); finish(1); }
