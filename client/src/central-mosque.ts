import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { campusEnvMap, getGatePbrKit, heightToNormal } from './pbr.ts';
import { canvasTexture } from './textures.ts';
import { BushBatch } from './trees.ts';

type Range = [number, number];

function boxGeo(x: Range, y: Range, z: Range): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]);
  return g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
}

function uvBox(x: Range, y: Range, z: Range, uScale: number, vScale: number): THREE.BufferGeometry {
  const g = boxGeo(x, y, z);
  const uv = g.attributes.uv;
  const w = x[1] - x[0], h = y[1] - y[0], d = z[1] - z[0];
  [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([u, v], face) => {
    for (let i = face * 4; i < face * 4 + 4; i++) {
      uv.setXY(i, (uv.getX(i) * u) / uScale, (uv.getY(i) * v) / vScale);
    }
  });
  return g;
}

/** Iconic diamond/floral perforated red terracotta brick jali screen of PSTU Central Mosque (Photos 3, 4, 5). */
function makeMosqueJaliMat(aniso: number): THREE.MeshStandardMaterial {
  const hCanvas = document.createElement('canvas');
  hCanvas.width = 256; hCanvas.height = 256;
  const hg = hCanvas.getContext('2d')!;
  const map = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#9c3b28'; g.fillRect(0, 0, 256, 256);
    hg.fillStyle = '#d0d0d0'; hg.fillRect(0, 0, 256, 256);
    const step = 32;
    for (let y = 0; y < 256; y += step) {
      for (let x = 0; x < 256; x += step) {
        // Diamond perforated screen cutout
        g.fillStyle = '#20100c';
        g.beginPath();
        g.moveTo(x + step / 2, y + 5);
        g.lineTo(x + step - 5, y + step / 2);
        g.lineTo(x + step / 2, y + step - 5);
        g.lineTo(x + 5, y + step / 2);
        g.closePath();
        g.fill();
        hg.fillStyle = '#181818';
        hg.beginPath();
        hg.moveTo(x + step / 2, y + 5);
        hg.lineTo(x + step - 5, y + step / 2);
        hg.lineTo(x + step / 2, y + step - 5);
        hg.lineTo(x + 5, y + step / 2);
        hg.closePath();
        hg.fill();
        g.strokeStyle = '#c87058'; g.lineWidth = 1.2;
        g.strokeRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = aniso;
  const normalMap = heightToNormal(hCanvas, 2.5);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(0.85, 0.85), roughness: 0.84, metalness: 0.02 });
}

/**
 * Exact Street View upgrade for Central Mosque (w367203036):
 * 1. White louvered concrete pergola entrance porch + red-brick striped piers + red prayer carpet + Kaaba/Madina wall panels (Photos 3 & 4).
 * 2. Missing 2-story North Extension Wing (z = -24.0..-7.3) with grey plastered collapsible-gate entrance bay, 3-tier perforated brick jali facade,
 *    sky-blue upper clerestory monitor + slanted tin roof, and sky-blue north side corner with angled glass bay & steps (Photos 1, 2, 5).
 */
