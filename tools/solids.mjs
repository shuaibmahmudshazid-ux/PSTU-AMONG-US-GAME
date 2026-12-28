// Finds solid things that players could walk through, and writes their outlines to shared/solids.json.
// Usage: node tools/solids.mjs          after something was built or moved on the campus
//        node tools/solids.mjs --check  only looks; fails when a player still gets into something
// It opens the real game in headless Chrome and compares what is drawn with what CollisionWorld knows.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, chrome, client, finish, serve, temp, wait } from '../client/promo/chrome.mjs';

const check = process.argv.includes('--check'), file = join(client, '../shared/solids.json'), PORT = 5297;
if (!check) writeFileSync(file, '[]\n'); // measure without the old outlines

/** Runs in the page. */
const search = `
  const CELL = 0.1, LOW = 0.35, HIGH = 1.55, BODY = 0.24; // the middle of a player must stay this far from everything between LOW and HIGH
  game.renderer.setAnimationLoop(null);
  game.tiny.hide(game.camera.position, 0); // far things are not drawn, but they are there
  let scene = game.trees.chunks[0].near; while (scene.parent) scene = scene.parent;
  const { world } = game, cells = new Map(), around = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * BODY, Math.sin(i * Math.PI / 4) * BODY]);
  // Not solid: plants, points, wires, the sky, see-through things (the bridges, order -8, are solid) and people
  const soft = (o) => o.isInstancedMesh || o.isPoints || o.isLineSegments || o.renderOrder === 100 || (o.material.transparent && o.renderOrder !== -8) || o.material.type === 'MeshToonMaterial' || o.geometry.attributes.leaf;
  const known = new Map(), touched = (x, z) => {
    const key = Math.floor(x / CELL) + ',' + Math.floor(z / CELL); let k = known.get(key);
    if (k === undefined) known.set(key, k = world.floorAt(x, z, 0.8) === 0 && (world.isFree(x, z) || around.some(([i, j]) => world.isFree(x + i, z + j))) ? key : '');
    return k;
  };
  scene.updateMatrixWorld(true);
  scene.traverseVisible((o) => {
    if (!o.isMesh || soft(o)) return;
    const p = o.geometry.attributes.position, index = o.geometry.index, m = o.matrixWorld.elements;
    const at = (i) => { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]; };
    for (let i = 0, n = index ? index.count : p.count; i < n; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(index ? index.getX(i + k) : i + k));
      if (Math.max(a[1], b[1], c[1]) < LOW || Math.min(a[1], b[1], c[1]) > HIGH) continue;
      const long = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2])), s = Math.min(900, Math.max(1, Math.ceil(long / 0.12)));
      for (let u = 0; u <= s; u++) for (let v = 0; v <= s - u; v++) {
        const q = u / s, r = v / s, t = 1 - q - r, y = a[1] * t + b[1] * q + c[1] * r;
        if (y < LOW || y > 4) continue;
        const x = a[0] * t + b[0] * q + c[0] * r, z = a[2] * t + b[2] * q + c[2] * r, key = touched(x, z);
        if (!key) continue;
        const e = cells.get(key) ?? { x, z, solid: false, top: 0 };
        e.solid ||= y <= HIGH; e.top = Math.max(e.top, y); cells.set(key, e);
      }
    }
  });
  for (const [k, e] of cells) if (!e.solid) cells.delete(k);
  // Groups of cells with no gap a player fits through
  const groups = [], seen = new Set(), reach = 4;
  for (const first of cells.keys()) {
    if (seen.has(first)) continue;
    const todo = [first], group = []; seen.add(first);
    while (todo.length) {
      const k = todo.pop(), [i, j] = k.split(',').map(Number); group.push(cells.get(k));
      for (let di = -reach; di <= reach; di++) for (let dj = -reach; dj <= reach; dj++) { const n = (i + di) + ',' + (j + dj); if (cells.has(n) && !seen.has(n)) { seen.add(n); todo.push(n); } }
    }
    groups.push(group.map((c) => [+c.x.toFixed(2), +c.z.toFixed(2), +c.top.toFixed(2)]));
  }
  return JSON.stringify(groups);`;

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && cross(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}
const area = (r) => Math.abs(r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
/** The smallest turned rectangle around the points: straight sides are nice to walk along. */
function box(points) {
  const h = hull(points); let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const u = h.map((p) => p[0] * d[0] + p[1] * d[1]), v = h.map((p) => p[1] * d[0] - p[0] * d[1]), [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
    const size = (u1 - u0 + 0.05) * (v1 - v0 + 0.05);
    if (!best || size < best.size) best = { size, long: Math.max(u1 - u0, v1 - v0), ring: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([p, q]) => [p * d[0] - q * d[1], p * d[1] + q * d[0]]), d, u0, u1, v0, v1 };
  }
  return best;
}
/** Outlines of a group: one if it fills its box, else the box is halved, so that corners between walls stay open. */
function outlines(points) {
  if (points.length < 3 || hull(points).length < 3) { const x = points.map((p) => p[0]), z = points.map((p) => p[1]), e = 0.05; const [x0, x1, z0, z1] = [Math.min(...x) - e, Math.max(...x) + e, Math.min(...z) - e, Math.max(...z) + e]; return [{ ring: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], points }]; }
  const b = box(points), { d } = b, U = b.u1 - b.u0, V = b.v1 - b.v0, n = 14, side = new Set();
  // How far from the points is the emptiest place of the outline of the box? Hollow things (a bus) are fine.
  let far = 0;
  for (let i = 0; i <= n; i++) for (const [p, q] of [[i / n, 0], [i / n, 1], [0, i / n], [1, i / n]]) {
    const x = (b.u0 + p * U) * d[0] - (b.v0 + q * V) * d[1], z = (b.u0 + p * U) * d[1] + (b.v0 + q * V) * d[0];
    far = Math.max(far, Math.min(...points.map((c) => Math.hypot(c[0] - x, c[1] - z))));
  }
  const h = hull(points);
  if (far < 0.35 || b.long < 0.9) return [{ ring: b.ring, points }];
  if (h.length > 5 && area(h) > 0.6 && far < 0.2 * b.long + 0.3 && Math.min(U, V) > 0.6 * Math.max(U, V)) return [{ ring: h, points }]; // round
  const alongU = U >= V, mid = alongU ? (b.u0 + b.u1) / 2 : (b.v0 + b.v1) / 2, value = (p) => (alongU ? p[0] * d[0] + p[1] * d[1] : p[1] * d[0] - p[0] * d[1]);
  const low = points.filter((p) => value(p) <= mid + 0.05), high = points.filter((p) => value(p) >= mid - 0.05);
  if (!low.length || !high.length || low.length === points.length || high.length === points.length) return [{ ring: b.ring, points }];
  return [...outlines(low), ...outlines(high)];
}

