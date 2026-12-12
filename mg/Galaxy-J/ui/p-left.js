//  ui/p-left.js
//
//  PanelLeft - выдвигающаяся панель слева экрана.
//
//  API:
//      PANEL_L.open() / close() / toggle() / isOpen()
//      PANEL_L.addSection(title[, opts])  - создать суб-панель, вернуть body
//      PANEL_L.mount(node[, opts])        - положить DOM-узел на панель
//      PANEL_L.unmount(node)              - убрать DOM-узел с панели
//      PANEL_L.clear()                    - очистить содержимое
//      PANEL_L.destroy()                  - убрать панель со страницы
//
//  Пример:
//      import { PANEL_L } from './ui/p-left.js';
//      PANEL_L.addSection('ЗВУК').appendChild(somePanelElement);

class PanelLeft
{
    constructor(cfg = {})
    {
        this.cfg = Object.assign({
            width     : 360,
            zIndex    : 95,
            title     : 'ПАНЕЛЬ',
            tabLabel  : 'ПАНЕЛЬ',
            closeLabel: 'ЗАДВИНУТЬ ПАНЕЛЬ ВЛЕВО',
            startOpen : false,
        }, cfg);

        this.root    = null;
        this.panel   = null;
        this.card    = null;
        this.tab     = null;
        this.content = null;

        this._open    = false;
        this._built   = false;
        this._sections = new Map();

        this._onKeyDown = (event) =>
        {
            if (event.key === 'Escape' && this._open) this.close();
        };
    }

    /* ----------------------------- построение ----------------------------- */

    _ensure()
    {
        if (this._built) return this;
        if (typeof document === 'undefined') return this;

        if (!document.body)
        {
            document.addEventListener('DOMContentLoaded', () => this._ensure(), { once: true });
            return this;
        }

        this._built = true;
        this._injectStyles();

        const root = document.createElement('div');
        root.id = 'p-left-root';
        root.className = 'p-left-root';

        const panel = document.createElement('aside');
        panel.id = 'p-left-panel';
        panel.className = 'p-left-panel';
        panel.setAttribute('aria-label', this.cfg.title);

        const card = document.createElement('div');
        card.className = 'p-left-card';
        card.setAttribute('aria-hidden', 'true');
        card.setAttribute('inert', '');

        const head = document.createElement('div');
        head.className = 'p-left-head';

        const led = document.createElement('i');
        led.className = 'p-left-led';

        const title = document.createElement('span');
        title.className = 'p-left-title';
        title.textContent = this.cfg.title;

        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'p-left-close';
        close.textContent = this.cfg.closeLabel;

        head.appendChild(led);
        head.appendChild(title);
        head.appendChild(close);

        const content = document.createElement('div');
        content.id = 'p-left-content';
        content.className = 'p-left-content';

        card.appendChild(head);
        card.appendChild(content);

        const tab = document.createElement('button');
        tab.type = 'button';
        tab.id = 'p-left-tab';
        tab.className = 'p-left-tab';
        tab.setAttribute('aria-label', 'Открыть панель');
        tab.setAttribute('aria-expanded', 'false');

        const tabText = document.createElement('span');
        tabText.className = 'p-left-tab__text';
        tabText.textContent = this.cfg.tabLabel;
        tab.appendChild(tabText);

        panel.appendChild(card);
        panel.appendChild(tab);
        root.appendChild(panel);
        document.body.appendChild(root);

        tab.addEventListener('click', () => this.toggle());
        close.addEventListener('click', () => this.close());
        document.addEventListener('keydown', this._onKeyDown);

        this.root    = root;
        this.panel   = panel;
        this.card    = card;
        this.tab     = tab;
        this.content = content;

        if (this.cfg.startOpen) this.open();
        return this;
    }

    /* ------------------------------ состояние ----------------------------- */

    open()
    {
        this._ensure();
        if (!this.root || this._open) return this;

        this._open = true;
        this.root.classList.add('is-open');
        if (this.card)
        {
            this.card.removeAttribute('inert');
            this.card.setAttribute('aria-hidden', 'false');
        }
        this.tab.setAttribute('aria-expanded', 'true');
        this.tab.setAttribute('aria-label', 'Закрыть панель');
        return this;
    }

