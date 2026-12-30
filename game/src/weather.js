// Pure Batumi rain weather math. Zero DOM or Three.js so Node verify can import it.

export const RAIN_FADE_SEC = 7.5;
export const RAIN_SHELTER_THRESHOLD = 0.28;
export const RAIN_WET_THRESHOLD = 0.35;
export const DRY_BENCH_HANGOVER = 32;
export const WET_BENCH_HANGOVER = 12;
export const DRY_BENCH_BUZZ = 10;
export const DRY_BENCH_STARS = 0.5;
export const RAIN_START_TOAST = 'BATUMI RAIN • THE BOULEVARD GOES WET';
export const RAIN_STOP_TOAST = 'RAIN CLEARS • SEA AIR RETURNS';
export const RAIN_GULL_GAIN_MUL = 0.38;
export const RAIN_GULL_INTERVAL_MUL = 2.15;
export const INDOOR_RAIN_PATTER_MAX = 0.055;
export const OUTDOOR_RAIN_GAIN_MAX = 0.22;

// Ground footprint of facade portico awning (boulevard DOOR_X / FACADE_Z).
export const ENTRANCE_AWNING = {
  minX: -1.54,
  maxX: 1.14,
  minZ: 5.72,
  maxZ: 6.62,
};

// Food-stand striped awning after pitch (FOOD_STAND_POS + awning box).
export const FOOD_STAND_AWNING = {
  minX: -13.33,
  maxX: -9.48,
  minZ: 6.95,
  maxZ: 8.51,
};

export const JOHNSON_SHELTER_POS = { x: 1.05, z: 6.48 };
export const DOG_SHELTER_POS = { x: -11.35, z: 8.48 };
export const DOOR_CLEAR_POS = { x: -0.2, z: 7.25 };
export const DOOR_CLEAR_RADIUS = 1.15;

export const EAST_WINDOW_RAIN = {
  x: 6.91,
  y: 2.22,
  width: 1.70,
  height: 2.04,
  centersZ: [-3.6, -1.2, 1.2, 3.6],
};

export const RAIN_VOLUME = {
  minX: -18.6,
  maxX: 18.6,
  minZ: 5.72,
  maxZ: 17.35,
  minY: 0.08,
  maxY: 7.4,
};

