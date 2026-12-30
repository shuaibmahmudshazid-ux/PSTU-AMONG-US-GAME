const STICK_RADIUS = 50, SENSE = 'pstu-camera';

/** PC: WASD + Shift/T to move, click screen for Pointer Lock mouse camera, scroll wheel to zoom, Esc to unlock. Phone: stick on the left (pushed far up = sprint), swipe on the right, two fingers zoom. */
export class Input {
  enabled = true;
  yaw = 0;
  pitch = 0.28;
  distance = 5;
  sense = Number(localStorage.getItem(SENSE)) || 1; // how fast the camera turns
  onMap = () => {};
  onUnlock = () => {}; // called when user exits pointer lock (Esc) during active play
  private keys = new Set<string>();
  private stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 };
  private look = { id: -1, x: 0, y: 0 };
  private pinch = { id: -1, x: 0, y: 0 }; // a second finger beside the one that looks
  private stickRun = false;
  private lit = false;
  private runLocked = false;
  private jumpAt = -Infinity;
  private free = false; // pointer-lock mouse camera active only during walking gameplay/explore
  private owed = { x: 0, y: 0 }; // buffered mouse deltas smoothed frame-by-frame
  private raw = true; // request unadjustedMovement when supported

  // Played with fingers or a pen? Some tablets with a pen report a mouse.
  private fingers = matchMedia('(pointer: coarse)').matches;
  private hovers = 0; // moves of a mouse without a button: a finger cannot do that

  constructor(
    private canvas: HTMLElement,
    private stickEl: HTMLElement,
    private runButton: HTMLElement,
    jumpButton: HTMLElement,
    private lockHint?: HTMLElement | null,
  ) {
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return; // typing a name
      if (e.code === 'KeyM' && !e.repeat) this.onMap();
      if (e.code === 'KeyT' && !e.repeat && this.enabled) this.autoRun(!this.runLocked);
      if (e.code === 'Space' && !e.repeat) this.jumpAt = performance.now();
      if (e.code.startsWith('Arrow') || (e.code === 'Space' && !(e.target instanceof HTMLButtonElement))) e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    // A clicked button must not keep the focus: Space would press it again instead of jumping.
    addEventListener('click', (e) => { if (e.detail && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur(); });
    jumpButton.addEventListener('pointerdown', () => { this.jumpAt = performance.now(); });
    addEventListener('blur', () => { this.keys.clear(); this.letGo(); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom(Math.exp(e.deltaY * 0.001));
    }, { passive: false });

    // Before everything else: what is the player using right now?
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      if (++this.hovers > 4 && this.fingers) this.touching(false);
    }, true);
    addEventListener('pointerdown', (e) => {
      // Some tablets call a finger a mouse. A real one has moved about before it is pressed.
      if (e.pointerType !== 'mouse' || (this.hovers < 5 && matchMedia('(any-pointer: coarse)').matches)) this.touching(true);
      if (e.pointerType !== 'mouse') this.hovers = 0;
      if (e.isPrimary && e.pointerType === 'touch') this.letGo(); // the first finger: no other can still be down, even if the browser never said so
    }, true);

    // Mouse: Pointer Lock API for smooth FPS/TPS camera rotation; never interferes with UI when unlocked.
    document.addEventListener('mousemove', (e) => {
      if (this.fingers || !this.free || document.pointerLockElement !== canvas) return;
      const cut = (v: number) => Math.max(-150, Math.min(150, v)); // clamp occasional browser jump
      this.owed.x += cut(e.movementX) * 0.55; this.owed.y += cut(e.movementY) * 0.6;
    });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      if (locked && (this.fingers || !this.free)) document.exitPointerLock();
      if (!locked) {
        this.owed.x = this.owed.y = 0;
        if (this.free && !this.fingers && document.hasFocus()) this.onUnlock();
      }
      this.syncHint();
    });
    canvas.addEventListener('click', () => {
      if (!this.fingers && this.free && document.pointerLockElement !== canvas) this.hold();
    });

    const knob = stickEl.firstElementChild as HTMLElement;
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.fingers && this.free) return; // desktop uses pointer lock on click
      // Touch: stick on lower-left, drag elsewhere rotates, second finger pinches.
      if (this.fingers && e.clientX < innerWidth * 0.45 && e.clientY >= innerHeight * 0.42 && this.stick.id < 0) {
        this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
        stickEl.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;bottom:auto`; stickEl.classList.add('held');
        knob.style.transform = '';
      } else if (this.look.id < 0) {
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      } else if (this.fingers && this.pinch.id < 0) {
        this.pinch = { id: e.pointerId, x: e.clientX, y: e.clientY };
      } else return;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the moves below are heard everywhere anyway */ }
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stick.id) {
        const x = e.clientX - this.stick.x, y = e.clientY - this.stick.y;
        const k = Math.min(1, STICK_RADIUS / (Math.hypot(x, y) || 1));
        this.stick.dx = (x * k) / STICK_RADIUS; this.stick.dy = (y * k) / STICK_RADIUS;
        knob.style.transform = `translate(${x * k}px, ${y * k}px)`;
        this.sprint(-y > STICK_RADIUS * (this.stickRun ? 1.15 : 1.5) && Math.abs(x) < -y);
      } else if (this.pinch.id >= 0 && (e.pointerId === this.pinch.id || e.pointerId === this.look.id)) {
        const [a, b] = e.pointerId === this.pinch.id ? [this.pinch, this.look] : [this.look, this.pinch], gap = () => Math.hypot(a.x - b.x, a.y - b.y) || 1, was = gap();
        a.x = e.clientX; a.y = e.clientY;
        this.zoom(was / gap());
      } else if (e.pointerId === this.look.id) {
        this.turn(e.clientX - this.look.x, e.clientY - this.look.y);
        this.look.x = e.clientX; this.look.y = e.clientY;
      }
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.stick.id) this.dropStick();
      if (e.pointerId === this.pinch.id) this.pinch.id = -1;
      else if (e.pointerId === this.look.id) { this.look = { ...this.pinch }; this.pinch.id = -1; } // the other finger goes on looking
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    runButton.addEventListener('click', () => this.autoRun(!this.runLocked));
  }

  private touching(on: boolean) {
    this.fingers = on; document.body.classList.toggle('touch', on);
    if (on && document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.syncHint();
  }
  private dropStick() {
    this.stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 };
    this.stickEl.style.cssText = ''; this.stickEl.classList.remove('held'); (this.stickEl.firstElementChild as HTMLElement).style.transform = ''; this.sprint(false);
  }
  private letGo() { if (this.stick.id >= 0) this.dropStick(); this.look.id = this.pinch.id = -1; }

  private zoom(by: number) { this.distance = Math.max(2.5, Math.min(40, this.distance * by)); }
  private sprint(on: boolean) { if (on !== this.stickRun) { this.stickRun = on; this.stickEl.classList.toggle('run', on); } }
  setSense(v: number) { this.sense = v; localStorage.setItem(SENSE, String(v)); }
  private turn(dx: number, dy: number) {
    this.yaw -= dx * 0.0055 * this.sense;
    this.pitch = Math.max(-0.35, Math.min(1.4, this.pitch + dy * 0.004 * this.sense));
  }

  private syncHint() {
    if (!this.lockHint) return;
    this.lockHint.hidden = this.fingers || !this.free || document.pointerLockElement === this.canvas;
  }

  /** Requests Pointer Lock from a user gesture (e.g. clicking Resume or canvas). */
  lock() { this.hold(); }

  private hold() {
    if (this.fingers || !matchMedia('(any-pointer: fine)').matches || document.pointerLockElement === this.canvas) return;
    try {
      void Promise.resolve(this.canvas.requestPointerLock(this.raw ? { unadjustedMovement: true } : undefined)).catch((e: Error) => {
        if (e?.name === 'NotSupportedError' && this.raw) { this.raw = false; this.hold(); }
      });
    } catch { /* browser declined */ }
  }

  /** Smoothly applies pointer-locked mouse rotation, exits lock when UI/menus open, and syncs the unlock hint. */
  mouseLook(on: boolean, dt: number) {
    const locked = document.pointerLockElement === this.canvas;
    if (!on || !locked) this.owed.x = this.owed.y = 0;
    else if (this.owed.x || this.owed.y) {
      const part = 1 - Math.exp(-dt / 0.025), x = this.owed.x * part, y = this.owed.y * part;
      this.owed.x -= x; this.owed.y -= y;
      this.turn(x, y);
    }
    const run = this.enabled && this.running;
    if (run !== this.lit) { this.lit = run; this.runButton.classList.toggle('on', run); } // the button shows every kind of running
    if (on === this.free) return;
    this.free = on; this.look.id = -1;
    if (!on && locked) document.exitPointerLock();
    this.syncHint();
  }

  /** One press on "run" and the player runs by itself, where the camera looks; the stick still steers. */
  autoRun(on: boolean) { this.runLocked = on; this.runButton.setAttribute('aria-pressed', String(on)); }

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
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return [right * c - fwd * s, -right * s - fwd * c];
  }

  /** Pressed just now; still counts a moment later, for a press shortly before landing. */
  get jumping() { return this.enabled && performance.now() - this.jumpAt < 150; }
  jumped() { this.jumpAt = -Infinity; }

  get running() { return this.runLocked || this.stickRun || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }
}
