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
import { Labels, PlaceName } from './labels.ts';
import { Turf } from './turf.ts';
import { PondGrass } from './pond-grass.ts';
import { clock, createSky, SUN } from './sky.ts';
import { COLORS } from '../../shared/game.ts';
import { Net } from './net.ts';
import { inSun, Others } from './others.ts';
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
import { onLang, placeName, tr } from './lang.ts';
import { Wardrobe } from './wardrobe.ts';
import { WaterReflection } from './water-reflection.ts';
import { PostFx } from './postfx.ts';
import { initSceneHdri, separateGlow } from './pbr.ts';
import { inTunnel } from '../../shared/tunnel.ts';
import { joinNear, splitWide, Tiny } from './split.ts';
import { Environment, type TimeMode, type WeatherMode } from './environment.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

async function boot() {
  // Yield a frame so the GPU-animated splash loader paints immediately before heavy world construction.
  await nextFrame();
  const canvas = $<HTMLCanvasElement>('game');
  const touch = matchMedia('(pointer: coarse)').matches;
  // No antialias: the scene is drawn into a buffer of postfx.ts, and only a flat picture of it ever comes here.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.info.autoReset = false; // counts all that is drawn for one picture, not only the last pass
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // asking for errors makes the browser wait for each shader
  renderer.toneMappingExposure = 1.04;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.2, 700);
  const world = new CollisionWorld(map);
  await nextFrame();
  const scene = buildScene(map, renderer.capabilities.getMaxAnisotropy(), world.roads);
  initSceneHdri(renderer, scene);
  const sky = createSky(touch);
  const tables = ZONES.map((z) => createMeetingTable(z.table));
  scene.add(sky, ...tables);
  const fence = new ZoneFence(scene);
  const waterMesh = scene.getObjectByName('campus-water') as THREE.Mesh | undefined;
  const waterRefl = waterMesh ? new WaterReflection(waterMesh, touch) : null;
  if (waterMesh && waterRefl) {
    for (const m of [waterMesh, scene.getObjectByName('drain-water') as THREE.Mesh | undefined]) {
      if (!m) continue;
      const u = (m.material as THREE.ShaderMaterial).uniforms;
      u.tReflect.value = waterRefl.target.texture;
      u.tReflectMatrix.value = waterRefl.textureMatrix;
      u.hasReflect = waterRefl.hasReflection;
    }
  }
  const postFx = new PostFx(renderer, scene, camera, touch);
  const env = new Environment(scene, renderer, sky, touch, (m) => postFx.setMode(m));
  const timeSel = $<HTMLSelectElement>('env-time'), weatherSel = $<HTMLSelectElement>('env-weather');
  if (timeSel) { timeSel.value = env.timeMode; timeSel.onchange = () => env.setTimeMode(timeSel.value as TimeMode); }
  if (weatherSel) { weatherSel.value = env.weatherMode; weatherSel.onchange = () => env.setWeatherMode(weatherSel.value as WeatherMode); }
  await nextFrame();
  const trees = new Trees(scene, world.trees, touch ? 75 : 220); // full detail across campus sightlines (no LOD popping)
  const pondGrass = new PondGrass(scene, map, world, touch ? 100 : 280);
  const turf = new Turf(scene, map, world, touch); camera.layers.enable(1);
  joinNear(scene); splitWide(scene); // after the turf, which looks at everything that was built
  const tiny = new Tiny(scene);
  scene.matrixWorldAutoUpdate = false; // once in every frame, not once for the mirror and once more for the picture
  let model = new PlayerModel(COLORS[0]);
  model.root.rotation.y = Math.PI; // face the campus
  scene.add(model.root);

const gate = map.points.find((p) => p.name === 'Main Gate')?.at ?? [0, 0];
const [sx, sz] = world.nearestFree(gate[0], gate[1] + 9);
const player = { x: sx, y: 0, z: sz, speed: 0, heading: Math.PI };

