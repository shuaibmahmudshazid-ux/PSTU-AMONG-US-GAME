import { tr } from './lang.ts';

const STICK_RADIUS = 50;

/** Keyboard + mouse on PC; left-thumb joystick + right-thumb swipe on phones. */
export class Input {
  enabled = true;
  yaw = 0;
  pitch = 0.28;
  distance = 6.5;
  topView = false;
  canTop = true;
  topZoom = 1; // 1 = whole campus
  onMap = () => {};
  private keys = new Set<string>();
  private stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 };
  private look = { id: -1, x: 0, y: 0 };
  private runLocked = false;
  private jumpAt = -Infinity;

  constructor(canvas: HTMLElement, stickEl: HTMLElement, private runButton: HTMLElement, jumpButton: HTMLElement, private topButton: HTMLElement) {
    topButton.addEventListener('click', () => this.toggleTop());
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return; // typing a name
      if (e.code === 'KeyM' && !e.repeat) this.onMap();
      if (e.code === 'KeyT' && !e.repeat) this.toggleTop();
      if (e.code === 'Space' && !e.repeat) this.jumpAt = performance.now();
      if (e.code.startsWith('Arrow') || (e.code === 'Space' && !(e.target instanceof HTMLButtonElement))) e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    // A clicked button must not keep the focus: Space would press it again instead of jumping.
    addEventListener('click', (e) => { if (e.detail && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur(); });
    jumpButton.addEventListener('pointerdown', () => { this.jumpAt = performance.now(); });
    addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.topView) { this.topZoom = Math.max(0.12, Math.min(1, this.topZoom * Math.exp(e.deltaY * 0.001))); return; }
      this.distance = Math.max(2.5, Math.min(40, this.distance * Math.exp(e.deltaY * 0.001)));
    }, { passive: false });

    const knob = stickEl.firstElementChild as HTMLElement;
    canvas.addEventListener('pointerdown', (e) => {
      // On phones, only the bottom-left third spawns the movement stick; the upper two-thirds always rotate the camera.
      if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 && e.clientY >= innerHeight * (2 / 3) && this.stick.id < 0) {
        this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
        stickEl.style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`;
        knob.style.transform = '';
      } else if (this.look.id < 0) {
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      } else return;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stick.id) {
        const x = e.clientX - this.stick.x, y = e.clientY - this.stick.y;
        const k = Math.min(1, STICK_RADIUS / (Math.hypot(x, y) || 1));
        this.stick.dx = (x * k) / STICK_RADIUS; this.stick.dy = (y * k) / STICK_RADIUS;
        knob.style.transform = `translate(${x * k}px, ${y * k}px)`;
      } else if (e.pointerId === this.look.id) {
        this.yaw -= (e.clientX - this.look.x) * 0.0055;
        this.pitch = Math.max(-0.1, Math.min(1.4, this.pitch + (e.clientY - this.look.y) * 0.004));
        this.look.x = e.clientX; this.look.y = e.clientY;
      }
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.stick.id) {
        this.stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 };
        stickEl.style.display = 'none';
      }
      if (e.pointerId === this.look.id) this.look.id = -1;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    runButton.addEventListener('click', () => this.autoRun(!this.runLocked));
  }

  /** One press on "run" and the player runs by itself, where the camera looks; the stick still steers. */
  autoRun(on: boolean) { this.runLocked = on; this.runButton.classList.toggle('on', on); this.runButton.setAttribute('aria-pressed', String(on)); }

  toggleTop() {
    if (!this.topView && !this.canTop) return;
    this.autoRun(false);
    this.topView = !this.topView;
    this.topButton.classList.toggle('on', this.topView);
    document.body.classList.toggle('top-view', this.topView);
    // Both texts go into the page's own language data, so changing the language later keeps the right one.
    const [bn, en] = this.topView ? ['নিচে নামো', 'Go down'] : ['ওপর থেকে', 'From above'];
    Object.assign(this.topButton.dataset, { bn, en });
    this.topButton.textContent = tr(bn, en);
  }

  /** World-space direction (length 0..1), relative to the camera. */
  direction(): [number, number] {
    if (!this.enabled) { if (this.runLocked) this.autoRun(false); return [0, 0]; } // a meeting, a task or the map ends the run
    const down = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    let right = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + this.stick.dx;
    let fwd = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown') - this.stick.dy;
    let len = Math.hypot(right, fwd);
    if (len < 0.12) {
      if (!this.runLocked) return [0, 0];
      right = 0; fwd = len = 1;
    }
    if (len > 1) { right /= len; fwd /= len; }
    const yaw = this.topView ? 0 : this.yaw; // north is up in the top view
    const s = Math.sin(yaw), c = Math.cos(yaw);
    return [right * c - fwd * s, -right * s - fwd * c];
  }

  /** Pressed just now; still counts a moment later, for a press shortly before landing. */
  get jumping() { return this.enabled && performance.now() - this.jumpAt < 150; }
  jumped() { this.jumpAt = -Infinity; }

  get running() { return this.runLocked || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }
}
