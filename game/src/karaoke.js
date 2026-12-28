import * as THREE from 'three';

// Northeast jukebox corner: clear walkway to both hightop_2 (4.8, -2.6, r=0.48)
// and jukebox (maxZ=-3.75) while keeping the two [E] prompts distinct.
export const KARAOKE_MIC_POS = [6.32, 0, -2.72];

export const KARAOKE_COLLIDER = {
  id: 'karaoke_mic',
  type: 'circle',
  x: 6.32,
  z: -2.72,
  r: 0.19,
};

export const KARAOKE_INTERACTABLE = {
  id: 'karaoke_mic',
  type: 'karaoke',
  label: 'Sing Karaoke',
  pos: [6.02, 1.1, -2.42],
  radius: 1.55,
};

export const KARAOKE_DEFAULT_BPM = 104;

export const KARAOKE_WINDOWS = {
  perfect: 0.11,
  good: 0.24,
  missCatch: 0.44,
};

export const KARAOKE_SONGS = [
  {
    id: 'suliko_nights',
    title: 'Suliko by the Bar',
    subtitle: 'Smooth jazz pub classic',
    defaultBpm: 92,
    lyrics: [
      'გაუმარჯოს! Raise the dark stout high tonight',
      'Warm brass lights across the walnut bar',
      'Mikhail pours magic from the copper tap',
      'Suliko echoes softly past the bay',
      'Hold that note, Batumi listens close',
      'Clink your glasses, one more golden chorus',
    ],
  },
  {
    id: 'batumi_boulevard',
    title: 'Batumi Boulevard Lights',
    subtitle: 'Twilight synth anthem',
    defaultBpm: 114,
    lyrics: [
      'Alphabet Tower glows above the Black Sea tide',
      'Palms sway softly down the midnight pier',
      'Ali and Nino spin across the glowing bay',
      'Neon jukebox humming till the morning breeze',
      'Hot Adjarian khachapuri fuels the crowd',
      'Hands up, Valeko — sing the bridge again!',
    ],
  },
  {
    id: 'pinta_anthem',
    title: 'Пинта Тёмное Anthem',
    subtitle: 'Gritty tavern rock stomp',
    defaultBpm: 122,
    lyrics: [
      'One dark pint to wake the boulevard!',
      'Stomp those boots beside the brick pillar',
      'Kakheti Chacha sparks the corner stage',
      'Igor bangs the coaster on the beat',
      'Boris taps his foot behind the velvet door',
      'Encore! Encore! Batumi wants one more!',
    ],
  },
  {
    id: 'live_cliamp_jam',
    title: 'Live cliamp Mic Night',
    subtitle: 'Synced to the deck beat',
    defaultBpm: KARAOKE_DEFAULT_BPM,
    lyrics: [
      'Live from the jukebox — catch the glowing pulse!',
      'Ride the bassline down Batumi Boulevard',
      'Lena spins the deck while the tavern roars',
      'Stay on the beat, earn your round of tips!',
      'Steady voice now — keep Boris smiling tonight',
      'Big finish, Valeko — გაუმარჯოს!',
    ],
  },
];

const LENA_CHEER_LINES = [
  'OPA!! Valeko owned that mic!',
  'Encore! Straight fire tonight!',
  'Give this legend another Chacha!',
  'The whole jukebox corner is vibing!',
];

const PATRON_CHEER_LINES = [
  'გაუმარჯოს! Best voice in Batumi!',
  'Bravooo! My glass is shaking!',
  'Buy that man a dark stout!',
];

const BORIS_HECKLE_LINES = [
  'My ears, Valeko... take a napkin.',
  'Stick to the stout, rockstar.',
  'Two more sour notes and the boulevard awaits.',
];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function pickKaraokeSong(song, trackBpm, isLiveCliamp) {
  if (song && Array.isArray(song.lyrics) && song.lyrics.length > 0) return song;
  if (isLiveCliamp) return KARAOKE_SONGS[3];
  if (trackBpm >= 118) return KARAOKE_SONGS[2];
  if (trackBpm >= 104) return KARAOKE_SONGS[1];
  return KARAOKE_SONGS[0];
}

export function resolveKaraokeBpm({ trackBpm = 0, song = null } = {}) {
  const b = Number(trackBpm);
  if (Number.isFinite(b) && b >= 40 && b <= 220) return Math.round(b);
  const s = Number(song?.defaultBpm);
  if (Number.isFinite(s) && s >= 40 && s <= 220) return Math.round(s);
  return KARAOKE_DEFAULT_BPM;
}

