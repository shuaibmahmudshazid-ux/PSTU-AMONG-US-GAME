import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Pt } from '../../shared/map.ts';
import { CANOPY, FRONT, LIBRARY_TOP, onLibrary } from '../../shared/library.ts';
import { campusEnvMap, getGatePbrKit, getGlassSurfaceMaps, heightToNormal } from './pbr.ts';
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

/** Warm tan/light-terracotta slim horizontal ceramic brick tiles matching CSIT & Central Library (Street View Apr 2023). */
function makeTanTileMat(aniso: number, hex = '#c28458'): THREE.MeshStandardMaterial {
  const hCanvas = document.createElement('canvas');
  hCanvas.width = 512; hCanvas.height = 512;
  const hg = hCanvas.getContext('2d')!;
  const base = new THREE.Color(hex);
  const br = Math.round(base.r * 255), bg = Math.round(base.g * 255), bb = Math.round(base.b * 255);
  let seed = 617;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const map = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#a8927c'; g.fillRect(0, 0, 512, 512);
    hg.fillStyle = '#505050'; hg.fillRect(0, 0, 512, 512);
    const rows = 24, cols = 8, rh = 512 / rows, cw = 512 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const t = (rnd() - 0.5) * 18;
        g.fillStyle = `rgb(${Math.min(255, Math.max(0, br + t))},${Math.min(255, Math.max(0, bg + t * 0.85))},${Math.min(255, Math.max(0, bb + t * 0.7))})`;
        g.fillRect(c * cw + off + 1.5, r * rh + 1.5, cw - 3, rh - 3);
        hg.fillStyle = '#d4d4d4';
        hg.fillRect(c * cw + off + 1.5, r * rh + 1.5, cw - 3, rh - 3);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = aniso;
  const normalMap = heightToNormal(hCanvas, 1.8);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.anisotropy = aniso;
  return new THREE.MeshStandardMaterial({
    map, normalMap, normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.72, metalness: 0.04, envMap: campusEnvMap(), envMapIntensity: 0.35,
  });
}

