/**
 * Команда: перевод кандидата из пула улиц в штат (state.team).
 *
 * Событийный сервис, не тиковая система: найм происходит только по кнопке
 * диалога ('team:hire'), валидируется здесь и публикует ФАКТ 'team:hired'
 * — на него реагируют HUD (счётчик/тост) и NpcViews (NPC уходит с улицы).
 * Дневные зарплаты списывает systems/economy.ts.
 */
import type { DevUnit, GameState } from '../types.js';
import type { EventBus, GameEvents } from '../core/events.js';

export class TeamSystem {
  constructor(
    private bus: EventBus<GameEvents>,
    private state: GameState,
  ) {
    this.bus.on('team:hire', ({ candidateId }) => this.#hire(candidateId));
  }

  #hire(candidateId: string): void {
    const candidate = this.state.candidates.find((c) => c.id === candidateId);
    if (!candidate || candidate.hired) return;

    candidate.hired = true;
    const dev: DevUnit = {
      id: candidate.id,
      name: candidate.name,
      spec: candidate.spec,
      level: candidate.level,
      salary: candidate.salary,
      morale: candidate.morale,
    };
    this.state.team.push(dev);

    this.bus.emit('team:hired', {
      candidateId: candidate.id,
      name: candidate.name,
      spec: candidate.spec,
      salary: candidate.salary,
    });
    this.bus.emit('workshop:changed', {});
    this.bus.emit('notify', {
      text: `${candidate.name} — в команде! Ставка ${candidate.salary} ₽/день.`,
      kind: 'good',
    });
  }
}
