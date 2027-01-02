import * as THREE from 'three';
import {
  MP_WORLD_BOUNDS,
  getQuickEmote,
  sanitizeCosmetics,
  sanitizeDuelGame,
  sanitizeDuelScore,
  sanitizeEmote,
  sanitizeHeldDrink,
  sanitizePartyEvent,
  validateDuelBet,
} from './mp_social.js';
import { findDrink } from './config.js';
import { createCosmeticsController } from './cosmetics.js';

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const NAME_STORAGE_KEY = 'pinta_mp_name';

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

const ALLOWED_SEND_EVENTS = new Set([
  'punch',
  'bubble',
  'drink',
  'jukebox',
  'wave',
  'booth_invite',
  'round_party',
  'emote',
]);

const STATE_SEND_MIN_MS = 82; // ~12 Hz throttle
const STATE_FORCE_MIN_MS = 40;
const RECONNECT_MIN_MS = 2000;
const RECONNECT_MAX_MS = 15000;
const TELEPORT_SNAP_DIST = 4.5;

function sanitizeText(raw, maxLen) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const cps = Array.from(cleaned);
  return cps.length > maxLen ? cps.slice(0, maxLen).join('').trim() : cleaned;
}

function sanitizeColor(raw, fallback = '#2ec4b6') {
  if (typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return fallback;
}

function clampFinite(raw, min, max, fallback = 0) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

function lerpAngle(a, b, alpha) {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * alpha;
}

function loadSavedName() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return sanitizeText(window.localStorage.getItem(NAME_STORAGE_KEY) || '', 18);
    }
  } catch {
    // Ignore storage access errors in private/restricted browsers
  }
  return '';
}

function saveName(name) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (name) window.localStorage.setItem(NAME_STORAGE_KEY, name);
      else window.localStorage.removeItem(NAME_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function makeNameTagSprite(name, id, color) {
  const w = 320;
  const h = 76;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  drawNameTag(ctx, w, h, name, id, color);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.18, 0.28, 1);
  sprite.position.set(0, 2.04, 0);
  sprite.renderOrder = 10;

  return { sprite, canvas, ctx, texture, material: mat, lastKey: `${name}|${id}|${color}` };
}

function drawNameTag(ctx, w, h, name, id, color) {
  ctx.clearRect(0, 0, w, h);

  const rawLabel = sanitizeText(name, 18) || `Patron #${id}`;
  const suffix = `#${id}`;
  const display = rawLabel.toUpperCase().endsWith(suffix)
    ? rawLabel.toUpperCase()
    : `${rawLabel.toUpperCase()} ${suffix}`;

  ctx.font = '700 26px system-ui, -apple-system, "Segoe UI", sans-serif';
  const textWidth = ctx.measureText(display).width;
  const pillW = Math.min(w - 16, Math.max(128, Math.ceil(textWidth + 68)));
  const pillH = 50;
  const px = (w - pillW) * 0.5;
  const py = (h - pillH) * 0.5;

  // Soft outer drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  roundRectPath(ctx, px, py, pillW, pillH, 25);
  ctx.fillStyle = 'rgba(20, 14, 11, 0.86)';
  ctx.fill();
  ctx.restore();

  // Warm brass / player-color border
  roundRectPath(ctx, px, py, pillW, pillH, 25);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = sanitizeColor(color, '#f0b429');
  ctx.stroke();

  // Colored indicator dot
  const dotX = px + 26;
  const dotY = py + pillH * 0.5;
  ctx.beginPath();
  ctx.arc(dotX, dotY, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = sanitizeColor(color, '#f0b429');
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 245, 224, 0.72)';
  ctx.stroke();

  // Name text
  ctx.fillStyle = '#fff5e1';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(display, dotX + 18, dotY + 1, pillW - 58);
}

export class MultiplayerClient {
  constructor(scene, options = {}) {
    this.scene = scene || null;
    this.options = options;
    this.url = options.url || null;
    this.playerTemplate = typeof options.playerTemplate === 'function' ? options.playerTemplate : null;

    this.eventListeners = new Set();
    if (typeof options.onEvent === 'function') this.eventListeners.add(options.onEvent);
    this.onStatusChange = typeof options.onStatusChange === 'function' ? options.onStatusChange : null;

    this.localName =
      typeof options.name === 'string' && options.name.trim()
        ? sanitizeText(options.name, 18)
        : loadSavedName();
    this.localColor = sanitizeColor(options.color, '');

    this.ws = null;
    this.connected = false;
    this.id = null;
    this.serverName = '';
    this.disposed = false;
    this.manualClose = false;
    this.reconnectTimer = null;
    this.reconnectDelay = options.reconnectMinMs || RECONNECT_MIN_MS;
    this.reconnectMinMs = options.reconnectMinMs || RECONNECT_MIN_MS;
    this.reconnectMaxMs = options.reconnectMaxMs || RECONNECT_MAX_MS;

    this.lastSendAt = 0;
    this.lastSentAnim = '';
    this.lastSentSitting = false;
    this.lastSentDancing = false;
    this.lastSentOutside = false;
    this.lastSentCosmeticsKey = '';
    this.lastSentHeldDrink = null;

    this.remotes = new Map(); // id -> remote entry
    this.rootGroup = this.scene ? new THREE.Group() : null;
    if (this.rootGroup) {
      this.rootGroup.name = 'MultiplayerPlayers';
      this.scene.add(this.rootGroup);
    }

    this._sharedGeo = null;
    this._sharedMats = null;
  }

