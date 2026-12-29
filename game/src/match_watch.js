// Dinamo Batumi bar-TV watch / root / bet logic (no DOM or Three.js).
import {
  MATCH_CYCLE_SEC,
  MATCH_DURATION_SEC,
  MATCH_PRE_KICKOFF_SEC,
  MATCH_START_OFFSET_SEC,
} from './atmosphere.js';
import { DEFAULT_TV_POS } from './spatial_audio.js';

export { DEFAULT_TV_POS };

export const MATCH_TV_INTERACT_RADIUS = 2.45;
export { MATCH_PRE_KICKOFF_SEC };
export const MATCH_BET_STAKES = [5, 10, 20];
export const MATCH_WATCH_RESPECT_FINISH = 6;
export const MATCH_TV_CROWD_RADIUS = 9.5;
export const MATCH_TV_CROWD_PULSE_SEC = 9.0;
export const MATCH_TV_GLANCE_SEC = 3.2;

export const TV_CROWD_NPC_IDS = ['npc_regular', 'npc_buddy'];
export const TV_GLANCE_NPC_IDS = ['npc_bartender', 'npc_jukebox', 'npc_bouncer'];

/** Viewing positions west of the pillar TV (screen faces −X, crowd looks east at the display). */
export const TV_CROWD_SLOTS = [
  { x: 2.65, z: -0.85 },
  { x: 2.65, z: 0.0 },
  { x: 2.65, z: 0.85 },
  { x: 2.35, z: -1.25 },
  { x: 2.35, z: 1.25 },
  { x: 2.05, z: -1.55 },
  { x: 2.05, z: 1.55 },
];

function cycleMeta(elapsedSec) {
  const safe = Number.isFinite(elapsedSec) && elapsedSec >= 0 ? elapsedSec : 0;
  const cycleIndex = Math.floor(safe / MATCH_CYCLE_SEC);
  const inCycle = safe - cycleIndex * MATCH_CYCLE_SEC;
  const fixtureIndex = cycleIndex % 3;
  return { cycleIndex, inCycle, fixtureIndex, fixtureKey: `${cycleIndex}:${fixtureIndex}` };
}

export function isMatchWatchWindow(elapsedSec) {
  const { inCycle } = cycleMeta(elapsedSec);
  return (
    inCycle >= MATCH_START_OFFSET_SEC - MATCH_PRE_KICKOFF_SEC &&
    inCycle < MATCH_START_OFFSET_SEC + MATCH_DURATION_SEC
  );
}

