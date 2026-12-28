import * as THREE from 'three';
import { resolveAttachmentSlot } from './npc_props.js';

export const CONFETTI_COUNT = 96;
export const CONFETTI_BOUNDS = Object.freeze({
  minY: 0.04,
  maxY: 3.45,
  radius: 2.8,
});

export const PHOTO_FOV_DEFAULT = 58;
export const PHOTO_FOV_BOOTH = 49;
export const PHOTO_FOV_ROAM = 53;

const DEFAULT_ROOM = Object.freeze({
  minX: -7.0,
  maxX: 7.0,
  minZ: -5.5,
  maxZ: 5.5,
  floorY: 0.0,
  ceilingY: 3.8,
});

const CONFETTI_PALETTE = [
  0xffd866, // warm brass gold
  0xff9c2e, // batumi amber
  0x4cc2c9, // black sea teal
  0xe05344, // georgian crimson
  0xfff3dd, // cream foam
  0x69e07c, // fresh lime
];

// -------------------- Deterministic Lightweight PRNG --------------------

function makeRng(seed = 1) {
  let s = (Math.floor(seed * 1000) || 1) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

// -------------------- Photo Mode State Helper (Pure) --------------------

export function getPhotoTargetFov(photoActive, seatedSeat = null) {
  if (!photoActive) return PHOTO_FOV_DEFAULT;
  if (seatedSeat?.isHeroPhoto || seatedSeat?.boothId === 'booth_1') return PHOTO_FOV_BOOTH;
  return PHOTO_FOV_ROAM;
}

export function createPhotoModeState(initial = false) {
  let active = Boolean(initial);
  return {
    isPhotoMode() {
      return active;
    },
    setPhotoMode(next) {
      const value = Boolean(next);
      const changed = value !== active;
      active = value;
      return changed;
    },
    togglePhotoMode() {
      active = !active;
      return active;
    },
    getTargetFov(seatedSeat = null) {
      return getPhotoTargetFov(active, seatedSeat);
    },
    reset() {
      const changed = active;
      active = false;
      return changed;
    },
  };
}

// -------------------- Confetti Pool State (Pure / Bounded) --------------------

function clampConfettiItem(item, centerX, centerZ, bounds, room) {
  const r = room || DEFAULT_ROOM;
  const minX = r.minX + 0.35;
  const maxX = r.maxX - 0.35;
  const minZ = r.minZ + 0.35;
  const maxZ = r.maxZ - 0.35;

  item.y = Math.max(bounds.minY, Math.min(bounds.maxY, item.y));

  const dx = item.x - centerX;
  const dz = item.z - centerZ;
  const dist = Math.hypot(dx, dz);
  if (dist > bounds.radius && dist > 1e-6) {
    const scale = bounds.radius / dist;
    item.x = centerX + dx * scale;
    item.z = centerZ + dz * scale;
    item.vx *= -0.35;
    item.vz *= -0.35;
  }
  item.x = Math.max(minX, Math.min(maxX, item.x));
  item.z = Math.max(minZ, Math.min(maxZ, item.z));
}

function launchConfettiItem(item, centerX, centerZ, rng, idx, bounds, room, initialBurst) {
  const angle = rng() * Math.PI * 2;
  const dist = initialBurst ? rng() * 0.65 : rng() * (bounds.radius * 0.8);
  const speed = initialBurst ? 0.8 + rng() * 2.2 : 0.25 + rng() * 0.7;

  item.x = centerX + Math.cos(angle) * dist;
  item.z = centerZ + Math.sin(angle) * dist;
  item.y = initialBurst
    ? Math.min(bounds.maxY - 0.15, 1.85 + rng() * 1.15)
    : bounds.maxY - rng() * 0.35;

  item.vx = Math.cos(angle) * speed;
  item.vz = Math.sin(angle) * speed;
  item.vy = initialBurst ? 0.9 + rng() * 2.1 : -(0.45 + rng() * 0.65);

  item.rotX = rng() * Math.PI * 2;
  item.rotY = rng() * Math.PI * 2;
  item.rotZ = rng() * Math.PI * 2;
  item.spinX = (rng() - 0.5) * 9.0;
  item.spinY = (rng() - 0.5) * 7.5;
  item.spinZ = (rng() - 0.5) * 8.0;
  item.scale = 0.75 + rng() * 0.65;
  item.life = 0;
  item.maxLife = 2.6 + rng() * 2.8;
  item.colorIndex = idx % CONFETTI_PALETTE.length;

  clampConfettiItem(item, centerX, centerZ, bounds, room);
}

export function createConfettiPoolState(count = CONFETTI_COUNT, bounds = CONFETTI_BOUNDS) {
  const safeCount = Math.max(1, Math.floor(count));
  const items = Array.from({ length: safeCount }, (_, idx) => ({
    x: 0,
    y: bounds.minY,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    spinX: 0,
    spinY: 0,
    spinZ: 0,
    scale: 1,
    life: 0,
    maxLife: 1,
    colorIndex: idx % CONFETTI_PALETTE.length,
  }));

  let active = false;
  let rng = makeRng(1);

  return {
    count: safeCount,
    bounds,
    items,
    get active() {
      return active;
    },
    burst(centerX = 0, centerZ = 0, seed = 1, room = DEFAULT_ROOM) {
      active = true;
      rng = makeRng(seed || 1);
      for (let i = 0; i < safeCount; i++) {
        launchConfettiItem(items[i], centerX, centerZ, rng, i, bounds, room, true);
      }
    },
    step(dt, dancing, centerX = 0, centerZ = 0, room = DEFAULT_ROOM) {
      if (!active) return false;
      if (!dancing) {
        this.reset();
        return false;
      }
      const stepDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0));
      const drag = Math.max(0, 1 - stepDt * 1.45);
      for (let i = 0; i < safeCount; i++) {
        const it = items[i];
        it.life += stepDt;
        it.vy -= 2.4 * stepDt;
        // Gentle air resistance + fluttering terminal fall
        if (it.vy < -1.15) it.vy = -1.15;
        it.vx = it.vx * drag + Math.sin(it.life * 5.2 + i) * 0.6 * stepDt;
        it.vz = it.vz * drag + Math.cos(it.life * 4.4 + i * 0.7) * 0.6 * stepDt;

        it.x += it.vx * stepDt;
        it.y += it.vy * stepDt;
        it.z += it.vz * stepDt;

        it.rotX += it.spinX * stepDt;
        it.rotY += it.spinY * stepDt;
        it.rotZ += it.spinZ * stepDt;

        if (it.y <= bounds.minY || it.life >= it.maxLife) {
          launchConfettiItem(it, centerX, centerZ, rng, i, bounds, room, false);
        } else {
          clampConfettiItem(it, centerX, centerZ, bounds, room);
        }
      }
      return true;
    },
    reset() {
      active = false;
      for (let i = 0; i < safeCount; i++) {
        const it = items[i];
        it.vx = 0;
        it.vy = 0;
        it.vz = 0;
        it.y = bounds.minY;
        it.life = 0;
      }
    },
  };
}

