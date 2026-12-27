import './style.css';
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
import { Environment, type TimeMode, type WeatherMode } from './environment.ts';
import { QualityManager, type QualityMode, type QualityPreset } from './quality.ts';
import { setEnvMapEnabled } from './pbr.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

async function boot() {
  // Yield a frame so the GPU-animated splash loader paints immediately before world construction.
  await nextFrame();
  const canvas = $<HTMLCanvasElement>('game');
  const touch = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !touch, // mobile high-DPI doesn't need expensive MSAA
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;

  const quality = new QualityManager(renderer.getContext(), touch);
  const initPreset = quality.active;
  setEnvMapEnabled(initPreset.tier !== 'low');
  const aniso = Math.min(initPreset.maxAniso, renderer.capabilities.getMaxAnisotropy());

  const camera = new THREE.PerspectiveCamera(60, 1, 0.2, initPreset.cameraFar);
  const world = new CollisionWorld(map);
  await nextFrame();

  const scene = await buildScene(map, aniso, initPreset.texSize);
  const fog = scene.fog;
  const sky = createSky(touch || initPreset.tier === 'low');
  scene.add(sky, ...ZONES.map((z) => createMeetingTable(z.table)));
  const fence = new ZoneFence(scene);

  const waterMesh = scene.getObjectByName('campus-water') as THREE.Mesh | undefined;
  const waterRefl = waterMesh ? new WaterReflection(waterMesh, map, initPreset.waterReflectSize) : null;
  if (waterMesh && waterRefl) {
    waterRefl.setConfig(initPreset.waterReflect, initPreset.waterReflectSize, initPreset.waterReflectCadence);
    const u = (waterMesh.material as THREE.ShaderMaterial).uniforms;
    u.tReflect.value = waterRefl.target.texture;
    u.tReflectMatrix.value = waterRefl.textureMatrix;
    u.hasReflect = waterRefl.hasReflection;
  }

  const sun = scene.getObjectByName('sun') as THREE.DirectionalLight;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const shadowAt = { x: Infinity, z: Infinity, top: false };
  let envRef: Environment | null = null;

  function syncShadowState() {
    const p = quality.active;
    const isNight = envRef?.activeTime === 'night';
    // Keep renderer.shadowMap.enabled & sun.castShadow constant for the tier (never recompile shaders on Day/Night!)
    renderer.shadowMap.enabled = p.shadows;
    sun.castShadow = p.shadows;
    sun.shadow.intensity = isNight && !p.shadowAtNight ? 0 : 1;
    if (p.shadows) {
      if (sun.shadow.mapSize.x !== p.shadowSize) {
        sun.shadow.mapSize.setScalar(p.shadowSize);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      sun.shadow.radius = p.shadowRadius;
      sun.shadow.blurSamples = p.shadowBlur;
      shadowAt.x = Infinity;
      if (!isNight || p.shadowAtNight) renderer.shadowMap.needsUpdate = true;
    }
  }

  const postFx = new PostFx(renderer, scene, camera, initPreset.bloomAtNight);
  const env = new Environment(
    scene,
    renderer,
    sky,
    initPreset.maxPointLights,
    initPreset.precipCount,
    initPreset.bloomAtNight,
    (m) => {
      postFx.setMode(m);
      syncShadowState();
    },
  );
  envRef = env;
  const timeSel = $<HTMLSelectElement>('env-time');
  const weatherSel = $<HTMLSelectElement>('env-weather');
  const qualitySel = $<HTMLSelectElement>('env-quality');
  if (timeSel) { timeSel.value = env.timeMode; timeSel.onchange = () => { env.setTimeMode(timeSel.value as TimeMode); timeSel.blur(); }; }
  if (weatherSel) { weatherSel.value = env.weatherMode; weatherSel.onchange = () => { env.setWeatherMode(weatherSel.value as WeatherMode); weatherSel.blur(); }; }
  if (qualitySel) { qualitySel.value = quality.mode; qualitySel.onchange = () => { quality.setMode(qualitySel.value as QualityMode); qualitySel.blur(); }; }

  await nextFrame();
  const trees = new Trees(scene, world.trees, initPreset.treeNear, initPreset.treeFar);
  const grass = new Grass(scene, map, world, touch ? 1225 : 2025, initPreset.grassCount);
  waterRefl?.ignore(grass.object, ...env.weatherObjects);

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
  const match = new Match(net, scene, world, () => { if (view.open) view.toggle(); });
  const tasks = new Tasks(scene, net, lobby);
  const voice = new Voice(net, world), voiceUi = new VoiceUi(voice, net, others);
  const sounds = new SoundEvents(net); new SoundUi();

  let worn = '', ghost = false;
  net.onChange = () => {
    const mine = net.players.get(net.id), color = mine?.color ?? 0, look = mine?.look ?? wardrobe.look;
    if (worn !== `${color},${look}`) {
      const { position, rotation } = model.root, next = new PlayerModel(COLORS[color], look);
      next.root.position.copy(position); next.root.rotation.copy(rotation);
      scene.remove(model.root); model.dispose();
      scene.add((model = next).root);
      worn = `${color},${look}`; ghost = false;
    }
    if (ghost !== !net.alive) model.ghost(ghost = !net.alive);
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
    input.yaw = heading + Math.PI;
  };

  onLang(() => net.onChange());
  net.onChange();

  let lastTopProj = false;
  let lastCamFar = initPreset.cameraFar;
  function syncProjection(topView: boolean) {
    const targetFar = topView ? 2500 : quality.active.cameraFar;
    const targetNear = topView ? 5 : 0.25;
    if (topView !== lastTopProj || targetFar !== lastCamFar) {
      lastTopProj = topView;
      lastCamFar = targetFar;
      camera.far = targetFar;
      camera.near = targetNear;
      camera.updateProjectionMatrix();
    }
  }

  function resize() {
    const w = Math.max(1, Math.round(canvas.clientWidth || visualViewport?.width || innerWidth));
    const h = Math.max(1, Math.round(canvas.clientHeight || visualViewport?.height || innerHeight));
    const pr = quality.effectivePixelRatio(touch);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    postFx.resize(w, h, pr);
    camera.aspect = w / h;
    camera.fov = camera.aspect >= 1
      ? (camera.aspect > 1.9 ? 56 : 60)
      : THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(0.55 / camera.aspect)), 62, 84);
    camera.updateProjectionMatrix();
  }

  function applyQuality(p: QualityPreset) {
    syncShadowState();
    postFx.setEnabled(p.bloomAtNight);
    waterRefl?.setConfig(p.waterReflect, p.waterReflectSize, p.waterReflectCadence);
    env.setQuality(p.maxPointLights, p.precipCount, p.bloomAtNight);
    trees.setDistances(p.treeNear, p.treeFar);
    grass.setCount(p.grassCount);
    syncProjection(input.topView);
    resize();
  }

  quality.onChange(applyQuality);
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 120));
  visualViewport?.addEventListener('resize', resize);
  syncShadowState();
  resize();

  function updateShadow(x: number, z: number, top: boolean) {
    if (top !== shadowAt.top) scene.traverse((o) => { if (o instanceof THREE.LineSegments) o.visible = !top; });
    if (!sun.castShadow || (env.activeTime === 'night' && !quality.active.shadowAtNight)) { shadowAt.top = top; return; }
    if (top === shadowAt.top && (top || Math.hypot(x - shadowAt.x, z - shadowAt.z) < 16)) return;
    Object.assign(shadowAt, { x, z, top });
    const c = sun.shadow.camera, reach = top ? 560 : quality.active.tier === 'high' ? 88 : 62, { minX, maxX, minZ, maxZ } = map.bounds;
    if (top) { x = (minX + maxX) / 2; z = (minZ + maxZ) / 2; } else {
      const texel = (reach * 2) / sun.shadow.mapSize.x;
      x = Math.round(x / texel) * texel; z = Math.round(z / texel) * texel;
    }
    sun.target.position.set(x, 0, z);
    sun.position.set(x, 0, z).addScaledVector(SUN, reach * 1.6);
    Object.assign(c, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 3.4 });
    c.updateProjectionMatrix();
    sun.shadow.bias = top ? -0.002 : -0.0006; sun.shadow.normalBias = top ? 0.4 : 0.09;
    renderer.shadowMap.needsUpdate = true;
  }

  let boom = input.distance, eyeY = 1.7;
  function updateTopCamera() {
    const { minX, maxX, minZ, maxZ } = map.bounds, t = input.topZoom;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const full = Math.max((maxZ - minZ) / 2 / half, (maxX - minX) / 2 / half / camera.aspect);
    camera.position.set(THREE.MathUtils.lerp(player.x, (minX + maxX) / 2, t), full * t, THREE.MathUtils.lerp(player.z, (minZ + maxZ) / 2, t));
    camera.rotation.set(-Math.PI / 2, 0, 0);
    model.root.visible = true;
  }

  function updateCamera(dt: number) {
    scene.fog = input.topView ? null : fog;
    syncProjection(input.topView);
    model.root.scale.setScalar(input.topView ? 1 + 5 * input.topZoom : 1);
    if (input.topView) { updateTopCamera(); return; }
    const { yaw, pitch } = input;
    const aspectBoost = camera.aspect < 0.75 ? Math.min(1.25, 0.75 / camera.aspect) : 1;
    const distance = Math.min(input.distance * aspectBoost, net.inGame && net.alive ? 10 : 40);
    eyeY = THREE.MathUtils.damp(eyeY, 1.7 + player.y, 10, dt);
    const eye: [number, number, number] = [player.x, eyeY, player.z];
    const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const want: [number, number, number] = [eye[0] + dir[0] * distance, eye[1] + dir[1] * distance, eye[2] + dir[2] * distance];
    const clear = world.clearFraction(eye, want);
    const target = clear < 1 ? Math.max(0.5, clear * distance - 0.4) : distance;
    boom = target < boom ? target : THREE.MathUtils.damp(boom, target, 6, dt);
    camera.position.set(eye[0] + dir[0] * boom, Math.max(0.4, eye[1] + dir[1] * boom), eye[2] + dir[2] * boom);
    camera.lookAt(eye[0], eye[1], eye[2]);
    model.root.visible = boom > 1.1;
  }

  function updateInfo() {
    let best = 40, near = null as (typeof map.buildings)[number] | null;
    const px = player.x, pz = player.z;
    for (const b of map.buildings) {
      // Fast center distance reject avoids checking edges of buildings across campus
      if (Math.abs(px - b.center[0]) > 95 || Math.abs(pz - b.center[1]) > 95) continue;
      for (let i = 0; i < b.outer.length; i++) {
        const d = distToSegment(px, pz, b.outer[i], b.outer[(i + 1) % b.outer.length]);
        if (d < best) { best = d; near = b; }
      }
    }
    const area = map.areas.find((a) => a.name && Math.abs(px - a.center[0]) < 150 && Math.abs(pz - a.center[1]) < 150 && pointInRing(px, pz, a.ring));
    const road = map.roads.find((r) => r.name && r.points.some((p, i) => i > 0 && distToSegment(px, pz, r.points[i - 1], p) < r.width));
    $('near').textContent = placeName(area?.name ?? road?.name ?? '') || tr('পবিপ্রবি ক্যাম্পাস', 'PSTU Campus');
    $('detail').textContent = near
      ? `${tr('কাছের ভবন', 'Nearest building')}: ${placeName(near.name) || tr('নাম নেই', 'no name')}${near.levelsKnown ? ` · ${num(near.levels)} ${tr('তলা', near.levels === 1 ? 'floor' : 'floors')}` : ''}${import.meta.env.DEV ? ` · ${near.id}` : ''}`
      : tr('কাছে কোনো ভবন নেই', 'No building nearby');
  }

  let last = performance.now(), slow = 0, frames = 0, fpsWindow = 0, fpsFrames = 0, warmed = 0;
  renderer.setAnimationLoop((now) => {
    const real = (now - last) / 1000;
    const dt = Math.min(real, 0.1);
    last = now;

    // Pause heavy 3D rendering when tab is hidden (saves laptop battery & MacBook thermals!).
    if (document.hidden && warmed >= 2) return;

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
    if (net.inTour) {
      view.peers = [...net.players.entries()]
        .filter(([id, p]) => id !== net.id && p.online)
        .map(([, p]) => ({ name: p.name, x: p.x, z: p.z, heading: p.heading, color: COLORS[p.color] ?? 0x22d3ee }));
    } else if (view.peers.length) {
      view.peers = [];
    }

    fence.update(view.zone?.rect ?? null, x, z, input.topView);
    clock.value += dt;
    sky.position.copy(camera.position); sky.visible = !input.topView;
    env.update(camera, input.topView);
    trees.update(x, z, input.topView);
    grass.update(x, z, input.topView);
    updateShadow(x, z, input.topView);
    labels.update(camera, x, z, input.topView);
    wardrobe.update(renderer);
    view.update(x, z, model.root.rotation.y);
    if (warmed >= 2) waterRefl?.update(renderer, scene, camera, input.topView);
    postFx.render();

    if (warmed < 2 && ++warmed === 2) {
      document.body.classList.add('loaded');
      const loader = document.getElementById('loader');
      if (loader) {
        loader.classList.add('done');
        setTimeout(() => { loader.remove(); document.getElementById('boot')?.remove(); }, 500);
      }
    }

    frames++; slow += real;
    if (warmed >= 2 && real < 0.25) {
      fpsFrames++; fpsWindow += real;
      if (fpsWindow >= 1.5) {
        quality.reportFps(fpsFrames / fpsWindow);
        fpsFrames = 0; fpsWindow = 0;
      }
    }
    if (slow > 0.6) {
      const { calls, triangles } = renderer.info.render;
      $('stats').textContent = `${Math.round(frames / slow)} FPS · ${quality.active.tier.toUpperCase()} · ${calls} draw · ${Math.round(triangles / 1000)}k tri ·`;
      frames = 0; slow = 0;
      updateInfo();
    }
  });

  // Browsers stop drawing in a tab that is not in view; the voices must go on.
  setInterval(() => { if (performance.now() - last > 250) voice.update(input.yaw); }, 300);

  if (import.meta.env.DEV || import.meta.env.VITE_TEST) Object.assign(window, { game: { player, input, world, renderer, camera, map, trees, net, others, lobby, match, tasks, voice, sound, env, quality } });
}

void boot();
