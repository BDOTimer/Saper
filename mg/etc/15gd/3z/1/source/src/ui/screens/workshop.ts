/**
 * ЭКРАН УПРАВЛЕНИЯ ЦЕХОМ (терминал внутри цеха, P3).
 *
 * Секции: владение → слоты (компьютеры + посадка) → производство
 * (старт/прогресс/отмена) → апгрейды и уровень цеха.
 *
 * Два режима обновления: полный render() по факту 'workshop:changed' (состав
 * слотов/кнопок меняется) и лёгкий sync() каждый кадр, когда экран открыт
 * (деньги, полосы прогресса, доступность кнопок).
 */
import type { GameState, GameScale, GenreId, ModuleId } from '../../types.js';
import type { EventBus, GameEvents } from '../../core/events.js';
import type { RuntimeState } from '../../state/runtime.js';
import { GENRES, MODULE_IDS, MODULE_LABELS, SCALES } from '../../data/genres.js';
import { COMPUTER_PRICES, WORKSHOP_META, WORKSHOP_UPGRADES, workshopSpeed } from '../../data/workshop.js';
import { randomGameTitle } from '../../data/candidates.js';

const fmt = new Intl.NumberFormat('ru-RU');

export class WorkshopScreen {
  #root: HTMLElement;
  #body: HTMLElement;
  #moneyEl: HTMLElement | null = null;
  #bars = new Map<ModuleId, HTMLElement>();
  #open = false;

  /** Черновик выбора новой игры (живёт, пока экран открыт). */
  #genre: GenreId = 'arcade';
  #scale: GameScale = 'small';
  #title = '';

