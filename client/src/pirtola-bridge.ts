import * as THREE from 'three';
import { bridgeBasis, CEMENT_BRIDGES, cementDeckAt } from '../../shared/pirtola-bridge.ts';
import { Painter } from './paint.ts';
import { canvasTexture } from './textures.ts';

/** Raw weathered grey concrete slab texture with transverse joints and fine aggregate. */
function cementDeckTexture(): THREE.CanvasTexture {
  const t = canvasTexture(512, 512, (g) => {
    let s = 41;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, 512, 512);
    // Dusty mottled concrete blotches
    for (let i = 0; i < 45; i++) {
      const x = rnd() * 512, y = rnd() * 512, r = 24 + rnd() * 55;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, i % 2 ? '#8f8b8244' : '#dedbd240'); grad.addColorStop(1, '#8f8b8200');
      g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Fine cement grit
    for (let i = 0; i < 3800; i++) {
      g.fillStyle = rnd() < 0.55 ? '#6e6a6250' : '#f2efe655';
      g.fillRect(rnd() * 512, rnd() * 512, 2, 2);
    }
    // Transverse concrete expansion joints
    g.strokeStyle = '#6b675f88'; g.lineWidth = 3;
    for (const y of [128, 384]) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
    // Subtle dark tire wear along wheel tracks
    for (const x of [150, 362]) { g.fillStyle = '#6c686018'; g.fillRect(x - 36, 0, 72, 512); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Small raw weathered cast-concrete bridges over the Pirtola Bazar canal. */
export function createCementBridges(): THREE.Group {
  const group = new THREE.Group();
  const p = new Painter();
  const deckPos: number[] = [], deckUv: number[] = [], deckIdx: number[] = [];

  for (const b of CEMENT_BRIDGES) {
    const { dir: [dx, dz] } = bridgeBasis(b);
    const angle = Math.atan2(dx, dz);
    p.at(b.from[0], b.from[1], angle); // local x = -v (left), local z = +u (along bridge)
    const toW = (u: number, y: number, v: number): [number, number, number] => [
      b.from[0] + dx * u - dz * v, y, b.from[1] + dz * u + dx * v,
    ];

    // 1. Gently humped cast-concrete road deck with UV-mapped concrete texture
    const steps = 18;
    const baseIdx = deckPos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const u = (b.span * i) / steps, y = cementDeckAt(b, u) + 0.015;
      deckPos.push(...toW(u, y, -b.half), ...toW(u, y, b.half));
      deckUv.push(0, u / 4.2, 1, u / 4.2);
    }
    for (let i = 0; i < steps; i++) {
      const a = baseIdx + i * 2;
      deckIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }

    // 2. Smooth sloped concrete slab underside & fascia beams (kept below deckMesh so no steps poke through)
    for (let i = 0; i < steps; i++) {
      const u0 = (b.span * i) / steps, u1 = (b.span * (i + 1)) / steps;
      const y0 = cementDeckAt(b, u0), y1 = cementDeckAt(b, u1), lo = Math.min(y0, y1);
      // Sloped side fascia walls
      for (const s of [-1, 1]) {
        const x = s * (b.half + 0.03);
        if (s < 0) p.quad([x, y0 - 0.34, u0], [x, y1 - 0.34, u1], [x, y1 + 0.01, u1], [x, y0 + 0.01, u0], 0x7b7870);
        else p.quad([x, y1 - 0.34, u1], [x, y0 - 0.34, u0], [x, y0 + 0.01, u0], [x, y1 + 0.01, u1], 0x7b7870);
      }
      // Underside concrete soffit
      p.box([-b.half - 0.02, b.half + 0.02], [lo - 0.34, lo - 0.03], [u0, u1], 0x8d8a82);
    }

    // 3. Smooth sloped low solid cast-concrete parapet walls (flat-topped raw weathered grey cement, dark moss/grime near base)
    const [pu0, pu1] = b.parapet, pSteps = 16;
    const prism = (x0: number, x1: number, u0: number, u1: number, y0a: number, y1a: number, y0b: number, y1b: number, hex: number) => {
      // outer (-x), inner (+x), top, end caps
      p.quad([x0, y0a, u0], [x0, y1a, u1], [x0, y1b, u1], [x0, y0b, u0], hex);
      p.quad([x1, y1a, u1], [x1, y0a, u0], [x1, y0b, u0], [x1, y1b, u1], hex);
      p.quad([x0, y0b, u0], [x0, y1b, u1], [x1, y1b, u1], [x1, y0b, u0], hex);
    };
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -b.half - 0.02 : b.half - b.parapetW, x1 = s < 0 ? -b.half + b.parapetW : b.half + 0.02;
      for (let i = 0; i < pSteps; i++) {
        const u0 = pu0 + ((pu1 - pu0) * i) / pSteps, u1 = pu0 + ((pu1 - pu0) * (i + 1)) / pSteps;
        const y0 = cementDeckAt(b, u0), y1 = cementDeckAt(b, u1);
        // Dark weathered base curb + main concrete wall + coping cap
        prism(x0, x1, u0, u1, y0, y1, y0 + 0.16, y1 + 0.16, 0x757369);
        prism(x0, x1, u0, u1, y0 + 0.16, y1 + 0.16, y0 + b.parapetH - 0.05, y1 + b.parapetH - 0.05, 0xa6a39a);
        prism(x0 - 0.015, x1 + 0.015, u0, u1, y0 + b.parapetH - 0.05, y1 + b.parapetH - 0.05, y0 + b.parapetH, y1 + b.parapetH, 0xb5b2a8);
      }
      // Subtle flared concrete end-blocks at west & east approaches (matching Street View)
      for (const endU of [pu0, pu1]) {
        const ye = cementDeckAt(b, endU);
        const dirEnd = endU === pu0 ? -1 : 1;
        const fx0 = s < 0 ? x0 - 0.16 : x0, fx1 = s < 0 ? x1 : x1 + 0.16;
        p.box([fx0, fx1], [ye - 0.18, ye + b.parapetH - 0.06], [Math.min(endU, endU + dirEnd * 0.55), Math.max(endU, endU + dirEnd * 0.55)], 0x99968d);
      }
    }

    // 4. Concrete abutments & submerged bridge piers seated deeply into the sunken canal bed (y = -2.5)
    for (const u of [b.ramp * 0.65, b.span - b.ramp * 0.65]) {
      const y = cementDeckAt(b, u) - 0.2;
      p.box([-b.half - 0.18, b.half + 0.18], [-2.5, y], [u - 0.55, u + 0.55], 0x76746c);
    }
    // Central concrete piers standing in the canal
    const mid = b.span * 0.45;
    const ym = cementDeckAt(b, mid) - 0.28;
    p.box([-b.half + 0.2, b.half - 0.2], [ym - 0.35, ym], [mid - 0.3, mid + 0.3], 0x7c7970);
    for (const x of [-b.half + 0.55, 0, b.half - 0.55]) {
      p.drum(x, mid, 0.24, 0.26, [-2.5, ym - 0.3], 0x6f6d65, 10);
    }
  }

  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUv, 2));
  deckGeo.setIndex(deckIdx);
  deckGeo.computeVertexNormals();
  const deckMesh = new THREE.Mesh(deckGeo, new THREE.MeshLambertMaterial({ map: cementDeckTexture() }));
  deckMesh.receiveShadow = true;

  const bodyMesh = p.mesh();
  bodyMesh.castShadow = bodyMesh.receiveShadow = true;
  group.add(bodyMesh, deckMesh);
  return group;
}
