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
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import {
  applyNpcHeadLookAt,
  createBeerInstance,
  normalizeLayout,
  restoreNpcHeadLookAt,
  updateFallbackPose,
} from '../src/assets.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { BEER_MENU, DEFAULT_LAYOUT, WINE_MENU, findDrink } from '../src/config.js';
import { GameSimulation } from '../src/gameplay.js';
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
  getPlayerLookTargetY,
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
import {
  COASTER_FIDGET_COOLDOWN_SEC,
  COASTER_WAGER,
  COASTER_WAGER_COOLDOWN_SEC,
  HIGHTOP_INTERACT_RADIUS,
  HIGHTOP_TABLES,
  HIGHTOP_TABLE_IDS,
  HIGHTOP_TOP_Y,
  SNACK_BUZZ_DELTA,
  SNACK_COOLDOWN_SEC,
  SNACK_HP_DELTA,
  TOAST_COOLDOWN_SEC,
  buildHighTopInteractables,
  buildHighTopTables,
  claimHighTopSnack,
  claimHighTopToast,
  clearHighTopClearedFlag,
  createHighTopTableState,
  findNearbyHighTopRegulars,
  getHighTopEntry,
  getHighTopPromptLabel,
  parkHighTopDrink,
  resolveCoasterFlick,
  resolveHighTopDefs,
  swapHighTopDrink,
  takeHighTopDrink,
  tickHighTopTables,
} from '../src/hightop_tables.js';
import { createLoadingTracker } from '../src/loading.js';
import {
  DEFAULT_JUKEBOX_POS,
  DEFAULT_TV_POS,
  computeSeaAmbience,
  computeSpatialAudio,
  detectFootstepSurface,
  resolveJukeboxPos,
} from '../src/spatial_audio.js';
import {
  DOG_SHELTER_POS,
  DRY_BENCH_HANGOVER,
  JOHNSON_SHELTER_POS,
  RAIN_FADE_SEC,
  RAIN_START_TOAST,
  RAIN_STOP_TOAST,
  WET_BENCH_HANGOVER,
  applyRainToAtmosphere,
  computeRainAudio,
  createWeatherScheduler,
  getBenchWeather,
  isDryNight,
  johnsonBlocksDoor,
  rainDropHitsGround,
  sampleRainTarget,
  seaAirZoneLabel,
  stepRainIntensity,
} from '../src/weather.js';
import * as THREE from 'three';
import {
  CONFETTI_BOUNDS,
  PHOTO_FOV_BOOTH,
  PHOTO_FOV_DEFAULT,
  PHOTO_FOV_ROAM,
  createConfettiPoolState,
  createPartyFx,
  createPhotoModeState,
} from '../src/party_fx.js';
import {
  PHOTO_WALL_CAP,
  PHOTO_WALL_SLOTS,
  createPhotoBooth,
  createPhotoWall,
  isBlankPixels,
  photoFileName,
} from '../src/photo_save.js';
import {
  CYCLE_PHASES,
  DEFAULT_PHASE_DURATION_SEC,
  HAPPY_HOUR_DISCOUNT,
  MATCH_DURATION_SEC,
  MATCH_PROMO_DISCOUNT,
  MATCH_START_OFFSET_SEC,
  createAtmosphereScheduler,
  getEffectiveDrinkPrice,
  getNightPhase,
  sampleAtmosphereState,
  sampleMatchState,
  shouldEmitEventPopup,
} from '../src/atmosphere.js';
import {
  createMatchWatchController,
  isMatchBettingOpen,
  isMatchWatchWindow,
  isNearTv,
} from '../src/match_watch.js';
import {
  DOG_FEED_COST,
  JOHNSON_AMBIENT_LINES,
  JOHNSON_INTERACT_RADIUS,
  JOHNSON_TIP_COST,
  JOHNSON_WAYPOINTS,
  STREET_BOUNDS,
  STREET_COLLIDERS,
  STREET_FOOD_MENU,
  STRAY_DOG_WAYPOINTS,
  applyDogInteraction,
  applyJohnsonInteraction,
  applyStreetFoodOrder,
  clampToStreetBounds,
  createJohnsonState,
  createStrayDogState,
  tickJohnson,
  tickStrayDog,
} from '../src/boulevard_street.js';
import {
  KARAOKE_COLLIDER,
  KARAOKE_DEFAULT_BPM,
  KARAOKE_INTERACTABLE,
  KARAOKE_MIC_POS,
  KARAOKE_SONGS,
  createKaraokeSession,
  finishKaraokeSession,
  hitKaraokeNote,
  resolveKaraokeBpm,
  tickKaraokeSession,
} from '../src/karaoke.js';
import {
  SUPRA_COST,
  SUPRA_TABLES,
  SUPRA_TOASTS,
  advanceSupraToast,
  buildSupraProps,
  canStartSupra,
  cancelSupraState,
  computeSupraRewards,
  getSupraGatherSlots,
  isRhythmSweetSpot,
  startSupra,
} from '../src/supra.js';
import {
  DUEL_GAMES,
  MAX_DUEL_BET,
  MIN_DUEL_BET,
  QUICK_EMOTES,
  computeArmWrestleDuelScore,
  computeDuelPayout,
  createDuelRecord,
  sanitizeDuelGame,
  sanitizeDuelScore,
  sanitizeEmote,
  sanitizePartyEvent,
  transitionDuelState,
  validateDuelBet,
} from '../src/mp_social.js';
import {
  MAX_BEER_PONG_SCORE,
  MAX_DARTS_SCORE,
  STORAGE_KEY,
  buildLocalLeaderboardEntry,
  createDefaultProgression,
  loadProgression,
  mergeLeaderboardEntries,
  purchaseCosmetic,
  recordMiniGameScore,
  sanitizePlayerName,
  saveProgression,
  syncCosmeticUnlocks,
  toggleCosmetic,
} from '../src/progression.js';
import { startMultiplayerServer } from '../multiplayer-server.mjs';
import { checkControlRequest, parseBridgeHost } from '../cliamp-stream.mjs';
import { parseBridgeUrl, resolveAppVersion } from '../vite.config.js';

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
    './models/npc_johnson.glb',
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

// Drives the real menu and sip methods on a bare GameSimulation, so CI covers them without a browser.
function makeDrinkSim(overrides = {}) {
  const noop = () => {};
  const sim = Object.assign(Object.create(GameSimulation.prototype), {
    phase: 'playing',
    cash: 200,
    respect: 0,
    buzz: 0,
    heat: 1,
    hangover: 0,
    pintsOrdered: 0,
    drinkTimer: 0,
    heldDrink: null,
    legendReached: true,
    atmosphereState: null,
    seatedSeat: null,
    bartender: null,
    minigames: {},
    player: { root: new THREE.Group(), handSocket: null },
    sound: new Proxy({}, { get: () => noop }),
    spawnPlayerBubble: noop,
    menu: null,
    ...overrides,
  });
  sim.hud = { setPhase: noop, pushToast: noop, openMenu: (menu) => { sim.menu = menu; } };
  return sim;
}

function pickMenuOption(sim, title) {
  const opt = sim.menu.options.find((o) => o.title.startsWith(title));
  assert.ok(opt, `menu option missing: ${title} (have ${sim.menu.options.map((o) => o.title).join(' | ')})`);
  assert.ok(!opt.disabled, `menu option disabled: ${title}`);
  opt.onSelect();
}

async function checkWineList() {
  assert.deepEqual(WINE_MENU.map((w) => w.id), ['saperavi', 'rkatsiteli', 'house_wine']);
  const [saperavi, rkatsiteli, house] = WINE_MENU;
  assert.ok(house.price < saperavi.price && house.price < rkatsiteli.price, 'house pour should be the cheap wine');
  assert.ok(house.sips < saperavi.sips && house.sips < rkatsiteli.sips, 'house pour should have fewer sips');
  assert.ok(rkatsiteli.buzzPerSip < saperavi.buzzPerSip, 'Rkatsiteli should be lighter than Saperavi');
  const ids = [...BEER_MENU, ...WINE_MENU].map((d) => d.id);
  assert.equal(new Set(ids).size, ids.length, 'drink ids must be unique');
  for (const id of ids) assert.equal(findDrink(id)?.id, id, `findDrink misses ${id}`);

  const manual = fs.readFileSync(path.join(GAME_DIR, '..', 'docs', 'MANUAL.md'), 'utf8');
  for (const w of WINE_MENU) {
    const total = (n) => Math.round(n * w.sips);
    assert.ok(w.subtitle.includes(`+${total(w.buzzPerSip)}% Buzz, +${total(w.respectPerSip)} Rep`), `${w.id} menu totals drifted`);
    const row = `| **${w.name}** | \`${w.price}₾\` | ${w.sips} | \`+${w.buzzPerSip.toFixed(1)}%\` | \`+${w.respectPerSip}\` | \`${w.starsDelta.toFixed(2)}\` |`;
    assert.ok(manual.includes(row), `docs/MANUAL.md is missing: ${row}`);
  }

  for (const booth of [false, true]) {
    const where = booth ? 'booth' : 'bar';
    const sim = makeDrinkSim();
    const openRoot = () => (booth ? sim._openBoothTableOrderMenu() : sim._openBartenderMenu());
    const rootTitles = [...BEER_MENU.map((b) => b.name), 'Wine List →', ...(booth ? [] : ['Work a Pour Shift (+₾)'])];
    openRoot();
    assert.deepEqual(sim.menu.options.map((o) => o.title), rootTitles, `${where} menu lost an existing choice`);
    pickMenuOption(sim, 'Wine List');
    assert.deepEqual(sim.menu.options.slice(0, 3).map((o) => o.title), WINE_MENU.map((w) => w.name));
    assert.ok(sim.menu.options.length <= 6, 'wine menu should fit the 6-row menu');
    pickMenuOption(sim, '← Back');
    assert.deepEqual(sim.menu.options.map((o) => o.title), rootTitles, `${where} wine menu does not lead back`);

    for (const drink of [...BEER_MENU, ...WINE_MENU]) {
      const s = makeDrinkSim();
      if (booth) s._openBoothTableOrderMenu();
      else s._openBartenderMenu();
      if (drink.isWine) pickMenuOption(s, 'Wine List');
      pickMenuOption(s, drink.name);
      assert.equal(s.phase, 'playing', `${drink.id} order should close the menu`);
      assert.equal(s.heldDrink?.id, drink.id, `${where} order did not equip ${drink.id}`);
      assert.equal(s.cash, 200 - drink.price, `${where} ${drink.id} charged the wrong price`);
    }
  }

  for (const wine of WINE_MENU) {
    const sim = makeDrinkSim();
    sim._openWineMenu();
    pickMenuOption(sim, wine.name);
    await new Promise((r) => setTimeout(r, 0));
    const liquid = sim.heldDrink.instance.mesh.getObjectByName('LiquidMesh');
    const level = () => {
      liquid.geometry.computeBoundingBox();
      return liquid.geometry.boundingBox.max.y;
    };
    const { respect: orderRespect, heat: orderHeat } = sim;
    assert.equal(orderRespect, 8, 'wine should grant the usual order Respect');
    let prevLevel = level();
    for (let i = 1; i <= wine.sips; i++) {
      sim.drinkTimer = 0;
      sim.drinkSip();
      assert.ok(Math.abs(sim.buzz - wine.buzzPerSip * i) < 1e-9, `${wine.id} sip ${i} Buzz`);
      assert.ok(Math.abs(sim.respect - orderRespect - wine.respectPerSip * i) < 1e-9, `${wine.id} sip ${i} Respect`);
      assert.ok(Math.abs(sim.heat - Math.max(0, orderHeat + wine.starsDelta * i)) < 1e-9, `${wine.id} sip ${i} Trouble`);
      if (i < wine.sips) {
        assert.equal(sim.heldDrink.sipsLeft, wine.sips - i);
        assert.ok(level() < prevLevel, `${wine.id} glass did not drain on sip ${i}`);
        prevLevel = level();
      }
    }
    assert.equal(sim.heldDrink, null, `${wine.id} glass should clear after the last sip`);

    const wasted = makeDrinkSim({ buzz: 99 });
    let wastedCalls = 0;
    wasted.triggerWastedSequence = () => { wastedCalls += 1; };
    wasted.equipDrink(wine);
    wasted.drinkSip();
    assert.equal(wastedCalls, 1, `${wine.id} should be able to push Buzz to WASTED`);

    const broke = makeDrinkSim({ cash: wine.price - 1 });
    broke._openWineMenu();
    assert.equal(broke.menu.options.find((o) => o.title === wine.name).disabled, true, `${wine.id} should need ${wine.price}₾`);

    const { mesh } = await createBeerInstance(wine);
    assert.equal(mesh.name, 'WineGlass', `${wine.id} should use the shared wine glass`);
    assert.equal(mesh.userData.skipGoldenMug, true);
  }

  const promos = [
    ['Happy Hour', { drinkDiscount: HAPPY_HOUR_DISCOUNT, happyHourActive: true, promoLabel: '-25% HAPPY HOUR' }, 1 - HAPPY_HOUR_DISCOUNT],
    ['Dinamo match', { drinkDiscount: MATCH_PROMO_DISCOUNT, matchPromoActive: true, promoLabel: '-15% MATCH' }, 1 - MATCH_PROMO_DISCOUNT],
    ['floor', { drinkDiscount: 0.99 }, 0],
  ];
  for (const [label, atmosphereState, factor] of promos) {
    for (const wine of WINE_MENU) {
      const expected = Math.max(1, Math.round(wine.price * factor));
      assert.ok(expected < wine.price, `${label} should discount ${wine.id}`);
      for (const toBooth of [false, true]) {
        const sim = makeDrinkSim({ atmosphereState });
        sim._openWineMenu(toBooth);
        assert.equal(sim.menu.options.find((o) => o.title === wine.name).badge, `${expected}₾`, `${label} ${wine.id} menu price`);
        pickMenuOption(sim, wine.name);
        assert.equal(sim.cash, 200 - expected, `${label} ${wine.id} charged price`);
      }
    }
  }

  const tables = createBoothTableState();
  const parker = makeDrinkSim({ boothTables: { state: tables } });
  parker.equipDrink(saperavi);
  parker.drinkSip();
  parkHeldDrink(tables, parker.heldDrink);
  parker.clearHeldDrink();
  parker._handleParkedDrinkPrompt();
  assert.equal(parker.heldDrink?.isWine, true, 'parked wine should come back in a wine glass');
  assert.equal(parker.heldDrink.sipsLeft, saperavi.sips - 1);
  console.log('[ok] Wine list reachability (bar + booth), ordering, sips, promo price floor, and parked wine');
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
  assert.equal(getPlayerLookTargetY({}), 1.56);
  assert.equal(getPlayerLookTargetY({ isCrawling: true }), 0.52);
  assert.equal(getPlayerLookTargetY({ seatedSeat: { id: 'bar_stool_0' } }), 1.18);
  assert.equal(getPlayerLookTargetY({ dancingOnBar: true }), 1.56 + BAR_TOP_Y);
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

function checkSpatialAudio() {
  const jbPos = resolveJukeboxPos(DEFAULT_LAYOUT);
  assert.deepEqual(jbPos, DEFAULT_JUKEBOX_POS, 'jukebox position should match layout');

  // Distance attenuation (Jukebox & TV)
  const jbNear = computeSpatialAudio({ playerPos: { x: jbPos.x, z: jbPos.z + 0.5 }, cameraYaw: 0, outside: false, jukeboxPos: jbPos, tvPos: DEFAULT_TV_POS });
  const jbMid = computeSpatialAudio({ playerPos: { x: 0, z: 1.5 }, cameraYaw: 0, outside: false, jukeboxPos: jbPos, tvPos: DEFAULT_TV_POS });
  const jbFar = computeSpatialAudio({ playerPos: { x: -6.5, z: 4.5 }, cameraYaw: 0, outside: false, jukeboxPos: jbPos, tvPos: DEFAULT_TV_POS });
  assert.equal(jbNear.jukeboxGain, 1, 'jukebox gain should peak near the jukebox');
  assert.ok(jbNear.jukeboxGain > jbMid.jukeboxGain && jbMid.jukeboxGain > jbFar.jukeboxGain, 'jukebox should attenuate with distance');
  assert.ok(jbFar.jukeboxGain >= 0.4 && jbFar.jukeboxGain <= 1, 'indoor jukebox should remain audible in far booths');

  const tvNear = computeSpatialAudio({ playerPos: { x: DEFAULT_TV_POS.x, z: DEFAULT_TV_POS.z + 0.8 }, cameraYaw: 0, outside: false });
  const tvFar = computeSpatialAudio({ playerPos: { x: -6.0, z: 2.0 }, cameraYaw: 0, outside: false });
  const tvOut = computeSpatialAudio({ playerPos: { x: 0, z: 12.0 }, cameraYaw: Math.PI, outside: true });
  assert.equal(tvNear.tvGain, 1, 'tv gain should peak directly beside TV');
  assert.ok(tvFar.tvGain < 0.15, `tv gain should fade across room, got ${tvFar.tvGain}`);
  assert.equal(tvOut.tvGain, 0, 'tv murmur should be silent outdoors');

  // Stereo pan signs (facing -Z means +X is right; facing +Z means +X is left)
  const rightBar = computeSpatialAudio({ playerPos: { x: 0, z: 0 }, cameraYaw: 0, outside: false });
  assert.ok(rightBar.jukeboxPan > 0.25, `jukebox at +X should pan right when facing -Z, got ${rightBar.jukeboxPan}`);
  assert.ok(rightBar.tvPan > 0.5, `TV at +X should pan right when facing -Z, got ${rightBar.tvPan}`);
  const facingSea = computeSpatialAudio({ playerPos: { x: 0, z: 0 }, cameraYaw: Math.PI, outside: false });
  assert.ok(facingSea.jukeboxPan < -0.25, `jukebox at +X should pan left when facing +Z, got ${facingSea.jukeboxPan}`);
  assert.ok(facingSea.tvPan < -0.5, `TV at +X should pan left when facing +Z, got ${facingSea.tvPan}`);
  const centeredTv = computeSpatialAudio({ playerPos: { x: DEFAULT_TV_POS.x, z: 3.0 }, cameraYaw: 0, outside: false });
  assert.ok(Math.abs(centeredTv.tvPan) < 1e-3, `TV directly ahead should center-pan, got ${centeredTv.tvPan}`);

  // Indoor sea silence (strictly zero hiss competing with live cliamp)
  for (const z of [-4.0, 0.0, 1.5, 4.35, 4.8]) {
    const seaIn = computeSeaAmbience({ playerPos: { x: 0, z }, outside: false });
    assert.equal(seaIn.seaGain, 0, `seaGain must be strictly 0 indoors at z=${z}`);
    assert.equal(seaIn.gullGain, 0, `gullGain must be strictly 0 indoors at z=${z}`);
    assert.equal(seaIn.facadeMuffle, 0, `facadeMuffle must be strictly 0 indoors at z=${z}`);
  }

  // Smooth monotonic doorway crossfade
  const zs = [4.0, 4.8, 5.25, 5.55, 6.2, 7.25, 8.5, 9.5, 14.0];
  let prevSea = -1;
  for (const z of zs) {
    const sample = computeSeaAmbience({ playerPos: { x: -0.2, z }, outside: z > 5.55 });
    assert.ok(sample.seaGain >= prevSea, `seaGain must be monotonic across doorway at z=${z}`);
    if (prevSea >= 0) {
      assert.ok(sample.seaGain - prevSea <= 0.35, `seaGain step too abrupt ending at z=${z}: ${sample.seaGain - prevSea}`);
    }
    prevSea = sample.seaGain;
  }
  const terrace = computeSpatialAudio({ playerPos: { x: 0, z: 14.0 }, cameraYaw: Math.PI, outside: true });
  assert.equal(terrace.seaGain, 1, 'seaGain should reach 1.0 out on the terrace');
  assert.ok(terrace.gullGain > 0.8, `gullGain should be active on the terrace, got ${terrace.gullGain}`);
  const terraceRain = computeSpatialAudio({ playerPos: { x: 0, z: 14.0 }, cameraYaw: Math.PI, outside: true, rainIntensity: 1 });
  assert.ok(terraceRain.gullGain < terrace.gullGain * 0.5, `rain should quiet terrace gulls, got ${terraceRain.gullGain}`);
  assert.ok(terraceRain.rainGain > 0.12, `outdoor rain should be audible, got ${terraceRain.rainGain}`);
  const indoorRain = computeSpatialAudio({ playerPos: { x: 0, z: 1.5 }, cameraYaw: 0, outside: false, rainIntensity: 1 });
  assert.equal(indoorRain.gullGain, 0, 'indoor gulls stay silent in rain');
  assert.ok(indoorRain.rainGain > 0 && indoorRain.rainGain <= 0.06, `indoor rain patter must stay faint, got ${indoorRain.rainGain}`);
  assert.ok(terrace.jukeboxFilterHz < 2500, `jukebox should muffle outdoors, got ${terrace.jukeboxFilterHz}`);
  assert.ok(terrace.jukeboxGain < jbFar.jukeboxGain, 'outdoor jukebox should be quieter than indoor far booth');

  // Surface detection (wood indoors, stone outdoors)
  assert.equal(detectFootstepSurface({ x: 0, z: 1.5 }, false), 'wood');
  assert.equal(detectFootstepSurface({ x: -0.2, z: 4.35 }, false), 'wood');
  assert.equal(detectFootstepSurface({ x: -0.2, z: 7.25 }, true), 'stone');
  assert.equal(detectFootstepSurface({ x: 3.8, z: 13.8 }), 'stone');
  assert.equal(detectFootstepSurface({ x: NaN, z: Infinity }), 'wood');

  // NaN & missing-input safety
  const bad = computeSpatialAudio({ playerPos: { x: NaN, z: undefined }, cameraYaw: Infinity, outside: false });
  for (const [k, v] of Object.entries(bad)) {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `non-finite spatial field ${k}: ${v}`);
  }
  assert.ok(bad.jukeboxGain >= 0 && bad.jukeboxGain <= 1);
  assert.ok(bad.jukeboxPan >= -1 && bad.jukeboxPan <= 1);
  assert.ok(bad.tvGain >= 0 && bad.tvGain <= 1);
  assert.ok(bad.tvPan >= -1 && bad.tvPan <= 1);
  assert.equal(bad.seaGain, 0);
  assert.equal(bad.gullGain, 0);
  console.log('[ok] Spatial audio attenuation, pan signs, sea crossfade, surface & NaN safety');
}

