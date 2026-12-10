/* ═══════════════════════════════════════════════════════════════════
   РУКИ ИГРОКА — клавиатура и мышь.

   WASD и ЦЫФВ — движение (работает на любой раскладке: читаются
   именно физические клавиши, а русские буквы — как запасной вариант).
   E — взаимодействовать; в кресле короткое E — встать, удержание E —
   крен вправо. Стрелки — тангаж, Q — крен влево, ␣ — стоп.
   Мышь — обзор, колесо — приближение.
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

IKAR.InputController = class InputController {
  constructor(game){
    this.game = game;
    this.keys = new Set();       // зажатые клавиши
    this.eDown = false;          // E удерживается (в полёте — крен)
    this.eUsed = false;          // E «израсходовано» удержанием — значит не вставать
    this.eT0 = 0;
  }

  /* перевод любой раскладки в игровые команды */
  mapKey(e){
    const RU = { 'ц': 'w', 'ы': 's', 'ф': 'a', 'в': 'd', 'й': 'q', 'у': 'e' };
    const CODE = { KeyW: 'w', KeyS: 's', KeyA: 'a', KeyD: 'd', KeyQ: 'q', KeyE: 'e', ArrowUp: 'up', ArrowDown: 'down', Space: 'space' };
    const k = (e.key || '').toLowerCase();
    return RU[k] || CODE[e.code] || null;
  }

  /* удержание E дольше порога — это уже крен, а не «встать» */
  updateHold(){
    if (this.game.mode === 'pilot' && this.eDown && !this.eUsed && performance.now() - this.eT0 > IKAR.Config.input.eTapMs) this.eUsed = true;
  }
  get eRolling(){ return this.eDown && this.eUsed; }

  bind(){
    const game = this.game, cam = game.camera;
    addEventListener('keydown', e => {
      const k = this.mapKey(e);
      if (k === 'up' || k === 'down' || k === 'space') e.preventDefault();
      game.sound.ensure();               // звук оживает при первом касании
      if (!k) return;
      if (game.mode === 'pilot'){
        if (k === 'e'){
          if (!e.repeat){ this.eDown = true; this.eUsed = false; this.eT0 = performance.now(); }
          return;
        }
        this.keys.add(k);
        if (k === 'space' && !e.repeat){ game.flight.state.speed = 0; game.hud.toast('Экстренное торможение', 'warn', 1400); }
        return;
      }
      if (k === 'e'){ if (!e.repeat) game.tryInteract(); return; }
      this.keys.add(k);
    });
    addEventListener('keyup', e => {
      const k = this.mapKey(e);
      if (!k) return;
      if (game.mode === 'pilot' && k === 'e'){
        /* короткое нажатие — встать с кресла */
        if (this.eDown && !this.eUsed) game.standUp();
        this.eDown = false;
        return;
      }
      this.keys.delete(k);
    });
    addEventListener('blur', () => { this.keys.clear(); this.eDown = false; });

    /* мышь: перетаскивание = обзор */
    let dragging = false, lx = 0, ly = 0;
    const canvas = game.canvas;
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true; lx = e.clientX; ly = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      game.sound.ensure();
    });
    canvas.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      if (game.mode === 'pilot') cam.rotateSeat(dx, dy);
      else cam.rotateOrbit(dx, dy);
    });
    const endDrag = () => dragging = false;
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      if (game.mode === 'walk') cam.zoom(e.deltaY);
    }, { passive: false });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
  }
};
