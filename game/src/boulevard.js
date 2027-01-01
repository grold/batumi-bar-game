import * as THREE from 'three';
import { updateFallbackPose } from './assets.js';
import {
  ALPHABET_TOWER_POS,
  ALPHABET_VIEWPOINT_POS,
  BALUSTRADE_Z,
  DECK_BOUNDS,
  DOOR_INSIDE_POS,
  DOOR_OUTSIDE_POS,
  CART_POS,
  FOOD_STAND_POS,
  LIGHTHOUSE_POS,
  SEA_AIR_ZONES,
  SIDE_BALUSTRADE_X,
  STREET_INTERACTABLES,
  WAKE_POS,
  clampToStreetBounds,
  createJohnsonState,
  createStrayDogState,
  tickJohnson,
  tickStrayDog,
} from './boulevard_street.js';
import { RAIN_VOLUME, rainDropHitsGround } from './weather.js';

const TAU = Math.PI * 2;
const DOOR_X = -0.2;
const FACADE_Z = 5.62;
const TERRACE_MIN_X = DECK_BOUNDS.minX;
const TERRACE_MAX_X = DECK_BOUNDS.maxX;
const TERRACE_MIN_Z = DECK_BOUNDS.minZ;
const TERRACE_MAX_Z = DECK_BOUNDS.maxZ;
const WATER_Y = -0.85;

// Georgian Mkhedruli alphabet for the illuminated Alphabet Tower DNA band.
const GEORGIAN_LETTERS = 'აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function registerTexture(tex, disposables, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeatX > 1 || repeatY > 1) tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  disposables.textures.push(tex);
  return tex;
}

// ---------- Procedural Canvas Textures (Zero External Fetches) ----------

function makeStonePaverTextures(disposables) {
  const size = 512;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [roughCanvas, rctx] = makeCanvas(size, size);
  const rand = mulberry32(1991);

  ctx.fillStyle = '#332f2c';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(0, 0, size, size);

  const rows = 8;
  const tileH = size / rows;
  const palette = ['#6f665d', '#776d63', '#665e56', '#7f7468', '#5e5854', '#726a62'];

  for (let row = 0; row < rows; row++) {
    const cols = row % 2 === 0 ? 4 : 4;
    const offset = row % 2 === 0 ? 0 : size / cols / 2;
    const tileW = size / cols;
    for (let col = -1; col <= cols; col++) {
      const x = col * tileW + offset;
      const y = row * tileH;
      const base = palette[Math.floor(rand() * palette.length)];

      // Slight coastal travertine gradient per slab
      const g = ctx.createLinearGradient(x, y, x + tileW, y + tileH);
      g.addColorStop(0, base);
      g.addColorStop(1, rand() > 0.5 ? '#59524c' : '#85796c');
      ctx.fillStyle = g;
      ctx.fillRect(x + 2.5, y + 2.5, tileW - 5, tileH - 5);

      // Subtle bevel edge highlight
      ctx.strokeStyle = 'rgba(255, 240, 220, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 3.5, y + 3.5, tileW - 7, tileH - 7);

      // Micro stone speckles
      for (let s = 0; s < 26; s++) {
        const sx = x + 4 + rand() * (tileW - 8);
        const sy = y + 4 + rand() * (tileH - 8);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,245,230,0.06)' : 'rgba(18,15,12,0.09)';
        ctx.fillRect(sx, sy, 2 + rand() * 3, 1.5 + rand() * 2);
      }

      // Roughness patch (slightly glossy coastal dew variation)
      const rVal = Math.floor(155 + rand() * 60);
      rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rctx.fillRect(x + 2.5, y + 2.5, tileW - 5, tileH - 5);
    }
  }

  return {
    map: registerTexture(new THREE.CanvasTexture(colCanvas), disposables, { repeatX: 12, repeatY: 4.0 }),
    roughnessMap: registerTexture(new THREE.CanvasTexture(roughCanvas), disposables, {
      repeatX: 12,
      repeatY: 4.0,
      srgb: false,
    }),
  };
}

function makeBrickFacadeTexture(disposables) {
  const [canvas, ctx] = makeCanvas(512, 512);
  const rand = mulberry32(404);
  ctx.fillStyle = '#241812';
  ctx.fillRect(0, 0, 512, 512);

  const rows = 16;
  const cols = 8;
  const bh = 512 / rows;
  const bw = 512 / cols;
  const bricks = ['#593426', '#4d2d21', '#653b2c', '#45281e', '#5e3828'];

  for (let r = 0; r < rows; r++) {
    const off = r % 2 === 0 ? 0 : bw * 0.5;
    for (let c = -1; c <= cols; c++) {
      ctx.fillStyle = bricks[Math.floor(rand() * bricks.length)];
      ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,210,165,0.05)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, (bh - 4) * 0.45);
    }
  }
  return registerTexture(new THREE.CanvasTexture(canvas), disposables, { repeatX: 4, repeatY: 1.5 });
}

function makeWainscotTexture(disposables) {
  const [canvas, ctx] = makeCanvas(512, 256);
  const rand = mulberry32(77);
  ctx.fillStyle = '#26150d';
  ctx.fillRect(0, 0, 512, 256);

  const slats = 16;
  const sw = 512 / slats;
  for (let i = 0; i < slats; i++) {
    const x = i * sw;
    const g = ctx.createLinearGradient(x, 0, x + sw, 0);
    g.addColorStop(0, '#1e1009');
    g.addColorStop(0.5, rand() > 0.5 ? '#3a2214' : '#321c11');
    g.addColorStop(1, '#1a0e08');
    ctx.fillStyle = g;
    ctx.fillRect(x + 1, 0, sw - 2, 256);
  }
  return registerTexture(new THREE.CanvasTexture(canvas), disposables, { repeatX: 4, repeatY: 1 });
}

