/* ═══════════════════════════════════════════════════════════════
   ЗВЁЗДНАЯ КАРТА
   Настенная панель в кокпите: курс на ЭОС-9 и третья зацепка к
   коду. Изучив карту, вы узнаете, куда лететь, — и телеметрия
   пульта начнёт показывать расстояние до планеты.
   ═══════════════════════════════════════════════════════════════ */
IKAR.StarChartEntity = class StarChartEntity extends IKAR.Entity {
  constructor() {
    super({ id: 'chart', x: 14.25, y: 3.5, label: 'ЗВЁЗДНАЯ КАРТА', heightScale: 0.8, zOffset: 0.45, glow: 'rgba(255,90,209,', radius: 0.3 });
  }

  prompt() { return '[E] ИЗУЧИТЬ ЗВЁЗДНУЮ КАРТУ'; }

  interact(game) {
    game.audio.interact();
    game.revealClue(2);
    if (!game.flags.navKnown) {
      game.flags.navKnown = true;
      game.toast(`Курс на ${IKAR.Config.PLANET.name}: пеленг 045°, тангаж +10°. Телеметрия обновлена.`, 'info');
    }
  }

  draw(c, t) {
    c.clearRect(0, 0, 64, 96);
    c.fillStyle = '#101a30'; c.fillRect(6, 18, 52, 56);
    c.fillStyle = '#22304a'; c.fillRect(6, 18, 52, 3); c.fillRect(6, 71, 52, 3);
    c.fillStyle = '#070c16'; c.fillRect(9, 24, 46, 44);
    const stars = [[14,30],[22,42],[30,28],[38,52],[46,34],[26,58],[44,60],[18,52]];
    for (const [x, y] of stars) { c.fillStyle = 'rgba(215,230,247,.8)'; c.fillRect(x, y, 1.5, 1.5); }
    c.strokeStyle = 'rgba(255,90,209,.7)'; c.beginPath();           // маршрут к планете
    c.moveTo(14, 60); c.lineTo(30, 44); c.lineTo(46, 30); c.stroke();
    const p = .6 + .4 * Math.sin(t * 2.5);
    c.fillStyle = `rgba(67,255,158,${p.toFixed(2)})`; c.beginPath(); c.arc(46, 30, 4, 0, 7); c.fill();
    c.fillStyle = '#3fd9ff'; c.fillRect(12, 58, 4, 4);
  }
};