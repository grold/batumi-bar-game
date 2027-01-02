/**
 * Pure, dependency-free multiplayer social & PvP duel helpers for Pinta Bar Batumi.
 * Shared by both the browser client and `game/multiplayer-server.mjs` (Node built-ins only).
 */

import { COSMETIC_IDS } from './progression.js';

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g;

// Covers both interior bar room and expanded Batumi Boulevard STREET_BOUNDS ([-18.7, 18.7], z <= 16.05).
// Checked strictly against STREET_BOUNDS and DEFAULT_LAYOUT.room in game/scripts/verify.mjs.
export const MP_WORLD_BOUNDS = Object.freeze({
  minX: -19,
  maxX: 19,
  minY: -0.5,
  maxY: 2.5,
  minZ: -6,
  maxZ: 17,
});

// Mirrors BEER_MENU and WINE_MENU ids in game/src/config.js (kept import-free for Dockerfile server runtime).
// Verified exact match in game/scripts/verify.mjs.
export const HELD_DRINK_IDS = Object.freeze([
  'stout',
  'amber',
  'wheat',
  'lager',
  'flight',
  'water',
  'saperavi',
  'rkatsiteli',
  'house_wine',
]);

export const ALLOWED_COSMETIC_IDS = new Set(COSMETIC_IDS);
export const ALLOWED_HELD_DRINK_IDS = new Set(HELD_DRINK_IDS);

export function sanitizeCosmetics(raw) {
  if (!Array.isArray(raw)) return [];
  const picked = new Set();
  for (let i = 0; i < raw.length && i < 16; i++) {
    const item = raw[i];
    if (typeof item === 'string' && ALLOWED_COSMETIC_IDS.has(item)) {
      picked.add(item);
    }
  }
  return COSMETIC_IDS.filter((id) => picked.has(id));
}

export function sanitizeHeldDrink(raw) {
  if (typeof raw !== 'string') return null;
  return ALLOWED_HELD_DRINK_IDS.has(raw) ? raw : null;
}

export function sanitizeSocialText(raw, maxLen = 80) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const cps = Array.from(cleaned);
  return cps.length > maxLen ? cps.slice(0, maxLen).join('').trim() : cleaned;
}

// ===========================================================================
// Quick Emotes
// ===========================================================================

export const QUICK_EMOTES = Object.freeze([
  Object.freeze({
    id: 'gaumarjos',
    label: 'Gaumarjos!',
    icon: '🥂',
    bubble: 'Gaumarjos!!',
    anim: 'Wave',
  }),
  Object.freeze({
    id: 'dance',
    label: 'Dance',
    icon: '💃',
    bubble: 'OPA! Dance time!',
    anim: 'Dance',
  }),
  Object.freeze({
    id: 'toast',
    label: 'Toast',
    icon: '🍺',
    bubble: 'To Batumi!',
    anim: 'Drink',
  }),
  Object.freeze({
    id: 'cheers',
    label: 'Cheers!',
    icon: '🍻',
    bubble: 'Cheers, friends!',
    anim: 'Wave',
  }),
]);

const EMOTE_BY_ID = new Map(QUICK_EMOTES.map((e) => [e.id, e]));

export const ALLOWED_EMOTE_IDS = new Set(QUICK_EMOTES.map((e) => e.id));

export function sanitizeEmote(raw) {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return ALLOWED_EMOTE_IDS.has(key) ? key : null;
}

export function getQuickEmote(raw) {
  const id = sanitizeEmote(raw);
  return id ? EMOTE_BY_ID.get(id) : null;
}

// ===========================================================================
// Round Party Sync
// ===========================================================================

export const PARTY_KINDS = new Set(['round', 'chacha', 'house']);
export const PARTY_COOLDOWN_MS = 8000;
export const PARTY_ROOM_COOLDOWN_MS = 3000;

export function sanitizePartyEvent(payload) {
  if (payload == null) return { partyKind: 'round', text: '' };
  if (typeof payload === 'string') {
    const key = payload.trim().toLowerCase();
    if (!key) return { partyKind: 'round', text: '' };
    return PARTY_KINDS.has(key) ? { partyKind: key, text: '' } : null;
  }
  if (typeof payload !== 'object' || Array.isArray(payload)) return null;

  const rawKind = payload.partyKind;
  let partyKind = 'round';
  if (rawKind !== undefined && rawKind !== null && rawKind !== '') {
    if (typeof rawKind !== 'string') return null;
    const key = rawKind.trim().toLowerCase();
    if (!PARTY_KINDS.has(key)) return null;
    partyKind = key;
  }
  const text = sanitizeSocialText(payload.text, 80);
  return { partyKind, text };
}

