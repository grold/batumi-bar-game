// Pure Batumi Boulevard street layout, food stand economy, and stray dog AI helpers.
// Zero Three.js or DOM imports so game/scripts/verify.mjs can unit-test directly in Node.

import {
  DOG_SHELTER_POS,
  JOHNSON_SHELTER_POS,
  RAIN_SHELTER_THRESHOLD,
} from './weather.js';

export const DECK_BOUNDS = {
  minX: -19.5,
  maxX: 19.5,
  minZ: 5.5,
  maxZ: 17.5,
};

export const BALUSTRADE_Z = 16.8;
export const SIDE_BALUSTRADE_X = 19.35;

export const STREET_BOUNDS = {
  minX: -18.7,
  maxX: 18.7,
  minZ: 6.2,
  maxZ: 16.05,
};

export const DOOR_OUTSIDE_POS = [-0.2, 0, 7.25];
export const DOOR_INSIDE_POS = [-0.2, 0, 4.35];
export const WAKE_POS = [-0.2, 0, 8.2];

export const FOOD_STAND_POS = { x: -11.4, z: 7.15 };
export const CART_POS = { x: -8.0, z: 7.2 };
export const CART_INTERACT_RADIUS = 2.15;
export const ALPHABET_VIEWPOINT_POS = { x: 14.8, z: 15.65 };
export const ALPHABET_TOWER_POS = { x: 18.2, z: 29.8 };
export const LIGHTHOUSE_POS = { x: -22.5, z: 33.5 };

export const STREET_COLLIDERS = [
  { id: 'bench_west_inner', minX: -5.02, maxX: -3.38, minZ: 13.64, maxZ: 14.36 },
  { id: 'bench_east_inner', minX: 2.98, maxX: 4.62, minZ: 13.64, maxZ: 14.36 },
  { id: 'bench_west_outer', minX: -13.62, maxX: -11.98, minZ: 14.44, maxZ: 15.16 },
  { id: 'bench_east_outer', minX: 9.78, maxX: 11.42, minZ: 14.44, maxZ: 15.16 },
  { id: 'food_stand', minX: -13.25, maxX: -9.55, minZ: 6.15, maxZ: 8.15 },
  { id: 'churchkhela_cart', minX: -8.88, maxX: -7.12, minZ: 6.48, maxZ: 7.92 },
  { id: 'viewpoint_pedestal', minX: 14.35, maxX: 15.25, minZ: 15.2, maxZ: 16.1 },
];

export const SEA_AIR_ZONES = [
  { x: -4.2, z: 14.0, radius: 2.3, label: 'Breathe Sea Air (-Hangover)' },
  { x: 3.8, z: 14.0, radius: 2.3, label: 'Watch Batumi Seafront' },
  { x: -12.8, z: 14.8, radius: 2.3, label: 'Rest Near Lighthouse Pier' },
  { x: 10.6, z: 14.8, radius: 2.3, label: 'Breathe Sea Air (-Hangover)' },
];

export const STREET_INTERACTABLES = [
  {
    id: 'street_food',
    type: 'street_food',
    label: 'Khinkali & Shawarma Stand',
    pos: [-11.4, 1.1, 8.65],
    radius: 2.95,
  },
  {
    id: 'churchkhela_cart',
    type: 'churchkhela_cart',
    label: 'Churchkhela & Pelamushi Cart',
    pos: [CART_POS.x, 1.1, 8.42],
    radius: CART_INTERACT_RADIUS,
  },
  {
    id: 'alphabet_viewpoint',
    type: 'alphabet_viewpoint',
    label: 'Alphabet Tower Viewpoint',
    pos: [14.8, 1.1, 14.65],
    radius: 2.75,
  },
];

