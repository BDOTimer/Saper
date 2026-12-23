const COLORS = [
  { key: 'uColor', label: 'Основной цвет' },
  { key: 'uColorDeep', label: 'Глубинный цвет' }
];

const RANGES = [
  { key: 'uIntensity', label: 'Яркость', min: 0.1, max: 2, step: 0.01, dec: 2 },
  { key: 'uOpacity', label: 'Плотность (прозрачность)', short: 'Плотность', min: 0, max: 1, step: 0.01, dec: 2 },
  { key: 'uScale', label: 'Масштаб узора', min: 0.2, max: 1.5, step: 0.01, dec: 2 },
  { key: 'uWarp', label: 'Искажение', min: 0, max: 2, step: 0.01, dec: 2 },
  { key: 'uRipple', label: 'Блики волн', min: 0, max: 0.6, step: 0.01, dec: 2 },
  { key: 'uSparkle', label: 'Искры', min: 0, max: 2, step: 0.01, dec: 2 },
  { key: 'uDeepMix', label: 'Глубинный свет', min: 0, max: 2, step: 0.01, dec: 2 },
  { key: 'uHighlight', label: 'Белые гребни', min: 0, max: 2, step: 0.01, dec: 2 },
  { key: 'uPool', label: 'Радиус чаши', min: 8, max: 40, step: 0.1, dec: 1 },
  { key: 'uEdge', label: 'Дальний край', min: 35, max: 44, step: 0.1, dec: 1 },
  { key: 'uSpeed', label: 'Скорость', min: 0, max: 3, step: 0.05, dec: 2 }
];

export class WaterPanel {
  constructor({ material, engine = null, settings = null }) {
    this.u = material.uniforms;
    this.engine = engine;
    this.settings = settings;
    this.visible = false;
    this._colors = {};
    this._ranges = {};
    this._defaults = {};
    this._statusTimer = 0;

    for (const c of COLORS) this._defaults[c.key] = this.u[c.key].value.clone();
    for (const r of RANGES) this._defaults[r.key] = this.u[r.key].value;
    this._defaults.uDetail = this.u.uDetail.value;

    this._build();
    this.sync();
  }

  _build() {
    const root = document.createElement('aside');
    root.id = 'waterPanel';
    root.className = 'glass hidden';

    const head = document.createElement('h3');
    head.innerHTML = '💧 ВОДА СТОЛА <span>F4 — скрыть</span>';
    root.appendChild(head);

    const sub = document.createElement('p');
    sub.className = 'wp-sub';
    sub.textContent = 'Шейдер воды под аквариумами: цвет, прозрачность и яркость. ' +
      'Плотность: 0 — полностью прозрачная, 1 — как сейчас. Изменения применяются сразу.';
    root.appendChild(sub);

    for (const c of COLORS) {
      const row = document.createElement('div');
      row.className = 'wp-row';
      const name = document.createElement('span');
      name.textContent = c.label;
      const code = document.createElement('code');
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.addEventListener('input', () => {
        this.u[c.key].value.set(inp.value);
        code.textContent = inp.value;
      });
      row.append(name, code, inp);
      root.appendChild(row);
      this._colors[c.key] = { inp, code };
    }

    for (const r of RANGES) {
      const lab = document.createElement('label');
      lab.className = 'wp-sl';
      const out = document.createElement('b');
      lab.append(document.createTextNode(r.label + ' '), out);
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = r.min;
      inp.max = r.max;
      inp.step = r.step;
      inp.addEventListener('input', () => {
        const v = Number(inp.value);
        this.u[r.key].value = v;
        out.textContent = v.toFixed(r.dec);
      });
      lab.appendChild(inp);
      root.appendChild(lab);
      this._ranges[r.key] = { inp, out, def: r };
    }

    const detail = document.createElement('label');
    detail.className = 'wp-detail';
    this._detail = document.createElement('input');
    this._detail.type = 'checkbox';
    detail.append(this._detail, document.createTextNode(' Двухслойные каустики'));
    this._detail.addEventListener('change', () => {
      this.u.uDetail.value = this._detail.checked ? 2 : 0;
    });
    root.appendChild(detail);

    const btns = document.createElement('div');
    btns.className = 'wp-btns';
    this._copyBtn = document.createElement('button');
    this._copyBtn.type = 'button';
    this._copyBtn.className = 'wp-copy';
    this._copyBtn.textContent = '📋 Отчёт в буфер';
    this._copyBtn.addEventListener('click', () => this.copyReport());
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.textContent = '↺ Сброс';
    resetBtn.addEventListener('click', () => this.reset());
    btns.append(this._copyBtn, resetBtn);
    root.appendChild(btns);

    this._report = document.createElement('textarea');
    this._report.readOnly = true;
    this._report.spellcheck = false;
    this._report.className = 'hidden';
    root.appendChild(this._report);

    this._status = document.createElement('div');
    this._status.className = 'wp-status';
    root.appendChild(this._status);

    document.body.appendChild(root);
    this.root = root;
  }