  _ensureSharedAssets() {
    if (this._sharedGeo) return;
    this._sharedGeo = {
      thigh: new THREE.CapsuleGeometry(0.082, 0.24, 5, 10),
      shin: new THREE.CapsuleGeometry(0.072, 0.24, 5, 10),
      shoe: new THREE.BoxGeometry(0.125, 0.085, 0.25),
      torso: new THREE.CapsuleGeometry(0.2, 0.36, 6, 14),
      chestBadge: new THREE.PlaneGeometry(0.26, 0.14),
      backStrip: new THREE.PlaneGeometry(0.2, 0.06),
      hood: new THREE.SphereGeometry(0.15, 10, 8),
      arm: new THREE.CapsuleGeometry(0.06, 0.35, 5, 10),
      hand: new THREE.SphereGeometry(0.052, 8, 8),
      head: new THREE.SphereGeometry(0.142, 14, 12),
      eye: new THREE.SphereGeometry(0.017, 6, 6),
      hair: new THREE.SphereGeometry(0.146, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      pintGlass: new THREE.CylinderGeometry(0.048, 0.039, 0.148, 12),
      pintLiquid: new THREE.CylinderGeometry(0.041, 0.034, 0.118, 12),
      foam: new THREE.CylinderGeometry(0.045, 0.043, 0.026, 12),
      wineBase: new THREE.CylinderGeometry(0.036, 0.036, 0.008, 10),
      wineStem: new THREE.CylinderGeometry(0.006, 0.006, 0.075, 8),
      wineBowl: new THREE.CylinderGeometry(0.044, 0.026, 0.088, 12),
      wineLiquid: new THREE.CylinderGeometry(0.037, 0.023, 0.056, 12),
      flightBoard: new THREE.BoxGeometry(0.24, 0.018, 0.12),
      flightGlass: new THREE.CylinderGeometry(0.022, 0.018, 0.075, 10),
      flightLiquid: new THREE.CylinderGeometry(0.019, 0.015, 0.055, 10),
      waterBody: new THREE.CylinderGeometry(0.03, 0.032, 0.165, 12),
      waterLabel: new THREE.CylinderGeometry(0.0325, 0.0325, 0.046, 12),
      waterCap: new THREE.CylinderGeometry(0.018, 0.028, 0.04, 10),
      ring: new THREE.RingGeometry(0.32, 0.4, 24),
    };
    this._sharedMats = {
      skin: new THREE.MeshStandardMaterial({ color: '#efc8ad', roughness: 0.65 }),
      pants: new THREE.MeshStandardMaterial({ color: '#212630', roughness: 0.86 }),
      shoe: new THREE.MeshStandardMaterial({ color: '#1d1e22', roughness: 0.72 }),
      hair: new THREE.MeshStandardMaterial({ color: '#4c392b', roughness: 0.9 }),
      eye: new THREE.MeshBasicMaterial({ color: '#1d242d' }),
      chestPrint: new THREE.MeshStandardMaterial({ color: '#1b1715', roughness: 0.86 }),
      clearGlass: new THREE.MeshStandardMaterial({
        color: '#eef7ff',
        transparent: true,
        opacity: 0.34,
        roughness: 0.08,
        metalness: 0.12,
      }),
      wineGlass: new THREE.MeshStandardMaterial({
        color: '#e8f1fb',
        transparent: true,
        opacity: 0.36,
        roughness: 0.06,
        metalness: 0.1,
      }),
      pineBoard: new THREE.MeshStandardMaterial({ color: '#c8a66e', roughness: 0.72 }),
      flightStout: new THREE.MeshStandardMaterial({ color: '#2c1208', roughness: 0.18 }),
      flightAmber: new THREE.MeshStandardMaterial({ color: '#b95516', roughness: 0.18 }),
      flightWheat: new THREE.MeshStandardMaterial({ color: '#e2b53b', roughness: 0.18 }),
      flightLager: new THREE.MeshStandardMaterial({ color: '#f1c944', roughness: 0.18 }),
      waterGlass: new THREE.MeshStandardMaterial({
        color: '#8fd5ff',
        transparent: true,
        opacity: 0.68,
        roughness: 0.12,
        metalness: 0.06,
      }),
      waterLabel: new THREE.MeshStandardMaterial({ color: '#d8f3ff', roughness: 0.62 }),
      waterCap: new THREE.MeshStandardMaterial({ color: '#3aa6e8', roughness: 0.36 }),
    };
  }

  _buildDefaultAvatar(color) {
    this._ensureSharedAssets();
    const g = this._sharedGeo;
    const m = this._sharedMats;

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const hoodieMat = new THREE.MeshStandardMaterial({ color, roughness: 0.78 });
    const trimMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ownMats = [hoodieMat, trimMat];

    // Subtle colored ground locator ring matching radar dot
    const groundRing = new THREE.Mesh(g.ring, trimMat);
    groundRing.rotation.x = -Math.PI * 0.5;
    groundRing.position.y = 0.02;
    root.add(groundRing);

    // Legs (thigh + shin hierarchy for crisp Walk / Crawl / Sit poses)
    const leftThigh = new THREE.Group();
    leftThigh.position.set(-0.105, 0.78, 0);
    const lThighMesh = new THREE.Mesh(g.thigh, m.pants);
    lThighMesh.position.y = -0.18;
    leftThigh.add(lThighMesh);

    const leftShin = new THREE.Group();
    leftShin.position.set(0, -0.36, 0);
    const lShinMesh = new THREE.Mesh(g.shin, m.pants);
    lShinMesh.position.y = -0.18;
    leftShin.add(lShinMesh);
    const lShoe = new THREE.Mesh(g.shoe, m.shoe);
    lShoe.position.set(0, -0.38, -0.05);
    leftShin.add(lShoe);
    leftThigh.add(leftShin);
    body.add(leftThigh);

    const rightThigh = new THREE.Group();
    rightThigh.position.set(0.105, 0.78, 0);
    const rThighMesh = new THREE.Mesh(g.thigh, m.pants);
    rThighMesh.position.y = -0.18;
    rightThigh.add(rThighMesh);

    const rightShin = new THREE.Group();
    rightShin.position.set(0, -0.36, 0);
    const rShinMesh = new THREE.Mesh(g.shin, m.pants);
    rShinMesh.position.y = -0.18;
    rightShin.add(rShinMesh);
    const rShoe = new THREE.Mesh(g.shoe, m.shoe);
    rShoe.position.set(0, -0.38, -0.05);
    rightShin.add(rShoe);
    rightThigh.add(rightShin);
    body.add(rightThigh);

    // Torso (distinctive colored hoodie)
    const torso = new THREE.Mesh(g.torso, hoodieMat);
    torso.position.y = 1.13;
    torso.scale.set(1.06, 1.0, 0.7);
    body.add(torso);

    // Front graphic badge (-Z facing)
    const chestBadge = new THREE.Mesh(g.chestBadge, m.chestPrint);
    chestBadge.position.set(0, 1.19, -0.145);
    chestBadge.rotation.y = Math.PI;
    body.add(chestBadge);

    // Back pub stripe (+Z) so friends are unmistakable from behind
    const backStrip = new THREE.Mesh(g.backStrip, m.chestPrint);
    backStrip.position.set(0, 1.24, 0.142);
    body.add(backStrip);

    // Hood resting behind neck
    const hood = new THREE.Mesh(g.hood, hoodieMat);
    hood.position.set(0, 1.38, 0.095);
    hood.scale.set(1.18, 0.62, 0.72);
    body.add(hood);

    // Arms
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.265, 1.34, 0);
    const laMesh = new THREE.Mesh(g.arm, hoodieMat);
    laMesh.position.y = -0.22;
    leftArm.add(laMesh);
    const lHand = new THREE.Mesh(g.hand, m.skin);
    lHand.position.y = -0.45;
    leftArm.add(lHand);
    body.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.265, 1.34, 0);
    const raMesh = new THREE.Mesh(g.arm, hoodieMat);
    raMesh.position.y = -0.22;
    rightArm.add(raMesh);
    const rHand = new THREE.Mesh(g.hand, m.skin);
    rHand.position.y = -0.45;
    rightArm.add(rHand);

