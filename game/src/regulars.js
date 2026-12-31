// Pure last-night memory for Pinta regulars. Zero DOM / Three.js.

export const NIGHT_EVENT_KEYS = ['wasted', 'brawl', 'supra', 'karaoke'];
export const NIGHT_SESSION_KEY = 'pinta_night_session_v1';

export const LAST_NIGHT_LINES = {
  npc_bartender: {
    wasted: 'You slept on the boulevard last night, Valeko. Borjomi first, stout later.',
    brawl: 'Boris still has last night\'s scrap on his mind. Keep the glass on the bar.',
    karaoke: 'Lena says the jukebox is still humming your chorus from last night.',
    supra: 'You kept the tamada horn busy last night. Tonight we pour slower.',
  },
  npc_regular: {
    wasted: 'Bro, you went full WASTED last night. Alphabet Tower looked worried.',
    brawl: 'That scrap last night? My jaw still remembers. Buy a round and we are even.',
    karaoke: 'Your karaoke last night shook the east windows. Do it again, legend.',
    supra: 'Last night\'s supra was loud. Save a toast for the regulars tonight.',
  },
  npc_jukebox: {
    wasted: 'You vanished after last call, Valeko. Chacha is waiting if you stay upright.',
    brawl: 'Boris dragged that brawl out last night. Keep your hands off my tray.',
    karaoke: 'The mic still remembers you. Want another verse, or just Chacha?',
    supra: 'Tamada Valeko! Last night\'s toasts were proper Kakheti theater.',
  },
  npc_bouncer: {
    wasted: 'You woke up on my boulevard last night. Stay under two stars tonight.',
    brawl: 'Last night you swung first. Tonight you walk straight, or you walk out.',
    karaoke: 'Keep the high notes down. Last night the whole door heard you.',
    supra: 'Supra is fine. Last night\'s shouting stays at the booth, not my door.',
  },
};

export function emptyNightEvents() {
  return { wasted: false, brawl: false, supra: false, karaoke: false };
}

export function sanitizeNightEvents(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = emptyNightEvents();
  for (const key of NIGHT_EVENT_KEYS) {
    out[key] = src[key] === true;
  }
  return out;
}

export function nightEventsHaveAny(events) {
  const clean = sanitizeNightEvents(events);
  return NIGHT_EVENT_KEYS.some((key) => clean[key]);
}

export function markNightEvent(events, key) {
  const clean = sanitizeNightEvents(events);
  if (!NIGHT_EVENT_KEYS.includes(key)) return clean;
  clean[key] = true;
  return clean;
}

export function pickLastNightEvent(events) {
  const clean = sanitizeNightEvents(events);
  if (clean.wasted) return 'wasted';
  if (clean.brawl) return 'brawl';
  if (clean.karaoke) return 'karaoke';
  if (clean.supra) return 'supra';
  return null;
}

export function greetingForRegular(npcId, lastNight, fallback) {
  const event = pickLastNightEvent(lastNight);
  if (!event) return fallback;
  return LAST_NIGHT_LINES[npcId]?.[event] || fallback;
}

export function promoteNightMemory({ lastNight, currentNight, continuingSession }) {
  const previous = sanitizeNightEvents(lastNight);
  const current = sanitizeNightEvents(currentNight);
  if (continuingSession) {
    return { lastNight: previous, currentNight: current };
  }
  return {
    lastNight: nightEventsHaveAny(current) ? current : previous,
    currentNight: emptyNightEvents(),
  };
}
