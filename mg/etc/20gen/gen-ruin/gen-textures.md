# gen-textures.js — контракт модуля

Версия контракта: **1.0**
Модуль: `gen-textures.js` (ES-модуль, browser-only)
Peer-зависимость: **three.js ≥ r152** (используется API `colorSpace`; проверено на r160)

---

## 1. Назначение и границы

Модуль генерирует **процедурные бесшовные текстуры** (цвет + карта высот) на CPU
(Canvas 2D) и отдаёт их как `THREE.CanvasTexture`, а также сервисные спрайты.

**Модуль делает:**
- детерминированную по сиду генерацию пикселей (PRNG + value-noise);
- упаковку в текстуры с корректными настройками (sRGB / linear, RepeatWrapping);
- кэширование и ленивую генерацию;
- экспорт утилит сидирования (`mulberry32`, `hashString`, `ValueNoise`) для
  потребителей, строящих свои пайплайны (например, `house-ruin.js`).

**Модуль НЕ делает:**
- не создаёт материалы (`MeshStandardMaterial` и т.п.) — это потребитель;
- не назначает `repeat/offset` под конкретную геометрию;
- не загружает текстуры на GPU (загрузка происходит при первом рендере);
- не управляет памятью потребителя: **`dispose()` у фабрики нет** (см. §8);
- не работает в SSR / Web Worker без DOM (нужен `document.createElement('canvas')`).

Публичным является **только** API из §3. Всё остальное (`GEN`, `pixelPass`,
`brickPattern`, …) — внутреннее, может меняться без уведомления.

---

## 2. Требования к окружению

| Требование | Значение |
|---|---|
| Среда | Браузер, main thread, DOM + Canvas 2D |
| Загрузка | ES-модули по HTTP(S). `file://` не работает (CORS модулей) |
| three.js | ≥ r152, резолвится импорт-спецификатором `'three'` (importmap / bundler) |
| WebGL | Для отображения; сама генерация WebGL не требует |

```html
<script type="importmap">
{ "imports": { "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js" } }
</script>
```

---

## 3. Публичный API — сводка

| Экспорт | Вид | Назначение |
|---|---|---|
| `mulberry32(seed)` | `number → () => number` | Сид-PRNG, поток `[0,1)` |
| `hashString(str)` | `any → uint32` | FNV-1a хэш строки в сид |
| `ValueNoise` | class | Тайлящийся value-noise + fBm |
| `TEXTURE_DEFS` | `ReadonlyArray<{id,label,hint}>` | Каталог текстур (10 шт.) |
| `TextureFactory` | class | Генерация, кэш, прогресс |
| `makeDotTexture()` | `() → THREE.CanvasTexture` | Мягкая точка для частиц |
| `makeBeamTexture()` | `() → THREE.CanvasTexture` | Полоса света (light shaft) |
| `makeGrainURL()` | `() → string` | PNG data-URL зерна для CSS-оверлея |

---

## 4. Спецификации

### 4.1 `mulberry32(seed: number): () => number`

- `seed` приводится `>>> 0` (любое число допустимо, дробное усекается).
- Возвращает генератор: каждый вызов — следующее число в `[0, 1)`.
- **Гарантия:** одинаковый сид → идентичная последовательность на любой
  платформе (чистая арифметика `Math.imul`).
- Не криптографический. Период 2³².

### 4.2 `hashString(str): number`

- Вход приводится `String(str)`; допустимы любые значения.
- FNV-1a, результат — беззнаковый 32-битный整数 (`>>> 0`).
- Стабилен между платформами и версиями модуля (часть контракта сида).

### 4.3 `class ValueNoise`

```ts
new ValueNoise(rand: () => number)   // rand — например, mulberry32(seed)
noise.at(x: number, y: number, per: number): number   // [0,1)
noise.fbm(u: number, v: number, f0: number, oct?: number): number // [0,1), oct=4
```

| Метод | Контракт |
|---|---|
| `at(x, y, per)` | Value-noise с решёткой, замкнутой по модулю `per`. `per` — **целое ≥ 1**. `x, y` — любые float |
| `fbm(u, v, f0, oct)` | Сумма октав с частотами `f0·2ᵒ`, нормирована в `[0,1)`. **Бесшовность по `u,v ∈ [0,1)` гарантируется только при целом `f0`** |

Внутренний метод `lat()` публичен технически, но контрактом не покрыт.

### 4.4 `TEXTURE_DEFS`

Массив описателей в фиксированном порядке; **не мутировать**.

