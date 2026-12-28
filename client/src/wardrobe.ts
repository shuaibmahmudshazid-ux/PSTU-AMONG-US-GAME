import * as THREE from 'three';
import { COLORS, LOOKS } from '../../shared/game.ts';
import { onLang, say } from './lang.ts';
import type { Net } from './net.ts';
import { PlayerModel } from './player.ts';

const KEY = 'pstu-look', W = 104, H = 124;
const SHIFTS = [[-0.125, -0.375], [0.375, -0.125], [-0.375, 0.125], [0.125, 0.375]];

/** The characters to choose from, drawn by the game itself in the player's colour. */
export class Wardrobe {
  look: number;
  private buttons: HTMLButtonElement[] = [];
  private painted = -1;
  private shown = -1;
  private photo = -1;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-0.66, 0.66, 0.787, -0.787, 0.1, 20);

  constructor(private net: Net, private change: () => void) {
    const saved = Number(localStorage.getItem(KEY) ?? NaN);
    this.look = LOOKS[saved] ? saved : Math.floor(Math.random() * LOOKS.length);
    localStorage.setItem(KEY, String(this.look));
    for (const girl of [false, true]) {
      const row = document.getElementById(girl ? 'looks-girls' : 'looks-boys')!;
      LOOKS.forEach((l, i) => {
        if (l.girl !== girl) return;
        const b = document.createElement('button'), c = document.createElement('canvas');
        c.width = W; c.height = H; b.type = 'button'; b.append(c); row.append(b); this.buttons[i] = b;
        b.addEventListener('click', () => this.choose(i));
      });
    }
    const sun = new THREE.DirectionalLight(0xffebc8, 2.9); sun.position.set(-1, 2, 2.4);
    this.scene.add(new THREE.HemisphereLight(0xdcecff, 0x9a9468, 1.9), sun);
    this.scene.background = new THREE.Color(0x2c4651);
    this.camera.position.set(0, 2.1, 6); this.camera.lookAt(0, 1.25, 0);
    const names = () => LOOKS.forEach((l, i) => { this.buttons[i].title = say(l.name); this.buttons[i].setAttribute('aria-label', say(l.name)); });
    names(); onLang(() => { names(); this.name(); }); this.name();
    const turn = (by: number) => this.choose((this.look + by + LOOKS.length) % LOOKS.length);
    document.getElementById('look-prev')!.addEventListener('click', () => turn(-1));
    document.getElementById('look-next')!.addEventListener('click', () => turn(1));
  }

  private name() { document.getElementById('look-name')!.textContent = say(LOOKS[this.look].name); }

  private choose(i: number) {
    this.look = i; localStorage.setItem(KEY, String(i)); this.name();
    if (this.net.room) this.net.send('look', i);
    this.change();
  }

  /** Just before the game draws its own picture: borrows the canvas when the portraits need new paint. */
  update(renderer: THREE.WebGLRenderer) {
    if (!document.getElementById('home')!.hidden) { // the photo on the ID card
      if (this.photo === this.look) return;
      this.photo = this.look;
      this.paint(renderer, [[document.getElementById('photo') as HTMLCanvasElement, this.look]], COLORS[0], 0x9fd8f5);
      return;
    }
    if (document.getElementById('room')!.hidden) return;
    const mine = this.net.players.get(this.net.id), color = mine?.color ?? 0, look = mine?.look ?? this.look;
    if (look !== this.shown) { this.shown = look; this.buttons.forEach((b, i) => { b.classList.toggle('picked', i === look); b.setAttribute('aria-pressed', String(i === look)); }); }
    if (color === this.painted) return;
    this.painted = color;
    this.paint(renderer, this.buttons.map((b, i) => [b.firstElementChild as HTMLCanvasElement, i]), COLORS[color], 0x2c4651);
  }

  private paint(renderer: THREE.WebGLRenderer, list: [HTMLCanvasElement, number][], color: number, back: number) {
    const size = renderer.getSize(new THREE.Vector2()), k = renderer.getPixelRatio();
    (this.scene.background as THREE.Color).set(back);
    renderer.setScissorTest(true);
    for (const [to, look] of list) {
      const w = to.width, h = Math.min(to.height, renderer.domElement.height), g = to.getContext('2d')!;
      renderer.setViewport(0, 0, w / k, h / k); renderer.setScissor(0, 0, w / k, h / k);
      const m = new PlayerModel(color, look); m.shaded(false); m.root.scale.setScalar(1);
      m.root.rotation.y = 0.35; this.scene.add(m.root);
      // The canvas has no antialias: the mean of four pictures, each moved by a part of a pixel, has smooth edges
      SHIFTS.forEach(([x, y], i) => {
        this.camera.setViewOffset(w, h, x, y, w, h);
        renderer.render(this.scene, this.camera);
        g.globalAlpha = 1 / (i + 1);
        g.drawImage(renderer.domElement, 0, renderer.domElement.height - h, w, h, 0, 0, w, to.height);
      });
      g.globalAlpha = 1;
      this.scene.remove(m.root); m.dispose();
    }
    renderer.setScissorTest(false); renderer.setViewport(0, 0, size.x, size.y);
  }
}
