# AI handoff: PSTU IMPOSTER

Read this first if you are an AI (or a person) taking over this project. It describes the state on **28 December 2026** (after commit `28d223c`).
Where this file and the code disagree, trust the code and correct this file.

## 1. What it is

A browser game in the style of Among Us, played on a 3D model of the real campus of Patuakhali Science and Technology
University (PSTU, Dumki, Bangladesh). 8 to 15 players join one room by code, a few are impostors, the rest finish tasks and vote.
It works on phones and computers and has proximity voice chat.

| | |
|---|---|
| Live game | https://pstu-among-us-game-client.vercel.app |
| Game server | https://pstu-among-us-server.onrender.com (free plan: sleeps after 15 quiet minutes, about 1 minute to wake) |
| Repository | https://github.com/shuaibmahmudshazid-ux/PSTU-AMONG-US-GAME, branch `main`, **public** |
| Login | Firebase project `pstu-among-us-game` (Google sign-in only) |

## 2. Working with the owner

- They write **Banglish** (Bangla in Latin letters). Answer in simple Banglish, with short steps they can follow.
- **Ask before every commit and push**, and say what the push will do. They sometimes commit and push themselves, so run
  `git fetch` and `git status` before you assume anything.
- Their fixed rule: **no online game may start with fewer than 8 players.** Never add a mode or shortcut that does.
- The game speaks Bangla first, with English as a choice. Every visible text needs both.
- The owner must do these themselves: sign in to Google, Firebase, Vercel or Render, and enter passwords or codes.
- Say plainly what was tested and what was not. Headless browser checks are not a test on a real phone.

## 3. Technology

| Part | Uses |
|---|---|
| Page (`client/`) | Vite 8, TypeScript 7, three.js 0.188, plain DOM and CSS (no React) |
| Server (`server/`) | Node 26 (24 or newer) running TypeScript directly, Colyseus 0.18 rooms over WebSocket, `jose` to check logins |
| Voice | WebRTC directly between browsers; the server only introduces them. RNNoise removes background noise |
| Common code (`shared/`) | Imported by both sides, so movement and rules are identical |
| Hosting | Vercel (page), Render (server) |

There is **no database**. Rooms live in the memory of one server process; a restart ends all games. Never run two instances.

## 4. Running it

Two terminals (PowerShell):

```powershell
cd "E:\Among Us PSTU\server"; npm install; npm run dev
```
```powershell
cd "E:\Among Us PSTU\client"; npm install; npm run dev
```

Open http://localhost:5173. The server listens on 2567. Both reload when files change.

Settings are in `server/.env` and `client/.env` (not in git; copy from the `.env.example` files next to them).

| Variable | Where | Meaning |
|---|---|---|
| `VITE_SERVER_URL` | client build | Address of the game server. Empty = same host, port 2567. **Required on Vercel** |
| `VITE_LOGIN` | client build | `off` hides the login. Local use only; a Vercel build refuses it |
| `LOGIN` | server | `off` lets anybody in. Local use only; the server refuses to start with it on Render |
| `PORT` | server | Default 2567 |
| `VOICE_STUN`, `VOICE_TURN`, `VOICE_TURN_SECRET`, `VOICE_TURN_USER`, `VOICE_TURN_PASSWORD`, `VOICE_RELAY` | server | Voice across difficult networks, see `VOICE-CHAT.md` |
| `HASTE`, `ZONE`, `TASKS`, `TASK_POOL`, `LAG`, `LOGIN_KEYS_URL`, `VITE_TEST` | tests | Faster clocks, fixed zone, fewer tasks, slow network, stand-in login keys, `window.game` in a build |

**Trying the game alone:** set `LOGIN=off` and `VITE_LOGIN=off`, restart both, create a room, then
`cd server; npm run fake -- ABCD 7` fills room `ABCD` with 7 walking bots.

In a dev build `window.game` gives the console access to `player, input, world, net, lobby, match, tasks, voice, sound, ...`.

## 5. Tests