export function createKaraokeSession({
  song = null,
  trackName = '',
  trackBpm = 0,
  isLiveCliamp = false,
  buzz = 0,
  beatCount = 12,
} = {}) {
  const live = Boolean(isLiveCliamp);
  const chosenSong = pickKaraokeSong(song, Number(trackBpm) || 0, live);
  const bpm = resolveKaraokeBpm({ trackBpm: live ? 0 : trackBpm, song: chosenSong });
  const beatInterval = 60 / bpm;
  const totalBeats = Math.max(4, Math.round(Number(beatCount) || 12));
  const leadIn = Math.max(1.25, beatInterval * 2.4);
  const lyrics = chosenSong.lyrics;

  const notes = [];
  for (let i = 0; i < totalBeats; i++) {
    notes.push({
      index: i,
      targetTime: Number((leadIn + i * beatInterval).toFixed(4)),
      lyricIndex: Math.floor((i * lyrics.length) / totalBeats) % lyrics.length,
      judged: false,
      rating: null,
      delta: null,
    });
  }

  return {
    song: chosenSong,
    trackName: String(trackName || chosenSong.title),
    bpm,
    isLiveCliamp: live,
    buzzNorm: clamp((Number(buzz) || 0) > 1 ? (Number(buzz) || 0) / 100 : Number(buzz) || 0, 0, 1),
    beatInterval,
    leadIn,
    elapsed: 0,
    duration: notes[notes.length - 1].targetTime + KARAOKE_WINDOWS.good + 0.15,
    beatEnergy: 0,
    notes,
    streak: 0,
    bestStreak: 0,
    perfectCount: 0,
    goodCount: 0,
    missCount: 0,
    score: 0,
    lastJudgment: null,
    finished: false,
    cancelled: false,
    summary: null,
  };
}

export function finishKaraokeSession(session, { cancelled = false } = {}) {
  if (!session) return null;
  if (session.summary) return session.summary;

  session.finished = true;
  session.cancelled = Boolean(cancelled);

  if (session.cancelled) {
    session.summary = {
      won: false,
      cancelled: true,
      tips: 0,
      respectDelta: 0,
      heatDelta: 0,
      crowdMood: 'neutral',
      tossedNapkins: 0,
      score: session.score,
      accuracy: 0,
      bestStreak: session.bestStreak,
      perfectCount: session.perfectCount,
      goodCount: session.goodCount,
      missCount: session.missCount,
      totalNotes: session.notes.length,
      summary: 'Stepped away from the mic.',
    };
    return session.summary;
  }

  const totalNotes = Math.max(1, session.notes.length);
  const hitCount = session.perfectCount + session.goodCount;
  const accuracy = hitCount / totalNotes;
  const won = hitCount >= Math.ceil(totalNotes * 0.5);

  let crowdMood = 'heckle';
  let tips = 0;
  let respectDelta = -3;
  let heatDelta = 0.35;
  let tossedNapkins = Math.max(2, Math.min(5, session.missCount || 2));
  let summary = BORIS_HECKLE_LINES[0];

  if (accuracy >= 0.85 && session.perfectCount >= Math.ceil(totalNotes * 0.35)) {
    crowdMood = 'ecstatic';
    tips = Math.min(55, 18 + session.bestStreak * 2 + session.perfectCount * 2);
    respectDelta = 16 + Math.min(20, session.bestStreak * 2);
    heatDelta = -0.5;
    tossedNapkins = 0;
    summary = 'Standing ovation! Lena & the booths showered the stage in tips!';
  } else if (won) {
    crowdMood = 'cheer';
    tips = Math.min(38, 8 + session.bestStreak + session.perfectCount);
    respectDelta = 8 + Math.min(10, session.bestStreak);
    heatDelta = -0.25;
    tossedNapkins = 0;
    summary = 'Crowd loved it! Glasses raised across ПИНТА БАР!';
  }

  session.summary = {
    won,
    cancelled: false,
    tips,
    respectDelta,
    heatDelta,
    crowdMood,
    tossedNapkins,
    score: session.score,
    accuracy: Number(accuracy.toFixed(3)),
    bestStreak: session.bestStreak,
    perfectCount: session.perfectCount,
    goodCount: session.goodCount,
    missCount: session.missCount,
    totalNotes,
    summary,
  };
  return session.summary;
}

export function tickKaraokeSession(session, dt, { beatEnergy = 0 } = {}) {
  const events = [];
  if (!session || session.finished || session.cancelled) return { events };

  const safeDt = clamp(Number(dt) || 0, 0, 0.25);
  session.elapsed += safeDt;

  // Follow live deck energy when playing; fall back to beat pulse near each note.
  const incoming = clamp(Number(beatEnergy) || 0, 0, 1);
  let synthPulse = 0;
  for (const n of session.notes) {
    const d = Math.abs(session.elapsed - n.targetTime);
    if (d < 0.14) {
      synthPulse = Math.max(synthPulse, 1 - d / 0.14);
    }
  }
  const targetEnergy = Math.max(incoming, synthPulse * 0.65);
  session.beatEnergy = targetEnergy > session.beatEnergy
    ? targetEnergy
    : Math.max(0, session.beatEnergy - safeDt * 3.2);

  for (const note of session.notes) {
    if (note.judged) continue;
    const late = session.elapsed - note.targetTime;
    if (late > KARAOKE_WINDOWS.good) {
      note.judged = true;
      note.rating = 'MISS';
      note.delta = Number(late.toFixed(4));
      session.missCount += 1;
      session.streak = 0;
      session.lastJudgment = {
        rating: 'MISS',
        delta: note.delta,
        at: session.elapsed,
        combo: 0,
      };
      events.push({ type: 'miss', noteIndex: note.index });
    }
  }

  if (session.notes.every((n) => n.judged)) {
    const summary = finishKaraokeSession(session);
    events.push({ type: 'finished', summary });
  }

  return { events };
}

