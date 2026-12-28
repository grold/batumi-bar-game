import * as THREE from 'three';

export const SUPRA_COST = 45;
export const SUPRA_TABLE_Y = 0.76;
export const SUPRA_SWEET_MIN = 0.38;
export const SUPRA_SWEET_MAX = 0.62;
export const SUPRA_BUZZ_PER_TOAST = 4;

// Per-booth tabletop placements (clear of Booth #1 nardi/tent, Booth #2 flight/stout,
// and Booth #3 leftover/parked pint) plus standing NPC gather slots clear of all colliders
// (booth colliders end at x = -5.07, NPC radius = 0.38 -> keep slots at x >= -4.42).
export const SUPRA_TABLES = {
  booth_0: {
    label: 'Booth #1',
    center: { x: -5.65, y: SUPRA_TABLE_Y, z: -0.5 },
    props: {
      khinkali: { x: -5.36, z: -0.20, rotY: 0.2 },
      khachapuri: { x: -5.96, z: -0.78, rotY: 0.08 },
      wineJug: { x: -5.26, z: -0.76, rotY: 0.5 },
      chachaShots: { x: -5.60, z: -0.22, rotY: 0.35 },
    },
    gatherSlots: [
      { x: -4.42, z: -0.95 },
      { x: -4.22, z: -0.15 },
      { x: -3.72, z: -0.62 },
      { x: -3.92, z: 0.35 },
    ],
  },
  booth_1: {
    label: 'Hero Booth #2',
    center: { x: -5.65, y: SUPRA_TABLE_Y, z: 1.8 },
    props: {
      khinkali: { x: -5.90, z: 1.62, rotY: 0.4 },
      khachapuri: { x: -5.90, z: 2.00, rotY: -0.12 },
      wineJug: { x: -5.70, z: 1.82, rotY: 0.8 },
      chachaShots: { x: -5.68, z: 2.08, rotY: 0.15 },
    },
    gatherSlots: [
      { x: -4.42, z: 1.25 },
      { x: -4.35, z: 2.30 },
      { x: -3.72, z: 1.78 },
      { x: -3.86, z: 0.90 },
    ],
  },
  booth_2: {
    label: 'Booth #3',
    center: { x: -5.65, y: SUPRA_TABLE_Y, z: 4.0 },
    props: {
      khinkali: { x: -5.94, z: 4.22, rotY: -0.3 },
      khachapuri: { x: -5.40, z: 3.78, rotY: 0.14 },
      wineJug: { x: -5.70, z: 4.04, rotY: -0.6 },
      chachaShots: { x: -5.96, z: 3.68, rotY: 0.5 },
    },
    gatherSlots: [
      { x: -4.42, z: 3.45 },
      { x: -4.28, z: 4.48 },
      { x: -3.72, z: 3.92 },
      { x: -3.88, z: 4.78 },
    ],
  },
};

