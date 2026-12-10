/* ═══════════════════════════════════════════════════════════════
   БОРТОВЫЕ СИСТЕМЫ
   Три невидимых вахтенных: реактор даёт питание, жизнеобеспечение
   бережёт кислород, корпус держит удары. Если что-то из них
   сдаётся — вы узнаете первым: по приборам, вспышкам и звуку.
   ═══════════════════════════════════════════════════════════════ */

/** Общий вахтенный: у каждой системы есть сброс в начале рейса и свой такт. */
IKAR.ShipSystem = class ShipSystem {
  constructor(name) { this.name = name; }
  reset() {}
  update() {}
};

/** Реактор: пока он активен — корабль жив. Питание слегка дышит на приборах. */
IKAR.ReactorSystem = class ReactorSystem extends IKAR.ShipSystem {
  constructor() { super('РЕАКТОР'); this.reset(); }
  reset() { this.power = 100; this.active = true; }
  update(dt, game) {
    this.power = 97.5 + Math.sin(game.animTime * 1.7) * 1.2 + Math.random() * 0.8;
    this.status = game.systems.hull.hull < 30 ? 'НЕСТАБИЛЕН' : 'АКТИВЕН';
  }
};

/** Кислород: течёт из пробоин и выгорает у реактора без скафандра. На нуле — удушье. */
IKAR.LifeSupportSystem = class LifeSupportSystem extends IKAR.ShipSystem {
  constructor() { super('O2'); this.reset(); }
  reset() { this.o2 = 100; this._warned = false; }
  update(dt, game) {
    const hull = game.systems.hull.hull;
    let drain = 0;
    if (hull < 55) drain += (55 - hull) * 0.02;                       // пробоины подсасывают воздух
    if (game.state === 'walk' && game.ship.map.roomAt(game.player.x, game.player.y) === 'РЕАКТОРНЫЙ ОТСЕК' && !game.player.suit)
      drain += 1.1;                                                    // реакторный отсек без защиты
    this.o2 = Math.max(0, Math.min(100, this.o2 - drain * dt + (drain === 0 ? 0.5 * dt : 0)));
    if (this.o2 < 25 && !this._warned) { this._warned = true; game.toast('Кислород на исходе! Ищите утечку или покиньте опасный отсек.', 'danger'); game.audio.fuelWarn(); }
    if (this.o2 >= 40) this._warned = false;
    if (this.o2 <= 0) game.player.damage(4 * dt, 'УДУШЬЕ', game);
  }
};

/** Корпус: прочность борта. Каждый удар — красная вспышка и тряска. На нуле рейс окончен. */
IKAR.HullSystem = class HullSystem extends IKAR.ShipSystem {
  constructor(bus) { super('КОРПУС'); this.bus = bus; this.reset(); }
  reset() { this.hull = 100; }
  damage(n, cause, game) {
    if (n <= 0 || this.hull <= 0) return;
    this.hull = Math.max(0, this.hull - n);
    this.bus.emit('hull:hit', { amount: n, cause });
    if (this.hull <= 0) game.defeat('КОРПУС РАЗРУШЕН: ' + cause);
  }
};