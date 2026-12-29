#!/usr/bin/env node
/**
 * Read-only HTTP bridge for streaming the local PipeWire `cliamp` audio output
 * and playback metadata to Pinta Bar (both localhost and through Vite proxy).
 *
 * Listens strictly on 127.0.0.1:5174; Vite proxies /api/cliamp/* from :5173.
 * Captures ONLY `alsa_playback.cliamp` so no system/browser/Blender audio leaks
 * or feeds back into the stream.
 */

import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';

const PORT = Number(process.env.CLIAMP_BRIDGE_PORT || 5174);

/** Validate CLIAMP_BRIDGE_HOST: allow localhost or non-wildcard IP literals only. */
export function parseBridgeHost(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return '127.0.0.1';
  if (value === 'localhost') return 'localhost';
  const family = net.isIP(value);
  if (family === 0) {
    throw new Error(`Invalid CLIAMP_BRIDGE_HOST "${value}" (expected localhost or IP literal)`);
  }
  const norm = family === 6 ? new URL(`http://[${value}]`).hostname : value;
  if (norm === '0.0.0.0' || norm === '[::]' || norm === '[::ffff:0:0]') {
    throw new Error(`Wildcard CLIAMP_BRIDGE_HOST "${value}" is not allowed`);
  }
  return value;
}
const PIPEWIRE_TARGET = process.env.CLIAMP_PW_TARGET || 'alsa_playback.cliamp';
const CONTROL_TOKEN = process.env.CLIAMP_CONTROL_TOKEN || '';
const CONTROL_RATE_WINDOW_MS = 10_000;
const CONTROL_RATE_MAX = 20;
const CONTROL_MAX_KEYS = 256;
const STATUS_POLL_MS = 2000;
const IDLE_STOP_MS = 5000;
const controlHits = new Map();

