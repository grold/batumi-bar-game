import * as THREE from 'three';

// -------------------- Procedural Texture Helpers (Zero External Fetches) --------------------

function makeCanvasTexture(width, height, drawFn, { colorSpace = THREE.SRGBColorSpace, repeatX = 1, repeatY = 1, fallbackHex = '#888888' } = {}) {
  if (typeof document === 'undefined' || !document.createElement) {
    const c = new THREE.Color(fallbackHex);
    const data = new Uint8Array([
      Math.round(c.r * 255),
      Math.round(c.g * 255),
      Math.round(c.b * 255),
      255,
    ]);
    const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.colorSpace = colorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) drawFn(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function createResourceTracker() {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  return {
    geo(g) {
      geometries.add(g);
      return g;
    },
    mat(m) {
      materials.add(m);
      return m;
    },
    tex(t) {
      textures.add(t);
      return t;
    },
    dispose() {
      for (const g of geometries) g.dispose?.();
      for (const m of materials) m.dispose?.();
      for (const t of textures) t.dispose?.();
      geometries.clear();
      materials.clear();
      textures.clear();
    },
  };
}

function roundedRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

// -------------------- CanvasTexture Generators --------------------

function makeBeerLabelTexture(res) {
  return res.tex(makeCanvasTexture(512, 256, (ctx, w, h) => {
    // Cream parchment base
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#f7ecd1');
    grad.addColorStop(0.5, '#f2e0b6');
    grad.addColorStop(1, '#e7d09c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle paper grain
    ctx.fillStyle = 'rgba(110, 74, 24, 0.05)';
    for (let i = 0; i < 65; i++) {
      ctx.fillRect((i * 73) % w, (i * 41) % h, 8 + (i % 9), 1.5);
    }

    // Outer emerald + gold bands
    ctx.fillStyle = '#17482a';
    ctx.fillRect(0, 0, w, 26);
    ctx.fillRect(0, h - 26, w, 26);

    ctx.strokeStyle = '#c89b3b';
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 32, w - 20, h - 64);

    ctx.strokeStyle = '#17482a';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 40, w - 36, h - 80);

    // Gold decorative arch pill behind title
    roundedRectPath(ctx, 56, 56, w - 112, 74, 16);
    ctx.fillStyle = '#17482a';
    ctx.fill();
    ctx.strokeStyle = '#d7ac4a';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Wheat sprig dots on sides
    ctx.fillStyle = '#d7ac4a';
    for (const sx of [78, w - 78]) {
      for (let j = -1; j <= 1; j++) {
        ctx.beginPath();
        ctx.ellipse(sx, 93 + j * 14, 5, 9, sx < w / 2 ? -0.45 : 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Main title: PILSNER
    ctx.fillStyle = '#fbe3a4';
    ctx.font = 'bold 54px Georgia, serif';
    ctx.fillText('PILSNER', w / 2, 95);

    // Georgian subtitle: • ბათუმი •
    ctx.fillStyle = '#163f26';
    ctx.font = 'bold 34px "Noto Sans Georgian", sans-serif';
    ctx.fillText('• ბათუმი •', w / 2, 164);

    // Footer meta
    ctx.fillStyle = '#6f4e18';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('ПИНТА БАР  •  CRAFT  •  5.2%', w / 2, 200);

    ctx.fillStyle = '#e7c46a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('BATUMI COAST BREW', w / 2, h - 13);
  }, { fallbackHex: '#f2e0b6' }));
}

function makePineBoardTexture(res) {
  return res.tex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#cfa972';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 90; i++) {
      const y = (i / 90) * h;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(130, 84, 34, 0.24)' : 'rgba(244, 219, 174, 0.16)';
      ctx.lineWidth = 1.2 + (i % 4) * 0.7;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.35, y + Math.sin(i) * 5, w * 0.65, y - Math.cos(i) * 4, w, y + Math.sin(i * 0.7) * 3);
      ctx.stroke();
    }
  }, { fallbackHex: '#cfa972' }));
}

function makeDoughCrustTexture(res) {
  return res.tex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c87f2d');
    grad.addColorStop(0.5, '#dea04a');
    grad.addColorStop(1, '#ba6d20');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Baked blisters and light flour dusting
    for (let i = 0; i < 120; i++) {
      const x = (i * 53) % w;
      const y = (i * 89) % h;
      const r = 2 + (i % 7);
      ctx.fillStyle = i % 4 === 0
        ? 'rgba(255, 240, 208, 0.22)'
        : i % 3 === 0
          ? 'rgba(116, 56, 12, 0.34)'
          : 'rgba(176, 98, 22, 0.22)';
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.4, r * 0.85, (i % 5) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, { fallbackHex: '#d99842' }));
}

function makeCheeseTexture(res) {
  return res.tex(makeCanvasTexture(256, 128, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.5);
    grad.addColorStop(0, '#fff7dc');
    grad.addColorStop(0.7, '#ffeab0');
    grad.addColorStop(1, '#e8be6a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 42; i++) {
      const x = (i * 61) % w;
      const y = (i * 37) % h;
      ctx.fillStyle = i % 5 === 0 ? 'rgba(196, 118, 24, 0.32)' : 'rgba(255, 255, 240, 0.32)';
      ctx.beginPath();
      ctx.ellipse(x, y, 10 + (i % 12), 5 + (i % 6), (i % 3) * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, { fallbackHex: '#ffefb8' }));
}

function makeBarTowelTexture(res) {
  return res.tex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    // Warm cream cotton base
    ctx.fillStyle = '#f3ead7';
    ctx.fillRect(0, 0, w, h);

    // Woven linen crosshatch
    ctx.fillStyle = 'rgba(150, 126, 94, 0.08)';
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1.5);
    for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 1.5, h);

    // Classic bartender double burgundy stripes down left & right edges + center pin
    const stripeSets = [
      { x: 24, w: 18, color: '#6f1726' },
      { x: 48, w: 6, color: '#8f2637' },
      { x: w - 42, w: 18, color: '#6f1726' },
      { x: w - 54, w: 6, color: '#8f2637' },
      { x: w * 0.5 - 2, w: 4, color: 'rgba(111, 23, 38, 0.32)' },
    ];
    for (const s of stripeSets) {
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x, 0, s.w, h);
    }

    // Subtle hem bands near ends
    ctx.fillStyle = '#6f1726';
    ctx.fillRect(0, 14, w, 6);
    ctx.fillRect(0, h - 20, w, 6);
    ctx.fillStyle = '#c89b3b';
    ctx.fillRect(0, 24, w, 2.5);
    ctx.fillRect(0, h - 26, w, 2.5);
  }, { fallbackHex: '#f0e4cd' }));
}

function makeDarkWalnutTexture(res) {
  return res.tex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 16, w * 0.5, h * 0.5, w * 0.62);
    grad.addColorStop(0, '#5a321b');
    grad.addColorStop(0.6, '#432211');
    grad.addColorStop(1, '#2b1409');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 95; i++) {
      const y = (i / 95) * h;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(22, 9, 3, 0.34)' : 'rgba(132, 78, 42, 0.16)';
      ctx.lineWidth = 1.0 + (i % 4) * 0.65;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.32, y + Math.sin(i * 0.9) * 5, w * 0.68, y - Math.cos(i * 0.7) * 5, w, y + Math.sin(i * 0.5) * 3);
      ctx.stroke();
    }
  }, { fallbackHex: '#432211' }));
}