const input = new Input(canvas, $('stick'), $('run'), $('jump'), $('lock-hint'));
const view = new MapView(map, $<HTMLCanvasElement>('minimap'), $<HTMLCanvasElement>('bigcanvas'), $('bigmap'));
const labels = new Labels($('labels'), ZONES.map((z) => ({ name: ['ইমার্জেন্সি বাটন', 'Emergency button'] as [string, string], at: z.table, y: 1.9 })));
input.onMap = () => { if (!paused) view.toggle(); };
let paused = false, pauseToOptions = false;
const setPaused = (on: boolean) => {
  paused = on;
  if (!on) pauseToOptions = false;
  $('pause-panel').hidden = !on;
  if (on) {
    $('pause-leave').textContent = net.room ? tr('রুম ছাড়ো', 'Leave room') : tr('হোমপেজ', 'Homepage');
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
};
input.onUnlock = () => {
  const uiOpen = view.open || tasks.busy || !$('options-panel').hidden || !$('sound-panel').hidden || !$('voice-panel').hidden;
  if (!paused && !uiOpen && lobby.walking && (net.exploring || net.state?.phase === 'playing')) setPaused(true);
};
$('pause-resume').addEventListener('click', () => { setPaused(false); input.enabled = true; input.mouseLook(true, 0); input.lock(); });
$('pause-options').addEventListener('click', () => {
  pauseToOptions = true;
  $('pause-panel').hidden = true; // stay paused while Settings is open
  if (net.room && !net.inTour) $('voice-more').click();
  else $('options-solo').click();
});
$('pause-leave').addEventListener('click', () => { setPaused(false); $('leave').click(); });
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || e.repeat) return;
  const uiOpen = view.open || tasks.busy || !$('options-panel').hidden || !$('sound-panel').hidden || !$('voice-panel').hidden;
  if (uiOpen) return; // let the open panel's own Esc handler close it first
  if (paused) { setPaused(false); return; }
  if (!lobby.walking || !(net.exploring || net.state?.phase === 'playing')) return;
  setPaused(true);
}, true); // capture before SoundUi/MapView so we can see whether a modal was already open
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
const tasks = new Tasks(scene, net);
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
  // Task stands, tables and the keys for them are only there while a game is played.
  if (tables[0].visible !== net.props) { for (const t of tables) t.visible = net.props; renderer.shadowMap.needsUpdate = true; }
  document.body.classList.toggle('in-game', net.props);
  view.travel = net.exploring;
  if (net.room) others.receive(net.players, net.id, net.role?.mates); else others.clear();
  $('bigmap-text').textContent = net.exploring ? tr('যেখানে যেতে চাও সেখানে চাপো', 'Tap where you want to go') : tr('ক্যাম্পাসের ম্যাপ', 'Map of the campus');
  lobby.draw();
  match.receive();
  sounds.receive();
};
net.onSnap = (heading) => {
  player.heading = heading; model.root.rotation.y = heading;
  input.yaw = heading + Math.PI; // look the same way
};

view.nameAt = nameAt;
const sense = $<HTMLInputElement>('camera-sense');
sense.value = String(Math.round(input.sense * 100)); sense.oninput = () => input.setSense(Number(sense.value) / 100); sense.onchange = () => sense.blur();

onLang(() => net.onChange());
net.onChange(); // the saved character

let baseFov = 60, resized = true;
function resize() {
  const w = Math.max(1, Math.round(canvas.clientWidth || visualViewport?.width || innerWidth));
  const h = Math.max(1, Math.round(canvas.clientHeight || visualViewport?.height || innerHeight));
  const pr = Math.min(devicePixelRatio, touch ? 1.5 : 2);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  postFx.resize(w, h, pr);
  camera.aspect = w / h;
  // Sync vertical FOV to the screen's aspect ratio so tall portrait and wide landscape phones stay well framed.
  camera.fov = baseFov = camera.aspect >= 1
    ? (camera.aspect > 1.9 ? 56 : 60)
    : THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(0.55 / camera.aspect)), 62, 84);
  camera.updateProjectionMatrix();
  resized = true;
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
sun.shadow.mapSize.setScalar(2048); // fast crisp shadows
sun.shadow.radius = 1.4;
sun.shadow.blurSamples = touch ? 8 : 12;
const shadowAt = { x: Infinity, z: Infinity };
function updateShadow(x: number, z: number) {
  if (!env.sunMoved && Math.hypot(x - shadowAt.x, z - shadowAt.z) < 12) return;
  env.sunMoved = false;
  Object.assign(shadowAt, { x, z });
  const c = sun.shadow.camera, reach = 95, texel = (reach * 2) / sun.shadow.mapSize.x;
  x = Math.round(x / texel) * texel; z = Math.round(z / texel) * texel; // edges of shadows stay where they are
  sun.target.position.set(x, 0, z);
  sun.position.set(x, 0, z).addScaledVector(SUN, reach * 1.8);
  Object.assign(c, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 3.8 });
  c.updateProjectionMatrix();
  sun.shadow.bias = -0.00025; sun.shadow.normalBias = 0.05;
  renderer.shadowMap.needsUpdate = true;
}

separateGlow(scene); // everything that glows is in the scene by now, and nothing has been drawn yet

