import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { campusEnvMap, getGatePbrKit } from './pbr.ts';
import { canvasTexture } from './textures.ts';
import { BushBatch } from './trees.ts';

export const HEALTH_CENTRE_ID = 'w367202906';
const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

/** Marbled reddish-brown ceramic tile texture for the iconic circular solar charging table (Photos 1, 2, 6). */
function marbledTileTexture(): THREE.CanvasTexture {
  const t = canvasTexture(256, 128, (g) => {
    g.fillStyle = '#c8bab0'; g.fillRect(0, 0, 256, 128);
    const tones = ['#6e2c22', '#7c3528', '#62261e', '#763125'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 8; c++) {
        g.fillStyle = tones[(r * 5 + c * 3) % tones.length];
        g.fillRect(c * 32 + 1.5, r * 42.6 + 1.5, 29, 39.6);
        g.strokeStyle = '#d4b8a836'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(c * 32 + 4, r * 42.6 + 6); g.lineTo(c * 32 + 26, r * 42.6 + 34); g.stroke();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

/**
 * Exact Street View & Playground match for Health Care Centre (w367202906) + separate 4-story cream-beige building behind it:
 * 1. Front 1-story exposed red-brick Health Care Centre (15.6m wide, 5 recessed bays, continuous overhanging brick fascia,
 *    recessed central entrance with collapsible gate & thin white canopy lip, "হেল্‌থ কেয়ার সেন্টার" silver/dark lettering,
 *    circular marbled-tile solar charging table, lawn flowerbeds, rusty tin fence & hand-pump).
 * 2. Separate 4-story pale cream-beige rear building grounded at y = 0 directly behind (west of) Health Care Centre (12.0m wide,
 *    narrower than front brick building so all 5 open veranda bays & 6 vertical columns + overhanging roof fascia + centered 2-tier
 *    stair tower match Photos 1, 2, 6 from the road AND the 4-story stair-tower facade from Central Playground!).
 */
export function createHealthCentre(): THREE.Group {
  const group = new THREE.Group();
  const kit = getGatePbrKit();
  const envMap = campusEnvMap();
  const bushes = new BushBatch();

  // Frame anchored at center of east front wall ([-208.74, -37.46]):
  // local +z = EAST (toward University Road), local -z = WEST (toward Central Playground), local +x = NORTH (toward TSC), local -x = SOUTH (toward Mosque)
  const root = new THREE.Group();
  root.position.set(-208.74, 0, -37.46);
  root.rotation.y = Math.atan2(0.996, 0.087);

  const brickGeos: THREE.BufferGeometry[] = [];
  const creamGeos: THREE.BufferGeometry[] = [];
  const whiteGeos: THREE.BufferGeometry[] = [];
  const graniteGeos: THREE.BufferGeometry[] = [];
  const steelGeos: THREE.BufferGeometry[] = [];
  const darkGeos: THREE.BufferGeometry[] = [];
  const glassGeos: THREE.BufferGeometry[] = [];
  const lightGeos: THREE.BufferGeometry[] = [];
  const concreteGeos: THREE.BufferGeometry[] = [];
  const rustyGeos: THREE.BufferGeometry[] = [];
  const greenMetalGeos: THREE.BufferGeometry[] = [];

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
  const cream = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => creamGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 2.5, 2.5));
  const white = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => whiteGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 2.5, 2.5));
  const granite = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => graniteGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 1.5, 1.5));
  const steel = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => steelGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 1, 1));
  const dark = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => darkGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 1, 1));
  const glass = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => glassGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 1, 1));
  const concrete = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => concreteGeos.push(scaleBox(x0, x1, y0, y1, z0, z1, 2, 2));

  // =========================================================================
  // 1. FRONT 1-STORY EXPOSED RED-BRICK HEALTH CARE CENTRE (x = -7.8..7.8, z = -11.4..0.0, y = 0..4.15m)
  //    Exact unified 5-bay flat red-brick front facade with overhanging continuous brick fascia (Photos 1, 2, 6!)
  // =========================================================================
  granite(-7.84, 7.84, 0, 0.56, -11.45, 0.04); // continuous black plinth
  // Main recessed 1-story brick body behind the front piers
  brick(-7.80, 7.80, 0.56, 4.12, -11.40, -0.72);
  // Continuous overhanging red-brick upper fascia across all 5 bays (y = 3.28..4.15, z = -0.75..+0.42, Photo 6!)
  brick(-8.05, 8.05, 3.30, 4.16, -0.75, 0.42);
  // Flat concrete roof deck inside brick parapet (nothing stacked on top of it!)
  concrete(-7.75, 7.75, 3.96, 4.10, -11.35, -0.05);

  // 6 sturdy front red-brick piers framing the 5 recessed bays (Photo 6!)
  const piers: [number, number][] = [
    [-7.80, -7.15], // far-south corner pier
    [-5.05, -4.25], // between Bay 1 & Bay 2
    [-2.05, -1.35], // left of central entrance
    [2.15, 2.85],   // right of central entrance
    [5.05, 5.85],   // between Bay 4 & Bay 5
    [7.15, 7.80],   // far-north corner pier
  ];
  for (const [px0, px1] of piers) {
    granite(px0 - 0.03, px1 + 0.03, 0, 0.56, -0.75, 0.06);
    brick(px0, px1, 0.56, 3.32, -0.75, 0.04);
  }

  // Horizontal red-brick lintel bands across window bays (creates the signature recessed rectangular upper transom cutouts above Bays 1, 2, 4, 5 in Photo 6!)
  for (const [bx0, bx1] of [[-7.15, -5.05], [-4.25, -2.05], [2.85, 5.05], [5.85, 7.15]] as const) {
    brick(bx0, bx1, 2.52, 2.86, -0.75, 0.04); // mid lintel below recessed upper cutout (y = 2.86..3.30 is recessed!)
    brick(bx0, bx1, 0.56, 1.18, -0.75, -0.10); // window sill apron
    // Recessed dark tinted window + frame
    dark(bx0 + 0.08, bx1 - 0.08, 1.18, 2.52, -0.74, -0.58);
    glass(bx0 + 0.14, bx1 - 0.14, 1.24, 2.46, -0.62, -0.52);
    dark((bx0 + bx1) / 2 - 0.035, (bx0 + bx1) / 2 + 0.035, 1.24, 2.46, -0.54, -0.49);
    // Dark shadow recess in upper transom cutout (y = 2.86..3.30)
    dark(bx0 + 0.04, bx1 - 0.04, 2.86, 3.30, -0.74, -0.68);
  }
  // White ceramic wall-mounted hand-wash basin & drain pipe below right corner of Bay 2 (Photo 6!)
  white(-2.65, -2.15, 0.80, 0.94, -0.62, -0.18);
  steel(-2.42, -2.38, 0.02, 0.80, -0.42, -0.38);

  // Center Entrance Bay (Bay 3, x = -1.35 .. +2.15, Photo 6!):
  const eMid = 0.40;
  // Thin protruding white concrete canopy lip directly below the fascia lettering
  white(-1.65, 2.45, 3.16, 3.29, -0.75, 0.62);
  // 2 subtle ceiling downlights under the white canopy lip
  for (const lx of [eMid - 1.0, eMid + 1.0]) lightGeos.push(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 10).translate(lx, 3.14, 0.25));
  // 4 wide concrete entrance steps
  for (let i = 0; i < 4; i++) concrete(-1.32, 2.12, 0, 0.56 - i * 0.14, -0.72, 0.05 + i * 0.28);
  // Dark interior doorway + collapsible accordion steel gate ("khacha gate", Photo 6!)
  dark(-1.12, 1.92, 0.56, 3.05, -0.78, -0.68);
  for (let gx = -1.02; gx <= 1.82; gx += 0.22) steel(gx - 0.02, gx + 0.02, 0.56, 3.04, -0.68, -0.62);
  for (const gy of [1.15, 1.85, 2.55]) steel(-1.08, 1.88, gy, gy + 0.035, -0.68, -0.62);

  // Raised Bangla lettering "হেল্‌থ কেয়ার সেন্টার" mounted cleanly on the continuous brick fascia (Photo 6!)
  const signTex = canvasTexture(1024, 180, (g) => {
    g.clearRect(0, 0, 1024, 180);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 104px ${BANGLA}`;
    g.fillStyle = '#1c0e08'; g.fillText('হেল্‌থ কেয়ার সেন্টার', 518, 96);
    const silver = g.createLinearGradient(0, 40, 0, 140);
    silver.addColorStop(0, '#e8ecf0');
    silver.addColorStop(0.5, '#b6bec6');
    silver.addColorStop(1, '#7a828a');
    g.fillStyle = silver; g.fillText('হেল্‌থ কেয়ার সেন্টার', 512, 90);
  });
  root.add(new THREE.Mesh(
    new THREE.PlaneGeometry(5.1, 0.80).translate(eMid, 3.68, 0.45),
    new THREE.MeshStandardMaterial({ map: signTex, transparent: true, alphaTest: 0.08, roughness: 0.28, metalness: 0.68, envMap, envMapIntensity: 1.1 }),
  ));

  // =========================================================================
  // 2. SEPARATE 4-STORY PALE CREAM-BEIGE REAR BUILDING DIRECTLY BEHIND HEALTH CARE (WEST SIDE)
  //    Grounded at y = 0 (z = -20.0..-12.0, x = -6.0..+6.0 = 12.0m wide — narrower than 15.6m front Health Care!)
  //    Matches exact perspective & 5 veranda bays from road (Photos 1, 2, 6) AND 4-story stair tower from Playground!
  // =========================================================================
  const ux0 = -6.0, ux1 = 6.0, uz0 = -20.0, uz1 = -12.0;
  const rFloors = 4, rFloorH = 3.05, rH = rFloors * rFloorH; // 12.2m
  granite(ux0 - 0.05, ux1 + 0.05, 0, 0.40, uz0 - 0.05, uz1 + 0.05);
  // Main structural body recessed slightly on East face (z = -12.9) so the 5 East veranda corridors have real 0.9m depth!
  cream(ux0, ux1, 0.40, rH, uz0, uz1 - 0.85);
  // Bold overhanging flat roof slab fascia (y = 12.1..12.82, overhanging 0.55m on all sides — signature feature of Photo 6!)
  cream(ux0 - 0.55, ux1 + 0.55, rH - 0.10, rH + 0.62, uz0 - 0.45, uz1 + 0.55);

  // EAST FACE (facing University Road above Health Care roof — 6 crisp vertical columns dividing 5 open veranda bays, Photo 6!)
  const nEastBays = 5, eBayW = (ux1 - ux0 - 0.40) / nEastBays;
  for (let i = 0; i <= nEastBays; i++) {
    const cx = ux0 + 0.20 + i * eBayW;
    cream(cx - 0.18, cx + 0.18, 0.40, rH, uz1 - 0.88, uz1 + 0.12);
  }
  for (let f = 1; f < rFloors; f++) {
    const y0 = f * rFloorH;
    // Continuous veranda floor slab + solid cream-beige balcony parapet (y0 .. y0 + 1.02)
    cream(ux0 - 0.04, ux1 + 0.04, y0 - 0.10, y0 + 1.02, uz1 - 0.88, uz1 + 0.08);
    // Horizontal metal veranda security grille bars + recessed dark windows behind each of the 5 bays (Photo 6!)
    for (let i = 0; i < nEastBays; i++) {
      const bx0 = ux0 + 0.38 + i * eBayW, bx1 = bx0 + eBayW - 0.36;
      dark(bx0 + 0.12, bx1 - 0.12, y0 + 1.02, y0 + 2.48, uz1 - 0.90, uz1 - 0.80);
      glass(bx0 + 0.16, bx1 - 0.16, y0 + 1.06, y0 + 2.44, uz1 - 0.84, uz1 - 0.77);
      for (let gy = y0 + 1.18; gy <= y0 + 2.82; gy += 0.22) {
        steel(bx0, bx1, gy, gy + 0.022, uz1 - 0.02, uz1 + 0.03);
      }
    }
  }

  // CENTERED 2-TIER STEPPED ROOFTOP STAIR-HOUSE TOWER (visible centered behind "হেল্‌থ কেয়ার সেন্টার" in Photo 6 & Playground!)
  const stX0 = -1.9, stX1 = 1.9;
  cream(stX0, stX1, rH + 0.62, rH + 1.95, uz0 + 1.6, uz1 - 1.6);
  cream(stX0 - 0.26, stX1 + 0.26, rH + 1.88, rH + 2.18, uz0 + 1.3, uz1 - 1.3);
  cream(-1.35, 1.35, rH + 2.18, rH + 3.45, uz0 + 2.1, uz1 - 2.1);

  // WEST FACE (facing Central Playground — protruding central stairwell shaft + 2 symmetrical bays each side across all 4 floors!)
  cream(stX0, stX1, 0.40, rH + 3.45, uz0 - 0.45, uz0 + 0.20);
  cream(stX0 - 0.22, stX1 + 0.22, rH + 3.32, rH + 3.58, uz0 - 0.62, uz0 + 0.30);
  for (let f = 0; f < rFloors; f++) {
    const y0 = f * rFloorH;
    // Stairwell window on West face
    dark(stX0 + 0.45, stX1 - 0.45, y0 + 0.98, y0 + 2.28, uz0 - 0.50, uz0 - 0.42);
    glass(stX0 + 0.50, stX1 - 0.50, y0 + 1.04, y0 + 2.22, uz0 - 0.52, uz0 - 0.45);
    cream(stX0 + 0.30, stX1 - 0.30, y0 + 2.28, y0 + 2.42, uz0 - 0.74, uz0 - 0.42);
    if (f > 0) cream(ux0 - 0.04, ux1 + 0.04, y0 - 0.10, y0 + 0.14, uz0 - 0.24, uz0 + 0.04);
    // 2 symmetrical window bays each side of stair tower
    for (const [bx0, bx1] of [[-5.65, -3.95], [-3.55, -2.15], [2.15, 3.55], [3.95, 5.65]] as const) {
      dark(bx0, bx1, y0 + 0.92, y0 + 2.34, uz0 - 0.06, uz0 + 0.04);
      glass(bx0 + 0.06, bx1 - 0.06, y0 + 0.98, y0 + 2.28, uz0 - 0.08, uz0 + 0.02);
      cream(bx0 - 0.10, bx1 + 0.10, y0 + 2.34, y0 + 2.46, uz0 - 0.32, uz0 + 0.02);
    }
    // Side windows on North (+x) and South (-x) ends
    for (const sx of [ux0, ux1]) {
      const sOut = sx === ux0 ? -1 : 1;
      const gX0 = sx + sOut * 0.02, gX1 = sx + sOut * 0.07;
      glass(Math.min(gX0, gX1), Math.max(gX0, gX1), y0 + 0.96, y0 + 2.28, uz0 + 1.4, uz0 + 3.4);
      glass(Math.min(gX0, gX1), Math.max(gX0, gX1), y0 + 0.96, y0 + 2.28, uz1 - 3.6, uz1 - 1.6);
    }
  }
  for (const cx of [-5.85, -3.75, -1.95, 1.95, 3.75, 5.85]) {
    cream(cx - 0.14, cx + 0.14, 0.40, rH, uz0 - 0.22, uz0 + 0.04);
    cream(cx - 0.09, cx + 0.09, rH + 0.62, rH + 1.45, uz0 - 0.04, uz0 + 0.14); // rooftop column stubs
  }

  // =========================================================================
  // 3. FOREGROUND: CIRCULAR SOLAR CHARGING TABLE, FLOWERBEDS, RUSTY TIN FENCE & HAND-PUMP (Photos 1, 2, 6!)
  // =========================================================================
  const tx = -5.4, tz = 3.55;
  const tableMat = new THREE.MeshStandardMaterial({
    map: marbledTileTexture(), roughness: 0.24, metalness: 0.08, envMap, envMapIntensity: 0.85,
  });
  concrete(tx - 1.6, tx + 1.6, 0, 0.06, tz - 1.3, tz + 1.4);
  const tblBase = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.80, 0.84, 24).translate(tx, 0.46, tz), tableMat);
  const tblTop = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.84, 0.08, 24).translate(tx, 0.90, tz), tableMat);
  tblBase.castShadow = tblBase.receiveShadow = tblTop.castShadow = tblTop.receiveShadow = true;
  root.add(tblBase, tblTop);

  // Electrical socket box on side of round table
  white(tx - 0.18, tx + 0.18, 0.42, 0.64, tz + 0.76, tz + 0.82);
  dark(tx - 0.12, tx - 0.03, 0.48, 0.58, tz + 0.81, tz + 0.835);
  dark(tx + 0.03, tx + 0.12, 0.48, 0.58, tz + 0.81, tz + 0.835);

  // Central galvanized steel pole + tilted solar panel canopy
  steelGeos.push(new THREE.CylinderGeometry(0.085, 0.095, 2.35, 12).translate(tx, 2.08, tz));
  steelGeos.push(new THREE.BoxGeometry(2.65, 0.08, 1.55).rotateX(-0.22).translate(tx, 3.22, tz));
  root.add(new THREE.Mesh(
    new THREE.PlaneGeometry(2.50, 1.42).rotateX(-Math.PI / 2 - 0.22).translate(tx, 3.27, tz),
    new THREE.MeshStandardMaterial({ color: 0x162c4a, roughness: 0.18, metalness: 0.45, envMap, envMapIntensity: 1.2 }),
  ));
  // Metal slatted bench beside the round charging table (Photo 6!)
  {
    const bm = new THREE.Matrix4().makeRotationY(0.15).setPosition(tx - 0.3, 0, tz + 1.38);
    for (const u of [-0.52, 0.52]) for (const v of [-0.18, 0.18]) steelGeos.push(new THREE.BoxGeometry(0.045, 0.46, 0.045).translate(u, 0.23, v).applyMatrix4(bm));
    for (let s = -2; s <= 2; s++) steelGeos.push(new THREE.BoxGeometry(1.16, 0.035, 0.055).translate(0, 0.46, s * 0.085).applyMatrix4(bm));
  }

  // Two oval lawn flowerbeds with conical evergreen shrubs (south lawn & north lawn, Photos 1 & 2!)
  for (const [fx, fz] of [[-6.8, 7.2], [5.8, 6.4]] as const) {
    const wp = new THREE.Vector3(fx, 0, fz).applyEuler(root.rotation).add(root.position);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      bushes.bush(wp.x + Math.cos(a) * 0.9, 0.22, wp.z + Math.sin(a) * 0.65, 0.36, 0x4f242c, 3);
    }
    bushes.bush(wp.x, 0.95, wp.z, 0.52, 0x3b7c26, 4);
    bushes.bush(wp.x, 1.55, wp.z, 0.34, 0x488c2e, 3);
  }
  // Weathered corrugated rusty tin fence strip & green hand-pump between Health Care & TSC (Photos 2 & 6 right!)
  rustyGeos.push(scaleBox(7.82, 10.6, 0, 1.38, -1.25, -1.12, 1, 1));
  greenMetalGeos.push(
    new THREE.CylinderGeometry(0.075, 0.09, 0.95, 10).translate(8.65, 0.48, 1.15),
    new THREE.BoxGeometry(0.06, 0.06, 0.48).rotateX(0.35).translate(8.65, 0.92, 1.36),
  );

  // Merge all batches
  const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, cast = true) => {
    if (!geos.length) return;
    const m = new THREE.Mesh(mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false), mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    root.add(m);
  };
  addMerged(brickGeos, kit.terracotta);
  addMerged(creamGeos, new THREE.MeshStandardMaterial({ color: 0xdedad0, roughness: 0.84, metalness: 0.02, envMap, envMapIntensity: 0.3 }));
  addMerged(whiteGeos, kit.plasterWhite);
  addMerged(graniteGeos, kit.granite);
  addMerged(steelGeos, kit.steel);
  addMerged(darkGeos, kit.darkMetal);
  addMerged(glassGeos, kit.glass, false);
  addMerged(concreteGeos, kit.concrete);
  addMerged(lightGeos, kit.warmLight, false);
  addMerged(rustyGeos, new THREE.MeshStandardMaterial({ color: 0x7b4c38, roughness: 0.78, metalness: 0.42, envMap, envMapIntensity: 0.45 }));
  addMerged(greenMetalGeos, new THREE.MeshStandardMaterial({ color: 0x1e6b36, roughness: 0.55, metalness: 0.35 }));

  group.add(root);
  const bushMesh = bushes.mesh();
  if (bushMesh) group.add(bushMesh);

  return group;
}
