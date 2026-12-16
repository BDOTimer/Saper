// cosmos.js — единый масштаб «эпического космоса» Galaxy-J.
//
// Здесь собраны все числа, которые задают ощущение огромности:
//   • точка выхода из гиперпрыжка — 36 000 единиц от звезды;
//   • при максимальной скорости 60 ед/с путь до звезды занимает 600 с (10 минут);
//   • звезда радиусом 500–1000 (на выходе — компактное светило 1.6–3.2°);
//   • планеты на орбитах 2000–5000; их размер линейно растёт от 2% в точке
//     выхода до 100% у звезды и так же уменьшается при удалении;
//   • героическая планета (радиус 300–400), станция — пылинка
//     радиусом 20–42 единицы на орбите 2.6–3.0 радиуса планеты.
//
// Скрипт классический: его глобал COSMOS читают planet.js, station.js, epic.js
// и основной модуль g-start-loop.html. Viewer может работать без него — там
// предусмотрены запасные значения.

const COSMOS = Object.freeze({
  // --- Полёт от точки выхода до звезды ---
  TRIP_SECONDS: 600,
  MAX_SPEED_REF: 60,
  ARRIVAL_DISTANCE: 36000, // 600 с × 60 ед/с
  // Ускорение хода по клавише J: скорость, разгон, минимум и максимум ×20.
  // Работает в обе стороны: задний ход тоже ускоряется ×20 без смены знака.
  SPEED_BOOST_FACTOR: 20,
  // Дальняя плоскость и радиус звёздного неба: небо должно быть ЗА планетами
  // (раньше сфера радиусом 4000 оказывалась перед далёкими планетами и
  // осыпала их звёздной крошкой).
  SYSTEM_FAR: 200000,
  SKY_STARS_RADIUS: 120000,
  CAMERA_NEAR: 1.5,

  // --- Звезда ---
  // Минимальный видимый диаметр ядра. Было 0.65° — звезда терялась за
  // прицелом и на тёмном небе; 1.0° остаётся «спичечной головкой», но её
  // уже невозможно не заметить.
  STAR_MATCH_HEAD_DEG: 1.0,
  STAR_CORE_FRACTION: 0.42,  // доля ядра в плоскости билборда (см. SUN_FRAG)
  STAR_SKY_RADIUS: 12000,    // на каком расстоянии висит небесный билборд звезды
  STAR_MAX_QUAD_DEG: 150,    // предохранитель от разворота плоскости у самой звезды
  STAR_RADIUS_MIN: 500,
  STAR_RADIUS_MAX: 1000,
  STAR_DANGER_RANGE_FACTOR: 1.25, // аура не должна накрывать орбиты планет 2000–5000

  // --- Проявление планет при подлёте (по расстоянию до звезды) ---
  // Масштаб растёт линейно от PLANET_REVEAL_MIN_SCALE на ARRIVAL_DISTANCE
  // до 1 у звезды и так же линейно уменьшается при удалении.
  PLANET_REVEAL_MIN_SCALE: 0.02,

  // --- Героическая планета ---
  HERO_RADIUS_MIN: 300,
  HERO_RADIUS_MAX: 400,
  HERO_ORBIT_MIN: 4000,
  HERO_ORBIT_MAX: 5000,
  HERO_FAR_ANGLE_MIN_DEG: 140, // планета лежит ЗА звездой относительно точки выхода
  HERO_FAR_ANGLE_MAX_DEG: 158,

  // --- Остальные планеты системы ---
  OTHER_RADIUS_BASE: 30,
  OTHER_RADIUS_POP: 40,
  OTHER_RADIUS_JITTER: 50,
  OTHER_ANGLE_MIN_DEG: 52,
  OTHER_ANGLE_MAX_DEG: 168,
  PLANET_ORBIT_MIN: 2000,
  PLANET_ORBIT_MAX: 5000,
  OTHER_ORBIT_MIN: 2000,
  OTHER_ORBIT_MAX: 3300,
  OTHER_ORBIT_JITTER: 20,

  // --- Станция ---
  STATION_ORBIT_MIN_R: 2.6,
  STATION_ORBIT_MAX_R: 3.0,
  STATION_OFFSET_MIN_DEG: 8,
  STATION_OFFSET_MAX_DEG: 22,
  STATION_RADIUS_BASE: 20,
  STATION_RADIUS_TECH: 0.5,
  STATION_RADIUS_JITTER: 14,
  STATION_BOOM_RING_MULT: 1.6,
  STATION_FULL_REVEAL: 0.8,
});

if (typeof window !== "undefined") {
  window.COSMOS = COSMOS;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = COSMOS;
}
