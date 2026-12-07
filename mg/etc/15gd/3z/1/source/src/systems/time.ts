/**
 * ВРЕМЯ: часы суток, энергия игрока, сон (P5).
 *
 * Часы продвигаются каждый тик и публикуют факт 'time:advanced' — от него
 * живут производство, события разработки. Полуночь публикует 'day:started',
 * на который подписана экономика (расчётный час) и автосейв.
 *
 * Сон (кровать в доме, 'player:sleep'): перематывает время до 8:00 утра,
 * восстанавливает энергию и чуть поднимает мораль команды. Промежуточные
 * полуночи внутри прыжка честно проходят через 'day:started' — экономика
 * и автосейв срабатывают как обычно.
 */
import { CONFIG } from '../data/config.js';
import type { GameState } from '../types.js';
import type { EventBus, GameEvents } from '../core/events.js';
import type { System } from '../core/engine.js';

const WORK_START = CONFIG.time.workdayStart;
const WORK_END = CONFIG.time.workdayEnd;

/**
 * Сколько минут рабочего окна (8:00–22:00) попадает в интервал
 * [startAbs, endAbs) абсолютных минут (могут быть отрицательными).
 */
export function workMinutesBetween(startAbs: number, endAbs: number): number {
  if (endAbs <= startAbs) return 0;
  let total = 0;
  const firstDay = Math.floor(startAbs / 1440);
  const lastDay = Math.floor((endAbs - 1e-6) / 1440);
  for (let day = firstDay; day <= lastDay; day++) {
    const from = Math.max(startAbs, day * 1440) - day * 1440;
    const to = Math.min(endAbs, (day + 1) * 1440) - day * 1440;
    total += Math.max(0, Math.min(to, WORK_END) - Math.max(from, WORK_START));
  }
  return total;
}

/** Абсолютные минуты состояния (день 1 = абсолютный ноль). */
export function absMinutes(state: GameState): number {
  return (state.time.day - 1) * 1440 + state.time.minutes;
}

export class TimeSystem implements System {
  readonly id = 'time';

  constructor(
    private bus: EventBus<GameEvents>,
    private state: GameState,
  ) {
    this.bus.on('player:sleep', () => this.#sleep());
  }

  update(dt: number, _state: GameState): void {
    this.advance(dt * CONFIG.time.minutesPerSecond);

    // Энергия: бег жрёт, ходьба тратит чуть-чуть, покой восстанавливает.
    const p = this.state.player;
    const perMin =
      p.speed === 0
        ? -CONFIG.time.energyIdleRegen
        : p.moveMode === 'run'
          ? CONFIG.time.energyRunPerMin
          : CONFIG.time.energyWalkPerMin;
    this.state.energy = clamp(
      this.state.energy - perMin * CONFIG.time.minutesPerSecond * dt,
      0,
      100,
    );
  }

  /** Продвинуть время; публикует 'time:advanced' и 'day:started' на полуночах. */
  advance(dMin: number): void {
    if (dMin <= 0) return;
    this.state.time.minutes += dMin;
    this.bus.emit('time:advanced', { minutes: dMin });
    while (this.state.time.minutes >= 1440) {
      this.state.time.minutes -= 1440;
      this.state.time.day++;
      this.bus.emit('day:started', { day: this.state.time.day });
    }
  }

  #sleep(): void {
    const t = this.state.time;
    let jump = (8 * 60 - t.minutes + 1440) % 1440;
    if (jump < 30) jump += 1440; // лёг «на минуту» в 8 утра — спим до завтра
    this.advance(jump);

    this.state.energy = 100;
    for (const d of this.state.team) d.morale = clamp(d.morale + 6, 0, 100);
    this.bus.emit('notify', {
      text: `Вы выспались. День ${this.state.time.day}, ${fmt(this.state.time.minutes)} — рабочий день!`,
      kind: 'good',
    });
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function fmt(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.floor(minutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
