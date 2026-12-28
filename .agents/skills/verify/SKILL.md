---
name: verify
description: Verify Pinta Bar Batumi end-to-end (layout contract sync, GLB validity and size budget, production build, headless Playwright smoke test with console errors, render stats, and visual screenshots).
---

# Verify Pinta Bar Batumi

Run this after any change to `game/`, `game/public/bar_layout.json`, or `game/public/models/*.glb`.

## Quick verification
```bash
cd game
npm run build
npm run verify
```

What `npm run verify` checks:
1. `DEFAULT_LAYOUT` in `game/src/config.js` matches `normalizeLayout(game/public/bar_layout.json)` (catches collider, spawn, NPC yaw, interactable, and light drift).
2. Every GLB referenced by `bar_layout.json` and `BEER_MENU` exists, has a valid GLB v2 header/size, and total model payload stays `<= 10 MB`.
3. Serves `game/dist/` locally on `127.0.0.1:4173` (override with `--port`), mocks `/api/cliamp/**` offline, launches headless Chromium via `playwright-cli` session `pinta-verify` (override with `--session`), and asserts:
   - `bar_interior.glb`, `player.glb`, and all 5 NPCs loaded with `fallback === false`.
   - `playerHasSocket === true` and required clips (`Idle`, `Walk`, `Drink`, `Crawl`, `Punch`) exist.
   - `phase` transitions `title -> playing` on `#play-btn`, `KeyW` moves `playerPos`, `KeyG` runs without errors or `NaN`.
   - `window.__pintaInfo.getRenderStats()` reports positive `calls` and `triangles`.
   - Zero console errors.
   - Writes screenshots to `/tmp/pinta-verify/` (or `--screenshots-dir <dir>`).

If another agent is already testing on this machine, do not reuse `4173`, `pinta-verify`, `/tmp/pinta-verify`, or their preview URL. Vite also refuses a second preview in the same checkout unless `--bypass-lock` is set; `npm run verify` already passes that flag. Prefer a separate worktree, then pick a free port and unique names:

```bash
cd game
npm run build
npm run verify -- --port 4188 --session pinta-<feature> --screenshots-dir /tmp/pinta-<feature>
```

## Visual check
Inspect the saved screenshots (`01_title.png`, `02_playing.png`) after any visual, shader, lighting, UI, or GLB texture change to verify text signage (menu board, neon, posters, coasters) and avatar faces stay sharp.

## Asset optimization check
After re-exporting any GLB from Blender (preferring `blender_blender` MCP when connected):
```bash
python3 blender/optimize_glbs.py
```
Then re-run `npm run build && npm run verify`. Never overwrite master textures under `assets/textures/`.

## Static-only check (no browser)
```bash
cd game && npm run verify -- --static-only
```
