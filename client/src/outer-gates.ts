import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FIRST_GATE_ARCH, OUTER_BUILDINGS, type OuterBuilding } from '../../shared/outer-gates.ts';
import { Painter } from './paint.ts';
import { canvasTexture } from './textures.ts';
import { campusEnvMap, fbm2D, getGatePbrKit, heightToNormal } from './pbr.ts';

const BANGLA = '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", sans-serif';

/** Collects textured box/quad geometries with world-scale UVs so a material renders in ONE draw call. */
class TexBatch {
  private geos: THREE.BufferGeometry[] = [];

  private push(g: THREE.BufferGeometry, m: THREE.Matrix4) {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.applyMatrix4(m);
    this.geos.push(flat);
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: THREE.Matrix4, uTile = 2, vTile = 2) {
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
    if (w < 0.005 || h < 0.005 || d < 0.005) return;
    const g = new THREE.BoxGeometry(w, h, d).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    // BoxGeometry face order: +x (d,h), -x (d,h), +y (w,d), -y (w,d), +z (w,h), -z (w,h)
    const scales: [number, number][] = [[d / uTile, h / vTile], [d / uTile, h / vTile], [w / uTile, d / vTile], [w / uTile, d / vTile], [w / uTile, h / vTile], [w / uTile, h / vTile]];
    for (let f = 0; f < 6; f++) {
      const [su, sv] = scales[f];
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
      }
    }
    this.push(g, m);
  }

  quad(a: number[], b: number[], c: number[], d: number[], m: THREE.Matrix4, uScale = 1, vScale = 1) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, uScale, 0, uScale, vScale, 0, 0, uScale, vScale, 0, vScale], 2));
    g.computeVertexNormals();
    this.push(g, m);
  }

  mesh(mat: THREE.Material, cast = true): THREE.Mesh | null {
    if (!this.geos.length) return null;
    const m = new THREE.Mesh(mergeGeometries(this.geos), mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  }
}