function makeChachaLabelTexture(res) {
  return res.tex(makeCanvasTexture(512, 256, (ctx, w, h) => {
    // Cream parchment base with subtle vintage vignette
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#fbf2dc');
    grad.addColorStop(0.5, '#f5e4be');
    grad.addColorStop(1, '#e8cfa0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Wine-burgundy top/bottom bands + double gold trim
    ctx.fillStyle = '#5e1422';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillRect(0, h - 24, w, 24);
    ctx.strokeStyle = '#c89b3b';
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 30, w - 20, h - 60);
    ctx.strokeStyle = '#5e1422';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 38, w - 36, h - 76);

    // Tiny golden grape cluster emblems flanking the Georgian title
    for (const sx of [68, w - 68]) {
      ctx.fillStyle = '#6f1a2c';
      for (const [ox, oy] of [[-7, -8], [7, -8], [0, -8], [-5, 3], [5, 3], [0, 14]]) {
        ctx.beginPath();
        ctx.arc(sx + ox, 98 + oy, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#3f5a28';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, 82);
      ctx.lineTo(sx + 4, 72);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Crisp unmirrored Georgian + Latin title: ჭაჭა • CHACHA
    ctx.fillStyle = '#4c0f1b';
    ctx.font = 'bold 58px "Noto Sans Georgian", sans-serif';
    ctx.fillText('ჭაჭა', w / 2, 92);

    roundedRectPath(ctx, 114, 134, w - 228, 48, 12);
    ctx.fillStyle = '#5e1422';
    ctx.fill();
    ctx.strokeStyle = '#d7ac4a';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#fce5a8';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText('CHACHA', w / 2, 159);

    ctx.fillStyle = '#6f4e18';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('KAKHETI  •  GRAPE SPIRIT  •  60%', w / 2, 202);

    ctx.fillStyle = '#e7c46a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('ПИНТА БАР • ბათუმი', w / 2, h - 12);
  }, { fallbackHex: '#f5e4be' }));
}

function makeKnurlTexture(res) {
  return res.tex(makeCanvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1b1d22';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#333842';
    ctx.lineWidth = 2;
    for (let i = -h; i < w + h; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, h);
      ctx.lineTo(i + h, 0);
      ctx.stroke();
    }
  }, { repeatX: 2, repeatY: 3, fallbackHex: '#1f2228' }));
}

function makePhoneRecTexture(res) {
  return res.tex(makeCanvasTexture(256, 512, (ctx, w, h) => {
    // Camera preview background (warm bokeh pub scene!)
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#1a120d');
    bg.addColorStop(0.22, '#2d1c13');
    bg.addColorStop(0.56, '#432514');
    bg.addColorStop(0.78, '#1d2d3d');
    bg.addColorStop(1, '#090b10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Warm pub bokeh blobs simulating a live bar-brawl viewfinder feed
    const bokeh = [
      [54, 150, 42, 'rgba(255, 184, 76, 0.36)'],
      [196, 134, 50, 'rgba(255, 146, 54, 0.30)'],
      [128, 224, 62, 'rgba(76, 194, 201, 0.22)'],
      [88, 290, 48, 'rgba(240, 204, 122, 0.26)'],
      [182, 272, 44, 'rgba(224, 83, 68, 0.24)'],
    ];
    for (const [bx, by, br, col] of bokeh) {
      const g = ctx.createRadialGradient(bx, by, 2, bx, by, br);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle brawl action silhouettes inside preview
    ctx.fillStyle = 'rgba(20, 14, 12, 0.55)';
    ctx.beginPath();
    ctx.ellipse(98, 286, 26, 48, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(164, 280, 28, 52, -0.25, 0, Math.PI * 2);
    ctx.fill();

    // Top camera HUD bar
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(0, 0, w, 72);

    // Bold red REC pill
    roundedRectPath(ctx, 16, 18, 126, 38, 19);
    ctx.fillStyle = 'rgba(20, 0, 0, 0.72)';
    ctx.fill();
    ctx.strokeStyle = '#ff4b4b';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Red dot base (animated blink dot mesh sits right above this exact coord too!)
    ctx.fillStyle = '#ff2a2a';
    ctx.beginPath();
    ctx.arc(40, 37, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('REC', 59, 38);

    // 4K 60 + battery icon
    ctx.fillStyle = '#ffe7a6';
    ctx.font = 'bold 17px monospace';
    ctx.textAlign = 'right';
    ctx.fillText('4K·60', w - 18, 30);
    ctx.fillStyle = '#7eff9f';
    ctx.fillRect(w - 48, 42, 26, 12);
    ctx.fillRect(w - 20, 45, 3, 6);

    // Viewfinder corner brackets
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 4;
    const bx0 = 26;
    const by0 = 104;
    const bx1 = w - 26;
    const by1 = h - 122;
    const bl = 26;
    ctx.beginPath();
    ctx.moveTo(bx0, by0 + bl); ctx.lineTo(bx0, by0); ctx.lineTo(bx0 + bl, by0);
    ctx.moveTo(bx1 - bl, by0); ctx.lineTo(bx1, by0); ctx.lineTo(bx1, by0 + bl);
    ctx.moveTo(bx0, by1 - bl); ctx.lineTo(bx0, by1); ctx.lineTo(bx0 + bl, by1);
    ctx.moveTo(bx1 - bl, by1); ctx.lineTo(bx1, by1); ctx.lineTo(bx1, by1 - bl);
    ctx.stroke();

    // Subtle yellow focus reticle in center
    ctx.strokeStyle = 'rgba(255, 212, 74, 0.78)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(w / 2 - 34, h / 2 - 44, 68, 68);

    // Rule-of-thirds hairlines
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 3, by0); ctx.lineTo(w / 3, by1);
    ctx.moveTo((w * 2) / 3, by0); ctx.lineTo((w * 2) / 3, by1);
    ctx.moveTo(bx0, by0 + (by1 - by0) / 3); ctx.lineTo(bx1, by0 + (by1 - by0) / 3);
    ctx.moveTo(bx0, by0 + ((by1 - by0) * 2) / 3); ctx.lineTo(bx1, by0 + ((by1 - by0) * 2) / 3);
    ctx.stroke();

    // Bottom shutter dock
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(0, h - 104, w, 104);

    ctx.fillStyle = '#ff3b3b';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LIVE • 00:14', w / 2, h - 82);

    // Shutter ring + red recording square
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(w / 2, h - 40, 25, 0, Math.PI * 2);
    ctx.stroke();
    roundedRectPath(ctx, w / 2 - 11, h - 51, 22, 22, 5);
    ctx.fillStyle = '#ff2a2a';
    ctx.fill();
  }, { fallbackHex: '#331d14' }));
}

// -------------------- Prop Builders --------------------

function createBeerBottleProp(res) {
  const group = new THREE.Group();
  group.name = 'NpcProp_BeerBottle';

  // Classic craft bottle LatheGeometry silhouette (0.245m tall, base centered at y=-0.105 so grip sits on belly)
  const yOff = -0.105;
  const pts = [
    new THREE.Vector2(0.0, yOff),
    new THREE.Vector2(0.028, yOff),
    new THREE.Vector2(0.033, yOff + 0.008),
    new THREE.Vector2(0.0335, yOff + 0.118),
    new THREE.Vector2(0.031, yOff + 0.136),
    new THREE.Vector2(0.021, yOff + 0.168),
    new THREE.Vector2(0.0145, yOff + 0.194),
    new THREE.Vector2(0.0138, yOff + 0.228),
    new THREE.Vector2(0.0168, yOff + 0.236),
    new THREE.Vector2(0.0162, yOff + 0.242),
    new THREE.Vector2(0.0, yOff + 0.242),
  ];
  const bottleGeo = res.geo(new THREE.LatheGeometry(pts, 20));
  const bottleMat = res.mat(new THREE.MeshPhysicalMaterial({
    color: '#1f4f2b',
    emissive: '#1e1002',
    emissiveIntensity: 0.28,
    roughness: 0.12,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.91,
  }));
  const bottle = new THREE.Mesh(bottleGeo, bottleMat);
  bottle.castShadow = true;
  group.add(bottle);

  // Subtle warm amber beer core inside so bottle glows like dark amber/emerald glass
  const liquidGeo = res.geo(new THREE.CylinderGeometry(0.0285, 0.0295, 0.13, 14));
  const liquidMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#a85a12',
    emissive: '#4d2204',
    emissiveIntensity: 0.35,
    roughness: 0.2,
  }));
  const liquid = new THREE.Mesh(liquidGeo, liquidMat);
  liquid.position.y = yOff + 0.072;
  group.add(liquid);

  // Glossy vertical highlight strip hint (fake specular kicker for dim pub light)
  const glintGeo = res.geo(new THREE.PlaneGeometry(0.006, 0.105));
  const glintMat = res.mat(new THREE.MeshBasicMaterial({
    color: '#fff2cc',
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  }));
  const glint = new THREE.Mesh(glintGeo, glintMat);
  glint.position.set(0.021, yOff + 0.074, 0.027);
  glint.rotation.y = 0.65;
  group.add(glint);

  // Gold crown cap + crimped flange
  const capMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#d9ab4c',
    metalness: 0.88,
    roughness: 0.24,
  }));
  const cap = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.0155, 0.0172, 0.012, 14)), capMat);
  cap.position.y = yOff + 0.246;
  group.add(cap);

  // Crisp CanvasTexture body label facing +Z (left-to-right unmirrored!)
  const labelTex = makeBeerLabelTexture(res);
  const labelLen = Math.PI * 1.48;
  const labelGeo = res.geo(new THREE.CylinderGeometry(0.0343, 0.0343, 0.068, 20, 1, true, -labelLen * 0.5, labelLen));
  const labelMat = res.mat(new THREE.MeshStandardMaterial({
    map: labelTex,
    roughness: 0.58,
    metalness: 0.04,
  }));
  const label = new THREE.Mesh(labelGeo, labelMat);
  label.position.y = yOff + 0.066;
  group.add(label);

  // Gold neck band foil
  const neckGeo = res.geo(new THREE.CylinderGeometry(0.0152, 0.0174, 0.024, 16, 1, true));
  const neckBand = new THREE.Mesh(neckGeo, capMat);
  neckBand.position.y = yOff + 0.205;
  group.add(neckBand);

  group.userData.glintMat = glintMat;
  group.userData.liquidMat = liquidMat;
  return group;
}

