// ui/equipment-panel.js — Панель Оборудования (ПО).
//
// Выдвижная панель справа: закладка у правого края экрана, по клику
// выезжает влево. Оборудование — квадратные плитки; клик по плитке
// запускает действие оборудования (например, toggle F4/F5).
//
// API (GJ.get("EQUIPMENT")):
//   EQUIPMENT.init(opts)          — построить DOM; opts.onToggle() на клик по закладке,
//                                   opts.onHover() при наведении на закладку/панель
//   EQUIPMENT.register(def)       — добавить оборудование:
//       { id, title, hotkey, icon(SVG-строка), owned=true, price, sellable, activate() }
//   EQUIPMENT.registerMany(defs)  — добавить несколько
//   EQUIPMENT.unregister(id)      — убрать из каталога
//   EQUIPMENT.open() / close() / toggle() / isOpen()
//   EQUIPMENT.activate(id)        — запустить действие плитки (как клик)
//   EQUIPMENT.has(id) / isOwned(id) / setOwned(id, owned)
//   EQUIPMENT.getOwnedIds() / setOwnedIds(ids)  — для будущего сейва/торговли
//   EQUIPMENT.getCatalog()        — [{ id, title, hotkey, owned, price, sellable }]
//   EQUIPMENT.refresh()           — перерисовать плитки
//
// Торговля (на будущее): setOwned(id, true/false) при покупке/продаже.
// Сейв (на будущее): getOwnedIds() / setOwnedIds(ids).

