/* ============================================================================
   АВРОРА-9 — эпическая межпланетная станция · Babylon.js (ESM, CDN)
   Модули: SkyForge · MatLib · StationBuilder · LightingRig · PhysicsWorld
           PlayerController · FXManager · ShipTraffic · CinematicDirector
           AudioEngine · HUDManager · App
   Физика: HavokPhysics (WASM, CDN) c автоматическим откатом на kinematic
           raycast-контроллер. Всё геометрия/текстуры — процедурные.
   ==========================================================================*/

const setBoot = (p, s) => window.__setLoad && window.__setLoad(p, s);

/* ---------- загрузка ядра Babylon с резервными CDN ---------- */
async function loadBabylon() {
  const urls = [
    //'https://cdn.jsdelivr.net/npm/@babylonjs/core@8/+esm',
    //'https://esm.sh/@babylonjs/core@8',
    //'https://cdn.jsdelivr.net/npm/@babylonjs/core@7/+esm',
    
    //'https://gcore.jsdelivr.net/npm/cannon@0.6.2/build/cannon.min.js',
    //'https://gcore.jsdelivr.net/npm/babylonjs@9.25.0/babylon.js',
    //'https://gcore.jsdelivr.net/npm/babylonjs-loaders@9.25.0/babylonjs.loaders.min.js',
    //'https://gcore.jsdelivr.net/npm/@babylonjs/havok@1.3.14/lib/umd/HavokPhysics_umd.js',
    
    'https://gcore.jsdelivr.net/npm/@babylonjs/core@8/+esm',
    'https://gcore.jsdelivr.net/npm/@babylonjs/core@8',
    'https://gcore.jsdelivr.net/npm/@babylonjs/core@7/+esm',
  ];
  
  let lastErr;
  for (let i = 0; i < urls.length; i++) {
    setBoot(2 + i * 4, 'ЗАГРУЗКА ЯДРА BABYLON.JS');
    try {
      const mod = await Promise.race([
        import(urls[i]),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 30000))
      ]);
      if (mod && mod.Engine) return mod;
      throw new Error('bad module');
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('Babylon.js недоступен');
}

const B = await loadBabylon();
const {
  Engine, Scene, Vector3, Color3, Color4, Matrix, Quaternion, Mesh, MeshBuilder,
  TransformNode, VertexBuffer, PBRMaterial, StandardMaterial, Texture,
  DynamicTexture, RawCubeTexture, FresnelParameters, ImageProcessingConfiguration,
  DefaultRenderingPipeline, DepthOfFieldEffectBlurLevel, SSAO2RenderingPipeline,
  UniversalCamera, ArcRotateCamera, Camera, HemisphericLight, DirectionalLight,
  PointLight, SpotLight, ShadowGenerator, ParticleSystem, Ray, PhysicsAggregate,
  PhysicsShapeType, PhysicsMotionType, HavokPlugin, AssetContainer, Tools,
  Light, Constants
} = B;

/* ---------- утилиты ---------- */
const V3 = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const C3 = h => Color3.FromHexString(h);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const rad = d => d * Math.PI / 180;
const raf = () => new Promise(r => requestAnimationFrame(r));
const dirOf = a => V3(Math.cos(a), 0, Math.sin(a));
const tanOf = a => V3(-Math.sin(a), 0, Math.cos(a));
const yawRadial = a => Math.PI / 2 - a;           // box +Z смотрит вдоль dir(a)
const fmtC = n => (n < 0 ? '−' : '+') + Math.abs(n).toFixed(1).padStart(5, '0');
let seed = 1337;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + rnd() * (b - a);
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
function track(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  const n = keys.length;
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0; while (i < n - 2 && keys[i + 1][0] <= t) i++;
  const u = (t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]);
  return catmull(keys[Math.max(0, i - 1)][1], keys[i][1], keys[i + 1][1], keys[Math.min(n - 1, i + 2)][1], u);
}
function tileUV(mesh, su, sv) {
  const uv = mesh.getVerticesData(VertexBuffer.UVKind);
  if (!uv) return;
  for (let i = 0; i < uv.length; i += 2) { uv[i] *= su; uv[i + 1] *= sv; }
  mesh.setVerticesData(VertexBuffer.UVKind, uv);
}
function canvasTex(scene, name, w, h, draw, mip = true) {
  const t = new DynamicTexture(name, { width: w, height: h }, scene, mip);
  const ctx = t.getContext();
  draw(ctx, w, h);
  t.update();
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  return t;
}
function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (a, b) => { let n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
  const u = smooth(xf), v = smooth(yf);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
}
function fbm(x, y, oct = 4) {
  let a = 0, amp = .5, f = 1;
  for (let i = 0; i < oct; i++) { a += amp * valueNoise(x * f, y * f); amp *= .5; f *= 2.03; }
  return a;
}

/* ---------- палитра станции ---------- */
const PAL = {
  cyan: '#3ae8ff', blue: '#3d7bff', magenta: '#ff3d9e', amber: '#ffb03a',
  green: '#6dff7c', red: '#ff4747', warm: '#ffd9a4', grow: '#e06bff',
  hull: '#7b8494', hullDark: '#343c4b', trim: '#4a5568',
  floor: '#262e3c', wall: '#2e3745', ceil: '#1b212c'
};
const ACCENTS = [
  { name: 'ЦИАН', hex: PAL.cyan }, { name: 'МАГЕНТА', hex: PAL.magenta },
  { name: 'ЯНТАРЬ', hex: PAL.amber }, { name: 'ИЗУМРУД', hex: PAL.green }
];
const DEFAULTS = {
  bloom: .5, exposure: 1.12, fog: 1, fov: 90, sens: 1, vol: .7, rings: 1,
  particles: 1, quality: 'auto', ssao: false, dof: false, invert: false, sound: true
};

/* ============================================================================
   AudioEngine — процедурный звук станции (WebAudio, без ассетов)
   ==========================================================================*/
class AudioEngine {
  constructor() { this.ctx = null; this.muted = false; this.vol = DEFAULTS.vol; this._amb = false; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.comp = this.ctx.createDynamicsCompressor();
      this.master.connect(this.comp); this.comp.connect(this.ctx.destination);
      this.master.gain.value = this.muted ? 0 : this.vol * .5;
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; d[i] = last * 3.2; }
      this.startAmbience();
    } catch (e) { this.ctx = null; }
  }
  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.vol * .5, this.ctx.currentTime, .08); }
  setVolume(v) { this.vol = v; if (this.ctx && !this.muted) this.master.gain.setTargetAtTime(v * .5, this.ctx.currentTime, .08); }
  startAmbience() {
    if (!this.ctx || this._amb) return; this._amb = true;
    const c = this.ctx, g = c.createGain(); g.gain.value = .16; g.connect(this.master);
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 200; lp.Q.value = .6;
    src.connect(lp); lp.connect(g); src.start();
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = .05; lg.gain.value = 70; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    const hum = c.createOscillator(), hg = c.createGain();
    hum.type = 'sine'; hum.frequency.value = 55; hg.gain.value = .05; hum.connect(hg); hg.connect(this.master); hum.start();
    const hum2 = c.createOscillator(), hg2 = c.createGain();
    hum2.type = 'sine'; hum2.frequency.value = 110.4; hg2.gain.value = .022; hum2.connect(hg2); hg2.connect(this.master); hum2.start();
    this.reactorGain = c.createGain(); this.reactorGain.gain.value = 0; this.reactorGain.connect(this.master);
    const ro = c.createOscillator(); ro.type = 'sawtooth'; ro.frequency.value = 31;
    const rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 120;
    ro.connect(rf); rf.connect(this.reactorGain); ro.start(); this.reactorOsc = ro;
    this.fieldGain = c.createGain(); this.fieldGain.gain.value = 0; this.fieldGain.connect(this.master);
    const fo = c.createOscillator(); fo.type = 'triangle'; fo.frequency.value = 96;
    fo.connect(this.fieldGain); fo.start();
  }
  setReactor(g, over) {
    if (!this.ctx) return;
    this.reactorGain.gain.setTargetAtTime(g * .16, this.ctx.currentTime, .15);
    this.reactorOsc.frequency.setTargetAtTime(over ? 46 : 31, this.ctx.currentTime, .4);
  }
  setField(g) { if (this.ctx) this.fieldGain.gain.setTargetAtTime(g * .05, this.ctx.currentTime, .12); }
  _env(type, f0, f1, dur, gain, when = 0) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .012);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + .05);
  }
  _noise(dur, freq, q, gain, type = 'bandpass') {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = rr(.8, 1.3);
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + .05);
  }
  step(run) { this._noise(.09, rr(240, 560) * (run ? 1.2 : 1), 1.1, run ? .3 : .18); }
  jump() { this._noise(.22, 900, .7, .12, 'highpass'); }
  land() { this._noise(.16, 180, 1, .3, 'lowpass'); this._env('sine', 90, 45, .16, .2); }
  door(open) { this._env('triangle', open ? 170 : 320, open ? 330 : 160, .28, .07); this._noise(.3, 1400, .8, .05, 'highpass'); }
  beep() { this._env('sine', 880, 880, .09, .12); }
  discovery() { this._env('sine', 660, 660, .12, .13); this._env('sine', 990, 990, .16, .13, .12); }
  chord() { [523, 659, 784, 1046].forEach((f, i) => this._env('sine', f, f, .5, .1, i * .09)); }
  thump(g) { if (g > .01) { this._env('sine', 60, 34, .3, g * .4); this._noise(.1, 300, 2, g * .12); } }
  teleport() { this._env('sawtooth', 220, 1400, .4, .08); this._noise(.4, 2000, 1, .06, 'highpass'); }
  spark() { this._noise(.08, 3200, 3, .08, 'highpass'); }
  cinematic(dur) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = 42;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2, t + 2.5);
    g.gain.setValueAtTime(.2, t + dur - 3); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + .1);
    [220, 277, 330].forEach((f, i) => this._env('sine', f, f, 1.6, .05, 1.2 + i * 5));
  }
}

/* ============================================================================
   HUDManager — оверлей, пульт, миникарта, тосты, журнал
   ==========================================================================*/
class HUDManager {
  constructor() {
    const $ = id => document.getElementById(id);
    this.el = {
      sector: $('sectorName'), coords: $('coords'), fps: $('fpsV'), spd: $('spdV'), q: $('qV'),
      phys: $('physBadge'), toasts: $('toasts'), ch: $('ch'), prompt: $('prompt'),
      promptText: $('promptText'), cap: $('cap'), capOver: $('capOver'), capTitle: $('capTitle'),
      capSub: $('capSub'), cineBar: $('cineBar'), card: $('card'), cardTitle: $('cardTitle'),
      cardSub: $('cardSub'), sectors: $('sectors'), secProg: $('secProg'), secBar: $('secBar'),
      mmap: $('mmap'), sndBtn: $('sndBtn'), sndState: $('sndState'), panel: $('panel'),
      load: $('load'), fade: $('fade'), btnAct: $('btnAct')
    };
    this.mctx = this.el.mmap.getContext('2d');
    this.captions = [
      ['СЕКТОР K-7 · ОРБИТА ТЕИ-ПРИМ · 412 КМ', 'АВРОРА-9', 'межпланетная исследовательская станция'],
      ['ВНЕШНИЙ ПЕРИМЕТР', 'ЖИЛЫЕ КОЛЬЦА', 'встречное вращение · 6 радиальных доков · 214 экипажа'],
      ['СТЫКОВОЧНЫЙ ПЕРИМЕТР', 'АНГАР «КИЛЬ»', 'силовое поле · приём тяжёлых челноков'],
      ['ШЛЮЗ АТРИУМА', 'ДОБРО ПОЖАЛОВАТЬ НА БОРТ', 'системы в норме · гравитация 0.9 g']
    ];
    this._capIdx = -1; this._toastN = 0;
  }
  setState(s) { document.body.dataset.state = s; }
  setLoad(p, s) { setBoot(p, s); }
  loadReady() { clearInterval(window.__tipTimer); this.el.load.classList.add('ready'); setBoot(100, 'ВСЕ СИСТЕМЫ В НОРМЕ'); }
  hideLoad() { this.el.load.classList.add('hide'); }
  fade(on) { this.el.fade.classList.toggle('on', on); }
  card(mode) {
    if (mode === 'pause') { this.el.cardTitle.textContent = 'ПАУЗА'; this.el.cardSub.textContent = 'Кликните по экрану, чтобы продолжить · пульт справа доступен'; }
    else { this.el.cardTitle.textContent = 'УПРАВЛЕНИЕ ГОТОВО'; this.el.cardSub.textContent = 'Кликните по экрану, чтобы захватить мышь'; }
  }
  caption(i, hold = 5000) {
    if (i === this._capIdx) return;
    if (i < 0 && this._capSticky) return;
    this._capIdx = i;
    clearTimeout(this._capShowT);
    clearTimeout(this._capHideT);
    this._capSticky = false;
    if (i < 0) { this.el.cap.classList.remove('show'); return; }
    const c = this.captions[i];
    this.el.cap.classList.remove('show');
    this._capShowT = setTimeout(() => {
      this.el.capOver.textContent = c[0]; this.el.capTitle.textContent = c[1];
      this.el.capSub.textContent = c[2]; this.el.cap.classList.add('show');
      if (i === this.captions.length - 1) {
        this._capSticky = true;
        this._capHideT = setTimeout(() => {
          this._capSticky = false; this._capHideT = 0;
          this.caption(-1);
        }, hold);
      }
    }, 240);
  }
  welcome(hold = 5000) {
    const last = this.captions.length - 1;
    if (this._capIdx === last && this.el.cap.classList.contains('show')) {
      clearTimeout(this._capHideT);
      this._capSticky = true;
      this._capHideT = setTimeout(() => {
        this._capSticky = false; this._capHideT = 0;
        this.caption(-1);
      }, hold);
      return;
    }
    this._capIdx = -2;
    this.caption(last, hold);
  }
  cineProgress(t) { this.el.cineBar.style.width = (t * 100) + '%'; }
  toast(msg, type = 'info', sub = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    t.innerHTML = `<span>${msg}${sub ? `<small>${sub}</small>` : ''}</span>`;
    this.el.toasts.appendChild(t);
    while (this.el.toasts.children.length > 3) this.el.toasts.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 450); }, 3600);
  }
  prompt(label) {
    if (label) {
      this.el.promptText.textContent = label; this.el.prompt.classList.add('show');
      this.el.ch.classList.add('hot'); this.el.btnAct.classList.add('show');
    } else {
      this.el.prompt.classList.remove('show'); this.el.ch.classList.remove('hot');
      this.el.btnAct.classList.remove('show');
    }
  }
  crosshairSpread(px) { this.el.ch.style.setProperty('--sp', px + 'px'); }
  info(pos, fps, spd, sector) {
    this.el.coords.textContent = `X ${fmtC(pos.x)} · Y ${fmtC(pos.y)} · Z ${fmtC(pos.z)}`;
    this.el.fps.textContent = fps.toFixed(0); this.el.spd.textContent = spd.toFixed(1);
    if (sector) this.el.sector.textContent = sector;
  }
  physBadge(mode) { this.el.phys.textContent = 'ФИЗИКА: ' + (mode === 'havok' ? 'HAVOK WASM' : 'RAYCAST-CONTROLLER'); }
  qualityBadge(txt) { this.el.q.textContent = txt; }
  soundState(on) {
    this.el.sndBtn.classList.toggle('off', !on);
    this.el.sndState.textContent = on ? 'ЗВУК ВКЛ' : 'ЗВУК ВЫКЛ';
  }
  buildSectors(areas, onTeleport) {
    this.el.sectors.innerHTML = '';
    this.secRows = new Map();
    areas.forEach(a => {
      const d = document.createElement('div');
      d.className = 'sec'; d.innerHTML = `<span class="sd"></span><span>${a.name}</span><span class="go">ПЕРЕЙТИ →</span>`;
      d.addEventListener('click', () => onTeleport(a.id));
      this.el.sectors.appendChild(d); this.secRows.set(a.id, d);
    });
    this.updateSectors(areas, null);
  }
  updateSectors(areas, curId) {
    let n = 0;
    areas.forEach(a => {
      const row = this.secRows.get(a.id);
      if (a.visited) n++;
      row.classList.toggle('visited', a.visited);
      row.classList.toggle('cur', a.id === curId);
    });
    this.el.secProg.innerHTML = `СЕКТОРЫ <b>${n}/${areas.length}</b>`;
    this.el.secBar.firstElementChild.style.width = (n / areas.length * 100) + '%';
  }
  minimap(areas, pos, yaw, t) {
    const c = this.mctx, S = 150, k = .42, cx = S / 2, cy = S / 2;
    c.clearRect(0, 0, S, S);
    c.save();
    c.strokeStyle = 'rgba(58,232,255,.14)'; c.lineWidth = 1;
    c.beginPath(); c.arc(cx, cy, 150 * k, 0, 7); c.stroke();
    c.strokeStyle = 'rgba(58,232,255,.3)';
    areas.forEach(a => {
      if (a.id === 'hub' || a.id === 'tech') return;
      c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + a.center.x * k, cy + a.center.z * k); c.stroke();
    });
    areas.forEach(a => {
      if (a.id === 'tech') return;
      const x = cx + a.center.x * k, y = cy + a.center.z * k, r = a.id === 'hub' ? 10 : 5;
      c.beginPath(); c.arc(x, y, r, 0, 7);
      if (a.visited) { c.fillStyle = 'rgba(58,232,255,.75)'; c.fill(); }
      c.strokeStyle = a.visited ? '#3ae8ff' : 'rgba(138,162,184,.6)'; c.stroke();
      if (a.id === 'tech') return;
      if (a.cur) { c.beginPath(); c.arc(x, y, r + 3 + Math.sin(t * 5) * 1.5, 0, 7); c.strokeStyle = '#ffb03a'; c.stroke(); }
    });
    const hyd = areas.find(a => a.id === 'hydro'), tech = areas.find(a => a.id === 'tech');
    if (hyd && tech) {
      const x = cx + hyd.center.x * k, y = cy + hyd.center.z * k + 10;
      c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
      c.strokeStyle = tech.visited ? '#6dff7c' : 'rgba(138,162,184,.5)';
      c.strokeRect(-3, -3, 6, 6); c.restore();
    }
    c.fillStyle = 'rgba(61,123,255,.9)';
    c.beginPath(); c.arc(S - 8, cy, 4, 0, 7); c.fill();
    c.fillStyle = 'rgba(138,162,184,.9)'; c.font = '7px JetBrains Mono'; c.fillText('ТЕЯ', S - 24, cy + 14);
    const px = cx + pos.x * k, py = cy + pos.z * k;
    c.save(); c.translate(px, py); c.rotate(Math.PI / 2 - yaw);
    c.fillStyle = '#ffb03a'; c.shadowColor = '#ffb03a'; c.shadowBlur = 6;
    c.beginPath(); c.moveTo(6, 0); c.lineTo(-4, -4); c.lineTo(-2, 0); c.lineTo(-4, 4); c.closePath(); c.fill();
    c.restore(); c.restore();
  }
  bindControls(app) {
    const S = app.settings;
    const sliders = [
      ['rBloom', 'bloom', v => v.toFixed(2)], ['rExposure', 'exposure', v => v.toFixed(2)],
      ['rFog', 'fog', v => v.toFixed(2)], ['rFov', 'fov', v => v.toFixed(0) + '°'],
      ['rSens', 'sens', v => v.toFixed(2)], ['rVol', 'vol', v => Math.round(v * 100) + '%'],
      ['rRings', 'rings', v => '×' + v.toFixed(2)], ['rParticles', 'particles', v => '×' + v.toFixed(2)]
    ];
    this._sliders = sliders;
    sliders.forEach(([id, key, fmt]) => {
      const inp = document.getElementById(id), out = document.getElementById('v' + id.slice(1));
      inp.value = S[key]; out.textContent = fmt(S[key]);
      inp.addEventListener('input', () => {
        S[key] = parseFloat(inp.value); out.textContent = fmt(S[key]); app.applySetting(key);
      });
    });
    const toggles = [['tDoF', 'dof'], ['tSSAO', 'ssao'], ['tInvert', 'invert']];
    this._toggles = toggles;
    toggles.forEach(([id, key]) => {
      const inp = document.getElementById(id);
      inp.checked = S[key];
      inp.addEventListener('change', () => { S[key] = inp.checked; app.applySetting(key); });
    });
    const sel = document.getElementById('selQuality');
    this._sel = sel; sel.value = S.quality;
    sel.addEventListener('change', () => { S.quality = sel.value; app.applySetting('quality'); });
    document.getElementById('bReset').addEventListener('click', () => {
      Object.assign(S, DEFAULTS);
      sliders.forEach(([id, key, fmt]) => { document.getElementById(id).value = S[key]; document.getElementById('v' + id.slice(1)).textContent = fmt(S[key]); });
      toggles.forEach(([id, key]) => document.getElementById(id).checked = S[key]);
      sel.value = S.quality;
      app.applyAll();
      this.toast('Настройки сброшены к заводским', 'ok'); app.audio.beep();
    });
    document.getElementById('bRespawn').addEventListener('click', () => app.teleportTo('hub'));
    document.getElementById('bReplay').addEventListener('click', () => app.replayIntro());
    document.getElementById('bAccent').addEventListener('click', () => app.randomAccent());
    document.getElementById('shotBtn').addEventListener('click', () => app.screenshot());
    this.el.sndBtn.addEventListener('click', () => { S.sound = !S.sound; app.applySetting('sound'); });
    document.getElementById('panelBtn').addEventListener('click', () => this.el.panel.classList.toggle('open'));
    document.getElementById('skipBtn').addEventListener('click', () => app.director.skip());
    document.getElementById('startBtn').addEventListener('click', () => app.begin());
  }
  syncSound(on) { this.soundState(on); }
}

