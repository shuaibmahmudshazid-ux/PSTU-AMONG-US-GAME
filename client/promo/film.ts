// The promo film, made inside the game's own world. record.mjs asks for one frame after another.
import * as THREE from 'three';
import { map } from '../../shared/map.ts';
import { CollisionWorld } from '../../shared/collision.ts';
import { deckHeight } from '../../shared/bridge.ts';
import { COLORS } from '../../shared/game.ts';
import { ZONES } from '../../shared/zones.ts';
import { buildScene } from '../src/world.ts';
import { clock, createSky, SUN } from '../src/sky.ts';
import { Trees } from '../src/trees.ts';
import { Grass } from '../src/grass.ts';
import { PlayerModel } from '../src/player.ts';
import { createMeetingTable } from '../src/meeting-table.ts';
import { ZoneFence } from '../src/zone-fence.ts';
import { Tasks } from '../src/tasks.ts';
import { type Grade, H, Lens, type View, W } from './lens.ts';

const FPS = 30, q = new URLSearchParams(location.search), QUALITY = Number(q.get('n') ?? 12);
const lens = new Lens(), world = new CollisionWorld(map), scene = buildScene(map, 16), sky = createSky();
scene.add(sky);
const trees = new Trees(scene, world.trees, 130), grass = new Grass(scene, map, world, 16000);
const tables = ZONES.map((z) => createMeetingTable(z.table)); scene.add(...tables);
{ // the yellow task boxes; the class also wants its buttons
  for (const id of ['use', 'task-close']) document.body.append(Object.assign(document.createElement('i'), { id, hidden: true }));
  new Tasks(scene, {} as any, {} as any);
}
const fences = ZONES.map((z) => {
  const f = new ZoneFence(scene) as any; f.update(z.rect, 0, 0, true);
  f.mesh.material = f.mesh.material.clone(); f.mesh.material.uniforms.time = clock; f.mesh.material.uniforms.reach.value = 5000;
  f.mesh.material.fragmentShader = f.mesh.material.fragmentShader.replace(/\}\s*$/, 'gl_FragColor.rgb = pow(gl_FragColor.rgb, vec3(2.2)) * 3.0; }');
  f.mesh.visible = false;
  return f.mesh as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
});
const sun = scene.getObjectByName('sun') as THREE.DirectionalLight, hemi = scene.children.find((c) => c instanceof THREE.HemisphereLight) as THREE.HemisphereLight;
sun.castShadow = true; sun.shadow.mapSize.setScalar(4096); sun.shadow.radius = 2.5;
const skyMaterial = sky.material as THREE.ShaderMaterial;
skyMaterial.uniforms.tint = { value: new THREE.Color(1, 1, 1) }; skyMaterial.uniforms.glow = { value: new THREE.Color(1, 0.86, 0.62) };
skyMaterial.fragmentShader = skyMaterial.fragmentShader.replace('uniform float time;', 'uniform float time; uniform vec3 tint, glow;').replace('mix(vec3(0.78, 0.83, 0.88)', 'tint * mix(vec3(0.78, 0.83, 0.88)').replace('c += vec3(1.0, 0.86, 0.62)', 'c += glow');
const waters: THREE.ShaderMaterial[] = [];
scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial; if (m?.uniforms?.deep) waters.push(m); });

// ---- Light ------------------------------------------------------------------------------------------------
interface Mood { sun: number[]; color: number; power: number; above: number; below: number; fill: number; low: number; high: number; tint: number; fog: number[]; grade: Grade }
const MOODS = {
  gold: { sun: [-0.7, 0.4, 0.62], color: 0xffbe78, power: 4, above: 0xb9cdf5, below: 0x8a7348, fill: 1.15, low: 0xffdcae, high: 0x4d87c8, tint: 0xffe6c8, fog: [0xf0cfa6, 60, 430], grade: { exposure: 1.05, contrast: 1.12, saturation: 1.12, shadow: 0xe2ecff, light: 0xfff3e0, vignette: 0.5 } },
  day: { sun: [-0.5, 0.75, 0.55], color: 0xffeac8, power: 3.4, above: 0xdcecff, below: 0x9a9468, fill: 1.4, low: 0xcfe2ea, high: 0x3f86cc, tint: 0xffffff, fog: [0xcfe2ea, 90, 440], grade: { exposure: 1.02, contrast: 1.12, saturation: 1.16, shadow: 0xe6eeff, light: 0xfff8ec, vignette: 0.42 } },
  dusk: { sun: [-0.96, 0.17, 0.2], color: 0xff7038, power: 3.8, above: 0x7c8ad8, below: 0x54405c, fill: 1.55, low: 0xff8f58, high: 0x232c62, tint: 0xff9d80, fog: [0xb0655a, 30, 330], grade: { exposure: 1.05, contrast: 1.16, saturation: 1.1, shadow: 0xc8d0ff, light: 0xffe6d0, vignette: 0.7 } },
  night: { sun: [-0.4, 0.6, 0.5], color: 0x9db4ff, power: 1.5, above: 0x52669e, below: 0x20242c, fill: 0.55, low: 0x2c3a5e, high: 0x070b1c, tint: 0x30406a, fog: [0x1b2540, 14, 150], grade: { exposure: 1.1, contrast: 1.15, saturation: 0.85, shadow: 0xc0d0ff, light: 0xf0f4ff, vignette: 0.95 } },
} satisfies Record<string, Mood>;
let grade: Grade = MOODS.gold.grade;
function light(name: keyof typeof MOODS) {
  const m: Mood = MOODS[name], c = (hex: number) => new THREE.Color(hex);
  SUN.set(m.sun[0], m.sun[1], m.sun[2]).normalize();
  sun.color.set(m.color); sun.intensity = m.power; hemi.color.set(m.above); hemi.groundColor.set(m.below); hemi.intensity = m.fill;
  skyMaterial.uniforms.low.value.set(m.low); skyMaterial.uniforms.high.value.set(m.high); skyMaterial.uniforms.tint.value.set(m.tint); skyMaterial.uniforms.glow.value = c(m.color);
  const fog = scene.fog as THREE.Fog; fog.color.set(m.fog[0]); fog.near = m.fog[1]; fog.far = m.fog[2]; (scene.background as THREE.Color).set(m.fog[0]);
  for (const w of waters) { w.uniforms.low.value.set(m.low); w.uniforms.high.value.set(m.high); w.uniforms.deep.value.set(name === 'night' ? 0x0c1a1c : name === 'dusk' ? 0x27333c : 0x2f5b4c); }
  grade = m.grade;
}
function shadows(x: number, z: number, reach: number) {
  const c = sun.shadow.camera;
  sun.target.position.set(x, 0, z); sun.position.set(x, 0, z).addScaledVector(SUN, reach * 3); sun.target.updateMatrixWorld();
  Object.assign(c, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 6 }); c.updateProjectionMatrix();
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = reach / 1400; lens.renderer.shadowMap.needsUpdate = true;
}

