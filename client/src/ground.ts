import { BRIDGE_ROAD, onBridge } from '../../shared/bridge.ts';
import * as THREE from 'three';
import type { GameMap, Pt } from '../../shared/map.ts';
import { canvasTexture } from './textures.ts';
import { clock, SKY, SUN } from './sky.ts';

const area = (ring: Pt[]) => ring.reduce((s, [x, z], i) => {
  const [nx, nz] = ring[(i + 1) % ring.length];
  return s + x * nz - nx * z;
}, 0);
const oriented = (ring: Pt[], positive: boolean) => (area(ring) > 0 === positive ? ring : [...ring].reverse());

/** Flat shapes at y = 0. Colours carry an alpha, so edges can fade into the layer below. */
class Layer {
  private pos: number[] = []; private color: number[] = []; private idx: number[] = [];

  private point(x: number, z: number, c: THREE.Color, a: number) { this.pos.push(x, 0, z); this.color.push(c.r, c.g, c.b, a); return this.pos.length / 3 - 1; }

  fill(ring: Pt[], hex: number) {
    const v = oriented(ring, false).map(([x, z]) => new THREE.Vector2(x, -z)), c = new THREE.Color(hex);
    const i = this.pos.length / 3;
    for (const p of v) this.point(p.x, -p.y, c, 1);
    for (const t of THREE.ShapeUtils.triangulateShape(v, [])) this.idx.push(i + t[0], i + t[1], i + t[2]);
  }

  /** Strip along a line with mitred corners, round ends, and an edge that fades out over `feather` meters. */
  strip(line: Pt[], width: number, feather: number, hex: number, closed = false) {
    const c = new THREE.Color(hex), n = line.length, inner = width / 2, outer = inner + feather;
    const pts = closed ? [...line, line[0]] : line, rows: number[][] = [];
    const dir = (s: Pt, e: Pt) => new THREE.Vector2(e[0] - s[0], e[1] - s[1]).normalize();
    pts.forEach((p, i) => {
      const prev = closed ? line[(i - 1 + n) % n] : pts[i - 1], next = closed ? line[(i + 1) % n] : pts[i + 1];
      const d1 = prev ? dir(prev, p) : dir(p, next!), d2 = next ? dir(p, next) : d1;
      const t = d1.clone().add(d2).normalize(), k = Math.min(1.8, 1 / Math.max(0.2, t.dot(d1)));
      rows.push([-outer, -inner, inner, outer].map((o, j) => this.point(p[0] - t.y * o * k, p[1] + t.x * o * k, c, j === 0 || j === 3 ? 0 : 1)));
    });
    rows.slice(1).forEach((r, i) => {
      const q = rows[i];
      for (let j = 0; j < 3; j++) this.idx.push(q[j], q[j + 1], r[j], q[j + 1], r[j + 1], r[j]);
    });
    if (closed) return;
    for (const [x, z] of [line[0], line[n - 1]]) { // round ends also close the corners where roads meet
      const mid = this.point(x, z, c, 1), sides = 20, ring: number[][] = [];
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        ring.push([inner, outer].map((r, j) => this.point(x + Math.cos(a) * r, z + Math.sin(a) * r, c, 1 - j)));
      }
      ring.slice(1).forEach((r, k) => { const q = ring[k]; this.idx.push(mid, q[0], r[0], q[0], q[1], r[0], q[1], r[1], r[0]); });
    }
  }

  /** Soft contact shadow on the ground along the outside of a wall ring (interior on the left of each edge). */
  contact(ring: Pt[], width: number, alpha: number) {
    const c = new THREE.Color(0x1c2416), n = ring.length;
    const normal = (a: Pt, b: Pt) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return new THREE.Vector2((b[1] - a[1]) / l, -(b[0] - a[0]) / l); };
    const rows = ring.map((p, i) => {
      const n1 = normal(ring[(i - 1 + n) % n], p), n2 = normal(p, ring[(i + 1) % n]), m = n1.clone().add(n2).normalize();
      const k = width * Math.min(1.5, 1 / Math.max(0.3, m.dot(n1)));
      return [this.point(p[0], p[1], c, alpha), this.point(p[0] + m.x * k, p[1] + m.y * k, c, 0)];
    });
    rows.forEach((q, i) => { const r = rows[(i + 1) % n]; this.idx.push(q[0], q[1], r[0], q[1], r[1], r[0]); });
  }

  mesh(material: THREE.Material, order: number): THREE.Mesh {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, i) => this.pos[(i >> 1) * 3 + (i % 2) * 2]), 2));
    g.setIndex(this.idx);
    const m = new THREE.Mesh(g, material);
    m.renderOrder = order; m.receiveShadow = true;
    return m;
  }
}

