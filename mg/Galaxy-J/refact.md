# Рефакторинг Galaxy-J: аудит и план

**Дата:** 2026-12-11
**Объём:** аудит, план и журнал выполненных изменений.
**Целевая модель:** classic-скрипты без сборки (сохраняем `<script src>`), с постепенным наведением порядка и обратной совместимостью.
**Статус на 2026-12-11:** P0-фиксы закрыты, загрузка переведена на `defer`, базовый namespace `GJ` внедрён. Этап 4 (декомпозиция HTML) не начат.

---

## 1. Резюме

Проект — статическая Three.js-игра (Elite-подобный прототип) без сборщика и пакетного менеджера.

Текущие показатели:

- 49 файлов `*.js/*.html/*.css`, суммарно ~849 КБ.
- Главная точка входа `g-start-loop.html` — 2066 строк, почти вся игра в одном inline-модуле.
- Смешаны две модели загрузки: классические `<script>` с глобальными объектами и ES-модули (`import/export`).
- Нет `package.json`, `jsconfig.json`, линтера, автотестов, CI.
- Есть реальные баги уровня P0, ломающие отдельные сценарии (стыковка, загрузка тестовых страниц, меню «Продолжить»).

Главная цель рефакторинга — **не переписать игру, а снизить связность и риск**:

1. Убрать P0-баги.
2. Сделать загрузку скриптов предсказуемой.
3. Заменить «россыпь глобалов» единым namespace `GJ`.
4. Вынести игровые подсистемы из HTML в отдельные файлы.
5. Подготовить почву для тестов и дальнейшей оптимизации.

---

## 2. Карта проекта

### 2.1. Точки входа

| Файл | Роль |
|---|---|
| `g-menu.html` | Главное меню, профили, настройки, список героев |
| `g-start-loop.html` | Игровая сессия (основной монолит) |
| `test.html` | Упрощённая тестовая страница (битые пути исправлены) |
| `tests/test.storage.html` | Тест хранилища (ссылается на отсутствующий файл) |

### 2.2. Модули и их глобалы

| Файл | Что определяет | Зависит от глобалов |
|---|---|---|
| `js/foos.js` | `FO`, `ED` | — |
| `js/ui-cursor.js` | автоскрытие курсора | DOM |
| `person/profile-store.js` | `ProfileStore` | `localStorage` |
| `ui/settings.js` | `Settings` | `ProfileStore` |
| `ui/heroes-list.js` | `HeroesList` | `ProfileStore` |
| `snd/g-mus-fon.js` | `MusFon1` | DOM/Audio |
| `glb-models/glb-factor.js` | `GLB`, `ModelFactory` | `THREE`, `GLTFLoader` |
| `galaxy/universe.js` | `UniverseJS` | — |
| `galaxy/galaxy.js` | `Galaxy` | `GAME`, `UniverseJS`, `SNDS` |
| `person/pers.js` | `Pers` | `Settings`, `GAME`, `FO`, `Game` |
| `ships/ship-cargo-a.js` | `CargoA` | `GAME`, `SNDS` |
| `ships/ship.js` | `Ship` | `Settings`, `CargoA`, `TRADE` |
| `js/game.js` | `Game`, `CameraFar` | `THREE`, `ProfileStore`, `ED` |
| `galaxy/model-trade-a.js` | `ModelTradeA` | — |
| `galaxy/star-A.js` | `StarA` | `THREE` |
| `galaxy/star-G.js` | `StarG` | `THREE` (загружен, но закомментирован) |
| `galaxy/planet.js` | `PLANET`, `PlanetsManager` | `THREE` |
| `galaxy/hyperfx.js` | `HYPERFX` | `THREE`, DOM |
| `galaxy/skystar.js` | `SKYSTAR` | `THREE` |
| `station/station.js` | `Station` | `THREE`, `GAME`, `UniverseJS` |
| `station/station-trade.js` | `TRADE` | `SNDS`, DOM |
| `galaxy/enemy-a.js` | `EnemyA`, `ExplosionEffect` | `Settings`, `SNDS`, `GAME` |
| `ships/radar-holo.js` | `RadarHolo` | `THREE` |
| `ui/help.js` | `HELP` | `SNDS`, DOM |
| `snd/g-sound-lib.js` | `SNDS` (локально `kit`) | `Settings` |
| `snd/!snd-center.js` | `SNDFON` (ES-модуль) | `MusFon1`, DOM |
| `ui/p-left.js` | `PANEL_L` (ES-модуль) | DOM |
| `gen-props/meteors.js` | `Meteors` (ES-модуль) | `THREE` |