// ---- Players ----------------------------------------------------------------------------------------------
type P = [x: number, z: number, y?: number];
const NAMES = ['Rafi', 'Nadia', 'Sakib', 'Mim', 'Nusrat', 'Tanvir', 'Jui', 'Arif'], TONE = [0, 1, 2, 3, 4, 5, 6, 10], LOOK = [0, 9, 1, 7, 8, 3, 5, 2];
const RAFI = 0, NADIA = 1, SAKIB = 2, MIM = 3, NUSRAT = 4, TANVIR = 5, JUI = 6, ARIF = 7;
class Actor {
  model: PlayerModel; pose?: (limbs: THREE.Mesh[], body: THREE.Group, t: number) => void; dead?: (t: number) => number; lock = false; // lock: never turns while moving
  constructor(who: number, public path: (t: number) => P, public face?: number | ((t: number) => number), eyes?: (t: number) => number) {
    const m = this.model = new PlayerModel(COLORS[TONE[who]], LOOK[who]);
    (m as any).shadow.visible = false;
    m.root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; }); (m as any).shadow.castShadow = false;
    if (eyes) for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10).scale(1, 1.45, 0.3), new THREE.MeshBasicMaterial({ color: 0xff1408, fog: false })); e.position.set(s * 0.15, 1.21, 0.385); e.rotation.y = s * 0.37; e.name = 'eye'; (m as any).body.add(e); }
    this.eyes = eyes; scene.add(m.root);
    const [x, z, y = 0] = path(0); m.root.position.set(x, y, z); m.root.rotation.y = this.turn(0, path(0.05));
  }
  private eyes?: (t: number) => number;
  private turn(t: number, next: P) { const [x, z] = this.path(t); return this.face === undefined ? Math.atan2(next[0] - x, next[1] - z) : typeof this.face === 'number' ? this.face : this.face(t); }
  step(t: number, dt: number) {
    const [x, z, y = 0] = this.path(t), [px, pz] = this.path(t - dt), dx = x - px, dz = z - pz, speed = dt ? Math.hypot(dx, dz) / dt : 0, m = this.model as any;
    const floor = Math.max(0, deckHeight(x, z));
    this.model.root.position.set(x, floor + y, z);
    if (speed < 0.2 && this.face !== undefined) this.model.root.rotation.y = this.turn(t, [x, z]);
    this.model.update(dt, speed, Math.atan2(dx, dz), y);
    if (this.lock) this.model.root.rotation.y = this.turn(t, [x, z]);
    this.pose?.(m.limbs, m.body, t);
    if (this.dead) { const k = this.dead(t); if (k > 0) this.model.lie(k); }
    if (this.eyes) m.body.traverse((o: any) => { if (o.name === 'eye') { const k = this.eyes!(t); o.scale.setScalar(Math.max(0.001, k)); o.material.color.setRGB(8 * k, 0.35 * k, 0.15 * k); } });
  }
  gone() { scene.remove(this.model.root); this.model.dispose(); }
}

// ---- Small tools ------------------------------------------------------------------------------------------
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (v: number) => { v = clamp(v); return v * v * (3 - 2 * v); }, out = (v: number) => 1 - (1 - clamp(v)) ** 4, inOut = (v: number) => { v = clamp(v); return v < 0.5 ? 4 * v ** 3 : 1 - (-2 * v + 2) ** 3 / 2; };
const lerp = (a: number[], b: number[], k: number) => a.map((v, i) => mix(v, b[i], k));
/** Smooth curve through points. */
const curve = (pts: number[][]) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'); return (k: number) => c.getPoint(clamp(k)).toArray(); };
const road = (z: number) => -200 + (28 - z) * (13 / 129); // Hospital Road, north to south
const hallRoad = (k: number): [number, number] => [mix(-222, -314, k), mix(-107, -126, k)];
const ring = (at: number[], r: number, i: number, n: number, turn = 0): P => [at[0] + Math.sin((i / n) * 6.283 + turn) * r, at[1] + Math.cos((i / n) * 6.283 + turn) * r];
const facing = (x: number, z: number, to: number[]) => Math.atan2(to[0] - x, to[1] - z);
const screen = (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(lens.camera); return { x: (v.x * 0.5 + 0.5) * W, y: (0.5 - v.y * 0.5) * H, ok: v.z < 1 }; };

