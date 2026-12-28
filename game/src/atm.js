import * as THREE from 'three';

// Northwest corner, left of the bar and west of the backbar.
export const ATM_START_BALANCE = 300;
export const ATM_WITHDRAWALS = [20, 50, 100];

export const ATM_WORLD = {
  x: -6.18,
  z: -5.18,
  yaw: 0, // faces +Z into the room
};

export const ATM_COLLIDER = {
  id: 'tbc_atm',
  type: 'box',
  minX: -6.52,
  maxX: -5.84,
  minZ: -5.42,
  maxZ: -4.94,
};

export const ATM_INTERACTABLE = {
  id: 'tbc_atm',
  type: 'atm',
  label: 'Use TBC Bank ATM',
  pos: [-6.18, 1.15, -4.72],
  radius: 1.75,
};

export function applyAtmWithdraw({ cash, bankBalance, amount }) {
  const value = Number(amount);
  if (!ATM_WITHDRAWALS.includes(value)) {
    return { ok: false, cash, bankBalance, reason: 'invalid' };
  }
  if (bankBalance < value) {
    return { ok: false, cash, bankBalance, reason: 'insufficient' };
  }
  return {
    ok: true,
    cash: cash + value,
    bankBalance: bankBalance - value,
    amount: value,
  };
}

function createAtmScreenTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  const grd = ctx.createLinearGradient(0, 0, 0, 192);
  grd.addColorStop(0, '#063a5c');
  grd.addColorStop(1, '#021824');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 256, 192);

  ctx.fillStyle = '#3ec6ff';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TBC', 128, 62);

  ctx.fillStyle = '#d7f4ff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('ბანკი • ATM', 128, 96);

  ctx.fillStyle = '#7dffa8';
  ctx.font = '16px sans-serif';
  ctx.fillText('INSERT CARD', 128, 138);
  ctx.fillStyle = '#9ad7ff';
  ctx.fillText('GEL • ₾', 128, 164);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createAtmFasciaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#00a3e0';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TBC BANK', 128, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildTbcAtm(scene) {
  const group = new THREE.Group();
  group.name = 'TbcBankAtm';
  group.position.set(ATM_WORLD.x, 0, ATM_WORLD.z);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#0b6f9c',
    roughness: 0.38,
    metalness: 0.42,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#10202a',
    roughness: 0.45,
    metalness: 0.35,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#c5d0d6',
    roughness: 0.28,
    metalness: 0.78,
  });
  const screenMat = new THREE.MeshStandardMaterial({
    map: createAtmScreenTexture(),
    emissive: '#1aa7e0',
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.1,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({
    map: createAtmFasciaTexture(),
    emissive: '#00a3e0',
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });
  const keyMat = new THREE.MeshStandardMaterial({
    color: '#d9e4ea',
    roughness: 0.35,
    metalness: 0.25,
  });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.10, 0.50), darkMat);
  plinth.position.set(0, 0.05, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.64, 1.48, 0.42), bodyMat);
  body.position.set(0, 0.84, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.16, 0.04), fasciaMat);
  fascia.position.set(0, 1.50, 0.22);
  group.add(fascia);

  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.30, 0.02), screenMat);
  screen.position.set(0, 1.18, 0.22);
  group.add(screen);

  const keypad = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.03), darkMat);
  keypad.position.set(0, 0.82, 0.22);
  group.add(keypad);

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const key = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.04, 0.02), keyMat);
      key.position.set(-0.08 + col * 0.08, 0.88 - row * 0.055, 0.24);
      group.add(key);
    }
  }

  const cardSlot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.03), metalMat);
  cardSlot.position.set(0.18, 1.00, 0.22);
  group.add(cardSlot);

  const cashSlot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.04), metalMat);
  cashSlot.position.set(0, 0.58, 0.22);
  group.add(cashSlot);

  const receipt = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.02, 0.03), metalMat);
  receipt.position.set(-0.18, 1.00, 0.22);
  group.add(receipt);

  const glow = new THREE.PointLight('#3ec6ff', 1.15, 3.2, 2);
  glow.position.set(0, 1.35, 0.45);
  group.add(glow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x3ec6ff,
    transparent: true,
    opacity: 0.10,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.50, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.014, 0.42);
  group.add(ring);

  if (scene) scene.add(group);

  function update(t = 0, playerPos = null) {
    const time = Number.isFinite(t) ? t : 0;
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.2);
    screenMat.emissiveIntensity = 0.42 + pulse * 0.28;
    glow.intensity = 0.95 + pulse * 0.35;

    let near = 0;
    if (playerPos) {
      const d = Math.hypot(playerPos.x - ATM_INTERACTABLE.pos[0], playerPos.z - ATM_INTERACTABLE.pos[2]);
      if (d < ATM_INTERACTABLE.radius + 0.8) {
        near = Math.max(0, Math.min(1, (ATM_INTERACTABLE.radius + 0.8 - d) / 1.4));
      }
    }
    ringMat.opacity = 0.08 + 0.05 * pulse + near * (0.28 + 0.18 * pulse);
  }

  return {
    group,
    colliders: [ATM_COLLIDER],
    interactables: [ATM_INTERACTABLE],
    update,
  };
}
