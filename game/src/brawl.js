import * as THREE from 'three';

/**
 * NPC Brawling, Dodge/Block, Coaster Projectiles & Bystander Recording System
 * for Pinta Bar Batumi.
 *
 * Coordinate contract: Three.js Y-up, sim forward = -Z, yaw = atan2(-dx, -dz).
 *
 * getState() shape:
 *   {
 *     health: number,              // 0..maxHealth (rounded to 0.1)
 *     maxHealth: number,           // 100
 *     blocking: boolean,
 *     dodging: boolean,
 *     dodgeVelX: number,           // m/s impulse to add to playerPos in gameplay.js
 *     dodgeVelZ: number,
 *     activeFighters: string[],    // NPC ids currently in state 'fight'
 *     bystandersRecording: string[], // NPC ids currently scattering / recording
 *     lastEvent: string | null,    // concise event label e.g. 'DODGE!', 'BLOCKED!', 'KO: Boris'
 *   }
 */

const MAX_HEALTH = 100;
const REGEN_DELAY = 8.0; // seconds calm out of combat before slow HP recovery
const REGEN_RATE = 4.5; // HP / second

const DODGE_DURATION = 0.30; // seconds
const DODGE_COOLDOWN = 0.65; // seconds
const DODGE_SPEED = 7.4; // initial dash impulse m/s (smoothly decays)
const DODGE_IFRAMES = 0.30; // invulnerability window matching dash

const BLOCK_DAMAGE_MULTIPLIER = 0.25; // reduces incoming damage by 75%

const BYSTANDER_SAFE_DIST = 3.4; // viewing distance from center of brawl
const BYSTANDER_ACTIVATE_RADIUS = 9.5;
const BYSTANDER_SCATTER_SPEED = 2.65;
const BYSTANDER_CALM_TIMEOUT = 12.0;
const NPC_RADIUS = 0.38;

const TELEGRAPH_DURATION = 0.55;
const MAX_SPARKS = 84;
const MAX_RINGS = 14;
const MAX_TELEGRAPHS = 6;

const DEFAULT_ROOM_BOUNDS = { minX: -6.5, maxX: 6.5, minZ: -5.0, maxZ: 5.0 };

const FIGHTER_PROFILES = {
  npc_bouncer: {
    name: 'Boris',
    damage: 24,
    telegraph: TELEGRAPH_DURATION,
    cooldown: 1.65,
    range: 2.05,
    preferredDist: 1.35,
    chaseSpeed: 3.05,
    pushForce: 0.72,
    shake: 0.36,
    calmTimeout: 20.0,
    ringRadius: 1.15,
    oofPitch: 0.78,
    swingLines: [
      'Lights out, Valeko!',
      'Wrong bar to start a fight!',
      'Say goodnight to Batumi!',
      'I warned you!',
    ],
    hitLines: ['Big mistake, little man!', 'Stay down or go to the boulevard!'],
  },
  npc_regular: {
    name: 'Igor',
    damage: 14,
    telegraph: TELEGRAPH_DURATION,
    cooldown: 2.15,
    range: 1.78,
    preferredDist: 1.2,
    chaseSpeed: 2.15,
    pushForce: 0.38,
    shake: 0.22,
    calmTimeout: 16.0,
    ringRadius: 0.85,
    oofPitch: 1.0,
    swingLines: [
      'My pint! Eat this jab!',
      'Take that, MIRROR boy!',
      'Calm down, bro!',
      'You spilled my pilsner!',
    ],
    hitLines: ['Not the face!', 'Okay, gloves off!'],
  },
  npc_buddy: {
    name: 'Alexey',
    damage: 10,
    telegraph: TELEGRAPH_DURATION,
    cooldown: 2.55,
    range: 1.75,
    preferredDist: 1.2,
    chaseSpeed: 1.95,
    pushForce: 0.32,
    shake: 0.16,
    calmTimeout: 14.0,
    ringRadius: 0.8,
    oofPitch: 1.06,
    swingLines: [
      'Stop making me spill the khachapuri!',
      'Bro, I do not want to fight you!',
      'Easy! Watch the tasting board!',
      'Quit swinging, Valeko!',
    ],
    hitLines: ['Stop making me spill the khachapuri!', 'Seriously, man?!'],
  },
  npc_bartender: {
    name: "Mikhail 'grold'",
    damage: 10,
    telegraph: TELEGRAPH_DURATION,
    cooldown: 2.65,
    range: 8.5,
    preferredDist: 0,
    chaseSpeed: 0,
    pushForce: 0.24,
    shake: 0.18,
    calmTimeout: 18.0,
    ringRadius: 0.9,
    oofPitch: 0.9,
    rangedProjectile: true,
    swingLines: [
      'Catch this coaster, Valeko!',
      'Special Batumi garnish — incoming!',
      'Free towel delivery!',
      'Off my taps, troublemaker!',
    ],
    hitLines: ['Behind MY bar?! Coasters flying!', 'You asked for the towel!'],
  },
};

const BYSTANDER_LINES = [
  'WORLDSTAR BATUMI!',
  'Put that on Reels!',
  'Boris, get him!',
  'გაუმარჯოს... wait no, STOP!',
  'Hold the phone horizontal!',
  'My followers are eating this up!',
  "Don't spill the dark stout!",
  'Batumi Fridays hit different!',
];

const DODGE_COLOR = 0x44f0ff;
const BLOCK_COLOR = 0x9fc4e8;
const HIT_COLOR = 0xffcf55;
const HEAVY_HIT_COLOR = 0xff5a2c;
const HEAL_COLOR = 0x5ef0a8;
const COASTER_COLOR = 0xffa640;