export const STREET_FOOD_MENU = [
  {
    id: 'khinkali',
    name: 'Hot Khinkali (5 pcs)',
    subtitle: 'Spiced beef & broth • +45 HP, -28% Buzz, -40% Hangover',
    price: 14,
    hpRestore: 45,
    buzzDelta: -28,
    hangoverDelta: -40,
    respectDelta: 10,
    starsDelta: -0.35,
    swatch: '#e8d5b5',
    vendorLine: 'Twist the top, sip the broth first! გაუმარჯოს!',
    playerLine: 'Hot khinkali by the Black Sea... life is good.',
  },
  {
    id: 'shawarma',
    name: 'Batumi Shawarma',
    subtitle: 'Char-grilled wrap • +55 HP, -22% Buzz, -35% Hangover',
    price: 16,
    hpRestore: 55,
    buzzDelta: -22,
    hangoverDelta: -35,
    respectDelta: 8,
    starsDelta: -0.3,
    swatch: '#d98f45',
    vendorLine: 'Extra garlic sauce, crisp lavash — hot off the spit!',
    playerLine: 'That shawarma cured half my bad decisions.',
  },
  {
    id: 'borjomi_street',
    name: 'Iced Borjomi',
    subtitle: 'Mineral water fix • +20 HP, -30% Buzz, -55% Hangover',
    price: 6,
    hpRestore: 20,
    buzzDelta: -30,
    hangoverDelta: -55,
    respectDelta: 4,
    starsDelta: -0.45,
    swatch: '#78d4ff',
    vendorLine: 'Straight from the fridge — cold Borjomi saves mornings!',
    playerLine: 'Cold sparkling mineral water... brain rebooting.',
  },
];

export const CART_MENU = [
  {
    id: 'churchkhela',
    name: 'Churchkhela Stick',
    subtitle: 'Walnut & grape must • +22 HP, -8% Buzz, -16% Hangover',
    price: 8,
    hpRestore: 22,
    buzzDelta: -8,
    hangoverDelta: -16,
    respectDelta: 5,
    starsDelta: -0.15,
    swatch: '#8a4a28',
    vendorLine: 'Fresh churchkhela — walnuts dipped in grape must! ჩურჩხელა!',
    playerLine: 'Chewy, sweet, and just enough to keep walking.',
  },
  {
    id: 'pelamushi',
    name: 'Pelamushi Cup',
    subtitle: 'Warm grape pudding • +18 HP, -6% Buzz, -20% Hangover',
    price: 7,
    hpRestore: 18,
    buzzDelta: -6,
    hangoverDelta: -20,
    respectDelta: 4,
    starsDelta: -0.12,
    swatch: '#6b2a4a',
    vendorLine: 'Pelamushi still warm from the pot — sweet Adjara grapes!',
    playerLine: 'Thick grape pudding. The hangover loosens a little.',
  },
];

export const DOG_FEED_COST = 5;
export const DOG_INTERACT_RADIUS = 2.65;
export const DOG_RADIUS = 0.34;

