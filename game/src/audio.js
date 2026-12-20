// Synthesised audio: turboprop drone, wind, sample hiss, static and thunder.
// No audio files — everything is Web Audio oscillators and filtered noise.

export class AshlineAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(engineFilter);
    this.engineOsc2.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();

    // Wind + ash hiss: looped noise through bandpass filters.
    const noise = this.makeNoiseSource();
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 600;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0;
    noise.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);

    const hiss = this.makeNoiseSource();
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'highpass';
    hissFilter.frequency.value = 3800;
    this.hissGain = ctx.createGain();
    this.hissGain.gain.value = 0.0;
    hiss.connect(hissFilter);
    hissFilter.connect(this.hissGain);
    this.hissGain.connect(this.master);
  }

  makeNoiseSource() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  update(state) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = state.engineDead ? 0 : 0.35 + state.throttle * 0.85;
    const choked = 1 - state.ashLoad / 220;
    this.engineOsc.frequency.setTargetAtTime(52 * rpm * choked + 8, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(104 * rpm * choked + 12, t, 0.08);
    this.engineGain.gain.setTargetAtTime(state.engineDead ? 0.004 : 0.05 + state.throttle * 0.05, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.09, state.speedKts / 2600), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(380 + state.speedKts * 3.4, t, 0.2);
    this.hissGain.gain.setTargetAtTime(state.zone === 'clean' ? 0 : 0.012 + state.sampleRate * 0.02, t, 0.12);
  }

  beep(freq, seconds, gainValue) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainValue, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
  }

  ringChime() { this.beep(880, 0.18, 0.08); setTimeout(() => this.beep(1318, 0.24, 0.07), 90); }
  rtbChime() { this.beep(659, 0.2, 0.08); setTimeout(() => this.beep(988, 0.3, 0.08), 140); }
  warning() { this.beep(392, 0.16, 0.06); }

  thunder() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = this.makeNoiseSource();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(70, ctx.currentTime + 1.6);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.8);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.stop(ctx.currentTime + 1.9);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
