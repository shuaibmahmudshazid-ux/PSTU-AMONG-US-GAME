import * as THREE from 'three';
import type { CollisionWorld } from '../../shared/collision.ts';
import type { RoadShape } from '../../shared/roads.ts';
import type { GameMap, Pt } from '../../shared/map.ts';
import { onLibrary, PATH } from '../../shared/library.ts';
import { random } from '../../shared/trees.ts';
import { GRASS, grassGround } from './ground.ts';
import { clock } from './sky.ts';

const PX = 2; // pixels of the ground plan per meter

/** Plan of the campus: the colour of the grass, and in alpha where grass grows (it fades out towards everything else). */
function groundPlan(map: GameMap, scene: THREE.Scene, shapes: Map<string, RoadShape>): THREE.DataTexture {
  const { minX, maxX, minZ, maxZ } = map.bounds, w = (maxX - minX) * PX, h = (maxZ - minZ) * PX;
  const canvas = (blur: string) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.filter = blur; g.setTransform(PX, 0, 0, PX, -minX * PX, -minZ * PX); g.lineCap = g.lineJoin = 'round'; return g; };
  const ring = (g: CanvasRenderingContext2D, rings: Pt[][]) => { g.beginPath(); for (const r of rings) { r.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); } };
  const color = canvas('none');
  const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
  color.fillStyle = css(GRASS.country); color.fillRect(minX, minZ, maxX - minX, maxZ - minZ);
  color.fillStyle = css(GRASS.campus); for (const r of map.campus) { ring(color, [r]); color.fill(); }
  color.fillStyle = css(GRASS.field); for (const a of map.areas) if (!a.surface) { ring(color, [a.ring]); color.fill(); }
  const bare = canvas('none');
  bare.fillStyle = '#fff'; bare.fillRect(minX, minZ, maxX - minX, maxZ - minZ);
  bare.fillStyle = bare.strokeStyle = '#000';
  const cut = (rings: Pt[][], margin: number) => { ring(bare, rings); bare.fill('evenodd'); bare.lineWidth = margin * 2; bare.stroke(); };
  for (const a of map.areas) if (a.surface) cut([a.ring], 0.7);
  for (const p of map.water) cut([p.ring], 1);
  for (const b of map.buildings) cut([b.outer, ...b.holes], 0.7);
  for (const p of map.houses) cut([p.ring], 1.6);
  cut([PATH.map(onLibrary)], 0.6);
  for (const { line, left, right } of shapes.values()) {
    if (line.length < 2) continue;
    const dir = (s: Pt, e: Pt) => { const l = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1; return [(e[0] - s[0]) / l, (e[1] - s[1]) / l] as Pt; };
    const L: Pt[] = [], R: Pt[] = [];
    line.forEach((p, i) => {
      const d1 = i ? dir(line[i - 1], p) : dir(p, line[i + 1]), d2 = i + 1 < line.length ? dir(p, line[i + 1]) : d1;
      const tx = d1[0] + d2[0], tz = d1[1] + d2[1], tl = Math.hypot(tx, tz) || 1, ux = tx / tl, uz = tz / tl;
      const k = Math.min(1.6, 1 / Math.max(0.25, ux * d1[0] + uz * d1[1]));
      L.push([p[0] + uz * left[i] * k, p[1] - ux * left[i] * k]);
      R.push([p[0] - uz * right[i] * k, p[1] + ux * right[i] * k]);
    });
    cut([[...L, ...R.reverse()]], 1.45);
    const cap = Math.min(left[0], right[0], left.at(-1)!, right.at(-1)!) + 1.45;
    for (const [x, z] of [line[0], line.at(-1)!]) { bare.beginPath(); bare.arc(x, z, cap, 0, Math.PI * 2); bare.fill(); }
  }
  for (const r of map.roads) { if (shapes.has(r.id)) continue; bare.beginPath(); r.points.forEach(([x, z], i) => (i ? bare.lineTo(x, z) : bare.moveTo(x, z))); bare.lineWidth = r.width + (r.width > 3 ? 2.8 : 1.9); bare.stroke(); }
  // Open concrete drain (Lal Komol pond -> behind Shaheed Minar): keep 3D grass out of the trench & curbs
  {
    const ox = -240.52, oz = 18.36, sx = 0.1637, cz = -0.9865;
    const at = (u: number, s: number): Pt => [ox + sx * s + cz * u, oz + cz * s - sx * u];
    cut([[at(-0.82, -9.6), at(0.82, -9.6), at(0.82, 124.5), at(-0.82, 124.5)]], 0.35);
  }
  // Slabs, steps and paths that were built flat on the ground
  const at = [0, 1, 2].map(() => new THREE.Vector3());
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || (o.material as THREE.Material).transparent) return;
    const p = o.geometry.attributes.position, index = o.geometry.index, n = index ? index.count : p.count;
    for (let i = 0; i < n; i += 3) {
      at.forEach((v, k) => v.fromBufferAttribute(p, index ? index.getX(i + k) : i + k).applyMatrix4(o.matrixWorld));
      const low = Math.min(at[0].y, at[1].y, at[2].y), high = Math.max(at[0].y, at[1].y, at[2].y);
      if (low > 0.004 && high < 0.45 && high - low < 0.02) cut([at.map((v): Pt => [v.x, v.z])], 0.15);
    }
  });
  const soft = canvas(`blur(${0.6 * PX}px)`); soft.setTransform(1, 0, 0, 1, 0, 0); soft.drawImage(bare.canvas, 0, 0);
  const data = color.getImageData(0, 0, w, h), grows = soft.getImageData(0, 0, w, h).data;
  for (let i = 0; i < grows.length; i += 4) data.data[i + 3] = grows[i];
  const t = new THREE.DataTexture(new Uint8Array(data.data.buffer), w, h);
  t.colorSpace = THREE.SRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** One quarter of a square net around the middle, so that what lies behind the camera is not drawn. `hole`: the next finer net lies there. */
