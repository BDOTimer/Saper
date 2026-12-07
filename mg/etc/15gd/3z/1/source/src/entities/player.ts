/**
 * Система игрока: кинематическое движение с двумя скоростями.
 *
 * ЛОГИКА БЕЗ THREE: читает ввод (действия), считает дельту, делегирует
 * коллизии в physics/collision.ts и пишет результат в state. Коллайдеры
 * берутся из АКТИВНОЙ сцены (город/интерьер) через SceneManager. Позже
 * энергию бега будет списывать systems/time.ts, читая state.player.moveMode.
 */
import { CONFIG } from '../data/config.js';
import { moveCircle } from '../physics/collision.js';
import type { GameState } from '../types.js';
import type { InputManager } from '../core/input.js';
import type { SceneManager } from '../core/sceneManager.js';
import type { RuntimeState } from '../state/runtime.js';

/** Сглаживание угла по кратчайшей дуге. */
function lerpAngle(a: number, b: number, t: number): number {
  const twoPi = Math.PI * 2;
  const diff = ((b - a + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
  return a + diff * t;
}

export class PlayerSystem {
  readonly id = 'player';

  constructor(
    private input: InputManager,
    private scenes: SceneManager,
    private runtime: RuntimeState,
  ) {}

  update(dt: number, state: GameState): void {
    const player = state.player;

    // Модальный экран (диалог найма, терминал цеха…) замораживает движение.
    if (this.runtime.modal !== 'none') {
      player.speed = 0;
      return;
    }

    const world = this.scenes.active.colliders;
    const axis = this.input.axis();

    let ax = axis.x;
    let az = axis.z;
    const len = Math.hypot(ax, az);
    if (len > 1e-6) {
      // Нормализуем диагональ, чтобы бег по ней не был быстрее.
      ax /= len;
      az /= len;
    }

    const wantsRun =
      this.input.isDown('run') && state.energy > CONFIG.time.runEnergyFloor;
    const moving = len > 1e-6;
    const speed = moving ? (wantsRun ? CONFIG.player.runSpeed : CONFIG.player.walkSpeed) : 0;

    const dx = ax * speed * dt;
    const dz = az * speed * dt;
    const next = moveCircle(world, player.pos, dx, dz, CONFIG.player.radius);

    player.pos.x = next.x;
    player.pos.z = next.z;
    player.speed = speed;
    player.moveMode = moving && wantsRun ? 'run' : 'walk';

    if (moving) {
      // Модель смотрит в +Z при rotation.y = 0 → угол = atan2(dx, dz).
      const target = Math.atan2(ax, az);
      const k = 1 - Math.exp(-CONFIG.player.turnLerp * dt);
      player.facing = lerpAngle(player.facing, target, k);
    }
  }
}
