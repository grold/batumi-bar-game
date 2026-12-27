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
import { spawn, execFile } from 'node:child_process';

const HOST = '127.0.0.1';
const PORT = Number(process.env.CLIAMP_BRIDGE_PORT || 5174);
const PIPEWIRE_TARGET = process.env.CLIAMP_PW_TARGET || 'alsa_playback.cliamp';
const STATUS_POLL_MS = 2000;
const IDLE_STOP_MS = 5000;

let cachedStatus = {
  online: false,
  state: 'offline',
  title: '',
  artist: '',
  album: '',
  position: 0,
  duration: 0,
};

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
      cachedStatus = { online: false, state: 'offline', title: '', artist: '', album: '', position: 0, duration: 0 };
      return;
    }
    try {
      const data = JSON.parse(stdout);
      const track = data.track || data.queue?.current || {};
      const player = data.player || {};
      cachedStatus = {
        online: true,
        state: String(player.state || 'stopped'),
        title: String(track.title || ''),
        artist: String(track.artist || ''),
        album: String(track.album || ''),
        position: Number(player.position || 0),
        duration: Number(player.duration || track.duration || 0),
      };
    } catch {
      cachedStatus = { online: false, state: 'offline', title: '', artist: '', album: '', position: 0, duration: 0 };
    }
  });
}

pollCliampStatus();
setInterval(pollCliampStatus, STATUS_POLL_MS).unref();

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

const server = http.createServer((req, res) => {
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

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, HOST, () => {
  console.log(`[cliamp-stream] listening on http://${HOST}:${PORT} (target: ${PIPEWIRE_TARGET})`);
});
