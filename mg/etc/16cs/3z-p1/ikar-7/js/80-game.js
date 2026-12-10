/* ═══════════════════════════════════════════════════════════════════
   КАПИТАНСКИЙ МОСТИК — класс Game собирает все системы вместе и
   запускает «смену экипажа»: игровой цикл.

   Что происходит каждый кадр:
   — ваши команды превращаются в шаги и повороты корпуса;
   — двери следят за вашим приближением;
   — реактор и электросеть питают корабль;
   — в полёте корабль слушается штурвала, а космос мчится мимо окон;
   — камера занимает место «за спиной» или «в кресле»;
   — приборы обновляют показания и схему корабля.

   Режимы: ХОДЬБА (по кораблю) → ПЕРЕЕЗД (камера садится в кресло)
   → ПИЛОТ (рулите кораблём) → и обратно.
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

IKAR.Game = class Game {
  constructor(){
    this.mode = 'walk';        // walk — ходьба · trans — переезд камеры · pilot — за пультом
    this.time = 0;             // бортовое время (секунды смены)
    this.sleeping = false;     // вы отдыхаете на койке
    this.entities = [];        // все «живые» вещи корабля
    this.signCache = {};       // кэш вывесок над дверями
    this.tiltR = 0; this.tiltP = 0;
    this._tmp = new THREE.Vector3();
  }

  /* ═══ ПОДНЯТИЕ КОРАБЛЯ ═══ */
  async launch(){
    const frame = () => new Promise(r => requestAnimationFrame(r));
    const R = IKAR.Config.render;

    /* приборы и связи */
    this.hud = new IKAR.Hud();
    this.sound = new IKAR.SoundSystem();
    this.interactor = new IKAR.Interactor(this);
    this.powerGrid = new IKAR.PowerGrid(this);
    this.entities = [];

    /* движок и картинка */
    this.canvas = this.hud.el.view;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.setClearColor(0x04060d, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = R.exposure;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x05070c, 0.011);
    this.shipG = new THREE.Group();          // всё, что принадлежит кораблю
    this.scene.add(this.shipG);

    this.cameraRaw = new THREE.PerspectiveCamera(R.fov, innerWidth / innerHeight, 0.12, R.far);
    this.cameraRaw.position.set(0, 2.9, 11.4);
    this.cameraRaw.lookAt(0, 1.3, 8);

    /* базовое освещение (плюс лампы корпуса и сияние реактора) */
    this.ambLight = new THREE.AmbientLight(0x3a4454, 0.55);
    this.hemiLight = new THREE.HemisphereLight(0x44506a, 0x1a1e26, 0.5);
    this.scene.add(this.ambLight, this.hemiLight);

    /* общие материалы */
    this.ghostMat = new THREE.MeshBasicMaterial();
    this.crateMat = new THREE.MeshStandardMaterial({ map: IKAR.TextureShop.crate(), roughness: 0.8 });
    this.suitMat = new THREE.MeshStandardMaterial({ color: 0xd7dde3, roughness: 0.55, metalness: 0.1 });

    /* ── сборка мира ── */
    this.space = new IKAR.SpaceEnvironment(this, this.scene);   // космос за окнами
    this.spaceG = this.space.root;
    this.scene.add(this.shipG);

    this.hud.boot('СБОРКА ИНТЕРЬЕРА КОРАБЛЯ…');
    await frame();
    this.hull = new IKAR.Hull(this, this.shipG);                // корпус, стены, двери

    this.hud.boot('РАЗМЕЩЕНИЕ ОБОРУДОВАНИЯ…');
    await frame();
    new IKAR.Outfitter(this);                                   // мебель и приборы отсеков

    this.hud.boot('СИСТЕМЫ ЖИЗНЕОБЕСПЕЧЕНИЯ…');
    await frame();
    this.player = new IKAR.PlayerCharacter(this, this.shipG);   // вы
    this.movement = new IKAR.Movement(this);                    // ходьба
    this.flight = new IKAR.FlightModel(this);                   // полёт
    this.camera = new IKAR.CameraDirector(this, this.cameraRaw); // взгляд
    this.input = new IKAR.InputController(this);                // клавиши и мышь
    this.input.bind();

    /* свечение ярких источников (звезда, плазма реактора) */
    const [bs, br, bt] = R.bloom;
    const isGL2 = this.renderer.capabilities.isWebGL2;
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: isGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: isGL2 ? 4 : 0 });
    this.composer = new IKAR.Addons.EffectComposer(this.renderer, rt);
    this.composer.addPass(new IKAR.Addons.RenderPass(this.scene, this.cameraRaw));
    this.composer.addPass(new IKAR.Addons.UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), bs, br, bt));
    this.composer.addPass(new IKAR.Addons.OutputPass());
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(innerWidth, innerHeight);

    /* экран подстроен под окно */
    addEventListener('resize', () => {
      this.cameraRaw.aspect = innerWidth / innerHeight;
      this.cameraRaw.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.renderer.setSize(innerWidth, innerHeight);
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(innerWidth, innerHeight);
    });
    this.canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      this.hud.toast('Контекст WebGL потерян — обнови страницу', 'err', 8000);
    });

    /* служебный доступ для отладки (на игру не влияет) */
    window.__dbg = {
      teleport: (x, z) => this.player.place(x, z, this.player.state.yaw),
      state: () => ({
        mode: this.mode, px: +this.player.state.x.toFixed(2), pz: +this.player.state.z.toFixed(2),
        yaw: +this.player.state.yaw.toFixed(2), spd: +this.flight.state.speed.toFixed(1),
        react: this.powerGrid.reactorOn, fuel: Math.round(this.flight.state.fuel),
        suit: this.player.state.suit, power: Math.round(this.powerGrid.power),
        room: this.hull.roomAt(this.player.state.x, this.player.state.z).n,
        doors: this.hull.doors.map(d => +d.t.toFixed(1)),
        outer: this.airlockDoor ? this.airlockDoor.target : 0
      }),
      sit: () => this.sitDown(),
      stand: () => this.standUp(),
      sleepAct: () => this.rest(),
      reactor: () => this.powerGrid.toggle(),
      suitAct: () => this.player.toggleSuit(),
      airlock: () => this.airlockDoor.act(),
      look: yaw => { this.camera.orbit.yaw = yaw; }
    };

    this.clock = new THREE.Clock();
    this.animate();
  }

  /* ═══ РЕЖИМЫ: КРЕСЛО ПИЛОТА ═══ */
  /* E у кресла: камера переезжает в кабину, вы берёте управление */
  sitDown(){
    if (this.mode !== 'walk') return;
    this.mode = 'trans';
    const S = IKAR.Config.seat;
    this.player.place(S.x, S.z, Math.PI);
    this.player.poseSit();
    this.camera.seatYaw = 0; this.camera.seatPitch = 0;
    this.sound.blip(440, 700, 0.2, 'triangle', 0.1);
    this.camera.startTransition(
      this.camera.camera.position.clone(), this.camera.lookTgt.clone(),
      () => this.shipG.localToWorld(this.camera.seatCamPos()),
      () => this.shipG.localToWorld(this.camera.seatCamTgt()),
      0.85,
      () => {
        this.mode = 'pilot';
        this.flight.state.speed = 0;
        this.hud.setPilotMode(true);
        this.hud.toast('Управление принято · курс 000° · тяга W', 'ok', 3200);
      }
    );
  }
  /* короткое E в кресле: встаём, камера возвращается за спину */
  standUp(){
    if (this.mode !== 'pilot') return;
    this.mode = 'trans';
    const S = IKAR.Config.seat;
    this.player.poseStand();
    this.player.place(S.standX, S.standZ, Math.PI);
    this.flight.state.speed = 0;
    this.sound.blip(700, 440, 0.2, 'triangle', 0.1);
    const self = this;
    this.camera.startTransition(
      this.camera.camera.position.clone(), this.camera.lookTgt.clone(),
      () => {
        const o = self.camera.orbit, cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
        return new THREE.Vector3(S.standX + Math.sin(o.yaw) * cp * o.dist, 1.38 + sp * o.dist, S.standZ + Math.cos(o.yaw) * cp * o.dist);
      },
      () => new THREE.Vector3(S.standX, 1.38, S.standZ),
      0.85,
      () => {
        this.mode = 'walk';
        this.camera.orbit.yaw = 0; this.camera.orbit.pitch = IKAR.Config.orbit.pitch;
        this.hud.setPilotMode(false);
        this.hud.toast('Вы вышли из кресла пилота', 'info', 2200);
      }
    );
  }
  /* E у койки: отдых — экран темнеет на секунду */
  rest(){
    if (this.sleeping || this.mode !== 'walk') return;
    this.sleeping = true;
    this.hud.fade(true);
    this.sound.blip(320, 150, 0.7, 'sine', 0.1);
    setTimeout(() => {
      this.player.rest();
      this.hud.toast('Вы отдохнули · силы восстановлены', 'ok', 2600);
    }, 1200);
    setTimeout(() => { this.hud.fade(false); this.sleeping = false; }, 1900);
  }
  /* E рядом с подсвеченным объектом */
  tryInteract(){
    if (this.mode !== 'walk' || !this.interactor.current) return;
    this.sound.ensure();
    this.interactor.current.act();
  }

  /* ═══ ЖИЗНЬ КОРАБЛЯ: наклон корпуса при полёте и лёгкая дрожь ═══ */
  updateWorld(dt){
    this.powerGrid.update(dt);
    this.space.update(dt);
    /* за пределами кресла пыль за бортом не показывается */
    if (this.mode !== 'pilot') this.space.shift(0, 0, 0, false);

    const F = this.flight.state;
    const k = this.mode === 'pilot' ? 1 : 0;
    this.tiltR = IKAR.Utils.lerp(this.tiltR, IKAR.Utils.clamp(F.roll * 0.5, -0.4, 0.4) * k, dt * 2.5);
    this.tiltP = IKAR.Utils.lerp(this.tiltP, IKAR.Utils.clamp(F.pitch * 0.15, -0.12, 0.12) * k, dt * 2.5);
    this.shipG.rotation.set(this.tiltP, 0, this.tiltR);
    /* корпус наклоняется вокруг кресла пилота, а не вокруг центра сцены */
    this._tmp.set(0, 0, -16.5).applyEuler(this.shipG.rotation);
    const vib = F.speed > 2 ? F.speed / 90 * 0.012 : 0;
    this.shipG.position.set(
      -this._tmp.x + (Math.random() - 0.5) * vib,
      -this._tmp.y + (Math.random() - 0.5) * vib,
      -16.5 - this._tmp.z + (Math.random() - 0.5) * vib
    );
    /* оживает вся зарегистрированная техника */
    for (const e of this.entities) e.update(dt);
  }

  /* ═══ ИГРОВОЙ ЦИКЛ ═══ */
  animate(){
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;

    this.input.updateHold();       // E удерживается — значит это крен, а не «встать»
    this.movement.update(dt);      // ваши шаги
    this.flight.update(dt);        // полёт (если вы за пультом)
    this.updateWorld(dt);          // реактор, свет, наклон корпуса, техника
    this.interactor.scan();        // к чему вы подошли
    this.interactor.update();      // подсветка и подсказка «E — …»
    this.camera.update(dt);        // камера занимает своё место
    this.hud.update(this, dt);     // приборы и панели
    this.sound.setAmbient(this.powerGrid.reactorOn, this.powerGrid.power / 100);
    this.sound.setEngine(this.mode === 'pilot' ? this.flight.state.speed / IKAR.Config.flight.maxSpeed : 0);
    this.composer.render();

    /* первый кадр: загрузочный экран уходит, смена начинается */
    if (!window.__BOOTED){
      window.__BOOTED = true;
      setTimeout(() => this.hud.hideBoot(), 250);
      this.hud.toast('Добро пожаловать на борт «ИКАР-7»', 'ok', 3200);
      this.hud.toast('Кабина — в носовой части (прямо по коридору)', 'info', 4200);
    }
  }
};

/* поднять корабль; если что-то сломалось — честно сообщить.
   Запуск выполняет точка входа в index.html — после подстановки движка */
IKAR.startGame = function(){
  IKAR.game = new IKAR.Game();
  IKAR.game.launch().catch(err => {
    console.error(err);
    const b = document.getElementById('bootMsg');
    if (b) b.textContent = 'ОШИБКА ИНИЦИАЛИЗАЦИИ: ' + (err && err.message ? err.message : err);
  });
};
