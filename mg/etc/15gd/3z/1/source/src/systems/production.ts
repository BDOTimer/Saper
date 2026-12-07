/**
 * ПРОИЗВОДСТВО: команда в цехе пилиит модули игры (P3).
 *
 * Вклад считает от факта 'time:advanced': разработчики, посаженные за столы
 * с компьютерами, генерируют очки только в рабочие часы (8:00–22:00).
 * Специализация решает, какие модули растут (code → геймплей, art → графика…),
 * жанр определяет относительную трудоёмкость модулей и «ожидаемую смесь»
 * вкладов, из которой при завершении считается качество.
 */
import type { GameState, ModuleId } from '../types.js';
import { GENRES, MODULE_IDS, SCALES, SPEC_CONTRIB, moduleFactor } from '../data/genres.js';
import { workshopSpeed } from '../data/workshop.js';
import type { EventBus, GameEvents } from '../core/events.js';
import { workMinutesBetween, absMinutes } from './time.js';

/** Производительность разработчика: очки за игровую минуту работы. */
function devRate(level: number, morale: number, computerLevel: number): number {
  return (0.55 + level * 0.4) * (0.55 + (morale / 100) * 0.55) * (0.7 + computerLevel * 0.15);
}

export class ProductionSystem {
  readonly id = 'production';

  constructor(
    private bus: EventBus<GameEvents>,
    private state: GameState,
  ) {
    this.bus.on('time:advanced', ({ minutes }) => this.#work(minutes));
  }

  update(): void {
    // Вся работа — событийная, от тика времени.
  }

  #work(dMin: number): void {
    const state = this.state;
    const prod = state.production;
    const wshop = state.workshop;
    if (!prod || !wshop?.owned) return;

    const end = absMinutes(state);
    const start = end - dMin;
    const workMin = workMinutesBetween(start, end);
    if (workMin <= 0) return;

    const speed = workshopSpeed(wshop);
    const genre = GENRES[prod.genreId];

    for (const slot of wshop.slots) {
      if (!slot.devId || slot.computerLevel === 0) continue;
      const dev = state.team.find((d) => d.id === slot.devId);
      if (!dev) continue;

      const pts = devRate(dev.level, dev.morale, slot.computerLevel) * workMin * speed;
      const contrib = SPEC_CONTRIB[dev.spec];
      // 85% усилий — по специализации, 15% — «общий труд» поровну на модули:
      // и кодер без художника допилит игру, но медленно и с потерей качества
      // (общий труд не считается в смеси вкладов).
      const generic = (pts * 0.15) / MODULE_IDS.length;
      for (const m of MODULE_IDS) {
        if (prod.modules[m] >= 100) continue;
        const required = SCALES[prod.scale].pointsPerModule * moduleFactor(genre, m);
        const portion = ((pts * contrib[m] + generic) * 100) / required;
        prod.modules[m] = Math.min(100, prod.modules[m] + portion);
        prod.contrib[m] += pts * contrib[m];
      }
    }

    if (MODULE_IDS.every((m) => prod.modules[m] >= 100)) {
      this.#finish(prod.gameId);
    }
  }

  /** Игра допилена: считаем качество и переносим на «полку» готовых. */
  #finish(gameId: string): void {
    const state = this.state;
    const prod = state.production;
    if (!prod || prod.gameId !== gameId) return;

    // Совпадение фактической смеси вкладов с ожиданиями жанра (0..1).
    const total = MODULE_IDS.reduce((s, m) => s + prod.contrib[m], 0) || 1;
    const genre = GENRES[prod.genreId];
    let tvd = 0;
    for (const m of MODULE_IDS) {
      tvd += Math.abs(prod.contrib[m] / total - genre.weights[m]);
    }
    const specMatch = Math.max(0, 1 - tvd);

    const wshop = state.workshop;
    const compLevels = (wshop?.slots ?? [])
      .filter((s) => s.devId && s.computerLevel > 0)
      .map((s) => s.computerLevel);
    const avgComp = compLevels.length
      ? compLevels.reduce((a: number, b) => a + b, 0) / compLevels.length
      : 0;
    const avgMorale = state.team.length
      ? state.team.reduce((s, d) => s + d.morale, 0) / state.team.length
      : 0;
    const scaleBonus = prod.scale === 'large' ? 7 : prod.scale === 'medium' ? 4 : 0;

    const quality = Math.round(
      Math.max(
        5,
        Math.min(
          100,
          specMatch * 66 + (avgComp / 3) * 16 + (avgMorale / 100) * 11 + scaleBonus,
        ),
      ),
    );

    state.games.push({
      id: prod.gameId,
      title: prod.title,
      genreId: prod.genreId,
      scale: prod.scale,
      quality,
      createdDay: state.time.day,
      status: 'ready',
      salesDaysLeft: 0,
      contractId: null,
    });
    state.production = null;
    state.reputation = clamp(state.reputation + 2, 0, 100);

    this.bus.emit('game:finished', { gameId: prod.gameId, title: prod.title, quality });
    this.bus.emit('workshop:changed', {});
    this.bus.emit('notify', {
      text: `Игра «${prod.title}» готова! Качество ${quality}/100. Несите её издателю.`,
      kind: 'good',
    });
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Доля модуля в процентах — для HUD/панелей. */
export function modulePct(prod: { modules: Record<ModuleId, number> }, m: ModuleId): number {
  return Math.min(100, prod.modules[m]);
}
