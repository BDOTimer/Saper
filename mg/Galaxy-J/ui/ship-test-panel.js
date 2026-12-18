const SHIP_TEST = (() => {
  "use strict";

  const HAND_CURSOR =
    'url("' +
    new URL("../res/cursor/hand-32.png", document.currentScript ? document.currentScript.src : location.href).href +
    '") 11 0, pointer';

  const DEFAULT_SHIPS = ["ship.js", "ship-b.js", "ship-c.js", "ship-d.js"];

  const SHIP_META = {
    "ship.js": {
      title: "SHIP.JS",
      label: "БАЗОВЫЙ КОРАБЛЬ",
      desc: "Классический корпус · стартовая кабина",
      icon:
        '<svg viewBox="0 0 120 64" aria-hidden="true">' +
        '<path d="M12 38h20l18-14h28l24 14-14 10-30-2-16 10-12-8h-18z"/>' +
        '<path d="M52 24l8-12h10l4 12M28 38l-4-14M92 38l6-10"/>' +
        "</svg>",
    },
    "ship-b.js": {
      title: "SHIP-B.JS",
      label: "ШАТТЛ B",
      desc: "Компактная кабина · неоновая панель",
      icon:
        '<svg viewBox="0 0 120 64" aria-hidden="true">' +
        '<path d="M8 36l20-6 18-16 28 4 18 14 20 6-16 10-26-2-18 12-18-12-14 2z"/>' +
        '<path d="M46 14l-6-8M78 18l10-10M42 42l-10 10M84 42l10 10"/>' +
        "</svg>",
    },
    "ship-c.js": {
      title: "SHIP-C.JS",
      label: "ШАТТЛ C",
      desc: "Cyberpunk-шаттл · полный интерьер",
      icon:
        '<svg viewBox="0 0 120 64" aria-hidden="true">' +
        '<path d="M6 36h18l16-12h44l24 12-14 10-28-2-16 10h-20l-12-8H6z"/>' +
        '<path d="M40 24h44M36 44h44M22 36l8-10M102 36l-8 10M48 24l4-10h16l4 10"/>' +
        "</svg>",
    },
    "ship-d.js": {
      title: "SHIP-D.JS",
      label: "ФРЕЙТЕР D",
      labelEn: "FREIGHTER D",
      desc: "Тяжёлый фрейтер · жилой отсек, трюм, шлюз и турели",
      icon:
        '<svg viewBox="0 0 120 64" aria-hidden="true">' +
        '<path d="M10 34l16-8h22l16-12h14l6 12 18 6 10 10-12 8H58L40 54H24l-10-8z"/>' +
        '<path d="M56 22h22M40 34h56M30 46h26M76 28v18M92 34v14M48 14l6 8M18 50l-8 8M98 42l8 8"/>' +
        "</svg>",
    },
  };

  const state = {
    open: false,
    root: null,
    grid: null,
    status: null,
    opts: null,
  };

  function ensureStyle() {
    if (document.getElementById("ship-test-style")) return;

    const style = document.createElement("style");
    style.id = "ship-test-style";
    style.textContent = `
      #ship-test-overlay {
        position: fixed;
        inset: 0;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 24px;
        z-index: 170;
        background: radial-gradient(ellipse at center,
          rgba(0, 38, 20, 0.62) 0%,
          rgba(0, 0, 0, 0.93) 72%);
        font-family: "Share Tech Mono", "Courier New", monospace;
        color: #33ff88;
        user-select: none;
        -webkit-user-select: none;
      }
      #ship-test-overlay.is-open {
        display: flex;
      }
      #ship-test-overlay button:hover {
        cursor: ${HAND_CURSOR} !important;
      }
      #ship-test-window {
        position: relative;
        width: min(800px, 94vw);
        max-height: calc(100vh - 48px);
        overflow-y: auto;
        padding: 28px 30px 22px;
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
      }
      #ship-test-window::before {
        content: "";
        position: absolute;
        inset: 8px;
        border: 1px solid rgba(51, 255, 136, 0.15);
        border-radius: 8px;
        pointer-events: none;
      }
      #ship-test-close {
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
      #ship-test-close:hover {
        color: #f4ffe8;
        border-color: rgba(51, 255, 136, 0.9);
        box-shadow: 0 0 14px -3px rgba(0, 255, 136, 0.7);
      }
      .ship-test-title {
        text-align: center;
        padding: 0 24px;
        font-size: 20px;
        letter-spacing: 5px;
        color: #baffd6;
        text-shadow: 0 0 10px rgba(0, 255, 136, 0.8), 0 0 3px rgba(0, 255, 136, 0.7);
      }
      .ship-test-sub {
        text-align: center;
        margin-top: 6px;
        font-size: 10px;
        letter-spacing: 3px;
        color: rgba(125, 255, 176, 0.62);
      }
      #ship-test-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
        margin-top: 22px;
      }
      .ship-test-card {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 9px;
        min-height: 205px;
        padding: 20px 12px 16px;
        border: 1px solid rgba(51, 255, 136, 0.38);
        border-radius: 11px;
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
        transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease, background 0.18s ease, color 0.18s ease;
      }
      .ship-test-card:hover,
      .ship-test-card:focus-visible {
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
        transform: translateY(-2px);
      }
      .ship-test-card:focus-visible {
        outline: 1px solid #f4ffe8;
        outline-offset: 2px;
      }
      .ship-test-card.is-active {
        border-color: #7dffb0;
        color: #f4ffe8;
        background:
          repeating-linear-gradient(
            0deg,
            rgba(0, 255, 136, 0.05) 0 1px,
            transparent 1px 3px
          ),
          radial-gradient(ellipse at 50% 0%,
            rgba(51, 255, 136, 0.22) 0%,
            transparent 62%),
          linear-gradient(180deg,
            rgba(8, 58, 33, 0.9) 0%,
            rgba(1, 18, 9, 0.9) 100%);
        box-shadow:
          0 0 0 1px rgba(125, 255, 176, 0.55),
          0 0 30px -3px rgba(0, 255, 136, 0.8),
          inset 0 0 26px rgba(0, 255, 136, 0.13);
      }
      .ship-test-card.is-active::after {
        content: "АКТИВЕН";
        position: absolute;
        top: 8px;
        right: 8px;
        padding: 1px 5px;
        border: 1px solid rgba(125, 255, 176, 0.6);
        border-radius: 4px;
        background: rgba(0, 0, 0, 0.42);
        color: #baffd6;
        font-size: 7px;
        letter-spacing: 1px;
        line-height: 1.5;
      }
      .ship-test-card__icon {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 112px;
        height: 60px;
        color: #7dffb0;
        filter: drop-shadow(0 0 6px rgba(0, 255, 136, 0.35));
      }
      .ship-test-card__icon svg {
        width: 100%;
        height: 100%;
        display: block;
        fill: rgba(51, 255, 136, 0.06);
        stroke: currentColor;
        stroke-width: 1.4;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .ship-test-card.is-active .ship-test-card__icon,
      .ship-test-card:hover .ship-test-card__icon {
        color: #f4ffe8;
        filter: drop-shadow(0 0 8px rgba(0, 255, 136, 0.6));
      }
      .ship-test-card__title {
        font-size: 13px;
        letter-spacing: 2px;
        color: inherit;
        text-shadow: 0 0 8px rgba(0, 255, 136, 0.45);
      }
      .ship-test-card__label {
        font-size: 9px;
        letter-spacing: 1.4px;
        color: #7dffb0;
      }
      .ship-test-card__desc {
        font-size: 9px;
        line-height: 1.45;
        letter-spacing: 0.6px;
        color: rgba(168, 255, 208, 0.58);
      }
      .ship-test-status {
        min-height: 18px;
        margin-top: 16px;
        text-align: center;
        font-size: 11px;
        letter-spacing: 2px;
        color: rgba(125, 255, 176, 0.62);
      }
      .ship-test-status.ok {
        color: #a8ffd0;
        text-shadow: 0 0 8px rgba(0, 255, 136, 0.75);
      }
      .ship-test-status.error {
        color: #ff8a8a;
        text-shadow: 0 0 8px rgba(255, 60, 60, 0.7);
      }
      .ship-test-hint {
        margin-top: 8px;
        text-align: center;
        font-size: 9px;
        letter-spacing: 2.4px;
        color: rgba(125, 255, 176, 0.42);
      }
      @media (max-width: 700px) {
        #ship-test-grid { grid-template-columns: 1fr; }
        .ship-test-card { min-height: 150px; }
        .ship-test-card__icon { width: 88px; height: 46px; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureDOM() {
    if (state.root || typeof document === "undefined" || !document.body) return;
    ensureStyle();

    const root = document.createElement("div");
    root.id = "ship-test-overlay";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Тест корабля");
    root.innerHTML = `
      <div id="ship-test-window">
        <button type="button" id="ship-test-close" aria-label="Закрыть">&#10005;</button>
        <div class="ship-test-title">ТЕСТ КОРАБЛЯ</div>
        <div class="ship-test-sub">ВЫБОР МОДЕЛИ · КОРАБЛИ ИГРОКА</div>
        <div id="ship-test-grid"></div>
        <div class="ship-test-status" id="ship-test-status"></div>
        <div class="ship-test-hint">ESC / КЛИК ВНЕ ОКНА — ЗАКРЫТЬ</div>
      </div>
    `;

    root.addEventListener("click", (e) => {
      if (e.target === root) close();
    });

    const closeBtn = root.querySelector("#ship-test-close");
    if (closeBtn) closeBtn.addEventListener("click", close);

    const grid = root.querySelector("#ship-test-grid");
    if (grid) {
      grid.addEventListener("click", (e) => {
        const card = e.target && e.target.closest ? e.target.closest(".ship-test-card") : null;
        if (!card || !grid.contains(card)) return;
        select(card.dataset.shipId);
      });
    }

    state.root = root;
    state.grid = grid;
    state.status = root.querySelector("#ship-test-status");
    document.body.appendChild(root);
  }

  function getShips() {
    const opts = state.opts || {};
    if (typeof opts.getShips === "function") {
      try {
        const list = opts.getShips();
        if (Array.isArray(list) && list.length) return list;
      } catch (err) {
        console.error("[SHIP_TEST] getShips:", err);
      }
    }
    return DEFAULT_SHIPS.slice();
  }

  function getActiveId() {
    const opts = state.opts || {};
    if (typeof opts.getActiveId === "function") {
      try {
        const id = opts.getActiveId();
        if (id) return String(id);
      } catch (err) {
        console.error("[SHIP_TEST] getActiveId:", err);
      }
    }
    return "";
  }

  function metaFor(id) {
    return SHIP_META[id] || {
      title: String(id).toUpperCase(),
      label: "КОРАБЛЬ",
      desc: "Модель корабля игрока",
      icon:
        '<svg viewBox="0 0 120 64" aria-hidden="true">' +
        '<path d="M12 38h20l18-14h28l24 14-14 10-30-2-16 10-12-8h-18z"/>' +
        "</svg>",
    };
  }

  function setStatus(text, tone) {
    if (!state.status) return;
    state.status.textContent = text || "";
    state.status.className = tone ? "ship-test-status " + tone : "ship-test-status";
  }

  function render() {
    if (!state.grid) return;
    state.grid.textContent = "";
    const activeId = getActiveId();

    for (const rawId of getShips()) {
      const id = String(rawId);
      const meta = metaFor(id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ship-test-card" + (id === activeId ? " is-active" : "");
      btn.dataset.shipId = id;
      btn.setAttribute("aria-pressed", id === activeId ? "true" : "false");
      btn.innerHTML =
        '<span class="ship-test-card__icon">' + meta.icon + "</span>" +
        '<span class="ship-test-card__title">' + meta.title + "</span>" +
        '<span class="ship-test-card__label">' + meta.label + "</span>" +
        '<span class="ship-test-card__desc">' + meta.desc + "</span>";
      state.grid.appendChild(btn);
    }
  }

  function select(id) {
    const opts = state.opts || {};
    if (typeof opts.onSelect !== "function") {
      setStatus("ПЕРЕКЛЮЧЕНИЕ НЕДОСТУПНО", "error");
      return false;
    }

    let result = null;
    try {
      result = opts.onSelect(id);
    } catch (err) {
      console.error("[SHIP_TEST] onSelect:", err);
      setStatus("ОШИБКА ПЕРЕКЛЮЧЕНИЯ", "error");
      return false;
    }

    render();

    if (result && result.ok === false) {
      setStatus(result.message || "НЕ УДАЛОСЬ ПЕРЕКЛЮЧИТЬ", "error");
      return false;
    }

    const meta = metaFor(id);
    setStatus("АКТИВЕН: " + meta.title, "ok");
    return true;
  }

  function setOpen(open) {
    ensureDOM();
    if (!state.root) return;
    state.open = !!open;
    state.root.classList.toggle("is-open", state.open);
    if (state.open) {
      render();
      setStatus("ВЫБЕРИТЕ МОДЕЛЬ ДЛЯ ТЕСТА");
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

  function init(options) {
    state.opts = options || {};
    ensureDOM();
    render();
  }

  const api = {
    init,
    open,
    close,
    toggle,
    isOpen,
    refresh() {
      if (state.open) render();
      return api;
    },
    setStatus,
  };

  return api;
})();

if (window.GJ && typeof window.GJ.export === "function") {
  window.GJ.export("SHIP_TEST", SHIP_TEST);
} else {
  window.SHIP_TEST = SHIP_TEST;
}