function checkPartyFx() {
  // 1. Photo Mode pure state helper + FOV targets
  const photo = createPhotoModeState();
  assert.equal(photo.isPhotoMode(), false);
  assert.equal(photo.getTargetFov({ boothId: 'booth_1', isHeroPhoto: true }), PHOTO_FOV_DEFAULT);
  assert.equal(photo.togglePhotoMode(), true);
  assert.equal(photo.isPhotoMode(), true);
  assert.equal(photo.getTargetFov({ boothId: 'booth_1', isHeroPhoto: true }), PHOTO_FOV_BOOTH);
  assert.equal(photo.getTargetFov(null), PHOTO_FOV_ROAM);
  assert.equal(photo.setPhotoMode(false), true);
  assert.equal(photo.isPhotoMode(), false);

  // 2. Confetti pool bounds & reset
  const pool = createConfettiPoolState(32, CONFETTI_BOUNDS);
  pool.burst(0, 1.0, 4.2, DEFAULT_LAYOUT.room);
  assert.equal(pool.active, true);
  for (let i = 0; i < 60; i++) {
    pool.step(0.05, true, 0, 1.0, DEFAULT_LAYOUT.room);
    for (const it of pool.items) {
      assert.ok(Number.isFinite(it.x) && Number.isFinite(it.y) && Number.isFinite(it.z), 'confetti NaN');
      assert.ok(it.y >= CONFETTI_BOUNDS.minY - 1e-6 && it.y <= CONFETTI_BOUNDS.maxY + 1e-6, `confetti y out of bounds: ${it.y}`);
      assert.ok(Math.hypot(it.x, it.z - 1.0) <= CONFETTI_BOUNDS.radius + 1e-4, 'confetti radius exceeded');
    }
  }
  pool.reset();
  assert.equal(pool.active, false);
  assert.ok(pool.items.every((it) => it.vx === 0 && it.vy === 0 && it.vz === 0), 'confetti velocities not reset');

  // 3. Shot-glass phase visibility, non-shadow dance lights, and cleanup on brawl/restart
  const makeMockNpc = (id) => {
    const root = new THREE.Group();
    const hand = new THREE.Group();
    hand.name = 'Hand.R';
    root.add(hand);
    return {
      id,
      pos: { x: 0, z: 1.0 },
      actor: { root, isFallback: false, modelOffset: Math.PI },
      partyTimer: 10,
      partyPhase: 'gather',
      partyDrinkTimer: 0,
      brawlState: null,
    };
  };
  const mockNpcs = [makeMockNpc('npc_regular'), makeMockNpc('npc_buddy')];
  const partyDrinkCalls = new Map();
  const mockNpcProps = {
    setPartyDrink(id, active) {
      partyDrinkCalls.set(id, Boolean(active));
    },
  };
  const scene = new THREE.Scene();
  const fx = createPartyFx(scene, { npcs: mockNpcs, npcProps: mockNpcProps, room: DEFAULT_LAYOUT.room });
  for (const light of fx.getState().lights) {
    assert.equal(light.castShadow, false, 'party dance lights must not cast shadows');
  }

  // gather -> no shot glasses, no dance
  fx.update(0.05, { time: 1, npcs: mockNpcs, partyActive: true, phase: 'playing' });
  assert.deepEqual(fx.getState().activeShots, []);
  assert.equal(fx.getState().dancing, false);

  // drink -> shot glasses attached & npc_props notified
  mockNpcs[0].partyPhase = 'drink';
  mockNpcs[0].partyDrinkTimer = 1.8;
  fx.update(0.05, { time: 2, npcs: mockNpcs, partyActive: true, phase: 'playing' });
  assert.deepEqual(fx.getState().activeShots, ['npc_regular']);
  assert.equal(partyDrinkCalls.get('npc_regular'), true);
  assert.equal(mockNpcs[0].actor.root.children[0].children.length, 1, 'shot glass should be mounted in Hand.R');

  // dance -> shot glass detached & npc_props restored; lights & confetti active
  mockNpcs[0].partyPhase = 'dance';
  mockNpcs[1].partyPhase = 'dance';
  fx.update(0.1, { time: 3, npcs: mockNpcs, partyActive: true, phase: 'playing', beatEnergy: 0.7 });
  assert.deepEqual(fx.getState().activeShots, []);
  assert.equal(partyDrinkCalls.get('npc_regular'), false);
  assert.equal(mockNpcs[0].actor.root.children[0].children.length, 0, 'shot glass should detach on leaving drink');
  assert.equal(fx.getState().dancing, true);
  assert.equal(fx.getState().confettiActive, true);
  assert.ok(fx.getState().lightIntensity > 0, 'dance spot should illuminate');

  // brawl -> immediate cleanup of shots, lights, confetti
  mockNpcs[0].partyPhase = 'drink';
  fx.update(0.05, { time: 4, npcs: mockNpcs, partyActive: true, phase: 'playing' });
  assert.deepEqual(fx.getState().activeShots, ['npc_regular']);
  fx.update(0.05, { time: 4.1, npcs: mockNpcs, partyActive: true, brawlActive: true, phase: 'playing' });
  assert.deepEqual(fx.getState().activeShots, []);
  assert.equal(partyDrinkCalls.get('npc_regular'), false);
  assert.equal(fx.getState().dancing, false);
  assert.equal(fx.getState().confettiActive, false);
  assert.equal(fx.getState().lightIntensity, 0);

  // restart reset clears photo mode as well
  assert.equal(fx.togglePhotoMode(), true);
  fx.reset({ clearPhoto: true });
  assert.equal(fx.isPhotoMode(), false);
  fx.dispose();
  console.log('[ok] Party FX shot glasses, non-shadow dance lights, confetti pool, and Photo Mode');
}

function checkPhotoSave() {
  // 1. File names and blank-frame detection
  assert.equal(photoFileName(new Date(2026, 0, 5, 23, 30), 7), 'pinta-bar-batumi-2026-01-05-07.png');
  const flat = (r, g, b, a) => Uint8ClampedArray.from({ length: 64 }, (_, i) => [r, g, b, a][i % 4]);
  assert.equal(isBlankPixels(flat(0, 0, 0, 0)), true, 'a cleared drawing buffer is blank');
  assert.equal(isBlankPixels(flat(0, 0, 0, 255)), true, 'solid black is blank');
  assert.equal(isBlankPixels(new Uint8ClampedArray(0)), true);
  const picture = flat(40, 30, 20, 255);
  picture[8] = 210;
  assert.equal(isBlankPixels(picture), false, 'a frame with contrast is a picture');

  // 2. Booth wall: capped, oldest replaced, replaced textures disposed, cleared on restart
  assert.ok(PHOTO_WALL_CAP >= 3 && PHOTO_WALL_CAP <= 4, 'booth wall cap should stay at 3-4 photos');
  assert.equal(PHOTO_WALL_SLOTS.length, PHOTO_WALL_CAP);
  const wallScene = new THREE.Scene();
  const wall = createPhotoWall(wallScene);
  const printOf = (slot) => wall.group.children[slot].children.find((m) => m.material.isMeshBasicMaterial);
  const visible = () => wall.group.children.filter((h) => h.visible).length;
  const disposed = [];
  const pinned = [];
  const pin = (i) => {
    const count = wall.pin({ width: 600, height: 400 });
    const texture = printOf(i % PHOTO_WALL_CAP).material.map;
    texture.addEventListener('dispose', () => disposed.push(i));
    pinned.push(texture);
    return count;
  };
  assert.equal(visible(), 0, 'no frames should hang before a photo is pinned');
  for (let i = 0; i < PHOTO_WALL_CAP; i++) assert.equal(pin(i), i + 1);
  assert.deepEqual(disposed, []);
  assert.equal(pin(PHOTO_WALL_CAP), PHOTO_WALL_CAP, 'a full wall must not grow');
  assert.equal(visible(), PHOTO_WALL_CAP);
  assert.deepEqual(disposed, [0], 'the oldest texture should be disposed when its slot is reused');
  assert.equal(printOf(0).material.map, pinned[PHOTO_WALL_CAP], 'the newest photo should take the oldest slot');
  wall.clear();
  assert.equal(visible(), 0, 'restart should empty the wall');
  assert.deepEqual([...disposed].sort(), pinned.map((_, i) => i), 'clearing should dispose every texture once');
  assert.deepEqual(wall.getState(), { count: 0, cap: PHOTO_WALL_CAP, pinned: 0 });

  // 3. Save and pin flow against a fake encoder
  const encodes = [];
  const downloads = [];
  const toasts = [];
  let offer = false;
  let grab = () => ({ width: 1280, height: 720, toBlob: (cb) => encodes.push(cb) });
  const booth = createPhotoBooth({
    grabFrame: () => grab(),
    wall,
    hud: {
      setPhotoPinOffer: (on) => { offer = on; },
      showPhotoToast: (text, kind) => toasts.push(`photo:${kind}`),
      pushToast: (text, kind) => toasts.push(`hud:${kind}`),
    },
    download: (blob, name) => downloads.push(name),
    thumbnail: () => ({ width: 600, height: 400 }),
  });
  const png = { size: 1024 };

  assert.equal(booth.save(), false, 'saving needs Photo Mode');
  booth.setActive(true);
  assert.equal(booth.pin(), false, 'nothing to pin before a save');
  assert.equal(booth.save(), true);
  assert.equal(booth.save(), false, 'a second press while encoding should be ignored');
  encodes.shift()(png);
  assert.equal(downloads.length, 1);
  assert.equal(offer, true);
  assert.equal(booth.pin(), true);
  assert.equal(booth.pin(), false, 'one shot pins once');
  assert.equal(offer, false);
  assert.equal(booth.getState().wall.count, 1);

  // Leaving Photo Mode mid-encode still downloads, but leaves no pin prompt behind
  booth.save();
  booth.setActive(false);
  encodes.shift()(png);
  assert.equal(downloads.length, 2);
  assert.equal(offer, false, 'pin offer must not outlive Photo Mode');
  assert.equal(toasts.at(-1), 'hud:success', 'a late save should report on the normal HUD');

  // Both failure paths report a toast and leave the booth ready for another try
  const { warn } = console;
  console.warn = () => {};
  try {
    booth.setActive(true);
    booth.save();
    encodes.shift()(null);
    assert.equal(toasts.at(-1), 'photo:danger', 'an empty encode should show an error toast');
    const working = grab;
    grab = () => { throw new Error('WebGL context lost'); };
    assert.equal(booth.save(), false);
    assert.equal(toasts.at(-1), 'photo:danger', 'a failed grab should show an error toast');
    assert.equal(downloads.length, 2, 'failed captures must not download anything');
    assert.equal(booth.getState().saving, false);
    grab = working;
    assert.equal(booth.save(), true, 'saving should work again after a failure');
  } finally {
    console.warn = warn;
  }
  booth.clearWall();
  assert.equal(booth.getState().wall.count, 0);
  wall.dispose();
  assert.equal(wallScene.children.length, 0);

  const assetsSrc = fs.readFileSync(path.join(GAME_DIR, 'src', 'assets.js'), 'utf8');
  assert.ok(
    assetsSrc.includes('if (obj.isSkinnedMesh) obj.frustumCulled = false;'),
    'player skinned meshes must skip stale-bounds culling, or booth photos lose his head'
  );
  console.log('[ok] Photo save naming, blank detection, failure toasts, and capped booth wall');
}

function checkAtmosphereAndMatchEvents() {
  // Phase sequence order and smooth cyclic wrap
  const expectedIds = ['sunset', 'happy_hour', 'peak_night', 'afterparty', 'sunrise'];
  assert.deepEqual(CYCLE_PHASES.map((p) => p.id), expectedIds, 'atmosphere phase sequence mismatch');
  for (let i = 0; i < expectedIds.length; i++) {
    const p = getNightPhase(i * DEFAULT_PHASE_DURATION_SEC + 1, DEFAULT_PHASE_DURATION_SEC);
    assert.equal(p.id, expectedIds[i], `phase ${i} mismatch`);
  }
  assert.equal(getNightPhase(-10, DEFAULT_PHASE_DURATION_SEC).id, 'sunrise', 'negative time should wrap cleanly');

  // Smooth RGB interpolation across entire loop with zero NaN and valid bounds
  const totalSec = CYCLE_PHASES.length * DEFAULT_PHASE_DURATION_SEC;
  let prevBg = sampleAtmosphereState(0).bgRgb;
  for (let s = 1; s <= totalSec; s += 4) {
    const st = sampleAtmosphereState(s);
    for (const rgb of [st.bgRgb, st.fogRgb, st.skyTintRgb, st.windowTintRgb, st.hemiSkyRgb, st.hemiGroundRgb, st.twilightColorRgb, st.waterTintRgb]) {
      for (const ch of ['r', 'g', 'b']) {
        assert.ok(Number.isFinite(rgb[ch]) && rgb[ch] >= 0 && rgb[ch] <= 255, `invalid RGB channel at t=${s}: ${JSON.stringify(rgb)}`);
      }
    }
    assert.ok(Number.isFinite(st.hemiIntensity) && st.hemiIntensity >= 0.8, `bar too dark at t=${s}`);
    assert.ok(Number.isFinite(st.pendantFactor) && st.pendantFactor >= 0.7, `pendants too dim at t=${s}`);
    // Ensure smooth transition between adjacent samples (no harsh pops)
    const maxDelta = Math.max(
      Math.abs(st.bgRgb.r - prevBg.r),
      Math.abs(st.bgRgb.g - prevBg.g),
      Math.abs(st.bgRgb.b - prevBg.b)
    );
    assert.ok(maxDelta < 18, `harsh sky/bg pop at t=${s} (delta=${maxDelta})`);
    prevBg = st.bgRgb;
  }

  // Happy Hour & match discount bounds (never drops positive price below 1₾)
  assert.equal(getEffectiveDrinkPrice(12, { drinkDiscount: 0 }), 12);
  assert.equal(getEffectiveDrinkPrice(12, { happyHourActive: true }), Math.max(1, Math.round(12 * (1 - HAPPY_HOUR_DISCOUNT))));
  assert.equal(getEffectiveDrinkPrice(10, { matchPromoActive: true }), Math.max(1, Math.round(10 * (1 - MATCH_PROMO_DISCOUNT))));
  assert.equal(getEffectiveDrinkPrice(1, { drinkDiscount: 0.99 }), 1, 'discounted positive price must stay >= 1₾');
  assert.equal(getEffectiveDrinkPrice(0, { happyHourActive: true }), 0, 'zero base price stays 0');

  // Dinamo Batumi match lifecycle
  const preMatch = sampleMatchState(5);
  assert.equal(preMatch.live, false);
  const kickoff = sampleMatchState(MATCH_START_OFFSET_SEC + 1);
  assert.equal(kickoff.live, true);
  assert.equal(kickoff.homeScore, 0);
  assert.equal(kickoff.promoActive, true);
  const afterFirstGoal = sampleMatchState(MATCH_START_OFFSET_SEC + 19);
  assert.equal(afterFirstGoal.homeScore, 1);
  assert.equal(afterFirstGoal.goalFlash, true);
  assert.ok(afterFirstGoal.banner.includes('GOAL'));
  const postMatch = sampleMatchState(MATCH_START_OFFSET_SEC + MATCH_DURATION_SEC + 5);
  assert.equal(postMatch.live, false);
  assert.equal(postMatch.status, 'fulltime');

  // Non-interrupting toast gating during menus / mini-games
  assert.equal(shouldEmitEventPopup({ phase: 'playing', minigameOpen: false }), true);
  assert.equal(shouldEmitEventPopup({ phase: 'menu', minigameOpen: false }), false);
  assert.equal(shouldEmitEventPopup({ phase: 'playing', minigameOpen: true }), false);

  const sched = createAtmosphereScheduler({ phaseDurationSec: 100 });
  const suppressed = sched.tick(105, { active: true, allowPopups: false });
  assert.equal(suppressed.state.phaseId, 'happy_hour');
  assert.equal(suppressed.state.happyHourActive, true);
  assert.equal(suppressed.events.length, 0, 'popups must stay suppressed when menus or minigames are open');
  const nextTick = sched.tick(1, { active: true, allowPopups: true });
  assert.equal(nextTick.events.length, 0, 'suppressed phase transition must not fire stale popup later');

  const liveSched = createAtmosphereScheduler({ phaseDurationSec: 100 });
  const hh = liveSched.tick(105, { active: true, allowPopups: true });
  assert.ok(hh.events.some((e) => e.kind === 'happy_hour_start'), 'happy hour event should emit while playing');
  const upcoming = sampleMatchState(MATCH_START_OFFSET_SEC - 5);
  assert.equal(upcoming.watchWindow, true);
  assert.ok(upcoming.fixtureKey, 'fixture key required for betting');
  assert.equal(isMatchWatchWindow(MATCH_START_OFFSET_SEC + 40), true);
  console.log('[ok] Atmosphere cycle, Happy Hour discounts, Dinamo match lifecycle, and popup gating');
}