Run what your change touches; before a push run at least the builds and the matching tests.

| Command | Checks |
|---|---|
| `cd client; npm run build` | Types and build of the page |
| `cd server; npm run check` | Types of the server |
| `npm test` (in `server`) | Rooms, start rules, reconnecting, movement (port 2599) |
| `npm run test:physics` | Movement without a server |
| `npm run test:roles` | A whole impostor game (2598) |
| `npm run test:tasks` | Tasks (2597) |
| `npm run test:login` | Forged, old and foreign logins; one account per room (2594) |
| `npm run test:voice` | Who may hear whom (2596) |
| `npm run test:voice:browser` | Real voice between headless Chrome pages, about 1 minute (2595, 5195) |
| `node tools/check-map.mjs` | Nobody gets stuck; every building can be reached |
| `node tools/solids.mjs --check` | Nobody can walk into anything that looks solid (headless Chrome) |

The tests start their own servers with `LOGIN=off`. `client/promo/chrome.mjs` is a small headless-Chrome helper, handy for screenshots.
Open one or two browsers at a time: four at once made the graphics card drop the WebGL context.

## 6. Files

### `shared/`: both sides must agree
- `shared/`
  - `game.ts` player limits (8 and 15), colours, characters, phases (including `'tour'`)
  - `rules.ts` times, ranges, winning, vote counting
  - `physics.ts` one movement step (30 per second, walk 4.5 m/s, run 9 m/s). `collision.ts` walls, water, trees, camera sight
  - `zones.ts` the 5 play areas. `tasks.ts` 40 tasks, 8 in each zone. `voice.ts` voice distance and rules (`tour: TOGETHER`)
  - `map.ts` and `pstu-map.json` the campus (**generated, never edit the JSON by hand**)
  - `firebase.ts` public Firebase values
  - `main-gate.ts`, `first-gate.ts`, `shahid-minar.ts`, `library.ts`, `bridge.ts`, `pirtola-bridge.ts`, `roadside.ts`, `campus-props.ts`, `trees.ts` places of special objects

### `server/src/`
- `index.ts` start. `campus-room.ts` the whole game: lobby, **`tour` (explore together)**, roles, kills, tasks, meetings, votes, moving players, tour chat & teleport
- `login.ts` checks Firebase tokens. `voice.ts` decides who hears whom and passes WebRTC offers on

### `client/src/`
- `main.ts` start, camera, frame loop, connects everything (including `PostFx`, `WaterReflection`, `Environment`, tour peers & teleport)
- `net.ts` the room, `createTour()`, prediction, waking the sleeping server
- `lobby.ts` first page (split into **Game (8–15)** and **Explore Campus**), waiting room, tour bar/chat, back button. `login.ts` Google button. `wardrobe.ts` characters and the ID card photo
- `match.ts` roles, kill, report, meeting, result. `tasks.ts` task boxes and list. `task-games.ts` the six small games
- `voice.ts` WebRTC. `voice-ui.ts` its buttons. `clean-voice.ts` noise removal. `sound.ts` all effects and music. `sound-ui.ts` settings, full screen, when to play what
- `input.ts` keyboard, mouse, touch, auto run. The controls follow other third-person games: view over the shoulder (`updateCamera()` in `main.ts`), wider while sprinting (Shift while held, T stays on); on phones a stick that is always visible in the lower left and sprints when pushed far up, swipe to look, two fingers to zoom; camera speed in the settings. On a computer the mouse turns the camera without a button: the cursor is held (pointer lock) while walking about, and comes back in windows, in the waiting room and with Esc. `lang.ts` Bangla and English. `places.ts` Bangla place names. `labels.ts`, `minimap.ts` (caches big map base layer; draws live friend dots/names in `tour` mode)
- `pbr.ts` procedural FBM noise, normal/roughness/AO maps, foliage SSS, Fresnel rim helpers. `postfx.ts` `EffectComposer`, emissive bloom & ACES filmic tone mapping (dynamic day/night thresholds). `water-reflection.ts` real-time planar reflection target for campus water. `environment.ts` Sunrise (cool with a soft gold sun, 5:30) / Day / Sunset (warm) / Night + Clear / Rain / Snowfall weather, streetlamps and window lights (`resolveLamps()`: from 18:00 until 5:30, off by day) & night room windows
- `world.ts` buildings and scene. `facades.ts` the look of each building (incl. rebuilt TSC south-east corner & night windows). `ground.ts` road surfaces (campus bitumen `pitch`, Paris Road `brick`, Pirtola Bridge to Hall Road `concrete`) + shader. `sky.ts`, `trees.ts` (lightweight alpha-tested leaf-card foliage), `turf.ts` (the grass), `campus.ts` (incl. rebuilt Obodan Chinho), `buses.ts` (detailed PSTU buses + rusty old buses), `sher-e-bangla.ts`, `roadside.ts` (Bushes/hedges + 7-panel graffiti wall), `bazaar.ts`, `bridge.ts`, `pirtola-bridge.ts`, `main-gate.ts`, `first-gate.ts`, `shahid-minar.ts` (blocking green cone trees removed)
- **Newer landmark modules:** `admin-building.ts` (detailed Admin Building; porch with black pillars and a silver canopy, as the owner wants it), `transport-section.ts` (east-side Bus Shed, 2-story Transportation Building, 2 rusty buses, octagonal planter), `health-centre.ts` (brick porch, 2-story white upper wing, circular solar table + steel benches)
- `player.ts`, `characters.ts`, `others.ts` own and other bodies. `zone-fence.ts` edge of the play area. `meeting-table.ts` red button

