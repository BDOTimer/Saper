/**
 * СЕРВИС ИЗДАТЕЛЕЙ: подписание контрактов на готовые игры (P4).
 *
 * Предложения детерминированы (data/publishers.ts → makeOffer) и не хранятся
 * в state: экран издателя показывает их на лету, сервис при подписании
 * пересчитывает те же числа. Контракт: аванс сразу, затем продажи N дней,
 * издатель забирает свою долю от дневной выручки (systems/economy.ts).
 */
import type { GameState } from '../types.js';
import type { EventBus, GameEvents } from '../core/events.js';
import { makeOffer, publisherById } from '../data/publishers.js';
import { SCALES } from '../data/genres.js';

export class PublishingService {
  constructor(
    private bus: EventBus<GameEvents>,
    private state: GameState,
  ) {
    this.bus.on('publish:sign', ({ gameId, publisherId }) => this.#sign(gameId, publisherId));
  }

  #sign(gameId: string, publisherId: string): void {
    const state = this.state;
    const game = state.games.find((g) => g.id === gameId);
    const pub = publisherById(publisherId);
    if (!game || !pub || game.status !== 'ready') return;

    const offer = makeOffer(pub, game.quality, game.scale, state.reputation);
    if (game.quality < offer.minQuality) {
      this.bus.emit('notify', {
        text: `${pub.name}: «Качество ${game.quality} ниже нашего порога ${offer.minQuality}.» Отказ.`,
        kind: 'warn',
      });
      return;
    }

    const contract = {
      id: `ct_${state.time.day}_${Math.floor(Math.random() * 9000 + 1000)}`,
      publisherId,
      gameId,
      royaltyPct: offer.royaltyPct,
      advance: offer.advance,
      minQuality: offer.minQuality,
      status: 'signed' as const,
    };
    state.contracts.push(contract);
    game.contractId = contract.id;
    game.status = 'released';
    game.salesDaysLeft = SCALES[game.scale].salesDays;

    state.money += offer.advance;
    state.flags.earnedTotal = (Number(state.flags.earnedTotal) || 0) + offer.advance;
    state.reputation = Math.min(100, state.reputation + 1);

    this.bus.emit('contract:signed', { publisherId, gameId });
    this.bus.emit('notify', {
      text: `Контракт подписан! Аванс ${offer.advance} ₽, доля издателя ${Math.round(offer.royaltyPct * 100)}%. Продажи — ${SCALES[game.scale].salesDays} дней.`,
      kind: 'good',
    });
  }
}
