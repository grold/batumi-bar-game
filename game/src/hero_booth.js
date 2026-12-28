// Hero Booth #2 sits on the tasting-flight table. Seat markers live in the aisle
// where Valeko actually stands, so a closest-distance prompt always prefers Sit
// and the flight drinks / Alexey actions never appear.

export const HERO_BOOTH_ID = 'booth_1';
export const HERO_PHOTO_SEAT_ID = 'booth_1_hero';
export const HERO_SIDE_SEAT_ID = 'booth_1_side';
export const ALEXEY_TALK_RADIUS = 2.15;
// Photo seat sits on the back cushion (~2.18 m from Alexey's home spot).
export const ALEXEY_SEATED_TALK_RADIUS = 2.8;

export function alexeyTalkRadius(seatedSeat) {
  return seatedSeat?.boothId === HERO_BOOTH_ID ? ALEXEY_SEATED_TALK_RADIUS : ALEXEY_TALK_RADIUS;
}

export function getFlightInteractable(layout) {
  return (
    (layout?.interactables || []).find(
      (item) => item && (item.id === 'flight_table' || item.type === 'flight_table')
    ) || null
  );
}

export function distToInteractable(playerPos, item) {
  if (!playerPos || !item?.pos) return Infinity;
  const x = Array.isArray(item.pos) ? item.pos[0] : item.pos.x;
  const z = Array.isArray(item.pos) ? (item.pos[2] ?? item.pos[1]) : item.pos.z;
  return Math.hypot(playerPos.x - x, playerPos.z - z);
}

export function isNearFlightTable(playerPos, layout) {
  const flight = getFlightInteractable(layout);
  if (!flight) return false;
  return distToInteractable(playerPos, flight) <= (flight.radius || 1.9);
}

export function isAlexeyNearby(playerPos, npcs, radius = ALEXEY_TALK_RADIUS) {
  const alexey = (npcs || []).find((npc) => npc?.id === 'npc_buddy');
  if (!alexey?.pos || !playerPos) return false;
  return Math.hypot(playerPos.x - alexey.pos.x, playerPos.z - alexey.pos.z) <= radius;
}

export function shouldOfferHeroBoothPrompt({ playerPos, layout, seatedSeat } = {}) {
  if (seatedSeat?.boothId === HERO_BOOTH_ID) return true;
  return isNearFlightTable(playerPos, layout);
}

export function heroBoothPromptLabel({ seatedSeat, alexeyNearby } = {}) {
  if (seatedSeat?.boothId === HERO_BOOTH_ID) return 'Booth #2 Table';
  return alexeyNearby ? 'Booth #2 • Flight, Alexey & Seats' : 'Booth #2 • Flight & Seats';
}
