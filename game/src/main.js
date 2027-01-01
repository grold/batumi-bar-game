import * as THREE from 'three';
import {
  buildAtmosphere,
  buildPubEnvironment,
  createContactShadowSystem,
  fetchBarLayout,
  loadBarInterior,
  loadCharacterAsset,
  preloadBeerModels,
} from './assets.js';
import { SoundEngine } from './audio.js';
import { buildTbcAtm } from './atm.js';
import { buildWashroom } from './washroom.js';
import { buildBarMiniGameProps } from './bar_props.js';
import { buildBarStools } from './bar_stools.js';
import { buildBoothSeating } from './booth_seating.js';
import { buildBoothTables } from './booth_tables.js';
import { buildSupraProps, createSupraOverlay } from './supra.js';
import { buildBatumiBoulevard } from './boulevard.js';
import { BrawlSystem } from './brawl.js';
import { BEER_MENU, DEFAULT_LAYOUT } from './config.js';
import { createCosmeticsController } from './cosmetics.js';
import { GameSimulation } from './gameplay.js';
import { HudController } from './hud.js';
import { DEFAULT_LOAD_WEIGHTS, createLoadingTracker } from './loading.js';
import './karaoke.css';
import { KaraokeOverlay, buildKaraokeMicProp } from './karaoke.js';
import { buildMediaScreens } from './media_screens.js';
import { MinigameManager } from './minigames.js';
import { MultiplayerClient } from './multiplayer.js';
import { attachNpcProps } from './npc_props.js';
import { createPartyFx } from './party_fx.js';
import { createFrameGrabber, createPhotoBooth, createPhotoWall } from './photo_save.js';
import { loadProgression } from './progression.js';
import { TouchControls } from './touch_controls.js';

const NPC_FALLBACKS = {
  npc_bartender: { torsoColor: '#2d3138', sleeveColor: '#3a3f47', pantsColor: '#191a1c', hairColor: '#2f241d', apron: true, broad: true, scale: 1.02 },
  npc_regular: { torsoColor: '#505b3a', sleeveColor: '#485234', pantsColor: '#2c3038', hairColor: '#5a3d28', scale: 0.99 },
  npc_buddy: { torsoColor: '#6d2530', sleeveColor: '#61212b', pantsColor: '#222833', hairColor: '#6c4930', scale: 1.0 },
  npc_jukebox: { torsoColor: '#266d78', sleeveColor: '#225f69', pantsColor: '#1f232c', hairColor: '#3b241d', headphones: true, scale: 0.94 },
  npc_bouncer: { torsoColor: '#171719', sleeveColor: '#1d1d21', pantsColor: '#121215', hairColor: '#23201e', sunglasses: true, broad: true, scale: 1.08 },
  npc_johnson: { torsoColor: '#145852', sleeveColor: '#145852', pantsColor: '#4c283e', hairColor: '#cbc9c4', sunglasses: true, scale: 0.99 },
};

function createInitialLoadTasks() {
  const tasks = [
    { id: 'layout', label: 'Loading bar layout…', weight: DEFAULT_LOAD_WEIGHTS.layout },
    { id: 'bar_interior', label: 'Loading bar interior…', weight: DEFAULT_LOAD_WEIGHTS.bar_interior },
    { id: 'player', label: 'Loading Valeko…', weight: DEFAULT_LOAD_WEIGHTS.player },
  ];
  for (const n of DEFAULT_LAYOUT.npcs) {
    tasks.push({
      id: n.id,
      label: `Loading ${n.name}…`,
      weight: DEFAULT_LOAD_WEIGHTS[n.id] ?? 0.06,
    });
  }
  tasks.push({
    id: 'npc_johnson',
    label: 'Loading Harry Johnson…',
    weight: DEFAULT_LOAD_WEIGHTS.npc_johnson ?? 0.06,
  });
  const seenModels = new Set();
  for (const b of BEER_MENU) {
    if (!b.model || seenModels.has(b.model)) continue;
    seenModels.add(b.model);
    tasks.push({
      id: `beer:${b.id}`,
      label: 'Chilling the pints…',
      weight: b.id === 'flight' ? DEFAULT_LOAD_WEIGHTS.beer_flight : DEFAULT_LOAD_WEIGHTS.beer_default,
    });
  }
  tasks.push({ id: 'setup', label: 'Setting up scene & lights…', weight: DEFAULT_LOAD_WEIGHTS.setup });
  return tasks;
}

