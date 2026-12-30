// ============================================================
//  HUD: экран загрузки с прогрессом, меню старт/пауза с полем
//  seed, прицел, debug-панель (F3), инфо-панель (F4), тосты + БОЕВОЙ HUD:
//  здоровье, оружие/патроны, счёт убийств, хитмаркер, виньетка
//  урона с направлением на стрелка, лента убийств, экран смерти.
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
      btnMissionNew: $('btnMissionNew')
    };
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
    showMissionEnd: showMissionEnd
  };
})();
