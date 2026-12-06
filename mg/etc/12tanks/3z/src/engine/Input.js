// ===== Ввод: клавиатура + мышь (движение, прицел, колесо, кнопки) =====
export class Input {
  constructor(domElement) {
    this.keys = new Set();          // удерживаемые клавиши (KeyboardEvent.code)
    this.justPressed = new Set();   // нажатые в текущем кадре
    this.mouse = { ndcX: 0, ndcY: 0, clientX: innerWidth / 2, clientY: innerHeight / 2, down: false };
    this.wheelAcc = 0;              // накопленное движение колеса
    this.dom = domElement;

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.justPressed.add(e.code);
      // Не даём прокручивать страницу пробелом/стрелками
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; });

    addEventListener('mousemove', (e) => {
      this.mouse.clientX = e.clientX;
      this.mouse.clientY = e.clientY;
      this.mouse.ndcX = (e.clientX / innerWidth) * 2 - 1;
      this.mouse.ndcY = -(e.clientY / innerHeight) * 2 + 1;
    });
    addEventListener('mousedown', (e) => { if (e.button === 0) this.mouse.down = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.down = false; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { this.wheelAcc += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  }

  isDown(...codes) { return codes.some(c => this.keys.has(c)); }
  pressed(...codes) { return codes.some(c => this.justPressed.has(c)); }

  /** Вектор движения корпуса: W/S — вперёд-назад, A/D — поворот (-1..1) */
  moveAxes() {
    let fwd = 0, turn = 0;
    if (this.isDown('KeyW', 'ArrowUp')) fwd += 1;
    if (this.isDown('KeyS', 'ArrowDown')) fwd -= 1;
    if (this.isDown('KeyA', 'ArrowLeft')) turn += 1;
    if (this.isDown('KeyD', 'ArrowRight')) turn -= 1;
    return { fwd, turn };
  }

  /** Наклон пушки: -1 поднять, +1 опустить (колесо мыши или Q/E) */
  pitchAxis() {
    let p = 0;
    if (this.isDown('KeyQ')) p -= 1;
    if (this.isDown('KeyE')) p += 1;
    p += this.wheelAcc;
    return p;
  }

  /** Вызывается в конце кадра — очищает «однокадровые» события */
  endFrame() {
    this.justPressed.clear();
    this.wheelAcc = 0;
  }
}