### 2.3. Старт-ап `g-start-loop.html`

1. `<head>`: CSS, шрифты.
2. `<body>`: HUD-разметка.
3. `importmap` (`three`, `three/addons/`, неиспользуемый `app/`).
4. `<script type="module">`: импорт `THREE`, установка `window.THREE`, событие `three-ready`. **Модуль отложенный.**
5. Классические `<script src>`: парсятся и исполняются сразу, до отложенного модуля.
6. Inline `<script>`: конфиг `SNDFON_CONFIG`.
7. `<script type="module">`: `SNDFON.attachTo(PANEL_L)`, ресайз/визибилити.
8. `<script type="module">`: **вся игра** (эффекты, сцена, ввод, цикл, гиперпрыжок, HUD).

**Риск:** классические скрипты исполняются раньше, чем `window.THREE` установлен. Сейчас это работает только потому, что `THREE` используется в момент вызова, а не при объявлении классов. Любой top-level вызов `THREE` в classic-скрипте сломает загрузку.

---

## 3. Реестр проблем

Приоритеты:

- **P0** — ломает работу или является прямой ошибкой исполнения.
- **P1** — архитектурный долг, высокая связность, риск регрессий.
- **P2** — чистота кода, производительность, дубликаты, мёртвые файлы.

### 3.1. P0 — критичные

| # | Где | Проблема | Решение |
|---|---|---|---|
| P0-1 | `g-start-loop.html:1445`, `:1470` | `kit.sounds.docking/dockout` — `kit` объявлен внутри IIFE `snd/g-sound-lib.js:165`, снаружи недоступен → `ReferenceError` при стыковке/отстыковке | Использовать `SNDS.docking` / `SNDS.dockout` или экспортировать фасад (`GJ.Audio.dock()`); не ссылаться на внутренний `kit` |
| P0-2 | `g-start-loop.html:1254` | Недописанное `pers.set` — мёртвый оператор | Удалить |
| P0-3 | `js/game.js:187-189` | После `typeof ProfileStore === "undefined"` выполняется `console.assert(ProfileStore === null, ...)` → обращение к необъявленной переменной, возможен `ReferenceError` | Заменить на `console.warn("[save] ProfileStore недоступен")` и `return` |
| P0-4 | `test.html:248-256` | Подключены отсутствующие `galaxy/star.js`, `js/help.js`, `../js/sound-lib.js` | Обновить на актуальные пути или удалить страницу |
| P0-5 | `g-menu.html:345` | Битый путь `mg/elite/g-start-loop.html?continue=1` | Заменить на `g-start-loop.html`; обработку `?continue` либо реализовать, либо убрать |
| P0-6 | `g-start-loop.html` | `?continue` нигде не читается (`URLSearchParams` отсутствует) | В `Boot`/`Game` учитывать параметр: продолжать сейв или новую игру |
| P0-7 | `galaxy/galaxy.js:128` | `Galaxy.rnd(0, Galaxy.SIGNS.length)` даёт индекс `0..length`, возможен `undefined` | Использовать `rnd(0, length - 1)` (если метод нужен) |
| P0-8 | `js/game.js:414-419` | `module.exports = Game; module.exports = CameraFar;` — второй экспорт затирает первый; `window.exports = CameraFar` | Разделить экспорты или удалить неиспользуемый `CameraFar` |

### 3.2. P1 — архитектура и связность

