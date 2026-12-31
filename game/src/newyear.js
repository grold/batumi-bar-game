// Pure New Year fireworks scheduler for Batumi Boulevard.
// Zero DOM or Three.js so Node verify can import it directly.

export const NEW_YEAR_SEASON_START_MONTH = 12;
export const NEW_YEAR_SEASON_START_DAY = 24;
export const NEW_YEAR_SEASON_END_MONTH = 1;
export const NEW_YEAR_SEASON_END_DAY = 7;
export const FIREWORKS_PHASE_ID = 'sunrise';
export const FIREWORKS_START_DELAY_SEC = 4;
export const FIREWORKS_DURATION_SEC = 22;
export const FIREWORKS_WATCH_RESPECT = 12;
export const NEW_YEAR_TOAST = 'NEW YEAR • FIREWORKS OVER THE BLACK SEA';
export const NEW_YEAR_WATCH_TOAST = 'YOU WATCHED THE NEW YEAR FIREWORKS • +12 RESPECT';
export const NEW_YEAR_HIGHLIGHT_TOAST = 'NEW YEAR ON THE BOULEVARD • FIREWORKS AT SUNRISE';

function asDate(value) {
  if (value instanceof Date) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value);
  if (typeof value === 'string' && value.trim()) return new Date(value);
  return new Date();
}

export function isNewYearSeason(date = new Date()) {
  const d = asDate(date);
  if (Number.isNaN(d.getTime())) return false;
  const month = d.getMonth() + 1;
  const day = d.getDate();
  if (month === NEW_YEAR_SEASON_START_MONTH && day >= NEW_YEAR_SEASON_START_DAY) return true;
  if (month === NEW_YEAR_SEASON_END_MONTH && day <= NEW_YEAR_SEASON_END_DAY) return true;
  return false;
}

export function sunrisePhaseStartSec(phaseDurationSec = 108) {
  const dur = Number.isFinite(phaseDurationSec) && phaseDurationSec > 0 ? phaseDurationSec : 108;
  return dur * 4;
}

export function createNewYearShow({
  forceSeason = false,
  now = () => new Date(),
  startDelaySec = FIREWORKS_START_DELAY_SEC,
} = {}) {
  let forced = Boolean(forceSeason);
  let delaySec = Number.isFinite(startDelaySec) && startDelaySec >= 0 ? startDelaySec : FIREWORKS_START_DELAY_SEC;
  let phaseElapsed = 0;
  let showElapsed = 0;
  let started = false;
  let finished = false;
  let awarded = false;
  let highlighted = false;

  function seasonActive() {
    return forced || isNewYearSeason(now());
  }

  function snapshot() {
    return {
      season: seasonActive(),
      forced,
      started,
      finished,
      active: started && !finished,
      awarded,
      highlighted,
      showElapsed: Number(showElapsed.toFixed(3)),
    };
  }

  return {
    setForceSeason(on) {
      forced = Boolean(on);
      delaySec = forced ? 0.35 : FIREWORKS_START_DELAY_SEC;
      return snapshot();
    },
    isSeasonActive: seasonActive,
    getState: snapshot,
    reset() {
      phaseElapsed = 0;
      showElapsed = 0;
      started = false;
      finished = false;
      awarded = false;
      highlighted = false;
      return snapshot();
    },
    tick(dt, { phaseId = '', outside = false, allowPopups = false } = {}) {
      const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
      const events = [];
      const season = seasonActive();

      if (season && allowPopups && !highlighted && phaseId && phaseId !== FIREWORKS_PHASE_ID) {
        highlighted = true;
        events.push({ kind: 'newyear_highlight', label: NEW_YEAR_HIGHLIGHT_TOAST });
      }

      if (!season) {
        if (started && !finished) finished = true;
        return { ...snapshot(), events };
      }

      if (phaseId !== FIREWORKS_PHASE_ID) {
        phaseElapsed = 0;
        if (started && !finished) finished = true;
        return { ...snapshot(), events };
      }

      phaseElapsed += safeDt;
      if (!started && phaseElapsed >= delaySec) {
        started = true;
        showElapsed = 0;
        if (allowPopups) {
          events.push({ kind: 'newyear_fireworks', label: NEW_YEAR_TOAST });
        }
      }

      if (started && !finished) {
        showElapsed += safeDt;
        if (outside && !awarded) {
          awarded = true;
          events.push({
            kind: 'newyear_watch',
            label: NEW_YEAR_WATCH_TOAST,
            respect: FIREWORKS_WATCH_RESPECT,
          });
        }
        if (showElapsed >= FIREWORKS_DURATION_SEC) {
          finished = true;
        }
      }

      return { ...snapshot(), events };
    },
  };
}
