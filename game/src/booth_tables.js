import * as THREE from 'three';

export const BOOTH1_ID = 'booth_0';
export const BOOTH3_ID = 'booth_2';
export const QUIET_SIT_SECONDS = 18;
export const BOOTH1_TABLE = { x: -5.65, y: 0.76, z: -0.5 };
export const BOOTH3_TABLE = { x: -5.65, y: 0.76, z: 4.0 };
export const BOOTH3_STAND = { x: -4.55, z: 4.0 };

export const COASTER_LINES = [
  'ПИНТА ТЕМНОЕ • the stout that built this booth.',
  'Igor still owes the bar 8₾ from Dinamo night.',
  'Ask Lena for Kakheti Chacha — then drink Borjomi.',
  'Boulevard air beats a fifth pint. Usually.',
];

export const NAPKIN_NOTE =
  'Napkin note: "Booth 2 has the flight. Booth 1 has the nardi board. Don\'t let Boris see leftover glasses."';

export const HOUSE_SPECIALS = [
  "Mikhail 'grold' will run a pint to Booth #1 if you sit like a regular.",
  'Darts on the south wall, beer pong in the SE corner, nardi on this table.',
  'Lena still walks Chacha. The jukebox takes requests.',
];

export function isSideBooth(boothId) {
  return boothId === BOOTH1_ID || boothId === BOOTH3_ID;
}

export function createBoothTableState() {
  return {
    napkinRead: false,
    specialsRead: false,
    coasterIndex: 0,
    leftoverPresent: true,
    quietSitTime: 0,
    quietSitRewarded: false,
    listenReadyAt: 0,
    parkedDrink: null,
    parkedCleared: false,
    leftBarWithParked: false,
    hidingTimer: 0,
    reservedSeat: false,
    nardiWins: 0,
    lastCoatToast: '',
  };
}

export function tickBoothTables(state, dt, { seatedBoothId = null, outside = false, heat = 0 } = {}) {
  const events = [];
  if (!state) return events;
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;

  if (state.hidingTimer > 0) {
    state.hidingTimer = Math.max(0, state.hidingTimer - step);
  }

  if (seatedBoothId === BOOTH1_ID && !state.quietSitRewarded) {
    state.quietSitTime += step;
    if (state.quietSitTime >= QUIET_SIT_SECONDS) {
      state.quietSitRewarded = true;
      events.push('quiet_sit');
    }
  }

  if (state.parkedDrink && outside) {
    state.leftBarWithParked = true;
  }

  if (state.parkedDrink && state.leftBarWithParked && !outside && heat >= 2) {
    state.parkedDrink = null;
    state.parkedCleared = true;
    events.push('coat_cleared');
  }

  return events;
}

export function nextCoasterLine(state) {
  const line = COASTER_LINES[state.coasterIndex % COASTER_LINES.length];
  state.coasterIndex += 1;
  return line;
}

export function parkHeldDrink(state, drink) {
  if (!state || !drink) return false;
  state.parkedDrink = {
    id: drink.id,
    name: drink.name,
    sipsLeft: drink.sipsLeft,
    maxSips: drink.maxSips,
    buzzPerSip: drink.buzzPerSip,
    respectPerSip: drink.respectPerSip,
    liquidColor: drink.liquidColor,
    starsDelta: drink.starsDelta,
    isWater: Boolean(drink.isWater),
  };
  state.parkedCleared = false;
  state.leftBarWithParked = false;
  return true;
}

export function takeParkedDrink(state) {
  if (!state?.parkedDrink) return null;
  const drink = state.parkedDrink;
  state.parkedDrink = null;
  state.leftBarWithParked = false;
  return drink;
}

