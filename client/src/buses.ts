import * as THREE from 'three';
import { BUSES } from '../../shared/campus-props.ts';
import { Painter } from './paint.ts';
import { canvasTexture, pstuLogoTexture } from './textures.ts';
import { campusEnvMap, fbm2D, getGlassSurfaceMaps } from './pbr.ts';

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

    // 5. University livery text (always right-side-up & left-to-right even when the canvas is mirrored!)
    g.save();
    if (flipFront) { g.scale(-1, 1); g.translate(-1024, 0); }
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
  logoMat: THREE.MeshLambertMaterial;
  bodyGeo: THREE.BufferGeometry;
  bodyMat: THREE.Material;
  rightGeo: THREE.BufferGeometry;
  leftGeo: THREE.BufferGeometry;
  frontGeo: THREE.BufferGeometry;
  rearGeo: THREE.BufferGeometry;
  frontMats: THREE.MeshStandardMaterial[];
  rearMats: THREE.MeshStandardMaterial[];
} | undefined;

/**
 * Evaluates a point on the sculpted non-boxy PSTU coach shell:
 * - Subtle inward tumblehome above the beltline (roof is narrower than waist, eliminating the brick/box silhouette)
 * - Sloped aerodynamic front windshield & gently curved nose
 * - Smoothly rounded front/rear corners and domed roof crown
 * - Slight rear & front overhang ground-clearance upsweep (matching photos/bus-stand/bus-stand.jpg)
 */
const BUS_W = 2.42, BUS_H = 3.06, BUS_L = 9.4, BUS_HW = BUS_W / 2, BUS_HL = BUS_L / 2;

function busHalfWidth(y: number, z: number): number {
  // Subtle tumblehome: widest around beltline (y = 1.45), gently tapering inward toward roof & lower skirt
  const upperT = THREE.MathUtils.clamp((y - 1.45) / (BUS_H - 1.45), 0, 1);
  const lowerT = THREE.MathUtils.clamp((1.05 - y) / 0.65, 0, 1);
  let hw = BUS_HW - 0.085 * upperT * upperT - 0.035 * lowerT * lowerT;
  // Rounded roof crown curve near top
  if (y > BUS_H - 0.28) {
    const rt = (y - (BUS_H - 0.28)) / 0.28;
    hw -= 0.16 * (1 - Math.sqrt(Math.max(0, 1 - rt * rt)));
  }
  // Gently rounded front & rear corners in plan view
  const endDist = BUS_HL - Math.abs(z);
  if (endDist < 0.42) {
    const et = (0.42 - endDist) / 0.42;
    hw -= 0.13 * et * et;
  }
  return hw;
}

/** Evaluates exact front Z of the beveled extruded shell (+0.018m clearance) at height y. */
function busFrontZ(y: number): number {
  const bevel = 0.10;
  if (y <= 1.48) {
    // Lower nose quadratic curve from (BUS_HL - 0.16, 0.52) via (BUS_HL - 0.04, 0.96) to (BUS_HL - 0.04, 1.48)
    const t = THREE.MathUtils.clamp((y - 0.52) / (1.48 - 0.52), 0, 1);
    const omt = 1 - t;
    const z = omt * omt * (BUS_HL - 0.16) + 2 * omt * t * (BUS_HL - 0.04) + t * t * (BUS_HL - 0.04);
    return z + bevel + 0.018;
  }
  // Sloped windshield quadratic curve from (BUS_HL - 0.04, 1.48) via (BUS_HL - 0.16, 2.25) to (BUS_HL - 0.34, BUS_H - 0.22)
  const t = THREE.MathUtils.clamp((y - 1.48) / (BUS_H - 0.22 - 1.48), 0, 1);
  const omt = 1 - t;
  const z = omt * omt * (BUS_HL - 0.04) + 2 * omt * t * (BUS_HL - 0.16) + t * t * (BUS_HL - 0.34);
  return z + bevel + 0.018;
}

/** Evaluates exact rear Z of the beveled extruded shell (-0.018m clearance) at height y. */
function busRearZ(y: number): number {
  const bevel = 0.10;
  if (y <= 1.15) {
    const t = THREE.MathUtils.clamp((y - 0.58) / (1.15 - 0.58), 0, 1);
    const omt = 1 - t;
    const z = omt * omt * (-BUS_HL + 0.16) + 2 * omt * t * (-BUS_HL + 0.10) + t * t * (-BUS_HL + 0.08);
    return z - bevel - 0.018;
  }
  const t = THREE.MathUtils.clamp((y - 1.15) / (BUS_H - 0.30 - 1.15), 0, 1);
  const z = THREE.MathUtils.lerp(-BUS_HL + 0.08, -BUS_HL + 0.12, t);
  return z - bevel - 0.018;
}