  sync() {
    const u = this.u;
    for (const c of COLORS) {
      const e = this._colors[c.key];
      const hex = '#' + u[c.key].value.getHexString();
      e.inp.value = hex;
      e.code.textContent = hex;
    }
    for (const r of RANGES) {
      const e = this._ranges[r.key];
      const v = Number(u[r.key].value);
      e.inp.value = String(v);
      e.out.textContent = v.toFixed(r.dec);
    }
    this._detail.checked = u.uDetail.value > 1;
  }

  toggle(force) {
    this.visible = force === undefined ? !this.visible : !!force;
    this.root.classList.toggle('hidden', !this.visible);
    if (this.visible) {
      this.sync();
    } else if (this.root.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  reset() {
    for (const c of COLORS) this.u[c.key].value.copy(this._defaults[c.key]);
    for (const r of RANGES) this.u[r.key].value = this._defaults[r.key];
    this.u.uDetail.value = this._defaults.uDetail;
    this.sync();
    this._setStatus('', true);
  }

  getReport() {
    const u = this.u;
    const hex = k => '#' + u[k].value.getHexString();
    const num = (k, dec) => Number(u[k].value).toFixed(dec);
    const lines = [];
    lines.push('=== ВОДА СТОЛА (F4) ===');
    const quality = this.settings ? this.settings.quality : '—';
    lines.push(`Качество: ${quality} | Слоёв каустик (uDetail): ${u.uDetail.value}`);
    lines.push(`Цвет (uColor): ${hex('uColor')}`);
    lines.push(`Глубинный цвет (uColorDeep): ${hex('uColorDeep')}`);
    for (const r of RANGES) lines.push(`${r.short || r.label} (${r.key}): ${num(r.key, r.dec)}`);
    lines.push('Блендинг: аддитивный (SRC_ALPHA, ONE)');
    if (this.engine) {
      const b = this.engine.bloomPass;
      const bloom = b.enabled
        ? `вкл, strength=${b.strength}, radius=${b.radius}, threshold=${b.threshold}`
        : 'выкл';
      lines.push(`Bloom: ${bloom} | Exposure=${this.engine.renderer.toneMappingExposure}`);
    }
    return lines.join('\n');
  }

  async copyReport() {
    const text = this.getReport();
    const ta = this._report;
    ta.value = text;
    ta.classList.remove('hidden');
    ta.focus();
    ta.select();

    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (err) {
      ok = false;
    }
    if (!ok) {
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    }

    if (ok) {
      ta.blur();
      this._setStatus('✓ Отчёт скопирован в буфер обмена', true);
    } else {
      this._setStatus('Авто-копия недоступна — текст выделен, нажмите Ctrl+C', false);
    }
    return ok;
  }

  _setStatus(msg, ok) {
    this._status.textContent = msg;
    this._status.classList.toggle('fail', !ok);
    clearTimeout(this._statusTimer);
    if (msg) {
      this._statusTimer = setTimeout(() => {
        this._status.textContent = '';
        this._status.classList.remove('fail');
      }, 2800);
    }
  }
}
