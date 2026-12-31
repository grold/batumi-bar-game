// Pure coat-check umbrella rules for Batumi rain nights. Zero Three.js / DOM.

import { RAIN_WET_THRESHOLD } from './weather.js';

export const UMBRELLA_RAIN_THRESHOLD = RAIN_WET_THRESHOLD;
export const UMBRELLA_DRY_THRESHOLD = 0.12;
export const DRIP_RESPECT_PENALTY = 4;
export const DRIP_TOAST = 'DRIPPING ON THE FLOOR • BORIS NOTICED';
export const BORIS_DRIP_LINE = 'Valeko, you are dripping on my floor. Coat-check is right there.';
export const BORROW_TOAST = 'COAT-CHECK UMBRELLA • STAY DRY ON THE BOULEVARD';
export const RETURN_TOAST = 'UMBRELLA CHECKED • MADLOBA';
export const NO_RAIN_TOAST = 'NO RAIN TONIGHT • KEEP YOUR COAT DRY';

export const COAT_CHECK_WORLD = {
  x: 2.28,
  z: 4.12,
};

export const COAT_CHECK_COLLIDER = {
  id: 'coat_check_umbrella',
  type: 'box',
  minX: 2.04,
  maxX: 2.52,
  minZ: 3.88,
  maxZ: 4.36,
};

export const COAT_CHECK_INTERACTABLE = {
  id: 'coat_check_umbrella',
  type: 'coat_check',
  label: 'Coat-check umbrella',
  pos: [2.28, 1.05, 4.12],
  radius: 1.35,
};

export function createUmbrellaState() {
  return {
    holding: false,
    wet: false,
    wasOutside: false,
    dripNoticed: false,
  };
}

export function isRainingEnough(rainIntensity) {
  return (Number(rainIntensity) || 0) >= UMBRELLA_RAIN_THRESHOLD;
}

export function coatCheckLabel({ raining, holding }) {
  if (holding) return 'Return coat-check umbrella';
  if (raining) return 'Borrow coat-check umbrella';
  return 'Coat-check umbrella';
}

export function applyCoatCheckAction(state, { rainIntensity } = {}) {
  const next = { ...createUmbrellaState(), ...state };
  const raining = isRainingEnough(rainIntensity);
  if (next.holding) {
    next.holding = false;
    return { ok: true, action: 'return', toast: RETURN_TOAST, state: next };
  }
  if (!raining) {
    return { ok: false, action: 'idle', toast: NO_RAIN_TOAST, state: next };
  }
  next.holding = true;
  next.wet = false;
  return { ok: true, action: 'borrow', toast: BORROW_TOAST, state: next };
}

export function tickUmbrellaState(state, { rainIntensity = 0, outside = false, sheltered = false } = {}) {
  const next = { ...createUmbrellaState(), ...state };
  const raining = isRainingEnough(rainIntensity);
  const events = [];

  if (outside && raining && !next.holding && !sheltered) {
    next.wet = true;
  }
  if (next.holding) {
    next.wet = false;
  }
  if (!outside && next.wasOutside && next.wet && !next.holding) {
    events.push({ kind: 'drip', toast: DRIP_TOAST, respectDelta: -DRIP_RESPECT_PENALTY });
    next.dripNoticed = true;
  }
  if (!raining && (Number(rainIntensity) || 0) < UMBRELLA_DRY_THRESHOLD && !outside) {
    next.wet = false;
    next.dripNoticed = false;
  }

  next.wasOutside = Boolean(outside);
  return { state: next, events };
}