| # | Область | Проблема | Решение |
|---|---|---|---|
| P1-1 | Загрузка | classic-скрипты исполняются до установки `window.THREE` | Единый `bootstrap` после `three-ready`; либо глобальная сборка THREE; либо весь запуск в одном модуле |
| P1-2 | Глобалы | 199 обращений к `window.*`; модули читают `GAME`, `Settings`, `SNDS`, `TRADE`, `FO` | Namespace `GJ` + внедрение зависимостей через `AppContext`; `window.*` — только временные шимы |
| P1-3 | Персистентность | Кредиты меняются в обход `ED` и `save`: `g-start-loop.html:461`, `:1038`, `:1264`; в `js/game.js:164-170` «античит» ставит `999` при остатке | Единый `Economy`/`Wallet` API: `add/spend/set`, всё через сохранение |
| P1-4 | Аудио | 5 подсистем: `MusFon1`, `SNDS`, `SNDFON`, `g-click-sound`, `radio-overlay`; дубли вызовов | Один фасад `GJ.Audio` поверх существующих; убрать прямые `SNDS.*` из систем |
| P1-5 | Дубли | `mulberry32` в 4 файлах, `strHash` в 2 | Вынести в `js/rng.js` (namespace `GJ.RNG`) |
| P1-6 | Монолит | `g-start-loop.html` — 2066 строк | Поэтапно вынести системы в `js/systems/*` |
| P1-7 | Сохранение | `Game._snapshot/_restore` смешивает pers/ship/universe/cargo/world | Выделить `SaveManager` со схемой и версионированием |
| P1-8 | UI-оверлеи | `HELP`, `GALAXY`, `TRADE`, `CargoA.view` независимо управляют `display`, `z-index`, `Esc` | `OverlayManager` (стек, фокус, `Esc`, пауза) |
| P1-9 | Скрытые зависимости | `Galaxy`, `Station`, `EnemyA`, `Pers`, `Ship` требуют глобальный `GAME` | Передавать зависимости в конструктор/`init`, не читать глобал |
| P1-10 | Двойные звуки | `ui/help.js:210-211`, `galaxy/galaxy.js:365-366` — обе ветки одинаковы | Развести open/close звуки или упростить |

### 3.3. P2 — чистота, производительность, мёртвый код

| # | Область | Проблема | Решение |
|---|---|---|---|
| P2-1 | Производительность | Пыль: 3000 частиц в JS-цикле каждый кадр (`g-start-loop.html:1666`) | Шейдер/`Points`-дрейф, обновление реже, `Float32Array` без лишних чтений |
| P2-2 | Производительность | Аллокации в кадре: `new THREE.Vector3` в коллизиях (`:1766-1769`), `.clone()` в лазерах/метеорах (`:1639-1642`) | Переиспользуемые временные векторы на модуль |
| P2-3 | Производительность | Синхронная генерация `CanvasTexture` планет при гиперпрыжке | Кеш текстур по сиду, генерация порциями/в `requestIdleCallback` |
| P2-4 | Производительность | Нет LOD/instancing, текстуры без ограничения | LOD для станции/планет, `InstancedMesh` для метеоров |
| P2-5 | Мёртвый код | `galaxy/star-G.js` закомментирован (`:287-289`), но грузится | Удалить из HTML или из проекта |
| P2-6 | Мёртвый код | `ships/ship-update-a.js`, `person/ui-test-1.js`, `js/radio-overlay.js` не подключены | Удалить или перенести в `_archive/` |
| P2-7 | Мёртвый код | `CameraFar` в `js/game.js:344` не используется | Удалить |
| P2-8 | Дубликаты | `!doc/planet-v1.js`, `planet-v2.js`, `planet-glm.js`, `storage.js`, `help-v2.js`, `js.rar` | Удалить/архивировать |
| P2-9 | Кеш | Версия `?v=0.4.7.2` только в неиспользуемом `app/` | Единая версия для всех ассетов или `no-cache` сервер |
| P2-10 | Стиль | Inline-стили в JS (`ui/help.js`, `snd/!snd-center.js`) и большие inline `<style>` | Вынести в CSS-файлы |
| P2-11 | Логи | 110 вызовов `console.*` в рантайме | Обёртка `GJ.Log` с уровнями и флагом |
| P2-12 | Безопасность | `ED` — не шифрование, а обратимое умножение; localStorage легко правится | Не считать защитой; при необходимости — серверная валидация |

---

## 4. Целевая архитектура (classic-скрипты)

Без сборщика и без перехода на ES-модули целиком. Один namespace + явные зависимости.

