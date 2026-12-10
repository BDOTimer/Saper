/* ═══════════════════════════════════════════════════════════════
   БОРТОВОЙ ЖУРНАЛ РЕКОРДОВ
   Корабль помнит ваш лучший рейс на каждой сложности. Вернётесь
   завтра — меню гордо покажет, за сколько вы когда-то посадили борт.
   ═══════════════════════════════════════════════════════════════ */
IKAR.SaveSystem = class SaveSystem {
  constructor() { this.key = 'ikar7-best-v1'; this.data = this._load(); }

  _load() { try { return JSON.parse(localStorage.getItem(this.key)) || {}; } catch (_) { return {}; } }

  best(diff) { return this.data[diff] || null; }

  /** Записать посадку. Вернёт true, если это новый рекорд сложности. */
  saveBest(diff, stats) {
    const prev = this.data[diff];
    const record = !prev || stats.time < prev.time;
    if (record) {
      this.data[diff] = { time: stats.time, rank: stats.rank };
      try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (_) {}
    }
    return record;
  }
};