/* ============================================================================
   SkyForge — звёздное небо, HDR-куб окружения, планета Тея-Прим, луна, солнце
   ==========================================================================*/
class SkyForge {
  constructor(scene) { this.scene = scene; }
  async build() {
    const S = this.scene;
    /* --- звёздный купол (equirect) --- */
    this.starTex = canvasTex(S, 'stars', 2048, 1024, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#050818'); g.addColorStop(.5, '#030510'); g.addColorStop(1, '#060a1c');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 16; i++) {
        const x = rnd() * w, y = h * .5 + Math.sin(x / w * 6.28) * h * .18 + rr(-90, 90), r = rr(120, 340);
        const hue = [205, 265, 315, 185][i % 4];
        for (const ox of [-w, 0, w]) {
          const ng = c.createRadialGradient(x + ox, y, 0, x + ox, y, r);
          ng.addColorStop(0, `hsla(${hue},85%,60%,${rr(.05, .13)})`); ng.addColorStop(1, 'transparent');
          c.fillStyle = ng; c.fillRect(x + ox - r, y - r, r * 2, r * 2);
        }
      }
      for (let i = 0; i < 1500; i++) {
        const x = rnd() * w, y = rnd() * h, s = rr(.4, 1.7);
        c.fillStyle = ['#ffffff', '#cfe8ff', '#ffe9c9', '#ffd7d7'][Math.floor(rnd() * 4)];
        c.globalAlpha = rr(.35, 1); c.fillRect(x, y, s, s);
      }
      c.globalAlpha = 1;
      for (let i = 0; i < 34; i++) {
        const x = rnd() * w, y = rnd() * h;
        c.shadowColor = '#bfe4ff'; c.shadowBlur = rr(6, 16);
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, y, rr(1.1, 2.2), 0, 7); c.fill();
        c.shadowBlur = 0;
        if (i < 12) {
          c.strokeStyle = 'rgba(210,235,255,.5)'; c.lineWidth = .7;
          const l = rr(6, 14);
          c.beginPath(); c.moveTo(x - l, y); c.lineTo(x + l, y); c.moveTo(x, y - l); c.lineTo(x, y + l); c.stroke();
        }
      }
    });
    const sky = MeshBuilder.CreateSphere('sky', { diameter: 16000, segments: 24, sideOrientation: Mesh.BACKSIDE }, S);
    const sm = new StandardMaterial('skyM', S);
    sm.emissiveTexture = this.starTex; sm.disableLighting = true; sm.diffuseColor = Color3.Black(); sm.specularColor = Color3.Black();
    sky.material = sm; sky.infiniteDistance = true; sky.isPickable = false; sky.applyFog = false;
    this.sky = sky;
    await raf();
    /* --- процедурный куб окружения для PBR-освещения --- */
    const size = 64, faces = [];
    for (let f = 0; f < 6; f++) {
      const data = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4, v = y / size;
        const neb = fbm(x * .06 + f * 9, y * .06, 3);
        data[i] = 8 + neb * 26 + (f === 2 ? 14 : 0);
        data[i + 1] = 12 + neb * 30 + v * 6;
        data[i + 2] = 24 + neb * 46 + v * 10;
        data[i + 3] = 255;
        if (rnd() > .995) { data[i] = data[i + 1] = data[i + 2] = 200; }
      }
      faces.push(data);
    }
    const cube = new RawCubeTexture(S, faces, size, Constants.TEXTUREFORMAT_RGBA, Constants.TEXTURETYPE_UNSIGNED_BYTE, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    cube.gammaSpace = true;
    S.environmentTexture = cube; S.environmentIntensity = .55;
    await raf();
    /* --- планета Тея-Прим --- */
    const pw = 512, ph = 256;
    const landMask = new Float32Array(pw * ph);
    this.planetTex = canvasTex(S, 'planet', pw, ph, (c) => {
      const img = c.createImageData(pw, ph);
      for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
        const i = y * pw + x, lat = Math.abs(y / ph - .5) * 2;
        const n = fbm(x * .018, y * .03, 5), n2 = fbm(x * .05 + 40, y * .08, 3);
        let r, g, b, land = 0;
        if (lat > .86 - n2 * .06) { r = 225; g = 236; b = 244; }
        else if (n > .56) {
          land = 1;
          const t = clamp((n - .56) * 6, 0, 1);
          r = lerp(52, 128, t) + n2 * 36; g = lerp(96, 106, t) + n2 * 24; b = lerp(52, 62, t);
          if (n > .72) { r = 150 + n2 * 40; g = 138 + n2 * 30; b = 118; }
        } else {
          const d = clamp(n * 1.6, 0, 1);
          r = 8 + d * 22; g = 34 + d * 66; b = 74 + d * 96;
        }
        landMask[i] = land;
        const o = i * 4; img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
      }
      c.putImageData(img, 0, 0);
    });
    this.nightTex = canvasTex(S, 'night', pw, ph, (c) => {
      c.fillStyle = '#000'; c.fillRect(0, 0, pw, ph);
      for (let i = 0; i < 5200; i++) {
        const x = Math.floor(rnd() * pw), y = Math.floor(ph * .18 + rnd() * ph * .64);
        if (landMask[y * pw + x] && rnd() > .4) {
          c.fillStyle = `rgba(255,${180 + rnd() * 60 | 0},110,${rr(.25, .9)})`;
          c.fillRect(x, y, 1, 1);
        }
      }
    });
    this.cloudTex = canvasTex(S, 'clouds', pw, ph, (c) => {
      const img = c.createImageData(pw, ph);
      for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
        const n = fbm(x * .03 + 99, y * .055, 4), o = (y * pw + x) * 4;
        const a = clamp((n - .52) * 4, 0, 1) * 235;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = a;
      }
      c.putImageData(img, 0, 0);
    });
    this.cloudTex.hasAlpha = true;
    const planet = MeshBuilder.CreateSphere('planet', { diameter: 4800, segments: 48 }, S);
    planet.position.set(5200, 300, 0);
    const pm = new StandardMaterial('planetM', S);
    pm.diffuseTexture = this.planetTex; pm.emissiveTexture = this.nightTex;
    pm.emissiveColor = new Color3(.85, .8, .7); pm.specularColor = new Color3(.08, .1, .12);
    planet.material = pm; planet.isPickable = false; planet.applyFog = false;
    const clouds = MeshBuilder.CreateSphere('clouds', { diameter: 4870, segments: 40 }, S);
    clouds.position.copyFrom(planet.position);
    const cm = new StandardMaterial('cloudsM', S);
    cm.diffuseTexture = this.cloudTex; cm.opacityTexture = this.cloudTex; cm.alpha = .9;
    cm.specularColor = Color3.Black(); cm.emissiveColor = new Color3(.06, .07, .09);
    clouds.material = cm; clouds.isPickable = false; clouds.applyFog = false;
    const atmo = MeshBuilder.CreateSphere('atmo', { diameter: 5060, segments: 40 }, S);
    atmo.position.copyFrom(planet.position);
    const am = new StandardMaterial('atmoM', S);
    am.emissiveColor = C3('#4db8ff'); am.disableLighting = true; am.alpha = .9;
    am.alphaMode = Constants.ALPHA_ADD;
    am.emissiveFresnelParameters = new FresnelParameters();
    am.emissiveFresnelParameters.bias = .02; am.emissiveFresnelParameters.power = 3.2;
    am.emissiveFresnelParameters.leftColor = C3('#4db8ff'); am.emissiveFresnelParameters.rightColor = Color3.Black();
    atmo.material = am; atmo.isPickable = false; atmo.applyFog = false;
    this.planet = planet; this.clouds = clouds;
    await raf();
    /* --- луна и солнце --- */
    const moon = MeshBuilder.CreateSphere('moon', { diameter: 620, segments: 24 }, S);
    moon.position.set(-5200, 1400, -2600);
    const mm = new StandardMaterial('moonM', S);
    mm.diffuseTexture = canvasTex(S, 'moonT', 256, 128, (c, w, h) => {
      c.fillStyle = '#8d929c'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 130; i++) {
        c.fillStyle = `rgba(${40 + rnd() * 60 | 0},${44 + rnd() * 60 | 0},${52 + rnd() * 60 | 0},.5)`;
        c.beginPath(); c.arc(rnd() * w, rnd() * h, rr(2, 13), 0, 7); c.fill();
      }
    });
    mm.specularColor = Color3.Black();
    moon.material = mm; moon.isPickable = false; moon.applyFog = false;
    const sun = MeshBuilder.CreateSphere('sun', { diameter: 520, segments: 16 }, S);
    sun.position.set(3150, 2100, 5880);
    const sunM = new StandardMaterial('sunM', S);
    sunM.emissiveColor = C3('#fff2cf').scale(5); sunM.disableLighting = true;
    sun.material = sunM; sun.isPickable = false; sun.applyFog = false;
    this.sunMesh = sun; this.moon = moon;
    this.noShadow = [sky, atmo, sun];
  }
  update(dt) {
    this.planet.rotation.y += dt * .004;
    this.clouds.rotation.y += dt * .0062;
    this.moon.rotation.y += dt * .002;
  }
}

/* ============================================================================
   MatLib — PBR металл / панели / неон / голограммы
   ==========================================================================*/
class MatLib {
  constructor(scene) {
    const S = this.scene = scene;
    const pbr = (name, hex, met, rough, tex) => {
      const m = new PBRMaterial(name, S);
      m.albedoColor = C3(hex); m.metallic = met; m.roughness = rough;
      m.maxSimultaneousLights = 6;
      if (tex) { m.albedoTexture = tex; m.albedoColor = Color3.White(); }
      return m;
    };
    const floorT = canvasTex(S, 'floorT', 512, 512, (c, w, h) => {
      c.fillStyle = PAL.floor; c.fillRect(0, 0, w, h);
      const n = 4, s = w / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const v = rr(-8, 8) | 0;
        c.fillStyle = `rgb(${38 + v},${46 + v},${60 + v})`;
        c.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
        c.strokeStyle = 'rgba(10,14,22,.9)'; c.lineWidth = 3; c.strokeRect(x * s + 1.5, y * s + 1.5, s - 3, s - 3);
        c.strokeStyle = 'rgba(120,140,170,.16)'; c.lineWidth = 1; c.strokeRect(x * s + 5, y * s + 5, s - 10, s - 10);
        c.fillStyle = 'rgba(150,170,200,.35)';
        [[10, 10], [s - 12, 10], [10, s - 12], [s - 12, s - 12]].forEach(([px, py]) => c.fillRect(x * s + px, y * s + py, 3, 3));
        if (rnd() > .82) { c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.arc(x * s + rr(20, s - 20), y * s + rr(20, s - 20), rr(8, 26), 0, 7); c.fill(); }
      }
    });
    const wallT = canvasTex(S, 'wallT', 512, 512, (c, w, h) => {
      c.fillStyle = PAL.wall; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) {
        const y = i * 128, v = rr(-7, 7) | 0;
        c.fillStyle = `rgb(${46 + v},${55 + v},${69 + v})`; c.fillRect(0, y + 3, w, 122);
        c.fillStyle = 'rgba(8,12,20,.85)'; c.fillRect(0, y, w, 3);
        c.fillStyle = 'rgba(140,160,190,.12)'; c.fillRect(0, y + 4, w, 2);
        for (let k = 0; k < 5; k++) { c.fillStyle = 'rgba(8,12,20,.6)'; c.fillRect(k * 102 + rr(-6, 6), y + 3, 2, 122); }
      }
      for (let i = 0; i < 7; i++) {
        const x = rr(20, 460) | 0, y = rr(20, 460) | 0;
        c.fillStyle = 'rgba(12,18,28,.9)'; c.fillRect(x, y, 44, 16);
        c.fillStyle = 'rgba(90,110,140,.5)';
        for (let k = 0; k < 5; k++) c.fillRect(x + 4 + k * 8, y + 3, 4, 10);
      }
      c.fillStyle = 'rgba(58,232,255,.5)'; c.font = 'bold 13px JetBrains Mono';
      c.fillText('СЕКЦИЯ 07-А', 30, 480); c.fillText('•••', 420, 60);
    });
    const hullT = canvasTex(S, 'hullT', 512, 512, (c, w, h) => {
      c.fillStyle = '#59616f'; c.fillRect(0, 0, w, h);
      for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
        const v = rr(-12, 12) | 0, s = w / 3;
        c.fillStyle = `rgb(${92 + v},${100 + v},${114 + v})`;
        c.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
        c.strokeStyle = 'rgba(20,26,36,.8)'; c.lineWidth = 3; c.strokeRect(x * s + 1.5, y * s + 1.5, s - 3, s - 3);
        if (rnd() > .6) { c.fillStyle = 'rgba(30,38,50,.5)'; c.fillRect(x * s + rr(10, 90), y * s + rr(10, 90), rr(20, 60), rr(8, 20)); }
      }
      c.fillStyle = 'rgba(255,176,58,.55)';
      for (let i = 0; i < 6; i++) c.fillRect(20 + i * 24, 470, 14, 8);
    });
    this.hazardT = canvasTex(S, 'hazardT', 256, 256, (c, w, h) => {
      c.fillStyle = '#151006'; c.fillRect(0, 0, w, h);
      c.save(); c.translate(w / 2, h / 2); c.rotate(-Math.PI / 4);
      for (let i = -8; i < 9; i++) { c.fillStyle = i % 2 ? '#c98a2e' : '#1a1408'; c.fillRect(i * 32, -w, 32, w * 2); }
      c.restore();
    });
    this.solarT = canvasTex(S, 'solarT', 256, 256, (c, w, h) => {
      c.fillStyle = '#0d1830'; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(61,123,255,.75)'; c.lineWidth = 2;
      for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32, h); c.stroke(); c.beginPath(); c.moveTo(0, i * 32); c.lineTo(w, i * 32); c.stroke(); }
      c.strokeStyle = 'rgba(120,180,255,.25)'; c.lineWidth = 1;
      for (let i = 0; i <= 32; i++) { c.beginPath(); c.moveTo(i * 8, 0); c.lineTo(i * 8, h); c.stroke(); }
    });
    this.hexT = canvasTex(S, 'hexT', 256, 256, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.strokeStyle = 'rgba(58,232,255,.8)'; c.lineWidth = 1.6;
      const r = 22, dx = r * 1.732, dy = r * 1.5;
      for (let row = -1; row < 9; row++) for (let col = -1; col < 9; col++) {
        const x = col * dx + (row % 2 ? dx / 2 : 0), y = row * dy;
        c.beginPath();
        for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const px = x + r * Math.cos(a), py = y + r * Math.sin(a); k ? c.lineTo(px, py) : c.moveTo(px, py); }
        c.closePath(); c.stroke();
      }
    });
    this.hexT.hasAlpha = true;
    this.floor = pbr('floor', '#ffffff', .78, .5, floorT); this.floor._tile = true;
    this.wall = pbr('wall', '#ffffff', .82, .44, wallT); this.wall._tile = true;
    this.hull = pbr('hull', '#ffffff', .88, .4, hullT); this.hull._tile = true;
    this.hullDark = pbr('hullDark', PAL.hullDark, .9, .5);
    this.trim = pbr('trim', PAL.trim, .92, .3);
    this.ceil = pbr('ceil', PAL.ceil, .7, .62);
    this.copper = pbr('copper', '#8a5a30', .95, .35);
    this.crate = pbr('crate', '#ffffff', .55, .6, this.hazardT);
    this.solar = pbr('solar', '#ffffff', .4, .32, this.solarT);
    this.solar.emissiveTexture = this.solarT; this.solar.emissiveColor = new Color3(.1, .18, .45);
    this.soil = pbr('soil', '#241a12', 0, .95);
    this.fabric = pbr('fabric', '#31404f', 0, .9);
    this.plantA = pbr('plantA', '#3f9e4d', 0, .8);
    this.plantB = pbr('plantB', '#63c96b', 0, .75);
    const glass = new PBRMaterial('glass', S);
    glass.albedoColor = C3('#bfe6ff'); glass.alpha = .13; glass.metallic = 0; glass.roughness = .06;
    glass.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    glass.backFaceCulling = false; glass.environmentIntensity = 1.4;
    glass.emissiveColor = new Color3(.01, .05, .07); glass.maxSimultaneousLights = 6;
    glass.alphaIndex = 2;
    this.glass = glass;
    this.neonCache = new Map(); this.accentMats = []; this.pulseMats = [];
    this.accentHex = PAL.cyan;
    this.neonCyan = this.neon(PAL.cyan, 1.7, true);
    this.neonAmber = this.neon(PAL.amber, 1.5);
    this.neonMagenta = this.neon(PAL.magenta, 1.7);
    this.neonGreen = this.neon(PAL.green, 1.4);
    this.neonRed = this.neon(PAL.red, 1.6);
    this.neonBlue = this.neon(PAL.blue, 1.6);
    this.neonWarm = this.neon(PAL.warm, 1.2);
    this.neonGrow = this.neon(PAL.grow, 1.5);
    this.neonWhite = this.neon('#dff6ff', 1.9);
  }
  neon(hex, k = 1.6, accent = false) {
    const key = hex + k;
    if (this.neonCache.has(key)) return this.neonCache.get(key);
    const m = new StandardMaterial('neon' + key, this.scene);
    m.emissiveColor = C3(hex).scale(k); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
    m.disableLighting = true; m._baseHex = hex; m._k = k;
    this.neonCache.set(key, m);
    if (accent) this.accentMats.push(m);
    return m;
  }
  setAccent(hex) {
    this.accentHex = hex;
    this.accentMats.forEach(m => { m._baseHex = hex; m.emissiveColor = C3(hex).scale(m._k); });
  }
}

/* ============================================================================
   StationBuilder — процедурная станция: хаб, коридоры, модули, кольца
   ==========================================================================*/