function checkRainWeather() {
  assert.equal(sampleRainTarget(10, { forceRain: true }), 1);
  assert.equal(sampleRainTarget(10, { forceRain: false }), 0);
  assert.equal(isDryNight(2), true, 'some nights must stay dry');
  assert.equal(sampleRainTarget(200), 1, 'night 0 should be raining mid-cycle');
  assert.equal(sampleRainTarget(20), 0, 'night 0 should start dry before the shower');

  let intensity = 0;
  let prev = 0;
  for (let i = 0; i < 40; i++) {
    intensity = stepRainIntensity(intensity, 1, 0.2, RAIN_FADE_SEC);
    assert.ok(intensity + 1e-9 >= prev, 'rain intensity must fade in monotonically');
    assert.ok(intensity - prev <= 0.2 / RAIN_FADE_SEC + 1e-9, 'rain fade-in must not pop');
    prev = intensity;
  }
  assert.ok(intensity > 0.99, `rain should reach full intensity, got ${intensity}`);
  for (let i = 0; i < 40; i++) {
    const next = stepRainIntensity(intensity, 0, 0.2, RAIN_FADE_SEC);
    assert.ok(next <= intensity + 1e-9, 'rain intensity must fade out monotonically');
    intensity = next;
  }
  assert.ok(intensity < 0.02, `rain should fade out, got ${intensity}`);

  const dry = sampleAtmosphereState(12);
  const dryLook = applyRainToAtmosphere(dry, 0);
  assert.equal(dryLook.bgHex, dry.bgHex, 'dry nights must keep the current phase look');
  assert.equal(dryLook.rainIntensity, 0);
  const wetLook = applyRainToAtmosphere(dry, 1);
  assert.notEqual(wetLook.bgHex, dry.bgHex, 'rain should multiply the phase look');
  assert.ok(wetLook.moonOpacity < dry.moonOpacity, 'rain should dim the moon');
  assert.ok(wetLook.hemiIntensity >= 0.78, 'indoor hemi light must stay readable in rain');

  const weather = createWeatherScheduler({ forceRain: true });
  const fadeEvents = [];
  for (let i = 0; i < 50; i++) {
    const step = weather.tick(0.2, i * 0.2, { allowPopups: true });
    fadeEvents.push(...step.events);
  }
  assert.ok(weather.getIntensity() > 0.95, 'forced rain should fade in');
  assert.ok(fadeEvents.some((e) => e.kind === 'rain_start' && e.label === RAIN_START_TOAST));
  weather.setForceRain(false);
  const stopEvents = [];
  for (let i = 0; i < 50; i++) {
    stopEvents.push(...weather.tick(0.2, 20 + i * 0.2, { allowPopups: true }).events);
  }
  assert.ok(weather.getIntensity() < 0.05, 'forced dry should fade rain out');
  assert.ok(stopEvents.some((e) => e.kind === 'rain_stop' && e.label === RAIN_STOP_TOAST));
  weather.setForceRain(true);
  weather.tick(8, 30, { allowPopups: false });
  weather.reset();
  assert.equal(weather.getIntensity(), 0, 'reset must clear rain intensity');

  const suppressed = createWeatherScheduler({ forceRain: true });
  const quiet = [];
  for (let i = 0; i < 50; i++) quiet.push(...suppressed.tick(0.2, i * 0.2, { allowPopups: false }).events);
  assert.equal(quiet.length, 0, 'rain toasts must follow popup suppression');

  const dryBench = getBenchWeather(0);
  const wetBench = getBenchWeather(1);
  assert.equal(dryBench.hangoverDelta, DRY_BENCH_HANGOVER);
  assert.equal(wetBench.hangoverDelta, WET_BENCH_HANGOVER);
  assert.equal(wetBench.wet, true);
  assert.match(seaAirZoneLabel({ label: 'Breathe Sea Air (-Hangover)' }, 1), /Wet Bench/);
  assert.equal(seaAirZoneLabel({ label: 'Breathe Sea Air (-Hangover)' }, 0), 'Breathe Sea Air (-Hangover)');

  const rainAudio = computeRainAudio({ rainIntensity: 1, outsideFactor: 1, outside: true });
  assert.ok(rainAudio.gullGainMul < 0.5, 'rain should reduce gull gain');
  assert.ok(rainAudio.indoorPatter <= 0.06);
  const indoorAudio = computeRainAudio({ rainIntensity: 1, outsideFactor: 0, outside: false });
  assert.ok(indoorAudio.rainGain <= 0.06, 'indoor patter must not compete with cliamp');

  assert.equal(rainDropHitsGround(0, 1.5), false, 'rain must not fall inside the bar');
  assert.equal(rainDropHitsGround(0, 4.2), false, 'rain must not fall through the bar roof');
  assert.equal(rainDropHitsGround(0.2, 10.4), true, 'rain should fall on the boulevard');
  assert.equal(rainDropHitsGround(JOHNSON_SHELTER_POS.x, JOHNSON_SHELTER_POS.z), false, 'rain must not fall on the entrance awning');
  assert.equal(rainDropHitsGround(DOG_SHELTER_POS.x, DOG_SHELTER_POS.z), false, 'rain must not fall under the food-stand awning');
  assert.equal(johnsonBlocksDoor(JOHNSON_SHELTER_POS.x, JOHNSON_SHELTER_POS.z), false, 'sheltering Johnson must not block the door');

  const johnson = createJohnsonState();
  for (let i = 0; i < 180; i++) tickJohnson(johnson, 0.1, { x: 1.4, z: 7.1 }, { rainIntensity: 1 });
  assert.ok(Math.hypot(johnson.x - JOHNSON_SHELTER_POS.x, johnson.z - JOHNSON_SHELTER_POS.z) < 0.35, `Johnson should shelter by the door, got ${johnson.x},${johnson.z}`);
  assert.equal(johnsonBlocksDoor(johnson.x, johnson.z), false);
  const jChatRain = applyJohnsonInteraction({ state: johnson, action: 'chat', cash: 20, hp: 80, buzz: 10, hangover: 10, respect: 0 });
  assert.equal(jChatRain.ok, true, 'Johnson must stay talkable while sheltering');

  const dog = createStrayDogState();
  for (let i = 0; i < 220; i++) tickStrayDog(dog, 0.1, null, { rainIntensity: 1 });
  assert.ok(Math.hypot(dog.x - DOG_SHELTER_POS.x, dog.z - DOG_SHELTER_POS.z) < 0.45, `dog should shelter under the food stand, got ${dog.x},${dog.z}`);

  const assetsSrc = fs.readFileSync(path.join(GAME_DIR, 'src', 'assets.js'), 'utf8');
  assert.ok(assetsSrc.includes('EastWindowRain'), 'east windows must show rain streaks from inside');
  const boulevardSrc = fs.readFileSync(path.join(GAME_DIR, 'src', 'boulevard.js'), 'utf8');
  assert.ok(boulevardSrc.includes('LineSegments'), 'boulevard rain must stay one pooled draw call');
  assert.ok(boulevardSrc.includes('puddleMat'), 'boulevard needs rain puddles');
  assert.equal(boulevardSrc.includes('castShadow = true') && boulevardSrc.includes('rainLight'), false);
  const audioSrc = fs.readFileSync(path.join(GAME_DIR, 'src', 'audio.js'), 'utf8');
  assert.ok(audioSrc.includes('this.rainGain.connect(this.master)'), 'rain audio must route through master so mute works');
  const manual = fs.readFileSync(path.join(GAME_DIR, '..', 'docs', 'MANUAL.md'), 'utf8');
  assert.ok(manual.includes('Batumi rain'), 'docs/MANUAL.md must document rain nights');
  assert.ok(manual.includes('-12%'), 'docs/MANUAL.md must document wet-bench relief');
  console.log('[ok] Batumi rain weather fade, benches, shelter AI, audio, and roof bounds');
}

function checkMatchWatchBetting() {
  assert.equal(isNearTv({ x: 4.0, z: 0.0 }), true);
  assert.equal(isNearTv({ x: -2, z: -2 }), false);

  const ctrl = createMatchWatchController();
  const key = '3:1';
  const openMatch = { live: true, status: 'live', lastBeatKind: 'goal', fixtureKey: key };
  let cash = 50;
  const bad = ctrl.placeBet({ side: 'home', stake: 20, fixtureKey: key, cash: 15, match: openMatch });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'insufficient_cash');

  const placed = ctrl.placeBet({ side: 'home', stake: 10, fixtureKey: key, cash, match: openMatch });
  assert.equal(placed.ok, true);
  cash = placed.cash;
  assert.equal(cash, 40);

  const dup = ctrl.placeBet({ side: 'home', stake: 5, fixtureKey: key, cash, match: openMatch });
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'duplicate_bet');

  const win = ctrl.settleFullTime({
    match: { fixtureKey: key, homeScore: 2, awayScore: 1 },
    cash,
  });
  assert.equal(win.cash, 60);
  assert.ok(win.respectDelta >= 0);

  const refundCtrl = createMatchWatchController();
  refundCtrl.placeBet({
    side: 'away',
    stake: 5,
    fixtureKey: '9:0',
    cash: 40,
    match: { live: true, status: 'live', lastBeatKind: 'kickoff', fixtureKey: '9:0' },
  });
  assert.equal(refundCtrl.clearForNightReset(), 5);

  const ftMatch = sampleMatchState(MATCH_START_OFFSET_SEC + 76);
  assert.equal(ftMatch.live, true);
  assert.equal(ftMatch.lastBeatKind, 'fulltime');
  assert.equal(isMatchBettingOpen(ftMatch), false);
  const closedBetCtrl = createMatchWatchController();
  const closedBet = closedBetCtrl.placeBet({
    side: 'home',
    stake: 5,
    fixtureKey: ftMatch.fixtureKey,
    cash: 60,
    match: ftMatch,
  });
  assert.equal(closedBet.ok, false);
  assert.equal(closedBet.reason, 'betting_closed');

  const mismatch = closedBetCtrl.placeBet({
    side: 'home',
    stake: 5,
    fixtureKey: '0:0',
    cash: 60,
    match: { live: true, status: 'live', lastBeatKind: 'goal', fixtureKey: '1:0' },
  });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.reason, 'fixture_mismatch');

  const sched = createAtmosphereScheduler();
  sched.reset(MATCH_START_OFFSET_SEC + 74.5);
  const suppressed = sched.tick(2, { active: true, allowPopups: false });
  assert.equal(suppressed.state.match.lastBeatKind, 'fulltime');
  assert.ok(suppressed.events.length === 0);
  const ctrl2 = createMatchWatchController();
  const preFt = sampleMatchState(MATCH_START_OFFSET_SEC + 50);
  const preBet = ctrl2.placeBet({
    side: 'home',
    stake: 10,
    fixtureKey: preFt.fixtureKey,
    cash: 50,
    match: preFt,
  });
  assert.equal(preBet.ok, true);
  assert.equal(ctrl2.getState().bet?.stake, 10);
  const settled = ctrl2.settleFullTime({ match: suppressed.state.match, cash: 40 });
  assert.equal(settled.cash, 60);

  const respectCtrl = createMatchWatchController();
  respectCtrl.beginWatch('1:0');
  respectCtrl.settleFullTime({ match: { fixtureKey: '1:0', homeScore: 2, awayScore: 1 }, cash: 10 });
  respectCtrl.syncFixture('2:0');
  respectCtrl.beginWatch('2:0');
  const second = respectCtrl.settleFullTime({ match: { fixtureKey: '2:0', homeScore: 1, awayScore: 0 }, cash: 10 });
  assert.ok(second.respectDelta > 0);

  console.log('[ok] Match watch TV proximity, betting, settlement, and refund');
}

function checkBoulevardStreet() {
  assert.ok(STREET_BOUNDS.maxX - STREET_BOUNDS.minX >= 36, 'expected expanded walkable street width');
  const clampedEdge = clampToStreetBounds({ x: 99, z: 99 }, 0.36);
  assert.ok(clampedEdge.x <= STREET_BOUNDS.maxX && clampedEdge.z <= STREET_BOUNDS.maxZ, 'street clamp failed edge bounds');

  // Ensure player never clips into the khinkali/shawarma food stand box
  const foodBox = STREET_COLLIDERS.find((c) => c.id === 'food_stand');
  assert.ok(foodBox, 'missing food_stand collider');
  const insideFood = clampToStreetBounds(
    { x: (foodBox.minX + foodBox.maxX) * 0.5, z: (foodBox.minZ + foodBox.maxZ) * 0.5 },
    0.36
  );
  const stillInside =
    insideFood.x > foodBox.minX &&
    insideFood.x < foodBox.maxX &&
    insideFood.z > foodBox.minZ &&
    insideFood.z < foodBox.maxZ;
  assert.equal(stillInside, false, 'clampToStreetBounds did not eject from food_stand collider');

  // Street food orders restore HP and cut buzz/hangover while validating cash
  const khinkali = STREET_FOOD_MENU.find((m) => m.id === 'khinkali');
  assert.ok(khinkali, 'missing khinkali menu item');
  const fed = applyStreetFoodOrder({
    cash: 40,
    hp: 40,
    maxHp: 100,
    buzz: 65,
    hangover: 80,
    respect: 10,
    heat: 1.5,
    item: khinkali,
  });
  assert.equal(fed.ok, true);
  assert.equal(fed.cash, 40 - khinkali.price);
  assert.ok(fed.hp > 40 && fed.buzz < 65 && fed.hangover < 80, 'khinkali did not restore HP / reduce buzz & hangover');
  const brokeFood = applyStreetFoodOrder({ cash: 2, hp: 50, buzz: 50, hangover: 50, item: khinkali });
  assert.equal(brokeFood.ok, false);
  assert.equal(brokeFood.reason, 'insufficient_cash');
  assert.equal(brokeFood.cash, 2);

  // Stray dog patrol stays inside bounds and clears all colliders
  const dog = createStrayDogState();
  assert.ok(STRAY_DOG_WAYPOINTS.length >= 4, 'expected stray dog patrol waypoints');
  for (let i = 0; i < 400; i++) {
    tickStrayDog(dog, 0.08);
    assert.ok(
      dog.x >= STREET_BOUNDS.minX &&
        dog.x <= STREET_BOUNDS.maxX &&
        dog.z >= STREET_BOUNDS.minZ &&
        dog.z <= STREET_BOUNDS.maxZ,
      `stray dog escaped street bounds: ${dog.x}, ${dog.z}`
    );
  }
  const petRes = applyDogInteraction({ state: dog, action: 'pet', cash: 20, hp: 70, buzz: 40, hangover: 50, respect: 0 });
  assert.equal(petRes.ok, true);
  assert.ok(petRes.respect > 0 && petRes.hp > 70 && petRes.hangover < 50);
  const cdRes = applyDogInteraction({ state: dog, action: 'pet', cash: 20, hp: 70, buzz: 40, hangover: 50, respect: 8 });
  assert.equal(cdRes.ok, false);
  assert.equal(cdRes.reason, 'cooldown');
  dog.interactCooldown = 0;
  const brokeDog = applyDogInteraction({ state: dog, action: 'feed', cash: DOG_FEED_COST - 1, hp: 70, respect: 8 });
  assert.equal(brokeDog.ok, false);
  assert.equal(brokeDog.reason, 'insufficient_cash');
  const feedRes = applyDogInteraction({ state: dog, action: 'feed', cash: 20, hp: 70, buzz: 40, hangover: 50, respect: 8 });
  assert.equal(feedRes.ok, true);
  assert.equal(feedRes.cash, 20 - DOG_FEED_COST);
  assert.ok(feedRes.respect > 8 && feedRes.buzz < 40 && feedRes.hangover < 50);
  console.log('[ok] Batumi Boulevard bounds, street food stand, and stray dog helpers');

  // Harry Johnson boulevard patrol stays inside bounds and handles chat/photo/tip safely
  const johnson = createJohnsonState();
  assert.ok(JOHNSON_WAYPOINTS.length >= 4, 'expected Johnson patrol waypoints');
  assert.ok(JOHNSON_AMBIENT_LINES.length >= 4, 'expected Johnson ambient lines');
  assert.ok(JOHNSON_INTERACT_RADIUS > 1.5, 'expected positive Johnson interact radius');
  for (let i = 0; i < 400; i++) {
    tickJohnson(johnson, 0.08);
    assert.ok(
      johnson.x >= STREET_BOUNDS.minX &&
        johnson.x <= STREET_BOUNDS.maxX &&
        johnson.z >= STREET_BOUNDS.minZ &&
        johnson.z <= STREET_BOUNDS.maxZ,
      `Johnson escaped street bounds: ${johnson.x}, ${johnson.z}`
    );
  }
  const jChat = applyJohnsonInteraction({ state: johnson, action: 'chat', cash: 20, hp: 80, buzz: 30, hangover: 40, respect: 0 });
  assert.equal(jChat.ok, true);
  assert.ok(jChat.respect > 0 && jChat.hangover < 40 && jChat.bubble.length > 0);
  const jCd = applyJohnsonInteraction({ state: johnson, action: 'photo', cash: 20, hp: 80, respect: 6 });
  assert.equal(jCd.ok, false);
  assert.equal(jCd.reason, 'cooldown');
  // Advance real simulation ticks until chat cooldown expires (never reset cooldown manually)
  for (let i = 0; i < 40; i++) tickJohnson(johnson, 0.1);
  assert.equal(johnson.interactCooldown, 0, 'Johnson chat cooldown should expire via tickJohnson');
  const jPhoto = applyJohnsonInteraction({ state: johnson, action: 'photo', cash: 20, hp: 80, hangover: 40, respect: 6 });
  assert.equal(jPhoto.ok, true);
  assert.ok(jPhoto.respect > 6 && johnson.mood === 'pose' && johnson.photoCount === 1);
  // Advance real simulation ticks until pose cooldown expires
  for (let i = 0; i < 45; i++) tickJohnson(johnson, 0.1);
  assert.equal(johnson.interactCooldown, 0, 'Johnson photo cooldown should expire via tickJohnson');
  const jBroke = applyJohnsonInteraction({ state: johnson, action: 'tip', cash: JOHNSON_TIP_COST - 1, hp: 80, respect: 18 });
  assert.equal(jBroke.ok, false);
  assert.equal(jBroke.reason, 'insufficient_cash');
  const jTip = applyJohnsonInteraction({ state: johnson, action: 'tip', cash: 20, hp: 80, buzz: 30, hangover: 40, respect: 18 });
  assert.equal(jTip.ok, true);
  assert.equal(jTip.cash, 20 - JOHNSON_TIP_COST);
  assert.ok(jTip.respect > 18 && jTip.hp > 80 && jTip.buzz < 30 && jTip.hangover < 40);
  // Advance past talkTimer + pauseTimer and assert Johnson resumes patrolling
  const tipStartX = johnson.x;
  const tipStartZ = johnson.z;
  for (let i = 0; i < 120; i++) tickJohnson(johnson, 0.1);
  assert.ok(
    johnson.talkTimer === 0 &&
      johnson.poseTimer === 0 &&
      (johnson.moving || Math.hypot(johnson.x - tipStartX, johnson.z - tipStartZ) > 0.2),
    `Johnson did not resume patrolling after tip: mood=${johnson.mood} pos=(${johnson.x},${johnson.z})`
  );
  // Fallback actor pose animation advances limbs when anim.current is 'walk'
  const mockFallback = {
    isFallback: true,
    animTime: 0,
    anim: { current: 'walk' },
    parts: {
      body: { position: { y: 0 }, rotation: { z: 0 } },
      leftLeg: { rotation: { x: 0 } },
      rightLeg: { rotation: { x: 0 } },
      leftArm: { rotation: { x: 0, z: 0 } },
      rightArm: { rotation: { x: 0, z: 0 } },
      headGroup: { rotation: { x: 0, y: 0, z: 0 } },
    },
  };
  updateFallbackPose(mockFallback, 0.1);
  assert.ok(
    Math.abs(mockFallback.parts.leftLeg.rotation.x) > 0.05 &&
      mockFallback.parts.leftLeg.rotation.x === -mockFallback.parts.rightLeg.rotation.x,
    'updateFallbackPose should swing fallback legs while walking'
  );
  const boulevardSrc = fs.readFileSync(path.join(GAME_DIR, 'src', 'boulevard.js'), 'utf8');
  assert.ok(
    boulevardSrc.includes('updateFallbackPose(johnsonVisual, dt)'),
    'boulevard.js must call updateFallbackPose(johnsonVisual, dt) for fallback Johnson'
  );
  // Regression guard: 31_add_johnson_npc.py must honor --renders-dir (not hardcode /tmp/johnson-renders)
  const jScriptSrc = fs.readFileSync(path.join(GAME_DIR, '..', 'blender', 'scripts', '31_add_johnson_npc.py'), 'utf8');
  assert.ok(
    jScriptSrc.includes('"--renders-dir"') && jScriptSrc.includes('render_previews(args.renders_dir)'),
    '31_add_johnson_npc.py must parse --renders-dir and pass it to render_previews'
  );
  // Regression guard: non-textured materials in npc_johnson.glb must export explicit baseColorFactor
  // (prevent Blender _v2_ao_mix preview node from washing solid velvet/brass/shades out to [1,1,1,1]).
  const jGlb = fs.readFileSync(path.join(PUBLIC_DIR, 'models', 'npc_johnson.glb'));
  const jJsonLen = jGlb.readUInt32LE(12);
  const jGltf = JSON.parse(jGlb.subarray(20, 20 + jJsonLen).toString('utf8'));
  const untexturedMissingBcf = (jGltf.materials || []).filter((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    return !pbr.baseColorTexture && !Array.isArray(pbr.baseColorFactor);
  });
  assert.equal(
    untexturedMissingBcf.length,
    0,
    `npc_johnson.glb untextured materials missing baseColorFactor: ${untexturedMissingBcf.map((m) => m.name).join(', ')}`
  );
  console.log('[ok] Harry Johnson boulevard patrol and chat/photo/tip helpers');
}