// ---- Lettering --------------------------------------------------------------------------------------------
const page = document.createElement('canvas'); page.width = W; page.height = H; document.body.append(page);
const g = page.getContext('2d')!;
const BN = (px: number) => `700 ${px}px "Nirmala UI"`, EN = (px: number) => `900 ${px}px "Segoe UI Black", "Segoe UI"`;
const YELLOW = '#ffd35c', RED = '#ff3b2f';
interface Line { text: string; size?: number; color?: string; font?: string; at?: number }
/** Words rise one after another out of a blur; the whole block leaves again at the end. */
function words(lines: Line[], x: number, y: number, t: number, end: number, align: 'left' | 'center' = 'center') {
  g.save(); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  const leave = smooth((t - end + 0.25) / 0.25);
  let row = y;
  for (const l of lines) {
    const size = l.size ?? 110; g.font = l.font ?? BN(size);
    const list = l.text.split(' '), gap = size * 0.27, wide = list.map((w) => g.measureText(w).width), total = wide.reduce((a, b) => a + b, 0) + gap * (list.length - 1);
    let left = align === 'center' ? x - total / 2 : x;
    list.forEach((w, i) => {
      const k = out((t - (l.at ?? 0) - i * 0.09) / 0.55);
      if (k > 0 && leave < 1) {
        g.globalAlpha = k * (1 - leave); g.filter = k < 0.98 ? `blur(${((1 - k) * 14).toFixed(1)}px)` : leave > 0 ? `blur(${(leave * 10).toFixed(1)}px)` : 'none';
        g.shadowColor = '#000b'; g.shadowBlur = 28; g.shadowOffsetY = 4; g.fillStyle = l.color ?? '#fff';
        g.fillText(w, left, row + (1 - k) * size * 0.45 - leave * 14);
      }
      left += wide[i] + gap;
    });
    row += size * 1.32;
  }
  g.restore();
}
function bars(k: number) { const h = 132 * k; g.fillStyle = '#000'; g.fillRect(0, 0, W, h); g.fillRect(0, H - h, W, h); }
function rounded(x: number, y: number, w: number, h: number, r: number) { g.beginPath(); g.roundRect(x, y, w, h, r); }
const pictures = new Map<string, ImageBitmap>();
/** One of the game's real screens, popping in. */
function ui(name: string, x: number, y: number, w: number, k: number, part = 1) {
  const p = pictures.get(name)!, h = (w * p.height * part) / p.width, s = mix(0.86, 1, out(k));
  g.save(); g.globalAlpha = clamp(k * 3); g.translate(x, y); g.scale(s, s); g.shadowColor = '#000c'; g.shadowBlur = 70; g.shadowOffsetY = 26;
  g.fillStyle = '#142730'; rounded(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20, 26); g.fill(); g.shadowColor = 'transparent';
  rounded(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 28); g.clip(); g.drawImage(p, 0, 0, p.width, p.height * part, -w / 2, -h / 2, w, h); g.restore();
}
/** PSTU IMPOSTER, letters pressed together by a hit. */
function logo(x: number, y: number, s: number, t: number, glow = 0) {
  const k = out(t / 0.45); if (t < 0) return;
  g.save(); g.translate(x, y); g.scale(s * mix(1.5, 1, k), s * mix(1.5, 1, k)); g.globalAlpha = clamp(t / 0.08); g.transform(1, 0, -0.1, 1, 0, 0); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  const draw = (text: string, px: number, dy: number, a: string, b: string) => {
    g.font = EN(px); g.shadowColor = glow ? `rgba(255,70,40,${glow})` : '#000c'; g.shadowBlur = 50; g.lineWidth = px * 0.13; g.strokeStyle = '#0c171d'; g.strokeText(text, 0, dy); g.shadowColor = 'transparent';
    const f = g.createLinearGradient(0, dy - px * 0.75, 0, dy); f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; g.fillText(text, 0, dy);
  };
  draw('PSTU', 150, -70, '#ffffff', '#cfdce2'); draw('IMPOSTER', 210, 110, '#ffb347', '#e23a26');
  g.restore();
}

// ---- The shots --------------------------------------------------------------------------------------------
interface Shot { at: number; end: number; mood: keyof typeof MOODS; reach?: number; cast?: () => Actor[]; view: (t: number, k: number) => View; second?: (t: number) => View; fx?: (t: number) => void; top?: (t: number, k: number) => void; clean?: () => void; far?: boolean; slow?: (t: number) => number }
const POND = [-205, 66], LIB = [-188.5, -88];
const stand = (at: number[], r: number, who: number[], turn = 0) => who.map((w, i) => { const p = ring(at, r, i, who.length, turn); return new Actor(w, () => p, facing(p[0], p[1], at)); });
const pack = (who: number[], z0: number, speed: number) => who.map((w, i) => { const side = ((i * 37) % 5 - 2) * 1.05, back = (i % 4) * 1.7 + (i > 3 ? 0.9 : 0), pace = speed + Math.sin(i * 2.3) * 0.25; return new Actor(w, (t) => { const z = z0 + back - t * pace; return [road(z) + side, z]; }); });