| # | `id` | `label` | `hint` |
|---|---|---|---|
| 1 | `brick` | Кирпичная кладка | стены · трубы |
| 2 | `brickUnit` | Кирпич (блок) | инстансы кладки |
| 3 | `concrete` | Бетон | плиты · перемычки |
| 4 | `plaster` | Штукатурка | фасадные панели |
| 5 | `wood` | Дерево | балки · рамы |
| 6 | `sand` | Песок | наносы |
| 7 | `gravel` | Щебень | завалы · насыпи |
| 8 | `rust` | Ржавый металл | кровля · бочка |
| 9 | `dirt` | Земля | грунт |
| 10 | `grass` | Трава | альфа-кусты |

`id` — единственные допустимые ключи для `TextureFactory.get()`.

### 4.5 `class TextureFactory`

```ts
new TextureFactory(options?: { size?: number; seed?: number })
// defaults: size = 512, seed = 20261228
```

| Член | Контракт |
|---|---|
| `size: number` | Базовый размер тайла, px. **Предусловие:** целое ≥ 128; рекомендуется степень двойки (256/512/1024). Не валидируется |
| `seed: number` | Приведён `>>> 0` |
| `tex: Map<string, TextureRecord>` | Кэш. Читать можно; писать/удалять — нельзя (кроме финальной очистки, §8) |
| `get(id): TextureRecord` | **Синхронно**, лениво, кэшируется. Повторный вызов возвращает **тот же объект** (identity). Неизвестный `id` → `TypeError` |
| `async generateAll(onProgress?): Promise<TextureFactory>` | Прогоняет все `TEXTURE_DEFS` через `get()`, возвращает `this`. Между текстурами уступает поток через `requestAnimationFrame` — UI успевает перерисоваться |

`onProgress(def, index, total)`: вызывается **после** генерации каждой текстуры;
`index` — 1-based; `def` — элемент `TEXTURE_DEFS`; `total = 10`.
Повторный `generateAll()` идемпотентен по содержимому (всё из кэша), колбэк всё
равно вызывается. Исключение внутри `get()` → reject промиса.

**Сид-схема (часть контракта воспроизводимости):**

```
rand  = mulberry32( hashString(id)       XOR seed )
noise = mulberry32( hashString(id + ':n') XOR seed )
```

Т.е. каждая текстура детерминирована парой `(seed, id)` независимо от порядка
генерации.

**Фактический размер:** `brickUnit` и `grass` → `max(128, size >> 2)`;
остальные → `size`.

### 4.6 `TextureRecord` (возврат `get`)

```ts
type TextureRecord = {
  map:     THREE.CanvasTexture;  // цвет
  bumpMap: THREE.CanvasTexture;  // карта высот (grayscale)
  canvas:  HTMLCanvasElement;    // исходник цвета (для превью/скачивания)
  size:    number;               // фактический размер тайла, px
  alpha:   boolean;              // true только у grass
};
```

Настройки текстур **на момент выдачи** (гарантируются):

| Параметр | `map` | `bumpMap` |
|---|---|---|
| `wrapS / wrapT` | `RepeatWrapping` | `RepeatWrapping` |
| `colorSpace` | `SRGBColorSpace` | linear (default) |
| `anisotropy` | 8 | 4 |
| Прозрачность | непрозрачна (кроме `grass`) | непрозрачна |

- Рендерер сам ограничит anisotropy максимумом GPU.
- `canvas` — **read-only по контракту**: рисование в него после выдачи
  рассинхронизирует `map`/`bumpMap`.
- Семантика `bumpMap`: 0 = низко, 1 = высоко; предназначена для
  `MeshStandardMaterial.bumpMap`, не для displacement.

### 4.7 Сервисные спрайты

| Функция | Результат | Контракт применения |
|---|---|---|
| `makeDotTexture()` | 64×64, радиальная белая точка → прозрачность, sRGB | `PointsMaterial.map`; для аддитивных частиц (`depthWrite:false`) |
| `makeBeamTexture()` | 128×256, горизонтальный градиент × вертикальное затухание, sRGB | Плоскости световых лучей; `AdditiveBlending`, `DoubleSide`, `depthWrite:false`, `fog:false` |
| `makeGrainURL()` | `data:image/png` 96×96, полупрозрачный шум | CSS `background-image` оверлея зерна. **Не детерминирована** (`Math.random`) — вне сид-контракта |

Каждый вызов создаёт **новую** текстуру — владение у вызывающего, он же делает
`dispose()`.

---

## 5. Каталог: содержимое тайла и рекомендации по материалу

