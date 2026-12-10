/* ═══════════════════════════════════════════════════════════════
   СМЕНА ЭКРАНОВ
   Гарантирует, что поверх игры живёт только один большой экран:
   открылся замок — меню ушло; пауза — замок спрятан. Никаких
   «двух пауз» и потерянных кнопок.
   ═══════════════════════════════════════════════════════════════ */
IKAR.ScreenManager = class ScreenManager {
  constructor() { this.screens = {}; this.current = null; }
  register(name, screen) { this.screens[name] = screen; }
  open(name, ...args) {
    this.closeAll();
    this.current = this.screens[name];
    if (this.current) this.current.open(...args);
  }
  closeAll() {
    for (const k in this.screens) this.screens[k].close();
    this.current = null;
  }
  update(dt, game) { if (this.current) this.current.update(dt, game); }
};