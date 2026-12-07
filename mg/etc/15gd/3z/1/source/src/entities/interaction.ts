/**
 * Система взаимодействия (тик 2 в порядке движка): ищет ближайший
 * интерактивный объект активной сцены, публикует его в runtime + шину
 * (подсветка и HUD-промпт «E») и исполняет действия по нажатию E.
 *
 * Действия P1: 'enter' — войти в интерьер, 'exit' — выйти на улицу.
 * P2 добавит 'talk' (диалог найма) без изменений в этом модуле:
 * обработчики действий маппятся в #execute.
 */
import { CITY } from '../data/city.js';
import type { GameState, Vec2 } from '../types.js';
import type { InputManager } from '../core/input.js';
import type { SceneManager, Interactable } from '../core/sceneManager.js';
import type { EventBus, GameEvents } from '../core/events.js';
import type { RuntimeState } from '../state/runtime.js';
import type { System } from '../core/engine.js';

/** Радиус захвата по умолчанию, м. */
const DEFAULT_RADIUS = 2.0;

export function findNearest(
  playerPos: Vec2,
  items: readonly Interactable[],
  defaultRadius = DEFAULT_RADIUS,
): Interactable | null {
  let best: Interactable | null = null;
  let bestD = Infinity;
  for (const it of items) {
    const r = it.radius ?? defaultRadius;
    const dx = it.pos.x - playerPos.x;
    const dz = it.pos.z - playerPos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 <= r * r && d2 < bestD) {
      bestD = d2;
      best = it;
    }
  }
  return best;
}

export class InteractionSystem implements System {
  readonly id = 'interaction';
  /** Ключ последней объявленной цели: id+позиция+подпись (объект может пересоздаться). */
  #targetKey = '';

  constructor(
    private input: InputManager,
    private scenes: SceneManager,
    private bus: EventBus<GameEvents>,
    private runtime: RuntimeState,
  ) {
    // После закрытия модального экрана цель сбрасывается принудительно: следующий тик
    // пересканирует радиус и вернёт промпт, если игрок всё ещё рядом.
    this.bus.on('dialogue:closed', () => {
      this.#targetKey = '';
      this.runtime.interactTarget = null;
      this.bus.emit('interact:target', { target: null });
    });
  }

  update(_dt: number, state: GameState): void {
    // Модальный экран замораживает скан целей и «E» (движок гасит нажатия в конце тика).
    if (this.runtime.modal !== 'none') return;

    const target = findNearest(state.player.pos, this.scenes.active.interactables);

    // Диф по составному ключу: после перезагрузки пулов NPC-цель пересоздаётся
    // с тем же id, но другой позицией/именем — промпт и подсветка должны переехать.
    const key = target ? `${target.id}|${target.pos.x.toFixed(2)},${target.pos.z.toFixed(2)}|${target.label}` : '';
    if (key !== this.#targetKey) {
      this.#targetKey = key;
      this.runtime.interactTarget = target;
      this.bus.emit('interact:target', { target });
    }

    if (target && this.input.wasPressed('interact')) {
      this.#execute(target, state);
    }
  }

  #execute(target: Interactable, state: GameState): void {
    switch (target.action) {
      case 'talk': {
        // Диалог открывает ui/screens/dialogue.ts (подписчик 'npc:talk').
        // Цель и телепорт не трогаем: игрок остаётся на месте.
        if (target.ref) this.bus.emit('npc:talk', { candidateId: target.ref });
        return;
      }
      case 'sleep': {
        // Сон обрабатывает TimeSystem (перемотка до 8:00, экономика дней по пути).
        this.bus.emit('player:sleep', {});
        return;
      }
      case 'workshop': {
        this.bus.emit('ui:workshop', {});
        return;
      }
      case 'publisher': {
        if (target.ref) this.bus.emit('ui:publisher', { publisherId: target.ref });
        return;
      }
      case 'bank': {
        this.bus.emit('ui:bank', {});
        return;
      }
      case 'enter': {
        const interior = CITY.interiors.find((i) => i.id === target.ref);
        if (!interior) return;
        this.scenes.switchTo(interior.id);
        state.scene = interior.id;
        state.player.pos.x = interior.spawn.x;
        state.player.pos.z = interior.spawn.z;
        // Дверь интерьера всегда на северной стене → внутрь комнаты (+Z).
        state.player.facing = 0;
        break;
      }
      case 'exit': {
        const building = CITY.buildings.find((b) => b.id === target.ref);
        if (!building?.door) return;
        this.scenes.switchTo('city');
        state.scene = 'city';
        state.player.pos.x = building.door.pos.x;
        state.player.pos.z = building.door.pos.z;
        state.player.facing = building.door.facing;
        break;
      }
      default:
        return; // неизвестное действие — ничего не делаем
    }

    // После телепорта цель из старой сцены недействительна.
    this.#targetKey = '';
    this.runtime.interactTarget = null;
    this.bus.emit('interact:target', { target: null });
    this.bus.emit('player:teleported', { x: state.player.pos.x, z: state.player.pos.z });
  }
}
