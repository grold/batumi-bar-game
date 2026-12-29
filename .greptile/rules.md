# Pinta Bar Batumi — Greptile Review Rules

## Layout & Coordinate Contract
- Keep `DEFAULT_LAYOUT` in `game/src/config.js` strictly synced with `normalizeLayout(game/public/bar_layout.json)`. Flag edits that change room bounds, spawn, colliders, NPCs, interactables, lights, or model paths in only one place.
- Respect the facing contract in `docs/DESIGN.md`: Blender is Z-up (`-Y` front), glTF / `bar_layout.json` is Y-up (`+Z` front), and `GameSimulation` is Y-up (`-Z` front at `yaw = 0`).

## Character & Asset Contracts
- When modifying characters or exports, preserve existing armature names, bone names (`Hand.R`, `Hand.L`, `Head`, `Hips`, `DrinkSocket`), grounding (`minZ = 0`), `+Z` glTF forward facing, and required player animation clips (`Idle`, `Walk`, `Drink`, `Crawl`, `Punch`).
- Keep total referenced GLB payload `<= 10 MB` (`MAX_GLB_BYTES = 10_000_000` in `game/scripts/verify.mjs`). Remind contributors to run `blender/optimize_glbs.py` after model exports and `cd game && npm run build` so `game/dist/models/` stays in sync.

## Security & Repository Hygiene
- Flag committed secrets, tokens, `.env*` files, personal reference photos, router backups, logs, or hardcoded personal hostnames/IPs; external hosts must come from `VITE_ALLOWED_HOSTS` and `PUBLIC_URL`.
- Never expose `blender/queue/` over HTTP/shared folders or run `blender/live_bridge.py` in CI or public containers.
- Keep `POST /api/cliamp/control` safe: use `execFile` (no shell interpolation) and enforce a strict action allowlist and validated numeric bounds.
- Keep `window.__pintaState` and `window.__pintaInfo` intact as read-only verification hooks; do not delete them or turn them into mutation endpoints.

## Blender Workflow
- Prefer reproducible `bpy` Python scripts under `blender/scripts/` for Blender scene/asset work.
- Never call `bpy.ops.wm.read_factory_settings()` or modify unrelated `.blend` files.

## Verification & Isolation
- Add or update static contract checks in `game/scripts/verify.mjs` when introducing new rules, layout geometry, or core gameplay logic.
- Keep parallel verification isolated: separate git worktree and explicit `--port`, `--session`, and `--screenshots-dir` flags rather than reusing the live `5173`/`5174`/`5175` services or another agent's preview.

## Pull Requests
- For any PR that changes something visual (3D scene, models, textures, lighting, animations, UI/HUD, CSS, or docs diagrams), require screenshots or other visual evidence (before/after when helpful) showing what changed, attached directly to the PR rather than committing temporary captures or personal photos. Non-visual PRs should state `No visible change: <why>` per `.github/pull_request_template.md`.