function createLoadingUI() {
  const screen = document.getElementById('loading-screen');
  const statusEl = document.getElementById('loading-status');
  const percentEl = document.getElementById('loading-percent');
  const barEl = document.getElementById('loading-bar');
  const fillEl = document.getElementById('loading-bar-fill');
  const errorEl = document.getElementById('loading-error');
  const actionsEl = document.getElementById('loading-actions');
  const retryBtn = document.getElementById('loading-retry-btn');
  const playBtn = document.getElementById('play-btn');

  if (playBtn) {
    playBtn.disabled = true;
    playBtn.setAttribute('aria-disabled', 'true');
  }
  retryBtn?.addEventListener('click', () => window.location.reload());

  let lastPct = -1;
  let lastLabel = '';
  let hideTimer = null;

  return {
    render(state) {
      if (statusEl && state.label !== lastLabel) {
        statusEl.textContent = state.label;
        lastLabel = state.label;
      }
      if (state.percent !== lastPct) {
        const pct = `${state.percent}%`;
        if (percentEl) percentEl.textContent = pct;
        if (fillEl) fillEl.style.width = pct;
        if (barEl) barEl.setAttribute('aria-valuenow', String(state.percent));
        lastPct = state.percent;
      }
    },
    reveal() {
      if (playBtn) {
        playBtn.disabled = false;
        playBtn.setAttribute('aria-disabled', 'false');
      }
      if (!screen) return;
      screen.setAttribute('aria-busy', 'false');
      screen.classList.remove('is-error');
      screen.classList.add('is-ready');
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        screen.classList.add('hidden');
        hideTimer = null;
      }, 380);
    },
    showError(state, message) {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
      if (playBtn) {
        playBtn.disabled = true;
        playBtn.setAttribute('aria-disabled', 'true');
      }
      if (!screen) return;
      screen.classList.remove('hidden', 'is-ready');
      screen.classList.add('is-error');
      screen.setAttribute('aria-busy', 'false');
      this.render(state);
      if (errorEl) {
        const clean = String(message || 'Unexpected error').replace(/\.+$/, '');
        errorEl.textContent = `Failed to load Pinta Bar: ${clean}. Please reload to try again.`;
        errorEl.classList.remove('hidden');
      }
      actionsEl?.classList.remove('hidden');
    },
  };
}

const loadingTracker = createLoadingTracker(createInitialLoadTasks());
const loadingUI = createLoadingUI();
let bootReady = false;