// -------------------- Orientation Helpers (Shot Glass Upright) --------------------

const _qParent = new THREE.Quaternion();
const _qActor = new THREE.Quaternion();
const _qWorldTarget = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function orientShotGlass(anchor, actor, sipArc = 0) {
  const parent = anchor.parent;
  if (!parent || !actor?.root) return;

  parent.updateWorldMatrix?.(true, false);
  actor.root.updateWorldMatrix?.(true, false);

  parent.getWorldQuaternion(_qParent);
  actor.root.getWorldQuaternion(_qActor);

  const modelOffset = Number.isFinite(actor.modelOffset)
    ? actor.modelOffset
    : actor.isFallback
      ? 0
      : Math.PI;
  const frontSign = Math.cos(modelOffset) < 0 ? 1 : -1;

  _fwd.set(0, 0, frontSign).applyQuaternion(_qActor);
  _fwd.y = 0;
  if (_fwd.lengthSq() < 1e-6) _fwd.set(0, 0, 1);
  else _fwd.normalize();

  const actorYaw = Math.atan2(_fwd.x, _fwd.z);
  _euler.set(sipArc * 0.48, actorYaw, 0, 'YXZ');
  _qWorldTarget.setFromEuler(_euler);
  _qLocal.copy(_qParent).invert().multiply(_qWorldTarget);
  anchor.quaternion.copy(_qLocal);
}

// -------------------- Shared Procedural Shot Glass Resources --------------------

