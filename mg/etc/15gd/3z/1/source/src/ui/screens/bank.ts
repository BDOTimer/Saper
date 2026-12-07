/**
 * ЭКРАН БАНКА (банкир в интерьере банка, P4).
 *
 * Выдача кредитов (кнопки сумм) и досрочное погашение. Платежи по графику
 * считает EconomySystem на 'day:started'; здесь только разовые операции.
 */
import type { GameState } from '../../types.js';
import type { EventBus, GameEvents } from '../../core/events.js';
import type { RuntimeState } from '../../state/runtime.js';
import { BANK } from '../../data/economy.js';

const fmt = new Intl.NumberFormat('ru-RU');

export class BankScreen {
  #root: HTMLElement;
  #body: HTMLElement;
  #open = false;

  constructor(
    private bus: EventBus<GameEvents>,
    host: HTMLElement,
    private runtime: RuntimeState,
    private state: () => GameState,
  ) {
    this.#root = document.createElement('div');
    this.#root.className = 'panel-overlay';
    this.#root.hidden = true;
    this.#root.innerHTML = `
      <div class="panel">
        <div class="panel-head"><b>${BANK.name}</b><span class="panel-esc">Esc</span></div>
        <div class="panel-body" id="bank-body"></div>
      </div>`;
    host.appendChild(this.#root);
    this.#body = this.#root.querySelector('#bank-body') as HTMLElement;

    this.bus.on('ui:bank', () => this.open());
    this.bus.on('save:loaded', () => {
      if (this.#open) this.close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.#open) this.close();
    });
  }

  open(): void {
    this.#open = true;
    this.runtime.modal = 'bank';
    this.render();
    this.#root.hidden = false;
  }

  close(): void {
    if (!this.#open) return;
    this.#open = false;
    if (this.runtime.modal === 'bank') this.runtime.modal = 'none';
    this.#root.hidden = true;
    this.bus.emit('dialogue:closed', {});
  }

  render(): void {
    const state = this.state();
    const parts: string[] = [];

    parts.push(`<div class="panel-money" id="bank-money"></div>`);
    parts.push(
      `<div class="panel-note">Ставка ${Math.round(BANK.ratePerDay * 100)}%/день на остаток долга. Платёж телом — ${fmt.format(Math.round(Math.min(...BANK.offers) / BANK.termDays))}+ ₽ в день (по каждому кредиту). Одновременно — до ${BANK.maxLoans} кредитов.</div>`,
    );

    parts.push(`<div class="panel-title">Взять кредит</div>`);
    parts.push(`<div class="bank-offers">`);
    for (const amount of BANK.offers) {
      const blocked = state.loans.length >= BANK.maxLoans;
      parts.push(
        `<button class="btn ${blocked ? '' : 'btn-primary'}" data-loan="${amount}" ${blocked ? 'disabled' : ''}>${fmt.format(amount)} ₽</button>`,
      );
    }
    parts.push(`</div>`);

    parts.push(`<div class="panel-title">Активные кредиты</div>`);
    if (!state.loans.length) {
      parts.push(`<div class="panel-empty">Долгов нет. Банк смотрит на вас с одобрением.</div>`);
    } else {
      for (const loan of state.loans) {
        parts.push(`
          <div class="loan-row">
            <div class="loan-info">
              <b>Долг: ${fmt.format(loan.remaining)} ₽</b>
              <span>из ${fmt.format(loan.principal)} ₽ · ставка ${Math.round(loan.ratePerDay * 100)}%/день</span>
            </div>
            <button class="btn btn-small" data-repay="${loan.id}" data-price="${loan.remaining}">Погасить — ${fmt.format(loan.remaining)} ₽</button>
          </div>`);
      }
    }

    this.#body.innerHTML = parts.join('');
    const moneyEl = this.#body.querySelector('#bank-money');
    if (moneyEl) {
      moneyEl.textContent = `${fmt.format(Math.round(state.money))} ₽`;
      (moneyEl as HTMLElement).classList.toggle('money-neg', state.money < 0);
    }

    for (const btn of [...this.#body.querySelectorAll('button')]) {
      btn.addEventListener('click', () => {
        if (btn.dataset.loan) this.bus.emit('bank:loan', { principal: Number(btn.dataset.loan) });
        else if (btn.dataset.repay) this.bus.emit('bank:repay', { loanId: btn.dataset.repay });
        this.render();
      });
    }
  }

  frame(state: GameState): void {
    if (!this.#open) return;
    const moneyEl = this.#body.querySelector('#bank-money');
    if (moneyEl) {
      moneyEl.textContent = `${fmt.format(Math.round(state.money))} ₽`;
      (moneyEl as HTMLElement).classList.toggle('money-neg', state.money < 0);
    }
    for (const btn of [...this.#body.querySelectorAll('button[data-price]')] as HTMLButtonElement[]) {
      btn.disabled = state.money < Number(btn.dataset.price);
    }
  }
}
