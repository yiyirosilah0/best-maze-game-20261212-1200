// audio.js — every sound is synthesized live with WebAudio: dripping
// water, a low flooded-hall drone, soft splashing footsteps, glassy shard
// chimes, sonar pings and the gate's deep bell. No audio files at all.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ambientStarted = false;
  }

  // Browsers only allow audio after a gesture; main.js calls this on the
  // first key press or click.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    // A gentle feedback echo makes the ruins feel enormous.
    this.echo = this.ctx.createDelay(1.2);
    this.echo.delayTime.value = 0.34;
    const echoGain = this.ctx.createGain();
    echoGain.gain.value = 0.32;
    const echoFilter = this.ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = 1400;
    this.echo.connect(echoFilter).connect(echoGain).connect(this.echo);
    const wet = this.ctx.createGain();
    wet.gain.value = 0.5;
    this.echo.connect(wet).connect(this.master);
    this.master.connect(this.ctx.destination);
    this.startAmbience();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.85;
  }

  now() { return this.ctx ? this.ctx.currentTime : 0; }

  tone({ freq = 440, end = null, type = 'sine', dur = 0.2, vol = 0.2, delay = 0, echo = 0 }) {
    if (!this.ctx) return;
    const t0 = this.now() + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (end !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    if (echo > 0) {
      const send = this.ctx.createGain();
      send.gain.value = echo;
      gain.connect(send).connect(this.echo);
    }
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.15, vol = 0.15, delay = 0, freq = 900, q = 0.8, type = 'bandpass' }) {
    if (!this.ctx) return;
    const t0 = this.now() + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  startAmbience() {
    if (!this.ctx || this.ambientStarted) return;
    this.ambientStarted = true;
    // Two detuned low sines: the flooded hall breathing.
    for (const [freq, vol] of [[55, 0.05], [55.7, 0.04], [110.4, 0.018]]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.value = vol;
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.07 + Math.random() * 0.05;
      lfoGain.gain.value = vol * 0.55;
      lfo.connect(lfoGain).connect(gain.gain);
      osc.connect(gain).connect(this.master);
      osc.start();
      lfo.start();
    }
    const drip = () => {
      if (!this.ctx) return;
      this.tone({
        freq: 1400 + Math.random() * 900, end: 500, type: 'sine',
        dur: 0.14, vol: 0.045, echo: 0.9,
      });
      this._dripTimer = setTimeout(drip, 1800 + Math.random() * 5200);
    };
    this._dripTimer = setTimeout(drip, 900);
  }

  // --- Gameplay cues -----------------------------------------------------

  step(wading = true) {
    this.noise({ dur: 0.09, vol: wading ? 0.05 : 0.03, freq: 500 + Math.random() * 300, q: 0.6 });
  }

  dash() {
    this.noise({ dur: 0.22, vol: 0.09, freq: 1600, q: 0.5, type: 'highpass' });
  }

  bump() {
    this.tone({ freq: 120, end: 70, type: 'triangle', dur: 0.1, vol: 0.08 });
  }

  shard(index = 0) {
    const scale = [880, 1108.7, 1318.5, 1760];
    const base = scale[Math.min(index, scale.length - 1)];
    this.tone({ freq: base, type: 'sine', dur: 0.55, vol: 0.16, echo: 0.7 });
    this.tone({ freq: base * 2, type: 'sine', dur: 0.35, vol: 0.06, delay: 0.03, echo: 0.7 });
    this.tone({ freq: base * 1.5, type: 'triangle', dur: 0.4, vol: 0.07, delay: 0.09, echo: 0.5 });
  }

  oil() {
    this.tone({ freq: 392, type: 'triangle', dur: 0.18, vol: 0.12 });
    this.tone({ freq: 587.3, type: 'triangle', dur: 0.28, vol: 0.12, delay: 0.09, echo: 0.4 });
  }

  marker() {
    this.tone({ freq: 1567.98, type: 'sine', dur: 0.3, vol: 0.07, echo: 0.8 });
  }

  sonar() {
    this.tone({ freq: 2093, end: 1568, type: 'sine', dur: 0.7, vol: 0.1, echo: 1 });
    this.tone({ freq: 2093, end: 1568, type: 'sine', dur: 0.7, vol: 0.05, delay: 0.38, echo: 1 });
  }

  wispNear() {
    this.tone({ freq: 233, end: 466, type: 'sawtooth', dur: 0.4, vol: 0.025 });
  }

  caught() {
    this.tone({ freq: 311, end: 82, type: 'sawtooth', dur: 0.5, vol: 0.16, echo: 0.5 });
    this.noise({ dur: 0.35, vol: 0.12, freq: 700, q: 0.7 });
  }

  gateLocked() {
    this.tone({ freq: 196, type: 'square', dur: 0.16, vol: 0.05 });
    this.tone({ freq: 185, type: 'square', dur: 0.22, vol: 0.05, delay: 0.14 });
  }

  gateOpen() {
    for (const [i, freq] of [261.6, 392, 523.3, 783.99].entries()) {
      this.tone({ freq, type: 'triangle', dur: 0.9, vol: 0.13, delay: i * 0.11, echo: 0.8 });
    }
    this.tone({ freq: 130.8, type: 'sine', dur: 1.6, vol: 0.18, echo: 0.6 });
  }

  levelClear() {
    const notes = [523.3, 659.3, 784, 1046.5, 1318.5];
    notes.forEach((freq, i) => {
      this.tone({ freq, type: 'triangle', dur: 0.7, vol: 0.14, delay: i * 0.13, echo: 0.7 });
    });
    this.tone({ freq: 261.6, type: 'sine', dur: 1.8, vol: 0.14, echo: 0.5 });
  }

  gameOver() {
    const notes = [392, 329.6, 261.6, 196];
    notes.forEach((freq, i) => {
      this.tone({ freq, type: 'triangle', dur: 0.8, vol: 0.13, delay: i * 0.24, echo: 0.8 });
    });
  }

  uiClick() {
    this.tone({ freq: 740, type: 'sine', dur: 0.07, vol: 0.06 });
  }

  uiHover() {
    this.tone({ freq: 988, type: 'sine', dur: 0.05, vol: 0.03 });
  }
}
