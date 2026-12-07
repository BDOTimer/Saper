/**
 * ЖАНРЫ И МАСШТАБЫ ИГР (P3/P4).
 *
 * Веса модулей жанра определяют: (а) сколько очков требуется на модуль
 * (сложнее модуль — дольше пилится), (б) какой вклад специализаций «ожидается»
 * — совпадение состава команды с жанром повышает итоговое качество.
 */
import type { GameScale, GenreId, ModuleId } from '../types.js';

export const MODULE_IDS: ModuleId[] = ['gameplay', 'graphics', 'sound', 'polish'];

export const MODULE_LABELS: Record<ModuleId, string> = {
  gameplay: 'Геймплей',
  graphics: 'Графика',
  sound: 'Звук',
  polish: 'Полировка',
};

export interface GenreDef {
  id: GenreId;
  label: string;
  /** Веса модулей, сумма = 1. */
  weights: Record<ModuleId, number>;
  /** Множитель продаж. */
  popularity: number;
}

export const GENRES: Record<GenreId, GenreDef> = {
  arcade: {
    id: 'arcade',
    label: 'Аркада',
    weights: { gameplay: 0.35, graphics: 0.35, sound: 0.1, polish: 0.2 },
    popularity: 1.1,
  },
  rpg: {
    id: 'rpg',
    label: 'RPG',
    weights: { gameplay: 0.5, graphics: 0.2, sound: 0.1, polish: 0.2 },
    popularity: 1.0,
  },
  strategy: {
    id: 'strategy',
    label: 'Стратегия',
    weights: { gameplay: 0.45, graphics: 0.15, sound: 0.05, polish: 0.35 },
    popularity: 0.9,
  },
  music: {
    id: 'music',
    label: 'Музыкальная',
    weights: { gameplay: 0.2, graphics: 0.2, sound: 0.45, polish: 0.15 },
    popularity: 0.95,
  },
};

/** Вклад специализации в модули (сумма по строке = 1). */
export const SPEC_CONTRIB: Record<import('../types.js').SpecId, Record<ModuleId, number>> = {
  code: { gameplay: 0.7, graphics: 0.0, sound: 0.0, polish: 0.3 },
  art: { gameplay: 0.0, graphics: 0.75, sound: 0.0, polish: 0.25 },
  design: { gameplay: 0.6, graphics: 0.1, sound: 0.0, polish: 0.3 },
  sound: { gameplay: 0.0, graphics: 0.0, sound: 0.8, polish: 0.2 },
  qa: { gameplay: 0.05, graphics: 0.0, sound: 0.0, polish: 0.95 },
};

export interface ScaleDef {
  id: GameScale;
  label: string;
  /** Очки на 100% модуля при «нейтральном» весе жанра. */
  pointsPerModule: number;
  /** Базовая дневная выручка на продажах. */
  baseSales: number;
  /** Дней продаж. */
  salesDays: number;
}

export const SCALES: Record<GameScale, ScaleDef> = {
  small: { id: 'small', label: 'Малая', pointsPerModule: 100, baseSales: 1100, salesDays: 6 },
  medium: { id: 'medium', label: 'Средняя', pointsPerModule: 220, baseSales: 2800, salesDays: 8 },
  large: { id: 'large', label: 'Крупная', pointsPerModule: 400, baseSales: 6400, salesDays: 11 },
};

/** Множитель требуемых очков модуля по весу жанра (0.79..1.15). */
export function moduleFactor(genre: GenreDef, m: ModuleId): number {
  return 0.75 + genre.weights[m] * 0.9;
}
