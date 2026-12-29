# Pinta Bar Batumi — Product Principles

A cozy, playable 3D evening bar game set in **Пинта Бар** (Batumi, Georgia), built in Blender + Three.js.

## What makes it this game
- **Place & mood:** Warm amber pendant lamps over wood paneling and brick inside, cool Black Sea twilight blue through the East windows, Batumi Boulevard outside (Alphabet Tower, seafront terrace).
- **Cast:** Play as **Valeko** (MIRROR hoodie) alongside real friends and bar regulars — Mikhail `'grold'` (bartender), Igor (regular), Alexey (booth buddy), Lena (jukebox regular), and Boris (bouncer).
- **Core loop:**
  1. Order Georgian/craft pours (`Пинта Тёмное`, `Amber Ale`, `Hazy Wheat`, `Golden Lager`, `Tasting Flight`, a Georgian wine list of `Saperavi`, `Rkatsiteli`, and `House Pour`, or `Borjomi & Khachapuri` to sober up).
  2. Build **Respect** (Legend at `200`) and **Buzz** (`0–100`): at `50%` Buzz Valeko drops into crawl mode; at `100%` he goes `WASTED` (ragdoll) and wakes on Batumi Boulevard with a hangover.
  3. Cause trouble (`G` punch) to raise wanted **Stars**; Boris chases and ejects you to the boulevard.
  4. Play bar mini-games (**Darts**, **Beer Pong**, **Arm-Wrestle**, **Pour Shift**) and control the live local `cliamp` jukebox (with synthesized fallback tracks).

## Non-goals
- Not a competitive multiplayer service, matchmaking backend, or monetized live-ops app.
- No heavy engine migration or build-time dependency bloat (keep Vite + vanilla Three.js + static GLBs).
- Source reference photos and master textures under `assets/` are never destructively overwritten by export/compression passes.