function safeTokenMatch(provided, expected) {
  const a = Buffer.from(String(provided || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  if (a.length !== b.length || b.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Validate Origin (CSRF), optional CLIAMP_CONTROL_TOKEN, and bounded per-peer rate limit. */
export function checkControlRequest(req, { token = CONTROL_TOKEN, now = Date.now(), hits = controlHits } = {}) {
  const origin = req.headers?.origin;
  const host = req.headers?.host;
  if (origin) {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      return { ok: false, status: 403, error: 'Invalid origin' };
    }
    if (!host || originHost !== host) {
      return { ok: false, status: 403, error: 'Cross-origin control rejected' };
    }
  }

  if (token) {
    const auth = String(req.headers?.authorization || '');
    const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const headerTok = String(req.headers?.['x-cliamp-token'] || '').trim();
    if (!safeTokenMatch(bearer || headerTok, token)) {
      return { ok: false, status: 401, error: 'Control token required' };
    }
  }

  // Never trust client-supplied X-Forwarded-For (Vite proxy does not overwrite it).
  // shortcut: proxied clients share the loopback peer bucket (20/10s) until a reverse proxy sets a trusted client header.
  const key = String(req.socket?.remoteAddress || 'local');
  const cutoff = now - CONTROL_RATE_WINDOW_MS;

  // Prune expired entries so inactive peer keys never accumulate unboundedly.
  for (const [k, times] of hits.entries()) {
    if (times.length === 0 || times[times.length - 1] <= cutoff) {
      hits.delete(k);
    }
  }

  const list = (hits.get(key) || []).filter((t) => t > cutoff);
  if (list.length >= CONTROL_RATE_MAX) {
    hits.set(key, list);
    return { ok: false, status: 429, error: 'Too many control requests' };
  }
  if (!hits.has(key) && hits.size >= CONTROL_MAX_KEYS) {
    const oldestKey = hits.keys().next().value;
    if (oldestKey !== undefined) hits.delete(oldestKey);
  }
  list.push(now);
  hits.set(key, list);
  return { ok: true, status: 200 };
}

let cachedStatus = {
  online: false,
  state: 'offline',
  title: '',
  artist: '',
  album: '',
  position: 0,
  duration: 0,
  index: 0,
  queueLength: 0,
  shuffle: false,
  hasArt: false,
  artKey: '',
};

let cachedArtUrl = '';
const artCache = new Map(); // url -> { buf, contentType, ts }
const ART_CACHE_MAX = 24;
const ART_MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_ART_HOSTS = [
  'avatars.yandex.net',
  'cdn-image.zvuk.com',
  'i.scdn.co',
  'i.ytimg.com',
];

function isAllowedArtUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return (
      ALLOWED_ART_HOSTS.includes(h) ||
      h.endsWith('.mzstatic.com') ||
      h.endsWith('.sndcdn.com')
    );
  } catch {
    return false;
  }
}

async function resolveCurrentArtUrl(track, queueIndex) {
  if (isAllowedArtUrl(track?.album_art_url)) return track.album_art_url;
  try {
    const q = await runCliampCall('queue.list', { offset: Math.max(0, queueIndex), limit: 1 });
    const item = Array.isArray(q.items) ? q.items[0] : null;
    if (item && Number(item.index) === Number(queueIndex) && isAllowedArtUrl(item.album_art_url)) {
      return item.album_art_url;
    }
  } catch {}
  return '';
}

async function fetchArtBuffer(rawUrl, hops = 0) {
  if (!isAllowedArtUrl(rawUrl) || hops > 2) {
    throw new Error('Disallowed art URL');
  }
  const hit = artCache.get(rawUrl);
  if (hit && Date.now() - hit.ts < 10 * 60 * 1000) return hit;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(rawUrl, { signal: ctrl.signal, redirect: 'manual' });
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location');
      if (!loc) throw new Error('Redirect without location');
      const nextUrl = new URL(loc, rawUrl).toString();
      return fetchArtBuffer(nextUrl, hops + 1);
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const ct = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ct.startsWith('image/')) throw new Error('Not an image');
    const cl = Number(r.headers.get('content-length') || 0);
    if (cl > ART_MAX_BYTES) throw new Error('Image too large');
    const chunks = [];
    let total = 0;
    const reader = r.body?.getReader();
    if (!reader) throw new Error('Empty body');
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > ART_MAX_BYTES) {
        await reader.cancel();
        throw new Error('Image exceeded size limit');
      }
      chunks.push(Buffer.from(value));
    }
    const entry = { buf: Buffer.concat(chunks), contentType: ct, ts: Date.now() };
    artCache.set(rawUrl, entry);
    if (artCache.size > ART_CACHE_MAX) {
      const oldestKey = artCache.keys().next().value;
      artCache.delete(oldestKey);
    }
    return entry;
  } finally {
    clearTimeout(timer);
  }
}

/** @type {Set<http.ServerResponse>} */
const clients = new Set();
let pwProc = null;
let ffProc = null;
let stopTimer = null;
let retryTimer = null;
let pipelineActive = false;

function pollCliampStatus() {
  execFile('cliamp', ['status', '--json'], { timeout: 1800, maxBuffer: 256 * 1024 }, (err, stdout) => {
    if (err || !stdout) {
      cachedArtUrl = '';
      cachedStatus = {
        online: false, state: 'offline', title: '', artist: '', album: '',
        position: 0, duration: 0, index: 0, queueLength: 0, shuffle: false,
        hasArt: false, artKey: '',
      };
      return;
    }
    try {
      const data = JSON.parse(stdout);
      const track = data.track || data.queue?.current || {};
      const player = data.player || {};
      const queue = data.queue || {};
      const settings = data.settings || {};
      const qIdx = Number(queue.index ?? track.index ?? 0);
      const artKey = `${qIdx}:${String(track.artist || '')}:${String(track.title || '')}`;
      if (isAllowedArtUrl(track.album_art_url)) {
        cachedArtUrl = track.album_art_url;
      } else if (artKey !== cachedStatus.artKey) {
        cachedArtUrl = '';
        resolveCurrentArtUrl(track, qIdx).then((u) => {
          if (cachedStatus.artKey === artKey && u) {
            cachedArtUrl = u;
            cachedStatus.hasArt = true;
          }
        });
      }
      cachedStatus = {
        online: true,
        state: String(player.state || 'stopped'),
        title: String(track.title || ''),
        artist: String(track.artist || ''),
        album: String(track.album || ''),
        position: Number(player.position || 0),
        duration: Number(player.duration || track.duration || 0),
        index: qIdx,
        queueLength: Number(queue.length || 0),
        shuffle: Boolean(queue.shuffle ?? settings.shuffle ?? false),
        hasArt: Boolean(cachedArtUrl),
        artKey,
      };
    } catch {
      cachedArtUrl = '';
      cachedStatus = {
        online: false, state: 'offline', title: '', artist: '', album: '',
        position: 0, duration: 0, index: 0, queueLength: 0, shuffle: false,
        hasArt: false, artKey: '',
      };
    }
  });
}