export const BAR_ROOF = {
  minX: -7.15,
  maxX: 7.15,
  minZ: -5.7,
  maxZ: 5.58,
};

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hash32(n) {
  let x = (Number(n) || 0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

function hexToRgb(hex) {
  const clean = String(hex || '#000000').replace(/^#/, '');
  const num = parseInt(clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean, 16);
  if (!Number.isFinite(num)) return { r: 0, g: 0, b: 0 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHex({ r, g, b }) {
  const toHex = (n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function scaleHex(hex, factor) {
  const rgb = hexToRgb(hex);
  const f = clamp(factor, 0, 1.4);
  return rgbToHex({ r: rgb.r * f, g: rgb.g * f, b: rgb.b * f });
}

function scaleRgb(rgb, factor) {
  const f = clamp(factor, 0, 1.4);
  return {
    r: Math.round(clamp((rgb?.r || 0) * f, 0, 255)),
    g: Math.round(clamp((rgb?.g || 0) * f, 0, 255)),
    b: Math.round(clamp((rgb?.b || 0) * f, 0, 255)),
  };
}

export function nightIndexForElapsed(elapsedSec, cycleDurationSec = 540) {
  const elapsed = Number.isFinite(elapsedSec) && elapsedSec > 0 ? elapsedSec : 0;
  const cycle = Number.isFinite(cycleDurationSec) && cycleDurationSec > 0 ? cycleDurationSec : 540;
  return Math.floor(elapsed / cycle);
}

export function isDryNight(nightIndex) {
  return hash32((nightIndex + 1) * 2654435761) % 3 === 2;
}

export function rainWindowForNight(nightIndex, cycleDurationSec = 540) {
  const cycle = Number.isFinite(cycleDurationSec) && cycleDurationSec > 0 ? cycleDurationSec : 540;
  if (isDryNight(nightIndex)) {
    return { dry: true, startSec: 0, endSec: 0 };
  }
  const h = hash32((nightIndex + 3) * 1597334677);
  const startFrac = 0.08 + ((h % 1000) / 1000) * 0.42;
  const durFrac = 0.16 + (((h >>> 10) % 1000) / 1000) * 0.18;
  const startSec = startFrac * cycle;
  const endSec = Math.min(cycle - 8, startSec + durFrac * cycle);
  return { dry: false, startSec, endSec };
}

export function sampleRainTarget(elapsedSec, { forceRain = null, cycleDurationSec = 540 } = {}) {
  if (forceRain === true) return 1;
  if (forceRain === false) return 0;
  const elapsed = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const cycle = Number.isFinite(cycleDurationSec) && cycleDurationSec > 0 ? cycleDurationSec : 540;
  const night = nightIndexForElapsed(elapsed, cycle);
  const window = rainWindowForNight(night, cycle);
  if (window.dry) return 0;
  const local = ((elapsed % cycle) + cycle) % cycle;
  return local >= window.startSec && local < window.endSec ? 1 : 0;
}

export function stepRainIntensity(current, target, dt, fadeSec = RAIN_FADE_SEC) {
  const cur = clamp(Number(current) || 0, 0, 1);
  const goal = clamp(Number(target) || 0, 0, 1);
  const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const fade = Number.isFinite(fadeSec) && fadeSec > 0.2 ? fadeSec : RAIN_FADE_SEC;
  const maxStep = stepDt / fade;
  if (cur < goal) return clamp(Math.min(goal, cur + maxStep), 0, 1);
  if (cur > goal) return clamp(Math.max(goal, cur - maxStep), 0, 1);
  return cur;
}

export function applyRainToAtmosphere(state, rainIntensity = 0) {
  if (!state || typeof state !== 'object') return state;
  const rain = clamp(Number(rainIntensity) || 0, 0, 1);
  if (rain <= 0) {
    return {
      ...state,
      rainIntensity: 0,
      raining: false,
    };
  }

  const dim = 1 - 0.16 * rain;
  const moonDim = 1 - 0.58 * rain;
  return {
    ...state,
    rainIntensity: rain,
    raining: rain >= RAIN_WET_THRESHOLD,
    bgHex: scaleHex(state.bgHex, dim),
    bgRgb: scaleRgb(state.bgRgb, dim),
    fogHex: scaleHex(state.fogHex, 1 - 0.08 * rain),
    fogRgb: scaleRgb(state.fogRgb, 1 - 0.08 * rain),
    skyTintHex: scaleHex(state.skyTintHex, 1 - 0.22 * rain),
    skyTintRgb: scaleRgb(state.skyTintRgb, 1 - 0.22 * rain),
    windowTintHex: scaleHex(state.windowTintHex, 1 - 0.12 * rain),
    windowTintRgb: scaleRgb(state.windowTintRgb, 1 - 0.12 * rain),
    windowEmissiveIntensity: (state.windowEmissiveIntensity || 0) * (1 - 0.16 * rain),
    hemiIntensity: Math.max(0.78, (state.hemiIntensity || 0.84) * (1 - 0.035 * rain)),
    twilightIntensity: (state.twilightIntensity || 0) * (1 - 0.14 * rain),
    moonOpacity: clamp((state.moonOpacity || 0) * moonDim, 0, 1),
    pendantFactor: state.pendantFactor,
    warmKeyIntensity: state.warmKeyIntensity,
  };
}

export function getBenchWeather(rainIntensity = 0) {
  const rain = clamp(Number(rainIntensity) || 0, 0, 1);
  const wet = rain >= RAIN_WET_THRESHOLD;
  if (!wet) {
    return {
      wet: false,
      hangoverDelta: DRY_BENCH_HANGOVER,
      buzzDelta: DRY_BENCH_BUZZ,
      starsDelta: DRY_BENCH_STARS,
      label: 'Breathe Sea Air (-Hangover)',
      toastWet: '',
      playerLineWet: '',
      playerLineDry: 'Ahhh... salty Batumi breeze cures everything!',
      playerLineClear: 'Best night view in Georgia.',
    };
  }
  return {
    wet: true,
    hangoverDelta: WET_BENCH_HANGOVER,
    buzzDelta: DRY_BENCH_BUZZ,
    starsDelta: DRY_BENCH_STARS,
    label: 'Wet Bench (-Hangover)',
    toastWet: 'WET BENCH • -12% HANGOVER',
    playerLineWet: 'The bench is soaked. The breeze still helps a little.',
    playerLineDry: 'The bench is soaked. The breeze still helps a little.',
    playerLineClear: 'Rain on the boards, sea still out there.',
  };
}

export function seaAirZoneLabel(zone, rainIntensity = 0) {
  const bench = getBenchWeather(rainIntensity);
  if (!bench.wet) return zone?.label || bench.label;
  if (zone?.label && /hangover/i.test(zone.label)) return bench.label;
  return 'Wet Bench';
}

export function computeRainAudio({
  rainIntensity = 0,
  outsideFactor = 0,
  outside = false,
} = {}) {
  const rain = clamp(Number(rainIntensity) || 0, 0, 1);
  const out = clamp(Number(outsideFactor) || 0, 0, 1);
  const outdoor = rain * lerp(0.0, OUTDOOR_RAIN_GAIN_MAX, Math.max(out, outside ? 1 : 0));
  const indoor = rain * INDOOR_RAIN_PATTER_MAX * (1 - out);
  return {
    rainGain: clamp(outdoor + indoor, 0, OUTDOOR_RAIN_GAIN_MAX),
    gullGainMul: lerp(1, RAIN_GULL_GAIN_MUL, rain),
    gullIntervalMul: lerp(1, RAIN_GULL_INTERVAL_MUL, rain),
    indoorPatter: indoor,
    outdoorRain: outdoor,
  };
}

export function isInsideBarRoof(x, z) {
  return (
    Number(x) >= BAR_ROOF.minX &&
    Number(x) <= BAR_ROOF.maxX &&
    Number(z) >= BAR_ROOF.minZ &&
    Number(z) <= BAR_ROOF.maxZ
  );
}

function isInsideFootprint(box, x, z) {
  return (
    Number(x) >= box.minX &&
    Number(x) <= box.maxX &&
    Number(z) >= box.minZ &&
    Number(z) <= box.maxZ
  );
}

export function isUnderRainShelter(x, z) {
  if (isInsideBarRoof(x, z)) return true;
  if (isInsideFootprint(ENTRANCE_AWNING, x, z)) return true;
  if (isInsideFootprint(FOOD_STAND_AWNING, x, z)) return true;
  return false;
}

export function rainDropHitsGround(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (isUnderRainShelter(x, z)) return false;
  return (
    x >= RAIN_VOLUME.minX &&
    x <= RAIN_VOLUME.maxX &&
    z >= RAIN_VOLUME.minZ &&
    z <= RAIN_VOLUME.maxZ
  );
}

export function johnsonBlocksDoor(x, z) {
  return Math.hypot((Number(x) || 0) - DOOR_CLEAR_POS.x, (Number(z) || 0) - DOOR_CLEAR_POS.z) < DOOR_CLEAR_RADIUS;
}

export function createWeatherScheduler({
  fadeSec = RAIN_FADE_SEC,
  cycleDurationSec = 540,
  forceRain = null,
} = {}) {
  let intensity = 0;
  let force = forceRain === true ? true : forceRain === false ? false : null;
  let lastRaining = false;

  return {
    getIntensity() {
      return intensity;
    },
    isRaining() {
      return intensity >= RAIN_WET_THRESHOLD;
    },
    getForceRain() {
      return force;
    },
    setForceRain(value) {
      force = value === true ? true : value === false ? false : null;
      return force;
    },
    reset() {
      intensity = 0;
      lastRaining = false;
      return intensity;
    },
    tick(dt, elapsedSec, { allowPopups = false } = {}) {
      const target = sampleRainTarget(elapsedSec, { forceRain: force, cycleDurationSec });
      intensity = stepRainIntensity(intensity, target, dt, fadeSec);
      const raining = intensity >= RAIN_WET_THRESHOLD;
      const events = [];
      if (raining !== lastRaining) {
        lastRaining = raining;
        if (allowPopups) {
          events.push({
            kind: raining ? 'rain_start' : 'rain_stop',
            label: raining ? RAIN_START_TOAST : RAIN_STOP_TOAST,
            rainIntensity: intensity,
          });
        }
      }
      return { intensity, raining, target, events };
    },
  };
}
