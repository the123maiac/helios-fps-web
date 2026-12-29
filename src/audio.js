// Helios FPS — Pure WebAudio API procedural synthesizer.
// Zero external audio files, zero build step, safe in headless/Node environments.

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.volume = 0.7;
    this.unlocked = false;

    // Continuous storm hum loop
    this.stormGain = null;
    this.stormFilter = null;
    this.stormSource = null;

    // Footstep throttling
    this._lastStepMs = 0;
  }

  _canUseAudio() {
    return typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  }

  unlock() {
    if (!this._canUseAudio()) return false;
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      try {
        this.ctx = new Ctx();
      } catch {
        return false;
      }

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;

      this.compressor.connect(this.master);
      this.master.connect(this.ctx.destination);

      this.noiseBuffer = this._createNoiseBuffer(1.2);
      this._initStormLoop();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    return true;
  }

  _createNoiseBuffer(seconds) {
    const rate = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(rate * seconds));
    const buf = this.ctx.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  _initStormLoop() {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 140;
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.start();

    this.stormSource = src;
    this.stormFilter = filter;
    this.stormGain = gain;
  }

  _ready() {
    if (!this.ctx || !this.compressor) return false;
    if (this.ctx.state === 'suspended') return false;
    return true;
  }

  setVolume(v) {
    const n = Number(v);
    this.volume = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.7;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  _tone(type, fStart, fEnd, dur, peakGain, delay = 0) {
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, fStart), t0);
    if (fEnd !== fStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(0.006, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise(filterType, fStart, fEnd, q, dur, peakGain, delay = 0) {
    if (!this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, fStart), t0);
    if (fEnd !== fStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), t0 + dur);
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(0.004, dur * 0.15));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.start(t0, Math.random() * 0.5, dur + 0.03);
  }

  playShot(weaponId = 'pulse_rifle') {
    if (!this._ready()) return;
    const jitter = 0.96 + Math.random() * 0.08;
    switch (weaponId) {
      case 'sidearm':
        this._noise('bandpass', 2400 * jitter, 650, 1.0, 0.095, 0.34);
        this._tone('triangle', 260 * jitter, 88, 0.08, 0.28);
        this._noise('highpass', 3600, 1800, 0.7, 0.04, 0.14);
        break;
      case 'rapid_smg':
        this._noise('bandpass', 2100 * jitter, 520, 0.9, 0.075, 0.28);
        this._tone('square', 195 * jitter, 72, 0.055, 0.16);
        break;
      case 'scattergun':
        this._noise('lowpass', 2800 * jitter, 240, 0.6, 0.29, 0.62);
        this._noise('highpass', 1800, 900, 0.7, 0.12, 0.32);
        this._tone('sawtooth', 145 * jitter, 38, 0.20, 0.42);
        // Crisp pump rack echo
        this._noise('bandpass', 1400, 2200, 2.2, 0.055, 0.14, 0.20);
        this._noise('bandpass', 2100, 1100, 2.0, 0.05, 0.12, 0.27);
        break;
      case 'longshot':
        this._noise('lowpass', 5200 * jitter, 280, 0.5, 0.38, 0.68);
        this._noise('bandpass', 2800, 720, 1.1, 0.28, 0.36, 0.04);
        this._tone('sawtooth', 220 * jitter, 42, 0.26, 0.45);
        this._tone('sine', 110, 52, 0.34, 0.28);
        break;
      case 'pulse_rifle':
      default:
        this._noise('bandpass', 2600 * jitter, 580, 0.85, 0.125, 0.38);
        this._tone('sawtooth', 320 * jitter, 78, 0.09, 0.24);
        this._tone('sine', 960 * jitter, 240, 0.05, 0.10);
        break;
    }
  }

  playHit(isHeadshot = false, shieldBroken = false, shieldHit = false) {
    if (!this._ready()) return;
    if (shieldBroken) {
      // Iconic crystalline blue shield shatter!
      this._noise('highpass', 3200, 1100, 0.9, 0.22, 0.38);
      this._tone('sine', 1960, 740, 0.16, 0.24);
      this._tone('triangle', 2640, 1080, 0.18, 0.18, 0.025);
      this._tone('sine', 3120, 1320, 0.20, 0.14, 0.05);
    } else if (shieldHit) {
      this._tone('sine', 1420, 960, 0.07, 0.16);
      this._tone('triangle', 2140, 1460, 0.055, 0.09);
    } else {
      this._tone('triangle', 320, 170, 0.055, 0.18);
    }

    if (isHeadshot) {
      // Crisp bright gold headshot ding
      this._tone('sine', 1760, 1760, 0.11, 0.26);
      this._tone('sine', 2637, 2637, 0.14, 0.22, 0.015);
    }
  }

  playElim() {
    if (!this._ready()) return;
    this._tone('triangle', 523.25, 523.25, 0.09, 0.24, 0.0);
    this._tone('triangle', 783.99, 783.99, 0.14, 0.26, 0.065);
    this._tone('sine', 1046.5, 1046.5, 0.22, 0.20, 0.12);
    this._noise('highpass', 4200, 2600, 1.0, 0.08, 0.10, 0.06);
  }

  playReload() {
    if (!this._ready()) return;
    this._noise('bandpass', 1800, 900, 2.4, 0.045, 0.18, 0.0);
    this._tone('triangle', 480, 260, 0.04, 0.10, 0.02);
    this._noise('bandpass', 2400, 1400, 2.0, 0.05, 0.20, 0.22);
    this._tone('square', 680, 880, 0.035, 0.09, 0.25);
  }

  playFootstep(sprint = false) {
    if (!this._ready()) return;
    const now = performance.now ? performance.now() : Date.now();
    const minGap = sprint ? 235 : 340;
    if (now - this._lastStepMs < minGap) return;
    this._lastStepMs = now;
    const p = 0.88 + Math.random() * 0.24;
    this._noise('lowpass', (sprint ? 780 : 540) * p, 180, 0.7, 0.06, sprint ? 0.12 : 0.075);
    this._tone('sine', 95 * p, 52, 0.05, sprint ? 0.09 : 0.05);
  }

  playJump() {
    if (!this._ready()) return;
    this._noise('bandpass', 380, 960, 0.8, 0.09, 0.12);
    this._tone('sine', 120, 220, 0.08, 0.09);
  }

  playLoot(tier = 1) {
    if (!this._ready()) return;
    const t = Math.max(1, Math.min(4, Math.round(Number(tier) || 1)));
    const bases = [440, 523.25, 659.25, 783.99];
    const base = bases[t - 1];
    this._tone('sine', base, base * 1.01, 0.11, 0.16, 0.0);
    this._tone('triangle', base * 1.25, base * 1.25, 0.13, 0.15, 0.055);
    if (t >= 3) {
      this._tone('sine', base * 1.5, base * 1.5, 0.18, 0.16, 0.10);
    }
    if (t >= 4) {
      this._tone('sine', base * 2.0, base * 2.0, 0.26, 0.18, 0.145);
    }
  }

  playPing() {
    if (!this._ready()) return;
    this._tone('sine', 1180, 1560, 0.08, 0.16, 0.0);
    this._tone('sine', 1560, 1560, 0.14, 0.12, 0.06);
  }

  playHeal() {
    if (!this._ready()) return;
    this._tone('sine', 392, 523.25, 0.18, 0.15, 0.0);
    this._tone('sine', 523.25, 659.25, 0.20, 0.16, 0.10);
    this._tone('triangle', 659.25, 783.99, 0.24, 0.16, 0.20);
  }

  playUiClick() {
    if (!this._ready()) return;
    this._tone('sine', 920, 620, 0.032, 0.10);
  }

  playRankUp() {
    if (!this._ready()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this._tone('triangle', n, n, 0.34, 0.20, idx * 0.085);
      this._tone('sine', n * 2, n * 2, 0.30, 0.08, idx * 0.085);
    });
  }

  playVictory() {
    if (!this._ready()) return;
    const chord = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    chord.forEach((n, idx) => {
      this._tone('triangle', n, n, 0.55 - idx * 0.04, 0.18, idx * 0.07);
      this._tone('sine', n * 0.5, n * 0.5, 0.65, 0.12, idx * 0.07);
    });
  }

  setStormHum(intensity = 0) {
    if (!this.stormGain || !this.stormFilter || !this.ctx) return;
    const k = Math.max(0, Math.min(1, Number(intensity) || 0));
    const t = this.ctx.currentTime;
    this.stormGain.gain.setTargetAtTime(k * 0.22, t, 0.12);
    this.stormFilter.frequency.setTargetAtTime(120 + k * 420, t, 0.14);
  }
}

export const audio = new AudioEngine();
