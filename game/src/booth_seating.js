import * as THREE from 'three';

// Exact geometry extracted from game/public/models/bar_interior.glb (Three.js Y-up):
// - BackSeat cushions: x in [-6.89, -6.33], top y = 0.52m; BackRest front face: x = -6.75m
// - SideSeat cushions: x in [-6.45, -5.11], top y = 0.52m; depth = 0.46m; SideRest thickness = 0.11m
// - Tables: x in [-6.23, -5.07], y in [0.71, 0.76], width along Z = 0.96m (half = 0.48m)
// - Booth dividers sit at z = -1.65, 0.65, 2.95, 5.05 with posts at x = -4.92 (max x = -4.85)
// - HeroTableFlight_Root: (-5.42, 0.76, 1.80), HeroTableStout: (-5.38, 0.76, 1.52)
// - Player GLB rests with Hips at y = 0.90m, Pelvis min y = 0.81m, Shoes min y = 0.016m;
//   GLB model faces +Z locally (modelOffset = Math.PI -> sim yaw=0 faces -Z, yaw=-PI/2 faces +X).

const CUSHION_TOP_Y = 0.52;
const MARKER_Y = 0.014;
const HIPS_WORLD_Y = 0.60; // Pelvis min (-0.09m) kisses cushion top (0.52m) with 1cm vinyl give
const FALLBACK_HIPS_WORLD_Y = 0.62;

const BONE_NAMES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'Thigh.L',
  'Shin.L',
  'Foot.L',
  'Thigh.R',
  'Shin.R',
  'Foot.R',
  'UpperArm.L',
  'LowerArm.L',
  'Hand.L',
  'UpperArm.R',
  'LowerArm.R',
  'Hand.R',
];

const DEFAULT_BOOTHS = {
  booth_0: { minX: -6.93, maxX: -5.07, minZ: -1.59, maxZ: 0.59, centerZ: -0.5 },
  booth_1: { minX: -6.93, maxX: -5.07, minZ: 0.71, maxZ: 2.89, centerZ: 1.8 },
  booth_2: { minX: -6.93, maxX: -5.07, minZ: 3.01, maxZ: 4.99, centerZ: 4.0 },
};

const _restPoseCache = new WeakMap();
const _tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _tmpQuat = new THREE.Quaternion();

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function readXZ(pos) {
  if (!pos) return null;
  if (Array.isArray(pos) && pos.length >= 3) {
    return Number.isFinite(pos[0]) && Number.isFinite(pos[2]) ? { x: pos[0], z: pos[2] } : null;
  }
  if (typeof pos === 'object' && Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
    return { x: pos.x, z: pos.z };
  }
  return null;
}

function resolveBoothBounds(layout, boothId) {
  const def = DEFAULT_BOOTHS[boothId];
  const cols = layout?.colliders;
  if (!Array.isArray(cols)) return def;

  const c = cols.find((item) => item && item.id === boothId);
  if (!c) return def;

  const minX = Number.isFinite(c.minX) ? c.minX : Array.isArray(c.min) ? c.min[0] : def.minX;
  const maxX = Number.isFinite(c.maxX) ? c.maxX : Array.isArray(c.max) ? c.max[0] : def.maxX;
  const minZ = Number.isFinite(c.minZ)
    ? c.minZ
    : Array.isArray(c.min)
      ? (c.min.length === 2 ? c.min[1] : c.min[2])
      : def.minZ;
  const maxZ = Number.isFinite(c.maxZ)
    ? c.maxZ
    : Array.isArray(c.max)
      ? (c.max.length === 2 ? c.max[1] : c.max[2])
      : def.maxZ;

  return {
    minX,
    maxX,
    minZ,
    maxZ,
    centerZ: (minZ + maxZ) * 0.5,
  };
}

