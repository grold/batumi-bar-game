#!/bin/sh
set -eu

MP_PID=""
CLIAMP_PID=""
VITE_PID=""

cleanup() {
  trap - EXIT INT TERM
  for pid in "$VITE_PID" "$MP_PID" "$CLIAMP_PID"; do
    if [ -n "$pid" ]; then
      kill -TERM "$pid" 2>/dev/null || true
    fi
  done
  for pid in "$VITE_PID" "$MP_PID" "$CLIAMP_PID"; do
    if [ -n "$pid" ]; then
      wait "$pid" 2>/dev/null || true
    fi
  done
}

on_signal() {
  cleanup
  exit 0
}

trap cleanup EXIT
trap on_signal INT TERM

cd /app/game

if [ "${ENABLE_CLIAMP:-0}" = "1" ]; then
  node /app/game/cliamp-stream.mjs &
  CLIAMP_PID=$!
fi

node /app/game/multiplayer-server.mjs &
MP_PID=$!

if [ -n "${PUBLIC_URL:-}" ]; then
  echo "Starting PINTA BAR preview server at http://0.0.0.0:5173 (external: ${PUBLIC_URL}) ..."
else
  echo "Starting PINTA BAR preview server at http://0.0.0.0:5173 ..."
fi

/app/game/node_modules/.bin/vite preview --host 0.0.0.0 --port 5173 &
VITE_PID=$!

wait "$VITE_PID"
