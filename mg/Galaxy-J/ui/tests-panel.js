// ui/tests-panel.js — оверлей-панель ТЕСТЫ (панель разработчика).
//
// API (GJ.get("TESTS")):
//   TESTS.init(opts)          — построить DOM; opts.onHover() при движении мыши по панели
//   TESTS.register(def)       — добавить тест:
//       { id, title, desc, hotkey, icon(SVG-строка), activate() }
//   TESTS.registerMany(defs)  — добавить несколько
//   TESTS.unregister(id)      — убрать тест
//   TESTS.activate(id)        — запустить тест (как клик по плитке)
//   TESTS.has(id) / getItems() / refresh()
//   TESTS.open() / close() / toggle() / isOpen()
//   TESTS.setStatus(text, tone) — строка статуса ("ok" | "error")

const TESTS = (() => {
  "use strict";

  const scriptSrc = document.currentScript && document.currentScript.src;
  const HAND_CURSOR =
    'url("' +
    new URL(scriptSrc ? "../res/cursor/hand-32.png" : "res/cursor/hand-32.png", scriptSrc || location.href).href +
    '") 11 0, pointer';

  const DEFAULT_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M9 3h6M10 3v6l-5.2 8.6A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.7-3.4L14 9V3"/>' +
    '<path d="M8.2 14h7.6"/>' +
    "</svg>";

  const state = {
    open: false,
    root: null,
    grid: null,
    status: null,
    items: new Map(),
    order: [],
    onHover: null,
  };

  function ensureStyle() {
    if (document.getElementById("tests-panel-style")) return;

    const style = document.createElement("style");
    style.id = "tests-panel-style";
    style.textContent = `
      #tests-overlay {
        position: fixed;
        inset: 0;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 24px;
        z-index: 165;
        background: radial-gradient(ellipse at center,
          rgba(0, 38, 20, 0.62) 0%,
          rgba(0, 0, 0, 0.93) 72%);
        font-family: "Share Tech Mono", "Courier New", monospace;
        color: #33ff88;
        text-shadow: 0 0 6px rgba(0, 255, 136, 0.45);
        user-select: none;
        -webkit-user-select: none;
      }
      #tests-overlay.is-open {
        display: flex;
      }
      #tests-overlay button:hover {
        cursor: ${HAND_CURSOR} !important;
      }

      #tests-window {
        position: relative;
        width: min(680px, 94vw);
        max-height: calc(100vh - 48px);
        overflow-y: auto;
        padding: 26px 28px 20px;
        border-radius: 14px;
        border: 1px solid rgba(51, 255, 136, 0.65);
        background:
          repeating-linear-gradient(
            0deg,
            rgba(0, 255, 136, 0.03) 0 1px,
            transparent 1px 3px
          ),
          radial-gradient(ellipse at 50% 0%,
            rgba(51, 255, 136, 0.13) 0%,
            transparent 58%),
          linear-gradient(180deg,
            rgba(4, 31, 17, 0.97) 0%,
            rgba(0, 10, 5, 0.98) 100%);
        box-shadow:
          0 0 0 1px rgba(0, 255, 136, 0.08),
          0 0 42px -6px rgba(0, 255, 136, 0.42),
          inset 0 1px 0 rgba(170, 255, 210, 0.12),
          inset 0 0 46px rgba(0, 255, 136, 0.05);
        scrollbar-width: thin;
        scrollbar-color: rgba(51, 255, 136, 0.45) rgba(0, 0, 0, 0.3);
      }
      #tests-window::before {
        content: "";
        position: absolute;
        inset: 8px;
        border: 1px solid rgba(51, 255, 136, 0.15);
        border-radius: 8px;
        pointer-events: none;
      }

      #tests-close {
        position: absolute;
        top: 12px;
        right: 12px;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 1px solid rgba(51, 255, 136, 0.4);
        border-radius: 5px;
        background: rgba(0, 0, 0, 0.35);
        color: #7dffb0;
        font-family: inherit;
        font-size: 13px;
        line-height: 1;
        cursor: pointer;
        transition: color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
      }
      #tests-close:hover {
        color: #f4ffe8;
        border-color: rgba(51, 255, 136, 0.9);
        box-shadow: 0 0 14px -3px rgba(0, 255, 136, 0.7);
      }

      .tests-title {
        text-align: center;
        padding: 0 24px;
        font-size: 20px;
        letter-spacing: 6px;
        color: #baffd6;
        text-shadow: 0 0 10px rgba(0, 255, 136, 0.8), 0 0 3px rgba(0, 255, 136, 0.7);
      }
      .tests-sub {
        text-align: center;
        margin-top: 6px;
        font-size: 10px;
        letter-spacing: 3px;
        color: rgba(125, 255, 176, 0.62);
      }

      #tests-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
        margin-top: 20px;
      }
      .tests-tile {
        position: relative;
        display: flex;
        align-items: center;
        gap: 14px;
        min-height: 78px;
        padding: 14px 16px;
        border: 1px solid rgba(51, 255, 136, 0.38);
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
        text-align: left;
        cursor: pointer;
        transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease, background 0.18s ease, color 0.18s ease;
      }
      .tests-tile:hover,
      .tests-tile:focus-visible {
        border-color: rgba(125, 255, 176, 0.95);
        color: #f4ffe8;
        background:
          repeating-linear-gradient(
            0deg,
            rgba(0, 255, 136, 0.04) 0 1px,
            transparent 1px 3px
          ),
          linear-gradient(180deg,
            rgba(7, 48, 28, 0.84) 0%,
            rgba(1, 17, 8, 0.84) 100%);
        box-shadow:
          0 0 0 1px rgba(51, 255, 136, 0.25),
          0 0 24px -5px rgba(0, 255, 136, 0.65),
          inset 0 0 22px rgba(0, 255, 136, 0.08);
        transform: translateY(-1px);
      }
      .tests-tile:focus-visible {
        outline: 1px solid #f4ffe8;
        outline-offset: 2px;
      }
      .tests-tile:active {
        transform: translateY(0);
      }

      .tests-tile__icon {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 42px;
        height: 42px;
        filter: drop-shadow(0 0 6px rgba(0, 255, 136, 0.45));
      }
      .tests-tile__icon svg {
        width: 100%;
        height: 100%;
        display: block;
        fill: none;
        stroke: #7dffb0;
        stroke-width: 1.6;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .tests-tile:hover .tests-tile__icon svg,
      .tests-tile:focus-visible .tests-tile__icon svg {
        stroke: #f4ffe8;
      }

      .tests-tile__body {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .tests-tile__title {
        font-size: 11px;
        letter-spacing: 1.6px;
        line-height: 1.3;
        text-transform: uppercase;
      }
      .tests-tile__desc {
        font-size: 9px;
        line-height: 1.4;
        letter-spacing: 0.6px;
        color: rgba(168, 255, 208, 0.58);
        text-transform: uppercase;
      }

      .tests-tile__key {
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

      .tests-empty {
        grid-column: 1 / -1;
        padding: 26px 10px;
        text-align: center;
        font-size: 10px;
        letter-spacing: 1.6px;
        color: rgba(168, 255, 208, 0.55);
      }

      .tests-status {
        min-height: 18px;
        margin-top: 14px;
        text-align: center;
        font-size: 11px;
        letter-spacing: 2px;
        color: rgba(125, 255, 176, 0.62);
      }
      .tests-status.ok {
        color: #a8ffd0;
        text-shadow: 0 0 8px rgba(0, 255, 136, 0.75);
      }
      .tests-status.error {
        color: #ff8a8a;
        text-shadow: 0 0 8px rgba(255, 60, 60, 0.7);
      }

      .tests-hint {
        margin-top: 8px;
        text-align: center;
        font-size: 9px;
        letter-spacing: 2.4px;
        color: rgba(125, 255, 176, 0.42);
      }

      @media (max-width: 640px) {
        #tests-grid { grid-template-columns: 1fr; }
        .tests-tile { min-height: 64px; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureDOM() {
    if (state.root || typeof document === "undefined" || !document.body) return;
    ensureStyle();

    const root = document.createElement("div");
    root.id = "tests-overlay";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Панель тестов");
    root.innerHTML = `
      <div id="tests-window">
        <button type="button" id="tests-close" aria-label="Закрыть">&#10005;</button>
        <div class="tests-title">ТЕСТЫ</div>
        <div class="tests-sub">ПАНЕЛЬ РАЗРАБОТЧИКА · ТЕСТИРОВАНИЕ ФИЧ</div>
        <div id="tests-grid"></div>
        <div class="tests-status" id="tests-status"></div>
        <div class="tests-hint">F4 / ESC / КЛИК ВНЕ ОКНА — ЗАКРЫТЬ</div>
      </div>
    `;

    root.addEventListener("click", (e) => {
      if (e.target === root) close();
    });

    const onHover = () => {
      if (typeof state.onHover === "function") state.onHover();
    };
    root.addEventListener("pointerover", onHover);
    root.addEventListener("pointermove", onHover);

    const closeBtn = root.querySelector("#tests-close");
    if (closeBtn) closeBtn.addEventListener("click", close);

    const grid = root.querySelector("#tests-grid");
    if (grid) {
      grid.addEventListener("click", (e) => {
        const tile = e.target && e.target.closest ? e.target.closest(".tests-tile") : null;
        if (!tile || !grid.contains(tile)) return;
        activate(tile.dataset.testId);
      });
    }

    state.root = root;
    state.grid = grid;
    state.status = root.querySelector("#tests-status");
    document.body.appendChild(root);

    render();
  }

  function makeTile(def) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tests-tile";
    btn.dataset.testId = def.id;
    btn.title = def.title + (def.desc ? " — " + def.desc : "") + (def.hotkey ? " (" + def.hotkey + ")" : "");

    const icon = document.createElement("span");
    icon.className = "tests-tile__icon";
    icon.innerHTML = (typeof def.icon === "string" && def.icon) ? def.icon : DEFAULT_ICON;
    btn.appendChild(icon);

    const body = document.createElement("span");
    body.className = "tests-tile__body";

    const title = document.createElement("span");
    title.className = "tests-tile__title";
    title.textContent = def.title || def.id;
    body.appendChild(title);

    if (def.desc) {
      const desc = document.createElement("span");
      desc.className = "tests-tile__desc";
      desc.textContent = def.desc;
      body.appendChild(desc);
    }
    btn.appendChild(body);

    if (def.hotkey) {
      const key = document.createElement("span");
      key.className = "tests-tile__key";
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
      if (!def) continue;
      state.grid.appendChild(makeTile(def));
      shown++;
    }

    if (!shown) {
      const empty = document.createElement("div");
      empty.className = "tests-empty";
      empty.textContent = "ТЕСТЫ НЕ ЗАРЕГИСТРИРОВАНЫ";
      state.grid.appendChild(empty);
    }
  }

  function setStatus(text, tone) {
    if (!state.status) return;
    state.status.textContent = text || "";
    state.status.className = tone ? "tests-status " + tone : "tests-status";
  }

  function setOpen(open) {
    ensureDOM();
    if (!state.root) return;
    state.open = !!open;
    state.root.classList.toggle("is-open", state.open);
    if (state.open) {
      render();
      setStatus("");
    }
  }

  function open() {
    setOpen(true);
  }

  function close() {
    setOpen(false);
  }

  function toggle() {
    setOpen(!state.open);
  }

  function isOpen() {
    return state.open;
  }

  function register(def) {
    if (!def || typeof def !== "object" || !def.id) return api;
    const id = String(def.id);
    if (!state.items.has(id)) state.order.push(id);
    state.items.set(id, Object.assign({}, def, { id }));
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

  function getItems() {
    return state.order.map((id) => {
      const d = state.items.get(id);
      return {
        id: d.id,
        title: d.title,
        desc: d.desc || "",
        hotkey: d.hotkey || "",
      };
    });
  }

  function activate(id) {
    const def = state.items.get(String(id));
    if (!def) return false;
    if (typeof def.activate === "function") {
      try {
        def.activate(def);
      } catch (err) {
        console.error("[TESTS] activate:", id, err);
        setStatus("ОШИБКА ТЕСТА", "error");
        return false;
      }
    }
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(new CustomEvent("tests:activated", { detail: { id: def.id, def } }));
    }
    return true;
  }

  function refresh() {
    render();
    return api;
  }

  function init(opts = {}) {
    if (opts && typeof opts.onHover === "function") state.onHover = opts.onHover;
    ensureDOM();
    return api;
  }

  const api = {
    init,
    register,
    registerMany,
    unregister,
    activate,
    has,
    getItems,
    refresh,
    open,
    close,
    toggle,
    isOpen,
    setStatus,
  };

  return api;
})();

if (typeof window !== "undefined") {
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("TESTS", TESTS);
  } else {
    window.TESTS = TESTS;
  }
}
