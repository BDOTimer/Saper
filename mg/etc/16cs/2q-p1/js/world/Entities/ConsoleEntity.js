/* ═══════════════════════════════════════════════════════════════
   ПУЛЬТ ПИЛОТА
   Главное место рейса. Пока замок калибровки закрыт — экран горит
   красным и приглашает взломать код. После взлома экран зеленеет,
   и то же самое E сажает вас в кресло пилота.
   ═══════════════════════════════════════════════════════════════ */
IKAR.ConsoleEntity = class ConsoleEntity extends IKAR.Entity {
  constructor() {
    super({ id: 'console', x: 10.5, y: 2.45, label: 'ПУЛЬТ ПИЛОТА', heightScale: 0.95, glow: 'rgba(63,217,255,', radius: 0.42 });
  }

  prompt(game) {
    return game.flags.codeSolved ? '[E] СЕСТЬ ЗА УПРАВЛЕНИЕ' : '[E] ВЗЛОМАТЬ КАЛИБРОВКУ';
  }

  interact(game) {
    if (!game.flags.codeSolved) game.openCalibration();
    else game.seat();
  }

  draw(c, t) {
    c.clearRect(0, 0, 64, 96);
    const open = this._solved;
    // тумба пульта
    c.fillStyle = '#1a2740'; c.fillRect(8, 52, 48, 44);
    c.fillStyle = '#243a5c'; c.fillRect(8, 52, 48, 5);
    // наклонный экран: красный замок / зелёный допуск, со сканирующей строкой
    c.fillStyle = '#0d1526'; c.fillRect(12, 14, 40, 36);
    c.fillStyle = open ? '#0d3323' : '#33101a'; c.fillRect(15, 17, 34, 30);
    c.fillStyle = open ? '#43ff9e' : '#ff4257';
    for (let i = 0; i < 4; i++) c.fillRect(18, 21 + i * 6, 12 + ((i * 7 + Math.floor(t * 3)) % 16), 2);
    c.fillStyle = open ? 'rgba(67,255,158,.5)' : 'rgba(255,66,87,.5)';
    c.fillRect(15, 17 + (Math.floor(t * 14) % 30), 34, 1);
    // кнопки на тумбе
    for (let i = 0; i < 5; i++) { c.fillStyle = i === 2 ? '#ffb02e' : '#3fd9ff'; c.fillRect(13 + i * 8, 62, 4, 3); }
    c.fillStyle = '#ffb02e'; c.fillRect(13, 72, 12, 3);
    // кресло пилота
    c.fillStyle = '#2b3d5e'; c.fillRect(24, 78, 16, 6); c.fillRect(28, 84, 8, 12);
    this._solved = open;
  }

  refresh(t, game) { this._solved = game.flags.codeSolved; this.draw(this.sctx, t); }
};