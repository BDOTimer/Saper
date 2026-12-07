/**
 * Диалог найма: модальная панель поверх HUD (ui/screens — экраны, а не системы).
 *
 * Поток событий: InteractionSystem → 'npc:talk' → открыть панель и заморозить
 * игру (runtime.dialogueOpen). Кнопка «Нанять» → 'team:hire' → TeamSystem
 * публикует 'team:hired' → панель закрывается сама. Кнопка «Позже»/Esc →
 * 'dialogue:closed' → InteractionSystem пересканирует радиус.
 *
 * Игра ввода не читает — только шина; state мутирует только TeamSystem.
 */
import type { GameState } from '../../types.js';
import type { EventBus, GameEvents } from '../../core/events.js';
import type { RuntimeState } from '../../state/runtime.js';
import { SPEC_META, levelQuote } from '../../data/candidates.js';

export class DialogueScreen {
  #root: HTMLElement;
  #specEl: HTMLElement;
  #nameEl: HTMLElement;
  #statsEl: HTMLElement;
  #quoteEl: HTMLElement;
  #hireBtn: HTMLButtonElement;
  #laterBtn: HTMLButtonElement;
  #candidate: GameState['candidates'][number] | null = null;
  #open = false;

  constructor(
    private bus: EventBus<GameEvents>,
    host: HTMLElement,
    private runtime: RuntimeState,
    /** Доступ к актуальному состоянию (пул кандидатов после загрузки сейва). */
    private state: () => GameState,
  ) {
    this.#root = document.createElement('div');
    this.#root.className = 'dialogue-overlay';
    this.#root.hidden = true;
    this.#root.innerHTML = `
      <div class="dialogue-panel" role="dialog" aria-modal="true">
        <div class="dialogue-head">
          <span class="dialogue-spec" id="dlg-spec"></span>
          <b class="dialogue-name" id="dlg-name"></b>
          <span class="dialogue-esc">Esc</span>
        </div>
        <div class="dialogue-stats" id="dlg-stats"></div>
        <div class="dialogue-quote" id="dlg-quote"></div>
        <div class="dialogue-actions">
          <button class="primary" id="dlg-hire"></button>
          <button id="dlg-later">Позже</button>
        </div>
      </div>
    `;
    host.appendChild(this.#root);

    this.#specEl = this.#root.querySelector('#dlg-spec') as HTMLElement;
    this.#nameEl = this.#root.querySelector('#dlg-name') as HTMLElement;
    this.#statsEl = this.#root.querySelector('#dlg-stats') as HTMLElement;
    this.#quoteEl = this.#root.querySelector('#dlg-quote') as HTMLElement;
    this.#hireBtn = this.#root.querySelector('#dlg-hire') as HTMLButtonElement;
    this.#laterBtn = this.#root.querySelector('#dlg-later') as HTMLButtonElement;

    this.#hireBtn.addEventListener('click', () => {
      if (this.#candidate) this.bus.emit('team:hire', { candidateId: this.#candidate.id });
    });
    this.#laterBtn.addEventListener('click', () => this.close());

    bus.on('npc:talk', ({ candidateId }) => this.open(candidateId));
    bus.on('team:hired', () => this.close());
    bus.on('save:loaded', () => {
      if (this.#open) this.close(); // сейв мог сменить состав кандидатов
    });

    // Esc — отмена. Слушаем только пока диалог открыт.
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.#open) this.close();
    });
  }

  open(candidateId: string): void {
    const candidate = this.state().candidates.find((c) => c.id === candidateId) ?? null;
    if (!candidate) return;

    this.#candidate = candidate;
    this.#open = true;
    this.runtime.modal = 'hire';

    const meta = SPEC_META[candidate.spec];
    this.#specEl.textContent = meta.label;
    this.#specEl.style.background = meta.css;
    this.#nameEl.textContent = candidate.name;
    this.#statsEl.innerHTML =
      `<span>Уровень ${candidate.level}/5</span>` +
      `<span>Настрой ${candidate.morale}%</span>` +
      `<span>${candidate.salary} ₽/день</span>`;
    this.#quoteEl.textContent = levelQuote(candidate.level);
    this.#hireBtn.textContent = `Нанять · ${candidate.salary} ₽/день`;

    // Промпт «E» под панелью не нужен.
    this.runtime.interactTarget = null;
    this.bus.emit('interact:target', { target: null });

    this.#root.hidden = false;
  }

  close(): void {
    if (!this.#open) return;
    this.#open = false;
    this.#candidate = null;
    if (this.runtime.modal === 'hire') this.runtime.modal = 'none';
    this.#root.hidden = true;
    this.bus.emit('dialogue:closed', {});
  }
}
