// Pure evening-to-sunrise cycle math, Happy Hour discount rules, and Dinamo Batumi match scheduler.
// Zero DOM or Three.js dependencies so Node verification scripts can import it directly.

import { applyRainToAtmosphere, createWeatherScheduler } from './weather.js';

export const DEFAULT_PHASE_DURATION_SEC = 108; // 5 phases * 108s = 540s (9 minutes full loop)
export const HAPPY_HOUR_DISCOUNT = 0.25;
export const MATCH_PROMO_DISCOUNT = 0.15;
export const MATCH_CYCLE_SEC = 210;
export const MATCH_DURATION_SEC = 80;
export const MATCH_START_OFFSET_SEC = 35;
export const MATCH_PRE_KICKOFF_SEC = 18;

export const CYCLE_PHASES = [
  {
    id: 'sunset',
    label: 'Sunset',
    shortLabel: 'SUNSET',
    toast: 'BATUMI SUNSET • GOLDEN HOUR OVER THE SEA',
    drinkDiscount: 0,
    bgHex: '#312334',
    fogHex: '#281c18',
    skyTintHex: '#d89a84',
    windowTintHex: '#ffc694',
    windowEmissiveIntensity: 1.55,
    hemiSkyHex: '#ffd7a8',
    hemiGroundHex: '#221c2c',
    hemiIntensity: 0.86,
    twilightColorHex: '#ffad70',
    twilightIntensity: 1.48,
    warmKeyIntensity: 0.92,
    pendantFactor: 0.90,
    moonOpacity: 0.22,
    waterTintHex: '#2b476e',
  },
  {
    id: 'happy_hour',
    label: 'Happy Hour',
    shortLabel: 'HAPPY HOUR',
    toast: 'HAPPY HOUR! 25% OFF ALL DRINKS & CHACHA',
    drinkDiscount: HAPPY_HOUR_DISCOUNT,
    bgHex: '#142033',
    fogHex: '#1f1814',
    skyTintHex: '#92b2e0',
    windowTintHex: '#8bc0ff',
    windowEmissiveIntensity: 1.65,
    hemiSkyHex: '#ffd59a',
    hemiGroundHex: '#15233a',
    hemiIntensity: 0.84,
    twilightColorHex: '#6da8ff',
    twilightIntensity: 1.62,
    warmKeyIntensity: 0.88,
    pendantFactor: 1.00,
    moonOpacity: 0.72,
    waterTintHex: '#153869',
  },
  {
    id: 'peak_night',
    label: 'Peak Night',
    shortLabel: 'PEAK NIGHT',
    toast: 'PEAK NIGHT • პინტა ბათუმი IN FULL SWING',
    drinkDiscount: 0,
    bgHex: '#0a1226',
    fogHex: '#161318',
    skyTintHex: '#6b85be',
    windowTintHex: '#6094e8',
    windowEmissiveIntensity: 1.35,
    hemiSkyHex: '#ffc988',
    hemiGroundHex: '#101a2e',
    hemiIntensity: 0.82,
    twilightColorHex: '#5084e8',
    twilightIntensity: 1.48,
    warmKeyIntensity: 0.88,
    pendantFactor: 1.12,
    moonOpacity: 1.0,
    waterTintHex: '#0c264f',
  },
  {
    id: 'afterparty',
    label: 'Afterparty',
    shortLabel: 'AFTERPARTY',
    toast: 'LATE AFTERPARTY • LAST CALL VIBES',
    drinkDiscount: 0,
    bgHex: '#14132b',
    fogHex: '#1a1520',
    skyTintHex: '#7c82c6',
    windowTintHex: '#7da2f0',
    windowEmissiveIntensity: 1.45,
    hemiSkyHex: '#d9c6ff',
    hemiGroundHex: '#161e36',
    hemiIntensity: 0.83,
    twilightColorHex: '#7e8cff',
    twilightIntensity: 1.50,
    warmKeyIntensity: 0.86,
    pendantFactor: 1.08,
    moonOpacity: 0.85,
    waterTintHex: '#182b5c',
  },
  {
    id: 'sunrise',
    label: 'Batumi Sunrise',
    shortLabel: 'SUNRISE',
    toast: 'BATUMI SUNRISE • FIRST LIGHT ON THE BOULEVARD',
    drinkDiscount: 0,
    bgHex: '#4f3a48',
    fogHex: '#2f2420',
    skyTintHex: '#f5c2a0',
    windowTintHex: '#ffdca8',
    windowEmissiveIntensity: 1.85,
    hemiSkyHex: '#ffe5be',
    hemiGroundHex: '#2e2732',
    hemiIntensity: 0.96,
    twilightColorHex: '#ffca88',
    twilightIntensity: 1.66,
    warmKeyIntensity: 0.98,
    pendantFactor: 0.82,
    moonOpacity: 0.12,
    waterTintHex: '#3f5a7a',
  },
];

