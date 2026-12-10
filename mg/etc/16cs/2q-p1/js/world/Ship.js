/* ═══════════════════════════════════════════════════════════════
   КОРАБЛЬ КАК ЕДИНОЕ ЦЕЛОЕ
   Собирает палубу и все предметы, знает, что находится рядом с
   вами и что из этого готов к взаимодействию. Когда вы стоите
   перед пультом и видите «[E] …» — это ответ корабля отсюда.
   ═══════════════════════════════════════════════════════════════ */
IKAR.Ship = class Ship {
  constructor() {
    this.map = new IKAR.ShipMap();
    this.entities = [
      new IKAR.ConsoleEntity(), new IKAR.ReactorEntity(), new IKAR.SuitLockerEntity(),
      new IKAR.DatapadEntity(), new IKAR.StarChartEntity(), new IKAR.BunkEntity(),
    ];
  }

  reset() { /* предметы оживают заново каждый рейс через refresh() */ }

  update(t, game) { for (const e of this.entities) e.refresh(t, game); }

  /** Ближайший предмет, на который вы смотрите: для подсказки и для E. */
  nearestInteractable(player, game) {
    let best = null, bestD = 1.75;
    const dx0 = Math.cos(player.angle), dy0 = Math.sin(player.angle);
    for (const e of this.entities) {
      if (!e.canInteract(game)) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > bestD) continue;
      const facing = d < 0.5 ? 1 : (dx * dx0 + dy * dy0) / d;
      if (facing < 0.3) continue;
      best = e; bestD = d;
    }
    return best;
  }
};