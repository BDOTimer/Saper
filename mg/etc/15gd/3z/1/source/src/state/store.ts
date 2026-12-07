/**
 * Единый стор состояния игры.
 *
 * Состояние — один мутируемый объект GameState: системы читают и пишут его
 * напрямую в фиксированном порядке тика (core/engine.ts). Никакой реактивности:
 * UI узнаёт об изменениях через EventBus или синхронизацию каждый кадр.
 */
import type { GameState } from '../types.js';
import { CITY } from '../data/city.js';
import { generateCandidates } from '../data/candidates.js';
import { createWorkshop } from '../data/workshop.js';

/** Версия схемы состояния/сейва. Любое ломающее поле — +1 и миграция в core/save.ts. */
export const SCHEMA_VERSION = 2;

export function createState(): GameState {
  return {
    version: SCHEMA_VERSION,
    scene: 'city',
    player: {
      pos: { x: CITY.spawn.x, z: CITY.spawn.z },
      facing: 0,
      moveMode: 'walk',
      speed: 0,
    },
    time: { day: 1, minutes: 9 * 60 },
    money: 60000,
    energy: 100,
    reputation: 10,
    flags: {},

    // Пул кандидатов генерируется один раз на новую игру и дальше живёт в сейве.
    candidates: generateCandidates((Date.now() ^ 0x9e3779b9) >>> 0),
    team: [],
    workshop: createWorkshop(),
    production: null,
    games: [],
    contracts: [],
    sales: [],
    loans: [],
  };
}