const SHOTS: Shot[] = [
  { at: 0, end: 4, mood: 'gold', reach: 90, // through the Main Gate
    view: (_, k) => { const e = mix(k, inOut(k), 0.5), p = curve([[-229, 1.3, 262], [-224, 2.2, 243], [-222, 4.5, 228], [-219, 9, 206]]); return { from: p(e), to: lerp([-219, 5.2, 214], [-211, 3, 130], smooth((k - 0.55) / 0.45)), fov: 46, blur: 0.02, focus: 26 }; },
    fx: (t) => { lens.fx.fade = smooth(t / 1.4); }, top: (t) => { bars(1); words([{ text: 'চেনা ক্যাম্পাস।', size: 118 }], W / 2, 850, t - 1.6, 2.3); } },
  { at: 4, end: 6, mood: 'gold', reach: 60, // the bridge, from the water
    cast: () => [RAFI, NADIA].map((w, i) => new Actor(w, (t) => { const d = 6 + i * 1.5 + t * 1.5, a = [-114, 75], b = [-109, 38], l = Math.hypot(5, 37); return [mix(a[0], b[0], d / l) + (i ? 0.5 : -0.4), mix(a[1], b[1], d / l)]; })),
    view: (_, k) => ({ from: lerp([-139, 0.75, 63], [-132, 1.5, 61], k), to: [-111, 1.7, 56], fov: 40, blur: 0.03 }), top: (t) => { bars(1); words([{ text: 'চেনা রাস্তা।', size: 118 }], W / 2, 850, t - 0.15, 1.95); } },
  { at: 6, end: 8, mood: 'gold', reach: 40, // friends around the table
    cast: () => stand(POND, 2.3, [RAFI, NADIA, SAKIB, MIM, NUSRAT, TANVIR, JUI, ARIF], 0.2),
    view: (_, k) => { const a = mix(0.45, 0.05, k); return { from: [POND[0] + Math.sin(a) * 7.2, 2.7, POND[1] + Math.cos(a) * 7.2], to: [POND[0], 1.15, POND[1]], fov: 38, blur: 0.05 }; }, top: (t) => { bars(1); words([{ text: 'চেনা বন্ধু।', size: 118 }], W / 2, 850, t - 0.15, 1.9); } },
  { at: 8, end: 10, mood: 'night', reach: 30, // the same circle, from above
    cast: () => stand(POND, 2.3, [RAFI, NADIA, SAKIB, MIM, NUSRAT, TANVIR, JUI, ARIF], 0.2),
    view: (_, k) => ({ from: [POND[0], mix(11.5, 9, k), POND[1] + 0.01], to: [POND[0], 0, POND[1]], fov: 42, roll: mix(0.2, 0.75, k) }), fx: (t) => { lens.fx.red = Math.max(0, Math.exp(-t * 5), t > 1 ? Math.exp(-(t - 1) * 5) : 0) * 0.6; },
    top: (t) => { bars(1); words([{ text: 'কিন্তু তাদেরই কেউ একজন…', size: 96 }], W / 2, 930 - 60, t - 0.1, 2); } },
  { at: 10, end: 12, mood: 'night', reach: 30, // one of them is watching you
    cast: () => [new Actor(NUSRAT, () => [POND[0] + 0.1, POND[1] - 2.3], 0, (t) => smooth((t - 0.95) / 0.12) * (Math.sin(t * 60) > -0.7 || t > 1.2 ? 1 : 0.3)), ...[RAFI, SAKIB, MIM, TANVIR].map((w, i) => { const p: P = [POND[0] + [-2.1, 2.2, -1.5, 1.7][i], POND[1] - [0.6, 0.4, 3.9, 4.2][i]]; return new Actor(w, () => p, facing(p[0], p[1], POND) + (i < 2 ? 0 : 3)); })],
    view: (_, k) => ({ from: [POND[0] + 0.25, 1.3, POND[1] + mix(2.9, 0.75, smooth(k))], to: [POND[0] + 0.1, 1.32, POND[1] - 2.3], fov: 34, blur: 0.045 }), fx: (t) => { lens.fx.fade = t > 1.78 ? 0 : 1; lens.fx.red = t > 1 ? Math.exp(-(t - 1) * 4) * 0.5 : 0; },
    top: (t) => { bars(1); if (t < 1.78) words([{ text: 'মিথ্যা বলছে।', size: 150, color: RED }], W / 2, 880, t - 0.95, 9); } },
  { at: 12, end: 14, mood: 'gold', reach: 160, far: true, // title
    view: (_, k) => ({ from: lerp([-150, 60, 40], [-160, 50, 20], k), to: [-195, 0, -70], fov: 50 }), fx: (t) => { lens.fx.flash = Math.exp(-t * 7) * 1.6; lens.fx.split = Math.exp(-t * 6) * 0.15; },
    top: (t) => { g.fillStyle = '#0a1419a8'; g.fillRect(0, 0, W, H); const s = 1.18 + t * 0.025, j = Math.exp(-t * 9) * 26; logo(W / 2 + Math.sin(t * 90) * j, H / 2 - 10 + Math.cos(t * 77) * j, s, t); words([{ text: 'পটুয়াখালী বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়', size: 46, color: '#e6eef2' }], W / 2, 800, t - 0.5, 2); } },
  { at: 14, end: 16, mood: 'day', reach: 60, // everybody runs
    cast: () => pack([JUI, TANVIR, RAFI, ARIF, NADIA, SAKIB, MIM, NUSRAT], 12, 6.4),
    view: (t) => { const z = 12 - t * 6.4; return { from: [road(z - 5) + mix(2.4, 1.2, t / 2), 0.6, z - 5 + t * 0.5], to: [road(z + 2) - 0.6, 1.05, z + 2], fov: 54, blur: 0.012, focus: 6, shake: 0.8 }; },
    top: (t) => words([{ text: '৮–১৫ জন', size: 170, color: YELLOW }, { text: 'এক রুমে, একসাথে', size: 74, at: 0.25 }], 130, 800, t, 2, 'left') },
  { at: 16, end: 20, mood: 'day', reach: 260, far: true, // the five zones
    cast: () => { fences.forEach((f) => { f.scale.y = 5; }); return []; }, clean: () => fences.forEach((f) => { f.visible = false; }),
    view: (_, k) => { const e = inOut(k); return { from: lerp([-130, 170, 300], [-235, 235, 225], e), to: lerp([-200, 0, 50], [-215, 0, 32], e), fov: 52 }; },
    fx: (t) => fences.forEach((f, i) => { f.visible = t > 0.5 + i * 0.5; }),
    top: (t) => {
      ZONES.forEach((z, i) => { const s = t - 0.5 - i * 0.5; if (s < 0) return; const p = screen((z.rect[0] + z.rect[2]) / 2, 14, (z.rect[1] + z.rect[3]) / 2), k = out(s / 0.4), name = ['মেইন গেট ও অ্যাডমিন', 'পুকুর ও নীল কমল', 'লাইব্রেরি ও সিএসই', 'খেলার মাঠ', 'হল পাড়া'][i];
        g.save(); g.globalAlpha = k * (1 - smooth((t - 3.8) / 0.2)); g.font = BN(34); const w = g.measureText(name).width + 44; g.translate(p.x, p.y + (1 - k) * 30); g.fillStyle = '#ff9d2e'; g.shadowColor = '#0009'; g.shadowBlur = 20; rounded(-w / 2, -30, w, 58, 29); g.fill(); g.shadowColor = 'transparent'; g.fillStyle = '#1a1206'; g.textAlign = 'center'; g.fillText(name, 0, 11); g.restore(); });
      words([{ text: '৫টি জোন', size: 130, color: YELLOW }, { text: 'প্রতি খেলায় নতুন একটি', size: 54, at: 0.3 }], 1280, 850, t, 4, 'left');
    } },
  { at: 20, end: 22, mood: 'gold', reach: 40, // a task
    cast: () => [new Actor(RAFI, () => [-183.6, -58.5], 1.57)], view: (_, k) => ({ from: lerp([-187.6, 2.2, -60.6], [-187.0, 2.1, -60.2], k), to: [-181.4, 1.0, -56.2], fov: 44, blur: 0.05, focus: 4.6 }),
    top: (t) => { ui(`task-${clamp(Math.floor(t / 0.36), 0, 4)}`, 1470, 540, 740, t / 0.35); words([{ text: '৪০টি টাস্ক', size: 150, color: YELLOW }, { text: 'সব শেষ করলেই জয়', size: 62, at: 0.25 }], 110, 840, t, 2, 'left'); } },
  { at: 22, end: 24, mood: 'dusk', reach: 45, // followed
    cast: () => { const d = [-0.979, -0.202]; const walk = (from: number, v: number) => (t: number): P => { const [x, z] = hallRoad(0.25), s = from + v * t; return [x + d[0] * s, z + d[1] * s]; }; return [new Actor(MIM, walk(7.5, 1.7)), new Actor(NUSRAT, walk(0, 2.9))]; },
    view: (t) => { const [x, z] = hallRoad(0.25), s = -3.1 + 2.7 * t; return { from: [x - 0.979 * s - 0.2 * 0.95, 1.95, z - 0.202 * s + 0.979 * 0.95], to: [x - 0.979 * (s + 9), 1.25, z - 0.202 * (s + 9)], fov: 36, blur: 0.05, focus: 8.5, shake: 0.35 }; },
    top: (t) => words([{ text: 'পেছনে কে?', size: 130 }], W / 2, 930, t - 0.2, 1.8) },
  { at: 24, end: 26, mood: 'dusk', reach: 30, slow: (t) => (t < 0.45 ? t : 0.45 + (t - 0.45) * 0.42), // the kill
    cast: () => {
      const [x, z] = hallRoad(0.42), v: P = [x, z], hit = 0.5;
      const mim = new Actor(MIM, (t) => [v[0] + 0.5 - Math.min(t, hit) * 1, v[1] + 0.1 - Math.min(t, hit) * 0.2]); mim.dead = (t) => clamp((t - hit) / 0.42);
      const n = new Actor(NUSRAT, (t) => { const s = 4.4 - 3.55 * smooth(t / hit) + 1.25 * smooth((t - hit) / 0.3); return [v[0] + s * 0.979, v[1] + s * 0.202]; }, facing(v[0] + 1, v[1] + 0.2, v), () => 1);
      n.lock = true; n.pose = (l, _, t) => { const k = smooth((t - 0.18) / 0.25) * (1 - smooth((t - 0.75) / 0.3) * 0.75); l[2].rotation.x = mix(l[2].rotation.x, -2.5, k); l[3].rotation.x = mix(l[3].rotation.x, -1.7, k); };
      return [mim, n];
    },
    view: (_, k) => { const [x, z] = hallRoad(0.42); return { from: [x - 0.35 + k * 0.3, 0.8, z + 3.9 - k * 0.5], to: [x + 0.55, 1.12, z], fov: 46, blur: 0.03, shake: k > 0.22 && k < 0.5 ? 1.8 : 0.3 }; },
    fx: (t) => { const s = t - 0.5; lens.fx.red = s > 0 ? Math.exp(-s * 3.2) * 0.8 : 0; lens.fx.split = s > 0 ? Math.exp(-s * 5) * 0.4 : 0; lens.fx.flash = s > 0 && s < 0.07 ? 0.9 : 0; lens.fx.fade = 1 - smooth((t - 1.75) / 0.25); } },
  { at: 26, end: 28, mood: 'dusk', reach: 35, // found
    cast: () => { const [x, z] = hallRoad(0.42), m = new Actor(MIM, () => [x, z], -1.77); m.dead = () => 1; const n = new Actor(NADIA, (t) => { const s = 9 - 6.1 * out(t / 1.15); return [x + s * 0.979, z + s * 0.202 + 0.4]; }, -1.7); return [m, n]; },
    view: (_, k) => { const [x, z] = hallRoad(0.42), a = mix(2.5, 1.9, k), r = mix(3.4, 5.2, k); return { from: [x + Math.sin(a) * r, mix(2.2, 3.6, smooth(k)), z + Math.cos(a) * r], to: [x + 1.2, 0.6, z + 0.2], fov: 46, blur: 0.03 }; }, fx: (t) => { lens.fx.fade = smooth(t / 0.2); },
    top: (t) => words([{ text: 'লাশ পাওয়া গেছে!', size: 150, color: RED }], W / 2, 930, t - 0.95, 2) },
  { at: 28, end: 30, mood: 'day', reach: 40, // the button
    cast: () => { const n = new Actor(NADIA, (t) => { const s = 12.5 - 11 * out(t / 1.5) ; return [POND[0] + 0.15, POND[1] + Math.max(1.25, s)]; }, 3.14); n.pose = (l, _, t) => { const k = smooth((t - 0.75) / 0.2); l[2].rotation.x = mix(l[2].rotation.x, -1.15 + Math.max(0, 1 - Math.abs(t - 1) * 8) * 0.35, k); }; return [n]; },
    view: (_, k) => ({ from: [POND[0] - 1.35, 1.28, POND[1] - 1.9 + k * 0.25], to: [POND[0] + 0.05, 1.12, POND[1] + 0.7], fov: 50, blur: 0.022, focus: mix(3.6, 2.1, smooth(k * 2)), shake: k > 0.5 ? 1.2 : 0.2 }),
    fx: (t) => { const s = t - 1; lens.fx.flash = s > 0 ? Math.exp(-s * 9) * 0.9 : 0; lens.fx.red = s > 0 ? Math.abs(Math.sin(s * 9)) * Math.exp(-s * 1.4) * 0.55 : 0; }, top: (t) => words([{ text: 'ইমার্জেন্সি মিটিং!', size: 150, color: '#fff' }], W / 2, 930, t - 1, 2) },
  { at: 30, end: 34, mood: 'gold', reach: 40, // the vote
    cast: () => stand(POND, 2.6, [RAFI, NADIA, SAKIB, NUSRAT, TANVIR, JUI, ARIF], 0.6), view: (_, k) => { const a = mix(0.2, 0.9, k); return { from: [POND[0] + Math.sin(a) * 6, 2.4, POND[1] + Math.cos(a) * 6], to: [POND[0], 1.3, POND[1]], fov: 42, blur: 0.07, focus: 2.4 }; },
    top: (t) => {
      g.fillStyle = '#0a141970'; g.fillRect(0, 0, W, H);
      const n = t > 2.5 ? 5 : clamp(Math.floor((t - 0.25) / 0.5), 0, 4), pop = t > 2.5 ? out((t - 2.5) / 0.3) : 0;
      g.save(); g.translate(W / 2, 455); g.scale(1 + pop * 0.03 + t * 0.006, 1 + pop * 0.03 + t * 0.006); ui(`vote-${n}`, 0, 0, 1430, t / 0.35, 0.56); g.restore();
      if (t < 2.5) words([{ text: 'কথা বলো। তর্ক করো। ভোট দাও।', size: 92 }], W / 2, 985, t - 0.15, 2.45); else words([{ text: 'ভুল মানুষ।', size: 124, color: RED }], W / 2, 990, t - 2.95, 9);
    }, fx: (t) => { lens.fx.red = t > 2.5 ? Math.exp(-(t - 2.5) * 2) * 0.5 : 0; } },
  { at: 34, end: 38, mood: 'gold', reach: 45, // voice
    cast: () => { const at = [-262, -28], a: P = [at[0] - 1, at[1]], b: P = [at[0] + 1, at[1]]; const far = new Actor(ARIF, (t) => [at[0] + 3.4 + t * 3.6, at[1] - 1.8 - t * 1.6]);
      const talk = (o: Actor, s: number) => { o.pose = (l, _, t) => { l[2].rotation.x = -0.75 + Math.sin(t * 7 + s) * 0.28; l[2].rotation.z = 0.25; }; return o; };
      return [talk(new Actor(NADIA, () => a, 1.57), 0), talk(new Actor(JUI, () => b, -1.57), 2), far]; },
    view: (_, k) => ({ from: lerp([-266.5, 2.6, -21.5], [-267.5, 3.4, -20.5], smooth(k)), to: lerp([-260.6, 1.2, -28.4], [-257, 1.2, -30.5], smooth(k)), fov: 42, blur: 0.02, focus: 8.5 }),
    top: (t) => {
      for (const [sx, c] of [[-263, '125,255,158'], [-261, '125,255,158']] as const) for (let i = 0; i < 4; i++) { // sound that thins out with distance
        const r = ((t * 2.4 + i * 1.9 + (sx === -261 ? 0.9 : 0)) % 7.6), a = (1 - r / 7.6) ** 1.6; g.beginPath();
        for (let j = 0; j <= 48; j++) { const p = screen(sx + Math.cos(j / 48 * 6.283) * r, 0.06, -28 + Math.sin(j / 48 * 6.283) * r); if (j) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); }
        g.strokeStyle = `rgba(${c},${(a * 0.85 * clamp(t * 2)).toFixed(3)})`; g.lineWidth = 5 * a + 1.5; g.stroke();
      }
      words([{ text: 'প্রক্সিমিটি ভয়েস চ্যাট', size: 116, color: YELLOW }, { text: 'কাছে গেলে শোনা যায়, দূরে গেলে মিলিয়ে যায়', size: 60, at: 0.5 }], W / 2, 890, t - 0.1, 4);
    } },
  { at: 38, end: 42, mood: 'dusk', reach: 45, // whom to trust
    cast: () => [new Actor(NUSRAT, () => [-296, -52], 1.57, (t) => (t > 3 ? smooth((t - 3) / 0.1) : 0)), ...[RAFI, NADIA, SAKIB, TANVIR, JUI, ARIF].map((w, i) => { const s = i < 3 ? i - 3 : i - 2, p: P = [-297.3 - Math.abs(s) * 0.75, -52 + s * 1.75]; return new Actor(w, () => p, 1.57); })],
    view: (_, k) => ({ from: [mix(-284.5, -292.4, smooth(k) * 0.9), mix(0.85, 1.35, k), -51.8], to: [-296, mix(1.6, 1.38, k), -52], fov: 40, blur: 0.03 }), fx: (t) => { lens.fx.fade = t > 3.8 ? 0 : smooth(t / 0.3); },
    top: (t) => { bars(smooth(t / 0.5)); if (t < 3.8) words([{ text: 'কাকে বিশ্বাস করবে?', size: 124 }], W / 2, 880, t - 0.5, 3); } },
  ...([
    ['শহীদ মিনার', 'gold', [-222, 1.5, -108], [-224.5, 2.2, -105], [-231, 3, -94], 50],
    ['সেন্ট্রাল লাইব্রেরি', 'day', [-181.5, 1.3, -92.5], [-179, 2.3, -91], [-164, 4.4, -85.5], 60],
    ['অ্যাডমিন ভবন', 'gold', [-207, 1.6, 124], [-210, 3.4, 121], [-233, 7, 103], 58],
    ['খেলার মাঠ', 'day', [-287, 0.7, -47], [-286, 0.9, -46], [-275.5, 1.35, -36], 50],
    ['নীল কমল সেতু', 'gold', [-114.6, 2.6, 78], [-113.4, 3.1, 70], [-110.4, 1.7, 48], 58],
    ['মেইন গেট', 'day', [-214, 13, 240], [-220, 18, 250], [-218, 5, 212], 52],
  ] as [string, 'gold' | 'day', number[], number[], number[], number][]).map(([name, mood, a, b, to, fov], i): Shot => ({
    at: 42 + i, end: 43 + i, mood, reach: 75,
    cast: () => (i === 3 ? [RAFI, NADIA, JUI, SAKIB, ARIF].map((w, j) => new Actor(w, (t) => [-277.5 + j * 0.9 - (j % 2) * 1.7 - t * 5.2, -39.5 + j * 1.5 - (j % 2) * 2.2 - t * (4.6 + j * 0.2), j === 1 ? Math.max(0, 0.95 - ((t - 0.5) * 3.2) ** 2) : 0]))
      : i === 4 ? [RAFI, TANVIR, NADIA].map((w, j) => new Actor(w, (t) => { const d = 7 + j * 2.2 + t * 6; return [mix(-114, -109, d / 37.3) + (j - 1) * 0.55, mix(75, 38, d / 37.3)]; })) : i === 5 ? pack([JUI, RAFI, NADIA, ARIF, SAKIB], 0, 0).map((x) => { x.gone(); return x; }).slice(0, 0) : []),
    view: (_, k) => ({ from: lerp(a, b, out(k * 0.8)), to, fov: mix(fov + 5, fov, out(k)), blur: 0.012 }), fx: (t) => { lens.fx.flash = Math.exp(-t * 16) * 0.5; },
    top: (t) => { words([{ text: name, size: 128 }], 120, 940, t * 1.6, 9, 'left'); g.fillStyle = YELLOW; g.fillRect(124, 975, 260 * out(t / 0.4), 9); },
  })),
  { at: 48, end: 52, mood: 'day', reach: 45, // computer and phone
    cast: () => { const me = new Actor(RAFI, (t) => { const z = -80 - t * 1.6; return [road(z) - 0.8, z]; }); return [me, ...[NADIA, SAKIB, TANVIR, JUI, ARIF].map((w, i) => new Actor(w, (t) => { const z = -86 - i * 1.9 - t * (1.2 + i * 0.12); return [road(z) + [-2, 1.6, -0.9, 2.2, 0.6][i], z]; }))]; },
    view: (t) => { const z = -80 - t * 1.6; return { from: [road(z) - 0.5, 3.1, z + 6.2], to: [road(z) - 0.8, 1.5, z - 1], fov: 55 }; }, second: (t) => { const z = -86 - 1.9 * 0 - t * 1.2; return { from: [road(z) - 0.9, 2.7, z + 5], to: [road(z) - 2, 1.4, z - 1], fov: 55 }; },
    top: () => {} },
  { at: 52, end: 58, mood: 'gold', reach: 160, far: true, // the end
    view: (_, k) => ({ from: lerp([-232, 26, 262], [-226, 34, 282], out(k * 0.7)), to: [-214, 4, 150], fov: 48 }), fx: (t) => { lens.fx.flash = Math.exp(-t * 6) * 1.6; lens.fx.fade = 1 - smooth((t - 5) / 0.9); },
    top: (t) => {
      const f = 1 - smooth((t - 5) / 0.9); g.save(); g.fillStyle = `rgba(10,20,25,${0.62})`; g.fillRect(0, 0, W, H); g.restore();
      const j = Math.exp(-t * 9) * 24; g.save(); g.globalAlpha = f; logo(W / 2 + Math.sin(t * 90) * j, 430 + Math.cos(t * 77) * j, 1.25 + t * 0.008, t); g.restore();
      words([{ text: '৮ জন বন্ধু জোগাড় করো।', size: 92, color: YELLOW }], W / 2, 770, t - 0.9, 5.4); words([{ text: 'ডাউনলোড ছাড়াই, সরাসরি ব্রাউজারে', size: 54, color: '#e6eef2' }], W / 2, 870, t - 1.5, 5.4);
      g.fillStyle = `rgba(0,0,0,${1 - f})`; g.fillRect(0, 0, W, H);
    } },
];

