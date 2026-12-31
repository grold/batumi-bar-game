// Scheduled Ali & Nino "meeting" on the Batumi waterfront.
// Zero DOM or Three.js so game/scripts/verify.mjs can unit-test the cycle.

import { TOTAL_CYCLE_DURATION_SEC } from './atmosphere.js';

export const ALI_NINO_POS = { x: -6.8, z: 24.4 };
export const ALI_NINO_VIEW_POS = { x: -7.2, z: 15.35 };
export const ALI_NINO_VIEW_RADIUS = 2.85;
export const ALI_NINO_WATCH_MAX_DIST = 18.5;
export const ALI_NINO_WATCH_MIN_Z = 12.0;
export const ALI_NINO_DEFAULT_FOV_DEG = 58;
export const ALI_NINO_DEFAULT_ASPECT = 16 / 9;
export const ALI_NINO_VIEW_MARGIN = 0.92;
export const ALI_NINO_IDLE_SEP = 1.85;
export const ALI_NINO_MEETING_OFFSET_SEC = 252; // 36s into Peak Night
export const ALI_NINO_MEETING_DURATION_SEC = 28;
export const ALI_NINO_WATCH_SEC = 7;
export const ALI_NINO_RESPECT = 12;
export const ALI_NINO_MEETING_TOAST = 'ALI & NINO ARE MEETING ON THE BOULEVARD';
export const ALI_NINO_CYCLE_SEC = TOTAL_CYCLE_DURATION_SEC;
export const ALI_NINO_FORCE_IDLE_SEC = 4;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function wrap(v, mod) {
  if (!Number.isFinite(v) || mod <= 0) return 0;
  return ((v % mod) + mod) % mod;
}

function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function nightMeta(elapsedSec) {
  const safe = Number.isFinite(elapsedSec) && elapsedSec >= 0 ? elapsedSec : 0;
  const nightIndex = Math.floor(safe / ALI_NINO_CYCLE_SEC);
  const inCycle = safe - nightIndex * ALI_NINO_CYCLE_SEC;
  return { nightIndex, inCycle, meetingKey: `night:${nightIndex}` };
}

export function meetingStageForProgress(progress) {
  const p = clamp(Number(progress) || 0, 0, 1);
  if (p < 0.28) return 'approach';
  if (p < 0.52) return 'merge';
  if (p < 0.74) return 'pass';
  return 'part';
}

function startSwappedForNight(nightIndex) {
  return nightIndex % 2 === 1;
}

function idleSwappedAt(elapsedSec) {
  const { nightIndex, inCycle } = nightMeta(elapsedSec);
  const ended = inCycle >= ALI_NINO_MEETING_OFFSET_SEC + ALI_NINO_MEETING_DURATION_SEC;
  const startSwapped = startSwappedForNight(nightIndex);
  return ended ? !startSwapped : startSwapped;
}

export function sampleAliNinoMeeting(elapsedSec, { forceElapsed = null } = {}) {
  if (Number.isFinite(forceElapsed) && forceElapsed >= 0) {
    const duration = ALI_NINO_MEETING_DURATION_SEC;
    const cycle = duration + ALI_NINO_FORCE_IDLE_SEC;
    const wrapped = wrap(forceElapsed, cycle);
    const loopIndex = Math.floor(Math.max(0, forceElapsed) / cycle);
    const startSwapped = loopIndex % 2 === 1;
    const active = wrapped < duration;
    const progress = active ? clamp(wrapped / duration, 0, 1) : 0;
    return {
      active,
      progress,
      stage: active ? meetingStageForProgress(progress) : 'idle',
      meetingKey: 'force',
      startSec: 0,
      durationSec: duration,
      elapsedInMeeting: active ? wrapped : 0,
      forced: true,
      startSwapped,
      idleSwapped: active ? startSwapped : !startSwapped,
    };
  }

  const { nightIndex, inCycle, meetingKey } = nightMeta(elapsedSec);
  const start = ALI_NINO_MEETING_OFFSET_SEC;
  const end = start + ALI_NINO_MEETING_DURATION_SEC;
  const active = inCycle >= start && inCycle < end;
  const progress = active ? clamp((inCycle - start) / ALI_NINO_MEETING_DURATION_SEC, 0, 1) : 0;
  return {
    active,
    progress,
    stage: active ? meetingStageForProgress(progress) : 'idle',
    meetingKey,
    startSec: start,
    durationSec: ALI_NINO_MEETING_DURATION_SEC,
    elapsedInMeeting: active ? inCycle - start : 0,
    forced: false,
    nightIndex,
    startSwapped: startSwappedForNight(nightIndex),
    idleSwapped: idleSwappedAt(elapsedSec),
  };
}