export function createCentralMosqueExtension(maxAnisotropy = 8): THREE.Group {
  const aniso = Math.min(8, maxAnisotropy);
  const group = new THREE.Group();
  const kit = getGatePbrKit(aniso);
  const envMap = campusEnvMap();
  const bushes = new BushBatch();

  // Anchor matches facades.ts Central Mosque east wall frame:
  // at = [-206.3, 10.2], out = [0.998, 0.059] -> local +z = EAST (outward toward road), local +x = NORTH (along road toward Health Care)
  const root = new THREE.Group();
  root.position.set(-206.3, 0, 10.2);
  root.rotation.y = Math.atan2(0.998, 0.059);

  const brickGeos: THREE.BufferGeometry[] = [];
  const jaliGeos: THREE.BufferGeometry[] = [];
  const whiteGeos: THREE.BufferGeometry[] = [];
  const greyGeos: THREE.BufferGeometry[] = [];
  const skyBlueGeos: THREE.BufferGeometry[] = [];
  const darkGeos: THREE.BufferGeometry[] = [];
  const steelGeos: THREE.BufferGeometry[] = [];
  const glassGeos: THREE.BufferGeometry[] = [];
  const carpetGeos: THREE.BufferGeometry[] = [];
  const tinGeos: THREE.BufferGeometry[] = [];

  const addBrick = (x: Range, y: Range, z: Range) => brickGeos.push(uvBox(x, y, z, 1.0, 0.6));
  const addJali = (x: Range, y: Range, z: Range) => jaliGeos.push(uvBox(x, y, z, 0.9, 0.9));
  const addWhite = (x: Range, y: Range, z: Range) => whiteGeos.push(uvBox(x, y, z, 2.0, 2.0));
  const addGrey = (x: Range, y: Range, z: Range) => greyGeos.push(uvBox(x, y, z, 2.0, 2.0));
  const addBlue = (x: Range, y: Range, z: Range) => skyBlueGeos.push(uvBox(x, y, z, 2.0, 2.0));
  const addDark = (x: Range, y: Range, z: Range) => darkGeos.push(boxGeo(x, y, z));
  const addSteel = (x: Range, y: Range, z: Range) => steelGeos.push(boxGeo(x, y, z));
  const addGlass = (x: Range, y: Range, z: Range) => glassGeos.push(boxGeo(x, y, z));

  // =========================================================================
  // 1. MAIN ENTRANCE TWO-TIER WHITE LOUVERED PERGOLA PORCH (u = 8.4 .. 17.8, Photos 3 & 4!)
  // =========================================================================
  // White tiled raised platform & 2 wide steps
  addWhite([8.4, 17.8], [0, 0.24], [0, 4.7]);
  addWhite([8.2, 18.0], [0, 0.12], [4.7, 5.15]);
  // Red prayer carpet leading straight from the steps into the collapsible entrance gate
  carpetGeos.push(boxGeo([10.0, 13.8], [0.24, 0.27], [0.1, 4.65]));
  // Main entrance doorway recess + ornate collapsible silver steel gate + white architrave
  addWhite([9.2, 14.8], [0.24, 3.25], [-0.15, 0.15]);
  addDark([10.4, 13.4], [0.24, 2.88], [0.12, 0.22]);
  for (let gx = 10.55; gx <= 13.25; gx += 0.24) addSteel([gx - 0.025, gx + 0.025], [0.26, 2.86], [0.22, 0.28]);
  for (const gy of [0.95, 1.75, 2.45]) addSteel([10.42, 13.38], [gy, gy + 0.04], [0.22, 0.28]);
  // Two framed decorative Mosque art panels flanking the entrance gate (Photo 4!)
  const muralTex = canvasTexture(128, 160, (g) => {
    g.fillStyle = '#5c9cd8'; g.fillRect(0, 0, 128, 160);
    g.fillStyle = '#e8dcc0'; g.fillRect(0, 96, 128, 64);
    g.fillStyle = '#1c1a18'; g.fillRect(36, 48, 56, 62); // Kaaba silhouette
    g.fillStyle = '#d4a638'; g.fillRect(36, 62, 56, 7);
    g.strokeStyle = '#f2f0e8'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 154);
  });
  const muralMat = new THREE.MeshStandardMaterial({ map: muralTex, roughness: 0.45 });
  for (const mx of [9.85, 13.95]) {
    root.add(new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.35).translate(mx, 1.85, 0.20), muralMat));
  }

  // Sturdy red-brick pergola piers with thin horizontal white plaster stripes (Photo 4!)
  for (const [px, pz, ph] of [[9.5, 4.15, 3.65], [14.7, 4.15, 3.65], [14.7, 1.4, 3.65], [17.4, 4.15, 2.92]] as const) {
    addBrick([px - 0.34, px + 0.34], [0.24, ph], [pz - 0.34, pz + 0.34]);
    for (const sy of [1.25, 2.25]) addWhite([px - 0.36, px + 0.36], [sy, sy + 0.08], [pz - 0.36, pz + 0.36]);
  }
  // Upper white slatted concrete pergola canopy over main entrance (u = 8.4 .. 16.0, y = 3.55 .. 3.92)
  addWhite([8.4, 16.0], [3.52, 3.88], [0, 0.28]);
  addWhite([8.4, 16.0], [3.52, 3.88], [4.15, 4.55]);
  for (let u = 8.55; u <= 15.85; u += 0.46) {
    addWhite([u - 0.07, u + 0.07], [3.56, 3.90], [0.1, 4.85]); // overhanging concrete pergola beams
  }
  // Lower stepped white slatted pergola wing extending north (u = 14.3 .. 18.2, y = 2.86 .. 3.16, Photo 4 right!)
  addWhite([14.3, 18.2], [2.84, 3.12], [0, 0.25]);
  addWhite([14.3, 18.2], [2.84, 3.12], [4.15, 4.48]);
  for (let u = 14.5; u <= 18.0; u += 0.46) {
    addWhite([u - 0.065, u + 0.065], [2.86, 3.14], [0.1, 4.75]);
  }
  // White steel railing fence on north half of porch (Photo 4 right!)
  addWhite([15.05, 17.6], [0.24, 1.38], [4.32, 4.38]);
  for (let rx = 15.2; rx <= 17.5; rx += 0.32) addWhite([rx - 0.02, rx + 0.02], [0.24, 1.38], [4.28, 4.42]);
  // Large perforated red-brick jali screen panel above the main entrance (y = 3.9..6.6, framed in sky blue, Photo 4!)
  addJali([9.8, 14.4], [3.85, 6.45], [-0.15, 0.22]);
  addBlue([9.5, 14.7], [6.45, 7.05], [-0.25, 0.32]);
  addBlue([9.5, 9.85], [3.85, 6.5], [-0.20, 0.28]);
  addBlue([14.35, 14.7], [3.85, 6.5], [-0.20, 0.28]);
  // White planter box with lush palm/cycad shrub between pergola and north extension (Photo 5!)
  addWhite([17.5, 18.6], [0, 0.65], [3.6, 4.7]);
  {
    const pW = new THREE.Vector3(18.05, 1.05, 4.15).applyEuler(root.rotation).add(root.position);
    bushes.bush(pW.x, pW.y, pW.z, 0.65, 0x2d7426, 4);
  }

  // =========================================================================
  // 2. MISSING 2-STORY NORTH EXTENSION WING (u = 17.8 .. 34.0, z_world = -7.6 .. -23.8, Photos 1, 2, 5!)
  // =========================================================================
  // (A) South Entrance Bay of Extension (u = 17.8 .. 23.4, v = -15.5 .. +4.35, Photo 5 left-center!)
  addGrey([17.8, 23.4], [0, 3.45], [-15.5, 4.35]);
  // Recessed dark entrance hall + collapsible steel accordion gate + 4 tiled concrete entrance steps
  addDark([19.2, 22.0], [0.55, 3.0], [4.18, 4.38]);
  for (let gx = 19.32; gx <= 21.88; gx += 0.22) addSteel([gx - 0.022, gx + 0.022], [0.56, 2.98], [4.36, 4.42]);
  for (const gy of [1.1, 1.8, 2.5]) addSteel([19.22, 21.98], [gy, gy + 0.035], [4.36, 4.42]);
  for (let s = 0; s < 4; s++) {
    addBrick([18.4, 22.8], [0, 0.56 - s * 0.14], [4.35, 4.65 + s * 0.28]);
    addGrey([18.4, 22.8], [0.52 - s * 0.14, 0.57 - s * 0.14], [4.35, 4.67 + s * 0.28]);
  }
  // Upper floor of Entrance Bay: sky-blue spandrel band + wide white-grilled multi-pane window + sky-blue parapet (Photo 5!)
  addBlue([17.8, 23.4], [3.45, 4.25], [-15.5, 4.38]);
  addDark([18.2, 23.0], [4.25, 6.20], [-15.5, 4.20]);
  addGlass([18.2, 23.0], [4.25, 6.20], [4.18, 4.32]);
  for (let wx = 18.2; wx <= 23.0; wx += 1.2) addWhite([wx - 0.04, wx + 0.04], [4.25, 6.20], [4.28, 4.38]);
  for (let wy = 4.45; wy <= 6.05; wy += 0.26) addSteel([18.2, 23.0], [wy, wy + 0.022], [4.32, 4.36]);
  addBlue([17.8, 23.4], [6.20, 6.85], [-15.5, 4.40]);
  // Dividing terracotta red-brick piers with horizontal white stripes flanking Entrance Bay & Jali Bay (Photo 5!)
  for (const px of [18.0, 23.35, 33.6]) {
    addBrick([px - 0.42, px + 0.42], [0.45, 7.15], [3.85, 4.48]);
    for (const sy of [1.2, 2.5, 3.6, 5.9, 6.7]) addWhite([px - 0.44, px + 0.44], [sy, sy + 0.08], [3.83, 4.50]);
  }

  // (B) Main 2-Story Perforated Red-Brick Jali & Sky-Blue Tower Block (u = 23.4 .. 34.0, v = -15.5 .. +4.4, Photos 1, 2, 5!)
  // Dark weathered plinth along the base
  addDark([23.0, 34.1], [0, 0.50], [-15.5, 4.46]);
  // Recessed dark interior mass behind the jali screen (creates real depth behind the perforated bricks!)
  addDark([23.8, 33.2], [0.50, 6.80], [-15.2, 3.95]);
  // Iconic 3-tier perforated terracotta red-brick jali East front wall (Photo 5 right!)
  addJali([23.75, 33.2], [0.50, 2.48], [3.95, 4.36]);  // Ground tier jali
  addWhite([23.75, 33.2], [2.48, 2.66], [3.95, 4.42]); // Thin white band
  addJali([23.75, 33.2], [2.66, 3.35], [3.95, 4.36]);  // Mid-lower jali strip
  addWhite([23.75, 33.2], [3.35, 3.88], [3.95, 4.44]); // Bold wide white central floor band
  addJali([23.75, 33.2], [3.88, 5.88], [3.95, 4.36]);  // Upper main jali tier
  addWhite([23.75, 33.2], [5.88, 6.06], [3.95, 4.42]); // Thin white upper band
  addJali([23.75, 33.2], [6.06, 6.85], [3.95, 4.36]);  // Top jali band
  // Upper Sky-Blue Clerestory Monitor + Slanted Corrugated Tin Roof (Photos 1, 2, 5!)
  addBlue([23.2, 34.0], [6.80, 8.95], [-5.2, 4.32]);
  // Slanted corrugated metal roof over the sky-blue upper hall monitor (slopes down toward North/West, Photos 1 & 2!)
  const roofLenX = 11.4, roofLenZ = 10.2;
  tinGeos.push(new THREE.BoxGeometry(roofLenX, 0.14, roofLenZ).rotateZ(-0.14).translate(28.6, 8.95, -0.45));
  // Lower rear flat roof slab (behind the clerestory)
  addGrey([18.0, 33.8], [6.65, 6.85], [-15.4, -5.0]);
  addBlue([18.0, 34.0], [6.65, 7.10], [-15.5, -15.1]);

  // (C) North Side Face facing Health Care Centre & Palm Tree (u = 34.0, Photos 1 & 2 center-left!)
  // Sky-blue front/east corner framing & columns
  addBlue([33.4, 34.12], [0, 7.15], [2.4, 4.40]);     // NE corner sky-blue column
  addBlue([33.4, 34.12], [0, 7.15], [-4.8, -3.2]);    // Mid-north sky-blue pier
  addBlue([33.4, 34.12], [6.35, 7.20], [-4.8, 4.40]); // Top sky-blue fascia
  addBlue([33.4, 34.12], [3.15, 3.65], [-3.2, 2.4]);  // Mid floor band
  // Ground-floor north side recessed doorway + collapsible gate + concrete steps with low side wall (Photos 1 & 2!)
  addGrey([33.5, 34.05], [0, 3.15], [-3.2, 2.4]);
  addDark([33.8, 34.10], [0.42, 2.80], [-2.2, -0.2]);
  for (let gz = -2.1; gz <= -0.3; gz += 0.22) addSteel([34.08, 34.13], [0.44, 2.78], [gz - 0.02, gz + 0.02]);
  for (let s = 0; s < 3; s++) addGrey([34.05, 34.35 + s * 0.28], [0, 0.42 - s * 0.14], [-3.2, 3.4]);
  addGrey([34.05, 34.95], [0, 0.72], [-3.4, -3.18]); // low side curb wall along steps
  // 2nd-floor recessed dark opening + glazed curtain window bay on North face (Photos 1 & 2!)
  addDark([33.2, 33.9], [3.65, 6.35], [-3.2, 2.4]);
  addGlass([33.85, 33.98], [3.65, 5.45], [-3.1, 2.3]);
  for (const gz of [-1.4, 0.4]) addWhite([33.94, 34.04], [3.65, 5.45], [gz - 0.04, gz + 0.04]);
  addWhite([33.94, 34.04], [4.55, 4.62], [-3.1, 2.3]);
  // West/back half of North side wall (behind palm tree in Photos 1 & 2): exposed red brick + 2 tiers of brick jali + sky-blue corner column
  addBrick([33.4, 34.08], [0.45, 6.70], [-15.5, -4.8]);
  addJali([33.92, 34.14], [1.1, 2.85], [-13.6, -6.4]);
  addJali([33.92, 34.14], [3.95, 5.85], [-13.6, -6.4]);
  addBlue([33.4, 34.14], [0, 7.10], [-15.6, -14.7]);
  addBlue([33.4, 34.14], [6.65, 7.15], [-15.6, -4.8]);

  // (D) West Side Wall facing Central Playground (v = -15.5)
  addBrick([18.0, 33.6], [0.45, 6.70], [-15.55, -15.1]);
  addJali([20.0, 32.0], [1.2, 2.8], [-15.62, -15.48]);
  addJali([20.0, 32.0], [3.9, 5.7], [-15.62, -15.48]);
  addWhite([18.0, 33.6], [3.3, 3.65], [-15.62, -15.45]);

  // =========================================================================
  // MERGE & MOUNT
  // =========================================================================
  const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, cast = true) => {
    if (!geos.length) return;
    const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    if (!merged) return;
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    root.add(m);
  };

  addMerged(brickGeos, kit.terracotta);
  addMerged(jaliGeos, makeMosqueJaliMat(aniso));
  addMerged(whiteGeos, kit.plasterWhite);
  addMerged(greyGeos, new THREE.MeshStandardMaterial({ color: 0xd4d1c8, roughness: 0.85, metalness: 0.02, envMap, envMapIntensity: 0.28 }));
  addMerged(skyBlueGeos, new THREE.MeshStandardMaterial({ color: 0x6ea6d4, roughness: 0.72, metalness: 0.04, envMap, envMapIntensity: 0.35 }));
  addMerged(darkGeos, kit.darkMetal);
  addMerged(steelGeos, kit.steel);
  addMerged(glassGeos, kit.glass, false);
  addMerged(carpetGeos, new THREE.MeshStandardMaterial({ color: 0xb6262e, roughness: 0.94, metalness: 0.0 }));
  addMerged(tinGeos, new THREE.MeshStandardMaterial({ color: 0x86929c, roughness: 0.48, metalness: 0.62, envMap, envMapIntensity: 0.85 }));

  group.add(root);
  const bushMesh = bushes.mesh();
  if (bushMesh) group.add(bushMesh);

  return group;
}
