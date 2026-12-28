import * as THREE from 'three';

const FONT_STACK = '"Noto Sans", "Noto Sans Georgian", "DejaVu Sans", "Liberation Sans", system-ui, sans-serif';

const TV_WIDTH = 640;
const TV_HEIGHT = 360;
const MARQUEE_WIDTH = 512;
const MARQUEE_HEIGHT = 192;

const TV_DRAW_INTERVAL_ACTIVE = 1 / 12; // ~12 fps when playing
const TV_DRAW_INTERVAL_IDLE = 1 / 3;    // ~3 fps when paused/offline

const DEFAULT_ACCENT = { r: 255, g: 164, b: 64 };   // warm pub amber
const PAUSED_ACCENT = { r: 245, g: 178, b: 78 };    // muted amber
const LOCAL_ACCENT = { r: 58, g: 214, b: 210 };     // Batumi teal
const OFFLINE_ACCENT = { r: 214, g: 108, b: 92 };   // muted coral-amber

const TICKER_TEXT =
  'BATUMI +18°C  •  DINAMO BATUMI 2–1  •  ПИНТА ТЁМНОЕ 12₾  •  FLIGHT (4) 32₾  •  გაუმარჯოს!  •  CLIAMP LIVE JUKEBOX  •  ';

const FAILED_ART_CACHE_MAX = 32;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function rgbStr(c, a = 1) {
  const r = Math.round(clamp(c.r, 0, 255));
  const g = Math.round(clamp(c.g, 0, 255));
  const b = Math.round(clamp(c.b, 0, 255));
  return a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
}

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function formatClock() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ell = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) * 0.5);
    if (ctx.measureText(text.slice(0, mid) + ell).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return text.slice(0, Math.max(0, lo)).trimEnd() + ell;
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 2) {
  const cleaned = String(text || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return [];
  if (maxLines <= 1) return [truncateText(ctx, cleaned, maxWidth)];

  const words = cleaned.split(' ');
  const lines = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) {
      lines.push(current);
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(' ');
        lines.push(truncateText(ctx, rest, maxWidth));
        return lines;
      }
      current = word;
      if (ctx.measureText(current).width > maxWidth) {
        // Hard-break an extra-long single token cleanly
        let cut = current.length - 1;
        while (cut > 1 && ctx.measureText(current.slice(0, cut)).width > maxWidth) {
          cut--;
        }
        lines.push(current.slice(0, cut));
        if (lines.length === maxLines) {
          lines[maxLines - 1] = truncateText(ctx, current, maxWidth);
          return lines;
        }
        current = current.slice(cut);
      }
    } else {
      let cut = word.length - 1;
      while (cut > 1 && ctx.measureText(word.slice(0, cut)).width > maxWidth) {
        cut--;
      }
      lines.push(word.slice(0, cut));
      const remainder = [word.slice(cut), ...words.slice(i + 1)].join(' ').trim();
      if (lines.length === maxLines - 1) {
        if (remainder) lines.push(truncateText(ctx, remainder, maxWidth));
        return lines;
      }
      current = remainder;
      break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(truncateText(ctx, current, maxWidth));
  }
  return lines;
}

function drawImageCover(ctx, img, x, y, size) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const side = Math.min(iw, ih);
  const sx = (iw - side) * 0.5;
  const sy = (ih - side) * 0.5;
  ctx.drawImage(img, sx, sy, side, side, x, y, size, size);
}

function drawVinylFallback(ctx, cx, cy, radius, spinAngle, accent, isPlaying, compact = false) {
  // Sleeve card backdrop
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle drop shadow ring
  ctx.beginPath();
  ctx.arc(0, 2, radius * 1.03, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.fill();

  // Outer vinyl body
  ctx.rotate(spinAngle);
  const discGrad = ctx.createRadialGradient(0, 0, radius * 0.16, 0, 0, radius);
  discGrad.addColorStop(0, '#121318');
  discGrad.addColorStop(0.55, '#1b1d24');
  discGrad.addColorStop(0.76, '#101217');
  discGrad.addColorStop(1, '#090a0e');
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = discGrad;
  ctx.fill();

  // Spinning concentric grooves
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = compact ? 1.0 : 1.15;
  const ringStep = compact ? 6.5 : 8.2;
  for (let r = radius * 0.44; r < radius * 0.94; r += ringStep) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Glossy specular diagonal sheen wedges (rotate with vinyl slightly for alive feel)
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, radius * 0.96, -0.55, -0.05);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, radius * 0.96, Math.PI - 0.55, Math.PI - 0.05);
  ctx.closePath();
  ctx.fill();

  // Outer rim edge
  ctx.strokeStyle = rgbStr(accent, 0.35);
  ctx.lineWidth = compact ? 1.4 : 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.985, 0, Math.PI * 2);
  ctx.stroke();

  // Center Batumi label
  const lblR = radius * 0.38;
  const lblGrad = ctx.createRadialGradient(-lblR * 0.25, -lblR * 0.25, 2, 0, 0, lblR);
  lblGrad.addColorStop(0, rgbStr({ r: Math.min(255, accent.r + 36), g: Math.min(255, accent.g + 30), b: Math.min(255, accent.b + 24) }));
  lblGrad.addColorStop(1, rgbStr({ r: accent.r * 0.62, g: accent.g * 0.62, b: accent.b * 0.62 }));
  ctx.beginPath();
  ctx.arc(0, 0, lblR, 0, Math.PI * 2);
  ctx.fillStyle = lblGrad;
  ctx.fill();

  // Inner label ring
  ctx.strokeStyle = 'rgba(15,12,10,0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, lblR * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp label text
  ctx.fillStyle = '#120e0b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(lblR * 0.36)}px ${FONT_STACK}`;
  ctx.fillText('ПИНТА', 0, -lblR * 0.32);
  ctx.font = `700 ${Math.round(lblR * 0.24)}px ${FONT_STACK}`;
  ctx.fillText('ბათუმი', 0, lblR * 0.36);

  // Spindle hole
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(3, radius * 0.065), 0, Math.PI * 2);
  ctx.fillStyle = '#0d0f14';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();

  // Stationary tonearm overlay for TV view
  if (!compact) {
    ctx.save();
    ctx.translate(cx + radius * 0.82, cy - radius * 0.82);
    ctx.rotate(isPlaying ? 0.44 : 0.08);
    ctx.fillStyle = '#c8c0b0';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d8d2c6';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, radius * 0.86);
    ctx.lineTo(-14, radius * 0.98);
    ctx.stroke();
    ctx.fillStyle = rgbStr(accent, 0.95);
    ctx.fillRect(-19, radius * 0.96, 10, 14);
    ctx.restore();
  }
}

