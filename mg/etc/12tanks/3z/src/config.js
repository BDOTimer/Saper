// ===== Центральный конфиг баланса и настроек игры =====
export const CONFIG = {
  // Арена — гигантский кухонный стол
  arena: { w: 100, d: 70 },            // ширина (X) и глубина (Z) игрового поля

  physics: {
    gravity: 24,                        // ускорение свободного падения снарядов
  },

  player: {
    maxHp: 100,
    maxShield: 50,
    shieldRegenDelay: 3.5,              // сек без урона до начала регенерации щита
    shieldRegenRate: 8,                 // HP щита в секунду
    reload: 0.55,                       // кулдаун выстрела, сек
    damage: 34,
    splashRadius: 2.4,                  // радиус урона по площади
    shellSpeed: 40,
    maxSpeed: 13,
    accel: 38,
    friction: 5.2,                      // экспоненциальное трение
    turnSpeed: 2.8,                     // рад/с поворота корпуса
    turretSpeed: 7.0,                   // рад/с поворота башни (пушка почти мгновенно следит за прицелом)
    gunPitchMin: -3,                    // градусы
    gunPitchMax: 50,
    wheelStep: 4,                       // шаг наклона от колеса мыши, градусы
    radius: 1.3,                        // коллизионный радиус
    bounceCount: 2,                     // рикошеты снаряда игрока
  },

  enemy: {
    tank: {
      hp: 60, speed: 8, accel: 22, turnSpeed: 2.0, turretSpeed: 1.6,
      damage: 10, reload: 1.7, shellSpeed: 30, detectRange: 46,
      rangeMin: 16, rangeMax: 32, fireRange: 40, radius: 1.3, score: 100,
    },
    turret: {
      hp: 90, damage: 12, reload: 1.9, shellSpeed: 34,
      fireRange: 42, turretSpeed: 1.2, radius: 1.5, score: 75,
    },
    drone: {
      hp: 12, speed: 15.5, damage: 12, radius: 0.7, score: 25, hoverY: 2.3,
    },
    boss: {
      hp: 950, speed: 3.4, turnSpeed: 1.0, turretSpeed: 1.4,
      damage: 14, reload: 2.6, shellSpeed: 32, radius: 3.4, score: 1000,
      novaCount: 12, novaEvery: 7.5, burstEvery: 3.2, dronesEvery: 11,
    },
    hpScalePerWave: 0.15,               // +15% HP врагов за волну
    dmgScalePerWave: 0.06,              // +6% урона за волну
  },

  waves: {
    firstDelay: 3.0,                    // отсчёт перед первой волной
    intermission: 5.0,                  // отсчёт между волнами
    spawnStagger: 0.85,                 // пауза между появлениями врагов
    tankBase: 2, tankPerWave: 0.7, tankCap: 7,
    turretPerWave: 0.4, turretCap: 4,
    droneBase: -1, dronePerWave: 1.2, droneCap: 8,
    bossEvery: 5,                       // каждая 5-я волна — босс
  },

  powerups: {
    dropChance: { tank: 0.3, turret: 0.25, drone: 0.12, boss: 1.0 },
    lifeTime: 20,                       // сек до исчезновения
    pickupRadius: 1.7,
    magnetRadius: 3.0,                  // радиус притяжения
    kinds: {
      repair:    { color: 0x57c785, label: 'РЕМОНТ +40 HP' },
      rapidfire: { color: 0xf2c14e, label: 'СКОРОСТРЕЛ 10 СЕК', duration: 10 },
      heavyshell:{ color: 0xff8a3d, label: 'ТЯЖЁЛЫЙ СНАРЯД 10 СЕК', duration: 10 },
      shield:    { color: 0x5fa8ff, label: 'ЩИТ +50' },
      nitro:     { color: 0x64e0e6, label: 'НИТРО 8 СЕК', duration: 8 },
    },
  },

  upgrades: {
    damage:    { mult: 1.2,  label: 'Пробивные',    desc: '+20% к урону снарядов' },
    reload:    { mult: 0.85, label: 'Автозатвор',  desc: '−15% времени перезарядки' },
    maxhp:     { flat: 25,   label: 'Броневые листы', desc: '+25 макс. HP и мгновенный ремонт' },
    shield:    { flat: 15,   label: 'Энергощит', desc: '+15 макс. щита, быстрее регенерация' },
    speed:     { mult: 1.12, label: 'Форсаж',     desc: '+12% к скорости хода' },
    splash:    { mult: 1.25, label: 'Фугасы',     desc: '+25% к радиусу взрыва' },
    turret:    { mult: 1.25, label: 'Сервоприводы', desc: '+25% к скорости башни' },
  },

  effects: {
    maxParticles: 700,                  // ёмкость пула частиц
    maxSmoke: 22,
    maxRings: 10,
    maxFlashes: 6,
    maxLights: 3,
    maxTrackMarks: 64,
    maxScorch: 26,
    maxWrecks: 10,
  },
};