    close()
    {
        if (!this.root || !this._open) return this;

        this._open = false;
        this.root.classList.remove('is-open');
        if (this.card)
        {
            this.card.setAttribute('inert', '');
            this.card.setAttribute('aria-hidden', 'true');
        }
        this.tab.setAttribute('aria-expanded', 'false');
        this.tab.setAttribute('aria-label', 'Открыть панель');
        return this;
    }

    toggle()
    {
        return this._open ? this.close() : this.open();
    }

    isOpen()
    {
        return this._open;
    }

    /* ------------------------------ содержимое ---------------------------- */

    addSection(title, opts = {})
    {
        this._ensure();

        const section = document.createElement('section');
        section.className = 'p-left-section';

        if (title)
        {
            const head = document.createElement('div');
            head.className = 'p-left-section__title';
            head.textContent = title;
            section.appendChild(head);
        }

        const body = document.createElement('div');
        body.className = 'p-left-section__body';
        if (opts.id) body.id = opts.id;
        section.appendChild(body);

        this.content.appendChild(section);

        if (opts.key) this._sections.set(opts.key, body);
        return body;
    }

    mount(node, opts = {})
    {
        this._ensure();
        const host = opts.title ? this.addSection(opts.title, opts) : this.content;
        if (node) host.appendChild(node);
        return node;
    }

    unmount(node)
    {
        if (node && node.parentNode) node.parentNode.removeChild(node);
        return this;
    }

    clear()
    {
        if (this.content) this.content.textContent = '';
        this._sections.clear();
        return this;
    }

    destroy()
    {
        document.removeEventListener('keydown', this._onKeyDown);

        if (this.root && this.root.parentNode)
            this.root.parentNode.removeChild(this.root);

        this.root    = null;
        this.panel   = null;
        this.card    = null;
        this.tab     = null;
        this.content = null;
        this._open   = false;
        this._built  = false;
        this._sections.clear();

        const styles = document.getElementById('p-left-styles');
        if (styles && styles.parentNode) styles.parentNode.removeChild(styles);
    }

    /* -------------------------------- стили ------------------------------- */

