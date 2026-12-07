/**
 * ДАННЫЕ КАНДИДАТОВ — генерация пула разработчиков для новой игры.
 *
 * Кандидаты — часть GameState (сериализуются в сейв), поэтому генерируются
 * ОДИН РАЗ при создании состояния (state/store.ts) и дальше живут в сейве.
 * Здесь только чистые данные и детерминированные функции: seeded RNG,
 * составление статов, расчёт точки стояния NPC у дома (те же данные города,
 * что строит 3D-сцену и мини-карту — единый источник правды).
 */
import type { Candidate, SpecId } from '../types.js';
import { CITY, districtOfBuilding } from './city.js';
import type { BuildingData, DistrictId, Vec2 } from './city.js';

// ---------- Специализации ----------

export interface SpecMeta {
  /** Человекочитаемое название. */
  label: string;
  /** Цвет тела NPC в 3D (three hex). */
  color: number;
  /** Цвет бейджа в диалоге (css hex). */
  css: string;
  /** Базовая ставка ₽/день на уровне 1. */
  baseSalary: number;
}

export const SPEC_META: Record<SpecId, SpecMeta> = {
  code: { label: 'Программист', color: 0x5b8dd9, css: '#5b8dd9', baseSalary: 260 },
  art: { label: 'Художник', color: 0xd96a8d, css: '#d96a8d', baseSalary: 230 },
  design: { label: 'Геймдизайнер', color: 0xe8a34d, css: '#e8a34d', baseSalary: 210 },
  sound: { label: 'Композитор', color: 0x6fbf8a, css: '#6fbf8a', baseSalary: 190 },
  qa: { label: 'Тестировщик', color: 0x9aa0a8, css: '#9aa0a8', baseSalary: 160 },
};

/** Множитель ставки по уровню: 1 → 1.0, 2 → 1.5, 3 → 2.2, 4 → 3.1, 5 → 4.2. */
const LEVEL_SALARY_MULT = [1, 1.5, 2.2, 3.1, 4.2];

/** Реплика кандидата в диалоге — вкус, без механик. */
export function levelQuote(level: number): string {
  switch (level) {
    case 1:
      return '«Начинающий, но горю желанием делать игры. И недорого.»';
    case 2:
      return '«Опыта хватает: шипованные релизы, пара джемов. Просит больше — делает больше.»';
    case 3:
      return '«Мастер своего дела. В портфолио — проекты, которые окупились.»';
    case 4:
      return '«Ветеран индустрии. Команды за мной выстроиваются, игры — продаются.»';
    default:
      return '«Легенда сцены. Дальше — только история индустрии.»';
  }
}

// ---------- Имена ----------

const FIRST_NAMES = [
  'Аня', 'Дима', 'Лена', 'Марат', 'Соня', 'Кирилл', 'Вика', 'Гоша',
  'Рита', 'Паша', 'Ника', 'Тимур', 'Оля', 'Стас', 'Дана', 'Лёша',
];

const LAST_NAMES = [
  'Кодова', 'Пикселев', 'Спрайткина', 'Коммитов', 'Патчин', 'Рендерова',
  'Багов', 'Лагунов', 'Скрипкина', 'Шейдеров', 'Билдова', 'Квестов',
];

// ---------- Детерминированный RNG ----------

/** mulberry32: быстрый seeded PRNG — генерация воспроизводима по seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Генерация пула ----------

interface PoolEntry {
  spec: SpecId;
  district: DistrictId;
}

/**
 * Пул кандидатов новой игры: 8 «спальных» (дёшево, уровни 1–3) и 3 элитных
 * (дорого, уровни 3–5). Каждый кандидат попадает в GameState.candidates.
 */
const POOL: PoolEntry[] = [
  { spec: 'code', district: 'sleep' },
  { spec: 'art', district: 'sleep' },
  { spec: 'design', district: 'sleep' },
  { spec: 'sound', district: 'sleep' },
  { spec: 'qa', district: 'sleep' },
  { spec: 'code', district: 'sleep' },
  { spec: 'art', district: 'sleep' },
  { spec: 'design', district: 'sleep' },
  { spec: 'code', district: 'elite' },
  { spec: 'art', district: 'elite' },
  { spec: 'design', district: 'elite' },
];

/** Наценка элитных кандидатов к базовой ставке. */
const ELITE_SALARY_MULT = 2.1;

export function generateCandidates(seed: number): Candidate[] {
  const rng = mulberry32(seed);
  const housesByDistrict = (district: DistrictId): BuildingData[] =>
    CITY.buildings.filter((b) => b.kind === 'residential' && !b.interiorId && districtOfBuilding(b) === district);

  const sleepHouses = housesByDistrict('sleep');
  const eliteHouses = housesByDistrict('elite');
  const firsts = shuffle(FIRST_NAMES, rng);
  const lasts = shuffle(LAST_NAMES, rng);

  return POOL.map((entry, i) => {
    const elite = entry.district === 'elite';
    const roll = rng();
    const level = elite ? 3 + Math.floor(rng() * 3) : roll < 0.2 ? 3 : roll < 0.55 ? 2 : 1;
    const jitter = 0.92 + rng() * 0.2;
    const base = SPEC_META[entry.spec].baseSalary * LEVEL_SALARY_MULT[level - 1] * (elite ? ELITE_SALARY_MULT : 1);
    const salary = Math.round((base * jitter) / 10) * 10;
    const morale = 60 + Math.floor(rng() * 35);
    const houses = elite ? eliteHouses : sleepHouses;

    return {
      id: `c_${i + 1}`,
      name: `${firsts[i % firsts.length]} ${lasts[(i * 5 + 3) % lasts.length]}`,
      spec: entry.spec,
      level,
      salary,
      morale,
      houseId: houses[i % houses.length].id,
      hired: false,
    };
  });
}

/** Fisher–Yates по копии массива (исходник не мутируется). */
function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------- Точки стояния NPC ----------

/**
 * Где стоит кандидат на улице: у южного фасада своего дома, на траве.
 * Слот внутри дома (несколько кандидатов у одного дома) раскидывает их
 * по X и чуть по Z, чтобы фигуры не сливались. Детерминированно по данным,
 * поэтому NpcSystem (интерактивы) и NpcViews (меши) согласованы без обмена.
 */
export function getNpcSpot(candidate: Candidate, all: readonly Candidate[]): Vec2 {
  const house = CITY.buildings.find((b) => b.id === candidate.houseId);
  if (!house) return { ...CITY.spawn };

  const sameHouse = all.filter((c) => !c.hired && c.houseId === candidate.houseId);
  const slot = Math.max(0, sameHouse.findIndex((c) => c.id === candidate.id));

  const dx = slot % 2 === 0 ? 1.9 : -1.9;
  const extraZ = Math.floor(slot / 2) * 1.2;
  return {
    x: house.pos.x + dx,
    z: house.pos.z + house.size.z / 2 + 1.7 + extraZ,
  };
}

/** Название игры по умолчанию для формы старта разработки. */
const TITLE_A = ['Пиксельный', 'Космический', 'Ленивый', 'Неоновый', 'Бумажный', 'Последний', 'Грибной', 'Железный'];
const TITLE_B = ['фермер', 'гонки', 'подземелье', 'курьер', 'детектив', 'зоопарк', 'механизм', 'паркур'];

export function randomGameTitle(): string {
  const a = TITLE_A[Math.floor(Math.random() * TITLE_A.length)];
  const b = TITLE_B[Math.floor(Math.random() * TITLE_B.length)];
  return `${a} ${b}`;
}