function createSeats(layout) {
  const b0 = resolveBoothBounds(layout, 'booth_0');
  const b1 = resolveBoothBounds(layout, 'booth_1');
  const b2 = resolveBoothBounds(layout, 'booth_2');

  const backX = (b) => b.minX + 0.35; // -6.93 + 0.35 = -6.58
  const standX = (b) => b.maxX + 0.52; // -5.07 + 0.52 = -4.55
  const markerX = (b) => b.maxX + 0.43; // -5.07 + 0.43 = -4.64

  return [
    {
      id: 'booth_0_back',
      label: 'Sit in Booth #1',
      boothId: 'booth_0',
      isHeroPhoto: false,
      pos: [backX(b0), CUSHION_TOP_Y, b0.centerZ],
      yaw: -Math.PI * 0.5, // facing +X into the room
      standPos: [standX(b0), 0.0, b0.centerZ],
      interactPos: [markerX(b0), MARKER_Y, b0.centerZ],
      radius: 1.45,
      camera: {
        pos: [b0.maxX + 0.49, 1.24, b0.centerZ - 0.14],
        lookAt: [backX(b0) + 0.23, 1.0, b0.centerZ],
      },
    },
    {
      id: 'booth_1_hero',
      label: 'Sit in Hero Booth #2 (Photo Seat)',
      boothId: 'booth_1',
      isHeroPhoto: true,
      pos: [backX(b1), CUSHION_TOP_Y, b1.centerZ],
      yaw: -Math.PI * 0.5, // facing +X directly behind flight board & "ПИНТА ТЕМНОЕ" coaster
      standPos: [standX(b1), 0.0, b1.centerZ],
      interactPos: [markerX(b1), MARKER_Y, b1.centerZ],
      radius: 1.55,
      // Framed cleanly ahead of Alexey (x=-4.4), showing tasting flight + stout in lower foreground
      // and Valeko's smiling face + pale-yellow "MIRROR" hoodie dead center.
      camera: {
        pos: [b1.maxX + 0.49, 1.24, b1.centerZ - 0.14],
        lookAt: [backX(b1) + 0.23, 1.0, b1.centerZ],
      },
    },
    {
      id: 'booth_1_side',
      label: 'Sit in Booth #2 (Side Seat)',
      boothId: 'booth_1',
      isHeroPhoto: false,
      pos: [b1.minX + 1.37, CUSHION_TOP_Y, b1.maxZ - 0.25], // [-5.56, 0.52, 2.64]
      yaw: 0.0, // facing -Z across the table toward the tasting flight & main bar
      standPos: [standX(b1), 0.0, b1.centerZ + 0.68],
      interactPos: [markerX(b1), MARKER_Y, b1.centerZ + 0.66],
      radius: 1.25,
      // Positioned clear of north backrest (z=0.795) looking past the tasting flight at Valeko.
      camera: {
        pos: [b1.maxX - 0.18, 1.32, b1.minZ + 0.25],
        lookAt: [b1.minX + 1.35, 0.96, b1.maxZ - 0.41],
      },
    },
    {
      id: 'booth_2_back',
      label: 'Sit in Booth #3',
      boothId: 'booth_2',
      isHeroPhoto: false,
      pos: [backX(b2), CUSHION_TOP_Y, b2.centerZ],
      yaw: -Math.PI * 0.5, // facing +X into the room
      standPos: [standX(b2), 0.0, b2.centerZ],
      interactPos: [markerX(b2), MARKER_Y, b2.centerZ],
      radius: 1.45,
      camera: {
        pos: [b2.maxX + 0.49, 1.24, b2.centerZ - 0.14],
        lookAt: [backX(b2) + 0.23, 1.0, b2.centerZ],
      },
    },
  ];
}

function getOrCaptureRestPose(player) {
  let cached = _restPoseCache.get(player);
  if (cached) return cached;

  const bones = {};
  const root = player?.root;
  if (root && typeof root.getObjectByName === 'function') {
    for (const name of BONE_NAMES) {
      const b = root.getObjectByName(name);
      if (b) {
        bones[name] = {
          node: b,
          pos: b.position.clone(),
          quat: b.quaternion.clone(),
        };
      }
    }
  }

  let fallback = null;
  if (player?.isFallback && player.parts) {
    const { body, leftLeg, rightLeg, leftArm, rightArm, headGroup } = player.parts;
    fallback = {
      bodyY: body ? body.position.y : 0,
      bodyRotX: body ? body.rotation.x : 0,
      bodyRotZ: body ? body.rotation.z : 0,
      leftLegX: leftLeg ? leftLeg.rotation.x : 0,
      rightLegX: rightLeg ? rightLeg.rotation.x : 0,
      leftArmX: leftArm ? leftArm.rotation.x : 0,
      leftArmZ: leftArm ? leftArm.rotation.z : 0,
      rightArmX: rightArm ? rightArm.rotation.x : 0,
      rightArmZ: rightArm ? rightArm.rotation.z : 0,
      headX: headGroup ? headGroup.rotation.x : 0,
      headY: headGroup ? headGroup.rotation.y : 0,
      headZ: headGroup ? headGroup.rotation.z : 0,
    };
  }

  cached = {
    bones,
    hasBones: Object.keys(bones).length > 0,
    fallback,
    rootRotX: root ? root.rotation.x : 0,
    rootRotZ: root ? root.rotation.z : 0,
  };
  _restPoseCache.set(player, cached);
  return cached;
}