function createSharedShotAssets() {
  // Faceted gleaming crystal shot glass (zero extra GLB bytes, shared across all NPCs)
  const pts = [
    new THREE.Vector2(0, -0.025),
    new THREE.Vector2(0.017, -0.025),
    new THREE.Vector2(0.024, 0.042),
    new THREE.Vector2(0.0215, 0.042),
    new THREE.Vector2(0.0155, -0.012),
    new THREE.Vector2(0, -0.012),
  ];
  const glassGeo = new THREE.LatheGeometry(pts, 12);
  const liquidGeo = new THREE.CylinderGeometry(0.0195, 0.015, 0.036, 10);
  const rimGeo = new THREE.TorusGeometry(0.0225, 0.0022, 6, 12);
  rimGeo.rotateX(Math.PI / 2);
  const glintGeo = new THREE.PlaneGeometry(0.0055, 0.044);

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#eef8ff',
    emissive: '#382a10',
    emissiveIntensity: 0.22,
    roughness: 0.05,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.52,
  });
  const liquidMat = new THREE.MeshStandardMaterial({
    color: '#f7d27c',
    emissive: '#c87c14',
    emissiveIntensity: 0.45,
    roughness: 0.14,
    metalness: 0.08,
  });
  const rimMat = new THREE.MeshBasicMaterial({
    color: '#fff6d8',
    transparent: true,
    opacity: 0.72,
  });
  const glintMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  return {
    geometries: [glassGeo, liquidGeo, rimGeo, glintGeo],
    materials: [glassMat, liquidMat, rimMat, glintMat],
    glassGeo,
    liquidGeo,
    rimGeo,
    glintGeo,
    glassMat,
    liquidMat,
    rimMat,
    glintMat,
    buildInstance(name) {
      const anchor = new THREE.Group();
      anchor.name = `PartyShot_${name}`;

      const glass = new THREE.Mesh(glassGeo, glassMat);
      anchor.add(glass);

      const liquid = new THREE.Mesh(liquidGeo, liquidMat);
      liquid.position.y = 0.008;
      anchor.add(liquid);

      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.y = 0.041;
      anchor.add(rim);

      const glint = new THREE.Mesh(glintGeo, glintMat);
      glint.position.set(0.016, 0.012, 0.017);
      glint.rotation.y = 0.65;
      anchor.add(glint);

      anchor.visible = false;
      return anchor;
    },
    dispose() {
      for (const g of this.geometries) g.dispose?.();
      for (const m of this.materials) m.dispose?.();
    },
  };
}

// -------------------- Party FX Controller --------------------

