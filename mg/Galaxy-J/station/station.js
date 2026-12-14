// station.js — космическая станция для Elite-подобной игры
// Зависимости: THREE должен быть доступен глобально (window.THREE).
//
// Публичное API:
//   const handle = new Station(star, opts);
//   handle.group                     // THREE.Group — вся станция
//   handle.params                    // вычисленные параметры
//   handle.update(dt, time)
//   handle.getDangerLevel(playerPos) // 0..1 — для столкновений
//   handle.getLandingStatus(pos, quat) // 0 / 1 / 2
//   handle.setDockingEnabled(bool)
//   handle.isDockingEnabled()
//   handle.setOnDock(fn)
//   handle.setOnUndock(fn)
//   handle.setRotation({ rotation|quaternion|euler })
//   handle.dispose()
//
//   Коды getLandingStatus:
//     0 — ничего (далеко или не в створе)
//     1 — успешная посадка
//     2 — авария
//
//   Хранение статических хелперов:
//     Station.mulberry32(seed)
//     Station.strHash(str)
//     Station.getParams(star)
//     Station.dispose(handle) // для обратной совместимости с STATION.dispose
//
// ---
// Инкапсулирует состояние одной космической станции.
// Используется в модуле g-start-loop.html.
// ---

//const UniverseJS = require("../galaxy/universe");

class Station
{
    // ---------------------------------------------------------------
    //  Статические хелперы (не зависят от экземпляра)
    // ---------------------------------------------------------------

