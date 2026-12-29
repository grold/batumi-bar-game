// Shared coordinate contract defaults (Three.js Y-up, sim -Z forward).
// Mirrors normalizeLayout(game/public/bar_layout.json); checked by game/scripts/verify.mjs.

export const DEFAULT_LAYOUT = {
  room: {
    minX: -7.0,
    maxX: 7.0,
    minZ: -5.5,
    maxZ: 5.5,
    floorY: 0.0,
    ceilingY: 3.8,
  },
  spawn: {
    pos: [0.0, 0.0, 1.5],
    yaw: 0.0, // facing -Z toward bar
  },
  colliders: [
    { id: 'bar_counter', type: 'box', minX: -4.81, maxX: 3.81, minZ: -3.455, maxZ: -2.305 },
    { id: 'backbar', type: 'box', minX: -4.7, maxX: 3.7, minZ: -5.47, maxZ: -4.85 },
    { id: 'brick_pillar', type: 'box', minX: 3.475, maxX: 4.125, minZ: -0.325, maxZ: 0.325 },
    { id: 'booth_0', type: 'box', minX: -6.93, maxX: -5.07, minZ: -1.59, maxZ: 0.59 },
    { id: 'booth_1', type: 'box', minX: -6.93, maxX: -5.07, minZ: 0.71, maxZ: 2.89 },
    { id: 'booth_2', type: 'box', minX: -6.93, maxX: -5.07, minZ: 3.01, maxZ: 4.99 },
    { id: 'jukebox', type: 'box', minX: 5.2485, maxX: 6.3515, minZ: -4.8515, maxZ: -3.7485 },
    { id: 'hightop_0', type: 'circle', x: 1.8, z: 1.6, r: 0.48 },
    { id: 'hightop_1', type: 'circle', x: 4.2, z: 2.8, r: 0.48 },
    { id: 'hightop_2', type: 'circle', x: 4.8, z: -2.6, r: 0.48 },
    { id: 'bar_stool_0', type: 'circle', x: -3.7, z: -1.66, r: 0.24 },
    { id: 'bar_stool_1', type: 'circle', x: -2.2, z: -1.66, r: 0.24 },
    { id: 'bar_stool_2', type: 'circle', x: 1.0, z: -1.66, r: 0.24 },
    { id: 'bar_stool_3', type: 'circle', x: 2.5, z: -1.66, r: 0.24 },
  ],
  npcs: [
    {
      id: 'npc_bartender',
      name: "Mikhail 'grold'",
      role: 'bartender',
      pos: [-0.5, 0.0, -4.15],
      yaw: -Math.PI, // bar_layout.json 0.0 - PI
      seated: false,
      model: './models/npc_bartender.glb',
    },
    {
      id: 'npc_regular',
      name: 'Igor',
      role: 'regular',
      pos: [-2.2, 0.0, -1.32],
      yaw: 0.0, // bar_layout.json 3.1416 - PI
      seated: false,
      model: './models/npc_regular.glb',
    },
    {
      id: 'npc_buddy',
      name: 'Alexey',
      role: 'buddy',
      pos: [-4.4, 0.0, 1.8],
      yaw: -0.7854 - Math.PI,
      seated: false,
      model: './models/npc_buddy.glb',
    },
    {
      id: 'npc_jukebox',
      name: 'Lena',
      role: 'hostess',
      pos: [4.7, 0.0, -3.8],
      yaw: -0.9273 - Math.PI,
      seated: false,
      model: './models/npc_jukebox.glb',
    },
    {
      id: 'npc_bouncer',
      name: 'Boris',
      role: 'bouncer',
      pos: [1.2, 0.0, 4.4],
      yaw: -2.9442 - Math.PI,
      seated: false,
      model: './models/npc_bouncer.glb',
    },
  ],
  interactables: [
    { id: 'bartender', type: 'bartender', label: "Order Beer (Mikhail 'grold')", pos: [-0.5, 1.1, -2.55], radius: 2.1 },
    { id: 'jukebox', type: 'jukebox', label: 'Switch Jukebox Track', pos: [5.45, 1.1, -3.95], radius: 2.0 },
    { id: 'flight_table', type: 'flight_table', label: 'Inspect Tasting Flight', pos: [-5.15, 0.85, 1.8], radius: 1.9 },
    { id: 'door', type: 'door', label: 'Exit Bar', pos: [-0.2, 1.1, 5.25], radius: 1.6 },
  ],
  lights: [
    { pos: [-3.2, 2.26, -2.9], color: '#ffb85c', intensity: 4.33 },
    { pos: [-1.4, 2.26, -2.9], color: '#ffb85c', intensity: 4.83 },
    { pos: [0.4, 2.26, -2.9], color: '#ffb85c', intensity: 4.83 },
    { pos: [2.2, 2.26, -2.9], color: '#ffb85c', intensity: 4.33 },
    { pos: [-5.65, 2.14, -0.5], color: '#ffb85c', intensity: 3.17 },
    { pos: [-5.65, 2.14, 1.8], color: '#ffb85c', intensity: 4.17 },
    { pos: [-5.65, 2.14, 4.0], color: '#ffb85c', intensity: 3.17 },
    { pos: [1.8, 2.28, 1.6], color: '#ffb85c', intensity: 3.33 },
    { pos: [4.2, 2.28, 2.8], color: '#ffb85c', intensity: 3.17 },
    { pos: [4.8, 2.28, -2.6], color: '#ffb85c', intensity: 3.17 },
    { pos: [-0.2, 2.5, 1.2], color: '#ffb85c', intensity: 4.67 },
    { pos: [-0.2, 2.4, 4.3], color: '#ffb85c', intensity: 3.5 },
  ],
};

