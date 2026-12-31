import { emptyNightEvents, sanitizeNightEvents } from './regulars.js';

export const STORAGE_KEY = 'pinta_bar_progression_v1';
export const PROGRESSION_VERSION = 1;
export const DEFAULT_PLAYER_NAME = 'Valeko';
export const DEFAULT_START_CASH = 120;
export const MAX_NAME_LEN = 20;
export const MAX_CASH = 999_999;
export const MAX_RESPECT = 999_999;
export const MAX_DARTS_SCORE = 180;
export const MAX_BEER_PONG_SCORE = 4;
export const MAX_ARM_WRESTLING_SCORE = 999;
export const MAX_LEADERBOARD_ENTRIES = 20;

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g;
const HTML_TAGS_RE = /<[^>]*>/g;
const ANGLE_BRACKETS_RE = /[<>]/g;

export const COSMETIC_DEFS = [
  {
    id: 'sunglasses',
    name: 'Batumi Sunglasses',
    shortLabel: 'Shades',
    description: 'Dark-tinted Black Sea shades with warm brass rims.',
    respectRequired: 30,
    cost: 35,
  },
  {
    id: 'papakha',
    name: 'Georgian Papakha',
    shortLabel: 'Papakha',
    description: 'Tall traditional curly fleece hat of the Caucasus.',
    respectRequired: 80,
    cost: 75,
  },
  {
    id: 'goldenMug',
    name: 'Golden Pint Mug',
    shortLabel: 'Gold Mug',
    description: '24k brass-gold finish on every held pint & flight.',
    respectRequired: 140,
    cost: 120,
  },
];

export const COSMETIC_IDS = COSMETIC_DEFS.map((c) => c.id);
const COSMETIC_MAP = new Map(COSMETIC_DEFS.map((c) => [c.id, c]));

export function clampInt(raw, min, max, fallback = min) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  const rounded = Math.round(raw);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}

export function sanitizePlayerName(raw, fallback = DEFAULT_PLAYER_NAME) {
  const safeFallback =
    typeof fallback === 'string' && fallback.trim() ? fallback.trim() : DEFAULT_PLAYER_NAME;
  if (typeof raw !== 'string') return safeFallback;
  const stripped = raw
    .replace(HTML_TAGS_RE, '')
    .replace(ANGLE_BRACKETS_RE, '')
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return safeFallback;
  const cps = Array.from(stripped);
  const sliced = cps.length > MAX_NAME_LEN ? cps.slice(0, MAX_NAME_LEN).join('').trim() : stripped;
  return sliced || safeFallback;
}

export function createDefaultProgression(overrides = {}) {
  const base = {
    version: PROGRESSION_VERSION,
    name: DEFAULT_PLAYER_NAME,
    cash: DEFAULT_START_CASH,
    respect: 0,
    highScores: {
      darts: 0,
      beerPong: 0,
      armWrestling: 0,
    },
    unlockedCosmetics: [],
    equippedCosmetics: [],
    lastNight: emptyNightEvents(),
    currentNight: emptyNightEvents(),
    updatedAt: 0,
  };
  return sanitizeProgression({ ...base, ...overrides });
}