export function distanceToTv(pos, tvPos = DEFAULT_TV_POS) {
  if (!pos) return Infinity;
  const x = Number(pos.x);
  const z = Number(pos.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return Infinity;
  return Math.hypot(x - tvPos.x, z - tvPos.z);
}

export function isNearTv(pos, tvPos = DEFAULT_TV_POS, radius = MATCH_TV_INTERACT_RADIUS) {
  return distanceToTv(pos, tvPos) <= radius;
}

export function isMatchBettingOpen(match) {
  if (!match || typeof match !== 'object') return false;
  if (!match.live) return false;
  if (match.status === 'fulltime' || match.lastBeatKind === 'fulltime') return false;
  return true;
}

export function facingYawTowardTv(fromPos, tvPos = DEFAULT_TV_POS) {
  const dx = tvPos.x - fromPos.x;
  const dz = tvPos.z - fromPos.z;
  return Math.atan2(-dx, -dz);
}

export function pickTvCrowdSlots(npcs, tvPos = DEFAULT_TV_POS) {
  const assignments = [];
  if (!Array.isArray(npcs)) return assignments;

  const eligible = npcs
    .filter((n) => n && TV_CROWD_NPC_IDS.includes(n.id))
    .map((n) => ({
      npc: n,
      d: Math.hypot(n.pos.x - tvPos.x, n.pos.z - tvPos.z),
    }))
    .filter((row) => row.d <= MATCH_TV_CROWD_RADIUS)
  .sort((a, b) => a.d - b.d);

  for (let i = 0; i < Math.min(eligible.length, TV_CROWD_SLOTS.length); i++) {
    assignments.push({ npcId: eligible[i].npc.id, slot: TV_CROWD_SLOTS[i] });
  }
  return assignments;
}

function emptyWatchState() {
  return {
    watching: false,
    rootedSide: null, // 'home' | 'away'
    rootedFixtureKey: '',
    bet: null, // { fixtureKey, side, stake, settled }
    finishRespectGranted: false,
    finishRespectFixtureKey: '',
    watchFixtureKey: '',
    crowdPulseKey: '',
  };
}

export function createMatchWatchController() {
  let state = emptyWatchState();

  return {
    getState() {
      return {
        watching: state.watching,
        rootedSide: state.rootedSide,
        rootedFixtureKey: state.rootedFixtureKey,
        watchFixtureKey: state.watchFixtureKey,
        bet: state.bet ? { ...state.bet } : null,
        finishRespectGranted: state.finishRespectGranted,
        finishRespectFixtureKey: state.finishRespectFixtureKey,
        crowdPulseKey: state.crowdPulseKey,
      };
    },

    reset() {
      const refund = !state.bet?.settled && state.bet ? state.bet.stake : 0;
      state = emptyWatchState();
      return refund;
    },

    /** @returns stake refunded when bet was still open */
    clearForNightReset() {
      const refund = !state.bet?.settled && state.bet ? state.bet.stake : 0;
      state = emptyWatchState();
      return refund;
    },

    beginWatch(fixtureKey) {
      state.watching = true;
      state.watchFixtureKey = String(fixtureKey || '');
    },

    stopWatch() {
      state.watching = false;
    },

    setRoot(side, fixtureKey) {
      if (side !== 'home' && side !== 'away') return { ok: false, reason: 'invalid_side' };
      state.rootedSide = side;
      state.rootedFixtureKey = String(fixtureKey || '');
      state.watching = true;
      state.watchFixtureKey = String(fixtureKey || state.watchFixtureKey);
      return { ok: true };
    },

    clearRoot() {
      state.rootedSide = null;
      state.rootedFixtureKey = '';
    },

    placeBet({ side, stake, fixtureKey, cash, match = null }) {
      const bal = Number(cash);
      const amount = Number(stake);
      if (side !== 'home' && side !== 'away') return { ok: false, cash: bal, reason: 'invalid_side' };
      if (!MATCH_BET_STAKES.includes(amount)) return { ok: false, cash: bal, reason: 'invalid_stake' };
      if (!Number.isFinite(bal) || bal < amount) return { ok: false, cash: bal, reason: 'insufficient_cash' };
      if (!isMatchBettingOpen(match)) return { ok: false, cash: bal, reason: 'betting_closed' };
      const key = String(fixtureKey || '');
      if (!key) return { ok: false, cash: bal, reason: 'no_fixture' };
      if (match?.fixtureKey && String(match.fixtureKey) !== key) {
        return { ok: false, cash: bal, reason: 'fixture_mismatch' };
      }
      if (state.bet && state.bet.fixtureKey === key && !state.bet.settled) {
        return { ok: false, cash: bal, reason: 'duplicate_bet' };
      }
      if (state.bet && state.bet.fixtureKey === key && state.bet.settled) {
        return { ok: false, cash: bal, reason: 'fixture_closed' };
      }
      state.bet = { fixtureKey: key, side, stake: amount, settled: false };
      state.rootedSide = side;
      state.rootedFixtureKey = key;
      state.watching = true;
      state.watchFixtureKey = key;
      return { ok: true, cash: bal - amount, reason: 'placed' };
    },

    noteCrowdPulse(beatKey) {
      const key = String(beatKey || '');
      if (!key || key === state.crowdPulseKey) return false;
      state.crowdPulseKey = key;
      return true;
    },

    settleFullTime({ match, cash }) {
      let nextCash = Number(cash);
      let respectDelta = 0;
      const messages = [];
      const fixtureKey = String(match?.fixtureKey || '');
      const homeScore = Number(match?.homeScore);
      const awayScore = Number(match?.awayScore);
      const homeWin = homeScore > awayScore;
      const awayWin = awayScore > homeScore;
      const draw = homeScore === awayScore;

      if (state.bet && !state.bet.settled && fixtureKey && state.bet.fixtureKey === fixtureKey) {
        state.bet.settled = true;
        const won =
          (state.bet.side === 'home' && homeWin) ||
          (state.bet.side === 'away' && awayWin) ||
          (draw && state.bet.side === 'home'); // home punt on rare script draws
        if (won) {
          nextCash += state.bet.stake * 2;
          messages.push(`BET WON +${state.bet.stake * 2}₾`);
        } else {
          messages.push(`BET LOST −${state.bet.stake}₾`);
        }
      }

      if (
        state.watching &&
        fixtureKey &&
        state.watchFixtureKey === fixtureKey &&
        state.finishRespectFixtureKey !== fixtureKey
      ) {
        state.finishRespectGranted = true;
        state.finishRespectFixtureKey = fixtureKey;
        respectDelta = MATCH_WATCH_RESPECT_FINISH;
        messages.push(`WATCHED THE FINISH +${respectDelta} RESPECT`);
      }

      if (fixtureKey && state.rootedFixtureKey === fixtureKey) {
        // Keep rooting visible briefly; cleared on next fixture pre-kickoff via syncFixture.
      }

      return { cash: nextCash, respectDelta, messages };
    },

    syncFixture(fixtureKey) {
      const key = String(fixtureKey || '');
      if (!key) return;
      if (state.rootedFixtureKey && state.rootedFixtureKey !== key) {
        state.rootedSide = null;
        state.rootedFixtureKey = '';
      }
      if (state.finishRespectFixtureKey && state.finishRespectFixtureKey !== key) {
        state.finishRespectGranted = false;
        state.finishRespectFixtureKey = '';
      }
      if (state.watchFixtureKey && state.watchFixtureKey !== key && !state.watching) {
        state.watchFixtureKey = '';
      }
      if (state.bet && state.bet.fixtureKey !== key && state.bet.settled) {
        state.bet = null;
      }
    },
  };
}

export function classifyGoalReaction(rootedSide, beatKind) {
  if (!rootedSide || (beatKind !== 'goal' && beatKind !== 'opponent_goal' && beatKind !== 'save')) {
    return 'neutral';
  }
  if (beatKind === 'save') return rootedSide === 'home' ? 'cheer' : 'groan';
  if (beatKind === 'goal') return rootedSide === 'home' ? 'cheer' : 'groan';
  if (beatKind === 'opponent_goal') return rootedSide === 'away' ? 'cheer' : 'groan';
  return 'neutral';
}