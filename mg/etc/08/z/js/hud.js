// ============================================================
//  HUD: экран загрузки с прогрессом, меню старт/пауза с полем
//  seed, прицел, debug-панель (F3), инфо-панель (F4), тосты + БОЕВОЙ HUD:
//  здоровье, оружие/патроны, счёт убийств, хитмаркер, виньетка
//  урона с направлением на стрелка, лента убийств, экран смерти.
//  Особые режимы (F5): неуязвимость, компас-детектор цели (F7).
//  Инфопанели (класс .infoPanel, брифинг штаба) не гаснут сами по таймеру —
//  их закрывает игрок клавишей SPACE (HUD.dismissInfo).
//  Компас (#targetCompass) всегда указывает на текущий активный артефакт
//  маршрута (кукла → мишка → мячик → девочка); F7 — резервный режим без
//  маршрута (стрелка напрямую к девочке).
// ============================================================
window.HUD = (function () {
  var els = {};
  var hooks = {};
  var menuVisible = true;
  var menuMode = null;       // 'start' | 'pause' | null (идёт игра / смерть / итог)
  var continueAvail = false; // есть сохранённая игра — «ПРОДОЛЖИТЬ» активна
  var newConfirmOpen = false; // открыто подтверждение «НОВАЯ ИГРА» (перезапись сейва)
  var debugOn = false;
  var infoOn = false;
  var toastTimer = null;
  var hmTimer = null;
  var dmgTimer = null;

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
      mainBtns: $('mainBtns'),
      newGame: $('btnNewGame'),
      cont: $('btnContinue'),
      newConfirm: $('newGameConfirm'),
      newConfirmYes: $('btnNewConfirmYes'),
      newConfirmNo: $('btnNewConfirmNo'),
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
      difficulty: $('difficultySelect'),
      controlsBody: $('controlsBody'),
      aboutBody: $('aboutBody'),
      btnControls: $('btnControls'),
      btnAbout: $('btnAbout'),
      btnControlsBack: $('btnControlsBack'),
      btnAboutBack: $('btnAboutBack')
    };
    els.btnControls.addEventListener('click', function () { setInfoScreen('controls'); });
    els.btnAbout.addEventListener('click', function () { setInfoScreen('about'); });
    els.btnControlsBack.addEventListener('click', function () { infoBack(); });
    els.btnAboutBack.addEventListener('click', function () { infoBack(); });
    window.addEventListener('keydown', function (e) {
      if (e.code === 'F1') {
        if (toggleControls()) e.preventDefault();
      } else if (e.code === 'Escape') {
        if (newConfirmOpen) { resetNewConfirm(); e.preventDefault(); }
        else if (infoBack()) e.preventDefault();
      }
    });
    els.cpInvuln.addEventListener('click', function () { if (hooks.onInvulnToggle) hooks.onInvulnToggle(); });
    els.cpDetector.addEventListener('click', function () { if (hooks.onDetectorToggle) hooks.onDetectorToggle(); });
    if (els.difficulty) {
      els.difficulty.addEventListener('change', function () {
        var v = parseInt(els.difficulty.value, 10);
        if (!isNaN(v) && hooks.onDifficulty) hooks.onDifficulty(v);
      });
    }
    els.newGame.addEventListener('click', function () {
      if (newConfirmOpen) return;
      if (continueAvail) { openNewConfirm(); return; }
      if (hooks.onNewGame) hooks.onNewGame();
    });
    els.cont.addEventListener('click', function () {
      if (!continueAvail) return;
      if (hooks.onContinue) hooks.onContinue();
    });
    els.newConfirmYes.addEventListener('click', function () {
      resetNewConfirm();
      if (hooks.onNewGame) hooks.onNewGame();
    });
    els.newConfirmNo.addEventListener('click', function () { resetNewConfirm(); });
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

  // ---------------- подэкраны меню: «УПРАВЛЕНИЕ» (F1) и «ОПИСАНИЕ ИГРЫ» ----------------
  // Главное меню компактное; список управления и описание игры вынесены в
  // отдельные подэкраны. Кнопка «F1 УПРАВЛЕНИЕ» (или клавиша F1) открывает
  // список управления, «ОПИСАНИЕ ИГРЫ» — текст-описание. Назад — кнопка
  // «← НАЗАД», F1 (переключает) или ESC. При показе любого экрана (меню,
  // загрузка, смерть, итог) подэкраны сбрасываются в главное меню.
  var infoScreen = null;

  function resetInfoScreens() {
    infoScreen = null;
    if (els.controlsBody) els.controlsBody.classList.add('hidden');
    if (els.aboutBody) els.aboutBody.classList.add('hidden');
    var panel = els.overlay.querySelector('.panel');
    if (panel) panel.classList.remove('aboutWide');
  }
  // name = null — главное меню; 'controls' | 'about' — подэкран
  function setInfoScreen(name) {
    infoScreen = name || null;
    els.menuBody.classList.toggle('hidden', !!infoScreen);
    els.controlsBody.classList.toggle('hidden', infoScreen !== 'controls');
    els.aboutBody.classList.toggle('hidden', infoScreen !== 'about');
    var panel = els.overlay.querySelector('.panel');
    if (panel) {
      // панель «ОПИСАНИЕ ИГРЫ» — 80% ширины экрана
      panel.classList.toggle('aboutWide', infoScreen === 'about');
      panel.scrollTop = 0;
    }
  }
  // «назад» из подэкрана в главное меню; true — если подэкран был открыт
  function infoBack() {
    if (!infoScreen) return false;
    setInfoScreen(null);
    return true;
  }
  // F1: открыть «УПРАВЛЕНИЕ» из главного меню или переключить/закрыть подэкран;
  // работает только пока видно стартовое/паузное меню
  function toggleControls() {
    if (!menuVisible) return false;
    if (!infoScreen && els.menuBody.classList.contains('hidden')) return false;
    setInfoScreen(infoScreen === 'controls' ? null : 'controls');
    return true;
  }

  // ---------------- «НОВАЯ ИГРА» / «ПРОДОЛЖИТЬ» ----------------
  // Если сохранение есть (continueAvail), «НОВАЯ ИГРА» сначала спрашивает
  // подтверждение перезаписи; иначе стартует сразу.
  function resetNewConfirm() {
    newConfirmOpen = false;
    if (els.newConfirm) els.newConfirm.classList.add('hidden');
    if (els.mainBtns) els.mainBtns.classList.remove('hidden');
  }
  function openNewConfirm() {
    newConfirmOpen = true;
    setInfoScreen(null);
    if (els.newConfirm) els.newConfirm.classList.remove('hidden');
    if (els.mainBtns) els.mainBtns.classList.add('hidden');
  }
  // доступность «ПРОДОЛЖИТЬ» (есть ли сохранение); title — подсказка кнопки
  function setContinueAvailable(on, title) {
    continueAvail = !!on;
    if (!els.cont) return;
    els.cont.disabled = !continueAvail;
    els.cont.title = title || (continueAvail ? 'Продолжить сохранённую игру' : 'Нет сохранённой игры');
    if (!continueAvail) resetNewConfirm();
  }
  function getMenuMode() { return menuMode; }
  function getSeedInput() { return els.seed ? els.seed.value : ''; }

  function showProgress() {
    menuVisible = true;
    menuMode = null;
    resetNewConfirm();
    els.overlay.classList.remove('hidden');
    els.progressWrap.classList.remove('hidden');
    els.menuBody.classList.add('hidden');
    els.deathBody.classList.add('hidden');
    els.missionBody.classList.add('hidden');
    resetInfoScreens();
    els.title.className = '';
    els.title.textContent = 'ГОРОД РУИН';
    els.combatHud.classList.add('hidden');
    els.cross.classList.add('hidden');
    prompt(null);
    missionSet('off');
    hideInfoPanels();
  }
  function progress(label, f) {
    els.progressLabel.textContent = label + '… ' + Math.round(f * 100) + '%';
    els.progressFill.style.width = (f * 100).toFixed(1) + '%';
  }
  function showMenu(mode) {
    menuVisible = true;
    menuMode = mode === 'pause' ? 'pause' : 'start';
    resetNewConfirm();
    els.overlay.classList.remove('hidden');
    els.progressWrap.classList.add('hidden');
    els.deathBody.classList.add('hidden');
    els.missionBody.classList.add('hidden');
    els.menuBody.classList.remove('hidden');
    resetInfoScreens();
    els.title.className = '';
    els.title.textContent = mode === 'pause' ? 'ПАУЗА' : 'ГОРОД РУИН';
    els.combatHud.classList.add('hidden');
    els.cross.classList.add('hidden');
    prompt(null);
    hideInfoPanels();
  }
  function showDeath(player) {
    menuVisible = true;
    menuMode = null;
    resetNewConfirm();
    els.overlay.classList.remove('hidden');
    els.progressWrap.classList.add('hidden');
    els.menuBody.classList.add('hidden');
    els.missionBody.classList.add('hidden');
    els.deathBody.classList.remove('hidden');
    resetInfoScreens();
    els.title.className = '';
    els.title.textContent = 'ВЫ ПОГИБЛИ';
    els.deathKills.textContent = player ? player.kills : 0;
    els.deathSeed.textContent = els.seed.value;
    els.combatHud.classList.add('hidden');
    els.cross.classList.add('hidden');
    prompt(null);
    missionSet('off');
    hideInfoPanels();
  }
  function hideMenu() {
    menuVisible = false;
    menuMode = null;
    resetNewConfirm();
    resetInfoScreens();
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
    menuMode = null;
    resetNewConfirm();
    els.overlay.classList.remove('hidden');
    els.progressWrap.classList.add('hidden');
    els.menuBody.classList.add('hidden');
    els.deathBody.classList.add('hidden');
    els.missionBody.classList.remove('hidden');
    resetInfoScreens();
    els.title.textContent = ok ? 'ДЕВОЧКА СПАСЕНА' : 'МИССИЯ ПРОВАЛЕНА';
    els.title.className = ok ? 'win' : 'fail';
    els.missionText.textContent = ok
      ? 'Вы прошли по следу из игрушек — кукла, плюшевый мишка, детский мячик — нашли девочку в руинах и вывели её в безопасное место. Она крепко прижимает плюшевого мишку и улыбается — теперь всё будет хорошо.'
      : 'Девочка пострадала от вашего выстрела. В следующий раз убедитесь, что перед вами не беззащитная малышка в жёлтом плаще.';
    els.missionKills.textContent = info.kills !== undefined ? info.kills : 0;
    els.missionTime.textContent = fmtTime(info.time || 0);
    els.missionSeed.textContent = info.seed !== undefined ? String(info.seed) : '—';
    els.btnMissionContinue.classList.toggle('hidden', !ok);
    els.btnMissionRetry.classList.toggle('hidden', ok);
    els.btnMissionNew.classList.remove('hidden');
    els.missionHint.textContent = ok
      ? 'Можно продолжить зачистку города или начать новый мир. Девочка в безопасности.'
      : '«Попробовать снова» перезапустит тот же мир (тот же seed) — девочка и игрушки-чекпоинты будут на тех же местах. «Новый мир» создаст другую карту.';
    els.combatHud.classList.add('hidden');
    els.cross.classList.add('hidden');
    prompt(null);
    missionSet('off');
    hideInfoPanels();
  }

  // ---------------- особые режимы (панель F5) ----------------

  // выбор уровня сложности в главном меню (0 тест · 1 лёгкий · 2 средний ·
  // 3 высокий · 4 трудный) — только отображение текущего значения
  function setDifficulty(idx) {
    if (els.difficulty) els.difficulty.value = String(idx);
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

  // ---------------- инфопанели (универсальное правило) ----------------
  // Любая инфопанель (класс .infoPanel, например брифинг штаба) НЕ
  // закрывается сама по таймеру: она держится на экране, пока игрок не
  // нажмёт SPACE (HUD.dismissInfo) или не откроется экран меню/итога.
  // Показ — мерцание «загорания» (show → brOn), закрытие — плавное
  // гашение (fade → brOff, затем hidden).

  function infoPanels() { return document.querySelectorAll('.infoPanel'); }
  function hideInfoPanel(el) {
    if (!el) return;
    if (el._infoTimer) { clearTimeout(el._infoTimer); el._infoTimer = null; }
    el.classList.add('hidden');
    el.classList.remove('show', 'fade');
  }
  function hideInfoPanels() {
    var list = infoPanels();
    for (var i = 0; i < list.length; i++) hideInfoPanel(list[i]);
  }
  function showInfoPanel(el) {
    if (!el) return;
    hideInfoPanel(el);
    el.classList.remove('hidden');
    void el.offsetWidth; // reflow для перезапуска анимации загорания
    el.classList.add('show');
  }
  // плавно погасить панель; true — если она была видна и начала гаснуть
  function fadeInfoPanel(el) {
    if (!el || el.classList.contains('hidden') || el.classList.contains('fade')) return false;
    if (el._infoTimer) { clearTimeout(el._infoTimer); el._infoTimer = null; }
    el.classList.remove('show');
    el.classList.add('fade');
    el._infoTimer = setTimeout(function () {
      el._infoTimer = null;
      el.classList.add('hidden');
      el.classList.remove('fade');
    }, 600);
    return true;
  }
  // SPACE: убрать верхнюю видимую инфопанель; true — если что-то закрыли
  function dismissInfo() {
    var list = infoPanels();
    for (var i = list.length - 1; i >= 0; i--) {
      if (fadeInfoPanel(list[i])) return true;
    }
    return false;
  }
  function hideBriefing() { hideInfoPanel(els.briefing); }
  function showBriefing() { showInfoPanel(els.briefing); }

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
    cheatPanel: cheatPanel, cheatState: cheatState, setDifficulty: setDifficulty,
    detector: detector, detectorUpdate: detectorUpdate,
    showBriefing: showBriefing, hideBriefing: hideBriefing,
    showInfoPanel: showInfoPanel, hideInfoPanel: hideInfoPanel,
    hideInfoPanels: hideInfoPanels, dismissInfo: dismissInfo,
    toggleControls: toggleControls, infoBack: infoBack,
    setContinueAvailable: setContinueAvailable, getMenuMode: getMenuMode,
    getSeedInput: getSeedInput, resetNewConfirm: resetNewConfirm
  };
})();
