import { LEVEL_CLEAR_STEP } from '../config.js';

const $ = id => document.getElementById(id);

export class Hud {
  constructor() {
    this.players = [0, 1].map(i => ({
      root: $('p' + i),
      keys: $('pkeys' + i),
      score: $('hScore' + i),
      best: $('hBest' + i),
      level: $('hLevel' + i),
      fill: $('lvlFill' + i),
      disp: 0,
      cache: {}
    }));
  }

  configure(mode, depth) {
    document.body.classList.toggle('duo', mode === 'duo');
    const [p0, p1] = this.players;
    p0.root.classList.remove('hidden');
    p1.root.classList.toggle('hidden', mode !== 'duo');

    p0.keys.textContent = mode === 'single'
      ? 'A/D · W/Space · ↑ · ↓ · S'
      : depth > 1 ? 'A/D · W/Space · Q/E · LShift · S' : 'A/D · W · Space · S';
    p1.keys.textContent = depth > 1
      ? '← → · ↑/Enter · RShift · RCtrl · ↓'
      : '← → · ↑ · Enter · ↓';

    for (const p of this.players) {
      p.disp = 0;
      p.cache = {};
    }
  }

  update(dt, sessions) {
    for (let i = 0; i < sessions.length && i < 2; i++) {
      const s = sessions[i], p = this.players[i];
      p.disp += (s.score - p.disp) * Math.min(1, dt * 8);
      this._set(p, 'score', String(Math.round(p.disp)));
      this._set(p, 'best', String(s.best));
      this._set(p, 'level', String(s.level));
      const fill = ((s.cleared % LEVEL_CLEAR_STEP) / LEVEL_CLEAR_STEP * 100).toFixed(1) + '%';
      if (p.cache.fill !== fill) {
        p.cache.fill = fill;
        p.fill.style.width = fill;
      }
    }
  }

  _set(p, key, value) {
    if (p.cache[key] === value) return;
    p.cache[key] = value;
    p[key].textContent = value;
  }
}
