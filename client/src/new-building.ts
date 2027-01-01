import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NEW_BUILDING } from '../../shared/new-building.ts';
import { campusEnvMap, getGlassSurfaceMaps, heightToNormal } from './pbr.ts';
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

/** Bright exposed red terracotta brick with crisp light-grey mortar joints matching the reference photos. */
function makeRedBrickMat(aniso: number): THREE.MeshStandardMaterial {
  const hCanvas = document.createElement('canvas');
  hCanvas.width = 512; hCanvas.height = 512;
  const hg = hCanvas.getContext('2d')!;
  let seed = 409;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const map = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#d4cfc7'; g.fillRect(0, 0, 512, 512);
    hg.fillStyle = '#383838'; hg.fillRect(0, 0, 512, 512);
    const rows = 16, cols = 8, rh = 512 / rows, cw = 512 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * cw + off + 2.5, by = r * rh + 2.5, bw = cw - 5, bh = rh - 5;
        const tone = rnd();
        const cr = Math.round(166 + (tone - 0.5) * 34);
        const cg = Math.round(74 + (tone - 0.5) * 20);
        const cb = Math.round(52 + (tone - 0.5) * 16);
        g.fillStyle = `rgb(${cr},${cg},${cb})`;
        g.fillRect(bx, by, bw, bh);
        // Subtle kiln variation
        g.fillStyle = tone > 0.5 ? 'rgba(255,220,190,0.08)' : 'rgba(40,16,10,0.10)';
        g.fillRect(bx, by, bw, bh * 0.45);
        const hv = Math.round(195 + (rnd() - 0.5) * 30);
        hg.fillStyle = `rgb(${hv},${hv},${hv})`;
        hg.fillRect(bx, by, bw, bh);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = aniso;
  const normalMap = heightToNormal(hCanvas, 2.2);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.anisotropy = aniso;
  return new THREE.MeshStandardMaterial({
    map, normalMap, normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.86, metalness: 0.02, envMap: campusEnvMap(), envMapIntensity: 0.25,
  });
}

/** Perforated red-brick jali screen seen on ground-floor corners & central atrium. */
function makeBrickJaliMat(aniso: number): THREE.MeshStandardMaterial {
  const map = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#a84a34'; g.fillRect(0, 0, 256, 256);
    const step = 32;
    for (let y = 0; y < 256; y += step) {
      for (let x = 0; x < 256; x += step) {
        g.fillStyle = '#1e1612';
        g.fillRect(x + 7, y + 7, step - 14, step - 14);
        g.strokeStyle = '#c8bfb5'; g.lineWidth = 1.5;
        g.strokeRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = aniso;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.88, metalness: 0.02 });
}

/** White aluminum louvered bathroom/ventilation window slats. */
function makeLouverMat(aniso: number): THREE.MeshStandardMaterial {
  const map = canvasTexture(128, 256, (g) => {
    g.fillStyle = '#eef0f2'; g.fillRect(0, 0, 128, 256);
    // Horizontal angled louver slats
    for (let y = 10; y < 246; y += 16) {
      g.fillStyle = '#7e868e'; g.fillRect(10, y, 108, 4);
      g.fillStyle = '#dce0e4'; g.fillRect(10, y + 4, 108, 9);
      g.fillStyle = '#f8f9fa'; g.fillRect(10, y + 13, 108, 3);
    }
    // Crisp white aluminum perimeter frame
    g.strokeStyle = '#f2f4f6'; g.lineWidth = 10; g.strokeRect(5, 5, 118, 246);
  });
  map.anisotropy = aniso;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0.25, envMap: campusEnvMap(), envMapIntensity: 0.55 });
}

