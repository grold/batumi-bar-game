# Pinta Bar Batumi (`ПИНТА БАР • ბათუმი`)

A GTA-inspired 3D bar hangout game set in Batumi, Georgia, built with **Blender** and **Three.js / Vite**. Play as **Valeko** inside Pinta Bar: order pints and Georgian wine from **Mikhail 'grold'**, grab Kakheti chacha from **Lena**, throw a round for the entire bar and watch everyone gather, drink, and dance, play mini-games for `₾`, survive brawls with **Boris**, stream live `cliamp` music and album art to the TV & jukebox, and hang out with friends over WebSockets.

![Pinta Bar Batumi gameplay](docs/screenshots/gameplay.png)

## Screenshots

| Title Screen | Hero Booth & Props |
| :---: | :---: |
| ![Title screen](docs/screenshots/title.png) | ![Booths and props](docs/screenshots/booth-and-props.png) |

| Multiplayer Hangout | Mobile Touch Controls |
| :---: | :---: |
| ![Multiplayer hangout](docs/screenshots/multiplayer.png) | ![Mobile touch controls](docs/screenshots/mobile-touch.png) |

## Features

- **Batumi Bar & Custom Cast**: 3D Blender interior with Georgian/Batumi signage, glowing jukebox, tasting flight table, booths, and a walkable Batumi Boulevard terrace outside.
- **Evening Cycle & Rain Nights**: A 9-minute sunset-to-sunrise loop, plus optional Batumi rain that wets the boulevard, streaks the east windows, and sends Johnson and the stray dog to shelter.
- **Signature Props in Hands**: Igor carries a craft beer bottle, Alexey holds an Adjarian khachapuri board with a tasting shot, Mikhail `'grold'` carries a cocktail shaker and bar towel, Lena carries a Georgian **Chacha serving tray**, and Boris carries a security flashlight. Bystanders swap to `REC ●` phones during brawls.
- **Booth Seating**: Sit down with **`E`** at the west booths (including Hero Booth #2 with a photo-angle camera overlooking the tasting flight) and sip drinks while seated. Booth #1 is the regulars’ table (table service, napkin/coasters, quiet sit, pub nardi). Booth #3 is the door table (people-watch, leftover pint, friend invite, coat-check drink, table toast).
- **WC / Washroom Break**: A west-wall **WC • ტუალეტი** door between the TBC ATM and Booth #1. Press `E` to splash cold water (free, weaker than Borjomi, on cooldown), check the mirror, read rotating graffiti, or catch your breath — Boris knocks if you hide there at 2★+.
- **Georgian Wine List**: Mikhail `'grold'` pours **Saperavi** (`16₾`), **Rkatsiteli** (`14₾`), and a small **House Pour** (`7₾`) at the bar or over booth table service, in a stemmed glass that drains with every sip.
- **Chacha Rounds & Bar Parties**: Lena roams the bar offering Chacha shots (`10₾`) and rounds (`35₾`). Ordering a whole-bar round (from Lena or Mikhail `'grold'`) gathers everyone around Valeko to toast, drink, and dance to the beat.
- **Mini-Games & Pour Shift**: Play **Darts**, **Beer Pong**, **Arm-Wrestling**, and Booth #1 **Pub Nardi** for `₾` bets, or work a pour shift behind the bar with Mikhail `'grold'` when you run low on cash.
- **Buzz, Crawl, Brawl & WASTED/KO**: Above `50%` Buzz, Valeko drops to a crawl. Punch (`G`) starts real reactions — dodge/block (`V`), watch HP (`100 → 0`), and wake up outside on the Batumi Boulevard with a hangover meter after a `WASTED` or `KO'D` collapse.
- **Live `cliamp` Audio & Album Art**: Bridges local PipeWire `cliamp` playback over `/api/cliamp/*` with queue controls at the jukebox and SSRF-allowlisted album art painted live onto the mounted bar TV and jukebox marquee (with spinning Batumi vinyl fallback).
- **Zero-Dep WebSocket Multiplayer**: Pure Node RFC6455 server (`game/multiplayer-server.mjs`) proxied at `/api/mp` for live friend avatars, name tags, speech bubbles, jukebox sync, and radar blips.
- **Mobile Touch Controls**: Responsive virtual analog joystick (outer ring sprints), multi-touch camera drag, and `E`/`F`/`G`/`V` action cluster auto-shown on touch or narrow (`<= 820px`) viewports.

## Controls

| Input | Action |
| --- | --- |
| `WASD` / Left Joystick | Walk (`Shift` or outer ring to sprint) |
| `Q` / `C` / Mouse or Touch Drag | Orbit camera |
| `E` | Interact, order, sit/stand in booths, ATM, WC, Chacha & jukebox |
| `F` / `Space` | Drink / sip held beverage |
| `G` | Punch |
| `V` | Tap while moving to dodge, hold to block |
| `P` | Photo Mode (`Enter` saves a photo, `T` pins it to the Booth #2 wall) |
| `M` | Toggle audio mute |
| `Esc` / `II` | Pause menu |

## Quick Start

Requires **Node.js** (20+ recommended). Optional: **PipeWire** + `ffmpeg` + `cliamp` for live music streaming.

```bash
./start.sh
```

This starts:
- **Vite preview server** on `http://0.0.0.0:5173` (builds `game/dist/` automatically if missing)
- **`cliamp` stream & art bridge** (`game/cliamp-stream.mjs`) on `127.0.0.1:5174`
- **Multiplayer WebSocket server** (`game/multiplayer-server.mjs`) on `127.0.0.1:5175`

For development with hot reload:

```bash
./start.sh --dev
```

### Container (Docker / Podman)

`./start.sh` remains the local dev path with optional host `cliamp` audio. To run the built game and multiplayer server without a local Node install:

```bash
docker build -t pinta-bar-batumi .
docker run --rm -p 5173:5173 pinta-bar-batumi

podman build -t pinta-bar-batumi -f Containerfile .
podman run --rm -p 5173:5173 pinta-bar-batumi
```

The container runs as the non-root `node` user, publishes only port `5173` (keeping `5174`/`5175` on container localhost), and skips `cliamp-stream.mjs` by default so it runs cleanly without PipeWire or `ffmpeg`. Pass `VITE_ALLOWED_HOSTS`, `PUBLIC_URL`, `CLIAMP_BRIDGE_PORT`, `MP_PORT`, or `ENABLE_CLIAMP=1` with `-e` at runtime if needed.

### Environment Variables

Configure external hosts without hardcoding them in the repository:

```bash
VITE_ALLOWED_HOSTS=example.com,.example.com \
PUBLIC_URL=https://bar.example.com \
./start.sh
```

Optional overrides: `CLIAMP_BRIDGE_PORT` (`5174`), `CLIAMP_PW_TARGET` (`alsa_playback.cliamp`), `MP_PORT` (`5175`).

## Project Layout

```text
game/
  src/                  # Three.js app, gameplay, HUD, audio, props, brawl, seating, MP, touch UI
  public/models/        # Exported GLB avatars, bar interior, and beer props
  public/bar_layout.json# Shared room/collider/NPC/light contract
  cliamp-stream.mjs     # Local PipeWire cliamp MP3, queue control & album art proxy
  multiplayer-server.mjs# Zero-dependency RFC6455 WebSocket server
  scripts/verify.mjs    # Static contract + GLB budget + Playwright smoke verifier
blender/
  bar_game.blend        # Source Blender scene
  scripts/              # Reproducible build, animation, export & optimize scripts
docs/
  PRODUCT.md            # Product overview
  DESIGN.md             # Architecture & design notes
  MANUAL.md             # Detailed player manual
  SECURITY.md           # Security model & proxy rules
  GREPTILE.md           # Greptile PR review setup
  screenshots/          # Gameplay screenshots
start.sh                # Launches preview, cliamp bridge, and multiplayer server
```

## Verification

```bash
cd game
npm run build
npm run verify -- --static-only   # Layout contract sync & GLB validity/size budget (<= 10 MB)
npm run verify                    # Full check including headless Playwright smoke test
```

PRs are configured for automated [Greptile](docs/GREPTILE.md) reviews via `.greptile/`.

### CI/CD & Published Image

GitHub Actions (`.github/workflows/ci-cd.yml`) runs on pull requests targeting `master`, pushes to `master` or `v*` tags, and manual dispatch:

- **`verify`**: Node 22, `npm ci`, `npm run build`, and `npm run verify -- --static-only` (fails on build errors, `DEFAULT_LAYOUT` drift, invalid GLBs, or GLB payload `> 10 MB`).
- **`container`**: Builds `Dockerfile` (shared with Podman via `Containerfile`), smoke-tests `/` (`PINTA BAR`) and `/api/mp/health` (`200`, `{"ok": true}`), and confirms the non-root `node` user with no `/app/blender`, `/app/assets`, `/app/.git`, or `.env*` files.
- **`publish`**: Runs only on pushes to `master` or `v*` tags (never on PRs) and pushes `ghcr.io/grold/batumi-bar-game` tagged `latest` (on `master`), the `v*` tag, and `sha-<short>` using `GITHUB_TOKEN`.

Full `npm run verify` (headless Chromium via `@playwright/cli` + `playwright-cli install-browser chromium`) is left as a manual/local check rather than a blocking CI job because `ubuntu-latest` runners have no GPU for software WebGL. Only npm dependencies (`game/package-lock.json`) and Docker layers are cached — no secrets, `.env*` files, reference assets, or Blender scripts are run or uploaded in CI.

Pull and run the published image:

```bash
docker pull ghcr.io/grold/batumi-bar-game:latest
docker run --rm -p 5173:5173 ghcr.io/grold/batumi-bar-game:latest

podman pull ghcr.io/grold/batumi-bar-game:latest
podman run --rm -p 5173:5173 ghcr.io/grold/batumi-bar-game:latest
```

### Auto-Updating Deployment

Sanitized Docker Compose templates live under `deploy/`:

1. Copy [deploy/compose.yaml](deploy/compose.yaml) and [deploy/env.example](deploy/env.example) (as `.env`, `chmod 0600`) to a host directory outside git and fill in your domain (`PUBLIC_URL`, `VITE_ALLOWED_HOSTS`) and host port (`HOST_PORT`, default `5180` so local dev keeps `5173`).
2. Start the stack with `docker compose up -d` and enable Docker on boot (`sudo systemctl enable --now docker.service`) so `restart: unless-stopped` survives reboots.
3. Poll `ghcr.io/grold/batumi-bar-game:latest` on a schedule (e.g., a `systemd` user timer running `docker compose pull && docker compose up -d` when the image digest changes) to deploy every merge to `master` without mounting `/var/run/docker.sock` into a third-party container.
4. For optional live desktop `cliamp` audio with Docker, uncomment `CLIAMP_BRIDGE_URL=http://172.29.0.1:5184` in the container `.env` and launch `game/cliamp-stream.mjs` **on the host** (firewall-scoped strictly to the `br-batumi` bridge) with its own host env vars — passing `CLIAMP_CONTROL_TOKEN` on internet-facing hosts (do not put the token in the container `.env`, which only configures the container):
   ```bash
   CLIAMP_BRIDGE_HOST=172.29.0.1 \
   CLIAMP_BRIDGE_PORT=5184 \
   CLIAMP_CONTROL_TOKEN=<random-secret> \
   node game/cliamp-stream.mjs
   ```
   Read-only `GET /status`, `/art`, and `/stream` intentionally stay open when the bridge is enabled (`cliamp-stream.mjs` captures strictly `alsa_playback.cliamp`, never the mic or desktop audio — see [docs/SECURITY.md](docs/SECURITY.md)).

## Roadmap

Open feature ideas are tracked in [GitHub Issues](https://github.com/grold/batumi-bar-game/issues).
