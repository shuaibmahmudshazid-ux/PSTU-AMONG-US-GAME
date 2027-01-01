import * as THREE from 'three';
import type { Pt } from '../../shared/map.ts';
import {
  BOLLARDS, BUST, FENCES, FLOWER_RING, FOUNTAIN, MAILBOX, PLANTERS, PLAQUE, POLES, STATUE,
} from '../../shared/roadside.ts';
import { canvasTexture } from './textures.ts';
import { campusEnvMap, getGatePbrKit, polished } from './pbr.ts';
import { BushBatch } from './trees.ts';
import { besideRoads, type RoadShape } from '../../shared/roads.ts';

const BRICK = 0x9c4a35, STEEL = 0xaeb4b5, CONCRETE = 0xa7a39a, WHITE = 0xece9e0;
const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

/** Draws subtle brick-course lines & outdoor grime over a painted graffiti panel so it reads as painted brick. */
function overlayBrickCourses(g: CanvasRenderingContext2D, w: number, h: number) {
  g.strokeStyle = 'rgba(28, 22, 18, 0.24)';
  g.lineWidth = 2;
  for (let row = 0; row < 10; row++) {
    const y = (row * h) / 10;
    g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    const off = (row % 2) * 32;
    for (let x = off; x < w; x += 64) {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h / 10); g.stroke();
    }
  }
  // Subtle damp/mud weathering at the foot of the wall
  const mud = g.createLinearGradient(0, h * 0.72, 0, h);
  mud.addColorStop(0, 'rgba(56, 48, 36, 0)');
  mud.addColorStop(1, 'rgba(42, 38, 28, 0.55)');
  g.fillStyle = mud; g.fillRect(0, h * 0.72, w, h * 0.28);
}

