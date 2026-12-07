/**
 * ТУТОРИАЛ: цепочка целей новой игры (P5).
 *
 * Цели проверяются каждый тик по состоянию; флаг flags.quest хранит индекс
 * текущей цели. HUD читает текст цели каждый кадр из QUESTS по флагу.
 */
import type { GameState } from '../types.js';
import type { EventBus, GameEvents } from '../core/events.js';

export interface QuestDef {
  text: string;
  check: (state: GameState) => boolean;
}

export const QUESTS: QuestDef[] = [
  {
    text: 'Наймите первого разработчика — кандидаты стоят у домов спального района (E — поговорить).',
    check: (s) => s.team.length >= 1,
  },
  {
    text: 'Купите цех в промышленной зоне: внутри терминал «Планшет управления».',
    check: (s) => s.workshop?.owned === true,
  },
  {
    text: 'Купите компьютер за стол и посадите разработчика в слот (терминал цеха).',
    check: (s) => (s.workshop?.slots ?? []).some((sl) => sl.devId && sl.computerLevel > 0),
  },
  {
    text: 'Начните разработку игры на терминале цеха.',
    check: (s) => s.production !== null || s.games.length > 0,
  },
  {
    text: 'Завершите игру: модули должны добраться до 100% (команда работает 8:00–22:00).',
    check: (s) => s.games.length > 0,
  },
  {
    text: 'Подпишите контракт с издателем («Контент+» в деловом квартале или МегаПаб в элитном).',
    check: (s) => s.contracts.some((c) => c.status === 'signed' || c.status === 'paid'),
  },
  {
    text: 'Заработайте 150 000 ₽ суммарной выручки с продаж.',
    check: (s) => (Number(s.flags.earnedTotal) || 0) >= 150000,
  },
];

export const QUEST_DONE_TEXT = 'Все цели выполнены! Дальше — только слава индустрии.';

export function currentQuest(state: GameState): QuestDef | null {
  const idx = Number(state.flags.quest) || 0;
  return idx < QUESTS.length ? QUESTS[idx] : null;
}

export class QuestSystem {
  readonly id = 'quests';

  constructor(private bus: EventBus<GameEvents>) {}

  update(_dt: number, state: GameState): void {
    const quest = currentQuest(state);
    if (!quest) return;
    if (!quest.check(state)) return;

    state.flags.quest = (Number(state.flags.quest) || 0) + 1;
    this.bus.emit('notify', { text: `Цель выполнена!`, kind: 'good' });
    const next = currentQuest(state);
    if (next) this.bus.emit('notify', { text: `Новая цель: ${next.text}`, kind: 'info' });
    else this.bus.emit('notify', { text: QUEST_DONE_TEXT, kind: 'good' });
  }
}
