/* ═══════════════════════════════════════════════════════════════
   РЕАКТОР
   Сердце корабля: дышит циановыми кольцами и щедро делится
   радиацией, если вы зашли без скафандра. На корпусе выцарапана
   зацепка к коду — осмотрите его (лучше в скафандре).
   ═══════════════════════════════════════════════════════════════ */
IKAR.ReactorEntity = class ReactorEntity extends IKAR.Entity {
  constructor() {
    super({ id: 'reactor', x: 4.0, y: 12.5, label: 'РЕАКТОР', heightScale: 1.45, glow: 'rgba(63,217,255,', radius: 0.5 });
  }

  prompt() { return '[E] ОСМОТРЕТЬ РЕАКТОР'; }

  interact(game) {
    game.audio.interact();
    game.revealClue(1);
    game.toast(game.player.suit
      ? 'Скафандр держит радиацию. На корпусе реактора — выцарапанные цифры.'
      : 'Счётчик Гейгера трещит! بهتر уйти — или надеть скафандр на складе.', 'warn');
  }

  draw(c, t) {
    c.clearRect(0, 0, 64, 96);
    c.fillStyle = '#12202f'; c.fillRect(14, 4, 36, 88);          // колонна
    c.fillStyle = '#0b1520'; c.fillRect(14, 4, 6, 88);
    const pulse = .55 + .45 * Math.sin(t * 3);
    for (let i = 0; i < 5; i++) {                                 // дышащие кольца сердечника
      c.fillStyle = `rgba(63,217,255,${(.35 + .5 * pulse).toFixed(2)})`;
      c.fillRect(18, 12 + i * 15, 28, 5);
    }
    c.fillStyle = `rgba(180,245,255,${(.5 * pulse).toFixed(2)})`; c.fillRect(26, 8, 12, 80);
    c.fillStyle = '#ffb02e';                                      // предупреждающая юбка
    for (let i = 0; i < 4; i++) c.fillRect(14 + i * 10, 88, 5, 6);
    c.fillStyle = '#0d1526'; c.fillRect(10, 0, 44, 5);
  }
};