// ---- Two screens ------------------------------------------------------------------------------------------
const copy = document.createElement('canvas'); copy.width = W; copy.height = H; const cg = copy.getContext('2d')!;
function devices(t: number) {
  const b = g.createRadialGradient(W / 2, 430, 100, W / 2, 500, 1300); b.addColorStop(0, '#24505f'); b.addColorStop(1, '#091318'); g.fillStyle = b; g.fillRect(0, 0, W, H);
  const k = out(t / 0.7), m = out((t - 0.35) / 0.7), float = Math.sin(t * 1.4) * 5;
  g.save(); g.translate(760, 470 + (1 - k) * 260 + float); g.globalAlpha = clamp(k * 2); g.shadowColor = '#000c'; g.shadowBlur = 80; g.shadowOffsetY = 40; g.fillStyle = '#10181c'; rounded(-560, -340, 1120, 660, 26); g.fill(); g.shadowColor = 'transparent';
  g.fillStyle = '#c3cbd0'; g.beginPath(); g.roundRect(-660, 318, 1320, 34, [4, 4, 22, 22]); g.fill(); g.fillStyle = '#98a2a8'; rounded(-110, 318, 220, 12, 6); g.fill();
  g.save(); rounded(-540, -320, 1080, 607.5, 10); g.clip(); g.drawImage(copy, -540, -320, 1080, 607.5); g.drawImage(pictures.get('hud-pc')!, -540, -320, 1080, 607.5); g.restore(); g.restore();
  g.save(); g.translate(1385 + (1 - m) * 260, 640 - float * 1.3); g.rotate(-0.05 * (2 - m)); g.globalAlpha = clamp(m * 2); g.shadowColor = '#000d'; g.shadowBlur = 70; g.shadowOffsetY = 34; g.fillStyle = '#0b1013'; rounded(-425, -205, 850, 410, 52); g.fill(); g.shadowColor = 'transparent'; g.strokeStyle = '#5a676e'; g.lineWidth = 4; g.stroke();
  rounded(-407, -187, 814, 374, 36); g.clip(); g.drawImage(lens.canvas, 0, 100, W, W * 374 / 814, -407, -187, 814, 374); g.drawImage(pictures.get('hud-phone')!, -407, -187, 814, 376); g.restore();
  words([{ text: 'পিসি আর ফোন, দুটোতেই', size: 100, color: '#fff' }], W / 2, 1000, t - 0.5, 4);
}