    // Held drink prop container shown when holding a drink or during Drink / HoldIdle
    const pintGroup = new THREE.Group();
    pintGroup.position.set(0, -0.47, -0.09);
    pintGroup.rotation.x = -0.5;

    const pintLiquidMat = new THREE.MeshStandardMaterial({
      color: '#8f3f12',
      roughness: 0.22,
      metalness: 0.06,
    });
    const pintFoamMat = new THREE.MeshStandardMaterial({
      color: '#f3e7cf',
      roughness: 0.92,
    });
    const wineLiquidMat = new THREE.MeshStandardMaterial({
      color: '#3d0514',
      emissive: '#3d0514',
      emissiveIntensity: 0.12,
      roughness: 0.36,
    });
    ownMats.push(pintLiquidMat, pintFoamMat, wineLiquidMat);

    // 1. Beer pint (compatible with goldenMug cosmetic trim)
    const pintVariant = new THREE.Group();
    pintVariant.name = 'RemotePintVariant';
    const pintLiquidMesh = new THREE.Mesh(g.pintLiquid, pintLiquidMat);
    pintLiquidMesh.name = 'PintLiquid';
    pintLiquidMesh.position.y = -0.012;
    const foamMesh = new THREE.Mesh(g.foam, pintFoamMat);
    foamMesh.name = 'PintFoam';
    foamMesh.position.y = 0.064;
    const cupMesh = new THREE.Mesh(g.pintGlass, m.clearGlass);
    cupMesh.name = 'PintGlass';
    pintVariant.add(pintLiquidMesh, foamMesh, cupMesh);

    // 2. Stemmed Georgian wine glass (skip goldenMug trim, matching local createWineInstance)
    const wineVariant = new THREE.Group();
    wineVariant.name = 'RemoteWineVariant';
    wineVariant.userData.skipGoldenMug = true;
    const wineBase = new THREE.Mesh(g.wineBase, m.wineGlass);
    wineBase.position.y = -0.078;
    const wineStem = new THREE.Mesh(g.wineStem, m.wineGlass);
    wineStem.position.y = -0.038;
    const wineBowl = new THREE.Mesh(g.wineBowl, m.wineGlass);
    wineBowl.position.y = 0.042;
    const wineLiquid = new THREE.Mesh(g.wineLiquid, wineLiquidMat);
    wineLiquid.position.y = 0.028;
    wineVariant.add(wineBase, wineStem, wineBowl, wineLiquid);
    wineVariant.visible = false;

    // 3. Tasting flight board + 4 glasses (goldenMug tints glasses without mug handle)
    const flightVariant = new THREE.Group();
    flightVariant.name = 'RemoteFlightVariant';
    const board = new THREE.Mesh(g.flightBoard, m.pineBoard);
    board.position.y = -0.045;
    flightVariant.add(board);
    const flightMats = [m.flightStout, m.flightAmber, m.flightWheat, m.flightLager];
    [-0.078, -0.026, 0.026, 0.078].forEach((ox, idx) => {
      const fLiquid = new THREE.Mesh(g.flightLiquid, flightMats[idx]);
      fLiquid.position.set(ox, -0.008, 0);
      flightVariant.add(fLiquid);
      const fGlass = new THREE.Mesh(g.flightGlass, m.clearGlass);
      fGlass.name = 'FlightGlass';
      fGlass.position.set(ox, 0.0, 0);
      flightVariant.add(fGlass);
    });
    flightVariant.visible = false;

    // 4. Chilled Borjomi mineral water bottle (keeps crisp aqua tint without goldenMug)
    const waterVariant = new THREE.Group();
    waterVariant.name = 'RemoteWaterVariant';
    waterVariant.userData.skipGoldenMug = true;
    const waterBody = new THREE.Mesh(g.waterBody, m.waterGlass);
    waterBody.position.y = 0.006;
    const waterLabel = new THREE.Mesh(g.waterLabel, m.waterLabel);
    waterLabel.position.y = -0.005;
    const waterCap = new THREE.Mesh(g.waterCap, m.waterCap);
    waterCap.position.y = 0.105;
    waterVariant.add(waterBody, waterLabel, waterCap);
    waterVariant.visible = false;

    pintGroup.add(pintVariant, wineVariant, flightVariant, waterVariant);
    pintGroup.visible = false;
    rightArm.add(pintGroup);
    body.add(rightArm);

