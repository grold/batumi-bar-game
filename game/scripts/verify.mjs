#!/usr/bin/env node
/**
 * End-to-end verification for Pinta Bar Batumi:
 *  1. Static contract: DEFAULT_LAYOUT matches normalizeLayout(bar_layout.json)
 *  2. Asset contract: referenced GLBs exist, valid GLB v2 headers, total <= 10 MB
 *  3. Runtime smoke (unless --static-only): headless Chromium via playwright-cli
 *     verifying no fallbacks, required clips, movement/punch, render stats,
 *     zero console errors, and screenshots.
 *     Isolation flags: --port <n>, --session <name>, --url <preview>, --screenshots-dir <dir>.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeLayout } from '../src/assets.js';
import { BEER_MENU, DEFAULT_LAYOUT } from '../src/config.js';
import {
  ATM_COLLIDER,
  ATM_INTERACTABLE,
  ATM_START_BALANCE,
  ATM_WITHDRAWALS,
  applyAtmWithdraw,
} from '../src/atm.js';
import {
  ALEXEY_SEATED_TALK_RADIUS,
  ALEXEY_TALK_RADIUS,
  isAlexeyNearby,
  shouldOfferHeroBoothPrompt,
} from '../src/hero_booth.js';
import {
  BAR_TOP,
  BAR_TOP_Y,
  clampToBarTop,
  createBarStoolSeats,
  isInBarZone,
} from '../src/bar_stools.js';
import {
  applyNardiMove,
  createNardiGame,
  nardiFilteredMoves,
  nardiPayout,
  startNardiTurn,
} from '../src/nardi.js';
import {
  createBoothTableState,
  parkHeldDrink,
  takeParkedDrink,
  tickBoothTables,
} from '../src/booth_tables.js';
import { createLoadingTracker } from '../src/loading.js';

const GAME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(GAME_DIR, 'public');
const DIST_DIR = path.join(GAME_DIR, 'dist');
const LAYOUT_PATH = path.join(PUBLIC_DIR, 'bar_layout.json');
const MAX_GLB_BYTES = 10_000_000;
const REQUIRED_PLAYER_CLIPS = ['Idle', 'Walk', 'Drink', 'Crawl', 'Punch'];

const args = process.argv.slice(2);
const staticOnly = args.includes('--static-only');
const urlIdx = args.indexOf('--url');
const providedUrl = urlIdx >= 0 ? args[urlIdx + 1] : null;
const shotIdx = args.indexOf('--screenshots-dir');
const sessionIdx = args.indexOf('--session');
const SESSION = sessionIdx >= 0 ? String(args[sessionIdx + 1] || '') : 'pinta-verify';
assert.match(SESSION, /^[A-Za-z0-9._-]+$/, `invalid --session '${SESSION}'`);
const portIdx = args.indexOf('--port');
const previewPort = portIdx >= 0 ? Number(args[portIdx + 1]) : 4173;
assert.ok(Number.isInteger(previewPort) && previewPort > 0 && previewPort <= 65535, `invalid --port '${args[portIdx + 1]}'`);
const shotsDir = shotIdx >= 0 ? path.resolve(args[shotIdx + 1]) : path.join(os.tmpdir(), SESSION);

function near(a, b, tol = 1e-3) {
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol;
}

function angleNear(a, b, tol = 1e-3) {
  let diff = ((a - b + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= tol;
}

function deepCompareLayout(actual, expected, loc = 'layout') {
  if (typeof expected === 'number') {
    const ok = loc.endsWith('.yaw') ? angleNear(actual, expected) : near(actual, expected);
    assert.ok(ok, `${loc}: expected ${expected}, got ${actual}`);
    return;
  }
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual) && actual.length === expected.length, `${loc}: array length mismatch (${actual?.length} vs ${expected.length})`);
    for (let i = 0; i < expected.length; i++) deepCompareLayout(actual[i], expected[i], `${loc}[${i}]`);
    return;
  }
  if (expected && typeof expected === 'object') {
    assert.ok(actual && typeof actual === 'object', `${loc}: expected object, got ${typeof actual}`);
    const expKeys = Object.keys(expected).sort();
    const actKeys = Object.keys(actual).sort();
    assert.deepEqual(actKeys, expKeys, `${loc}: keys mismatch`);
    for (const k of expKeys) deepCompareLayout(actual[k], expected[k], `${loc}.${k}`);
    return;
  }
  assert.equal(actual, expected, `${loc}: expected ${expected}, got ${actual}`);
}

function checkStaticContracts() {
  const rawLayout = JSON.parse(fs.readFileSync(LAYOUT_PATH, 'utf8'));
  const normalized = normalizeLayout(rawLayout);
  deepCompareLayout(normalized, DEFAULT_LAYOUT);
  console.log('[ok] DEFAULT_LAYOUT matches normalizeLayout(bar_layout.json)');

  const refs = new Set([
    rawLayout.models?.barInterior,
    rawLayout.models?.player,
    ...Object.values(rawLayout.models?.beers || {}),
    ...(rawLayout.npcs || []).map((n) => n.model),
    ...BEER_MENU.map((b) => b.model).filter(Boolean),
  ]);

  let totalBytes = 0;
  for (const rel of [...refs].sort()) {
    assert.ok(rel, 'empty model path');
    const filePath = path.join(PUBLIC_DIR, rel.replace(/^\.\//, ''));
    assert.ok(fs.existsSync(filePath), `missing GLB: ${rel}`);
    const buf = fs.readFileSync(filePath);
    assert.ok(buf.length >= 20, `truncated GLB: ${rel}`);
    assert.equal(buf.readUInt32LE(0), 0x46546c67, `bad GLB magic: ${rel}`);
    assert.equal(buf.readUInt32LE(4), 2, `unsupported GLB version: ${rel}`);
    assert.equal(buf.readUInt32LE(8), buf.length, `GLB length header mismatch: ${rel}`);
    totalBytes += buf.length;
  }
  assert.ok(totalBytes <= MAX_GLB_BYTES, `GLB payload ${(totalBytes / 1e6).toFixed(2)} MB exceeds ${(MAX_GLB_BYTES / 1e6).toFixed(2)} MB budget`);
  console.log(`[ok] ${refs.size} GLBs valid, total ${(totalBytes / 1e6).toFixed(2)} MB (budget <= ${(MAX_GLB_BYTES / 1e6).toFixed(2)} MB)`);

  let nardi = startNardiTurn(createNardiGame(), [6, 5], 'p');
  const opening = nardiFilteredMoves(nardi, 'p');
  assert.ok(opening.some((m) => m.from === 0 && m.die === 6 && m.to === 6), 'nardi opening 6-move missing');
  nardi = applyNardiMove(nardi, opening.find((m) => m.die === 6), 'p');
  assert.equal(nardi.points[0].count, 4, 'nardi did not leave the head');
  assert.equal(nardi.points[6].owner, 'p', 'nardi checker did not land on point 6');
  const winPay = nardiPayout(true, 15);
  const lossPay = nardiPayout(false, 15);
  assert.equal(winPay.payout, 15);
  assert.equal(lossPay.payout, -15);
  console.log('[ok] pub nardi opening rules and payouts');

  const tables = createBoothTableState();
  assert.equal(tables.leftoverPresent, true);
  const quiet = tickBoothTables(tables, 18, { seatedBoothId: 'booth_0' });
  assert.ok(quiet.includes('quiet_sit'), 'quiet sit should fire after 18s in booth 1');
  assert.equal(tickBoothTables(tables, 4, { seatedBoothId: 'booth_0' }).includes('quiet_sit'), false);
  parkHeldDrink(tables, { id: 'stout', name: 'Пинта Тёмное', sipsLeft: 3, maxSips: 4 });
  tickBoothTables(tables, 0.1, { outside: true, heat: 0 });
  const cleared = tickBoothTables(tables, 0.1, { outside: false, heat: 2.1 });
  assert.ok(cleared.includes('coat_cleared'), 'parked drink should clear at 2+ stars after boulevard trip');
  assert.equal(tables.parkedDrink, null);
  parkHeldDrink(tables, { id: 'lager', name: 'Golden Lager', sipsLeft: 2, maxSips: 4 });
  const taken = takeParkedDrink(tables);
  assert.equal(taken.sipsLeft, 2);
  console.log('[ok] booth table quiet-sit and coat-check state');
}

function checkTbcAtm() {
  assert.equal(ATM_INTERACTABLE.type, 'atm');
  assert.ok(ATM_COLLIDER.minX < -5.8 && ATM_COLLIDER.maxZ < -4.8, 'ATM should sit in the northwest corner left of the bar');
  assert.deepEqual(ATM_WITHDRAWALS, [20, 50, 100]);

  const start = applyAtmWithdraw({ cash: 120, bankBalance: ATM_START_BALANCE, amount: 50 });
  assert.equal(start.ok, true);
  assert.equal(start.cash, 170);
  assert.equal(start.bankBalance, ATM_START_BALANCE - 50);

  const broke = applyAtmWithdraw({ cash: 120, bankBalance: 10, amount: 20 });
  assert.equal(broke.ok, false);
  assert.equal(broke.cash, 120);
  assert.equal(broke.bankBalance, 10);

  const invalid = applyAtmWithdraw({ cash: 120, bankBalance: ATM_START_BALANCE, amount: 15 });
  assert.equal(invalid.ok, false);
  console.log('[ok] TBC ATM withdraw rules and northwest placement');
}

function checkHeroBoothPrompt() {
  const layout = normalizeLayout(JSON.parse(fs.readFileSync(LAYOUT_PATH, 'utf8')));
  const aisleAtHeroSeat = { x: -4.71, z: 1.8 };
  const spawn = { x: 0, z: 1.5 };
  const photoSeat = { boothId: 'booth_1' };
  const otherSeat = { boothId: 'booth_0' };
  const alexeyHome = [{ id: 'npc_buddy', pos: { x: -4.4, z: 1.8 } }];
  const seatedPhotoPos = { x: -6.58, z: 1.8 };

  assert.equal(
    shouldOfferHeroBoothPrompt({ playerPos: aisleAtHeroSeat, layout }),
    true,
    'standing at Booth #2 should open the flight/Alexey/seat table menu'
  );
  assert.equal(
    shouldOfferHeroBoothPrompt({ playerPos: spawn, layout }),
    false,
    'spawn should not open the Booth #2 table menu'
  );
  assert.equal(
    shouldOfferHeroBoothPrompt({ seatedSeat: photoSeat }),
    true,
    'sitting in Booth #2 should keep table interactions available'
  );
  assert.equal(
    shouldOfferHeroBoothPrompt({ seatedSeat: otherSeat }),
    false,
    'sitting in Booth #1 should still be stand-up only'
  );
  assert.equal(
    isAlexeyNearby(seatedPhotoPos, alexeyHome, ALEXEY_TALK_RADIUS),
    false,
    'photo-seat cushion is just outside the standing Alexey talk radius'
  );
  assert.equal(
    isAlexeyNearby(seatedPhotoPos, alexeyHome, ALEXEY_SEATED_TALK_RADIUS),
    true,
    'seated Booth #2 should still reach Alexey across the table'
  );
  console.log('[ok] Booth #2 table prompt stays available over seat-only markers');
}

function checkBarStoolsAndDance() {
  const seats = createBarStoolSeats(DEFAULT_LAYOUT);
  assert.equal(seats.length, 4, 'expected 4 bar stools');
  for (const seat of seats) {
    assert.equal(seat.kind, 'bar_stool');
    assert.equal(seat.yaw, 0, 'bar stools should face the bar');
    assert.ok(seat.pos[1] > 0.7, 'bar stool seat height should be high-chair height');
    assert.ok(isInBarZone({ x: seat.pos[0], z: seat.pos[2] + 0.2 }));
  }
  const clamped = clampToBarTop({ x: 9, z: -9 });
  assert.equal(clamped.x, BAR_TOP.maxX);
  assert.equal(clamped.z, BAR_TOP.minZ);
  assert.equal(BAR_TOP_Y, 1.08);
  console.log('[ok] Bar stool seats and bar-top dance clamp');
}

function checkLoadingTracker() {
  const tracker = createLoadingTracker([
    { id: 'bar', label: 'Loading bar…', weight: 0.6 },
    { id: 'player', label: 'Loading Valeko…', weight: 0.2 },
    { id: 'setup', label: 'Setting up scene…', weight: 0.2 },
  ]);
  assert.equal(tracker.getState().percent, 0);

  // Byte-level progress clamps > total and stays strictly monotonic
  tracker.setProgress('bar', 50, 100, true);
  assert.equal(tracker.getState().percent, 30);
  tracker.setProgress('bar', 20, 100, true);
  assert.equal(tracker.getState().percent, 30, 'loading progress must not move backwards');
  tracker.setProgress('bar', 150, 100, true);
  assert.equal(tracker.getState().percent, 60, 'byte progress must clamp at 100% of task weight');

  // Missing total / lengthComputable=false falls back cleanly to completed-step count
  tracker.setProgress('player', 500, 0, false);
  assert.equal(tracker.getState().percent, 60, 'missing Content-Length must not produce NaN or drop progress');
  tracker.complete('bar');
  tracker.complete('player');
  assert.equal(tracker.getState().percent, 80);
  assert.equal(tracker.getState().done, false);

  // Error state surfaces message without marking done
  tracker.fail(new Error('WebGL unavailable'));
  const errState = tracker.getState();
  assert.equal(errState.error, 'WebGL unavailable');
  assert.equal(errState.done, false);
  assert.equal(errState.percent, 80);

  // Reset restores clean 100% completion path
  tracker.reset();
  assert.equal(tracker.getState().percent, 0);
  assert.equal(tracker.getState().error, null);
  tracker.complete('bar');
  tracker.complete('player');
  tracker.complete('setup');
  assert.equal(tracker.getState().percent, 100);
  assert.equal(tracker.getState().done, true);
  console.log('[ok] Loading progress tracker (bytes, step fallback, monotonicity, error state)');
}

function pw(...pwArgs) {
  return execFileSync('playwright-cli', [`-s=${SESSION}`, ...pwArgs], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function pwScreenshot(filePath) {
  pw('run-code', `async (page) => { await page.screenshot({ path: ${JSON.stringify(filePath)}, timeout: 30000 }); }`);
}

function pwEval(expr) {
  const out = pw('eval', `JSON.stringify((${expr}) ?? null)`);
  const marker = '### Result';
  const idx = out.indexOf(marker);
  const raw = idx >= 0 ? out.slice(idx + marker.length).trim() : out;
  const line = raw.split('\n### ')[0].trim();
  const parsed = JSON.parse(line);
  return typeof parsed === 'string' ? JSON.parse(parsed) : parsed;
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

async function waitForApp(timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const ready = pwEval('Boolean(window.__pintaInfo && window.__pintaState)');
      if (ready) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for window.__pintaInfo / window.__pintaState');
}

async function runSmokeTest() {
  let serverProc = null;
  const url = providedUrl || `http://127.0.0.1:${previewPort}`;
  if (!providedUrl) {
    assert.ok(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'game/dist missing — run `npm run build` first');
    serverProc = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(previewPort), '--strictPort', '--bypass-lock'], {
      cwd: GAME_DIR,
      stdio: 'ignore',
    });
    await waitForServer(url);
  }

  fs.mkdirSync(shotsDir, { recursive: true });
  try {
    pw('open', 'about:blank');
    pw('resize', '1280', '720');
    // Mock local PipeWire bridge offline so missing host cliamp does not trigger false console errors.
    pw('route', '**/api/cliamp/**', '--body', '{"online":false,"state":"offline","items":[]}', '--content-type', 'application/json', '--status', '200');
    pw('goto', url);
    await waitForApp();
    await new Promise((r) => setTimeout(r, 500));

    const info = pwEval('window.__pintaInfo');
    assert.equal(info.barIsFallback, false, 'bar_interior.glb fell back to procedural box');
    assert.equal(info.playerIsFallback, false, 'player.glb fell back to procedural rig');
    assert.equal(info.playerHasSocket, true, 'player missing hand/drink socket');
    for (const clip of REQUIRED_PLAYER_CLIPS) {
      assert.ok(info.playerClips.includes(clip), `player missing animation clip: ${clip}`);
    }
    assert.equal(info.npcs.length, 5, `expected 5 NPCs, got ${info.npcs.length}`);
    for (const npc of info.npcs) {
      assert.equal(npc.fallback, false, `${npc.id} fell back to procedural rig`);
      assert.ok(npc.clips.length > 0, `${npc.id} has no animation clips`);
    }

    const titleState = pwEval('window.__pintaState()');
    assert.equal(titleState.phase, 'title', `expected initial phase 'title', got '${titleState.phase}'`);
    const readyUi = pwEval(`({
      playDisabled: Boolean(document.querySelector('#play-btn')?.disabled),
      loadingHidden: Boolean(document.querySelector('#loading-screen')?.classList.contains('hidden')),
      loadingPercent: document.querySelector('#loading-percent')?.textContent?.trim() || '',
    })`);
    assert.equal(readyUi.playDisabled, false, '#play-btn should be enabled once boot finishes');
    assert.equal(readyUi.loadingHidden, true, '#loading-screen should be hidden after fade-out');
    assert.equal(readyUi.loadingPercent, '100%', `expected loading screen to finish at 100%, got '${readyUi.loadingPercent}'`);
    pwScreenshot(path.join(shotsDir, '01_title.png'));

    pwEval("document.querySelector('#play-btn').click()");
    await new Promise((r) => setTimeout(r, 400));
    const beforeMove = pwEval('window.__pintaState()');
    assert.equal(beforeMove.phase, 'playing', `expected phase 'playing' after click, got '${beforeMove.phase}'`);

    const stats = pwEval('window.__pintaInfo.getRenderStats()');
    assert.ok(stats && stats.calls > 0 && stats.triangles > 0, `unexpected render stats: ${JSON.stringify(stats)}`);
    console.log(`[ok] render stats: calls=${stats.calls} triangles=${stats.triangles} geometries=${stats.geometries} textures=${stats.textures}`);

    pw('keydown', 'KeyW');
    let afterMove = beforeMove;
    let moved = 0;
    const moveDeadline = Date.now() + 8000;
    while (Date.now() < moveDeadline && moved <= 0.2) {
      await new Promise((r) => setTimeout(r, 300));
      afterMove = pwEval('window.__pintaState()');
      moved = Math.hypot(afterMove.playerPos.x - beforeMove.playerPos.x, afterMove.playerPos.z - beforeMove.playerPos.z);
    }
    pw('keyup', 'KeyW');
    assert.ok(Number.isFinite(afterMove.playerPos.x) && Number.isFinite(afterMove.playerPos.z), 'playerPos contains NaN');
    assert.ok(moved > 0.2, `player barely moved after KeyW (${moved.toFixed(3)} m)`);

    pw('press', 'KeyG');
    await new Promise((r) => setTimeout(r, 300));
    const afterPunch = pwEval('window.__pintaState()');
    assert.ok(Number.isFinite(afterPunch.playerPos.x) && Number.isFinite(afterPunch.playerPos.z), 'playerPos NaN after punch');
    pwScreenshot(path.join(shotsDir, '02_playing.png'));

    const consoleOut = pw('console', 'error');
    const errorsMatch = consoleOut.match(/Errors:\s*(\d+)/);
    const errorCount = errorsMatch ? Number(errorsMatch[1]) : (consoleOut.includes('[ERROR]') ? 1 : 0);
    assert.equal(errorCount, 0, `console errors detected:\n${consoleOut}`);
    console.log(`[ok] playwright smoke passed (moved=${moved.toFixed(2)}m, consoleErrors=0, shots=${shotsDir})`);
  } finally {
    try { pw('close'); } catch {}
    if (serverProc) {
      serverProc.kill('SIGTERM');
    }
  }
}

checkStaticContracts();
checkTbcAtm();
checkHeroBoothPrompt();
checkBarStoolsAndDance();
checkLoadingTracker();
if (!staticOnly) {
  await runSmokeTest();
}
