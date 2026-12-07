/**
 * Физика: кинематика «круг vs AABB» для топдауна.
 *
 * МОДУЛЬ ИЗОЛИРОВАН СПЕЦИАЛЬНО: снаружи он выставляет только
 * queryNearby / resolveCircleAABB / moveCircle — если позже понадобится
 * cannon-es, меняем реализацию здесь, не трогая entities и systems.
 *
 * Все координаты — плоскость XZ, чистая математика без THREE.
 */

export interface AABB {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface Circle {
  x: number;
  z: number;
  r: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

const EPS = 1e-8;

/** AABB из центра и габаритов (удобно для данных из data/city.ts). */
export function aabbFromCenterSize(center: Vec2, size: { x: number; z: number }): AABB {
  return {
    minX: center.x - size.x / 2,
    minZ: center.z - size.z / 2,
    maxX: center.x + size.x / 2,
    maxZ: center.z + size.z / 2,
  };
}

/**
 * Равномерная сетка (spatial hash) — broadphase для статичных коллайдеров.
 * Мир добавляет все дома/пропы/границы один раз при построении сцены.
 */
export class ColliderGrid {
  #cellSize: number;
  #cells = new Map<string, AABB[]>();

  constructor(cellSize = 8) {
    this.#cellSize = Math.max(1, cellSize);
  }

  add(box: AABB): void {
    const cs = this.#cellSize;
    const cx0 = Math.floor(box.minX / cs);
    const cx1 = Math.floor(box.maxX / cs);
    const cz0 = Math.floor(box.minZ / cs);
    const cz1 = Math.floor(box.maxZ / cs);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = this.#key(cx, cz);
        let list = this.#cells.get(key);
        if (!list) {
          list = [];
          this.#cells.set(key, list);
        }
        list.push(box);
      }
    }
  }

  /** Все коллайдеры, чьи ячейки пересекают окружность (x, z, r). Без дубликатов. */
  queryNearby(x: number, z: number, r: number): AABB[] {
    const cs = this.#cellSize;
    const cx0 = Math.floor((x - r) / cs);
    const cx1 = Math.floor((x + r) / cs);
    const cz0 = Math.floor((z - r) / cs);
    const cz1 = Math.floor((z + r) / cs);
    const result: AABB[] = [];
    const seen = new Set<AABB>();
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const list = this.#cells.get(this.#key(cx, cz));
        if (!list) continue;
        for (const box of list) {
          if (!seen.has(box)) {
            seen.add(box);
            result.push(box);
          }
        }
      }
    }
    return result;
  }

  #key(cx: number, cz: number): string {
    return `${cx}|${cz}`;
  }
}

/**
 * Разрешение пересечения круга и AABB.
 * Возвращает новую позицию центра круга либо null, если пересечения нет.
 *  - центр вне бокса: выталкивание вдоль нормали к ближайшей точке бокса;
 *  - центр внутри бокса: выталкивание через грань с минимальным проникновением.
 */
export function resolveCircleAABB(circle: Circle, box: AABB): Vec2 | null {
  const closestX = clamp(circle.x, box.minX, box.maxX);
  const closestZ = clamp(circle.z, box.minZ, box.maxZ);
  const dx = circle.x - closestX;
  const dz = circle.z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq > circle.r * circle.r) return null;

  if (distSq > EPS) {
    const dist = Math.sqrt(distSq);
    const push = circle.r - dist;
    return {
      x: circle.x + (dx / dist) * push,
      z: circle.z + (dz / dist) * push,
    };
  }

  // Центр внутри бокса — редкий случай (телепорт/спавн в стене).
  const penLeft = circle.x - box.minX;
  const penRight = box.maxX - circle.x;
  const penTop = circle.z - box.minZ;
  const penBottom = box.maxZ - circle.z;
  const minPen = Math.min(penLeft, penRight, penTop, penBottom);
  if (minPen === penLeft) return { x: box.minX - circle.r, z: circle.z };
  if (minPen === penRight) return { x: box.maxX + circle.r, z: circle.z };
  if (minPen === penTop) return { x: circle.x, z: box.minZ - circle.r };
  return { x: circle.x, z: box.maxZ + circle.r };
}

/**
 * Интеграция круга с последующим разрешением коллизий.
 * Несколько итераций отрабатывают «уголок» из двух боксов за один тик.
 */
export function moveCircle(
  grid: ColliderGrid,
  pos: Vec2,
  dx: number,
  dz: number,
  radius: number,
  iterations = 3,
): Vec2 {
  let x = pos.x + dx;
  let z = pos.z + dz;
  const circle: Circle = { x, z, r: radius };

  for (let i = 0; i < iterations; i++) {
    let resolved = false;
    for (const box of grid.queryNearby(circle.x, circle.z, radius)) {
      const fix = resolveCircleAABB(circle, box);
      if (fix) {
        circle.x = fix.x;
        circle.z = fix.z;
        resolved = true;
      }
    }
    if (!resolved) break;
  }

  return { x: circle.x, z: circle.z };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
