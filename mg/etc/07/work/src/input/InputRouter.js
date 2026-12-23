import { buildKeymap, GLOBAL_KEYS } from './keymap.js';

export class InputRouter {
  constructor({ getSessions, canControl, onUserGesture, onGlobal }) {
    this.getSessions = getSessions;
    this.canControl = canControl;
    this.onUserGesture = onUserGesture || (() => {});
    this.onGlobal = onGlobal || (() => {});

    this.mode = 'single';
    this.depth = 1;
    this.keymap = buildKeymap(this.mode, this.depth);

    this._onDown = e => this.handleDown(e);
    this._onUp = e => this.handleUp(e);
    this._onBlur = () => this.clearHeld();

    window.addEventListener('keydown', this._onDown);
    window.addEventListener('keyup', this._onUp);
    window.addEventListener('blur', this._onBlur);
  }

  setMode(mode, depth) {
    this.clearHeld();
    this.mode = mode;
    this.depth = depth;
    this.keymap = buildKeymap(mode, depth);
  }

  handleDown(e) {
    const target = e.target;
    if (target && /INPUT|SELECT|TEXTAREA/.test(target.tagName)) return;
    this.onUserGesture();

    const code = e.code;
    // Ctrl+... — шорткаты браузера; исключение — сама клавиша Control (софт-дроп P2)
    if (code !== 'ControlRight' && (e.ctrlKey || e.metaKey || e.altKey)) return;

    if (GLOBAL_KEYS[code]) {
      if (!e.repeat) this.onGlobal(GLOBAL_KEYS[code]);
      return;
    }

    const binding = this.keymap.get(code);
    if (!binding) return;
    e.preventDefault();
    if (e.repeat) return;
    if (!this.canControl()) return;

    const session = this.getSessions()[binding.player];
    if (!session) return;
    this.dispatch(session, binding.action, true);
  }

  handleUp(e) {
    const target = e.target;
    if (target && /INPUT|SELECT|TEXTAREA/.test(target.tagName)) return;
    const binding = this.keymap.get(e.code);
    if (!binding) return;
    const session = this.getSessions()[binding.player];
    if (!session) return;
    this.release(session, binding.action);
  }

  dispatch(session, action, down) {
    switch (action) {
      case 'left': session.pressDir('L'); break;
      case 'right': session.pressDir('R'); break;
      case 'depthF': session.pressDir('F'); break;
      case 'depthB': session.pressDir('B'); break;
      case 'soft': session.setSoft(down); break;
      case 'rotate': session.rotate(); break;
      case 'hard': session.hardDrop(); break;
    }
  }

  release(session, action) {
    switch (action) {
      case 'left': session.releaseDir('L'); break;
      case 'right': session.releaseDir('R'); break;
      case 'depthF': session.releaseDir('F'); break;
      case 'depthB': session.releaseDir('B'); break;
      case 'soft': session.setSoft(false); break;
      default: break;
    }
  }

  clearHeld() {
    for (const s of this.getSessions()) s.clearHeld();
  }

  bindTouch(container) {
    const dirMap = { left: 'L', right: 'R', zF: 'F', zB: 'B' };
    const first = () => this.getSessions()[0];
    for (const btn of container.querySelectorAll('button')) {
      const act = btn.dataset.act;
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        this.onUserGesture();
        if (!this.canControl()) return;
        const s = first();
        if (!s) return;
        if (dirMap[act]) s.pressDir(dirMap[act]);
        else if (act === 'rot') s.rotate();
        else if (act === 'soft') s.setSoft(true);
        else if (act === 'drop') s.hardDrop();
      });
      const release = () => {
        const s = first();
        if (!s) return;
        if (dirMap[act]) s.releaseDir(dirMap[act]);
        else if (act === 'soft') s.setSoft(false);
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    }
  }
}
