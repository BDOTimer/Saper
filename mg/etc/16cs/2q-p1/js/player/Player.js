/* ═══════════════════════════════════════════════════════════════
   ВЫ
   Ваше тело на борту: где стоите, куда смотрите, здоровье и силы.
   Бег выматывает, отдых и спокойные отсеки лечат, реактор без
   скафандра обжигает. Скафандр — ваш переносной домик: радиация
   и вакуум остаются снаружи.
   ═══════════════════════════════════════════════════════════════ */
IKAR.Player = class Player {
  constructor(bus) { this.bus = bus; this.reset(new IKAR.ShipMap().spawn); }

  reset(spawn) {
    this.x = spawn.x; this.y = spawn.y; this.angle = spawn.angle;
    this.lookPitch = 0; this.fov = 66 * Math.PI / 180;
    this.health = 100; this.strength = 100; this.suit = false;
    this.bobPhase = 0; this.bobAmp = 0; this.speedNow = 0; this.irradiated = false;
    this._stepAcc = 0;
  }

  /** Шаг с честными стенами: вдоль переборки скользим, сквозь — нет. */
  move(dt, ship, fx, fy, sprint, audio) {
    const W = IKAR.Config.WALK;
    const moving = fx !== 0 || fy !== 0;
    const canSprint = sprint && this.strength > 3 && moving;
    const sp = canSprint ? W.sprint : W.speed;
    const len = Math.hypot(fx, fy) || 1;
    const ca = Math.cos(this.angle), sa = Math.sin(this.angle);
    const vx = (ca * fy - sa * fx) / len * sp, vy = (sa * fy + ca * fx) / len * sp;
    const r = W.radius, nx = this.x + vx * dt, ny = this.y + vy * dt;
    const solid = (x, y) => ship.map.isSolid(x, y);
    if (!solid(nx + Math.sign(vx) * r, this.y - r) && !solid(nx + Math.sign(vx) * r, this.y + r)) this.x = nx;
    if (!solid(this.x - r, ny + Math.sign(vy) * r) && !solid(this.x + r, ny + Math.sign(vy) * r)) this.y = ny;
    for (const e of ship.entities) e.pushOut(this);

    this.speedNow = moving ? sp : 0;
    if (canSprint) this.strength = Math.max(0, this.strength - 16 * dt);
    else this.strength = Math.min(100, this.strength + 9 * dt);

    // покачивание головы и шаги — вы чувствуете каждый метр палубы
    if (moving) {
      this.bobPhase += sp * dt * 2.6;
      this._stepAcc += sp * dt;
      if (this._stepAcc > 0.9) { this._stepAcc = 0; audio.step(canSprint); }
    }
    this.bobAmp += ((moving ? (canSprint ? 1.4 : 1) : 0) - this.bobAmp) * Math.min(1, dt * 8);
  }

  /** Жизненные показатели: радиация, лечение, удушье — всё по-честному. */
  vitals(dt, game) {
    const room = game.ship.map.roomAt(this.x, this.y);
    this.irradiated = game.state === 'walk' && room === 'РЕАКТОРНЫЙ ОТСЕК' && !this.suit;
    if (this.irradiated) this.damage(6 * dt, 'ЛУЧЕВАЯ БОЛЕЗНЬ', game, true);
    else if (!this.irradiated && game.systems.life.o2 > 40 && this.health > 0)
      this.health = Math.min(100, this.health + 1.5 * dt);
  }

  damage(n, cause, game, silent = false) {
    if (this.health <= 0) return;
    this.health = Math.max(0, this.health - n);
    if (!silent) this.bus.emit('flash', 'damage');
    if (this.health <= 0) game.defeat('ЖИЗНЕННЫЕ ПОКАЗАТЕЛИ УТРАЧЕНЫ: ' + cause);
  }

  toggleSuit(game) {
    this.suit = !this.suit;
    game.audio.suit(this.suit);
    this.bus.emit('suit', this.suit);
    game.toast(this.suit ? 'Скафандр надет. Шлем приглушает гул — радиация больше не страшна.' : 'Скафандр снят. У реактора теперь опасно.', this.suit ? 'success' : 'warn');
  }
};