export function createPartyFx(
  scene,
  { npcs = [], npcProps = null, room = DEFAULT_ROOM, onPhotoChange = null } = {}
) {
  const shotAssets = createSharedShotAssets();
  const shotEntries = new Map(); // npcId -> { anchor, target, actor, attached }
  const photo = createPhotoModeState(false);
  const confetti = createConfettiPoolState(CONFETTI_COUNT, CONFETTI_BOUNDS);

  // Non-shadow dance lighting (ZERO extra shadow-casting lights!)
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, 0.4, 1.0);

  const danceSpot = new THREE.SpotLight('#ffcf6e', 0, 10.5, 0.68, 0.72, 1.4);
  danceSpot.position.set(0, 3.42, 1.0);
  danceSpot.castShadow = false;
  danceSpot.visible = false;
  danceSpot.target = spotTarget;

  const danceFill = new THREE.PointLight('#ff9848', 0, 8.0, 1.6);
  danceFill.position.set(0, 2.55, 1.0);
  danceFill.castShadow = false;
  danceFill.visible = false;

  // Lightweight additive emissive spotlight beam cones (shared ConeGeometry)
  const beamGeo = new THREE.ConeGeometry(1.18, 3.35, 18, 1, true);
  beamGeo.translate(0, -1.675, 0);

  const beamMatA = new THREE.MeshBasicMaterial({
    color: '#ffd166',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamMatB = new THREE.MeshBasicMaterial({
    color: '#ff8a4c',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const beamA = new THREE.Mesh(beamGeo, beamMatA);
  beamA.position.set(-0.9, 3.55, 1.0);
  beamA.visible = false;
  const beamB = new THREE.Mesh(beamGeo, beamMatB);
  beamB.position.set(0.9, 3.55, 1.0);
  beamB.visible = false;

  // Pooled InstancedMesh confetti (single draw call)
  const confettiGeo = new THREE.PlaneGeometry(0.088, 0.048);
  const confettiMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const confettiMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, confetti.count);
  confettiMesh.name = 'PartyConfettiPool';
  confettiMesh.frustumCulled = false;
  confettiMesh.castShadow = false;
  confettiMesh.receiveShadow = false;
  confettiMesh.visible = false;

  const tmpColor = new THREE.Color();
  for (let i = 0; i < confetti.count; i++) {
    tmpColor.setHex(CONFETTI_PALETTE[i % CONFETTI_PALETTE.length]);
    confettiMesh.setColorAt(i, tmpColor);
  }
  if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;

  if (scene && typeof scene.add === 'function') {
    scene.add(danceSpot, spotTarget, danceFill, beamA, beamB, confettiMesh);
  }

  const tmpObj = new THREE.Object3D();
  let wasDancing = false;
  let danceActive = false;
  let lightLevel = 0;
  let disposed = false;

  function ensureShotEntry(npc) {
    let entry = shotEntries.get(npc.id);
    if (!entry) {
      entry = {
        anchor: shotAssets.buildInstance(npc.id),
        target: null,
        actor: null,
        attached: false,
      };
      shotEntries.set(npc.id, entry);
    }
    if (entry.actor !== npc.actor || !entry.target?.parent) {
      if (entry.attached && entry.anchor.parent) {
        entry.anchor.parent.remove(entry.anchor);
        entry.attached = false;
      }
      entry.actor = npc.actor || null;
      entry.target = npc.actor ? resolveAttachmentSlot(npc.actor, 'rightHand') : null;
    }
    return entry;
  }

  function detachShot(npcId) {
    const entry = shotEntries.get(npcId);
    if (!entry) return;
    entry.anchor.visible = false;
    if (entry.attached || entry.anchor.parent) {
      entry.anchor.parent?.remove(entry.anchor);
      entry.attached = false;
    }
    npcProps?.setPartyDrink?.(npcId, false);
  }

  function clearShots() {
    for (const id of shotEntries.keys()) {
      detachShot(id);
    }
  }

  function clearDanceFx() {
    wasDancing = false;
    danceActive = false;
    lightLevel = 0;
    danceSpot.intensity = 0;
    danceSpot.visible = false;
    danceFill.intensity = 0;
    danceFill.visible = false;
    beamMatA.opacity = 0;
    beamMatB.opacity = 0;
    beamA.visible = false;
    beamB.visible = false;
    confettiMesh.visible = false;
    confetti.reset();
  }

  function setPhotoModeInternal(next) {
    const changed = photo.setPhotoMode(next);
    if (changed) onPhotoChange?.(photo.isPhotoMode());
    return photo.isPhotoMode();
  }

  function reset({ clearPhoto = false } = {}) {
    clearShots();
    clearDanceFx();
    if (clearPhoto) {
      setPhotoModeInternal(false);
    }
  }

  function syncConfettiMatrices() {
    for (let i = 0; i < confetti.count; i++) {
      const it = confetti.items[i];
      tmpObj.position.set(it.x, it.y, it.z);
      tmpObj.rotation.set(it.rotX, it.rotY, it.rotZ);
      tmpObj.scale.setScalar(it.scale);
      tmpObj.updateMatrix();
      confettiMesh.setMatrixAt(i, tmpObj.matrix);
    }
    confettiMesh.instanceMatrix.needsUpdate = true;
  }

  function update(
    dt,
    {
      time = 0,
      npcs: npcsArg = npcs,
      partyActive = false,
      brawlActive = false,
      bouncerChasing = false,
      phase = 'playing',
      partyCenter = null,
      beatEnergy = 0,
      room: roomArg = room,
    } = {}
  ) {
    if (disposed) return;

    const list = Array.isArray(npcsArg) ? npcsArg : [];
    const allowed = (phase === 'playing' || phase === 'menu') && !brawlActive && !bouncerChasing && partyActive;
    if (!allowed) {
      clearShots();
      clearDanceFx();
      return;
    }

    const activeIds = new Set();
    let anyDancing = false;
    let cx = Number.isFinite(partyCenter?.x) ? partyCenter.x : 0;
    let cz = Number.isFinite(partyCenter?.z) ? partyCenter.z : 1.0;
    let countSum = 0;
    let sumX = 0;
    let sumZ = 0;

    for (const npc of list) {
      if (!npc || !npc.id) continue;
      activeIds.add(npc.id);
      const inBrawlNpc = npc.brawlState === 'fight' || npc.brawlState === 'record';
      const npcInParty = (npc.partyTimer || 0) > 0 && !inBrawlNpc;
      if (npcInParty && npc.pos) {
        sumX += npc.pos.x;
        sumZ += npc.pos.z;
        countSum += 1;
      }

      const wantsShot = npcInParty && npc.partyPhase === 'drink';
      if (wantsShot) {
        const entry = ensureShotEntry(npc);
        if (entry.target?.parent) {
          if (!entry.attached || entry.anchor.parent !== entry.target.parent) {
            entry.anchor.position.set(
              entry.target.localPos[0],
              entry.target.localPos[1],
              entry.target.localPos[2]
            );
            entry.target.parent.add(entry.anchor);
            entry.attached = true;
          }
          entry.anchor.visible = true;
          const sipWave = Math.max(
            0,
            Math.sin(((2.4 - Math.max(0, npc.partyDrinkTimer || 0)) / 2.4) * Math.PI * 2)
          );
          orientShotGlass(entry.anchor, npc.actor, sipWave);
          npcProps?.setPartyDrink?.(npc.id, true);
        } else {
          detachShot(npc.id);
        }
      } else {
        detachShot(npc.id);
      }

      if (npcInParty && npc.partyPhase === 'dance') {
        anyDancing = true;
      }
    }

    // Detach shots for any previously tracked NPC no longer in list
    for (const id of shotEntries.keys()) {
      if (!activeIds.has(id)) detachShot(id);
    }

    if (!partyCenter && countSum > 0) {
      cx = sumX / countSum;
      cz = sumZ / countSum;
    }

    // Pulse shot glass sheen while any NPC is toasting
    shotAssets.liquidMat.emissiveIntensity = 0.42 + 0.16 * Math.sin(time * 5.2);
    shotAssets.glintMat.opacity = 0.34 + 0.16 * Math.sin(time * 7.5);

    // Dance lighting & confetti burst
    danceActive = anyDancing;
    if (anyDancing) {
      if (!wasDancing) {
        confetti.burst(cx, cz, time + 1.3, roomArg || DEFAULT_ROOM);
      }
      wasDancing = true;
      lightLevel = Math.min(1, lightLevel + Math.max(0, dt) * 4.5);

      const pulse = 0.62 + 0.24 * Math.sin(time * 6.4) + 0.28 * Math.min(1, beatEnergy);
      const warmTint = 0.5 + 0.5 * Math.sin(time * 2.3);

      danceSpot.visible = true;
      danceSpot.position.set(cx + Math.sin(time * 1.4) * 0.65, 3.42, cz + Math.cos(time * 1.1) * 0.45);
      spotTarget.position.set(cx + Math.sin(time * 2.2) * 0.55, 0.35, cz + Math.cos(time * 1.9) * 0.55);
      danceSpot.intensity = 10.5 * lightLevel * pulse;
      danceSpot.color.setHex(warmTint > 0.5 ? 0xffd166 : 0xff9f43);

      danceFill.visible = true;
      danceFill.position.set(cx, 2.45, cz);
      danceFill.intensity = 5.2 * lightLevel * (0.65 + 0.35 * Math.sin(time * 4.8 + 1.2));
      danceFill.color.setHex(warmTint > 0.4 ? 0xffb347 : 0xff7b54);

      beamA.visible = true;
      beamA.position.set(cx - 0.85, 3.55, cz - 0.35);
      beamA.rotation.z = 0.28 + Math.sin(time * 1.8) * 0.22;
      beamA.rotation.x = 0.14 + Math.cos(time * 1.3) * 0.16;
      beamMatA.opacity = 0.085 * lightLevel * pulse;

      beamB.visible = true;
      beamB.position.set(cx + 0.85, 3.55, cz + 0.35);
      beamB.rotation.z = -0.28 - Math.sin(time * 2.1 + 0.7) * 0.22;
      beamB.rotation.x = -0.14 + Math.sin(time * 1.5) * 0.16;
      beamMatB.opacity = 0.075 * lightLevel * pulse;

      confetti.step(dt, true, cx, cz, roomArg || DEFAULT_ROOM);
      confettiMesh.visible = true;
      syncConfettiMatrices();
    } else if (wasDancing || confetti.active || danceSpot.visible) {
      clearDanceFx();
    }
  }

  function getState() {
    const activeShots = [];
    for (const [id, entry] of shotEntries.entries()) {
      if (entry.attached && entry.anchor.visible) activeShots.push(id);
    }
    return {
      activeShots,
      dancing: danceActive,
      confettiActive: confetti.active,
      confettiCount: confetti.count,
      photoMode: photo.isPhotoMode(),
      lightIntensity: Number(danceSpot.intensity.toFixed(3)),
      lights: [danceSpot, danceFill],
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    reset({ clearPhoto: true });
    if (scene && typeof scene.remove === 'function') {
      scene.remove(danceSpot, spotTarget, danceFill, beamA, beamB, confettiMesh);
    }
    shotAssets.dispose();
    beamGeo.dispose();
    beamMatA.dispose();
    beamMatB.dispose();
    confettiGeo.dispose();
    confettiMat.dispose();
    shotEntries.clear();
  }

  return {
    update,
    reset,
    dispose,
    getState,
    isPhotoMode: () => photo.isPhotoMode(),
    setPhotoMode: (next) => setPhotoModeInternal(next),
    togglePhotoMode: () => setPhotoModeInternal(!photo.isPhotoMode()),
    getPhotoTargetFov: (seatedSeat = null) => photo.getTargetFov(seatedSeat),
  };
}
