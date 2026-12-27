// ============================================================
//  ПЕПЕЛЬНЫЙ ГОРОД — конфигурация процедурной генерации
//  Один и тот же seed всегда создаёт один и тот же мир.
//  Все параметры генерации собраны здесь и настраиваются вручную.
// ============================================================
window.CFG = {
  seed: 1337,                 // стартовый seed (перегружается через ?seed=... или меню паузы)

  map: {
    size: 256,                // размер карты, м (квадрат)
    blockSize: 38,            // сторона квартала, м
    roadWidth: 9              // ширина дороги, м
  },

  city: {
    buildingDensity: 0.9,     // 0..1 — общая вероятность застройки квартала
    parkChance: 0.16,         // доля кварталов-пустырей (парк / свалка обломков)
    maxFloors: 7,             // максимальная высотность
    wallThickness: 0.45       // толщина стен, м
  },

  destruction: 0.62,          // 0..1 — общая степень разрушения города

  craters: {
    count: 12,                // количество воронок от снарядов
    minR: 3.5, maxR: 9.5,     // радиусы воронок, м
    maxDepth: 1.9             // максимальная глубина, м
  },

  props: {
    // плотность (штук на всю карту)
    rocks: 240, chunks: 420, bricks: 1300, planks: 240, rebar: 300,
    logs: 55, trees: 90, bushes: 220,
    grassPerM2: 0.5,          // плотность травы
    grassDist: 80,            // дальность отрисовки травы, м (LOD/culling)
    papers: 300, bottles: 200, cans: 200, tires: 44, barrels: 32, glass: 260,
    cars: 22, lamps: 34,
    contactShadows: true      // «контактные» тени-пятна под крупными объектами
  },

  light: {
    sunAzimuthDeg: 148,       // азимут солнца
    sunElevationDeg: 13,      // высота солнца (низкое закатное)
    sunColor: 0xffb372,       // тёплый золотой свет
    sunIntensity: 1.3,
    hemiSky: 0x8fa0c0,        // холодный купол неба
    hemiGround: 0x5b4d3f,     // тёплая пыльная земля
    hemiIntensity: 0.66,
    fogColor: 0xbfa98c,       // цвет пыльной дымки
    fogDensity: 0.011,
    exposure: 1.05,
    godRays: 9,               // количество «объёмных» лучей
    dustCount: 1400           // частицы пыли в воздухе
  },

  // Каскады теней: ближняя — резкая, дальняя — покрывает всю сцену
  cascades: [
    { range: 70,  mapSize: 2048, split: 0.55, normalBias: 0.4 },
    { range: 260, mapSize: 4096, split: 0.75, normalBias: 1.1 }
  ],

  player: {
    walkSpeed: 4.2,           // м/с шаг
    runSpeed: 7.2,            // м/с бег (Shift)
    jumpVel: 7.4,             // импульс прыжка
    gravity: 21,              // гравитация, м/с²
    eyeHeight: 1.7,           // высота камеры, м
    radius: 0.36,             // радиус капсулы игрока
    height: 1.78,             // высота игрока, м
    stepHeight: 0.55,         // высота автошага (преодолеваемый выступ)
    mouseSens: 0.0022,
    fov: 74, runFov: 81
  },

  quality: {
    pixelRatioCap: 2,
    terrainSegments: 160,     // сегментация меша рельефа
    shadows: true
  },

  // Фоновая музыка: треки из папки dir проигрываются подряд в случайном
  // порядке (каждый по разу за круг, потом новая перетасовка).
  // Добавили новые файлы в mp3/bg/ — допишите их имена в tracks.
  music: {
    enabled: true,
    dir: 'mp3/bg/',
    volume: 0.35,             // громкость 0..1
    fadeIn: 1.5,              // плавное появление трека, с
    tracks: ['h01.mp3', 'h02.mp3', 'h03.mp3', 'h04.mp3', 'h05.mp3', 'h06.mp3', 'h07.mp3']
  },

  // ==========================================================
  //  БОЕВАЯ СИСТЕМА: оружие игрока, враги, пикапы
  // ==========================================================
  combat: {
    // каждое попадание врага снимает этот процент от макс. здоровья игрока
    playerDamagePercent: 20,

    // Оружие игрока (клавиши 1–5):
    //   1 — ружьё (дробовик), 2 — винтовка, 3 — автомат, 4 — пистолет, 5 — нож.
    // Боезапас ограничен; на пустом магазине автоматически берётся нож.
    shotgun: {
      kind: 'shotgun',
      name: 'Ружьё',
      damage: 12,             // урон одной дробины
      pellets: 8,             // дробин за выстрел
      cooldown: 0.85,         // перезарядка помпы, с
      spreadHipDeg: 3.6,      // разброс облака дробин от бедра, °
      spreadAimDeg: 2.4,      // при прицеливании, °
      pelletSpreadDeg: 1.5,   // индивидуальный разброс дробин, °
      moveSpreadDeg: 0.8,     // прибавка при движении, °
      range: 40,              // дальность, м
      ammo: 8,                // стартовый боезапас
      ammoCap: 32,            // максимум после подбора
      recoil: 2.2,            // сила отдачи
      aimFov: 64,             // FOV при прицеливании
      auto: false             // только по клику (помпа)
    },

    rifle: {
      kind: 'rifle',
      name: 'Винтовка',
      damage: 46,             // урон по телу
      headMul: 2.0,           // множитель в голову
      legMul: 0.75,           // множитель по ногам
      cooldown: 0.28,         // с между выстрелами
      spreadHipDeg: 0.85,     // разброс от бедра, °
      spreadAimDeg: 0.18,     // разброс при прицеливании (ПКМ), °
      moveSpreadDeg: 1.4,     // прибавка разброса при движении, °
      range: 180,             // дальность, м
      ammo: 20,               // стартовый боезапас
      ammoCap: 40,            // максимум после подбора
      recoil: 1.35,           // сила отдачи
      aimFov: 44,             // FOV при прицеливании (увеличение всей сцены)
      scopeFov: 4,            // FOV вида в линзе оптики (круг линзы ≈ 9° экрана → увеличение ~2.3× к ADS, ~3.9× к бедру)
      auto: false             // одиночные по клику
    },

    assault: {
      kind: 'assault',
      name: 'Автомат',
      damage: 21,
      cooldown: 0.09,         // темп автоматического огня
      spreadHipDeg: 1.15,
      spreadAimDeg: 0.5,
      moveSpreadDeg: 1.3,
      range: 115,
      ammo: 30,
      ammoCap: 90,
      recoil: 0.5,
      aimFov: 58,
      auto: true              // автоматический огонь при удержании ЛКМ
    },

    pistol: {
      kind: 'pistol',
      name: 'Пистолет',
      damage: 27,
      cooldown: 0.23,
      spreadHipDeg: 1.3,
      spreadAimDeg: 0.5,
      moveSpreadDeg: 1.1,
      range: 65,
      ammo: 12,
      ammoCap: 48,
      recoil: 0.8,
      aimFov: 60,
      auto: false
    },

    // нож (бесконечный)
    knife: {
      name: 'Нож',
      damage: 55,
      cooldown: 0.45,
      range: 2.3,             // дальность удара, м
      arcDeg: 60              // сектор удара, °
    },

    // трофеи с убитых врагов
    pickups: {
      ammoAmount: 6, ammoChance: 0.55,
      medkitAmount: 30, medkitChance: 0.22,
      pickupRadius: 1.6
    },

    enemies: {
      count: 16,              // сколько врагов спавнится на карту
      spawnMinDist: 30,       // мин. дистанция спавна от точки игрока, м
      activationDist: 140,    // дальность «пробуждения» ИИ, м
      moveSpeed: 2.6,         // скорость перебежек, м/с
      aimFaceRate: 6,         // скорость поворота в прицеле, рад/с

      // три типа: у каждого своё процедурное тело, оружие и тактика
      types: {
        shotgun: {            // «Штурмовик» — дробовик, ближний бой
          label: 'Штурмовик',
          health: 110, weight: 0.28,
          range: 22, pellets: 7, spreadDeg: 6.5, recoil: 1.15,
          cooldown: [1.7, 2.7], aimTime: [0.4, 0.7],
          preferDist: [5, 15]
        },
        rifle: {              // «Автоматчик» — очереди по 3
          label: 'Автоматчик',
          health: 90, weight: 0.40,
          range: 80, burst: 3, burstInterval: 0.11, spreadDeg: 2.6, recoil: 0.62,
          cooldown: [1.4, 2.5], aimTime: [0.5, 0.9],
          preferDist: [12, 35]
        },
        pistol: {             // «Пистолетчик» — одиночные, юркий
          label: 'Пистолетчик',
          health: 80, weight: 0.32,
          range: 45, spreadDeg: 3.4, recoil: 0.68,
          cooldown: [0.8, 1.4], aimTime: [0.35, 0.6],
          preferDist: [8, 25]
        }
      }
    }
  }
};

// Точка спавна — перекрёсток дорог (дороги идут по линиям (k+0.5)*cell)
(function () {
  var cell = CFG.map.blockSize + CFG.map.roadWidth;
  CFG.spawn = { x: cell / 2, z: cell / 2 };
})();