*(Note: `client/src/quality.ts` was removed in commit `28d223c`, and the old leftover `client/src/avenue-landmarks.ts` was deleted earlier.)*

### Other
- `tools/` map building (section 9). `client/promo/` makes a promo film; not part of the game
- `DEPLOY.md` hosting guide and `VOICE-CHAT.md` voice guide, both in Banglish. `render.yaml`, `vercel.json` hosting settings
- `photos/` reference photos, only on the owner's computer; just `SOURCES.md` is in git

## 7. The game & Explore Together (`tour`) mode

### Online Impostor game
Phases: `lobby -> countdown (5 s) -> playing -> talk (20 s) -> vote -> result (7 s) -> playing ... -> ended -> lobby`

- 2 impostors; 3 from 13 players on. Each crew member gets 5 tasks in the zone. Impostors get fake ones.
- Crew wins when all tasks are done or no impostor is left. Impostors win when they are as many as the living crew.
- The host picks zone (or random), voting time (30 to 120 s, default 60) and kill wait (15 to 60 s, default 25).
- Kill range 2.2 m, report range 4.5 m, both blocked by walls. First kill 15 s after each round starts.
- One emergency meeting per player per game, at the red button, not in the first 15 s of a round.
- A tie or a majority of skips throws out nobody. The dead are ghosts: they walk, finish tasks and talk among themselves.
- A lost player has 30 s to come back. Nobody new can join a running game.

### Campus exploring (non-game)
- **"Explore alone"** (`solo`) needs no login and no server. A tap on the big map (it opens around the player) sets a pin with the name of the place; the button below, Enter or a second tap on the pin goes there. The big map zooms (wheel, two fingers, + and −) and can be dragged; in a game it zooms too, but a tap does nothing.
- **Task stands, meeting tables, task list and task marks exist only while a game is played** (`net.props`): they are neither drawn nor solid while exploring or waiting. `CollisionWorld.fenced()` is the world with them, the plain one is without. There is no view from above any more; the owner did not want it.
- **"Explore together"** (`phase: 'tour'`) is a separate multiplayer free-roam mode (does **not** break the 8-player game rule — no impostor game can start from it):
  - Created via `net.createTour()` (`client.create('campus', { name, look, mode: 'tour' })`), joined via the same 4-letter room code.
  - **Requires the Colyseus server (`2567`) to be running locally** (otherwise the UI shows `"সার্ভারের সাথে যোগাযোগ করা যাচ্ছে না।"`).
  - **Full campus access:** no zone fence in `tour` mode (`CampusRoom.inGame` and `Net.fit()` both exclude `'tour'`).
  - **Click-to-teleport** on the big map sends `'teleport'` `[x, z]` to the server, which moves the player to `world.nearestFree(x, z)`.
  - **Live friend positions:** all online players in the tour room appear on both the minimap (edge-clamped if outside view) and the full big map with their colour dot and name. Hidden in normal impostor games.
  - **Text & voice chat:** live text chat (`#tour-chat`) broadcast in `tour` mode; voice uses `VOICE_RULES.tour = TOGETHER`.
  - Color and character look can still be changed in `tour` mode; `stop` is ignored and hidden.

