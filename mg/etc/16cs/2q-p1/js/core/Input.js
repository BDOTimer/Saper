/* ═══════════════════════════════════════════════════════════════
   ВАШИ РУКИ
   Всё, что вы нажимаете, крутите и тянете, попадает сюда: клавиши
   (в любой раскладке — WASD и ЦЫФВ это одно и то же), мышь для
   обзора, колесо для камеры. Если браузер не даёт «захватить»
   мышь — обзор работает перетаскиванием, вы ничего не заметите.
   ═══════════════════════════════════════════════════════════════ */
IKAR.Input = class Input {
  constructor(canvas, bus) {
    this.canvas = canvas; this.bus = bus;
    this.keys = new Set(); this.pressed = new Set();
    this.downAt = new Map(); this.released = new Map();
    this.lookDX = 0; this.lookDY = 0; this.wheel = 0;
    this.dragging = false; this.locked = false;
    this.coarse = matchMedia('(pointer: coarse)').matches;
    this.virtual = { mx: 0, my: 0, lx: 0, ly: 0, thrust: 0, brake: false, sprint: false };
    this._bind();
  }

  _bind() {
    addEventListener('keydown', e => {
      if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) { this.pressed.add(e.code); this.downAt.set(e.code, performance.now()); }
      this.keys.add(e.code);
      this.bus.emit('any-key');
    });
    addEventListener('keyup', e => {
      this.keys.delete(e.code);
      const t = this.downAt.get(e.code);
      if (t !== undefined) this.released.set(e.code, (performance.now() - t) / 1000);
    });
    addEventListener('blur', () => { this.keys.clear(); this.dragging = false; });

    this.canvas.addEventListener('mousedown', e => {
      if (e.button === 0) { this.dragging = true; this.bus.emit('canvas-click'); }
    });
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('mousemove', e => {
      if (this.locked || this.dragging) { this.lookDX += e.movementX; this.lookDY += e.movementY; }
    });
    this.canvas.addEventListener('wheel', e => { e.preventDefault(); this.wheel += Math.sign(e.deltaY); }, { passive: false });
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.canvas.addEventListener('touchstart', () => this.bus.emit('canvas-click'), { passive: true });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      this.bus.emit('pointerlock', this.locked);
    });
    document.addEventListener('pointerlockerror', () => { this.locked = false; });
  }

  /** Захват мыши для свободного обзора — просим бережно, без ошибок наружу. */
  requestLock() {
    if (this.coarse || this.locked) return;
    try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
  }
  exitLock() { if (this.locked) { try { document.exitPointerLock(); } catch (_) {} } }

  isDown(code) { return this.keys.has(code); }
  wasPressed(code) { if (this.pressed.has(code)) { this.pressed.delete(code); return true; } return false; }
  /** Сколько секунд клавишу держали — так «короткое E» означает «встать». */
  consumeRelease(code) {
    const v = this.released.get(code);
    this.released.delete(code);
    return v === undefined ? null : v;
  }
  /** Виртуальное нажатие с сенсорной кнопки — как настоящая клавиша. */
  pressVirtual(code) { this.pressed.add(code); this.bus.emit('any-key'); }

  consumeLook() { const r = { dx: this.lookDX, dy: this.lookDY }; this.lookDX = this.lookDY = 0; return r; }
  consumeWheel() { const w = this.wheel; this.wheel = 0; return w; }
  endFrame() { this.pressed.clear(); }
};