//  snd/!snd-center.js
//
//  SoundFonCenter — единый центр управления фоновым звуком.
//
//  Задачи:
//    • единый вход для g-mus-fon.js (MusFon1) и radio-overlay.js (RadioOverlay);
//    • команда 'start-radio' и другие команды через SNDFON.cmd(...);
//    • собственный экранный пульт, оформленный по аналогии с radio-overlay.js
//      (плашка, Play/Stop, mute, громкость, ссылка на радиостанцию);
//    • ленивая загрузка зависимостей: если g-mus-fon.js / radio-overlay.js
//      ещё не подключены на странице, класс сам подгрузит их из соседних папок;
//    • плавная смена источников: старая мелодия затухает (cfg.fadeOut),
//      затем тишина cfg.melodyGapMin..Max секунд (по умолчанию 3–7),
//      затем новая мелодия плавно нарастает (cfg.fadeIn).
//
//  Быстрый старт:
//      const { SNDFON } = await import('./snd/!snd-center.js');
//      SNDFON.cmd('start-radio');
//      SNDFON.cmd('start-music:calm');
//      SNDFON.cmd('stop');
//
//  API:
//      cmd(command[, arg])   — единая команда: 'start-radio', 'stop-radio',
//                              'start-music[:тип]', 'signal:тип', 'stop',
//                              'pause', 'resume', 'toggle', 'volume:0..1|%',
//                              'mute', 'unmute', 'toggle-mute', 'ui:on|off',
//                              'info'
//      startRadio(url?)      — включить радио (поток по умолчанию — Cassiopeia)
//      stopRadio()           — поставить радио на паузу
//      startMusic(type?)     — включить фоновую музыку (тип из g-mus-fon.js)
//      useLocalMusic(obj)    — подключить внешнюю «встроенную» мелодию
//                              (например, AudioManager из g-menu.html)
//      signal(type)          — сигнал музыкальной машине (как MusFon1.signal)
//      stopMusic()           — погасить музыку
//      stopAll()             — погасить всё
//      pause() / resume()    — пауза / продолжение текущего источника
//      toggle()              — ON/OFF текущего/последнего источника
//      setVolume(v)          — общая громкость 0..1 (музыка + радио)
//      setMuted(flag) / toggleMute()
//      info()                — текущее состояние
//      sync()                — подхватить уже играющую музыку MusFon1
//      showUI(flag)          — показать/скрыть пульт
//      attachTo(container)   — встроить пульт в панель/контейнер
//      detach()              — вернуть обычное fixed-позиционирование
//      element               — DOM-элемент пульта
//      destroy()             — остановить и убрать пульт/таймеры
//
//  Для страниц с HUD можно задать глобальную конфигурацию ДО импорта:
//      window.SNDFON_CONFIG = { scale: 1, volume: 0.3 };
//      import { SNDFON } from './snd/!snd-center.js';
//      SNDFON.sync();
//
//  Размещение внутри выдвижной панели (g-start-loop.html):
//      import { PANEL_L } from './ui/p-left.js';
//      SNDFON.attachTo(PANEL_L.addSection('ЗВУК'));
'use strict';

const MUS_URL = new URL('g-mus-fon.js', import.meta.url);
const RADIO_URL = new URL('../js/radio-overlay.js?v=3', import.meta.url);

const DEFAULTS = {
    radioUrl   : 'https://stream.cassiopeia-station.ru:5015/stream',
    radioLabel : 'Радио «Cassiopeia Station»',
    siteUrl    : 'https://cassiopeia-station.ru/',
    position   : 'bottom-right', // bottom-right | bottom-left | top-right | top-left | center | hud-top
    scale      : 0.45,
    zIndex     : 2147482000,
    ui         : true,
    volume     : 0.7,            // 0..1
    musicDefault: 'calm',
    fadeOut    : 1.5,            // сек — плавное затухание старой мелодии
    fadeIn     : 2.0,            // сек — плавное нарастание новой мелодии
    melodyGapMin: 3,             // сек — минимум тишины между мелодиями
    melodyGapMax: 7,             // сек — максимум тишины между мелодиями
    localMusic : null,           // внешняя встроенная мелодия (AudioManager)
    localLabel : 'МЕЛОДИЯ',
    localVolumeScale: 0.2,       // доля общей громкости для встроенной мелодии
};

const POSITIONS = ['bottom-right', 'bottom-left', 'top-right', 'top-left', 'center', 'hud-top'];

const ORIGINS = {
    'bottom-right': '100% 100%',
    'bottom-left' : '0% 100%',
    'top-right'   : '100% 0%',
    'top-left'    : '0% 0%',
    'center'      : 'center center',
    'hud-top'     : '0% 50%',
};

function clamp01(v)
{
    v = Number(v);
    if (isNaN(v)) return 0;
    return Math.max(0, Math.min(1, v));
}

class SoundFonCenter
{
    constructor(cfg = {})
    {
        this.cfg = Object.assign({}, DEFAULTS, cfg);
        if (POSITIONS.indexOf(this.cfg.position) === -1)
            this.cfg.position = DEFAULTS.position;

        /* ----------------------------- СОСТОЯНИЕ ----------------------------- */
        this.mode       = 'off';   // off | music | radio
        this.paused     = false;
        this.lastMode   = 'radio';
        this.volume     = clamp01(this.cfg.volume);
        this.muted      = false;
        this.musicType  = this.cfg.musicDefault;

        this._musicPromise = null; // промис загрузки g-mus-fon.js
        this._musicHooked  = false;
        this._radioPromise = null; // промис загрузки radio-overlay.js
        this._radioApi     = null;
        this._pendingRadio = false;
        this._unlockBound  = false;
        this._parkToken    = 0;

        /* ---------------- ПЛАВНЫЕ ПЕРЕХОДЫ МЕЖДУ МЕЛОДИЯМИ ------------------ */
        this._radioGain = 1;      // текущий коэффициент громкости радио 0..1
        this._localGain = 1;      // текущий коэффициент встроенной мелодии 0..1
        this._radioFade = null;   // setInterval фейда радио
        this._localFade = null;   // setInterval фейда встроенной мелодии
        this._xToken    = 0;      // токен отмены отложенного старта
        this._xTimer    = null;   // setTimeout тишины/фейда

        this.localMusic = this.cfg.localMusic || null;

        this._ui     = null;
        this._host   = null;
        this._timer  = null;

        this._buildUI();

        if (typeof window !== 'undefined')
            this._timer = window.setInterval(() => this._render(), 800);

        if (this.localMusic)
            this.useLocalMusic(this.localMusic);
    }

    /* ══════════════════════════════════════════════════════════════════════
       ЕДИНЫЙ ВХОД — КОМАНДЫ
       ══════════════════════════════════════════════════════════════════════ */

