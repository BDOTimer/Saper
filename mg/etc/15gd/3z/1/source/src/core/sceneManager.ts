/**
 * Менеджер сцен: город и интерьеры — отдельные THREE.Scene с собственными
 * наборами коллайдеров и интерактивных объектов. Переключение = смена
 * активного контекста (позже — с fade), никакого телепорта внутри одной сцены.
 */
import type * as THREE from 'three';
import type { ColliderGrid } from '../physics/collision.js';
import type { EventBus } from './events.js';
import type { GameEvents } from './events.js';

/** Точка взаимодействия: дверь, NPC, терминал (сканируется entities/interaction.ts). */
export interface Interactable {
  id: string;
  pos: { x: number; z: number };
  /** Текст подсказки над «E», например: «Войти: Цех „Пиксель“». */
  label: string;
  /** Код действия для обработчика: 'talk' | 'enter' | 'exit' | 'use' ... */
  action: string;
  /** Данные-ссылка действия: id интерьера при 'enter', id дома при 'exit'. */
  ref?: string;
  /** Радиус захвата, м (по умолчанию — общий). */
  radius?: number;
}

/** Контекст одной логической сцены. */
export interface SceneCtx {
  id: string;
  three: THREE.Scene;
  colliders: ColliderGrid;
  interactables: Interactable[];
}

export class SceneManager {
  #scenes = new Map<string, SceneCtx>();
  #activeId = '';

  constructor(private bus: EventBus<GameEvents>) {}

  register(ctx: SceneCtx): void {
    this.#scenes.set(ctx.id, ctx);
    if (!this.#activeId) this.#activeId = ctx.id;
  }

  get activeId(): string {
    return this.#activeId;
  }

  get active(): SceneCtx {
    const ctx = this.#scenes.get(this.#activeId);
    if (!ctx) throw new Error(`Активная сцена не зарегистрирована: "${this.#activeId}"`);
    return ctx;
  }

  /** Доступ к конкретной сцене по id (например, город для интерактивов NPC). */
  scene(id: string): SceneCtx | undefined {
    return this.#scenes.get(id);
  }

  switchTo(id: string): void {
    if (id === this.#activeId) return;
    const ctx = this.#scenes.get(id);
    if (!ctx) throw new Error(`Сцена не зарегистрирована: "${id}"`);
    const from = this.#activeId;
    this.#activeId = id;
    this.bus.emit('scene:changed', { from, to: id });
  }
}
