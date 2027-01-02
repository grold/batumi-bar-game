import * as THREE from 'three';

export const HIGHTOP_TABLE_IDS = ['hightop_0', 'hightop_1', 'hightop_2'];

// Matches blender/scripts/02_bar_interior.py: HighTop_i_Top center z=1.025, height=0.048.
export const HIGHTOP_TOP_Y = 1.049;
export const HIGHTOP_TOP_RADIUS = 0.42;
export const HIGHTOP_COLLIDER_RADIUS = 0.48;
// Tight standing reach so beer_pong (1.99m), jukebox (1.50m), karaoke (1.23m),
// Lena (1.20m), and bar TV keep priority when the player stands at those stations.
export const HIGHTOP_INTERACT_RADIUS = 1.35;

export const SNACK_COOLDOWN_SEC = 28;
export const SNACK_BUZZ_DELTA = -6;
export const SNACK_HP_DELTA = 6;

export const COASTER_WAGER = 5;
export const COASTER_FIDGET_COOLDOWN_SEC = 10;
export const COASTER_FIDGET_RESPECT = 2;
export const COASTER_WAGER_COOLDOWN_SEC = 12;
export const COASTER_WAGER_RESPECT = 3;
export const COASTER_FLIP_DURATION = 0.85;

export const TOAST_REACH = 5.2;
export const TOAST_COOLDOWN_SEC = 15;
export const HIGHTOP_REGULAR_IDS = ['npc_regular', 'npc_buddy', 'npc_jukebox'];

export const HIGHTOP_TABLES = [
  {
    id: 'hightop_0',
    index: 0,
    name: 'Center High-Top',
    x: 1.8,
    y: HIGHTOP_TOP_Y,
    z: 1.6,
    bowlAngle: -1.9,
    drinkAngle: -0.5,
    coasterAngle: 1.2,
  },
  {
    id: 'hightop_1',
    index: 1,
    name: 'East Window High-Top',
    x: 4.2,
    y: HIGHTOP_TOP_Y,
    z: 2.8,
    bowlAngle: 2.4,
    drinkAngle: -1.2,
    coasterAngle: 0.5,
  },
  {
    id: 'hightop_2',
    index: 2,
    name: 'Jukebox High-Top',
    x: 4.8,
    y: HIGHTOP_TOP_Y,
    z: -2.6,
    bowlAngle: 2.1,
    drinkAngle: 0.7,
    coasterAngle: -1.0,
  },
];

export const HIGHTOP_SNACK_LINES = [
  '*crunch* Salted Batumi nuts hit the spot.',
  '*crack* Semichki first, fifth pint later.',
  'Good bar nuts buy you one more round.',
  'Toasted hazelnuts from the bowl — respect.',
];

function normalizeUnitRoll(rng) {
  const raw = typeof rng === 'function' ? Number(rng()) : Math.random();
  if (!Number.isFinite(raw)) return 0;
  return Math.min(0.999999, Math.max(0, raw));
}

function clampFinite(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function safeHexColor(value, fallback = '#2c1208') {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) {
    return value;
  }
  return fallback;
}

function cloneDrinkForHighTop(drink) {
  if (!drink || typeof drink !== 'object') return null;
  const maxSips = Math.max(1, Math.round(clampFinite(drink.maxSips ?? drink.sips, 1, 20, 4)));
  const sipsLeft = Math.max(1, Math.round(clampFinite(drink.sipsLeft ?? maxSips, 1, maxSips, maxSips)));
  const id = String(drink.id || 'stout');
  return {
    id,
    name: String(drink.name || 'Pint'),
    sipsLeft,
    maxSips,
    buzzPerSip: clampFinite(drink.buzzPerSip, -25, 25, 0),
    respectPerSip: clampFinite(drink.respectPerSip, -10, 30, 0),
    liquidColor: safeHexColor(drink.liquidColor, '#2c1208'),
    foamColor: safeHexColor(drink.foamColor, '#efe2c7'),
    starsDelta: clampFinite(drink.starsDelta, -5, 5, 0),
    isWater: Boolean(drink.isWater),
    isWine: Boolean(drink.isWine),
    isFlight: Boolean(drink.isFlight || id === 'flight'),
  };
}

