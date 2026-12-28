import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap } from '../../shared/map.ts';
import { GATE, gateToWorld, LEAVES, MAIN_GATE_WINGS, mainGatePose } from '../../shared/main-gate.ts';
import { getGatePbrKit, lightsUp } from './pbr.ts';
import { canvasTexture, pstuLogoTexture } from './textures.ts';

/** Paints text as large as fits the canvas width. */
function fitText(g: CanvasRenderingContext2D, text: string, y: number, size: number, maxWidth: number, family: string) {
  const font = (s: number) => { g.font = `700 ${s}px ${family}`; };
  font(size);
  font(Math.min(size, (size * maxWidth) / g.measureText(text).width));
  g.fillText(text, g.canvas.width / 2, y);
}
const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

export function createMainGate(map: GameMap, maxAnisotropy = 8): THREE.Group | null {
  const pose = mainGatePose(map);
  if (!pose) return null;

  const kit = getGatePbrKit(Math.min(8, maxAnisotropy));
  const group = new THREE.Group();
  group.position.set(pose.at[0], 0, pose.at[1]);
  group.rotation.y = pose.angle;

  const bricks: THREE.BufferGeometry[] = [];
  const granite: THREE.BufferGeometry[] = [];
  const plaster: THREE.BufferGeometry[] = [];
  const steel: THREE.BufferGeometry[] = [];
  const darkMetal: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const finials: THREE.BufferGeometry[] = [];
  const lights: THREE.BufferGeometry[] = [];
  const downlights: THREE.BufferGeometry[] = []; // white by day, green at night

  type Range = [number, number];
  const box = (x: Range, y: Range, z: Range) => {
    const g = new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]);
    return g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  };
  const scaleBox = (x: Range, y: Range, z: Range, uScale: number, vScale: number) => {
    const g = box(x, y, z), uv = g.attributes.uv;
    const w = x[1] - x[0], h = y[1] - y[0], d = z[1] - z[0];
    [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([u, v], face) => {
      for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, (uv.getX(i) * u) / uScale, (uv.getY(i) * v) / vScale);
    });
    return g;
  };
  const brick = (x: Range, y: Range, z: Range, m?: THREE.Matrix4) => {
    const g = scaleBox(x, y, z, 1.0, 0.6);
    if (m) g.applyMatrix4(m);
    bricks.push(g);
  };
  const push = (arr: THREE.BufferGeometry[], x: Range, y: Range, z: Range, m?: THREE.Matrix4) => {
    const g = scaleBox(x, y, z, 1.5, 1.5);
    if (m) g.applyMatrix4(m);
    arr.push(g);
  };

  const { block, column, post, tower, room, beam, wall } = GATE;
  type Part = { x0: number; x1: number; z0: number; z1: number; height: number };
  /** Brick on a low black foot, with thin black bands around it. */
  const stack = (p: Part, bands: number[], cap = true) => {
    push(granite, [p.x0 - 0.02, p.x1 + 0.02], [0, 0.14], [p.z0 - 0.02, p.z1 + 0.02]);
    brick([p.x0, p.x1], [0.14, p.height], [p.z0, p.z1]);
    for (const y of bands) push(granite, [p.x0 - 0.015, p.x1 + 0.015], [y, y + 0.07], [p.z0 - 0.015, p.z1 + 0.015]);
    if (cap) push(granite, [p.x0 - 0.03, p.x1 + 0.03], [p.height, p.height + 0.06], [p.z0 - 0.03, p.z1 + 0.03]);
  };
  stack(block, [1.1, 2.45, 4.4, 6.3]);
  stack(tower, [2.45, 4.4, 6.3]);
  stack(column, [], false);
  stack(post, [1.6]);
  stack(room, [0.6]);
  // The guard looks out at the road inside
  push(steel, [room.x0 + 0.45, room.x1 - 0.45], [1.1, 2.15], [room.z0 - 0.04, room.z0]);
  push(glass, [room.x0 + 0.52, room.x1 - 0.52], [1.17, 2.08], [room.z0 - 0.06, room.z0 - 0.02]);
  for (let y = 1.3; y < 2.05; y += 0.15) push(steel, [room.x0 + 0.52, room.x1 - 0.52], [y, y + 0.025], [room.z0 - 0.09, room.z0 - 0.06]);

  // Roof: brick edge, black coping, and lamps in the panelled ceiling
  brick([beam.x0, beam.x1], [beam.y0, beam.y1], [beam.z0, beam.z1]);
  push(granite, [beam.x0 - 0.05, beam.x1 + 0.05], [beam.y1, beam.y1 + 0.09], [beam.z0 - 0.05, beam.z1 + 0.05]);
  const ceiling = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#a85a44'; g.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 32) { g.fillStyle = '#6e3426'; g.fillRect(x, 0, 5, 128); g.fillStyle = '#ba6a52'; g.fillRect(x + 5, 0, 4, 128); }
  });
  ceiling.wrapS = ceiling.wrapT = THREE.RepeatWrapping; ceiling.repeat.set((beam.x1 - beam.x0) / 0.5, 1);
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(beam.x1 - beam.x0, beam.z1 - beam.z0).rotateX(Math.PI / 2).translate((beam.x0 + beam.x1) / 2, beam.y0 - 0.012, (beam.z0 + beam.z1) / 2),
    new THREE.MeshStandardMaterial({ map: ceiling, roughness: 0.6, metalness: 0.05 })));
  for (const x of [-6.2, -4.7, -3.2, -1.7, 1.7, 3.2, 4.7, 6.2]) for (const z of [-1.5, -0.5, 1, 2]) downlights.push(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12).translate(x, beam.y0 - 0.03, z));

  // Decorative wing walls: PBR terracotta brick piers & rails, textured cream plaster panels, polished granite plinth, metallic finials & 3D wrought-iron spikes
  const toLocal = ([wx, wz]: readonly [number, number]): [number, number] => {
    const dx = wx - pose.at[0], dz = wz - pose.at[1], c = Math.cos(pose.angle), s = Math.sin(pose.angle);
    return [dx * c - dz * s, dx * s + dz * c];
  };
  const m = new THREE.Matrix4();
  for (const w of MAIN_GATE_WINGS) {
    const start = toLocal(gateToWorld(pose, w.side === 'west' ? block.x0 : room.x1, 0)), end = toLocal(w.end);
    const dx = end[0] - start[0], dz = end[1] - start[1], len = Math.hypot(dx, dz), rot = Math.atan2(-dz, dx);
    const d = wall.depth / 2, h = wall.height, n = w.panels, step = len / n;
    m.makeRotationY(rot).setPosition(start[0], 0, start[1]);

    push(granite, [0, len], [0, 0.36], [-d - 0.03, d + 0.03], m);
    push(plaster, [0, len], [0.36, h - 0.16], [-d + 0.06, d - 0.06], m);
    brick([0, len], [0.36, 0.56], [-d, d], m);
    brick([0, len], [h - 0.24, h], [-d - 0.04, d + 0.04], m);

    // 3D wrought-iron horizontal rail & vertical spear pickets atop the wing wall
    push(darkMetal, [0, len], [h + 0.22, h + 0.26], [-0.025, 0.025], m);
    for (let sx = 0.22; sx < len - 0.18; sx += 0.22) {
      push(darkMetal, [sx - 0.014, sx + 0.014], [h, h + 0.44], [-0.014, 0.014], m);
      finials.push(new THREE.ConeGeometry(0.03, 0.09, 5).translate(sx, h + 0.48, 0).applyMatrix4(m));
    }

    for (let i = 0; i <= n; i++) {
      const x = Math.min(len - 0.14, Math.max(0.14, i * step));
      brick([x - 0.15, x + 0.15], [0.36, h + 0.08], [-d - 0.04, d + 0.04], m);
      if (i > 0) {
        // A small black lantern on every pier
        push(darkMetal, [x - 0.09, x + 0.09], [h + 0.08, h + 0.14], [-0.09, 0.09], m);
        lights.push(new THREE.CylinderGeometry(0.1, 0.065, 0.24, 6).translate(x, h + 0.26, 0).applyMatrix4(m));
        darkMetal.push(new THREE.ConeGeometry(0.15, 0.14, 6).translate(x, h + 0.45, 0).applyMatrix4(m));
      }
    }
  }

  // Steel leaves: spears, rails, and a band of rings
  const leafSteel: THREE.BufferGeometry[] = [];
  for (const l of LEAVES) {
    const gh = GATE.leafHeight, n = Math.round(l.length / 0.15);
    m.makeRotationY(l.dir === 1 ? 0 : l.dir === -1 ? Math.PI : Math.PI / 2).setPosition(l.x, 0, 0); // along +x of the leaf
    for (const x of [0.035, l.length - 0.035]) push(leafSteel, [x - 0.035, x + 0.035], [0.06, gh], [-0.035, 0.035], m);
    for (const y of [0.16, 1.2, 1.48, 2.62]) push(leafSteel, [0, l.length], [y, y + 0.06], [-0.026, 0.026], m);
    for (let i = 1; i < n; i++) {
      const x = (l.length * i) / n;
      push(leafSteel, [x - 0.013, x + 0.013], [0.16, gh - 0.02], [-0.013, 0.013], m);
      leafSteel.push(new THREE.ConeGeometry(0.03, 0.14, 4).translate(x, gh + 0.05, 0).applyMatrix4(m));
      leafSteel.push(new THREE.TorusGeometry(0.075, 0.012, 4, 10).translate(x + l.length / n / 2, 1.37, 0).applyMatrix4(m));
    }
  }

  const add = (parts: THREE.BufferGeometry[], material: THREE.Material, cast = true) => {
    if (!parts.length) return;
    const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  // The bricks here are a darker, browner red than those of the campus
  const red = Object.assign(kit.terracotta.clone(), { onBeforeCompile: kit.terracotta.onBeforeCompile, customProgramCacheKey: kit.terracotta.customProgramCacheKey });
  red.color.setRGB(0.5, 0.62, 0.86);
  const grey = Object.assign(kit.steel.clone(), { onBeforeCompile: kit.steel.onBeforeCompile, customProgramCacheKey: kit.steel.customProgramCacheKey });
  grey.color.setHex(0x4c5154);
  add(leafSteel, grey);
  add(bricks, red);
  add(granite, kit.granite);
  add(plaster, kit.plasterCream);
  add(steel, kit.steel);
  add(darkMetal, kit.darkMetal);
  add(glass, kit.glass, false);
  add(finials, kit.gold);
  add(lights, kit.warmLight, false);
  add(downlights, lightsUp(new THREE.MeshStandardMaterial({ color: 0xfff8e2, emissive: 0x35ff6a, roughness: 0.2 }), 0, 1.3, 1.7), false);

  // Raised letters: dark layers behind the coloured one. `back`: on the side of the campus
  type Paint = (g: CanvasRenderingContext2D) => void;
  const place = (w: number, h: number, x: number, y: number, z: number, back: boolean, material: THREE.Material) =>
    group.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(back ? Math.PI : 0).translate(x, y, z), material));
  const letters = (w: number, h: number, x: number, y: number, z: number, back: boolean, color: string, side: string, paint: Paint) => {
    const texture = (c: string) => canvasTexture(1536, Math.round((1536 * h) / w), (g) => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c; paint(g); });
    const out = back ? -1 : 1, edge = new THREE.MeshStandardMaterial({ map: texture(side), alphaTest: 0.5, roughness: 0.6 });
    for (let i = 1; i <= 4; i++) place(w, h, x, y, z + out * 0.018 * i, back, edge);
    const face = texture(color), neon = back ? face : texture('#ff1030'); // glows a little by day, to be read in the shade as well, and like neon at night
    place(w, h, x, y, z + out * 0.09, back, lightsUp(new THREE.MeshStandardMaterial({ map: face, emissive: 0xffffff, emissiveMap: neon, transparent: true, alphaTest: 0.08, roughness: 0.4, metalness: 0.1 }), 0.3, back ? 0.5 : 0.9, back ? 0.8 : 1.15));
  };
  const bangla = 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', RED = '#f3231c', WHITE = '#fbfaf6';
  const title: Paint = (g) => fitText(g, bangla, g.canvas.height * 0.52, 170, 1500, BANGLA);
  const english: Paint = (g) => { const h = g.canvas.height; fitText(g, 'Patuakhali Science and', h * 0.28, h * 0.42, 1500, 'Arial, sans-serif'); fitText(g, 'Technology University', h * 0.74, h * 0.42, 1500, 'Arial, sans-serif'); };
  const high = (beam.y0 + beam.y1) / 2, wide = (block.x0 + block.x1) / 2;
  letters(9.4, 1.0, 0.4, high, beam.z1, false, RED, '#4a0c0a', title);
  letters(7.6, 0.84, 0.3, high, beam.z0, true, WHITE, '#6b655e', title);
  letters(3.5, 0.82, wide, 5.4, block.z1, false, RED, '#4a0c0a', english);
  letters(3.2, 0.74, wide, 5.35, block.z0, true, WHITE, '#6b655e', english);
  letters(0.92, 0.94, 0, 2.6, post.z1, false, RED, '#4a0c0a', (g) => { const h = g.canvas.height; fitText(g, 'মেইন', h * 0.28, 560, 1300, BANGLA); fitText(g, 'গেইট', h * 0.74, 560, 1300, BANGLA); });
  place(1.6, 1.72, wide, 3.46, block.z1 + 0.05, false, lightsUp(new THREE.MeshStandardMaterial({ map: pstuLogoTexture(), emissive: 0xffffff, emissiveMap: pstuLogoTexture(), transparent: true, alphaTest: 0.08, roughness: 0.35, metalness: 0.12 }), 0, 0.3, 0.62));
  // A dark bronze plaque on the back
  group.add(new THREE.Mesh(box([wide - 0.55, wide + 0.55], [2.8, 4.05], [block.z0 - 0.05, block.z0]), new THREE.MeshStandardMaterial({ color: 0x24312d, roughness: 0.45, metalness: 0.5 })));
  place(0.92, 1, wide, 3.42, block.z0 - 0.06, true, new THREE.MeshStandardMaterial({ map: pstuLogoTexture(), color: 0x6f8f80, transparent: true, alphaTest: 0.08, roughness: 0.45, metalness: 0.4 }));
  return group;
}
