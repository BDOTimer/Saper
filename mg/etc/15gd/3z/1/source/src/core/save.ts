/**
 * Сохранение: единый объект GameState сериализуется в localStorage.
 * Схема версионируется: при ломающих изменениях поднимаем SCHEMA_VERSION
 * и добавляем миграцию. Формат: { version, savedAt, state }.
 */
import type { GameState } from '../types.js';
import { SCHEMA_VERSION } from '../state/store.js';
import { createWorkshop } from '../data/workshop.js';

const STORAGE_KEY = 'mw26_save_v1';

interface SavePayload {
  version: number;
  savedAt: number;
  state: GameState;
}

/**
 * Миграции: index i поднимает состояние с версии (i + 1) до (i + 2).
 * v1 → v2: цех получает уровень/аренду, состояние получает games[].
 */
const MIGRATIONS: Array<(state: GameState) => GameState> = [
  (state) => ({
    ...state,
    workshop: state.workshop
      ? {
          ...state.workshop,
          level: state.workshop.level || 1,
          rentPerDay: state.workshop.rentPerDay || 140,
        }
      : createWorkshop(),
    games: state.games ?? [],
    contracts: state.contracts ?? [],
    sales: state.sales ?? [],
    loans: state.loans ?? [],
  }),
];

export function saveGame(state: GameState): void {
  const payload: SavePayload = {
    version: SCHEMA_VERSION,
    savedAt: Date.now(),
    state,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('[save] не удалось сохранить состояние', err);
  }
}

export function loadGame(): GameState | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const payload = JSON.parse(raw) as SavePayload;
    let state = payload.state;
    for (let v = payload.version; v < SCHEMA_VERSION; v++) {
      const migrate = MIGRATIONS[v - 1];
      if (migrate) state = migrate(state);
    }
    state.version = SCHEMA_VERSION;
    return state;
  } catch (err) {
    console.warn('[save] повреждённый сейв, игнорирую', err);
    return null;
  }
}

export function hasSave(): boolean {
  return localStorage.getItem(STORAGE_KEY) !== null;
}

export function clearSave(): void {
  localStorage.removeItem(STORAGE_KEY);
}