/** Flat inner half-width of the extruded shell at height y (matching the shell's tumblehome). */
function busFlatHalfW(y: number): number {
  const upperT = THREE.MathUtils.clamp((y - 1.45) / (BUS_H - 1.45), 0, 1);
  return ((BUS_W - 0.30) / 2) * (1.0 - 0.065 * upperT * upperT);
}

function busBottomY(z: number): number {
  // Realistic ground clearance upsweep at front & rear overhangs
  const rearUp = THREE.MathUtils.clamp((-3.3 - z) / 1.4, 0, 1) * 0.14;
  const frontUp = THREE.MathUtils.clamp((z - 3.0) / 1.7, 0, 1) * 0.08;
  return 0.44 + rearUp + frontUp;
}

/** Builds a curved parametric surface grid conforming to the sculpted bus shell. */
function makeSurfaceGrid(
  uSegs: number,
  vSegs: number,
  evalPt: (u: number, v: number) => [number, number, number],
  flipWinding = false,
): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= vSegs; j++) {
    const v = j / vSegs;
    for (let i = 0; i <= uSegs; i++) {
      const u = i / uSegs;
      const [x, y, z] = evalPt(u, v);
      pos.push(x, y, z);
      uv.push(u, v);
    }
  }
  const stride = uSegs + 1;
  for (let j = 0; j < vSegs; j++) {
    for (let i = 0; i < uSegs; i++) {
      const a = j * stride + i, b = a + 1, c = a + stride, d = c + 1;
      if (flipWinding) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Builds the curved, smooth-cornered coach roof + side/front/rear sculpted shell + 3D fenders, bumpers, mirrors & roof rack. */
function buildSculptedBusBase(): THREE.Mesh {
  const p = new Painter();

  // 1. Sculpted rounded coach shell (lofted profile extruded with smooth rounded bevels!)
  const profile = new THREE.Shape();
  profile.moveTo(-BUS_HL + 0.16, 0.58);
  profile.lineTo(-3.3, 0.44);
  profile.lineTo(3.0, 0.44);
  profile.lineTo(BUS_HL - 0.16, 0.52);
  profile.quadraticCurveTo(BUS_HL - 0.04, 0.96, BUS_HL - 0.04, 1.48); // softly curved lower nose
  profile.quadraticCurveTo(BUS_HL - 0.16, 2.25, BUS_HL - 0.34, BUS_H - 0.22); // aerodynamic sloped windshield
  profile.quadraticCurveTo(BUS_HL - 0.42, BUS_H, BUS_HL - 0.72, BUS_H); // rounded front roof brow
  profile.quadraticCurveTo(0, BUS_H + 0.06, -BUS_HL + 0.55, BUS_H); // gently arched dome roof
  profile.quadraticCurveTo(-BUS_HL + 0.16, BUS_H, -BUS_HL + 0.12, BUS_H - 0.30); // rounded rear roof crown
  profile.lineTo(-BUS_HL + 0.08, 1.15);
  profile.quadraticCurveTo(-BUS_HL + 0.10, 0.72, -BUS_HL + 0.16, 0.58);
  profile.closePath();

  const innerW = BUS_W - 0.30;
  const shellGeo = new THREE.ExtrudeGeometry(profile, {
    depth: innerW,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.10,
    bevelSegments: 4,
    curveSegments: 10,
  });
  // ExtrudeGeometry extrudes in +Z; rotate so profile (x=Z, y=Y) lies in YZ and depth lies along X!
  shellGeo.translate(0, 0, -innerW / 2);
  shellGeo.rotateY(-Math.PI / 2);
  // Apply subtle tumblehome so upper body gently tapers inward (kills the boxy look!)
  const sp = shellGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i);
    const upperT = THREE.MathUtils.clamp((y - 1.45) / (BUS_H - 1.45), 0, 1);
    const scaleX = 1.0 - 0.065 * upperT * upperT;
    sp.setX(i, x * scaleX);
  }
  shellGeo.computeVertexNormals();
  // Paint lower half blue and upper half white directly on the sculpted shell vertices
  const flatShell = shellGeo.index ? shellGeo.toNonIndexed() : shellGeo;
  const fPos = flatShell.attributes.position;
  const cBlue = new THREE.Color(BLUE), cWhite = new THREE.Color(WHITE);
  const sCol: number[] = [];
  for (let i = 0; i < fPos.count; i++) {
    const c = fPos.getY(i) < 1.48 ? cBlue : cWhite;
    sCol.push(c.r, c.g, c.b);
  }
  flatShell.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3));

  // 2. Undercarriage chassis frame, axles & exhaust
  p.box([-BUS_HW + 0.24, BUS_HW - 0.24], [0.30, 0.45], [-BUS_HL + 0.35, BUS_HL - 0.35], BLACK);
  for (const z of [-2.64, 2.07]) p.rod([-BUS_HW + 0.25, 0.46, z], [BUS_HW - 0.25, 0.46, z], 0.075, BLACK, 6);
  p.rod([-0.55, 0.36, -BUS_HL + 0.8], [-0.55, 0.36, -BUS_HL + 0.08], 0.045, 0x44494e, 6); // exhaust pipe

  // 3. Sculpted wrap-around front & rear bumpers (beveled + rounded end caps)
  p.bevelBox([-BUS_HW + 0.06, BUS_HW - 0.06], [0.38, 0.62], [BUS_HL - 0.14, BUS_HL + 0.09], BLUE_DARK, 0.045);
  p.bevelBox([-BUS_HW + 0.10, BUS_HW - 0.10], [0.40, 0.60], [-BUS_HL - 0.06, -BUS_HL + 0.14], BLUE_DARK, 0.04);
  for (const s of [-1, 1]) {
    p.bevelBox([s * (BUS_HW - 0.06) - 0.06, s * (BUS_HW - 0.06) + 0.06], [0.39, 0.61], [BUS_HL - 0.42, BUS_HL + 0.04], BLUE_DARK, 0.035);
    p.bevelBox([s * (BUS_HW - 0.06) - 0.06, s * (BUS_HW - 0.06) + 0.06], [0.41, 0.59], [-BUS_HL - 0.02, -BUS_HL + 0.36], BLUE_DARK, 0.035);
  }

  // 4. 3D curved wheel arch fender flares + deep multi-ring wheels
  for (const wz of [-2.64, 2.07]) {
    for (const s of [-1, 1]) {
      const wx = s * (BUS_HW - 0.16);
      p.add(new THREE.CylinderGeometry(0.49, 0.49, 0.34, 20).rotateZ(Math.PI / 2).translate(wx, 0.49, wz), RUBBER);
      p.add(new THREE.CylinderGeometry(0.30, 0.30, 0.36, 16).rotateZ(Math.PI / 2).translate(wx, 0.49, wz), RIM);
      p.add(new THREE.CylinderGeometry(0.13, 0.13, 0.385, 10).rotateZ(Math.PI / 2).translate(wx, 0.49, wz), BLACK);
      // Curved 3D rubber fender arch rim over each wheel
      const archX = s * (BUS_HW - 0.01);
      for (let k = 0; k < 8; k++) {
        const a0 = Math.PI * (k / 8), a1 = Math.PI * ((k + 1) / 8);
        const r = 0.58;
        p.rod(
          [archX, 0.49 + Math.sin(a0) * r, wz + Math.cos(a0) * r],
          [archX, 0.49 + Math.sin(a1) * r, wz + Math.cos(a1) * r],
          0.038, BLACK, 6,
        );
      }
    }
  }

  // 5. Classic PSTU bus black tubular roof luggage carrier + aerodynamic roof vents (visible in bus-stand.jpg!)
  const rx = 0.82, ry0 = BUS_H + 0.04, ry1 = BUS_H + 0.24;
  for (const s of [-1, 1]) {
    p.rod([s * rx, ry1, -BUS_HL + 0.75], [s * rx, ry1, 1.35], 0.022, BLACK, 6);
    for (let z = -BUS_HL + 0.75; z <= 1.36; z += 1.05) p.rod([s * rx, ry0, z], [s * rx, ry1, z], 0.018, BLACK, 5);
  }
  p.rod([-rx, ry1, -BUS_HL + 0.75], [rx, ry1, -BUS_HL + 0.75], 0.022, BLACK, 6);
  p.rod([-rx, ry1, 1.35], [rx, ry1, 1.35], 0.022, BLACK, 6);
  for (const z of [-1.4, 2.2]) p.bevelBox([-0.44, 0.44], [BUS_H + 0.03, BUS_H + 0.14], [z - 0.36, z + 0.36], 0xd9dfe4, 0.03);

  // 6. Swept-forward curved bus side mirrors on dual tubular stalks
  for (const s of [-1, 1]) {
    const mx = s * (BUS_HW + 0.22);
    p.rod([s * (BUS_HW - 0.10), BUS_H - 0.24, BUS_HL - 0.34], [mx, BUS_H - 0.18, BUS_HL + 0.14], 0.026, BLACK, 6);
    p.rod([mx, BUS_H - 0.18, BUS_HL + 0.14], [mx, BUS_H - 0.48, BUS_HL + 0.22], 0.026, BLUE, 6);
    p.bevelBox([mx - 0.06, mx + 0.06], [BUS_H - 0.90, BUS_H - 0.44], [BUS_HL + 0.14, BUS_HL + 0.26], BLUE, 0.022);
    p.box([mx - 0.048, mx + 0.048], [BUS_H - 0.86, BUS_H - 0.48], [BUS_HL + 0.125, BUS_HL + 0.15], GLASS);
  }

  // Merge the sculpted shell geometry with Painter details into ONE single draw call!
  const detailsMesh = p.mesh();
  const dGeo = detailsMesh.geometry;
  const pA = flatShell.attributes.position, cA = flatShell.attributes.color;
  const pB = dGeo.attributes.position, cB = dGeo.attributes.color;
  const mergedPos = new Float32Array((pA.count + pB.count) * 3);
  const mergedCol = new Float32Array((pA.count + pB.count) * 3);
  mergedPos.set(pA.array as Float32Array, 0);
  mergedPos.set(pB.array as Float32Array, pA.count * 3);
  mergedCol.set(cA.array as Float32Array, 0);
  mergedCol.set(cB.array as Float32Array, pA.count * 3);
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(mergedCol, 3));
  merged.computeVertexNormals();
  return new THREE.Mesh(merged, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.34, metalness: 0.22, envMap: campusEnvMap(), envMapIntensity: 0.85,
  }));
}

