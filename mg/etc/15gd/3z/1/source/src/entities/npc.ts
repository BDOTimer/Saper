/**
 * Система NPC: держит интерактивы «Поговорить» в контексте городской сцены
 * в соответствии с state.candidates (нане́нные уходят с улицы).
 *
 * Позиции кандидатов вычисляются детерминированно из данных (getNpcSpot),
 * поэтому интерактивы и меши (render/npcs.ts) всегда согласованы.
 *
 * ВАЖНО: диф делается по СИГНАТУРЕ (id+позиция+имя), а не по id: при загрузке
 * сейва приходит ДРУГОЙ пул с теми же id (c_1..c_7) — интерактивы обязаны
 * переехать за кандидатами, иначе промпт и меш окажутся в разных местах.
 */
import type { GameState } from '../types.js';
import type { SceneManager, SceneCtx } from '../core/sceneManager.js';
import type { System } from '../core/engine.js';
import { getNpcSpot } from '../data/candidates.js';

/** Радиус захвата разговора, м. */
const TALK_RADIUS = 1.7;

export class NpcSystem implements System {
  readonly id = 'npc';
  #city: SceneCtx | null;
  /** Сигнатура последнего собранного набора — пропускает лишнюю пересборку. */
  #signature = '';

  constructor(scenes: SceneManager) {
    this.#city = scenes.scene('city') ?? null;
  }

  update(_dt: number, state: GameState): void {
    const city = this.#city;
    if (!city) return;

    const present = state.candidates.filter((c) => !c.hired);
    const spots = present.map((c) => getNpcSpot(c, state.candidates));

    // Сигнатура: состав + точки. Менялась (найм/лоад/новая игра) — пересборка.
    const signature = present
      .map((c, i) => `${c.id}|${c.name}|${spots[i].x.toFixed(2)},${spots[i].z.toFixed(2)}`)
      .join(';');
    if (signature === this.#signature) return;
    this.#signature = signature;

    const others = city.interactables.filter((it) => !it.id.startsWith('npc:'));
    city.interactables = others.concat(
      present.map((c, i) => ({
        id: `npc:${c.id}`,
        pos: spots[i],
        label: `Поговорить: ${c.name}`,
        action: 'talk',
        ref: c.id,
        radius: TALK_RADIUS,
      })),
    );
  }
}
