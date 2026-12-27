import * as THREE from 'three';
import pstuLogoUrl from './assets/pstu-logo.png';

export function canvasTexture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Fine grain and faint stains over a painted facade tile, so large walls do not look flat. */
export function weather(g: CanvasRenderingContext2D) {
  const { width: w, height: h } = g.canvas;
  let s = 91;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() < 0.5 ? '#00000014' : '#ffffff16'; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  for (let i = 0; i < 14; i++) {
    const x = 20 + rnd() * (w - 60), y = rnd() * h * 0.6, len = 60 + rnd() * 160, f = g.createLinearGradient(0, y, 0, y + len);
    f.addColorStop(0, '#3a332a1c'); f.addColorStop(1, '#3a332a00'); g.fillStyle = f; g.fillRect(x, y, 6 + rnd() * 16, len);
  }
}

/** One tile is 1 m wide and 0.6 m high. */
let brick: THREE.CanvasTexture | undefined;
export const brickTexture = () => {
  if (brick) return brick;
  const t = canvasTexture(256, 160, (g) => {
    g.fillStyle = '#d3a08a'; g.fillRect(0, 0, 256, 160);
    const tones = ['#a9472f', '#a2412b', '#b04d34', '#9c3f2a'];
    for (let row = 0; row < 8; row++) {
      for (let i = -1; i < 4; i++) {
        g.fillStyle = tones[(row * 3 + ((i + 4) % 4) * 5) % 4];
        g.fillRect(i * 64 + (row % 2 ? 32 : 0) + 1, row * 20 + 1, 62, 18);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (brick = t);
};

let pstuLogo: THREE.Texture | undefined;
export const pstuLogoTexture = () => {
  if (pstuLogo) return pstuLogo;
  const t = new THREE.TextureLoader().load(pstuLogoUrl);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return (pstuLogo = t);
};