export function resolveHighTopDefs(layout) {
  const colliders = Array.isArray(layout?.colliders) ? layout.colliders : [];
  return HIGHTOP_TABLES.map((base) => {
    const match = colliders.find((c) => c?.id === base.id && c.type === 'circle');
    return {
      ...base,
      x: Number.isFinite(match?.x) ? match.x : base.x,
      z: Number.isFinite(match?.z) ? match.z : base.z,
      r: Number.isFinite(match?.r) ? match.r : HIGHTOP_COLLIDER_RADIUS,
    };
  });
}

export function buildHighTopInteractables(layout) {
  return resolveHighTopDefs(layout).map((table) => ({
    id: table.id,
    type: 'hightop_table',
    tableId: table.id,
    name: table.name,
    label: `${table.name} • Drink, Nuts & Coaster`,
    pos: [table.x, HIGHTOP_TOP_Y, table.z],
    radius: HIGHTOP_INTERACT_RADIUS,
  }));
}

export function createHighTopTableState() {
  const tables = {};
  for (const id of HIGHTOP_TABLE_IDS) {
    tables[id] = {
      parkedDrink: null,
      parkedCleared: false,
      leftBarWithParked: false,
      snackCount: 0,
      coasterFlip: 0,
      lastFlickLanded: true,
      coasterTilt: 0,
    };
  }
  return {
    tables,
    snackCooldown: 0,
    coasterFidgetCooldown: 0,
    coasterWagerCooldown: 0,
    toastCooldown: 0,
    lastCoasterResult: null,
    lastToast: '',
  };
}

export function getHighTopEntry(state, tableId) {
  if (!state?.tables || typeof tableId !== 'string') return null;
  return state.tables[tableId] || null;
}

export function hasAnyParkedHighTopDrink(state) {
  if (!state?.tables) return false;
  return HIGHTOP_TABLE_IDS.some((id) => Boolean(state.tables[id]?.parkedDrink));
}

export function getHighTopPromptLabel(state, tableDef) {
  const name = tableDef?.name || 'High-Top Table';
  const entry = getHighTopEntry(state, tableDef?.id);
  if (entry?.parkedDrink) {
    return `${name} • Pick Up ${entry.parkedDrink.name}`;
  }
  if (entry?.parkedCleared) {
    return `${name} • Empty Ring`;
  }
  return `${name} • Drink, Nuts & Coaster`;
}

export function tickHighTopTables(state, dt, { outside = false, heat = 0 } = {}) {
  const events = [];
  if (!state?.tables) return events;
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const safeHeat = Number.isFinite(heat) ? heat : 0;

  if (state.snackCooldown > 0) state.snackCooldown = Math.max(0, state.snackCooldown - step);
  if (state.coasterFidgetCooldown > 0) {
    state.coasterFidgetCooldown = Math.max(0, state.coasterFidgetCooldown - step);
  }
  if (state.coasterWagerCooldown > 0) {
    state.coasterWagerCooldown = Math.max(0, state.coasterWagerCooldown - step);
  }
  if (state.toastCooldown > 0) state.toastCooldown = Math.max(0, state.toastCooldown - step);

  for (const id of HIGHTOP_TABLE_IDS) {
    const entry = state.tables[id];
    if (!entry) continue;
    if (entry.coasterFlip > 0) {
      entry.coasterFlip = Math.max(0, entry.coasterFlip - step / COASTER_FLIP_DURATION);
    }
    if (entry.parkedDrink && outside) {
      entry.leftBarWithParked = true;
    } else if (entry.parkedDrink && entry.leftBarWithParked && !outside) {
      entry.leftBarWithParked = false;
      if (safeHeat >= 2) {
        const drinkName = entry.parkedDrink.name;
        entry.parkedDrink = null;
        entry.parkedCleared = true;
        events.push({ type: 'drink_cleared', tableId: id, drinkName });
      }
    }
  }

  return events;
}

