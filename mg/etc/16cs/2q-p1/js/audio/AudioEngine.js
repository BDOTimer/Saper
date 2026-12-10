/* ═══════════════════════════════════════════════════════════════
   ГОЛОС КОРАБЛЯ
   Всё, что вы слышите, привязано к тому, что видите: гул реактора
   за стеной, шаги по палубе, треск счётчика Гейгера у реактора,
   рёв тяги, пинг «быка» и низкое ворчание «коровы», фанфары посадки.
   Один тумблер наверху глушит всё сразу.
   ═══════════════════════════════════════════════════════════════ */
IKAR.AudioEngine = class AudioEngine {
  constructor() { this.ctx = null; this.muted = false; this._lastAlarm = 0; this._lastHover = 0; }

  /** Заводим звук только после вашего первого действия — так требует браузер. */
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = c.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(c.destination);

    // Гул реактора: два низких голоса + дыхание вентиляции, приглушённые шлемом скафандра
    this.ambFilter = c.createBiquadFilter(); this.ambFilter.type = 'lowpass'; this.ambFilter.frequency.value = 6000;
    this.ambGain = c.createGain(); this.ambGain.gain.value = 0;
    this.ambFilter.connect(this.ambGain); this.ambGain.connect(this.master);
    for (const [f, type, g] of [[52, 'sawtooth', .05], [57.3, 'sine', .06]]) {
      const o = c.createOscillator(), og = c.createGain();
      o.type = type; o.frequency.value = f; og.gain.value = g;
      o.connect(og); og.connect(this.ambFilter); o.start();
    }
    this.noiseBuf = this._noiseBuffer(2);
    const air = c.createBufferSource(); air.buffer = this.noiseBuf; air.loop = true;
    const airF = c.createBiquadFilter(); airF.type = 'lowpass'; airF.frequency.value = 380;
    const airG = c.createGain(); airG.gain.value = .05;
    air.connect(airF); airF.connect(airG); airG.connect(this.ambFilter); air.start();

    // Рёв двигателя: слышен ровно настолько, насколько вы дали тягу
    const thr = c.createBufferSource(); thr.buffer = this.noiseBuf; thr.loop = true;
    this.thrFilter = c.createBiquadFilter(); this.thrFilter.type = 'bandpass'; this.thrFilter.frequency.value = 300;
    this.thrGain = c.createGain(); this.thrGain.gain.value = 0;
    thr.connect(this.thrFilter); this.thrFilter.connect(this.thrGain); this.thrGain.connect(this.master); thr.start();
  }

  _noiseBuffer(sec) {
    const c = this.ctx, buf = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; d[i] = last * 3.5; }
    return buf;
  }

  setMuted(on) {
    this.muted = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0 : 0.9, this.ctx.currentTime, .05);
  }

  /** Каждый кадр подстраиваем звук под то, что происходит на экране. */
  update(dt, s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.ambGain.gain.setTargetAtTime(s.ambient ? 1 : 0, t, .4);
    this.ambFilter.frequency.setTargetAtTime(s.suit ? 750 : 6000, t, .25); // шлем приглушает мир
    this.thrGain.gain.setTargetAtTime(s.flight ? (s.thrust / 100) * .16 : 0, t, .12);
    this.thrFilter.frequency.setTargetAtTime(220 + s.thrust * 9 + s.speed * 2, t, .15);
    if (s.irradiated && Math.random() < dt * 9) this._click(); // счётчик Гейгера трещит у реактора
    if (s.overheat && t - this._lastAlarm > .8) { this._lastAlarm = t; this.tone(660, .12, 'square', .05); this.tone(520, .12, 'square', .05, .14); }
  }

  tone(f, d, type = 'sine', g = .08, delay = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), gn = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + d);
    gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(g, t + .012);
    gn.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(gn); gn.connect(this.master); o.start(t); o.stop(t + d + .05);
  }

  burst(d, freq, g = .1, delay = 0, type = 'lowpass') {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime + delay;
    const src = c.createBufferSource(); src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const gn = c.createGain(); gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(.0001, t + d);
    src.connect(f); f.connect(gn); gn.connect(this.master); src.start(t); src.stop(t + d + .05);
  }

  _click() { this.burst(.02, 4000, .06, 0, 'highpass'); }
  uiTick() { this.tone(1250, .04, 'square', .03); }
  uiHover() { const t = performance.now(); if (t - this._lastHover > 90) { this._lastHover = t; this.tone(900, .025, 'sine', .015); } }
  step(sprint) { this.burst(.07, sprint ? 500 : 320, sprint ? .09 : .06); }
  interact() { this.tone(880, .07, 'sine', .06); this.tone(1320, .09, 'sine', .05, .07); }
  key() { this.tone(1150 + Math.random() * 120, .035, 'square', .035); }
  clue() { this.tone(740, .09, 'triangle', .07); this.tone(1108, .14, 'triangle', .06, .09); }
  objective() { this.tone(660, .1, 'sine', .06); this.tone(990, .16, 'sine', .06, .1); }
  suit(on) { this.burst(.35, on ? 900 : 500, .1); this.tone(on ? 520 : 380, .2, 'sine', .05, .1); }
  seat() { this.burst(.3, 600, .09); this.tone(300, .25, 'sine', .06, .05, 520); }
  stand() { this.burst(.25, 450, .07); this.tone(520, .2, 'sine', .05, .05, 300); }
  rest() { this.tone(392, .5, 'sine', .05); this.tone(494, .6, 'sine', .04, .2); }
  /** Ответ замка: быки — светлые пинги, коровы — низкие ворчания. */
  guess(bulls, cows) {
    let d = .05;
    for (let i = 0; i < bulls; i++) { this.tone(880 + i * 160, .12, 'triangle', .08, d); d += .13; }
    for (let i = 0; i < cows; i++) { this.tone(300 - i * 30, .16, 'sawtooth', .05, d, 210); d += .15; }
    if (!bulls && !cows) this.tone(180, .2, 'sawtooth', .05, .05, 120);
  }
  solved() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, .3, 'triangle', .09, i * .12)); this.burst(.5, 2000, .04, .4, 'highpass'); }
  failed() { this.tone(300, .4, 'sawtooth', .08, 0, 90); this.tone(150, .5, 'square', .06, .15, 60); }
  meteorWarn() { this.tone(660, .14, 'square', .06); this.tone(660, .14, 'square', .06, .22); this.tone(660, .14, 'square', .06, .44); }
  meteorHit(shielded) {
    this.burst(.25, shielded ? 1400 : 500, .16);
    this.tone(60, .3, 'sine', .18, 0, 38);
    if (shielded) this.tone(1500, .1, 'sine', .05, .02, 700);
  }
  crash() { this.burst(.6, 350, .22); this.tone(50, .6, 'sine', .2, 0, 30); }
  land() { this.burst(.8, 800, .08); [392, 494, 587, 784].forEach((f, i) => this.tone(f, .7, 'sine', .06, .2 + i * .1)); }
  victory() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, .5, 'triangle', .08, i * .15)); }
  defeat() { [400, 330, 260, 180].forEach((f, i) => this.tone(f, .5, 'sawtooth', .07, i * .22, f * .8)); }
  fuelWarn() { this.tone(520, .15, 'square', .05); this.tone(415, .2, 'square', .05, .18); }
};