    static mulberry32(seed)
    {
        return function ()
        {
            seed |= 0;
            seed = (seed + 0x6d2b79f5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    static strHash(s)
    {
        let h = 2166136261;
        for (let i = 0; i < s.length; i++)
        {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    /// Вычисление параметров станции из статов звезды.
    /// Возвращает чистый объект — можно использовать и без создания Station.
    static getParams(star)
    {
        if (!star) throw new Error("Station.getParams: star is required");

        const seed =
            ((star.id | 0) * 1103515245) ^
            Station.strHash((star.name || "") + "|station");

        const rng = Station.mulberry32(seed >>> 0);

        const tech = Math.max(1, Math.min(15, star.tech | 0));

        // Общий размер станции — песчинка на фоне планеты-гиганта.
        // Числа заданы в galaxy/cosmos.js; viewer может работать без него.
        const S = (typeof COSMOS !== "undefined" && COSMOS) ? COSMOS : null;
        const num = (key, fallback) => (S && typeof S[key] === "number") ? S[key] : fallback;

        // Было 120 + tech*4 + rng*60 ≈ 124..280 — станция спорила с планетой.
        // Теперь ~20..42: при радиусе планеты 4600–5800 это примерно 1/110..1/280
        // (в среднем ~1/160) — на фоне гиганта станция читается как точка.
        const radius = num("STATION_RADIUS_BASE", 20)
            + tech * num("STATION_RADIUS_TECH", 0.5)
            + rng() * num("STATION_RADIUS_JITTER", 14);

        // Корпус
        const coreRadius = radius * 0.35;
        const ringRadius = radius * 0.9;
        const ringTube   = radius * 0.15;

        // Шлюз
        const gateRadius = radius * 0.28;
        const gateLength = radius * 0.9;
        const gateOffsetZ = -ringRadius;

        const dangerRangeFactor = 1.6;

        // Цвета
        const hullHue = 0.55 + (rng() - 0.5) * 0.15;
        const hullColor = new THREE.Color().setHSL(hullHue, 0.25, 0.35);
        const accentColor = new THREE.Color().setHSL(
            (hullHue + 0.5) % 1,
            0.9,
            0.55,
        );
        const gateColor = new THREE.Color().setHSL(
            (hullHue + 0.05) % 1,
            0.8,
            0.6,
        );

        const spinSpeed = 0.05 + rng() * 0.07;

        return {
            seed,
            radius,
            coreRadius,
            ringRadius,
            ringTube,
            gateRadius,
            gateLength,
            gateOffsetZ,
            dangerRangeFactor,
            hullColor,
            accentColor,
            gateColor,
            spinSpeed,
        };
    }

    // ---------------------------------------------------------------
    //  Экземпляр
    // ---------------------------------------------------------------
    constructor(star, planetsManager, options = {})
    {
        const GJ = typeof window !== "undefined" ? window.GJ : null;
        const Settings = (GJ && GJ.get("Settings")) || (typeof window !== "undefined" ? window.Settings : null);
        const UniverseJS = (GJ && GJ.get("UniverseJS")) || (typeof window !== "undefined" ? window.UniverseJS : null);
        const GAME = (GJ && GJ.get("GAME")) || (typeof window !== "undefined" ? window.GAME : null);

        // --- Параметры / геометрия ---
        this.params = Station.getParams(star);
        this.group  = this._buildGroup(this.params);

        // --- Состояние стыковки ---
        this._dockingEnabled   = options.dockingEnabled ?? true;

        // --- Колбэки ---
        this._onDockCallback   = null;
        this._onUndockCallback = null;

        // --- Применяем начальную ориентацию из options (если задана) ---
        if (options.rotation || options.quaternion || options.euler)
        {
            this.setRotation(options);
        }
        else
        {   if(Settings && Settings.isTestDockToStation)
            {
                this.setRotation({
                    rotation: { x: 0, y: Math.PI, z: 0 }
                });

                this.group.position.set(0, 0, -600);
            }
            else
            {
                const rot = (UniverseJS && UniverseJS.utils && UniverseJS.utils.RandVec3Rot)
                    ? UniverseJS.utils.RandVec3Rot(GAME?.pers?.seedStar)
                    : { x: 0, y: Math.PI, z: 0 };
                this.setRotation({ rotation: rot });

                if (planetsManager) this.#setPosition(planetsManager);
                else this.group.position.set(0, 0, 0);

            //  console.log(rot);
            }
        }

        this.statusLast = 1;

        // --- Применяем цвета входа/выхода ---
        this._applyDockingColors();

        console.log("🚩 Station --> Имя перса: ", GAME?.pers?.name ?? "unknown");
    }

    // ---------------------------------------------------------------
    //  Геометрия
    // ---------------------------------------------------------------
    _buildGroup(params)
    {
        const group = new THREE.Group();
        const PI2 = Math.PI / 2;

        const matTex = this.#getTextureTor(); /// map: matTex.ringTex,

        // ---- Ядро ----
        const coreMat = new THREE.MeshStandardMaterial({
            map: matTex.ringTex,
            color: 0x0c1634,                     // очень тёмный синий базовый
            metalness: 0.7,
            roughness: 0.42,
            emissive: 0x223355,                  // тёмно-синий emissive
            emissiveIntensity: 0.35,             // множитель (по умолчанию 1)
        });
        const core = new THREE.Mesh(
            new THREE.IcosahedronGeometry(params.coreRadius, 1),
            coreMat,
        );
        group.add(core);

        // ---- Внешнее кольцо ---- 
        const ringMat = matTex.ringMat;
        //              new THREE.MeshStandardMaterial({
        //     color: params.hullColor.clone().offsetHSL(0, 0, 0.1),
        //     metalness: 0.9,
        //     roughness: 0.3,
        // });

        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(params.ringRadius, params.ringTube, 12, 48),
            ringMat,
        );
        ring.rotation.x = PI2;
        group.add(ring);

        // ---- Спицы ----
        const spokeMat = new THREE.MeshStandardMaterial({
            map: matTex.ringTex,
            color: params.accentColor,
            metalness: 0.7,
            roughness: 0.4,
            emissive: params.accentColor.clone().multiplyScalar(0.25),
        });
        const spokes = new THREE.Group();
        for (let i = 0; i < 4; i++)
        {
            const spoke = new THREE.Mesh(
                new THREE.CylinderGeometry(
                    params.ringTube * 0.4,
                    params.ringTube * 0.4,
                    params.ringRadius - params.coreRadius,
                    8,
                ),
                spokeMat,
            );

            const a = i * PI2;
            spoke.rotation.z = a + PI2;
            spoke.position.set(
                Math.cos(a) * (params.coreRadius + (params.ringRadius - params.coreRadius) / 2),
                Math.sin(a) * (params.coreRadius + (params.ringRadius - params.coreRadius) / 2),
                0,
            );
            spokes.add(spoke);
        }
        group.add(spokes);

        // ---- Шлюз ----
        const gateGroup = new THREE.Group();
        gateGroup.position.set(0, 0, params.gateOffsetZ);

        const gateMat = new THREE.MeshStandardMaterial({
            color: params.hullColor.clone().offsetHSL(0, 0, 0.08),
            metalness: 0.85,
            roughness: 0.4,
            side: THREE.DoubleSide,
        });
        const tunnel = new THREE.Mesh(
            new THREE.CylinderGeometry(
                params.gateRadius,
                params.gateRadius,
                params.gateLength,
                24,
                1,
                true,
            ),
            gateMat,
        );
        tunnel.rotation.x = PI2;
        gateGroup.add(tunnel);

        // Светящееся кольцо-обод
        const gateRing = new THREE.Mesh(
            new THREE.TorusGeometry(params.gateRadius, params.gateRadius * 0.08, 8, 32),
            new THREE.MeshBasicMaterial({
                color: params.gateColor,
                toneMapped: false,
            }),
        );
        gateRing.position.z = -params.gateLength / 2;
        gateGroup.add(gateRing);

        // Внутренний диск
        const gateDisk = new THREE.Mesh(
            new THREE.CircleGeometry(params.gateRadius * 0.95, 24),
            new THREE.MeshBasicMaterial({
                color: params.gateColor,
                transparent: true,
                opacity: 0.25,
                side: THREE.DoubleSide,
                depthWrite: false,
                toneMapped: false,
            }),
        );
        gateDisk.position.z = -params.gateLength / 2 + 0.1;
        gateGroup.add(gateDisk);

        group.add(gateGroup);

        // ---- Лампочка над шлюзом ----
        const topMarker = new THREE.Mesh(
            new THREE.CircleGeometry(params.gateRadius * 0.18, 24),
            new THREE.MeshBasicMaterial({
                color: 0x00ff00,
                toneMapped: false,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 1.0,
            }),
        );
        const markerUp  = params.gateRadius * 1.35;
        const markerFwd = params.gateRadius * 0.05;
        topMarker.position.set(0, markerUp, -params.gateLength / 2 + markerFwd);
        gateGroup.add(topMarker);

        // ---- Длинные фермы, антенна, панели и огни ----
        const detailGroup = new THREE.Group();
        detailGroup.name = "station-detail";
        group.add(detailGroup);

        const metalMat = new THREE.MeshStandardMaterial({
            color: 0x46586e,
            metalness: 0.55,
            roughness: 0.5,
            emissive: 0x0a1424,
            emissiveIntensity: 0.55,
        });
        const trimMat = new THREE.MeshStandardMaterial({
            color: params.accentColor,
            metalness: 0.65,
            roughness: 0.38,
            emissive: params.accentColor.clone().multiplyScalar(0.38),
        });
        const panelMat = new THREE.MeshStandardMaterial({
            color: 0x1c3f70,
            metalness: 0.42,
            roughness: 0.5,
            emissive: 0x0a2550,
            emissiveIntensity: 1.1,
            side: THREE.DoubleSide,
        });

        const S = (typeof COSMOS !== "undefined" && COSMOS) ? COSMOS : null;
        const boomMult = (S && typeof S.STATION_BOOM_RING_MULT === "number")
            ? S.STATION_BOOM_RING_MULT
            : 1.6;
        const boomLen = params.ringRadius * boomMult;
        const boomY   = params.ringTube * 0.9;
        const boomZ   = params.ringRadius * 0.34;

        for (const z of [-boomZ, boomZ])
        {
            const boom = new THREE.Mesh(
                new THREE.BoxGeometry(
                    boomLen,
                    params.ringTube * 0.2,
                    params.ringTube * 0.2,
                ),
                metalMat,
            );
            boom.position.set(0, boomY, z);
            detailGroup.add(boom);
        }

        for (const xf of [-0.43, -0.15, 0.15, 0.43])
        {
            const brace = new THREE.Mesh(
                new THREE.BoxGeometry(
                    params.ringTube * 0.14,
                    params.ringTube * 0.14,
                    boomZ * 2,
                ),
                metalMat,
            );
            brace.position.set(boomLen * xf, boomY, 0);
            detailGroup.add(brace);
        }

        const beacons = [];
        const solarArrays = [];

        for (const side of [-1, 1])
        {
            const tip = new THREE.Mesh(
                new THREE.CylinderGeometry(
                    params.ringTube * 0.16,
                    params.ringTube * 0.05,
                    params.ringRadius * 0.9,
                    6,
                ),
                trimMat,
            );
            tip.position.set(side * boomLen * 0.5, boomY, 0);
            detailGroup.add(tip);

            const beaconMat = new THREE.MeshBasicMaterial({
                color: side < 0 ? 0xff3355 : 0x33ff88,
                transparent: true,
                opacity: 0.9,
                depthWrite: false,
                toneMapped: false,
            });
            const beacon = new THREE.Mesh(
                new THREE.SphereGeometry(params.ringTube * 0.22, 8, 8),
                beaconMat,
            );
            beacon.position.set(
                side * boomLen * 0.5,
                boomY + params.ringRadius * 0.45,
                0,
            );
            beacon.userData.phase = side < 0 ? 0 : Math.PI;
            detailGroup.add(beacon);
            beacons.push(beacon);

            const arrayPivot = new THREE.Group();
            arrayPivot.position.set(
                side * boomLen * 0.48,
                boomY - params.ringRadius * 0.12,
                0,
            );
            detailGroup.add(arrayPivot);

            const arm = new THREE.Mesh(
                new THREE.CylinderGeometry(
                    params.ringTube * 0.09,
                    params.ringTube * 0.09,
                    params.ringRadius * 0.75,
                    6,
                ),
                metalMat,
            );
            arm.rotation.z = Math.PI / 2;
            arm.position.x = side * params.ringRadius * 0.3;
            arrayPivot.add(arm);

            for (let k = 0; k < 2; k++)
            {
                const wing = new THREE.Mesh(
                    new THREE.BoxGeometry(
                        params.ringRadius * 0.95,
                        params.ringRadius * 0.02,
                        params.ringRadius * 0.34,
                    ),
                    panelMat,
                );
                wing.position.set(
                    side * params.ringRadius * 0.42,
                    (k - 0.5) * params.ringRadius * 0.46,
                    0,
                );
                arrayPivot.add(wing);
            }

            arrayPivot.rotation.y = side * 0.7;
            arrayPivot.userData.baseY = arrayPivot.rotation.y;
            arrayPivot.userData.phase = side * 1.7;
            arrayPivot.userData.speed = 0.055 + (side > 0 ? 0.012 : 0);
            solarArrays.push(arrayPivot);
        }

        const mast = new THREE.Mesh(
            new THREE.CylinderGeometry(
                params.ringTube * 0.06,
                params.ringTube * 0.16,
                params.ringRadius * 0.9,
                8,
            ),
            metalMat,
        );
        mast.position.set(0, params.ringRadius * 0.95, 0);
        detailGroup.add(mast);

        const dish = new THREE.Mesh(
            new THREE.CircleGeometry(params.ringRadius * 0.2, 24),
            new THREE.MeshStandardMaterial({
                color: 0x9fb6cc,
                metalness: 0.75,
                roughness: 0.3,
                side: THREE.DoubleSide,
                emissive: 0x0a1622,
            }),
        );
        dish.position.set(0, params.ringRadius * 1.4, 0);
        dish.rotation.x = -Math.PI / 2.4;
        detailGroup.add(dish);

        const approachLights = [];
        const dockLightGeo = new THREE.SphereGeometry(
            params.gateRadius * 0.05,
            6,
            6,
        );

        for (let i = 0; i < 8; i++)
        {
            const a = i / 8 * Math.PI * 2;
            const dockLightMat = new THREE.MeshBasicMaterial({
                color: 0x66ccff,
                transparent: true,
                opacity: 0.5,
                depthWrite: false,
                toneMapped: false,
            });
            const dot = new THREE.Mesh(dockLightGeo, dockLightMat);
            dot.position.set(
                Math.cos(a) * params.gateRadius * 1.04,
                Math.sin(a) * params.gateRadius * 1.04,
                -params.gateLength / 2 + params.gateRadius * 0.06,
            );
            dot.userData.phase = i * 0.8;
            gateGroup.add(dot);
            approachLights.push(dot);
        }

        // Ссылки для анимации/проверок
        group.userData.ring      = ring;
        group.userData.spokes    = spokes;
        group.userData.gateGroup = gateGroup;
        group.userData.gateRing  = gateRing;
        group.userData.topMarker = topMarker;
        group.userData.detailGroup = detailGroup;
        group.userData.solarArrays = solarArrays;
        group.userData.beacons     = beacons;
        group.userData.approachLights = approachLights;

        return group;
    }

    // ---------------------------------------------------------------
    //  Ориентация
    // ---------------------------------------------------------------
    setRotation(rots = {})
    {
        if (rots.quaternion instanceof THREE.Quaternion)
        {
            this.group.quaternion.copy(rots.quaternion);
        }
        else if (rots.rotation)
        {
            this.group.rotation.set(
                rots.rotation.x || 0,
                rots.rotation.y || 0,
                rots.rotation.z || 0,
            );
        }
        else if (rots.euler instanceof THREE.Euler)
        {
            this.group.quaternion.setFromEuler(rots.euler);
        }
    }

    // ---------------------------------------------------------------
    //  Анимация
    // ---------------------------------------------------------------
    update(dt, time)
    {
        const g = this.group.userData;

        g.ring.rotation.z   += this.params.spinSpeed * dt;
        g.spokes.rotation.z += this.params.spinSpeed * dt * 0.5;

        // Пульсация обода шлюза
        const pulse = 0.85 + 0.15 * Math.sin(time * 3);
        g.gateRing.scale.setScalar(pulse);

        // Мигание лампочки
        const blink = 0.4 + 0.4 * Math.sin(time * 4);
        g.topMarker.material.opacity = blink;
        g.topMarker.material.transparent = true;

        // Медленный разворот солнечных панелей
        const arrays = g.solarArrays || [];
        for (const a of arrays)
        {
            const base  = a.userData.baseY || 0;
            const speed = a.userData.speed || 0.055;
            a.rotation.y = base + Math.sin(time * speed + a.userData.phase) * 0.55;
        }

        // Маяки на концах ферм
        const beacons = g.beacons || [];
        for (const b of beacons)
        {
            const v = Math.pow(0.5 + 0.5 * Math.sin(time * 2.6 + b.userData.phase), 3);
            b.material.opacity = 0.18 + v * 0.82;
        }

        // Огни посадочного шлюза
        const dockLights = g.approachLights || [];
        for (const l of dockLights)
        {
            const v = Math.pow(0.5 + 0.5 * Math.sin(time * 2.0 + l.userData.phase), 5);
            l.material.opacity = 0.12 + v * 0.88;
        }
    }

    // ---------------------------------------------------------------
    //  Опасность
    // ---------------------------------------------------------------
    getDangerLevel(playerPosition)
    {
        if (!playerPosition) return 0;

        const worldPos = new THREE.Vector3();
        this.group.getWorldPosition(worldPos);

        const dx = playerPosition.x - worldPos.x;
        const dy = playerPosition.y - worldPos.y;
        const dz = playerPosition.z - worldPos.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        const r = this.params.radius;
        const outer = r * this.params.dangerRangeFactor;

        if (dist <= r) return 1.0;
        if (dist >= outer) return 0.0;

        const t = (dist - r) / (outer - r);
        const s = t * t * (3 - 2 * t);
        return 1.0 - s;
    }

    // ---------------------------------------------------------------
    //  Посадка
    // ---------------------------------------------------------------
    _computeStatus(playerPos, playerQuat)
    {
        if (!playerPos || !playerQuat) return 0;

        const p = this.params;

        // Мировые поза/ориентация станции
        const stationPos  = new THREE.Vector3();
        const stationQuat = new THREE.Quaternion();
        this.group.getWorldPosition(stationPos);
        this.group.getWorldQuaternion(stationQuat);

        // Вход шлюза в мире
        const gateLocal = new THREE.Vector3(
            0,
            0,
            p.gateOffsetZ - p.gateLength / 2,
        );
        const gateWorld = gateLocal
            .clone()
            .applyQuaternion(stationQuat)
            .add(stationPos);

        // Оси шлюза
        const gateAxisOut = new THREE.Vector3(0, 0, -1)
            .applyQuaternion(stationQuat)
            .normalize();
        const gateAxisIn = gateAxisOut.clone().negate();

        // Вектор от входа шлюза до корабля
        const toShip = playerPos.clone().sub(gateWorld);

        const along = toShip.dot(gateAxisOut);
        const radialVec = toShip.clone().addScaledVector(gateAxisOut, -along);
        const radial = radialVec.length();

        // Не в цилиндре перед шлюзом
        if (along < 0 || along > p.gateLength) return 0;
        if (radial > p.gateRadius) return 0;

        // Ориентация корабля
        const shipNose = new THREE.Vector3(0, 0, -1)
            .applyQuaternion(playerQuat)
            .normalize();
        const shipUp = new THREE.Vector3(0, 1, 0)
            .applyQuaternion(playerQuat)
            .normalize();

        const gateUp = new THREE.Vector3(0, 1, 0)
            .applyQuaternion(stationQuat)
            .normalize();

        const noseDot = shipNose.dot(gateAxisIn);
        const upDot   = shipUp.dot(gateUp);

        // Допуски
        const NOSE_GOOD = 0.92;
        const NOSE_OK   = 0.6;
        const UP_GOOD   = 0.85;
        const UP_OK     = 0.5;

        if (noseDot >= NOSE_GOOD && upDot >= UP_GOOD)
        {
            if (!this._dockingEnabled) return 0;
            return 1;
        }

        if (noseDot >= NOSE_OK && upDot >= UP_OK) return 2;

        return 2;
    }

    getLandingStatus(playerPos, playerQuat)
    {
        const GJ = typeof window !== "undefined" ? window.GJ : null;
        const GAME = (GJ && GJ.get("GAME")) || (typeof window !== "undefined" ? window.GAME : null);
        if(GAME && GAME.isDock) return 0;

        console.assert(playerPos );
        console.assert(playerQuat);

        const status = this._computeStatus(playerPos, playerQuat);

        if(status === 2) return 2;
        if(status === 1 && this.statusLast !== 1)
        {
        //  setOnDock();
            this.statusLast = 1;
            //console.log("🟢 status: ", status);
            return status;
        }

        //console.log("🔴 status: ", 0);
        this.statusLast = status;

        return 0;
    }

    // ---------------------------------------------------------------
    //  Колбэки и цвета
    // ---------------------------------------------------------------
    setOnDock()
    {   /// включение флага в g-start-loop.html
    }

    setOnUndock()
    {  /// отключение флага в g-start-loop.html
    }

    _applyDockingColors()
    {   const COLORS =
        {   enabled:  { marker: 0x00ff00, ring: 0x00ff88 },
            disabled: { marker: 0xff2222, ring: 0xff3333 },
        };
        const c = this._dockingEnabled ? COLORS.enabled : COLORS.disabled;
        const g = this.group.userData;
        g.topMarker.material.color.setHex(c.marker);
        g.gateRing.material.color.setHex(c.ring);
    }

    setDockingEnabled(enabled)
    {   this._dockingEnabled = !!enabled;
        this._applyDockingColors();
    }

    isDockingEnabled()
    {   return this._dockingEnabled;
    }

    // ---------------------------------------------------------------
    //  Освобождение ресурсов
    // ---------------------------------------------------------------
    dispose()
    {
        if (!this.group) return;
        this.group.traverse((obj) =>
        {
            if (obj.geometry) obj.geometry.dispose?.();
            if (Array.isArray(obj.material))
            {
                obj.material.forEach((m) => m.dispose?.());
            }
            else if (obj.material)
            {
                obj.material.dispose?.();
            }
        });
    }

    #setPosition(planetsManager)
    {
        const p = planetsManager.planets[0];
        if (!p) {
            console.warn("[Station] нет планет — ставлю станцию в дефолт");
            this.group.position.set(0, 0, -600);
            return;
        }

        const S = (typeof COSMOS !== "undefined" && COSMOS) ? COSMOS : null;
        const num = (key, fallback) => (S && typeof S[key] === "number") ? S[key] : fallback;
        const deg = THREE.MathUtils.degToRad;

        // 1) позиция и радиус планеты
        const planetPos = p.mesh.position;               // THREE.Vector3
        const R         = planetsManager.radiusOf(p);    // число (полный, не reveal-масштаб)

        // Звезда — начало системы; станция ставится на стороне планеты,
        // обращённой к светилу. Тогда при подлёте от звезды планета оказывается
        // за станцией и занимает пол-экрана.
        const starPos = (typeof planetsManager.getStarPos === "function"
            ? planetsManager.getStarPos()
            : null) || new THREE.Vector3(0, 0, 0);

        const toStar = new THREE.Vector3().subVectors(starPos, planetPos);
        if (toStar.lengthSq() < 1e-6) toStar.set(0, 0, 1);
        toStar.normalize();

        // Детерминированный «разброс» станции вокруг оси «планета → звезда»
        const rng = Station.mulberry32(((this.params.seed | 0) ^ 0x51ed270b) >>> 0);

        const side = new THREE.Vector3().crossVectors(toStar, new THREE.Vector3(0, 1, 0));
        if (side.lengthSq() < 1e-6) {
            side.crossVectors(toStar, new THREE.Vector3(0, 0, 1));
        }
        side.normalize();

        const roll = rng() * Math.PI * 2;
        const tiltAxis = side.clone().applyAxisAngle(toStar, roll).normalize();
        const tilt = deg(
            num("STATION_OFFSET_MIN_DEG", 8) +
            rng() * (num("STATION_OFFSET_MAX_DEG", 22) - num("STATION_OFFSET_MIN_DEG", 8))
        );

        const dir = toStar.clone().applyAxisAngle(tiltAxis, tilt).normalize();
        const dist = R * (
            num("STATION_ORBIT_MIN_R", 2.6) +
            rng() * (num("STATION_ORBIT_MAX_R", 3.0) - num("STATION_ORBIT_MIN_R", 2.6))
        );

        // 2) финальная позиция
        const stationPos = new THREE.Vector3()
            .copy(planetPos)
            .addScaledVector(dir, dist);

        this.group.position.copy(stationPos);

        // 3) Шлюз станции — локальная −Z. Наводим −Z точно на звезду,
        //    чтобы корабль, летящий от светила, входил в створ без разворота.
        const awayFromStar = new THREE.Vector3()
            .subVectors(stationPos, starPos)
            .normalize();
        const lookTarget = new THREE.Vector3()
            .copy(stationPos)
            .add(awayFromStar);

        const lookDir = awayFromStar;
        this.group.up.set(0, 1, 0);
        if (Math.abs(lookDir.y) > 0.98) {
            this.group.up.set(0, 0, 1);
        }
        this.group.lookAt(lookTarget);
        this.group.updateMatrixWorld(true);

        const pos = this.group.position;
        const starDist = starPos.distanceTo(stationPos);
        console.log(
            `[Station] planet R=${R.toFixed(1)}, ` +
            `orbit=${(dist / R).toFixed(2)}R, dist=${dist.toFixed(1)}, ` +
            `fromStar=${starDist.toFixed(0)}, ` +
            `pos:{ (${pos.x.toFixed(0)}, ` + 
                   `${pos.y.toFixed(0)}, ` + 
                   `${pos.z.toFixed(0)}) }`
        );
    }

    #getTextureTor()
    {
        const prefix = (typeof window !== "undefined" && window.__GJ_ASSET_PREFIX__ != null) ? window.__GJ_ASSET_PREFIX__ : "./";
        const ringTex = new THREE.TextureLoader().load(prefix + "res/tor-1.jpg");

        // Оборачивание — повторяем по кругу
        ringTex.wrapS = THREE.RepeatWrapping;
        ringTex.wrapT = THREE.RepeatWrapping;

        // Сколько раз текстура уложится вдоль кольца и поперёк трубы
        ringTex.repeat.set(12, 2);

        // Цветовой режим (если текстура цветная)
        ringTex.colorSpace = THREE.SRGBColorSpace;

        // Анизотропия — чтобы под углом не мылилось
        const GJ = typeof window !== "undefined" ? window.GJ : null;
        const GAME = (GJ && GJ.get("GAME")) || (typeof window !== "undefined" ? window.GAME : null);
        ringTex.anisotropy = GAME && GAME.renderer
            ? GAME.renderer.capabilities.getMaxAnisotropy()
            : 1;

        const ringMat = new THREE.MeshStandardMaterial({
            map: ringTex,
            metalness: 0.9,
            roughness: 0.3,
            color: 0xffffff,            // белый, чтобы не тонировать текстуру
            // color: params.hullColor, // если хотите подкрасить
        });

        return { ringMat, ringTex };
    }
}

// Экспорт
if (typeof module !== "undefined" && typeof module.exports !== "undefined")
{
    module.exports = Station;
}
else if (window.GJ)
{
    window.GJ.export("Station", Station);
}
else
{
    window.Station = Station;
}

if (typeof window !== "undefined") { window.Station = Station; }
