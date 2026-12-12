(function (global) {
  "use strict";

  if (global.GJ) return;

  const registry = new Map();
  const listeners = new Map();

  const GJ = {
    version: "0.5.0",
    core: {},
    modules: {},
    systems: {},
    ui: {},

    export(name, value) {
      if (!name) throw new Error("GJ.export: name is required");
      registry.set(name, value);
      GJ[name] = value;
      try { global[name] = value; } catch (_) {}
      return value;
    },

    register(name, value) {
      if (!name) throw new Error("GJ.register: name is required");
      registry.set(name, value);
      GJ[name] = value;
      return value;
    },

    get(name, fallback = null) {
      if (registry.has(name)) return registry.get(name);
      if (name in global) return global[name];
      return fallback;
    },

    has(name) {
      return registry.has(name) || name in global;
    },

    keys() {
      return Array.from(registry.keys());
    }
  };

  GJ.Registry = {
    export: (name, value) => GJ.export(name, value),
    register: (name, value) => GJ.register(name, value),
    get: (name, fallback) => GJ.get(name, fallback),
    has: (name) => GJ.has(name),
    keys: () => GJ.keys()
  };

  GJ.Bus = {
    on(event, handler) {
      const key = String(event || "");
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(handler);
      return () => GJ.Bus.off(key, handler);
    },

    once(event, handler) {
      const off = GJ.Bus.on(event, (payload) => {
        off();
        handler(payload);
      });
      return off;
    },

    off(event, handler) {
      const key = String(event || "");
      const set = listeners.get(key);
      if (!set) return;
      set.delete(handler);
      if (!set.size) listeners.delete(key);
    },

    emit(event, payload) {
      const key = String(event || "");
      const set = listeners.get(key);
      if (!set) return 0;
      for (const handler of Array.from(set)) {
        try {
          handler(payload);
        } catch (err) {
          console.error(`[GJ.Bus] ${key}:`, err);
        }
      }
      return set.size;
    },

    clear(event) {
      if (event === undefined) listeners.clear();
      else listeners.delete(String(event || ""));
    }
  };

  GJ.Log = {
    quiet: false,
    log(...args) {
      if (!this.quiet) console.log("[GJ]", ...args);
    },
    warn(...args) {
      if (!this.quiet) console.warn("[GJ]", ...args);
    },
    error(...args) {
      console.error("[GJ]", ...args);
    }
  };

  GJ.Audio = {
    play(name) {
      const snds = GJ.get("SNDS");
      const sound = snds && snds[name];
      if (sound && typeof sound.play === "function") {
        sound.play();
        return true;
      }
      return false;
    },

    music(mode) {
      const sndfon = GJ.get("SNDFON");
      if (sndfon && typeof sndfon.cmd === "function") {
        sndfon.cmd(`start-music:${mode}`);
        return true;
      }
      const mus = GJ.get("MusFon1");
      if (mus && typeof mus.signal === "function") {
        mus.signal(mode);
        return true;
      }
      return false;
    }
  };

  global.GJ = GJ;
})(window);