function checkKaraoke() {
  assert.ok(KARAOKE_SONGS.length >= 4, 'expected 4 karaoke songs');
  const hightop = DEFAULT_LAYOUT.colliders.find((c) => c.id === 'hightop_2');
  const jukebox = DEFAULT_LAYOUT.colliders.find((c) => c.id === 'jukebox');
  const jukeboxInt = DEFAULT_LAYOUT.interactables.find((i) => i.id === 'jukebox');
  assert.ok(hightop && jukebox && jukeboxInt, 'jukebox corner fixtures missing');
  const gapToHightop = Math.hypot(KARAOKE_MIC_POS[0] - hightop.x, KARAOKE_MIC_POS[2] - hightop.z) - hightop.r - KARAOKE_COLLIDER.r;
  assert.ok(gapToHightop >= 0.72, `mic stand too close to hightop_2 (gap=${gapToHightop.toFixed(3)}m)`);
  assert.ok(KARAOKE_MIC_POS[2] > jukebox.maxZ + 0.5, 'mic stand overlaps jukebox collider');
  const intSep = Math.hypot(KARAOKE_INTERACTABLE.pos[0] - jukeboxInt.pos[0], KARAOKE_INTERACTABLE.pos[2] - jukeboxInt.pos[2]);
  assert.ok(intSep >= 1.2, `karaoke & jukebox prompts too close (${intSep.toFixed(2)}m)`);

  // Live cliamp bpm: 0 fallback
  assert.equal(resolveKaraokeBpm({ trackBpm: 0 }), KARAOKE_DEFAULT_BPM);
  const liveSession = createKaraokeSession({ trackName: 'Live cliamp', trackBpm: 0, isLiveCliamp: true, beatCount: 6 });
  assert.equal(liveSession.bpm, KARAOKE_DEFAULT_BPM);
  assert.equal(liveSession.notes.length, 6);
  tickKaraokeSession(liveSession, 0.2, { beatEnergy: 0.9 });
  assert.ok(liveSession.beatEnergy >= 0.85, 'live cliamp beatEnergy should drive karaoke pulse');

  // Built-in BPM cadence + PERFECT / GOOD / MISS + streak tips/Respect payout
  const session = createKaraokeSession({ trackName: 'Synth Pub', trackBpm: 114, isLiveCliamp: false, beatCount: 4 });
  assert.equal(session.bpm, 114);
  const n0 = session.notes[0];
  session.elapsed = n0.targetTime + 0.03;
  const r0 = hitKaraokeNote(session);
  assert.equal(r0.rating, 'PERFECT');
  assert.equal(r0.streak, 1);

  const n1 = session.notes[1];
  session.elapsed = n1.targetTime - 0.16;
  const r1 = hitKaraokeNote(session);
  assert.equal(r1.rating, 'GOOD');
  assert.equal(r1.streak, 2);

  const n2 = session.notes[2];
  session.elapsed = n2.targetTime + 0.30;
  const { events } = tickKaraokeSession(session, 0.02);
  assert.ok(events.some((e) => e.type === 'miss'), 'late note should auto-miss');
  assert.equal(session.streak, 0);

  const n3 = session.notes[3];
  session.elapsed = n3.targetTime;
  const r3 = hitKaraokeNote(session);
  assert.equal(r3.rating, 'PERFECT');
  assert.equal(r3.finished, true);
  assert.equal(r3.summary.won, true);
  assert.ok(r3.summary.tips > 0 && r3.summary.respectDelta > 0, 'winning set should pay tips and respect');
  assert.equal(r3.summary.tossedNapkins, 0);

  // Heckle set triggers tossed napkins
  const bad = createKaraokeSession({ trackBpm: 92, beatCount: 4 });
  tickKaraokeSession(bad, 0.01);
  for (const n of bad.notes) {
    bad.elapsed = n.targetTime + 0.4;
    tickKaraokeSession(bad, 0.02);
  }
  assert.equal(bad.summary.crowdMood, 'heckle');
  assert.equal(bad.summary.tips, 0);
  assert.ok(bad.summary.tossedNapkins >= 2, 'heckle run should toss napkins');

  // Clean cancel produces zero payout and no errors
  const cancelled = createKaraokeSession({ trackBpm: 122, beatCount: 4 });
  const cSum = finishKaraokeSession(cancelled, { cancelled: true });
  assert.equal(cSum.cancelled, true);
  assert.equal(cSum.tips, 0);
  assert.equal(cSum.respectDelta, 0);
  assert.equal(cSum.tossedNapkins, 0);
  console.log('[ok] karaoke mic placement, live cliamp fallback, timing windows, payouts & cancel');
}

function checkSupraMode() {
  assert.equal(SUPRA_COST, 45);
  assert.equal(SUPRA_TOASTS.length, 4);
  assert.equal(canStartSupra(SUPRA_COST - 1).ok, false, 'supra must reject insufficient funds');
  assert.equal(canStartSupra(SUPRA_COST).ok, true);

  const broke = startSupra({ boothId: 'booth_1', cash: 20 });
  assert.equal(broke.ok, false);
  assert.equal(broke.cash, 20, 'failed supra start must not deduct cash');

  const badBooth = startSupra({ boothId: 'nonexistent', cash: 100 });
  assert.equal(badBooth.ok, false);
  assert.equal(badBooth.cash, 100);

  // Tabletop prop bounds and safe gather slots across all west booths
  for (const boothId of ['booth_0', 'booth_1', 'booth_2']) {
    const cfg = SUPRA_TABLES[boothId];
    assert.ok(cfg, `missing supra config for ${boothId}`);
    for (const [propName, p] of Object.entries(cfg.props)) {
      assert.ok(p.x >= -6.23 && p.x <= -5.07, `${boothId}.${propName} x=${p.x} outside tabletop`);
      assert.ok(
        p.z >= cfg.center.z - 0.48 && p.z <= cfg.center.z + 0.48,
        `${boothId}.${propName} z=${p.z} outside tabletop`
      );
    }
    const slots = getSupraGatherSlots(boothId);
    assert.ok(slots.length >= 3, `${boothId} should define at least 3 gather slots`);
    for (const slot of slots) {
      assert.ok(slot.x >= -4.5, `${boothId} gather slot x=${slot.x} risks clipping booth collider`);
      assert.ok(slot.z >= -5.0 && slot.z <= 5.0, `${boothId} gather slot z=${slot.z} outside room margin`);
    }
  }

  // Perfect streak progression with sweet-spot timing -> Grand Tamada tier
  let started = startSupra({ boothId: 'booth_1', cash: 120 });
  assert.equal(started.ok, true);
  assert.equal(started.cash, 120 - SUPRA_COST);
  let state = started.state;
  assert.equal(isRhythmSweetSpot(0.5), true);
  assert.equal(isRhythmSweetSpot(0.1), false);

  for (let i = 0; i < SUPRA_TOASTS.length; i++) {
    const perfectIdx = SUPRA_TOASTS[i].choices.findIndex((c) => c.quality === 'perfect');
    assert.ok(perfectIdx >= 0, `toast ${i} missing perfect option`);
    const step = advanceSupraToast(state, perfectIdx, { marker: 0.5 });
    state = step.state;
    assert.equal(step.result.combo, i + 1);
    assert.equal(step.result.timedHit, true);
  }
  assert.equal(state.complete, true);
  assert.equal(state.active, false);
  assert.equal(state.rewards.tier, 'Grand Tamada');
  assert.ok(state.rewards.tip > SUPRA_COST, 'Grand Tamada tips should out-earn supra cost');

  // Weak choice breaks streak and yields lower tier than Grand Tamada
  let weakState = startSupra({ boothId: 'booth_0', cash: 120 }).state;
  const p0 = SUPRA_TOASTS[0].choices.findIndex((c) => c.quality === 'perfect');
  weakState = advanceSupraToast(weakState, p0, { marker: 0.5 }).state;
  assert.equal(weakState.combo, 1);
  const w1 = SUPRA_TOASTS[1].choices.findIndex((c) => c.quality === 'weak');
  weakState = advanceSupraToast(weakState, w1, { marker: 0.1 }).state;
  assert.equal(weakState.combo, 0, 'weak toast must reset combo streak');
  for (let i = 2; i < SUPRA_TOASTS.length; i++) {
    const wi = SUPRA_TOASTS[i].choices.findIndex((c) => c.quality === 'weak');
    weakState = advanceSupraToast(weakState, wi, { marker: 0.1 }).state;
  }
  const quiet = computeSupraRewards(weakState);
  assert.equal(quiet.tier, 'Quiet Toast');
  assert.ok(state.rewards.respect > quiet.respect && state.rewards.tip > quiet.tip);
  assert.ok(
    computeSupraRewards({ score: 120, maxCombo: 2, perfectCount: 2 }).respect >
      computeSupraRewards({ score: 70, maxCombo: 1, perfectCount: 1 }).respect
  );

  // Clean cancel/reset state & procedural props toggle/dispose
  const cancelled = cancelSupraState(started.state, 'brawl');
  assert.equal(cancelled.active, false);
  assert.equal(cancelled.boothId, null);
  assert.equal(cancelled.combo, 0);
  assert.equal(cancelled.cancelledReason, 'brawl');

  const props = buildSupraProps(null);
  assert.equal(props.group.visible, false);
  assert.equal(props.setActive('booth_2'), true);
  assert.equal(props.group.visible, true);
  assert.equal(props.getActiveBoothId(), 'booth_2');
  props.update(1.25);
  props.clear();
  assert.equal(props.group.visible, false);
  assert.equal(props.getActiveBoothId(), null);
  props.dispose();
  console.log('[ok] Georgian Supra cost, toast streak, tiered rewards, cancel & props');
}

function checkMpSocial() {
  assert.deepEqual(
    QUICK_EMOTES.map((e) => e.id),
    ['gaumarjos', 'dance', 'toast', 'cheers']
  );
  assert.equal(sanitizeEmote('Gaumarjos'), 'gaumarjos');
  assert.equal(sanitizeEmote(' dance '), 'dance');
  assert.equal(sanitizeEmote('invalid'), null);
  assert.equal(sanitizeEmote('toast\u0000'), null);
  assert.equal(sanitizeEmote(42), null);

  assert.deepEqual(sanitizePartyEvent('chacha'), { partyKind: 'chacha', text: '' });
  assert.deepEqual(sanitizePartyEvent({ partyKind: 'house', text: '  Cheers!\u0007 ' }), { partyKind: 'house', text: 'Cheers!' });
  assert.equal(sanitizePartyEvent('bogus_kind'), null);
  assert.equal(sanitizePartyEvent({ partyKind: 'hack' }), null);

  assert.deepEqual(Object.keys(DUEL_GAMES).sort(), ['arm_wrestling', 'beer_pong', 'darts']);
  assert.equal(sanitizeDuelGame('DARTS'), 'darts');
  assert.equal(sanitizeDuelGame('nardi'), null);
  assert.equal(MIN_DUEL_BET, 5);
  assert.equal(MAX_DUEL_BET, 100);
  assert.equal(validateDuelBet(5).ok, true);
  assert.equal(validateDuelBet(100, 120).ok, true);
  assert.equal(validateDuelBet(4).ok, false);
  assert.equal(validateDuelBet(101).ok, false);
  assert.equal(validateDuelBet(12.5).ok, false);
  assert.equal(validateDuelBet(Number.NaN).ok, false);
  assert.equal(validateDuelBet(50, 20).ok, false);

  assert.equal(sanitizeDuelScore('darts', 180), 180);
  assert.equal(sanitizeDuelScore('darts', 181), null);
  assert.equal(sanitizeDuelScore('beer_pong', 6), 6);
  assert.equal(sanitizeDuelScore('beer_pong', -1), null);
  assert.equal(sanitizeDuelScore('arm_wrestling', 142), 142);
  assert.equal(sanitizeDuelScore('arm_wrestling', 501), null);
  assert.ok(
    computeArmWrestleDuelScore({ won: true, mashCount: 10, tension: 100 }) >
      computeArmWrestleDuelScore({ won: false, mashCount: 90, tension: 99 }),
    'arm-wrestling win score must beat loss score'
  );

  // Win state machine + payout
  let d = createDuelRecord({ id: 1, challengerId: 1, challengerName: 'Valeko', targetId: 2, targetName: 'Giorgi', game: 'darts', bet: 25, now: 1000 });
  assert.equal(transitionDuelState(d, 'accept', 1, {}, 1100).ok, false, 'challenger cannot accept own invite');
  assert.equal(transitionDuelState(d, 'score', 1, { score: 80 }, 1100).ok, false, 'cannot score before accept');
  assert.equal(transitionDuelState(d, 'accept', 2, {}, 1200).ok, true);
  assert.equal(transitionDuelState(d, 'score', 1, { score: 95 }, 1300).waitingForId, 2);
  assert.equal(transitionDuelState(d, 'score', 1, { score: 100 }, 1350).ok, false, 'duplicate score rejected');
  const fin = transitionDuelState(d, 'score', 2, { score: 70 }, 1400);
  assert.equal(fin.result.winnerId, 1);
  assert.equal(fin.result.isDraw, false);
  assert.equal(computeDuelPayout({ bet: 25, winnerId: 1, playerId: 1 }).delta, 25);
  assert.equal(computeDuelPayout({ bet: 25, winnerId: 1, playerId: 2 }).delta, -25);

  // Draw state machine + payout
  const dTie = createDuelRecord({ id: 2, challengerId: 1, challengerName: 'A', targetId: 2, targetName: 'B', game: 'beer_pong', bet: 15, now: 1000 });
  transitionDuelState(dTie, 'accept', 2, {}, 1010);
  transitionDuelState(dTie, 'score', 1, { score: 3 }, 1020);
  const finTie = transitionDuelState(dTie, 'score', 2, { score: 3 }, 1030);
  assert.equal(finTie.result.isDraw, true);
  assert.equal(finTie.result.winnerId, null);
  assert.equal(computeDuelPayout({ bet: 15, winnerId: null, playerId: 1 }).delta, 0);

  // Decline / cancel / expire
  const dCancel = createDuelRecord({ id: 3, challengerId: 1, challengerName: 'A', targetId: 2, targetName: 'B', game: 'arm_wrestling', bet: 10, now: 1000, ttlMs: 500 });
  assert.equal(transitionDuelState(dCancel, 'expire', null, {}, 1200).ok, false);
  assert.equal(transitionDuelState(dCancel, 'expire', null, {}, 1600).ok, true);
  assert.equal(dCancel.status, 'expired');
  assert.equal(computeDuelPayout({ bet: 10, winnerId: 1, playerId: 1, status: 'cancelled' }).delta, 0);

  console.log('[ok] mp_social emotes, party sanitizer, and PvP duel state/payouts');
}