function sheet(n: number, hole: boolean, qx: number, qz: number): THREE.BufferGeometry {
  const pos: number[] = [], index: number[] = [], half = n / 2, inner = n / 4 - 2;
  for (let j = 0; j <= half; j++) for (let i = 0; i <= half; i++) pos.push(i - half * (1 - qx), 0, j - half * (1 - qz));
  for (let j = 0; j < half; j++) for (let i = 0; i < half; i++) {
    const x = i - half * (1 - qx), z = j - half * (1 - qz);
    if (hole && x >= -inner && x < inner && z >= -inner && z < inner) continue;
    const a = j * (half + 1) + i, b = a + 1, c = a + half + 1, d = c + 1;
    if ((i + j) % 2) index.push(a, c, b, b, c, d); else index.push(a, c, d, a, d, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index);
  g.computeBoundingSphere(); g.boundingSphere!.radius += 4;
  return g;
}

const SIZE = 256; // points of the pattern; one per finest cell
/** The growth of the grass, worked out once: r = height of the blade, g = thickness of the clump, b and a = slope of the clumps. Repeats. */
function growth(): THREE.DataTexture {
  const rnd = random(4711), white = Float32Array.from({ length: SIZE * SIZE }, rnd), at = (x: number, y: number) => ((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE);
  /** Smooth bumps, `cells` of them along one side. */
  const bumps = (cells: number, seed: number) => {
    const g = random(seed), v = Array.from({ length: cells * cells }, g), s = SIZE / cells;
    return (x: number, y: number) => {
      const fx = x / s, fy = y / s, i = Math.floor(fx), j = Math.floor(fy), e = (t: number) => t * t * (3 - 2 * t), u = e(fx - i), w = e(fy - j), p = (a: number, b: number) => v[((b + cells) % cells) * cells + ((a + cells) % cells)];
      return (p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - w) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * w;
    };
  };
  const fine = bumps(32, 1), wide = bumps(9, 2), thick = new Float32Array(SIZE * SIZE), data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) thick[at(x, y)] = fine(x, y) * 0.62 + wide(x, y) * 0.38;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const k = at(x, y), slope = (a: number, b: number) => Math.max(0, Math.min(255, 128 + (thick[a] - thick[b]) * 300));
    data.set([white[k] ** 2.4 * 255, thick[k] * 255, slope(at(x + 3, y), at(x - 3, y)), slope(at(x, y + 3), at(x, y - 3))], k * 4);
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

/**
 * The grass of the whole campus as a tessellated surface: a net of small triangles that follows the player, fine near and
 * coarse far away, and is lifted into blades by the graphics card. Every point of the campus always gets the same height,
 * so nothing swims while walking. Further away the painted ground of ground.ts goes on.
 * Cheap on purpose: two texture reads for each point, nothing for the processor, and it hides the painted layers below it.
 */
export class Turf {
  private levels: { meshes: THREE.Mesh[]; cell: number }[] = [];
  private me = { value: new THREE.Vector2() };

  constructor(scene: THREE.Scene, map: GameMap, world: CollisionWorld, phone: boolean) {
    const n = phone ? 88 : 136, finest = phone ? 0.07 : 0.05, count = 4, reach = (finest * 2 ** (count - 1) * n) / 2;
    const { minX, maxX, minZ, maxZ } = map.bounds, plan = { value: groundPlan(map, scene, world.roads) }, grown = { value: growth() }, material = grassGround();
    material.bumpMap = null; // the blades are real here
    const before = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      Object.assign(shader.uniforms, { plan, grown, me: this.me, wind: clock });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D plan, grown; uniform vec2 me; uniform float wind;
          varying vec3 vTurf; varying vec3 vBlade; varying vec4 vField;`)
        .replace('#include <beginnormal_vertex>', `
          float cellSize = modelMatrix[0].x; vec2 at = position.xz * cellSize + modelMatrix[3].xz;
          vec4 ground = texture2D(plan, (at - vec2(${minX.toFixed(1)}, ${minZ.toFixed(1)})) / vec2(${(maxX - minX).toFixed(1)}, ${(maxZ - minZ).toFixed(1)}));
          vec4 seed = texture2D(grown, (floor(at / ${finest.toFixed(4)} + 0.5) + 0.5) / ${SIZE}.0);
          float away = distance(at, me);
          float grow = smoothstep(0.55, 0.95, ground.a) * (1.0 - smoothstep(${(reach * 0.5).toFixed(1)}, ${(reach * 0.95).toFixed(1)}, away));
          float tip = seed.r * mix(1.0, 0.42, smoothstep(1.0, ${(finest * n * 0.45).toFixed(2)}, away)), thick = seed.g;
          float tall = (0.006 + thick * 0.03 + tip * (0.075 + 0.2 * thick * thick)) * grow;
          vec2 lean = (vec2(fract(seed.r * 57.0), fract(seed.r * 131.0)) - 0.5) * min(cellSize, 0.12) + tip * vec2(0.035, 0.02);
          lean += tip * 0.03 * vec2(sin(wind * 1.4 + at.x * 0.5 + at.y * 0.3), cos(wind * 1.1 + at.y * 0.45));
          lean *= grow;
          vec3 objectNormal = normalize(vec3(-(seed.b - 0.5) * 1.1 - lean.x * 3.0, 1.0, -(seed.a - 0.5) * 1.1 - lean.y * 3.0) * vec3(grow, 1.0, grow));
          vTurf = ground.rgb; vBlade = vec3(seed.r, thick, grow); vField = vec4(at + lean, tall, away); // the colour does not depend on the distance`)
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x + lean.x / cellSize, tall / cellSize, position.z + lean.y / cellSize);')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (mapTransform * vec3(position.xz * modelMatrix[0].x + modelMatrix[3].xz, 1.0)).xy;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTurf; varying vec3 vBlade; varying vec4 vField;')
        .replace('#include <map_fragment>', `if (vBlade.z < 0.04) discard;
          // Close by, the triangles are cut into thin blades: the higher up, the fewer are left
          if (vField.w < 7.0) {
            vec2 c = floor(vField.xy * vec2(95.0, 60.0)); vec3 q = fract(vec3(c.xyx) * 0.1031); q += dot(q, q.yzx + 33.33);
            if (vField.z > 0.022 + 0.15 * fract((q.x + q.y) * q.z) + 0.03 * vField.w * smoothstep(2.0, 7.0, vField.w)) discard;
          }
          diffuseColor.rgb = vTurf;
          #include <map_fragment>`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          // Dark and damp at the roots, light at the tips; here and there dry or lush, and thin blades drawn between the real ones
          float full = smoothstep(0.04, 0.6, vBlade.z);
          float dry = smoothstep(0.35, 0.8, texture2D(map, vField.xy * 0.013).g * 1.3 - 0.45 + vBlade.x * 0.35);
          float blades = texture2D(map, vec2(vField.x * 1.1 + vField.y * 0.25, vField.y * 0.42)).g;
          float lift = clamp(vBlade.x * 1.25 + vBlade.y * 0.3, 0.0, 1.0);
          vec3 leaf = diffuseColor.rgb * mix(vec3(0.62, 0.70, 0.52), vec3(1.34, 1.30, 0.92), lift) * (0.66 + 0.5 * blades);
          leaf = mix(leaf, leaf * vec3(1.22, 1.04, 0.70), dry * 0.45);
          diffuseColor.rgb = mix(diffuseColor.rgb, leaf, full);`);
    };
    material.customProgramCacheKey = () => 'turf';
    const quarters = [0, 1].flatMap((qx) => [0, 1].map((qz) => [qx, qz])), whole = quarters.map(([x, z]) => sheet(n, false, x, z)), rim = quarters.map(([x, z]) => sheet(n, true, x, z));
    for (let i = 0; i < count; i++) {
      const cell = finest * 2 ** i, meshes = (i ? rim : whole).map((g) => {
        const mesh = new THREE.Mesh(g, material);
        mesh.scale.setScalar(cell); mesh.receiveShadow = true;
        mesh.layers.set(1); // not in the mirror of the ponds
        scene.add(mesh);
        return mesh;
      });
      this.levels.push({ meshes, cell });
    }
  }

  update(x: number, z: number) {
    this.me.value.set(x, z);
    for (const { meshes, cell } of this.levels) for (const m of meshes) m.position.set(Math.round(x / (cell * 2)) * cell * 2, 0, Math.round(z / (cell * 2)) * cell * 2);
  }
}
