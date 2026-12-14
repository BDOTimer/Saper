// f4-panel.js — компактный HUD-оверлей с живой дистанцией до станции.
// Классический скрипт: экспортирует F4PANEL в GJ (или window).
//
// API:
//   F4PANEL.toggle() / open() / close() / isOpen()
//   F4PANEL.setDistance(units) — обновить строку; units = null/NaN → «—»
//
// Панель не перехватывает мышь (pointer-events: none) и не мешает полёту.

const F4PANEL = (() => {
  "use strict";

  const state = {
    open: false,
    root: null,
    valueEl: null,
    lastText: "",
    markerSvg: null,
    markerTarget: null,
    markerTargetScale: null,
    markerEdge: null,
  };

  function ensureStyle() {
    if (document.getElementById("f4-panel-style")) return;

    const style = document.createElement("style");
    style.id = "f4-panel-style";
    style.textContent = `
      #f4-panel {
        position: fixed;
        left: 24px;
        top: 96px;
        z-index: 155;
        display: none;
        box-sizing: border-box;
        width: 286px;
        max-width: calc(100vw - 48px);
        padding: 11px 15px 12px;
        border: 1px solid rgba(51, 255, 136, 0.46);
        border-radius: 4px;
        background:
          linear-gradient(180deg,
            rgba(3, 20, 12, 0.86) 0%,
            rgba(1, 8, 5, 0.80) 100%);
        box-shadow:
          0 0 0 1px rgba(0, 0, 0, 0.35),
          0 0 22px rgba(0, 255, 136, 0.14),
          inset 0 0 26px rgba(0, 255, 136, 0.05);
        color: #a8ffd0;
        font-family: "Share Tech Mono", "Courier New", monospace;
        text-shadow: 0 0 6px rgba(0, 255, 136, 0.55);
        pointer-events: none;
        user-select: none;
        backdrop-filter: blur(3px);
        animation: f4-panel-in 0.16s ease-out;
      }

      #f4-panel::before,
      #f4-panel::after {
        content: "";
        position: absolute;
        width: 10px;
        height: 10px;
        border: 1px solid rgba(125, 255, 176, 0.75);
        filter: drop-shadow(0 0 4px rgba(0, 255, 136, 0.65));
        pointer-events: none;
      }
      #f4-panel::before {
        left: 6px;
        top: 6px;
        border-right: 0;
        border-bottom: 0;
      }
      #f4-panel::after {
        right: 6px;
        bottom: 6px;
        border-left: 0;
        border-top: 0;
      }

      @keyframes f4-panel-in {
        from { opacity: 0; transform: translateY(-5px); }
        to   { opacity: 1; transform: translateY(0); }
      }

      #f4-panel .f4-head {
        display: flex;
        align-items: center;
        gap: 8px;
        font-family: "Orbitron", "Share Tech Mono", monospace;
        font-size: 10px;
        letter-spacing: 2.4px;
        color: #9dffc8;
        opacity: 0.9;
      }

      #f4-panel .f4-led {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #33ff88;
        box-shadow: 0 0 8px #33ff88;
      }

      #f4-panel .f4-head-key {
        margin-left: auto;
        font-family: "Share Tech Mono", "Courier New", monospace;
        font-size: 9px;
        letter-spacing: 1.4px;
        opacity: 0.55;
      }

      #f4-panel .f4-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 16px;
        margin-top: 9px;
        padding-top: 8px;
        border-top: 1px solid rgba(51, 255, 136, 0.22);
      }

      #f4-panel .f4-label {
        font-size: 10px;
        letter-spacing: 2px;
        color: #7dffb0;
        opacity: 0.7;
        white-space: nowrap;
      }

      #f4-panel .f4-value {
        font-size: 17px;
        line-height: 1.1;
        letter-spacing: 1px;
        color: #d6ffe6;
        text-shadow: 0 0 9px rgba(0, 255, 136, 0.8);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      /* --- Голубой тонкий маркер станции (пока F4-панель открыта) --- */
      #f4-marker-layer {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        z-index: 154;
        display: none;
        overflow: hidden;
        pointer-events: none;
      }

      #f4-marker-target,
      #f4-marker-edge {
        filter: drop-shadow(0 0 4px rgba(88, 214, 255, 0.7));
      }

      #f4-marker-layer .f4-marker-ring {
        fill: none;
        stroke: #79dcff;
        stroke-width: 1.15;
        stroke-linecap: round;
        stroke-dasharray: 2 7;
        opacity: 0.9;
        vector-effect: non-scaling-stroke;
      }

      #f4-marker-layer .f4-marker-frame {
        fill: none;
        stroke: #6fd4ff;
        stroke-width: 0.8;
        opacity: 0.28;
        vector-effect: non-scaling-stroke;
      }

      #f4-marker-layer .f4-marker-bracket {
        fill: none;
        stroke: #a0ecff;
        stroke-width: 1.35;
        stroke-linecap: square;
        stroke-linejoin: miter;
        vector-effect: non-scaling-stroke;
        animation: f4-marker-pulse 3s ease-in-out infinite;
      }

      @keyframes f4-marker-pulse {
        0%, 100% { opacity: 0.68; }
        50%      { opacity: 1; }
      }

      #f4-marker-layer .f4-marker-edge-ring {
        fill: rgba(5, 26, 42, 0.6);
        stroke: #79dcff;
        stroke-width: 1.2;
        vector-effect: non-scaling-stroke;
      }

      #f4-marker-layer .f4-marker-edge-arrow {
        fill: #a0ecff;
        stroke: none;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (state.root) return;

    ensureStyle();

    const root = document.createElement("div");
    root.id = "f4-panel";
    root.setAttribute("role", "status");
    root.setAttribute("aria-live", "off");
    root.setAttribute("aria-label", "Расстояние до станции");
    root.innerHTML = `
      <div class="f4-head">
        <span class="f4-led"></span>
        <span>СТАНЦИЯ</span>
        <span class="f4-head-key">F4</span>
      </div>
      <div class="f4-row">
        <span class="f4-label">ДИСТАНЦИЯ</span>
        <span class="f4-value" id="f4-station-distance">—</span>
      </div>
    `;
    document.body.appendChild(root);

    state.root = root;
    state.valueEl = root.querySelector("#f4-station-distance");

    ensureMarker();
  }

  function ensureMarker() {
    if (state.markerSvg) return;

    const holder = document.createElement("div");
    holder.innerHTML = `
      <svg id="f4-marker-layer" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g id="f4-marker-target" style="display:none">
          <g id="f4-marker-target-scale">
            <circle class="f4-marker-ring" r="46" vector-effect="non-scaling-stroke">
              <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="16s" repeatCount="indefinite"/>
            </circle>
            <rect class="f4-marker-frame" x="-49" y="-49" width="98" height="98" rx="5" vector-effect="non-scaling-stroke"/>
            <path class="f4-marker-bracket" d="M -49 -32 L -49 -49 L -32 -49 M 32 -49 L 49 -49 L 49 -32 M 49 32 L 49 49 L 32 49 M -32 49 L -49 49 L -49 32" vector-effect="non-scaling-stroke"/>
          </g>
        </g>
        <g id="f4-marker-edge" style="display:none">
          <circle class="f4-marker-edge-ring" r="14" vector-effect="non-scaling-stroke"/>
          <path class="f4-marker-edge-arrow" d="M 8.5 0 L -3.5 -5.5 L -0.5 0 L -3.5 5.5 Z"/>
        </g>
      </svg>
    `;

    const svg = holder.firstElementChild;
    if (!svg) return;

    document.body.appendChild(svg);
    state.markerSvg = svg;
    state.markerTarget = svg.querySelector("#f4-marker-target");
    state.markerTargetScale = svg.querySelector("#f4-marker-target-scale");
    state.markerEdge = svg.querySelector("#f4-marker-edge");
  }

  function formatDistance(value) {
    if (value === null || value === undefined) return "—";
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    const units = Math.max(0, Math.round(n));
    return units.toLocaleString("ru-RU").replace(/\u00A0/g, " ") + " ед.";
  }

  function write(text) {
    if (!state.valueEl) return;
    if (state.lastText === text) return;
    state.lastText = text;
    state.valueEl.textContent = text;
  }

  function setOpen(open) {
    ensureDom();
    state.open = !!open;
    state.root.style.display = state.open ? "block" : "none";

    if (state.open && state.lastText) {
      if (state.valueEl) state.valueEl.textContent = state.lastText;
    }

    if (!state.open) hideMarker();
  }

  /// Скрыть голубую рамку/указатель станции. Панель остаётся как есть.
  function hideMarker() {
    if (state.markerSvg) state.markerSvg.style.display = "none";
  }

  /// Показать маркер станции.
  /// info = { mode: "target", x, y, radius } — тонкая рамка вокруг станции;
  ///        { mode: "edge", x, y, angle }       — указатель у края экрана.
  function setMarker(info) {
    if (!state.open || !info) {
      hideMarker();
      return;
    }

    const x = Number(info.x);
    const y = Number(info.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      hideMarker();
      return;
    }

    ensureDom();
    ensureMarker();
    if (!state.markerSvg) return;

    state.markerSvg.style.display = "block";

    if (info.mode === "edge") {
      const angle = Number.isFinite(Number(info.angle)) ? Number(info.angle) : 0;
      if (state.markerTarget) state.markerTarget.style.display = "none";
      if (state.markerEdge) {
        state.markerEdge.style.display = "inline";
        state.markerEdge.setAttribute(
          "transform",
          `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)})`,
        );
      }
      return;
    }

    const radius = Math.max(8, Number(info.radius) || 24);
    const k = radius / 49;

    if (state.markerEdge) state.markerEdge.style.display = "none";
    if (state.markerTarget) {
      state.markerTarget.style.display = "inline";
      state.markerTarget.setAttribute(
        "transform",
        `translate(${x.toFixed(1)} ${y.toFixed(1)})`,
      );
    }
    if (state.markerTargetScale) {
      state.markerTargetScale.setAttribute("transform", `scale(${k.toFixed(3)})`);
    }
  }

  function open()    { setOpen(true);  }
  function close()   { setOpen(false); }
  function toggle()  { setOpen(!state.open); }
  function isOpen()  { return state.open; }

  /// Вызывается каждый кадр. Пока панель закрыта, DOM не трогаем.
  function setDistance(value) {
    const text = formatDistance(value);

    if (!state.open) {
      // Запоминаем последнее значение, чтобы открытая панель не мигала «—».
      state.lastText = text;
      return;
    }

    write(text);
  }

  return {
    open,
    close,
    toggle,
    isOpen,
    setDistance,
    formatDistance,
    setMarker,
    hideMarker,
  };
})();

if (typeof window !== "undefined") {
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("F4PANEL", F4PANEL);
  } else {
    window.F4PANEL = F4PANEL;
  }
}
