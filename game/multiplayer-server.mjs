#!/usr/bin/env node
/**
 * Zero-dependency RFC6455 WebSocket multiplayer server for Pinta Bar Batumi.
 *
 * Listens strictly on 127.0.0.1:${MP_PORT || 5175}.
 * Vite proxies `/api/mp` (ws: true) and `/api/mp/health` from :5173.
 *
 * Uses only Node built-ins (`node:http`, `node:crypto`). No external packages.
 */

import http from 'node:http';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {
  DUEL_TTL_MS,
  MP_WORLD_BOUNDS,
  PARTY_COOLDOWN_MS,
  PARTY_ROOM_COOLDOWN_MS,
  createDuelRecord,
  getQuickEmote,
  isDuelActive,
  sanitizeCosmetics,
  sanitizeDuelGame,
  sanitizeDuelScore,
  sanitizeEmote,
  sanitizeHeldDrink,
  sanitizePartyEvent,
  transitionDuelState,
  validateDuelBet,
} from './src/mp_social.js';
import {
  MAX_LEADERBOARD_ENTRIES,
  mergeLeaderboardEntries,
  sanitizeLeaderboardEntry,
} from './src/progression.js';

const HOST = '127.0.0.1';
const rawPort = Number(process.env.MP_PORT || 5175);
const PORT = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 5175;

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_CLIENTS = 24;
const MAX_FRAME_BYTES = 4096;
const MAX_BUFFER_BYTES = 16384;
const RATE_WINDOW_MS = 1000;
const RATE_MAX_MSGS = 30;
const RATE_DISCONNECT_MSGS = 75;
const BROADCAST_INTERVAL_MS = 85; // ~12 Hz coalesced snapshots
const HEARTBEAT_INTERVAL_MS = 25000;
const CLIENT_IDLE_TIMEOUT_MS = 75000;
const MAX_WRITABLE_QUEUE = 65536;
const MAX_LEADERBOARD_BODY_BYTES = 2048;
const LEADERBOARD_RATE_WINDOW_MS = 60_000;
const LEADERBOARD_RATE_MAX_POSTS = 12;

const ALLOWED_ANIMS = new Set([
  'Idle',
  'HoldIdle',
  'Walk',
  'Stagger',
  'Crawl',
  'Drink',
  'Wave',
  'Dance',
  'Punch',
  'Sit',
  'Block',
]);

const ALLOWED_EVENT_KINDS = new Set([
  'punch',
  'bubble',
  'drink',
  'jukebox',
  'wave',
  'booth_invite',
  'round_party',
  'emote',
]);

const MAX_ACTIVE_DUELS = 24;
const DUEL_INVITE_COOLDOWN_MS = 1200;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g;

const PALETTE = [
  '#f0b429', // amber gold
  '#2ec4b6', // batumi sea teal
  '#e76f51', // terracotta coral
  '#64b5f6', // dusk sky blue
  '#c77dff', // neon plum
  '#8ac926', // fresh lime
  '#ff758f', // rose quartz
  '#ff9f1c', // tangerine
  '#4cc9f0', // bright cyan
  '#f4a261', // warm sandstone
  '#90be6d', // sage mint
  '#e9c46a', // pale hoodie gold
];

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

function sanitizeText(raw, maxLen) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const cps = Array.from(cleaned);
  return cps.length > maxLen ? cps.slice(0, maxLen).join('').trim() : cleaned;
}

function sanitizeName(raw, fallbackId) {
  const cleaned = sanitizeText(raw, 18);
  return cleaned || `Patron #${fallbackId}`;
}

function sanitizeColor(raw, fallbackColor) {
  if (typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return fallbackColor;
}

function clampFinite(raw, min, max, fallback) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  const clamped = Math.min(max, Math.max(min, raw));
  return Math.round(clamped * 1000) / 1000;
}

function normalizeYaw(raw, fallback) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  const wrapped = Math.atan2(Math.sin(raw), Math.cos(raw));
  return Math.round(wrapped * 1000) / 1000;
}

function sanitizeAnim(raw) {
  if (typeof raw === 'string' && ALLOWED_ANIMS.has(raw)) return raw;
  return 'Idle';
}

function encodeFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf || []);
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return len === 0 ? header : Buffer.concat([header, payload]);
}

function encodeCloseFrame(code = 1000, reason = '') {
  const reasonBuf = reason ? Buffer.from(reason, 'utf8').subarray(0, 123) : Buffer.alloc(0);
  const body = Buffer.allocUnsafe(2 + reasonBuf.length);
  body.writeUInt16BE(code, 0);
  if (reasonBuf.length > 0) reasonBuf.copy(body, 2);
  return encodeFrame(0x8, body);
}

function publicPlayer(c) {
  return {
    id: c.id,
    name: c.name,
    color: c.color,
    x: c.x,
    y: c.y,
    z: c.z,
    yaw: c.yaw,
    anim: c.anim,
    buzz: c.buzz,
    sitting: c.sitting,
    dancing: c.dancing,
    outside: c.outside,
    cosmetics: c.cosmetics,
    heldDrink: c.heldDrink,
  };
}

export function startMultiplayerServer(portOverride, options = {}) {
  const listenPort =
    Number.isInteger(portOverride) && portOverride >= 0 && portOverride <= 65535
      ? portOverride
      : portOverride === 0
        ? 0
        : PORT;

  const partyCooldownMs =
    typeof options.partyCooldownMs === 'number' && options.partyCooldownMs >= 0
      ? options.partyCooldownMs
      : PARTY_COOLDOWN_MS;
  const partyRoomCooldownMs =
    typeof options.partyRoomCooldownMs === 'number' && options.partyRoomCooldownMs >= 0
      ? options.partyRoomCooldownMs
      : PARTY_ROOM_COOLDOWN_MS;
  const duelTtlMs =
    typeof options.duelTtlMs === 'number' && options.duelTtlMs > 0
      ? options.duelTtlMs
      : DUEL_TTL_MS;
  const duelInviteCooldownMs =
    typeof options.duelInviteCooldownMs === 'number' && options.duelInviteCooldownMs >= 0
      ? options.duelInviteCooldownMs
      : DUEL_INVITE_COOLDOWN_MS;

  let nextId = 1;
  let nextDuelId = 1;
  let snapshotDirty = false;
  let lastSnapshotAt = 0;
  let lastRoomPartyAt = 0;
  let broadcastTimer = null;
  let heartbeatTimer = null;
  let duelSweepTimer = null;
  let shuttingDown = false;
  const clients = new Map(); // id -> client
  const duels = new Map(); // duelId -> duelRecord
  let leaderboard = [];
  const leaderboardPostTimes = new Map(); // ip -> timestamps[]

  function sendJsonHttp(res, statusCode, obj, extraHeaders = {}) {
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    });
    res.end(JSON.stringify(obj));
  }

  function checkLeaderboardRateLimit(ip) {
    const now = Date.now();
    const cutoff = now - LEADERBOARD_RATE_WINDOW_MS;
    if (leaderboardPostTimes.size > 500) {
      for (const [k, times] of leaderboardPostTimes.entries()) {
        const kept = times.filter((t) => t >= cutoff);
        if (kept.length === 0) leaderboardPostTimes.delete(k);
        else leaderboardPostTimes.set(k, kept);
      }
    }
    const key = ip || 'unknown';
    const times = leaderboardPostTimes.get(key) || [];
    const kept = times.filter((t) => t >= cutoff);
    if (kept.length >= LEADERBOARD_RATE_MAX_POSTS) {
      leaderboardPostTimes.set(key, kept);
      return false;
    }
    kept.push(now);
    leaderboardPostTimes.set(key, kept);
    return true;
  }

  function readJsonBody(req, maxBytes) {
    const contentLength = Number(req.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      const err = new Error('Payload too large');
      err.statusCode = 413;
      err.closeConnection = true;
      return Promise.reject(err);
    }
    return new Promise((resolve, reject) => {
      let total = 0;
      const chunks = [];
      let done = false;
      req.on('data', (chunk) => {
        if (done) return;
        total += chunk.length;
        if (total > maxBytes) {
          done = true;
          req.resume();
          const err = new Error('Payload too large');
          err.statusCode = 413;
          err.closeConnection = true;
          reject(err);
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (done) return;
        done = true;
        try {
          const text = Buffer.concat(chunks, total).toString('utf8');
          const parsed = JSON.parse(text);
          resolve(parsed);
        } catch {
          const err = new Error('Invalid JSON');
          err.statusCode = 400;
          reject(err);
        }
      });
      req.on('error', () => {
        if (done) return;
        done = true;
        const err = new Error('Request error');
        err.statusCode = 400;
        reject(err);
      });
    });
  }

  function sendRaw(client, frameBuf) {
    const sock = client.socket;
    if (client.closed || sock.destroyed || !sock.writable) return false;
    if (sock.writableLength > MAX_WRITABLE_QUEUE) return false;
    try {
      sock.write(frameBuf);
      return true;
    } catch {
      return false;
    }
  }

  function sendJson(client, obj) {
    const data = Buffer.from(JSON.stringify(obj), 'utf8');
    return sendRaw(client, encodeFrame(0x1, data));
  }

  function broadcastJson(obj, excludeId = null) {
    if (clients.size === 0) return;
    const frame = encodeFrame(0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
    for (const c of clients.values()) {
      if (excludeId !== null && c.id === excludeId) continue;
      sendRaw(c, frame);
    }
  }

  function stopTimersIfEmpty() {
    if (duels.size === 0 && duelSweepTimer) {
      clearInterval(duelSweepTimer);
      duelSweepTimer = null;
    }
    if (clients.size > 0) return;
    if (broadcastTimer) {
      clearInterval(broadcastTimer);
      broadcastTimer = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function sendToPlayers(playerIds, obj) {
    const frame = encodeFrame(0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
    for (const pid of playerIds) {
      const c = clients.get(pid);
      if (c) sendRaw(c, frame);
    }
  }

  function findActiveDuelForPlayer(playerId) {
    for (const duel of duels.values()) {
      if (!isDuelActive(duel)) continue;
      if (duel.challengerId === playerId || duel.targetId === playerId) return duel;
    }
    return null;
  }

  function sweepExpiredDuels(now = Date.now()) {
    for (const duel of Array.from(duels.values())) {
      if (now < duel.expiresAt) continue;
      const res = transitionDuelState(duel, 'expire', null, {}, now, duelTtlMs);
      duels.delete(duel.id);
      if (res.ok && !shuttingDown) {
        sendToPlayers([duel.challengerId, duel.targetId], {
          type: 'duel_cancelled',
          duelId: duel.id,
          reason: 'expired',
        });
      }
    }
    stopTimersIfEmpty();
  }

  function startDuelSweepIfNeeded() {
    if (duelSweepTimer || duels.size === 0) return;
    duelSweepTimer = setInterval(() => sweepExpiredDuels(Date.now()), Math.min(5000, Math.max(250, Math.floor(duelTtlMs / 2))));
  }

  function cancelDuelsForDisconnect(client) {
    for (const duel of Array.from(duels.values())) {
      if (duel.challengerId !== client.id && duel.targetId !== client.id) continue;
      const otherId = duel.challengerId === client.id ? duel.targetId : duel.challengerId;
      transitionDuelState(duel, 'disconnect', client.id, {}, Date.now(), duelTtlMs);
      duels.delete(duel.id);
      const other = clients.get(otherId);
      if (other && !shuttingDown) {
        sendJson(other, {
          type: 'duel_cancelled',
          duelId: duel.id,
          reason: 'disconnect',
          byId: client.id,
          byName: client.name,
        });
      }
    }
  }

  function flushSnapshot(force = false) {
    if (clients.size === 0) {
      stopTimersIfEmpty();
      return;
    }
    const now = Date.now();
    if (!force && !snapshotDirty && now - lastSnapshotAt < 2000) return;
    snapshotDirty = false;
    lastSnapshotAt = now;
    const list = [];
    for (const c of clients.values()) {
      list.push(publicPlayer(c));
    }
    broadcastJson({ type: 'players', players: list });
  }

  function startTimersIfNeeded() {
    if (!broadcastTimer) {
      broadcastTimer = setInterval(() => flushSnapshot(false), BROADCAST_INTERVAL_MS);
    }
    if (!heartbeatTimer) {
      heartbeatTimer = setInterval(() => {
        if (clients.size === 0) {
          stopTimersIfEmpty();
          return;
        }
        const now = Date.now();
        const pingFrame = encodeFrame(0x9, Buffer.alloc(0));
        for (const c of Array.from(clients.values())) {
          if (now - c.lastSeen > CLIENT_IDLE_TIMEOUT_MS) {
            closeClient(c, 1001, 'Idle timeout');
          } else {
            sendRaw(c, pingFrame);
          }
        }
      }, HEARTBEAT_INTERVAL_MS);
    }
  }

  function closeClient(client, code = 1000, reason = '') {
    if (client.closed) return;
    client.closed = true;
    clients.delete(client.id);
    cancelDuelsForDisconnect(client);
    if (!client.socket.destroyed && client.socket.writable) {
      try {
        client.socket.end(encodeCloseFrame(code, reason));
      } catch {
        client.socket.destroy();
      }
    }
    if (!shuttingDown) {
      snapshotDirty = true;
      broadcastJson({ type: 'leave', id: client.id, name: client.name });
    }
    stopTimersIfEmpty();
  }

  function checkRateLimit(client) {
    const now = Date.now();
    const cutoff = now - RATE_WINDOW_MS;
    const times = client.msgTimes;
    let firstValid = 0;
    while (firstValid < times.length && times[firstValid] < cutoff) {
      firstValid++;
    }
    if (firstValid > 0) times.splice(0, firstValid);
    times.push(now);
    if (times.length > RATE_DISCONNECT_MSGS) {
      closeClient(client, 1008, 'Rate limit exceeded');
      return false;
    }
    return times.length <= RATE_MAX_MSGS;
  }

  function handleMessage(client, text) {
    if (!checkRateLimit(client)) return;

    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;

    if (msg.type === 'hello') {
      const nextName = sanitizeName(msg.name, client.id);
      const nextColor = sanitizeColor(msg.color, client.color);
      if (nextName !== client.name || nextColor !== client.color) {
        client.name = nextName;
        client.color = nextColor;
        snapshotDirty = true;
      }
      return;
    }

    if (msg.type === 'state') {
      client.x = clampFinite(msg.x, MP_WORLD_BOUNDS.minX, MP_WORLD_BOUNDS.maxX, client.x);
      client.y = clampFinite(msg.y, MP_WORLD_BOUNDS.minY, MP_WORLD_BOUNDS.maxY, client.y);
      client.z = clampFinite(msg.z, MP_WORLD_BOUNDS.minZ, MP_WORLD_BOUNDS.maxZ, client.z);
      client.yaw = normalizeYaw(msg.yaw, client.yaw);
      client.anim = sanitizeAnim(msg.anim);
      client.buzz = clampFinite(msg.buzz, 0, 100, client.buzz);
      client.sitting = msg.sitting === true;
      client.dancing = msg.dancing === true;
      client.outside = msg.outside === true;
      client.cosmetics = sanitizeCosmetics(msg.cosmetics);
      client.heldDrink = sanitizeHeldDrink(msg.heldDrink);
      snapshotDirty = true;
      return;
    }

    if (msg.type === 'event') {
      if (typeof msg.kind !== 'string' || !ALLOWED_EVENT_KINDS.has(msg.kind)) return;
      const now = Date.now();
      const evt = {
        type: 'event',
        id: client.id,
        name: client.name,
        color: client.color,
        kind: msg.kind,
        x: clampFinite(msg.x, MP_WORLD_BOUNDS.minX, MP_WORLD_BOUNDS.maxX, client.x),
        z: clampFinite(msg.z, MP_WORLD_BOUNDS.minZ, MP_WORLD_BOUNDS.maxZ, client.z),
        ts: now,
      };
      if (msg.kind === 'emote') {
        const emoteId = sanitizeEmote(msg.emote);
        if (!emoteId) return;
        const emoteDef = getQuickEmote(emoteId);
        evt.emote = emoteId;
        evt.text = emoteDef.bubble;
        evt.anim = emoteDef.anim;
      } else if (msg.kind === 'round_party') {
        const party = sanitizePartyEvent(msg);
        if (!party) return;
        if (now - client.lastPartyAt < partyCooldownMs || now - lastRoomPartyAt < partyRoomCooldownMs) {
          return;
        }
        client.lastPartyAt = now;
        lastRoomPartyAt = now;
        evt.partyKind = party.partyKind;
        if (party.text) evt.text = party.text;
      } else if (msg.kind === 'bubble') {
        const cleanText = sanitizeText(msg.text, 80);
        if (!cleanText) return;
        evt.text = cleanText;
      } else if (typeof msg.text === 'string') {
        const cleanText = sanitizeText(msg.text, 80);
        if (cleanText) evt.text = cleanText;
      }
      if (msg.kind === 'jukebox') {
        if (
          typeof msg.trackIndex !== 'number' ||
          !Number.isInteger(msg.trackIndex) ||
          msg.trackIndex < 0 ||
          msg.trackIndex > 3
        ) {
          return;
        }
        evt.trackIndex = msg.trackIndex;
      }
      broadcastJson(evt, client.id);
      return;
    }

    if (msg.type === 'duel_invite') {
      const now = Date.now();
      sweepExpiredDuels(now);
      if (now - client.lastDuelInviteAt < duelInviteCooldownMs) {
        sendJson(client, { type: 'duel_error', code: 'rate_limit', error: 'Wait a moment before challenging again.' });
        return;
      }
      const game = sanitizeDuelGame(msg.game);
      if (!game) {
        sendJson(client, { type: 'duel_error', code: 'invalid_game', error: 'Unsupported duel game.' });
        return;
      }
      const betCheck = validateDuelBet(msg.bet);
      if (!betCheck.ok) {
        sendJson(client, { type: 'duel_error', code: 'invalid_bet', error: betCheck.error });
        return;
      }
      const targetId = msg.targetId;
      if (!Number.isInteger(targetId) || targetId === client.id || !clients.has(targetId)) {
        sendJson(client, { type: 'duel_error', code: 'invalid_target', error: 'Player is not online.' });
        return;
      }
      if (duels.size >= MAX_ACTIVE_DUELS) {
        sendJson(client, { type: 'duel_error', code: 'busy', error: 'Too many active duels right now.' });
        return;
      }
      if (findActiveDuelForPlayer(client.id) || findActiveDuelForPlayer(targetId)) {
        sendJson(client, { type: 'duel_error', code: 'busy', error: 'One of you is already in a duel.' });
        return;
      }
      const target = clients.get(targetId);
      const duel = createDuelRecord({
        id: nextDuelId++,
        challengerId: client.id,
        challengerName: client.name,
        targetId: target.id,
        targetName: target.name,
        game,
        bet: betCheck.bet,
        now,
        ttlMs: duelTtlMs,
      });
      client.lastDuelInviteAt = now;
      duels.set(duel.id, duel);
      startDuelSweepIfNeeded();
      sendToPlayers([duel.challengerId, duel.targetId], {
        type: 'duel_invite',
        duelId: duel.id,
        game: duel.game,
        bet: duel.bet,
        challengerId: duel.challengerId,
        challengerName: duel.challengerName,
        targetId: duel.targetId,
        targetName: duel.targetName,
        expiresAt: duel.expiresAt,
      });
      return;
    }

    if (msg.type === 'duel_respond') {
      const now = Date.now();
      sweepExpiredDuels(now);
      const duel = Number.isInteger(msg.duelId) ? duels.get(msg.duelId) : null;
      if (!duel) {
        sendJson(client, { type: 'duel_error', duelId: msg.duelId, code: 'not_found', error: 'Duel invite expired.' });
        return;
      }
      const accept = msg.accept === true;
      const res = transitionDuelState(duel, accept ? 'accept' : 'decline', client.id, {}, now, duelTtlMs);
      if (!res.ok) {
        sendJson(client, { type: 'duel_error', duelId: duel.id, code: 'invalid_state', error: res.error });
        return;
      }
      if (accept) {
        sendToPlayers([duel.challengerId, duel.targetId], {
          type: 'duel_start',
          duelId: duel.id,
          game: duel.game,
          bet: duel.bet,
          challengerId: duel.challengerId,
          challengerName: duel.challengerName,
          targetId: duel.targetId,
          targetName: duel.targetName,
          expiresAt: duel.expiresAt,
        });
      } else {
        duels.delete(duel.id);
        stopTimersIfEmpty();
        sendToPlayers([duel.challengerId, duel.targetId], {
          type: 'duel_declined',
          duelId: duel.id,
          byId: client.id,
          byName: client.name,
        });
      }
      return;
    }

    if (msg.type === 'duel_score') {
      const now = Date.now();
      sweepExpiredDuels(now);
      const duel = Number.isInteger(msg.duelId) ? duels.get(msg.duelId) : null;
      if (!duel) {
        sendJson(client, { type: 'duel_error', duelId: msg.duelId, code: 'not_found', error: 'Duel is no longer active.' });
        return;
      }
      const cleanScore = sanitizeDuelScore(duel.game, msg.score);
      if (cleanScore === null) {
        sendJson(client, { type: 'duel_error', duelId: duel.id, code: 'invalid_score', error: 'Score out of bounds.' });
        return;
      }
      const res = transitionDuelState(duel, 'score', client.id, { score: cleanScore }, now, duelTtlMs);
      if (!res.ok) {
        sendJson(client, { type: 'duel_error', duelId: duel.id, code: 'invalid_state', error: res.error });
        return;
      }
      if (res.result) {
        duels.delete(duel.id);
        stopTimersIfEmpty();
        broadcastJson({
          type: 'duel_result',
          ...res.result,
        });
      } else {
        sendToPlayers([duel.challengerId, duel.targetId], {
          type: 'duel_progress',
          duelId: duel.id,
          submittedById: client.id,
          submittedByName: client.name,
          waitingForId: res.waitingForId,
        });
      }
      return;
    }

    if (msg.type === 'duel_cancel') {
      const now = Date.now();
      sweepExpiredDuels(now);
      const duel = Number.isInteger(msg.duelId) ? duels.get(msg.duelId) : null;
      if (!duel) return;
      const res = transitionDuelState(duel, 'cancel', client.id, {}, now, duelTtlMs);
      if (!res.ok) {
        sendJson(client, { type: 'duel_error', duelId: duel.id, code: 'invalid_state', error: res.error });
        return;
      }
      duels.delete(duel.id);
      stopTimersIfEmpty();
      sendToPlayers([duel.challengerId, duel.targetId], {
        type: 'duel_cancelled',
        duelId: duel.id,
        reason: 'cancelled',
        byId: client.id,
        byName: client.name,
      });
    }
  }

  function processFrames(client) {
    while (!client.closed) {
      const buf = client.buffer;
      if (buf.length < 2) return;

      const b0 = buf[0];
      const b1 = buf[1];
      const fin = (b0 & 0x80) !== 0;
      const rsv = b0 & 0x70;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (rsv !== 0) {
        closeClient(client, 1002, 'RSV bits not allowed');
        return;
      }
      if (!masked) {
        closeClient(client, 1002, 'Client frames must be masked');
        return;
      }

      if (payloadLen === 126) {
        if (buf.length < 4) return;
        payloadLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buf.length < 10) return;
        const bigLen = buf.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_FRAME_BYTES)) {
          closeClient(client, 1009, 'Frame too large');
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      const isControl = (opcode & 0x08) !== 0;
      if (isControl) {
        if (!fin || payloadLen > 125) {
          closeClient(client, 1002, 'Invalid control frame');
          return;
        }
      } else if (payloadLen > MAX_FRAME_BYTES) {
        closeClient(client, 1009, 'Frame too large');
        return;
      }

      const frameTotalLen = offset + 4 + payloadLen;
      if (buf.length < frameTotalLen) return;

      const maskKey = buf.subarray(offset, offset + 4);
      const maskedPayload = buf.subarray(offset + 4, frameTotalLen);
      const payload = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = maskedPayload[i] ^ maskKey[i & 3];
      }

      client.buffer = buf.subarray(frameTotalLen);
      client.lastSeen = Date.now();

      if (opcode === 0x8) {
        // Close handshake
        let closeCode = 1000;
        if (payload.length >= 2) {
          const parsedCode = payload.readUInt16BE(0);
          if (parsedCode >= 1000 && parsedCode < 5000) closeCode = parsedCode;
        }
        closeClient(client, closeCode);
        return;
      }
      if (opcode === 0x9) {
        // Ping -> Pong
        sendRaw(client, encodeFrame(0xA, payload));
        continue;
      }
      if (opcode === 0xA) {
        // Pong
        continue;
      }

      if (opcode === 0x2) {
        closeClient(client, 1003, 'Binary frames unsupported');
        return;
      }

      if (opcode === 0x1) {
        if (client.fragmenting) {
          closeClient(client, 1002, 'Expected continuation frame');
          return;
        }
        if (fin) {
          let text;
          try {
            text = UTF8_DECODER.decode(payload);
          } catch {
            closeClient(client, 1007, 'Invalid UTF-8');
            return;
          }
          handleMessage(client, text);
        } else {
          client.fragmenting = true;
          client.fragChunks = [payload];
          client.fragLen = payload.length;
        }
        continue;
      }

      if (opcode === 0x0) {
        if (!client.fragmenting) {
          closeClient(client, 1002, 'Unexpected continuation frame');
          return;
        }
        client.fragLen += payload.length;
        if (client.fragLen > MAX_FRAME_BYTES) {
          closeClient(client, 1009, 'Message too large');
          return;
        }
        client.fragChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(client.fragChunks, client.fragLen);
          client.fragmenting = false;
          client.fragChunks = [];
          client.fragLen = 0;
          let text;
          try {
            text = UTF8_DECODER.decode(full);
          } catch {
            closeClient(client, 1007, 'Invalid UTF-8');
            return;
          }
          handleMessage(client, text);
        }
        continue;
      }

      closeClient(client, 1002, 'Unsupported opcode');
      return;
    }
  }

  function rejectUpgrade(socket, statusLine, bodyText) {
    if (!socket.destroyed && socket.writable) {
      try {
        socket.end(
          `HTTP/1.1 ${statusLine}\r\n` +
            `Content-Type: text/plain; charset=utf-8\r\n` +
            `Content-Length: ${Buffer.byteLength(bodyText)}\r\n` +
            `Connection: close\r\n\r\n${bodyText}`
        );
      } catch {
        socket.destroy();
      }
    }
  }

  const server = http.createServer((req, res) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Bad request' }));
      return;
    }

    if (req.method === 'GET' && (pathname === '/api/mp/health' || pathname === '/api/mp/health/')) {
      sendJsonHttp(res, 200, { ok: true, players: clients.size });
      return;
    }

    if (pathname === '/api/mp/leaderboard' || pathname === '/api/mp/leaderboard/') {
      if (req.method === 'GET') {
        const cleanEntries = leaderboard.map(({ isLocal: _ignored, ...rest }) => rest);
        sendJsonHttp(res, 200, { ok: true, entries: cleanEntries });
        return;
      }
      if (req.method === 'POST') {
        const ip = req.socket?.remoteAddress || 'unknown';
        if (!checkLeaderboardRateLimit(ip)) {
          sendJsonHttp(res, 429, { ok: false, error: 'Too many submissions' }, { 'Retry-After': '60' });
          return;
        }
        readJsonBody(req, MAX_LEADERBOARD_BODY_BYTES)
          .then((body) => {
            const entry = sanitizeLeaderboardEntry(body);
            if (!entry) {
              sendJsonHttp(res, 400, { ok: false, error: 'Invalid leaderboard entry' });
              return;
            }
            entry.updatedAt = Date.now();
            leaderboard = mergeLeaderboardEntries(entry, leaderboard, MAX_LEADERBOARD_ENTRIES).map(
              ({ isLocal: _ignored, ...rest }) => rest
            );
            sendJsonHttp(res, 200, { ok: true, entry, entries: leaderboard });
          })
          .catch((err) => {
            if (!res.writableEnded) {
              const headers = err.closeConnection ? { Connection: 'close' } : {};
              sendJsonHttp(res, err.statusCode || 400, { ok: false, error: err.message || 'Bad request' }, headers);
            }
          });
        return;
      }
      sendJsonHttp(res, 405, { ok: false, error: 'Method not allowed' }, { Allow: 'GET, POST' });
      return;
    }

    sendJsonHttp(res, 404, { ok: false, error: 'Not found' });
  });

  server.on('upgrade', (req, socket, head) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      rejectUpgrade(socket, '400 Bad Request', 'Bad request\n');
      return;
    }

    if (pathname !== '/api/mp' && pathname !== '/api/mp/') {
      rejectUpgrade(socket, '404 Not Found', 'Not found\n');
      return;
    }

    const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
    const wsKey = req.headers['sec-websocket-key'];
    const wsVersion = req.headers['sec-websocket-version'];
    if (upgradeHeader !== 'websocket' || typeof wsKey !== 'string' || !wsKey.trim()) {
      rejectUpgrade(socket, '400 Bad Request', 'Invalid WebSocket upgrade\n');
      return;
    }
    if (wsVersion && String(wsVersion) !== '13') {
      rejectUpgrade(socket, '426 Upgrade Required', 'WebSocket version 13 required\n');
      return;
    }
    if (shuttingDown || clients.size >= MAX_CLIENTS) {
      rejectUpgrade(socket, '503 Service Unavailable', 'Room full\n');
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(wsKey.trim() + WS_GUID)
      .digest('base64');

    socket.setNoDelay(true);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const id = nextId++;
    const color = PALETTE[(id - 1) % PALETTE.length];
    const client = {
      id,
      name: `Patron #${id}`,
      color,
      x: 0,
      y: 0,
      z: 1.5,
      yaw: 0,
      anim: 'Idle',
      buzz: 0,
      sitting: false,
      dancing: false,
      outside: false,
      cosmetics: [],
      heldDrink: null,
      socket,
      buffer: head && head.length > 0 ? Buffer.from(head) : Buffer.alloc(0),
      fragmenting: false,
      fragChunks: [],
      fragLen: 0,
      msgTimes: [],
      lastSeen: Date.now(),
      lastPartyAt: 0,
      lastDuelInviteAt: 0,
      closed: false,
    };

    const existing = [];
    for (const other of clients.values()) {
      existing.push(publicPlayer(other));
    }

    clients.set(id, client);
    snapshotDirty = true;
    startTimersIfNeeded();

    sendJson(client, {
      type: 'welcome',
      id: client.id,
      color: client.color,
      name: client.name,
      players: existing,
    });
    broadcastJson({ type: 'join', player: publicPlayer(client) }, client.id);

    socket.on('data', (chunk) => {
      if (client.closed) return;
      if (client.buffer.length + chunk.length > MAX_BUFFER_BYTES) {
        closeClient(client, 1009, 'Buffer overflow');
        return;
      }
      client.buffer = client.buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([client.buffer, chunk]);
      processFrames(client);
    });

    socket.on('end', () => closeClient(client, 1000));
    socket.on('close', () => closeClient(client, 1000));
    socket.on('error', () => closeClient(client, 1006));

    if (client.buffer.length > 0) {
      processFrames(client);
    }
  });

  function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    if (broadcastTimer) {
      clearInterval(broadcastTimer);
      broadcastTimer = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (duelSweepTimer) {
      clearInterval(duelSweepTimer);
      duelSweepTimer = null;
    }
    duels.clear();
    for (const c of Array.from(clients.values())) {
      closeClient(c, 1001, 'Server shutting down');
    }
    return new Promise((resolve) => {
      const force = setTimeout(() => resolve(), 1500);
      force.unref?.();
      server.close(() => {
        clearTimeout(force);
        resolve();
      });
    });
  }

  server.listen(listenPort, HOST);
  return { server, shutdown, host: HOST, port: listenPort };
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const instance = startMultiplayerServer(PORT);
  instance.server.on('listening', () => {
    console.info(`[mp] Pinta Bar multiplayer WebSocket server on ws://${instance.host}:${instance.port}/api/mp`);
  });
  instance.server.on('error', (err) => {
    console.error('[mp] Server error:', err.message);
    process.exit(1);
  });

  const onSignal = () => {
    const done = instance.shutdown();
    Promise.resolve(done).finally(() => process.exit(0));
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
}