    /**
     * Единая команда центра.
     * Формат: 'имя' или 'имя:аргумент'.
     */
    cmd(command, arg)
    {
        const raw = String(command === undefined || command === null ? '' : command)
            .trim();
        if (!raw) return this;

        const sep  = raw.indexOf(':');
        const name = (sep === -1 ? raw : raw.slice(0, sep)).toLowerCase();
        const rest = sep === -1 ? arg : raw.slice(sep + 1);

        switch (name)
        {
            case 'start-radio':
            case 'radio':
                this.startRadio(rest || undefined);
                break;

            case 'stop-radio':
                this.stopRadio();
                break;

            case 'start-music':
            case 'start-fon':
            case 'music':
                this.startMusic(rest || undefined);
                break;

            case 'signal':
                this.signal(rest || this.cfg.musicDefault);
                break;

            case 'stop':
            case 'stop-all':
                this.stopAll();
                break;

            case 'pause':
                this.pause();
                break;

            case 'play':
            case 'resume':
                this.resume();
                break;

            case 'toggle':
                this.toggle();
                break;

            case 'volume':
            {
                let v = Number(rest);
                if (!isNaN(v))
                {
                    if (v > 1) v /= 100;      // 'volume:70' = 70 %
                    this.setVolume(v);
                }
                break;
            }

            case 'mute':
                this.setMuted(true);
                break;

            case 'unmute':
                this.setMuted(false);
                break;

            case 'toggle-mute':
                this.toggleMute();
                break;

            case 'ui':
                this.showUI(!(rest === 'off' || rest === '0' || rest === 'false'));
                break;

            case 'sync':
                this.sync();
                break;

            case 'info':
                return this.info();

            default:
                console.warn('[SoundFonCenter] неизвестная команда: ' + command);
        }

        return this;
    }

    /* ══════════════════════════════════════════════════════════════════════
       РАДИО (radio-overlay.js)
       ══════════════════════════════════════════════════════════════════════ */

    /** Включить радио. url — опциональная замена потока. */
    startRadio(url)
    {
        this.lastMode = 'radio';
        this._rememberMusicType();
        this._cancelPark();

        const audio   = this._radioAudio();
        const playing = !!(audio && !audio.paused);

        // Уже звучит то же радио — не перезапускаем поток.
        if (this.mode === 'radio' && !this.paused && playing &&
            (!url || audio.src === url))
        {
            this._render();
            return this;
        }

        // Старую мелодию плавно гасим; затем тишина и плавный вход радио.
        this._beginTransition('radio', () =>
        {
            const token = this._xToken;

            this._ensureRadio(url)
                .then((api) =>
                {
                    if (token !== this._xToken) return;

                    const ra = api.getAudioElement ? api.getAudioElement() : null;

                    if (url && ra && ra.src !== url)
                    {
                        ra.src = url;
                        if (ra.load) ra.load();
                    }

                    this._radioGain = 0;
                    if (api.setVolume) api.setVolume(0);

                    this.mode   = 'radio';
                    this.paused = false;
                    this._playRadio();
                    this._parkExternal();
                    this._fadeRadioTo(1, this.cfg.fadeIn);
                    this._render();
                })
                .catch((err) => this._error('радио', err));
        });

        this._parkExternal();
        return this;
    }

    /** Поставить радио на паузу (поток остаётся подключённым). */
    stopRadio()
    {
        this._cancelTransition();
        this._pendingRadio = false;

        this._fadeRadioTo(0, this.cfg.fadeOut, () =>
        {
            this._pauseRadio();
            this._radioGain = 1;
            this._applyVolume();
            this._render();
        });

        if (this.mode === 'radio')
        {
            this.mode   = 'off';
            this.paused = false;
        }
        this._render();
        return this;
    }

    /* ══════════════════════════════════════════════════════════════════════
       МУЗЫКА (g-mus-fon.js)
       ══════════════════════════════════════════════════════════════════════ */

    /** Включить фоновую музыку: встроенную мелодию или тип из g-mus-fon.js. */
    startMusic(type)
    {
        const t = type || this.musicType || this.cfg.musicDefault;

        this.lastMode = 'music';
        this._cancelPark();

        if (this._hasLocalMusic())
        {
            const audio = this.localMusic.audio;

            // Эта мелодия уже звучит — не перезапускаем.
            if (this.mode === 'music' && !this.paused && audio && !audio.paused)
            {
                this.musicType = t;
                this._render();
                return this;
            }

            // Пауза центра на встроенной мелодии — продолжаем плавно.
            if (this.mode === 'music' && this.paused && audio)
            {
                this.musicType = t;
                this.paused    = false;
                this._cancelTransition();
                this._startLocalMusicFade();
                this._render();
                return this;
            }
        }
        else
        {
            const mf = (typeof window !== 'undefined') ? window.MusFon1 : null;
            if (mf && mf.info && this.mode === 'music' && !this.paused)
            {
                const inf = mf.info();
                if (inf.state === 'playing' && inf.type === t)
                {
                    this.musicType = t;
                    this._render();
                    return this; // этот тип уже играет
                }
            }
        }

        // Переключение: затухание → тишина 3–7 с → плавный вход новой мелодии.
        this._beginTransition('music', () =>
        {
            const token = this._xToken;

            if (this._hasLocalMusic())
            {
                this.musicType = t;
                this._startLocalMusicFade();
                this._render();
                return;
            }

            this._ensureMusic()
                .then((mf) =>
                {
                    if (token !== this._xToken) return;

                    this.musicType = t;
                    try { mf.cfg.fadeIn = this.cfg.fadeIn; } catch (err) { /* ignore */ }
                    mf.setVolume(this._effectiveVolume());
                    mf.start(t);
                    this.mode   = 'music';
                    this.paused = false;
                    this._parkExternal();
                    this._render();
                })
                .catch((err) => this._error('музыка', err));
        });

        this.musicType = t;
        return this;
    }

    /** Сигнал музыкальной машине (совместим с MusFon1.signal). */
    signal(type)
    {
        return this.startMusic(type || this.cfg.musicDefault);
    }

    /** Погасить музыку. */
    stopMusic()
    {
        this._cancelPark();
        this._cancelTransition();
        this._fadeOutMusic(this.cfg.fadeOut);

        if (this.mode === 'music')
        {
            this.mode   = 'off';
            this.paused = false;
        }
        this._render();
        return this;
    }

    /** Погасить всё: и музыку, и радио. */
    stopAll()
    {
        this._cancelPark();
        this._cancelTransition();
        this._fadeOutAllSources(this.cfg.fadeOut);

        this.mode   = 'off';
        this.paused = false;
        this._render();
        return this;
    }

    /* ══════════════════════════════════════════════════════════════════════
       ПАУЗА / ПРОДОЛЖЕНИЕ / ПЕРЕКЛЮЧАТЕЛЬ
       ══════════════════════════════════════════════════════════════════════ */

    pause()
    {
        this._cancelTransition();
        this._pendingRadio = false;

        // Гасим возможные фейды и сразу ставим полную громкость для resume().
        this._stopLocalFade();
        this._stopRadioFade();
        this._localGain = 1;
        this._radioGain = 1;

        // Пауза может прийти в середине перехода, когда звучат оба источника.
        this._pauseRadio();
        this._pauseLocal();

        const mf = (typeof window !== 'undefined') ? window.MusFon1 : null;
        if (mf && mf._act && !mf._act.paused && mf.pause)
            mf.pause();

        this._applyVolume();
        this.paused = true;
        this._render();
        return this;
    }

