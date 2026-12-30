import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { DEFAULT_LAYOUT } from './config.js';
import { EAST_WINDOW_RAIN } from './weather.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

// Per-model forward yaw correction once verified against exported GLBs.
// If Blender front (-Y) exports to Three.js +Z while our movement yaw=0 faces -Z,
// we adjust via auto/configured offset. Updated after inspecting @blender exports.
export const MODEL_FORWARD_OFFSET = {
  player: Math.PI, // default guess: Blender front (-Y) -> glTF +Z -> flip to -Z
  npc_bartender: Math.PI,
  npc_regular: Math.PI,
  npc_buddy: Math.PI,
  npc_jukebox: Math.PI,
  npc_bouncer: Math.PI,
  npc_johnson: Math.PI,
};

function asNum(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function normalizePos(p, fallback = [0, 0, 0]) {
  if (Array.isArray(p) && p.length >= 3) {
    return [asNum(p[0], fallback[0]), asNum(p[1], fallback[1]), asNum(p[2], fallback[2])];
  }
  if (p && typeof p === 'object') {
    return [asNum(p.x, fallback[0]), asNum(p.y, fallback[1]), asNum(p.z, fallback[2])];
  }
  return fallback.slice();
}

export function normalizeLayout(raw) {
  if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_LAYOUT);

  const out = structuredClone(DEFAULT_LAYOUT);

  if (raw.room) {
    const r = raw.room;
    if (Array.isArray(r.min) && Array.isArray(r.max)) {
      out.room.minX = asNum(r.min[0], out.room.minX);
      out.room.minZ = asNum(r.min[2], out.room.minZ);
      out.room.maxX = asNum(r.max[0], out.room.maxX);
      out.room.maxZ = asNum(r.max[2], out.room.maxZ);
      out.room.floorY = asNum(r.min[1], out.room.floorY);
      out.room.ceilingY = asNum(r.max[1], out.room.ceilingY);
    } else {
      out.room.minX = asNum(r.minX ?? r.min_x, out.room.minX);
      out.room.maxX = asNum(r.maxX ?? r.max_x, out.room.maxX);
      out.room.minZ = asNum(r.minZ ?? r.min_z, out.room.minZ);
      out.room.maxZ = asNum(r.maxZ ?? r.max_z, out.room.maxZ);
      out.room.floorY = asNum(r.floorY ?? r.floor_y, out.room.floorY);
      out.room.ceilingY = asNum(r.ceilingY ?? r.ceiling_y ?? r.height, out.room.ceilingY);
    }
  }

  if (raw.spawn) {
    // bar_layout.json uses glTF +Z-forward yaw (yaw=PI faces -Z toward bar);
    // our simulation uses -Z-forward yaw (yaw=0 faces -Z toward bar).
    const rawSpawnYaw = asNum(raw.spawn.yaw ?? raw.spawn.rotationY, Math.PI);
    out.spawn = {
      pos: normalizePos(raw.spawn.pos ?? raw.spawn.position ?? raw.spawn, out.spawn.pos),
      yaw: rawSpawnYaw - Math.PI,
    };
  }

  if (Array.isArray(raw.colliders) && raw.colliders.length > 0) {
    const parsed = [];
    for (const c of raw.colliders) {
      if (!c || typeof c !== 'object') continue;
      const type = String(c.type || c.shape || '').toLowerCase();
      if (type === 'circle' || type === 'cylinder') {
        const cx = asNum(c.x ?? (Array.isArray(c.pos) ? c.pos[0] : c.center?.[0]), NaN);
        const cz = asNum(c.z ?? (Array.isArray(c.pos) ? c.pos[2] : c.center?.[2]), NaN);
        const r = asNum(c.r ?? c.radius, NaN);
        if (Number.isFinite(cx) && Number.isFinite(cz) && Number.isFinite(r) && r > 0) {
          parsed.push({ id: c.id || c.name || 'circle', type: 'circle', x: cx, z: cz, r });
        }
      } else {
        const minArr = Array.isArray(c.min) ? c.min : null;
        const maxArr = Array.isArray(c.max) ? c.max : null;
        let minX = asNum(c.minX ?? c.min_x ?? minArr?.[0], NaN);
        let maxX = asNum(c.maxX ?? c.max_x ?? maxArr?.[0], NaN);
        let minZ = asNum(c.minZ ?? c.min_z ?? (minArr && minArr.length === 2 ? minArr[1] : minArr?.[2]), NaN);
        let maxZ = asNum(c.maxZ ?? c.max_z ?? (maxArr && maxArr.length === 2 ? maxArr[1] : maxArr?.[2]), NaN);
        if (!Number.isFinite(minX) && (c.center || c.pos) && (c.size || c.halfExtents)) {
          const cp = normalizePos(c.center ?? c.pos);
          const sz = c.size || c.halfExtents;
          const mult = c.halfExtents ? 1 : 0.5;
          const hx = asNum(Array.isArray(sz) ? sz[0] : sz.x, 0.5) * mult;
          const hz = asNum(Array.isArray(sz) ? sz[2] : sz.z, 0.5) * mult;
          minX = cp[0] - hx;
          maxX = cp[0] + hx;
          minZ = cp[2] - hz;
          maxZ = cp[2] + hz;
        }
        if (
          Number.isFinite(minX) &&
          Number.isFinite(maxX) &&
          Number.isFinite(minZ) &&
          Number.isFinite(maxZ)
        ) {
          parsed.push({
            id: c.id || c.name || 'box',
            type: 'box',
            minX: Math.min(minX, maxX),
            maxX: Math.max(minX, maxX),
            minZ: Math.min(minZ, maxZ),
            maxZ: Math.max(minZ, maxZ),
          });
        }
      }
    }
    if (parsed.length > 0) out.colliders = parsed;
  }

  if (Array.isArray(raw.npcs) && raw.npcs.length > 0) {
    out.npcs = raw.npcs.map((n, idx) => {
      const def = DEFAULT_LAYOUT.npcs.find((d) => d.id === n.id) || DEFAULT_LAYOUT.npcs[idx] || DEFAULT_LAYOUT.npcs[0];
      const rawYaw = asNum(n.yaw ?? n.rotationY, def.yaw + Math.PI);
      return {
        id: n.id || def.id,
        name: n.name || def.name,
        role: n.role || def.role,
        pos: normalizePos(n.pos ?? n.position, def.pos),
        yaw: rawYaw - Math.PI, // match simulation -Z-forward convention
        seated: !!n.seated,
        model: n.model ? (n.model.startsWith('./') || n.model.startsWith('/') ? n.model : `./models/${n.model}`) : def.model,
      };
    });
  }

  if (Array.isArray(raw.interactables) && raw.interactables.length > 0) {
    const merged = [...out.interactables];
    for (const item of raw.interactables) {
      if (!item || !item.id) continue;
      const existing = merged.find((m) => m.id === item.id);
      const pos = normalizePos(item.pos ?? item.position, existing ? existing.pos : [0, 0, 0]);
      if (existing) {
        existing.pos = pos;
        if (item.label) existing.label = item.label;
        if (Number.isFinite(item.radius)) existing.radius = item.radius;
      } else if (!String(item.id).startsWith('npc_')) {
        merged.push({
          id: item.id,
          type: item.type || item.id,
          label: item.label || item.name || item.id,
          pos,
          radius: asNum(item.radius, 2.1),
        });
      }
    }
    out.interactables = merged;
  }

  if (Array.isArray(raw.lights) && raw.lights.length > 0) {
    out.lights = raw.lights
      .map((l) => ({
        pos: normalizePos(l.pos ?? l.position, [0, 2.8, 0]),
        color: l.color || '#ffbe6b',
        intensity: asNum(l.intensity, 1.5),
      }))
      .slice(0, 12);
  }

  return out;
}