function applyBoneOffset(entry, rx, ry, rz) {
  _tmpEuler.set(rx, ry, rz, 'XYZ');
  _tmpQuat.setFromEuler(_tmpEuler);
  entry.node.quaternion.copy(entry.quat).multiply(_tmpQuat);
}

function applySeatedPoseImpl(player, seat, drinkAlpha = 0, t = 0) {
  if (!player || !player.root || !seat) return;

  const rest = getOrCaptureRestPose(player);
  const k = clamp01(drinkAlpha);
  const time = Number.isFinite(t) ? t : 0;
  const breath = Math.sin(time * 2.1);
  const look = Math.sin(time * 0.72);
  const armSway = Math.sin(time * 1.45) * 0.015;

  const [sx, sy, sz] = seat.pos;
  player.root.position.set(sx, sy, sz);
  player.root.rotation.x = 0;
  player.root.rotation.y = (seat.yaw ?? 0) + (player.modelOffset ?? 0);
  player.root.rotation.z = 0;

  if (rest.hasBones) {
    // Reset all cached bones to rest first so animation never accumulates drift.
    for (const key of BONE_NAMES) {
      const entry = rest.bones[key];
      if (!entry) continue;
      entry.node.position.copy(entry.pos);
      entry.node.quaternion.copy(entry.quat);
    }

    const hips = rest.bones.Hips;
    if (hips) {
      // Lower Hips so world Y matches the seat. Booth cushions use 0.60m;
      // bar stools pass a higher hipsY so Valeko clears the 0.74m cushion.
      const hipsY = Number.isFinite(seat.hipsY) ? seat.hipsY : HIPS_WORLD_Y;
      hips.node.position.y = hipsY - sy;
      applyBoneOffset(hips, 0.04, 0.0, 0.0);
    }

    if (rest.bones.Spine) {
      applyBoneOffset(rest.bones.Spine, 0.03 + breath * 0.012, 0.0, 0.0);
    }
    if (rest.bones.Chest) {
      applyBoneOffset(rest.bones.Chest, 0.02 + breath * 0.018 + k * 0.03, 0.0, look * 0.012);
    }
    if (rest.bones.Neck) {
      applyBoneOffset(rest.bones.Neck, -0.04 - k * 0.05, 0.0, 0.0);
    }
    if (rest.bones.Head) {
      // Verified on player.glb: negative rx tilts face UP toward raised beer glass.
      applyBoneOffset(
        rest.bones.Head,
        -0.04 - k * 0.22 + Math.sin(time * 1.1) * 0.018,
        0.0,
        look * 0.045 * (1 - k * 0.65)
      );
    }

    // Verified on player.glb: negative Thigh rx pitches legs FORWARD (+Z local -> toward table),
    // positive Shin rx drops calves STRAIGHT DOWN so shoe soles kiss y ~ 0.005m!
    if (rest.bones['Thigh.L']) applyBoneOffset(rest.bones['Thigh.L'], -1.28, 0.0, -0.08);
    if (rest.bones['Shin.L']) applyBoneOffset(rest.bones['Shin.L'], 1.24, 0.0, 0.0);
    if (rest.bones['Foot.L']) applyBoneOffset(rest.bones['Foot.L'], -0.02, 0.0, 0.0);

    if (rest.bones['Thigh.R']) applyBoneOffset(rest.bones['Thigh.R'], -1.28, 0.0, 0.08);
    if (rest.bones['Shin.R']) applyBoneOffset(rest.bones['Shin.R'], 1.24, 0.0, 0.0);
    if (rest.bones['Foot.R']) applyBoneOffset(rest.bones['Foot.R'], -0.02, 0.0, 0.0);

    // Left arm rests lightly toward the tabletop edge, framing the MIRROR hoodie logo clearly.
    if (rest.bones['UpperArm.L']) {
      applyBoneOffset(rest.bones['UpperArm.L'], -0.56 + armSway, 0.14, 0.16);
    }
    if (rest.bones['LowerArm.L']) {
      applyBoneOffset(rest.bones['LowerArm.L'], -0.88 - armSway * 0.5, -0.18, 0.0);
    }

    // Right arm rests over the table edge (drinkAlpha=0) and sweeps up to Valeko's lips (drinkAlpha=1).
    // Verified on player.glb: negative ry/rz moves right arm inward toward x=0; more negative rx lifts up.
    if (rest.bones['UpperArm.R']) {
      applyBoneOffset(
        rest.bones['UpperArm.R'],
        -0.56 - 1.06 * k - armSway * (1 - k),
        -0.02 - 0.06 * k,
        -0.02 - 0.04 * k
      );
    }
    if (rest.bones['LowerArm.R']) {
      applyBoneOffset(
        rest.bones['LowerArm.R'],
        -1.04 - 0.08 * k,
        -0.04 - 0.08 * k,
        -0.04 - 0.05 * k
      );
    }
    if (rest.bones['Hand.R']) {
      applyBoneOffset(rest.bones['Hand.R'], 0.14 * k, -0.35, -1.05);
    }
  } else if (player.isFallback && player.parts) {
    // Fallback avatar natively faces -Z (modelOffset = 0), hip pivot at y = 0.78m.
    // Right-hand rule on (0, -L, 0): POSITIVE rx swings limb FORWARD toward -Z!
    const { body, leftLeg, rightLeg, leftArm, rightArm, headGroup } = player.parts;
    if (body) {
      body.position.y = FALLBACK_HIPS_WORLD_Y - sy - 0.78;
      body.rotation.x = 0.05;
      body.rotation.z = look * 0.015;
    }
    if (leftLeg) leftLeg.rotation.x = 1.38;
    if (rightLeg) rightLeg.rotation.x = 1.38;
    if (leftArm) {
      leftArm.rotation.x = 0.92 + armSway;
      leftArm.rotation.z = -0.14;
    }
    if (rightArm) {
      rightArm.rotation.x = THREE.MathUtils.lerp(0.95 - armSway, 2.15, k);
      rightArm.rotation.z = THREE.MathUtils.lerp(0.14, 0.34, k);
    }
    if (headGroup) {
      headGroup.rotation.x = THREE.MathUtils.lerp(0.0, 0.26, k) + breath * 0.012;
      headGroup.rotation.y = look * 0.06 * (1 - k * 0.7);
      headGroup.rotation.z = 0;
    }
  }

  player.root.updateMatrixWorld?.(true);
}