export function hitKaraokeNote(session) {
  if (!session || session.finished || session.cancelled) {
    return { rating: 'NONE', hit: false, streak: session?.streak || 0, score: session?.score || 0, finished: Boolean(session?.finished), summary: session?.summary || null };
  }

  let closest = null;
  let bestAbs = Infinity;
  for (const note of session.notes) {
    if (note.judged) continue;
    const abs = Math.abs(session.elapsed - note.targetTime);
    if (abs < bestAbs) {
      bestAbs = abs;
      closest = note;
    }
  }

  if (!closest || bestAbs > KARAOKE_WINDOWS.missCatch) {
    return {
      rating: 'EMPTY',
      hit: false,
      noteIndex: -1,
      delta: null,
      streak: session.streak,
      score: session.score,
      finished: false,
      summary: null,
    };
  }

  const delta = Number((session.elapsed - closest.targetTime).toFixed(4));
  closest.judged = true;
  closest.delta = delta;

  let rating = 'MISS';
  let hit = false;
  if (bestAbs <= KARAOKE_WINDOWS.perfect) {
    rating = 'PERFECT';
    hit = true;
    session.perfectCount += 1;
    session.streak += 1;
    session.score += 100 + Math.min(100, (session.streak - 1) * 15);
  } else if (bestAbs <= KARAOKE_WINDOWS.good) {
    rating = 'GOOD';
    hit = true;
    session.goodCount += 1;
    session.streak += 1;
    session.score += 60 + Math.min(60, (session.streak - 1) * 10);
  } else {
    session.missCount += 1;
    session.streak = 0;
  }

  closest.rating = rating;
  if (session.streak > session.bestStreak) {
    session.bestStreak = session.streak;
  }
  session.lastJudgment = {
    rating,
    delta,
    at: session.elapsed,
    combo: session.streak,
  };

  let finished = false;
  let summary = null;
  if (session.notes.every((n) => n.judged)) {
    summary = finishKaraokeSession(session);
    finished = true;
  }

  return {
    rating,
    hit,
    noteIndex: closest.index,
    delta,
    streak: session.streak,
    score: session.score,
    finished,
    summary,
  };
}

export function pickCrowdLine(mood) {
  if (mood === 'ecstatic' || mood === 'cheer') {
    return {
      lena: LENA_CHEER_LINES[Math.floor(Math.random() * LENA_CHEER_LINES.length)],
      patron: PATRON_CHEER_LINES[Math.floor(Math.random() * PATRON_CHEER_LINES.length)],
    };
  }
  return {
    boris: BORIS_HECKLE_LINES[Math.floor(Math.random() * BORIS_HECKLE_LINES.length)],
  };
}

