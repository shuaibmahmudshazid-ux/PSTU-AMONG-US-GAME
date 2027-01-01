import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture } from './textures.ts';
import { campusEnvMap, getGatePbrKit, makeFacadePbrMaterial } from './pbr.ts';

const WHITE = 0xf0f1f0, CONCRETE = 0xdce0e2, BRICK_HEX = 0xa84b30;
const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

/** Recessed corridor bay with signature terracotta-red perforated brick jali railing (from night/day photos). */
function jaliBayTexture(): THREE.CanvasTexture {
  const t = canvasTexture(256, 256, (g) => {
    // Crisp white concrete structural frame (columns & floor slab)
    g.fillStyle = '#edf0f2'; g.fillRect(0, 0, 256, 256);
    // Deep recessed corridor interior (shaded warm off-white ceiling/walls)
    g.fillStyle = '#3b4042'; g.fillRect(18, 22, 220, 140);
    g.fillStyle = '#b9b7ae'; g.fillRect(26, 26, 204, 24); // corridor ceiling soffit
    // Back corridor wall: red brick lintel + white-framed room windows & door
    g.fillStyle = '#9c432a'; g.fillRect(26, 50, 204, 18);
    g.fillStyle = '#d6d4cc'; g.fillRect(26, 68, 204, 94);
    g.fillStyle = '#3e5059'; g.fillRect(42, 78, 72, 74); g.fillRect(142, 78, 72, 74);
    g.strokeStyle = '#f2f2ee'; g.lineWidth = 4; g.strokeRect(42, 78, 72, 74); g.strokeRect(142, 78, 72, 74);
    // Iconic perforated terracotta-red brick jali balcony parapet (bottom band)
    g.fillStyle = '#9a3f28'; g.fillRect(18, 162, 220, 72);
    g.fillStyle = '#241b18';
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 11; c++) {
        g.fillRect(28 + c * 18.5, 170 + r * 20, 9, 13);
      }
    }
    // White top & bottom slab trim
    g.fillStyle = '#f2f4f5'; g.fillRect(0, 0, 256, 22); g.fillRect(0, 234, 256, 22);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Projecting wing facade: crisp white concrete grid framing multi-pane windows + red-brick spandrels. */
function wingWindowTexture(): THREE.CanvasTexture {
  const t = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#eef0f2'; g.fillRect(0, 0, 256, 256);
    // Red-brick spandrel band below windows
    g.fillStyle = '#a4482e'; g.fillRect(14, 172, 228, 66);
    g.fillStyle = '#c89b8440';
    for (let y = 182; y < 236; y += 14) g.fillRect(14, y, 228, 2);
    // Triple tall white-framed windows
    for (const x of [20, 94, 168]) {
      g.fillStyle = '#2d3b42'; g.fillRect(x, 26, 68, 136);
      g.strokeStyle = '#f3f5f6'; g.lineWidth = 5; g.strokeRect(x, 26, 68, 136);
      g.fillStyle = '#8aa4b044'; g.fillRect(x + 4, 30, 60, 44);
      g.fillStyle = '#f3f5f6'; g.fillRect(x + 32, 26, 4, 136); g.fillRect(x, 90, 68, 4);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Tall end stair/lift tower facade: wide dark horizontal ribbon windows stacked between red brick bands. */
function towerWindowTexture(): THREE.CanvasTexture {
  const t = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#a64a2f'; g.fillRect(0, 0, 256, 256);
    // Subtle brick courses
    g.fillStyle = '#d4a68e33';
    for (let y = 12; y < 256; y += 18) g.fillRect(0, y, 256, 2);
    // White slab band at bottom
    g.fillStyle = '#eef0f2'; g.fillRect(0, 226, 256, 30);
    // Wide dark horizontal ribbon window
    g.fillStyle = '#243036'; g.fillRect(18, 34, 220, 140);
    g.strokeStyle = '#eef0f2'; g.lineWidth = 6; g.strokeRect(18, 34, 220, 140);
    for (const x of [90, 164]) { g.fillStyle = '#eef0f2'; g.fillRect(x, 34, 5, 140); }
    g.fillStyle = '#88a4b238'; g.fillRect(22, 38, 212, 54);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/**
 * 10-story new Sher-e-Bangla Hall ("শেরে বাংলা হল") at e8 ([360, -186, 426, -156]).
 * Matches the real stepped red-brick & white-concrete architecture with tall end towers,
 * perforated brick jali corridors, stepped front wings, and 2-story entrance podium.
 */
export function createSherEBanglaHall(): THREE.Group {
  const group = new THREE.Group();
  // Footprint center: x = (360+426)/2 = 393, z = (-186-156)/2 = -171. Width = 66 m (x: -33..+33), Depth = 30 m (z: -15..+15).
  // Front faces south (+z).
  group.position.set(393, 0, -171);

  const solids: THREE.BufferGeometry[] = [];
  const bricks: THREE.BufferGeometry[] = [];
  const jalis: THREE.BufferGeometry[] = [];
  const wings: THREE.BufferGeometry[] = [];
  const towers: THREE.BufferGeometry[] = [];

  type R = [number, number];
  const makeBox = (x: R, y: R, z: R) =>
    new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0])
      .translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);

  const solid = (x: R, y: R, z: R, hex: number) => {
    const g = makeBox(x, y, z).toNonIndexed();
    g.deleteAttribute('uv');
    const c = new THREE.Color(hex), n = g.attributes.position.count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    solids.push(g);
  };

  /** Box whose front/back/side faces tile a floor/bay texture cleanly. */
  const textured = (target: THREE.BufferGeometry[], x: R, y: R, z: R, bayW: number, floorH: number) => {
    const g = makeBox(x, y, z), uv = g.attributes.uv;
    const w = x[1] - x[0], h = y[1] - y[0], d = z[1] - z[0];
    [[d / bayW, h / floorH], [d / bayW, h / floorH], [w / bayW, d / bayW], [w / bayW, d / bayW], [w / bayW, h / floorH], [w / bayW, h / floorH]]
      .forEach(([u, v], face) => {
        for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
      });
    // The facade material multiplies its texture by this colour; without it the walls are black
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(uv.count * 3).fill(1), 3));
    target.push(g);
  };

  const F = 3.1; // floor height (m) — 10 stories = 31 m
  const H10 = 10 * F; // 31.0 m

  // 1. Main 10-story central residential slab (x: -27..27, z: -14..-1, y: 0..31 m) with brick-jali corridor bays
  textured(jalis, [-27, 27], [0, H10], [-14, -1], 3.8, F);
  // Crisp white rooftop parapet & cornice cap over main 10-story slab
  solid([-27.4, 27.4], [H10, H10 + 1.1], [-14.4, -0.6], WHITE);
  // Twin rooftop lift/stair machine penthouses inset from each end tower
  for (const x of [-23.5, 21.0]) {
    solid([x - 3.0, x + 3.0], [H10 + 1.1, H10 + 3.4], [-12.5, -5.5], WHITE);
    solid([x - 3.3, x + 3.3], [H10 + 3.4, H10 + 3.7], [-12.8, -5.2], CONCRETE);
  }

  // 2. Iconic tall 11-story end stair/lift towers at BOTH west (-32.5..-27) and east (27..32.5) ends (y = 0..34.8 m)
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -32.6 : 27.0, x1 = s < 0 ? -27.0 : 32.6;
    textured(towers, [x0, x1], [0, H10 + 3.2], [-13.8, -0.4], 5.6, F);
    // Bold vertical solid white concrete shear wall wrapping each outer flank (clearly visible in Photos 1 & 2)
    const wx0 = s < 0 ? x0 - 0.35 : x1 - 0.9, wx1 = s < 0 ? x0 + 0.9 : x1 + 0.35;
    solid([wx0, wx1], [0, H10 + 4.0], [-14.0, -0.2], WHITE);
    // Front white vertical corner frame & tall white crown cap
    solid([x0 - 0.2, x1 + 0.2], [H10 + 3.2, H10 + 4.3], [-14.1, -0.1], WHITE);
    // Exposed red-brick side wall band on the rear/outer side
    textured(bricks, [s < 0 ? x0 - 0.1 : x1 - 0.1, s < 0 ? x0 + 0.1 : x1 + 0.1], [0, H10 + 3.0], [-13.6, -7.0], 1.2, 0.72);
  }

  // 3. Stepped projecting front wings (signature asymmetric stepped massing from Photos 2, 4, 5!)
  // Left (West) projecting wing: 8-story outer block (x: -26.5..-14.5) stepping down to 5-story inner block (x: -14.5..-9.5)
  textured(wings, [-26.5, -14.5], [0, 8 * F], [-1.2, 6.2], 4.0, F);
  solid([-26.8, -14.2], [8 * F, 8 * F + 0.85], [-1.2, 6.5], WHITE);
  textured(bricks, [-26.6, -14.4], [8 * F + 0.1, 8 * F + 0.75], [6.4, 6.56], 1.2, 0.72); // red brick parapet trim

  textured(wings, [-14.5, -9.2], [0, 5 * F], [-1.2, 5.6], 3.8, F);
  solid([-14.6, -9.0], [5 * F, 5 * F + 0.8], [-1.2, 5.9], WHITE);
  textured(bricks, [-14.5, -9.1], [5 * F + 0.1, 5 * F + 0.7], [5.8, 5.96], 1.2, 0.72);

  // Right (East) projecting wing: 7.5-story outer block (x: 13.5..26.5) stepping down to 5-story inner block (x: 8.5..13.5)
  textured(wings, [13.5, 26.5], [0, 8 * F], [-1.2, 6.2], 4.0, F);
  solid([13.2, 26.8], [8 * F, 8 * F + 0.85], [-1.2, 6.5], WHITE);
  textured(bricks, [13.4, 26.6], [8 * F + 0.1, 8 * F + 0.75], [6.4, 6.56], 1.2, 0.72);

  textured(wings, [8.2, 13.5], [0, 5 * F], [-1.2, 5.6], 3.8, F);
  solid([8.0, 13.6], [5 * F, 5 * F + 0.8], [-1.2, 5.9], WHITE);
  textured(bricks, [8.1, 13.5], [5 * F + 0.1, 5 * F + 0.7], [5.8, 5.96], 1.2, 0.72);

  // 4. Low 2-story front entrance & dining podium blocks projecting forward (z: 6.0..14.4, y: 0..6.8 m — Photos 1 & 4)
  // Left & Right 2-story brick-and-white podium wings
  textured(wings, [-28.5, -13.0], [0, 2 * F], [6.0, 13.8], 3.8, F);
  solid([-28.8, -12.7], [2 * F, 2 * F + 0.9], [5.8, 14.1], WHITE);
  textured(bricks, [-28.6, -12.9], [2 * F + 0.1, 2 * F + 0.8], [14.0, 14.16], 1.2, 0.72);

  textured(wings, [13.0, 28.5], [0, 2 * F], [6.0, 13.8], 3.8, F);
  solid([12.7, 28.8], [2 * F, 2 * F + 0.9], [5.8, 14.1], WHITE);
  textured(bricks, [12.9, 28.6], [2 * F + 0.1, 2 * F + 0.8], [14.0, 14.16], 1.2, 0.72);

  // Central ground-floor colonnaded entrance portico & elevated connecting bridge (Photo 4)
  solid([-13.0, 13.0], [3.5, 4.15], [6.0, 14.2], WHITE);
  textured(bricks, [-13.0, 13.0], [4.15, 4.95], [13.9, 14.22], 1.2, 0.72);
  solid([-13.2, 13.2], [4.95, 5.15], [13.8, 14.3], WHITE);
  for (let x = -11.5; x <= 11.5; x += 4.6) solid([x - 0.35, x + 0.35], [0, 3.6], [13.3, 14.0], WHITE);
  // Central entrance shiny glass doorway
  const entryGlass = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 3.4, 0.4).translate(0, 1.7, 6.0),
    getGatePbrKit().glass,
  );
  group.add(entryGlass);
  solid([-3.6, 3.6], [3.3, 3.6], [5.8, 6.4], WHITE);

  // Subtle plinth base around entire footprint
  solid([-32.8, 32.8], [0, 0.45], [-14.2, 14.4], 0x5c5a54);

  // 5. Entrance fascia signboard: "শেরে বাংলা হল"
  const signTex = canvasTexture(1024, 180, (g) => {
    g.fillStyle = '#9c3a24'; g.fillRect(0, 0, 1024, 180);
    g.strokeStyle = '#f2efe6'; g.lineWidth = 8; g.strokeRect(8, 8, 1008, 164);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
    g.font = `700 96px ${BANGLA}`;
    g.fillText('শেরে বাংলা হল', 512, 94);
  });
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.6, 1.45).translate(0, 4.55, 14.34),
    new THREE.MeshLambertMaterial({ map: signTex }),
  );

  // Rear brick accent panels (for north/back view)
  textured(bricks, [-32.0, -27.2], [0, H10 + 3.0], [-14.0, -13.8], 1.2, 0.72);
  textured(bricks, [27.2, 32.0], [0, H10 + 3.0], [-14.0, -13.8], 1.2, 0.72);

  const add = (geos: THREE.BufferGeometry[], mat: THREE.Material) => {
    if (!geos.length) return;
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  const kit = getGatePbrKit();
  add(solids, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.06, envMap: campusEnvMap(), envMapIntensity: 0.4 }));
  add(bricks, kit.terracotta);
  add(jalis, makeFacadePbrMaterial(jaliBayTexture(), true));
  add(wings, makeFacadePbrMaterial(wingWindowTexture(), false));
  add(towers, makeFacadePbrMaterial(towerWindowTexture(), true));
  group.add(sign);

  // Unused constant guard
  void BRICK_HEX;
  return group;
}
