/**
 * RUNTIME-СОСТОЯНИЕ — переходные данные, которые НЕ сериализуются в сейв.
 *
 * Отличие от GameState: runtime живёт только внутри сессии (цель под курсором
 * взаимодействия, открытый модальный экран). Всё, что должно пережить
 * перезагрузку, — в GameState (state/store.ts).
 */
import type { Interactable } from '../core/sceneManager.js';

export type ModalId = 'none' | 'hire' | 'workshop' | 'publisher' | 'bank' | 'bankrupt';

export interface RuntimeState {
  /** Ближайший интерактивный объект — читают подсветка (render) и HUD. */
  interactTarget: Interactable | null;
  /** Открыт модальный экран: движение и скан целей заморожены. */
  modal: ModalId;
}

export function createRuntime(): RuntimeState {
  return { interactTarget: null, modal: 'none' };
}