// ===========================================================================
// PvP Mini-Game Duels
// ===========================================================================

export const MIN_DUEL_BET = 5;
export const MAX_DUEL_BET = 100;
export const DUEL_TTL_MS = 120_000;
export const DUEL_BET_PRESETS = Object.freeze([5, 15, 25, 50, 100]);

export const DUEL_GAMES = Object.freeze({
  darts: Object.freeze({
    id: 'darts',
    label: 'Darts',
    minScore: 0,
    maxScore: 180,
    unit: 'pts',
    desc: 'Highest 3-dart total wins',
  }),
  beer_pong: Object.freeze({
    id: 'beer_pong',
    label: 'Beer Pong',
    minScore: 0,
    maxScore: 6,
    unit: 'cups',
    desc: 'Most cups sunk in 4 tosses wins',
  }),
  arm_wrestling: Object.freeze({
    id: 'arm_wrestling',
    label: 'Arm-Wrestling',
    minScore: 0,
    maxScore: 500,
    unit: 'pts',
    desc: 'Pin first; fastest taps win ties',
  }),
});

export const DUEL_GAME_LIST = Object.freeze(Object.values(DUEL_GAMES));

export function sanitizeDuelGame(raw) {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(DUEL_GAMES, key) ? key : null;
}

export function getDuelGame(raw) {
  const id = sanitizeDuelGame(raw);
  return id ? DUEL_GAMES[id] : null;
}

export function validateDuelBet(rawBet, availableCash = Infinity) {
  if (typeof rawBet !== 'number' || !Number.isFinite(rawBet) || !Number.isInteger(rawBet)) {
    return { ok: false, error: `Bet must be a whole number (${MIN_DUEL_BET}-${MAX_DUEL_BET}₾).` };
  }
  if (rawBet < MIN_DUEL_BET || rawBet > MAX_DUEL_BET) {
    return { ok: false, error: `Bet must be between ${MIN_DUEL_BET}₾ and ${MAX_DUEL_BET}₾.` };
  }
  if (typeof availableCash === 'number' && Number.isFinite(availableCash) && rawBet > availableCash) {
    return { ok: false, error: `Need ${rawBet}₾ cash to take this duel.` };
  }
  return { ok: true, bet: rawBet };
}

export function sanitizeDuelScore(game, rawScore) {
  const spec = getDuelGame(game);
  if (!spec) return null;
  if (typeof rawScore !== 'number' || !Number.isFinite(rawScore) || !Number.isInteger(rawScore)) {
    return null;
  }
  if (rawScore < spec.minScore || rawScore > spec.maxScore) return null;
  return rawScore;
}

export function computeArmWrestleDuelScore({ won = false, mashCount = 0, tension = -100 } = {}) {
  if (won) {
    const taps = Number.isFinite(mashCount) ? Math.max(0, Math.min(400, Math.round(mashCount))) : 0;
    return 100 + taps;
  }
  const t = Number.isFinite(tension) ? Math.max(-100, Math.min(100, tension)) : -100;
  return Math.max(0, Math.min(99, Math.round((t + 100) * 0.49)));
}

export function createDuelRecord({
  id,
  challengerId,
  challengerName,
  targetId,
  targetName,
  game,
  bet,
  now = Date.now(),
  ttlMs = DUEL_TTL_MS,
}) {
  const validGame = sanitizeDuelGame(game);
  if (!validGame) throw new Error(`Invalid duel game: ${game}`);
  const betCheck = validateDuelBet(bet);
  if (!betCheck.ok) throw new Error(betCheck.error);
  if (!Number.isInteger(challengerId) || !Number.isInteger(targetId) || challengerId === targetId) {
    throw new Error('Duel requires two distinct players.');
  }

  return {
    id,
    challengerId,
    challengerName: sanitizeSocialText(challengerName, 18) || `Patron #${challengerId}`,
    targetId,
    targetName: sanitizeSocialText(targetName, 18) || `Patron #${targetId}`,
    game: validGame,
    bet: betCheck.bet,
    status: 'pending', // pending | accepted | completed | declined | cancelled | expired
    scores: {},
    winnerId: null,
    isDraw: false,
    createdAt: now,
    expiresAt: now + ttlMs,
    finishedAt: null,
  };
}

export function isDuelActive(duel) {
  return Boolean(duel && (duel.status === 'pending' || duel.status === 'accepted'));
}

