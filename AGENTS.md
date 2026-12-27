# Project Instructions — Pinta Bar Batumi

## Blender Workflow (`bpy`, Not MCP)

**Preferred method:** Drive Blender with reproducible `bpy` Python scripts under `blender/scripts/`, submitted to the live GUI bridge (`blender/live_bridge.py` + `blender/send.py`). **Do not use the Blender MCP server (`blender_blender`)** for scene/asset work in this repository unless explicitly requested.

### Where to Start Blender

Launch the Blender GUI on the AI agent's dedicated nested desktop screen (**`Super + U`**, Hyprland `special:agent` workspace) so progress is visible in the UI without interrupting the main desktop.

### How to Start Blender

Open the project scene with the live bridge attached:

```bash
blender blender/bar_game.blend -P blender/live_bridge.py
```

(On a fresh empty scene, omit `blender/bar_game.blend`: `blender -P blender/live_bridge.py`.)

### How to Execute `bpy` Scripts Live

1. Confirm the bridge is idle by checking `blender/bridge_status.json` (`"status": "idle"`).
2. Save your `bpy` script under `blender/scripts/` (numbered, e.g., `29_my_change.py`).
3. Submit it to the running Blender instance:

   ```bash
   python3 blender/send.py blender/scripts/29_my_change.py
   ```

   `send.py` drops the script into `blender/queue/`, the bridge executes it on Blender's main thread (updating the 3D Viewport live), and prints the JSON result from `blender/done/`.
4. Only use headless mode when no GUI session is needed:

   ```bash
   blender --background blender/bar_game.blend --python blender/scripts/29_my_change.py
   ```

### Blender Safety Rules

- **Never** call `bpy.ops.wm.read_factory_settings()`.
- **Never** modify unrelated open Blender files or windows (e.g., `avatars_showcase.blend`).
- Always preserve existing armature names, bone names (`Hand.R`, `Hand.L`, `Head`, `Hips`, `DrinkSocket`, etc.), grounding (`minZ = 0`), `+Z` glTF forward facing, and animation clips (`Idle`, `Talk`, `Walk`, etc.) when reworking characters.
- After exporting updated GLBs to `game/public/models/`, compress textures if needed with `blender/optimize_glbs.py` to stay within the **10 MB total GLB budget**.
- Always run `cd game && npm run build` after updating `game/public/models/*.glb` so `game/dist/models/` is refreshed before testing the preview server.

## Game Conventions & Verification

- Keep `DEFAULT_LAYOUT` in `game/src/config.js` strictly synced with `normalizeLayout(game/public/bar_layout.json)`.
- Never hardcode personal hostnames, IPs, tokens, or secrets in committed files — use `VITE_ALLOWED_HOSTS` and `PUBLIC_URL` environment variables when running `./start.sh`.
- Do not commit `.env*`, personal reference photos, face previews, router backups, or `.playwright-cli/`.
- Verify changes before committing:

  ```bash
  cd game
  npm run build
  npm run verify -- --static-only   # Layout contract + GLB validity & 10 MB budget
  npm run verify                    # Full headless Playwright smoke check
  ```
- Keep commits atomic and scoped to one feature/fix each.