// ---------- 3D Procedural Stage Mic Stand Prop + Tossed Napkins ----------
export function buildKaraokeMicProp(scene) {
  const group = new THREE.Group();
  group.name = 'karaoke_mic_station';

  const stand = new THREE.Group();
  stand.position.set(KARAOKE_MIC_POS[0], 0, KARAOKE_MIC_POS[2]);
  stand.rotation.y = -Math.PI * 0.75; // Faces SW toward the jukebox corner & bar
  group.add(stand);

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.58,
    metalness: 0.65,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd0d4da,
    roughness: 0.2,
    metalness: 0.92,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9a74a,
    roughness: 0.26,
    metalness: 0.88,
  });
  const grillMat = new THREE.MeshStandardMaterial({
    color: 0xadb4be,
    roughness: 0.34,
    metalness: 0.85,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xffe49c,
    emissive: 0xffb347,
    emissiveIntensity: 1.8,
    roughness: 0.25,
  });

  // Weighted cast-iron round stage base + brass trim
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.19, 0.032, 24),
    ironMat
  );
  base.position.y = 0.016;
  base.castShadow = true;
  base.receiveShadow = true;
  stand.add(base);

  const baseRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.175, 0.006, 8, 28),
    brassMat
  );
  baseRim.rotation.x = Math.PI / 2;
  baseRim.position.y = 0.022;
  stand.add(baseRim);

  // Telescoping stand shaft & brass height clutch
  const lowerShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.018, 0.82, 12),
    ironMat
  );
  lowerShaft.position.y = 0.44;
  lowerShaft.castShadow = true;
  stand.add(lowerShaft);

  const clutch = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.048, 12),
    brassMat
  );
  clutch.position.y = 0.85;
  stand.add(clutch);

  const upperShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.010, 0.012, 0.62, 12),
    chromeMat
  );
  upperShaft.position.y = 1.15;
  upperShaft.castShadow = true;
  stand.add(upperShaft);

  // Swivel clamp + angled short boom arm
  const swivel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.04, 12),
    brassMat
  );
  swivel.rotation.z = Math.PI / 2;
  swivel.position.y = 1.44;
  stand.add(swivel);

  const boomPivot = new THREE.Group();
  boomPivot.position.set(0, 1.44, 0);
  boomPivot.rotation.x = -0.32;
  stand.add(boomPivot);

  const boomArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.34, 10),
    chromeMat
  );
  boomArm.rotation.x = Math.PI / 2;
  boomArm.position.set(0, 0, 0.06);
  boomPivot.add(boomArm);

  const counterweight = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 10, 10),
    brassMat
  );
  counterweight.position.set(0, 0, -0.11);
  boomPivot.add(counterweight);

  // Mic clip + vintage dynamic microphone
  const micGroup = new THREE.Group();
  micGroup.position.set(0, 0.02, 0.23);
  micGroup.rotation.x = 0.48;
  boomPivot.add(micGroup);

  const micBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.021, 0.014, 0.145, 14),
    ironMat
  );
  micBody.rotation.x = Math.PI / 2;
  micBody.position.z = -0.02;
  micGroup.add(micBody);

  const micLedRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.022, 0.0045, 8, 20),
    ledMat
  );
  micLedRing.position.z = 0.052;
  micGroup.add(micLedRing);

  const micHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 14, 12),
    grillMat
  );
  micHead.scale.set(1, 1, 1.12);
  micHead.position.z = 0.078;
  micGroup.add(micHead);

  // Small subtle stage spotlight cone & beat-reactive warm fill lamp
  const spotConeMat = new THREE.MeshBasicMaterial({
    color: 0xffc870,
    transparent: true,
    opacity: 0.055,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const spotCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.68, 2.55, 24, 1, true),
    spotConeMat
  );
  spotCone.position.set(KARAOKE_INTERACTABLE.pos[0] + 0.08, 1.28, KARAOKE_INTERACTABLE.pos[2] - 0.08);
  group.add(spotCone);

  const micLight = new THREE.PointLight(0xffbd64, 0.85, 3.0, 2);
  micLight.position.set(KARAOKE_MIC_POS[0] - 0.18, 2.05, KARAOKE_MIC_POS[2] + 0.18);
  group.add(micLight);

  // Pulsing golden floor interaction ring around the singer spot
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf4c45d,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.38, 0.46, 40),
    ringMat
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(KARAOKE_INTERACTABLE.pos[0], 0.013, KARAOKE_INTERACTABLE.pos[2]);
  group.add(ring);

  // Lightweight tossed napkin props (spawned only on heckle runs)
  const napkinGeo = new THREE.PlaneGeometry(0.18, 0.18, 2, 2);
  const posAttr = napkinGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    posAttr.setZ(i, (Math.sin(i * 2.1) * 0.025));
  }
  napkinGeo.computeVertexNormals();
  const napkinGroup = new THREE.Group();
  napkinGroup.name = 'karaoke_napkins';
  group.add(napkinGroup);
  const napkins = [];

  function spawnNapkinToss(fromPos, count = 3) {
    const sx = Number.isFinite(fromPos?.x) ? fromPos.x : 1.2;
    const sz = Number.isFinite(fromPos?.z) ? fromPos.z : 4.4;
    const n = clamp(Math.round(Number(count) || 3), 1, 6);
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xfaf4e8,
        roughness: 0.92,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(napkinGeo, mat);
      const flight = 0.85 + Math.random() * 0.35;
      const targetX = KARAOKE_INTERACTABLE.pos[0] + (Math.random() - 0.5) * 0.7;
      const targetZ = KARAOKE_INTERACTABLE.pos[2] + (Math.random() - 0.5) * 0.7;
      mesh.position.set(sx, 1.35 + Math.random() * 0.25, sz);
      napkinGroup.add(mesh);
      napkins.push({
        mesh,
        mat,
        age: -i * 0.14,
        flight,
        ttl: flight + 1.8,
        startX: sx,
        startY: mesh.position.y,
        startZ: sz,
        targetX,
        targetZ,
        arcH: 0.9 + Math.random() * 0.55,
        spinX: 4 + Math.random() * 5,
        spinY: 3 + Math.random() * 4,
      });
    }
  }

  function clearNapkins() {
    for (const np of napkins) {
      napkinGroup.remove(np.mesh);
      np.mat.dispose();
    }
    napkins.length = 0;
  }

  if (scene) {
    scene.add(group);
  }

  function update(t = 0, playerPos = null, beatEnergy = 0, dt = 0.016) {
    const time = Number.isFinite(t) ? t : 0;
    const beat = clamp(Number(beatEnergy) || 0, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.6);

    ledMat.emissiveIntensity = 1.2 + beat * 2.8 + pulse * 0.35;
    ledMat.emissive.setHex(beat > 0.65 ? 0x4cc2c9 : 0xffb347);
    spotConeMat.opacity = 0.04 + beat * 0.065 + pulse * 0.012;
    micLight.intensity = 0.7 + beat * 1.15;

    let near = 0;
    if (playerPos) {
      const px = Array.isArray(playerPos) ? playerPos[0] : playerPos.x;
      const pz = Array.isArray(playerPos) ? playerPos[2] : playerPos.z;
      const d = Math.hypot(px - KARAOKE_INTERACTABLE.pos[0], pz - KARAOKE_INTERACTABLE.pos[2]);
      if (d < KARAOKE_INTERACTABLE.radius + 0.85) {
        near = clamp((KARAOKE_INTERACTABLE.radius + 0.85 - d) / 1.4, 0, 1);
      }
    }
    ringMat.opacity = 0.07 + 0.04 * pulse + beat * 0.08 + near * (0.28 + 0.2 * pulse);
    const rScale = 1 + near * 0.06 * pulse + beat * 0.04;
    ring.scale.set(rScale, rScale, 1);

    const safeDt = clamp(Number(dt) || 0.016, 0, 0.1);
    for (let i = napkins.length - 1; i >= 0; i--) {
      const np = napkins[i];
      np.age += safeDt;
      if (np.age < 0) {
        np.mesh.visible = false;
        continue;
      }
      np.mesh.visible = true;
      if (np.age >= np.ttl) {
        napkinGroup.remove(np.mesh);
        np.mat.dispose();
        napkins.splice(i, 1);
        continue;
      }
      if (np.age <= np.flight) {
        const u = np.age / np.flight;
        np.mesh.position.x = lerp(np.startX, np.targetX, u);
        np.mesh.position.z = lerp(np.startZ, np.targetZ, u);
        np.mesh.position.y = lerp(np.startY, 0.04, u) + Math.sin(u * Math.PI) * np.arcH;
        np.mesh.rotation.x += np.spinX * safeDt;
        np.mesh.rotation.y += np.spinY * safeDt;
      } else {
        np.mesh.position.y = 0.02;
        np.mesh.rotation.x = -Math.PI / 2;
        const fadeU = (np.age - np.flight) / 1.8;
        np.mat.opacity = clamp(1 - fadeU, 0, 1);
      }
    }
  }

  return {
    group,
    colliders: [KARAOKE_COLLIDER],
    interactables: [KARAOKE_INTERACTABLE],
    update,
    spawnNapkinToss,
    reset: clearNapkins,
  };
}