class StationBuilder {
  constructor(scene, mats) {
    this.scene = scene; this.mats = mats;
    this.areas = []; this.solids = []; this.doors = []; this.interactables = [];
    this.exteriorCastables = []; this.beacons = []; this.drones = [];
    this._buckets = new Map();
    this.R_MOD = 102; this.R_WALL_HUB = 26; this.R_WALL_MOD = 13.8;
    this.greebles = []; this.ringWinMats = [];
  }
  _bucket(area, mat, kind) {
    const key = area.id + '|' + mat.name + '|' + kind;
    if (!this._buckets.has(key)) this._buckets.set(key, { area, mat, kind, list: [] });
    return this._buckets.get(key).list;
  }
  box(area, mat, w, h, d, x, y, z, ry = 0, kind = 'solid', rx = 0) {
    const m = MeshBuilder.CreateBox('b', { width: w, height: h, depth: d }, this.scene);
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.material = mat; m.isPickable = false;
    if (mat._tile && kind !== 'deco') tileUV(m, Math.max(w, 1) / 4, Math.max(d, h) / 4);
    this._bucket(area, mat, kind).push(m);
    return m;
  }
  cyl(area, mat, dT, dB, h, x, y, z, tess = 24, kind = 'solid', noCap = false) {
    const m = MeshBuilder.CreateCylinder('c', { diameterTop: dT, diameterBottom: dB, height: h, tessellation: tess, cap: noCap ? Mesh.NO_CAP : Mesh.CAP_ALL }, this.scene);
    m.position.set(x, y, z); m.material = mat; m.isPickable = false;
    this._bucket(area, mat, kind).push(m);
    return m;
  }
  torus(area, mat, dia, th, x, y, z, tess = 48, kind = 'deco', rx = 0) {
    const m = MeshBuilder.CreateTorus('t', { diameter: dia, thickness: th, tessellation: tess }, this.scene);
    m.position.set(x, y, z); m.rotation.x = rx; m.material = mat; m.isPickable = false;
    this._bucket(area, mat, kind).push(m);
    return m;
  }
  tube(area, mat, pts, r, kind = 'deco') {
    const m = MeshBuilder.CreateTube('tu', { path: pts, radius: r, tessellation: 10, cap: Mesh.CAP_ALL }, this.scene);
    m.material = mat; m.isPickable = false;
    this._bucket(area, mat, kind).push(m);
    return m;
  }
  strip(area, mat, len, x, y, z, ry = 0, w = .12, h = .07) {
    return this.box(area, mat, w, h, len, x, y, z, ry, 'deco');
  }
  ramp(area, p0, p1, w, mat, rails = true) {
    const d = p1.subtract(p0), horiz = Math.sqrt(d.x * d.x + d.z * d.z);
    const len = d.length() + .6, yaw = Math.atan2(d.x, d.z), pitch = -Math.atan2(d.y, horiz);
    const mid = p0.add(p1).scale(.5);
    const m = this.box(area, mat, w, .35, len, mid.x, mid.y - .17, mid.z, yaw, 'solid', pitch);
    if (rails) {
      const t = V3(Math.cos(yaw), 0, -Math.sin(yaw));
      for (const s of [-1, 1]) {
        const off = t.scale(s * (w / 2 - .06));
        this.box(area, this.mats.trim, .1, 1.05, len, mid.x + off.x, mid.y + .55, mid.z + off.z, yaw, 'solid', pitch);
        this.box(area, this.mats.neonCyan, .06, .06, len, mid.x + off.x, mid.y + 1.06, mid.z + off.z, yaw, 'deco', pitch);
      }
    }
    return m;
  }
  panelMesh(area, mat, w, h, x, y, z, ry = 0, billboard = false) {
    const m = MeshBuilder.CreatePlane('p', { width: w, height: h, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    m.position.set(x, y, z); m.rotation.y = ry; m.material = mat; m.isPickable = false;
    if (billboard) m.billboardMode = Mesh.BILLBOARDMODE_Y;
    area.props.push(m);
    return m;
  }
  signTex(text, sub, hex) {
    const t = canvasTex(this.scene, 'sign' + text, 512, 128, (c, w, h) => {
      c.fillStyle = 'rgba(4,10,18,.92)'; c.fillRect(0, 0, w, h);
      c.strokeStyle = hex; c.lineWidth = 3; c.strokeRect(4, 4, w - 8, h - 8);
      c.fillStyle = hex; c.font = '44px "Russo One", sans-serif'; c.textBaseline = 'middle';
      c.fillText(text, 26, sub ? 44 : 64);
      if (sub) { c.fillStyle = 'rgba(180,205,225,.85)'; c.font = '22px "Exo 2", sans-serif'; c.fillText(sub, 28, 94); }
      c.fillStyle = hex; c.fillRect(w - 40, 20, 16, 16);
    });
    t.hasAlpha = true;
    const m = new StandardMaterial('signM' + text, this.scene);
    m.emissiveTexture = t; m.opacityTexture = t; m.disableLighting = true;
    m.emissiveColor = new Color3(1.35, 1.35, 1.35); m.alphaIndex = 5;
    return m;
  }
  addArea(id, name, flavor, center, radius, spawnPos, spawnYaw, yMin = -2, yMax = 20) {
    const a = { id, name, flavor, center, radius, spawnPos, spawnYaw, yMin, yMax, meshes: [], props: [], visited: false, cur: false };
    this.areas.push(a); return a;
  }
  async build(progress) {
    try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]); } catch (e) { }
    this.buildHub(); progress(46, 'АТРИУМ · ЯДРО'); await raf();
    this.buildCorridors(); progress(52, 'РАДИАЛЬНЫЕ КОРИДОРЫ'); await raf();
    this.buildBridge(); progress(57, 'КОМАНДНЫЙ МОСТИК'); await raf();
    this.buildReactor(); progress(61, 'РЕАКТОРНЫЙ ЗАЛ'); await raf();
    this.buildDocking(); progress(64, 'СТЫКОВОЧНЫЙ УЗЕЛ'); await raf();
    this.buildHangar(); progress(68, 'АНГАР «КИЛЬ»'); await raf();
    this.buildHabitat(); progress(71, 'ЖИЛОЙ МОДУЛЬ'); await raf();
    this.buildHydro(); progress(74, 'ГИДРОПОНИКА'); await raf();
    this.buildTech(); progress(77, 'ТЕХНИЧЕСКИЕ ТУННЕЛИ'); await raf();
    this.buildExterior(); progress(80, 'ВНЕШНИЕ КОЛЬЦА'); await raf();
    this.finalize(); progress(82, 'СБОРКА ГЕОМЕТРИИ'); await raf();
  }
  /* ---------- АТРИУМ ---------- */
  buildHub() {
    const M = this.mats, hub = this.addArea('hub', 'Атриум · ядро', 'Центральный хаб: голографическая колонна, галерея наблюдения, 6 доков.', V3(0, 0, 0), 27.5, V3(-9, 1.05, 0), Math.PI / 2);
    this.hubArea = hub;
    this.cyl(hub, M.floor, 54.5, 54.5, .6, 0, -.3, 0, 24);
    this.cyl(hub, M.ceil, 53.5, 53.5, .5, 0, 9.25, 0, 24);
    this.torus(hub, M.neonCyan, 16, .3, 0, 8.9, 0, 48);
    const facetW = 2 * 26 * Math.tan(Math.PI / 12);
    for (let k = 0; k < 12; k++) {
      const phi = k * Math.PI / 6, d = dirOf(phi), t = tanOf(phi), yaw = yawRadial(phi);
      const px = d.x * 25.8, pz = d.z * 25.8;
      const isDoor = k % 2 === 0;
      if (isDoor) {
        const pw = (facetW - 7.8) / 2;
        for (const s of [-1, 1])
          this.box(hub, M.wall, pw, 9, .55, px + t.x * s * (facetW / 2 - pw / 2), 4.5, pz + t.z * s * (facetW / 2 - pw / 2), yaw);
        this.box(hub, M.wall, 7.8, 3.4, .55, px, 7.3, pz, yaw);
        this.box(hub, M.trim, 8.2, .35, .7, px, 5.72, pz, yaw);
        this.strip(hub, M.neonCyan, 8.2, px - d.x * .3, 5.55, pz - d.z * .3, yaw, .1, .1);
        const idx = k / 2, mod = ['МОСТИК', 'РЕАКТОР', 'СТЫКОВКА', 'АНГАР', 'ЖИЛОЙ', 'ГИДРОПОНИКА'][idx];
        const sm = this.signTex(`0${idx + 1} · ${mod}`, 'РАДИАЛЬНЫЙ КОРИДОР C-' + (idx + 1), PAL.cyan);
        this.panelMesh(hub, sm, 6.4, 1.6, d.x * 25.2, 6.6, d.z * 25.2, yaw + Math.PI);
      } else {
        this.box(hub, M.wall, facetW, 1, .55, px, .5, pz, yaw);
        this.box(hub, M.glass, facetW - .5, 3.22, .16, d.x * 25.6, 2.6, d.z * 25.6, yaw);
        this.box(hub, M.wall, facetW, 4.8, .55, px, 6.6, pz, yaw);
        for (const s of [-1, 0, 1])
          this.box(hub, M.trim, .28, 3.3, .4, px + t.x * s * facetW / 3.2, 2.6, pz + t.z * s * facetW / 3.2, yaw);
        this.strip(hub, M.neonCyan, facetW - .4, px - d.x * .35, 1.06, pz - d.z * .35, yaw);
        this.strip(hub, M.neonCyan, facetW - .4, px - d.x * .35, 4.22, pz - d.z * .35, yaw);
      }
      /* галерея (мезонин) */
      const gy = (k % 2) * -.004;
      this.box(hub, M.trim, facetW - .15, 1.05, .12, d.x * 21.55, 5.9 + gy, d.z * 21.55, yaw);
      this.strip(hub, M.neonCyan, facetW - .15, d.x * 21.5, 6.44 + gy, d.z * 21.5, yaw, .08, .06);
      /* радиальные балки потолка */
      this.box(hub, M.trim, .5, .6, 24, d.x * 13, 8.7, d.z * 13, yaw);
    }
    /* настил галереи — единое кольцо, без наложения сегментов */
    const galPts = (r, y) => {
      const pts = [];
      for (let i = 0; i <= 96; i++) {
        const a = i / 96 * Math.PI * 2;
        pts.push(V3(Math.cos(a) * r, y, Math.sin(a) * r));
      }
      return pts;
    };
    const galRib = (name, pA, pB, su, sv) => {
      const m = MeshBuilder.CreateRibbon(name, { pathArray: [pA, pB], sideOrientation: Mesh.DOUBLESIDE }, this.scene);
      m.material = M.floor; tileUV(m, su, sv);
      this._bucket(hub, M.floor, 'solid').push(m);
    };
    galRib('galTop', galPts(25.7, 5.375), galPts(21.5, 5.375), 38, 1.1);
    galRib('galBot', galPts(25.7, 5.025), galPts(21.5, 5.025), 38, 1.1);
    galRib('galIn', galPts(21.5, 5.375), galPts(21.5, 5.025), 34, .1);
    galRib('galOut', galPts(25.7, 5.375), galPts(25.7, 5.025), 40, .1);
    /* пандус на галерею */
    const p0 = dirOf(rad(190)).scale(8).add(V3(0, .05, 0));
    const p1 = dirOf(rad(150)).scale(21.6).add(V3(0, 5.2, 0));
    this.ramp(hub, p0, p1, 3.2, M.floor);
    /* дайс + голографическая колонна */
    this.cyl(hub, M.trim, 6, 6.6, .3, 0, .15, 0, 32);
    this.torus(hub, M.neonCyan, 6.4, .14, 0, .32, 0, 48);
    const colT = canvasTex(this.scene, 'colT', 256, 512, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.font = '13px JetBrains Mono';
      for (let y = 0; y < 40; y++) {
        c.fillStyle = `rgba(58,232,255,${rr(.25, .95)})`;
        let s = '';
        for (let k = 0; k < 18; k++) s += '0123456789АВРОРАТЕЯ∆·'[Math.floor(rnd() * 20)] + ' ';
        c.fillText(s, 4, y * 13 + 10);
      }
    });
    colT.hasAlpha = true;
    const colM = new StandardMaterial('colM', this.scene);
    colM.emissiveTexture = colT; colM.opacityTexture = colT; colM.disableLighting = true;
    colM.alphaMode = Constants.ALPHA_ADD; colM.alphaIndex = 20; colM.backFaceCulling = false;
    colM.emissiveColor = C3(PAL.cyan).scale(1.2);
    const col = MeshBuilder.CreateCylinder('holoCol', { diameter: 2.5, height: 7.4, tessellation: 32, cap: Mesh.NO_CAP }, this.scene);
    col.position.y = 4.1; col.material = colM; col.isPickable = false;
    hub.props.push(col);
    const core = this.cyl(hub, M.neonWhite, .22, .22, 7.6, 0, 4.1, 0, 10, 'deco');
    const colTori = [];
    [[3.5, 2.3, .5], [4.4, 4.6, -.35]].forEach(([dia, y, sp]) => {
      const t = MeshBuilder.CreateTorus('colT', { diameter: dia, thickness: .09, tessellation: 40 }, this.scene);
      t.position.y = y; t.material = M.neonCyan; t.isPickable = false; t._sp = sp;
      hub.props.push(t); colTori.push(t);
    });
    this.hub = { colMat: colM, colTex: colT, colTori, core, orbitPanels: [] };
    /* парящие инфопанели */
    const datM = this._holoMat('hubDat', 'data');
    for (let i = 0; i < 4; i++) {
      const p = this.panelMesh(hub, datM, 1.7, 1.05, 4.6, 3.1, 0, 0, true);
      p.billboardMode = Mesh.BILLBOARDMODE_Y | Mesh.BILLBOARDMODE_USE_POSITION;
      this.hub.orbitPanels.push({ mesh: p, phase: i * Math.PI / 2, r: 4.6, y: 3.1 });
    }
    /* скамьи, кадки, указатели */
    for (let i = 0; i < 4; i++) {
      const a = rad(45 + i * 90), d = dirOf(a);
      this.box(hub, M.fabric, 3.2, .45, 1, d.x * 12, .55, d.z * 12, yawRadial(a));
      this.box(hub, M.trim, 3.4, .3, 1.1, d.x * 12, .18, d.z * 12, yawRadial(a));
      const pa = a + rad(22), pd = dirOf(pa);
      this.cyl(hub, M.trim, 1.3, 1.05, 1, pd.x * 15, .5, pd.z * 15, 12);
      const bush = MeshBuilder.CreateSphere('bush', { diameter: 1.5, segments: 6 }, this.scene);
      bush.position.set(pd.x * 15, 1.5, pd.z * 15); bush.scaling.y = .8; bush.material = M.plantB; bush.isPickable = false;
      this._bucket(hub, M.plantB, 'prop').push(bush);
    }
    /* подвесные светильники */
    for (let i = 0; i < 4; i++) {
      const d = dirOf(rad(45 + i * 90));
      this.cyl(hub, M.trim, .18, .18, 1.6, d.x * 9, 8.2, d.z * 9, 8, 'deco');
      this.cyl(hub, M.neonWhite, 1.5, 1.7, .22, d.x * 9, 7.3, d.z * 9, 16, 'deco');
    }
    /* телескопы на галерее */
    for (const phi of [rad(30), rad(270)]) {
      const d = dirOf(phi);
      this.cyl(hub, M.trim, .3, .45, 1.1, d.x * 23.5, 5.95, d.z * 23.5, 10, 'prop');
      const tubeM = this.cyl(hub, M.hullDark, .35, .5, 1.7, d.x * 23.8, 6.9, d.z * 23.8, 10, 'prop');
      tubeM.rotation.set(-.6, yawRadial(phi), 0);
    }
    /* внешнее имя станции */
    for (const phi of [rad(90), rad(210), rad(330)]) {
      const d = dirOf(phi);
      const nm = this.signTex('АВРОРА-9', 'ORBITAL COMPLEX · K-7', PAL.cyan);
      this.panelMesh(hub, nm, 13, 3.2, d.x * 26.4, 7, d.z * 26.4, yawRadial(phi));
    }
  }
  _holoMat(name, kind, flip = false) {
    if (!this._holoMats) this._holoMats = {};
    if (this._holoMats[name]) return this._holoMats[name];
    const t = new DynamicTexture('holo' + name, { width: 256, height: 256 }, this.scene, false);
    t.hasAlpha = true;
    if (flip) { t.uScale = -1; t.uOffset = 1; }
    t.update();
    const m = new StandardMaterial('holoM' + name, this.scene);
    m.emissiveTexture = t; m.opacityTexture = t; m.disableLighting = true;
    m.alphaMode = Constants.ALPHA_ADD; m.backFaceCulling = false; m.alphaIndex = 20;
    m.emissiveColor = C3(PAL.blue).scale(1.3);
    m._tex = t; m._kind = kind;
    this._holoMats[name] = m;
    (this.holoMats || (this.holoMats = [])).push(m);
    return m;
  }
  /* ---------- КОРИДОРЫ ---------- */
  buildCorridors() {
    const M = this.mats;
    this.corridorAreas = [];
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, d = dirOf(a), t = tanOf(a), yaw = yawRadial(a);
      const area = this.addArea('cor' + i, 'Коридор C-' + (i + 1), '', d.scale(56), 9, d.scale(56).add(V3(0, 1.05, 0)), yaw);
      area.isCorridor = true;
      this.corridorAreas.push(area);
      const r0 = 25.2, r1 = 88.4, len = r1 - r0, rm = (r0 + r1) / 2;
      const at = (r, off, y) => [d.x * r + t.x * off, y, d.z * r + t.z * off];
      const cb = (mat, w, h, l, r, off, y, kind = 'solid') => this.box(area, mat, w, h, l, ...at(r, off, y), yaw, kind);
      if (i === 5) {
        cb(M.floor, 7.6, .5, 4.8, 27.6, 0, -.246);
        cb(M.floor, 3.7, .5, 12, 36, -1.95, -.246);
        cb(M.floor, 7.6, .5, r1 - 42, (42 + r1) / 2, 0, -.246);
        const rp0 = d.scale(30).add(t.scale(1.9)).add(V3(0, .05, 0));
        const rp1 = d.scale(42.4).add(t.scale(1.9)).add(V3(0, -4.5, 0));
        this.ramp(area, rp0, rp1, 3.4, M.floor);
        this.box(area, M.trim, .12, 1.05, 12.4, ...at(36, .05, .55), yaw);
        this.strip(area, M.neonAmber, 12.4, ...at(36, .05, 1.1), yaw, .07, .05);
        const sm = this.signTex('▼ ТЕХУРОВЕНЬ', 'СЛУЖЕБНЫЙ СПУСК', PAL.amber);
        this.panelMesh(area, sm, 3.4, .85, ...at(29.4, 1.9, 2.6), yaw + Math.PI);
      } else {
        cb(M.floor, 7.6, .5, len, rm, 0, -.246);
      }
      for (const s of [-1, 1]) {
        cb(M.wall, .4, 1.1, len, rm, s * 3.9, .55);
        cb(M.glass, .14, 1.52, len, rm, s * 3.86, 1.85);
        cb(M.wall, .4, 3, len, rm, s * 3.9, 4.1);
        this.strip(area, M.neonCyan, len, ...at(rm, s * 3.55, .05), yaw);
        this.strip(area, M.neonCyan, len, ...at(rm, s * 3.66, 1.12), yaw, .08, .05);
      }
      cb(M.ceil, 8.2, .4, len, rm, 0, 5.8);
      for (let r = r0 + 3; r < r1 - 2; r += 6) {
        for (const s of [-1, 1]) this.box(area, M.trim, .35, 5.6, .5, ...at(r, s * 3.62, 2.8), yaw);
        this.box(area, M.trim, 7.6, .35, .5, ...at(r, 0, 5.5), yaw);
      }
      for (let r = r0 + 6; r < r1 - 4; r += 12) {
        this.box(area, M.neonWhite, 2.6, .07, .55, ...at(r, 0, 5.58), yaw, 'deco');
        this.greebles.push({ x: d.x * r + t.x * 3.6, y: 3, z: d.z * r + t.z * 3.6, ry: yaw, v: Math.floor(rnd() * 3) });
        this.greebles.push({ x: d.x * (r + 3) - t.x * 3.6, y: 4.4, z: d.z * (r + 3) - t.z * 3.6, ry: yaw, v: Math.floor(rnd() * 3) });
      }
    }
  }
  /* ---------- каркас модуля ---------- */
  moduleShell(area, a, opts = {}) {
    const M = this.mats, center = dirOf(a).scale(this.R_MOD);
    const facets = opts.facets || 12, Rw = this.R_WALL_MOD;
    const fw = 2 * Rw * Math.tan(Math.PI / facets);
    const doorK = Math.round(facets / 2);
    for (let k = 0; k < facets; k++) {
      const phi = a + k * 2 * Math.PI / facets, d = dirOf(phi), t = tanOf(phi), yaw = yawRadial(phi);
      const px = center.x + d.x * Rw, pz = center.z + d.z * Rw;
      if (k === doorK) {
        const pw = (fw - 6.4) / 2;
        for (const s of [-1, 1])
          this.box(area, M.wall, pw, 12, .55, px + t.x * s * (fw / 2 - pw / 2), 6, pz + t.z * s * (fw / 2 - pw / 2), yaw);
        this.box(area, M.wall, 6.4, 6.5, .55, px, 8.75, pz, yaw);
        this.makeDoor(area, center.add(d.scale(Rw)), phi, d, t);
        continue;
      }
      if (opts.gateK === k) {
        const pw = (fw - 10) / 2;
        for (const s of [-1, 1])
          this.box(area, M.hull, Math.max(.3, pw), 12, .7, px + t.x * s * (fw / 2 - Math.max(.3, pw) / 2), 6, pz + t.z * s * (fw / 2 - Math.max(.3, pw) / 2), yaw);
        this.box(area, M.hull, 10, 5, .7, px, 9.5, pz, yaw);
        this.box(area, M.crate, 10.6, .5, .8, px, 7.2, pz, yaw);
        continue;
      }
      if (opts.fullGlassK && opts.fullGlassK.includes(k)) {
        this.box(area, M.hull, fw, .8, .6, px, .4, pz, yaw);
        this.box(area, M.glass, fw - .4, 10.22, .18, center.x + d.x * (Rw - .15), 5.9, center.z + d.z * (Rw - .15), yaw);
        this.box(area, M.hull, fw, 1, .6, px, 11.5, pz, yaw);
        for (const s of [-1, 0, 1])
          this.box(area, M.trim, .3, 10.4, .45, px + t.x * s * fw / 3.2 - d.x * .1, 5.9, pz + t.z * s * fw / 3.2 - d.z * .1, yaw);
        continue;
      }
      if (opts.bandK && opts.bandK.includes(k)) {
        this.box(area, M.wall, fw, 1.05, .55, px, .525, pz, yaw);
        this.box(area, M.glass, fw - .4, 2.62, .16, center.x + d.x * (Rw - .15), 2.35, center.z + d.z * (Rw - .15), yaw);
        this.box(area, M.wall, fw, 8.35, .55, px, 7.825, pz, yaw);
        this.strip(area, M.neonCyan, fw - .3, px - d.x * .35, 1.1, pz - d.z * .35, yaw);
        continue;
      }
      if (opts.collarK === k) {
        const pw = (fw - 4.4) / 2;
        for (const s of [-1, 1])
          this.box(area, M.wall, pw, 12, .55, px + t.x * s * (fw / 2 - pw / 2), 6, pz + t.z * s * (fw / 2 - pw / 2), yaw);
        this.box(area, M.wall, 4.4, 4.2, .55, px, 2.1, pz, yaw);
        this.box(area, M.wall, 4.4, 3.4, .55, px, 10.3, pz, yaw);
        this.torus(area, M.trim, 4.6, .5, px, 6.4, pz, 20, 'solid', Math.PI / 2).rotation.y = yaw;
        continue;
      }
      this.box(area, M.wall, fw, 12, .55, px, 6, pz, yaw);
      this.strip(area, M.neonCyan, fw - .3, px - d.x * .35, .18, pz - d.z * .35, yaw);
    }
    this.cyl(area, M.floor, Rw * 2 - .2, Rw * 2 - .2, .5, center.x, -.25, center.z, facets);
    this.cyl(area, M.ceil, Rw * 2 - .2, Rw * 2 - .2, .5, center.x, 11.9, center.z, facets);
    this.torus(area, M.neonCyan, Rw * 2 - 3, .16, center.x, 11.6, center.z, facets * 4);
    /* внешняя обшивка + маяк */
    this.cyl(area, M.hull, Rw * 2 + 1.4, Rw * 2 + 1.4, 1.1, center.x, 12.6, center.z, facets, 'solid');
    this.cyl(area, M.hull, Rw * 2 + 1.4, Rw * 2 + 1.4, 1.1, center.x, -1, center.z, facets, 'solid');
    const bm = this.mats.neon(PAL.red, 1.8);
    const beacon = MeshBuilder.CreateSphere('bcn', { diameter: .7, segments: 8 }, this.scene);
    beacon.position.set(center.x, 13.6, center.z); beacon.material = bm; beacon.isPickable = false;
    area.props.push(beacon);
    this.beacons.push({ mat: bm, phase: rnd() * 6, speed: rr(1.5, 2.4), base: C3(PAL.red) });
    return center;
  }
  makeDoor(area, center, phi, d, t) {
    const M = this.mats, yaw = yawRadial(phi);
    const panels = [];
    for (const s of [-1, 1]) {
      const p = MeshBuilder.CreateBox('door', { width: 3.25, height: 5.5, depth: .3 }, this.scene);
      const base = center.add(t.scale(s * 1.63)).add(V3(0, 2.75, 0));
      p.position.copyFrom(base);
      p.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, 0);
      p.material = M.hullDark; p.isPickable = false; p.checkCollisions = true;
      const edge = MeshBuilder.CreateBox('doorE', { width: .12, height: 5.5, depth: .34 }, this.scene);
      edge.material = M.neonCyan; edge.parent = p; edge.position.x = -s * 1.56; edge.isPickable = false;
      area.props.push(p);
      panels.push({ mesh: p, base, dir: t.scale(s) });
    }
    this.box(area, M.trim, 7.2, .4, .8, center.x, 5.7, center.z, yaw);
    this.doors.push({ center: center.add(V3(0, 1.5, 0)), panels, open: 0, wasOpen: false });
  }
  consoleProp(area, x, z, yaw, label, action, hex = PAL.cyan) {
    const M = this.mats;
    const body = MeshBuilder.CreateBox('cons', { width: 1.9, height: 1.12, depth: .8 }, this.scene);
    body.position.set(x, .56, z); body.rotation.y = yaw; body.material = M.hullDark;
    body.checkCollisions = true; body.isPickable = true;
    const scrM = this._holoMat('cons' + action, 'data', true);
    const scr = MeshBuilder.CreatePlane('consScr', { width: 1.7, height: .8, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    scr.parent = body; scr.position.set(0, .78, .12); scr.rotation.x = -.5; scr.material = scrM; scr.isPickable = true;
    const ring = MeshBuilder.CreateTorus('consRing', { diameter: 2.4, thickness: .06, tessellation: 28 }, this.scene);
    ring.position.set(x, .06, z); ring.material = this.mats.neon(hex, 1.4); ring.isPickable = false;
    area.props.push(body, ring);
    const entry = { label, action, meshes: [body, scr], pos: V3(x, 1, z) };
    body.metadata = { interact: entry }; scr.metadata = { interact: entry };
    this.interactables.push(entry);
    return body;
  }
  /* ---------- МОСТИК ---------- */
  buildBridge() {
    const M = this.mats, a = 0, d = dirOf(a);
    const area = this.addArea('bridge', 'Командный мост', 'Панорамный обзор Теи-Прим. Голостол тактической навигации.', d.scale(102), 15, d.scale(95).add(V3(0, 1.05, 0)), yawRadial(a));
    const c = this.moduleShell(area, a, { fullGlassK: [0, 11], bandK: [1] });
    this.cyl(area, M.trim, 12, 12.6, .28, c.x + 3, .14, c.z, 24, 'prop');
    this.ramp(area, V3(c.x - 4.2, .02, c.z + 2.6), V3(c.x - 2.2, .3, c.z + 2.6), 1.6, M.trim, false);
    const holoTable = this.cyl(area, M.hullDark, 2.2, 2.6, .85, c.x + 4, .7, c.z, 20, 'prop');
    this.torus(area, M.neonBlue, 2.5, .1, c.x + 4, 1.15, c.z, 32);
    /* голограммы над столом */
    const mkWire = (name, hex) => {
      const m = this.mats.neon(hex, 1.4); m.wireframe = true; m.alpha = .85; m.alphaIndex = 20; return m;
    };
    const groups = [];
    const gp = new TransformNode('holoPlanet', this.scene); gp.position.set(c.x + 4, 2.6, c.z);
    const ps = MeshBuilder.CreateSphere('hp', { diameter: 1.7, segments: 12 }, this.scene);
    ps.material = mkWire('hpw', PAL.blue); ps.parent = gp; ps.isPickable = false;
    const pr = MeshBuilder.CreateTorus('hpr', { diameter: 2.4, thickness: .04, tessellation: 40 }, this.scene);
    pr.material = M.neonCyan; pr.parent = gp; pr.isPickable = false; pr.rotation.x = .4;
    const pm = MeshBuilder.CreateSphere('hpm', { diameter: .22, segments: 8 }, this.scene);
    pm.material = M.neonAmber; pm.parent = gp; pm.isPickable = false; pm.position.x = 1.5;
    groups.push(gp);
    const gs = new TransformNode('holoSchema', this.scene); gs.position.copyFrom(gp.position);
    const hr = MeshBuilder.CreateTorus('hs1', { diameter: 2.2, thickness: .04, tessellation: 36 }, this.scene);
    hr.material = mkWire('hsw', PAL.cyan); hr.parent = gs; hr.isPickable = false;
    const hc = MeshBuilder.CreateSphere('hs2', { diameter: .5, segments: 8 }, this.scene);
    hc.material = M.neonCyan; hc.parent = gs; hc.isPickable = false;
    for (let i = 0; i < 6; i++) {
      const sp = MeshBuilder.CreateCylinder('hsp', { diameter: .06, height: 1.1 }, this.scene);
      sp.material = M.neonBlue; sp.parent = gs; sp.isPickable = false;
      const aa = i * Math.PI / 3;
      sp.position.set(Math.cos(aa) * .6, 0, Math.sin(aa) * .6);
      sp.rotation.set(Math.PI / 2, 0, -aa + Math.PI / 2);
    }
    groups.push(gs);
    const gt = new TransformNode('holoTraffic', this.scene); gt.position.copyFrom(gp.position);
    const tr = MeshBuilder.CreateTorus('ht1', { diameter: 2.6, thickness: .03, tessellation: 40 }, this.scene);
    tr.material = mkWire('htw', PAL.amber); tr.parent = gt; tr.isPickable = false; tr.rotation.x = .3;
    const dots = [];
    for (let i = 0; i < 3; i++) {
      const dot = MeshBuilder.CreateSphere('htd', { diameter: .16, segments: 6 }, this.scene);
      dot.material = M.neonAmber; dot.parent = gt; dot.isPickable = false;
      dots.push({ mesh: dot, ph: i * 2.1 });
    }
    groups.push(gt);
    groups.forEach((g, i) => { g.setEnabled(i === 0); area.props.push(...g.getChildMeshes()); });
    this.bridge = { groups, trafficDots: dots, mode: 0, table: holoTable, pos: gp.position.clone() };
    /* пульты */
    const yaw = yawRadial(a);
    for (const off of [-3.4, 0, 3.4]) {
      const px = c.x + 8.6, pz = c.z + off;
      this.box(area, M.hullDark, 2.3, .95, .8, px, .48, pz, yaw, 'prop');
      const sm = this._holoMat('bridgeScr', 'radar');
      const scr = this.panelMesh(area, sm, 2.1, .95, px + .15, 1.35, pz, yaw);
      scr.rotation.x = -.35;
    }
    this.consoleProp(area, c.x - 1.5, c.z + 4.6, yaw + Math.PI, 'Голостол: сменить проекцию', 'bridge', PAL.blue);
    /* кресло капитана */
    this.box(area, M.fabric, 1.1, .5, 1.1, c.x + 1.4, .55, c.z, yaw, 'prop');
    this.box(area, M.fabric, 1.1, 1.3, .25, c.x + 1.05, 1.2, c.z, yaw, 'prop');
    const sm = this.signTex('КОМАНДНЫЙ МОСТИК', 'СЕКЦИЯ 01 · ДОСТУП A', PAL.blue);
    this.panelMesh(area, sm, 5.4, 1.35, c.x - 12.9, 7.2, c.z, yaw + Math.PI / 2 + Math.PI);
  }
  /* ---------- РЕАКТОР ---------- */
  buildReactor() {
    const M = this.mats, a = Math.PI / 3, d = dirOf(a);
    const area = this.addArea('reactor', 'Реакторный зал', 'Тороидальный синтез «Гелиос-М». Мощность 4.2 ТВт.', d.scale(102), 15, d.scale(95).add(V3(0, 1.05, 0)), yawRadial(a));
    const c = this.moduleShell(area, a, { bandK: [2, 10] });
    this.cyl(area, M.glass, 7, 7, 9.4, c.x, 4.7, c.z, 24, 'solid', true);
    this.cyl(area, M.trim, 7.6, 8.2, .5, c.x, .25, c.z, 24, 'prop');
    this.cyl(area, M.trim, 7.6, 7.6, .5, c.x, 9.6, c.z, 24, 'prop');
    const coreM = new StandardMaterial('coreM', this.scene);
    coreM.emissiveColor = C3(PAL.magenta).scale(1.6); coreM.disableLighting = true;
    const core = MeshBuilder.CreateCylinder('core', { diameter: 2.1, height: 9, tessellation: 20 }, this.scene);
    core.position.set(c.x, 4.8, c.z); core.material = coreM; core.isPickable = false;
    area.props.push(core);
    const coils = [];
    [[4.6, 2.4, .9, .5], [5.6, 4.8, -.6, .9], [6.4, 7.2, .45, -.7]].forEach(([dia, y, sp, tilt]) => {
      const root = new TransformNode('coil', this.scene);
      root.position.set(c.x, y, c.z);
      const t1 = MeshBuilder.CreateTorus('coilT', { diameter: dia, thickness: .32, tessellation: 36 }, this.scene);
      t1.material = M.trim; t1.parent = root; t1.isPickable = false;
      const t2 = MeshBuilder.CreateTorus('coilN', { diameter: dia, thickness: .1, tessellation: 36 }, this.scene);
      t2.material = M.neonMagenta; t2.parent = root; t2.position.y = .2; t2.isPickable = false;
      root.rotation.x = tilt; root._sp = sp;
      area.props.push(t1, t2); coils.push(root);
    });
    const hz = this.torus(area, M.neonAmber, 9.6, .5, c.x, .06, c.z, 40);
    hz.scaling.y = .12;
    for (let i = 0; i < 4; i++) {
      const aa = a + rad(45 + i * 90), dd = dirOf(aa);
      const px = c.x + dd.x * 10.5, pz = c.z + dd.z * 10.5;
      this.box(area, M.hullDark, 1.6, 5.2, 1.6, px, 2.6, pz, yawRadial(aa), 'prop');
      this.strip(area, M.neonMagenta, .1, px - dd.x * .85, 2.6, pz - dd.z * .85, 0, .1, 4.6);
    }
    this.consoleProp(area, c.x - Math.cos(a) * 8.8 + Math.sin(a) * 3, c.z - Math.sin(a) * 8.8 - Math.cos(a) * 3, yawRadial(a) + Math.PI, 'Реактор: форсаж синтеза', 'reactor', PAL.magenta);
    this.reactor = { core, coreMat: coreM, coils, pos: V3(c.x, 4.5, c.z), overdrive: false };
    const sm = this.signTex('РЕАКТОР «ГЕЛИОС-М»', 'ОПАСНО · ПОЛЕ ВЫСОКОЙ ЭНЕРГИИ', PAL.magenta);
    this.panelMesh(area, sm, 5.6, 1.4, c.x - Math.cos(a) * 12.9, 7.4, c.z - Math.sin(a) * 12.9, yawRadial(a) + Math.PI / 2 + Math.PI);
  }
  /* ---------- СТЫКОВКА ---------- */
  buildDocking() {
    const M = this.mats, a = 2 * Math.PI / 3, d = dirOf(a);
    const area = this.addArea('docking', 'Стыковочный узел', 'Приём челноков класса «Стриж». Шлюз D-2 герметичен.', d.scale(102), 15, d.scale(95).add(V3(0, 1.05, 0)), yawRadial(a));
    const c = this.moduleShell(area, a, { collarK: 0, bandK: [1, 11] });
    const out = dirOf(a);
    this.tube(area, M.hull, [c.add(out.scale(13.6)).add(V3(0, 6.4, 0)), c.add(out.scale(19.5)).add(V3(0, 6.4, 0))], 1.9, 'solid');
    this.torus(area, M.neonCyan, 4.2, .18, c.x + out.x * 15.5, 6.4, c.z + out.z * 15.5, 20, 'deco', Math.PI / 2).rotation.y = yawRadial(a);
    for (const s of [-1, 1]) {
      const t = tanOf(a);
      this.box(area, M.trim, 1, 1, 7, c.x + out.x * 21 + t.x * s * 2.6, 6.4 + s * 1.2, c.z + out.z * 21 + t.z * s * 2.6, yawRadial(a), 'deco');
    }
    this.dockShipAnchor = { pos: c.add(out.scale(24)).add(V3(0, 6.4, 0)), yaw: yawRadial(a) + Math.PI };
    /* грузы */
    this._crateBase = MeshBuilder.CreateBox('crate', { width: 1.25, height: 1.25, depth: 1.25 }, this.scene);
    this._crateBase.material = M.crate; this._crateBase.isPickable = false;
    this._crateBase.setEnabled(false);
    this.crateSpots = [];
    const putCrate = (x, y, z, ry) => {
      const inst = this._crateBase.createInstance('crateI');
      inst.position.set(x, y, z); inst.rotation.y = ry; inst.isPickable = false;
      area.props.push(inst);
      this.box(area, M.hullDark, 1.25, 1.25, 1.25, x, y, z, ry, 'solid'); // коллайдер-прокси
      this.crateSpots.push(inst);
    };
    for (let i = 0; i < 5; i++) {
      const t = tanOf(a), px = c.x - d.x * 5 + t.x * (i * 1.5 - 3), pz = c.z - d.z * 5 + t.z * (i * 1.5 - 3);
      putCrate(px, .63, pz, rr(-.2, .2));
      if (i % 2 === 0) putCrate(px, 1.88, pz, rr(-.3, .3));
    }
    this.consoleProp(area, c.x - d.x * 8, c.z - d.z * 8, yawRadial(a), 'Шлюз D-2: диагностика', 'dock', PAL.cyan);
    const sm = this.signTex('СТЫКОВОЧНЫЙ УЗЕЛ D-2', 'ЧЕЛНОК «СТРИЖ-4» · ПРИСТЫКОВАН', PAL.cyan);
    this.panelMesh(area, sm, 5.6, 1.4, c.x - d.x * 12.9, 7.4, c.z - d.z * 12.9, yawRadial(a) + Math.PI / 2 + Math.PI);
  }
  /* ---------- АНГАР ---------- */
  buildHangar() {
    const M = this.mats, a = Math.PI, d = dirOf(a);
    const area = this.addArea('hangar', 'Ангар «Киль»', 'Открытый шлюз удерживает силовое поле. Тяжёлые челноки.', d.scale(102), 15.5, d.scale(95).add(V3(0, 1.05, 0)), yawRadial(a));
    const c = this.moduleShell(area, a, { facets: 8, gateK: 0, bandK: [2, 6] });
    const gatePos = c.add(d.scale(this.R_WALL_MOD)).add(V3(0, 3.6, 0));
    /* силовое поле */
    const fM = new StandardMaterial('fieldM', this.scene);
    fM.emissiveTexture = this.mats.hexT; fM.opacityTexture = this.mats.hexT;
    fM.emissiveColor = C3(PAL.cyan).scale(1.1); fM.disableLighting = true;
    fM.alphaMode = Constants.ALPHA_ADD; fM.backFaceCulling = false; fM.alphaIndex = 21; fM.alpha = .8;
    const field = MeshBuilder.CreatePlane('field', { width: 10, height: 7.2, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    field.position.copyFrom(gatePos); field.rotation.y = yawRadial(a); field.material = fM; field.isPickable = false;
    area.props.push(field);
    const collider = MeshBuilder.CreateBox('fieldCol', { width: 10.4, height: 7.4, depth: .35 }, this.scene);
    collider.position.copyFrom(gatePos); collider.rotation.y = yawRadial(a);
    collider.isVisible = false; collider.checkCollisions = true; collider.isPickable = true;
    this.solids.push(collider);
    this.forceField = { mesh: field, mat: fM, tex: this.mats.hexT, pos: gatePos.clone() };
    this.strip(area, M.neonAmber, 10.4, gatePos.x, .12, gatePos.z, yawRadial(a), .2, .1);
    /* посадочные площадки и техника */
    const t = tanOf(a);
    this.hangarPads = [];
    for (const s of [-1, 1]) {
      const px = c.x + d.x * 2 + t.x * s * 6, pz = c.z + d.z * 2 + t.z * s * 6;
      this.cyl(area, M.trim, 6.4, 6.8, .18, px, .09, pz, 20, 'prop');
      this.torus(area, M.neonAmber, 6.2, .12, px, .2, pz, 32);
      this.hangarPads.push({ pos: V3(px, .18, pz), yaw: yawRadial(a) + Math.PI });
    }
    for (let i = 0; i < 6; i++) {
      const px = c.x - d.x * 8 + t.x * (i * 1.4 - 3.5), pz = c.z - d.z * 8 + t.z * (i * 1.4 - 3.5);
      const inst = this._crateBase.createInstance('hcrate');
      inst.position.set(px, .63 + (i % 3 === 0 ? 1.25 : 0), pz); inst.rotation.y = rr(-.3, .3); inst.isPickable = false;
      area.props.push(inst);
      this.box(area, M.hullDark, 1.25, i % 3 === 0 ? 2.5 : 1.25, 1.25, px, (i % 3 === 0 ? 1.25 : .63), pz, 0, 'solid');
    }
    this.box(area, M.trim, 22, .6, .8, c.x, 10.6, c.z, yawRadial(a), 'deco');
    this.cyl(area, M.hullDark, .12, .12, 3.4, c.x + 3, 8.9, c.z, 6, 'deco');
    this.tube(area, M.copper, [c.add(t.scale(12)).add(V3(0, 1, 0)), c.add(t.scale(12)).add(V3(0, 9, 0)), c.add(t.scale(6)).add(V3(0, 10.4, 0))], .22);
    /* световые shafts */
    const shaftT = canvasTex(this.scene, 'shaftT', 64, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(200,235,255,.5)'); g.addColorStop(1, 'rgba(200,235,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
    shaftT.hasAlpha = true;
    const shafts = [];
    for (const s of [-1, 1]) {
      const sm = new StandardMaterial('shaftM' + s, this.scene);
      sm.emissiveTexture = shaftT; sm.opacityTexture = shaftT; sm.disableLighting = true;
      sm.alphaMode = Constants.ALPHA_ADD; sm.backFaceCulling = false; sm.alphaIndex = 19;
      sm.emissiveColor = C3('#bfe6ff');
      const cone = MeshBuilder.CreateCylinder('shaft', { diameterTop: .8, diameterBottom: 6, height: 10.4, tessellation: 16, cap: Mesh.NO_CAP }, this.scene);
      cone.position.set(c.x + t.x * s * 6, 6.4, c.z + t.z * s * 6); cone.material = sm; cone.isPickable = false;
      area.props.push(cone); shafts.push(sm);
      this.cyl(area, M.neonWhite, 1.1, 1.3, .2, c.x + t.x * s * 6, 11.6, c.z + t.z * s * 6, 12, 'deco');
    }
    /* огни приближения снаружи */
    const chase = [];
    for (let i = 0; i < 8; i++) {
      for (const s of [-1, 1]) {
        const bm = this.mats.neon(PAL.amber, 1.6);
        const b = MeshBuilder.CreateBox('chase', { width: .5, height: .25, depth: .5 }, this.scene);
        b.position.set(gatePos.x + d.x * (5 + i * 5), 3.6, gatePos.z + t.z * s * 5.6 + d.z * (5 + i * 5));
        b.material = bm; b.isPickable = false;
        area.props.push(b); chase.push({ mat: bm, i, base: C3(PAL.amber) });
      }
    }
    const sm = this.signTex('АНГАР «КИЛЬ»', 'СИЛОВОЕ ПОЛЕ АКТИВНО', PAL.amber);
    this.panelMesh(area, sm, 8, 2, gatePos.x + d.x * .6, 8.6, gatePos.z + d.z * .6, yawRadial(a));
    const deckT = canvasTex(this.scene, 'deckT', 256, 256, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.strokeStyle = 'rgba(255,176,58,.9)'; c.lineWidth = 6;
      c.strokeRect(14, 14, w - 28, h - 28);
      c.beginPath(); c.arc(w / 2, h / 2, 70, 0, 7); c.stroke();
      c.font = 'bold 84px "Russo One"'; c.fillStyle = 'rgba(255,176,58,.9)';
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('H', w / 2, h / 2 + 6);
    });
    deckT.hasAlpha = true;
    const deckM = new StandardMaterial('deckM', this.scene);
    deckM.emissiveTexture = deckT; deckM.opacityTexture = deckT; deckM.disableLighting = true;
    deckM.emissiveColor = new Color3(.8, .7, .4); deckM.alphaIndex = 4;
    const deck = MeshBuilder.CreatePlane('deck', { width: 11, height: 11 }, this.scene);
    deck.rotation.x = Math.PI / 2; deck.position.set(c.x - d.x * 2, .03, c.z - d.z * 2);
    deck.material = deckM; deck.isPickable = false;
    area.props.push(deck);
    this.hangar = { pos: c, gatePos, shafts, chase };
  }
  /* ---------- ЖИЛОЙ ---------- */
  buildHabitat() {
    const M = this.mats, a = 4 * Math.PI / 3, d = dirOf(a);
    const area = this.addArea('habitat', 'Жилой модуль', 'Каюты экипажа, кают-компания. Тёплый свет — дефицит роскоши.', d.scale(102), 15, d.scale(95).add(V3(0, 1.05, 0)), yawRadial(a));
    const c = this.moduleShell(area, a, { bandK: [0, 2, 10] });
    const t = tanOf(a);
    for (let i = 0; i < 6; i++) {
      const phi = a + rad(100 + i * 28), dd = dirOf(phi);
      const px = c.x + dd.x * 11.6, pz = c.z + dd.z * 11.6, yaw = yawRadial(phi);
      this.box(area, M.hullDark, 2.5, 2.6, 1.5, px, 1.3, pz, yaw, 'prop');
      this.box(area, M.neonWarm, 1.9, .5, .06, px - dd.x * .78, 1.7, pz - dd.z * .78, yaw, 'deco');
      this.box(area, M.fabric, 2.1, .35, 1.2, px - dd.x * .3, .5, pz - dd.z * .3, yaw, 'prop');
    }
    this.cyl(area, M.trim, 2.6, 2.2, .75, c.x, .38, c.z, 16, 'prop');
    this.cyl(area, M.hullDark, .3, .4, .75, c.x, .38, c.z, 8, 'prop');
    for (let i = 0; i < 4; i++) {
      const aa = i * Math.PI / 2 + .4;
      this.cyl(area, M.fabric, .8, .7, .55, c.x + Math.cos(aa) * 2.2, .28, c.z + Math.sin(aa) * 2.2, 10, 'prop');
    }
    for (let i = 0; i < 4; i++) {
      this.box(area, M.trim, 1.1, 2.4, .6, c.x - d.x * 9 + t.x * (i * 1.3 - 2), 1.2, c.z - d.z * 9 + t.z * (i * 1.3 - 2), yawRadial(a), 'prop');
    }
    for (let i = 0; i < 3; i++) {
      const px = c.x + t.x * (i * 4 - 4) - d.x * 3, pz = c.z + t.z * (i * 4 - 4) - d.z * 3;
      this.cyl(area, M.trim, 1.1, .9, .9, px, .45, pz, 10, 'prop');
      const bush = MeshBuilder.CreateSphere('hb', { diameter: 1.4, segments: 6 }, this.scene);
      bush.position.set(px, 1.35, pz); bush.material = i % 2 ? M.plantA : M.plantB; bush.isPickable = false;
      this._bucket(area, bush.material, 'prop').push(bush);
    }
    const posterT = canvasTex(this.scene, 'poster', 256, 384, (c2, w, h) => {
      const g = c2.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#1a2c6e'); g.addColorStop(.5, '#5b2a86'); g.addColorStop(1, '#0d1330');
      c2.fillStyle = g; c2.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) { c2.fillStyle = `rgba(255,255,255,${rr(.3, 1)})`; c2.fillRect(rnd() * w, rnd() * h, 1.4, 1.4); }
      c2.fillStyle = '#4db8ff'; c2.beginPath(); c2.arc(w * .68, h * .4, 58, 0, 7); c2.fill();
      c2.fillStyle = 'rgba(10,16,40,.55)'; c2.beginPath(); c2.arc(w * .6, h * .36, 58, 0, 7); c2.fill();
      c2.fillStyle = '#fff'; c2.font = '26px "Russo One"'; c2.fillText('ТЕЯ-ПРИМ', 20, h - 64);
      c2.font = '15px "Exo 2"'; c2.fillStyle = 'rgba(220,235,255,.8)'; c2.fillText('вид с орбиты · 412 км', 20, h - 36);
    });
    const posterM = new StandardMaterial('posterM', this.scene);
    posterM.emissiveTexture = posterT; posterM.disableLighting = true; posterM.emissiveColor = new Color3(.75, .75, .8);
    for (const s of [-1, 1]) {
      const phi = a + rad(s * 60), dd = dirOf(phi);
      this.panelMesh(area, posterM, 2.2, 3.3, c.x + dd.x * 13.2, 4.4, c.z + dd.z * 13.2, yawRadial(phi) + Math.PI);
    }
    const sm = this.signTex('ЖИЛОЙ МОДУЛЬ', 'КАЮТЫ 214 · КАЮТ-КОМПАНИЯ', PAL.warm);
    this.panelMesh(area, sm, 5.2, 1.3, c.x - d.x * 12.9, 7.4, c.z - d.z * 12.9, yawRadial(a) + Math.PI / 2 + Math.PI);
  }
  /* ---------- ГИДРОПОНИКА ---------- */
  buildHydro() {
    const M = this.mats, a = 5 * Math.PI / 3, d = dirOf(a);
    const area = this.addArea('hydro', 'Гидропоника', 'Оранжерея замкнутого цикла. Фитолампы спектр «Аврора».', d.scale(102), 15, d.scale(95).add(V3(0, 1.05, 0)), yawRadial(a));
    const c = this.moduleShell(area, a, { bandK: [1, 11] });
    const t = tanOf(a), yaw = yawRadial(a);
    const rows = [];
    for (let i = 0; i < 4; i++) {
      const off = (i - 1.5) * 3.1;
      const px = c.x + t.x * off + d.x * 1.5, pz = c.z + t.z * off + d.z * 1.5;
      this.box(area, M.trim, 1.5, .85, 8.4, px, .43, pz, yaw, 'prop');
      this.box(area, M.soil, 1.3, .2, 8.2, px, .86, pz, yaw, 'prop');
      for (let k = 0; k < 8; k++) {
        const b = MeshBuilder.CreateSphere('leaf', { diameter: rr(.55, .95), segments: 5 }, this.scene);
        const lz = (k - 3.5) * 1.02;
        b.position.set(px + t.x * lz + rr(-.2, .2), 1.15 + rr(0, .2), pz + t.z * lz + rr(-.2, .2));
        b.scaling.y = rr(.7, 1.1); b.material = k % 2 ? M.plantA : M.plantB; b.isPickable = false;
        this._bucket(area, b.material, 'prop').push(b);
      }
      this.box(area, M.trim, .12, 2.6, .12, px + t.x * 4.1, 2.2, pz + t.z * 4.1, yaw, 'deco');
      this.box(area, M.trim, .12, 2.6, .12, px - t.x * 4.1, 2.2, pz - t.z * 4.1, yaw, 'deco');
      const gm = this.mats.neon(PAL.grow, 1.5);
      this.box(area, gm, .5, .12, 8.4, px, 3.4, pz, yaw, 'deco');
      (this.growMats || (this.growMats = [])).push(gm);
      rows.push(V3(px, 1.2, pz));
    }
    this.cyl(area, M.hullDark, 2.4, 2.4, 3.4, c.x - d.x * 8, 1.7, c.z - d.z * 8, 16, 'prop');
    this.tube(area, M.copper, [V3(c.x - d.x * 8, 3.4, c.z - d.z * 8), V3(c.x - d.x * 4, 4.6, c.z - d.z * 4), V3(c.x, 4.6, c.z)], .16);
    this.consoleProp(area, c.x - d.x * 8 + t.x * 3.4, c.z - d.z * 8 + t.z * 3.4, yaw + Math.PI, 'Гидропоника: цикл полива', 'hydro', PAL.green);
    this.hydro = { pos: c, rows, mistCenter: V3(c.x, 2.4, c.z) };
    const sm = this.signTex('ГИДРОПОНИКА', 'ОРАНЖЕРЕЯ · ЦИКЛ O₂ ЗАМКНУТ', PAL.green);
    this.panelMesh(area, sm, 5.2, 1.3, c.x - d.x * 12.9, 7.4, c.z - d.z * 12.9, yaw + Math.PI / 2 + Math.PI);
  }
  /* ---------- ТЕХТУННЕЛИ ---------- */
  buildTech() {
    const M = this.mats, a = 5 * Math.PI / 3, d = dirOf(a), t = tanOf(a), yaw = yawRadial(a);
    const c = d.scale(102);
    const area = this.addArea('tech', 'Технические туннели', 'Нижняя палуба: силовые магистрали и парораспределение.', V3(c.x, -4.5, c.z), 12, V3(c.x - d.x * 3, -3.4, c.z - d.z * 3), yaw, -8, -1.5);
    const at = (r, off, y) => [d.x * r + t.x * off, y, d.z * r + t.z * off];
    this.box(area, M.floor, 4.2, .4, 52, ...at(68, 1.9, -4.7), yaw);
    this.box(area, M.ceil, 4.2, .4, 52, ...at(68, 1.9, -1.1), yaw);
    for (const s of [-1, 1])
      this.box(area, M.wall, .35, 3.4, 52, ...at(68, 1.9 + s * 2.1, -2.9), yaw);
    for (let r = 44; r < 93; r += 6) {
      this.box(area, M.trim, 4.2, .25, .4, ...at(r, 1.9, -1.35), yaw);
      this.strip(area, M.neonAmber, 4, ...at(r, 1.9, -4.45), yaw, .08, .05);
    }
    for (const s of [-1, 1]) for (let p = 0; p < 3; p++)
      this.tube(area, p === 1 ? M.copper : M.trim, [V3(...at(43, 1.9 + s * 1.85, -2 - p * .5)), V3(...at(93, 1.9 + s * 1.85, -2 - p * .5))], .14 + p * .04);
    /* техзал */
    this.box(area, M.floor, 16, .4, 14, c.x, -4.7, c.z, yaw);
    this.box(area, M.ceil, 16, .4, 14, c.x, -.95, c.z, yaw);
    this.box(area, M.wall, .4, 3.6, 14, c.x + t.x * 8, -2.8, c.z + t.z * 8, yaw);
    this.box(area, M.wall, .4, 3.6, 14, c.x - t.x * 8, -2.8, c.z - t.z * 8, yaw);
    this.box(area, M.wall, 16, 3.6, .4, c.x + d.x * 7, -2.8, c.z + d.z * 7, yaw);
    this.box(area, M.wall, 5.9, 3.6, .4, c.x - d.x * 7 + t.x * 5, -2.8, c.z - d.z * 7 + t.z * 5, yaw);
    this.box(area, M.wall, 5.9, 3.6, .4, c.x - d.x * 7 - t.x * 5, -2.8, c.z - d.z * 7 - t.z * 5, yaw);
    const conduitM = this.mats.neon(PAL.cyan, 1.6, true);
    this.cyl(area, conduitM, 1.3, 1.3, 3.5, c.x + d.x * 4, -2.85, c.z + d.z * 4, 14, 'deco');
    this.cyl(area, M.trim, 2, 2.3, .3, c.x + d.x * 4, -4.4, c.z + d.z * 4, 14, 'prop');
    for (let i = 0; i < 4; i++) {
      const off = (i - 1.5) * 1.1;
      this.tube(area, i % 2 ? M.copper : M.trim, [V3(c.x + t.x * 7.5, -1.6 - i * .4, c.z + t.z * 7.5), V3(c.x + t.x * off, -1.6 - i * .4, c.z + t.z * off), V3(c.x + t.x * off, -4.2, c.z + t.z * off)], .15);
      const valve = MeshBuilder.CreateTorus('valve', { diameter: .7, thickness: .1, tessellation: 14 }, this.scene);
      valve.position.set(c.x + t.x * off, -2.6, c.z + t.z * off); valve.rotation.x = Math.PI / 2;
      valve.material = M.neonRed; valve.isPickable = false;
      this._bucket(area, M.neonRed, 'deco').push(valve);
    }
    for (let i = 0; i < 3; i++) {
      const gm = this.mats.neon(PAL.amber, 1.2);
      this.box(area, gm, .9, .6, .08, c.x - t.x * 7.7 + d.x * (i * 2 - 2), -2.4, c.z - t.z * 7.7 + d.z * (i * 2 - 2), yaw + Math.PI / 2, 'deco');
    }
    this.strip(area, M.neonRed, 15.5, c.x, -1.2, c.z, yaw, .1, .06);
    this.tech = { pos: V3(c.x, -2.8, c.z), flickerPos: V3(c.x, -1.6, c.z), tunnelLightPos: V3(...at(68, 1.9, -1.8)), steamSpots: [V3(c.x - t.x * 6, -4.2, c.z - t.z * 6), V3(...at(60, 3.4, -4.2))] };
    const sm = this.signTex('ТЕХУРОВЕНЬ −1', 'СИЛОВЫЕ МАГИСТРАЛИ · ДОСТУП C', PAL.amber);
    this.panelMesh(area, sm, 4.2, 1.05, c.x - d.x * 6.7, -1.7, c.z - d.z * 6.7, yaw + Math.PI / 2 + Math.PI);
  }
  /* ---------- ВНЕШНИЙ ПЕРИМЕТР ---------- */
  buildExterior() {
    const M = this.mats, S = this.scene;
    const ext = this.addArea('ext', 'Внешний периметр', '', V3(0, 0, 0), 1, V3(0, 1.05, 0), 0);
    ext.hidden = true;
    /* вращающиеся кольца */
    const ring1 = new TransformNode('ring1', S), ring2 = new TransformNode('ring2', S);
    const r1 = MeshBuilder.CreateTorus('ring1T', { diameter: 300, thickness: 7, tessellation: 96 }, S);
    r1.material = M.hull; r1.parent = ring1; r1.position.y = -2; r1.isPickable = false; r1.applyFog = false;
    const r1low = MeshBuilder.CreateTorus('ring1L', { diameter: 300, thickness: 7, tessellation: 32 }, S);
    r1low.material = M.hull; r1low.parent = ring1; r1low.position.y = -2; r1low.isPickable = false; r1low.applyFog = false;
    r1.addLODLevel(560, r1low);
    const r2 = MeshBuilder.CreateTorus('ring2T', { diameter: 232, thickness: 4.4, tessellation: 80 }, S);
    r2.material = M.hullDark; r2.parent = ring2; r2.position.y = 16; r2.isPickable = false; r2.applyFog = false;
    const r2low = MeshBuilder.CreateTorus('ring2L', { diameter: 232, thickness: 4.4, tessellation: 28 }, S);
    r2low.material = M.hullDark; r2low.parent = ring2; r2low.position.y = 16; r2low.isPickable = false; r2low.applyFog = false;
    r2.addLODLevel(520, r2low);
    /* окна колец — thin instances */
    const winM = this.mats.neon('#cfeaff', 1.5);
    const mkWins = (root, R, y, n, w, h) => {
      const base = MeshBuilder.CreateBox('rwin', { width: w, height: h, depth: .3 }, S);
      base.material = winM; base.isPickable = false; base.parent = root; base.applyFog = false;
      const buf = new Float32Array(n * 16);
      for (let i = 0; i < n; i++) {
        const phi = i / n * Math.PI * 2;
        const pos = V3(Math.cos(phi) * R, y, Math.sin(phi) * R);
        Matrix.Compose(V3(1, 1, 1), Quaternion.FromEulerAngles(0, yawRadial(phi), 0), pos).copyToArray(buf, i * 16);
      }
      base.thinInstanceSetBuffer('matrix', buf, 16, true);
      return base;
    };
    mkWins(ring1, 150.4, -3.2, 120, 1.4, .7); mkWins(ring1, 150.4, -.8, 120, 1.4, .7);
    mkWins(ring2, 116.3, 16, 90, 1.1, .55);
    for (let i = 0; i < 8; i++) {
      const phi = i * Math.PI / 4, d = dirOf(phi);
      const pod = MeshBuilder.CreateBox('pod', { width: 6, height: 5, depth: 11 }, S);
      pod.position.set(d.x * 150, -2, d.z * 150); pod.rotation.y = yawRadial(phi);
      pod.material = M.hullDark; pod.parent = ring1; pod.isPickable = false; pod.applyFog = false;
      const pn = MeshBuilder.CreateBox('podN', { width: 6.2, height: .2, depth: 11.2 }, S);
      pn.position.set(d.x * 150, .8, d.z * 150); pn.rotation.y = yawRadial(phi);
      pn.material = M.neonCyan; pn.parent = ring1; pn.isPickable = false; pn.applyFog = false;
    }
    this.ringRoot1 = ring1; this.ringRoot2 = ring2;
    /* спицы и подшипники */
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, d = dirOf(a), yaw = yawRadial(a);
      this.box(ext, M.hull, 2.4, 2.4, 32, d.x * 130, -2, d.z * 130, yaw);
      this.strip(ext, M.neonCyan, 32, d.x * 130, -.6, d.z * 130, yaw, .15, .1);
      this.torus(ext, M.neonCyan, 10, .5, d.x * 146, -2, d.z * 146, 24, 'deco', Math.PI / 2).rotation.y = yaw;
      const p0 = d.scale(103).add(V3(0, 12.8, 0)), p1 = d.scale(114).add(V3(0, 16, 0));
      this.ramp(ext, p0, p1, 1.6, M.hullDark, false);
    }
    /* шпиль и реакторный хребет */
    this.cyl(ext, M.hull, 3.6, 5, 12, 0, 15.5, 0, 12);
    this.cyl(ext, M.hullDark, 1.2, 2.4, 18, 0, 30, 0, 10);
    this.cyl(ext, M.trim, .25, .5, 14, 0, 45, 0, 8);
    const spireBeacon = this.mats.neon(PAL.red, 2.2);
    const sb = MeshBuilder.CreateSphere('spireB', { diameter: 1.1, segments: 8 }, S);
    sb.position.y = 52.4; sb.material = spireBeacon; sb.isPickable = false; sb.applyFog = false;
    ext.props.push(sb);
    this.beacons.push({ mat: spireBeacon, phase: 0, speed: 3.2, base: C3(PAL.red) });
    this.cyl(ext, M.hull, 9, 11, 10, 0, -6, 0, 12);
    this.cyl(ext, M.hullDark, 6, 8, 26, 0, -24, 0, 12);
    [[-12, 12.6], [-22, 10.4], [-32, 8.4]].forEach(([y, dia]) => this.torus(ext, M.neonMagenta, dia, .45, 0, y, 0, 32));
    for (let i = 0; i < 4; i++) {
      const phi = i * Math.PI / 2 + Math.PI / 4, d = dirOf(phi);
      this.box(ext, M.hullDark, .5, 16, 5, d.x * 8, -26, d.z * 8, yawRadial(phi));
    }
    /* солнечные крылья */
    for (const phi of [rad(30), rad(210)]) {
      const d = dirOf(phi), t = tanOf(phi), yaw = yawRadial(phi);
      this.box(ext, M.trim, 1.5, 1.5, 64, d.x * 61, 9, d.z * 61, yaw);
      for (let bank = 0; bank < 2; bank++) for (let gx = 0; gx < 4; gx++) for (let gz = 0; gz < 2; gz++) {
        const r = 44 + gx * 10.5, off = (bank ? 1 : -1) * (4 + gz * 6.2);
        const p = MeshBuilder.CreateBox('panel', { width: 5.8, height: .18, depth: 9.6 }, S);
        p.position.set(d.x * r + t.x * off, 9, d.z * r + t.z * off); p.rotation.y = yaw;
        p.material = M.solar; p.isPickable = false; p.applyFog = false;
        tileUV(p, 1, 1.6);
        this._bucket(ext, M.solar, 'deco').push(p);
        this.exteriorCastables.push(p);
      }
    }
    /* дроны обслуживания */
    for (let i = 0; i < 2; i++) {
      const root = new TransformNode('drone', S);
      const body = MeshBuilder.CreateSphere('drB', { diameter: .6, segments: 8 }, S);
      body.material = M.hullDark; body.parent = root; body.isPickable = false;
      const ring = MeshBuilder.CreateTorus('drR', { diameter: .95, thickness: .06, tessellation: 16 }, S);
      ring.material = i ? M.neonAmber : M.neonCyan; ring.parent = root; ring.isPickable = false;
      const eye = MeshBuilder.CreateSphere('drE', { diameter: .16, segments: 6 }, S);
      eye.material = M.neonRed; eye.parent = root; eye.position.z = .3; eye.isPickable = false;
      this.drones.push({ root, phase: i * 2.4, r: 10 + i * 9, y: 3.6 + i * 1.6, speed: .22 - i * .07 });
    }
    /* гребли — thin instances */
    const variants = [[.9, .5, .2], [.42, .42, .24], [.16, .16, .7]];
    const lists = [[], [], []];
    this.greebles.forEach(g => lists[g.v].push(g));
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, d = dirOf(a), c = d.scale(102);
      for (let k = 0; k < 10; k++) {
        const phi = a + rr(0, 6.28), dd = dirOf(phi);
        lists[k % 3].push({ x: c.x + dd.x * 13.2, y: rr(1, 9), z: c.z + dd.z * 13.2, ry: yawRadial(phi) });
      }
    }
    variants.forEach(([w, h, d], vi) => {
      const base = MeshBuilder.CreateBox('greeble' + vi, { width: w, height: h, depth: d }, S);
      base.material = M.hullDark; base.isPickable = false;
      const list = lists[vi];
      const buf = new Float32Array(list.length * 16);
      list.forEach((g, i) => Matrix.Compose(V3(1, 1, 1), Quaternion.FromEulerAngles(0, g.ry, 0), V3(g.x, g.y, g.z)).copyToArray(buf, i * 16));
      base.thinInstanceSetBuffer('matrix', buf, 16, true);
      base.addLODLevel(240, null);
      base.freezeWorldMatrix();
    });
  }
  /* ---------- финализация: merge / коллизии / octree ---------- */
  finalize() {
    const S = this.scene;
    for (const { area, mat, kind, list } of this._buckets.values()) {
      if (!list.length) continue;
      list.forEach(m => m.computeWorldMatrix(true));
      const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (!merged) continue;
      merged.name = area.id + '_' + mat.name + '_' + kind;
      merged.material = mat; merged.isPickable = false;
      merged.checkCollisions = kind !== 'deco';
      merged.receiveShadows = kind === 'solid';
      merged.freezeWorldMatrix();
      if (kind !== 'deco') { this.solids.push(merged); merged.isPickable = true; }
      if (kind === 'prop') {
        try {
          merged.occlusionType = Mesh.OCCULSION_TYPE_OPTIMISTIC;
          merged.occlusionRetryCount = 24;
        } catch (e) { }
        merged.addLODLevel(300, null);
      }
      if (area.id === 'ext') merged.applyFog = false;
      area.meshes.push(merged);
      if (kind === 'solid' && (area.id === 'ext' || mat === this.mats.hull || mat === this.mats.wall))
        this.exteriorCastables.push(merged);
    }
    this._buckets.clear();
    this.areas.forEach(a => a.props.forEach(p => { if (p.applyFog === undefined || a.id === 'ext') p.applyFog = a.id !== 'ext' ? true : false; }));
    try { S.createOrUpdateSelectionOctree(32, 2); } catch (e) { }
    this.areasAll = this.areas.filter(a => !a.hidden && !a.isCorridor);
  }
  areaAt(pos) {
    if (pos.y < -1.8) {
      const tech = this.areas.find(a => a.id === 'tech');
      const d = dirOf(5 * Math.PI / 3);
      const along = pos.x * d.x + pos.z * d.z;
      const side = Math.abs(pos.x * -d.z + pos.z * d.x);
      if (along > 26 && along < 112 && side < 9) return tech;
      return null;
    }
    const r2 = pos.x * pos.x + pos.z * pos.z;
    if (r2 < 27.5 * 27.5) return this.hubArea;
    let best = null, bd = 1e9;
    for (const a of this.areasAll) {
      if (a.id === 'hub') continue;
      const dx = pos.x - a.center.x, dz = pos.z - a.center.z, dd = dx * dx + dz * dz;
      if (dd < a.radius * a.radius && dd < bd) { best = a; bd = dd; }
    }
    if (best) return best;
    const ang = Math.atan2(pos.z, pos.x);
    for (let i = 0; i < 6; i++) {
      let da = Math.abs(ang - i * Math.PI / 3);
      da = Math.min(da, Math.PI * 2 - da);
      if (da < .14 && r2 > 25 * 25 && r2 < 90 * 90) return this.corridorAreas[i];
    }
    return null;
  }
}

/* ============================================================================
   LightingRig — солнце, HDR-ambient, точечные по зонам, тени, фонарь
   ==========================================================================*/
class LightingRig {
  constructor(scene) { this.scene = scene; }
  build(builder, sky, fpsCam) {
    const S = this.scene;
    const hemi = new HemisphericLight('hemi', V3(0, 1, 0), S);
    hemi.intensity = .24; hemi.diffuse = C3('#3a4a6e'); hemi.groundColor = C3('#0c1018');
    const sun = new DirectionalLight('sun', V3(-.45, -.3, -.84).normalize(), S);
    sun.intensity = 2.3; sun.diffuse = C3('#fff1d8'); sun.specular = C3('#fff6e6');
    sun.position = V3(.45, .3, .84).scale(420);
    sun.excludedMeshes = sky.noShadow;
    sun.shadowMinZ = 60; sun.shadowMaxZ = 900;
    sun.orthoLeft = -190; sun.orthoRight = 190; sun.orthoTop = 190; sun.orthoBottom = -190;
    sun.autoUpdateExtends = false;
    this.sun = sun; this.hemi = hemi;
    try {
      const sg = new ShadowGenerator(2048, sun);
      sg.usePercentageCloserFiltering = true;
      sg.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
      sg.bias = .0008; sg.normalBias = .03; sg.setDarkness(.4);
      builder.exteriorCastables.forEach(m => { try { sg.addShadowCaster(m, true); } catch (e) { } });
      this.shadow = sg;
    } catch (e) { this.shadow = null; }
    /* точечные по зонам */
    const mkPoint = (name, pos, hex, intensity, range, meshes) => {
      const l = new PointLight(name, pos, S);
      l.diffuse = C3(hex); l.specular = C3(hex).scale(.6);
      l.intensity = intensity; l.range = range; l.falloffType = Light.FALLOFF_STANDARD;
      l.includedOnlyMeshes = meshes.slice();
      return l;
    };
    const meshesOf = id => {
      const a = builder.areas.find(x => x.id === id);
      return a ? [...a.meshes, ...a.props.filter(p => p.getClassName && p.getClassName() === 'Mesh')] : [];
    };
    const hubM = meshesOf('hub');
    mkPoint('hubA', V3(0, 7.6, 0), '#cfeaff', 1.05, 58, hubM);
    mkPoint('hubB', V3(0, 3, 0), PAL.cyan, .5, 34, hubM);
    builder.corridorAreas.forEach((a, i) => {
      const d = dirOf(i * Math.PI / 3);
      mkPoint('cor' + i, d.scale(56).add(V3(0, 4.6, 0)), '#d8f2ff', .85, 40, [...a.meshes, ...a.props]);
    });
    const areaLight = (id, hex, inten, y = 6.5) => {
      const a = builder.areas.find(x => x.id === id);
      return mkPoint(id + 'L', a.center.add(V3(0, y, 0)), hex, inten, 44, [...a.meshes, ...a.props]);
    };
    this.reactorLight = mkPoint('reactorL', builder.reactor.pos, PAL.magenta, 1.3, 42, meshesOf('reactor'));
    areaLight('bridge', '#9fc4ff', .95);
    areaLight('docking', '#d8f2ff', .9);
    areaLight('hangar', '#ffe6c4', 1.1);
    areaLight('habitat', PAL.warm, 1.0);
    this.hydroLight = areaLight('hydro', '#e6c4ff', .95);
    this.techLight = mkPoint('techL', builder.tech.flickerPos, '#ffd9a0', .9, 26, meshesOf('tech'));
    mkPoint('tunnelL', builder.tech.tunnelLightPos, PAL.amber, .6, 34, meshesOf('tech'));
    /* нашлемный фонарь + мягкий заполняющий */
    const head = new SpotLight('head', V3(0, 0, 0), V3(0, 0, 1), .62, 22, S);
    head.parent = fpsCam; head.intensity = 0; head.range = 34;
    head.diffuse = C3('#fff3dd'); head.falloffType = Light.FALLOFF_STANDARD;
    head.includedOnlyMeshes = builder.solids.slice();
    this.headlamp = head; this.headOn = false;
    const fill = new PointLight('fill', V3(0, 0, 0), S);
    fill.parent = fpsCam; fill.intensity = .16; fill.range = 7;
    fill.diffuse = C3('#bcd8ff'); fill.falloffType = Light.FALLOFF_STANDARD;
    fill.includedOnlyMeshes = builder.solids.slice();
    this.fill = fill;
  }
  toggleHeadlamp() { this.headOn = !this.headOn; this.headlamp.intensity = this.headOn ? 2.6 : 0; return this.headOn; }
  setShadows(on) { this.sun.shadowEnabled = on; }
  bakeStatic() { if (this.shadow) this.shadow.getShadowMap().refreshRate = 0; }
}

/* ============================================================================
   PhysicsWorld — Havok WASM c откатом на kinematic collision system
   ==========================================================================*/
class PhysicsWorld {
  constructor(scene) { this.scene = scene; this.mode = 'kinematic'; this._doorUpdaters = []; }
  async init() {
    try {
      await Promise.race([
        new Promise((res, rej) => {
          const s = document.createElement('script');
        //s.src = 'https://cdn.babylonjs.com/havok/HavokPhysics_umd.js';
          s.src = 'https://gcore.jsdelivr.net/npm/@babylonjs/havok@1.3.14/lib/umd/HavokPhysics_umd.js';

          s.onload = res; s.onerror = () => rej(new Error('havok cdn'));
          document.head.appendChild(s);
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('havok timeout')), 16000))
      ]);
      const hk = await window.HavokPhysics();
      this.plugin = new HavokPlugin(true, hk);
      this.scene.enablePhysics(V3(0, -19, 0), this.plugin);
      this.mode = 'havok';
    } catch (e) {
      console.warn('Havok недоступен, kinematic-контроллер:', e && e.message);
      this.mode = 'kinematic';
      this.scene.collisionsEnabled = true;
    }
    return this.mode;
  }
  addStatic(mesh) {
    if (this.mode === 'havok') {
      try {
        mesh.computeWorldMatrix(true);
        new PhysicsAggregate(mesh, PhysicsShapeType.MESH, { mass: 0, friction: .9, restitution: 0 }, this.scene);
      } catch (e) { mesh.checkCollisions = true; }
    } else mesh.checkCollisions = true;
  }
  addDoor(mesh) {
    if (this.mode === 'havok') {
      try {
        mesh.computeWorldMatrix(true);
        const agg = new PhysicsAggregate(mesh, PhysicsShapeType.BOX, { mass: 1, friction: .5 }, this.scene);
        agg.body.setMotionType(PhysicsMotionType.ANIMATED);
        const q = mesh.rotationQuaternion.clone();
        return pos => agg.body.setTargetTransform(pos, q);
      } catch (e) { }
    }
    mesh.checkCollisions = true;
    return pos => { mesh.position.copyFrom(pos); mesh.computeWorldMatrix(true); };
  }
  createPlayer(mesh) {
    if (this.mode === 'havok') {
      mesh.computeWorldMatrix(true);
      const agg = new PhysicsAggregate(mesh, PhysicsShapeType.CAPSULE, { mass: 85, friction: .55, restitution: 0 }, this.scene);
      agg.body.setMassProperties({ inertia: V3(0, 0, 0) });
      agg.body.setCollisionCallbackEnabled(true);
      let lastGround = -10;
      agg.body.getCollisionObservable().add(ev => {
        if (ev.point && ev.normal && Math.abs(ev.normal.y) > .45 && ev.point.y < mesh.position.y - .3)
          lastGround = performance.now() / 1000;
      });
      return {
        getPos: () => mesh.position,
        getVel: () => agg.body.getLinearVelocity(),
        setVel: v => { agg.body.setLinearVelocity(v); agg.body.setAngularVelocity(V3(0, 0, 0)); },
        grounded: () => (performance.now() / 1000 - lastGround) < .16,
        teleport: p => {
          mesh.position.copyFrom(p); mesh.computeWorldMatrix(true);
          agg.body.disablePreStep = false;
          agg.body.setLinearVelocity(V3(0, 0, 0));
          setTimeout(() => { agg.body.disablePreStep = true; }, 120);
        }
      };
    }
    mesh.ellipsoid = V3(.42, .9, .42);
    mesh.checkCollisions = false;
    const downRay = new Ray(V3(), V3(0, -1, 0), 1.1);
    return {
      getPos: () => mesh.position,
      getVel: () => this._kv || (this._kv = V3()),
      setVel: v => { this._kv = v; },
      grounded: () => {
        downRay.origin.copyFrom(mesh.position);
        const hit = this.scene.pickWithRay(downRay, m => m.checkCollisions && m !== mesh);
        return !!(hit && hit.hit && hit.distance < 1.02);
      },
      teleport: p => { mesh.position.copyFrom(p); this._kv = V3(); },
      _move: dt => {
        const v = this._kv || V3();
        mesh.moveWithCollisions(v.scale(dt));
      }
    };
  }
}

