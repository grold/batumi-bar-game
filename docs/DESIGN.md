# Pinta Bar Batumi — Design & Technical Contract

## Architecture
- `blender/` — Authoring scene (`bar_game.blend`), canonical scene/avatar/animation scripts (`blender/scripts/`), archived one-off probes and superseded fixes (`blender/scripts/archive/`), local GUI bridge (`live_bridge.py` / `send.py`), and GLB texture optimizer (`optimize_glbs.py`).
- `game/public/` — Static runtime contract (`bar_layout.json`) and exported models (`models/*.glb`).
- `game/src/` — Vanilla Three.js + Vite client:
  - `main.js` — Renderer boot, asset loading, input wiring, animation loop, read-only test hooks (`window.__pintaState`, `window.__pintaInfo`).
  - `config.js` — `DEFAULT_LAYOUT` fallback, `BEER_MENU`, `JUKEBOX_TRACKS`, `GAME_TUNING`, patrols, dialogue, punch reactions.
  - `assets.js` — `normalizeLayout`, GLB loader with stylized procedural fallbacks, shadows, atmosphere.
  - `gameplay.js` — `GameSimulation` state machine (`title | playing | menu | paused | wasted | busted`), collisions, NPC roaming/AI, camera, drinking/crawl/punch.
  - `bar_props.js` — 3D dartboard cabinet and Beer Pong table props + colliders appended at boot.
  - `booth_seating.js` / `booth_tables.js` — west-booth sit poses plus Booth #1/#3 table props, menus, quiet-sit, coat-check, and pub nardi state.
  - `nardi.js` — pure pub-nardi rules used by the Booth #1 mini-game and static verify checks.
  - `boulevard.js` — Batumi Boulevard seafront terrace (`isOutside`), WASTED ragdoll pose helper.
  - `newyear.js` / `newyear_fx.js` — seasonal New Year window, sunrise fireworks scheduler, and boulevard particle bursts.
  - `minigames.js` / `minigames.css` — Darts, Beer Pong, Arm-Wrestle, Pour Shift, and Booth #1 Pub Nardi overlays.
  - `audio.js` / `hud.js` — Procedural SFX + live `cliamp` playback, DOM HUD.
- `game/cliamp-stream.mjs` — Local `127.0.0.1:5174` PipeWire (`alsa_playback.cliamp`) → MP3 + playback control bridge proxied by Vite at `/api/cliamp/*`.

## Coordinate & Facing Contract
1. **Blender:** Z-up, character front faces `-Y`.
2. **glTF / `bar_layout.json`:** Exported with `export_yup=True` → Y-up, character front faces `+Z`. Collider boxes use `min: [x, z]`, `max: [x, z]`; circles use `{ x, z, radius }`; room uses `{ minX, maxX, minZ, maxZ, height }`.
3. **Simulation (`GameSimulation`):** Y-up, forward yaw `0` faces `-Z`.
   - `normalizeLayout()` in `game/src/assets.js` converts `bar_layout.json` `spawn.yaw` and `npcs[].yaw` via `rawYaw - Math.PI`, `room.height` → `room.ceilingY`, `min/max` → `minX/maxX/minZ/maxZ`, and `radius` → `r`.
   - `MODEL_FORWARD_OFFSET` adds `Math.PI` back to each GLB root mesh so `+Z`-exported models face `-Z` at sim `yaw = 0`.
4. **Single source of truth:** `game/public/bar_layout.json` owns room bounds, spawn, colliders, NPC placement/yaw, interactables, and lights. `DEFAULT_LAYOUT` in `game/src/config.js` mirrors `normalizeLayout(bar_layout.json)` and is checked by `game/scripts/verify.mjs`.

## Visual & Asset Budgets
- Lighting/fog: warm amber interior (`FogExp2('#1f1814', 0.022)`), cool blue boulevard outside (`0.0038`), `ACESFilmicToneMapping` (`1.12`), `PCFShadowMap`.
- Embedded GLB textures: all opaque RGB `baseColor`/`emissive` textures are compressed to JPEG via `blender/optimize_glbs.py` (masters stay intact in `assets/textures/`). No Draco/Meshopt WASM decoders required. Current total is `~9.85 MB / 10.00 MB` budget; if geometry pushes over `10 MB`, deduplicate the shared `128×128` NPC PBR maps or add Meshopt/Draco.
- JS bundle splitting: `game/vite.config.js` groups `three` (~683 kB cached vendor), `world` (~132 kB), `minigames` (~98 kB), `social` (~68 kB), and `index` (~224 kB) via Rolldown `codeSplitting.groups`.
- Verification hooks: preserve `window.__pintaState()` and `window.__pintaInfo` (now including `renderer` draw-call/triangle/memory counters) so headless Playwright checks can assert behavior and performance without brittle DOM scraping.
- Character assets: keep `handSocket` (`DrinkSocket` or right hand bone fallback) and expected animation clips (`Idle`, `HoldIdle`, `Walk`, `Drink`, `Wave`, `Stagger`, `Crawl`, `Punch` on player).