/** Repeating pale pattern, multiplied with the layer's colour. `size` = meters per tile. */
function pattern(size: number, strength: number, paint: (g: CanvasRenderingContext2D, rnd: () => number) => void, anisotropy: number) {
  let s = 5;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const map = canvasTexture(512, 512, (g) => paint(g, rnd));
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.setScalar(1 / size);
  map.anisotropy = anisotropy;
  const material = new THREE.MeshLambertMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => { // the same pattern, much larger, hides the repeats
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= mix(1.0, 1.7 * texture2D(map, vMapUv * 0.083 + 0.31).g * (0.55 + 0.6 * texture2D(map, vMapUv * 0.019).g), ${strength.toFixed(2)});`);
  };
  material.customProgramCacheKey = () => `ground${strength}`;
  return material;
}
/** Draws something at a random place, repeated over the edges so that the tile has no seam. */
const scatter = (g: CanvasRenderingContext2D, rnd: () => number, n: number, draw: (x: number, y: number) => void, reach = 40) => {
  for (let i = 0; i < n; i++) {
    const x = rnd() * 512, y = rnd() * 512, state = [rnd(), rnd()];
    for (const ox of new Set([0, x < reach ? 512 : x > 512 - reach ? -512 : 0])) for (const oy of new Set([0, y < reach ? 512 : y > 512 - reach ? -512 : 0])) {
      g.save(); g.translate(x + ox, y + oy); g.rotate(state[0] * 6.28); g.scale(0.6 + state[1] * 0.8, 0.6 + state[1] * 0.8); draw(state[0], state[1]); g.restore();
    }
  }
};
const blotches = (g: CanvasRenderingContext2D, rnd: () => number, n: number, r: number, dark: string, light: string) =>
  scatter(g, rnd, n, (a) => {
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r); f.addColorStop(0, a < 0.5 ? dark : light); f.addColorStop(1, `${(a < 0.5 ? dark : light).slice(0, 7)}00`);
    g.fillStyle = f; g.fillRect(-r, -r, r * 2, r * 2);
  }, r * 1.5);

function createWater(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), time: clock, sun: { value: SUN },
      deep: { value: new THREE.Color(0x2f5b4c) }, low: { value: new THREE.Color(SKY) }, high: { value: new THREE.Color(0x5f9fd0) },
    },
    vertexShader: `varying vec3 vW;
      #include <fog_pars_vertex>
      void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; vec4 mvPosition = viewMatrix * vec4(vW, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float time; uniform vec3 sun, deep, low, high; varying vec3 vW;
      #include <fog_pars_fragment>
      void main() {
        vec2 p = vW.xz; float t = time;
        float far = clamp(length(vW - cameraPosition) / 90.0, 0.0, 1.0);
        vec2 s = vec2(0.0);
        s += vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 2.1 + t * 1.1 + sin(p.y * 0.7));
        s += vec2(-0.5, 0.86) * cos(dot(p, vec2(-0.5, 0.86)) * 3.3 + t * 1.4 + sin(p.x * 0.9));
        s += vec2(0.95, -0.3) * cos(dot(p, vec2(0.95, -0.3)) * 6.1 - t * 1.9 + sin(p.y * 1.7)) * 0.7;
        vec3 n = normalize(vec3(s.x * 0.022 * (1.0 - far * 0.7), 1.0, s.y * 0.022 * (1.0 - far * 0.7)));
        vec3 v = normalize(cameraPosition - vW), r = reflect(-v, n);
        float fresnel = 0.06 + 0.8 * pow(1.0 - max(dot(v, n), 0.0), 3.0);
        // The far bank mirrors as a dark, uneven band of trees just above the horizon.
        float a = atan(r.x, r.z), trees = 0.13 + 0.035 * sin(a * 23.0) + 0.025 * sin(a * 57.0 + 1.0);
        vec3 up = mix(vec3(0.07, 0.13, 0.05), mix(low, high, smoothstep(0.0, 0.6, max(r.y, 0.0))), smoothstep(trees - 0.03, trees + 0.05, r.y));
        vec3 c = mix(deep * (0.92 + 0.1 * sin(p.x * 0.11) * sin(p.y * 0.17)), up, clamp(fresnel, 0.0, 0.8));
        c += vec3(1.0, 0.9, 0.7) * pow(max(dot(r, sun), 0.0), 220.0) * 0.9;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** Ground, fields, ponds and roads all lie at y = 0, painted in order without depth writes. */
export function addGround(scene: THREE.Scene, map: GameMap, maxAnisotropy: number) {
  const { minX, maxX, minZ, maxZ } = map.bounds, m = 500, aniso = Math.min(8, maxAnisotropy);
  const [grass, dirt, tiles, bank, water, shoulder, roads, contact] = Array.from({ length: 8 }, () => new Layer());
  grass.fill([[minX - m, minZ - m], [maxX + m, minZ - m], [maxX + m, maxZ + m], [minX - m, maxZ + m]], 0x9cba6a);
  for (const ring of map.campus) grass.fill(ring, 0x8ab35c);
  for (const a of map.areas) {
    if (a.surface === 'paved' || a.surface === 'tile') tiles.fill(a.ring, a.surface === 'tile' ? 0xf0ece2 : 0xcf8f76);
    else if (a.surface) dirt.fill(a.ring, a.surface === 'sand' ? 0xd0bf98 : 0x639a48);
    else { grass.fill(a.ring, 0xa9c56c); grass.strip(a.ring, 0.1, 2.5, 0x9cbd63, true); }
    if (a.surface === 'sand') dirt.strip(a.ring, 0.1, 2, 0xc4b88c, true);
    if (a.surface !== 'crops') continue;
    const [nw, ne, se, sw] = a.ring; // crop rows, west to east
    for (let t = 0.04; t < 0.98; t += 0.045) {
      const at = (p: Pt, q: Pt): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      dirt.strip([at(nw, sw), at(ne, se)], 0.6, 0.25, 0x9a8a55);
    }
  }
  const houses = map.houses.map((h) => h.ring);
  for (const r of houses) dirt.strip(r, 1, 2.2, 0xbdac84, true); // trodden earth around the houses
  for (const w of map.water) {
    bank.strip(w.ring, 1.6, 1.8, 0xa8935f, true);
    water.fill(w.ring, 0xffffff);
    shoulder.strip(w.ring, 0.05, 0.55, 0x6f6a45, true); // wet edge
  }
  const color = (r: GameMap['roads'][number]) =>
    r.id === 'w367207567' ? 0xb0a998 : r.surface === 'wood' ? 0xa87848 : r.surface === 'mud' || r.surface === 'grass' ? 0xb99a6b
      : r.kind === 'secondary' ? 0x7b7d7c : r.kind === 'unclassified' ? 0x8d8c86
      : r.kind === 'footway' || r.kind === 'path' ? 0xcdbf9f : 0xb0a998; // campus roads are worn, dusty concrete
  // The bridge has its own deck, so only the piece of path before it is painted.
  const sorted = map.roads.map((r) => (r.id === BRIDGE_ROAD ? { ...r, points: [r.points[0], onBridge([0, 0])] } : r)).sort((a, b) => a.width - b.width);
  for (const r of sorted) shoulder.strip(r.points, r.width + 0.5, r.width > 3 ? 1.6 : 0.8, 0xc9ba95);
  for (const r of sorted) roads.strip(r.points, r.width - 0.2, 0.3, color(r));
  for (const b of map.buildings) for (const [i, r] of [b.outer, ...b.holes].entries()) contact.contact(oriented(r, i === 0), 1.9, 0.5);
  for (const r of houses) contact.contact(oriented(r, true), 1.2, 0.45);

  const grassMap = pattern(5, 0.75, (g, rnd) => {
    g.fillStyle = '#d6d6d0'; g.fillRect(0, 0, 512, 512);
    blotches(g, rnd, 34, 60, '#a9b09a55', '#ffffff50');
    for (const [c, n] of [['#9fae8a', 1700], ['#ffffe8', 1500], ['#7f9169', 900]] as const) {
      g.strokeStyle = c; g.lineWidth = 1.6; g.globalAlpha = 0.55;
      scatter(g, rnd, n, () => { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(3, -6, 1, -13); g.stroke(); }, 16);
    }
  }, aniso);
  const dirtMap = pattern(6, 0.6, (g, rnd) => {
    g.fillStyle = '#dedad2'; g.fillRect(0, 0, 512, 512);
    blotches(g, rnd, 40, 60, '#b7ab9850', '#ffffff48');
    scatter(g, rnd, 1500, (a) => { g.fillStyle = a < 0.5 ? '#a99f8d80' : '#ffffff80'; g.fillRect(0, 0, 2.5, 2); }, 6);
  }, aniso);
  const roadMap = pattern(5, 0.45, (g, rnd) => {
    g.fillStyle = '#dcdbd8'; g.fillRect(0, 0, 512, 512);
    blotches(g, rnd, 30, 70, '#aaa69c48', '#ffffff40');
    scatter(g, rnd, 5200, (a) => { g.fillStyle = a < 0.55 ? '#8f8c8570' : '#ffffff90'; g.fillRect(0, 0, 2.2, 2); }, 6);
    g.strokeStyle = '#7d797066'; g.lineWidth = 1.3; // hairline cracks
    scatter(g, rnd, 9, (a, b) => { g.beginPath(); g.moveTo(-34, 0); g.lineTo(-12, 8 * a); g.lineTo(6, -9 * b); g.lineTo(34, 6); g.stroke(); }, 60);
  }, aniso);
  const tileMap = pattern(2.4, 0.15, (g, rnd) => {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const k = 222 + Math.floor(rnd() * 30), s = 512 / 6;
      g.fillStyle = '#a7a298'; g.fillRect(i * s, j * s, s, s);
      g.fillStyle = `rgb(${k},${k},${k})`; g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
  }, aniso);
  const flat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  scene.add(
    grass.mesh(grassMap, -20), dirt.mesh(dirtMap, -19), tiles.mesh(tileMap, -18), bank.mesh(dirtMap, -17),
    water.mesh(createWater(), -16), shoulder.mesh(dirtMap, -15), roads.mesh(roadMap, -14), contact.mesh(flat, -13),
  );
}