export function parkHighTopDrink(state, tableId, drink) {
  const entry = getHighTopEntry(state, tableId);
  if (!entry) return { ok: false, reason: 'invalid_table' };
  if (entry.parkedDrink) return { ok: false, reason: 'occupied' };
  const cloned = cloneDrinkForHighTop(drink);
  if (!cloned) return { ok: false, reason: 'no_drink' };
  entry.parkedDrink = cloned;
  entry.parkedCleared = false;
  entry.leftBarWithParked = false;
  return { ok: true, tableId, drink: { ...cloned } };
}

export function takeHighTopDrink(state, tableId) {
  const entry = getHighTopEntry(state, tableId);
  if (!entry?.parkedDrink) return null;
  const drink = entry.parkedDrink;
  entry.parkedDrink = null;
  entry.leftBarWithParked = false;
  return drink;
}

export function swapHighTopDrink(state, tableId, heldDrink) {
  const entry = getHighTopEntry(state, tableId);
  if (!entry) return { ok: false, reason: 'invalid_table' };
  if (!entry.parkedDrink) return { ok: false, reason: 'empty' };
  const nextParked = cloneDrinkForHighTop(heldDrink);
  if (!nextParked) return { ok: false, reason: 'no_drink' };
  const pickedUp = entry.parkedDrink;
  entry.parkedDrink = nextParked;
  entry.parkedCleared = false;
  entry.leftBarWithParked = false;
  return { ok: true, tableId, pickedUp, parked: { ...nextParked } };
}

export function clearHighTopClearedFlag(state, tableId) {
  const entry = getHighTopEntry(state, tableId);
  if (!entry) return false;
  const hadFlag = Boolean(entry.parkedCleared);
  entry.parkedCleared = false;
  return hadFlag;
}

export function claimHighTopSnack(
  state,
  tableId,
  { buzz = 0, hp = 100, maxHp = 100, rng = Math.random } = {}
) {
  const entry = getHighTopEntry(state, tableId);
  if (!entry) return { ok: false, reason: 'invalid_table' };
  if (state.snackCooldown > 0) {
    return { ok: false, reason: 'cooldown', waitSec: Math.ceil(state.snackCooldown) };
  }
  const safeBuzz = clampFinite(buzz, 0, 100, 0);
  const safeMaxHp = Math.max(1, clampFinite(maxHp, 1, 500, 100));
  const safeHp = clampFinite(hp, 0, safeMaxHp, safeMaxHp);
  const nextBuzz = Math.max(0, Number((safeBuzz + SNACK_BUZZ_DELTA).toFixed(2)));
  const nextHp = Math.min(safeMaxHp, Number((safeHp + SNACK_HP_DELTA).toFixed(2)));
  const line = HIGHTOP_SNACK_LINES[Math.floor(normalizeUnitRoll(rng) * HIGHTOP_SNACK_LINES.length)];
  state.snackCooldown = SNACK_COOLDOWN_SEC;
  entry.snackCount += 1;
  return {
    ok: true,
    tableId,
    buzz: nextBuzz,
    hp: nextHp,
    buzzDelta: Number((nextBuzz - safeBuzz).toFixed(2)),
    hpDelta: Number((nextHp - safeHp).toFixed(2)),
    cooldown: SNACK_COOLDOWN_SEC,
    line,
  };
}

