import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GIRLS_HALL } from '../../shared/girls-hall.ts';
import { campusEnvMap, getGlassSurfaceMaps, heightToNormal } from './pbr.ts';
import { canvasTexture } from './textures.ts';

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

/** Rich warm exposed terracotta-red brick with crisp mortar & subtle vertical relief ribs (matching Photos 1-9). */
function makeHallBrickMat(aniso: number, patterned = false): THREE.MeshStandardMaterial {
  const hCanvas = document.createElement('canvas');
  hCanvas.width = 512; hCanvas.height = 512;
  const hg = hCanvas.getContext('2d')!;
  let seed = patterned ? 733 : 521;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const map = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#cfc8be'; g.fillRect(0, 0, 512, 512);
    hg.fillStyle = '#404040'; hg.fillRect(0, 0, 512, 512);
    const rows = 16, cols = 8, rh = 512 / rows, cw = 512 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * cw + off + 2, by = r * rh + 2, bw = cw - 4, bh = rh - 4;
        const tone = rnd();
        const cr = Math.round(182 + (tone - 0.5) * 28);
        const cg = Math.round(80 + (tone - 0.5) * 18);
        const cb = Math.round(58 + (tone - 0.5) * 14);
        g.fillStyle = `rgb(${cr},${cg},${cb})`;
        g.fillRect(bx, by, bw, bh);
        const hv = Math.round(192 + (rnd() - 0.5) * 26);
        hg.fillStyle = `rgb(${hv},${hv},${hv})`;
        hg.fillRect(bx, by, bw, bh);
      }
    }
    if (patterned) {
      // Signature vertical recessed brick-slot relief columns seen on the 10-story West red-brick gable (Photo 8!)
      for (let col = 0; col < 8; col++) {
        if (col % 2 === 1) continue;
        const sx = col * 64 + 22;
        for (let r = 0; r < 16; r++) {
          if (r === 0 || r === 15) continue;
          g.fillStyle = 'rgba(54, 22, 16, 0.52)';
          g.fillRect(sx, r * 32 + 6, 18, 20);
          hg.fillStyle = '#202020';
          hg.fillRect(sx, r * 32 + 6, 18, 20);
        }
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = aniso;
  const normalMap = heightToNormal(hCanvas, patterned ? 2.8 : 2.1);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.anisotropy = aniso;
  return new THREE.MeshStandardMaterial({
    map, normalMap, normalScale: new THREE.Vector2(patterned ? 0.9 : 0.7, patterned ? 0.9 : 0.7),
    roughness: 0.85, metalness: 0.02, envMap: campusEnvMap(), envMapIntensity: 0.25,
  });
}

/** Perforated red-brick jali balustrade texture (Floor 10 & Floor 4 accent bands in Photo 9, and North Wing balconies in Photos 1-3, 5-6, 8). */
function makeHallJaliMat(aniso: number): THREE.MeshStandardMaterial {
  const map = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#b44f38'; g.fillRect(0, 0, 256, 256);
    const step = 32;
    for (let y = 0; y < 256; y += step) {
      for (let x = 0; x < 256; x += step) {
        g.fillStyle = '#2a1814';
        g.fillRect(x + 8, y + 6, step - 16, step - 12);
        g.strokeStyle = '#d4cbc2'; g.lineWidth = 1.5;
        g.strokeRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = aniso;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.86, metalness: 0.02 });
}

/**
 * Exact 10-story U-shaped Under-Construction Girls' Hall complex (Photos 1-10):
 * - North Wing (e1): 10 floors, tall smooth white SW elevator tower + red-brick NW end, 11 recessed red-balcony bays, rooftop penthouse.
 * - South Front Wing (e3): 10 floors, iconic patterned red-brick West end gable + NW stair window strip, South modernist concrete-fin facade
 *   with central white stairwell core (+4.2m above roof), red-brick spandrels, Floor 10 & Floor 4 brick jali accents.
 * - East Connecting Wing (e2): 10 floors uniting North & South wings.
 * - Red-brick & white-pier compound boundary wall topped with coiled razor wire + corner guardroom box.
 */
export function createGirlsHall(maxAnisotropy = 8): THREE.Group {
  const aniso = Math.min(8, maxAnisotropy);
  const group = new THREE.Group();
  const g = GIRLS_HALL;
  const totalH = g.floors * g.floorH;       // 31.5m
  const roofTop = totalH + g.parapetH;      // 32.75m

  const plasterGeos: THREE.BufferGeometry[] = [];
  const darkPlasterGeos: THREE.BufferGeometry[] = [];
  const brickGeos: THREE.BufferGeometry[] = [];
  const reliefBrickGeos: THREE.BufferGeometry[] = [];
  const jaliGeos: THREE.BufferGeometry[] = [];
  const frameGeos: THREE.BufferGeometry[] = [];
  const glassGeos: THREE.BufferGeometry[] = [];
  const wireGeos: THREE.BufferGeometry[] = [];

  const addPlaster = (x: Range, y: Range, z: Range) => plasterGeos.push(uvBox(x, y, z, 2.5, 2.5));
  const addDark = (x: Range, y: Range, z: Range) => darkPlasterGeos.push(uvBox(x, y, z, 2.5, 2.5));
  const addBrick = (x: Range, y: Range, z: Range) => brickGeos.push(uvBox(x, y, z, 2.2, 1.4));
  const addRelief = (x: Range, y: Range, z: Range) => reliefBrickGeos.push(uvBox(x, y, z, 2.4, 2.4));
  const addJali = (x: Range, y: Range, z: Range) => jaliGeos.push(uvBox(x, y, z, 1.1, 1.1));
  const addFrame = (x: Range, y: Range, z: Range) => frameGeos.push(boxGeo(x, y, z));
  const addGlass = (x: Range, y: Range, z: Range) => glassGeos.push(boxGeo(x, y, z));

  // =========================================================================
  // 1. SOUTH / FRONT 10-STORY WING (e3: x = -205.5..-151.0, z = -136.5..-123.0)
  // =========================================================================
  {
    const { x0, x1, z0, z1 } = g.south;
    // Recessed inner core body (leaves 0.45m depth on South & North facades for 3D modernist fins & slabs)
    addDark([x0 + 1.8, x1 - 0.5], [0, totalH], [z0 + 0.55, z1 - 0.55]);
    // Flat roof deck + white parapet perimeter
    addDark([x0 + 0.4, x1 - 0.4], [totalH - 0.25, totalH + 0.02], [z0 + 0.4, z1 - 0.4]);
    addPlaster([x0 - 0.06, x1 + 0.06], [totalH, roofTop], [z0 - 0.06, z0 + 0.35]);
    addPlaster([x1 - 0.35, x1 + 0.06], [totalH, roofTop], [z0 - 0.06, z1 + 0.06]);

    // --- ICONIC WEST END GABLE (x = x0 = -205.5, Photos 1, 2, 3, 5, 6, 7, 8!) ---
    // (a) North-West narrow vertical grey-plastered stair/lift shaft (z = z0 .. z0 + 2.9, rises +1.9m above roof!)
    const stairZ1 = z0 + 2.9;
    addPlaster([x0 - 0.12, x0 + 2.2], [0, roofTop + 1.9], [z0 - 0.08, stairZ1]);
    addPlaster([x0 - 0.28, x0 + 2.3], [roofTop + 1.82, roofTop + 2.08], [z0 - 0.22, stairZ1 + 0.14]); // overhanging roof cap
    // Horizontal recessed stairwell windows on every floor of the NW shaft (Photos 7 & 8)
    for (let f = 0; f < g.floors; f++) {
      const y0 = f * g.floorH;
      addGlass([x0 - 0.16, x0 - 0.11], [y0 + 0.85, y0 + 2.25], [z0 + 0.45, stairZ1 - 0.45]);
      addFrame([x0 - 0.18, x0 - 0.10], [y0 + 0.80, y0 + 0.88], [z0 + 0.40, stairZ1 - 0.40]);
      addFrame([x0 - 0.18, x0 - 0.10], [y0 + 2.22, y0 + 2.30], [z0 + 0.40, stairZ1 - 0.40]);
      addFrame([x0 - 0.18, x0 - 0.10], [y0 + 0.85, y0 + 2.25], [(z0 + stairZ1) / 2 - 0.04, (z0 + stairZ1) / 2 + 0.04]);
    }
    // (b) Bold 10-story Patterned Exposed Red-Brick West Gable (z = stairZ1 .. z1, wraps 1.8m around SW corner!)
    addRelief([x0, x0 + 1.85], [0, totalH], [stairZ1, z1 + 0.02]);
    // Thin crisp off-white horizontal concrete floor bands across the red-brick west gable & SW corner return (every floor!)
    for (let f = 1; f <= g.floors; f++) {
      const fy = f * g.floorH;
      addPlaster([x0 - 0.08, x0 + 1.92], [fy - 0.12, fy + 0.12], [stairZ1 - 0.04, z1 + 0.08]);
    }
    // Subtle vertical red-brick pilaster dividing the west brick face into 2 relief panels (Photo 8!)
    const midBrickZ = (stairZ1 + z1) / 2;
    addBrick([x0 - 0.08, x0 + 0.15], [0, totalH], [midBrickZ - 0.34, midBrickZ + 0.34]);
    addBrick([x0 - 0.08, x0 + 0.15], [0, totalH], [z1 - 0.38, z1 + 0.06]);
    // Crisp pale-grey parapet & coping cap atop the red-brick west tower
    addPlaster([x0 - 0.10, x0 + 1.95], [totalH + 0.1, roofTop + 0.25], [stairZ1 - 0.06, z1 + 0.10]);
    addPlaster([x0 - 0.18, x0 + 2.02], [roofTop + 0.22, roofTop + 0.42], [stairZ1 - 0.10, z1 + 0.16]);

    // --- CENTRAL WHITE STAIR & LIFT CORE ON SOUTH FACADE (x = -181.6 .. -174.6, rises +4.3m above roof! Photos 4 & 9) ---
    const coreX0 = -181.6, coreX1 = -174.6, coreH = roofTop + 4.3;
    addPlaster([coreX0, coreX0 + 1.65], [0, coreH], [z1 - 0.6, z1 + 0.26]); // west flank wall
    addPlaster([coreX1 - 1.65, coreX1], [0, coreH], [z1 - 0.6, z1 + 0.26]); // east flank wall
    addPlaster([coreX0 - 0.15, coreX1 + 0.15], [coreH - 0.38, coreH + 0.06], [z1 - 3.8, z1 + 0.42]); // top slab overhang
    addPlaster([coreX0, coreX1], [totalH, coreH], [z1 - 3.6, z1 - 0.4]); // rooftop lift core box
    // Recessed stairwell windows + exposed red-brick spandrel bands inside the central core (Photo 9!)
    for (let f = 0; f < g.floors + 1; f++) {
      const y0 = f * g.floorH;
      addBrick([coreX0 + 1.65, coreX1 - 1.65], [y0, y0 + 0.92], [z1 - 0.12, z1 + 0.08]);
      addPlaster([coreX0 + 1.60, coreX1 - 1.60], [y0 - 0.10, y0 + 0.10], [z1 - 0.16, z1 + 0.14]);
      if (f < g.floors) {
        addGlass([coreX0 + 1.68, coreX1 - 1.68], [y0 + 0.92, y0 + g.floorH - 0.10], [z1 - 0.18, z1 - 0.04]);
        for (const mx of [coreX0 + 2.8, coreX1 - 2.8]) addFrame([mx - 0.04, mx + 0.04], [y0 + 0.92, y0 + g.floorH - 0.10], [z1 - 0.16, z1 + 0.02]);
        addFrame([coreX0 + 1.65, coreX1 - 1.65], [y0 + 2.0, y0 + 2.06], [z1 - 0.16, z1 + 0.02]);
      }
    }

    // --- SOUTH LONG FACADE (WEST HALF & EAST HALF — Photo 9 modernist vertical concrete fins + red-brick spandrels!) ---
    const buildFinFacadeSection = (sx0: number, sx1: number, zFace: number, outSign: 1 | -1, isWestHalf: boolean) => {
      const nBays = 4, bayW = (sx1 - sx0) / nBays;
      const zOut = zFace + outSign * 0.44;
      const zFinR: Range = outSign > 0 ? [zFace - 0.12, zOut] : [zOut, zFace + 0.12];
      const zWallR: Range = outSign > 0 ? [zFace - 0.25, zFace] : [zFace, zFace + 0.25];
      const zGlR: Range = outSign > 0 ? [zFace - 0.30, zFace - 0.18] : [zFace + 0.18, zFace + 0.30];

      // Continuous vertical end columns framing this half
      addPlaster([sx0 - 0.18, sx0 + 0.24], [0, roofTop], zFinR);
      addPlaster([sx1 - 0.24, sx1 + 0.18], [0, roofTop], zFinR);

      for (let f = 0; f < g.floors; f++) {
        const y0 = f * g.floorH;
        const isTop = f === g.floors - 1;
        const isJaliBand = isTop || (isWestHalf && f === 3); // Floor 10 & Floor 4 west-half red-brick jali accent (Photo 9!)

        // Protruding horizontal concrete floor slab sunshade
        addPlaster([sx0, sx1], [y0 - 0.12, y0 + 0.14], zFinR);
        if (isTop) addPlaster([sx0, sx1], [y0 + g.floorH - 0.18, roofTop], zFinR);

        for (let bi = 0; bi < nBays; bi++) {
          const bx0 = sx0 + bi * bayW, bx1 = bx0 + bayW;
          // Main structural bay column
          if (bi > 0) addPlaster([bx0 - 0.14, bx0 + 0.14], [y0 + 0.12, y0 + g.floorH - 0.10], zFinR);

          if (isTop) {
            // Top floor (Floor 10): open concrete pergola loggia with perforated red-brick jali parapet (Photo 9 top!)
            addJali([bx0 + 0.14, bx1 - 0.14], [y0 + 0.14, y0 + 1.18], zWallR);
            addPlaster([bx0 + 0.14, bx1 - 0.14], [y0 + 1.18, y0 + 1.28], zWallR);
          } else {
            // Floors 1-9: 3 narrow vertical concrete fin modules per bay (exact rhythmic egg-crate grid in Photo 9!)
            const nMods = 3, modW = (bx1 - bx0) / nMods;
            for (let mi = 0; mi < nMods; mi++) {
              const mx0 = bx0 + mi * modW, mx1 = mx0 + modW;
              if (mi > 0) addPlaster([mx0 - 0.08, mx0 + 0.08], [y0 + 0.14, y0 + g.floorH - 0.12], zFinR);
              // Red terracotta brick spandrel (or jali on Floor 4 west half)
              if (isJaliBand) {
                addJali([mx0 + 0.08, mx1 - 0.08], [y0 + 0.14, y0 + 1.05], zWallR);
              } else {
                addBrick([mx0 + 0.08, mx1 - 0.08], [y0 + 0.14, y0 + 0.88], zWallR);
              }
              // Recessed dark-glass window + white aluminum frame
              const wy0 = isJaliBand ? y0 + 1.06 : y0 + 0.88, wy1 = y0 + g.floorH - 0.16;
              addGlass([mx0 + 0.10, mx1 - 0.10], [wy0, wy1], zGlR);
              const fZ: Range = outSign > 0 ? [zFace - 0.22, zFace - 0.12] : [zFace + 0.12, zFace + 0.22];
              addFrame([mx0 + 0.08, mx1 - 0.08], [wy0, wy0 + 0.06], fZ);
              addFrame([mx0 + 0.08, mx1 - 0.08], [wy1 - 0.06, wy1], fZ);
              addFrame([(mx0 + mx1) / 2 - 0.03, (mx0 + mx1) / 2 + 0.03], [wy0, wy1], fZ);
            }
          }
        }
      }
    };

    // South facade of South Wing (West half + East half around central core)
    buildFinFacadeSection(x0 + 1.9, coreX0, z1, 1, true);
    buildFinFacadeSection(coreX1, x1 - 0.2, z1, 1, false);
    // North courtyard facade of South Wing (west of East Connecting Wing)
    buildFinFacadeSection(x0 + 2.2, g.east.x0, z0, -1, false);
    // East gable of South Wing
    addBrick([x1 - 0.4, x1], [0, totalH], [z0, z1]);
    for (let f = 1; f <= g.floors; f++) addPlaster([x1 - 0.45, x1 + 0.08], [f * g.floorH - 0.12, f * g.floorH + 0.12], [z0, z1]);
  }

  // =========================================================================
  // 2. NORTH / BACK 10-STORY WING (e1: x = -202.0..-151.0, z = -191.5..-178.0)
  //    Left tall block in Photos 1, 2, 3, 5, 6, 8: white SW elevator tower + red-brick NW end + 11 red-balcony bays
  // =========================================================================
  {
    const { x0, x1, z0, z1 } = g.north;
    // Recessed main building core
    addDark([x0 + 5.6, x1 - 0.4], [0, totalH], [z0 + 0.55, z1 - 0.75]);
    addDark([x0 + 0.4, x1 - 0.4], [totalH - 0.25, totalH + 0.02], [z0 + 0.4, z1 - 0.4]);

    // (a) Iconic Tall Smooth Pale-Grey/White SW Elevator/Stair Tower (left side of Back Wing in Photos 1-3, 5-6, 8!)
    const towerX1 = x0 + 5.6, towerZ0 = z1 - 6.6, towerH = roofTop + 2.1;
    addPlaster([x0, towerX1], [0, towerH], [towerZ0, z1 + 0.18]);
    addPlaster([x0 - 0.18, towerX1 + 0.18], [towerH - 0.28, towerH + 0.06], [towerZ0 - 0.14, z1 + 0.34]); // crisp top cornice
    // (b) Exposed Red-Terracotta Brick NW End Block behind the white stair tower (clearly seen on far left of Photos 1-3, 5-6, 8!)
    addRelief([x0 + 0.2, towerX1], [0, totalH], [z0, towerZ0]);
    for (let f = 1; f <= g.floors; f++) {
      addPlaster([x0 + 0.12, towerX1 + 0.06], [f * g.floorH - 0.12, f * g.floorH + 0.12], [z0 - 0.06, towerZ0]);
    }
    addPlaster([x0 + 0.12, towerX1 + 0.06], [totalH, roofTop], [z0 - 0.06, towerZ0]);

    // (c) South Long Facade (11 repeating recessed red-brick-balcony bays across towerX1 .. x1 — exact match to Photos 1-3, 5-6, 8!)
    const nBays = 11, span = x1 - 0.3 - towerX1, bayW = span / nBays;
    addPlaster([towerX1, x1 + 0.06], [totalH, roofTop], [z1 - 0.35, z1 + 0.10]); // top parapet
    addPlaster([x0, x1 + 0.06], [totalH, roofTop], [z0 - 0.06, z0 + 0.35]);
    for (let f = 0; f < g.floors; f++) {
      const y0 = f * g.floorH;
      // Continuous horizontal off-white concrete balcony floor slab
      addPlaster([towerX1, x1 + 0.04], [y0 - 0.13, y0 + 0.15], [z1 - 0.78, z1 + 0.14]);
      addPlaster([towerX1, x1 + 0.04], [y0 - 0.13, y0 + 0.15], [z0 - 0.14, z0 + 0.55]);
      for (let bi = 0; bi < nBays; bi++) {
        const bx0 = towerX1 + bi * bayW, bx1 = bx0 + bayW;
        // White vertical structural fin column
        addPlaster([bx0 - 0.15, bx0 + 0.15], [y0 + 0.14, y0 + g.floorH - 0.12], [z1 - 0.75, z1 + 0.12]);
        addPlaster([bx0 - 0.15, bx0 + 0.15], [y0 + 0.14, y0 + g.floorH - 0.12], [z0 - 0.12, z0 + 0.55]);
        // South balcony: perforated red-terracotta brick balustrade railing + recessed window behind (Photos 1-3, 5-6, 8!)
        addJali([bx0 + 0.15, bx1 - 0.15], [y0 + 0.15, y0 + 1.12], [z1 - 0.18, z1 + 0.02]);
        addPlaster([bx0 + 0.15, bx1 - 0.15], [y0 + 1.12, y0 + 1.22], [z1 - 0.20, z1 + 0.05]);
        addGlass([bx0 + 0.45, bx1 - 0.45], [y0 + 0.9, y0 + g.floorH - 0.28], [z1 - 0.80, z1 - 0.68]);
        // North facade matching brick spandrel + window
        addBrick([bx0 + 0.15, bx1 - 0.15], [y0 + 0.15, y0 + 0.92], [z0 - 0.02, z0 + 0.18]);
        addGlass([bx0 + 0.35, bx1 - 0.35], [y0 + 0.92, y0 + g.floorH - 0.24], [z0 + 0.18, z0 + 0.30]);
      }
      addPlaster([x1 - 0.25, x1 + 0.06], [y0, y0 + g.floorH], [z1 - 0.75, z1 + 0.12]);
    }
    // Central white rooftop stair/lift penthouse machine room on North Wing (clearly visible in Photos 1-3, 5-6, 8!)
    const midNX = (towerX1 + x1) / 2;
    addPlaster([midNX - 4.4, midNX + 4.4], [totalH, roofTop + 3.2], [z0 + 2.6, z1 - 2.6]);
    addPlaster([midNX - 4.7, midNX + 4.7], [roofTop + 3.1, roofTop + 3.4], [z0 + 2.3, z1 - 2.3]);
    // East gable of North Wing
    addBrick([x1 - 0.4, x1], [0, totalH], [z0, z1]);
  }

  // =========================================================================
  // 3. EAST CONNECTING 10-STORY WING (e2: x = -164.5..-151.0, z = -178.0..-136.5)
  //    Connects North Wing & South Wing cleanly at the east end (visible in Photo 6 & Photo 8!)
  // =========================================================================
  {
    const { x0, x1, z0, z1 } = g.east;
    addDark([x0 + 0.55, x1 - 0.55], [0, totalH], [z0, z1]);
    addDark([x0 + 0.3, x1 - 0.3], [totalH - 0.25, totalH + 0.02], [z0, z1]);
    addPlaster([x0 - 0.06, x0 + 0.35], [totalH, roofTop], [z0, z1]);
    addPlaster([x1 - 0.35, x1 + 0.06], [totalH, roofTop], [z0, z1]);

    const nBays = 9, bayL = (z1 - z0) / nBays;
    for (let f = 0; f < g.floors; f++) {
      const y0 = f * g.floorH;
      const isTop = f === g.floors - 1;
      // West (courtyard) & East (Sufia Kamal side) horizontal floor slabs
      addPlaster([x0 - 0.25, x0 + 0.45], [y0 - 0.12, y0 + 0.14], [z0, z1]);
      addPlaster([x1 - 0.45, x1 + 0.25], [y0 - 0.12, y0 + 0.14], [z0, z1]);
      for (let bi = 0; bi < nBays; bi++) {
        const bz0 = z0 + bi * bayL, bz1 = bz0 + bayL;
        addPlaster([x0 - 0.24, x0 + 0.45], [y0 + 0.14, y0 + g.floorH - 0.12], [bz0 - 0.14, bz0 + 0.14]);
        addPlaster([x1 - 0.45, x1 + 0.24], [y0 + 0.14, y0 + g.floorH - 0.12], [bz0 - 0.14, bz0 + 0.14]);
        if (isTop) {
          addJali([x0 - 0.02, x0 + 0.18], [y0 + 0.14, y0 + 1.15], [bz0 + 0.14, bz1 - 0.14]);
          addJali([x1 - 0.18, x1 + 0.02], [y0 + 0.14, y0 + 1.15], [bz0 + 0.14, bz1 - 0.14]);
        } else {
          addBrick([x0 - 0.02, x0 + 0.18], [y0 + 0.14, y0 + 0.90], [bz0 + 0.14, bz1 - 0.14]);
          addGlass([x0 + 0.18, x0 + 0.30], [y0 + 0.90, y0 + g.floorH - 0.18], [bz0 + 0.22, bz1 - 0.22]);
          addBrick([x1 - 0.18, x1 + 0.02], [y0 + 0.14, y0 + 0.90], [bz0 + 0.14, bz1 - 0.14]);
          addGlass([x1 - 0.30, x1 - 0.18], [y0 + 0.90, y0 + g.floorH - 0.18], [bz0 + 0.22, bz1 - 0.22]);
        }
      }
    }
    // East wing rooftop stair penthouse (visible above TSC roof in Photo 6!)
    const midEZ = (z0 + z1) / 2;
    addPlaster([x0 + 1.8, x1 - 1.8], [totalH, roofTop + 3.0], [midEZ - 4.2, midEZ + 4.2]);
  }

  // =========================================================================
  // 4. COMPOUND BOUNDARY WALL (Exposed Red Brick + White Piers + Coiled Razor Wire, Photos 5 & 8)
  // =========================================================================
  const m = new THREE.Matrix4();
  for (const line of g.walls) {
    line.slice(1).forEach((b, i) => {
      const a = line[i], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      const rot = Math.atan2(-dz, dx);
      m.makeRotationY(rot).setPosition(a[0], 0, a[1]);
      const pushMat = (arr: THREE.BufferGeometry[], x: Range, y: Range, z: Range, us = 2.0, vs = 1.4) => {
        arr.push(uvBox(x, y, z, us, vs).applyMatrix4(m));
      };
      // Exposed red brick wall body + light-grey plinth & top coping
      pushMat(brickGeos, [0, len], [0.22, 1.98], [-0.11, 0.11], 1.8, 1.2);
      pushMat(plasterGeos, [0, len], [0, 0.22], [-0.14, 0.14]);
      pushMat(plasterGeos, [0, len], [1.98, 2.12], [-0.16, 0.16]);
      // White vertical piers every ~3.4m
      const nPiers = Math.max(1, Math.round(len / 3.4));
      for (let k = 0; k <= nPiers; k++) {
        const px = (k * len) / nPiers;
        pushMat(plasterGeos, [px - 0.16, px + 0.16], [0, 2.18], [-0.18, 0.18]);
      }
      // Coiled metallic silver concertina razor wire along the top of the wall (Photo 8 bottom-right!)
      for (let wx = 0.28; wx < len - 0.2; wx += 0.34) {
        wireGeos.push(new THREE.TorusGeometry(0.24, 0.014, 4, 10).rotateY(0.45).translate(wx, 2.34, 0).applyMatrix4(m));
      }
    });
  }
  // Small red-brick & white-plaster corner guardroom/entry box (Photo 8 bottom-right!)
  addBrick([-160.2, -155.8], [0.25, 2.55], [-113.6, -110.0]);
  addPlaster([-160.5, -155.5], [2.55, 2.82], [-113.9, -109.7]);
  addPlaster([-160.3, -155.7], [0, 0.25], [-113.7, -109.9]);

  // =========================================================================
  // MERGE & MOUNT ALL PBR MESHES
  // =========================================================================
  const addMerged = (parts: THREE.BufferGeometry[], material: THREE.Material, cast = true) => {
    if (!parts.length) return;
    const merged = mergeGeometries(parts.map((geo) => (geo.index ? geo.toNonIndexed() : geo)), false);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  const envMap = campusEnvMap();
  const glassMaps = getGlassSurfaceMaps();
  const hallGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x222c34,
    roughness: 0.14,
    roughnessMap: glassMaps.roughnessMap,
    normalMap: glassMaps.normalMap,
    normalScale: new THREE.Vector2(0.08, 0.08),
    metalness: 0.32,
    clearcoat: 0.85,
    clearcoatRoughness: 0.09,
    envMap,
    envMapIntensity: 1.45,
  });
  hallGlassMat.userData.noAutoNoise = true;

  addMerged(plasterGeos, new THREE.MeshStandardMaterial({ color: 0xdce0e4, roughness: 0.82, metalness: 0.02, envMap, envMapIntensity: 0.3 }));
  addMerged(darkPlasterGeos, new THREE.MeshStandardMaterial({ color: 0x7c8286, roughness: 0.9, metalness: 0.02 }));
  addMerged(brickGeos, makeHallBrickMat(aniso, false));
  addMerged(reliefBrickGeos, makeHallBrickMat(aniso, true));
  addMerged(jaliGeos, makeHallJaliMat(aniso));
  addMerged(frameGeos, new THREE.MeshStandardMaterial({ color: 0xf0f2f4, roughness: 0.35, metalness: 0.42, envMap, envMapIntensity: 0.75 }));
  addMerged(glassGeos, hallGlassMat, false);
  addMerged(wireGeos, new THREE.MeshStandardMaterial({ color: 0xbac0c6, roughness: 0.35, metalness: 0.82, envMap, envMapIntensity: 1.1 }), false);

  return group;
}
