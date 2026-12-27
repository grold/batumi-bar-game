import * as THREE from 'three';
import {
  buildAtmosphere,
  fetchBarLayout,
  loadBarInterior,
  loadCharacterAsset,
  preloadBeerModels,
} from './assets.js';
import { SoundEngine } from './audio.js';
import { buildBarMiniGameProps } from './bar_props.js';
import { buildBatumiBoulevard } from './boulevard.js';
import { BEER_MENU } from './config.js';
import { GameSimulation } from './gameplay.js';
import { HudController } from './hud.js';
import { MinigameManager } from './minigames.js';

const NPC_FALLBACKS = {
  npc_bartender: { torsoColor: '#2d3138', sleeveColor: '#3a3f47', pantsColor: '#191a1c', hairColor: '#2f241d', apron: true, broad: true, scale: 1.02 },
  npc_regular: { torsoColor: '#505b3a', sleeveColor: '#485234', pantsColor: '#2c3038', hairColor: '#5a3d28', scale: 0.99 },
  npc_buddy: { torsoColor: '#6d2530', sleeveColor: '#61212b', pantsColor: '#222833', hairColor: '#6c4930', scale: 1.0 },
  npc_jukebox: { torsoColor: '#266d78', sleeveColor: '#225f69', pantsColor: '#1f232c', hairColor: '#3b241d', headphones: true, scale: 0.94 },
  npc_bouncer: { torsoColor: '#171719', sleeveColor: '#1d1d21', pantsColor: '#121215', hairColor: '#23201e', sunglasses: true, broad: true, scale: 1.08 },
};

async function boot() {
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

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 120);

  const sound = new SoundEngine();
  const minigames = new MinigameManager(document.getElementById('game-root'), sound);

  let sim = null;
  const hud = new HudController({
    onPlay: () => sim?.startGame(),
    onResume: () => sim?.resumeGame(),
    onRestart: () => sim?.restartGame(),
    onWakeUp: () => sim?.wakeUpOnBoulevard(),
    onCloseMenu: () => sim?.closeMenu(),
    onToggleMute: () => sim?.toggleMute(),
    onInteractClick: () => sim?.triggerInteract(),
  });

  // Load layout & models in parallel
  const { layout, fromFile } = await fetchBarLayout();
  console.info(`[boot] bar_layout.json ${fromFile ? 'loaded' : 'using shared contract defaults'}`);

  const [barAsset, playerActor, ...npcActors] = await Promise.all([
    loadBarInterior(layout),
    loadCharacterAsset('./models/player.glb', 'player', {
      torsoColor: '#e9db82',
      sleeveColor: '#e3d37a',
      pantsColor: '#1e2430',
      hairColor: '#987c54',
      isPlayer: true,
      scale: 1.0,
    }),
    ...layout.npcs.map((n) =>
      loadCharacterAsset(n.model, n.id, NPC_FALLBACKS[n.id] || {})
    ),
    preloadBeerModels(BEER_MENU),
  ]);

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
  const boulevard = buildBatumiBoulevard(scene);

  const atmosphere = buildAtmosphere(scene, layout);
  sim = new GameSimulation({
    layout,
    player: playerActor,
    npcs,
    sound,
    hud,
    camera,
    barProps,
    boulevard,
    minigames,
  });

  // Read-only state accessor for automated testing & quick inspection
  window.__pintaState = () => sim.getSnapshot();
  window.__pintaInfo = {
    barIsFallback: barAsset.isFallback,
    playerIsFallback: playerActor.isFallback,
    playerHasSocket: playerActor.hasDrinkSocket,
    playerHeight: Number((playerActor.height || 0).toFixed(3)),
    playerClips: Object.keys(playerActor.anim.actions || {}),
    npcs: npcs.map((n) => ({
      id: n.id,
      fallback: n.actor.isFallback,
      height: Number((n.actor.height || 0).toFixed(3)),
      clips: Object.keys(n.actor.anim.actions || {}),
    })),
  };

  // Input listeners
  window.addEventListener('keydown', (e) => sim.handleKeyDown(e));
  window.addEventListener('keyup', (e) => sim.handleKeyUp(e));
  window.addEventListener('blur', () => sim.keys.clear());

  // Mouse drag OR click-to-toggle Pointer Lock on canvas
  let pointerDownX = 0;
  let pointerDownY = 0;
  let pointerMoved = false;

  canvas.addEventListener('mousedown', (e) => {
    if (sim.phase !== 'playing' || minigames.isOpen()) return;
    sound.unlock();
    sim.isDragging = true;
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    sim.lastPointerX = e.clientX;
    sim.lastPointerY = e.clientY;
    pointerMoved = false;
    canvas.classList.add('dragging');
  });

  window.addEventListener('mouseup', () => {
    if (!sim.isDragging) return;
    sim.isDragging = false;
    canvas.classList.remove('dragging');
  });

  window.addEventListener('mousemove', (e) => {
    if (minigames.isOpen()) return;
    if (document.pointerLockElement === canvas) {
      sim.handleMouseMove(e.movementX || 0, e.movementY || 0);
      return;
    }
    if (!sim.isDragging) return;
    const dx = e.clientX - sim.lastPointerX;
    const dy = e.clientY - sim.lastPointerY;
    sim.lastPointerX = e.clientX;
    sim.lastPointerY = e.clientY;
    if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 4) pointerMoved = true;
    sim.handleMouseMove(dx, dy);
  });

  canvas.addEventListener('dblclick', () => {
    if (sim.phase !== 'playing' || minigames.isOpen()) return;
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
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;

    const beatEnergy = sound.decayBeat(dt);
    atmosphere.update(now * 0.001, beatEnergy, sound.trackIndex);
    sim.update(dt);
    // Soften indoor fog automatically when stepping onto the Batumi Boulevard terrace
    const outside = boulevard.isOutside(sim.playerPos);
    const targetDensity = outside ? 0.0038 : 0.022;
    scene.fog.density += (targetDensity - scene.fog.density) * Math.min(1, dt * 6.0);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error('[PINTA BAR] Boot error:', err);
});
