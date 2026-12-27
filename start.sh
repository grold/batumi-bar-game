#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GAME_DIR="$DIR/game"

cd "$GAME_DIR"

if [[ ! -d node_modules ]]; then
  echo "Installing dependencies..."
  npm install
fi

# Start local read-only cliamp PipeWire -> MP3 stream bridge on 127.0.0.1:5174
node "$GAME_DIR/cliamp-stream.mjs" &
BRIDGE_PID=$!
# Start local zero-dep WebSocket multiplayer server on 127.0.0.1:5175
MP_PID=""
if [[ -f "$GAME_DIR/multiplayer-server.mjs" ]]; then
  node "$GAME_DIR/multiplayer-server.mjs" &
  MP_PID=$!
fi
cleanup() {
  kill "$BRIDGE_PID" 2>/dev/null || true
  [[ -n "$MP_PID" ]] && kill "$MP_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

if [[ "${1:-}" == "--dev" ]]; then
  echo "Starting PINTA BAR dev server at http://127.0.0.1:5173 ..."
  npm run dev -- --host 127.0.0.1 --port 5173
  exit 0
fi

if [[ ! -d dist ]]; then
  npm run build
fi

if [[ -n "${PUBLIC_URL:-}" ]]; then
  echo "Starting PINTA BAR preview server at http://0.0.0.0:5173 (external: $PUBLIC_URL) ..."
else
  echo "Starting PINTA BAR preview server at http://0.0.0.0:5173 ..."
fi
npm run preview -- --host 0.0.0.0 --port 5173