/* ============================================================================
   PlayerController — FPS: WASD, мышь/PointerLock, бег, прыжок, headbob
   ==========================================================================*/
class PlayerController {
  constructor(scene, camera, physics, builder, audio, settings, hud) {
    this.scene = scene; this.cam = camera; this.phys = physics; this.builder = builder;
    this.audio = audio; this.settings = settings; this.hud = hud;
    this.yaw = Math.PI / 2; this.pitch = 0;
    this.keys = new Set(); this.active = false;
    this.jumpBuf = 0; this.coyote = 0; this.sinceJump = 10;
    this.bobPhase = 0; this.stepAcc = 0; this.wasGround = true; this.wasVy = 0;
    this.touchMove = { x: 0, z: 0 }; this.touchRun = false;
    this.vel = V3(); this.speedH = 0;
    const cap = MeshBuilder.CreateCapsule('player', { height: 1.8, radius: .42 }, scene);
    cap.position.copyFrom(builder.hubArea.spawnPos);
    cap.isVisible = false; cap.isPickable = false;
    this.capsule = cap;
    this.api = physics.createPlayer(cap);
    this.dragLook = false;
    this._bindInput();
  }
  _bindInput() {
    window.addEventListener('keydown', e => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (!this.active) return;
      this.keys.add(e.code);
      if (e.code === 'Space') { this.jumpBuf = .14; e.preventDefault(); }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mousemove', e => {
      if (!this.active) return;
      if (document.pointerLockElement) { this.look(e.movementX, e.movementY); return; }
      if (this.dragLook && (e.target === cv || this._drag)) {
        const dx = e.movementX !== undefined ? e.movementX : (this._drag ? e.clientX - this._drag.x : 0);
        const dy = e.movementY !== undefined ? e.movementY : (this._drag ? e.clientY - this._drag.y : 0);
        if (dx || dy) this.look(dx, dy);
      }
      if (this._drag) this._drag = { x: e.clientX, y: e.clientY };
    });
    const cv = this.scene.getEngine().getRenderingCanvas();
    cv.addEventListener('mousedown', e => { if (this.dragLook && this.active) this._drag = { x: e.clientX, y: e.clientY }; });
    window.addEventListener('mouseup', () => this._drag = null);
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', e => {
      if (!this.active) return;
      e.preventDefault();
      this.settings.fov = clamp(this.settings.fov + (e.deltaY > 0 ? 2 : -2), 60, 110);
      const inp = document.getElementById('rFov');
      if (inp) { inp.value = this.settings.fov; document.getElementById('vFov').textContent = this.settings.fov.toFixed(0) + '°'; }
      this.cam.fov = rad(this.settings.fov);
    }, { passive: false });
  }
  look(dx, dy) {
    const k = .0022 * this.settings.sens;
    this.yaw += dx * k;
    this.pitch += dy * k * (this.settings.invert ? -1 : 1);
    this.pitch = clamp(this.pitch, -1.45, 1.45);
  }
  setTouchMove(x, z) { this.touchMove.x = x; this.touchMove.z = z; }
  jump() { this.jumpBuf = .14; }
  get pos() { return this.api.getPos(); }
  teleport(pos, yaw) {
    this.api.teleport(pos.clone());
    this.vel = V3(); this.yaw = yaw; this.pitch = 0;
    this.audio.teleport();
  }
  update(dt) {
    const S = this.settings;
    let fx = 0, fz = 0;
    if (this.active) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fz += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fz -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) fx += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) fx -= 1;
      fx += this.touchMove.x; fz += this.touchMove.z;
    }
    const run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchRun;
    const len = Math.hypot(fx, fz);
    if (len > 1) { fx /= len; fz /= len; }
    const speed = run ? 8.6 : 5.2;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const wish = V3(sy * fz + cy * fx, 0, cy * fz - sy * fx).scale(speed);
    let v = this.api.getVel().clone();
    const grounded = this.api.grounded() && this.sinceJump > .22;
    if (grounded) this.coyote = .13; else this.coyote -= dt;
    this.sinceJump += dt; this.jumpBuf -= dt;
    const accel = grounded ? 34 : 9;
    const t = clamp(accel * dt, 0, 1);
    v.x = lerp(v.x, wish.x, t); v.z = lerp(v.z, wish.z, t);
    if (this.jumpBuf > 0 && this.coyote > 0) {
      v.y = 7.4; this.jumpBuf = 0; this.coyote = 0; this.sinceJump = 0;
      this.audio.jump();
    }
    if (this.phys.mode === 'kinematic') {
      v.y -= 19 * dt;
      if (grounded && v.y < 0) v.y = -1.2;
      this.api.setVel(v);
      this.api._move(dt);
      v = this.api.getVel();
    } else {
      this.api.setVel(v);
    }
    this.vel = v;
    this.speedH = Math.hypot(v.x, v.z);
    /* приземление */
    if (grounded && !this.wasGround && this.wasVy < -5) this.audio.land();
    this.wasGround = grounded; this.wasVy = v.y;
    /* headbob + шаги */
    let bob = 0, roll = 0;
    if (grounded && this.speedH > .6) {
      this.bobPhase += this.speedH * dt * 1.55;
      bob = Math.sin(this.bobPhase * 2) * .034 * clamp(this.speedH / 5, 0, 1.4);
      roll = Math.sin(this.bobPhase) * .008;
      this.stepAcc += this.speedH * dt;
      const stride = run ? 2.9 : 2.2;
      if (this.stepAcc > stride) { this.stepAcc = 0; this.audio.step(run); }
    } else this.stepAcc = 1.6;
    const p = this.pos;
    /* страховка от выхода в космос */
    if (p.y < -60 || p.y > 130 || (p.x * p.x + p.z * p.z) > 480 * 480) {
      this.teleport(this.builder.hubArea.spawnPos, Math.PI / 2);
      this.hud.toast('Аварийная телепортация: выход за периметр', 'warn', 'Скафандр вернулся в атриум');
    }
    this.cam.position.set(p.x, p.y + .72 + bob, p.z);
    this.cam.rotation.set(this.pitch, this.yaw, roll);
    const targetFov = rad(S.fov + (run && this.speedH > 5.5 ? 6 : 0));
    this.cam.fov = lerp(this.cam.fov, targetFov, clamp(dt * 7, 0, 1));
    this.hud.crosshairSpread(clamp(this.speedH * .9, 0, 7));
  }
}