function sanitizeIdList(raw, allowedSet) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    if (!allowedSet.has(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function sanitizeHighScores(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    darts: clampInt(src.darts, 0, MAX_DARTS_SCORE, 0),
    beerPong: clampInt(src.beerPong, 0, MAX_BEER_PONG_SCORE, 0),
    armWrestling: clampInt(src.armWrestling, 0, MAX_ARM_WRESTLING_SCORE, 0),
  };
}

export function sanitizeProgression(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const respect = clampInt(src.respect, 0, MAX_RESPECT, 0);
  const cash = clampInt(src.cash, 0, MAX_CASH, DEFAULT_START_CASH);
  const highScores = sanitizeHighScores(src.highScores);
  const unlocked = sanitizeIdList(src.unlockedCosmetics, COSMETIC_MAP);
  const unlockedSet = new Set(unlocked);

  for (const def of COSMETIC_DEFS) {
    if (respect >= def.respectRequired && !unlockedSet.has(def.id)) {
      unlocked.push(def.id);
      unlockedSet.add(def.id);
    }
  }

  const equipped = sanitizeIdList(src.equippedCosmetics, unlockedSet);
  const updatedAt = clampInt(src.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0);

  return {
    version: PROGRESSION_VERSION,
    name: sanitizePlayerName(src.name, DEFAULT_PLAYER_NAME),
    cash,
    respect,
    highScores,
    unlockedCosmetics: unlocked,
    equippedCosmetics: equipped,
    lastNight: sanitizeNightEvents(src.lastNight),
    currentNight: sanitizeNightEvents(src.currentNight),
    updatedAt,
  };
}

function resolveStorage(customStorage) {
  if (customStorage !== undefined) return customStorage;
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function loadProgression(customStorage) {
  const storage = resolveStorage(customStorage);
  if (!storage || typeof storage.getItem !== 'function') {
    return createDefaultProgression();
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw || typeof raw !== 'string') return createDefaultProgression();
    const parsed = JSON.parse(raw);
    return sanitizeProgression(parsed);
  } catch {
    return createDefaultProgression();
  }
}

export function saveProgression(state, customStorage) {
  const storage = resolveStorage(customStorage);
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    const clean = sanitizeProgression({
      ...state,
      updatedAt: Date.now(),
    });
    storage.setItem(STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function syncCosmeticUnlocks(state) {
  const clean = sanitizeProgression(state);
  const prev = new Set(
    Array.isArray(state?.unlockedCosmetics) ? state.unlockedCosmetics : []
  );
  const newlyUnlocked = [];
  for (const def of COSMETIC_DEFS) {
    if (clean.unlockedCosmetics.includes(def.id) && !prev.has(def.id)) {
      newlyUnlocked.push(def.id);
    }
  }
  return { state: clean, newlyUnlocked };
}

export function purchaseCosmetic(state, id) {
  const clean = sanitizeProgression(state);
  const def = COSMETIC_MAP.get(id);
  if (!def) {
    return { ok: false, reason: 'unknown', state: clean };
  }
  if (clean.unlockedCosmetics.includes(id)) {
    return { ok: false, reason: 'already_unlocked', state: clean };
  }
  if (clean.cash < def.cost) {
    return { ok: false, reason: 'insufficient_funds', state: clean };
  }
  const next = sanitizeProgression({
    ...clean,
    cash: clean.cash - def.cost,
    unlockedCosmetics: [...clean.unlockedCosmetics, id],
    equippedCosmetics: [...clean.equippedCosmetics, id],
    updatedAt: Date.now(),
  });
  return { ok: true, reason: 'purchased', state: next };
}

export function toggleCosmetic(state, id) {
  const clean = sanitizeProgression(state);
  if (!COSMETIC_MAP.has(id)) {
    return { ok: false, equipped: false, reason: 'unknown', state: clean };
  }
  if (!clean.unlockedCosmetics.includes(id)) {
    return { ok: false, equipped: false, reason: 'locked', state: clean };
  }
  const isEquipped = clean.equippedCosmetics.includes(id);
  const equippedCosmetics = isEquipped
    ? clean.equippedCosmetics.filter((item) => item !== id)
    : [...clean.equippedCosmetics, id];
  const next = sanitizeProgression({
    ...clean,
    equippedCosmetics,
    updatedAt: Date.now(),
  });
  return {
    ok: true,
    equipped: !isEquipped,
    reason: isEquipped ? 'unequipped' : 'equipped',
    state: next,
  };
}

export function recordMiniGameScore(state, game, rawScore) {
  const clean = sanitizeProgression(state);
  const limits = {
    darts: MAX_DARTS_SCORE,
    beerPong: MAX_BEER_PONG_SCORE,
    armWrestling: MAX_ARM_WRESTLING_SCORE,
  };
  if (!(game in limits)) {
    return { updated: false, value: 0, state: clean };
  }
  const candidate = clampInt(rawScore, 0, limits[game], 0);
  const prev = clean.highScores[game];
  if (candidate <= prev) {
    return { updated: false, value: prev, state: clean };
  }
  const next = sanitizeProgression({
    ...clean,
    highScores: { ...clean.highScores, [game]: candidate },
    updatedAt: Date.now(),
  });
  return { updated: true, value: candidate, state: next };
}

export function sanitizeLeaderboardEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const hasAnyStat =
    typeof raw.respect === 'number' ||
    typeof raw.cash === 'number' ||
    (raw.highScores && typeof raw.highScores === 'object');
  if (!hasAnyStat) return null;

  const highScores = sanitizeHighScores(raw.highScores);
  return {
    name: sanitizePlayerName(raw.name, DEFAULT_PLAYER_NAME),
    respect: clampInt(raw.respect, 0, MAX_RESPECT, 0),
    cash: clampInt(raw.cash, 0, MAX_CASH, 0),
    highScores,
    updatedAt: clampInt(raw.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0),
  };
}

export function buildLocalLeaderboardEntry(state) {
  const clean = sanitizeProgression(state);
  return {
    name: clean.name,
    respect: clean.respect,
    cash: clean.cash,
    highScores: { ...clean.highScores },
    updatedAt: clean.updatedAt || Date.now(),
    isLocal: true,
  };
}

function compareEntries(a, b) {
  if (b.respect !== a.respect) return b.respect - a.respect;
  if (b.highScores.darts !== a.highScores.darts) return b.highScores.darts - a.highScores.darts;
  if (b.highScores.beerPong !== a.highScores.beerPong) return b.highScores.beerPong - a.highScores.beerPong;
  if (b.highScores.armWrestling !== a.highScores.armWrestling) {
    return b.highScores.armWrestling - a.highScores.armWrestling;
  }
  if (b.cash !== a.cash) return b.cash - a.cash;
  return a.name.localeCompare(b.name);
}

export function mergeLeaderboardEntries(localEntry, remoteEntries = [], maxEntries = 10) {
  const limit = clampInt(maxEntries, 1, MAX_LEADERBOARD_ENTRIES, 10);
  const byKey = new Map();

  const insert = (raw, isLocal) => {
    const clean = sanitizeLeaderboardEntry(raw);
    if (!clean) return;
    const key = clean.name.toLowerCase();
    const candidate = isLocal ? { ...clean, isLocal: true } : { ...clean, isLocal: false };
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, candidate);
      return;
    }
    const mergedIsLocal = existing.isLocal || candidate.isLocal;
    const winner = compareEntries(existing, candidate) <= 0 ? existing : candidate;
    byKey.set(key, {
      ...winner,
      name: isLocal ? candidate.name : winner.name,
      isLocal: mergedIsLocal,
    });
  };

  if (Array.isArray(remoteEntries)) {
    for (const entry of remoteEntries) insert(entry, false);
  }
  if (localEntry) {
    insert(localEntry, true);
  }

  return Array.from(byKey.values()).sort(compareEntries).slice(0, limit);
}

export function getCosmeticDef(id) {
  return COSMETIC_MAP.get(id) || null;
}
