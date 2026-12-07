/**
 * Ввод: клавиатура → карта действий.
 *
 * Логика никогда не читает event.keyCode напрямую — только действия
 * ('up', 'run', 'interact'...), поэтому мобильный стик/геймпад позже
 * просто подменят источник действий. wasPressed() «съедает» нажатие
 * при чтении — edge-триггер безопасен при нескольких тиках за кадр.
 */

export type Action =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'run'
  | 'interact'
  | 'save'
  | 'load';

/** Клавиша → действие. */
const KEYMAP: Record<string, Action> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'run',
  ShiftRight: 'run',
  KeyE: 'interact',
  F9: 'save',
  F10: 'load',
};

export class InputManager {
  #down = new Set<Action>();
  #pressed = new Set<Action>();
  #attached = false;

  #onKeyDown = (e: KeyboardEvent) => {
    const action = KEYMAP[e.code];
    if (!action) return;
    // Стрелки и F-клавиши не должны скроллить страницу/делать системные дела.
    e.preventDefault();
    if (!e.repeat) this.#pressed.add(action);
    this.#down.add(action);
  };

  #onKeyUp = (e: KeyboardEvent) => {
    const action = KEYMAP[e.code];
    if (!action) return;
    this.#down.delete(action);
  };

  #onBlur = () => {
    // Потеря фокуса не должна «залипать» клавиши.
    this.#down.clear();
    this.#pressed.clear();
  };

  attach(): void {
    if (this.#attached) return;
    this.#attached = true;
    window.addEventListener('keydown', this.#onKeyDown);
    window.addEventListener('keyup', this.#onKeyUp);
    window.addEventListener('blur', this.#onBlur);
  }

  detach(): void {
    if (!this.#attached) return;
    this.#attached = false;
    window.removeEventListener('keydown', this.#onKeyDown);
    window.removeEventListener('keyup', this.#onKeyUp);
    window.removeEventListener('blur', this.#onBlur);
  }

  isDown(action: Action): boolean {
    return this.#down.has(action);
  }

  /** Однократное нажатие: true один раз на физическое нажатие. */
  wasPressed(action: Action): boolean {
    if (this.#pressed.has(action)) {
      this.#pressed.delete(action);
      return true;
    }
    return false;
  }

  /**
   * Сброс буфера однократных нажатий в КОНЦЕ тика логики.
   *
   * Без этого нажатие, сделанное вдали от цели («привычное» E заранее),
   * зависает в очереди и срабатывает позже, когда игрок случайно войдёт
   * в радиус любого интерактива. Движок вызывает это после всех систем.
   */
  endTick(): void {
    this.#pressed.clear();
  }

  /** Оси движения: x — вправо/влево, z — вниз/вверх (экранные оси). */
  axis(): { x: number; z: number } {
    const x = (this.#down.has('right') ? 1 : 0) - (this.#down.has('left') ? 1 : 0);
    const z = (this.#down.has('down') ? 1 : 0) - (this.#down.has('up') ? 1 : 0);
    return { x, z };
  }
}
