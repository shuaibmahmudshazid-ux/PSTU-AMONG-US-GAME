import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap } from '../../shared/map.ts';
import { FIRST_GATE, FIRST_LEAVES, portalGatePoses, type FirstGatePose } from '../../shared/first-gate.ts';
import { canvasTexture, pstuLogoTexture } from './textures.ts';
import { campusEnvMap, getGatePbrKit } from './pbr.ts';

const BLUE = 0x1e5cb3, WHITE = 0xeeece4, PLASTER = 0xd8d7d0, BLACK = 0x1c1e21, ROOF_GREY = 0xdadbd6;
const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

function fitText(g: CanvasRenderingContext2D, text: string, y: number, size: number, maxWidth: number, family: string) {
  const font = (s: number) => { g.font = `700 ${s}px ${family}`; };
  font(size);
  font(Math.min(size, (size * maxWidth) / g.measureText(text).width));
  g.fillText(text, g.canvas.width / 2, y);
}

/** 2x2 framed dark steel vehicle gate leaf filled with diagonal flat-bar slats. */
const slatLeafTexture = () => canvasTexture(256, 256, (g) => {
  g.strokeStyle = '#3f3d39'; g.fillStyle = '#474540';
  // Outer frame + 2x2 cross bars
  g.fillRect(0, 0, 256, 12); g.fillRect(0, 244, 256, 12);
  g.fillRect(0, 0, 12, 256); g.fillRect(244, 0, 12, 256);
  g.fillRect(123, 0, 10, 256); g.fillRect(0, 123, 256, 10);
  // Diagonal metal louvers inside each quadrant
  const quad = (x0: number, y0: number, w: number, h: number, flip: boolean) => {
    g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
    g.lineWidth = 5; g.strokeStyle = '#4e4b46';
    for (let d = -h; d < w + h; d += 14) {
      g.beginPath();
      if (flip) { g.moveTo(x0 + d, y0); g.lineTo(x0 + d - h, y0 + h); }
      else { g.moveTo(x0 + d, y0); g.lineTo(x0 + d + h, y0 + h); }
      g.stroke();
    }
    g.restore();
  };
  quad(12, 12, 111, 111, false); quad(133, 12, 111, 111, true);
  quad(12, 133, 111, 111, true); quad(133, 133, 111, 111, false);
});

/** Pedestrian wicket door: vertical dark steel bars in a simple frame. */
const wicketTexture = () => canvasTexture(128, 256, (g) => {
  g.fillStyle = '#343638';
  g.fillRect(0, 0, 128, 10); g.fillRect(0, 246, 128, 10); g.fillRect(0, 122, 128, 8);
  g.fillRect(0, 0, 10, 256); g.fillRect(118, 0, 10, 256);
  for (let x = 22; x < 116; x += 14) g.fillRect(x, 10, 5, 236);
});

/** Overhead double-sided signboard: silver-grey sheet metal + raised gold-bronze Bangla lettering (PSTU logo sits above). */
const boardTexture = () => canvasTexture(1536, 360, (g) => {
  const grad = g.createLinearGradient(0, 0, 0, 360);
  grad.addColorStop(0, '#c6cfd6'); grad.addColorStop(0.5, '#b6c1ca'); grad.addColorStop(1, '#a3afb8');
  g.fillStyle = grad; g.fillRect(0, 0, 1536, 360);
  // Subtle weathering along top and bottom border
  g.fillStyle = '#73828f30'; g.fillRect(0, 0, 1536, 22); g.fillRect(0, 336, 1536, 24);
  // Raised metallic gold/bronze-brown Bangla lettering (single line, Bangla only)
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#332418'; g.save(); g.translate(4, 4);
  fitText(g, 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 256, 116, 1440, BANGLA);
  g.restore();
  g.fillStyle = '#a8844c';
  fitText(g, 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 256, 116, 1440, BANGLA);
});

/** Check Post roof fascia signboard: dark blue top line + red bottom line on light grey concrete. */
const fasciaTexture = (title: string) => canvasTexture(1024, 180, (g) => {
  g.fillStyle = '#dadbd6'; g.fillRect(0, 0, 1024, 180);
  g.fillStyle = '#00000010'; g.fillRect(0, 0, 1024, 12); g.fillRect(0, 168, 1024, 12);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#173f8f'; fitText(g, title, 60, 68, 920, BANGLA);
  g.fillStyle = '#c22424'; fitText(g, 'চেক পোস্ট, পবিপ্রবি', 130, 56, 940, BANGLA);
});

