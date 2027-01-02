import * as THREE from 'three';
import {
  createAtmosphereScheduler,
  getEffectiveDrinkPrice,
  shouldEmitEventPopup,
} from './atmosphere.js';
import {
  MATCH_BET_STAKES,
  MATCH_TV_CROWD_PULSE_SEC,
  MATCH_TV_GLANCE_SEC,
  MATCH_TV_INTERACT_RADIUS,
  TV_CROWD_NPC_IDS,
  TV_GLANCE_NPC_IDS,
  classifyGoalReaction,
  createMatchWatchController,
  distanceToTv,
  facingYawTowardTv,
  isMatchBettingOpen,
  isNearTv,
  pickTvCrowdSlots,
} from './match_watch.js';
import {
  BEER_MENU,
  GAME_TUNING,
  JUKEBOX_TRACKS,
  NPC_LINES,
  NPC_PATROLS,
  PUNCH_REACTIONS,
  SLURRED_TOASTS,
  SOBER_TOASTS,
  WINE_MENU,
  WINE_TOASTS,
  findDrink,
} from './config.js';
import {
  applyNpcHeadLookAt,
  createBeerInstance,
  restoreNpcHeadLookAt,
  updateFallbackPose,
} from './assets.js';
import { applyRagdollPose, resetRagdollPose } from './boulevard.js';
import {
  ALPHABET_TOWER_POS,
  DOG_FEED_COST,
  DOG_INTERACT_RADIUS,
  FOOD_STAND_POS,
  JOHNSON_INTERACT_RADIUS,
  JOHNSON_TIP_COST,
  STREET_BOUNDS,
  STREET_FOOD_MENU,
  applyDogInteraction,
  applyJohnsonInteraction,
  applyStreetFoodOrder,
  nextJohnsonLine,
} from './boulevard_street.js';
import { getBenchWeather, seaAirZoneLabel } from './weather.js';
import { ATM_START_BALANCE, ATM_WITHDRAWALS, applyAtmWithdraw } from './atm.js';
import {
  HERO_BOOTH_ID,
  HERO_PHOTO_SEAT_ID,
  HERO_SIDE_SEAT_ID,
  alexeyTalkRadius,
  heroBoothPromptLabel,
  isAlexeyNearby,
  shouldOfferHeroBoothPrompt,
} from './hero_booth.js';
import {
  BAR_TOP_Y,
  barDanceStartPos,
  clampToBarTop,
  getPlayerLookTargetY,
  isInBarZone,
  nearestBarStool,
} from './bar_stools.js';
import {
  DEFAULT_TV_POS,
  detectFootstepSurface,
  resolveJukeboxPos,
} from './spatial_audio.js';
import {
  DUEL_BET_PRESETS,
  DUEL_GAME_LIST,
  QUICK_EMOTES,
  computeDuelPayout,
  getDuelGame,
  getQuickEmote,
  validateDuelBet,
} from './mp_social.js';
import {
  BOOTH1_ID,
  BOOTH3_ID,
  BOOTH3_STAND,
  HOUSE_SPECIALS,
  NAPKIN_NOTE,
  isSideBooth,
  nextCoasterLine,
  parkHeldDrink,
  takeParkedDrink,
  tickBoothTables,
} from './booth_tables.js';
import {
  COASTER_WAGER,
  HIGHTOP_TABLE_IDS,
  HIGHTOP_TOP_Y,
  SNACK_BUZZ_DELTA,
  SNACK_HP_DELTA,
  claimHighTopSnack,
  claimHighTopToast,
  clearHighTopClearedFlag,
  findNearbyHighTopRegulars,
  getHighTopEntry,
  getHighTopPromptLabel,
  parkHighTopDrink,
  resolveCoasterFlick,
  swapHighTopDrink,
  takeHighTopDrink,
  tickHighTopTables,
} from './hightop_tables.js';
import { pickCrowdLine } from './karaoke.js';
import {
  SUPRA_COST,
  SUPRA_GATHER_LINES,
  SUPRA_TABLES,
  SUPRA_TOASTS,
  advanceSupraToast,
  cancelSupraState,
  getSupraGatherSlots,
  getSupraTableCenter,
  isSupraBooth,
  startSupra,
} from './supra.js';
import {
  getCosmeticDef,
  loadProgression,
  purchaseCosmetic,
  recordMiniGameScore,
  sanitizePlayerName,
  saveProgression,
  syncCosmeticUnlocks,
  toggleCosmetic as toggleCosmeticState,
} from './progression.js';

