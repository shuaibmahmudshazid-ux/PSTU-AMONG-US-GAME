import * as THREE from 'three';
import { COLORS, LOOKS } from '../../shared/game.ts';
import { onLang, say } from './lang.ts';
import type { Net } from './net.ts';
import { PlayerModel } from './player.ts';

const KEY = 'pstu-look', W = 104, H = 124;

/** The characters to choose from, drawn by the game itself in the player's colour. */
export class Wardrobe {
  look: number;
  private box = document.getElementById('looks')!;
  private buttons: HTMLButtonElement[] = [];
  private painted = -1;
  private shown = '';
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
    names(); onLang(names);
  }

  private choose(i: number) {
    this.look = i; localStorage.setItem(KEY, String(i));
    if (this.net.room) this.net.send('look', i);
    this.change();
  }

  /** Just before the game draws its own picture: borrows the canvas when the portraits need new paint. */
  update(renderer: THREE.WebGLRenderer) {
    const inRoom = !!this.net.room, home = document.getElementById(inRoom ? 'room' : 'home')!;
    if (home.hidden) return;
    const slot = home.querySelector('.looks-here')!;
    if (this.box.parentElement !== slot) slot.append(this.box);
    const mine = this.net.players.get(this.net.id), color = mine?.color ?? 0, look = mine?.look ?? this.look, now = `${look}`;
    if (now !== this.shown) { this.shown = now; this.buttons.forEach((b, i) => { b.classList.toggle('picked', i === look); b.setAttribute('aria-pressed', String(i === look)); }); }
    if (color === this.painted) return;
    this.painted = color;
    const size = renderer.getSize(new THREE.Vector2()), k = renderer.getPixelRatio();
    renderer.setScissorTest(true); renderer.setViewport(0, 0, W / k, H / k); renderer.setScissor(0, 0, W / k, H / k);
    this.buttons.forEach((b, i) => {
      const m = new PlayerModel(COLORS[color], i);
      m.root.rotation.y = 0.35; this.scene.add(m.root);
      renderer.render(this.scene, this.camera);
      (b.firstElementChild as HTMLCanvasElement).getContext('2d')!.drawImage(renderer.domElement, 0, renderer.domElement.height - H, W, H, 0, 0, W, H);
      this.scene.remove(m.root); m.dispose();
    });
    renderer.setScissorTest(false); renderer.setViewport(0, 0, size.x, size.y);
  }
}
