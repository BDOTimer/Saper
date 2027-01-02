// ============================================================
//  Точка входа: рендерер, сцена, игровой цикл, pointer lock,
//  перегенерация мира (R / меню), debug-панель (F3), инфо-панель (F4),
//  LOD-culling травы.
//  Боевой цикл: Combat (лучи/VFX) + EnemyManager (ИИ врагов).
//  Миссия «Спасти девочку»: маршрут из 4 чекпоинтов — RouteMission
//  (CP1 кукла → CP2 плюшевый медведь → CP3 детский мячик → CP4 девочка;
//  игрушки подбираются клавишей E, компас показывает координаты
//  следующего чекпоинта) + ChildMission (клавиша E — спасти, попадание
//  по девочке — провал).
//  Особые режимы (панель F5): неуязвимость (F6), детектор цели —
//  компас-стрелка напрямую на заложницу (F7). Уровни сложности (выбор в
//  главном меню, 0 тест · 1 лёгкий · 2 средний · 3 высокий · 4 трудный)
//  задают множители урона врагов, шанса аптечек и числа врагов.
//  Инфопанели (брифинг штаба в начале игры) не закрываются сами — их
//  снимает SPACE (HUD.dismissInfo).
//  Сохранение игры (localStorage, ключ cb.save): главное меню предлагает
//  «НОВАЯ ИГРА» и «ПРОДОЛЖИТЬ». Прогресс (игрок, убитые враги, пикапы,
//  маршрут игрушек, девочка) автосохраняется раз в секунду и на уходе со
//  страницы; «ПРОДОЛЖИТЬ» восстанавливает последнюю живую сессию.
// ============================================================
(function () {
  var T = window.THREE, CFG = window.CFG;
  var app = document.getElementById('app');
  var renderer, scene, camera, clock;
  var world = null, player = null, child = null, route = null;
  var combat = null, enemies = null;
  var debugOn = false;
  var infoOn = false, infoT = 0;
  var cheatInvuln = false, cheatDetector = false, cheatOpen = false;
  var briefingPending = false;
  var controlsOnPause = false; // F1 в игре: пауза откроется сразу с подэкраном «УПРАВЛЕНИЕ»
  // ---------- сохранение / продолжение игры ----------
  var SAVE_KEY = 'cb.save';
  var savedInfo = null;         // валидное сохранение из localStorage (есть что продолжать)
  var live = false;             // текущий мир — активная сессия (идёт автосохранение)
  var restoredFromSave = false; // в текущем мире восстановлен прогресс из сохранения
  var lastSaveStr = null;       // последняя записанная строка (без savedAt)
  var saveT = 0;                // таймер автосохранения, с
  var continueBlocked = false;  // смена сложности блокирует «ПРОДОЛЖИТЬ» до новой игры/загрузки
  var worldFresh = false;       // мир — свежее превью (не играли после сборки)
  var frames = 0, fps = 0, fpsT = 0, fpsCnt = 0, statT = 0;
  var lastCalls = 0, lastTris = 0;
  window.__CHEATS = { invuln: false, detector: false, panel: false, test: false, difficulty: CFG.difficulty.current };

  var params = new URLSearchParams(location.search);
  var seed = (parseInt(params.get('seed'), 10) || CFG.seed) >>> 0;

  function initRenderer() {
    renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    window.__R = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CFG.quality.pixelRatioCap));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = CFG.quality.shadows;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = CFG.light.exposure;
    app.appendChild(renderer.domElement);
  }

  function initScene() {
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(CFG.player.fov, window.innerWidth / window.innerHeight, 0.1, 900);
    camera.position.set(CFG.spawn.x, 30, CFG.spawn.z + 40);
    scene.add(camera);
  }

  async function buildWorld(s, opts) {
    opts = opts || {};
    if (route) { route.dispose(); route = null; window.__ROUTE = null; }
    if (child) { child.dispose(); child = null; window.__CHILD = null; }
    if (world) { world.dispose(); world = null; }
    if (enemies) { enemies.dispose(); enemies = null; }
    if (combat) { combat.dispose(); combat = null; }
    window.HUD.showProgress();
    await new Promise(function (r) { requestAnimationFrame(r); });
    try {
      world = await window.Generator.build(s, scene, function (label, f) {
        window.HUD.progress(label, f);
      });
    } catch (e) {
      window.HUD.toast('Ошибка генерации: ' + e.message);
      console.error(e);
      live = false;
      window.HUD.showMenu('start');
      return;
    }
    if (!player) {
      player = new window.Player({
        camera: camera, dom: renderer.domElement, CFG: CFG,
        getWorld: function () { return world; }
      });
    }
    player.invulnerable = cheatInvuln; // режимы F5 сохраняются между мирами

    // ---------- боевые системы ----------
    combat = new window.Combat(world, scene);
    enemies = new window.EnemyManager(world, combat, player, scene);
    combat.bind(player, enemies);
    player.bind({ combat: combat, enemies: enemies });
    window.__C = combat;
    window.__E = enemies;
    try {
      await enemies.spawnAll(function (f) {
        window.HUD.progress('Расстановка врагов за укрытиями', f);
      });
    } catch (e) {
      console.error(e);
      window.HUD.toast('Ошибка спавна врагов: ' + e.message);
    }

    // ---------- миссия «Спасти девочку» ----------
    try {
      if (window.ChildMission) {
        child = new window.ChildMission(world, combat, player, scene, enemies);
        window.__CHILD = child;
        // охрана заложницы — 4 врага кольцом вокруг девочки (до привязки combat)
        try {
          enemies.spawnChildGuards(child);
        } catch (e3) {
          console.error(e3);
          window.HUD.toast('Ошибка охраны девочки: ' + e3.message);
        }
        // маршрут из 4 чекпоинтов: кукла → плюшевый мишка → мячик → девочка
        try {
          if (window.RouteMission && !(CFG.mission.route && CFG.mission.route.enabled === false)) {
            route = new window.RouteMission(world, combat, player, scene, child);
            window.__ROUTE = route;
          }
        } catch (e4) {
          console.error(e4);
          window.HUD.toast('Ошибка маршрута: ' + e4.message);
        }
        combat.bind(player, enemies, child);
      }
    } catch (e) {
      console.error(e);
      window.HUD.toast('Ошибка миссии: ' + e.message);
    }

    window.__W = world;
    window.__P = player;
    player.reset();
    // стабильные id врагов (порядок спавна детерминирован) — для сохранения
    for (var si = 0; si < enemies.list.length; si++) enemies.list[si]._sid = si;
    var restore = opts.restore || null;
    worldFresh = !restore;
    if (restore) applySnapshot(restore);
    window.HUD.setSeed(s);
    window.HUD.setMapSize(CFG.map.size);
    window.HUD.setDifficulty(CFG.difficulty.current);
    saveT = 0;
    lastSaveStr = null;
    var startMode = opts.start || null;
    if (startMode === 'new') {
      // старт новой игры сразу после пересборки мира
      live = true;
      restoredFromSave = false;
      briefingPending = true;
      writeSave(true);
      startPlaying(true);
    } else if (startMode === 'continue') {
      // старт продолжения сразу после пересборки мира
      live = true;
      restoredFromSave = true;
      briefingPending = false;
      writeSave(true);
      startPlaying(false);
    } else {
      // обычная генерация: старт-меню (превью); восстановленный сейв —
      // живая сессия, «ПРОДОЛЖИТЬ» вернёт в неё без пересборки
      live = !!restore;
      restoredFromSave = !!restore;
      briefingPending = !restore;
      window.HUD.showMenu('start');
      refreshContinueButton();
      window.HUD.toast((restore ? 'Сохранённая игра готова' : 'Мир сгенерирован') +
        ' · врагов: ' + enemies.list.length + ' · seed ' + s);
    }
  }

  function regen(s) {
    seed = (s >>> 0) || window.RNG.randomSeed();
    live = false;
    restoredFromSave = false;
    saveT = 0;
    buildWorld(seed);
  }

  // ============================================================
  //  СОХРАНЕНИЕ / ПРОДОЛЖЕНИЕ ИГРЫ (localStorage, ключ cb.save)
  // ============================================================
  function readSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || o.v !== 1 || !o.player || !isFinite(o.seed)) return null;
      return o;
    } catch (e) { return null; }
  }
  function saveTitle(s) {
    if (!s) return 'Нет сохранённой игры';
    var lv = (CFG.difficulty && CFG.difficulty.levels) ? CFG.difficulty.levels[s.difficulty | 0] : null;
    var st = s.route ? Math.min(s.route.stage | 0, 3) : 0;
    return 'Продолжить: seed ' + s.seed + ' · карта ' + s.mapSize + ' м' +
      (lv ? ' · сложность «' + lv.name + '»' : '') +
      (s.route ? ' · игрушек найдено ' + st + '/3' : '');
  }
  var DIFF_LOCK_TITLE = 'Сложность изменена — начните новую игру';
  function refreshContinueButton() {
    if (!window.HUD) return;
    if (savedInfo && continueBlocked) window.HUD.setContinueAvailable(false, DIFF_LOCK_TITLE);
    else if (savedInfo) window.HUD.setContinueAvailable(true, saveTitle(savedInfo));
    else window.HUD.setContinueAvailable(false);
  }
  function collectSave() {
    var ammo = {};
    for (var i = 0; i < player.slots.length; i++) {
      var key = player.slots[i];
      if (key === 'knife') continue;
      var w = player.weapons[key];
      if (w) ammo[key] = Math.max(0, w.ammo | 0);
    }
    var dead = [];
    if (enemies.deadSids) {
      for (var sid in enemies.deadSids) if (enemies.deadSids[sid]) dead.push(sid | 0);
    }
    var pk = [];
    for (var j = 0; j < enemies.pickups.length; j++) {
      var p = enemies.pickups[j];
      var pm = p.mesh ? p.mesh.position : null;
      if (!pm) continue;
      pk.push({ k: p.kind, x: +pm.x.toFixed(2), z: +pm.z.toFixed(2), y: +(p.baseY - 0.12).toFixed(3) });
    }
    return {
      v: 1,
      seed: world.seed,
      mapSize: CFG.map.size,
      difficulty: CFG.difficulty.current,
      cheats: { invuln: cheatInvuln, detector: cheatDetector },
      player: {
        x: +player.pos.x.toFixed(3), y: +player.pos.y.toFixed(3), z: +player.pos.z.toFixed(3),
        yaw: +player.yaw.toFixed(4), pitch: +player.pitch.toFixed(4),
        health: +player.health.toFixed(3), kills: player.kills | 0,
        weapon: player.mode, ammo: ammo, regenT: +(player._regenT || 0).toFixed(3)
      },
      route: route ? { stage: route.stage | 0, time: +(route.time || 0).toFixed(2) } : null,
      child: child ? {
        state: child.state, hidden: !!child.hidden,
        missionTime: +(child.missionTime || 0).toFixed(2),
        doneTime: +(child.doneTime || 0).toFixed(2)
      } : null,
      enemies: { kills: enemies.kills | 0, dead: dead },
      pickups: pk
    };
  }
  // Автосохранение: только живая сессия, только живой игрок и не после
  // провала миссии (тогда остаётся последний живой сейв).
  function writeSave(force) {
    if (!live || !world || !player || !enemies) return false;
    if (!player.alive) return false;
    if (child && child.state === 'failed') return false;
    try {
      var data = collectSave();
      var body = JSON.stringify(data);
      if (!force && body === lastSaveStr) return true;
      data.savedAt = Date.now();
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      lastSaveStr = body;
      savedInfo = data;
      continueBlocked = false; // записана сессия с текущей сложностью
      refreshContinueButton();
      return true;
    } catch (e) {
      return false;
    }
  }
  function clearSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    savedInfo = null;
    lastSaveStr = null;
    continueBlocked = false;
    refreshContinueButton();
  }

  // Восстановление состояния мира из снимка (после buildWorld: враги уже
  // расставлены и получили _sid, player.reset() выполнен).
  function applySnapshot(S) {
    if (!S || !world || !player || !enemies) return false;
    try {
      var i, k;
      // ----- враги: убитые тихо убираются (без засчитывания убийства и дропа)
      var dead = (S.enemies && S.enemies.dead) || [];
      var deadSet = {};
      for (i = 0; i < dead.length; i++) deadSet[dead[i] | 0] = true;
      for (i = enemies.list.length - 1; i >= 0; i--) {
        k = enemies.list[i];
        if (k._sid !== undefined && deadSet[k._sid]) enemies.removeEnemy(k);
      }
      enemies.deadSids = {};
      for (var ds in deadSet) if (deadSet[ds]) enemies.deadSids[ds | 0] = true;
      enemies.kills = (S.enemies && S.enemies.kills) | 0;
      // ----- пикапы (ящики патронов / аптечки) на своих местах
      if (S.pickups && S.pickups.length) {
        for (i = 0; i < S.pickups.length; i++) {
          var p = S.pickups[i];
          if (!p || !isFinite(p.x) || !isFinite(p.z)) continue;
          enemies.spawnPickup(p.k === 'medkit' ? 'medkit' : 'ammo', +p.x, +p.z, isFinite(p.y) ? +p.y : undefined);
        }
      }
      // ----- маршрут игрушек и девочка
      if (route && child && S.child && S.route) {
        var total = route.items.length;
        var st = Math.max(0, Math.min(total, (S.route.stage | 0)));
        for (i = 0; i < total; i++) {
          var it = route.items[i];
          if (i < st) { it.taken = true; it.root.visible = false; it.beacon.group.visible = false; }
        }
        route.stage = st;
        route.time = isFinite(S.route.time) ? +S.route.time : 0;
        route._hudKey = '';
        route._promptKey = '';
        child.missionTime = isFinite(S.child.missionTime) ? +S.child.missionTime : 0;
        child.doneTime = isFinite(S.child.doneTime) ? +S.child.doneTime : 0;
        child._hudKey = '';
        child._promptKey = '';
        var showChild = st >= total && S.child.state === 'active';
        child.hudSuppress = !showChild;
        if (child.setSuppressed) child.setSuppressed(!showChild);
        else if (child.root) child.root.visible = !showChild;
        if (S.child.state === 'rescued') {
          child.state = 'rescued';
          child.continueAfterWin(); // девочка в безопасности: скрыта, миссия закрыта
        } else {
          child.state = 'active';
        }
        route._syncVisibility();
      } else if (child && S.child) {
        child.missionTime = isFinite(S.child.missionTime) ? +S.child.missionTime : 0;
        child.doneTime = isFinite(S.child.doneTime) ? +S.child.doneTime : 0;
        child.state = S.child.state === 'rescued' ? 'rescued' : 'active';
        if (S.child.state === 'rescued' || S.child.hidden) child.continueAfterWin();
        if (route) route._syncVisibility();
      }
      // ----- игрок
      var P = S.player;
      if (P) {
        if (isFinite(P.x) && isFinite(P.z)) {
          var py = isFinite(P.y) ? +P.y : world.heightAt(+P.x, +P.z);
          player.pos.set(+P.x, py, +P.z);
        }
        player.vel.set(0, 0, 0);
        if (isFinite(P.yaw)) player.yaw = +P.yaw;
        if (isFinite(P.pitch)) player.pitch = +P.pitch;
        player._camY = player.pos.y;
        player._wasGrounded = false;
        var hp = isFinite(P.health) ? +P.health : player.maxHealth;
        player.health = Math.max(1, Math.min(player.maxHealth, hp));
        player.alive = true;
        player.kills = P.kills | 0;
        player.resetWeapons(); // сброс cd/флагов стрельбы; патроны восстановим следом
        if (P.ammo) {
          for (var ak in P.ammo) {
            var w = player.weapons[ak];
            if (w && ak !== 'knife' && isFinite(P.ammo[ak])) w.ammo = Math.max(0, P.ammo[ak] | 0);
          }
        }
        player._regenT = isFinite(P.regenT) ? +P.regenT : 0;
        var wm = (P.weapon && player.weapons[P.weapon]) ? P.weapon : 'rifle';
        player.switchWeapon(wm, true);
        window.HUD.setHealth(player.health, player.maxHealth);
        window.HUD.setStats(player.kills, enemies.aliveCount());
      }
      return true;
    } catch (e) {
      console.error('applySnapshot', e);
      return false;
    }
  }

  // Отладочный доступ к сохранению для автотестов
  window.__SAVE = {
    read: readSave,
    write: function (force) { return writeSave(!!force); },
    clear: clearSave,
    info: function () {
      return {
        live: live, restored: restoredFromSave, saveT: saveT, savedInfo: !!savedInfo,
        blocked: continueBlocked, fresh: worldFresh,
        alive: !!(player && player.alive), child: child ? child.state : null, hasSave: !!readSave()
      };
    }
  };

  // Начать игру в текущем мире (скрыть меню, захватить мышь, брифинг при старте)
  function startPlaying(withBriefing) {
    worldFresh = false;
    if (window.AudioSys && window.AudioSys.init) window.AudioSys.init();
    if (window.MusicPlayer && window.MusicPlayer.start) window.MusicPlayer.start();
    window.HUD.hideMenu();
    lockPointer();
    if (withBriefing) startBriefing();
  }

  // «НОВАЯ ИГРА»: новая сессия; если в мире восстановлен сейв, сессия уже
  // шла (пауза) или выбран другой seed — мир пересобирается заново.
  function startNewGame() {
    var sv = parseInt(window.HUD.getSeedInput(), 10);
    var wantSeed = isNaN(sv) ? seed : (sv >>> 0);
    var needRebuild = live || restoredFromSave || !world || !worldFresh || wantSeed !== seed;
    if (window.AudioSys && window.AudioSys.init) window.AudioSys.init();
    if (window.MusicPlayer && window.MusicPlayer.start) window.MusicPlayer.start();
    if (needRebuild) {
      clearSave(); // подтверждённая перезапись: старая сессия больше не нужна
      live = false;
      restoredFromSave = false;
      seed = wantSeed;
      buildWorld(seed, { start: 'new' });
    } else {
      // мир уже свежий (превью в старт-меню) — стартуем без пересборки
      clearSave();
      live = true;
      restoredFromSave = false;
      briefingPending = true;
      writeSave(true);
      startPlaying(true);
    }
  }

  // «ПРОДОЛЖИТЬ»: вернуться в идущую сессию (пауза/старт после загрузки)
  // или загрузить сохранение из localStorage (если мир — превью/пересобран).
  function startContinue() {
    if (!savedInfo || continueBlocked) return;
    if (window.AudioSys && window.AudioSys.init) window.AudioSys.init();
    if (window.MusicPlayer && window.MusicPlayer.start) window.MusicPlayer.start();
    if (live && world && player && player.alive) {
      startPlaying(false);
      return;
    }
    var S = readSave();
    if (!S) {
      savedInfo = null;
      refreshContinueButton();
      window.HUD.toast('Сохранение не найдено');
      return;
    }
    var curSeed = seed >>> 0;
    var curMap = CFG.map.size;
    var curDiff = CFG.difficulty.current;
    var ms = parseInt(S.mapSize, 10);
    var sizeOk = (ms === 256 || ms === 512 || ms === 1024 || ms === 2048);
    var wantMap = sizeOk ? ms : curMap;
    var same = world && player && !live && !restoredFromSave && worldFresh &&
      curSeed === (S.seed >>> 0) && curMap === wantMap && curDiff === (S.difficulty | 0);
    if (!same) {
      CFG.map.size = wantMap;
      applyDifficulty(S.difficulty | 0, true);
      if (S.cheats) {
        setInvuln(!!S.cheats.invuln, true);
        setDetector(!!S.cheats.detector, true);
      }
      window.HUD.setSeed(S.seed >>> 0);
      window.HUD.setMapSize(CFG.map.size);
      seed = S.seed >>> 0;
      live = false;
      restoredFromSave = false;
      buildWorld(seed, { restore: S, start: 'continue' });
      return;
    }
    // мир тот же и ещё свежий (превью в старт-меню) — восстанавливаем на месте
    applyDifficulty(S.difficulty | 0, true);
    if (S.cheats) {
      setInvuln(!!S.cheats.invuln, true);
      setDetector(!!S.cheats.detector, true);
    }
    player.reset();
    applySnapshot(S);
    live = true;
    restoredFromSave = true;
    briefingPending = false;
    writeSave(true);
    startPlaying(false);
  }

  // захват мыши для игры (без необработанного отказа, если браузер не дал pointer lock)
  function lockPointer() {
    try {
      var pr = renderer.domElement.requestPointerLock();
      if (pr && pr.catch) pr.catch(function () {});
    } catch (e) {}
  }

  // ---------- особые режимы (панель F5) ----------
  function setInvuln(on, silent) {
    cheatInvuln = !!on;
    if (player) player.invulnerable = cheatInvuln;
    window.__CHEATS.invuln = cheatInvuln;
    window.HUD.cheatState('invuln', cheatInvuln);
    if (!silent) window.HUD.toast('Неуязвимость: ' + (cheatInvuln ? 'ВКЛ' : 'выкл'));
  }
  function setDetector(on, silent) {
    cheatDetector = !!on;
    window.__CHEATS.detector = cheatDetector;
    window.HUD.cheatState('detector', cheatDetector);
    if (!cheatDetector) window.HUD.detector(false);
    if (!silent) window.HUD.toast('Компас заложника: ' + (cheatDetector ? 'ВКЛ' : 'выкл'));
  }
  // ---------- уровень сложности (выбор в главном меню) ----------
  // 0 тест (неуязвимость + компас) · 1 лёгкий · 2 средний · 3 высокий ·
  // 4 трудный. Урон врагов и шанс аптечек читаются из
  // window.Difficulty.level() на лету; число врагов задаётся при генерации
  // мира (при смене enemyMul в onDifficulty мир перегенерируется на том же seed).
  function applyDifficulty(idx, silent) {
    var D = CFG.difficulty;
    idx = Math.max(0, Math.min(D.levels.length - 1, idx | 0));
    D.current = idx;
    var lv = window.Difficulty.level();
    setInvuln(!!lv.invuln, true);
    setDetector(!!lv.compass, true);
    window.__CHEATS.test = idx === 0;
    window.__CHEATS.difficulty = idx;
    window.HUD.setDifficulty(idx);
    if (!silent) window.HUD.toast('Сложность: ' + lv.name + ' — ' + lv.desc);
  }
  function toggleCheatPanel() {
    cheatOpen = !cheatOpen;
    window.__CHEATS.panel = cheatOpen;
    window.HUD.cheatPanel(cheatOpen);
  }
  // инфопанель штаба — один раз в начале игры (после старта/регена мира);
  // не закрывается сама: её убирает игрок клавишей SPACE (HUD.dismissInfo)
  function startBriefing() {
    if (!briefingPending) return;
    briefingPending = false;
    window.HUD.showBriefing();
  }

  function cullGrass() {
    if (!world || !player) return;
    var px = player.pos.x, pz = player.pos.z;
    var d2 = CFG.props.grassDist * CFG.props.grassDist;
    var cells = world.grassCells;
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      var dx = c.x - px, dz = c.z - pz;
      c.mesh.visible = (dx * dx + dz * dz) < d2;
    }
  }

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // SPACE — универсальное закрытие любой инфопанели (класс .infoPanel):
  // фаза захвата, чтобы в этом же нажатии не сработал прыжок игрока
  window.addEventListener('keydown', function (e) {
    if (e.code !== 'Space' || !window.HUD || !window.HUD.dismissInfo) return;
    if (window.HUD.dismissInfo()) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  window.addEventListener('keydown', function (e) {
    // браузерные сочетания (Ctrl+R — перезагрузка и т.п.) не перехватываем
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // F1 — панель «УПРАВЛЕНИЕ»: в меню её переключает HUD, а в игре F1
    // ставит игру на паузу (снимает захват мыши) и сразу открывает этот
    // подэкран; заодно гасим браузерную справку, чтобы F1 не выбивал из игры
    if (e.code === 'F1') {
      e.preventDefault();
      if (world && player && player.alive && !window.HUD.isVisible()) {
        // HUD-обработчик F1 не должен увидеть это же нажатие (двойное переключение)
        e.stopImmediatePropagation();
        if (document.pointerLockElement === renderer.domElement) {
          controlsOnPause = true;
          if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (err) {} }
        } else {
          window.HUD.showMenu('pause');
          window.HUD.toggleControls();
        }
      }
      return;
    }
    if (e.code === 'F3') {
      e.preventDefault();
      debugOn = !debugOn;
      window.HUD.debug(debugOn);
    }
    if (e.code === 'F4') {
      e.preventDefault();
      infoOn = !infoOn;
      infoT = 1;
      window.HUD.info(infoOn);
    }
    if (e.code === 'F5') {
      e.preventDefault();
      if (!e.repeat) toggleCheatPanel();
    }
    if (e.code === 'F6') {
      e.preventDefault();
      setInvuln(!cheatInvuln);
    }
    if (e.code === 'F7') {
      e.preventDefault();
      setDetector(!cheatDetector);
    }
    if (e.code === 'KeyE' && world && child && player && !window.HUD.isVisible() && player.alive) {
      if (route) route.tryInteract();
      else child.tryInteract();
    }
    if (e.code === 'KeyR' && world && !window.HUD.isVisible()) {
      regen(window.RNG.randomSeed());
    }
  });

  function loop() {
    var dt = Math.min(clock.getDelta(), 0.05);
    var t = clock.elapsedTime;
    if (player && world) {
      if (live) {
        saveT -= dt;
        if (saveT <= 0) { saveT = 1.0; writeSave(); }
      }
      player.update(dt);
      // ИИ врагов работает только в игре; анимации смерти — всегда
      var playing = !window.HUD.isVisible() && player.alive;
      enemies.update(dt, playing);
      if (child) child.update(dt, playing);
      if (route) route.update(dt, playing);
      // компас всегда указывает на текущий активный артефакт маршрута
      // (кукла → мишка → мячик → девочка); F7 «компас заложника» —
      // резервный режим без маршрута: стрелка напрямую к девочке
      var target = null;
      if (child && !child.hidden && child.state === 'active' && playing) {
        if (route) {
          target = route.compassTarget();
        } else if (cheatDetector) {
          var ndx = child.pos.x - player.pos.x, ndz = child.pos.z - player.pos.z;
          target = {
            x: child.pos.x, z: child.pos.z,
            near: Math.sqrt(ndx * ndx + ndz * ndz) <= child.interactDist + 0.05
          };
        }
      }
      if (target) {
        var cdx = target.x - player.pos.x, cdz = target.z - player.pos.z;
        var cdist = Math.sqrt(cdx * cdx + cdz * cdz);
        var cYaw = camera.rotation.y;
        // азимут цели относительно взгляда: 0° — прямо по взгляду, +90° — справа
        var cRel = Math.atan2(cdx, -cdz) + cYaw;
        window.HUD.detectorUpdate(cYaw * 180 / Math.PI, cRel * 180 / Math.PI, cdist, target.near);
        window.HUD.detector(true);
      } else {
        window.HUD.detector(false);
      }
      combat.update(dt);
      world.light.update(t, player.pos);
      if (window.AudioSys) {
        window.AudioSys.setPlayerHealth(player.health, player.maxHealth);
        window.AudioSys.update(dt);
      }
      if (window.GunMats) window.GunMats.update(t, dt);
      if (frames % 10 === 0) cullGrass();
    }
    // винтовка в прицеле: увеличенный вид в текстуру-линзу оптики
    var scopeOn = false;
    if (player && world && player.rig) {
      scopeOn = player.rig.renderScope(renderer, scene, player.aiming && player.mode === 'rifle');
    }
    var shadowAuto = renderer.shadowMap.autoUpdate;
    if (scopeOn) renderer.shadowMap.autoUpdate = false;
    renderer.render(scene, camera);
    if (scopeOn) renderer.shadowMap.autoUpdate = shadowAuto;
    lastCalls = renderer.info.render.calls;
    lastTris = renderer.info.render.triangles;

    frames++;
    fpsCnt++;
    fpsT += dt;
    if (fpsT >= 0.5) { fps = Math.round(fpsCnt / fpsT); fpsCnt = 0; fpsT = 0; }
    statT += dt;
    if (debugOn && statT > 0.2 && player && world) {
      statT = 0;
      window.HUD.debugText(
        'FPS: ' + fps +
        '\nXYZ: ' + player.pos.x.toFixed(1) + ' / ' + player.pos.y.toFixed(1) + ' / ' + player.pos.z.toFixed(1) +
        '\nSeed: ' + world.seed +
        '\nDraw calls: ' + lastCalls + '   Треугольники: ' + (world.stats.tris / 1000).toFixed(0) + 'k' +
        '\nМешей: ' + world.stats.meshes +
        '\nКоллайдеры: ' + world.grid.items.length +
        '\nВраги: ' + enemies.aliveCount() + ' / ' + enemies.list.length +
        '  (укрытий: ' + enemies.coverPoints.length + ')' +
        '\nЗдоровье: ' + Math.ceil(player.health) + '  Оружие: ' + player.weapon.spec.name +
        (player.mode === 'knife' ? '' : ' (' + player.weapon.ammo + ')') +
        '\nЗахваты: ' + world.claims.count +
        '\nЧанки травы: ' + world.grassCells.length
      );
    }
    if (infoOn) {
      infoT += dt;
      if (infoT > 0.25 && player && world && enemies) {
        infoT = 0;
        var ts = enemies.typeStats();
        var alive = enemies.aliveCount();
        var total = ts.shotgun.total + ts.rifle.total + ts.pistol.total;
        var blds = world.buildings || [];
        var rDmg = CFG.combat.enemies.ruinDmg;
        var ruins = 0;
        for (var bi = 0; bi < blds.length; bi++) {
          if (blds[bi].dmg >= rDmg && !(blds[bi].roofSegs > 0)) ruins++;
        }
        window.HUD.infoText(
          'ИНФО' +
          '\nДомов: ' + blds.length + '  (разрушено: ' + ruins + ')' +
          '\nВрагов: ' + alive + ' / ' + total + '  (живых / всего)' +
          '\n  Рядовые:  ' + ts.shotgun.alive + ' / ' + ts.shotgun.total +
          '\n  Сержанты: ' + ts.rifle.alive + ' / ' + ts.rifle.total +
          '\n  Офицеры:  ' + ts.pistol.alive + ' / ' + ts.pistol.total
        );
      }
    }
  }

  window.__tp = function (x, z) {
    if (player && world) {
      player.pos.set(x, world.heightAt(x, z) + 0.1, z);
      player.vel.set(0, 0, 0);
      player._camY = null;
      player._wasGrounded = false;
    }
  };

  window.addEventListener('error', function (e) {
    window.HUD.toast('Ошибка: ' + e.message);
  });

  // ---------- громкость: фон (музыка) и прочие звуки ----------
  // Значения слайдеров меню паузы сохраняются в localStorage.
  var volMusic = 0.35, volSfx = 1;
  try {
    var sm = parseFloat(localStorage.getItem('cb.vol.music'));
    var sx = parseFloat(localStorage.getItem('cb.vol.sfx'));
    var defMusic = (CFG.music && CFG.music.volume !== undefined) ? CFG.music.volume : 0.35;
    var defSfx = (CFG.audio && CFG.audio.sfxVolume !== undefined) ? CFG.audio.sfxVolume : 1;
    volMusic = isFinite(sm) ? Math.max(0, Math.min(1, sm)) : defMusic;
    volSfx = isFinite(sx) ? Math.max(0, Math.min(1, sx)) : defSfx;
  } catch (e) {}
  function applyMusicVolume(v) {
    volMusic = Math.max(0, Math.min(1, v));
    if (window.MusicPlayer && window.MusicPlayer.setVolume) window.MusicPlayer.setVolume(volMusic);
    try { localStorage.setItem('cb.vol.music', String(volMusic)); } catch (e) {}
  }
  function applySfxVolume(v) {
    volSfx = Math.max(0, Math.min(1, v));
    if (window.AudioSys && window.AudioSys.setVolume) window.AudioSys.setVolume(volSfx);
    try { localStorage.setItem('cb.vol.sfx', String(volSfx)); } catch (e) {}
  }
  applyMusicVolume(volMusic);
  applySfxVolume(volSfx);

  // ---------- запуск ----------
  initRenderer();
  initScene();
  if (window.GunMats) window.GunMats.setupEnv(renderer);
  clock = new T.Clock();
  window.HUD.init({
    onNewGame: function () { startNewGame(); },
    onContinue: function () { startContinue(); },
    onInvulnToggle: function () { setInvuln(!cheatInvuln); },
    onDetectorToggle: function () { setDetector(!cheatDetector); },
    onDifficulty: function (idx) {
      if (idx === CFG.difficulty.current) return;
      var prev = window.Difficulty.level();
      applyDifficulty(idx, true);
      var lv = window.Difficulty.level();
      // смена сложности = настройка новой игры: «ПРОДОЛЖИТЬ» блокируется
      // (старое сохранение — для другой сложности), автосейв остановлен
      continueBlocked = true;
      live = false;
      refreshContinueButton();
      if (lv.enemyMul !== prev.enemyMul) {
        regen(seed); // число врагов зависит от сложности — мир заново на том же seed
      } else {
        window.HUD.toast('Сложность: ' + lv.name + ' — ' + lv.desc);
      }
    },
    onMusicVolume: function (v) { applyMusicVolume(v); },
    onSfxVolume: function (v) { applySfxVolume(v); },
    onSeed: function (s) { regen(s); },
    onMapSize: function (size) {
      if (size === CFG.map.size) return;
      CFG.map.size = size;
      regen(seed);
    },
    onRandom: function () { regen(window.RNG.randomSeed()); },
    onRespawn: function () {
      if (player && world) {
        player.respawn();
        live = true;
        writeSave(true); // сохранение с возрождённым игроком
        startPlaying(true);
      }
    },
    onNewWorld: function () { regen(window.RNG.randomSeed()); },
    onMissionContinue: function () {
      if (child) child.continueAfterWin();
      live = true;
      writeSave(true); // девочка в безопасности (скрыта) — в сейв
      startPlaying(false);
    },
    onMissionRetry: function () { regen(seed); },
    onMissionNew: function () { regen(window.RNG.randomSeed()); }
  });
  window.HUD.setVolumes(volMusic, volSfx);
  // ---------- старт: восстановление сохранения или обычная генерация ----------
  var urlSeed = params.get('seed');
  var hasUrlSeed = urlSeed !== null && urlSeed !== '' && !isNaN(parseInt(urlSeed, 10));
  savedInfo = readSave();
  var bootOpts = {};
  if (savedInfo && !hasUrlSeed) {
    // продолжаем сохранённую сессию: seed, карта, сложность и читы — из сейва
    seed = savedInfo.seed >>> 0;
    var bootMs = parseInt(savedInfo.mapSize, 10);
    if (bootMs === 256 || bootMs === 512 || bootMs === 1024 || bootMs === 2048) CFG.map.size = bootMs;
    applyDifficulty(savedInfo.difficulty | 0, true);
    if (savedInfo.cheats) {
      setInvuln(!!savedInfo.cheats.invuln, true);
      setDetector(!!savedInfo.cheats.detector, true);
    }
    bootOpts.restore = savedInfo;
  } else {
    applyDifficulty(CFG.difficulty.current, true);
  }
  refreshContinueButton();
  window.HUD.setSeed(seed);
  window.HUD.setMapSize(CFG.map.size);
  buildWorld(seed, bootOpts);
  renderer.setAnimationLoop(loop);

  // автосохранение при уходе со страницы / сворачивании вкладки
  window.addEventListener('pagehide', function () { if (live) writeSave(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && live) writeSave();
  });

  // повторный вход по клику, если pointer lock снялся кликом мимо меню
  renderer.domElement.addEventListener('click', function () {
    if (world && !window.HUD.isVisible() && document.pointerLockElement !== renderer.domElement) {
      lockPointer();
    }
  });
  document.addEventListener('pointerlockchange', function () {
    if (document.pointerLockElement !== renderer.domElement && world && !window.HUD.isVisible()) {
      window.HUD.showMenu(player && !player.alive ? 'death' : 'pause');
      // F1 из игры: пауза сразу открывается на подэкране «УПРАВЛЕНИЕ»
      if (controlsOnPause && player && player.alive) window.HUD.toggleControls();
    }
    controlsOnPause = false;
  });
})();
