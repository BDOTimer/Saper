(function (root) {
  "use strict";

  const scriptEl = typeof document !== "undefined" ? document.currentScript : null;
  const scriptSrc = scriptEl && scriptEl.src ? scriptEl.src : "";
  const fallbackBase = typeof location !== "undefined" ? new URL("ships/", location.href).href : "";
  const BASE_URL = scriptSrc ? new URL(".", scriptSrc).href : fallbackBase;
  const DEFAULT_ID = "ship.js";

  const CATALOG = {
    "ship.js": {
      id: "ship.js",
      file: "ship.js",
      ctorName: "Ship",
      mount: { position: [0, -6, 12], scale: [3, 0.1, 3] },
    },
    "ship-b.js": {
      id: "ship-b.js",
      file: "ship-b.js",
      ctorName: "ShipB",
      mount: { position: [0, 0, 0], scale: [1, 1, 1] },
    },
    "ship-c.js": {
      id: "ship-c.js",
      file: "ship-c.js",
      ctorName: "ShipC",
      mount: { position: [0, 0, 0], scale: [1, 1, 1] },
    },
    "ship-d.js": {
      id: "ship-d.js",
      file: "ship-d.js",
      ctorName: "ShipD",
      mount: { position: [0, 0, 0], scale: [1, 1, 1] },
    },
  };

  const ALIASES = {
    "ship": "ship.js",
    "ship.js": "ship.js",
    "shipb": "ship-b.js",
    "ship-b": "ship-b.js",
    "ship-b.js": "ship-b.js",
    "ship_b": "ship-b.js",
    "ship_b.js": "ship-b.js",
    "shipc": "ship-c.js",
    "ship-c": "ship-c.js",
    "ship-c.js": "ship-c.js",
    "ship_c": "ship-c.js",
    "ship_c.js": "ship-c.js",
    "shipd": "ship-d.js",
    "ship-d": "ship-d.js",
    "ship-d.js": "ship-d.js",
    "ship_d": "ship-d.js",
    "ship_d.js": "ship-d.js",
    "shipd.js": "ship-d.js",
  };

  const scriptLoads = new Map();
  let activeId = null;

  function normalizeId(id) {
    if (id == null) return null;
    let key = String(id).trim().toLowerCase();
    if (!key) return null;
    const slash = key.lastIndexOf("/");
    if (slash >= 0) key = key.slice(slash + 1);
    if (key.indexOf("window.") === 0) key = key.slice(7);
    if (ALIASES[key]) return ALIASES[key];
    if (key === "shipb.js") return "ship-b.js";
    return CATALOG[key] ? key : null;
  }

  function getEntry(id) {
    const normalized = normalizeId(id);
    return normalized ? CATALOG[normalized] : null;
  }

  function getGlobalCtor(name) {
    const GJ = root.GJ;
    if (GJ && typeof GJ.get === "function") {
      const value = GJ.get(name, null);
      if (typeof value === "function") return value;
    }
    const direct = root[name];
    return typeof direct === "function" ? direct : null;
  }

  function resolveCtor(entry) {
    if (!entry) return null;
    if (typeof entry.ctor === "function") return entry.ctor;
    const ctor = getGlobalCtor(entry.ctorName);
    if (ctor) entry.ctor = ctor;
    return ctor;
  }

  function findScript(url) {
    if (typeof document === "undefined" || !document.scripts) return null;
    for (let i = 0; i < document.scripts.length; i++) {
      if (document.scripts[i].src === url) return document.scripts[i];
    }
    return null;
  }

  function loadScript(url) {
    if (typeof document === "undefined") {
      return Promise.reject(new Error("ShipsMan: document недоступен"));
    }
    const abs = new URL(url, BASE_URL).href;
    if (scriptLoads.has(abs)) return scriptLoads.get(abs);

    const promise = new Promise(function (resolve, reject) {
      const existing = findScript(abs);
      if (existing) {
        if (existing.dataset && existing.dataset.shipsManLoaded === "1") {
          resolve();
          return;
        }
        existing.addEventListener("load", function () {
          existing.dataset.shipsManLoaded = "1";
          resolve();
        }, { once: true });
        existing.addEventListener("error", function () {
          reject(new Error("ShipsMan: не удалось загрузить " + abs));
        }, { once: true });
        return;
      }

      const script = document.createElement("script");
      script.src = abs;
      script.async = true;
      script.onload = function () {
        script.dataset.shipsManLoaded = "1";
        resolve();
      };
      script.onerror = function () {
        reject(new Error("ShipsMan: не удалось загрузить " + abs));
      };
      (document.head || document.documentElement).appendChild(script);
    });

    scriptLoads.set(abs, promise);
    promise.catch(function () {
      scriptLoads.delete(abs);
    });
    return promise;
  }

  function ensureCargoA() {
    if (getGlobalCtor("CargoA")) return Promise.resolve();
    return loadScript("ship-cargo-a.js");
  }

  function ensurePers() {
    const Pers = root.Pers || (root.GJ && typeof root.GJ.get === "function" ? root.GJ.get("Pers") : null);
    if (Pers && typeof Pers.createModel === "function") return Promise.resolve();
    return loadScript("../person/pers.js");
  }

  function ensurePilot() {
    return ensurePers().then(function () {
      const ShipPilot = root.ShipPilot || (root.GJ && typeof root.GJ.get === "function" ? root.GJ.get("ShipPilot") : null);
      if (ShipPilot && typeof ShipPilot.create === "function") return;
      return loadScript("ship-pilot.js");
    });
  }

  function ensureInteract() {
    const ShipInteract = root.ShipInteract || (root.GJ && typeof root.GJ.get === "function" ? root.GJ.get("ShipInteract") : null);
    if (ShipInteract && typeof ShipInteract.create === "function") return Promise.resolve();
    return loadScript("ship-interact.js");
  }

  function ensureRuntime() {
    return ensureCargoA().then(ensurePilot).then(ensureInteract);
  }

  function load(id) {
    const entry = getEntry(id);
    if (!entry) {
      return Promise.reject(new Error("ShipsMan: неизвестный корабль «" + id + "»"));
    }
    const ready = resolveCtor(entry);
    if (ready) return Promise.resolve(ready);
    if (entry.loadPromise) return entry.loadPromise;

    entry.loadPromise = ensureRuntime()
      .then(function () {
        const existing = resolveCtor(entry);
        if (existing) return existing;
        return loadScript(entry.file).then(function () {
          const ctor = resolveCtor(entry);
          if (typeof ctor !== "function") {
            throw new Error("ShipsMan: " + entry.file + " не экспортировал " + entry.ctorName);
          }
          return ctor;
        });
      })
      .catch(function (err) {
        entry.loadPromise = null;
        throw err;
      });

    return entry.loadPromise;
  }

  function loadAll() {
    return ensureRuntime().then(function () {
      return Promise.all(Object.keys(CATALOG).map(load));
    });
  }

  function register(id, ctor) {
    const entry = getEntry(id);
    if (!entry || typeof ctor !== "function") return false;
    entry.ctor = ctor;
    if (!entry.loadPromise) entry.loadPromise = Promise.resolve(ctor);
    return true;
  }

  function get(id) {
    const entry = getEntry(id == null ? getActive() : id);
    return entry ? resolveCtor(entry) : null;
  }

  function has(id) {
    return Boolean(getEntry(id));
  }

  function list() {
    return Object.keys(CATALOG);
  }

  function resolve(id) {
    return normalizeId(id);
  }

  function getMount(id) {
    const entry = getEntry(id == null ? getActive() : id) || CATALOG[DEFAULT_ID];
    return {
      position: entry.mount.position.slice(),
      scale: entry.mount.scale.slice(),
    };
  }

  function applyMount(object, id) {
    if (!object) return object;
    const mount = getMount(id);
    if (object.position && typeof object.position.fromArray === "function") {
      object.position.fromArray(mount.position);
    }
    if (object.scale && typeof object.scale.fromArray === "function") {
      object.scale.fromArray(mount.scale);
    }
    return object;
  }

  function create(id, options) {
    if (id && typeof id === "object") {
      options = id;
      id = getActive();
    }
    const entry = getEntry(id == null ? getActive() : id);
    if (!entry) {
      throw new Error("ShipsMan: неизвестный корабль «" + id + "»");
    }
    const ctor = resolveCtor(entry);
    if (typeof ctor !== "function") {
      throw new Error("ShipsMan: корабль " + entry.id + " не загружен — вызовите await ShipsMan.load('" + entry.id + "')");
    }
    return new ctor(options || {});
  }

  function createPlayer(id, options) {
    if (id && typeof id === "object") {
      options = id;
      id = getActive();
    }
    const resolved = normalizeId(id == null ? getActive() : id);
    if (!resolved) {
      throw new Error("ShipsMan: неизвестный корабль «" + id + "»");
    }
    const ship = create(resolved, options || {});
    const model = ship.makePlayerShip();
    applyMount(model, resolved);
    return {
      id: resolved,
      ship: ship,
      model: model,
      mount: getMount(resolved),
    };
  }

  function setActive(id) {
    const normalized = normalizeId(id);
    if (!normalized || !CATALOG[normalized]) {
      throw new Error("ShipsMan: неизвестный корабль «" + id + "»");
    }
    activeId = normalized;
    return activeId;
  }

  function getActive() {
    if (activeId) return activeId;
    if (typeof location !== "undefined" && location.search) {
      try {
        const requested = new URLSearchParams(location.search).get("ship");
        const normalized = normalizeId(requested);
        if (normalized && CATALOG[normalized]) activeId = normalized;
      } catch (err) {
        activeId = null;
      }
    }
    if (!activeId) activeId = DEFAULT_ID;
    return activeId;
  }

  const ShipsMan = {
    defaultId: DEFAULT_ID,
    baseUrl: BASE_URL,
    load: load,
    loadAll: loadAll,
    register: register,
    get: get,
    has: has,
    list: list,
    resolve: resolve,
    getMount: getMount,
    applyMount: applyMount,
    create: create,
    createPlayer: createPlayer,
    setActive: setActive,
    getActive: getActive,
  };

  if (root.GJ && typeof root.GJ.export === "function") {
    root.GJ.export("ShipsMan", ShipsMan);
  } else {
    root.ShipsMan = ShipsMan;
  }
})(typeof window !== "undefined" ? window : globalThis);