```
window.GJ
├── App            — boot, старт/пауза/рестарт, реестр систем
├── Bus            — события (on/off/emit)
├── Registry       — сервисы (get/set), заменяет прямые глобалы
├── Loop           — rAF, dt, фиксированный шаг при необходимости
├── Log            — уровни логирования
├── RNG            — mulberry32, hashCombine, mix32, strHash
├── Audio          — фасад: music/sfx/radio/dock
├── Save           — схема, версия, load/save/migrate
├── Modules        — UniverseJS, Galaxy, Pers, Ship, CargoA, Station, Trade, …
├── Systems        — Input, Scene, Combat, HyperJump, Enemies, Planets, Radar
└── UI             — HUD, Help, GalaxyMap, Trade, Cargo, Panels, Overlays
```

### 4.1. Принципы

1. **Один глобал.** Всё публичное — через `window.GJ`. Остальные `window.*` — только шимы на время миграции.
2. **Зависимости сверху вниз.** Модуль не ищет `GAME` сам, а получает `ctx`/`game` в `init()`.
3. **События вместо прямых вызовов.** Бой, смерть, стыковка, смена звезды — через `GJ.Bus`.
4. **Один источник правды.** Ресурсы игрока — `Game.pers`/`Ship`, доступ только через API (`Game.wallet`, `Ship.damage`, `Ship.refuel`).
5. **Один вход.** `js/boot.js` — единственное место, где создаётся `Game` и стартует цикл.
6. **Совместимость.** На каждом шаге игра остаётся рабочей; старые имена сохраняются как алиасы.

### 4.2. Предлагаемая структура каталогов

```
js/
├── core/
│   ├── gj.js          — namespace + шимы
│   ├── bus.js
│   ├── registry.js
│   ├── loop.js
│   ├── rng.js
│   └── log.js
├── systems/
│   ├── input.js
│   ├── player-controller.js
│   ├── combat.js
│   ├── hyper-jump.js
│   ├── scene-system.js
│   ├── enemies.js
│   ├── planets.js
│   ├── radar.js
│   └── save-manager.js
├── ui/
│   ├── hud.js
│   ├── overlay-manager.js
│   └── … (help/galaxy/trade/cargo/panels)
├── modules/
│   └── … (переносимые galaxy/person/ships/station)
└── boot.js            — единственный старт
```

> Перемещение файлов — отдельный этап. На первом проходе можно оставить пути и только добавить `core/`.

---

## 5. План миграции

### Этап 0 — страховка

- [ ] Зафиксировать текущее состояние (ветка/архив).
- [ ] Добавить `jsconfig.json` (см. §7).
- [x] Составить smoke-чеклист (§8) и прогнать базовые сценарии в headless Chrome.
- [x] Включить `no-cache` сервер (`no_cache_server.bat`) для проверок.

**Критерий:** известен baseline, все текущие сценарии работают.

### Этап 1 — этот документ

- [x] Аудит и план (`refact.md`).

### Этап 2 — P0-фиксы (низкий риск)

- [x] P0-1: заменить `kit.sounds.*` на `SNDS.*`.
- [x] P0-2: удалить `pers.set`.
- [x] P0-3: исправить `console.assert`.
- [x] P0-4/P0-5/P0-6: битые пути и `?continue` (пункт меню оказался «НАСТРОЙКИ», мёртвый `?continue` убран).
- [x] P0-7: индекс `SIGNS`.
- [x] P0-8: экспорты `Game`.
- [x] P1-10: двойные звуки.

**Критерий:** стыковка, меню, тестовые страницы не падают.

### Этап 3 — namespace и шимы

- [x] Создать `js/core/gj.js`: `window.GJ = { … }`, алиасы `window.GAME`, `window.GALAXY`, `window.TRADE`, `window.SNDS` и т.д.
- [x] Перевести `Settings`, `ProfileStore`, `FO`, `ED` под `GJ`.
- [x] Ввести `GJ.Registry` и `GJ.Bus`.
- [x] Заменить прямые обращения к `GAME` в `Galaxy`, `Pers`, `Ship`, `Station`, `EnemyA` на `ctx`/`GJ.get`.

**Критерий:** модули можно создать с явными зависимостями; старый код продолжает работать.

### Этап 4 — декомпозиция `g-start-loop.html`

Статус: **не начат**.

Выносить по одной системе, сохраняя поведение:

