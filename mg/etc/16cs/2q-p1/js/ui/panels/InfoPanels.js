/* ═══════════════════════════════════════════════════════════════
   ПОДСКАЗКИ, СТРОКА УПРАВЛЕНИЯ И ЖУРНАЛ
   Список дел рейса и найденные зацепки к коду — всегда справа.
   Внизу — что сейчас делают клавиши. Сверху — короткие новости
   борта: «зацепка найдена», «щиты −12%», «скафандр надет».
   ═══════════════════════════════════════════════════════════════ */
IKAR.HintsPanel = class HintsPanel extends IKAR.HUDPanel {
  constructor(game) {
    super('hints-panel');
    this.objEl = document.getElementById('objectives-list');
    this.clueEl = document.getElementById('clues-list');
    document.getElementById('hints-head').addEventListener('click', () => this.el.classList.toggle('folded'));
    game.bus.on('objectives', () => this.renderObjectives(game));
    game.bus.on('clue', () => this.renderClues(game));
    game.bus.on('code:unlock', () => this.renderClues(game));
    this.renderObjectives(game); this.renderClues(game);
  }
  renderObjectives(game) {
    this.objEl.innerHTML = '';
    for (const o of game.mission.objectives) {
      const li = document.createElement('li');
      li.textContent = o.text; if (o.done) li.classList.add('done');
      this.objEl.appendChild(li);
    }
  }
  renderClues(game) {
    this.clueEl.innerHTML = '';
    game.puzzle.clues.forEach((text, i) => {
      const li = document.createElement('li');
      if (game.flags.cluesFound[i]) li.textContent = text;
      else { li.textContent = '??? — осмотрите корабль'; li.classList.add('unknown'); }
      this.clueEl.appendChild(li);
    });
  }
};

IKAR.ContextBar = class ContextBar extends IKAR.HUDPanel {
  constructor(game) {
    super('context-bar');
    this.hint = document.getElementById('context-hint');
    this.game = game;
  }
  update(dt, game) {
    const lockNote = game.input.coarse ? 'ДЖОЙСТИК — идти · ПРАВАЯ ЗОНА — обзор · [E] — действие'
      : (game.input.locked ? 'МЫШЬ — обзор' : 'МЫШЬ — обзор (зажмите ЛКМ)');
    if (game.state === 'flight')
      this.text(this.hint, 'W/S — тяга/тормоз · A/D — курс · ↑/↓ — тангаж · Q/E — крен · E (коротко) — встать · ␣ — стоп · КОЛЕСО — камера');
    else if (game.state === 'walk')
      this.text(this.hint, `WASD / ЦЫФВ — идти · SHIFT — бег · E — взаимодействовать · ${lockNote} · КОЛЕСО — камера · ESC — пауза`);
    else this.text(this.hint, '');
  }
};

IKAR.ToastFeed = class ToastFeed extends IKAR.HUDPanel {
  constructor(game) {
    super('toast-feed');
    this.items = [];
    game.bus.on('toast', t => this.push(t.text, t.type));
  }
  push(text, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = (type === 'success' ? '✓ ' : type === 'warn' ? '⚠ ' : type === 'danger' ? '✖ ' : '▮ ') + text;
    this.el.appendChild(el);
    this.items.push({ el, die: performance.now() + 4200 });
    if (this.items.length > 4) this._kill(this.items[0]);
  }
  _kill(it) {
    it.el.classList.add('out');
    setTimeout(() => it.el.remove(), 320);
    this.items = this.items.filter(x => x !== it);
  }
  clear() { for (const it of [...this.items]) { it.el.remove(); } this.items = []; }
  update() {
    const now = performance.now();
    for (const it of [...this.items]) if (now > it.die) this._kill(it);
  }
};