function sampleDominantColor(img) {
  try {
    const sampleCanvas = createCanvas(8, 8);
    const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!sctx) return DEFAULT_ACCENT;
    sctx.drawImage(img, 0, 0, 8, 8);
    const { data } = sctx.getImageData(0, 0, 8, 8);

    let sr = 0;
    let sg = 0;
    let sb = 0;
    let weightSum = 0;
    let fallbackR = 0;
    let fallbackG = 0;
    let fallbackB = 0;
    let count = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 100) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      fallbackR += r;
      fallbackG += g;
      fallbackB += b;
      count++;

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      const sat = max === 0 ? 0 : (max - min) / max;

      // Favor saturated mid-tone pixels for a vibrant pub marquee rim glow
      if (lum > 0.12 && lum < 0.92) {
        const w = 0.2 + sat * sat * 2.8;
        sr += r * w;
        sg += g * w;
        sb += b * w;
        weightSum += w;
      }
    }

    let r;
    let g;
    let b;
    if (weightSum > 0.01) {
      r = sr / weightSum;
      g = sg / weightSum;
      b = sb / weightSum;
    } else if (count > 0) {
      r = fallbackR / count;
      g = fallbackG / count;
      b = fallbackB / count;
    } else {
      return DEFAULT_ACCENT;
    }

    // Lift dark colors slightly so the backlit halo stays luminous inside the warm pub
    const maxC = Math.max(r, g, b, 1);
    const boost = maxC < 155 ? 195 / maxC : maxC < 210 ? 220 / maxC : 1.0;
    r = clamp(r * boost, 55, 255);
    g = clamp(g * boost, 55, 255);
    b = clamp(b * boost, 55, 255);

    return { r, g, b };
  } catch {
    return DEFAULT_ACCENT;
  }
}

function makeRoundedRectShape(w, h, r) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rr = Math.min(r, hw, hh);
  const s = new THREE.Shape();
  s.moveTo(-hw + rr, -hh);
  s.lineTo(hw - rr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rr);
  s.lineTo(hw, hh - rr);
  s.quadraticCurveTo(hw, hh, hw - rr, hh);
  s.lineTo(-hw + rr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rr);
  s.lineTo(-hw, -hh + rr);
  s.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
  return s;
}

function makeRoundedRectHole(w, h, r) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rr = Math.min(r, hw, hh);
  const p = new THREE.Path();
  p.moveTo(-hw + rr, -hh);
  p.lineTo(hw - rr, -hh);
  p.quadraticCurveTo(hw, -hh, hw, -hh + rr);
  p.lineTo(hw, hh - rr);
  p.quadraticCurveTo(hw, hh, hw - rr, hh);
  p.lineTo(-hw + rr, hh);
  p.quadraticCurveTo(-hw, hh, -hw, hh - rr);
  p.lineTo(-hw, -hh + rr);
  p.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
  return p;
}

function createGlowTexture() {
  const canvas = createCanvas(128, 64);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 64);
    ctx.save();
    ctx.scale(1, 0.5);
    const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.68)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.28)');
    grad.addColorStop(0.78, 'rgba(255,255,255,0.06)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function findTvScreenMatch(barRoot) {
  if (!barRoot || typeof barRoot.traverse !== 'function') return null;

  let nameMatch = null;
  let matMatch = null;

  barRoot.traverse((obj) => {
    if (!obj || !obj.isMesh || !obj.material) return;
    if (/tv.*screen|screen.*tv|tv_screen/i.test(obj.name || '')) {
      if (!nameMatch) nameMatch = { mesh: obj, matIndex: -1 };
      return;
    }
    if (matMatch) return;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m) continue;
      if (
        /tv.*screen|mat_tv/i.test(m.name || '') ||
        /tv_screen/i.test(m.map?.name || '') ||
        /tv_screen/i.test(m.emissiveMap?.name || '')
      ) {
        matMatch = { mesh: obj, matIndex: Array.isArray(obj.material) ? i : -1 };
        break;
      }
    }
  });

  return nameMatch || matMatch;
}

function deriveDisplayInfo(status, localTrackName) {
  const s = status && typeof status === 'object' ? status : null;
  const online = Boolean(s?.online);
  const rawState = String(s?.state || 'offline').toLowerCase();
  const rawTitle = String(s?.title || '').trim();
  const rawArtist = String(s?.artist || '').trim();
  const rawAlbum = String(s?.album || '').trim();
  const rawLocal = String(localTrackName || '').trim();
  const localUsable = rawLocal && !/offline/i.test(rawLocal) && !/cliamp/i.test(rawLocal);

  if (online && rawState === 'playing') {
    return {
      mode: 'cliamp_playing',
      isPlaying: true,
      pill: 'CLIAMP LIVE',
      badge: 'LIVE',
      title: rawTitle || 'Live Stream',
      artist: rawArtist || 'Batumi Jukebox',
      album: rawAlbum,
      kicker: 'NOW PLAYING • CLIAMP HI-FI',
    };
  }
  if (online && rawState === 'paused' && (rawTitle || rawArtist)) {
    return {
      mode: 'cliamp_paused',
      isPlaying: false,
      pill: 'CLIAMP PAUSED',
      badge: 'PAUSE',
      title: rawTitle || 'Paused',
      artist: rawArtist || 'Batumi Jukebox',
      album: rawAlbum,
      kicker: 'PAUSED • PRESS PLAY IN JUKEBOX',
    };
  }
  if (localUsable) {
    return {
      mode: 'local',
      isPlaying: true,
      pill: 'LOCAL MIX',
      badge: 'PUB DJ',
      title: rawLocal,
      artist: 'Pinta Bar House Band',
      album: 'Batumi Evening Sessions',
      kicker: 'NOW PLAYING • HOUSE JUKEBOX',
    };
  }
  if (online) {
    return {
      mode: 'cliamp_idle',
      isPlaying: false,
      pill: rawState.toUpperCase() || 'READY',
      badge: rawState === 'paused' ? 'PAUSE' : 'STANDBY',
      title: rawTitle || 'Queue Ready',
      artist: rawArtist || 'Interact with Jukebox',
      album: rawAlbum,
      kicker: 'CLIAMP READY • BATUMI',
    };
  }
  return {
    mode: 'offline',
    isPlaying: false,
    pill: 'OFFLINE',
    badge: 'OFFLINE',
    title: 'Pinta Bar Batumi',
    artist: 'No cliamp stream connected',
    album: 'Live DJ & Broadcast',
    kicker: 'STANDBY • CLIAMP OFFLINE',
  };
}