/** Builds a PBR weathered Bangladesh concrete/plaster texture with tropical rain streaks, damp moss & real normal/roughness maps. */
function makeWeatheredWallMat(baseHex: string, mossStrength: number, tileGrid: boolean, seed: number): THREE.MeshStandardMaterial {
  const S = 256;
  const hc = document.createElement('canvas'); hc.width = hc.height = S;
  const hg = hc.getContext('2d')!;
  const rc = document.createElement('canvas'); rc.width = rc.height = S;
  const rg = rc.getContext('2d')!;
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;

  const map = canvasTexture(S, S, (g) => {
    g.fillStyle = baseHex; g.fillRect(0, 0, S, S);
    hg.fillStyle = '#909090'; hg.fillRect(0, 0, S, S);
    rg.fillStyle = '#d4d4d4'; rg.fillRect(0, 0, S, S);

    if (tileGrid) {
      // Narrow horizontal olive-beige facade brick tiles (exact Shahjahan/bKash 3-story building in Street View!)
      const rows = 16, cols = 4, bh = S / rows, bw = S / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (bw / 2);
        for (let c = -1; c <= cols; c++) {
          const x = c * bw + off, y = r * bh;
          g.fillStyle = rnd() < 0.5 ? '#ffffff14' : '#00000014';
          g.fillRect(x + 1, y + 1, bw - 2, bh - 2);
          g.strokeStyle = '#4e483666'; g.lineWidth = 1.5; g.strokeRect(x, y, bw, bh);
          hg.fillStyle = '#c8c8c8'; hg.fillRect(x + 1, y + 1, bw - 2, bh - 2);
          hg.strokeStyle = '#383838'; hg.lineWidth = 1.5; hg.strokeRect(x, y, bw, bh);
        }
      }
    }

    // Tropical rain-drip streaks & damp moss patches near ledges/cornices
    for (let i = 0; i < 18; i++) {
      const sx = rnd() * S, sw = 6 + rnd() * 22, sl = 55 + rnd() * 165;
      const grad = g.createLinearGradient(0, 0, 0, sl);
      grad.addColorStop(0, `rgba(42, 48, 34, ${(0.22 + rnd() * 0.25) * mossStrength})`);
      grad.addColorStop(1, 'rgba(42, 48, 34, 0)');
      g.fillStyle = grad; g.fillRect(sx, 0, sw, sl);
    }
    // Fine stucco grain & weathering blotches
    for (let py = 0; py < S; py += 4) {
      for (let px = 0; px < S; px += 4) {
        const n = fbm2D((px / S) * 6, (py / S) * 6, 6, 2, seed);
        if (n < 0.44) { g.fillStyle = `rgba(38, 42, 30, ${(0.44 - n) * 0.55 * mossStrength})`; g.fillRect(px, py, 4, 4); }
        const rv = Math.round((0.76 + n * 0.22) * 255);
        rg.fillStyle = `rgb(${rv},${rv},${rv})`; rg.fillRect(px, py, 4, 4);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const normalMap = heightToNormal(hc, tileGrid ? 2.6 : 1.6);
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({
    map, normalMap, normalScale: new THREE.Vector2(tileGrid ? 0.75 : 0.42, tileGrid ? 0.75 : 0.42),
    roughnessMap, roughness: 1.0, metalness: 0.04, envMap: campusEnvMap(), envMapIntensity: 0.45,
  });
}

/** Real corrugated GI tin sheet PBR material (rusty weathered tin OR bright silver galvanized tin). */
function makeCorrugatedTinMat(rusty: boolean): THREE.MeshStandardMaterial {
  const S = 256;
  const hc = document.createElement('canvas'); hc.width = hc.height = S;
  const hg = hc.getContext('2d')!;
  let s = rusty ? 811 : 823;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;

  const map = canvasTexture(S, S, (g) => {
    g.fillStyle = rusty ? '#8f725c' : '#bfc6ca'; g.fillRect(0, 0, S, S);
    // Sinusoidal corrugation ribs running along V
    const ribs = 16, rw = S / ribs;
    for (let i = 0; i < ribs; i++) {
      const x = i * rw;
      const gf = g.createLinearGradient(x, 0, x + rw, 0);
      gf.addColorStop(0, rusty ? '#4c382c88' : '#70787e88');
      gf.addColorStop(0.5, rusty ? '#d8c4b066' : '#ffffff77');
      gf.addColorStop(1, rusty ? '#4c382c88' : '#70787e88');
      g.fillStyle = gf; g.fillRect(x, 0, rw, S);
      const hf = hg.createLinearGradient(x, 0, x + rw, 0);
      hf.addColorStop(0, '#262626'); hf.addColorStop(0.5, '#f0f0f0'); hf.addColorStop(1, '#262626');
      hg.fillStyle = hf; hg.fillRect(x, 0, rw, S);
    }
    // Horizontal sheet overlap seams + rust blotches
    g.fillStyle = '#2a221c88'; g.fillRect(0, 126, S, 3);
    for (let i = 0; i < (rusty ? 65 : 22); i++) {
      g.fillStyle = rusty ? `rgba(${110 + Math.floor(rnd() * 55)}, ${46 + Math.floor(rnd() * 30)}, 20, ${0.25 + rnd() * 0.4})` : 'rgba(115, 76, 48, 0.18)';
      g.fillRect(rnd() * S, rnd() * S, 8 + rnd() * 34, 18 + rnd() * 75);
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const normalMap = heightToNormal(hc, 3.2);
  return new THREE.MeshStandardMaterial({
    map, normalMap, normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: rusty ? 0.78 : 0.42, metalness: rusty ? 0.25 : 0.55,
    envMap: campusEnvMap(), envMapIntensity: rusty ? 0.45 : 0.95, side: THREE.DoubleSide,
  });
}

/** Stretched polyethylene plastic tarp awning texture with diagonal creases & sunlit translucency sheen (Pirtala Bazar signature!). */
function makeTarpMat(hex: string): THREE.MeshStandardMaterial {
  const S = 256;
  const hc = document.createElement('canvas'); hc.width = hc.height = S;
  const hg = hc.getContext('2d')!;
  const map = canvasTexture(S, S, (g) => {
    g.fillStyle = hex; g.fillRect(0, 0, S, S);
    hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
    // Woven poly tarp stripes & diagonal tension fold creases
    g.strokeStyle = '#ffffff26'; g.lineWidth = 2;
    for (let i = 0; i < S; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke(); }
    for (let i = 0; i < 10; i++) {
      const y = i * 28;
      const gf = g.createLinearGradient(0, y, S, y + 36);
      gf.addColorStop(0, '#00000028'); gf.addColorStop(0.5, '#ffffff24'); gf.addColorStop(1, '#00000028');
      g.fillStyle = gf; g.fillRect(0, y, S, 18);
      hg.fillStyle = i % 2 ? '#a8a8a8' : '#585858'; hg.fillRect(0, y, S, 14);
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({
    map, normalMap: heightToNormal(hc, 1.8), normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.38, metalness: 0.06, envMap: campusEnvMap(), envMapIntensity: 0.55, side: THREE.DoubleSide,
  });
}

/** Realistic dark open-front Bangladeshi shop interior texture: hanging chip garlands, pharmacy medicine shelves, or tea/singara stall! */
function makeShopInteriorMat(kind: 'snacks' | 'pharmacy' | 'tea' | 'atm'): THREE.MeshStandardMaterial {
  const tex = canvasTexture(512, 256, (g) => {
    if (kind === 'atm') {
      // Exact Bangladesh Krishi Bank 24/7 ATM green-and-white wavy graphic booth!
      g.fillStyle = '#f2f5f2'; g.fillRect(0, 0, 512, 256);
      g.fillStyle = '#187c44';
      g.beginPath(); g.moveTo(0, 0); g.lineTo(512, 0); g.lineTo(512, 86); g.quadraticCurveTo(256, 128, 0, 74); g.closePath(); g.fill();
      g.fillStyle = '#126436'; g.fillRect(0, 210, 512, 46);
      // Frosted glass ATM door frame in center + ATM terminal silhouette
      g.fillStyle = '#24343c'; g.fillRect(156, 68, 200, 184);
      g.fillStyle = '#7ca4a8'; g.fillRect(166, 78, 86, 164); g.fillRect(260, 78, 86, 164);
      g.fillStyle = '#145c34'; g.fillRect(166, 134, 180, 34);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
      g.font = `900 42px Arial, sans-serif`; g.fillText('ATM', 80, 136); g.fillText('ATM', 432, 136);
      g.font = `700 22px Arial, sans-serif`; g.fillStyle = '#16743e'; g.fillText('24/7', 80, 174); g.fillText('24/7', 432, 174);
      g.fillStyle = '#ffffff'; g.font = `700 22px ${BANGLA}`; g.fillText('বাংলাদেশ কৃষি ব্যাংক ATM', 256, 38);
      return;
    }

    // Dark shaded shop interior background + bright ceiling fluorescent tube-light!
    const bg = g.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, '#36302a'); bg.addColorStop(0.25, '#221e1a'); bg.addColorStop(1, '#12100e');
    g.fillStyle = bg; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#fff9e6'; g.fillRect(110, 14, 292, 9); // tube light

    if (kind === 'pharmacy') {
      // Packed medicine shelves (Mehedi Medical Hall & Shahjahan Medical Hall!)
      const cols = ['#f2f4f6', '#d83a34', '#2a78c4', '#289c54', '#f0b828', '#e86828', '#8a4ca8'];
      for (let row = 0; row < 5; row++) {
        const y = 42 + row * 38;
        g.fillStyle = '#7c6244'; g.fillRect(18, y + 28, 476, 6);
        for (let x = 24; x < 484; x += 18) {
          const h = 14 + ((x * 7 + row * 13) % 14);
          g.fillStyle = cols[(x + row * 3) % cols.length];
          g.fillRect(x, y + 28 - h, 14, h);
        }
      }
      // Glass-top wooden pharmacy counter across lower foreground
      g.fillStyle = '#8b6844'; g.fillRect(0, 206, 512, 50);
      g.fillStyle = '#b4ccd4aa'; g.fillRect(24, 194, 464, 16);
    } else if (kind === 'tea') {
      // Green painted wooden tea/singara stall interior + warm glass display box
      g.fillStyle = '#245c38'; g.fillRect(0, 32, 512, 160);
      g.fillStyle = '#5c4028'; g.fillRect(20, 92, 472, 8);
      for (let x = 36; x < 460; x += 48) {
        g.fillStyle = '#e8dec8'; g.fillRect(x, 60, 26, 32); // biscuit jars
        g.fillStyle = '#c83428'; g.fillRect(x + 2, 54, 22, 8);
      }
      // Orange counter & singara glass cabinet
      g.fillStyle = '#d8641e'; g.fillRect(0, 188, 512, 68);
      g.fillStyle = '#e8d09088'; g.fillRect(160, 132, 192, 58);
      g.strokeStyle = '#d4dae0'; g.lineWidth = 4; g.strokeRect(160, 132, 192, 58);
    } else {
      // Bustling grocery/confectionery shop with colorful hanging garlands of chip packets + hanging bananas!
      const shelfCols = ['#d8322c', '#f0b81e', '#1c78c8', '#229648', '#e86820', '#f4f0e4'];
      for (let row = 0; row < 4; row++) {
        const y = 46 + row * 44;
        g.fillStyle = '#6c5036'; g.fillRect(20, y + 32, 472, 6);
        for (let x = 28; x < 476; x += 26) {
          g.fillStyle = shelfCols[(x + row * 5) % shelfCols.length];
          g.fillRect(x, y + 6, 20, 26);
        }
      }
      // Vertical hanging garlands of bright red/yellow/green/orange chip packets right at the front entrance!
      for (let s = 0; s < 11; s++) {
        const sx = 28 + s * 45;
        g.strokeStyle = '#cccccc88'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, 165); g.stroke();
        for (let k = 0; k < 5; k++) {
          g.fillStyle = shelfCols[(s * 3 + k) % shelfCols.length];
          g.fillRect(sx - 12, 10 + k * 29, 24, 24);
          g.fillStyle = '#ffffff66'; g.fillRect(sx - 8, 16 + k * 29, 16, 6);
        }
      }
      // Hanging yellow banana bunch on right
      g.fillStyle = '#e8c424';
      for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(454 + k * 6, 78 + (k % 2) * 8, 5, 16, 0.25, 0, Math.PI * 2); g.fill(); }
    }
  });
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0.05 });
}

/** Realistic ribbed rolling metal shutter texture with optional painted brand branding (e.g. bright yellow BIZLI CABLES). */
function makeShutterMat(hex: string, brand?: { text: string; sub: string; fg: string }): THREE.MeshStandardMaterial {
  const S = 256;
  const hc = document.createElement('canvas'); hc.width = hc.height = S;
  const hg = hc.getContext('2d')!;
  const map = canvasTexture(S, S, (g) => {
    g.fillStyle = hex; g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 16) {
      g.fillStyle = '#0000002c'; g.fillRect(0, y, S, 3);
      g.fillStyle = '#ffffff1e'; g.fillRect(0, y + 3, S, 3);
      hg.fillStyle = '#282828'; hg.fillRect(0, y, S, 4);
      hg.fillStyle = '#e0e0e0'; hg.fillRect(0, y + 4, S, 12);
    }
    // Bottom mud grime
    const mud = g.createLinearGradient(0, 190, 0, S);
    mud.addColorStop(0, '#00000000'); mud.addColorStop(1, '#261e1688');
    g.fillStyle = mud; g.fillRect(0, 190, S, 66);
    if (brand) {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = brand.fg;
      g.font = '900 54px "Arial Black", Impact, sans-serif'; g.fillText(brand.text, 128, 108);
      g.font = `700 26px ${BANGLA}`; g.fillText(brand.sub, 128, 158);
    }
  });
  return new THREE.MeshStandardMaterial({
    map, normalMap: heightToNormal(hc, 2.8), normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.56, metalness: 0.35, envMap: campusEnvMap(), envMapIntensity: 0.65,
  });
}

/** Creates a crisp Bangla/English shop fascia signboard mesh in the building's local frame (+z = front). */
function makeSign(
  text: string, sub: string, w: number, h: number,
  bg: string, fg: string, border: string,
  localPos: [number, number, number], worldM: THREE.Matrix4,
  aged = false,
): THREE.Mesh {
  const tex = canvasTexture(512, 128, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, 512, 128);
    g.strokeStyle = border; g.lineWidth = 6; g.strokeRect(5, 5, 502, 118);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg;
    g.font = `700 ${sub ? 42 : 52}px ${BANGLA}`;
    const mw = g.measureText(text).width;
    if (mw > 470) g.font = `700 ${Math.floor(((sub ? 42 : 52) * 470) / mw)}px ${BANGLA}`;
    g.fillText(text, 256, sub ? 48 : 66);
    if (sub) { g.font = `600 25px ${BANGLA}`; g.fillStyle = border; g.fillText(sub, 256, 98); }
    if (aged) {
      // Subtle outdoor weathering grime over hand-painted bazar boards
      const gr = g.createLinearGradient(0, 0, 0, 128);
      gr.addColorStop(0, 'rgba(60,52,36,0.22)'); gr.addColorStop(1, 'rgba(40,36,24,0.14)');
      g.fillStyle = gr; g.fillRect(0, 0, 512, 128);
    }
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h).translate(localPos[0], localPos[1], localPos[2]),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.06 }),
  );
  mesh.applyMatrix4(worldM);
  return mesh;
}

