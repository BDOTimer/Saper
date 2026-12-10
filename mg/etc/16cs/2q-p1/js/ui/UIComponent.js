/* ═══════════════════════════════════════════════════════════════
   КИРПИЧИКИ ИНТЕРФЕЙСА
   Общие привычки всех приборов и экранов: находить свои элементы,
   показываться и прятаться, обновлять цифры без лишней суеты.
   HUDPanel — постоянный прибор на HUD. Screen — большой экран
   поверх игры (меню, замок, пауза, финал).
   ═══════════════════════════════════════════════════════════════ */
IKAR.UIComponent = class UIComponent {
  constructor(id) { this.el = document.getElementById(id); this._cache = new Map(); }
  $(sel) { return this.el.querySelector(sel); }
  show() { this.el.classList.remove('hidden'); }
  hide() { this.el.classList.add('hidden'); }
  /** Пишем значение только когда оно изменилось — приборы не «дрожат». */
  text(el, value) {
    if (typeof el === 'string') el = document.getElementById(el);
    if (!el) return;
    if (this._cache.get(el) !== value) { this._cache.set(el, value); el.textContent = value; }
  }
};

/** Постоянный прибор: обновляется каждый кадр, пока вы играете. */
IKAR.HUDPanel = class HUDPanel extends IKAR.UIComponent {
  update() {}
};

/** Большой экран поверх игры: открывается, живёт, закрывается. */
IKAR.Screen = class IKAR_Screen extends IKAR.UIComponent {
  open() { this.show(); }
  close() { this.hide(); }
  update() {}
};
IKAR.Screen = IKAR_Screen;