#!/usr/bin/env node
/**
 * Deterministic Playwright monkey/fuzz smoke test for Pinta Bar Batumi.
 * Checks for console errors, NaN/Infinity physics state, out-of-bounds escapes,
 * and invalid stat ranges across random movement and action inputs.
 *
 * Usage:
 *   node scripts/fuzz.mjs [--steps 12] [--seed 1337] [--port 4187] [--session pinta-fuzz] [--url http://...]
 *   node scripts/fuzz.mjs --self-test
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const GAME_DIR = path.resolve(path.dirname(SCRIPT_PATH), '..');
const DIST_DIR = path.join(GAME_DIR, 'dist');

function argValue(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const isSelfTest = process.argv.includes('--self-test');
const steps = Number(argValue('--steps', '12'));
const seed = Number(argValue('--seed', '1337'));
const port = Number(argValue('--port', '4187'));
const session = argValue('--session', 'pinta-fuzz');
const providedUrl = argValue('--url', '');

if (!isSelfTest) {
  assert.ok(Number.isInteger(steps) && steps > 0 && steps <= 500, `invalid --steps '${steps}'`);
  assert.ok(Number.isInteger(seed), `invalid --seed '${seed}'`);
  assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, `invalid --port '${port}'`);
}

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
  assert.ok(state.hangover >= 0 && state.hangover <= 100, `step ${step}: hangover out of range (${state.hangover})`);
  assert.ok(state.heat >= 0 && state.heat <= 5, `step ${step}: heat out of range (${state.heat})`);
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

function countConsoleErrors(consoleOut) {
  const lines = String(consoleOut || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const errLines = lines.filter((l) => /^\[ERROR\]|^Error\b/i.test(l));
  const nonWsErrLines = errLines.filter((l) => !/\/api\/mp\b|WebSocket/i.test(l));
  const summary = String(consoleOut || '').match(/Errors:\s*(\d+)/);
  if (summary) {
    const reported = Number(summary[1]);
    // If individual error lines are present and all are offline WS noise, ignore them;
    // otherwise trust the summary count so summary-only failures are never masked.
    if (errLines.length > 0 && nonWsErrLines.length === 0 && errLines.length >= reported) return 0;
    return Math.max(reported, nonWsErrLines.length);
  }
  return nonWsErrLines.length;
}

function assertPortFree(targetPort) {
  return new Promise((resolve, reject) => {
    const tester = net.createServer();
    tester.once('error', (err) => {
      reject(new Error(`Port ${targetPort} is already in use (${err.code || err.message}); pass a free --port or --url`));
    });
    tester.once('listening', () => {
      tester.close(() => resolve());
    });
    tester.listen(targetPort, '127.0.0.1');
  });
}

async function waitForServer(url, proc = null, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc && proc.exitCode !== null) {
      throw new Error(`Preview server exited early with code ${proc.exitCode}`);
    }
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

async function runSelfTests() {
  const base = {
    phase: 'playing',
    playerPos: { x: 0, z: 0 },
    playerYaw: 0,
    cameraYaw: 0,
    buzz: 0,
    hangover: 0,
    hp: 100,
    maxHp: 100,
    heat: 0,
    cash: 50,
    bankBalance: 300,
  };
  checkInvariants(base, 0);
  assert.throws(() => checkInvariants({ ...base, hangover: -1 }, 1), /hangover out of range/);
  assert.throws(() => checkInvariants({ ...base, hangover: 101 }, 1), /hangover out of range/);
  assert.throws(() => checkInvariants({ ...base, heat: -0.1 }, 1), /heat out of range/);
  assert.throws(() => checkInvariants({ ...base, heat: 5.5 }, 1), /heat out of range/);

  assert.equal(countConsoleErrors('Errors: 0'), 0);
  assert.equal(countConsoleErrors('Errors: 2'), 2);
  assert.equal(countConsoleErrors('[ERROR] boom'), 1);
  assert.equal(countConsoleErrors('Errors: 1\n[ERROR] WebSocket connection to ws://127.0.0.1/api/mp failed'), 0);
  assert.equal(countConsoleErrors('Errors: 2\n[ERROR] WebSocket failed\n[ERROR] TypeError: bad'), 2);

  // Busy-port detection and early server-exit detection.
  const blocker = net.createServer();
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  const busyPort = blocker.address().port;
  try {
    await assert.rejects(() => assertPortFree(busyPort), /already in use/);
  } finally {
    await new Promise((resolve) => blocker.close(resolve));
  }
  await assertPortFree(busyPort);
  const deadProc = { exitCode: 1 };
  await assert.rejects(() => waitForServer(`http://127.0.0.1:${busyPort}`, deadProc, 500), /exited early/);

  console.log('[ok] fuzz self-tests passed');
}

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
const ACTION_KEYS = ['KeyE', 'KeyG', 'KeyB', 'KeyP', 'KeyV', 'Escape', 'Enter', 'Space'];

async function main() {
  if (isSelfTest) {
    await runSelfTests();
    return;
  }

  let serverProc = null;
  const url = providedUrl || `http://127.0.0.1:${port}`;
  if (!providedUrl) {
    assert.ok(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'game/dist missing — run `npm run build` first');
    await assertPortFree(port);
    serverProc = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], {
      cwd: GAME_DIR,
      stdio: 'ignore',
    });
    await waitForServer(url, serverProc);
  }

  try {
    pw('open', 'about:blank');
    pw('resize', '1280', '720');
    pw('route', '**/api/cliamp/**', '--body', '{"online":false,"state":"offline","items":[]}', '--content-type', 'application/json', '--status', '200');
    pw('goto', url);
    await waitForApp();
    pwEval('document.getElementById("play-btn")?.click()');
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(pwEval('window.__pintaState().phase'), 'playing', 'game did not start after clicking play');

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
    const errorCount = countConsoleErrors(consoleOut);
    assert.equal(errorCount, 0, `unexpected console errors (${errorCount}):\n${consoleOut}`);

    console.log(
      `[ok] fuzz passed (steps=${steps}, seed=${seed}, phases=${[...phaseSet].sort().join(',')}, pos=${lastState.playerPos.x},${lastState.playerPos.z}, consoleErrors=0)`
    );
  } finally {
    try { pw('close'); } catch {}
    if (serverProc && !serverProc.killed) serverProc.kill('SIGTERM');
  }
}

export { assertPortFree, checkInvariants, countConsoleErrors, waitForServer };

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
