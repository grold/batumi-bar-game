// Pure spatial audio math for Pinta Bar Batumi (no DOM or Three.js dependencies).
// Verified directly in Node by game/scripts/verify.mjs.

import { computeRainAudio } from './weather.js';

export const DEFAULT_JUKEBOX_POS = { x: 5.45, z: -3.95 };
export const DEFAULT_TV_POS = { x: 3.42, z: 0.0 };
export const DEFAULT_SEA_POS = { x: 0.0, z: 24.0 };

// Matches boulevard.js threshold (pos.z > 5.55) and leaves a clean indoor buffer
// so zero sea-wave noise competes with live cliamp music inside the bar.
export const DOORWAY_Z = 5.55;
export const DOORWAY_FADE_START_Z = 4.8;
export const DOORWAY_FADE_END_Z = 9.2;

export const INDOOR_LPF_HZ = 18000;
export const OUTDOOR_LPF_HZ = 1250;

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function finiteOr(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function extractXZ(pos, fallback) {
  if (Array.isArray(pos)) {
    const x = Number(pos[0]);
    const z = Number(pos.length >= 3 ? pos[2] : pos[1]);
    return {
      x: finiteOr(x, fallback.x),
      z: finiteOr(z, fallback.z),
    };
  }
  if (pos && typeof pos === 'object') {
    return {
      x: finiteOr(Number(pos.x), fallback.x),
      z: finiteOr(Number(pos.z), fallback.z),
    };
  }
  return { x: fallback.x, z: fallback.z };
}

export function resolveJukeboxPos(layout) {
  const item = layout?.interactables?.find?.((it) => it?.id === 'jukebox' || it?.type === 'jukebox');
  return extractXZ(item?.pos, DEFAULT_JUKEBOX_POS);
}

export function detectFootstepSurface(playerPos, outside = undefined) {
  if (outside === true) return 'stone';
  if (outside === false) return 'wood';
  const z = Array.isArray(playerPos)
    ? Number(playerPos.length >= 3 ? playerPos[2] : playerPos[1])
    : Number(playerPos?.z);
  if (!Number.isFinite(z)) return 'wood';
  return z > DOORWAY_Z ? 'stone' : 'wood';
}

export function computeSeaAmbience({ playerPos, z = undefined, outside = undefined } = {}) {
  const rawZ = z !== undefined
    ? Number(z)
    : Array.isArray(playerPos)
      ? Number(playerPos.length >= 3 ? playerPos[2] : playerPos[1])
      : Number(playerPos?.z);

  if (!Number.isFinite(rawZ)) {
    return {
      seaGain: 0,
      gullGain: 0,
      facadeMuffle: 0,
      outsideFactor: 0,
    };
  }

  // Strictly 0.0 inside the main bar room (up through doorInsidePos z=4.35 and Boris z=4.4).
  if (outside === false && rawZ <= DOORWAY_FADE_START_Z) {
    return {
      seaGain: 0,
      gullGain: 0,
      facadeMuffle: 0,
      outsideFactor: 0,
    };
  }

  const outsideFactor = smoothstep(DOORWAY_FADE_START_Z, DOORWAY_FADE_END_Z, rawZ);
  // Distant gulls fade in only once stepping beyond the doorway threshold.
  const gullGain = outside === false ? 0 : smoothstep(DOORWAY_Z + 0.35, DOORWAY_FADE_END_Z + 2.0, rawZ);

  return {
    seaGain: clamp(outsideFactor, 0, 1),
    gullGain: clamp(gullGain, 0, 1),
    facadeMuffle: clamp(outsideFactor, 0, 1),
    outsideFactor: clamp(outsideFactor, 0, 1),
  };
}

export function computeSourceSpatial({
  listenerPos,
  listenerYaw = 0,
  sourcePos,
  refDist = 2.0,
  maxDist = 16.0,
  minGain = 0.0,
  maxGain = 1.0,
  rolloff = 2.2,
  panStrength = 0.75,
  panSoftDist = 1.5,
} = {}) {
  const listener = extractXZ(listenerPos, { x: 0, z: 0 });
  const source = extractXZ(sourcePos, { x: 0, z: 0 });
  const yaw = finiteOr(Number(listenerYaw), 0);

  const dx = source.x - listener.x;
  const dz = source.z - listener.z;
  const dist = Math.hypot(dx, dz);

  let norm = 1;
  if (dist > refDist) {
    const t = clamp((dist - refDist) / Math.max(0.001, maxDist - refDist), 0, 1);
    const invMin = 1 / (1 + Math.max(0.01, rolloff));
    const invCur = 1 / (1 + t * Math.max(0.01, rolloff));
    norm = clamp((invCur - invMin) / Math.max(1e-6, 1 - invMin), 0, 1);
  }

  const lo = clamp(minGain, 0, 1);
  const hi = clamp(maxGain, lo, 1);
  const gain = clamp(lo + (hi - lo) * norm, 0, 1);

  // Matches gameplay.js basis: forward = (-sin(yaw), -cos(yaw)), right = (cos(yaw), -sin(yaw)).
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const sideDot = dist > 1e-4 ? (dx * rightX + dz * rightZ) / dist : 0;
  const panWeight = clamp(dist / Math.max(0.01, panSoftDist), 0, 1);
  const pan = clamp(sideDot * clamp(panStrength, 0, 1) * panWeight, -1, 1);

  return {
    distance: dist,
    gain,
    pan: Object.is(pan, -0) ? 0 : pan,
  };
}

export function computeSpatialAudio({
  playerPos,
  playerYaw = 0,
  cameraYaw = undefined,
  outside = undefined,
  jukeboxPos = DEFAULT_JUKEBOX_POS,
  tvPos = DEFAULT_TV_POS,
  seaPos = DEFAULT_SEA_POS,
  rainIntensity = 0,
} = {}) {
  const listenerPos = extractXZ(playerPos, { x: 0, z: 0 });
  const rawYaw = cameraYaw !== undefined ? Number(cameraYaw) : Number(playerYaw);
  const listenerYaw = finiteOr(rawYaw, finiteOr(Number(playerYaw), 0));

  const sea = computeSeaAmbience({
    playerPos: listenerPos,
    outside,
  });

  const jbBase = computeSourceSpatial({
    listenerPos,
    listenerYaw,
    sourcePos: jukeboxPos,
    refDist: 2.0,
    maxDist: 16.0,
    minGain: 0.42,
    maxGain: 1.0,
    rolloff: 2.2,
    panStrength: 0.65,
    panSoftDist: 1.6,
  });
  // Gently dampen bar music as Valeko walks onto the boulevard so sea waves shine outside.
  const jukeboxGain = clamp(jbBase.gain * (1 - sea.facadeMuffle * 0.68), 0, 1);
  const jukeboxFilterHz = Math.round(
    INDOOR_LPF_HZ + (OUTDOOR_LPF_HZ - INDOOR_LPF_HZ) * sea.facadeMuffle
  );

  const tvBase = computeSourceSpatial({
    listenerPos,
    listenerYaw,
    sourcePos: tvPos,
    refDist: 1.2,
    maxDist: 9.5,
    minGain: 0.0,
    maxGain: 1.0,
    rolloff: 2.6,
    panStrength: 0.8,
    panSoftDist: 1.1,
  });
  // Bar TV murmur fades out completely once outside the bar facade.
  const tvGain = clamp(tvBase.gain * (1 - smoothstep(0.05, 0.35, sea.facadeMuffle)), 0, 1);

  const seaDir = computeSourceSpatial({
    listenerPos,
    listenerYaw,
    sourcePos: { x: listenerPos.x * 0.35 + extractXZ(seaPos, DEFAULT_SEA_POS).x * 0.65, z: extractXZ(seaPos, DEFAULT_SEA_POS).z },
    refDist: 4.0,
    maxDist: 26.0,
    minGain: 1.0,
    maxGain: 1.0,
    panStrength: 0.35,
    panSoftDist: 3.0,
  });

  const isOutside = outside !== undefined
    ? Boolean(outside)
    : Number.isFinite(Number(playerPos?.z)) && Number(playerPos.z) > DOORWAY_Z;

  const rain = Number.isFinite(Number(rainIntensity)) ? clamp(Number(rainIntensity), 0, 1) : 0;
  const rainAudio = computeRainAudio({
    rainIntensity: rain,
    outsideFactor: sea.outsideFactor,
    outside: isOutside,
  });

  return {
    jukeboxGain,
    jukeboxPan: jbBase.pan,
    jukeboxDist: jbBase.distance,
    jukeboxFilterHz,
    tvGain,
    tvPan: tvBase.pan,
    tvDist: tvBase.distance,
    seaGain: sea.seaGain,
    seaPan: seaDir.pan,
    gullGain: clamp(sea.gullGain * rainAudio.gullGainMul, 0, 1),
    rainGain: rainAudio.rainGain,
    rainIntensity: rain,
    facadeMuffle: sea.facadeMuffle,
    outsideFactor: sea.outsideFactor,
    surface: detectFootstepSurface(playerPos, outside),
    outside: isOutside,
  };
}
