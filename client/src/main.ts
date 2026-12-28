import './style.css';
import { updatesWhen } from './updates.ts';
import * as THREE from 'three';
import { map } from '../../shared/map.ts';
import { CollisionWorld, distToSegment, pointInRing } from '../../shared/collision.ts';
import { buildScene } from './world.ts';
import { PlayerModel } from './player.ts';
import { Input } from './input.ts';
import { MapView } from './minimap.ts';
import { Trees } from './trees.ts';
import { Labels } from './labels.ts';
import { Grass } from './grass.ts';
import { PondGrass } from './pond-grass.ts';
import { clock, createSky, SUN } from './sky.ts';
import { COLORS } from '../../shared/game.ts';
import { Net } from './net.ts';
import { Others } from './others.ts';
import { Lobby } from './lobby.ts';
import { Match } from './match.ts';
import { Voice } from './voice.ts';
import { VoiceUi } from './voice-ui.ts';
import { ZONES } from '../../shared/zones.ts';
import { ZoneFence } from './zone-fence.ts';
import { createMeetingTable } from './meeting-table.ts';
import { SoundEvents, SoundUi } from './sound-ui.ts';
import { sound } from './sound.ts';
import { Tasks } from './tasks.ts';
import { num, onLang, placeName, tr } from './lang.ts';
import { Wardrobe } from './wardrobe.ts';
import { WaterReflection } from './water-reflection.ts';
import { PostFx } from './postfx.ts';
import { separateGlow } from './pbr.ts';
import { Environment, type TimeMode, type WeatherMode } from './environment.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

async function boot() {
  // Yield a frame so the GPU-animated splash loader paints immediately before heavy world construction.
  await nextFrame();
  const canvas = $<HTMLCanvasElement>('game');
  const touch = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // asking for errors makes the browser wait for each shader
  renderer.toneMappingExposure = 1.04;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.2, 700);
  const world = new CollisionWorld(map);
  await nextFrame();
  const scene = buildScene(map, renderer.capabilities.getMaxAnisotropy());
  const fog = scene.fog;
  const sky = createSky(touch);
  scene.add(sky, ...ZONES.map((z) => createMeetingTable(z.table)));
  const fence = new ZoneFence(scene);
  const waterMesh = scene.getObjectByName('campus-water') as THREE.Mesh | undefined;
  const waterRefl = waterMesh ? new WaterReflection(waterMesh, touch) : null;
  if (waterMesh && waterRefl) {
    const u = (waterMesh.material as THREE.ShaderMaterial).uniforms;
    u.tReflect.value = waterRefl.target.texture;
    u.tReflectMatrix.value = waterRefl.textureMatrix;
    u.hasReflect = waterRefl.hasReflection;
  }
  const postFx = new PostFx(renderer, scene, camera, touch);
  const env = new Environment(scene, renderer, sky, touch, (m) => postFx.setMode(m));
  const timeSel = $<HTMLSelectElement>('env-time'), weatherSel = $<HTMLSelectElement>('env-weather');
  if (timeSel) { timeSel.value = env.timeMode; timeSel.onchange = () => env.setTimeMode(timeSel.value as TimeMode); }
  if (weatherSel) { weatherSel.value = env.weatherMode; weatherSel.onchange = () => env.setWeatherMode(weatherSel.value as WeatherMode); }
  await nextFrame();
  const trees = new Trees(scene, world.trees, touch ? 40 : 75); // less detail on phones
  const pondGrass = new PondGrass(scene, map, world, touch ? 45 : 80);
  const grass = new Grass(scene, map, world, touch ? 1100 : 4200);
  let model = new PlayerModel(COLORS[0]);
  model.root.rotation.y = Math.PI; // face the campus
  scene.add(model.root);

const gate = map.points.find((p) => p.name === 'Main Gate')?.at ?? [0, 0];
const [sx, sz] = world.nearestFree(gate[0], gate[1] + 9);
const player = { x: sx, y: 0, z: sz, speed: 0, heading: Math.PI };