/** Raised 3D-look metallic/white uppercase faculty wall lettering mounted cleanly directly onto an angled brick wall. */
function makeWallLetters(
  lines: string[],
  width: number,
  height: number,
  at: Pt,
  y: number,
  out: Pt,
  silver = false,
): THREE.Mesh {
  const tex = canvasTexture(1024, Math.round((1024 * height) / width), (g) => {
    const H = g.canvas.height;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const fontSize = lines.length > 1 ? Math.round(H * 0.36) : Math.round(H * 0.62);
    g.font = `800 ${fontSize}px Arial, sans-serif`;
    const maxW = 970;
    const scale = Math.min(1, ...lines.map((l) => maxW / Math.max(1, g.measureText(l).width)));
    g.font = `800 ${Math.round(fontSize * scale)}px Arial, sans-serif`;
    lines.forEach((line, i) => {
      const ly = lines.length > 1 ? H * (i === 0 ? 0.30 : 0.72) : H * 0.52;
      // Crisp dark cast drop shadow behind raised letters
      g.fillStyle = 'rgba(28, 18, 12, 0.78)';
      g.fillText(line, 517, ly + 5);
      const grad = g.createLinearGradient(0, ly - fontSize * 0.4, 0, ly + fontSize * 0.4);
      if (silver) {
        grad.addColorStop(0, '#f2f5f8');
        grad.addColorStop(0.5, '#c4ccd4');
        grad.addColorStop(1, '#7c848c');
      } else {
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.65, '#eceee8');
        grad.addColorStop(1, '#c6c9c2');
      }
      g.fillStyle = grad;
      g.fillText(line, 512, ly);
    });
  });
  const mat = new THREE.MeshStandardMaterial({
    map: tex, transparent: true, alphaTest: 0.12,
    roughness: silver ? 0.24 : 0.36, metalness: silver ? 0.76 : 0.18,
    envMap: campusEnvMap(), envMapIntensity: silver ? 1.3 : 0.6,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.position.set(at[0] + out[0] * 0.08, y, at[1] + out[1] * 0.08);
  mesh.rotation.y = Math.atan2(out[0], out[1]);
  return mesh;
}

/**
 * Street-View-accurate upgrades for ALL buildings along the EAST (right) side of University Road
 * from Central Mosque north to Central Library:
 * 1. Faculty of Fisheries & Nutrition and Food Science (exact facade lettering + tan-brick curved canopy + Hilsa emblem).
 * 2. Faculty of BBA & CSE (exact 2-line CSE + 1-line BBA angled-prow lettering + 1-story grey covered walkway to CSIT).
 * 3. Exact 4-story CSIT Building front facade (black circuit mural wall, glossy off-white marble-tiled portico, mustard-yellow
 *    collapsible gates, 2nd-floor solid brick + right window, 3rd/4th-floor 1-2-1 grilled windows + sunshades, "CSIT" plaque,
 *    and hexagonal maroon ceramic-tiled tree-bench planters).
 * 4. Central Library (butterfly upward-sloping brick parapet wings, chrome "CENTRAL LIBRARY" letters, "WELCOME TO CENTRAL LIBRARY"
 *    doorway sign, and Kazi Nazrul Islam + 7th March murals).
 */
export function createEastSideFaculties(maxAnisotropy = 8): THREE.Group {
  const aniso = Math.min(8, maxAnisotropy);
  const group = new THREE.Group();
  const kit = getGatePbrKit(aniso);
  const envMap = campusEnvMap();
  const bushes = new BushBatch();
  const tanBrickMat = makeTanTileMat(aniso, '#c28458');
  const libBrickMat = makeTanTileMat(aniso, '#c88d5c');

  const tanGeos: THREE.BufferGeometry[] = [];
  const whiteGeos: THREE.BufferGeometry[] = [];
  const marbleGeos: THREE.BufferGeometry[] = [];
  const greyGeos: THREE.BufferGeometry[] = [];
  const darkGeos: THREE.BufferGeometry[] = [];
  const glassGeos: THREE.BufferGeometry[] = [];
  const yellowGateGeos: THREE.BufferGeometry[] = [];
  const steelGeos: THREE.BufferGeometry[] = [];
  const maroonTileGeos: THREE.BufferGeometry[] = [];
  const worldTrunkGeos: THREE.BufferGeometry[] = [];
  const potRedGeos: THREE.BufferGeometry[] = [];
  const potYellowGeos: THREE.BufferGeometry[] = [];
  const potGreenGeos: THREE.BufferGeometry[] = [];

  // Helper: red-yellow-green ringed round concrete planter (signature PSTU east-roadside pot seen everywhere in Street View!)
  const addRingedPot = (x: number, z: number, bushColor = 0x3b7a2c) => {
    potRedGeos.push(new THREE.CylinderGeometry(0.32, 0.20, 0.28, 14).translate(x, 0.14, z));
    potYellowGeos.push(new THREE.CylinderGeometry(0.42, 0.32, 0.14, 14).translate(x, 0.35, z));
    potGreenGeos.push(new THREE.CylinderGeometry(0.47, 0.42, 0.13, 14).translate(x, 0.485, z));
    potRedGeos.push(new THREE.CylinderGeometry(0.50, 0.47, 0.10, 14).translate(x, 0.60, z));
    bushes.bush(x, 0.96, z, 0.48, bushColor, 5);
  };

  // =========================================================================
  // 1. FACULTY OF FISHERIES & NUTRITION AND FOOD SCIENCE (w1111267931)
  //    Exact verbatim lettering on south projecting angled face ([-188.26, 0.11] -> [-191.62, -5.27])
  // =========================================================================
  {
    const mid: Pt = [-189.94, -2.58], out: Pt = [-0.848, 0.530];
    // Upper line (between 3rd & 4th floors): FACULTY OF NUTRITION AND FOOD SCIENCE
    group.add(makeWallLetters(['FACULTY OF NUTRITION AND FOOD SCIENCE'], 5.8, 0.46, mid, 9.75, out, false));
    // Lower line (between Ground & 2nd floors): FACULTY OF FISHERIES
    group.add(makeWallLetters(['FACULTY OF FISHERIES'], 5.2, 0.46, mid, 3.55, out, true));
    // Tan-brick curved canopy over main recessed entrance + silver letters + chrome Hilsa fish with red lettering
    const canopyMesh = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, 0.62, 36).translate(-188.4, 3.32, -10.9), tanBrickMat);
    canopyMesh.castShadow = canopyMesh.receiveShadow = true;
    group.add(canopyMesh);
    const fishArcTex = canvasTexture(1024, 140, (g) => {
      g.clearRect(0, 0, 1024, 140);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '800 54px Arial, sans-serif';
      g.fillStyle = 'rgba(26, 16, 10, 0.8)'; g.fillText('FACULTY OF FISHERIES AND NFS', 516, 75);
      const silver = g.createLinearGradient(0, 40, 0, 105);
      silver.addColorStop(0, '#f4f7fa'); silver.addColorStop(0.5, '#c6ced6'); silver.addColorStop(1, '#848d96');
      g.fillStyle = silver; g.fillText('FACULTY OF FISHERIES AND NFS', 512, 71);
    });
    const arcMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(3.19, 3.19, 0.56, 32, 1, true, -Math.PI * 0.92, Math.PI * 0.84).translate(-188.4, 3.32, -10.9),
      new THREE.MeshStandardMaterial({ map: fishArcTex, transparent: true, alphaTest: 0.1, roughness: 0.25, metalness: 0.72, envMap }),
    );
    group.add(arcMesh);
    // Gleaming silver Hilsa statue atop curved canopy (with small red sign strip across body)
    const hilsa = new THREE.Group();
    hilsa.position.set(-190.9, 4.35, -10.9);
    hilsa.add(
      new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12).scale(0.16, 0.36, 1.32), kit.steel),
      new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.72, 4).scale(0.22, 1, 1).rotateX(Math.PI / 2).translate(0, 0, -1.40), kit.steel),
      new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.42, 4).scale(0.25, 1, 1.3).rotateX(-0.35).translate(0, 0.36, -0.1), kit.steel),
      new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.65, 8).translate(0, -0.45, 0), kit.darkMetal),
    );
    group.add(hilsa);
    // Red-yellow-green ringed pots near SW corner & north courtyard edge
    addRingedPot(-190.6, 1.4, 0x3b7a2c);
    addRingedPot(-189.4, -22.2, 0x357428);
    addRingedPot(-188.8, -31.8, 0x357428);
  }

  // =========================================================================
  // 2. FACULTY OF BUSINESS ADMINISTRATION (BBA) & FACULTY OF CSE (South V-prow of w1064494827)
  //    Exact verbatim lettering on SW angled prow face ([-185.66, -33.85] -> [-187.73, -40.82])
  // =========================================================================
  {
    const mid: Pt = [-186.70, -37.34], out: Pt = [-0.958, 0.285];
    // Upper 2 centered lines (between 3rd & 4th floors): FACULTY OF COMPUTER SCIENCE / AND ENGINEERING
    group.add(makeWallLetters(['FACULTY OF COMPUTER SCIENCE', 'AND ENGINEERING'], 6.3, 0.92, mid, 9.75, out, false));
    // Lower line (between Ground & 2nd floors): FACULTY OF BUSINESS ADMINISTRATION
    group.add(makeWallLetters(['FACULTY OF BUSINESS ADMINISTRATION'], 6.4, 0.44, mid, 3.55, out, true));
    addRingedPot(-189.6, -42.5, 0x3b7c2c);
  }

  // =========================================================================
  // 3. EXACT 4-STORY CSIT BUILDING FRONT FACADE + COVERED WALKWAY + MARBLE PORCH (North wing of w1064494827)
  //    Matches recording_3.mp4 frames 01:08, 01:40, 03:56 verbatim!
  //    West front face: x = -179.7, z = -72.4 .. -55.2 (17.2m wide), 4 floors (12.8m) + overhanging roof fascia (13.6m)
  // =========================================================================
  {
    const csit = new THREE.Group();
    // Anchor at midpoint of CSIT west front wall ([-179.70, -63.82]), +z = WEST (outward toward road), +x = SOUTH, -x = NORTH!
    csit.position.set(-179.70, 0, -63.82);
    csit.rotation.y = Math.atan2(-0.9998, 0.0175);

    const addTan = (x: Range, y: Range, z: Range) => tanGeos.push(uvBox(x, y, z, 1.8, 1.4));
    const addWhite = (x: Range, y: Range, z: Range) => whiteGeos.push(uvBox(x, y, z, 2.0, 2.0));
    const addMarble = (x: Range, y: Range, z: Range) => marbleGeos.push(uvBox(x, y, z, 1.4, 1.4));
    const addGrey = (x: Range, y: Range, z: Range) => greyGeos.push(uvBox(x, y, z, 2.0, 2.0));
    const addDark = (x: Range, y: Range, z: Range) => darkGeos.push(boxGeo(x, y, z));
    const addGlass = (x: Range, y: Range, z: Range) => glassGeos.push(boxGeo(x, y, z));
    const addYellowGate = (x: Range, y: Range, z: Range) => yellowGateGeos.push(boxGeo(x, y, z));
    const addSteel = (x: Range, y: Range, z: Range) => steelGeos.push(boxGeo(x, y, z));

    // Clean warm tan-terracotta brick facade cladding covering CSIT's 4-story front wall (x = -8.6 .. +8.6, y = 0..12.8)
    // Covers generic building facade cleanly with 0.14m forward relief so exact window layout (blank 2nd floor + 1-2-1 upper floors!) renders cleanly!
    addTan([-8.65, 8.65], [0.42, 12.80], [-0.15, 0.18]);
    addDark([-8.70, 8.70], [0, 0.42], [-0.15, 0.22]); // black ground plinth
    // Thick flat projecting off-white/light-grey concrete roof overhang fascia (y = 12.75 .. 13.65, overhangs 0.55m!)
    addWhite([-9.10, 9.10], [12.75, 13.62], [-0.30, 0.72]);

    // --- GROUND FLOOR (left/north half x = -8.6 .. -0.4): MATTE BLACK CIRCUIT / WAVEFORM MURAL WALL (recording_3.mp4 03:56!) ---
    const blackMuralTex = canvasTexture(512, 256, (g) => {
      g.fillStyle = '#141618'; g.fillRect(0, 0, 512, 256);
      // White dotted concentric semicircle arcs
      g.strokeStyle = 'rgba(236, 238, 240, 0.65)'; g.lineWidth = 2.5; g.setLineDash([4, 7]);
      for (const r of [56, 86, 118, 152]) {
        g.beginPath(); g.arc(248, 134, r, 0, Math.PI * 2); g.stroke();
      }
      g.setLineDash([]);
      // Horizontal white waveform / circuit line across mural
      g.strokeStyle = '#e8eaec'; g.lineWidth = 3;
      g.beginPath();
      g.moveTo(16, 134); g.lineTo(118, 134); g.lineTo(132, 92); g.lineTo(148, 174); g.lineTo(164, 134);
      g.lineTo(340, 134); g.lineTo(360, 102); g.lineTo(378, 166); g.lineTo(396, 134); g.lineTo(496, 134);
      g.stroke();
      // Central red-and-white angular 3D geometric CSE/CSIT monogram emblem
      g.fillStyle = '#c9242c';
      g.beginPath(); g.moveTo(212, 86); g.lineTo(286, 86); g.lineTo(266, 182); g.lineTo(192, 182); g.closePath(); g.fill();
      g.strokeStyle = '#f8f9fa'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(266, 104); g.lineTo(222, 104); g.lineTo(212, 164); g.lineTo(256, 164); g.stroke();
      g.beginPath(); g.moveTo(244, 122); g.lineTo(278, 122); g.moveTo(261, 122); g.lineTo(253, 164); g.stroke();
    });
    const muralMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 2.85).translate(-4.7, 1.85, 0.21),
      new THREE.MeshStandardMaterial({ map: blackMuralTex, roughness: 0.88 }),
    );
    csit.add(muralMesh);
    // Small white marble inauguration plaque on tan brick strip just north of porch
    addWhite([-0.92, -0.32], [1.45, 2.15], [0.18, 0.24]);

    // --- PROJECTING OFF-WHITE MARBLE-TILED ENTRANCE PORCH (x = -0.3 .. +9.8, projecting 3.4m west, recording_3.mp4 01:08 & 03:56!) ---
    // Clean tiled portico fascia beam (NO building name text on canopy!) with 7 glossy vertical panel divisions
    addMarble([-0.3, 9.8], [3.12, 4.10], [0.10, 3.45]);
    for (let px = -0.3; px <= 9.8; px += 1.44) {
      addDark([px - 0.015, px + 0.015], [3.12, 4.10], [3.44, 3.47]); // crisp vertical porcelain tile joints
    }
    addWhite([-0.26, 9.76], [3.05, 3.13], [0.15, 3.40]); // smooth white soffit ceiling
    // 3 square off-white marble-tiled front columns + dark plinth bases
    for (const cx of [-0.05, 4.75, 9.55]) {
      addDark([cx - 0.28, cx + 0.28], [0, 0.44], [2.92, 3.46]);
      addMarble([cx - 0.26, cx + 0.26], [0.44, 3.12], [2.94, 3.44]);
    }
    // Raised entrance floor pad & wide concrete forecourt plaza
    addGrey([-0.3, 9.8], [0, 0.22], [0.15, 3.50]);
    addGrey([-0.6, 10.2], [0, 0.05], [3.50, 10.8]); // concrete entrance plaza to University Road
    // Two wide side-by-side recessed entrances behind the porch with MUSTARD-YELLOW painted metal collapsible scissor gates (01:08 & 03:56!)
    for (const [gx0, gx1] of [[0.45, 4.25], [5.25, 9.05]] as const) {
      addDark([gx0, gx1], [0.22, 2.95], [0.05, 0.22]);
      for (let bx = gx0 + 0.12; bx <= gx1 - 0.10; bx += 0.22) addYellowGate([bx - 0.025, bx + 0.025], [0.22, 2.94], [0.22, 0.28]);
      for (const gy of [0.95, 1.75, 2.50]) addYellowGate([gx0 + 0.04, gx1 - 0.04], [gy, gy + 0.045], [0.22, 0.28]);
    }

    // --- 1-STORY LIGHT-GREY COVERED WALKWAY connecting CSIT porch south (+x) to BBA/CSE north flank (x = 9.8 .. 17.8, 00:44 & 01:08!) ---
    addGrey([9.6, 18.0], [3.10, 3.92], [0.10, 3.40]); // flat grey roof & parapet beam
    for (const cx of [12.3, 15.1, 17.7]) addGrey([cx - 0.22, cx + 0.22], [0, 3.12], [2.95, 3.38]); // 3 wide rectangular openings
    addGrey([9.6, 18.0], [0, 0.22], [0.10, 3.40]); // floor deck

    // --- 2ND FLOOR (y = 3.4..6.4): BLANK TAN BRICK ON LEFT 2/3 + 1 WIDE GRILLED WINDOW ON FAR RIGHT + WHITE SUNSHADES (01:08 & 03:56!) ---
    addWhite([-8.65, 3.10], [6.22, 6.38], [0.16, 0.68]); // long continuous white concrete sunshade ledge across left 2/3
    // Single wide grilled window on far right/south above porch (x = 4.6 .. 7.8)
    addDark([4.6, 7.8], [4.35, 6.08], [0.14, 0.22]);
    addGlass([4.68, 7.72], [4.42, 6.02], [0.18, 0.24]);
    for (let gy = 4.60; gy <= 5.90; gy += 0.20) addSteel([4.68, 7.72], [gy, gy + 0.02], [0.24, 0.27]);
    addWhite([4.35, 8.05], [6.08, 6.24], [0.16, 0.68]); // short white sunshade above right window

    // --- 3RD & 4TH FLOORS (y = 6.4..12.8): ASYMMETRIC "1 (LEFT) — 2 (CENTER) — 1 (RIGHT)" VERTICAL GRILLED WINDOWS + SUNSHADES (01:08 & 03:56!) ---
    const winPairs: [number, number][] = [
      [-6.85, -5.05], // 1 (left/north)
      [-2.05, -0.35], // center-left
      [0.35, 2.05],   // center-right
      [5.15, 6.95],   // 1 (right/south)
    ];
    for (const y0 of [6.4, 9.6]) {
      // Long continuous white concrete sunshade over the left 3 windows + short white sunshade over far-right window
      addWhite([-8.10, 2.95], [y0 + 2.66, y0 + 2.82], [0.16, 0.72]);
      addWhite([4.45, 7.85], [y0 + 2.66, y0 + 2.82], [0.16, 0.72]);
      for (const [wx0, wx1] of winPairs) {
        addWhite([wx0 - 0.08, wx1 + 0.08], [y0 + 0.78, y0 + 2.66], [0.15, 0.22]);
        addGlass([wx0, wx1], [y0 + 0.86, y0 + 2.58], [0.18, 0.24]);
        addWhite([(wx0 + wx1) / 2 - 0.03, (wx0 + wx1) / 2 + 0.03], [y0 + 0.86, y0 + 2.58], [0.23, 0.27]);
        for (let gy = y0 + 1.04; gy <= y0 + 2.48; gy += 0.22) addSteel([wx0, wx1], [gy, gy + 0.02], [0.25, 0.28]);
      }
    }

    // --- CRISP "CSIT" DARK PLAQUE WITH BOLD WHITE LETTERS centered directly below 3rd-floor middle pair of windows (03:56!) ---
    const csitPlaqueTex = canvasTexture(512, 160, (g) => {
      g.fillStyle = '#182436'; g.fillRect(0, 0, 512, 160);
      g.strokeStyle = '#d8dce0'; g.lineWidth = 8; g.strokeRect(4, 4, 504, 152);
      g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 108px Arial, sans-serif';
      g.fillText('CSIT', 256, 86);
    });
    csit.add(new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 0.66).translate(0.0, 6.76, 0.24),
      new THREE.MeshStandardMaterial({ map: csitPlaqueTex, roughness: 0.35 }),
    ));

    // Merge CSIT local geometries into `csit` group
    const mountCsit = (geos: THREE.BufferGeometry[], mat: THREE.Material, cast = true) => {
      if (!geos.length) return;
      const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
      if (!merged) return;
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = cast; m.receiveShadow = true;
      csit.add(m);
    };
    const glassMaps = getGlassSurfaceMaps();
    const csitGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x243038, roughness: 0.14, roughnessMap: glassMaps.roughnessMap, normalMap: glassMaps.normalMap,
      normalScale: new THREE.Vector2(0.08, 0.08), metalness: 0.34, clearcoat: 0.85, envMap, envMapIntensity: 1.4,
    });
    csitGlassMat.userData.noAutoNoise = true;
    mountCsit(tanGeos, tanBrickMat);
    mountCsit(whiteGeos, kit.plasterWhite);
    mountCsit(marbleGeos, new THREE.MeshStandardMaterial({ color: 0xebe9e2, roughness: 0.22, metalness: 0.08, envMap, envMapIntensity: 0.85 }));
    mountCsit(greyGeos, new THREE.MeshStandardMaterial({ color: 0xd0d2d0, roughness: 0.84, metalness: 0.02 }));
    mountCsit(darkGeos, kit.darkMetal);
    mountCsit(glassGeos, csitGlassMat, false);
    mountCsit(yellowGateGeos, new THREE.MeshStandardMaterial({ color: 0xc8a438, roughness: 0.45, metalness: 0.55, envMap, envMapIntensity: 0.8 }));
    mountCsit(steelGeos, kit.steel);

    group.add(csit);

    // --- HEXAGONAL MAROON CERAMIC-TILED TREE-BENCH PLANTERS BETWEEN CSIT & CENTRAL LIBRARY (01:40, 02:16, User Photo 1!) ---
    const addHexBench = (x: number, z: number, r: number, twoTier: boolean) => {
      maroonTileGeos.push(new THREE.CylinderGeometry(r, r + 0.06, 0.52, 6).translate(x, 0.26, z));
      if (twoTier) maroonTileGeos.push(new THREE.CylinderGeometry(r * 0.68, r * 0.72, 0.42, 6).translate(x, 0.72, z));
      // Lush spreading dome shade tree centered in the hexagonal planter
      worldTrunkGeos.push(new THREE.CylinderGeometry(0.18, 0.24, 2.4, 8).translate(x, 1.4, z));
      bushes.bush(x, 3.3, z, r * 1.15, 0x2f6d24, 7);
      bushes.bush(x - 0.8, 2.9, z + 0.7, r * 0.82, 0x3b7d2c, 5);
      bushes.bush(x + 0.8, 3.0, z - 0.6, r * 0.85, 0x2a6420, 5);
    };
    addHexBench(-184.0, -68.2, 2.15, true);  // 2-tiered maroon tiled tree-bench right north of CSIT
    addHexBench(-182.8, -74.6, 2.05, false); // single-tiered maroon tiled tree-bench south of Central Library
    addRingedPot(-185.6, -66.8, 0x3b7a2c);
    addRingedPot(-184.5, -77.5, 0x3b7a2c);
  }

  // =========================================================================
  // 4. CENTRAL LIBRARY UPGRADES (w367264590 — 02:16, 03:20 & User Photo 1!)
  //    - Upward-sloping butterfly open-book brick parapet wings
  //    - Gleaming chrome/silver 3D "CENTRAL LIBRARY" canopy letters (replacing dark flat text)
  //    - 2-line "WELCOME TO / CENTRAL LIBRARY" doorway plaque
  //    - Kazi Nazrul Islam (north/left wing) & 7th March Bangabandhu (south/right wing) brick murals
  // =========================================================================
  {
    // Upward-sloping butterfly brick parapet wedges atop the left & right splayed front wings (FRONT[1]..[2] and FRONT[7]..[8])
    const addSlopeWing = (aUV: Pt, bUV: Pt, hA: number, hB: number) => {
      const a = onLibrary(aUV), b = onLibrary(bUV);
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      const s = new THREE.Shape();
      s.moveTo(0, 0); s.lineTo(len, 0); s.lineTo(len, hB); s.lineTo(0, hA); s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.42, bevelEnabled: false });
      geo.translate(0, LIBRARY_TOP - 0.05, -0.21);
      geo.rotateY(Math.atan2(-dz, dx));
      geo.translate(a[0], 0, a[1]);
      const m = new THREE.Mesh(geo, libBrickMat);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    };
    // Left (North) splayed wing rises dramatically toward outer north corner FRONT[1]
    addSlopeWing(FRONT[1], FRONT[2], 1.55, 0.25);
    // Right (South) splayed wing rises dramatically toward outer south corner FRONT[8]
    addSlopeWing(FRONT[7], FRONT[8], 0.25, 1.55);

    // Chrome/silver 3D raised "CENTRAL LIBRARY" letters on the folded brick canopy fascia (03:20 & User Photo 1!)
    const cA = onLibrary(CANOPY[1]), cB = onLibrary(CANOPY[2]), cLen = Math.hypot(cB[0] - cA[0], cB[1] - cA[1]);
    const cOut: Pt = [-(cB[1] - cA[1]) / cLen, (cB[0] - cA[0]) / cLen];
    const cMid: Pt = [(cA[0] + cB[0]) / 2, (cA[1] + cB[1]) / 2];
    group.add(makeWallLetters(['CENTRAL LIBRARY'], cLen * 0.94, 0.92, cMid, 4.12, cOut, true));

    // 2-line "WELCOME TO / CENTRAL LIBRARY" dark green-black doorway sign behind the gate (03:20!)
    const wTex = canvasTexture(512, 160, (g) => {
      g.fillStyle = '#18382e'; g.fillRect(0, 0, 512, 160);
      g.strokeStyle = '#c8c4a8'; g.lineWidth = 5; g.strokeRect(4, 4, 504, 152);
      g.fillStyle = '#efe8d0'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '700 34px Georgia, serif'; g.fillText('WELCOME TO', 256, 48);
      g.font = '700 46px Georgia, serif'; g.fillText('CENTRAL LIBRARY', 256, 110);
    });
    const dAt = onLibrary([0.3, 3.44]);
    const wMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.55, 0.72).rotateY(-Math.PI / 2).translate(dAt[0], 2.94, dAt[1]),
      new THREE.MeshStandardMaterial({ map: wTex, roughness: 0.45 }),
    );
    group.add(wMesh);

    // Kazi Nazrul Islam (north/left wing) & 7th March Bangabandhu (south/right wing) stencil murals (03:20 & User Photo 1!)
    const makeMural = (isNazrul: boolean) => canvasTexture(256, 256, (g) => {
      g.clearRect(0, 0, 256, 256);
      // Red circle sun accent behind silhouette
      g.fillStyle = '#c82428';
      g.beginPath(); g.arc(128, isNazrul ? 168 : 148, 52, 0, Math.PI * 2); g.fill();
      if (isNazrul) {
        g.fillStyle = '#1a7a42'; g.fillRect(76, 152, 104, 58); // green flag band
        g.fillStyle = '#141414';
        g.beginPath(); g.arc(128, 86, 36, 0, Math.PI * 2); g.fill(); // hair & head
        g.fillStyle = '#eceae4'; g.beginPath(); g.arc(128, 92, 22, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#141414'; g.fillRect(88, 128, 80, 96);
      } else {
        // 7th March outstretched arm stencil silhouette
        g.fillStyle = '#141414';
        g.beginPath(); g.arc(118, 72, 22, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#f0eee8'; g.fillRect(96, 98, 46, 118); // white panjabi
        g.fillStyle = '#141414'; g.fillRect(102, 104, 34, 72); // black Mujib coat
        g.lineWidth = 14; g.strokeStyle = '#141414';
        g.beginPath(); g.moveTo(136, 112); g.lineTo(196, 62); g.stroke(); // raised right arm
      }
    });
    for (const [u, v, isNazrul] of [[-5.0, 4.18, true], [5.0, 4.18, false]] as const) {
      const mp = onLibrary([u, v]);
      const mm = new THREE.Mesh(
        new THREE.PlaneGeometry(1.55, 1.55).rotateY(-Math.PI / 2).translate(mp[0], 1.55, mp[1]),
        new THREE.MeshStandardMaterial({ map: makeMural(isNazrul), transparent: true, alphaTest: 0.1, roughness: 0.8 }),
      );
      group.add(mm);
    }
  }

  // Merge world-space planter & trunk geometries
  const addWorldMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, cast = true) => {
    if (!geos.length) return;
    const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    if (!merged) return;
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = cast; m.receiveShadow = true;
    group.add(m);
  };
  addWorldMerged(maroonTileGeos, new THREE.MeshStandardMaterial({ color: 0x6c2c24, roughness: 0.36, metalness: 0.08, envMap, envMapIntensity: 0.7 }));
  addWorldMerged(worldTrunkGeos, new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.92 }));
  addWorldMerged(potRedGeos, new THREE.MeshStandardMaterial({ color: 0xb5352c, roughness: 0.65 }));
  addWorldMerged(potYellowGeos, new THREE.MeshStandardMaterial({ color: 0xe0b53a, roughness: 0.65 }));
  addWorldMerged(potGreenGeos, new THREE.MeshStandardMaterial({ color: 0x2f7d46, roughness: 0.65 }));

  const bushMesh = bushes.mesh();
  if (bushMesh) group.add(bushMesh);

  return group;
}
