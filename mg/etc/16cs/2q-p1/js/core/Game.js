/* ═══════════════════════════════════════════════════════════════
   ДИРИЖЁР РЕЙСА
   Соединяет всё в одну смену: вы просыпаетесь в коридоре, идёте к
   пульту, взламываете замок, летите и садитесь. Здесь решается,
   что сейчас происходит (шаг / замок / полёт / пауза / финал),
   кто реагирует на удары и находки, и когда рейс заканчивается —
   победой или уроком. Перезапуск всегда чистый: тот же корабль,
   новый код, новые метеориты.
   ═══════════════════════════════════════════════════════════════ */
IKAR.Game = class Game {
  constructor() {
    this.bus = new IKAR.EventBus();
    this.state = 'boot';
    this.animTime = 0; this.simTime = 0;
    this.difficulty = IKAR.Config.DIFFICULTIES.pilot;
    this.flags = { codeSolved: false, navKnown: false, cluesFound: [false, false, false] };
    this.resting = false; this._restT = 0; this._prevState = 'walk';
    this._intentionalUnlock = false;

    this.save = new IKAR.SaveSystem();
    this.audio = new IKAR.AudioEngine();
    this.input = new IKAR.Input(document.getElementById('view'), this.bus);
    this.ship = new IKAR.Ship();
    this.player = new IKAR.Player(this.bus);
    this.controller = new IKAR.PlayerController(this.input);
    this.puzzle = new IKAR.BullsCowsEngine(this.bus);
    this.systems = {
      reactor: new IKAR.ReactorSystem(),
      life: new IKAR.LifeSupportSystem(),
      hull: new IKAR.HullSystem(this.bus),
      flight: new IKAR.FlightSystem(this.bus),
    };
    this.mission = new IKAR.Mission(this.bus);
    this.renderer = new IKAR.Renderer(document.getElementById('view'), this);
    this.hud = new IKAR.HUD(this);
    this.screens = new IKAR.ScreenManager();
    this.screens.register('boot', new IKAR.BootScreen(this));
    this.screens.register('menu', new IKAR.MenuScreen(this));
    this.screens.register('pause', new IKAR.PauseScreen(this));
    this.screens.register('end', new IKAR.EndScreen(this));
    this.screens.register('calibration', new IKAR.CalibrationScreen(this));
    this.touch = new IKAR.TouchControls(this);

    this._wire();
    this.setState('boot');
    this.screens.open('boot', this);
    this.clock = new IKAR.GameClock((dt, t) => this._tick(dt, t));
    this.clock.start();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.state === 'walk' || this.state === 'flight')) this.togglePause();
    });
  }

  /** Все реакции корабля на события — в одном месте, чтобы ничего не потерялось. */
  _wire() {
    const b = this.bus;
    b.on('toast', t => {}); // журнал живёт в HUD
    b.on('hull:hit', ({ amount }) => { if (amount > 1) { b.emit('flash', 'damage'); b.emit('shake', Math.min(1, amount / 15)); } });
    b.on('meteor:warn', () => this.audio.meteorWarn());
    b.on('meteor:hit', res => {
      this.audio.meteorHit(res.shielded);
      b.emit('shake', res.shielded ? .45 : .8);
      b.emit('flash', res.shielded ? 'shield' : 'damage');
      this.toast(res.shielded ? `Щиты приняли удар: −${Math.round(res.shieldPart)}%` : `ПРОБОИНА! Корпус −${Math.round(res.hullPart)}%`, res.shielded ? 'info' : 'danger');
    });
    b.on('code:solved', ({ attempts }) => {
      this.flags.codeSolved = true;
      this.toast(`Код принят с ${attempts}-й попытки. Ручное управление открыто!`, 'success');
    });
    b.on('code:lock', () => this.toast('Замок ушёл в защиту. Через 20 секунд он загадает новый код.', 'danger'));
    b.on('code:unlock', () => this.toast('Замок перезагрузился: код новый, зацепки обновлены.', 'warn'));
    b.on('objective-done', o => { this.audio.objective(); this.toast('Задача выполнена: ' + o.text, 'success'); });
    b.on('canvas-click', () => { if (this.state === 'walk' || this.state === 'flight') this.input.requestLock(); });
    b.on('pointerlock', locked => {
      // Esc при захвате мыши браузер съедает сам — паузу включаем по потере захвата
      if (!locked && !this._intentionalUnlock && (this.state === 'walk' || this.state === 'flight')) this.togglePause();
      this._intentionalUnlock = false;
    });
    b.on('any-key', () => this.audio.ensure());
  }

  setState(s) {
    this.state = s;
    document.body.dataset.state = s;
  }

  toast(text, type = 'info') { this.bus.emit('toast', { text, type }); }
  fmtTime(t) { t = Math.floor(t); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; }

  toggleSound() {
    this.audio.ensure();
    this.audio.setMuted(!this.audio.muted);
    this.bus.emit('sound', !this.audio.muted);
  }

  toMenu() {
    this._intentionalUnlock = true; this.input.exitLock();
    this.setState('menu'); this.renderer.mode = 'corridor';
    this.screens.open('menu', this);
  }

  /** Новый рейс: всё заново, кроме ваших рекордов и выбора сложности. */
  startRun(diffId) {
    this.audio.ensure();
    this.difficulty = IKAR.Config.DIFFICULTIES[diffId] || this.difficulty;
    this.flags = { codeSolved: false, navKnown: false, cluesFound: [false, false, false] };
    this.player.reset(this.ship.map.spawn);
    this.puzzle.configure(this.difficulty);
    for (const k of ['reactor', 'life', 'hull']) this.systems[k].reset();
    this.systems.flight.reset(this.difficulty);
    this.mission.reset(this.difficulty); this.mission.setClueCount(0);
    this.simTime = 0; this.resting = false;
    this.renderer.mode = 'corridor'; this.renderer.zoom = 1; this.renderer.trauma = 0;
    this.hud.toasts.clear();
    document.body.classList.remove('suit-on');
    this.bus.emit('objectives'); this.bus.emit('clue');
    this.screens.closeAll();
    this.setState('walk');
    this.input.requestLock();
    this.toast('Вы очнулись в центральном коридоре. Реактор гудит за стеной. Нос корабля — впереди.', 'info');
    this.toast('Цель: взломать код калибровки на пульте и сесть на ' + IKAR.Config.PLANET.name + '.', 'warn');
  }

  restart() { this.startRun(this.difficulty.id); }

  openCalibration() {
    this._intentionalUnlock = true; this.input.exitLock();
    this.setState('puzzle');
    this.screens.open('calibration', this);
    this.audio.interact();
  }
  closeCalibration() {
    this.screens.closeAll(); this.setState('walk');
    this.input.requestLock();
  }

  seat() {
    if (!this.flags.codeSolved) { this.openCalibration(); return; }
    this.systems.flight.seated = true;
    this.renderer.mode = 'cockpit';
    this.setState('flight');
    this.screens.closeAll();
    this.audio.seat();
    this.bus.emit('flight:seat');
    this.toast(`Кресло пилота принято. Курс на ${IKAR.Config.PLANET.name}: пеленг 045°, тангаж +10°. Мягкая посадка ≤ 25 м/с.`, 'info');
    this.input.requestLock();
  }

  stand() {
    this.systems.flight.seated = false;
    this.systems.flight.thrust = 0;
    this.renderer.mode = 'corridor';
    this.player.x = 10.5; this.player.y = 3.6; this.player.angle = Math.PI / 2;
    this.setState('walk');
    this.audio.stand();
    this.toast('Вы встали из кресла. Корабль продолжает дрейфовать по инерции.', 'info');
  }

  interactNearest() {
    const e = this.ship.nearestInteractable(this.player, this);
    if (e) e.interact(this);
  }

  revealClue(i) {
    if (!this.flags.cluesFound[i]) {
      this.flags.cluesFound[i] = true;
      this.audio.clue();
      this.toast('Зацепка найдена: ' + this.puzzle.clues[i], 'success');
      this.bus.emit('clue', i);
      this.mission.setClueCount(this.flags.cluesFound.filter(Boolean).length);
    } else this.toast(this.puzzle.clues[i], 'info');
  }

  startRest() {
    this.resting = true; this._restT = 2.6;
    this.audio.rest();
  }

  togglePause() {
    if (this.state === 'pause') {
      this.setState(this._prevState);
      this.screens.closeAll();
      if (this.state === 'puzzle') this.screens.open('calibration', this);
      else this.input.requestLock();
    } else if (this.state === 'walk' || this.state === 'flight' || this.state === 'puzzle') {
      this._prevState = this.state;
      this._intentionalUnlock = true; this.input.exitLock();
      this.setState('pause');
      this.screens.open('pause', this);
    }
  }

  _stats() {
    return {
      time: this.mission.time, attempts: this.puzzle.attemptsUsedTotal,
      fuel: this.systems.flight.fuel, hull: this.systems.hull.hull,
    };
  }

  victory() {
    if (this.state === 'end') return;
    this.mission.complete('land');
    const stats = this._stats();
    stats.rank = this.mission.rank(stats);
    const record = this.save.saveBest(this.difficulty.id, stats);
    this._intentionalUnlock = true; this.input.exitLock();
    this.setState('end');
    this.audio.land(); this.audio.victory();
    this.screens.open('end', this, { victory: true, stats, record });
  }

  defeat(cause) {
    if (this.state === 'end') return;
    this._intentionalUnlock = true; this.input.exitLock();
    this.setState('end');
    this.audio.defeat();
    this.screens.open('end', this, { victory: false, cause, stats: this._stats(), record: false });
  }

  /** Один кадр рейса. Порядок важен: сначала жизнь мира, потом взгляд, потом приборы. */
  _tick(dt, total) {
    this.animTime = total;

    if (this.input.wasPressed('Escape')) {
      if (this.resting) { this.resting = false; }
      else if (this.state === 'puzzle') this.closeCalibration();
      else if (this.state === 'walk' || this.state === 'flight' || this.state === 'pause') this.togglePause();
    }

    const active = this.state === 'walk' || this.state === 'flight' || this.state === 'puzzle';
    if (active) {
      this.simTime += dt;
      this.mission.update(dt, this);
      this.puzzle.update(dt);
      this.systems.reactor.update(dt, this);
      this.systems.life.update(dt, this);
      if (this.state !== 'flight') this.systems.flight.update(dt, this, { thrust: 0, yaw: 0, pitch: 0, roll: 0, brake: false });
      this.player.vitals(dt, this);
    }

    if (this.state === 'walk') {
      if (this.resting) {
        this._restT -= dt;
        this.player.health = Math.min(100, this.player.health + 14 * dt);
        this.player.strength = Math.min(100, this.player.strength + 30 * dt);
        if (this._restT <= 0) { this.resting = false; this.toast('Отдых пошёл впрок. Силы и здоровье восстановлены.', 'success'); }
      } else this.controller.walk(dt, this);
    } else if (this.state === 'flight') {
      this.controller.flight(dt, this);
    }

    if (this.state !== 'end' && this.state !== 'boot') this.ship.update(this.animTime, this);
    else this.ship.update(this.animTime, this);

    this.screens.update(dt, this);
    this.renderer.render(dt);
    this.hud.update(dt);
    this.touch.update(this);
    this.audio.update(dt, {
      ambient: active || this.state === 'pause',
      suit: this.player.suit,
      irradiated: this.player.irradiated && this.state === 'walk',
      flight: this.state === 'flight',
      thrust: this.systems.flight.thrust,
      speed: this.systems.flight.speed,
      overheat: this.state === 'flight' && this.systems.flight.temp >= 110,
    });
    this.input.endFrame();
  }
};