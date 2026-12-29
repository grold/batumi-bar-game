# Pinta Bar Batumi — Security & Threat Model

Documenting what is intentionally exposed vs strictly local stops agents from either weakening real boundaries or breaking dev/test conveniences.

## Asset & Process Boundaries

### 1. `game/cliamp-stream.mjs` + Vite `/api/cliamp` proxy
- **Network reach:** `cliamp-stream.mjs` defaults to `127.0.0.1:5174`, **but** `start.sh` runs `vite preview --host 0.0.0.0 --port 5173` (optional external hosts configured via `VITE_ALLOWED_HOSTS` in `game/vite.config.js` and `PUBLIC_URL` in `start.sh`), and Vite proxies `/api/cliamp/*` to `CLIAMP_BRIDGE_URL` (default `http://127.0.0.1:${CLIAMP_BRIDGE_PORT}`).
- **Container bridge mode (optional):** Set `CLIAMP_BRIDGE_HOST` (e.g., an isolated Docker bridge gateway IP such as `172.29.0.1`, firewall-scoped strictly to that bridge) on the host `cliamp-stream.mjs` process and `CLIAMP_BRIDGE_URL` (e.g., `http://172.29.0.1:5184`) on the container. `parseBridgeHost` accepts only `localhost` or non-wildcard IP literals (rejecting `0.0.0.0`, `::`, and IPv4-mapped unspecified forms). `parseBridgeUrl` accepts only origin-only `http:`/`https:` URLs without embedded credentials, paths, queries, or hashes.
- **Safe today:**
  - Captures strictly the PipeWire target `alsa_playback.cliamp` (no mic, browser, or desktop audio).
  - `/api/cliamp/queue` strips local file paths and provider tokens, exposing only display metadata.
  - `POST /api/cliamp/control` uses `execFile('cliamp', ...)` (no shell interpolation), validates an allowlisted action + integer track index `[0, 499]`, enforces same-origin when an `Origin` header is present (`403` on cross-origin CSRF), and rate-limits to `20` requests per `10s` (`429`) keyed strictly on peer `socket.remoteAddress` (ignores client-supplied `X-Forwarded-For`, prunes expired keys, caps at `256` keys). Note that proxied requests via Vite share the loopback peer bucket (`20/10s`).
- **Optional auth token:**
  - By default `POST /api/cliamp/control` stays open for same-origin shared play with trusted friends.
  - Set `CLIAMP_CONTROL_TOKEN=<secret>` when launching `start.sh` / `cliamp-stream.mjs` to require `Authorization: Bearer <secret>` or `X-Cliamp-Token: <secret>` (`401` otherwise, compared with `crypto.timingSafeEqual`). `GET /status`, `GET /art`, and `GET /stream` stay read-only.

### 2. `blender/live_bridge.py` & `blender/send.py`
- **Strictly local dev tool:** Polls `blender/queue/*.py` and runs `exec()` inside Blender's Python process.
- Never expose `blender/queue/` over HTTP, sync it via untrusted shared folders, or run it in CI/public containers. Follow `AGENTS.md` (`bpy` scripts under `blender/scripts/` submitted via `blender/send.py`, not MCP, unless requested).

### 3. Client test hooks (`window.__pintaState`, `window.__pintaInfo`)
- Intentionally read-only snapshots (gameplay counters, camera/player position, model fallback flags, `renderer.info` stats).
- Contain no secrets, credentials, or mutation endpoints; **do not delete** them during cleanup or security hardening.

### 4. Repository hygiene
- Never commit `.env`, credentials, router backups, logs, personal reference photos, or `node_modules/` (see `.gitignore`).
- Source reference photos and cropped face textures/previews stay strictly local (ignored by `.gitignore`); exported game models live under `game/public/models/`.
