/* ═══════════════════════════════════════════════════════════════
   ПОЛЁТ ВРУЧНУЮ
   Всё, что вы чувствуете в кресле пилота: тяга жрёт топливо и
   греет двигатель, курс и тангаж решают, летите ли вы К планете
   или мимо, щиты гасят метеориты и медленно восстанавливаются.
   Посадка мягче 25 м/с — победа; быстрее — жёсткий удар и второй шанс.
   ═══════════════════════════════════════════════════════════════ */
IKAR.FlightSystem = class FlightSystem extends IKAR.ShipSystem {
  constructor(bus) {
    super('ПОЛЁТ'); this.bus = bus;
    const P = IKAR.Config.PLANET;
    const b = P.bearing * Math.PI / 180, e = P.elevation * Math.PI / 180;
    this.planetDir = { x: Math.sin(b) * Math.cos(e), y: Math.sin(e), z: Math.cos(b) * Math.cos(e) };
    this.reset(IKAR.Config.DIFFICULTIES.pilot);
  }

  reset(diff) {
    this.diff = diff;
    this.speed = 0; this.thrust = 0; this.heading = 0; this.pitch = 0; this.roll = 0;
    this.fuel = 100; this.temp = 22; this.shields = 100;
    this.distance = diff.distance; this.seated = false;
    this._sinceHit = 99; this._overheatOn = false; this._fuelWarned = false; this._drift = 0;
    this.align = 0;
  }

  /** Направление «носа» корабля в пространстве — с ним сверяется курс на планету. */
  forward() {
    const y = this.heading * Math.PI / 180, p = this.pitch * Math.PI / 180;
    return { x: Math.sin(y) * Math.cos(p), y: Math.sin(p), z: Math.cos(y) * Math.cos(p) };
  }

  update(dt, game, intent) {
    const F = IKAR.Config.FLIGHT;
    if (!this.seated) { this._cool(dt, F); return; }

    // ── ваши руки на управлении ──
    this.thrust = Math.max(0, Math.min(100, this.thrust + intent.thrust * F.thrustRate * dt));
    if (intent.brake) { this.thrust = 0; this.speed = Math.max(0, this.speed - F.brakeRate * dt); }
    this.heading = (this.heading + intent.yaw * F.yawRate * dt + 360) % 360;
    this.pitch = Math.max(-35, Math.min(35, this.pitch + intent.pitch * F.pitchRate * dt));
    if (intent.roll !== 0) this.roll = Math.max(-60, Math.min(60, this.roll + intent.roll * F.rollRate * dt));
    else this.roll *= Math.max(0, 1 - 1.6 * dt); // крен сам выравнивается — корабль прощает

    // ── физика: тяга разгоняет, среда тормозит, топливо тает ──
    if (this.fuel <= 0) this.thrust = 0;
    this.speed = Math.max(0, Math.min(F.maxSpeed, this.speed + (this.thrust / 100 * F.accel * 60 - this.speed * F.drag * 60) * dt));
    this.fuel = Math.max(0, this.fuel - this.thrust / 100 * F.fuelBurn * dt);
    if (this.fuel < 25 && !this._fuelWarned) { this._fuelWarned = true; this.bus.emit('toast', { text: 'Топливо ниже 25% — рассчитывайте тягу.', type: 'warn' }); game.audio.fuelWarn(); }

    // ── температура: перегрев режет тягу и плавит корпус ──
    this.temp += (this.thrust / 100 * F.heatRate * 60 - F.coolRate) * dt;
    this.temp = Math.max(22, Math.min(125, this.temp));
    if (this.temp >= F.overheat) {
      if (!this._overheatOn) { this._overheatOn = true; this.bus.emit('toast', { text: 'ПЕРЕГРЕВ! Двигатель режет тягу, корпус страдает.', type: 'danger' }); }
      this.thrust = Math.min(this.thrust, 30);
      game.systems.hull.damage(2.5 * dt, 'ПЕРЕГРЕВ ДВИГАТЕЛЯ', game);
    } else if (this.temp < 85) this._overheatOn = false;

    // ── щиты залечиваются, если вас давно не били ──
    this._sinceHit += dt;
    if (this._sinceHit > 4) this.shields = Math.min(100, this.shields + F.shieldRegen * dt);

    // ── сближение: только component скорости В СТОРОНУ планеты считается ──
    const f = this.forward(), p = this.planetDir;
    this.align = f.x * p.x + f.y * p.y + f.z * p.z;
    this.distance = Math.max(0, this.distance - this.speed * Math.max(0, this.align) * dt);

    // ── посадка ──
    if (this.distance <= 0) {
      if (this.speed <= IKAR.Config.PLANET.landingSpeed) { game.victory(); return; }
      const over = this.speed - IKAR.Config.PLANET.landingSpeed;
      this.bus.emit('toast', { text: `СЛИШКОМ БЫСТРО (${Math.round(this.speed)} м/с)! Отбой — заходите снова, тормозите до 25 м/с.`, type: 'danger' });
      game.audio.crash(); this.bus.emit('shake', 1.2);
      game.systems.hull.damage(over * 1.1, 'ЖЁСТКАЯ ПОСАДКА', game);
      this.distance = 150; this.speed *= 0.25; this.thrust = 0;
      if (game.state === 'end') return;
    }

    // ── без топлива и без хода — дрейф в никуда ──
    if (this.fuel <= 0 && this.speed < 2 && this.distance > 10) {
      this._drift += dt;
      if (this._drift > 1 && this._drift - dt <= 1) this.bus.emit('toast', { text: 'Топливо исчерпано. Корабль дрейфует…', type: 'danger' });
      if (this._drift > 4) game.defeat('ТОПЛИВО ИСЧЕРПАНО — ВЕЧНЫЙ ДРЕЙФ');
    } else this._drift = 0;
  }

  _cool(dt, F) { this.temp = Math.max(22, this.temp - F.coolRate * dt); this._sinceHit += dt; if (this._sinceHit > 4) this.shields = Math.min(100, this.shields + F.shieldRegen * dt); }

  /** Метеорит: сначала щиты, остаток — в корпус. Возвращает, чем приняли удар. */
  applyMeteor(dmg, game) {
    this._sinceHit = 0;
    const shieldPart = Math.min(this.shields, dmg);
    this.shields -= shieldPart;
    const hullPart = dmg - shieldPart;
    if (hullPart > 0) game.systems.hull.damage(hullPart, 'МЕТЕОРИТНЫЙ ПОТОК', game);
    return { shielded: hullPart === 0, shieldPart, hullPart };
  }
};