function createTestWsClient(url) {
  const queue = [];
  const waiters = [];
  const ws = new WebSocket(url);

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    const idx = waiters.findIndex((w) => w.pred(msg));
    if (idx >= 0) {
      const [w] = waiters.splice(idx, 1);
      clearTimeout(w.timer);
      w.resolve(msg);
    } else {
      queue.push(msg);
    }
  });

  function waitFor(pred, label = 'message', timeoutMs = 3000) {
    const qIdx = queue.findIndex(pred);
    if (qIdx >= 0) return Promise.resolve(queue.splice(qIdx, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const wIdx = waiters.indexOf(entry);
        if (wIdx >= 0) waiters.splice(wIdx, 1);
        reject(new Error(`Timed out waiting for ${label}`));
      }, timeoutMs);
      const entry = { pred, resolve, timer };
      waiters.push(entry);
    });
  }

  function send(obj) {
    ws.send(JSON.stringify(obj));
  }

  async function expectNone(pred, waitMs = 150) {
    const qIdx = queue.findIndex(pred);
    assert.equal(qIdx, -1, 'unexpected message already queued');
    const seen = [];
    const timerPromise = new Promise((resolve) => setTimeout(() => resolve(false), waitMs));
    const hitPromise = new Promise((resolve) => {
      const entry = {
        pred: (m) => {
          if (pred(m)) return true;
          return false;
        },
        resolve: (m) => {
          seen.push(m);
          resolve(true);
        },
        timer: null,
      };
      waiters.push(entry);
      timerPromise.then(() => {
        const idx = waiters.indexOf(entry);
        if (idx >= 0) waiters.splice(idx, 1);
      });
    });
    const got = await Promise.race([hitPromise, timerPromise]);
    assert.equal(got, false, `unexpected message received: ${JSON.stringify(seen[0])}`);
  }

  async function open() {
    if (ws.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
  }

  function close() {
    try { ws.close(); } catch {}
  }

  return { ws, open, send, waitFor, expectNone, close };
}

async function checkMultiplayerWsIntegration() {
  const instance = startMultiplayerServer(0, {
    partyCooldownMs: 500,
    partyRoomCooldownMs: 500,
    duelInviteCooldownMs: 0,
  });
  await once(instance.server, 'listening');
  const { port } = instance.server.address();
  const wsUrl = `ws://127.0.0.1:${port}/api/mp`;
  const c1 = createTestWsClient(wsUrl);
  const c2 = createTestWsClient(wsUrl);

  try {
    await Promise.all([c1.open(), c2.open()]);
    const w1 = await c1.waitFor((m) => m.type === 'welcome', 'welcome c1');
    const w2 = await c2.waitFor((m) => m.type === 'welcome', 'welcome c2');
    c1.send({ type: 'hello', name: 'Valeko' });
    c2.send({ type: 'hello', name: 'Giorgi' });
    await c1.waitFor((m) => m.type === 'join' && m.player?.id === w2.id, 'c2 join');

    // 1. Round party broadcast + cooldown drop
    c1.send({ type: 'event', kind: 'round_party', partyKind: 'chacha' });
    const partyEvt = await c2.waitFor((m) => m.type === 'event' && m.kind === 'round_party', 'round_party');
    assert.equal(partyEvt.partyKind, 'chacha');
    assert.equal(partyEvt.id, w1.id);
    c1.send({ type: 'event', kind: 'round_party', partyKind: 'house' });
    await c2.expectNone((m) => m.type === 'event' && m.kind === 'round_party', 180);

    // 2. Emote broadcast + invalid emote rejection
    c1.send({ type: 'event', kind: 'emote', emote: 'hack_emote' });
    await c2.expectNone((m) => m.type === 'event' && m.kind === 'emote', 120);
    c1.send({ type: 'event', kind: 'emote', emote: 'gaumarjos' });
    const emoteEvt = await c2.waitFor((m) => m.type === 'event' && m.kind === 'emote', 'emote');
    assert.equal(emoteEvt.emote, 'gaumarjos');
    assert.equal(emoteEvt.text, 'Gaumarjos!!');

    // 3. Out-of-range bet rejections
    for (const badBet of [3, 150, 12.5]) {
      c1.send({ type: 'duel_invite', targetId: w2.id, game: 'darts', bet: badBet });
      const err = await c1.waitFor((m) => m.type === 'duel_error' && m.code === 'invalid_bet', `invalid_bet ${badBet}`);
      assert.equal(err.code, 'invalid_bet');
    }

    // 4. Full PvP duel win/loss flow + invalid score rejection
    c1.send({ type: 'duel_invite', targetId: w2.id, game: 'darts', bet: 25 });
    const inv1 = await c1.waitFor((m) => m.type === 'duel_invite', 'duel_invite c1');
    const inv2 = await c2.waitFor((m) => m.type === 'duel_invite', 'duel_invite c2');
    assert.equal(inv1.duelId, inv2.duelId);
    assert.equal(inv2.bet, 25);

    c2.send({ type: 'duel_respond', duelId: inv2.duelId, accept: true });
    await Promise.all([
      c1.waitFor((m) => m.type === 'duel_start' && m.duelId === inv1.duelId, 'duel_start c1'),
      c2.waitFor((m) => m.type === 'duel_start' && m.duelId === inv1.duelId, 'duel_start c2'),
    ]);

    c1.send({ type: 'duel_score', duelId: inv1.duelId, score: 999 });
    const scoreErr = await c1.waitFor((m) => m.type === 'duel_error' && m.code === 'invalid_score', 'invalid_score');
    assert.equal(scoreErr.code, 'invalid_score');

    c1.send({ type: 'duel_score', duelId: inv1.duelId, score: 95 });
    await c2.waitFor((m) => m.type === 'duel_progress' && m.duelId === inv1.duelId, 'duel_progress');
    c2.send({ type: 'duel_score', duelId: inv1.duelId, score: 72 });
    const [res1, res2] = await Promise.all([
      c1.waitFor((m) => m.type === 'duel_result' && m.duelId === inv1.duelId, 'duel_result c1'),
      c2.waitFor((m) => m.type === 'duel_result' && m.duelId === inv1.duelId, 'duel_result c2'),
    ]);
    assert.equal(res1.winnerId, w1.id);
    assert.equal(res2.isDraw, false);
    assert.equal(computeDuelPayout({ bet: res1.bet, winnerId: res1.winnerId, playerId: w1.id }).delta, 25);
    assert.equal(computeDuelPayout({ bet: res1.bet, winnerId: res1.winnerId, playerId: w2.id }).delta, -25);

    // 5. Disconnect cleanup cancels active duel
    c1.send({ type: 'duel_invite', targetId: w2.id, game: 'arm_wrestling', bet: 10 });
    const invDisc = await c2.waitFor((m) => m.type === 'duel_invite' && m.game === 'arm_wrestling', 'duel_invite disconnect');
    c1.close();
    const cancelled = await c2.waitFor((m) => m.type === 'duel_cancelled' && m.duelId === invDisc.duelId, 'duel_cancelled disconnect');
    assert.equal(cancelled.reason, 'disconnect');

    console.log('[ok] 2-client WebSocket integration (party sync, cooldown, emotes, PvP duel, bet/score guards, disconnect cleanup)');
  } finally {
    c1.close();
    c2.close();
    await instance.shutdown();
  }
}

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function checkProgressionUnit() {
  // Missing / throwing storage falls back cleanly
  assert.deepEqual(loadProgression(null), createDefaultProgression());
  const throwingStorage = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('quota');
    },
  };
  assert.deepEqual(loadProgression(throwingStorage), createDefaultProgression());
  assert.equal(saveProgression(createDefaultProgression(), throwingStorage), false);

  // Corrupted JSON & hostile/NaN/negative values clamp safely
  const badStore = makeMemoryStorage({ [STORAGE_KEY]: '{not valid json' });
  assert.deepEqual(loadProgression(badStore), createDefaultProgression());

  const hostileStore = makeMemoryStorage({
    [STORAGE_KEY]: JSON.stringify({
      name: '  <script>alert(1)</script> \u0000 Batumi   Legend With A Very Long Name ',
      cash: -50,
      respect: Number.POSITIVE_INFINITY,
      highScores: { darts: 9999, beerPong: 12, armWrestling: -5 },
      unlockedCosmetics: ['sunglasses', 'fakeItem', 'sunglasses'],
      equippedCosmetics: ['papakha', 'sunglasses', 'fakeItem'],
    }),
  });
  const loaded = loadProgression(hostileStore);
  assert.equal(loaded.cash, 0);
  assert.equal(loaded.respect, 0);
  assert.ok(!loaded.name.includes('<') && !loaded.name.includes('>'));
  assert.ok(loaded.name.length <= 20);
  assert.equal(loaded.highScores.darts, MAX_DARTS_SCORE);
  assert.equal(loaded.highScores.beerPong, MAX_BEER_PONG_SCORE);
  assert.equal(loaded.highScores.armWrestling, 0);
  assert.deepEqual(loaded.unlockedCosmetics, ['sunglasses']);
  // Locked item 'papakha' must be stripped from equipped
  assert.deepEqual(loaded.equippedCosmetics, ['sunglasses']);

  // Name sanitizer strips HTML tags, control chars, collapses whitespace, falls back
  assert.equal(sanitizePlayerName('<b></b>\u0007   '), 'Valeko');
  assert.equal(sanitizePlayerName('  <img src=x>Niko\t\tK  '), 'Niko K');
  assert.equal(sanitizePlayerName(12345), 'Valeko');

  // Cosmetic unlock, purchase, and toggle
  let st = createDefaultProgression({ cash: 100, respect: 0 });
  assert.equal(toggleCosmetic(st, 'sunglasses').ok, false);
  const bought = purchaseCosmetic(st, 'sunglasses');
  assert.equal(bought.ok, true);
  assert.equal(bought.state.cash, 65);
  assert.ok(bought.state.unlockedCosmetics.includes('sunglasses'));
  assert.ok(bought.state.equippedCosmetics.includes('sunglasses'));
  const toggledOff = toggleCosmetic(bought.state, 'sunglasses');
  assert.equal(toggledOff.ok, true);
  assert.equal(toggledOff.equipped, false);
  assert.equal(toggledOff.state.equippedCosmetics.includes('sunglasses'), false);
  const unlockedByRep = syncCosmeticUnlocks({ ...toggledOff.state, respect: 145 });
  assert.deepEqual(unlockedByRep.newlyUnlocked.sort(), ['goldenMug', 'papakha']);

  // Mini-game high scores only increase and clamp
  let scored = recordMiniGameScore(st, 'darts', 120);
  assert.equal(scored.updated, true);
  assert.equal(scored.value, 120);
  const lower = recordMiniGameScore(scored.state, 'darts', 45);
  assert.equal(lower.updated, false);
  assert.equal(lower.value, 120);

  // Storage round-trip
  const mem = makeMemoryStorage();
  assert.equal(saveProgression(scored.state, mem), true);
  assert.equal(loadProgression(mem).highScores.darts, 120);

  // Leaderboard sanitization, dedupe, sort, and bounds
  const local = buildLocalLeaderboardEntry({ name: 'Valeko', respect: 80, cash: 55, highScores: { darts: 90, beerPong: 2, armWrestling: 30 } });
  const remotes = [
    { name: '<b>Nino</b>', respect: 120, cash: 200, highScores: { darts: 180, beerPong: 4, armWrestling: 40 } },
    { name: 'valeko', respect: 60, cash: 10, highScores: { darts: 40, beerPong: 1, armWrestling: 10 } },
    { name: 'bad', respect: 'nope' },
    ...Array.from({ length: 15 }, (_, i) => ({ name: `Reg${i}`, respect: i * 5, cash: 50, highScores: {} })),
  ];
  const merged = mergeLeaderboardEntries(local, remotes, 10);
  assert.equal(merged.length, 10);
  assert.equal(merged[0].name, 'Nino');
  assert.equal(merged[0].isLocal, false);
  assert.equal(merged[1].name, 'Valeko');
  assert.equal(merged[1].isLocal, true);
  assert.equal(merged.filter((e) => e.name.toLowerCase() === 'valeko').length, 1);
  console.log('[ok] progression persistence, sanitization, cosmetics & leaderboard unit tests');
}

async function checkMultiplayerLeaderboardEndpoint() {
  const mp = startMultiplayerServer(0);
  try {
    await new Promise((resolve, reject) => {
      mp.server.once('listening', resolve);
      mp.server.once('error', reject);
    });
    const { port } = mp.server.address();
    assert.notEqual(port, 5175, 'ephemeral test server must not bind live port 5175');
    const base = `http://127.0.0.1:${port}/api/mp/leaderboard`;

    const emptyRes = await fetch(base);
    assert.equal(emptyRes.status, 200);
    const emptyJson = await emptyRes.json();
    assert.equal(emptyJson.ok, true);
    assert.deepEqual(emptyJson.entries, []);

    const badRes = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ghost' }),
    });
    assert.equal(badRes.status, 400);

    const postRes = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '<script>x</script>Levan',
        respect: 150,
        cash: 320,
        highScores: { darts: 999, beerPong: 9, armWrestling: 42 },
      }),
    });
    assert.equal(postRes.status, 200);
    const postJson = await postRes.json();
    assert.equal(postJson.ok, true);
    assert.equal(postJson.entry.name, 'xLevan');
    assert.equal(postJson.entry.highScores.darts, MAX_DARTS_SCORE);
    assert.equal(postJson.entry.highScores.beerPong, MAX_BEER_PONG_SCORE);
    assert.equal(postJson.entries.length, 1);

    const bigRes = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Big', respect: 1, pad: 'a'.repeat(3000) }),
    });
    assert.equal(bigRes.status, 413);

    const methodRes = await fetch(base, { method: 'DELETE' });
    assert.equal(methodRes.status, 405);

    console.log('[ok] multiplayer-server leaderboard GET/POST validation, bounds & size limit');
  } finally {
    await mp.shutdown();
  }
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

