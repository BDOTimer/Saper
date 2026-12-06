// ===== Звук: полностью синтезированный WebAudio (без внешних файлов) =====
export class SoundManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this.music = null;
    this.muted = false;
    this.noiseBuf = null;
    this.musicOn = false;
    this.musicStep = 0;
    this.musicNext = 0;
  }

  /** Инициализация по первому жесту пользователя (политика автовоспроизведения) */
  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);

      this.sfx = this.ctx.createGain();
      this.sfx.gain.value = 0.75;
      this.sfx.connect(this.master);

      this.music = this.ctx.createGain();
      this.music.gain.value = 0.16;
      this.music.connect(this.master);

      // Буфер белого шума для перкуссии и взрывов
      const len = this.ctx.sampleRate * 1.2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.musicOn = true;
      this.musicNext = this.ctx.currentTime + 0.1;
    } catch (e) { /* звук недоступен — игра работает без него */ }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  // --- низкоуровневые помощники ---
  envGain(t0, a, peak, d) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    return g;
  }

  noise(t0, peak, dur, filterFreq, filterQ = 1, type = 'lowpass') {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 1;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = filterFreq; f.Q.value = filterQ;
    const g = this.envGain(t0, 0.005, peak, dur);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t0); src.stop(t0 + dur + 0.05);
    return f;
  }

  tone(t0, freq, endFreq, peak, dur, type = 'sine', dest) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
    const g = this.envGain(t0, 0.008, peak, dur);
    o.connect(g).connect(dest || this.sfx);
    o.start(t0); o.stop(t0 + dur + 0.05);
    return o;
  }

  // --- игровые события ---
  shot() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 320, 60, 0.5, 0.16, 'square');
    this.noise(t, 0.35, 0.1, 2400);
  }

  enemyShot() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 190, 50, 0.3, 0.2, 'square');
    this.noise(t, 0.2, 0.12, 1200);
  }

  explosion(size = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noise(t, 0.55 * size, 0.5 * size, 700, 1);
    this.tone(t, 120, 28, 0.6 * size, 0.45 * size, 'sine');
    this.noise(t, 0.25 * size, 0.25, 3000, 1, 'highpass');
  }

  ricochet() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 1800 + Math.random() * 800, 300, 0.14, 0.09, 'triangle');
  }

  hitMetal() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 700, 200, 0.3, 0.1, 'triangle');
    this.noise(t, 0.15, 0.06, 3200, 1, 'highpass');
  }

  hitPlayer() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 90, 40, 0.6, 0.3, 'sine');
    this.noise(t, 0.3, 0.18, 900);
  }

  pickup() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784].forEach((f, i) => this.tone(t + i * 0.07, f, f, 0.22, 0.15, 'triangle'));
  }

  upgrade() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => this.tone(t + i * 0.09, f, f, 0.24, 0.22, 'triangle'));
  }

  click() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 900, 500, 0.18, 0.06, 'square');
  }

  waveStart() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 196, 196, 0.3, 0.3, 'square');
    this.tone(t + 0.2, 262, 262, 0.3, 0.3, 'square');
    this.tone(t + 0.4, 392, 392, 0.35, 0.5, 'square');
  }

  alarm() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 440, 330, 0.3, 0.4, 'sawtooth');
    this.tone(t + 0.45, 440, 330, 0.3, 0.4, 'sawtooth');
  }

  crush() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noise(t, 0.2, 0.08, 1600);
  }

  /** Простой чиптюн-луп: бас + арпеджио, вызывается каждый кадр */
  updateMusic() {
    if (!this.ctx || !this.musicOn || this.muted) return;
    const bpm = 112;
    const stepDur = 60 / bpm / 2; // восьмые
    while (this.musicNext < this.ctx.currentTime + 0.25) {
      const t = this.musicNext;
      const s = this.musicStep % 16;
      // Басовая линия
      const bass = [55, 0, 55, 0, 65.4, 0, 55, 0, 49, 0, 49, 0, 65.4, 0, 73.4, 0][s];
      if (bass) this.tone(t, bass, bass * 0.99, 0.5, stepDur * 0.9, 'triangle', this.music);
      // Арпеджио
      const arp = [220, 277, 330, 277, 220, 277, 330, 415, 196, 247, 294, 247, 196, 247, 294, 370][s];
      if (arp && Math.random() < 0.85) this.tone(t, arp, arp, 0.16, stepDur * 0.7, 'square', this.music);
      // Хэт
      if (s % 4 === 2) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const f = this.ctx.createBiquadFilter();
        f.type = 'highpass'; f.frequency.value = 7000;
        const g = this.envGain(t, 0.003, 0.12, 0.05);
        src.connect(f).connect(g).connect(this.music);
        src.start(t); src.stop(t + 0.1);
      }
      this.musicStep++;
      this.musicNext += stepDur;
    }
  }
}
