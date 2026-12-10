/* ═══════════════════════════════════════════════════════════════
   ЗАДАЧИ РЕЙСА И МЕТЕОРИТНАЯ ПОГОДА
   Ведёт ваш список дел (зацепки → код → кресло → посадка), считает
   время смены и решает, когда небо начнёт бить по кораблю. Перед
   потоком всегда есть предупреждение — успеете приготовиться.
   В конце выставляет ранг: меньше попыток кода и целее корпус — выше.
   ═══════════════════════════════════════════════════════════════ */
IKAR.Mission = class Mission {
  constructor(bus) {
    this.bus = bus;
    this.objectives = [
      { id: 'clues', text: 'Соберите зацепки к коду (0/3)', done: false },
      { id: 'code',  text: 'Взломайте код калибровки', done: false },
      { id: 'seat',  text: 'Займите место пилота', done: false },
      { id: 'land',  text: `Мягкая посадка на ${IKAR.Config.PLANET.name} (≤ 25 м/с)`, done: false },
    ];
    this.reset(IKAR.Config.DIFFICULTIES.pilot);
    bus.on('clue', () => this._clueProgress());
    bus.on('code:solved', () => this.complete('code'));
    bus.on('flight:seat', () => this.complete('seat'));
  }

  reset(diff) {
    this.diff = diff; this.time = 0;
    for (const o of this.objectives) o.done = false;
    this.objectives[0].text = 'Соберите зацепки к коду (0/3)';
    this.meteors = []; this._next = Infinity; this._warned = false; this._showerEnd = 0;
    this.bus.emit('objectives');
  }

  complete(id) {
    const o = this.objectives.find(o => o.id === id);
    if (o && !o.done) { o.done = true; this.bus.emit('objectives'); this.bus.emit('objective-done', o); }
  }

  _clueProgress() {
    const n = this._foundCount ?? 0;
    this.objectives[0].text = `Соберите зацепки к коду (${n}/3)`;
    if (n >= 3) this.complete('clues');
    this.bus.emit('objectives');
  }
  setClueCount(n) { this._foundCount = n; this._clueProgress(); }

  /** Такт рейса: время идёт, метеориты летят строго по расписанию. */
  update(dt, game) {
    this.time += dt;
    if (game.state !== 'flight') { this.meteors.length = 0; this._next = this.time + this._rand(this.diff.meteorEvery); this._warned = false; return; }

    if (this.time >= this._next - 2.5 && !this._warned) {
      this._warned = true;
      this.bus.emit('toast', { text: '⚠ МЕТЕОРИТНЫЙ ПОТОК — щиты примут удар, держите курс!', type: 'warn' });
      this.bus.emit('meteor:warn');
    }
    if (this.time >= this._next) {
      const [a, b] = this.diff.meteorCount, n = a + Math.floor(Math.random() * (b - a + 1));
      for (let i = 0; i < n; i++) {
        this.meteors.push({
          impactAt: this.time + 0.4 + Math.random() * 2.4, bornAt: this.time,
          tx: .15 + Math.random() * .7, ty: .18 + Math.random() * .5,
          edge: Math.random() * Math.PI * 2, hit: false, flash: 0,
        });
      }
      this._showerEnd = this.time + 3.2;
      this._next = this.time + this._rand(this.diff.meteorEvery);
      this._warned = false;
    }
    for (const m of this.meteors) {
      if (!m.hit && this.time >= m.impactAt) {
        m.hit = true; m.flash = 1;
        const res = game.systems.flight.applyMeteor(this.diff.meteorDamage, game);
        this.bus.emit('meteor:hit', res);
      }
      if (m.hit) m.flash = Math.max(0, m.flash - dt * 2.4);
    }
    this.meteors = this.meteors.filter(m => !m.hit || m.flash > 0);
  }

  _rand([a, b]) { return a + Math.random() * (b - a); }

  /** Ранг за рейс: чистый взлом и целый корпус ценятся выше всего. */
  rank(stats) {
    let score = stats.attempts + (stats.hull < 50 ? 3 : 0) + (stats.time > 420 ? 2 : 0);
    if (score <= 3) return 'ЛЕГЕНДА ФЛОТА';
    if (score <= 5) return 'АС ДОКОВКИ';
    if (score <= 8) return 'УВЕРЕННЫЙ ПИЛОТ';
    return 'СТАЖЁР С ХАРАКТЕРОМ';
  }
};