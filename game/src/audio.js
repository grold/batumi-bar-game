// Procedural Web Audio engine + live local cliamp MP3 stream (via /api/cliamp/*).
import { computeSpatialAudio, INDOOR_LPF_HZ } from './spatial_audio.js';

export const LIVE_CLIAMP_TRACK_ID = 0;
const TOTAL_TRACKS = 4;
const BASE_MUSIC_GAIN = 0.28;
const BASE_CLIAMP_GAIN = 0.95;
const BASE_AMBIENT_GAIN = 0.025;
const BASE_SEA_GAIN = 0.14;
const BASE_TV_GAIN = 0.012;
const BASE_RAIN_GAIN = 1.0;

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.cliampGain = null;
    this.jukeboxFilter = null;
    this.jukeboxPanner = null;
    this.jukeboxSpatialGain = null;
    this.tvGain = null;
    this.tvPanner = null;
    this.seaGain = null;
    this.seaPanner = null;
    this.seaFilter = null;
    this.rainGain = null;
    this.rainFilter = null;
    this.sfxGain = null;
    this.ambientGain = null;
    this.muted = false;
    this.trackIndex = 1; // 0 = Live cliamp, 1 = Warm Bar Jazz, 2 = Synth Pub, 3 = Classic Rock Bass
    this.userChoseTrack = false;
    this.musicPlaying = true;
    this.stepTimer = null;
    this.step = 0;
    this.lastAlertTime = 0;
    this.beatEnergy = 0;
    this.unlocked = false;
    this.noiseBuffer = null;
    this.seaNoiseBuffer = null;
    this._cliampDetached = false;
    this._gullCooldown = 3.5;
    this.lastSpatialState = {
      jukeboxGain: 1,
      jukeboxPan: 0,
      jukeboxFilterHz: INDOOR_LPF_HZ,
      tvGain: 0,
      tvPan: 0,
      seaGain: 0,
      seaPan: 0,
      gullGain: 0,
      rainGain: 0,
      rainIntensity: 0,
      facadeMuffle: 0,
      outsideFactor: 0,
      surface: 'wood',
      outside: false,
    };

    this.cliampEl = null;
    this.cliampSource = null;
    this.cliampAnalyser = null;
    this.cliampBins = null;
    this.cliampStatus = {
      online: false,
      state: 'offline',
      title: '',
      artist: '',
      album: '',
      position: 0,
      duration: 0,
      index: 0,
      queueLength: 0,
      shuffle: false,
      listeners: 0,
      hasArt: false,
      artKey: '',
    };
    this._pollCliamp();
    this._statusTimer = setInterval(() => this._pollCliamp(), 3000);
  }

  async _pollCliamp() {
    try {
      const res = await fetch('/api/cliamp/status', { cache: 'no-store' });
      if (!res.ok) throw new Error('status unavailable');
      const data = await res.json();
      this.cliampStatus = {
        online: Boolean(data.online),
        state: String(data.state || 'offline'),
        title: String(data.title || ''),
        artist: String(data.artist || ''),
        album: String(data.album || ''),
        position: Number(data.position || 0),
        duration: Number(data.duration || 0),
        index: Number(data.index || 0),
        queueLength: Number(data.queueLength || 0),
        shuffle: Boolean(data.shuffle),
        listeners: Number(data.listeners || 0),
        hasArt: Boolean(data.hasArt),
        artKey: String(data.artKey || ''),
      };
    } catch {
      this.cliampStatus = {
        online: false, state: 'offline', title: '', artist: '', album: '',
        position: 0, duration: 0, index: 0, queueLength: 0, shuffle: false,
        listeners: 0, hasArt: false, artKey: '',
      };
    }
  }

  async fetchCliampQueue() {
    const res = await fetch('/api/cliamp/queue', { cache: 'no-store' });
    if (!res.ok) throw new Error('queue unavailable');
    return await res.json();
  }

  async controlCliamp(action, index = undefined) {
    const payload = index !== undefined ? { action, index } : { action };
    const res = await fetch('/api/cliamp/control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('control failed');
    const data = await res.json();
    // Ensure Live cliamp is selected whenever user controls the queue from Jukebox
    if (action !== 'shuffle' && (action !== 'toggle' || this.cliampStatus.state !== 'playing')) {
      this.setTrack(LIVE_CLIAMP_TRACK_ID, true);
    }
    setTimeout(() => this._pollCliamp(), 260);
    return data;
  }

  getTrackLabel(tracks) {
    if (this.trackIndex === LIVE_CLIAMP_TRACK_ID) {
      if (!this.cliampStatus.online) return 'Live cliamp (offline)';
      const parts = [this.cliampStatus.artist, this.cliampStatus.title].filter(Boolean).join(' — ');
      if (this.cliampStatus.state === 'playing') {
        return parts ? `cliamp: ${parts}` : 'Live cliamp';
      }
      return parts ? `cliamp (${this.cliampStatus.state}): ${parts}` : `Live cliamp (${this.cliampStatus.state})`;
    }
    return tracks[this.trackIndex]?.name || 'Warm Bar Jazz';
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.trackIndex === LIVE_CLIAMP_TRACK_ID && this.musicPlaying) {
        this._startCliampStream();
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    // Prefer live cliamp automatically if it is actively playing when the player starts.
    if (!this.userChoseTrack && this.cliampStatus.online && this.cliampStatus.state === 'playing') {
      this.trackIndex = LIVE_CLIAMP_TRACK_ID;
    }

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.72;
    this.master.connect(this.ctx.destination);

    this.jukeboxFilter = this.ctx.createBiquadFilter();
    this.jukeboxFilter.type = 'lowpass';
    this.jukeboxFilter.frequency.value = INDOOR_LPF_HZ;
    this.jukeboxFilter.Q.value = 0.7;

    this.jukeboxSpatialGain = this.ctx.createGain();
    this.jukeboxSpatialGain.gain.value = 1.0;

    this.jukeboxPanner = this._createStereoPanner();
    this.jukeboxFilter.connect(this.jukeboxPanner || this.jukeboxSpatialGain);
    if (this.jukeboxPanner) {
      this.jukeboxPanner.connect(this.jukeboxSpatialGain);
    }
    this.jukeboxSpatialGain.connect(this.master);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicPlaying && this.trackIndex !== LIVE_CLIAMP_TRACK_ID ? BASE_MUSIC_GAIN : 0;
    this.musicGain.connect(this.jukeboxFilter);

    this.cliampGain = this.ctx.createGain();
    this.cliampGain.gain.value = this.musicPlaying && this.trackIndex === LIVE_CLIAMP_TRACK_ID ? BASE_CLIAMP_GAIN : 0;
    this.cliampGain.connect(this.jukeboxFilter);

    this.tvGain = this.ctx.createGain();
    this.tvGain.gain.value = 0;
    this.tvPanner = this._createStereoPanner();
    this.tvGain.connect(this.tvPanner || this.master);
    if (this.tvPanner) {
      this.tvPanner.connect(this.master);
    }

    this.seaGain = this.ctx.createGain();
    this.seaGain.gain.value = 0;
    this.seaPanner = this._createStereoPanner();
    this.seaGain.connect(this.seaPanner || this.master);
    if (this.seaPanner) {
      this.seaPanner.connect(this.master);
    }

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    this.rainGain.connect(this.master);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.68;
    this.sfxGain.connect(this.master);

    this.ambientGain = this.ctx.createGain();
    // Keep pub noise bed silent while streaming real cliamp music so zero hiss competes with it.
    this.ambientGain.gain.value = this.trackIndex === LIVE_CLIAMP_TRACK_ID ? 0 : BASE_AMBIENT_GAIN;
    this.ambientGain.connect(this.master);

    this._initCliampElement();
    this.noiseBuffer = this._createNoiseBuffer(2.0);
    this.seaNoiseBuffer = this._createSeamlessSeaNoiseBuffer(4.0);
    this._startAmbientMurmur();
    this._startSeaAmbience();
    this._startRainAmbience();
    this._startTvMurmur();
    this._startSequencer();
    this.unlocked = true;

    if (this.trackIndex === LIVE_CLIAMP_TRACK_ID && this.musicPlaying) {
      this._startCliampStream();
    }
  }

  _createStereoPanner() {
    if (!this.ctx || typeof this.ctx.createStereoPanner !== 'function') return null;
    try {
      const p = this.ctx.createStereoPanner();
      p.pan.value = 0;
      return p;
    } catch {
      return null;
    }
  }

  _initCliampElement() {
    if (this.cliampEl || !this.ctx) return;
    const el = document.createElement('audio');
    el.preload = 'none';
    el.crossOrigin = 'anonymous';
    el.addEventListener('error', () => {
      // Quietly avoid stuck silence if bridge is temporarily unreachable.
      if (this.trackIndex === LIVE_CLIAMP_TRACK_ID && !this.cliampStatus.online && this.musicPlaying) {
        this.setTrack(1, true);
      }
    });
    this.cliampEl = el;
    try {
      this.cliampSource = this.ctx.createMediaElementSource(el);
      this.cliampAnalyser = this.ctx.createAnalyser();
      this.cliampAnalyser.fftSize = 128;
      this.cliampBins = new Uint8Array(this.cliampAnalyser.frequencyBinCount);
      this.cliampSource.connect(this.cliampAnalyser);
      this.cliampAnalyser.connect(this.cliampGain);
      this._cliampDetached = false;
    } catch {
      // Fall back to direct <audio> element playback if CORS/routing blocks Web Audio capture.
      this.cliampSource = null;
      this.cliampAnalyser = null;
      this.cliampBins = null;
      this._cliampDetached = true;
      el.muted = this.muted;
      el.volume = this.musicPlaying && this.trackIndex === LIVE_CLIAMP_TRACK_ID ? 0.68 : 0;
    }
  }

  _startCliampStream() {
    if (!this.cliampEl) return;
    const targetSrc = `/api/cliamp/stream?t=${Date.now()}`;
    if (!this.cliampEl.src || this.cliampEl.paused) {
      this.cliampEl.src = targetSrc;
      this.cliampEl.play().catch(() => {});
    }
  }

  _stopCliampStream() {
    if (!this.cliampEl) return;
    this.cliampEl.pause();
    this.cliampEl.removeAttribute('src');
    try { this.cliampEl.load(); } catch {}
  }

  _createNoiseBuffer(seconds) {
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 2.8;
    }
    return buffer;
  }

  _createSeamlessSeaNoiseBuffer(seconds) {
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * seconds);
    const fadeLen = Math.min(Math.floor(sampleRate * 0.45), Math.floor(len * 0.25));
    const total = len + fadeLen;
    const raw = new Float32Array(total);
    let last = 0;
    for (let i = 0; i < total; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.028 * white) / 1.028;
      raw[i] = last * 3.1;
    }
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      if (i < fadeLen) {
        const t = i / fadeLen;
        const a = Math.sin(t * Math.PI * 0.5);
        const b = Math.cos(t * Math.PI * 0.5);
        data[i] = raw[i] * a + raw[len + i] * b;
      } else {
        data[i] = raw[i];
      }
    }
    return buffer;
  }

  _startAmbientMurmur() {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.85;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.22;
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    src.connect(filter);
    filter.connect(this.ambientGain);
    src.start();
  }

  _startSeaAmbience() {
    if (!this.seaNoiseBuffer || !this.seaGain) return;
    // Black Sea wave bed: slow rolling low-pass surf modulated by wave LFO.
    const src = this.ctx.createBufferSource();
    src.buffer = this.seaNoiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 310;
    filter.Q.value = 0.65;
    this.seaFilter = filter;

    const freqLfo = this.ctx.createOscillator();
    const freqLfoGain = this.ctx.createGain();
    freqLfo.frequency.value = 0.12;
    freqLfoGain.gain.value = 185;
    freqLfo.connect(freqLfoGain);
    freqLfoGain.connect(filter.frequency);
    freqLfo.start();

    const swell = this.ctx.createGain();
    swell.gain.value = 0.72;
    const swellLfo = this.ctx.createOscillator();
    const swellLfoGain = this.ctx.createGain();
    swellLfo.frequency.value = 0.12;
    swellLfoGain.gain.value = 0.26;
    swellLfo.connect(swellLfoGain);
    swellLfoGain.connect(swell.gain);
    swellLfo.start();

    src.connect(filter);
    filter.connect(swell);
    swell.connect(this.seaGain);
    src.start();
  }

  _startRainAmbience() {
    if (!this.noiseBuffer || !this.rainGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 0.55;
    this.rainFilter = filter;

    src.connect(filter);
    filter.connect(this.rainGain);
    src.start();
  }

  _startTvMurmur() {
    if (!this.tvGain) return;
    // Noise-free warm low broadcast hum/cadence (zero hiss competing with music).
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    oscA.type = 'triangle';
    oscB.type = 'sine';
    oscA.frequency.value = 138;
    oscB.frequency.value = 214;

    const mixA = this.ctx.createGain();
    const mixB = this.ctx.createGain();
    mixA.gain.value = 0.55;
    mixB.gain.value = 0.35;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    filter.Q.value = 1.1;

    const cadence = this.ctx.createGain();
    cadence.gain.value = 0.65;
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 2.9;
    lfoGain.gain.value = 0.28;
    lfo.connect(lfoGain);
    lfoGain.connect(cadence.gain);
    lfo.start();

    oscA.connect(mixA);
    oscB.connect(mixB);
    mixA.connect(filter);
    mixB.connect(filter);
    filter.connect(cadence);
    cadence.connect(this.tvGain);
    oscA.start();
    oscB.start();
  }

  updateSpatial({
    playerPos,
    playerYaw = 0,
    cameraYaw = undefined,
    outside = undefined,
    jukeboxPos = undefined,
    tvPos = undefined,
    rainIntensity = 0,
    dt = 0.016,
  } = {}) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.2, dt) : 0.016;
    const state = computeSpatialAudio({
      playerPos,
      playerYaw,
      cameraYaw,
      outside,
      jukeboxPos,
      tvPos,
      rainIntensity,
    });
    this.lastSpatialState = state;

    if (!this.ctx || !this.unlocked) return state;
    const now = this.ctx.currentTime;
    const isLive = this.trackIndex === LIVE_CLIAMP_TRACK_ID;
    const isLivePlaying = isLive && this.musicPlaying && this.cliampStatus.state === 'playing';

    if (this.jukeboxSpatialGain) {
      this.jukeboxSpatialGain.gain.setTargetAtTime(state.jukeboxGain, now, 0.08);
    }
    if (this.jukeboxPanner) {
      this.jukeboxPanner.pan.setTargetAtTime(state.jukeboxPan, now, 0.08);
    }
    if (this.jukeboxFilter) {
      this.jukeboxFilter.frequency.setTargetAtTime(state.jukeboxFilterHz, now, 0.16);
    }
    if (this._cliampDetached && this.cliampEl) {
      this.cliampEl.muted = this.muted;
      const vol = this.musicPlaying && isLive ? 0.68 * state.jukeboxGain : 0;
      this.cliampEl.volume = Math.max(0, Math.min(1, vol));
    }

    // Never compete with live cliamp indoors; keep TV hum silent outdoors or during live stream.
    const tvTarget = isLivePlaying ? 0 : state.tvGain * BASE_TV_GAIN;
    if (this.tvGain) {
      this.tvGain.gain.setTargetAtTime(tvTarget, now, 0.12);
    }
    if (this.tvPanner) {
      this.tvPanner.pan.setTargetAtTime(state.tvPan, now, 0.08);
    }

    // Fade indoor pub murmur out when live cliamp is active or when stepping outside.
    const ambientTarget =
      isLive || !this.musicPlaying ? 0 : BASE_AMBIENT_GAIN * (1 - state.facadeMuffle);
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(ambientTarget, now, 0.14);
    }

    // Strictly 0.0 well inside the bar so zero wave noise enters indoors.
    const seaTarget = state.seaGain * BASE_SEA_GAIN;
    if (this.seaGain) {
      this.seaGain.gain.setTargetAtTime(seaTarget, now, seaTarget === 0 ? 0.12 : 0.22);
    }
    if (this.seaPanner) {
      this.seaPanner.pan.setTargetAtTime(state.seaPan, now, 0.18);
    }

    const rainTarget = (state.rainGain || 0) * BASE_RAIN_GAIN;
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(rainTarget, now, rainTarget === 0 ? 0.16 : 0.28);
    }
    if (this.rainFilter) {
      const indoor = (state.outsideFactor || 0) < 0.2;
      this.rainFilter.frequency.setTargetAtTime(indoor ? 980 : 1850, now, 0.22);
    }

    // Subtle distant Batumi gulls when outdoors along the boulevard.
    const rain = state.rainIntensity || 0;
    if (!this.muted && this.ctx.state === 'running' && state.gullGain > 0.05) {
      this._gullCooldown -= safeDt;
      if (this._gullCooldown <= 0) {
        this._playDistantGull(state.gullGain);
        this._gullCooldown = (6.5 + Math.random() * 7.0) * (1 + rain * 1.15);
      }
    } else if (state.gullGain <= 0.05) {
      this._gullCooldown = Math.min(this._gullCooldown, 3.0);
    }

    return state;
  }

  _playDistantGull(strength = 1.0) {
    if (!this.ctx || this.muted) return;
    const g = Math.max(0, Math.min(1, strength));
    if (g < 0.05) return;
    const now = this.ctx.currentTime;
    const calls = Math.random() < 0.45 ? 2 : 1;
    const baseFreq = 1950 + Math.random() * 480;
    const dest = this._createStereoPanner();
    if (dest) {
      dest.pan.value = (Math.random() * 2 - 1) * 0.78;
      dest.connect(this.master);
    }
    const target = dest || this.master;

    for (let i = 0; i < calls; i++) {
      const t = now + i * (0.28 + Math.random() * 0.08);
      const dur = 0.22 + Math.random() * 0.08;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * 1.16, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.96, t + dur * 0.35);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, t + dur);
      filter.type = 'bandpass';
      filter.frequency.value = baseFreq;
      filter.Q.value = 3.0;
      const peak = 0.022 * g * (i === 0 ? 1 : 0.75);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(target);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    }
    if (dest) {
      setTimeout(() => {
        try { dest.disconnect(); } catch {}
      }, 900);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
    if (this._cliampDetached && this.cliampEl) {
      this.cliampEl.muted = this.muted;
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setTrack(index, play = true) {
    this.userChoseTrack = true;
    this.trackIndex = ((index % TOTAL_TRACKS) + TOTAL_TRACKS) % TOTAL_TRACKS;
    this.musicPlaying = play;
    this.step = 0;
    const isLive = this.trackIndex === LIVE_CLIAMP_TRACK_ID;
    const outsideFactor = this.lastSpatialState?.facadeMuffle || 0;
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.setTargetAtTime(play && !isLive ? BASE_MUSIC_GAIN : 0, this.ctx.currentTime, 0.08);
    }
    if (this.ctx && this.cliampGain) {
      this.cliampGain.gain.setTargetAtTime(play && isLive ? BASE_CLIAMP_GAIN : 0, this.ctx.currentTime, 0.08);
    }
    if (this.ctx && this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(
        play && !isLive ? BASE_AMBIENT_GAIN * (1 - outsideFactor) : 0,
        this.ctx.currentTime,
        0.12
      );
    }
    if (this._cliampDetached && this.cliampEl) {
      this.cliampEl.volume = play && isLive ? 0.68 * (this.lastSpatialState?.jukeboxGain ?? 1) : 0;
    }
    if (this.unlocked) {
      if (play && isLive) {
        this._startCliampStream();
      } else {
        this._stopCliampStream();
      }
      this.playUiTick();
      this._restartSequencer();
    }
  }

  nextTrack() {
    this.setTrack((this.trackIndex + 1) % TOTAL_TRACKS, true);
    return this.trackIndex;
  }

  _getStepMs() {
    const bpms = [96, 92, 114, 122];
    const bpm = bpms[this.trackIndex] || 96;
    return (60000 / bpm) / 2; // 8th-note steps
  }

  _startSequencer() {
    if (this.stepTimer) clearInterval(this.stepTimer);
    this.stepTimer = setInterval(() => this._tickMusic(), this._getStepMs());
  }

  _restartSequencer() {
    if (!this.ctx) return;
    this._startSequencer();
  }

  _tickMusic() {
    if (!this.ctx || !this.musicPlaying || this.muted || this.ctx.state !== 'running') return;
    if (this.trackIndex === LIVE_CLIAMP_TRACK_ID) return;
    const now = this.ctx.currentTime;
    const s = this.step % 16;

    if (this.trackIndex === 1) {
      // Warm Bar Jazz: walking upright bass + Rhodes chords + brushed ride
      const bassNotes = [110, 0, 130.8, 0, 146.8, 0, 138.6, 0, 98, 0, 123.5, 0, 130.8, 0, 116.5, 0];
      const bn = bassNotes[s];
      if (bn) this._playTone(bn, 'triangle', 0.26, 0.34, now, this.musicGain, 320);

      if (s === 0 || s === 6 || s === 10) {
        const chord = s === 0 ? [220, 261.6, 329.6, 392] : s === 6 ? [196, 246.9, 293.7, 349.2] : [174.6, 220, 261.6, 329.6];
        chord.forEach((f) => this._playTone(f, 'sine', 0.42, 0.085, now, this.musicGain, 900));
        this.beatEnergy = 0.7;
      }
      if (s % 2 === 0 || s === 7 || s === 15) {
        this._playHat(0.035, 0.055, now, this.musicGain, 4800);
      }
      if (s === 4 || s === 12) {
        this._playTone(170, 'triangle', 0.08, 0.07, now, this.musicGain, 400);
      }
    } else if (this.trackIndex === 2) {
      // Synth Pub: twilight analog arpeggio + sub pulse
      const arp = [220, 261.6, 329.6, 392, 329.6, 261.6, 196, 246.9, 174.6, 220, 261.6, 349.2, 261.6, 220, 196, 246.9];
      this._playTone(arp[s], 'sawtooth', 0.14, 0.09, now, this.musicGain, 1150);
      if (s % 4 === 0) {
        this._playKick(now, 0.36, this.musicGain);
        const sub = s < 8 ? 55 : s < 12 ? 43.65 : 49;
        this._playTone(sub, 'sine', 0.36, 0.28, now, this.musicGain, 180);
        this.beatEnergy = 1.0;
      }
      if (s % 4 === 2) {
        this._playHat(0.06, 0.09, now, this.musicGain, 6200);
      }
      if (s === 4 || s === 12) {
        this._playSnare(now, 0.14, this.musicGain);
      }
    } else {
      // Classic Rock Bass: gritty pub bassline & stomp
      const riff = [82.4, 82.4, 98, 82.4, 110, 0, 98, 82.4, 73.4, 73.4, 82.4, 98, 110, 110, 98, 73.4];
      const f = riff[s];
      if (f) {
        this._playTone(f, 'sawtooth', 0.16, 0.22, now, this.musicGain, 480);
        this._playTone(f * 2, 'square', 0.11, 0.05, now, this.musicGain, 700);
      }
      if (s % 4 === 0 || s === 10) {
        this._playKick(now, 0.42, this.musicGain);
        this.beatEnergy = 0.95;
      }
      if (s === 4 || s === 12) {
        this._playSnare(now, 0.24, this.musicGain);
      }
      this._playHat(0.03, 0.05, now, this.musicGain, 5400);
    }

    this.step++;
  }

  decayBeat(dt) {
    if (this.trackIndex === LIVE_CLIAMP_TRACK_ID && this.musicPlaying && !this.muted && this.cliampAnalyser && this.cliampBins) {
      this.cliampAnalyser.getByteFrequencyData(this.cliampBins);
      let bass = 0;
      for (let i = 0; i < 6; i++) bass += this.cliampBins[i];
      const norm = Math.min(1, bass / (6 * 190));
      this.beatEnergy = Math.max(norm, this.beatEnergy - dt * 3.0);
      return this.beatEnergy;
    }
    this.beatEnergy = Math.max(0, this.beatEnergy - dt * 3.4);
    return this.beatEnergy;
  }

  _playTone(freq, type, dur, vol, time, dest, lpFreq = 2400) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.value = lpFreq;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  _playKick(time, vol, dest) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.14);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.2);
  }

  _playSnare(time, vol, dest) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1100;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(time);
    src.stop(time + 0.15);
  }

  _playHat(vol, dur, time, dest, freq) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(time);
    src.stop(time + dur + 0.02);
  }

  playUiTick() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this._playTone(880, 'triangle', 0.045, 0.12, now, this.sfxGain, 3200);
  }

  playFootstep(drunkFactor = 0, sprint = false, surface = 'wood') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const drunk = Math.max(0, Math.min(1, Number(drunkFactor) || 0));
    const isStone = surface === 'stone';
    const jitter = (Math.random() - 0.5) * (isStone ? 34 : 24);
    const volScale = (sprint ? 1.38 : 1.0) + drunk * 0.24;

    if (isStone) {
      // Crisp coastal travertine/stone paver tap (Batumi Boulevard)
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(192 + jitter, now);
      osc.frequency.exponentialRampToValueAtTime(84, now + 0.048);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11 * volScale, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.056);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.065);

      if (this.noiseBuffer) {
        const grit = this.ctx.createBufferSource();
        grit.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 2150 + jitter * 8;
        filter.Q.value = 1.9;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.001, now);
        nGain.gain.linearRampToValueAtTime(0.11 * volScale, now + 0.003);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
        grit.connect(filter);
        filter.connect(nGain);
        nGain.connect(this.sfxGain);
        grit.start(now);
        grit.stop(now + 0.05);
      }
      return;
    }

    // Warm hollow walnut floorboard tap inside Pinta Bar (+ occasional soft creak)
    const base = 104 + jitter + drunk * 14;
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.078);
    lp.type = 'lowpass';
    lp.frequency.value = 440;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.145 * volScale, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);

    if (this.noiseBuffer) {
      const knock = this.ctx.createBufferSource();
      knock.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 640 + jitter * 4;
      filter.Q.value = 2.6;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.07 * volScale, now + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
      knock.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      knock.start(now);
      knock.stop(now + 0.045);
    }

    if (Math.random() < 0.2) {
      const creak = this.ctx.createOscillator();
      const cFilter = this.ctx.createBiquadFilter();
      const cGain = this.ctx.createGain();
      creak.type = 'sawtooth';
      const cf = 245 + Math.random() * 55;
      creak.frequency.setValueAtTime(cf, now + 0.015);
      creak.frequency.exponentialRampToValueAtTime(cf * 0.72, now + 0.095);
      cFilter.type = 'bandpass';
      cFilter.frequency.value = 520;
      cFilter.Q.value = 5.0;
      cGain.gain.setValueAtTime(0.0001, now + 0.015);
      cGain.gain.linearRampToValueAtTime(0.018 * volScale, now + 0.03);
      cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      creak.connect(cFilter);
      cFilter.connect(cGain);
      cGain.connect(this.sfxGain);
      creak.start(now + 0.015);
      creak.stop(now + 0.11);
    }
  }

  playCashDing() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this._playTone(1320, 'sine', 0.12, 0.24, now, this.sfxGain, 4800);
    this._playTone(1760, 'sine', 0.34, 0.22, now + 0.07, this.sfxGain, 4800);
  }

  playGlassClink(intensity = 1.0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const k = Math.max(0.3, Math.min(1.4, Number(intensity) || 1.0));
    const jitter = 0.96 + Math.random() * 0.08;
    // Crystalline multi-partial glass chime
    this._playTone(2580 * jitter, 'sine', 0.26, 0.14 * k, now, this.sfxGain, 7200);
    this._playTone(3690 * jitter, 'sine', 0.22, 0.10 * k, now + 0.008, this.sfxGain, 7600);
    this._playTone(5240 * jitter, 'sine', 0.14, 0.055 * k, now + 0.014, this.sfxGain, 8400);
    // Subtle second micro-rim touch
    this._playTone(2820 * jitter, 'sine', 0.15, 0.06 * k, now + 0.055, this.sfxGain, 7000);
  }

  playChachaPour() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Rising glug pulses as grape spirit fills a small crystal shot glass
    const glugs = [
      { t: 0.0, f0: 290, f1: 410, d: 0.085, v: 0.14 },
      { t: 0.105, f0: 340, f1: 475, d: 0.08, v: 0.15 },
      { t: 0.205, f0: 410, f1: 560, d: 0.078, v: 0.14 },
      { t: 0.295, f0: 480, f1: 635, d: 0.07, v: 0.11 },
    ];
    for (const g of glugs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(g.f0, now + g.t);
      osc.frequency.exponentialRampToValueAtTime(g.f1, now + g.t + g.d);
      gain.gain.setValueAtTime(0.0001, now + g.t);
      gain.gain.linearRampToValueAtTime(g.v, now + g.t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + g.t + g.d + 0.02);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + g.t);
      osc.stop(now + g.t + g.d + 0.03);
    }
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1150, now);
      filter.frequency.linearRampToValueAtTime(2650, now + 0.36);
      filter.Q.value = 2.4;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.11, now + 0.06);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.43);
    }
    setTimeout(() => this.playGlassClink(0.85), 360);
  }

  playBeerPour() {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.linearRampToValueAtTime(2400, now + 0.58);
    filter.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.7);
    this.playGlassClink();
  }

  playGulp() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.16;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320 - i * 40, t);
      osc.frequency.exponentialRampToValueAtTime(115, t + 0.13);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.28, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.16);
    }
  }

  playBurp() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(112, now);
    osc.frequency.linearRampToValueAtTime(76, now + 0.14);
    osc.frequency.linearRampToValueAtTime(92, now + 0.24);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.42);
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 2.6;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  playSnackCrunch() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (this.noiseBuffer) {
      [0, 0.065, 0.14].forEach((offset, idx) => {
        const t = now + offset;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1850 + idx * 420;
        filter.Q.value = 1.9;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.11, t + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        src.start(t, Math.random() * 0.4, 0.055);
      });
    } else {
      this._playTone(1240, 'triangle', 0.04, 0.08, now, this.sfxGain, 2600);
    }
  }

  playCoasterFlick(landed = true) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Crisp finger snap flick
    this._playTone(520, 'triangle', 0.055, 0.14, now, this.sfxGain, 2200);
    this._playTone(980, 'sine', 0.03, 0.07, now + 0.008, this.sfxGain, 3200);
    // Soft cardboard tap when landing on the wood rim
    const landAt = now + 0.24;
    if (landed) {
      this._playTone(260, 'sine', 0.06, 0.11, landAt, this.sfxGain, 900);
      this._playTone(740, 'triangle', 0.045, 0.06, landAt + 0.015, this.sfxGain, 1800);
    } else {
      this._playTone(190, 'sawtooth', 0.07, 0.08, landAt, this.sfxGain, 700);
      this._playTone(155, 'triangle', 0.06, 0.06, landAt + 0.07, this.sfxGain, 600);
    }
  }

  playCheers() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this._playTone(f, 'triangle', 0.56, 0.15, now + idx * 0.042, this.sfxGain, 2800);
    });
    this.playGlassClink(1.0);
    setTimeout(() => this.playGlassClink(0.72), 110);
    if (this.noiseBuffer) {
      // Soft celebratory table clap bursts
      [0.05, 0.19, 0.31].forEach((offset, idx) => {
        const t = now + offset;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1150 + idx * 180;
        filter.Q.value = 1.4;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.09, t + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.058);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        src.start(t);
        src.stop(t + 0.07);
      });
    }
  }

  playCrowdGroan() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(620, now);
      filter.frequency.exponentialRampToValueAtTime(280, now + 0.95);
      filter.Q.value = 1.5;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 1.05);
    }
    this._playTone(233.08, 'sawtooth', 0.55, 0.08, now + 0.05, this.sfxGain, 520);
    this._playTone(174.61, 'triangle', 0.72, 0.1, now + 0.18, this.sfxGain, 420);
  }

  playMicTap(rating = 'GOOD') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (rating === 'PERFECT') {
      this._playTone(587.33, 'triangle', 0.16, 0.16, now, this.sfxGain, 3200);
      this._playTone(880, 'sine', 0.22, 0.14, now + 0.02, this.sfxGain, 4200);
    } else if (rating === 'GOOD') {
      this._playTone(440, 'triangle', 0.13, 0.13, now, this.sfxGain, 2600);
    } else if (rating === 'MISS') {
      this._playTone(135, 'sawtooth', 0.14, 0.11, now, this.sfxGain, 420);
    } else {
      this._playTone(260, 'sine', 0.05, 0.06, now, this.sfxGain, 1100);
    }
  }

  playCrowdCheer(mood = 'cheer') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (mood === 'heckle') {
      this._playTone(190, 'sawtooth', 0.26, 0.12, now, this.sfxGain, 520);
      this._playTone(148, 'sawtooth', 0.34, 0.11, now + 0.14, this.sfxGain, 460);
      return;
    }
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(680, now);
      filter.frequency.exponentialRampToValueAtTime(mood === 'ecstatic' ? 1550 : 1450, now + 0.45);
      filter.frequency.exponentialRampToValueAtTime(920, now + 1.2);
      filter.Q.value = 1.05;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(mood === 'ecstatic' ? 0.3 : 0.24, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (mood === 'ecstatic' ? 1.35 : 1.05));
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 1.4);
    }
    const notes = mood === 'ecstatic'
      ? [523.25, 659.25, 783.99, 1046.5]
      : [392.0, 493.88, 587.33, 783.99];
    notes.forEach((f, idx) => {
      this._playTone(f, 'triangle', 0.42, 0.12, now + 0.05 + idx * 0.055, this.sfxGain, 2600);
    });
  }

  playBouncerAlert() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastAlertTime < 1.2) return;
    this.lastAlertTime = now;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.setValueAtTime(1860, now + 0.11);
    osc.frequency.setValueAtTime(1480, now + 0.22);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  playPunchSwing() {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.10);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.20);
    filter.Q.value = 1.8;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  playPunchHit() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Heavy low body thump
    const thump = this.ctx.createOscillator();
    const tGain = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(155, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    tGain.gain.setValueAtTime(0.001, now);
    tGain.gain.linearRampToValueAtTime(0.55, now + 0.01);
    tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    thump.connect(tGain);
    tGain.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.18);
    // Crisp slap transient
    if (this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1450;
      f.Q.value = 1.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.45, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.10);
      n.connect(f);
      f.connect(g);
      g.connect(this.sfxGain);
      n.start(now);
      n.stop(now + 0.12);
    }
  }

  playNpcOof(pitch = 1.0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime + 0.04;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(98 * pitch, now + 0.18);
    filter.type = 'bandpass';
    filter.frequency.value = 540 * pitch;
    filter.Q.value = 2.2;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playEndDrop(kind = 'wasted') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(0.04, now, 0.25);
    }
    if (this.cliampGain && this.trackIndex === LIVE_CLIAMP_TRACK_ID) {
      this.cliampGain.gain.setTargetAtTime(0.12, now, 0.25);
    }
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const startFreq = kind === 'busted' ? 210 : 140;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 1.15);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 1.0);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.4);
  }

  restoreMusic() {
    if (!this.ctx || !this.musicPlaying) return;
    const isLive = this.trackIndex === LIVE_CLIAMP_TRACK_ID;
    const outsideFactor = this.lastSpatialState?.facadeMuffle || 0;
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(isLive ? 0 : BASE_MUSIC_GAIN, this.ctx.currentTime, 0.15);
    }
    if (this.cliampGain) {
      this.cliampGain.gain.setTargetAtTime(isLive ? BASE_CLIAMP_GAIN : 0, this.ctx.currentTime, 0.15);
    }
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(
        isLive ? 0 : BASE_AMBIENT_GAIN * (1 - outsideFactor),
        this.ctx.currentTime,
        0.15
      );
    }
    if (this._cliampDetached && this.cliampEl) {
      this.cliampEl.volume = isLive ? 0.68 * (this.lastSpatialState?.jukeboxGain ?? 1) : 0;
    }
  }
}