export const STRAY_DOG_WAYPOINTS = [
  { x: 3.6, z: 10.6 },
  { x: 8.8, z: 10.8 },
  { x: 14.2, z: 11.8 },
  { x: 7.5, z: 9.2 },
  { x: -0.2, z: 11.2 },
  { x: -8.6, z: 10.8 },
  { x: -12.6, z: 11.4 },
  { x: -4.8, z: 9.4 },
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function angleLerp(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export function clampToStreetBounds(pos, radius = 0, colliders = STREET_COLLIDERS) {
  if (!pos) return pos;
  const r = clamp(Number(radius) || 0, 0, 0.42);
  const edgePadX = Math.min(r, 0.25);
  const edgePadZ = Math.min(r, 0.2);
  const minX = STREET_BOUNDS.minX + edgePadX;
  const maxX = STREET_BOUNDS.maxX - edgePadX;
  const minZ = STREET_BOUNDS.minZ + edgePadZ;
  const maxZ = STREET_BOUNDS.maxZ - edgePadZ;

  pos.x = clamp(pos.x, minX, maxX);
  pos.z = clamp(pos.z, minZ, maxZ);

  const pad = Math.max(0.24, r);
  for (const b of colliders) {
    const cx = clamp(pos.x, b.minX, b.maxX);
    const cz = clamp(pos.z, b.minZ, b.maxZ);
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < pad * pad) {
      if (dSq > 1e-6) {
        const d = Math.sqrt(dSq);
        const push = pad - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      } else {
        const candidates = [
          { axis: 'x', val: b.minX - pad, dist: Math.abs(pos.x - b.minX), ok: b.minX - pad >= minX },
          { axis: 'x', val: b.maxX + pad, dist: Math.abs(b.maxX - pos.x), ok: b.maxX + pad <= maxX },
          { axis: 'z', val: b.minZ - pad, dist: Math.abs(pos.z - b.minZ), ok: b.minZ - pad >= minZ },
          { axis: 'z', val: b.maxZ + pad, dist: Math.abs(b.maxZ - pos.z), ok: b.maxZ + pad <= maxZ },
        ].filter((c) => c.ok);
        const best = (candidates.length ? candidates : [
          { axis: 'z', val: b.maxZ + pad, dist: 0 },
        ]).sort((a, c) => a.dist - c.dist)[0];
        pos[best.axis] = best.val;
      }
    }
  }

  pos.x = clamp(pos.x, minX, maxX);
  pos.z = clamp(pos.z, minZ, maxZ);
  return pos;
}

function applyMenuOrder(menu, {
  cash = 0,
  hp = 100,
  maxHp = 100,
  buzz = 0,
  hangover = 0,
  respect = 0,
  heat = 0,
  item = null,
} = {}) {
  const menuItem =
    typeof item === 'string'
      ? menu.find((m) => m.id === item) || null
      : item && Number.isFinite(item.price)
        ? item
        : null;

  if (!menuItem || menuItem.price < 0) {
    return { ok: false, reason: 'invalid', cash, hp, buzz, hangover, respect, heat, item: null };
  }
  if (cash < menuItem.price) {
    return { ok: false, reason: 'insufficient_cash', cash, hp, buzz, hangover, respect, heat, item: menuItem };
  }

  return {
    ok: true,
    item: menuItem,
    cash: cash - menuItem.price,
    hp: clamp(hp + (menuItem.hpRestore || 0), 0, maxHp),
    buzz: clamp(buzz + (menuItem.buzzDelta || 0), 0, 100),
    hangover: clamp(hangover + (menuItem.hangoverDelta || 0), 0, 100),
    respect: respect + (menuItem.respectDelta || 0),
    heat: clamp(heat + (menuItem.starsDelta || 0), 0, 5),
  };
}

export function applyStreetFoodOrder(args) {
  return applyMenuOrder(STREET_FOOD_MENU, args);
}

export function applyCartOrder(args) {
  return applyMenuOrder(CART_MENU, args);
}

export function createStrayDogState() {
  const start = STRAY_DOG_WAYPOINTS[0];
  return {
    name: 'Kupata',
    x: start.x,
    z: start.z,
    yaw: Math.PI * 0.5,
    waypointIndex: 1,
    speed: 1.48,
    pauseTimer: 0.8,
    walkPhase: 0,
    tailPhase: 0,
    happyTimer: 0,
    jumpPhase: 0,
    mood: 'patrol',
    interactCooldown: 0,
    petCount: 0,
    fedCount: 0,
    moving: false,
  };
}

function rainShelterActive(weather) {
  const rain = Number(weather?.rainIntensity);
  return Number.isFinite(rain) && rain >= RAIN_SHELTER_THRESHOLD;
}

function stepToward(state, target, speed, stepDt, turnRate) {
  const dx = target.x - state.x;
  const dz = target.z - state.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.18) {
    state.moving = false;
    return true;
  }
  const move = Math.min(dist, speed * stepDt);
  state.x += (dx / dist) * move;
  state.z += (dz / dist) * move;
  state.yaw = angleLerp(state.yaw, Math.atan2(dx, dz), Math.min(1, stepDt * turnRate));
  state.moving = true;
  return false;
}