// ---- One frame after another ------------------------------------------------------------------------------
let now: Shot | null = null, cast: Actor[] = [], played = 0;
async function frame(n: number) {
  const time = n / FPS, shot = SHOTS.find((s) => time >= s.at && time < s.end)!, local = time - shot.at, bend = shot.slow ?? ((t: number) => t);
  if (shot !== now) { cast.forEach((a) => a.gone()); now?.clean?.(); now = shot; light(shot.mood); if (shot.far) { (scene.fog as THREE.Fog).near = 260; (scene.fog as THREE.Fog).far = 900; } cast = shot.cast?.() ?? []; played = 0; for (let i = 0; i < 12; i++) cast.forEach((a) => a.step(0, 1 / 60)); }
  for (; played < local - 1 / FPS; played += 1 / FPS) cast.forEach((a) => a.step(bend(played + 1 / FPS), bend(played + 1 / FPS) - bend(played)));
  Object.assign(lens.fx, { flash: 0, red: 0, fade: 1, split: 0 }); shot.fx?.(local);
  const last = shot.end - shot.at, count = shot.second ? Math.ceil(QUALITY / 2) : QUALITY;
  lens.begin();
  for (let i = 0; i < count; i++) {
    const t = local + ((i + 0.5) / count) * (0.5 / FPS), v = shot.view(t, t / last);
    cast.forEach((a) => a.step(bend(t), bend(t) - bend(played))); played = t;
    clock.value = 40 + time + ((i + 0.5) / count) * (0.5 / FPS);
    if (!i) { const x = shot.far ? v.to[0] : (v.from[0] + v.to[0]) / 2, z = shot.far ? v.to[2] : (v.from[2] + v.to[2]) / 2; trees.update(v.from[0], v.from[2], false); if (!shot.far) grass.update(v.from[0] * 0.6 + v.to[0] * 0.4, v.from[2] * 0.6 + v.to[2] * 0.4, false); shadows(x, z, shot.reach ?? 50); sky.position.set(v.from[0], v.from[1], v.from[2]); }
    lens.shoot(scene, v, t, i, count);
  }
  lens.develop(grade, n);
  if (shot.second) {
    cg.drawImage(lens.canvas, 0, 0); lens.begin(); const v = shot.second(local);
    for (let i = 0; i < count; i++) lens.shoot(scene, v, local, i, count);
    lens.develop(grade, n); devices(local);
  } else { g.filter = 'none'; g.drawImage(lens.canvas, 0, 0); shot.top?.(local, local / last); }
  const blob = await new Promise<Blob>((ok) => page.toBlob((b) => ok(b!), 'image/jpeg', 0.96));
  await fetch(`/frame?${n}`, { method: 'POST', body: blob });
}

for (const n of ['hud-pc', 'hud-phone', ...[0, 1, 2, 3, 4].map((i) => `task-${i}`), ...[0, 1, 2, 3, 4, 5].map((i) => `vote-${i}`)]) pictures.set(n, await createImageBitmap(await (await fetch(`/ui/${n}.png`)).blob()));
Object.assign(window, { frame, total: SHOTS.at(-1)!.end * FPS, ready: true, NAMES });