function idleSeparation(timeSec, swapped) {
  const sway = Math.sin((Number(timeSec) || 0) * 0.55) * 0.06;
  const sep = ALI_NINO_IDLE_SEP + sway;
  return swapped ? -sep : sep;
}

function meetingSeparation(progress, startSwapped) {
  const p = clamp(progress, 0, 1);
  const start = startSwapped ? -ALI_NINO_IDLE_SEP : ALI_NINO_IDLE_SEP;
  const merged = 0.05 * Math.sign(start || 1);
  const passed = -start;
  if (p < 0.28) return lerp(start, merged, smoothstep(p / 0.28));
  if (p < 0.52) return lerp(merged, 0, smoothstep((p - 0.28) / 0.24));
  if (p < 0.74) return lerp(0, passed, smoothstep((p - 0.52) / 0.22));
  return lerp(passed, passed, 1);
}

export function sampleAliNinoPose(elapsedSec, timeSec = 0, { forceElapsed = null } = {}) {
  const meeting = sampleAliNinoMeeting(elapsedSec, { forceElapsed });
  const sep = meeting.active
    ? meetingSeparation(meeting.progress, meeting.startSwapped)
    : idleSeparation(timeSec, meeting.idleSwapped);
  const proximity = 1 - clamp(Math.abs(sep) / ALI_NINO_IDLE_SEP, 0, 1);
  return {
    ...meeting,
    sep,
    aliX: -sep,
    ninoX: sep,
    proximity,
    haloOpacity: 0.08 + proximity * 0.42 + (meeting.stage === 'merge' ? 0.18 : 0),
    haloScaleX: 4.5 + proximity * 2.2,
    haloScaleY: 5.4 + proximity * 1.5,
  };
}

export function facingYawTowardAliNino(fromPos, target = ALI_NINO_POS) {
  const dx = target.x - fromPos.x;
  const dz = target.z - fromPos.z;
  return Math.atan2(-dx, -dz);
}

export function horizontalHalfFovRad(cameraFovDeg = ALI_NINO_DEFAULT_FOV_DEG, aspect = ALI_NINO_DEFAULT_ASPECT) {
  const vFov = ((Number.isFinite(cameraFovDeg) && cameraFovDeg > 1 ? cameraFovDeg : ALI_NINO_DEFAULT_FOV_DEG) * Math.PI) / 180;
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : ALI_NINO_DEFAULT_ASPECT;
  return Math.atan(Math.tan(vFov / 2) * safeAspect);
}

export function isAliNinoInCameraView({
  playerPos,
  cameraYaw,
  cameraFovDeg = ALI_NINO_DEFAULT_FOV_DEG,
  aspect = ALI_NINO_DEFAULT_ASPECT,
  target = ALI_NINO_POS,
} = {}) {
  if (!playerPos || !Number.isFinite(cameraYaw)) return false;
  const lookYaw = facingYawTowardAliNino(playerPos, target);
  const delta = Math.atan2(Math.sin(cameraYaw - lookYaw), Math.cos(cameraYaw - lookYaw));
  return Math.abs(delta) <= horizontalHalfFovRad(cameraFovDeg, aspect) * ALI_NINO_VIEW_MARGIN;
}