function createKhachapuriProp(res) {
  const group = new THREE.Group();
  group.name = 'NpcProp_Khachapuri';

  // Small pale-wood mini-board (0.29m x 0.17m x 0.013m) with compact stub handle
  const boardShape = new THREE.Shape();
  const bw = 0.14;
  const bh = 0.082;
  boardShape.moveTo(-bw + 0.025, -bh);
  boardShape.lineTo(bw - 0.025, -bh);
  boardShape.quadraticCurveTo(bw, -bh, bw, -bh + 0.025);
  boardShape.lineTo(bw, bh - 0.025);
  boardShape.quadraticCurveTo(bw, bh, bw - 0.025, bh);
  boardShape.lineTo(-bw + 0.025, bh);
  boardShape.quadraticCurveTo(-bw, bh, -bw, bh - 0.025);
  boardShape.lineTo(-bw, -bh + 0.025);
  boardShape.quadraticCurveTo(-bw, -bh, -bw + 0.025, -bh);

  const boardGeo = res.geo(new THREE.ExtrudeGeometry(boardShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
  }));
  boardGeo.rotateX(-Math.PI / 2);

  const boardTex = makePineBoardTexture(res);
  const boardMat = res.mat(new THREE.MeshStandardMaterial({
    map: boardTex,
    roughness: 0.72,
    metalness: 0.02,
  }));
  const board = new THREE.Mesh(boardGeo, boardMat);
  board.castShadow = true;
  group.add(board);

  // Small side handle sticking toward -X (outward)
  const handle = new THREE.Mesh(res.geo(new THREE.BoxGeometry(0.052, 0.012, 0.044)), boardMat);
  handle.position.set(-bw - 0.022, 0.006, 0.0);
  group.add(handle);

  // Boat-shaped Adjarian Khachapuri nestled slightly toward +X/-Z on board
  const boatGroup = new THREE.Group();
  boatGroup.position.set(-0.018, 0.014, 0.002);
  boatGroup.rotation.y = 0.14;
  group.add(boatGroup);

  const doughTex = makeDoughCrustTexture(res);
  const doughMat = res.mat(new THREE.MeshStandardMaterial({
    map: doughTex,
    roughness: 0.78,
    metalness: 0.02,
  }));

  // Outer boat ring with pinched pointed dough ends along X axis
  const outerBoat = new THREE.Shape();
  outerBoat.moveTo(-0.106, 0);
  outerBoat.quadraticCurveTo(-0.055, 0.056, 0, 0.058);
  outerBoat.quadraticCurveTo(0.055, 0.056, 0.106, 0);
  outerBoat.quadraticCurveTo(0.055, -0.056, 0, -0.058);
  outerBoat.quadraticCurveTo(-0.055, -0.056, -0.106, 0);

  const hole = new THREE.Path();
  hole.moveTo(-0.072, 0);
  hole.quadraticCurveTo(-0.036, 0.034, 0, 0.035);
  hole.quadraticCurveTo(0.036, 0.034, 0.072, 0);
  hole.quadraticCurveTo(0.036, -0.034, 0, -0.035);
  hole.quadraticCurveTo(-0.036, -0.034, -0.072, 0);
  outerBoat.holes.push(hole);

  const crustGeo = res.geo(new THREE.ExtrudeGeometry(outerBoat, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.009,
    bevelSegments: 3,
    curveSegments: 16,
  }));
  crustGeo.rotateX(-Math.PI / 2);
  const crust = new THREE.Mesh(crustGeo, doughMat);
  crust.position.y = 0.010;
  crust.castShadow = true;
  boatGroup.add(crust);

  // Pinched golden dough tips at both ends
  const tipGeo = res.geo(new THREE.ConeGeometry(0.018, 0.044, 10));
  tipGeo.scale(1.0, 1.0, 0.72);
  for (const sx of [-1, 1]) {
    const tip = new THREE.Mesh(tipGeo, doughMat);
    tip.position.set(sx * 0.105, 0.025, 0);
    tip.rotation.z = sx * -Math.PI * 0.44;
    boatGroup.add(tip);
  }

  // Melted sulguni cheese lake inside boat
  const cheeseShape = new THREE.Shape();
  cheeseShape.moveTo(-0.076, 0);
  cheeseShape.quadraticCurveTo(-0.038, 0.036, 0, 0.037);
  cheeseShape.quadraticCurveTo(0.038, 0.036, 0.076, 0);
  cheeseShape.quadraticCurveTo(0.038, -0.036, 0, -0.037);
  cheeseShape.quadraticCurveTo(-0.038, -0.036, -0.076, 0);
  const cheeseGeo = res.geo(new THREE.ExtrudeGeometry(cheeseShape, {
    depth: 0.019,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 14,
  }));
  cheeseGeo.rotateX(-Math.PI / 2);
  const cheeseMat = res.mat(new THREE.MeshStandardMaterial({
    map: makeCheeseTexture(res),
    roughness: 0.3,
    metalness: 0.02,
    emissive: '#382405',
    emissiveIntensity: 0.14,
  }));
  const cheese = new THREE.Mesh(cheeseGeo, cheeseMat);
  cheese.position.y = 0.006;
  boatGroup.add(cheese);

  // Glossy orange egg yolk nestled in the center
  const yolkMat = res.mat(new THREE.MeshPhysicalMaterial({
    color: '#ff8214',
    emissive: '#6e2800',
    emissiveIntensity: 0.22,
    roughness: 0.08,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  }));
  const yolk = new THREE.Mesh(res.geo(new THREE.SphereGeometry(0.019, 14, 10)), yolkMat);
  yolk.scale.set(1.06, 0.56, 1.02);
  yolk.position.set(-0.004, 0.031, 0.001);
  boatGroup.add(yolk);

  // Melting butter cube + glossy butter pool beside yolk
  const butterMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#ffe373',
    emissive: '#4c3804',
    emissiveIntensity: 0.18,
    roughness: 0.22,
  }));
  const pool = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.016, 0.018, 0.002, 12)), butterMat);
  pool.position.set(0.029, 0.0295, -0.006);
  boatGroup.add(pool);

  const butter = new THREE.Mesh(res.geo(new THREE.BoxGeometry(0.019, 0.013, 0.017)), butterMat);
  butter.position.set(0.029, 0.036, -0.006);
  butter.rotation.set(0.08, 0.42, -0.06);
  boatGroup.add(butter);

  // Tiny amber tasting shot glass perched cleanly beside the boat on the mini-board
  const shotGroup = new THREE.Group();
  shotGroup.position.set(0.104, 0.014, 0.044);
  group.add(shotGroup);

  const shotPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.016, 0),
    new THREE.Vector2(0.022, 0.056),
    new THREE.Vector2(0.0195, 0.056),
    new THREE.Vector2(0.0145, 0.011),
    new THREE.Vector2(0, 0.011),
  ];
  const shotGlassMat = res.mat(new THREE.MeshPhysicalMaterial({
    color: '#eef6ff',
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.42,
  }));
  shotGroup.add(new THREE.Mesh(res.geo(new THREE.LatheGeometry(shotPts, 14)), shotGlassMat));

  const shotLiquidMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#cb6810',
    emissive: '#6e2e04',
    emissiveIntensity: 0.35,
    roughness: 0.14,
  }));
  const shotLiquid = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.0185, 0.0145, 0.034, 12)), shotLiquidMat);
  shotLiquid.position.y = 0.029;
  shotGroup.add(shotLiquid);

  group.userData.yolkMat = yolkMat;
  group.userData.shotLiquidMat = shotLiquidMat;
  return group;
}