function clearSeatedPoseImpl(player) {
  if (!player || !player.root) return;
  const cached = _restPoseCache.get(player);
  if (cached) {
    if (cached.hasBones) {
      for (const key of BONE_NAMES) {
        const entry = cached.bones[key];
        if (!entry) continue;
        entry.node.position.copy(entry.pos);
        entry.node.quaternion.copy(entry.quat);
      }
    }
    if (cached.fallback && player.parts) {
      const f = cached.fallback;
      const { body, leftLeg, rightLeg, leftArm, rightArm, headGroup } = player.parts;
      if (body) {
        body.position.y = f.bodyY;
        body.rotation.x = f.bodyRotX;
        body.rotation.z = f.bodyRotZ;
      }
      if (leftLeg) leftLeg.rotation.x = f.leftLegX;
      if (rightLeg) rightLeg.rotation.x = f.rightLegX;
      if (leftArm) {
        leftArm.rotation.x = f.leftArmX;
        leftArm.rotation.z = f.leftArmZ;
      }
      if (rightArm) {
        rightArm.rotation.x = f.rightArmX;
        rightArm.rotation.z = f.rightArmZ;
      }
      if (headGroup) {
        headGroup.rotation.x = f.headX;
        headGroup.rotation.y = f.headY;
        headGroup.rotation.z = f.headZ;
      }
    }
    player.root.rotation.x = cached.rootRotX;
    player.root.rotation.z = cached.rootRotZ;
  } else {
    player.root.rotation.x = 0;
    player.root.rotation.z = 0;
  }

  player.root.position.y = 0;
  player.root.updateMatrixWorld?.(true);
}

