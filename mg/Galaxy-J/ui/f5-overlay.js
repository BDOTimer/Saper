const F5PANEL = (() => {
  const FULL_FUEL = 100;

  const state = {
    open: false,
    root: null,
    fuelValue: null,
    fuelBar: null,
    status: null,
    shipProvider: null,
  };

  function ensureStyle() {
    if (document.getElementById("f5-panel-style")) return;

    const style = document.createElement("style");
    style.id = "f5-panel-style";
    style.textContent = `
      #f5-panel-overlay {
        position: fixed;
        inset: 0;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: radial-gradient(ellipse at center,
          rgba(0, 40, 20, 0.55) 0%,
          rgba(0, 0, 0, 0.92) 70%);
        z-index: 160;
        font-family: "Courier New", monospace;
        color: #33ff88;
        user-select: none;
      }

      #f5-panel {
        position: relative;
        width: min(430px, 92vw);
        padding: 36px 40px 26px;
        border-radius: 6px;
        border: 1px solid #33ff88;
        background:
          linear-gradient(180deg,
            rgba(4, 26, 14, 0.97) 0%,
            rgba(2, 12, 8, 0.99) 100%);
        box-shadow:
          0 0 0 1px rgba(51, 255, 136, 0.25),
          0 0 28px rgba(0, 255, 136, 0.35),
          inset 0 0 60px rgba(0, 255, 136, 0.08);
        animation: f5-panel-in 0.18s ease-out;
      }

      #f5-panel::before {
        content: "";
        position: absolute;
        inset: 8px;
        border: 1px solid rgba(51, 255, 136, 0.18);
        border-radius: 3px;
        pointer-events: none;
      }

      @keyframes f5-panel-in {
        from { opacity: 0; transform: scale(0.96); }
        to   { opacity: 1; transform: scale(1); }
      }

      #f5-panel-close {
        position: absolute;
        top: 10px;
        right: 10px;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 1px solid rgba(51, 255, 136, 0.35);
        border-radius: 4px;
        background: rgba(0, 0, 0, 0.35);
        color: #7dffb0;
        font-family: inherit;
        font-size: 14px;
        line-height: 1;
        transition: all 0.18s ease;
      }

      #f5-panel-close:hover {
        color: #f4ffe8;
        border-color: rgba(51, 255, 136, 0.85);
        background: rgba(51, 255, 136, 0.12);
        box-shadow: 0 0 14px rgba(0, 255, 136, 0.45);
      }

      #f5-panel .f5-title {
        text-align: center;
        font-size: 19px;
        letter-spacing: 5px;
        color: #a8ffd0;
        text-shadow: 0 0 10px #00ff88, 0 0 3px #00ff88;
      }

      #f5-panel .f5-sub {
        text-align: center;
        margin-top: 6px;
        font-size: 10px;
        letter-spacing: 3px;
        opacity: 0.55;
      }

      #f5-panel .f5-meter {
        margin-top: 26px;
        padding: 14px 16px;
        border: 1px solid rgba(51, 255, 136, 0.28);
        border-radius: 4px;
        background: rgba(0, 0, 0, 0.35);
        box-shadow: inset 0 0 18px rgba(0, 255, 136, 0.07);
      }

      #f5-panel .f5-meter-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
        font-size: 11px;
        letter-spacing: 2px;
        color: #7dffb0;
      }

      #f5-panel .f5-meter-value {
        font-size: 20px;
        letter-spacing: 2px;
        color: #a8ffd0;
        text-shadow: 0 0 8px rgba(0, 255, 136, 0.7);
        font-variant-numeric: tabular-nums;
      }

      #f5-panel .f5-meter-bar {
        position: relative;
        height: 10px;
        margin-top: 10px;
        border: 1px solid rgba(51, 255, 136, 0.35);
        border-radius: 3px;
        background: rgba(0, 0, 0, 0.45);
        overflow: hidden;
        box-shadow: inset 0 0 8px rgba(0, 0, 0, 0.6);
      }

      #f5-panel .f5-meter-bar > i {
        position: absolute;
        inset: 0 auto 0 0;
        width: 0%;
        background: linear-gradient(90deg, #0c8f4b, #33ff88);
        box-shadow: 0 0 10px rgba(0, 255, 136, 0.7);
        transition: width 0.2s ease;
      }

      #f5-panel #f5-panel-refuel {
        display: block;
        width: 100%;
        margin-top: 22px;
        padding: 16px 20px;
        border-radius: 6px;
        border: 1px solid #33ff88;
        background:
          radial-gradient(ellipse at 50% 0%,
            rgba(51, 255, 136, 0.22) 0%,
            rgba(4, 26, 14, 0.95) 70%);
        color: #a8ffd0;
        font-family: inherit;
        font-size: 16px;
        letter-spacing: 3px;
        text-shadow: 0 0 8px rgba(0, 255, 136, 0.7);
        box-shadow:
          0 0 0 1px rgba(51, 255, 136, 0.2),
          0 0 18px rgba(0, 255, 136, 0.25),
          inset 0 0 20px rgba(0, 255, 136, 0.08);
        transition: all 0.18s ease;
      }

      #f5-panel #f5-panel-refuel:hover {
        color: #f4ffe8;
        border-color: #7dffb0;
        box-shadow:
          0 0 0 1px rgba(51, 255, 136, 0.6),
          0 0 30px rgba(0, 255, 136, 0.55),
          inset 0 0 28px rgba(0, 255, 136, 0.16);
      }

      #f5-panel #f5-panel-refuel:active {
        transform: scale(0.98);
      }

      #f5-panel .f5-status {
        min-height: 18px;
        margin-top: 16px;
        text-align: center;
        font-size: 11px;
        letter-spacing: 2px;
        color: rgba(125, 255, 176, 0.55);
      }

      #f5-panel .f5-status.ok {
        color: #a8ffd0;
        text-shadow: 0 0 8px rgba(0, 255, 136, 0.7);
      }

      #f5-panel .f5-status.error {
        color: #ff8a8a;
        text-shadow: 0 0 8px rgba(255, 60, 60, 0.7);
      }

      #f5-panel .f5-hint {
        margin-top: 10px;
        text-align: center;
        font-size: 10px;
        letter-spacing: 3px;
        opacity: 0.45;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureDOM() {
    if (state.root) return;
    ensureStyle();

    const root = document.createElement("div");
    root.id = "f5-panel-overlay";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Аварийная заправка шатла");

    root.innerHTML = `
      <div id="f5-panel">
        <button type="button" id="f5-panel-close" aria-label="Закрыть">&#10005;</button>
        <div class="f5-title">АВАРИЙНАЯ ЗАПРАВКА</div>
        <div class="f5-sub">СЕРВИСНЫЙ ПУЛЬТ · F5</div>
        <div class="f5-meter">
          <div class="f5-meter-head">
            <span>ТОПЛИВО ШАТЛА</span>
            <span class="f5-meter-value" id="f5-panel-fuel">--%</span>
          </div>
          <div class="f5-meter-bar"><i id="f5-panel-fuel-bar"></i></div>
        </div>
        <button type="button" id="f5-panel-refuel">ЗАПРАВИТЬ ШАТЛ</button>
        <div class="f5-status" id="f5-panel-status"></div>
        <div class="f5-hint">F5 / ESC — закрыть</div>
      </div>
    `;

    root.addEventListener("click", (e) => {
      if (e.target === root) setOpen(false);
    });

    const closeBtn = root.querySelector("#f5-panel-close");
    if (closeBtn) closeBtn.addEventListener("click", () => setOpen(false));

    const refuelBtn = root.querySelector("#f5-panel-refuel");
    if (refuelBtn) refuelBtn.addEventListener("click", refuel);

    document.body.appendChild(root);

    state.root = root;
    state.fuelValue = root.querySelector("#f5-panel-fuel");
    state.fuelBar = root.querySelector("#f5-panel-fuel-bar");
    state.status = root.querySelector("#f5-panel-status");
  }

  function getShip() {
    if (typeof state.shipProvider === "function") {
      try {
        const ship = state.shipProvider();
        if (ship) return ship;
      } catch (err) {
        console.error("[F5PANEL] shipProvider:", err);
      }
    }

    const GJ = window.GJ;
    const game = GJ && typeof GJ.get === "function" ? GJ.get("GAME") : null;
    return game && game.ship ? game.ship : null;
  }

  function fuelLevel() {
    const ship = getShip();
    if (!ship) return null;

    const fuel = Number(ship.fuel);
    if (!Number.isFinite(fuel)) return 0;
    return Math.max(0, Math.min(FULL_FUEL, fuel));
  }

  function sync() {
    if (!state.root) return;

    const fuel = fuelLevel();
    const shown = fuel === null ? "--" : String(Math.round(fuel));

    if (state.fuelValue) state.fuelValue.textContent = shown + "%";
    if (state.fuelBar) state.fuelBar.style.width = (fuel ?? 0) + "%";
  }

  function setStatus(text, tone) {
    if (!state.status) return;

    state.status.textContent = text;
    state.status.className = tone ? "f5-status " + tone : "f5-status";
  }

  function refuel() {
    const ship = getShip();
    if (!ship) {
      setStatus("ШАТЛ НЕ НАЙДЕН", "error");
      return false;
    }

    ship.fuel = FULL_FUEL;
    sync();
    setStatus("ТОПЛИВО 100% · ЗАПРАВКА ВЫПОЛНЕНА", "ok");

    if (window.GJ && window.GJ.Audio) {
      window.GJ.Audio.play("docking");
    }

    return true;
  }

  function setOpen(open) {
    ensureDOM();

    state.open = !!open;
    state.root.style.display = state.open ? "flex" : "none";

    if (window.GJ && window.GJ.Audio) {
      window.GJ.Audio.play(state.open ? "winopen2" : "winclose2");
    }

    if (state.open) {
      sync();
      setStatus("СИСТЕМА ЗАПРАВКИ ГОТОВА");
    }
  }

  return {
    init(options = {}) {
      if (options && typeof options.getShip === "function") {
        state.shipProvider = options.getShip;
      }
      ensureDOM();
    },
    open() {
      setOpen(true);
    },
    close() {
      setOpen(false);
    },
    toggle() {
      setOpen(!state.open);
    },
    isOpen() {
      return state.open;
    },
    refuel,
    sync,
  };
})();

if (window.GJ) window.GJ.export("F5PANEL", F5PANEL);
else window.F5PANEL = F5PANEL;
