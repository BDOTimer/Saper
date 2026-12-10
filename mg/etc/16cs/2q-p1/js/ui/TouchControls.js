/* ═══════════════════════════════════════════════════════════════
   ИГРА НА ЛАДОНИ
   На телефоне слева появляется джойстик (шагать / steer в полёте),
   справа — зона обзора и большие кнопки: [E] действовать, бег,
   тяга ±, стоп и пауза. Всё под большим пальцем, ничего не
   перекрывает приборы.
   ═══════════════════════════════════════════════════════════════ */
IKAR.TouchControls = class TouchControls {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('touch-controls');
    if (!game.input.coarse) return;
    this.el.classList.remove('hidden');
    this.el.innerHTML = `
      <div class="tc-zone" id="tc-stick"><i></i></div>
      <div class="tc-zone" id="tc-look"></div>
      <div class="tc-btns">
        <button class="tc-btn tc-e" id="tc-e">E</button>
        <button class="tc-btn" id="tc-a1">БЕГ</button>
        <button class="tc-btn" id="tc-a2">⏸</button>
        <button class="tc-btn" id="tc-a3">СТОП</button>
      </div>`;
    this.stick = this.el.querySelector('#tc-stick');
    this.knob = this.stick.querySelector('i');
    this.a1 = this.el.querySelector('#tc-a1');
    this.a3 = this.el.querySelector('#tc-a3');
    this._bindStick(); this._bindLook(); this._bindButtons();
  }

  _bindStick() {
    const v = this.game.input.virtual;
    let id = null;
    const set = e => {
      const r = this.stick.getBoundingClientRect();
      let dx = (e.clientX - r.left - r.width / 2) / (r.width / 2);
      let dy = (e.clientY - r.top - r.height / 2) / (r.height / 2);
      const len = Math.hypot(dx, dy); if (len > 1) { dx /= len; dy /= len; }
      v.mx = dx; v.my = dy;
      this.knob.style.transform = `translate(${dx * 34}px,${dy * 34}px)`;
    };
    this.stick.addEventListener('pointerdown', e => { id = e.pointerId; this.stick.setPointerCapture(id); set(e); });
    this.stick.addEventListener('pointermove', e => { if (e.pointerId === id) set(e); });
    const end = e => { if (e.pointerId === id) { id = null; v.mx = v.my = 0; this.knob.style.transform = ''; } };
    this.stick.addEventListener('pointerup', end); this.stick.addEventListener('pointercancel', end);
  }

  _bindLook() {
    const zone = this.el.querySelector('#tc-look'), v = this.game.input.virtual;
    let id = null, lx = 0, ly = 0;
    zone.addEventListener('pointerdown', e => { id = e.pointerId; lx = e.clientX; ly = e.clientY; zone.setPointerCapture(id); });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      v.lx += (e.clientX - lx) * 1.6; v.ly += (e.clientY - ly) * 1.6;
      lx = e.clientX; ly = e.clientY;
    });
    const end = e => { if (e.pointerId === id) id = null; };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  }

  _bindButtons() {
    const g = this.game, v = g.input.virtual;
    this.el.querySelector('#tc-e').addEventListener('pointerdown', e => {
      e.preventDefault();
      if (g.state === 'flight') { g.stand(); return; } // в полёте кнопка сразу «встать»
      g.input.pressVirtual('KeyE');
    });
    this.a1.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (g.state === 'flight') { v.thrust = 1; this.a1.classList.add('on'); }
      else { v.sprint = !v.sprint; this.a1.classList.toggle('on', v.sprint); }
    });
    const relA1 = () => { v.thrust = 0; if (g.state === 'flight') this.a1.classList.remove('on'); };
    this.a1.addEventListener('pointerup', relA1); this.a1.addEventListener('pointercancel', relA1);
    this.el.querySelector('#tc-a2').addEventListener('pointerdown', e => { e.preventDefault(); g.togglePause(); });
    this.a3.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (g.state === 'flight') { v.thrust = -1; this.a3.classList.add('on'); }
    });
    const relA3 = () => { if (g.state === 'flight') v.thrust = 0; this.a3.classList.remove('on'); };
    this.a3.addEventListener('pointerup', relA3); this.a3.addEventListener('pointercancel', relA3);
  }

  /** Подписи кнопок меняются вместе с режимом — палец всегда знает, что нажмёт. */
  update(game) {
    if (game.input.coarse === false) return;
    const flight = game.state === 'flight';
    this.a1.textContent = flight ? 'ТЯГА+' : 'БЕГ';
    this.a3.textContent = flight ? 'ТЯГА−' : 'СТОП';
    this.el.querySelector('#tc-e').textContent = flight ? 'ВСТАТЬ' : 'E';
    this.el.style.display = (game.state === 'walk' || game.state === 'flight') ? '' : 'none';
  }
};