import * as THREE from 'three';
import { BUSES } from '../../shared/campus-props.ts';
import { Painter } from './paint.ts';
import { canvasTexture } from './textures.ts';
import { campusEnvMap } from './pbr.ts';

const BLUE = 0x1273c4, BLUE_DARK = 0x0d5999, WHITE = 0xf2f4f6, BLACK = 0x1a1d20, RUBBER = 0x1e2022, RIM = 0xb8bec2, GLASS = 0x182128;
const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';
const BUS_NAMES = ['কাঠগোলাপ', 'মাধবীলতা', 'রক্তজবা', 'শিউলি', 'কৃষ্ণচূড়া'];
const PLATES = ['১১-০০০৭', '১১-০০০৮', '১১-০০০৯', '১১-০০১০', '১১-০০১১'];

function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxW: number, family: string, weight = '700') {
  g.font = `${weight} ${size}px ${family}`;
  const w = g.measureText(text).width;
  if (w > maxW) g.font = `${weight} ${Math.floor((size * maxW) / w)}px ${family}`;
  g.fillText(text, x, y);
}

/** Side body livery texture: white upper + dark panoramic windows + bright Tata blue lower with curved front sweep & lettering. */
function sideTexture(lang: 'bn' | 'en', flipFront: boolean): THREE.CanvasTexture {
  return canvasTexture(1024, 340, (g) => {
    // Draw in canonical coordinates where RIGHT (x -> 1024) is the FRONT of the bus; mirror if needed.
    if (flipFront) { g.translate(1024, 0); g.scale(-1, 1); }

    // 1. White upper body
    g.fillStyle = '#f2f4f6'; g.fillRect(0, 0, 1024, 340);

    // 2. Bright blue lower body with curved diagonal sweep dipping down at the front (x = 760..1024)
    g.fillStyle = '#1273c4';
    g.beginPath();
    g.moveTo(0, 166);
    g.lineTo(758, 166);
    g.quadraticCurveTo(855, 232, 1024, 268);
    g.lineTo(1024, 340);
    g.lineTo(0, 340);
    g.closePath();
    g.fill();

    // Crisp white belt stripe & lower luggage seam lines
    g.fillStyle = '#ffffff'; g.fillRect(0, 160, 758, 7);
    g.strokeStyle = '#0c528e'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 246); g.lineTo(760, 246); g.stroke();
    for (const x of [320, 440, 560, 680]) {
      g.beginPath(); g.moveTo(x, 246); g.lineTo(x, 332); g.stroke();
      g.fillStyle = '#d4dae0'; g.fillRect(x - 16, 314, 14, 7); // compartment latch
    }

    // 3. Continuous glossy dark-tinted panoramic window band (7 passenger bays + front cab window)
    g.fillStyle = '#141c22';
    g.fillRect(14, 18, 976, 134);
    const glassGrad = g.createLinearGradient(0, 18, 0, 152);
    glassGrad.addColorStop(0, '#2a3c48');
    glassGrad.addColorStop(0.45, '#17232c');
    glassGrad.addColorStop(1, '#0e161c');
    g.fillStyle = glassGrad;
    g.fillRect(20, 24, 964, 122);
    // Subtle sky reflection sheen across windows
    g.fillStyle = '#8cb6d624';
    g.beginPath(); g.moveTo(24, 24); g.lineTo(980, 24); g.lineTo(980, 68); g.lineTo(24, 86); g.closePath(); g.fill();
    // Black vertical mullions & sliding mid-bars
    g.fillStyle = '#0d1114';
    for (let i = 0; i <= 8; i++) g.fillRect(20 + i * 104, 18, 9, 134);
    g.fillStyle = '#1c242b'; g.fillRect(20, 72, 836, 4);

    // Front driver/entry door frame & chrome handle (on right/front)
    g.fillStyle = '#f2f4f6'; g.fillRect(856, 18, 134, 146);
    g.fillStyle = '#18242e'; g.fillRect(866, 26, 114, 128);
    g.fillStyle = '#d8dee4'; g.fillRect(872, 168, 22, 7);
    // Rear double-leaf passenger door
    g.strokeStyle = '#c8cfd6'; g.lineWidth = 3; g.strokeRect(22, 166, 62, 168);
    g.beginPath(); g.moveTo(53, 166); g.lineTo(53, 334); g.stroke();

    // 4. Dark wheel arches painted cleanly around the wheel wells
    for (const wx of [224, 738]) {
      g.fillStyle = '#0e1317';
      g.beginPath(); g.arc(wx, 338, 66, Math.PI, 0); g.fill();
      g.strokeStyle = '#d7dde3'; g.lineWidth = 4;
      g.beginPath(); g.arc(wx, 338, 68, Math.PI + 0.08, -0.08); g.stroke();
    }

    // 5. University livery text + crisp painted PSTU emblem badge (saves 2 extra logo meshes per bus!)
    g.save();
    if (flipFront) { g.scale(-1, 1); g.translate(-1024, 0); }
    // Circular white-and-green PSTU crest badge next to lettering
    const bx = lang === 'bn' ? 290 : 272, by = 214;
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(bx, by, 22, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#0d6b3c'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#0d6b3c'; g.beginPath(); g.arc(bx, by, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f8e690'; g.beginPath(); g.arc(bx, by, 6, 0, Math.PI * 2); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
    if (lang === 'bn') {
      fitText(g, 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 540, 204, 32, 390, BANGLA, '700');
      fitText(g, 'দুমকি, পটুয়াখালী', 540, 232, 19, 260, BANGLA, '600');
    } else {
      fitText(g, 'Patuakhali Science And Technology University', 525, 204, 25, 410, 'Arial, sans-serif', '700');
      fitText(g, 'Dumki, Patuakhali', 525, 232, 18, 260, 'Arial, sans-serif', '600');
    }
    g.restore();
  });
}