/* ============================================================================
   FXManager — частицы, голограммы, пульсации, интерактивы
   ==========================================================================*/
class FXManager {
  constructor(scene, builder, rig, mats, sky, audio, settings) {
    this.scene = scene; this.builder = builder; this.rig = rig; this.mats = mats;
    this.sky = sky; this.audio = audio; this.settings = settings;
    this.systems = []; this.t = 0; this._holoAcc = 0; this._pulsePrev = 0;
    this.celebration = 0; this.hydroSweep = 0;
    this.dotTex = canvasTex(scene, 'dot', 64, 64, (c, w, h) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 30);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
    this.dotTex.hasAlpha = true;
    this._buildParticles();
  }
  _ps(name, cap, emitter, cfg) {
    const ps = new ParticleSystem(name, cap, this.scene);
    ps.particleTexture = this.dotTex;
    ps.emitter = emitter;
    Object.assign(ps, cfg);
    ps._baseRate = cfg.emitRate || 0;
    ps.start();
    this.systems.push(ps);
    return ps;
  }
  _dust(name, center, size, rate) {
    const ps = this._ps(name, 260, center, {
      emitRate: rate, minLifeTime: 5, maxLifeTime: 11, minSize: .015, maxSize: .05,
      minEmitPower: .02, maxEmitPower: .12, updateSpeed: .012,
      color1: new Color4(.65, .85, 1, .06), color2: new Color4(.9, .95, 1, .1), colorDead: new Color4(.7, .85, 1, 0),
      blendMode: ParticleSystem.BLENDMODE_ADD, gravity: V3(0, -.005, 0)
    });
    ps.createBoxEmitter(V3(-.06, .02, -.06), V3(.06, .06, .06), size.scale(-.5), size.scale(.5));
    return ps;
  }
  _buildParticles() {
    const Bld = this.builder;
    this._dust('hubDust', V3(0, 4, 0), V3(44, 8, 44), 26);
    Bld.corridorAreas.forEach((a, i) => {
      const d = dirOf(i * Math.PI / 3);
      this._dust('corDust' + i, d.scale(56).add(V3(0, 2.6, 0)), V3(58, 4.5, 6.5), 8);
    });
    this._dust('hangarDust', Bld.hangar.pos.add(V3(0, 5, 0)), V3(24, 9, 24), 16);
    /* искры реактора */
    this.sparks = this._ps('sparks', 220, Bld.reactor.pos.add(V3(0, -3.4, 0)), {
      emitRate: 0, minLifeTime: .25, maxLifeTime: .8, minSize: .03, maxSize: .08,
      minEmitPower: 2.5, maxEmitPower: 6.5, gravity: V3(0, -9, 0),
      color1: new Color4(1, .5, .85, 1), color2: new Color4(1, .8, .5, 1), colorDead: new Color4(1, .3, .3, 0),
      blendMode: ParticleSystem.BLENDMODE_ADD, direction1: V3(-1, 1.5, -1), direction2: V3(1, 3, 1)
    });
    /* искры силового поля */
    this.fieldSparks = this._ps('fieldSparks', 120, Bld.forceField.pos, {
      emitRate: 0, minLifeTime: .2, maxLifeTime: .5, minSize: .03, maxSize: .07,
      minEmitPower: 1, maxEmitPower: 3, gravity: V3(0, -4, 0),
      color1: new Color4(.4, .95, 1, 1), color2: new Color4(.7, 1, 1, 1), colorDead: new Color4(.3, .8, 1, 0),
      blendMode: ParticleSystem.BLENDMODE_ADD, direction1: V3(-1.5, .5, -1.5), direction2: V3(1.5, 2, 1.5)
    });
    /* пар техзала */
    Bld.tech.steamSpots.forEach((p, i) => {
      const ps = this._ps('steam' + i, 120, p, {
        emitRate: 7, minLifeTime: 1.2, maxLifeTime: 2.6, minSize: .3, maxSize: .8,
        minEmitPower: .5, maxEmitPower: 1.2, direction1: V3(-.2, 1, -.2), direction2: V3(.2, 1.6, .2),
        color1: new Color4(.8, .85, .9, .07), color2: new Color4(.9, .92, .95, .12), colorDead: new Color4(.9, .9, .9, 0),
        blendMode: ParticleSystem.BLENDMODE_STANDARD, gravity: V3(0, .3, 0)
      });
      ps.addSizeGradient(0, .25); ps.addSizeGradient(1, 1.1);
    });
    /* туман гидропоники */
    this.mist = this._ps('mist', 300, Bld.hydro.mistCenter, {
      emitRate: 5, minLifeTime: 2, maxLifeTime: 4, minSize: .4, maxSize: 1.1,
      minEmitPower: .1, maxEmitPower: .4, direction1: V3(-.3, -.4, -.3), direction2: V3(.3, -.1, .3),
      color1: new Color4(.75, 1, .85, .05), color2: new Color4(.85, 1, .95, .09), colorDead: new Color4(.8, 1, .9, 0),
      blendMode: ParticleSystem.BLENDMODE_STANDARD
    });
    this.mist.createBoxEmitter(V3(-.3, -.4, -.3), V3(.3, -.1, .3), V3(-6, 0, -6), V3(6, 1, 6));
    /* мотивы у колонны */
    const motes = this._ps('motes', 160, V3(0, 1, 0), {
      emitRate: 14, minLifeTime: 2.5, maxLifeTime: 5, minSize: .02, maxSize: .06,
      minEmitPower: .3, maxEmitPower: .9, direction1: V3(-.15, 1, -.15), direction2: V3(.15, 1.8, .15),
      color1: new Color4(.3, .95, 1, .5), color2: new Color4(.6, 1, 1, .8), colorDead: new Color4(.3, .9, 1, 0),
      blendMode: ParticleSystem.BLENDMODE_ADD
    });
    motes.createBoxEmitter(V3(-.15, 1, -.15), V3(.15, 1.8, .15), V3(-1.4, 0, -1.4), V3(1.4, .5, 1.4));
    this._fieldTimer = 0;
  }
  setParticles(v) {
    this.systems.forEach(ps => {
      const r = ps._baseRate * v;
      if (r <= 0 && ps._baseRate > 0) ps.stop();
      else if (ps._baseRate > 0) { if (!ps.isStarted()) ps.start(); ps.emitRate = r; }
    });
  }
  /* --- интерактивы --- */
  interact(action) {
    const Bld = this.builder;
    if (action === 'bridge') {
      const b = Bld.bridge;
      b.mode = (b.mode + 1) % 3;
      b.groups.forEach((g, i) => g.setEnabled(i === b.mode));
      this.audio.beep();
      return ['Голостол: ТЕЯ-ПРИМ', 'Голостол: схема станции', 'Голостол: орбитальный трафик'][b.mode];
    }
    if (action === 'reactor') {
      const r = Bld.reactor;
      r.overdrive = !r.overdrive;
      this.audio.beep();
      return r.overdrive ? 'РЕАКТОР: ФОРСАЖ ВКЛЮЧЁН · 6.8 ТВт' : 'Реактор: номинальный режим · 4.2 ТВт';
    }
    if (action === 'hydro') {
      this.mist.manualEmitCount = 260;
      this.hydroSweep = 3;
      this.audio.beep();
      return 'Гидропоника: цикл полива запущен';
    }
    if (action === 'dock') { this.audio.beep(); return 'Шлюз D-2: герметичность 100% · «Стриж-4» пристыкован'; }
    return null;
  }
  celebrate() { this.celebration = 2.4; this.audio.chord(); }
  /* --- анимированные голоэкраны --- */
  _drawHolo(m, t) {
    const c = m._tex.getContext(), w = 256, h = 256;
    const hex = this.mats.accentHex;
    c.clearRect(0, 0, w, h);
    c.strokeStyle = hex; c.fillStyle = hex; c.lineWidth = 1.5;
    c.globalAlpha = .9; c.strokeRect(6, 6, w - 12, h - 12);
    c.font = 'bold 13px JetBrains Mono';
    if (m._kind === 'radar') {
      c.globalAlpha = .5;
      for (let r = 30; r < 110; r += 26) { c.beginPath(); c.arc(128, 138, r, 0, 7); c.stroke(); }
      c.beginPath(); c.moveTo(128, 34); c.lineTo(128, 242); c.moveTo(24, 138); c.lineTo(232, 138); c.stroke();
      const a = t * 1.4;
      const grad = c.createConicGradient ? null : null;
      c.globalAlpha = .95; c.save(); c.translate(128, 138); c.rotate(a);
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 104, -.5, 0); c.closePath();
      c.fillStyle = hex; c.globalAlpha = .22; c.fill(); c.restore();
      c.globalAlpha = 1; c.fillStyle = hex;
      [[60, -40], [-52, 30], [20, 66], [-70, -55]].forEach(([x, y], i) => {
        if (Math.sin(t * 2 + i * 1.7) > -.3) c.fillRect(126 + x, 136 + y, 4, 4);
      });
      c.fillText('ОРБИТАЛЬНЫЙ ТРАФИК', 16, 24);
      c.fillText('КОНТАКТОВ: 4', 16, 236);
    } else if (m._kind === 'wave') {
      c.fillText('БИОТЕЛЕМЕТРИЯ · O₂ 20.9%', 14, 24);
      c.beginPath();
      for (let x = 0; x < 228; x++) {
        const y = 138 + Math.sin(x * .09 + t * 5) * 26 * Math.sin(x * .013 + t) + Math.sin(x * .3 + t * 9) * 5;
        x ? c.lineTo(14 + x, y) : c.moveTo(14, y);
      }
      c.stroke();
      c.globalAlpha = .55;
      for (let i = 0; i < 8; i++) {
        const bh = 20 + Math.abs(Math.sin(t * 1.3 + i)) * 42;
        c.fillRect(18 + i * 28, 232 - bh, 18, bh);
      }
      c.globalAlpha = 1;
    } else {
      const r = this.builder.reactor;
      const lines = [
        r.overdrive ? '!! ФОРСАЖ · 6.8 ТВт !!' : 'РЕАКТОР · 4.2 ТВт',
        'ОРБИТА 412.6 КМ · 7.66 КМ/С',
        'ЭКИПАЖ 214 · СМЕНА B',
        'КОЛЬЦА ω ' + (this.settings.rings * .05).toFixed(3) + ' РАД/С',
        'ПОЛЕ АНГАРА: АКТИВНО',
        'ТЕЯ-ПРИМ · СЕКТОР K-7'
      ];
      lines.forEach((s, i) => {
        c.fillStyle = i === 0 && r.overdrive ? '#ff4747' : hex;
        c.globalAlpha = i === 0 ? 1 : .75;
        c.fillText(s, 14, 30 + i * 26);
      });
      c.globalAlpha = .5; c.fillStyle = hex;
      let s = '';
      for (let k = 0; k < 22; k++) s += '0123456789ABCDEF'[Math.floor((Math.sin(t * 3 + k * 7) * .5 + .5) * 16)];
      c.fillText(s, 14, 210);
      const bw = (Math.sin(t * .8) * .5 + .5) * 220;
      c.globalAlpha = .8; c.fillRect(14, 226, bw, 8);
      c.globalAlpha = 1;
    }
    m._tex.update();
  }
  update(dt, camPos, playerPos, state) {
    const S = this.settings, Bld = this.builder;
    this.t += dt; const t = this.t;
    /* кольца */
    Bld.ringRoot1.rotation.y += dt * .05 * S.rings;
    Bld.ringRoot2.rotation.y -= dt * .082 * S.rings;
    /* голоколонна */
    Bld.hub.colTex.vOffset -= dt * .22;
    Bld.hub.colTori.forEach(tm => { tm.rotation.y += dt * tm._sp; tm.position.y += Math.sin(t * 1.2 + tm._sp * 9) * .0016; });
    Bld.hub.orbitPanels.forEach(p => {
      const a = t * .16 + p.phase;
      p.mesh.position.set(Math.cos(a) * p.r, p.y + Math.sin(t * .9 + p.phase) * .22, Math.sin(a) * p.r);
    });
    /* реактор */
    const r = Bld.reactor, rate = r.overdrive ? 2.1 : .8;
    const phase = (t * rate) % 1;
    const pulse = Math.pow(Math.max(0, Math.sin(phase * Math.PI)), 2);
    const baseC = r.overdrive ? C3('#ff7bd0') : C3(PAL.magenta);
    r.coreMat.emissiveColor = baseC.scale(.9 + pulse * (r.overdrive ? 2.4 : 1.5));
    r.core.scaling.x = r.core.scaling.z = 1 + pulse * .07;
    r.coils.forEach(cl => { cl.rotation.y += dt * cl._sp * (r.overdrive ? 2.4 : 1); });
    this.rig.reactorLight.intensity = .8 + pulse * (r.overdrive ? 2.6 : 1.4);
    if (phase < this._pulsePrev) {
      if (S.particles > 0) this.sparks.manualEmitCount = Math.round((r.overdrive ? 60 : 26) * S.particles);
      const d = Vector3.Distance(playerPos, r.pos);
      this.audio.thump(clamp(1 - d / 60, 0, 1));
      if (d < 25) this.audio.spark();
    }
    this._pulsePrev = phase;
    const rd = Vector3.Distance(playerPos, r.pos);
    this.audio.setReactor(clamp(1 - rd / 45, 0, 1), r.overdrive);
    /* мостик */
    const b = Bld.bridge;
    b.groups.forEach(g => { g.rotation.y += dt * .5; g.position.y = b.pos.y + Math.sin(t * 1.1) * .08; });
    b.trafficDots.forEach(dd => {
      const a = t * .9 + dd.ph;
      dd.mesh.position.set(Math.cos(a) * 1.3, Math.sin(a * 2) * .12, Math.sin(a) * 1.3);
    });
    /* силовое поле */
    const f = Bld.forceField;
    f.tex.vOffset += dt * .25; f.tex.uOffset += dt * .06;
    const fd = Vector3.Distance(playerPos, f.pos);
    const near = clamp(1 - fd / 7, 0, 1);
    f.mat.alpha = .55 + near * .3 + Math.sin(t * 3) * .08;
    f.mat.emissiveColor = C3(this.mats.accentHex).scale(.9 + near * .8);
    this.audio.setField(near);
    this._fieldTimer -= dt;
    if (fd < 1.9 && this._fieldTimer <= 0 && S.particles > 0) {
      this.fieldSparks.manualEmitCount = 22;
      this.audio.spark(); this._fieldTimer = 1.1;
    }
    /* маяки, огни приближения */
    Bld.beacons.forEach(bc => {
      const on = Math.sin(t * bc.speed + bc.phase) > .55;
      bc.mat.emissiveColor = bc.base.scale(on ? 2.4 : .25);
    });
    Bld.hangar.chase.forEach(ch => {
      const ph = (t * 2.4 - ch.i * .35) % 2.4;
      ch.mat.emissiveColor = ch.base.scale(ph > 0 && ph < .5 ? 2.6 : .3);
    });
    /* дыхание неона + празднование */
    const breath = 1 + Math.sin(t * 1.7) * .12;
    let cel = 1;
    if (this.celebration > 0) { this.celebration -= dt; cel = 1 + Math.abs(Math.sin(t * 9)) * 1.6; }
    this.mats.accentMats.forEach(m => { m.emissiveColor = C3(m._baseHex).scale(m._k * breath * cel); });
    /* техуровень: мерцание */
    const fl = Math.sin(t * 13.7) * Math.sin(t * 7.1) > .82 ? .2 : 1;
    this.rig.techLight.intensity = .9 * fl * (.8 + .2 * Math.sin(t * 2.3));
    /* shafts */
    Bld.hangar.shafts.forEach((sm, i) => { sm.alpha = .5 + Math.sin(t * .7 + i * 2) * .18; });
    /* полив */
    if (this.hydroSweep > 0) {
      this.hydroSweep -= dt;
      const k = 1 + Math.abs(Math.sin(t * 6)) * 1.6;
      (Bld.growMats || []).forEach(g => g.emissiveColor = C3(PAL.grow).scale(1.5 * k));
      this.rig.hydroLight.intensity = 1 + k * .5;
    } else {
      (Bld.growMats || []).forEach(g => g.emissiveColor = C3(PAL.grow).scale(1.5 * breath));
      this.rig.hydroLight.intensity = .95;
    }
    /* дроны */
    Bld.drones.forEach(dr => {
      const a = t * dr.speed + dr.phase;
      dr.root.position.set(Math.cos(a) * dr.r, dr.y + Math.sin(t * 1.4 + dr.phase) * .35, Math.sin(a) * dr.r);
      dr.root.rotation.y = -a;
    });
    /* голоэкраны 8 Гц */
    this._holoAcc += dt;
    if (this._holoAcc > .125) {
      this._holoAcc = 0;
      (Bld.holoMats || []).forEach(m => this._drawHolo(m, t));
    }
  }
}