function getSharedBusAssets() {
  if (sharedBusMats) return sharedBusMats;
  const glassMaps = getGlassSurfaceMaps(4);
  const busPanel = (map: THREE.CanvasTexture) => {
    // Derive per-pixel noisy roughness & metalness maps so dark glass windows/windshields have realistic dust/smudge sparkle
    const S = 128;
    const rc = document.createElement('canvas'), mc = document.createElement('canvas');
    rc.width = rc.height = mc.width = mc.height = S;
    const rg = rc.getContext('2d')!, mg = mc.getContext('2d')!;
    rg.drawImage(map.image as HTMLCanvasElement, 0, 0, S, S);
    const img = rg.getImageData(0, 0, S, S), mImg = mg.createImageData(S, S);
    const d = img.data, md = mImg.data;
    let seed = 431;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 4;
        const r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255;
        const lum = 0.299 * r + 0.587 * gr + 0.114 * b;
        const isGlass = lum < 0.28 && b >= r - 0.04;
        const n = fbm2D((x / S) * 10, (y / S) * 10, 10, 2, 71) * 0.10 + rnd() * 0.035;
        const rough = isGlass ? Math.round((0.04 + n) * 255) : Math.round((0.24 + n * 0.5) * 255);
        const metal = isGlass ? 116 : 72; // 0.45 glass reflection vs 0.28 painted metal
        d[i] = d[i + 1] = d[i + 2] = rough; d[i + 3] = 255;
        md[i] = md[i + 1] = md[i + 2] = metal; md[i + 3] = 255;
      }
    }
    rg.putImageData(img, 0, 0);
    mg.putImageData(mImg, 0, 0);
    const roughnessMap = new THREE.CanvasTexture(rc);
    const metalnessMap = new THREE.CanvasTexture(mc);
    return new THREE.MeshStandardMaterial({
      map, roughnessMap, roughness: 1.0, metalnessMap, metalness: 1.0,
      normalMap: glassMaps.normalMap, normalScale: new THREE.Vector2(0.06, 0.06),
      envMap: campusEnvMap(), envMapIntensity: 1.60,
    });
  };
  const sideBn = busPanel(sideTexture('bn', false));
  const sideEn = busPanel(sideTexture('en', true));
  const logoMat = new THREE.MeshLambertMaterial({ map: pstuLogoTexture(), transparent: true, alphaTest: 0.08 });

  const baseMesh = buildSculptedBusBase();
  const yTop = BUS_H - 0.16;

  // Curved side panels conforming to the tumblehome & sloped front windshield!
  const rightGeo = makeSurfaceGrid(24, 8, (u, v) => {
    // u = 0 at front (+z), 1 at rear (-z) to match PlaneGeometry.rotateY(PI/2)
    const y = THREE.MathUtils.lerp(0.46, yTop, v);
    const zF = busFrontZ(y) - 0.16, zR = busRearZ(y) + 0.16;
    const z = THREE.MathUtils.lerp(zF, zR, u);
    const yb = Math.max(y, busBottomY(z));
    return [busHalfWidth(yb, z) + 0.012, yb, z];
  }, false);

  const leftGeo = makeSurfaceGrid(24, 8, (u, v) => {
    // u = 0 at rear (-z), 1 at front (+z) to match PlaneGeometry.rotateY(-PI/2)
    const y = THREE.MathUtils.lerp(0.46, yTop, v);
    const zF = busFrontZ(y) - 0.16, zR = busRearZ(y) + 0.16;
    const z = THREE.MathUtils.lerp(zR, zF, u);
    const yb = Math.max(y, busBottomY(z));
    return [-busHalfWidth(yb, z) - 0.012, yb, z];
  }, false);

  // Sloped front windshield + nose fascia sitting cleanly on the front face of the beveled shell!
  const frontGeo = makeSurfaceGrid(12, 12, (u, v) => {
    const xf = u * 2 - 1;
    const y = THREE.MathUtils.lerp(0.56, BUS_H - 0.24, v);
    const hw = busFlatHalfW(y) - 0.01;
    return [xf * hw, y, busFrontZ(y)];
  }, false);

  // Rear glass + tail lights + plate sitting cleanly on the rear face of the beveled shell!
  const rearGeo = makeSurfaceGrid(12, 10, (u, v) => {
    const xf = 1 - u * 2;
    const y = THREE.MathUtils.lerp(0.60, BUS_H - 0.30, v);
    const hw = busFlatHalfW(y) - 0.01;
    return [xf * hw, y, busRearZ(y)];
  }, false);

  const frontMats = BUS_NAMES.map((name, i) => busPanel(frontTexture(name, PLATES[i])));
  const rearMats = PLATES.map((plate) => busPanel(rearTexture(plate)));

  return (sharedBusMats = {
    sideBn, sideEn, logoMat, bodyGeo: baseMesh.geometry, bodyMat: baseMesh.material as THREE.Material,
    rightGeo, leftGeo, frontGeo, rearGeo, frontMats, rearMats,
  });
}