    resume()
    {
        if (this.mode === 'off') return this.toggle();

        this.paused = false;
        this._cancelTransition();

        if (this.mode === 'radio')
        {
            this._radioGain = 0;
            this._playRadio();
            this._fadeRadioTo(1, this.cfg.fadeIn);
        }
        else if (this.mode === 'music')
        {
            if (this._hasLocalMusic())
            {
                const audio = this.localMusic.audio;
                if (audio && !audio.paused)
                    this._applyVolume();
                else
                    this._startLocalMusicFade();
            }
            else if (window.MusFon1 && window.MusFon1.resume)
            {
                window.MusFon1.resume();
            }
        }

        this._render();
        return this;
    }

    /** Play/Stop: выключено — включает последний источник, включено — глушит. */
    toggle()
    {
        if (this.mode === 'off')
            return this.lastMode === 'music' ? this.startMusic() : this.startRadio();

        return this.stopAll();
    }

    /* ══════════════════════════════════════════════════════════════════════
       ГРОМКОСТЬ / MUTE (общие для музыки и радио)
       ══════════════════════════════════════════════════════════════════════ */

    setVolume(v)
    {
        this.volume = clamp01(v);
        this._applyVolume();
        this._render();
        return this;
    }

    getVolume() { return this.volume; }

    setMuted(flag)
    {
        this.muted = !!flag;
        this._applyVolume();
        this._render();
        return this;
    }

    toggleMute() { return this.setMuted(!this.muted); }

    /* ══════════════════════════════════════════════════════════════════════
       ИНФОРМАЦИЯ / UI
       ══════════════════════════════════════════════════════════════════════ */

    info()
    {
        const mf = (typeof window !== 'undefined') ? window.MusFon1 : null;
        return {
            mode      : this.mode,
            paused    : this.paused,
            volume    : this.volume,
            muted     : this.muted,
            musicType : this.musicType,
            local     : this._hasLocalMusic(),
            music     : (mf && mf.info) ? mf.info() : null,
            radioUrl  : this.cfg.radioUrl,
        };
    }

    /**
     * Подключить внешнюю «встроенную мелодию» (например, AudioManager
     * из g-menu.html). После подключения источник «ФОН» управляет ей,
     * а не библиотекой g-mus-fon.js.
     */
    useLocalMusic(provider, opts = {})
    {
        this.localMusic = provider || null;

        if (opts.label) this.cfg.localLabel = opts.label;
        if (opts.volumeScale !== undefined)
            this.cfg.localVolumeScale = clamp01(opts.volumeScale);

        this._hookLocal();
        this._applyVolume();
        this._render();
        return this;
    }

    /**
     * Синхронизировать пульт с уже звучащей музыкой MusFon1.
     * Нужно на страницах (например, g-start-loop.html), где игра
     * запускает мелодию напрямую: пульт сразу покажет MUSIC, а не OFF.
     */
    sync()
    {
        const mf = (typeof window !== 'undefined') ? window.MusFon1 : null;
        if (!mf) return this;

        this._hookMusic();

        const inf = (mf.info ? mf.info() : null) || null;
        const act = mf._act || null;
        const alive = !!(act &&
            (mf.state === 'playing' || mf.state === 'switching' || mf.state === 'gap'));

        if (alive && (this.mode === 'off' || this.mode === 'music'))
        {
            this.mode     = 'music';
            this.lastMode = 'music';
            this.paused   = !!act.paused;
            if (inf && inf.type) this.musicType = inf.type;
        }
        else if (this.mode === 'music' && !this._hasLocalMusic() &&
                 mf.state === 'silent')
        {
            this.mode   = 'off';
            this.paused = false;
        }

        this._applyVolume();
        this._render();
        return this;
    }

    showUI(flag)
    {
        if (this._ui) this._ui.overlay.style.display = flag ? '' : 'none';
        return this;
    }

    /** DOM-элемент пульта (null, если UI отключён). */
    get element()
    {
        return this._ui ? this._ui.overlay : null;
    }

    /**
     * Разместить пульт внутри внешней панели/контейнера
     * (например, ui/p-left.js). Позиция из cfg при этом не используется.
     */
    attachTo(container)
    {
        if (typeof container === 'string')
            container = document.querySelector(container);
        if (!container) return this;

        this._buildUI();
        const ui = this._ui;
        if (!ui) return this;

        this._host = container;
        ui.overlay.classList.remove('pos-' + this.cfg.position);
        ui.overlay.classList.add('pos-hosted');
        ui.panel.style.transform = 'none';
        ui.panel.style.transformOrigin = '50% 0%';
        container.appendChild(ui.overlay);

        this._render();
        return this;
    }

    /** Вернуть пульт к стандартному fixed-позиционированию. */
    detach()
    {
        if (!this._ui) return this;

        this._host = null;
        this._ui.overlay.classList.remove('pos-hosted');
        this._ui.overlay.classList.add('pos-' + this.cfg.position);
        this._ui.panel.style.transform = 'scale(' + this.cfg.scale + ')';
        this._ui.panel.style.transformOrigin =
            ORIGINS[this.cfg.position] || 'center center';

        if (typeof document !== 'undefined' && document.body)
            document.body.appendChild(this._ui.overlay);

        this._render();
        return this;
    }

    destroy()
    {
        this._cancelTransition();
        this._stopLocalFade();
        this._stopRadioFade();
        this._pendingRadio = false;
        this._localGain = 1;
        this._radioGain = 1;
        this._pauseLocal();
        this._pauseRadio();
        if (typeof window !== 'undefined' && window.MusFon1 && window.MusFon1.stop)
            window.MusFon1.stop(0);

        this.mode   = 'off';
        this.paused = false;

        if (this._timer)
        {
            clearInterval(this._timer);
            this._timer = null;
        }

        if (this._ui)
        {
            if (this._ui.overlay.parentNode)
                this._ui.overlay.parentNode.removeChild(this._ui.overlay);
            this._ui = null;
        }

        const st = document.getElementById('sndfon-styles');
        if (st && st.parentNode) st.parentNode.removeChild(st);

        if (typeof window !== 'undefined' && window.SNDFON === this)
            delete window.SNDFON;
    }

    /* ══════════════════════════════════════════════════════════════════════
       ВНУТРЕННЯЯ КУХНЯ — ЗАВИСИМОСТИ
       ══════════════════════════════════════════════════════════════════════ */

    _ensureMusic()
    {
        if (typeof window === 'undefined')
            return Promise.reject(new Error('нет window'));

        if (window.MusFon1)
        {
            this._hookMusic();
            return Promise.resolve(window.MusFon1);
        }

        if (!this._musicPromise)
        {
            this._musicPromise = this._loadScript(MUS_URL.href)
                .then(() => this._waitFor(() => window.MusFon1, 4000))
                .then((mf) =>
                {
                    this._hookMusic();
                    return mf;
                })
                .catch((err) =>
                {
                    this._musicPromise = null;
                    throw err;
                });
        }

        return this._musicPromise;
    }

    _ensureRadio(url)
    {
        if (typeof window === 'undefined')
            return Promise.reject(new Error('нет window'));

        if (window.RadioOverlay)
        {
            this._radioApi = window.RadioOverlay;
            this._hookRadio();
            return Promise.resolve(window.RadioOverlay);
        }

        if (!this._radioPromise)
        {
            if (!window.RadioOverlayConfig)
            {
                window.RadioOverlayConfig = {
                    volume  : Math.round(this._effectiveVolume() * 100),
                    position: 'bottom-right',
                };
            }

            this._radioPromise = this._loadScript(RADIO_URL.href)
                .then(() => this._waitFor(() => window.RadioOverlay, 4000))
                .then((api) =>
                {
                    this._radioApi = api;
                    this._hookRadio();
                    return api;
                })
                .catch((err) =>
                {
                    this._radioPromise = null;
                    throw err;
                });
        }

        return this._radioPromise;
    }