/** Builds one portal gate (First Gate / Second Gate) with steel arch, PSTU logo, pillars, wicket, wing walls and Check Post. */
function buildPortalGate(pose: FirstGatePose, boardMat: THREE.Material, logoMat: THREE.Material, slatMat: THREE.Material, wicketMat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.position.set(pose.at[0], 0, pose.at[1]);
  group.rotation.y = pose.angle;

  const bricks: THREE.BufferGeometry[] = [], solids: THREE.BufferGeometry[] = [], wires: number[] = [];
  type Range = [number, number];
  const m = pose.mirror ? -1 : 1;
  const mx = ([x0, x1]: Range): Range => (m < 0 ? [-x1, -x0] : [x0, x1]);
  const box = (xr: Range, y: Range, z: Range) => {
    const x = mx(xr);
    const g = new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]);
    return g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  };
  const brick = (xr: Range, y: Range, z: Range) => {
    const x = mx(xr), g = box(xr, y, z), uv = g.attributes.uv;
    const w = x[1] - x[0], h = y[1] - y[0], d = z[1] - z[0];
    [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([u, v], face) => {
      for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, (uv.getY(i) * v) / 0.6);
    });
    bricks.push(g);
  };
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const flat = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), n = flat.attributes.position.count;
    flat.deleteAttribute('uv');
    flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    solids.push(flat);
  };
  const solid = (x: Range, y: Range, z: Range, hex: number) => paint(box(x, y, z), hex);
  const cyl = (x: number, y0: number, y1: number, z: number, r: number, hex: number, sides = 12) =>
    paint(new THREE.CylinderGeometry(r, r, y1 - y0, sides).translate(m * x, (y0 + y1) / 2, z), hex);
  const rod = (a: [number, number, number], b: [number, number, number], r: number, hex: number) => {
    const ax = m * a[0], bx = m * b[0];
    const p = new THREE.Vector3(ax, a[1], a[2]), q = new THREE.Vector3(bx, b[1], b[2]), d = q.clone().sub(p);
    const g = new THREE.CylinderGeometry(r, r, d.length(), 8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    paint(g.translate((ax + bx) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), hex);
  };

  const { northPillar: np, southPillar: sp, wicketPier: wp, portal, northWall: nw, southWall: sw, guard } = FIRST_GATE;

  // 1. Two square white-plastered gate pillars + south wicket pier
  for (const p of [np, sp, wp]) {
    const d = p.depth / 2;
    solid([p.x0, p.x1], [0, p.height], [-d, d], WHITE);
    solid([p.x0 - 0.05, p.x1 + 0.05], [p.height, p.height + 0.08], [-d - 0.05, d + 0.05], WHITE);
  }

  // 2. Asymmetrical sloped/peaked white concrete pediment over the south pedestrian wicket opening (x = 2.85..4.05)
  solid([sp.x1, wp.x0], [2.02, 2.28], [-0.22, 0.22], WHITE);
  // Sloped cap stepping down from south pillar height (2.45) to wicket pier (2.05)
  const cap = new THREE.BufferGeometry();
  const sx = m * sp.x1, wx = m * wp.x0;
  const tris: [number, number, number][][] = [
    [[sx, 2.28, 0.24], [wx, 2.02, 0.24], [sx, 2.48, 0.24]],
    [[sx, 2.28, -0.24], [sx, 2.48, -0.24], [wx, 2.02, -0.24]],
    [[sx, 2.48, 0.24], [wx, 2.02, 0.24], [wx, 2.02, -0.24]],
    [[sx, 2.48, 0.24], [wx, 2.02, -0.24], [sx, 2.48, -0.24]],
  ];
  const v = tris.flatMap(([a, b, c]) => (m < 0 ? [...a, ...c, ...b] : [...a, ...b, ...c]));
  cap.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  cap.computeVertexNormals();
  paint(cap, WHITE);

  // 3. Tall cobalt-blue steel pipe overhead portal frame + framed double-sided signboard box
  for (const s of [-1, 1]) cyl(s * portal.x, 0, portal.top, portal.z, portal.radius, BLUE, 14);
  for (const y of [portal.lowBar, portal.highBar]) rod([-portal.x, y, portal.z], [portal.x, y, portal.z], 0.075, BLUE);
  // Blue steel signboard box frame
  solid([-portal.x + 0.06, portal.x - 0.06], [portal.lowBar + 0.04, portal.highBar - 0.04], [portal.z - 0.06, portal.z + 0.06], BLUE);
  const bw = (portal.x - 0.12) * 2, bh = portal.highBar - portal.lowBar - 0.14, by = (portal.lowBar + portal.highBar) / 2;
  // West (outside) & East (inside) signboard faces + real PSTU logo on both sides
  const frontBoard = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh).translate(0, by, portal.z + 0.07), boardMat);
  const backBoard = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh).rotateY(Math.PI).translate(0, by, portal.z - 0.07), boardMat);
  const lw = 0.42, lh = 0.45, ly = by + 0.23;
  const frontLogo = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh).translate(0, ly, portal.z + 0.082), logoMat);
  const backLogo = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh).rotateY(Math.PI).translate(0, ly, portal.z - 0.082), logoMat);
  group.add(frontBoard, backBoard, frontLogo, backLogo);

  // 4. Attached north & south boundary wing walls (red brick exterior + off-white interior, white piers, coping, angled barbed wire)
  for (const w of [nw, sw]) {
    const len = w.x1 - w.x0, h = w.low, d = w.depth / 2;
    // Exterior west half: red brick; interior east half: light grey-white plaster
    brick([w.x0, w.x1], [0.22, h], [0.01, d]);
    solid([w.x0, w.x1], [0.22, h], [-d, 0.01], PLASTER);
    solid([w.x0, w.x1], [0, 0.22], [-d - 0.02, d + 0.02], 0x8a877f);
    solid([w.x0, w.x1], [h, h + 0.09], [-d - 0.04, d + 0.04], WHITE);
    const n = Math.max(1, Math.round(len / 2.2));
    for (let i = 0; i <= n; i++) {
      const x = w.x0 + (len * i) / n;
      solid([x - 0.14, x + 0.14], [0, h + 0.14], [-d - 0.04, d + 0.04], WHITE);
      // Angled metal post for barbed wire
      rod([x, h + 0.08, 0], [x, h + 0.65, 0.22], 0.024, 0x45484c);
    }
    for (const t of [0.35, 0.65, 0.95]) {
      const wy = h + 0.08 + 0.57 * t, wz = 0.22 * t;
      wires.push(m * w.x0, wy, wz, m * w.x1, wy, wz);
    }
  }

  // 5. Red-brick Guard Room / Check Post immediately inside on the south-east side
  const g = guard;
  // Concrete plinth with black-painted vertical riser + raw grey cement top veranda step extending north
  solid([g.x0 - 0.35, g.x1 + 0.08], [0, g.plinth], [g.z0 - 0.08, g.z1 + 0.08], BLACK);
  solid([g.x0 - 0.35, g.x1 + 0.08], [g.plinth - 0.04, g.plinth + 0.02], [g.z0 - 0.08, g.z1 + 0.08], 0x9b9992);
  // Red-brick walls
  brick([g.x0, g.x1], [g.plinth, g.height], [g.z0, g.z1]);
  // North wall (x = g.x0, facing University Road): open doorway on east half (-z), white-framed grilled window on west half (+z)
  // Doorway on east half (z = -3.7..-2.65)
  solid([g.x0 - 0.03, g.x0 + 0.05], [g.plinth, 2.32], [-3.7, -2.65], 0x3b3530);
  solid([g.x0 - 0.04, g.x0 + 0.06], [g.plinth, 2.36], [-3.76, -3.68], WHITE);
  solid([g.x0 - 0.04, g.x0 + 0.06], [g.plinth, 2.36], [-2.67, -2.59], WHITE);
  solid([g.x0 - 0.04, g.x0 + 0.06], [2.30, 2.38], [-3.76, -2.59], WHITE);
  // Grilled window on west half of north wall (z = -2.1..-1.15)
  solid([g.x0 - 0.05, g.x0 + 0.02], [1.18, 2.28], [-2.12, -1.12], WHITE);
  solid([g.x0 - 0.06, g.x0], [1.24, 2.22], [-2.06, -1.18], 0x3a474c);
  for (let y = 1.4; y < 2.2; y += 0.16) solid([g.x0 - 0.07, g.x0 - 0.02], [y, y + 0.02], [-2.06, -1.18], WHITE);
  solid([g.x0 - 0.14, g.x0 + 0.02], [1.10, 1.18], [-2.18, -1.06], 0xa54c33); // projecting brick sill
  // East wall (z = g.z0, facing Bus Stand): grilled window
  solid([g.x0 + 0.75, g.x1 - 0.75], [1.18, 2.28], [g.z0 - 0.05, g.z0 + 0.02], WHITE);
  solid([g.x0 + 0.81, g.x1 - 0.81], [1.24, 2.22], [g.z0 - 0.06, g.z0], 0x3a474c);
  for (let y = 1.4; y < 2.2; y += 0.16) solid([g.x0 + 0.81, g.x1 - 0.81], [y, y + 0.02], [g.z0 - 0.07, g.z0 - 0.02], WHITE);
  // Deep projecting concrete roof slab + thick off-white fascia
  const rx0 = g.x0 - g.overhang, rx1 = g.x1 + 0.25, rz0 = g.z0 - 0.25, rz1 = g.z1 + g.overhang;
  solid([rx0, rx1], [g.height, g.height + g.fascia], [rz0, rz1], ROOF_GREY);
  solid([rx0 - 0.04, rx1 + 0.04], [g.height + g.fascia, g.height + g.fascia + 0.05], [rz0 - 0.04, rz1 + 0.04], 0xbabcb6);
  // Horizontal glowing white tube light under the north overhang
  solid([g.x0 - 0.36, g.x0 - 0.28], [g.height - 0.06, g.height], [-3.1, -1.7], 0xfffef4);
  // Fascia signboards on BOTH road-facing and inner faces
  const fTex = fasciaTexture(pose.label), fMat = new THREE.MeshLambertMaterial({ map: fTex });
  const northSign = new THREE.Mesh(
    new THREE.PlaneGeometry(rz1 - rz0 - 0.16, g.fascia - 0.04).rotateY(-m * Math.PI / 2).translate(m * (rx0 - 0.015), g.height + g.fascia / 2, (rz0 + rz1) / 2),
    fMat,
  );
  const eastSign = new THREE.Mesh(
    new THREE.PlaneGeometry(rx1 - rx0 - 0.16, g.fascia - 0.04).rotateY(Math.PI).translate(m * (rx0 + rx1) / 2, g.height + g.fascia / 2, rz0 - 0.015),
    fMat,
  );
  group.add(northSign, eastSign);

  // 6. Open steel vehicle leaves (2x2 diagonal slats) + open pedestrian wicket door
  const vehicleLeaves = FIRST_LEAVES.filter((l) => !l.wicket).map((l) =>
    new THREE.PlaneGeometry(l.length, l.height).rotateY(Math.PI / 2).translate(m * l.x, l.height / 2 + 0.05, -l.length / 2));
  const wicketLeaves = FIRST_LEAVES.filter((l) => l.wicket).map((l) =>
    new THREE.PlaneGeometry(l.length, l.height).rotateY(Math.PI / 2).translate(m * l.x, l.height / 2 + 0.05, -l.length / 2));

  const kit = getGatePbrKit();
  group.add(
    new THREE.Mesh(mergeGeometries(bricks), kit.terracotta),
    new THREE.Mesh(mergeGeometries(solids), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.1, envMap: campusEnvMap(), envMapIntensity: 0.45 })),
    new THREE.Mesh(mergeGeometries(vehicleLeaves), slatMat),
    new THREE.Mesh(mergeGeometries(wicketLeaves), wicketMat),
  );
  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  group.add(new THREE.LineSegments(wGeo, new THREE.LineBasicMaterial({ color: 0x3b3d40 })));

  return group;
}

/** PSTU First Gate ("পশ্চিম গেট") and Second Gate ("দ্বিতীয় গেট"), sharing the same portal design. */
export function createFirstGate(map: GameMap): THREE.Group | null {
  const poses = portalGatePoses(map);
  if (!poses.length) return null;
  const cutout = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.5, envMap: campusEnvMap(), envMapIntensity: 0.8 });
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTexture(), roughness: 0.32, metalness: 0.45, envMap: campusEnvMap(), envMapIntensity: 0.9 });
  const logoMat = new THREE.MeshLambertMaterial({ map: pstuLogoTexture(), transparent: true, alphaTest: 0.08 });
  const slatMat = cutout(slatLeafTexture()), wicketMat = cutout(wicketTexture());
  const root = new THREE.Group();
  for (const pose of poses) root.add(buildPortalGate(pose, boardMat, logoMat, slatMat, wicketMat));
  return root;
}