function clearTimers() {
  if (stopTimer) {
    clearTimeout(stopTimer);
    stopTimer = null;
  }
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function stopPipeline() {
  clearTimers();
  pipelineActive = false;
  if (pwProc) {
    try { pwProc.kill('SIGTERM'); } catch {}
    pwProc = null;
  }
  if (ffProc) {
    try { ffProc.kill('SIGTERM'); } catch {}
    ffProc = null;
  }
}

function broadcast(chunk) {
  for (const res of clients) {
    if (res.destroyed || res.writableEnded) {
      clients.delete(res);
      continue;
    }
    // Drop hopelessly backlogged slow clients instead of stalling live listeners.
    if (res.writableLength > 256 * 1024) {
      try { res.end(); } catch {}
      clients.delete(res);
      continue;
    }
    res.write(chunk);
  }
}

function startPipeline() {
  if (pipelineActive || clients.size === 0) return;
  if (stopTimer) {
    clearTimeout(stopTimer);
    stopTimer = null;
  }
  pipelineActive = true;

  const pw = spawn('pw-record', [
    '--target', PIPEWIRE_TARGET,
    '--raw',
    '--rate', '44100',
    '--channels', '2',
    '--format', 's16',
    '-',
  ], { stdio: ['ignore', 'pipe', 'ignore'] });

  const ff = spawn('ffmpeg', [
    '-hide_banner',
    '-loglevel', 'error',
    '-fflags', 'nobuffer',
    '-f', 's16le',
    '-ar', '44100',
    '-ac', '2',
    '-i', 'pipe:0',
    '-af', 'volume=14dB,alimiter=limit=0.92',
    '-c:a', 'libmp3lame',
    '-b:a', '128k',
    '-write_xing', '0',
    '-id3v2_version', '0',
    '-reservoir', '0',
    '-flush_packets', '1',
    '-f', 'mp3',
    'pipe:1',
  ], { stdio: ['pipe', 'pipe', 'ignore'] });

  pwProc = pw;
  ffProc = ff;

  pw.stdout.pipe(ff.stdin);
  ff.stdin.on('error', () => {});
  pw.stdout.on('error', () => {});

  ff.stdout.on('data', (chunk) => {
    broadcast(chunk);
  });

  const handleExit = () => {
    if (pwProc !== pw && ffProc !== ff) return;
    pwProc = null;
    ffProc = null;
    pipelineActive = false;
    try { pw.kill('SIGTERM'); } catch {}
    try { ff.kill('SIGTERM'); } catch {}
    if (clients.size > 0 && !retryTimer) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        startPipeline();
      }, 2000);
    }
  };

  pw.on('exit', handleExit);
  pw.on('error', handleExit);
  ff.on('exit', handleExit);
  ff.on('error', handleExit);
}

function scheduleIdleStop() {
  if (clients.size > 0 || stopTimer) return;
  stopTimer = setTimeout(() => {
    stopTimer = null;
    if (clients.size === 0) stopPipeline();
  }, IDLE_STOP_MS);
}