export const BEER_MENU = [
  {
    id: 'stout',
    name: 'Пинта Тёмное',
    subtitle: 'Roasted dark stout • +22% Buzz, +28 Rep',
    price: 12,
    buzzPerSip: 5.5,
    respectPerSip: 7,
    sips: 4,
    model: './models/beer_stout.glb',
    liquidColor: '#2c1208',
    foamColor: '#efe2c7',
    starsDelta: -0.15,
  },
  {
    id: 'amber',
    name: 'Amber Ale',
    subtitle: 'Caramel copper ale • +18% Buzz, +22 Rep',
    price: 14,
    buzzPerSip: 4.5,
    respectPerSip: 5.5,
    sips: 4,
    model: './models/beer_amber.glb',
    liquidColor: '#b95516',
    foamColor: '#fff0d2',
    starsDelta: -0.1,
  },
  {
    id: 'wheat',
    name: 'Hazy Wheat',
    subtitle: 'Unfiltered citrus • +16% Buzz, +20 Rep',
    price: 14,
    buzzPerSip: 4.0,
    respectPerSip: 5,
    sips: 4,
    model: './models/beer_wheat.glb',
    liquidColor: '#e2b53b',
    foamColor: '#fff8e8',
    starsDelta: -0.1,
  },
  {
    id: 'lager',
    name: 'Golden Lager',
    subtitle: 'Crisp Batumi pour • +12% Buzz, +14 Rep',
    price: 10,
    buzzPerSip: 3.0,
    respectPerSip: 3.5,
    sips: 4,
    model: './models/beer_lager.glb',
    liquidColor: '#f1c944',
    foamColor: '#ffffff',
    starsDelta: -0.1,
  },
  {
    id: 'flight',
    name: 'Tasting Flight (4)',
    subtitle: 'Hero pine board • +36% Buzz, +54 Rep!',
    price: 32,
    buzzPerSip: 6.0,
    respectPerSip: 9,
    sips: 6,
    model: './models/beer_flight.glb',
    liquidColor: '#8d3b14',
    foamColor: '#fff2d8',
    starsDelta: -0.3,
  },
  {
    id: 'water',
    name: 'Borjomi & Khachapuri',
    subtitle: 'Sober up fast • -22% Buzz, cools Boris',
    price: 6,
    buzzPerSip: -7.5,
    respectPerSip: 2,
    sips: 3,
    model: null,
    liquidColor: '#8fd5ff',
    foamColor: '#e8f7ff',
    starsDelta: -0.45,
    isWater: true,
  },
];

// Served in one shared procedural glass (createWineInstance), so no `model` GLB here.
export const WINE_MENU = [
  {
    id: 'saperavi',
    name: 'Saperavi',
    subtitle: 'Dark Kakheti red • +20% Buzz, +32 Rep',
    price: 16,
    buzzPerSip: 5,
    respectPerSip: 8,
    sips: 4,
    liquidColor: '#3d0514',
    glassScale: 1,
    starsDelta: -0.15,
    isWine: true,
  },
  {
    id: 'rkatsiteli',
    name: 'Rkatsiteli',
    subtitle: 'Amber qvevri white • +14% Buzz, +24 Rep',
    price: 14,
    buzzPerSip: 3.5,
    respectPerSip: 6,
    sips: 4,
    liquidColor: '#cc7414',
    glassScale: 1,
    starsDelta: -0.1,
    isWine: true,
  },
  {
    id: 'house_wine',
    name: 'House Pour',
    subtitle: 'Small glass of table red • +8% Buzz, +6 Rep',
    price: 7,
    buzzPerSip: 4,
    respectPerSip: 3,
    sips: 2,
    liquidColor: '#8c1230',
    glassScale: 0.8,
    starsDelta: -0.05,
    isWine: true,
  },
];