/* ============================================================================
   ShipTraffic — AssetContainer-флот: трафик, стыковка, дальние лайнеры
   ==========================================================================*/
class ShipTraffic {
  constructor(scene, mats, builder) {
    this.scene = scene; this.mats = mats; this.builder = builder;
    this.traffic = []; this.liners = [];
  }
  build() {
    const S = this.scene, M = this.mats;
    /* исходник челнока */
    const root = new TransformNode('shipSrc', S);
    const parts = [];
    const add = (mesh, mat) => { mesh.material = mat; mesh.parent = root; mesh.isPickable = false; parts.push(mesh); return mesh; };
    const fus = add(MeshBuilder.CreateCylinder('sFus', { diameterTop: .7, diameterBottom: 1.5, height: 6.4, tessellation: 10 }, S), M.hull);
    fus.rotation.x = Math.PI / 2;
    const nose = add(MeshBuilder.CreateSphere('sNose', { diameter: 1.1, segments: 8 }, S), M.hullDark);
    nose.position.z = 3.4; nose.scaling.z = 1.6;
    const cab = add(MeshBuilder.CreateSphere('sCab', { diameter: .8, segments: 8 }, S), M.neonBlue);
    cab.position.set(0, .45, 2.2); cab.scaling.set(.7, .5, 1.1);
    for (const s of [-1, 1]) {
      const wing = add(MeshBuilder.CreateBox('sWing', { width: 3.4, height: .14, depth: 1.9 }, S), M.hullDark);
      wing.position.set(s * 2, -.1, -.8); wing.rotation.z = s * -.12; wing.rotation.y = s * .35;
      const tip = add(MeshBuilder.CreateBox('sTip', { width: .2, height: .5, depth: 1.2 }, S), M.neonCyan);
      tip.position.set(s * 3.6, .1, -1.4);
    }
    const fin = add(MeshBuilder.CreateBox('sFin', { width: .14, height: 1.5, depth: 1.6 }, S), M.hullDark);
    fin.position.set(0, .9, -2.2);
    for (const s of [-1, 1]) {
      const eng = add(MeshBuilder.CreateCylinder('sEng' + (s > 0 ? 'R' : 'L'), { diameter: .75, height: 1.1, tessellation: 10 }, S), M.hullDark);
      eng.rotation.x = Math.PI / 2; eng.position.set(s * .85, -.15, -3.1);
      const glow = add(MeshBuilder.CreateCylinder('sGlow' + (s > 0 ? 'R' : 'L'), { diameter: .55, height: .2, tessellation: 10 }, S), M.neonAmber);
      glow.rotation.x = Math.PI / 2; glow.position.set(s * .85, -.15, -3.7);
    }
    parts.forEach(p => p.applyFog = false);
    /* перенос в AssetContainer */
    const container = new AssetContainer(S);
    parts.forEach(m => { container.meshes.push(m); S.removeMesh(m); });
    container.transformNodes.push(root); S.removeTransformNode(root);
    const spawn = (name, pos, yaw, scale, lit) => {
      const entry = container.instantiateModelsToScene(n => name + '_' + n, false);
      const r = entry.rootNodes[0];
      r.position.copyFrom(pos); r.rotation.y = yaw; r.scaling.setAll(scale);
      r.getChildMeshes().forEach(m => { m.isPickable = false; m.applyFog = false; });
      return r;
    };
    /* пристыкованный и в ангаре */
    const dock = this.builder.dockShipAnchor;
    const docked = spawn('docked', dock.pos, dock.yaw, 1.15);
    this.builder.hangarPads.forEach((p, i) => spawn('parked' + i, p.pos.add(V3(0, 1.1, 0)), p.yaw + i * .5, .85));
    try { this.builder.exteriorCastables.push(docked.getChildMeshes()[0]); } catch (e) { }
    /* трафик */
    const dotTex = canvasTex(S, 'trailDot', 32, 32, (c) => {
      const g = c.createRadialGradient(16, 16, 0, 16, 16, 15);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, 32, 32);
    });
    dotTex.hasAlpha = true;
    for (let i = 0; i < 3; i++) {
      const r = spawn('traffic' + i, V3(300, 0, 0), 0, 1 + i * .35);
      const eng = r.getChildMeshes().find(m => m.name.includes('sGlowR')) || r.getChildMeshes()[0];
      const ps = new ParticleSystem('trail' + i, 160, S);
      ps.particleTexture = dotTex; ps.emitter = eng;
      ps.emitRate = 46; ps.minLifeTime = .3; ps.maxLifeTime = .7;
      ps.minSize = .18; ps.maxSize = .42; ps.minEmitPower = .1; ps.maxEmitPower = .4;
      ps.direction1 = V3(-.3, -.3, -.3); ps.direction2 = V3(.3, .3, .3);
      ps.color1 = new Color4(1, .7, .3, .8); ps.color2 = new Color4(.4, .9, 1, .7); ps.colorDead = new Color4(.3, .6, 1, 0);
      ps.blendMode = ParticleSystem.BLENDMODE_ADD;
      ps.addSizeGradient(0, .35); ps.addSizeGradient(1, 0);
      ps.start();
      this.traffic.push({ root: r, r: 230 + i * 90, h: -30 + i * 46, speed: (.055 - i * .011) * (i % 2 ? -1 : 1), phase: i * 2.2, ps });
    }
    /* дальние лайнеры */
    for (let i = 0; i < 3; i++) {
      const m = this.builder.mats.neon(i ? '#cfeaff' : PAL.amber, 2);
      const s = MeshBuilder.CreateSphere('liner' + i, { diameter: 7, segments: 6 }, S);
      s.material = m; s.isPickable = false; s.applyFog = false;
      this.liners.push({ mesh: s, mat: m, base: m.emissiveColor.clone(), p0: V3(rr(-2600, -1400), rr(200, 800), rr(-2400, 2400)), dir: V3(1, rr(-.05, .05), rr(-.2, .2)).normalize(), speed: rr(26, 46), off: rr(0, 3000), ph: rr(0, 6) });
    }
  }
  update(dt, t) {
    this.traffic.forEach(tr => {
      const a = t * tr.speed + tr.phase;
      const x = Math.cos(a) * tr.r, z = Math.sin(a) * tr.r;
      const dx = -Math.sin(a) * Math.sign(tr.speed), dz = Math.cos(a) * Math.sign(tr.speed);
      tr.root.position.set(x, tr.h + Math.sin(t * .3 + tr.phase) * 8, z);
      tr.root.rotation.y = Math.atan2(dx, dz);
      tr.root.rotation.z = -.18 * Math.sign(tr.speed);
    });
    this.liners.forEach(l => {
      const d = ((t * l.speed + l.off) % 5200) - 2600;
      l.mesh.position.copyFrom(l.p0.add(l.dir.scale(d)));
      const on = Math.sin(t * 4 + l.ph) > .3;
      l.mat.emissiveColor = l.base.scale(on ? 1 : .15);
    });
  }
}