function runCliampCall(method, params = null) {
  return new Promise((resolve, reject) => {
    const args = ['remote', 'call', method];
    if (params !== null) {
      args.push('--params', JSON.stringify(params));
    }
    execFile('cliamp', args, { timeout: 2500, maxBuffer: 512 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr?.trim() || err.message));
      try {
        resolve(stdout ? JSON.parse(stdout) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function readJsonBody(req, limit = 8192) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > limit) {
        req.destroy();
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && url === '/api/cliamp/status') {
    const body = JSON.stringify({ ...cachedStatus, listeners: clients.size });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
    return;
  }

  if (req.method === 'GET' && url === '/api/cliamp/art') {
    if (!cachedArtUrl) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'No album art for current track' }));
      return;
    }
    try {
      const entry = await fetchArtBuffer(cachedArtUrl);
      res.writeHead(200, {
        'Content-Type': entry.contentType,
        'Content-Length': entry.buf.byteLength,
        'Cache-Control': 'public, max-age=120',
      });
      res.end(entry.buf);
    } catch {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'Album art fetch failed' }));
    }
    return;
  }

  if (req.method === 'GET' && url === '/api/cliamp/queue') {
    try {
      const data = await runCliampCall('queue.list', { offset: 0, limit: 100 });
      const rawItems = Array.isArray(data.items) ? data.items : [];
      // Expose safe display metadata only (strip local paths & provider tokens)
      const items = rawItems.map((it, idx) => ({
        index: Number.isInteger(it.index) ? it.index : idx,
        title: String(it.title || 'Untitled'),
        artist: String(it.artist || ''),
        album: String(it.album || ''),
        duration: Number(it.duration || 0),
      }));
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ items, currentIndex: cachedStatus.index, shuffle: cachedStatus.shuffle }));
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'cliamp queue unavailable', items: [] }));
    }
    return;
  }

  if (req.method === 'POST' && url === '/api/cliamp/control') {
    const guard = checkControlRequest(req);
    if (!guard.ok) {
      res.writeHead(guard.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: false, error: guard.error }));
      return;
    }
    try {
      const body = await readJsonBody(req);
      const action = String(body.action || '');
      if (action === 'toggle') {
        await runCliampCall('player.toggle');
      } else if (action === 'next') {
        await runCliampCall('player.next');
      } else if (action === 'prev') {
        await runCliampCall('player.prev');
      } else if (action === 'shuffle') {
        await runCliampCall('queue.shuffle', { enabled: !cachedStatus.shuffle });
      } else if (action === 'play') {
        const idx = Number(body.index);
        if (!Number.isInteger(idx) || idx < 0 || idx >= 500) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Invalid track index' }));
          return;
        }
        await runCliampCall('queue.play', { index: idx });
      } else {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Unsupported action' }));
        return;
      }
      // Refresh cached status right away so UI reflects new track immediately
      setTimeout(pollCliampStatus, 180);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ ok: true, action }));
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'cliamp control failed' }));
    }
    return;
  }

  if (req.method === 'GET' && url === '/api/cliamp/stream') {
    res.writeHead(200, {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive',
    });
    // Flush headers immediately so browsers/proxies open the live pipe right away.
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    clients.add(res);
    startPipeline();

    const cleanup = () => {
      clients.delete(res);
      scheduleIdleStop();
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

function shutdown() {
  for (const res of clients) {
    try { res.end(); } catch {}
  }
  clients.clear();
  stopPipeline();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const host = parseBridgeHost(process.env.CLIAMP_BRIDGE_HOST);
  const displayHost = host.includes(':') ? `[${host}]` : host;
  pollCliampStatus();
  setInterval(pollCliampStatus, STATUS_POLL_MS).unref();
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  server.listen(PORT, host, () => {
    console.log(`[cliamp-stream] listening on http://${displayHost}:${PORT} (target: ${PIPEWIRE_TARGET}${CONTROL_TOKEN ? ', token auth enabled' : ''})`);
  });
}