const EQUIPMENT = (() => {
  "use strict";

  const scriptSrc = document.currentScript && document.currentScript.src;
  const HAND_CURSOR =
    'url("' +
    new URL(scriptSrc ? "../res/cursor/hand-32.png" : "res/cursor/hand-32.png", scriptSrc || location.href).href +
    '") 11 0, pointer';

  const DEFAULT_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<rect x="5" y="5" width="14" height="14" rx="2"/>' +
    '<path d="M9 12h6"/>' +
    "</svg>";

  const state = {
    open: false,
    root: null,
    panel: null,
    card: null,
    tab: null,
    grid: null,
    items: new Map(),
    order: [],
    onToggle: null,
    onHover: null,
  };

  function ensureStyle() {
    if (document.getElementById("equip-styles")) return;

    const style = document.createElement("style");
    style.id = "equip-styles";
    style.textContent = `
      #equip-root {
        position: fixed;
        inset: 0;
        z-index: 150;
        pointer-events: none;
        font-family: "Share Tech Mono", "Courier New", monospace;
        color: #33ff88;
        text-shadow: 0 0 6px rgba(0, 255, 136, 0.45);
        user-select: none;
        -webkit-user-select: none;
      }

      #equip-panel {
        position: absolute;
        right: 0;
        top: 50%;
        width: min(330px, 88vw);
        max-height: calc(100vh - 48px);
        transform: translate(100%, -50%);
        transition: transform 0.38s cubic-bezier(0.2, 0.75, 0.25, 1);
        pointer-events: none;
        display: flex;
        flex-direction: column;
        will-change: transform;
      }
      #equip-root.is-open #equip-panel {
        transform: translate(0, -50%);
        pointer-events: auto;
      }

      #equip-card {
        display: flex;
        flex-direction: column;
        min-height: 180px;
        max-height: inherit;
        border-radius: 18px;
        border: 1px solid rgba(51, 255, 136, 0.5);
        background:
          repeating-linear-gradient(
            0deg,
            rgba(0, 255, 136, 0.03) 0 1px,
            transparent 1px 3px
          ),
          radial-gradient(ellipse at 100% 0%,
            rgba(51, 255, 136, 0.12) 0%,
            transparent 55%),
          linear-gradient(180deg,
            rgba(4, 31, 17, 0.70) 0%,
            rgba(0, 10, 5, 0.70) 100%);
        -webkit-backdrop-filter: blur(7px);
        backdrop-filter: blur(7px);
        box-shadow:
          0 0 0 1px rgba(0, 255, 136, 0.08),
          0 18px 44px -12px rgba(0, 0, 0, 0.85),
          0 0 46px -8px rgba(0, 255, 136, 0.28),
          inset 0 1px 0 rgba(170, 255, 210, 0.12),
          inset 0 0 40px rgba(0, 255, 136, 0.04);
        overflow: hidden;
      }

      #equip-tab {
        position: absolute;
        left: -34px;
        top: 50%;
        transform: translateY(-50%);
        width: 34px;
        min-height: 150px;
        padding: 10px 5px;
        border: 1px solid rgba(51, 255, 136, 0.5);
        border-right: 0;
        border-radius: 12px 0 0 12px;
        background:
          linear-gradient(180deg,
            rgba(4, 31, 17, 0.70) 0%,
            rgba(0, 10, 5, 0.70) 100%);
        color: #a8ffd0;
        font-family: inherit;
        font-size: 9px;
        letter-spacing: 2px;
        cursor: pointer;
        pointer-events: auto;
        writing-mode: vertical-rl;
        text-orientation: mixed;
        text-shadow: 0 0 6px rgba(0, 255, 136, 0.6);
        box-shadow:
          0 0 20px -4px rgba(0, 255, 136, 0.35),
          inset 0 0 14px rgba(0, 255, 136, 0.06);
        transition: color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
      }
      #equip-tab:hover,
      #equip-root.is-open #equip-tab {
        color: #f4ffe8;
        background:
          linear-gradient(180deg,
            rgba(6, 48, 26, 0.82) 0%,
            rgba(1, 17, 8, 0.82) 100%);
        box-shadow:
          0 0 0 1px rgba(51, 255, 136, 0.5),
          0 0 30px -4px rgba(0, 255, 136, 0.6),
          inset 0 0 18px rgba(0, 255, 136, 0.12);
      }
      #equip-tab:focus-visible {
        outline: 1px solid #f4ffe8;
        outline-offset: 2px;
      }
      #equip-root button:hover {
        cursor: ${HAND_CURSOR} !important;
      }

      .equip-head {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 12px;
        border-bottom: 1px solid rgba(0, 255, 136, 0.2);
        background: rgba(0, 0, 0, 0.22);
      }
      .equip-led {
        flex: 0 0 auto;
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: radial-gradient(circle at 35% 30%, #dffff0, #37ff92 45%, #0a7f42 95%);
        box-shadow:
          0 0 6px rgba(0, 255, 136, 0.95),
          0 0 14px rgba(0, 255, 136, 0.4);
      }
      .equip-title {
        font-size: 10px;
        letter-spacing: 2.4px;
        color: #baffd6;
        text-shadow: 0 0 8px rgba(0, 255, 136, 0.7);
        white-space: nowrap;
      }
      .equip-close {
        margin-left: auto;
        padding: 4px 7px;
        border-radius: 5px;
        border: 1px solid rgba(51, 255, 136, 0.42);
        background: rgba(0, 0, 0, 0.32);
        color: #a8ffd0;
        font-family: inherit;
        font-size: 8px;
        letter-spacing: 1.1px;
        white-space: nowrap;
        cursor: pointer;
        text-shadow: 0 0 5px rgba(0, 255, 136, 0.5);
        transition: color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
      }
      .equip-close:hover {
        color: #f4ffe8;
        border-color: rgba(51, 255, 136, 0.85);
        box-shadow: 0 0 16px -3px rgba(0, 255, 136, 0.6);
      }

      #equip-grid {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        padding: 12px;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
        align-content: start;
        scrollbar-width: thin;
        scrollbar-color: rgba(51, 255, 136, 0.45) rgba(0, 0, 0, 0.3);
      }
      #equip-grid::-webkit-scrollbar {
        width: 6px;
      }
      #equip-grid::-webkit-scrollbar-track {
        background: rgba(0, 0, 0, 0.3);
      }
      #equip-grid::-webkit-scrollbar-thumb {
        background: rgba(51, 255, 136, 0.45);
        border-radius: 3px;
      }

      .equip-tile {
        position: relative;
        aspect-ratio: 1 / 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 12px 8px 10px;
        border: 1px solid rgba(51, 255, 136, 0.4);
        border-radius: 10px;
        background:
          repeating-linear-gradient(
            0deg,
            rgba(0, 255, 136, 0.035) 0 1px,
            transparent 1px 3px
          ),
          linear-gradient(180deg,
            rgba(5, 33, 20, 0.72) 0%,
            rgba(0, 10, 5, 0.72) 100%);
        color: #a8ffd0;
        font-family: inherit;
        text-align: center;
        cursor: pointer;
        transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease, background 0.18s ease;
      }
      .equip-tile:hover,
      .equip-tile:focus-visible {
        border-color: rgba(125, 255, 176, 0.9);
        background:
          repeating-linear-gradient(
            0deg,
            rgba(0, 255, 136, 0.035) 0 1px,
            transparent 1px 3px
          ),
          linear-gradient(180deg,
            rgba(7, 48, 28, 0.80) 0%,
            rgba(1, 17, 8, 0.80) 100%);
        box-shadow:
          0 0 0 1px rgba(51, 255, 136, 0.35),
          0 0 22px -4px rgba(0, 255, 136, 0.55),
          inset 0 0 22px rgba(0, 255, 136, 0.08);
        transform: translateY(-1px);
      }
      .equip-tile:focus-visible {
        outline: 1px solid #f4ffe8;
        outline-offset: 2px;
      }
      .equip-tile:active {
        transform: translateY(0);
      }

      .equip-tile__icon {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 46px;
        height: 46px;
        filter: drop-shadow(0 0 6px rgba(0, 255, 136, 0.45));
      }
      .equip-tile__icon svg {
        width: 100%;
        height: 100%;
        display: block;
        fill: none;
        stroke: #7dffb0;
        stroke-width: 1.6;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .equip-tile:hover .equip-tile__icon svg,
      .equip-tile:focus-visible .equip-tile__icon svg {
        stroke: #f4ffe8;
      }

      .equip-tile__title {
        font-size: 9px;
        letter-spacing: 1.3px;
        line-height: 1.3;
        text-transform: uppercase;
      }

      .equip-tile__key {
        position: absolute;
        top: 6px;
        right: 6px;
        padding: 1px 5px;
        border: 1px solid rgba(51, 255, 136, 0.45);
        border-radius: 4px;
        background: rgba(0, 0, 0, 0.35);
        color: #7dffb0;
        font-size: 8px;
        letter-spacing: 1px;
        line-height: 1.4;
      }

      .equip-empty {
        grid-column: 1 / -1;
        padding: 26px 10px;
        text-align: center;
        font-size: 10px;
        letter-spacing: 1.6px;
        color: rgba(168, 255, 208, 0.55);
      }

      @media (max-width: 600px) {
        #equip-panel { width: min(330px, 92vw); }
        #equip-tab { left: -30px; width: 30px; min-height: 132px; font-size: 8px; }
        .equip-close { font-size: 7px; letter-spacing: 0.8px; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureDOM() {
    if (typeof document === "undefined") return;
    if (state.root) return;
    if (!document.body) return;

    ensureStyle();

    const root = document.createElement("div");
    root.id = "equip-root";
    root.className = "equip-root";

    const panel = document.createElement("aside");
    panel.id = "equip-panel";
    panel.setAttribute("aria-label", "Панель оборудования");

    const card = document.createElement("div");
    card.id = "equip-card";
    card.setAttribute("aria-hidden", "true");
    card.setAttribute("inert", "");

    const head = document.createElement("div");
    head.className = "equip-head";

    const led = document.createElement("i");
    led.className = "equip-led";

    const title = document.createElement("span");
    title.className = "equip-title";
    title.textContent = "ПАНЕЛЬ ОБОРУДОВАНИЯ";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "equip-close";
    closeBtn.textContent = "ЗАДВИНУТЬ";

    head.appendChild(led);
    head.appendChild(title);
    head.appendChild(closeBtn);

    const grid = document.createElement("div");
    grid.id = "equip-grid";

    card.appendChild(head);
    card.appendChild(grid);

    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = "equip-tab";
    tab.setAttribute("aria-label", "Открыть панель оборудования");
    tab.setAttribute("aria-expanded", "false");
    tab.textContent = "ОБОРУДОВАНИЕ";

    panel.appendChild(card);
    panel.appendChild(tab);
    root.appendChild(panel);
    document.body.appendChild(root);

    tab.addEventListener("click", () => {
      toggle();
      if (typeof state.onToggle === "function") state.onToggle();
    });

    const onHover = () => {
      if (typeof state.onHover === "function") state.onHover();
    };
    panel.addEventListener("pointerover", onHover);
    panel.addEventListener("pointermove", onHover);
    closeBtn.addEventListener("click", () => close());
    grid.addEventListener("click", (e) => {
      const tile = e.target && e.target.closest ? e.target.closest(".equip-tile") : null;
      if (!tile || !grid.contains(tile)) return;
      activate(tile.dataset.id);
    });

    state.root = root;
    state.panel = panel;
    state.card = card;
    state.tab = tab;
    state.grid = grid;

    render();
  }

  function makeTile(def) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "equip-tile";
    btn.dataset.id = def.id;
    btn.title = def.title + (def.hotkey ? " (" + def.hotkey + ")" : "");

    const icon = document.createElement("span");
    icon.className = "equip-tile__icon";
    icon.innerHTML = (typeof def.icon === "string" && def.icon) ? def.icon : DEFAULT_ICON;
    btn.appendChild(icon);

    const title = document.createElement("span");
    title.className = "equip-tile__title";
    title.textContent = def.title || def.id;
    btn.appendChild(title);

    if (def.hotkey) {
      const key = document.createElement("span");
      key.className = "equip-tile__key";
      key.textContent = def.hotkey;
      btn.appendChild(key);
    }

    return btn;
  }

  function render() {
    if (!state.grid) return;
    state.grid.textContent = "";

    let shown = 0;
    for (const id of state.order) {
      const def = state.items.get(id);
      if (!def || def.owned === false) continue;
      state.grid.appendChild(makeTile(def));
      shown++;
    }

    if (!shown) {
      const empty = document.createElement("div");
      empty.className = "equip-empty";
      empty.textContent = "ОБОРУДОВАНИЕ НЕ УСТАНОВЛЕНО";
      state.grid.appendChild(empty);
    }
  }

  function open() {
    ensureDOM();
    if (!state.root || state.open) return api;
    state.open = true;
    state.root.classList.add("is-open");
    if (state.card) {
      state.card.removeAttribute("inert");
      state.card.setAttribute("aria-hidden", "false");
    }
    if (state.tab) {
      state.tab.setAttribute("aria-expanded", "true");
      state.tab.setAttribute("aria-label", "Закрыть панель оборудования");
    }
    return api;
  }

  function close() {
    if (!state.root || !state.open) return api;
    state.open = false;
    state.root.classList.remove("is-open");
    if (state.card) {
      state.card.setAttribute("inert", "");
      state.card.setAttribute("aria-hidden", "true");
    }
    if (state.tab) {
      state.tab.setAttribute("aria-expanded", "false");
      state.tab.setAttribute("aria-label", "Открыть панель оборудования");
    }
    return api;
  }

  function toggle() {
    return state.open ? close() : open();
  }

  function isOpen() {
    return state.open;
  }

  function register(def) {
    if (!def || typeof def !== "object" || !def.id) return api;
    const id = String(def.id);
    const entry = Object.assign({ owned: true, price: 0, sellable: true }, def, { id });
    if (!state.items.has(id)) state.order.push(id);
    state.items.set(id, entry);
    ensureDOM();
    render();
    return api;
  }

  function registerMany(defs) {
    if (Array.isArray(defs)) defs.forEach(register);
    return api;
  }

  function unregister(id) {
    const key = String(id);
    if (!state.items.has(key)) return api;
    state.items.delete(key);
    state.order = state.order.filter((x) => x !== key);
    render();
    return api;
  }

  function has(id) {
    return state.items.has(String(id));
  }

  function isOwned(id) {
    const def = state.items.get(String(id));
    return !!def && def.owned !== false;
  }

  function setOwned(id, owned) {
    const def = state.items.get(String(id));
    if (!def) return false;
    def.owned = !!owned;
    render();
    return true;
  }

  function getOwnedIds() {
    return state.order.filter((id) => isOwned(id));
  }

  function setOwnedIds(ids) {
    const set = new Set(Array.isArray(ids) ? ids.map(String) : []);
    for (const id of state.order) {
      const def = state.items.get(id);
      if (def) def.owned = set.has(id);
    }
    render();
    return api;
  }

  function getCatalog() {
    return state.order.map((id) => {
      const d = state.items.get(id);
      return {
        id: d.id,
        title: d.title,
        hotkey: d.hotkey,
        owned: d.owned !== false,
        price: d.price,
        sellable: d.sellable !== false,
      };
    });
  }

  function activate(id) {
    const def = state.items.get(String(id));
    if (!def || def.owned === false) return false;
    if (typeof def.activate === "function") {
      try {
        def.activate(def);
      } catch (err) {
        console.error("[EQUIPMENT] activate:", id, err);
      }
    }
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(new CustomEvent("equipment:activated", { detail: { id: def.id, def } }));
    }
    return true;
  }

  function refresh() {
    render();
    return api;
  }

  function init(opts = {}) {
    if (opts && typeof opts.onToggle === "function") state.onToggle = opts.onToggle;
    if (opts && typeof opts.onHover === "function") state.onHover = opts.onHover;
    ensureDOM();
    return api;
  }

  const api = {
    init,
    register,
    registerMany,
    unregister,
    open,
    close,
    toggle,
    isOpen,
    activate,
    has,
    isOwned,
    setOwned,
    getOwnedIds,
    setOwnedIds,
    getCatalog,
    refresh,
  };

  return api;
})();

if (typeof window !== "undefined") {
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("EQUIPMENT", EQUIPMENT);
  } else {
    window.EQUIPMENT = EQUIPMENT;
  }
}