1. `InputSystem` — `keys`, `keydown/keyup`, `Escape`, `F/T/M/J/G/O`, полноэкранный режим.
2. `HUDView` — элементы, `updateHUD`, компас, `setSystem`, `setStatus`.
3. `SaveManager` — `saveGame`, `commitHeroRecord`, `resetGame`.
4. `HyperJumpSystem` — `tryHyperJump`, `completeHyperJump`, `updateHyper`, `HYPERFX`.
5. `CombatSystem` — лазеры, попадания, урон, `fire`, `spawnLaser`, `spawnHitFlash`.
6. `SceneSystem` — `buildSystemFromStar`, `clearSystem`, пыль, метеоры, звёздное небо.
7. `DockingSystem` — `setOnDock`, `setOutDock`, `getLandingStatus`.
8. `PlayerController` — тяга, вращение, топливо, границы.
9. `Boot` — создание `Game`, сцены, камеры, рендерера, запуск `Loop`.

**Критерий:** `g-start-loop.html` содержит только разметку и подключение скриптов; логики < 100 строк.

### Этап 5 — унификация

- [ ] `GJ.RNG` вместо дублей `mulberry32`/`strHash`.
- [ ] `GJ.Audio` — единая точка для `MusFon1`/`SNDS`/`SNDFON`/click/radio.
- [ ] `OverlayManager` — стек оверлеев, `Esc`, пауза, фокус.
- [ ] `GJ.Save` — схема, миграции версий, валидация, один API для кредитов.
- [ ] Удалить/архивировать мёртвые файлы и `!doc`-дубликаты.

### Этап 6 — производительность и тесты

- [ ] Пыль: вынести движение в шейдер или обновлять реже.
- [ ] Убрать аллокации в кадре (переиспользуемые векторы).
- [ ] Кеш текстур планет/станций.
- [ ] LOD/instancing для метеоров и моделей.
- [ ] Тесты: `Universe`, `RNG`, `ED`, `CargoA`, `ProfileStore`, `Game._snapshot/_restore` (Node/`tests/`).
- [ ] ESLint/Prettier, опционально.

---

## 6. Рекомендации по файлам

### 6.1. `g-start-loop.html`

- Разбить на системы (§5, этап 4).
- Вынести HUD-разметку в шаблон/`<template>` или собирать в `HUDView`.
- Убрать inline-стили и мёртвые комментарии.
- Оставить только:
  ```html
  <script src="./js/core/gj.js"></script>
  … modules …
  <script src="./js/boot.js"></script>
  ```
- Порядок загрузки — см. §6.10.

### 6.2. `js/game.js`

- `_snapshot/_restore` → `SaveManager` с явной схемой и версией.
- Убрать «античит» `ED.d` с магическим `543 + 456`.
- `CameraFar` удалить или вынести в `systems/camera-far.js` (сейчас не используется).
- Убрать `window.exports = CameraFar`.
- `load()` не должен молча выходить: логировать причину.

### 6.3. `person/pers.js`

- Убрать `Settings`, `GAME`, `FO`, `Game` из методов.
- `setPositionJump(camera)` — принимать камеру/контекст.
- Навигация (`indexGalaxy/indexStar`) должна синхронизироваться с `Universe` через один метод, а не в двух местах.
- `getScore()` — политика очков в одном месте.

### 6.4. `ships/ship.js`

- Убрать побочный эффект `if (!Settings.isSpawnEnemies) fuel_rate = 0` из конструктора.
- `tradeOn/tradeOut` — перенести в `TradeSystem`, корабль не должен знать про `TRADE`.
- `makePlayerShip()` — вынести в `systems/scene` или `ships/ship-model.js`.
- Добавить API: `damage(amount)`, `refuel(v)`, `resetToDock()`.

### 6.5. `ships/ship-cargo-a.js`

- Убрать чтение `GAME.pers` для имени владельца — передавать в `view(owner)`.
- Отделить модель трюма от DOM-отображения (сейчас смешано).
- Использовать общий `OverlayManager`.

### 6.6. `galaxy/galaxy.js`

- Убрать `GAME` из `#generateStars`: принимать `seedGalaxy` и `universe` явно.
- `SNDS` → `GJ.Audio`/события.
- Исправить `#rndSign` (off-by-one).
- Канвас-карта: вынести рендер в `ui/galaxy-map.js`, данные — в `Galaxy`.
- Добавить контракт: `Galaxy` не знает про игрока, только `playerStar` и `selected`.

