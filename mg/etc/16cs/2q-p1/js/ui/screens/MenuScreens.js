/* ═══════════════════════════════════════════════════════════════
   БОЛЬШИЕ ЭКРАНЫ РЕЙСА
   Загрузка оболочки (можно пропустить любой клавишей), меню смены
   с выбором сложности и рекордом, пауза с передышкой, финал с
   рангом и статистикой. Победа светится зелёным, поражение — красным,
   и оба честно рассказывают, что случилось.
   ═══════════════════════════════════════════════════════════════ */
IKAR.BootScreen = class BootScreen extends IKAR.Screen {
  constructor(game) {
    super('boot-screen');
    this.lines = ['ИКАР-7 · БОРТОВАЯ ОБОЛОЧКА v2.4', 'КАЛИБРОВКА ОБОЛОЧКИ…', 'РЕАКТОР: АКТИВЕН · O2: НОМИНАЛ', 'ЗАГРУЗКА ИНТЕРФЕЙСА… OK'];
    this.pre = document.getElementById('boot-lines');
    this.t = 0; this.shown = 0;
    const skip = () => { if (game.state === 'boot') game.toMenu(); };
    game.bus.on('any-key', skip);
    this.el.addEventListener('click', skip);
  }
  open() { super.open(); this.t = 0; this.shown = 0; this.pre.textContent = ''; }
  update(dt, game) {
    this.t += dt;
    const want = Math.min(this.lines.length, Math.floor(this.t / 0.45) + 1);
    if (want !== this.shown) { this.shown = want; this.pre.textContent = this.lines.slice(0, want).join('\n') + ' ▮'; }
    if (this.t > 2.4) game.toMenu();
  }
};

IKAR.MenuScreen = class MenuScreen extends IKAR.Screen {
  constructor(game) {
    super('menu-screen');
    this.diff = 'pilot';
    this.best = document.getElementById('best-line');
    for (const card of this.el.querySelectorAll('.diff-card')) {
      card.addEventListener('click', () => {
        this.diff = card.dataset.diff;
        this.el.querySelectorAll('.diff-card').forEach(c => c.classList.toggle('selected', c === card));
        game.audio.ensure(); game.audio.uiTick(); this.refreshBest(game);
      });
      card.addEventListener('mouseenter', () => game.audio.uiHover());
    }
    document.getElementById('start-btn').addEventListener('click', () => game.startRun(this.diff));
  }
  open(game) { super.open(); this.refreshBest(game); }
  refreshBest(game) {
    const b = game.save.best(this.diff);
    this.best.textContent = b ? `ЛУЧШИЙ РЕЙС (${IKAR.Config.DIFFICULTIES[this.diff].label}): ${game.fmtTime(b.time)} · ${b.rank}` : 'РЕКОРДОВ ПОКА НЕТ — станьте первым.';
  }
};

IKAR.PauseScreen = class PauseScreen extends IKAR.Screen {
  constructor(game) {
    super('pause-screen');
    document.getElementById('resume-btn').addEventListener('click', () => game.togglePause());
    document.getElementById('restart-btn').addEventListener('click', () => game.restart());
    document.getElementById('menu-btn').addEventListener('click', () => game.toMenu());
    document.getElementById('pause-sound-btn').addEventListener('click', () => game.toggleSound());
    game.bus.on('sound', on => { document.getElementById('pause-sound-btn').textContent = on ? '▮)) ЗВУК ВКЛ' : '▮)) ЗВУК ВЫКЛ'; });
  }
};

IKAR.EndScreen = class EndScreen extends IKAR.Screen {
  constructor(game) { super('end-screen'); this.game = game; }
  open(game, result) {
    super.open();
    const win = result.victory, s = result.stats;
    this.el.innerHTML = `
      <div class="end-box ${win ? '' : 'lost'}">
        <div class="end-title">${win ? 'ПОСАДКА ВЫПОЛНЕНА' : 'РЕЙС ПРЕРВАН'}</div>
        <p class="end-cause">${win
          ? `«ИКАР-7» мягко коснулся грунта ${IKAR.Config.PLANET.name}. Реактор гудит довольнее обычного.`
          : result.cause + '. Корабль запомнит этот урок — и вы тоже.'}</p>
        ${win ? `<div class="end-rank">РАНГ: ${s.rank}</div>` : ''}
        <div class="end-stats">
          <div class="end-stat"><span>ВРЕМЯ СМЕНЫ</span><b>${game.fmtTime(s.time)}</b></div>
          <div class="end-stat"><span>ПОПЫТОК КОДА</span><b>${s.attempts}</b></div>
          <div class="end-stat"><span>ОСТАТОК ТОПЛИВА</span><b>${Math.round(s.fuel)}%</b></div>
          <div class="end-stat"><span>КОРПУС</span><b>${Math.round(s.hull)}%</b></div>
        </div>
        <p class="end-record">${result.record ? '★ НОВЫЙ РЕКОРД СЛОЖНОСТИ ★' : ''}</p>
        <div class="end-btns">
          <button class="btn btn-amber" id="end-retry">↻ ${win ? 'НОВЫЙ РЕЙС' : 'ПОПРОБОВАТЬ СНОВА'}</button>
          <button class="btn btn-ghost" id="end-menu">В МЕНЮ</button>
        </div>
      </div>`;
    this.el.querySelector('#end-retry').addEventListener('click', () => game.restart());
    this.el.querySelector('#end-menu').addEventListener('click', () => game.toMenu());
  }
};