export const SUPRA_TOASTS = [
  {
    id: 'peace',
    stepTitle: 'I. Mshvidoba',
    georgian: 'მშვიდობას',
    english: 'For Peace',
    cue: 'The table quiets. Raise your glass to peace under Batumi’s sky.',
    choices: [
      { id: 'good', text: 'To peace in every home, from the Caucasus to the sea.', quality: 'good' },
      { id: 'perfect', text: 'Mshvidoba! May peace guard our table and every door on this street.', quality: 'perfect' },
      { id: 'weak', text: 'Uh... cheers to not spilling my stout, I guess.', quality: 'weak' },
    ],
    cheers: {
      perfect: 'Mshvidoba! Now THAT is how you open a supra!',
      good: 'Mshvidoba, Valeko! Well said.',
      weak: 'Haha, raise it a little higher next toast!',
    },
  },
  {
    id: 'family',
    stepTitle: 'II. Parents & Friends',
    georgian: 'მშობლებსა და მეგობრებს',
    english: 'Roots & Brotherhood',
    cue: 'Amber wine refills every glass. Honor the ones who shaped us.',
    choices: [
      { id: 'weak', text: 'To whoever picked up the last bar tab!', quality: 'weak' },
      { id: 'good', text: 'To old friends who still answer the phone at midnight.', quality: 'good' },
      { id: 'perfect', text: 'To our parents and loyal friends — the roots that hold us tall.', quality: 'perfect' },
    ],
    cheers: {
      perfect: 'To our parents and friends! Drink deep!',
      good: 'Gaumarjos to real friends!',
      weak: 'Heh, still waiting for your tab though, Valeko!',
    },
  },
  {
    id: 'batumi',
    stepTitle: 'III. Batumi & the Black Sea',
    georgian: 'ბათუმს და შავ ზღვას',
    english: 'The Coast & the Breeze',
    cue: 'The jukebox hums warmer. Salute the harbor, boulevard, and neon sky.',
    choices: [
      { id: 'perfect', text: 'To Batumi, the Black Sea breeze, and lights dancing over the harbor!', quality: 'perfect' },
      { id: 'weak', text: 'At least it stopped raining for twenty minutes.', quality: 'weak' },
      { id: 'good', text: 'To warm khachapuri and salt air down on the boulevard.', quality: 'good' },
    ],
    cheers: {
      perfect: 'BATUMI!! The whole booth roared!',
      good: 'Warm khachapuri and salt air — amen!',
      weak: 'Hey, Batumi rain has character!',
    },
  },
  {
    id: 'gaumarjos',
    stepTitle: 'IV. Gaumarjos!',
    georgian: 'გაუმარჯოს!',
    english: 'Grand Finale',
    cue: 'Final toast! Clear Kakheti chacha gleams — finish strong, Tamada!',
    choices: [
      { id: 'good', text: 'Gaumarjos to this booth and one more round at Pinta!', quality: 'good' },
      { id: 'perfect', text: 'Gaumarjos! May our table stay full, loud, and golden forever!', quality: 'perfect' },
      { id: 'weak', text: 'Okay everybody, drink fast before Boris looks.', quality: 'weak' },
    ],
    cheers: {
      perfect: 'GAUMARJOS!! LEGENDARY TAMADA!!',
      good: 'Gaumarjos, brother! One more round!',
      weak: 'Boris is literally smiling right now!',
    },
  },
];

export const SUPRA_GATHER_LINES = {
  npc_regular: 'A supra?! Khinkali — save me a spot!',
  npc_buddy: 'Finally! Pull up the Adjarian khachapuri!',
  npc_jukebox: 'Bringing the chacha energy! Gaumarjos!',
  npc_bouncer: 'Heh... one toast for peace. I am in.',
  npc_bartender: 'Sending hot khinkali and Saperavi to the booth!',
};

const QUALITY_BASE_POINTS = {
  perfect: 30,
  good: 18,
  weak: 6,
};

export function isSupraBooth(boothId) {
  return Boolean(boothId && Object.prototype.hasOwnProperty.call(SUPRA_TABLES, boothId));
}

export function getSupraGatherSlots(boothId) {
  const cfg = SUPRA_TABLES[boothId];
  return cfg ? cfg.gatherSlots.map((s) => ({ x: s.x, z: s.z })) : [];
}

export function getSupraTableCenter(boothId) {
  const cfg = SUPRA_TABLES[boothId];
  return cfg ? { ...cfg.center } : null;
}

export function canStartSupra(cash, cost = SUPRA_COST) {
  const bal = Number(cash);
  const price = Number(cost);
  if (!Number.isFinite(price) || price < 0) return { ok: false, reason: 'invalid_cost' };
  if (!Number.isFinite(bal) || bal < price) return { ok: false, reason: 'insufficient_funds' };
  return { ok: true, reason: null };
}

export function createInactiveSupraState(cancelledReason = null) {
  return {
    active: false,
    boothId: null,
    cost: 0,
    toastIndex: 0,
    totalToasts: SUPRA_TOASTS.length,
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfectCount: 0,
    timedHits: 0,
    complete: false,
    cancelledReason,
    rewards: null,
  };
}

export function startSupra({ boothId, cash, cost = SUPRA_COST } = {}) {
  if (!isSupraBooth(boothId)) {
    return { ok: false, cash, state: null, reason: 'invalid_booth' };
  }
  const check = canStartSupra(cash, cost);
  if (!check.ok) {
    return { ok: false, cash, state: null, reason: check.reason };
  }
  const price = Math.round(Number(cost));
  return {
    ok: true,
    cash: Number(cash) - price,
    reason: null,
    state: {
      active: true,
      boothId,
      cost: price,
      toastIndex: 0,
      totalToasts: SUPRA_TOASTS.length,
      score: 0,
      combo: 0,
      maxCombo: 0,
      perfectCount: 0,
      timedHits: 0,
      complete: false,
      cancelledReason: null,
      rewards: null,
    },
  };
}

export function isRhythmSweetSpot(marker) {
  const m = Number(marker);
  return Number.isFinite(m) && m >= SUPRA_SWEET_MIN && m <= SUPRA_SWEET_MAX;
}