    _loadScript(url)
    {
        return new Promise((resolve, reject) =>
        {
            const s = document.createElement('script');
            s.src   = url;
            s.async = true;
            s.dataset.sndfon = '1';
            s.onload  = () => resolve();
            s.onerror = () => reject(new Error('не загрузился ' + url));
            (document.head || document.documentElement).appendChild(s);
        });
    }

    _waitFor(getter, timeoutMs)
    {
        return new Promise((resolve, reject) =>
        {
            const t0 = Date.now();
            const tick = () =>
            {
                const v = getter();
                if (v) return resolve(v);
                if (Date.now() - t0 > timeoutMs)
                    return reject(new Error('таймаут ожидания зависимости'));
                setTimeout(tick, 100);
            };
            tick();
        });
    }

    _hookMusic()
    {
        if (this._musicHooked || !window.MusFon1) return;
        this._musicHooked = true;

        const mf   = window.MusFon1;
        const self = this;

        ['onTrackStart', 'onTrackEnd', 'onGap'].forEach((prop) =>
        {
            const prev = mf[prop];
            mf[prop] = function ()
            {
                if (prop === 'onGap')
                {
                    // Между мелодиями — случайная тишина 3–7 секунд.
                    try { mf.cfg.pauseT = self._randomGap(); }
                    catch (err) { /* ignore */ }
                }

                if (typeof prev === 'function')
                {
                    try { prev.apply(mf, arguments); } catch (err) { /* ignore */ }
                }
                self._render();
            };
        });

        try { mf.cfg.fadeIn = this.cfg.fadeIn; }
        catch (err) { /* ignore */ }
    }

    _hookRadio()
    {
        const audio = this._radioAudio();
        if (!audio || audio._sndfonHooked) return;
        audio._sndfonHooked = true;

        audio.addEventListener('play',  () => this._render());
        audio.addEventListener('pause', () => this._render());
        audio.addEventListener('error', () => this._render());
    }

    _hasLocalMusic()
    {
        return !!(this.localMusic && typeof this.localMusic === 'object');
    }

    _localVolume()
    {
        return clamp01(this._effectiveVolume() * this.cfg.localVolumeScale);
    }

    _pauseLocal()
    {
        if (!this._hasLocalMusic() || typeof this.localMusic.pause !== 'function')
            return;
        try { this.localMusic.pause(); } catch (err) { /* ignore */ }
    }

    _hookLocal()
    {
        if (!this._hasLocalMusic()) return;

        const audio = this.localMusic.audio;
        if (!audio || audio._sndfonLocalHooked) return;
        audio._sndfonLocalHooked = true;

        audio.addEventListener('play', () =>
        {
            this._applyVolume();
            this._render();
        });
        audio.addEventListener('pause', () => this._render());
    }

    _rememberMusicType()
    {
        const mf = window.MusFon1;
        if (mf && mf.info)
        {
            const inf = mf.info();
            if (inf && inf.type) this.musicType = inf.type;
        }
    }

    _radioAudio()
    {
        const api = this._radioApi ||
            (typeof window !== 'undefined' ? window.RadioOverlay : null);
        return (api && api.getAudioElement) ? api.getAudioElement() : null;
    }

    _playRadio()
    {
        const audio = this._radioAudio();
        if (!audio) return;

        const p = audio.play();
        if (p && p.catch)
        {
            p.catch((err) =>
            {
                if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError'))
                {
                    this._pendingRadio = true;
                    this._bindUnlock();
                }
                else
                {
                    this._error('радио', err);
                }
                this._render();
            });
        }
    }

    _pauseRadio()
    {
        const audio = this._radioAudio();
        if (audio)
        {
            try { audio.pause(); } catch (err) { /* ignore */ }
        }
    }

    /** Обход autoplay-блокировки: повтор запуска после первого жеста. */
    _bindUnlock()
    {
        if (this._unlockBound || typeof document === 'undefined') return;
        this._unlockBound = true;

        const unlock = () =>
        {
            this._unlockBound = false;
            ['pointerdown', 'keydown', 'touchstart'].forEach((e) =>
                document.removeEventListener(e, unlock));

            if (this._pendingRadio)
            {
                this._pendingRadio = false;
                this._playRadio();
            }
        };

        ['pointerdown', 'keydown', 'touchstart'].forEach((e) =>
            document.addEventListener(e, unlock, { passive: true }));
    }

    _effectiveVolume()
    {
        return this.muted ? 0 : this.volume;
    }

    _applyVolume()
    {
        const v = clamp01(this._effectiveVolume());

        if (window.MusFon1 && window.MusFon1.setVolume)
            window.MusFon1.setVolume(v);

        const api = this._radioApi ||
            (typeof window !== 'undefined' ? window.RadioOverlay : null);
        if (api && api.setVolume)
            api.setVolume(Math.round(v * clamp01(this._radioGain) * 100));

        if (this._hasLocalMusic() && this.localMusic.setVolume)
            this.localMusic.setVolume(clamp01(v * this.cfg.localVolumeScale *
                                               clamp01(this._localGain)));

        const audio = this._radioAudio();
        if (audio && audio.muted)
            audio.muted = false; // mute центра реализован громкостью
    }

    /* ══════════════════════════════════════════════════════════════════════
       ПЛАВНЫЕ ПЕРЕХОДЫ: затухание → тишина 3–7 с → нарастание
       ══════════════════════════════════════════════════════════════════════ */

    /** Случайная пауза тишины между мелодиями (cfg.melodyGapMin..Max). */
    _randomGap()
    {
        const a = Math.max(0, Number(this.cfg.melodyGapMin) || 0);
        const b = Math.max(a, Number(this.cfg.melodyGapMax) || a);
        return a + Math.random() * (b - a);
    }

    /** Что из мелодий реально звучит сейчас: 'local' | 'mus' | null. */
    _musicSourceKind()
    {
        if (this._hasLocalMusic())
        {
            const audio = this.localMusic.audio;
            if (audio && !audio.paused) return 'local';
        }

        // MusFon1.state до первого старта тоже 'playing', поэтому
        // ориентируемся на реально звучащий канал, а не на info().state.
        const mf = (typeof window !== 'undefined') ? window.MusFon1 : null;
        if (mf && mf._act && !mf._act.paused) return 'mus';

        return null;
    }

    _radioPlaying()
    {
        const audio = this._radioAudio();
        return !!(audio && !audio.paused);
    }

    /** Отменить отложенный старт перехода («последний выигрывает»). */
    _cancelTransition()
    {
        this._xToken++;
        if (this._xTimer)
        {
            clearTimeout(this._xTimer);
            this._xTimer = null;
        }
    }