| `id` | Рисунок тайла | Рекомендации потребителю |
|---|---|---|
| `brick` | 8 кирпичей × ~17 рядов, перевязка. Модуль кирпича в рисунке ≈ 0.48×0.24 м → **тайл ≈ 3.8×4.1 м** | `roughness .95`, `bumpScale .025`. UV труб/стен масштабировать из расчёта тайла |
| `brickUnit` | **Один** кирпич со сколами углов, намеренно светлый/ненасыщенный | Кладка инстансами: `BoxGeometry(0.46, 0.22, 0.24)`, цвет задаётся `InstancedMesh.setColorAt` (текстура — множитель). `bumpScale .015` |
| `concrete` | 4×4 панели, швы, отверстия опалубки, пятна, трещины | `bumpScale .03`, `repeat ~1.6` на плиту |
| `plaster` | Штукатурка с «проплешинами» кирпичной кладки (тот же масштаб, что `brick`) | Для `ExtrudeGeometry` (UV в метрах): `repeat ≈ 0.38` |
| `wood` | 6 досок на тайл, сучки, гвозди | `roughness .8`; масштаб доски задаёт потребитель через repeat |
| `sand` | Зерно + рябь | `roughness 1`, `repeat ~2.2` на насыпь |
| `gravel` | ~700 камней с гранями | `bumpScale .05`, `repeat ~2.6` |
| `rust` | Слоистая ржавчина, питтинг, царапины | `roughness .62`, `metalness .55` |
| `dirt` | Земля/трава патчами | `repeat 16` на плоскость 150 м (тайл ≈ 9.4 м) |
| `grass` | Пучки травы, **прозрачный фон** (`alpha:true`) | Обязательно `alphaTest ~0.45`, `side: DoubleSide`, `bumpMap: null` |

---

## 6. Гарантии

- **G1. Детерминизм.** Одна версия модуля + один `seed` + один `id` + один
  браузер/движок → попиксельно идентичный `canvas`. Порядок вызовов `get()`
  не влияет.
- **G2. Бесшовность.** Все тайлы замкнуты по обеим осям (noise с периодной
  решёткой; рисунки кратны тайлу). Стыки при `RepeatWrapping` не видны.
- **G3. Identity-кэш.** `get(id) === get(id)` до очистки.
- **G4. Ленивость.** `get()` генерирует только запрошенную текстуру;
  `generateAll()` не блокирует UI дольше одной текстуры за кадр.
- **G5. Корректность упаковки.** sRGB у цвета, linear у высот, Repeat — §4.6.
- **G6. Прогресс.** `onProgress` вызывается ровно `TEXTURE_DEFS.length` раз,
  строго по порядку каталога.

## 7. НЕ гарантируется

- **NG1.** Попиксельная идентичность **между браузерами/устройствами**
  (растеризация градиентов/штрихов Canvas 2D может отличаться). PRNG и noise —
  идентичны везде; расхождения возможны только в рисованных слоях (`gravel`).
- **NG2.** Попиксельная стабильность **между версиями модуля**: рисунок может
  быть улучшен. Не хэшируйте пиксели как «отпечаток сида».
- **NG3.** `get()` не уступает поток: одна текстура 512² может занять
  десятки–сотни мс. Для отзывчивого UI используйте `generateAll()`.
- **NG4.** Поведение при нарушении предусловий (`size` не целое / < 128,
  нецелый `per`/`f0`, мутация `canvas`/`tex`) — undefined.
- **NG5.** `makeGrainURL()` вне детерминизма.

---

## 8. Владение, shared-состояние и очистка

1. **Владелец `map`/`bumpMap` — фабрика.** Материалы потребителя ссылаются на
   общие текстуры. `material.dispose()` текстуры не трогает — и это правильно,
   пока ими пользуются другие материалы.
2. **`repeat/offset` — состояние текстуры, не материала.** Изменение
   `rec.map.repeat` влияет на **все** меши с этой текстурой. Паттерны:
   - один глобальный repeat на текстуру (назначается один раз при старте);
   - нужен разный repeat → `clone()` (изображение/GPU-источник общий,
     параметры раздельные):

   ```js
   const t = rec.map.clone();
   t.repeat.set(4, 2);
   t.needsUpdate = true;
   // клон владеет потребитель: t.dispose() при удалении меша
   // (исходный rec.map НЕ диспоузить)
   ```
3. **Финальная очистка фабрики** (сцена уничтожается, текстур больше никто
   не использует):

   ```js
   for (const rec of factory.tex.values()) {
     rec.map.dispose();
     rec.bumpMap.dispose();
   }
   factory.tex.clear();
   ```
