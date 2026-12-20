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

    // ----------------------------------------------------
    //  Модель юнита игрока (пилот корабля)
    // ----------------------------------------------------

    /// Процедурная модель пилота: руки, ноги, шлем, анимация ходьбы.
    /// Возвращает { root, parts, eye, update(dt, time, speed), reset(), dispose() }.
    static createModel(options = {})
    {
        const T = (typeof THREE !== "undefined" && THREE)
            ? THREE
            : (typeof window !== "undefined" ? window.THREE : null);
        if (!T) throw new Error("Pers.createModel: THREE не найден");

        const C = Object.assign({
            suit: 0xd2d9de,
            accent: 0xe8731c,
            gear: 0x262c33,
            metal: 0x9aa5ae,
            helmet: 0xe6ecef,
            visor: 0x0a1a24,
            visorGlow: 0x123a4a,
            glow: 0x66e0ff,
        }, options.colors || {});

        const mkMat = (color, roughness, metalness, extra) =>
            new T.MeshStandardMaterial(Object.assign({ color, roughness, metalness }, extra || {}));

        const suitMat   = mkMat(C.suit, 0.82, 0.04);
        const accentMat = mkMat(C.accent, 0.6, 0.08);
        const gearMat   = mkMat(C.gear, 0.72, 0.22);
        const metalMat  = mkMat(C.metal, 0.38, 0.75);
        const helmetMat = mkMat(C.helmet, 0.3, 0.3);
        const visorMat  = mkMat(C.visor, 0.12, 0.9, { emissive: C.visorGlow, emissiveIntensity: 0.6 });
        const glowMat   = mkMat(C.glow, 0.4, 0.1, { emissive: C.glow, emissiveIntensity: 1.6 });

        const root = new T.Group();
        root.name = "PersUnit";

        const add = (parent, geometry, mat, pos, opts = {}) => {
            const mesh = new T.Mesh(geometry, mat);
            if (pos) mesh.position.set(pos[0] || 0, pos[1] || 0, pos[2] || 0);
            if (opts.rot) mesh.rotation.set(opts.rot[0] || 0, opts.rot[1] || 0, opts.rot[2] || 0);
            if (opts.scale !== undefined) {
                if (typeof opts.scale === "number") mesh.scale.setScalar(opts.scale);
                else mesh.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
            }
            if (opts.name) mesh.name = opts.name;
            parent.add(mesh);
            return mesh;
        };

        const group = (parent, pos, name) => {
            const g = new T.Group();
            if (name) g.name = name;
            if (pos) g.position.set(pos[0] || 0, pos[1] || 0, pos[2] || 0);
            parent.add(g);
            return g;
        };

        // --- Скелет ---
        const rig   = group(root, null, "rig");
        const chest = group(rig, [0, 1.06, 0], "chest");
        const head  = group(chest, [0, 0.59, 0], "head");
        const eye   = group(chest, [0, 0.61, -0.13], "eye");

        // --- Таз и пояс ---
        add(rig, new T.SphereGeometry(0.16, 16, 12), suitMat, [0, 0.97, 0], { scale: [1.05, 0.72, 0.72], name: "pelvis" });
        add(rig, new T.CylinderGeometry(0.174, 0.176, 0.055, 18), gearMat, [0, 1.07, 0], { scale: [1, 1, 0.72], name: "belt" });
        add(rig, new T.BoxGeometry(0.07, 0.045, 0.022), metalMat, [0, 1.07, -0.127], { name: "buckle" });

        // --- Торс, жилет, рюкзак ---
        add(chest, new T.CapsuleGeometry(0.165, 0.14, 6, 16), suitMat, [0, 0.24, 0], { scale: [1.12, 1, 0.68], name: "torso" });
        add(chest, new T.CapsuleGeometry(0.182, 0.075, 6, 18), accentMat, [0, 0.23, 0], { scale: [1.05, 0.98, 0.7], name: "vest" });
        add(chest, new T.BoxGeometry(0.024, 0.36, 0.014), gearMat, [0, 0.23, -0.131], { name: "zipper" });
        add(chest, new T.BoxGeometry(0.034, 0.13, 0.014), gearMat, [-0.10, 0.23, -0.108], { name: "strapL" });
        add(chest, new T.BoxGeometry(0.034, 0.13, 0.014), gearMat, [0.10, 0.23, -0.108], { name: "strapR" });
        add(chest, new T.BoxGeometry(0.075, 0.05, 0.02), gearMat, [-0.088, 0.335, -0.103], { name: "badge" });
        add(chest, new T.BoxGeometry(0.036, 0.012, 0.014), glowMat, [-0.088, 0.372, -0.079], { name: "badgeLed" });
        add(chest, new T.BoxGeometry(0.25, 0.30, 0.12), gearMat, [0, 0.24, 0.165], { name: "backpack" });
        add(chest, new T.BoxGeometry(0.16, 0.055, 0.085), metalMat, [0, 0.41, 0.155], { name: "backpackTop" });
        add(chest, new T.CapsuleGeometry(0.03, 0.14, 4, 10), metalMat, [-0.085, 0.25, 0.238], { name: "tankL" });
        add(chest, new T.CapsuleGeometry(0.03, 0.14, 4, 10), metalMat, [0.085, 0.25, 0.238], { name: "tankR" });
        add(chest, new T.BoxGeometry(0.05, 0.018, 0.012), glowMat, [0.075, 0.35, 0.229], { name: "backpackLed" });
        add(chest, new T.CylinderGeometry(0.052, 0.062, 0.10, 12), gearMat, [0, 0.475, 0.005], { name: "neck" });

        // --- Голова / шлем ---
        add(head, new T.SphereGeometry(0.145, 20, 16), helmetMat, [0, 0, 0], { scale: [0.98, 1.06, 1.02], name: "helmet" });
        add(head, new T.SphereGeometry(0.132, 20, 12), visorMat, [0, -0.004, -0.074], { scale: [0.92, 0.56, 0.62], name: "visor" });
        const crestGeo = new T.TorusGeometry(0.143, 0.011, 8, 22, Math.PI * 0.72);
        crestGeo.rotateZ(Math.PI * 0.28);
        crestGeo.rotateY(Math.PI / 2);
        add(head, crestGeo, accentMat, [0, 0, 0], { scale: [1, 1.06, 1.02], name: "helmetCrest" });
        add(head, new T.CylinderGeometry(0.036, 0.036, 0.022, 14), gearMat, [-0.141, -0.005, 0.005], { rot: [0, 0, Math.PI / 2], name: "earPodL" });
        add(head, new T.CylinderGeometry(0.036, 0.036, 0.022, 14), gearMat, [0.141, -0.005, 0.005], { rot: [0, 0, Math.PI / 2], name: "earPodR" });
        add(head, new T.CylinderGeometry(0.0045, 0.006, 0.11, 6), gearMat, [0.15, 0.085, 0.045], { rot: [0, 0, -0.12], name: "antenna" });
        add(head, new T.SphereGeometry(0.009, 8, 6), glowMat, [0.157, 0.141, 0.045], { name: "antennaTip" });

        // --- Руки ---
        const makeArm = (side) => {
            const s = side;
            const shoulder = group(chest, [0.245 * s, 0.365, 0], s < 0 ? "shoulderL" : "shoulderR");
            shoulder.rotation.z = 0.12 * s;
            add(shoulder, new T.SphereGeometry(0.078, 12, 10), accentMat, [0, 0.005, 0], { scale: [1.08, 0.86, 1.0], name: "shoulderPad" });
            add(shoulder, new T.CapsuleGeometry(0.055, 0.20, 5, 10), suitMat, [0, -0.14, 0], { name: "upperArm" });
            const elbow = group(shoulder, [0, -0.285, 0], s < 0 ? "elbowL" : "elbowR");
            add(elbow, new T.CapsuleGeometry(0.048, 0.19, 5, 10), suitMat, [0, -0.135, 0], { name: "forearm" });
            add(elbow, new T.CylinderGeometry(0.053, 0.056, 0.04, 12), gearMat, [0, -0.255, 0], { name: "gloveCuff" });
            add(elbow, new T.SphereGeometry(0.05, 12, 10), gearMat, [0, -0.305, 0], { scale: [0.85, 1.2, 1.05], name: "glove" });
            return { shoulder, elbow };
        };
        const armL = makeArm(-1);
        const armR = makeArm(1);

        // --- Ноги ---
        const bootGeo = new T.CapsuleGeometry(0.058, 0.13, 5, 12);
        bootGeo.rotateX(Math.PI / 2);
        bootGeo.scale(1, 0.82, 1);
        const makeLeg = (side) => {
            const s = side;
            const leg = group(rig, [0.105 * s, 0.93, 0], s < 0 ? "legL" : "legR");
            add(leg, new T.CapsuleGeometry(0.072, 0.27, 5, 12), suitMat, [0, -0.21, 0], { scale: [1, 1, 1.04], name: "thigh" });
            add(leg, new T.CylinderGeometry(0.076, 0.079, 0.038, 14), accentMat, [0, -0.30, 0], { scale: [1, 1, 1.06], name: "thighStripe" });
            const knee = group(leg, [0, -0.42, 0], s < 0 ? "kneeL" : "kneeR");
            add(knee, new T.CapsuleGeometry(0.056, 0.25, 5, 10), suitMat, [0, -0.18, 0], { name: "shin" });
            add(knee, new T.SphereGeometry(0.064, 12, 10), gearMat, [0, -0.015, -0.052], { scale: [1.0, 1.12, 0.72], name: "kneePad" });
            const foot = group(knee, [0, -0.37, 0], s < 0 ? "footL" : "footR");
            add(foot, new T.CylinderGeometry(0.06, 0.067, 0.075, 12), gearMat, [0, 0, 0.004], { name: "bootCuff" });
            add(foot, bootGeo, gearMat, [0, -0.076, -0.055], { name: "boot" });
            add(foot, new T.BoxGeometry(0.115, 0.028, 0.27), gearMat, [0, -0.121, -0.06], { name: "sole" });
            return { leg, knee, foot };
        };
        const legL = makeLeg(-1);
        const legR = makeLeg(1);

        const parts = {
            rig, chest, head, eye,
            pelvis: rig.getObjectByName("pelvis"),
            legL: legL.leg, legR: legR.leg,
            kneeL: legL.knee, kneeR: legR.knee,
            footL: legL.foot, footR: legR.foot,
            armL: armL.shoulder, armR: armR.shoulder,
            elbowL: armL.elbow, elbowR: armR.elbow,
        };

        // --- Анимация ходьбы ---
        let phase = 0;
        let blend = 0;

        const update = (dt, time = 0, speed = 0) => {
            const d = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
            const sp = Math.abs(Number(speed) || 0);
            const target = sp > 0.03 ? 1 : 0;
            blend += (target - blend) * Math.min(1, d * 9);
            phase += d * (Number(speed) || 0) * 4.4;

            const t = Number(time) || 0;
            const s = Math.sin(phase);
            const c = Math.cos(phase);
            const power = 0.86 + 0.14 * Math.min(sp / 1.7, 1.5);
            const hipAmp = 0.5 * power;
            const hipL = hipAmp * s * blend;
            const hipR = -hipL;
            const kneeAmp = 0.92 * power;
            const flexL = Math.pow(Math.max(0, c), 1.25);
            const flexR = Math.pow(Math.max(0, -c), 1.25);
            const kneeL = -(0.05 + kneeAmp * flexL * blend);
            const kneeR = -(0.05 + kneeAmp * flexR * blend);

            parts.legL.rotation.x = hipL;
            parts.legR.rotation.x = hipR;
            parts.kneeL.rotation.x = kneeL;
            parts.kneeR.rotation.x = kneeR;
            parts.footL.rotation.x = 0.02 - 0.6 * (hipL + kneeL + 0.05);
            parts.footR.rotation.x = 0.02 - 0.6 * (hipR + kneeR + 0.05);

            const idle = 1 - blend;
            const breathe = Math.sin(t * 1.6) * idle;
            const armAmp = 0.62 * power;
            const swL = -s * blend;
            const swR = s * blend;
            parts.armL.rotation.x = 0.05 + armAmp * swL;
            parts.armR.rotation.x = 0.05 + armAmp * swR;
            parts.elbowL.rotation.x = 0.24 + blend * (0.10 + 0.42 * Math.max(0, swL)) + 0.02 * breathe;
            parts.elbowR.rotation.x = 0.24 + blend * (0.10 + 0.42 * Math.max(0, swR)) + 0.02 * breathe;

            parts.chest.rotation.y = 0.13 * s * blend;
            parts.chest.rotation.x = 0.035 * blend + 0.012 * breathe;
            parts.head.rotation.y = -0.11 * s * blend;
            parts.head.rotation.x = -0.02 * blend;

            parts.rig.position.x = 0.014 * s * blend;
            parts.rig.position.y = -0.028 * s * s * blend + 0.004 * breathe;
        };

        const reset = () => {
            phase = 0;
            blend = 0;
            update(0, 0, 0);
        };

        update(0, 0, 0);

        const dispose = () => {
            const geos = new Set();
            const mats = new Set();
            root.traverse((o) => {
                if (o.geometry) geos.add(o.geometry);
                if (o.material) {
                    const list = Array.isArray(o.material) ? o.material : [o.material];
                    for (let i = 0; i < list.length; i++) if (list[i]) mats.add(list[i]);
                }
            });
            geos.forEach((g) => g.dispose());
            mats.forEach((m) => m.dispose());
        };

        return { root, parts, eye, update, reset, dispose };
    }

    makeModel(options = {})
    {
        return Pers.createModel(options);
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