## 8. Rules of the design: do not break these

1. **The server decides everything.** The client only sends wishes (steps, "kill this one"); the server checks range, time and role.
2. **`State` in `campus-room.ts` goes to every player.** Secrets (role, single votes, own tasks) stay in `Private` and are sent
   to one player as messages. A sound, label or map mark must not reveal more than the screen may show.
   This is why other players' footsteps make no sound and names do not show through walls.
3. **Movement must be identical on both sides.** Anything that blocks players belongs in `shared/`, not only in the drawing code.
4. **Coordinates:** meters, x = east, z = south, y = up.
5. **Privacy:** only Firebase's account number is used, in memory. Never send or store e-mail or real names.
6. **Every text in two languages:** `tr('বাংলা', 'English')` in code, `data-en="..."` in HTML (also `data-en-title`, `data-en-placeholder`, `data-en-aria-label`), `num()` for digits.
7. **No secrets in the repository:** it is public. Everything starting with `VITE_` reaches the players.
8. **Only free material.** Sounds and models are made in code. The sky photo is CC0 from Poly Haven. `hdri-skies.com` was
   refused because its terms forbid redistribution. The photos in `photos/` are mostly other people's and must not be shipped.
9. **No real people or official copies.** The first page imitates a student ID card, with the PSTU logo and `PSTU IMPOSTER` header, but as a game card: no real student's data and no official signature.
10. Avoid the element id `google`: it hides `window.google` and once broke the login script.
11. Code style: short comments that say why, few abstractions, no new package without a good reason.
12. Things that glow (`emissive`) must be in the scene before `separateGlow(scene)` runs in `main.ts`, or call it for them. On the owner's phone the orange of the task signs covered the bridge and lamp posts, because they shared one shader program.
13. Speed without a change in the picture (28 December 2026, compared pixel by pixel):
    - Flat see-through layers use `forceSinglePass`; `foldedFirst()` in `ground.ts` keeps the order the two passes had. Without the flag three.js draws them twice and checks their shaders in every frame.
    - The sky is drawn after all solid things (`renderOrder` 100, farthest depth). The mirror in the water is only drawn while a pond is in view.
    - All shaders are made together before the first picture, and again before the lamps go on or off (`env.prepare`). Changing the number of lights in any other way stops the game for about 2 seconds.
    - What `buildScene()` returns has `matrixAutoUpdate` off: something there that should move needs `updateMatrix()`.

## 9. Changing the campus

`tools/data/osm-raw.json` (OpenStreetMap) + `tools/map-overrides.json` (corrected names, floors) + `tools/map-extras.mjs` (things OSM lacks)
become `shared/pstu-map.json`:

```powershell
cd "E:\Among Us PSTU"; node tools/build-map.mjs; node tools/check-map.mjs
```

