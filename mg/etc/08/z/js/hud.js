// ============================================================
//  HUD: экран загрузки с прогрессом, меню старт/пауза с полем
//  seed, прицел, debug-панель (F3), инфо-панель (F4), тосты + БОЕВОЙ HUD:
//  здоровье, оружие/патроны, счёт убийств, хитмаркер, виньетка
//  урона с направлением на стрелка, лента убийств, экран смерти.
//  Особые режимы (F5): неуязвимость, компас-детектор цели (F7),
//  инфопанель-брифинг штаба в начале игры.
// ============================================================
window.HUD = (function () {
  var els = {};
  var hooks = {};
  var menuVisible = true;
  var debugOn = false;
  var infoOn = false;
  var toastTimer = null;
  var hmTimer = null;
  var dmgTimer = null;
  var brShowTimer = null;
  var brFadeTimer = null;

  function $(id) { return document.getElementById(id); }

  function init(h) {
    hooks = h;
    els = {
      overlay: $('overlay'),
      title: $('title'),
      progressWrap: $('progressWrap'),
      progressFill: $('progressFill'),
      progressLabel: $('progressLabel'),
      menuBody: $('menuBody'),
      deathBody: $('deathBody'),
      deathKills: $('deathKills'),
      deathSeed: $('deathSeed'),
      seed: $('seedInput'),
      mapSize: $('mapSizeInput'),
      play: $('btnPlay'),
      apply: $('btnApply'),
      rnd: $('btnRandom'),
      respawn: $('btnRespawn'),
      newWorld: $('btnNewWorld'),
      debug: $('debug'),
      info: $('info'),
      toast: $('toast'),
      cross: $('crosshair'),
      combatHud: $('combatHud'),
      hpFill: $('hpFill'),
      hpNum: $('hpNum'),
      weaponName: $('weaponName'),
      ammoNum: $('ammoNum'),
      stKills: $('stKills'),
      stEnemies: $('stEnemies'),
      hitmarker: $('hitmarker'),
      dmgVignette: $('dmgVignette'),
      dmgDir: $('dmgDir'),
      killfeed: $('killfeed'),
      volMusic: $('volMusic'),
      volSfx: $('volSfx'),
      volMusicVal: $('volMusicVal'),
      volSfxVal: $('volSfxVal'),
      missionPanel: $('missionPanel'),
      msText: $('msText'),
      msSub: $('msSub'),
      interactPrompt: $('interactPrompt'),
      interactText: $('interactText'),
      missionBody: $('missionBody'),
      missionText: $('missionText'),
      missionKills: $('missionKills'),
      missionTime: $('missionTime'),
      missionSeed: $('missionSeed'),
      missionHint: $('missionHint'),
      btnMissionContinue: $('btnMissionContinue'),
      btnMissionRetry: $('btnMissionRetry'),
      btnMissionNew: $('btnMissionNew'),
      cheatPanel: $('cheatPanel'),
      cpInvuln: $('cpInvuln'),
      cpDetector: $('cpDetector'),
      cpInvulnState: $('cpInvulnState'),
      cpDetectorState: $('cpDetectorState'),
      briefing: $('briefing'),
      compass: $('targetCompass'),
      tcDial: $('tcDial'),
      tcNeedle: $('tcNeedle'),
      tcDist: $('tcDist'),
      gameTest: $('chkGameTest'),
      gameTestRow: $('gameTestRow')
    };
    els.cpInvuln.addEventListener('click', function () { if (hooks.onInvulnToggle) hooks.onInvulnToggle(); });
    els.cpDetector.addEventListener('click', function () { if (hooks.onDetectorToggle) hooks.onDetectorToggle(); });
    els.gameTest.addEventListener('change', function () {
      if (hooks.onGameTest) hooks.onGameTest(els.gameTest.checked);
    });
    els.play.addEventListener('click', function () { if (hooks.onPlay) hooks.onPlay(); });
    els.apply.addEventListener('click', function () {
      var v = parseInt(els.seed.value, 10);
      if (!isNaN(v) && hooks.onSeed) hooks.onSeed(v >>> 0);
    });
    els.rnd.addEventListener('click', function () { if (hooks.onRandom) hooks.onRandom(); });
    if (els.mapSize) {
      els.mapSize.addEventListener('change', function () {
        var v = parseInt(els.mapSize.value, 10);
        if (!isNaN(v) && hooks.onMapSize) hooks.onMapSize(v);
      });
    }
    els.respawn.addEventListener('click', function () { if (hooks.onRespawn) hooks.onRespawn(); });
    els.newWorld.addEventListener('click', function () { if (hooks.onNewWorld) hooks.onNewWorld(); });
    els.btnMissionContinue.addEventListener('click', function () { if (hooks.onMissionContinue) hooks.onMissionContinue(); });
    els.btnMissionRetry.addEventListener('click', function () { if (hooks.onMissionRetry) hooks.onMissionRetry(); });
    els.btnMissionNew.addEventListener('click', function () { if (hooks.onMissionNew) hooks.onMissionNew(); });
    els.volMusic.addEventListener('input', function () { onVolumeSlider('music'); });
    els.volSfx.addEventListener('input', function () { onVolumeSlider('sfx'); });
  }

  // Слайдеры громкости в меню паузы: фон (музыка) и остальные звуки
  function onVolumeSlider(kind) {
    if (kind === 'music') {
      var mv = Math.max(0, Math.min(100, parseInt(els.volMusic.value, 10) || 0));
      els.volMusicVal.textContent = mv + '%';
      if (hooks.onMusicVolume) hooks.onMusicVolume(mv / 100);
    } else {
      var sv = Math.max(0, Math.min(100, parseInt(els.volSfx.value, 10) || 0));
      els.volSfxVal.textContent = sv + '%';
      if (hooks.onSfxVolume) hooks.onSfxVolume(sv / 100);
    }
  }
  function setVolumes(music, sfx) {
    var mv = Math.round(Math.max(0, Math.min(1, music === undefined ? 0.35 : music)) * 100);
    var sv = Math.round(Math.max(0, Math.min(1, sfx === undefined ? 1 : sfx)) * 100);
    els.volMusic.value = String(mv);
    els.volSfx.value = String(sv);
    els.volMusicVal.textContent = mv + '%';
    els.volSfxVal.textContent = sv + '%';
  }

  function showProgress() {
    menuVisible = true;
    els.overlay.classList.remove('hidden');
    els.progressWrap.classList.remove('hidden');
    els.menuBody.classList.add('hidden');
    els.deathBody.classList.add('hidden');
    els.missionBody.classList.add('hidden');
    els.title.className = '';
    els.title.textContent = 'ГОРОД РУИН';
    els.combatHud.classList.add('hidden');
    els.cross.classList.add('hidden');
    prompt(null);
    missionSet('off');
    hideBriefing();
  }
  function progress(label, f) {
    els.progressLabel.textContent = label + '… ' + Math.round(f * 100) + '%';
    els.progressFill.style.width = (f * 100).toFixed(1) + '%';
  }
  function showMenu(mode) {
    menuVisible = true;
    els.overlay.classList.remove('hidden');
    els.progressWrap.classList.add('hidden');
    els.deathBody.classList.add('hidden');
    els.missionBody.classList.add('hidden');
    els.menuBody.classList.remove('hidden');
    els.title.className = '';
    els.title.textContent = mode === 'pause' ? 'ПАУЗА' : 'ГОРОД РУИН';
    els.combatHud.classList.add('hidden');
    els.cross.classList.add('hidden');
    prompt(null);
    hideBriefing();
  }
  function showDeath(player) {
    menuVisible = true;
    els.overlay.classList.remove('hidden');
    els.progressWrap.classList.add('hidden');
    els.menuBody.classList.add('hidden');
    els.missionBody.classList.add('hidden');
    els.deathBody.classList.remove('hidden');
    els.title.className = '';
    els.title.textContent = 'ВЫ ПОГИБЛИ';
    els.deathKills.textContent = player ? player.kills : 0;
    els.deathSeed.textContent = els.seed.value;
    els.combatHud.classList.add('hidden');
    els.cross.classList.add('hidden');
    prompt(null);
    missionSet('off');
    hideBriefing();
  }
  function hideMenu() {
    menuVisible = false;
    els.overlay.classList.add('hidden');
    els.combatHud.classList.remove('hidden');
    els.cross.classList.remove('hidden');
  }
  function setSeed(s) { els.seed.value = s; }
  function setMapSize(s) { if (els.mapSize) els.mapSize.value = String(s); }
  function debug(on) {
    debugOn = on;
    els.debug.classList.toggle('hidden', !on);
  }
  function debugText(t) { if (debugOn) els.debug.textContent = t; }
  function info(on) {
    infoOn = on;
    els.info.classList.toggle('hidden', !on);
  }
  function infoText(t) { if (infoOn) els.info.textContent = t; }
  function toast(t) {
    els.toast.textContent = t;
    els.toast.style.opacity = '1';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.style.opacity = '0'; }, 2800);
  }
  function isVisible() { return menuVisible; }

  // ---------------- миссия «Спасти ребёнка» ----------------

  // подсказка «нажмите E» в центре экрана (text = null — скрыть)
  function prompt(text) {
    if (!text) { els.interactPrompt.classList.add('hidden'); return; }
    els.interactText.textContent = text;
    els.interactPrompt.classList.remove('hidden');
  }
  // панель задания: state = 'active' | 'near' | 'rescued' | 'failed' | 'off'
  function missionSet(state, text, sub) {
    if (!state || state === 'off') { els.missionPanel.classList.add('hidden'); return; }
    els.missionPanel.classList.remove('hidden', 'near', 'done', 'failed');
    if (state === 'near') els.missionPanel.classList.add('near');
    else if (state === 'rescued') els.missionPanel.classList.add('done');
    else if (state === 'failed') els.missionPanel.classList.add('failed');
    els.msText.textContent = text || '';
    els.msSub.textContent = sub || '';
    els.msSub.style.display = sub ? '' : 'none';
  }
  // красная вспышка (промах/трагедия) — переиспользует виньетку урона
  var rfTimer = null;
  function redFlash() {
    els.dmgVignette.classList.add('show');
    if (rfTimer) clearTimeout(rfTimer);
    rfTimer = setTimeout(function () { els.dmgVignette.classList.remove('show'); }, 520);
  }
  function fmtTime(t) {
    t = Math.max(0, Math.floor(t));
    var m = Math.floor(t / 60), s = t % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  // экран итога миссии: ok=true — спасён, false — провалена
  function showMissionEnd(ok, info) {
    info = info || {};
    menuVisible = true;
    els.overlay.classList.remove('hidden');
    els.progressWrap.classList.add('hidden');
    els.menuBody.classList.add('hidden');
    els.deathBody.classList.add('hidden');
    els.missionBody.classList.remove('hidden');
    els.title.textContent = ok ? 'РЕБЁНОК СПАСЁН' : 'МИССИЯ ПРОВАЛЕНА';
    els.title.className = ok ? 'win' : 'fail';
    els.missionText.textContent = ok
      ? 'Вы нашли ребёнка в руинах и вывели его в безопасное место. Он крепко прижимает плюшевого мишку и улыбается — теперь всё будет хорошо.'
      : 'Ребёнок пострадал от вашего выстрела. В следующий раз убедитесь, что перед вами не беззащитный малыш в жёлтом плаще.';
    els.missionKills.textContent = info.kills !== undefined ? info.kills : 0;
    els.missionTime.textContent = fmtTime(info.time || 0);
    els.missionSeed.textContent = info.seed !== undefined ? String(info.seed) : '—';
    els.btnMissionContinue.classList.toggle('hidden', !ok);
    els.btnMissionRetry.classList.toggle('hidden', ok);
    els.btnMissionNew.classList.remove('hidden');
    els.missionHint.textContent = ok
      ? 'Можно продолжить зачистку города или начать новый мир. Ребёнок в безопасности.'
      : '«Попробовать снова» перезапустит тот же мир (тот же seed) — ребёнок будет на том же месте. «Новый мир» создаст другую карту.';
    els.combatHud.classList.add('hidden');
    els.cross.classList.add('hidden');
    prompt(null);
    missionSet('off');
    hideBriefing();
  }

  // ---------------- особые режимы (панель F5) ----------------

  // галочка «ТЕСТ ИГРЫ» в стартовом меню (включает неуязвимость и компас заложника)
  function gameTest(on) {
    on = !!on;
    if (els.gameTest) els.gameTest.checked = on;
    if (els.gameTestRow) els.gameTestRow.classList.toggle('on', on);
  }
  // показать/скрыть панель переключателей (F5)
  function cheatPanel(on) {
    els.cheatPanel.classList.toggle('hidden', !on);
  }
  // состояние переключателя: name = 'invuln' | 'detector'
  function cheatState(name, on) {
    on = !!on;
    if (name === 'invuln') {
      els.cpInvuln.classList.toggle('on', on);
      els.cpInvulnState.textContent = on ? 'ВКЛ' : 'выкл';
    } else {
      els.cpDetector.classList.toggle('on', on);
      els.cpDetectorState.textContent = on ? 'ВКЛ' : 'выкл';
    }
  }

  // компас-детектор цели (F7): on — показать/скрыть; update — обновить
  // yawDeg (курс взгляда, поворот розы), relDeg (угол на цель от взгляда,
  // по часовой), dist (м), near (ребёнок в радиусе действия E)
  function detector(on) {
    els.compass.classList.toggle('hidden', !on);
  }
  function detectorUpdate(yawDeg, relDeg, dist, near) {
    els.tcDial.style.transform = 'rotate(' + yawDeg.toFixed(1) + 'deg)';
    els.tcNeedle.style.transform = 'rotate(' + relDeg.toFixed(1) + 'deg)';
    els.tcDist.textContent = Math.max(0, Math.round(dist)) + ' м';
    els.compass.classList.toggle('near', !!near);
  }

  // ---------------- брифинг штаба в начале игры ----------------

  function hideBriefing() {
    if (brShowTimer) { clearTimeout(brShowTimer); brShowTimer = null; }
    if (brFadeTimer) { clearTimeout(brFadeTimer); brFadeTimer = null; }
    els.briefing.classList.add('hidden');
    els.briefing.classList.remove('show', 'fade');
  }
  // инфопанель «загорается» (мерцание) и через ms гаснет
  function showBriefing(ms) {
    hideBriefing();
    els.briefing.classList.remove('hidden');
    void els.briefing.offsetWidth; // reflow для перезапуска анимации загорания
    els.briefing.classList.add('show');
    var hold = (ms === undefined ? 14000 : ms);
    brShowTimer = setTimeout(function () {
      brShowTimer = null;
      els.briefing.classList.remove('show');
      els.briefing.classList.add('fade');
      brFadeTimer = setTimeout(function () {
        brFadeTimer = null;
        els.briefing.classList.add('hidden');
        els.briefing.classList.remove('fade');
      }, 1200);
    }, hold);
  }

  // ---------------- боевой HUD ----------------

  function setHealth(cur, max) {
    var pct = Math.max(0, Math.min(100, (cur / max) * 100));
    els.hpFill.style.width = pct + '%';
    els.hpNum.textContent = Math.ceil(cur);
    els.hpFill.classList.toggle('low', pct <= 25);
    els.hpFill.classList.toggle('mid', pct > 25 && pct <= 55);
  }
  function setAmmo(n) {
    els.ammoNum.textContent = (n === null || n === undefined) ? '—' : n;
    els.ammoNum.classList.toggle('empty', n === 0);
  }
  function setWeapon(name) { els.weaponName.textContent = name.toUpperCase(); }
  function setStats(kills, alive) {
    els.stKills.textContent = 'Убито: ' + kills;
    els.stEnemies.textContent = 'Врагов: ' + alive;
  }
  function hitmarker(kill) {
    els.hitmarker.classList.remove('show', 'kill');
    void els.hitmarker.offsetWidth; // reflow для рестарта анимации
    els.hitmarker.classList.add('show');
    if (kill) els.hitmarker.classList.add('kill');
    if (hmTimer) clearTimeout(hmTimer);
    hmTimer = setTimeout(function () { els.hitmarker.classList.remove('show', 'kill'); }, 220);
  }
  function damageFlash(relDeg) {
    els.dmgVignette.classList.add('show');
    els.dmgDir.style.transform = 'translate(-50%,-50%) rotate(' + relDeg + 'deg)';
    els.dmgDir.classList.add('show');
    if (dmgTimer) clearTimeout(dmgTimer);
    dmgTimer = setTimeout(function () {
      els.dmgVignette.classList.remove('show');
      els.dmgDir.classList.remove('show');
    }, 700);
  }
  function killFeed(text) {
    var item = document.createElement('div');
    item.className = 'kfItem';
    item.textContent = text;
    els.killfeed.appendChild(item);
    while (els.killfeed.children.length > 4) els.killfeed.removeChild(els.killfeed.firstChild);
    setTimeout(function () {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, 3600);
  }

  return {
    init: init, showProgress: showProgress, progress: progress,
    showMenu: showMenu, showDeath: showDeath, hideMenu: hideMenu, setSeed: setSeed,
    setMapSize: setMapSize,
    debug: debug, debugText: debugText, info: info, infoText: infoText,
    toast: toast, isVisible: isVisible,
    setHealth: setHealth, setAmmo: setAmmo, setWeapon: setWeapon,
    setStats: setStats, hitmarker: hitmarker, damageFlash: damageFlash,
    killFeed: killFeed, setVolumes: setVolumes,
    prompt: prompt, missionSet: missionSet, redFlash: redFlash,
    showMissionEnd: showMissionEnd,
    cheatPanel: cheatPanel, cheatState: cheatState, gameTest: gameTest,
    detector: detector, detectorUpdate: detectorUpdate,
    showBriefing: showBriefing, hideBriefing: hideBriefing
  };
})();
