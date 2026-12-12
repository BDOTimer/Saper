/// pers.js
/// Инкапсулирует все состояния игрока (профиль/метрики).
/// Используется в модуле g-start-loop.html.
/// ---
/// Хранение:
///     - Перс находиться в {indexGalaxy, indexStar} 🔔
///     - Загрузка важных данных в/из профиля [profile-store.js] — позже.
///     - Пока: значения по умолчанию в конструкторе.
/// ---
/// События:
///     - (пока нет)
/// ---
/// Поведение:
///     - load()/save() — заглушки для будущей интеграции с profile-store.
///     - Доступ из любой точки игры = GAME.pers.indexGalaxy / GAME.pers.indexStar (через get).

class Pers
{
    // Приватные поля
    #indexGalaxy;
    #indexStar;
    #seedGalaxy;
    #seedStar;

    constructor(options = {})
    {
        this.name = "?name";

        const u = options.universe ?? null; this.universe = u;

        console.assert(u != null);

        // --- Метрики игрока ---
        this.credits = options.credits ?? 1000;
        this.kills   = options.kills   ?? 0;
        this.sector  = options.sector  ?? { x: 0, y: 0 };

        // --- Навигация (приватные) ---
        this.#indexGalaxy = options.indexGalaxy ?? 0;
        this.#indexStar   = options.indexStar   ?? 0;
        this.#seedGalaxy  = u.getGalaxySeed(this.#indexGalaxy);
        this.#seedStar    = u.getStarSeed  (this.#indexGalaxy, this.#indexStar);

        this.dataStar    = options.dataStar ?? null;

        // --- Жизненный статус ---
        this.dead = options.dead ?? false;
    }

    // --- Геттеры для приватных полей ---
    get indexGalaxy() { return this.#indexGalaxy; }
    get indexStar()   { return this.#indexStar; }
    get seedGalaxy()  { return this.#seedGalaxy; }
    get seedStar()    { return this.#seedStar; }

    // --- Позиция после Гипер-прыжка ---
    setPositionJump()
    {
        const root = typeof window !== "undefined" ? window : globalThis;
        const GJ = root.GJ;
        const Settings = (GJ && GJ.get("Settings")) || root.Settings;
        const GAME = (GJ && GJ.get("GAME")) || root.GAME;
        if (!GAME || !GAME.camera) return;

        if(Settings && Settings.isTestDockToStation)
        {   GAME.camera.position  .set(0, 0, 1000);
            GAME.camera.quaternion.set(0, 0, 0, 1);
        }
        else
        {   const FO = (GJ && GJ.get("FO")) || root.FO;
            const Game = (GJ && GJ.get("Game")) || root.Game;
            const v = FO.math.getRandomPointOnSphere(17000);
            GAME.camera.position.set(v.x, v.y, v.z);
            //camera.lookAt(0,0,0);
            if (Game) Game.randomQuatCamera(GAME.camera);
        }
    }

    getScore()
    {
        return this.kills;
    }

    // --- Сеттеры индексов (сиды пересчитываются автоматически) ---

    /// Установка индекса галактики. Пересчитывает seedGalaxy и seedStar.
    set indexGalaxy(i)
    {
        if (!Number.isInteger(i) || i < 0)
            throw new RangeError('indexGalaxy must be a non-negative integer');

        this.#indexGalaxy = i;
        this.#seedGalaxy  = this.universe.getGalaxySeed(i);
        this.#seedStar    = this.universe.getStarSeed(i, this.#indexStar);

        this.universe.go2Galaxy(i);
    }

    /// Установка индекса звезды. Пересчитывает seedStar.
    set indexStar(i)
    {
        if (!Number.isInteger(i) || i < 0)
            throw new RangeError('indexStar must be a non-negative integer');

        this.#indexStar = i;
        this.#seedStar  = this.universe.getStarSeed(this.#indexGalaxy, i);

        this.universe.go2Star(i);
    }

    /// Сброс метрик игрока после смерти / рестарта
    reset()
    {
        // this.kills  = 0;
        this.dead   = false;
        // credits сохраняем — это накопление игрока
    }

    toJSON()
    {
        return {
            indexGalaxy: this.#indexGalaxy,
            indexStar  : this.#indexStar,
            seedGalaxy : this.#seedGalaxy,
            seedStar   : this.#seedStar,
        };
    }

    fromJSON(data)
    {
        if (!data || typeof data !== 'object') return false;

        const ig = data.indexGalaxy;
        const is = data.indexStar;
        const sg = data.seedGalaxy;
        const ss = data.seedStar;

        if (!Number.isInteger(ig) || ig < 0 ||
            !Number.isInteger(is) || is < 0
        )   throw new RangeError('Storage error');

        this.#indexGalaxy = ig;
        this.#indexStar   = is;
        this.#seedGalaxy  = sg;
        this.#seedStar    = ss;

        return true;
    }
}

if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = Pers;
} else {
    window.Pers = Pers;
}