import * as THREE from 'three';

// West wall, north of Booth #1 and south of the TBC ATM.
export const WASHROOM_WORLD = {
  x: -6.86,
  z: -3.2,
  yaw: Math.PI / 2, // faces +X into the room
};

export const WASHROOM_COLLIDER = {
  id: 'bar_wc',
  type: 'box',
  minX: -6.99,
  maxX: -6.72,
  minZ: -3.56,
  maxZ: -2.84,
};

export const WASHROOM_INTERACTABLE = {
  id: 'bar_wc',
  type: 'washroom',
  label: 'Use WC • ტუალეტი',
  pos: [-6.42, 1.18, -3.2],
  radius: 1.7,
};

export const SPLASH_COOLDOWN_SEC = 32;
export const SPLASH_BUZZ_DELTA = -18;
export const SPLASH_HANGOVER_DELTA = -18;
export const SPLASH_HP = 10;
export const BORJOMI_HANGOVER_DELTA = -65;
export const BORJOMI_HP = 35;
export const GRAFFITI_FIRST_READ_RESPECT = 8;
export const BREATH_BUZZ_DELTA = -8;
export const BREATH_COOLDOWN_SEC = 20;
export const BORIS_KNOCK_HEAT = 2;
export const BORIS_KNOCK_HEAT_DELTA = 0.28;
export const MIRROR_DURATION_SEC = 4.6;
export const MIRROR_FACE_YAW = -Math.PI / 2; // Valeko faces +X, into the room

export const GRAFFITI_LINES = [
  { lang: 'ka', text: 'ბათუმი არ იძინებს — პინტა კი ცივდება.' },
  { lang: 'ru', text: 'Борис всё видит. Даже из туалета.' },
  { lang: 'en', text: 'Splash water. Pretend it was the rain.' },
  { lang: 'mix', text: 'WC • ტუალეტი • ТУАЛЕТ — очередь как на канатку.' },
  { lang: 'en', text: 'If you can read this, buy Igor a pint.' },
  { lang: 'ka', text: 'ზღვა ახლოსაა, თავი შორსაა.' },
  { lang: 'ru', text: 'Не верь зеркалу после третьей чачи.' },
  { lang: 'en', text: 'Valeko was here. Boris underlined it.' },
];

export function createWashroomState() {
  return {
    lastSplashAt: -Infinity,
    lastBreathAt: -Infinity,
    graffitiIndex: 0,
    graffitiReads: 0,
    firstReadRewarded: false,
    mirrorTimer: 0,
    lastGraffiti: null,
    lastBreath: null,
  };
}

export function splashCooldownRemaining(lastSplashAt, now, cooldown = SPLASH_COOLDOWN_SEC) {
  if (!Number.isFinite(now)) return cooldown;
  if (!Number.isFinite(lastSplashAt) || lastSplashAt === -Infinity) return 0;
  return Math.max(0, cooldown - (now - lastSplashAt));
}

export function applyColdSplash({
  buzz = 0,
  hangover = 0,
  hp = 100,
  maxHp = 100,
  lastSplashAt = -Infinity,
  now = 0,
} = {}) {
  const remaining = splashCooldownRemaining(lastSplashAt, now);
  if (remaining > 0) {
    return {
      ok: false,
      reason: 'cooldown',
      remaining,
      buzz,
      hangover,
      hp,
      lastSplashAt,
    };
  }
  return {
    ok: true,
    reason: null,
    remaining: SPLASH_COOLDOWN_SEC,
    buzz: Math.max(0, Number(buzz) + SPLASH_BUZZ_DELTA),
    hangover: Math.max(0, Number(hangover) + SPLASH_HANGOVER_DELTA),
    hp: Math.min(maxHp, Number(hp) + SPLASH_HP),
    lastSplashAt: now,
    buzzDelta: SPLASH_BUZZ_DELTA,
    hangoverDelta: SPLASH_HANGOVER_DELTA,
    hpDelta: SPLASH_HP,
  };
}