export function findDrink(id) {
  return BEER_MENU.find((d) => d.id === id) || WINE_MENU.find((d) => d.id === id) || null;
}

export const JUKEBOX_TRACKS = [
  { id: 0, name: 'Live cliamp', bpm: 0, desc: 'Streams your local desktop cliamp live', isLive: true },
  { id: 1, name: 'Warm Bar Jazz', bpm: 92, desc: 'Walking upright bass & smoky keys' },
  { id: 2, name: 'Synth Pub', bpm: 114, desc: 'Twilight neon arpeggios & punchy sub' },
  { id: 3, name: 'Classic Rock Bass', bpm: 122, desc: 'Gritty pub bassline & kick stomp' },
];

export const GAME_TUNING = {
  startCash: 120,
  playerRadius: 0.36,
  npcRadius: 0.38,
  walkSpeed: 2.95,
  sprintSpeed: 4.65,
  crawlBuzz: 50,
  crawlSpeed: 1.35,
  crawlSprintSpeed: 1.95,
  bouncerWalkSpeed: 2.35,
  bouncerChaseSpeed: 3.1,
  bouncerRageSpeed: 4.15,
  bouncerCatchDist: 0.92,
  interactDistance: 2.25,
  legendRespect: 200,
  wastedBuzz: 100,
  cameraDist: 2.95,
  cameraHeight: 1.8,
  cameraTargetHeight: 1.28,
};

// Autonomous collision-safe roaming loops for every NPC (Three.js x, z coordinates).
export const NPC_PATROLS = {
  npc_bartender: {
    speed: 0.95,
    pauseRange: [2.2, 4.8],
    faceDir: 0, // +Z toward patrons
    waypoints: [
      { x: -2.4, z: -4.15 },
      { x: -0.5, z: -4.15 },
      { x: 1.6, z: -4.15 },
      { x: 0.2, z: -4.15 },
    ],
  },
  npc_regular: {
    speed: 1.15,
    pauseRange: [2.5, 5.2],
    waypoints: [
      { x: -2.2, z: -1.32 },
      { x: -0.4, z: -0.4 },
      { x: 2.3, z: -0.6 },
      { x: 0.6, z: 1.0 },
      { x: -3.2, z: 0.9 },
    ],
  },
  npc_buddy: {
    speed: 1.05,
    pauseRange: [3.0, 6.0],
    waypoints: [
      { x: -4.3, z: 1.8 },
      { x: -3.6, z: 0.2 },
      { x: -2.8, z: -1.0 },
      { x: -3.8, z: 2.4 },
    ],
  },
  npc_jukebox: {
    speed: 1.24,
    pauseRange: [2.6, 4.6],
    waypoints: [
      { x: 4.7, z: -3.8 }, // jukebox corner
      { x: 5.8, z: -1.6 }, // east high-top
      { x: 0.4, z: -0.9 }, // bar center
      { x: -2.0, z: -0.4 }, // Igor
      { x: -3.8, z: 1.8 }, // Hero Booth / Alexey
      { x: 2.2, z: 3.1 }, // south high-top
      { x: 5.5, z: 1.2 }, // east aisle back toward jukebox
    ],
  },
  npc_bouncer: {
    speed: 0.9,
    pauseRange: [2.8, 5.5],
    waypoints: [
      { x: -1.6, z: 4.3 },
      { x: 1.2, z: 4.4 },
      { x: 2.8, z: 4.0 },
      { x: 0.4, z: 4.35 },
    ],
  },
};