export function buildBoothSeating(scene, layout) {
  const seats = createSeats(layout);
  const seatMap = new Map(seats.map((s) => [s.id, s]));

  const interactables = seats.map((s) => ({
    id: `seat_${s.id}`,
    type: 'seat',
    seatId: s.id,
    label: s.label,
    pos: [...s.interactPos],
    radius: s.radius,
  }));

  const group = new THREE.Group();
  group.name = 'BoothSeatingMarkers';

  // Shared geometries for sleek brass/amber pulsing aisle rings
  const outerRingGeo = new THREE.RingGeometry(0.18, 0.235, 32);
  outerRingGeo.rotateX(-Math.PI * 0.5);

  const sideRingGeo = new THREE.RingGeometry(0.14, 0.185, 28);
  sideRingGeo.rotateX(-Math.PI * 0.5);

  const innerHaloGeo = new THREE.RingGeometry(0.11, 0.145, 28);
  innerHaloGeo.rotateX(-Math.PI * 0.5);

  const discGeo = new THREE.CircleGeometry(0.175, 28);
  discGeo.rotateX(-Math.PI * 0.5);

  const sideDiscGeo = new THREE.CircleGeometry(0.135, 24);
  sideDiscGeo.rotateX(-Math.PI * 0.5);

  const disposables = [outerRingGeo, sideRingGeo, innerHaloGeo, discGeo, sideDiscGeo];
  const markers = [];

  for (let i = 0; i < seats.length; i++) {
    const seat = seats[i];
    const isSide = seat.id === 'booth_1_side';
    const holder = new THREE.Group();
    holder.name = `SeatMarker_${seat.id}`;
    holder.position.set(seat.interactPos[0], MARKER_Y, seat.interactPos[2]);

    const color = seat.isHeroPhoto ? 0xffcb57 : 0xdca144;

    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ringMesh = new THREE.Mesh(isSide ? sideRingGeo : outerRingGeo, ringMat);
    holder.add(ringMesh);
    disposables.push(ringMat);

    const discMat = new THREE.MeshBasicMaterial({
      color: seat.isHeroPhoto ? 0xffa82c : 0xc88932,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const discMesh = new THREE.Mesh(isSide ? sideDiscGeo : discGeo, discMat);
    discMesh.position.y = -0.001;
    holder.add(discMesh);
    disposables.push(discMat);

    let haloMat = null;
    let haloMesh = null;
    if (seat.isHeroPhoto) {
      haloMat = new THREE.MeshBasicMaterial({
        color: 0xffe49e,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      haloMesh = new THREE.Mesh(innerHaloGeo, haloMat);
      haloMesh.position.y = 0.002;
      holder.add(haloMesh);
      disposables.push(haloMat);
    }

    holder.visible = false;
    group.add(holder);
    markers.push({
      seat,
      holder,
      ringMesh,
      ringMat,
      discMat,
      haloMesh,
      haloMat,
      phase: i * 1.15,
    });
  }

  if (scene && typeof scene.add === 'function') {
    scene.add(group);
  }

  function getSeat(seatId) {
    return seatMap.get(seatId) || null;
  }

  function update(t, playerPos, seatedSeatId = null) {
    const time = Number.isFinite(t) ? t : 0;
    const p = readXZ(playerPos);
    const hideAll = Boolean(seatedSeatId);

    for (const m of markers) {
      if (hideAll || !p) {
        m.holder.visible = false;
        m.ringMat.opacity = 0;
        m.discMat.opacity = 0;
        if (m.haloMat) m.haloMat.opacity = 0;
        continue;
      }

      const dist = Math.hypot(p.x - m.seat.interactPos[0], p.z - m.seat.interactPos[2]);
      if (dist > 6.5) {
        m.holder.visible = false;
        m.ringMat.opacity = 0;
        m.discMat.opacity = 0;
        if (m.haloMat) m.haloMat.opacity = 0;
        continue;
      }

      const proximity = THREE.MathUtils.clamp((6.0 - dist) / 3.6, 0, 1);
      const nearBoost = THREE.MathUtils.clamp((2.2 - dist) / 1.2, 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(time * (m.seat.isHeroPhoto ? 3.2 : 2.5) + m.phase);

      m.holder.visible = true;
      const scale = 0.94 + pulse * 0.08 + nearBoost * 0.07;
      m.ringMesh.scale.set(scale, 1, scale);

      const baseAlpha = m.seat.isHeroPhoto ? 0.52 : 0.34;
      m.ringMat.opacity = Math.min(0.92, proximity * (baseAlpha + pulse * 0.24 + nearBoost * 0.22));
      m.discMat.opacity = Math.min(0.32, proximity * (0.07 + pulse * 0.06 + nearBoost * 0.1));

      if (m.haloMesh && m.haloMat) {
        const hScale = 0.88 + pulse * 0.28;
        m.haloMesh.scale.set(hScale, 1, hScale);
        m.haloMat.opacity = Math.min(0.75, proximity * (0.28 + pulse * 0.25 + nearBoost * 0.2));
      }
    }
  }

  function dispose() {
    if (group.parent && typeof group.parent.remove === 'function') {
      group.parent.remove(group);
    }
    for (const d of disposables) {
      if (d && typeof d.dispose === 'function') {
        d.dispose();
      }
    }
  }

  return {
    group,
    seats,
    interactables,
    getSeat,
    applySeatedPose: applySeatedPoseImpl,
    clearSeatedPose: clearSeatedPoseImpl,
    update,
    dispose,
  };
}