/**
 * Builds photorealistic, Street-View-accurate 3D models of the real shops, banks, hospitals, mosques, and houses
 * immediately OUTSIDE PSTU 1st Gate, Main Gate, and 2nd Gate (Pirtala Bazar).
 */
export function createOuterGateBuildings(): THREE.Group {
  const group = new THREE.Group();
  const kit = getGatePbrKit();

  // Shared photorealistic PBR batches (1 draw call per surface family!)
  const brick = new TexBatch();
  const concrete = new TexBatch();
  const oliveTile = new TexBatch();
  const mintWall = new TexBatch();
  const emeraldWall = new TexBatch();
  const rustyTin = new TexBatch();
  const silverTin = new TexBatch();
  const tarpOrange = new TexBatch();
  const tarpGreen = new TexBatch();
  const tarpRed = new TexBatch();
  const tarpWhite = new TexBatch();
  const shopSnacks = new TexBatch();
  const shopPharma = new TexBatch();
  const shopTea = new TexBatch();
  const shopAtm = new TexBatch();
  const shutterYellow = new TexBatch();
  const shutterBlue = new TexBatch();
  const shutterBrown = new TexBatch();
  const shutterGrey = new TexBatch();

  const p = new Painter();
  const glass = new Painter();
  const m = new THREE.Matrix4();

  const win = (x0: number, x1: number, y0: number, y1: number, z: number, frameCol: number, grilleCol = 0x243038) => {
    p.box([x0 - 0.11, x1 + 0.11], [y0 - 0.11, y1 + 0.11], [z - 0.08, z + 0.05], frameCol);
    // Projecting concrete sun-shade chajja above window
    p.box([x0 - 0.18, x1 + 0.18], [y1 + 0.11, y1 + 0.21], [z - 0.02, z + 0.36], frameCol);
    glass.box([x0, x1], [y0, y1], [z + 0.02, z + 0.07], 0xffffff);
    // Realistic vertical & horizontal iron security grilles
    for (let y = y0 + 0.24; y < y1 - 0.1; y += 0.26) p.box([x0, x1], [y, y + 0.022], [z + 0.07, z + 0.092], grilleCol);
    for (let x = x0 + 0.28; x < x1 - 0.1; x += 0.32) p.box([x, x + 0.022], [y0, y1], [z + 0.07, z + 0.092], grilleCol);
  };

  /** Recessed open shop bay with textured interior + dark shadow overhang. */
  const openBay = (batch: TexBatch, x0: number, x1: number, y0: number, y1: number, z: number) => {
    batch.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], m, 1, 1);
  };

  /** Sloped awning (tin or draped plastic tarp) with realistic bamboo/iron support posts. */
  const awning = (batch: TexBatch, x0: number, x1: number, yTop: number, zStart: number, reach: number, drop: number, postCol = 0x564638) => {
    batch.quad([x0, yTop, zStart], [x1, yTop, zStart], [x1, yTop - drop, zStart + reach], [x0, yTop - drop, zStart + reach], m, Math.max(1, (x1 - x0) / 2.2), 1.4);
    const nPosts = Math.max(2, Math.round((x1 - x0) / 3.2) + 1);
    for (let i = 0; i < nPosts; i++) {
      const x = x0 + 0.14 + ((x1 - x0 - 0.28) * i) / (nPosts - 1);
      p.rod([x, 0, zStart + reach - 0.1], [x, yTop - drop, zStart + reach - 0.1], 0.035, postCol, 6);
    }
  };

  const addSign = (text: string, sub: string, sw: number, sh: number, bg: string, fg: string, border: string, lx: number, ly: number, lz: number, aged = false) => {
    group.add(makeSign(text, sub, sw, sh, bg, fg, border, [lx, ly, lz], m, aged));
  };

  for (const b of OUTER_BUILDINGS as OuterBuilding[]) {
    const hw = b.w / 2, hd = b.d / 2;
    p.at(b.at[0], b.at[1], b.a);
    glass.at(b.at[0], b.at[1], b.a);
    m.makeRotationY(b.a).setPosition(b.at[0], 0, b.at[1]);

    switch (b.kind) {
      // =====================================================================
      // 1. OUTSIDE 1ST GATE (Street View Apr 2025: recording.mp4 00:50 - 02:30)
      // =====================================================================
      case 'tawhid-homeo': {
        // Exact match to recording.mp4 01:15: steep rusty hip-roof GI tin shack right next to 1st Gate!
        concrete.box(-hw, hw, 0, 0.26, -hd, hd + 0.18, m, 2, 1);
        // Grey corrugated tin side & back walls
        silverTin.box(-hw, hw, 0.26, 2.55, -hd, hd - 0.1, m, 2.4, 2.4);
        // Mossy faded-green painted wooden front panels + open white-framed doorway
        p.box([-hw, -0.75], [0.26, 2.48], [hd - 0.12, hd + 0.02], 0x3b6e4c);
        p.box([0.75, hw], [0.26, 2.48], [hd - 0.12, hd + 0.02], 0x3b6e4c);
        p.box([-0.75, 0.75], [2.25, 2.52], [hd - 0.12, hd + 0.04], 0xeae8e0);
        openBay(shopPharma, -0.72, 0.72, 0.26, 2.25, hd - 0.06);
        // Steep weathered rusty corrugated GI tin hip roof overhanging all sides!
        const rY0 = 2.48, rY1 = 3.55;
        rustyTin.quad([-hw - 0.45, rY0, hd + 0.55], [hw + 0.45, rY0, hd + 0.55], [hw - 1.1, rY1, 0], [-hw + 1.1, rY1, 0], m, 3, 2);
        rustyTin.quad([hw + 0.45, rY0, -hd - 0.45], [-hw - 0.45, rY0, -hd - 0.45], [-hw + 1.1, rY1, 0], [hw - 1.1, rY1, 0], m, 3, 2);
        rustyTin.quad([hw + 0.45, rY0, hd + 0.55], [hw + 0.45, rY0, -hd - 0.45], [hw - 1.1, rY1, 0], [hw - 1.1, rY1, 0], m, 2, 2);
        rustyTin.quad([-hw - 0.45, rY0, -hd - 0.45], [-hw - 0.45, rY0, hd + 0.55], [-hw + 1.1, rY1, 0], [-hw + 1.1, rY1, 0], m, 2, 2);
        addSign('তাওহীদ হোমিওপ্যাথি', 'হোমিও চিকিৎসালয়', b.w - 0.3, 0.62, '#a8221e', '#ffffff', '#f5dca0', 0, 2.55, hd + 0.46, true);
        break;
      }

      case 'brick-market-1st': {
        // Exact match to recording.mp4 01:15: 2-story raw exposed red-brown brick upper + raw concrete frame + teal veranda grilles + yellow BIZLI CABLES!
        concrete.box(-hw, hw, 0, 0.28, -hd, hd + 0.25, m, 3, 1);
        // Deep recessed ground-floor market shops
        concrete.box(-hw, hw, 0.28, 3.25, -hd, hd - 0.45, m, 3, 3);
        // Unplastered real PBR terracotta-brick 2nd floor!
        brick.box(-hw, hw, 3.25, 6.55, -hd, hd - 0.38, m, 1.5, 1.0);
        // Raw grey concrete floor slab & overhanging roof slab + 5 structural concrete piers
        concrete.box(-hw - 0.15, hw + 0.15, 3.16, 3.44, -hd - 0.1, hd + 0.62, m, 3, 1);
        concrete.box(-hw - 0.15, hw + 0.15, 6.50, 6.84, -hd - 0.1, hd + 0.52, m, 3, 1);
        for (let i = 0; i <= 4; i++) {
          const x = -hw + (i * b.w) / 4;
          concrete.box(x - 0.20, x + 0.20, 0.28, 6.55, hd - 0.35, hd + 0.24, m, 1, 2);
        }
        // Teal-green security grille lattice enclosing the 2nd-floor open veranda!
        for (let i = 0; i < 4; i++) {
          const bx0 = -hw + (i * b.w) / 4 + 0.22, bx1 = -hw + ((i + 1) * b.w) / 4 - 0.22;
          // Brick half-parapet + teal vertical/horizontal grilles above
          brick.box(bx0, bx1, 3.44, 4.32, hd + 0.08, hd + 0.24, m, 1.2, 0.8);
          for (let x = bx0 + 0.22; x < bx1 - 0.1; x += 0.32) p.box([x, x + 0.028], [4.32, 6.50], [hd + 0.14, hd + 0.18], 0x227c72);
          for (let y = 4.65; y < 6.45; y += 0.42) p.box([bx0, bx1], [y, y + 0.028], [hd + 0.14, hd + 0.18], 0x227c72);
          // Ground floor: yellow BIZLI CABLES shutter bays + open confectionery/tailor shop bays
          if (i === 0 || i === 1) {
            shutterYellow.quad([bx0, 0.28, hd - 0.32], [bx1, 0.28, hd - 0.32], [bx1, 2.85, hd - 0.32], [bx0, 2.85, hd - 0.32], m, 1, 1);
          } else if (i === 2) {
            openBay(shopSnacks, bx0, bx1, 0.28, 2.85, hd - 0.35);
          } else {
            shutterGrey.quad([bx0, 0.28, hd - 0.32], [bx1, 0.28, hd - 0.32], [bx1, 2.85, hd - 0.32], [bx0, 2.85, hd - 0.32], m, 1, 1);
          }
        }
        addSign('BIZLI CABLES', 'ইলেকট্রিক অ্যান্ড হার্ডওয়্যার', 6.4, 0.76, '#f2c418', '#b81a14', '#181a1c', -3.8, 3.30, hd + 0.65);
        addSign('মার্কেট টেইলার্স অ্যান্ড ক্লথ স্টোর', 'পবিপ্রবি ১ম গেট', 6.2, 0.76, '#f6f4ec', '#b42020', '#1c4488', 3.8, 3.30, hd + 0.65, true);
        break;
      }

      case 'shahjahan-bkash': {
        // Exact match to recording.mp4 02:17: 3-story weathered pale olive-beige brick-tile building with TWO 45° CHAMFERED BAY BALCONIES wrapped in blue diamond grilles!
        concrete.box(-hw, hw, 0, 0.32, -hd, hd + 0.32, m, 3, 1);
        oliveTile.box(-hw, hw, 0.32, 9.5, -hd, hd - 0.35, m, 2.2, 2.2);
        concrete.box(-hw - 0.16, hw + 0.16, 9.5, 9.85, -hd - 0.16, hd + 0.35, m, 3, 1);
        // Ground-floor deep shaded veranda piers
        for (const x of [-hw + 0.22, -2.8, 2.2, hw - 0.22]) concrete.box(x - 0.22, x + 0.22, 0.32, 3.35, hd - 0.25, hd + 0.28, m, 1, 2);
        concrete.box(-hw, hw, 3.22, 3.48, hd - 0.35, hd + 0.35, m, 3, 1);

        // TWO real 45° chamfered hexagonal projecting bay balconies on 2nd & 3rd floor (recording.mp4 02:17!)
        for (const cx of [-4.2, 4.2]) {
          for (const f of [3.48, 6.48]) {
            // Projecting stepped hexagonal bay slab & half-wall
            oliveTile.box(cx - 2.1, cx + 2.1, f, f + 1.05, hd - 0.35, hd + 0.62, m, 1.6, 1.2);
            oliveTile.box(cx - 2.55, cx + 2.55, f, f + 1.05, hd - 0.35, hd + 0.25, m, 1.6, 1.2);
            concrete.box(cx - 2.6, cx + 2.6, f + 2.75, f + 2.95, hd - 0.35, hd + 0.68, m, 2, 0.5);
            // Blue steel security grilles enclosing the projecting bay balcony
            for (let x = cx - 2.0; x <= cx + 2.01; x += 0.36) p.box([x, x + 0.028], [f + 1.05, f + 2.75], [hd + 0.56, hd + 0.60], 0x246aa4);
            for (let y = f + 1.35; y < f + 2.7; y += 0.42) p.box([cx - 2.05, cx + 2.05], [y, y + 0.028], [hd + 0.56, hd + 0.60], 0x246aa4);
            // Recessed dark window inside bay
            glass.box([cx - 1.5, cx + 1.5], [f + 1.1, f + 2.55], [hd - 0.32, hd - 0.25], 0xffffff);
          }
        }
        // Center white-trimmed windows
        for (const f of [3.5, 6.5]) win(-1.0, 1.0, f + 0.8, f + 2.35, hd - 0.33, 0xf2f0e6, 0x246aa4);
        // Ground floor: Left = Dutch-Bangla Bank stairwell + blue shutter; Right = open Shahjahan Medical Hall & bKash Service Point!
        shutterBlue.quad([-hw + 0.45, 0.32, hd - 0.28], [-3.05, 0.32, hd - 0.28], [-3.05, 2.85, hd - 0.28], [-hw + 0.45, 2.85, hd - 0.28], m, 1, 1);
        openBay(shopPharma, 2.45, hw - 0.45, 0.32, 2.85, hd - 0.30);
        // Red & white bKash counter in front right bay + arched blue DBBL entrance awning
        p.bevelBox([2.8, 5.4], [0.32, 1.18], [hd - 0.15, hd + 0.35], 0xe2136e, 0.03);
        awning(tarpWhite, -2.55, 1.95, 2.95, hd - 0.15, 0.95, 0.35, 0x1652a4);
        addSign('ডাচ-বাংলা ব্যাংক পিএলসি প্রবেশ পথ', 'ATM & Agent Banking', 4.6, 0.82, '#ffffff', '#124a8c', '#1866b8', -4.2, 3.35, hd + 0.40);
        addSign('বিকাশ সার্ভিস পয়েন্ট · শাহজাহান মেডিকেল হল', 'bKash · Nagad · পেমেন্ট', 7.2, 0.88, '#e2136e', '#ffffff', '#ffd4e8', 3.8, 3.35, hd + 0.40);
        break;
      }

      case 'agrani-bank': {
        // 3-story weathered grey concrete Agrani Bank PLC + SWAN dealer with stepped concrete front stairs
        for (let s = 0; s < 3; s++) concrete.box(-hw, hw, 0, 0.16 * (3 - s), hd - 0.1, hd + 0.35 + s * 0.34, m, 3, 1);
        concrete.box(-hw, hw, 0.48, 9.5, -hd, hd - 0.1, m, 2.6, 2.6);
        concrete.box(-hw - 0.18, hw + 0.18, 9.5, 9.85, -hd - 0.18, hd + 0.35, m, 3, 1);
        for (const f of [3.5, 6.5]) {
          concrete.box(-hw - 0.08, hw + 0.08, f - 0.12, f + 0.14, hd - 0.12, hd + 0.32, m, 3, 0.5);
          for (const x of [-4.6, 0, 4.6]) win(x - 1.4, x + 1.4, f + 0.65, f + 2.25, hd - 0.08, 0xd8dad6);
        }
        shutterGrey.quad([-hw + 0.45, 0.48, hd - 0.06], [-0.4, 0.48, hd - 0.06], [-0.4, 2.85, hd - 0.06], [-hw + 0.45, 2.85, hd - 0.06], m, 2, 1);
        openBay(shopSnacks, 0.4, hw - 0.45, 0.48, 2.85, hd - 0.06);
        addSign('অগ্রণী ব্যাংক পিএলসি', 'দুমকি শাখা · পটুয়াখালী', 7.4, 0.96, '#0d6b38', '#ffffff', '#f4d23c', -2.8, 3.65, hd + 0.36);
        addSign('SWAN', 'Dealer · bKash Payment', 4.0, 0.85, '#f8f8f6', '#d82868', '#d82868', 4.4, 3.65, hd + 0.36);
        break;
      }

      case 'blue-corner-1st': {
        // Prominent 3-story bright blue concrete building with red-trimmed windows near highway arch
        p.box([-hw, hw], [0, 9.6], [-hd, hd], 0x2474c4);
        concrete.box(-hw - 0.16, hw + 0.16, 9.6, 9.95, -hd - 0.16, hd + 0.18, m, 2, 1);
        for (const f of [3.4, 6.4]) {
          for (const x of [-2.4, 2.4]) win(x - 1.2, x + 1.2, f + 0.7, f + 2.25, hd, 0xc83028);
        }
        shutterGrey.quad([-hw + 0.45, 0.25, hd + 0.02], [hw - 0.45, 0.25, hd + 0.02], [hw - 0.45, 2.75, hd + 0.02], [-hw + 0.45, 2.75, hd + 0.02], m, 2, 1);
        addSign('আইএফআইসি ব্যাংক · উপশাখা', 'IFIC Bank', 5.6, 0.84, '#8a1e2e', '#ffffff', '#f2d8a8', 0, 3.25, hd + 0.12);
        break;
      }

      case 'tea-stalls-1st': {
        // Exact match to recording.mp4 00:50: bustling open corrugated-tin tea & snack stall right outside 1st Gate check post!
        concrete.box(-hw, hw, 0, 0.20, -hd, hd + 0.2, m, 3, 1);
        concrete.box(-hw, hw, 0.20, 2.65, -hd, hd - 0.25, m, 2.5, 2);
        // Sloped weathered rusty corrugated GI tin roof overhanging wide front veranda!
        rustyTin.quad([-hw - 0.25, 3.02, -hd - 0.2], [hw + 0.25, 3.02, -hd - 0.2], [hw + 0.25, 2.28, hd + 1.35], [-hw - 0.25, 2.28, hd + 1.35], m, 5, 2.4);
        for (let i = 0; i <= 4; i++) {
          const x = -hw + (i * b.w) / 4;
          p.rod([x, 0, hd + 1.2], [x, 2.30, hd + 1.2], 0.04, 0x5c4632, 6);
        }
        // Left = open tea/snack stall with hanging chips & bananas; Middle = yellow BIZLI shutter; Right = royal blue shutter
        openBay(shopSnacks, -hw + 0.25, -0.4, 0.20, 2.55, hd - 0.22);
        shutterYellow.quad([-0.1, 0.20, hd - 0.22], [3.0, 0.20, hd - 0.22], [3.0, 2.55, hd - 0.22], [-0.1, 2.55, hd - 0.22], m, 1, 1);
        shutterBlue.quad([3.2, 0.20, hd - 0.22], [hw - 0.25, 0.20, hd - 0.22], [hw - 0.25, 2.55, hd - 0.22], [3.2, 2.55, hd - 0.22], m, 1, 1);
        // Bright red Polar Ice Cream chest freezer + red-clothed tea table + yellow & blue wooden benches out front!
        p.bevelBox([-1.4, -0.2], [0.16, 0.94], [hd + 0.15, hd + 0.88], 0xd8221e, 0.03);
        p.box([-1.36, -0.24], [0.94, 1.00], [hd + 0.18, hd + 0.85], 0xf6f6f2);
        p.box([-4.8, -3.0], [0.58, 0.68], [hd + 0.2, hd + 0.9], 0xc8302c); // red floral tea table
        p.box([1.2, 3.2], [0.40, 0.48], [hd + 0.35, hd + 0.85], 0xe8bc22); // yellow bench
        p.box([-4.8, -2.8], [0.38, 0.46], [hd + 1.05, hd + 1.48], 0x1e66b4); // blue bench
        break;
      }

      case 'khushi-krishi-bank': {
        // Exact match to recording.mp4 01:40: 4-step concrete stairs, pale mint-green upper with dusty-pink window frames, Krishi Bank 24/7 ATM, Lamia Confectionery, Khushi Shopping Market!
        for (let s = 0; s < 4; s++) concrete.box(-hw, hw, 0, 0.15 * (4 - s), hd - 0.1, hd + 0.30 + s * 0.30, m, 3, 1);
        mintWall.box(-hw, hw, 0.60, 9.25, -hd, hd - 0.22, m, 2.6, 2.6);
        concrete.box(-hw - 0.18, hw + 0.18, 9.25, 9.60, -hd - 0.18, hd + 0.28, m, 3, 1);
        concrete.box(-hw - 0.12, hw + 0.12, 3.38, 3.64, hd - 0.25, hd + 0.58, m, 3, 0.5);
        // 2nd & 3rd floor windows with exact DUSTY-PINK/MAUVE window frames from Street View!
        for (const f of [3.65, 6.55]) {
          for (const x of [-6.8, -2.3, 2.3, 6.8]) win(x - 1.15, x + 1.15, f + 0.60, f + 2.15, hd - 0.20, 0xc2708a, 0x26323a);
        }
        // Ground floor dividing concrete columns
        for (const x of [-hw + 0.2, -3.2, 2.6, hw - 0.2]) concrete.box(x - 0.22, x + 0.22, 0.60, 3.40, hd - 0.22, hd + 0.24, m, 1, 2);
        // LEFT BAY: Exact Bangladesh Krishi Bank 24/7 ATM white-and-green wavy glass booth!
        openBay(shopAtm, -hw + 0.42, -3.42, 0.60, 3.18, hd - 0.08);
        // Projecting green ATM sign box sticking out from left edge
        p.bevelBox([-3.6, -2.9], [2.45, 3.25], [hd + 0.24, hd + 0.95], 0x147a42, 0.03);
        // CENTER BAY: Open Lamia Confectionery packed with hanging snacks & drinks
        openBay(shopSnacks, -2.98, 2.38, 0.60, 3.18, hd - 0.18);
        // RIGHT BAY: Khushi Shopping Market entrance with pink door frame & wooden sweet/tea counter!
        p.box([2.85, 6.4], [0.60, 3.18], [hd - 0.22, hd - 0.14], 0xc4728c);
        openBay(shopTea, 3.2, hw - 0.42, 0.60, 2.85, hd - 0.16);
        p.bevelBox([4.6, 7.6], [0.60, 1.48], [hd - 0.05, hd + 0.55], 0x6c4c34, 0.03); // wooden front tea/sweet display counter
        // Exact fascia signboards matching recording.mp4 01:40!
        addSign('বাংলাদেশ কৃষি ব্যাংক', 'দুমকি শাখা, পটুয়াখালী', 5.8, 0.78, '#104a8c', '#ffffff', '#68d488', -0.4, 3.65, hd + 0.60);
        addSign('লামিয়া কনফেকশনারী', 'Drinko · Snacks & Drinks', 5.0, 0.66, '#d8283c', '#ffffff', '#ffe0ec', -0.3, 2.95, hd + 0.26);
        addSign('খুশি শপিং মার্কেট', '', 6.0, 0.72, '#dbe4dc', '#4a6258', '#8ca496', 5.8, 2.95, hd + 0.26, true);
        break;
      }

      case 'turquoise-mobile-1st': {
        // Bright cyan/turquoise 2-story commercial building, blue-tinted upper window, dark brown collapsible gate, pink bKash & Sudipa Mobile Zone
        p.box([-hw, hw], [0, 6.45], [-hd, hd], 0x22b4c4);
        concrete.box(-hw - 0.14, hw + 0.14, 6.45, 6.76, -hd - 0.14, hd + 0.25, m, 2, 1);
        win(-2.8, 2.8, 3.9, 5.55, hd, 0x1b3a54);
        shutterBrown.quad([-hw + 0.45, 0.22, hd + 0.02], [hw - 0.45, 0.22, hd + 0.02], [hw - 0.45, 2.8, hd + 0.02], [-hw + 0.45, 2.8, hd + 0.02], m, 2, 1);
        addSign('সুদীপা মোবাইল জোন · বিকাশ', 'Sudipa Mobile Zone · bKash', 7.2, 0.84, '#e2136e', '#ffffff', '#ffe0ec', 0, 3.18, hd + 0.12);
        break;
      }

      // =====================================================================
      // 2. OUTSIDE MAIN GATE (Street View Apr 2025: recording.mp4 00:25)
      // =====================================================================
      case 'surokkha-hospital': {
        // Exact match to recording.mp4 00:25: 3-story bright mint/emerald-green hospital with bold crimson-red window/balcony trim + roof rebar + attached brick/glass café!
        concrete.box(-hw, hw, 0, 0.36, -hd, hd + 0.28, m, 3, 1);
        concrete.box(-hw + 2.4, hw, 0.36, 3.55, -hd, hd, m, 3, 2); // crisp white-grey ground floor clinic
        emeraldWall.box(-hw + 2.4, hw, 3.55, 9.85, -hd, hd, m, 2.8, 2.8); // bright mint/emerald-green upper floors!
        concrete.box(-hw + 2.2, hw + 0.2, 9.85, 10.20, -hd - 0.2, hd + 0.28, m, 3, 1);
        // Crimson-red window & balcony trim bands on 2nd & 3rd floors!
        for (const f of [3.55, 6.65]) {
          p.box([-hw + 2.3, hw + 0.15], [f, f + 0.30], [hd - 0.05, hd + 0.38], 0xc42028);
          for (const x of [-3.2, 1.2, 5.4]) win(x - 1.35, x + 1.35, f + 0.65, f + 2.25, hd, 0xc42028);
        }
        // Exposed under-construction 4th-floor concrete columns + vertical dark steel rebar rods on roof!
        for (const x of [-5.0, -0.8, 3.4, 7.4]) {
          for (const z of [-hd + 0.5, hd - 0.5]) {
            concrete.box(x - 0.18, x + 0.18, 10.2, 11.45, z - 0.18, z + 0.18, m, 1, 1);
            for (const rx of [-0.08, 0.08]) p.rod([x + rx, 11.45, z], [x + rx, 12.15, z], 0.015, 0x3b2c26, 4);
          }
        }
        // Ground-floor open white pharmacy & clinic glazed entrance
        glass.box([-1.8, 4.0], [0.38, 2.9], [hd, hd + 0.08], 0xffffff);
        p.box([-2.0, 4.2], [2.9, 3.2], [hd - 0.05, hd + 0.38], 0xc42028);
        // Attached 1-story red-brick-base & dark glass-front fast-food café extension on west side (-x)
        brick.box(-hw - 0.8, -hw + 2.4, 0.36, 1.18, -hd + 1.2, hd, m, 1.4, 0.8);
        p.box([-hw - 0.8, -hw + 2.4], [1.18, 3.35], [-hd + 1.2, hd], 0x22262a);
        glass.box([-hw - 0.6, -hw + 2.2], [1.22, 2.98], [hd, hd + 0.08], 0xffffff);
        addSign('সুরক্ষা ডায়াগনস্টিক অ্যান্ড জেনারেল হসপিটাল', 'Surokkha Diagnostic & Pharmacy · 24 Hours', 11.4, 1.05, '#fffcf2', '#b81a22', '#c42028', 1.2, 3.60, hd + 0.42);
        addSign('ফাস্ট ফুড ক্যাফে', 'Fast Food & Coffee', 2.9, 0.56, '#181a1e', '#f8d24c', '#e6e6e6', -hw + 0.8, 3.22, hd + 0.12);
        break;
      }

      case 'sundarban-courier': {
        concrete.box(-hw, hw, 0, 0.25, -hd, hd + 0.2, m, 2, 1);
        concrete.box(-hw, hw, 0.25, 3.35, -hd, hd, m, 2.5, 2.5);
        p.box([-hw - 0.15, hw + 0.15], [3.35, 3.60], [-hd - 0.15, hd + 0.32], 0x1a5ea8);
        shutterGrey.quad([-hw + 0.45, 0.25, hd + 0.02], [hw - 0.45, 0.25, hd + 0.02], [hw - 0.45, 2.60, hd + 0.02], [-hw + 0.45, 2.60, hd + 0.02], m, 2, 1);
        addSign('সুন্দরবন কুরিয়ার সার্ভিস (প্রাঃ) লিঃ', 'Sundarban Courier Service · Dumki', b.w - 0.4, 0.82, '#1458a8', '#ffffff', '#ffd84d', 0, 3.00, hd + 0.34);
        break;
      }

      case 'gp-tea-stalls': {
        // Exact match to recording.mp4 00:25: silver corrugated GI tin overhanging roof, blue Grameenphone fascia, open chip-garland stalls, yellow table, blue bench, corrugated tin fence!
        concrete.box(-hw, hw, 0, 0.18, -hd, hd + 0.2, m, 3, 1);
        p.box([-hw, hw], [0.18, 2.75], [-hd, hd - 0.28], 0x1c5cb0);
        // Bright silver corrugated GI tin sloped overhanging roof!
        silverTin.quad([-hw - 0.25, 3.08, -hd - 0.2], [hw + 0.25, 3.08, -hd - 0.2], [hw + 0.25, 2.40, hd + 1.35], [-hw - 0.25, 2.40, hd + 1.35], m, 6, 2.4);
        for (let i = 0; i <= 4; i++) {
          const x = -hw + (i * b.w) / 4;
          p.rod([x, 0, hd + 1.2], [x, 2.42, hd + 1.2], 0.036, 0x62666a, 6);
        }
        // Open dark snack/tea stalls overflowing with hanging colorful chip garlands!
        openBay(shopSnacks, -hw + 0.35, 0.0, 0.18, 2.62, hd - 0.22);
        openBay(shopSnacks, 0.35, hw - 0.35, 0.18, 2.62, hd - 0.22);
        // Signature yellow wooden table & bright blue wooden bench out on the wide dusty forecourt!
        p.bevelBox([-2.2, -0.4], [0.64, 0.72], [hd + 1.1, hd + 1.85], 0xeec224, 0.02);
        for (const [lx, lz] of [[-2.1, hd + 1.2], [-0.5, hd + 1.2], [-2.1, hd + 1.75], [-0.5, hd + 1.75]]) p.box([lx - 0.04, lx + 0.04], [0, 0.64], [lz - 0.04, lz + 0.04], 0xd4a818);
        p.bevelBox([2.4, 4.6], [0.46, 0.54], [hd + 1.2, hd + 1.75], 0x1a68c4, 0.02);
        for (const [lx, lz] of [[2.55, hd + 1.3], [4.45, hd + 1.3], [2.55, hd + 1.65], [4.45, hd + 1.65]]) p.box([lx - 0.04, lx + 0.04], [0, 0.46], [lz - 0.04, lz + 0.04], 0x14529c);
        // Corrugated GI tin fence extending on the far side (recording.mp4 00:25 right!)
        silverTin.box(hw, hw + 4.2, 0, 2.05, hd - 0.15, hd + 0.05, m, 2, 1.5);
        addSign('গ্রামীণফোন · চা ও নাস্তা কর্নার', 'Grameenphone Flexiload · Snacks', 7.6, 0.74, '#0078cf', '#ffffff', '#b8e4ff', -2.4, 2.75, hd + 1.36);
        break;
      }

      case 'lime-house-main': {
        p.box([-hw, hw], [0, 6.4], [-hd, hd], 0x82c454);
        concrete.box(-hw - 0.15, hw + 0.15, 6.4, 6.72, -hd - 0.15, hd + 0.2, m, 2, 1);
        for (const f of [0.4, 3.4]) for (const x of [-3.0, 0, 3.0]) win(x - 0.85, x + 0.85, f + 0.8, f + 2.1, hd, 0xf6f6f0);
        break;
      }

      case 'moazzem-hostel': {
        concrete.box(-hw, hw, 0, 9.6, -hd, hd, m, 3, 3);
        concrete.box(-hw - 0.15, hw + 0.15, 9.6, 9.92, -hd - 0.15, hd + 0.2, m, 3, 1);
        concrete.box(-2.2, 2.2, 9.92, 12.1, -1.8, 1.8, m, 2, 2);
        for (const f of [3.3, 6.4]) {
          brick.box(-hw - 0.08, hw + 0.08, f, f + 0.96, hd - 0.05, hd + 0.48, m, 1.5, 0.8);
          for (const x of [-5.0, -1.7, 1.7, 5.0]) win(x - 1.0, x + 1.0, f + 1.05, f + 2.4, hd, 0xf4f0e4);
        }
        for (const x of [-5.0, 5.0]) win(x - 1.0, x + 1.0, 1.1, 2.4, hd, 0xf4f0e4);
        p.box([-1.3, 1.3], [0.2, 2.55], [hd - 0.06, hd + 0.06], 0x5c3c28);
        break;
      }

      case 'skyblue-house-main': {
        p.box([-hw, hw], [0, 6.4], [-hd, hd], 0x74bed6);
        concrete.box(-hw - 0.15, hw + 0.15, 6.4, 6.72, -hd - 0.15, hd + 0.2, m, 2, 1);
        for (const f of [0.4, 3.4]) for (const x of [-2.8, 0, 2.8]) win(x - 0.85, x + 0.85, f + 0.8, f + 2.1, hd, 0xf6f8fa);
        break;
      }

      // =====================================================================
      // 3. OUTSIDE 2ND GATE / PIRTALA BAZAR (recording_3.mp4 - recording_6.mp4)
      // =====================================================================
      case 'tea-tin-2nd': {
        // Exact match to recording_3.mp4 right: weathered moss-stained 2-story concrete building + wide sloped silver corrugated tin awning + orange singara/tea counter!
        concrete.box(-hw, hw, 0, 6.25, -hd, hd, m, 2.5, 2.5);
        concrete.box(-hw - 0.15, hw + 0.15, 6.25, 6.55, -hd - 0.15, hd + 0.22, m, 3, 1);
        for (const x of [-3.2, 0.2, 3.4]) win(x - 0.85, x + 0.85, 3.85, 5.25, hd, 0x624d38);
        openBay(shopTea, -hw + 0.4, hw - 0.4, 0.18, 2.85, hd + 0.02);
        // Orange front display counter + wide sloped galvanized silver corrugated tin awning on wooden posts!
        p.bevelBox([-hw + 0.9, 0.5], [0.15, 1.05], [hd + 0.25, hd + 1.05], 0xe26a1c, 0.03);
        awning(silverTin, -hw - 0.2, hw + 0.2, 3.08, hd, 2.2, 0.72, 0x6a523c);
        addSign('হোটেল ও চা ঘর · ফার্নিচার', 'সিঙ্গারা · পুরি · মিষ্টি', 6.4, 0.74, '#e6e2d4', '#1a4e8c', '#4a685c', 0, 3.55, hd + 0.10, true);
        break;
      }

      case 'zahir-telecom': {
        // Exact match to recording_3.mp4 left: glowing dark-green "gp জহির টেলিকম" signboard + bright royal-blue snack/grocery shop + sloped silver tin awning!
        concrete.box(-hw, hw, 0, 3.70, -hd, hd - 0.15, m, 2.5, 2.5);
        p.box([0.1, hw], [0.18, 3.70], [hd - 0.2, hd + 0.04], 0x1656c2); // bright royal-blue shopfront!
        openBay(shopSnacks, -hw + 0.35, -0.25, 0.18, 2.68, hd - 0.10);
        openBay(shopSnacks, 0.45, hw - 0.35, 0.18, 2.68, hd + 0.06);
        awning(silverTin, -hw - 0.1, hw + 0.1, 2.95, hd, 1.6, 0.52, 0x484c50);
        addSign('gp জহির টেলিকম', 'বিকাশ · ফ্লেক্সিলোড · মোবাইল', 5.2, 0.86, '#146e38', '#ffffff', '#7ce8a0', -2.6, 3.45, hd + 0.12);
        addSign('পীরতলা স্টোর · বিকাশ', 'মুদি ও কনফেকশনারী', 4.8, 0.76, '#e2136e', '#ffffff', '#ffffff', 2.8, 3.25, hd + 0.12);
        break;
      }

      case 'mehedi-medical': {
        // Exact match to recording_5.mp4 & recording_6.mp4: 2-story moss-stained corner pharmacy, packed open medicine shelves, aged orange/green signboard + HUGE bright orange-red tarp awning!
        concrete.box(-hw, hw, 0, 5.55, -hd, hd, m, 2.4, 2.4);
        silverTin.quad([-hw - 0.2, 5.55, hd + 0.25], [hw + 0.2, 5.55, hd + 0.25], [hw + 0.2, 6.25, 0], [-hw - 0.2, 6.25, 0], m, 4, 2);
        silverTin.quad([hw + 0.2, 5.55, -hd - 0.25], [-hw - 0.2, 5.55, -hd - 0.25], [-hw - 0.2, 6.25, 0], [hw + 0.2, 6.25, 0], m, 4, 2);
        openBay(shopPharma, -hw + 0.4, hw - 0.4, 0.20, 2.75, hd + 0.03); // open pharmacy shelves visible inside!
        win(-1.5, 1.5, 3.65, 4.95, hd, 0x624632);
        // MASSIVE dramatic bright orange-red draped plastic tarp awning stretching over the bazar road!
        awning(tarpOrange, -hw - 0.4, hw + 0.4, 3.45, hd, 2.85, 0.75, 0x6a4e36);
        addSign('মেহেদী মেডিকেল হল', 'সকল প্রকার ঔষধের নির্ভরযোগ্য প্রতিষ্ঠান', 7.4, 0.88, '#ece5d4', '#166b38', '#d8621c', 0, 3.25, hd + 0.10, true);
        break;
      }

      case 'pirtala-mosque': {
        // Exact match to recording_4.mp4: white arched mosque behind low light-blue concrete wall + dark-green iron fence pickets + beige tarp awning!
        concrete.box(-hw, hw, 0, 0.40, -hd, hd - 1.4, m, 3, 1);
        p.box([-hw + 0.4, hw - 0.4], [0.40, 6.20], [-hd, hd - 1.5], 0xf4f4ee);
        concrete.box(-hw + 0.2, hw - 0.2, 6.20, 6.75, -hd - 0.15, hd - 1.3, m, 3, 1);
        for (const x of [-4.0, 0, 4.0]) win(x - 0.95, x + 0.95, 1.2, 3.1, hd - 1.48, 0x1e7a48);
        p.ball(0, 6.75, -0.8, 1.6, 0x1f804a, 1);
        // Low light-blue concrete wall + dark-green iron fence pickets at street edge
        p.box([-hw, hw], [0, 0.95], [hd - 0.20, hd], 0x8cc2dc);
        for (let x = -hw + 0.15; x <= hw - 0.15; x += 0.22) p.box([x - 0.02, x + 0.02], [0.95, 1.85], [hd - 0.12, hd - 0.08], 0x185c34);
        p.box([-hw, hw], [1.75, 1.82], [hd - 0.13, hd - 0.07], 0x185c34);
        awning(tarpWhite, -hw + 0.4, hw - 0.4, 2.65, hd, 1.8, 0.5, 0x624e38);
        addSign('পীরতলা বাজার জামে মসজিদ', '', 6.8, 0.78, '#166b3c', '#ffffff', '#f5e084', 0, 5.2, hd - 1.42);
        break;
      }

      case 'union-parishad': {
        concrete.box(-hw, hw, 0, 0.35, -hd, hd - 1.2, m, 3, 1);
        p.box([-hw + 0.3, hw - 0.3], [0.35, 4.1], [-hd, hd - 1.2], 0xb2d2e4);
        brick.box(-hw + 0.1, hw - 0.1, 3.55, 4.25, -hd - 0.1, hd - 1.0, m, 1.5, 0.8);
        for (const x of [-3.6, 3.6]) win(x - 1.1, x + 1.1, 1.25, 2.75, hd - 1.18, 0xf2f0e6);
        p.box([-1.2, 1.2], [0.35, 2.8], [hd - 1.22, hd - 1.12], 0x5c3e2c);
        // Green iron double entrance gate (recording_4.mp4!)
        for (const s of [-1, 1]) {
          brick.box(s * 2.1 - 0.22, s * 2.1 + 0.22, 0, 2.15, hd - 0.22, hd + 0.22, m, 1, 1);
          const gx0 = s < 0 ? -1.88 : 0.08, gx1 = s < 0 ? -0.08 : 1.88;
          for (let x = gx0; x <= gx1; x += 0.18) p.box([x - 0.02, x + 0.02], [0.15, 1.92], [hd - 0.03, hd + 0.03], 0x1a7440);
          p.box([gx0, gx1], [1.84, 1.92], [hd - 0.04, hd + 0.04], 0x1a7440);
          p.box([gx0, gx1], [0.22, 0.30], [hd - 0.04, hd + 0.04], 0x1a7440);
        }
        addSign('শ্রীরামপুর ইউনিয়ন পরিষদ', 'দুমকি, পটুয়াখালী', 7.4, 0.82, '#a83c28', '#ffffff', '#f5dfa0', 0, 3.9, hd - 0.96);
        break;
      }

      case 'produce-market-2nd': {
        // Exact match to recording_5.mp4 right: vivid bright red, emerald-green & white draped plastic tarp awnings over open-air vegetable/watermelon stalls!
        concrete.box(-hw, hw, 0, 0.16, -hd, hd, m, 3, 1);
        const batches = [tarpRed, tarpGreen, tarpWhite];
        const sw = b.w / 3;
        for (let i = 0; i < 3; i++) {
          const x0 = -hw + i * sw + 0.15, x1 = x0 + sw - 0.3;
          batches[i].quad([x0, 3.05, -hd], [x1, 3.05, -hd], [x1, 2.28, hd + 1.15], [x0, 2.28, hd + 1.15], m, 2, 2);
          for (const x of [x0 + 0.12, x1 - 0.12]) {
            p.rod([x, 0, -hd + 0.1], [x, 3.05, -hd + 0.1], 0.04, 0x6c5238, 5);
            p.rod([x, 0, hd + 1.0], [x, 2.30, hd + 1.0], 0.04, 0x6c5238, 5);
          }
          p.box([x0 + 0.3, x1 - 0.3], [0.16, 0.72], [-0.8, hd - 0.2], 0x7c5a3a);
          for (let k = 0; k < 4; k++) {
            const gx = x0 + 0.65 + k * ((sw - 1.5) / 3.1);
            p.ball(gx, 0.92, 0.5, 0.26, [0x2a7a28, 0xd88824, 0xc83828, 0x5c8a2c][(i + k) % 4], 0);
          }
        }
        break;
      }

      case 'bashar-enterprise': {
        // Exact match to recording_6.mp4 left: 2-story under-construction exposed red-brick parapet + raw concrete frame upstairs, white ground floor, orange & white tarp awnings!
        concrete.box(-hw, hw, 0, 3.3, -hd, hd, m, 3, 2);
        brick.box(-hw, hw, 3.3, 4.45, -hd, hd, m, 1.5, 0.8);
        for (const x of [-hw + 0.2, -1.8, 1.8, hw - 0.2]) {
          for (const z of [-hd + 0.2, hd - 0.2]) concrete.box(x - 0.18, x + 0.18, 3.3, 6.55, z - 0.18, z + 0.18, m, 1, 2);
        }
        concrete.box(-hw - 0.1, hw + 0.1, 6.45, 6.72, -hd - 0.1, hd + 0.1, m, 3, 1);
        shutterBrown.quad([-hw + 0.4, 0.2, hd + 0.02], [-0.3, 0.2, hd + 0.02], [-0.3, 2.7, hd + 0.02], [-hw + 0.4, 2.7, hd + 0.02], m, 1.5, 1);
        openBay(shopSnacks, 0.3, hw - 0.4, 0.2, 2.7, hd + 0.02);
        awning(tarpOrange, -hw, 0, 3.05, hd, 1.9, 0.55, 0x5e4a38);
        awning(tarpWhite, 0, hw, 3.05, hd, 1.9, 0.55, 0x5e4a38);
        addSign('মেসার্স বাশার এন্টারপ্রাইজ', 'ইলেকট্রনিক্স · গ্যাস · মুদি ও রাইস স্টোর', 8.4, 0.96, '#ffffff', '#144c9c', '#e8741c', 0, 4.55, hd + 0.18);
        break;
      }

      case 'janata-pharmacy': {
        concrete.box(-hw, hw, 0, 3.6, -hd, hd, m, 2.5, 2.5);
        p.box([-hw - 0.12, hw + 0.12], [3.6, 3.85], [-hd - 0.12, hd + 0.2], 0x167844);
        openBay(shopPharma, -hw + 0.4, hw - 0.4, 0.2, 2.65, hd + 0.02);
        awning(tarpGreen, -hw, hw, 2.95, hd, 1.4, 0.45, 0x484e52);
        addSign('জনতা ফার্মেসি', 'সকল প্রকার ঔষধ পাওয়া যায়', 6.4, 0.78, '#126e3c', '#ffffff', '#ffe680', 0, 3.20, hd + 0.12);
        break;
      }

      case 'hawlader-photostat': {
        concrete.box(-hw, hw, 0, 3.45, -hd, hd, m, 2.5, 2.5);
        silverTin.quad([-hw - 0.2, 3.62, -hd - 0.2], [hw + 0.2, 3.62, -hd - 0.2], [hw + 0.2, 3.25, hd + 1.0], [-hw - 0.2, 3.25, hd + 1.0], m, 3, 2);
        shutterBlue.quad([-hw + 0.4, 0.2, hd + 0.02], [hw - 0.4, 0.2, hd + 0.02], [hw - 0.4, 2.55, hd + 0.02], [-hw + 0.4, 2.55, hd + 0.02], m, 2, 1);
        addSign('হাওলাদার ফটোস্ট্যাট অ্যান্ড স্টেশনারি', 'কম্পিউটার কম্পোজ · প্রিন্ট · ফটোকপি', 6.4, 0.78, '#1c4488', '#ffffff', '#ffd042', 0, 3.00, hd + 0.12);
        break;
      }
    }
  }

  // Red-and-white arched Dumki Welcome Gate spanning Varsity Rd at the highway junction west of 1st Gate!
  {
    const { at, a } = FIRST_GATE_ARCH;
    p.at(at[0], at[1], a);
    m.makeRotationY(a).setPosition(at[0], 0, at[1]);
    for (const s of [-1, 1]) {
      p.bevelBox([s * 4.5 - 0.35, s * 4.5 + 0.35], [0, 5.2], [-0.35, 0.35], 0xc82424, 0.04);
      p.bevelBox([s * 4.5 - 0.42, s * 4.5 + 0.42], [0, 0.7], [-0.42, 0.42], 0xf2f2ec, 0.04);
    }
    p.bevelBox([-4.95, 4.95], [4.9, 5.95], [-0.38, 0.38], 0xc82424, 0.05);
    p.bevelBox([-4.85, 4.85], [5.95, 6.25], [-0.42, 0.42], 0xf4f4ee, 0.04);
    addSign('পবিপ্রবি ১ম গেট · দুমকি', 'স্বাগতম', 7.4, 0.82, '#c82424', '#ffffff', '#f8e088', 0, 5.42, 0.40);
    const backM = new THREE.Matrix4().makeRotationY(a + Math.PI).setPosition(at[0], 0, at[1]);
    group.add(makeSign('পবিপ্রবি ১ম গেট · দুমকি', 'স্বাগতম', 7.4, 0.82, '#c82424', '#ffffff', '#f8e088', [0, 5.42, 0.40], backM));
  }

  // Merge all textured PBR batches into minimal draw calls!
  const add = (batch: TexBatch, mat: THREE.Material, cast = true) => {
    const mesh = batch.mesh(mat, cast);
    if (mesh) group.add(mesh);
  };
  add(brick, kit.terracotta);
  add(concrete, makeWeatheredWallMat('#c4c0b4', 1.0, false, 701));
  add(oliveTile, makeWeatheredWallMat('#c8c19e', 0.9, true, 709));
  add(mintWall, makeWeatheredWallMat('#c2dac0', 0.75, false, 719));
  add(emeraldWall, makeWeatheredWallMat('#3bc482', 0.45, false, 727));
  add(rustyTin, makeCorrugatedTinMat(true));
  add(silverTin, makeCorrugatedTinMat(false));
  add(tarpOrange, makeTarpMat('#e64a22'), false);
  add(tarpGreen, makeTarpMat('#1c8c44'), false);
  add(tarpRed, makeTarpMat('#d42824'), false);
  add(tarpWhite, makeTarpMat('#ecebe2'), false);
  add(shopSnacks, makeShopInteriorMat('snacks'), false);
  add(shopPharma, makeShopInteriorMat('pharmacy'), false);
  add(shopTea, makeShopInteriorMat('tea'), false);
  add(shopAtm, makeShopInteriorMat('atm'), false);
  add(shutterYellow, makeShutterMat('#e8bc1e', { text: 'BIZLI', sub: 'CABLES', fg: '#b81a14' }), false);
  add(shutterBlue, makeShutterMat('#1c58a4'), false);
  add(shutterBrown, makeShutterMat('#543628'), false);
  add(shutterGrey, makeShutterMat('#747e86'), false);

  const bodyMesh = p.mesh();
  bodyMesh.castShadow = bodyMesh.receiveShadow = true;
  const glassMesh = new THREE.Mesh(glass.mesh().geometry, kit.glass);
  group.add(bodyMesh, glassMesh);
  return group;
}