  constructor(
    private bus: EventBus<GameEvents>,
    host: HTMLElement,
    private runtime: RuntimeState,
    private state: () => GameState,
  ) {
    this.#root = document.createElement('div');
    this.#root.className = 'panel-overlay';
    this.#root.hidden = true;
    this.#root.innerHTML = `<div class="panel panel-wide"><div class="panel-head"><b>Цех «Пиксель» — терминал управления</b><span class="panel-esc">Esc</span></div><div class="panel-body" id="wshop-body"></div></div>`;
    host.appendChild(this.#root);
    this.#body = this.#root.querySelector('#wshop-body') as HTMLElement;

    this.bus.on('ui:workshop', () => this.open());
    this.bus.on('workshop:changed', () => {
      if (this.#open) this.render();
    });
    this.bus.on('save:loaded', () => {
      if (this.#open) this.close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.#open) this.close();
    });
  }

  open(): void {
    this.#open = true;
    this.runtime.modal = 'workshop';
    this.#title = randomGameTitle();
    this.render();
    this.#root.hidden = false;
  }

  close(): void {
    if (!this.#open) return;
    this.#open = false;
    if (this.runtime.modal === 'workshop') this.runtime.modal = 'none';
    this.#root.hidden = true;
    this.bus.emit('dialogue:closed', {});
  }

  /** Пересобрать содержимое (состав изменился). */
  render(): void {
    const state = this.state();
    const wshop = state.workshop;
    if (!wshop) return;
    this.#bars.clear();

    const parts: string[] = [];
    parts.push(`<div class="panel-money" id="wshop-money"></div>`);

    if (!wshop.owned) {
      parts.push(`
        <div class="panel-section">
          <div class="panel-note">Помещение продаётся: бывший склад у промзоны. Купите его, чтобы ставить
          компьютеры и запускать производство.</div>
          <div class="panel-facts">
            <span>Цена: <b>${fmt.format(WORKSHOP_META.price)} ₽</b></span>
            <span>Аренда: <b>${WORKSHOP_META.rentPerDay[0]} ₽/день</b></span>
          </div>
          <button class="btn btn-primary" data-act="buy" ${state.money < WORKSHOP_META.price ? 'disabled' : ''}>
            Купить цех — ${fmt.format(WORKSHOP_META.price)} ₽
          </button>
        </div>`);
      this.#body.innerHTML = parts.join('');
      this.#moneyEl = this.#body.querySelector('#wshop-money');
      this.#wire([...this.#body.querySelectorAll('button')]);
      return;
    }

    // --- Слоты ---
    parts.push(`<div class="panel-title">Рабочие места</div>`);
    parts.push(`<div class="slot-list">`);
    wshop.slots.forEach((slot, i) => {
      const dev = slot.devId ? state.team.find((d) => d.id === slot.devId) : null;
      const comp = slot.computerLevel;
      const compLabel = comp === 0 ? 'нет компьютера' : `компьютер ур. ${comp}`;
      const nextPrice = comp < 3 ? COMPUTER_PRICES[comp + 1] : null;
      parts.push(`
        <div class="slot-row" data-slot="${slot.id}">
          <div class="slot-info">
            <b>Стол ${i + 1}</b>
            <span class="slot-dev">${dev ? `${dev.name} · ${dev.spec} ур.${dev.level}` : '— пусто —'}</span>
            <span class="slot-comp">${compLabel}</span>
          </div>
          <div class="slot-actions">
            ${dev ? `<button class="btn btn-small" data-act="unassign" data-slot="${slot.id}">Снять</button>` : `<button class="btn btn-small" data-act="pick" data-slot="${slot.id}" ${state.team.length === 0 ? 'disabled' : ''}>Посадить</button>`}
            ${nextPrice !== null ? `<button class="btn btn-small" data-act="computer" data-slot="${slot.id}" data-price="${nextPrice}" ${comp === 0 && dev ? '' : comp === 0 ? 'disabled' : ''}>Комп ур.${comp + 1} — ${fmt.format(nextPrice)} ₽</button>` : `<span class="slot-max">топ-компьютер</span>`}
          </div>
          <div class="slot-picker" data-picker="${slot.id}" hidden></div>
        </div>`);
    });
    parts.push(`</div>`);
    parts.push(
      `<div class="panel-note">Разработчик работает только за столом с компьютером, 8:00–22:00. Специализация определяет модули: код → геймплей, художник → графика, композитор → звук, тестировщик → полировка.</div>`,
    );

    // --- Производство ---
    parts.push(`<div class="panel-title">Производство</div>`);
    const prod = state.production;
    if (prod) {
      parts.push(`
        <div class="prod-box">
          <div class="prod-head"><b>«${escapeHtml(prod.title)}»</b><span>${GENRES[prod.genreId].label} · ${SCALES[prod.scale].label} · скорость ×${workshopSpeed(wshop).toFixed(2)}</span></div>
          <div class="prod-bars">
            ${MODULE_IDS.map((m) => `<div class="bar-row"><span class="bar-label">${MODULE_LABELS[m]}</span><div class="bar"><div class="bar-fill" data-bar="${m}"></div></div><span class="bar-pct" data-pct="${m}"></span></div>`).join('')}
          </div>
          <button class="btn btn-danger" data-act="cancel">Отменить разработку</button>
        </div>`);
    } else {
      const readyGames = state.games.filter((g) => g.status === 'ready').length;
      parts.push(`
        <div class="prod-box">
          <div class="prod-form">
            <label>Название <input id="wshop-title" maxlength="28" value="${escapeHtml(this.#title)}"></label>
            <div class="prod-options">
              <span>Жанр:</span>
              ${Object.values(GENRES).map((g) => `<button class="btn btn-chip ${this.#genre === g.id ? 'chip-on' : ''}" data-act="genre" data-genre="${g.id}">${g.label}</button>`).join('')}
            </div>
            <div class="prod-options">
              <span>Масштаб:</span>
              ${Object.values(SCALES).map((s) => `<button class="btn btn-chip ${this.#scale === s.id ? 'chip-on' : ''}" data-act="scale" data-scale="${s.id}" title="Очки на модуль: ${s.pointsPerModule}, продажи ${s.salesDays} дн.">${s.label}</button>`).join('')}
            </div>
          </div>
          <button class="btn btn-primary" data-act="start">Начать разработку</button>
          ${readyGames > 0 ? `<div class="panel-note">${readyGames} готовых игр ждут издателя (здания издательств).</div>` : ''}
        </div>`);
    }

    // --- Апгрейды и уровень ---
    parts.push(`<div class="panel-title">Развитие цеха</div>`);
    parts.push(`<div class="upgrade-list">`);
    for (const up of WORKSHOP_UPGRADES) {
      const owned = wshop.upgrades.includes(up.id);
      parts.push(`
        <div class="upgrade-row">
          <div><b>${up.label}</b><span>${up.desc}</span></div>
          ${owned ? `<span class="slot-max">куплено</span>` : `<button class="btn btn-small" data-act="upgrade" data-up="${up.id}" data-price="${up.price}">Купить — ${fmt.format(up.price)} ₽</button>`}
        </div>`);
    }
    if (wshop.level < 3) {
      const cost = WORKSHOP_META.levelUpCost[wshop.level - 1];
      parts.push(`
        <div class="upgrade-row">
          <div><b>Уровень цеха ${wshop.level} → ${wshop.level + 1}</b><span>скорость ×${WORKSHOP_META.levelSpeed[wshop.level].toFixed(2)}, аренда ${WORKSHOP_META.rentPerDay[wshop.level]} ₽/день</span></div>
          <button class="btn btn-small" data-act="levelup" data-price="${cost}">Улучшить — ${fmt.format(cost)} ₽</button>
        </div>`);
    } else {
      parts.push(`<div class="upgrade-row"><div><b>Уровень цеха 3 — максимум</b><span>скорость ×${WORKSHOP_META.levelSpeed[2].toFixed(2)}</span></div><span class="slot-max">максимум</span></div>`);
    }
    parts.push(`</div>`);

    this.#body.innerHTML = parts.join('');
    this.#moneyEl = this.#body.querySelector('#wshop-money');
    for (const el of this.#body.querySelectorAll('[data-bar]')) {
      const m = (el as HTMLElement).dataset.bar as ModuleId;
      if (m) this.#bars.set(m, el as HTMLElement);
    }
    this.sync(this.state());

    const titleInput = this.#body.querySelector('#wshop-title') as HTMLInputElement | null;
    if (titleInput) {
      titleInput.addEventListener('input', () => {
        this.#title = titleInput.value;
      });
    }
    this.#wire([...this.#body.querySelectorAll('button')]);
  }

  /** Навесить обработчики на кнопки (делегирование по data-act). */
  #wire(buttons: HTMLButtonElement[]): void {
    for (const btn of buttons) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.dataset.act;
        const slotId = btn.dataset.slot;
        switch (act) {
          case 'buy':
            this.bus.emit('workshop:buy', {});
            break;
          case 'pick': {
            if (!slotId) break;
            this.#showPicker(slotId);
            break;
          }
          case 'assign': {
            if (!slotId || !btn.dataset.dev) break;
            this.bus.emit('workshop:assign', { slotId, devId: btn.dataset.dev });
            break;
          }
          case 'unassign':
            if (slotId) this.bus.emit('workshop:unassign', { slotId });
            break;
          case 'computer':
            if (slotId) this.bus.emit('workshop:computer', { slotId });
            break;
          case 'cancel':
            this.bus.emit('workshop:cancel', {});
            break;
          case 'genre':
            this.#genre = (btn.dataset.genre ?? 'arcade') as GenreId;
            this.render();
            break;
          case 'scale':
            this.#scale = (btn.dataset.scale ?? 'small') as GameScale;
            this.render();
            break;
          case 'start':
            this.bus.emit('workshop:start', {
              genreId: this.#genre,
              scale: this.#scale,
              title: this.#title,
            });
            break;
          case 'upgrade':
            this.bus.emit('workshop:upgrade', { upgradeId: btn.dataset.up ?? '' });
            break;
          case 'levelup':
            this.bus.emit('workshop:levelup', {});
            break;
        }
      });
    }
  }