const input = new Input(canvas, $('stick'), $('run'), $('jump'), $('top'));
const view = new MapView(map, $<HTMLCanvasElement>('minimap'), $<HTMLCanvasElement>('bigcanvas'), $('bigmap'));
const labels = new Labels(map, $('labels'), ZONES.map((z) => ({ name: ['ইমার্জেন্সি বাটন', 'Emergency button'] as [string, string], at: z.table, y: 1.9 })));
input.onMap = () => view.toggle();
view.onTeleport = (x, z) => {
  if (!net.room) net.put(world.nearestFree(x, z));
  else if (net.inTour) net.send('teleport', [x, z]);
};

const net = new Net(world);
net.put([sx, sz]);
const others = new Others(scene, $('tags'), world);
const wardrobe = new Wardrobe(net, () => net.onChange());
const lobby = new Lobby(net, wardrobe, () => net.put([sx, sz]));
updatesWhen(() => lobby.leisure);
const match = new Match(net, scene, world, () => { if (view.open) view.toggle(); });
const tasks = new Tasks(scene, net, lobby);
const voice = new Voice(net, world), voiceUi = new VoiceUi(voice, net, others);
const sounds = new SoundEvents(net); new SoundUi();
let worn = '', ghost = false;
net.onChange = () => {
  const mine = net.players.get(net.id), color = mine?.color ?? 0, look = mine?.look ?? wardrobe.look;
  if (worn !== `${color},${look}`) { // wear the chosen clothes
    const { position, rotation } = model.root, next = new PlayerModel(COLORS[color], look);
    next.root.position.copy(position); next.root.rotation.copy(rotation);
    scene.remove(model.root); model.dispose();
    scene.add((model = next).root);
    worn = `${color},${look}`; ghost = false;
  }
  if (ghost !== !net.alive) model.ghost(ghost = !net.alive);
  // From above everyone could be watched, so only ghosts may look down during a game.
  const noTop = net.inGame && net.alive;
  $('top').hidden = noTop; input.canTop = !noTop;
  if (noTop && input.topView) input.toggleTop();
  if (net.room) others.receive(net.players, net.id, net.role?.mates); else others.clear();
  $('bigmap-text').textContent = !net.room || net.inTour ? tr('যেখানে যেতে চাও, ম্যাপে ক্লিক করো', 'Click where you want to go') : tr('ক্যাম্পাসের ম্যাপ', 'Map of the campus');
  lobby.draw();
  match.receive();
  sounds.receive();
};
net.onSnap = (heading) => {
  player.heading = heading; model.root.rotation.y = heading;
  input.yaw = heading + Math.PI; // look the same way
};

onLang(() => net.onChange());
net.onChange(); // the saved character

function resize() {
  const w = Math.max(1, Math.round(canvas.clientWidth || visualViewport?.width || innerWidth));
  const h = Math.max(1, Math.round(canvas.clientHeight || visualViewport?.height || innerHeight));
  const pr = Math.min(devicePixelRatio, touch ? 1.5 : 2);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  postFx.resize(w, h, pr);
  camera.aspect = w / h;
  // Sync vertical FOV to the screen's aspect ratio so tall portrait and wide landscape phones stay well framed.
  camera.fov = camera.aspect >= 1
    ? (camera.aspect > 1.9 ? 56 : 60)
    : THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(0.55 / camera.aspect)), 62, 84);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 120));
visualViewport?.addEventListener('resize', resize);
resize();