export const NPC_LINES = {
  npc_bartender: {
    greeting: "გაუმარჯოს, Valeko! Fresh Пинта Тёмное straight from the tap.",
    drunkGreeting: "Whoa there, Valeko — easy on the pours, Batumi's spinning!",
    wantedGreeting: "Keep it civilized or Boris throws you onto the boulevard!",
  },
  npc_regular: {
    name: 'Igor',
    kicker: 'BAR REGULAR',
    greeting: "Mikhail 'grold' pours the best dark stout on the whole Black Sea coast.",
    drunkLines: [
      'Careful, Valeko, your MIRROR hoodie is glowing!',
      'Bro, you just stepped on my boot!',
      'Easy! That stout hits harder than Dinamo Batumi!',
    ],
    ambient: [
      'Nice MIRROR hoodie, Valeko!',
      'Try the tasting flight with Alexey in booth two.',
      "Mikhail 'grold' remembers every tab.",
    ],
  },
  npc_buddy: {
    name: 'Alexey',
    kicker: 'BOOTH #2 • HERO TABLE',
    greeting: "გაუმარჯოს, Valeko! This ПИНТА ТЕМНОЕ flight belongs in a Batumi museum.",
    drunkLines: [
      'Haha, steady Valeko! The glasses are shaking!',
      'Who puts a pint down on the wrong coaster?!',
      'Grab some hot khachapuri before you wobble off!',
    ],
    ambient: [
      'Look at the Alphabet Tower glowing outside!',
      'Dark stout on the left, golden wheat on the right.',
      'Take a sip, legend!',
    ],
  },
  npc_jukebox: {
    name: 'Lena',
    kicker: 'CHACHA HOSTESS',
    greeting: 'Chacha, boys? Straight from Kakheti — 60% grape fire, 10₾ a shot!',
    drunkLines: [
      'Easy, rockstar — save room for another Chacha!',
      'Whoa, mind the tray! Those crystal shots are precious!',
      'Someone get Valeko a Borjomi between Chachas!',
    ],
    ambient: [
      'Chacha, boys? Straight from Kakheti!',
      'Fresh 60% grape Chacha — 10₾ a shot!',
      'Gaumarjos, Valeko! Want a Chacha?',
      'Careful, Igor, this one bites!',
      "Who's ready for a round of Chacha?",
    ],
  },
  npc_bouncer: {
    name: 'Boris',
    kicker: 'SECURITY • DOOR POST',
    greeting: 'Welcome to Batumi, Valeko. Keep the trouble at zero stars.',
    chaseLines: [
      'HEY VALEKO! Stop right there!',
      'That is it — straight to the boulevard!',
      'Drop the glass and walk!',
      'No rowdy business in ПИНТА БАР!',
    ],
    ambient: [
      'Watching the room.',
      'Respect the flag, keep it peaceful.',
      'Two stars and I leave this door.',
    ],
  },
};

export const SLURRED_TOASTS = [
  'გაუმარჯოს!! Gaumarjos!!',
  'Best stout in all of Batumi...',
  "Why are there TWO Mikhail 'grold's?!",
  'Even Ali & Nino are spinning tonight...',
  '*hic* Who tilted the Black Sea?!',
  'Boris looks kinda friendly... maybe...',
];

export const SOBER_TOASTS = [
  'გაუმარჯოს! Smooth pour.',
  'Rich roasted malt!',
  'Crisp Batumi evening pint.',
  'Respect around the bar.',
];

export const WINE_TOASTS = [
  'გაუმარჯოს! That is Kakheti in a glass.',
  'Eight thousand vintages of practice.',
  'Smooth. Mikhail knows a good cellar.',
  'To Georgia, and to the vine!',
];

export const PUNCH_REACTIONS = {
  npc_bartender: {
    stars: 2.5,
    respectDelta: -30,
    oofPitch: 0.92,
    range: 2.55,
    toast: "PUNCHED MIKHAIL 'GROLD'! BORIS!!",
    lines: [
      "OH, NO YOU DON'T, VALEKO! BORIS!!",
      'My own bar?! You are cut off for LIFE!',
      'Easy, Tyson! Back off the taps!',
    ],
  },
  npc_regular: {
    stars: 1.25,
    respectDelta: -12,
    oofPitch: 1.0,
    range: 1.95,
    toast: 'SMACKED IGOR! +1 STAR',
    lines: [
      'Whoa! What was that for, Valeko?!',
      'Bro, my jaw! I thought we were friends!',
      'Hey! Keep your hands on your pint!',
    ],
  },
  npc_buddy: {
    stars: 1.25,
    respectDelta: -15,
    oofPitch: 1.05,
    range: 1.95,
    toast: 'HIT ALEXEY! +1 STAR',
    lines: [
      "HEY! Don't knock over the khachapuri!",
      'Valeko, seriously?! We shared a flight!',
      'Ow! Watch the tasting board!',
    ],
  },
  npc_jukebox: {
    stars: 1.5,
    respectDelta: -20,
    oofPitch: 1.28,
    range: 1.95,
    toast: 'HIT LENA! JUKEBOX SKIPPED',
    lines: [
      "OI! Don't touch the DJ!",
      'Rude! Changing the vibe right now!',
      'Boris, throw this maniac into the sea!',
    ],
  },
  npc_bouncer: {
    stars: 3.0,
    respectDelta: -25,
    oofPitch: 0.72,
    range: 2.0,
    toast: 'BIG MISTAKE! BORIS ENRAGED',
    lines: [
      'BIG MISTAKE, VALEKO!!',
      'Cute punch. My turn.',
      'Straight through the boulevard door!',
    ],
  },
};