export function resolveCoasterFlick(
  state,
  tableId,
  { mode = 'fidget', cash = 0, nearbyPatronName = null, rng = Math.random } = {}
) {
  const entry = getHighTopEntry(state, tableId);
  if (!entry) return { ok: false, reason: 'invalid_table' };
  if (mode !== 'fidget' && mode !== 'wager') {
    return { ok: false, reason: 'invalid_mode' };
  }
  const roll = normalizeUnitRoll(rng);

  if (mode === 'fidget') {
    if (state.coasterFidgetCooldown > 0) {
      return { ok: false, reason: 'cooldown', waitSec: Math.ceil(state.coasterFidgetCooldown) };
    }
    const landed = roll >= 0.4;
    state.coasterFidgetCooldown = COASTER_FIDGET_COOLDOWN_SEC;
    entry.coasterFlip = 1;
    entry.lastFlickLanded = landed;
    entry.coasterTilt = landed ? 0 : (roll - 0.2) * 0.8;
    const result = {
      ok: true,
      mode: 'fidget',
      tableId,
      landed,
      won: landed,
      cashDelta: 0,
      respectDelta: landed ? COASTER_FIDGET_RESPECT : 0,
      cooldown: COASTER_FIDGET_COOLDOWN_SEC,
    };
    state.lastCoasterResult = result;
    return result;
  }

  if (!nearbyPatronName) {
    return { ok: false, reason: 'no_patron' };
  }
  const safeCash = Number.isFinite(cash) ? cash : 0;
  if (safeCash < COASTER_WAGER) {
    return { ok: false, reason: 'insufficient_cash', needed: COASTER_WAGER };
  }
  if (state.coasterWagerCooldown > 0) {
    return { ok: false, reason: 'cooldown', waitSec: Math.ceil(state.coasterWagerCooldown) };
  }
  const won = roll >= 0.5;
  state.coasterWagerCooldown = COASTER_WAGER_COOLDOWN_SEC;
  entry.coasterFlip = 1;
  entry.lastFlickLanded = won;
  entry.coasterTilt = won ? 0 : (roll - 0.25) * 0.9;
  const result = {
    ok: true,
    mode: 'wager',
    tableId,
    patronName: String(nearbyPatronName),
    landed: won,
    won,
    cashDelta: won ? COASTER_WAGER : -COASTER_WAGER,
    respectDelta: won ? COASTER_WAGER_RESPECT : 0,
    cooldown: COASTER_WAGER_COOLDOWN_SEC,
  };
  state.lastCoasterResult = result;
  return result;
}

export function claimHighTopToast(state, tableId, nearbyCount = 0) {
  const entry = getHighTopEntry(state, tableId);
  if (!entry) return { ok: false, reason: 'invalid_table' };
  if (state.toastCooldown > 0) {
    return { ok: false, reason: 'cooldown', waitSec: Math.ceil(state.toastCooldown) };
  }
  const count = Math.max(0, Math.floor(Number.isFinite(nearbyCount) ? nearbyCount : 0));
  state.toastCooldown = TOAST_COOLDOWN_SEC;
  return {
    ok: true,
    tableId,
    nearbyCount: count,
    respectDelta: count > 0 ? 4 : 2,
    cooldown: TOAST_COOLDOWN_SEC,
  };
}

export function findNearbyHighTopRegulars(tablePos, npcs = [], radius = TOAST_REACH) {
  if (!tablePos || !Array.isArray(npcs)) return [];
  const tx = Number(tablePos.x ?? tablePos[0]);
  const tz = Number(tablePos.z ?? tablePos[2]);
  if (!Number.isFinite(tx) || !Number.isFinite(tz)) return [];
  const maxR = Number.isFinite(radius) ? Math.max(0, radius) : TOAST_REACH;
  return npcs
    .filter((npc) => {
      if (!npc || !HIGHTOP_REGULAR_IDS.includes(npc.id) || !npc.pos) return false;
      const nx = Number(npc.pos.x ?? npc.pos[0]);
      const nz = Number(npc.pos.z ?? npc.pos[2]);
      if (!Number.isFinite(nx) || !Number.isFinite(nz)) return false;
      return Math.hypot(tx - nx, tz - nz) <= maxR;
    })
    .map((npc) => ({
      npc,
      dist: Math.hypot(tx - Number(npc.pos.x ?? npc.pos[0]), tz - Number(npc.pos.z ?? npc.pos[2])),
    }))
    .sort((a, b) => a.dist - b.dist)
    .map((item) => item.npc);
}

