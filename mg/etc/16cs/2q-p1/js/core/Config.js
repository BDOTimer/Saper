/* ═══════════════════════════════════════════════════════════════
   ПРАВИЛА РЕЙСА
   То, что вы чувствуете как игрок: насколько длинный код замка,
   сколько попыток вам простят, как далеко ЭОС-9 и насколько злые
   метеоритные потоки на каждой сложности.
   ═══════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

IKAR.Config = {
  PLANET: { name: 'ЭОС-9', bearing: 45, elevation: 10, landingSpeed: 25 },

  DIFFICULTIES: {
    cadet: { id: 'cadet', label: 'СТАЖЁР', digits: 3, attempts: 10, distance: 2000,
             meteorEvery: [18, 26], meteorCount: [2, 4], meteorDamage: 9 },
    pilot: { id: 'pilot', label: 'ПИЛОТ',  digits: 4, attempts: 9,  distance: 2600,
             meteorEvery: [13, 20], meteorCount: [3, 5], meteorDamage: 12 },
    ace:   { id: 'ace',   label: 'АС',     digits: 4, attempts: 6,  distance: 3200,
             meteorEvery: [9, 15],  meteorCount: [4, 7], meteorDamage: 15 },
  },

  WALK:   { speed: 2.7, sprint: 4.3, radius: 0.22 },
  FLIGHT: { maxSpeed: 120, thrustRate: 55, brakeRate: 85, yawRate: 42, pitchRate: 26,
            rollRate: 75, accel: 0.95, drag: 0.018, fuelBurn: 0.5, heatRate: 0.15,
            coolRate: 6, warnTemp: 90, overheat: 110, shieldRegen: 3.2, lockTime: 20 },
};