    /**
     * Общий сценарий смены источника:
     *  1) старый источник плавно затухает (cfg.fadeOut);
     *  2) если до этого звучал источник — тишина cfg.melodyGapMin..Max;
     *  3) новый источник плавно нарастает (cfg.fadeIn).
     */
    _beginTransition(mode, startFn)
    {
        const hadSource = this._musicSourceKind() !== null || this._radioPlaying();
        const fadeSec   = Math.max(0, Number(this.cfg.fadeOut) || 0);

        this._cancelTransition();
        const token = this._xToken;

        this.mode   = mode;
        this.paused = false;
        this._render();

        this._fadeOutAllSources(fadeSec);

        const gapSec = hadSource ? this._randomGap() : 0;
        const waitMs = hadSource ? (fadeSec + gapSec) * 1000 + 40 : 0;

        const run = () =>
        {
            if (token !== this._xToken) return;
            this._xTimer = null;
            startFn();
            this._render();
        };

        if (waitMs > 0)
            this._xTimer = setTimeout(run, waitMs);
        else
            run();
    }

    /** Плавно погасить только музыку (встроенную или MusFon1). */
    _fadeOutMusic(sec)
    {
        if (typeof window !== 'undefined' && window.MusFon1 && window.MusFon1.stop)
            window.MusFon1.stop(sec);

        const audio = this._hasLocalMusic() ? this.localMusic.audio : null;

        if (audio && !audio.paused)
        {
            this._fadeLocalTo(0, sec, () =>
            {
                this._pauseLocal();
                this._localGain = 1;
                this._applyVolume();
                this._render();
            });
        }
        else
        {
            this._stopLocalFade();
            this._pauseLocal();
            this._localGain = 1;
            this._applyVolume();
        }
    }

    /** Плавно погасить всё: музыку и радио. */
    _fadeOutAllSources(sec)
    {
        this._fadeOutMusic(sec);

        const audio = this._radioAudio();

        if (audio && !audio.paused)
        {
            this._pendingRadio = false;
            this._fadeRadioTo(0, sec, () =>
            {
                this._pauseRadio();
                this._radioGain = 1;
                this._applyVolume();
                this._render();
            });
        }
        else
        {
            this._pendingRadio = false;
            this._stopRadioFade();
            this._radioGain = 1;
            this._applyVolume();
        }
    }

    /** Запустить встроенную мелодию с нуля громкости и плавно поднять. */
    _startLocalMusicFade()
    {
        if (!this._hasLocalMusic()) return;

        this._stopLocalFade();
        this._localGain = 0;

        if (this.localMusic.setVolume)
            this.localMusic.setVolume(0);

        try
        {
            if (this.localMusic.play) this.localMusic.play();
        }
        catch (err) { this._error('встроенная мелодия', err); }

        this._fadeLocalTo(1, this.cfg.fadeIn);
    }

    /** Плавно изменить коэффициент громкости встроенной мелодии. */
    _fadeLocalTo(target, sec, done)
    {
        this._stopLocalFade();

        target = clamp01(target);
        sec    = Math.max(0, Number(sec) || 0);

        const from = clamp01(this._localGain);

        if (!this._hasLocalMusic() || sec === 0 || from === target)
        {
            this._localGain = target;
            this._applyVolume();
            if (done) done();
            return;
        }

        const dt    = 50; // шаг, мс
        const steps = Math.max(1, Math.round(sec * 1000 / dt));
        let   n     = 0;

        this._localFade = setInterval(() =>
        {
            n++;
            const k = Math.min(1, n / steps);
            this._localGain = clamp01(from + (target - from) * k);
            this._applyVolume();

            if (k >= 1)
            {
                this._stopLocalFade();
                if (done) done();
            }
        }, dt);
    }

    /** Плавно изменить коэффициент громкости радио. */
    _fadeRadioTo(target, sec, done)
    {
        this._stopRadioFade();

        target = clamp01(target);
        sec    = Math.max(0, Number(sec) || 0);

        const from = clamp01(this._radioGain);

        if (sec === 0 || from === target)
        {
            this._radioGain = target;
            this._applyVolume();
            if (done) done();
            return;
        }

        const dt    = 50;
        const steps = Math.max(1, Math.round(sec * 1000 / dt));
        let   n     = 0;

        this._radioFade = setInterval(() =>
        {
            n++;
            const k = Math.min(1, n / steps);
            this._radioGain = clamp01(from + (target - from) * k);
            this._applyVolume();

            if (k >= 1)
            {
                this._stopRadioFade();
                if (done) done();
            }
        }, dt);
    }

    _stopLocalFade()
    {
        if (this._localFade)
        {
            clearInterval(this._localFade);
            this._localFade = null;
        }
    }

    _stopRadioFade()
    {
        if (this._radioFade)
        {
            clearInterval(this._radioFade);
            this._radioFade = null;
        }
    }

    /**
     * g-menu держит собственную меню-музыку (window.music, AudioManager).
     * При активации центра ставим её на паузу; повторяем позже, потому что
     * первый клик по нашей кнопке может одновременно разбудить её.
     */
    /** Отменить отложенные «глушения» внешней меню-музыки. */
    _cancelPark()
    {
        this._parkToken++;
    }

    _parkExternal()
    {
        const menu = (typeof window !== 'undefined') ? window.music : null;
        if (!menu || menu === window.MusFon1 || typeof menu.pause !== 'function')
            return;

        // Встроенная мелодия g-menu — это window.music и одновременно
        // localMusic центра. Если центр её сейчас плавно гасит, не обрываем.
        const isLocal = (menu === this.localMusic);

        this._cancelPark();
        const token = this._parkToken;

        // Повторяем: первый клик по кнопке может одновременно «разбудить»
        // встроенную мелодию её собственным обработчиком AudioManager.
        const off = () =>
        {
            if (token !== this._parkToken || this.mode !== 'radio') return;
            if (isLocal && this._localFade)
                return; // идёт управляемое центром затухание — не обрываем
            try { menu.pause(); } catch (err) { /* ignore */ }
        };

        off();
        setTimeout(off, 0);
        setTimeout(off, 300);
        setTimeout(off, 900);
    }

    _error(what, err)
    {
        console.error('[SoundFonCenter] ' + what + ':', err);
    }

    /* ══════════════════════════════════════════════════════════════════════
       ЭКРАННЫЙ ПУЛЬТ (по аналогии с radio-overlay.js)
       ══════════════════════════════════════════════════════════════════════ */