export function buildMediaScreens(scene, barRoot) {
  const group = new THREE.Group();
  group.name = 'MediaScreensGroup';
  if (scene && typeof scene.add === 'function') {
    scene.add(group);
  }

  const geometries = [];
  const materials = [];
  const textures = [];

  const trackGeo = (g) => { geometries.push(g); return g; };
  const trackMat = (m) => { materials.push(m); return m; };
  const trackTex = (t) => { textures.push(t); return t; };

  // Dynamic 2D canvases
  const tvCanvas = createCanvas(TV_WIDTH, TV_HEIGHT);
  const tvCtx = tvCanvas.getContext('2d');
  const tvTexture = trackTex(new THREE.CanvasTexture(tvCanvas));
  tvTexture.colorSpace = THREE.SRGBColorSpace;
  tvTexture.minFilter = THREE.LinearFilter;
  tvTexture.magFilter = THREE.LinearFilter;
  tvTexture.generateMipmaps = false;

  const marqueeCanvas = createCanvas(MARQUEE_WIDTH, MARQUEE_HEIGHT);
  const marqueeCtx = marqueeCanvas.getContext('2d');
  const marqueeTexture = trackTex(new THREE.CanvasTexture(marqueeCanvas));
  marqueeTexture.colorSpace = THREE.SRGBColorSpace;
  marqueeTexture.flipY = true;
  marqueeTexture.minFilter = THREE.LinearFilter;
  marqueeTexture.magFilter = THREE.LinearFilter;
  marqueeTexture.generateMipmaps = false;

  // ---------- 1. Bar TV Screen Overlay / Material Replacement ----------
  const tvMatch = findTvScreenMatch(barRoot);
  const tvFound = Boolean(tvMatch);
  let tvMaterial = null;
  let restoreTvMaterial = null;

  if (tvFound) {
    // GLB UV convention: v=0 at top, v=1 at bottom -> flipY must be false for upright text!
    tvTexture.flipY = false;
    const { mesh, matIndex } = tvMatch;
    const originalMat = matIndex >= 0 ? mesh.material[matIndex] : mesh.material;
    const clonedMat = typeof originalMat.clone === 'function'
      ? originalMat.clone()
      : new THREE.MeshStandardMaterial();

    clonedMat.map = tvTexture;
    if ('emissiveMap' in clonedMat) clonedMat.emissiveMap = tvTexture;
    if (clonedMat.color?.setHex) clonedMat.color.setHex(0x202020);
    if (clonedMat.emissive?.setHex) clonedMat.emissive.setHex(0xffffff);
    if ('emissiveIntensity' in clonedMat) clonedMat.emissiveIntensity = 1.15;
    if ('roughness' in clonedMat) clonedMat.roughness = 0.22;
    if ('metalness' in clonedMat) clonedMat.metalness = 0.02;
    clonedMat.needsUpdate = true;

    tvMaterial = trackMat(clonedMat);

    if (matIndex >= 0 && Array.isArray(mesh.material)) {
      const prevArr = mesh.material.slice();
      prevArr[matIndex] = clonedMat;
      mesh.material = prevArr;
      restoreTvMaterial = () => {
        if (Array.isArray(mesh.material)) {
          const restored = mesh.material.slice();
          restored[matIndex] = originalMat;
          mesh.material = restored;
        }
      };
    } else {
      mesh.material = clonedMat;
      restoreTvMaterial = () => {
        mesh.material = originalMat;
      };
    }
  } else {
    // Fallback for procedural bar interior: mount crisp overlay flush in front of TV box at (3.42, 2.35, 0)
    tvTexture.flipY = true;
    const fallbackGroup = new THREE.Group();
    fallbackGroup.name = 'TV_FallbackOverlay';
    fallbackGroup.position.set(3.375, 2.35, 0.0);
    fallbackGroup.rotation.y = -Math.PI * 0.5;

    const bezelMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.4,
      metalness: 0.72,
    }));
    const bezelMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.90, 0.54, 0.024)), bezelMat);
    bezelMesh.position.z = -0.015;
    fallbackGroup.add(bezelMesh);

    tvMaterial = trackMat(new THREE.MeshStandardMaterial({
      map: tvTexture,
      emissiveMap: tvTexture,
      color: 0x202020,
      emissive: 0xffffff,
      emissiveIntensity: 1.18,
      roughness: 0.22,
      metalness: 0.02,
    }));
    const screenPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.84, 0.48)), tvMaterial);
    screenPlane.name = 'TV_FallbackScreenPlane';
    fallbackGroup.add(screenPlane);
    group.add(fallbackGroup);
  }

  // ---------- 2. Glowing Now-Playing Marquee above the Jukebox ----------
  const marqueeGroup = new THREE.Group();
  marqueeGroup.name = 'JukeboxNowPlayingMarquee';
  // Jukebox sits at (5.8, 0, -4.3) facing SW (rotation.y = -PI/4), arch top at y = 1.65m
  marqueeGroup.position.set(5.8, 2.08, -4.3);
  marqueeGroup.rotation.y = -Math.PI * 0.25;

  const brassMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xc99c4a,
    metalness: 0.86,
    roughness: 0.28,
  }));
  const walnutMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x24130b,
    metalness: 0.08,
    roughness: 0.46,
  }));

  // Slim twin brass mounting stems tucked behind the arch curve (y = 1.62 .. 1.88 world)
  const stemGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.28, 10));
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.016, 12));
  [-0.28, 0.28].forEach((sx) => {
    const stem = new THREE.Mesh(stemGeo, brassMat);
    stem.position.set(sx, -0.33, -0.02);
    marqueeGroup.add(stem);

    const topCollar = new THREE.Mesh(collarGeo, brassMat);
    topCollar.position.set(sx, -0.20, -0.02);
    marqueeGroup.add(topCollar);

    const botCollar = new THREE.Mesh(collarGeo, brassMat);
    botCollar.position.set(sx, -0.45, -0.02);
    marqueeGroup.add(botCollar);
  });

  // Rounded brass outer housing
  const bezelShape = makeRoundedRectShape(1.04, 0.43, 0.045);
  const bezelGeo = trackGeo(new THREE.ExtrudeGeometry(bezelShape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 8,
  }));
  const bezelMesh = new THREE.Mesh(bezelGeo, brassMat);
  bezelMesh.position.z = -0.036;
  marqueeGroup.add(bezelMesh);

  // Dark walnut back cap so the marquee looks finished from any angle
  const backCapShape = makeRoundedRectShape(0.98, 0.37, 0.032);
  const backCapGeo = trackGeo(new THREE.ExtrudeGeometry(backCapShape, {
    depth: 0.012,
    bevelEnabled: false,
    curveSegments: 6,
  }));
  const backCapMesh = new THREE.Mesh(backCapGeo, walnutMat);
  backCapMesh.position.z = -0.048;
  marqueeGroup.add(backCapMesh);

  // Glowing accent rim ring around the backlit glass face
  const rimShape = makeRoundedRectShape(0.996, 0.394, 0.030);
  rimShape.holes.push(makeRoundedRectHole(0.962, 0.362, 0.018));
  const rimGeo = trackGeo(new THREE.ShapeGeometry(rimShape, 8));
  const rimMat = trackMat(new THREE.MeshBasicMaterial({
    color: new THREE.Color(rgbStr(DEFAULT_ACCENT)),
  }));
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.position.z = 0.0265;
  marqueeGroup.add(rimMesh);

  // Soft additive halo plane behind the marquee (no extra PointLight needed!)
  const glowTex = trackTex(createGlowTexture());
  const glowMat = trackMat(new THREE.MeshBasicMaterial({
    map: glowTex,
    color: new THREE.Color(rgbStr(DEFAULT_ACCENT)),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const glowPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.48, 0.80)), glowMat);
  glowPlane.position.z = -0.052;
  marqueeGroup.add(glowPlane);

  // Front backlit glass face (exact 512:192 = 8:3 aspect ratio -> 0.96m x 0.36m)
  const marqueeMat = trackMat(new THREE.MeshStandardMaterial({
    map: marqueeTexture,
    emissiveMap: marqueeTexture,
    color: 0x1e1e1e,
    emissive: 0xffffff,
    emissiveIntensity: 1.24,
    roughness: 0.14,
    metalness: 0.04,
  }));
  const marqueePlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.96, 0.36)), marqueeMat);
  marqueePlane.name = 'JukeboxMarqueeGlass';
  marqueePlane.position.z = 0.026;
  marqueeGroup.add(marqueePlane);

  group.add(marqueeGroup);

  // ---------- 3. State & Safe Album Art Loader ----------
  let disposed = false;
  let artImg = null;
  let artLoadedKey = '';
  let lastAttemptedArtKey = '';
  let artLoadSeq = 0;
  let activeImage = null;
  const failedArtKeys = new Set();

  let artDominantColor = null;
  const currentAccent = { ...DEFAULT_ACCENT };
  const targetAccent = { ...DEFAULT_ACCENT };

  let lastTrackSig = '';
  let lastRenderedStateSig = '';
  let drawAccum = 1; // force initial draw on first update()
  let vinylAngle = 0;
  let tickerScroll = 0;
  let marqueeScroll = 0;
  let marqueeScrollPause = 0;
  let eqLevels = new Float32Array(20);

  let extPos = 0;
  let extDur = 0;
  let lastRawPos = -1;
  let lastClockMinute = '';
  let dirty = true;

  function markArtFailed(key) {
    if (!key) return;
    failedArtKeys.add(key);
    if (failedArtKeys.size > FAILED_ART_CACHE_MAX) {
      const oldest = failedArtKeys.values().next().value;
      failedArtKeys.delete(oldest);
    }
  }

  function clearAlbumArt() {
    artImg = null;
    artLoadedKey = '';
    artDominantColor = null;
  }

  function requestAlbumArt(status) {
    const hasArt = Boolean(status?.online && status?.hasArt && status?.artKey);
    const key = hasArt ? String(status.artKey) : '';

    if (!hasArt) {
      if (activeImage) {
        artLoadSeq++;
        activeImage.onload = null;
        activeImage.onerror = null;
        activeImage = null;
      }
      if (artLoadedKey && String(status?.artKey || '') !== artLoadedKey) {
        clearAlbumArt();
        dirty = true;
      } else if (!status?.online && artLoadedKey) {
        clearAlbumArt();
        dirty = true;
      }
      lastAttemptedArtKey = '';
      return;
    }

    if (key === artLoadedKey && artImg) return;
    if (key === lastAttemptedArtKey || failedArtKeys.has(key)) return;
    if (typeof Image === 'undefined') return;

    lastAttemptedArtKey = key;
    const seq = ++artLoadSeq;

    if (activeImage) {
      activeImage.onload = null;
      activeImage.onerror = null;
      activeImage = null;
    }

    // Clear stale previous track art right away so vinyl disc shows cleanly during fetch
    if (artLoadedKey && artLoadedKey !== key) {
      clearAlbumArt();
      dirty = true;
    }

    const img = new Image();
    activeImage = img;
    img.onload = () => {
      if (disposed || seq !== artLoadSeq) return;
      activeImage = null;
      if ((img.naturalWidth || img.width || 0) <= 0) {
        markArtFailed(key);
        return;
      }
      artImg = img;
      artLoadedKey = key;
      artDominantColor = sampleDominantColor(img);
      dirty = true;
    };
    img.onerror = () => {
      if (disposed || seq !== artLoadSeq) return;
      activeImage = null;
      markArtFailed(key);
      clearAlbumArt();
      dirty = true;
    };
    img.src = `./api/cliamp/art?k=${encodeURIComponent(key)}`;
  }

  function drawTV(t, info, status, beat, matchState = null) {
    if (!tvCtx) return;
    const ctx = tvCtx;
    const w = TV_WIDTH;
    const h = TV_HEIGHT;

    // 1. Broadcast slate-navy backdrop with soft accent bloom behind album art
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#0a1626');
    bg.addColorStop(0.55, '#10243a');
    bg.addColorStop(1, '#08111c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const bloom = ctx.createRadialGradient(136, 162, 16, 136, 162, 240);
    bloom.addColorStop(0, rgbStr(currentAccent, 0.30 + beat * 0.12));
    bloom.addColorStop(0.55, rgbStr(currentAccent, 0.08));
    bloom.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, w, 300);

    // Subtle scanline texture for authentic pub TV feel
    ctx.fillStyle = 'rgba(255,255,255,0.018)';
    for (let y = 0; y < 300; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    // 2. Top status pills
    const dotColor = info.mode === 'cliamp_playing'
      ? '#4dff9e'
      : info.mode === 'local'
        ? '#4fe0e8'
        : info.mode === 'cliamp_paused' || info.mode === 'cliamp_idle'
          ? '#ffbe55'
          : '#ff7066';

    ctx.font = `800 12px ${FONT_STACK}`;
    const pillText = info.pill;
    const pillW = Math.max(108, ctx.measureText(pillText).width + 36);
    drawRoundedRectPath(ctx, 28, 16, pillW, 26, 13);
    ctx.fillStyle = 'rgba(6,12,20,0.74)';
    ctx.fill();
    ctx.strokeStyle = rgbStr(currentAccent, 0.55);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const pulseAlpha = info.isPlaying ? 0.65 + 0.35 * Math.sin(t * 5.0) : 0.85;
    ctx.beginPath();
    ctx.arc(43, 29, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.globalAlpha = pulseAlpha;
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#f2f6fa';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, 54, 29.5);

    // Queue position pill (if available)
    const qLen = Number(status?.queueLength || 0);
    const qIdx = Number(status?.index || 0);
    if (status?.online && qLen > 0) {
      const qLabel = `${Math.min(qIdx + 1, qLen)} / ${qLen}${status.shuffle ? '  ⇄' : ''}`;
      ctx.font = `700 12px ${FONT_STACK}`;
      const qw = ctx.measureText(qLabel).width + 20;
      drawRoundedRectPath(ctx, w - 118 - qw, 16, qw, 26, 13);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.fillStyle = 'rgba(235,242,250,0.88)';
      ctx.textAlign = 'center';
      ctx.fillText(qLabel, w - 118 - qw * 0.5, 29.5);
    }

    // Top-right red LIVE / state badge (matches original tv_screen.png)
    drawRoundedRectPath(ctx, w - 106, 16, 78, 26, 6);
    ctx.fillStyle = info.isPlaying ? '#c82328' : '#3a424f';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w - 90, 29, 4, 0, Math.PI * 2);
    ctx.fillStyle = info.isPlaying ? '#ffd8d8' : '#aeb6c2';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 12px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(info.badge === 'LIVE' ? 'LIVE' : info.badge.slice(0, 6), w - 80, 29.5);

    // 3. Left artwork square (214x214)
    const artX = 28;
    const artY = 58;
    const artSize = 214;

    // Soft colored frame glow behind art
    ctx.save();
    ctx.shadowColor = rgbStr(currentAccent, 0.55);
    ctx.shadowBlur = 18;
    drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 14);
    ctx.fillStyle = 'rgba(8,10,16,0.92)';
    ctx.fill();
    ctx.restore();

    if (artImg) {
      ctx.save();
      drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 14);
      ctx.clip();
      drawImageCover(ctx, artImg, artX, artY, artSize);
      ctx.restore();
    } else {
      ctx.save();
      drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 14);
      const sleeveGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
      sleeveGrad.addColorStop(0, '#161b26');
      sleeveGrad.addColorStop(1, '#0b0e14');
      ctx.fillStyle = sleeveGrad;
      ctx.fill();
      ctx.clip();
      drawVinylFallback(
        ctx,
        artX + artSize * 0.5,
        artY + artSize * 0.5,
        artSize * 0.42,
        vinylAngle,
        currentAccent,
        info.isPlaying,
        false
      );
      ctx.restore();
    }

    // Crisp sleeve border
    drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 14);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 4. Right column metadata
    const colX = 268;
    const colW = w - colX - 28;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 12px ${FONT_STACK}`;
    ctx.fillStyle = rgbStr(currentAccent, 0.95);
    ctx.fillText(truncateText(ctx, info.kicker, colW), colX, 62);

    ctx.font = `800 30px ${FONT_STACK}`;
    const titleLines = wrapTextLines(ctx, info.title, colW, 2);
    ctx.fillStyle = '#ffffff';
    let textY = 86;
    titleLines.forEach((line) => {
      ctx.fillText(line, colX, textY);
      textY += 35;
    });

    textY += 4;
    ctx.font = `600 20px ${FONT_STACK}`;
    ctx.fillStyle = '#dbe7f5';
    ctx.fillText(truncateText(ctx, info.artist, colW), colX, textY);
    textY += 26;

    if (info.album) {
      ctx.font = `500 14px ${FONT_STACK}`;
      ctx.fillStyle = 'rgba(186,204,224,0.78)';
      ctx.fillText(truncateText(ctx, info.album, colW), colX, textY);
    }

    // Progress bar (mm:ss / mm:ss)
    const barY = 216;
    const barH = 7;
    const dur = extDur > 0 ? extDur : 0;
    const pos = dur > 0 ? clamp(extPos, 0, dur) : extPos;
    const frac = dur > 0 ? clamp(pos / dur, 0, 1) : 0;

    drawRoundedRectPath(ctx, colX, barY, colW, barH, 3.5);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();

    if (frac > 0.004) {
      const fillW = Math.max(barH, colW * frac);
      drawRoundedRectPath(ctx, colX, barY, fillW, barH, 3.5);
      const pg = ctx.createLinearGradient(colX, 0, colX + colW, 0);
      pg.addColorStop(0, rgbStr(currentAccent, 0.92));
      pg.addColorStop(1, '#fff2cf');
      ctx.fillStyle = pg;
      ctx.fill();
    } else if (info.mode === 'local') {
      // Shimmer bar for procedural tracks without fixed duration
      const waveX = colX + ((t * 48) % Math.max(1, colW - 88));
      drawRoundedRectPath(ctx, waveX, barY, Math.min(88, colW), barH, 3.5);
      ctx.fillStyle = rgbStr(currentAccent, 0.72);
      ctx.fill();
    }

    ctx.font = `600 12px ${FONT_STACK}`;
    ctx.fillStyle = 'rgba(220,232,244,0.88)';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(dur > 0 ? formatTime(pos) : (info.isPlaying ? 'LIVE' : '--:--'), colX, barY + 11);
    ctx.textAlign = 'right';
    ctx.fillText(dur > 0 ? formatTime(dur) : (info.mode === 'local' ? '∞' : '--:--'), colX + colW, barY + 11);

    // Equalizer bars (20 bars above broadcast strip)
    const eqCount = eqLevels.length;
    const eqBaseY = 282;
    const eqMaxH = 32;
    const eqGap = 5;
    const eqBarW = (colW - eqGap * (eqCount - 1)) / eqCount;
    for (let i = 0; i < eqCount; i++) {
      const lvl = clamp(eqLevels[i], 0.08, 1);
      const bh = Math.max(3, lvl * eqMaxH);
      const bx = colX + i * (eqBarW + eqGap);
      const by = eqBaseY - bh;
      const eg = ctx.createLinearGradient(0, eqBaseY, 0, eqBaseY - eqMaxH);
      eg.addColorStop(0, rgbStr(currentAccent, 0.95));
      eg.addColorStop(1, '#fff3d4');
      ctx.fillStyle = eg;
      drawRoundedRectPath(ctx, bx, by, eqBarW, bh, 2.5);
      ctx.fill();
    }

    // Live Dinamo Batumi scoreboard PIP pill cleanly centered in top header row (never covers art/title)
    if (matchState?.live) {
      const leftEdge = 28 + pillW + 10;
      const rightEdge = status?.online && qLen > 0
        ? w - 118 - (ctx.measureText(`${Math.min(qIdx + 1, qLen)} / ${qLen}${status.shuffle ? '  ⇄' : ''}`).width + 20) - 10
        : w - 114;
      const pipW = Math.max(0, rightEdge - leftEdge);
      if (pipW >= 150) {
        const pipX = leftEdge + Math.max(0, (pipW - 220) * 0.5);
        const drawW = Math.min(220, pipW);
        drawRoundedRectPath(ctx, pipX, 16, drawW, 26, 13);
        ctx.fillStyle = matchState.goalFlash ? 'rgba(196, 140, 24, 0.90)' : 'rgba(16, 26, 44, 0.88)';
        ctx.fill();
        ctx.strokeStyle = matchState.goalFlash ? '#fff2b8' : 'rgba(255, 86, 86, 0.82)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const livePulse = 0.55 + 0.45 * Math.sin(t * 7.0);
        ctx.beginPath();
        ctx.arc(pipX + 13, 29, 4, 0, Math.PI * 2);
        ctx.fillStyle = matchState.goalFlash ? '#fff8d4' : '#ff4646';
        ctx.globalAlpha = livePulse;
        ctx.fill();
        ctx.globalAlpha = 1;

        const scoreLabel = `${matchState.homeShort || 'DIN'} ${matchState.homeScore}–${matchState.awayScore} ${matchState.awayShort || 'OPP'}  ${matchState.minuteLabel}`;
        ctx.font = `800 12px ${FONT_STACK}`;
        ctx.fillStyle = matchState.goalFlash ? '#1a1206' : '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(truncateText(ctx, scoreLabel, drawW - 30), pipX + drawW * 0.5 + 6, 29.5);
      }
    }

    // 5. Goal / Save / Kickoff flash ribbon (sits cleanly over lower edge above broadcast strip)
    if (matchState?.live && matchState.banner) {
      const bY = 262;
      const bH = 32;
      const bColor = matchState.bannerKind === 'goal'
        ? 'rgba(214, 152, 24, 0.94)'
        : matchState.bannerKind === 'against'
          ? 'rgba(182, 38, 44, 0.94)'
          : matchState.bannerKind === 'save'
            ? 'rgba(34, 108, 178, 0.92)'
            : 'rgba(20, 32, 52, 0.92)';
      drawRoundedRectPath(ctx, 28, bY, w - 56, bH, 8);
      ctx.fillStyle = bColor;
      ctx.fill();
      ctx.strokeStyle = matchState.bannerKind === 'goal' ? '#fff4c2' : 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = matchState.bannerKind === 'goal' ? '#1a1106' : '#ffffff';
      ctx.font = `800 15px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateText(ctx, matchState.banner, w - 84), w * 0.5, bY + bH * 0.5 + 0.5);
    }

    // 6. Bottom signature broadcast bar (matches tv_screen.png!)
    const stripY = 300;
    const stripH = 32;
    ctx.fillStyle = '#c12026';
    ctx.fillRect(0, stripY, 126, stripH);
    ctx.fillStyle = '#d9dce0';
    ctx.fillRect(126, stripY, 408, stripH);
    ctx.fillStyle = '#c12026';
    ctx.fillRect(534, stripY, 106, stripH);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 17px ${FONT_STACK}`;
    ctx.fillText('ბათუმი TV', 63, stripY + stripH * 0.5 + 1);

    ctx.fillStyle = '#14171c';
    ctx.textAlign = 'left';
    ctx.font = `800 15px ${FONT_STACK}`;
    const stripHeadline = matchState
      ? matchState.live
        ? `${matchState.home}  ${matchState.homeScore}–${matchState.awayScore}  ${matchState.awayShort || matchState.away}  •  ${matchState.minuteLabel}`
        : matchState.status === 'fulltime'
          ? `${matchState.home}  ${matchState.homeScore}–${matchState.awayScore}  ${matchState.awayShort || matchState.away}  •  FT`
          : `${matchState.home} vs ${matchState.awayShort || matchState.away}  •  SOON`
      : 'DINAMO BATUMI  2 – 1  •  LIVE';
    ctx.fillText(truncateText(ctx, stripHeadline, 384), 140, stripY + stripH * 0.5 + 0.5);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = `800 18px ${FONT_STACK}`;
    ctx.fillText(lastClockMinute || formatClock(), 587, stripY + stripH * 0.5 + 1);

    // Bottom dark scrolling ticker
    const tickY = 332;
    const tickH = 28;
    ctx.fillStyle = '#090e16';
    ctx.fillRect(0, tickY, w, tickH);

    ctx.save();
    ctx.font = `700 14px ${FONT_STACK}`;
    ctx.fillStyle = '#e8eef5';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const unitW = ctx.measureText(TICKER_TEXT).width || 800;
    const offset = -(tickerScroll % unitW);
    for (let x = offset; x < w + unitW; x += unitW) {
      ctx.fillText(TICKER_TEXT, x, tickY + tickH * 0.5 + 0.5);
    }
    ctx.restore();

    tvTexture.needsUpdate = true;
  }

  function drawMarquee(t, info, status, beat) {
    if (!marqueeCtx) return;
    const ctx = marqueeCtx;
    const w = MARQUEE_WIDTH;
    const h = MARQUEE_HEIGHT;

    // 1. Backlit espresso-glass background with rich accent bloom
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#161015');
    bg.addColorStop(0.55, '#1d1418');
    bg.addColorStop(1, '#100b10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const bloom = ctx.createRadialGradient(96, 96, 12, 96, 96, 210);
    bloom.addColorStop(0, rgbStr(currentAccent, 0.36 + beat * 0.14));
    bloom.addColorStop(0.6, rgbStr(currentAccent, 0.08));
    bloom.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, w, h);

    // Subtle glass top sheen highlight
    const sheen = ctx.createLinearGradient(0, 0, 0, h * 0.45);
    sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h * 0.45);

    // 2. Left miniature album cover (152x152)
    const artX = 20;
    const artY = 20;
    const artSize = 152;

    ctx.save();
    ctx.shadowColor = rgbStr(currentAccent, 0.55);
    ctx.shadowBlur = 14;
    drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 12);
    ctx.fillStyle = '#0c0c10';
    ctx.fill();
    ctx.restore();

    if (artImg) {
      ctx.save();
      drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 12);
      ctx.clip();
      drawImageCover(ctx, artImg, artX, artY, artSize);
      ctx.restore();
    } else {
      ctx.save();
      drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 12);
      ctx.fillStyle = '#14131a';
      ctx.fill();
      ctx.clip();
      drawVinylFallback(
        ctx,
        artX + artSize * 0.5,
        artY + artSize * 0.5,
        artSize * 0.43,
        vinylAngle,
        currentAccent,
        info.isPlaying,
        true
      );
      ctx.restore();
    }

    drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 12);
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 3. Right info stack
    const colX = 190;
    const colW = w - colX - 20;

    // Top label row
    const dotColor = info.mode === 'cliamp_playing'
      ? '#4dff9e'
      : info.mode === 'local'
        ? '#4fe0e8'
        : info.mode === 'cliamp_paused' || info.mode === 'cliamp_idle'
          ? '#ffbe55'
          : '#ff7066';

    ctx.beginPath();
    ctx.arc(colX + 6, 33, 5, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.globalAlpha = info.isPlaying ? 0.65 + 0.35 * Math.sin(t * 5.2) : 0.9;
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 13px ${FONT_STACK}`;
    ctx.fillStyle = rgbStr(currentAccent, 0.98);
    ctx.fillText(info.isPlaying ? 'NOW PLAYING' : info.pill, colX + 18, 33.5);

    // Compact right status badge (PAUSE / OFFLINE / CLIAMP / index)
    const rightBadge = info.mode === 'cliamp_playing'
      ? (status?.queueLength > 0 ? `${Math.min((status.index || 0) + 1, status.queueLength)}/${status.queueLength}` : 'LIVE')
      : info.badge;
    ctx.font = `800 11px ${FONT_STACK}`;
    const rbW = Math.max(46, ctx.measureText(rightBadge).width + 16);
    drawRoundedRectPath(ctx, colX + colW - rbW, 22, rbW, 22, 11);
    ctx.fillStyle = info.mode === 'offline'
      ? 'rgba(210,72,62,0.34)'
      : info.mode === 'cliamp_paused'
        ? 'rgba(245,172,58,0.28)'
        : 'rgba(255,255,255,0.12)';
    ctx.fill();
    ctx.strokeStyle = dotColor;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(rightBadge, colX + colW - rbW * 0.5, 33.5);

    // Bold track title (smoothly scrolls horizontally if wider than box!)
    ctx.save();
    ctx.beginPath();
    ctx.rect(colX, 52, colW, 44);
    ctx.clip();
    ctx.font = `800 28px ${FONT_STACK}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const titleText = info.title || 'Pinta Bar';
    const titleW = ctx.measureText(titleText).width;
    if (titleW > colW + 4) {
      const gap = 46;
      const totalSpan = titleW + gap;
      const sx = colX - (marqueeScroll % totalSpan);
      ctx.fillText(titleText, sx, 74);
      ctx.fillText(titleText, sx + totalSpan, 74);
    } else {
      ctx.fillText(titleText, colX, 74);
    }
    ctx.restore();

    // Artist line
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 18px ${FONT_STACK}`;
    ctx.fillStyle = '#e7d9ca';
    ctx.fillText(truncateText(ctx, info.artist, colW), colX, 110);

    // Bottom progress line + 12 tiny live equalizer bars
    const eqCount = 12;
    const eqW = 104;
    const eqX = colX + colW - eqW;
    const progW = colW - eqW - 14;
    const progY = 152;
    const frac = extDur > 0 ? clamp(extPos / extDur, 0, 1) : 0;

    drawRoundedRectPath(ctx, colX, progY, progW, 6, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();
    if (frac > 0.005) {
      drawRoundedRectPath(ctx, colX, progY, Math.max(6, progW * frac), 6, 3);
      ctx.fillStyle = rgbStr(currentAccent, 0.96);
      ctx.fill();
    } else if (info.mode === 'local') {
      drawRoundedRectPath(ctx, colX, progY, progW * 0.45, 6, 3);
      ctx.fillStyle = rgbStr(currentAccent, 0.65);
      ctx.fill();
    }

    ctx.font = `700 11px ${FONT_STACK}`;
    ctx.fillStyle = 'rgba(240,226,210,0.78)';
    ctx.textAlign = 'left';
    ctx.fillText(
      extDur > 0 ? `${formatTime(extPos)} / ${formatTime(extDur)}` : info.mode === 'cliamp_playing' ? 'CLIAMP LIVE' : info.pill,
      colX,
      138
    );

    const eqBaseY = 166;
    const eqMaxH = 26;
    const eqGap = 3.5;
    const eqBarW = (eqW - eqGap * (eqCount - 1)) / eqCount;
    for (let i = 0; i < eqCount; i++) {
      const lvl = clamp(eqLevels[i], 0.08, 1);
      const bh = Math.max(3, lvl * eqMaxH);
      const bx = eqX + i * (eqBarW + eqGap);
      ctx.fillStyle = i % 2 === 0 ? rgbStr(currentAccent, 0.95) : '#ffe9bf';
      drawRoundedRectPath(ctx, bx, eqBaseY - bh, eqBarW, bh, 2);
      ctx.fill();
    }

    // Glowing inner perimeter line
    drawRoundedRectPath(ctx, 2, 2, w - 4, h - 4, 8);
    ctx.strokeStyle = rgbStr(currentAccent, 0.45 + beat * 0.25);
    ctx.lineWidth = 2;
    ctx.stroke();

    marqueeTexture.needsUpdate = true;
  }

  function update(dt, t, cliampStatus, beatEnergy = 0, localTrackName = '', matchState = null) {
    if (disposed) return;

    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.25);
    const safeT = Number.isFinite(t) ? t : 0;
    const safeBeat = clamp(Number.isFinite(beatEnergy) ? beatEnergy : 0, 0, 1);

    requestAlbumArt(cliampStatus);
    const info = deriveDisplayInfo(cliampStatus, localTrackName);

    // Detect track / status transitions to reset scroll and force crisp immediate redraw
    const trackSig = `${info.mode}|${info.title}|${info.artist}|${cliampStatus?.artKey || ''}`;
    if (trackSig !== lastTrackSig) {
      lastTrackSig = trackSig;
      marqueeScroll = 0;
      marqueeScrollPause = 1.2;
      lastRawPos = -1;
      extPos = Number(cliampStatus?.position || 0);
      extDur = Number(cliampStatus?.duration || 0);
      dirty = true;
    }

    const clockNow = formatClock();
    if (clockNow !== lastClockMinute) {
      lastClockMinute = clockNow;
      dirty = true;
    }

    const matchSig = matchState
      ? `${matchState.live ? 1 : 0}|${matchState.homeScore}-${matchState.awayScore}|${matchState.minuteLabel}|${matchState.banner || ''}`
      : '';
    const stateSig = `${trackSig}|${cliampStatus?.index ?? ''}|${cliampStatus?.queueLength ?? ''}|${cliampStatus?.shuffle ?? ''}|${artLoadedKey}|${matchSig}`;
    if (stateSig !== lastRenderedStateSig) {
      lastRenderedStateSig = stateSig;
      dirty = true;
    }

    // Smoothly extrapolate track position between 2-3s backend polls
    const rawPos = Number(cliampStatus?.position || 0);
    const rawDur = Number(cliampStatus?.duration || 0);
    if (rawDur >= 0) extDur = rawDur;
    if (Math.abs(rawPos - lastRawPos) > 0.01) {
      // Backend reported a fresh timestamp: snap if drifted > 1.5s or jumped backwards
      if (lastRawPos < 0 || Math.abs(rawPos - extPos) > 1.5 || rawPos < lastRawPos) {
        extPos = rawPos;
      }
      lastRawPos = rawPos;
    } else if (info.mode === 'cliamp_playing') {
      extPos += safeDt;
      if (extDur > 0 && extPos > extDur) extPos = extDur;
    }

    // Choose target glow accent color (album art dominant color when playing/paused with cover!)
    const baseTarget = artDominantColor
      ? artDominantColor
      : info.mode === 'local'
        ? LOCAL_ACCENT
        : info.mode === 'offline'
          ? OFFLINE_ACCENT
          : info.mode === 'cliamp_paused'
            ? PAUSED_ACCENT
            : DEFAULT_ACCENT;

    targetAccent.r = baseTarget.r;
    targetAccent.g = baseTarget.g;
    targetAccent.b = baseTarget.b;

    const lerpK = Math.min(1, safeDt * 3.5);
    currentAccent.r += (targetAccent.r - currentAccent.r) * lerpK;
    currentAccent.g += (targetAccent.g - currentAccent.g) * lerpK;
    currentAccent.b += (targetAccent.b - currentAccent.b) * lerpK;

    // Update 3D marquee glow tint & subtle beat pulses every frame (very cheap!)
    const rr = currentAccent.r / 255;
    const gg = currentAccent.g / 255;
    const bb = currentAccent.b / 255;
    rimMat.color.setRGB(rr, gg, bb);
    glowMat.color.setRGB(rr, gg, bb);
    glowMat.opacity = (info.isPlaying ? 0.34 : 0.16) + safeBeat * 0.24;
    marqueeMat.emissiveIntensity = (info.isPlaying ? 1.18 : 0.88) + safeBeat * 0.18;
    if (tvMaterial && 'emissiveIntensity' in tvMaterial) {
      tvMaterial.emissiveIntensity = (info.isPlaying ? 1.12 : 0.86) + safeBeat * 0.14;
    }

    // Animate vinyl, tickers, and equalizer bars
    if (info.isPlaying) {
      vinylAngle += safeDt * 1.15;
      tickerScroll += safeDt * 42;
      if (marqueeScrollPause > 0) {
        marqueeScrollPause -= safeDt;
      } else {
        marqueeScroll += safeDt * 38;
      }
    } else {
      tickerScroll += safeDt * 18;
    }

    for (let i = 0; i < eqLevels.length; i++) {
      let targetLvl = 0.08;
      if (info.isPlaying) {
        const centerWeight = 1 - Math.abs(i / (eqLevels.length - 1) - 0.5) * 0.55;
        const osc = 0.5 + 0.5 * Math.sin(safeT * (4.2 + i * 0.65) + i * 1.37);
        const osc2 = 0.5 + 0.5 * Math.cos(safeT * (7.1 + (i % 5) * 1.1) - i * 0.8);
        targetLvl = clamp((0.18 + osc * 0.34 + osc2 * 0.16 + safeBeat * 0.68) * centerWeight, 0.12, 1.0);
      } else {
        targetLvl = 0.08 + 0.03 * Math.sin(safeT * 1.8 + i * 0.5);
      }
      const rate = targetLvl > eqLevels[i] ? 18 : 6.5;
      eqLevels[i] += (targetLvl - eqLevels[i]) * Math.min(1, safeDt * rate);
    }

    // Throttle expensive 2D CanvasTexture uploads (~12 fps active, ~3 fps idle)
    const interval = info.isPlaying ? TV_DRAW_INTERVAL_ACTIVE : TV_DRAW_INTERVAL_IDLE;
    drawAccum += safeDt;
    if (dirty || drawAccum >= interval) {
      dirty = false;
      drawAccum = 0;
      drawTV(safeT, info, cliampStatus, safeBeat, matchState);
      drawMarquee(safeT, info, cliampStatus, safeBeat);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    artLoadSeq++;
    if (activeImage) {
      activeImage.onload = null;
      activeImage.onerror = null;
      activeImage = null;
    }
    if (typeof restoreTvMaterial === 'function') {
      try { restoreTvMaterial(); } catch {}
      restoreTvMaterial = null;
    }
    if (group.parent) {
      group.parent.remove(group);
    }
    geometries.forEach((g) => { try { g.dispose(); } catch {} });
    materials.forEach((m) => { try { m.dispose(); } catch {} });
    textures.forEach((tx) => { try { tx.dispose(); } catch {} });
    geometries.length = 0;
    materials.length = 0;
    textures.length = 0;
    failedArtKeys.clear();
  }

  return {
    group,
    tvFound,
    update,
    dispose,
  };
}
