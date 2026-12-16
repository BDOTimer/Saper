/// ship.js
/// Инкапсулирует все состояния корабля (корпус, физика, ресурсы).
/// Используется в модуле g-start-loop.html.
/// ---
/// Хранение:
///     - Загрузка важных данных в/из профиля [profile-store.js] — позже.
///     - Пока: значения по умолчанию в конструкторе.
/// ---
/// События:
///     - (пока нет)
/// ---
/// Поведение:
///     - load()/save() — заглушки для будущей интеграции с profile-store.
///     - reset() — сброс ресурсов и физики (без тюнинга).
///     - расход топлива от тяги.

// Тяжёлый грузовик — долгий разгон, долгое торможение
// const ROT = { accel: 1.6, damping: 0.9, maxPitch: 0.7, maxYaw: 0.6, maxRoll: 0.9 };

// Истребитель — быстро реагирует, быстро гаснет
// const ROT = { accel: 6.0, damping: 5.0, maxPitch: 1.8, maxYaw: 1.6, maxRoll: 2.4 };

// Текущий «средний» вариант
// const ROT = { accel: 3.2, damping: 2.6, maxPitch: 1.2, maxYaw: 1.1, maxRoll: 1.6 };


// Тяжёлый корабль — долгий разгон, длинный выбег
// const THR = { accel: 90,  brake: 0.8, drag: 0.3 };

// Аркадный истребитель — быстрый отклик, короткий выбег
// const THR = { accel: 320, brake: 4.0, drag: 0.6 };

// Средний
// const THR = { accel: 180, brake: 1.8, drag: 0.4 };

class Ship
{
    constructor(options = {})
    {
        // --- Пределы ---
        this.SHIELDMAX = options.SHIELDMAX ?? 100;

        // --- Трюм ---
        const GJ = typeof window !== "undefined" ? window.GJ : null;
        const CargoA = (GJ && GJ.get("CargoA")) || (typeof window !== "undefined" ? window.CargoA : null);
        this.cargo = new CargoA();

        // --- Ресурсы ---
        this.shield = options.shield ?? this.SHIELDMAX;
        this.fuel   = options.fuel   ?? 100;

        // --- Движение ---
        this.speed    = options.speed    ??   0;
        this.maxSpeed = options.maxSpeed ??  60;
        this.minSpeed = options.minSpeed ?? -20;

        // --- Угловые скорости (рад/сек) ---
        this.angVel = options.angVel ?? { pitch: 0, yaw: 0, roll: 0 };

        // --- Тюнинг «педали тяги» ---
        this.THR = options.THR ?? {
            accel: 6,    // ед/с²  — разгон при удержании клавиши
            brake: 0.3,  // 1/с    — торможение при отпущенной клавише
            drag:  0.1,  // 1/с    — лёгкое сопротивление при активной тяге
        };

        // --- Тюнинг вращения ---
        this.ROT = options.ROT ?? {
            accel:    3.2,  // рад/с²
            damping:  2.6,  // 1/с
            maxPitch: 1.2,  // рад/с
            maxYaw:   1.1,  // рад/с
            maxRoll:  1.6,  // рад/с
        };

        // --- Тюнинг расхода топлива ---
        this.TUNING = options.TUNING ?? {
            fuel_rate:  0.0015, // топливо/сек на единицу тяги (полный 10-мин полёт к звезде ~54 ед.)
            fuel_hyper:     2,  // топлива на 1.0 расстояния между звёздами
            fuel_hyper_min: 5,  // минимум, чтобы стартовать гиперпрыжок
        };

        const Settings = (GJ && GJ.get("Settings")) || (typeof window !== "undefined" ? window.Settings : null);
        if(Settings && !Settings.isSpawnEnemies)
        {   this.TUNING.fuel_rate  = 0;
        }

        // Загрузка профиля (пока заглушка)
        this.load();
    }

    load()
    {
        // TODO: подключить profile-store.js
    }

    save()
    {
        // TODO: подключить profile-store.js
    }