/** Front fascia & panoramic windshield texture: Bangla header, bus name placard, wipers, Tata-style grille, angled headlights & plate. */
function frontTexture(busName: string, plate: string): THREE.CanvasTexture {
  return canvasTexture(512, 560, (g) => {
    // White upper surround
    g.fillStyle = '#f2f4f6'; g.fillRect(0, 0, 512, 560);

    // Blue lower front fascia curving slightly up at the sides
    g.fillStyle = '#1273c4';
    g.beginPath();
    g.moveTo(0, 316);
    g.quadraticCurveTo(256, 342, 512, 316);
    g.lineTo(512, 560); g.lineTo(0, 560); g.closePath();
    g.fill();

    // Panoramic curved dark windshield
    g.fillStyle = '#121a20';
    g.beginPath();
    g.roundRect(22, 18, 468, 286, 18);
    g.fill();
    const wg = g.createLinearGradient(0, 24, 0, 300);
    wg.addColorStop(0, '#2a3d4a'); wg.addColorStop(0.5, '#18242d'); wg.addColorStop(1, '#10181e');
    g.fillStyle = wg;
    g.beginPath(); g.roundRect(30, 26, 452, 270, 14); g.fill();
    // Subtle cabin interior glow & windshield sky reflection
    g.fillStyle = '#8db8d820'; g.fillRect(36, 32, 440, 88);

    // Top white Bangla header inside windshield
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
    fitText(g, 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 256, 62, 32, 424, BANGLA, '700');

    // Bus name card (white rectangle with red Bangla text, e.g., কাঠগোলাপ)
    g.fillStyle = '#f8f8f6'; g.fillRect(298, 86, 128, 40);
    g.strokeStyle = '#c8c8c4'; g.lineWidth = 2; g.strokeRect(298, 86, 128, 40);
    g.fillStyle = '#c42228'; fitText(g, busName, 362, 108, 24, 118, BANGLA, '700');

    // Two black diagonal windshield wipers
    g.strokeStyle = '#090b0d'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(155, 298); g.lineTo(252, 188); g.stroke();
    g.beginPath(); g.moveTo(395, 298); g.lineTo(300, 188); g.stroke();

    // Center dark front grille (3 horizontal intake slots) + chrome oval emblem
    g.fillStyle = '#0c151c';
    g.beginPath(); g.moveTo(156, 356); g.lineTo(356, 356); g.lineTo(334, 474); g.lineTo(178, 474); g.closePath(); g.fill();
    g.fillStyle = '#1273c4';
    g.fillRect(160, 386, 192, 14); g.fillRect(168, 424, 176, 14);
    // Chrome emblem
    g.strokeStyle = '#dde4ea'; g.lineWidth = 5;
    g.beginPath(); g.ellipse(256, 372, 24, 14, 0, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(238, 372); g.lineTo(274, 372); g.moveTo(256, 360); g.lineTo(256, 384); g.stroke();

    // Swept-back angular modern headlights (left & right)
    for (const s of [-1, 1]) {
      g.save();
      g.translate(256, 0); g.scale(s, 1);
      g.fillStyle = '#dce4ea';
      g.beginPath(); g.moveTo(126, 396); g.lineTo(234, 368); g.lineTo(222, 412); g.lineTo(148, 418); g.closePath(); g.fill();
      g.strokeStyle = '#4e5f6e'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#fffce6'; g.beginPath(); g.arc(178, 396, 13, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f5f9fc'; g.beginPath(); g.arc(210, 388, 10, 0, Math.PI * 2); g.fill();
      // Lower rectangular fog lamps
      g.fillStyle = '#212c36'; g.fillRect(168, 470, 56, 26);
      g.fillStyle = '#eef4f8'; g.fillRect(174, 475, 44, 16);
      g.restore();
    }

    // Bangla license plate centered on lower bumper
    g.fillStyle = '#eff2f5'; g.fillRect(198, 500, 116, 44);
    g.strokeStyle = '#2b3a4a'; g.lineWidth = 2.5; g.strokeRect(198, 500, 116, 44);
    g.fillStyle = '#1b2733';
    fitText(g, 'পটুয়াখালী-স', 256, 514, 15, 106, BANGLA, '700');
    fitText(g, plate, 256, 533, 18, 106, BANGLA, '700');
  });
}

/** Rear body texture: white upper, rear glass, blue lower, red/amber tail lamps & plate. */
function rearTexture(plate: string): THREE.CanvasTexture {
  return canvasTexture(512, 560, (g) => {
    g.fillStyle = '#f2f4f6'; g.fillRect(0, 0, 512, 290);
    g.fillStyle = '#1273c4'; g.fillRect(0, 290, 512, 270);
    g.fillStyle = '#ffffff'; g.fillRect(0, 284, 512, 8);
    // Rear window
    g.fillStyle = '#18242d'; g.beginPath(); g.roundRect(42, 46, 428, 180, 14); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
    fitText(g, 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', 256, 82, 26, 396, BANGLA, '700');
    // Vertical tail light clusters
    for (const x of [24, 456]) {
      g.fillStyle = '#c82420'; g.fillRect(x, 316, 32, 92);
      g.fillStyle = '#f0a020'; g.fillRect(x, 408, 32, 34);
      g.fillStyle = '#eef2f5'; g.fillRect(x, 442, 32, 24);
    }
    // Rear engine hatch seam & plate
    g.strokeStyle = '#0c528e'; g.lineWidth = 3; g.strokeRect(110, 326, 292, 156);
    g.fillStyle = '#eff2f5'; g.fillRect(198, 496, 116, 44);
    g.strokeStyle = '#2b3a4a'; g.lineWidth = 2.5; g.strokeRect(198, 496, 116, 44);
    g.fillStyle = '#1b2733';
    fitText(g, 'পটুয়াখালী-স', 256, 510, 15, 106, BANGLA, '700');
    fitText(g, plate, 256, 529, 18, 106, BANGLA, '700');
  });
}

let sharedBusMats: {
  sideBn: THREE.MeshStandardMaterial;
  sideEn: THREE.MeshStandardMaterial;
  bodyGeo: THREE.BufferGeometry;
  bodyMat: THREE.Material;
  rightGeo: THREE.BufferGeometry;
  leftGeo: THREE.BufferGeometry;
  frontGeo: THREE.BufferGeometry;
  rearGeo: THREE.BufferGeometry;
  frontMats: THREE.MeshStandardMaterial[];
  rearMats: THREE.MeshStandardMaterial[];
} | undefined;

function getSharedBusAssets() {
  if (sharedBusMats) return sharedBusMats;
  const W = 2.42, H = 3.04, L = 9.4, hw = W / 2, hl = L / 2;
  const panelH = H - 0.44, panelY = 0.44 + panelH / 2;
  const busPanel = (map: THREE.CanvasTexture) => new THREE.MeshStandardMaterial({
    map, roughness: 0.24, metalness: 0.32, envMap: campusEnvMap(), envMapIntensity: 1.05,
  });
  const sideBn = busPanel(sideTexture('bn', false));
  const sideEn = busPanel(sideTexture('en', true));

  const p = new Painter();
  p.box([-hw + 0.02, hw - 0.02], [0.42, 1.48], [-hl + 0.02, hl - 0.02], BLUE);
  p.box([-hw + 0.02, hw - 0.02], [1.48, H - 0.08], [-hl + 0.02, hl - 0.02], WHITE);
  p.box([-hw + 0.14, hw - 0.14], [H - 0.08, H + 0.04], [-hl + 0.16, hl - 0.16], WHITE);
  p.box([-hw + 0.18, hw - 0.18], [0.28, 0.44], [-hl + 0.25, hl - 0.25], BLACK);
  for (const z of [-1.8, 1.6]) p.box([-0.42, 0.42], [H + 0.04, H + 0.14], [z - 0.35, z + 0.35], 0xd9dfe4);
  p.box([-hw, hw], [0.36, 0.56], [hl - 0.08, hl + 0.06], BLUE_DARK);
  p.box([-hw, hw], [0.36, 0.52], [-hl - 0.05, -hl + 0.06], BLUE_DARK);
  for (const s of [-1, 1]) {
    const mx = s * (hw + 0.22);
    p.rod([s * (hw - 0.04), H - 0.18, hl - 0.06], [mx, H - 0.12, hl + 0.34], 0.032, BLACK, 5);
    p.rod([mx, H - 0.12, hl + 0.34], [mx, H - 0.42, hl + 0.42], 0.032, BLUE, 5);
    p.box([mx - 0.06, mx + 0.06], [H - 0.86, H - 0.38], [hl + 0.34, hl + 0.46], BLUE);
    p.box([mx - 0.05, mx + 0.05], [H - 0.82, H - 0.42], [hl + 0.32, hl + 0.35], GLASS);
  }
  for (const z of [-2.64, 2.07]) {
    for (const s of [-1, 1]) {
      const wx = s * (hw - 0.14);
      p.add(new THREE.CylinderGeometry(0.48, 0.48, 0.34, 14).rotateZ(Math.PI / 2).translate(wx, 0.48, z), RUBBER);
      p.add(new THREE.CylinderGeometry(0.28, 0.28, 0.36, 12).rotateZ(Math.PI / 2).translate(wx, 0.48, z), RIM);
      p.add(new THREE.CylinderGeometry(0.11, 0.11, 0.38, 8).rotateZ(Math.PI / 2).translate(wx, 0.48, z), BLACK);
    }
  }
  const baseMesh = p.mesh();
  // Share 2 front/rear variants instead of allocating 10 separate 512x560 textures (5x less VRAM!)
  const frontMats = [0, 1].map((i) => busPanel(frontTexture(BUS_NAMES[i], PLATES[i])));
  const rearMats = [0, 1].map((i) => busPanel(rearTexture(PLATES[i])));

  return (sharedBusMats = {
    sideBn, sideEn, bodyGeo: baseMesh.geometry, bodyMat: baseMesh.material as THREE.Material,
    rightGeo: new THREE.PlaneGeometry(L, panelH).rotateY(Math.PI / 2).translate(hw + 0.012, panelY, 0),
    leftGeo: new THREE.PlaneGeometry(L, panelH).rotateY(-Math.PI / 2).translate(-hw - 0.012, panelY, 0),
    frontGeo: new THREE.PlaneGeometry(W, panelH).translate(0, panelY, hl + 0.012),
    rearGeo: new THREE.PlaneGeometry(W, panelH).rotateY(Math.PI).translate(0, panelY, -hl - 0.012),
    frontMats, rearMats,
  });
}

/** Builds one full-detail PSTU blue-and-white Tata/Hino university bus (+z = front), sharing cached geometry & PBR textures. */
export function createDetailedBus(idx: number, scaleX = 1, scaleY = 1, scaleZ = 1): THREE.Group {
  const { sideBn, sideEn, bodyGeo, bodyMat, rightGeo, leftGeo, frontGeo, rearGeo, frontMats, rearMats } = getSharedBusAssets();

  const bus = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = body.receiveShadow = true;

  const rightSide = new THREE.Mesh(rightGeo, sideEn);
  const leftSide = new THREE.Mesh(leftGeo, sideBn);
  const frontFace = new THREE.Mesh(frontGeo, frontMats[idx % frontMats.length]);
  const rearFace = new THREE.Mesh(rearGeo, rearMats[idx % rearMats.length]);
  for (const d of [rightSide, leftSide, frontFace, rearFace]) {
    d.userData.noShadow = true;
    d.castShadow = false;
  }

  bus.add(body, rightSide, leftSide, frontFace, rearFace);
  bus.scale.set(scaleX, scaleY, scaleZ);
  return bus;
}

/** Adds heavy rust streaks, moss grime, and faded paint wear over a bus canvas texture. */
function applyRustAndGrime(src: HTMLCanvasElement, seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0);
  // Desaturate / yellow-fade old paint
  g.fillStyle = 'rgba(138, 128, 88, 0.34)';
  g.fillRect(0, 0, c.width, c.height);
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // Dark moss & rain grime along upper roof edge & window sills
  const topGrad = g.createLinearGradient(0, 0, 0, c.height * 0.45);
  topGrad.addColorStop(0, 'rgba(34, 42, 24, 0.72)');
  topGrad.addColorStop(1, 'rgba(34, 42, 24, 0)');
  g.fillStyle = topGrad;
  g.fillRect(0, 0, c.width, c.height * 0.45);
  // Rusty brown-orange patches & vertical drip streaks
  for (let i = 0; i < 65; i++) {
    const x = rnd() * c.width, y = rnd() * c.height;
    const w = 10 + rnd() * 42, h = 14 + rnd() * 75;
    g.fillStyle = rnd() < 0.55 ? 'rgba(118, 52, 24, 0.42)' : 'rgba(54, 62, 34, 0.45)';
    g.fillRect(x, y, w, h);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let sharedRustyMats: {
  sideBn: THREE.MeshStandardMaterial;
  sideEn: THREE.MeshStandardMaterial;
  front: THREE.MeshStandardMaterial;
  rear: THREE.MeshStandardMaterial;
  bodyMat: THREE.MeshStandardMaterial;
} | undefined;

/** Builds a full-detail old rusty/weathered PSTU bus (same realistic bus geometry, heavy rust + moss + matte wear). */
export function createRustyBus(idx: number, scaleX = 0.96, scaleY = 0.98, scaleZ = 0.84): THREE.Group {
  const { bodyGeo, rightGeo, leftGeo, frontGeo, rearGeo } = getSharedBusAssets();
  if (!sharedRustyMats) {
    const rustyMat = (tex: THREE.CanvasTexture) => new THREE.MeshStandardMaterial({
      map: tex, bumpMap: tex, bumpScale: 0.05, roughness: 0.88, metalness: 0.12, envMap: campusEnvMap(), envMapIntensity: 0.35,
    });
    sharedRustyMats = {
      sideBn: rustyMat(applyRustAndGrime(sideTexture('bn', false).image as HTMLCanvasElement, 501)),
      sideEn: rustyMat(applyRustAndGrime(sideTexture('en', true).image as HTMLCanvasElement, 509)),
      front: rustyMat(applyRustAndGrime(frontTexture(BUS_NAMES[idx % BUS_NAMES.length], PLATES[idx % PLATES.length]).image as HTMLCanvasElement, 521)),
      rear: rustyMat(applyRustAndGrime(rearTexture(PLATES[idx % PLATES.length]).image as HTMLCanvasElement, 541)),
      bodyMat: new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xb8ad92, roughness: 0.90, metalness: 0.10, envMap: campusEnvMap(), envMapIntensity: 0.3 }),
    };
  }
  const bus = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, sharedRustyMats.bodyMat);
  body.castShadow = body.receiveShadow = true;

  const rightSide = new THREE.Mesh(rightGeo, sharedRustyMats.sideEn);
  const leftSide = new THREE.Mesh(leftGeo, sharedRustyMats.sideBn);
  const frontFace = new THREE.Mesh(frontGeo, sharedRustyMats.front);
  const rearFace = new THREE.Mesh(rearGeo, sharedRustyMats.rear);
  for (const d of [rightSide, leftSide, frontFace, rearFace]) {
    d.userData.noShadow = true;
    d.castShadow = false;
  }

  bus.add(body, rightSide, leftSide, frontFace, rearFace);
  bus.scale.set(scaleX, scaleY, scaleZ);
  return bus;
}

/** Detailed 3D PSTU blue-and-white university buses parked at the First Gate bus stand. */
export function createBuses(): THREE.Group {
  const group = new THREE.Group();
  BUSES.forEach(({ at, a }, idx) => {
    const bus = createDetailedBus(idx);
    bus.position.set(at[0], 0, at[1]);
    bus.rotation.y = a; // +z is front of bus
    group.add(bus);
  });
  return group;
}