/** Paints each of the 7 real PSTU campus wall graffiti panels (512 x 256). */
function graffitiPanelTexture(index: number): THREE.CanvasTexture {
  const W = 512, H = 256;
  return canvasTexture(W, H, (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';

    if (index === 0) {
      // 1. "বিকল্প কে? / আমি, তুমি, আমরা" on vibrant pink/magenta brick
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#f24b7c'); bg.addColorStop(0.65, '#d85a78'); bg.addColorStop(1, '#9e6c64');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.lineWidth = 9; g.strokeStyle = '#141416'; g.fillStyle = '#f8f8f6';
      g.font = `900 92px ${BANGLA}`;
      g.strokeText('বিকল্প কে?', 218, 108); g.fillText('বিকল্প কে?', 218, 108);
      // Clenched fist silhouette on right
      g.fillStyle = '#6c6e72'; g.strokeStyle = '#181a1c'; g.lineWidth = 4;
      g.beginPath(); g.roundRect(356, 134, 88, 46, 14); g.fill(); g.stroke();
      for (const fx of [376, 398, 420]) { g.beginPath(); g.moveTo(fx, 134); g.lineTo(fx, 180); g.stroke(); }
      g.fillStyle = '#24262a'; g.font = `700 32px ${BANGLA}`;
      g.fillText('আমি, তুমি, আমরা', 225, 198);
    } else if (index === 1) {
      // 2. "পানি লাগবে পানি! / মুগ্ধ" with winged blue water bottle
      g.fillStyle = '#e8e4da'; g.fillRect(0, 0, W, H);
      // Row of small blue water bottles along bottom
      for (let x = 22; x < W - 16; x += 30) {
        g.fillStyle = '#4e8cb8'; g.fillRect(x, 194, 20, 42);
        g.fillStyle = '#2a3640'; g.fillRect(x + 6, 186, 8, 8);
      }
      // Colorful angel wings
      for (const s of [-1, 1]) {
        g.save(); g.translate(256, 136); g.scale(s, 1);
        g.strokeStyle = '#242628'; g.lineWidth = 3;
        g.fillStyle = '#e8e6e0';
        g.beginPath(); g.moveTo(46, -24); g.quadraticCurveTo(148, -86, 198, -76); g.quadraticCurveTo(182, 18, 92, 34); g.closePath(); g.fill(); g.stroke();
        const wingCols = ['#7ac434', '#d85678', '#8a5298', '#d88a42'];
        wingCols.forEach((col, k) => {
          g.fillStyle = col;
          g.beginPath(); g.ellipse(86, -26 + k * 18, 56 - k * 6, 14, -0.2 + k * 0.14, 0, Math.PI * 2); g.fill(); g.stroke();
        });
        g.restore();
      }
      // Central blue water bottle + white label "মুগ্ধ"
      g.fillStyle = '#3a92d0'; g.strokeStyle = '#1e242a'; g.lineWidth = 3;
      g.beginPath(); g.roundRect(210, 82, 92, 142, 16); g.fill(); g.stroke();
      g.fillStyle = '#50565c'; g.fillRect(244, 62, 24, 20);
      g.fillStyle = '#f6f4ee'; g.fillRect(212, 114, 88, 62);
      g.fillStyle = '#c42e38'; g.strokeStyle = '#181414'; g.lineWidth = 4; g.font = `900 44px ${BANGLA}`;
      g.strokeText('মুগ্ধ', 256, 148); g.fillText('মুগ্ধ', 256, 148);
      // Top red-black headline
      g.fillStyle = '#c4242a'; g.strokeStyle = '#181414'; g.lineWidth = 4; g.font = `900 44px ${BANGLA}`;
      g.strokeText('পানি লাগবে পানি!', 256, 36); g.fillText('পানি লাগবে পানি!', 256, 36);
    } else if (index === 2) {
      // 3. "স্বাধীনতার সূর্যোদয়" on vivid green brick + pink campus buildings + dark tree
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#18d854'); bg.addColorStop(0.7, '#34c472'); bg.addColorStop(1, '#6aa87c');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      // Pink buildings along bottom
      g.fillStyle = '#d47c7e';
      g.fillRect(10, 174, 108, 82); g.fillRect(184, 172, 92, 84); g.fillRect(276, 160, 76, 96); g.fillRect(352, 144, 148, 112);
      g.beginPath(); g.arc(232, 172, 24, Math.PI, 0); g.fill(); // mosque dome
      g.fillStyle = '#24262a';
      for (let x = 24; x < 480; x += 36) if (x < 105 || x > 188) { g.fillRect(x, 186, 16, 12); g.fillRect(x, 212, 16, 12); }
      // Dark silhouetted tree on right
      g.strokeStyle = '#142018'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(456, 148); g.quadraticCurveTo(432, 92, 392, 46); g.moveTo(458, 148); g.lineTo(476, 48); g.stroke();
      g.fillStyle = '#142018cc';
      for (const [tx, ty, tr] of [[396, 46, 34], [438, 42, 38], [472, 52, 30]] as const) {
        g.beginPath(); g.arc(tx, ty, tr, 0, Math.PI * 2); g.fill();
      }
      // Slanted crimson-red Bangla text
      g.save(); g.translate(185, 112); g.rotate(-0.24);
      g.fillStyle = '#b81e24'; g.strokeStyle = '#181414'; g.lineWidth = 6; g.font = `900 58px ${BANGLA}`;
      g.strokeText('স্বাধীনতার', 0, -24); g.fillText('স্বাধীনতার', 0, -24);
      g.strokeText('সূর্যোদয়', -32, 36); g.fillText('সূর্যোদয়', -32, 36);
      g.restore();
    } else if (index === 3) {
      // 4. Giant red/black "GenZ" on golden-yellow brick + "স্বাধীনতা এনেছি, সংস্কারও আনবো"
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#f4c828'); bg.addColorStop(0.65, '#e8c24c'); bg.addColorStop(1, '#9c926c');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.font = '900 162px "Arial Black", Impact, sans-serif';
      g.lineWidth = 14; g.strokeStyle = '#161618'; g.fillStyle = '#d82c42';
      g.strokeText('GenZ', 256, 116); g.fillText('GenZ', 256, 116);
      // White bubble dots inside the red letters
      g.fillStyle = '#ffffffcc';
      for (const [dx, dy] of [[96, 62], [116, 52], [202, 108], [228, 98], [288, 76], [336, 74], [362, 82]] as const) {
        g.beginPath(); g.arc(dx, dy, 4.5, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#1c2428'; g.font = `700 30px ${BANGLA}`;
      g.fillText('স্বাধীনতা এনেছি , সংস্কারও আনবো', 256, 212);
    } else if (index === 4) {
      // 5. "৩৬শে জুলাই" over green handprint flag & red handprint circle
      g.fillStyle = '#ecebe6'; g.fillRect(0, 0, W, H);
      // Green handprint-like dabs across upper/side background
      g.fillStyle = '#0e9c54cc';
      for (let i = 0; i < 95; i++) {
        const hx = (i * 53) % W, hy = (i * 29) % 190;
        if (Math.hypot(hx - 246, hy - 118) > 68) {
          g.beginPath(); g.arc(hx, hy, 10 + (i % 5) * 3, 0, Math.PI * 2); g.fill();
        }
      }
      // Red central sun circle with handprint texture
      g.fillStyle = '#d82834aa'; g.strokeStyle = '#242224'; g.lineWidth = 3;
      g.beginPath(); g.arc(246, 118, 76, 0, Math.PI * 2); g.fill(); g.stroke();
      // Bold yellow outlined "৩৬শে জুলাই"
      g.lineWidth = 8; g.strokeStyle = '#181818'; g.fillStyle = '#f2d020';
      g.font = `900 108px ${BANGLA}`;
      g.strokeText('৩৬', 194, 126); g.fillText('৩৬', 194, 126);
      g.font = `900 58px ${BANGLA}`;
      g.strokeText('জুলাই', 362, 152); g.fillText('জুলাই', 362, 152);
    } else if (index === 5) {
      // 6. "কারার ঐ লৌহ কপাট" + red fist holding yellow pencil breaking chains
      g.fillStyle = '#eae8e2'; g.fillRect(0, 0, W, H);
      g.save(); g.translate(148, 86); g.rotate(-0.32);
      g.lineWidth = 6; g.strokeStyle = '#141618'; g.fillStyle = '#18a84c'; g.font = `900 52px ${BANGLA}`;
      g.strokeText('কারার', -24, -22); g.fillText('কারার', -24, -22);
      g.strokeText('ঐ লৌহ কপাট', 12, 34); g.fillText('ঐ লৌহ কপাট', 12, 34);
      g.restore();
      g.fillStyle = '#222628'; g.font = `700 26px ${BANGLA}`;
      g.fillText('ভেঙে ফেল কর রে লোপাট', 162, 198);
      // Right: flag wrist + red fist gripping yellow pencil + broken chain links
      g.fillStyle = '#209c4c'; g.fillRect(370, 92, 134, 34);
      g.fillStyle = '#d82c32'; g.beginPath(); g.moveTo(370, 56); g.lineTo(440, 82); g.lineTo(370, 108); g.closePath(); g.fill();
      g.save(); g.translate(342, 92); g.rotate(-0.35);
      g.fillStyle = '#e8b434'; g.strokeStyle = '#181818'; g.lineWidth = 4;
      g.fillRect(-14, -70, 28, 138); g.strokeRect(-14, -70, 28, 138); // yellow pencil
      g.restore();
      g.fillStyle = '#c82834'; g.strokeStyle = '#181818'; g.lineWidth = 4;
      g.beginPath(); g.roundRect(298, 44, 96, 76, 16); g.fill(); g.stroke(); // red fist
      // Broken chain links below
      g.strokeStyle = '#3a3e44'; g.lineWidth = 6;
      for (const cx of [388, 424, 462]) { g.beginPath(); g.ellipse(cx, 164, 18, 9, -0.2, 0, Math.PI * 2); g.stroke(); }
    } else {
      // 7. Bangladesh map silhouette (exposed brick) + rising red sun + palm trees on emerald green brick
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#14dc5c'); bg.addColorStop(0.65, '#2cc888'); bg.addColorStop(1, '#58b490');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      // Rising red sun behind map
      const sunG = g.createRadialGradient(294, 94, 8, 294, 94, 56);
      sunG.addColorStop(0, '#ff4848'); sunG.addColorStop(1, '#d82838');
      g.fillStyle = sunG; g.beginPath(); g.arc(294, 94, 52, 0, Math.PI * 2); g.fill();
      // Exposed terracotta-brick Bangladesh map silhouette
      g.fillStyle = '#9c4e36'; g.strokeStyle = '#241812'; g.lineWidth = 4;
      g.beginPath();
      g.moveTo(118, 30); g.lineTo(148, 56); g.lineTo(188, 54); g.lineTo(192, 92);
      g.lineTo(318, 96); g.lineTo(298, 132); g.lineTo(312, 164); g.lineTo(304, 214);
      g.lineTo(264, 218); g.lineTo(246, 184); g.lineTo(152, 212); g.lineTo(126, 152);
      g.lineTo(94, 118); g.lineTo(128, 86); g.closePath(); g.fill(); g.stroke();
      // Blue river delta accent at bottom of map
      g.fillStyle = '#84b8dc'; g.fillRect(184, 182, 74, 34);
      // Pink buildings at left & right bottom + dark palm tree silhouettes
      g.fillStyle = '#d48284'; g.fillRect(10, 174, 86, 82); g.fillRect(366, 174, 128, 82);
      g.strokeStyle = '#18241c'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(436, 174); g.quadraticCurveTo(408, 124, 392, 68); g.stroke();
      g.fillStyle = '#18241c';
      for (let a = 0; a < 6; a++) {
        g.beginPath(); g.ellipse(392 + Math.cos(a * 1.05) * 20, 68 + Math.sin(a * 1.05) * 14, 18, 5, a * 1.05, 0, Math.PI * 2); g.fill();
      }
    }

    overlayBrickCourses(g, W, H);
  });
}

/** Walls, power line, fountain, statue and flower beds along the main road. */
export function createRoadside(roads: Map<string, RoadShape>): THREE.Group {
  const group = new THREE.Group();
  const pos: number[] = [], color: number[] = [], m = new THREE.Matrix4();
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, c = new THREE.Color(hex);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); color.push(c.r, c.g, c.b); }
  };
  const box = (at: Pt, w: number, y0: number, y1: number, d: number, hex: number, angle = 0) =>
    paint(new THREE.BoxGeometry(w, y1 - y0, d).applyMatrix4(m.makeRotationY(angle).setPosition(at[0], (y0 + y1) / 2, at[1])), hex);
  const drum = (at: Pt, r0: number, r1: number, y0: number, y1: number, hex: number, sides = 16) =>
    paint(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides).translate(at[0], (y0 + y1) / 2, at[1]), hex);

  const bushes = new BushBatch(), beside = besideRoads(roads);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const PETALS = [0xd8352c, 0xe8b820, 0xd84a92, 0xf08a24, 0xf4f0e0];
  const flowers = (x0: number, x1: number, z0: number, z1: number, n: number, petals = PETALS) => {
    for (let i = 0; i < n; i++) {
      const at = beside([x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0)], 0.3), h = 0.24 + rnd() * 0.28, petal = petals[Math.floor(rnd() * petals.length)];
      if (!at) continue;
      bushes.bush(at[0], h * 0.65, at[1], 0.28, 0x3b7a2c, 3);
      bushes.bush(at[0], h + 0.14, at[1], 0.14, petal, 2);
    }
  };
  const pot = ([x, z]: Pt, plant = 0x3d7c30) => {
    drum([x, z], 0.16, 0.26, 0, 0.36, 0x9c2f24, 10);
    bushes.bush(x, 0.66, z, 0.38, plant, 5);
  };

  // Boundary walls
  for (const { line, height, style } of FENCES) {
    const [face, pier, cap] =
      style === 'red-white' ? [0xf2f0e8, 0xc93444, 0xc93444]
        : style === 'grey' ? [0xdedcd4, 0xe7e5de, 0x8c8b86]
          : [BRICK, WHITE, WHITE];
    line.slice(1).forEach((b, i) => {
      const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), angle = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      const at = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      box(at(0.5), len, 0, height, 0.16, face, angle);
      if (style === 'red-white') {
        // Exact crimson-red top band & coping framing recessed off-white panels (Main Gate -> before Admin Building)
        box(at(0.5), len, height - 0.16, height + 0.08, 0.28, cap, angle);
        box(at(0.5), len, 0, 0.12, 0.22, 0xd8d5cc, angle);
      } else {
        box(at(0.5), len, height, height + 0.1, 0.3, cap, angle);
      }
      const isGraffitiWall = style === 'brick' && len > 15;
      const n = isGraffitiWall ? 7 : Math.max(1, Math.round(len / (style === 'red-white' ? 3.2 : 3)));
      for (let k = 0; k <= n; k++) box(at(k / n), 0.28, 0, height + 0.04, 0.28, pier, angle);
      if (isGraffitiWall) {
        // Mount all 7 real campus graffiti panels onto the 7 bays (facing west toward University Road!)
        const bayW = len / n - 0.30;
        const bayH = height - 0.08;
        const envMap = campusEnvMap();
        // Outward west normal for segment going south (a -> b): (-dz/len, dx/len) -> rotated by angle + Math.PI
        const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
        const nx = -dz, nz = dx; // west-facing normal
        for (let k = 0; k < 7; k++) {
          const [mx, mz] = at((k + 0.5) / n);
          const tex = graffitiPanelTexture(k);
          const mat = new THREE.MeshStandardMaterial({
            map: tex, bumpMap: tex, bumpScale: 0.04, roughness: 0.86, metalness: 0.02, envMap, envMapIntensity: 0.25,
          });
          const panel = new THREE.Mesh(new THREE.PlaneGeometry(bayW, bayH), mat);
          panel.position.set(mx + nx * 0.095, bayH / 2 + 0.04, mz + nz * 0.095);
          panel.rotation.y = Math.atan2(nx, nz);
          panel.receiveShadow = true;
          group.add(panel);
        }
      }
    });
  }
  // Open steel gate to the teachers' lane, and flowers at the foot of the wall
  for (let k = 0; k < 9; k++) box([-202 + k * 0.17, 138], 0.03, 0.1, 1.6, 0.03, STEEL);
  for (const y of [0.15, 0.9, 1.55]) box([-201.3, 138], 1.5, y, y + 0.05, 0.05, STEEL);
  flowers(-204, -203, 95, 125, 34, [0xc9286e, 0xd84a92, 0xc9286e]);

  // Green and white posts on the lake side
  for (const p of BOLLARDS) { drum(p, 0.11, 0.11, 0, 0.8, 0x1f6b45, 8); drum(p, 0.115, 0.115, 0.5, 0.65, 0xf4f4ee, 8); }

  // Power line
  const wire: number[] = [];
  const pole = ([x, z]: Pt, hex: number) => {
    drum([x, z], 0.15, 0.1, 0, 8.6, hex, 7);
    drum([x, z], 0.16, 0.16, 0, 0.6, 0x24262a, 7);
    box([x, z], 2, 7.9, 8.02, 0.1, STEEL);
  };
  POLES.east.forEach((p, i) => {
    pole(p, i % 2 ? CONCRETE : STEEL);
    const q = POLES.east[i + 1];
    if (!q) return;
    for (const [dx, y] of [[-0.9, 8.05], [0, 8.4], [0.9, 8.05], [0, 7]]) {
      const at = (t: number) => [p[0] + dx + (q[0] - p[0]) * t, y - 2.4 * t * (1 - t), p[1] + (q[1] - p[1]) * t];
      for (let k = 0; k < 6; k++) wire.push(...at(k / 6), ...at((k + 1) / 6));
    }
  });
  for (const p of POLES.west) pole(p, STEEL);
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  group.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x2c2f33 })));

  { // Administration forecourt: PBR fountain, marble bust, plaque, letter box, stainless flagpole
    const kit = getGatePbrKit();
    const { at, radius } = FOUNTAIN;
    const fg = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.06, 0.48, 36).translate(at[0], 0.24, at[1]), kit.terracotta);
    const coping = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.08, 0.11, 10, 36).rotateX(Math.PI / 2).translate(at[0], 0.48, at[1]), kit.plasterWhite);
    const poolWater = new THREE.Mesh(
      new THREE.CylinderGeometry(radius - 0.18, radius - 0.18, 0.08, 32).translate(at[0], 0.42, at[1]),
      new THREE.MeshStandardMaterial({ color: 0x1a72a8, roughness: 0.08, metalness: 0.2, envMap: kit.glass.envMap, envMapIntensity: 1.4 }),
    );
    const stele = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.95, 1.55).translate(at[0] - 0.6, 1.38, at[1]), kit.granite);
    const steleTrim = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 1.60).translate(at[0] - 0.6, 2.38, at[1]), kit.goldTrim);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 1.1, 12).translate(at[0], 0.95, at[1]), kit.steel);
    const jet = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.85, 14, 1, true).translate(at[0], 1.55, at[1]),
      new THREE.MeshStandardMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.62, roughness: 0.1, side: THREE.DoubleSide }),
    );
    // Gleaming marble bust on PBR brick + white marble pedestal
    const bustBase = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.52, 1.15).translate(BUST[0], 0.26, BUST[1]), kit.terracotta);
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.22, metalness: 0.06, envMap: kit.glass.envMap, envMapIntensity: 0.85 });
    const bustCol = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.0, 0.62).translate(BUST[0], 1.02, BUST[1]), marbleMat);
    const bustTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 0.36, 16).translate(BUST[0], 1.70, BUST[1]), marbleMat);
    const bustHead = new THREE.Mesh(new THREE.SphereGeometry(0.20, 16, 14).translate(BUST[0], 2.04, BUST[1]), marbleMat);
    // Brushed stainless-steel flagpole + golden finial ball (flag is animated in admin-building.ts)
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.055, 7.6, 12).translate(-221.5, 3.8, 106.5), kit.steel);
    const flagFinial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10).translate(-221.5, 7.64, 106.5), kit.goldTrim);
    const polePlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.26, 16).translate(-221.5, 0.13, 106.5), kit.granite);
    fg.add(rim, coping, poolWater, stele, steleTrim, nozzle, jet, bustBase, bustCol, bustTorso, bustHead, flagPole, flagFinial, polePlinth);
    group.add(fg);

    box(PLAQUE, 0.6, 0, 1.15, 1.1, BRICK); box(PLAQUE, 0.7, 1.15, 1.25, 1.2, 0xc2553c);
    box([PLAQUE[0] + 0.32, PLAQUE[1]], 0.04, 0.35, 0.95, 0.8, 0xe6e4dc);
    drum(MAILBOX, 0.2, 0.2, 0, 1.15, 0xd3221e, 12); drum(MAILBOX, 0.23, 0.12, 1.15, 1.3, 0xd3221e, 12);
    for (const p of [[-213.8, 103], [-213.8, 107], [-213.8, 111], [-213.8, 115], [-216.5, 98.6], [-219, 101], [-222, 103], [-225, 106]] as Pt[]) pot(p);
  }
  { // "মুক্ত বাংলা" (Mukto Bangla) Freedom Fighter monument: mirror-polished stainless steel with slung rifle, headband, triangular pennant & black granite plinth
    const [x, z] = STATUE;
    const monument = new THREE.Group();
    monument.position.set(x, 0, z);
    monument.rotation.y = Math.PI * 0.46; // iconic side-profile visible from University Road

    // Lightweight equirectangular sky/horizon/tree reflection map so the stainless steel gleams like real chrome
    const envMap = canvasTexture(256, 128, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0.0, '#6ba6dc');
      grad.addColorStop(0.38, '#d4e4f2');
      grad.addColorStop(0.50, '#f5d7a8'); // warm golden horizon reflection
      grad.addColorStop(0.58, '#283628'); // dark campus trees
      grad.addColorStop(1.0, '#161b18');
      g.fillStyle = grad; g.fillRect(0, 0, 256, 128);
      g.fillStyle = '#fff5dc'; g.beginPath(); g.arc(185, 50, 14, 0, Math.PI * 2); g.fill();
    });
    envMap.mapping = THREE.EquirectangularReflectionMapping;
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, metalness: 0.92, roughness: 0.14, envMap, envMapIntensity: 1.35 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x8b9298, metalness: 0.88, roughness: 0.22, envMap, envMapIntensity: 1.1 });
    polished.push({ material: chromeMat, day: 0.14, shine: 1.35 }, { material: darkSteelMat, day: 0.22, shine: 1.1 });

    // 1. Two-tier stepped terracotta red-brick platform
    const brickMat = new THREE.MeshLambertMaterial({ color: 0x9c4a35 });
    monument.add(
      new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.24, 2.5).translate(0, 0.12, 0), brickMat),
      new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.24, 2.0).translate(0, 0.36, 0), brickMat),
    );

    // 2. Polished black granite trapezoidal plinth with diagonal back slope + subtle tile grid
    const plinthShape = new THREE.Shape();
    plinthShape.moveTo(-1.52, 0);
    plinthShape.lineTo(1.16, 0);
    plinthShape.lineTo(1.06, 1.22);
    plinthShape.lineTo(-0.56, 1.22);
    plinthShape.closePath();
    const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, { depth: 1.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
    plinthGeo.translate(0, 0.48, -0.53);
    const graniteMat = new THREE.MeshStandardMaterial({ color: 0x15171b, metalness: 0.35, roughness: 0.22, envMap, envMapIntensity: 0.55 });
    monument.add(new THREE.Mesh(plinthGeo, graniteMat));

    // White marble plaques reading "মুক্ত বাংলা" on BOTH vertical sides AND on the sloped back face
    const plaqueTex = canvasTexture(256, 128, (g) => {
      g.fillStyle = '#f2f0e8'; g.fillRect(0, 0, 256, 128);
      g.strokeStyle = '#303236'; g.lineWidth = 4; g.strokeRect(4, 4, 248, 120);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#181a1e';
      g.font = '700 44px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('মুক্ত বাংলা', 128, 52);
      g.fillStyle = '#4c5056'; g.font = '600 18px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('পবিপ্রবি · দুমকি', 128, 96);
    });
    const plaqueMat = new THREE.MeshLambertMaterial({ map: plaqueTex });
    for (const s of [-1, 1]) {
      const pq = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.34), plaqueMat);
      pq.position.set(0.24, 1.38, s * 0.56);
      if (s < 0) pq.rotation.y = Math.PI;
      monument.add(pq);
    }
    const slopePlaque = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.42), plaqueMat);
    slopePlaque.position.set(-1.14, 0.96, 0);
    slopePlaque.rotation.set(0, -Math.PI / 2, 0);
    slopePlaque.rotateX(-0.67);
    monument.add(slopePlaque);

    // 3. Sculpted mirror-steel Freedom Fighter body (thick beveled faceted volumes matching close-up photo)
    const fig = new THREE.Shape();
    fig.moveTo(-0.88, 0.0);                          // trailing left foot on sloped pedestal edge
    fig.lineTo(-0.62, 0.0);
    fig.quadraticCurveTo(-0.56, 0.24, -0.34, 0.62);  // trailing calf & shin
    fig.quadraticCurveTo(-0.14, 1.02, -0.02, 1.46);  // trailing thigh to crotch
    fig.quadraticCurveTo(0.18, 1.04, 0.26, 0.48);    // leading inner leg
    fig.quadraticCurveTo(0.32, 0.14, 0.52, 0.0);     // leading foot front
    fig.lineTo(0.20, 0.0);
    fig.quadraticCurveTo(0.16, 0.46, 0.14, 1.12);    // leading outer shin/thigh
    fig.quadraticCurveTo(0.24, 1.56, 0.22, 1.98);    // rounded sculpted front hip
    fig.quadraticCurveTo(0.12, 2.34, 0.08, 2.74);    // slender waist up to chest
    // Bent-then-outstretched forward arm (sweeping down-forward to elbow, then forward-upward to hand)
    fig.quadraticCurveTo(0.36, 2.66, 0.58, 2.58);    // underside of upper arm to elbow
    fig.quadraticCurveTo(0.92, 2.58, 1.24, 2.76);    // underside of forearm to wrist
    fig.quadraticCurveTo(1.36, 2.86, 1.38, 3.00);    // cupped hand holding pole
    fig.quadraticCurveTo(1.26, 3.00, 1.18, 2.88);    // thumb / top of hand
    fig.quadraticCurveTo(0.88, 2.84, 0.56, 2.82);    // top of forearm back to elbow
    fig.quadraticCurveTo(0.34, 3.02, 0.04, 3.18);    // top of upper arm / muscular shoulder
    // Uplifted head gazing at flag
    fig.quadraticCurveTo(-0.04, 3.44, -0.08, 3.68);  // chin & face tilted up
    fig.quadraticCurveTo(-0.18, 3.84, -0.32, 3.74);  // crown of head
    fig.quadraticCurveTo(-0.42, 3.56, -0.34, 3.30);  // back of head / neck
    fig.quadraticCurveTo(-0.42, 2.90, -0.32, 2.36);  // arched back
    fig.quadraticCurveTo(-0.18, 1.94, -0.26, 1.48);  // rear hip
    fig.quadraticCurveTo(-0.48, 0.94, -0.74, 0.44);  // trailing outer leg
    fig.quadraticCurveTo(-0.92, 0.18, -0.88, 0.0);
    fig.closePath();

    const figGeo = new THREE.ExtrudeGeometry(fig, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.10, bevelSize: 0.07, bevelSegments: 3 });
    figGeo.translate(0, 1.70, -0.17);
    const figMesh = new THREE.Mesh(figGeo, chromeMat);
    figMesh.castShadow = figMesh.receiveShadow = true;
    monument.add(figMesh);

    // 4. Sculpted fluttering headband / gamcha tail (মাথার ফিতা) streaming back behind the head
    const band = new THREE.Shape();
    band.moveTo(0, 0); band.lineTo(-0.32, -0.44); band.lineTo(-0.40, -0.40); band.lineTo(-0.08, 0.04); band.closePath();
    const bandMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(band, { depth: 0.06, bevelEnabled: false }).translate(-0.34, 5.26, -0.03), darkSteelMat);
    monument.add(bandMesh);

    // 5. Slung rifle on the Freedom Fighter's back (barrel rising behind head, shoulder stock & trigger frame behind back)
    const rifleGroup = new THREE.Group();
    rifleGroup.position.set(-0.38, 4.35, -0.04);
    rifleGroup.rotation.z = 0.08;
    rifleGroup.add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 1.65, 8).translate(0.10, 0.48, 0), darkSteelMat), // rifle barrel
      new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.14).translate(-0.04, 0.16, 0), darkSteelMat),          // receiver & butt stock
      new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.10).translate(-0.14, -0.08, 0), darkSteelMat),         // angled rifle stock protrusion
      new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 0.06).translate(-0.14, -0.46, 0), darkSteelMat),         // sling strap down back
    );
    monument.add(rifleGroup);

    // 6. Tilted metallic flagpole gripped in raised hand + triangular pennant flag with Bangladesh emblem
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 1.48, 8), darkSteelMat);
    pole.position.set(1.40, 5.04, 0);
    pole.rotation.z = -0.34;
    monument.add(pole);

    const flagTex = canvasTexture(256, 160, (g) => {
      g.fillStyle = '#d4dae0'; g.fillRect(0, 0, 256, 160);
      g.strokeStyle = '#3a424a'; g.lineWidth = 6;
      g.beginPath(); g.arc(146, 80, 32, 0, Math.PI * 2); g.stroke();
      // Simplified Bangladesh silhouette inside the circle
      g.fillStyle = '#2c343c';
      g.beginPath(); g.moveTo(140, 56); g.lineTo(156, 62); g.lineTo(160, 82); g.lineTo(152, 102); g.lineTo(138, 94); g.lineTo(134, 74); g.closePath(); g.fill();
    });
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0);
    flagShape.lineTo(-0.88, 0.54);
    flagShape.lineTo(-0.12, 0.48);
    flagShape.closePath();
    const flagGeo = new THREE.ExtrudeGeometry(flagShape, { depth: 0.035, bevelEnabled: false });
    flagGeo.translate(1.56, 5.14, -0.0175);
    const flagMat = new THREE.MeshStandardMaterial({ map: flagTex, color: 0xe6ecf0, metalness: 0.55, roughness: 0.25, envMap });
    monument.add(new THREE.Mesh(flagGeo, flagMat));

    group.add(monument);
    flowers(x - 4.6, x + 4.6, z + 4.6, z + 5.2, 16);
  }

  // Lush leafy hedges around the mosque lawn
  const hedge = (a: Pt, b: Pt) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(len / 0.7));
    for (let k = 0; k <= n; k++) {
      const t = k / n, at = beside([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], 0.55);
      if (at) bushes.bush(at[0], 0.42, at[1], 0.48, k % 2 ? 0x4c8832 : 0x629a3a, 4);
    }
  };
  hedge([-204.7, 21], [-203.2, 3.8]); hedge([-205.2, 3.6], [-203.4, 3.6]); hedge([-225, 21], [-204.7, 21]);

  // Garden between the two faculties, the health centre's round bed, planters
  flowers(-189.8, -186.2, -28.5, -22.5, 60); flowers(-186, -150, -28.8, -28, 40); flowers(-186, -150, -22.6, -21.8, 40);
  drum(FLOWER_RING.at, 1.5, 1.2, 0, 0.3, 0x7a5c40, 16);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.28, [x, z] = FLOWER_RING.at;
    bushes.bush(x + Math.cos(a) * 1.18, 0.44, z + Math.sin(a) * 1.18, 0.24, i % 2 ? 0x3e7d2e : 0xf08a24, 3);
  }
  pot(FLOWER_RING.at);
  for (const [x, z] of PLANTERS) {
    drum([x, z], 1.5, 1.5, 0, 0.5, 0x7d2f25, 8); drum([x, z], 1.25, 1.25, 0.45, 0.52, 0x5a4634, 8);
    drum([x, z], 0.14, 0.1, 0.5, 1.85, 0x5c4330, 6);
    bushes.bush(x, 2.55, z, 1.45, 0x397629, 10);
  }
  const bushMesh = bushes.mesh();
  if (bushMesh) group.add(bushMesh);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  group.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
  return group;
}
