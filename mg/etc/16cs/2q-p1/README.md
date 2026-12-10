# ИКАР-7 · на борту

Рейс из одного коридора: осмотрите корабль, соберите зацепки, взломайте код
калибровки («быки и коровы») и посадите борт на ЭОС-9.

## Запуск
Просто откройте `index.html` — сборка не нужна. Либо любой локальный сервер:
`npx serve .` / `python -m http.server`.

## Иерархия классов

ikar-7/
├── index.html
├── README.md
├── css/
│   ├── base.css
│   ├── hud.css
│   └── screens.css
└── js/
    ├── core/      Config.js · EventBus.js · GameClock.js · Input.js · SaveSystem.js · Game.js
    ├── audio/     AudioEngine.js
    ├── world/     ShipMap.js · Entity.js · Ship.js
    │   └── entities/  ConsoleEntity.js · ReactorEntity.js · SuitLockerEntity.js
    │                  DatapadEntity.js · StarChartEntity.js · BunkEntity.js
    ├── systems/   ShipSystems.js · FlightSystem.js · Mission.js
    ├── player/    Player.js · PlayerController.js
    ├── puzzle/    BullsCowsEngine.js
    ├── render/    ViewRenderer.js · CorridorRenderer.js · CockpitRenderer.js · Renderer.js
    ├── ui/        UIComponent.js · HUD.js · ScreenManager.js · TouchControls.js
    │   ├── panels/   StatusPanels.js · MapPanels.js · InfoPanels.js
    │   └── screens/  MenuScreens.js · CalibrationScreen.js
    └── main.js
    
Game ─ дирижёр всего рейса
├── EventBus / GameClock / Input / SaveSystem / Config
├── AudioEngine ─ голос корабля
├── Ship ─ корпус как единое целое
│ ├── ShipMap ─ план палубы
│ └── Entity ─ всё, к чему можно подойти
│ ├── ConsoleEntity (пульт и замок кода)
│ ├── ReactorEntity (реактор + зацепка)
│ ├── SuitLockerEntity(скафандр)
│ ├── DatapadEntity (планшет + зацепка)
│ ├── StarChartEntity (карта + зацепка)
│ └── BunkEntity (отдых)
├── ShipSystem ─ бортовые системы
│ ├── ReactorSystem / LifeSupportSystem / HullSystem
│ └── FlightSystem ─ полёт вручную
├── Mission ─ задачи рейса и метеоритные потоки
├── Player + PlayerController ─ вы и ваши руки
├── BullsCowsEngine ─ логика замка «быки и коровы»
├── ViewRenderer ─ «глаза»
│ ├── CorridorRenderer (коридор от первого лица)
│ └── CockpitRenderer (вид из кабины)
│ └── Renderer ─ переключатель взгляда + тряска камеры
└── UIComponent
├── HUDPanel ─ приборы (TopBar, Status, Pilot, Schematic, Radar, Hints…)
└── Screen ─ экраны (Boot, Menu, Calibration, Pause, End)



## Управление
WASD/ЦЫФВ — идти · SHIFT — бег · E — взаимодействовать · мышь — обзор ·
колесо — камера. В полёте: W/S — тяга/тормоз · A/D — курс · ↑/↓ — тангаж ·
Q/E — крен · ␣ — стоп · E (коротко) — встать. ESC — пауза.