export function tickStrayDog(state, dt, playerPos = null, weather = null) {
  if (!state) return state;
  const stepDt = Math.max(0, Math.min(0.1, Number(dt) || 0));

  if (state.interactCooldown > 0) {
    state.interactCooldown = Math.max(0, state.interactCooldown - stepDt);
  }

  if (state.happyTimer > 0) {
    state.happyTimer = Math.max(0, state.happyTimer - stepDt);
    state.jumpPhase += stepDt * 9.5;
    state.tailPhase += stepDt * 18.0;
    state.moving = false;
    state.mood = 'happy';
    if (playerPos) {
      const dx = playerPos.x - state.x;
      const dz = playerPos.z - state.z;
      if (Math.hypot(dx, dz) > 0.15) {
        state.yaw = angleLerp(state.yaw, Math.atan2(dx, dz), Math.min(1, stepDt * 7.5));
      }
    }
    clampToStreetBounds(state, DOG_RADIUS);
    return state;
  }

  state.jumpPhase = 0;

  if (rainShelterActive(weather)) {
    const arrived = stepToward(state, DOG_SHELTER_POS, state.speed * 1.12, stepDt, 6.5);
    state.tailPhase += stepDt * (arrived ? 3.4 : 8.2);
    if (!arrived) state.walkPhase += stepDt * 9.0;
    state.mood = arrived ? 'shelter' : 'patrol';
    clampToStreetBounds(state, DOG_RADIUS);
    return state;
  }

  // Pause gently if resting at a waypoint
  if (state.pauseTimer > 0) {
    state.pauseTimer = Math.max(0, state.pauseTimer - stepDt);
    state.tailPhase += stepDt * 4.2;
    state.moving = false;
    state.mood = 'rest';
    clampToStreetBounds(state, DOG_RADIUS);
    return state;
  }

  const wp = STRAY_DOG_WAYPOINTS[state.waypointIndex % STRAY_DOG_WAYPOINTS.length];
  const dx = wp.x - state.x;
  const dz = wp.z - state.z;
  const dist = Math.hypot(dx, dz);

  if (dist < 0.22) {
    state.waypointIndex = (state.waypointIndex + 1) % STRAY_DOG_WAYPOINTS.length;
    state.pauseTimer = 1.6 + ((state.waypointIndex * 7) % 10) * 0.2;
    state.moving = false;
    state.mood = 'rest';
  } else {
    const move = Math.min(dist, state.speed * stepDt);
    state.x += (dx / dist) * move;
    state.z += (dz / dist) * move;
    state.yaw = angleLerp(state.yaw, Math.atan2(dx, dz), Math.min(1, stepDt * 6.5));
    state.walkPhase += stepDt * 9.0;
    state.tailPhase += stepDt * 8.2;
    state.moving = true;
    state.mood = 'patrol';
  }

  clampToStreetBounds(state, DOG_RADIUS);
  return state;
}

export function applyDogInteraction({
  state,
  action = 'pet',
  cash = 0,
  hp = 100,
  maxHp = 100,
  buzz = 0,
  hangover = 0,
  respect = 0,
  heat = 0,
}) {
  if (!state) {
    return { ok: false, reason: 'missing_dog', cash, hp, buzz, hangover, respect, heat };
  }
  if (state.interactCooldown > 0) {
    return { ok: false, reason: 'cooldown', cash, hp, buzz, hangover, respect, heat };
  }

  if (action === 'feed') {
    if (cash < DOG_FEED_COST) {
      return { ok: false, reason: 'insufficient_cash', cash, hp, buzz, hangover, respect, heat };
    }
    state.happyTimer = 4.4;
    state.interactCooldown = 4.0;
    state.mood = 'happy';
    state.fedCount = (state.fedCount || 0) + 1;
    return {
      ok: true,
      action: 'feed',
      cash: cash - DOG_FEED_COST,
      hp: clamp(hp + 14, 0, maxHp),
      buzz: clamp(buzz - 6, 0, 100),
      hangover: clamp(hangover - 20, 0, 100),
      respect: respect + 18,
      heat: clamp(heat - 0.4, 0, 5),
      hpDelta: 14,
      bubble: 'NOM NOM! *happy zoomies*',
      toast: 'FED KUPATA! +18 REP • +14 HP',
    };
  }

  if (action === 'pet') {
    state.happyTimer = 3.2;
    state.interactCooldown = 4.0;
    state.mood = 'happy';
    state.petCount = (state.petCount || 0) + 1;
    return {
      ok: true,
      action: 'pet',
      cash,
      hp: clamp(hp + 8, 0, maxHp),
      buzz,
      hangover: clamp(hangover - 12, 0, 100),
      respect: respect + 8,
      heat: clamp(heat - 0.2, 0, 5),
      hpDelta: 8,
      bubble: 'Woof! *tail wags fast*',
      toast: 'PETTED KUPATA! +8 REP • +8 HP',
    };
  }

  return { ok: false, reason: 'invalid_action', cash, hp, buzz, hangover, respect, heat };
}

// ---------- Harry Johnson (Джонсон / Гарри Джонсон) — Iconic Batumi Eccentric ----------