// ---------- Interactive Rhythm Bar Overlay (Keyboard + Mouse + Touch) ----------
const LANE_W = 540;
const LANE_H = 148;
const HIT_X = 112;
const PX_PER_SEC = 230;

export class KaraokeOverlay {
  constructor(rootEl, sound = null) {
    this.rootEl = rootEl || document.body;
    this.sound = sound;
    this._open = false;
    this._active = null;
    this._buildDom();
  }

  _buildDom() {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'karaoke-backdrop hidden';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    this.backdrop.setAttribute('aria-label', 'Karaoke Mic Night');
    this.backdrop.innerHTML = `
      <div class="karaoke-card">
        <div class="karaoke-header">
          <div class="karaoke-title-block">
            <div class="karaoke-kicker">JUKEBOX CORNER • ბათუმი</div>
            <h2 class="karaoke-title">KARAOKE MIC NIGHT</h2>
          </div>
          <div class="karaoke-header-right">
            <span class="karaoke-bpm-pill">104 BPM</span>
            <button type="button" class="karaoke-close-btn" aria-label="Exit Karaoke (Esc)">✕</button>
          </div>
        </div>
        <div class="karaoke-stats">
          <div class="karaoke-chip"><span class="karaoke-chip-label">Score</span><strong class="karaoke-chip-val amber" data-k="score">0</strong></div>
          <div class="karaoke-chip"><span class="karaoke-chip-label">Combo</span><strong class="karaoke-chip-val teal" data-k="combo">0x</strong></div>
          <div class="karaoke-chip"><span class="karaoke-chip-label">Hits</span><strong class="karaoke-chip-val green" data-k="hits">0/12</strong></div>
          <div class="karaoke-chip"><span class="karaoke-chip-label">Song</span><strong class="karaoke-chip-val song" data-k="song">—</strong></div>
        </div>
        <div class="karaoke-lyrics">
          <div class="karaoke-lyric-prev"></div>
          <div class="karaoke-lyric-now"></div>
          <div class="karaoke-lyric-next"></div>
        </div>
        <div class="karaoke-lane-wrap">
          <canvas class="karaoke-canvas"></canvas>
          <div class="karaoke-result hidden">
            <div class="karaoke-result-card">
              <div class="karaoke-result-kicker"></div>
              <div class="karaoke-result-headline"></div>
              <p class="karaoke-result-summary"></p>
              <div class="karaoke-result-pills"></div>
              <button type="button" class="karaoke-done-btn">Done (Space)</button>
            </div>
          </div>
        </div>
        <button type="button" class="karaoke-sing-btn">♪ SING!</button>
        <div class="karaoke-footer">
          <div class="karaoke-hints">
            <span><kbd>Space</kbd> / <kbd>J</kbd> / <kbd>K</kbd> or Tap <strong>SING!</strong></span>
            <span><kbd>Esc</kbd> Leave Mic</span>
          </div>
          <span class="karaoke-source-tag"></span>
        </div>
      </div>
    `;

    this.rootEl.appendChild(this.backdrop);

    this.bpmPill = this.backdrop.querySelector('.karaoke-bpm-pill');
    this.titleEl = this.backdrop.querySelector('.karaoke-title');
    this.closeBtn = this.backdrop.querySelector('.karaoke-close-btn');
    this.scoreEl = this.backdrop.querySelector('[data-k="score"]');
    this.comboEl = this.backdrop.querySelector('[data-k="combo"]');
    this.hitsEl = this.backdrop.querySelector('[data-k="hits"]');
    this.songEl = this.backdrop.querySelector('[data-k="song"]');
    this.lyricPrev = this.backdrop.querySelector('.karaoke-lyric-prev');
    this.lyricNow = this.backdrop.querySelector('.karaoke-lyric-now');
    this.lyricNext = this.backdrop.querySelector('.karaoke-lyric-next');
    this.lyricsBox = this.backdrop.querySelector('.karaoke-lyrics');
    this.canvas = this.backdrop.querySelector('.karaoke-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.resultEl = this.backdrop.querySelector('.karaoke-result');
    this.resultCard = this.backdrop.querySelector('.karaoke-result-card');
    this.resultKicker = this.backdrop.querySelector('.karaoke-result-kicker');
    this.resultHeadline = this.backdrop.querySelector('.karaoke-result-headline');
    this.resultSummary = this.backdrop.querySelector('.karaoke-result-summary');
    this.resultPills = this.backdrop.querySelector('.karaoke-result-pills');
    this.doneBtn = this.backdrop.querySelector('.karaoke-done-btn');
    this.singBtn = this.backdrop.querySelector('.karaoke-sing-btn');
    this.sourceTag = this.backdrop.querySelector('.karaoke-source-tag');

    this.closeBtn.addEventListener('click', () => this.close());
    this.doneBtn.addEventListener('click', () => this._confirmResult());
    this.backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === this.backdrop) this.close();
    });
  }

  _configureCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(LANE_W * dpr);
    this.canvas.height = Math.round(LANE_H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  isOpen() {
    return this._open;
  }

  close() {
    const act = this._active;
    if (!act) {
      this._open = false;
      this.backdrop.classList.add('hidden');
      return;
    }
    const summary = act.session.summary || finishKaraokeSession(act.session, { cancelled: true });
    this._teardown(summary);
  }

  _confirmResult() {
    const act = this._active;
    if (!act || !act.session.summary) return;
    this._teardown(act.session.summary);
  }

  _teardown(payload) {
    const act = this._active;
    if (!act) return;
    this._active = null;
    this._open = false;

    if (act.rafId != null) cancelAnimationFrame(act.rafId);
    if (act.autoTimer != null) clearTimeout(act.autoTimer);
    if (act.pressTimer != null) clearTimeout(act.pressTimer);
    for (const fn of act.cleanups) fn();

    this.singBtn.classList.remove('is-pressed', 'is-disabled');
    this.singBtn.disabled = false;
    this.backdrop.classList.add('hidden');
    this.resultEl.classList.add('hidden');
    act.resolve(payload);
  }

  open({
    trackName = '',
    trackBpm = 0,
    isLiveCliamp = false,
    buzz = 0,
    getBeatEnergy = null,
    onJudge = null,
  } = {}) {
    if (this._active) this.close();

    const session = createKaraokeSession({
      trackName,
      trackBpm,
      isLiveCliamp,
      buzz,
    });

    this._configureCanvas();
    this.resultEl.classList.add('hidden');
    this.backdrop.classList.remove('hidden');
    this._open = true;

    this.titleEl.textContent = session.song.title.toUpperCase();
    this.bpmPill.textContent = session.isLiveCliamp ? `LIVE ~${session.bpm} BPM` : `${session.bpm} BPM`;
    this.sourceTag.textContent = session.isLiveCliamp
      ? `♪ Live cliamp${trackName ? `: ${trackName}` : ''}`
      : `♪ ${trackName || session.song.subtitle}`;
    this.sourceTag.classList.toggle('live', session.isLiveCliamp);
    this.songEl.textContent = session.isLiveCliamp ? 'LIVE' : session.song.id.split('_')[0].toUpperCase();
    this.singBtn.disabled = false;
    this.singBtn.classList.remove('is-disabled');

    return new Promise((resolve) => {
      const act = {
        session,
        resolve,
        rafId: null,
        autoTimer: null,
        pressTimer: null,
        lastTs: performance.now(),
        resultAt: 0,
        particles: [],
        ringFlash: 0,
        ringColor: '#f2be60',
        cleanups: [],
      };
      this._active = act;

      const triggerSing = () => {
        if (this._active !== act || session.finished) return;
        const res = hitKaraokeNote(session);
        this.singBtn.classList.add('is-pressed');
        if (act.pressTimer != null) clearTimeout(act.pressTimer);
        act.pressTimer = setTimeout(() => {
          act.pressTimer = null;
          this.singBtn.classList.remove('is-pressed');
        }, 110);

        if (res.rating === 'PERFECT') {
          this.sound?.playMicTap?.('PERFECT');
          act.ringFlash = 1.0;
          act.ringColor = '#6dff8e';
          this._burst(act, HIT_X, LANE_H * 0.52, '#6dff8e', 16);
        } else if (res.rating === 'GOOD') {
          this.sound?.playMicTap?.('GOOD');
          act.ringFlash = 0.78;
          act.ringColor = '#f2be60';
          this._burst(act, HIT_X, LANE_H * 0.52, '#f2be60', 10);
        } else if (res.rating === 'MISS') {
          this.sound?.playMicTap?.('MISS');
          act.ringFlash = 0.65;
          act.ringColor = '#e05344';
          this._burst(act, HIT_X, LANE_H * 0.52, '#e05344', 7);
        } else {
          this.sound?.playMicTap?.('EMPTY');
          act.ringFlash = 0.25;
          act.ringColor = '#cbb595';
        }

        if (res.rating !== 'EMPTY') onJudge?.(res, session);
        if (res.finished && res.summary) {
          this._showSummary(act, res.summary);
        }
      };

      const onKeyDown = (e) => {
        if (this._active !== act) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) this.close();
          return;
        }
        // Swallow E so opening/mashing E never closes karaoke accidentally.
        if (e.code === 'KeyE') {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        const isHitKey =
          e.code === 'Space' ||
          e.code === 'Enter' ||
          e.code === 'KeyJ' ||
          e.code === 'KeyK';
        if (isHitKey) {
          e.preventDefault();
          e.stopPropagation();
          if (e.repeat) return;
          if (session.summary) {
            if (performance.now() - act.resultAt >= 420) {
              this._confirmResult();
            }
            return;
          }
          triggerSing();
          return;
        }
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
          e.preventDefault();
          e.stopPropagation();
        }
      };

      const onSingPointer = (e) => {
        if (this._active !== act) return;
        e.preventDefault();
        if (session.summary) {
          if (performance.now() - act.resultAt >= 420) this._confirmResult();
          return;
        }
        triggerSing();
      };

      const onCanvasPointer = (e) => {
        if (this._active !== act || e.button !== 0) return;
        if (session.summary) {
          if (performance.now() - act.resultAt >= 420) this._confirmResult();
          return;
        }
        triggerSing();
      };

      window.addEventListener('keydown', onKeyDown, true);
      this.singBtn.addEventListener('pointerdown', onSingPointer);
      this.canvas.addEventListener('pointerdown', onCanvasPointer);
      act.cleanups.push(() => {
        window.removeEventListener('keydown', onKeyDown, true);
        this.singBtn.removeEventListener('pointerdown', onSingPointer);
        this.canvas.removeEventListener('pointerdown', onCanvasPointer);
      });

      const tick = (now) => {
        if (this._active !== act) return;
        const dt = clamp((now - act.lastTs) / 1000, 0.001, 0.05);
        act.lastTs = now;

        const beat = typeof getBeatEnergy === 'function' ? getBeatEnergy() : this.sound?.beatEnergy || 0;
        const { events } = tickKaraokeSession(session, dt, { beatEnergy: beat });
        for (const ev of events) {
          if (ev.type === 'miss') {
            this.sound?.playMicTap?.('MISS');
            act.ringFlash = 0.5;
            act.ringColor = '#e05344';
            onJudge?.({ rating: 'MISS', hit: false, streak: 0, noteIndex: ev.noteIndex }, session);
          } else if (ev.type === 'finished' && ev.summary) {
            this._showSummary(act, ev.summary);
          }
        }

        act.ringFlash = Math.max(0, act.ringFlash - dt * 3.4);
        for (let i = act.particles.length - 1; i >= 0; i--) {
          const p = act.particles[i];
          p.age += dt;
          if (p.age >= p.life) {
            act.particles.splice(i, 1);
            continue;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 220 * dt;
        }

        this._updateDomStats(session);
        this._renderLane(act, session);
        act.rafId = requestAnimationFrame(tick);
      };

      this._updateDomStats(session);
      this._renderLane(act, session);
      act.rafId = requestAnimationFrame(tick);
    });
  }

  _burst(act, x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 55 + Math.random() * 145;
      act.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        r: 2 + Math.random() * 3,
        color,
        age: 0,
        life: 0.32 + Math.random() * 0.25,
      });
    }
  }

  _updateDomStats(session) {
    this.scoreEl.textContent = String(session.score);
    this.comboEl.textContent = `${session.streak}x`;
    const hits = session.perfectCount + session.goodCount;
    this.hitsEl.textContent = `${hits}/${session.notes.length}`;

    const nextNote = session.notes.find((n) => !n.judged) || session.notes[session.notes.length - 1];
    const idx = nextNote ? nextNote.lyricIndex : 0;
    const lyrics = session.song.lyrics;
    this.lyricPrev.textContent = idx > 0 ? lyrics[idx - 1] : '';
    this.lyricNow.textContent = lyrics[idx] || '';
    this.lyricNext.textContent = idx + 1 < lyrics.length ? lyrics[idx + 1] : '♪ გაუმარჯოს ♪';

    const sway = session.buzzNorm > 0.15
      ? Math.sin(session.elapsed * 3.1) * session.buzzNorm * 6
      : 0;
    this.lyricsBox.style.transform = sway ? `translateX(${sway.toFixed(1)}px)` : '';
  }

  _showSummary(act, summary) {
    act.resultAt = performance.now();
    this.singBtn.disabled = true;
    this.singBtn.classList.add('is-disabled');

    const moodClass = summary.crowdMood === 'heckle' ? 'loss' : 'win';
    this.resultCard.className = `karaoke-result-card ${moodClass}`;
    this.resultKicker.textContent =
      summary.crowdMood === 'ecstatic'
        ? 'ENCORE! STANDING OVATION'
        : summary.crowdMood === 'cheer'
          ? 'THE CROWD LOVED IT'
          : 'ROUGH SET • BORIS GLARES';
    this.resultHeadline.textContent =
      summary.crowdMood === 'ecstatic'
        ? 'LEGEND!'
        : summary.crowdMood === 'cheer'
          ? 'CHEERS!'
          : 'NAPKINS!';
    this.resultSummary.textContent = summary.summary;

    const pills = [];
    if (summary.tips > 0) pills.push(`<span class="karaoke-pill pos">+${summary.tips}₾ Tips</span>`);
    if (summary.respectDelta > 0) pills.push(`<span class="karaoke-pill gold">+${summary.respectDelta} Rep</span>`);
    else if (summary.respectDelta < 0) pills.push(`<span class="karaoke-pill neg">${summary.respectDelta} Rep</span>`);
    pills.push(`<span class="karaoke-pill teal">${Math.round(summary.accuracy * 100)}% Hit</span>`);
    pills.push(`<span class="karaoke-pill gold">Best ${summary.bestStreak}x</span>`);
    this.resultPills.innerHTML = pills.join('');

    this.resultEl.classList.remove('hidden');
    act.autoTimer = setTimeout(() => {
      if (this._active === act) this._confirmResult();
    }, 3600);
  }

  _renderLane(act, session) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, LANE_W, LANE_H);

    // Warm dark stage lane backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, LANE_H);
    bg.addColorStop(0, '#1e140e');
    bg.addColorStop(0.5, '#120c08');
    bg.addColorStop(1, '#1a110b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, LANE_W, LANE_H);

    // Beat-reactive equalizer bars behind the lane
    const barCount = 26;
    const bw = LANE_W / barCount;
    for (let i = 0; i < barCount; i++) {
      const wave = 0.4 + 0.6 * Math.abs(Math.sin(session.elapsed * 5.2 + i * 0.55));
      const h = (14 + session.beatEnergy * 88) * wave;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(76, 194, 201, 0.14)' : 'rgba(242, 190, 96, 0.13)';
      ctx.fillRect(i * bw + 3, LANE_H - h, bw - 6, h);
    }

    // Center staff rail
    const cy = LANE_H * 0.52;
    ctx.fillStyle = 'rgba(242, 190, 96, 0.12)';
    ctx.fillRect(0, cy - 22, LANE_W, 44);
    ctx.strokeStyle = 'rgba(242, 190, 96, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, cy - 22);
    ctx.lineTo(LANE_W, cy - 22);
    ctx.moveTo(0, cy + 22);
    ctx.lineTo(LANE_W, cy + 22);
    ctx.stroke();

    // Hit zone ring (pulses with sound.beatEnergy)
    const ringR = 23 + session.beatEnergy * 7 + act.ringFlash * 5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(HIT_X, cy, ringR, 0, Math.PI * 2);
    ctx.fillStyle = act.ringFlash > 0.05
      ? `${act.ringColor}33`
      : `rgba(242, 190, 96, ${(0.1 + session.beatEnergy * 0.18).toFixed(3)})`;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = act.ringFlash > 0.05 ? act.ringColor : '#f2be60';
    ctx.stroke();

    // Target vertical guide line
    ctx.strokeStyle = 'rgba(255, 243, 221, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(HIT_X, 12);
    ctx.lineTo(HIT_X, LANE_H - 12);
    ctx.stroke();
    ctx.restore();

    // Approaching beat notes
    for (const note of session.notes) {
      const dt = note.targetTime - session.elapsed;
      const x = HIT_X + dt * PX_PER_SEC;
      if (x < -40 || x > LANE_W + 40) continue;

      if (note.judged) {
        if (note.rating === 'MISS') {
          ctx.save();
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = '#e05344';
          ctx.beginPath();
          ctx.arc(x, cy, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        continue;
      }

      const near = clamp(1 - Math.abs(dt) / 0.25, 0, 1);
      const r = 14 + near * 4;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, cy, r + 4, 0, Math.PI * 2);
      ctx.fillStyle = note.index % 4 === 0 ? 'rgba(76, 194, 201, 0.24)' : 'rgba(242, 190, 96, 0.22)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = note.index % 4 === 0 ? '#4cc2c9' : '#f2be60';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff3dd';
      ctx.stroke();

      ctx.fillStyle = '#18110c';
      ctx.font = '800 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('♪', x, cy + 0.5);
      ctx.restore();
    }

    // Particles
    for (const p of act.particles) {
      const alpha = clamp(1 - p.age / p.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating hit judgment callout
    if (session.lastJudgment) {
      const age = session.elapsed - session.lastJudgment.at;
      if (age >= 0 && age < 0.72) {
        const u = age / 0.72;
        const color =
          session.lastJudgment.rating === 'PERFECT'
            ? '#6dff8e'
            : session.lastJudgment.rating === 'GOOD'
              ? '#f2be60'
              : '#e05344';
        ctx.save();
        ctx.globalAlpha = clamp(1 - u * 1.15, 0, 1);
        ctx.font = '900 24px Impact, "Arial Narrow", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(18, 12, 8, 0.9)';
        const label =
          session.lastJudgment.combo >= 3 && session.lastJudgment.rating !== 'MISS'
            ? `${session.lastJudgment.rating} ${session.lastJudgment.combo}x!`
            : session.lastJudgment.rating;
        const jy = 26 - u * 14;
        ctx.strokeText(label, HIT_X, jy);
        ctx.fillStyle = color;
        ctx.fillText(label, HIT_X, jy);
        ctx.restore();
      }
    }
  }
}
