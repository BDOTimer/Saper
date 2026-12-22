// enemies/enemy-registry.js — реестр типов врагов (расширяемая система).
//
// Новый враг = один файл в enemies/types/*.js:
//   1) описать класс ИИ (наследник EnemyAI) и зарегистрировать его:
//          EnemyAI.register("my-ai", MyAI);
//   2) описать тип врага:
//          EnemyRegistry.define({ id, title, desc, model, stats, spawn, ai });
//   3) подключить файл <script defer> в g-start-loop.html.
// Панель «ВРАГИ» и EnemySystem строятся по данным реестра автоматически.
//
// API (GJ.get("EnemyRegistry")):
//   define(def)                     — зарегистрировать/обновить тип врага
//   get(id) / has(id)               — получить/проверить тип
//   list() / ids()                  — все типы (в порядке регистрации)
//   unregister(id)                  — убрать тип
//   computeCount(id, star, cfg)     — размер эскадрильи по star.danger (3..30);
//                                     cfg.maxCount — ограничение сверху
//   onChange(fn)                    — подписка на изменения (возвращает unsubscribe)
//
// Поля def:
//   id, title, desc, icon
//   model:  { path, scale, yaw, pitch, roll }
//   stats:  { hp, speed, radius, credits, score }
//   spawn:  { minCount, maxCount, distanceMin, distanceMax, ySpread,
//             swarmDistance } — swarmDistance > 0: рой между звездой и игроком
//   ai:     { type, ...параметры конкретного ИИ }
//   config: [{ key, label, hint, unit, min, max, step, value }] — настраиваемые
//           параметры типа (панель ВРАГИ рисует по ним поля ввода)

const EnemyRegistry = (() => {
  "use strict";

  const DEFAULT_MODEL = { path: "", scale: 1, yaw: 0, pitch: 0, roll: 0 };
  const DEFAULT_STATS = { hp: 3, speed: 60, radius: 14, credits: 5, score: 5 };
  const DEFAULT_SPAWN = {
    minCount: 3,
    maxCount: 30,
    distanceMin: 650,
    distanceMax: 1100,
    ySpread: 280,
    swarmDistance: 0,
  };

  const items = new Map();
  const order = [];
  const listeners = new Set();

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function normalize(def) {
    const id = String(def.id);

    const model = Object.assign({}, DEFAULT_MODEL, def.model || {});
    model.scale = Math.max(0.0001, num(model.scale, DEFAULT_MODEL.scale));
    model.yaw = num(model.yaw, DEFAULT_MODEL.yaw);
    model.pitch = num(model.pitch, DEFAULT_MODEL.pitch);
    model.roll = num(model.roll, DEFAULT_MODEL.roll);

    const stats = Object.assign({}, DEFAULT_STATS, def.stats || {});
    stats.hp = Math.max(1, num(stats.hp, DEFAULT_STATS.hp));
    stats.speed = Math.max(0, num(stats.speed, DEFAULT_STATS.speed));
    stats.radius = Math.max(1, num(stats.radius, DEFAULT_STATS.radius));
    stats.credits = Math.max(0, num(stats.credits, DEFAULT_STATS.credits));
    stats.score = num(stats.score, stats.credits);

    const spawn = Object.assign({}, DEFAULT_SPAWN, def.spawn || {});
    spawn.minCount = Math.max(1, Math.round(num(spawn.minCount, DEFAULT_SPAWN.minCount)));
    spawn.maxCount = Math.max(spawn.minCount, Math.round(num(spawn.maxCount, DEFAULT_SPAWN.maxCount)));
    spawn.distanceMin = Math.max(0, num(spawn.distanceMin, DEFAULT_SPAWN.distanceMin));
    spawn.distanceMax = Math.max(spawn.distanceMin, num(spawn.distanceMax, DEFAULT_SPAWN.distanceMax));
    spawn.ySpread = Math.max(0, num(spawn.ySpread, DEFAULT_SPAWN.ySpread));
    spawn.swarmDistance = Math.max(0, num(spawn.swarmDistance, DEFAULT_SPAWN.swarmDistance));

    const ai = Object.assign({ type: id }, def.ai || {});
    ai.type = String(ai.type || id);

    return {
      id,
      title: String(def.title || id),
      desc: String(def.desc || ""),
      icon: typeof def.icon === "string" ? def.icon : "",
      model,
      stats,
      spawn,
      ai,
      config: normalizeConfig(def.config),
    };
  }

  function normalizeConfig(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const seen = new Set();
    for (const raw of list) {
      if (!raw || typeof raw !== "object" || !raw.key) continue;
      const key = String(raw.key);
      if (seen.has(key)) continue;
      seen.add(key);
      const min = num(raw.min, 0);
      const max = Math.max(min, num(raw.max, min));
      const step = Math.max(0, num(raw.step, 1));
      const value = clamp(num(raw.value, num(raw.default, min)), min, max);
      out.push({
        key,
        label: String(raw.label || key),
        hint: String(raw.hint || ""),
        unit: String(raw.unit || ""),
        min,
        max,
        step,
        value,
        default: value,
      });
    }
    return out;
  }

  function notify(event) {
    for (const fn of Array.from(listeners)) {
      try {
        fn(event);
      } catch (err) {
        console.error("[EnemyRegistry] onChange:", err);
      }
    }
  }

  function define(def) {
    if (!def || typeof def !== "object" || !def.id) {
      throw new Error("EnemyRegistry.define: нужен объект с полем id");
    }
    const entry = normalize(def);
    if (!items.has(entry.id)) order.push(entry.id);
    items.set(entry.id, entry);
    notify({ type: "define", id: entry.id, entry });
    return entry;
  }

  function unregister(id) {
    const key = String(id);
    if (!items.has(key)) return false;
    items.delete(key);
    const idx = order.indexOf(key);
    if (idx >= 0) order.splice(idx, 1);
    notify({ type: "unregister", id: key });
    return true;
  }

  function get(id) {
    return items.get(String(id)) || null;
  }

  function has(id) {
    return items.has(String(id));
  }

  function list() {
    return order.map((id) => items.get(id)).filter(Boolean);
  }

  function ids() {
    return order.slice();
  }

  // Размер эскадрильи: minCount..maxCount линейно по опасности звезды.
  // overrides.maxCount — пользовательское ограничение сверху (может быть
  // меньше minCount — тогда эскадрилья ужимается до этого лимита).
  function computeCount(typeId, starOrDanger, overrides) {
    const def = get(typeId);
    if (!def) return 0;
    const danger = typeof starOrDanger === "number"
      ? starOrDanger
      : (starOrDanger && typeof starOrDanger.danger === "number" ? starOrDanger.danger : 0);
    const k = clamp(danger, 0, 1);

    let minCount = def.spawn.minCount;
    let maxCount = def.spawn.maxCount;
    const capRaw = overrides && overrides.maxCount;
    if (capRaw !== undefined && capRaw !== null && capRaw !== "" && Number.isFinite(Number(capRaw))) {
      maxCount = Math.max(1, Math.round(Number(capRaw)));
      minCount = Math.min(minCount, maxCount);
    }

    const raw = Math.round(minCount + k * (maxCount - minCount));
    return clamp(raw, minCount, maxCount);
  }

  function onChange(fn) {
    if (typeof fn !== "function") return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    define,
    unregister,
    get,
    has,
    list,
    ids,
    computeCount,
    onChange,
    normalize,
  };
})();

if (typeof window !== "undefined") {
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("EnemyRegistry", EnemyRegistry);
  } else {
    window.EnemyRegistry = EnemyRegistry;
  }
}
