import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap } from '../../shared/map.ts';
import { GATE, gateToWorld, LEAVES, MAIN_GATE_WINGS, mainGatePose } from '../../shared/main-gate.ts';
import { getGatePbrKit } from './pbr.ts';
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

  /** PBR terracotta brick tower with polished black granite plinth & recessed reveal bands. */
  const tower = (p: { x0: number; x1: number; depth: number; height: number }, base: number, grooves: number[]) => {
    const d = p.depth / 2;
    push(granite, [p.x0 - 0.03, p.x1 + 0.03], [0, base], [-d - 0.03, d + 0.03]);
    brick([p.x0, p.x1], [base, p.height], [-d, d]);
    for (const y of grooves) push(granite, [p.x0 - 0.02, p.x1 + 0.02], [y, y + 0.065], [-d - 0.02, d + 0.02]);
    // Crisp top coping cap
    push(granite, [p.x0 - 0.035, p.x1 + 0.035], [p.height, p.height + 0.07], [-d - 0.035, d + 0.035]);
  };
  const { block, booth, pillar, pier, beam, wall } = GATE;
  tower(block, 0.6, [2.35, 3.95, 5.5, 7.2]);
  tower(booth, 0.65, [2.85]);
  tower(pillar, 0.65, [2.7, 4.5, 6.0, 7.8]);
  tower(pier, 0.55, [2.6]);

  // Roof beam, polished granite coping, recessed soffit lights & center brick column
  brick([beam.x0, beam.x1], [beam.y0, beam.y1], [beam.z0, beam.z1]);
  push(granite, [beam.x0 - 0.06, beam.x1 + 0.06], [beam.y1, beam.y1 + 0.1], [beam.z0 - 0.06, beam.z1 + 0.06]);
  push(granite, [beam.x0 - 0.03, beam.x1 + 0.03], [beam.y0 - 0.04, beam.y0 + 0.02], [beam.z0 - 0.03, beam.z1 + 0.03]);
  brick([-0.26, 0.26], [booth.height, beam.y0], [-0.26, 0.26]);
  for (const x of [-3.8, -2.4, 1.6, 3.2, 4.3]) {
    lights.push(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 12).translate(x, beam.y0 - 0.045, 0.78));
  }

  // Guard booth recessed reflective glass windows with stainless-steel frames & horizontal bars
  const z = booth.depth / 2;
  for (const side of [1, -1]) {
    const at = (a: number, b: number): Range => (side > 0 ? [z + a, z + b] : [-z - b, -z - a]);
    for (const x of [-0.62, 0.62]) {
      push(steel, [x - 0.48, x + 0.48], [1.40, 2.80], at(0, 0.06));
      push(glass, [x - 0.42, x + 0.42], [1.46, 2.74], at(0.03, 0.07));
      push(steel, [x - 0.025, x + 0.025], [1.46, 2.74], at(0.06, 0.09));
      for (let y = 1.62; y < 2.70; y += 0.18) push(steel, [x - 0.42, x + 0.42], [y, y + 0.024], at(0.07, 0.095));
    }
  }

  // Decorative wing walls: PBR terracotta brick piers & rails, textured cream plaster panels, polished granite plinth, metallic finials & 3D wrought-iron spikes
  const toLocal = ([wx, wz]: readonly [number, number]): [number, number] => {
    const dx = wx - pose.at[0], dz = wz - pose.at[1], c = Math.cos(pose.angle), s = Math.sin(pose.angle);
    return [dx * c - dz * s, dx * s + dz * c];
  };
  const m = new THREE.Matrix4();
  for (const w of MAIN_GATE_WINGS) {
    const start = toLocal(gateToWorld(pose, w.side === 'west' ? block.x0 : pier.x1, 0)), end = toLocal(w.end);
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
        finials.push(new THREE.SphereGeometry(0.14, 14, 10).translate(x, h + 0.20, 0).applyMatrix4(m));
      }
    }
  }

  // True 3D modeled stainless-steel gate leaves (vertical spear bars, frame posts & ornamental horizontal bands!)
  for (const l of LEAVES) {
    const len = l.length, gh = GATE.leafHeight;
    // Front & back vertical frame posts
    push(steel, [l.x - 0.035, l.x + 0.035], [0.06, gh], [-0.07, 0]);
    push(steel, [l.x - 0.035, l.x + 0.035], [0.06, gh], [-len, -len + 0.07]);
    // 4 horizontal ornamental cross-bands
    for (const y of [0.24, 1.05, 1.98, 2.72]) {
      push(steel, [l.x - 0.028, l.x + 0.028], [y, y + 0.11], [-len, 0]);
    }
    // Vertical spear pickets with pointed tips
    const count = Math.max(4, Math.round(len / 0.14));
    for (let i = 1; i < count; i++) {
      const pz = -(len * i) / count;
      push(steel, [l.x - 0.014, l.x + 0.014], [0.08, gh - 0.08], [pz - 0.014, pz + 0.014]);
      steel.push(new THREE.ConeGeometry(0.028, 0.12, 4).translate(l.x, gh - 0.02, pz));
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
  add(bricks, kit.terracotta);
  add(granite, kit.granite);
  add(plaster, kit.plasterCream);
  add(steel, kit.steel);
  add(darkMetal, kit.darkMetal);
  add(glass, kit.glass, false);
  add(finials, kit.gold);
  add(lights, kit.warmLight, false);

  // Crisp signage & PSTU emblem
  const signMat = (tex: THREE.Texture) => new THREE.MeshStandardMaterial({
    map: tex, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, roughness: 0.35, metalness: 0.12,
  });
  const sign = (w: number, h: number, x: number, y: number, depth: number, texture: THREE.Texture) =>
    group.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(x, y, depth + 0.035), signMat(texture)));

  sign(6.1, 0.74, 0, (beam.y0 + beam.y1) / 2 + 0.06, beam.z1 + 0.02, canvasTexture(1536, 184, (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#2a110a'; g.translate(6, 6);
    fitText(g, 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 96, 130, 1500, BANGLA);
    g.fillStyle = '#fffdf8'; g.translate(-6, -6);
    fitText(g, 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 96, 130, 1500, BANGLA);
  }));
  sign(2.7, 0.62, (block.x0 + block.x1) / 2, 4.85, block.depth / 2, canvasTexture(1024, 236, (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [o, color] of [[-5, '#1d0f09'], [0, '#f5d490']] as const) {
      g.fillStyle = color;
      g.setTransform(1, 0, 0, 1, -o, -o);
      fitText(g, 'Patuakhali Science and', 64, 92, 990, 'Arial, sans-serif');
      fitText(g, 'Technology University', 174, 92, 990, 'Arial, sans-serif');
    }
  }));
  sign(1.28, 1.38, 0, 3.62, z, pstuLogoTexture());
  sign(0.78, 0.5, 0, 1.02, z, canvasTexture(256, 164, (g) => {
    g.fillStyle = '#f7f7f4'; g.fillRect(0, 0, 256, 164);
    g.strokeStyle = '#1b1d20'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 154);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#163882';
    fitText(g, 'বিশ্ববিদ্যালয় গেট', 82, 44, 220, BANGLA);
  }));
  return group;
}