// Nothing that casts a shadow moves (the player has a round one), so the shadow map is only redrawn
// when the player has walked some way from the spot it was made for.
const sun = scene.getObjectByName('sun') as THREE.DirectionalLight;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048); // size and reach are the same on phones, or the ground is lit differently there
sun.shadow.radius = 4.0;
sun.shadow.blurSamples = touch ? 8 : 16;
const shadowAt = { x: Infinity, z: Infinity, top: false };
function updateShadow(x: number, z: number, top: boolean) {
  if (top !== shadowAt.top) scene.traverse((o) => { if (o instanceof THREE.LineSegments) o.visible = !top; }); // wires hide the roads from above
  if (top === shadowAt.top && (top || Math.hypot(x - shadowAt.x, z - shadowAt.z) < 12)) return;
  Object.assign(shadowAt, { x, z, top });
  const c = sun.shadow.camera, reach = top ? 560 : 95, { minX, maxX, minZ, maxZ } = map.bounds;
  if (top) { x = (minX + maxX) / 2; z = (minZ + maxZ) / 2; } else { // look mostly at what is in front of the camera's usual reach
    const texel = (reach * 2) / sun.shadow.mapSize.x; x = Math.round(x / texel) * texel; z = Math.round(z / texel) * texel;
  }
  sun.target.position.set(x, 0, z);
  sun.position.set(x, 0, z).addScaledVector(SUN, reach * 1.6);
  Object.assign(c, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 3.4 });
  c.updateProjectionMatrix();
  sun.shadow.bias = top ? -0.002 : -0.0006; sun.shadow.normalBias = top ? 0.4 : 0.09;
  renderer.shadowMap.needsUpdate = true;
}

separateGlow(scene); // everything that glows is in the scene by now, and nothing has been drawn yet

let boom = input.distance, eyeY = 1.7;
function updateTopCamera() {
  const { minX, maxX, minZ, maxZ } = map.bounds, t = input.topZoom;
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const full = Math.max((maxZ - minZ) / 2 / half, (maxX - minX) / 2 / half / camera.aspect);
  // Whole campus when zoomed out, the player when zoomed in.
  camera.position.set(THREE.MathUtils.lerp(player.x, (minX + maxX) / 2, t), full * t, THREE.MathUtils.lerp(player.z, (minZ + maxZ) / 2, t));
  camera.rotation.set(-Math.PI / 2, 0, 0);
  model.root.visible = true;
}

function updateCamera(dt: number) {
  scene.fog = input.topView ? null : fog;
  camera.far = input.topView ? 2500 : 700;
  camera.near = input.topView ? 5 : 0.2;
  camera.updateProjectionMatrix();
  model.root.scale.setScalar(input.topView ? 1 + 5 * input.topZoom : 1);
  if (input.topView) { updateTopCamera(); return; }
  const { yaw, pitch } = input;
  const aspectBoost = camera.aspect < 0.75 ? Math.min(1.25, 0.75 / camera.aspect) : 1;
  const distance = Math.min(input.distance * aspectBoost, net.inGame && net.alive ? 10 : 40); // no spying from high up during a game
  eyeY = THREE.MathUtils.damp(eyeY, 1.7 + player.y, 10, dt); // follows a jump softly
  const eye: [number, number, number] = [player.x, eyeY, player.z];
  const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const want: [number, number, number] = [eye[0] + dir[0] * distance, eye[1] + dir[1] * distance, eye[2] + dir[2] * distance];
  const clear = world.clearFraction(eye, want);
  const target = clear < 1 ? Math.max(0.5, clear * distance - 0.4) : distance;
  boom = target < boom ? target : THREE.MathUtils.damp(boom, target, 6, dt); // in at once, out slowly
  camera.position.set(eye[0] + dir[0] * boom, Math.max(0.4, eye[1] + dir[1] * boom), eye[2] + dir[2] * boom);
  camera.lookAt(eye[0], eye[1], eye[2]);
  model.root.visible = boom > 1.1;
}

function updateInfo() {
  let best = 40, near = null as (typeof map.buildings)[number] | null;
  for (const b of map.buildings) {
    b.outer.forEach((a, i) => {
      const d = distToSegment(player.x, player.z, a, b.outer[(i + 1) % b.outer.length]);
      if (d < best) { best = d; near = b; }
    });
  }
  const b = near as (typeof map.buildings)[number] | null;
  const area = map.areas.find((a) => a.name && pointInRing(player.x, player.z, a.ring));
  const road = map.roads.find((r) => r.name && r.points.some((p, i) => i > 0 && distToSegment(player.x, player.z, r.points[i - 1], p) < r.width));
  $('near').textContent = placeName(area?.name ?? road?.name ?? '') || tr('পবিপ্রবি ক্যাম্পাস', 'PSTU Campus');
  $('detail').textContent = b
    ? `${tr('কাছের ভবন', 'Nearest building')}: ${placeName(b.name) || tr('নাম নেই', 'no name')}${b.levelsKnown ? ` · ${num(b.levels)} ${tr('তলা', b.levels === 1 ? 'floor' : 'floors')}` : ''}${import.meta.env.DEV ? ` · ${b.id}` : ''}`
    : tr('কাছে কোনো ভবন নেই', 'No building nearby');
}