function createShakerProp(res) {
  const group = new THREE.Group();
  group.name = 'NpcProp_CocktailShaker';

  // Classic 3-piece cobbler shaker LatheGeometry (0.225m tall, centered around grip)
  const yOff = -0.095;
  const pts = [
    new THREE.Vector2(0, yOff),
    new THREE.Vector2(0.029, yOff),
    new THREE.Vector2(0.032, yOff + 0.006),
    new THREE.Vector2(0.043, yOff + 0.128),
    new THREE.Vector2(0.044, yOff + 0.140),
    new THREE.Vector2(0.041, yOff + 0.156),
    new THREE.Vector2(0.031, yOff + 0.184),
    new THREE.Vector2(0.022, yOff + 0.194),
    new THREE.Vector2(0.022, yOff + 0.218),
    new THREE.Vector2(0.020, yOff + 0.224),
    new THREE.Vector2(0, yOff + 0.224),
  ];
  const steelMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#e5ebf2',
    metalness: 0.94,
    roughness: 0.16,
    emissive: '#1e242c',
    emissiveIntensity: 0.12,
  }));
  const shaker = new THREE.Mesh(res.geo(new THREE.LatheGeometry(pts, 22)), steelMat);
  shaker.castShadow = true;
  group.add(shaker);

  // Brushed brass/gold collar bands so shaker reads vividly under warm pub lighting
  const brassMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#d9ac50',
    metalness: 0.9,
    roughness: 0.24,
  }));
  const midBand = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.0448, 0.0445, 0.011, 22, 1, true)), brassMat);
  midBand.position.y = yOff + 0.136;
  group.add(midBand);

  const capBand = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.0228, 0.0228, 0.008, 18, 1, true)), brassMat);
  capBand.position.y = yOff + 0.198;
  group.add(capBand);

  // Subtle satin center grip ring
  const gripMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#b8c3ce',
    metalness: 0.85,
    roughness: 0.36,
  }));
  const grip = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.0412, 0.0378, 0.042, 20, 1, true)), gripMat);
  grip.position.y = yOff + 0.088;
  group.add(grip);

  group.userData.steelMat = steelMat;
  return group;
}

function createBarTowelProp(res) {
  const group = new THREE.Group();
  group.name = 'NpcProp_BarTowel';

  // Draped folded bartender towel profile (inverted U saddle hanging straight down from forearm)
  const towelTex = makeBarTowelTexture(res);
  const towelMat = res.mat(new THREE.MeshStandardMaterial({
    map: towelTex,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  }));

  const archShape = new THREE.Shape();
  // Cross section viewed along X (forearm axis): hangs down both sides (+Z/-Z) over arm radius ~0.046m
  const thick = 0.011;
  const r = 0.046;
  const frontLen = 0.21;
  const backLen = 0.175;

  archShape.moveTo(-r - thick, -backLen);
  archShape.lineTo(-r - thick, 0);
  archShape.absarc(0, 0, r + thick, Math.PI, 0, true);
  archShape.lineTo(r + thick, -frontLen);
  archShape.lineTo(r, -frontLen);
  archShape.lineTo(r, 0);
  archShape.absarc(0, 0, r, 0, Math.PI, false);
  archShape.lineTo(-r, -backLen);
  archShape.closePath();

  const width = 0.095;
  const towelGeo = res.geo(new THREE.ExtrudeGeometry(archShape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 14,
  }));
  // Center extrusion width around x=0 and orient curve spanning across Z with opening along X
  towelGeo.translate(0, 0, -width * 0.5);
  towelGeo.rotateY(Math.PI * 0.5);

  const towel = new THREE.Mesh(towelGeo, towelMat);
  towel.castShadow = true;
  towel.position.y = 0.022;
  group.add(towel);

  // Clean flat burgundy stripe band wraps on the hanging tails (rotateY(+PI/2) puts frontLen flap at -Z, backLen at +Z)
  const stripeMat = res.mat(new THREE.MeshStandardMaterial({ color: '#6f1726', roughness: 0.88 }));
  const stripeGeo = res.geo(new THREE.BoxGeometry(width + 0.004, 0.016, thick + 0.003));
  for (const [zPos, yPos] of [[-r - thick * 0.5, -frontLen + 0.048], [r + thick * 0.5, -backLen + 0.044]]) {
    const s1 = new THREE.Mesh(stripeGeo, stripeMat);
    s1.position.set(0, 0.022 + yPos, zPos);
    group.add(s1);
    const s2 = new THREE.Mesh(stripeGeo, stripeMat);
    s2.position.set(0, 0.022 + yPos - 0.022, zPos);
    s2.scale.y = 0.5;
    group.add(s2);
  }

  return group;
}

