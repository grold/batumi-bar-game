// Bar stools sit in front of the counter at z = -1.66, seat height 0.74m.
// Dance happens on the walnut bar top (y ≈ 1.08).

export const BAR_STOOL_SEAT_Y = 0.74;
export const BAR_STOOL_HIPS_Y = 0.82;
export const BAR_TOP_Y = 1.08;

export const BAR_TOP = {
  minX: -4.55,
  maxX: 3.55,
  minZ: -3.28,
  maxZ: -2.48,
  y: BAR_TOP_Y,
};

export const DEFAULT_BAR_STOOLS = [
  { id: 'bar_stool_0', x: -3.7, z: -1.66 },
  { id: 'bar_stool_1', x: -2.2, z: -1.66 },
  { id: 'bar_stool_2', x: 1.0, z: -1.66 },
  { id: 'bar_stool_3', x: 2.5, z: -1.66 },
];

export function listBarStools(layout) {
  const fromLayout = (layout?.colliders || [])
    .filter((c) => c && String(c.id || '').startsWith('bar_stool_') && c.type === 'circle')
    .map((c) => ({ id: c.id, x: c.x, z: c.z }));
  return fromLayout.length ? fromLayout : DEFAULT_BAR_STOOLS.map((s) => ({ ...s }));
}

export function createBarStoolSeats(layout) {
  return listBarStools(layout).map((stool, idx) => ({
    id: stool.id,
    kind: 'bar_stool',
    label: `Sit on Bar Stool #${idx + 1}`,
    boothId: null,
    isHeroPhoto: false,
    pos: [stool.x, BAR_STOOL_SEAT_Y, stool.z],
    hipsY: BAR_STOOL_HIPS_Y,
    yaw: 0, // face the bar (-Z)
    standPos: [stool.x, 0, stool.z + 0.58],
    standYaw: 0,
    interactPos: [stool.x, 0.9, stool.z + 0.18],
    radius: 0.95,
  }));
}

export function nearestBarStool(playerPos, seats) {
  if (!playerPos || !seats?.length) return null;
  let best = null;
  let bestDist = Infinity;
  for (const seat of seats) {
    const d = Math.hypot(playerPos.x - seat.pos[0], playerPos.z - seat.pos[2]);
    if (d < bestDist) {
      best = seat;
      bestDist = d;
    }
  }
  return best ? { seat: best, dist: bestDist } : null;
}

export function isInBarZone(playerPos) {
  if (!playerPos) return false;
  return (
    playerPos.x >= -4.5 &&
    playerPos.x <= 3.5 &&
    playerPos.z >= -2.4 &&
    playerPos.z <= -0.85
  );
}

export function clampToBarTop(pos) {
  pos.x = Math.min(BAR_TOP.maxX, Math.max(BAR_TOP.minX, pos.x));
  pos.z = Math.min(BAR_TOP.maxZ, Math.max(BAR_TOP.minZ, pos.z));
  return pos;
}

export function barDanceStartPos(playerPos) {
  const x = playerPos?.x ?? -0.5;
  const z = (BAR_TOP.minZ + BAR_TOP.maxZ) * 0.5;
  return {
    x: Math.min(BAR_TOP.maxX, Math.max(BAR_TOP.minX, x)),
    z,
  };
}

export function getPlayerLookTargetY({ isCrawling = false, seatedSeat = null, dancingOnBar = false } = {}) {
  if (isCrawling) return 0.52;
  if (seatedSeat) return 1.18;
  return dancingOnBar ? 1.56 + BAR_TOP_Y : 1.56;
}

export function buildBarStools(layout) {
  const seats = createBarStoolSeats(layout);
  const seatMap = new Map(seats.map((s) => [s.id, s]));
  const interactables = seats.map((s) => ({
    id: `seat_${s.id}`,
    type: 'seat',
    seatId: s.id,
    label: s.label,
    pos: [...s.interactPos],
    radius: s.radius,
  }));

  return {
    seats,
    interactables,
    getSeat(seatId) {
      return seatMap.get(seatId) || null;
    },
  };
}