/** Corrugated galvanized GI tin sheet texture for the ground-level material box, small hut, and site shed. */
function makeCorrugatedTinMat(aniso: number, rusty = false): THREE.MeshStandardMaterial {
  const hCanvas = document.createElement('canvas');
  hCanvas.width = 256; hCanvas.height = 256;
  const hg = hCanvas.getContext('2d')!;
  const map = canvasTexture(256, 256, (g) => {
    for (let x = 0; x < 256; x++) {
      const wave = 0.5 + 0.5 * Math.sin((x / 256) * Math.PI * 2 * 18);
      const base = rusty ? 128 : 178;
      const v = Math.round(base + (wave - 0.5) * 62);
      g.fillStyle = rusty ? `rgb(${v + 18},${v},${v - 14})` : `rgb(${v},${v + 3},${v + 6})`;
      g.fillRect(x, 0, 1, 256);
      const hv = Math.round(wave * 220 + 20);
      hg.fillStyle = `rgb(${hv},${hv},${hv})`;
      hg.fillRect(x, 0, 1, 256);
    }
    // Subtle weather streaks
    let s = rusty ? 91 : 47;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 45; i++) {
      g.fillStyle = rusty ? 'rgba(110,58,28,0.22)' : 'rgba(90,94,96,0.14)';
      g.fillRect(rnd() * 256, rnd() * 256, 4 + rnd() * 14, 18 + rnd() * 65);
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = aniso;
  const normalMap = heightToNormal(hCanvas, 2.6);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({
    map, normalMap, normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: rusty ? 0.68 : 0.44, metalness: rusty ? 0.45 : 0.68,
    envMap: campusEnvMap(), envMapIntensity: rusty ? 0.5 : 1.0,
  });
}

/** Blue-and-white weathered concrete mixer drum texture (matching Photo 4 foreground). */
function makeMixerDrumMat(blueBand: boolean): THREE.MeshStandardMaterial {
  const map = canvasTexture(256, 256, (g) => {
    g.fillStyle = blueBand ? '#c6c5be' : '#8c8974';
    g.fillRect(0, 0, 256, 256);
    if (blueBand) {
      g.fillStyle = '#2b557c';
      g.fillRect(0, 82, 256, 86);
      g.fillStyle = '#d6d4cc';
      g.fillRect(0, 168, 256, 34);
    }
    // Dried grey cement splashes & rust patina
    let s = blueBand ? 131 : 229;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 180; i++) {
      g.fillStyle = i % 3 === 0 ? 'rgba(130,118,86,0.34)' : i % 3 === 1 ? 'rgba(182,178,166,0.32)' : 'rgba(98,64,36,0.28)';
      g.beginPath(); g.arc(rnd() * 256, rnd() * 256, 4 + rnd() * 18, 0, Math.PI * 2); g.fill();
    }
  });
  return new THREE.MeshStandardMaterial({ map, roughness: 0.78, metalness: 0.25, envMap: campusEnvMap(), envMapIntensity: 0.45 });
}

/** Exact 5-story twin-wing campus building + north porte-cochere + construction yard inside plot a2 (Photos 1-4). */
export function createNewBuilding(maxAnisotropy = 8): THREE.Group {
  const aniso = Math.min(8, maxAnisotropy);
  const group = new THREE.Group();
  const b = NEW_BUILDING;
  const totalH = b.floors * b.floorH;
  const roofTop = totalH + b.parapetH;

  const brickGeos: THREE.BufferGeometry[] = [];
  const plasterGeos: THREE.BufferGeometry[] = [];
  const darkPlasterGeos: THREE.BufferGeometry[] = [];
  const frameGeos: THREE.BufferGeometry[] = [];
  const blueGlassGeos: THREE.BufferGeometry[] = [];
  const louverGeos: THREE.BufferGeometry[] = [];
  const grilleGeos: THREE.BufferGeometry[] = [];
  const southGrilleGeos: THREE.BufferGeometry[] = [];
  const jaliGeos: THREE.BufferGeometry[] = [];
  const tinGeos: THREE.BufferGeometry[] = [];
  const rustyTinGeos: THREE.BufferGeometry[] = [];
  const metalGeos: THREE.BufferGeometry[] = [];
  const woodGeos: THREE.BufferGeometry[] = [];
  const rustRedGeos: THREE.BufferGeometry[] = [];
  const sandGeos: THREE.BufferGeometry[] = [];
  const bluePaintGeos: THREE.BufferGeometry[] = [];
  const yellowPaintGeos: THREE.BufferGeometry[] = [];
  const tireGeos: THREE.BufferGeometry[] = [];

  const addPlaster = (x: Range, y: Range, z: Range) => plasterGeos.push(uvBox(x, y, z, 2.0, 2.0));
  const addDarkPlaster = (x: Range, y: Range, z: Range) => darkPlasterGeos.push(uvBox(x, y, z, 2.0, 2.0));
  const addBrick = (x: Range, y: Range, z: Range) => brickGeos.push(uvBox(x, y, z, 1.9, 1.2));
  const addFrame = (x: Range, y: Range, z: Range) => frameGeos.push(boxGeo(x, y, z));
  const addGlass = (x: Range, y: Range, z: Range) => blueGlassGeos.push(boxGeo(x, y, z));
  const addGrille = (x: Range, y: Range, z: Range) => grilleGeos.push(boxGeo(x, y, z));
  const addJali = (x: Range, y: Range, z: Range) => jaliGeos.push(uvBox(x, y, z, 0.9, 0.9));

  // Helper: mounts one front/rear wing facade (West x = x0 facing -X, or East x = x1 facing +X)
  const buildWingEndFacade = (z0: number, z1: number, xFace: number, outSign: -1 | 1) => {
    const zMid = (z0 + z1) / 2;
    const xIn = xFace - outSign * 0.28;
    const xRange: Range = outSign < 0 ? [xFace, xIn] : [xIn, xFace];
    const colOut = xFace + outSign * 0.08;
    const colRange: Range = outSign < 0 ? [colOut, xIn] : [xIn, colOut];

    // Main red terracotta brick infill backing across all 5 floors
    addBrick(xRange, [0.35, totalH], [z0 + 0.12, z1 - 0.12]);

    // Plinth & tall light-grey parapet wall (exact match to Photos 1-3)
    addPlaster(colRange, [0, 0.38], [z0 - 0.04, z1 + 0.04]);
    const parOut = xFace + outSign * 0.14;
    addPlaster(outSign < 0 ? [parOut, xIn] : [xIn, parOut], [totalH - 0.16, roofTop], [z0 - 0.06, z1 + 0.06]);

    // Outer corner columns + 1 central vertical column splitting the wing into 2 mirrored bays
    addPlaster(colRange, [0, totalH], [z0 - 0.04, z0 + 0.85]);
    addPlaster(colRange, [0, totalH], [zMid - 0.36, zMid + 0.36]);
    addPlaster(colRange, [0, totalH], [z1 - 0.85, z1 + 0.04]);

    // Horizontal slab bands & symmetrical mirrored windows on all 5 floors
    for (let f = 0; f < b.floors; f++) {
      const y0 = f * b.floorH;
      if (f > 0) addPlaster(colRange, [y0 - 0.22, y0 + 0.22], [z0 - 0.04, z1 + 0.04]);

      // Two mirrored bays across 18.2m wing: [Wide Blue Window | Narrow White Louver] | [Narrow White Louver | Wide Blue Window]
      const wideCenters = [z0 + 3.25, z1 - 3.25];
      const louverCenters = [zMid - 1.28, zMid + 1.28];

      for (const wz of wideCenters) {
        const wy0 = y0 + 1.00, wy1 = y0 + 2.74, hw = 1.54;
        const gx0 = xFace + outSign * 0.03, gx1 = xFace + outSign * 0.07;
        const fx0 = xFace + outSign * 0.01, fx1 = xFace + outSign * 0.11;
        // Reflective blue sliding glass
        addGlass(outSign < 0 ? [gx1, gx0] : [gx0, gx1], [wy0 + 0.07, wy1 - 0.07], [wz - hw + 0.07, wz + hw - 0.07]);
        // Crisp white aluminum perimeter frame + center sliding vertical mullion
        const fR: Range = outSign < 0 ? [fx1, fx0] : [fx0, fx1];
        addFrame(fR, [wy0, wy0 + 0.08], [wz - hw, wz + hw]);
        addFrame(fR, [wy1 - 0.08, wy1], [wz - hw, wz + hw]);
        addFrame(fR, [wy0, wy1], [wz - hw, wz - hw + 0.08]);
        addFrame(fR, [wy0, wy1], [wz + hw - 0.08, wz + hw]);
        addFrame(fR, [wy0, wy1], [wz - 0.035, wz + 0.035]);
        // Protruding concrete sunshade (chajja) above + sill ledge below
        const sunOut = xFace + outSign * 0.48, sillOut = xFace + outSign * 0.24;
        addPlaster(outSign < 0 ? [sunOut, xFace] : [xFace, sunOut], [wy1, wy1 + 0.15], [wz - hw - 0.22, wz + hw + 0.22]);
        addPlaster(outSign < 0 ? [sillOut, xFace] : [xFace, sillOut], [wy0 - 0.11, wy0], [wz - hw - 0.16, wz + hw + 0.16]);
      }

      for (const lz of louverCenters) {
        const ly0 = y0 + 1.04, ly1 = y0 + 2.72, hl = 0.36;
        const lx = xFace + outSign * 0.06;
        const lGeo = new THREE.PlaneGeometry(hl * 2, ly1 - ly0);
        lGeo.rotateY(outSign < 0 ? -Math.PI / 2 : Math.PI / 2);
        lGeo.translate(lx, (ly0 + ly1) / 2, lz);
        louverGeos.push(lGeo);
        // White frame surround + small concrete sunshade above
        const fR: Range = outSign < 0 ? [xFace + outSign * 0.10, xFace] : [xFace, xFace + outSign * 0.10];
        addFrame(fR, [ly0 - 0.04, ly0 + 0.02], [lz - hl - 0.04, lz + hl + 0.04]);
        addFrame(fR, [ly1 - 0.02, ly1 + 0.04], [lz - hl - 0.04, lz + hl + 0.04]);
        const sunOut = xFace + outSign * 0.38;
        addPlaster(outSign < 0 ? [sunOut, xFace] : [xFace, sunOut], [ly1 + 0.02, ly1 + 0.15], [lz - hl - 0.16, lz + hl + 0.16]);
      }
    }
  };

  // Build both West (front, facing Main Gate road) and East (rear) facades for North & South wings
  for (const [z0, z1] of [[b.zNorth0, b.zNorth1], [b.zSouth0, b.zSouth1]] as [number, number][]) {
    buildWingEndFacade(z0, z1, b.x0, -1);
    buildWingEndFacade(z0, z1, b.x1, 1);
    // Solid flat roof slab inside parapet
    addDarkPlaster([b.x0 + 0.2, b.x1 - 0.2], [totalH - 0.25, totalH + 0.02], [z0 + 0.2, z1 - 0.2]);
  }

  // Side elevations: North face (Photo 4 — recessed caged balconies + ground corner brick jali!) and matching South face
  const buildSideElevation = (zFace: number, outSign: -1 | 1, wingInnerZ: number) => {
    const zBack = zFace - outSign * 1.45; // recessed balcony wall depth
    const zColIn = zFace - outSign * 0.45;
    const zColRange: Range = outSign < 0 ? [zFace - 0.06, zColIn] : [zColIn, zFace + 0.06];
    const zSlabRange: Range = outSign < 0 ? [zFace - 0.06, zBack] : [zBack, zFace + 0.06];

    // Inner brick wall behind recessed balconies
    addBrick([b.x0 + 0.28, b.x1 - 0.28], [0.35, totalH], outSign < 0 ? [zBack, zBack + 0.28] : [zBack - 0.28, zBack]);
    // Front & rear red-brick corner returns (visible at corner of Photo 4!)
    addBrick([b.x0, b.x0 + 1.48], [0.35, totalH], outSign < 0 ? [zFace + 0.02, zBack] : [zBack, zFace - 0.02]);
    addBrick([b.x1 - 1.48, b.x1], [0.35, totalH], outSign < 0 ? [zFace + 0.02, zBack] : [zBack, zFace - 0.02]);

    // Tall light-grey side parapet & plinth
    addPlaster([b.x0 - 0.06, b.x1 + 0.06], [totalH - 0.16, roofTop], zColRange);
    addPlaster([b.x0 - 0.04, b.x1 + 0.04], [0, 0.36], zSlabRange);

    // 5 deep structural bays along X (front corner bay + 4 repeating balcony bays)
    const bayXs = [b.x0 + 1.48, b.x0 + 7.2, b.x0 + 13.0, b.x0 + 19.2, b.x0 + 25.4, b.x0 + 31.6, b.x1 - 1.48];
    for (const cx of bayXs) addPlaster([cx - 0.26, cx + 0.26], [0, totalH], zColRange);

    for (let f = 0; f < b.floors; f++) {
      const y0 = f * b.floorH;
      // Balcony slab & outer edge beam
      if (f > 0) addPlaster([b.x0 + 1.4, b.x1 - 1.4], [y0 - 0.18, y0 + 0.14], zSlabRange);

      for (let i = 0; i < bayXs.length - 1; i++) {
        const bx0 = bayXs[i] + 0.28, bx1 = bayXs[i + 1] - 0.28;
        const midX = (bx0 + bx1) / 2;

        // Blue sliding balcony door/window on the recessed inner wall
        const wz = zBack + outSign * 0.05;
        addGlass([midX - 1.15, midX + 1.15], [y0 + 0.35, y0 + 2.65], outSign < 0 ? [wz - 0.04, wz] : [wz, wz + 0.04]);
        addFrame([midX - 1.2, midX + 1.2], [y0 + 2.63, y0 + 2.70], outSign < 0 ? [wz - 0.07, wz + 0.02] : [wz - 0.02, wz + 0.07]);
        addFrame([midX - 0.03, midX + 0.03], [y0 + 0.35, y0 + 2.65], outSign < 0 ? [wz - 0.07, wz + 0.02] : [wz - 0.02, wz + 0.07]);
        const pushSideGrille = (x: Range, y: Range, z: Range) => (outSign > 0 ? southGrilleGeos : grilleGeos).push(boxGeo(x, y, z));

        if (f === 0) {
          // Ground floor corner bay: perforated red-brick jali parapet wall (exact Photo 4 corner!)
          if (i === 0) {
            addJali([bx0 - 0.15, bx1 + 0.15], [0.22, 1.48], outSign < 0 ? [zFace, zFace + 0.20] : [zFace - 0.20, zFace]);
            addPlaster([bx0 - 0.15, bx1 + 0.15], [1.48, 1.56], outSign < 0 ? [zFace - 0.02, zFace + 0.22] : [zFace - 0.22, zFace + 0.02]);
          }
          // Ground floor balcony security grille above waist height on first bay
          if (i === 0) {
            const gz = zFace + outSign * 0.02;
            for (let y = 1.75; y < b.floorH - 0.15; y += 0.28) pushSideGrille([bx0, bx1], [y, y + 0.025], [gz - 0.02, gz + 0.02]);
            for (let gx = bx0 + 0.4; gx < bx1 - 0.2; gx += 0.65) pushSideGrille([gx, gx + 0.025], [1.55, b.floorH - 0.12], [gz - 0.02, gz + 0.02]);
          }
        } else {
          // Upper floors (2-5): full-height metal caged security grilles enclosing the balconies (dark on North, terracotta-red on South per Main Gate photo!)
          const gz = zFace + outSign * 0.02;
          for (let y = y0 + 0.24; y < y0 + b.floorH - 0.18; y += 0.26) {
            pushSideGrille([bx0, bx1], [y, y + 0.026], [gz - 0.02, gz + 0.02]);
          }
          for (let gx = bx0; gx <= bx1; gx += 0.72) {
            pushSideGrille([gx - 0.016, gx + 0.016], [y0 + 0.12, y0 + b.floorH - 0.18], [gz - 0.02, gz + 0.02]);
          }
          // Side return grille closing the west corner of bay 0 (visible in Photos 1-3 & Main Gate photo!)
          if (i === 0) {
            for (let y = y0 + 0.24; y < y0 + b.floorH - 0.18; y += 0.26) {
              pushSideGrille([b.x0 + 1.44, b.x0 + 1.48], [y, y + 0.024], outSign < 0 ? [zFace, zBack] : [zBack, zFace]);
            }
          }
        }
      }
    }
    // Inner atrium-facing wing wall (brick + corridor openings)
    addBrick([b.x0 + 0.28, b.x1 - 0.28], [0.35, totalH], outSign < 0 ? [wingInnerZ - 0.28, wingInnerZ] : [wingInnerZ, wingInnerZ + 0.28]);
    addPlaster([b.x0 - 0.04, b.x1 + 0.04], [totalH - 0.16, roofTop], outSign < 0 ? [wingInnerZ - 0.34, wingInnerZ + 0.06] : [wingInnerZ - 0.06, wingInnerZ + 0.34]);
  };

  buildSideElevation(b.zNorth0, -1, b.zNorth1);
  buildSideElevation(b.zSouth1, 1, b.zSouth0);

  // Central Open Concrete-Beam Atrium (Photos 1-3 & Main Gate photo): 6 horizontal structural tie beams + recessed corridor walkways + side grilles + rooftop stair core
  const beamYs = [b.floorH, b.floorH * 2, b.floorH * 3, b.floorH * 4, totalH, totalH + 0.95];
  for (const by of beamYs) {
    // Front (west) open tie beams spanning North Wing -> South Wing
    addPlaster([b.x0 - 0.04, b.x0 + 0.42], [by - 0.20, by + 0.22], [b.zNorth1 - 0.1, b.zSouth0 + 0.1]);
    // Rear (east) tie beams
    addPlaster([b.x1 - 0.42, b.x1 + 0.04], [by - 0.20, by + 0.22], [b.zNorth1 - 0.1, b.zSouth0 + 0.1]);
  }
  // Recessed interior atrium core wall (dark shaded concrete inside the breezeway) & floor corridor bridges
  addDarkPlaster([b.atriumBackX, b.x1 - 0.3], [0, totalH], [b.zNorth1, b.zSouth0]);
  addPlaster([b.atriumBackX - 0.2, b.x1 - 0.2], [totalH - 0.16, totalH + 0.9], [b.zNorth1, b.zSouth0]);
  for (let f = 0; f < b.floors; f++) {
    const y0 = f * b.floorH;
    // Connecting walkway slab recessed 4.8m back from front beams
    if (f > 0) {
      addPlaster([b.x0 + 4.6, b.atriumBackX + 0.1], [y0 - 0.18, y0 + 0.16], [b.zNorth1, b.zSouth0]);
      // Side balcony ledges along inner faces of North & South wings inside the atrium
      addPlaster([b.x0 + 0.4, b.x0 + 4.7], [y0 - 0.16, y0 + 0.14], [b.zNorth1, b.zNorth1 + 1.45]);
      addPlaster([b.x0 + 0.4, b.x0 + 4.7], [y0 - 0.16, y0 + 0.14], [b.zSouth0 - 1.45, b.zSouth0]);
      // Dark horizontal metal railings on both inner atrium balconies & across recessed corridor
      for (let ry = y0 + 0.24; ry <= y0 + 1.15; ry += 0.20) {
        addGrille([b.x0 + 0.45, b.x0 + 4.6], [ry, ry + 0.025], [b.zNorth1 + 1.38, b.zNorth1 + 1.42]);
        addGrille([b.x0 + 0.45, b.x0 + 4.6], [ry, ry + 0.025], [b.zSouth0 - 1.42, b.zSouth0 - 1.38]);
        addGrille([b.x0 + 4.62, b.x0 + 4.66], [ry, ry + 0.025], [b.zNorth1 + 1.38, b.zSouth0 - 1.38]);
      }
      // Vertical steel grille bars at inner atrium corners (visible in Photos 1-3)
      for (let rx = b.x0 + 0.55; rx <= b.x0 + 4.55; rx += 0.8) {
        addGrille([rx, rx + 0.028], [y0 + 0.14, y0 + 1.18], [b.zNorth1 + 1.38, b.zNorth1 + 1.42]);
        addGrille([rx, rx + 0.028], [y0 + 0.14, y0 + 1.18], [b.zSouth0 - 1.42, b.zSouth0 - 1.38]);
      }
    }
    // Inner atrium windows looking into wings
    for (const wz of [b.zNorth1, b.zSouth0]) {
      const sign = wz === b.zNorth1 ? 1 : -1;
      addGlass([b.x0 + 1.5, b.x0 + 3.6], [y0 + 0.9, y0 + 2.35], sign > 0 ? [wz, wz + 0.05] : [wz - 0.05, wz]);
    }
  }
  // Perforated red-brick jali corner at ground floor north-inner atrium (bottom-left of central opening in Photos 1-3)
  addJali([b.x0 + 0.4, b.x0 + 2.6], [0.1, 1.32], [b.zNorth1, b.zNorth1 + 1.45]);
  // Rooftop white stair-headroom box + vertical steel rebar stubs peeking above central atrium (Photos 1-3)
  addPlaster([b.atriumBackX - 2.4, b.atriumBackX + 2.8], [totalH, totalH + 2.85], [b.zNorth1 + 0.4, b.zNorth1 + 4.2]);
  for (let i = 0; i < 6; i++) {
    addGrille([b.atriumBackX - 1.0 + i * 0.42, b.atriumBackX - 0.97 + i * 0.42], [totalH + 0.9, totalH + 2.1], [b.zSouth0 - 2.2, b.zSouth0 - 2.17]);
  }

  // North-Side Concrete Porte-Cochere / Entrance Canopy (Photo 4: flat grey slab + fascia beam + square columns)
  {
    const p = b.porch;
    addPlaster([p.x0, p.x1], [p.h - 0.58, p.h], [p.z0, p.z1]); // thick grey roof fascia & slab
    // 3 square concrete columns along the outer north edge + 2 inner columns against building
    for (const cx of [p.x0 + 0.25, (p.x0 + p.x1) / 2, p.x1 - 0.25]) {
      addPlaster([cx - 0.25, cx + 0.25], [0, p.h - 0.55], [p.z0, p.z0 + 0.50]);
    }
    addPlaster([p.x0 + 0.2, p.x0 + 0.65], [0, p.h - 0.55], [p.z1 - 0.5, p.z1]);
    addPlaster([p.x1 - 0.65, p.x1 - 0.2], [0, p.h - 0.55], [p.z1 - 0.5, p.z1]);
    // Dark recessed entrance lobby opening under the canopy
    addDarkPlaster([p.x0 + 1.2, p.x1 - 1.2], [0, 3.0], [p.z1 - 0.15, p.z1 + 0.35]);
  }

  // =========================================================================
  // GROUND-LEVEL CONSTRUCTION MATERIALS & MACHINERY (EXACT FROM PHOTOS 1-4)
  // =========================================================================

  // 1. Concrete Mixer #1 (Photo 4 foreground right: tilted blue-and-white cement-stained drum on wheeled A-frame + top engine box)
  const mixerBlueMat = makeMixerDrumMat(true);
  const mixerGreyMat = makeMixerDrumMat(false);
  {
    const m1 = new THREE.Group();
    m1.position.set(-198.8, 0, 162.4);
    m1.rotation.y = 0.28; // drum mouth facing West-Northwest toward camera in Photo 4
    // Tilted conical+barrel drum
    const drum = new THREE.Group();
    drum.position.set(-0.15, 1.32, 0);
    drum.rotation.z = 0.34; // tilted upward toward open mouth (-X)
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.85, 18).rotateZ(Math.PI / 2), mixerBlueMat);
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.68, 0.46, 18).rotateZ(Math.PI / 2).translate(-0.65, 0, 0), mixerBlueMat);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.30, 0.38, 18).rotateZ(Math.PI / 2).translate(0.61, 0, 0), mixerBlueMat);
    const mouthDark = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.12, 16).rotateZ(Math.PI / 2).translate(-0.85, 0, 0),
      new THREE.MeshStandardMaterial({ color: 0x181818, roughness: 0.95 }),
    );
    drum.add(barrel, nose, tail, mouthDark);
    m1.add(drum);

    // Square weathered olive-grey engine housing on top of frame
    const engBox = new THREE.Mesh(boxGeo([0.25, 1.05], [1.95, 2.52], [-0.46, 0.46]), mixerGreyMat);
    m1.add(engBox);
    // Steel A-frame yoke, legs, tow bar & side gear handwheel
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2c3438, roughness: 0.75, metalness: 0.55 });
    const fParts = [
      boxGeo([-0.55, 0.85], [0.52, 0.62], [-0.52, 0.52]),   // lower chassis bed
      boxGeo([0.35, 0.46], [0.55, 2.02], [-0.52, -0.44]),   // right upright
      boxGeo([0.35, 0.46], [0.55, 2.02], [0.44, 0.52]),     // left upright
      boxGeo([-0.68, -0.56], [0.08, 0.62], [-0.48, -0.40]), // front support leg
      boxGeo([-0.68, -0.56], [0.08, 0.62], [0.40, 0.48]),   // front support leg
      new THREE.CylinderGeometry(0.30, 0.30, 0.16, 14).rotateX(Math.PI / 2).translate(0.15, 0.32, 0.58),  // tire L
      new THREE.CylinderGeometry(0.30, 0.30, 0.16, 14).rotateX(Math.PI / 2).translate(0.15, 0.32, -0.58), // tire R
      new THREE.TorusGeometry(0.34, 0.035, 6, 14).translate(0.55, 1.05, 0.58), // side tipping handwheel
    ];
    const fMesh = new THREE.Mesh(mergeGeometries(fParts.map((g) => (g.index ? g.toNonIndexed() : g)), false), frameMat);
    fMesh.castShadow = fMesh.receiveShadow = true;
    m1.add(fMesh);
    group.add(m1);
  }

  // 2. Concrete Mixer #2 (right behind/beside Mixer #1 in Photo 4: dusty olive-grey drum + rusted sheet cover)
  {
    const m2 = new THREE.Group();
    m2.position.set(-196.6, 0, 163.0);
    m2.rotation.y = -0.35;
    const d2 = new THREE.Group();
    d2.position.set(0, 1.05, 0);
    d2.rotation.z = -0.42;
    d2.add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.78, 16).rotateZ(Math.PI / 2), mixerGreyMat),
      new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.62, 0.42, 16).rotateZ(Math.PI / 2).translate(0.58, 0, 0), mixerGreyMat),
      new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.28, 0.35, 16).rotateZ(Math.PI / 2).translate(-0.55, 0, 0), mixerGreyMat),
    );
    m2.add(d2);
    const stand = new THREE.Mesh(boxGeo([-0.5, 0.5], [0.05, 0.58], [-0.45, 0.45]), new THREE.MeshStandardMaterial({ color: 0x3b3832, roughness: 0.85, metalness: 0.4 }));
    m2.add(stand);
    group.add(m2);
    // Rusted leaning metal hood/sheet cover & gravel rubble beside Mixer #2 (Photo 4 right)
    rustyTinGeos.push(new THREE.BoxGeometry(1.2, 0.07, 1.3).rotateZ(0.28).translate(-195.0, 0.98, 163.35));
    sandGeos.push(new THREE.ConeGeometry(1.15, 0.52, 9).scale(1.3, 1, 0.9).translate(-195.4, 0.24, 163.9));
  }

  // 3. Dark rusty-red steel site gate leaves folded open at both sides of the open wall gateway (framing Photo 4 foreground without blocking entry!)
  rustRedGeos.push(
    boxGeo([-202.2, -200.8], [0, 1.55], [164.35, 164.48]),
    boxGeo([-202.2, -200.8], [1.50, 1.58], [164.32, 164.51]),
    boxGeo([-202.2, -200.8], [0, 1.48], [157.55, 157.68]),
  );

  // 4. Blue agricultural/construction tractor with hitched grey dump trailer under the North Porte-Cochere (Photo 4!)
  {
    const tx = -180.4, tz = 161.3; // facing West (-X) under porte-cochere
    // Blue tractor hood & body + yellow grille front
    bluePaintGeos.push(
      boxGeo([tx - 1.15, tx + 0.55], [0.92, 1.62], [tz - 0.44, tz + 0.44]), // engine hood
      boxGeo([tx + 0.45, tx + 1.15], [0.85, 1.25], [tz - 0.65, tz + 0.65]), // rear mudguards
    );
    yellowPaintGeos.push(
      boxGeo([tx - 1.22, tx - 1.12], [0.88, 1.64], [tz - 0.46, tz + 0.46]), // front yellow grille frame
      boxGeo([tx - 1.32, tx - 1.16], [0.58, 0.72], [tz - 0.62, tz + 0.62]), // front bumper
    );
    metalGeos.push(
      new THREE.CylinderGeometry(0.04, 0.04, 0.82, 8).translate(tx - 0.55, 1.98, tz - 0.34), // exhaust pipe
      boxGeo([tx + 0.55, tx + 0.95], [1.28, 1.52], [tz - 0.24, tz + 0.24]), // seat
      new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6).rotateZ(-0.4).translate(tx + 0.35, 1.68, tz), // steering column
      boxGeo([tx + 1.15, tx + 1.85], [0.52, 0.60], [tz - 0.08, tz + 0.08]), // hitch drawbar
      // Grey steel dump trailer behind tractor
      boxGeo([tx + 1.85, tx + 5.15], [0.82, 1.88], [tz - 0.88, tz + 0.88]),
    );
    // Tractor & trailer rubber tires
    for (const s of [-1, 1]) {
      tireGeos.push(
        new THREE.CylinderGeometry(0.40, 0.40, 0.22, 14).rotateX(Math.PI / 2).translate(tx - 0.92, 0.40, tz + s * 0.68), // front
        new THREE.CylinderGeometry(0.68, 0.68, 0.34, 16).rotateX(Math.PI / 2).translate(tx + 0.72, 0.68, tz + s * 0.74), // rear
        new THREE.CylinderGeometry(0.46, 0.46, 0.26, 14).rotateX(Math.PI / 2).translate(tx + 3.55, 0.46, tz + s * 0.84), // trailer
      );
    }
    // Sand load mound inside trailer + rubble near yard
    sandGeos.push(
      new THREE.ConeGeometry(1.1, 0.42, 8).scale(1.4, 1, 0.72).translate(tx + 3.5, 1.98, tz),
      new THREE.ConeGeometry(1.8, 0.65, 10).scale(1.4, 1, 1.1).translate(-185.5, 0.30, 163.5),
    );
  }

  // 5. Rear north-yard small corrugated tin site shed + stacked poles (visible behind tractor in Photo 4)
  tinGeos.push(
    uvBox([-171.8, -168.4], [0, 2.15], [158.2, 160.4], 1.2, 1.2),
  );
  rustyTinGeos.push(
    uvBox([-172.0, -168.2], [2.15, 2.24], [158.0, 160.6], 1.2, 1.2),
  );
  for (let i = 0; i < 6; i++) {
    woodGeos.push(new THREE.CylinderGeometry(0.055, 0.06, 4.2, 6).rotateZ(Math.PI / 2).translate(-174.8, 0.12 + (i % 2) * 0.11, 158.7 + i * 0.14));
  }

  // 6. West Front Strip Props (between red-white wall x ≈ -204 and building x = -198.8, Photos 1-3!)
  const bushes = new BushBatch();
  // (a) Left/North wooden/bamboo trellis ("machang") covered in lush green climbing vines + far-left GI tin sheet edge
  for (const px of [-202.2, -200.4]) {
    for (const pz of [166.5, 170.5, 174.5, 178.5]) {
      woodGeos.push(new THREE.CylinderGeometry(0.05, 0.055, 2.45, 6).translate(px, 1.22, pz));
    }
  }
  for (const py of [1.85, 2.38]) {
    woodGeos.push(
      new THREE.CylinderGeometry(0.045, 0.045, 12.4, 6).rotateX(Math.PI / 2).translate(-202.2, py, 172.5),
      new THREE.CylinderGeometry(0.045, 0.045, 12.4, 6).rotateX(Math.PI / 2).translate(-200.4, py, 172.5),
    );
  }
  for (let pz = 166.8; pz <= 178.8; pz += 1.05) {
    bushes.bush(-201.3, 2.45 + ((pz * 13) % 5) * 0.12, pz, 1.05, 0x2f7426, 4);
    bushes.bush(-202.0, 1.95 + ((pz * 7) % 4) * 0.14, pz + 0.3, 0.92, 0x3a842e, 4);
  }
  // Far-left weathered corrugated GI tin sheet wall beside trellis (bottom-left of Photos 1-3)
  tinGeos.push(uvBox([-202.4, -200.0], [0, 2.35], [165.4, 165.54], 1.2, 1.2));

  // (b) Center atrium foreground: corrugated silver GI tin material box + sand/cement mound inside atrium + green bush clump
  tinGeos.push(
    uvBox([-202.4, -200.0], [0, 1.48], [188.2, 190.5], 1.0, 1.0),
    uvBox([-202.48, -199.92], [1.48, 1.56], [188.12, 190.58], 1.0, 1.0),
  );
  sandGeos.push(new THREE.ConeGeometry(1.7, 0.62, 9).scale(1.3, 1, 1.1).translate(-195.8, 0.28, 187.2));
  for (const [bx, bz, r] of [[-201.6, 192.2, 0.85], [-201.2, 193.4, 0.95], [-201.8, 194.2, 0.72]] as const) {
    bushes.bush(bx, r * 0.9, bz, r, 0x2f6f25, 4);
  }

  // (c) Right/South foreground: small corrugated GI tin site hut with slanted dark tin roof + low shrubs
  tinGeos.push(uvBox([-202.4, -200.2], [0, 1.65], [196.4, 198.6], 1.0, 1.0));
  rustyTinGeos.push(new THREE.BoxGeometry(2.5, 0.09, 2.5).rotateZ(-0.08).translate(-201.3, 1.70, 197.5));
  for (const pz of [201.2, 204.0, 207.0]) bushes.bush(-202.2, 0.9, pz, 0.78, 0x35742a, 3);

  // (d) Tall brushed-silver CCTV pole with white bullet CCTV camera right in front of the central atrium (Photos 1-3!)
  metalGeos.push(
    new THREE.CylinderGeometry(0.065, 0.095, 13.6, 12).translate(-202.9, 6.8, 190.4),
    boxGeo([-202.9, -202.3], [6.72, 6.79], [190.35, 190.45]), // camera mounting bracket
  );
  frameGeos.push(
    boxGeo([-202.38, -201.92], [6.66, 6.84], [190.30, 190.50]), // white bullet CCTV camera body
  );

  // =========================================================================
  // MERGE & MOUNT ALL PBR MESHES
  // =========================================================================
  const addMerged = (parts: THREE.BufferGeometry[], material: THREE.Material, cast = true) => {
    if (!parts.length) return;
    const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  const envMap = campusEnvMap();
  const glassMaps = getGlassSurfaceMaps();
  const blueGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x163b75,
    roughness: 0.14,
    roughnessMap: glassMaps.roughnessMap,
    normalMap: glassMaps.normalMap,
    normalScale: new THREE.Vector2(0.08, 0.08),
    metalness: 0.36,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    envMap,
    envMapIntensity: 1.55,
  });
  blueGlassMat.userData.noAutoNoise = true;

  addMerged(brickGeos, makeRedBrickMat(aniso));
  addMerged(plasterGeos, new THREE.MeshStandardMaterial({ color: 0xd9d6ce, roughness: 0.84, metalness: 0.02, envMap, envMapIntensity: 0.28 }));
  addMerged(darkPlasterGeos, new THREE.MeshStandardMaterial({ color: 0x8d8b84, roughness: 0.9, metalness: 0.02 }));
  addMerged(frameGeos, new THREE.MeshStandardMaterial({ color: 0xf0f2f4, roughness: 0.32, metalness: 0.45, envMap, envMapIntensity: 0.8 }));
  addMerged(blueGlassGeos, blueGlassMat, false);
  addMerged(louverGeos, makeLouverMat(aniso), false);
  addMerged(grilleGeos, new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.42, metalness: 0.65, envMap, envMapIntensity: 0.65 }));
  addMerged(southGrilleGeos, new THREE.MeshStandardMaterial({ color: 0x8e3c28, roughness: 0.48, metalness: 0.45, envMap, envMapIntensity: 0.55 }));
  addMerged(jaliGeos, makeBrickJaliMat(aniso));
  addMerged(tinGeos, makeCorrugatedTinMat(aniso, false));
  addMerged(rustyTinGeos, makeCorrugatedTinMat(aniso, true));
  addMerged(metalGeos, new THREE.MeshStandardMaterial({ color: 0xb6bcc2, roughness: 0.32, metalness: 0.78, envMap, envMapIntensity: 1.1 }));
  addMerged(woodGeos, new THREE.MeshStandardMaterial({ color: 0x6b563c, roughness: 0.92, metalness: 0.0 }));
  addMerged(rustRedGeos, new THREE.MeshStandardMaterial({ color: 0x6a2c24, roughness: 0.78, metalness: 0.32, envMap, envMapIntensity: 0.4 }));
  addMerged(sandGeos, new THREE.MeshStandardMaterial({ color: 0xb4ab96, roughness: 0.96, metalness: 0.0 }));
  addMerged(bluePaintGeos, new THREE.MeshStandardMaterial({ color: 0x26548a, roughness: 0.48, metalness: 0.38, envMap, envMapIntensity: 0.75 }));
  addMerged(yellowPaintGeos, new THREE.MeshStandardMaterial({ color: 0xd6a428, roughness: 0.52, metalness: 0.28, envMap, envMapIntensity: 0.6 }));
  addMerged(tireGeos, new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: 0.92, metalness: 0.05 }));

  const bushMesh = bushes.mesh();
  if (bushMesh) group.add(bushMesh);

  return group;
}