- In a dev build the line at the bottom right shows the id of the nearest building; use it as the key in `map-overrides.json`.
- The look of a building is chosen by `styleOf()` in `client/src/facades.ts`, its entrance and signs in `createDetails()`.
- The water level of all ponds is `WATER_Y` in `client/src/water-reflection.ts` (1.15 m below the ground); banks and bed follow it. The piles of both bridges reach down to -3.2.
- `SUN` in `sky.ts` is one vector for everything that is lit. `moveSun()` turns it by the local clock and the date as seen from Dumki (at night it is a full moon); the sky picture turns with it. The shadow map is redrawn when it moved or the player walked 12 m. People are not in the shadow map: their own shape is pressed flat onto the ground (`flatShadow()` in `player.ts`, needs the stencil buffer of `postfx.ts`).
- Greens: `GRASS` in `ground.ts` (also used by `turf.ts`), the palette in `trees.ts`, and `daylight` in `sky.ts`, the light that shines through leaves. The owner found the earlier ones too pale; keep them deep and not too bright.
- Bitumen roads are wider than in the map data: `shared/roads.ts` widens them where there is room (less beside ponds, walls and posts) and moves the trees beside them outwards; `world.roads` has the result. The amount is in `wanted()`.
- Characters are drawn at `SIZE` 0.78 (`player.ts`); their room in the collision (radius 0.45 m) did not change.
- The Shahid Minar follows the owner's photo: two wings, a pillar with the red sun. Its front looks at the middle of the Central Playground (`MINAR.facing`), and its floor can be walked on.
- Places carry no name tags: the name fades in for a few seconds when the player comes there (`PlaceName` in `labels.ts`). The owner wants it so.
- The grass of the whole campus is one tessellated surface (`client/src/turf.ts`): four nets of triangles follow the player, fine near and coarse far, and the vertex shader lifts them into blades. A plan drawn from the map says where grass grows and in which colour: new surfaces that are not in the map data must be cut out in `groundPlan()`. It is not drawn in the mirror of the ponds (layer 1).
- `client/src/pond-grass.ts` plants the long grass along all ponds. The ground is painted flat over everything solid, so whatever reaches below y = 0 in a pond needs `afterGround()`, and `trimBuried()` if a part of it is buried (`ground.ts`; the bridges use both).
- `LOW_TREES` in `shared/trees.ts` keeps trees low before a building, so that its front is seen from afar (Shaheed Ziaur Rahman Hall; the map data calls it Zia Hall-1/2, `places.ts` gives the full name).
- Paris Road, walking from First Gate: 12 ordinary trees by hand (and one of the map) on the left (north), 23 coconut palms on the right by the pond. They are `PARIS` in `shared/trees.ts`, which also takes out the palms the map has on the left; all other trees keep their places.
- **After building or moving anything solid run `node tools/solids.mjs`.** It opens the game, finds everything between knee and head height that players could walk into, and writes the outlines to `shared/solids.json` (generated, never edit by hand). Bushes, hedges and grass stay soft.
- The credit "© OpenStreetMap contributors" is required by the licence. It stands at the end of the settings window; the owner does not want it on the game screen, and it may not disappear altogether.

## 10. Login

Browser: Firebase popup -> `getIdToken()` -> Colyseus `auth.token`. Server: `CampusRoom.onAuth` checks signature, project, age and that
Google was used. One account may hold one place per room.

- A new address of the page must be added under Firebase -> Authentication -> Settings -> **Authorized domains**.
  `localhost` and the Vercel address are there already.
- Google refuses sign-in inside the browsers of Messenger, Facebook and Instagram; the page tells people to open Chrome or Safari.
- Render's proxy replaces the text of error 525 (login refused), so `net.ts` recognises the number.

## 11. Publishing

A push to `main` publishes by itself:

- **Vercel** rebuilds the page. Running games go on.
- **Render** restarts when `server/src`, `server/package*.json`, `server/json-hook.mjs`, `shared/` or `render.yaml` changed.
  **That ends every running game**, so warn the owner first.

In Vercel the Root Directory must be the repository root, not `client`, and `VITE_SERVER_URL` must be set.
Check after a push that the live page has the new code. The settings window shows the version (time of the build and commit).

Phones keep a tab open for days, so an open page looks for a newer version itself (`client/src/updates.ts` compares its own number
with `/version.json`, made by `vite.config.ts`). On the first page it loads it at once; somebody exploring alone gets a button; in a room nothing happens
until they leave. `vercel.json` forbids keeping the page itself (`no-store`), while files in `/assets` are kept for a year.
 Details are in `DEPLOY.md`.

