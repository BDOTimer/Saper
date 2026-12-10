/* ═══════════════════════════════════════════════════════════════
   КОЙКА
   Короткий отдых в каюте: пара секунд тишины — и здоровье с
   силами возвращаются. Полезно после прогулки к реактору.
   ═══════════════════════════════════════════════════════════════ */
IKAR.BunkEntity = class BunkEntity extends IKAR.Entity {
  constructor() {
    super({ id: 'bunk', x: 7.3, y: 23.2, label: 'КОЙКА', heightScale: 0.55, radius: 0.45 });
  }

  prompt() { return '[E] ОТДОХНУТЬ'; }
  canInteract(game) { return !game.resting; }
  interact(game) { game.startRest(); }

  draw(c) {
    c.clearRect(0, 0, 64, 96);
    c.fillStyle = '#22304a'; c.fillRect(6, 62, 52, 8);              // рама
    c.fillStyle = '#2c405f'; c.fillRect(6, 70, 5, 24); c.fillRect(53, 70, 5, 24);
    c.fillStyle = '#31517a'; c.fillRect(8, 54, 48, 10);             // матрас
    c.fillStyle = '#1f7a4d'; c.fillRect(10, 50, 14, 8);             // подушка
    c.fillStyle = '#3fd9ff'; c.fillRect(24, 54, 30, 3);             // плед с полосой
  }
};