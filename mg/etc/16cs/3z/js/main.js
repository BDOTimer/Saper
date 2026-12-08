/**
 * ГЕЛИОС-9 — межпланетная станция на Babylon.js 9.x (ES6-модули).
 *
 * Сборка сцены (асинхронная, с прогрессом):
 *   Engine + Scene (туман, звёздный фон) → Havok Physics (CDN, с таймаутом и fallback)
 *   → MaterialLibrary → SkyRig (HDR-куб, планета) → StationBuilder (хаб/коридоры/модули/техкольцо)
 *   → LightingRig + PostRig (bloom/FXAA/ACES + SSAO2/DOF) → частицы/голограммы/корабли
 *   → вступительный облёт (ArcRotateCamera) → режим от 1-го лица (UniversalCamera + PointerLock).
 *
 * URL-параметры: ?skipintro — сразу к управлению; ?lite — упрощённый режим; ?debug — панель ошибок.
 */
import {
  Engine, Scene, Vector3, Color3, Color4, HavokPlugin
} from "@babylonjs/core";

import { MaterialLibrary } from "./materials.js";
import { SkyRig } from "./sky.js";
import { StationBuilder } from "./station.js";
import { PlayerController } from "./player.js";
import { LightingRig, PostRig, HoloSystem, ParticleRig, ShipTraffic, AnimationRig } from "./effects.js";
import { CinematicDirector } from "./cinematic.js";
import { HUD } from "./hud.js";

const params = new URLSearchParams(location.search);
const LITE = params.has("lite");
const SKIP_INTRO = params.has("skipintro") || params.has("skip");
const DEBUG = params.has("debug");

/* ---------- отладочная панель ошибок ---------- */
function reportError(scope, err) {
  const msg = (err && (err.stack || err.message)) || String(err);
  console.error("[" + scope + "]", err);
  if (DEBUG) {
    const d = document.getElementById("debug");
    if (d) { d.style.display = "block"; d.textContent += `[${scope}] ${msg}\n`; }
  }
}
window.addEventListener("error", (e) => reportError("window", e.error || e.message));
window.addEventListener("unhandledrejection", (e) => reportError("promise", e.reason));

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

