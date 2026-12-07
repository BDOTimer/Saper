/**
 * Типы состояния игры «Мастерская Игр — 26».
 *
 * ПРАВИЛО АРХИТЕКТУРЫ: в этом файле и во всей логике (systems/, services/,
 * entities/, state/, physics/) нет никаких зависимостей от Three.js.
 * Состояние — чистые данные, сериализуемые в JSON (см. core/save.ts).
 */

// ---------- Примитивы ----------

export interface Vec2 {
  x: number;
  z: number;
}

// ---------- Игрок ----------

export type PlayerMoveMode = 'walk' | 'run';

export interface PlayerState {
  pos: Vec2;
  /** Куда смотрит юнит, радианы. 0 = нос модели направлен в +Z. */
  facing: number;
  /** Текущий режим движения (для энергии). */
  moveMode: PlayerMoveMode;
  /** Фактическая скорость последнего тика, м/с (0 = стоит). */
  speed: number;
}

// ---------- Время ----------

export interface TimeState {
  day: number;
  /** Минуты с начала дня, 0..24*60. */
  minutes: number;
}

// ---------- Разработчики ----------

export type SpecId = 'code' | 'art' | 'design' | 'sound' | 'qa';

export interface DevUnit {
  id: string;
  name: string;
  spec: SpecId;
  /** 1..5 */
  level: number;
  /** ₽ в день */
  salary: number;
  /** 0..100 */
  morale: number;
}

export interface Candidate extends DevUnit {
  /** В каком доме живёт (data/city.ts → buildings[].id). */
  houseId: string;
  hired: boolean;
}

// ---------- Цех ----------

export interface WorkshopSlot {
  id: string;
  /** null = место пустое */
  devId: string | null;
  /** 0 = компьютера нет, 1..3 = уровень */
  computerLevel: 0 | 1 | 2 | 3;
}

export interface WorkshopState {
  id: string;
  districtId: string;
  owned: boolean;
  /** 1..3 — апгрейд помещения: множитель скорости и дневная аренда растут. */
  level: number;
  /** Дневная аренда/налог за помещение (зависит от уровня). */
  rentPerDay: number;
  slots: WorkshopSlot[];
  /** id апгрейдов из data/workshop.ts: 'coffee', 'decor', 'server'. */
  upgrades: string[];
}

// ---------- Производство ----------

export type ModuleId = 'gameplay' | 'graphics' | 'sound' | 'polish';
export type GameScale = 'small' | 'medium' | 'large';
export type GenreId = 'arcade' | 'rpg' | 'strategy' | 'music';

export interface ProductionState {
  gameId: string;
  title: string;
  genreId: GenreId;
  scale: GameScale;
  /** Прогресс каждого модуля 0..100. */
  modules: Record<ModuleId, number>;
  /** Накопленный вклад специализаций по модулям — для оценки качества. */
  contrib: Record<ModuleId, number>;
  /** Итоговое качество готовой игры 0..100 (считается при завершении). */
  quality: number;
  startedDay: number;
}

export type GameStatus = 'ready' | 'released' | 'archived';

export interface FinishedGame {
  id: string;
  title: string;
  genreId: GenreId;
  scale: GameScale;
  quality: number;
  createdDay: number;
  status: GameStatus;
  /** Осталось дней продаж (заполняется при подписании контракта). */
  salesDaysLeft: number;
  contractId: string | null;
}

// ---------- Экономика ----------

export type ContractStatus = 'offered' | 'signed' | 'released' | 'paid';

export interface Contract {
  id: string;
  publisherId: string;
  gameId: string;
  /** Доля издателя, 0..1 */
  royaltyPct: number;
  /** Аванс, выплачивается при подписании */
  advance: number;
  minQuality: number;
  status: ContractStatus;
}

export interface SaleRecord {
  day: number;
  gameId: string;
  /** Валовая выручка за день */
  gross: number;
  /** Часть издателя (gross * royaltyPct) */
  publisherCut: number;
}

export interface Loan {
  id: string;
  principal: number;
  /** Дневная ставка, доля */
  ratePerDay: number;
  /** Текущий долг (тело + начисленные проценты) */
  remaining: number;
}

// ---------- Корневое состояние ----------

export type SceneId = string; // 'city' | 'interior:<id>'

export interface GameState {
  /** Версия схемы сейва (core/save.ts мигрирует по ней). */
  version: number;
  scene: SceneId;
  player: PlayerState;
  time: TimeState;
  money: number;
  /** 0..100 */
  energy: number;
  /** 0..100 — растёт от релизов, влияет на авансы и продажи. */
  reputation: number;
  flags: Record<string, number | string | boolean>;

  team: DevUnit[];
  candidates: Candidate[];
  workshop: WorkshopState | null;
  production: ProductionState | null;
  /** Готовые и выпущенные игры. */
  games: FinishedGame[];
  contracts: Contract[];
  sales: SaleRecord[];
  loans: Loan[];
}
