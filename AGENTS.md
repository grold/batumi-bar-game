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

## GitHub Issues & Pull Requests

Before creating a new issue or opening a new PR, always check existing issues and pull requests (open and closed) in this repository to avoid duplicates and build on prior context:

```bash
gh issue list --state all --search "<keywords>"
gh pr list --state all --search "<keywords>"
```

- When in doubt, also scan recent issues/PRs without `--search` (`gh issue list --state all --limit 50`, `gh pr list --state all --limit 50`) in case related work uses different wording.
- Check `git worktree list` and `git branch -a` when starting feature work so you do not duplicate an in-progress branch that does not have a PR yet.
- If a matching issue or PR already exists, comment on, update, or cross-reference it instead of posting a duplicate.
- Keep each feature or fix in its own PR rather than bundling unrelated changes together.
- **Green Tests & CI**: Before considering a PR ready, ensure local verification (`npm run build` and `npm run verify`) and all GitHub Actions checks (`Build & static verify`, `Build & smoke-test container`) are green.
- **Visual Evidence for Visual Changes**: Follow [`.github/pull_request_template.md`](.github/pull_request_template.md). If a PR changes anything visual (3D scene, models, textures, lighting, animations, UI/HUD, CSS, or docs diagrams), include screenshots or other visual evidence (before/after when helpful) showing what changed. Attach captures directly to the PR rather than committing temporary screenshots (such as `/tmp/pinta-*`) or personal photos. For non-visual PRs, write `No visible change: <why>` under `## Screenshots / Visual evidence`.
- **PR Reviews & Bot Feedback**: When automated review bots (e.g. Greptile) or maintainers comment on PRs:
  - Address review points with proper regression tests and rationale.
  - Amend or add commits, push to update the PR (`git push origin <branch>` or `git push --force-with-lease origin <branch>`), and reply directly to the review comment thread explaining the resolution.
  - **Greptile Reviews & Target Confidence Score**:
    - The target for PRs reviewed by `greptile-apps[bot]` is **Confidence Score: 5/5** (`<!-- greptile_confidence_score:5 -->`).
    - Retrieve the Greptile v5 summary/score marker (in top-level PR `comments` with `shouldUpdateDescription: false`, or the PR `body` otherwise), review bodies, and inline review threads via `gh pr view <pr-number> --json body,comments,reviews` and `gh api --paginate repos/{owner}/{repo}/pulls/<pr-number>/comments`.
    - Fix all reported findings, adding regression tests to prevent recurrence.
    - Push updates and monitor for Greptile's re-review (typically ~5 minutes; check GitHub check runs or PR comments using scheduling/reactive timers, never polling with shell `sleep`).
    - Repeat the fix-and-push cycle until the review reaches **Confidence Score: 5/5** with 0 outstanding findings.
    - See `docs/GREPTILE.md` and `.greptile/` for Greptile's repository configuration.

## Parallel Agent Isolation

Other agents may be building, previewing, or Playwright-testing this game on the same machine. Before starting any server, browser, Blender session, or live restart, inspect what is already running and keep your work on unused resources.

1. Check occupancy first:

   ```bash
   ss -ltnp | grep -E ':5173|:5174|:5175|:4173|:417[4-9]|:418'
   pgrep -af 'start.sh|vite|playwright-cli|cliamp-stream|multiplayer-server|blender'
   git worktree list
   ```

2. Work in your own git worktree under `~/worktrees/batumi-bar-game/<feature>/`. Do not edit, rebuild, or test inside another agent's worktree or the live `master` checkout while that instance is serving.
3. Never reuse another agent's preview URL, Playwright session, screenshot directory, or Blender GUI/bridge. Never kill, restart, or attach to a process you did not start.
4. Leave the public/live game on `5173` / `5174` / `5175` alone unless the user asked you to restart it. Feature testing belongs on a separate preview port.
5. Default `npm run verify` uses `127.0.0.1:4173`, Playwright session `pinta-verify`, and screenshots `/tmp/pinta-verify`. If any of those are busy, isolate:

   ```bash
   cd game
   npm run build
   npm run verify -- --port 4188 --session pinta-<feature> --screenshots-dir /tmp/pinta-<feature>
   ```

   Vite also locks one preview per checkout. A second preview in the same `game/` directory fails unless you pass `--bypass-lock`. Prefer a separate worktree; if you must share a checkout with the live `5173` server, start the extra preview with `--bypass-lock --strictPort` on a free port and pass that URL to `--url`. Do not point verify at another agent's server.
6. `game/vite.config.js` proxies `/api/cliamp` and `/api/mp` to `5174` and `5175`. Smoke verify already mocks cliamp. Start extra MP/cliamp backends only on free ports, and only if you also point your preview at those ports.
7. The Blender live bridge is a single shared GUI session bound to this repository. If another agent is driving Blender, wait or use a headless `blender --background` run on your own worktree copy. Do not submit scripts into a busy `blender/queue/`.
