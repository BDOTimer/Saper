// ============================================================
//  Точка входа: рендерер, сцена, игровой цикл, pointer lock,
//  перегенерация мира (R / меню), debug-панель (F3), инфо-панель (F4),
//  LOD-culling травы.
//  Боевой цикл: Combat (лучи/VFX) + EnemyManager (ИИ врагов).
//  Миссия «Спасти ребёнка»: ChildMission (клавиша E — спасти,
//  попадание по ребёнку — провал).
// ============================================================
(function () {
  var T = window.THREE, CFG = window.CFG;
  var app = document.getElementById('app');
  var renderer, scene, camera, clock;
  var world = null, player = null, child = null;
  var combat = null, enemies = null;
  var debugOn = false;
  var infoOn = false, infoT = 0;
  var frames = 0, fps = 0, fpsT = 0, fpsCnt = 0, statT = 0;
  var lastCalls = 0, lastTris = 0;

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

  async function buildWorld(s) {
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
      return;
    }
    if (!player) {
      player = new window.Player({
        camera: camera, dom: renderer.domElement, CFG: CFG,
        getWorld: function () { return world; }
      });
    }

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

    // ---------- миссия «Спасти ребёнка» ----------
    try {
      if (window.ChildMission) {
        child = new window.ChildMission(world, combat, player, scene, enemies);
        window.__CHILD = child;
        combat.bind(player, enemies, child);
      }
    } catch (e) {
      console.error(e);
      window.HUD.toast('Ошибка миссии: ' + e.message);
    }

    window.__W = world;
    window.__P = player;
    player.reset();
    window.HUD.setSeed(s);
    window.HUD.showMenu('start');
    window.HUD.toast('Мир сгенерирован · врагов: ' + enemies.list.length + ' · seed ' + s);
  }

  function regen(s) {
    seed = (s >>> 0) || window.RNG.randomSeed();
    buildWorld(seed);
  }

  // захват мыши для игры (без необработанного отказа, если браузер не дал pointer lock)
  function lockPointer() {
    try {
      var pr = renderer.domElement.requestPointerLock();
      if (pr && pr.catch) pr.catch(function () {});
    } catch (e) {}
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

  window.addEventListener('keydown', function (e) {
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
    if (e.code === 'KeyE' && world && child && player && !window.HUD.isVisible() && player.alive) {
      child.tryInteract();
    }
    if (e.code === 'KeyR' && world && !window.HUD.isVisible()) {
      regen(window.RNG.randomSeed());
    }
  });

  function loop() {
    var dt = Math.min(clock.getDelta(), 0.05);
    var t = clock.elapsedTime;
    if (player && world) {
      player.update(dt);
      // ИИ врагов работает только в игре; анимации смерти — всегда
      enemies.update(dt, !window.HUD.isVisible() && player.alive);
      if (child) child.update(dt, !window.HUD.isVisible() && player.alive);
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
    onPlay: function () {
      window.AudioSys.init();
      if (window.MusicPlayer) window.MusicPlayer.start();
      window.HUD.hideMenu();
      lockPointer();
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
        if (window.MusicPlayer) window.MusicPlayer.start();
        window.HUD.hideMenu();
        lockPointer();
      }
    },
    onNewWorld: function () { regen(window.RNG.randomSeed()); },
    onMissionContinue: function () {
      if (child) child.continueAfterWin();
      window.HUD.hideMenu();
      lockPointer();
    },
    onMissionRetry: function () { regen(seed); },
    onMissionNew: function () { regen(window.RNG.randomSeed()); }
  });
  window.HUD.setSeed(seed);
  window.HUD.setMapSize(CFG.map.size);
  window.HUD.setVolumes(volMusic, volSfx);
  buildWorld(seed);
  renderer.setAnimationLoop(loop);

  // повторный вход по клику, если pointer lock снялся кликом мимо меню
  renderer.domElement.addEventListener('click', function () {
    if (world && !window.HUD.isVisible() && document.pointerLockElement !== renderer.domElement) {
      lockPointer();
    }
  });
  document.addEventListener('pointerlockchange', function () {
    if (document.pointerLockElement !== renderer.domElement && world && !window.HUD.isVisible()) {
      window.HUD.showMenu(player && !player.alive ? 'death' : 'pause');
    }
  });
})();
