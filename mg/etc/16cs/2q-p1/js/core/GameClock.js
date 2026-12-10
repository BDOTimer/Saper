/* ═══════════════════════════════════════════════════════════════
   СЕРДЦЕБИЕНИЕ РЕЙСА
   Один ровный пульс на всю игру: каждый кадр корабль чуть-чуть
   живёт — остывает двигатель, дрейфуют звёзды, тикает таймер.
   Даже если вкладка «задумалась», время не прыгнет и вас не
   телепортирует в стену.
   ═══════════════════════════════════════════════════════════════ */
IKAR.GameClock = class GameClock {
  constructor(tick) {
    this.tick = tick;
    this.total = 0;          // сколько секунд длится сама смена (для анимаций)
    this.last = 0;
    this.running = false;
    this._raf = 0;
    this._loop = this._loop.bind(this);
  }

  start() {
    if (this.running) return;   // сердце не заводим дважды
    this.running = true;
    this.last = performance.now();
    this._raf = requestAnimationFrame(this._loop);
  }

  _loop(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this.last) / 1000); // защита от «прыжков времени»
    this.last = now;
    this.total += dt;
    this.tick(dt, this.total);
    this._raf = requestAnimationFrame(this._loop);
  }
};