### 6.7. `galaxy/enemy-a.js`

- `EnemyA` — статический синглтон с глобальным списком; сделать экземпляр `EnemySystem` с `spawn/update/clear`.
- Убрать `window.GAME`.
- `ExplosionEffect` вынести отдельно.

### 6.8. `station/*` и `galaxy/model-trade-a.js`

- `Station` не должен читать `GAME`; передавать `renderer`/`isDock`/`seed`.
- `TRADE` — сделать экземпляром/фасадом `TradeSystem`; убрать `window.TRADE`.
- `ModelTradeA` — отделить данные экономики от генерации.
- Определить чёткий контракт: `dock(cargo, wallet)`, `undock()`, `buy/sell`.

### 6.9. Аудио

- Оставить три слоя, но спрятать за фасадом:
  - `GJ.Audio.music.play('calm'|'death')`
  - `GJ.Audio.sfx.laser()`, `damage()`, `dock()`, `undock()`
  - `GJ.Audio.ui.open()/close()`
  - `GJ.Audio.radio.*`
- Убрать прямые `SNDS.*` из `help`, `galaxy`, `station-trade`, `cargo`, `enemy`.
- `SNDS`/`MusFon1`/`SNDFON` остаются внутри фасада.

### 6.10. Загрузка скриптов

Проблема: classic-скрипты исполняются раньше отложенного модуля, который ставит `window.THREE`.

Варианты:

1. **Глобальная сборка THREE** (если доступна в выбранной версии) — классический `<script>`, без гонки.
2. **Один bootstrap после `three-ready`**: все игровые скрипты только объявляют классы, а `js/boot.js` ждёт `window.THREE` и затем создаёт `Game`.
3. **Весь запуск в одном модуле** (текущая схема), но с явным ожиданием.

Рекомендация для classic-модели: **вариант 2** — `boot.js` грузится последним, проверяет `window.THREE`, подписывается на `three-ready` и только потом стартует.

Дополнительно:

- Единая версия ассетов: `?v=X.Y.Z` для всех `<script>`, либо `no-cache` сервер.
- Убрать неиспользуемый `app/` из `importmap`.
- Не смешивать inline-модули и classic без необходимости.

---

## 7. Тулчейн

Минимально (без Node-сборки):

`jsconfig.json` в корне:

```json
{
  "compilerOptions": {
    "target": "es2020",
    "module": "none",
    "allowJs": true,
    "checkJs": false,
    "baseUrl": ".",
    "paths": { "*": ["*", "*.js"] }
  },
  "include": ["**/*.js", "**/*.html"],
  "exclude": ["!doc/**", "node_modules/**", "**/*.min.js"]
}
```

Опционально:

- ESLint (`no-undef`, `no-unused-vars`, `no-redeclare`) — сразу выявит часть проблем с глобалами.
- Prettier — единый стиль.
- `tests/` на чистом Node для независимых модулей (`Universe`, `RNG`, `ED`, `CargoA`, `ProfileStore`).
- CI (GitHub Actions) — линт + тесты.

---

## 8. Smoke-чеклист регрессии

После каждого этапа проверять:

- [x] Загрузка `g-start-loop.html` без ошибок в консоли.
- [x] HUD: скорость, щит, топливо, кредиты, сектор, компас.
- [ ] Полёт: тяга, торможение, тангаж/рыскание/крен.
- [ ] Огонь: лазеры, попадание по врагу, взрыв, рост убийств/кредитов.
- [ ] Метеоры: столкновение, урон, тряска, экран урона.
- [ ] Планета/звезда: опасность, смерть, штраф, `GAME OVER`, `Enter` — рестарт.
- [ ] Карта `M`: открытие, выбор стрелками, `Enter` — прыжок.
- [ ] Гиперпрыжок `J`: топливо, прогресс, смена системы, сохранение.
- [ ] Стыковка: успешная/жёсткая, `D`-индикатор, звук.
- [ ] Торговля `T`: покупка/продажа, кредиты, трюм.
- [ ] Отстыковка `O`.
- [x] Груз `G`.
- [x] Справка `F1`/`Esc`.
- [x] Сохранение после ключевых событий; перезагрузка страницы.
- [x] Меню: загрузка без ошибок, кнопки «В ПУТЬ!»/«НАСТРОЙКИ»/«ОПИСАНИЕ»/«РЕКОРДЫ».
- [ ] Меню: создать/выбрать/переименовать/удалить профиль.
- [ ] Настройки: громкость музыки, враги, тестовая стыковка.

