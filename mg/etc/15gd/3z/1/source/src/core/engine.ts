/**
 * Движок: фиксированный шаг логики (60 Гц) + рендер по rAF.
 *
 * ПОРЯДОК ТИКА (важен, не менять произвольно):
 *   1. player        — движение/коллизии (покой при открытом модальном экране)
 *   2. npc           — интерактивы «Поговорить» по состоянию найма
 *   3. interaction   — скан ближайшего интерактивного, «E»
 *   4. time          — часы дня, энергия, сон ('time:advanced'/'day:started')
 *   5. economy       — расчётный час на 'day:started' (событийная)
 *   6. saveKeys      — отладочные F9/F10
 *   7. quests        — цели-подсказки (флаг flags.quest)
 *
 * Производство (systems/production.ts), случайные события (devEvents.ts) и
 * вся экономика подписаны на 'time:advanced'/'day:started' — событийные.
 * Найм/цех/издатель/банк (services/) — событийные команды UI.
 */
import type { GameState } from '../types.js';
import type { SceneManager } from './sceneManager.js';
import type { FollowCamera } from '../render/camera.js';
import type { Views } from '../render/views.js';
import { CONFIG } from '../data/config.js';

export interface System {
  /** Имя для отладки. */
  readonly id: string;
  update(dt: number, state: GameState): void;
}

const STEP = 1 / CONFIG.sim.stepHz;

export interface EngineDeps {
  renderer: import('three').WebGLRenderer;
  sceneManager: SceneManager;
  camera: FollowCamera;
  views: Views;
  systems: System[];
  state: GameState;
  /** Вызывается каждый кадр после рендера (fps/HUD/дебаг). */
  onFrame?: (dt: number, state: GameState) => void;
  /** Вызывается в конце каждого тика логики (сброс буфера нажатий ввода). */
  onTickEnd?: () => void;
}

export class Engine {
  #acc = 0;
  #last = 0;

  constructor(private deps: EngineDeps) {}

  start(): void {
    this.#last = performance.now();
    this.deps.renderer.setAnimationLoop(this.#frame);
  }

  stop(): void {
    this.deps.renderer.setAnimationLoop(null);
  }

  #frame = (tMs: number): void => {
    const dt = Math.min((tMs - this.#last) / 1000, 0.1); // clamp: таб в фоне не рвёт время
    this.#last = tMs;
    this.#acc += dt;

    let ticks = 0;
    while (this.#acc >= STEP && ticks < CONFIG.sim.maxTicksPerFrame) {
      this.#tick(STEP);
      this.#acc -= STEP;
      ticks++;
    }
    if (ticks >= CONFIG.sim.maxTicksPerFrame) this.#acc = 0; // сбрасываем долг

    const alpha = this.#acc / STEP;
    this.deps.views.sync(this.deps.state, alpha);
    this.deps.camera.update(dt, this.deps.state.player.pos);

    const active = this.deps.sceneManager.active;
    this.deps.renderer.render(active.three, this.deps.camera.camera);

    this.deps.onFrame?.(dt, this.deps.state);
  };

  #tick(step: number): void {
    for (const sys of this.deps.systems) {
      sys.update(step, this.deps.state);
    }
    // Однократные нажатия живут ровно один тик: не поглощённые — теряются.
    this.deps.onTickEnd?.();
    // Снимок позиций для интерполяции — после всех систем тика.
    this.deps.views.tick(this.deps.state);
  }
}