export const JOHNSON_NAME = 'Johnson';
export const JOHNSON_FULL_NAME = 'Harry Johnson (Гарри Джонсон)';
export const JOHNSON_INTERACT_RADIUS = 2.65;
export const JOHNSON_RADIUS = 0.38;
export const JOHNSON_TIP_COST = 5;

export const JOHNSON_WAYPOINTS = [
  { x: 2.8, z: 9.8 },
  { x: 7.8, z: 12.2 },
  { x: 12.4, z: 11.4 },
  { x: 6.4, z: 8.6 },
  { x: -2.4, z: 12.4 },
  { x: -7.8, z: 9.6 },
  { x: -5.6, z: 12.0 },
  { x: 0.9, z: 12.6 },
];

export const JOHNSON_AMBIENT_LINES = [
  "Ah, a connoisseur! My hat? Inspired by Batumi's Ferris wheel and Lord Byron.",
  'They call me Harry Johnson — collector, couturier, guardian of the boulevard!',
  'Wait, wait — step into the lamppost glow. The Black Sea makes the best runway.',
  'Every button in this bag has a story from Old Batumi, dear friend.',
  'Fashion fades, darling. A brass cane and three peacock feathers are forever.',
  'My grandfather wore velvet to the tea hills of Adjara. I keep the tradition alive!',
];

export function createJohnsonState() {
  const start = JOHNSON_WAYPOINTS[0];
  return {
    name: JOHNSON_NAME,
    fullName: JOHNSON_FULL_NAME,
    x: start.x,
    z: start.z,
    yaw: Math.PI * 0.85,
    waypointIndex: 1,
    speed: 0.96,
    pauseTimer: 2.2,
    mood: 'rest',
    talkTimer: 0,
    poseTimer: 0,
    interactCooldown: 0,
    ambientCooldown: 7.5,
    lineIndex: 0,
    chatCount: 0,
    photoCount: 0,
    tipCount: 0,
    moving: false,
  };
}

export function tickJohnson(state, dt, playerPos = null, weather = null) {
  if (!state) return state;
  const stepDt = Math.max(0, Math.min(0.1, Number(dt) || 0));

  if (state.interactCooldown > 0) {
    state.interactCooldown = Math.max(0, state.interactCooldown - stepDt);
  }
  if (state.ambientCooldown > 0) {
    state.ambientCooldown = Math.max(0, state.ambientCooldown - stepDt);
  }

  const facePlayer = () => {
    if (!playerPos) return;
    const dx = playerPos.x - state.x;
    const dz = playerPos.z - state.z;
    if (Math.hypot(dx, dz) > 0.2) {
      state.yaw = angleLerp(state.yaw, Math.atan2(dx, dz), Math.min(1, stepDt * 6.0));
    }
  };

  if (state.poseTimer > 0) {
    state.poseTimer = Math.max(0, state.poseTimer - stepDt);
    state.moving = false;
    state.mood = 'pose';
    facePlayer();
    clampToStreetBounds(state, JOHNSON_RADIUS);
    return state;
  }

  if (state.talkTimer > 0) {
    state.talkTimer = Math.max(0, state.talkTimer - stepDt);
    state.moving = false;
    state.mood = 'talk';
    facePlayer();
    clampToStreetBounds(state, JOHNSON_RADIUS);
    return state;
  }

  if (rainShelterActive(weather)) {
    const arrived = stepToward(state, JOHNSON_SHELTER_POS, state.speed * 1.18, stepDt, 5.2);
    state.mood = arrived ? 'shelter' : 'promenade';
    if (arrived && playerPos && Math.hypot(playerPos.x - state.x, playerPos.z - state.z) < 3.6) {
      facePlayer();
    }
    clampToStreetBounds(state, JOHNSON_RADIUS);
    return state;
  }

  if (state.pauseTimer > 0) {
    state.pauseTimer = Math.max(0, state.pauseTimer - stepDt);
    state.moving = false;
    state.mood = 'rest';
    if (playerPos && Math.hypot(playerPos.x - state.x, playerPos.z - state.z) < 3.6) {
      facePlayer();
    }
    clampToStreetBounds(state, JOHNSON_RADIUS);
    return state;
  }

  const wp = JOHNSON_WAYPOINTS[state.waypointIndex % JOHNSON_WAYPOINTS.length];
  const dx = wp.x - state.x;
  const dz = wp.z - state.z;
  const dist = Math.hypot(dx, dz);

  if (dist < 0.24) {
    state.waypointIndex = (state.waypointIndex + 1) % JOHNSON_WAYPOINTS.length;
    state.pauseTimer = 3.2 + ((state.waypointIndex * 5) % 9) * 0.35;
    state.moving = false;
    state.mood = 'rest';
  } else {
    const move = Math.min(dist, state.speed * stepDt);
    state.x += (dx / dist) * move;
    state.z += (dz / dist) * move;
    state.yaw = angleLerp(state.yaw, Math.atan2(dx, dz), Math.min(1, stepDt * 5.2));
    state.moving = true;
    state.mood = 'promenade';
  }

  clampToStreetBounds(state, JOHNSON_RADIUS);
  return state;
}