4. Клоны и спрайты (`makeDotTexture` и т.п.) диспоузит их создатель.

---

## 9. Ошибки

| Условие | Поведение |
|---|---|
| `get('unknown')` | Синхронный `TypeError` (`GEN[id] is not a function`). Валидируйте id по `TEXTURE_DEFS` |
| `generateAll` при ошибке генерации | Reject промиса с исходной ошибкой; уже сгенерированное остаётся в кэше |
| Нет DOM (SSR/worker) | `ReferenceError: document is not defined` при первой генерации |
| `'three'` не резолвится | Ошибка загрузки модуля на этапе import (до любого кода) |
| Исчерпание памяти Canvas | Исключение из `getContext`/`createImageData` — не перехватывается модулем |

---

## 10. Производительность и память (ориентиры, desktop)

- Генерация одной текстуры 512²: ~20–120 мс; `generateAll()` ≈ 0.5–1.5 с.
- CPU-память на запись 512²: 2 канваса × 1 МБ ≈ 2 МБ.
- GPU на запись 512² (цвет+bump, RGBA+mips): ≈ 2.7 МБ; весь каталог ≈ 20–25 МБ.
- Загрузка на GPU — при первом рендере, не при `get()`.
- `size: 1024` умножает время ×4 и память ×4. Для мобильных рекомендуется 256.

---

## 11. Примеры

### 11.1 Быстрый старт

```js
import * as THREE from 'three';
import { TextureFactory } from './gen-textures.js';

const factory = new TextureFactory({ size: 512, seed: 12345 });
await factory.generateAll();

const rec = factory.get('concrete');
rec.map.repeat.set(1.6, 1.6);
rec.bumpMap.repeat.set(1.6, 1.6);

const mat = new THREE.MeshStandardMaterial({
  map: rec.map, bumpMap: rec.bumpMap, bumpScale: 0.03, roughness: 0.92,
});
```

### 11.2 Прогресс для UI

```js
await factory.generateAll((def, i, total) => {
  bar.style.width = (i / total * 100) + '%';
  log.textContent = 'Текстура: ' + def.label;   // кадр успеет отрисоваться
});
```

### 11.3 Кирпичная кладка инстансами (контракт `brickUnit`)

```js
const rec = factory.get('brickUnit');
const mat = new THREE.MeshStandardMaterial({
  map: rec.map, bumpMap: rec.bumpMap, bumpScale: 0.015, roughness: 0.93,
}); // color оставить белым — тон задаёт instanceColor

const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 0.22, 0.24), mat, N);
const c = new THREE.Color();
for (let i = 0; i < N; i++) {
  mesh.setMatrixAt(i, matrices[i]);
  mesh.setColorAt(i, c.setHSL(0.03, 0.5, 0.35)); // текстура светлая → умножение даёт тон
}
mesh.instanceColor.needsUpdate = true;
```

### 11.4 Трава (альфа)

```js
const rec = factory.get('grass'); // rec.alpha === true
const mat = new THREE.MeshStandardMaterial({
  map: rec.map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1,
});
```

### 11.5 Частицы и лучи

```js
import { makeDotTexture, makeBeamTexture } from './gen-textures.js';

const dust = new THREE.PointsMaterial({
  map: makeDotTexture(), size: 0.45, transparent: true, depthWrite: false,
});
const shaft = new THREE.MeshBasicMaterial({
  map: makeBeamTexture(), transparent: true, blending: THREE.AdditiveBlending,
  depthWrite: false, side: THREE.DoubleSide, fog: false,
});
```

### 11.6 Свой сид-пайплайн поверх утилит

```js
import { mulberry32, hashString, ValueNoise } from './gen-textures.js';

const seed  = hashString('my-object-42');
const rand  = mulberry32(seed);
const noise = new ValueNoise(mulberry32(seed ^ 0x9e3779b9));
const h = noise.fbm(0.3, 0.7, 8); // бесшовно, f0 целое
```

---

## 12. Версионирование контракта

**Стабильно (breaking только с мажорной версией):**
имена и сигнатуры экспортов §3; поля `TextureRecord`; `id` каталога;
сид-схема §4.5; настройки упаковки §4.6; семантика гарантий G1–G6.

**Может меняться минорно:**
конкретный рисунок текстур, новые `id` (добавление в конец `TEXTURE_DEFS`),
значения по умолчанию производительности, внутренние алгоритмы.

Потребителям: не зависеть от порядка пикселей, внутренних функций и числа
внутренних вызовов `rand()` — только от пунктов «Стабильно».