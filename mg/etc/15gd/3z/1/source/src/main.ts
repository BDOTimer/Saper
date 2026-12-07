/**
 * Точка входа «Мастерская Игр — 26».
 *
 * Здесь только сборка зависимостей (composition root): создаём state,
 * шину событий, сцены, системы в ФИКСИРОВАННОМ ПОРЯДКЕ тика и запускаем
 * движок. Игровой логики в этом файле нет.
 */
import * as THREE from 'three';
import './ui/style.css';

import { CONFIG } from './data/config.js';
import { CITY } from './data/city.js';
import { createState } from './state/store.js';
import { createRuntime } from './state/runtime.js';
import { EventBus, type GameEvents } from './core/events.js';
import { InputManager } from './core/input.js';
import { SceneManager } from './core/sceneManager.js';
import { Engine, type System } from './core/engine.js';
import { saveGame, loadGame } from './core/save.js';
import { buildCityScene } from './world/city.js';
import { buildInteriorScene } from './world/interiors/interior.js';
import { PlayerSystem } from './entities/player.js';
import { InteractionSystem } from './entities/interaction.js';
import { NpcSystem } from './entities/npc.js';
import { FollowCamera } from './render/camera.js';
import { Views } from './render/views.js';
import { NpcViews } from './render/npcs.js';
import { Hud } from './ui/hud.js';
import { SceneFade } from './ui/fade.js';
import { DialogueScreen } from './ui/screens/dialogue.js';
import { WorkshopScreen } from './ui/screens/workshop.js';
import { PublisherScreen } from './ui/screens/publisher.js';
import { BankScreen } from './ui/screens/bank.js';
import { BankruptScreen } from './ui/screens/bankrupt.js';
import { TeamSystem } from './services/team.js';
import { WorkshopService } from './services/workshop.js';
import { PublishingService } from './services/publishing.js';
import { BankService } from './services/bank.js';
import { TimeSystem } from './systems/time.js';
import { ProductionSystem } from './systems/production.js';
import { EconomySystem } from './systems/economy.js';
import { DevEventsSystem } from './systems/devEvents.js';
import { QuestSystem } from './systems/quests.js';

// ---------- Базовые зависимости ----------

const bus = new EventBus<GameEvents>();
const state = createState();
const runtime = createRuntime();
const input = new InputManager();
input.attach();

const sceneManager = new SceneManager(bus);
sceneManager.register(buildCityScene()); // город
for (const interiorData of CITY.interiors) {
  sceneManager.register(buildInteriorScene(interiorData)); // интерьеры зданий
}

const host = document.getElementById('app') as HTMLElement;
const hudHost = document.getElementById('hud') as HTMLElement;

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.maxPixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
host.appendChild(renderer.domElement);

const camera = new FollowCamera(window.innerWidth / window.innerHeight, state.player.pos);
const views = new Views(state.player.pos, runtime);
views.attachTo(sceneManager.active.three);

// NPC живут только в городе: при смене сцены контейнер перецепляется/убирается.
const npcViews = new NpcViews();
npcViews.attachTo(sceneManager.active.three);

// При смене сцены (город ⇄ интерьер) view-объекты перецепляются в новую сцену.
bus.on('scene:changed', ({ to }) => {
  views.attachTo(sceneManager.active.three);
  if (to === 'city') npcViews.attachTo(sceneManager.active.three);
  else npcViews.detach();
});

// Телепорт (вход/выход из дома, загрузка сейва): камера и интерполяция снапятся.
bus.on('player:teleported', () => {
  camera.snap(state.player.pos);
  views.snap(state.player.pos);
});

// ---------- Системы (порядок = порядок тика) ----------

const systems: System[] = [
  new PlayerSystem(input, sceneManager, runtime), // 1. движение/коллизии (покой в модальных экранах)
  new NpcSystem(sceneManager), // 2. интерактивы NPC — диф по состоянию найма
  new InteractionSystem(input, sceneManager, bus, runtime), // 3. скан целей, «E»
  new TimeSystem(bus, state), // 4. часы, энергия, сон → time:advanced / day:started
  new EconomySystem(bus, state), // 5. расчётный час на day:started (до автосейва!)
];

// Отладочный сейв/лоад по F9/F10 (основной сейв — автосохранение на ночь).
const saveKeys: System = {
  id: 'debugSaveKeys',
  update(_dt, s) {
    if (input.wasPressed('save')) {
      saveGame(s);
      bus.emit('save:written', { at: Date.now() });
    }
    if (input.wasPressed('load')) {
      const loaded = loadGame();
      if (loaded) {
        Object.assign(s, loaded);
        if (loaded.scene !== sceneManager.activeId) sceneManager.switchTo(loaded.scene);
        views.snap(s.player.pos);
        bus.emit('save:loaded', { day: s.time.day });
        bus.emit('notify', { text: `Сохранение загружено (день ${s.time.day})`, kind: 'good' });
      } else {
        bus.emit('notify', { text: 'Сохранений пока нет (F9 — сохранить)', kind: 'warn' });
      }
    }
  },
};
systems.push(saveKeys);

// ---------- Сервисы (событийные, без тика) ----------

new TeamSystem(bus, state); // найм из диалога кандидата
new WorkshopService(bus, state); // покупка цеха, компы, слоты, старт/апгрейды
new PublishingService(bus, state); // контракты с издателями
new BankService(bus, state); // кредиты

// ---------- HUD, экраны и движок ----------

const hud = new Hud(bus, hudHost);
new SceneFade(bus, hudHost);

// Диалог найма подписан на шину сам; ссылка не нужна.
new DialogueScreen(bus, hudHost, runtime, () => state);
const workshopScreen = new WorkshopScreen(bus, hudHost, runtime, () => state);
const publisherScreen = new PublisherScreen(bus, hudHost, runtime, () => state);
const bankScreen = new BankScreen(bus, hudHost, runtime, () => state);
new BankruptScreen(bus, hudHost, runtime);

// Цели-подсказки (туториал) — тиковая система, проверяет флаги.
systems.push(new QuestSystem(bus));

// Случайные события разработки — только пока идёт производство.
new DevEventsSystem(bus, state);

// Производство: команда пилиит модули от 'time:advanced'.
new ProductionSystem(bus, state);

// Автосейв в начале каждого дня — ПОСЛЕ расчётного часа (EconomySystem выше).
bus.on('day:started', () => {
  if (state.flags.bankrupt) return;
  saveGame(state);
  bus.emit('save:written', { at: Date.now() });
});

const engine = new Engine({
  renderer,
  sceneManager,
  camera,
  views,
  systems,
  state,
  onFrame: (dt, s) => {
    hud.sync(dt, s);
    npcViews.sync(s);
    workshopScreen.frame(s);
    publisherScreen.frame(s);
    bankScreen.frame(s);
  },
  onTickEnd: () => input.endTick(),
});

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.resize(window.innerWidth, window.innerHeight);
});

// Дев-хук для отладки и автотестов: живой доступ к состоянию и сценам.
// В прод-сборку не попадает (import.meta.env.DEV вырезается Vite).
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__mw26 = {
    state,
    bus,
    scenes: sceneManager,
  };
}

engine.start();
