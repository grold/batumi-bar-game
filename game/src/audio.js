// Procedural Web Audio engine + live local cliamp MP3 stream (via /api/cliamp/*).

export const LIVE_CLIAMP_TRACK_ID = 0;
const TOTAL_TRACKS = 4;

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.cliampGain = null;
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

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicPlaying && this.trackIndex !== LIVE_CLIAMP_TRACK_ID ? 0.28 : 0;
    this.musicGain.connect(this.master);

    this.cliampGain = this.ctx.createGain();
    this.cliampGain.gain.value = this.musicPlaying && this.trackIndex === LIVE_CLIAMP_TRACK_ID ? 0.95 : 0;
    this.cliampGain.connect(this.master);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.68;
    this.sfxGain.connect(this.master);

    this.ambientGain = this.ctx.createGain();
    // Keep pub noise bed silent while streaming real cliamp music so zero hiss competes with it.
    this.ambientGain.gain.value = this.trackIndex === LIVE_CLIAMP_TRACK_ID ? 0 : 0.025;
    this.ambientGain.connect(this.master);

    this._initCliampElement();
    this.noiseBuffer = this._createNoiseBuffer(2.0);
    this._startAmbientMurmur();
    this._startSequencer();
    this.unlocked = true;

    if (this.trackIndex === LIVE_CLIAMP_TRACK_ID && this.musicPlaying) {
      this._startCliampStream();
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
    this.cliampSource = this.ctx.createMediaElementSource(el);
    this.cliampAnalyser = this.ctx.createAnalyser();
    this.cliampAnalyser.fftSize = 128;
    this.cliampBins = new Uint8Array(this.cliampAnalyser.frequencyBinCount);
    this.cliampSource.connect(this.cliampAnalyser);
    this.cliampAnalyser.connect(this.cliampGain);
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

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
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
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.setTargetAtTime(play && !isLive ? 0.28 : 0, this.ctx.currentTime, 0.08);
    }
    if (this.ctx && this.cliampGain) {
      this.cliampGain.gain.setTargetAtTime(play && isLive ? 0.95 : 0, this.ctx.currentTime, 0.08);
    }
    if (this.ctx && this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(play && isLive ? 0 : 0.025, this.ctx.currentTime, 0.12);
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

  playFootstep(drunkFactor = 0, sprint = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const base = 92 + (Math.random() - 0.5) * 28 + drunkFactor * 16;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.075);
    const vol = (sprint ? 0.22 : 0.13) + drunkFactor * 0.05;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playCashDing() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this._playTone(1320, 'sine', 0.12, 0.24, now, this.sfxGain, 4800);
    this._playTone(1760, 'sine', 0.34, 0.22, now + 0.07, this.sfxGain, 4800);
  }

  playGlassClink() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this._playTone(2680, 'sine', 0.22, 0.16, now, this.sfxGain, 6400);
    this._playTone(3420, 'sine', 0.18, 0.11, now + 0.015, this.sfxGain, 6400);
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

  playCheers() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 987.77].forEach((f, idx) => {
      this._playTone(f, 'triangle', 0.52, 0.16, now + idx * 0.045, this.sfxGain, 2600);
    });
    this.playGlassClink();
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
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(isLive ? 0 : 0.28, this.ctx.currentTime, 0.15);
    }
    if (this.cliampGain) {
      this.cliampGain.gain.setTargetAtTime(isLive ? 0.95 : 0, this.ctx.currentTime, 0.15);
    }
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(isLive ? 0 : 0.025, this.ctx.currentTime, 0.15);
    }
  }
}