async function waitForState(predicate, label, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  let state = null;
  while (Date.now() < deadline) {
    state = pwEval('window.__pintaState()');
    if (predicate(state)) return state;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${label}: ${JSON.stringify(state)}`);
}

function menuTitles() {
  return pwEval("[...document.querySelectorAll('#menu-options .opt-title')].map((e) => e.textContent)");
}

function clickMenuOption(title) {
  const ok = pwEval(`(() => {
    const btn = [...document.querySelectorAll('#menu-options .menu-option-btn')]
      .find((b) => b.querySelector('.opt-title').textContent.startsWith(${JSON.stringify(title)}));
    if (!btn || btn.disabled) return false;
    btn.click();
    return true;
  })()`);
  assert.equal(ok, true, `could not pick menu option '${title}' (have ${menuTitles().join(' | ')})`);
}

// Touch emulation also switches the page to its (pointer: coarse) layout, so turn it on before measuring.
function pwSetTouch(enabled) {
  pw('run-code', `async (page) => {
    page.__touchCdp ??= await page.context().newCDPSession(page);
    await page.__touchCdp.send('Emulation.setTouchEmulationEnabled', { enabled: ${enabled} });
  }`);
  assert.equal(pwEval("matchMedia('(pointer: coarse)').matches"), enabled, `touch emulation should be ${enabled ? 'on' : 'off'}`);
}

function pwTouch(points) {
  pw('run-code', `async (page) => {
    const cdp = page.__touchCdp;
    const points = ${JSON.stringify(points)};
    for (const [i, [x, y]] of points.entries()) {
      await cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: [{ x, y }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // Taps are handled on the next frames, which can take over a second each on software-rendered hosts.
    await page.evaluate(() => new Promise((done) => {
      let frames = 4;
      const tick = () => (frames-- > 0 ? requestAnimationFrame(tick) : done());
      tick();
    }));
  }`);
}

// Phones have no Esc key: every row must scroll into reach while the close button stays put.
async function checkPhoneMenu(width, height, titles) {
  const size = `${width}x${height}`;
  pw('resize', String(width), String(height));
  const targetAt = (selector, index = 0) => pwEval(`(() => {
    const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
    if (el.matches('.menu-option-btn')) el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
    return { x, y, inside: r.top >= 0 && r.bottom <= innerHeight, hit: el.contains(document.elementFromPoint(x, y)) };
  })()`);
  const assertTappable = (target, label) => assert.ok(target.inside && target.hit, `${label} not tappable at ${size}: ${JSON.stringify(target)}`);

  const list = pwEval(`(() => {
    const o = document.querySelector('#menu-options');
    const p = document.querySelector('#menu-panel');
    o.scrollTop = 0;
    const r = o.getBoundingClientRect();
    return { x: r.x + r.width / 2, top: r.top, bottom: r.bottom, hidden: o.scrollHeight - o.clientHeight, panelHidden: p.scrollHeight - p.clientHeight };
  })()`);
  assert.ok(list.panelHidden <= 1, `menu header/footer should stay pinned at ${size} (hidden px: ${list.panelHidden})`);
  if (list.hidden > 1) {
    const [from, to] = [list.bottom - 20, list.top + 20];
    pwTouch([0, 0.25, 0.5, 0.75, 1].map((k) => [list.x, from + (to - from) * k]));
    await waitForEval("document.querySelector('#menu-options').scrollTop > 0", `menu list to scroll by touch at ${size}`);
  }
  for (const [i, title] of titles.entries()) {
    assertTappable(targetAt('#menu-options .menu-option-btn', i), title);
    assertTappable(targetAt('#menu-close'), `close button (scrolled to ${title})`);
  }
  pwScreenshot(path.join(shotsDir, `07_bartender_menu_${size}.png`));

  const wine = targetAt('#menu-options .menu-option-btn', titles.indexOf('Wine List →'));
  pwTouch([[wine.x, wine.y]]);
  await waitForEval(`document.querySelector('#menu-options .opt-title')?.textContent === ${JSON.stringify(WINE_MENU[0].name)}`, `Wine List to open by tap at ${size}`);
  const back = targetAt('#menu-options .menu-option-btn', WINE_MENU.length);
  assertTappable(back, 'Back');
  pwTouch([[back.x, back.y]]);
  await waitForEval(`document.querySelector('#menu-options .opt-title')?.textContent === ${JSON.stringify(titles[0])}`, `Back to return to the draft menu by tap at ${size}`);
  assert.deepEqual(menuTitles(), titles, `draft menu after tapping Back at ${size}`);
  const close = targetAt('#menu-close');
  pwTouch([[close.x, close.y]]);
  await waitForState((s) => s.phase === 'playing' && s.activePrompt, `the close button to leave the menu by tap at ${size}`, 30_000);
  pw('press', 'KeyE');
  await waitForState((s) => s.phase === 'menu', 'bar counter menu');
  clickMenuOption('Order Beer');
}

async function lookTowardEastWindows() {
  const deadline = Date.now() + 90_000;
  pw('keydown', 'KeyC');
  try {
    while (Date.now() < deadline) {
      const yaw = pwEval('window.__pintaState().cameraYaw');
      if (yaw <= -1.15) return yaw;
      await new Promise((r) => setTimeout(r, 200));
    }
  } finally {
    pw('keyup', 'KeyC');
  }
  throw new Error(`camera did not turn toward the east windows (yaw=${pwEval('window.__pintaState().cameraYaw')})`);
}

async function lookTowardDoor() {
  const deadline = Date.now() + 90_000;
  pw('keydown', 'KeyC');
  try {
    while (Date.now() < deadline) {
      const yaw = pwEval('window.__pintaState().cameraYaw');
      if (Math.abs(Math.abs(yaw) - Math.PI) < 0.45) return yaw;
      await new Promise((r) => setTimeout(r, 200));
    }
  } finally {
    pw('keyup', 'KeyC');
  }
  throw new Error(`camera did not turn toward the boulevard door (yaw=${pwEval('window.__pintaState().cameraYaw')})`);
}

const INDOOR_DOOR_TARGET = { x: -0.2, z: 5.25 };

async function walkTowardDoor() {
  await lookTowardDoor();
  const deadline = Date.now() + 90_000;
  pw('keydown', 'KeyW');
  try {
    let state = pwEval('window.__pintaState()');
    while (Date.now() < deadline && state.activePrompt !== 'door') {
      const dx = INDOOR_DOOR_TARGET.x - state.playerPos.x;
      const dz = INDOOR_DOOR_TARGET.z - state.playerPos.z;
      if (Math.hypot(dx, dz) < 0.35) break;
      const yaw = state.cameraYaw;
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const lateral = dx * rightX + dz * rightZ;
      if (lateral > 0.22) {
        pw('keydown', 'KeyD');
        pw('keyup', 'KeyA');
      } else if (lateral < -0.22) {
        pw('keydown', 'KeyA');
        pw('keyup', 'KeyD');
      } else {
        pw('keyup', 'KeyA');
        pw('keyup', 'KeyD');
      }
      await new Promise((r) => setTimeout(r, 250));
      state = pwEval('window.__pintaState()');
    }
    return state;
  } finally {
    pw('keyup', 'KeyW');
    pw('keyup', 'KeyA');
    pw('keyup', 'KeyD');
  }
}

async function smokeRainNight(shotsDir) {
  assert.equal(pwEval('window.__pintaState().phase'), 'playing', 'rain smoke needs a playing session');
  const dry = pwEval('window.__pintaState()');
  assert.ok((dry.atmosphere?.rainIntensity || 0) < 0.2, `expected a dry start before forced rain, got ${dry.atmosphere?.rainIntensity}`);
  pwScreenshot(path.join(shotsDir, '10_dry_interior.png'));
  await lookTowardEastWindows();
  await new Promise((r) => setTimeout(r, 250));
  pwScreenshot(path.join(shotsDir, '10b_dry_windows.png'));

  pwEval('window.__pintaForceRain(true)');
  const raining = await waitForState((s) => (s.atmosphere?.rainIntensity || 0) > 0.9, 'forced rain to fade in', 180_000);
  assert.ok(raining.atmosphere.raining, 'forced rain should mark the night as raining');
  await lookTowardEastWindows();
  await new Promise((r) => setTimeout(r, 250));
  pwScreenshot(path.join(shotsDir, '11_rain_windows.png'));

  const atDoor = await walkTowardDoor();
  if (atDoor.phase === 'playing') pw('press', 'KeyE');
  await waitForState((s) => s.phase === 'menu', 'boulevard door menu', 12_000);
  clickMenuOption('Step onto Batumi Boulevard');
  const outside = await waitForState((s) => s.phase === 'playing' && s.outside, 'player to reach the boulevard', 12_000);
  assert.ok(outside.atmosphere.rainIntensity > 0.9, 'rain should still be active on the boulevard');
  await new Promise((r) => setTimeout(r, 400));
  pwScreenshot(path.join(shotsDir, '12_rain_boulevard.png'));

  const sheltered = await waitForState((s) => {
    const j = s.johnsonPos;
    const d = s.dogPos;
    return j && d
      && Math.hypot(j.x - JOHNSON_SHELTER_POS.x, j.z - JOHNSON_SHELTER_POS.z) < 1.1
      && Math.hypot(d.x - DOG_SHELTER_POS.x, d.z - DOG_SHELTER_POS.z) < 1.4;
  }, 'Johnson and the dog to shelter in the rain', 90_000);
  assert.ok(Math.hypot(sheltered.johnsonPos.x + 0.2, sheltered.johnsonPos.z - 7.25) > 1.15, 'sheltering Johnson must not block the door');

  pwEval('window.__pintaForceRain(false)');
  await waitForState((s) => (s.atmosphere?.rainIntensity || 0) < 0.08, 'rain to fade out', 180_000);
  pwScreenshot(path.join(shotsDir, '13_rain_cleared.png'));
  console.log('[ok] Forced rain faded in/out, wet boulevard, window rain, and NPC shelter');
}

async function runWineSmoke(url) {
  // Fresh 120₾ tab: the wardrobe checks above spend almost all of the cash.
  pwEval('localStorage.clear()');
  pw('goto', url);
  await waitForApp();
  pwEval("document.querySelector('#play-btn').click()");
  await waitForState((s) => s.phase === 'playing', 'playing phase');
  pw('keydown', 'KeyW');
  try {
    await waitForState((s) => s.playerPos.z <= -1.0, 'Valeko to reach the bar', 40_000);
  } finally {
    pw('keyup', 'KeyW');
  }

  const openBartenderMenu = async () => {
    await waitForState((s) => s.phase === 'playing' && s.activePrompt, 'bar prompt');
    pw('press', 'KeyE');
    await waitForState((s) => s.phase === 'menu', 'bar counter menu');
    clickMenuOption('Order Beer');
  };

  await openBartenderMenu();
  const rootTitles = [...BEER_MENU.map((b) => b.name), 'Wine List →', 'Work a Pour Shift (+₾)'];
  assert.deepEqual(menuTitles(), rootTitles, 'bartender menu choices');
  const overflow = pwEval("Math.max(...['#menu-options', '#menu-panel'].map((q) => document.querySelector(q)).map((o) => o.scrollHeight - o.clientHeight))");
  assert.ok(overflow <= 1, `bartender menu should show every row at 1280x720 (hidden px: ${overflow})`);
  pwScreenshot(path.join(shotsDir, '07_bartender_menu.png'));
  clickMenuOption('Wine List');
  clickMenuOption('← Back');
  assert.deepEqual(menuTitles(), rootTitles, 'wine menu should lead back to the draft menu');
  pwSetTouch(true);
  for (const [w, h] of [[844, 390], [390, 844]]) await checkPhoneMenu(w, h, rootTitles);
  pwSetTouch(false);
  pw('resize', '1280', '720');
  pw('press', 'Escape');

  for (const [i, wine] of WINE_MENU.entries()) {
    await openBartenderMenu();
    clickMenuOption('Wine List');
    if (i === 0) pwScreenshot(path.join(shotsDir, '08_wine_menu.png'));
    const before = pwEval('window.__pintaState()');
    clickMenuOption(wine.name);
    const held = await waitForState((s) => s.heldDrink?.id === wine.id, `${wine.name} in hand`);
    assert.ok(held.cash < before.cash && held.cash >= before.cash - wine.price, `${wine.id} should cost at most ${wine.price}₾`);
    assert.equal(held.heldDrink.sipsLeft, wine.sips);
    await new Promise((r) => setTimeout(r, 600));
    pwScreenshot(path.join(shotsDir, `09_held_${wine.id}.png`));
    // The sip cooldown runs on game time, which crawls on software-rendered hosts (~1 fps), so only
    // the house pour is finished here. checkWineList() drains every wine to the last sip.
    const lastLeft = wine.id === 'house_wine' ? 0 : wine.sips - 1;
    for (let left = wine.sips - 1; left >= lastLeft; left--) {
      const deadline = Date.now() + 60_000;
      let cur = pwEval('window.__pintaState()');
      const sipsLeft = (s) => s.heldDrink?.sipsLeft ?? 0;
      while (sipsLeft(cur) > left && Date.now() < deadline) {
        pw('press', left % 2 ? 'KeyF' : 'Space');
        await new Promise((r) => setTimeout(r, 300));
        cur = pwEval('window.__pintaState()');
      }
      assert.equal(sipsLeft(cur), left, `${wine.id} sip did not register`);
    }
    const done = pwEval('window.__pintaState()');
    if (lastLeft === 0) assert.equal(done.heldDrink, null, `${wine.id} glass should clear when finished`);
    assert.ok(done.respect > held.respect, `${wine.id} sips should add Respect`);
  }
  console.log('[ok] Wine list ordered and sipped in-browser (Saperavi, Rkatsiteli, House Pour)');
}

async function waitForEval(expr, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (pwEval(expr)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

/** Decodes the 8-bit, non-interlaced PNGs that canvas.toBlob() writes. */
function decodePng(buf) {
  assert.equal(buf.readUInt32BE(0), 0x89504e47, 'saved photo is not a PNG');
  const idat = [];
  let width = 0;
  let height = 0;
  let bpp = 0;
  for (let off = 8; off < buf.length; ) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      assert.equal(data[8], 8, 'expected an 8-bit PNG');
      assert.equal(data[12], 0, 'expected a non-interlaced PNG');
      bpp = { 2: 3, 6: 4 }[data[9]];
      assert.ok(bpp, `unexpected PNG colour type ${data[9]}`);
    } else if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const a = x >= bpp ? px[i - bpp] : 0;
      const b = y > 0 ? px[i - stride] : 0;
      const c = x >= bpp && y > 0 ? px[i - stride - bpp] : 0;
      let pred = 0;
      if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[i] = raw[y * (stride + 1) + 1 + x] + pred;
    }
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let ch = 0; ch < 4; ch++) rgba[i * 4 + ch] = ch < bpp ? px[i * bpp + ch] : 255;
  }
  return { width, height, rgba };
}

/** Saves, pins, fails and restarts through the real UI, starting from the title screen. */
async function smokePhotoSave() {
  const photosDir = path.join(shotsDir, 'photos');
  fs.rmSync(photosDir, { recursive: true, force: true });
  const photo = (expr) => `(({ photoMode, photoSave, phase }) => ${expr})(window.__pintaState())`;

  pwEval("document.querySelector('#play-btn').click()");
  await waitForEval(photo("phase === 'playing'"), 'play phase before Photo Mode');
  pw('press', 'KeyP');
  await waitForEval(photo('photoMode'), 'Photo Mode');

  // Paint the controls magenta so any HUD pixel in the saved file is unmistakable
  pwEval("[...document.querySelectorAll('#photo-exit-chip, #photo-bar button')].forEach((el) => { el.style.background = '#ff00ff'; }) ?? true");
  pw(
    'run-code',
    `async (page) => {
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.keyboard.press('Enter')]);
      await download.saveAs(${JSON.stringify(photosDir)} + '/' + download.suggestedFilename());
    }`
  );
  const files = fs.readdirSync(photosDir);
  assert.equal(files.length, 1, `expected one downloaded photo, got ${files}`);
  assert.match(files[0], /^pinta-bar-batumi-\d{4}-\d{2}-\d{2}-01\.png$/);
  const saved = decodePng(fs.readFileSync(path.join(photosDir, files[0])));
  assert.deepEqual([saved.width, saved.height], pwEval("(({ width, height }) => [width, height])(document.querySelector('canvas'))"));
  assert.equal(isBlankPixels(saved.rgba, 24), false, 'saved photo is blank');
  let magenta = 0;
  for (let i = 0; i < saved.rgba.length; i += 4) {
    if (saved.rgba[i] > 240 && saved.rgba[i + 1] < 15 && saved.rgba[i + 2] > 240) magenta += 1;
  }
  assert.ok(magenta < 50, `HUD leaked into the saved photo (${magenta} px)`);

  await waitForEval(photo('photoSave.canPin'), 'pin offer after a save');
  pw('press', 'KeyT');
  await waitForEval(photo('photoSave.wall.count === 1 && !photoSave.canPin'), 'photo pinned to the booth wall');

  // A failed encode reports a toast, and the next save works
  pwEval('(window.__toBlob = HTMLCanvasElement.prototype.toBlob, HTMLCanvasElement.prototype.toBlob = (cb) => setTimeout(cb, 0, null), true)');
  pwEval(`(window.__photoToasts = [], new MutationObserver(() => window.__photoToasts.push(document.querySelector('#photo-toast').className)).observe(document.querySelector('#photo-toast'), { attributes: true }), true)`);
  pw('press', 'Enter');
  await waitForEval("window.__photoToasts.some((c) => c.includes('danger') && !c.includes('hidden'))", 'failed-capture toast');
  assert.equal(pwEval(photo('photoSave.saving || photoSave.canPin')), false, 'a failed capture must not leave a prompt');
  pwEval('(HTMLCanvasElement.prototype.toBlob = window.__toBlob, true)');
  pwEval("document.querySelector('#photo-save-chip').click()");
  await waitForEval(photo('photoSave.shots === 2 && photoSave.canPin'), 'save after a failed capture');

  // Leaving Photo Mode drops the pin offer; restarting the night clears the wall
  pw('press', 'Escape');
  await waitForEval(photo("phase === 'playing' && !photoMode && !photoSave.canPin"), 'clean Photo Mode exit');
  assert.equal(pwEval("getComputedStyle(document.querySelector('#photo-bar')).display"), 'none', '#photo-bar should hide with Photo Mode');
  assert.equal(pwEval(photo('photoSave.wall.count')), 1, 'the wall should last until the night restarts');
  pw('press', 'Escape');
  await waitForEval(photo("phase === 'paused'"), 'pause menu');
  pwEval("document.querySelector('#pause-restart-btn').click()");
  await waitForEval(photo("phase === 'playing' && photoSave.wall.count === 0"), 'restart to clear the booth wall');
  console.log(`[ok] Photo Mode save, PNG content (${saved.width}x${saved.height}), pin, failed capture, and restart clear`);
}

function assertNoConsoleErrors() {
  const consoleOut = pw('console', 'error');
  const errorsMatch = consoleOut.match(/Errors:\s*(\d+)/);
  const errorCount = errorsMatch ? Number(errorsMatch[1]) : (consoleOut.includes('[ERROR]') ? 1 : 0);
  assert.equal(errorCount, 0, `console errors detected:\n${consoleOut}`);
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
    assert.equal(info.cosmeticsBone, 'Head', `expected cosmetics attached to Head bone, got '${info.cosmeticsBone}'`);
    for (const clip of REQUIRED_PLAYER_CLIPS) {
      assert.ok(info.playerClips.includes(clip), `player missing animation clip: ${clip}`);
    }
    assert.equal(info.npcs.length, 5, `expected 5 NPCs, got ${info.npcs.length}`);
    for (const npc of info.npcs) {
      assert.equal(npc.fallback, false, `${npc.id} fell back to procedural rig`);
      assert.ok(npc.clips.length > 0, `${npc.id} has no animation clips`);
    }
    const johnsonInfo = (info.externalNpcs || []).find((n) => n.id === 'npc_johnson');
    assert.ok(johnsonInfo, 'missing external NPC npc_johnson');
    assert.equal(johnsonInfo.fallback, false, 'npc_johnson fell back to procedural rig');
    for (const clip of ['Idle', 'Talk', 'Walk']) {
      assert.ok(
        johnsonInfo.clips.some((c) => c.toLowerCase().includes(clip.toLowerCase())),
        `npc_johnson missing clip ${clip}: ${johnsonInfo.clips}`
      );
    }

    const titleState = pwEval('window.__pintaState()');
    assert.equal(titleState.phase, 'title', `expected initial phase 'title', got '${titleState.phase}'`);
    const readyUi = pwEval(`({
      playDisabled: Boolean(document.querySelector('#play-btn')?.disabled),
      loadingHidden: Boolean(document.querySelector('#loading-screen')?.classList.contains('hidden')),
      loadingPercent: document.querySelector('#loading-percent')?.textContent?.trim() || '',
      metaVersion: document.querySelector('meta[name="app-version"]')?.getAttribute('content')?.trim() || '',
      titleVersion: document.querySelector('#title-version')?.textContent?.trim() || '',
      loadingHasVersion: Boolean(document.querySelector('#loading-screen .version-badge')),
    })`);
    const expectedVersion = readyUi.metaVersion;
    assert.ok(expectedVersion.length > 0, 'served page missing non-empty <meta name="app-version">');
    assert.equal(readyUi.playDisabled, false, '#play-btn should be enabled once boot finishes');
    assert.equal(readyUi.loadingHidden, true, '#loading-screen should be hidden after fade-out');
    assert.equal(readyUi.loadingPercent, '100%', `expected loading screen to finish at 100%, got '${readyUi.loadingPercent}'`);
    assert.equal(readyUi.titleVersion, expectedVersion, `expected #title-version '${expectedVersion}', got '${readyUi.titleVersion}'`);
    assert.equal(readyUi.loadingHasVersion, false, '#loading-screen should not display a version badge');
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

    // Toggle Photo Mode via P: hides HUD chrome cleanly, Esc exits back to playing
    pw('press', 'KeyP');
    await new Promise((r) => setTimeout(r, 250));
    const photoCheck = pwEval(`(() => {
      const root = document.getElementById('game-root');
      const hud = document.getElementById('hud');
      const chip = document.getElementById('photo-exit-chip');
      return {
        statePhoto: window.__pintaState().photoMode,
        hasClass: root.classList.contains('photo-mode'),
        hudDisplay: getComputedStyle(hud).display,
        chipDisplay: getComputedStyle(chip).display,
      };
    })()`);
    assert.equal(photoCheck.statePhoto, true, 'photoMode state should be true after KeyP');
    assert.equal(photoCheck.hasClass, true, '#game-root should have photo-mode class');
    assert.equal(photoCheck.hudDisplay, 'none', '#hud should be hidden in Photo Mode');
    assert.notEqual(photoCheck.chipDisplay, 'none', '#photo-exit-chip should be visible in Photo Mode');
    pwScreenshot(path.join(shotsDir, '03_photo_mode.png'));

    pw('press', 'Escape');
    await new Promise((r) => setTimeout(r, 200));
    const afterExit = pwEval(`(() => ({
      phase: window.__pintaState().phase,
      statePhoto: window.__pintaState().photoMode,
      hasClass: document.getElementById('game-root').classList.contains('photo-mode'),
      hudDisplay: getComputedStyle(document.getElementById('hud')).display,
    }))()`);
    assert.equal(afterExit.phase, 'playing', 'Esc from Photo Mode should return to playing, not pause');
    assert.equal(afterExit.statePhoto, false, 'photoMode should clear on Esc');
    assert.equal(afterExit.hasClass, false, 'photo-mode class should be removed on Esc');
    assert.notEqual(afterExit.hudDisplay, 'none', '#hud should be restored on exiting Photo Mode');
    console.log('[ok] Photo Mode toggled via P, hid HUD, exited cleanly on Esc');
    // Pause menu via Esc displays matching build version, then Esc resumes playing.
    pw('press', 'Escape');
    await new Promise((r) => setTimeout(r, 200));
    const pauseCheck = pwEval(`({
      phase: window.__pintaState().phase,
      pauseHidden: Boolean(document.querySelector('#pause-screen')?.classList.contains('hidden')),
      pauseVersion: document.querySelector('#pause-version')?.textContent?.trim() || '',
    })`);
    assert.equal(pauseCheck.phase, 'paused', 'Esc from playing should open pause menu');
    assert.equal(pauseCheck.pauseHidden, false, '#pause-screen should be visible when paused');
    assert.equal(pauseCheck.pauseVersion, expectedVersion, `expected #pause-version '${expectedVersion}', got '${pauseCheck.pauseVersion}'`);
    pwScreenshot(path.join(shotsDir, '06_pause_version.png'));
    pw('press', 'Escape');
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(pwEval('window.__pintaState().phase'), 'playing', 'Esc from pause should resume playing');
    console.log(`[ok] version badge verified on #title-screen and #pause-screen (${expectedVersion})`);
    // VIP Regulars & Wardrobe panel: buy sunglasses & papakha, check persistence across reload
    pwEval("document.querySelector('#vip-pill').click()");
    await new Promise((r) => setTimeout(r, 250));
    const vipVisible = pwEval("!document.querySelector('#vip-backdrop').classList.contains('hidden')");
    assert.equal(vipVisible, true, 'VIP panel failed to open');
    pwScreenshot(path.join(shotsDir, '03_vip_panel.png'));

    pwEval("document.querySelector('[data-cosmetic-id=\"sunglasses\"]').click()");
    pwEval("document.querySelector('[data-cosmetic-id=\"papakha\"]').click()");
    await new Promise((r) => setTimeout(r, 200));
    const afterEquip = pwEval('window.__pintaState()');
    assert.equal(afterEquip.cash, 10, `expected 10₾ after buying shades (35) + papakha (75), got ${afterEquip.cash}`);
    assert.equal(afterEquip.cosmetics?.sunglassesVisible, true, 'sunglasses should be visible after purchase');
    assert.equal(afterEquip.cosmetics?.papakhaVisible, true, 'papakha should be visible after purchase');

    pw('press', 'Escape');
    await new Promise((r) => setTimeout(r, 200));
    const vipClosed = pwEval("document.querySelector('#vip-backdrop').classList.contains('hidden')");
    assert.equal(vipClosed, true, 'Escape should close VIP panel');

    // Orbit camera to front-3/4 view to inspect Sunglasses & Papakha alignment on Valeko
    pw('keydown', 'KeyQ');
    await new Promise((r) => setTimeout(r, 1450));
    pw('keyup', 'KeyQ');
    await new Promise((r) => setTimeout(r, 200));
    pwScreenshot(path.join(shotsDir, '04_cosmetics_front.png'));

    // Verify localStorage persistence across full page reload
    pw('goto', url);
    await waitForApp();
    await new Promise((r) => setTimeout(r, 400));
    const afterReload = pwEval('window.__pintaState()');
    assert.equal(afterReload.cash, 10, `cash did not persist across reload (got ${afterReload.cash})`);
    assert.ok(afterReload.equippedCosmetics.includes('sunglasses'), 'sunglasses did not persist across reload');
    assert.ok(afterReload.equippedCosmetics.includes('papakha'), 'papakha did not persist across reload');
    pwScreenshot(path.join(shotsDir, '05_title_cosmetics.png'));

    await smokePhotoSave();
    assertNoConsoleErrors(); // The wine smoke reloads the page, which can drop earlier console output.
    await runWineSmoke(url);
    assertNoConsoleErrors();
    await smokeRainNight(shotsDir);
    assertNoConsoleErrors();
    console.log(`[ok] playwright smoke passed (moved=${moved.toFixed(2)}m, consoleErrors=0, shots=${shotsDir})`);
  } finally {
    try { pw('close'); } catch {}
    if (serverProc) {
      serverProc.kill('SIGTERM');
    }
  }
}