export async function fetchBarLayout() {
  try {
    const res = await fetch(`./bar_layout.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return { layout: structuredClone(DEFAULT_LAYOUT), fromFile: false };
    const json = await res.json();
    return { layout: normalizeLayout(json), fromFile: true };
  } catch {
    return { layout: structuredClone(DEFAULT_LAYOUT), fromFile: false };
  }
}

function loadGLTF(url, onProgress) {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      resolve,
      typeof onProgress === 'function'
        ? (xhr) => {
            onProgress({
              loaded: xhr?.loaded ?? 0,
              total: xhr?.total ?? 0,
              lengthComputable: Boolean(xhr?.lengthComputable),
            });
          }
        : undefined,
      reject
    );
  });
}

function enableShadows(root, cast = true, receive = true) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = cast;
      obj.receiveShadow = receive;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
          if (m[key]) m[key].anisotropy = 4;
        }
      });
    }
  });
}

function findHeadBone(root) {
  let exact = null;
  let fallback = null;
  root.traverse((obj) => {
    if (!obj || !obj.isBone) return;
    const n = (obj.name || '').toLowerCase();
    if (n === 'head') exact = obj;
    else if (n === 'def-spine.006' || n === 'def-spine006') exact = exact || obj;
    else if (!fallback && (n.includes('head') || n.endsWith('spine.006'))) fallback = obj;
  });
  return exact || fallback || null;
}

const _lookParentQ = new THREE.Quaternion();
const _lookAnimWorldQ = new THREE.Quaternion();
const _lookYawQ = new THREE.Quaternion();
const _lookPitchQ = new THREE.Quaternion();
const _lookTargetWorldQ = new THREE.Quaternion();
const _lookUpAxis = new THREE.Vector3(0, 1, 0);
const _lookRightAxis = new THREE.Vector3();

// Restore animated Head quaternions before AnimationMixer runs.
// Constant-track clips (e.g. Walk) do not rewrite Head.quaternion every frame in Three.js,
// so without restoring, procedural look-at compounds onto last frame's rotation and spins the head.
export function restoreNpcHeadLookAt(npcs) {
  if (!npcs) return;
  for (const npc of npcs) {
    const head = npc?.actor?.headBone;
    if (head && npc._hasPreLookHeadQ && npc._preLookHeadQ) {
      head.quaternion.copy(npc._preLookHeadQ);
      npc._hasPreLookHeadQ = false;
    }
  }
}

export function applyNpcHeadLookAt(npcs, playerPos, playerEyeY, dt) {
  if (!npcs || !playerPos) return;
  const damp = Math.min(1, dt * 5.2);

  for (const npc of npcs) {
    const head = npc.actor?.headBone;
    if (!head || !head.parent) continue;
    if (npc.lookYaw === undefined) {
      npc.lookYaw = 0;
      npc.lookPitch = 0;
    }
    let targetYaw = 0;
    let targetPitch = 0;
    const dx = playerPos.x - npc.pos.x;
    const dz = playerPos.z - npc.pos.z;
    const dist = Math.hypot(dx, dz);
    const disabled = npc.recoilTimer > 0 || npc.partyPhase === 'dance';
    if (!disabled && dist > 0.35 && dist < 4.6) {
      const toPlayerYaw = Math.atan2(-dx, -dz);
      const diff = Math.atan2(Math.sin(toPlayerYaw - npc.yaw), Math.cos(toPlayerYaw - npc.yaw));
      if (Math.abs(diff) < 1.85) {
        targetYaw = THREE.MathUtils.clamp(diff, -0.66, 0.66);
        const dy = playerEyeY - (npc.id === 'npc_jukebox' ? 1.48 : 1.60);
        targetPitch = THREE.MathUtils.clamp(Math.atan2(dy, dist), -0.28, 0.42);
      }
    }
    npc.lookYaw += (targetYaw - npc.lookYaw) * damp;
    npc.lookPitch += (targetPitch - npc.lookPitch) * damp;
    if (Math.abs(npc.lookYaw) < 0.002 && Math.abs(npc.lookPitch) < 0.002) continue;

    if (!npc._preLookHeadQ) npc._preLookHeadQ = new THREE.Quaternion();
    npc._preLookHeadQ.copy(head.quaternion);
    npc._hasPreLookHeadQ = true;

    npc.actor.root.updateMatrixWorld(true);
    head.parent.getWorldQuaternion(_lookParentQ);
    _lookAnimWorldQ.copy(_lookParentQ).multiply(head.quaternion);
    _lookYawQ.setFromAxisAngle(_lookUpAxis, npc.lookYaw);
    _lookRightAxis.set(Math.cos(npc.yaw), 0, -Math.sin(npc.yaw));
    _lookPitchQ.setFromAxisAngle(_lookRightAxis, npc.lookPitch);
    _lookTargetWorldQ.copy(_lookYawQ).multiply(_lookPitchQ).multiply(_lookAnimWorldQ);
    head.quaternion.copy(_lookParentQ).invert().multiply(_lookTargetWorldQ).normalize();
  }
}

export function buildPubEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader?.();
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#181312');

  const panel = (w, h, color, pos, rot) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    mesh.position.set(...pos);
    if (rot) mesh.rotation.set(...rot);
    envScene.add(mesh);
  };

  // Warm amber pendant softboxes overhead for lively hair/leather/metal speculars
  panel(7.5, 2.4, new THREE.Color('#ffd08a').multiplyScalar(2.4), [-0.5, 4.4, -2.0], [Math.PI / 2, 0, 0]);
  panel(4.8, 1.8, new THREE.Color('#ffb866').multiplyScalar(1.9), [1.5, 4.4, 2.0], [Math.PI / 2, 0, 0]);
  // Cool Batumi twilight window wall (+X) for crisp rim separation on dark outfits
  panel(8.5, 3.8, new THREE.Color('#6fb2ff').multiplyScalar(2.2), [6.2, 2.2, 0.0], [0, -Math.PI / 2, 0]);
  // Warm mahogany wall bounce (-X / -Z) + subtle jukebox amber accent
  panel(8.5, 3.6, new THREE.Color('#7a482b').multiplyScalar(0.95), [-6.2, 1.8, 0.0], [0, Math.PI / 2, 0]);
  panel(10.0, 3.6, new THREE.Color('#5a3926').multiplyScalar(0.9), [0.0, 1.8, -5.8], [0, 0, 0]);
  panel(1.8, 2.2, new THREE.Color('#ff923a').multiplyScalar(1.5), [4.5, 1.6, -4.8], [0, -0.6, 0]);
  // Dark walnut floor bounce so undersides retain depth instead of washing out
  panel(14.0, 12.0, new THREE.Color('#1d1410').multiplyScalar(0.75), [0.0, -0.4, 0.0], [-Math.PI / 2, 0, 0]);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envScene.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) obj.material.dispose();
  });
  return {
    texture: rt.texture,
    dispose() {
      rt.dispose();
    },
  };
}

export function createContactShadowSystem(scene, playerActor, npcs) {
  const size = 128;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const ctx = cvs.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(6, 4, 3, 0.72)');
  grad.addColorStop(0.55, 'rgba(8, 5, 4, 0.36)');
  grad.addColorStop(1, 'rgba(8, 5, 4, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(1.0, 1.0);
  geo.rotateX(-Math.PI / 2);

  const makeBlob = (radius, opacity) => {
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(radius * 2, 1, radius * 2);
    mesh.position.y = 0.008;
    mesh.renderOrder = 1;
    scene.add(mesh);
    return mesh;
  };

  const playerBlob = makeBlob(0.42, 0.56);
  const npcBlobs = npcs.map((n) => ({
    npc: n,
    mesh: makeBlob(n.id === 'npc_bouncer' ? 0.48 : n.id === 'npc_jukebox' ? 0.38 : 0.42, 0.58),
  }));

  return {
    update(sim) {
      if (!sim) return;
      const onBar = Boolean(sim.dancingOnBar);
      playerBlob.position.set(sim.playerPos.x, onBar ? 1.106 : 0.008, sim.playerPos.z);
      playerBlob.visible = !sim.isCrawling && !sim.seatedSeat;
      for (const entry of npcBlobs) {
        const n = entry.npc;
        const airborne = Math.max(0, n.actor?.root?.position?.y || 0);
        entry.mesh.position.set(n.pos.x, 0.008, n.pos.z);
        const shrink = THREE.MathUtils.clamp(1.0 - airborne * 0.45, 0.65, 1.0);
        const baseR = n.id === 'npc_bouncer' ? 0.48 : n.id === 'npc_jukebox' ? 0.38 : 0.42;
        entry.mesh.scale.set(baseR * 2 * shrink, 1, baseR * 2 * shrink);
        entry.mesh.material.opacity = 0.58 * shrink;
        entry.mesh.visible = Boolean(n.actor?.root?.visible ?? true);
      }
    },
    dispose() {
      scene.remove(playerBlob);
      for (const entry of npcBlobs) {
        scene.remove(entry.mesh);
        entry.mesh.material.dispose();
      }
      playerBlob.material.dispose();
      geo.dispose();
      tex.dispose();
    },
  };
}

function findHandSocket(root) {
  let exact = null;
  let fallback = null;
  root.traverse((obj) => {
    const n = (obj.name || '').toLowerCase();
    if (n === 'drinksocket' || n === 'drink_socket') exact = obj;
    else if (n === 'hand.r' || n === 'hand_r' || n === 'righthand' || n === 'handr') {
      if (!fallback) fallback = obj;
    } else if (!fallback && n.includes('hand') && (n.endsWith('.r') || n.endsWith('_r') || n.includes('right'))) {
      fallback = obj;
    }
  });
  return exact || fallback || null;
}

function groundAndMeasure(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) {
    const shiftY = -box.min.y;
    root.position.y += shiftY;
  }
  root.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  finalBox.getSize(size);
  return { height: size.y || 1.78, box: finalBox };
}

function createAnimController(root, gltfAnimations, isFallback = false) {
  const actions = {};
  let mixer = null;
  let currentName = null;

  if (!isFallback && gltfAnimations && gltfAnimations.length > 0) {
    mixer = new THREE.AnimationMixer(root);
    for (const clip of gltfAnimations) {
      const action = mixer.clipAction(clip);
      const rawName = clip.name || '';
      const key = rawName.toLowerCase();
      actions[rawName] = action;
      actions[key] = action;
      // Alias strips like "Player|Walk" or "Armature|Drink"
      const short = key.split('|').pop().split('.').pop().trim();
      if (short && !actions[short]) actions[short] = action;
    }
  }

  function findAction(wanted) {
    const w = wanted.toLowerCase();
    if (actions[w]) return actions[w];
    for (const key of Object.keys(actions)) {
      if (key.includes(w)) return actions[key];
    }
    return null;
  }

  return {
    mixer,
    actions,
    isFallback,
    get current() {
      return currentName;
    },
    play(name, { fade = 0.22, loop = true, timeScale = 1.0 } = {}) {
      if (isFallback) {
        currentName = name.toLowerCase();
        return;
      }
      const next = findAction(name);
      if (!next) return;
      const targetKey = next.getClip().name;
      next.timeScale = timeScale;
      next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      next.clampWhenFinished = !loop;

      if (currentName === targetKey && next.isRunning()) {
        return;
      }

      const prev = currentName ? actions[currentName] : null;
      next.reset();
      next.fadeIn(fade);
      next.play();
      if (prev && prev !== next) {
        prev.fadeOut(fade);
      }
      currentName = targetKey;
    },
    has(name) {
      return isFallback || !!findAction(name);
    },
    update(dt) {
      if (mixer) mixer.update(dt);
    },
  };
}

// ---------- Fallback stylized humanoid (only used if a .glb is missing) ----------
function makeFallbackCharacter({
  torsoColor = '#e8d77a',
  sleeveColor = '#e5d477',
  pantsColor = '#212630',
  hairColor = '#8f724d',
  skinColor = '#efc8ad',
  scale = 1.0,
  broad = false,
  apron = false,
  sunglasses = false,
  headphones = false,
  isPlayer = false,
}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.65 });
  const torsoMat = new THREE.MeshStandardMaterial({ color: torsoColor, roughness: 0.8 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: sleeveColor, roughness: 0.82 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.86 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#222222', roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.9 });

  const wMult = broad ? 1.18 : 1.0;

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.11, 0.78, 0);
  const legGeo = new THREE.CapsuleGeometry(0.085, 0.48, 6, 12);
  const llMesh = new THREE.Mesh(legGeo, pantsMat);
  llMesh.position.y = -0.34;
  leftLeg.add(llMesh);
  const lShoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.26), shoeMat);
  lShoe.position.set(0, -0.73, -0.05);
  leftLeg.add(lShoe);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.11, 0.78, 0);
  const rlMesh = new THREE.Mesh(legGeo, pantsMat);
  rlMesh.position.y = -0.34;
  rightLeg.add(rlMesh);
  const rShoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.26), shoeMat);
  rShoe.position.set(0, -0.73, -0.05);
  rightLeg.add(rShoe);
  body.add(rightLeg);

  // Torso
  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.2 * wMult, 0.36, 8, 16),
    torsoMat
  );
  torso.position.y = 1.14;
  torso.scale.set(1.06, 1.0, 0.7);
  body.add(torso);

  if (isPlayer) {
    // Signature dark graphic print stripe across front (-Z)
    const print = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.24),
      new THREE.MeshStandardMaterial({ color: '#2b2420', roughness: 0.88 })
    );
    print.position.set(0, 1.18, -0.145);
    print.rotation.y = Math.PI;
    body.add(print);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), sleeveMat);
    hood.position.set(0, 1.38, 0.1);
    hood.scale.set(1.2, 0.65, 0.75);
    body.add(hood);
  }

  if (apron) {
    const apronMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.58, 0.04),
      new THREE.MeshStandardMaterial({ color: '#1b1a18', roughness: 0.9 })
    );
    apronMesh.position.set(0, 0.9, -0.15);
    body.add(apronMesh);
  }

  // Arms
  const armGeo = new THREE.CapsuleGeometry(0.062, 0.36, 6, 10);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.27 * wMult, 1.34, 0);
  const laMesh = new THREE.Mesh(armGeo, sleeveMat);
  laMesh.position.y = -0.22;
  leftArm.add(laMesh);
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), skinMat);
  lHand.position.y = -0.46;
  leftArm.add(lHand);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.27 * wMult, 1.34, 0);
  const raMesh = new THREE.Mesh(armGeo, sleeveMat);
  raMesh.position.y = -0.22;
  rightArm.add(raMesh);
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), skinMat);
  rHand.position.y = -0.46;
  rightArm.add(rHand);
  const drinkSocket = new THREE.Group();
  drinkSocket.name = 'DrinkSocket';
  drinkSocket.position.set(0, -0.48, -0.09);
  rightArm.add(drinkSocket);
  body.add(rightArm);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.56, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), skinMat);
  head.scale.set(0.92, 1.06, 0.95);
  headGroup.add(head);

  // Eyes facing -Z
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#222b36' });
  const lEye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 6), eyeMat);
  lEye.position.set(-0.045, 0.02, -0.128);
  const rEye = lEye.clone();
  rEye.position.x = 0.045;
  headGroup.add(lEye, rEye);

  if (sunglasses) {
    const shade = new THREE.Mesh(
      new THREE.BoxGeometry(0.19, 0.055, 0.04),
      new THREE.MeshStandardMaterial({ color: '#111111', metalness: 0.7, roughness: 0.2 })
    );
    shade.position.set(0, 0.022, -0.135);
    headGroup.add(shade);
  }

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.148, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  hair.position.set(0, 0.015, 0.01);
  headGroup.add(hair);

  if (headphones) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.12, 0.018, 6, 18, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#1e2024', roughness: 0.5 })
    );
    band.rotation.x = Math.PI * 0.55;
    band.position.set(0, -0.12, 0.0);
    headGroup.add(band);
  }

  body.add(headGroup);
  root.scale.setScalar(scale);
  enableShadows(root, true, true);

  return {
    root,
    handSocket: drinkSocket,
    parts: { body, leftLeg, rightLeg, leftArm, rightArm, headGroup },
    height: 1.72 * scale,
    anim: createAnimController(root, [], true),
    isFallback: true,
    animTime: Math.random() * 10,
  };
}

export function updateFallbackPose(actor, dt, drinkAlpha = 0) {
  if (!actor || !actor.isFallback || !actor.parts) return;
  actor.animTime += dt;
  const t = actor.animTime;
  const { body, leftLeg, rightLeg, leftArm, rightArm, headGroup } = actor.parts;
  const mode = actor.anim.current || 'idle';

  // Smooth reset
  leftLeg.rotation.x *= 0.82;
  rightLeg.rotation.x *= 0.82;
  leftArm.rotation.x *= 0.82;
  rightArm.rotation.x *= 0.82;
  body.rotation.z *= 0.82;
  body.position.y = Math.sin(t * 2.2) * 0.012;
  headGroup.rotation.x *= 0.85;
  headGroup.rotation.y *= 0.85;

  if (mode === 'walk' || mode === 'stagger') {
    const speed = mode === 'stagger' ? 5.6 : 8.5;
    const amp = mode === 'stagger' ? 0.58 : 0.45;
    leftLeg.rotation.x = Math.sin(t * speed) * amp;
    rightLeg.rotation.x = -Math.sin(t * speed) * amp;
    leftArm.rotation.x = -Math.sin(t * speed) * amp * 0.7;
    if (drinkAlpha < 0.05) {
      rightArm.rotation.x = Math.sin(t * speed) * amp * 0.7;
    }
    if (mode === 'stagger') {
      body.rotation.z = Math.sin(t * 2.9) * 0.14;
      headGroup.rotation.z = Math.cos(t * 2.3) * 0.1;
    }
  } else if (mode === 'talk') {
    leftArm.rotation.x = -0.35 + Math.sin(t * 4.5) * 0.18;
    rightArm.rotation.x = -0.42 + Math.cos(t * 5.2) * 0.2;
    headGroup.rotation.y = Math.sin(t * 2.4) * 0.18;
  } else if (mode === 'wave') {
    rightArm.rotation.x = -2.4;
    rightArm.rotation.z = Math.sin(t * 10) * 0.35;
  }

  if (drinkAlpha > 0.02) {
    rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -2.05, drinkAlpha);
    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, -0.36, drinkAlpha);
  }
}

export async function loadCharacterAsset(url, id, fallbackOpts, onProgress) {
  try {
    const gltf = await loadGLTF(url, onProgress);
    const root = gltf.scene;
    enableShadows(root, true, true);
    if (id === 'player') {
      // Three.js caches a skinned mesh's bounds from its first pose. Once Valeko sits, the stale
      // standing bounds put his head outside the close booth camera and it gets culled.
      root.traverse((obj) => {
        if (obj.isSkinnedMesh) obj.frustumCulled = false;
      });
    }
    const { height } = groundAndMeasure(root);
    const handSocket = findHandSocket(root);
    const headBone = findHeadBone(root);
    const anim = createAnimController(root, gltf.animations, false);
    console.info(`[assets] Loaded ${id} (${url}) — clips:`, gltf.animations.map((a) => a.name));
    return {
      root,
      handSocket,
      headBone,
      height,
      anim,
      isFallback: false,
      animTime: 0,
      modelOffset: MODEL_FORWARD_OFFSET[id] ?? Math.PI,
      hasDrinkSocket: !!handSocket,
    };
  } catch (err) {
    console.warn(`[assets] Failed loading ${id} (${url}), using fallback:`, err);
    const fb = makeFallbackCharacter(fallbackOpts);
    fb.modelOffset = 0; // fallback faces -Z natively
    fb.hasDrinkSocket = true;
    return fb;
  }
}

// ---------- Fallback Cozy Pub Interior (until @blender exports bar_interior.glb) ----------
function buildFallbackBarInterior(layout) {
  const group = new THREE.Group();
  const { minX, maxX, minZ, maxZ, ceilingY } = layout.room;
  const W = maxX - minX;
  const D = maxZ - minZ;

  const floorMat = new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.72, metalness: 0.05 });
  const woodWallMat = new THREE.MeshStandardMaterial({ color: '#462917', roughness: 0.76 });
  const upperWallMat = new THREE.MeshStandardMaterial({ color: '#2b2019', roughness: 0.9 });
  const barTopMat = new THREE.MeshStandardMaterial({ color: '#2d1a0f', roughness: 0.34, metalness: 0.12 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#d8a64d', metalness: 0.85, roughness: 0.25 });
  const brickMat = new THREE.MeshStandardMaterial({ color: '#8b4e38', roughness: 0.88 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: '#5c1f29', roughness: 0.65 });
  const pineMat = new THREE.MeshStandardMaterial({ color: '#c8a66e', roughness: 0.74 });

  // Floor & Ceiling
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: '#1b1410', roughness: 0.95 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = ceilingY;
  group.add(ceiling);

  // Walls
  const addWall = (w, x, z, rotY, isEast = false) => {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 1.35, 0.2), woodWallMat);
    lower.position.set(x, 0.675, z);
    lower.rotation.y = rotY;
    lower.receiveShadow = true;
    group.add(lower);

    if (isEast) {
      // Twilight blue windows on East wall (+X)
      const winGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(w - 1.2, 2.0),
        new THREE.MeshBasicMaterial({ color: '#164b8a' })
      );
      winGlass.position.set(x - 0.05, 2.45, z);
      winGlass.rotation.y = -Math.PI / 2;
      group.add(winGlass);
    } else {
      const upper = new THREE.Mesh(new THREE.BoxGeometry(w, ceilingY - 1.35, 0.2), upperWallMat);
      upper.position.set(x, 1.35 + (ceilingY - 1.35) / 2, z);
      upper.rotation.y = rotY;
      upper.receiveShadow = true;
      group.add(upper);
    }
  };
  addWall(W, 0, minZ - 0.1, 0);
  addWall(W, 0, maxZ + 0.1, 0);
  addWall(D, minX - 0.1, 0, Math.PI / 2);
  addWall(D, maxX + 0.1, 0, Math.PI / 2, true);

  // Bar Counter
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.02, 0.9), woodWallMat);
  barBase.position.set(-0.5, 0.51, -2.875);
  barBase.castShadow = true;
  barBase.receiveShadow = true;
  group.add(barBase);
  const barTop = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.08, 1.04), barTopMat);
  barTop.position.set(-0.5, 1.06, -2.875);
  barTop.castShadow = true;
  barTop.receiveShadow = true;
  group.add(barTop);

  // Brass Footrail
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 8.2, 10), brassMat);
  rail.rotation.z = Math.PI / 2;
  rail.position.set(-0.5, 0.2, -2.3);
  group.add(rail);

  // Beer tap towers
  for (let i = 0; i < 4; i++) {
    const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.42, 10), brassMat);
    tap.position.set(-2.2 + i * 1.1, 1.29, -2.95);
    group.add(tap);
  }

  // Backbar shelf + bottles
  const backbar = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.3, 0.5), woodWallMat);
  backbar.position.set(-0.5, 1.15, -5.25);
  group.add(backbar);

  const bottleColors = ['#d9822b', '#2f9e44', '#c92a2a', '#e9c46a'];
  for (let i = 0; i < 16; i++) {
    const b = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.05, 0.28, 8),
      new THREE.MeshStandardMaterial({
        color: bottleColors[i % bottleColors.length],
        emissive: bottleColors[i % bottleColors.length],
        emissiveIntensity: 0.45,
        roughness: 0.2,
      })
    );
    b.position.set(-3.9 + i * 0.45, 1.9 + (i % 2) * 0.45, -5.0);
    group.add(b);
  }

  // Brick Pillar + TV
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.68, ceilingY, 0.68), brickMat);
  pillar.position.set(3.8, ceilingY / 2, 0.0);
  pillar.castShadow = true;
  pillar.receiveShadow = true;
  group.add(pillar);

  const tv = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.52, 0.06),
    new THREE.MeshStandardMaterial({ color: '#1b3556', emissive: '#3588e8', emissiveIntensity: 0.85 })
  );
  tv.position.set(3.42, 2.35, 0.0);
  tv.rotation.y = -Math.PI / 2;
  group.add(tv);

  // West Booths & Hero Flight Table at z=1.8
  [-0.5, 1.8, 4.0].forEach((bz, idx) => {
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.78, 0.88), barTopMat);
    table.position.set(-5.7, 0.39, bz);
    table.castShadow = true;
    table.receiveShadow = true;
    group.add(table);

    [-0.65, 0.65].forEach((oz) => {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.48, 0.46), leatherMat);
      bench.position.set(-5.75, 0.24, bz + oz);
      bench.castShadow = true;
      group.add(bench);
    });

    if (idx === 1) {
      // Hero pale-pine tasting flight board + 4 glasses
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.34), pineMat);
      board.position.set(-5.45, 0.8, bz);
      group.add(board);
      const cols = ['#2c1208', '#b95516', '#e2b53b', '#f1c944'];
      const offs = [[-0.12, -0.09], [0.12, -0.09], [-0.12, 0.09], [0.12, 0.09]];
      offs.forEach(([ox, oz], gi) => {
        const g = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.032, 0.13, 10),
          new THREE.MeshStandardMaterial({ color: cols[gi], roughness: 0.2, metalness: 0.05 })
        );
        g.position.set(-5.45 + ox, 0.88, bz + oz);
        group.add(g);
      });
    }
  });

  // High-top tables
  [[1.8, 1.6], [4.2, 2.8], [4.8, -2.6]].forEach(([hx, hz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.25, 1.0, 12), brassMat);
    leg.position.set(hx, 0.5, hz);
    group.add(leg);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.06, 18), barTopMat);
    top.position.set(hx, 1.03, hz);
    top.castShadow = true;
    top.receiveShadow = true;
    group.add(top);
  });

  // Jukebox
  const jukebox = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 1.55, 0.68),
    new THREE.MeshStandardMaterial({ color: '#45231b', emissive: '#ff8a26', emissiveIntensity: 0.25 })
  );
  jukebox.position.set(5.8, 0.78, -4.3);
  jukebox.rotation.y = -Math.PI * 0.25;
  jukebox.castShadow = true;
  group.add(jukebox);

  // Pendant lamps
  layout.lights.forEach((l) => {
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.26, 0.22, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: '#241f1a', side: THREE.DoubleSide, metalness: 0.6, roughness: 0.4 })
    );
    shade.position.set(l.pos[0], l.pos[1] + 0.14, l.pos[2]);
    group.add(shade);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ffe1a1' })
    );
    bulb.position.set(l.pos[0], l.pos[1] + 0.04, l.pos[2]);
    group.add(bulb);
  });

  // Entrance door panel
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 2.25, 0.12),
    new THREE.MeshStandardMaterial({ color: '#331d11', roughness: 0.6 })
  );
  door.position.set(-0.2, 1.125, 5.45);
  group.add(door);

  return group;
}

export async function loadBarInterior(layout, onProgress) {
  try {
    const gltf = await loadGLTF('./models/bar_interior.glb', onProgress);
    const root = gltf.scene;
    enableShadows(root, true, true);
    console.info('[assets] Loaded bar_interior.glb');
    return { root, isFallback: false };
  } catch (err) {
    console.warn('[assets] Failed loading bar_interior.glb, using fallback:', err);
    return { root: buildFallbackBarInterior(layout), isFallback: true };
  }
}

// ---------- Beer Glass Props Cache & Hand Attachment ----------
const beerCache = new Map();

export async function preloadBeerModels(menu, onProgress) {
  const entries = [];
  const seen = new Set();
  for (const b of menu || []) {
    if (!b?.model || seen.has(b.model)) continue;
    seen.add(b.model);
    entries.push(b);
  }
  await Promise.all(
    entries.map(async (b) => {
      if (beerCache.has(b.model)) {
        onProgress?.({ id: b.id, model: b.model, loaded: 1, total: 1, lengthComputable: true, done: true });
        return;
      }
      try {
        const gltf = await loadGLTF(
          b.model,
          typeof onProgress === 'function'
            ? (p) => onProgress({ id: b.id, model: b.model, ...p, done: false })
            : undefined
        );
        beerCache.set(b.model, gltf.scene);
      } catch {
        // Graceful fallback handled in createBeerInstance
      } finally {
        onProgress?.({ id: b.id, model: b.model, loaded: 1, total: 1, lengthComputable: true, done: true });
      }
    })
  );
}

function buildFallbackBeerMesh(beer) {
  const g = new THREE.Group();
  const isFlight = beer.id === 'flight';
  if (isFlight) {
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.02, 0.2),
      new THREE.MeshStandardMaterial({ color: '#c8a66e', roughness: 0.72 })
    );
    g.add(board);
    const colors = ['#2c1208', '#b95516', '#e2b53b', '#f1c944'];
    const liquidGroup = new THREE.Group();
    liquidGroup.name = 'LiquidMesh';
    [-0.1, -0.035, 0.035, 0.1].forEach((ox, idx) => {
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.022, 0.09, 10),
        new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.34, roughness: 0.08 })
      );
      glass.position.set(ox, 0.055, 0);
      g.add(glass);

      const liq = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.019, 0.068, 10),
        new THREE.MeshStandardMaterial({ color: colors[idx], roughness: 0.18 })
      );
      liq.position.set(ox, 0.044, 0);
      liquidGroup.add(liq);
    });
    g.add(liquidGroup);
    return g;
  }

  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.038, 0.155, 14),
    new THREE.MeshPhysicalMaterial({ color: '#eef7ff', transparent: true, opacity: 0.32, roughness: 0.08 })
  );
  glass.position.y = 0.078;
  g.add(glass);

  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.034, 0.12, 14),
    new THREE.MeshStandardMaterial({ color: beer.liquidColor, roughness: 0.16, metalness: 0.04 })
  );
  liquid.name = 'LiquidMesh';
  liquid.position.y = 0.068;
  g.add(liquid);

  const foam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.044, 0.024, 14),
    new THREE.MeshStandardMaterial({ color: beer.foamColor, roughness: 0.85 })
  );
  foam.name = 'FoamMesh';
  foam.position.y = 0.132;
  g.add(foam);

  return g;
}

// ---------- Shared Procedural Wine Glass ----------
const WINE_GLASS_HEIGHT = 0.2;
const WINE_BOWL_BASE_Y = 0.088;
const WINE_FULL_DEPTH = 0.066;
// Inner bowl radius by height above the bowl base.
const WINE_BOWL_PROFILE = [
  [0, 0.004],
  [0.006, 0.02],
  [0.016, 0.032],
  [0.032, 0.04],
  [0.05, 0.0415],
  [0.075, 0.038],
  [0.112, 0.031],
];
let wineGlassParts = null;
const wineFillGeometries = new Map();
const wineLiquidMaterials = new Map();

function wineBowlRadius(h) {
  for (let i = 1; i < WINE_BOWL_PROFILE.length; i++) {
    const [h1, r1] = WINE_BOWL_PROFILE[i];
    const [h0, r0] = WINE_BOWL_PROFILE[i - 1];
    if (h <= h1) return r0 + ((r1 - r0) * (h - h0)) / (h1 - h0);
  }
  return WINE_BOWL_PROFILE[WINE_BOWL_PROFILE.length - 1][1];
}

// A y-scaled liquid mesh would poke through the curved bowl, so each fill level gets its own
// lathe cut from the bowl profile. Levels are bounded by the menu's sip counts, hence the cache.
function getWineFillGeometry(ratio) {
  const key = ratio.toFixed(3);
  let geo = wineFillGeometries.get(key);
  if (!geo) {
    const depth = WINE_FULL_DEPTH * ratio;
    const inset = 0.94;
    const pts = [new THREE.Vector2(0, 0)];
    for (const [h, r] of WINE_BOWL_PROFILE) {
      if (h < depth) pts.push(new THREE.Vector2(r * inset, h));
    }
    pts.push(new THREE.Vector2(wineBowlRadius(depth) * inset, depth), new THREE.Vector2(0, depth));
    geo = new THREE.LatheGeometry(pts, 24);
    wineFillGeometries.set(key, geo);
  }
  return geo;
}

function getWineGlassParts() {
  if (wineGlassParts) return wineGlassParts;
  const bowl = new THREE.LatheGeometry(
    WINE_BOWL_PROFILE.map(([h, r]) => new THREE.Vector2(r, WINE_BOWL_BASE_Y + h)),
    28
  );
  const stem = new THREE.LatheGeometry(
    [
      [0, 0],
      [0.034, 0],
      [0.034, 0.003],
      [0.012, 0.007],
      [0.0042, 0.016],
      [0.0036, 0.05],
      [0.005, WINE_BOWL_BASE_Y],
      [0, WINE_BOWL_BASE_Y + 0.002],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    20
  );
  const rim = new THREE.TorusGeometry(WINE_BOWL_PROFILE[WINE_BOWL_PROFILE.length - 1][1], 0.0011, 6, 28);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, WINE_GLASS_HEIGHT, 0);
  wineGlassParts = {
    bowl,
    stem,
    rim,
    bowlMat: new THREE.MeshPhysicalMaterial({
      color: '#f4f8ff',
      transparent: true,
      opacity: 0.17,
      roughness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    stemMat: new THREE.MeshPhysicalMaterial({ color: '#e6eef8', transparent: true, opacity: 0.62, roughness: 0.06 }),
  };
  return wineGlassParts;
}

function createWineInstance(wine) {
  const parts = getWineGlassParts();
  const root = new THREE.Group();
  root.name = 'WineGlass';
  // The Golden Pint Mug trim is sized for straight-sided pints.
  root.userData.skipGoldenMug = true;

  let liquidMat = wineLiquidMaterials.get(wine.liquidColor);
  if (!liquidMat) {
    liquidMat = new THREE.MeshStandardMaterial({
      color: wine.liquidColor,
      emissive: wine.liquidColor,
      emissiveIntensity: 0.12,
      roughness: 0.4,
      envMapIntensity: 0.4,
    });
    wineLiquidMaterials.set(wine.liquidColor, liquidMat);
  }
  const liquid = new THREE.Mesh(getWineFillGeometry(1), liquidMat);
  liquid.name = 'LiquidMesh';
  liquid.position.y = WINE_BOWL_BASE_Y;

  root.add(
    liquid,
    new THREE.Mesh(parts.stem, parts.stemMat),
    new THREE.Mesh(parts.bowl, parts.bowlMat),
    new THREE.Mesh(parts.rim, parts.stemMat)
  );
  root.scale.setScalar(wine.glassScale ?? 1);
  enableShadows(root, true, false);

  return {
    mesh: root,
    setFillRatio(ratio) {
      liquid.geometry = getWineFillGeometry(THREE.MathUtils.clamp(ratio, 0.04, 1));
    },
  };
}

export async function createBeerInstance(beer) {
  if (beer.isWine) return createWineInstance(beer);
  let baseObj = null;
  if (beer.model) {
    if (beerCache.has(beer.model)) {
      baseObj = beerCache.get(beer.model).clone(true);
    } else {
      try {
        const gltf = await loadGLTF(beer.model);
        beerCache.set(beer.model, gltf.scene);
        baseObj = gltf.scene.clone(true);
      } catch {
        baseObj = null;
      }
    }
  }
  if (!baseObj) {
    baseObj = buildFallbackBeerMesh(beer);
  }

  // Normalize held glass size cleanly (around 0.18m tall for pints, 0.32m wide for flight)
  baseObj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(baseObj);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (beer.id === 'flight') {
    const targetW = 0.34;
    const s = size.x > 0.01 ? targetW / Math.max(size.x, size.z) : 1.0;
    baseObj.scale.multiplyScalar(s);
  } else {
    const targetH = 0.18;
    const s = size.y > 0.01 ? targetH / size.y : 1.0;
    baseObj.scale.multiplyScalar(s);
  }

  // Find liquid & foam meshes so each sip visually drains the glass!
  const liquids = [];
  const foams = [];
  baseObj.traverse((obj) => {
    if (!obj.isMesh && !obj.isGroup) return;
    const n = (obj.name || '').toLowerCase();
    if (n.includes('foam') || n.includes('head')) {
      foams.push({ obj, baseY: obj.position.y, baseScaleY: obj.scale.y || 1 });
    } else if (
      n.includes('liquid') ||
      n.includes('fluid') ||
      n.includes('beer_fill') ||
      n.includes('fill') ||
      ((n.includes('stout') || n.includes('amber') || n.includes('wheat') || n.includes('lager')) &&
        !n.includes('glass') &&
        !n.includes('board') &&
        !n.includes('coaster') &&
        !n.includes('cup'))
    ) {
      if (obj.isMesh || n === 'liquidmesh') {
        liquids.push({ obj, baseY: obj.position.y, baseScaleY: obj.scale.y || 1 });
      }
    }
  });

  enableShadows(baseObj, true, false);

  return {
    mesh: baseObj,
    setFillRatio(ratio) {
      const r = THREE.MathUtils.clamp(ratio, 0.04, 1.0);
      for (const l of liquids) {
        l.obj.scale.y = l.baseScaleY * r;
        l.obj.position.y = l.baseY * (0.28 + 0.72 * r);
      }
      for (const f of foams) {
        f.obj.visible = ratio > 0.06;
        f.obj.position.y = f.baseY * (0.28 + 0.72 * r);
      }
    },
  };
}

// ---------- Atmospheric Scene Extras (Dust Motes, Twilight Window Glow, TV Flicker) ----------
function createEastWindowRain(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.15, 1.35);

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const geo = new THREE.PlaneGeometry(EAST_WINDOW_RAIN.width, EAST_WINDOW_RAIN.height);
  const group = new THREE.Group();
  group.name = 'EastWindowRain';
  for (const z of EAST_WINDOW_RAIN.centersZ) {
    const pane = new THREE.Mesh(geo, mat);
    pane.position.set(EAST_WINDOW_RAIN.x, EAST_WINDOW_RAIN.y, z);
    pane.rotation.y = -Math.PI / 2;
    pane.renderOrder = 2;
    group.add(pane);
  }
  scene.add(group);

  const drops = [];
  for (let i = 0; i < 42; i++) {
    drops.push({
      x: Math.random() * 128,
      y: Math.random() * 256,
      r: 1.1 + Math.random() * 2.4,
      vy: 18 + Math.random() * 36,
      vx: -4 + Math.random() * 3,
    });
  }

  function paint(t) {
    ctx.clearRect(0, 0, 128, 256);
    ctx.fillStyle = 'rgba(150, 196, 228, 0.16)';
    ctx.fillRect(0, 0, 128, 256);
    ctx.strokeStyle = 'rgba(232, 244, 255, 0.88)';
    ctx.lineWidth = 2.1;
    for (let i = 0; i < 22; i++) {
      const x = ((i * 13 + t * 11) % 128);
      const y = ((t * 86 + i * 31) % 290) - 24;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 5.5, y + 36 + (i % 5) * 5);
      ctx.stroke();
    }
    for (const d of drops) {
      d.y += d.vy * 0.016;
      d.x += d.vx * 0.016;
      if (d.y > 260) {
        d.y = -6;
        d.x = Math.random() * 128;
      }
      ctx.beginPath();
      ctx.fillStyle = 'rgba(236, 246, 255, 0.92)';
      ctx.ellipse(d.x, d.y, d.r * 0.7, d.r * 1.25, 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    tex.needsUpdate = true;
  }

  return {
    group,
    update(t, rainIntensity) {
      const rain = Math.max(0, Math.min(1, Number(rainIntensity) || 0));
      mat.opacity = rain * 0.92;
      group.visible = rain > 0.02;
      if (rain > 0.02) paint(t);
    },
  };
}

export function buildAtmosphere(scene, layout, barRoot = null) {
  // Floating warm dust motes under pendant lamps
  const count = 140;
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 12.6;
    positions[i * 3 + 1] = 0.6 + Math.random() * 2.9;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 9.8;
    speeds[i] = 0.15 + Math.random() * 0.35;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const moteCanvas = document.createElement('canvas');
  moteCanvas.width = 32;
  moteCanvas.height = 32;
  const mctx = moteCanvas.getContext('2d');
  const mg = mctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  mg.addColorStop(0, 'rgba(255, 232, 178, 1)');
  mg.addColorStop(0.45, 'rgba(255, 206, 128, 0.55)');
  mg.addColorStop(1, 'rgba(255, 190, 96, 0)');
  mctx.fillStyle = mg;
  mctx.fillRect(0, 0, 32, 32);
  const moteTex = new THREE.CanvasTexture(moteCanvas);
  const dustMat = new THREE.PointsMaterial({
    map: moteTex,
    color: '#ffd996',
    size: 0.055,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  // Warm ambient + twilight sky fill
  const hemi = new THREE.HemisphereLight('#ffd59a', '#243a5c', 0.92);
  scene.add(hemi);

  // Twilight blue light streaming in from East windows (+X)
  const twilightDir = new THREE.DirectionalLight('#6da8ff', 1.45);
  twilightDir.position.set(11.5, 4.6, 1.5);
  twilightDir.target.position.set(-1.5, 0.8, 0.2);
  twilightDir.castShadow = true;
  twilightDir.shadow.mapSize.set(1024, 1024);
  twilightDir.shadow.camera.near = 1;
  twilightDir.shadow.camera.far = 26;
  twilightDir.shadow.camera.left = -8;
  twilightDir.shadow.camera.right = 8;
  twilightDir.shadow.camera.top = 7;
  twilightDir.shadow.camera.bottom = -7;
  twilightDir.shadow.bias = -0.0005;
  scene.add(twilightDir, twilightDir.target);

  // Subtle warm key light from bar center so avatars always read crisply
  const warmKey = new THREE.DirectionalLight('#ffc980', 0.84);
  warmKey.position.set(-3.0, 5.2, -1.0);
  scene.add(warmKey);

  // Cool Batumi rim light behind the bar/south-west to separate dark outfits from wood panels
  const rimLight = new THREE.DirectionalLight('#86baff', 0.62);
  rimLight.position.set(4.5, 3.4, -6.5);
  scene.add(rimLight);

  // Key pendant point lights (picked evenly so WebGL stays silky smooth everywhere)
  const sortedLights = [...layout.lights].sort((a, b) => (b.intensity || 0) - (a.intensity || 0));
  const picked = sortedLights.slice(0, 6);
  const pendantLights = [];
  picked.forEach((l) => {
    const intensity = l.intensity > 2.5 ? l.intensity * 1.85 : l.intensity * 5.2;
    const pt = new THREE.PointLight(l.color, intensity, 10.5, 1.7);
    pt.position.set(l.pos[0], l.pos[1] - 0.14, l.pos[2]);
    scene.add(pt);
    pendantLights.push({ light: pt, baseIntensity: intensity });
  });

  // Collect East window / skyline panel materials so they tint smoothly across the night cycle
  const windowMats = [];
  const seenWindowMats = new Set();
  if (barRoot && typeof barRoot.traverse === 'function') {
    barRoot.traverse((obj) => {
      if (!obj || !obj.isMesh || !obj.material) return;
      const objMatch = /batumi.*skyline|window_twilight/i.test(obj.name || '');
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || seenWindowMats.has(m)) continue;
        if (objMatch || /mat_batumi_window|mat_twilight_window/i.test(m.name || '')) {
          seenWindowMats.add(m);
          windowMats.push(m);
        }
      }
    });
  }

  // Cool twilight blue rim glow at east windows
  const wLight = new THREE.PointLight('#4c9aff', 6.5, 10.5, 1.5);
  wLight.position.set(6.35, 2.25, 0.2);
  scene.add(wLight);

  const windowRain = createEastWindowRain(scene);

  // Animated TV screen glow near brick pillar
  const tvLight = new THREE.PointLight('#55a8ff', 3.4, 5.5, 1.8);
  tvLight.position.set(3.05, 2.35, 0.0);
  scene.add(tvLight);

  // Jukebox beat-pulse glow light
  const jukeboxLight = new THREE.PointLight('#ff8f32', 4.0, 5.0, 1.7);
  jukeboxLight.position.set(5.2, 1.35, -3.7);
  scene.add(jukeboxLight);

  return {
    update(t, beatEnergy, trackIndex, atmState = null) {
      // Gentle dust float
      const posAttr = dustGeo.getAttribute('position');
      for (let i = 0; i < count; i++) {
        let y = posAttr.getY(i) + speeds[i] * 0.006;
        if (y > 3.55) y = 0.65;
        const x = posAttr.getX(i) + Math.sin(t * 0.4 + i) * 0.0016;
        posAttr.setXY(i, x, y);
      }
      posAttr.needsUpdate = true;

      if (atmState) {
        hemi.color.set(atmState.hemiSkyHex);
        hemi.groundColor.set(atmState.hemiGroundHex);
        hemi.intensity = atmState.hemiIntensity;

        twilightDir.color.set(atmState.twilightColorHex);
        twilightDir.intensity = atmState.twilightIntensity;

        warmKey.intensity = atmState.warmKeyIntensity;

        const pf = atmState.pendantFactor;
        for (const p of pendantLights) {
          p.light.intensity = p.baseIntensity * pf;
        }

        wLight.color.set(atmState.windowTintHex);
        wLight.intensity = 5.2 * (atmState.windowEmissiveIntensity / 1.55);

        for (const wm of windowMats) {
          if (wm.color?.set) wm.color.set(atmState.windowTintHex);
          if (wm.emissive?.set) wm.emissive.set(atmState.windowTintHex);
          if ('emissiveIntensity' in wm) wm.emissiveIntensity = atmState.windowEmissiveIntensity;
        }

        if (scene.background?.set) scene.background.set(atmState.bgHex);
        if (scene.fog?.color?.set) scene.fog.color.set(atmState.fogHex);
      }

      windowRain.update(t, atmState?.rainIntensity || 0);

      // Subtle TV broadcast flicker (warmer flash on live match goal!)
      const matchGoalPulse = atmState?.match?.goalFlash ? (1.4 + Math.sin(t * 14.0) * 0.6) : 0;
      tvLight.intensity = 2.6 + Math.sin(t * 9.5) * 0.35 + Math.cos(t * 21.0) * 0.25 + matchGoalPulse;
      if (atmState?.match?.goalFlash) {
        tvLight.color.setHex(atmState.match.lastBeatKind === 'opponent_goal' ? 0xff5a5a : 0xffd25a);
      } else {
        tvLight.color.setHex(0x55a8ff);
      }

      // Jukebox color pulse synced to track mood
      const trackColors = [0x6dff8e, 0xffa142, 0x45d6e0, 0xff4b4b];
      jukeboxLight.color.setHex(trackColors[trackIndex] || 0xffa142);
      jukeboxLight.intensity = 3.2 + beatEnergy * 4.5;
    },
  };
}
