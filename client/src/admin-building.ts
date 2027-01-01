import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FLOOR_HEIGHT, PARAPET, type GameMap, type Pt } from '../../shared/map.ts';
import { getGatePbrKit, polished } from './pbr.ts';
import { clock } from './sky.ts';
import { canvasTexture, pstuLogoTexture } from './textures.ts';

export const ADMIN_BUILDING_ID = 'r13756881';
const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

const area = (ring: Pt[]) => ring.reduce((s, [x, z], i) => {
  const [nx, nz] = ring[(i + 1) % ring.length];
  return s + x * nz - nx * z;
}, 0);
const oriented = (ring: Pt[], positive: boolean) => (area(ring) > 0 === positive ? ring : [...ring].reverse());

/** Helper to collect BoxGeometries with world-scaled UVs for crisp PBR tiling. */
class PbrCollector {
  geos: THREE.BufferGeometry[] = [];

  /** Adds a box in a local frame defined by matrix `m`, with UVs scaled in meters (1 / uScale, 1 / vScale). */
  box(
    x0: number, x1: number, y0: number, y1: number, z0: number, z1: number,
    m?: THREE.Matrix4,
    uScale = 1,
    vScale = 0.6,
  ) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    if (w <= 0.001 || h <= 0.001 || d <= 0.001) return;
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const uv = g.attributes.uv;
    [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([u, v], face) => {
      for (let i = face * 4; i < face * 4 + 4; i++) {
        uv.setXY(i, (uv.getX(i) * u) / uScale, (uv.getY(i) * v) / vScale);
      }
    });
    if (m) g.applyMatrix4(m);
    this.geos.push(g);
  }

  add(g: THREE.BufferGeometry, m?: THREE.Matrix4) {
    const flat = g.index ? g.toNonIndexed() : g;
    if (m) flat.applyMatrix4(m);
    this.geos.push(flat);
  }

  mesh(material: THREE.Material, castShadow = true, receiveShadow = true): THREE.Mesh | null {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  }
}

