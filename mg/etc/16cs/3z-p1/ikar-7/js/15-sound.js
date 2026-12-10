/* ═══════════════════════════════════════════════════════════════════
   ГОЛОС КОРАБЛЯ — весь звук, который слышит игрок.
   Низкий гул реактора и вентиляции, шаги по палубе, шелест дверных
   приводов, шипение воздуха в шлюзе, рокот двигателя в полёте и
   короткие сигналы приборов. Ни одного аудиофайла — всё синтезируется.
   Звук включается после первого нажатия клавиши (требование браузеров).
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

IKAR.SoundSystem = class SoundSystem {
  constructor(){
    this.enabled = true;
    this.ctx = null; this.master = null;
    this.humG = null; this.engG = null; this.engF = null; this.nzBuf = null;
  }
  /* создать аудио при первом взаимодействии игрока */
  ensure(){
    if (!this.enabled) return;
    if (this.ctx){ if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC();
    const master = this.master = ctx.createGain();
    master.gain.value = IKAR.Config.sound.master;
    master.connect(ctx.destination);
    /* гул реактора: два расстроенных пилы через фильтр */
    const hg = this.humG = ctx.createGain(); hg.gain.value = 0;
    const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 140; hf.Q.value = 0.7;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 48;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 48.7;
    o1.connect(hf); o2.connect(hf); hf.connect(hg); hg.connect(master); o1.start(); o2.start();
    /* общий буфер шума: из него делаются вентиляция, шлюз и двигатель */
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.nzBuf = nb;
    const vent = ctx.createBufferSource(); vent.buffer = nb; vent.loop = true;
    const vf = ctx.createBiquadFilter(); vf.type = 'bandpass'; vf.frequency.value = 480; vf.Q.value = 0.6;
    const vg = ctx.createGain(); vg.gain.value = 0.012;
    vent.connect(vf); vf.connect(vg); vg.connect(master); vent.start();
    /* двигатель: шум с фильтром, громкость и тон зависят от тяги */
    const eng = ctx.createBufferSource(); eng.buffer = nb; eng.loop = true; eng.playbackRate.value = 0.7;
    const ef = this.engF = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 220;
    const eg = this.engG = ctx.createGain(); eg.gain.value = 0;
    eng.connect(ef); ef.connect(eg); eg.connect(master); eng.start();
  }
  /* фон: гул активного реактора / тихое дыхание резервного питания */
  setAmbient(reactorOn, power01){
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.humG.gain.setTargetAtTime(reactorOn ? (0.045 + 0.03 * power01) : 0.013, t, 0.35);
  }
  /* рёв двигателя в полёте (r — доля от максимальной скорости) */
  setEngine(r){
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engG.gain.setTargetAtTime(0.16 * Math.pow(r, 1.3), t, 0.1);
    this.engF.frequency.setTargetAtTime(180 + 1100 * r, t, 0.15);
  }
  /* приборный сигнал */
  blip(f0, f1, dur = 0.16, type = 'sine', vol = 0.12){
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  /* шипение воздуха (шлюз, стравливание давления) */
  hiss(dur = 1, vol = 0.16){
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.nzBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(300, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + 0.05);
  }
  /* шелест дверного привода */
  door(){ this.blip(180, 320, 0.14, 'sawtooth', 0.07); this.hiss(0.3, 0.06); }
  /* шаг по палубе */
  step(){ this.blip(75, 55, 0.045, 'triangle', 0.05); }
  /* кнопка «ЗВУК ВКЛ/ВЫКЛ» */
  setEnabled(on){
    this.enabled = on;
    if (on) this.ensure();
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? IKAR.Config.sound.master : 0, this.ctx.currentTime, 0.03);
  }
};