    /// Сброс ресурсов и физики (тюнинг не трогаем)
    reset()
    {
        this.speed  = 0;
        this.shield = this.SHIELDMAX;
        this.fuel   = 100;

        this.angVel.pitch = 0;
        this.angVel.yaw   = 0;
        this.angVel.roll  = 0;
    }

    // ----------------------------------------------------
    //  Корабль игрока
    // ----------------------------------------------------
    makePlayerShip()
    {   const group = new THREE.Group();
        const body  = new THREE.Mesh(
          new THREE.CylinderGeometry(
  4,    // radiusTop — обрезанный нос
  12,   // radiusBottom — основание
  22,   // height
  8,    // radialSegments
  4,    // heightSegments
  false // openEnded
),
          new THREE.MeshStandardMaterial({
            color: 0x537744,
            metalness: 0.9,
            roughness: 0.8,
          }),
        );
        body.rotation.x = -Math.PI / 2;
        body.position.y = -100;
        body.position.z = -10;
        group.add(body);

        const wing = new THREE.Mesh(
          new THREE.BoxGeometry(20, 1, 6),
          new THREE.MeshStandardMaterial({
            color: 0x546633,
            metalness: 0.8,
            roughness: 0.5,
          }),
        );
        wing.position.z = 2;
        group.add(wing);

        const cockpit = new THREE.Mesh(
          new THREE.SphereGeometry(3, 6, 8),
          new THREE.MeshStandardMaterial({
            color: 0x1e5c28, /// 🍈
            metalness: 0.35,
            roughness: 0.5,
            emissive: 0x16280f, /// 🍈
            emissiveIntensity: 0.18,
          }),
        );
        cockpit.position.set(0, 2, -3);
        cockpit.scale.set(1, 0.7, 1.6);
        group.add(cockpit);

        const engMat = new THREE.MeshBasicMaterial({
          color: 0x666666,
          toneMapped: false,
        });
        const eng1 = new THREE.Mesh(
          new THREE.CylinderGeometry(4, 2.5, 3, 12),
          engMat,
        );
        eng1.rotation.x = Math.PI / 2;
        eng1.position.set(-5, 0, 8);
        group.add(eng1);
        const eng2 = eng1.clone();
        eng2.position.x = 5;
        group.add(eng2);

        const muzzleMat = new THREE.MeshBasicMaterial({
          color: 0x666666,
          toneMapped: false,
          transparent: true,
          opacity: 0,
        });
        const muzzle1 = new THREE.Mesh(
          new THREE.SphereGeometry(1.6, 8, 8),
          muzzleMat.clone(),
        );
        muzzle1.position.set(-8, 0, 0);
        group.add(muzzle1);
        const muzzle2 = muzzle1.clone();
        muzzle2.position.x = 8;
        group.add(muzzle2);

        group.userData.engines = [eng1, eng2];
        group.userData.muzzles = [muzzle1, muzzle2];
        return group;
    }

    // ship.cargo.connect(TRADE);   // == TRADE.connectCargo(ship.cargo)
    // ship.cargo.disconnect();     // == TRADE.disconnectCargo(ship.cargo)
    // Подключаемся к Trade
    tradeOn(star, credits)
    {
      const GJ = typeof window !== "undefined" ? window.GJ : null;
      const TRADE = (GJ && GJ.get("TRADE")) || (typeof window !== "undefined" ? window.TRADE : null);
      if (!TRADE) return;
      TRADE.introStation();        // рынок под звезду (можно один раз при генерации системы)
      TRADE.dock(this.cargo, credits); // подключить отсек + открыть терминал
    }

    // Отключаемся к Trade
    tradeOut()
    {
      const GJ = typeof window !== "undefined" ? window.GJ : null;
      const TRADE = (GJ && GJ.get("TRADE")) || (typeof window !== "undefined" ? window.TRADE : null);
      if (!TRADE) return;
      this.credits = TRADE.getCredits();    // или через TRADE.setOnCreditsChanged(fn)
      TRADE.undock();                       // закрыть терминал + отключить отсек 
    }
}

if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = Ship;
} else if (window.GJ) {
    window.GJ.export("Ship", Ship);
} else {
    window.Ship = Ship;
}