export function splashIsWeakerThanBorjomi() {
  return Math.abs(SPLASH_HANGOVER_DELTA) < Math.abs(BORJOMI_HANGOVER_DELTA) && SPLASH_HP < BORJOMI_HP;
}

export function pickGraffitiLine(index = 0) {
  const len = GRAFFITI_LINES.length;
  const i = ((Number(index) % len) + len) % len;
  return { index: i, ...GRAFFITI_LINES[i] };
}

export function applyGraffitiRead({ graffitiIndex = 0, firstReadRewarded = false, graffitiReads = 0 } = {}) {
  const line = pickGraffitiLine(graffitiIndex);
  const respectDelta = firstReadRewarded ? 0 : GRAFFITI_FIRST_READ_RESPECT;
  return {
    line,
    respectDelta,
    graffitiIndex: (line.index + 1) % GRAFFITI_LINES.length,
    graffitiReads: graffitiReads + 1,
    firstReadRewarded: true,
  };
}

export function evaluateBreath({ heat = 0, lastBreathAt = -Infinity, now = 0 } = {}) {
  const wanted = Number(heat) || 0;
  if (wanted >= BORIS_KNOCK_HEAT) {
    return {
      kind: 'boris_knock',
      heatDelta: BORIS_KNOCK_HEAT_DELTA,
      buzzDelta: 0,
      forceExit: true,
      cooldown: 0,
      lastBreathAt,
      borisLine: 'Valeko! Come out. I can hear you hiding in the WC.',
    };
  }
  const remaining = splashCooldownRemaining(lastBreathAt, now, BREATH_COOLDOWN_SEC);
  if (remaining > 0) {
    return {
      kind: 'cooldown',
      heatDelta: 0,
      buzzDelta: 0,
      forceExit: false,
      cooldown: remaining,
      lastBreathAt,
      borisLine: null,
    };
  }
  return {
    kind: 'calm',
    heatDelta: 0,
    buzzDelta: BREATH_BUZZ_DELTA,
    forceExit: false,
    cooldown: 0,
    lastBreathAt: Number.isFinite(now) ? now : 0,
    borisLine: null,
  };
}

export function resetWashroomState(state, { keepFirstRead = false } = {}) {
  const next = createWashroomState();
  if (keepFirstRead && state) {
    next.firstReadRewarded = Boolean(state.firstReadRewarded);
    next.graffitiIndex = state.graffitiIndex || 0;
    next.graffitiReads = state.graffitiReads || 0;
  }
  return next;
}

export function tickWashroomMirror(timer, dt) {
  return Math.max(0, (Number(timer) || 0) - Math.max(0, Number(dt) || 0));
}

export function rememberWashroomCamera(prevCam, cameraYaw, cameraPitch, mirrorActive) {
  if (mirrorActive && prevCam && Number.isFinite(prevCam.yaw) && Number.isFinite(prevCam.pitch)) {
    return prevCam;
  }
  return { yaw: Number(cameraYaw) || 0, pitch: Number(cameraPitch) || 0 };
}

export function washroomMirrorHeadY({ height = 1.72, isCrawling = false, crawlPoseBlend = 0 } = {}) {
  const standHead = (Number(height) || 1.72) * 0.9;
  const crawlHead = 0.52;
  const rawBlend = Number(crawlPoseBlend);
  const blend = Math.max(0, Math.min(1, Number.isFinite(rawBlend) && rawBlend > 0 ? rawBlend : isCrawling ? 1 : 0));
  return standHead + (crawlHead - standHead) * blend;
}

