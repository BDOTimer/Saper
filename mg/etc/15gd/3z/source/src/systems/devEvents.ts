/**
 * СЛУЧАЙНЫЕ СОБЫТИЯ РАЗРАБОТКИ (P5).
 *
 * Пока идёт производство и команда работает (рабочие часы), каждый игровой
 * час с небольшим шансом происходит событие: баг, вдохновение, подъём духа,
 * болезнь. События шевелят прогресс модулей и мораль — прод не «плоский».
 */
import type { GameState, ModuleId } from '../types.js';
import { MODULE_IDS } from '../data/genres.js';
import { workMinutesBetween, absMinutes } from './time.js';
import type { EventBus, GameEvents } from '../core/events.js';

/** Шанс события за каждый час работы. */
const CHANCE_PER_HOUR = 0.12;

interface DevEvent {
  text: string;
  kind: 'info' | 'good' | 'warn';
  apply: (state: GameState, bus: EventBus<GameEvents>) => void;
}

const EVENTS: DevEvent[] = [
  {
    text: 'Баг в движке! Полировка откатилась на 5%.',
    kind: 'warn',
    apply: (state) => {
      const prod = state.production;
      if (!prod) return;
      prod.modules.polish = Math.max(0, prod.modules.polish - 5);
    },
  },
  {
    text: 'Творческое вдохновение: команда выдала рывок.',
    kind: 'good',
    apply: (state) => {
      const prod = state.production;
      if (!prod) return;
      const m: ModuleId = MODULE_IDS[Math.floor(Math.random() * MODULE_IDS.length)];
      prod.modules[m] = Math.min(100, prod.modules[m] + 5);
    },
  },
  {
    text: 'Пятница, пицца и демо: мораль команды выросла.',
    kind: 'good',
    apply: (state) => {
      for (const d of state.team) d.morale = Math.min(100, d.morale + 8);
    },
  },
  {
    text: 'Один из разработчиков простудился и работает вполсилы.',
    kind: 'warn',
    apply: (state) => {
      if (!state.team.length) return;
      const dev = state.team[Math.floor(Math.random() * state.team.length)];
      dev.morale = Math.max(0, dev.morale - 12);
    },
  },
];

export class DevEventsSystem {
  readonly id = 'devEvents';
  /** Накопитель рабочих часов (дробный). */
  #hours = 0;

  constructor(
    private bus: EventBus<GameEvents>,
    private state: GameState,
  ) {
    this.bus.on('time:advanced', ({ minutes }) => this.#tick(minutes));
  }

  update(): void {
    // События считаются от игрового времени, тик не нужен.
  }

  #tick(dMin: number): void {
    const state = this.state;
    if (!state.production) return;
    const end = absMinutes(state);
    const workMin = workMinutesBetween(end - dMin, end);
    if (workMin <= 0) return;

    this.#hours += workMin / 60;
    if (this.#hours < 1) return;
    const hours = Math.floor(this.#hours);
    this.#hours -= hours;

    for (let i = 0; i < hours; i++) {
      if (Math.random() >= CHANCE_PER_HOUR) continue;
      const ev = EVENTS[Math.floor(Math.random() * EVENTS.length)];
      ev.apply(state, this.bus);
      this.bus.emit('notify', { text: ev.text, kind: ev.kind });
    }
  }
}