function angleLerp(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export class GameSimulation {
  constructor({
    layout,
    player,
    npcs,
    sound,
    hud,
    camera,
    barProps = null,
    karaokeProp = null,
    karaoke = null,
    atm = null,
    boulevard = null,
    minigames = null,
    npcProps = null,
    boothSeating = null,
    barStools = null,
    boothTables = null,
    highTopTables = null,
    supraProps = null,
    supraOverlay = null,
    brawl = null,
    mediaScreens = null,
    multiplayer = null,
    touch = null,
    partyFx = null,
    photoBooth = null,
    progression = null,
    cosmetics = null,
  }) {
    this.layout = layout;
    this.player = player; // { root, handSocket, height, anim, isFallback, modelOffset }
    this.npcs = npcs; // array of { id, name, role, pos: Vector3, homePos: Vector3, yaw, homeYaw, actor, bubbleCooldown, talkingTimer }
    this.barProps = barProps;
    this.karaokeProp = karaokeProp;
    this.karaoke = karaoke;
    this.atm = atm;
    this.boulevard = boulevard;
    this.minigames = minigames;
    this.npcProps = npcProps;
    this.boothSeating = boothSeating;
    this.barStools = barStools;
    this.boothTables = boothTables;
    this.highTopTables = highTopTables;
    this.supraProps = supraProps;
    this.supraOverlay = supraOverlay;
    this.activeSupra = null;
    this.brawl = brawl;
    this.mediaScreens = mediaScreens;
    this.multiplayer = multiplayer;
    this.touch = touch;
    this.partyFx = partyFx;
    this.photoBooth = photoBooth;
    this.atmosphereScheduler = createAtmosphereScheduler();
    this.atmosphereState = this.atmosphereScheduler.getState();
    this.matchWatch = createMatchWatchController();
    this._lastMatchBeatKey = '';
    this.progression = progression || loadProgression();
    this.cosmetics = cosmetics;
    this.cosmetics?.applyEquipped(this.progression.equippedCosmetics);
    this.seatedSeat = null;
    this.dancingOnBar = false;
    this.barDanceHeatToast = false;
    this.lastAnimName = 'Idle';
    this.wastingKind = 'wasted';
    this.koBy = '';
    this.vDownTime = 0;
    this.vHoldTimer = null;
    this.vDidBlock = false;
    for (const npc of this.npcs) {
      if (npc.patrolIndex === undefined) npc.patrolIndex = 0;
      if (npc.patrolPause === undefined) npc.patrolPause = 0.8 + Math.random() * 2.2;
      npc.knockVel = new THREE.Vector2(0, 0);
      npc.recoilTimer = 0;
      npc.angryTimer = 0;
      npc.counterTimer = 0;
    }
    this.sound = sound;
    this.hud = hud;
    this.camera = camera;

    this.keys = new Set();
    this.phase = 'title'; // 'title' | 'playing' | 'menu' | 'paused' | 'wasted' | 'busted'
    this.time = 0;

    // Player runtime state
    this.playerPos = new THREE.Vector3(...layout.spawn.pos);
    this.playerYaw = layout.spawn.yaw || 0;
    this.cameraYaw = layout.spawn.yaw || 0;
    this.cameraPitch = 0.13; // cozy indoor over-shoulder angle beneath pendant lamps
    this.titleOrbitAngle = 0.35;

    this.cash = this.progression.cash;
    this.bankBalance = ATM_START_BALANCE;
    this.respect = this.progression.respect;
    this.buzz = 0; // 0..100
    this.hangover = 0; // 0..100 (after waking up on Batumi Boulevard!)
    this.wastingTimer = 0;
    this.heat = 0; // 0..5.0 (Wanted/Trouble stars)
    this.peakStars = 0;
    this.pintsOrdered = 0;
    this.legendReached = this.respect >= GAME_TUNING.legendRespect;
    this.lastCoolTime = 0;
    this._lastSavedCash = Math.round(this.cash);
    this._lastSavedRespect = Math.round(this.respect);

    // Held beer state
    this.heldDrink = null; // { id, name, sipsLeft, maxSips, buzzPerSip, respectPerSip, liquidColor, starsDelta, isWater, instance }
    this.drinkTimer = 0; // >0 during sip animation
    this.waveTimer = 0;
    this.emoteDanceTimer = 0;
    this.activeDuel = null;
    this.pendingInvite = null;
    this.punchTimer = 0;
    this.punchCooldown = 0;
    this.punchHitPending = false;
    this.hitStopTimer = 0;
    this.cameraShake = 0;
    this.stepTimer = 0;
    this.burpTimer = 11;
    this.stumblePhase = Math.random() * 10;
    this.isCrawling = false;
    this.crawlPoseBlend = 0;

    // Bouncer AI & bar-round party
    this.bouncerChasing = false;
    this.bouncerWarnCooldown = 0;
    this.partyTimer = 0;
    this.bouncer = this.npcs.find((n) => n.id === 'npc_bouncer') || null;
    this.bartender = this.npcs.find((n) => n.id === 'npc_bartender') || null;

    // Speech bubbles
    this.bubbles = [];
    this.nextBubbleId = 1;
    this.activePrompt = null;
    this.focusOverride = null; // temporary camera focus target (e.g. flight inspection)
    this.bumpCooldown = new Map();

    // Pointer camera drag / lock state
    this.isDragging = false;
    this.lastPointerX = 0;
    this.lastPointerY = 0;

    this._syncTransforms(0);
    this.hud.setPhase('title');
  }

  getTracks() {
    return JUKEBOX_TRACKS;
  }

  // Expose minimal read-only state for testing & verification
  getSnapshot() {
    const bs = this.brawl ? this.brawl.getState() : null;
    return {
      phase: this.phase,
      cash: this.cash,
      bankBalance: this.bankBalance,
      respect: Math.round(this.respect),
      highScores: { ...this.progression.highScores },
      unlockedCosmetics: [...this.progression.unlockedCosmetics],
      equippedCosmetics: [...this.progression.equippedCosmetics],
      cosmetics: this.cosmetics ? this.cosmetics.getStatus() : null,
      playerName: this.progression.name,
      buzz: Number(this.buzz.toFixed(1)),
      hangover: Number(this.hangover.toFixed(1)),
      hp: Math.round(bs ? bs.health : 100),
      maxHp: bs ? bs.maxHealth : 100,
      blocking: Boolean(bs?.blocking),
      dodging: Boolean(bs?.dodging),
      activeFighters: bs ? bs.activeFighters : [],
      seated: Boolean(this.seatedSeat),
      seatedId: this.seatedSeat ? this.seatedSeat.id : null,
      dancingOnBar: Boolean(this.dancingOnBar),
      supraActive: Boolean(this.activeSupra?.state?.active || this.supraOverlay?.isOpen()),
      boothTable: this.boothTables
        ? {
            leftoverPresent: Boolean(this.boothTables.state.leftoverPresent),
            parkedDrink: Boolean(this.boothTables.state.parkedDrink),
            reservedSeat: Boolean(this.boothTables.state.reservedSeat),
            quietSitRewarded: Boolean(this.boothTables.state.quietSitRewarded),
          }
        : null,
      highTopTables: this.highTopTables
        ? {
            snackCooldown: Number((this.highTopTables.state.snackCooldown || 0).toFixed(1)),
            parked: Object.fromEntries(
              HIGHTOP_TABLE_IDS.map((id) => {
                const entry = getHighTopEntry(this.highTopTables.state, id);
                return [id, entry?.parkedDrink ? { id: entry.parkedDrink.id, sipsLeft: entry.parkedDrink.sipsLeft } : null];
              })
            ),
            cleared: HIGHTOP_TABLE_IDS.filter((id) => Boolean(getHighTopEntry(this.highTopTables.state, id)?.parkedCleared)),
          }
        : null,
      mpPlayers: this.multiplayer ? this.multiplayer.getRemotePlayers().length : 0,
      outside: this.boulevard ? this.boulevard.isOutside(this.playerPos) : false,
      atmosphere: this.atmosphereState
        ? {
            phaseId: this.atmosphereState.phaseId,
            phaseLabel: this.atmosphereState.phaseLabel,
            elapsedSec: Number(this.atmosphereState.elapsedSec.toFixed(1)),
            happyHourActive: this.atmosphereState.happyHourActive,
            drinkDiscount: this.atmosphereState.drinkDiscount,
            matchLive: Boolean(this.atmosphereState.match?.live),
            matchScore: this.atmosphereState.match?.live
              ? `${this.atmosphereState.match.homeScore}-${this.atmosphereState.match.awayScore}`
              : null,
            rainIntensity: Number((this.atmosphereState.rainIntensity || 0).toFixed(3)),
            raining: Boolean(this.atmosphereState.raining),
          }
        : null,
      matchWatch: (() => {
        const mw = this.matchWatch?.getState?.() || {};
        const crowd = this.npcs.filter((n) => (n.tvCrowdTimer || 0) > 0).length;
        return {
          watching: Boolean(mw.watching),
          rootedSide: mw.rootedSide || null,
          betStake: mw.bet && !mw.bet.settled ? mw.bet.stake : 0,
          betSide: mw.bet && !mw.bet.settled ? mw.bet.side : null,
          betSettled: Boolean(mw.bet?.settled),
          crowd,
          nearTv: isNearTv(this.playerPos),
          windowOpen: Boolean(this.atmosphereState?.match?.watchWindow),
        };
      })(),
      dogPos: this.boulevard
        ? (() => {
            const d = this.boulevard.getDogState();
            return {
              x: Number(d.x.toFixed(2)),
              z: Number(d.z.toFixed(2)),
              mood: d.mood,
              petCount: d.petCount || 0,
              fedCount: d.fedCount || 0,
            };
          })()
        : null,
      johnsonPos: this.boulevard?.getJohnsonState
        ? (() => {
            const j = this.boulevard.getJohnsonState();
            return {
              x: Number(j.x.toFixed(2)),
              z: Number(j.z.toFixed(2)),
              mood: j.mood,
              chatCount: j.chatCount || 0,
              photoCount: j.photoCount || 0,
              tipCount: j.tipCount || 0,
            };
          })()
        : null,
      partyActive: this.partyTimer > 0,
      partyDancing: Boolean(this.partyFx?.getState?.().dancing),
      partyShots: this.partyFx ? this.partyFx.getState().activeShots : [],
      photoMode: Boolean(this.partyFx?.isPhotoMode?.()),
      photoSave: this.photoBooth?.getState() || null,
      heat: Number(this.heat.toFixed(2)),
      stars: Math.floor(this.heat),
      pintsOrdered: this.pintsOrdered,
      legendReached: this.legendReached,
      bouncerChasing: this.bouncerChasing,
      karaokeActive: Boolean(this.karaoke?.isOpen()),
      track: JUKEBOX_TRACKS[this.sound.trackIndex].name,
      heldDrink: this.heldDrink
        ? {
            id: this.heldDrink.id,
            name: this.heldDrink.name,
            sipsLeft: this.heldDrink.sipsLeft,
            maxSips: this.heldDrink.maxSips,
          }
        : null,
      playerPos: { x: Number(this.playerPos.x.toFixed(2)), z: Number(this.playerPos.z.toFixed(2)) },
      playerYaw: Number(this.playerYaw.toFixed(2)),
      cameraYaw: Number(this.cameraYaw.toFixed(2)),
      activePrompt: this.activePrompt ? this.activePrompt.id : null,
      bouncerPos: this.bouncer
        ? { x: Number(this.bouncer.pos.x.toFixed(2)), z: Number(this.bouncer.pos.z.toFixed(2)) }
        : null,
      npcs: this.npcs.map((n) => ({
        id: n.id,
        name: n.name,
        x: Number(n.pos.x.toFixed(2)),
        z: Number(n.pos.z.toFixed(2)),
      })),
    };
  }

  startGame() {
    this.sound.unlock();
    this.sound.playUiTick();
    this.phase = 'playing';
    this.hud.setPhase('playing');
    this.hud.pushToast('გაუმარჯოს! WELCOME TO BATUMI', 'default', 2.8);
    if (this.bartender) {
      this.spawnBubble(this.bartender, "Mikhail 'grold'", NPC_LINES.npc_bartender.greeting, 'npc', 4.0);
    }
  }

  restartGame() {
    this.sound.unlock();
    this.sound.restoreMusic();
    this.clearHeldDrink();
    this.playerPos.set(...this.layout.spawn.pos);
    this.playerYaw = this.layout.spawn.yaw || 0;
    this.cameraYaw = this.layout.spawn.yaw || 0;
    this.cameraPitch = 0.13;
    this.cash = this.progression.cash;
    this.bankBalance = ATM_START_BALANCE;
    this.respect = this.progression.respect;
    this.buzz = 0;
    this.hangover = 0;
    this.wastingTimer = 0;
    this.heat = 0;
    this.isCrawling = false;
    this.crawlPoseBlend = 0;
    this.standUp(true);
    this.karaoke?.close();
    this.karaokeProp?.reset?.();
    this._cancelSupra('restart', true);
    this.boothTables?.reset();
    this.highTopTables?.reset();
    this.brawl?.reset();
    this.wastingKind = 'wasted';
    this.koBy = '';
    resetRagdollPose(this.player);
    this.peakStars = 0;
    this.pintsOrdered = 0;
    this.legendReached = this.respect >= GAME_TUNING.legendRespect;
    this.cosmetics?.applyEquipped(this.progression.equippedCosmetics);
    this._syncProgression(true);
    this.drinkTimer = 0;
    this.waveTimer = 0;
    this.emoteDanceTimer = 0;
    if (this.activeDuel?.duelId) {
      this.multiplayer?.sendDuelCancel(this.activeDuel.duelId);
    }
    this.activeDuel = null;
    this.pendingInvite = null;
    this.hud.hideDuelBanner?.();
    this.hud.closeEmoteWheel?.();
    this.punchTimer = 0;
    this.punchCooldown = 0;
    this.punchHitPending = false;
    this.hitStopTimer = 0;
    this.cameraShake = 0;
    for (const npc of this.npcs) {
      if (npc.knockVel) npc.knockVel.set(0, 0);
      npc.recoilTimer = 0;
      npc.angryTimer = 0;
      npc.counterTimer = 0;
      npc.partyTimer = 0;
      npc.partyPhase = null;
      npc.partySlot = null;
      npc.supraSlot = null;
      npc.supraBoothId = null;
      npc.supraPhase = null;
      npc.supraElapsed = 0;
    }
    this.partyTimer = 0;
    this.partyFx?.reset({ clearPhoto: true });
    this.hud.setPhotoMode(false);
    this.photoBooth?.clearWall();
    this.bouncerChasing = false;
    this.focusOverride = null;
    this.atmosphereState = this.atmosphereScheduler.reset();
    this.boulevard?.reset?.();
    this._refundAndClearMatchWatch();
    this.bubbles = [];
    this.bumpCooldown.clear();
    this.hud.clearToasts();

    for (const npc of this.npcs) {
      npc.pos.copy(npc.homePos);
      npc.yaw = npc.homeYaw;
      npc.talkingTimer = 0;
    }

    this.phase = 'playing';
    this.hud.setPhase('playing');
    this.hud.pushToast('FRESH TAB • ROUND TWO', 'success', 2.4);
  }

  setPhotoMode(active) {
    if (!this.partyFx) {
      this.hud.setPhotoMode(false);
      return false;
    }
    const next = Boolean(active) && this.phase === 'playing';
    const result = this.partyFx.setPhotoMode(next);
    this.hud.setPhotoMode(result);
    return result;
  }

  togglePhotoMode() {
    if (this.phase !== 'playing') return false;
    return this.setPhotoMode(!this.partyFx?.isPhotoMode?.());
  }

  _isOverlayGameOpen() {
    return Boolean(this.minigames?.isOpen() || this.karaoke?.isOpen() || this.supraOverlay?.isOpen());
  }

  _canUsePhotoActions() {
    return this.phase === 'playing' && Boolean(this.partyFx?.isPhotoMode?.()) && !this._isOverlayGameOpen();
  }

  savePhoto() {
    return this._canUsePhotoActions() && Boolean(this.photoBooth?.save());
  }

  pinPhoto() {
    return this._canUsePhotoActions() && Boolean(this.photoBooth?.pin());
  }

  _handlePhotoKey(e) {
    if (!this._canUsePhotoActions()) return false;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      // A keyboard-focused chip already turns Enter into its own click.
      if (e.target?.closest?.('button')) return true;
      e.preventDefault();
      if (!e.repeat) this.savePhoto();
      return true;
    }
    if (e.code === 'KeyT') {
      if (!e.repeat) this.pinPhoto();
      return true;
    }
    return false;
  }

  pauseGame() {
    if (this.phase !== 'playing') return;
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.setPhotoMode(false);
    this.karaoke?.close();
    this.keys.clear();
    this.setBlocking(false);
    this.phase = 'paused';
    this.hud.setPhase('paused', {
      cash: this.cash,
      respect: Math.round(this.respect),
      buzz: this.buzz,
      starsInt: Math.floor(this.heat),
    });
  }

  togglePause() {
    if (this.phase === 'playing') this.pauseGame();
    else if (this.phase === 'paused') this.resumeGame();
  }

  sitInSeat(seat) {
    if (!seat) return;
    this.setBlocking(false);
    this.keys.clear();
    this.isCrawling = false;
    this.crawlPoseBlend = 0;
    this.dancingOnBar = false;
    this.seatedSeat = seat;
    this.playerPos.set(seat.pos[0], 0, seat.pos[2]);
    this.playerYaw = seat.yaw;
    const stool = seat.kind === 'bar_stool';
    this.hud.pushToast(
      seat.isHeroPhoto
        ? 'HERO BOOTH #2 • გაუმარჯოს!'
        : stool
          ? 'BAR STOOL • [E] ORDER / DANCE, [F] DRINK'
          : isSideBooth(seat.boothId)
            ? 'SEATED • [E] TABLE, [F] DRINK'
            : 'SEATED • [E] STAND, [F] DRINK',
      'default',
      2.4
    );
    this.sound.playUiTick();
  }

  standUp(silent = false) {
    if (this.dancingOnBar) {
      this.hopDownFromBar(silent);
      return;
    }
    if (!this.seatedSeat) return;
    const seat = this.seatedSeat;
    this.seatedSeat = null;
    this.boothSeating?.clearSeatedPose(this.player);
    this.playerPos.set(seat.standPos[0], 0, seat.standPos[2]);
    this.playerYaw = Number.isFinite(seat.standYaw) ? seat.standYaw : Math.PI * 0.5;
    if (!silent) {
      this.sound.playUiTick();
      this.hud.pushToast('STOOD UP', 'default', 1.4);
    }
  }

  startBarDance() {
    if (this.seatedSeat) this.standUp(true);
    this.setBlocking(false);
    this.keys.clear();
    this.isCrawling = false;
    this.crawlPoseBlend = 0;
    this.dancingOnBar = true;
    this.barDanceHeatToast = false;
    const start = barDanceStartPos(this.playerPos);
    this.playerPos.set(start.x, 0, start.z);
    this.playerYaw = 0;
    this.sound.playCheers();
    this.hud.pushToast('DANCING ON THE BAR • [E] HOP DOWN', 'legend', 2.6);
    this.spawnPlayerBubble('OPA! Batumi bar dance!', 2.4);
  }

  hopDownFromBar(silent = false) {
    if (!this.dancingOnBar) return;
    this.dancingOnBar = false;
    this.boothSeating?.clearSeatedPose(this.player);
    this.playerPos.z = Math.min(-1.15, this.playerPos.z + 1.15);
    this.playerYaw = 0;
    if (!silent) {
      this.sound.playUiTick();
      this.hud.pushToast('HOPPED OFF THE BAR', 'default', 1.6);
    }
  }

  _getSeat(seatId) {
    return this.boothSeating?.getSeat(seatId) || this.barStools?.getSeat(seatId) || null;
  }

  _getCombinedMoveInput() {
    let inFwd = 0;
    let inRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inFwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inFwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inRight -= 1;
    let touchSprint = false;
    if (this.touch) {
      const mv = this.touch.getMoveVector();
      inFwd += mv.y || 0;
      inRight += mv.x || 0;
      touchSprint = Boolean(mv.sprint);
    }
    const mag = Math.hypot(inFwd, inRight);
    if (mag > 1) {
      inFwd /= mag;
      inRight /= mag;
    }
    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || touchSprint;
    return { inFwd, inRight, moving: mag > 0.05, sprinting };
  }

  triggerDodgeInput() {
    if (this.phase !== 'playing' || this.seatedSeat || this.dancingOnBar || this.isCrawling || !this.brawl) return;
    const { inFwd, inRight, moving } = this._getCombinedMoveInput();
    if (!moving) return;
    const fwdX = -Math.sin(this.cameraYaw);
    const fwdZ = -Math.cos(this.cameraYaw);
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);
    const dx = fwdX * inFwd + rightX * inRight;
    const dz = fwdZ * inFwd + rightZ * inRight;
    const res = this.brawl.triggerDodge(dx, dz, this.playerYaw);
    if (res?.started) {
      this.sound.playUiTick();
    }
  }

  setBlocking(active) {
    if (!this.brawl) return;
    const ok = Boolean(active) && this.phase === 'playing' && !this.seatedSeat && !this.dancingOnBar && !this.isCrawling;
    this.brawl.setBlocking(ok);
  }

  triggerQuickEmote(emoteId) {
    if (this.phase !== 'playing') return;
    const emote = getQuickEmote(emoteId);
    if (!emote) return;
    this.sound.unlock();
    if (emote.id === 'dance') {
      this.emoteDanceTimer = 2.8;
      this.waveTimer = 1.6;
      this.sound.playUiTick();
    } else if (emote.id === 'toast') {
      this.drinkTimer = 0.85;
      this.sound.playGlassClink();
    } else {
      this.waveTimer = 1.5;
      this.sound.playCheers();
    }
    this.spawnPlayerBubble(emote.bubble, 2.6, { broadcast: false });
    this.multiplayer?.sendEmote(emote.id, { x: this.playerPos.x, z: this.playerPos.z });
  }

  openDuelChallengeMenu(targetId = null) {
    if (this.phase !== 'playing' && this.phase !== 'menu') return;
    if (this.activeDuel) {
      this.hud.pushToast('FINISH OR CANCEL YOUR ACTIVE DUEL FIRST', 'warning', 2.2);
      return;
    }
    const friends = this.multiplayer?.getRemotePlayers?.() || [];
    if (!friends.length) {
      this.hud.pushToast('NO FRIENDS ONLINE TO DUEL', 'default', 2.2);
      return;
    }
    if (targetId === null && friends.length > 1) {
      this.phase = 'menu';
      this.hud.setPhase('menu');
      this.hud.openMenu({
        kicker: 'PVP DUEL • PICK OPPONENT',
        title: 'Challenge a Friend',
        quote: 'Winner takes the lari stake. Ties refund cleanly.',
        options: friends.map((f) => ({
          title: f.name,
          subtitle: 'Darts • Beer Pong • Arm-Wrestling',
          swatch: f.color,
          badge: 'PICK',
          onSelect: () => this.openDuelChallengeMenu(f.id),
        })),
        cash: this.cash,
      });
      return;
    }
    const friend = targetId !== null ? friends.find((f) => f.id === targetId) : friends[0];
    if (!friend) {
      this.hud.pushToast('PLAYER LEFT THE BAR', 'warning', 2.0);
      this.closeMenu();
      return;
    }
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.hud.openMenu({
      kicker: `PVP DUEL • VS ${friend.name.toUpperCase()}`,
      title: 'Choose a Mini-Game',
      quote: 'Both players play simultaneously. Highest score wins the pot.',
      options: DUEL_GAME_LIST.map((g) => ({
        title: g.label,
        subtitle: g.desc,
        swatch: g.id === 'darts' ? '#e05344' : g.id === 'beer_pong' ? '#ff6f5e' : '#f2be60',
        badge: 'NEXT',
        onSelect: () => this._openDuelBetMenu(friend, g.id),
      })),
      cash: this.cash,
    });
  }

  _openDuelBetMenu(friend, gameId) {
    const spec = getDuelGame(gameId);
    if (!spec) return;
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.hud.openMenu({
      kicker: `${spec.label.toUpperCase()} • VS ${friend.name.toUpperCase()}`,
      title: 'Pick Your Stake',
      quote: `${spec.desc}. Ties refund 0₾.`,
      options: DUEL_BET_PRESETS.map((bet) => {
        const check = validateDuelBet(bet, this.cash);
        return {
          title: `Bet ${bet}₾`,
          subtitle: check.ok ? `Win +${bet}₾ • Draw 0₾` : check.error,
          swatch: '#69e07c',
          badge: `${bet}₾`,
          badgeClass: 'gold',
          disabled: !check.ok,
          onSelect: () => {
            const sent = this.multiplayer?.sendDuelInvite(friend.id, spec.id, bet);
            if (sent) {
              this.hud.pushToast(`CHALLENGED ${friend.name.toUpperCase()} (${spec.label} • ${bet}₾)`, 'default', 2.4);
            } else {
              this.hud.pushToast('COULD NOT SEND DUEL INVITE', 'danger', 2.2);
            }
            this.closeMenu();
          },
        };
      }),
      cash: this.cash,
    });
  }

  acceptPendingDuel() {
    const inv = this.pendingInvite;
    if (!inv) return;
    const check = validateDuelBet(inv.bet, this.cash);
    if (!check.ok) {
      this.hud.pushToast(check.error, 'danger', 2.6);
      this.multiplayer?.sendDuelRespond(inv.duelId, false);
      this.pendingInvite = null;
      this.hud.hideDuelBanner?.();
      return;
    }
    this.pendingInvite = null;
    this.hud.hideDuelBanner?.();
    this.multiplayer?.sendDuelRespond(inv.duelId, true);
  }

  declineOrCancelDuel() {
    if (this.pendingInvite) {
      this.multiplayer?.sendDuelRespond(this.pendingInvite.duelId, false);
      this.pendingInvite = null;
      this.hud.hideDuelBanner?.();
      return;
    }
    if (this.activeDuel?.duelId) {
      this.multiplayer?.sendDuelCancel(this.activeDuel.duelId);
      this.activeDuel = null;
      this.hud.hideDuelBanner?.();
      this.hud.pushToast('DUEL CANCELLED', 'default', 1.8);
    }
  }

  _launchDuelMinigame(ev) {
    if (!this.minigames) {
      this.multiplayer?.sendDuelCancel(ev.duelId);
      return;
    }
    const myId = this.multiplayer?.id;
    const opponentId = ev.challengerId === myId ? ev.targetId : ev.challengerId;
    const opponentName = ev.challengerId === myId ? ev.targetName : ev.challengerName;
    const check = validateDuelBet(ev.bet, this.cash);
    if (!check.ok) {
      this.hud.pushToast(check.error, 'danger', 2.6);
      this.multiplayer?.sendDuelCancel(ev.duelId);
      return;
    }
    if (this.phase === 'menu') this.closeMenu();
    this.hud.closeEmoteWheel?.();
    this.activeDuel = {
      duelId: ev.duelId,
      game: ev.game,
      bet: ev.bet,
      opponentId,
      opponentName,
      phase: 'playing',
    };
    const spec = getDuelGame(ev.game);
    this.hud.hideDuelBanner?.();
    this.hud.pushToast(`DUEL ON! ${spec.label.toUpperCase()} VS ${opponentName.toUpperCase()}`, 'legend', 2.4);

    const duelOpt = { opponentName, bet: ev.bet, game: ev.game };
    let promise;
    if (ev.game === 'darts') {
      promise = this.minigames.openDarts({ cash: this.cash, bet: ev.bet, buzz: this.buzz, duel: duelOpt });
    } else if (ev.game === 'beer_pong') {
      promise = this.minigames.openBeerPong({ cash: this.cash, bet: ev.bet, buzz: this.buzz, duel: duelOpt });
    } else {
      promise = this.minigames.openArmWrestle({ opponentName, difficulty: 'medium', bet: ev.bet, buzz: this.buzz, duel: duelOpt });
    }

    promise.then((res) => {
      if (!this.activeDuel || this.activeDuel.duelId !== ev.duelId) return;
      if (!res || res.cancelled) {
        this.multiplayer?.sendDuelCancel(ev.duelId);
        this.activeDuel = null;
        this.hud.hideDuelBanner?.();
        return;
      }
      this.activeDuel.phase = 'waiting';
      this.hud.showDuelBanner({
        kicker: `PVP ${spec.label.toUpperCase()}`,
        text: `Score ${res.duelScore} sent! Waiting for ${opponentName}...`,
        showAccept: false,
        declineLabel: 'Cancel',
      });
      this.multiplayer?.sendDuelScore(ev.duelId, ev.game, res.duelScore);
    });
  }

  _spawnRemoteBubble(ev, text, duration = 3.0) {
    const rp = this.multiplayer?.getRemotePlayers().find((p) => p.id === ev.id);
    const x = rp ? rp.x : ev.x;
    const z = rp ? rp.z : ev.z;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const bid = `mp-${ev.id}`;
    const existing = this.bubbles.find((b) => b.id === bid);
    const entry = {
      id: bid,
      speaker: rp?.name || ev.name || 'Friend',
      text: String(text).slice(0, 80),
      kind: 'npc',
      x,
      y: 2.05,
      z,
      ttl: duration,
    };
    if (existing) Object.assign(existing, entry);
    else this.bubbles.push(entry);
  }

  handleRemoteEvent(ev) {
    if (!ev || !ev.kind) return;
    if (ev.kind === 'jukebox' && Number.isInteger(ev.trackIndex)) {
      this.sound.setTrack(ev.trackIndex, true);
      const label = this.sound.getTrackLabel(JUKEBOX_TRACKS);
      this.hud.pushToast(`FRIEND PLAYED: ${label.toUpperCase()}`, 'default', 2.4);
    } else if (ev.kind === 'bubble' && ev.text) {
      this._spawnRemoteBubble(ev, ev.text, 3.0);
    } else if (ev.kind === 'emote' && ev.emote) {
      const emote = getQuickEmote(ev.emote);
      if (!emote) return;
      this._spawnRemoteBubble(ev, emote.bubble, 2.8);
      if (Number.isFinite(ev.x) && Number.isFinite(ev.z) && Math.hypot(this.playerPos.x - ev.x, this.playerPos.z - ev.z) < 7.5) {
        if (emote.id === 'toast') this.sound.playGlassClink();
        else if (emote.id !== 'dance') this.sound.playCheers();
      }
    } else if (ev.kind === 'round_party') {
      const who = String(ev.name || 'Friend').slice(0, 18);
      this.sound.playCheers();
      this.hud.pushToast(`${who.toUpperCase()} BOUGHT A ROUND! PARTY!`, 'legend', 3.4);
      this._spawnRemoteBubble(ev, ev.partyKind === 'chacha' ? 'Chacha round! Gaumarjos!' : 'Round on me! Gaumarjos!', 3.2);
      this.triggerBarRoundParty(null, {}, { remote: true, partyKind: ev.partyKind || 'round' });
    } else if (ev.kind === 'duel_invite') {
      const myId = this.multiplayer?.id;
      const spec = getDuelGame(ev.game);
      if (!spec) return;
      if (ev.challengerId === myId) {
        this.activeDuel = {
          duelId: ev.duelId,
          game: ev.game,
          bet: ev.bet,
          opponentId: ev.targetId,
          opponentName: ev.targetName,
          phase: 'pending_out',
        };
        this.hud.showDuelBanner({
          kicker: `WAITING • ${spec.label.toUpperCase()}`,
          text: `Invited ${ev.targetName} for ${ev.bet}₾`,
          showAccept: false,
          declineLabel: 'Cancel',
        });
      } else if (ev.targetId === myId) {
        this.pendingInvite = ev;
        this.sound.playUiTick();
        this.hud.showDuelBanner({
          kicker: 'PVP DUEL INVITE',
          text: `${ev.challengerName} challenges you to ${spec.label} (${ev.bet}₾)`,
          showAccept: true,
          declineLabel: 'Decline',
        });
      }
    } else if (ev.kind === 'duel_start') {
      this._launchDuelMinigame(ev);
    } else if (ev.kind === 'duel_progress') {
      if (ev.submittedById !== this.multiplayer?.id) {
        this.hud.pushToast(`${String(ev.submittedByName || 'OPPONENT').toUpperCase()} FINISHED!`, 'default', 2.2);
      }
    } else if (ev.kind === 'duel_result') {
      const myId = this.multiplayer?.id;
      const spec = getDuelGame(ev.game);
      const isParticipant = ev.challengerId === myId || ev.targetId === myId;
      if (this.activeDuel?.duelId === ev.duelId) {
        this.activeDuel = null;
        this.hud.hideDuelBanner?.();
      }
      if (this.pendingInvite?.duelId === ev.duelId) {
        this.pendingInvite = null;
        this.hud.hideDuelBanner?.();
      }
      if (isParticipant) {
        const pay = computeDuelPayout({ bet: ev.bet, winnerId: ev.winnerId, playerId: myId });
        this.cash = Math.max(0, this.cash + pay.delta);
        if (pay.respectDelta) this.addRespect(pay.respectDelta);
        const oppId = ev.challengerId === myId ? ev.targetId : ev.challengerId;
        const myScore = ev.scores?.[myId] ?? '?';
        const oppScore = ev.scores?.[oppId] ?? '?';
        if (pay.outcome === 'win') {
          this.sound.playCashDing();
          this.sound.playCheers();
          this.hud.pushToast(`DUEL WIN! +${ev.bet}₾ (${myScore} vs ${oppScore})`, 'legend', 3.6);
        } else if (pay.outcome === 'draw') {
          this.sound.playCheers();
          this.hud.pushToast(`DUEL DRAW! 0₾ (${myScore} vs ${oppScore})`, 'success', 3.2);
        } else {
          this.sound.playNpcOof(0.95);
          this.hud.pushToast(`DUEL LOSS! -${ev.bet}₾ (${myScore} vs ${oppScore})`, 'danger', 3.4);
        }
      } else if (spec) {
        const msg = ev.isDraw
          ? `${ev.challengerName} & ${ev.targetName} TIED AT ${spec.label.toUpperCase()}!`
          : `${ev.winnerName} WON ${ev.bet}₾ IN ${spec.label.toUpperCase()}!`;
        this.hud.pushToast(msg, 'default', 3.2);
      }
    } else if (ev.kind === 'duel_declined' || ev.kind === 'duel_cancelled') {
      if (this.activeDuel?.duelId === ev.duelId) {
        this.activeDuel = null;
        this.hud.hideDuelBanner?.();
      }
      if (this.pendingInvite?.duelId === ev.duelId) {
        this.pendingInvite = null;
        this.hud.hideDuelBanner?.();
      }
      const msg =
        ev.kind === 'duel_declined'
          ? `${(ev.byName || 'OPPONENT').toUpperCase()} DECLINED DUEL`
          : ev.reason === 'disconnect'
            ? 'DUEL CANCELLED (PLAYER LEFT)'
            : ev.reason === 'expired'
              ? 'DUEL EXPIRED'
              : 'DUEL CANCELLED';
      this.hud.pushToast(msg, 'warning', 2.4);
    } else if (ev.kind === 'duel_error') {
      if (this.activeDuel && (ev.duelId === null || this.activeDuel.duelId === ev.duelId) && this.activeDuel.phase === 'pending_out') {
        this.activeDuel = null;
        this.hud.hideDuelBanner?.();
      }
      this.hud.pushToast(ev.error || 'DUEL FAILED', 'danger', 2.4);
    } else if (ev.kind === 'punch' && Number.isFinite(ev.x) && Number.isFinite(ev.z)) {
      const dist = Math.hypot(this.playerPos.x - ev.x, this.playerPos.z - ev.z);
      if (dist < 4.5) {
        this.brawl?.spawnImpactBurst(new THREE.Vector3(ev.x, 1.25, ev.z), 0xffa64d, 8);
        this.sound.playPunchSwing();
      }
    } else if (ev.kind === 'drink' && Number.isFinite(ev.x) && Number.isFinite(ev.z)) {
      if (Math.hypot(this.playerPos.x - ev.x, this.playerPos.z - ev.z) < 4.5) {
        this.sound.playGlassClink();
      }
    } else if (ev.kind === 'join' && ev.name) {
      this.hud.pushToast(`${String(ev.name).slice(0, 18)} JOINED THE BAR`, 'success', 2.4);
    } else if (ev.kind === 'booth_invite' && ev.name) {
      const who = String(ev.name).slice(0, 18);
      this.hud.pushToast(`${who.toUpperCase()} SAVED YOU BOOTH #3`, 'success', 2.8);
      this.spawnPlayerBubble(`${who} saved me a seat at booth three.`, 2.6);
    }
  }

  resumeGame() {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this.hud.setPhase('playing');
  }

  closeMenu() {
    if (this.phase !== 'menu') return;
    this.focusOverride = null;
    this.phase = 'playing';
    this.hud.setPhase('playing');
    this.sound.playUiTick();
  }

  toggleMute() {
    this.sound.unlock();
    const muted = this.sound.toggleMute();
    this.hud.setMuteIcon(muted);
    this.touch?.setMuted?.(muted);
    return muted;
  }

  // ---------- Input ----------
  handleKeyDown(e) {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.sound.unlock();

    if (this.hud.isVipOpen?.()) {
      if (code === 'Escape') {
        e.preventDefault();
        this.hud.closeVipPanel();
      }
      return;
    }
    if (this.minigames?.isOpen() || this.karaoke?.isOpen() || this.supraOverlay?.isOpen()) return;
    if (this.phase === 'wasting') return;

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') this.startGame();
      return;
    }

    if (this.phase === 'wasted' || this.phase === 'busted') {
      if (code === 'KeyR') this.restartGame();
      else if (this.phase === 'wasted' && (code === 'Enter' || code === 'Space')) this.wakeUpOnBoulevard();
      else if (this.phase === 'busted' && (code === 'Enter' || code === 'Space')) this.restartGame();
      return;
    }

    if (code === 'Escape') {
      if (this.hud.isEmoteWheelOpen?.()) this.hud.closeEmoteWheel();
      else if (this.phase === 'menu') this.closeMenu();
      else if (this.phase === 'playing' && this.partyFx?.isPhotoMode?.()) this.setPhotoMode(false);
      else if (this.phase === 'playing') this.pauseGame();
      else if (this.phase === 'paused') this.resumeGame();
      return;
    }

    if (this.phase === 'playing' && this.hud.isEmoteWheelOpen?.() && code.startsWith('Digit')) {
      const idx = Number(code.slice(5)) - 1;
      if (idx >= 0 && idx < QUICK_EMOTES.length) {
        this.hud.closeEmoteWheel();
        this.triggerQuickEmote(QUICK_EMOTES[idx].id);
        return;
      }
    }

    if (this.phase === 'menu') {
      if (code.startsWith('Digit')) {
        const n = Number(code.slice(5));
        if (n >= 1 && n <= 9) {
          this.hud.triggerMenuOption(n - 1);
        }
      } else if (code === 'KeyE') {
        this.closeMenu();
      }
      return;
    }

    if (this.phase !== 'playing') return;
    if (this._handlePhotoKey(e)) return;

    this.keys.add(code);

    if (code === 'KeyE' && !e.repeat) {
      this.triggerInteract();
    } else if (code === 'KeyP' && !e.repeat) {
      this.togglePhotoMode();
    } else if ((code === 'KeyF' || code === 'Space') && !e.repeat) {
      this.drinkSip();
    } else if (code === 'KeyB' && !e.repeat) {
      this.hud.toggleEmoteWheel?.();
    } else if (code === 'KeyH' && !e.repeat) {
      this.waveTimer = 1.4;
      this.multiplayer?.sendEvent('wave', { x: this.playerPos.x, z: this.playerPos.z });
      this.spawnPlayerBubble(this.buzz > 45 ? 'Heyyy legend!' : 'Cheers, folks!');
    } else if (code === 'KeyG' && !e.repeat) {
      this.triggerPunch();
    } else if (code === 'KeyV' && !e.repeat && !this.seatedSeat && !this.dancingOnBar) {
      this.vDownTime = performance.now();
      this.vDidBlock = false;
      const { moving } = this._getCombinedMoveInput();
      if (moving) {
        this.triggerDodgeInput();
      }
      if (this.vHoldTimer) clearTimeout(this.vHoldTimer);
      this.vHoldTimer = setTimeout(() => {
        this.vHoldTimer = null;
        this.vDidBlock = true;
        this.setBlocking(true);
      }, moving ? 180 : 40);
    }
  }

  triggerPunch() {
    if (this.phase !== 'playing' || this.punchCooldown > 0) return;
    if (this.seatedSeat || this.dancingOnBar) {
      this.hud.pushToast('STAND UP [E] TO THROW HANDS!', 'default', 1.4);
      return;
    }
    if (this.isCrawling) {
      this.punchCooldown = 0.7;
      this.cameraShake = 0.08;
      this.sound.playPunchSwing();
      this.spawnPlayerBubble('Too drunk to throw a punch...', 2.0);
      this.hud.pushToast('TOO DRUNK TO PUNCH!', 'warning', 1.6);
      return;
    }
    this.punchTimer = 0.50;
    this.punchCooldown = 0.58;
    this.punchHitPending = true;
    this.sound.playPunchSwing();
    this.multiplayer?.sendEvent('punch', { x: this.playerPos.x, z: this.playerPos.z });
  }

  _resolvePunchImpact() {
    this.punchHitPending = false;
    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    let hitNpc = null;
    let bestDist = Infinity;

    for (const npc of this.npcs) {
      const rx = PUNCH_REACTIONS[npc.id] || { range: 1.95 };
      const dx = npc.pos.x - this.playerPos.x;
      const dz = npc.pos.z - this.playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d > rx.range || d < 1e-4) continue;
      const dot = (dx * fwdX + dz * fwdZ) / d;
      // Generous front cone (plus close point-blank hits)
      if (dot >= 0.25 || d < 1.05) {
        if (d < bestDist) {
          bestDist = d;
          hitNpc = npc;
        }
      }
    }

    if (!hitNpc) {
      return;
    }

    const rx = PUNCH_REACTIONS[hitNpc.id] || PUNCH_REACTIONS.npc_regular;
    this.hitStopTimer = 0.055;
    this.cameraShake = 0.28;
    this.sound.playPunchHit();
    this.sound.playNpcOof(rx.oofPitch);

    // Knockback impulse away from Valeko (resolved cleanly against colliders in _updateNpcs)
    const kx = hitNpc.pos.x - this.playerPos.x;
    const kz = hitNpc.pos.z - this.playerPos.z;
    const kd = Math.hypot(kx, kz) || 1;
    const kb = hitNpc.id === 'npc_bouncer' ? 2.4 : 4.2;
    hitNpc.knockVel.set((kx / kd) * kb, (kz / kd) * kb);
    hitNpc.recoilTimer = 0.65;
    hitNpc.angryTimer = 7.5;
    hitNpc.talkingTimer = 2.0;
    hitNpc.patrolPause = 3.2;
    hitNpc.yaw = Math.atan2(kx, kz); // snap face toward attacker

    // Respect penalty + Trouble Stars + personalized NPC reaction
    this.respect = Math.max(0, this.respect + rx.respectDelta);
    const line = rx.lines[Math.floor(Math.random() * rx.lines.length)];
    this.spawnBubble(hitNpc, hitNpc.name, line, hitNpc.id === 'npc_bouncer' ? 'bouncer' : 'npc', 3.4);
    this.addHeat(rx.stars, rx.toast);

    // Bonus outrage behaviors + BrawlSystem fighter/bystander orchestration
    this._cancelSupra('brawl');
    if (this.brawl) {
      this.brawl.onPlayerPunchedNpc(hitNpc, this.npcs, this.playerPos);
    }
    if (hitNpc.id === 'npc_jukebox') {
      this.sound.nextTrack();
      this.multiplayer?.sendEvent('jukebox', { trackIndex: this.sound.trackIndex });
    } else if (hitNpc.id === 'npc_bouncer' && !this.brawl) {
      hitNpc.counterTimer = 0.45;
    }
  }

  handleKeyUp(e) {
    this.keys.delete(e.code);
    if (e.code === 'KeyV') {
      if (this.vHoldTimer) {
        clearTimeout(this.vHoldTimer);
        this.vHoldTimer = null;
      }
      if (!this.vDidBlock && performance.now() - this.vDownTime < 180) {
        this.triggerDodgeInput();
      }
      this.setBlocking(false);
    }
  }

  handleMouseMove(dx, dy) {
    if (this.phase !== 'playing' || this.minigames?.isOpen() || this.karaoke?.isOpen() || this.hud.isVipOpen?.()) return;
    const sens = 0.0046;
    this.cameraYaw -= dx * sens;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * sens * 0.65, 0.04, 0.42);
  }

  // ---------- Collisions ----------
  _resolveCollisions(pos, radius, allowOutside = false) {
    if (allowOutside && this.boulevard?.isOutside(pos)) {
      this.boulevard.clampOutside(pos, radius);
      return;
    }
    const { minX, maxX, minZ, maxZ } = this.layout.room;
    pos.x = THREE.MathUtils.clamp(pos.x, minX + radius + 0.14, maxX - radius - 0.14);
    pos.z = THREE.MathUtils.clamp(pos.z, minZ + radius + 0.14, maxZ - radius - 0.14);

    for (const c of this.layout.colliders) {
      if (c.type === 'box') {
        const cx = THREE.MathUtils.clamp(pos.x, c.minX, c.maxX);
        const cz = THREE.MathUtils.clamp(pos.z, c.minZ, c.maxZ);
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < radius * radius) {
          if (dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            const push = radius - d;
            pos.x += (dx / d) * push;
            pos.z += (dz / d) * push;
          } else {
            // Inside box center fallback: eject to nearest edge
            const left = Math.abs(pos.x - c.minX);
            const right = Math.abs(c.maxX - pos.x);
            const top = Math.abs(pos.z - c.minZ);
            const bot = Math.abs(c.maxZ - pos.z);
            const m = Math.min(left, right, top, bot);
            if (m === left) pos.x = c.minX - radius;
            else if (m === right) pos.x = c.maxX + radius;
            else if (m === top) pos.z = c.minZ - radius;
            else pos.z = c.maxZ + radius;
          }
        }
      } else if (c.type === 'circle') {
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const minDist = radius + c.r;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDist * minDist) {
          const d = Math.max(1e-4, Math.sqrt(dSq));
          const push = minDist - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        }
      }
    }
  }

  // ---------- Drinking & Beer Attachment ----------
  _orientGlassUprightInSocket(mesh) {
    // Keep the beer glass world-upright while riding smoothly inside DrinkSocket / Hand.R
    if (!this.player.handSocket) return;
    this.player.root.updateMatrixWorld(true);
    const sock = this.player.handSocket;
    const sockWorldQ = new THREE.Quaternion();
    sock.getWorldQuaternion(sockWorldQ);
    const sockScale = new THREE.Vector3();
    sock.getWorldScale(sockScale);
    const desiredWorldQ = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, this.playerYaw, 0)
    );
    mesh.quaternion.copy(sockWorldQ).invert().multiply(desiredWorldQ);
    // Cancel any non-uniform bone scale so glass keeps crisp proportions
    const avgS = Math.max(0.01, (Math.abs(sockScale.x) + Math.abs(sockScale.y) + Math.abs(sockScale.z)) / 3);
    if (Math.abs(avgS - 1) > 0.05) {
      mesh.scale.divideScalar(avgS);
    }
    // Slight vertical drop so palm grips near middle of glass
    mesh.position.set(0, 0, 0);
    const upInSock = new THREE.Vector3(0, -0.05, 0).applyQuaternion(mesh.quaternion);
    mesh.position.copy(upInSock);
  }

  equipDrink(beer, restore = null) {
    this.clearHeldDrink();
    const token = (this._drinkSeq = (this._drinkSeq || 0) + 1);

    // Assign heldDrink synchronously immediately so pressing [F] right after ordering never races!
    const drinkState = {
      id: beer.id,
      name: beer.name,
      sipsLeft: restore?.sipsLeft ?? beer.sips,
      maxSips: restore?.maxSips ?? beer.sips,
      buzzPerSip: beer.buzzPerSip,
      respectPerSip: beer.respectPerSip,
      liquidColor: beer.liquidColor,
      foamColor: restore?.foamColor ?? beer.foamColor,
      starsDelta: beer.starsDelta,
      isWater: !!beer.isWater,
      isWine: !!beer.isWine,
      instance: null,
      needsAlign: true,
    };
    this.heldDrink = drinkState;

    createBeerInstance(beer).then((inst) => {
      if (this._drinkSeq !== token || this.heldDrink !== drinkState) return;
      const parent = this.player.handSocket || this.player.root;
      if (this.player.handSocket) {
        parent.add(inst.mesh);
        this._orientGlassUprightInSocket(inst.mesh);
      } else {
        inst.mesh.position.set(0.28, 1.05, -0.22);
        parent.add(inst.mesh);
      }
      inst.setFillRatio(drinkState.sipsLeft / drinkState.maxSips);
      this.cosmetics?.syncHeldDrink(inst.mesh, beer.id === 'flight');
      drinkState.instance = inst;
      drinkState.needsAlign = false;
    });
  }

  clearHeldDrink() {
    this._drinkSeq = (this._drinkSeq || 0) + 1;
    if (this.heldDrink && this.heldDrink.instance && this.heldDrink.instance.mesh) {
      this.heldDrink.instance.mesh.parent?.remove(this.heldDrink.instance.mesh);
    }
    this.heldDrink = null;
  }

  drinkSip() {
    if (this.phase !== 'playing') return;
    if (!this.heldDrink) {
      this.hud.pushToast("ORDER A PINT FROM MIKHAIL 'GROLD' FIRST", 'default', 2.0);
      this.sound.playUiTick();
      return;
    }
    if (this.drinkTimer > 0.15) return;

    this.sound.playGulp();
    this.drinkTimer = 1.05;
    this.multiplayer?.sendEvent('drink', { x: this.playerPos.x, z: this.playerPos.z });
    this.heldDrink.sipsLeft -= 1;
    const ratio = this.heldDrink.sipsLeft / this.heldDrink.maxSips;
    if (this.heldDrink.instance) {
      this.heldDrink.instance.setFillRatio(Math.max(0.05, ratio));
    }

    this.buzz = THREE.MathUtils.clamp(this.buzz + this.heldDrink.buzzPerSip, 0, 100);
    this.addRespect(this.heldDrink.respectPerSip);
    if (this.heldDrink.starsDelta < 0) {
      this.heat = Math.max(0, this.heat + this.heldDrink.starsDelta);
    }

    if (this.heldDrink.isWater) {
      this.spawnPlayerBubble('Borjomi & hot khachapuri — feeling steadier!');
      if (this.heldDrink.sipsLeft <= 0) {
        this.hud.pushToast('SOBERED UP! გაუმარჯოს', 'success', 2.2);
        this.clearHeldDrink();
      }
      return;
    }

    // Play funny cheers/burp flavor
    if (this.buzz > 48 && Math.random() < 0.45) {
      setTimeout(() => this.sound.playBurp(), 320);
    }
    const linePool = this.buzz >= 32 ? SLURRED_TOASTS : this.heldDrink.isWine ? WINE_TOASTS : SOBER_TOASTS;
    if (this.heldDrink.sipsLeft === 0 || Math.random() < 0.6) {
      this.spawnPlayerBubble(linePool[Math.floor(Math.random() * linePool.length)]);
    }

    if (this.heldDrink.sipsLeft <= 0) {
      this.sound.playCheers();
      this.hud.pushToast(`FINISHED ${this.heldDrink.name.toUpperCase()}!`, 'success', 2.4);
      this.clearHeldDrink();
    } else {
      this.hud.pushToast(
        `${this.heldDrink.buzzPerSip > 0 ? `+${Math.round(this.heldDrink.buzzPerSip)}%` : ''} BUZZ • +${Math.round(this.heldDrink.respectPerSip)} RESPECT`,
        'default',
        1.5
      );
    }

    if (this.buzz >= GAME_TUNING.wastedBuzz) {
      this.triggerWastedSequence();
    }
  }

  addRespect(amount) {
    this.respect += amount;
    if (!this.legendReached && this.respect >= GAME_TUNING.legendRespect) {
      this.legendReached = true;
      this.cash += 50;
      this.sound.playCheers();
      this.hud.pushToast('BATUMI LEGEND! +50₾ BAR CREDIT', 'legend', 4.5);
    }
  }

  addHeat(amount, reasonToast = null) {
    const prevStars = Math.floor(this.heat);
    this.heat = THREE.MathUtils.clamp(this.heat + amount, 0, 5);
    this.lastCoolTime = this.time;
    const newStars = Math.floor(this.heat);
    if (newStars > this.peakStars) this.peakStars = newStars;

    if (reasonToast) {
      this.hud.pushToast(reasonToast, newStars >= 2 ? 'danger' : 'default', 2.4);
    }
    if (newStars >= 2 && prevStars < 2) {
      this.sound.playBouncerAlert();
      this.hud.pushToast('BOUNCER ALERT! BORIS IS COMING!', 'danger', 3.4);
      if (this.bouncer) {
        this.spawnBubble(this.bouncer, 'Boris', NPC_LINES.npc_bouncer.chaseLines[0], 'bouncer', 3.0);
      }
    } else if (newStars >= 4 && prevStars < 4) {
      this.sound.playBouncerAlert();
      this.hud.pushToast('FULL RAGE! RUN OR BRIBE BORIS!', 'danger', 3.0);
    }
  }

  triggerWastedSequence(kind = 'wasted', koBy = '') {
    if (this.phase === 'wasting' || this.phase === 'wasted' || this.phase === 'busted') return;
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.karaoke?.close();
    this._cancelSupra('ko', true);
    this._refundAndClearMatchWatch();
    this.highTopTables?.reset?.();
    this.standUp(true);
    this.setBlocking(false);
    this.clearHeldDrink();
    this.keys.clear();
    this.isCrawling = false;
    this.crawlPoseBlend = 0;
    this.wastingKind = kind;
    this.koBy = koBy || '';
    this.wastingTimer = 0;
    this.partyTimer = 0;
    for (const npc of this.npcs) {
      npc.partyTimer = 0;
      npc.partyPhase = null;
      npc.partySlot = null;
    }
    this.partyFx?.reset({ clearPhoto: true });
    this.hud.setPhotoMode(false);
    this.phase = 'wasting';
    this.sound.playEndDrop('wasted');
    this.hud.setPhase('wasting');
  }

  wakeUpOnBoulevard() {
    if (!this.boulevard) {
      this.restartGame();
      return;
    }
    const wasKo = this.wastingKind === 'ko';
    this.sound.unlock();
    this.sound.restoreMusic();
    this.standUp(true);
    this.highTopTables?.reset?.();
    this.brawl?.reset();
    this.partyTimer = 0;
    for (const npc of this.npcs) {
      npc.partyTimer = 0;
      npc.partyPhase = null;
      npc.partySlot = null;
    }
    this.partyFx?.reset({ clearPhoto: true });
    this.hud.setPhotoMode(false);
    resetRagdollPose(this.player);
    this.clearHeldDrink();
    this.keys.clear();
    this.buzz = 0;
    this.heat = 0;
    this.bouncerChasing = false;
    this.isCrawling = false;
    this.crawlPoseBlend = 0;
    this.hangover = wasKo ? Math.min(100, this.hangover + 45) : 100;
    this.wastingKind = 'wasted';
    this.koBy = '';
    this.playerPos.set(...this.boulevard.wakePos);
    this.playerYaw = this.boulevard.wakeYaw;
    this.cameraYaw = this.boulevard.wakeYaw;
    this.cameraPitch = 0.06;
    this.focusOverride = null;
    this.bubbles = [];
    this._refundAndClearMatchWatch();
    this.phase = 'playing';
    this.hud.setPhase('playing');
    this.hud.pushToast(
      wasKo
        ? 'Tossed onto Batumi Boulevard — grab sea air or Borjomi!'
        : 'Woke up on Batumi Boulevard — grab sea air or Borjomi!',
      'default',
      4.0
    );
    this.spawnPlayerBubble(wasKo ? 'Oof... that bouncer hits like a tank...' : 'Ugh... my head... is that the Alphabet Tower?!', 3.6);
  }

  triggerEnd(kind) {
    if (this.phase === 'wasted' || this.phase === 'busted') return;
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.karaoke?.close();
    this._cancelSupra(kind, true);
    this._refundAndClearMatchWatch();
    this.highTopTables?.reset?.();
    this.standUp(true);
    this.setBlocking(false);
    this.partyTimer = 0;
    for (const npc of this.npcs) {
      npc.partyTimer = 0;
      npc.partyPhase = null;
      npc.partySlot = null;
    }
    this.partyFx?.reset({ clearPhoto: true });
    this.hud.setPhotoMode(false);
    this.phase = kind;
    this.keys.clear();
    this.sound.playEndDrop(kind);
    this.hud.setPhase(kind, {
      respect: Math.round(this.respect),
      pintsOrdered: this.pintsOrdered,
      peakStars: this.peakStars,
      cash: this.cash,
      koBy: kind === 'wasted' && this.wastingKind === 'ko' ? this.koBy : '',
    });
  }

  // ---------- Dinamo match watch ----------
  _refundAndClearMatchWatch() {
    const refund = this.matchWatch?.clearForNightReset?.() || 0;
    if (refund > 0) this.cash += refund;
    this._lastMatchBeatKey = '';
    this._clearNpcTvCrowd();
  }

  _clearNpcTvCrowd() {
    for (const npc of this.npcs) {
      npc.tvCrowdTimer = 0;
      npc.tvCrowdSlot = null;
      npc.tvGlanceTimer = 0;
    }
  }

  _isMatchWatchWindow() {
    return Boolean(this.atmosphereState?.match?.watchWindow);
  }

  _pulseTvCrowd(beatKey, beatKind) {
    if (!this.matchWatch.noteCrowdPulse(beatKey)) return;
    const assignments = pickTvCrowdSlots(this.npcs, DEFAULT_TV_POS);
    const slotById = new Map(assignments.map((a) => [a.npcId, a.slot]));
    for (const npc of this.npcs) {
      if (TV_CROWD_NPC_IDS.includes(npc.id) && slotById.has(npc.id)) {
        npc.tvCrowdSlot = slotById.get(npc.id);
        npc.tvCrowdTimer = MATCH_TV_CROWD_PULSE_SEC;
        npc.supraSlot = null;
        npc.partyTimer = 0;
        npc.partyPhase = null;
      } else if (TV_GLANCE_NPC_IDS.includes(npc.id)) {
        npc.tvGlanceTimer = MATCH_TV_GLANCE_SEC;
      }
    }
    void beatKind;
  }

  _playerMatchReaction(beatKind) {
    const mw = this.matchWatch.getState();
    if (!mw.watching && !mw.rootedSide) return;
    const reaction = classifyGoalReaction(mw.rootedSide, beatKind);
    if (reaction === 'cheer') {
      this.waveTimer = 0.9;
      this.hud.pushToast('YOU CHEER YOUR SIDE!', 'success', 2.0);
    } else if (reaction === 'groan') {
      this.hud.pushToast('YOU GROAN AT THE TV...', 'warning', 2.0);
    }
  }

  _syncMatchBeatFromState(match, { allowPopups = true } = {}) {
    if (!match?.lastBeatKey) return;
    if (match.lastBeatKey === this._lastMatchBeatKey) return;
    this._lastMatchBeatKey = match.lastBeatKey;
    const kind = match.lastBeatKind;
    if (['kickoff', 'goal', 'opponent_goal', 'save'].includes(kind)) {
      this._pulseTvCrowd(match.lastBeatKey, kind);
    }
    if (kind === 'goal' || kind === 'opponent_goal' || kind === 'save') {
      if (allowPopups) this._playerMatchReaction(kind);
    }
    if (kind === 'fulltime') {
      const result = this.matchWatch.settleFullTime({ match, cash: this.cash });
      this.cash = result.cash;
      if (result.respectDelta > 0) this.addRespect(result.respectDelta);
      if (allowPopups) {
        for (const msg of result.messages) {
          this.hud.pushToast(
            msg,
            msg.includes('WON') ? 'legend' : msg.includes('RESPECT') ? 'success' : 'warning',
            3.0
          );
        }
      }
      this._clearNpcTvCrowd();
    }
  }

  _openTvMatchMenu() {
    const match = this.atmosphereState?.match;
    if (!match?.watchWindow) return;
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const mw = this.matchWatch.getState();
    const fixtureKey = match.fixtureKey || '';
    const score =
      match.live || match.status === 'fulltime'
        ? `${match.homeScore}–${match.awayScore} ${match.minuteLabel || ''}`.trim()
        : 'Kickoff soon';
    const rootLabel = mw.rootedSide === 'home'
      ? 'Dinamo Batumi'
      : mw.rootedSide === 'away'
        ? match.awayShort || match.away
        : 'Not picked';

    const options = [
      {
        title: `Root for ${match.homeShort || 'DINAMO BATUMI'}`,
        subtitle: 'Cheer every Batumi goal on the wall TV',
        badge: mw.rootedSide === 'home' ? 'ROOTING' : '',
        badgeClass: mw.rootedSide === 'home' ? 'gold' : '',
        onSelect: () => {
          this.matchWatch.setRoot('home', fixtureKey);
          this.hud.pushToast('ROOTING FOR DINAMO BATUMI!', 'legend', 2.4);
          this.closeMenu();
        },
      },
      {
        title: `Root for ${match.awayShort || match.away}`,
        subtitle: 'Back the visitors tonight',
        badge: mw.rootedSide === 'away' ? 'ROOTING' : '',
        badgeClass: mw.rootedSide === 'away' ? 'gold' : '',
        onSelect: () => {
          this.matchWatch.setRoot('away', fixtureKey);
          this.hud.pushToast(`ROOTING FOR ${match.awayShort || match.away}!`, 'success', 2.4);
          this.closeMenu();
        },
      },
      {
        title: 'Just Watch',
        subtitle: 'No side — enjoy the broadcast & −15% match drinks',
        badge: mw.watching ? 'WATCHING' : '',
        onSelect: () => {
          this.matchWatch.beginWatch(fixtureKey);
          this.hud.pushToast('EYES ON THE TV • MATCH PROMO ACTIVE', 'default', 2.4);
          this.closeMenu();
        },
      },
    ];

    const bettingOpen = isMatchBettingOpen(match);
    const openBet = mw.bet && !mw.bet.settled && mw.bet.fixtureKey === fixtureKey;
    if (openBet) {
      options.push({
        title: `Bet placed: ${mw.bet.stake}₾ on ${mw.bet.side === 'home' ? 'DINAMO' : match.awayShort || 'AWAY'}`,
        subtitle: 'Settles at full time',
        badge: 'LOCKED',
        disabled: true,
        onSelect: () => {},
      });
    } else if (bettingOpen) {
      const needSide = mw.rootedSide ? mw.rootedSide : null;
      for (const stake of MATCH_BET_STAKES) {
        options.push({
          title: `Bet ${stake}₾ on ${needSide === 'away' ? match.awayShort || 'AWAY' : needSide === 'home' ? 'DINAMO' : 'your side'}`,
          subtitle: needSide
            ? 'Win pays double stake at full time'
            : 'Pick a side first, then bet once per match',
          badge: `${stake}₾`,
          disabled: !needSide || this.cash < stake,
          onSelect: () => {
            if (!needSide) return;
            const liveMatch = this.atmosphereState?.match;
            if (!isMatchBettingOpen(liveMatch)) {
              this.hud.pushToast('FULL TIME — NO MORE BETS', 'warning', 2.2);
              return;
            }
            if (liveMatch?.fixtureKey && liveMatch.fixtureKey !== fixtureKey) {
              this.hud.pushToast('MATCH CHANGED — CLOSE & REOPEN TV MENU', 'warning', 2.6);
              return;
            }
            const res = this.matchWatch.placeBet({
              side: needSide,
              stake,
              fixtureKey,
              cash: this.cash,
              match: liveMatch,
            });
            if (!res.ok) {
              const reason =
                res.reason === 'insufficient_cash'
                  ? 'NOT ENOUGH CASH'
                  : res.reason === 'duplicate_bet'
                    ? 'ALREADY BET THIS MATCH'
                    : res.reason === 'betting_closed'
                      ? 'BETTING CLOSED'
                      : 'BET REFUSED';
              this.hud.pushToast(reason, 'warning', 2.2);
              return;
            }
            this.cash = res.cash;
            this.sound.playCashDing();
            this.hud.pushToast(`MATCH BET ${stake}₾ LOCKED IN`, 'success', 2.6);
            this.closeMenu();
          },
        });
      }
    }

    options.push({
      title: mw.watching ? 'Step Back from TV' : 'Close',
      subtitle: mw.watching ? 'Stop watching (bet stays until FT)' : '',
      badge: '',
      onSelect: () => {
        if (mw.watching) this.matchWatch.stopWatch();
        this.closeMenu();
      },
    });

    this.hud.openMenu({
      kicker: match.live ? 'LIVE ON ბათუმი TV' : 'DINAMO MATCH SOON',
      title: `${match.homeShort || 'DIN'} vs ${match.awayShort || 'AWY'} • ${score}`,
      quote: `You are ${mw.watching ? 'watching' : 'at'} the bar TV • Rooting: ${rootLabel}${openBet ? ` • Bet ${mw.bet.stake}₾` : ''}`,
      options,
      cash: this.cash,
    });
    this.focusOverride = new THREE.Vector3(DEFAULT_TV_POS.x, 1.65, DEFAULT_TV_POS.z);
  }

  // ---------- Interactions ----------
  _findClosestPrompt() {
    if (this.dancingOnBar) {
      return { id: 'bar_dance', type: 'bar_dance', label: 'Hop Down from Bar', dist: 0 };
    }
    if (this.seatedSeat) {
      if (this.seatedSeat.kind === 'bar_stool') {
        return { id: 'bar_stool', type: 'bar_stool', label: 'Bar Stool • Order & Dance', seat: this.seatedSeat, dist: 0 };
      }
      if (shouldOfferHeroBoothPrompt({ seatedSeat: this.seatedSeat })) {
        return {
          id: 'hero_booth',
          type: 'hero_booth',
          label: heroBoothPromptLabel({
            seatedSeat: this.seatedSeat,
            alexeyNearby: isAlexeyNearby(this.playerPos, this.npcs, alexeyTalkRadius(this.seatedSeat)),
          }),
          dist: 0,
        };
      }
      if (isSideBooth(this.seatedSeat.boothId)) {
        const boothNum = this.seatedSeat.boothId === BOOTH1_ID ? 1 : 3;
        return {
          id: 'booth_table',
          type: 'booth_table',
          label: `Booth #${boothNum} Table`,
          seat: this.seatedSeat,
          dist: 0,
        };
      }
      return { id: 'seat_stand', type: 'seat_stand', label: 'Stand Up', seat: this.seatedSeat, dist: 0 };
    }
    let best = null;
    let bestDist = Infinity;

    if (this.boothTables?.state.parkedDrink || this.boothTables?.state.parkedCleared) {
      const dPark = Math.hypot(this.playerPos.x - BOOTH3_STAND.x, this.playerPos.z - BOOTH3_STAND.z);
      if (dPark <= 1.7) {
        return {
          id: 'booth3_parked',
          type: 'booth3_parked',
          label: this.boothTables.state.parkedDrink ? 'Pick Up Your Pint' : 'Check the Booth #3 Table',
          dist: dPark,
        };
      }
    }

    // Outside on Batumi Boulevard: door back inside, stray dog, food stand, viewpoint & sea air benches
    if (this.boulevard?.isOutside(this.playerPos)) {
      const [dx0, , dz0] = this.boulevard.doorOutsidePos;
      const dDoor = Math.hypot(this.playerPos.x - dx0, this.playerPos.z - dz0);
      if (dDoor <= 2.35) {
        best = { id: 'door_enter', type: 'door_enter', label: 'Enter ПИНТА БАР', dist: dDoor };
        bestDist = dDoor;
      }
      const dog = this.boulevard.getDogState?.();
      if (dog) {
        const dDog = Math.hypot(this.playerPos.x - dog.x, this.playerPos.z - dog.z);
        if (dDog <= DOG_INTERACT_RADIUS && dDog < bestDist) {
          best = { id: 'stray_dog', type: 'stray_dog', label: `Pet / Feed ${dog.name} (Stray Dog)`, dist: dDog };
          bestDist = dDog;
        }
      }
      const johnson = this.boulevard.getJohnsonState?.();
      if (johnson) {
        const dJ = Math.hypot(this.playerPos.x - johnson.x, this.playerPos.z - johnson.z);
        if (dJ <= JOHNSON_INTERACT_RADIUS && dJ < bestDist) {
          best = { id: 'npc_johnson', type: 'johnson', label: `Talk to ${johnson.name} (Гарри Джонсон)`, dist: dJ };
          bestDist = dJ;
        }
      }
      for (const item of this.boulevard.interactables || []) {
        const d = Math.hypot(this.playerPos.x - item.pos[0], this.playerPos.z - item.pos[2]);
        if (d <= (item.radius || 2.6) && d < bestDist) {
          best = { ...item, dist: d };
          bestDist = d;
        }
      }
      for (const zone of this.boulevard.seaAirZones || []) {
        const d = Math.hypot(this.playerPos.x - zone.x, this.playerPos.z - zone.z);
        if (d <= (zone.radius || 2.3) && d < bestDist) {
          best = {
            id: `bench_${zone.x}`,
            type: 'sea_air',
            label: seaAirZoneLabel(zone, this.atmosphereState?.rainIntensity || 0),
            dist: d,
          };
          bestDist = d;
        }
      }
      return best;
    }

    // Static interactables (bar counter, jukebox, flight table, door)
    for (const item of this.layout.interactables) {
      const dx = this.playerPos.x - item.pos[0];
      const dz = this.playerPos.z - item.pos[2];
      const d = Math.hypot(dx, dz);
      const r = item.radius || GAME_TUNING.interactDistance;
      if (d <= r && d < bestDist) {
        const label = item.id === 'door' ? 'Step onto Batumi Boulevard' : item.label;
        best = { ...item, label, dist: d };
        bestDist = d;
      }
    }

    // TBC Bank ATM in the northwest corner, left of the bar
    for (const item of this.atm?.interactables || []) {
      const dx = this.playerPos.x - item.pos[0];
      const dz = this.playerPos.z - item.pos[2];
      const d = Math.hypot(dx, dz);
      const r = item.radius || 1.75;
      if (d <= r && d < bestDist) {
        best = { ...item, dist: d };
        bestDist = d;
      }
    }

    // Bar mini-game prop interactables (Dartboard & Beer Pong table)
    for (const item of this.barProps?.interactables || []) {
      const dx = this.playerPos.x - item.pos[0];
      const dz = this.playerPos.z - item.pos[2];
      const d = Math.hypot(dx, dz);
      const r = item.radius || 2.2;
      if (d <= r && d < bestDist) {
        best = { ...item, dist: d };
        bestDist = d;
      }
    }

    // Karaoke mic stand beside the Jukebox corner
    for (const item of this.karaokeProp?.interactables || []) {
      const dx = this.playerPos.x - item.pos[0];
      const dz = this.playerPos.z - item.pos[2];
      const d = Math.hypot(dx, dz);
      const r = item.radius || 1.55;
      if (d <= r && d < bestDist) {
        best = { ...item, dist: d };
        bestDist = d;
      }
    }

    // Booth seating interactables (west burgundy booths + Hero Photo Booth #2)
    for (const item of this.boothSeating?.interactables || []) {
      const dx = this.playerPos.x - item.pos[0];
      const dz = this.playerPos.z - item.pos[2];
      const d = Math.hypot(dx, dz);
      const r = item.radius || 1.9;
      if (d <= r && d < bestDist) {
        best = { ...item, dist: d };
        bestDist = d;
      }
    }

    // Standing high-top round pub tables (hightop_0/1/2)
    for (const item of this.highTopTables?.interactables || []) {
      const dx = this.playerPos.x - item.pos[0];
      const dz = this.playerPos.z - item.pos[2];
      const d = Math.hypot(dx, dz);
      const r = item.radius || 1.35;
      if (d <= r && d < bestDist) {
        const label = getHighTopPromptLabel(this.highTopTables.state, item);
        best = { ...item, label, dist: d };
        bestDist = d;
      }
    }

    // Special wide bar-ordering zone along front of bar counter (x in [-4.5, 3.5], z in [-2.35, -1.0])
    if (
      this.playerPos.x >= -4.5 &&
      this.playerPos.x <= 3.5 &&
      this.playerPos.z >= -2.4 &&
      this.playerPos.z <= -0.85
    ) {
      const barDist = Math.abs(this.playerPos.z - -2.0);
      if (barDist < bestDist + 0.35) {
        best = { id: 'bartender', type: 'bartender', label: "Order Beer (Mikhail 'grold')", dist: barDist };
        bestDist = barDist;
      }
    }

    // NPCs
    for (const npc of this.npcs) {
      if (npc.id === 'npc_bartender') continue; // reached via bar counter zone
      const d = Math.hypot(this.playerPos.x - npc.pos.x, this.playerPos.z - npc.pos.z);
      const r = npc.id === 'npc_bouncer' ? 2.5 : 2.15;
      if (d <= r && d < bestDist) {
        if (npc.id === 'npc_jukebox') {
          best = {
            id: npc.id,
            type: 'lena',
            npc,
            label: 'Chacha & Chat (Lena)',
            dist: d,
          };
        } else {
          const prettyRole = String(npc.role || '')
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());
          best = {
            id: npc.id,
            type: 'npc',
            npc,
            label: `Talk to ${npc.name} (${prettyRole})`,
            dist: d,
          };
        }
        bestDist = d;
      }
    }

    // Booth #2 seat markers sit in the aisle, so they steal the tasting-flight
    // and Alexey prompts. Offer one table menu whenever Valeko is at that booth.
    if (shouldOfferHeroBoothPrompt({ playerPos: this.playerPos, layout: this.layout })) {
      return {
        id: 'hero_booth',
        type: 'hero_booth',
        label: heroBoothPromptLabel({
          alexeyNearby: isAlexeyNearby(this.playerPos, this.npcs, alexeyTalkRadius(this.seatedSeat)),
        }),
        dist: 0,
      };
    }

    if (this._isMatchWatchWindow() && isNearTv(this.playerPos, DEFAULT_TV_POS, MATCH_TV_INTERACT_RADIUS)) {
      const dTv = distanceToTv(this.playerPos, DEFAULT_TV_POS);
      if (dTv < bestDist) {
        const mw = this.matchWatch.getState();
        const live = Boolean(this.atmosphereState?.match?.live);
        best = {
          id: 'tv_match',
          type: 'tv_match',
          label: mw.watching
            ? live
              ? 'Bar TV • Match & Bet'
              : 'Bar TV • Pre-Kickoff'
            : live
              ? 'Watch the Dinamo Match'
              : 'Watch the Match (Starting Soon)',
          dist: dTv,
        };
        bestDist = dTv;
      }
    }

    const nearTvMatch =
      this._isMatchWatchWindow() &&
      isNearTv(this.playerPos, DEFAULT_TV_POS, MATCH_TV_INTERACT_RADIUS) &&
      best?.type === 'tv_match';

    const nearStool = nearestBarStool(this.playerPos, this.barStools?.seats);
    if (!nearTvMatch && (isInBarZone(this.playerPos) || (nearStool && nearStool.dist <= 1.15))) {
      return {
        id: 'bar_counter_menu',
        type: 'bar_counter_menu',
        label: 'Bar • Order, Sit & Dance',
        dist: 0,
      };
    }

    return best;
  }

  triggerInteract() {
    if (this.phase !== 'playing') return;
    const p = this.activePrompt;
    if (!p) return;
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.keys.clear();
    this.sound.playUiTick();

    if (p.type === 'bartender') {
      this._openBartenderMenu();
    } else if (p.type === 'jukebox') {
      this._openJukeboxMenu();
    } else if (p.type === 'flight_table') {
      this._openFlightMenu();
    } else if (p.type === 'door') {
      this._openDoorMenu();
    } else if (p.type === 'door_enter' && this.boulevard) {
      this.playerPos.set(...this.boulevard.doorInsidePos);
      this.playerYaw = 0;
      this.cameraYaw = 0;
      this.cameraPitch = 0.13;
      this.hud.pushToast('BACK INSIDE ПИНТА БАР', 'default', 2.0);
    } else if (p.type === 'sea_air') {
      const prevH = this.hangover;
      const bench = getBenchWeather(this.atmosphereState?.rainIntensity || 0);
      this.hangover = Math.max(0, this.hangover - bench.hangoverDelta);
      this.buzz = Math.max(0, this.buzz - bench.buzzDelta);
      this.heat = Math.max(0, this.heat - bench.starsDelta);
      this.sound.playCheers();
      this.hud.pushToast(
        bench.wet
          ? (prevH > 0 ? bench.toastWet : 'WET BENCH • STILL SOME SEA AIR')
          : (prevH > 0 ? 'BLACK SEA BREEZE! -32% HANGOVER' : 'FRESH BLACK SEA BREEZE!'),
        'success',
        2.5
      );
      this.spawnPlayerBubble(
        bench.wet
          ? (prevH > 0 ? bench.playerLineWet : bench.playerLineClear)
          : (prevH > 0 ? bench.playerLineDry : bench.playerLineClear),
        3.0
      );
    } else if (p.type === 'street_food') {
      this._openStreetFoodMenu();
    } else if (p.type === 'stray_dog') {
      this._openDogMenu();
    } else if (p.type === 'johnson') {
      this._openJohnsonMenu();
    } else if (p.type === 'alphabet_viewpoint') {
      const prevH = this.hangover;
      this.hangover = Math.max(0, this.hangover - 15);
      this.addRespect(6);
      // Aim smoothly across the Black Sea toward the illuminated Alphabet Tower
      const lookYaw = Math.atan2(-(ALPHABET_TOWER_POS.x - this.playerPos.x), -(ALPHABET_TOWER_POS.z - this.playerPos.z));
      this.playerYaw = lookYaw;
      this.cameraYaw = lookYaw;
      this.cameraPitch = 0.08;
      this.sound.playCheers();
      this.hud.pushToast(
        prevH > 0 ? 'ALPHABET TOWER VIEW! +6 REP • -15% HANGOVER' : 'ALPHABET TOWER VIEW! +6 REP',
        'legend',
        2.8
      );
      this.spawnPlayerBubble('33 Georgian letters glowing over the Black Sea... unreal.', 3.2);
    } else if (p.type === 'darts') {
      this._openBetMenu('darts');
    } else if (p.type === 'beer_pong') {
      this._openBetMenu('beer_pong');
    } else if (p.type === 'karaoke') {
      this._openKaraoke();
    } else if (p.type === 'atm') {
      this._openAtmMenu();
    } else if (p.type === 'seat') {
      const seat = this._getSeat(p.seatId);
      if (seat) this.sitInSeat(seat);
    } else if (p.type === 'seat_stand') {
      this.standUp();
    } else if (p.type === 'bar_counter_menu' || p.type === 'bar_stool') {
      this._openBarCounterMenu();
    } else if (p.type === 'bar_dance') {
      this.hopDownFromBar();
    } else if (p.type === 'hero_booth') {
      this._openHeroBoothMenu();
    } else if (p.type === 'booth_table') {
      this._openBoothTableMenu();
    } else if (p.type === 'booth3_parked') {
      this._handleParkedDrinkPrompt();
    } else if (p.type === 'hightop_table') {
      this._openHighTopMenu(p.tableId);
    } else if (p.type === 'lena' && p.npc) {
      this._openLenaMenu(p.npc);
    } else if (p.type === 'npc' && p.npc) {
      this._openNpcMenu(p.npc);
    } else if (p.type === 'tv_match') {
      this._openTvMatchMenu();
    }
  }

  _openKaraoke() {
    if (!this.karaoke || this.karaoke.isOpen()) return;
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.keys.clear();
    this.setBlocking(false);
    const activeTrack = JUKEBOX_TRACKS[this.sound.trackIndex] || JUKEBOX_TRACKS[1];
    const trackLabel = this.sound.getTrackLabel(JUKEBOX_TRACKS);
    const lena = this.npcs.find((n) => n.id === 'npc_jukebox') || null;
    const patron = this.npcs.find((n) => n.id === 'npc_regular') || this.npcs.find((n) => n.id === 'npc_buddy') || null;
    let missStreak = 0;

    this.waveTimer = 0.6;
    this.focusOverride = new THREE.Vector3(6.15, 1.38, -2.55);
    const promise = this.karaoke.open({
      trackName: trackLabel,
      trackBpm: activeTrack.bpm || 0,
      isLiveCliamp: Boolean(activeTrack.isLive),
      buzz: this.buzz,
      getBeatEnergy: () => this.sound?.beatEnergy || 0,
      onJudge: (res) => {
        if (res.rating === 'MISS') {
          missStreak += 1;
          if (missStreak === 3 && this.bouncer) {
            this.bouncer.talkingTimer = 2.0;
            this.spawnBubble(this.bouncer, 'Boris', 'Easy on the high notes, Valeko...', 'bouncer', 2.4);
            this.karaokeProp?.spawnNapkinToss(this.bouncer.pos, 1);
          }
        } else {
          missStreak = 0;
          if (res.streak === 5 && lena) {
            lena.talkingTimer = 2.2;
            this.spawnBubble(lena, 'Lena', 'OPA! Keep that streak alive!', 'npc', 2.4);
          }
        }
      },
    });

    promise.then((res) => {
      this.focusOverride = null;
      this.keys.clear();
      if (!res || res.cancelled) {
        if (this.phase === 'playing') {
          this.hud.pushToast('STEPPED OFF THE MIC', 'default', 1.8);
        }
        return;
      }

      if (res.tips > 0) this.cash += res.tips;
      if (res.respectDelta > 0) this.addRespect(res.respectDelta);
      else if (res.respectDelta < 0) this.respect = Math.max(0, this.respect + res.respectDelta);
      if (res.heatDelta) {
        this.heat = THREE.MathUtils.clamp(this.heat + res.heatDelta, 0, 5);
        this.bouncerChasing = this.heat >= 2.0 && Boolean(this.bouncer);
      }

      const lines = pickCrowdLine(res.crowdMood);
      if (res.crowdMood === 'ecstatic' || res.crowdMood === 'cheer') {
        this.sound.playCrowdCheer(res.crowdMood);
        if (res.tips > 0) this.sound.playCashDing();
        this.waveTimer = 1.2;
        if (lena) {
          lena.talkingTimer = 2.8;
          this.spawnBubble(lena, 'Lena', lines.lena, 'npc', 3.2);
        }
        if (patron) {
          patron.talkingTimer = 2.4;
          this.spawnBubble(patron, patron.name, lines.patron, 'npc', 2.9);
        }
        this.hud.pushToast(
          `KARAOKE! +${res.tips}₾ TIPS • +${res.respectDelta} REP`,
          res.crowdMood === 'ecstatic' ? 'legend' : 'success',
          3.4
        );
      } else {
        this.sound.playCrowdCheer('heckle');
        if (this.bouncer) {
          this.bouncer.talkingTimer = 2.8;
          this.spawnBubble(this.bouncer, 'Boris', lines.boris, 'bouncer', 3.2);
        }
        this.karaokeProp?.spawnNapkinToss(this.bouncer?.pos || { x: 1.2, z: 4.4 }, res.tossedNapkins || 3);
        this.hud.pushToast('TOUGH CROWD • NAPKINS TOSSED!', 'warning', 3.0);
      }
    });
  }

  _runMinigamePromise(promise, { label = 'GAME', npc = null, bonusClearStars = 0, scoreGame = null } = {}) {
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.keys.clear();
    this.phase = 'playing';
    this.hud.setPhase('playing');
    promise.then((res) => {
      if (!res || res.cancelled) return;
      this.cash = Math.max(0, this.cash + (res.payout || 0));
      if (res.respectDelta) this.addRespect(res.respectDelta);
      if (scoreGame && Number.isFinite(res.score)) {
        const rec = recordMiniGameScore(this.progression, scoreGame, res.score);
        if (rec.updated) {
          this.progression = rec.state;
          this._syncProgression(true);
          this.hud.pushToast(`NEW ${label} RECORD: ${rec.value}!`, 'legend', 3.0);
        }
      }
      this._syncProgression();
      if (res.won) {
        this.sound.playCashDing();
        this.sound.playCheers();
        if (bonusClearStars > 0) {
          this.heat = Math.max(0, this.heat - bonusClearStars);
          this.bouncerChasing = this.heat >= 2.0;
        }
        const msg =
          res.payout > 0 ? `${label} WIN! +${res.payout}₾` : `${label} COMPLETE!`;
        this.hud.pushToast(msg, bonusClearStars > 0 ? 'legend' : 'success', 3.0);
        if (npc) this.spawnBubble(npc, npc.name, 'respect, Valeko! გაუმარჯოს!', 'npc', 3.0);
      } else {
        const msg =
          res.payout < 0
            ? `${label} LOSS (${res.payout}₾)`
            : `${label}: +${res.payout || 0}₾`;
        this.hud.pushToast(msg, res.payout < 0 ? 'danger' : 'default', 2.8);
        if (npc) this.spawnBubble(npc, npc.name, 'Haha! Better luck next round, Valeko!', 'npc', 3.0);
      }
    });
  }

  _openBarCounterMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const near = nearestBarStool(this.playerPos, this.barStools?.seats);
    const options = [];

    if (this.seatedSeat?.kind === 'bar_stool') {
      options.push({
        title: 'Stand Up',
        subtitle: 'Hop off the bar stool',
        badge: 'E',
        onSelect: () => {
          this.closeMenu();
          this.standUp();
        },
      });
    } else if (near?.seat && near.dist <= 1.35) {
      options.push({
        title: near.seat.label,
        subtitle: 'Take a high seat facing Mikhail and the taps',
        badge: 'SIT',
        onSelect: () => {
          this.closeMenu();
          this.sitInSeat(near.seat);
        },
      });
    } else if (this.barStools?.seats?.length) {
      const fallback = near?.seat || this.barStools.seats[1];
      options.push({
        title: 'Sit on a Bar Stool',
        subtitle: 'Walk up to a high chair, or take the nearest one',
        badge: 'SIT',
        onSelect: () => {
          this.closeMenu();
          this.sitInSeat(fallback);
        },
      });
    }

    options.push({
      title: "Order Beer (Mikhail 'grold')",
      subtitle: 'Draft pints, Georgian wine list, and Pour Shift',
      badge: 'BAR',
      onSelect: () => this._openBartenderMenu(),
    });

    options.push({
      title: 'Climb on the Bar & Dance',
      subtitle: 'Get up on the counter and dance. Boris may not love it.',
      swatch: '#f2be60',
      badge: 'DANCE',
      badgeClass: 'gold',
      onSelect: () => {
        this.closeMenu();
        this.startBarDance();
      },
    });

    this.hud.openMenu({
      kicker: 'MAIN BAR • პინტა',
      title: 'Bar Counter',
      quote: 'High stools face the taps. Climb up if the night needs a dance.',
      options,
      cash: this.cash,
    });
  }

  _openAtmMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.focusOverride = new THREE.Vector3(-6.18, 1.18, -5.05);
    const options = [
      {
        title: 'Check Balance',
        subtitle: `Card ${this.bankBalance}₾ • Cash ${this.cash}₾`,
        badge: 'INFO',
        onSelect: () => {
          this.hud.pushToast(`TBC CARD BALANCE: ${this.bankBalance}₾`, 'default', 2.4);
          this.closeMenu();
        },
      },
      ...ATM_WITHDRAWALS.map((amount) => ({
        title: `Withdraw ${amount}₾`,
        subtitle:
          this.bankBalance < amount
            ? `Card only has ${this.bankBalance}₾ left tonight`
            : `Dispense cash from the TBC ATM`,
        swatch: '#00a3e0',
        badge: `${amount}₾`,
        disabled: this.bankBalance < amount,
        onSelect: () => {
          const result = applyAtmWithdraw({
            cash: this.cash,
            bankBalance: this.bankBalance,
            amount,
          });
          if (!result.ok) {
            this.hud.pushToast('TBC ATM: INSUFFICIENT CARD FUNDS', 'danger', 2.2);
            this.closeMenu();
            return;
          }
          this.cash = result.cash;
          this.bankBalance = result.bankBalance;
          this.sound.playCashDing();
          this.hud.pushToast(`TBC ATM: +${amount}₾ CASH`, 'success', 2.4);
          this.spawnPlayerBubble(`Got ${amount}₾ from the TBC ATM.`, 2.6);
          this.closeMenu();
        },
      })),
    ];
    this.hud.openMenu({
      kicker: 'TBC BANK • ATM',
      title: 'Cash Machine',
      quote: 'Blue TBC terminal in the corner left of the bar. Withdraw lari for tonight.',
      options,
      cash: this.cash,
    });
  }

  _openBetMenu(kind) {
    if (!this.minigames) return;
    const isDarts = kind === 'darts';
    const title = isDarts ? 'PINTA DARTS • ბათუმი' : 'BEER PONG TABLE';
    const quote = isDarts
      ? '3 darts, swaying crosshair (buzz makes it wild!). Beat the target score to double your bet!'
      : '6 red solo cups, 4 balls. Sink 2+ to win your bet, 3+ for a 1.5x bonus!';
    const bets = [10, 20, 40];
    const buddy = this.npcs.find((n) => n.id === (isDarts ? 'npc_regular' : 'npc_buddy')) || null;

    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.hud.openMenu({
      kicker: isDarts ? 'DARTBOARD STATION' : 'SOUTH-EAST CORNER',
      title,
      quote,
      options: bets.map((bet) => ({
        title: `Bet ${bet}₾`,
        subtitle:
          this.cash < bet
            ? `Need ${bet}₾ — Work a Pour Shift at Mikhail 'grold'!`
            : isDarts
              ? `Target ${bet <= 12 ? 60 : bet <= 25 ? 75 : 90} pts • Win +${bet}₾`
              : `Sink 2+ cups • Win +${bet}₾ (3+ for +${Math.round(bet * 1.5)}₾!)`,
        swatch: isDarts ? '#e05344' : '#ff6f5e',
        badge: `${bet}₾`,
        disabled: this.cash < bet,
        onSelect: () => {
          const p = isDarts
            ? this.minigames.openDarts({ cash: this.cash, bet, buzz: this.buzz })
            : this.minigames.openBeerPong({ cash: this.cash, bet, buzz: this.buzz });
          this._runMinigamePromise(p, {
            label: isDarts ? 'DARTS' : 'BEER PONG',
            npc: buddy,
            scoreGame: isDarts ? 'darts' : 'beerPong',
          });
        },
      })),
      cash: this.cash,
    });
  }

  _getDrinkPrice(basePrice) {
    return getEffectiveDrinkPrice(basePrice, this.atmosphereState);
  }

  _promoPriceMeta(basePrice) {
    const price = this._getDrinkPrice(basePrice);
    const discounted = price < basePrice;
    return {
      price,
      discounted,
      badge: `${price}₾`,
      badgeClass: discounted ? 'gold' : '',
      suffix: discounted && this.atmosphereState?.promoLabel
        ? ` • ${this.atmosphereState.promoLabel} (was ${basePrice}₾)`
        : '',
    };
  }

  _handleAtmosphereEvents(events) {
    if (!events || events.length === 0) return;
    const lena = this.npcs.find((n) => n.id === 'npc_jukebox');
    const igor = this.npcs.find((n) => n.id === 'npc_regular');
    const alexey = this.npcs.find((n) => n.id === 'npc_buddy');

    for (const ev of events) {
      if (ev.kind === 'happy_hour_start') {
        this.sound.playCheers();
        this.hud.pushToast(ev.label, 'legend', 3.6);
        if (this.bartender) {
          this.spawnBubble(this.bartender, "Mikhail 'grold'", 'Happy Hour starts now! 25% off every pour!', 'npc', 3.8);
        }
        if (lena) {
          this.spawnBubble(lena, 'Lena', 'Happy Hour, boys! Drinks and Chacha 25% off!', 'npc', 3.8);
        }
      } else if (ev.kind === 'phase_change') {
        this.hud.pushToast(ev.label, 'default', 3.0);
      } else if (ev.kind === 'rain_start' || ev.kind === 'rain_stop') {
        this.hud.pushToast(ev.label, ev.kind === 'rain_start' ? 'warning' : 'success', 3.0);
      } else if (ev.kind === 'match_kickoff') {
        this.sound.playCrowdCheer();
        this.hud.pushToast(`DINAMO BATUMI LIVE ON TV • -15% DRINKS`, 'success', 3.4);
        if (igor) {
          this.spawnBubble(igor, 'Igor', 'Dinamo Batumi is live on the TV! გაუმარჯოს!', 'npc', 3.2);
        }
      } else if (ev.kind === 'match_goal') {
        this.sound.playCrowdCheer();
        this.hud.pushToast(ev.label, 'legend', 3.4);
        if (this.bartender) {
          this.spawnBubble(this.bartender, "Mikhail 'grold'", `GOAL!! ${ev.match.homeScore}–${ev.match.awayScore} Dinamo Batumi!`, 'npc', 3.4);
        }
        if (alexey) {
          this.spawnBubble(alexey, 'Alexey', 'What a strike! Cheers to Batumi!', 'npc', 3.2);
        }
      } else if (ev.kind === 'match_save') {
        this.sound.playCrowdGroan();
        this.hud.pushToast(ev.label, 'warning', 2.8);
        if (igor) {
          this.spawnBubble(igor, 'Igor', 'Oooooh! So close — come on Dinamo!', 'npc', 3.0);
        }
      } else if (ev.kind === 'match_opponent_goal') {
        this.sound.playCrowdGroan();
        this.hud.pushToast(ev.label, 'warning', 3.2);
        if (igor) {
          this.spawnBubble(igor, 'Igor', 'Oof... pour another stout, we need a comeback.', 'npc', 3.2);
        }
      } else if (ev.kind === 'match_fulltime') {
        this.sound.playCrowdCheer();
        this.hud.pushToast(ev.label, 'success', 3.4);
      }
    }
  }

  _openBartenderMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const promoNote = this.atmosphereState?.promoLabel
      ? ` (${this.atmosphereState.promoLabel}!)`
      : '';
    const quote =
      (this.heat >= 2
        ? NPC_LINES.npc_bartender.wantedGreeting
        : this.buzz >= 45
          ? NPC_LINES.npc_bartender.drunkGreeting
          : NPC_LINES.npc_bartender.greeting) + promoNote;

    const options = BEER_MENU.map((beer) => this._barDrinkOption(beer));
    options.push(this._wineListOption(() => this._openWineMenu()));

    if (this.minigames) {
      options.push({
        title: 'Work a Pour Shift (+₾)',
        subtitle: 'Help Mikhail pour 3 pints — always pays 6₾ to 45₾! (0₾ entry)',
        swatch: '#f2be60',
        badge: 'EARN ₾',
        badgeClass: 'gold',
        onSelect: () => {
          const p = this.minigames.openPourShift({ buzz: this.buzz });
          this._runMinigamePromise(p, {
            label: 'POUR SHIFT',
            npc: this.bartender,
          });
        },
      });
    }

    this.hud.openMenu({
      kicker: 'BARTENDER • DRAFT MENU (GEL)',
      title: "Mikhail aka 'grold' — ბათუმი",
      quote,
      options,
      cash: this.cash,
    });
  }

  _barDrinkOption(beer) {
    const pm = this._promoPriceMeta(beer.price);
    return {
      title: beer.name,
      subtitle: `${beer.subtitle}${pm.suffix}`,
      swatch: beer.liquidColor,
      badge: pm.badge,
      badgeClass: pm.badgeClass,
      disabled: this.cash < pm.price,
      onSelect: () => {
        if (this.cash < pm.price) return;
        this.cash -= pm.price;
        this.pintsOrdered += beer.isWater ? 0 : 1;
        this.sound.playCashDing();
        setTimeout(() => this.sound.playBeerPour(), 90);
        this.equipDrink(beer);
        this.addRespect(beer.isWater ? 4 : 8);
        if (beer.starsDelta < 0) {
          this.heat = Math.max(0, this.heat + beer.starsDelta);
        }
        if (beer.isWater) {
          this.brawl?.heal(35);
          if (this.hangover > 0) {
            this.hangover = Math.max(0, this.hangover - 65);
            this.hud.pushToast('BORJOMI & KHACHAPURI! +35 HP • -65% HANGOVER', 'success', 3.0);
          } else {
            this.hud.pushToast('BORJOMI & KHACHAPURI! +35 HP', 'success', 2.4);
          }
        } else {
          this.hud.pushToast(`ORDER PLACED: ${beer.name.toUpperCase()}`, 'success', 2.4);
        }
        if (this.bartender) {
          this.bartender.talkingTimer = 2.0;
          this.spawnBubble(
            this.bartender,
            "Mikhail 'grold'",
            beer.isWater
              ? 'Smart call, Valeko! Cold Borjomi & Adjarian khachapuri.'
              : beer.id === 'stout'
                ? 'One Пинта Тёмное — გაუმარჯოს, Valeko!'
                : `Here is your ${beer.name}, Valeko. გაუმარჯოს!`,
            'npc',
            3.2
          );
        }
        this.closeMenu();
      },
    };
  }

  _wineListOption(open) {
    const from = Math.min(...WINE_MENU.map((w) => this._getDrinkPrice(w.price)));
    return {
      title: 'Wine List →',
      subtitle: WINE_MENU.map((w) => w.name).join(', '),
      swatch: WINE_MENU[0].liquidColor,
      badge: `from ${from}₾`,
      badgeClass: 'gold',
      onSelect: open,
    };
  }

  _openWineMenu(toBooth = false) {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const options = WINE_MENU.map((wine) => (toBooth ? this._boothDrinkOption(wine) : this._barDrinkOption(wine)));
    options.push({
      title: toBooth ? '← Back to Table Service' : '← Back to Draft Menu',
      subtitle: toBooth ? 'Pints, tasting flight, and Borjomi' : 'Pints, tasting flight, Borjomi, and Pour Shift',
      badge: 'BACK',
      onSelect: () => (toBooth ? this._openBoothTableOrderMenu() : this._openBartenderMenu()),
    });
    this.hud.openMenu({
      kicker: toBooth ? 'TABLE SERVICE • WINE LIST (GEL)' : 'BARTENDER • WINE LIST (GEL)',
      title: 'Georgian Wine — ღვინო',
      quote: `Saperavi for the brave, Rkatsiteli for the patient, house pour for the rent.${
        this.atmosphereState?.promoLabel ? ` (${this.atmosphereState.promoLabel}!)` : ''
      }`,
      options,
      cash: this.cash,
    });
  }

  _openJukeboxMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const options = [];
    // Put Live cliamp & Queue Controls right at the top (keys 1 and 2!)
    const liveTrack = JUKEBOX_TRACKS[0];
    const cs = this.sound.cliampStatus;
    const liveSub = !cs.online
      ? 'cliamp is offline — start cliamp locally to stream'
      : `${cs.state.toUpperCase()}: ${[cs.artist, cs.title].filter(Boolean).join(' — ') || 'Current queue'}`;
    options.push({
      title: `${liveTrack.name}${this.sound.trackIndex === 0 && this.sound.musicPlaying ? ' • PLAYING' : ''}`,
      subtitle: liveSub,
      swatch: '#6dff8e',
      badge: 'LIVE',
      badgeClass: 'gold',
      onSelect: () => {
        this.sound.setTrack(0, true);
        this.multiplayer?.sendEvent('jukebox', { trackIndex: 0 });
        this.addRespect(4);
        this.hud.pushToast(`NOW PLAYING: ${this.sound.getTrackLabel(JUKEBOX_TRACKS).toUpperCase()}`, 'default', 2.6);
        const lena = this.npcs.find((n) => n.id === 'npc_jukebox');
        if (lena) {
          lena.talkingTimer = 2.2;
          this.spawnBubble(lena, 'Lena', 'Piping live music straight from cliamp!', 'npc', 2.8);
        }
        this.closeMenu();
      },
    });
    options.push({
      title: 'cliamp Queue Controls →',
      subtitle: cs.online
        ? `Play/Pause, Prev, Next, Shuffle & pick from ${cs.queueLength || 'the'} track queue`
        : 'Start cliamp locally to control the queue',
      swatch: '#6dff8e',
      badge: 'QUEUE',
      disabled: !cs.online,
      onSelect: () => this._openCliampQueueMenu(),
    });
    for (const t of JUKEBOX_TRACKS.slice(1)) {
      options.push({
        title: `${t.name}${this.sound.trackIndex === t.id && this.sound.musicPlaying ? ' • PLAYING' : ''}`,
        subtitle: `${t.desc} (${t.bpm} BPM)`,
        swatch: t.id === 1 ? '#f2be60' : t.id === 2 ? '#4cc2c9' : '#e05344',
        badge: 'PLAY',
        badgeClass: 'gold',
        onSelect: () => {
          this.sound.setTrack(t.id, true);
          this.multiplayer?.sendEvent('jukebox', { trackIndex: t.id });
          this.addRespect(4);
          this.hud.pushToast(`NOW PLAYING: ${t.name.toUpperCase()}`, 'default', 2.4);
          const lena = this.npcs.find((n) => n.id === 'npc_jukebox');
          if (lena) {
            lena.talkingTimer = 2.2;
            this.spawnBubble(lena, 'Lena', `Yes!! ${t.name} hits different!`, 'npc', 2.8);
          }
          this.closeMenu();
        },
      });
    }
    options.push({
      title: this.sound.musicPlaying ? 'Pause Bar Music' : 'Resume Bar Music',
      subtitle: 'Mute or resume the in-game jukebox audio',
      badge: this.sound.musicPlaying ? 'OFF' : 'ON',
      onSelect: () => {
        this.sound.setTrack(this.sound.trackIndex, !this.sound.musicPlaying);
        this.closeMenu();
      },
    });

    this.hud.openMenu({
      kicker: 'VINTAGE JUKEBOX',
      title: 'Pick the Pub Soundtrack',
      quote: 'Warm brass glows against the walnut paneling. What plays next?',
      options,
      cash: this.cash,
    });
  }

  _openCliampQueueMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const cs = this.sound.cliampStatus;
    const nowText = [cs.artist, cs.title].filter(Boolean).join(' — ') || 'No active track';
    const act = async (action, toastText, keepOpen = true) => {
      try {
        await this.sound.controlCliamp(action);
        this.sound.playUiTick();
        this.hud.pushToast(toastText, 'default', 2.2);
        if (keepOpen) {
          setTimeout(() => {
            if (this.phase === 'menu') this._openCliampQueueMenu();
          }, 360);
        }
      } catch {
        this.hud.pushToast('CLIAMP CONTROL UNAVAILABLE', 'danger', 2.4);
      }
    };

    this.hud.openMenu({
      kicker: 'CLIAMP QUEUE • LIVE REMOTE',
      title: cs.state === 'playing' ? '♪ Playing from cliamp' : 'cliamp Queue Controls',
      quote: `${cs.state.toUpperCase()}: ${nowText}${cs.queueLength ? ` (${cs.index + 1}/${cs.queueLength})` : ''}`,
      options: [
        {
          title: cs.state === 'playing' ? 'Pause cliamp' : 'Play / Resume cliamp',
          subtitle: 'Toggle playback on the live cliamp deck',
          badge: cs.state === 'playing' ? 'PAUSE' : 'PLAY',
          badgeClass: 'gold',
          onSelect: () => act('toggle', cs.state === 'playing' ? 'CLIAMP PAUSED' : 'CLIAMP PLAYING'),
        },
        {
          title: 'Next Track →',
          subtitle: 'Skip to the next song in your cliamp queue',
          badge: 'NEXT',
          onSelect: () => act('next', 'CLIAMP: NEXT TRACK'),
        },
        {
          title: '← Previous Track',
          subtitle: 'Jump back to the previous song in your queue',
          badge: 'PREV',
          onSelect: () => act('prev', 'CLIAMP: PREVIOUS TRACK'),
        },
        {
          title: `Shuffle: ${cs.shuffle ? 'ON' : 'OFF'}`,
          subtitle: 'Toggle queue shuffle order in cliamp',
          badge: cs.shuffle ? 'ON' : 'OFF',
          onSelect: () => act('shuffle', `SHUFFLE ${cs.shuffle ? 'OFF' : 'ON'}`),
        },
        {
          title: 'Browse & Pick Queue Track →',
          subtitle: 'Scroll through the live cliamp queue and jump to any track',
          badge: 'LIST',
          badgeClass: 'gold',
          onSelect: () => this._openCliampTrackPicker(),
        },
        {
          title: '← Back to Jukebox',
          subtitle: 'Return to soundtrack selection',
          badge: 'BACK',
          onSelect: () => this._openJukeboxMenu(),
        },
      ],
      cash: this.cash,
    });
  }

  async _openCliampTrackPicker() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    let data;
    try {
      data = await this.sound.fetchCliampQueue();
    } catch {
      this.hud.pushToast('COULD NOT LOAD CLIAMP QUEUE', 'danger', 2.4);
      this._openCliampQueueMenu();
      return;
    }
    const items = Array.isArray(data.items) ? data.items : [];
    const curIdx = Number(data.currentIndex ?? this.sound.cliampStatus.index ?? -1);
    const options = [
      {
        title: '← Back to Queue Controls',
        subtitle: `${items.length} track(s) in queue — click any song to play it now`,
        badge: 'BACK',
        onSelect: () => this._openCliampQueueMenu(),
      },
    ];
    for (const it of items) {
      const isCur = it.index === curIdx;
      const mins = Math.floor((it.duration || 0) / 60);
      const secs = String(Math.floor((it.duration || 0) % 60)).padStart(2, '0');
      const dur = it.duration ? `${mins}:${secs}` : '';
      options.push({
        title: `${isCur ? '▶ ' : ''}${it.title}`,
        subtitle: [it.artist, it.album, dur].filter(Boolean).join(' • '),
        swatch: isCur ? '#6dff8e' : undefined,
        badge: isCur ? 'NOW' : `#${it.index + 1}`,
        badgeClass: isCur ? 'gold' : '',
        onSelect: async () => {
          try {
            await this.sound.controlCliamp('play', it.index);
            this.hud.pushToast(`♪ ${it.title.toUpperCase()}`, 'default', 2.6);
            const lena = this.npcs.find((n) => n.id === 'npc_jukebox');
            if (lena) {
              lena.talkingTimer = 2.2;
              this.spawnBubble(lena, 'Lena', `Spinning ${it.title}!`, 'npc', 2.8);
            }
            this.closeMenu();
          } catch {
            this.hud.pushToast('FAILED TO PLAY TRACK', 'danger', 2.4);
          }
        },
      });
    }
    if (this.phase === 'menu') {
      this.hud.openMenu({
        kicker: `CLIAMP QUEUE • ${items.length} TRACKS`,
        title: 'Pick a Track to Play',
        quote: 'Scroll the list and click any song to cue it on the Batumi jukebox.',
        options,
        cash: this.cash,
      });
    }
  }

  _nearbyAlexey() {
    if (!isAlexeyNearby(this.playerPos, this.npcs, alexeyTalkRadius(this.seatedSeat))) return null;
    return this.npcs.find((npc) => npc.id === 'npc_buddy') || null;
  }

  _openHeroBoothMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.focusOverride = new THREE.Vector3(-5.45, 0.9, 1.8);
    const options = [];
    const alexey = this._nearbyAlexey();

    if (this.seatedSeat) {
      options.push({
        title: 'Stand Up',
        subtitle: 'Leave the booth and walk the bar again',
        badge: 'E',
        onSelect: () => {
          this.closeMenu();
          this.standUp();
        },
      });
    } else if (this.boothSeating) {
      const photoSeat = this.boothSeating.getSeat(HERO_PHOTO_SEAT_ID);
      const sideSeat = this.boothSeating.getSeat(HERO_SIDE_SEAT_ID);
      if (photoSeat) {
        options.push({
          title: photoSeat.label,
          subtitle: 'Photo-angle camera behind the tasting flight',
          badge: 'SIT',
          onSelect: () => {
            this.closeMenu();
            this.sitInSeat(photoSeat);
          },
        });
      }
      if (sideSeat) {
        options.push({
          title: sideSeat.label,
          subtitle: 'Sit across from the flight board',
          badge: 'SIT',
          onSelect: () => {
            this.closeMenu();
            this.sitInSeat(sideSeat);
          },
        });
      }
    }

    options.push({
      title: 'Inspect Tasting Flight',
      subtitle: "Admire Alexey's board, sneak a sip, or order your own flight",
      swatch: '#c8a66e',
      badge: 'FLIGHT',
      badgeClass: 'gold',
      onSelect: () => this._openFlightMenu(),
    });

    if (alexey) {
      options.push({
        title: 'Talk to Alexey',
        subtitle: 'Toast, share khachapuri, or arm-wrestle for 15₾',
        swatch: '#6d2530',
        badge: 'CHAT',
        onSelect: () => this._openNpcMenu(alexey),
      });
    }

    if (this.partyFx) {
      options.push({
        title: 'Photo Mode',
        subtitle: 'Hide the HUD for a clean Booth #2 postcard (P / Esc to exit)',
        swatch: '#f2be60',
        badge: 'PHOTO',
        badgeClass: 'gold',
        onSelect: () => {
          this.closeMenu();
          this.setPhotoMode(true);
        },
      });
    }
    options.push(this._supraMenuOption(HERO_BOOTH_ID));

    this.hud.openMenu({
      kicker: 'BOOTH #2 • HERO TABLE',
      title: 'Flight, Drinks & Seats',
      quote: alexey
        ? 'Alexey watches the ПИНТА ТЕМНОЕ flight. Sit down, taste the board, or talk it over.'
        : 'Four tasting pours sit on pale pine. Sit down or inspect the flight board.',
      options,
      cash: this.cash,
    });
  }

  _boothTableState() {
    return this.boothTables?.state || null;
  }

  _openBoothTableMenu() {
    if (!this.seatedSeat || !isSideBooth(this.seatedSeat.boothId)) {
      this.standUp();
      return;
    }
    if (this.seatedSeat.boothId === BOOTH1_ID) this._openBooth1Menu();
    else this._openBooth3Menu();
  }

  _openBooth1Menu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.hud.openMenu({
      kicker: 'BOOTH #1 • REGULARS TABLE',
      title: 'Candle, Coasters & Nardi',
      quote: 'A quiet west-wall booth with a tent card, a napkin note, and a pocket nardi board.',
      options: [
        {
          title: 'Order a Pint to the Table',
          subtitle: "Mikhail 'grold' runs table service while you stay seated",
          swatch: '#2c1208',
          badge: 'MENU',
          onSelect: () => this._openBoothTableOrderMenu(),
        },
        {
          title: 'Read House Specials',
          subtitle: 'Tent card with tonight\'s pours, games, and Chacha',
          swatch: '#e0b15a',
          badge: this._boothTableState()?.specialsRead ? 'READ' : '+4 REP',
          badgeClass: 'gold',
          onSelect: () => this._readBoothSpecials(),
        },
        {
          title: 'Coasters & Napkin Note',
          subtitle: 'Flip the stack or read the crumpled booth note',
          swatch: '#1c2430',
          badge: 'LOOK',
          onSelect: () => this._openBooth1PaperMenu(),
        },
        {
          title: 'Settle In & Listen',
          subtitle: 'Quiet sit, lean in on nearby chatter, or slide a coaster',
          swatch: '#6b3a2a',
          badge: 'CHILL',
          onSelect: () => this._openBoothChillMenu(),
        },
        {
          title: 'Play Pub Nardi',
          subtitle: 'Race Igor to bear off five checkers',
          swatch: '#c9a15a',
          badge: 'BET',
          badgeClass: 'gold',
          onSelect: () => this._openNardiBetMenu(),
        },
        this._supraMenuOption(BOOTH1_ID),
        {
          title: 'Tip & Stand Up',
          subtitle: 'Leave 2₾ or 5₾, or just get back on your feet',
          swatch: '#c9a15a',
          badge: 'LEAVE',
          onSelect: () => this._openBoothLeaveMenu(),
        },
      ],
      cash: this.cash,
    });
  }

  _openBooth3Menu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const leftover = this._boothTableState()?.leftoverPresent;
    this.hud.openMenu({
      kicker: 'BOOTH #3 • DOOR TABLE',
      title: 'Watch the Boulevard Door',
      quote: 'South booth by the exit. A leftover pint sweats beside the candle.',
      options: [
        {
          title: 'People-Watch the Door',
          subtitle: 'Look toward Boris, wave at arrivals, or duck if you have stars',
          swatch: '#4cc2c9',
          badge: 'LOOK',
          onSelect: () => this._openBooth3WatchMenu(),
        },
        {
          title: leftover ? 'Leftover Pint' : 'Empty Ring on the Table',
          subtitle: leftover ? 'Sip it or send the glass back' : 'Someone already cleared that glass',
          swatch: '#2c1208',
          badge: leftover ? 'RISK' : 'GONE',
          badgeClass: leftover ? 'danger' : '',
          disabled: !leftover,
          onSelect: () => this._openBooth3LeftoverMenu(),
        },
        {
          title: 'Invite a Friend',
          subtitle: 'Save the spare seat and ping anyone online',
          swatch: '#2ec4b6',
          badge: 'SEAT',
          onSelect: () => this._inviteBoothFriend(),
        },
        {
          title: 'Leave Your Drink on the Table',
          subtitle: 'Park the pint, walk the boulevard, then come back for it',
          swatch: '#8fd5ff',
          badge: 'COAT',
          onSelect: () => this._parkBoothDrink(),
        },
        {
          title: 'Table Toast',
          subtitle: 'Raise a glass and pull nearby regulars into the booth',
          swatch: '#f2be60',
          badge: '+REP',
          badgeClass: 'gold',
          onSelect: () => this._boothTableToast(),
        },
        this._supraMenuOption(BOOTH3_ID),
        {
          title: 'More / Stand Up',
          subtitle: 'Listen, slide a coaster, tip, or leave the booth',
          swatch: '#c9a15a',
          badge: 'LEAVE',
          onSelect: () => this._openBoothChillMenu(true),
        },
      ],
      cash: this.cash,
    });
  }

  _openBoothTableOrderMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const options = BEER_MENU.map((beer) => this._boothDrinkOption(beer));
    options.push(this._wineListOption(() => this._openWineMenu(true)));
    this.hud.openMenu({
      kicker: 'BOOTH #1 • TABLE SERVICE',
      title: "Mikhail 'grold' Runs It Over",
      quote: 'Stay seated. The pint comes to the candle.',
      options,
      cash: this.cash,
    });
  }

  _boothDrinkOption(beer) {
    const pm = this._promoPriceMeta(beer.price);
    return {
      title: beer.name,
      subtitle: `${beer.subtitle} • table service${pm.suffix}`,
      swatch: beer.liquidColor,
      badge: pm.badge,
      badgeClass: pm.badgeClass,
      disabled: this.cash < pm.price,
      onSelect: () => this._orderDrinkToBooth(beer),
    };
  }

  _orderDrinkToBooth(beer) {
    const price = this._getDrinkPrice(beer?.price ?? 0);
    if (!beer || this.cash < price) return;
    this.cash -= price;
    this.pintsOrdered += beer.isWater ? 0 : 1;
    this.sound.playCashDing();
    setTimeout(() => this.sound.playBeerPour(), 90);
    this.equipDrink(beer);
    this.addRespect(beer.isWater ? 6 : 10);
    if (beer.starsDelta < 0) this.heat = Math.max(0, this.heat + beer.starsDelta);
    if (beer.isWater) {
      this.brawl?.heal(35);
      if (this.hangover > 0) this.hangover = Math.max(0, this.hangover - 65);
    }
    const boothZ = this.seatedSeat?.boothId === BOOTH3_ID ? 4.0 : -0.5;
    if (this.bartender) {
      this.bartender.errand = { x: -4.35, z: boothZ, ttl: 7.5 };
      this.bartender.talkingTimer = 2.4;
      this.spawnBubble(
        this.bartender,
        "Mikhail 'grold'",
        beer.isWater ? 'Borjomi for the booth, Valeko. Smart.' : `Table service — ${beer.name}, გაუმარჯოს!`,
        'npc',
        3.2
      );
    }
    this.hud.pushToast(`TABLE SERVICE: ${beer.name.toUpperCase()}`, 'success', 2.4);
    this.closeMenu();
  }

  _readBoothSpecials() {
    const state = this._boothTableState();
    const first = state && !state.specialsRead;
    if (state) state.specialsRead = true;
    if (first) this.addRespect(4);
    this.spawnPlayerBubble(HOUSE_SPECIALS[0], 3.2);
    this.hud.pushToast(first ? 'HOUSE SPECIALS • +4 RESPECT' : 'HOUSE SPECIALS', first ? 'success' : 'default', 2.4);
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.hud.openMenu({
      kicker: 'BOOTH #1 • TENT CARD',
      title: 'Tonight at Pinta',
      quote: HOUSE_SPECIALS.join(' '),
      options: [
        {
          title: 'Order Table Service',
          subtitle: 'Open the booth drink list',
          badge: 'MENU',
          onSelect: () => this._openBoothTableOrderMenu(),
        },
        {
          title: 'Back to the Table',
          subtitle: 'Return to Booth #1 options',
          onSelect: () => this._openBooth1Menu(),
        },
      ],
      cash: this.cash,
    });
  }

  _openBooth1PaperMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.hud.openMenu({
      kicker: 'BOOTH #1 • TABLE CLUTTER',
      title: 'Coasters and a Napkin',
      quote: 'Somebody left a stack of black Pinta coasters and a folded napkin.',
      options: [
        {
          title: 'Flip a Coaster',
          subtitle: 'Read the next line stamped on the stack',
          badge: 'FLIP',
          onSelect: () => this._flipBoothCoaster(false),
        },
        {
          title: 'Read the Napkin Note',
          subtitle: 'A regular left a warning about leftover glasses',
          badge: this._boothTableState()?.napkinRead ? 'READ' : '+6 REP',
          badgeClass: 'gold',
          onSelect: () => this._readBoothNapkin(),
        },
        {
          title: 'Back to the Table',
          subtitle: 'Return to Booth #1 options',
          onSelect: () => this._openBooth1Menu(),
        },
      ],
      cash: this.cash,
    });
  }

  _flipBoothCoaster(fromBooth3 = false) {
    const state = this._boothTableState();
    if (!state) return;
    const line = nextCoasterLine(state);
    this.sound.playUiTick();
    this.spawnPlayerBubble(line, 3.0);
    this.hud.pushToast('COASTER FLIPPED', 'default', 1.8);
    if (fromBooth3) this._openBoothChillMenu(true);
    else this._openBooth1PaperMenu();
  }

  _readBoothNapkin() {
    const state = this._boothTableState();
    const first = state && !state.napkinRead;
    if (state) state.napkinRead = true;
    if (first) this.addRespect(6);
    this.spawnPlayerBubble(NAPKIN_NOTE, 3.6);
    this.hud.pushToast(first ? 'NAPKIN NOTE • +6 RESPECT' : 'NAPKIN NOTE', first ? 'success' : 'default', 2.4);
    this._openBooth1PaperMenu();
  }

  _openBoothChillMenu(fromBooth3 = false) {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.hud.openMenu({
      kicker: fromBooth3 ? 'BOOTH #3 • SMALL MOVES' : 'BOOTH #1 • SETTLE IN',
      title: fromBooth3 ? 'Listen, Tip, or Leave' : 'Quiet Booth',
      quote: fromBooth3
        ? 'The door booth still hears the whole room.'
        : 'Stay long enough and the stout fog lifts a little.',
      options: [
        {
          title: fromBooth3 ? 'Order a Pint to the Table' : 'Settle In',
          subtitle: fromBooth3
            ? "Mikhail 'grold' runs table service to Booth #3"
            : 'Stay seated for a quiet-sit reward, then listen if you want',
          badge: fromBooth3 ? 'MENU' : 'WAIT',
          onSelect: () => (fromBooth3 ? this._openBoothTableOrderMenu() : this._settleInBooth()),
        },
        {
          title: 'Lean In and Listen',
          subtitle: 'Pick up nearby chatter without leaving the cushion',
          badge: '+3 REP',
          onSelect: () => this._listenFromBooth(fromBooth3),
        },
        {
          title: 'Slide a Coaster',
          subtitle: 'A small fidget. The candle flickers.',
          badge: 'FIDGET',
          onSelect: () => this._flipBoothCoaster(fromBooth3),
        },
        {
          title: 'Leave a 2₾ Tip',
          subtitle: 'Small respect for the table',
          badge: '2₾',
          disabled: this.cash < 2,
          onSelect: () => this._leaveBoothTip(2, fromBooth3),
        },
        {
          title: 'Leave a 5₾ Tip',
          subtitle: 'A proper booth tip',
          badge: '5₾',
          disabled: this.cash < 5,
          onSelect: () => this._leaveBoothTip(5, fromBooth3),
        },
        {
          title: 'Stand Up',
          subtitle: 'Back to the aisle',
          onSelect: () => {
            this.closeMenu();
            this.standUp();
          },
        },
      ],
      cash: this.cash,
    });
  }

  _settleInBooth() {
    const state = this._boothTableState();
    if (state?.quietSitRewarded) {
      this.hud.pushToast('ALREADY SETTLED IN THIS ROUND', 'default', 1.8);
    } else {
      const left = Math.max(0, 18 - (state?.quietSitTime || 0));
      this.hud.pushToast(`SETTLE IN • ${Math.ceil(left)}s OF QUIET`, 'default', 2.2);
      this.spawnPlayerBubble('No rush. Let the booth do the work.', 2.4);
    }
    this.closeMenu();
  }

  _listenFromBooth(fromBooth3 = false) {
    const state = this._boothTableState();
    if (state && this.time < state.listenReadyAt) {
      this.hud.pushToast('STILL LISTENING...', 'default', 1.4);
      this.closeMenu();
      return;
    }
    let nearest = null;
    let best = 6.2;
    for (const npc of this.npcs) {
      const d = Math.hypot(this.playerPos.x - npc.pos.x, this.playerPos.z - npc.pos.z);
      if (d < best) {
        best = d;
        nearest = npc;
      }
    }
    if (!nearest) {
      this.hud.pushToast('THE BOOTHS ARE QUIET', 'default', 1.8);
      this.closeMenu();
      return;
    }
    const lines =
      NPC_LINES[nearest.id]?.ambient ||
      NPC_LINES[nearest.id]?.drunkLines ||
      [NPC_LINES[nearest.id]?.greeting || '...'];
    const line = lines[Math.floor(Math.random() * lines.length)] || '...';
    nearest.talkingTimer = 2.0;
    this.spawnBubble(nearest, nearest.name, line, nearest.id === 'npc_bouncer' ? 'bouncer' : 'npc', 3.0);
    this.addRespect(3);
    if (state) state.listenReadyAt = this.time + 8;
    this.hud.pushToast(`LISTENED TO ${nearest.name.toUpperCase()} • +3 RESPECT`, 'success', 2.2);
    this.closeMenu();
  }

  _leaveBoothTip(amount, fromBooth3 = false) {
    if (this.cash < amount) return;
    this.cash -= amount;
    this.addRespect(amount >= 5 ? 10 : 4);
    this.sound.playCashDing();
    this.hud.pushToast(`TIP ${amount}₾ • +${amount >= 5 ? 10 : 4} RESPECT`, 'success', 2.2);
    this.spawnPlayerBubble(amount >= 5 ? 'Keep the booth warm.' : 'For the candle.', 2.2);
    this.closeMenu();
  }

  _openNardiBetMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const igor = this.npcs.find((n) => n.id === 'npc_regular');
    this.hud.openMenu({
      kicker: 'BOOTH #1 • PUB NARDI',
      title: 'Pick a Stake',
      quote: igor
        ? 'Igor slides onto the opposite bench. Five checkers, no hitting, first to bear off.'
        : 'A spare nardi board waits by the candle.',
      options: [10, 15, 20].map((bet) => ({
        title: `Play for ${bet}₾`,
        subtitle: 'Win the stake back plus Respect. Loss costs the bet.',
        badge: `${bet}₾`,
        disabled: this.cash < bet,
        onSelect: () => {
          this.closeMenu();
          if (!this.minigames) return;
          const p = this.minigames.openNardi({ cash: this.cash, bet, buzz: this.buzz, opponentName: 'Igor' });
          this._runMinigamePromise(p, { label: 'NARDI', npc: igor });
          p.then((res) => {
            if (res?.won && this.boothTables) this.boothTables.state.nardiWins += 1;
          });
        },
      })),
      cash: this.cash,
    });
  }

  _openBooth3WatchMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.focusOverride = new THREE.Vector3(-0.2, 1.15, 5.2);
    const borisNear =
      this.bouncer && Math.hypot(this.bouncer.pos.x - this.playerPos.x, this.bouncer.pos.z - this.playerPos.z) < 4.5;
    this.hud.openMenu({
      kicker: 'BOOTH #3 • DOOR WATCH',
      title: 'People-Watch',
      quote: borisNear
        ? 'Boris is working the door. The boulevard glow leaks under the frame.'
        : 'The south door keeps opening on Black Sea air.',
      options: [
        {
          title: 'Watch the Door',
          subtitle: 'Take in who comes and goes',
          badge: '+4 REP',
          badgeClass: 'gold',
          onSelect: () => {
            this.addRespect(4);
            this.spawnPlayerBubble(
              this.heat >= 2 ? 'If I stay small, maybe Boris walks past.' : 'Best seat for watching Batumi come in.',
              2.8
            );
            this.hud.pushToast('DOOR WATCH • +4 RESPECT', 'success', 2.0);
            this.closeMenu();
          },
        },
        {
          title: 'Wave at Arrivals',
          subtitle: 'A small hello toward the entrance',
          badge: 'WAVE',
          onSelect: () => {
            this.waveTimer = 1.4;
            this.multiplayer?.sendEvent('wave', { x: this.playerPos.x, z: this.playerPos.z });
            this.spawnPlayerBubble('Welcome in — booth three is open!', 2.4);
            this.addRespect(2);
            this.closeMenu();
          },
        },
        {
          title: 'Duck Down',
          subtitle: this.heat > 0 ? 'Hide in the booth and cool trouble faster' : 'No stars to hide from, but the cushion is deep',
          badge: this.heat > 0 ? 'HIDE' : 'REST',
          onSelect: () => this._hideInBooth3(),
        },
        {
          title: 'Back to the Table',
          subtitle: 'Return to Booth #3 options',
          onSelect: () => this._openBooth3Menu(),
        },
      ],
      cash: this.cash,
    });
  }

  _hideInBooth3() {
    const state = this._boothTableState();
    if (state) state.hidingTimer = 6.5;
    if (this.heat > 0) {
      this.heat = Math.max(0, this.heat - 0.55);
      this.hud.pushToast('DUCKED INTO BOOTH #3 • TROUBLE COOLS', 'success', 2.4);
      this.spawnPlayerBubble('Just a regular in the corner. Nothing to see.', 2.6);
    } else {
      this.hud.pushToast('YOU SINK INTO THE CUSHION', 'default', 1.8);
    }
    this.closeMenu();
  }

  _openBooth3LeftoverMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.hud.openMenu({
      kicker: 'BOOTH #3 • LEFTOVER PINT',
      title: 'Half a Stout, Still Cold',
      quote: 'Nobody claimed it. Boris would rather you did not.',
      options: [
        {
          title: 'Sneak the Last Sip',
          subtitle: 'Free taste, extra buzz, and a star of risk',
          badge: 'RISK',
          badgeClass: 'danger',
          onSelect: () => this._sipLeftoverPint(),
        },
        {
          title: 'Send It Back',
          subtitle: 'Wave Mikhail over and clear the glass properly',
          badge: '+REP',
          badgeClass: 'gold',
          onSelect: () => this._sendLeftoverBack(),
        },
        {
          title: 'Back to the Table',
          subtitle: 'Return to Booth #3 options',
          onSelect: () => this._openBooth3Menu(),
        },
      ],
      cash: this.cash,
    });
  }

  _sipLeftoverPint() {
    const state = this._boothTableState();
    if (!state?.leftoverPresent) return;
    state.leftoverPresent = false;
    this.sound.playGulp();
    this.buzz = THREE.MathUtils.clamp(this.buzz + 8, 0, 100);
    this.addRespect(6);
    this.addHeat(1.0, 'BORIS SAW THE LEFTOVER SIP! +1 STAR');
    this.spawnPlayerBubble('*sip* Still tastes like someone else\'s night.', 2.6);
    this.closeMenu();
    if (this.buzz >= GAME_TUNING.wastedBuzz) this.triggerWastedSequence();
  }

  _sendLeftoverBack() {
    const state = this._boothTableState();
    if (!state?.leftoverPresent) return;
    state.leftoverPresent = false;
    this.addRespect(10);
    this.heat = Math.max(0, this.heat - 0.35);
    if (this.bartender) {
      this.bartender.errand = { x: -4.35, z: 4.0, ttl: 6.5 };
      this.spawnBubble(this.bartender, "Mikhail 'grold'", 'Good eye. I will clear that glass.', 'npc', 2.8);
    }
    this.hud.pushToast('GLASS SENT BACK • +10 RESPECT', 'success', 2.3);
    this.closeMenu();
  }

  _inviteBoothFriend() {
    const state = this._boothTableState();
    if (state) state.reservedSeat = true;
    const friends = this.multiplayer?.getRemotePlayers?.() || [];
    this.multiplayer?.sendEvent('booth_invite', {
      text: 'Booth #3 seat saved',
      x: this.playerPos.x,
      z: this.playerPos.z,
    });
    this.spawnPlayerBubble(
      friends.length ? 'Saved you the side seat at booth three!' : 'Seat is saved. Bring a friend next round.',
      2.8
    );
    this.hud.pushToast(
      friends.length ? `INVITE SENT • ${friends.length} ONLINE` : 'SEAT SAVED AT BOOTH #3',
      'success',
      2.4
    );
    this.addRespect(friends.length ? 4 : 2);
    this.closeMenu();
  }

  _parkBoothDrink() {
    const state = this._boothTableState();
    if (!state) return;
    if (state.parkedDrink) {
      this._handleParkedDrinkPrompt();
      return;
    }
    if (!this.heldDrink) {
      this.hud.pushToast('ORDER A PINT BEFORE YOU PARK ONE', 'default', 2.0);
      this.closeMenu();
      return;
    }
    parkHeldDrink(state, this.heldDrink);
    this.clearHeldDrink();
    this.hud.pushToast('DRINK LEFT ON BOOTH #3', 'default', 2.2);
    this.spawnPlayerBubble('I will be right back. Nobody touch that glass.', 2.6);
    this.closeMenu();
  }

  _handleParkedDrinkPrompt() {
    const state = this._boothTableState();
    if (!state) return;
    if (state.parkedCleared && !state.parkedDrink) {
      state.parkedCleared = false;
      this.hud.pushToast('YOUR DRINK WAS CLEARED', 'warning', 2.2);
      this.spawnPlayerBubble('Table is empty. Boris does not do lost-and-found.', 2.6);
      return;
    }
    const parked = takeParkedDrink(state);
    if (!parked) {
      this.hud.pushToast('NOTHING WAITING ON THE TABLE', 'default', 1.6);
      return;
    }
    const beer = findDrink(parked.id) || {
      ...parked,
      sips: parked.maxSips,
      price: 0,
    };
    this.equipDrink(beer, parked);
    this.hud.pushToast(`PICKED UP ${String(parked.name).toUpperCase()}`, 'success', 2.0);
    this.spawnPlayerBubble('Still cold. Good.', 2.0);
  }

  _boothTableToast() {
    this.waveTimer = 1.4;
    this.multiplayer?.sendEvent('wave', { x: this.playerPos.x, z: this.playerPos.z });
    this.spawnPlayerBubble(this.heldDrink ? 'Gaumarjos from booth three!' : 'Raise whatever you have — gaumarjos!', 2.6);
    let pulled = 0;
    for (const npc of this.npcs) {
      const d = Math.hypot(this.playerPos.x - npc.pos.x, this.playerPos.z - npc.pos.z);
      if (d > 6.4 || npc.id === 'npc_bartender') continue;
      if (npc.id === 'npc_bouncer' && this.bouncerChasing) continue;
      npc.talkingTimer = 2.2;
      npc.errand = { x: -4.4, z: 4.0, ttl: 5.5 };
      this.spawnBubble(npc, npc.name, 'Gaumarjos, Valeko!', npc.id === 'npc_bouncer' ? 'bouncer' : 'npc', 2.8);
      pulled += 1;
    }
    this.addRespect(pulled ? 6 + pulled : 3);
    this.sound.playCheers();
    this.hud.pushToast(pulled ? `TABLE TOAST • ${pulled} JOINED` : 'TABLE TOAST', 'success', 2.2);
    this.closeMenu();
  }

  _highTopTableState() {
    return this.highTopTables?.state || null;
  }

  _getHighTopDef(tableId) {
    return this.highTopTables?.defs?.find((d) => d.id === tableId) || null;
  }

  _openHighTopMenu(tableId) {
    const state = this._highTopTableState();
    const def = this._getHighTopDef(tableId);
    const entry = getHighTopEntry(state, tableId);
    if (!state || !def || !entry) return;

    this.phase = 'menu';
    this.hud.setPhase('menu');
    const parked = entry.parkedDrink;
    const held = this.heldDrink;
    const nearbyRegulars = findNearbyHighTopRegulars(def, this.npcs);
    const snackWait = Math.ceil(state.snackCooldown || 0);
    const fidgetWait = Math.ceil(state.coasterFidgetCooldown || 0);
    const wagerWait = Math.ceil(state.coasterWagerCooldown || 0);
    const toastWait = Math.ceil(state.toastCooldown || 0);

    let drinkOption;
    if (parked && held) {
      drinkOption = {
        title: `Swap Drinks (Take ${parked.name})`,
        subtitle: `Park ${held.name} (${held.sipsLeft}/${held.maxSips} sips) • pick up ${parked.name} (${parked.sipsLeft}/${parked.maxSips} sips)`,
        swatch: parked.liquidColor || '#b95516',
        badge: 'SWAP',
        badgeClass: 'gold',
        onSelect: () => this._parkOrPickHighTopDrink(tableId),
      };
    } else if (parked) {
      drinkOption = {
        title: `Pick Up ${parked.name}`,
        subtitle: `${parked.sipsLeft}/${parked.maxSips} sips left waiting on the brass coaster`,
        swatch: parked.liquidColor || '#b95516',
        badge: 'TAKE',
        badgeClass: 'gold',
        onSelect: () => this._parkOrPickHighTopDrink(tableId),
      };
    } else if (held) {
      drinkOption = {
        title: `Set Down ${held.name}`,
        subtitle: `Keep ${held.sipsLeft}/${held.maxSips} sips here while you throw darts, dance, or step out`,
        swatch: held.liquidColor || '#2c1208',
        badge: 'PARK',
        onSelect: () => this._parkOrPickHighTopDrink(tableId),
      };
    } else if (entry.parkedCleared) {
      drinkOption = {
        title: 'Check the Empty Ring',
        subtitle: 'Boris cleared your unattended glass after trouble hit 2★',
        swatch: '#8c9aa8',
        badge: 'CLEARED',
        badgeClass: 'danger',
        onSelect: () => this._parkOrPickHighTopDrink(tableId),
      };
    } else {
      drinkOption = {
        title: 'Set Down Drink',
        subtitle: 'Order a pint or wine first, then park it between games',
        swatch: '#5b341d',
        badge: 'EMPTY',
        disabled: true,
        onSelect: () => {},
      };
    }

    const coasterReady = fidgetWait <= 0 || (nearbyRegulars.length > 0 && wagerWait <= 0 && this.cash >= COASTER_WAGER);
    const toastBadge = toastWait > 0 ? `${toastWait}S` : nearbyRegulars.length > 0 ? '+4 REP' : '+2 REP';
    const quoteParts = [
      parked ? `${parked.name} parked (${parked.sipsLeft}/${parked.maxSips} sips)` : 'Salted nuts bowl & brass drink ring',
      nearbyRegulars.length
        ? `${nearbyRegulars.map((n) => n.name).join(', ')} within toast reach`
        : 'Regulars out of reach — wave anyway',
    ];

    this.hud.openMenu({
      kicker: `${def.name.toUpperCase()} • STANDING TABLE`,
      title: 'Park Drink, Nuts & Coaster',
      quote: quoteParts.join(' • '),
      options: [
        drinkOption,
        {
          title: 'Grab Bar Nuts / Semichki',
          subtitle:
            snackWait > 0
              ? `Bowl refilling — fresh handful ready in ${snackWait}s`
              : `Complimentary handful • ${SNACK_BUZZ_DELTA}% Buzz, +${SNACK_HP_DELTA} HP`,
          swatch: '#c48f48',
          badge: snackWait > 0 ? `${snackWait}S` : 'FREE',
          badgeClass: snackWait > 0 ? '' : 'gold',
          disabled: snackWait > 0,
          onSelect: () => this._grabHighTopSnack(tableId),
        },
        {
          title: 'Coaster Flick',
          subtitle: nearbyRegulars.length
            ? `Fidget flip (+2 REP) or ${COASTER_WAGER}₾ friendly toss vs ${nearbyRegulars[0].name}`
            : 'Quick flick off the rim for +2 Respect (no patrons close for wager)',
          swatch: '#1b2636',
          badge: coasterReady ? 'FLICK' : `${Math.max(1, fidgetWait)}S`,
          onSelect: () => this._openHighTopCoasterMenu(tableId),
        },
        {
          title: nearbyRegulars.length
            ? `Toast ${nearbyRegulars.map((n) => n.name).join(' & ')}`
            : 'Raise a Toast',
          subtitle:
            toastWait > 0
              ? `Catch your breath — ready again in ${toastWait}s`
              : nearbyRegulars.length
                ? 'Wave & clink with nearby regulars passing the table'
                : 'Clink the air and keep spirits high',
          swatch: '#f2be60',
          badge: toastBadge,
          badgeClass: toastWait > 0 ? '' : 'gold',
          disabled: toastWait > 0,
          onSelect: () => this._toastHighTopRegulars(tableId),
        },
      ],
      cash: this.cash,
    });
    this.focusOverride = new THREE.Vector3(def.x, HIGHTOP_TOP_Y + 0.06, def.z);
  }

  _parkOrPickHighTopDrink(tableId) {
    const state = this._highTopTableState();
    const def = this._getHighTopDef(tableId);
    const entry = getHighTopEntry(state, tableId);
    if (!state || !def || !entry) return;

    if (entry.parkedDrink && this.heldDrink) {
      const res = swapHighTopDrink(state, tableId, this.heldDrink);
      if (!res.ok) return;
      const beer = findDrink(res.pickedUp.id) || {
        ...res.pickedUp,
        sips: res.pickedUp.maxSips,
        price: 0,
      };
      this.equipDrink(beer, res.pickedUp);
      this.sound?.playGlassClink?.(0.75);
      this.hud.pushToast(`SWAPPED FOR ${String(res.pickedUp.name).toUpperCase()}`, 'success', 2.2);
      this.spawnPlayerBubble(`Parked ${res.parked.name}, back on ${res.pickedUp.name}.`, 2.4);
      this.closeMenu();
      return;
    }

    if (entry.parkedDrink) {
      const parked = takeHighTopDrink(state, tableId);
      if (!parked) return;
      const beer = findDrink(parked.id) || {
        ...parked,
        sips: parked.maxSips,
        price: 0,
      };
      this.equipDrink(beer, parked);
      this.sound?.playGlassClink?.(0.7);
      this.hud.pushToast(`PICKED UP ${String(parked.name).toUpperCase()}`, 'success', 2.0);
      this.spawnPlayerBubble(`Still cold (${parked.sipsLeft}/${parked.maxSips} sips left).`, 2.2);
      this.closeMenu();
      return;
    }

    if (this.heldDrink) {
      const res = parkHighTopDrink(state, tableId, this.heldDrink);
      if (!res.ok) return;
      this.clearHeldDrink();
      this.sound?.playGlassClink?.(0.55);
      this.hud.pushToast(`${String(res.drink.name).toUpperCase()} PARKED ON ${def.name.toUpperCase()}`, 'default', 2.2);
      this.spawnPlayerBubble('Setting this down right beside the candle.', 2.2);
      this.closeMenu();
      return;
    }

    if (clearHighTopClearedFlag(state, tableId)) {
      this.hud.pushToast('BORIS CLEARED YOUR DRINK', 'warning', 2.2);
      this.spawnPlayerBubble('Only a wet ring left. Should have kept under two stars.', 2.6);
      this.closeMenu();
    }
  }

  _grabHighTopSnack(tableId) {
    const state = this._highTopTableState();
    if (!state) return;
    const bs = this.brawl?.getState?.();
    const res = claimHighTopSnack(state, tableId, {
      buzz: this.buzz,
      hp: bs ? bs.health : 100,
      maxHp: bs ? bs.maxHealth : 100,
    });
    if (!res.ok) {
      this.hud.pushToast(
        res.reason === 'cooldown' ? `NUTS BOWL REFILLING (${res.waitSec}S)` : 'NO SNACK BOWL HERE',
        'default',
        2.0
      );
      this.closeMenu();
      return;
    }
    this.buzz = res.buzz;
    if (res.hpDelta > 0) this.brawl?.heal?.(res.hpDelta);
    this.sound?.playSnackCrunch?.();
    const parts = [];
    const buzzDrop = Math.round(Math.abs(res.buzzDelta));
    const hpGain = Math.round(res.hpDelta);
    if (res.buzzDelta < 0) parts.push(buzzDrop > 0 ? `-${buzzDrop}% BUZZ` : 'BUZZ EASED');
    if (hpGain > 0) parts.push(`+${hpGain} HP`);
    this.hud.pushToast(`BAR NUTS • ${parts.length ? parts.join(' • ') : 'SALTY & CRISP'}`, 'success', 2.3);
    this.spawnPlayerBubble(res.line, 2.5);
    this.closeMenu();
  }

  _openHighTopCoasterMenu(tableId) {
    const state = this._highTopTableState();
    const def = this._getHighTopDef(tableId);
    if (!state || !def) return;
    const nearbyRegulars = findNearbyHighTopRegulars(def, this.npcs);
    const opponent = nearbyRegulars[0] || null;
    const fidgetWait = Math.ceil(state.coasterFidgetCooldown || 0);
    const wagerWait = Math.ceil(state.coasterWagerCooldown || 0);

    const wagerDisabled = !opponent || this.cash < COASTER_WAGER || wagerWait > 0;
    const wagerSubtitle = !opponent
      ? 'Wait for Igor, Alexey, or Lena to pass within reach'
      : this.cash < COASTER_WAGER
        ? `Need ${COASTER_WAGER}₾ for a friendly flip`
        : wagerWait > 0
          ? `Ready for another wager in ${wagerWait}s`
          : `Even-odds rim flip vs ${opponent.name} • win +${COASTER_WAGER}₾ & +3 REP`;

    this.hud.openMenu({
      kicker: `${def.name.toUpperCase()} • COASTER FLICK`,
      title: 'Flick a Pinta Coaster',
      quote: 'Catch the brass rim clean — or challenge a passing regular for a friendly fiver.',
      options: [
        {
          title: 'Quick Fidget Flip',
          subtitle:
            fidgetWait > 0
              ? `Resetting the stack — ready in ${fidgetWait}s`
              : 'Free flick toward the rim for +2 Respect on a clean landing',
          swatch: '#1b2636',
          badge: fidgetWait > 0 ? `${fidgetWait}S` : 'FREE',
          badgeClass: fidgetWait > 0 ? '' : 'gold',
          disabled: fidgetWait > 0,
          onSelect: () => this._flickHighTopCoaster(tableId, 'fidget'),
        },
        {
          title: opponent ? `${COASTER_WAGER}₾ Friendly Flip vs ${opponent.name}` : `${COASTER_WAGER}₾ Friendly Flip`,
          subtitle: wagerSubtitle,
          swatch: '#d4a64a',
          badge: wagerWait > 0 ? `${wagerWait}S` : `${COASTER_WAGER}₾`,
          badgeClass: wagerDisabled ? '' : 'gold',
          disabled: wagerDisabled,
          onSelect: () => this._flickHighTopCoaster(tableId, 'wager'),
        },
        {
          title: 'Back to Table',
          subtitle: 'Return to drink, snacks, and toast options',
          swatch: '#5b341d',
          badge: 'BACK',
          onSelect: () => this._openHighTopMenu(tableId),
        },
      ],
      cash: this.cash,
    });
  }

  _flickHighTopCoaster(tableId, mode) {
    const state = this._highTopTableState();
    const def = this._getHighTopDef(tableId);
    if (!state || !def) return;
    const nearbyRegulars = findNearbyHighTopRegulars(def, this.npcs);
    const opponent = mode === 'wager' ? nearbyRegulars[0] || null : null;
    const res = resolveCoasterFlick(state, tableId, {
      mode,
      cash: this.cash,
      nearbyPatronName: opponent ? opponent.name : null,
    });
    if (!res.ok) {
      const msg =
        res.reason === 'no_patron'
          ? 'NO REGULAR CLOSE ENOUGH FOR A WAGER'
          : res.reason === 'insufficient_cash'
            ? `NEED ${COASTER_WAGER}₾ TO FLIP`
            : `COASTER READY IN ${res.waitSec}S`;
      this.hud.pushToast(msg, 'warning', 2.0);
      this.closeMenu();
      return;
    }

    this.sound?.playCoasterFlick?.(res.landed);
    if (res.cashDelta !== 0) {
      this.cash = Math.max(0, this.cash + res.cashDelta);
      if (res.cashDelta > 0) this.sound?.playCashDing?.();
    }
    if (res.respectDelta > 0) this.addRespect(res.respectDelta);

    if (mode === 'fidget') {
      if (res.landed) {
        this.hud.pushToast(`CLEAN RIM LANDING! +${res.respectDelta} RESPECT`, 'success', 2.2);
        this.spawnPlayerBubble('Right on the brass rim. Wrist still works.', 2.2);
      } else {
        this.hud.pushToast('COASTER WOBBLED OFF THE RIM', 'default', 2.0);
        this.spawnPlayerBubble('Draft from the window got that one.', 2.1);
      }
    } else if (res.won) {
      this.hud.pushToast(`COASTER WIN vs ${opponent.name.toUpperCase()} • +${COASTER_WAGER}₾`, 'success', 2.4);
      this.spawnPlayerBubble(`Clean flip, ${opponent.name}! Hand over the fiver.`, 2.4);
      if (opponent) {
        opponent.talkingTimer = 2.0;
        this.spawnBubble(opponent, opponent.name, 'Fair flick, Valeko. Next round is mine.', 'npc', 2.4);
      }
    } else {
      this.hud.pushToast(`COASTER MISS vs ${opponent.name.toUpperCase()} • -${COASTER_WAGER}₾`, 'warning', 2.4);
      this.spawnPlayerBubble('Rims are slippery tonight...', 2.2);
      if (opponent) {
        opponent.talkingTimer = 2.0;
        this.spawnBubble(opponent, opponent.name, 'Easy five lari! Watch the brass edge.', 'npc', 2.4);
      }
    }
    this.closeMenu();
  }

  _toastHighTopRegulars(tableId) {
    const state = this._highTopTableState();
    const def = this._getHighTopDef(tableId);
    if (!state || !def) return;
    const nearbyRegulars = findNearbyHighTopRegulars(def, this.npcs);
    const res = claimHighTopToast(state, tableId, nearbyRegulars.length);
    if (!res.ok) {
      this.hud.pushToast(`TOAST READY IN ${res.waitSec}S`, 'default', 1.8);
      this.closeMenu();
      return;
    }

    this.waveTimer = 1.2;
    this.multiplayer?.sendEvent('wave', { x: this.playerPos.x, z: this.playerPos.z });
    this.sound?.playGlassClink?.(0.9);
    for (const npc of nearbyRegulars) {
      npc.talkingTimer = 2.0;
      this.spawnBubble(npc, npc.name, 'Gaumarjos, Valeko!', 'npc', 2.4);
    }
    this.addRespect(res.respectDelta);
    this.spawnPlayerBubble(
      nearbyRegulars.length
        ? `Gaumarjos, ${nearbyRegulars.map((n) => n.name).join(' & ')}!`
        : 'To the Batumi night — gaumarjos!',
      2.4
    );
    this.hud.pushToast(
      nearbyRegulars.length
        ? `HIGH-TOP TOAST • ${nearbyRegulars.length} CHEERED • +${res.respectDelta} REP`
        : `HIGH-TOP TOAST • +${res.respectDelta} REP`,
      'success',
      2.3
    );
    this.closeMenu();
  }

  _openBoothLeaveMenu() {
    this._openBoothChillMenu(false);
  }

  _supraMenuOption(boothId) {
    return {
      title: `Host a Supra (${SUPRA_COST}₾)`,
      subtitle:
        this.cash < SUPRA_COST
          ? `Need ${SUPRA_COST}₾ — Work a Pour Shift or hit the TBC ATM!`
          : 'Khinkali, khachapuri, wine & chacha • Lead 4 toasts as Tamada!',
      swatch: '#b8422a',
      badge: `${SUPRA_COST}₾`,
      badgeClass: 'gold',
      disabled: this.cash < SUPRA_COST,
      onSelect: () => this._startSupra(boothId),
    };
  }

  _startSupra(boothId) {
    if (!isSupraBooth(boothId)) return;
    if (this.bouncerChasing || this.brawl?.getState()?.activeFighters?.length > 0) {
      this.hud.pushToast('CANNOT HOST A SUPRA DURING A BRAWL!', 'danger', 2.2);
      this.closeMenu();
      return;
    }
    const started = startSupra({ boothId, cash: this.cash, cost: SUPRA_COST });
    if (!started.ok) {
      this.hud.pushToast(`NEED ${SUPRA_COST}₾ TO HOST A SUPRA`, 'danger', 2.2);
      this.closeMenu();
      return;
    }
    this._cancelSupra('replaced', true);
    this.cash = started.cash;
    this.keys.clear();
    this.setBlocking(false);
    this.phase = 'playing';
    this.hud.setPhase('playing');
    this.sound.playCashDing();
    this.sound.playCheers();
    this.supraProps?.setActive(boothId);

    const tableCenter = getSupraTableCenter(boothId);
    const shouldFocus = !this.seatedSeat && tableCenter;
    if (shouldFocus) {
      this.focusOverride = new THREE.Vector3(tableCenter.x + 0.52, 1.02, tableCenter.z);
      this.cameraYaw = Math.PI * 0.42;
      this.cameraPitch = 0.24;
    }

    const slots = getSupraGatherSlots(boothId);
    const eligible = this.npcs
      .filter((n) => {
        if (n.id === 'npc_bartender') return false;
        if (n.id === 'npc_bouncer' && (this.bouncerChasing || this.heat >= 2)) return false;
        return n.brawlState !== 'fight' && n.brawlState !== 'record';
      })
      .sort(
        (a, b) =>
          Math.hypot(a.pos.x - tableCenter.x, a.pos.z - tableCenter.z) -
          Math.hypot(b.pos.x - tableCenter.x, b.pos.z - tableCenter.z)
      );

    const gatheredIds = [];
    eligible.slice(0, slots.length).forEach((npc, idx) => {
      const raw = slots[idx];
      const slot = new THREE.Vector3(raw.x, 0, raw.z);
      this._resolveCollisions(slot, GAME_TUNING.npcRadius);
      npc.supraSlot = slot;
      npc.supraBoothId = boothId;
      npc.supraPhase = 'gather';
      npc.supraElapsed = 0;
      npc.partyTimer = 0;
      npc.partyPhase = null;
      npc.errand = null;
      npc.talkingTimer = 2.6;
      gatheredIds.push(npc.id);
      const line = SUPRA_GATHER_LINES[npc.id] || 'Gaumarjos! Coming over!';
      this.spawnBubble(npc, npc.name, line, npc.id === 'npc_bouncer' ? 'bouncer' : 'npc', 3.0);
    });
    if (this.bartender) {
      this.bartender.talkingTimer = 2.4;
      this.spawnBubble(this.bartender, "Mikhail 'grold'", SUPRA_GATHER_LINES.npc_bartender, 'npc', 3.0);
    }

    const boothLabel = SUPRA_TABLES[boothId]?.label || 'Booth';
    this.activeSupra = {
      state: started.state,
      boothId,
      boothLabel,
      gatheredIds,
      focusedTable: Boolean(shouldFocus),
      rewarded: false,
      lastCheerIdx: 0,
    };
    this.hud.pushToast(`SUPRA STARTED • -${SUPRA_COST}₾`, 'legend', 2.6);
    this.spawnPlayerBubble('Sit down, brothers! I am Tamada tonight!', 2.8);

    this.supraOverlay?.open({
      boothLabel,
      toast: SUPRA_TOASTS[0],
      index: 0,
      total: SUPRA_TOASTS.length,
      combo: 0,
      score: 0,
      onChoose: (choiceIdx, marker) => this._handleSupraChoice(choiceIdx, marker),
      onCancel: () => this._cancelSupra('cancelled'),
      onFinish: () => this._finishSupra(),
    });
  }

  _handleSupraChoice(choiceIdx, marker) {
    const active = this.activeSupra;
    if (!active || !active.state?.active) return;
    const { state, result } = advanceSupraToast(active.state, choiceIdx, { marker });
    if (!result) return;
    active.state = state;

    this.drinkTimer = 1.0;
    this.waveTimer = result.quality === 'weak' ? 0.5 : 1.15;
    this.buzz = THREE.MathUtils.clamp(this.buzz + result.buzzDelta, 0, 100);
    if (result.quality === 'weak') {
      this.sound.playUiTick();
    } else {
      this.sound.playGlassClink();
      this.sound.playCheers();
    }

    const chosenText = SUPRA_TOASTS[Math.max(0, state.toastIndex - 1)]?.choices?.[choiceIdx]?.text || 'Gaumarjos!';
    this.spawnPlayerBubble(chosenText, 2.8);
    const cheerId = active.gatheredIds[active.lastCheerIdx % Math.max(1, active.gatheredIds.length)];
    active.lastCheerIdx += 1;
    const cheerNpc = this.npcs.find((n) => n.id === cheerId);
    if (cheerNpc) {
      cheerNpc.talkingTimer = 2.4;
      this.spawnBubble(cheerNpc, cheerNpc.name, result.cheerLine, cheerNpc.id === 'npc_bouncer' ? 'bouncer' : 'npc', 2.8);
    }

    if (this.buzz >= GAME_TUNING.wastedBuzz) {
      this._cancelSupra('wasted', true);
      this.triggerWastedSequence();
      return;
    }

    if (result.complete && result.rewards) {
      this._awardSupraRewards(result.rewards);
      this.supraOverlay?.showToastFeedback({
        result,
        combo: state.combo,
        score: state.score,
        delayMs: 850,
        onAfter: () => {
          if (this.activeSupra !== active) return;
          this.supraOverlay?.showResult({
            boothLabel: active.boothLabel,
            rewards: result.rewards,
            total: SUPRA_TOASTS.length,
          });
        },
      });
      return;
    }

    const nextToast = SUPRA_TOASTS[state.toastIndex];
    this.supraOverlay?.showToastFeedback({
      result,
      combo: state.combo,
      score: state.score,
      delayMs: 900,
      onAfter: () => {
        if (this.activeSupra !== active || !nextToast) return;
        this.supraOverlay?.setToast({
          boothLabel: active.boothLabel,
          toast: nextToast,
          index: state.toastIndex,
          total: SUPRA_TOASTS.length,
          combo: state.combo,
          score: state.score,
        });
      },
    });
  }

  _awardSupraRewards(rewards) {
    const active = this.activeSupra;
    if (!active || active.rewarded) return;
    active.rewarded = true;
    this.cash += rewards.tip;
    this.addRespect(rewards.respect);
    this.heat = Math.max(0, this.heat + rewards.heatDelta);
    this.sound.playCashDing();
    this.sound.playCheers();
    this.hud.pushToast(
      `${rewards.tier.toUpperCase()}! +${rewards.respect} REP • +${rewards.tip}₾ TIPS`,
      rewards.tier === 'Grand Tamada' ? 'legend' : 'success',
      3.6
    );
    for (const id of active.gatheredIds) {
      const npc = this.npcs.find((n) => n.id === id);
      if (!npc) continue;
      npc.talkingTimer = 3.0;
      this.spawnBubble(
        npc,
        npc.name,
        rewards.tier === 'Grand Tamada' ? 'LEGENDARY Tamada! Gaumarjos!' : 'Gaumarjos, Valeko! What a feast!',
        npc.id === 'npc_bouncer' ? 'bouncer' : 'npc',
        3.2
      );
    }
  }

  _releaseSupraNpcs() {
    for (const npc of this.npcs) {
      if (npc.supraSlot || npc.supraBoothId || npc.supraPhase) {
        npc.supraSlot = null;
        npc.supraBoothId = null;
        npc.supraPhase = null;
        npc.supraElapsed = 0;
        npc.patrolPause = 1.4 + Math.random() * 1.2;
      }
    }
  }

  _finishSupra() {
    const active = this.activeSupra;
    if (!active) return;
    this.activeSupra = null;
    this.supraOverlay?.close();
    this.supraProps?.clear();
    if (active.focusedTable) this.focusOverride = null;
    this._releaseSupraNpcs();
    this.sound.playUiTick();
  }

  _cancelSupra(reason = 'cancelled', silent = false) {
    const hadSupra = Boolean(this.activeSupra || this.supraOverlay?.isOpen() || this.supraProps?.getActiveBoothId());
    if (!hadSupra) return;
    const focusedTable = Boolean(this.activeSupra?.focusedTable);
    if (this.activeSupra?.state) {
      cancelSupraState(this.activeSupra.state, reason);
    }
    this.activeSupra = null;
    this.supraOverlay?.close();
    this.supraProps?.clear();
    if (focusedTable) this.focusOverride = null;
    this._releaseSupraNpcs();
    if (!silent) {
      const msg = reason === 'brawl' ? 'SUPRA BROKEN UP BY BRAWL!' : 'SUPRA ENDED';
      this.hud.pushToast(msg, reason === 'brawl' ? 'danger' : 'default', 2.2);
    }
  }

  _openFlightMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.focusOverride = new THREE.Vector3(-5.45, 0.9, 1.8);
    const options = [
      {
        title: 'Admire the ПИНТА ТЕМНОЕ Flight',
        subtitle: 'Pale-pine board, 4 faceted glasses & the iconic black coaster',
        swatch: '#c8a66e',
        badge: '+10 REP',
        badgeClass: 'gold',
        onSelect: () => {
          this.addRespect(10);
          this.sound.playCheers();
          this.spawnPlayerBubble('Just like the photo... absolute masterpiece.');
          this.hud.pushToast('ICONIC FLIGHT INSPECTED!', 'success', 2.4);
          this.closeMenu();
        },
      },
      {
        title: 'Sneak a Cheeky Sip',
        subtitle: "Free taste of Alexey's dark stout (+8% Buzz, Risk +1 Star!)",
        swatch: '#2c1208',
        badge: 'RISK',
        badgeClass: 'danger',
        onSelect: () => {
          this.sound.playGulp();
          this.buzz = THREE.MathUtils.clamp(this.buzz + 8, 0, 100);
          this.addRespect(12);
          this.addHeat(1.0, 'HEY! HANDS OFF THE FLIGHT!');
          this.spawnPlayerBubble('*sip* Mmm... roasted perfection.');
          this.closeMenu();
          if (this.buzz >= GAME_TUNING.wastedBuzz) this.triggerWastedSequence();
        },
      },
      ...(() => {
        const pm = this._promoPriceMeta(32);
        return [
          {
            title: `Order Your Own Flight (${pm.price}₾)`,
            subtitle: `Carry all four glasses like a Batumi legend!${pm.suffix}`,
            swatch: '#b95516',
            badge: pm.badge,
            badgeClass: pm.badgeClass,
            disabled: this.cash < pm.price,
            onSelect: () => {
              const flight = BEER_MENU.find((b) => b.id === 'flight');
              const flightPrice = this._getDrinkPrice(flight.price);
              if (this.cash < flightPrice) return;
              this.cash -= flightPrice;
              this.pintsOrdered += 1;
              this.sound.playCashDing();
              this.equipDrink(flight);
              this.addRespect(16);
              this.hud.pushToast('TASTING FLIGHT EQUIPPED!', 'success', 2.6);
              this.closeMenu();
            },
          },
        ];
      })(),
    ];
    this.hud.openMenu({
      kicker: 'BOOTH #2 • HERO TABLE',
      title: 'ПИНТА ТЕМНОЕ Flight Board',
      quote: 'Four glowing tasting pours sit on pale pine beside a round black "ПИНТА ТЕМНОЕ • ბათუმი" coaster.',
      options,
      cash: this.cash,
    });
  }

  _openStreetFoodMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.focusOverride = new THREE.Vector3(FOOD_STAND_POS.x, 1.35, FOOD_STAND_POS.z + 0.1);
    const bs = this.brawl ? this.brawl.getState() : null;
    const hp = bs ? bs.health : 100;
    const maxHp = bs ? bs.maxHealth : 100;

    const options = STREET_FOOD_MENU.map((item) => ({
      title: item.name,
      subtitle: item.subtitle,
      swatch: item.swatch,
      badge: `${item.price}₾`,
      disabled: this.cash < item.price,
      onSelect: () => {
        const curHp = this.brawl ? this.brawl.getState().health : 100;
        const curMaxHp = this.brawl ? this.brawl.getState().maxHealth : 100;
        const res = applyStreetFoodOrder({
          cash: this.cash,
          hp: curHp,
          maxHp: curMaxHp,
          buzz: this.buzz,
          hangover: this.hangover,
          respect: this.respect,
          heat: this.heat,
          item,
        });
        if (!res.ok) {
          this.hud.pushToast('NOT ENOUGH ₾!', 'danger', 2.0);
          return;
        }
        this.cash = res.cash;
        this.buzz = res.buzz;
        this.hangover = res.hangover;
        this.heat = res.heat;
        if (item.hpRestore > 0) this.brawl?.heal(item.hpRestore);
        if (item.respectDelta > 0) this.addRespect(item.respectDelta);
        this.sound.playCashDing();
        setTimeout(() => this.sound.playGulp(), 120);
        this.hud.pushToast(
          `${item.name.toUpperCase()} • +${item.hpRestore} HP ${item.buzzDelta}% BUZZ`,
          'success',
          2.8
        );
        if (this.boulevard?.vendorPos) {
          this.spawnWorldBubble('street_vendor', 'Dato (Vendor)', item.vendorLine, 'npc', 3.4, () => ({
            x: this.boulevard.vendorPos[0],
            y: this.boulevard.vendorPos[1],
            z: this.boulevard.vendorPos[2],
          }));
        }
        this.spawnPlayerBubble(item.playerLine, 2.8);
        this.closeMenu();
      },
    }));

    this.hud.openMenu({
      kicker: 'BATUMI BOULEVARD • 24H STREET FOOD',
      title: 'Khinkali & Shawarma Stand',
      quote: `Steaming copper pots and char-grilled shawarma right off the seafront. (HP ${Math.round(hp)}/${maxHp})`,
      options,
      cash: this.cash,
    });
  }

  _openDogMenu() {
    const dog = this.boulevard?.getDogState?.();
    if (!dog) return;
    if (dog.interactCooldown > 0) {
      this.hud.pushToast(`${dog.name.toUpperCase()} IS STILL VIBING!`, 'default', 1.6);
      return;
    }
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const runAction = (action) => {
      const curHp = this.brawl ? this.brawl.getState().health : 100;
      const curMaxHp = this.brawl ? this.brawl.getState().maxHealth : 100;
      const res = applyDogInteraction({
        state: dog,
        action,
        cash: this.cash,
        hp: curHp,
        maxHp: curMaxHp,
        buzz: this.buzz,
        hangover: this.hangover,
        respect: this.respect,
        heat: this.heat,
      });
      if (!res.ok) {
        this.hud.pushToast(
          res.reason === 'insufficient_cash' ? `NEED ${DOG_FEED_COST}₾ FOR SNACK!` : `${dog.name.toUpperCase()} NEEDS A MOMENT`,
          res.reason === 'insufficient_cash' ? 'danger' : 'default',
          2.0
        );
        return;
      }
      this.cash = res.cash;
      this.buzz = res.buzz;
      this.hangover = res.hangover;
      this.heat = res.heat;
      if (res.hpDelta > 0) this.brawl?.heal(res.hpDelta);
      this.addRespect(res.respect - this.respect);
      this.sound.playCheers();
      this.hud.pushToast(res.toast, 'legend', 2.8);
      this.spawnWorldBubble('stray_dog', dog.name, res.bubble, 'npc', 3.4, () => this.boulevard.getDogWorldPos());
      this.spawnPlayerBubble(
        action === 'feed' ? 'Who is the best Batumi boulevard boy? You are!' : 'Good boy, Kupata!',
        2.6
      );
      this.closeMenu();
    };

    this.hud.openMenu({
      kicker: 'BATUMI STRAY MASCOT • FRIENDLY DOG',
      title: `${dog.name} the Boulevard Dog`,
      quote: 'A golden-tan local legend keeping an eye on the promenade.',
      options: [
        {
          title: `Pet ${dog.name}`,
          subtitle: 'Scritches behind floppy ears • +8 Rep, +8 HP, -12% Hangover',
          swatch: '#45f5ec',
          badge: 'FREE',
          badgeClass: 'gold',
          onSelect: () => runAction('pet'),
        },
        {
          title: 'Feed Khinkali Scrap',
          subtitle:
            this.cash < DOG_FEED_COST
              ? `Need ${DOG_FEED_COST}₾ for a dog snack!`
              : 'Happy zoomies! • +18 Rep, +14 HP, -6% Buzz, -20% Hangover',
          swatch: '#e8d5b5',
          badge: `${DOG_FEED_COST}₾`,
          disabled: this.cash < DOG_FEED_COST,
          onSelect: () => runAction('feed'),
        },
      ],
      cash: this.cash,
    });
  }

  _openJohnsonMenu() {
    const johnson = this.boulevard?.getJohnsonState?.();
    if (!johnson) return;
    if (johnson.interactCooldown > 0) {
      this.hud.pushToast('JOHNSON IS ADJUSTING HIS FEATHERS!', 'default', 1.6);
      return;
    }
    this.phase = 'menu';
    this.hud.setPhase('menu');
    const runAction = (action) => {
      const curHp = this.brawl ? this.brawl.getState().health : 100;
      const curMaxHp = this.brawl ? this.brawl.getState().maxHealth : 100;
      const res = applyJohnsonInteraction({
        state: johnson,
        action,
        cash: this.cash,
        hp: curHp,
        maxHp: curMaxHp,
        buzz: this.buzz,
        hangover: this.hangover,
        respect: this.respect,
        heat: this.heat,
      });
      if (!res.ok) {
        this.hud.pushToast(
          res.reason === 'insufficient_cash'
            ? `NEED ${JOHNSON_TIP_COST}₾ TO TIP JOHNSON!`
            : 'JOHNSON NEEDS A MOMENT',
          res.reason === 'insufficient_cash' ? 'danger' : 'default',
          2.0
        );
        return;
      }
      this.cash = res.cash;
      this.buzz = res.buzz;
      this.hangover = res.hangover;
      this.heat = res.heat;
      if (res.hpDelta > 0) this.brawl?.heal(res.hpDelta);
      this.addRespect(res.respect - this.respect);
      if (action === 'tip') this.sound.playCashDing();
      else this.sound.playCheers();
      this.hud.pushToast(res.toast, 'legend', 2.8);
      this.spawnWorldBubble('npc_johnson', johnson.fullName, res.bubble, 'npc', 4.4, () =>
        this.boulevard.getJohnsonWorldPos()
      );
      this.spawnPlayerBubble(res.playerLine, 2.8);
      this.closeMenu();
    };

    this.hud.openMenu({
      kicker: 'BATUMI STREET LEGEND • COLLECTOR & COUTURIER',
      title: johnson.fullName,
      quote: 'Velvet brocade, peacock feathers, a brass cane, and endless stories from Old Batumi.',
      options: [
        {
          title: 'Compliment His Outfit',
          subtitle: 'Hear Batumi boulevard lore • +6 Rep, -8% Hangover',
          swatch: '#149a94',
          badge: 'FREE',
          badgeClass: 'gold',
          onSelect: () => runAction('chat'),
        },
        {
          title: 'Pose for a Boulevard Photo',
          subtitle: 'Classic tourist moment • +12 Rep, -10% Hangover',
          swatch: '#f4c95d',
          badge: 'PHOTO',
          badgeClass: 'gold',
          onSelect: () => runAction('photo'),
        },
        {
          title: 'Tip the Fashion Designer',
          subtitle:
            this.cash < JOHNSON_TIP_COST
              ? `Need ${JOHNSON_TIP_COST}₾ to support Batumi couture!`
              : 'Royal velvet blessing • +22 Rep, +10 HP, -12% Buzz, -18% Hangover',
          swatch: '#8f1f30',
          badge: `${JOHNSON_TIP_COST}₾`,
          disabled: this.cash < JOHNSON_TIP_COST,
          onSelect: () => runAction('tip'),
        },
      ],
      cash: this.cash,
    });
  }

  _openDoorMenu() {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    this.hud.openMenu({
      kicker: 'BATUMI BOULEVARD DOOR',
      title: 'Black Sea Evening Breeze',
      quote: 'Palms sway outside under the Alphabet Tower — or stay inside for one more pint!',
      options: [
        {
          title: 'Step onto Batumi Boulevard',
          subtitle: 'Walk the seafront terrace: Black Sea, Alphabet Tower, Ferris Wheel & benches',
          swatch: '#4cc2c9',
          badge: 'OUTSIDE',
          badgeClass: 'gold',
          onSelect: () => {
            if (this.boulevard) {
              this.playerPos.set(...this.boulevard.doorOutsidePos);
              this.playerYaw = Math.PI;
              this.cameraYaw = Math.PI;
              this.cameraPitch = 0.06;
            }
            this.buzz = Math.max(0, this.buzz - 10);
            this.heat = Math.max(0, this.heat - 0.35);
            this.hud.pushToast('BATUMI BOULEVARD • BLACK SEA BREEZE', 'success', 2.4);
            this.spawnPlayerBubble('Whoa, crisp Batumi sea air helps.');
            this.closeMenu();
          },
        },
        {
          title: 'Stay Inside & Keep Vibing',
          subtitle: 'Not leaving before closing time!',
          badge: 'STAY',
          onSelect: () => this.closeMenu(),
        },
      ],
      cash: this.cash,
    });
  }

  _openLenaMenu(npc) {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    npc.talkingTimer = 4.0;
    const data = NPC_LINES.npc_jukebox;
    const shotMeta = this._promoPriceMeta(10);
    const roundMeta = this._promoPriceMeta(35);
    const options = [
      {
        title: `Chacha Shot (${shotMeta.price}₾)`,
        subtitle:
          this.cash < shotMeta.price
            ? `Need ${shotMeta.price}₾ for Chacha! Help Mikhail pour pints.`
            : `60% Kakheti grape fire • +24% Buzz, +14 Respect${shotMeta.suffix}`,
        swatch: '#f5d27a',
        badge: shotMeta.badge,
        badgeClass: 'gold',
        disabled: this.cash < shotMeta.price,
        onSelect: () => {
          if (this.cash < shotMeta.price) return;
          this.cash -= shotMeta.price;
          this.sound.playCashDing();
          this.sound.playChachaPour();
          setTimeout(() => this.sound.playGulp(), 420);
          this.drinkTimer = 1.05;
          this.buzz = THREE.MathUtils.clamp(this.buzz + 24, 0, 100);
          this.addRespect(14);
          this.multiplayer?.sendEvent('drink', { x: this.playerPos.x, z: this.playerPos.z });
          this.hud.pushToast('CHACHA SHOT! +24% BUZZ', 'success', 2.6);
          this.spawnBubble(npc, 'Lena', 'Gaumarjos! Straight from Kakheti!', 'npc', 3.4);
          this.spawnPlayerBubble(this.buzz >= 50 ? 'WHOA! That bites like a dragon!' : 'Gaumarjos!! Pure grape fire!', 2.8);
          this.closeMenu();
          if (this.buzz >= GAME_TUNING.wastedBuzz) this.triggerWastedSequence();
        },
      },
      {
        title: `Round of Chacha for Everyone (${roundMeta.price}₾)`,
        subtitle:
          this.cash < roundMeta.price
            ? `Need ${roundMeta.price}₾ for a round! Help Mikhail pour pints.`
            : `Cheers the whole pub! +22% Buzz, +40 Rep, -0.4 Stars${roundMeta.suffix}`,
        swatch: '#ff9c2e',
        badge: roundMeta.badge,
        badgeClass: 'gold',
        disabled: this.cash < roundMeta.price,
        onSelect: () => {
          if (this.cash < roundMeta.price) return;
          this.cash -= roundMeta.price;
          this.sound.playCashDing();
          this.sound.playChachaPour();
          setTimeout(() => this.sound.playCheers(), 240);
          this.drinkTimer = 1.05;
          this.buzz = THREE.MathUtils.clamp(this.buzz + 22, 0, 100);
          this.addRespect(40);
          this.heat = Math.max(0, this.heat - 0.4);
          this.multiplayer?.sendEvent('drink', { x: this.playerPos.x, z: this.playerPos.z });
          this.hud.pushToast('ROUND FOR THE BAR! +40 REP', 'legend', 3.4);
          this.spawnBubble(npc, 'Lena', 'Chacha round on Valeko! Gaumarjos!!', 'npc', 3.6);
          this.triggerBarRoundParty(npc, {
            npc_bartender: 'Gaumarjos, Valeko! Best round all night!',
            npc_regular: 'OHHH, Kakheti fire! Careful, this bites!',
            npc_buddy: 'Legend! Drinks with the khachapuri!',
            npc_bouncer: 'Alright, Valeko... Gaumarjos.',
          }, { partyKind: 'chacha' });
          this.closeMenu();
          if (this.buzz >= GAME_TUNING.wastedBuzz) this.triggerWastedSequence();
        },
      },
      {
        title: 'Switch Jukebox Track',
        subtitle: 'Open live cliamp & pub soundtrack controls',
        swatch: '#4cc2c9',
        badge: '♪ MUSIC',
        onSelect: () => this._openJukeboxMenu(),
      },
      {
        title: 'Friendly Chat & Toast',
        subtitle: 'Good vibes around the tray (+12 Respect)',
        badge: '+12 REP',
        badgeClass: 'gold',
        onSelect: () => {
          this.sound.playCheers();
          this.addRespect(12);
          this.heat = Math.max(0, this.heat - 0.25);
          this.waveTimer = 1.1;
          const pool = data.ambient || ['Gaumarjos!'];
          this.spawnBubble(npc, 'Lena', pool[Math.floor(Math.random() * pool.length)], 'npc', 3.2);
          this.closeMenu();
        },
      },
      {
        title: 'Trash Talk Lena',
        subtitle: 'Insult Kakheti Chacha (+1 Trouble Star, +14 Respect)',
        badge: '+1 ★',
        badgeClass: 'danger',
        onSelect: () => {
          this.addRespect(14);
          this.spawnPlayerBubble('My grandmother makes stronger grape juice!');
          this.spawnBubble(npc, 'Lena', 'OH! Boris, teach this tourist some manners!', 'npc', 3.4);
          this.addHeat(1.15, 'INSULTED THE CHACHA! +1 STAR');
          this.closeMenu();
        },
      },
    ];

    this.hud.openMenu({
      kicker: data.kicker,
      title: 'Lena — Chacha Hostess',
      quote: data.greeting,
      options,
      cash: this.cash,
    });
  }

  _openNpcMenu(npc) {
    this.phase = 'menu';
    this.hud.setPhase('menu');
    npc.talkingTimer = 4.0;
    const data = NPC_LINES[npc.id] || { name: npc.name, kicker: npc.role, greeting: 'Good evening!' };
    const options = [];

    if (npc.id === 'npc_bouncer') {
      options.push(
        {
          title: 'Salute Politely',
          subtitle: 'Keep things friendly (-0.8 Trouble Stars, +5 Respect)',
          badge: 'PEACE',
          badgeClass: 'gold',
          onSelect: () => {
            this.heat = Math.max(0, this.heat - 0.8);
            this.addRespect(5);
            this.spawnBubble(npc, 'Boris', 'Respect. Enjoy your stout.', 'bouncer', 2.8);
            this.closeMenu();
          },
        },
        {
          title: 'Slip Boris a Tip (30₾)',
          subtitle: this.cash < 30 ? 'Need 30₾ — Work a Pour Shift!' : 'Instantly clears 2.5 Trouble Stars & calls off chase!',
          badge: '30₾',
          disabled: this.cash < 30,
          onSelect: () => {
            this.cash -= 30;
            this.heat = Math.max(0, this.heat - 2.5);
            this.bouncerChasing = false;
            this.sound.playCashDing();
            this.hud.pushToast('BOUNCER COOLED OFF', 'success', 2.4);
            this.spawnBubble(npc, 'Boris', 'Alright, Valeko... stay out of trouble.', 'bouncer', 3.0);
            this.closeMenu();
          },
        },
        ...(this.minigames
          ? [
              {
                title: 'Arm-Wrestle Boris (Bet 40₾)',
                subtitle: this.cash < 40 ? 'Need 40₾ — Work a Pour Shift!' : 'BOSS match! Win +40₾, big Respect & clears 1.5 Stars!',
                swatch: '#ff4545',
                badge: '40₾',
                badgeClass: 'danger',
                disabled: this.cash < 40,
                onSelect: () => {
                  const p = this.minigames.openArmWrestle({
                    opponentName: 'Boris',
                    difficulty: 'boss',
                    bet: 40,
                    buzz: this.buzz,
                  });
                  this._runMinigamePromise(p, {
                    label: 'VS BORIS',
                    npc,
                    bonusClearStars: 1.5,
                    scoreGame: 'armWrestling',
                  });
                },
              },
            ]
          : []),
        {
          title: 'Trash Talk Boris',
          subtitle: 'Call his sunglasses fake (+2 Stars — CHASE!)',
          badge: '+2 ★',
          badgeClass: 'danger',
          onSelect: () => {
            this.addRespect(15);
            this.spawnPlayerBubble('Nice indoor shades, Terminator!');
            this.addHeat(2.1, 'YOU MADE A HUGE MISTAKE');
            this.closeMenu();
          },
        }
      );
    } else {
      options.push(
        {
          title: 'Friendly Chat & Toast',
          subtitle: 'Good vibes around the pub (+12 Respect)',
          badge: '+12 REP',
          badgeClass: 'gold',
          onSelect: () => {
            this.sound.playCheers();
            this.addRespect(12);
            this.heat = Math.max(0, this.heat - 0.25);
            this.waveTimer = 1.1;
            const pool = data.ambient || ['Cheers!'];
            this.spawnBubble(npc, npc.name, pool[Math.floor(Math.random() * pool.length)], 'npc', 3.2);
            this.closeMenu();
          },
        },
        {
          title: `Buy ${npc.name} a Round (20₾)`,
          subtitle: 'Huge Respect boost (+30) & cools 1.2 Trouble Stars!',
          badge: '20₾',
          disabled: this.cash < 20,
          onSelect: () => {
            this.cash -= 20;
            this.sound.playCashDing();
            this.sound.playCheers();
            this.addRespect(30);
            this.heat = Math.max(0, this.heat - 1.2);
            this.hud.pushToast(`ROUND FOR ${npc.name.toUpperCase()}! +30 REP`, 'success', 2.6);
            this.spawnBubble(npc, npc.name, 'გაუმარჯოს, Valeko! Next one is on me!', 'npc', 3.4);
            this.closeMenu();
          },
        }
      );

      if (npc.id === 'npc_jukebox') {
        options.push({
          title: 'Open cliamp Queue →',
          subtitle: 'Play/Pause, skip, shuffle, or pick a track in cliamp',
          badge: 'QUEUE',
          badgeClass: 'gold',
          onSelect: () => this._openCliampQueueMenu(),
        });
        options.push({
          title: 'Switch Jukebox Track',
          subtitle: 'Let Lena spin the next pub anthem',
          badge: '♪ NEXT',
          onSelect: () => {
            this.sound.nextTrack();
            this.multiplayer?.sendEvent('jukebox', { trackIndex: this.sound.trackIndex });
            const label = this.sound.getTrackLabel(JUKEBOX_TRACKS);
            this.hud.pushToast(`♪ ${label.toUpperCase()}`, 'default', 2.4);
            this.spawnBubble(npc, 'Lena', `Switching to ${label}!`, 'npc', 3.0);
            this.closeMenu();
          },
        });
      }

      if (npc.id === 'npc_buddy') {
        if (this.minigames) {
          options.push({
            title: 'Arm-Wrestle Alexey (Bet 15₾)',
            subtitle: this.cash < 15 ? 'Need 15₾ — Work a Pour Shift!' : 'Easy match • Mash Space/Click to win +15₾!',
            swatch: '#f2be60',
            badge: '15₾',
            disabled: this.cash < 15,
            onSelect: () => {
              const p = this.minigames.openArmWrestle({
                opponentName: 'Alexey',
                difficulty: 'easy',
                bet: 15,
                buzz: this.buzz,
              });
              this._runMinigamePromise(p, { label: 'VS ALEXEY', npc, scoreGame: 'armWrestling' });
            },
          });
        }
        options.push({
          title: 'Share Adjarian Khachapuri',
          subtitle: 'Cheesy boat-bread fix: -14% Buzz & -18% Hangover!',
          badge: '-BUZZ',
          onSelect: () => {
            this.buzz = Math.max(0, this.buzz - 14);
            this.hangover = Math.max(0, this.hangover - 18);
            this.spawnBubble(npc, 'Alexey', 'Hot Adjarian khachapuri, Valeko — dig in!', 'npc', 2.8);
            this.hud.pushToast('KHACHAPURI! -14% BUZZ', 'success', 2.0);
            this.closeMenu();
          },
        });
      }

      if (npc.id === 'npc_regular' && this.minigames) {
        options.push({
          title: 'Arm-Wrestle Igor (Bet 25₾)',
          subtitle: this.cash < 25 ? 'Need 25₾ — Work a Pour Shift!' : 'Medium match • Win +25₾ & big pub Respect!',
          swatch: '#f2be60',
          badge: '25₾',
          disabled: this.cash < 25,
          onSelect: () => {
            const p = this.minigames.openArmWrestle({
              opponentName: 'Igor',
              difficulty: 'medium',
              bet: 25,
              buzz: this.buzz,
            });
            this._runMinigamePromise(p, { label: 'VS IGOR', npc, scoreGame: 'armWrestling' });
          },
        });
      }

      options.push({
        title: `Trash Talk ${npc.name}`,
        subtitle: 'Rowdy pub banter (+1 Trouble Star, +14 Respect)',
        badge: '+1 ★',
        badgeClass: 'danger',
        onSelect: () => {
          this.addRespect(14);
          this.spawnPlayerBubble(this.buzz > 35 ? 'My hoodie could out-drink you!' : 'Bold words for a light lager fan.');
          this.spawnBubble(npc, npc.name, data.drunkLines ? data.drunkLines[0] : 'Hey! Easy pal!', 'npc', 3.2);
          this.addHeat(1.15, 'ROWDY BEHAVIOR! +1 STAR');
          this.closeMenu();
        },
      });
    }

    // Also allow buying a whole-bar round anytime when cash >= 40₾
    options.push({
      title: 'Buy Round for the Entire Bar (40₾)',
      subtitle: 'Instant +45 Respect & clears 2 Trouble Stars!',
      badge: '40₾',
      disabled: this.cash < 40,
      onSelect: () => {
        this.cash -= 40;
        this.sound.playCashDing();
        this.sound.playCheers();
        this.addRespect(45);
        this.heat = Math.max(0, this.heat - 2.0);
        this.hud.pushToast('ROUND FOR THE HOUSE! +45 REP', 'legend', 3.0);
        this.spawnPlayerBubble('გაუმარჯოს! Drinks are on Valeko!');
        this.triggerBarRoundParty(npc, {
          npc_jukebox: 'OPA! Drinks for everyone, let us dance!',
          npc_regular: 'Valeko, legend! Cheers!',
          npc_buddy: 'That is how we do it in Batumi!',
          npc_bouncer: 'Heh... alright, one drink.',
        }, { partyKind: 'house' });
        this.closeMenu();
      },
    });

    this.hud.openMenu({
      kicker: data.kicker || npc.role,
      title: npc.name,
      quote: data.greeting,
      options: options.slice(0, 6),
      cash: this.cash,
    });
  }

  // ---------- Whole-Bar Round Party (Gather, Drink & Dance) ----------
  triggerBarRoundParty(sourceNpc = null, cheersLines = {}, options = {}) {
    const PARTY_DURATION = 11.0;
    this.partyTimer = PARTY_DURATION;
    if (!options.remote) {
      this.multiplayer?.sendRoundParty(options.partyKind || 'round', {
        x: this.playerPos.x,
        z: this.playerPos.z,
      });
    }
    const movers = this.npcs.filter((n) => n.id !== 'npc_bartender');
    const count = Math.max(1, movers.length);
    const radius = 1.65;
    movers.forEach((other, idx) => {
      const angle = (idx / count) * Math.PI * 2 + 0.35;
      const slot = new THREE.Vector3(
        this.playerPos.x + Math.cos(angle) * radius,
        0,
        this.playerPos.z + Math.sin(angle) * radius
      );
      this._resolveCollisions(slot, GAME_TUNING.npcRadius);
      other.partyTimer = PARTY_DURATION;
      other.partyElapsed = 0;
      other.partyPhase = 'gather';
      other.partyDrinkTimer = 0;
      other.partySlot = slot;
      other.partySeed = idx * 1.61 + 0.4;
      other.partyChanted = false;
      other.talkingTimer = 2.4;
    });
    if (this.bartender) {
      this.bartender.partyTimer = PARTY_DURATION;
      this.bartender.partyElapsed = 0;
      this.bartender.partyPhase = 'drink';
      this.bartender.partyDrinkTimer = 2.4;
      this.bartender.partySlot = null;
      this.bartender.partySeed = 0.2;
      this.bartender.partyChanted = false;
      this.bartender.talkingTimer = 2.4;
    }
    for (const other of this.npcs) {
      if (other === sourceNpc) continue;
      const line = cheersLines[other.id] || 'Gaumarjos, Valeko!';
      this.spawnBubble(other, other.name, line, other.id === 'npc_bouncer' ? 'bouncer' : 'npc', 3.4);
    }
  }

  // ---------- Speech Bubbles ----------
  spawnBubble(npc, speaker, text, kind = 'npc', duration = 3.2) {
    const id = `npc-${npc.id}`;
    const existing = this.bubbles.find((b) => b.id === id);
    const entry = {
      id,
      speaker,
      text,
      kind,
      x: npc.pos.x,
      y: npc.actor.height + 0.14,
      z: npc.pos.z,
      ttl: duration,
      followNpc: npc,
    };
    if (existing) Object.assign(existing, entry);
    else this.bubbles.push(entry);
  }

  spawnWorldBubble(id, speaker, text, kind = 'npc', duration = 3.2, followFn = null) {
    const pos = followFn ? followFn() : { x: 0, y: 1.5, z: 0 };
    const existing = this.bubbles.find((b) => b.id === id);
    const entry = {
      id,
      speaker,
      text,
      kind,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      ttl: duration,
      followFn,
    };
    if (existing) Object.assign(existing, entry);
    else this.bubbles.push(entry);
  }

  spawnPlayerBubble(text, duration = 2.8, { broadcast = true } = {}) {
    const id = 'player';
    const existing = this.bubbles.find((b) => b.id === id);
    const entry = {
      id,
      speaker: 'Valeko',
      text,
      kind: 'player',
      x: this.playerPos.x,
      y: this.player.height + 0.18,
      z: this.playerPos.z,
      ttl: duration,
      followPlayer: true,
    };
    if (existing) Object.assign(existing, entry);
    else this.bubbles.push(entry);
    if (broadcast) this.multiplayer?.sendEvent('bubble', { text });
  }

  // ---------- Main Update Loop ----------
  update(dt) {
    this.time += dt;
    this.hud.updateToasts(dt);
    // Restore pure animated Head rotations before any AnimationMixer.update() call.
    restoreNpcHeadLookAt(this.npcs);

    // Update speech bubbles
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.ttl -= dt;
      if (b.followPlayer) {
        b.x = this.playerPos.x;
        b.y = this.player.height + 0.34;
        b.z = this.playerPos.z;
      } else if (b.followNpc) {
        b.x = b.followNpc.pos.x;
        b.y = b.followNpc.actor.height + 0.34;
        b.z = b.followNpc.pos.z;
      } else if (b.followFn) {
        const p = b.followFn();
        b.x = p.x;
        b.y = p.y;
        b.z = p.z;
      }
      if (b.ttl <= 0) this.bubbles.splice(i, 1);
    }

    // Karaoke and PvP duels open over the 'playing' phase, so close Photo Mode for those too.
    if (this.partyFx?.isPhotoMode?.() && (this.phase !== 'playing' || this._isOverlayGameOpen())) {
      this.setPhotoMode(false);
    }

    if (this.phase === 'title') {
      this.titleOrbitAngle += dt * 0.28;
      this.player.anim.play('Idle', { fade: 0.25 });
      this.player.anim.update(dt);
      updateFallbackPose(this.player, dt, 0);
      for (const npc of this.npcs) {
        npc.actor.anim.play('Idle', { fade: 0.25 });
        npc.actor.anim.update(dt);
        updateFallbackPose(npc.actor, dt, 0);
      }
      this._syncTransforms(dt);
      this._updateNpcHeadLookAt(dt);
      this._updateTitleCamera();
      this._updateSpatialAudio(dt, false);
      this.hud.updateBubbles([], this.camera, window.innerWidth, window.innerHeight);
      return;
    }

    if (this.phase === 'wasting') {
      this.wastingTimer += dt;
      const k = Math.min(1, this.wastingTimer / 1.65);
      applyRagdollPose(this.player, k, 0);
      this.hud.setWastingProgress(k);
      this.barProps?.update(this.time, this.playerPos);
      this.karaokeProp?.update(this.time, this.playerPos, this.sound?.beatEnergy || 0, dt);
      this.atm?.update(this.time, this.playerPos);
      const wastingOutside = this.boulevard ? this.boulevard.isOutside(this.playerPos) : false;
      this.boulevard?.update(this.time, wastingOutside, this.hangover / 100, this.atmosphereState);
      this._updateSpatialAudio(dt, wastingOutside);
      // Dramatic low-angle slow-mo collapse camera pull
      const side = Math.sin(k * 0.9) * 0.9;
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(
        this.playerPos.x + Math.sin(this.cameraYaw + side) * (2.6 - k * 0.45),
        Math.max(0.75, 1.8 - k * 0.55),
        this.playerPos.z + Math.cos(this.cameraYaw + side) * (2.6 - k * 0.45)
      );
      this.camera.lookAt(this.playerPos.x, 0.36, this.playerPos.z);
      if (k >= 1) {
        this.triggerEnd('wasted');
      }
      this.hud.updateBubbles([], this.camera, window.innerWidth, window.innerHeight);
      return;
    }

    if (this.phase === 'playing' && !this.minigames?.isOpen() && !this.karaoke?.isOpen() && !this.hud.isVipOpen?.()) {
      if (this.supraOverlay?.isOpen()) {
        if (this.bouncerChasing || this.brawl?.getState()?.activeFighters?.length > 0) {
          this._cancelSupra('brawl');
        } else {
          if (this.drinkTimer > 0) this.drinkTimer = Math.max(0, this.drinkTimer - dt);
          if (this.waveTimer > 0) this.waveTimer = Math.max(0, this.waveTimer - dt);
          const animName =
            this.drinkTimer > 0.05 && this.player.anim.has('Drink')
              ? 'Drink'
              : this.waveTimer > 0.05 && this.player.anim.has('Wave')
                ? 'Wave'
                : 'Idle';
          this.lastAnimName = this.seatedSeat ? 'Sit' : animName;
          this.player.anim.play(animName, { fade: 0.18, timeScale: 1.0 });
          this.player.anim.update(dt);
          const drinkAlpha = this.drinkTimer > 0 ? Math.sin((this.drinkTimer / 1.0) * Math.PI) : 0;
          updateFallbackPose(this.player, dt, drinkAlpha);
          this._updateNpcs(dt);
        }
      } else {
        this._updatePlaying(dt);
      }
    } else {
      // Keep animations softly breathing in menu/pause/minigame/end
      this.player.anim.update(dt * (this.phase === 'wasted' || this.phase === 'busted' ? 0.2 : 0.6));
      for (const npc of this.npcs) {
        npc.actor.anim.update(dt * (this.phase === 'wasted' || this.phase === 'busted' ? 0.2 : 0.6));
      }
    }
    this._syncProgression();

    if (this.phase === 'playing' || this.phase === 'menu') {
      const allowPopups = shouldEmitEventPopup({
        phase: this.phase,
        minigameOpen: Boolean(this.minigames?.isOpen() || this.karaoke?.isOpen() || this.supraOverlay?.isOpen()),
      });
      const { state: atmState, events: atmEvents } = this.atmosphereScheduler.tick(dt, {
        active: true,
        allowPopups,
      });
      this.atmosphereState = atmState;
      if (atmState?.match?.fixtureKey) {
        this.matchWatch.syncFixture(atmState.match.fixtureKey);
      }
      this._syncMatchBeatFromState(atmState.match, { allowPopups });
      this._handleAtmosphereEvents(atmEvents);
    }

    this.supraProps?.update(this.time);
    this.supraOverlay?.update(dt);
    this.barProps?.update(this.time, this.playerPos);
    this.karaokeProp?.update(this.time, this.playerPos, this.sound?.beatEnergy || 0, dt);
    this.atm?.update(this.time, this.playerPos);
    this.boothSeating?.update(this.time, this.playerPos, this.seatedSeat?.id || null);
    this.boothTables?.update(this.time, this.playerPos, this.boothTables.state);
    const isOutside = this.boulevard ? this.boulevard.isOutside(this.playerPos) : false;
    if (this.boothTables && (this.phase === 'playing' || this.phase === 'menu')) {
      const tableEvents = tickBoothTables(this.boothTables.state, dt, {
        seatedBoothId: this.seatedSeat?.boothId || null,
        outside: isOutside,
        heat: this.heat,
      });
      if (tableEvents.includes('quiet_sit')) {
        this.buzz = Math.max(0, this.buzz - 8);
        this.hangover = Math.max(0, this.hangover - 10);
        this.addRespect(8);
        this.sound.playCheers();
        this.hud.pushToast('QUIET BOOTH • -8% BUZZ • +8 RESPECT', 'success', 2.6);
        this.spawnPlayerBubble('This corner of the bar actually lets you breathe.', 2.8);
      }
      if (tableEvents.includes('coat_cleared')) {
        this.hud.pushToast('BORIS CLEARED YOUR PINT FROM BOOTH #3', 'warning', 2.8);
        this.spawnPlayerBubble('The glass is gone. Should have stayed under two stars.', 2.8);
      }
    }
    if (this.highTopTables && (this.phase === 'playing' || this.phase === 'menu')) {
      const highTopEvents = tickHighTopTables(this.highTopTables.state, dt, {
        outside: isOutside,
        heat: this.heat,
      });
      for (const ev of highTopEvents) {
        if (ev.type === 'drink_cleared') {
          const def = this._getHighTopDef(ev.tableId);
          const tableLabel = def ? def.name.toUpperCase() : 'THE HIGH-TOP';
          this.hud.pushToast(`BORIS CLEARED YOUR DRINK FROM ${tableLabel}`, 'warning', 2.8);
          this.spawnPlayerBubble('Left my glass too long with two stars. Gone.', 2.8);
        }
      }
    }
    this.highTopTables?.update(this.time, dt, this.highTopTables.state);
    this.boulevard?.update(this.time, isOutside, this.hangover / 100, this.atmosphereState, dt, this.playerPos);
    if (isOutside && this.phase === 'playing' && this.boulevard?.getJohnsonState) {
      const johnson = this.boulevard.getJohnsonState();
      if (
        johnson &&
        johnson.ambientCooldown <= 0 &&
        johnson.talkTimer <= 0 &&
        johnson.poseTimer <= 0 &&
        Math.hypot(this.playerPos.x - johnson.x, this.playerPos.z - johnson.z) <= 9.5
      ) {
        johnson.ambientCooldown = 16 + Math.random() * 8;
        this.spawnWorldBubble('npc_johnson', johnson.name, nextJohnsonLine(johnson), 'npc', 4.2, () =>
          this.boulevard.getJohnsonWorldPos()
        );
      }
    }
    this._updateSpatialAudio(dt, isOutside);

    const brawlState = this.brawl ? this.brawl.getState() : null;
    const brawlActive = Boolean(
      brawlState &&
        (brawlState.activeFighters.length > 0 || brawlState.bystandersRecording.length > 0)
    );
    if (brawlActive || this.bouncerChasing) {
      this.partyTimer = 0;
      for (const npc of this.npcs) {
        npc.partyTimer = 0;
        npc.partyPhase = null;
        npc.partySlot = null;
      }
    }
    if (this.partyFx) {
      let partySumX = 0;
      let partySumZ = 0;
      let partyCount = 0;
      for (const npc of this.npcs) {
        if ((npc.partyTimer || 0) > 0 && npc.partyPhase) {
          partySumX += npc.pos.x;
          partySumZ += npc.pos.z;
          partyCount += 1;
        }
      }
      const partyCenter =
        partyCount > 0
          ? { x: partySumX / partyCount, z: partySumZ / partyCount }
          : { x: this.playerPos.x, z: this.playerPos.z };
      this.partyFx.update(dt, {
        time: this.time,
        npcs: this.npcs,
        partyActive: this.partyTimer > 0,
        brawlActive,
        bouncerChasing: this.bouncerChasing,
        phase: this.phase,
        partyCenter,
        beatEnergy: this.sound?.beatEnergy || 0,
        room: this.layout.room,
      });
    }

    if (this.phase !== 'wasted' && this.phase !== 'busted') {
      this._syncTransforms(dt);
      this._updateNpcHeadLookAt(dt);
      if (this.seatedSeat) {
        const drinkAlpha = this.drinkTimer > 0 ? Math.sin((this.drinkTimer / 1.05) * Math.PI) : 0;
        this.boothSeating?.applySeatedPose(this.player, this.seatedSeat, drinkAlpha, this.time);
      } else if (this.dancingOnBar) {
        this.player.root.rotation.z = Math.sin(this.time * 7.6) * 0.12;
      }
      this._updateFollowCamera(dt);
    }

    if (this.phase === 'playing' || this.phase === 'menu') {
      this.multiplayer?.sendState({
        x: this.playerPos.x,
        y: this.dancingOnBar ? BAR_TOP_Y : this.seatedSeat ? this.seatedSeat.pos[1] : 0,
        z: this.playerPos.z,
        yaw: this.playerYaw,
        anim: this.lastAnimName,
        buzz: this.buzz,
        sitting: Boolean(this.seatedSeat),
        dancing: Boolean(this.dancingOnBar),
        outside: isOutside,
      });
    }

    const trackLabel = this.sound.getTrackLabel(JUKEBOX_TRACKS);
    const zoneLabel = this._getZoneLabel();
    this.hud.updateStats(this, trackLabel, zoneLabel);
    this.hud.drawRadar(this.layout, this, this.npcs, this.multiplayer?.getRemotePlayers() || []);
    this.hud.updateBubbles(this.bubbles, this.camera, window.innerWidth, window.innerHeight);
  }

  _updatePlaying(dt) {
    // Brief juicy impact freeze-frame on punch connect
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
      return;
    }
    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 1.6);

    // Keyboard camera turn fallback (Q / C)
    const camTurnSpeed = 2.15;
    if (this.keys.has('KeyQ')) this.cameraYaw += camTurnSpeed * dt;
    if (this.keys.has('KeyC')) this.cameraYaw -= camTurnSpeed * dt;

    // Gentle drunk hiccup/burp
    if (this.buzz >= 52) {
      this.burpTimer -= dt;
      if (this.burpTimer <= 0) {
        this.burpTimer = 9 + Math.random() * 8;
        this.sound.playBurp();
        this.spawnPlayerBubble(SLURRED_TOASTS[Math.floor(Math.random() * SLURRED_TOASTS.length)], 2.4);
      }
    }

    // Slow passive buzz decay, hangover fade (3x faster on Batumi Boulevard!), & heat cooldown
    const isOutsideNow = this.boulevard ? this.boulevard.isOutside(this.playerPos) : false;
    this.buzz = Math.max(0, this.buzz - dt * 0.22);
    if (this.hangover > 0) {
      this.hangover = Math.max(0, this.hangover - dt * (isOutsideNow ? 2.6 : 0.8));
    }
    if (this.time - this.lastCoolTime > 11.0 && this.heat > 0) {
      this.heat = Math.max(0, this.heat - dt * 0.085);
    }
    if (this.boothTables?.state.hidingTimer > 0 && this.heat > 0) {
      this.heat = Math.max(0, this.heat - dt * 0.22);
    }

    // Toggle crawling mode at >= 50% buzz (with 2% hysteresis so it doesn't flicker)
    if (this.dancingOnBar) {
      this.heat = Math.min(5, this.heat + dt * 0.07);
      if (!this.barDanceHeatToast && this.heat >= 1) {
        this.barDanceHeatToast = true;
        this.hud.pushToast('BORIS NOTICED THE BAR DANCE', 'warning', 2.2);
      }
    }

    if (this.dancingOnBar && this.buzz >= GAME_TUNING.crawlBuzz) {
      this.hopDownFromBar(true);
    }

    if (!this.isCrawling && this.buzz >= GAME_TUNING.crawlBuzz) {
      this.isCrawling = true;
      this.hud.pushToast('50% BUZZ — CRAWLING MODE!', 'warning', 3.0);
      this.spawnPlayerBubble('Floor... feels so cozy...', 2.8);
    } else if (this.isCrawling && this.buzz < GAME_TUNING.crawlBuzz - 2) {
      this.isCrawling = false;
      this.hud.pushToast('BACK ON YOUR FEET!', 'success', 2.4);
      this.spawnPlayerBubble('Whoa... I can stand again!', 2.4);
    }
    this.crawlPoseBlend = THREE.MathUtils.lerp(
      this.crawlPoseBlend,
      this.isCrawling ? 1 : 0,
      Math.min(1, dt * 4.5)
    );

    // Movement input relative to camera yaw (keyboard + mobile touch joystick)
    const { inFwd, inRight, moving: rawMoving, sprinting } = this._getCombinedMoveInput();
    const moving = !this.seatedSeat && rawMoving;
    const drunkNorm = Math.min(1, this.buzz / 100);
    const bsNow = this.brawl ? this.brawl.getState() : null;

    if (this.seatedSeat) {
      // Allow drinking & waving while seated; keep player locked to cushion
      this.stepTimer = 0.08;
    } else if (bsNow?.dodging) {
      this.playerPos.x += bsNow.dodgeVelX * dt;
      this.playerPos.z += bsNow.dodgeVelZ * dt;
    } else {
      let moveX = 0;
      let moveZ = 0;
      if (moving) {
        const fwdX = -Math.sin(this.cameraYaw);
        const fwdZ = -Math.cos(this.cameraYaw);
        const rightX = Math.cos(this.cameraYaw);
        const rightZ = -Math.sin(this.cameraYaw);
        moveX = fwdX * inFwd + rightX * inRight;
        moveZ = fwdZ * inFwd + rightZ * inRight;
        const len = Math.hypot(moveX, moveZ) || 1;
        moveX /= len;
        moveZ /= len;

        // Drunken stumble lateral drift!
        if (drunkNorm > 0.28) {
          this.stumblePhase += dt * (sprinting ? 4.4 : 3.0);
          const drift = Math.sin(this.stumblePhase) * (drunkNorm - 0.25) * (sprinting ? 0.52 : 0.34);
          const perpX = -moveZ;
          const perpZ = moveX;
          moveX += perpX * drift;
          moveZ += perpZ * drift;
          const nLen = Math.hypot(moveX, moveZ) || 1;
          moveX /= nLen;
          moveZ /= nLen;
        }

        const baseSpeed = this.isCrawling
          ? sprinting
            ? GAME_TUNING.crawlSprintSpeed
            : GAME_TUNING.crawlSpeed
          : sprinting
            ? GAME_TUNING.sprintSpeed * (this.hangover > 0 ? 0.78 : 1.0)
            : GAME_TUNING.walkSpeed;
        const blockMult = bsNow?.blocking ? 0.55 : 1.0;
        const danceMult = this.dancingOnBar ? 0.42 : 1.0;
        const speed = baseSpeed * blockMult * danceMult * (1 - (this.isCrawling ? 0 : drunkNorm * 0.12));
        this.playerPos.x += moveX * speed * dt;
        this.playerPos.z += moveZ * speed * dt;
        if (this.dancingOnBar) clampToBarTop(this.playerPos);

        const targetYaw = Math.atan2(-moveX, -moveZ);
        this.playerYaw = angleLerp(this.playerYaw, targetYaw, Math.min(1, dt * 11));

        this.stepTimer -= dt;
        if (this.stepTimer <= 0) {
          const surface = detectFootstepSurface(this.playerPos, isOutsideNow);
          this.sound.playFootstep(drunkNorm, sprinting, surface);
          this.stepTimer = (sprinting ? 0.27 : 0.39) + (drunkNorm > 0.4 ? (Math.random() - 0.5) * 0.11 : 0);
        }
      } else {
        this.stepTimer = 0.08;
      }
    }

    // Collision vs room + static props (or Batumi Boulevard terrace clamp when outside)
    if (this.dancingOnBar) {
      clampToBarTop(this.playerPos);
    } else if (!this.seatedSeat) {
      this._resolveCollisions(this.playerPos, GAME_TUNING.playerRadius, true);
    }

    // Collision vs NPCs + bumping complaint / trouble!
    for (const npc of this.npcs) {
      const dx = this.playerPos.x - npc.pos.x;
      const dz = this.playerPos.z - npc.pos.z;
      const minDist = GAME_TUNING.playerRadius + GAME_TUNING.npcRadius;
      const d = Math.hypot(dx, dz);
      if (d < minDist && d > 1e-4) {
        const push = minDist - d;
        this.playerPos.x += (dx / d) * push;
        this.playerPos.z += (dz / d) * push;

        // If bumping into NPC while tipsy/drunk or sprinting, trigger funny complaint & heat!
        const lastBump = this.bumpCooldown.get(npc.id) || -99;
        if ((this.buzz >= 30 || sprinting) && this.time - lastBump > 3.6 && npc.id !== 'npc_bartender') {
          this.bumpCooldown.set(npc.id, this.time);
          const lines = NPC_LINES[npc.id]?.drunkLines || ['Hey! Watch it!'];
          this.spawnBubble(
            npc,
            npc.name,
            npc.id === 'npc_bouncer' ? 'Watch yourself, buddy.' : lines[Math.floor(Math.random() * lines.length)],
            npc.id === 'npc_bouncer' ? 'bouncer' : 'npc',
            2.8
          );
          this.addHeat(this.buzz >= 55 ? 0.72 : 0.42, `BUMPED ${npc.name.toUpperCase()}!`);
        }
      }
    }

    // Drink, wave, emote dance & punch timers
    if (this.drinkTimer > 0) this.drinkTimer = Math.max(0, this.drinkTimer - dt);
    if (this.waveTimer > 0) this.waveTimer = Math.max(0, this.waveTimer - dt);
    if (this.emoteDanceTimer > 0) this.emoteDanceTimer = Math.max(0, this.emoteDanceTimer - dt);
    if (this.punchCooldown > 0) this.punchCooldown = Math.max(0, this.punchCooldown - dt);
    if (this.punchTimer > 0) {
      this.punchTimer = Math.max(0, this.punchTimer - dt);
      // Connect punch impact right as the right cross whips forward (~0.21s into 0.50s clip)
      if (this.punchHitPending && this.punchTimer <= 0.30) {
        this._resolvePunchImpact();
      }
    }

    // Player animation selection with smooth crossfading
    let animName = 'Idle';
    let animSpeed = 1.0;
    if (this.punchTimer > 0.04 && this.player.anim.has('Punch')) {
      animName = 'Punch';
      animSpeed = 1.05;
    } else if (this.isCrawling && this.player.anim.has('Crawl')) {
      animName = 'Crawl';
      animSpeed = moving ? (sprinting ? 1.45 : 1.0) : 0.06;
    } else if (this.drinkTimer > 0.05 && this.player.anim.has('Drink')) {
      animName = 'Drink';
      animSpeed = 1.15;
    } else if (this.waveTimer > 0.05 && this.player.anim.has('Wave')) {
      animName = 'Wave';
    } else if (moving) {
      if (this.buzz >= 42 && this.player.anim.has('Stagger')) {
        animName = 'Stagger';
        animSpeed = sprinting ? 1.25 : 0.95;
      } else {
        animName = 'Walk';
        animSpeed = sprinting ? 1.38 : 1.0;
      }
    } else if (this.heldDrink && this.player.anim.has('HoldIdle')) {
      animName = 'HoldIdle';
    }
    if (this.dancingOnBar && this.player.anim.has('Wave')) {
      animName = 'Wave';
      animSpeed = 1.35;
    }
    this.lastAnimName = this.seatedSeat
      ? 'Sit'
      : bsNow?.blocking
        ? 'Block'
        : this.emoteDanceTimer > 0 && !this.isCrawling && this.punchTimer <= 0.04
          ? 'Dance'
          : animName;
    this.player.anim.play(animName, { fade: 0.18, timeScale: animSpeed });
    this.player.anim.update(dt);
    const drinkAlpha = this.drinkTimer > 0 ? Math.sin((this.drinkTimer / 1.05) * Math.PI) : 0;
    updateFallbackPose(this.player, dt, drinkAlpha);

    // Update Brawl combat AI, telegraphs, projectiles, bystanders & player HP/KO
    if (this.brawl) {
      const br = this.brawl.update(dt, {
        phase: this.phase,
        playerPos: this.playerPos,
        playerYaw: this.playerYaw,
        npcs: this.npcs,
        isCrawling: this.isCrawling,
        resolveCollisions: (p, r) => this._resolveCollisions(p, r, false),
        spawnBubble: (npc, speaker, text, kind, dur) => this.spawnBubble(npc, speaker, text, kind, dur),
        pushToast: (text, kind, dur) => this.hud.pushToast(text, kind, dur),
        time: this.time,
      });
      if (br) {
        if (!this.seatedSeat && (br.playerPushX || br.playerPushZ)) {
          this.playerPos.x += br.playerPushX || 0;
          this.playerPos.z += br.playerPushZ || 0;
          this._resolveCollisions(this.playerPos, GAME_TUNING.playerRadius, true);
        }
        if (br.shakeDelta) {
          this.cameraShake = Math.max(this.cameraShake, br.shakeDelta);
        }
        if (br.koTriggered) {
          this.hud.pushToast(`KO'D BY ${String(br.knockedOutBy || 'THE BAR').toUpperCase()}!`, 'danger', 3.4);
          this.triggerWastedSequence('ko', br.knockedOutBy || 'The Bar');
          return;
        }
      }
    }

    // Update NPCs & Bouncer AI
    this._updateNpcs(dt);

    // Update closest contextual interact prompt
    this.activePrompt = this._findClosestPrompt();
  }

  _updateNpcs(dt) {
    // Bouncer chase state at >= 2 stars
    this.bouncerChasing = this.heat >= 2.0 && !!this.bouncer;
    if (this.bouncerWarnCooldown > 0) this.bouncerWarnCooldown -= dt;
    if (this.partyTimer > 0) {
      this.partyTimer = Math.max(0, this.partyTimer - dt);
      if (this.bouncerChasing) this.partyTimer = 0;
    }

    const danceQuotes = ['OPA! Dance it out!', 'Gaumarjos!', 'Batumi vibes!', 'Best night at Pinta!', 'Heyy, nice moves!'];

    for (const npc of this.npcs) {
      let moving = false;
      if (npc === this.bouncer) {
        if (this.bouncerChasing) {
          const dx = this.playerPos.x - npc.pos.x;
          const dz = this.playerPos.z - npc.pos.z;
          const d = Math.hypot(dx, dz);
          if (d <= GAME_TUNING.bouncerCatchDist) {
            const hiding =
              this.boothTables?.state.hidingTimer > 0 && this.seatedSeat?.boothId === BOOTH3_ID;
            if (!hiding) {
              this.triggerEnd('busted');
              return;
            }
          }
          const speed = this.heat >= 4.0 ? GAME_TUNING.bouncerRageSpeed : GAME_TUNING.bouncerChaseSpeed;
          npc.pos.x += (dx / d) * speed * dt;
          npc.pos.z += (dz / d) * speed * dt;
          this._resolveCollisions(npc.pos, GAME_TUNING.npcRadius);
          npc.yaw = angleLerp(npc.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 8));
          moving = true;

          if (this.bouncerWarnCooldown <= 0) {
            this.bouncerWarnCooldown = 4.6;
            const lines = NPC_LINES.npc_bouncer.chaseLines;
            this.spawnBubble(npc, 'Boris', lines[Math.floor(Math.random() * lines.length)], 'bouncer', 2.4);
          }
        }
      }

      // Autonomous roaming/pacing for ALL NPCs (pauses politely and faces Valeko when chatting/ordering)
      const isEngaged =
        this.phase === 'menu' &&
        Math.hypot(this.playerPos.x - npc.pos.x, this.playerPos.z - npc.pos.z) < GAME_TUNING.interactDistance + 0.5;
      const patrol = NPC_PATROLS[npc.id];
      const inBrawl = npc.brawlState === 'fight' || npc.brawlState === 'record';
      if (inBrawl || (npc === this.bouncer && this.bouncerChasing)) {
        npc.partyTimer = 0;
        npc.partyPhase = null;
        npc.supraSlot = null;
        npc.supraBoothId = null;
        npc.supraPhase = null;
        npc.tvCrowdTimer = 0;
        npc.tvCrowdSlot = null;
        npc.tvGlanceTimer = 0;
      }

      // Gather around the west booth table while hosting a Georgian supra
      let inSupra = false;
      if (!moving && npc.supraSlot && this.activeSupra && !inBrawl && !(npc === this.bouncer && this.bouncerChasing)) {
        inSupra = true;
        npc.supraElapsed = (npc.supraElapsed || 0) + dt;
        const tableCenter = getSupraTableCenter(npc.supraBoothId) || this.playerPos;
        const dx = npc.supraSlot.x - npc.pos.x;
        const dz = npc.supraSlot.z - npc.pos.z;
        const d = Math.hypot(dx, dz);
        if (npc.supraPhase === 'gather' && d > 0.24 && npc.supraElapsed < 4.2) {
          const step = Math.min(d, 2.1 * dt);
          const prevX = npc.pos.x;
          const prevZ = npc.pos.z;
          npc.pos.x += (dx / d) * step;
          npc.pos.z += (dz / d) * step;
          this._resolveCollisions(npc.pos, GAME_TUNING.npcRadius);
          if (Math.hypot(npc.pos.x - prevX, npc.pos.z - prevZ) < step * 0.2) {
            npc.supraPhase = 'seated';
          } else {
            npc.yaw = angleLerp(npc.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 8));
            moving = true;
          }
        } else {
          npc.supraPhase = 'seated';
          const fx = tableCenter.x - npc.pos.x;
          const fz = tableCenter.z - npc.pos.z;
          npc.yaw = angleLerp(npc.yaw, Math.atan2(-fx, -fz), Math.min(1, dt * 6));
        }
      }

      // Gather around Valeko, drink together, then dance on a whole-bar round!
      let inParty = false;
      if (!moving && npc.partyTimer > 0 && !inBrawl && !(npc === this.bouncer && this.bouncerChasing)) {
        inParty = true;
        npc.partyTimer = Math.max(0, npc.partyTimer - dt);
        npc.partyElapsed = (npc.partyElapsed || 0) + dt;
        const tx = this.playerPos.x - npc.pos.x;
        const tz = this.playerPos.z - npc.pos.z;
        const toHeroYaw = Math.atan2(-tx, -tz);

        if (npc.partyPhase === 'gather' && npc.partySlot) {
          const dx = npc.partySlot.x - npc.pos.x;
          const dz = npc.partySlot.z - npc.pos.z;
          const d = Math.hypot(dx, dz);
          if (d <= 0.24 || npc.partyElapsed > 3.6) {
            npc.partyPhase = 'drink';
            npc.partyDrinkTimer = 2.4;
            npc.yaw = angleLerp(npc.yaw, toHeroYaw, 0.7);
          } else {
            const step = Math.min(d, 2.05 * dt);
            const prevX = npc.pos.x;
            const prevZ = npc.pos.z;
            npc.pos.x += (dx / d) * step;
            npc.pos.z += (dz / d) * step;
            this._resolveCollisions(npc.pos, GAME_TUNING.npcRadius);
            if (Math.hypot(npc.pos.x - prevX, npc.pos.z - prevZ) < step * 0.2) {
              npc.partyPhase = 'drink';
              npc.partyDrinkTimer = 2.4;
            } else {
              npc.yaw = angleLerp(npc.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 8));
              moving = true;
            }
          }
        } else if (npc.partyPhase === 'drink') {
          npc.yaw = angleLerp(npc.yaw, toHeroYaw, Math.min(1, dt * 6));
          npc.partyDrinkTimer -= dt;
          if (npc.partyDrinkTimer <= 0) {
            npc.partyPhase = 'dance';
            if (!npc.partyChanted) {
              npc.partyChanted = true;
              const q = danceQuotes[Math.floor((npc.partySeed * 10 + this.time) % danceQuotes.length)];
              this.spawnBubble(npc, npc.name, q, npc.id === 'npc_bouncer' ? 'bouncer' : 'npc', 2.4);
            }
          }
        } else if (npc.partyPhase === 'dance') {
          const sway = Math.sin(this.time * 5.8 + (npc.partySeed || 0)) * 0.36;
          npc.yaw = angleLerp(npc.yaw, toHeroYaw + sway, Math.min(1, dt * 8));
        }

        if (npc.partyTimer <= 0) {
          npc.partyPhase = null;
          npc.partySlot = null;
        }
      }

      if (npc.tvGlanceTimer > 0) {
        npc.tvGlanceTimer = Math.max(0, npc.tvGlanceTimer - dt);
        const glanceYaw = facingYawTowardTv(npc.pos, DEFAULT_TV_POS);
        npc.yaw = angleLerp(npc.yaw, glanceYaw, Math.min(1, dt * 5.5));
      }

      let inTvCrowd = false;
      if (
        !moving &&
        (npc.tvCrowdTimer || 0) > 0 &&
        npc.tvCrowdSlot &&
        !inBrawl &&
        !(npc === this.bouncer && this.bouncerChasing)
      ) {
        inTvCrowd = true;
        npc.tvCrowdTimer = Math.max(0, npc.tvCrowdTimer - dt);
        const dx = npc.tvCrowdSlot.x - npc.pos.x;
        const dz = npc.tvCrowdSlot.z - npc.pos.z;
        const d = Math.hypot(dx, dz);
        const tvYaw = facingYawTowardTv(npc.pos, DEFAULT_TV_POS);
        if (d > 0.22) {
          const step = Math.min(d, 2.2 * dt);
          npc.pos.x += (dx / d) * step;
          npc.pos.z += (dz / d) * step;
          this._resolveCollisions(npc.pos, GAME_TUNING.npcRadius);
          npc.yaw = angleLerp(npc.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 8));
          moving = true;
        } else {
          npc.yaw = angleLerp(npc.yaw, tvYaw, Math.min(1, dt * 6));
        }
        if (npc.tvCrowdTimer <= 0) npc.tvCrowdSlot = null;
      }

      if (npc.errand && npc.errand.ttl > 0 && !moving && !inParty && !inSupra && !inTvCrowd && !inBrawl && !(npc === this.bouncer && this.bouncerChasing)) {
        npc.errand.ttl -= dt;
        const dx = npc.errand.x - npc.pos.x;
        const dz = npc.errand.z - npc.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.18) {
          const step = Math.min(d, 1.85 * dt);
          npc.pos.x += (dx / d) * step;
          npc.pos.z += (dz / d) * step;
          this._resolveCollisions(npc.pos, GAME_TUNING.npcRadius);
          npc.yaw = angleLerp(npc.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 7));
          moving = true;
        } else {
          npc.yaw = angleLerp(npc.yaw, Math.atan2(-(this.playerPos.x - npc.pos.x), -(this.playerPos.z - npc.pos.z)), Math.min(1, dt * 6));
        }
        if (npc.errand.ttl <= 0) npc.errand = null;
      } else if (!moving && !inParty && !inSupra && !inTvCrowd && patrol && !isEngaged && !inBrawl && !(npc === this.bouncer && this.bouncerChasing)) {
        if (npc.talkingTimer > 0) {
          const tx = this.playerPos.x - npc.pos.x;
          const tz = this.playerPos.z - npc.pos.z;
          npc.yaw = angleLerp(npc.yaw, Math.atan2(-tx, -tz), Math.min(1, dt * 5));
        } else if (npc.patrolPause > 0) {
          npc.patrolPause -= dt;
          if (npc.id === 'npc_bartender') {
            npc.yaw = angleLerp(npc.yaw, 0, Math.min(1, dt * 4));
          }
        } else {
          const wp = patrol.waypoints[npc.patrolIndex % patrol.waypoints.length];
          const dx = wp.x - npc.pos.x;
          const dz = wp.z - npc.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.16) {
            npc.patrolIndex = (npc.patrolIndex + 1) % patrol.waypoints.length;
            const [pMin, pMax] = patrol.pauseRange;
            npc.patrolPause = pMin + Math.random() * (pMax - pMin);
            // Lena pauses by patrons and offers them a lively shot of Kakheti Chacha!
            if (npc.id === 'npc_jukebox' && npc.bubbleCooldown <= 0) {
              let targetX = this.playerPos.x;
              let targetZ = this.playerPos.z;
              let line = null;
              const dPlayer = Math.hypot(this.playerPos.x - npc.pos.x, this.playerPos.z - npc.pos.z);
              let closestNpc = null;
              let bestD = 3.2;
              for (const other of this.npcs) {
                if (other === npc) continue;
                const od = Math.hypot(other.pos.x - npc.pos.x, other.pos.z - npc.pos.z);
                if (od < bestD) {
                  bestD = od;
                  closestNpc = other;
                }
              }
              if (dPlayer < 3.4 && !this.boulevard?.isOutside(this.playerPos)) {
                line = Math.random() < 0.5 ? 'Gaumarjos, Valeko! Want a Chacha?' : 'Fresh 60% grape Chacha — 10₾ a shot!';
              } else if (closestNpc) {
                targetX = closestNpc.pos.x;
                targetZ = closestNpc.pos.z;
                const offers = {
                  npc_regular: 'Chacha, Igor? Careful, this one bites!',
                  npc_buddy: 'Chacha time, Alexey!',
                  npc_bouncer: 'Shot for the door, Boris?',
                  npc_bartender: "Chacha round, Mikhail 'grold'?",
                };
                line = offers[closestNpc.id] || 'Chacha, boys? Straight from Kakheti!';
              } else {
                line = "Who's ready for a round of Chacha?";
              }
              npc.yaw = angleLerp(npc.yaw, Math.atan2(-(targetX - npc.pos.x), -(targetZ - npc.pos.z)), 0.85);
              this.spawnBubble(npc, 'Lena', line, 'npc', 3.0);
              npc.bubbleCooldown = 8.5 + Math.random() * 4.0;
            }
          } else {
            const step = Math.min(d, patrol.speed * dt);
            const prevX = npc.pos.x;
            const prevZ = npc.pos.z;
            npc.pos.x += (dx / d) * step;
            npc.pos.z += (dz / d) * step;
            this._resolveCollisions(npc.pos, GAME_TUNING.npcRadius);
            if (Math.hypot(npc.pos.x - prevX, npc.pos.z - prevZ) < step * 0.25) {
              npc.patrolIndex = (npc.patrolIndex + 1) % patrol.waypoints.length;
              npc.patrolPause = 1.0 + Math.random() * 1.2;
            } else {
              npc.yaw = angleLerp(npc.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 6));
              moving = true;
            }
          }
        }
      } else if (isEngaged && !moving) {
        const tx = this.playerPos.x - npc.pos.x;
        const tz = this.playerPos.z - npc.pos.z;
        npc.yaw = angleLerp(npc.yaw, Math.atan2(-tx, -tz), Math.min(1, dt * 6));
      }

      if (npc.recoilTimer > 0) npc.recoilTimer = Math.max(0, npc.recoilTimer - dt);
      if (npc.angryTimer > 0) npc.angryTimer = Math.max(0, npc.angryTimer - dt);
      // Apply knockback impulse with smooth friction
      if (npc.knockVel && npc.knockVel.lengthSq() > 0.01) {
        npc.pos.x += npc.knockVel.x * dt;
        npc.pos.z += npc.knockVel.y * dt;
        this._resolveCollisions(npc.pos, GAME_TUNING.npcRadius);
        npc.knockVel.multiplyScalar(Math.max(0, 1 - dt * 8.5));
      }
      // Boris counter-shove if you punched the bouncer!
      if (npc.counterTimer > 0) {
        npc.counterTimer -= dt;
        if (npc.counterTimer <= 0 && npc === this.bouncer) {
          const cdx = this.playerPos.x - npc.pos.x;
          const cdz = this.playerPos.z - npc.pos.z;
          const cd = Math.hypot(cdx, cdz) || 1;
          if (cd < 2.2) {
            this.playerPos.x += (cdx / cd) * 0.55;
            this.playerPos.z += (cdz / cd) * 0.55;
            this._resolveCollisions(this.playerPos, GAME_TUNING.playerRadius);
            this.cameraShake = 0.36;
            this.sound.playPunchHit();
            this.spawnPlayerBubble('OOF!!', 1.4);
          }
        }
      }

      if (npc.talkingTimer > 0) npc.talkingTimer -= dt;
      const distToPlayer = Math.hypot(this.playerPos.x - npc.pos.x, this.playerPos.z - npc.pos.z);

      // Gentle ambient chatter when passing close
      if (!moving && distToPlayer < 2.9 && npc.bubbleCooldown <= 0 && npc.talkingTimer <= 0) {
        npc.bubbleCooldown = 14 + Math.random() * 14;
        const pool = NPC_LINES[npc.id]?.ambient;
        if (pool && pool.length) {
          this.spawnBubble(npc, npc.name, pool[Math.floor(Math.random() * pool.length)], npc.id === 'npc_bouncer' ? 'bouncer' : 'npc', 2.8);
        }
      }
      npc.bubbleCooldown -= dt;

      let animName = 'Idle';
      if (moving && npc.actor.anim.has('Walk')) animName = 'Walk';
      else if (npc.partyPhase === 'drink' && npc.actor.anim.has('Drink')) animName = 'Drink';
      else if (npc.partyPhase === 'dance' && npc.actor.anim.has('Wave')) animName = 'Wave';
      else if ((npc.talkingTimer > 0 || npc.partyPhase === 'drink' || npc.partyPhase === 'dance') && npc.actor.anim.has('Talk')) animName = 'Talk';

      const ts = this.bouncerChasing && npc === this.bouncer ? 1.25 : npc.partyPhase === 'dance' ? 1.35 : 1.0;
      npc.actor.anim.play(animName, { fade: 0.22, timeScale: ts });
      npc.actor.anim.update(dt);
      updateFallbackPose(npc.actor, dt, 0);
    }
  }

  _updateNpcHeadLookAt(dt) {
    const playerEyeY = getPlayerLookTargetY({
      isCrawling: this.isCrawling,
      seatedSeat: this.seatedSeat,
      dancingOnBar: this.dancingOnBar,
    });
    applyNpcHeadLookAt(this.npcs, this.playerPos, playerEyeY, dt);
  }

  _syncTransforms() {
    const emoteDancing = this.emoteDanceTimer > 0 && !this.seatedSeat && !this.isCrawling && !this.dancingOnBar;
    const danceBob = this.dancingOnBar
      ? Math.abs(Math.sin(this.time * 7.8)) * 0.07
      : emoteDancing
        ? Math.abs(Math.sin(this.time * 7.8)) * 0.05
        : 0;
    const rootY = this.dancingOnBar ? BAR_TOP_Y + danceBob : danceBob;
    this.player.root.position.set(this.playerPos.x, rootY, this.playerPos.z);
    this.player.root.rotation.y = this.playerYaw + (this.player.modelOffset ?? 0);
    if (emoteDancing) {
      this.player.root.rotation.z = Math.sin(this.time * 7.8) * 0.1;
    } else if (!this.dancingOnBar) {
      this.player.root.rotation.z = 0;
    }

    for (const npc of this.npcs) {
      let partyY = 0;
      let partyRotX = 0;
      let partyRotZ = 0;
      const offsetSign = (npc.actor.modelOffset ?? 0) === 0 ? -1 : 1;
      // Dramatic recoil tilt when punched!
      const recoilK = npc.recoilTimer > 0 ? Math.sin((npc.recoilTimer / 0.65) * Math.PI) : 0;
      if (recoilK <= 0 && npc.partyTimer > 0) {
        if (npc.partyPhase === 'drink') {
          const sipWave = Math.max(0, Math.sin(((2.4 - (npc.partyDrinkTimer || 0)) / 2.4) * Math.PI * 2));
          partyRotX = -sipWave * 0.22 * offsetSign;
          partyY = sipWave * 0.02;
        } else if (npc.partyPhase === 'dance') {
          const beat = this.sound?.beatEnergy || 0;
          const phase = this.time * 7.8 + (npc.partySeed || 0);
          partyY = Math.abs(Math.sin(phase)) * (0.09 + beat * 0.06);
          partyRotZ = Math.sin(phase * 0.5) * 0.14;
          partyRotX = Math.sin(phase) * 0.07;
        }
      }
      npc.actor.root.position.set(npc.pos.x, partyY, npc.pos.z);
      npc.actor.root.rotation.y = npc.yaw + (npc.actor.modelOffset ?? 0);
      npc.actor.root.rotation.x = recoilK > 0 ? recoilK * 0.36 * offsetSign : partyRotX;
      npc.actor.root.rotation.z = recoilK > 0 ? recoilK * Math.sin(this.time * 28) * 0.10 : partyRotZ;
    }

    // Keep held beer glass upright while holding/walking, and tilt naturally when sipping!
    if (this.heldDrink && this.heldDrink.instance && this.player.handSocket) {
      const mesh = this.heldDrink.instance.mesh;
      this.player.root.updateMatrixWorld(true);
      const sock = this.player.handSocket;
      const sockWorldQ = new THREE.Quaternion();
      sock.getWorldQuaternion(sockWorldQ);
      const sipArc = this.drinkTimer > 0.05 ? Math.sin((this.drinkTimer / 1.05) * Math.PI) : 0;
      // Tilt back toward the player's face during a sip (local +X tilt in player space facing -Z)
      const desiredWorldQ = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(sipArc * 0.72, this.playerYaw, 0, 'YXZ')
      );
      mesh.quaternion.copy(sockWorldQ).invert().multiply(desiredWorldQ);
      const upInSock = new THREE.Vector3(0, -0.055, 0).applyQuaternion(mesh.quaternion);
      mesh.position.copy(upInSock);
      // Keep glass from clipping beneath the wooden floor while crawling
      if (this.isCrawling) {
        const wpos = new THREE.Vector3();
        mesh.getWorldPosition(wpos);
        if (wpos.y < 0.14) {
          const lift = new THREE.Vector3(0, 0.14 - wpos.y, 0);
          mesh.position.add(lift.applyQuaternion(sockWorldQ.clone().invert()));
        }
      }
    }
  }

  _updateTitleCamera() {
    // Cinematic slow front-3/4 hero orbit showcasing player's face, MIRROR hoodie & cozy bar
    const px = this.playerPos.x;
    const pz = this.playerPos.z;
    const angle = Math.PI + Math.sin(this.titleOrbitAngle * 0.65) * 0.72;
    const dist = 2.45;
    const cx = px + Math.sin(angle) * dist;
    const cz = pz + Math.cos(angle) * dist;
    const cy = 1.56 + Math.sin(this.titleOrbitAngle * 1.1) * 0.08;
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(cx, cy, cz);
    // Aim slightly lower so the avatar sits cleanly above the bottom title overlay
    this.camera.lookAt(px + 0.12, 1.02, pz + 0.15);
  }

  _updateFollowCamera(dt) {
    if (this.partyFx) {
      const targetFov = this.partyFx.getPhotoTargetFov(this.seatedSeat);
      if (Math.abs(this.camera.fov - targetFov) > 0.02) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 7.5));
        this.camera.updateProjectionMatrix();
      }
    }

    // Photo-angle camera override when sitting in a booth (especially Hero Booth #2!)
    if (this.seatedSeat?.camera && !this.focusOverride) {
      const targetPos = new THREE.Vector3(...this.seatedSeat.camera.pos);
      const lookPos = new THREE.Vector3(...this.seatedSeat.camera.lookAt);
      const smooth = Math.min(1, dt * 6.5);
      this.camera.position.lerp(targetPos, smooth);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(lookPos);
      return;
    }

    const crawlT = this.crawlPoseBlend || 0;
    const standCamY = this.dancingOnBar ? GAME_TUNING.cameraTargetHeight + BAR_TOP_Y : GAME_TUNING.cameraTargetHeight;
    const camTargetY = THREE.MathUtils.lerp(standCamY, 0.56, crawlT);
    const target = this.focusOverride
      ? this.focusOverride.clone()
      : new THREE.Vector3(this.playerPos.x, camTargetY, this.playerPos.z);

    const dist = this.focusOverride ? 2.15 : THREE.MathUtils.lerp(GAME_TUNING.cameraDist, 2.35, crawlT);
    const pitch = this.focusOverride ? 0.32 : THREE.MathUtils.lerp(this.cameraPitch, 0.24, crawlT);
    const horizDist = Math.cos(pitch) * dist;
    const vertOffset = Math.sin(pitch) * dist + THREE.MathUtils.lerp(0.14, 0.08, crawlT);

    const desired = new THREE.Vector3(
      target.x + Math.sin(this.cameraYaw) * horizDist,
      target.y + vertOffset,
      target.z + Math.cos(this.cameraYaw) * horizDist
    );

    // Clamp cleanly inside room walls indoors, or keep open seafront framing along the expanded boulevard!
    const outside = this.boulevard ? this.boulevard.isOutside(this.playerPos) : false;
    if (outside) {
      desired.x = THREE.MathUtils.clamp(desired.x, STREET_BOUNDS.minX - 0.3, STREET_BOUNDS.maxX + 0.3);
      desired.z = THREE.MathUtils.clamp(desired.z, STREET_BOUNDS.minZ - 0.15, STREET_BOUNDS.maxZ + 0.55);
      desired.y = THREE.MathUtils.clamp(desired.y, 0.85, 6.2);
    } else {
      const { minX, maxX, minZ, maxZ, ceilingY } = this.layout.room;
      desired.x = THREE.MathUtils.clamp(desired.x, minX + 0.38, maxX - 0.38);
      desired.z = THREE.MathUtils.clamp(desired.z, minZ + 0.38, maxZ - 0.38);
      desired.y = THREE.MathUtils.clamp(desired.y, crawlT > 0.3 ? 0.45 : 0.55, Math.min(ceilingY - 0.28, 2.04));
    }

    // Drunken camera sway & dutch roll scaling smoothly with Buzz!
    const drunkNorm = Math.min(1, this.buzz / 100);
    let roll = 0;
    if (drunkNorm > 0.24 && this.phase === 'playing') {
      const k = (drunkNorm - 0.24) / 0.76;
      desired.x += Math.sin(this.time * 1.7) * k * 0.22;
      desired.y += Math.cos(this.time * 2.3) * k * 0.12;
      roll = Math.sin(this.time * 1.45) * k * 0.13;
    }

    // Punch / counter-hit screen shake
    if (this.cameraShake > 0.005) {
      desired.x += (Math.random() - 0.5) * this.cameraShake * 0.45;
      desired.y += (Math.random() - 0.5) * this.cameraShake * 0.35;
      roll += (Math.random() - 0.5) * this.cameraShake * 0.06;
    }

    const smooth = Math.min(1, dt * 8.5);
    this.camera.position.lerp(desired, smooth);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(target);
    if (Math.abs(roll) > 0.0005) {
      this.camera.rotateZ(roll);
    }
  }

  _updateSpatialAudio(dt, outside) {
    this.sound?.updateSpatial?.({
      playerPos: this.playerPos,
      playerYaw: this.playerYaw,
      cameraYaw: this.cameraYaw,
      outside,
      jukeboxPos: resolveJukeboxPos(this.layout),
      tvPos: DEFAULT_TV_POS,
      rainIntensity: this.atmosphereState?.rainIntensity || 0,
      dt,
    });
  }

  setForceRain(on) {
    this.atmosphereScheduler.setForceRain?.(on);
    this.atmosphereState = this.atmosphereScheduler.getState();
    return this.atmosphereState?.rainIntensity || 0;
  }

  _syncProgression(force = false) {
    const cashInt = Math.max(0, Math.round(this.cash));
    const respectInt = Math.max(0, Math.round(this.respect));
    if (!force && cashInt === this._lastSavedCash && respectInt === this._lastSavedRespect) {
      return;
    }
    this._lastSavedCash = cashInt;
    this._lastSavedRespect = respectInt;
    const { state, newlyUnlocked } = syncCosmeticUnlocks({
      ...this.progression,
      cash: cashInt,
      respect: respectInt,
    });
    this.progression = state;
    if (newlyUnlocked.length > 0) {
      this.sound.playCheers();
      for (const id of newlyUnlocked) {
        const def = getCosmeticDef(id);
        if (def) {
          this.hud.pushToast(`UNLOCKED: ${def.name.toUpperCase()}!`, 'legend', 3.4);
        }
      }
    }
    saveProgression(this.progression);
    this.hud.refreshVipIfOpen?.();
  }

  getProgression() {
    return {
      ...this.progression,
      cash: Math.max(0, Math.round(this.cash)),
      respect: Math.max(0, Math.round(this.respect)),
      highScores: { ...this.progression.highScores },
      unlockedCosmetics: [...this.progression.unlockedCosmetics],
      equippedCosmetics: [...this.progression.equippedCosmetics],
    };
  }

  setPlayerName(rawName) {
    const name = sanitizePlayerName(rawName, this.progression.name);
    this.progression = { ...this.progression, name };
    this.multiplayer?.setLocalName(name);
    this._syncProgression(true);
    return name;
  }

  buyCosmetic(id) {
    this._syncProgression(true);
    const res = purchaseCosmetic(this.progression, id);
    if (!res.ok) return res;
    this.progression = res.state;
    this.cash = res.state.cash;
    this._lastSavedCash = Math.round(this.cash);
    this.cosmetics?.applyEquipped(this.progression.equippedCosmetics);
    if (this.heldDrink?.instance?.mesh) {
      this.cosmetics?.syncHeldDrink(this.heldDrink.instance.mesh, this.heldDrink.id === 'flight');
    }
    saveProgression(this.progression);
    this.sound.playCashDing();
    this.sound.playCheers();
    const def = getCosmeticDef(id);
    if (def) this.hud.pushToast(`EQUIPPED ${def.name.toUpperCase()}!`, 'success', 2.6);
    return res;
  }

  toggleCosmetic(id) {
    const res = toggleCosmeticState(this.progression, id);
    if (!res.ok) return res;
    this.progression = res.state;
    this.cosmetics?.applyEquipped(this.progression.equippedCosmetics);
    if (this.heldDrink?.instance?.mesh) {
      this.cosmetics?.syncHeldDrink(this.heldDrink.instance.mesh, this.heldDrink.id === 'flight');
    }
    saveProgression(this.progression);
    this.sound.playUiTick();
    return res;
  }

  _getZoneLabel() {
    if (this.boulevard?.isOutside(this.playerPos)) return 'BATUMI BOULEVARD';
    if (this.playerPos.z < -0.9) return 'MAIN BAR';
    if (this.playerPos.x < -3.3) return 'WEST BOOTHS';
    if (this.playerPos.x > 3.6 && this.playerPos.z < -2.0) return 'JUKEBOX CORNER';
    if (this.playerPos.z > 3.6) return 'BOULEVARD DOOR';
    return 'BATUMI';
  }
}