export function comboMultiplier(combo) {
  const streak = Math.max(0, Number(combo) || 0);
  if (streak <= 1) return 1.0;
  return 1 + Math.min(3, streak - 1) * 0.25;
}

export function computeSupraRewards(state) {
  const score = Math.max(0, Math.round(Number(state?.score) || 0));
  const maxCombo = Math.max(0, Math.round(Number(state?.maxCombo) || 0));
  const perfectCount = Math.max(0, Math.round(Number(state?.perfectCount) || 0));

  if (score >= 170 || perfectCount >= SUPRA_TOASTS.length) {
    return { tier: 'Grand Tamada', respect: 70, tip: 65, heatDelta: -1.5, score, maxCombo, perfectCount };
  }
  if (score >= 115) {
    return { tier: 'Beloved Tamada', respect: 48, tip: 40, heatDelta: -1.0, score, maxCombo, perfectCount };
  }
  if (score >= 65) {
    return { tier: 'Table Host', respect: 28, tip: 20, heatDelta: -0.5, score, maxCombo, perfectCount };
  }
  return { tier: 'Quiet Toast', respect: 14, tip: 8, heatDelta: -0.2, score, maxCombo, perfectCount };
}

export function advanceSupraToast(state, choiceIndex, { marker = 0.5 } = {}) {
  if (!state || !state.active || state.complete) {
    return { state, result: null };
  }
  const toast = SUPRA_TOASTS[state.toastIndex];
  if (!toast) {
    return { state, result: null };
  }
  const idx = Math.max(0, Math.min(toast.choices.length - 1, Math.floor(Number(choiceIndex) || 0)));
  const choice = toast.choices[idx];
  const quality = choice.quality;
  const timedHit = isRhythmSweetSpot(marker);

  let combo = state.combo;
  if (quality === 'perfect') combo += 1;
  else if (quality === 'good' && timedHit) combo += 1;
  else if (quality === 'weak') combo = 0;

  const multiplier = comboMultiplier(combo);
  const basePts = QUALITY_BASE_POINTS[quality] ?? 6;
  const timingBonus = timedHit ? 10 : 0;
  const pointsEarned = Math.round((basePts + timingBonus) * multiplier);

  const nextIndex = state.toastIndex + 1;
  const complete = nextIndex >= SUPRA_TOASTS.length;
  const nextState = {
    ...state,
    toastIndex: nextIndex,
    score: state.score + pointsEarned,
    combo,
    maxCombo: Math.max(state.maxCombo, combo),
    perfectCount: state.perfectCount + (quality === 'perfect' ? 1 : 0),
    timedHits: state.timedHits + (timedHit ? 1 : 0),
    complete,
    active: !complete,
  };
  const rewards = complete ? computeSupraRewards(nextState) : null;
  if (rewards) nextState.rewards = rewards;

  return {
    state: nextState,
    result: {
      toastId: toast.id,
      stepTitle: toast.stepTitle,
      choiceId: choice.id,
      quality,
      timedHit,
      pointsEarned,
      combo,
      multiplier,
      buzzDelta: SUPRA_BUZZ_PER_TOAST,
      cheerLine: toast.cheers[quality] || 'Gaumarjos!',
      complete,
      rewards,
    },
  };
}

export function cancelSupraState(_state, reason = 'cancelled') {
  return createInactiveSupraState(reason);
}