    // Head facing -Z
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.56, 0);
    const head = new THREE.Mesh(g.head, m.skin);
    head.scale.set(0.92, 1.06, 0.95);
    headGroup.add(head);

    const lEye = new THREE.Mesh(g.eye, m.eye);
    lEye.position.set(-0.044, 0.02, -0.126);
    const rEye = new THREE.Mesh(g.eye, m.eye);
    rEye.position.set(0.044, 0.02, -0.126);
    headGroup.add(lEye, rEye);

    const hair = new THREE.Mesh(g.hair, m.hair);
    hair.position.set(0, 0.015, 0.01);
    headGroup.add(hair);
    body.add(headGroup);

    root.traverse((obj) => {
      if (obj.isMesh && obj !== groundRing && obj !== chestBadge && obj !== backStrip) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    return {
      root,
      parts: {
        body,
        leftThigh,
        leftShin,
        rightThigh,
        rightShin,
        leftArm,
        rightArm,
        headGroup,
        pintGroup,
        drinkVariants: {
          pint: pintVariant,
          wine: wineVariant,
          flight: flightVariant,
          water: waterVariant,
        },
        drinkMats: {
          pintLiquidMat,
          pintFoamMat,
          wineLiquidMat,
        },
      },
      hoodieMat,
      trimMat,
      ownMats,
      modelOffset: 0,
      isCustom: false,
    };
  }

  _resolveWsUrl() {
    if (this.url) return this.url;
    if (typeof window === 'undefined' || !window.location) return '';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/api/mp`;
  }

  _emitStatus() {
    if (!this.onStatusChange) return;
    try {
      this.onStatusChange(this.getStatus());
    } catch {
      // Never break multiplayer loop on UI callback error
    }
  }

  _emitEvent(evt) {
    for (const cb of this.eventListeners) {
      try {
        cb(evt);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  onRemoteEvent(cb) {
    if (typeof cb !== 'function') return () => {};
    this.eventListeners.add(cb);
    return () => this.eventListeners.delete(cb);
  }

  connect() {
    if (this.disposed) return;
    if (typeof WebSocket === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const url = this._resolveWsUrl();
    if (!url) return;

    this.manualClose = false;
    this._clearReconnect();

    let ws;
    try {
      ws = new WebSocket(url);
    } catch {
      this._scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.disposed || this.ws !== ws) {
        ws.close();
        return;
      }
      this.connected = true;
      this.reconnectDelay = this.reconnectMinMs;
      this._sendHello();
      this._emitStatus();
    });

    ws.addEventListener('message', (ev) => {
      if (this.disposed || this.ws !== ws || typeof ev.data !== 'string') return;
      this._handleMessage(ev.data);
    });

    ws.addEventListener('error', () => {
      // Silently rely on 'close' handler for backoff reconnect (no console spam)
    });

    ws.addEventListener('close', () => {
      if (this.ws === ws) this.ws = null;
      const wasConnected = this.connected;
      this.connected = false;
      if (wasConnected) {
        this._clearRemotes();
        this._emitStatus();
      }
      if (!this.disposed && !this.manualClose) {
        this._scheduleReconnect();
      }
    });
  }

  _clearReconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  _scheduleReconnect() {
    if (this.disposed || this.reconnectTimer) return;
    const wait = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectMaxMs, Math.round(this.reconnectDelay * 1.65));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, wait);
  }

  _sendJson(obj) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  _sendHello() {
    const payload = { type: 'hello' };
    if (this.localName) payload.name = this.localName;
    if (this.localColor) payload.color = this.localColor;
    this._sendJson(payload);
  }

  _handleMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'welcome') {
      this.id = msg.id;
      this.serverName = sanitizeText(msg.name, 18) || `Patron #${msg.id}`;
      if (!this.localColor) this.localColor = sanitizeColor(msg.color, '#2ec4b6');
      if (Array.isArray(msg.players)) {
        this._syncPlayers(msg.players);
      }
      this._emitStatus();
      return;
    }

    if (msg.type === 'join' && msg.player && typeof msg.player === 'object') {
      const p = msg.player;
      if (p.id !== this.id) {
        this._upsertRemote(p, true);
        this._emitStatus();
        this._emitEvent({
          kind: 'join',
          id: p.id,
          name: sanitizeText(p.name, 18) || `Patron #${p.id}`,
          color: sanitizeColor(p.color, '#f0b429'),
          x: clampFinite(p.x, MP_WORLD_BOUNDS.minX, MP_WORLD_BOUNDS.maxX, 0),
          z: clampFinite(p.z, MP_WORLD_BOUNDS.minZ, MP_WORLD_BOUNDS.maxZ, 1.5),
        });
      }
      return;
    }

    if (msg.type === 'leave') {
      const existing = this.remotes.get(msg.id);
      const leaveName = existing?.name || sanitizeText(msg.name, 18) || `Patron #${msg.id}`;
      if (existing) {
        this._removeRemote(msg.id);
        this._emitStatus();
      }
      this._emitEvent({ kind: 'leave', id: msg.id, name: leaveName });
      return;
    }

    if (msg.type === 'players' && Array.isArray(msg.players)) {
      const prevCount = this.remotes.size;
      this._syncPlayers(msg.players);
      if (this.remotes.size !== prevCount) this._emitStatus();
      return;
    }

    if (msg.type === 'event' && ALLOWED_SEND_EVENTS.has(msg.kind)) {
      const remote = this.remotes.get(msg.id);
      const evt = {
        kind: msg.kind,
        id: msg.id,
        name: sanitizeText(msg.name, 18) || remote?.name || `Patron #${msg.id}`,
        color: sanitizeColor(msg.color, remote?.color || '#f0b429'),
        x: clampFinite(msg.x, MP_WORLD_BOUNDS.minX, MP_WORLD_BOUNDS.maxX, remote?.curX ?? 0),
        z: clampFinite(msg.z, MP_WORLD_BOUNDS.minZ, MP_WORLD_BOUNDS.maxZ, remote?.curZ ?? 0),
      };
      if (msg.kind === 'emote') {
        const emoteId = sanitizeEmote(msg.emote);
        if (!emoteId) return;
        const emoteDef = getQuickEmote(emoteId);
        evt.emote = emoteId;
        evt.text = emoteDef.bubble;
        evt.anim = emoteDef.anim;
        if (remote) {
          if (emoteId === 'dance') remote.dancePulse = 3.2;
          else if (emoteId === 'toast') remote.drinkPulse = 1.4;
          else remote.wavePulse = 1.8;
        }
      } else if (msg.kind === 'round_party') {
        const party = sanitizePartyEvent(msg);
        if (!party) return;
        evt.partyKind = party.partyKind;
        if (party.text) evt.text = party.text;
        if (remote) remote.wavePulse = 1.6;
      } else {
        if (remote && msg.kind === 'punch') remote.punchPulse = 0.45;
        if (remote && msg.kind === 'drink') remote.drinkPulse = 1.0;
        if (remote && msg.kind === 'wave') remote.wavePulse = 1.3;
        if (typeof msg.text === 'string') {
          const cleanText = sanitizeText(msg.text, 80);
          if (cleanText) evt.text = cleanText;
        }
      }
      if (msg.kind === 'jukebox' && Number.isInteger(msg.trackIndex) && msg.trackIndex >= 0 && msg.trackIndex <= 3) {
        evt.trackIndex = msg.trackIndex;
      }
      this._emitEvent(evt);
      return;
    }

    if (msg.type === 'duel_invite' || msg.type === 'duel_start') {
      const game = sanitizeDuelGame(msg.game);
      const betCheck = validateDuelBet(msg.bet);
      if (!game || !betCheck.ok || !Number.isInteger(msg.duelId)) return;
      if (!Number.isInteger(msg.challengerId) || !Number.isInteger(msg.targetId)) return;
      this._emitEvent({
        kind: msg.type,
        duelId: msg.duelId,
        game,
        bet: betCheck.bet,
        challengerId: msg.challengerId,
        challengerName: sanitizeText(msg.challengerName, 18) || `Patron #${msg.challengerId}`,
        targetId: msg.targetId,
        targetName: sanitizeText(msg.targetName, 18) || `Patron #${msg.targetId}`,
        expiresAt: Number.isFinite(msg.expiresAt) ? msg.expiresAt : 0,
      });
      return;
    }

    if (msg.type === 'duel_progress' && Number.isInteger(msg.duelId)) {
      this._emitEvent({
        kind: 'duel_progress',
        duelId: msg.duelId,
        submittedById: msg.submittedById,
        submittedByName: sanitizeText(msg.submittedByName, 18) || `Patron #${msg.submittedById}`,
        waitingForId: msg.waitingForId,
      });
      return;
    }

    if (msg.type === 'duel_result' && Number.isInteger(msg.duelId)) {
      const game = sanitizeDuelGame(msg.game);
      const betCheck = validateDuelBet(msg.bet);
      if (!game || !betCheck.ok) return;
      const isDraw = msg.isDraw === true || msg.winnerId === null;
      this._emitEvent({
        kind: 'duel_result',
        duelId: msg.duelId,
        game,
        bet: betCheck.bet,
        challengerId: msg.challengerId,
        challengerName: sanitizeText(msg.challengerName, 18) || `Patron #${msg.challengerId}`,
        targetId: msg.targetId,
        targetName: sanitizeText(msg.targetName, 18) || `Patron #${msg.targetId}`,
        scores: msg.scores && typeof msg.scores === 'object' ? msg.scores : {},
        winnerId: isDraw ? null : msg.winnerId,
        winnerName: isDraw ? null : sanitizeText(msg.winnerName, 18) || `Patron #${msg.winnerId}`,
        isDraw,
      });
      return;
    }

    if (msg.type === 'duel_declined' || msg.type === 'duel_cancelled') {
      if (!Number.isInteger(msg.duelId)) return;
      this._emitEvent({
        kind: msg.type,
        duelId: msg.duelId,
        reason: sanitizeText(msg.reason, 24) || msg.type,
        byId: msg.byId,
        byName: sanitizeText(msg.byName, 18) || '',
      });
      return;
    }

    if (msg.type === 'duel_error') {
      this._emitEvent({
        kind: 'duel_error',
        duelId: Number.isInteger(msg.duelId) ? msg.duelId : null,
        code: sanitizeText(msg.code, 24) || 'error',
        error: sanitizeText(msg.error, 80) || 'Duel request failed.',
      });
    }
  }

  _syncPlayers(list) {
    const seen = new Set();
    for (const p of list) {
      if (!p || typeof p !== 'object' || !Number.isFinite(p.id)) continue;
      if (p.id === this.id) {
        if (p.name) this.serverName = sanitizeText(p.name, 18) || this.serverName;
        continue;
      }
      seen.add(p.id);
      this._upsertRemote(p, false);
    }
    for (const id of Array.from(this.remotes.keys())) {
      if (!seen.has(id)) this._removeRemote(id);
    }
  }

  _applyRemoteVisuals(entry) {
    entry.cosmeticsCtrl?.applyEquipped(entry.cosmetics);
    const dv = entry.avatar?.parts?.drinkVariants;
    const dm = entry.avatar?.parts?.drinkMats;
    if (!dv || !dm) return;

    const spec = entry.heldDrink ? findDrink(entry.heldDrink) : null;
    const isFlight = entry.heldDrink === 'flight';
    const isWine = Boolean(spec?.isWine);
    const isWater = Boolean(spec?.isWater);
    const isPint = !isFlight && !isWine && !isWater;

    dv.pint.visible = isPint;
    dv.wine.visible = isWine;
    dv.flight.visible = isFlight;
    dv.water.visible = isWater;

    if (isPint) {
      dm.pintLiquidMat.color.set(spec?.liquidColor || '#8f3f12');
      dm.pintFoamMat.color.set(spec?.foamColor || '#f3e7cf');
    } else if (isWine) {
      dm.wineLiquidMat.color.set(spec.liquidColor);
      dm.wineLiquidMat.emissive.set(spec.liquidColor);
      dv.wine.scale.setScalar(spec.glassScale ?? 1);
    }

    entry.cosmeticsCtrl?.syncHeldDrink(dv.pint, false);
    entry.cosmeticsCtrl?.syncHeldDrink(dv.flight, true);
  }

  _upsertRemote(p, snap = false) {
    const id = p.id;
    const name = sanitizeText(p.name, 18) || `Patron #${id}`;
    const color = sanitizeColor(p.color, '#2ec4b6');
    const x = clampFinite(p.x, MP_WORLD_BOUNDS.minX, MP_WORLD_BOUNDS.maxX, 0);
    const y = clampFinite(p.y, MP_WORLD_BOUNDS.minY, MP_WORLD_BOUNDS.maxY, 0);
    const z = clampFinite(p.z, MP_WORLD_BOUNDS.minZ, MP_WORLD_BOUNDS.maxZ, 1.5);
    const yaw = typeof p.yaw === 'number' && Number.isFinite(p.yaw) ? p.yaw : 0;
    const anim = typeof p.anim === 'string' && ALLOWED_ANIMS.has(p.anim) ? p.anim : 'Idle';
    const buzz = clampFinite(p.buzz, 0, 100, 0);
    const sitting = p.sitting === true;
    const dancing = p.dancing === true;
    const outside = p.outside === true;
    const cosmetics = sanitizeCosmetics(p.cosmetics);
    const cosmeticsKey = cosmetics.join(',');
    const heldDrink = sanitizeHeldDrink(p.heldDrink);

    let entry = this.remotes.get(id);
    if (!entry) {
      let avatar = null;
      let tag = null;
      let cosmeticsCtrl = null;
      if (this.rootGroup) {
        if (this.playerTemplate) {
          try {
            const custom = this.playerTemplate({ id, name, color });
            if (custom && custom.root) {
              avatar = {
                root: custom.root,
                parts: custom.parts || null,
                hoodieMat: custom.hoodieMat || null,
                trimMat: custom.trimMat || null,
                ownMats: custom.ownMats || [],
                modelOffset: typeof custom.modelOffset === 'number' ? custom.modelOffset : 0,
                isCustom: true,
              };
            }
          } catch {
            avatar = null;
          }
        }
        if (!avatar) avatar = this._buildDefaultAvatar(color);
        cosmeticsCtrl = createCosmeticsController(avatar);
        tag = makeNameTagSprite(name, id, color);
        avatar.root.add(tag.sprite);
        avatar.root.position.set(x, y, z);
        avatar.root.rotation.y = yaw + avatar.modelOffset;
        this.rootGroup.add(avatar.root);
      }

      entry = {
        id,
        name,
        color,
        curX: x,
        curY: y,
        curZ: z,
        curYaw: yaw,
        targetX: x,
        targetY: y,
        targetZ: z,
        targetYaw: yaw,
        anim,
        buzz,
        sitting,
        dancing,
        outside,
        cosmetics,
        cosmeticsKey,
        heldDrink,
        cosmeticsCtrl,
        phase: (id * 1.37) % (Math.PI * 2),
        punchPulse: 0,
        drinkPulse: 0,
        wavePulse: 0,
        dancePulse: 0,
        avatar,
        tag,
      };
      this._applyRemoteVisuals(entry);
      this.remotes.set(id, entry);
      return;
    }

    const teleportDist = Math.hypot(x - entry.curX, z - entry.curZ);
    entry.targetX = x;
    entry.targetY = y;
    entry.targetZ = z;
    entry.targetYaw = yaw;
    if (snap || teleportDist > TELEPORT_SNAP_DIST) {
      entry.curX = x;
      entry.curY = y;
      entry.curZ = z;
      entry.curYaw = yaw;
    }

    entry.anim = anim;
    entry.buzz = buzz;
    entry.sitting = sitting;
    entry.dancing = dancing;
    entry.outside = outside;

    if (cosmeticsKey !== entry.cosmeticsKey || heldDrink !== entry.heldDrink) {
      entry.cosmetics = cosmetics;
      entry.cosmeticsKey = cosmeticsKey;
      entry.heldDrink = heldDrink;
      this._applyRemoteVisuals(entry);
    }

    if (name !== entry.name || color !== entry.color) {
      entry.name = name;
      entry.color = color;
      if (entry.avatar?.hoodieMat) entry.avatar.hoodieMat.color.set(color);
      if (entry.avatar?.trimMat) entry.avatar.trimMat.color.set(color);
      if (entry.tag) {
        const nextKey = `${name}|${id}|${color}`;
        if (nextKey !== entry.tag.lastKey) {
          drawNameTag(entry.tag.ctx, entry.tag.canvas.width, entry.tag.canvas.height, name, id, color);
          entry.tag.texture.needsUpdate = true;
          entry.tag.lastKey = nextKey;
        }
      }
    }
  }

  _removeRemote(id) {
    const entry = this.remotes.get(id);
    if (!entry) return;
    this.remotes.delete(id);
    if (entry.cosmeticsCtrl) {
      entry.cosmeticsCtrl.applyEquipped([]);
      const dv = entry.avatar?.parts?.drinkVariants;
      if (dv?.pint) entry.cosmeticsCtrl.syncHeldDrink(dv.pint, false);
      if (dv?.flight) entry.cosmeticsCtrl.syncHeldDrink(dv.flight, true);
      entry.cosmeticsCtrl.dispose();
      entry.cosmeticsCtrl = null;
    }
    if (entry.avatar?.root && this.rootGroup) {
      this.rootGroup.remove(entry.avatar.root);
    }
    if (entry.avatar?.ownMats) {
      for (const mat of entry.avatar.ownMats) mat?.dispose?.();
    }
    if (entry.tag) {
      entry.tag.texture.dispose();
      entry.tag.material.dispose();
    }
  }

  _clearRemotes() {
    for (const id of Array.from(this.remotes.keys())) {
      this._removeRemote(id);
    }
  }

  setLocalName(name) {
    const cleaned = sanitizeText(name, 18);
    this.localName = cleaned;
    saveName(cleaned);
    if (this.connected) {
      this._sendHello();
    }
    this._emitStatus();
    return this.getLocalName();
  }

  getLocalName() {
    return this.localName || this.serverName || (this.id ? `Patron #${this.id}` : 'Guest');
  }

  getStatus() {
    return {
      connected: this.connected,
      count: this.connected ? this.remotes.size + 1 : 0,
      id: this.id,
      name: this.getLocalName(),
    };
  }

  sendState(state) {
    if (!this.connected || !state || typeof state !== 'object') return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const anim = typeof state.anim === 'string' && ALLOWED_ANIMS.has(state.anim) ? state.anim : 'Idle';
    const sitting = state.sitting === true;
    const dancing = state.dancing === true;
    const outside = state.outside === true;
    const cosmetics = sanitizeCosmetics(state.cosmetics);
    const cosmeticsKey = cosmetics.join(',');
    const heldDrink = sanitizeHeldDrink(state.heldDrink);
    const importantChange =
      anim !== this.lastSentAnim ||
      sitting !== this.lastSentSitting ||
      dancing !== this.lastSentDancing ||
      outside !== this.lastSentOutside ||
      cosmeticsKey !== this.lastSentCosmeticsKey ||
      heldDrink !== this.lastSentHeldDrink;

    const minWait = importantChange ? STATE_FORCE_MIN_MS : STATE_SEND_MIN_MS;
    if (now - this.lastSendAt < minWait) return false;

    this.lastSendAt = now;
    this.lastSentAnim = anim;
    this.lastSentSitting = sitting;
    this.lastSentDancing = dancing;
    this.lastSentOutside = outside;
    this.lastSentCosmeticsKey = cosmeticsKey;
    this.lastSentHeldDrink = heldDrink;

    return this._sendJson({
      type: 'state',
      x: clampFinite(state.x, MP_WORLD_BOUNDS.minX, MP_WORLD_BOUNDS.maxX, 0),
      y: clampFinite(state.y, MP_WORLD_BOUNDS.minY, MP_WORLD_BOUNDS.maxY, 0),
      z: clampFinite(state.z, MP_WORLD_BOUNDS.minZ, MP_WORLD_BOUNDS.maxZ, 1.5),
      yaw: typeof state.yaw === 'number' && Number.isFinite(state.yaw) ? state.yaw : 0,
      anim,
      buzz: clampFinite(state.buzz, 0, 100, 0),
      sitting,
      dancing,
      outside,
      cosmetics,
      heldDrink,
    });
  }

  sendEvent(kind, payload = {}) {
    if (!this.connected || !ALLOWED_SEND_EVENTS.has(kind)) return false;
    const msg = { type: 'event', kind };
    if (payload && typeof payload === 'object') {
      if (typeof payload.text === 'string') {
        const cleanText = sanitizeText(payload.text, 80);
        if (cleanText) msg.text = cleanText;
      }
      if (kind === 'jukebox') {
        if (
          typeof payload.trackIndex !== 'number' ||
          !Number.isInteger(payload.trackIndex) ||
          payload.trackIndex < 0 ||
          payload.trackIndex > 3
        ) {
          return false;
        }
        msg.trackIndex = payload.trackIndex;
      }
      if (kind === 'emote') {
        const emoteId = sanitizeEmote(payload.emote);
        if (!emoteId) return false;
        msg.emote = emoteId;
      }
      if (kind === 'round_party') {
        const party = sanitizePartyEvent(payload);
        if (!party) return false;
        msg.partyKind = party.partyKind;
      }
      if (typeof payload.x === 'number' && Number.isFinite(payload.x)) {
        msg.x = clampFinite(payload.x, MP_WORLD_BOUNDS.minX, MP_WORLD_BOUNDS.maxX, 0);
      }
      if (typeof payload.z === 'number' && Number.isFinite(payload.z)) {
        msg.z = clampFinite(payload.z, MP_WORLD_BOUNDS.minZ, MP_WORLD_BOUNDS.maxZ, 1.5);
      }
    }
    if (kind === 'bubble' && !msg.text) return false;
    return this._sendJson(msg);
  }

  sendRoundParty(partyKind = 'round', payload = {}) {
    const party = sanitizePartyEvent({ partyKind, text: payload?.text });
    if (!party) return false;
    return this.sendEvent('round_party', {
      partyKind: party.partyKind,
      text: party.text,
      x: payload?.x,
      z: payload?.z,
    });
  }

  sendEmote(emoteId, payload = {}) {
    const clean = sanitizeEmote(emoteId);
    if (!clean) return false;
    return this.sendEvent('emote', {
      emote: clean,
      x: payload?.x,
      z: payload?.z,
    });
  }

  sendDuelInvite(targetId, game, bet) {
    if (!this.connected) return false;
    const cleanGame = sanitizeDuelGame(game);
    const betCheck = validateDuelBet(bet);
    if (!cleanGame || !betCheck.ok || !Number.isInteger(targetId) || targetId === this.id) {
      return false;
    }
    return this._sendJson({
      type: 'duel_invite',
      targetId,
      game: cleanGame,
      bet: betCheck.bet,
    });
  }

  sendDuelRespond(duelId, accept) {
    if (!this.connected || !Number.isInteger(duelId)) return false;
    return this._sendJson({
      type: 'duel_respond',
      duelId,
      accept: accept === true,
    });
  }

  sendDuelScore(duelId, game, score) {
    if (!this.connected || !Number.isInteger(duelId)) return false;
    const cleanScore = sanitizeDuelScore(game, score);
    if (cleanScore === null) return false;
    return this._sendJson({
      type: 'duel_score',
      duelId,
      score: cleanScore,
    });
  }

  sendDuelCancel(duelId) {
    if (!this.connected || !Number.isInteger(duelId)) return false;
    return this._sendJson({
      type: 'duel_cancel',
      duelId,
    });
  }

  getRemotePlayers() {
    const out = [];
    for (const r of this.remotes.values()) {
      out.push({
        id: r.id,
        name: r.name,
        color: r.color,
        x: r.curX,
        y: r.curY,
        z: r.curZ,
        anim: r.anim,
        dancing: r.dancing,
        cosmetics: [...r.cosmetics],
        heldDrink: r.heldDrink,
      });
    }
    return out;
  }

  update(dt, t = 0) {
    const safeDt = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0));
    const smooth = 1 - Math.exp(-12 * safeDt);
    const poseSmooth = 1 - Math.exp(-14 * safeDt);

    for (const r of this.remotes.values()) {
      r.curX += (r.targetX - r.curX) * smooth;
      r.curY += (r.targetY - r.curY) * smooth;
      r.curZ += (r.targetZ - r.curZ) * smooth;
      r.curYaw = lerpAngle(r.curYaw, r.targetYaw, smooth);

      if (r.punchPulse > 0) r.punchPulse = Math.max(0, r.punchPulse - safeDt);
      if (r.drinkPulse > 0) r.drinkPulse = Math.max(0, r.drinkPulse - safeDt);
      if (r.wavePulse > 0) r.wavePulse = Math.max(0, r.wavePulse - safeDt);
      if (r.dancePulse > 0) r.dancePulse = Math.max(0, r.dancePulse - safeDt);

      if (!r.avatar?.root) continue;
      r.avatar.root.position.set(r.curX, r.curY, r.curZ);
      r.avatar.root.rotation.y = r.curYaw + (r.avatar.modelOffset || 0);

      let activeAnim = r.anim;
      if (r.punchPulse > 0.02) activeAnim = 'Punch';
      else if ((r.dancing && !r.sitting) || r.dancePulse > 0.02) activeAnim = 'Dance';
      else if (r.wavePulse > 0.02) activeAnim = 'Wave';
      else if (r.drinkPulse > 0.02 && activeAnim !== 'Sit' && activeAnim !== 'Crawl') {
        activeAnim = 'Drink';
      }

      if (r.tag) {
        const targetTagY = activeAnim === 'Crawl' ? 0.98 : r.sitting || activeAnim === 'Sit' ? 1.56 : 2.04;
        r.tag.sprite.position.y += (targetTagY - r.tag.sprite.position.y) * poseSmooth;
      }

      if (!r.avatar.parts || r.avatar.isCustom) continue;
      this._applyProceduralPose(r, activeAnim, t + r.phase, poseSmooth);
    }
  }

  _applyProceduralPose(r, anim, t, a) {
    const p = r.avatar.parts;
    // Default standing targets (right-hand rule around +X, avatar faces -Z):
    //   +rotation.x swings a downward limb forward toward -Z
    //   -rotation.x pitches upward torso forward face-down toward -Z
    let bodyY = Math.sin(t * 2.2) * 0.014;
    let bodyRotX = 0;
    let bodyRotY = 0;
    let bodyRotZ = 0;

    let ltX = 0;
    let lsX = 0;
    let rtX = 0;
    let rsX = 0;

    let laX = 0.04;
    let laZ = -0.06;
    let raX = 0.04;
    let raZ = 0.06;

    let headX = 0;
    let headY = 0;
    let headZ = 0;
    let showPint = Boolean(r.heldDrink) && anim !== 'Crawl' && anim !== 'Punch' && anim !== 'Block';

    const isCrawl = anim === 'Crawl';
    const isSit = anim === 'Sit' || r.sitting;

    if (isCrawl) {
      // Hands-and-knees low crawl facing -Z forward (total angles = bodyRotX + limbRotX)
      bodyY = 0.28 + Math.abs(Math.sin(t * 4.8)) * 0.022;
      bodyRotX = -1.32;
      bodyRotZ = Math.sin(t * 4.8) * 0.08;
      headX = 1.05;
      headY = Math.sin(t * 2.4) * 0.14;
      const moveAmt = Math.hypot(r.targetX - r.curX, r.targetZ - r.curZ) > 0.01 ? 1.0 : 0.14;
      const cycle = Math.sin(t * 5.6) * moveAmt;
      // Arms reach down from shoulders to floor (~0.03 total)
      laX = 1.35 + cycle * 0.38;
      raX = 1.35 - cycle * 0.38;
      laZ = -0.08;
      raZ = 0.08;
      // Thighs straight down from hips to knees (~0 total), shins flat back along floor (~-1.4 total)
      ltX = 1.28 - cycle * 0.22;
      rtX = 1.28 + cycle * 0.22;
      lsX = -1.38;
      rsX = -1.38;
    } else if (isSit) {
      // Seated cleanly with thighs forward horizontal (-Z) and shins vertical down
      bodyY = -0.34 + Math.sin(t * 2.0) * 0.008;
      ltX = 1.48;
      rtX = 1.48;
      lsX = -1.48;
      rsX = -1.48;
      laX = 0.68;
      laZ = -0.14;
      raX = 0.68;
      raZ = 0.14;
      headY = Math.sin(t * 0.9) * 0.12;
      if (r.drinkPulse > 0.02 || anim === 'Drink') {
        raX = 2.05;
        raZ = -0.12;
        headX = 0.25;
        showPint = true;
      } else if (anim === 'HoldIdle') {
        raX = 1.1;
        showPint = true;
      }
    } else if (anim === 'Walk' || anim === 'Stagger') {
      const speed = anim === 'Stagger' ? 5.6 : 8.5;
      const amp = anim === 'Stagger' ? 0.56 : 0.46;
      const swing = Math.sin(t * speed);
      ltX = swing * amp;
      rtX = -swing * amp;
      lsX = Math.min(0, -swing * 0.28 - 0.12);
      rsX = Math.min(0, swing * 0.28 - 0.12);
      laX = -swing * amp * 0.72;
      raX = swing * amp * 0.72;
      bodyY = Math.abs(Math.cos(t * speed)) * 0.032;
      if (anim === 'Stagger') {
        bodyRotZ = Math.sin(t * 2.8) * 0.15;
        headZ = Math.cos(t * 2.2) * 0.12;
      }
    } else if (anim === 'Punch') {
      const k = r.punchPulse > 0 ? Math.sin(Math.min(1, r.punchPulse / 0.45) * Math.PI) : 0.85;
      bodyRotY = 0.44 * k;
      bodyRotX = -0.12 * k;
      raX = 0.45 + 1.18 * k;
      raZ = -0.16;
      laX = 1.2;
      laZ = 0.24;
      ltX = 0.22;
      rtX = -0.22;
    } else if (anim === 'Drink') {
      raX = 2.08;
      raZ = -0.12;
      headX = 0.28;
      showPint = true;
    } else if (anim === 'HoldIdle') {
      raX = 1.05;
      raZ = -0.05;
      showPint = true;
    } else if (anim === 'Wave') {
      raX = 2.55;
      raZ = 0.28 + Math.sin(t * 10.5) * 0.34;
      headZ = -0.08;
    } else if (anim === 'Dance') {
      bodyY = Math.abs(Math.sin(t * 7.8)) * 0.085;
      bodyRotZ = Math.sin(t * 3.9) * 0.14;
      bodyRotY = Math.sin(t * 3.9 + 0.6) * 0.25;
      laX = 2.25 + Math.sin(t * 7.8) * 0.32;
      laZ = -0.35 + Math.cos(t * 7.8) * 0.25;
      raX = 2.25 - Math.sin(t * 7.8) * 0.32;
      raZ = 0.35 - Math.cos(t * 7.8) * 0.25;
      ltX = Math.sin(t * 7.8) * 0.18;
      rtX = -Math.sin(t * 7.8) * 0.18;
      headZ = -bodyRotZ * 0.6;
    } else if (anim === 'Block') {
      bodyY = -0.06;
      bodyRotX = -0.12;
      laX = 1.48;
      laZ = 0.32;
      raX = 1.48;
      raZ = -0.32;
      ltX = 0.2;
      rtX = -0.2;
      lsX = -0.22;
      rsX = -0.22;
    }

    p.body.position.y += (bodyY - p.body.position.y) * a;
    p.body.rotation.x += (bodyRotX - p.body.rotation.x) * a;
    p.body.rotation.y += (bodyRotY - p.body.rotation.y) * a;
    p.body.rotation.z += (bodyRotZ - p.body.rotation.z) * a;

    p.leftThigh.rotation.x += (ltX - p.leftThigh.rotation.x) * a;
    p.leftShin.rotation.x += (lsX - p.leftShin.rotation.x) * a;
    p.rightThigh.rotation.x += (rtX - p.rightThigh.rotation.x) * a;
    p.rightShin.rotation.x += (rsX - p.rightShin.rotation.x) * a;

    p.leftArm.rotation.x += (laX - p.leftArm.rotation.x) * a;
    p.leftArm.rotation.z += (laZ - p.leftArm.rotation.z) * a;
    p.rightArm.rotation.x += (raX - p.rightArm.rotation.x) * a;
    p.rightArm.rotation.z += (raZ - p.rightArm.rotation.z) * a;

    p.headGroup.rotation.x += (headX - p.headGroup.rotation.x) * a;
    p.headGroup.rotation.y += (headY - p.headGroup.rotation.y) * a;
    p.headGroup.rotation.z += (headZ - p.headGroup.rotation.z) * a;

    if (p.pintGroup) p.pintGroup.visible = showPint;
  }

  dispose() {
    this.disposed = true;
    this.manualClose = true;
    this._clearReconnect();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Disposed');
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.connected = false;
    this._clearRemotes();
    if (this.rootGroup && this.scene) {
      this.scene.remove(this.rootGroup);
    }
    if (this._sharedGeo) {
      for (const geo of Object.values(this._sharedGeo)) geo.dispose();
      this._sharedGeo = null;
    }
    if (this._sharedMats) {
      for (const mat of Object.values(this._sharedMats)) mat.dispose();
      this._sharedMats = null;
    }
    this.eventListeners.clear();
  }
}
