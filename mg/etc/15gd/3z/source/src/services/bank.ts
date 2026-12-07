/**
 * СЕРВИС БАНКА: выдача и досрочное погашение кредитов (P4).
 *
 * Модель долга (systems/economy.ts): каждый день остаток растёт на ставку,
 * затем списывается платёж телом (principal / termDays). Здесь — только
 * выдача (сразу деньги) и досрочное погашение (сразу весь остаток).
 */
import type { GameState } from '../types.js';
import type { EventBus, GameEvents } from '../core/events.js';
import { BANK } from '../data/economy.js';

export class BankService {
  constructor(
    private bus: EventBus<GameEvents>,
    private state: GameState,
  ) {
    this.bus.on('bank:loan', ({ principal }) => this.#loan(principal));
    this.bus.on('bank:repay', ({ loanId }) => this.#repay(loanId));
  }

  #loan(principal: number): void {
    const state = this.state;
    if (state.loans.length >= BANK.maxLoans) {
      this.bus.emit('notify', {
        text: `Больше ${BANK.maxLoans} кредитов одновременно банк не даёт.`,
        kind: 'warn',
      });
      return;
    }
    state.loans.push({
      id: `ln_${state.time.day}_${Math.floor(Math.random() * 9000 + 1000)}`,
      principal,
      ratePerDay: BANK.ratePerDay,
      remaining: Math.round(principal * (1 + BANK.ratePerDay)),
    });
    state.money += principal;
    this.bus.emit('notify', {
      text: `Кредит ${principal} ₽ выдан. Ставка ${Math.round(BANK.ratePerDay * 100)}%/день, платёж ~${Math.round(principal / BANK.termDays)} ₽/день.`,
      kind: 'good',
    });
  }

  #repay(loanId: string): void {
    const state = this.state;
    const loan = state.loans.find((l) => l.id === loanId);
    if (!loan) return;
    if (state.money < loan.remaining) {
      this.bus.emit('notify', {
        text: `Не хватает на досрочное погашение: долг ${loan.remaining} ₽.`,
        kind: 'warn',
      });
      return;
    }
    state.money -= loan.remaining;
    state.loans = state.loans.filter((l) => l.id !== loanId);
    this.bus.emit('notify', { text: 'Кредит погашен досрочно.', kind: 'good' });
  }
}
