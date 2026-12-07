/**
 * ЭКРАН БАНКРОТСТВА (P4): долги превысили порог — конец компании.
 * Единственный выход — начать заново (сейв стирается).
 */
import type { EventBus, GameEvents } from '../../core/events.js';
import type { RuntimeState } from '../../state/runtime.js';
import { clearSave } from '../../core/save.js';

export class BankruptScreen {
  #root: HTMLElement;

  constructor(
    bus: EventBus<GameEvents>,
    host: HTMLElement,
    private runtime: RuntimeState,
  ) {
    this.#root = document.createElement('div');
    this.#root.className = 'bankrupt-overlay';
    this.#root.hidden = true;
    this.#root.innerHTML = `
      <div class="bankrupt-panel">
        <div class="bankrupt-title">БАНКРОТСТВО</div>
        <div class="bankrupt-text">
          Кредиторы забрали мебель, серверы и даже кофемашину.
          «Мастерская Игр — 26» закрылась, но город помнит всё.
        </div>
        <button class="btn btn-primary" id="bankrupt-restart">Начать заново</button>
      </div>`;
    host.appendChild(this.#root);

    bus.on('game:bankrupt', () => {
      this.runtime.modal = 'bankrupt';
      this.#root.hidden = false;
    });

    const restart = this.#root.querySelector('#bankrupt-restart') as HTMLButtonElement;
    restart.addEventListener('click', () => {
      clearSave();
      window.location.reload();
    });
  }
}