export function isFacingAliNino(pos, cameraYaw, target = ALI_NINO_POS, cameraFovDeg, aspect) {
  return isAliNinoInCameraView({
    playerPos: pos,
    cameraYaw,
    cameraFovDeg,
    aspect,
    target,
  });
}

export function isWatchingAliNino({
  playerPos,
  cameraYaw,
  cameraFovDeg = ALI_NINO_DEFAULT_FOV_DEG,
  aspect = ALI_NINO_DEFAULT_ASPECT,
  outside = false,
  phase = 'playing',
  overlayOpen = false,
} = {}) {
  if (phase !== 'playing' || overlayOpen || !outside || !playerPos) return false;
  const x = Number(playerPos.x);
  const z = Number(playerPos.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (z < ALI_NINO_WATCH_MIN_Z) return false;
  const dist = Math.hypot(x - ALI_NINO_POS.x, z - ALI_NINO_POS.z);
  if (dist > ALI_NINO_WATCH_MAX_DIST) return false;
  return isAliNinoInCameraView({ playerPos: { x, z }, cameraYaw, cameraFovDeg, aspect });
}

function emptyWatchState() {
  return {
    meetingKey: '',
    watchSec: 0,
    sawMerge: false,
    respectGranted: false,
    announcedKey: '',
    watching: false,
  };
}

export function createAliNinoWatchController() {
  let state = emptyWatchState();

  const settle = () => {
    let respectDelta = 0;
    const messages = [];
    if (
      state.meetingKey &&
      !state.respectGranted &&
      state.sawMerge &&
      state.watchSec >= ALI_NINO_WATCH_SEC
    ) {
      state.respectGranted = true;
      respectDelta = ALI_NINO_RESPECT;
      messages.push(`WATCHED ALI & NINO +${respectDelta} RESPECT`);
    }
    return { respectDelta, messages };
  };

  return {
    getState() {
      return { ...state };
    },

    reset() {
      state = emptyWatchState();
    },

    tick({ dt = 0, meeting = null, watching = false } = {}) {
      const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
      const key = String(meeting?.meetingKey || '');
      const active = Boolean(meeting?.active && key);
      let started = false;
      let respectDelta = 0;
      const messages = [];

      if (state.meetingKey && key && state.meetingKey !== key) {
        const settled = settle();
        respectDelta += settled.respectDelta;
        messages.push(...settled.messages);
        state.watchSec = 0;
        state.sawMerge = false;
        state.respectGranted = false;
        state.watching = false;
      }

      if (!active) {
        if (state.meetingKey && (!key || state.meetingKey === key)) {
          const settled = settle();
          respectDelta += settled.respectDelta;
          messages.push(...settled.messages);
        }
        if (key) state.meetingKey = key;
        state.watching = false;
        return { started, respectDelta, messages, watching: false, state: { ...state } };
      }

      if (state.meetingKey !== key) {
        state.meetingKey = key;
        state.watchSec = 0;
        state.sawMerge = false;
        state.respectGranted = false;
      }

      if (state.announcedKey !== key) {
        state.announcedKey = key;
        started = true;
      }

      state.watching = Boolean(watching);
      if (watching) {
        state.watchSec += safeDt;
        if (meeting.stage === 'merge' || meeting.stage === 'pass') {
          state.sawMerge = true;
        }
      }

      if (
        !state.respectGranted &&
        state.sawMerge &&
        state.watchSec >= ALI_NINO_WATCH_SEC &&
        (meeting.stage === 'pass' || meeting.stage === 'part' || meeting.progress >= 0.72)
      ) {
        state.respectGranted = true;
        respectDelta += ALI_NINO_RESPECT;
        messages.push(`WATCHED ALI & NINO +${ALI_NINO_RESPECT} RESPECT`);
      }

      return {
        started,
        respectDelta,
        messages,
        watching: state.watching,
        state: { ...state },
      };
    },
  };
}