async function boot() {
  const hud = new HUD();
  hud.startTips();
  const canvas = document.getElementById("renderCanvas");

  /* ---------- движок и сцена ---------- */
  let engine;
  try {
    engine = new Engine(canvas, true, { stencil: true, antialias: true, doNotHandleContextLost: true }, !LITE);
  } catch (e) {
    hud.bootError("WebGL недоступен в этом браузере: " + e.message);
    return;
  }
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, LITE ? 1 : 1.75));

  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.008, 0.012, 0.03, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;         // лёгкий туман для глубины
  scene.fogDensity = 0.0008;                  // станция видна на дальности облёта
  scene.fogColor = new Color3(0.03, 0.05, 0.09);
  scene.skipPointerMovePicking = true;

  let mode = "cine";

  /* ---------- Havok Physics (CDN, с таймаутом и резервом) ---------- */
  hud.setProgress(0.03, "Загрузка физики Havok…");
  hud.bootLog("Инициализация движка: OK");
  let havokReady = false;
  try {
    const load = import("https://cdn.jsdelivr.net/npm/@babylonjs/havok@1.3.14/lib/esm/HavokPhysics_es.js");
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("Havok: таймаут загрузки")), 20000));
    const mod = await Promise.race([load, timeout]);
    const instance = await mod.default();
    const plugin = new HavokPlugin(true, instance);
    scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
    havokReady = true;
  } catch (e) {
    console.warn("Havok недоступен, включается резервный контроллер:", e);
  }
  hud.bootLog(havokReady ? "Havok Physics V2: OK" : "Havok недоступен: резервный контроллер");
  await nextFrame();

  /* ---------- окружение ---------- */
  hud.setProgress(0.08, "Материалы и звёздное окружение…");
  const M = new MaterialLibrary(scene);
  const sky = new SkyRig(scene, M);
  hud.bootLog("HDR-куб и планета: OK");
  await nextFrame();

  /* ---------- станция ---------- */
  const station = new StationBuilder(scene, M);

  hud.setProgress(0.16, "Постройка ядра-хаба…");
  station.buildHub();
  await nextFrame();

  hud.setProgress(0.28, "Радиальные коридоры и шлюзы…");
  station.buildCorridors();
  await nextFrame();

  hud.setProgress(0.42, "Модули: реактор, ангар, мостик, жилые секции…");
  station.buildModules();
  await nextFrame();

  hud.setProgress(0.56, "Техническое кольцо обслуживания…");
  station.buildTechRing();
  await nextFrame();

  hud.setProgress(0.66, "Внешнее вращающееся кольцо и шпиль…");
  station.buildSpire();
  station.buildOuterRing();
  await nextFrame();

  hud.setProgress(0.76, "Гриблизация, инстансинг, слияние мешей…");
  station.buildGreebles();
  station.finalize();
  hud.bootLog("Геометрия станции: " + scene.meshes.length + " объектов");
  await nextFrame();

  /* ---------- свет, эффекты, корабли ---------- */
  hud.setProgress(0.84, "Освещение и пост-обработка…");
  const lights = new LightingRig(scene, M);
  const holo = new HoloSystem(scene, M, station);
  const ships = new ShipTraffic(scene, M, station, LITE);
  new ParticleRig(scene, M, station, LITE);
  await nextFrame();

  /* ---------- коллайдеры ---------- */
  hud.setProgress(0.9, "Установка коллайдеров и физических тел…");
  station.installColliders(scene, havokReady);
  hud.bootLog("Коллайдеров: " + station.colliderCount);
  await nextFrame();

  /* ---------- камеры, игрок, облёт ---------- */
  hud.setProgress(0.96, "Кинематографичный облёт и скафандр…");
  const cine = new CinematicDirector(scene, canvas, station);
  const player = new PlayerController(scene, canvas, havokReady, station.spawnPos, station.spawnYaw);
  const post = new PostRig(scene, [cine.camera, player.camera], { lite: LITE });
  const rig = new AnimationRig(scene, sky, station, M, lights, holo, ships);
  scene.activeCamera = cine.camera;
  const physicsLabel = havokReady ? "HAVOK V2" : "РЕЗЕРВ";
  hud.bootLog(havokReady ? "Физика капсулы: Havok V2" : "Физика капсулы: moveWithCollisions");

  /* ---------- события ---------- */
  player.onToast = (m) => hud.toast(m);
  player.onLockChange = (locked) => {
    if (mode === "fps") hud.setMode(locked ? "locked" : "fps");
  };

  // отладочный хук (используется тестами и консолью)
  window.HELIOS = { player, scene, station, engine, cine, post, get mode() { return mode; } };

  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyO") {
      const on = post.toggleSSAO();
      hud.toast("SSAO (фоновое затенение): " + (on ? "ВКЛ" : "ВЫКЛ"));
    } else if (e.code === "KeyF") {
      const on = post.toggleDOF();
      hud.toast("Глубина резкости: " + (on ? "ВКЛ" : "ВЫКЛ"));
    } else if (e.code === "Space" && mode === "cine") {
      cine.skip();
    }
  });

  canvas.addEventListener("pointerdown", () => {
    if (mode === "cine") cine.skip();
    else if (!player.isLocked) player.requestLock();
  });

  function handoff() {
    mode = "fps";
    player.jumpQueued = false;
    player.enable();
    hud.setMode("fps");
    hud.fadeFlash();
    hud.toast("Добро пожаловать на «ГЕЛИОС-9», скафандр-7. Клик — захват курсора.", 4500);
  }
  cine.onFinish = handoff;

  /* ---------- главный цикл ---------- */
  engine.runRenderLoop(() => {
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    if (mode === "cine") {
      cine.update(dt);
      hud.cineTitle(cine.playing && cine.t > 0.9 && cine.t < 30.5);
      if (cine.finished) handoff();
    } else {
      player.update(dt);
      hud.cineTitle(false);
    }
    rig.update(dt);
    hud.frame(dt, player, engine);
    scene.render();
  });

  window.addEventListener("resize", () => engine.resize());

  /* ---------- старт ---------- */
  hud.setProgress(1, "Сборка завершена");
  hud.updateStats(engine, scene.meshes.length, physicsLabel);
  await nextFrame();
  hud.hideBoot();

  if (SKIP_INTRO) {
    cine.skip(); // вызывает onFinish → handoff
  } else {
    mode = "cine";
    hud.setMode("cine");
    cine.play();
  }
}

boot().catch((e) => {
  reportError("boot", e);
  const b = document.getElementById("bootLabel");
  if (b) b.textContent = "Критическая ошибка сборки — см. консоль";
});
