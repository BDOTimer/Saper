/**
 * Минимальная типизированная шина событий (pub/sub без зависимостей).
 *
 * Системы эмитят ФАКТЫ («деньги изменились», «день закончился»), UI подписан
 * на них — так UI не опрашивает весь state каждый кадр. Обратная связь
 * (UI → системы) шлётся тоже через шину или через ввод (core/input.ts).
 */

/** Событийная карта — type alias (не interface): нужен неявный индексный подписи для generic-констрейнта. */
import type { Interactable } from './sceneManager.js';
import type { GameScale, GenreId, SpecId } from '../types.js';

export type GameEvents = {
  'scene:changed': { from: string; to: string };
  /** Телепорт игрока (вход/выход из интерьера, загрузка сейва) — камера снапится. */
  'player:teleported': { x: number; z: number };
  /** Сменилась цель взаимодействия (null = цели нет) — HUD показывает промпт «E». */
  'interact:target': { target: Interactable | null };
  /** Игрок нажал E у NPC-кандидата — диалог найма открывается (ui/screens). */
  'npc:talk': { candidateId: string };
  /** Кнопка «Нанять» в диалоге — TeamSystem валидирует и исполняет. */
  'team:hire': { candidateId: string };
  /** Кандидат официально в команде: NPC уходит с улицы, счётчик команды растёт. */
  'team:hired': { candidateId: string; name: string; spec: SpecId; salary: number };
  /** Модальные экраны открылись/закрылись (runtime.modal = id экрана). */
  'ui:workshop': Record<string, never>;
  'ui:publisher': { publisherId: string };
  'ui:bank': Record<string, never>;
  /** Сон в кровати: InteractionSystem просит TimeSystem перемотать до 8:00. */
  'player:sleep': Record<string, never>;
  /** Тик времени: продвинуто N игровых минут (может быть большой прыжок — сон). */
  'time:advanced': { minutes: number };
  /** Наступил новый день (после полуночи): экономика считает расчётный час. */
  'day:started': { day: number };
  /** Состав цеха/производство изменились (найм, комп, слоты, старт, отмена, релиз). */
  'workshop:changed': Record<string, never>;
  /** Игра завершена командой. */
  'game:finished': { gameId: string; title: string; quality: number };
  /** Контракт подписан у издателя. */
  'contract:signed': { publisherId: string; gameId: string };
  /** Случайное событие разработки. */
  'dev:event': { text: string };
  /** Деньги ушли в минус — предупреждение один раз за серию. */
  'economy:debt': { money: number };
  /** Долг превысил порог — экран банкротства. */
  'game:bankrupt': Record<string, never>;
  /** Диалог закрыт (кнопка/Esc/найм/загрузка сейва) — системы возобновляют работу. */
  'dialogue:closed': Record<string, never>;
  /** Команды цеха (WorkshopService валидирует и исполняет). */
  'workshop:buy': Record<string, never>;
  'workshop:computer': { slotId: string };
  'workshop:assign': { slotId: string; devId: string };
  'workshop:unassign': { slotId: string };
  'workshop:start': { genreId: GenreId; scale: GameScale; title: string };
  'workshop:cancel': Record<string, never>;
  'workshop:upgrade': { upgradeId: string };
  'workshop:levelup': Record<string, never>;
  /** Подписать контракт издателя (PublishingService). */
  'publish:sign': { gameId: string; publisherId: string };
  /** Команды банка (BankService). */
  'bank:loan': { principal: number };
  'bank:repay': { loanId: string };
  'save:written': { at: number };
  'save:loaded': { day: number };
  /** Универсальное уведомление в HUD (тост). */
  notify: { text: string; kind: 'info' | 'good' | 'warn' };
};

export class EventBus<TEvents extends Record<string, unknown>> {
  #map = new Map<keyof TEvents, Set<(payload: unknown) => void>>();

  /** Подписка; возвращает функцию отписки. */
  on<K extends keyof TEvents>(type: K, fn: (payload: TEvents[K]) => void): () => void {
    let set = this.#map.get(type);
    if (!set) {
      set = new Set();
      this.#map.set(type, set);
    }
    const wrapped = fn as (payload: unknown) => void;
    set.add(wrapped);
    return () => {
      set.delete(wrapped);
    };
  }

  emit<K extends keyof TEvents>(type: K, payload: TEvents[K]): void {
    this.#map.get(type)?.forEach((fn) => fn(payload));
  }
}
