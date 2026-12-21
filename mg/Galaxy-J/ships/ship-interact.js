(function (root) {
  "use strict";

  const MAX_STEP = 0.25;
  const DEFAULT_RADIUS = 1.2;
  const DEFAULT_KEY = "R";
  const DEFAULT_TORSO = 1.0;
  const DEFAULT_FLOOR = -1.215;
  const PRIORITY_WEIGHT = 100;
  const FACING_WEIGHT = 0.6;
  const MAX_ITEMS = 256;

  function now() {
    return (typeof performance !== "undefined" && typeof performance.now === "function")
      ? performance.now()
      : Date.now();
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function report(err) {
    if (typeof console !== "undefined" && console.error) console.error("[ShipInteract]", err);
  }

  function makeFocus(x, y, z, yaw) {
    return { x: x || 0, y: y || 0, z: z || 0, yaw: yaw || 0, seated: false, flying: false, canUse: true };
  }

  function focusFromPilot(pilot, out, options) {
    if (!pilot || typeof pilot.state !== "function") return null;
    const s = pilot.state();
    if (!s) return null;
    const opts = options || {};
    const torsoRaw = opts.torso != null ? +opts.torso : DEFAULT_TORSO;
    const torso = isFinite(torsoRaw) ? torsoRaw : DEFAULT_TORSO;
    const floor = s.floor != null && isFinite(+s.floor) ? +s.floor : DEFAULT_FLOOR;
    const f = out || makeFocus();
    f.x = +s.x || 0;
    f.z = +s.z || 0;
    f.y = floor + torso;
    f.yaw = +s.yaw || 0;
    f.seated = !!s.seated;
    f.flying = !!s.flying;
    f.canUse = !s.flying;
    return f;
  }

  function textFrom(src, ctx) {
    if (src == null) return "";
    const value = typeof src === "function" ? src(ctx) : src;
    return value == null ? "" : String(value);
  }

  function cycleValue(v) {
    return v && typeof v === "object" && "value" in v ? v.value : v;
  }

  function cycleName(v) {
    if (v == null) return "";
    if (typeof v === "object") return v.name != null ? String(v.name) : String(cycleValue(v));
    return String(v);
  }

  const KINDS = {
    seat: {
      allowSeated: true,
      cooldown: 0.3,
      prompt: function (ctx) {
        return textFrom(ctx.def.prompt, ctx) || (ctx.seated ? "Встать с кресла" : "Сесть в кресло");
      },
      action: function (ctx) {
        return ctx.toggleSeat();
      },
    },

    toggle: {
      allowSeated: false,
      cooldown: 0.2,
      init: function (item, def) {
        if (def.state && def.state.on != null) item.state.on = !!def.state.on;
        else if (def.initial != null) item.state.on = !!def.initial;
        else if (item.state.on == null) item.state.on = true;
      },
      prompt: function (ctx) {
        if (ctx.def.prompt != null) return textFrom(ctx.def.prompt, ctx);
        if (ctx.state.on) return textFrom(ctx.def.textOn, ctx) || "Выключить";
        return textFrom(ctx.def.textOff, ctx) || "Включить";
      },
      action: function (ctx) {
        const next = !ctx.state.on;
        ctx.state.on = next;
        if (typeof ctx.def.onChange === "function") return ctx.def.onChange(next, ctx);
        if (typeof ctx.def.toggle === "function") return ctx.def.toggle(next, ctx);
        return null;
      },
    },

    press: {
      allowSeated: false,
      cooldown: 0.4,
      prompt: function (ctx) {
        return textFrom(ctx.def.prompt, ctx) || ctx.item.label || "Использовать";
      },
      action: function (ctx) {
        const fn = ctx.def.run || ctx.def.action;
        if (typeof fn !== "function") return null;
        return fn(ctx);
      },
    },

    cycle: {
      allowSeated: false,
      cooldown: 0.25,
      init: function (item, def) {
        const values = Array.isArray(def.values) ? def.values.slice() : [];
        item.values = values;
        let index = 0;
        if (def.state && def.state.index != null) {
          index = Math.round(+def.state.index) || 0;
        } else if (def.initial !== undefined) {
          for (let i = 0; i < values.length; i++) {
            const v = values[i];
            if (v === def.initial) { index = i; break; }
            if (v && typeof v === "object" && (v.value === def.initial || v.id === def.initial || v.name === def.initial)) {
              index = i;
              break;
            }
          }
        }
        item.state.index = values.length ? ((index % values.length) + values.length) % values.length : 0;
      },
      prompt: function (ctx) {
        const values = ctx.item.values || [];
        const count = values.length;
        const cur = count ? values[ctx.state.index % count] : null;
        const next = count ? values[(ctx.state.index + 1) % count] : null;
        if (typeof ctx.def.prompt === "function") {
          const value = ctx.def.prompt(ctx, next, cur);
          return value == null ? "" : String(value);
        }
        const text = textFrom(ctx.def.prompt, ctx);
        if (text) return text;
        if (!count) return ctx.item.label || "";
        return "Переключить: " + cycleName(next);
      },
      action: function (ctx) {
        const values = ctx.item.values || [];
        if (!values.length) return null;
        ctx.state.index = (ctx.state.index + 1) % values.length;
        const cur = values[ctx.state.index];
        if (typeof ctx.def.onChange === "function") {
          return ctx.def.onChange(cycleValue(cur), ctx.state.index, ctx);
        }
        return null;
      },
    },
  };

  function create(options) {
    const opts = options || {};
    const items = new Map();
    const updaters = [];
    const promptListeners = new Set();
    const notifyListeners = new Set();

    let frame = opts.frame || null;
    let focus = opts.focus || null;
    let toggleSeat = typeof opts.toggleSeat === "function" ? opts.toggleSeat : null;
    let notifyPrimary = typeof opts.onNotify === "function" ? opts.onNotify : null;
    let onUse = typeof opts.onChange === "function" ? opts.onChange : null;
    let key = opts.key != null ? String(opts.key) : DEFAULT_KEY;
    let suspended = false;
    let disposed = false;
    let clock = 0;
    let current = null;
    let lastSig = "";
    let lastUse = null;
    const scratch = { v: null, m: null };

    function threeScratch() {
      const T = root.THREE;
      if (!T) return null;
      if (!scratch.v) scratch.v = new T.Vector3();
      if (!scratch.m) scratch.m = new T.Matrix4();
      return scratch;
    }

    function getFocus() {
      const f = typeof focus === "function" ? focus() : focus;
      return f && typeof f === "object" ? f : null;
    }

    function readVector(src) {
      if (typeof src === "function") src = src();
      if (!src) return null;
      if (Array.isArray(src)) return [+src[0] || 0, +src[1] || 0, +src[2] || 0];
      if (typeof src === "object" && src.x != null) return [+src.x || 0, +src.y || 0, +src.z || 0];
      return null;
    }

    function resolvePos(item) {
      const src = item._src;
      if (src == null) return null;
      if (typeof src === "function") {
        item._pos = readVector(src);
        return item._pos;
      }
      if (Array.isArray(src) || (typeof src === "object" && src.x != null)) {
        if (item._dirty) {
          item._pos = readVector(src);
          item._dirty = false;
        }
        return item._pos;
      }
      if (!item._dirty) return item._pos;
      item._dirty = false;
      item._pos = null;
      const obj = src;
      if (!obj || typeof obj !== "object") return null;
      const host = frame && frame.isObject3D ? frame : null;
      if (typeof obj.updateWorldMatrix === "function") obj.updateWorldMatrix(true, false);
      else if (host && typeof host.updateMatrixWorld === "function") host.updateMatrixWorld(true);
      const s = threeScratch();
      if (s && obj.matrixWorld) {
        if (!obj.getWorldPosition && !s.v.setFromMatrixPosition) return null;
        s.v.setFromMatrixPosition(obj.matrixWorld);
        if (host && host.matrixWorld) {
          s.m.copy(host.matrixWorld).invert();
          s.v.applyMatrix4(s.m);
        }
        item._pos = [s.v.x, s.v.y, s.v.z];
        return item._pos;
      }
      if (obj.position) {
        let x = +obj.position.x || 0, y = +obj.position.y || 0, z = +obj.position.z || 0;
        let p = obj.parent;
        while (p && p !== frame) {
          if (p.position) {
            x += +p.position.x || 0;
            y += +p.position.y || 0;
            z += +p.position.z || 0;
          }
          p = p.parent;
        }
        item._pos = [x, y, z];
      }
      return item._pos;
    }

    function ctxFor(item) {
      const f = getFocus();
      return {
        system: system,
        item: item,
        def: item._def,
        id: item.id,
        kind: item.kind,
        label: item.label,
        state: item.state,
        values: item.values,
        seated: !!(f && f.seated),
        focus: f,
        toggleSeat: function () {
          return toggleSeat ? toggleSeat() : null;
        },
        notify: notify,
        refresh: refresh,
        get: function (otherId) {
          return items.get(String(otherId)) || null;
        },
        now: now(),
        clock: clock,
      };
    }

    function signatureOf(p) {
      if (!p) return "";
      return p.key + "|" + p.id + "|" + p.text + "|" + p.hint;
    }

    function computePrompt() {
      if (disposed || suspended) return null;
      const f = getFocus();
      if (!f || f.canUse === false) return null;
      const fx = +f.x || 0, fy = +f.y || 0, fz = +f.z || 0;
      let fwdX = 0, fwdZ = 0, hasForward = false;
      if (f.yaw != null && isFinite(+f.yaw)) {
        const yaw = +f.yaw;
        fwdX = -Math.sin(yaw);
        fwdZ = -Math.cos(yaw);
        hasForward = true;
      }
      let best = null;
      let bestScore = -Infinity;
      let bestDist = 0;
      items.forEach(function (item) {
        if (!item.enabled) return;
        if (f.seated && !item.allowSeated) return;
        const pos = resolvePos(item);
        if (!pos) return;
        const dx = pos[0] - fx, dy = pos[1] - fy, dz = pos[2] - fz;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist > item.radius) return;
        const ctx = ctxFor(item);
        if (item.when) {
          let allowed = false;
          try { allowed = !!item.when(ctx); } catch (err) { report(err); allowed = false; }
          if (!allowed) return;
        }
        let score = item.priority * PRIORITY_WEIGHT - dist;
        if (item.facing != null && hasForward) {
          let face = null;
          try { face = typeof item.facing === "function" ? item.facing(ctx) : item.facing; } catch (err) { report(err); face = null; }
          if (face != null && isFinite(+face)) {
            const a = +face;
            score += (-Math.sin(a) * fwdX - Math.cos(a) * fwdZ) * FACING_WEIGHT;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          best = item;
          bestDist = dist;
        }
      });
      if (!best) return null;
      const ctx = ctxFor(best);
      let text = "";
      try { text = textFrom(best._kind.prompt, ctx); } catch (err) { report(err); text = ""; }
      if (!text) return null;
      let hint = best.hint;
      try { hint = typeof hint === "function" ? hint(ctx) : hint; } catch (err) { report(err); hint = ""; }
      return {
        key: key,
        id: best.id,
        kind: best.kind,
        label: best.label,
        text: text,
        hint: hint == null ? "" : String(hint),
        distance: bestDist,
        item: best,
      };
    }

    function refresh() {
      if (disposed) return null;
      const prev = current;
      const next = suspended ? null : computePrompt();
      current = next;
      const sig = signatureOf(next);
      if (sig !== lastSig) {
        lastSig = sig;
        promptListeners.forEach(function (fn) {
          try { fn(next, prev); } catch (err) { report(err); }
        });
      }
      return next;
    }

    function add(def) {
      if (disposed || !def || def.id == null) return null;
      const id = String(def.id);
      if (!items.has(id) && items.size >= MAX_ITEMS) return null;
      const kindName = def.kind && KINDS[def.kind] ? def.kind : "press";
      const kind = KINDS[kindName];
      const item = {
        id: id,
        kind: kindName,
        label: def.label != null ? String(def.label) : id,
        hint: def.hint != null ? def.hint : (kind.hint != null ? kind.hint : ""),
        radius: def.radius > 0 ? +def.radius : (kind.radius > 0 ? kind.radius : DEFAULT_RADIUS),
        priority: def.priority != null ? (+def.priority || 0) : 0,
        facing: def.facing != null ? def.facing : null,
        allowSeated: def.allowSeated != null ? !!def.allowSeated : !!kind.allowSeated,
        enabled: def.enabled !== false,
        when: typeof def.when === "function" ? def.when : null,
        cooldown: def.cooldown != null ? Math.max(0, +def.cooldown || 0) : (kind.cooldown != null ? kind.cooldown : 0.25),
        state: {},
        values: null,
        _def: def,
        _kind: kind,
        _src: def.pos !== undefined ? def.pos : (def.anchor !== undefined ? def.anchor : (def.object !== undefined ? def.object : null)),
        _pos: null,
        _dirty: true,
        _nextAt: -Infinity,
      };
      if (def.state && typeof def.state === "object") {
        Object.keys(def.state).forEach(function (k) { item.state[k] = def.state[k]; });
      }
      if (typeof kind.init === "function") kind.init(item, def);
      items.set(id, item);
      refresh();
      return item;
    }

    function addMany(defs) {
      const out = [];
      if (!Array.isArray(defs)) return out;
      for (let i = 0; i < defs.length; i++) {
        const item = add(defs[i]);
        if (item) out.push(item);
      }
      return out;
    }

    function remove(id) {
      const item = items.get(String(id));
      if (!item) return null;
      items.delete(String(id));
      refresh();
      return item;
    }

    function clear() {
      if (!items.size) return;
      items.clear();
      refresh();
    }

    function get(id) {
      return items.get(String(id)) || null;
    }

    function list() {
      return Array.from(items.values());
    }

    function invalidate() {
      items.forEach(function (item) { item._dirty = true; });
      return refresh();
    }

    function notify(text, meta) {
      if (disposed || text == null || text === "") return;
      const message = String(text);
      if (notifyPrimary) {
        try { notifyPrimary(message, meta || null); } catch (err) { report(err); }
      }
      notifyListeners.forEach(function (fn) {
        try { fn(message, meta || null); } catch (err) { report(err); }
      });
    }

    function use(id) {
      if (disposed || suspended) return false;
      const item = items.get(String(id));
      if (!item || !item.enabled) return false;
      const f = getFocus();
      if (!f || f.canUse === false) return false;
      if (f.seated && !item.allowSeated) return false;
      const ctx = ctxFor(item);
      if (item.when) {
        let allowed = false;
        try { allowed = !!item.when(ctx); } catch (err) { report(err); allowed = false; }
        if (!allowed) return false;
      }
      const t = now();
      if (t < item._nextAt) return false;
      item._nextAt = t + item.cooldown * 1000;
      let result = null;
      try {
        result = item._kind.action ? item._kind.action(ctx) : null;
      } catch (err) {
        report(err);
        result = null;
      }
      let ok = true;
      let message = "";
      let ms = null;
      if (result && typeof result === "object") {
        if (result.ok === false) ok = false;
        if (result.message != null) message = String(result.message);
        if (result.ms != null && isFinite(+result.ms)) ms = +result.ms;
      } else if (typeof result === "string") {
        message = result;
      }
      const payload = {
        type: "use",
        id: item.id,
        kind: item.kind,
        label: item.label,
        state: item.state,
        ok: ok,
        message: message,
        at: t,
      };
      lastUse = payload;
      if (message) notify(message, { id: item.id, kind: item.kind, label: item.label, ms: ms });
      if (onUse) {
        try { onUse(payload, system); } catch (err) { report(err); }
      }
      refresh();
      return ok;
    }

    function trigger() {
      if (disposed || suspended) return false;
      const p = current || refresh();
      if (!p) return false;
      use(p.id);
      return true;
    }

    function prompt() {
      return disposed ? null : refresh();
    }

    function update(dt) {
      if (disposed) return null;
      const raw = dt == null ? 0 : +dt;
      const step = clamp(isFinite(raw) ? raw : 0, 0, MAX_STEP);
      clock += step;
      for (let i = 0; i < updaters.length; i++) {
        try { updaters[i](step, clock, system); } catch (err) { report(err); }
      }
      return refresh();
    }

    function onUpdate(fn) {
      if (typeof fn !== "function") return function () {};
      updaters.push(fn);
      return function () {
        const i = updaters.indexOf(fn);
        if (i >= 0) updaters.splice(i, 1);
      };
    }

    function subscribe(fn) {
      if (typeof fn !== "function") return function () {};
      promptListeners.add(fn);
      return function () { promptListeners.delete(fn); };
    }

    function onNotify(fn) {
      if (typeof fn !== "function") return function () {};
      notifyListeners.add(fn);
      return function () { notifyListeners.delete(fn); };
    }

    function suspend(flag) {
      const next = flag !== false;
      if (suspended === next) return suspended;
      suspended = next;
      refresh();
      return suspended;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      suspended = true;
      const prev = current;
      current = null;
      if (lastSig !== "") {
        lastSig = "";
        promptListeners.forEach(function (fn) {
          try { fn(null, prev); } catch (err) { report(err); }
        });
      }
      items.clear();
      updaters.length = 0;
      promptListeners.clear();
      notifyListeners.clear();
      notifyPrimary = null;
      onUse = null;
      toggleSeat = null;
      focus = null;
      frame = null;
      scratch.v = null;
      scratch.m = null;
    }

    const system = {
      kind: "interact",
      add: add,
      addMany: addMany,
      remove: remove,
      clear: clear,
      get: get,
      has: function (id) { return items.has(String(id)); },
      list: list,
      count: function () { return items.size; },
      invalidate: invalidate,
      update: update,
      refresh: refresh,
      prompt: prompt,
      trigger: trigger,
      use: use,
      notify: notify,
      onUpdate: onUpdate,
      subscribe: subscribe,
      onNotify: onNotify,
      setNotify: function (fn) {
        notifyPrimary = typeof fn === "function" ? fn : null;
        return system;
      },
      setOnChange: function (fn) {
        onUse = typeof fn === "function" ? fn : null;
        return system;
      },
      setFocus: function (next) {
        focus = next || null;
        refresh();
        return system;
      },
      getFocus: getFocus,
      setFrame: function (next) {
        frame = next || null;
        return invalidate();
      },
      getFrame: function () { return frame; },
      setSeatToggle: function (fn) {
        toggleSeat = typeof fn === "function" ? fn : null;
        refresh();
        return system;
      },
      toggleSeat: function () {
        const result = toggleSeat ? toggleSeat() : null;
        refresh();
        return result;
      },
      isSeated: function () {
        const f = getFocus();
        return !!(f && f.seated);
      },
      setKey: function (next) {
        key = next != null ? String(next) : DEFAULT_KEY;
        refresh();
        return system;
      },
      suspend: suspend,
      isSuspended: function () { return suspended; },
      lastUse: function () { return lastUse; },
      time: function () { return clock; },
      dispose: dispose,
    };

    return system;
  }

  const ShipInteract = {
    MAX_STEP: MAX_STEP,
    DEFAULT_RADIUS: DEFAULT_RADIUS,
    DEFAULT_KEY: DEFAULT_KEY,
    DEFAULT_TORSO: DEFAULT_TORSO,
    KINDS: KINDS,
    create: create,
    makeFocus: makeFocus,
    focusFromPilot: focusFromPilot,
  };

  if (root.GJ && typeof root.GJ.export === "function") {
    root.GJ.export("ShipInteract", ShipInteract);
  } else {
    root.ShipInteract = ShipInteract;
  }
  if (typeof module !== "undefined" && module.exports) module.exports = ShipInteract;
})(typeof window !== "undefined" ? window : globalThis);