    _injectStyles()
    {
        if (document.getElementById('p-left-styles')) return;

        const style = document.createElement('style');
        style.id = 'p-left-styles';
        style.textContent = `
    #p-left-root {
      position: fixed;
      inset: 0;
      z-index: ${this.cfg.zIndex};
      pointer-events: none;
      font-family: "Share Tech Mono", "Courier New", monospace;
      color: #33ff88;
      text-shadow: 0 0 6px rgba(0, 255, 136, 0.45);
      user-select: none;
      -webkit-user-select: none;
    }

    #p-left-panel {
      position: absolute;
      left: 0;
      top: 50%;
      width: min(${this.cfg.width}px, 88vw);
      max-height: calc(100vh - 48px);
      transform: translate(-100%, -50%);
      transition: transform 0.38s cubic-bezier(0.2, 0.75, 0.25, 1);
      pointer-events: none;
      display: flex;
      flex-direction: column;
      will-change: transform;
    }
    #p-left-root.is-open #p-left-panel {
      transform: translate(0, -50%);
      pointer-events: auto;
    }

    #p-left-card {
      display: flex;
      flex-direction: column;
      min-height: 180px;
      max-height: inherit;
      border-radius: 18px;
      border: 1px solid rgba(51, 255, 136, 0.5);
      background:
        repeating-linear-gradient(
          0deg,
          rgba(0, 255, 136, 0.03) 0 1px,
          transparent 1px 3px
        ),
        radial-gradient(ellipse at 0% 0%,
          rgba(51, 255, 136, 0.12) 0%,
          transparent 55%),
        linear-gradient(180deg,
          rgba(4, 31, 17, 0.70) 0%,
          rgba(0, 10, 5, 0.70) 100%);
      -webkit-backdrop-filter: blur(7px);
      backdrop-filter: blur(7px);
      box-shadow:
        0 0 0 1px rgba(0, 255, 136, 0.08),
        0 18px 44px -12px rgba(0, 0, 0, 0.85),
        0 0 46px -8px rgba(0, 255, 136, 0.28),
        inset 0 1px 0 rgba(170, 255, 210, 0.12),
        inset 0 0 40px rgba(0, 255, 136, 0.04);
      overflow: hidden;
    }

    #p-left-tab {
      position: absolute;
      right: -34px;
      top: 50%;
      transform: translateY(-50%);
      width: 34px;
      min-height: 112px;
      padding: 10px 5px;
      border: 1px solid rgba(51, 255, 136, 0.5);
      border-left: 0;
      border-radius: 0 12px 12px 0;
      background:
        linear-gradient(180deg,
          rgba(4, 31, 17, 0.70) 0%,
          rgba(0, 10, 5, 0.70) 100%);
      color: #a8ffd0;
      font-family: inherit;
      font-size: 10px;
      letter-spacing: 2px;
      cursor: pointer;
      pointer-events: auto;
      writing-mode: vertical-rl;
      text-orientation: mixed;
      text-shadow: 0 0 6px rgba(0, 255, 136, 0.6);
      box-shadow:
        0 0 20px -4px rgba(0, 255, 136, 0.35),
        inset 0 0 14px rgba(0, 255, 136, 0.06);
      transition: color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
    }
    #p-left-tab:hover,
    #p-left-root.is-open #p-left-tab {
      color: #f4ffe8;
      background:
        linear-gradient(180deg,
          rgba(6, 48, 26, 0.82) 0%,
          rgba(1, 17, 8, 0.82) 100%);
      box-shadow:
        0 0 0 1px rgba(51, 255, 136, 0.5),
        0 0 30px -4px rgba(0, 255, 136, 0.6),
        inset 0 0 18px rgba(0, 255, 136, 0.12);
    }
    #p-left-tab:focus-visible {
      outline: 1px solid #f4ffe8;
      outline-offset: 2px;
    }

    .p-left-head {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 12px;
      border-bottom: 1px solid rgba(0, 255, 136, 0.2);
      background: rgba(0, 0, 0, 0.22);
    }
    .p-left-led {
      flex: 0 0 auto;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, #dffff0, #37ff92 45%, #0a7f42 95%);
      box-shadow:
        0 0 6px rgba(0, 255, 136, 0.95),
        0 0 14px rgba(0, 255, 136, 0.4);
    }
    .p-left-title {
      font-size: 11px;
      letter-spacing: 3px;
      color: #baffd6;
      text-shadow: 0 0 8px rgba(0, 255, 136, 0.7);
      white-space: nowrap;
    }
    .p-left-close {
      margin-left: auto;
      padding: 4px 7px;
      border-radius: 5px;
      border: 1px solid rgba(51, 255, 136, 0.42);
      background: rgba(0, 0, 0, 0.32);
      color: #a8ffd0;
      font-family: inherit;
      font-size: 8px;
      letter-spacing: 1.1px;
      white-space: nowrap;
      cursor: pointer;
      text-shadow: 0 0 5px rgba(0, 255, 136, 0.5);
      transition: color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
    }
    .p-left-close:hover {
      color: #f4ffe8;
      border-color: rgba(51, 255, 136, 0.85);
      box-shadow: 0 0 16px -3px rgba(0, 255, 136, 0.6);
    }

    .p-left-content {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      scrollbar-width: thin;
      scrollbar-color: rgba(51, 255, 136, 0.45) rgba(0, 0, 0, 0.3);
    }
    .p-left-content::-webkit-scrollbar {
      width: 6px;
    }
    .p-left-content::-webkit-scrollbar-track {
      background: rgba(0, 0, 0, 0.3);
    }
    .p-left-content::-webkit-scrollbar-thumb {
      background: rgba(51, 255, 136, 0.45);
      border-radius: 3px;
    }

    .p-left-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .p-left-section__title {
      padding: 0 2px 6px;
      border-bottom: 1px solid rgba(0, 255, 136, 0.14);
      color: rgba(168, 255, 208, 0.75);
      font-size: 9px;
      letter-spacing: 2px;
    }
    .p-left-section__body {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    @media (max-width: 600px) {
      #p-left-panel { width: min(${this.cfg.width}px, 92vw); }
      #p-left-tab { right: -30px; width: 30px; min-height: 96px; font-size: 9px; }
      .p-left-close { font-size: 7px; letter-spacing: 0.8px; }
    }
        `;
        document.head.appendChild(style);
    }
}

export const PANEL_L = new PanelLeft();

if (typeof window !== 'undefined')
{
    window.PANEL_L = PANEL_L;
    if (window.GJ) window.GJ.export("PANEL_L", PANEL_L);
}