/* ============================================================================
   CinematicDirector — вступительный облёт на ArcRotateCamera
   ==========================================================================*/
class CinematicDirector {
  constructor(cam, pipeline, hud, audio) {
    this.cam = cam; this.pipeline = pipeline; this.hud = hud; this.audio = audio;
    this.dur = 17; this.t = 0; this.running = false; this.onDone = null;
    this.K = {
      alpha: [[0, -.6], [.3, .55], [.57, 2.1], [.8, 3.35], [1, 3.92]],
      beta: [[0, 1.02], [.3, 1.12], [.57, 1.3], [.8, 1.42], [1, 1.5]],
      radius: [[0, 660], [.3, 560], [.57, 255], [.8, 120], [1, 52]],
      tx: [[0, 0], [.4, 0], [.57, -20], [.8, -102], [1, -104]],
      ty: [[0, 8], [.57, 6], [.8, 5], [1, 4.5]]
    };
  }
  start(onDone) {
    this.t = 0; this.running = true; this.onDone = onDone;
    this.hud.caption(-1); this._lastCap = -2;
    this.audio.cinematic(this.dur);
    if (this.pipeline) {
      this.pipeline.depthOfFieldEnabled = true;
      this.pipeline.depthOfField.fStop = 1.9;
      this.pipeline.depthOfField.focalLength = 55;
    }
  }
  skip() { if (this.running) this.t = this.dur; }
  update(dt) {
    if (!this.running) return;
    this.t += dt;
    const raw = clamp(this.t / this.dur, 0, 1), t = smooth(raw);
    const K = this.K;
    this.cam.alpha = track(K.alpha, t);
    this.cam.beta = track(K.beta, t);
    this.cam.radius = track(K.radius, t);
    this.cam.target.set(track(K.tx, t), track(K.ty, t), 0);
    this.cam.fov = lerp(.95, .8, t);
    if (this.pipeline && this.pipeline.depthOfFieldEnabled)
      this.pipeline.depthOfField.focusDistance = this.cam.radius * 1000;
    this.hud.cineProgress(raw);
    const cap = raw < .26 ? 0 : raw < .3 ? -1 : raw < .52 ? 1 : raw < .56 ? -1 : raw < .76 ? 2 : raw < .8 ? -1 : 3;
    if (cap !== this._lastCap) { this._lastCap = cap; this.hud.caption(cap); }
    if (this.t >= this.dur) {
      this.running = false;
      this.hud.caption(-1);
      if (this.onDone) this.onDone();
    }
  }
}