// =============================================================================
// Procedural Three.js Georgian Feast Props (zero extra GLB bytes)
// =============================================================================
function makeKhinkaliPlate(mats, disposables) {
  const plateGroup = new THREE.Group();
  plateGroup.name = 'SupraKhinkaliPlate';

  const dishGeo = new THREE.CylinderGeometry(0.14, 0.115, 0.014, 24);
  const rimGeo = new THREE.TorusGeometry(0.132, 0.009, 8, 28);
  rimGeo.rotateX(Math.PI * 0.5);
  disposables.push(dishGeo, rimGeo);

  const dish = new THREE.Mesh(dishGeo, mats.ceramic);
  dish.position.y = 0.007;
  dish.castShadow = true;
  dish.receiveShadow = true;
  plateGroup.add(dish);

  const rim = new THREE.Mesh(rimGeo, mats.ceramicRim);
  rim.position.y = 0.015;
  plateGroup.add(rim);

  // One pleated khinkali profile (round pouch -> pinched neck -> twisted top knob)
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.028, 0.002),
    new THREE.Vector2(0.036, 0.018),
    new THREE.Vector2(0.030, 0.036),
    new THREE.Vector2(0.013, 0.050),
    new THREE.Vector2(0.010, 0.060),
    new THREE.Vector2(0.0, 0.063),
  ];
  const dumplingGeo = new THREE.LatheGeometry(pts, 12);
  const pepperGeo = new THREE.SphereGeometry(0.0025, 6, 6);
  disposables.push(dumplingGeo, pepperGeo);

  const ringPositions = [
    [0, 0],
    [0.068, 0],
    [-0.068, 0],
    [0.022, 0.064],
    [-0.022, 0.064],
    [0.022, -0.064],
    [-0.022, -0.064],
  ];
  ringPositions.forEach(([ox, oz], i) => {
    const d = new THREE.Mesh(dumplingGeo, mats.dough);
    d.position.set(ox, 0.014, oz);
    d.rotation.y = i * 0.9;
    d.scale.setScalar(i === 0 ? 1.06 : 0.96);
    d.castShadow = true;
    d.receiveShadow = true;
    plateGroup.add(d);

    const spec = new THREE.Mesh(pepperGeo, mats.pepper);
    spec.position.set(ox + 0.012, 0.048, oz - 0.008);
    plateGroup.add(spec);
  });

  return plateGroup;
}

function makeKhachapuriBoat(mats, disposables) {
  const group = new THREE.Group();
  group.name = 'SupraKhachapuriBoat';

  const boardGeo = new THREE.BoxGeometry(0.28, 0.012, 0.16);
  const crustGeo = new THREE.TorusGeometry(0.068, 0.021, 10, 22);
  crustGeo.rotateX(Math.PI * 0.5);
  crustGeo.scale(1.62, 1.0, 0.78);
  const tipGeo = new THREE.ConeGeometry(0.020, 0.044, 10);
  const cheeseGeo = new THREE.CylinderGeometry(0.088, 0.082, 0.018, 20);
  cheeseGeo.scale(1.16, 1.0, 0.54);
  const yolkGeo = new THREE.SphereGeometry(0.024, 14, 10);
  yolkGeo.scale(1.0, 0.55, 1.0);
  const butterGeo = new THREE.BoxGeometry(0.024, 0.012, 0.020);
  disposables.push(boardGeo, crustGeo, tipGeo, cheeseGeo, yolkGeo, butterGeo);

  const board = new THREE.Mesh(boardGeo, mats.woodBoard);
  board.position.y = 0.006;
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);

  const crust = new THREE.Mesh(crustGeo, mats.crust);
  crust.position.y = 0.030;
  crust.castShadow = true;
  crust.receiveShadow = true;
  group.add(crust);

  for (const dir of [-1, 1]) {
    const tip = new THREE.Mesh(tipGeo, mats.crust);
    tip.position.set(dir * 0.118, 0.030, 0);
    tip.rotation.z = -dir * Math.PI * 0.48;
    tip.castShadow = true;
    group.add(tip);
  }

  const cheese = new THREE.Mesh(cheeseGeo, mats.cheese);
  cheese.position.y = 0.026;
  cheese.receiveShadow = true;
  group.add(cheese);

  const yolk = new THREE.Mesh(yolkGeo, mats.yolk);
  yolk.position.set(-0.012, 0.039, 0);
  group.add(yolk);

  const butter = new THREE.Mesh(butterGeo, mats.butter);
  butter.position.set(0.028, 0.041, 0.008);
  butter.rotation.y = 0.42;
  group.add(butter);

  return group;
}

function makeClayWineJug(mats, disposables) {
  const group = new THREE.Group();
  group.name = 'SupraWineJug';

  // Classic Georgian doki / kvevri-inspired pitcher profile
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.068, 0.062),
    new THREE.Vector2(0.064, 0.118),
    new THREE.Vector2(0.030, 0.162),
    new THREE.Vector2(0.026, 0.198),
    new THREE.Vector2(0.038, 0.228),
    new THREE.Vector2(0.031, 0.228),
    new THREE.Vector2(0.021, 0.198),
  ];
  const jugGeo = new THREE.LatheGeometry(pts, 18);
  const handleGeo = new THREE.TorusGeometry(0.038, 0.008, 8, 16, Math.PI * 1.15);
  const wineGeo = new THREE.CylinderGeometry(0.026, 0.022, 0.006, 14);
  disposables.push(jugGeo, handleGeo, wineGeo);

  const jug = new THREE.Mesh(jugGeo, mats.terracotta);
  jug.castShadow = true;
  jug.receiveShadow = true;
  group.add(jug);

  const handle = new THREE.Mesh(handleGeo, mats.terracotta);
  handle.position.set(-0.033, 0.148, 0);
  handle.rotation.z = Math.PI * 0.44;
  handle.castShadow = true;
  group.add(handle);

  const wine = new THREE.Mesh(wineGeo, mats.wine);
  wine.position.y = 0.214;
  group.add(wine);

  return group;
}

