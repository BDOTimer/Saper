/* ═══════════════════════════════════════════════════════════════
   БОРТОВОЙ ПЛАНШЕТ
   Кто-то из прошлой смены оставил планшет на складе. Внутри —
   первая зацепка к коду калибровки. Подойдите и прочитайте.
   ═══════════════════════════════════════════════════════════════ */
IKAR.DatapadEntity = class DatapadEntity extends IKAR.Entity {
  constructor() {
    super({ id: 'datapad', x: 15.5, y: 14.5, label: 'ПЛАНШЕТ', heightScale: 0.72, glow: 'rgba(255,176,46,', radius: 0.3 });
  }

  prompt() { return '[E] ПРОЧИТАТЬ ПЛАНШЕТ'; }

  interact(game) { game.audio.interact(); game.revealClue(0); }

  draw(c, t) {
    c.clearRect(0, 0, 64, 96);
    c.fillStyle = '#22304a'; c.fillRect(20, 62, 24, 32);            // ящик-подставка
    c.fillStyle = '#2c405f'; c.fillRect(20, 62, 24, 4);
    c.fillStyle = '#0d1526'; c.fillRect(22, 40, 20, 24);            // планшет
    c.fillStyle = '#ffb02e'; c.fillRect(24, 42, 16, 20);
    c.fillStyle = '#3a2606';
    for (let i = 0; i < 4; i++) c.fillRect(26, 45 + i * 4, 8 + ((i * 5 + Math.floor(t * 2)) % 5), 2);
    c.fillStyle = `rgba(255,176,46,${(.3 + .2 * Math.sin(t * 5)).toFixed(2)})`;
    c.fillRect(20, 38, 24, 2);
  }
};