    _buildUI()
    {
        if (this._ui || !this.cfg.ui) return;
        if (typeof document === 'undefined') return;

        if (!document.body)
        {
            document.addEventListener('DOMContentLoaded', () => this._buildUI(), { once: true });
            return;
        }

        this._injectStyles();

        const overlay = document.createElement('div');
        overlay.id = 'sndfon-overlay';
        overlay.className = 'pos-' + this.cfg.position;

        const panel = document.createElement('div');
        panel.className = 'sndfon-panel';
        panel.style.transformOrigin = ORIGINS[this.cfg.position] || 'center center';
        panel.style.transform = 'scale(' + this.cfg.scale + ')';

        /* ---- статус ---- */
        const status = document.createElement('div');
        status.className = 'sndfon-status';

        const dot = document.createElement('i');
        dot.className = 'sndfon-dot';

        const modeEl = document.createElement('span');
        modeEl.className = 'sndfon-mode';
        modeEl.textContent = 'OFF';

        const trackEl = document.createElement('span');
        trackEl.className = 'sndfon-track';
        trackEl.textContent = '—';

        status.appendChild(dot);
        status.appendChild(modeEl);
        status.appendChild(trackEl);

        /* ---- источники ---- */
        const srcRow = document.createElement('div');
        srcRow.className = 'sndfon-src-row';

        const btnMusic = document.createElement('button');
        btnMusic.type = 'button';
        btnMusic.className = 'sndfon-src';
        btnMusic.textContent = 'ФОН';
        btnMusic.setAttribute('aria-label', 'Фоновая музыка');

        const btnRadio = document.createElement('button');
        btnRadio.type = 'button';
        btnRadio.className = 'sndfon-src';
        btnRadio.textContent = 'РАДИО';
        btnRadio.setAttribute('aria-label', 'Радио');

        srcRow.appendChild(btnMusic);
        srcRow.appendChild(btnRadio);

        /* ---- большая кнопка Play/Stop ---- */
        const btnPlay = document.createElement('button');
        btnPlay.type = 'button';
        btnPlay.className = 'sndfon-play';
        btnPlay.setAttribute('aria-label', 'Play / Stop');

        /* ---- громкость ---- */
        const volRow = document.createElement('div');
        volRow.className = 'sndfon-vol';

        const btnMute = document.createElement('button');
        btnMute.type = 'button';
        btnMute.className = 'sndfon-mute';
        btnMute.setAttribute('aria-label', 'Mute');

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'sndfon-slider';
        slider.min = '0';
        slider.max = '100';
        slider.step = '1';
        slider.value = String(Math.round(this.volume * 100));
        slider.setAttribute('aria-label', 'Volume');

        const val = document.createElement('span');
        val.className = 'sndfon-val';
        val.textContent = Math.round(this.volume * 100) + '%';

        volRow.appendChild(btnMute);
        volRow.appendChild(slider);
        volRow.appendChild(val);

        /* ---- ссылка на радиостанцию ---- */
        const link = document.createElement('a');
        link.className = 'sndfon-link';
        link.href = this.cfg.siteUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = this.cfg.radioLabel;

        panel.appendChild(status);
        panel.appendChild(srcRow);
        panel.appendChild(btnPlay);
        panel.appendChild(volRow);
        panel.appendChild(link);
        overlay.appendChild(panel);
        document.body.appendChild(overlay);

        /* ---- события ---- */
        btnPlay.addEventListener('click', () => this.toggle());
        btnMusic.addEventListener('click', () => this.startMusic());
        btnRadio.addEventListener('click', () => this.startRadio());

        btnMute.addEventListener('click', () => this.toggleMute());

        slider.addEventListener('input', () =>
        {
            this.setVolume(Number(slider.value) / 100);
        });

        this._ui = {
            overlay, panel,
            mode: modeEl, track: trackEl, dot,
            btnMusic, btnRadio, btnPlay, btnMute, slider, val,
        };

        this._render();
    }

    _render()
    {
        const ui = this._ui;
        if (!ui) return;

        const active     = this.mode !== 'off';
        const radioAudio = this._radioAudio();
        const localAudio = this._hasLocalMusic() ? this.localMusic.audio : null;
        const paused = this.mode === 'radio'
            ? (!radioAudio || radioAudio.paused)
            : (this.mode === 'music' && localAudio)
                ? localAudio.paused
                : this.paused;

        /* статус */
        ui.mode.textContent = this.mode === 'music' ? 'MUSIC'
            : this.mode === 'radio' ? 'RADIO'
            : 'OFF';

        let track = '—';
        if (this.mode === 'music')
        {
            if (this._hasLocalMusic())
            {
                const src = localAudio && localAudio.src ? String(localAudio.src) : '';
                track = src
                    ? src.split('/').pop().split('?')[0]
                    : this.cfg.localLabel;
                if (paused) track = 'пауза';
            }
            else
            {
                const mf  = window.MusFon1;
                const inf = (mf && mf.info) ? mf.info() : null;
                if (inf && inf.state === 'gap') track = 'пауза…';
                else if (inf && inf.url)        track = inf.url.split('/').pop();
                else                            track = this.musicType;
            }
        }
        else if (this.mode === 'radio')
        {
            track = paused ? 'пауза' : 'LIVE';
        }
        ui.track.textContent = track;

        ui.overlay.classList.toggle('is-on', active);
        ui.btnPlay.classList.toggle('is-playing', active && !paused);
        ui.btnMusic.classList.toggle('is-active', this.mode === 'music');
        ui.btnRadio.classList.toggle('is-active', this.mode === 'radio');

        /* громкость / mute */
        const pct = Math.round(this.volume * 100);
        if (document.activeElement !== ui.slider)
            ui.slider.value = String(pct);
        ui.val.textContent = (this.muted ? 0 : pct) + '%';
        ui.btnMute.classList.toggle('muted', this.muted);

        /* заливка слайдера */
        const fill = (this.muted ? 0 : pct) + '%';
        ui.slider.style.background =
            'linear-gradient(90deg, #33ff88 0%, #33ff88 ' + fill +
            ', rgba(0,0,0,.4) ' + fill + ', rgba(0,0,0,.4) 100%)';
    }