function createChachaTrayProp(res) {
  const group = new THREE.Group();
  group.name = 'NpcProp_ChachaTray';

  // Round dark-walnut serving tray (outer brass rim r=0.140m, flat deck top at y=0.012m)
  const deckGeo = res.geo(new THREE.CylinderGeometry(0.130, 0.124, 0.012, 28));
  const deckMat = res.mat(new THREE.MeshStandardMaterial({
    map: makeDarkWalnutTexture(res),
    roughness: 0.34,
    metalness: 0.08,
  }));
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.y = 0.006;
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // Subtle recessed underside foot ring for crisp silhouette from low angles
  const footRing = new THREE.Mesh(
    res.geo(new THREE.CylinderGeometry(0.102, 0.098, 0.004, 24)),
    res.mat(new THREE.MeshStandardMaterial({ color: '#241209', roughness: 0.6 }))
  );
  footRing.position.y = -0.002;
  group.add(footRing);

  // Brushed-brass raised rim via LatheGeometry (wraps deck cleanly with rolled top lip)
  const rimPts = [
    new THREE.Vector2(0.124, 0.0),
    new THREE.Vector2(0.134, 0.002),
    new THREE.Vector2(0.140, 0.019),
    new THREE.Vector2(0.139, 0.029),
    new THREE.Vector2(0.134, 0.031),
    new THREE.Vector2(0.129, 0.028),
    new THREE.Vector2(0.126, 0.012),
    new THREE.Vector2(0.124, 0.012),
  ];
  const brassMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#d9ac50',
    metalness: 0.88,
    roughness: 0.25,
    emissive: '#3a2505',
    emissiveIntensity: 0.14,
  }));
  const rim = new THREE.Mesh(res.geo(new THREE.LatheGeometry(rimPts, 32)), brassMat);
  rim.castShadow = true;
  group.add(rim);

  // Miniature clear-glass Chacha carafe/bottle seated at back-left of tray (y=0.012m)
  const carafeGroup = new THREE.Group();
  carafeGroup.name = 'ChachaCarafe';
  carafeGroup.position.set(-0.022, 0.012, -0.026);
  group.add(carafeGroup);

  const carafePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.024, 0.0),
    new THREE.Vector2(0.030, 0.010),
    new THREE.Vector2(0.034, 0.038),
    new THREE.Vector2(0.032, 0.068),
    new THREE.Vector2(0.021, 0.092),
    new THREE.Vector2(0.0115, 0.114),
    new THREE.Vector2(0.011, 0.142),
    new THREE.Vector2(0.0145, 0.149),
    new THREE.Vector2(0.0138, 0.153),
    new THREE.Vector2(0.0, 0.153),
  ];
  const crystalMat = res.mat(new THREE.MeshPhysicalMaterial({
    color: '#f2f9ff',
    roughness: 0.06,
    metalness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.42,
  }));
  const carafeGlass = new THREE.Mesh(res.geo(new THREE.LatheGeometry(carafePts, 22)), crystalMat);
  carafeGlass.castShadow = true;
  carafeGroup.add(carafeGlass);

  // Pale-gold grape spirit inside carafe
  const spiritPts = [
    new THREE.Vector2(0.0, 0.008),
    new THREE.Vector2(0.022, 0.008),
    new THREE.Vector2(0.029, 0.036),
    new THREE.Vector2(0.027, 0.065),
    new THREE.Vector2(0.022, 0.072),
    new THREE.Vector2(0.0, 0.072),
  ];
  const spiritMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#f2da92',
    emissive: '#593e08',
    emissiveIntensity: 0.24,
    roughness: 0.14,
    metalness: 0.04,
    transparent: true,
    opacity: 0.72,
  }));
  carafeGroup.add(new THREE.Mesh(res.geo(new THREE.LatheGeometry(spiritPts, 18)), spiritMat));

  // Unmirrored "ჭაჭა • CHACHA" CanvasTexture label wrapped around carafe belly facing +Z
  const labelTex = makeChachaLabelTexture(res);
  const labelLen = Math.PI * 1.18;
  const labelGeo = res.geo(new THREE.CylinderGeometry(0.0344, 0.0344, 0.032, 20, 1, true, -labelLen * 0.5, labelLen));
  const labelMat = res.mat(new THREE.MeshStandardMaterial({
    map: labelTex,
    roughness: 0.56,
    metalness: 0.04,
  }));
  const label = new THREE.Mesh(labelGeo, labelMat);
  label.position.y = 0.049;
  carafeGroup.add(label);

  // Cork stopper + subtle brass collar band
  const neckRing = new THREE.Mesh(res.geo(new THREE.TorusGeometry(0.0124, 0.0022, 8, 16)), brassMat);
  neckRing.rotation.x = Math.PI * 0.5;
  neckRing.position.y = 0.136;
  carafeGroup.add(neckRing);

  const corkMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#b8824f',
    roughness: 0.88,
    metalness: 0.0,
  }));
  const cork = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.0108, 0.0092, 0.018, 12)), corkMat);
  cork.position.y = 0.157;
  carafeGroup.add(cork);
  const corkCap = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.0135, 0.0125, 0.008, 12)), corkMat);
  corkCap.position.y = 0.168;
  carafeGroup.add(corkCap);

  // Carafe vertical specular glint kicker
  const glintMat = res.mat(new THREE.MeshBasicMaterial({
    color: '#fff8de',
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  }));
  const carafeGlint = new THREE.Mesh(res.geo(new THREE.PlaneGeometry(0.0045, 0.056)), glintMat);
  carafeGlint.position.set(0.022, 0.052, 0.027);
  carafeGlint.rotation.y = 0.68;
  carafeGroup.add(carafeGlint);

  // 4 gleaming crystal shot glasses arranged in a semicircle around front/right of carafe
  const shotGlassPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.0135, 0.0),
    new THREE.Vector2(0.0185, 0.048),
    new THREE.Vector2(0.0165, 0.048),
    new THREE.Vector2(0.012, 0.011),
    new THREE.Vector2(0.0, 0.011),
  ];
  const shotGlassGeo = res.geo(new THREE.LatheGeometry(shotGlassPts, 14));
  const shotLiquidGeo = res.geo(new THREE.CylinderGeometry(0.0156, 0.0124, 0.029, 12));
  const shotGlintGeo = res.geo(new THREE.PlaneGeometry(0.003, 0.028));

  // Half-disc lemon wedge garnish geometries (bright yellow rind + pale citrus flesh)
  const rindShape = new THREE.Shape();
  rindShape.absarc(0, 0, 0.011, 0, Math.PI, false);
  rindShape.closePath();
  const wedgeGeo = res.geo(new THREE.ExtrudeGeometry(rindShape, {
    depth: 0.0036,
    bevelEnabled: false,
    curveSegments: 10,
  }));
  wedgeGeo.translate(0, 0, -0.0018);

  const rindMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#f7d222',
    emissive: '#4d3a04',
    emissiveIntensity: 0.16,
    roughness: 0.36,
  }));
  const pulpMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#fff4a3',
    roughness: 0.25,
  }));

  const shotPlacements = [
    [0.056, -0.044, -0.35],
    [0.074, 0.016, 0.25],
    [0.034, 0.066, 1.05],
    [-0.030, 0.072, 1.85],
  ];

  for (let i = 0; i < shotPlacements.length; i++) {
    const [sx, sz, lemonYaw] = shotPlacements[i];
    const shot = new THREE.Group();
    shot.name = `ChachaShot_${i}`;
    shot.position.set(sx, 0.012, sz);

    const glass = new THREE.Mesh(shotGlassGeo, crystalMat);
    glass.castShadow = true;
    shot.add(glass);

    const liq = new THREE.Mesh(shotLiquidGeo, spiritMat);
    liq.position.y = 0.026;
    shot.add(liq);

    // Specular glint on front curve
    const glint = new THREE.Mesh(shotGlintGeo, glintMat);
    glint.position.set(0.011, 0.029, 0.013);
    glint.rotation.y = 0.65;
    shot.add(glint);

    // Tiny bright-yellow lemon wedge notched on the glass rim
    const wedgeGroup = new THREE.Group();
    wedgeGroup.position.set(Math.cos(lemonYaw) * 0.0168, 0.0465, Math.sin(lemonYaw) * 0.0168);
    wedgeGroup.rotation.set(0.18, -lemonYaw + Math.PI * 0.5, 0.15);
    const rind = new THREE.Mesh(wedgeGeo, rindMat);
    const pulp = new THREE.Mesh(wedgeGeo, pulpMat);
    pulp.scale.set(0.76, 0.76, 1.08);
    wedgeGroup.add(rind, pulp);
    shot.add(wedgeGroup);

    group.add(shot);
  }

  group.userData.glintMat = glintMat;
  group.userData.spiritMat = spiritMat;
  group.userData.brassMat = brassMat;
  return group;
}

