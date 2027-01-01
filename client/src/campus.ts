import * as THREE from 'three';
import type { Pt } from '../../shared/map.ts';
import {
  BENCHES, CAMPUS_FENCES, EASYBIKES, FLOODLIGHTS, FLOWER_BED, GOALS, LAMPS, MEMORIAL, NORTH_POLES,
} from '../../shared/campus-props.ts';
import { Painter } from './paint.ts';
import { campusEnvMap, getGatePbrKit } from './pbr.ts';
import { clock, daylight, SKY, SUN } from './sky.ts';
import { afterGround } from './ground.ts';
import { WATER_Y } from './water-reflection.ts';
import { canvasTexture, pstuLogoTexture } from './textures.ts';
import { BushBatch } from './trees.ts';
import { besideRoads, type RoadShape } from '../../shared/roads.ts';

const WHITE = 0xf0eee6, STEEL = 0xaeb4b5;

/** Walls, benches, lamps, goals, buses and gardens seen on Street View away from the main road. */
export function createCampusDetails(roads: Map<string, RoadShape>): THREE.Group {
  const group = new THREE.Group(), p = new Painter();
  let seed = 23;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wires: number[] = [], mesh: number[] = [], meshUv: number[] = [];

  for (const { line, height, style } of CAMPUS_FENCES) line.slice(1).forEach((b, i) => {
    const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 3));
    p.at(a[0], a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0])); // x runs along the wall
    const at = (s: number, y: number) => [a[0] + ((b[0] - a[0]) * s) / len, y, a[1] + ((b[1] - a[1]) * s) / len];
    if (style === 'mesh') {
      for (let k = 0; k <= n; k++) p.box([(k * len) / n - 0.04, (k * len) / n + 0.04], [0, height + 0.25], [-0.04, 0.04], 0x1f7a45);
      for (const y of [0.15, height / 2, height]) p.box([0, len], [y, y + 0.05], [-0.025, 0.025], 0x2a8a50);
      const q = [at(0, 0.15), at(len, 0.15), at(len, height), at(0, height)], uv = [[0, 0], [len * 4, 0], [len * 4, height * 4], [0, height * 4]];
      for (const k of [0, 1, 2, 0, 2, 3]) { mesh.push(...q[k]); meshUv.push(...uv[k]); }
      return;
    }
    if (style === 'low-brick') { // low weathered exposed brick wall (~1.05 m) + vertical metal posts and cross-laced barbed wire
      const mh = 1.05;
      p.box([0, len], [0, mh], [-0.1, 0.1], 0x874432);
      p.box([0, len], [0, 0.25], [-0.12, 0.12], 0x5c473e);
      p.box([0, len], [mh, mh + 0.08], [-0.14, 0.14], 0xb2b0a8);
      for (let k = 0; k <= n; k++) {
        const x = (k * len) / n;
        p.box([x - 0.16, x + 0.16], [0, mh + 0.1], [-0.16, 0.16], 0x944b38);
        p.box([x - 0.025, x + 0.025], [mh + 0.08, height], [-0.025, 0.025], 0x43464a);
      }
      for (const y of [mh + 0.32, mh + 0.58, mh + 0.84, height - 0.05]) wires.push(...at(0, y), ...at(len, y));
      for (let k = 0; k < n; k++) { // cross-laced barbed wire between adjacent posts
        const s0 = (k * len) / n, s1 = ((k + 1) * len) / n;
        wires.push(...at(s0, mh + 0.2), ...at(s1, height - 0.08), ...at(s1, mh + 0.2), ...at(s0, height - 0.08));
      }
      return;
    }
    const brick = style === 'brick';
    p.box([0, len], [0, height], [-0.08, 0.08], brick ? 0x93503c : 0xe6e4dc);
    p.box([0, len], [0, 0.35], [-0.11, 0.11], brick ? 0x77736a : 0xb9b5aa);
    p.box([0, len], [height, height + 0.1], [-0.16, 0.16], 0xb5b1a6);
    for (let k = 0; k <= n; k++) {
      const x = (k * len) / n;
      p.box([x - 0.16, x + 0.16], [0, height + 0.18], [-0.16, 0.16], brick ? 0xa9a59a : 0xf2f0ea);
      if (brick && height > 1.7) p.rod([x, height, 0], [x, height + 0.6, 0.3], 0.03, 0x5c5a55, 4);
    }
    if (brick && height > 1.7) for (const y of [0.35, 0.6]) wires.push(...at(0, height + y), ...at(len, height + y)); // barbed wire
  });

  for (const { at, a, style } of BENCHES) {
    p.at(at[0], at[1], a);
    if (style === 'pstu') { // PSTU concrete park bench: raw grey plinth, green seat & backrest frame with maroon & ochre center stripe
      const SX = 2.0, SY = 1.45, SZ = 1.75;
      const green = 0x126939, seatTop = 0x167842, maroon = 0x7d1f22, ochre = 0xc99a32, base = 0x828780;
      const b = (x: [number, number], y: [number, number], z: [number, number], col: number) =>
        p.bevelBox([x[0] * SX, x[1] * SX], [y[0] * SY, y[1] * SY], [z[0] * SZ, z[1] * SZ], col, 0.028);
      b([-0.86, 0.86], [0, 0.36], [-0.22, 0.22], base); // solid concrete plinth
      b([-0.98, 0.98], [0.36, 0.46], [-0.31, 0.30], green); // green concrete seat slab
      b([-0.93, 0.93], [0.46, 0.475], [-0.20, 0.26], seatTop); // green top seating surface
      // Left & right thick vertical concrete end-posts
      for (const [x0, x1] of [[-0.98, -0.82], [0.82, 0.98]]) b([x0, x1], [0.46, 1.02], [-0.31, -0.21], green);
      // Center vertical concrete post (ochre center + flanking maroon bands)
      b([-0.07, 0.07], [0.46, 1.025], [-0.315, -0.205], ochre);
      for (const [x0, x1] of [[-0.21, -0.07], [0.07, 0.21]]) b([x0, x1], [0.46, 1.02], [-0.312, -0.208], maroon);
      // Top & middle horizontal concrete backrest rails (leaving two open slots on each side)
      for (const [y0, y1] of [[0.60, 0.76], [0.89, 1.02]]) {
        b([-0.82, -0.21], [y0, y1], [-0.31, -0.21], green);
        b([0.21, 0.82], [y0, y1], [-0.31, -0.21], green);
      }
      continue;
    }
    if (style === 'pstu-flat') { // Backless concrete sitting bench along the Paris Road / Lal Komol pond bank
      const green = 0x126939, seatTop = 0x167842, base = 0x828780;
      p.bevelBox([-1.60, 1.60], [0, 0.52], [-0.32, 0.32], base, 0.025); // solid concrete plinth
      p.bevelBox([-1.80, 1.80], [0.52, 0.67], [-0.43, 0.43], green, 0.028); // green concrete seat slab
      p.box([-1.72, 1.72], [0.67, 0.69], [-0.37, 0.37], seatTop); // green top seating surface
      continue;
    }
    if (style === 'red') { p.bevelBox([-0.9, 0.9], [0.38, 0.48], [-0.25, 0.25], 0xb0432f, 0.02); for (const x of [-0.65, 0.65]) p.bevelBox([x - 0.1, x + 0.1], [0, 0.38], [-0.2, 0.2], 0xd9d4c8, 0.015); continue; }
    const seat = style === 'green' ? 0x1f8a4c : 0x55595c, back = style === 'green' ? 0xc8382b : 0x55595c;
    for (const z of [-0.18, 0, 0.18]) p.box([-0.9, 0.9], [0.42, 0.47], [z - 0.07, z + 0.07], seat);
    for (const y of [0.62, 0.82]) p.box([-0.9, 0.9], [y, y + 0.12], [-0.3, -0.25], back);
    for (const x of [-0.8, 0.8]) { p.box([x - 0.04, x + 0.04], [0, 0.95], [-0.31, -0.25], 0x26302b); p.box([x - 0.04, x + 0.04], [0, 0.42], [0.16, 0.22], 0x26302b); }
  }
  for (const [x, z] of LAMPS) {
    p.at(x, z); p.drum(0, 0, 0.14, 0.12, [0, 0.35], 0x3a3f42, 8); p.drum(0, 0, 0.05, 0.04, [0.35, 2.7], STEEL, 8); p.ball(0, 2.88, 0, 0.23, 0xfffdf0, 1);
  }
  for (const [x, z] of FLOODLIGHTS) {
    p.at(x, z, Math.atan2(-285 - x, -50 - z)); p.drum(0, 0, 0.16, 0.09, [0, 11], STEEL, 8); p.box([-1, 1], [10.6, 10.7], [-0.05, 0.05], STEEL);
    for (const u of [-0.7, 0, 0.7]) p.box([u - 0.25, u + 0.25], [10.72, 11.15], [0, 0.2], 0xf4f6f2);
  }
  for (const { at, a } of GOALS) {
    p.at(at[0], at[1], a);
    for (const x of [-3.65, 3.65]) { p.box([x - 0.06, x + 0.06], [0, 2.44], [-0.06, 0.06], 0xffffff); p.rod([x, 2.4, 0], [x, 0, -1.6], 0.03, 0xe6e6e6, 4); }
    p.box([-3.71, 3.71], [2.38, 2.5], [-0.06, 0.06], 0xffffff);
  }
  const easyGlass = new Painter();
  EASYBIKES.forEach(({ at, a }, i) => { // detailed Bangladeshi battery auto-rickshaws (+z is front)
    const body = [0x1c6e42, 0x1c6e42, 0x9e2624, 0x1c6e42, 0x1e5399, 0x1c6e42][i % 6];
    const bodyDark = [0x145230, 0x145230, 0x761b19, 0x145230, 0x153d73, 0x145230][i % 6];
    const seat = 0xa85a3a, seatDark = 0x7a3d24, chrome = 0xd6dce0, canopy = 0x24272a, trim = 0xa5c28a, tire = 0x1c1e20, rim = 0xbac0c4;
    p.at(at[0], at[1], a);
    easyGlass.at(at[0], at[1], a);

    // 1. Chassis floorboard, front step & battery boxes
    p.box([-0.54, 0.54], [0.24, 0.30], [-1.18, 0.68], 0x2a2e30); // dark checkered floor
    p.box([-0.46, 0.46], [0.30, 0.72], [0.02, 0.48], body);      // driver seat battery box
    p.box([-0.52, 0.52], [0.30, 0.72], [-1.24, -0.76], body);    // rear passenger seat box
    p.box([-0.48, 0.48], [0.58, 0.78], [0.68, 1.12], body);      // front nose fairing lower
    p.box([-0.44, 0.44], [0.78, 0.94], [0.84, 1.10], bodyDark);  // upper cowl

    // 2. Terracotta-tan cushioned seats & backrests (driver + rear-facing + rear bench)
    p.box([-0.47, 0.47], [0.72, 0.82], [0.02, 0.50], seat);      // driver bench
    p.box([-0.44, 0.44], [0.88, 1.16], [0.00, 0.08], seatDark);  // driver backrest
    p.box([-0.46, 0.46], [0.72, 0.80], [-0.26, 0.02], seat);     // rear-facing mini bench
    p.box([-0.50, 0.50], [0.72, 0.83], [-1.20, -0.74], seat);    // rear passenger bench
    p.box([-0.48, 0.48], [0.83, 1.24], [-1.26, -1.16], seatDark);// rear backrest

    // 3. Curved front A-pillar arch, tilted windshield & wiper
    const arch: [number, number][] = [[1.10, 0.88], [1.02, 1.20], [0.84, 1.50], [0.56, 1.72], [0.22, 1.82]];
    for (const s of [-1, 1]) {
      for (let k = 0; k < arch.length - 1; k++) {
        const [z0, y0] = arch[k], [z1, y1] = arch[k + 1];
        p.rod([s * 0.48, y0, z0], [s * 0.48, y1, z1], 0.036, body, 6);
      }
      // Vertical chrome grab-post & round side mirror near front
      p.rod([s * 0.55, 0.34, 0.72], [s * 0.55, 1.62, 0.72], 0.02, chrome, 6);
      p.ball(s * 0.55, 1.66, 0.72, 0.035, chrome);
      p.box([s * 0.57 - 0.02, s * 0.57 + 0.02], [1.34, 1.48], [0.68, 0.74], 0x202426);
    }
    // Tilted shiny glass windshield panes + black wiper
    for (let k = 0; k < 3; k++) {
      const [z0, y0] = arch[k], [z1, y1] = arch[k + 1];
      easyGlass.quad([-0.45, y0, z0], [0.45, y0, z0], [0.45, y1, z1], [-0.45, y1, z1], 0xffffff);
      easyGlass.quad([0.45, y0, z0], [-0.45, y0, z0], [-0.45, y1, z1], [0.45, y1, z1], 0xffffff);
    }
    p.rod([0, 1.56, 0.76], [0.18, 1.12, 1.05], 0.014, 0x121416, 4); // windshield wiper
    p.rod([-0.48, 1.82, 0.22], [0.48, 1.82, 0.22], 0.032, body, 6); // top windshield header

    // 4. Center vertical-bar partition frame behind driver + chrome side armrests
    for (let k = -3; k <= 3; k++) p.rod([k * 0.14, 1.14, 0.04], [k * 0.14, 1.78, 0.04], 0.018, body, 5);
    p.box([-0.50, 0.50], [1.14, 1.20], [0.01, 0.07], body);
    for (const s of [-1, 1]) {
      p.rod([s * 0.52, 0.70, 0.04], [s * 0.52, 1.80, 0.04], 0.026, body, 6);
      // Curved chrome armrests beside middle seat
      p.rod([s * 0.54, 1.04, 0.04], [s * 0.54, 1.04, 0.42], 0.018, chrome, 5);
      p.rod([s * 0.54, 1.04, 0.42], [s * 0.54, 0.88, 0.42], 0.018, chrome, 5);
      p.rod([s * 0.54, 0.88, 0.42], [s * 0.54, 0.88, 0.04], 0.018, chrome, 5);
      p.rod([s * 0.54, 1.04, 0.04], [s * 0.54, 1.04, -0.30], 0.018, chrome, 5);
      p.rod([s * 0.54, 1.04, -0.30], [s * 0.54, 0.88, -0.30], 0.018, chrome, 5);
      p.rod([s * 0.54, 0.88, -0.30], [s * 0.54, 0.88, 0.04], 0.018, chrome, 5);
    }

    // 5. Matte black rexine/canvas soft-top roof, rear enclosure & rear window
    p.box([-0.57, 0.57], [1.78, 1.86], [-1.32, 0.24], canopy);
    p.box([-0.58, 0.58], [1.74, 1.78], [-1.33, 0.25], trim); // pale piping trim along canopy edge
    // Rear black canvas enclosure + side curtains
    p.box([-0.57, 0.57], [0.76, 1.78], [-1.32, -1.25], canopy);
    easyGlass.box([-0.26, 0.26], [1.28, 1.56], [-1.33, -1.24], 0xffffff); // rear shiny glass window
    for (const s of [-1, 1]) {
      const sx0 = s < 0 ? -0.57 : 0.51, sx1 = s < 0 ? -0.51 : 0.57;
      p.box([sx0, sx1], [0.76, 1.78], [-1.30, -0.82], canopy); // rear side curtains
      p.box([sx0, sx1], [0.74, 0.78], [-1.31, -0.80], trim);
      // Curved rear wheel fenders (painted green/body)
      p.box([sx0, sx1], [0.56, 0.76], [-1.22, -0.52], body);
    }

    // 6. Chrome tubular front bumper guard, side footsteps & rear wheel guards
    p.rod([-0.54, 0.62, 1.24], [0.54, 0.62, 1.24], 0.022, chrome, 6);
    p.rod([-0.54, 0.78, 1.22], [0.54, 0.78, 1.22], 0.020, chrome, 6);
    for (const x of [-0.46, -0.18, 0.18, 0.46]) p.rod([x, 0.58, 1.23], [x, 0.96, 1.18], 0.016, chrome, 5);
    for (const s of [-1, 1]) {
      p.rod([s * 0.54, 0.62, 1.24], [s * 0.56, 0.62, 0.72], 0.020, chrome, 5);
      p.rod([s * 0.56, 0.26, 0.56], [s * 0.56, 0.26, -0.42], 0.028, chrome, 6); // side step rail
      p.rod([s * 0.59, 0.48, -1.26], [s * 0.59, 0.48, -0.46], 0.018, chrome, 5); // rear wheel chrome guard
      p.rod([s * 0.59, 0.66, -1.10], [s * 0.59, 0.66, -0.58], 0.016, chrome, 5);
    }
    p.rod([-0.58, 0.48, -1.30], [0.58, 0.48, -1.30], 0.022, chrome, 6); // rear chrome bumper

    // 7. Front fork, chrome fender, handlebar, headlight & 3 realistic wheels (rubber tire + silver dish rim)
    p.rod([-0.10, 0.28, 1.05], [-0.08, 0.92, 0.78], 0.026, 0x222528, 6);
    p.rod([0.10, 0.28, 1.05], [0.08, 0.92, 0.78], 0.026, 0x222528, 6);
    p.box([-0.12, 0.12], [0.58, 0.64], [0.84, 1.24], chrome); // front chrome mudguard
    p.rod([-0.34, 0.96, 0.68], [0.34, 0.96, 0.68], 0.02, chrome, 6); // handlebar
    for (const s of [-1, 1]) p.rod([s * 0.24, 0.96, 0.68], [s * 0.36, 0.96, 0.68], 0.028, 0x16181a, 6); // grips
    p.drum(0, 1.02, 0.09, 0.09, [0.80, 0.94], 0xfff4c8, 10); // round headlight
    for (const s of [-1, 1]) p.ball(s * 0.22, 0.84, 1.04, 0.045, 0xf07818); // orange turn indicators
    // Wheels: 1 front + 2 rear with silver steel rims
    for (const [x, z] of [[-0.53, -0.82], [0.53, -0.82], [0, 1.05]] as [number, number][]) {
      p.add(new THREE.CylinderGeometry(0.28, 0.28, 0.13, 16).rotateZ(Math.PI / 2).translate(x, 0.28, z), tire);
      p.add(new THREE.CylinderGeometry(0.17, 0.17, 0.145, 12).rotateZ(Math.PI / 2).translate(x, 0.28, z), rim);
      p.add(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8).rotateZ(Math.PI / 2).translate(x, 0.28, z), 0x2c3034);
    }
  });
  group.add(new THREE.Mesh(easyGlass.mesh().geometry, getGatePbrKit().glass));

  { // "অবদান চিহ্ন" (Obodan Chinho) memorial by First Gate: exact 1:1 PBR replica of the real monument
    const { at, radius, scale, a } = MEMORIAL;
    const kit = getGatePbrKit();
    const envMap = campusEnvMap();
    const obodan = new THREE.Group();
    obodan.position.set(at[0], 0, at[1]);
    obodan.rotation.y = a; // +z faces University Road / First Gate
    obodan.scale.setScalar(scale);

    // 1. Diagonal herringbone terracotta brick tile texture (outer & inner curved bench walls + steps)
    const diagBrickTex = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#e6ddd2'; g.fillRect(0, 0, 256, 256); // crisp white mortar
      const tones = ['#b55330', '#c05b36', '#a84a29', '#bc5733', '#ae4e2c'];
      g.save(); g.translate(128, 128); g.rotate(-Math.PI / 4); g.translate(-240, -240);
      for (let row = 0; row < 20; row++) {
        for (let col = 0; col < 10; col++) {
          g.fillStyle = tones[(row * 5 + col * 3) % tones.length];
          g.fillRect(col * 48 + (row % 2 ? 24 : 0) + 2, row * 22 + 2, 44, 18);
        }
      }
      g.restore();
    });
    diagBrickTex.wrapS = diagBrickTex.wrapT = THREE.RepeatWrapping;
    diagBrickTex.repeat.set(5, 1.4);

    // 2. Vertical terracotta brick tile texture (outer step riser + inner circular planter drum)
    const vertBrickTex = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#e5dcd0'; g.fillRect(0, 0, 256, 256);
      const tones = ['#b65330', '#bf5b37', '#aa4c2a', '#b95632'];
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 10; col++) {
          g.fillStyle = tones[(row * 3 + col * 7) % tones.length];
          g.fillRect(col * 25.6 + 2, row * 64 + 2, 21.6, 60);
        }
      }
    });
    vertBrickTex.wrapS = vertBrickTex.wrapT = THREE.RepeatWrapping;
    vertBrickTex.repeat.set(7, 1);

    // 3. Herringbone brick walkway paving texture (recessed inner walkway floor)
    const floorBrickTex = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#dfd5c8'; g.fillRect(0, 0, 256, 256);
      const tones = ['#a94f30', '#b45838', '#9e472a', '#af5333'];
      const cell = 16;
      for (let gy = -2; gy < 18; gy++) {
        for (let gx = -2; gx < 18; gx++) {
          const horiz = ((gx + gy) & 1) === 0;
          g.fillStyle = tones[(Math.abs(gx * 3 + gy * 5)) % tones.length];
          g.fillRect(gx * cell + 1, gy * cell + 1, (horiz ? cell * 2 : cell) - 2, (horiz ? cell : cell * 2) - 2);
        }
      }
    });
    floorBrickTex.wrapS = floorBrickTex.wrapT = THREE.RepeatWrapping;
    floorBrickTex.repeat.set(3.5, 3.5);

    // 4. White terrazzo bench coping with scattered small black square marble chips (real photo detail!)
    const terrazzoTex = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#edece6'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = rnd() < 0.5 ? '#d4d3cc66' : '#ffffff66';
        g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
      }
      // Small dark charcoal square chips scattered on the white concrete bench top
      for (let i = 0; i < 65; i++) {
        const cx = rnd() * 240, cy = rnd() * 240, sz = 8 + rnd() * 8;
        g.save(); g.translate(cx, cy); g.rotate(rnd() * 0.4);
        g.fillStyle = rnd() < 0.7 ? '#22262a' : '#40464c';
        g.fillRect(-sz / 2, -sz / 2, sz, sz);
        g.restore();
      }
    });
    terrazzoTex.wrapS = terrazzoTex.wrapT = THREE.RepeatWrapping;
    terrazzoTex.repeat.set(1.6, 1.6);

    // 5. White veined Carrara marble texture for the stele & sloped base
    const marbleTex = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#f2f3f4'; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = '#aeb4bc55';
      for (let i = 0; i < 16; i++) {
        g.lineWidth = 1.5 + rnd() * 4;
        g.beginPath();
        let vx = rnd() * 256, vy = 0;
        g.moveTo(vx, vy);
        for (let k = 1; k <= 6; k++) { vx += (rnd() - 0.5) * 44; vy = (k / 6) * 256; g.lineTo(vx, vy); }
        g.stroke();
      }
    });
    marbleTex.wrapS = marbleTex.wrapT = THREE.RepeatWrapping;

    const diagBrickMat = new THREE.MeshStandardMaterial({ map: diagBrickTex, bumpMap: diagBrickTex, bumpScale: 0.04, roughness: 0.72, metalness: 0.04, envMap, envMapIntensity: 0.4 });
    const vertBrickMat = new THREE.MeshStandardMaterial({ map: vertBrickTex, bumpMap: vertBrickTex, bumpScale: 0.04, roughness: 0.72, metalness: 0.04, envMap, envMapIntensity: 0.4 });
    const floorBrickMat = new THREE.MeshStandardMaterial({ map: floorBrickTex, bumpMap: floorBrickTex, bumpScale: 0.03, roughness: 0.76, metalness: 0.04, envMap, envMapIntensity: 0.35 });
    const terrazzoMat = new THREE.MeshStandardMaterial({ map: terrazzoTex, roughness: 0.48, metalness: 0.05, envMap, envMapIntensity: 0.55 });
    const marbleMat = new THREE.MeshStandardMaterial({ map: marbleTex, roughness: 0.18, metalness: 0.06, envMap, envMapIntensity: 0.95 });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x356e28, roughness: 0.92, metalness: 0.0 });

    /** Helper to extrude a curved annular arc wall from angle `start` sweeping `sweep` radians (0 = +z front). */
    const arcWall = (rIn: number, rOut: number, y0: number, y1: number, start: number, sweep: number, mat: THREE.Material) => {
      const segs = 24, shape = new THREE.Shape();
      for (let i = 0; i <= segs; i++) {
        const ang = start + (sweep * i) / segs;
        const x = Math.sin(ang) * rOut, y = Math.cos(ang) * rOut;
        if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
      }
      for (let i = segs; i >= 0; i--) {
        const ang = start + (sweep * i) / segs;
        shape.lineTo(Math.sin(ang) * rIn, Math.cos(ang) * rIn);
      }
      shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      g.translate(0, y0, 0);
      return new THREE.Mesh(g, mat);
    };

    const rOut = radius + 0.08;   // 2.68 m outer bench wall radius
    const rIn = radius - 0.24;    // 2.36 m inner face of bench wall
    const rStep = radius + 0.52;  // 3.12 m wide front lower curved step
    const rDrum = 1.48;           // inner circular grass planter drum radius

    // 1. Wide curved front lower brick step (y = 0..0.24 m) + recessed circular herringbone brick courtyard floor (y = 0..0.44 m)
    obodan.add(
      arcWall(rIn - 0.1, rStep, 0, 0.24, -1.65, 3.30, vertBrickMat),
      new THREE.Mesh(new THREE.CylinderGeometry(rIn + 0.04, rIn + 0.06, 0.44, 36).translate(0, 0.22, 0), floorBrickMat),
    );

    // 2. TWO curved outer bench walls (left wing & right wing — open at front for steps AND open at back toward pond!)
    const wings: [number, number][] = [
      [0.34, 1.88],   // right curved wing
      [-2.22, 1.88],  // left curved wing
    ];
    for (const [start, sweep] of wings) {
      obodan.add(
        arcWall(rIn, rOut, 0.24, 0.90, start, sweep, diagBrickMat),
        arcWall(rIn - 0.06, rOut + 0.07, 0.90, 1.04, start - 0.02, sweep + 0.04, terrazzoMat),
      );
    }

    // 3. Central front steps rising from lower step (0.24) into recessed courtyard floor (0.44)
    obodan.add(
      new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.22, 0.44).translate(0, 0.35, rOut - 0.08), diagBrickMat),
    );

    // Small white marble inauguration plaque on the LEFT front curved brick wall ("অবদান চিহ্ন · প্রফেসর ড. কাজী রফিকুল ইসলাম")
    const smallPlaqueTex = canvasTexture(256, 176, (g) => {
      g.fillStyle = '#f2f3f4'; g.fillRect(0, 0, 256, 176);
      g.strokeStyle = '#363b40'; g.lineWidth = 4; g.strokeRect(6, 6, 244, 164);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#181c20';
      g.font = '700 26px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('অবদান চিহ্ন', 128, 44);
      g.font = '600 18px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('উদ্বোধন করেন', 128, 78);
      g.font = '700 19px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('প্রফেসর ড. কাজী রফিকুল ইসলাম', 128, 112);
      g.fillStyle = '#4a5056'; g.font = '500 14px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('ভাইস-চ্যান্সেলর · পবিপ্রবি', 128, 144);
    });
    const smallPlaque = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.40, 0.035),
      new THREE.MeshStandardMaterial({ map: smallPlaqueTex, roughness: 0.22, metalness: 0.05, envMap }),
    );
    smallPlaque.position.set(-1.38, 0.62, rOut - 0.34);
    smallPlaque.rotation.y = -0.52;
    obodan.add(smallPlaque);

    // 4. Inner circular raised vertical-brick planter drum filled with lush green grass
    obodan.add(
      new THREE.Mesh(new THREE.CylinderGeometry(rDrum, rDrum + 0.03, 0.56, 36).translate(0, 0.72, 0), vertBrickMat),
      new THREE.Mesh(new THREE.CylinderGeometry(rDrum - 0.14, rDrum - 0.14, 0.06, 32).translate(0, 0.99, 0), grassMat),
      // Green grass pockets on left & right sides inside the outer wings
      arcWall(rDrum + 0.06, rIn - 0.06, 0.44, 0.49, 1.05, 1.15, grassMat),
      arcWall(rDrum + 0.06, rIn - 0.06, 0.44, 0.49, -2.20, 1.15, grassMat),
    );

    // 5. White veined marble base with sloped front apron + lush GREEN GRASS "P S T U" letters!
    const baseShape = new THREE.Shape();
    baseShape.moveTo(-0.48, 0);
    baseShape.lineTo(0.84, 0);
    baseShape.lineTo(0.84, 0.16);
    baseShape.lineTo(0.42, 0.58);
    baseShape.lineTo(-0.48, 0.58);
    baseShape.closePath();
    const baseGeo = new THREE.ExtrudeGeometry(baseShape, { depth: 2.16, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
    baseGeo.rotateY(-Math.PI / 2);
    baseGeo.translate(1.08, 1.00, 0);
    obodan.add(new THREE.Mesh(baseGeo, marbleMat));

    // Sloped marble apron face with lush green grass-filled "P S T U" letters (exact match to real Photo 2!)
    const pstuTex = canvasTexture(512, 160, (g) => {
      g.fillStyle = '#f2f3f5'; g.fillRect(0, 0, 512, 160);
      // Subtle marble veins
      g.strokeStyle = '#c0c6ce55'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(40, 0); g.lineTo(95, 160); g.moveTo(310, 0); g.lineTo(260, 160); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      // Recessed shadow under turf letters
      g.fillStyle = '#1f3e16'; g.font = '900 116px "Arial Black", Arial, sans-serif';
      g.fillText('P S T U', 258, 90);
      // Lush green grass/turf fill inside the letters
      const turf = g.createLinearGradient(0, 30, 0, 130);
      turf.addColorStop(0, '#5a9436');
      turf.addColorStop(0.5, '#417624');
      turf.addColorStop(1, '#2f5b1a');
      g.fillStyle = turf;
      g.fillText('P S T U', 256, 86);
    });
    const apronPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.08, 0.54),
      new THREE.MeshStandardMaterial({ map: pstuTex, roughness: 0.28, metalness: 0.04, envMap, envMapIntensity: 0.75 }),
    );
    apronPlane.position.set(0, 1.40, 0.675);
    apronPlane.rotation.x = -0.785;
    obodan.add(apronPlane);

    // Thin polished black granite horizontal band + upper white veined marble stele tablet
    obodan.add(
      new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.12, 0.50).translate(0, 1.64, 0.06), kit.granite),
      new THREE.Mesh(new THREE.BoxGeometry(2.20, 1.24, 0.44).translate(0, 2.32, 0.04), marbleMat),
    );

    // Upper veined marble stele front face matching exact real-photo typography & dark slate ink
    const steleTex = canvasTexture(1024, 580, (g) => {
      g.fillStyle = '#f2f3f5'; g.fillRect(0, 0, 1024, 580);
      // Soft grey Carrara marble veining
      g.strokeStyle = '#b4bcc660';
      for (let i = 0; i < 14; i++) {
        g.lineWidth = 4 + (i % 3) * 4;
        g.beginPath();
        g.moveTo((i * 89) % 1024, 0);
        g.bezierCurveTo((i * 131) % 1024, 190, ((i + 3) * 113) % 1024, 380, ((i + 5) * 97) % 1024, 580);
        g.stroke();
      }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#2d343a'; g.font = '600 22px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('বিসমিল্লাহির রাহমানির রাহিম', 512, 34);
      g.fillStyle = '#1d242a'; g.font = '700 60px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('অবদান চিহ্ন', 512, 92);
      g.fillStyle = '#182026'; g.font = '700 50px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 512, 168);
      // Left & right framed heritage plaques flanking the central PSTU crest
      for (const [px, title] of [[44, 'পটুয়াখালী কৃষি কলেজ'], [648, 'ভিত্তিপ্রস্তর ও প্রতিষ্ঠা']] as const) {
        g.fillStyle = '#f8f9faee'; g.fillRect(px, 224, 332, 296);
        g.strokeStyle = '#23282e'; g.lineWidth = 5; g.strokeRect(px, 224, 332, 296);
        g.fillStyle = '#181e24'; g.font = '700 28px "Noto Sans Bengali", "Nirmala UI", sans-serif';
        g.fillText(title, px + 166, 272);
        g.fillStyle = '#525960';
        for (let row = 0; row < 5; row++) g.fillRect(px + 34, 316 + row * 34, 264 - (row % 2) * 36, 9);
      }
    });
    const steleFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.14, 1.20).translate(0, 2.32, 0.268),
      new THREE.MeshStandardMaterial({ map: steleTex, roughness: 0.20, metalness: 0.05, envMap, envMapIntensity: 0.9 }),
    );
    const steleLogo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.50).translate(0, 2.12, 0.28),
      new THREE.MeshStandardMaterial({ map: pstuLogoTexture(), transparent: true, alphaTest: 0.08, roughness: 0.25 }),
    );
    obodan.add(steleFace, steleLogo);

    // 6. Iconic campus speed-limit sign ("সর্বোচ্চ গতিসীমা ১৫ কিঃমিঃ") standing right beside the monument (kept at real-world scale)
    const signGroup = new THREE.Group();
    signGroup.position.set(at[0], 0, at[1]);
    signGroup.rotation.y = a;
    const sx = 3.45 * scale, sz = 0.9 * scale;
    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.55, 8).translate(sx, 0.775, sz), kit.steel);
    const speedTex = canvasTexture(256, 220, (g) => {
      g.fillStyle = '#f6f5f0'; g.fillRect(0, 0, 256, 220);
      g.strokeStyle = '#c83428'; g.lineWidth = 14;
      g.beginPath(); g.arc(128, 110, 92, 0, Math.PI * 2); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1b2024';
      g.font = '700 24px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('সর্বোচ্চ গতিসীমা', 128, 68);
      g.font = '900 66px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('১৫', 128, 118);
      g.font = '700 22px "Noto Sans Bengali", "Nirmala UI", sans-serif';
      g.fillText('কিঃমিঃ', 128, 164);
    });
    const speedSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.64, 0.035).translate(sx, 1.68, sz),
      new THREE.MeshStandardMaterial({ map: speedTex, roughness: 0.35, metalness: 0.1, envMap }),
    );
    signGroup.add(signPole, speedSign);

    group.add(obodan, signGroup);
  }
  const bushes = new BushBatch();
  { // Oval flower bed in the garden of Sher e Bangla Hall
    const { at, rx, rz } = FLOWER_BED;
    p.at(at[0], at[1]);
    p.add(new THREE.CylinderGeometry(1, 1, 0.35, 28).scale(rx, 1, rz).translate(0, 0.175, 0), 0x9a5a4a);
    p.add(new THREE.CylinderGeometry(1, 1, 0.37, 28).scale(rx - 0.3, 1, rz - 0.3).translate(0, 0.19, 0), 0x5a4634);
    for (let i = 0; i < 60; i++) {
      const t = rnd() * 6.28, r = Math.sqrt(rnd()) * 0.88, x = at[0] + Math.cos(t) * rx * r, z = at[1] + Math.sin(t) * rz * r;
      bushes.bush(x, 0.52, z, 0.32, 0x3d7c30, 3);
      bushes.bush(x, 0.78, z, 0.15, [0xf0a020, 0xf0c93a, 0xd8352c][i % 3], 2);
    }
  }
  const beside = besideRoads(roads);
  /** Clipped or leafy hedge along a line; it gives way to roads. */
  const hedge = (a: Pt, b: Pt, colors: number[], size: number) => {
    const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (size * 1.1));
    for (let k = 0; k <= n; k++) {
      const at = beside([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], size * 1.2), big = size * (0.85 + rnd() * 0.3), color = colors[Math.floor(rnd() * colors.length)];
      if (at) bushes.bush(at[0], size * 0.65, at[1], big, color, 4);
    }
  };
  const croton = [0x5f7a2a, 0x8a7a2a, 0xb08a2c, 0x4c6f2c, 0x9a4a2a];
  hedge([-181, 26.7], [-112, 34.2], croton, 0.65); hedge([-90, 36.2], [-52, 40], croton, 0.65); // garden edge north of Nil Komol
  for (const x of [507.6, 514.4]) hedge([x, -20], [x, -62], [0x7a3358, 0x8a3f64, 0x5f2a48], 0.42); // purple hedges, Keramat Ali Hall
  const bushMesh = bushes.mesh();
  if (bushMesh) group.add(bushMesh);

  // Poles and wires on the road north of Nil Komol
  NORTH_POLES.forEach(([x, z], i) => {
    p.at(x, z); p.drum(0, 0, 0.15, 0.1, [0, 8.4], STEEL, 7); p.box([-0.05, 0.05], [7.8, 7.9], [-0.9, 0.9], STEEL);
    const q = NORTH_POLES[i + 1];
    if (q) for (const [dz, y] of [[-0.8, 7.95], [0, 8.3], [0.8, 7.95]]) for (let k = 0; k < 6; k++) for (const t of [k / 6, (k + 1) / 6])
      wires.push(x + (q[0] - x) * t, y - 2.2 * t * (1 - t), z + dz + (q[1] - z) * t);
  });
  { // Deep sunken concrete drain from behind Shaheed Minar straight into Lal Komol pond at the EXACT pond water level (WATER_Y = -1.15)
    const ox = -242.15, oz = 18.36, a = Math.atan2(0.1637, -0.9865); // local +z runs South -> North (aligned straight along TSC west grass strip)
    const zMouth = -8.12, zPondTip = -13.5, zEnd = 113.0, drainLen = zEnd - zMouth, drainMidZ = (zEnd + zMouth) / 2;
    const bedY = WATER_Y - 0.35; // -1.50m (35cm below water surface)
    p.at(ox, oz, a);
    // Above-ground weathered dark-grey concrete curb rims (y = 0..0.14) + closed north end cap right beside Shaheed Minar / TSC NW corner
    for (const s of [-1, 1]) p.box([s * 0.56, s * 0.76], [0, 0.14], [zMouth, zEnd], 0x4b4f4c);
    p.box([-0.76, 0.76], [0, 0.14], [zEnd - 0.20, zEnd], 0x4b4f4c);
    // Two precast grey cement culvert slabs covering the drain across Paris Road (south half + north half with expansion seam)
    p.box([-0.84, 0.84], [0.05, 0.135], [-4.58, -4.48], 0x5e615d); // recessed joint filler so water doesn't peek through the seam
    for (const [s0, s1] of [[-6.65, -4.58], [-4.48, -2.40]]) {
      p.bevelBox([-0.84, 0.84], [0.06, 0.15], [s0, s1], 0x9b9e99, 0.02); // main cement slab
      p.bevelBox([-0.80, 0.80], [0.15, 0.165], [s0 + 0.04, s1 - 0.04], 0xb2b5af, 0.008); // worn concrete top cap
    }

    // Sunken interior concrete walls & bed below y = 0 (strictly inward-facing FrontSide + afterGround so nothing bleeds through the grass!)
    const wallH = -bedY, innerMat = new THREE.MeshStandardMaterial({ color: 0x383d39, roughness: 0.92, metalness: 0.02, side: THREE.FrontSide });
    const bedMat = new THREE.MeshStandardMaterial({ color: 0x1b231d, roughness: 0.95, metalness: 0.0, side: THREE.FrontSide });
    // Outward-facing depth-only occluder walls (opaque pass, renderOrder -16): blocks the buried drain interior & water from showing through the ground outside!
    const occluderMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.FrontSide });
    const sunken = new THREE.Group();
    sunken.position.set(ox + Math.sin(a) * drainMidZ, 0, oz + Math.cos(a) * drainMidZ);
    sunken.rotation.y = a;
    // Left inner wall (x = -0.56, faces +X inward) & Right inner wall (x = +0.56, faces -X inward)
    const wallGeo = new THREE.PlaneGeometry(drainLen, wallH);
    const leftWall = afterGround(new THREE.Mesh(wallGeo, innerMat));
    leftWall.position.set(-0.56, bedY / 2, 0); leftWall.rotation.y = Math.PI / 2;
    const rightWall = afterGround(new THREE.Mesh(wallGeo, innerMat));
    rightWall.position.set(0.56, bedY / 2, 0); rightWall.rotation.y = -Math.PI / 2;
    // Outward depth occluders covering 100% of the drain length (zMouth..zEnd) so NOTHING underground ever shows through the earth/grass!
    const leftOcc = new THREE.Mesh(wallGeo, occluderMat);
    leftOcc.position.set(-0.56, bedY / 2, 0); leftOcc.rotation.y = -Math.PI / 2; leftOcc.renderOrder = -16;
    const rightOcc = new THREE.Mesh(wallGeo, occluderMat);
    rightOcc.position.set(0.56, bedY / 2, 0); rightOcc.rotation.y = Math.PI / 2; rightOcc.renderOrder = -16;
    const endOcc = new THREE.Mesh(new THREE.PlaneGeometry(1.12, wallH), occluderMat);
    endOcc.position.set(0, bedY / 2, drainLen / 2); endOcc.renderOrder = -16;
    const endWall = afterGround(new THREE.Mesh(new THREE.PlaneGeometry(1.12, wallH), innerMat));
    endWall.position.set(0, bedY / 2, drainLen / 2); endWall.rotation.y = Math.PI;
    // Submerged drain bed (y = bedY, faces +Y upward): extends 2.2m into the pond mouth so it cleanly covers
    // the flat y = 0 dirt layer where the pond bank is cut open for the drain!
    const bedLen = drainLen + 2.2;
    const bedMesh = afterGround(new THREE.Mesh(new THREE.PlaneGeometry(1.12, bedLen).rotateX(-Math.PI / 2), bedMat));
    bedMesh.position.set(0, bedY, -1.1);
    sunken.add(leftOcc, rightOcc, endOcc, endWall, leftWall, rightWall, bedMesh);
    group.add(sunken);

    // Horizontal land depth-only occluder (y = -0.01, transparent renderOrder -10: runs AFTER flat ground -20..-11
    // so zero z-fighting, and BEFORE banks -9 / drain walls & bed -8 / drain-water -6 so NOTHING underground ever
    // bleeds through the grass, dirt, or brick footpath from any camera angle!)
    const landOccMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, transparent: true, side: THREE.FrontSide });
    const rimZ = (lx: number) => -8.09 - 0.02637 * lx; // exact Lal Komol north rim line in drain-local (lx, lz)
    const occPos: number[] = [], occIdx: number[] = [];
    const pushLandQuad = (x0: number, x1: number, z0a: number, z0b: number, z1: number) => {
      const b = occPos.length / 3;
      occPos.push(x0, -0.01, z0a, x0, -0.01, z1, x1, -0.01, z1, x1, -0.01, z0b);
      occIdx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const occFarZ = zEnd + 20;
    pushLandQuad(0.56, 32, rimZ(0.56), rimZ(32), occFarZ);     // west land apron (brick road + grass)
    pushLandQuad(-32, -0.56, rimZ(-32), rimZ(-0.56), occFarZ); // east land apron (grass + TSC side)
    pushLandQuad(-0.56, 0.56, zEnd, zEnd, occFarZ);            // north land apron behind closed drain end
    const landOccGeo = new THREE.BufferGeometry();
    landOccGeo.setAttribute('position', new THREE.Float32BufferAttribute(occPos, 3));
    landOccGeo.setIndex(occIdx);
    const landOcc = new THREE.Mesh(landOccGeo, landOccMat);
    landOcc.position.set(ox, 0, oz);
    landOcc.rotation.y = a;
    landOcc.renderOrder = -10;
    group.add(landOcc);

    // Flat GPU-animated flowing drain water at the EXACT Lal Komol pond water level (WATER_Y = -1.15) with identical pond shader & planar reflection!
    const wLen = zEnd - zPondTip, wCenterZ = (zEnd + zPondTip) / 2;
    const waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      side: THREE.DoubleSide,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        time: clock,
        daylight,
        sun: { value: SUN },
        uLen: { value: wLen },
        shallow: { value: new THREE.Color(0x4c5230) },
        deep: { value: new THREE.Color(0x1c2f22) },
        low: { value: new THREE.Color(SKY) },
        high: { value: new THREE.Color(0x5294c8) },
        tReflect: { value: null as THREE.Texture | null },
        tReflectMatrix: { value: new THREE.Matrix4() },
        hasReflect: { value: 0 },
      },
      vertexShader: `
        #include <fog_pars_vertex>
        uniform mat4 tReflectMatrix;
        varying vec2 vUv;
        varying vec3 vW;
        varying vec4 vReflUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vW = wp.xyz;
          vReflUv = tReflectMatrix * wp;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        #include <fog_pars_fragment>
        uniform float time, hasReflect, daylight, uLen;
        uniform sampler2D tReflect;
        uniform vec3 sun, shallow, deep, low, high;
        varying vec2 vUv;
        varying vec3 vW;
        varying vec4 vReflUv;

        float hash(vec2 c) { c = fract(c * vec2(123.34, 456.21)); c += dot(c, c + 45.32); return fract(c.x * c.y); }
        vec3 hills(vec2 c) {
          vec2 i = floor(c), f = fract(c), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
          float a = hash(i), b = hash(i + vec2(1, 0)), d = hash(i + vec2(0, 1)), e = hash(i + vec2(1, 1)), k = a - b - d + e;
          return vec3(a + (b - a) * u.x + (d - a) * u.y + k * u.x * u.y, du * (vec2(b - a, d - a) + k * u.yx));
        }

        void main() {
          // vUv.y = 0 at Shaheed Minar (North), 1.0 inside Lal Komol pond (South); subtracting time flows South into Lal Komol!
          float u = vUv.x;
          float v = vUv.y * uLen;
          float fromTip = uLen - v; // 0..5.9 is inside Lal Komol pond, >5.9 is inside the sunken drain channel
          float wallDist = min(u, 1.0 - u);
          float inPond = smoothstep(6.2, 5.2, fromTip);

          // Smooth flowing current toward the pond, gently slowing as it merges with Lal Komol
          float speed = (0.75 + 0.45 * smoothstep(0.0, 0.35, wallDist)) * mix(1.0, 0.45, inPond);
          float flow = v - time * speed;

          // Subtle flowing water ripples matching pond ripple scale
          vec2 s = hills(vec2(u * 4.0, flow * 1.1)).yz * 0.65 + hills(vec2(u * 8.5, flow * 2.2 - time * 0.3)).yz * 0.35;
          vec3 n = normalize(vec3(-s.x * 0.022, 1.0, -s.y * 0.022));
          vec3 view = normalize(cameraPosition - vW), r = reflect(-view, n);
          float fresnel = 0.17 + 0.78 * pow(1.0 - max(dot(view, n), 0.0), 3.2);

          // 100% identical reflection + planar mirror lookup as ground.ts createWater()
          float ang = atan(r.x, r.z), trees = 0.14 + 0.038 * sin(ang * 23.0) + 0.025 * sin(ang * 57.0 + 1.0);
          vec3 up = mix(vec3(0.06, 0.14, 0.06), mix(low, high, smoothstep(0.0, 0.6, max(r.y, 0.0))), smoothstep(trees - 0.03, trees + 0.05, r.y));
          if (hasReflect > 0.5 && vReflUv.w > 0.01) {
            vec2 ruv = vReflUv.xy / vReflUv.w + n.xz * 0.48;
            vec2 clamped = clamp(ruv, 0.002, 0.998);
            vec3 planar = texture2D(tReflect, clamped).rgb;
            float edge = smoothstep(0.0, 0.06, ruv.x) * smoothstep(1.0, 0.94, ruv.x) * smoothstep(0.0, 0.06, ruv.y) * smoothstep(1.0, 0.94, ruv.y);
            up = mix(up, planar, mix(0.86, 1.0, 1.0 - edge));
          }

          // 100% identical Lal Komol pond water color formula as ground.ts createWater()
          vec2 wp = vW.xz;
          float d = mix(0.80, 0.95, inPond);
          float algae = hills(wp * 0.13).x * 0.65 + hills(wp * 0.41 + 19.0).x * 0.35;
          vec3 base = mix(shallow, deep, d) * (0.82 + 0.36 * algae) * (0.25 + 0.75 * daylight);
          float refl = clamp(fresnel * mix(0.6, 0.95, d), 0.0, 0.90);
          vec3 c = mix(base, up, refl);
          c += vec3(1.15, 1.05, 0.84) * (pow(max(dot(r, sun), 0.0), 260.0) * 1.2 + pow(max(dot(r, sun), 0.0), 42.0) * 0.14) * (0.55 + 0.45 * d) * daylight;

          // Seamless fade into Lal Komol pond at exact WATER_Y (zero border, zero double-layer seam!)
          float endFade = smoothstep(0.0, 4.8, fromTip);
          float sideFade = mix(1.0, smoothstep(0.0, 0.45, wallDist), inPond);
          float alpha = endFade * sideFade * mix(0.95, 0.75, inPond);

          gl_FragColor = vec4(c, alpha);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
    const wGeo = new THREE.PlaneGeometry(1.12, wLen, 1, 64).rotateX(-Math.PI / 2);
    const wPos = wGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < wPos.count; i++) {
      const lx = wPos.getX(i), lz = wPos.getZ(i) + wCenterZ;
      const flare = 1.0 + THREE.MathUtils.clamp((zMouth - lz) / (zMouth - zPondTip), 0, 1) * 1.6;
      wPos.setX(i, lx * flare);
    }
    wPos.needsUpdate = true;
    const water = new THREE.Mesh(wGeo, waterMat);
    water.name = 'drain-water';
    water.position.set(ox + Math.sin(a) * wCenterZ, WATER_Y + 0.008, oz + Math.cos(a) * wCenterZ);
    water.rotation.y = a;
    water.renderOrder = 2;
    group.add(water);
  }
  { // Volleyball net, and stumps on the cricket pitch
    p.at(538, -52);
    for (const z of [-4.6, 4.6]) p.box([-0.05, 0.05], [0, 2.5], [z - 0.05, z + 0.05], 0x3a5f8a);
    p.box([-0.01, 0.01], [2.35, 2.42], [-4.6, 4.6], WHITE); p.box([-0.01, 0.01], [1.5, 1.55], [-4.6, 4.6], WHITE);
    for (let z = -4.4; z < 4.5; z += 0.4) p.box([-0.008, 0.008], [1.5, 2.4], [z, z + 0.02], 0xd8d8d0);
    for (const [x, z] of [[-289, -58.5], [-287, -42]]) { p.at(x, z, 0.12); for (const u of [-0.11, 0, 0.11]) p.box([u - 0.02, u + 0.02], [0, 0.72], [-0.02, 0.02], 0xe8d6a8); }
  }

  const main = p.mesh(), lines = new THREE.BufferGeometry(), net = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  net.setAttribute('position', new THREE.Float32BufferAttribute(mesh, 3)); net.setAttribute('uv', new THREE.Float32BufferAttribute(meshUv, 2)); net.computeVertexNormals();
  const link = document.createElement('canvas'); link.width = link.height = 64;
  const g = link.getContext('2d')!; g.strokeStyle = '#2a8a50'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
  const t = new THREE.CanvasTexture(link); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  group.add(main, new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x2c2f33 })),
    new THREE.Mesh(net, new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
  return group;
}