    _injectStyles()
    {
        if (document.getElementById('sndfon-styles')) return;

        const style = document.createElement('style');
        style.id = 'sndfon-styles';
        style.textContent = `
    /* Прячем штатный пульт radio-overlay.js: центр — единый вход. */
    #radio-overlay { display: none !important; }

    #sndfon-overlay {
      position: fixed;
      z-index: ${this.cfg.zIndex};
      font-family: "Courier New", monospace;
      color: #33ff88;
      user-select: none;
      -webkit-user-select: none;
      pointer-events: none;
    }
    #sndfon-overlay.pos-bottom-right { right: 24px; bottom: 24px; }
    #sndfon-overlay.pos-bottom-left  { left: 24px;  bottom: 24px; }
    #sndfon-overlay.pos-top-right    { right: 24px; top: 24px; }
    #sndfon-overlay.pos-top-left     { left: 24px;  top: 24px; }
    #sndfon-overlay.pos-center       { left: 50%; top: 50%; transform: translate(-50%, -50%); }
    #sndfon-overlay.pos-hud-top      { top: 8px; left: calc(50% + 92px); }

    #sndfon-overlay .sndfon-panel {
      pointer-events: auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 13px;
      padding: 20px 24px 18px;
      border-radius: 20px;
      background:
        radial-gradient(ellipse at 50% 0%,
          rgba(51,255,136,.10) 0%,
          rgba(4,26,14,.85) 55%,
          rgba(0,0,0,.92) 100%);
      border: 1px solid rgba(51,255,136,.28);
      box-shadow:
        0 0 0 1px rgba(51,255,136,.12),
        0 18px 40px -12px rgba(0,0,0,.9),
        0 0 60px -10px rgba(0,255,136,.25),
        inset 0 1px 0 rgba(168,255,208,.10),
        inset 0 -20px 40px -20px rgba(0,255,136,.15);
      transform-origin: center center;
    }

    /* ── статус ── */
    #sndfon-overlay .sndfon-status {
      display: flex;
      align-items: center;
      gap: 8px;
      width: min(220px, 84vw);
      font-size: 12px;
      letter-spacing: 1px;
      color: #a8ffd0;
    }
    #sndfon-overlay .sndfon-dot {
      flex: 0 0 auto;
      width: 8px; height: 8px;
      border-radius: 50%;
      background: #24352b;
      box-shadow: 0 0 4px rgba(51,255,136,.15);
      transition: all .2s ease;
    }
    #sndfon-overlay.is-on .sndfon-dot {
      background: #33ff88;
      box-shadow: 0 0 12px #00ff88;
    }
    #sndfon-overlay .sndfon-mode {
      flex: 0 0 auto;
      font-weight: bold;
      text-shadow: 0 0 6px rgba(0,255,136,.6);
    }
    #sndfon-overlay .sndfon-track {
      flex: 1 1 auto;
      text-align: right;
      opacity: .8;
      font-size: 11px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* ── переключатель источников ── */
    #sndfon-overlay .sndfon-src-row {
      display: flex;
      gap: 8px;
      width: min(220px, 84vw);
    }
    #sndfon-overlay .sndfon-src {
      flex: 1 1 0;
      padding: 6px 10px;
      border-radius: 7px;
      border: 1px solid rgba(51,255,136,.45);
      background:
        radial-gradient(ellipse at 50% 0%,
          rgba(51,255,136,.08) 0%,
          rgba(4,26,14,.85) 100%);
      color: #a8ffd0;
      font-family: inherit;
      font-size: 11px;
      letter-spacing: 2px;
      cursor: pointer;
      text-shadow: 0 0 6px rgba(0,255,136,.5);
      transition: all .18s ease;
    }
    #sndfon-overlay .sndfon-src:hover {
      color: #f4ffe8;
      border-color: rgba(51,255,136,.85);
      box-shadow: 0 0 18px -4px rgba(0,255,136,.6);
    }
    #sndfon-overlay .sndfon-src.is-active {
      background: rgba(51,255,136,.25);
      color: #f4ffe8;
      box-shadow:
        0 0 0 1px rgba(51,255,136,.6),
        0 0 22px -4px rgba(0,255,136,.65);
    }

    /* ── большая зелёная кнопка ── */
    #sndfon-overlay .sndfon-play {
      width: 150px; height: 84px;
      border-radius: 50%;
      border: 2px solid #33ff88;
      background: radial-gradient(circle at 50% 40%,
        rgba(51,255,136,.28) 0%,
        rgba(4,26,14,.95) 70%);
      cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      box-shadow:
        0 0 0 1px rgba(51,255,136,.35),
        0 0 30px rgba(0,255,136,.55),
        0 0 80px rgba(0,255,136,.25),
        inset 0 0 40px rgba(0,255,136,.18);
      transition: all .2s ease;
      padding: 0;
    }
    #sndfon-overlay .sndfon-play:hover {
      box-shadow:
        0 0 0 2px rgba(51,255,136,.7),
        0 0 46px rgba(0,255,136,.8),
        0 0 110px rgba(0,255,136,.4),
        inset 0 0 60px rgba(0,255,136,.3);
    }
    #sndfon-overlay .sndfon-play:active { transform: scale(.96); }

    #sndfon-overlay .sndfon-play::before {
      content: "";
      width: 0; height: 0;
      border-left: 46px solid #a8ffd0;
      border-top: 28px solid transparent;
      border-bottom: 28px solid transparent;
      margin-left: 12px;
      filter: drop-shadow(0 0 12px #00ff88);
      transition: all .2s ease;
    }
    #sndfon-overlay .sndfon-play.is-playing::before {
      width: 36px; height: 52px;
      border: none; margin-left: 0;
      background:
        linear-gradient(#a8ffd0,#a8ffd0) left/11px 100% no-repeat,
        linear-gradient(#a8ffd0,#a8ffd0) right/11px 100% no-repeat;
      filter: drop-shadow(0 0 12px #00ff88);
    }

    /* ── громкость ── */
    #sndfon-overlay .sndfon-vol {
      display: flex;
      align-items: center;
      gap: 10px;
      width: min(220px, 84vw);
    }
    #sndfon-overlay .sndfon-mute {
      flex: 0 0 auto;
      width: 20px; height: 20px;
      display: flex; align-items: center; justify-content: center;
      position: relative;
      border: 1px solid #33ff88;
      border-radius: 4px;
      background: rgba(0,0,0,.35);
      cursor: pointer;
      padding: 0;
      box-shadow:
        0 0 0 1px rgba(51,255,136,.2),
        inset 0 0 12px rgba(0,255,136,.1);
      transition: all .18s ease;
    }
    #sndfon-overlay .sndfon-mute:hover {
      background: rgba(51,255,136,.12);
      box-shadow:
        0 0 0 1px rgba(51,255,136,.6),
        0 0 18px rgba(0,255,136,.45),
        inset 0 0 16px rgba(0,255,136,.2);
    }
    #sndfon-overlay .sndfon-mute::before {
      content: "";
      width: 9px; height: 13px;
      background: #a8ffd0;
      clip-path: polygon(0 35%, 35% 35%, 75% 0, 75% 100%, 35% 65%, 0 65%);
      filter: drop-shadow(0 0 4px #00ff88);
    }
    #sndfon-overlay .sndfon-mute::after {
      content: "";
      position: absolute;
      left: 50%; top: 50%;
      width: 14px; height: 14px;
      transform: translate(-50%, -50%);
      border: 2px solid #a8ffd0;
      border-left-color: transparent;
      border-top-color: transparent;
      border-bottom-color: transparent;
      border-radius: 50%;
      opacity: .85;
      filter: drop-shadow(0 0 4px #00ff88);
    }
    #sndfon-overlay .sndfon-mute.muted::after {
      width: 0; height: 0;
      border: none;
      border-left: 15px solid transparent;
      border-right: 15px solid transparent;
      border-top: 2px solid #ff5555;
      transform: translate(-50%,-50%) rotate(-45deg);
      border-radius: 0;
      opacity: 1;
      filter: drop-shadow(0 0 4px #ff5555);
    }
    #sndfon-overlay .sndfon-mute.muted::before {
      background: #ff5555;
      filter: drop-shadow(0 0 4px #ff5555);
    }

    #sndfon-overlay .sndfon-slider {
      flex: 1 1 auto;
      -webkit-appearance: none;
      appearance: none;
      height: 3px;
      border-radius: 2px;
      background: rgba(0,0,0,.4);
      border: 1px solid rgba(51,255,136,.35);
      box-shadow: inset 0 0 8px rgba(0,255,136,.1);
      outline: none;
      cursor: pointer;
      margin: 0;
    }
    #sndfon-overlay .sndfon-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 16px; height: 16px;
      border-radius: 2px;
      background: #a8ffd0;
      box-shadow: 0 0 10px #00ff88;
      cursor: pointer;
      transition: all .15s ease;
      margin-top: -1px;
    }
    #sndfon-overlay .sndfon-slider::-webkit-slider-thumb:hover {
      background: #f4ffe8;
      box-shadow: 0 0 18px #00ff88;
    }
    #sndfon-overlay .sndfon-slider::-moz-range-thumb {
      width: 16px; height: 16px;
      border: none;
      border-radius: 2px;
      background: #a8ffd0;
      box-shadow: 0 0 10px #00ff88;
      cursor: pointer;
    }
    #sndfon-overlay .sndfon-slider::-moz-range-track {
      height: 10px;
      border-radius: 2px;
      background: rgba(0,0,0,.4);
      border: 1px solid rgba(51,255,136,.35);
    }
    #sndfon-overlay .sndfon-slider::-moz-range-progress {
      height: 10px;
      border-radius: 2px;
      background: linear-gradient(90deg, rgba(51,255,136,.35), #33ff88);
      box-shadow: 0 0 8px rgba(0,255,136,.6);
    }

    #sndfon-overlay .sndfon-val {
      flex: 0 0 auto;
      min-width: 40px;
      text-align: right;
      font-size: 13px;
      letter-spacing: 2px;
      color: #a8ffd0;
      text-shadow: 0 0 6px rgba(0,255,136,.6);
      font-variant-numeric: tabular-nums;
    }

    /* ── ссылка на радио ── */
    #sndfon-overlay .sndfon-link {
      display: inline-block;
      margin-top: 2px;
      padding: 8px 16px;
      border-radius: 8px;
      border: 1px solid rgba(51,255,136,.45);
      background:
        radial-gradient(ellipse at 50% 0%,
          rgba(51,255,136,.10) 0%,
          rgba(4,26,14,.85) 100%);
      color: #a8ffd0;
      font-family: "Courier New", monospace;
      font-size: 13px;
      letter-spacing: 1.2px;
      text-decoration: none;
      text-shadow: 0 0 6px rgba(0,255,136,.6);
      box-shadow:
        0 0 0 1px rgba(51,255,136,.12),
        0 8px 20px -8px rgba(0,0,0,.9),
        0 0 28px -6px rgba(0,255,136,.35),
        inset 0 1px 0 rgba(168,255,208,.10);
      transition: all .2s ease;
      cursor: pointer;
      text-align: center;
    }
    #sndfon-overlay .sndfon-link:hover {
      color: #f4ffe8;
      border-color: rgba(51,255,136,.85);
      box-shadow:
        0 0 0 1px rgba(51,255,136,.6),
        0 8px 24px -8px rgba(0,0,0,.9),
        0 0 40px -4px rgba(0,255,136,.65),
        inset 0 1px 0 rgba(168,255,208,.18);
      transform: translateY(-1px);
    }
    #sndfon-overlay .sndfon-link:active {
      transform: translateY(0) scale(.98);
    }

    /* Embedded mode: pult is placed inside an external panel (ui/p-left.js). */
    #sndfon-overlay.pos-hosted {
      position: static;
      z-index: auto;
      width: 100%;
      pointer-events: auto;
    }
    #sndfon-overlay.pos-hosted .sndfon-panel {
      width: 100%;
      box-sizing: border-box;
      gap: 10px;
      padding: 14px 16px 12px;
      border-radius: 14px;
      background:
        radial-gradient(ellipse at 50% 0%,
          rgba(51,255,136,.08) 0%,
          rgba(4,26,14,.55) 55%,
          rgba(0,0,0,.60) 100%);
      box-shadow:
        inset 0 1px 0 rgba(168,255,208,.08),
        inset 0 -14px 30px -18px rgba(0,255,136,.14);
      transform: none !important;
      transform-origin: 50% 0% !important;
    }
    #sndfon-overlay.pos-hosted .sndfon-status,
    #sndfon-overlay.pos-hosted .sndfon-src-row,
    #sndfon-overlay.pos-hosted .sndfon-vol {
      width: 100%;
    }
    #sndfon-overlay.pos-hosted .sndfon-play {
      width: 108px; height: 62px;
    }
    #sndfon-overlay.pos-hosted .sndfon-play::before {
      border-left-width: 36px;
      border-top-width: 22px;
      border-bottom-width: 22px;
      margin-left: 9px;
    }
    #sndfon-overlay.pos-hosted .sndfon-play.is-playing::before {
      width: 28px; height: 40px;
      background:
        linear-gradient(#a8ffd0,#a8ffd0) left/9px 100% no-repeat,
        linear-gradient(#a8ffd0,#a8ffd0) right/9px 100% no-repeat;
    }
    #sndfon-overlay.pos-hosted .sndfon-link {
      width: 100%;
      box-sizing: border-box;
      padding: 6px 10px;
      font-size: 11px;
    }

    /* ── компактный пульт на верхней панели HUD (g-start-loop) ── */
    #sndfon-overlay.pos-hud-top .sndfon-panel {
      flex-direction: row;
      align-items: center;
      gap: 8px;
      padding: 4px 9px;
      border-radius: 12px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-status {
      width: auto;
      gap: 6px;
      font-size: 10px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-dot {
      width: 6px; height: 6px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-track {
      max-width: 110px;
      text-align: left;
      font-size: 9px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-src-row {
      width: auto;
      gap: 5px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-src {
      padding: 4px 8px;
      font-size: 9px;
      letter-spacing: 1.4px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-play {
      flex: 0 0 auto;
      width: 28px; height: 28px;
      border-width: 1px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-play::before {
      border-left: 10px solid #a8ffd0;
      border-top: 6px solid transparent;
      border-bottom: 6px solid transparent;
      margin-left: 3px;
      filter: drop-shadow(0 0 6px #00ff88);
    }
    #sndfon-overlay.pos-hud-top .sndfon-play.is-playing::before {
      width: 10px; height: 14px;
      border: none; margin-left: 0;
      background:
        linear-gradient(#a8ffd0,#a8ffd0) left/3px 100% no-repeat,
        linear-gradient(#a8ffd0,#a8ffd0) right/3px 100% no-repeat;
    }
    #sndfon-overlay.pos-hud-top .sndfon-vol {
      width: 150px;
      gap: 6px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-mute {
      width: 16px; height: 16px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-mute::before {
      width: 7px; height: 11px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-mute::after {
      width: 11px; height: 11px;
      border-width: 1.5px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-mute.muted::after {
      border: none;
      border-left: 11px solid transparent;
      border-right: 11px solid transparent;
      border-top: 2px solid #ff5555;
    }
    #sndfon-overlay.pos-hud-top .sndfon-slider {
      min-width: 40px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-val {
      min-width: 30px;
      font-size: 10px;
    }
    #sndfon-overlay.pos-hud-top .sndfon-link {
      display: none;
    }

    @media (max-width: 1600px) {
      #sndfon-overlay.pos-hud-top .sndfon-track { display: none; }
    }
    @media (max-width: 1300px) {
      #sndfon-overlay.pos-hud-top {
        top: 80px;
        left: 50%;
        transform: translateX(-50%);
      }
    }
    @media (max-width: 840px) {
      #sndfon-overlay.pos-hud-top { top: 88px; }
      #sndfon-overlay.pos-hud-top .sndfon-status { display: none; }
      #sndfon-overlay.pos-hud-top .sndfon-vol { width: 120px; }
    }
        `;
        document.head.appendChild(style);
    }
}

export { SoundFonCenter };

const AUTO_CFG = (typeof window !== 'undefined' &&
                  window.SNDFON_CONFIG &&
                  typeof window.SNDFON_CONFIG === 'object')
    ? window.SNDFON_CONFIG
    : {};

export const SNDFON = new SoundFonCenter(AUTO_CFG);

if (typeof window !== 'undefined')
{
    window.SNDFON = SNDFON;
    if (window.GJ) window.GJ.export("SNDFON", SNDFON);
}