function createFlashlightProp(res) {
  const group = new THREE.Group();
  group.name = 'NpcProp_Flashlight';

  // Build pointing along +Z (grip centered near z=0)
  const bodyMat = res.mat(new THREE.MeshStandardMaterial({
    map: makeKnurlTexture(res),
    color: '#20232a',
    metalness: 0.52,
    roughness: 0.54,
  }));
  const barrel = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.019, 0.019, 0.22, 16)), bodyMat);
  barrel.rotation.x = Math.PI * 0.5;
  barrel.position.z = -0.005;
  barrel.castShadow = true;
  group.add(barrel);

  // Flared matte-black tactical head bezel
  const headMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#17191f',
    metalness: 0.65,
    roughness: 0.42,
  }));
  const head = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.032, 0.021, 0.068, 18)), headMat);
  head.rotation.x = Math.PI * 0.5;
  head.position.z = 0.132;
  head.castShadow = true;
  group.add(head);

  // Signature subtle amber bezel ring
  const amberRingMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#f2a830',
    emissive: '#d98416',
    emissiveIntensity: 0.72,
    metalness: 0.55,
    roughness: 0.28,
  }));
  const amberRing = new THREE.Mesh(res.geo(new THREE.TorusGeometry(0.031, 0.0038, 8, 22)), amberRingMat);
  amberRing.position.z = 0.156;
  group.add(amberRing);

  // Glowing lens disc inside bezel
  const lensMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#fff4d4',
    emissive: '#ffdf9a',
    emissiveIntensity: 0.9,
    roughness: 0.12,
  }));
  const lens = new THREE.Mesh(res.geo(new THREE.CircleGeometry(0.026, 16)), lensMat);
  lens.position.z = 0.167;
  group.add(lens);

  // Subtle translucent light cone hint (zero extra PointLight cost!)
  const coneGeo = res.geo(new THREE.ConeGeometry(0.11, 0.34, 16, 1, true));
  coneGeo.translate(0, -0.17, 0);
  coneGeo.rotateX(-Math.PI * 0.5);
  const coneMat = res.mat(new THREE.MeshBasicMaterial({
    color: '#ffe5ad',
    transparent: true,
    opacity: 0.065,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  }));
  const beam = new THREE.Mesh(coneGeo, coneMat);
  beam.position.z = 0.168;
  group.add(beam);

  // Tail cap & rubber power button
  const tail = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.021, 0.018, 0.024, 14)), headMat);
  tail.rotation.x = Math.PI * 0.5;
  tail.position.z = -0.12;
  group.add(tail);

  const btn = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.008, 10)), amberRingMat);
  btn.position.set(0, 0.021, 0.065);
  group.add(btn);

  group.userData.amberRingMat = amberRingMat;
  group.userData.lensMat = lensMat;
  group.userData.beamMat = coneMat;
  return group;
}

function buildPhonePropInternal(res, ownResources) {
  const group = new THREE.Group();
  group.name = 'NpcProp_RecPhone';

  const pw = 0.086;
  const ph = 0.172;
  const pd = 0.012;

  const bodyMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#191b22',
    metalness: 0.72,
    roughness: 0.28,
  }));
  const body = new THREE.Mesh(res.geo(new THREE.BoxGeometry(pw, ph, pd)), bodyMat);
  body.castShadow = true;
  group.add(body);

  // Rear triple camera island + pulsing tally LED (visible from the front of the bystander!)
  const camIslandMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#0e1014',
    metalness: 0.55,
    roughness: 0.3,
  }));
  const island = new THREE.Mesh(res.geo(new THREE.BoxGeometry(0.036, 0.044, 0.005)), camIslandMat);
  island.position.set(-0.019, 0.056, -pd * 0.5 - 0.002);
  group.add(island);

  const camLensMat = res.mat(new THREE.MeshStandardMaterial({
    color: '#20324a',
    metalness: 0.9,
    roughness: 0.08,
  }));
  const lensGeo = res.geo(new THREE.CylinderGeometry(0.0072, 0.0072, 0.004, 12));
  lensGeo.rotateX(Math.PI * 0.5);
  for (const [lx, ly] of [[-0.026, 0.066], [-0.026, 0.046], [-0.011, 0.056]]) {
    const l = new THREE.Mesh(lensGeo, camLensMat);
    l.position.set(lx, ly, -pd * 0.5 - 0.004);
    group.add(l);
  }

  // Rear red tally dot so bystanders clearly read as recording even from behind the camera
  const tallyMat = res.mat(new THREE.MeshBasicMaterial({ color: '#ff2b2b' }));
  const tally = new THREE.Mesh(res.geo(new THREE.SphereGeometry(0.0045, 8, 8)), tallyMat);
  tally.position.set(-0.011, 0.071, -pd * 0.5 - 0.004);
  group.add(tally);

  // Glowing REC viewfinder screen (each phone has its own screenMat per contract!)
  const screenTex = makePhoneRecTexture(ownResources);
  const screenMat = ownResources.mat(new THREE.MeshStandardMaterial({
    map: screenTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: screenTex,
    emissiveIntensity: 1.05,
    roughness: 0.14,
    metalness: 0.05,
  }));
  const screenW = pw - 0.008;
  const screenH = ph - 0.012;
  const screen = new THREE.Mesh(res.geo(new THREE.PlaneGeometry(screenW, screenH)), screenMat);
  screen.position.z = pd * 0.5 + 0.0008;
  group.add(screen);

  // Overlaid glowing red REC ● dot right over canvas dot (zero canvas re-uploads per frame!)
  const dotMat = ownResources.mat(new THREE.MeshBasicMaterial({
    color: '#ff2424',
    transparent: true,
    opacity: 1.0,
  }));
  // Map canvas (40, 37) on 256x512 to plane local coordinates
  const dotX = (40 / 256 - 0.5) * screenW;
  const dotY = (0.5 - 37 / 512) * screenH;
  const recDot = new THREE.Mesh(res.geo(new THREE.CircleGeometry(0.0042, 12)), dotMat);
  recDot.position.set(dotX, dotY, pd * 0.5 + 0.0018);
  group.add(recDot);

  const setRecordingBlink = (t) => {
    const safeT = Number.isFinite(t) ? t : 0;
    const pulse = 0.5 + 0.5 * Math.sin(safeT * Math.PI * 3.2);
    const on = pulse > 0.35;
    dotMat.opacity = on ? 1.0 : 0.12;
    recDot.visible = on;
    tallyMat.color.setHex(on ? 0xff2828 : 0x450d0d);
    screenMat.emissiveIntensity = 0.92 + pulse * 0.28;
  };

  group.userData.screenMat = screenMat;
  group.userData.recDotMesh = recDot;
  group.userData.tallyMat = tallyMat;
  group.userData.setRecordingBlink = setRecordingBlink;
  group.userData.dispose = () => ownResources.dispose();
  return group;
}

export function makePhoneProp() {
  const res = createResourceTracker();
  return buildPhonePropInternal(res, res);
}

// -------------------- Rig Bone & Socket Lookup --------------------

function buildNodeMap(root) {
  const map = new Map();
  const list = [];
  if (!root || typeof root.traverse !== 'function') return { map, list };
  root.traverse((obj) => {
    if (!obj.name) return;
    list.push(obj);
    const key = obj.name.toLowerCase();
    if (!map.has(key)) map.set(key, obj);
  });
  return { map, list };
}

function findNode(nodeIndex, candidates, fuzzyFn) {
  const { map, list } = nodeIndex;
  for (const name of candidates) {
    const hit = map.get(name.toLowerCase());
    if (hit) return hit;
  }
  if (fuzzyFn) {
    for (const obj of list) {
      if (fuzzyFn((obj.name || '').toLowerCase(), obj)) return obj;
    }
  }
  return null;
}

function isLeftName(n) {
  return n.endsWith('.l') || n.endsWith('_l') || n.endsWith('.l.001') || n.includes('left');
}

function isRightName(n) {
  return n.endsWith('.r') || n.endsWith('_r') || n.endsWith('.r.001') || n.includes('right');
}