function makeLabelTexture(lines, { bg = '#1a120c', fg = '#f3e2c0', accent = '#e0b15a' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 148);
  ctx.fillStyle = fg;
  ctx.font = '700 22px sans-serif';
  ctx.textAlign = 'center';
  lines.forEach((line, i) => {
    ctx.fillText(line, 128, 58 + i * 32);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addMesh(group, mesh, x, y, z) {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

export function buildBoothTables(scene) {
  const group = new THREE.Group();
  group.name = 'BoothTableProps';
  const disposables = [];
  const state = createBoothTableState();

  const wood = new THREE.MeshStandardMaterial({ color: '#6a3d22', roughness: 0.62 });
  const cream = new THREE.MeshStandardMaterial({ color: '#efe2c4', roughness: 0.84 });
  const navy = new THREE.MeshStandardMaterial({ color: '#1c2430', roughness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({
    color: '#e8f3f8',
    roughness: 0.08,
    metalness: 0.08,
    transparent: true,
    opacity: 0.72,
  });
  const stout = new THREE.MeshStandardMaterial({ color: '#2c1208', roughness: 0.28 });
  const foam = new THREE.MeshStandardMaterial({ color: '#efe2c7', roughness: 0.7 });
  const brass = new THREE.MeshStandardMaterial({ color: '#c9a15a', roughness: 0.35, metalness: 0.55 });
  disposables.push(wood, cream, navy, glass, stout, foam, brass);

  const tentTex = makeLabelTexture(['HOUSE', 'SPECIALS']);
  const napkinTex = makeLabelTexture(['NOTE'], { bg: '#f4ead4', fg: '#3a2a1c', accent: '#b08958' });
  disposables.push(tentTex, napkinTex);
  const tentMat = new THREE.MeshStandardMaterial({ map: tentTex, roughness: 0.78 });
  const napkinMat = new THREE.MeshStandardMaterial({ map: napkinTex, roughness: 0.9 });
  disposables.push(tentMat, napkinMat);

  const b1 = BOOTH1_TABLE;
  addMesh(group, new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.02), tentMat), b1.x - 0.22, b1.y + 0.07, b1.z + 0.22);
  addMesh(group, new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.01, 0.13), cream), b1.x + 0.08, b1.y + 0.012, b1.z - 0.24);
  const napkin = addMesh(group, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.006, 0.11), napkinMat), b1.x - 0.06, b1.y + 0.01, b1.z - 0.26);

  const nardi = new THREE.Group();
  nardi.name = 'Booth1NardiBoard';
  nardi.position.set(b1.x + 0.18, b1.y + 0.012, b1.z + 0.02);
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.012, 0.22), wood);
  board.castShadow = true;
  nardi.add(board);
  for (let i = 0; i < 6; i++) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.004, 0.18),
      i % 2 === 0 ? cream : navy
    );
    stripe.position.set(-0.125 + i * 0.05, 0.008, 0);
    nardi.add(stripe);
  }
  group.add(nardi);

  const coasterStack = new THREE.Group();
  coasterStack.name = 'Booth1Coasters';
  coasterStack.position.set(b1.x - 0.24, b1.y + 0.01, b1.z - 0.08);
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.006, 16), navy);
    c.position.y = i * 0.006;
    c.rotation.y = i * 0.18;
    coasterStack.add(c);
  }
  group.add(coasterStack);

  const b3 = BOOTH3_TABLE;
  const leftover = new THREE.Group();
  leftover.name = 'Booth3LeftoverPint';
  leftover.position.set(b3.x + 0.16, b3.y, b3.z + 0.18);
  const leftoverGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.038, 0.15, 14), glass);
  leftoverGlass.position.y = 0.08;
  leftover.add(leftoverGlass);
  const leftoverBeer = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.07, 12), stout);
  leftoverBeer.position.y = 0.055;
  leftover.add(leftoverBeer);
  const leftoverFoam = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.014, 12), foam);
  leftoverFoam.position.y = 0.095;
  leftover.add(leftoverFoam);
  group.add(leftover);

  const parked = new THREE.Group();
  parked.name = 'Booth3ParkedDrink';
  parked.position.set(b3.x - 0.16, b3.y, b3.z - 0.16);
  parked.visible = false;
  const parkedGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.038, 0.16, 14), glass);
  parkedGlass.position.y = 0.085;
  parked.add(parkedGlass);
  const parkedBeer = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.09, 12), stout);
  parkedBeer.position.y = 0.065;
  parked.add(parkedBeer);
  group.add(parked);

  const jacket = addMesh(
    group,
    new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.12), navy),
    b3.x - 0.28,
    0.54,
    b3.z + 0.28
  );
  jacket.visible = false;
  const tipSaucer = addMesh(group, new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 16), brass), b3.x + 0.02, b3.y + 0.01, b3.z - 0.22);
  tipSaucer.visible = false;

  if (scene && typeof scene.add === 'function') scene.add(group);

  function update(_t, _playerPos, tableState = state) {
    leftover.visible = Boolean(tableState.leftoverPresent);
    parked.visible = Boolean(tableState.parkedDrink);
    jacket.visible = Boolean(tableState.parkedDrink);
    tipSaucer.visible = tableState.nardiWins > 0;
    napkin.rotation.y = tableState.napkinRead ? 0.35 : 0;
    coasterStack.rotation.y = tableState.coasterIndex * 0.22;
  }

  function reset() {
    Object.assign(state, createBoothTableState());
    update(0, null, state);
  }

  function dispose() {
    if (group.parent) group.parent.remove(group);
    group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
    for (const item of disposables) item.dispose?.();
  }

  return {
    group,
    state,
    update,
    reset,
    dispose,
  };
}
