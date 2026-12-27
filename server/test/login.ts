// Google login with a stand-in for Google's key server. Usage: npm run test:login
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@colyseus/sdk';
import { FIREBASE } from '../../shared/firebase.ts';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const PORT = 2594, ID = FIREBASE.projectId, URL_ = `ws://localhost:${PORT}`;
const good = await generateKeyPair('RS256'), bad = await generateKeyPair('RS256');
const keys = createServer(async (_, r) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ keys: [{ ...(await exportJWK(good.publicKey)), kid: 'k', alg: 'RS256', use: 'sig' }] })); });
await new Promise<void>((ok) => keys.listen(0, '127.0.0.1', ok));
const server = spawn(process.execPath, ['--import', './json-hook.mjs', 'src/index.ts'], {
  env: { ...process.env, PORT: String(PORT), LOGIN: '', LOGIN_KEYS_URL: `http://127.0.0.1:${(keys.address() as AddressInfo).port}/` }, stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise<void>((ok, no) => { server.stdout.on('data', (d) => { if (String(d).includes('ready')) ok(); }); server.on('exit', () => no(new Error('server did not start'))); });
console.info = () => {};

let failed = 0;
const check = (name: string, ok: boolean, extra: unknown = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) failed++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const token = (sub: string, o: { aud?: string; iss?: string; exp?: number; by?: string; key?: CryptoKey } = {}) => new SignJWT({ email: 'secret@example.test', name: 'Real Name', firebase: { sign_in_provider: o.by ?? 'google.com' } })
  .setProtectedHeader({ alg: 'RS256', kid: 'k' }).setSubject(sub).setAudience(o.aud ?? ID).setIssuer(o.iss ?? `https://securetoken.google.com/${ID}`)
  .setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + (o.exp ?? 3600)).sign(o.key ?? good.privateKey);
const client = (t = '') => { const c = new Client(URL_); if (t) c.auth.token = t; return c; };
const error = (p: Promise<unknown>) => p.then(() => 'let in', (e) => String(e.message));

try {
  const refused = async (name: string, t: string) => { const e = await error(client(t).create('campus', {})); check(name, e === 'login needed', e); };
  await refused('no login', '');
  await refused('nonsense', 'a.b.c');
  await refused('signed by somebody else', await token('1', { key: bad.privateKey }));
  await refused('made for another website', await token('1', { aud: 'other' }));
  await refused('not from Google', await token('1', { iss: 'https://example.test' }));
  await refused('signed in without Google', await token('1', { by: 'anonymous' }));
  await refused('too old', await token('1', { exp: -120 }));
  const [h, , s] = (await token('1')).split('.');
  await refused('changed after signing', `${h}.${Buffer.from(JSON.stringify({ sub: '2', aud: ID, iss: `https://securetoken.google.com/${ID}`, exp: 9e9 })).toString('base64url')}.${s}`);

  const a: any = await client(await token('1')).create('campus', { name: 'A' }), code = a.roomId;
  check('real login enters', /^[A-Z]{4}$/.test(code));
  const no = await error(client().joinById(code, {}));
  check('joining by code needs a login too', no === 'login needed', no);
  const twice = await error(client(await token('1')).joinById(code, { name: 'A2' }));
  check('one account, one player', twice.includes('same account'), twice);
  const b: any = await client(await token('2')).joinById(code, { name: 'B' });
  await wait(300);
  check('another account enters', a.state.players.size === 2, a.state.players.size);
  check('nothing private is sent to players', !/secret@|Real Name/.test(JSON.stringify(a.state.toJSON())));

  b.reconnection.enabled = false; b.connection.transport.ws?.close(4010); // line lost
  await wait(500);
  check('the lost player is offline', [...a.state.players.values()].some((p: any) => !p.online));
  const back: any = await client(await token('2')).joinById(code, { name: 'B again' });
  await wait(500);
  const names = [...a.state.players.values()].map((p: any) => p.name).sort().join();
  check('a lost player may enter again, and takes the old place', names === 'A,B again', names);
  await back.leave(); await wait(300);
  await client(await token('2')).joinById(code, { name: 'B3' });
  await wait(300);
  check('after leaving, the account is free again', a.state.players.size === 2);
} catch (e) { console.error(e); failed++; }
server.kill(); keys.close();
console.log(failed ? `${failed} FAILED` : 'All good');
process.exit(failed ? 1 : 0);
