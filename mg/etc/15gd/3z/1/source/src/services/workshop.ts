/**
 * СЕРВИС ЦЕХА: покупка, компьютеры, слоты, старт/отмена производства,
 * апгрейды и уровни (P3/P6).
 *
 * Событийный сервис: команды приходят от экрана управления цехом
 * (ui/screens/workshop.ts) через шину, валидируются здесь, факты публикуются
 * обратно ('workshop:changed' — экран перерисовывается, 'game:finished' —
 * выпускает ProductionSystem).
 */
import type { GameState } from '../types.js';
import type { EventBus, GameEvents } from '../core/events.js';
import { COMPUTER_PRICES, WORKSHOP_META, WORKSHOP_UPGRADES } from '../data/workshop.js';

export class WorkshopService {
  constructor(
    private bus: EventBus<GameEvents>,
    private state: GameState,
  ) {
    this.bus.on('workshop:buy', () => this.#buy());
    this.bus.on('workshop:computer', ({ slotId }) => this.#computer(slotId));
    this.bus.on('workshop:assign', ({ slotId, devId }) => this.#assign(slotId, devId));
    this.bus.on('workshop:unassign', ({ slotId }) => this.#unassign(slotId));
    this.bus.on('workshop:start', (p) => this.#start(p.genreId, p.scale, p.title));
    this.bus.on('workshop:cancel', () => this.#cancel());
    this.bus.on('workshop:upgrade', ({ upgradeId }) => this.#upgrade(upgradeId));
    this.bus.on('workshop:levelup', () => this.#levelUp());
  }

  #changed(): void {
    this.bus.emit('workshop:changed', {});
  }

  #buy(): void {
    const state = this.state;
    const wshop = state.workshop;
    if (!wshop || wshop.owned) return;
    if (state.money < WORKSHOP_META.price) {
      this.bus.emit('notify', {
        text: `Не хватает денег: цех стоит ${WORKSHOP_META.price} ₽.`,
        kind: 'warn',
      });
      return;
    }
    state.money -= WORKSHOP_META.price;
    wshop.owned = true;
    this.bus.emit('notify', { text: 'Цех «Пиксель» теперь ваш! Пора ставить компьютеры.', kind: 'good' });
    this.#changed();
  }

  #computer(slotId: string): void {
    const state = this.state;
    const slot = state.workshop?.slots.find((s) => s.id === slotId);
    if (!slot) return;
    const next = slot.computerLevel + 1;
    if (next > 3) return;
    const price = COMPUTER_PRICES[next];
    if (state.money < price) {
      this.bus.emit('notify', { text: `Компьютер уровня ${next} стоит ${price} ₽.`, kind: 'warn' });
      return;
    }
    state.money -= price;
    slot.computerLevel = next as 1 | 2 | 3;
    this.bus.emit('notify', {
      text: `Стол ${slot.id.slice(-1)}: установлен компьютер ур. ${next}.`,
      kind: 'good',
    });
    this.#changed();
  }

  #assign(slotId: string, devId: string): void {
    const wshop = this.state.workshop;
    if (!wshop) return;
    // Разраб не может сидеть за двумя столами.
    for (const s of wshop.slots) if (s.devId === devId) s.devId = null;
    const slot = wshop.slots.find((s) => s.id === slotId);
    if (slot) slot.devId = devId;
    this.#changed();
  }

  #unassign(slotId: string): void {
    const slot = this.state.workshop?.slots.find((s) => s.id === slotId);
    if (!slot) return;
    slot.devId = null;
    this.#changed();
  }

  #start(genreId: 'arcade' | 'rpg' | 'strategy' | 'music', scale: 'small' | 'medium' | 'large', title: string): void {
    const state = this.state;
    const wshop = state.workshop;
    if (!wshop?.owned || state.production) return;

    const cleanTitle = (title || '').trim().slice(0, 28) || 'Безымянная игра';
    const workers = wshop.slots.filter((s) => s.devId && s.computerLevel > 0).length;
    if (workers === 0) {
      this.bus.emit('notify', {
        text: 'Некому работать: посадите разраба за стол с компьютером.',
        kind: 'warn',
      });
      return;
    }

    state.production = {
      gameId: `g_${state.time.day}_${Math.floor(Math.random() * 9000 + 1000)}`,
      title: cleanTitle,
      genreId,
      scale,
      modules: { gameplay: 0, graphics: 0, sound: 0, polish: 0 },
      contrib: { gameplay: 0, graphics: 0, sound: 0, polish: 0 },
      quality: 0,
      startedDay: state.time.day,
    };
    this.bus.emit('notify', {
      text: `Разработка «${cleanTitle}» начата: ${workers} чел. за столами.`,
      kind: 'good',
    });
    this.#changed();
  }

  #cancel(): void {
    const prod = this.state.production;
    if (!prod) return;
    this.state.production = null;
    this.bus.emit('notify', {
      text: `Разработка «${prod.title}» отменена — прогресс потерян.`,
      kind: 'warn',
    });
    this.#changed();
  }

  #upgrade(upgradeId: string): void {
    const state = this.state;
    const wshop = state.workshop;
    if (!wshop?.owned) return;
    const def = WORKSHOP_UPGRADES.find((u) => u.id === upgradeId);
    if (!def || wshop.upgrades.includes(def.id)) return;
    if (state.money < def.price) {
      this.bus.emit('notify', { text: `«${def.label}» стоит ${def.price} ₽.`, kind: 'warn' });
      return;
    }
    state.money -= def.price;
    wshop.upgrades.push(def.id);
    this.bus.emit('notify', { text: `Куплено: ${def.label}.`, kind: 'good' });
    this.#changed();
  }

  #levelUp(): void {
    const state = this.state;
    const wshop = state.workshop;
    if (!wshop?.owned || wshop.level >= 3) return;
    const cost = WORKSHOP_META.levelUpCost[wshop.level - 1];
    if (state.money < cost) {
      this.bus.emit('notify', { text: `Апгрейд цеха стоит ${cost} ₽.`, kind: 'warn' });
      return;
    }
    state.money -= cost;
    wshop.level++;
    wshop.rentPerDay = WORKSHOP_META.rentPerDay[wshop.level - 1];
    this.bus.emit('notify', {
      text: `Цех улучшен до уровня ${wshop.level}: скорость +${Math.round((WORKSHOP_META.levelSpeed[wshop.level - 1] - 1) * 100)}%, аренда ${wshop.rentPerDay} ₽/день.`,
      kind: 'good',
    });
    this.#changed();
  }
}