export const TOTAL_CYCLE_DURATION_SEC = CYCLE_PHASES.length * DEFAULT_PHASE_DURATION_SEC;

const MATCH_FIXTURES = [
  {
    home: 'DINAMO BATUMI',
    homeShort: 'DIN',
    away: 'DINAMO TBILISI',
    awayShort: 'DTB',
    beats: [
      { at: 0, kind: 'kickoff', home: 0, away: 0, banner: 'KICKOFF • DINAMO LIVE', bannerKind: 'info', dur: 5.0 },
      { at: 18, kind: 'goal', home: 1, away: 0, banner: 'GOAL! DINAMO BATUMI 1–0!', bannerKind: 'goal', dur: 5.5 },
      { at: 38, kind: 'save', home: 1, away: 0, banner: 'BIG SAVE! STILL 1–0', bannerKind: 'save', dur: 4.5 },
      { at: 52, kind: 'opponent_goal', home: 1, away: 1, banner: 'GOAL TBILISI • 1–1', bannerKind: 'against', dur: 5.0 },
      { at: 66, kind: 'goal', home: 2, away: 1, banner: 'GOAL! DINAMO WINNER 2–1!', bannerKind: 'goal', dur: 6.0 },
      { at: 75, kind: 'fulltime', home: 2, away: 1, banner: 'FULL TIME • 2–1', bannerKind: 'info', dur: 5.0 },
    ],
  },
  {
    home: 'DINAMO BATUMI',
    homeShort: 'DIN',
    away: 'TORPEDO KUTAISI',
    awayShort: 'TOR',
    beats: [
      { at: 0, kind: 'kickoff', home: 0, away: 0, banner: 'KICKOFF • DINAMO LIVE', bannerKind: 'info', dur: 5.0 },
      { at: 20, kind: 'opponent_goal', home: 0, away: 1, banner: 'GOAL TORPEDO • 0–1', bannerKind: 'against', dur: 5.0 },
      { at: 36, kind: 'save', home: 0, away: 1, banner: 'POST! SO CLOSE!', bannerKind: 'save', dur: 4.5 },
      { at: 50, kind: 'goal', home: 1, away: 1, banner: 'GOAL! DINAMO 1–1!', bannerKind: 'goal', dur: 5.5 },
      { at: 65, kind: 'goal', home: 2, away: 1, banner: 'GOAL! BATUMI LEADS 2–1!', bannerKind: 'goal', dur: 6.0 },
      { at: 75, kind: 'fulltime', home: 2, away: 1, banner: 'FULL TIME • 2–1', bannerKind: 'info', dur: 5.0 },
    ],
  },
  {
    home: 'DINAMO BATUMI',
    homeShort: 'DIN',
    away: 'SABURTALO',
    awayShort: 'SAB',
    beats: [
      { at: 0, kind: 'kickoff', home: 0, away: 0, banner: 'KICKOFF • DINAMO LIVE', bannerKind: 'info', dur: 5.0 },
      { at: 16, kind: 'goal', home: 1, away: 0, banner: 'GOAL! DINAMO 1–0!', bannerKind: 'goal', dur: 5.5 },
      { at: 34, kind: 'goal', home: 2, away: 0, banner: 'GOAL! DINAMO 2–0!', bannerKind: 'goal', dur: 5.5 },
      { at: 52, kind: 'save', home: 2, away: 0, banner: 'KEEPER SAVE! 2–0', bannerKind: 'save', dur: 4.5 },
      { at: 66, kind: 'goal', home: 3, away: 0, banner: 'GOAL! HAT-TRICK 3–0!', bannerKind: 'goal', dur: 6.0 },
      { at: 75, kind: 'fulltime', home: 3, away: 0, banner: 'FULL TIME • 3–0', bannerKind: 'info', dur: 5.0 },
    ],
  },
];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function wrap(v, mod) {
  if (!Number.isFinite(v) || mod <= 0) return 0;
  return ((v % mod) + mod) % mod;
}

