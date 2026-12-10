/* ═══════════════════════════════════════════════════════════════
   ЗАМОК КАЛИБРОВКИ — ГЛАЗАМИ ИГРОКА
   Терминал взлома: набираете цифры кнопками или клавиатурой,
   ВВОД — отправить догадку. История хранит все ответы замка:
   зелёные бейджи «быков» и пурпурные «коров». Собранные зацепки
   висят сверху. Попытки — зелёные деления. Провал — красная
   перезагрузка с отсчётом; успех — зелёное сияние и кнопка
   «занять место пилота».
   ═══════════════════════════════════════════════════════════════ */
IKAR.CalibrationScreen = class CalibrationScreen extends IKAR.Screen {
  constructor(game) {
    super('calibration-screen');
    this.game = game; this.entry = []; this._lockShown = false;
  }

  open(game) {
    super.open();
    this.entry = [];
    this._build(game);
    this._render(game);
  }

  _build(game) {
    const L = game.puzzle.diff.digits;
    this.el.innerHTML = `
      <div class="cal-box" id="cal-box">
        <div class="cal-head"><h2>▮ КАЛИБРОВКА ОБОЛОЧКИ · КОД ДОСТУПА</h2>
          <button class="cal-close" id="cal-close" aria-label="Закрыть">✕</button></div>
        <p class="cal-rules"><b class="bull">БЫК</b> — цифра угадана и стоит на своём месте ·
          <b class="cow">КОРОВА</b> — цифра есть в коде, но стоит не там · цифры не повторяются</p>
        <div class="cal-clues" id="cal-clues"></div>
        <div class="cal-attempts" id="cal-attempts"></div>
        <div class="cal-main">
          <div>
            <div class="cal-slots" id="cal-slots"></div>
            <div class="cal-pad" id="cal-pad"></div>
          </div>
          <div class="cal-history"><h4>ОТВЕТЫ ЗАМКА</h4><div id="cal-hist"></div></div>
        </div>
        <p class="cal-status" id="cal-status">ЗАМОК АКТИВЕН · ВВЕДИТЕ ${L} ЦИФРЫ</p>
        <div class="cal-win" id="cal-win">
          <p>ДОСТУП РАЗРЕШЁН · РУЧНОЕ УПРАВЛЕНИЕ ОТКРЫТО</p>
          <button class="btn btn-amber btn-big" id="cal-seat">ЗАНЯТЬ МЕСТО ПИЛОТА →</button>
          <button class="btn btn-ghost" id="cal-exit">ВЫЙТИ В КОРИДОР</button>
        </div>
        <div class="cal-lock" id="cal-lock"><div>
          <b>ЗАЩИТА: ПЕРЕЗАГРУЗКА ЗАМКА</b>
          <div class="t" id="cal-lock-t">20</div>
          <div class="bar"><i id="cal-lock-bar"></i></div>
          <p class="dim small" style="margin-top:10px">замок загадает новый код · зацепки обновятся</p>
        </div></div>
      </div>`;
    const pad = this.el.querySelector('#cal-pad');
    for (const k of ['1','2','3','4','5','6','7','8','9','⌫','0','ВВОД']) {
      const b = document.createElement('button');
      b.className = 'cal-key' + (k === '⌫' ? ' op' : k === 'ВВОД' ? ' go' : '');
      b.textContent = k;
      b.addEventListener('click', () => this._key(k, game));
      pad.appendChild(b);
    }
    this.el.querySelector('#cal-close').addEventListener('click', () => game.closeCalibration());
    this.el.querySelector('#cal-exit').addEventListener('click', () => game.closeCalibration());
    this.el.querySelector('#cal-seat').addEventListener('click', () => { game.closeCalibration(); game.seat(); });
    const slots = this.el.querySelector('#cal-slots');
    for (let i = 0; i < L; i++) { const d = document.createElement('div'); d.className = 'cal-slot'; slots.appendChild(d); }
  }

  _key(k, game) {
    const p = game.puzzle, L = p.diff.digits;
    if (p.state !== 'active') return;
    if (k === '⌫') { this.entry.pop(); game.audio.key(); }
    else if (k === 'ВВОД') { this._submit(game); return; }
    else if (this.entry.length < L) { this.entry.push(+k); game.audio.key(); }
    this._render(game);
  }

  _submit(game) {
    const p = game.puzzle;
    const res = p.submit(this.entry);
    const status = this.el.querySelector('#cal-status');
    const slots = this.el.querySelector('#cal-slots');
    if (res.error) {
      status.textContent = res.error; status.className = 'cal-status err';
      slots.classList.remove('shake'); void slots.offsetWidth; slots.classList.add('shake');
      game.audio.failed();
      return;
    }
    game.audio.guess(res.bulls, res.cows);
    this.entry = [];
    if (res.solved) {
      game.audio.solved();
      this.el.querySelector('#cal-box').classList.add('solved');
      this.el.querySelector('#cal-win').classList.add('on');
      status.textContent = 'КОД ПРИНЯТ'; status.className = 'cal-status good';
    } else if (res.failed) {
      game.audio.failed();
      status.textContent = 'ПОПЫТКИ ИСЧЕРПАНЫ — ЗАЩИТА АКТИВИРОВАНА'; status.className = 'cal-status err';
    } else {
      status.textContent = `БЫКОВ: ${res.bulls} · КОРОВ: ${res.cows} · ОСТАЛОСЬ ПОПЫТОК: ${res.attemptsLeft}`;
      status.className = 'cal-status';
    }
    this._render(game);
  }

  _render(game) {
    const p = game.puzzle;
    const slots = this.el.querySelector('#cal-slots');
    if (!slots) return;
    [...slots.children].forEach((s, i) => {
      s.textContent = this.entry[i] !== undefined ? this.entry[i] : '';
      s.className = 'cal-slot' + (i === this.entry.length && p.state === 'active' ? ' active' : this.entry[i] !== undefined ? ' filled' : '');
    });
    const clues = this.el.querySelector('#cal-clues');
    clues.innerHTML = '';
    p.clues.forEach((text, i) => {
      const d = document.createElement('span');
      d.className = 'cal-clue' + (game.flags.cluesFound[i] ? '' : ' unknown');
      d.textContent = game.flags.cluesFound[i] ? text : '??? — найдите зацепку на корабле';
      clues.appendChild(d);
    });
    const at = this.el.querySelector('#cal-attempts');
    at.innerHTML = 'ПОПЫТКИ: ';
    for (let i = 0; i < p.diff.attempts; i++) {
      const pip = document.createElement('span');
      pip.className = 'cal-pip' + (i >= p.attemptsLeft ? ' used' : '');
      at.appendChild(pip);
    }
    const hist = this.el.querySelector('#cal-hist');
    hist.innerHTML = '';
    p.history.forEach((h, i) => {
      const row = document.createElement('div');
      row.className = 'cal-hrow';
      row.innerHTML = `<span class="n">${p.history.length - i}</span><span class="g">${h.guess.join('')}</span>
        <span class="cal-badge bull">🐂 ${h.bulls}</span><span class="cal-badge cow">🐄 ${h.cows}</span>`;
      hist.appendChild(row);
    });
    this.el.querySelector('#cal-lock').classList.toggle('on', p.state === 'locked');
    this.el.querySelector('#cal-win').classList.toggle('on', p.state === 'solved');
    this.el.querySelector('#cal-box').classList.toggle('solved', p.state === 'solved');
  }

  /** Клавиатура работает наравне с кнопками; замок тикает в реальном времени рейса. */
  update(dt, game) {
    const i = game.input, p = game.puzzle;
    if (p.state === 'active') {
      for (let d = 0; d <= 9; d++)
        if (i.wasPressed('Digit' + d) || i.wasPressed('Numpad' + d)) this._key(String(d), game);
      if (i.wasPressed('Backspace')) this._key('⌫', game);
      if (i.wasPressed('Enter') || i.wasPressed('NumpadEnter')) this._submit(game);
    }
    if (p.state === 'locked') {
      const t = this.el.querySelector('#cal-lock-t');
      if (t) {
        t.textContent = Math.ceil(p.lockTimer);
        this.el.querySelector('#cal-lock-bar').style.width = (p.lockTimer / IKAR.Config.FLIGHT.lockTime * 100) + '%';
      }
    } else if (this._wasLocked) {
      this._render(game); // замок перезагрузился — обновляем зацепки и историю
    }
    this._wasLocked = p.state === 'locked';
  }
};