export function washroomSnapshot(state, now = 0) {
  const src = state || createWashroomState();
  return {
    splashCooldown: Number(splashCooldownRemaining(src.lastSplashAt, now).toFixed(2)),
    breathCooldown: Number(splashCooldownRemaining(src.lastBreathAt, now, BREATH_COOLDOWN_SEC).toFixed(2)),
    graffitiReads: src.graffitiReads || 0,
    firstReadRewarded: Boolean(src.firstReadRewarded),
    lastGraffiti: src.lastGraffiti || null,
    mirrorActive: (src.mirrorTimer || 0) > 0,
    lastBreath: src.lastBreath || null,
    door: { x: WASHROOM_WORLD.x, z: WASHROOM_WORLD.z },
  };
}

function createWashroomSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1b2a24';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#d7c08a';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = '#f4efe4';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WC', 128, 48);
  ctx.fillStyle = '#9ee0c8';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('ტუალეტი', 128, 90);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildWashroom(scene) {
  const group = new THREE.Group();
  group.name = 'BarWashroomDoor';
  group.position.set(WASHROOM_WORLD.x, 0, WASHROOM_WORLD.z);
  group.rotation.y = WASHROOM_WORLD.yaw;

  const woodMat = new THREE.MeshStandardMaterial({
    color: '#4a2f22',
    roughness: 0.62,
    metalness: 0.08,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#2a1c16',
    roughness: 0.55,
    metalness: 0.12,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#c9a45a',
    roughness: 0.32,
    metalness: 0.72,
  });
  const tileMat = new THREE.MeshStandardMaterial({
    color: '#d9e4df',
    roughness: 0.38,
    metalness: 0.04,
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: createWashroomSignTexture(),
    emissive: '#3d8f72',
    emissiveIntensity: 0.28,
    roughness: 0.4,
  });

  const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.18, 0.10), frameMat);
  jambL.position.set(-0.42, 1.09, 0.02);
  jambL.castShadow = true;
  group.add(jambL);
  const jambR = jambL.clone();
  jambR.position.x = 0.42;
  group.add(jambR);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.10, 0.12), frameMat);
  lintel.position.set(0, 2.16, 0.02);
  group.add(lintel);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.78, 2.04, 0.06), woodMat);
  door.position.set(0, 1.04, 0.05);
  door.castShadow = true;
  door.receiveShadow = true;
  group.add(door);

  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.72, 0.02), frameMat);
  panel.position.set(0, 1.28, 0.09);
  group.add(panel);

  const handle = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), brassMat);
  handle.position.set(0.28, 1.02, 0.12);
  group.add(handle);

  const kick = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.16, 0.02), brassMat);
  kick.position.set(0, 0.12, 0.09);
  group.add(kick);

  const tile = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 0.42), tileMat);
  tile.position.set(0, 0.04, 0.22);
  tile.receiveShadow = true;
  group.add(tile);

  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.03), signMat);
  sign.position.set(0, 2.38, 0.08);
  group.add(sign);

  const glow = new THREE.PointLight('#9ee0c8', 0.85, 2.8, 2);
  glow.position.set(0, 2.15, 0.42);
  group.add(glow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x9ee0c8,
    transparent: true,
    opacity: 0.10,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.46, 36), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.014, 0.48);
  group.add(ring);

  if (scene) scene.add(group);

  function update(t = 0, playerPos = null) {
    const time = Number.isFinite(t) ? t : 0;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.6);
    signMat.emissiveIntensity = 0.22 + pulse * 0.18;
    glow.intensity = 0.7 + pulse * 0.28;

    let near = 0;
    if (playerPos) {
      const d = Math.hypot(playerPos.x - WASHROOM_INTERACTABLE.pos[0], playerPos.z - WASHROOM_INTERACTABLE.pos[2]);
      if (d < WASHROOM_INTERACTABLE.radius + 0.8) {
        near = Math.max(0, Math.min(1, (WASHROOM_INTERACTABLE.radius + 0.8 - d) / 1.4));
      }
    }
    ringMat.opacity = 0.08 + 0.04 * pulse + near * (0.26 + 0.16 * pulse);
  }

  return {
    group,
    colliders: [WASHROOM_COLLIDER],
    interactables: [WASHROOM_INTERACTABLE],
    update,
  };
}
