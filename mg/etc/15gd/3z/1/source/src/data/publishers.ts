/**
 * ИЗДАТЕЛИ: два контрагента с разными аппетитами (P4).
 *
 * «Контент+» — входной издатель: берёт игры попроще, но платит меньше.
 * «МегаПаб Групп» — премиальный: требует качество, зато аванс и продажи выше.
 */
import type { GameScale } from '../types.js';

export interface PublisherDef {
  id: string;
  name: string;
  /** Минимальное качество — ниже издатель отказывает. */
  minQuality: number;
  /** Множитель аванса. */
  advanceMult: number;
  /** Базовая доля издателя (качество её снижает). */
  royaltyBase: number;
  /** Множитель продаж (маркетинг). */
  salesMult: number;
  /** id интерьера, где сидит менеджер. */
  interiorId: string;
}

export const PUBLISHERS: PublisherDef[] = [
  {
    id: 'pub_kontent',
    name: 'Издательство «Контент+»',
    minQuality: 25,
    advanceMult: 1.0,
    royaltyBase: 0.45,
    salesMult: 1.0,
    interiorId: 'interior:publisher_1',
  },
  {
    id: 'pub_mega',
    name: 'МегаПаб Групп',
    minQuality: 50,
    advanceMult: 1.7,
    royaltyBase: 0.32,
    salesMult: 1.5,
    interiorId: 'interior:publisher_2',
  },
];

export function publisherById(id: string): PublisherDef | undefined {
  return PUBLISHERS.find((p) => p.id === id);
}

/** База аванса по масштабу игры. */
const ADVANCE_BASE: Record<GameScale, number> = { small: 6000, medium: 17000, large: 38000 };

export interface PublishOffer {
  advance: number;
  royaltyPct: number;
  minQuality: number;
}

/**
 * Детерминированное предложение издателя под конкретную игру.
 * Одни и те же входы (качество, масштаб, репутация) — одно и то же предложение,
 * поэтому его можно показывать в UI и подписывать без хранения в state.
 */
export function makeOffer(
  pub: PublisherDef,
  quality: number,
  scale: GameScale,
  reputation: number,
): PublishOffer {
  const q = quality / 100;
  const advance =
    Math.round((ADVANCE_BASE[scale] * (0.4 + q) * pub.advanceMult * (1 + reputation / 250)) / 100) *
    100;
  const royalty = Math.max(0.15, pub.royaltyBase - q * 0.12);
  return {
    advance,
    royaltyPct: Math.round(royalty * 100) / 100,
    minQuality: pub.minQuality,
  };
}
