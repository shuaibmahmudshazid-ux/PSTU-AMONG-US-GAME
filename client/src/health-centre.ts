import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { campusEnvMap, getGatePbrKit } from './pbr.ts';
import { canvasTexture } from './textures.ts';
import { BushBatch } from './trees.ts';

export const HEALTH_CENTRE_ID = 'w367202906';
const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

/** Marbled reddish-brown ceramic tile texture for the iconic circular solar charging table (Photo 2!). */
function marbledTileTexture(): THREE.CanvasTexture {
  const t = canvasTexture(256, 128, (g) => {
    g.fillStyle = '#c8bab0'; g.fillRect(0, 0, 256, 128);
    const tones = ['#6e2c22', '#7c3528', '#62261e', '#763125'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 8; c++) {
        g.fillStyle = tones[(r * 5 + c * 3) % tones.length];
        g.fillRect(c * 32 + 1.5, r * 42.6 + 1.5, 29, 39.6);
        // Subtle light marble veining on each ceramic tile
        g.strokeStyle = '#d4b8a836'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(c * 32 + 4, r * 42.6 + 6); g.lineTo(c * 32 + 26, r * 42.6 + 34); g.stroke();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

/** Builds the exact real-photo Health Care Centre (w367202906): red-brick porch + 2-story white upper block + circular solar charging table. */
export function createHealthCentre(): THREE.Group {
  const group = new THREE.Group();
  const kit = getGatePbrKit();
  const envMap = campusEnvMap();
  const bushes = new BushBatch();

  // Frame anchored at center of east front wall ([-208.74, -37.46]), +z = EAST (outward toward road), +x = SOUTH, -x = NORTH
  // Note: makeRotationY(atan2(0.996, 0.087)) maps +z -> (0.996, 0.087) EAST, and +x -> (0.087, -0.996) NORTH!
  const root = new THREE.Group();
  root.position.set(-208.74, 0, -37.46);
  root.rotation.y = Math.atan2(0.996, 0.087);

  const brickGeos: THREE.BufferGeometry[] = [];
  const whiteGeos: THREE.BufferGeometry[] = [];
  const graniteGeos: THREE.BufferGeometry[] = [];
  const steelGeos: THREE.BufferGeometry[] = [];
  const darkGeos: THREE.BufferGeometry[] = [];
  const glassGeos: THREE.BufferGeometry[] = [];
  const lightGeos: THREE.BufferGeometry[] = [];
  const concreteGeos: THREE.BufferGeometry[] = [];

  const scaleBox = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, uSc = 1, vSc = 0.6) => {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const g = new THREE.BoxGeometry(w, h, d).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const uv = g.attributes.uv;
    [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([u, v], face) => {
      for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, (uv.getX(i) * u) / uSc, (uv.getY(i) * v) / vSc);
    });
    return g;
  };
  const brick = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => brickGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 1.0, 0.6));
  const white = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => whiteGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 2.5, 2.5));
  const granite = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => graniteGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 1.5, 1.5));
  const steel = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => steelGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 1, 1));
  const dark = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => darkGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 1, 1));
  const glass = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => glassGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 1, 1));
  const concrete = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => concreteGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 2, 2));

  // =========================================================================
  // 1. FRONT 1-STORY EXPOSED RED-BRICK ENTRANCE WING (x = -6.2..6.2, z = -11.6..0)
  // =========================================================================
  granite(-6.28, 6.28, 0, 0.56, -11.65, 0.06); // glossy dark-navy/black plinth all around
  brick(-6.22, 6.22, 0.56, 4.05, -11.6, 0);

  // Projecting Red-Brick Porch Canopy (x = -1.2..4.6, z = 0..2.85) — matching Photo 1 & 2!
  const px0 = -1.2, px1 = 4.6, pMid = (px0 + px1) / 2;
  brick(px0, px1, 2.98, 3.88, -0.1, 2.85);
  white(px0 + 0.04, px1 - 0.04, 2.92, 2.99, 0.02, 2.80); // clean white plastered soffit ceiling!
  // 2 glowing warm LED ceiling downlights under the white porch soffit
  for (const lx of [pMid - 1.3, pMid + 1.4]) {
    lightGeos.push(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 12).translate(lx, 2.90, 2.15));
  }
  // 2 sturdy red-brick porch pillars on glossy black plinths
  for (const ux of [px0 + 0.34, px1 - 0.34]) {
    granite(ux - 0.36, ux + 0.36, 0, 0.56, 2.02, 2.74);
    brick(ux - 0.34, ux + 0.34, 0.56, 2.96, 2.04, 2.72);
  }
  // Raised shiny metallic-silver Bangla lettering "হেল্‌থ কেয়ার সেন্টার" directly on the red-brick porch fascia!
  const signTex = canvasTexture(1024, 180, (g) => {
    g.clearRect(0, 0, 1024, 180);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 104px ${BANGLA}`;
    g.fillStyle = '#20100a'; g.fillText('হেল্‌থ কেয়ার সেন্টার', 517, 95);
    const silver = g.createLinearGradient(0, 40, 0, 140);
    silver.addColorStop(0, '#f4f7fa');
    silver.addColorStop(0.5, '#c8d0d8');
    silver.addColorStop(1, '#8c96a0');
    g.fillStyle = silver; g.fillText('হেল্‌থ কেয়ার সেন্টার', 512, 90);
  });
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.3, 0.84).translate(pMid, 3.44, 2.88),
    new THREE.MeshStandardMaterial({ map: signTex, transparent: true, alphaTest: 0.08, roughness: 0.25, metalness: 0.72, envMap, envMapIntensity: 1.2 }),
  );
  root.add(signMesh);

  // 3 wide concrete entrance steps + open brightly-lit hallway + collapsible dark-steel gate + wooden door ajar (Photo 1!)
  for (let i = 0; i < 3; i++) {
    concrete(px0 + 0.72, px1 - 0.72, 0, 0.42 - i * 0.14, 0, 1.85 + i * 0.34);
  }
  // Bright warm-lit interior lobby backdrop visible through the open doorway!
  const hallwayTex = canvasTexture(256, 256, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#fffbf0');
    grad.addColorStop(0.65, '#ece8dc');
    grad.addColorStop(1, '#c8c4b8');
    g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
    // Open panelled wooden door on right side + stairwell perspective on left
    g.fillStyle = '#d6cebe'; g.fillRect(142, 42, 68, 206);
    g.strokeStyle = '#9a907c'; g.lineWidth = 4; g.strokeRect(142, 42, 68, 206);
    g.strokeRect(154, 60, 44, 72); g.strokeRect(154, 150, 44, 76);
    g.fillStyle = '#b4b0a4'; g.fillRect(36, 42, 32, 206);
  });
  const hallway = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.46).translate(pMid, 1.65, 0.03),
    new THREE.MeshStandardMaterial({ map: hallwayTex, emissive: 0xffecc8, emissiveIntensity: 0.65, roughness: 0.6 }),
  );
  root.add(hallway);
  // Dark collapsible accordion steel shutters flanking the doorway
  dark(pMid - 1.56, pMid - 1.26, 0.42, 2.90, 0.02, 0.14);
  dark(pMid + 1.26, pMid + 1.56, 0.42, 2.90, 0.02, 0.14);

  // Recessed tinted window to the left of the porch + white ceramic hand-wash basin underneath (Photo 1!)
  dark(-4.2, -1.6, 1.15, 2.85, -0.05, 0.06);
  glass(-4.12, -1.68, 1.22, 2.78, 0.01, 0.07);
  dark(-2.94, -2.86, 1.22, 2.78, 0.05, 0.09); // mullion
  dark(-4.12, -1.68, 2.15, 2.22, 0.05, 0.09); // transom
  // White ceramic wall-mounted wash basin & drain pipe
  white(-2.45, -1.95, 0.78, 0.92, 0.02, 0.44);
  steel(-2.22, -2.18, 0.02, 0.78, 0.22, 0.26);

  // Climbing bougainvillea vine curving up along the left porch pillar (Photo 1 & 2!)
  const vineBase = new THREE.Vector3(-4.2, 0, 0.4).applyEuler(root.rotation).add(root.position);
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const localP = new THREE.Vector3(-4.2 + t * 2.8, 0.35 + t * 3.1, 0.45 + t * 1.45).applyEuler(root.rotation).add(root.position);
    bushes.bush(localP.x, localP.y, localP.z, 0.32 + (i > 3 ? 0.12 : 0), i % 3 === 2 ? 0xd63674 : 0x3b7c2c, 4);
  }
  void vineBase;

  // =========================================================================
  // 2. CRISP WHITE 2-STORY UPPER MEDICAL BLOCK RISING BEHIND (y = 4.05..10.4 m, Photo 1 & 2!)
  // =========================================================================
  const ux0 = -5.6, ux1 = 5.6, uz0 = -11.4, uz1 = -2.4;
  // Main white concrete rear block (2 upper floors above the brick wing)
  white(ux0, ux1, 4.05, 10.2, uz0, uz1);
  // Overhanging upper flat roof slab + fascia
  white(ux0 - 0.55, ux1 + 0.55, 10.1, 10.75, uz0 - 0.45, uz1 + 0.65);
  // 6 crisp vertical white concrete balcony columns dividing 5 recessed corridor bays (exact match to Photo 1!)
  for (let i = 0; i <= 5; i++) {
    const cx = ux0 + 0.3 + (i * (ux1 - ux0 - 0.6)) / 5;
    white(cx - 0.16, cx + 0.16, 4.05, 10.15, uz1 - 0.05, uz1 + 0.58);
  }
  // Horizontal balcony parapet slab between floor 2 & floor 3
  white(ux0, ux1, 6.7, 7.65, uz1 - 0.02, uz1 + 0.52);
  // Warm interior corridor glow peeking out on floor 2 + dark barred windows on floor 3 (Photo 1!)
  for (let i = 0; i < 5; i++) {
    const bx0 = ux0 + 0.55 + (i * (ux1 - ux0 - 0.6)) / 5;
    const bx1 = bx0 + 1.55;
    lightGeos.push(scaleBox(bx0, bx1, 4.25, 4.75, uz1 - 0.02, uz1 + 0.06, 1, 1));
    glass(bx0, bx1, 7.85, 9.55, uz1 - 0.02, uz1 + 0.06);
  }
  // Centered stepped rooftop stair-house / water-tank tower (exact match to Photo 1!)
  white(-2.2, 2.2, 10.75, 12.15, -8.8, -5.2);
  white(-2.5, 2.5, 12.05, 12.45, -9.1, -4.9);
  white(-1.6, 1.6, 12.45, 13.55, -8.2, -5.8);

  // =========================================================================
  // 3. ICONIC CIRCULAR MARBLED-TILE SOLAR CHARGING TABLE + 2 STEEL BENCHES (Photo 2!)
  // =========================================================================
  const tx = -3.4, tz = 4.65;
  const tableMat = new THREE.MeshStandardMaterial({
    map: marbledTileTexture(), roughness: 0.24, metalness: 0.08, envMap, envMapIntensity: 0.85,
  });
  // Concrete pad underneath
  concrete(tx - 1.9, tx + 1.9, 0, 0.06, tz - 1.5, tz + 1.6);
  // Round brown-marbled tiled cylinder table (radius 0.78 m, height 0.88 m)
  const tblBase = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.78, 0.84, 24).translate(tx, 0.46, tz), tableMat);
  const tblTop = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.82, 0.08, 24).translate(tx, 0.90, tz), tableMat);
  tblBase.castShadow = tblBase.receiveShadow = tblTop.castShadow = tblTop.receiveShadow = true;
  root.add(tblBase, tblTop);

  // White-framed electrical charging socket box mounted on front side of the round table (Photo 2!)
  white(tx - 0.18, tx + 0.18, 0.42, 0.64, tz + 0.74, tz + 0.80);
  dark(tx - 0.12, tx - 0.03, 0.48, 0.58, tz + 0.79, tz + 0.815);
  dark(tx + 0.03, tx + 0.12, 0.48, 0.58, tz + 0.79, tz + 0.815);

  // Central galvanized steel pole + tilted overhead solar panel canopy + hanging glowing LED bulb!
  steelGeos.push(new THREE.CylinderGeometry(0.085, 0.095, 2.35, 12).translate(tx, 2.08, tz));
  const solarFrame = new THREE.BoxGeometry(2.65, 0.08, 1.55).rotateX(-0.22).translate(tx, 3.22, tz);
  steelGeos.push(solarFrame);
  const solarCells = new THREE.Mesh(
    new THREE.PlaneGeometry(2.50, 1.42).rotateX(-Math.PI / 2 - 0.22).translate(tx, 3.27, tz),
    new THREE.MeshStandardMaterial({ color: 0x162c4a, roughness: 0.18, metalness: 0.45, envMap, envMapIntensity: 1.2 }),
  );
  root.add(solarCells);
  // Hanging warm glowing bulb under the solar roof
  lightGeos.push(new THREE.SphereGeometry(0.065, 10, 8).translate(tx - 0.45, 2.65, tz + 0.35));

  // 2 sleek brushed stainless-steel slatted benches flanking the circular charging table (Photo 2!)
  for (const [bx, bz, rot] of [[tx + 1.25, tz + 0.2, 0.25], [tx - 1.25, tz - 0.15, -0.25]] as const) {
    const bm = new THREE.Matrix4().makeRotationY(rot).setPosition(bx, 0, bz);
    for (const u of [-0.52, 0.52]) {
      for (const v of [-0.18, 0.18]) {
        steelGeos.push(new THREE.BoxGeometry(0.045, 0.46, 0.045).translate(u, 0.23, v).applyMatrix4(bm));
      }
    }
    for (let s = -2; s <= 2; s++) {
      steelGeos.push(new THREE.BoxGeometry(1.16, 0.035, 0.055).translate(0, 0.46, s * 0.085).applyMatrix4(bm));
    }
  }

  // Merge all batches
  const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, cast = true) => {
    if (!geos.length) return;
    const m = new THREE.Mesh(mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false), mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    root.add(m);
  };
  addMerged(brickGeos, kit.terracotta);
  addMerged(whiteGeos, kit.plasterWhite);
  addMerged(graniteGeos, kit.granite);
  addMerged(steelGeos, kit.steel);
  addMerged(darkGeos, kit.darkMetal);
  addMerged(glassGeos, kit.glass, false);
  addMerged(concreteGeos, kit.concrete);
  addMerged(lightGeos, kit.warmLight, false);

  group.add(root);
  const bushMesh = bushes.mesh();
  if (bushMesh) group.add(bushMesh);

  return group;
}
