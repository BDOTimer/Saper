/**
 * Затемнение при смене сцены (город ⇄ интерьер): мгновенно накрывает экран
 * и плавно отпускает — телепорт игрока читается как «смена декораций».
 */
import type { EventBus, GameEvents } from '../core/events.js';

export class SceneFade {
  #el: HTMLElement;
  #timer = 0;

  constructor(bus: EventBus<GameEvents>, host: HTMLElement) {
    this.#el = document.createElement('div');
    this.#el.className = 'scene-fade';
    host.appendChild(this.#el);
    bus.on('scene:changed', () => this.#flash());
  }

  #flash(): void {
    window.clearTimeout(this.#timer);
    this.#el.classList.add('visible');
    this.#timer = window.setTimeout(() => this.#el.classList.remove('visible'), 140);
  }
}
