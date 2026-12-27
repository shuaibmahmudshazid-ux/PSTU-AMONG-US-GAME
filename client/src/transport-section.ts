import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { campusEnvMap, getGatePbrKit } from './pbr.ts';
import { canvasTexture } from './textures.ts';
import { BushBatch } from './trees.ts';
import { createDetailedBus, createRustyBus } from './buses.ts';

export const TRANSPORT_IDS = new Set(['w1352842177']);
const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

/** Corrugated galvanized metal roof texture for the open bus shed. */
function corrugatedRoofTexture(): THREE.CanvasTexture {
  const t = canvasTexture(256, 256, (g) => {
    for (let x = 0; x < 256; x += 8) {
      const grad = g.createLinearGradient(x, 0, x + 8, 0);
      grad.addColorStop(0.0, '#6e767c');
      grad.addColorStop(0.4, '#aeb6bc');
      grad.addColorStop(0.7, '#7c848a');
      grad.addColorStop(1.0, '#5a6268');
      g.fillStyle = grad;
      g.fillRect(x, 0, 8, 256);
    }
    // Subtle weathering & purlin shadow bands
    g.fillStyle = '#3a342a22';
    for (let y = 0; y < 256; y += 64) g.fillRect(0, y, 256, 4);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 16);
  t.anisotropy = 4;
  return t;
}

/** Glossy red-maroon ceramic tile texture for the octagonal center tree planter (Photo 2 & 3). */
function maroonTileTexture(): THREE.CanvasTexture {
  const t = canvasTexture(256, 128, (g) => {
    g.fillStyle = '#c8bab2'; g.fillRect(0, 0, 256, 128);
    const tones = ['#7c262a', '#882b30', '#702125', '#82282d'];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 8; c++) {
        g.fillStyle = tones[(r * 5 + c * 3) % tones.length];
        g.fillRect(c * 32 + 1.5, r * 64 + 1.5, 29, 61);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

/** Builds the complete Transport Section (পরিবহন শাখা): open bus shed + 2-story building + center tree planter + parked fleet. */
export function createTransportSection(): THREE.Group {
  const group = new THREE.Group();
  const kit = getGatePbrKit();
  const envMap = campusEnvMap();
  const bushes = new BushBatch();

  const steelGeos: THREE.BufferGeometry[] = [];
  const darkGeos: THREE.BufferGeometry[] = [];
  const lightGeos: THREE.BufferGeometry[] = [];
  const whiteGeos: THREE.BufferGeometry[] = [];
  const glassGeos: THREE.BufferGeometry[] = [];
  const colorPos: number[] = [];
  const colorRgb: number[] = [];

  const pushColor = (g: THREE.BufferGeometry, hex: number, m?: THREE.Matrix4) => {
    const flat = (g.index ? g.toNonIndexed() : g);
    if (m) flat.applyMatrix4(m);
    const p = flat.attributes.position, c = new THREE.Color(hex);
    for (let i = 0; i < p.count; i++) {
      colorPos.push(p.getX(i), p.getY(i), p.getZ(i));
      colorRgb.push(c.r, c.g, c.b);
    }
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, z);

  // =========================================================================
  // 1. OPEN CORRUGATED-TIN BUS SHED — EAST SIDE OF YARD (facing WEST into courtyard, matching Photo 1!)
  // =========================================================================
  const shedM = new THREE.Matrix4().makeRotationY(Math.PI + 0.08).setPosition(-341.8, 0, 75.2);
  const sW = 9.2, sL = 25.4, sH = 4.25;

  // Sloped corrugated tin roof (slightly higher on east entrance side, sloping down west)
  const roofGeo = new THREE.BoxGeometry(sW, 0.08, sL).rotateZ(-0.07).translate(0.2, sH, 0).applyMatrix4(shedM);
  const roofTex = corrugatedRoofTexture();
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex, bumpMap: roofTex, bumpScale: 0.05,
    roughness: 0.45, metalness: 0.55, envMap, envMapIntensity: 0.85,
  });
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.castShadow = roofMesh.receiveShadow = true;
  group.add(roofMesh);

  // Steel pipe columns & roof trusses (3 rows x 6 bays)
  for (let i = 0; i <= 5; i++) {
    const z = -sL / 2 + 0.6 + (i * (sL - 1.2)) / 5;
    for (const [x, h] of [[-sW / 2 + 0.4, sH - 0.3], [0, sH], [sW / 2 - 0.3, sH + 0.25]] as const) {
      steelGeos.push(new THREE.CylinderGeometry(0.065, 0.075, h, 8).translate(x, h / 2, z).applyMatrix4(shedM));
    }
    // Cross truss bar
    steelGeos.push(box(sW - 0.4, 0.12, 0.08, 0.1, sH - 0.12, z).rotateZ(-0.07).applyMatrix4(shedM));
  }
  for (const x of [-sW / 2 + 0.4, 0, sW / 2 - 0.3]) {
    steelGeos.push(box(0.08, 0.12, sL - 0.6, x, sH - 0.08 + x * 0.06, 0).applyMatrix4(shedM));
  }

  // Two warm glowing yard flood/street lamps along the front edge of the bus shed (Photo 1!)
  for (const z of [-6.8, 7.2]) {
    steelGeos.push(new THREE.CylinderGeometry(0.045, 0.055, 3.85, 8).translate(sW / 2 + 0.35, 1.925, z).applyMatrix4(shedM));
    lightGeos.push(new THREE.SphereGeometry(0.14, 10, 8).translate(sW / 2 + 0.45, 3.88, z).applyMatrix4(shedM));
  }

  // Parked full-detail PSTU buses inside the bus shed facing west (+x in shed local frame, Photo 1!)
  const shedGroup = new THREE.Group();
  shedGroup.position.set(-341.8, 0, 75.2);
  shedGroup.rotation.y = Math.PI + 0.08;

  const fleet: { z: number; type: 'bus' | 'minibus' | 'van'; idx: number }[] = [
    { z: -9.9, type: 'bus', idx: 0 },
    { z: -6.2, type: 'bus', idx: 1 },
    { z: -2.5, type: 'minibus', idx: 2 },
    { z: 1.1, type: 'bus', idx: 3 },
    { z: 4.8, type: 'bus', idx: 4 },
    { z: 8.0, type: 'van', idx: 0 },
    { z: 10.8, type: 'bus', idx: 0 },
  ];
  const xFront = sW / 2 - 0.55;
  for (const v of fleet) {
    if (v.type === 'van') {
      const len = 4.9, w = 1.78, h = 2.05, xc = xFront - len / 2;
      pushColor(box(len, h - 0.35, w, xc, 0.35 + (h - 0.35) / 2, v.z), 0xdbe0e4, shedM);
      glassGeos.push(box(0.06, 0.72, w - 0.22, xFront + 0.01, 1.42, v.z).applyMatrix4(shedM));
      glassGeos.push(box(len - 0.6, 0.62, w + 0.04, xc, 1.42, v.z).applyMatrix4(shedM));
      for (const wx of [xc - len * 0.32, xc + len * 0.30]) {
        for (const s of [-1, 1]) {
          darkGeos.push(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 12).rotateX(Math.PI / 2).translate(wx, 0.36, v.z + s * (w / 2 - 0.1)).applyMatrix4(shedM));
        }
      }
    } else {
      const isMini = v.type === 'minibus';
      const sx = isMini ? 0.86 : 0.96, sy = isMini ? 0.88 : 1.0, sz = isMini ? 0.72 : 0.88;
      const bus = createDetailedBus(v.idx, sx, sy, sz);
      // Bus local +z is front; rotate +PI/2 so front faces +x in shed local space (WEST into courtyard!)
      bus.rotation.y = Math.PI / 2;
      bus.position.set(xFront - (9.4 * sz) / 2, 0, v.z);
      shedGroup.add(bus);
    }
  }
  group.add(shedGroup);

  // =========================================================================
  // 2. 2-STORY WHITE TRANSPORTATION BUILDING (w1352842177, center [-360.6, 99])
  // =========================================================================
  const bAngle = -Math.atan2(93.9 - 90.0, -346.9 - (-372.1)); // +x along north facade east, -z north (facing courtyard!)
  const bM = new THREE.Matrix4().makeRotationY(bAngle).setPosition(-360.6, 0, 99.0);
  const bW = 25.5, bD = 14.3, bH = 6.8;

  // Main 2-story crisp white concrete body + floor slab overhang + roof parapet
  whiteGeos.push(
    box(bW, bH, bD, 0, bH / 2, 0).applyMatrix4(bM),
    box(bW + 0.5, 0.28, bD + 0.6, 0, 3.35, 0).applyMatrix4(bM),
    box(bW + 0.4, 0.45, bD + 0.4, 0, bH + 0.22, 0).applyMatrix4(bM),
  );

  // North courtyard facade (-z): ground-floor garage rolling shutters + upper-floor barred windows (Photo 2 & 3!)
  const nz = -bD / 2;
  for (let i = 0; i < 10; i++) {
    const ux = -bW / 2 + 1.6 + i * 2.45;
    // Upper floor recessed window + white vertical grille bars
    glassGeos.push(box(1.45, 1.55, 0.14, ux, 4.95, nz - 0.04).applyMatrix4(bM));
    for (const gx of [-0.45, 0, 0.45]) {
      steelGeos.push(box(0.035, 1.55, 0.06, ux + gx, 4.95, nz - 0.11).applyMatrix4(bM));
    }
    steelGeos.push(box(1.48, 0.04, 0.06, ux, 4.95, nz - 0.11).applyMatrix4(bM));
  }
  // Ground floor garage shutter bays
  for (let i = 0; i < 6; i++) {
    const ux = -bW / 2 + 2.4 + i * 4.1;
    darkGeos.push(box(3.1, 2.85, 0.16, ux, 1.45, nz - 0.03).applyMatrix4(bM));
  }
  // Bangla signboard "পরিবহন শাখা" on the building fascia
  const deptSignTex = canvasTexture(512, 110, (g) => {
    g.fillStyle = '#18588c'; g.fillRect(0, 0, 512, 110);
    g.strokeStyle = '#f2f2ee'; g.lineWidth = 6; g.strokeRect(5, 5, 502, 100);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 54px ${BANGLA}`;
    g.fillText('পরিবহন শাখা · পবিপ্রবি', 256, 58);
  });
  const deptSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 1.1).rotateY(Math.PI).translate(0, 3.65, nz - 0.34),
    new THREE.MeshStandardMaterial({ map: deptSignTex, roughness: 0.35, metalness: 0.1 }),
  );
  deptSign.applyMatrix4(bM);
  group.add(deptSign);

  // Parked vehicles in the courtyard: 2 full-detail OLD RUSTY buses placed forward in the green-circled zone (car removed!)
  const rustyGroup = new THREE.Group();
  rustyGroup.position.set(-360.6, 0, 99.0);
  rustyGroup.rotation.y = bAngle;
  for (const [bx, idx] of [[-0.4, 0], [-3.8, 1]] as const) {
    const oldBus = createRustyBus(idx, 0.96, 0.98, 0.84);
    // Nose facing south (+z) toward Transportation Building so the rusty rear ends face north into the yard
    oldBus.position.set(bx, 0, nz - 11.4);
    rustyGroup.add(oldBus);
  }
  group.add(rustyGroup);

  // Rustic red-brown slatted cargo pickup truck on the far right / west (Photo 2 & 3!)
  {
    const tx = -8.4, tz = nz - 3.6;
    pushColor(box(1.95, 0.88, 3.2, tx, 0.92, tz - 0.55), 0x7c3c34, bM); // slatted cargo bed
    pushColor(box(1.88, 1.25, 1.75, tx, 1.15, tz + 1.9), 0x2c343e, bM); // cab
    glassGeos.push(box(1.74, 0.58, 0.06, tx, 1.44, tz + 2.78).applyMatrix4(bM));
    for (const wz of [tz - 1.3, tz + 1.6]) for (const s of [-1, 1]) {
      darkGeos.push(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 12).rotateZ(Math.PI / 2).translate(tx + s * 0.90, 0.38, wz).applyMatrix4(bM));
    }
  }

  // =========================================================================
  // 3. ICONIC CENTER OCTAGONAL RED-TILE PLANTER & LIMEWASHED TREE (moved forward to red circle!)
  // =========================================================================
  const px = -354.0, pz = 74.2;
  const planterMat = new THREE.MeshStandardMaterial({
    map: maroonTileTexture(), roughness: 0.38, metalness: 0.08, envMap, envMapIntensity: 0.65,
  });
  const octBase = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.30, 0.58, 8).translate(px, 0.29, pz), planterMat);
  const octCoping = new THREE.Mesh(new THREE.CylinderGeometry(2.34, 2.34, 0.07, 8).translate(px, 0.61, pz), kit.concrete);
  const octSoil = new THREE.Mesh(
    new THREE.CylinderGeometry(1.95, 1.95, 0.06, 8).translate(px, 0.60, pz),
    new THREE.MeshStandardMaterial({ color: 0x4c6830, roughness: 0.92 }),
  );
  octBase.castShadow = octBase.receiveShadow = true;
  group.add(octBase, octCoping, octSoil);

  // Limewashed trunk + red ring + lush realistic leaf-card canopy growing from the octagonal planter!
  pushColor(new THREE.CylinderGeometry(0.18, 0.22, 1.15, 8).translate(px, 1.18, pz), 0xf0eee8);
  pushColor(new THREE.CylinderGeometry(0.185, 0.185, 0.22, 8).translate(px, 1.85, pz), 0xc82a24);
  pushColor(new THREE.CylinderGeometry(0.14, 0.18, 1.1, 8).translate(px, 2.50, pz), 0x5c4330);
  bushes.bush(px, 4.4, pz, 2.25, 0x3b7c2c, 12);
  bushes.bush(px + 1.35, 3.85, pz + 0.6, 1.55, 0x4a8a32, 7);
  bushes.bush(px - 1.3, 3.95, pz - 0.55, 1.55, 0x347228, 7);
  bushes.bush(px + 0.2, 4.1, pz - 1.35, 1.45, 0x428230, 6);

  // Merge all batches into minimal draw calls
  const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, cast = true) => {
    if (!geos.length) return;
    const m = new THREE.Mesh(mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false), mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
  };
  addMerged(steelGeos, kit.steel);
  addMerged(darkGeos, kit.darkMetal);
  addMerged(lightGeos, kit.warmLight, false);
  addMerged(whiteGeos, kit.plasterWhite);
  addMerged(glassGeos, kit.glass, false);

  if (colorPos.length) {
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(colorPos, 3));
    cg.setAttribute('color', new THREE.Float32BufferAttribute(colorRgb, 3));
    cg.computeVertexNormals();
    const cm = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.42, metalness: 0.18, envMap, envMapIntensity: 0.7,
    }));
    cm.castShadow = cm.receiveShadow = true;
    group.add(cm);
  }
  const bushMesh = bushes.mesh();
  if (bushMesh) group.add(bushMesh);

  return group;
}