export function resolveAttachmentSlot(actor, slot) {
  const root = actor?.root;
  if (!root) return null;

  const nodeIndex = buildNodeMap(root);
  const modelOffset = Number.isFinite(actor.modelOffset)
    ? actor.modelOffset
    : (actor.isFallback ? 0 : Math.PI);
  const frontSign = Math.cos(modelOffset) < 0 ? 1 : -1;

  if (slot === 'leftHand') {
    const bone = findNode(
      nodeIndex,
      ['Hand.L', 'DEF-hand.L', 'hand_l', 'LeftHand', 'HandL'],
      (n) => n.includes('hand') && isLeftName(n) && !n.includes('arm')
    );
    if (bone) {
      const isDef = bone.name.toLowerCase().startsWith('def-');
      return { parent: bone, localPos: isDef ? [0, 0.062, 0] : [0, 0.071, -0.022], isFallbackPart: false };
    }
    if (actor.parts?.leftArm) {
      return { parent: actor.parts.leftArm, localPos: [0, -0.46, -0.055], isFallbackPart: true };
    }
    return {
      parent: root,
      localPos: [frontSign > 0 ? 0.28 : -0.28, 0.92, frontSign * 0.12],
      isFallbackPart: true,
    };
  }

  if (slot === 'rightHand') {
    const bone = findNode(
      nodeIndex,
      ['Hand.R', 'DEF-hand.R', 'hand_r', 'RightHand', 'HandR', 'DrinkSocket', 'drink_socket'],
      (n) => n.includes('hand') && isRightName(n) && !n.includes('arm')
    );
    if (bone) {
      const lower = bone.name.toLowerCase();
      const isSocket = lower === 'drinksocket' || lower === 'drink_socket';
      const isDef = lower.startsWith('def-');
      return {
        parent: bone,
        localPos: isSocket ? [0, 0, 0] : (isDef ? [0, 0.062, 0] : [0, 0.071, -0.022]),
        isFallbackPart: false,
      };
    }
    if (actor.handSocket) {
      return { parent: actor.handSocket, localPos: [0, 0, 0], isFallbackPart: true };
    }
    if (actor.parts?.rightArm) {
      return { parent: actor.parts.rightArm, localPos: [0, -0.46, -0.06], isFallbackPart: true };
    }
    return {
      parent: root,
      localPos: [frontSign > 0 ? -0.28 : 0.28, 0.92, frontSign * 0.12],
      isFallbackPart: true,
    };
  }

  if (slot === 'leftForearm') {
    const bone = findNode(
      nodeIndex,
      ['DEF-forearm.L.001', 'DEF-forearm.L', 'LowerArm.L', 'forearm.L', 'Forearm.L', 'DEF-upper_arm.L', 'UpperArm.L', 'Hand.L', 'DEF-hand.L'],
      (n) => (n.includes('forearm') || n.includes('lowerarm') || n.includes('upper_arm') || n.includes('upperarm')) && isLeftName(n)
    );
    if (bone) {
      const lower = bone.name.toLowerCase();
      const offsetY = lower.endsWith('.001') ? 0.0 : (lower.includes('forearm') || lower.includes('lowerarm') ? 0.105 : 0.05);
      return { parent: bone, localPos: [0, offsetY, 0], isFallbackPart: false };
    }
    if (actor.parts?.leftArm) {
      return { parent: actor.parts.leftArm, localPos: [0, -0.25, 0], isFallbackPart: true };
    }
    return {
      parent: root,
      localPos: [frontSign > 0 ? 0.29 : -0.29, 1.08, frontSign * 0.04],
      isFallbackPart: true,
    };
  }

  return null;
}

// -------------------- Orientation Helpers --------------------

const _qParent = new THREE.Quaternion();
const _qActor = new THREE.Quaternion();
const _qWorldTarget = new THREE.Quaternion();
const _qTilt = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _tiltEuler = new THREE.Euler(0, 0, 0, 'YXZ');

function orientUprightToActor(anchor, actor, { yawOffset = 0, tiltX = 0, tiltY = 0, tiltZ = 0 } = {}) {
  const parent = anchor.parent;
  if (!parent || !actor?.root) return;

  parent.updateWorldMatrix?.(true, false);
  actor.root.updateWorldMatrix?.(true, false);

  parent.getWorldQuaternion(_qParent);
  actor.root.getWorldQuaternion(_qActor);

  const modelOffset = Number.isFinite(actor.modelOffset)
    ? actor.modelOffset
    : (actor.isFallback ? 0 : Math.PI);
  const frontSign = Math.cos(modelOffset) < 0 ? 1 : -1;

  _fwd.set(0, 0, frontSign).applyQuaternion(_qActor);
  _fwd.y = 0;
  if (_fwd.lengthSq() < 1e-6) {
    _fwd.set(0, 0, 1);
  } else {
    _fwd.normalize();
  }

  const actorYaw = Math.atan2(_fwd.x, _fwd.z);
  _euler.set(0, actorYaw + yawOffset, 0, 'YXZ');
  _qWorldTarget.setFromEuler(_euler);

  if (tiltX !== 0 || tiltY !== 0 || tiltZ !== 0) {
    _tiltEuler.set(tiltX, tiltY, tiltZ, 'YXZ');
    _qTilt.setFromEuler(_tiltEuler);
    _qWorldTarget.multiply(_qTilt);
  }

  _qLocal.copy(_qParent).invert().multiply(_qWorldTarget);
  anchor.quaternion.copy(_qLocal);
}

// -------------------- Public NPC Props Controller --------------------