export function nextJohnsonLine(state) {
  if (!state) return JOHNSON_AMBIENT_LINES[0];
  const idx = (state.lineIndex || 0) % JOHNSON_AMBIENT_LINES.length;
  state.lineIndex = (idx + 1) % JOHNSON_AMBIENT_LINES.length;
  return JOHNSON_AMBIENT_LINES[idx];
}

export function applyJohnsonInteraction({
  state,
  action = 'chat',
  cash = 0,
  hp = 100,
  maxHp = 100,
  buzz = 0,
  hangover = 0,
  respect = 0,
  heat = 0,
}) {
  if (!state) {
    return { ok: false, reason: 'missing_johnson', cash, hp, buzz, hangover, respect, heat };
  }
  if (state.interactCooldown > 0) {
    return { ok: false, reason: 'cooldown', cash, hp, buzz, hangover, respect, heat };
  }

  if (action === 'chat') {
    state.talkTimer = 4.2;
    state.interactCooldown = 3.5;
    state.ambientCooldown = 14.0;
    state.mood = 'talk';
    state.chatCount = (state.chatCount || 0) + 1;
    const line = nextJohnsonLine(state);
    return {
      ok: true,
      action: 'chat',
      cash,
      hp,
      buzz,
      hangover: clamp(hangover - 8, 0, 100),
      respect: respect + 6,
      heat: clamp(heat - 0.15, 0, 5),
      hpDelta: 0,
      bubble: line,
      playerLine: 'Only in Batumi do you meet a true boulevard legend.',
      toast: 'JOHNSON LORE! +6 REP',
    };
  }

  if (action === 'photo') {
    state.poseTimer = 4.4;
    state.interactCooldown = 4.0;
    state.ambientCooldown = 15.0;
    state.mood = 'pose';
    state.photoCount = (state.photoCount || 0) + 1;
    return {
      ok: true,
      action: 'photo',
      cash,
      hp,
      buzz,
      hangover: clamp(hangover - 10, 0, 100),
      respect: respect + 12,
      heat: clamp(heat - 0.2, 0, 5),
      hpDelta: 0,
      bubble: 'Quick, darling — frame the feathers with the Alphabet Tower!',
      playerLine: 'Instant Batumi classic. Ten out of ten couture.',
      toast: 'BOULEVARD PHOTO! +12 REP',
    };
  }

  if (action === 'tip') {
    if (cash < JOHNSON_TIP_COST) {
      return { ok: false, reason: 'insufficient_cash', cash, hp, buzz, hangover, respect, heat };
    }
    state.talkTimer = 4.6;
    state.interactCooldown = 4.0;
    state.ambientCooldown = 18.0;
    state.mood = 'talk';
    state.tipCount = (state.tipCount || 0) + 1;
    return {
      ok: true,
      action: 'tip',
      cash: cash - JOHNSON_TIP_COST,
      hp: clamp(hp + 10, 0, maxHp),
      buzz: clamp(buzz - 12, 0, 100),
      hangover: clamp(hangover - 18, 0, 100),
      respect: respect + 22,
      heat: clamp(heat - 0.35, 0, 5),
      hpDelta: 10,
      bubble: 'Magnificent patronage! A blessing of teal velvet upon you, friend!',
      playerLine: 'Keep the Batumi boulevard iconic, Harry Johnson!',
      toast: 'TIPPED JOHNSON! +22 REP • +10 HP',
    };
  }

  return { ok: false, reason: 'invalid_action', cash, hp, buzz, hangover, respect, heat };
}