function assertDistVersionMeta(distDir, skipLocalDist = false) {
  if (skipLocalDist) return false;
  const indexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexPath)) return false;
  const distHtml = fs.readFileSync(indexPath, 'utf8');
  assert.match(distHtml, /<meta\s+name="app-version"\s+content="[^"]+"/i, 'dist/index.html missing non-empty app-version meta tag');
  return true;
}

function checkCliampControlGuard() {
  const hits = new Map();
  const baseReq = (headers = {}) => ({ headers: { host: '127.0.0.1:5173', ...headers }, socket: { remoteAddress: '127.0.0.1' } });
  assert.equal(checkControlRequest(baseReq(), { token: '', now: 1000, hits }).status, 200);
  assert.equal(checkControlRequest(baseReq({ origin: 'http://127.0.0.1:5173' }), { token: '', now: 1001, hits }).status, 200);
  assert.equal(checkControlRequest(baseReq({ origin: 'https://evil.example' }), { token: '', now: 1002, hits }).status, 403);
  assert.equal(checkControlRequest(baseReq({ origin: 'not-a-url' }), { token: '', now: 1003, hits }).status, 403);

  const authHits = new Map();
  assert.equal(checkControlRequest(baseReq(), { token: 's3cr3t', now: 1000, hits: authHits }).status, 401);
  assert.equal(checkControlRequest(baseReq({ authorization: 'Bearer wrong' }), { token: 's3cr3t', now: 1001, hits: authHits }).status, 401);
  assert.equal(checkControlRequest(baseReq({ authorization: 'Bearer s3cr3t' }), { token: 's3cr3t', now: 1002, hits: authHits }).status, 200);
  assert.equal(checkControlRequest(baseReq({ 'x-cliamp-token': 's3cr3t' }), { token: 's3cr3t', now: 1003, hits: authHits }).status, 200);

  const rateHits = new Map();
  for (let i = 0; i < 20; i++) {
    // Rotating spoofed X-Forwarded-For must NOT bypass the peer-socket quota.
    assert.equal(checkControlRequest(baseReq({ 'x-forwarded-for': `203.0.113.${i}` }), { token: '', now: 10_000 + i, hits: rateHits }).status, 200);
  }
  assert.equal(checkControlRequest(baseReq({ 'x-forwarded-for': '203.0.113.250' }), { token: '', now: 10_050, hits: rateHits }).status, 429);
  assert.equal(rateHits.size, 1, 'spoofed X-Forwarded-For must not create extra rate-limit keys');
  assert.equal(checkControlRequest(baseReq(), { token: '', now: 21_000, hits: rateHits }).status, 200);

  // Stale keys expire and active map size stays bounded at 256.
  const capHits = new Map();
  for (let i = 0; i < 320; i++) {
    checkControlRequest({ headers: { host: '127.0.0.1:5173' }, socket: { remoteAddress: `198.51.100.${i}` } }, { token: '', now: 50_000, hits: capHits });
  }
  assert.ok(capHits.size <= 256, `expected controlHits bounded <= 256, got ${capHits.size}`);
  checkControlRequest(baseReq(), { token: '', now: 65_000, hits: capHits });
  assert.equal(capHits.size, 1, 'expired peer keys must be pruned after window elapses');
  // External matching Origin+Host proxied from a container bridge peer IP stays allowed; mismatch fails.
  const bridgeReq = (headers = {}) => ({ headers: { host: 'bar.example', ...headers }, socket: { remoteAddress: '172.29.0.2' } });
  const bridgeHits = new Map();
  assert.equal(checkControlRequest(bridgeReq({ origin: 'https://bar.example' }), { token: '', now: 70_000, hits: bridgeHits }).status, 200);
  assert.equal(checkControlRequest(bridgeReq({ origin: 'https://other.example' }), { token: '', now: 70_001, hits: bridgeHits }).status, 403);

  // CLIAMP_BRIDGE_HOST validates localhost/IP literals and blocks wildcard binds.
  assert.equal(parseBridgeHost(undefined), '127.0.0.1');
  assert.equal(parseBridgeHost('  '), '127.0.0.1');
  assert.equal(parseBridgeHost('localhost'), 'localhost');
  assert.equal(parseBridgeHost('127.0.0.1'), '127.0.0.1');
  assert.equal(parseBridgeHost('::1'), '::1');
  assert.equal(parseBridgeHost('172.29.0.1'), '172.29.0.1');
  for (const badHost of ['0.0.0.0', '::', '0:0:0:0:0:0:0:0', '::ffff:0.0.0.0', '0:0:0:0:0:ffff:0.0.0.0', 'example.com', 'http://127.0.0.1']) {
    assert.throws(() => parseBridgeHost(badHost), `expected parseBridgeHost(${badHost}) to throw`);
  }

  // CLIAMP_BRIDGE_URL accepts origin-only http/https URLs and falls back to loopback port.
  assert.equal(parseBridgeUrl(undefined, 5174), 'http://127.0.0.1:5174');
  assert.equal(parseBridgeUrl('', 5184), 'http://127.0.0.1:5184');
  assert.equal(parseBridgeUrl('http://172.29.0.1:5184/', 5174), 'http://172.29.0.1:5184');
  assert.equal(parseBridgeUrl('https://bridge.internal:8443', 5174), 'https://bridge.internal:8443');
  for (const badUrl of ['file:///etc/passwd', 'ws://172.29.0.1:5184', 'http://user:pass@172.29.0.1:5184', 'http://172.29.0.1:5184/api', 'http://172.29.0.1:5184?x=1', 'not-a-url']) {
    assert.throws(() => parseBridgeUrl(badUrl, 5174), `expected parseBridgeUrl(${badUrl}) to throw`);
  }

  assert.equal(resolveAppVersion({ env: { APP_VERSION: '  v1.2.3  ' }, runGit: () => { throw new Error('git must not run when APP_VERSION is set'); } }), 'v1.2.3');
  assert.equal(resolveAppVersion({ env: { APP_VERSION: '   ' }, runGit: () => '0291d26\n' }), '0291d26');
  assert.equal(resolveAppVersion({ env: {}, runGit: () => { throw new Error('no git'); } }), 'dev');
  assert.equal(resolveAppVersion({ env: {}, runGit: () => '   ' }), 'dev');
  assert.ok(resolveAppVersion().length > 0, 'resolveAppVersion() must return a non-empty string');

  const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'pinta-dist-meta-'));
  try {
    fs.writeFileSync(path.join(tmpDist, 'index.html'), '<html><head></head></html>');
    assert.throws(() => assertDistVersionMeta(tmpDist, false), /missing non-empty app-version meta tag/);
    assert.equal(assertDistVersionMeta(tmpDist, true), false, '--url must skip stale local dist/index.html');
    fs.writeFileSync(path.join(tmpDist, 'index.html'), '<html><head><meta name="app-version" content="v1.0.0"></head></html>');
    assert.equal(assertDistVersionMeta(tmpDist, false), true);
  } finally {
    fs.rmSync(tmpDist, { recursive: true, force: true });
  }
  assertDistVersionMeta(DIST_DIR, Boolean(providedUrl));

  console.log('[ok] cliamp control CSRF origin, optional token auth, bridge host/URL validation & bounded peer rate limit');
}

function parseImageMaxDim(buf, mimeType) {
  if (mimeType === 'image/png' && buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return Math.max(buf.readUInt32BE(16), buf.readUInt32BE(20));
  }
  if (mimeType === 'image/webp' && buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return Math.max(w, h);
    }
    if (chunk === 'VP8L' && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      const w = 1 + (bits & 0x3fff);
      const h = 1 + ((bits >> 14) & 0x3fff);
      return Math.max(w, h);
    }
    if (chunk === 'VP8 ' && buf.length >= 30) {
      const w = buf.readUInt16LE(26) & 0x3fff;
      const h = buf.readUInt16LE(28) & 0x3fff;
      return Math.max(w, h);
    }
  }
  if (mimeType === 'image/jpeg' && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let off = 2;
    while (off + 4 < buf.length) {
      if (buf[off] !== 0xff) {
        off += 1;
        continue;
      }
      while (off < buf.length && buf[off] === 0xff) off += 1;
      if (off >= buf.length) break;
      const marker = buf[off++];
      if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (off + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(off);
      if (segLen < 2 || off + segLen > buf.length) break;
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof && off + 7 <= buf.length) {
        const h = buf.readUInt16BE(off + 3);
        const w = buf.readUInt16BE(off + 5);
        return Math.max(w, h);
      }
      off += segLen;
    }
  }
  return 0;
}

function checkNpcPipelineRegressions() {
  const repoRoot = path.resolve(PUBLIC_DIR, '..', '..');
  const optimizeSrc = fs.readFileSync(path.join(repoRoot, 'blender', 'optimize_glbs.py'), 'utf8');
  assert.ok(optimizeSrc.includes('is_npc=path.name.startswith("npc_")'), 'optimize_glbs.py must pass explicit is_npc flag');
  assert.ok(optimizeSrc.includes('EXT_texture_webp'), 'optimize_glbs.py must handle EXT_texture_webp sources');

  const rebuildSrc = fs.readFileSync(path.join(repoRoot, 'blender', 'scripts', '30_rebuild_npcs_anatomical.py'), 'utf8');
  assert.ok(/if hasattr\(m,\s*"surface_render_method"\):\s*\n\s*m\.surface_render_method\s*=\s*"BLENDED"/.test(rebuildSrc), 'surface_render_method must be guarded');
  assert.ok(/if hasattr\(m,\s*"blend_method"\):\s*\n\s*m\.blend_method\s*=\s*"BLEND"/.test(rebuildSrc), 'blend_method must be guarded');
  assert.ok(!/m\.blend_method\s*=\s*"BLEND"\s*if\s*hasattr/.test(rebuildSrc), 'blend_method must not use unguarded ternary assignment');
  assert.ok(rebuildSrc.includes('if not arm.get("_v2_grold_polished"):') && rebuildSrc.includes('arm["_v2_grold_polished"] = True'), 'polish_grold must be idempotent');
  const clipsSection = rebuildSrc.slice(rebuildSrc.indexOf('def author_personality_clips'));
  assert.ok(!/t\s*\*\s*0\.5/.test(clipsSection.slice(0, clipsSection.indexOf('def export_npc_glb'))), 'NPC Idle/Talk/Walk clips must use full-cycle frequencies');

  // Self-test JPEG SOF0 parsing and unreadable-header rejection
  const fakeJpg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x00, 0x08, 0x00, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  assert.equal(parseImageMaxDim(fakeJpg, 'image/jpeg'), 2048, 'JPEG SOF0 parser failed');
  assert.equal(parseImageMaxDim(Buffer.from([0x00, 0x01]), 'image/jpeg'), 0, 'unreadable JPEG must return 0');

  // Verify every exported NPC GLB keeps embedded images <= 1024px, carries COLOR_0 AO, and declares Meshopt + WebP
  for (const name of ['npc_bartender.glb', 'npc_bouncer.glb', 'npc_buddy.glb', 'npc_jukebox.glb', 'npc_regular.glb']) {
    const raw = fs.readFileSync(path.join(PUBLIC_DIR, 'models', name));
    const jlen = raw.readUInt32LE(12);
    const gltf = JSON.parse(raw.subarray(20, 20 + jlen).toString('utf8'));
    const used = gltf.extensionsUsed || [];
    assert.ok(used.includes('EXT_meshopt_compression'), `${name} missing EXT_meshopt_compression`);
    assert.ok(used.includes('EXT_texture_webp'), `${name} missing EXT_texture_webp`);
    for (const m of gltf.meshes || []) {
      for (const pr of m.primitives || []) {
        assert.ok(pr.attributes && 'COLOR_0' in pr.attributes, `${name}/${m.name} missing COLOR_0 AO`);
      }
    }
    const boff = 20 + jlen;
    const blen = raw.readUInt32LE(boff);
    const bin = raw.subarray(boff + 8, boff + 8 + blen);
    for (const im of gltf.images || []) {
      const bv = gltf.bufferViews[im.bufferView];
      if (!bv || bv.extensions) continue;
      const off = bv.byteOffset || 0;
      const dim = parseImageMaxDim(bin.subarray(off, off + bv.byteLength), im.mimeType);
      assert.ok(dim > 0, `${name}/${im.name} has unreadable ${im.mimeType} dimensions`);
      assert.ok(dim <= 1024, `${name}/${im.name} exceeds 1024px cap (${dim}px)`);
    }
  }
  console.log('[ok] NPC pipeline regressions (is_npc 1024px cap, Blender guards, Grold idempotency, Idle loops, COLOR_0 AO)');
}

