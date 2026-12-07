/**
 * ЭКОНОМИКА: расчётный час на 'day:started' (P4).
 *
 * Каждый игровой день: зарплаты команды, аренда цеха, платежи по кредитам
 * (ставка + тело), продажи выпущенных игр (доход = база × жанр × качество ×
 * репутация × затухание − доля издателя), мораль команды (апгрейды цеха и
 * «выгорание на проде»), флаги банкротства.
 *
 * Порядок внутри расчётного часа фиксирован: продажи → зарплаты/аренда →
 * кредиты → мораль → банкротство.
 */
import type { GameState } from '../types.js';
import { GENRES, SCALES } from '../data/genres.js';
import { publisherById } from '../data/publishers.js';
import { BANK } from '../data/economy.js';
import { CONFIG } from '../data/config.js';
import type { EventBus, GameEvents } from '../core/events.js';

export class EconomySystem {
  readonly id = 'economy';

  constructor(
    private bus: EventBus<GameEvents>,
    private state: GameState,
  ) {
    this.bus.on('day:started', ({ day }) => this.#settle(day));
  }

  update(): void {
    // Вся экономика — событийная, на стыке суток.
  }

  #settle(day: number): void {
    const state = this.state;
    let income = 0;
    let expenses = 0;

    // --- Продажи выпущенных игр ---
    for (const g of state.games) {
      if (g.status !== 'released' || g.salesDaysLeft <= 0) continue;
      const scale = SCALES[g.scale];
      const genre = GENRES[g.genreId];
      const contract = g.contractId ? state.contracts.find((c) => c.id === g.contractId) : null;
      const pub = publisherById(contract?.publisherId ?? '');

      const dayIndex = scale.salesDays - g.salesDaysLeft;
      const decay = 1 - (dayIndex / scale.salesDays) * 0.7;
      const gross = Math.round(
        scale.baseSales *
          genre.popularity *
          (pub?.salesMult ?? 1) *
          (0.35 + (g.quality / 100) * 1.6) *
          (0.65 + (state.reputation / 100) * 0.7) *
          decay *
          (0.9 + Math.random() * 0.2),
      );
      const cut = Math.round(gross * (contract?.royaltyPct ?? 0.4));
      const net = gross - cut;
      state.money += net;
      state.flags.earnedTotal = (Number(state.flags.earnedTotal) || 0) + net;
      income += net;
      state.sales.push({ day, gameId: g.id, gross, publisherCut: cut });

      g.salesDaysLeft--;
      if (g.salesDaysLeft <= 0) {
        g.status = 'archived';
        if (contract) contract.status = 'paid';
        const totalNet = state.sales
          .filter((s) => s.gameId === g.id)
          .reduce((s, x) => s + x.gross - x.publisherCut, 0);
        state.reputation = clamp(
          state.reputation + (g.quality >= 70 ? 6 : g.quality >= 45 ? 3 : 1),
          0,
          100,
        );
        this.bus.emit('notify', {
          text: `Продажи «${g.title}» завершены: заработано ${fmtMoney(totalNet)} ₽.`,
          kind: 'good',
        });
      }
    }

    // --- Зарплаты и аренда ---
    for (const d of state.team) expenses += d.salary;
    if (state.workshop?.owned) expenses += state.workshop.rentPerDay;
    state.money -= expenses;

    // --- Кредиты: проценты на остаток + платёж телом ---
    const stillOwing: typeof state.loans = [];
    for (const loan of state.loans) {
      loan.remaining = Math.round(loan.remaining * (1 + loan.ratePerDay));
      const body = Math.min(loan.remaining, Math.round(loan.principal / BANK.termDays));
      loan.remaining -= body;
      expenses += body;
      state.money -= body;
      if (loan.remaining > 0) stillOwing.push(loan);
      else
        this.bus.emit('notify', {
          text: 'Кредит полностью погашен. Банк доволен.',
          kind: 'good',
        });
    }
    state.loans = stillOwing;

    // --- Мораль команды ---
    const upBonus = state.workshop?.upgrades ?? [];
    const boost =
      (upBonus.includes('coffee') ? 5 : 0) + (upBonus.includes('decor') ? 3 : 0);
    const crunch = state.production ? 6 : 0;
    for (const d of state.team) {
      const drift = (60 - d.morale) * 0.15;
      d.morale = Math.round(clamp(d.morale + drift + boost - crunch, 0, 100));
    }

    // --- Итоги дня ---
    if (income > 0) {
      this.bus.emit('notify', {
        text: `День ${day}: продажи +${fmtMoney(income)} ₽, расходы −${fmtMoney(expenses)} ₽.`,
        kind: 'info',
      });
    } else if (expenses > 0) {
      this.bus.emit('notify', {
        text: `День ${day}: расходы −${fmtMoney(expenses)} ₽ (зарплаты, аренда, кредиты).`,
        kind: 'warn',
      });
    }

    // --- Долг и банкротство ---
    if (state.money < 0 && !state.flags.debtWarned) {
      state.flags.debtWarned = true;
      this.bus.emit('economy:debt', { money: state.money });
      this.bus.emit('notify', {
        text: 'Деньги в минусе! Погасите долги, возьмите кредит или сократите команду.',
        kind: 'warn',
      });
    }
    if (state.money >= 0) state.flags.debtWarned = false;
    if (state.money < -CONFIG.time.bankruptDebt && !state.flags.bankrupt) {
      state.flags.bankrupt = true;
      this.bus.emit('game:bankrupt', {});
    }
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function fmtMoney(v: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.round(Math.abs(v)));
}
