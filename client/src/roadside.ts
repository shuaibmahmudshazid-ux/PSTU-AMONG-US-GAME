import * as THREE from 'three';
import type { Pt } from '../../shared/map.ts';
import {
  BOLLARDS, BUST, FENCES, FLOWER_RING, FOUNTAIN, MAILBOX, PLANTERS, PLAQUE, POLES, STATUE,
} from '../../shared/roadside.ts';
import { canvasTexture } from './textures.ts';

const BRICK = 0x9c4a35, STEEL = 0xaeb4b5, CONCRETE = 0xa7a39a, WHITE = 0xece9e0;

/** Walls, power line, fountain, statue and flower beds along the main road. */
export function createRoadside(): THREE.Group {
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
  const ball = (x: number, y: number, z: number, r: number, hex: number) => paint(new THREE.IcosahedronGeometry(r, 0).translate(x, y, z), hex);

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const PETALS = [0xd8352c, 0xe8b820, 0xd84a92, 0xf08a24, 0xf4f0e0];
  const flowers = (x0: number, x1: number, z0: number, z1: number, n: number, petals = PETALS) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), h = 0.2 + rnd() * 0.3;
      ball(x, h * 0.5, z, 0.2, 0x4c8a3a);
      ball(x, h + 0.1, z, 0.1, petals[Math.floor(rnd() * petals.length)]);
    }
  };
  const pot = ([x, z]: Pt, plant = 0x4c8a3a) => {
    drum([x, z], 0.16, 0.26, 0, 0.36, 0x9c2f24, 8);
    ball(x, 0.6, z, 0.3, plant);
  };

  // Boundary walls
  for (const { line, height, style } of FENCES) {
    const [face, pier, cap] = style === 'grey' ? [0xdedcd4, 0xe7e5de, 0x8c8b86] : [BRICK, WHITE, WHITE];
    line.slice(1).forEach((b, i) => {
      const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), angle = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      const at = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      box(at(0.5), len, 0, height, 0.16, face, angle);
      box(at(0.5), len, height, height + 0.1, 0.3, cap, angle);
      const n = Math.max(1, Math.round(len / 3));
      for (let k = 0; k <= n; k++) box(at(k / n), 0.28, 0, height + 0.02, 0.28, pier, angle);
    });
  }
  // Open steel gate to the teachers' lane, and flowers at the foot of the wall
  for (let k = 0; k < 9; k++) box([-203.2 + k * 0.17, 138], 0.03, 0.1, 1.6, 0.03, STEEL);
  for (const y of [0.15, 0.9, 1.55]) box([-202.5, 138], 1.5, y, y + 0.05, 0.05, STEEL);
  flowers(-204, -203, 95, 125, 34, [0xc9286e, 0xd84a92, 0xc9286e]);

  // Pavement on the lake side, with green and white posts
  for (const [a, b] of [[[-223.8, 188], [-219, 140]], [[-215.5, 127], [-214.6, 120]]] as [Pt, Pt][]) {
    box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 1.1, 0, 0.07, Math.hypot(b[0] - a[0], b[1] - a[1]), 0xc9c4b6, Math.atan2(b[0] - a[0], b[1] - a[1]));
  }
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

  { // Administration forecourt: fountain, bust, plaque, letter box, flag pole
    const { at, radius } = FOUNTAIN;
    drum(at, radius, radius, 0, 0.45, 0x8aa83c, 28);
    drum(at, radius - 0.25, radius - 0.25, 0.4, 0.47, 0x2f7fb0, 28);
    box([at[0] - 0.6, at[1]], 0.3, 0.4, 2.3, 1.5, 0x26282b);
    drum(at, 0.12, 0.05, 0.4, 1.5, 0xdfeaf0, 8);
    box(BUST, 1.1, 0, 0.5, 1.1, BRICK); box(BUST, 0.6, 0.5, 1.5, 0.6, WHITE);
    drum([BUST[0], BUST[1]], 0.28, 0.12, 1.5, 1.85, 0xf6f5f0, 10); ball(BUST[0], 2.05, BUST[1], 0.2, 0xf6f5f0);
    box(PLAQUE, 0.6, 0, 1.15, 1.1, BRICK); box(PLAQUE, 0.7, 1.15, 1.25, 1.2, 0xc2553c);
    box([PLAQUE[0] + 0.32, PLAQUE[1]], 0.04, 0.35, 0.95, 0.8, 0xe6e4dc);
    drum(MAILBOX, 0.2, 0.2, 0, 1.15, 0xd3221e, 12); drum(MAILBOX, 0.23, 0.12, 1.15, 1.3, 0xd3221e, 12);
    drum([-221.5, 106.5], 0.05, 0.04, 0, 7.5, STEEL, 6);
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

  // Hedges around the mosque lawn
  const hedge = (a: Pt, b: Pt) => box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 0.7, 0, 0.55, Math.hypot(b[0] - a[0], b[1] - a[1]), 0x8fa83a, Math.atan2(b[0] - a[0], b[1] - a[1]));
  hedge([-204.7, 21], [-203.2, 3.8]); hedge([-205.2, 3.6], [-203.4, 3.6]); hedge([-225, 21], [-204.7, 21]);

  // Garden between the two faculties, the health centre's round bed, planters
  flowers(-189.8, -186.2, -28.5, -22.5, 60); flowers(-186, -150, -28.8, -28, 40); flowers(-186, -150, -22.6, -21.8, 40);
  drum(FLOWER_RING.at, 1.5, 1.2, 0, 0.3, 0x7a5c40, 16);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.28, [x, z] = FLOWER_RING.at;
    ball(x + Math.cos(a) * 1.2, 0.4, z + Math.sin(a) * 1.2, 0.17, i % 2 ? 0x4c8a3a : 0xf08a24);
  }
  pot(FLOWER_RING.at);
  for (const [x, z] of PLANTERS) {
    drum([x, z], 1.5, 1.5, 0, 0.5, 0x7d2f25, 8); drum([x, z], 1.25, 1.25, 0.45, 0.52, 0x5a4634, 8);
    drum([x, z], 0.14, 0.1, 0.5, 1.7, 0x6e5138, 6);
    paint(new THREE.IcosahedronGeometry(1.7, 1).scale(1, 0.75, 1).translate(x, 2.6, z), 0x3f7a2c);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  group.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
  return group;
}