export function attachNpcProps(npcs) {
  const sharedRes = createResourceTracker();
  const entries = new Map();
  const ownedAnchors = [];
  const phoneProps = [];
  let disposed = false;

  const list = Array.isArray(npcs) ? npcs : [];

  function mountProp(actor, slot, mesh, opts = {}) {
    const target = resolveAttachmentSlot(actor, slot);
    if (!target) return null;
    const anchor = new THREE.Group();
    anchor.name = `${mesh.name || 'NpcProp'}_Anchor`;
    anchor.position.set(target.localPos[0], target.localPos[1], target.localPos[2]);
    if (opts.pivotOffset) {
      mesh.position.set(opts.pivotOffset[0], opts.pivotOffset[1], opts.pivotOffset[2]);
    }
    anchor.add(mesh);
    target.parent.add(anchor);
    ownedAnchors.push(anchor);
    return { anchor, mesh, opts };
  }

  for (const npc of list) {
    if (!npc || !npc.id || !npc.actor || !npc.actor.root) continue;
    const { id, actor } = npc;
    const entry = {
      id,
      actor,
      mode: 'normal',
      partyDrink: false,
      normalProps: [],
      secondaryProps: [], // stays visible during 'record' (e.g. Mikhail's draped bar towel)
      recordProp: null,
      phaseOffset: (entries.size + 1) * 1.37,
    };

    if (id === 'npc_regular') {
      // Igor: dark amber/emerald PILSNER • ბათუმი beer bottle in LEFT hand
      const bottle = createBeerBottleProp(sharedRes);
      const mounted = mountProp(actor, 'leftHand', bottle, {
        kind: 'bottle',
        pivotOffset: [0.024, 0.015, 0.036],
      });
      if (mounted) entry.normalProps.push(mounted);
    } else if (id === 'npc_buddy') {
      // Alexey: boat-shaped Adjarian khachapuri + tiny amber tasting shot glass on mini-board in RIGHT hand
      const khachapuri = createKhachapuriProp(sharedRes);
      const mounted = mountProp(actor, 'rightHand', khachapuri, {
        kind: 'khachapuri',
        pivotOffset: [-0.048, 0.028, 0.088],
      });
      if (mounted) entry.normalProps.push(mounted);
    } else if (id === 'npc_bartender') {
      // Mikhail 'grold': stainless cocktail shaker in RIGHT hand + folded bar towel on LEFT forearm
      const shaker = createShakerProp(sharedRes);
      const shakerMount = mountProp(actor, 'rightHand', shaker, {
        kind: 'shaker',
        pivotOffset: [-0.012, 0.018, 0.042],
      });
      if (shakerMount) entry.normalProps.push(shakerMount);

      const towel = createBarTowelProp(sharedRes);
      const towelMount = mountProp(actor, 'leftForearm', towel, {
        kind: 'towel',
        pivotOffset: [0, 0, 0],
      });
      if (towelMount) entry.secondaryProps.push(towelMount);
    } else if (id === 'npc_jukebox') {
      // Lena: round dark-walnut Georgian Chacha serving tray with brass rim, carafe, & 4 crystal shots in RIGHT hand
      const tray = createChachaTrayProp(sharedRes);
      const trayMount = mountProp(actor, 'rightHand', tray, {
        kind: 'chacha_tray',
        pivotOffset: [0.02, 0.035, 0.168],
      });
      if (trayMount) entry.normalProps.push(trayMount);
    } else if (id === 'npc_bouncer') {
      // Boris: chunky matte-black security flashlight with amber bezel ring in RIGHT hand
      const flashlight = createFlashlightProp(sharedRes);
      const flashMount = mountProp(actor, 'rightHand', flashlight, {
        kind: 'flashlight',
        pivotOffset: [-0.015, -0.006, 0.042],
      });
      if (flashMount) entry.normalProps.push(flashMount);
    }

    // Bystander REC ● smartphone hidden by default (mounted in RIGHT hand on every NPC so any bystander can record!)
    const ownPhoneRes = createResourceTracker();
    const phone = buildPhonePropInternal(sharedRes, ownPhoneRes);
    const phoneMount = mountProp(actor, 'rightHand', phone, {
      kind: 'phone',
      pivotOffset: [-0.025, 0.14, 0.19],
    });
    if (phoneMount) {
      phoneMount.anchor.visible = false;
      entry.recordProp = phoneMount;
      phoneProps.push(phone);
    } else {
      ownPhoneRes.dispose();
    }

    entries.set(id, entry);
  }

  function applyVisibility(entry) {
    const isRecord = entry.mode === 'record';
    const isPartyDrink = !isRecord && Boolean(entry.partyDrink);
    for (const np of entry.normalProps) {
      np.anchor.visible = !isRecord && !isPartyDrink;
    }
    if (entry.recordProp) {
      entry.recordProp.anchor.visible = isRecord;
    }
  }

  function setPartyDrink(npcId, active) {
    if (disposed || !npcId) return;
    const entry = entries.get(npcId);
    if (!entry) return;
    const next = Boolean(active);
    if (Boolean(entry.partyDrink) === next) return;
    entry.partyDrink = next;
    applyVisibility(entry);
  }

  function setBystanderMode(npcId, mode) {
    if (disposed || !npcId) return;
    const entry = entries.get(npcId);
    if (!entry) return;
    const next = mode === 'record' ? 'record' : 'normal';
    if (entry.mode === next) return;
    entry.mode = next;
    applyVisibility(entry);
  }

  function update(t = 0, npcsArg = null) {
    if (disposed) return;
    const time = Number.isFinite(t) ? t : 0;

    if (Array.isArray(npcsArg)) {
      for (const n of npcsArg) {
        if (!n || !n.id) continue;
        const entry = entries.get(n.id);
        if (entry && n.actor?.root) entry.actor = n.actor;
      }
    }

    for (const entry of entries.values()) {
      const { actor, phaseOffset } = entry;
      if (!actor?.root) continue;

      if (entry.mode === 'record' && entry.recordProp) {
        const phone = entry.recordProp.mesh;
        // Held up slightly angled toward NPC's face while rear camera aims toward the brawl
        orientUprightToActor(entry.recordProp.anchor, actor, {
          yawOffset: Math.PI + Math.sin(time * 2.1 + phaseOffset) * 0.08,
          tiltX: 0.24 + Math.sin(time * 3.4 + phaseOffset) * 0.04,
          tiltZ: Math.sin(time * 1.7 + phaseOffset) * 0.03,
        });
        phone.userData.setRecordingBlink?.(time + phaseOffset * 0.25);
      }

      for (const item of entry.normalProps) {
        if (!item.anchor.visible) continue;
        const kind = item.opts.kind;
        const m = item.mesh;

        if (kind === 'bottle') {
          orientUprightToActor(item.anchor, actor, {
            yawOffset: 0.35 + Math.sin(time * 1.2 + phaseOffset) * 0.05,
            tiltX: -0.06 + Math.sin(time * 1.8 + phaseOffset) * 0.03,
            tiltZ: 0.08 + Math.cos(time * 1.4 + phaseOffset) * 0.025,
          });
          if (m.userData.glintMat) {
            m.userData.glintMat.opacity = 0.22 + 0.1 * Math.sin(time * 2.8 + phaseOffset);
          }
          if (m.userData.liquidMat) {
            m.userData.liquidMat.emissiveIntensity = 0.3 + 0.08 * Math.sin(time * 1.9 + phaseOffset);
          }
        } else if (kind === 'khachapuri') {
          // Keep board flat horizontal so cheese, egg yolk, butter, and shot glass stay level!
          orientUprightToActor(item.anchor, actor, {
            yawOffset: -0.18 + Math.sin(time * 0.9 + phaseOffset) * 0.03,
            tiltX: Math.sin(time * 1.5 + phaseOffset) * 0.025,
            tiltZ: Math.cos(time * 1.3 + phaseOffset) * 0.025,
          });
          if (m.userData.yolkMat) {
            m.userData.yolkMat.emissiveIntensity = 0.2 + 0.07 * Math.sin(time * 2.2 + phaseOffset);
          }
          if (m.userData.shotLiquidMat) {
            m.userData.shotLiquidMat.emissiveIntensity = 0.32 + 0.08 * Math.sin(time * 2.6 + phaseOffset);
          }
        } else if (kind === 'shaker') {
          // Periodic playful bartender shake bursts while staying upright!
          const cycle = (time * 0.45 + phaseOffset * 0.1) % 1.0;
          const shakeBurst = cycle > 0.72 ? Math.sin((cycle - 0.72) * Math.PI * 22) * 0.16 : 0;
          orientUprightToActor(item.anchor, actor, {
            yawOffset: Math.sin(time * 1.1 + phaseOffset) * 0.08,
            tiltX: 0.08 + shakeBurst,
            tiltZ: -0.05 + shakeBurst * 0.45,
          });
          if (m.userData.steelMat) {
            m.userData.steelMat.emissiveIntensity = 0.1 + 0.07 * Math.sin(time * 3.1 + phaseOffset);
          }
        } else if (kind === 'chacha_tray') {
          // Keep serving tray flat & world-upright (gentle waitress poise, never spills!)
          orientUprightToActor(item.anchor, actor, {
            yawOffset: -0.14 + Math.sin(time * 0.9 + phaseOffset) * 0.03,
            tiltX: Math.sin(time * 1.4 + phaseOffset) * 0.02,
            tiltZ: Math.cos(time * 1.2 + phaseOffset) * 0.02,
          });
          if (m.userData.glintMat) {
            m.userData.glintMat.opacity = 0.24 + 0.14 * (0.5 + 0.5 * Math.sin(time * 2.8 + phaseOffset));
          }
          if (m.userData.spiritMat) {
            m.userData.spiritMat.emissiveIntensity = 0.2 + 0.08 * Math.sin(time * 2.1 + phaseOffset);
          }
          if (m.userData.brassMat) {
            m.userData.brassMat.emissiveIntensity = 0.12 + 0.05 * Math.sin(time * 1.8 + phaseOffset);
          }
        } else if (kind === 'flashlight') {
          orientUprightToActor(item.anchor, actor, {
            yawOffset: 0.12 + Math.sin(time * 0.85 + phaseOffset) * 0.14,
            tiltX: 0.34 + Math.sin(time * 1.4 + phaseOffset) * 0.05,
            tiltZ: 0,
          });
          if (m.userData.amberRingMat) {
            m.userData.amberRingMat.emissiveIntensity = 0.62 + 0.18 * Math.sin(time * 2.5 + phaseOffset);
          }
          if (m.userData.beamMat) {
            m.userData.beamMat.opacity = 0.055 + 0.02 * Math.sin(time * 2.5 + phaseOffset);
          }
        }
      }

      for (const sec of entry.secondaryProps) {
        if (sec.opts.kind === 'towel') {
          // Hang towel straight downward under gravity with front burgundy stripes facing outward across the bar
          orientUprightToActor(sec.anchor, actor, {
            yawOffset: 0,
            tiltX: Math.sin(time * 1.9 + phaseOffset) * 0.06,
            tiltZ: Math.cos(time * 1.4 + phaseOffset) * 0.05,
          });
        }
      }
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const anchor of ownedAnchors) {
      if (anchor.parent) anchor.parent.remove(anchor);
    }
    ownedAnchors.length = 0;
    for (const phone of phoneProps) {
      phone.userData.dispose?.();
    }
    phoneProps.length = 0;
    entries.clear();
    sharedRes.dispose();
  }

  // Run one initial orientation pass so props are upright on frame 0
  update(0, list);

  return {
    setBystanderMode,
    setPartyDrink,
    update,
    dispose,
  };
}