  /** Показать список свободных разработчиков для слота. */
  #showPicker(slotId: string): void {
    const state = this.state();
    const wshop = state.workshop;
    if (!wshop) return;
    const busy = new Set(wshop.slots.filter((s) => s.devId).map((s) => s.devId as string));
    const free = state.team.filter((d) => !busy.has(d.id));
    const picker = this.#body.querySelector(`[data-picker="${slotId}"]`) as HTMLElement | null;
    if (!picker) return;

    if (!free.length) {
      picker.innerHTML = `<div class="picker-note">Свободных разработчиков нет — наймите ещё.</div>`;
    } else {
      picker.innerHTML = free
        .map(
          (d) =>
            `<button class="btn btn-small" data-act="assign" data-slot="${slotId}" data-dev="${d.id}">${d.name} · ${d.spec} ур.${d.level}</button>`,
        )
        .join('');
      this.#wire([...picker.querySelectorAll('button')]);
    }
    picker.hidden = false;
  }

  /** Лёгкое обновление каждый кадр: деньги, полосы, доступность кнопок. */
  sync(state: GameState): void {
    if (!this.#open) return;
    if (this.#moneyEl) {
      this.#moneyEl.textContent = `${fmt.format(Math.round(state.money))} ₽`;
      this.#moneyEl.classList.toggle('money-neg', state.money < 0);
    }
    const prod = state.production;
    for (const m of MODULE_IDS) {
      const bar = this.#bars.get(m);
      const pctEl = this.#body.querySelector(`[data-pct="${m}"]`);
      if (prod && bar) {
        bar.style.width = `${Math.min(100, prod.modules[m]).toFixed(1)}%`;
      }
      if (prod && pctEl) pctEl.textContent = `${Math.floor(Math.min(100, prod.modules[m]))}%`;
    }
    for (const btn of [...this.#body.querySelectorAll('button[data-price]')] as HTMLButtonElement[]) {
      const price = Number(btn.dataset.price);
      btn.disabled = state.money < price;
    }
  }

  /** Вызывается из main.ts каждый кадр. */
  frame(state: GameState): void {
    if (this.#open) this.sync(state);
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
