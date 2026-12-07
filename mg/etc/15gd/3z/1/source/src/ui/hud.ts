/**
 * HUD — HTML-оверлей поверх canvas (никакого DOM в рендере).
 * P0: деньги, день/время, энергия, отладочная строка (fps/позиция/скорость),
 * подсказка управления и тосты через EventBus.
 */
import type { GameState } from '../types.js';
import type { EventBus, GameEvents } from '../core/events.js';
import { CONFIG } from '../data/config.js';
import { currentQuest, QUEST_DONE_TEXT } from '../systems/quests.js';
import { Minimap } from './minimap.js';

const moneyFormat = new Intl.NumberFormat('ru-RU');

export class Hud {
  #root: HTMLElement;
  #moneyEl: HTMLElement;
  #dayEl: HTMLElement;
  #clockEl: HTMLElement;
  #energyEl: HTMLElement;
  #teamEl: HTMLElement;
  #repEl: HTMLElement;
  #questEl: HTMLElement;
  #debugEl: HTMLElement;
  #toastsEl: HTMLElement;
  #promptEl: HTMLElement;
  #promptLabelEl: HTMLElement;
  #minimap: Minimap;

  // fps: скользящее усреднение за окно CONFIG.hud.fpsWindowSec
  #fpsFrames = 0;
  #fpsTime = 0;
  #fpsValue = 0;

  constructor(bus: EventBus<GameEvents>, host: HTMLElement) {
    this.#root = document.createElement('div');
    this.#root.className = 'hud';
    this.#root.innerHTML = `
      <div class="hud-panel">
        <div class="hud-row"><span class="hud-label">День</span><b id="hud-day">1</b><span id="hud-clock" class="hud-clock">09:00</span></div>
        <div class="hud-row"><span class="hud-label">Деньги</span><b id="hud-money">—</b></div>
        <div class="hud-row"><span class="hud-label">Энергия</span><b id="hud-energy">100</b></div>
        <div class="hud-row"><span class="hud-label">Команда</span><b id="hud-team">0</b></div>
        <div class="hud-row"><span class="hud-label">Репутация</span><b id="hud-rep">10</b></div>
      </div>
      <div class="hud-title">Мастерская Игр — 26 <span class="hud-badge">Alpha 0.6 · экономика</span></div>
      <div class="hud-hint">WASD — движение · Shift — бег · E — взаимодействие · Сон — кровать дома · F9/F10 — сейв/лоад</div>
      <div class="hud-quest" id="hud-quest"><span class="hud-quest-label">Цель</span><span id="hud-quest-text"></span></div>
      <div class="hud-debug" id="hud-debug">— fps</div>
      <div class="hud-prompt" id="hud-prompt" hidden><span class="hud-key">E</span><span id="hud-prompt-label"></span></div>
      <div class="hud-minimap"><canvas id="minimap"></canvas></div>
      <div class="hud-toasts" id="hud-toasts"></div>
    `;
    host.appendChild(this.#root);

    this.#moneyEl = this.#root.querySelector('#hud-money') as HTMLElement;
    this.#dayEl = this.#root.querySelector('#hud-day') as HTMLElement;
    this.#clockEl = this.#root.querySelector('#hud-clock') as HTMLElement;
    this.#energyEl = this.#root.querySelector('#hud-energy') as HTMLElement;
    this.#teamEl = this.#root.querySelector('#hud-team') as HTMLElement;
    this.#repEl = this.#root.querySelector('#hud-rep') as HTMLElement;
    this.#questEl = this.#root.querySelector('#hud-quest-text') as HTMLElement;
    this.#debugEl = this.#root.querySelector('#hud-debug') as HTMLElement;
    this.#toastsEl = this.#root.querySelector('#hud-toasts') as HTMLElement;
    this.#promptEl = this.#root.querySelector('#hud-prompt') as HTMLElement;
    this.#promptLabelEl = this.#root.querySelector('#hud-prompt-label') as HTMLElement;

    const minimapCanvas = this.#root.querySelector('#minimap') as HTMLCanvasElement;
    this.#minimap = new Minimap(minimapCanvas);

    bus.on('notify', ({ text, kind }) => this.toast(text, kind));
    bus.on('save:written', ({ at }) => this.toast(`Сохранено ${new Date(at).toLocaleTimeString('ru-RU')}`, 'good'));
    bus.on('interact:target', ({ target }) => {
      this.#promptEl.hidden = !target;
      if (target) this.#promptLabelEl.textContent = target.label;
    });
  }

  /** Вызывается каждый кадр после рендера. */
  sync(dt: number, state: GameState): void {
    this.#fpsFrames++;
    this.#fpsTime += dt;
    if (this.#fpsTime >= CONFIG.hud.fpsWindowSec) {
      this.#fpsValue = Math.round(this.#fpsFrames / this.#fpsTime);
      this.#fpsFrames = 0;
      this.#fpsTime = 0;
    }

    this.#moneyEl.textContent = `${moneyFormat.format(state.money)} ₽`;
    this.#moneyEl.classList.toggle('hud-money-neg', state.money < 0);
    this.#dayEl.textContent = String(state.time.day);
    this.#clockEl.textContent = formatClock(state.time.minutes);
    this.#energyEl.textContent = String(Math.round(state.energy));
    this.#energyEl.classList.toggle('hud-energy-low', state.energy < CONFIG.time.runEnergyFloor);
    this.#teamEl.textContent = String(state.team.length);
    this.#repEl.textContent = String(Math.round(state.reputation));

    const quest = currentQuest(state);
    const questText = quest ? quest.text : QUEST_DONE_TEXT;
    if (this.#questEl.textContent !== questText) this.#questEl.textContent = questText;

    const p = state.player;
    this.#debugEl.textContent =
      `${this.#fpsValue} fps · x ${p.pos.x.toFixed(1)} · z ${p.pos.z.toFixed(1)} · ` +
      `${p.speed > 0 ? (p.moveMode === 'run' ? 'бег' : 'шаг') : 'стоит'} · ${state.scene}`;

    this.#minimap.sync(state);
  }

  toast(text: string, kind: 'info' | 'good' | 'warn' = 'info'): void {
    const el = document.createElement('div');
    el.className = `hud-toast hud-toast-${kind}`;
    el.textContent = text;
    this.#toastsEl.appendChild(el);
    window.setTimeout(() => el.remove(), 2600);
  }
}

function formatClock(minutes: number): string {
  const total = Math.floor(minutes);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
