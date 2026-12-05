/* Procedural Web Audio API Synthesizer */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});

  class AudioManager {
    constructor(storage) {
      this.storage = storage;
      this.ctx = null;
      this.noiseBuffer = null;
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.createNoiseBuffer();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => { });
      }
    }

    createNoiseBuffer() {
      if (!this.ctx) return;
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }

    getGain() {
      const s = this.storage.data.settings;
      if (s.muted) return 0;
      return Math.max(0, Math.min(1, s.volume / 100));
    }

    playUI(type = 'click') {
      const vol = this.getGain();
      if (!vol || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.connect(g);
      g.connect(this.ctx.destination);
      if (type === 'click') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(920, now + 0.055);
        g.gain.setValueAtTime(vol * 0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.start(now);
        osc.stop(now + 0.07);
      } else if (type === 'panel') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(360, now);
        osc.frequency.exponentialRampToValueAtTime(680, now + 0.09);
        g.gain.setValueAtTime(vol * 0.12, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (type === 'ready') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(780, now + 0.07);
        g.gain.setValueAtTime(vol * 0.18, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.23);
      }
    }

    playShot(modelType = 'ar', distance = 0) {
      const vol = this.getGain();
      if (!vol || !this.ctx || !this.noiseBuffer) return;
      const atten = Math.max(0.06, 1 - distance / 75);
      const master = vol * 0.32 * atten;
      const now = this.ctx.currentTime;

      // Noise burst
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      const g = this.ctx.createGain();

      let dur = 0.11, freq = 1100, punchFreq = 160;
      if (modelType === 'smg') { dur = 0.075; freq = 1650; punchFreq = 220; }
      else if (modelType === 'shotgun') { dur = 0.24; freq = 620; punchFreq = 95; }
      else if (modelType === 'dmr') { dur = 0.18; freq = 1400; punchFreq = 135; }
      else if (modelType === 'lmg') { dur = 0.14; freq = 880; punchFreq = 120; }

      filter.frequency.setValueAtTime(freq, now);
      filter.Q.value = 0.9;
      g.gain.setValueAtTime(master, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + dur + 0.01);

      // Low-end mechanical punch
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(punchFreq, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + dur * 0.8);
      og.gain.setValueAtTime(master * 0.65, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.85);
      osc.connect(og);
      og.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur);
    }

    playHit(isKill = false, isHead = false) {
      const vol = this.getGain();
      if (!vol || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = isKill ? 'triangle' : 'sine';
      const baseFreq = isHead ? 1850 : (isKill ? 980 : 1380);
      osc.frequency.setValueAtTime(baseFreq, now);
      if (isKill) osc.frequency.setValueAtTime(isHead ? 2200 : 1320, now + 0.055);
      g.gain.setValueAtTime(vol * (isKill ? 0.28 : (isHead ? 0.24 : 0.18)), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (isKill ? 0.22 : 0.07));
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + (isKill ? 0.24 : 0.08));
    }

    playReload() {
      const vol = this.getGain();
      if (!vol || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.setValueAtTime(480, now + 0.12);
      g.gain.setValueAtTime(vol * 0.1, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.21);
    }

    playReloadComplete() {
      const vol = this.getGain();
      if (!vol || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.setValueAtTime(860, now + 0.05);
      g.gain.setValueAtTime(vol * 0.1, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    }

    playExplosion(distance = 0) {
      const vol = this.getGain();
      if (!vol || !this.ctx || !this.noiseBuffer) return;
      const atten = Math.max(0.08, 1 - distance / 120);
      const master = vol * 0.55 * atten;
      const now = this.ctx.currentTime;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(540, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(master, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.54);

      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(98, now);
      osc.frequency.exponentialRampToValueAtTime(24, now + 0.48);
      og.gain.setValueAtTime(master * 0.72, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.connect(og);
      og.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.52);
    }
  }

  ns.AudioManager = AudioManager;
})();
