// ui/enemies-panel.js — оверлей-панель «ВРАГИ» (запуск атаки эскадрильи).
//
// Карточки строятся автоматически по реестру типов врагов (EnemyRegistry).
// Для каждого типа показываются:
//   • размер эскадрильи при текущей опасности системы (star.danger → 3..30);
//   • настраиваемые параметры (def.config): число кораблей, дистанция атаки,
//     макс. скорость, дистанция спавна роем — сохраняются в localStorage;
//   • кнопка «АТАКА» — запуск атаки с текущими значениями параметров.
//
// API (GJ.get("ENEMIES_PANEL")):
//   ENEMIES_PANEL.init(opts)   — opts: onHover(), onAttack(typeId, def, config), getStar()
//   ENEMIES_PANEL.open() / close() / toggle() / isOpen()
//   ENEMIES_PANEL.refresh()    — перерисовать карточки
//   ENEMIES_PANEL.activate(id) — запустить атаку (как клик по кнопке «АТАКА»)
//   ENEMIES_PANEL.getConfig(id) / setConfig(id, patch) — параметры типа
//   ENEMIES_PANEL.setStatus(text, tone) — статус ("ok" | "error")

const ENEMIES_PANEL = (() => {
  "use strict";

  const scriptSrc = document.currentScript && document.currentScript.src;
  const HAND_CURSOR =
    'url("' +
    new URL(scriptSrc ? "../res/cursor/hand-32.png" : "res/cursor/hand-32.png", scriptSrc || location.href).href +
    '") 11 0, pointer';

  const STORAGE_KEY = "galaxy-j.enemies-config.v1";

  const DEFAULT_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M12 3c-4.1 0-7 2.5-7 6 0 2 .9 3.5 2.4 4.5V17h9.2v-3.5C18.1 12.5 19 11 19 9c0-3.5-2.9-6-7-6z"/>' +
    '<circle cx="9.2" cy="9.3" r="1.5"/>' +
    '<circle cx="14.8" cy="9.3" r="1.5"/>' +
    '<path d="M12 11.6l-1.1 1.8h2.2z"/>' +
    '<path d="M9.6 17v4M12 17v4M14.4 17v4"/>' +
    "</svg>";

  const state = {
    open: false,
    busy: false,
    root: null,
    grid: null,
    status: null,
    summary: null,
    onHover: null,
    onAttack: null,
    getStar: null,
    unsub: null,
    configs: new Map(),
  };

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function loadSaved() {
    try {
      if (typeof localStorage === "undefined") return {};
      const raw = localStorage.getItem(STORAGE_KEY);
      const obj = raw ? JSON.parse(raw) : null;
      return obj && typeof obj === "object" ? obj : {};
    } catch (_) {
      return {};
    }
  }

  const saved = loadSaved();

  function persistSaved() {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch (_) {}
  }

  function registry() {
    const GJ = window.GJ;
    return (GJ && typeof GJ.get === "function" && GJ.get("EnemyRegistry")) || window.EnemyRegistry || null;
  }

  function ensureStyle() {
    if (document.getElementById("enemies-panel-style")) return;

    const style = document.createElement("style");
    style.id = "enemies-panel-style";
    style.textContent = `
      #enemies-overlay {
        position: fixed;
        inset: 0;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 24px;
        z-index: 168;
        background: radial-gradient(ellipse at center,
          rgba(46, 6, 10, 0.68) 0%,
          rgba(0, 0, 0, 0.94) 72%);
        font-family: "Share Tech Mono", "Courier New", monospace;
        color: #ffb0b6;
        text-shadow: 0 0 6px rgba(255, 60, 80, 0.4);
        user-select: none;
        -webkit-user-select: none;
      }
      #enemies-overlay.is-open {
        display: flex;
      }
      #enemies-overlay button:hover {
        cursor: ${HAND_CURSOR} !important;
      }

      #enemies-window {
        position: relative;
        width: min(680px, 94vw);
        max-height: calc(100vh - 48px);
        overflow-y: auto;
        padding: 26px 28px 20px;
        border-radius: 14px;
        border: 1px solid rgba(255, 86, 102, 0.65);
        background:
          repeating-linear-gradient(
            0deg,
            rgba(255, 60, 80, 0.03) 0 1px,
            transparent 1px 3px
          ),
          radial-gradient(ellipse at 50% 0%,
            rgba(255, 60, 80, 0.14) 0%,
            transparent 58%),
          linear-gradient(180deg,
            rgba(33, 4, 9, 0.97) 0%,
            rgba(10, 0, 2, 0.98) 100%);
        box-shadow:
          0 0 0 1px rgba(255, 60, 80, 0.08),
          0 0 42px -6px rgba(255, 50, 70, 0.45),
          inset 0 1px 0 rgba(255, 200, 205, 0.12),
          inset 0 0 46px rgba(255, 60, 80, 0.05);
        scrollbar-width: thin;
        scrollbar-color: rgba(255, 86, 102, 0.45) rgba(0, 0, 0, 0.3);
      }
      #enemies-window::before {
        content: "";
        position: absolute;
        inset: 8px;
        border: 1px solid rgba(255, 86, 102, 0.15);
        border-radius: 8px;
        pointer-events: none;
      }

      #enemies-close {
        position: absolute;
        top: 12px;
        right: 12px;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 1px solid rgba(255, 86, 102, 0.4);
        border-radius: 5px;
        background: rgba(0, 0, 0, 0.35);
        color: #ff9aa4;
        font-family: inherit;
        font-size: 13px;
        line-height: 1;
        cursor: pointer;
        transition: color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
      }
      #enemies-close:hover {
        color: #fff0f1;
        border-color: rgba(255, 86, 102, 0.9);
        box-shadow: 0 0 14px -3px rgba(255, 60, 80, 0.7);
      }

      .enemies-title {
        text-align: center;
        padding: 0 24px;
        font-size: 20px;
        letter-spacing: 6px;
        color: #ffc2c7;
        text-shadow: 0 0 10px rgba(255, 60, 80, 0.8), 0 0 3px rgba(255, 60, 80, 0.7);
      }
      .enemies-sub {
        text-align: center;
        margin-top: 6px;
        font-size: 10px;
        letter-spacing: 3px;
        color: rgba(255, 154, 164, 0.65);
      }
      .enemies-summary {
        margin-top: 14px;
        text-align: center;
        font-size: 10px;
        letter-spacing: 2px;
        color: rgba(255, 194, 199, 0.78);
      }

      #enemies-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
        gap: 12px;
        margin-top: 16px;
      }
      .enemies-tile {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 14px 16px;
        border: 1px solid rgba(255, 86, 102, 0.38);
        border-radius: 10px;
        background:
          repeating-linear-gradient(
            0deg,
            rgba(255, 60, 80, 0.035) 0 1px,
            transparent 1px 3px
          ),
          linear-gradient(180deg,
            rgba(38, 5, 11, 0.74) 0%,
            rgba(12, 1, 3, 0.74) 100%);
        color: #ffb8be;
        font-family: inherit;
        text-align: left;
        transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
      }
      .enemies-tile:hover {
        border-color: rgba(255, 130, 144, 0.72);
        background:
          repeating-linear-gradient(
            0deg,
            rgba(255, 60, 80, 0.04) 0 1px,
            transparent 1px 3px
          ),
          linear-gradient(180deg,
            rgba(48, 7, 13, 0.82) 0%,
            rgba(16, 2, 4, 0.82) 100%);
        box-shadow:
          0 0 0 1px rgba(255, 86, 102, 0.18),
          0 0 24px -8px rgba(255, 60, 80, 0.55);
      }

      .enemies-tile__head {
        display: flex;
        align-items: center;
        gap: 14px;
        padding-right: 40px;
        min-height: 42px;
      }
      .enemies-tile__icon {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 42px;
        height: 42px;
        filter: drop-shadow(0 0 6px rgba(255, 60, 80, 0.5));
      }
      .enemies-tile__icon svg {
        width: 100%;
        height: 100%;
        display: block;
        fill: none;
        stroke: #ff8e97;
        stroke-width: 1.6;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .enemies-tile:hover .enemies-tile__icon svg {
        stroke: #ffd9dd;
      }

      .enemies-tile__body {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
        flex: 1 1 auto;
      }
      .enemies-tile__title {
        font-size: 12px;
        letter-spacing: 1.8px;
        line-height: 1.3;
        text-transform: uppercase;
      }
      .enemies-tile__desc {
        font-size: 9px;
        line-height: 1.4;
        letter-spacing: 0.6px;
        color: rgba(255, 176, 182, 0.6);
        text-transform: uppercase;
      }
      .enemies-tile__meta {
        font-size: 9px;
        line-height: 1.4;
        letter-spacing: 0.8px;
        color: rgba(255, 200, 205, 0.72);
      }

      .enemies-tile__count {
        position: absolute;
        top: 6px;
        right: 6px;
        padding: 1px 6px;
        border: 1px solid rgba(255, 86, 102, 0.5);
        border-radius: 4px;
        background: rgba(0, 0, 0, 0.4);
        color: #ffb0b6;
        font-size: 9px;
        letter-spacing: 1px;
        line-height: 1.4;
      }

      .enemies-config {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
        gap: 8px 12px;
      }
      .enemies-config__row {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .enemies-config__label {
        font-size: 8px;
        letter-spacing: 1.4px;
        line-height: 1.3;
        color: rgba(255, 176, 182, 0.66);
        text-transform: uppercase;
      }
      .enemies-config__field {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        padding: 4px 8px;
        border: 1px solid rgba(255, 86, 102, 0.35);
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.35);
        transition: border-color 0.18s ease, box-shadow 0.18s ease;
      }
      .enemies-config__field:focus-within {
        border-color: rgba(255, 130, 144, 0.9);
        box-shadow: 0 0 12px -4px rgba(255, 60, 80, 0.65);
      }
      .enemies-config__input {
        flex: 1 1 auto;
        width: 100%;
        min-width: 0;
        padding: 0;
        border: 0;
        outline: none;
        background: transparent;
        color: #ffe3e5;
        font-family: inherit;
        font-size: 12px;
        letter-spacing: 1px;
        line-height: 1.4;
        text-align: right;
        user-select: text;
        -webkit-user-select: text;
      }
      .enemies-config__input::-webkit-outer-spin-button,
      .enemies-config__input::-webkit-inner-spin-button {
        opacity: 0.55;
      }
      .enemies-config__unit {
        flex: 0 0 auto;
        font-size: 9px;
        letter-spacing: 0.6px;
        color: rgba(255, 176, 182, 0.55);
      }

      .enemies-tile__attack {
        display: block;
        width: 100%;
        padding: 9px 12px;
        border: 1px solid rgba(255, 86, 102, 0.55);
        border-radius: 8px;
        background:
          repeating-linear-gradient(
            0deg,
            rgba(255, 60, 80, 0.05) 0 1px,
            transparent 1px 3px
          ),
          linear-gradient(180deg,
            rgba(70, 10, 19, 0.86) 0%,
            rgba(26, 3, 7, 0.9) 100%);
        color: #ffc2c7;
        font-family: inherit;
        font-size: 11px;
        letter-spacing: 4px;
        text-transform: uppercase;
        cursor: pointer;
        transition: border-color 0.18s ease, box-shadow 0.18s ease, color 0.18s ease, transform 0.1s ease, background 0.18s ease;
      }
      .enemies-tile__attack:hover,
      .enemies-tile__attack:focus-visible {
        border-color: rgba(255, 140, 152, 0.95);
        color: #fff0f1;
        background:
          repeating-linear-gradient(
            0deg,
            rgba(255, 60, 80, 0.06) 0 1px,
            transparent 1px 3px
          ),
          linear-gradient(180deg,
            rgba(96, 15, 26, 0.9) 0%,
            rgba(40, 5, 10, 0.92) 100%);
        box-shadow:
          0 0 0 1px rgba(255, 86, 102, 0.25),
          0 0 24px -6px rgba(255, 60, 80, 0.8),
          inset 0 0 20px rgba(255, 60, 80, 0.1);
      }
      .enemies-tile__attack:focus-visible {
        outline: 1px solid #fff0f1;
        outline-offset: 2px;
      }
      .enemies-tile__attack:active {
        transform: translateY(1px);
      }
      .enemies-tile__attack:disabled {
        opacity: 0.55;
        cursor: wait;
        transform: none;
      }

      .enemies-empty {
        grid-column: 1 / -1;
        padding: 26px 10px;
        text-align: center;
        font-size: 10px;
        letter-spacing: 1.6px;
        color: rgba(255, 176, 182, 0.55);
      }

      .enemies-status {
        min-height: 18px;
        margin-top: 14px;
        text-align: center;
        font-size: 11px;
        letter-spacing: 2px;
        color: rgba(255, 154, 164, 0.62);
      }
      .enemies-status.ok {
        color: #ffd0d4;
        text-shadow: 0 0 8px rgba(255, 80, 100, 0.75);
      }
      .enemies-status.error {
        color: #ff8a8a;
        text-shadow: 0 0 8px rgba(255, 60, 60, 0.7);
      }

      .enemies-hint {
        margin-top: 8px;
        text-align: center;
        font-size: 9px;
        letter-spacing: 2.4px;
        color: rgba(255, 154, 164, 0.42);
      }

      @media (max-width: 640px) {
        #enemies-grid { grid-template-columns: 1fr; }
        .enemies-config { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureDOM() {
    if (state.root || typeof document === "undefined" || !document.body) return;
    ensureStyle();

    const root = document.createElement("div");
    root.id = "enemies-overlay";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Панель врагов");
    root.innerHTML = `
      <div id="enemies-window">
        <button type="button" id="enemies-close" aria-label="Закрыть">&#10005;</button>
        <div class="enemies-title">ВРАГИ</div>
        <div class="enemies-sub">АТАКА ЭСКАДРИЛЬИ · ВЫБОР ПРОТИВНИКА</div>
        <div class="enemies-summary" id="enemies-summary"></div>
        <div id="enemies-grid"></div>
        <div class="enemies-status" id="enemies-status"></div>
        <div class="enemies-hint">ESC / КЛИК ВНЕ ОКНА — ЗАКРЫТЬ</div>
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

    const closeBtn = root.querySelector("#enemies-close");
    if (closeBtn) closeBtn.addEventListener("click", close);

    const grid = root.querySelector("#enemies-grid");
    if (grid) {
      grid.addEventListener("click", (e) => {
        const btn = e.target && e.target.closest ? e.target.closest(".enemies-tile__attack") : null;
        if (!btn || !grid.contains(btn)) return;
        const tile = btn.closest(".enemies-tile");
        if (tile) activate(tile.dataset.enemyId);
      });
      grid.addEventListener("input", (e) => {
        const inp = e.target;
        if (inp && inp.classList && inp.classList.contains("enemies-config__input")) {
          onConfigInput(inp, false);
        }
      });
      grid.addEventListener("change", (e) => {
        const inp = e.target;
        if (inp && inp.classList && inp.classList.contains("enemies-config__input")) {
          onConfigInput(inp, true);
        }
      });
    }

    state.root = root;
    state.grid = grid;
    state.status = root.querySelector("#enemies-status");
    state.summary = root.querySelector("#enemies-summary");
    document.body.appendChild(root);

    render();
  }

  function getStarInfo() {
    let star = null;
    if (typeof state.getStar === "function") {
      try {
        star = state.getStar();
      } catch (err) {
        console.warn("[ENEMIES_PANEL] getStar:", err);
      }
    }
    const danger = star && typeof star.danger === "number"
      ? Math.max(0, Math.min(1, star.danger))
      : 0;
    const name = star && star.name ? String(star.name) : "—";
    return { star, danger, name };
  }

  // --------------------------------------------------- параметры типов врагов
  function getConfig(def) {
    const id = String(def.id);
    let cfg = state.configs.get(id);
    if (cfg) return cfg;

    cfg = {};
    const row = saved[id] && typeof saved[id] === "object" ? saved[id] : {};
    for (const p of (def.config || [])) {
      const raw = row[p.key];
      const n = (raw === undefined || raw === null || raw === "") ? NaN : Number(raw);
      cfg[p.key] = clamp(Number.isFinite(n) ? n : p.value, p.min, p.max);
    }
    state.configs.set(id, cfg);
    return cfg;
  }

  function saveConfig(def, cfg) {
    saved[String(def.id)] = Object.assign({}, cfg);
    persistSaved();
  }

  function getDef(id) {
    const reg = registry();
    return reg ? reg.get(id) : null;
  }

  function getConfigById(id) {
    const def = getDef(id);
    return def ? Object.assign({}, getConfig(def)) : null;
  }

  function setConfigById(id, patch) {
    const def = getDef(id);
    if (!def || !patch || typeof patch !== "object") return null;
    const cfg = getConfig(def);
    for (const p of (def.config || [])) {
      if (!Object.prototype.hasOwnProperty.call(patch, p.key)) continue;
      const n = Number(patch[p.key]);
      if (!Number.isFinite(n)) continue;
      const v = clamp(n, p.min, p.max);
      cfg[p.key] = p.step >= 1 ? Math.round(v) : v;
    }
    saveConfig(def, cfg);
    if (state.grid) {
      const tile = state.grid.querySelector(`.enemies-tile[data-enemy-id="${def.id}"]`);
      if (tile) {
        for (const inp of tile.querySelectorAll(".enemies-config__input")) {
          const key = inp.dataset.configKey;
          if (Object.prototype.hasOwnProperty.call(cfg, key)) inp.value = String(cfg[key]);
        }
        refreshTile(def, tile, cfg);
      }
    }
    return Object.assign({}, cfg);
  }

  function onConfigInput(input, commit) {
    const tile = input.closest ? input.closest(".enemies-tile") : null;
    const id = tile ? tile.dataset.enemyId : null;
    const def = id ? getDef(id) : null;
    if (!def) return;
    const key = input.dataset.configKey;
    const spec = (def.config || []).find((p) => p.key === key);
    if (!spec) return;

    const cfg = getConfig(def);
    const raw = String(input.value || "").trim().replace(",", ".");
    const n = raw === "" ? NaN : Number(raw);
    if (!Number.isFinite(n)) {
      if (commit) input.value = String(cfg[key]);
      return;
    }

    if (!commit && (n < spec.min || n > spec.max)) {
      // Пользователь ещё печатает (промежуточное значение вне диапазона).
      return;
    }

    const v = clamp(n, spec.min, spec.max);
    cfg[key] = spec.step >= 1 ? Math.round(v) : v;
    saveConfig(def, cfg);
    refreshTile(def, tile, cfg);
    if (commit) input.value = String(cfg[key]);
  }

  function formatMeta(def) {
    return `HP ${def.stats.hp} · СКОР ${def.stats.score} · ${def.stats.credits} CR`;
  }

  function refreshTile(def, tile, cfg) {
    const reg = registry();
    const info = getStarInfo();
    const count = reg ? reg.computeCount(def.id, info.star, cfg) : def.spawn.minCount;
    const badge = tile.querySelector(".enemies-tile__count");
    if (badge) badge.textContent = `×${count}`;
    const meta = tile.querySelector(".enemies-tile__meta");
    if (meta) meta.textContent = formatMeta(def);
  }

  function makeTile(def, star) {
    const reg = registry();
    const cfg = getConfig(def);
    const count = reg ? reg.computeCount(def.id, star, cfg) : def.spawn.minCount;

    const card = document.createElement("div");
    card.className = "enemies-tile";
    card.dataset.enemyId = def.id;

    const head = document.createElement("div");
    head.className = "enemies-tile__head";

    const icon = document.createElement("span");
    icon.className = "enemies-tile__icon";
    icon.innerHTML = (typeof def.icon === "string" && def.icon) ? def.icon : DEFAULT_ICON;
    head.appendChild(icon);

    const body = document.createElement("span");
    body.className = "enemies-tile__body";

    const title = document.createElement("span");
    title.className = "enemies-tile__title";
    title.textContent = def.title || def.id;
    body.appendChild(title);

    if (def.desc) {
      const desc = document.createElement("span");
      desc.className = "enemies-tile__desc";
      desc.textContent = def.desc;
      body.appendChild(desc);
    }

    const meta = document.createElement("span");
    meta.className = "enemies-tile__meta";
    meta.textContent = formatMeta(def);
    body.appendChild(meta);

    head.appendChild(body);
    card.appendChild(head);

    const badge = document.createElement("span");
    badge.className = "enemies-tile__count";
    badge.textContent = `×${count}`;
    badge.title = "Размер эскадрильи при текущей опасности системы";
    card.appendChild(badge);

    const params = Array.isArray(def.config) ? def.config : [];
    if (params.length) {
      const form = document.createElement("div");
      form.className = "enemies-config";
      for (const p of params) {
        const row = document.createElement("label");
        row.className = "enemies-config__row";
        if (p.hint) row.title = p.hint;

        const lab = document.createElement("span");
        lab.className = "enemies-config__label";
        lab.textContent = p.label || p.key;
        row.appendChild(lab);

        const field = document.createElement("span");
        field.className = "enemies-config__field";

        const input = document.createElement("input");
        input.type = "number";
        input.className = "enemies-config__input";
        input.dataset.configKey = p.key;
        input.min = String(p.min);
        input.max = String(p.max);
        input.step = String(p.step > 0 ? p.step : 1);
        input.value = String(cfg[p.key]);
        input.setAttribute("inputmode", "decimal");
        input.autocomplete = "off";
        input.spellcheck = false;
        if (p.hint) input.title = p.hint;
        field.appendChild(input);

        if (p.unit) {
          const unit = document.createElement("span");
          unit.className = "enemies-config__unit";
          unit.textContent = p.unit;
          field.appendChild(unit);
        }
        row.appendChild(field);
        form.appendChild(row);
      }
      card.appendChild(form);
    }

    const attack = document.createElement("button");
    attack.type = "button";
    attack.className = "enemies-tile__attack";
    attack.dataset.enemyId = def.id;
    attack.textContent = "АТАКА";
    card.appendChild(attack);

    return card;
  }

  function render() {
    if (!state.grid) return;
    const reg = registry();
    const info = getStarInfo();

    if (state.summary) {
      const pct = Math.round(info.danger * 100);
      state.summary.textContent = `СИСТЕМА: ${info.name} · ОПАСНОСТЬ: ${pct}%`;
    }

    state.grid.textContent = "";
    const list = reg ? reg.list() : [];

    if (!list.length) {
      const empty = document.createElement("div");
      empty.className = "enemies-empty";
      empty.textContent = "ТИПЫ ВРАГОВ НЕ ЗАРЕГИСТРИРОВАНЫ";
      state.grid.appendChild(empty);
    } else {
      for (const def of list) {
        state.grid.appendChild(makeTile(def, info.star));
      }
    }
    updateBusy();
  }

  function updateBusy() {
    if (state.root) state.root.classList.toggle("is-busy", state.busy);
    if (state.grid) {
      const controls = state.grid.querySelectorAll("button, input");
      for (const c of controls) c.disabled = state.busy;
    }
  }

  function setStatus(text, tone) {
    if (!state.status) return;
    state.status.textContent = text || "";
    state.status.className = tone ? "enemies-status " + tone : "enemies-status";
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

  function refresh() {
    render();
    return api;
  }

  async function activate(id) {
    const reg = registry();
    const def = reg ? reg.get(id) : null;
    if (!def || state.busy) return false;

    const cfg = getConfig(def);

    state.busy = true;
    updateBusy();
    setStatus("ЗАПУСК АТАКИ…", "");

    let result = null;
    try {
      if (typeof state.onAttack === "function") {
        result = await state.onAttack(def.id, def, Object.assign({}, cfg));
      } else {
        result = { ok: false, error: "АТАКА НЕ НАСТРОЕНА" };
      }
    } catch (err) {
      console.error("[ENEMIES_PANEL] onAttack:", err);
      result = { ok: false, error: "ОШИБКА ЗАПУСКА АТАКИ" };
    }

    state.busy = false;
    updateBusy();

    if (result && result.ok) {
      setStatus(`АТАКА: ${def.title} · ${result.count || 0} КОРАБЛ.`, "ok");
      close();
      return true;
    }

    setStatus((result && result.error) || "НЕ УДАЛОСЬ ЗАПУСТИТЬ АТАКУ", "error");
    return false;
  }

  function init(opts = {}) {
    if (opts && typeof opts.onHover === "function") state.onHover = opts.onHover;
    if (opts && typeof opts.onAttack === "function") state.onAttack = opts.onAttack;
    if (opts && typeof opts.getStar === "function") state.getStar = opts.getStar;
    ensureDOM();

    const reg = registry();
    if (reg && typeof reg.onChange === "function" && !state.unsub) {
      state.unsub = reg.onChange(() => {
        state.configs.clear();
        if (state.open) render();
      });
    }
    return api;
  }

  const api = {
    init,
    open,
    close,
    toggle,
    isOpen,
    refresh,
    activate,
    setStatus,
    getConfig: getConfigById,
    setConfig: setConfigById,
  };

  return api;
})();

if (typeof window !== "undefined") {
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("ENEMIES_PANEL", ENEMIES_PANEL);
  } else {
    window.ENEMIES_PANEL = ENEMIES_PANEL;
  }
}