---

## 9. Риски

| Риск | Митигация |
|---|---|
| Скрытые зависимости от порядка скриптов | Не менять порядок без `boot.js`; проверять консоль |
| Потеря совместимости сейвов | Версия схемы + миграции; не менять формат в P0/P1 |
| Регрессии в стыковке/торговле | Отдельный чеклист, ручной прогон после каждого этапа |
| Гонка `THREE` | Единый bootstrap/ожидание `three-ready` |
| Большой объём удаления мёртвого кода | Сначала `_archive/`, удаление — после подтверждения |
| Дубли аудио при унификации | Фасад поверх существующих, без переписывания звука |

---

## 10. Приложения

### 10.1. Найденные баги (сводно)

- `g-start-loop.html:1445`, `:1470` — `kit` вне области видимости.
- `g-start-loop.html:1254` — `pers.set`.
- `g-start-loop.html:461`, `:1038`, `:1264` — ручные мутации кредитов.
- `js/game.js:187-189` — `console.assert` на необъявленной переменной.
- `js/game.js:164-170` — магический сброс кредитов на `999`.
- `js/game.js:414-419` — затирание `module.exports`.
- `ui/help.js:210-211` — одинаковый звук в обеих ветках.
- `galaxy/galaxy.js:365-366` — одинаковый звук в обеих ветках.
- `galaxy/galaxy.js:128` — потенциальный выход индекса за границы.
- `g-start-loop.html:2023` — `checkDeath` всегда сдвигает камеру.
- `test.html` — отсутствующие скрипты.
- `g-menu.html:345` — битый путь и необработанный `?continue`.

### 10.2. Дубликаты

- `mulberry32`: `galaxy/universe.js:54`, `galaxy/planet.js:8`, `galaxy/skystar.js:16`, `galaxy/star-A.js:6`.
- `strHash`: `galaxy/star-A.js:17`, `galaxy/planet.js:18`.
- `RNG`-обёртка только в `universe.js`, остальные используют сырой PRNG.

### 10.3. Мёртвый/неиспользуемый код

- `galaxy/star-G.js` — подключён в закомментированном блоке (`g-start-loop.html:287-289`).
- `ships/ship-update-a.js` — не подключён.
- `person/ui-test-1.js` — не подключён (дубль `ui-profile-choice.js`).
- `js/radio-overlay.js` — не подключён.
- `js/g-click-sound.js` — только в меню.
- `CameraFar` (`js/game.js:344`) — не используется.
- `!doc/`: `planet-v1.js`, `planet-v2.js`, `planet-glm.js`, `storage.js`, `help-v2.js`, `js.rar` — устаревшие копии.
- `tests/test.storage.html` — ссылается на отсутствующий `person/storage.js`.

### 10.4. Соглашения об именовании (предложение)

- Классы — `PascalCase` (`Game`, `Pers`, `Ship`).
- Namespace — `GJ`, системы — `GJ.Systems.*`, UI — `GJ.UI.*`.
- Переменные/методы — `camelCase`.
- Приватные члены классов — `#private` (уже используется).
- События — `domain:event` (`hyper:start`, `hyper:done`, `player:dead`, `dock:on`, `dock:off`).
- CSS-классы — BEM-подобно (`panel__title`, `panel--open`) для новых элементов.

### 10.5. Что НЕ делать на этом этапе

- Не переходить на сборщик/Vite (выбран classic-вариант).
- Не менять формат сохранений без версии и миграции.
- Не переписывать игровую логику и баланс.
- Не удалять файлы без архива.
- Не менять визуальный стиль HUD и оверлеев.

---

## 11. Журнал изменений (2026-12-11)

### Добавлено

- `js/core/gj.js` — namespace `GJ` (registry, `Bus`, `Log`, `Audio`, `export/register/get/has/keys`).
- `js/core/gj-registry.js` — регистрация classic-глобалов и лексических `StarA`/`PLANET`/`HYPERFX`/`SKYSTAR`/`HELP`.
- `res/favicon-64.png` — локальная иконка (устранён 404).