async function boot() {
  loadingUI.render(loadingTracker.getState());

  const canvas = document.getElementById('scene-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#142033'); // deep evening twilight beyond windows
  scene.fog = new THREE.FogExp2('#1f1814', 0.022);
  const pubEnv = buildPubEnvironment(renderer);
  scene.environment = pubEnv.texture;
  scene.environmentIntensity = 0.62;

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 120);

  const sound = new SoundEngine();
  const minigames = new MinigameManager(document.getElementById('game-root'), sound);
  const karaoke = new KaraokeOverlay(document.getElementById('game-root'), sound);
  const progression = loadProgression();

  let sim = null;
  let multiplayer = null;

  async function syncRemoteLeaderboard(hudRef) {
    if (!multiplayer?.connected || !sim) {
      hudRef.setVipLeaderboard([], false);
      return;
    }
    const prog = sim.getProgression();
    const payload = {
      name: prog.name,
      respect: prog.respect,
      cash: prog.cash,
      highScores: prog.highScores,
      updatedAt: prog.updatedAt,
    };
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 2000) : null;
    try {
      const postRes = await fetch('./api/mp/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl?.signal,
      });
      if (postRes.ok) {
        const data = await postRes.json();
        if (data?.ok && Array.isArray(data.entries)) {
          hudRef.setVipLeaderboard(data.entries, true);
          return;
        }
      }
      const getRes = await fetch('./api/mp/leaderboard', { signal: ctrl?.signal });
      if (getRes.ok) {
        const data = await getRes.json();
        if (data?.ok && Array.isArray(data.entries)) {
          hudRef.setVipLeaderboard(data.entries, true);
          return;
        }
      }
    } catch {
      // Offline or proxy unreachable: degrade cleanly to local-only leaderboard
    } finally {
      if (timer) clearTimeout(timer);
    }
    hudRef.setVipLeaderboard([], false);
  }

  const hud = new HudController({
    onPlay: () => {
      if (!bootReady) return;
      sim?.startGame();
    },
    onResume: () => sim?.resumeGame(),
    onRestart: () => sim?.restartGame(),
    onWakeUp: () => sim?.wakeUpOnBoulevard(),
    onCloseMenu: () => sim?.closeMenu(),
    onToggleMute: () => sim?.toggleMute(),
    onTogglePhotoMode: () => sim?.togglePhotoMode(),
    onSavePhoto: () => sim?.savePhoto(),
    onPinPhoto: () => sim?.pinPhoto(),
    onEnterPhotoFromPause: () => {
      sim?.resumeGame();
      sim?.setPhotoMode(true);
    },
    onInteractClick: () => sim?.triggerInteract(),
    onEmote: (emoteId) => sim?.triggerQuickEmote(emoteId),
    onOpenDuelMenu: () => sim?.openDuelChallengeMenu(),
    onDuelAccept: () => sim?.acceptPendingDuel(),
    onDuelDecline: () => sim?.declineOrCancelDuel(),
    onEditName: () => {
      sim?.keys.clear();
      const cur = sim?.getProgression()?.name || multiplayer?.getLocalName() || 'Valeko';
      const next = window.prompt('Nickname (max 20 chars):', cur);
      if (next !== null && sim) {
        sim.setPlayerName(next);
        if (multiplayer) hud.setMultiplayerStatus(multiplayer.getStatus());
      }
    },
    onOpenVip: () => {
      if (!sim) return;
      if (document.pointerLockElement) document.exitPointerLock?.();
      sim.keys.clear();
      sim.setBlocking(false);
      hud.openVipPanel(sim.getProgression(), {
        remoteEntries: [],
        remoteOnline: Boolean(multiplayer?.connected),
      });
      syncRemoteLeaderboard(hud);
    },
    onCloseVip: () => {
      sim?.keys.clear();
    },
    onVipSaveName: (rawName) => {
      if (!sim) return '';
      const saved = sim.setPlayerName(rawName);
      if (multiplayer) hud.setMultiplayerStatus(multiplayer.getStatus());
      syncRemoteLeaderboard(hud);
      return saved;
    },
    onVipBuyCosmetic: (id) => {
      const res = sim?.buyCosmetic(id);
      if (res?.ok) syncRemoteLeaderboard(hud);
    },
    onVipToggleCosmetic: (id) => sim?.toggleCosmetic(id),
    getVipSnapshot: () => sim?.getProgression() || null,
  });

  // Load layout & models in parallel
  const { layout, fromFile } = await fetchBarLayout();
  console.info(`[boot] bar_layout.json ${fromFile ? 'loaded' : 'using shared contract defaults'}`);
  loadingTracker.complete('layout', 'Loading bar interior & cast…');
  for (const n of layout.npcs) {
    loadingTracker.addTask({
      id: n.id,
      label: `Loading ${n.name}…`,
      weight: DEFAULT_LOAD_WEIGHTS[n.id] ?? 0.06,
    });
  }
  loadingUI.render(loadingTracker.getState());

  const trackAsset = (id, label, promiseFactory) =>
    promiseFactory((p) => {
      loadingTracker.setProgress(id, p.loaded, p.total, p.lengthComputable, label);
      loadingUI.render(loadingTracker.getState());
    }).finally(() => {
      loadingTracker.complete(id);
      loadingUI.render(loadingTracker.getState());
    });

  const [barAsset, playerActor, johnsonActor, ...npcActors] = await Promise.all([
    trackAsset('bar_interior', 'Loading bar interior…', (onProgress) =>
      loadBarInterior(layout, onProgress)
    ),
    trackAsset('player', 'Loading Valeko…', (onProgress) =>
      loadCharacterAsset(
        './models/player.glb',
        'player',
        {
          torsoColor: '#e9db82',
          sleeveColor: '#e3d37a',
          pantsColor: '#1e2430',
          hairColor: '#987c54',
          isPlayer: true,
          scale: 1.0,
        },
        onProgress
      )
    ),
    trackAsset('npc_johnson', 'Loading Harry Johnson…', (onProgress) =>
      loadCharacterAsset('./models/npc_johnson.glb', 'npc_johnson', NPC_FALLBACKS.npc_johnson, onProgress)
    ),
    ...layout.npcs.map((n) =>
      trackAsset(n.id, `Loading ${n.name}…`, (onProgress) =>
        loadCharacterAsset(n.model, n.id, NPC_FALLBACKS[n.id] || {}, onProgress)
      )
    ),
    preloadBeerModels(BEER_MENU, (p) => {
      const taskId = `beer:${p.id}`;
      if (p.done) loadingTracker.complete(taskId);
      else loadingTracker.setProgress(taskId, p.loaded, p.total, p.lengthComputable, 'Chilling the pints…');
      loadingUI.render(loadingTracker.getState());
    }),
  ]);

  loadingTracker.setStatus('Setting up scene & lights…');
  loadingUI.render(loadingTracker.getState());

  scene.add(barAsset.root);
  scene.add(playerActor.root);

  const npcs = layout.npcs.map((n, idx) => {
    const actor = npcActors[idx];
    scene.add(actor.root);
    return {
      id: n.id,
      name: n.name,
      role: n.role,
      pos: new THREE.Vector3(...n.pos),
      homePos: new THREE.Vector3(...n.pos),
      yaw: n.yaw ?? 0,
      homeYaw: n.yaw ?? 0,
      actor,
      bubbleCooldown: 3 + idx * 2.5,
      talkingTimer: 0,
    };
  });

  const barProps = buildBarMiniGameProps(scene);
  if (Array.isArray(barProps.colliders)) {
    layout.colliders.push(...barProps.colliders);
  }
  const karaokeProp = buildKaraokeMicProp(scene);
  if (Array.isArray(karaokeProp.colliders)) {
    layout.colliders.push(...karaokeProp.colliders);
  }
  const atm = buildTbcAtm(scene);
  if (Array.isArray(atm.colliders)) {
    layout.colliders.push(...atm.colliders);
  }
  const washroom = buildWashroom(scene);
  if (Array.isArray(washroom.colliders)) {
    layout.colliders.push(...washroom.colliders);
  }
  const boothSeating = buildBoothSeating(scene, layout);
  const barStools = buildBarStools(layout);
  const boothTables = buildBoothTables(scene);
  const supraProps = buildSupraProps(scene);
  const supraOverlay = createSupraOverlay(document.getElementById('game-root'));
  const npcProps = attachNpcProps(npcs);
  const photoBooth = createPhotoBooth({
    grabFrame: createFrameGrabber({ renderer, scene, camera }),
    wall: createPhotoWall(scene),
    hud,
    sound,
  });
  const partyFx = createPartyFx(scene, {
    npcs,
    npcProps,
    room: layout.room,
    onPhotoChange: (active) => photoBooth.setActive(active),
  });
  const brawl = new BrawlSystem(scene, sound, npcProps);
  const mediaScreens = buildMediaScreens(scene, barAsset.root);
  const boulevard = buildBatumiBoulevard(scene, { johnsonActor });

  multiplayer = new MultiplayerClient(scene, {
    name: progression.name,
    onEvent: (ev) => sim?.handleRemoteEvent(ev),
    onStatusChange: (st) => hud.setMultiplayerStatus(st),
  });
  hud.setMultiplayerStatus(multiplayer.getStatus());
  multiplayer.connect();

  const cosmetics = createCosmeticsController(playerActor);

  const touch = new TouchControls(document.getElementById('game-root'), {
    onInteract: () => sim?.triggerInteract(),
    onDrink: () => sim?.drinkSip(),
    onPunch: () => sim?.triggerPunch(),
    onBlockChange: (active) => sim?.setBlocking(active),
    onDodge: () => sim?.triggerDodgeInput(),
    onEmote: () => hud.toggleEmoteWheel(),
    onPause: () => sim?.togglePause(),
    onMute: () => sim?.toggleMute(),
    onSavePhoto: () => sim?.savePhoto(),
    onCameraDrag: (dx, dy) => sim?.handleMouseMove(dx, dy),
  });

  const atmosphere = buildAtmosphere(scene, layout, barAsset.root);
  const contactShadows = createContactShadowSystem(scene, playerActor, npcs);
  sim = new GameSimulation({
    layout,
    player: playerActor,
    npcs,
    sound,
    hud,
    camera,
    barProps,
    karaokeProp,
    karaoke,
    atm,
    washroom,
    boulevard,
    minigames,
    npcProps,
    boothSeating,
    barStools,
    boothTables,
    supraProps,
    supraOverlay,
    brawl,
    mediaScreens,
    multiplayer,
    touch,
    partyFx,
    photoBooth,
    progression,
    cosmetics,
    onOpenVip: () => {
      if (!sim) return;
      if (document.pointerLockElement) document.exitPointerLock?.();
      sim.keys.clear();
      sim.setBlocking(false);
      hud.openVipPanel(sim.getProgression(), {
        remoteEntries: [],
        remoteOnline: Boolean(multiplayer?.connected),
      });
      syncRemoteLeaderboard(hud);
    },
  });
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('rain') === '1') {
    sim.setForceRain(true);
  }

  // Debug/verify metadata builder (exposed once initial frames finish rendering)
  const publishWindowHooks = () => {
    window.__pintaState = () => sim.getSnapshot();
    window.__pintaForceRain = (on) => sim.setForceRain(on);
    window.__pintaInfo = {
      barIsFallback: barAsset.isFallback,
      playerIsFallback: playerActor.isFallback,
      playerHasSocket: playerActor.hasDrinkSocket,
      playerHeight: Number((playerActor.height || 0).toFixed(3)),
      playerClips: Object.keys(playerActor.anim.actions || {}),
      cosmeticsBone: cosmetics.getStatus().bone,
      tvFound: mediaScreens.tvFound,
      getRenderStats: () => ({
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
      }),
      npcs: npcs.map((n) => ({
        id: n.id,
        fallback: n.actor.isFallback,
        height: Number((n.actor.height || 0).toFixed(3)),
        clips: Object.keys(n.actor.anim.actions || {}),
      })),
      externalNpcs: [
        {
          id: 'npc_johnson',
          name: 'Harry Johnson',
          fallback: johnsonActor.isFallback,
          height: Number((johnsonActor.height || 0).toFixed(3)),
          clips: Object.keys(johnsonActor.anim.actions || {}),
        },
      ],
    };
  };

  // Input listeners
  window.addEventListener('keydown', (e) => {
    if (!bootReady) return;
    sim.handleKeyDown(e);
  });
  window.addEventListener('keyup', (e) => {
    if (!bootReady) return;
    sim.handleKeyUp(e);
  });
  window.addEventListener('blur', () => {
    sim.keys.clear();
    sim.setBlocking(false);
  });

  // Mouse drag OR click-to-toggle Pointer Lock on canvas
  canvas.addEventListener('mousedown', (e) => {
    if (sim.phase !== 'playing' || minigames.isOpen() || karaoke.isOpen() || supraOverlay.isOpen() || hud.isVipOpen()) return;
    sound.unlock();
    sim.isDragging = true;
    sim.lastPointerX = e.clientX;
    sim.lastPointerY = e.clientY;
    canvas.classList.add('dragging');
  });

  window.addEventListener('mouseup', () => {
    if (!sim.isDragging) return;
    sim.isDragging = false;
    canvas.classList.remove('dragging');
  });

  window.addEventListener('mousemove', (e) => {
    if (minigames.isOpen() || karaoke.isOpen() || supraOverlay.isOpen() || hud.isVipOpen()) return;
    if (document.pointerLockElement === canvas) {
      sim.handleMouseMove(e.movementX || 0, e.movementY || 0);
      return;
    }
    if (!sim.isDragging) return;
    const dx = e.clientX - sim.lastPointerX;
    const dy = e.clientY - sim.lastPointerY;
    sim.lastPointerX = e.clientX;
    sim.lastPointerY = e.clientY;
    sim.handleMouseMove(dx, dy);
  });

  canvas.addEventListener('dblclick', () => {
    if (sim.phase !== 'playing' || minigames.isOpen() || karaoke.isOpen() || supraOverlay.isOpen() || hud.isVipOpen()) return;
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock?.();
    } else {
      canvas.requestPointerLock?.();
    }
  });

  document.addEventListener('pointerlockchange', () => {
    canvas.classList.toggle('pointer-locked', document.pointerLockElement === canvas);
  });

  // Resize handler
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Fixed / clamped delta loop
  let prevTime = performance.now();
  let renderedFrames = 0;
  function frame(now) {
    if (!bootReady) {
      try {
        renderStep(now);
      } catch (err) {
        console.error('[PINTA BAR] Initial render error:', err);
        loadingTracker.fail(err);
        loadingUI.showError(loadingTracker.getState(), loadingTracker.getState().error);
        return;
      }
      renderedFrames += 1;
      if (renderedFrames >= 2) {
        loadingTracker.complete('setup', 'Ready');
        loadingUI.render(loadingTracker.getState());
        bootReady = true;
        publishWindowHooks();
        loadingUI.reveal();
      }
      requestAnimationFrame(frame);
      return;
    }
    requestAnimationFrame(frame);
    renderStep(now);
  }

  function renderStep(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;

    const beatEnergy = sound.decayBeat(dt);
    const tSec = now * 0.001;
    atmosphere.update(tSec, beatEnergy, sound.trackIndex, sim.atmosphereState);
    sim.update(dt);
    contactShadows.update(sim);
    mediaScreens.update(
      dt,
      tSec,
      sound.cliampStatus,
      beatEnergy,
      sound.getTrackLabel(sim.getTracks()),
      sim.atmosphereState?.match || null
    );
    npcProps.update(tSec, npcs);
    multiplayer.update(dt, tSec);
    touch.setGameplayActive(sim.phase === 'playing' && !minigames.isOpen() && !karaoke.isOpen() && !supraOverlay.isOpen() && !hud.isVipOpen());
    touch.setInteractHint(sim.activePrompt?.label || '');
    // Soften indoor fog automatically when stepping onto the Batumi Boulevard terrace
    const outside = boulevard.isOutside(sim.playerPos);
    const rain = sim.atmosphereState?.rainIntensity || 0;
    const targetDensity = outside ? 0.0038 + rain * 0.0046 : 0.022;
    scene.fog.density += (targetDensity - scene.fog.density) * Math.min(1, dt * 6.0);
    renderer.render(scene, camera);
  }

  loadingTracker.setStatus('Rendering first frame…');
  loadingUI.render(loadingTracker.getState());
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error('[PINTA BAR] Boot error:', err);
  loadingTracker.fail(err);
  loadingUI.showError(loadingTracker.getState(), loadingTracker.getState().error);
});
