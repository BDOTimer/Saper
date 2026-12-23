import { clampSetting } from '../config.js';

const $ = id => document.getElementById(id);

export class Panel {
  constructor({ settings, callbacks }) {
    this.settings = settings;
    this.cb = callbacks;
    this.panel = $('panel');
    this.segButtons = [...document.querySelectorAll('#segMode [data-mode]')];
    this.el = {
      width: $('sWidth'),
      height: $('sHeight'),
      depth: $('sDepth'),
      count: $('sCount'),
      colors: $('sColors'),
      shape: $('sShape'),
      speedIdx: $('sSpeed'),
      quality: $('sQuality'),
      ghost: $('sGhost'),
      fish: $('sFish'),
      sound: $('sSound'),
      bMute: $('bMute'),
      bPause: $('bPause')
    };
    this._syncInputs();
    this._bind();
  }

  _syncInputs() {
    const s = this.settings, el = this.el;
    const range = (key, inputKey, outId) => {
      el[inputKey].value = s[key];
      const out = $(outId);
      if (out) out.textContent = s[key];
    };
    range('width', 'width', 'vWidth');
    range('height', 'height', 'vHeight');
    range('depth', 'depth', 'vDepth');
    range('count', 'count', 'vCount');
    range('colors', 'colors', 'vColors');
    el.shape.value = s.shape;
    el.speedIdx.value = s.speedIdx;
    el.quality.value = s.quality;
    el.ghost.checked = s.ghost;
    el.fish.checked = s.fish;
    el.sound.checked = s.sound;
    el.bMute.textContent = s.sound ? '🔊' : '🔇';
    this.setMode(s.mode);
  }

  _bind() {
    const s = this.settings, el = this.el;

    const bindRange = (key, inputKey, outId) => {
      el[inputKey].addEventListener('input', () => {
        s[key] = clampSetting(key, el[inputKey].value);
        const out = $(outId);
        if (out) out.textContent = s[key];
      });
    };
    bindRange('width', 'width', 'vWidth');
    bindRange('height', 'height', 'vHeight');
    bindRange('depth', 'depth', 'vDepth');
    bindRange('count', 'count', 'vCount');
    bindRange('colors', 'colors', 'vColors');

    el.shape.addEventListener('change', () => { s.shape = el.shape.value; });
    el.speedIdx.addEventListener('change', () => { s.speedIdx = Number(el.speedIdx.value); });
    el.quality.addEventListener('change', () => {
      s.quality = el.quality.value;
      this.cb.onQuality(s.quality);
    });
    el.ghost.addEventListener('change', () => {
      s.ghost = el.ghost.checked;
      this.cb.onGhost(s.ghost);
    });
    el.fish.addEventListener('change', () => {
      s.fish = el.fish.checked;
      this.cb.onFish(s.fish);
    });
    el.sound.addEventListener('change', () => {
      s.sound = el.sound.checked;
      this.setSound(s.sound);
      this.cb.onSound(s.sound);
    });

    for (const btn of this.segButtons) {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        if (mode === s.mode) return;
        this.cb.onMode(mode);
      });
    }

    const click = (id, fn) => {
      const node = $(id);
      if (!node) return;
      node.addEventListener('click', e => {
        e.currentTarget.blur();
        fn();
      });
    };
    click('bNew', () => this.cb.onNewGame());
    click('bPause', () => this.cb.onPause());
    click('bRestart', () => this.cb.onRestart());
    click('bMute', () => this.cb.onMute());
    click('bPanel', () => this.panel.classList.toggle('hidden'));
  }

  setMode(mode) {
    this.settings.mode = mode;
    for (const b of this.segButtons) b.classList.toggle('on', b.dataset.mode === mode);
  }

  setSound(on) {
    this.settings.sound = on;
    this.el.sound.checked = on;
    this.el.bMute.textContent = on ? '🔊' : '🔇';
  }

  setPaused(v) {
    this.el.bPause.textContent = v ? '▶' : '⏸';
  }
}
