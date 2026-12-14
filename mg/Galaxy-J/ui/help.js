// help.js — оверлей со справкой по управлению.
// API:
//   HELP.init()      — подготовить DOM
//   HELP.toggle()    — открыть/закрыть
//   HELP.isOpen()    — открыта ли справка
//   HELP.close()     — принудительно закрыть
//
// Данные о клавишах лежат в KEYMAP ниже — правьте только её,
// вёрстка подстроится сама.

const HELP = (() => {
  // --- Содержимое справки ---
  // Каждая группа: { title, rows: [[keys, description], ...] }
  const KEYMAP = [
    {
      title: "НАВИГАЦИЯ",
      rows: [
        ["W / S", "Тангаж — нос вверх / вниз"],
        ["A / D", "Крен — влево / вправо"],
        ["⬅️➡️", "Рыскание — поворот влево / вправо"],
        ["⬆️", "Тяга — разгон вперёд"],
        ["⬇️", "Тормоз — сброс скорости"],
        ["J", "Ускорение хода ×20 (вперёд/назад) — вкл / выкл"],
      ],
    },
    {
      title: "БОЙ",
      rows: [
        ["SPACE", "Огонь из лазеров"],
        ["ENTER", "Подтверждение / рестарт после смерти"],
      ],
    },
    {
      title: "КАРТА ГАЛАКТИКИ",
      rows: [
        ["M", "Открыть / закрыть карту"],
        ["↑ ↓ ← →", "Двигать выбор звезды"],
        ["ENTER", "Прыжок к выбранной звезде"],
      ],
    },
    {
      title: "СТАНЦИЯ",
      rows: [
        ["T", "Териминал::Торговля(в доке)"],
        ["O", "Отстыковаться от станции"],
      ],
    },
    {
      title: "ПРОЧЕЕ",
      rows: [
        ["G", "Посмотреть Грузовой Отсек(вне дока)"],
        ["F4", "Оверлей: дистанция и голубой маркер станции"],
        ["F5", "Панель заправки шатла"],
        ["F1", "Эта справка"],
        ["ESC", "Закрыть справку / карту / оверлей"],
      ],
    },
  ];

  // --- Состояние ---
  const state = {
    open: false,
    root: null,
    scroll: null,
  };

  function ensureStyle() {
    if (document.getElementById("help-overlay-style")) return;

    const style = document.createElement("style");
    style.id = "help-overlay-style";
    style.textContent = `
      #help-paper {
        scrollbar-width: none;
        -ms-overflow-style: none;
      }
      #help-paper::-webkit-scrollbar {
        width: 0;
        height: 0;
      }
      #help-scroll-track {
        position: absolute;
        top: 24px;
        bottom: 24px;
        right: 16px;
        width: 8px;
        display: none;
        pointer-events: none;
        border: 1px solid rgba(51, 255, 136, 0.28);
        border-radius: 4px;
        background: linear-gradient(180deg,
          rgba(0, 40, 20, 0.35) 0%,
          rgba(0, 20, 10, 0.65) 100%);
        box-shadow:
          inset 0 0 8px rgba(0, 255, 136, 0.12),
          0 0 6px rgba(0, 255, 136, 0.08);
      }
      #help-scroll-thumb {
        position: absolute;
        left: 0;
        right: 0;
        top: 0;
        height: 40px;
        border-radius: 3px;
        background: linear-gradient(180deg,
          #a8ffd0 0%,
          #33ff88 38%,
          #00aa55 100%);
        box-shadow:
          0 0 10px rgba(0, 255, 136, 0.9),
          0 0 4px rgba(168, 255, 208, 0.9);
        will-change: transform;
      }
      #help-scroll-track::before,
      #help-scroll-track::after {
        content: "";
        position: absolute;
        left: -2px;
        right: -2px;
        height: 1px;
        background: rgba(51, 255, 136, 0.35);
      }
      #help-scroll-track::before { top: -5px; }
      #help-scroll-track::after { bottom: -5px; }
    `;
    document.head.appendChild(style);
  }

  // --- DOM ---
  function ensureDOM() {
    if (state.root) return;

    ensureStyle();

    // затемняющий фон + центрирование
    const root = document.createElement("div");
    root.id = "help-overlay";
    root.style.cssText = `
      position: fixed; inset: 0;
      display: none;
      align-items: center; justify-content: center;
      background: radial-gradient(ellipse at center,
                  rgba(0, 40, 20, 0.55) 0%,
                  rgba(0, 0, 0, 0.92) 70%);
      z-index: 100;
      font-family: "Courier New", monospace;
      color: #33ff88;
      user-select: none;
    `;

    // «бумага» — панель со справкой
    const paper = document.createElement("div");
    paper.id = "help-paper";
    paper.style.cssText = `
      position: relative;
      padding: 44px 64px 40px 64px;
      min-width: 480px;
      max-width: 92vmin;
      max-height: 88vmin;
      overflow: auto;

      background:
        linear-gradient(180deg,
          rgba(4, 26, 14, 0.96) 0%,
          rgba(2, 12, 8, 0.98) 100%);
      border: 1px solid #33ff88;
      box-shadow:
        0 0 0 1px rgba(51, 255, 136, 0.25),
        0 0 28px rgba(0, 255, 136, 0.35),
        inset 0 0 60px rgba(0, 255, 136, 0.08);
      border-radius: 4px;
    `;

    // внутренние «уголки» — как в терминалах
    const corners = document.createElement("div");
    corners.style.cssText = `
      position: absolute; inset: 8px; pointer-events: none;
      border: 1px solid rgba(51, 255, 136, 0.18);
      border-radius: 2px;
    `;
    paper.appendChild(corners);

    // заголовок
    const title = document.createElement("div");
    title.textContent = "GALAXY-J: ПУЛЬТ УПРАВЛЕНИЯ";
    title.style.cssText = `
      text-align: center;
      font-size: 20px;
      letter-spacing: 6px;
      margin-bottom: 4px;
      color: #a8ffd0;
      text-shadow: 0 0 10px #00ff88, 0 0 3px #00ff88;
    `;
    paper.appendChild(title);

    // подзаголовок
    const sub = document.createElement("div");
    sub.textContent = "─ справочник пилота ─";
    sub.style.cssText = `
      text-align: center;
      font-size: 11px;
      letter-spacing: 3px;
      opacity: 0.55;
      margin-bottom: 28px;
    `;
    paper.appendChild(sub);

    // контент — группы
    for (const group of KEYMAP) {
      const h = document.createElement("div");
      h.textContent = group.title;
      h.style.cssText = `
        font-size: 12px;
        letter-spacing: 4px;
        color: #7dffb0;
        margin: 18px 0 8px 0;
        padding-bottom: 4px;
        border-bottom: 1px dashed rgba(51, 255, 136, 0.35);
      `;
      paper.appendChild(h);

      for (const [keys, desc] of group.rows) {
        const row = document.createElement("div");
        row.style.cssText = `
          display: grid;
          grid-template-columns: 120px 1fr;
          align-items: baseline;
          gap: 14px;
          padding: 4px 0;
          font-size: 13px;
          line-height: 1.5;
        `;

        const k = document.createElement("div");
        k.textContent = keys;
        k.style.cssText = `
          color: #ffff88;
          letter-spacing: 2px;
          text-shadow: 0 0 8px #ffcc33;
          font-weight: bold;
          white-space: nowrap;
        `;

        const d = document.createElement("div");
        d.textContent = desc;
        d.style.cssText = `
          color: #bfffd6;
          opacity: 0.9;
        `;

        row.appendChild(k);
        row.appendChild(d);
        paper.appendChild(row);
      }
    }

    // нижняя подсказка
    const hint = document.createElement("div");
    hint.textContent = "F1 или ESC — закрыть";
    hint.style.cssText = `
      text-align: center;
      font-size: 11px;
      letter-spacing: 3px;
      margin-top: 30px;
      opacity: 0.55;
    `;
    paper.appendChild(hint);

    const frame = document.createElement("div");
    frame.style.cssText = `
      position: relative;
      display: flex;
      max-width: 92vmin;
      max-height: 88vmin;
    `;

    const track = document.createElement("div");
    track.id = "help-scroll-track";

    const thumb = document.createElement("div");
    thumb.id = "help-scroll-thumb";
    track.appendChild(thumb);

    frame.appendChild(paper);
    frame.appendChild(track);
    root.appendChild(frame);
    document.body.appendChild(root);

    state.scroll = { paper, track, thumb };
    paper.addEventListener("scroll", updateScrollIndicator, { passive: true });

    if (typeof ResizeObserver !== "undefined") {
      state.scroll.observer = new ResizeObserver(updateScrollIndicator);
      state.scroll.observer.observe(paper);
    }

    state.root = root;
  }

  function updateScrollIndicator() {
    if (!state.scroll) return;

    const { paper, track, thumb } = state.scroll;
    const maxScroll = paper.scrollHeight - paper.clientHeight;

    if (maxScroll <= 1) {
      track.style.display = "none";
      return;
    }

    track.style.display = "block";

    const trackHeight = track.clientHeight;
    const thumbHeight = Math.max(
      24,
      Math.round(trackHeight * (paper.clientHeight / paper.scrollHeight))
    );
    const maxThumbTop = Math.max(0, trackHeight - thumbHeight);
    const thumbTop = maxScroll > 0
      ? (paper.scrollTop / maxScroll) * maxThumbTop
      : 0;

    thumb.style.height = `${thumbHeight}px`;
    thumb.style.transform = `translateY(${Math.round(thumbTop)}px)`;
  }

  // --- Переключение ---
  function setOpen(v) {

    if (window.GJ && window.GJ.Audio) {
      window.GJ.Audio.play(v ? "winopen2" : "winclose2");
    } else if (typeof SNDS !== "undefined") {
      (v ? SNDS.winopen2 : SNDS.winclose2)?.play?.();
    }

    ensureDOM();
    state.open = v;
    state.root.style.display = v ? "flex" : "none";

    if (v) {
      requestAnimationFrame(updateScrollIndicator);
    }
  }
  const toggle = () =>   setOpen(!state.open);
  const close  = () => { setOpen(false); }
  const isOpen = () =>   state.open;

  return {
    init() {
      ensureDOM();
    },
    toggle,
    close,
    isOpen,
  };
})();

const elHint = document.getElementById("hint");
if (elHint) {
    elHint.addEventListener("click", (e) => {
        e.preventDefault ();
        e.stopPropagation();
        HELP.toggle();
    });
}

//export default HELP;

if (window.GJ) window.GJ.export("HELP", HELP);