/** Builds one full-detail curved PSTU blue-and-white Tata/Hino university bus (+z = front), sharing cached geometry & PBR textures. */
export function createDetailedBus(idx: number, scaleX = 1, scaleY = 1, scaleZ = 1): THREE.Group {
  const { sideBn, sideEn, logoMat, bodyGeo, bodyMat, rightGeo, leftGeo, frontGeo, rearGeo, frontMats, rearMats } = getSharedBusAssets();

  const bus = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = body.receiveShadow = true;

  const rightSide = new THREE.Mesh(rightGeo, sideEn);
  const leftSide = new THREE.Mesh(leftGeo, sideBn);
  const frontFace = new THREE.Mesh(frontGeo, frontMats[idx % frontMats.length]);
  const rearFace = new THREE.Mesh(rearGeo, rearMats[idx % rearMats.length]);
  const logoRight = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.45).rotateY(Math.PI / 2).translate(busHalfWidth(1.38, 2.2) + 0.024, 1.38, 2.2), logoMat);
  const logoLeft = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.45).rotateY(-Math.PI / 2).translate(-busHalfWidth(1.38, -2.05) - 0.024, 1.38, -2.05), logoMat);

  bus.add(body, rightSide, leftSide, frontFace, rearFace, logoRight, logoLeft);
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

/** Builds a full-detail old rusty/weathered PSTU bus (same curved bus geometry, heavy rust + moss + matte wear). */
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