function makeNeonFacadeSignTexture(disposables) {
  const [canvas, ctx] = makeCanvas(1024, 320);

  // Rich brushed dark-walnut/iron neon backing plate
  const bg = ctx.createLinearGradient(0, 0, 0, 320);
  bg.addColorStop(0, '#17100c');
  bg.addColorStop(0.5, '#21150f');
  bg.addColorStop(1, '#120c09');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 320);

  // Outer brass & neon double border
  ctx.strokeStyle = '#c89242';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 1000, 296);

  ctx.save();
  ctx.shadowColor = '#3cebe6';
  ctx.shadowBlur = 22;
  ctx.strokeStyle = '#6cf7f2';
  ctx.lineWidth = 4;
  ctx.strokeRect(26, 26, 972, 268);
  ctx.restore();

  // Warm amber corner studs
  ctx.fillStyle = '#ffcf7a';
  for (const [cx, cy] of [
    [42, 42],
    [982, 42],
    [42, 278],
    [982, 278],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, TAU);
    ctx.fill();
  }

  // Main neon headline: ПИНТА БАР • ბათუმი
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 84px "Noto Sans Georgian", "DejaVu Sans", "Liberation Sans", sans-serif';

  const leftText = 'ПИНТА БАР';
  const midDot = '•';
  const rightText = 'ბათუმი';
  const leftW = ctx.measureText(leftText).width;
  const dotW = ctx.measureText(midDot).width;
  const rightW = ctx.measureText(rightText).width;
  const gap = 28;
  const totalW = leftW + dotW + rightW + gap * 2;
  let curX = (1024 - totalW) * 0.5;

  // Glowing amber Russian title
  ctx.save();
  ctx.textAlign = 'left';
  ctx.shadowColor = '#ff7d1a';
  ctx.shadowBlur = 32;
  ctx.fillStyle = '#ffbe58';
  ctx.fillText(leftText, curX, 134);
  ctx.shadowColor = '#ffd98a';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#fff2ce';
  ctx.fillText(leftText, curX, 134);
  ctx.restore();
  curX += leftW + gap;

  // Glowing warm dot separator
  ctx.save();
  ctx.textAlign = 'left';
  ctx.shadowColor = '#ff5468';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ff9aa8';
  ctx.fillText(midDot, curX, 134);
  ctx.restore();
  curX += dotW + gap;

  // Glowing Batumi sea-teal Georgian script
  ctx.save();
  ctx.textAlign = 'left';
  ctx.shadowColor = '#00bcd4';
  ctx.shadowBlur = 32;
  ctx.fillStyle = '#4ef5ee';
  ctx.fillText(rightText, curX, 136);
  ctx.shadowColor = '#b8fffa';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#e6fffd';
  ctx.fillText(rightText, curX, 136);
  ctx.restore();

  // Thin horizontal divider glow bar
  ctx.save();
  ctx.shadowColor = '#ff942e';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#f2be60';
  ctx.fillRect(140, 206, 744, 3);
  ctx.restore();

  // Subtitle
  ctx.font = '700 30px "Noto Sans Georgian", "DejaVu Sans", "Liberation Sans", sans-serif';
  ctx.save();
  ctx.shadowColor = '#ff9e38';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffdfb0';
  ctx.fillText('CRAFT STOUT  •  BLACK SEA TERRACE  •  BATUMI', 512, 246);
  ctx.restore();

  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function makeWarmWindowTexture(disposables, variant = 0) {
  const [canvas, ctx] = makeCanvas(256, 320);
  const rand = mulberry32(900 + variant * 31);

  // Inviting warm tavern interior glow visible through glass
  const g = ctx.createLinearGradient(0, 0, 0, 320);
  g.addColorStop(0, '#5a2b10');
  g.addColorStop(0.35, '#a85a1c');
  g.addColorStop(0.75, '#f0a642');
  g.addColorStop(1, '#7a3c16');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 320);

  // Soft interior pendant bokeh orbs
  const orbs = [
    [64, 72, 46],
    [186, 86, 40],
    [128, 175, 62],
  ];
  for (const [ox, oy, rad] of orbs) {
    const og = ctx.createRadialGradient(ox, oy, 2, ox, oy, rad);
    og.addColorStop(0, 'rgba(255, 244, 204, 0.95)');
    og.addColorStop(0.45, 'rgba(255, 192, 92, 0.5)');
    og.addColorStop(1, 'rgba(255, 130, 30, 0)');
    ctx.fillStyle = og;
    ctx.fillRect(ox - rad, oy - rad, rad * 2, rad * 2);
  }

  // Subtle silhouetted beer bottles / patrons at lower half
  ctx.fillStyle = 'rgba(34, 18, 10, 0.58)';
  ctx.fillRect(0, 242, 256, 78);
  for (let i = 0; i < 6; i++) {
    const bx = 18 + i * 38 + rand() * 8;
    const bh = 28 + rand() * 34;
    ctx.fillRect(bx, 242 - bh, 14 + rand() * 8, bh);
  }
  ctx.beginPath();
  ctx.arc(82 + variant * 70, 212, 26, 0, TAU);
  ctx.fill();

  // Warm glass mullions
  ctx.fillStyle = '#24140b';
  ctx.fillRect(122, 0, 12, 320);
  ctx.fillRect(0, 148, 256, 12);
  ctx.strokeStyle = '#1b0f08';
  ctx.lineWidth = 14;
  ctx.strokeRect(0, 0, 256, 320);

  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function makeDoorPlaqueTexture(disposables) {
  const [canvas, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#1c120b';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#dfa84a';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 38px "Noto Sans Georgian", "DejaVu Sans", sans-serif';
  ctx.fillStyle = '#6cf7f2';
  ctx.fillText('ღიაა', 128, 46);
  ctx.font = '700 28px "DejaVu Sans", sans-serif';
  ctx.fillStyle = '#ffd584';
  ctx.fillText('OPEN • 24H', 128, 92);
  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function makeThresholdSpillTexture(disposables) {
  const [canvas, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 22, 10, 128, 110, 142);
  g.addColorStop(0, 'rgba(255, 200, 108, 0.78)');
  g.addColorStop(0.45, 'rgba(255, 160, 62, 0.34)');
  g.addColorStop(1, 'rgba(255, 130, 30, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function makeSkyDomeTexture(disposables) {
  const [canvas, ctx] = makeCanvas(1024, 512);
  const rand = mulberry32(2026);

  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#040916');
  g.addColorStop(0.28, '#0a1633');
  g.addColorStop(0.46, '#142d56');
  g.addColorStop(0.56, '#234266');
  g.addColorStop(0.61, '#2b3e5b');
  g.addColorStop(0.66, '#0d2240');
  g.addColorStop(1.0, '#061124');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle twilight coastal glow band near horizon
  const hGlow = ctx.createRadialGradient(480, 292, 18, 480, 292, 340);
  hGlow.addColorStop(0, 'rgba(72, 128, 185, 0.35)');
  hGlow.addColorStop(0.55, 'rgba(255, 150, 96, 0.12)');
  hGlow.addColorStop(1, 'rgba(20, 40, 75, 0)');
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, 100, 1024, 300);

  // Crisp stars in upper dome hemisphere
  for (let i = 0; i < 420; i++) {
    const sx = rand() * 1024;
    const sy = rand() * 248;
    const rad = rand() > 0.9 ? 1.8 : 0.7 + rand() * 0.9;
    const alpha = (1 - sy / 270) * (0.35 + rand() * 0.65);
    ctx.fillStyle =
      rand() > 0.85
        ? `rgba(170, 224, 255, ${alpha.toFixed(2)})`
        : `rgba(255, 246, 220, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, TAU);
    ctx.fill();
  }

  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function makeSeaRippleTexture(disposables) {
  const [canvas, ctx] = makeCanvas(512, 512);
  const rand = mulberry32(555);

  ctx.fillStyle = '#0c2b54';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 6) {
    const wave = Math.sin(y * 0.08) * 14;
    const alpha = 0.08 + rand() * 0.14;
    ctx.fillStyle = `rgba(110, 185, 255, ${alpha.toFixed(2)})`;
    for (let x = 0; x < 512; x += 48) {
      const lx = (x + wave + rand() * 16 + 512) % 512;
      ctx.fillRect(lx, y, 18 + rand() * 28, 2 + rand() * 1.5);
    }
  }
  return registerTexture(new THREE.CanvasTexture(canvas), disposables, { repeatX: 6, repeatY: 5 });
}

function makeAlphabetStripTexture(disposables) {
  const [canvas, ctx] = makeCanvas(192, 1024);
  ctx.clearRect(0, 0, 192, 1024);

  const count = 16;
  const stepY = 1024 / count;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 50px "Noto Sans Georgian", "DejaVu Sans", sans-serif';

  for (let i = 0; i < count; i++) {
    const ch = GEORGIAN_LETTERS[i % GEORGIAN_LETTERS.length];
    const y = (i + 0.5) * stepY;
    const warm = i % 3 === 0;
    ctx.save();
    ctx.shadowColor = warm ? '#ff9d2e' : '#00e5ff';
    ctx.shadowBlur = 18;
    ctx.fillStyle = warm ? '#ffd888' : '#7ef9f4';
    ctx.fillText(ch, 96, y);
    ctx.restore();
  }
  return registerTexture(new THREE.CanvasTexture(canvas), disposables, { repeatX: 5, repeatY: 1 });
}

function makeSkylineWindowTexture(disposables, seed = 101) {
  const [canvas, ctx] = makeCanvas(128, 256);
  const rand = mulberry32(seed);
  ctx.fillStyle = '#091426';
  ctx.fillRect(0, 0, 128, 256);

  for (let y = 12; y < 246; y += 16) {
    for (let x = 10; x < 118; x += 16) {
      if (rand() > 0.56) {
        const pick = rand();
        ctx.fillStyle =
          pick > 0.8 ? '#58e8e2' : pick > 0.25 ? '#ffc970' : '#ff8c42';
        ctx.fillRect(x, y, 8, 8);
      } else {
        ctx.fillStyle = '#10223d';
        ctx.fillRect(x, y, 8, 8);
      }
    }
  }
  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function makeSoftGlowSpriteTexture(disposables, inner = 'rgba(255,220,140,0.95)', outer = 'rgba(255,150,40,0)') {
  const [canvas, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, inner);
  g.addColorStop(0.38, inner.replace(/0\.95\)|1\)/, '0.45)'));
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function makeFoodSignTexture(disposables) {
  const [canvas, ctx] = makeCanvas(768, 224);
  const bg = ctx.createLinearGradient(0, 0, 0, 224);
  bg.addColorStop(0, '#2a120d');
  bg.addColorStop(1, '#1a0b09');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 768, 224);

  ctx.strokeStyle = '#e0a24a';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 748, 204);

  ctx.save();
  ctx.shadowColor = '#ff7d26';
  ctx.shadowBlur = 18;
  ctx.strokeStyle = '#ffcb74';
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 22, 724, 180);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 58px "Noto Sans Georgian", "DejaVu Sans", sans-serif';
  ctx.save();
  ctx.shadowColor = '#ff7d1a';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#ffcf76';
  ctx.fillText('ხინკალი • შაურმა', 384, 92);
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#fff3d6';
  ctx.fillText('ხინკალი • შაურმა', 384, 92);
  ctx.restore();

  ctx.font = '700 30px "DejaVu Sans", sans-serif';
  ctx.save();
  ctx.shadowColor = '#00bcd4';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#6cf7f2';
  ctx.fillText('KHINKALI  •  SHAWARMA  •  BORJOMI', 384, 158);
  ctx.restore();

  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function makeCartSignTexture(disposables) {
  const [canvas, ctx] = makeCanvas(768, 224);
  const bg = ctx.createLinearGradient(0, 0, 0, 224);
  bg.addColorStop(0, '#3a1a12');
  bg.addColorStop(1, '#22100c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 768, 224);

  ctx.strokeStyle = '#d4a05a';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 748, 204);

  ctx.save();
  ctx.shadowColor = '#c45a2a';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = '#f0c27a';
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 22, 724, 180);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 62px "Noto Sans Georgian", "DejaVu Sans", sans-serif';
  ctx.save();
  ctx.shadowColor = '#d45a22';
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#ffd089';
  ctx.fillText('ჩურჩხელა', 384, 88);
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#fff4dc';
  ctx.fillText('ჩურჩხელა', 384, 88);
  ctx.restore();

  ctx.font = '700 30px "DejaVu Sans", sans-serif';
  ctx.save();
  ctx.shadowColor = '#c45ad4';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#f0b4e8';
  ctx.fillText('CHURCHKHELA  •  PELAMUSHI', 384, 158);
  ctx.restore();

  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function makeAwningStripeTexture(disposables) {
  const [canvas, ctx] = makeCanvas(256, 128);
  const stripes = 8;
  const sw = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#8c2432' : '#efe3c8';
    ctx.fillRect(i * sw, 0, sw, 128);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 108, 256, 20);
  return registerTexture(new THREE.CanvasTexture(canvas), disposables, { repeatX: 2, repeatY: 1 });
}

function makeViewpointPlaqueTexture(disposables) {
  const [canvas, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = '#122138';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#dfae54';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 36px "Noto Sans Georgian", "DejaVu Sans", sans-serif';
  ctx.fillStyle = '#73f9f2';
  ctx.fillText('ალფაბეტის კოშკი', 256, 68);
  ctx.font = '700 24px "DejaVu Sans", sans-serif';
  ctx.fillStyle = '#ffe09b';
  ctx.fillText('ALPHABET TOWER VIEWPOINT', 256, 122);
  ctx.font = '600 18px "DejaVu Sans", sans-serif';
  ctx.fillStyle = '#9ec7e8';
  ctx.fillText('130M • DNA GEORGIAN SCRIPT • 2012', 256, 158);
  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function makeLighthouseStripeTexture(disposables) {
  const [canvas, ctx] = makeCanvas(128, 512);
  const bands = 6;
  const bh = 512 / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ede6d8' : '#b83232';
    ctx.fillRect(0, i * bh, 128, bh);
  }
  return registerTexture(new THREE.CanvasTexture(canvas), disposables);
}

function createStreetFoodStand(disposables, mats, textures) {
  const { creamStoneMat, trimWoodMat, oakBenchMat, ironMat, brassMat, lampGlassMat } = mats;
  const { foodSignTex, awningTex, warmHaloTex, spillTex } = textures;
  const trackGeo = (g) => {
    disposables.geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    disposables.materials.push(m);
    return m;
  };

  const stand = new THREE.Group();
  stand.position.set(FOOD_STAND_POS.x, 0, FOOD_STAND_POS.z);

  // Base counter & tiled front facade
  const baseBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.45, 1.02, 1.52)), trimWoodMat);
  baseBody.position.set(0, 0.51, 0);
  baseBody.castShadow = true;
  baseBody.receiveShadow = true;
  stand.add(baseBody);

  const frontTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.2, 0.72, 0.08)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#8f3a29', roughness: 0.68, metalness: 0.08 }))
  );
  frontTrim.position.set(0, 0.48, 0.76);
  stand.add(frontTrim);

  // Countertop slab overhanging slightly on the customer side (+Z)
  const counterTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.62, 0.1, 1.78)), creamStoneMat);
  counterTop.position.set(0, 1.05, 0.08);
  counterTop.castShadow = true;
  counterTop.receiveShadow = true;
  stand.add(counterTop);

  // Rear half-wall shelving backing
  const backPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.45, 1.45, 0.14)), trimWoodMat);
  backPanel.position.set(0, 1.72, -0.7);
  stand.add(backPanel);

  // Four corner canopy posts
  const postGeo = trackGeo(new THREE.BoxGeometry(0.09, 2.55, 0.09));
  for (const px of [-1.62, 1.62]) {
    for (const pz of [-0.68, 0.68]) {
      const post = new THREE.Mesh(postGeo, ironMat);
      post.position.set(px, 1.275, pz);
      post.castShadow = true;
      stand.add(post);
    }
  }

  // Striped pitched Georgian street-food awning
  const awningMat = trackMat(new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.78, side: THREE.DoubleSide }));
  const awningRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.85, 0.12, 2.38)), awningMat);
  awningRoof.position.set(0, 2.58, 0.18);
  awningRoof.rotation.x = 0.2;
  awningRoof.castShadow = true;
  stand.add(awningRoof);

  // Glowing overhead signboard ("ხინკალი • შაურმა")
  const signBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.75, 0.82, 0.12)), ironMat);
  signBack.position.set(0, 3.04, 0.78);
  stand.add(signBack);

  const signFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.62, 0.74)),
    trackMat(new THREE.MeshBasicMaterial({ map: foodSignTex, fog: false }))
  );
  signFace.position.set(0, 3.04, 0.848);
  stand.add(signFace);

  const signHalo = new THREE.Sprite(
    trackMat(
      new THREE.SpriteMaterial({
        map: warmHaloTex,
        color: '#ffba66',
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    )
  );
  signHalo.position.set(0, 3.04, 0.96);
  signHalo.scale.set(4.2, 1.7, 1);
  stand.add(signHalo);

  // Spinning vertical shawarma spit + warm ceramic heater
  const spitGroup = new THREE.Group();
  spitGroup.position.set(-1.05, 1.56, 0.08);
  const spitRod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.98, 8)), brassMat);
  spitGroup.add(spitRod);

  const meatMat = trackMat(new THREE.MeshStandardMaterial({ color: '#9c5626', roughness: 0.72, metalness: 0.05 }));
  const meatCone = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.1, 0.68, 12)), meatMat);
  meatCone.position.y = 0.02;
  spitGroup.add(meatCone);
  stand.add(spitGroup);

  const heaterBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 0.68, 0.22)),
    trackMat(new THREE.MeshBasicMaterial({ color: '#ff6f28', fog: false }))
  );
  heaterBar.position.set(-1.32, 1.56, 0.08);
  stand.add(heaterBar);

  // Copper steaming khinkali pot on counter
  const potMat = trackMat(new THREE.MeshStandardMaterial({ color: '#b8683a', roughness: 0.34, metalness: 0.78 }));
  const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.24, 0.32, 14)), potMat);
  pot.position.set(0.95, 1.26, 0.12);
  stand.add(pot);

  const steamPuffs = [];
  for (let i = 0; i < 3; i++) {
    const sm = trackMat(
      new THREE.SpriteMaterial({
        map: warmHaloTex,
        color: '#eef6ff',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        fog: false,
      })
    );
    const puff = new THREE.Sprite(sm);
    puff.position.set(0.95 + (i - 1) * 0.08, 1.52 + i * 0.16, 0.12);
    puff.scale.set(0.35, 0.35, 1);
    stand.add(puff);
    steamPuffs.push({ sprite: puff, mat: sm, offset: i * 0.7 });
  }

  // Plate of 5 pinched khinkali dumplings
  const plate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.04, 0.42)), oakBenchMat);
  plate.position.set(0.05, 1.12, 0.42);
  stand.add(plate);

  const khinPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.075, 0.01),
    new THREE.Vector2(0.09, 0.055),
    new THREE.Vector2(0.045, 0.1),
    new THREE.Vector2(0.025, 0.135),
    new THREE.Vector2(0.0, 0.13),
  ];
  const khinGeo = trackGeo(new THREE.LatheGeometry(khinPts, 10));
  const khinMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f1e4c9', roughness: 0.82 }));
  [
    [-0.18, 0.34],
    [0.02, 0.34],
    [0.22, 0.34],
    [-0.08, 0.5],
    [0.14, 0.5],
  ].forEach(([kx, kz]) => {
    const k = new THREE.Mesh(khinGeo, khinMat);
    k.position.set(0.05 + kx, 1.14, kz);
    stand.add(k);
  });

  // Row of chilled green-teal Borjomi bottles
  const borjomiGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.048, 0.28, 8));
  const borjomiMat = trackMat(new THREE.MeshStandardMaterial({ color: '#27a39b', roughness: 0.22, metalness: 0.18 }));
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(borjomiGeo, borjomiMat);
    b.position.set(-0.62 + i * 0.13, 1.24, 0.56);
    stand.add(b);
  }

  // Friendly stylized street vendor behind the counter
  const vendor = new THREE.Group();
  vendor.position.set(0.15, 0, -0.34);
  const apronMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f0e9db', roughness: 0.85 }));
  const shirtMat = trackMat(new THREE.MeshStandardMaterial({ color: '#2b475e', roughness: 0.78 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d8a684', roughness: 0.72 }));
  const capMat = trackMat(new THREE.MeshStandardMaterial({ color: '#241c18', roughness: 0.86 }));

  const vTorso = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.2, 0.56, 10)), shirtMat);
  vTorso.position.y = 1.26;
  vendor.add(vTorso);
  const vApron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.52, 0.12)), apronMat);
  vApron.position.set(0, 1.2, 0.16);
  vendor.add(vApron);
  const vHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 12, 10)), skinMat);
  vHead.position.y = 1.72;
  vendor.add(vHead);
  const vCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.17, 0.08, 12)), capMat);
  vCap.position.y = 1.84;
  vendor.add(vCap);
  const vBrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.03, 0.14)), capMat);
  vBrim.position.set(0, 1.8, 0.15);
  vendor.add(vBrim);
  const vArmR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.36, 0.1)), shirtMat);
  vArmR.position.set(0.28, 1.32, 0.12);
  vArmR.rotation.x = -0.6;
  vendor.add(vArmR);
  stand.add(vendor);

  // Warm hanging string-light bulbs along front eaves
  const bulbGeo = trackGeo(new THREE.SphereGeometry(0.055, 8, 6));
  for (let i = 0; i < 6; i++) {
    const bx = -1.5 + i * 0.6;
    const bulb = new THREE.Mesh(bulbGeo, lampGlassMat);
    bulb.position.set(bx, 2.32, 0.92);
    stand.add(bulb);
  }

  // Warm sidewalk light spill + interactive proximity ground ring
  const spillMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: spillTex,
      color: '#ffbe68',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const spill = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.4, 3.0)), spillMat);
  spill.rotation.x = -Math.PI * 0.5;
  spill.position.set(0, 0.014, 1.85);
  stand.add(spill);

  const ringMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffc668',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.62, 0.74, 36)), ringMat);
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.set(0, 0.018, 1.5);
  stand.add(ring);

  const light = new THREE.PointLight('#ffac52', 0, 10.5, 1.45);
  light.position.set(0, 2.25, 1.15);
  stand.add(light);

  return { group: stand, spitGroup, steamPuffs, vendor, vArmR, ringMat, light };
}

function createChurchkhelaCart(disposables, mats, textures) {
  const { creamStoneMat, trimWoodMat, oakBenchMat, ironMat, brassMat, lampGlassMat } = mats;
  const { cartSignTex, warmHaloTex, spillTex } = textures;
  const trackGeo = (g) => {
    disposables.geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    disposables.materials.push(m);
    return m;
  };

  const cart = new THREE.Group();
  cart.position.set(CART_POS.x, 0, CART_POS.z);

  const woodMat = oakBenchMat;
  const darkWoodMat = trimWoodMat;
  const wheelMat = trackMat(new THREE.MeshStandardMaterial({ color: '#2a221c', roughness: 0.72, metalness: 0.18 }));
  const churchkhelaMat = trackMat(new THREE.MeshStandardMaterial({ color: '#7a3d22', roughness: 0.78, metalness: 0.04 }));
  const walnutMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c4a06a', roughness: 0.7 }));
  const pelamushiMat = trackMat(new THREE.MeshStandardMaterial({ color: '#5a2140', roughness: 0.42, metalness: 0.08 }));
  const potMat = trackMat(new THREE.MeshStandardMaterial({ color: '#8a4a32', roughness: 0.38, metalness: 0.55 }));
  const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: '#8c2f3a', roughness: 0.8, side: THREE.DoubleSide }));

  const bed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.62, 0.16, 1.08)), woodMat);
  bed.position.set(0, 0.62, 0);
  bed.castShadow = true;
  bed.receiveShadow = true;
  cart.add(bed);

  const apron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.58, 0.42, 0.08)), darkWoodMat);
  apron.position.set(0, 0.38, 0.52);
  cart.add(apron);

  const sideL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.38, 1.02)), darkWoodMat);
  sideL.position.set(-0.78, 0.38, 0);
  cart.add(sideL);
  const sideR = sideL.clone();
  sideR.position.x = 0.78;
  cart.add(sideR);

  const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.72, 0.06, 1.18)), creamStoneMat);
  counter.position.set(0, 0.73, 0.02);
  counter.castShadow = true;
  cart.add(counter);

  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 14));
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 10));
  for (const wx of [-0.72, 0.72]) {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.rotation.z = Math.PI * 0.5;
    wheel.position.set(wx, 0.28, 0.18);
    wheel.castShadow = true;
    cart.add(wheel);
    const hub = new THREE.Mesh(hubGeo, brassMat);
    hub.rotation.z = Math.PI * 0.5;
    hub.position.set(wx, 0.28, 0.18);
    cart.add(hub);
  }

  const handle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.08, 0.72)), woodMat);
  handle.position.set(0, 0.78, -0.82);
  handle.rotation.x = 0.28;
  cart.add(handle);

  const postGeo = trackGeo(new THREE.BoxGeometry(0.06, 1.72, 0.06));
  for (const px of [-0.72, 0.72]) {
    const post = new THREE.Mesh(postGeo, ironMat);
    post.position.set(px, 1.52, -0.38);
    post.castShadow = true;
    cart.add(post);
  }

  const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.78, 0.06, 1.22)), canopyMat);
  canopy.position.set(0, 2.38, -0.08);
  canopy.rotation.x = 0.12;
  canopy.castShadow = true;
  cart.add(canopy);

  const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.04, 0.04)), brassMat);
  rail.position.set(0, 2.18, 0.18);
  cart.add(rail);

  const hangGroup = new THREE.Group();
  hangGroup.position.set(0, 2.16, 0.18);
  const stringGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.62, 7));
  const beadGeo = trackGeo(new THREE.SphereGeometry(0.028, 7, 6));
  const hangers = [];
  for (let i = 0; i < 7; i++) {
    const hanger = new THREE.Group();
    hanger.position.set(-0.54 + i * 0.18, 0, (i % 2) * 0.04);
    const stick = new THREE.Mesh(stringGeo, churchkhelaMat);
    stick.position.y = -0.34;
    hanger.add(stick);
    const bead = new THREE.Mesh(beadGeo, walnutMat);
    bead.position.y = -0.66;
    hanger.add(bead);
    hangGroup.add(hanger);
    hangers.push(hanger);
  }
  cart.add(hangGroup);

  const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.15, 0.2, 12)), potMat);
  pot.position.set(0.42, 0.86, 0.18);
  cart.add(pot);
  const pudding = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 12)), pelamushiMat);
  pudding.position.set(0.42, 0.96, 0.18);
  cart.add(pudding);
  const spoon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.22, 0.03)), woodMat);
  spoon.position.set(0.52, 1.04, 0.18);
  spoon.rotation.z = 0.4;
  cart.add(spoon);

  const tray = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.03, 0.28)), woodMat);
  tray.position.set(-0.38, 0.78, 0.28);
  cart.add(tray);
  for (let i = 0; i < 3; i++) {
    const sample = new THREE.Mesh(stringGeo, churchkhelaMat);
    sample.rotation.z = Math.PI * 0.5;
    sample.scale.set(1, 0.55, 1);
    sample.position.set(-0.5 + i * 0.12, 0.82, 0.28);
    cart.add(sample);
  }

  const signBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.48, 0.08)), ironMat);
  signBack.position.set(0, 2.62, 0.42);
  cart.add(signBack);
  const signFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.34, 0.42)),
    trackMat(new THREE.MeshBasicMaterial({ map: cartSignTex, fog: false }))
  );
  signFace.position.set(0, 2.62, 0.465);
  cart.add(signFace);

  const signHalo = new THREE.Sprite(
    trackMat(
      new THREE.SpriteMaterial({
        map: warmHaloTex,
        color: '#ffb070',
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    )
  );
  signHalo.position.set(0, 2.62, 0.56);
  signHalo.scale.set(2.4, 1.05, 1);
  cart.add(signHalo);

  const vendor = new THREE.Group();
  vendor.position.set(-0.08, 0, -0.42);
  const shirtMat = trackMat(new THREE.MeshStandardMaterial({ color: '#6a2d3c', roughness: 0.78 }));
  const apronMat = trackMat(new THREE.MeshStandardMaterial({ color: '#efe2c8', roughness: 0.86 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d2a07c', roughness: 0.72 }));
  const scarfMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c45a3a', roughness: 0.82 }));
  const vTorso = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.17, 0.5, 10)), shirtMat);
  vTorso.position.y = 1.18;
  vendor.add(vTorso);
  const vApron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.46, 0.1)), apronMat);
  vApron.position.set(0, 1.12, 0.14);
  vendor.add(vApron);
  const vHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.145, 12, 10)), skinMat);
  vHead.position.y = 1.58;
  vendor.add(vHead);
  const vScarf = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.155, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), scarfMat);
  vScarf.position.y = 1.62;
  vendor.add(vScarf);
  const vArmR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.32, 0.08)), shirtMat);
  vArmR.position.set(0.24, 1.22, 0.1);
  vArmR.rotation.x = -0.55;
  vendor.add(vArmR);
  cart.add(vendor);

  const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.05, 8, 6)), lampGlassMat);
  bulb.position.set(0.62, 2.22, 0.28);
  cart.add(bulb);

  const spillMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: spillTex,
      color: '#ffb070',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const spill = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.6, 2.1)), spillMat);
  spill.rotation.x = -Math.PI * 0.5;
  spill.position.set(0, 0.014, 1.35);
  cart.add(spill);

  const ringMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#e8a05a',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.5, 0.6, 32)), ringMat);
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.set(0, 0.018, 1.22);
  cart.add(ring);

  const light = new THREE.PointLight('#ffb06a', 0, 8.4, 1.5);
  light.position.set(0, 2.05, 0.55);
  cart.add(light);

  return { group: cart, hangGroup, hangers, vendor, vArmR, ringMat, light };
}

function createStrayDog(disposables) {
  const trackGeo = (g) => {
    disposables.geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    disposables.materials.push(m);
    return m;
  };

  const coatMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c98c4b', roughness: 0.85 }));
  const creamMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f0dfc2', roughness: 0.88 }));
  const darkMat = trackMat(new THREE.MeshStandardMaterial({ color: '#2b1e16', roughness: 0.65 }));
  const collarMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1b2630', roughness: 0.5 }));
  const tagMat = trackMat(new THREE.MeshBasicMaterial({ color: '#45f5ec', fog: false }));
  const eyeMat = trackMat(new THREE.MeshBasicMaterial({ color: '#121010', fog: false }));

  const root = new THREE.Group();
  root.name = 'BatumiStrayDog_Kupata';

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Rounded cozy torso
  const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.28, 0.62)), coatMat);
  body.position.set(0, 0.36, 0);
  body.castShadow = true;
  bodyPivot.add(body);

  const chest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.22, 0.14)), creamMat);
  chest.position.set(0, 0.34, 0.29);
  bodyPivot.add(chest);

  const collar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.055, 10)), collarMat);
  collar.rotation.x = Math.PI * 0.35;
  collar.position.set(0, 0.45, 0.26);
  bodyPivot.add(collar);

  const tag = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.032, 8, 6)), tagMat);
  tag.position.set(0, 0.39, 0.36);
  bodyPivot.add(tag);

  // Head group with snout, floppy ears & expressive dark eyes
  const head = new THREE.Group();
  head.position.set(0, 0.52, 0.34);
  bodyPivot.add(head);

  const skull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.25, 0.23, 0.24)), coatMat);
  skull.castShadow = true;
  head.add(skull);

  const snout = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.11, 0.16)), creamMat);
  snout.position.set(0, -0.04, 0.16);
  head.add(snout);

  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.036, 8, 6)), darkMat);
  nose.position.set(0, -0.01, 0.245);
  head.add(nose);

  for (const ex of [-0.065, 0.065]) {
    const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.022, 6, 6)), eyeMat);
    eye.position.set(ex, 0.04, 0.125);
    head.add(eye);
  }

  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.15, 0.11)), darkMat);
    ear.position.set(sx * 0.14, 0.02, -0.01);
    ear.rotation.z = sx * 0.32;
    head.add(ear);
  }

  // Four pivoted legs with cream paws
  const legGeo = trackGeo(new THREE.BoxGeometry(0.085, 0.26, 0.09));
  const pawGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.055, 0.12));
  const makeLeg = (lx, lz) => {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.26, lz);
    const leg = new THREE.Mesh(legGeo, coatMat);
    leg.position.y = -0.11;
    leg.castShadow = true;
    pivot.add(leg);
    const paw = new THREE.Mesh(pawGeo, creamMat);
    paw.position.set(0, -0.23, 0.025);
    pivot.add(paw);
    bodyPivot.add(pivot);
    return pivot;
  };
  const legs = {
    fl: makeLeg(-0.11, 0.22),
    fr: makeLeg(0.11, 0.22),
    bl: makeLeg(-0.11, -0.22),
    br: makeLeg(0.11, -0.22),
  };

  // Pivoted wagging tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.45, -0.28);
  const tail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.065, 0.28)), coatMat);
  tail.position.set(0, 0.08, -0.11);
  tail.rotation.x = 0.58;
  tailPivot.add(tail);
  const tailTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.04, 6, 6)), creamMat);
  tailTip.position.set(0, 0.16, -0.22);
  tailPivot.add(tailTip);
  bodyPivot.add(tailPivot);

  // Subtle proximity ring on the stone paving
  const ringMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#45f5ec',
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.46, 0.55, 32)), ringMat);
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.015;
  root.add(ring);

  return { root, bodyPivot, head, legs, tailPivot, ringMat };
}

function createLighthouse(disposables, ironMat, darkSlateMat, lampGlassMat, warmHaloTex, stripeTex) {
  const trackGeo = (g) => {
    disposables.geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    disposables.materials.push(m);
    return m;
  };

  const lh = new THREE.Group();
  lh.position.set(LIGHTHOUSE_POS.x, WATER_Y, LIGHTHOUSE_POS.z);

  // Basalt stone breakwater pier jetty
  const jetty = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.5, 1.35, 18.0)), darkSlateMat);
  jetty.position.set(1.8, 0.45, -7.2);
  lh.add(jetty);

  const plinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.6, 3.1, 1.6, 12)), darkSlateMat);
  plinth.position.y = 0.8;
  lh.add(plinth);

  const tower = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.95, 1.55, 10.6, 16)),
    trackMat(new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.65, fog: false }))
  );
  tower.position.y = 6.9;
  lh.add(tower);

  const gallery = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.42, 1.25, 0.36, 14)), ironMat);
  gallery.position.y = 12.2;
  lh.add(gallery);

  const lantern = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.86, 0.86, 1.32, 12)), lampGlassMat);
  lantern.position.y = 13.02;
  lh.add(lantern);

  const roof = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(1.18, 1.15, 12)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#a82c2c', roughness: 0.55, fog: false }))
  );
  roof.position.y = 14.2;
  lh.add(roof);

  // Rotating volumetric dual light beam sweeping over the Black Sea
  const beamPivot = new THREE.Group();
  beamPivot.position.y = 13.02;
  const coneGeo = trackGeo(new THREE.ConeGeometry(2.6, 20.0, 18, 1, true));
  coneGeo.translate(0, -10.0, 0);
  coneGeo.rotateX(Math.PI * 0.5);
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffe6a3',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
  );
  const beamA = new THREE.Mesh(coneGeo, beamMat);
  const beamB = new THREE.Mesh(coneGeo, beamMat);
  beamB.rotation.y = Math.PI;
  beamPivot.add(beamA, beamB);
  lh.add(beamPivot);

  const beaconHalo = new THREE.Sprite(
    trackMat(
      new THREE.SpriteMaterial({
        map: warmHaloTex,
        color: '#ffe6a0',
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    )
  );
  beaconHalo.position.y = 13.02;
  beaconHalo.scale.set(5.4, 5.4, 1);
  lh.add(beaconHalo);

  return { group: lh, beamPivot, beaconHalo };
}

function createViewpointPedestal(disposables, ironMat, brassMat, plaqueTex) {
  const trackGeo = (g) => {
    disposables.geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    disposables.materials.push(m);
    return m;
  };

  const vp = new THREE.Group();
  vp.position.set(ALPHABET_VIEWPOINT_POS.x, 0, ALPHABET_VIEWPOINT_POS.z);

  const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 0.14, 12)), ironMat);
  base.position.y = 0.07;
  vp.add(base);

  const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 1.15, 10)), ironMat);
  pole.position.y = 0.68;
  vp.add(pole);

  // Brass scenic telescope aimed directly toward Alphabet Tower
  const scope = new THREE.Group();
  scope.position.y = 1.32;
  scope.lookAt(ALPHABET_TOWER_POS.x - ALPHABET_VIEWPOINT_POS.x, 6.2, ALPHABET_TOWER_POS.z - ALPHABET_VIEWPOINT_POS.z);
  const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.075, 0.055, 0.52, 10)), brassMat);
  barrel.rotation.x = Math.PI * 0.5;
  scope.add(barrel);
  const eyepiece = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.045, 0.14, 8)), ironMat);
  eyepiece.rotation.x = Math.PI * 0.5;
  eyepiece.position.z = -0.3;
  scope.add(eyepiece);
  vp.add(scope);

  // Angled glowing viewpoint info plaque beside the telescope
  const plaquePost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.88, 0.08)), ironMat);
  plaquePost.position.set(-0.66, 0.44, 0.1);
  vp.add(plaquePost);
  const plaque = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.86, 0.34, 0.05)),
    trackMat(new THREE.MeshBasicMaterial({ map: plaqueTex, fog: false }))
  );
  plaque.position.set(-0.66, 0.96, 0.08);
  plaque.rotation.x = -0.58;
  plaque.rotation.y = Math.PI; // faces north (-Z) toward approaching player!
  vp.add(plaque);

  const ringMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#5ef2ee',
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.58, 0.72, 36)), ringMat);
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.set(-0.18, 0.018, -0.82);
  vp.add(ring);

  return { group: vp, ringMat };
}

// ---------- Helper Builders ----------

function createPalmTree(disposables, trunkMat, frondMat, height = 5.4, lean = 0.55, yaw = 0, seed = 1) {
  const rand = mulberry32(seed);
  const palm = new THREE.Group();
  palm.rotation.y = yaw;

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(lean * 0.28, height * 0.34, (rand() - 0.5) * 0.25),
    new THREE.Vector3(lean * 0.72, height * 0.7, (rand() - 0.5) * 0.3),
    new THREE.Vector3(lean, height, 0),
  ]);
  const trunkGeo = new THREE.TubeGeometry(curve, 12, 0.145, 7, false);
  // Subtle taper from base to crown
  const posAttr = trunkGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vy = posAttr.getY(i);
    const t = clamp(vy / height, 0, 1);
    const center = curve.getPointAt(t);
    const taper = 1.18 - t * 0.52;
    posAttr.setXYZ(
      i,
      center.x + (posAttr.getX(i) - center.x) * taper,
      vy,
      center.z + (posAttr.getZ(i) - center.z) * taper
    );
  }
  trunkGeo.computeVertexNormals();
  disposables.geometries.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  palm.add(trunk);

  // Shared curved frond blade geometry
  const crown = new THREE.Group();
  crown.position.set(lean, height - 0.05, 0);
  palm.add(crown);

  const frondShape = new THREE.PlaneGeometry(0.62, 2.35, 2, 7);
  frondShape.translate(0, 1.175, 0);
  const fPos = frondShape.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const u = fPos.getY(i) / 2.35; // 0..1 base to tip
    const widthScale = Math.sin(clamp(u, 0.04, 1) * Math.PI);
    fPos.setX(i, fPos.getX(i) * (0.25 + widthScale * 0.95));
    // Arch upward then droop gracefully
    fPos.setZ(i, Math.sin(u * Math.PI * 0.9) * 0.25 - u * u * 1.15);
  }
  frondShape.computeVertexNormals();
  disposables.geometries.push(frondShape);

  const frondCount = 10;
  for (let i = 0; i < frondCount; i++) {
    const holder = new THREE.Group();
    const angle = (i / frondCount) * TAU + (rand() - 0.5) * 0.25;
    holder.rotation.y = angle;
    const pitch = i % 2 === 0 ? 1.02 + rand() * 0.16 : 0.72 + rand() * 0.18;
    const leaf = new THREE.Mesh(frondShape, frondMat);
    leaf.rotation.x = pitch;
    holder.add(leaf);
    crown.add(holder);
  }

  return { group: palm, crown, baseSeed: seed * 0.7 };
}

function createBench(disposables, woodMat, ironMat, brassMat) {
  const bench = new THREE.Group();

  // Slanted decorative cast-iron leg frames
  const frameGeo = new THREE.BoxGeometry(0.06, 0.44, 0.06);
  const seatBarGeo = new THREE.BoxGeometry(0.06, 0.055, 0.56);
  const backBarGeo = new THREE.BoxGeometry(0.055, 0.52, 0.055);
  const armGeo = new THREE.BoxGeometry(0.06, 0.04, 0.5);
  const armPostGeo = new THREE.BoxGeometry(0.045, 0.24, 0.045);
  const slatSeatGeo = new THREE.BoxGeometry(1.52, 0.036, 0.1);
  const slatBackGeo = new THREE.BoxGeometry(1.52, 0.092, 0.032);
  const boltGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.045, 6);
  disposables.geometries.push(
    frameGeo,
    seatBarGeo,
    backBarGeo,
    armGeo,
    armPostGeo,
    slatSeatGeo,
    slatBackGeo,
    boltGeo
  );

  for (const sx of [-0.64, 0.64]) {
    const frontLeg = new THREE.Mesh(frameGeo, ironMat);
    frontLeg.position.set(sx, 0.22, 0.22);
    frontLeg.castShadow = true;
    bench.add(frontLeg);

    const backLeg = new THREE.Mesh(frameGeo, ironMat);
    backLeg.position.set(sx, 0.22, -0.22);
    backLeg.castShadow = true;
    bench.add(backLeg);

    const seatBar = new THREE.Mesh(seatBarGeo, ironMat);
    seatBar.position.set(sx, 0.44, 0);
    bench.add(seatBar);

    const backBar = new THREE.Mesh(backBarGeo, ironMat);
    backBar.position.set(sx, 0.68, -0.27);
    backBar.rotation.x = -0.22;
    bench.add(backBar);

    const armPost = new THREE.Mesh(armPostGeo, ironMat);
    armPost.position.set(sx, 0.56, 0.18);
    bench.add(armPost);

    const arm = new THREE.Mesh(armGeo, ironMat);
    arm.position.set(sx, 0.68, -0.02);
    bench.add(arm);
  }

  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(slatSeatGeo, woodMat);
    slat.position.set(0, 0.48, -0.17 + i * 0.115);
    slat.castShadow = true;
    slat.receiveShadow = true;
    bench.add(slat);
    for (const bx of [-0.64, 0.64]) {
      const bolt = new THREE.Mesh(boltGeo, brassMat);
      bolt.position.set(bx, 0.485, -0.17 + i * 0.115);
      bench.add(bolt);
    }
  }

  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(slatBackGeo, woodMat);
    slat.position.set(0, 0.61 + i * 0.135, -0.23 - i * 0.032);
    slat.rotation.x = -0.22;
    slat.castShadow = true;
    bench.add(slat);
  }

  return bench;
}

function createLampPost(disposables, ironMat, glassMat, haloTex, height = 3.6) {
  const lamp = new THREE.Group();

  const plinthGeo = new THREE.CylinderGeometry(0.14, 0.21, 0.65, 10);
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.095, height - 0.65, 10);
  const collarGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.08, 10);
  const crossGeo = new THREE.BoxGeometry(0.62, 0.045, 0.055);
  const capGeo = new THREE.ConeGeometry(0.22, 0.18, 6);
  const globeGeo = new THREE.SphereGeometry(0.16, 12, 10);
  disposables.geometries.push(plinthGeo, poleGeo, collarGeo, crossGeo, capGeo, globeGeo);

  const plinth = new THREE.Mesh(plinthGeo, ironMat);
  plinth.position.y = 0.325;
  plinth.castShadow = true;
  lamp.add(plinth);

  const pole = new THREE.Mesh(poleGeo, ironMat);
  pole.position.y = 0.65 + (height - 0.65) * 0.5;
  pole.castShadow = true;
  lamp.add(pole);

  const collar = new THREE.Mesh(collarGeo, ironMat);
  collar.position.y = height - 0.3;
  lamp.add(collar);

  const cross = new THREE.Mesh(crossGeo, ironMat);
  cross.position.y = height - 0.12;
  lamp.add(cross);

  const bulbs = [];
  for (const ox of [-0.28, 0.28]) {
    const globe = new THREE.Mesh(globeGeo, glassMat);
    globe.position.set(ox, height + 0.06, 0);
    lamp.add(globe);

    const cap = new THREE.Mesh(capGeo, ironMat);
    cap.position.set(ox, height + 0.24, 0);
    lamp.add(cap);

    const spriteMat = new THREE.SpriteMaterial({
      map: haloTex,
      color: '#ffce7a',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    disposables.materials.push(spriteMat);
    const halo = new THREE.Sprite(spriteMat);
    halo.position.set(ox, height + 0.06, 0);
    halo.scale.set(1.55, 1.55, 1);
    lamp.add(halo);
    bulbs.push(halo);
  }

  // Soft warm golden light pool painted onto paving beneath the post
  const poolGeo = new THREE.PlaneGeometry(4.4, 4.4);
  poolGeo.rotateX(-Math.PI * 0.5);
  disposables.geometries.push(poolGeo);
  const poolMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    color: '#ffbb62',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposables.materials.push(poolMat);
  const pool = new THREE.Mesh(poolGeo, poolMat);
  pool.position.y = 0.015;
  lamp.add(pool);

  return { group: lamp, bulbs, poolMat };
}

function createAliNinoFigure(disposables, mat, isNino) {
  // Iconic layered horizontal metal louver slices so twilight/water gleams right through!
  const fig = new THREE.Group();
  const sliceCount = 15;
  // Approximate silhouette widths from feet -> knees -> waist -> torso -> shoulders -> head
  const profile = isNino
    ? [0.55, 0.62, 0.72, 0.85, 0.94, 0.76, 0.62, 0.58, 0.72, 0.84, 0.8, 0.6, 0.28, 0.44, 0.34]
    : [0.62, 0.58, 0.62, 0.68, 0.72, 0.74, 0.78, 0.84, 0.94, 1.0, 0.92, 0.68, 0.32, 0.46, 0.36];
  const height = isNino ? 4.95 : 5.25;
  const sliceH = 0.14;
  const spacing = height / sliceCount;

  const baseGeo = new THREE.BoxGeometry(1.0, sliceH, 0.66);
  disposables.geometries.push(baseGeo);

  for (let i = 0; i < sliceCount; i++) {
    const w = profile[i];
    const slice = new THREE.Mesh(baseGeo, mat);
    slice.scale.set(w, 1, 0.7 + w * 0.45);
    slice.position.y = 0.18 + i * spacing;
    // Slight leaning tender posture toward partner
    const lean = Math.sin((i / (sliceCount - 1)) * Math.PI) * 0.18;
    slice.position.x = isNino ? -lean : lean;
    fig.add(slice);
  }
  return fig;
}

function createJohnsonFallback(disposables) {
  const trackGeo = (g) => {
    disposables.geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    disposables.materials.push(m);
    return m;
  };
  const root = new THREE.Group();
  root.name = 'HarryJohnson_Fallback';
  const coatMat = trackMat(new THREE.MeshStandardMaterial({ color: '#145852', roughness: 0.72 }));
  const burgMat = trackMat(new THREE.MeshStandardMaterial({ color: '#5b1322', roughness: 0.74 }));
  const tealMat = trackMat(new THREE.MeshStandardMaterial({ color: '#149a94', roughness: 0.42 }));
  const goldMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e6b84c', metalness: 0.85, roughness: 0.25 }));
  const beardMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d8d6d2', roughness: 0.88 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d2a282', roughness: 0.72 }));

  const coat = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.25, 0.92, 12)), coatMat);
  coat.position.y = 0.96;
  coat.castShadow = true;
  root.add(coat);
  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.12, 12, 10)), skinMat);
  head.position.y = 1.60;
  root.add(head);
  const beard = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.10, 0.19, 10)), beardMat);
  beard.position.set(0, 1.48, 0.06);
  beard.rotation.x = Math.PI;
  root.add(beard);
  const brim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.025, 16)), burgMat);
  brim.position.y = 1.71;
  root.add(brim);
  const crown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.13, 0.105, 0.21, 16)), burgMat);
  crown.position.y = 1.82;
  root.add(crown);
  const band = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.112, 0.112, 0.055, 16)), tealMat);
  band.position.y = 1.75;
  root.add(band);
  const feather = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.032, 0.30, 6)), tealMat);
  feather.position.set(0.12, 1.94, 0.0);
  feather.rotation.z = -0.25;
  root.add(feather);
  const cane = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.010, 0.88, 8)), goldMat);
  cane.position.set(-0.27, 0.44, 0.10);
  root.add(cane);
  return { root, anim: null, isFallback: true };
}

// ---------- Main Export: Batumi Boulevard Seafront Terrace ----------

export function buildBatumiBoulevard(scene, { johnsonActor = null } = {}) {
  const group = new THREE.Group();
  group.name = 'BatumiBoulevard';

  const disposables = {
    geometries: [],
    materials: [],
    textures: [],
  };

  const trackGeo = (g) => {
    disposables.geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    disposables.materials.push(m);
    return m;
  };

  // Shared procedural textures
  const paverTex = makeStonePaverTextures(disposables);
  const brickTex = makeBrickFacadeTexture(disposables);
  const wainscotTex = makeWainscotTexture(disposables);
  const neonSignTex = makeNeonFacadeSignTexture(disposables);
  const winTex0 = makeWarmWindowTexture(disposables, 0);
  const winTex1 = makeWarmWindowTexture(disposables, 1);
  const doorPlaqueTex = makeDoorPlaqueTexture(disposables);
  const spillTex = makeThresholdSpillTexture(disposables);
  const skyTex = makeSkyDomeTexture(disposables);
  const seaRippleTex = makeSeaRippleTexture(disposables);
  const alphaTex = makeAlphabetStripTexture(disposables);
  const skylineTexA = makeSkylineWindowTexture(disposables, 101);
  const skylineTexB = makeSkylineWindowTexture(disposables, 209);
  const warmHaloTex = makeSoftGlowSpriteTexture(disposables, 'rgba(255,222,146,0.95)', 'rgba(255,148,40,0)');
  const coolHaloTex = makeSoftGlowSpriteTexture(disposables, 'rgba(130,224,255,0.95)', 'rgba(28,96,210,0)');
  const foodSignTex = makeFoodSignTexture(disposables);
  const cartSignTex = makeCartSignTexture(disposables);
  const awningTex = makeAwningStripeTexture(disposables);
  const viewpointPlaqueTex = makeViewpointPlaqueTexture(disposables);
  const lighthouseStripeTex = makeLighthouseStripeTexture(disposables);

  // Shared PBR materials
  const paverMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: paverTex.map,
      roughnessMap: paverTex.roughnessMap,
      roughness: 0.82,
      metalness: 0.08,
      color: '#ffffff',
    })
  );
  const PAVER_DRY = { roughness: 0.82, metalness: 0.08, color: new THREE.Color('#ffffff') };
  const creamStoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#c4b8a4', roughness: 0.78, metalness: 0.04 })
  );
  const darkSlateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#2b323d', roughness: 0.65, metalness: 0.15 })
  );
  const brickMat = trackMat(
    new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.88, metalness: 0.04 })
  );
  const wainscotMat = trackMat(
    new THREE.MeshStandardMaterial({ map: wainscotTex, roughness: 0.64, metalness: 0.08 })
  );
  const trimWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#2d1a0f', roughness: 0.56, metalness: 0.1 })
  );
  const oakBenchMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#704422', roughness: 0.58, metalness: 0.06 })
  );
  const ironMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1b1f25', roughness: 0.42, metalness: 0.76 })
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e0ad4e', roughness: 0.24, metalness: 0.88 })
  );
  const lampGlassMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#ffe8b5', fog: false })
  );
  const hedgeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1c3b28', roughness: 0.92, metalness: 0.02 })
  );
  const palmTrunkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#423022', roughness: 0.92 })
  );
  const palmFrondMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#18362a',
      emissive: '#081b1a',
      emissiveIntensity: 0.35,
      roughness: 0.78,
      side: THREE.DoubleSide,
    })
  );

  // ---------- 1. Twilight Sky Dome (Radius 58 fits cleanly inside camera.far=120) ----------
  const skyDomeMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  const skyDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(58, 32, 20)), skyDomeMat);
  skyDome.position.set(0, 1.5, 14.0);
  group.add(skyDome);

  // Luminous twilight moon disk hovering softly above the Black Sea
  const moonMat = trackMat(new THREE.MeshBasicMaterial({ color: '#fff3d4', fog: false }));
  const moon = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.45, 24)), moonMat);
  moon.position.set(-4.2, 12.6, 39.5);
  moon.lookAt(0, 1.8, 8.2);
  group.add(moon);

  const moonHaloMat = trackMat(
    new THREE.SpriteMaterial({
      map: warmHaloTex,
      color: '#a8d6ff',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
  );
  const moonHalo = new THREE.Sprite(moonHaloMat);
  moonHalo.position.set(-4.2, 12.6, 39.0);
  moonHalo.scale.set(11.5, 11.5, 1);
  group.add(moonHalo);

  // ---------- 2. Stone-Paved Terrace Deck & Decorative Boulevard Inlays ----------
  const deckW = TERRACE_MAX_X - TERRACE_MIN_X; // 19.0
  const deckD = TERRACE_MAX_Z - TERRACE_MIN_Z; // 11.0
  const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(deckW, 0.9, deckD)), paverMat);
  deck.position.set(0, -0.45, (TERRACE_MIN_Z + TERRACE_MAX_Z) * 0.5);
  deck.receiveShadow = true;
  group.add(deck);

  // Decorative curved promenade border & seawall edge coping
  const seawallBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(deckW + 0.3, 0.95, 0.65)), creamStoneMat);
  seawallBand.position.set(0, -0.44, TERRACE_MAX_Z - 0.15);
  seawallBand.receiveShadow = true;
  group.add(seawallBand);

  // Subtle decorative travertine promenade ring at center terrace
  const medallionOuter = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(1.75, 2.02, 32)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#9c8f7d', roughness: 0.72, side: THREE.DoubleSide }))
  );
  medallionOuter.rotation.x = -Math.PI * 0.5;
  medallionOuter.position.set(DOOR_X, 0.008, 10.6);
  medallionOuter.receiveShadow = true;
  group.add(medallionOuter);

  const puddleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1b2833',
      roughness: 0.12,
      metalness: 0.42,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );
  const puddleGeo = trackGeo(new THREE.CircleGeometry(1, 20));
  const puddleSpots = [
    { x: -2.4, z: 9.4, sx: 1.15, sz: 0.72 },
    { x: 3.6, z: 11.1, sx: 0.92, sz: 0.58 },
    { x: -8.8, z: 12.6, sx: 1.28, sz: 0.7 },
    { x: 8.1, z: 8.9, sx: 0.84, sz: 0.5 },
    { x: 0.6, z: 14.2, sx: 1.05, sz: 0.62 },
  ];
  for (const spot of puddleSpots) {
    const puddle = new THREE.Mesh(puddleGeo, puddleMat);
    puddle.rotation.x = -Math.PI * 0.5;
    puddle.position.set(spot.x, 0.012, spot.z);
    puddle.scale.set(spot.sx, spot.sz, 1);
    puddle.renderOrder = 1;
    group.add(puddle);
  }

  const RAIN_COUNT = 640;
  const rainPositions = new Float32Array(RAIN_COUNT * 6);
  const rainSpeeds = new Float32Array(RAIN_COUNT);
  const rainSeeds = new Float32Array(RAIN_COUNT);
  const spawnRainDrop = (i, yOverride = null) => {
    let x = 0;
    let z = 0;
    for (let tries = 0; tries < 8; tries++) {
      x = RAIN_VOLUME.minX + Math.random() * (RAIN_VOLUME.maxX - RAIN_VOLUME.minX);
      z = RAIN_VOLUME.minZ + Math.random() * (RAIN_VOLUME.maxZ - RAIN_VOLUME.minZ);
      if (rainDropHitsGround(x, z)) break;
    }
    const y = yOverride == null ? RAIN_VOLUME.minY + Math.random() * (RAIN_VOLUME.maxY - RAIN_VOLUME.minY) : yOverride;
    const len = 0.28 + Math.random() * 0.22;
    rainPositions[i * 6] = x;
    rainPositions[i * 6 + 1] = y;
    rainPositions[i * 6 + 2] = z;
    rainPositions[i * 6 + 3] = x - 0.035;
    rainPositions[i * 6 + 4] = y - len;
    rainPositions[i * 6 + 5] = z + 0.02;
    rainSpeeds[i] = 7.4 + Math.random() * 3.6;
    rainSeeds[i] = Math.random() * 12;
  };
  for (let i = 0; i < RAIN_COUNT; i++) spawnRainDrop(i);
  const rainGeo = trackGeo(new THREE.BufferGeometry());
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = trackMat(
    new THREE.LineBasicMaterial({
      color: '#c5ddf2',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.renderOrder = 3;
  group.add(rainLines);

  const applyRainLook = (rainIntensity) => {
    const rain = clamp(Number(rainIntensity) || 0, 0, 1);
    paverMat.roughness = PAVER_DRY.roughness - rain * 0.58;
    paverMat.metalness = PAVER_DRY.metalness + rain * 0.22;
    paverMat.color.setRGB(1 - rain * 0.38, 1 - rain * 0.34, 1 - rain * 0.26);
    puddleMat.opacity = rain * 0.74;
    rainMat.opacity = rain * 0.72;
    rainLines.visible = rain > 0.03;
  };

  const medallionInner = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.9, 1.12, 24)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#394657', roughness: 0.65, side: THREE.DoubleSide }))
  );
  medallionInner.rotation.x = -Math.PI * 0.5;
  medallionInner.position.set(DOOR_X, 0.009, 10.6);
  group.add(medallionInner);

  // Runner border path from doorway steps to center seafront overlook
  const runnerStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.6, 8.6)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#4c4642', roughness: 0.76 }))
  );
  runnerStrip.rotation.x = -Math.PI * 0.5;
  runnerStrip.position.set(DOOR_X, 0.005, 11.1);
  runnerStrip.receiveShadow = true;
  group.add(runnerStrip);

  // Curved semi-circular overlook apron bowing gently over the water behind center balustrade
  const bayFloor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(3.15, 3.25, 0.9, 24, 1, false, 0, Math.PI)),
    creamStoneMat
  );
  bayFloor.rotation.y = -Math.PI * 0.5;
  bayFloor.position.set(0, -0.45, BALUSTRADE_Z - 0.1);
  bayFloor.scale.set(0.24, 1.0, 1.0);
  group.add(bayFloor);

  // ---------- 3. Classic Cream Stone Balustrade Railing along z = 15.8 ----------
  const curbGeo = trackGeo(new THREE.BoxGeometry(deckW - 0.2, 0.22, 0.34));
  const curb = new THREE.Mesh(curbGeo, creamStoneMat);
  curb.position.set(0, 0.11, BALUSTRADE_Z);
  curb.castShadow = true;
  curb.receiveShadow = true;
  group.add(curb);

  const railTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(deckW - 0.2, 0.13, 0.38)), creamStoneMat);
  railTop.position.set(0, 0.985, BALUSTRADE_Z);
  railTop.castShadow = true;
  railTop.receiveShadow = true;
  group.add(railTop);

  // Classical hourglass balusters (InstancedMesh for crisp low draw-call silhouette!)
  const balPts = [
    new THREE.Vector2(0.085, 0.0),
    new THREE.Vector2(0.09, 0.08),
    new THREE.Vector2(0.05, 0.18),
    new THREE.Vector2(0.095, 0.34),
    new THREE.Vector2(0.048, 0.52),
    new THREE.Vector2(0.082, 0.64),
    new THREE.Vector2(0.088, 0.72),
  ];
  const balGeo = trackGeo(new THREE.LatheGeometry(balPts, 10));
  const southPositions = [];
  for (let x = -18.9; x <= 18.91; x += 0.62) {
    if (
      Math.abs(x) < 0.34 ||
      Math.abs(Math.abs(x) - 4.7) < 0.34 ||
      Math.abs(Math.abs(x) - 9.4) < 0.34 ||
      Math.abs(Math.abs(x) - 14.4) < 0.34 ||
      Math.abs(Math.abs(x) - SIDE_BALUSTRADE_X) < 0.34
    ) continue;
    southPositions.push([x, 0.22, BALUSTRADE_Z]);
  }
  const sidePositions = [];
  for (const sx of [-SIDE_BALUSTRADE_X, SIDE_BALUSTRADE_X]) {
    for (let z = 6.9; z <= BALUSTRADE_Z - 0.5; z += 0.64) {
      sidePositions.push([sx, 0.22, z]);
    }
  }
  const allBalPos = southPositions.concat(sidePositions);
  const balInst = new THREE.InstancedMesh(balGeo, creamStoneMat, allBalPos.length);
  balInst.castShadow = true;
  balInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  allBalPos.forEach(([bx, by, bz], idx) => {
    dummy.position.set(bx, by, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    balInst.setMatrixAt(idx, dummy.matrix);
  });
  balInst.instanceMatrix.needsUpdate = true;
  group.add(balInst);

  // Side return curbs & top coping rails along x = ±SIDE_BALUSTRADE_X
  const sideLen = BALUSTRADE_Z - 5.6;
  const sideCenterZ = (5.6 + BALUSTRADE_Z) * 0.5;
  for (const sx of [-SIDE_BALUSTRADE_X, SIDE_BALUSTRADE_X]) {
    const sCurb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.22, sideLen)), creamStoneMat);
    sCurb.position.set(sx, 0.11, sideCenterZ);
    group.add(sCurb);
    const sRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.13, sideLen)), creamStoneMat);
    sRail.position.set(sx, 0.985, sideCenterZ);
    group.add(sRail);
  }

  // Balustrade square stone piers + glowing globe pier lamps
  const pierGeo = trackGeo(new THREE.BoxGeometry(0.56, 1.12, 0.56));
  const pierCapGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.12, 0.68));
  const pierGlobeGeo = trackGeo(new THREE.SphereGeometry(0.145, 12, 10));
  const pierHalos = [];
  for (const px of [-SIDE_BALUSTRADE_X, -14.4, -9.4, -4.7, 0.0, 4.7, 9.4, 14.4, SIDE_BALUSTRADE_X]) {
    const pier = new THREE.Mesh(pierGeo, creamStoneMat);
    pier.position.set(px, 0.56, BALUSTRADE_Z);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);

    const cap = new THREE.Mesh(pierCapGeo, creamStoneMat);
    cap.position.set(px, 1.16, BALUSTRADE_Z);
    group.add(cap);

    if (Math.abs(px) === 14.4 || Math.abs(px) === 4.7 || px === 0.0) {
      const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.18, 8)), ironMat);
      neck.position.set(px, 1.3, BALUSTRADE_Z);
      group.add(neck);

      const globe = new THREE.Mesh(pierGlobeGeo, lampGlassMat);
      globe.position.set(px, 1.48, BALUSTRADE_Z);
      group.add(globe);

      const pHaloMat = trackMat(
        new THREE.SpriteMaterial({
          map: warmHaloTex,
          color: '#ffd58c',
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        })
      );
      const pHalo = new THREE.Sprite(pHaloMat);
      pHalo.position.set(px, 1.48, BALUSTRADE_Z);
      pHalo.scale.set(1.3, 1.3, 1);
      group.add(pHalo);
      pierHalos.push(pHalo);
    }
  }

  // ---------- 4. Exterior South Facade of "ПИНТА БАР • ბათუმი" (z >= 5.58, zero indoor z-fight!) ----------
  const facadeGroup = new THREE.Group();
  const facW = 14.7; // matches bar room x in [-7.0..7.0] with exterior wall thickness

  // Lower dark walnut wainscoting
  const lowerWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(facW, 1.36, 0.16)), wainscotMat);
  lowerWall.position.set(0, 0.68, FACADE_Z + 0.06);
  lowerWall.receiveShadow = true;
  facadeGroup.add(lowerWall);

  // Stone base plinth
  const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(facW + 0.14, 0.18, 0.22)), creamStoneMat);
  plinth.position.set(0, 0.09, FACADE_Z + 0.08);
  facadeGroup.add(plinth);

  // Upper warm terracotta-brick facade
  const upperWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(facW, 2.86, 0.16)), brickMat);
  upperWall.position.set(0, 2.79, FACADE_Z + 0.06);
  upperWall.receiveShadow = true;
  facadeGroup.add(upperWall);

  // Classic stone roofline cornice & overhang
  const cornice = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(facW + 0.5, 0.28, 0.58)), creamStoneMat);
  cornice.position.set(0, 4.22, FACADE_Z + 0.24);
  cornice.castShadow = true;
  facadeGroup.add(cornice);

  const roofTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(facW + 0.64, 0.1, 0.72)), darkSlateMat);
  roofTrim.position.set(0, 4.4, FACADE_Z + 0.3);
  facadeGroup.add(roofTrim);

  // Corner & entrance bay stone pilasters
  for (const px of [-7.25, -1.7, 1.3, 7.25]) {
    const pil = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 4.18, 0.28)), creamStoneMat);
    pil.position.set(px, 2.09, FACADE_Z + 0.12);
    pil.castShadow = true;
    pil.receiveShadow = true;
    facadeGroup.add(pil);
  }

  // Flanking boulevard hedges & wrought-iron park borders extending cleanly to x = ±19.5
  for (const side of [-1, 1]) {
    const px = side * 8.42;
    const planter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.68, 0.72)), creamStoneMat);
    planter.position.set(px, 0.34, FACADE_Z + 0.38);
    planter.castShadow = true;
    planter.receiveShadow = true;
    facadeGroup.add(planter);

    const hedge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.98, 0.72, 0.56)), hedgeMat);
    hedge.position.set(px, 1.0, FACADE_Z + 0.38);
    hedge.castShadow = true;
    facadeGroup.add(hedge);

    const wingLen = 10.0;
    const wingCx = side * 14.5;
    const wingWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wingLen, 0.85, 0.5)), creamStoneMat);
    wingWall.position.set(wingCx, 0.425, FACADE_Z + 0.25);
    wingWall.receiveShadow = true;
    facadeGroup.add(wingWall);

    const wingHedge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wingLen - 0.3, 0.85, 0.42)), hedgeMat);
    wingHedge.position.set(wingCx, 1.24, FACADE_Z + 0.22);
    wingHedge.castShadow = true;
    facadeGroup.add(wingHedge);

    const fenceTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wingLen, 0.06, 0.06)), ironMat);
    fenceTop.position.set(wingCx, 1.9, FACADE_Z + 0.42);
    facadeGroup.add(fenceTop);
    for (let fx = -wingLen * 0.5 + 0.5; fx < wingLen * 0.5; fx += 1.0) {
      const picket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 1.05, 0.045)), ironMat);
      picket.position.set(wingCx + fx, 1.38, FACADE_Z + 0.42);
      facadeGroup.add(picket);
    }
  }

  // Glowing Amber Tavern Windows flanking the door
  const addWindow = (wx, ww, wh, wy, tex) => {
    const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(ww + 0.22, wh + 0.22, 0.14)), trimWoodMat);
    frame.position.set(wx, wy, FACADE_Z + 0.15);
    facadeGroup.add(frame);

    const sill = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(ww + 0.34, 0.11, 0.28)), creamStoneMat);
    sill.position.set(wx, wy - wh * 0.5 - 0.12, FACADE_Z + 0.2);
    facadeGroup.add(sill);

    const glassMat = trackMat(
      new THREE.MeshBasicMaterial({ map: tex, fog: false })
    );
    const pane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(ww, wh)), glassMat);
    pane.position.set(wx, wy, FACADE_Z + 0.228);
    facadeGroup.add(pane);

    // Subtle brass wall sconce glow on inner side
    const glowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: spillTex,
        color: '#ffb050',
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const glow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(ww * 1.25, 2.2)), glowMat);
    glow.rotation.x = -Math.PI * 0.5;
    glow.position.set(wx, 0.014, FACADE_Z + 1.25);
    facadeGroup.add(glow);
  };
  addWindow(-3.95, 2.3, 1.72, 2.02, winTex0);
  addWindow(3.55, 2.3, 1.72, 2.02, winTex1);
  addWindow(-6.12, 1.08, 1.48, 2.08, winTex1);
  addWindow(5.78, 1.08, 1.48, 2.08, winTex0);

  // Double-leaf Walnut Tavern Doorway centered at x = -0.2
  const doorFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.82, 2.66, 0.18)), creamStoneMat);
  doorFrame.position.set(DOOR_X, 1.33, FACADE_Z + 0.15);
  facadeGroup.add(doorFrame);

  const doorBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.38, 2.22, 0.12)), trimWoodMat);
  doorBody.position.set(DOOR_X, 1.18, FACADE_Z + 0.19);
  facadeGroup.add(doorBody);

  // Warm frosted transom fanlight above door + door window panes
  const transomMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffca74', fog: false }));
  const transom = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.32, 0.28)), transomMat);
  transom.position.set(DOOR_X, 2.44, FACADE_Z + 0.252);
  facadeGroup.add(transom);

  for (const dx of [-0.32, 0.32]) {
    const dPane = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.42, 0.96)),
      trackMat(new THREE.MeshBasicMaterial({ map: winTex0, fog: false }))
    );
    dPane.position.set(DOOR_X + dx, 1.56, FACADE_Z + 0.255);
    facadeGroup.add(dPane);

    // Shiny brass door pull handles
    const handle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8)), brassMat);
    handle.position.set(DOOR_X + (dx < 0 ? -0.09 : 0.09), 1.06, FACADE_Z + 0.295);
    facadeGroup.add(handle);
  }

  // Brass door plaque ("ღიაა / OPEN • 24H")
  const plaque = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.23, 0.04)),
    trackMat(new THREE.MeshBasicMaterial({ map: doorPlaqueTex, fog: false }))
  );
  plaque.position.set(DOOR_X + 1.18, 1.52, FACADE_Z + 0.22);
  facadeGroup.add(plaque);

  // Portico Awning & Twin Entrance Lanterns
  const awning = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.68, 0.14, 0.88)), darkSlateMat);
  awning.position.set(DOOR_X, 2.74, FACADE_Z + 0.54);
  awning.castShadow = true;
  facadeGroup.add(awning);

  const awningTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.74, 0.05, 0.06)), brassMat);
  awningTrim.position.set(DOOR_X, 2.7, FACADE_Z + 0.98);
  facadeGroup.add(awningTrim);

  const doorHalos = [];
  for (const lx of [-0.95, 0.95]) {
    const lGlobe = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 10, 8)), lampGlassMat);
    lGlobe.position.set(DOOR_X + lx, 2.55, FACADE_Z + 0.72);
    facadeGroup.add(lGlobe);

    const hMat = trackMat(
      new THREE.SpriteMaterial({
        map: warmHaloTex,
        color: '#ffc670',
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    );
    const halo = new THREE.Sprite(hMat);
    halo.position.set(DOOR_X + lx, 2.55, FACADE_Z + 0.72);
    halo.scale.set(1.15, 1.15, 1);
    facadeGroup.add(halo);
    doorHalos.push(halo);
  }

  // Hero Glowing Neon Facade Sign: ПИНТА БАР • ბათუმი
  const neonSignMat = trackMat(
    new THREE.MeshBasicMaterial({ map: neonSignTex, fog: false })
  );
  const neonBacking = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.52, 1.14, 0.16)), ironMat);
  neonBacking.position.set(DOOR_X, 3.43, FACADE_Z + 0.24);
  facadeGroup.add(neonBacking);

  const neonFace = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.36, 1.05)), neonSignMat);
  neonFace.position.set(DOOR_X, 3.43, FACADE_Z + 0.326);
  facadeGroup.add(neonFace);

  const neonHaloMat = trackMat(
    new THREE.SpriteMaterial({
      map: warmHaloTex,
      color: '#ffbe66',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
  );
  const neonHalo = new THREE.Sprite(neonHaloMat);
  neonHalo.position.set(DOOR_X, 3.42, FACADE_Z + 0.45);
  neonHalo.scale.set(5.4, 2.0, 1);
  facadeGroup.add(neonHalo);

  // Two Stone Steps descending from the door (z in [5.65, 6.75]) + Brass side rails
  const stepTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.45, 0.12, 0.46)), creamStoneMat);
  stepTop.position.set(DOOR_X, 0.06, 5.88);
  stepTop.receiveShadow = true;
  facadeGroup.add(stepTop);

  const stepMid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.85, 0.06, 0.36)), creamStoneMat);
  stepMid.position.set(DOOR_X, 0.03, 6.28);
  stepMid.receiveShadow = true;
  facadeGroup.add(stepMid);

  const stepApron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.02, 0.32)), darkSlateMat);
  stepApron.position.set(DOOR_X, 0.01, 6.6);
  stepApron.receiveShadow = true;
  facadeGroup.add(stepApron);

  for (const hx of [-1.42, 1.42]) {
    const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.032, 0.86, 8)), brassMat);
    post.position.set(DOOR_X + hx, 0.43, 6.55);
    facadeGroup.add(post);
    const bar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.84, 8)), brassMat);
    bar.rotation.x = Math.PI * 0.5 + 0.1;
    bar.position.set(DOOR_X + hx, 0.88, 6.18);
    facadeGroup.add(bar);
  }

  // Warm spilled doorway threshold light decal across the steps & terrace
  const doorSpillMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: spillTex,
      color: '#ffbe68',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const doorSpill = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.2, 2.5)), doorSpillMat);
  doorSpill.rotation.x = -Math.PI * 0.5;
  doorSpill.position.set(DOOR_X, 0.016, 7.65);
  facadeGroup.add(doorSpill);

  const stepSpill = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.2, 0.44)), doorSpillMat);
  stepSpill.rotation.x = -Math.PI * 0.5;
  stepSpill.position.set(DOOR_X, 0.125, 5.88);
  facadeGroup.add(stepSpill);

  group.add(facadeGroup);

  // ---------- 5. Seafront Benches along the Expanded Promenade ----------
  const benchSpecs = [
    [-4.2, 14.0, 0.14],
    [3.8, 14.0, -0.14],
    [-12.8, 14.8, 0.08],
    [10.6, 14.8, -0.08],
  ];
  for (const [bx, bz, byaw] of benchSpecs) {
    const bench = createBench(disposables, oakBenchMat, ironMat, brassMat);
    bench.position.set(bx, 0, bz);
    bench.rotation.y = byaw;
    group.add(bench);
  }

  // ---------- 5B. Street Khinkali & Shawarma Stand, Alphabet Viewpoint & Stray Dog ----------
  const foodStand = createStreetFoodStand(
    disposables,
    { creamStoneMat, trimWoodMat, oakBenchMat, ironMat, brassMat, lampGlassMat },
    { foodSignTex, awningTex, warmHaloTex, spillTex }
  );
  group.add(foodStand.group);

  const churchkhelaCart = createChurchkhelaCart(
    disposables,
    { creamStoneMat, trimWoodMat, oakBenchMat, ironMat, brassMat, lampGlassMat },
    { cartSignTex, warmHaloTex, spillTex }
  );
  group.add(churchkhelaCart.group);

  const viewpoint = createViewpointPedestal(disposables, ironMat, brassMat, viewpointPlaqueTex);
  group.add(viewpoint.group);

  const dogState = createStrayDogState();
  const strayDog = createStrayDog(disposables);
  strayDog.root.position.set(dogState.x, 0, dogState.z);
  strayDog.root.rotation.y = dogState.yaw;
  group.add(strayDog.root);

  // Iconic Batumi eccentric Harry Johnson (Джонсон / Гарри Джонсон) strolling the boulevard
  const johnsonState = createJohnsonState();
  const johnsonMount = new THREE.Group();
  johnsonMount.name = 'BatumiNPC_HarryJohnson';
  const johnsonVisual = johnsonActor || createJohnsonFallback(disposables);
  // glTF exports from Blender (-Y front -> +Z glTF) match yaw=atan2(dx, dz) directly; fallback actor faces -Z
  johnsonVisual.root.rotation.y = johnsonVisual.isFallback && johnsonActor ? Math.PI : 0;
  johnsonMount.add(johnsonVisual.root);

  const johnsonRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#f4c95d',
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const johnsonRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.52, 0.62, 36)), johnsonRingMat);
  johnsonRing.rotation.x = -Math.PI * 0.5;
  johnsonRing.position.y = 0.016;
  johnsonMount.add(johnsonRing);

  // Soft contact shadow directly under Johnson's boots on the stone paving
  const [jShadowCanvas, jsCtx] = makeCanvas(128, 128);
  const jsGrad = jsCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  jsGrad.addColorStop(0, 'rgba(6, 4, 3, 0.68)');
  jsGrad.addColorStop(0.55, 'rgba(8, 5, 4, 0.34)');
  jsGrad.addColorStop(1, 'rgba(8, 5, 4, 0.0)');
  jsCtx.fillStyle = jsGrad;
  jsCtx.fillRect(0, 0, 128, 128);
  const jShadowTex = registerTexture(new THREE.CanvasTexture(jShadowCanvas), disposables);
  const jShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: jShadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const jShadow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.92, 0.92)), jShadowMat);
  jShadow.rotation.x = -Math.PI * 0.5;
  jShadow.position.y = 0.008;
  johnsonMount.add(jShadow);

  johnsonMount.position.set(johnsonState.x, 0, johnsonState.z);
  johnsonMount.rotation.y = johnsonState.yaw;
  johnsonVisual.anim?.play('idle', { fade: 0.05 });
  group.add(johnsonMount);

  // ---------- 6. Warm Batumi Promenade Lamp Posts (tucked cleanly along seawall & facade) ----------
  const lampPosts = [];
  const lampCoords = [
    [-15.2, 16.22],
    [-7.6, 16.22],
    [7.6, 16.22],
    [17.4, 16.22],
    [-6.9, 6.65],
    [6.9, 6.65],
  ];
  for (const [lx, lz] of lampCoords) {
    const lp = createLampPost(disposables, ironMat, lampGlassMat, warmHaloTex, 3.55);
    lp.group.position.set(lx, 0, lz);
    lp.group.rotation.y = lx < 0 ? 0.35 : -0.35;
    group.add(lp.group);
    lampPosts.push(lp);
  }

  // ---------- 7. Silhouette Palm Trees framing the Expanded Strip ----------
  const palms = [];
  const palmSpecs = [
    [-18.6, 0.0, 12.1, 5.7, 0.72, 2.4, 11],
    [18.6, 0.0, 11.7, 6.0, 0.68, -0.5, 22],
    [-18.4, 0.0, 7.3, 5.1, 0.52, 2.9, 33],
    [18.4, 0.0, 7.3, 5.3, 0.58, 0.3, 44],
    [-12.2, -0.35, 19.2, 6.4, 0.78, 1.9, 55],
    [12.4, -0.35, 19.4, 6.8, 0.85, -0.2, 66],
    [22.2, -0.35, 18.8, 5.9, 0.65, 0.6, 77],
    [-21.8, -0.35, 17.6, 6.1, 0.62, 2.5, 88],
  ];
  for (const [px, py, pz, ph, lean, pyaw, seed] of palmSpecs) {
    const p = createPalmTree(disposables, palmTrunkMat, palmFrondMat, ph, lean, pyaw, seed);
    p.group.position.set(px, py, pz);
    group.add(p.group);
    palms.push(p);
  }

  // ---------- 8. Animated Shimmering Black Sea Water (z in [16.0, 92.0]) ----------
  const waterGeo = trackGeo(new THREE.PlaneGeometry(124, 76, 54, 30));
  waterGeo.rotateX(-Math.PI * 0.5);
  const waterBaseY = new Float32Array(waterGeo.attributes.position.count);
  for (let i = 0; i < waterBaseY.length; i++) {
    waterBaseY[i] = waterGeo.attributes.position.getY(i);
  }
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0e2d5a',
      emissive: '#092248',
      emissiveMap: seaRippleTex,
      emissiveIntensity: 0.92,
      roughness: 0.16,
      metalness: 0.58,
      fog: false,
    })
  );
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(0, WATER_Y, 55.0);
  group.add(water);

  // Subtle shoreline seafoam edge right beneath seawall
  const foamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#76b5d8',
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      fog: false,
    })
  );
  const foam = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(76, 0.75)), foamMat);
  foam.rotation.x = -Math.PI * 0.5;
  foam.position.set(0, WATER_Y + 0.06, TERRACE_MAX_Z + 0.35);
  group.add(foam);

  // Moonlight & landmark specular reflection ribbons across the Black Sea
  const reflStrips = [];
  const addReflectionRibbon = (rx, rz, rw, rl, color, opacity) => {
    const rMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: warmHaloTex,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    );
    const mesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(rw, rl)), rMat);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.position.set(rx, WATER_Y + 0.12, rz);
    group.add(mesh);
    reflStrips.push({ mesh, mat: rMat, baseOpacity: opacity, baseX: rx });
  };
  addReflectionRibbon(-3.4, 29.0, 5.2, 24.0, '#cfe6ff', 0.26); // Moonpath
  addReflectionRibbon(7.2, 27.5, 4.4, 15.0, '#ff8cb4', 0.19); // Ferris Wheel
  addReflectionRibbon(16.8, 25.0, 4.0, 14.0, '#4ff0ea', 0.22); // Alphabet Tower
  addReflectionRibbon(LIGHTHOUSE_POS.x + 1.5, 28.0, 4.2, 16.0, '#ffe39a', 0.22); // Lighthouse beam sheen

  // ---------- 9. Iconic Batumi Night Landmarks ----------

  // 9A. Alphabet Tower (east / screen-LEFT looking toward Black Sea!)
  const alphaGroup = new THREE.Group();
  alphaGroup.position.set(ALPHABET_TOWER_POS.x, WATER_Y, ALPHABET_TOWER_POS.z);

  const alphaBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.2, 3.6, 1.35, 16)), darkSlateMat);
  alphaBase.position.y = 0.45;
  alphaGroup.add(alphaBase);

  const alphaCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#1b3e5e',
      wireframe: true,
      transparent: true,
      opacity: 0.72,
      fog: false,
    })
  );
  const alphaCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 1.55, 16.5, 10, 14)), alphaCoreMat);
  alphaCore.position.y = 9.0;
  alphaGroup.add(alphaCore);

  // Double-helix glowing DNA ribbons spiraling around the core
  const helixMats = [
    trackMat(new THREE.MeshBasicMaterial({ color: '#45f5ec', fog: false })),
    trackMat(new THREE.MeshBasicMaterial({ color: '#ffc25c', fog: false })),
  ];
  for (let strand = 0; strand < 2; strand++) {
    const pts = [];
    const phase = strand * Math.PI;
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const ang = u * Math.PI * 5.2 + phase;
      const r = 1.68 - u * 0.56;
      pts.push(new THREE.Vector3(Math.cos(ang) * r, 0.8 + u * 16.2, Math.sin(ang) * r));
    }
    const hGeo = trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.14, 6, false));
    alphaGroup.add(new THREE.Mesh(hGeo, helixMats[strand]));
  }

  // Vertical glowing Georgian Mkhedruli alphabet strips hugging the spire
  const alphaStripMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: alphaTex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
  );
  const alphaBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.52, 1.84, 15.8, 12, 1, true)), alphaStripMat);
  alphaBand.position.y = 8.9;
  alphaGroup.add(alphaBand);

  // Crowned observation sphere + glowing ring + beacon
  const crownMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#8efcf7', wireframe: true, fog: false })
  );
  const crown = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(1.75, 1)), crownMat);
  crown.position.y = 17.8;
  alphaGroup.add(crown);

  const crownGlow = new THREE.Sprite(
    trackMat(
      new THREE.SpriteMaterial({
        map: coolHaloTex,
        color: '#5ef2ee',
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    )
  );
  crownGlow.position.y = 17.8;
  crownGlow.scale.set(7.6, 7.6, 1);
  alphaGroup.add(crownGlow);

  const beaconMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ff526c', fog: false }));
  const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 10, 8)), beaconMat);
  beacon.position.y = 20.1;
  alphaGroup.add(beacon);

  // Luminous viewpoint collar rings wrapping the tower shaft
  const ringGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: '#5ef2ee', transparent: true, opacity: 0.72, fog: false }));
  for (const ry of [4.8, 10.6, 15.6]) {
    const r = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.78 - (ry / 16) * 0.34, 0.08, 6, 24)), ringGlowMat);
    r.rotation.x = Math.PI * 0.5;
    r.position.y = ry;
    alphaGroup.add(r);
  }

  group.add(alphaGroup);

  // 9A-2. Distant Batumi Lighthouse with Rotating Beam on the West Pier
  const lighthouse = createLighthouse(
    disposables,
    ironMat,
    darkSlateMat,
    lampGlassMat,
    warmHaloTex,
    lighthouseStripeTex
  );
  group.add(lighthouse.group);

  // 9B. Batumi Illuminated Ferris Wheel (mid-left waterfront horizon)
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(7.4, WATER_Y, 34.4);
  wheelGroup.rotation.y = -0.22;

  const wheelBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, 1.2, 4.2)), darkSlateMat);
  wheelBase.position.y = 0.5;
  wheelGroup.add(wheelBase);

  // Steel A-frame legs
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.24, 9.6, 8));
  for (const lz of [-0.95, 0.95]) {
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, ironMat);
      leg.position.set(sx * 2.25, 4.8, lz);
      leg.rotation.z = sx * 0.44;
      wheelGroup.add(leg);
    }
  }

  const wheelRotor = new THREE.Group();
  wheelRotor.position.y = 8.4;
  wheelGroup.add(wheelRotor);

  const wheelRadius = 6.15;
  const rimOuter = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(wheelRadius, 0.17, 8, 40)),
    trackMat(new THREE.MeshBasicMaterial({ color: '#ffbe55', fog: false }))
  );
  wheelRotor.add(rimOuter);

  const rimInner = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(wheelRadius - 0.95, 0.1, 8, 36)),
    trackMat(new THREE.MeshBasicMaterial({ color: '#45f5ec', fog: false }))
  );
  wheelRotor.add(rimInner);

  const rimAccent = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(wheelRadius * 0.46, 0.09, 8, 28)),
    trackMat(new THREE.MeshBasicMaterial({ color: '#ff5294', fog: false }))
  );
  wheelRotor.add(rimAccent);

  const hub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.65, 0.65, 1.6, 12)),
    trackMat(new THREE.MeshBasicMaterial({ color: '#ffe194', fog: false }))
  );
  hub.rotation.x = Math.PI * 0.5;
  wheelRotor.add(hub);

  const spokeGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, wheelRadius * 2, 6));
  const spokeMat = trackMat(new THREE.MeshBasicMaterial({ color: '#7cc4d9', fog: false }));
  const gondolas = [];
  const cabinColors = ['#ff5286', '#4ef5ee', '#ffbe55', '#879bff'];
  const cabinGeo = trackGeo(new THREE.BoxGeometry(0.66, 0.62, 0.64));
  const hangerGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6));

  for (let i = 0; i < 8; i++) {
    const spoke = new THREE.Mesh(spokeGeo, spokeMat);
    spoke.rotation.z = (i / 8) * Math.PI;
    wheelRotor.add(spoke);
  }
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * TAU;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(ang) * wheelRadius, Math.sin(ang) * wheelRadius, 0);
    const hanger = new THREE.Mesh(hangerGeo, ironMat);
    hanger.position.y = -0.22;
    pivot.add(hanger);

    const cabin = new THREE.Mesh(
      cabinGeo,
      trackMat(new THREE.MeshBasicMaterial({ color: cabinColors[i % cabinColors.length], fog: false }))
    );
    cabin.position.y = -0.58;
    pivot.add(cabin);
    wheelRotor.add(pivot);
    gondolas.push(pivot);
  }
  group.add(wheelGroup);

  // 9C. Ali & Nino Kinetic Sculpture on a Lantern-Lit Waterfront Pier (right-of-center)
  const pierGroup = new THREE.Group();
  const pierDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.85, 11.4)), darkSlateMat);
  pierDeck.position.set(-6.8, -0.62, 22.1);
  pierGroup.add(pierDeck);

  // Tiny glowing pier edge bollards
  const bollardGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 0.45, 8));
  const capLedMat = trackMat(new THREE.MeshBasicMaterial({ color: '#58f2eb', fog: false }));
  const capLedGeo = trackGeo(new THREE.SphereGeometry(0.075, 8, 6));
  for (const bx of [-9.1, -4.5]) {
    for (let bz = 17.8; bz <= 27.2; bz += 2.35) {
      const b = new THREE.Mesh(bollardGeo, ironMat);
      b.position.set(bx, -0.02, bz);
      pierGroup.add(b);
      const led = new THREE.Mesh(capLedGeo, capLedMat);
      led.position.set(bx, 0.24, bz);
      pierGroup.add(led);
    }
  }
  group.add(pierGroup);

  const aliMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#4ea8ff',
      emissive: '#226ad9',
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.82,
      fog: false,
    })
  );
  const ninoMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ff5c72',
      emissive: '#cc2848',
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.82,
      fog: false,
    })
  );
  const aliNinoAnchor = new THREE.Group();
  aliNinoAnchor.position.set(-6.8, -0.22, 24.4);
  aliNinoAnchor.rotation.y = 0.28;

  const aliFig = createAliNinoFigure(disposables, aliMat, false);
  const ninoFig = createAliNinoFigure(disposables, ninoMat, true);
  aliNinoAnchor.add(aliFig, ninoFig);

  const mergeHaloMat = trackMat(
    new THREE.SpriteMaterial({
      map: warmHaloTex,
      color: '#d48cff',
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
  );
  const mergeHalo = new THREE.Sprite(mergeHaloMat);
  mergeHalo.position.set(0, 2.75, 0);
  mergeHalo.scale.set(5.4, 6.2, 1);
  aliNinoAnchor.add(mergeHalo);
  group.add(aliNinoAnchor);

  // 9D. Subtle Distant Batumi Skyline Towers & Adjara Ridge
  const towerSpecs = [
    [25.5, 11.2, 28.0, 3.2, 3.0, skylineTexA],
    [29.8, 15.0, 25.5, 3.6, 3.2, skylineTexB],
    [22.4, 7.6, 34.0, 4.1, 2.8, skylineTexB],
    [-19.5, 8.8, 30.5, 3.5, 2.8, skylineTexA],
    [-24.2, 12.2, 27.0, 4.0, 3.0, skylineTexB],
    [-28.5, 7.5, 23.8, 3.6, 3.0, skylineTexA],
  ];
  for (const [tx, th, tz, tw, td, tTex] of towerSpecs) {
    const tMat = trackMat(new THREE.MeshBasicMaterial({ map: tTex, fog: false }));
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(tw, th, td)), tMat);
    tower.position.set(tx, WATER_Y + th * 0.5, tz);
    group.add(tower);
  }

  // Sweeping twilight mountain ridge behind left/right horizon
  const ridgeMat = trackMat(new THREE.MeshBasicMaterial({ color: '#09162e', fog: false }));
  const ridgePts = [
    [14, 0],
    [22, 4.8],
    [31, 6.6],
    [40, 3.2],
  ];
  for (let i = 0; i < ridgePts.length - 1; i++) {
    const [x0, h0] = ridgePts[i];
    const [x1, h1] = ridgePts[i + 1];
    const peak = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(Math.abs(x1 - x0) * 0.88, Math.max(h0, h1) + 2.5, 5)),
      ridgeMat
    );
    peak.position.set((x0 + x1) * 0.5, WATER_Y + Math.max(h0, h1) * 0.42, 36.0);
    group.add(peak);
  }

  // ---------- 10. Calibrated Exterior Night Lighting (Lean: exactly 4 PointLights!) ----------
  const extLights = [
    { light: new THREE.PointLight('#ffb35c', 0, 12.5, 1.45), base: 8.2, pos: [DOOR_X, 2.65, 6.95], warm: true },
    { light: new THREE.PointLight('#ffd28a', 0, 13.5, 1.5), base: 9.2, pos: [-4.4, 3.15, 13.4], warm: true },
    { light: new THREE.PointLight('#ffd28a', 0, 13.5, 1.5), base: 9.2, pos: [4.4, 3.15, 13.4], warm: true },
    { light: new THREE.PointLight('#74b6ff', 0, 22.0, 1.25), base: 9.8, pos: [-1.5, 5.2, 18.2], warm: false },
  ];
  for (const el of extLights) {
    el.light.position.set(...el.pos);
    group.add(el.light);
  }

  scene.add(group);

  let waveFrameSkip = 0;

  return {
    group,
    doorOutsidePos: DOOR_OUTSIDE_POS,
    doorInsidePos: DOOR_INSIDE_POS,
    wakePos: WAKE_POS,
    wakeYaw: Math.PI, // facing +Z toward Black Sea (model yaw 0 faces -Z)
    seaAirZones: SEA_AIR_ZONES,
    interactables: STREET_INTERACTABLES,
    vendorPos: [FOOD_STAND_POS.x, 2.05, FOOD_STAND_POS.z - 0.3],
    cartVendorPos: [CART_POS.x, 1.72, CART_POS.z - 0.28],
    getDogState() {
      return dogState;
    },
    getDogWorldPos() {
      return { x: dogState.x, y: 0.92, z: dogState.z };
    },
    getJohnsonState() {
      return johnsonState;
    },
    getJohnsonWorldPos() {
      return { x: johnsonState.x, y: 2.28, z: johnsonState.z };
    },
    isOutside(pos) {
      return Boolean(pos && pos.z > 5.55);
    },
    clampOutside(pos, radius = 0) {
      return clampToStreetBounds(pos, radius);
    },
    reset() {
      Object.assign(dogState, createStrayDogState());
      Object.assign(johnsonState, createJohnsonState());
      strayDog.root.position.set(dogState.x, 0, dogState.z);
      strayDog.root.rotation.y = dogState.yaw;
      johnsonMount.position.set(johnsonState.x, 0, johnsonState.z);
      johnsonMount.rotation.y = johnsonState.yaw;
      applyRainLook(0);
      for (let i = 0; i < RAIN_COUNT; i++) spawnRainDrop(i);
      rainGeo.attributes.position.needsUpdate = true;
    },
    update(t = 0, outsideActive = true, hangoverNorm = 0, atmState = null, dt = 0.016, playerPos = null) {
      const active = outsideActive !== false;
      const h = clamp(Number(hangoverNorm) || 0, 0, 1);
      const rain = clamp(Number(atmState?.rainIntensity) || 0, 0, 1);
      applyRainLook(rain);

      if (atmState) {
        skyDomeMat.color.set(atmState.skyTintHex);
        if (!moonMat.transparent) {
          moonMat.transparent = true;
          moonMat.needsUpdate = true;
        }
        moonMat.opacity = atmState.moonOpacity;
        moonHaloMat.opacity = 0.42 * atmState.moonOpacity;
        waterMat.color.set(atmState.waterTintHex);
        waterMat.emissive.set(atmState.waterTintHex);
        extLights[3].light.color.set(atmState.twilightColorHex);
      }

      group.visible = active;
      for (const el of extLights) {
        if (!active) {
          el.light.intensity = 0;
        } else {
          const factor = atmState ? (el.warm ? atmState.pendantFactor : atmState.twilightIntensity / 1.45) : 1.0;
          const shimmer = el.warm
            ? 1.0 + Math.sin(t * 2.4 + el.pos[0]) * (0.04 + h * 0.08)
            : 1.0 + Math.sin(t * 0.85) * 0.05;
          el.light.intensity = el.base * factor * shimmer * (1 - rain * 0.08);
        }
      }
      foodStand.light.intensity = active ? 8.8 * (0.95 + Math.sin(t * 3.1) * 0.05) : 0;
      churchkhelaCart.light.intensity = active ? 6.4 * (0.94 + Math.sin(t * 2.7) * 0.06) : 0;
      if (!active) {
        tickStrayDog(dogState, dt, playerPos, atmState);
        tickJohnson(johnsonState, dt, playerPos, atmState);
        return;
      }

      if (rain > 0.03) {
        const posAttr = rainGeo.getAttribute('position');
        const step = Math.max(0.001, Math.min(0.05, Number(dt) || 0.016));
        for (let i = 0; i < RAIN_COUNT; i++) {
          const fall = rainSpeeds[i] * step;
          let yTop = posAttr.getY(i * 2) - fall;
          let yBot = posAttr.getY(i * 2 + 1) - fall;
          let x = posAttr.getX(i * 2) - step * 0.55;
          let z = posAttr.getZ(i * 2) + Math.sin(t * 1.7 + rainSeeds[i]) * step * 0.12;
          if (yBot < RAIN_VOLUME.minY || !rainDropHitsGround(x, z)) {
            spawnRainDrop(i, RAIN_VOLUME.maxY);
            x = rainPositions[i * 6];
            yTop = rainPositions[i * 6 + 1];
            z = rainPositions[i * 6 + 2];
            yBot = rainPositions[i * 6 + 4];
            posAttr.setXYZ(i * 2, x, yTop, z);
            posAttr.setXYZ(i * 2 + 1, rainPositions[i * 6 + 3], yBot, rainPositions[i * 6 + 5]);
          } else {
            posAttr.setXYZ(i * 2, x, yTop, z);
            posAttr.setXYZ(i * 2 + 1, x - 0.035, yBot, z + 0.02);
          }
        }
        posAttr.needsUpdate = true;
      }

      // Update street khinkali/shawarma stand details (spinning spit, steam, vendor sway)
      foodStand.spitGroup.rotation.y = t * 1.45;
      for (const p of foodStand.steamPuffs) {
        const cycle = (t * 0.72 + p.offset) % 1;
        p.sprite.position.y = 1.48 + cycle * 0.65;
        p.sprite.scale.setScalar(0.28 + cycle * 0.38);
        p.mat.opacity = Math.sin(cycle * Math.PI) * 0.28;
      }
      foodStand.vendor.rotation.y = Math.sin(t * 0.9) * 0.14;
      foodStand.vArmR.rotation.x = -0.6 + Math.sin(t * 2.4) * 0.18;

      churchkhelaCart.hangGroup.rotation.z = Math.sin(t * 1.35) * 0.07;
      for (let i = 0; i < churchkhelaCart.hangers.length; i++) {
        churchkhelaCart.hangers[i].rotation.z = Math.sin(t * 1.8 + i * 0.55) * 0.1;
      }
      churchkhelaCart.vendor.rotation.y = Math.sin(t * 0.75) * 0.12;
      churchkhelaCart.vArmR.rotation.x = -0.55 + Math.sin(t * 2.1) * 0.14;

      if (playerPos) {
        const dFood = Math.hypot(playerPos.x - FOOD_STAND_POS.x, playerPos.z - (FOOD_STAND_POS.z + 1.5));
        const foodNear = clamp(1 - dFood / 4.2, 0, 1);
        foodStand.ringMat.opacity = 0.12 + foodNear * (0.28 + Math.sin(t * 4.0) * 0.08);
        const dCart = Math.hypot(playerPos.x - CART_POS.x, playerPos.z - (CART_POS.z + 1.22));
        const cartNear = clamp(1 - dCart / 3.6, 0, 1);
        churchkhelaCart.ringMat.opacity = 0.12 + cartNear * (0.26 + Math.sin(t * 3.8) * 0.08);
        const dVp = Math.hypot(playerPos.x - ALPHABET_VIEWPOINT_POS.x, playerPos.z - (ALPHABET_VIEWPOINT_POS.z - 0.9));
        const vpNear = clamp(1 - dVp / 3.8, 0, 1);
        viewpoint.ringMat.opacity = 0.14 + vpNear * (0.34 + Math.sin(t * 4.2) * 0.08);
      }

      // Tick & animate roaming Batumi stray dog (Kupata)
      tickStrayDog(dogState, dt, playerPos, atmState);
      strayDog.root.position.set(dogState.x, 0, dogState.z);
      strayDog.root.rotation.y = dogState.yaw;

      const happyHop = dogState.happyTimer > 0 ? Math.abs(Math.sin(dogState.jumpPhase)) * 0.16 : 0;
      const walkBob = dogState.moving ? Math.abs(Math.sin(dogState.walkPhase)) * 0.025 : 0;
      strayDog.bodyPivot.position.y = happyHop + walkBob;
      strayDog.tailPivot.rotation.y = Math.sin(dogState.tailPhase) * (dogState.happyTimer > 0 ? 0.68 : 0.36);
      strayDog.head.rotation.z = dogState.happyTimer > 0 ? Math.sin(dogState.jumpPhase * 0.7) * 0.14 : 0;

      const swing = dogState.moving ? Math.sin(dogState.walkPhase) * 0.42 : 0;
      strayDog.legs.fl.rotation.x = swing;
      strayDog.legs.br.rotation.x = swing;
      strayDog.legs.fr.rotation.x = -swing;
      strayDog.legs.bl.rotation.x = -swing;

      if (playerPos) {
        const dDog = Math.hypot(playerPos.x - dogState.x, playerPos.z - dogState.z);
        const dogNear = clamp(1 - dDog / 3.5, 0, 1);
        strayDog.ringMat.opacity = 0.1 + dogNear * (0.32 + Math.sin(t * 4.5) * 0.08);
      }

      // Tick & animate Harry Johnson promenading along the Batumi Boulevard
      tickJohnson(johnsonState, dt, playerPos, atmState);
      johnsonMount.position.set(johnsonState.x, 0, johnsonState.z);
      johnsonMount.rotation.y = johnsonState.yaw;
      if (johnsonVisual.anim) {
        const clip = johnsonState.moving
          ? 'walk'
          : johnsonState.mood === 'talk' || johnsonState.mood === 'pose'
            ? 'talk'
            : 'idle';
        johnsonVisual.anim.play(clip, { fade: 0.25, timeScale: clip === 'walk' ? 0.92 : 1.0 });
        johnsonVisual.anim.update(dt);
        if (johnsonVisual.isFallback) updateFallbackPose(johnsonVisual, dt);
      }
      if (playerPos) {
        const dJ = Math.hypot(playerPos.x - johnsonState.x, playerPos.z - johnsonState.z);
        const jNear = clamp(1 - dJ / 4.2, 0, 1);
        johnsonRingMat.opacity = 0.1 + jNear * (0.34 + Math.sin(t * 3.8) * 0.08);
      }

      // Lighthouse rotating beam sweeping gently across the Black Sea waves
      lighthouse.beamPivot.rotation.y = t * 0.56;
      lighthouse.beaconHalo.material.opacity = 0.52 + Math.sin(t * 2.2) * 0.18;

      // Animated Black Sea gentle wave vertices & scrolling ripple sheen
      seaRippleTex.offset.set(t * 0.012, -t * 0.028);
      if (++waveFrameSkip >= 2) {
        waveFrameSkip = 0;
        const posAttr = waterGeo.attributes.position;
        for (let i = 0; i < posAttr.count; i++) {
          const vx = posAttr.getX(i);
          const vz = posAttr.getZ(i);
          const swell =
            Math.sin(vz * 0.24 + t * 1.15 + vx * 0.04) * 0.18 +
            Math.cos(vx * 0.18 - t * 0.85 + vz * 0.09) * 0.09;
          posAttr.setY(i, waterBaseY[i] + swell);
        }
        posAttr.needsUpdate = true;
        waterGeo.computeVertexNormals();
      }
      foam.position.z = TERRACE_MAX_Z + 0.32 + Math.sin(t * 1.4) * 0.14;
      foamMat.opacity = 0.2 + Math.sin(t * 1.8) * 0.06;

      // Shimmering water reflection ribbons
      for (let i = 0; i < reflStrips.length; i++) {
        const rs = reflStrips[i];
        rs.mesh.position.x = rs.baseX + Math.sin(t * 1.1 + i * 2.1) * 0.28;
        rs.mat.opacity = rs.baseOpacity * (0.86 + Math.sin(t * 2.8 + i * 1.7) * 0.14);
      }

      // Rotating Batumi Ferris Wheel with level counter-rotating gondolas
      wheelRotor.rotation.z = t * 0.14;
      for (const pivot of gondolas) {
        pivot.rotation.z = -wheelRotor.rotation.z;
      }

      // Slowly rotating Alphabet Tower luminous band + spire strobe
      alphaBand.rotation.y = -t * 0.16;
      crown.rotation.y = t * 0.24;
      beaconMat.color.setHex(Math.sin(t * 3.8) > 0.2 ? 0xff4769 : 0x5c1122);

      // Iconic Ali & Nino kinetic glide: approaching, merging/passing through, parting
      const cycle = Math.sin(t * 0.24);
      const sep = cycle * 1.85;
      aliFig.position.x = -sep;
      ninoFig.position.x = sep;
      const proximity = 1 - clamp(Math.abs(sep) / 1.85, 0, 1);
      mergeHaloMat.opacity = 0.08 + proximity * 0.42;
      mergeHalo.scale.set(4.5 + proximity * 2.2, 5.4 + proximity * 1.5, 1);

      // Gentle coastal breeze swaying silhouette palms
      for (const p of palms) {
        p.crown.rotation.z = Math.sin(t * 1.25 + p.baseSeed) * 0.045;
        p.crown.rotation.x = Math.cos(t * 0.9 + p.baseSeed) * 0.032;
      }

      // Warm tavern facade neon sign & promenade lamp subtle flicker
      const neonPulse = 0.94 + Math.sin(t * 6.5) * 0.035 + (Math.sin(t * 23.0) > 0.94 ? -0.14 : 0);
      neonHaloMat.opacity = (0.25 + h * 0.1) * neonPulse;
      for (let i = 0; i < lampPosts.length; i++) {
        const lp = lampPosts[i];
        const flick = 0.94 + Math.sin(t * 3.1 + i * 1.9) * (0.04 + h * 0.06);
        lp.poolMat.opacity = 0.22 * flick;
        for (const b of lp.bulbs) {
          b.material.opacity = 0.56 * flick;
        }
      }
      for (let i = 0; i < doorHalos.length; i++) {
        doorHalos[i].material.opacity = 0.58 + Math.sin(t * 3.8 + i) * 0.05;
      }
      for (let i = 0; i < pierHalos.length; i++) {
        pierHalos[i].material.opacity = 0.46 + Math.sin(t * 2.6 + i * 1.3) * 0.05;
      }
    },
    dispose() {
      disposables.geometries.forEach((g) => g.dispose());
      disposables.materials.forEach((m) => m.dispose());
      disposables.textures.forEach((tx) => tx.dispose());
      scene?.remove?.(group);
    },
  };
}

// ---------- GTA WASTED Ragdoll Collapse Pose Helpers ----------

export function applyRagdollPose(player, t, groundY = 0) {
  if (!player || !player.root) return;
  const root = player.root;
  if (!root.userData.__origRotOrder) {
    root.userData.__origRotOrder = root.rotation.order || 'XYZ';
  }
  root.rotation.order = 'YXZ';

  const u = clamp(Number(t) || 0, 0, 1);
  // Real GLB characters usually have modelOffset=PI (local front = +Z); fallback faces -Z (offset=0).
  const flipSign = (player.modelOffset ?? 0) === 0 ? 1 : -1;

  let pitchFrac = 0;
  let rollAngle = 0;
  let liftY = 0;

  if (u < 0.22) {
    // Initial stunned knee-buckle / stagger before gravity takes over
    const k = u / 0.22;
    pitchFrac = 0.08 * Math.sin(k * Math.PI * 0.5);
    rollAngle = -0.18 * Math.sin(k * Math.PI);
    liftY = 0;
  } else if (u < 0.68) {
    // Accelerating tumble backward onto the floor
    const k = (u - 0.22) / 0.46;
    const ease = k * k * (0.4 + 0.6 * k);
    pitchFrac = 0.08 + ease * 0.92;
    rollAngle = Math.sin(k * Math.PI * 0.85) * 0.34;
    liftY = ease * 0.14;
  } else if (u < 0.84) {
    // Impact bounce off the floorboards / stone paving (never drops below groundY + 0.14)
    const k = (u - 0.68) / 0.16;
    pitchFrac = 1.0 - Math.sin(k * Math.PI) * 0.055;
    rollAngle = 0.26 - k * 0.08;
    liftY = 0.14 + Math.sin(k * Math.PI) * 0.065;
  } else {
    // Final resting sprawl flat on back cleanly above groundY
    const k = (u - 0.84) / 0.16;
    pitchFrac = 1.0;
    rollAngle = 0.18 + Math.sin(k * Math.PI * 0.5) * 0.06;
    liftY = 0.14;
  }

  root.rotation.x = flipSign * pitchFrac * 1.48; // ~85 deg so head/torso lie flat face-up without clipping floor
  root.rotation.z = rollAngle;
  root.position.y = Math.max(groundY, groundY + liftY);

  // Flop fallback humanoid limbs & head naturally when using procedural character fallback
  if (player.isFallback && player.parts) {
    const p = clamp((u - 0.12) / 0.72, 0, 1);
    const { body, leftLeg, rightLeg, leftArm, rightArm, headGroup } = player.parts;
    body.position.y = -0.02 * p;
    leftArm.rotation.z = -1.05 * p;
    leftArm.rotation.x = -0.35 * p;
    rightArm.rotation.z = 1.25 * p;
    rightArm.rotation.x = 0.28 * p;
    leftLeg.rotation.z = -0.22 * p;
    rightLeg.rotation.z = 0.32 * p;
    leftLeg.rotation.x = 0.16 * Math.sin(p * Math.PI);
    rightLeg.rotation.x = -0.1 * p;
    headGroup.rotation.z = 0.34 * p;
    headGroup.rotation.y = 0.28 * p;
  }
}

export function resetRagdollPose(player) {
  if (!player || !player.root) return;
  const root = player.root;
  root.position.y = 0;
  root.rotation.x = 0;
  root.rotation.z = 0;
  root.rotation.order = root.userData.__origRotOrder || 'XYZ';

  if (player.isFallback && player.parts) {
    const { body, leftLeg, rightLeg, leftArm, rightArm, headGroup } = player.parts;
    body.position.y = 0;
    body.rotation.set(0, 0, 0);
    leftLeg.rotation.set(0, 0, 0);
    rightLeg.rotation.set(0, 0, 0);
    leftArm.rotation.set(0, 0, 0);
    rightArm.rotation.set(0, 0, 0);
    headGroup.rotation.set(0, 0, 0);
  }
}