try {
  build('.', join(temp, 'solids'), { VITE_TEST: '1', VITE_LOGIN: 'off' }); await serve(join(temp, 'solids'), PORT);
  const { js } = await chrome(`http://127.0.0.1:${PORT}/`, 480, 320);
  for (let i = 0; i < 200 && !(await js('return !!window.game?.lobby && document.body.classList.contains("loaded")')); i++) await wait(200);
  const groups = JSON.parse(await js(search)), big = groups.filter((g) => g.length > 2);
  if (check) {
    for (const g of big.sort((a, b) => b.length - a.length).slice(0, 25)) console.log(`${g.length} spots at x ${g[0][0]}, z ${g[0][1]}`);
    console.log(big.length ? `${big.length} things can be walked into` : 'Nothing solid can be walked into'); finish(big.length ? 1 : 0);
  } else {
    const solids = big.flatMap(outlines).map(({ ring, points }) => {
      const top = Math.max(...points.map((p) => p[2])), r = ring.map((p) => p.map((v) => +v.toFixed(2)));
      return { ring: r, height: top > 2 && area(ring) > 2 ? +top.toFixed(1) : 0, ...(top < 1 ? { top: +top.toFixed(2) } : {}) }; // big things hide the camera's view, low ones can be jumped onto
    });
    writeFileSync(file, `[\n${solids.map((s) => JSON.stringify(s)).join(',\n')}\n]\n`);
    console.log(`${big.length} things, ${solids.length} outlines written to shared/solids.json`); finish();
  }
} catch (e) { console.error(e); finish(1); }