/** Flat horizontal polygon (roof / plaza) with meter-scaled UVs. */
function flatPolygon(outer: Pt[], holes: Pt[][], y: number, tileU: number, tileV: number): THREE.BufferGeometry {
  const v = (r: Pt[]) => r.map(([x, z]) => new THREE.Vector2(x, -z));
  const o = v(oriented(outer, false));
  const h = holes.map((r) => v(oriented(r, true)));
  const pos: number[] = [], norm: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const p of [o, ...h].flat()) {
    pos.push(p.x, y, -p.y);
    norm.push(0, 1, 0);
    uv.push(p.x / tileU, -p.y / tileV);
  }
  for (const t of THREE.ShapeUtils.triangulateShape(o, h)) idx.push(t[0], t[1], t[2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Waving Bangladesh national flag on the Administrative Building flagpole. */
function createWavingFlag(x: number, y: number, z: number): THREE.Mesh {
  const tex = canvasTexture(256, 154, (g) => {
    g.fillStyle = '#006a4e';
    g.fillRect(0, 0, 256, 154);
    g.fillStyle = '#f42a41';
    g.beginPath();
    g.arc(115, 77, 46, 0, Math.PI * 2);
    g.fill();
  });
  const w = 1.95, h = 1.18;
  const geo = new THREE.PlaneGeometry(w, h, 20, 8);
  geo.translate(w / 2, 0, 0); // hinge at x = 0 (flagpole)

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      map: { value: tex },
      time: clock,
    },
    vertexShader: `
      uniform float time;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 p = position;
        float pin = smoothstep(0.0, 1.0, uv.x);
        float w1 = sin(uv.x * 6.5 - time * 3.8 + uv.y * 1.4) * 0.14 * pin;
        float w2 = sin(uv.x * 13.0 - time * 6.2) * 0.04 * pin;
        p.z += w1 + w2;
        p.y += cos(uv.x * 5.0 - time * 3.2) * 0.03 * pin;
        vWave = cos(uv.x * 6.5 - time * 3.8 + uv.y * 1.4) * pin;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D map;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vec3 c = texture2D(map, vUv).rgb;
        c *= 0.88 + 0.16 * vWave;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = 0.28;
  mesh.castShadow = true;
  return mesh;
}

/** Builds the hyper-realistic Administrative Building (r13756881) + porch + terracotta dot-inlay courtyard. */
export function createAdminBuilding(map: GameMap, maxAnisotropy: number): THREE.Group | null {
  const b = map.buildings.find((x) => x.id === ADMIN_BUILDING_ID);
  if (!b) return null;

  const aniso = Math.min(8, maxAnisotropy);
  const kit = getGatePbrKit(aniso);
  const group = new THREE.Group();

  const terracotta = new PbrCollector();
  const charcoal = new PbrCollector();
  const plaster = new PbrCollector();
  const granite = new PbrCollector();
  const silver = new PbrCollector();
  const silverTrim = new PbrCollector();
  const black = new PbrCollector();
  const goldTrim = new PbrCollector();
  const glass = new PbrCollector();
  const darkMetal = new PbrCollector();
  const steel = new PbrCollector();
  const concrete = new PbrCollector();
  const lights = new PbrCollector();

  const h = b.levels * FLOOR_HEIGHT;
  // Same drawn outline as facades.ts: omit the 2 porch vertices (20, 21) since the porch is a standalone canopy
  const outer = b.outer.filter((_, i) => i !== 20 && i !== 21);
  const rings = [
    { ring: oriented(outer, true), yard: false },
    ...b.holes.map((r) => ({ ring: oriented(r, false), yard: true })),
  ];

  // Build every facade edge with true 3D recessed window openings, dark charcoal brick buttresses, and concrete sills
  for (const { ring, yard } of rings) {
    ring.forEach((p0, i) => {
      const p1 = ring[(i + 1) % ring.length];
      // Traverse p1 -> p0 so right-handed local +X runs along wall and local +Z points OUTWARD (dz/len, -dx/len).
      const a = p1, e = p0;
      const dx = e[0] - a[0], dz = e[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 0.05) return;

      const angle = Math.atan2(-dz, dx);
      const m = new THREE.Matrix4().makeRotationY(angle).setPosition(a[0], 0, a[1]);
      const wallCol = yard ? plaster : terracotta;
      const uSc = yard ? 2.5 : 1.0, vSc = yard ? 2.5 : 0.6;
      const bays = Math.floor(len / 3.15);

      // Base granite plinth
      granite.box(0, len, 0, 0.45, -0.18, 0.08, m, 1.5, 1.5);

      if (bays >= 1 && len >= 3.0) {
        const bw = len / bays;
        const recess = 0.30; // genuine 30cm deep architectural window recess!

        for (let f = 0; f < b.levels; f++) {
          const fy = f * FLOOR_HEIGHT;
          const sillY = fy + 0.96;
          const headY = fy + 2.48;
          const topY = fy + FLOOR_HEIGHT;

          // Continuous spandrel below windows & lintel above windows
          wallCol.box(0, len, f === 0 ? 0.45 : fy, sillY, -recess, 0.02, m, uSc, vSc);
          wallCol.box(0, len, headY, topY, -recess, 0.02, m, uSc, vSc);

          // Recessed shadow groove bands along the brick exterior
          if (!yard) {
            granite.box(0, len, sillY - 0.05, sillY + 0.03, -0.02, 0.06, m, 2, 2);
            granite.box(0, len, headY - 0.02, headY + 0.06, -0.02, 0.06, m, 2, 2);
          }

          for (let n = 0; n < bays; n++) {
            const x0 = n * bw, x1 = (n + 1) * bw;
            const pad = Math.min(0.42, bw * 0.16);
            const wx0 = x0 + pad, wx1 = x1 - pad;

            // Skip ground-floor window right behind the front porch doorway
            const midX = a[0] + (dx * (n + 0.5)) / bays;
            const midZ = a[1] + (dz * (n + 0.5)) / bays;
            const nearPorchDoor = !yard && f === 0 && Math.hypot(midX - (-233.6), midZ - 109.6) < 3.6;

            // Left & right brick piers framing the recessed window
            wallCol.box(x0, wx0, sillY, headY, -recess, 0.02, m, uSc, vSc);
            wallCol.box(wx1, x1, sillY, headY, -recess, 0.02, m, uSc, vSc);

            if (nearPorchDoor) {
              wallCol.box(wx0, wx1, sillY, headY, -recess, 0.02, m, uSc, vSc);
              continue;
            }

            // Recessed window backing (glass plane set 24cm deep inside the wall!)
            glass.box(wx0 + 0.05, wx1 - 0.05, sillY + 0.06, headY - 0.06, -recess - 0.02, -recess + 0.04, m, 2, 2);

            // Outer window frame + 2 vertical mullions + upper transom bar
            const fz0 = -recess + 0.02, fz1 = -recess + 0.10;
            darkMetal.box(wx0, wx1, sillY, sillY + 0.06, fz0, fz1, m, 1, 1);
            darkMetal.box(wx0, wx1, headY - 0.06, headY, fz0, fz1, m, 1, 1);
            darkMetal.box(wx0, wx0 + 0.06, sillY, headY, fz0, fz1, m, 1, 1);
            darkMetal.box(wx1 - 0.06, wx1, sillY, headY, fz0, fz1, m, 1, 1);
            const wWidth = wx1 - wx0;
            for (const frac of [1 / 3, 2 / 3]) {
              const mx = wx0 + wWidth * frac;
              darkMetal.box(mx - 0.028, mx + 0.028, sillY + 0.06, headY - 0.06, fz0, fz1, m, 1, 1);
            }
            const transY = sillY + (headY - sillY) * 0.72;
            darkMetal.box(wx0 + 0.06, wx1 - 0.06, transY - 0.025, transY + 0.025, fz0, fz1, m, 1, 1);

            // Projecting concrete window sill (and sunshade in courtyard)
            concrete.box(wx0 - 0.08, wx1 + 0.08, sillY - 0.06, sillY + 0.01, -recess, 0.14, m, 2, 2);
            if (yard) {
              concrete.box(wx0 - 0.1, wx1 + 0.1, headY + 0.02, headY + 0.13, -0.05, 0.45, m, 2, 2);
            }

            // Exterior split-AC condenser units on selected ground/1st-floor outer bays (real photo detail!)
            if (!yard && f === 0 && n === 0 && len > 10) {
              const ax = wx0 + 0.45, ay = fy + 0.78;
              plaster.box(ax - 0.42, ax + 0.42, ay, ay + 0.56, 0.06, 0.38, m, 1, 1);
              darkMetal.box(ax - 0.24, ax + 0.14, ay + 0.08, ay + 0.48, 0.37, 0.41, m, 1, 1);
              darkMetal.box(ax - 0.38, ax - 0.32, ay - 0.14, ay, 0.02, 0.36, m, 1, 1);
              darkMetal.box(ax + 0.32, ax + 0.38, ay - 0.14, ay, 0.02, 0.36, m, 1, 1);
            }
          }
        }

        // Iconic dark charcoal-brown vertical brick piers/buttresses (matching photos/administrative-building/front.jpg!)
        if (!yard) {
          for (let n = 0; n <= bays; n += 2) {
            const cx = Math.min(len - 0.46, Math.max(0.46, n * bw));
            charcoal.box(cx - 0.46, cx + 0.46, 0.45, h, -0.05, 0.32, m, 1.0, 0.6);
            granite.box(cx - 0.48, cx + 0.48, 0, 0.45, -0.06, 0.35, m, 1.5, 1.5);
          }
        } else {
          for (let n = 0; n <= bays; n++) {
            const cx = Math.min(len - 0.2, Math.max(0.2, n * bw));
            plaster.box(cx - 0.2, cx + 0.2, 0.45, h, -0.04, 0.26, m, 2, 2);
          }
        }
      } else {
        // Narrow corner/return wall: solid PBR brick with dark reveal grooves
        wallCol.box(0, len, 0.45, h, -0.25, 0.02, m, uSc, vSc);
        if (!yard) {
          for (let f = 1; f < b.levels; f++) {
            granite.box(0, len, f * FLOOR_HEIGHT - 0.04, f * FLOOR_HEIGHT + 0.04, -0.02, 0.05, m, 2, 2);
          }
        }
      }

      // Projecting architectural roof cornice + parapet wall + coping cap
      const cornice = 0.72;
      wallCol.box(-0.3, len + 0.3, h - 0.16, h + 0.32, -0.1, cornice, m, uSc, vSc);
      wallCol.box(0, len, h + 0.32, h + PARAPET + 0.12, -0.22, 0.14, m, uSc, vSc);
      concrete.box(-0.04, len + 0.04, h + PARAPET + 0.12, h + PARAPET + 0.22, -0.26, 0.18, m, 2, 2);
    });
  }

  // Flat concrete roof slab + rooftop stair-house & water tanks
  const roofGeo = flatPolygon(outer, b.holes, h + 0.02, 4, 4);
  concrete.add(roofGeo);
  for (const [tx, tz] of [[-244, 92], [-256, 118]] as Pt[]) {
    const tm = new THREE.Matrix4().setPosition(tx, h, tz);
    plaster.box(-2.1, 2.1, 0, 2.5, -1.7, 1.7, tm, 2, 2);
    concrete.box(-2.35, 2.35, 2.5, 2.72, -1.95, 1.95, tm, 2, 2);
    for (const u of [-1.0, 0.6]) {
      const tank = new THREE.CylinderGeometry(0.58, 0.58, 1.25, 14).translate(u, 3.35, 0);
      darkMetal.add(tank, tm);
    }
  }

  // =========================================================================
  // PORCH & ENTRANCE: black pillars, silver canopy ([-233.6, 109.6], facing [1, -0.05])
  // =========================================================================
  const porchAt: Pt = [-233.6, 109.6];
  const porchOut: Pt = [1, -0.05];
  const pm = new THREE.Matrix4()
    .makeRotationY(Math.atan2(porchOut[0], porchOut[1]))
    .setPosition(porchAt[0], 0, porchAt[1]);

  // Granite-trimmed entrance steps under the porch
  for (let i = 0; i < 3; i++) {
    granite.box(-4.2 - i * 0.15, 4.2 + i * 0.15, 0, 0.36 - i * 0.12, 0, 5.2 + i * 0.32, pm, 2, 2);
  }

  // Wide recessed double-height glazed entrance foyer + stainless-steel push bars
  granite.box(-2.5, 2.5, 0.36, 3.15, -0.08, 0.16, pm, 1.5, 1.5);
  glass.box(-2.35, 2.35, 0.38, 3.05, 0.02, 0.08, pm, 2, 2);
  for (const u of [-2.35, -1.18, 0, 1.18, 2.35]) {
    steel.box(u - 0.035, u + 0.035, 0.38, 3.05, 0.08, 0.14, pm, 1, 1);
  }
  steel.box(-2.35, 2.35, 2.32, 2.39, 0.08, 0.14, pm, 1, 1);
  for (const u of [-0.14, 0.14]) {
    steel.box(u - 0.02, u + 0.02, 1.18, 1.78, 0.15, 0.22, pm, 1, 1); // door handles
  }

  // Brushed silver canopy with stepped fascia, bright trim & recessed soffit downlights
  silver.box(-4.45, 4.45, 3.22, 4.28, -0.1, 5.55, pm, 2, 2);
  silverTrim.box(-4.52, 4.52, 3.16, 3.24, -0.12, 5.62, pm, 2, 2);
  silverTrim.box(-4.52, 4.52, 3.66, 3.76, -0.12, 5.62, pm, 2, 2);
  silverTrim.box(-4.52, 4.52, 4.24, 4.32, -0.12, 5.62, pm, 2, 2);
  // Dark recessed matte soffit covering the full underside of the canopy (below y=3.16 so the underside never glows!)
  darkMetal.box(-4.44, 4.44, 3.145, 3.17, -0.08, 5.54, pm, 2, 2);
  for (const u of [-2.6, 0, 2.6]) {
    for (const v of [1.8, 4.0]) {
      lights.add(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 12).translate(u, 3.14, v), pm);
    }
  }

  // 4 polished black pillars on granite bases
  for (const u of [-3.95, 3.95]) {
    for (const v of [2.35, 5.05]) {
      granite.box(u - 0.38, u + 0.38, 0.36, 0.78, v - 0.38, v + 0.38, pm, 1, 1);
      black.box(u - 0.31, u + 0.31, 0.78, 3.18, v - 0.31, v + 0.31, pm, 1, 1);
      silverTrim.box(u - 0.34, u + 0.34, 3.04, 3.18, v - 0.34, v + 0.34, pm, 1, 1);
    }
  }

  // Iconic Teal-Green Glossy Header Box "প্রশাসনিক ভবন" with silver border & PSTU crest!
  silverTrim.box(-3.05, 3.05, 4.28, 5.38, 5.02, 5.24, pm, 1, 1);
  const signTex = canvasTexture(1024, 184, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 184);
    grad.addColorStop(0, '#187d6f');
    grad.addColorStop(1, '#125e54');
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 184);
    g.strokeStyle = '#f2d273';
    g.lineWidth = 8;
    g.strokeRect(8, 8, 1008, 168);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#09342e';
    g.font = `700 102px ${BANGLA}`;
    g.fillText('প্রশাসনিক ভবন', 548, 99);
    g.fillStyle = '#ffffff';
    g.fillText('প্রশাসনিক ভবন', 544, 95);
  });
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.86, 1.02).translate(0, 4.83, 5.25),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.25, metalness: 0.1, envMap: kit.glass.envMap, envMapIntensity: 0.6 }),
  );
  signMesh.applyMatrix4(pm);
  group.add(signMesh);

  // Crisp PSTU logo mounted on the left of the teal header
  const logoMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.80).translate(-2.22, 4.83, 5.265),
    new THREE.MeshStandardMaterial({ map: pstuLogoTexture(), transparent: true, alphaTest: 0.08, roughness: 0.3 }),
  );
  logoMesh.applyMatrix4(pm);
  group.add(logoMesh);

  // Two flanking polished black granite heritage inscription walls beside the porch (clear of task terminals)
  for (const side of [-1, 1]) {
    const u0 = side * 6.35;
    granite.box(u0 - 1.65, u0 + 1.65, 0, 2.2, 0.25, 0.62, pm, 1.5, 1.5);
    goldTrim.box(u0 - 1.70, u0 + 1.70, 2.2, 2.28, 0.22, 0.66, pm, 1, 1);
    const quoteTex = canvasTexture(512, 256, (g) => {
      g.fillStyle = '#14171c';
      g.fillRect(0, 0, 512, 256);
      g.strokeStyle = '#d8b45c';
      g.lineWidth = 6;
      g.strokeRect(10, 10, 492, 236);
      g.fillStyle = '#f2e8cc';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 32px ${BANGLA}`;
      g.fillText(side < 0 ? 'পটুয়াখালী বিজ্ঞান ও' : 'জ্ঞানই শক্তি · প্রগতি', 256, 98);
      g.font = `600 28px ${BANGLA}`;
      g.fillText(side < 0 ? 'প্রযুক্তি বিশ্ববিদ্যালয়' : 'প্রশাসনিক ভবন · দুমকি', 256, 154);
    });
    const qMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 1.55).translate(u0, 1.18, 0.635),
      new THREE.MeshStandardMaterial({ map: quoteTex, roughness: 0.22, metalness: 0.15, envMap: kit.glass.envMap, envMapIntensity: 0.7 }),
    );
    qMesh.applyMatrix4(pm);
    group.add(qMesh);
  }

  // =========================================================================
  // REAL-PHOTO TERRACOTTA + WHITE-DOT INLAY FORECOURT PLAZA (non-blocking)
  // =========================================================================
  const plazaGeo = flatPolygon(
    [[-233.6, 97.4], [-212.2, 98.4], [-213.4, 121.6], [-234.4, 120.4]],
    [],
    0.022,
    2.6,
    2.6,
  );
  const plazaMesh = new THREE.Mesh(plazaGeo, kit.plazaTile);
  plazaMesh.receiveShadow = true;
  plazaMesh.renderOrder = -8;
  group.add(plazaMesh);

  // Subtle decorative granite border edging around the terracotta forecourt
  const borderEdges: [Pt, Pt][] = [
    [[-233.6, 97.4], [-212.2, 98.4]],
    [[-212.2, 98.4], [-213.4, 121.6]],
    [[-213.4, 121.6], [-234.4, 120.4]],
  ];
  for (const [p0, p1] of borderEdges) {
    const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const bm = new THREE.Matrix4()
      .makeRotationY(Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]))
      .setPosition(p0[0], 0, p0[1]);
    granite.box(0, l, 0, 0.045, -0.18, 0.18, bm, 1.5, 1.5);
  }

  // Waving Bangladesh National Flag on the existing flagpole at [-221.5, 106.5]
  group.add(createWavingFlag(-221.5, 6.75, 106.5));

  // Sleek warm-lit architectural garden bollards lining the porch approach (flush with plaza edges)
  for (const [bx, bz] of [
    [-228.0, 102.0], [-222.5, 102.2], [-217.0, 102.4],
    [-228.4, 117.0], [-222.9, 117.2], [-217.4, 117.4],
  ] as Pt[]) {
    const bm = new THREE.Matrix4().setPosition(bx, 0, bz);
    darkMetal.add(new THREE.CylinderGeometry(0.085, 0.095, 0.62, 12).translate(0, 0.31, 0), bm);
    lights.add(new THREE.CylinderGeometry(0.088, 0.088, 0.14, 12).translate(0, 0.68, 0), bm);
    darkMetal.add(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 12).translate(0, 0.78, 0), bm);
  }

  // Merge & add all PBR batches
  const addBatch = (c: PbrCollector, mat: THREE.Material, cast = true) => {
    const m = c.mesh(mat, cast, true);
    if (m) group.add(m);
  };
  addBatch(terracotta, kit.terracotta);
  addBatch(charcoal, kit.charcoalBrick);
  addBatch(plaster, kit.plasterWhite);
  addBatch(granite, kit.granite);
  // Uniform bright mirror-glossy golden ACP cladding (single uniform gold color with crisp panel seams)
  const acpTex = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#f6df7c';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#8a723066';
    for (let i = 0; i < 4; i++) g.fillRect(i * 64, 0, 1.5, 256);
    g.fillRect(0, 127, 256, 1.5);
  });
  acpTex.wrapS = acpTex.wrapT = THREE.RepeatWrapping;

  // Balanced equirectangular reflection map: bright sky above, warm horizon for vertical faces, shaded ground below (so undersides stay shaded!)
  const goldEnv = canvasTexture(512, 256, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.00, '#f5efc8');
    grad.addColorStop(0.34, '#eee4b6');
    grad.addColorStop(0.49, '#fff9df');
    grad.addColorStop(0.55, '#b8a268');
    grad.addColorStop(0.75, '#725d38');
    grad.addColorStop(1.00, '#3a2e1c');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 6; i++) {
      const sx = i * 88 + 30, sy = 88 + (i % 2) * 18;
      const f = g.createRadialGradient(sx, sy, 4, sx, sy, 48);
      f.addColorStop(0, '#fffce8');
      f.addColorStop(0.45, '#f5e4a477');
      f.addColorStop(1, '#f5e4a400');
      g.fillStyle = f;
      g.fillRect(sx - 48, sy - 48, 96, 96);
    }
  });
  goldEnv.mapping = THREE.EquirectangularReflectionMapping;

  // Uniform flat normal map with only subtle crisp bevel at the panel seam lines (zero alternating stripes!)
  const acpNormal = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#8080ff';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++) {
      const x = i * 64;
      g.fillStyle = '#6880ff'; g.fillRect(x, 0, 1.5, 256);
      g.fillStyle = '#9880ff'; g.fillRect(x + 1.5, 0, 1.5, 256);
    }
  });
  acpNormal.wrapS = acpNormal.wrapT = THREE.RepeatWrapping;

  const shinyGold = (roughness: number, envMapIntensity: number) => {
    const m = new THREE.MeshPhysicalMaterial({
      map: acpTex,
      normalMap: acpNormal,
      normalScale: new THREE.Vector2(0.10, 0.10),
      color: 0xf0d678,
      metalness: 0.86,
      roughness,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
      envMap: goldEnv,
      envMapIntensity,
    });
    m.userData.noAutoNoise = true;
    polished.push({ material: m, day: roughness, shine: envMapIntensity });
    return m;
  };
  const goldMat = shinyGold(0.10, 1.55);
  addBatch(silver, goldMat);
  addBatch(silverTrim, goldMat);
  addBatch(black, goldMat);
  addBatch(goldTrim, kit.goldTrim);
  addBatch(glass, kit.glass, false);
  addBatch(darkMetal, kit.darkMetal);
  addBatch(steel, kit.steel);
  addBatch(concrete, kit.concrete);
  addBatch(lights, kit.warmLight, false);

  return group;
}