function addPropMesh(parent, mesh, x, y, z) {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function buildHighTopTables(scene, layout = null) {
  const defs = resolveHighTopDefs(layout);
  const interactables = buildHighTopInteractables(layout);
  const group = new THREE.Group();
  group.name = 'HighTopTableProps';
  const state = createHighTopTableState();
  const disposables = [];

  const walnutMat = new THREE.MeshStandardMaterial({ color: '#5b341d', roughness: 0.68 });
  const walnutDarkMat = new THREE.MeshStandardMaterial({ color: '#3b2012', roughness: 0.8 });
  const nutMat = new THREE.MeshStandardMaterial({ color: '#c48f48', roughness: 0.86 });
  const seedMat = new THREE.MeshStandardMaterial({ color: '#2b241d', roughness: 0.78 });
  const navyMat = new THREE.MeshStandardMaterial({ color: '#1b2636', roughness: 0.76 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.42, metalness: 0.48 });
  const wetRingMat = new THREE.MeshStandardMaterial({
    color: '#c9d7e0',
    roughness: 0.16,
    metalness: 0.05,
    transparent: true,
    opacity: 0.34,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#e8f3f8',
    roughness: 0.08,
    metalness: 0.06,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const pineMat = new THREE.MeshStandardMaterial({ color: '#9c6c3b', roughness: 0.7 });
  const flightColors = ['#2c1208', '#b95516', '#e2b53b', '#f1c944'].map((color) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.28 });
    disposables.push(m);
    return m;
  });
  disposables.push(walnutMat, walnutDarkMat, nutMat, seedMat, navyMat, goldMat, wetRingMat, glassMat, pineMat);

  const tableViews = new Map();

  for (const def of defs) {
    const tableGroup = new THREE.Group();
    tableGroup.name = `HighTopProps_${def.id}`;
    tableGroup.position.set(def.x, HIGHTOP_TOP_Y, def.z);
    group.add(tableGroup);

    // 1. Wooden snack bowl of salted nuts & semichki (clear of center candle)
    const bowlR = 0.23;
    const bowlX = Math.cos(def.bowlAngle) * bowlR;
    const bowlZ = Math.sin(def.bowlAngle) * bowlR;
    const bowl = new THREE.Group();
    bowl.name = `${def.id}_SnackBowl`;
    bowl.position.set(bowlX, 0, bowlZ);
    addPropMesh(bowl, new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.044, 0.042, 16), walnutMat), 0, 0.021, 0);
    addPropMesh(bowl, new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.008, 16), walnutDarkMat), 0, 0.039, 0);
    const nutMound = new THREE.Mesh(new THREE.SphereGeometry(0.053, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), nutMat);
    nutMound.position.y = 0.036;
    nutMound.scale.set(1, 0.42, 1);
    nutMound.castShadow = true;
    bowl.add(nutMound);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + def.index * 0.4;
      const rr = i % 2 === 0 ? 0.024 : 0.038;
      const seed = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.008), i % 2 === 0 ? seedMat : nutMat);
      seed.position.set(Math.cos(a) * rr, 0.053, Math.sin(a) * rr);
      seed.rotation.y = a;
      bowl.add(seed);
    }
    tableGroup.add(bowl);

    // 2. Coaster stack + animated flick coaster + brass target ring
    const coasterR = 0.22;
    const cStartX = Math.cos(def.coasterAngle) * coasterR;
    const cStartZ = Math.sin(def.coasterAngle) * coasterR;
    const coasterStack = new THREE.Group();
    coasterStack.name = `${def.id}_Coasters`;
    coasterStack.position.set(cStartX, 0, cStartZ);
    for (let i = 0; i < 3; i++) {
      const disc = addPropMesh(
        coasterStack,
        new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.005, 16), i === 2 ? goldMat : navyMat),
        0,
        0.0025 + i * 0.005,
        0
      );
      disc.rotation.y = i * 0.25;
    }
    tableGroup.add(coasterStack);

    const flickCoaster = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.006, 16), navyMat);
    flickCoaster.name = `${def.id}_FlickCoaster`;
    flickCoaster.position.set(cStartX, 0.019, cStartZ);
    flickCoaster.castShadow = true;
    tableGroup.add(flickCoaster);

    const flickTrim = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.003, 6, 16), goldMat);
    flickTrim.rotation.x = Math.PI * 0.5;
    flickTrim.position.y = 0.0035;
    flickCoaster.add(flickTrim);

    // 3. Drink landing coaster ring, cleared wet ring, and parked drink variants
    const drinkR = 0.23;
    const drinkX = Math.cos(def.drinkAngle) * drinkR;
    const drinkZ = Math.sin(def.drinkAngle) * drinkR;

    const slotRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.004, 8, 20), goldMat);
    slotRing.rotation.x = Math.PI * 0.5;
    slotRing.position.set(drinkX, 0.003, drinkZ);
    tableGroup.add(slotRing);

    const wetRing = new THREE.Mesh(new THREE.RingGeometry(0.034, 0.05, 20), wetRingMat);
    wetRing.rotation.x = -Math.PI * 0.5;
    wetRing.position.set(drinkX, 0.002, drinkZ);
    wetRing.visible = false;
    tableGroup.add(wetRing);

    const liquidMat = new THREE.MeshStandardMaterial({ color: '#2c1208', roughness: 0.26 });
    const foamMat = new THREE.MeshStandardMaterial({ color: '#efe2c7', roughness: 0.72 });
    disposables.push(liquidMat, foamMat);

    // Pint / Borjomi glass variant
    const pintGroup = new THREE.Group();
    pintGroup.name = `${def.id}_ParkedPint`;
    pintGroup.position.set(drinkX, 0, drinkZ);
    pintGroup.visible = false;
    const pintGlass = addPropMesh(
      pintGroup,
      new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.036, 0.148, 14), glassMat),
      0,
      0.074,
      0
    );
    pintGlass.castShadow = false;
    pintGlass.renderOrder = 2;
    const pintLiquid = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.031, 0.112, 12), liquidMat);
    pintLiquid.position.y = 0.064;
    pintLiquid.castShadow = true;
    pintGroup.add(pintLiquid);
    const pintFoam = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.015, 12), foamMat);
    pintFoam.position.y = 0.125;
    pintFoam.castShadow = true;
    pintGroup.add(pintFoam);
    tableGroup.add(pintGroup);

    // Wine glass variant
    const wineGroup = new THREE.Group();
    wineGroup.name = `${def.id}_ParkedWine`;
    wineGroup.position.set(drinkX, 0, drinkZ);
    wineGroup.visible = false;
    const wineFoot = addPropMesh(wineGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.008, 14), glassMat), 0, 0.004, 0);
    const wineStem = addPropMesh(wineGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.095, 10), glassMat), 0, 0.055, 0);
    const wineBowl = addPropMesh(wineGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.026, 0.076, 14), glassMat), 0, 0.138, 0);
    wineFoot.castShadow = false;
    wineStem.castShadow = false;
    wineBowl.castShadow = false;
    wineBowl.renderOrder = 2;
    const wineLiquid = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.023, 0.05, 12), liquidMat);
    wineLiquid.position.y = 0.126;
    wineLiquid.castShadow = true;
    wineGroup.add(wineLiquid);
    tableGroup.add(wineGroup);

    // Flight paddle variant
    const flightGroup = new THREE.Group();
    flightGroup.name = `${def.id}_ParkedFlight`;
    flightGroup.position.set(drinkX, 0, drinkZ);
    flightGroup.rotation.y = -def.drinkAngle + Math.PI * 0.5;
    flightGroup.visible = false;
    addPropMesh(flightGroup, new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.01, 0.068), pineMat), 0, 0.005, 0);
    const flightLiquids = [];
    for (let i = 0; i < 4; i++) {
      const gx = -0.06 + i * 0.04;
      const fg = addPropMesh(
        flightGroup,
        new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.013, 0.072, 10), glassMat),
        gx,
        0.046,
        0
      );
      fg.castShadow = false;
      fg.renderOrder = 2;
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.011, 0.052, 10), flightColors[i]);
      fl.position.set(gx, 0.039, 0);
      fl.castShadow = true;
      flightGroup.add(fl);
      flightLiquids.push(fl);
    }
    tableGroup.add(flightGroup);

    // Coaster flick landing target sits opposite the coaster stack across the rim
    const landAngle = def.coasterAngle + 0.95;
    const cLandX = Math.cos(landAngle) * 0.285;
    const cLandZ = Math.sin(landAngle) * 0.285;

    tableViews.set(def.id, {
      nutMound,
      flickCoaster,
      cStartX,
      cStartZ,
      cLandX,
      cLandZ,
      slotRing,
      wetRing,
      pintGroup,
      pintLiquid,
      pintFoam,
      wineGroup,
      wineLiquid,
      flightGroup,
      flightLiquids,
      liquidMat,
      foamMat,
    });
  }

  if (scene && typeof scene.add === 'function') scene.add(group);

  function update(_time, _dt, tableState = state) {
    const snackBusy = (tableState?.snackCooldown || 0) > 0;
    for (const def of defs) {
      const view = tableViews.get(def.id);
      const entry = getHighTopEntry(tableState, def.id);
      if (!view || !entry) continue;

      // Bowl dips slightly while refilling on cooldown
      const refillFrac = snackBusy
        ? 1 - Math.min(1, tableState.snackCooldown / SNACK_COOLDOWN_SEC)
        : 1;
      view.nutMound.scale.y = 0.22 + 0.22 * refillFrac;
      view.nutMound.position.y = 0.03 + 0.008 * refillFrac;

      // Coaster flick arc and spin
      const flip = entry.coasterFlip || 0;
      if (flip > 0) {
        const p = 1 - flip; // 0 -> 1 over flight
        const arc = Math.sin(p * Math.PI);
        const endX = entry.lastFlickLanded ? view.cLandX : view.cLandX * 1.12;
        const endZ = entry.lastFlickLanded ? view.cLandZ : view.cLandZ * 1.12;
        view.flickCoaster.position.set(
          view.cStartX + (endX - view.cStartX) * p,
          0.019 + arc * 0.19,
          view.cStartZ + (endZ - view.cStartZ) * p
        );
        view.flickCoaster.rotation.set(arc * Math.PI * 2.2, p * Math.PI * 3.0, entry.lastFlickLanded ? 0 : arc * 0.45);
      } else {
        view.flickCoaster.position.set(view.cStartX, 0.019, view.cStartZ);
        view.flickCoaster.rotation.set(0, entry.coasterTilt || 0, 0);
      }

      const parked = entry.parkedDrink;
      view.wetRing.visible = !parked && Boolean(entry.parkedCleared);
      view.slotRing.visible = !parked && !entry.parkedCleared;
      if (!parked) {
        view.pintGroup.visible = false;
        view.wineGroup.visible = false;
        view.flightGroup.visible = false;
        continue;
      }

      const fillRatio = clampFinite(parked.sipsLeft / Math.max(1, parked.maxSips), 0.14, 1, 1);
      view.liquidMat.color.set(safeHexColor(parked.liquidColor, '#2c1208'));
      view.foamMat.color.set(safeHexColor(parked.foamColor, '#efe2c7'));

      if (parked.isFlight) {
        view.pintGroup.visible = false;
        view.wineGroup.visible = false;
        view.flightGroup.visible = true;
        for (const fl of view.flightLiquids) {
          fl.scale.y = fillRatio;
          fl.position.y = 0.013 + 0.026 * fillRatio;
        }
      } else if (parked.isWine) {
        view.pintGroup.visible = false;
        view.flightGroup.visible = false;
        view.wineGroup.visible = true;
        view.wineLiquid.scale.y = fillRatio;
        view.wineLiquid.position.y = 0.101 + 0.025 * fillRatio;
      } else {
        view.wineGroup.visible = false;
        view.flightGroup.visible = false;
        view.pintGroup.visible = true;
        view.pintLiquid.scale.y = fillRatio;
        view.pintLiquid.position.y = 0.008 + 0.056 * fillRatio;
        view.pintFoam.visible = !parked.isWater;
        view.pintFoam.position.y = 0.012 + 0.112 * fillRatio;
      }
    }
  }

  function reset() {
    Object.assign(state, createHighTopTableState());
    update(0, 0, state);
  }

  function dispose() {
    if (group.parent) group.parent.remove(group);
    group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
    for (const item of disposables) item.dispose?.();
  }

  return {
    group,
    defs,
    interactables,
    state,
    update,
    reset,
    dispose,
  };
}