export function transitionDuelState(duel, action, actorId, payload = {}, now = Date.now(), ttlMs = DUEL_TTL_MS) {
  if (!duel || typeof duel !== 'object') {
    return { ok: false, duel, error: 'Duel not found.' };
  }
  if (!isDuelActive(duel)) {
    return { ok: false, duel, error: 'Duel is no longer active.' };
  }

  const isChallenger = actorId === duel.challengerId;
  const isTarget = actorId === duel.targetId;
  const isParticipant = isChallenger || isTarget;

  if (action === 'expire') {
    if (now < duel.expiresAt) return { ok: false, duel, error: 'Duel has not expired.' };
    duel.status = 'expired';
    duel.finishedAt = now;
    return { ok: true, duel };
  }

  if (action === 'disconnect') {
    if (!isParticipant) return { ok: false, duel, error: 'Not a duel participant.' };
    duel.status = 'cancelled';
    duel.finishedAt = now;
    return { ok: true, duel };
  }

  if (action === 'cancel') {
    if (!isParticipant) return { ok: false, duel, error: 'Not a duel participant.' };
    duel.status = 'cancelled';
    duel.finishedAt = now;
    return { ok: true, duel };
  }

  if (action === 'accept') {
    if (duel.status !== 'pending') return { ok: false, duel, error: 'Duel is not awaiting acceptance.' };
    if (!isTarget) return { ok: false, duel, error: 'Only the challenged player can accept.' };
    duel.status = 'accepted';
    duel.expiresAt = now + ttlMs;
    return { ok: true, duel };
  }

  if (action === 'decline') {
    if (duel.status !== 'pending') return { ok: false, duel, error: 'Duel is not awaiting acceptance.' };
    if (!isTarget) return { ok: false, duel, error: 'Only the challenged player can decline.' };
    duel.status = 'declined';
    duel.finishedAt = now;
    return { ok: true, duel };
  }

  if (action === 'score') {
    if (duel.status !== 'accepted') return { ok: false, duel, error: 'Duel has not started yet.' };
    if (!isParticipant) return { ok: false, duel, error: 'Not a duel participant.' };
    if (Object.prototype.hasOwnProperty.call(duel.scores, actorId)) {
      return { ok: false, duel, error: 'Score already submitted.' };
    }
    const cleanScore = sanitizeDuelScore(duel.game, payload.score);
    if (cleanScore === null) {
      return { ok: false, duel, error: 'Invalid duel score.' };
    }
    duel.scores[actorId] = cleanScore;

    const hasA = Object.prototype.hasOwnProperty.call(duel.scores, duel.challengerId);
    const hasB = Object.prototype.hasOwnProperty.call(duel.scores, duel.targetId);
    if (!hasA || !hasB) {
      return {
        ok: true,
        duel,
        waitingForId: hasA ? duel.targetId : duel.challengerId,
      };
    }

    const scoreA = duel.scores[duel.challengerId];
    const scoreB = duel.scores[duel.targetId];
    duel.status = 'completed';
    duel.finishedAt = now;
    if (scoreA === scoreB) {
      duel.winnerId = null;
      duel.isDraw = true;
    } else if (scoreA > scoreB) {
      duel.winnerId = duel.challengerId;
      duel.isDraw = false;
    } else {
      duel.winnerId = duel.targetId;
      duel.isDraw = false;
    }
    const winnerName = duel.isDraw
      ? null
      : duel.winnerId === duel.challengerId
        ? duel.challengerName
        : duel.targetName;
    return {
      ok: true,
      duel,
      result: {
        duelId: duel.id,
        game: duel.game,
        bet: duel.bet,
        challengerId: duel.challengerId,
        challengerName: duel.challengerName,
        targetId: duel.targetId,
        targetName: duel.targetName,
        scores: {
          [duel.challengerId]: scoreA,
          [duel.targetId]: scoreB,
        },
        winnerId: duel.winnerId,
        winnerName,
        isDraw: duel.isDraw,
      },
    };
  }

  return { ok: false, duel, error: `Unknown duel action: ${action}` };
}

export function computeDuelPayout({ bet, winnerId = null, playerId, status = 'completed' }) {
  const betCheck = validateDuelBet(bet);
  const stake = betCheck.ok ? betCheck.bet : 0;
  if (status !== 'completed' || stake === 0) {
    return { delta: 0, outcome: 'cancelled', respectDelta: 0 };
  }
  if (winnerId === null || winnerId === undefined) {
    return { delta: 0, outcome: 'draw', respectDelta: 5 };
  }
  if (winnerId === playerId) {
    return { delta: stake, outcome: 'win', respectDelta: 12 + Math.round(stake / 5) };
  }
  return { delta: -stake, outcome: 'loss', respectDelta: 0 };
}
