// Walks thousands of random paths and flood-fills the map. Usage: node tools/check-map.mjs
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ load: (url, ctx, next) => (url.endsWith('.json')
  ? { format: 'json', source: readFileSync(new URL(url)), shortCircuit: true } : next(url, ctx)),
  resolve: (s, ctx, next) => (s.endsWith('.json') ? next(s, { ...ctx, importAttributes: { type: 'json' } }) : next(s, ctx)) });
const { map } = await import('../shared/map.ts');
const { CollisionWorld, distToSegment } = await import('../shared/collision.ts');
const world = new CollisionWorld(map);
const gate = map.points.find((p) => p.name === 'Main Gate').at;
const start = world.nearestFree(gate[0], gate[1]);

let bad = 0;
const places = map.buildings.map((b) => world.nearestFree(...b.center));
for (let i = 0; i < 1500; i++) {
  let [x, z] = places[i % places.length];
  let a = Math.random() * 6.28;
  for (let k = 0; k < 200; k++) {
    if (Math.random() < 0.05) a = Math.random() * 6.28;
    [x, z] = world.move(x, z, Math.cos(a) * 0.9, Math.sin(a) * 0.9); // 9 m/s at only 10 FPS
    if (world.insideBuilding(x, z) || world.inWater(x, z)) { bad++; break; }
  }
}
console.log('Walks that ended inside a building or water:', bad);

const key = (x, z) => `${x},${z}`;
const at = (i, j) => [start[0] + i, start[1] + j];
const seen = new Set([key(0, 0)]), queue = [[0, 0]];
while (queue.length) {
  const [i, j] = queue.pop();
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const k = key(i + di, j + dj);
    if (seen.has(k)) continue;
    const from = at(i, j), to = at(i + di, j + dj);
    const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    if (world.isFree(...to) && world.isFree(...mid)) { seen.add(k); queue.push([i + di, j + dj]); }
  }
}
const cells = [...seen].map((k) => at(...k.split(',').map(Number)));
const unreachable = map.buildings.filter((b) => {
  const xs = b.outer.map((p) => p[0]), zs = b.outer.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs) - 2, Math.max(...xs) + 2, Math.min(...zs) - 2, Math.max(...zs) + 2];
  return !cells.some(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1
    && b.outer.some((p, i) => distToSegment(x, z, p, b.outer[(i + 1) % b.outer.length]) < 2));
});
console.log('Reachable area (m²):', seen.size);
console.log('Buildings not reachable from Main Gate:', unreachable.map((b) => b.name || b.id).join(', ') || 'none');
process.exit(bad ? 1 : 0);
