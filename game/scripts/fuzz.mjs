#!/usr/bin/env node
/**
 * Deterministic Playwright monkey/fuzz smoke test for Pinta Bar Batumi.
 * Checks for console errors, NaN/Infinity physics state, out-of-bounds escapes,
 * and invalid stat ranges across random movement and action inputs.
 *
 * Usage:
 *   node scripts/fuzz.mjs [--steps 12] [--seed 1337] [--port 4187] [--session pinta-fuzz] [--url http://...]
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(GAME_DIR, 'dist');

function argValue(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const steps = Number(argValue('--steps', '12'));
const seed = Number(argValue('--seed', '1337'));
const port = Number(argValue('--port', '4187'));
const session = argValue('--session', 'pinta-fuzz');
const providedUrl = argValue('--url', '');

assert.ok(Number.isInteger(steps) && steps > 0 && steps <= 500, `invalid --steps '${steps}'`);
assert.ok(Number.isInteger(seed), `invalid --seed '${seed}'`);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, `invalid --port '${port}'`);

function pw(...pwArgs) {
  return execFileSync('playwright-cli', [`-s=${session}`, ...pwArgs], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function parsePwResult(out) {
  const marker = '### Result';
  const idx = out.indexOf(marker);
  const raw = idx >= 0 ? out.slice(idx + marker.length).trim() : out;
  const line = raw.split('\n### ')[0].trim();
  const parsed = JSON.parse(line);
  return typeof parsed === 'string' ? JSON.parse(parsed) : parsed;
}

function pwEval(expr) {
  return parsePwResult(pw('eval', `JSON.stringify((${expr}) ?? null)`));
}

function assertFinite(value, label, step) {
  assert.ok(typeof value === 'number' && Number.isFinite(value), `step ${step}: ${label} not finite (${value})`);
}

function checkInvariants(state, step) {
  assert.ok(state && typeof state === 'object', `step ${step}: missing state snapshot`);
  assert.ok(typeof state.phase === 'string' && state.phase.length > 0, `step ${step}: invalid phase`);
  assertFinite(state.playerPos?.x, 'playerPos.x', step);
  assertFinite(state.playerPos?.z, 'playerPos.z', step);
  assertFinite(state.playerYaw, 'playerYaw', step);
  assertFinite(state.cameraYaw, 'cameraYaw', step);
  assertFinite(state.buzz, 'buzz', step);
  assertFinite(state.hangover, 'hangover', step);
  assertFinite(state.hp, 'hp', step);
  assertFinite(state.heat, 'heat', step);
  assertFinite(state.cash, 'cash', step);
  assertFinite(state.bankBalance, 'bankBalance', step);

  // Generous world envelope (bar + expanded Batumi Boulevard promenade).
  assert.ok(Math.abs(state.playerPos.x) <= 60, `step ${step}: player x escaped bounds (${state.playerPos.x})`);
  assert.ok(Math.abs(state.playerPos.z) <= 80, `step ${step}: player z escaped bounds (${state.playerPos.z})`);
  assert.ok(state.buzz >= -0.1 && state.buzz <= 100.1, `step ${step}: buzz out of range (${state.buzz})`);
  assert.ok(state.hp >= 0 && state.hp <= (state.maxHp || 100) + 0.1, `step ${step}: hp out of range (${state.hp})`);
  assert.ok(state.cash >= 0 && state.bankBalance >= 0, `step ${step}: negative balance (${state.cash}, ${state.bankBalance})`);

  if (state.bouncerPos) {
    assertFinite(state.bouncerPos.x, 'bouncerPos.x', step);
    assertFinite(state.bouncerPos.z, 'bouncerPos.z', step);
  }
  if (state.dogPos) {
    assertFinite(state.dogPos.x, 'dogPos.x', step);
    assertFinite(state.dogPos.z, 'dogPos.z', step);
  }
}

async function waitForServer(url, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function waitForApp(timeoutMs = 35_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (pwEval('Boolean(window.__pintaInfo && window.__pintaState)')) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for window.__pintaInfo / window.__pintaState');
}

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
const ACTION_KEYS = ['KeyE', 'KeyG', 'KeyB', 'KeyP', 'KeyV', 'Escape', 'Enter', 'Space'];

async function main() {
  let serverProc = null;
  const url = providedUrl || `http://127.0.0.1:${port}`;
  if (!providedUrl) {
    assert.ok(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'game/dist missing — run `npm run build` first');
    serverProc = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], {
      cwd: GAME_DIR,
      stdio: 'ignore',
    });
    await waitForServer(url);
  }

  try {
    pw('open', 'about:blank');
    pw('resize', '1280', '720');
    pw('route', '**/api/cliamp/**', '--body', '{"online":false,"state":"offline","items":[]}', '--content-type', 'application/json', '--status', '200');
    pw('goto', url);
    await waitForApp();
    pwEval('document.getElementById("play-btn")?.click()');
    await new Promise((r) => setTimeout(r, 400));

    // Run the fuzz loop inside a single browser session call to avoid per-step CLI startup cost.
    const entries = parsePwResult(
      pw(
        'run-code',
        `async (page) => {
          let a = ${seed};
          const rand = () => {
            let t = (a += 0x6d2b79f5);
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
          };
          const moveKeys = ${JSON.stringify(MOVE_KEYS)};
          const actionKeys = ${JSON.stringify(ACTION_KEYS)};
          const held = new Set();
          const out = [];
          const snap = async () => page.evaluate(() => window.__pintaState?.() ?? null);
          try {
            out.push({ step: 0, state: await snap() });
            for (let step = 1; step <= ${steps}; step++) {
              const r = rand();
              if (r < 0.55) {
                const key = moveKeys[Math.floor(rand() * moveKeys.length)];
                await page.keyboard.down(key);
                held.add(key);
                await page.waitForTimeout(80 + Math.floor(rand() * 140));
                await page.keyboard.up(key);
                held.delete(key);
              } else if (r < 0.92) {
                const key = actionKeys[Math.floor(rand() * actionKeys.length)];
                await page.keyboard.press(key);
                await page.waitForTimeout(80);
              } else {
                const prev = out[out.length - 1].state;
                await page.keyboard.press(prev?.phase === 'busted' ? 'KeyR' : 'Escape');
                await page.waitForTimeout(80);
              }
              out.push({ step, state: await snap() });
            }
          } finally {
            for (const k of held) {
              try { await page.keyboard.up(k); } catch {}
            }
          }
          return JSON.stringify(out);
        }`
      )
    );

    const phaseSet = new Set();
    let lastState = null;
    for (const { step, state } of entries) {
      checkInvariants(state, step);
      phaseSet.add(state.phase);
      lastState = state;
    }

    const consoleOut = pw('console', 'error');
    const errLines = consoleOut
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^\[ERROR\]|^Error\b/i.test(l) && !/\/api\/mp\b|WebSocket/i.test(l));
    assert.equal(errLines.length, 0, `unexpected console errors:\n${errLines.join('\n')}`);

    console.log(
      `[ok] fuzz passed (steps=${steps}, seed=${seed}, phases=${[...phaseSet].sort().join(',')}, pos=${lastState.playerPos.x},${lastState.playerPos.z}, consoleErrors=0)`
    );
  } finally {
    try { pw('close'); } catch {}
    if (serverProc && !serverProc.killed) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
