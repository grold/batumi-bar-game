import * as THREE from 'three';

const TAU = Math.PI * 2;
const DOOR_X = -0.2;
const FACADE_Z = 5.62;
const TERRACE_MIN_X = -9.5;
const TERRACE_MAX_X = 9.5;
const TERRACE_MIN_Z = 5.5;
const TERRACE_MAX_Z = 16.5;
const BALUSTRADE_Z = 15.8;
const WATER_Y = -0.85;

// Georgian Mkhedruli alphabet for the illuminated Alphabet Tower DNA band.
const GEORGIAN_LETTERS = 'აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ';

const BENCH_COLLIDERS = [
  { minX: -5.02, maxX: -3.38, minZ: 13.44, maxZ: 14.16 },
  { minX: 2.98, maxX: 4.62, minZ: 13.44, maxZ: 14.16 },
];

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
    map: registerTexture(new THREE.CanvasTexture(colCanvas), disposables, { repeatX: 6, repeatY: 3.6 }),
    roughnessMap: registerTexture(new THREE.CanvasTexture(roughCanvas), disposables, {
      repeatX: 6,
      repeatY: 3.6,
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

// ---------- Main Export: Batumi Boulevard Seafront Terrace ----------

export function buildBatumiBoulevard(scene) {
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

  // Shared PBR materials
  const paverMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: paverTex.map,
      roughnessMap: paverTex.roughnessMap,
      roughness: 0.82,
      metalness: 0.08,
    })
  );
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

  // ---------- 1. Twilight Sky Dome (Radius 42 centered near z=12 -> stays inside camera.far=60) ----------
  const skyDomeMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  const skyDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(42, 32, 20)), skyDomeMat);
  skyDome.position.set(0, 1.5, 12.0);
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
  for (let x = -9.0; x <= 9.01; x += 0.56) {
    if (Math.abs(x) < 0.28 || Math.abs(Math.abs(x) - 4.7) < 0.3 || Math.abs(Math.abs(x) - 9.4) < 0.3) continue;
    southPositions.push([x, 0.22, BALUSTRADE_Z]);
  }
  const sidePositions = [];
  for (const sx of [-9.35, 9.35]) {
    for (let z = 6.9; z <= 15.2; z += 0.62) {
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

  // Side return curbs & top coping rails along x = ±9.35
  for (const sx of [-9.35, 9.35]) {
    const sCurb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.22, 9.6)), creamStoneMat);
    sCurb.position.set(sx, 0.11, 11.0);
    group.add(sCurb);
    const sRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.13, 9.6)), creamStoneMat);
    sRail.position.set(sx, 0.985, 11.0);
    group.add(sRail);
  }

  // Balustrade square stone piers + glowing globe pier lamps
  const pierGeo = trackGeo(new THREE.BoxGeometry(0.56, 1.12, 0.56));
  const pierCapGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.12, 0.68));
  const pierGlobeGeo = trackGeo(new THREE.SphereGeometry(0.145, 12, 10));
  const pierHalos = [];
  for (const px of [-9.35, -4.7, 0.0, 4.7, 9.35]) {
    const pier = new THREE.Mesh(pierGeo, creamStoneMat);
    pier.position.set(px, 0.56, BALUSTRADE_Z);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);

    const cap = new THREE.Mesh(pierCapGeo, creamStoneMat);
    cap.position.set(px, 1.16, BALUSTRADE_Z);
    group.add(cap);

    if (px === -4.7 || px === 4.7 || px === 0.0) {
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

  // Flanking cafe terrace planters & hedges reaching x = ±9.5 so zero awkward wall cutoff!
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

  // ---------- 5. Two Wooden / Cast-Iron Seafront Benches ----------
  const benchLeft = createBench(disposables, oakBenchMat, ironMat, brassMat);
  benchLeft.position.set(-4.2, 0, 13.8);
  benchLeft.rotation.y = 0.16;
  group.add(benchLeft);

  const benchRight = createBench(disposables, oakBenchMat, ironMat, brassMat);
  benchRight.position.set(3.8, 0, 13.8);
  benchRight.rotation.y = -0.16;
  group.add(benchRight);

  // ---------- 6. Warm Batumi Promenade Lamp Posts ----------
  const lampPosts = [];
  const lampCoords = [
    [-7.6, 14.55],
    [7.6, 14.55],
    [-6.65, 8.65],
    [6.65, 8.65],
  ];
  for (const [lx, lz] of lampCoords) {
    const lp = createLampPost(disposables, ironMat, lampGlassMat, warmHaloTex, 3.55);
    lp.group.position.set(lx, 0, lz);
    lp.group.rotation.y = lx < 0 ? 0.35 : -0.35;
    group.add(lp.group);
    lampPosts.push(lp);
  }

  // ---------- 7. Silhouette Palm Trees framing the Terrace ----------
  const palms = [];
  const palmSpecs = [
    [-9.15, 0.0, 12.1, 5.7, 0.72, 2.4, 11],
    [9.15, 0.0, 11.7, 6.0, 0.68, -0.5, 22],
    [-8.9, 0.0, 7.3, 4.9, 0.52, 2.9, 33],
    [8.9, 0.0, 7.3, 5.1, 0.58, 0.3, 44],
    [-12.2, -0.35, 16.4, 6.4, 0.78, 1.9, 55],
    [12.4, -0.35, 16.6, 6.8, 0.85, -0.2, 66],
    [15.8, -0.35, 19.2, 5.9, 0.65, 0.6, 77],
  ];
  for (const [px, py, pz, ph, lean, pyaw, seed] of palmSpecs) {
    const p = createPalmTree(disposables, palmTrunkMat, palmFrondMat, ph, lean, pyaw, seed);
    p.group.position.set(px, py, pz);
    group.add(p.group);
    palms.push(p);
  }

  // ---------- 8. Animated Shimmering Black Sea Water (z in [16.0, 90.0]) ----------
  const waterGeo = trackGeo(new THREE.PlaneGeometry(96, 74, 48, 30));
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
  water.position.set(0, WATER_Y, 53.0);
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
  const foam = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(46, 0.65)), foamMat);
  foam.rotation.x = -Math.PI * 0.5;
  foam.position.set(0, WATER_Y + 0.06, 16.75);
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

  // ---------- 9. Iconic Batumi Night Landmarks ----------

  // 9A. Alphabet Tower (east / screen-LEFT looking toward Black Sea!)
  const alphaGroup = new THREE.Group();
  alphaGroup.position.set(18.2, WATER_Y, 29.8);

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

  group.add(alphaGroup);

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
    doorOutsidePos: [-0.2, 0, 7.25],
    doorInsidePos: [-0.2, 0, 4.35],
    wakePos: [-0.2, 0, 8.2],
    wakeYaw: Math.PI, // facing +Z toward Black Sea (model yaw 0 faces -Z)
    seaAirZones: [
      { x: -4.2, z: 13.8, radius: 2.3, label: 'Breathe Sea Air (-Hangover)' },
      { x: 3.8, z: 13.8, radius: 2.3, label: 'Watch Batumi Seafront' },
    ],
    isOutside(pos) {
      return Boolean(pos && pos.z > 5.55);
    },
    clampOutside(pos, radius = 0) {
      if (!pos) return pos;
      const r = clamp(Number(radius) || 0, 0, 0.42);
      const minX = -8.8 + Math.min(r, 0.25);
      const maxX = 8.8 - Math.min(r, 0.25);
      const minZ = 6.15 + Math.min(r, 0.2);
      const maxZ = 15.2 - Math.min(r, 0.2);

      pos.x = clamp(pos.x, minX, maxX);
      pos.z = clamp(pos.z, minZ, maxZ);

      // Gently deflect around the two solid seafront benches so Valeko never clips through wood slats
      for (const b of BENCH_COLLIDERS) {
        const cx = clamp(pos.x, b.minX, b.maxX);
        const cz = clamp(pos.z, b.minZ, b.maxZ);
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const dSq = dx * dx + dz * dz;
        const pad = Math.max(0.24, r);
        if (dSq < pad * pad) {
          if (dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            const push = pad - d;
            pos.x += (dx / d) * push;
            pos.z += (dz / d) * push;
          } else {
            pos.z = b.minZ - pad;
          }
        }
      }

      pos.x = clamp(pos.x, minX, maxX);
      pos.z = clamp(pos.z, minZ, maxZ);
      return pos;
    },
    update(t = 0, outsideActive = true, hangoverNorm = 0, atmState = null) {
      const active = outsideActive !== false;
      const h = clamp(Number(hangoverNorm) || 0, 0, 1);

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
          el.light.intensity = el.base * factor * shimmer;
        }
      }
      if (!active) return;

      // Animated Black Sea gentle wave vertices & scrolling ripple sheen
      seaRippleTex.offset.set(t * 0.012, -t * 0.028);
      if (++waveFrameSkip >= 2) {
        waveFrameSkip = 0;
        const posAttr = waterGeo.attributes.position;
        for (let i = 0; i < posAttr.count; i++) {
          const vx = posAttr.getX(i);
          const vz = posAttr.getZ(i);
          const swell =
            Math.sin(vz * 0.24 + t * 1.15 + vx * 0.04) * 0.16 +
            Math.cos(vx * 0.18 - t * 0.85 + vz * 0.09) * 0.08;
          posAttr.setY(i, waterBaseY[i] + swell);
        }
        posAttr.needsUpdate = true;
        waterGeo.computeVertexNormals();
      }
      foam.position.z = 16.72 + Math.sin(t * 1.4) * 0.14;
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