function angleLerp(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function defaultResolveCollisions(pos, radius = NPC_RADIUS) {
  pos.x = clamp(pos.x, DEFAULT_ROOM_BOUNDS.minX + radius, DEFAULT_ROOM_BOUNDS.maxX - radius);
  pos.z = clamp(pos.z, DEFAULT_ROOM_BOUNDS.minZ + radius, DEFAULT_ROOM_BOUNDS.maxZ - radius);
}

function round1(val) {
  return Math.round(val * 10) / 10;
}

export class BrawlSystem {
  constructor(scene, sound = null, npcProps = null) {
    this.scene = scene || null;
    this.sound = sound;
    this.npcProps = npcProps;

    this.maxHealth = MAX_HEALTH;
    this.health = MAX_HEALTH;

    this._time = 0;
    this._timeSinceCombat = REGEN_DELAY;
    this._isCrawling = false;
    this._lastEvent = null;

    // Dodge & block state
    this._blocking = false;
    this._dodgeTimer = 0;
    this._dodgeCooldown = 0;
    this._dodgeDirX = 0;
    this._dodgeDirZ = 0;
    this._dodgeVelX = 0;
    this._dodgeVelZ = 0;
    this._iFrameTimer = 0;

    // Combat registries
    this._fighters = new Map(); // npcId -> fighter state object
    this._bystanders = new Map(); // npcId -> bystander state object
    this._projectiles = []; // active coaster / towel arcs
    this._nextProjectileKind = 0;
    this._brawlCenter = { x: 0, z: 0 };

    // Shared VFX group & pools
    this._vfxGroup = new THREE.Group();
    this._vfxGroup.name = 'brawl_vfx_group';
    this._sparks = [];
    this._rings = [];
    this._telegraphs = [];
    this._sharedGeoms = [];
    this._sharedMats = [];

    this._initVfxPools();
    if (this.scene) {
      this.scene.add(this._vfxGroup);
    }
  }

  _initVfxPools() {
    // 1. Pooled spark cube particles
    const sparkGeom = new THREE.BoxGeometry(0.06, 0.06, 0.06);
    this._sharedGeoms.push(sparkGeom);
    for (let i = 0; i < MAX_SPARKS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: HIT_COLOR,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this._sharedMats.push(mat);
      const mesh = new THREE.Mesh(sparkGeom, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this._vfxGroup.add(mesh);
      this._sparks.push({
        mesh,
        mat,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.35,
      });
    }

    // 2. Pooled expanding ground hit/dodge/block rings
    const ringGeom = new THREE.RingGeometry(0.42, 0.56, 28);
    ringGeom.rotateX(-Math.PI / 2);
    this._sharedGeoms.push(ringGeom);
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: HIT_COLOR,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this._sharedMats.push(mat);
      const mesh = new THREE.Mesh(ringGeom, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this._vfxGroup.add(mesh);
      this._rings.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.34,
        startScale: 0.45,
        endScale: 2.2,
      });
    }

    // 3. Pooled fighter telegraph rings (outer border + subtle fill disc)
    const teleOuterGeom = new THREE.RingGeometry(0.84, 1.0, 32);
    teleOuterGeom.rotateX(-Math.PI / 2);
    const teleInnerGeom = new THREE.CircleGeometry(0.84, 28);
    teleInnerGeom.rotateX(-Math.PI / 2);
    this._sharedGeoms.push(teleOuterGeom, teleInnerGeom);

    for (let i = 0; i < MAX_TELEGRAPHS; i++) {
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xffb830,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xff6a24,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this._sharedMats.push(outerMat, innerMat);
      const group = new THREE.Group();
      const outer = new THREE.Mesh(teleOuterGeom, outerMat);
      const inner = new THREE.Mesh(teleInnerGeom, innerMat);
      inner.position.y = -0.002;
      group.add(outer, inner);
      group.visible = false;
      this._vfxGroup.add(group);
      this._telegraphs.push({
        group,
        outerMat,
        innerMat,
        inUse: false,
        ownerId: null,
      });
    }

    // 4. Shared projectile geometries & materials (rubber coaster & rolled towel)
    this._coasterGeom = new THREE.CylinderGeometry(0.115, 0.115, 0.024, 16);
    this._coasterRimGeom = new THREE.TorusGeometry(0.118, 0.015, 8, 20);
    this._coasterRimGeom.rotateX(Math.PI / 2);
    this._towelGeom = new THREE.CylinderGeometry(0.055, 0.055, 0.28, 12);
    this._towelGeom.rotateZ(Math.PI / 2);
    this._towelStripeGeom = new THREE.TorusGeometry(0.057, 0.009, 6, 14);
    this._towelStripeGeom.rotateY(Math.PI / 2);

    this._coasterMat = new THREE.MeshBasicMaterial({ color: 0x1c1714 });
    this._coasterGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffaa33,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.92,
    });
    this._towelMat = new THREE.MeshBasicMaterial({ color: 0xf4ead8 });
    this._towelStripeMat = new THREE.MeshBasicMaterial({ color: 0x9b2234 });

    this._sharedGeoms.push(
      this._coasterGeom,
      this._coasterRimGeom,
      this._towelGeom,
      this._towelStripeGeom
    );
    this._sharedMats.push(
      this._coasterMat,
      this._coasterGlowMat,
      this._towelMat,
      this._towelStripeMat
    );
  }

  _acquireTelegraph(npcId) {
    let slot = this._telegraphs.find((t) => t.ownerId === npcId);
    if (slot) return slot;
    slot = this._telegraphs.find((t) => !t.inUse);
    if (!slot) return null;
    slot.inUse = true;
    slot.ownerId = npcId;
    return slot;
  }

  _releaseTelegraph(npcId) {
    for (const slot of this._telegraphs) {
      if (slot.ownerId === npcId) {
        slot.inUse = false;
        slot.ownerId = null;
        slot.group.visible = false;
      }
    }
  }

  _spawnRing(worldPos, color = HIT_COLOR, { startScale = 0.42, endScale = 2.1, duration = 0.34 } = {}) {
    if (!worldPos) return;
    const slot = this._rings.find((r) => !r.active) || this._rings[0];
    slot.active = true;
    slot.life = duration;
    slot.maxLife = duration;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.85;
    slot.mesh.position.set(worldPos.x ?? 0, Math.max(0.04, (worldPos.y ?? 0) * 0.0 + 0.05), worldPos.z ?? 0);
    slot.mesh.scale.setScalar(startScale);
    slot.mesh.visible = true;
  }

  spawnImpactBurst(worldPos, color = HIT_COLOR, count = 12) {
    if (!worldPos) return;
    const x = worldPos.x ?? 0;
    const y = worldPos.y !== undefined ? worldPos.y : 1.18;
    const z = worldPos.z ?? 0;

    let spawned = 0;
    for (let i = 0; i < this._sparks.length && spawned < count; i++) {
      const s = this._sparks[i];
      if (s.active) continue;
      const angle = (Math.PI * 2 * spawned) / Math.max(1, count) + (Math.random() - 0.5) * 0.55;
      const speed = 1.6 + Math.random() * 2.8;
      s.active = true;
      s.life = 0.28 + Math.random() * 0.24;
      s.maxLife = s.life;
      s.vx = Math.cos(angle) * speed;
      s.vy = 1.4 + Math.random() * 2.6;
      s.vz = Math.sin(angle) * speed;
      s.mat.color.setHex(color);
      s.mat.opacity = 1.0;
      s.mesh.position.set(x, y, z);
      s.mesh.scale.setScalar(0.85 + Math.random() * 0.75);
      s.mesh.visible = true;
      spawned++;
    }

    this._spawnRing({ x, y: 0, z }, color, { startScale: 0.35, endScale: 1.85, duration: 0.30 });
  }

  _spawnProjectileMesh(kind) {
    const group = new THREE.Group();
    if (kind === 'coaster') {
      const disc = new THREE.Mesh(this._coasterGeom, this._coasterMat);
      const rim = new THREE.Mesh(this._coasterRimGeom, this._coasterGlowMat);
      group.add(disc, rim);
    } else {
      const body = new THREE.Mesh(this._towelGeom, this._towelMat);
      const stripeA = new THREE.Mesh(this._towelStripeGeom, this._towelStripeMat);
      stripeA.position.x = -0.075;
      const stripeB = new THREE.Mesh(this._towelStripeGeom, this._towelStripeMat);
      stripeB.position.x = 0.075;
      group.add(body, stripeA, stripeB);
    }
    group.name = kind === 'coaster' ? 'brawl_proj_coaster' : 'brawl_proj_towel';
    this._vfxGroup.add(group);
    return group;
  }

  _clearProjectiles() {
    for (const p of this._projectiles) {
      if (p.mesh?.parent) p.mesh.parent.remove(p.mesh);
    }
    this._projectiles.length = 0;
  }

  _launchCoasterProjectile(npc, profile, targetPos) {
    const kind = this._nextProjectileKind++ % 2 === 0 ? 'coaster' : 'towel';
    const mesh = this._spawnProjectileMesh(kind);
    const startX = npc.pos.x;
    const startY = 1.38;
    const startZ = npc.pos.z;
    const endX = targetPos.x;
    const endY = 1.08;
    const endZ = targetPos.z;
    const dist = Math.hypot(endX - startX, endZ - startZ);
    const flightTime = clamp(dist / 6.2, 0.48, 0.95);
    const arcHeight = clamp(0.55 + dist * 0.1, 0.6, 1.15);

    mesh.position.set(startX, startY, startZ);

    this._projectiles.push({
      kind,
      ownerId: npc.id,
      ownerName: npc.name || profile.name,
      damage: profile.damage,
      pushForce: profile.pushForce,
      shake: profile.shake,
      mesh,
      startX,
      startY,
      startZ,
      endX,
      endY,
      endZ,
      elapsed: 0,
      flightTime,
      arcHeight,
    });

    this.spawnImpactBurst({ x: startX, y: startY, z: startZ }, COASTER_COLOR, 7);
    this.sound?.playPunchSwing?.();
  }

  reset() {
    this.health = this.maxHealth;
    this._timeSinceCombat = REGEN_DELAY;
    this._isCrawling = false;
    this._lastEvent = null;

    this._blocking = false;
    this._dodgeTimer = 0;
    this._dodgeCooldown = 0;
    this._dodgeDirX = 0;
    this._dodgeDirZ = 0;
    this._dodgeVelX = 0;
    this._dodgeVelZ = 0;
    this._iFrameTimer = 0;

    for (const [, f] of this._fighters) {
      if (f.npcRef) {
        f.npcRef.brawlState = 'idle';
        f.npcRef.brawlWindup = 0;
      }
    }
    this._fighters.clear();

    for (const [npcId, b] of this._bystanders) {
      this.npcProps?.setBystanderMode?.(npcId, 'normal');
      if (b.npcRef) {
        b.npcRef.brawlState = 'idle';
      }
    }
    this._bystanders.clear();

    this._clearProjectiles();

    for (const s of this._sparks) {
      s.active = false;
      s.mesh.visible = false;
    }
    for (const r of this._rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const t of this._telegraphs) {
      t.inUse = false;
      t.ownerId = null;
      t.group.visible = false;
    }
  }

  triggerDodge(moveDirX, moveDirZ, playerYaw = 0) {
    const len = Math.hypot(moveDirX || 0, moveDirZ || 0);
    if (this._dodgeCooldown > 0 || this._dodgeTimer > 0 || this._isCrawling || len < 0.05) {
      return { started: false, dirX: 0, dirZ: 0 };
    }

    // Use normalized movement direction (fallback guard uses right-hand perpendicular to playerYaw)
    let dirX = (moveDirX || 0) / len;
    let dirZ = (moveDirZ || 0) / len;
    if (!Number.isFinite(dirX) || !Number.isFinite(dirZ)) {
      dirX = Math.cos(playerYaw);
      dirZ = -Math.sin(playerYaw);
    }

    this._dodgeDirX = dirX;
    this._dodgeDirZ = dirZ;
    this._dodgeTimer = DODGE_DURATION;
    this._dodgeCooldown = DODGE_COOLDOWN;
    this._iFrameTimer = DODGE_IFRAMES;
    this._dodgeVelX = dirX * DODGE_SPEED;
    this._dodgeVelZ = dirZ * DODGE_SPEED;
    this._blocking = false;
    this._lastEvent = 'DODGE!';

    this.sound?.playUiTick?.();
    if (this._lastPlayerPos) {
      this._spawnRing(this._lastPlayerPos, DODGE_COLOR, {
        startScale: 0.45,
        endScale: 2.35,
        duration: 0.34,
      });
      this.spawnImpactBurst(
        { x: this._lastPlayerPos.x, y: 0.65, z: this._lastPlayerPos.z },
        DODGE_COLOR,
        8
      );
    }

    return { started: true, dirX, dirZ };
  }

  setBlocking(active) {
    const next = Boolean(active);
    // Do not interrupt active dodge dash; apply block immediately otherwise
    this._blocking = next && this._dodgeTimer <= 0;
    return this._blocking;
  }

  heal(amount) {
    const delta = Number(amount) || 0;
    if (delta <= 0) return this.health;
    this.health = Math.min(this.maxHealth, round1(this.health + delta));
    this._lastEvent = `HEAL +${Math.round(delta)}`;
    if (this._lastPlayerPos) {
      this._spawnRing(this._lastPlayerPos, HEAL_COLOR, {
        startScale: 0.4,
        endScale: 1.9,
        duration: 0.42,
      });
    }
    return this.health;
  }

  _engageFighter(npc, { line = null, playerPos = null } = {}) {
    if (!npc || !npc.id) return null;
    const profile = FIGHTER_PROFILES[npc.id] || FIGHTER_PROFILES.npc_regular;
    const existing = this._fighters.get(npc.id);
    if (existing) {
      existing.calmTimer = 0;
      existing.npcRef = npc;
      // Reward aggressive counter-punching by nudging back an in-progress wind-up slightly
      if (existing.phase === 'windup') {
        existing.windup = Math.max(0, existing.windup - 0.18);
      }
      return existing;
    }

    // If this NPC had been recording as a bystander, switch back to fighting pose
    if (this._bystanders.has(npc.id)) {
      this._bystanders.delete(npc.id);
      this.npcProps?.setBystanderMode?.(npc.id, 'normal');
    }

    const fighter = {
      id: npc.id,
      name: npc.name || profile.name,
      profile,
      npcRef: npc,
      state: 'fight',
      phase: 'cooldown', // 'chase' | 'windup' | 'cooldown'
      windup: 0,
      cooldown: npc.id === 'npc_bouncer' ? 0.55 : 0.85,
      calmTimer: 0,
      attackCount: 0,
      pendingLine: line || pickRandom(profile.hitLines || profile.swingLines),
    };
    npc.brawlState = 'fight';
    npc.brawlWindup = 0;
    this._fighters.set(npc.id, fighter);
    this._timeSinceCombat = 0;

    if (playerPos) {
      this._brawlCenter.x = (playerPos.x + npc.pos.x) * 0.5;
      this._brawlCenter.z = (playerPos.z + npc.pos.z) * 0.5;
    }
    return fighter;
  }

  _ensureBystandersScatter(npcs, playerPos, center) {
    if (!Array.isArray(npcs)) return;
    for (const npc of npcs) {
      if (!npc || !npc.id) continue;
      if (this._fighters.has(npc.id)) continue;
      // Mikhail stays behind the bar counter instead of scattering into patrons
      if (npc.id === 'npc_bartender') continue;

      const dist = Math.hypot(npc.pos.x - center.x, npc.pos.z - center.z);
      if (dist > BYSTANDER_ACTIVATE_RADIUS && !this._bystanders.has(npc.id)) continue;

      const existing = this._bystanders.get(npc.id);
      if (existing) {
        existing.quietTimer = 0;
        existing.npcRef = npc;
        continue;
      }

      // Direction away from the brawl center to a safe viewing distance
      let dx = npc.pos.x - center.x;
      let dz = npc.pos.z - center.z;
      let len = Math.hypot(dx, dz);
      if (len < 0.05) {
        dx = npc.id === 'npc_jukebox' ? 1 : 0.7;
        dz = npc.id === 'npc_jukebox' ? -0.4 : -0.7;
        len = Math.hypot(dx, dz);
      }
      const targetX = center.x + (dx / len) * BYSTANDER_SAFE_DIST;
      const targetZ = center.z + (dz / len) * BYSTANDER_SAFE_DIST;

      npc.brawlState = 'record';
      this.npcProps?.setBystanderMode?.(npc.id, 'record');
      this._bystanders.set(npc.id, {
        id: npc.id,
        npcRef: npc,
        mode: 'record',
        targetX,
        targetZ,
        quietTimer: 0,
        bubbleTimer: 0.45 + Math.random() * 1.1,
        pendingLine:
          npc.id === 'npc_jukebox'
            ? pickRandom(['WORLDSTAR BATUMI!', 'Put that on Reels!', 'Boris, get him!'])
            : pickRandom(BYSTANDER_LINES),
      });
    }
    if (playerPos) {
      this._brawlCenter.x = center.x;
      this._brawlCenter.z = center.z;
    }
  }

  onPlayerPunchedNpc(hitNpc, npcs = [], playerPos = null) {
    if (!hitNpc || !hitNpc.id) return;
    this._timeSinceCombat = 0;
    if (playerPos) {
      this._lastPlayerPos = { x: playerPos.x, y: playerPos.y ?? 0, z: playerPos.z };
    }

    const center = playerPos
      ? { x: (playerPos.x + hitNpc.pos.x) * 0.5, z: (playerPos.z + hitNpc.pos.z) * 0.5 }
      : { x: hitNpc.pos.x, z: hitNpc.pos.z };
    this._brawlCenter.x = center.x;
    this._brawlCenter.z = center.z;

    const isHeavy = hitNpc.id === 'npc_bouncer';
    this.spawnImpactBurst(
      { x: hitNpc.pos.x, y: 1.32, z: hitNpc.pos.z },
      isHeavy ? HEAVY_HIT_COLOR : HIT_COLOR,
      isHeavy ? 16 : 12
    );

    const existingBystander = this._bystanders.get(hitNpc.id);
    const isJukeboxBystander = hitNpc.id === 'npc_jukebox';

    // Fleeing bystanders (and Lena `npc_jukebox`) scatter & record instead of trading blows;
    // Boris steps in to defend Lena!
    if (existingBystander || isJukeboxBystander) {
      this._ensureBystandersScatter([hitNpc], playerPos, center);
      const b = this._bystanders.get(hitNpc.id);
      if (b) {
        let dx = hitNpc.pos.x - center.x;
        let dz = hitNpc.pos.z - center.z;
        const d = Math.hypot(dx, dz) || 1;
        b.targetX = center.x + (dx / d) * (BYSTANDER_SAFE_DIST + 0.6);
        b.targetZ = center.z + (dz / d) * (BYSTANDER_SAFE_DIST + 0.6);
        b.bubbleTimer = 0.05;
        b.pendingLine = 'Boris, get him!';
      }
      if (isJukeboxBystander && Array.isArray(npcs)) {
        const boris = npcs.find((n) => n.id === 'npc_bouncer');
        if (boris) {
          this._engageFighter(boris, { line: "Leave Lena alone! You're done!", playerPos });
          this.sound?.playBouncerAlert?.();
        }
      }
      this._ensureBystandersScatter(npcs, playerPos, center);
      this._lastEvent = `BYSTANDER SCATTER: ${hitNpc.name || hitNpc.id}`;
      return;
    }

    // Engage punched NPC into fight state
    this._engageFighter(hitNpc, { playerPos });
    this._lastEvent = `FIGHT: ${hitNpc.name || hitNpc.id}`;

    // Nearby uninvolved NPCs scatter & pull out phones to record
    this._ensureBystandersScatter(npcs, playerPos, center);
  }

  getState() {
    return {
      health: round1(this.health),
      maxHealth: this.maxHealth,
      blocking: this._blocking,
      dodging: this._dodgeTimer > 0,
      dodgeVelX: this._dodgeVelX,
      dodgeVelZ: this._dodgeVelZ,
      activeFighters: Array.from(this._fighters.keys()),
      bystandersRecording: Array.from(this._bystanders.keys()),
      lastEvent: this._lastEvent,
    };
  }

  _applyIncomingHit({ damage, attackerName, pushX, pushZ, shake, hitWorldPos, result, spawnBubble, pushToast }) {
    // 1. Dodge invulnerability frames
    if (this._iFrameTimer > 0) {
      result.dodged = true;
      this._lastEvent = 'DODGE!';
      this._spawnRing(hitWorldPos, DODGE_COLOR, { startScale: 0.5, endScale: 2.4, duration: 0.34 });
      this.spawnImpactBurst({ x: hitWorldPos.x, y: 1.05, z: hitWorldPos.z }, DODGE_COLOR, 10);
      pushToast?.('DODGE!', 'success', 1.2);
      this.sound?.playUiTick?.();
      return;
    }

    // 2. Block reduces damage by 75%
    if (this._blocking) {
      const reduced = round1(Math.max(0.5, damage * BLOCK_DAMAGE_MULTIPLIER));
      this.health = Math.max(0, round1(this.health - reduced));
      result.blocked = true;
      result.damageTaken += reduced;
      result.playerPushX += pushX * 0.35;
      result.playerPushZ += pushZ * 0.35;
      result.shakeDelta += shake * 0.35;
      this._timeSinceCombat = 0;
      this._lastEvent = 'BLOCKED!';

      this._spawnRing(hitWorldPos, BLOCK_COLOR, { startScale: 0.38, endScale: 1.65, duration: 0.28 });
      this.spawnImpactBurst({ x: hitWorldPos.x, y: 1.18, z: hitWorldPos.z }, BLOCK_COLOR, 7);
      pushToast?.(`BLOCKED! -${Math.round(reduced)} HP`, 'default', 1.3);
      this.sound?.playGlassClink?.();
    } else {
      // 3. Full clean hit!
      this.health = Math.max(0, round1(this.health - damage));
      result.damageTaken += damage;
      result.playerPushX += pushX;
      result.playerPushZ += pushZ;
      result.shakeDelta += shake;
      this._timeSinceCombat = 0;
      this._lastEvent = `HIT: ${attackerName} (-${damage})`;

      const color = damage >= 20 ? HEAVY_HIT_COLOR : HIT_COLOR;
      this.spawnImpactBurst({ x: hitWorldPos.x, y: 1.22, z: hitWorldPos.z }, color, damage >= 20 ? 16 : 11);
      this.sound?.playPunchHit?.();
      pushToast?.(`${attackerName.toUpperCase()} HIT! -${damage} HP`, 'danger', 1.5);
    }

    // KO check
    if (this.health <= 0) {
      this.health = 0;
      result.koTriggered = true;
      result.knockedOutBy = attackerName;
      this._lastEvent = `KO: ${attackerName}`;
      this.spawnImpactBurst({ x: hitWorldPos.x, y: 0.9, z: hitWorldPos.z }, HEAVY_HIT_COLOR, 20);
      spawnBubble?.(null, 'Valeko', 'Whoa... Batumi spun sideways...', 'player', 2.4);
    }
  }

  _updateVfx(dt) {
    for (const s of this._sparks) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vy -= 9.8 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y = Math.max(0.04, s.mesh.position.y + s.vy * dt);
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += dt * 11;
      s.mesh.rotation.y += dt * 8;
      const ratio = s.life / s.maxLife;
      s.mat.opacity = ratio;
      s.mesh.scale.setScalar(0.35 + ratio * 0.95);
    }

    for (const r of this._rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const k = 1 - r.life / r.maxLife;
      const scale = r.startScale + (r.endScale - r.startScale) * k;
      r.mesh.scale.setScalar(scale);
      r.mat.opacity = (1 - k) * 0.85;
    }
  }

  _updateProjectiles(dt, playerPos, result, spawnBubble, pushToast) {
    for (let i = this._projectiles.length - 1; i >= 0; i--) {
      const p = this._projectiles[i];
      p.elapsed += dt;
      const u = clamp(p.elapsed / p.flightTime, 0, 1);

      const x = p.startX + (p.endX - p.startX) * u;
      const z = p.startZ + (p.endZ - p.startZ) * u;
      const y = p.startY + (p.endY - p.startY) * u + Math.sin(u * Math.PI) * p.arcHeight;

      p.mesh.position.set(x, y, z);
      if (p.kind === 'coaster') {
        p.mesh.rotation.y += dt * 22;
        p.mesh.rotation.z = Math.sin(u * Math.PI) * 0.25;
      } else {
        p.mesh.rotation.x += dt * 14;
        p.mesh.rotation.y += dt * 9;
      }

      const horizDist = Math.hypot(playerPos.x - x, playerPos.z - z);
      const hitPlayer = u >= 0.45 && horizDist <= (u >= 0.98 ? 0.9 : 0.64) && Math.abs(y - 1.1) <= 0.82;

      if (hitPlayer) {
        const dx = playerPos.x - p.startX;
        const dz = playerPos.z - p.startZ;
        const d = Math.hypot(dx, dz) || 1;
        this._applyIncomingHit({
          damage: p.damage,
          attackerName: p.ownerName,
          pushX: (dx / d) * p.pushForce,
          pushZ: (dz / d) * p.pushForce,
          shake: p.shake,
          hitWorldPos: playerPos,
          result,
          spawnBubble,
          pushToast,
        });
        this._lastEvent = result.dodged
          ? 'DODGE!'
          : result.blocked
            ? 'BLOCKED!'
            : `COASTER HIT (-${p.damage})`;
        if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
        this._projectiles.splice(i, 1);
        continue;
      }

      if (u >= 1) {
        // Missed! Small landing puff
        this.spawnImpactBurst({ x, y: Math.max(0.2, y), z }, COASTER_COLOR, 6);
        if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
        this._projectiles.splice(i, 1);
      }
    }
  }

  _updateFighters(dt, { playerPos, npcs, resolveCollisions, spawnBubble, pushToast }, result) {
    const npcById = new Map();
    if (Array.isArray(npcs)) {
      for (const n of npcs) npcById.set(n.id, n);
    }

    const playerOutside = playerPos.z > 6.0;

    for (const [npcId, f] of Array.from(this._fighters.entries())) {
      const npc = npcById.get(npcId) || f.npcRef;
      if (!npc) {
        this._releaseTelegraph(npcId);
        this._fighters.delete(npcId);
        continue;
      }
      f.npcRef = npc;
      const profile = f.profile;

      if (f.pendingLine) {
        spawnBubble?.(npc, f.name, f.pendingLine, npcId === 'npc_bouncer' ? 'bouncer' : 'npc', 2.8);
        f.pendingLine = null;
      }

      const dx = playerPos.x - npc.pos.x;
      const dz = playerPos.z - npc.pos.z;
      const dist = Math.hypot(dx, dz) || 0.0001;

      // Update brawl center toward active clash
      this._brawlCenter.x += ((playerPos.x + npc.pos.x) * 0.5 - this._brawlCenter.x) * Math.min(1, dt * 3);
      this._brawlCenter.z += ((playerPos.z + npc.pos.z) * 0.5 - this._brawlCenter.z) * Math.min(1, dt * 3);

      // Calm-down check if Valeko ran outside or stayed away long enough
      if (playerOutside || dist > (profile.rangedProjectile ? 11.0 : 4.2)) {
        f.calmTimer += dt;
      } else if (!profile.rangedProjectile) {
        // Non-bouncer regulars still cool off eventually if player just kites them endlessly
        f.calmTimer += npcId === 'npc_bouncer' ? 0 : dt * 0.35;
      }

      if (f.calmTimer >= profile.calmTimeout) {
        npc.brawlState = 'idle';
        npc.brawlWindup = 0;
        this._releaseTelegraph(npcId);
        this._fighters.delete(npcId);
        spawnBubble?.(npc, f.name, 'Yeah, walk away...', npcId === 'npc_bouncer' ? 'bouncer' : 'npc', 2.2);
        continue;
      }

      // Face player smoothly (Three.js sim forward = -Z)
      const desiredYaw = Math.atan2(-dx, -dz);
      npc.yaw = angleLerp(npc.yaw ?? desiredYaw, desiredYaw, Math.min(1, dt * 10));

      // Pause attacks when Valeko escaped outside the bar door
      if (playerOutside) {
        this._releaseTelegraph(npcId);
        npc.brawlWindup = 0;
        continue;
      }

      if (f.phase === 'cooldown') {
        this._releaseTelegraph(npcId);
        npc.brawlWindup = 0;
        f.cooldown -= dt;

        // Melee fighters close distance while cooling down
        if (!profile.rangedProjectile && dist > profile.preferredDist) {
          const step = Math.min(dist - profile.preferredDist, profile.chaseSpeed * dt);
          npc.pos.x += (dx / dist) * step;
          npc.pos.z += (dz / dist) * step;
          (resolveCollisions || defaultResolveCollisions)(npc.pos, NPC_RADIUS);
        }

        if (f.cooldown <= 0 && dist <= profile.range) {
          f.phase = 'windup';
          f.windup = 0;
          f.attackCount += 1;
          if (f.attackCount === 1 || Math.random() < 0.45) {
            spawnBubble?.(
              npc,
              f.name,
              pickRandom(profile.swingLines),
              npcId === 'npc_bouncer' ? 'bouncer' : 'npc',
              2.2
            );
          }
        }
      } else if (f.phase === 'windup') {
        f.windup += dt;
        const progress = clamp(f.windup / profile.telegraph, 0, 1);
        npc.brawlWindup = progress;

        // Keep telegraph ground ring tracking smoothly under fighter + shifting amber -> red
        const tele = this._acquireTelegraph(npcId);
        if (tele) {
          tele.group.visible = true;
          tele.group.position.set(npc.pos.x, 0.035, npc.pos.z);
          const pulse = 1 + Math.sin(progress * Math.PI) * 0.14;
          tele.group.scale.setScalar(profile.ringRadius * pulse);
          // Amber (0xffb830) -> bright red (0xff2424)
          tele.outerMat.color.setRGB(
            1.0,
            0.72 * (1 - progress) + 0.14 * progress,
            0.19 * (1 - progress) + 0.14 * progress
          );
          tele.outerMat.opacity = 0.45 + progress * 0.5;
          tele.innerMat.color.setRGB(1.0, 0.42 * (1 - progress) + 0.08 * progress, 0.12);
          tele.innerMat.opacity = 0.08 + progress * 0.28;
        }

        if (f.windup >= profile.telegraph) {
          this._releaseTelegraph(npcId);
          npc.brawlWindup = 0;
          f.phase = 'cooldown';
          f.cooldown = profile.cooldown;

          if (profile.rangedProjectile) {
            this._launchCoasterProjectile(npc, profile, playerPos);
          } else {
            this.sound?.playPunchSwing?.();
            // Re-check range so backing out/dodging cleanly avoids the blow
            const hitDist = Math.hypot(playerPos.x - npc.pos.x, playerPos.z - npc.pos.z);
            if (hitDist <= profile.range + 0.55) {
              const nd = hitDist || 1;
              this._applyIncomingHit({
                damage: profile.damage,
                attackerName: f.name,
                pushX: ((playerPos.x - npc.pos.x) / nd) * profile.pushForce,
                pushZ: ((playerPos.z - npc.pos.z) / nd) * profile.pushForce,
                shake: profile.shake,
                hitWorldPos: playerPos,
                result,
                spawnBubble,
                pushToast,
              });
            } else {
              // Whiff feedback spark
              this._spawnRing(
                { x: npc.pos.x + (dx / dist) * 0.9, y: 0, z: npc.pos.z + (dz / dist) * 0.9 },
                0xffaa55,
                { startScale: 0.3, endScale: 1.25, duration: 0.22 }
              );
            }
          }
        }
      }
    }
  }

  _updateBystanders(dt, { npcs, resolveCollisions, spawnBubble }) {
    const npcById = new Map();
    if (Array.isArray(npcs)) {
      for (const n of npcs) npcById.set(n.id, n);
    }

    const activeFight = this._fighters.size > 0 || this._projectiles.length > 0;

    for (const [npcId, b] of Array.from(this._bystanders.entries())) {
      const npc = npcById.get(npcId) || b.npcRef;
      if (!npc) {
        this.npcProps?.setBystanderMode?.(npcId, 'normal');
        this._bystanders.delete(npcId);
        continue;
      }
      b.npcRef = npc;

      // Refresh scatter target gently if brawl center drifted too close
      const curDistToFight = Math.hypot(npc.pos.x - this._brawlCenter.x, npc.pos.z - this._brawlCenter.z);
      if (activeFight && curDistToFight < 2.2) {
        const dx = npc.pos.x - this._brawlCenter.x;
        const dz = npc.pos.z - this._brawlCenter.z;
        const d = Math.hypot(dx, dz) || 1;
        b.targetX = this._brawlCenter.x + (dx / d) * BYSTANDER_SAFE_DIST;
        b.targetZ = this._brawlCenter.z + (dz / d) * BYSTANDER_SAFE_DIST;
      }

      // Move toward safe viewing distance
      const tx = b.targetX - npc.pos.x;
      const tz = b.targetZ - npc.pos.z;
      const td = Math.hypot(tx, tz);
      if (td > 0.2) {
        const step = Math.min(td, BYSTANDER_SCATTER_SPEED * dt);
        npc.pos.x += (tx / td) * step;
        npc.pos.z += (tz / td) * step;
        (resolveCollisions || defaultResolveCollisions)(npc.pos, NPC_RADIUS);
      }

      // Face the center of the brawl while recording
      const fx = this._brawlCenter.x - npc.pos.x;
      const fz = this._brawlCenter.z - npc.pos.z;
      if (Math.hypot(fx, fz) > 0.1) {
        npc.yaw = angleLerp(npc.yaw ?? 0, Math.atan2(-fx, -fz), Math.min(1, dt * 7));
      }

      // Hilarious spectator bubbles
      if (activeFight) {
        b.quietTimer = 0;
        b.bubbleTimer -= dt;
        if (b.bubbleTimer <= 0) {
          b.bubbleTimer = 4.6 + Math.random() * 3.0;
          const line = b.pendingLine || pickRandom(BYSTANDER_LINES);
          b.pendingLine = null;
          spawnBubble?.(npc, npc.name || npcId, line, 'npc', 2.8);
        }
      } else {
        b.quietTimer += dt;
        if (b.quietTimer >= BYSTANDER_CALM_TIMEOUT) {
          this.npcProps?.setBystanderMode?.(npcId, 'normal');
          npc.brawlState = 'idle';
          this._bystanders.delete(npcId);
        }
      }
    }
  }

  update(
    dt,
    {
      phase = 'playing',
      playerPos = null,
      playerYaw = 0,
      npcs = [],
      isCrawling = false,
      resolveCollisions = null,
      spawnBubble = null,
      pushToast = null,
      time = undefined,
    } = {}
  ) {
    const result = {
      koTriggered: false,
      knockedOutBy: null,
      damageTaken: 0,
      blocked: false,
      dodged: false,
      playerPushX: 0,
      playerPushZ: 0,
      shakeDelta: 0,
    };

    const safeDt = Math.max(0, Number(dt) || 0);
    this._isCrawling = Boolean(isCrawling);
    this._time = time !== undefined ? time : this._time + safeDt;
    if (playerPos) {
      this._lastPlayerPos = { x: playerPos.x, y: playerPos.y ?? 0, z: playerPos.z };
    }

    // Always decay pooled visual particles/rings smoothly
    this._updateVfx(safeDt);

    if (phase !== 'playing' || !playerPos) {
      // Hide telegraphs during pause/menus/end overlays so screen stays clean
      if (phase === 'wasted' || phase === 'busted' || phase === 'title') {
        for (const t of this._telegraphs) t.group.visible = false;
      }
      return result;
    }

    // Advance dodge impulse & invulnerability frames
    if (this._dodgeCooldown > 0) this._dodgeCooldown = Math.max(0, this._dodgeCooldown - safeDt);
    if (this._iFrameTimer > 0) this._iFrameTimer = Math.max(0, this._iFrameTimer - safeDt);
    if (this._dodgeTimer > 0) {
      this._dodgeTimer = Math.max(0, this._dodgeTimer - safeDt);
      const decay = Math.max(0.25, this._dodgeTimer / DODGE_DURATION);
      this._dodgeVelX = this._dodgeDirX * DODGE_SPEED * decay;
      this._dodgeVelZ = this._dodgeDirZ * DODGE_SPEED * decay;
      if (this._dodgeTimer <= 0) {
        this._dodgeVelX = 0;
        this._dodgeVelZ = 0;
      }
    } else {
      this._dodgeVelX = 0;
      this._dodgeVelZ = 0;
    }

    // Update fighters, flying bar projectiles, and recording bystanders
    this._updateFighters(
      safeDt,
      { playerPos, playerYaw, npcs, resolveCollisions, spawnBubble, pushToast },
      result
    );
    this._updateProjectiles(safeDt, playerPos, result, spawnBubble, pushToast);
    this._updateBystanders(safeDt, { npcs, resolveCollisions, spawnBubble });

    // Passive calm HP recovery after 8s out of combat
    const inCombat = this._fighters.size > 0 || this._projectiles.length > 0;
    if (inCombat) {
      this._timeSinceCombat = 0;
    } else {
      this._timeSinceCombat += safeDt;
      if (this._timeSinceCombat >= REGEN_DELAY && this.health > 0 && this.health < this.maxHealth) {
        this.health = Math.min(this.maxHealth, round1(this.health + REGEN_RATE * safeDt));
      }
    }

    return result;
  }

  dispose() {
    this.reset();
    if (this._vfxGroup?.parent) {
      this._vfxGroup.parent.remove(this._vfxGroup);
    }
    for (const g of this._sharedGeoms) {
      g?.dispose?.();
    }
    for (const m of this._sharedMats) {
      m?.dispose?.();
    }
    this._sharedGeoms.length = 0;
    this._sharedMats.length = 0;
    this._sparks.length = 0;
    this._rings.length = 0;
    this._telegraphs.length = 0;
  }
}