env.prepare = () => postFx.compile(renderer, scene, camera);
await env.prepare(); // all shaders at the same time; otherwise the first picture makes them one by one

let last = performance.now(), slow = 0, frames = 0, warmed = 0;
renderer.setAnimationLoop((now) => {
  const real = (now - last) / 1000;
  const dt = Math.min(real, 0.1);
  last = now;

  input.enabled = lobby.walking && !view.open && !tasks.busy;
  const [dx, dz] = input.direction(), [x, y, z] = net.move(dt, input);
  const actual = dt ? Math.hypot(x - player.x, z - player.z) / dt : 0;
  player.speed = THREE.MathUtils.damp(player.speed, actual, 15, dt);
  if (dx || dz) player.heading = Math.atan2(dx, dz);
  player.x = x; player.y = y; player.z = z;

  model.root.position.set(x, y, z);
  const air = y - world.floorAt(x, z, y);
  model.update(dt, player.speed, player.heading, air);
  updateCamera(dt);
  camera.updateMatrixWorld();
  others.update(dt, camera, x, z, input.topView ? model.root.scale.x : 1, input.topView, !net.alive);
  match.update(dt);
  tasks.update(dt);
  sounds.update(dt, player.speed, air, !lobby.walking, [...voice.talking()].some((id) => id !== net.id));
  voice.update(input.topView ? 0 : input.yaw); voiceUi.update();
  view.marks = tasks.todo; view.zone = net.inGame ? net.zone ?? null : null;
  view.peers = net.inTour
    ? [...net.players.entries()]
        .filter(([id, p]) => id !== net.id && p.online)
        .map(([, p]) => ({ name: p.name, x: p.x, z: p.z, heading: p.heading, color: COLORS[p.color] ?? 0x22d3ee }))
    : [];
  fence.update(view.zone?.rect ?? null, x, z, input.topView);
  clock.value += dt;
  sky.position.copy(camera.position); sky.visible = !input.topView;
  env.update(camera, input.topView);
  trees.update(x, z, input.topView);
  grass.update(x, z, input.topView);
  pondGrass.update(x, z, input.topView);
  updateShadow(x, z, input.topView);
  labels.update(camera, x, z, input.topView);
  wardrobe.update(renderer);
  view.update(x, z, model.root.rotation.y);
  waterRefl?.update(renderer, scene, camera, input.topView);
  postFx.render();

  // Reveal the page only after 2 full GPU frames (shaders + shadow map + portrait warmed up) for a smooth fade-in.
  if (warmed < 2 && ++warmed === 2) {
    document.body.classList.add('loaded');
    const loader = document.getElementById('loader');
    if (loader) {
      loader.classList.add('done');
      setTimeout(() => { loader.remove(); document.getElementById('boot')?.remove(); }, 500);
    }
  }

  frames++; slow += real;
  if (slow > 0.5) {
    const { calls, triangles } = renderer.info.render;
    $('stats').textContent = `${Math.round(frames / slow)} FPS · ${calls} draw · ${Math.round(triangles / 1000)}k tri ·`;
    frames = 0; slow = 0;
    updateInfo();
  }
});

// Browsers stop drawing in a tab that is not in view; the voices must go on.
setInterval(() => { if (performance.now() - last > 250) voice.update(input.yaw); }, 300);

if (import.meta.env.DEV || import.meta.env.VITE_TEST) Object.assign(window, { game: { player, input, world, renderer, camera, map, trees, net, others, lobby, match, tasks, voice, sound, env } });
}

void boot();
