// ============================================================
//  Процедурный звук (WebAudio, без файлов): ветер (зацикленный
//  фильтрованный шум), шаги, приземление, редкие далёкие гулы.
//  Инициализируется после первого клика (autoplay policy).
//  Выстрелы 4 видов оружия и щелчок пустого магазина играются из файлов
//  mp3/guns/ (CFG.audio.guns, HTMLAudioElement-пул, работает с file://);
//  если файла нет — фолбэк на процедурный синтез.
//  Генератор гула (ветер + далёкие раскаты) идёт через узел hum, его
//  громкость зависит только от здоровья игрока (setPlayerHealth):
//  здоровье 100% — гула нет (0); получил урон — появляется тихий гул;
//  чем больше урона, тем громче; при здоровье <= nearDeathHealth
//  (25 HP) гул максимальный — «уровень 1» (1.0), вплоть до смерти.
//  Остальные звуки — через master, общая громкость которых задаётся
//  слайдером «Прочие звуки».
//  При переключении вкладки браузера (visibilitychange → document.hidden)
//  звук ставится на паузу: AudioSys.pause() — ctx.suspend() (ветер, гул и
//  синтез замолкают) + пауза разовых mp3-выстрелов; при возврате на
//  вкладку AudioSys.resume() продолжает контекст с того же места.
// ============================================================
window.AudioSys = (function () {
  var ctx = null, master = null, hum = null, started = false;

  // ---- настройки из CFG.audio (audio.js подключается после config.js) ----
  var cfgA = (window.CFG && window.CFG.audio) || {};
  var humCfg = cfgA.hum || {};
  var sfxVolume = (cfgA.sfxVolume !== undefined) ? cfgA.sfxVolume : 1;
  sfxVolume = Math.max(0, Math.min(1, sfxVolume));
  var humNearDeath = (humCfg.nearDeathHealth !== undefined) ? humCfg.nearDeathHealth : 0.25;
  var humDamageFade = (humCfg.damageFade !== undefined) ? humCfg.damageFade : 0.8;
  var humFactor = 0;         // 0..1 — громкость гула от полученного урона (1 = «уровень 1»)
  var humHealthFrac = 1;     // последняя известная доля здоровья игрока (1 = цел)

  // ---- озвучка выстрелов из mp3/guns/ (HTMLAudioElement-пул) ----
  // HTMLAudio, а не fetch/WebAudio-буфер: работает при открытии с file://,
  // где XHR/fetch к локальным файлам запрещён. Громкость = gain (дистанция
  // для врагов) × sfxVolume (слайдер «Прочие звуки»).
  var gunCfg = cfgA.guns || {};
  var gunEnabled = gunCfg.enabled !== false;
  var gunDir = gunCfg.dir || 'mp3/guns/';
  var gunFiles = gunCfg.files || {
    shotgun: 'shotgun.mp3', rifle: 'rifle.mp3', assault: 'assault-rifle.mp3',
    pistol: 'pistol.mp3', empty: 'empty-patron.mp3'
  };
  var gunVoiceCount = Math.max(1, gunCfg.voices | 0 || 5);
  var gunPool = {};          // key -> { voices:[Audio], next, failed, played, last }

  function ensureGunPool(key) {
    if (!gunEnabled || !gunFiles[key]) return null;
    if (key in gunPool) return gunPool[key];
    if (typeof window.Audio !== 'function') { gunPool[key] = null; return null; }
    var p = { voices: [], next: 0, failed: false, played: 0, last: null };
    for (var i = 0; i < gunVoiceCount; i++) {
      var a = new window.Audio();
      a.preload = 'auto';
      a.src = gunDir + gunFiles[key];
      (function (pool) {
        a.addEventListener('error', function () { pool.failed = true; });
      })(p);
      p.voices.push(a);
    }
    gunPool[key] = p;
    return p;
  }

  // true — звук запущен из файла; false — файла нет/ошибка → процедурный синтез
  function playGun(key, gain) {
    var p = ensureGunPool(key);
    if (!p || p.failed) return false;
    var v = p.voices[p.next];
    p.next = (p.next + 1) % p.voices.length;
    try { v.pause(); v.currentTime = 0; } catch (e) {}
    v.volume = Math.max(0, Math.min(1, (gain === undefined ? 1 : gain) * sfxVolume));
    var pr = null;
    try { pr = v.play(); } catch (e) { return false; }
    if (pr && pr.catch) {
      pr.catch(function (err) {
        if (err && err.name === 'NotSupportedError') p.failed = true;
      });
    }
    p.played++;
    p.last = v;
    return true;
  }

  function gunsState() {
    var out = {};
    for (var k in gunPool) {
      var p = gunPool[k];
      if (!p) { out[k] = null; continue; }
      out[k] = {
        failed: !!p.failed, voices: p.voices.length, next: p.next, played: p.played,
        last: p.last ? {
          file: String(p.last.src || '').split('/').pop(),
          volume: Math.round(p.last.volume * 1000) / 1000,
          t: Math.round(p.last.currentTime * 100) / 100,
          paused: p.last.paused,
          readyState: p.last.readyState
        } : null
      };
    }
    return out;
  }

  function init() {
    if (started) return;
    try {
      started = true;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9 * sfxVolume;
      master.connect(ctx.destination);

      // шина генератора гула (ветер + далёкие раскаты)
      hum = ctx.createGain();
      hum.gain.value = humTargetFactor();
      hum.connect(master);

      // ветер: коричневый шум через lowpass
      var len = ctx.sampleRate * 2;
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      var v = 0;
      for (var i = 0; i < len; i++) {
        v = v * 0.98 + (Math.random() * 2 - 1) * 0.02;
        d[i] = v * 8;
      }
      var src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      var f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 420;
      var wg = ctx.createGain(); wg.gain.value = 0.16;
      src.connect(f); f.connect(wg); wg.connect(hum);
      src.start();
      var lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      var lg = ctx.createGain(); lg.gain.value = 0.06;
      lfo.connect(lg); lg.connect(wg.gain);
      lfo.start();
    } catch (e) { ctx = null; hum = null; }
  }

  function clamp01(v) { v = +v; return isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; }

  // громкость «прочих звуков» (шаги, выстрелы, гул и т.д.), 0..1
  function setVolume(v) {
    sfxVolume = clamp01(v);
    if (master && ctx) {
      var now = ctx.currentTime;
      try {
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(master.gain.value, now);
        master.gain.linearRampToValueAtTime(0.9 * sfxVolume, now + 0.08);
      } catch (e) { master.gain.value = 0.9 * sfxVolume; }
    }
  }
  function getVolume() { return sfxVolume; }

  // ---- пауза при переключении вкладки браузера ----
  // suspend останавливает ветер, гул и синтез (позиция не теряется), разовые
  // mp3-выстрелы тоже ставятся на паузу (следующий выстрел перемотает голос
  // в начало). resume продолжает контекст с того же места.
  function pause() {
    if (ctx && ctx.state === 'running' && ctx.suspend) {
      try {
        var pr = ctx.suspend();
        if (pr && pr.catch) pr.catch(function () {});
      } catch (e) {}
    }
    for (var k in gunPool) {
      var p = gunPool[k];
      if (!p) continue;
      for (var i = 0; i < p.voices.length; i++) {
        var v = p.voices[i];
        if (!v.paused) { try { v.pause(); } catch (e2) {} }
      }
    }
  }
  function resume() {
    if (ctx && ctx.state === 'suspended' && ctx.resume) {
      try {
        var pr = ctx.resume();
        if (pr && pr.catch) pr.catch(function () {});
      } catch (e) {}
    }
  }
  function ctxState() { return ctx ? ctx.state : null; }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) pause(); else resume();
    });
  }

  // ---- громкость генератора гула (зависит только от здоровья игрока) ----
  // Здоровье 100% -> 0 (гула нет); получил урон -> тихий гул; чем больше
  // урона, тем громче; здоровье <= nearDeathHealth -> 1.0 («уровень 1»).
  function humTargetFactor() { return humFactor; }

  function applyHum(dur) {
    if (!hum || !ctx) return;
    var target = humTargetFactor();
    var now = ctx.currentTime;
    var d = (dur === undefined) ? humDamageFade : dur;
    try {
      hum.gain.cancelScheduledValues(now);
      if (d <= 0) { hum.gain.setValueAtTime(target, now); return; }
      hum.gain.setValueAtTime(hum.gain.value, now);
      hum.gain.linearRampToValueAtTime(target, now + d);
    } catch (e) { hum.gain.value = target; }
  }

  // Здоровье игрока (вызывается из игрового цикла): громкость гула растёт
  // от 0 (здоровье 100%) линейно до 1 (здоровье <= nearDeathHealth).
  function setPlayerHealth(health, maxHealth) {
    var m = (maxHealth === undefined || maxHealth === null) ? 100 : +maxHealth;
    var frac = m > 0 ? Math.max(0, Math.min(1, (+health || 0) / m)) : 0;
    humHealthFrac = frac;
    var span = Math.max(0.0001, 1 - Math.max(0, Math.min(0.99, humNearDeath)));
    var b = Math.max(0, Math.min(1, (1 - frac) / span));
    if (Math.abs(b - humFactor) > 0.0005) {
      humFactor = b;
      applyHum(humDamageFade);
    }
  }

  function humState() {
    return {
      factor: Math.round(humFactor * 1000) / 1000, // громкость гула 0..1 (1 = уровень 1)
      healthFrac: Math.round(humHealthFrac * 1000) / 1000,
      gain: hum ? Math.round(hum.gain.value * 1000) / 1000 : null,
      target: Math.round(humTargetFactor() * 1000) / 1000,
      nearDeathHealth: humNearDeath,
      damageFade: humDamageFade
    };
  }

  function noiseBurst(dur, freq, q, gain, dest) {
    if (!ctx) return;
    var n = (ctx.sampleRate * dur) | 0;
    var b = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    var s = ctx.createBufferSource();
    s.buffer = b;
    var f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq * (0.85 + Math.random() * 0.3);
    f.Q.value = q;
    var g = ctx.createGain(); g.gain.value = gain;
    s.connect(f); f.connect(g); g.connect(dest || master);
    s.start();
  }

  function step(run) { noiseBurst(0.09, run ? 520 : 380, 1.2, run ? 0.22 : 0.14); }
  function land() { noiseBurst(0.16, 240, 1, 0.3); }

  // ---------- боевые звуки (процедурные, WebAudio) ----------
  function osc(type, f0, f1, dur, gain, dest) {
    if (!ctx) return;
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), ctx.currentTime + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g); g.connect(dest || master);
    o.start(); o.stop(ctx.currentTime + dur + 0.02);
  }

  // kind: rifle | assault | pistol | shotgun; gain 0..1 (дистанция)
  function shot(kind, gain) {
    var g = Math.max(0.1, Math.min(1, gain === undefined ? 1 : gain));
    // импульс fresnel-ободка на оружии при выстреле (в т.ч. если звук ещё не запущен)
    if (window.GunMats && window.GunMats.pulse) window.GunMats.pulse(0.5 + 0.4 * g);
    // озвучка из mp3/guns/ (если файл недоступен — процедурный синтез ниже)
    if (playGun(kind, g)) return;
    if (!ctx) return;
    if (kind === 'shotgun') {
      noiseBurst(0.26, 620, 0.6, 0.55 * g);
      noiseBurst(0.08, 1600, 1, 0.2 * g);
      osc('sine', 110, 42, 0.2, 0.4 * g);
    } else if (kind === 'pistol') {
      noiseBurst(0.09, 1900, 1, 0.42 * g);
      osc('square', 300, 90, 0.07, 0.16 * g);
    } else if (kind === 'assault') {
      noiseBurst(0.1, 1700, 0.8, 0.42 * g);
      noiseBurst(0.04, 4200, 2, 0.12 * g);
      osc('square', 240, 85, 0.07, 0.18 * g);
    } else { // rifle
      noiseBurst(0.14, 1400, 0.7, 0.5 * g);
      noiseBurst(0.05, 3800, 2, 0.14 * g);
      osc('square', 210, 70, 0.09, 0.22 * g);
    }
  }

  function enemyShot(kind, gain) {
    if (!ctx) return;
    var g = Math.max(0, Math.min(1, gain === undefined ? 0.35 : gain));
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = kind === 'shotgun' ? 2400 : (kind === 'pistol' ? 4000 : (kind === 'assault' ? 3800 : 3400));
    lp.Q.value = 0.8;
    lp.connect(master);
    var v = 0.4 * g;
    if (kind === 'shotgun') {
      noiseBurst(0.26, 560, 0.7, 0.9 * v, lp);
      noiseBurst(0.11, 2700, 1.1, 0.5 * v);
      osc('triangle', 1500, 520, 0.09, 0.22 * v, lp);
      osc('sine', 100, 45, 0.18, 0.45 * v, lp);
    } else if (kind === 'pistol') {
      noiseBurst(0.09, 1500, 0.85, 0.85 * v, lp);
      noiseBurst(0.045, 3800, 1.2, 0.5 * v);
      osc('triangle', 2500, 950, 0.055, 0.2 * v, lp);
      osc('sine', 190, 85, 0.06, 0.35 * v, lp);
    } else if (kind === 'assault') {
      noiseBurst(0.10, 1300, 0.85, 0.85 * v, lp);
      noiseBurst(0.05, 3500, 1.2, 0.5 * v);
      osc('triangle', 2300, 850, 0.045, 0.18 * v, lp);
      osc('sine', 175, 78, 0.06, 0.35 * v, lp);
    } else {
      noiseBurst(0.13, 1100, 0.8, 0.9 * v, lp);
      noiseBurst(0.06, 3100, 1.25, 0.5 * v);
      osc('triangle', 2000, 700, 0.07, 0.2 * v, lp);
      osc('sine', 145, 62, 0.09, 0.35 * v, lp);
    }
  }

  // щелчок пустого магазина (empty-patron.mp3; фолбэк — сухой клик)
  function empty() {
    if (playGun('empty', 1)) return;
    if (!ctx) return;
    noiseBurst(0.025, 2600, 3, 0.16);
    osc('square', 640, 220, 0.03, 0.05);
  }

  function knife() { noiseBurst(0.15, 950, 2.5, 0.16); }
  function knifeHit() { noiseBurst(0.09, 320, 1.5, 0.3); osc('sine', 130, 60, 0.1, 0.2); }
  function hitTick() { noiseBurst(0.04, 1100, 3, 0.14); }
  function kill() { osc('sine', 660, 660, 0.07, 0.16); osc('sine', 880, 880, 0.1, 0.14); }
  function hurt() {
    noiseBurst(0.16, 260, 1, 0.3);
    osc('sine', 170, 55, 0.24, 0.35);
  }
  function enemyDown() { noiseBurst(0.2, 200, 1, 0.25); osc('sine', 120, 45, 0.3, 0.22); }
  function playerDown() { osc('sine', 200, 35, 1.4, 0.4); noiseBurst(0.6, 180, 1, 0.3); }
  function swap() { noiseBurst(0.06, 700, 2, 0.1); }
  function pickup() {
    osc('sine', 520, 520, 0.07, 0.14);
    setTimeout(function () { osc('sine', 780, 780, 0.09, 0.14); }, 70);
  }

  // миссия «Спасти ребёнка»: радостная трель при спасении и низкий аккорд провала
  function rescue() {
    var notes = [[523.25, 0], [659.25, 110], [783.99, 220], [1046.5, 340], [1318.5, 480]];
    for (var i = 0; i < notes.length; i++) {
      (function (f, d) {
        setTimeout(function () {
          osc('triangle', f, f, 0.34, 0.2);
          osc('sine', f * 2, f * 2, 0.22, 0.055);
        }, d);
      })(notes[i][0], notes[i][1]);
    }
  }
  function missionFail() {
    osc('sawtooth', 220, 110, 0.5, 0.12);
    osc('sine', 146.8, 73.4, 1.2, 0.3);
    setTimeout(function () {
      osc('sine', 110, 55, 1.3, 0.24);
      noiseBurst(0.4, 150, 1, 0.16);
    }, 260);
  }

  function rumble() {
    if (!ctx) return;
    var o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(52, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(30, ctx.currentTime + 2.4);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 2.6);
    o.connect(g); g.connect(hum || master);   // далёкий гул — часть генератора гула
    o.start(); o.stop(ctx.currentTime + 2.7);
  }
  function update(dt) {
    if (dt === undefined) dt = 0.016;
    if (ctx && Math.random() < dt / 28) rumble();
  }

  return {
    init: init, step: step, land: land, rumble: rumble, update: update,
    shot: shot, enemyShot: enemyShot, empty: empty, knife: knife, knifeHit: knifeHit, hitTick: hitTick,
    kill: kill, hurt: hurt, enemyDown: enemyDown, playerDown: playerDown,
    swap: swap, pickup: pickup, rescue: rescue, missionFail: missionFail,
    setVolume: setVolume, getVolume: getVolume,
    pause: pause, resume: resume, ctxState: ctxState,
    setPlayerHealth: setPlayerHealth,
    humState: humState, gunsState: gunsState
  };
})();
