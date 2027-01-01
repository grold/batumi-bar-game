// Pure night-tab / credit rules for Mikhail's bar. No Three.js or DOM.

export const TAB_CREDIT_BASE = 60;
export const TAB_CREDIT_LEGEND = 90;
export const TAB_LEGEND_RESPECT = 200;
export const TAB_SETTLE_RESPECT = 8;
export const TAB_SLIP_HEAT = 1.5;
export const TAB_SLIP_CHASE_HEAT = 2;
export const MAX_TAB = TAB_CREDIT_LEGEND;

function asInt(raw, fallback = 0) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.round(raw);
}

function clampTab(raw) {
  const n = asInt(raw, 0);
  if (n < 0) return 0;
  if (n > MAX_TAB) return MAX_TAB;
  return n;
}

function clampCash(raw) {
  const n = asInt(raw, 0);
  return n < 0 ? 0 : n;
}

export function creditLimit(respect) {
  return asInt(respect, 0) >= TAB_LEGEND_RESPECT ? TAB_CREDIT_LEGEND : TAB_CREDIT_BASE;
}

export function remainingCredit(tab, respect) {
  return Math.max(0, creditLimit(respect) - clampTab(tab));
}

export function canChargeTab({ tab = 0, price = 0, respect = 0 } = {}) {
  const charge = asInt(price, 0);
  if (charge <= 0) return false;
  return remainingCredit(tab, respect) >= charge;
}

export function chargeTab({ tab = 0, price = 0, respect = 0 } = {}) {
  const current = clampTab(tab);
  const charge = asInt(price, 0);
  if (!canChargeTab({ tab: current, price: charge, respect })) {
    return { ok: false, tab: current, charged: 0, reason: charge <= 0 ? 'invalid' : 'limit' };
  }
  return { ok: true, tab: current + charge, charged: charge, reason: 'charged' };
}

export function settleTab({ tab = 0, cash = 0, slippedOut = false } = {}) {
  const owed = clampTab(tab);
  const wallet = clampCash(cash);
  if (owed <= 0) {
    return { ok: false, tab: 0, cash: wallet, paid: 0, respectDelta: 0, reason: 'empty' };
  }
  if (wallet < owed) {
    return {
      ok: false,
      tab: owed,
      cash: wallet,
      paid: 0,
      respectDelta: 0,
      shortfall: owed - wallet,
      reason: 'insufficient',
    };
  }
  const clean = !slippedOut;
  return {
    ok: true,
    tab: 0,
    cash: wallet - owed,
    paid: owed,
    respectDelta: clean ? TAB_SETTLE_RESPECT : 0,
    reason: clean ? 'settled' : 'settled_after_slip',
  };
}

export function slipOutUnpaid({ tab = 0, heat = 0 } = {}) {
  const owed = clampTab(tab);
  const currentHeat = typeof heat === 'number' && Number.isFinite(heat) ? heat : 0;
  if (owed <= 0) {
    return { ok: false, tab: 0, unpaidTab: 0, heat: currentHeat, alertBoris: false, reason: 'empty' };
  }
  return {
    ok: true,
    tab: owed,
    unpaidTab: owed,
    heat: Math.min(5, Math.max(TAB_SLIP_CHASE_HEAT, currentHeat + TAB_SLIP_HEAT)),
    alertBoris: true,
    reason: 'slipped',
  };
}

export function applyCashToTab({ tab = 0, cash = 0 } = {}) {
  const owed = clampTab(tab);
  const wallet = clampCash(cash);
  const paid = Math.min(owed, wallet);
  const leftover = owed - paid;
  return {
    tab: leftover,
    cash: wallet - paid,
    paid,
    unpaidTab: leftover,
  };
}

export function sanitizeUnpaidTab(raw) {
  return clampTab(raw);
}
