import * as THREE from 'three';

// -------------------- Procedural Canvas Textures --------------------

function createWalnutTexture(width = 256, height = 256, base = '#4c2815', grain = '#2b1408', accent = '#68391f') {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  // Subtle plank bands
  const planks = 4;
  const ph = height / planks;
  for (let p = 0; p < planks; p++) {
    const shade = (p % 2 === 0 ? 1 : -1) * 0.08;
    ctx.fillStyle = shade > 0 ? 'rgba(255,210,160,0.04)' : 'rgba(10,4,0,0.08)';
    ctx.fillRect(0, p * ph, width, ph);
    ctx.fillStyle = 'rgba(15,6,2,0.28)';
    ctx.fillRect(0, p * ph, width, 1.5);
  }

  // Deterministic pseudo-random grain streaks
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 140; i++) {
    const y = rand() * height;
    const h = 0.8 + rand() * 2.8;
    ctx.strokeStyle = rand() > 0.35 ? grain : accent;
    ctx.globalAlpha = 0.08 + rand() * 0.16;
    ctx.lineWidth = h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const wave = (rand() - 0.5) * 6;
    ctx.bezierCurveTo(width * 0.33, y + wave, width * 0.66, y - wave, width, y + wave * 0.35);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createDartboardTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.49;

  // Matte black bristle surround
  ctx.fillStyle = '#141312';
  ctx.fillRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = '#151413';
  ctx.fill();

  // Official clock-order wedge numbers starting at 12 o'clock
  const numbers = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const step = (Math.PI * 2) / 20;

  // Regulation-like radii ratios relative to board outer diameter
  const rDoubleOut = size * 0.375;
  const rDoubleIn = size * 0.343;
  const rTripleOut = size * 0.236;
  const rTripleIn = size * 0.206;
  const rOuterBull = size * 0.046;
  const rBull = size * 0.020;

  const colBlack = '#181614';
  const colCream = '#eadbc0';
  const colRed = '#b82124';
  const colGreen = '#1d6f3c';
  const colWire = '#c9c4b8';

  function drawRingSector(a0, a1, rIn, rOut, fill) {
    ctx.beginPath();
    ctx.arc(cx, cy, rOut, a0, a1, false);
    ctx.arc(cx, cy, rIn, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  for (let i = 0; i < 20; i++) {
    const mid = -Math.PI / 2 + i * step;
    const a0 = mid - step / 2;
    const a1 = mid + step / 2;
    const even = i % 2 === 0;

    drawRingSector(a0, a1, rDoubleIn, rDoubleOut, even ? colRed : colGreen);
    drawRingSector(a0, a1, rTripleOut, rDoubleIn, even ? colBlack : colCream);
    drawRingSector(a0, a1, rTripleIn, rTripleOut, even ? colRed : colGreen);
    drawRingSector(a0, a1, rOuterBull, rTripleIn, even ? colBlack : colCream);
  }

  // Subtle bristle sisal grain speckle
  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3200; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * rDoubleOut;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,244,218,0.06)' : 'rgba(0,0,0,0.11)';
    ctx.fillRect(px, py, 1.5, 1.5);
  }

  // Bulls
  ctx.beginPath();
  ctx.arc(cx, cy, rOuterBull, 0, Math.PI * 2);
  ctx.fillStyle = colGreen;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, rBull, 0, Math.PI * 2);
  ctx.fillStyle = colRed;
  ctx.fill();

  // Metallic wire spider dividers
  ctx.strokeStyle = colWire;
  ctx.lineWidth = 2.0;
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + i * step - step / 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rOuterBull, cy + Math.sin(a) * rOuterBull);
    ctx.lineTo(cx + Math.cos(a) * rDoubleOut, cy + Math.sin(a) * rDoubleOut);
    ctx.stroke();
  }
  for (const r of [rBull, rOuterBull, rTripleIn, rTripleOut, rDoubleIn, rDoubleOut]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle outer wire number ring
  ctx.strokeStyle = 'rgba(210,196,162,0.55)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.435, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp numbers 1..20 upright around the ring
  const numR = size * 0.435;
  ctx.font = 'bold 28px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + i * step;
    const nx = cx + Math.cos(a) * numR;
    const ny = cy + Math.sin(a) * numR;
    // Dark pill halo so wire never obscures digits
    ctx.fillStyle = '#151413';
    ctx.beginPath();
    ctx.arc(nx, ny, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f3ead3';
    ctx.fillText(String(numbers[i]), nx, ny + 1);
  }

  // Subtle radial vignette for realism
  const grad = ctx.createRadialGradient(cx, cy, rDoubleIn, cx, cy, outerR);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createScoreboardTexture(side = 'left') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');

  // Deep pub chalkboard slate
  ctx.fillStyle = '#19211d';
  ctx.fillRect(0, 0, 256, 384);

  // Subtle chalk smudge clouds
  const smudge = ctx.createRadialGradient(128, 175, 20, 128, 185, 190);
  smudge.addColorStop(0, 'rgba(225,232,222,0.08)');
  smudge.addColorStop(0.7, 'rgba(210,220,208,0.03)');
  smudge.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = smudge;
  ctx.fillRect(0, 0, 256, 384);

  // Inner chalk border
  ctx.strokeStyle = 'rgba(235,222,190,0.42)';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, 232, 360);

  ctx.textAlign = 'center';

  if (side === 'left') {
    ctx.fillStyle = '#f4c86a';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText('PINTA DARTS', 128, 52);

    ctx.fillStyle = '#e7e1d1';
    ctx.font = '600 18px sans-serif';
    ctx.fillText('ბათუმი • BATUMI', 128, 78);

    ctx.strokeStyle = 'rgba(244,200,106,0.5)';
    ctx.beginPath();
    ctx.moveTo(28, 94);
    ctx.lineTo(228, 94);
    ctx.stroke();

    ctx.fillStyle = '#f2ede0';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('10₾ • 20₾ • 40₾', 128, 124);

    ctx.fillStyle = 'rgba(236,228,208,0.72)';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('501    |   CRICKET', 128, 160);

    ctx.strokeStyle = 'rgba(235,228,210,0.35)';
    ctx.beginPath();
    ctx.moveTo(128, 146);
    ctx.lineTo(128, 305);
    ctx.moveTo(26, 174);
    ctx.lineTo(230, 174);
    ctx.stroke();

    const leftRows = [
      ['301', '///'],
      ['241', '///'],
      ['181', '//'],
      ['121', '/'],
      [' 60', 'X'],
    ];
    ctx.font = '18px monospace';
    leftRows.forEach(([a, b], i) => {
      const y = 204 + i * 28;
      ctx.fillStyle = i === 4 ? '#f4c86a' : 'rgba(240,236,224,0.85)';
      ctx.textAlign = 'right';
      ctx.fillText(a, 110, y);
      ctx.textAlign = 'left';
      ctx.fillText(b, 146, y);
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#e46b5e';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText('★ HIGH: 180 ★', 128, 344);
  } else {
    ctx.fillStyle = '#f4c86a';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('PUB PAYOUTS', 128, 52);

    ctx.fillStyle = '#e7e1d1';
    ctx.font = '600 15px sans-serif';
    ctx.fillText('HOUSE RULES', 128, 78);

    ctx.strokeStyle = 'rgba(244,200,106,0.5)';
    ctx.beginPath();
    ctx.moveTo(28, 94);
    ctx.lineTo(228, 94);
    ctx.stroke();

    const rules = [
      ['BULLSEYE', '50', '#e46b5e'],
      ['OUTER BULL', '25', '#68be84'],
      ['TRIPLE RING', '3x', '#f4c86a'],
      ['DOUBLE RING', '2x', '#f4c86a'],
      ['BEST OF 3', 'WIN', '#e7e1d1'],
    ];
    ctx.font = 'bold 16px monospace';
    rules.forEach(([k, v, col], i) => {
      const y = 132 + i * 32;
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(240,236,224,0.85)';
      ctx.fillText(k, 28, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = col;
      ctx.fillText(v, 228, y);
    });

    ctx.strokeStyle = 'rgba(235,228,210,0.3)';
    ctx.beginPath();
    ctx.moveTo(28, 288);
    ctx.lineTo(228, 288);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(240,236,224,0.82)';
    ctx.font = 'italic 16px Georgia, serif';
    ctx.fillText('Stand behind', 128, 320);
    ctx.fillStyle = '#f4c86a';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText('the brass oche!', 128, 344);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createPongTableTopTexture() {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Rich polished walnut tabletop base
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#4d2714');
  bg.addColorStop(0.5, '#5a2e17');
  bg.addColorStop(1, '#442211');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Wood grain streaks running lengthwise (along X)
  let seed = 8087;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 220; i++) {
    const y = rand() * height;
    ctx.strokeStyle = rand() > 0.35 ? '#261006' : '#734022';
    ctx.globalAlpha = 0.08 + rand() * 0.14;
    ctx.lineWidth = 1 + rand() * 3.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const wave = (rand() - 0.5) * 10;
    ctx.bezierCurveTo(width * 0.33, y + wave, width * 0.66, y - wave, width, y + wave * 0.25);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Painted court border pinstripe (cream-gold)
  ctx.strokeStyle = 'rgba(232,194,116,0.68)';
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  ctx.strokeStyle = 'rgba(138,28,36,0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(34, 34, width - 68, height - 68);

  // Center burgundy stripe with brass-gold double pinstripes
  ctx.fillStyle = 'rgba(116,22,30,0.72)';
  ctx.fillRect(width / 2 - 22, 24, 44, height - 48);
  ctx.fillStyle = '#e5bf6c';
  ctx.fillRect(width / 2 - 25, 24, 4, height - 48);
  ctx.fillRect(width / 2 + 21, 24, 4, height - 48);

  // Center medallion & PINTA PONG decal
  ctx.save();
  ctx.translate(width / 2, height / 2);

  ctx.beginPath();
  ctx.ellipse(0, 0, 148, 86, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#361314';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#dfb55d';
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 0, 136, 74, 0, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(244,225,180,0.65)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8e6bb';
  ctx.font = 'bold 42px Georgia, serif';
  ctx.fillText('PINTA', 0, -16);
  ctx.fillStyle = '#e6b858';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('PONG', 0, 22);

  ctx.fillStyle = 'rgba(245,228,192,0.72)';
  ctx.font = '600 13px sans-serif';
  ctx.fillText('BATUMI • ბათუმი', 0, 50);
  ctx.restore();

  // Subtle painted cup rack placement rings at both table ends
  const cupSpacingX = (0.096 * Math.sqrt(3) / 2) * (width / 1.65);
  const cupSpacingY = 0.096 * (height / 0.78);
  const rackBackX = 0.710 * (width / 1.65);
  ctx.strokeStyle = 'rgba(235,198,120,0.42)';
  ctx.lineWidth = 3;
  for (const dir of [-1, 1]) {
    const rows = [
      { dx: 0, offsets: [-1, 0, 1] },
      { dx: 1, offsets: [-0.5, 0.5] },
      { dx: 2, offsets: [0] },
    ];
    for (const row of rows) {
      const rx = width / 2 + dir * (rackBackX - row.dx * cupSpacingX);
      for (const oy of row.offsets) {
        const ry = height / 2 + oy * cupSpacingY;
        ctx.beginPath();
        ctx.arc(rx, ry, 24, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// -------------------- Helpers --------------------

function buildCupGeometries() {
  // Classic Solo cup profile: height 0.118m, bottom radius 0.030m, top rim radius 0.045m
  const outerPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.029, 0.0),
    new THREE.Vector2(0.0305, 0.008),
    new THREE.Vector2(0.0325, 0.028),
    new THREE.Vector2(0.0342, 0.032),
    new THREE.Vector2(0.0338, 0.036),
    new THREE.Vector2(0.0365, 0.068),
    new THREE.Vector2(0.0385, 0.072),
    new THREE.Vector2(0.0378, 0.076),
    new THREE.Vector2(0.0425, 0.106),
    new THREE.Vector2(0.0435, 0.114),
    new THREE.Vector2(0.0452, 0.118),
  ];
  const outerGeo = new THREE.LatheGeometry(outerPts, 24);

  // Inner white liner cone stopping cleanly just below outer rolled rim
  const innerPts = [
    new THREE.Vector2(0.0436, 0.117),
    new THREE.Vector2(0.0365, 0.072),
    new THREE.Vector2(0.0320, 0.025),
    new THREE.Vector2(0.0282, 0.004),
    new THREE.Vector2(0.0, 0.004),
  ];
  const innerGeo = new THREE.LatheGeometry(innerPts, 24);

  // Rolled white lip torus at the very top rim
  const rimGeo = new THREE.TorusGeometry(0.0446, 0.0022, 8, 28);
  rimGeo.rotateX(Math.PI / 2);

  // Golden beer surface & delicate white foam ring inside the cup
  const beerGeo = new THREE.CircleGeometry(0.0382, 22);
  beerGeo.rotateX(-Math.PI / 2);

  const foamGeo = new THREE.RingGeometry(0.0315, 0.0390, 24);
  foamGeo.rotateX(-Math.PI / 2);

  return { outerGeo, innerGeo, rimGeo, beerGeo, foamGeo };
}

function buildDart(flightColor, mats) {
  const g = new THREE.Group();

  // Steel point tip (extends toward -Z into the dartboard)
  const tip = new THREE.Mesh(
    new THREE.ConeGeometry(0.0018, 0.024, 8),
    mats.steel
  );
  tip.rotation.x = -Math.PI / 2;
  tip.position.z = -0.006;
  g.add(tip);

  // Knurled brass barrel
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0044, 0.0032, 0.044, 10),
    mats.brass
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 0.028;
  g.add(barrel);

  // Slim dark shaft
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0018, 0.0022, 0.046, 8),
    mats.darkMetal
  );
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = 0.072;
  g.add(shaft);

  // Crossed 4-wing flight tail
  const flightMat = new THREE.MeshStandardMaterial({
    color: flightColor,
    roughness: 0.42,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const finGeo = new THREE.PlaneGeometry(0.038, 0.034);
  const finA = new THREE.Mesh(finGeo, flightMat);
  finA.rotation.y = Math.PI / 2;
  finA.position.z = 0.104;
  g.add(finA);

  const finB = new THREE.Mesh(finGeo, flightMat);
  finB.rotation.set(0, Math.PI / 2, Math.PI / 2);
  finB.position.z = 0.104;
  g.add(finB);

  return g;
}

function readPlayerXZ(playerPos) {
  if (!playerPos) return null;
  if (Array.isArray(playerPos)) {
    const x = Number(playerPos[0]);
    const z = Number(playerPos[2]);
    return Number.isFinite(x) && Number.isFinite(z) ? { x, z } : null;
  }
  const x = Number(playerPos.x);
  const z = Number(playerPos.z);
  return Number.isFinite(x) && Number.isFinite(z) ? { x, z } : null;
}

// -------------------- Main Builder --------------------

export function buildBarMiniGameProps(scene) {
  const group = new THREE.Group();
  group.name = 'bar_minigame_props';

  const walnutTex = createWalnutTexture(256, 256);
  const dartboardTex = createDartboardTexture(512);
  const scoreLeftTex = createScoreboardTexture('left');
  const scoreRightTex = createScoreboardTexture('right');
  const pongTopTex = createPongTableTopTexture();

  // Shared materials matching Pinta Bar's warm walnut / brass / burgundy aesthetic
  const mats = {
    walnut: new THREE.MeshStandardMaterial({
      map: walnutTex,
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.04,
    }),
    walnutTrim: new THREE.MeshStandardMaterial({
      color: 0x3a1c0e,
      roughness: 0.36,
      metalness: 0.06,
    }),
    baize: new THREE.MeshStandardMaterial({
      color: 0x4f121b,
      roughness: 0.94,
      metalness: 0.0,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xd4a24a,
      roughness: 0.25,
      metalness: 0.9,
    }),
    brassShade: new THREE.MeshStandardMaterial({
      color: 0xd4a24a,
      roughness: 0.24,
      metalness: 0.9,
      side: THREE.DoubleSide,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0xc9cdd4,
      roughness: 0.22,
      metalness: 0.92,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x1e2025,
      roughness: 0.4,
      metalness: 0.82,
    }),
    boardSide: new THREE.MeshStandardMaterial({
      color: 0x151413,
      roughness: 0.88,
      metalness: 0.05,
    }),
    boardFace: new THREE.MeshStandardMaterial({
      map: dartboardTex,
      roughness: 0.86,
      metalness: 0.02,
    }),
    scoreLeft: new THREE.MeshStandardMaterial({
      map: scoreLeftTex,
      roughness: 0.88,
      metalness: 0.0,
    }),
    scoreRight: new THREE.MeshStandardMaterial({
      map: scoreRightTex,
      roughness: 0.88,
      metalness: 0.0,
    }),
    lampBulb: new THREE.MeshStandardMaterial({
      color: 0xffe4aa,
      emissive: 0xffc663,
      emissiveIntensity: 3.0,
      roughness: 0.2,
    }),
    pongTop: new THREE.MeshStandardMaterial({
      map: pongTopTex,
      roughness: 0.24,
      metalness: 0.06,
    }),
    soloRed: new THREE.MeshPhysicalMaterial({
      color: 0xc91b24,
      roughness: 0.18,
      metalness: 0.04,
      clearcoat: 0.88,
      clearcoatRoughness: 0.12,
    }),
    soloWhite: new THREE.MeshStandardMaterial({
      color: 0xf6f3ec,
      roughness: 0.28,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    beerGold: new THREE.MeshStandardMaterial({
      color: 0xe39e1f,
      emissive: 0x5c3200,
      emissiveIntensity: 0.22,
      roughness: 0.09,
      metalness: 0.05,
    }),
    beerFoam: new THREE.MeshStandardMaterial({
      color: 0xfff5dc,
      roughness: 0.65,
      metalness: 0.0,
    }),
    pingPong: new THREE.MeshStandardMaterial({
      color: 0xfaf7f0,
      emissive: 0xfff2c9,
      emissiveIntensity: 0.12,
      roughness: 0.26,
      metalness: 0.04,
    }),
    contactShadow: new THREE.MeshBasicMaterial({
      color: 0x160903,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    }),
    chalk: new THREE.MeshStandardMaterial({
      color: 0xefeadd,
      roughness: 0.92,
      metalness: 0.0,
    }),
    matBacking: new THREE.MeshStandardMaterial({
      color: 0x1f1713,
      roughness: 0.9,
      metalness: 0.05,
    }),
  };

  // =========================================================================
  // 1. DARTBOARD STATION (south wall at x = -3.4, y = 1.65, z = 5.42, faces -Z)
  // =========================================================================
  const dartStation = new THREE.Group();
  dartStation.name = 'dartboard_station';
  dartStation.position.set(-3.4, 1.65, 5.42);
  dartStation.rotation.y = Math.PI; // local +Z now faces -Z into the room!
  group.add(dartStation);

  // Cabinet main body (rests cleanly above the south wall dado rail at y = 1.39 => local y = -0.26)
  const cabW = 0.62;
  const cabH = 0.56;
  const cabBackZ = -0.068; // world z = 5.488 (against plaster wall at 5.50)

  const cabBack = new THREE.Mesh(
    new THREE.BoxGeometry(cabW, cabH, 0.024),
    mats.walnut
  );
  cabBack.position.set(0, 0.02, cabBackZ + 0.012);
  cabBack.castShadow = true;
  cabBack.receiveShadow = true;
  dartStation.add(cabBack);

  // Rich burgundy baize inner liner
  const baizeBack = new THREE.Mesh(
    new THREE.PlaneGeometry(cabW - 0.055, cabH - 0.055),
    mats.baize
  );
  baizeBack.position.set(0, 0.02, cabBackZ + 0.026);
  dartStation.add(baizeBack);

  // Cabinet box side walls, floor & cornice header
  const sideGeo = new THREE.BoxGeometry(0.028, cabH, 0.098);
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(sideGeo, mats.walnutTrim);
    side.position.set(sx * (cabW / 2 - 0.014), 0.02, cabBackZ + 0.049);
    side.castShadow = true;
    side.receiveShadow = true;
    dartStation.add(side);
  }
  const cabBottom = new THREE.Mesh(
    new THREE.BoxGeometry(cabW + 0.02, 0.028, 0.106),
    mats.walnutTrim
  );
  cabBottom.position.set(0, 0.02 - cabH / 2 + 0.014, cabBackZ + 0.053);
  cabBottom.castShadow = true;
  dartStation.add(cabBottom);

  const cabTop = new THREE.Mesh(
    new THREE.BoxGeometry(cabW + 0.02, 0.028, 0.106),
    mats.walnutTrim
  );
  cabTop.position.set(0, 0.02 + cabH / 2 - 0.014, cabBackZ + 0.053);
  cabTop.castShadow = true;
  dartStation.add(cabTop);

  // Classic crown molding header + subtle brass nameplate
  const crown = new THREE.Mesh(
    new THREE.BoxGeometry(cabW + 0.075, 0.036, 0.128),
    mats.walnut
  );
  crown.position.set(0, 0.02 + cabH / 2 + 0.016, cabBackZ + 0.064);
  crown.castShadow = true;
  dartStation.add(crown);

  const brassPlaque = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.024, 0.008),
    mats.brass
  );
  brassPlaque.position.set(0, 0.02 + cabH / 2 + 0.016, cabBackZ + 0.130);
  dartStation.add(brassPlaque);

  // Bristle dartboard centered at local y = 0.0 (world y = 1.65)
  const boardDepth = 0.038;
  const boardRadius = 0.225;
  const boardBody = new THREE.Mesh(
    new THREE.CylinderGeometry(boardRadius, boardRadius, boardDepth, 48),
    mats.boardSide
  );
  boardBody.rotation.x = Math.PI / 2;
  boardBody.position.set(0, 0, cabBackZ + 0.026 + boardDepth / 2);
  boardBody.castShadow = true;
  boardBody.receiveShadow = true;
  dartStation.add(boardBody);

  const boardFaceZ = cabBackZ + 0.026 + boardDepth + 0.001;
  const boardFace = new THREE.Mesh(
    new THREE.CircleGeometry(boardRadius - 0.001, 48),
    mats.boardFace
  );
  boardFace.position.set(0, 0, boardFaceZ);
  boardFace.receiveShadow = true;
  dartStation.add(boardFace);

  // Outer brass binding strap hugging the bristle cylinder
  const boardBand = new THREE.Mesh(
    new THREE.TorusGeometry(boardRadius + 0.0015, 0.004, 10, 48),
    mats.brass
  );
  boardBand.position.set(0, 0, boardFaceZ - 0.004);
  dartStation.add(boardBand);

  // Hinged side doors angled slightly toward the room (+Z) so chalkboards read clearly
  const doorW = 0.295;
  const doorH = cabH - 0.022;
  const doorT = 0.022;
  const hingeZ = cabBackZ + 0.096;

  function makeCabinetDoor(isViewerLeft) {
    // When local +Z points into the room (-Z world), viewer's left is local +X.
    const dir = isViewerLeft ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.position.set(dir * (cabW / 2 - 0.004), 0.02, hingeZ);
    // Angle slightly forward into the room so zero wall clipping & great readability
    pivot.rotation.y = dir * -0.26;

    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(doorW, doorH, doorT),
      mats.walnut
    );
    panel.position.set(dir * (doorW / 2), 0, -doorT / 2);
    panel.castShadow = true;
    panel.receiveShadow = true;
    pivot.add(panel);

    // Chalk scoreboard surface facing +Z toward the thrower
    const chalk = new THREE.Mesh(
      new THREE.PlaneGeometry(doorW - 0.044, doorH - 0.064),
      isViewerLeft ? mats.scoreLeft : mats.scoreRight
    );
    chalk.position.set(dir * (doorW / 2), 0.008, 0.0015);
    pivot.add(chalk);

    // Brass decorative corner frame strips
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(doorW, 0.018, 0.008), mats.walnutTrim);
    topRail.position.set(dir * (doorW / 2), doorH / 2 - 0.011, 0.003);
    pivot.add(topRail);

    const botRail = new THREE.Mesh(new THREE.BoxGeometry(doorW, 0.028, 0.018), mats.walnutTrim);
    botRail.position.set(dir * (doorW / 2), -doorH / 2 + 0.016, 0.008);
    pivot.add(botRail);

    // Tiny white chalk stick resting on the viewer-left scoreboard ledge
    if (isViewerLeft) {
      const chalkStick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.005, 0.005, 0.042, 8),
        mats.chalk
      );
      chalkStick.rotation.z = Math.PI / 2;
      chalkStick.position.set(dir * 0.14, -doorH / 2 + 0.034, 0.014);
      pivot.add(chalkStick);
    }

    // Two gleaming brass barrel hinges per door
    for (const hy of [-0.16, 0.16]) {
      const hinge = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0065, 0.0065, 0.048, 10),
        mats.brass
      );
      hinge.position.set(0, hy, 0.002);
      pivot.add(hinge);
    }

    // Brass knob on the outer opening edge
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.009, 10, 10),
      mats.brass
    );
    knob.position.set(dir * (doorW - 0.018), 0, 0.014);
    pivot.add(knob);

    return pivot;
  }

  dartStation.add(makeCabinetDoor(true));
  dartStation.add(makeCabinetDoor(false));

  // 3 colorful darts stuck cleanly into the board
  const dartSpecs = [
    { x: 0.004, y: 0.098, rx: 0.14, ry: -0.06, color: 0xc8242b },  // near triple 20 (red)
    { x: -0.042, y: -0.036, rx: 0.18, ry: 0.11, color: 0x1e8c48 }, // lower inner wedge (green)
    { x: 0.088, y: 0.028, rx: 0.11, ry: -0.15, color: 0xe6a825 },  // right mid wedge (gold)
  ];
  for (const spec of dartSpecs) {
    const dart = buildDart(spec.color, mats);
    dart.position.set(spec.x, spec.y, boardFaceZ);
    dart.rotation.set(spec.rx, spec.ry, 0);
    dartStation.add(dart);
  }

  // Warm brass overhead mini-lamp arcing cleanly out over the dartboard
  const lampGroup = new THREE.Group();
  lampGroup.name = 'dartboard_lamp';
  dartStation.add(lampGroup);

  const wallPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.042, 0.018, 16),
    mats.brass
  );
  wallPlate.rotation.x = Math.PI / 2;
  wallPlate.position.set(0, 0.37, cabBackZ + 0.009);
  lampGroup.add(wallPlate);

  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.37, cabBackZ + 0.016),
    new THREE.Vector3(0, 0.435, cabBackZ + 0.12),
    new THREE.Vector3(0, 0.405, cabBackZ + 0.255),
    new THREE.Vector3(0, 0.355, cabBackZ + 0.295),
  ]);
  const arm = new THREE.Mesh(
    new THREE.TubeGeometry(armCurve, 18, 0.0085, 8, false),
    mats.brass
  );
  lampGroup.add(arm);

  // Classic tubular brass picture-light shade (open toward board & floor, shields viewer)
  const shadeGroup = new THREE.Group();
  shadeGroup.position.set(0, 0.345, cabBackZ + 0.30);
  shadeGroup.rotation.x = 0.42;
  lampGroup.add(shadeGroup);

  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.30, 16, 1, true, -0.06 * Math.PI, Math.PI * 1.06),
    mats.brassShade
  );
  shade.rotation.z = Math.PI / 2;
  shadeGroup.add(shade);

  // Semicircular end caps matched to the shade trough
  const capGeo = new THREE.CircleGeometry(0.028, 12, -0.06 * Math.PI, Math.PI * 1.06);
  for (const ex of [-0.15, 0.15]) {
    const cap = new THREE.Mesh(capGeo, mats.brassShade);
    cap.rotation.y = -Math.PI / 2;
    cap.position.x = ex;
    shadeGroup.add(cap);
  }

  // Emissive warm filament diffuser strip
  const bulbMat = mats.lampBulb.clone();
  const bulb = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.22, 10),
    bulbMat
  );
  bulb.rotation.z = Math.PI / 2;
  bulb.position.set(0, 0.335, cabBackZ + 0.295);
  lampGroup.add(bulb);

  // Calibrated low-intensity warm overhead PointLight
  const dartLight = new THREE.PointLight(0xffcb78, 1.35, 3.6, 2);
  dartLight.position.set(0, 0.29, cabBackZ + 0.28);
  lampGroup.add(dartLight);

  // Brass Floor Throw Line (Oche) at z = 3.65, x in [-3.9, -2.9]
  const ocheGroup = new THREE.Group();
  ocheGroup.name = 'dart_oche';
  ocheGroup.position.set(-3.4, 0, 3.65);

  const ochePad = new THREE.Mesh(
    new THREE.BoxGeometry(1.08, 0.005, 0.14),
    mats.matBacking
  );
  ochePad.position.y = 0.0025;
  ochePad.receiveShadow = true;
  ocheGroup.add(ochePad);

  const ocheBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.010, 0.052),
    mats.brass
  );
  ocheBar.position.y = 0.006;
  ocheBar.receiveShadow = true;
  ocheGroup.add(ocheBar);

  for (const rx of [-0.46, 0.46]) {
    for (const rz of [-0.016, 0.016]) {
      const rivet = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 8),
        mats.darkMetal
      );
      rivet.position.set(rx, 0.012, rz);
      ocheGroup.add(rivet);
    }
  }
  group.add(ocheGroup);

  // Subtle pulsing gold floor interaction ring around the oche throw position
  const dartRingMat = new THREE.MeshBasicMaterial({
    color: 0xf4c45d,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const dartRing = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.54, 48),
    dartRingMat
  );
  dartRing.rotation.x = -Math.PI / 2;
  dartRing.position.set(-3.4, 0.011, 3.65);
  group.add(dartRing);

  // =========================================================================
  // 2. BEER PONG CORNER TABLE (x = 5.15, z = 4.55, 1.65m x 0.78m, height 0.78m)
  // =========================================================================
  const tableW = 1.65;
  const tableD = 0.78;
  const tableH = 0.78;
  const topT = 0.048;

  const pongTable = new THREE.Group();
  pongTable.name = 'beer_pong_table';
  pongTable.position.set(5.15, 0, 4.55);
  group.add(pongTable);

  // Dark walnut tabletop with PINTA PONG CanvasTexture on top face
  const topMaterials = [
    mats.walnutTrim, // +X
    mats.walnutTrim, // -X
    mats.pongTop,    // +Y top surface
    mats.walnutTrim, // -Y
    mats.walnutTrim, // +Z
    mats.walnutTrim, // -Z
  ];
  const tabletop = new THREE.Mesh(
    new THREE.BoxGeometry(tableW, topT, tableD),
    topMaterials
  );
  tabletop.position.y = tableH - topT / 2;
  tabletop.castShadow = true;
  tabletop.receiveShadow = true;
  pongTable.add(tabletop);

  // Brass edge trim wrapping all four sides of the tabletop
  const trimH = topT + 0.004;
  const trimT = 0.011;
  for (const sz of [-1, 1]) {
    const railX = new THREE.Mesh(
      new THREE.BoxGeometry(tableW + trimT * 2, trimH, trimT),
      mats.brass
    );
    railX.position.set(0, tableH - topT / 2, sz * (tableD / 2 + trimT / 2 - 0.002));
    pongTable.add(railX);
  }
  for (const sx of [-1, 1]) {
    const railZ = new THREE.Mesh(
      new THREE.BoxGeometry(trimT, trimH, tableD),
      mats.brass
    );
    railZ.position.set(sx * (tableW / 2 + trimT / 2 - 0.002), tableH - topT / 2, 0);
    pongTable.add(railZ);
  }

  // Brass corner accent brackets
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, trimH + 0.004, 0.055),
        mats.brass
      );
      cap.position.set(
        sx * (tableW / 2 - 0.018),
        tableH - topT / 2,
        sz * (tableD / 2 - 0.018)
      );
      pongTable.add(cap);
    }
  }

  // Recessed walnut apron skirt under tabletop
  const apronH = 0.068;
  const apronY = tableH - topT - apronH / 2;
  for (const sz of [-1, 1]) {
    const aX = new THREE.Mesh(
      new THREE.BoxGeometry(tableW - 0.22, apronH, 0.028),
      mats.walnutTrim
    );
    aX.position.set(0, apronY, sz * (tableD / 2 - 0.085));
    pongTable.add(aX);
  }
  for (const sx of [-1, 1]) {
    const aZ = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, apronH, tableD - 0.17),
      mats.walnutTrim
    );
    aZ.position.set(sx * (tableW / 2 - 0.12), apronY, 0);
    pongTable.add(aZ);
  }

  // Sturdy black metal trestle legs with brass leveling feet & cross-stretcher
  const legH = tableH - topT;
  const legX = 0.62;
  const legZSpan = 0.285;
  const postGeo = new THREE.BoxGeometry(0.044, legH - 0.016, 0.044);
  const footGeo = new THREE.CylinderGeometry(0.026, 0.030, 0.016, 12);

  for (const sx of [-1, 1]) {
    const lx = sx * legX;
    for (const sz of [-1, 1]) {
      const lz = sz * legZSpan;
      const post = new THREE.Mesh(postGeo, mats.darkMetal);
      post.position.set(lx, 0.016 + (legH - 0.016) / 2, lz);
      post.castShadow = true;
      post.receiveShadow = true;
      pongTable.add(post);

      const foot = new THREE.Mesh(footGeo, mats.brass);
      foot.position.set(lx, 0.008, lz);
      pongTable.add(foot);
    }

    // Upper & lower trestle crossbars connecting front/back posts
    const topBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.046, 0.034, legZSpan * 2 + 0.06),
      mats.darkMetal
    );
    topBar.position.set(lx, legH - 0.022, 0);
    pongTable.add(topBar);

    const lowBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.032, legZSpan * 2),
      mats.darkMetal
    );
    lowBar.position.set(lx, 0.175, 0);
    pongTable.add(lowBar);
  }

  // Central longitudinal steel stretcher & diagonal gussets
  const stretcher = new THREE.Mesh(
    new THREE.BoxGeometry(legX * 2, 0.036, 0.036),
    mats.darkMetal
  );
  stretcher.position.set(0, 0.175, 0);
  stretcher.castShadow = true;
  pongTable.add(stretcher);

  for (const sx of [-1, 1]) {
    const brace = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.022, 0.022),
      mats.darkMetal
    );
    brace.position.set(sx * (legX - 0.12), 0.28, 0);
    brace.rotation.z = sx * 0.68;
    pongTable.add(brace);
  }

  // 12 glossy red Solo cups (6 per end in crisp 3-2-1 triangles!)
  const cupGeos = buildCupGeometries();
  const cupSpacingZ = 0.096;
  const cupStepX = cupSpacingZ * Math.sqrt(3) * 0.5;
  const backRowX = 0.710;

  const cupPrototype = new THREE.Group();
  const outerCup = new THREE.Mesh(cupGeos.outerGeo, mats.soloRed);
  outerCup.castShadow = true;
  outerCup.receiveShadow = true;
  cupPrototype.add(outerCup);

  const innerCup = new THREE.Mesh(cupGeos.innerGeo, mats.soloWhite);
  cupPrototype.add(innerCup);

  const rimCup = new THREE.Mesh(cupGeos.rimGeo, mats.soloWhite);
  rimCup.position.y = 0.118;
  cupPrototype.add(rimCup);

  const beerDisk = new THREE.Mesh(cupGeos.beerGeo, mats.beerGold);
  beerDisk.position.y = 0.089;
  cupPrototype.add(beerDisk);

  const foamRing = new THREE.Mesh(cupGeos.foamGeo, mats.beerFoam);
  foamRing.position.y = 0.090;
  cupPrototype.add(foamRing);

  const rackRows = [
    { step: 0, zOffsets: [-1, 0, 1] },
    { step: 1, zOffsets: [-0.5, 0.5] },
    { step: 2, zOffsets: [0] },
  ];
  for (const dir of [-1, 1]) {
    for (const row of rackRows) {
      const cx = dir * (backRowX - row.step * cupStepX);
      for (const oz of row.zOffsets) {
        const cup = cupPrototype.clone();
        cup.position.set(cx, tableH, oz * cupSpacingZ);
        pongTable.add(cup);
      }
    }
  }

  // 2 crisp white ping-pong balls (one resting, one gently bobbing/glinting near center)
  const ballGeo = new THREE.SphereGeometry(0.020, 20, 16);
  const shadowGeo = new THREE.CircleGeometry(0.024, 16);
  shadowGeo.rotateX(-Math.PI / 2);

  const ballRest = new THREE.Mesh(ballGeo, mats.pingPong);
  ballRest.position.set(-0.11, tableH + 0.020, 0.14);
  ballRest.castShadow = true;
  pongTable.add(ballRest);

  const ballRestShadow = new THREE.Mesh(shadowGeo, mats.contactShadow);
  ballRestShadow.position.set(-0.11, tableH + 0.0012, 0.14);
  pongTable.add(ballRestShadow);

  const heroBallMat = mats.pingPong.clone();
  const heroBall = new THREE.Mesh(ballGeo, heroBallMat);
  heroBall.position.set(0.07, tableH + 0.028, -0.08);
  heroBall.castShadow = true;
  pongTable.add(heroBall);

  const heroBallShadowMat = mats.contactShadow.clone();
  const heroBallShadow = new THREE.Mesh(shadowGeo, heroBallShadowMat);
  heroBallShadow.position.set(0.07, tableH + 0.0012, -0.08);
  pongTable.add(heroBallShadow);

  // Subtle glowing elliptical gold floor indicator ring around the Beer Pong table
  const pongRingMat = new THREE.MeshBasicMaterial({
    color: 0xf4c45d,
    transparent: true,
    opacity: 0.07,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pongRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.03, 56),
    pongRingMat
  );
  pongRing.rotation.x = -Math.PI / 2;
  pongRing.scale.set(1.04, 0.62, 1);
  pongRing.position.set(5.15, 0.011, 4.55);
  group.add(pongRing);

  if (scene) {
    scene.add(group);
  }

  // Exact contract metadata
  const colliders = [
    { id: 'beer_pong_table', type: 'box', minX: 4.30, maxX: 6.00, minZ: 4.14, maxZ: 4.96 },
  ];

  const interactables = [
    { id: 'dartboard', type: 'darts', label: 'Play Darts (Bet ₾)', pos: [-3.4, 1.35, 4.75], radius: 2.35 },
    { id: 'beer_pong', type: 'beer_pong', label: 'Play Beer Pong (Bet ₾)', pos: [5.15, 0.85, 4.55], radius: 2.1 },
  ];

  const dartSpot = interactables[0];
  const pongSpot = interactables[1];

  function update(t = 0, playerPos = null) {
    const time = Number.isFinite(t) ? t : 0;
    const p = readPlayerXZ(playerPos);

    // Subtle ping-pong ball bob + glint shimmer near table center
    const bobWave = 0.5 + 0.5 * Math.sin(time * 2.8);
    heroBall.position.y = tableH + 0.022 + bobWave * 0.036;
    heroBall.rotation.y = time * 0.9;
    heroBallMat.emissiveIntensity = 0.14 + bobWave * 0.30;
    const sScale = 0.88 + (1 - bobWave) * 0.22;
    heroBallShadow.scale.set(sScale, 1, sScale);
    heroBallShadowMat.opacity = 0.22 + (1 - bobWave) * 0.18;

    // Gentle warm overhead dartboard lamp filament breath
    const lampPulse = Math.sin(time * 2.1) * 0.06;
    dartLight.intensity = 1.35 + lampPulse;
    bulbMat.emissiveIntensity = 2.9 + lampPulse * 2.4;

    // Pulsing golden floor indicator rings when player approaches
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.8);

    let dartNear = 0;
    let pongNear = 0;
    if (p) {
      const dd = Math.hypot(p.x - dartSpot.pos[0], p.z - dartSpot.pos[2]);
      const dp = Math.hypot(p.x - pongSpot.pos[0], p.z - pongSpot.pos[2]);
      if (dd < dartSpot.radius + 0.8) {
        dartNear = Math.max(0, Math.min(1, (dartSpot.radius + 0.8 - dd) / 1.4));
      }
      if (dp < pongSpot.radius + 0.8) {
        pongNear = Math.max(0, Math.min(1, (pongSpot.radius + 0.8 - dp) / 1.4));
      }
    }

    dartRingMat.opacity = 0.06 + 0.04 * pulse + dartNear * (0.28 + 0.22 * pulse);
    const dScale = 1 + dartNear * 0.05 * pulse;
    dartRing.scale.set(dScale, dScale, 1);

    pongRingMat.opacity = 0.05 + 0.03 * pulse + pongNear * (0.26 + 0.20 * pulse);
    pongRing.scale.set(1.04 + pongNear * 0.025 * pulse, 0.62 + pongNear * 0.02 * pulse, 1);
  }

  return {
    group,
    colliders,
    interactables,
    update,
  };
}
