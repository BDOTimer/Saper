// ============================================================
//  Фоновая музыка: все треки из mp3/bg/ (список — CFG.music.tracks)
//  играют непрерывно в случайном порядке (shuffle-очередь: каждый
//  трек по одному разу за круг, затем новая перетасовка).
//  HTMLAudioElement, а не WebAudio — работает и при открытии игры
//  с file:// (fetch/XHR к локальным mp3 там запрещён).
//  Автозапуск: пробуем сразу при загрузке; если браузер блокирует
//  autoplay — стартуем по первому жесту (клик «НОВАЯ ИГРА» / «ПРОДОЛЖИТЬ» и т.п.).
//  При переключении вкладки браузера (visibilitychange → document.hidden)
//  играющий трек встаёт на паузу, при возврате продолжается с того же
//  места (если музыка была на паузе/не запущена — не трогаем).
// ============================================================
window.MusicPlayer = (function () {
  var cfg = null;
  var audio = null;
  var enabled = false;
  var started = false;
  var queue = [];        // индексы треков текущего круга (перемешаны)
  var lastIdx = -1;      // последний запущенный трек
  var curIdx = -1;       // играющий сейчас трек
  var failed = {};       // idx -> true: файл не загрузился, пропускаем
  var errHandled = false;
  var playedLog = [];    // история запусков (отладка/тесты)
  var volume = 0.35;
  var fadeDur = 1.5;
  var fadeTimer = null, fadeT = 0;
  var gestureHooked = false;
  var pausedByHide = false; // музыка встала на паузу из-за скрытой вкладки

  function readCfg() {
    var c = (window.CFG && window.CFG.music) || {};
    cfg = {
      enabled: c.enabled !== false,
      dir: c.dir || 'mp3/bg/',
      tracks: (c.tracks && c.tracks.length) ? c.tracks.slice() : [],
      volume: (c.volume === undefined) ? 0.35 : c.volume,
      fadeIn: (c.fadeIn === undefined) ? 1.5 : c.fadeIn
    };
    enabled = cfg.enabled && cfg.tracks.length > 0;
    volume = Math.max(0, Math.min(1, cfg.volume));
    fadeDur = Math.max(0, cfg.fadeIn);
  }

  // Math.random, а не window.RNG: музыка не должна влиять
  // на детерминированную последовательность генерации мира.
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // новый круг: каждый трек ровно один раз; первый трек круга
  // не совпадает с последним проигранным
  function refill() {
    queue = [];
    for (var i = 0; i < cfg.tracks.length; i++) queue.push(i);
    shuffle(queue);
    if (queue.length > 1 && queue[0] === lastIdx) {
      var j = 1 + Math.floor(Math.random() * (queue.length - 1));
      var t = queue[0]; queue[0] = queue[j]; queue[j] = t;
    }
  }

  function allFailed() {
    for (var i = 0; i < cfg.tracks.length; i++) if (!failed[i]) return false;
    return true;
  }

  function pickNext() {
    var guard = cfg.tracks.length * 2 + 4;
    while (guard-- > 0) {
      if (!queue.length) {
        if (allFailed()) return -1;
        refill();
      }
      var idx = queue.shift();
      if (!failed[idx]) return idx;
    }
    return -1;
  }

  function stopFade() {
    if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; }
  }
  function startFade() {
    stopFade();
    if (!audio) return;
    if (fadeDur <= 0) { audio.volume = volume; return; }
    fadeT = 0;
    audio.volume = 0;
    var stepMs = 50;
    fadeTimer = setInterval(function () {
      if (!audio) { stopFade(); return; }
      fadeT += stepMs / 1000;
      var k = fadeT / fadeDur;
      if (k >= 1) { audio.volume = volume; stopFade(); }
      else audio.volume = Math.max(0, Math.min(1, volume * k));
    }, stepMs);
  }

  function waitGesture() {
    if (gestureHooked) return;
    gestureHooked = true;
    var h = function () {
      window.removeEventListener('pointerdown', h, true);
      window.removeEventListener('keydown', h, true);
      gestureHooked = false;
      start();
    };
    window.addEventListener('pointerdown', h, true);
    window.addEventListener('keydown', h, true);
  }

  function tryPlay() {
    if (!audio || curIdx < 0) return;
    startFade();
    var p = audio.play();
    if (p && p.catch) {
      p.catch(function (err) {
        var name = err && err.name;
        if (name === 'NotAllowedError') waitGesture();
        else if (name === 'NotSupportedError') onError();
        // AbortError (переключили трек во время загрузки) — не ошибка
      });
    }
  }

  function onError() {
    if (!audio || curIdx < 0 || errHandled) return;
    errHandled = true;
    failed[curIdx] = true;
    next();
  }

  function playIndex(idx) {
    errHandled = false;
    curIdx = idx;
    lastIdx = idx;
    playedLog.push(cfg.tracks[idx]);
    if (playedLog.length > 64) playedLog.shift();
    audio.src = cfg.dir + cfg.tracks[idx];
    tryPlay();
  }

  function next() {
    if (!audio) return false;
    if (!started) started = true;
    var idx = pickNext();
    if (idx < 0) { stopFade(); return false; }
    playIndex(idx);
    return true;
  }

  function start() {
    if (!audio) return false;
    if (!started) started = true;
    if (curIdx < 0) return next();
    if (audio.paused) tryPlay();
    return true;
  }

  function pause() {
    stopFade();
    if (audio && !audio.paused) audio.pause();
  }
  function resume() { return start(); }

  function stop() {
    stopFade();
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      try { audio.load(); } catch (e) {}
    }
    started = false;
    curIdx = -1; lastIdx = -1; queue = []; failed = {}; gestureHooked = false;
    pausedByHide = false;
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    if (audio && !fadeTimer) audio.volume = volume;
  }

  function init() {
    if (audio) return;
    readCfg();
    if (!enabled) return;
    if (typeof window.Audio !== 'function') return;
    audio = new window.Audio();
    audio.preload = 'auto';
    audio.addEventListener('ended', function () { next(); });
    audio.addEventListener('error', function () { onError(); });
    // пробуем запустить сразу; если autoplay заблокирован — сработает waitGesture
    start();
  }

  function state() {
    return {
      enabled: enabled,
      started: started,
      playing: !!(audio && !audio.paused && !audio.ended),
      index: curIdx,
      track: (cfg && curIdx >= 0) ? cfg.tracks[curIdx] : null,
      time: audio ? Math.round(audio.currentTime * 100) / 100 : 0,
      duration: (audio && isFinite(audio.duration)) ? Math.round(audio.duration * 100) / 100 : 0,
      volume: audio ? Math.round(audio.volume * 1000) / 1000 : 0,
      targetVolume: volume,
      pendingQueue: queue.slice(),
      played: playedLog.slice()
    };
  }

  // Переключение вкладки/сворачивание браузера: на скрытой вкладке играющий
  // трек встаёт на паузу, при возврате продолжается с того же места. Если
  // музыка уже была на паузе (autoplay/вручную) или не запущена — не трогаем.
  function onVisibilityChange() {
    if (!audio) return;
    if (document.hidden) {
      if (!audio.paused && !audio.ended) {
        pausedByHide = true;
        pause();
      }
    } else if (pausedByHide) {
      pausedByHide = false;
      if (audio.paused) tryPlay();
    }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  init();

  return {
    init: init, start: start, next: next, pause: pause, resume: resume,
    stop: stop, setVolume: setVolume, state: state,
    audio: function () { return audio; }
  };
})();