### Изменено

- `g-start-loop.html`: все внешние classic-скрипты переведены на `defer`; `gj.js` первым, `gj-registry.js` после classic; inline-конфиг звука стал модулем; игра использует `GJ` и регистрирует `GAME`, `GALAXY`, `HUD`, `PlanetsManager`, `ModelTrade`; убраны `kit.sounds`, `pers.set`, `pers.credits = 999`; `checkDeath` не двигает камеру в безопасной зоне; штраф кредитов клампится; звуки открытия/закрытия разведены.
- `g-menu.html`: classic-скрипты на `defer`, inline → `type="module"`; подключён `GJ`; удалён мёртвый блок `hasSave`/`elite.save` и комментарий с `mg/elite/...?continue=1`; настройки/справка/рекорды используют `window.SNDFON`; иконка локальная.
- `test.html`: удалены битые ссылки и лишние THREE-импорты; подключены только реальные зависимости (`ProfileStore`, `Settings`, `SNDS`, `TRADE`, `HELP`); добавлен `#diag-size`; работает без 3D.
- `galaxy/galaxy.js`: `#generateStars` использует `this.#seed` и `UniverseJS.utils` без `GAME`; `drawCircleFuel` — `#ship`/`setShip`; исправлен индекс `SIGNS`; звуки панели через `GJ.Audio`; экспорт в `GJ`.
- `person/pers.js`: `setPositionJump` получает `Settings/GAME/FO/Game` через `GJ` с fallback.
- `ships/ship.js`: `CargoA/Settings/TRADE` через `GJ`; экспорт в `GJ`.
- `ships/ship-cargo-a.js`: звуки через `GJ.Audio`, `GAME` через `GJ`; экспорт в `GJ`.
- `station/station.js`: `Settings/UniverseJS/GAME` через `GJ`; безопасный `anisotropy`.
- `station/station-trade.js`: `GALAXY/UniverseJS/ModelTrade` через `GJ`; звуки через `GJ.Audio`; экспорт в `GJ`.
- `galaxy/enemy-a.js`: `Settings/GAME` через `GJ`; звук взрыва через `GJ.Audio`; экспорт в `GJ`.
- `ui/help.js`: открытие/закрытие разными звуками; кастомный зелёный индикатор прокрутки (трек + светящийся ползунок, скрывается без overflow); экспорт `HELP`.
- `js/game.js`: исправлен `console.assert`; убран магический `999`; имя профиля применяется даже при отсутствии save; `ProfileStore/ED/UniverseJS/Pers/Ship` через `GJ`; исправлены экспорты (`Game.CameraFar`, `window.CameraFar`).
- `js/g-click-sound.js`: fallback для `document.currentScript`; экспорт `AudioManager` в `GJ`.
- `snd/g-sound-lib.js`, `snd/g-mus-fon.js`, `snd/!snd-center.js`, `ui/p-left.js`: регистрация в `GJ`.

### Проверено (headless Chrome + CDP, локальный сервер)

- `g-start-loop.html`: 128 звёзд, `GAME/GALAXY/HUD/SNDS/SNDFON/TRADE/HELP/planetsManager` доступны; 404 только favicon (исправлено); исключений нет.
- `g-menu.html`: `GJ`, `AudioManager`, `UIInputName`, `HeroesList`, `SNDFON`, `music`; клик «НАСТРОЙКИ» не падает; ошибок нет.
- `test.html`: `HELP`/`TRADE`/`SNDS` доступны; страница рисует canvas; ошибок нет.
- `G` (груз), `F1` (справка + зелёный индикатор прокрутки), панель `GALAXY`, сохранение кредитов и перезагрузка — работают.

### Осталось

- Этап 4: вынос систем из `g-start-loop.html`.
- `GJ.Audio` — перевести оставшиеся прямые вызовы `SNDS.*`.
- `GJ.RNG`, `OverlayManager`, `GJ.Save`.
- Полный smoke-чеклист (полёт, бой, метеоры, смерть, гиперпрыжок, стыковка/торговля).

---

**Итог:** сначала закрыть P0 и зафиксировать порядок загрузки, затем namespace `GJ` и вынос систем из `g-start-loop.html`. Только после этого — унификация аудио/сохранений и оптимизация.