/* ============================================================================
   App — сборка, состояния, цикл рендера
   ==========================================================================*/
class App {
  constructor() {
    this.settings = { ...DEFAULTS };
    this.hud = new HUDManager();
    this.audio = new AudioEngine();
    this.state = 'loading';
    this.isTouch = ('ontouchstart' in window) && matchMedia('(pointer:coarse)').matches;
    if (this.isTouch) document.body.classList.add('touch');
    this._sectorAcc = 0; this._hudAcc = 0; this._mapAcc = 0; this._cullAcc = 0;
    this._fpsEma = 60; this._qAcc = 0; this._autoToastShown = false;
    this._interactAcc = 0; this._interactCd = 0; this.curInteract = null;
    this.accentIdx = 0;
  }
  async init() {
    const hud = this.hud;
    hud.setLoad(20, 'ИНИЦИАЛИЗАЦИЯ ДВИЖКА');
    const canvas = document.getElementById('cv');
    this.canvas = canvas;
    const engine = this.engine = new Engine(canvas, true, { stencil: true, antialias: false, powerPreference: 'high-performance', adaptToDeviceRatio: false });
    engine.setHardwareScalingLevel(this.isTouch ? 1.6 : 1);
    const scene = this.scene = new Scene(engine);
    scene.clearColor = new Color4(.004, .006, .014, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = .0075;
    scene.fogColor = C3('#0a1420');
    scene.blockMaterialDirtyMechanism = true;
    /* камеры */
    const arc = this.arc = new ArcRotateCamera('cine', -.6, 1.05, 660, V3(0, 8, 0), scene);
    arc.minZ = .3; arc.maxZ = 20000;
    const fps = this.fps = new UniversalCamera('fps', V3(-9, 1.7, 0), scene);
    fps.inputs.clear(); fps.minZ = .08; fps.maxZ = 20000;
    fps.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED; fps.fov = rad(this.settings.fov);
    scene.activeCamera = arc;
    await raf();
    /* небо и материалы */
    hud.setLoad(26, 'ЗВЁЗДНОЕ ОКРУЖЕНИЕ');
    this.sky = new SkyForge(scene);
    await this.sky.build();
    hud.setLoad(40, 'PBR-МАТЕРИАЛЫ');
    this.mats = new MatLib(scene);
    await raf();
    /* Havok грузим параллельно со сборкой */
    this.physics = new PhysicsWorld(scene);
    const physPromise = this.physics.init();
    /* станция */
    this.builder = new StationBuilder(scene, this.mats);
    await this.builder.build((p, s) => hud.setLoad(p, s));
    /* свет */
    hud.setLoad(84, 'ОСВЕЩЕНИЕ И ТЕНИ');
    this.rig = new LightingRig(scene);
    this.rig.build(this.builder, this.sky, fps);
    await raf();
    /* физика */
    hud.setLoad(87, 'ФИЗИКА HAVOK');
    const mode = await physPromise;
    this.builder.solids.forEach(m => this.physics.addStatic(m));
    this.builder.doors.forEach(d => d.panels.forEach(p => { p.update = this.physics.addDoor(p.mesh); }));
    hud.physBadge(mode);
    this.player = new PlayerController(scene, fps, this.physics, this.builder, this.audio, this.settings, hud);
    await raf();
    /* эффекты и флот */
    hud.setLoad(92, 'ЧАСТИЦЫ И ГОЛОГРАММЫ');
    this.fx = new FXManager(scene, this.builder, this.rig, this.mats, this.sky, this.audio, this.settings);
    this.ships = new ShipTraffic(scene, this.mats, this.builder);
    this.ships.build();
    await raf();
    /* пост-обработка */
    hud.setLoad(96, 'BLOOM · FXAA · ТОНМАППИНГ');
    const pipeline = this.pipeline = new DefaultRenderingPipeline('drp', true, scene, [arc, fps]);
    pipeline.bloomEnabled = true; pipeline.bloomThreshold = .72;
    pipeline.bloomWeight = this.settings.bloom; pipeline.bloomKernel = 64; pipeline.bloomScale = .5;
    pipeline.fxaaEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipeline.imageProcessing.exposure = this.settings.exposure;
    pipeline.imageProcessing.contrast = 1.14;
    pipeline.imageProcessing.vignetteEnabled = true;
    pipeline.imageProcessing.vignetteWeight = 1.5;
    pipeline.imageProcessing.vignetteColor = new Color4(0, 0, 0, 0);
    pipeline.depthOfFieldBlurLevel = DepthOfFieldEffectBlurLevel.Low;
    this.director = new CinematicDirector(arc, pipeline, hud, this.audio);
    scene.blockMaterialDirtyMechanism = false;
    /* HUD */
    hud.buildSectors(this.builder.areasAll, id => this.teleportTo(id));
    hud.bindControls(this);
    this._bindGlobal();
    this._bindTouch();
    this.applyAll();
    /* прогрев */
    hud.setLoad(99, 'ПРОГРЕВ ШЕЙДЕРОВ');
    await new Promise(res => scene.executeWhenReady(res));
    engine.runRenderLoop(() => {
      const dt = clamp(engine.getDeltaTime() / 1000, 0, .05);
      try { this.update(dt); } catch (e) { console.error(e); }
      scene.render();
    });
    await raf(); await raf();
    this.rig.bakeStatic();
    window.addEventListener('resize', () => engine.resize());
    engine.onContextLostObservable.add(() => hud.toast('Графический контекст потерян', 'bad', 'Восстановление…'));
    engine.onContextRestoredObservable.add(() => hud.toast('Контекст восстановлен', 'ok'));
    hud.loadReady();
  }
  /* ---------- состояния ---------- */
  begin() {
    this.audio.unlock();
    this.audio.setVolume(this.settings.vol);
    this.hud.hideLoad();
    this.state = 'intro'; this.hud.setState('intro');
    this.scene.activeCamera = this.arc;
    this.player.active = false;
    this.director.start(() => this._introDone());
  }
  _introDone() {
    this.hud.fade(true);
    setTimeout(() => {
      this.pipeline.depthOfFieldEnabled = this.settings.dof;
      this.scene.activeCamera = this.fps;
      this.player.teleport(this.builder.hubArea.spawnPos, Math.PI / 2);
      this.state = 'ready'; this.hud.setState('ready'); this.hud.card('ready');
      this.hud.welcome();
      this.hud.fade(false);
      this.hud.toast('Борт «Аврора-9» приветствует экипаж', 'ok', 'Осмотрите 8 секторов станции');
    }, 560);
  }
  replayIntro() {
    if (this.state === 'intro' || this.state === 'loading') return;
    if (document.pointerLockElement) document.exitPointerLock();
    this.state = 'intro'; this.hud.setState('intro');
    this.scene.activeCamera = this.arc;
    this.player.active = false;
    this.hud.el.panel.classList.remove('open');
    this.director.start(() => this._introDone());
  }
  enterPlay() {
    this.state = 'play'; this.hud.setState('play');
    this.player.active = true;
    this.audio.unlock();
  }
  enterPause() {
    if (this.state !== 'play') return;
    this.state = 'pause'; this.hud.setState('pause'); this.hud.card('pause');
    this.player.active = false; this.player.keys.clear();
  }
  _bindGlobal() {
    const cv = this.canvas;
    const uiClick = e => !!(e.target.closest && e.target.closest('#panel, #topBtns, #skipBtn, #startBtn, button, input, select, label, a'));
    document.addEventListener('click', e => {
      if (uiClick(e)) return;
      if (this.state === 'ready' || this.state === 'pause' || (this.state === 'play' && !document.pointerLockElement))
        this._requestPointerLock();
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === cv) {
        this.player.dragLook = false;
        this.enterPlay();
      } else if (this.state === 'play' && !this.player.dragLook) this.enterPause();
    });
    document.addEventListener('pointerlockerror', () => this._lockFallback());
    window.addEventListener('keydown', e => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (this.state === 'intro' && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) { this.director.skip(); e.preventDefault(); return; }
      if (e.code === 'KeyM') { this.settings.sound = !this.settings.sound; this.applySetting('sound'); }
      if (this.state === 'play') {
        if (e.code === 'KeyE') this.tryInteract();
        if (e.code === 'KeyF') {
          const on = this.rig.toggleHeadlamp();
          this.hud.toast(on ? 'Нашлемный фонарь включён' : 'Фонарь выключен', 'info');
          this.audio.beep();
        }
        if (e.code === 'Escape' && this.player.dragLook) this.enterPause();
      } else if (this.state === 'pause' && e.code === 'Escape') {
        this.enterPlay();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.audio.ctx) return;
      if (document.hidden) this.audio.ctx.suspend();
      else if (this.state !== 'loading') this.audio.ctx.resume();
    });
  }
  _requestPointerLock() {
    const cv = this.canvas;
    if (this.isTouch) {
      if (this.state === 'ready' || this.state === 'pause') this.enterPlay();
      return;
    }
    if (document.pointerLockElement === cv) return;
    try {
      const p = cv.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(() => {
        try {
          const q = cv.requestPointerLock();
          if (q && q.catch) q.catch(() => this._lockFallback());
        } catch (e) { this._lockFallback(); }
      });
    } catch (e) {
      try { cv.requestPointerLock(); } catch (e2) { this._lockFallback(); }
    }
    clearTimeout(this._lockTimer);
    this._lockTimer = setTimeout(() => {
      if (!document.pointerLockElement && this.state !== 'loading' && this.state !== 'intro') this._lockFallback();
    }, 900);
  }
  _lockFallback() {
    if (this.state !== 'ready' && this.state !== 'pause' && this.state !== 'play') return;
    clearTimeout(this._lockTimer);
    const first = !this.player.dragLook;
    this.player.dragLook = true;
    if (this.state !== 'play') this.enterPlay();
    if (first) this.hud.toast('Захват мыши недоступен', 'warn', 'Обзор: просто ведите мышью по экрану');
  }
  _bindTouch() {
    if (!this.isTouch) return;
    const layer = document.getElementById('touch');
    const base = document.getElementById('stickBase'), nub = document.getElementById('stickNub');
    let moveId = null, lookId = null, origin = null, lookLast = null;
    layer.addEventListener('pointerdown', e => {
      if (e.target.closest('.tbtn')) return;
      if (e.clientX < innerWidth * .45 && moveId === null) {
        moveId = e.pointerId; origin = { x: e.clientX, y: e.clientY };
        base.style.display = 'block';
        base.style.left = (e.clientX - 55) + 'px'; base.style.top = (e.clientY - 55) + 'px';
      } else if (lookId === null) {
        lookId = e.pointerId; lookLast = { x: e.clientX, y: e.clientY };
      }
    });
    layer.addEventListener('pointermove', e => {
      if (e.pointerId === moveId && origin) {
        let dx = e.clientX - origin.x, dy = e.clientY - origin.y;
        const l = Math.hypot(dx, dy), max = 46;
        if (l > max) { dx = dx / l * max; dy = dy / l * max; }
        nub.style.transform = `translate(${dx}px,${dy}px)`;
        this.player.setTouchMove(dx / max, -dy / max);
      } else if (e.pointerId === lookId && lookLast) {
        this.player.look((e.clientX - lookLast.x) * 2.1, (e.clientY - lookLast.y) * 2.1);
        lookLast = { x: e.clientX, y: e.clientY };
      }
    });
    const end = e => {
      if (e.pointerId === moveId) { moveId = null; origin = null; base.style.display = 'none'; nub.style.transform = ''; this.player.setTouchMove(0, 0); }
      if (e.pointerId === lookId) { lookId = null; lookLast = null; }
    };
    layer.addEventListener('pointerup', end); layer.addEventListener('pointercancel', end);
    document.getElementById('btnJump').addEventListener('pointerdown', e => { e.stopPropagation(); this.player.jump(); });
    const runB = document.getElementById('btnRun');
    runB.addEventListener('pointerdown', e => {
      e.stopPropagation(); this.player.touchRun = !this.player.touchRun;
      runB.classList.toggle('on', this.player.touchRun);
    });
    document.getElementById('btnAct').addEventListener('pointerdown', e => { e.stopPropagation(); this.tryInteract(); });
  }
  /* ---------- настройки ---------- */
  applySetting(key) {
    const S = this.settings, P = this.pipeline;
    switch (key) {
      case 'bloom': P.bloomWeight = S.bloom; break;
      case 'exposure': P.imageProcessing.exposure = S.exposure; break;
      case 'fog': this.scene.fogDensity = .0075 * S.fog; break;
      case 'fov': this.fps.fov = rad(S.fov); break;
      case 'vol': this.audio.setVolume(S.vol); break;
      case 'sound': this.audio.setMuted(!S.sound); this.hud.syncSound(S.sound); break;
      case 'particles': this.fx.setParticles(S.particles); break;
      case 'dof':
        P.depthOfFieldEnabled = S.dof || this.state === 'intro';
        if (S.dof) { P.depthOfField.fStop = 5.6; P.depthOfField.focalLength = 50; P.depthOfField.focusDistance = 9000; }
        break;
      case 'ssao': this.setSSAO(S.ssao); break;
      case 'quality': this.setQuality(S.quality); break;
    }
  }
  applyAll() { Object.keys(DEFAULTS).forEach(k => this.applySetting(k)); }
  setSSAO(on) {
    try {
      if (on) {
        if (!this.ssao) {
          this.ssao = new SSAO2RenderingPipeline('ssao', this.scene, { ssaoRatio: .5, blurRatio: .5 }, [this.arc, this.fps]);
          this.ssao.radius = 1.4; this.ssao.totalStrength = .85; this.ssao.samples = 8;
          this.ssao.maxZ = 140; this.ssao.expensiveBlur = false;
        } else {
          this.scene.postProcessRenderPipelineManager.attachCamerasToRenderPipeline('ssao', [this.arc, this.fps]);
        }
      } else if (this.ssao) {
        this.scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline('ssao', [this.arc, this.fps]);
      }
    } catch (e) {
      this.hud.toast('SSAO недоступен на этом GPU', 'warn');
      this.settings.ssao = false;
      document.getElementById('tSSAO').checked = false;
    }
  }
  setQuality(q) {
    const E = this.engine;
    this.autoQuality = q === 'auto';
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const map = { low: 1.8, med: 1.35, high: 1, ultra: 1 / dpr, auto: this.isTouch ? 1.6 : 1 };
    E.setHardwareScalingLevel(map[q] || 1);
    this.rig.setShadows(q !== 'low');
    if (q === 'ultra' && !this.settings.ssao) {
      this.settings.ssao = true; document.getElementById('tSSAO').checked = true; this.setSSAO(true);
    }
    this.pipeline.bloomKernel = q === 'low' ? 32 : 64;
    this.hud.qualityBadge({ low: 'НИЗК', med: 'СРЕД', high: 'ВЫС', ultra: 'УЛЬТРА', auto: 'АВТО' }[q]);
  }
  randomAccent() {
    let i; do { i = Math.floor(Math.random() * ACCENTS.length); } while (i === this.accentIdx);
    this.accentIdx = i;
    const a = ACCENTS[i];
    this.mats.setAccent(a.hex);
    document.documentElement.style.setProperty('--accent', a.hex);
    this.hud.toast('Неоновый профиль: ' + a.name, 'ok', 'Подсветка станции перекрашена');
    this.audio.beep();
  }
  screenshot() {
    try {
      Tools.CreateScreenshot(this.engine, this.scene.activeCamera, { precision: 1 });
      this.hud.toast('Кадр сохранён', 'ok', 'PNG · текущее разрешение рендера');
      this.audio.beep();
    } catch (e) { this.hud.toast('Скриншот недоступен', 'warn'); }
  }
  teleportTo(id) {
    const a = this.builder.areasAll.find(x => x.id === id);
    if (!a || this.state === 'intro' || this.state === 'loading') return;
    this.player.teleport(a.spawnPos, a.spawnYaw);
    this.hud.toast('Переход: ' + a.name, 'info');
    if (this.isTouch || this.player.dragLook) this.enterPlay();
  }
  tryInteract() {
    if (this._interactCd > 0 || !this.curInteract) return;
    this._interactCd = .45;
    const msg = this.fx.interact(this.curInteract.action);
    if (msg) this.hud.toast(msg, this.curInteract.action === 'reactor' && this.builder.reactor.overdrive ? 'warn' : 'ok');
  }
  /* ---------- главный цикл ---------- */
  update(dt) {
    const t = performance.now() / 1000;
    this._interactCd -= dt;
    if (this.state === 'intro') {
      this.director.update(dt);
    }
    /* двери */
    const pp = this.player.pos;
    this.builder.doors.forEach(d => {
      const dist = Vector3.Distance(pp, d.center);
      const target = dist < 7.5 ? 1 : 0;
      const prev = d.open;
      d.open = clamp(d.open + (target ? dt : -dt) * 2.4, 0, 1);
      if ((prev < .08 && d.open >= .08) || (prev > .92 && d.open <= .92)) {
        if (dist < 26) this.audio.door(target === 1);
      }
      if (Math.abs(d.open - prev) > .0005) {
        const e = smooth(d.open);
        d.panels.forEach(p => p.update(p.base.add(p.dir.scale(e * 3.4))));
      }
    });
    /* игрок */
    if (this.state === 'play' || this.state === 'pause' || this.state === 'ready') this.player.update(dt);
    /* FX и мир */
    const camPos = this.scene.activeCamera.position;
    this.fx.update(dt, camPos, pp, this.state);
    this.ships.update(dt, t);
    this.sky.update(dt);
    /* интерактив-луч */
    this._interactAcc += dt;
    if (this._interactAcc > .13 && this.state === 'play') {
      this._interactAcc = 0;
      const ray = this.fps.getForwardRay(4.4);
      const hit = this.scene.pickWithRay(ray, m => !!(m.metadata && m.metadata.interact));
      const entry = hit && hit.hit ? hit.pickedMesh.metadata.interact : null;
      if (entry !== this.curInteract) { this.curInteract = entry; this.hud.prompt(entry ? entry.label : null); }
    } else if (this.state !== 'play' && this.curInteract) {
      this.curInteract = null; this.hud.prompt(null);
    }
    /* сектора */
    this._sectorAcc += dt;
    if (this._sectorAcc > .25 && (this.state === 'play' || this.state === 'pause')) {
      this._sectorAcc = 0;
      const area = this.builder.areaAt(pp);
      this.builder.areasAll.forEach(a => a.cur = false);
      let label = 'Переходная зона';
      if (area) {
        label = area.name + (area.id === 'hub' && pp.y > 4 ? ' · галерея' : '');
        if (!area.isCorridor) {
          area.cur = true;
          if (!area.visited) {
            area.visited = true;
            this.hud.toast('Сектор открыт: ' + area.name, 'ok', area.flavor);
            this.audio.discovery();
            if (this.builder.areasAll.every(a => a.visited)) {
              this.fx.celebrate();
              this.hud.toast('★ Станция полностью осмотрена', 'ok', 'Журнал экипажа: допуск уровня A получен');
            }
          }
        }
      }
      this._sectorLabel = label;
      this.hud.updateSectors(this.builder.areasAll, area && !area.isCorridor ? area.id : null);
    }
    /* HUD throttles */
    this._hudAcc += dt;
    if (this._hudAcc > .12) {
      this._hudAcc = 0;
      this.hud.info(pp, this.engine.getFps(), this.player.speedH, this._sectorLabel);
    }
    this._mapAcc += dt;
    if (this._mapAcc > .085) {
      this._mapAcc = 0;
      this.hud.minimap(this.builder.areasAll, pp, this.player.yaw, t);
    }
    /* distance-culling мелкого интерьера */
    this._cullAcc += dt;
    if (this._cullAcc > .5) {
      this._cullAcc = 0;
      const intro = this.state === 'intro';
      this.builder.areasAll.forEach(a => {
        if (a.id === 'hub') return;
        const near = intro ? Vector3.Distance(camPos, a.center) < 200 : Vector3.Distance(camPos, a.center) < 165;
        a.props.forEach(p => { if (!p._keepOn) p.setEnabled(near); });
      });
    }
    /* авто-качество */
    this._fpsEma = lerp(this._fpsEma, this.engine.getFps(), .04);
    this._qAcc += dt;
    if (this._qAcc > 2.5 && this.autoQuality && this.state !== 'loading') {
      this._qAcc = 0;
      const cur = this.engine.getHardwareScalingLevel();
      if (this._fpsEma < 42 && cur < 2.1) {
        this.engine.setHardwareScalingLevel(Math.min(2.1, cur + .25));
        if (!this._autoToastShown) { this._autoToastShown = true; this.hud.toast('Качество адаптировано под GPU', 'info'); }
      } else if (this._fpsEma > 57 && cur > (this.isTouch ? 1.4 : 1)) {
        this.engine.setHardwareScalingLevel(Math.max(this.isTouch ? 1.4 : 1, cur - .25));
      }
    }
  }
}

/* ---------- запуск ---------- */
const app = new App();
app.init().catch(e => {
  console.error(e);
  window.__fatal('Сбой инициализации станции: ' + (e && e.message || e));
});