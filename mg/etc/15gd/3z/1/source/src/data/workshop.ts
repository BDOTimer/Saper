/**
 * МЕТА ЦЕХА: покупка, уровни, компьютеры, апгрейды (P3/P6).
 * Числа крутятся здесь — системы только читают.
 */
import type { WorkshopState } from '../types.js';

export const WORKSHOP_META = {
  id: 'workshop_1',
  districtId: 'industrial',
  /** Цена покупки цеха. */
  price: 45000,
  /** Аренда по уровням (index = level - 1). */
  rentPerDay: [140, 220, 320],
  /** Стоимость апгрейда уровня (index = level - 1 → level+1): 1→2, 2→3. */
  levelUpCost: [26000, 60000],
  /** Множитель скорости производства по уровням. */
  levelSpeed: [1, 1.2, 1.45],
  /** Число рабочих столов (совпадает с расстановкой в интерьере). */
  maxSlots: 4,
} as const;

/** Цена компьютера: индекс = покупаемый уровень (1..3). */
export const COMPUTER_PRICES = [0, 4200, 9500, 19000] as const;

export interface UpgradeDef {
  id: 'coffee' | 'decor' | 'server';
  label: string;
  desc: string;
  price: number;
}

export const WORKSHOP_UPGRADES: UpgradeDef[] = [
  { id: 'coffee', label: 'Кофе-машина', desc: '+5 к морали команды ежедневно', price: 7000 },
  { id: 'decor', label: 'Растения и декор', desc: '+3 к морали команды ежедневно', price: 12000 },
  { id: 'server', label: 'Сервер сборки', desc: '+10% к скорости разработки', price: 18000 },
];

/** Начальное состояние цеха для новой игры. */
export function createWorkshop(): WorkshopState {
  return {
    id: WORKSHOP_META.id,
    districtId: WORKSHOP_META.districtId,
    owned: false,
    level: 1,
    rentPerDay: WORKSHOP_META.rentPerDay[0],
    slots: Array.from({ length: WORKSHOP_META.maxSlots }, (_, i) => ({
      id: `slot_${i + 1}`,
      devId: null,
      computerLevel: 0 as 0 | 1 | 2 | 3,
    })),
    upgrades: [],
  };
}

/** Множитель скорости цеха (уровень + апгрейд «сервер»). */
export function workshopSpeed(w: WorkshopState): number {
  const lvl = WORKSHOP_META.levelSpeed[Math.min(w.level, 3) - 1] ?? 1;
  return lvl * (w.upgrades.includes('server') ? 1.1 : 1);
}
