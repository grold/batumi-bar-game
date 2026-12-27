// Shared coordinate contract defaults (Three.js Y-up), beer menu, NPC data & tuning.
// Overridden automatically when /bar_layout.json loads from @blender.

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
    // Main Bar Counter (x in [-4.7, 3.7], z in [-3.35, -2.4])
    { id: 'bar_counter', type: 'box', minX: -4.75, maxX: 3.75, minZ: -3.45, maxZ: -2.35 },
    // Backbar shelf area (keeps player behind counter blocked nicely)
    { id: 'backbar', type: 'box', minX: -5.2, maxX: 4.1, minZ: -5.5, maxZ: -4.6 },
    // West booths (x ~ -5.5 at z = -0.5, 1.8, 4.0)
    { id: 'booth_1', type: 'box', minX: -7.0, maxX: -4.85, minZ: -1.35, maxZ: 0.35 },
    { id: 'booth_2', type: 'box', minX: -7.0, maxX: -4.85, minZ: 0.95, maxZ: 2.65 },
    { id: 'booth_3', type: 'box', minX: -7.0, maxX: -4.85, minZ: 3.15, maxZ: 4.85 },
    // Brick pillar + TV
    { id: 'pillar', type: 'box', minX: 3.45, maxX: 4.15, minZ: -0.35, maxZ: 0.35 },
    // High-top tables
    { id: 'hightop_1', type: 'circle', x: 1.8, z: 1.6, r: 0.56 },
    { id: 'hightop_2', type: 'circle', x: 4.2, z: 2.8, r: 0.56 },
    { id: 'hightop_3', type: 'circle', x: 4.8, z: -2.6, r: 0.56 },
    // Jukebox
    { id: 'jukebox', type: 'box', minX: 5.25, maxX: 6.45, minZ: -4.85, maxZ: -3.75 },
  ],
  npcs: [
    {
      id: 'npc_bartender',
      name: "Mikhail 'grold'",
      role: 'Bartender',
      pos: [-0.5, 0.0, -4.15],
      yaw: Math.PI, // faces +Z toward players
      model: './models/npc_bartender.glb',
    },
    {
      id: 'npc_regular',
      name: 'Igor',
      role: 'Regular',
      pos: [-2.2, 0.0, -1.32],
      yaw: 0.0, // faces bar
      model: './models/npc_regular.glb',
    },
    {
      id: 'npc_buddy',
      name: 'Alexey',
      role: 'Booth Buddy',
      pos: [-4.4, 0.0, 1.8],
      yaw: Math.PI * 0.5, // faces booth table / room
      model: './models/npc_buddy.glb',
    },
    {
      id: 'npc_jukebox',
      name: 'Lena',
      role: 'Jukebox Regular',
      pos: [4.7, 0.0, -3.8],
      yaw: -Math.PI * 0.35,
      model: './models/npc_jukebox.glb',
    },
    {
      id: 'npc_bouncer',
      name: 'Boris',
      role: 'Bouncer',
      pos: [1.2, 0.0, 4.4],
      yaw: 0.0, // faces room -Z
      model: './models/npc_bouncer.glb',
    },
  ],
  interactables: [
    { id: 'bartender', type: 'bartender', label: "Order Beer (Mikhail 'grold')", pos: [-0.5, 0.0, -2.0], radius: 3.1 },
    { id: 'jukebox', type: 'jukebox', label: 'Switch Jukebox', pos: [5.5, 0.0, -3.8], radius: 2.0 },
    { id: 'flight_table', type: 'flight_table', label: 'Inspect ПИНТА ТЕМНОЕ Flight', pos: [-5.1, 0.0, 1.8], radius: 2.1 },
    { id: 'door', type: 'door', label: 'Batumi Boulevard Door', pos: [-0.2, 0.0, 5.2], radius: 1.9 },
  ],
  lights: [
    { pos: [-2.6, 2.8, -2.85], color: '#ffbe6b', intensity: 1.8 },
    { pos: [1.4, 2.8, -2.85], color: '#ffbe6b', intensity: 1.8 },
    { pos: [-5.3, 2.65, 1.8], color: '#ffc97b', intensity: 2.0 },
    { pos: [1.8, 2.75, 1.6], color: '#ffbe66', intensity: 1.5 },
    { pos: [4.2, 2.75, 2.8], color: '#ffba66', intensity: 1.4 },
    { pos: [4.8, 2.75, -2.6], color: '#ffb96a', intensity: 1.3 },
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
    speed: 1.18,
    pauseRange: [2.4, 5.0],
    waypoints: [
      { x: 4.7, z: -3.8 },
      { x: 5.5, z: -1.4 },
      { x: 3.1, z: -1.6 },
      { x: 4.5, z: -3.0 },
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
    kicker: 'JUKEBOX REGULAR',
    greeting: 'Pick a Batumi evening vibe! Jazz, Synth Pub, or Classic Rock Bass.',
    drunkLines: [
      'Watch the suede, rockstar!',
      'Whoa, dance WITH the beat, not the Borjgali pillar!',
      'Someone order Valeko a Borjomi!',
    ],
    ambient: [
      'Turn up Synth Pub for the Black Sea twilight!',
      'Dinamo Batumi 2–1 on the TV!',
      'Boris hates bad karaoke.',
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