function makeChachaShots(mats, disposables) {
  const group = new THREE.Group();
  group.name = 'SupraChachaShots';

  const trayGeo = new THREE.CylinderGeometry(0.066, 0.062, 0.008, 20);
  const glassGeo = new THREE.CylinderGeometry(0.017, 0.013, 0.056, 12);
  const liquidGeo = new THREE.CylinderGeometry(0.014, 0.011, 0.036, 12);
  disposables.push(trayGeo, glassGeo, liquidGeo);

  const tray = new THREE.Mesh(trayGeo, mats.brassTray);
  tray.position.y = 0.004;
  tray.receiveShadow = true;
  group.add(tray);

  const offsets = [
    [-0.026, -0.024],
    [0.026, -0.024],
    [-0.026, 0.024],
    [0.026, 0.024],
  ];
  offsets.forEach(([ox, oz]) => {
    const g = new THREE.Mesh(glassGeo, mats.shotGlass);
    g.position.set(ox, 0.036, oz);
    g.castShadow = true;
    group.add(g);

    const liq = new THREE.Mesh(liquidGeo, mats.chacha);
    liq.position.set(ox, 0.028, oz);
    group.add(liq);
  });

  return group;
}

export function buildSupraProps(scene) {
  const group = new THREE.Group();
  group.name = 'SupraFeastProps';
  group.visible = false;

  const disposables = [];
  const mats = {
    ceramic: new THREE.MeshStandardMaterial({ color: '#f3ede0', roughness: 0.26, metalness: 0.04 }),
    ceramicRim: new THREE.MeshStandardMaterial({ color: '#c48f47', roughness: 0.35, metalness: 0.25 }),
    dough: new THREE.MeshStandardMaterial({ color: '#ead8b8', roughness: 0.72 }),
    pepper: new THREE.MeshStandardMaterial({ color: '#2b2420', roughness: 0.9 }),
    woodBoard: new THREE.MeshStandardMaterial({ color: '#7a4b2a', roughness: 0.68 }),
    crust: new THREE.MeshStandardMaterial({ color: '#cf8c3c', roughness: 0.78 }),
    cheese: new THREE.MeshStandardMaterial({ color: '#fbf2d5', roughness: 0.42 }),
    yolk: new THREE.MeshStandardMaterial({ color: '#f2a11c', roughness: 0.16, emissive: '#542600', emissiveIntensity: 0.18 }),
    butter: new THREE.MeshStandardMaterial({ color: '#fff3a8', roughness: 0.28 }),
    terracotta: new THREE.MeshStandardMaterial({ color: '#a55233', roughness: 0.84 }),
    wine: new THREE.MeshStandardMaterial({ color: '#4c0d19', roughness: 0.15 }),
    brassTray: new THREE.MeshStandardMaterial({ color: '#c9a15a', roughness: 0.34, metalness: 0.62 }),
    shotGlass: new THREE.MeshStandardMaterial({
      color: '#eaf6ff',
      roughness: 0.08,
      metalness: 0.08,
      transparent: true,
      opacity: 0.56,
    }),
    chacha: new THREE.MeshStandardMaterial({
      color: '#f4f7dc',
      roughness: 0.08,
      transparent: true,
      opacity: 0.72,
    }),
    steam: new THREE.MeshBasicMaterial({
      color: '#fff6e6',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  };
  Object.values(mats).forEach((m) => disposables.push(m));

  const khinkali = makeKhinkaliPlate(mats, disposables);
  const khachapuri = makeKhachapuriBoat(mats, disposables);
  const wineJug = makeClayWineJug(mats, disposables);
  const chachaShots = makeChachaShots(mats, disposables);
  group.add(khinkali, khachapuri, wineJug, chachaShots);

  // Subtle rising steam puffs above hot khinkali & khachapuri
  const puffGeo = new THREE.SphereGeometry(0.028, 8, 8);
  disposables.push(puffGeo);
  const puffs = [0, 1, 2, 3].map((i) => {
    const mesh = new THREE.Mesh(puffGeo, mats.steam);
    mesh.userData = { phase: i * 1.4, target: i < 2 ? khinkali : khachapuri };
    group.add(mesh);
    return mesh;
  });

  let activeBoothId = null;

  if (scene && typeof scene.add === 'function') {
    scene.add(group);
  }

  function setActive(boothId) {
    const cfg = SUPRA_TABLES[boothId];
    if (!cfg) {
      clear();
      return false;
    }
    activeBoothId = boothId;
    const y = cfg.center.y;
    const placements = { khinkali, khachapuri, wineJug, chachaShots };
    for (const [key, mesh] of Object.entries(placements)) {
      const p = cfg.props[key];
      mesh.position.set(p.x, y, p.z);
      mesh.rotation.y = p.rotY || 0;
    }
    group.visible = true;
    return true;
  }

  function clear() {
    activeBoothId = null;
    group.visible = false;
  }

  function update(t) {
    if (!activeBoothId || !group.visible) return;
    const time = Number.isFinite(t) ? t : 0;
    for (const puff of puffs) {
      const { phase, target } = puff.userData;
      const cycle = ((time * 0.55 + phase) % 1 + 1) % 1;
      puff.position.set(
        target.position.x + Math.sin(time * 1.8 + phase) * 0.028,
        target.position.y + 0.08 + cycle * 0.22,
        target.position.z + Math.cos(time * 1.5 + phase) * 0.022
      );
      const s = 0.55 + cycle * 1.15;
      puff.scale.set(s, s * 0.85, s);
      puff.visible = cycle < 0.92;
    }
  }

  function dispose() {
    clear();
    if (group.parent) group.parent.remove(group);
    group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
    for (const d of disposables) d.dispose?.();
  }

  return {
    group,
    getActiveBoothId: () => activeBoothId,
    setActive,
    clear,
    update,
    dispose,
  };
}

// =============================================================================
// Bottom-Docked Tamada Toast Overlay (keeps the 3D feast table visible!)
// =============================================================================
function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createSupraOverlay(rootEl) {
  if (!rootEl || typeof document === 'undefined') {
    return {
      isOpen: () => false,
      open: () => {},
      setToast: () => {},
      showToastFeedback: () => {},
      showResult: () => {},
      update: () => {},
      close: () => {},
    };
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'supra-overlay hidden';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'false');
  backdrop.innerHTML = `
    <div class="supra-card">
      <div class="supra-head">
        <div class="supra-title-wrap">
          <div class="supra-kicker"></div>
          <div class="supra-title"></div>
        </div>
        <div class="supra-meta">
          <span class="supra-pill combo"></span>
          <span class="supra-pill score"></span>
          <button type="button" class="supra-close" aria-label="Cancel supra (Esc)">✕</button>
        </div>
      </div>
      <div class="supra-cue"></div>
      <div class="supra-rhythm-wrap">
        <span class="supra-rhythm-label">TIMING</span>
        <div class="supra-rhythm-track">
          <div class="supra-sweet-zone"></div>
          <div class="supra-rhythm-marker"></div>
        </div>
        <span class="supra-rhythm-hint">Sweet spot +10</span>
      </div>
      <div class="supra-choices"></div>
      <div class="supra-feedback hidden"></div>
      <div class="supra-result hidden">
        <div class="supra-result-tier"></div>
        <div class="supra-result-pills"></div>
        <button type="button" class="supra-continue-btn">Continue (Space)</button>
      </div>
      <div class="supra-foot">
        <span><kbd>1</kbd>–<kbd>3</kbd> Choose toast</span>
        <span><kbd>↑</kbd><kbd>↓</kbd> + <kbd>Space</kbd> Raise glass</span>
        <span><kbd>Esc</kbd> End supra</span>
      </div>
    </div>
  `;
  rootEl.appendChild(backdrop);

  const kickerEl = backdrop.querySelector('.supra-kicker');
  const titleEl = backdrop.querySelector('.supra-title');
  const comboEl = backdrop.querySelector('.supra-pill.combo');
  const scoreEl = backdrop.querySelector('.supra-pill.score');
  const closeBtn = backdrop.querySelector('.supra-close');
  const cueEl = backdrop.querySelector('.supra-cue');
  const rhythmWrap = backdrop.querySelector('.supra-rhythm-wrap');
  const sweetZone = backdrop.querySelector('.supra-sweet-zone');
  const markerEl = backdrop.querySelector('.supra-rhythm-marker');
  const choicesEl = backdrop.querySelector('.supra-choices');
  const feedbackEl = backdrop.querySelector('.supra-feedback');
  const resultEl = backdrop.querySelector('.supra-result');
  const resultTierEl = backdrop.querySelector('.supra-result-tier');
  const resultPillsEl = backdrop.querySelector('.supra-result-pills');
  const continueBtn = backdrop.querySelector('.supra-continue-btn');
  const footEl = backdrop.querySelector('.supra-foot');

  sweetZone.style.left = `${SUPRA_SWEET_MIN * 100}%`;
  sweetZone.style.width = `${(SUPRA_SWEET_MAX - SUPRA_SWEET_MIN) * 100}%`;

  let openFlag = false;
  let mode = 'idle'; // 'idle' | 'toast' | 'feedback' | 'result'
  let sessionToken = 0;
  let phaseTime = 0;
  let marker = 0.5;
  let focusedIdx = 0;
  let choiceButtons = [];
  let callbacks = { onChoose: null, onCancel: null, onFinish: null };
  let autoTimer = null;
  let resultShownAt = 0;

  function clearTimer() {
    if (autoTimer != null) {
      clearTimeout(autoTimer);
      autoTimer = null;
    }
  }

  function updateFocus() {
    choiceButtons.forEach((btn, i) => {
      btn.classList.toggle('focused', i === focusedIdx);
    });
  }

  function setMarkerVisual() {
    markerEl.style.left = `${(marker * 100).toFixed(2)}%`;
    markerEl.classList.toggle('sweet', isRhythmSweetSpot(marker));
  }

  function selectChoice(idx) {
    if (!openFlag || mode !== 'toast') return;
    if (idx < 0 || idx >= choiceButtons.length) return;
    focusedIdx = idx;
    updateFocus();
    callbacks.onChoose?.(idx, marker);
  }

  function onKeyDown(e) {
    if (!openFlag) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) callbacks.onCancel?.();
      return;
    }
    if (mode === 'result') {
      if ((e.code === 'Space' || e.key === 'Enter') && !e.repeat && performance.now() - resultShownAt >= 350) {
        e.preventDefault();
        e.stopPropagation();
        callbacks.onFinish?.();
      }
      return;
    }
    if (mode !== 'toast') {
      if (['Space', 'Enter', 'Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) selectChoice(Number(e.code.slice(5)) - 1);
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft' || e.code === 'KeyW') {
      e.preventDefault();
      e.stopPropagation();
      if (choiceButtons.length) {
        focusedIdx = (focusedIdx - 1 + choiceButtons.length) % choiceButtons.length;
        updateFocus();
      }
    } else if (e.code === 'ArrowDown' || e.code === 'ArrowRight' || e.code === 'KeyS') {
      e.preventDefault();
      e.stopPropagation();
      if (choiceButtons.length) {
        focusedIdx = (focusedIdx + 1) % choiceButtons.length;
        updateFocus();
      }
    } else if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) selectChoice(focusedIdx);
    }
  }

  closeBtn.addEventListener('click', () => {
    if (openFlag) callbacks.onCancel?.();
  });
  continueBtn.addEventListener('click', () => {
    if (openFlag && mode === 'result') callbacks.onFinish?.();
  });

  function setHeader(toast, index, total, combo, score, boothLabel) {
    kickerEl.textContent = `${boothLabel} • TOAST ${Math.min(index + 1, total)}/${total} • ${toast?.georgian || 'გაუმარჯოს'}`;
    titleEl.textContent = toast ? `${toast.stepTitle} — ${toast.english}` : 'Supra Complete';
    comboEl.textContent = combo > 0 ? `STREAK ×${comboMultiplier(combo).toFixed(2).replace(/\.00$/, '')}` : 'STREAK —';
    comboEl.classList.toggle('hot', combo >= 2);
    scoreEl.textContent = `${score} PTS`;
  }

  function renderToast(toast, index, total, combo, score, boothLabel) {
    mode = 'toast';
    phaseTime = 0;
    marker = 0.08;
    focusedIdx = 0;
    clearTimer();
    setHeader(toast, index, total, combo, score, boothLabel);
    cueEl.textContent = toast.cue;
    cueEl.classList.remove('hidden');
    rhythmWrap.classList.remove('hidden');
    choicesEl.classList.remove('hidden', 'locked');
    feedbackEl.classList.add('hidden');
    resultEl.classList.add('hidden');
    footEl.classList.remove('hidden');

    choicesEl.innerHTML = '';
    choiceButtons = toast.choices.map((c, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'supra-choice-btn';
      btn.innerHTML = `<span class="supra-key">${i + 1}</span><span class="supra-choice-text">${escapeHtml(c.text)}</span>`;
      btn.addEventListener('pointerenter', () => {
        if (mode === 'toast') {
          focusedIdx = i;
          updateFocus();
        }
      });
      btn.addEventListener('click', () => selectChoice(i));
      choicesEl.appendChild(btn);
      return btn;
    });
    updateFocus();
    setMarkerVisual();
  }

  return {
    isOpen: () => openFlag,
    open({ boothLabel, toast, index, total, combo, score, onChoose, onCancel, onFinish }) {
      clearTimer();
      sessionToken += 1;
      callbacks = { onChoose, onCancel, onFinish };
      if (!openFlag) {
        openFlag = true;
        window.addEventListener('keydown', onKeyDown, true);
      }
      backdrop.classList.remove('hidden');
      renderToast(toast, index, total, combo, score, boothLabel);
    },
    setToast({ boothLabel, toast, index, total, combo, score }) {
      if (!openFlag) return;
      renderToast(toast, index, total, combo, score, boothLabel);
    },
    showToastFeedback({ result, combo, score, onAfter, delayMs = 950 }) {
      if (!openFlag) return;
      clearTimer();
      mode = 'feedback';
      const token = sessionToken;
      choicesEl.classList.add('locked');
      choiceButtons.forEach((btn) => { btn.disabled = true; });
      comboEl.textContent = combo > 0 ? `STREAK ×${comboMultiplier(combo).toFixed(2).replace(/\.00$/, '')}` : 'STREAK —';
      comboEl.classList.toggle('hot', combo >= 2);
      scoreEl.textContent = `${score} PTS`;

      const tag =
        result.quality === 'perfect'
          ? 'MASTERFUL TOAST!'
          : result.quality === 'good'
            ? 'WARM CHEER'
            : 'AWKWARD CLINK';
      feedbackEl.className = `supra-feedback ${result.quality}`;
      feedbackEl.innerHTML = `
        <strong>${tag}</strong>
        <span>+${result.pointsEarned} PTS${result.timedHit ? ' • SWEET SPOT!' : ''}</span>
        <em>“${escapeHtml(result.cheerLine)}”</em>
      `;
      feedbackEl.classList.remove('hidden');
      autoTimer = setTimeout(() => {
        if (openFlag && sessionToken === token) onAfter?.();
      }, delayMs);
    },
    showResult({ boothLabel, rewards, total }) {
      if (!openFlag) return;
      clearTimer();
      mode = 'result';
      resultShownAt = performance.now();
      const token = sessionToken;
      kickerEl.textContent = `${boothLabel} • SUPRA COMPLETE (${total}/${total})`;
      titleEl.textContent = rewards.tier;
      comboEl.textContent = `BEST STREAK ${rewards.maxCombo}`;
      comboEl.classList.toggle('hot', rewards.maxCombo >= 2);
      scoreEl.textContent = `${rewards.score} PTS`;
      cueEl.classList.add('hidden');
      rhythmWrap.classList.add('hidden');
      choicesEl.classList.add('hidden');
      feedbackEl.classList.add('hidden');
      footEl.classList.add('hidden');
      resultTierEl.textContent = `“Gaumarjos, Tamada!” — ${rewards.tier}`;
      resultPillsEl.innerHTML = `
        <span class="mg-delta-pill gold">+${rewards.tip}₾ TIPS</span>
        <span class="mg-delta-pill pos">+${rewards.respect} RESPECT</span>
        <span class="mg-delta-pill teal">${rewards.score} PTS</span>
      `;
      resultEl.classList.remove('hidden');
      autoTimer = setTimeout(() => {
        if (openFlag && sessionToken === token && mode === 'result') callbacks.onFinish?.();
      }, 4200);
    },
    update(dt) {
      if (!openFlag || mode !== 'toast') return;
      const step = Math.min(0.05, Math.max(0, Number(dt) || 0));
      phaseTime += step;
      // Triangle wave oscillating smoothly across 0..1 (~1.65s full sweep)
      const raw = (phaseTime * 0.72) % 2;
      marker = raw <= 1 ? raw : 2 - raw;
      setMarkerVisual();
    },
    close() {
      clearTimer();
      sessionToken += 1;
      mode = 'idle';
      if (openFlag) {
        openFlag = false;
        window.removeEventListener('keydown', onKeyDown, true);
      }
      choiceButtons = [];
      callbacks = { onChoose: null, onCancel: null, onFinish: null };
      backdrop.classList.add('hidden');
    },
  };
}