## 12. State and open points

Working:
- Core game: map, movement, rooms, roles, tasks, meetings, voting, voice with noise removal, sound and music, login, phone layout, full screen, back button, auto run, ID card first page (split into Game & Explore Campus sections).
- **Explore Together (`tour`) mode:** full campus access, click-to-teleport, live peer positions on minimap & big map, text chat & voice chat.
- **Visual & graphics upgrade:** procedural PBR (`pbr.ts`), normal/roughness/AO maps, soft directional shadows, foliage SSS, real-time planar water reflection (`water-reflection.ts`), water caustics, Fresnel rim light, volumetric fog, emissive bloom & ACES filmic tone mapping (`postfx.ts`).
- **Environment & time/weather (`environment.ts`):** Sunrise (cool with a soft gold sun, 5:30) / Day / Sunset (warm) / Night + Clear / Rain / Snowfall selectors in settings (`#options-panel`, the gear beside the speaker), balanced night brightness with dark horizon beyond optical limit, streetlamps and window lights (`resolveLamps()`: from 18:00 until 5:30, off by day), and lit building room windows at night.
- **Rebuilt PSTU landmarks & flora:** leaf-card trees & bushes, Obodan Chinho, Admin Building, Transport Section (east-side Bus Shed, Transportation Building, 2 rusty old buses, octagonal planter; dark MPV removed), Health Care Centre (brick porch, white upper wing, circular solar table + benches), TSC south-east corner, 7-panel graffiti wall, Shahid Minar front trees removed, and road surfaces updated (main campus `pitch`, Paris Road `brick`, Pirtola Bridge to Hall Road `concrete`).

Recent commits:
- `28d223c` Refactor post-processing effects and remove `client/src/quality.ts` auto-adaptive quality engine.
- `e5dfc71` Perf/quality engine commit (superseded in part by `28d223c`).
- `2345564` `tour` mode full map access, server-validated teleport, and live peer positions on minimap/big map.
- `83256b8` PBR, post-processing, water reflection, environment (time/weather), rebuilt landmarks, and initial `tour` mode.

Not checked yet:
- A complete game with 8 real people; voice between real phones on mobile data; noise removal with a real phone microphone.
- The colours of the published page on the owner's phone. The dev build over Wi-Fi looked right there on 28 December (bridge, leaves, water) after `separateGlow()` and the computer's lighting. The leaves had been too dark before; which change cured them is not known.
- Real-phone colours and FPS, after the `28d223c` post-fx/quality refactor and after phones got the computer's lighting.
- Multi-device test of `tour` mode (two real phones exploring together with voice + chat + map teleport).

Known gaps:
- **No TURN server.** On some mobile networks two players will not hear each other until `VOICE_TURN...` is set on Render.
- Auditorium, Gymnasium and several other buildings have a general campus look, because no clear photo was found.
- Some halls were renamed in 2025; Zia Hall-1/2 and the new 10-story Sher-e-Bangla Hall (`e8`) are updated, while other hall names may still reflect OSM.
- The new academic building is missing in OpenStreetMap.
- The game code is about 385 kB; three.js (621 kB) and Colyseus (175 kB) are files of their own (`client/vite.config.ts`), so browsers keep them when the game is updated. The first visit still downloads all of it.
- Phones use the computer's bloom, 5 night lamps and shadow size, because fewer or weaker ones changed the colours. Only detail is lower there (trees, grass, snow, resolution, reflections). If phones are too slow, lower the detail first, not the light.

## 13. Before you finish

1. Build, and run the matching tests from section 5.
2. For anything visible, take screenshots at phone size upright (384 x 740), sideways (780 x 350) and on a computer.
3. Check both languages.
4. Update this file if structure, rules, settings or open points changed.
5. Ask the owner before committing and pushing, and mention it if the server will restart.