let sunLook = 0, sunny = true;
const FOV_RUN = 7, SHOULDER = 0.36;
let boom = input.distance, eyeY = 1.32, reachOut = input.distance, sprint = 0;
function updateCamera(dt: number) {
  // Over the shoulder, as in other third-person games: the camera looks past the player, straight ahead.
  const { yaw, pitch } = input;
  const aspectBoost = camera.aspect < 0.75 ? Math.min(1.25, 0.75 / camera.aspect) : 1;
  reachOut = THREE.MathUtils.damp(reachOut, Math.min(input.distance * aspectBoost, net.inGame && net.alive ? 10 : 40), 12, dt); // no spying from high up during a game
  eyeY = THREE.MathUtils.damp(eyeY, 1.32 + player.y, 10, dt); // follows a jump softly
  const side = SHOULDER * Math.min(1, reachOut / 4), right: [number, number] = [Math.cos(yaw), -Math.sin(yaw)];
  const body: [number, number, number] = [player.x, eyeY, player.z], over: [number, number, number] = [player.x + right[0] * side, eyeY, player.z + right[1] * side];
  const pass = world.clearFraction(body, over); // a wall right beside the player
  const eye: [number, number, number] = [player.x + right[0] * side * pass * 0.9, eyeY, player.z + right[1] * side * pass * 0.9];
  const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const clear = world.clearFraction(eye, [eye[0] + dir[0] * reachOut, eye[1] + dir[1] * reachOut, eye[2] + dir[2] * reachOut]);
  const target = clear < 1 ? Math.max(0.5, clear * reachOut - 0.4) : reachOut;
  boom = target < boom ? target : THREE.MathUtils.damp(boom, target, 6, dt); // in at once, out slowly
  if (inTunnel(player.x, player.z) && dir[1] > 0) boom = Math.min(boom, (6.8 - player.y) / dir[1]); // stays under the leaves
  camera.position.set(eye[0] + dir[0] * boom, Math.max(0.35, eye[1] + dir[1] * boom), eye[2] + dir[2] * boom);
  camera.lookAt(camera.position.x - dir[0], camera.position.y - dir[1], camera.position.z - dir[2]);
  // A little wider while running: it feels faster
  sprint = THREE.MathUtils.damp(sprint, player.speed > 6.5 ? 1 : 0, 5, dt);
  if (Math.abs(camera.fov - (baseFov + sprint * FOV_RUN)) > 0.02) { camera.fov = baseFov + sprint * FOV_RUN; camera.updateProjectionMatrix(); }
  model.root.visible = boom > 1.1;
}

/** What a place on the map is called: the building, field or road there, or the nearest building. */
function nameAt(x: number, z: number): string {
  const inside = map.buildings.find((b) => b.name && pointInRing(x, z, b.outer)) ?? map.water.find((w) => w.name && pointInRing(x, z, w.ring)) ?? map.areas.find((a) => a.name && pointInRing(x, z, a.ring));
  if (inside) return placeName(inside.name!);
  const road = map.roads.find((r) => r.name && r.points.some((p, i) => i > 0 && distToSegment(x, z, r.points[i - 1], p) < r.width));
  if (road) return placeName(road.name!);
  const near = map.buildings.filter((b) => b.name).map((b) => ({ b, d: Math.hypot(b.center[0] - x, b.center[1] - z) })).sort((a, b) => a.d - b.d)[0];
  return near && near.d < 90 ? tr(`${placeName(near.b.name)}-এর কাছে`, `Near ${placeName(near.b.name)}`) : tr('পবিপ্রবি ক্যাম্পাস', 'PSTU Campus');
}

const place = new PlaceName($('place'));
/** Where the player is: in a field or at a pond, else at the building in front of them, else on a road. */
function updatePlace() {
  if (!lobby.walking || lobby.leisure === 'free') { place.forget(); return; }
  const { x, z } = player, edge = (ring: [number, number][]) => Math.min(...ring.map((a, i) => distToSegment(x, z, a, ring[(i + 1) % ring.length])));
  const near = map.buildings.filter((b) => b.name && Math.hypot(b.center[0] - x, b.center[1] - z) < 90).map((b) => ({ b, d: edge(b.outer) })).sort((a, b) => a.d - b.d)[0];
  const gate = map.points.find((p) => p.kind !== 'place' && Math.hypot(p.at[0] - x, p.at[1] - z) < 12), pond = map.water.find((w) => w.name && edge(w.ring) < 5);
  const field = map.areas.find((a) => a.name && pointInRing(x, z, a.ring)), road = map.roads.find((r) => r.name && r.points.some((p, i) => i > 0 && distToSegment(x, z, r.points[i - 1], p) < r.width));
  if (import.meta.env.DEV) $('stats').textContent += ` · ${near?.b.id ?? ''}`; // for map-overrides.json
  place.at(placeName((gate?.name ?? (near && near.d < 12 ? near.b.name : undefined) ?? field?.name ?? pond?.name ?? road?.name) || ''));
}