async function checkNpcHeadLookAtNoSpin() {
  const prevSelf = globalThis.self;
  const prevBitmap = globalThis.createImageBitmap;
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  try {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    await MeshoptDecoder.ready;

    const npcFiles = [
      'npc_bartender.glb',
      'npc_bouncer.glb',
      'npc_regular.glb',
      'npc_buddy.glb',
      'npc_jukebox.glb',
      'npc_johnson.glb',
    ];
    for (const file of npcFiles) {
      const buf = fs.readFileSync(path.join(PUBLIC_DIR, 'models', file));
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const gltf = await new Promise((resolve, reject) => loader.parse(ab.slice(0), '', resolve, reject));
      const refGltf = await new Promise((resolve, reject) => loader.parse(ab.slice(0), '', resolve, reject));
      const findHead = (scene) => {
        let found = null;
        scene.traverse((obj) => {
          if (!obj?.isBone) return;
          const n = (obj.name || '').toLowerCase();
          if (n === 'head') found = obj;
          else if (n === 'def-spine.006' || n === 'def-spine006') found = found || obj;
        });
        return found;
      };
      const headBone = findHead(gltf.scene);
      const refHeadBone = findHead(refGltf.scene);
      assert.ok(headBone && refHeadBone, `${file}: missing head bone`);

      for (const clipKey of ['walk', 'idle']) {
        const clip = gltf.animations.find((a) => a.name.toLowerCase().includes(clipKey));
        const refClip = refGltf.animations.find((a) => a.name.toLowerCase().includes(clipKey));
        assert.ok(clip && refClip, `${file}: missing ${clipKey} clip`);
        const mixer = new THREE.AnimationMixer(gltf.scene);
        const refMixer = new THREE.AnimationMixer(refGltf.scene);
        mixer.clipAction(clip).play();
        refMixer.clipAction(refClip).play();
        const root = gltf.scene;
        root.position.set(0, 0, 0);
        root.rotation.set(0, Math.PI, 0); // npc.yaw = 0, modelOffset = PI
        const npc = {
          id: file.replace('.glb', ''),
          pos: new THREE.Vector3(0, 0, 0),
          yaw: 0,
          recoilTimer: 0,
          partyPhase: null,
          actor: { root, headBone },
        };
        const playerPos = new THREE.Vector3(-1.5, 0, -2.0); // left-front of NPC
        for (let f = 0; f < 60; f++) {
          restoreNpcHeadLookAt([npc]);
          mixer.update(0.016);
          refMixer.update(0.016);
          applyNpcHeadLookAt([npc], playerPos, 1.56, 0.016);
          const e = new THREE.Euler().setFromQuaternion(headBone.quaternion, 'YXZ');
          const deg = (r) => Math.abs((r * 180) / Math.PI);
          assert.ok(deg(e.y) <= 55, `${file}/${clipKey} frame ${f}: head yaw spun to ${deg(e.y).toFixed(1)}deg`);
          assert.ok(deg(e.x) <= 45, `${file}/${clipKey} frame ${f}: head pitch exceeded ${deg(e.x).toFixed(1)}deg`);
          assert.ok(deg(e.z) <= 22, `${file}/${clipKey} frame ${f}: head roll exceeded ${deg(e.z).toFixed(1)}deg`);
        }
        // Restoring must match an independent scene+mixer advanced without look-at
        restoreNpcHeadLookAt([npc]);
        assert.ok(
          headBone.quaternion.angleTo(refHeadBone.quaternion) < 1e-4,
          `${file}/${clipKey}: restored head pose diverged from independent reference mixer`
        );
      }
    }
    console.log('[ok] NPC head look-at stays bounded across 60 frames on Walk & Idle (all 6 NPCs)');
  } finally {
    if (prevSelf === undefined) delete globalThis.self;
    else globalThis.self = prevSelf;
    if (prevBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = prevBitmap;
  }
}

function checkHighTopTables() {
  const layout = normalizeLayout(JSON.parse(fs.readFileSync(LAYOUT_PATH, 'utf8')));
  const defs = resolveHighTopDefs(layout);
  assert.deepEqual(
    defs.map((d) => d.id),
    HIGHTOP_TABLE_IDS,
    'high-top definitions must cover hightop_0/1/2'
  );
  for (const def of defs) {
    const rawCol = layout.colliders.find((c) => c.id === def.id);
    const defaultCol = DEFAULT_LAYOUT.colliders.find((c) => c.id === def.id);
    assert.ok(rawCol && defaultCol, `missing collider for ${def.id}`);
    assert.equal(def.x, rawCol.x, `${def.id} x must match bar_layout.json`);
    assert.equal(def.z, rawCol.z, `${def.id} z must match bar_layout.json`);
    assert.equal(def.x, defaultCol.x, `${def.id} x must match DEFAULT_LAYOUT`);
    assert.equal(def.z, defaultCol.z, `${def.id} z must match DEFAULT_LAYOUT`);
    assert.ok(HIGHTOP_TOP_Y > 1.0 && HIGHTOP_TOP_Y < 1.1, 'high-top tabletop y must match Blender mesh height');
    assert.equal(isInBarZone({ x: def.x, z: def.z }), false, `${def.id} must not overlap bar zone`);
  }

  // Interactable proximity & non-hijacking check against Beer Pong, Jukebox, Karaoke, Lena & TV
  const interactables = buildHighTopInteractables(layout);
  assert.equal(interactables.length, 3);
  const neighbors = [
    { name: 'beer_pong', x: 5.15, z: 4.55 },
    { name: 'jukebox', x: 5.45, z: -3.95 },
    { name: 'karaoke', x: 6.02, z: -2.42 },
    { name: 'lena', x: 4.7, z: -3.8 },
    { name: 'bar_tv', x: DEFAULT_TV_POS.x, z: DEFAULT_TV_POS.z },
  ];
  for (const nb of neighbors) {
    for (const item of interactables) {
      const dist = Math.hypot(nb.x - item.pos[0], nb.z - item.pos[2]);
      assert.ok(dist > 1.15, `${item.id} too close to ${nb.name} (${dist.toFixed(2)}m)`);
    }
  }
  assert.ok(HIGHTOP_INTERACT_RADIUS <= 1.4, 'high-top reach should stay compact');
  assert.equal(HIGHTOP_TABLES.length, 3);

  // Pure drink parking, swapping, wine/water/flight preservation, and Boris clear rule
  const state = createHighTopTableState();
  const [stout, amber, wheat, lager, flight, water] = BEER_MENU;
  const [saperavi] = WINE_MENU;
  assert.equal(parkHighTopDrink(state, 'bad_id', stout).ok, false);
  assert.equal(parkHighTopDrink(state, 'hightop_0', null).ok, false);
  assert.equal(parkHighTopDrink(state, 'hightop_0', { ...saperavi, sipsLeft: 2, maxSips: 4 }).ok, true);
  assert.equal(parkHighTopDrink(state, 'hightop_0', stout).reason, 'occupied');
  assert.match(getHighTopPromptLabel(state, defs[0]), /Pick Up Saperavi/);

  const swapped = swapHighTopDrink(state, 'hightop_0', { ...flight, sipsLeft: 3, maxSips: 6 });
  assert.equal(swapped.ok, true);
  assert.equal(swapped.pickedUp.id, 'saperavi');
  assert.equal(swapped.pickedUp.isWine, true);
  assert.equal(swapped.pickedUp.sipsLeft, 2);
  assert.equal(getHighTopEntry(state, 'hightop_0').parkedDrink.isFlight, true);
  assert.equal(getHighTopEntry(state, 'hightop_0').parkedDrink.sipsLeft, 3);
  assert.equal(parkHighTopDrink(state, 'hightop_2', { ...stout, sipsLeft: 2, maxSips: 4 }).ok, true);
  const takenBack = takeHighTopDrink(state, 'hightop_2');
  assert.equal(takenBack?.id, 'stout');
  assert.equal(takenBack?.sipsLeft, 2);
  assert.equal(takeHighTopDrink(state, 'hightop_2'), null);

  // Drinks parked on hightop_0 and hightop_1 clear only when leaving bar and returning with heat >= 2
  assert.equal(parkHighTopDrink(state, 'hightop_1', { ...water, sipsLeft: 2, maxSips: 3 }).ok, true);
  assert.deepEqual(tickHighTopTables(state, 1.0, { outside: true, heat: 1 }), []);
  assert.equal(getHighTopEntry(state, 'hightop_1').leftBarWithParked, true);
  assert.deepEqual(tickHighTopTables(state, 1.0, { outside: false, heat: 1 }), []);
  assert.equal(getHighTopEntry(state, 'hightop_1').leftBarWithParked, false, 'safe return must clear leftBarWithParked');
  assert.deepEqual(tickHighTopTables(state, 1.0, { outside: false, heat: 3 }), [], 'gaining heat indoors after a safe return must not clear parked drinks');
  assert.ok(getHighTopEntry(state, 'hightop_1').parkedDrink, 'safe return followed by indoor heat should keep parked drink safe');
  tickHighTopTables(state, 1.0, { outside: true, heat: 2 });
  const clearedEvents = tickHighTopTables(state, 1.0, { outside: false, heat: 2 });
  assert.deepEqual(clearedEvents, [
    { type: 'drink_cleared', tableId: 'hightop_0', drinkName: flight.name },
    { type: 'drink_cleared', tableId: 'hightop_1', drinkName: water.name },
  ]);
  assert.equal(getHighTopEntry(state, 'hightop_0').parkedDrink, null);
  assert.equal(getHighTopEntry(state, 'hightop_1').parkedDrink, null);
  assert.equal(getHighTopEntry(state, 'hightop_1').parkedCleared, true);
  assert.match(getHighTopPromptLabel(state, defs[1]), /Empty Ring/);
  assert.equal(clearHighTopClearedFlag(state, 'hightop_1'), true);
  assert.equal(clearHighTopClearedFlag(state, 'hightop_1'), false);

  // Invalid dt safety and cooldowns
  assert.deepEqual(tickHighTopTables(state, Number.NaN, { outside: false, heat: 0 }), []);
  assert.deepEqual(tickHighTopTables(state, -5, { outside: false, heat: 0 }), []);

  // Complimentary bar nuts / semichki snack clamping & shared cooldown
  const snackRes = claimHighTopSnack(state, 'hightop_0', { buzz: 20, hp: 96, maxHp: 100, rng: () => 0.1 });
  assert.equal(snackRes.ok, true);
  assert.equal(snackRes.buzz, 20 + SNACK_BUZZ_DELTA);
  assert.equal(snackRes.buzzDelta, SNACK_BUZZ_DELTA);
  assert.equal(snackRes.hp, 100);
  assert.equal(snackRes.hpDelta, 4);
  assert.equal(claimHighTopSnack(state, 'hightop_2', { buzz: 20, hp: 80 }).reason, 'cooldown');
  const clampZero = createHighTopTableState();
  const snackLow = claimHighTopSnack(clampZero, 'hightop_0', { buzz: 2, hp: 50, maxHp: 100, rng: () => 0.5 });
  assert.equal(snackLow.buzz, 0);
  assert.equal(snackLow.hpDelta, SNACK_HP_DELTA);
  tickHighTopTables(state, SNACK_COOLDOWN_SEC + 0.1);
  assert.equal(state.snackCooldown, 0);

  // Coaster flick fidget & wager payouts + guards
  assert.equal(resolveCoasterFlick(state, 'hightop_0', { mode: 'bogus' }).reason, 'invalid_mode');
  const fidgetWin = resolveCoasterFlick(state, 'hightop_0', { mode: 'fidget', rng: () => 0.7 });
  assert.equal(fidgetWin.ok, true);
  assert.equal(fidgetWin.landed, true);
  assert.equal(fidgetWin.respectDelta, 2);
  assert.equal(resolveCoasterFlick(state, 'hightop_0', { mode: 'fidget', rng: () => 0.7 }).reason, 'cooldown');
  tickHighTopTables(state, COASTER_FIDGET_COOLDOWN_SEC);
  const fidgetMiss = resolveCoasterFlick(state, 'hightop_0', { mode: 'fidget', rng: () => 0.1 });
  assert.equal(fidgetMiss.landed, false);
  assert.equal(fidgetMiss.respectDelta, 0);

  assert.equal(resolveCoasterFlick(state, 'hightop_0', { mode: 'wager', cash: 20, nearbyPatronName: null }).reason, 'no_patron');
  assert.equal(resolveCoasterFlick(state, 'hightop_0', { mode: 'wager', cash: 4, nearbyPatronName: 'Igor' }).reason, 'insufficient_cash');
  const wagerWin = resolveCoasterFlick(state, 'hightop_0', { mode: 'wager', cash: 20, nearbyPatronName: 'Igor', rng: () => 0.9 });
  assert.equal(wagerWin.won, true);
  assert.equal(wagerWin.cashDelta, COASTER_WAGER);
  assert.equal(wagerWin.respectDelta, 3);
  assert.equal(resolveCoasterFlick(state, 'hightop_0', { mode: 'wager', cash: 20, nearbyPatronName: 'Igor' }).reason, 'cooldown');
  tickHighTopTables(state, COASTER_WAGER_COOLDOWN_SEC);
  const wagerLoss = resolveCoasterFlick(state, 'hightop_0', { mode: 'wager', cash: 20, nearbyPatronName: 'Lena', rng: () => 0.1 });
  assert.equal(wagerLoss.won, false);
  assert.equal(wagerLoss.cashDelta, -COASTER_WAGER);
  assert.equal(wagerLoss.respectDelta, 0);

  // Regular filtering & toast cooldown
  const nearby = findNearbyHighTopRegulars(
    defs[0],
    [
      { id: 'npc_bouncer', name: 'Boris', pos: { x: 1.8, z: 1.8 } },
      { id: 'npc_bartender', name: 'Mikhail', pos: { x: 1.8, z: 1.7 } },
      { id: 'npc_buddy', name: 'Alexey', pos: { x: 3.5, z: 1.6 } },
      { id: 'npc_regular', name: 'Igor', pos: { x: 2.3, z: 1.6 } },
      { id: 'npc_jukebox', name: 'Lena', pos: { x: 12, z: 12 } },
    ]
  );
  assert.deepEqual(nearby.map((n) => n.name), ['Igor', 'Alexey']);
  assert.equal(claimHighTopToast(state, 'hightop_0', nearby.length).respectDelta, 4);
  assert.equal(claimHighTopToast(state, 'hightop_0', 0).reason, 'cooldown');
  tickHighTopTables(state, TOAST_COOLDOWN_SEC);
  assert.equal(claimHighTopToast(state, 'hightop_0', 0).respectDelta, 2);

  // 3D prop builder & update/reset/dispose without WebGL
  const propRig = buildHighTopTables(null, layout);
  assert.equal(propRig.interactables.length, 3);
  parkHighTopDrink(propRig.state, 'hightop_0', { ...stout, sipsLeft: 2, maxSips: 4 });
  parkHighTopDrink(propRig.state, 'hightop_1', { ...saperavi, sipsLeft: 3, maxSips: 4 });
  parkHighTopDrink(propRig.state, 'hightop_2', { ...flight, sipsLeft: 4, maxSips: 6 });
  propRig.update(1, 0.016, propRig.state);
  assert.equal(propRig.group.getObjectByName('hightop_0_ParkedPint').visible, true);
  assert.equal(propRig.group.getObjectByName('hightop_1_ParkedWine').visible, true);
  assert.equal(propRig.group.getObjectByName('hightop_2_ParkedFlight').visible, true);
  propRig.reset();
  assert.equal(propRig.group.getObjectByName('hightop_0_ParkedPint').visible, false);
  propRig.dispose();

  // GameSimulation menu flow + reset across Restart / WASTED / KO / BUSTED
  const makeSimWithTables = () => {
    const rig = buildHighTopTables(null, layout);
    const noop = () => {};
    let healed = 0;
    const sim = makeDrinkSim({
      layout,
      highTopTables: rig,
      npcs: [{ id: 'npc_regular', name: 'Igor', pos: new THREE.Vector3(2.2, 0, 1.6), homePos: new THREE.Vector3(2.2, 0, 1.6), homeYaw: 0, talkingTimer: 0 }],
      playerPos: new THREE.Vector3(1.8, 0, 0.65),
      keys: new Set(),
      bumpCooldown: new Map(),
      boulevard: { wakePos: [0, 0, 8], wakeYaw: 0, isOutside: () => false },
      atmosphereScheduler: { reset: () => ({}) },
      brawl: {
        getState: () => ({ health: 90, maxHealth: 100 }),
        heal: (n) => { healed += n; },
        reset: noop,
      },
      progression: { cash: 100, respect: 0, highScores: {}, unlockedCosmetics: [], equippedCosmetics: [] },
      standUp: noop,
      setBlocking: noop,
      spawnBubble: noop,
      _cancelSupra: noop,
      _refundAndClearMatchWatch: noop,
      _syncProgression: noop,
      addRespect(n) { this.respect += n; },
    });
    sim.hud = new Proxy(
      { setPhase: noop, pushToast: noop, openMenu: (menu) => { sim.menu = menu; } },
      { get: (target, prop) => (prop in target ? target[prop] : noop) }
    );
    sim.closeMenu = () => { sim.phase = 'playing'; };
    return { sim, rig, getHealed: () => healed };
  };

  {
    const { sim, rig, getHealed } = makeSimWithTables();
    const prompt = sim._findClosestPrompt();
    assert.equal(prompt?.type, 'hightop_table');
    assert.equal(prompt?.tableId, 'hightop_0');

    sim.equipDrink(stout);
    sim.drinkSip();
    sim._openHighTopMenu('hightop_0');
    assert.equal(sim.menu.options.length, 4);
    pickMenuOption(sim, `Set Down ${stout.name}`);
    assert.equal(sim.heldDrink, null);
    assert.equal(getHighTopEntry(rig.state, 'hightop_0').parkedDrink.sipsLeft, stout.sips - 1);

    // Swap a held Saperavi with the parked stout while preserving both sip counts
    sim.equipDrink(saperavi);
    sim.drinkTimer = 0;
    sim.drinkSip();
    sim._openHighTopMenu('hightop_0');
    pickMenuOption(sim, `Swap Drinks (Take ${stout.name})`);
    assert.equal(sim.heldDrink?.id, stout.id);
    assert.equal(sim.heldDrink.sipsLeft, stout.sips - 1);
    assert.equal(getHighTopEntry(rig.state, 'hightop_0').parkedDrink.id, 'saperavi');
    assert.equal(getHighTopEntry(rig.state, 'hightop_0').parkedDrink.isWine, true);
    assert.equal(getHighTopEntry(rig.state, 'hightop_0').parkedDrink.sipsLeft, saperavi.sips - 1);

    sim.buzz = 18;
    sim._openHighTopMenu('hightop_0');
    pickMenuOption(sim, 'Grab Bar Nuts / Semichki');
    assert.equal(sim.buzz, 12);
    assert.equal(getHealed(), SNACK_HP_DELTA);

    // Pick back up into empty hand
    sim.clearHeldDrink();
    sim._openHighTopMenu('hightop_0');
    pickMenuOption(sim, `Pick Up ${saperavi.name}`);
    assert.equal(sim.heldDrink?.id, 'saperavi');
    assert.equal(sim.heldDrink.sipsLeft, saperavi.sips - 1);

    // Coaster flick submenu & back navigation + toast
    sim._openHighTopMenu('hightop_0');
    pickMenuOption(sim, 'Coaster Flick');
    assert.equal(sim.menu.options.length, 3);
    pickMenuOption(sim, 'Back to Table');
    assert.equal(sim.menu.options.length, 4);
    pickMenuOption(sim, 'Toast Igor');
    assert.ok(sim.respect > 0);

    // Real equipDrink -> park/swap path must preserve foamColor for non-stout beers
    sim.clearHeldDrink();
    sim.equipDrink(amber);
    sim._openHighTopMenu('hightop_1');
    pickMenuOption(sim, `Set Down ${amber.name}`);
    assert.equal(getHighTopEntry(rig.state, 'hightop_1').parkedDrink.foamColor, amber.foamColor);

    sim.equipDrink(lager);
    sim._openHighTopMenu('hightop_1');
    pickMenuOption(sim, `Swap Drinks (Take ${amber.name})`);
    assert.equal(sim.heldDrink?.foamColor, amber.foamColor);
    assert.equal(getHighTopEntry(rig.state, 'hightop_1').parkedDrink.foamColor, lager.foamColor);

    sim.equipDrink(wheat);
    sim._openHighTopMenu('hightop_1');
    pickMenuOption(sim, `Swap Drinks (Take ${lager.name})`);
    assert.equal(sim.heldDrink?.foamColor, lager.foamColor);
    assert.equal(getHighTopEntry(rig.state, 'hightop_1').parkedDrink.foamColor, wheat.foamColor);
    rig.update(0, 0.016, rig.state);
    assert.equal(
      rig.group.getObjectByName('hightop_1_ParkedPint').children[2].material.color.getHexString(),
      wheat.foamColor.slice(1).toLowerCase()
    );

    // WASTED, KO, BUSTED & Restart must clear parked drinks
    const prevDoc = globalThis.document;
    globalThis.document = { pointerLockElement: null, exitPointerLock: () => {} };
    try {
      for (const resetFn of [
        (s) => s.restartGame(),
        (s) => s.triggerWastedSequence('wasted'),
        (s) => s.triggerWastedSequence('ko', 'Boris'),
        (s) => s.wakeUpOnBoulevard(),
        (s) => s.triggerEnd('busted'),
      ]) {
        sim.phase = 'playing';
        parkHighTopDrink(rig.state, 'hightop_0', stout);
        resetFn(sim);
        assert.equal(getHighTopEntry(rig.state, 'hightop_0').parkedDrink, null, 'end/reset path must clear parked drink');
      }
    } finally {
      if (prevDoc === undefined) delete globalThis.document;
      else globalThis.document = prevDoc;
    }
    rig.dispose();
  }

  console.log('[ok] standing high-top tables (park/swap drink, nuts, coaster flick, toast, clearance, resets)');
}

checkStaticContracts();
checkNpcPipelineRegressions();
await checkNpcHeadLookAtNoSpin();
checkCliampControlGuard();
await checkWineList();
checkTbcAtm();
checkHeroBoothPrompt();
checkHighTopTables();
checkBarStoolsAndDance();
checkLoadingTracker();
checkSpatialAudio();
checkPartyFx();
checkPhotoSave();
checkAtmosphereAndMatchEvents();
checkRainWeather();
checkMatchWatchBetting();
checkBoulevardStreet();
checkKaraoke();
checkSupraMode();
checkMpSocial();
await checkMultiplayerWsIntegration();
checkProgressionUnit();
await checkMultiplayerLeaderboardEndpoint();
if (!staticOnly) {
  await runSmokeTest();
}