function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function hexToRgb(hex) {
  const clean = String(hex || '#000000').replace(/^#/, '');
  const num = parseInt(clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean, 16);
  if (!Number.isFinite(num)) return { r: 0, g: 0, b: 0 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex({ r, g, b }) {
  const toHex = (n) => Math.round(clamp(Number.isFinite(n) ? n : 0, 0, 255)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function lerpColor(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const rgb = {
    r: Math.round(clamp(lerp(a.r, b.r, t), 0, 255)),
    g: Math.round(clamp(lerp(a.g, b.g, t), 0, 255)),
    b: Math.round(clamp(lerp(a.b, b.b, t), 0, 255)),
  };
  return { rgb, hex: rgbToHex(rgb) };
}

export function getNightPhase(elapsedSec, phaseDurationSec = DEFAULT_PHASE_DURATION_SEC) {
  const safePhaseDur = Number.isFinite(phaseDurationSec) && phaseDurationSec > 0
    ? phaseDurationSec
    : DEFAULT_PHASE_DURATION_SEC;
  const count = CYCLE_PHASES.length;
  const totalDur = safePhaseDur * count;
  const wrapped = wrap(elapsedSec, totalDur);
  const cycleProgress = wrapped / totalDur;
  const scaled = cycleProgress * count;
  const index = Math.min(count - 1, Math.floor(scaled));
  const nextIndex = (index + 1) % count;
  const localProgress = clamp(scaled - index, 0, 1);
  const current = CYCLE_PHASES[index];
  const next = CYCLE_PHASES[nextIndex];

  return {
    id: current.id,
    label: current.label,
    shortLabel: current.shortLabel,
    toast: current.toast,
    index,
    nextId: next.id,
    nextLabel: next.label,
    localProgress,
    cycleProgress,
    drinkDiscount: current.drinkDiscount || 0,
  };
}

export function sampleMatchState(elapsedSec) {
  const safeElapsed = Number.isFinite(elapsedSec) && elapsedSec >= 0 ? elapsedSec : 0;
  const cycleIndex = Math.floor(safeElapsed / MATCH_CYCLE_SEC);
  const inCycle = safeElapsed - cycleIndex * MATCH_CYCLE_SEC;
  const fixtureIndex = cycleIndex % MATCH_FIXTURES.length;
  const fixture = MATCH_FIXTURES[fixtureIndex];

  const fixtureKey = `${cycleIndex}:${fixtureIndex}`;
  const watchWindow =
    inCycle >= MATCH_START_OFFSET_SEC - MATCH_PRE_KICKOFF_SEC &&
    inCycle < MATCH_START_OFFSET_SEC + MATCH_DURATION_SEC;

  if (inCycle < MATCH_START_OFFSET_SEC || inCycle >= MATCH_START_OFFSET_SEC + MATCH_DURATION_SEC) {
    const lastBeat = fixture.beats[fixture.beats.length - 1];
    const hasPlayed = cycleIndex > 0 || inCycle >= MATCH_START_OFFSET_SEC + MATCH_DURATION_SEC;
    return {
      live: false,
      fixtureIndex,
      fixtureKey,
      watchWindow,
      home: fixture.home,
      homeShort: fixture.homeShort,
      away: fixture.away,
      awayShort: fixture.awayShort,
      homeScore: hasPlayed ? lastBeat.home : 2,
      awayScore: hasPlayed ? lastBeat.away : 1,
      minute: hasPlayed ? 90 : 0,
      minuteLabel: hasPlayed ? 'FT' : 'NEXT',
      status: hasPlayed ? 'fulltime' : 'upcoming',
      banner: '',
      bannerKind: '',
      bannerTimer: 0,
      lastBeatKey: '',
      lastBeatKind: '',
      goalFlash: false,
      promoActive: false,
      promoDiscount: 0,
    };
  }

  const matchElapsed = inCycle - MATCH_START_OFFSET_SEC;
  let activeBeat = fixture.beats[0];
  let beatIdx = 0;
  for (let i = 0; i < fixture.beats.length; i++) {
    if (matchElapsed >= fixture.beats[i].at) {
      activeBeat = fixture.beats[i];
      beatIdx = i;
    }
  }

  const age = matchElapsed - activeBeat.at;
  const bannerVisible = age >= 0 && age < activeBeat.dur;
  const minute = activeBeat.kind === 'fulltime'
    ? 90
    : clamp(Math.floor((matchElapsed / 75) * 90), 1, 90);
  const isGoal = activeBeat.kind === 'goal' || activeBeat.kind === 'opponent_goal';

  return {
    live: true,
    fixtureIndex,
    fixtureKey,
    watchWindow: true,
    home: fixture.home,
    homeShort: fixture.homeShort,
    away: fixture.away,
    awayShort: fixture.awayShort,
    homeScore: activeBeat.home,
    awayScore: activeBeat.away,
    minute,
    minuteLabel: activeBeat.kind === 'fulltime' ? 'FT' : `${minute}'`,
    status: activeBeat.kind === 'fulltime' ? 'fulltime' : 'live',
    banner: bannerVisible ? activeBeat.banner : '',
    bannerKind: bannerVisible ? activeBeat.bannerKind : '',
    bannerTimer: bannerVisible ? activeBeat.dur - age : 0,
    lastBeatKey: `${cycleIndex}:${beatIdx}:${activeBeat.kind}`,
    lastBeatKind: activeBeat.kind,
    goalFlash: isGoal && age >= 0 && age < 4.5,
    promoActive: activeBeat.kind !== 'fulltime',
    promoDiscount: activeBeat.kind !== 'fulltime' ? MATCH_PROMO_DISCOUNT : 0,
  };
}

export function sampleAtmosphereState(elapsedSec, { phaseDurationSec = DEFAULT_PHASE_DURATION_SEC } = {}) {
  const safeElapsed = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const phase = getNightPhase(safeElapsed, phaseDurationSec);
  const from = CYCLE_PHASES[phase.index];
  const to = CYCLE_PHASES[(phase.index + 1) % CYCLE_PHASES.length];
  const blend = smoothstep(phase.localProgress);

  const bg = lerpColor(from.bgHex, to.bgHex, blend);
  const fog = lerpColor(from.fogHex, to.fogHex, blend);
  const skyTint = lerpColor(from.skyTintHex, to.skyTintHex, blend);
  const windowTint = lerpColor(from.windowTintHex, to.windowTintHex, blend);
  const hemiSky = lerpColor(from.hemiSkyHex, to.hemiSkyHex, blend);
  const hemiGround = lerpColor(from.hemiGroundHex, to.hemiGroundHex, blend);
  const twilightColor = lerpColor(from.twilightColorHex, to.twilightColorHex, blend);
  const waterTint = lerpColor(from.waterTintHex, to.waterTintHex, blend);

  const match = sampleMatchState(safeElapsed);
  const happyHourActive = phase.id === 'happy_hour';
  const matchPromoActive = Boolean(match.promoActive);
  const drinkDiscount = Math.max(
    happyHourActive ? HAPPY_HOUR_DISCOUNT : 0,
    matchPromoActive ? MATCH_PROMO_DISCOUNT : 0
  );
  const promoLabel = happyHourActive
    ? `-${Math.round(HAPPY_HOUR_DISCOUNT * 100)}% HAPPY HOUR`
    : matchPromoActive
      ? `-${Math.round(MATCH_PROMO_DISCOUNT * 100)}% MATCH`
      : '';

  return {
    elapsedSec: safeElapsed,
    phase,
    phaseId: phase.id,
    phaseLabel: phase.label,
    phaseShortLabel: phase.shortLabel,
    phaseIndex: phase.index,
    localProgress: phase.localProgress,
    cycleProgress: phase.cycleProgress,
    bgHex: bg.hex,
    bgRgb: bg.rgb,
    fogHex: fog.hex,
    fogRgb: fog.rgb,
    skyTintHex: skyTint.hex,
    skyTintRgb: skyTint.rgb,
    windowTintHex: windowTint.hex,
    windowTintRgb: windowTint.rgb,
    windowEmissiveIntensity: lerp(from.windowEmissiveIntensity, to.windowEmissiveIntensity, blend),
    hemiSkyHex: hemiSky.hex,
    hemiSkyRgb: hemiSky.rgb,
    hemiGroundHex: hemiGround.hex,
    hemiGroundRgb: hemiGround.rgb,
    hemiIntensity: lerp(from.hemiIntensity, to.hemiIntensity, blend),
    twilightColorHex: twilightColor.hex,
    twilightColorRgb: twilightColor.rgb,
    twilightIntensity: lerp(from.twilightIntensity, to.twilightIntensity, blend),
    warmKeyIntensity: lerp(from.warmKeyIntensity, to.warmKeyIntensity, blend),
    pendantFactor: lerp(from.pendantFactor, to.pendantFactor, blend),
    moonOpacity: lerp(from.moonOpacity, to.moonOpacity, blend),
    waterTintHex: waterTint.hex,
    waterTintRgb: waterTint.rgb,
    happyHourActive,
    matchPromoActive,
    drinkDiscount,
    promoLabel,
    match,
  };
}

export function getEffectiveDrinkPrice(basePrice, state = null) {
  const base = Number(basePrice);
  if (!Number.isFinite(base) || base <= 0) return 0;
  let discount = 0;
  if (state && typeof state === 'object') {
    if (Number.isFinite(state.drinkDiscount)) {
      discount = state.drinkDiscount;
    } else if (state.happyHourActive) {
      discount = HAPPY_HOUR_DISCOUNT;
    } else if (state.matchPromoActive || state.match?.promoActive) {
      discount = MATCH_PROMO_DISCOUNT;
    }
  }
  const safeDiscount = clamp(discount, 0, 0.95);
  return Math.max(1, Math.round(base * (1 - safeDiscount)));
}

export function shouldEmitEventPopup({ phase, minigameOpen = false } = {}) {
  return phase === 'playing' && !minigameOpen;
}

export function createAtmosphereScheduler({
  phaseDurationSec = DEFAULT_PHASE_DURATION_SEC,
  initialElapsedSec = 0,
  forceRain = null,
} = {}) {
  let elapsedSec = Number.isFinite(initialElapsedSec) && initialElapsedSec >= 0 ? initialElapsedSec : 0;
  const weather = createWeatherScheduler({
    cycleDurationSec: CYCLE_PHASES.length * (Number.isFinite(phaseDurationSec) && phaseDurationSec > 0
      ? phaseDurationSec
      : DEFAULT_PHASE_DURATION_SEC),
    forceRain,
  });
  let current = applyRainToAtmosphere(sampleAtmosphereState(elapsedSec, { phaseDurationSec }), weather.getIntensity());
  let lastPhaseId = current.phaseId;
  let lastMatchBeatKey = current.match.lastBeatKey;

  return {
    getState() {
      return current;
    },
    setForceRain(value) {
      weather.setForceRain(value);
      current = applyRainToAtmosphere(
        sampleAtmosphereState(elapsedSec, { phaseDurationSec }),
        weather.getIntensity()
      );
      return current;
    },
    seek(nextSec = 0) {
      elapsedSec = Number.isFinite(nextSec) && nextSec >= 0 ? nextSec : 0;
      current = applyRainToAtmosphere(
        sampleAtmosphereState(elapsedSec, { phaseDurationSec }),
        weather.getIntensity()
      );
      lastPhaseId = current.phaseId;
      lastMatchBeatKey = current.match.lastBeatKey;
      return current;
    },
    reset(startSec = 0) {
      elapsedSec = Number.isFinite(startSec) && startSec >= 0 ? startSec : 0;
      weather.reset();
      current = applyRainToAtmosphere(sampleAtmosphereState(elapsedSec, { phaseDurationSec }), weather.getIntensity());
      lastPhaseId = current.phaseId;
      lastMatchBeatKey = current.match.lastBeatKey;
      return current;
    },
    tick(dt, { active = true, allowPopups = false } = {}) {
      const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
      if (active) {
        elapsedSec += safeDt;
      }
      const rain = weather.tick(safeDt, elapsedSec, { allowPopups });
      current = applyRainToAtmosphere(sampleAtmosphereState(elapsedSec, { phaseDurationSec }), rain.intensity);

      const events = [];
      if (current.phaseId !== lastPhaseId) {
        lastPhaseId = current.phaseId;
        if (allowPopups) {
          events.push({
            kind: current.phaseId === 'happy_hour' ? 'happy_hour_start' : 'phase_change',
            label: current.phase.toast,
            state: current,
          });
        }
      }

      const beatKey = current.match.lastBeatKey;
      if (beatKey && beatKey !== lastMatchBeatKey) {
        lastMatchBeatKey = beatKey;
        if (allowPopups) {
          events.push({
            kind: `match_${current.match.lastBeatKind}`,
            label: current.match.banner || `${current.match.home} ${current.match.homeScore}–${current.match.awayScore} ${current.match.away}`,
            match: current.match,
            state: current,
          });
        }
      } else if (!beatKey) {
        lastMatchBeatKey = '';
      }

      for (const rainEvent of rain.events) {
        events.push({ ...rainEvent, state: current });
      }

      return { state: current, events };
    },
  };
}