env.prepare = () => postFx.compile(renderer, scene, camera);
await env.prepare(); // all shaders at the same time; otherwise the first picture makes them one by one

let last = performance.now(), slow = 0, frames = 0, warmed = 0;
if (new URLSearchParams(location.search).has('fps')) $('stats').style.display = 'block'; // phones hide it
renderer.setAnimationLoop((now) => {
  // Phones with a screen of 120 Hz or more draw every second time: they stay cool, and so do not slow down later.
  if (touch && now - last < 10) return;
  const real = (now - last) / 1000;
  const dt = Math.min(real, 0.1);
  last = now;

  const uiOpen = !$('options-panel').hidden || !$('sound-panel').hidden || !$('voice-panel').hidden;
  if (pauseToOptions && !uiOpen) { pauseToOptions = false; if (paused) $('pause-panel').hidden = false; } // return to pause menu after closing Settings
  if (paused && (!lobby.walking || !(net.exploring || net.state?.phase === 'playing'))) setPaused(false);
  input.enabled = lobby.walking && !view.open && !tasks.busy && !paused && !uiOpen;
  if (document.body.classList.contains('busy') === input.enabled) document.body.classList.toggle('busy', !input.enabled); // hides the stick
  input.mouseLook(input.enabled && (net.exploring || net.state?.phase === 'playing'), dt);
  if ((paused || uiOpen) && !net.room) {
    // Keep solo world/movement frozen while still redrawing if Settings changed time/weather
    if (env.sunMoved) { updateShadow(player.x, player.z); postFx.render(); }
    return;
  }
  const [dx, dz] = input.direction(), [x, y, z] = net.move(dt, input);
  const actual = dt ? Math.hypot(x - player.x, z - player.z) / dt : 0;
  player.speed = THREE.MathUtils.damp(player.speed, actual, 15, dt);
  if (dx || dz) player.heading = Math.atan2(dx, dz);
  player.x = x; player.y = y; player.z = z;

  model.root.position.set(x, y, z);
  const air = y - world.floorAt(x, z, y);
  model.update(dt, player.speed, player.heading, air);
  if ((sunLook -= dt) <= 0) { sunLook = 0.2; sunny = inSun(world, x, y, z); }
  model.sunlit(sunny, dt);
  updateCamera(dt);
  camera.updateMatrixWorld();
  others.update(dt, camera, x, z, !net.alive);
  match.update(dt);
  tasks.update(dt);
  sounds.update(dt, player.speed, air, !lobby.walking, [...voice.talking()].some((id) => id !== net.id));
  voice.update(input.yaw); voiceUi.update();
  view.marks = tasks.todo; view.zone = net.inGame ? net.zone ?? null : null;
  view.peers = net.inTour
    ? [...net.players.entries()]
        .filter(([id, p]) => id !== net.id && p.online)
        .map(([, p]) => ({ name: p.name, x: p.x, z: p.z, heading: p.heading, color: COLORS[p.color] ?? 0x22d3ee }))
    : [];
  fence.update(view.zone?.rect ?? null, x, z);
  clock.value += dt;
  sky.position.copy(camera.position);
  env.update(camera);
  trees.update(x, z);
  turf.update(x, z);
  pondGrass.update(x, z);
  updateShadow(x, z);
  labels.update(camera, x, z, net.props);
  view.update(x, z, model.root.rotation.y, input.yaw + Math.PI);
  // The open map covers nearly everything: the picture behind it stands still, unless the screen was turned.
  if (!view.open || resized || warmed < 2) {
    resized = false;
    renderer.info.reset();
    wardrobe.update(renderer);
    scene.updateMatrixWorld();
    const all = renderer.shadowMap.needsUpdate; // the shadows are drawn with everything, and kept for a while
    tiny.hide(camera.position, all || !touch ? 0 : 0.012); // keep all buildings & details visible on desktop (zero pop-in)
    waterRefl?.update(renderer, scene, camera);
    tiny.hide(camera.position, all || !touch ? 0 : 0.0022);
    postFx.render();
  }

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
    $('stats').textContent = `${Math.round(frames / slow)} FPS · ${calls} draw · ${Math.round(triangles / 1000)}k tri`;
    frames = 0; slow = 0;
    updatePlace();
  }
});

// Browsers stop drawing in a tab that is not in view; the voices must go on.
setInterval(() => { if (performance.now() - last > 250) voice.update(input.yaw); }, 300);

if (import.meta.env.DEV || import.meta.env.VITE_TEST) Object.assign(window, { game: { input, world, renderer, camera, map, view, player, trees, net, others, lobby, match, tasks, voice, sound, env, tiny } });
}

void boot();
