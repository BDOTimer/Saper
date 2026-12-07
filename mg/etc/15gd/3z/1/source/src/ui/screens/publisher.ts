/**
 * ЭКРАН ИЗДАТЕЛЯ (менеджер в интерьере издательства, P4).
 *
 * Показывает готовые к продаже игры и детерминированное предложение
 * выбранного издателя (аванс, доля, порог качества). Подписание —
 * PublishingService ('publish:sign'). sync() каждый кадр обновляет деньги.
 */
import type { GameState } from '../../types.js';
import type { EventBus, GameEvents } from '../../core/events.js';
import type { RuntimeState } from '../../state/runtime.js';
import { GENRES, SCALES } from '../../data/genres.js';
import { makeOffer, publisherById } from '../../data/publishers.js';

const fmt = new Intl.NumberFormat('ru-RU');

export class PublisherScreen {
  #root: HTMLElement;
  #head: HTMLElement;
  #body: HTMLElement;
  #open = false;
  #publisherId = '';

  constructor(
    private bus: EventBus<GameEvents>,
    host: HTMLElement,
    private runtime: RuntimeState,
    private state: () => GameState,
  ) {
    this.#root = document.createElement('div');
    this.#root.className = 'panel-overlay';
    this.#root.hidden = true;
    this.#root.innerHTML = `
      <div class="panel">
        <div class="panel-head"><b id="pub-head"></b><span class="panel-esc">Esc</span></div>
        <div class="panel-body" id="pub-body"></div>
      </div>`;
    host.appendChild(this.#root);
    this.#head = this.#root.querySelector('#pub-head') as HTMLElement;
    this.#body = this.#root.querySelector('#pub-body') as HTMLElement;

    this.bus.on('ui:publisher', ({ publisherId }) => this.open(publisherId));
    this.bus.on('contract:signed', () => {
      if (this.#open) this.render();
    });
    this.bus.on('save:loaded', () => {
      if (this.#open) this.close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.#open) this.close();
    });
  }

  open(publisherId: string): void {
    if (!publisherById(publisherId)) return;
    this.#publisherId = publisherId;
    this.#open = true;
    this.runtime.modal = 'publisher';
    this.render();
    this.#root.hidden = false;
  }

  close(): void {
    if (!this.#open) return;
    this.#open = false;
    if (this.runtime.modal === 'publisher') this.runtime.modal = 'none';
    this.#root.hidden = true;
    this.bus.emit('dialogue:closed', {});
  }

  render(): void {
    const state = this.state();
    const pub = publisherById(this.#publisherId);
    if (!pub) return;
    this.#head.textContent = pub.name;

    const ready = state.games.filter((g) => g.status === 'ready');
    const mine = state.contracts.filter((c) => c.publisherId === pub.id);

    const parts: string[] = [];
    parts.push(`<div class="panel-money" id="pub-money"></div>`);
    parts.push(
      `<div class="panel-note">${pub.minQuality >= 50 ? 'Премиальный издатель: платим больше, но требуем качество от ' + pub.minQuality + '.' : 'Издатель входного уровня: возьмём игру качеством от ' + pub.minQuality + ', аванс скромнее.'}</div>`,
    );

    if (!ready.length) {
      parts.push(`<div class="panel-empty">Готовых игр нет. Сделайте игру в цехе — и приходите с ней.</div>`);
    } else {
      for (const g of ready) {
        const offer = makeOffer(pub, g.quality, g.scale, state.reputation);
        const ok = g.quality >= offer.minQuality;
        parts.push(`
          <div class="offer-card">
            <div class="offer-head"><b>«${escapeHtml(g.title)}»</b><span>${GENRES[g.genreId].label} · ${SCALES[g.scale].label}</span></div>
            <div class="offer-quality">Качество: <b class="${ok ? 'q-good' : 'q-bad'}">${g.quality}/100</b> ${ok ? '' : `(порог ${offer.minQuality})`}</div>
            <div class="offer-facts">
              <span>Аванс: <b>${fmt.format(offer.advance)} ₽</b></span>
              <span>Доля издателя: <b>${Math.round(offer.royaltyPct * 100)}%</b></span>
              <span>Продажи: <b>${SCALES[g.scale].salesDays} дн.</b></span>
            </div>
            ${ok ? `<button class="btn btn-primary" data-sign="${g.id}" data-pub="${pub.id}">Подписать контракт</button>` : `<div class="offer-refuse">Издатель отказался: качество не дотягивает до ${offer.minQuality}.</div>`}
          </div>`);
      }
    }

    if (mine.length) {
      parts.push(`<div class="panel-title">Ваши контракты с этим издателем</div>`);
      for (const c of mine) {
        const g = state.games.find((x) => x.id === c.gameId);
        if (!g) continue;
        const earned = state.sales
          .filter((s) => s.gameId === g.id)
          .reduce((sum, s) => sum + s.gross - s.publisherCut, 0);
        parts.push(`
          <div class="contract-row">
            <b>«${escapeHtml(g.title)}»</b>
            <span>${statusLabel(c.status, g.salesDaysLeft)} · earned ${fmt.format(earned)} ₽</span>
          </div>`);
      }
    }

    this.#body.innerHTML = parts.join('');
    const moneyEl = this.#body.querySelector('#pub-money');
    if (moneyEl) {
      moneyEl.textContent = `${fmt.format(Math.round(state.money))} ₽`;
      (moneyEl as HTMLElement).classList.toggle('money-neg', state.money < 0);
    }

    for (const btn of [...this.#body.querySelectorAll('button[data-sign]')] as HTMLButtonElement[]) {
      btn.addEventListener('click', () => {
        this.bus.emit('publish:sign', {
          gameId: btn.dataset.sign ?? '',
          publisherId: btn.dataset.pub ?? '',
        });
      });
    }
  }

  frame(state: GameState): void {
    if (!this.#open) return;
    const moneyEl = this.#body.querySelector('#pub-money');
    if (moneyEl) {
      moneyEl.textContent = `${fmt.format(Math.round(state.money))} ₽`;
      (moneyEl as HTMLElement).classList.toggle('money-neg', state.money < 0);
    }
  }
}

function statusLabel(status: string, salesDaysLeft: number): string {
  if (status === 'paid') return 'продажи завершены';
  if (status === 'signed') return `в продаже, ${salesDaysLeft} дн.`;
  return status;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
