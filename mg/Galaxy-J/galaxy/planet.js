// planet.js — генератор уникальной планеты с процедурной картой высот (CanvasTexture 512x512)
// Зависимости: THREE должен быть доступен глобально (window.THREE).

const PLANET = (() => {
  // Единый масштаб космоса (galaxy/cosmos.js). В viewer его может не быть.
  const SCALE = (typeof COSMOS !== "undefined" && COSMOS) ? COSMOS : null;

  // ---------------------------------------------------------------
  //  RNG
  // ---------------------------------------------------------------
  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function strHash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // ---------------------------------------------------------------
  //  Параметры планеты
  // ---------------------------------------------------------------
function computeParams1(star, planetIndex, opts = {})
{
    if (!star) throw new Error("PLANET.computeParams: star is required");

    // Базовый сид от звезды
    const starSeed =
      ((star.id | 0) * 2246822519) ^
      strHash((star.name || "") + "|" + (star.economy || ""));

  //const extraSeed = (opts.seed | 0) || planetIndex;
    const extraSeed = planetIndex;

    const seed = (starSeed ^ Math.imul(planetIndex + 1, 0x9e3779b1) ^ Math.imul(extraSeed + 1, 0x85ebca6b)) >>> 0;
    const rng = mulberry32(seed >>> 0);

    // console.log("👓👓👓---------------------:");
    // console.log("👓 seed       : ", seed);
    // console.log("👓 extraSeed  : ", extraSeed);

    const tech = Math.max(1, Math.min(15, star.tech | 0));
    const danger = typeof star.danger === "number" ? star.danger : 0;

    let klass;
    switch (star.economy)
    {   case "Industrial"  : klass = "rocky-dark"; break;
        case "Mining"      : klass = "rocky"     ; break;
        case "Agricultural": klass = "green"     ; break;
        case "Refinery"    : klass = "brown"     ; break;
        case "High-Tech"   : klass = "blue"      ; break;
        case "Tourism"     : klass = "vivid"     ; break;
        default            : klass = "rocky";
    }

    const pop       = Math.max(0, star.population || 0);
    const popFactor = Math.min(1, Math.log10(pop + 1) / 10);
    const radius    = 50 + popFactor * 170 + rng() * 200;

    // --- Палитра (Вода, Суша, Горы/Высоты) ---
    let colorWater, colorLand, colorHigh;

    if (klass === "green") {
      colorWater = new THREE.Color().setHSL(0.6 + rng() * 0.05, 0.7, 0.2 + rng() * 0.1);
      colorLand  = new THREE.Color().setHSL(0.25 + rng() * 0.1, 0.6 + rng() * 0.2, 0.3 + rng() * 0.15);
      colorHigh  = new THREE.Color().setHSL(0.1 + rng() * 0.05, 0.4, 0.4 + rng() * 0.1);
    } else if (klass === "blue") {
      colorWater = new THREE.Color().setHSL(0.6 + rng() * 0.05, 0.8, 0.15 + rng() * 0.1);
      colorLand  = new THREE.Color().setHSL(0.55 + rng() * 0.05, 0.6, 0.4 + rng() * 0.15);
      colorHigh  = new THREE.Color().setHSL(0.0, 0.0, 0.8 + rng() * 0.15);
    } else if (klass === "brown") {
      colorWater = new THREE.Color().setHSL(0.05 + rng() * 0.05, 0.6, 0.15 + rng() * 0.1);
      colorLand  = new THREE.Color().setHSL(0.08 + rng() * 0.05, 0.7, 0.3 + rng() * 0.15);
      colorHigh  = new THREE.Color().setHSL(0.12 + rng() * 0.05, 0.5, 0.5 + rng() * 0.15);
    } else if (klass === "vivid") {
      const h = rng();
      colorWater = new THREE.Color().setHSL(h, 0.8, 0.2 + rng() * 0.1);
      colorLand  = new THREE.Color().setHSL((h + 0.33) % 1, 0.8, 0.4 + rng() * 0.15);
      colorHigh  = new THREE.Color().setHSL((h + 0.66) % 1, 0.8, 0.6 + rng() * 0.15);
    } else if (klass === "rocky-dark") {
      colorWater = new THREE.Color().setHSL(0.0, 0.8, 0.1 + rng() * 0.05);
      colorLand  = new THREE.Color().setHSL(0.05 + rng() * 0.05, 0.3, 0.15 + rng() * 0.1);
      colorHigh  = new THREE.Color().setHSL(0.08 + rng() * 0.05, 0.4, 0.3 + rng() * 0.1);
    } else {
      colorWater = new THREE.Color().setHSL(0.6 + rng() * 0.1, 0.3, 0.15 + rng() * 0.1);
      colorLand  = new THREE.Color().setHSL(0.08 + rng() * 0.05, 0.2, 0.3 + rng() * 0.15);
      colorHigh  = new THREE.Color().setHSL(0.1 + rng() * 0.05, 0.1, 0.5 + rng() * 0.15);
    }

    // --- Атмосфера ---
    const hasAtmosphere = klass !== "rocky-dark" && rng() > 0.25;
    const atmoHue =
      klass === "green" ? 0.55 :
      klass === "blue"  ? 0.58 :
      0.55 + rng() * 0.1;
    const atmosphereColor = new THREE.Color().setHSL(atmoHue, 0.7, 0.6);
    const atmosphereScale = 1.04 + rng() * 0.04;
    const atmosphereIntensity = hasAtmosphere ? 0.4 + tech * 0.03 : 0;

    // --- Кольца ---
    const hasRings = rng() > 0.78 && radius > 200;
    const ringInner = radius * 1.6 + rng() * 20;
    const ringOuter = ringInner + 40 + rng() * 80;
    const ringColor = new THREE.Color().setHSL(
      colorLand.getHSL({ h: 0, s: 0, l: 0 }).h,
      0.4,
      0.6,
    );
    const ringTilt = (rng() - 0.5) * 0.6;

    const spinSpeed = 0.02 + rng() * 0.06;
    const dangerRangeFactor = 2 + rng() * 2;
    const noiseSeed = (seed >>> 0) % 10000;

    // ★ Уникальный сид для текстуры
    //   Смешиваем seed с индексом планеты, чтобы у каждой планеты
    //   в системе была своя карта высот.
    //   Формула — тот же трюк "xorshift + golden ratio", что и выше.
    const texSeed = (
      (seed ^ Math.imul(planetIndex + 1, 0x27d4eb2d)) >>> 0
    ) % 1_000_000;

    // Размер текстуры: 512 по умолчанию, но можно переопределить через opts
    const textureSize = Math.max(64, Math.min(2048, (opts.textureSize | 0) || 512));

    return {
      seed, klass, radius,
      colorWater, colorLand, colorHigh,
      hasAtmosphere, atmosphereColor, atmosphereScale, atmosphereIntensity,
      hasRings, ringInner, ringOuter, ringColor, ringTilt,
      spinSpeed, noiseSeed, texSeed, textureSize, dangerRangeFactor,
    };
  }

  function computeParams2(star, planetIndex, opts = {}) {
    if (!star) throw new Error("PLANET.computeParams: star is required");

    // ---------------------------------------------------------------
    //  Сид
    // ---------------------------------------------------------------
    const starSeed =
      ((star.id | 0) * 2246822519) ^
      strHash((star.name || "") + "|" + (star.economy || ""));

    const extraSeed = planetIndex;

    const seed = (
      starSeed ^
      Math.imul(planetIndex + 1, 0x9e3779b1) ^
      Math.imul(extraSeed + 1, 0x85ebca6b)
    ) >>> 0;

    const rng = mulberry32(seed >>> 0);

    const tech   = Math.max(1, Math.min(15, star.tech | 0));
    const danger = typeof star.danger === "number" ? star.danger : 0;

    // ---------------------------------------------------------------
    //  Класс планеты (по экономике звезды)
    // ---------------------------------------------------------------
    let klass;
    switch (star.economy) {
      case "Industrial":   klass = "rocky-dark"; break;
      case "Mining":       klass = "rocky";      break;
      case "Agricultural": klass = "green";      break;
      case "Refinery":     klass = "brown";      break;
      case "High-Tech":    klass = "blue";       break;
      case "Tourism":      klass = "vivid";      break;
      default:             klass = "rocky";
    }

    // ---------------------------------------------------------------
    //  Уникальные модификаторы цвета для этой планеты
    //  (одинаковые для всех трёх слоёв — вода/суша/горы)
    // ---------------------------------------------------------------
    // hueShift: сдвиг по цветовому кругу, ±0.09 (~±32°)
    const hueShift   = (rng() - 0.5) * 0.18;
    // satBoost: множитель насыщенности 0.7..1.3
    const satBoost   = 0.7 + rng() * 0.6;
    // lightBoost: множитель яркости 0.75..1.25
    const lightBoost = 0.75 + rng() * 0.5;
    // контраст между водой и сушей 0.8..1.2
    const contrast   = 0.8 + rng() * 0.4;

    // Вспомогательная функция: HSL → сдвиг → обратно
    const tint = (color) => {
      const hsl = { h: 0, s: 0, l: 0 };
      color.getHSL(hsl);
      hsl.h = (hsl.h + hueShift + 1) % 1;
      hsl.s = Math.min(1, hsl.s * satBoost);
      hsl.l = Math.min(1, Math.max(0.02, hsl.l * lightBoost));
      return new THREE.Color().setHSL(hsl.h, hsl.s, hsl.l);
    };

    // Утилита: случайное значение вокруг центра с заданным разбросом,
    // зажатое в [lo, hi]
    const vary = (center, spread, lo = 0, hi = 1) => {
      const v = center + (rng() - 0.5) * 2 * spread;
      return Math.min(hi, Math.max(lo, v));
    };

    // ---------------------------------------------------------------
    //  Палитра (Вода, Суша, Горы)
    //  Сначала выбираем «центры» по классу, потом разбрасываем rng,
    //  потом применяем tint() для уникальности на планету.
    // ---------------------------------------------------------------
    let colorWater, colorLand, colorHigh;

    if (klass === "green") {
      // Землеподобная: синяя вода, зелёная суша, бурые/жёлтые горы
      colorWater = new THREE.Color().setHSL(
        vary(0.58, 0.06, 0.50, 0.66),
        vary(0.70, 0.15, 0.40, 1.00),
        vary(0.20, 0.08, 0.10, 0.35),
      );
      colorLand = new THREE.Color().setHSL(
        vary(0.28, 0.08, 0.15, 0.42),
        vary(0.60, 0.20, 0.30, 1.00),
        vary(0.35, 0.10, 0.20, 0.55),
      );
      colorHigh = new THREE.Color().setHSL(
        vary(0.10, 0.05, 0.04, 0.18),
        vary(0.40, 0.15, 0.15, 0.70),
        vary(0.45, 0.10, 0.30, 0.65),
      );
    } else if (klass === "blue") {
      // Высокотехнологичная: бирюзовая вода, сталь/лёд на суше
      colorWater = new THREE.Color().setHSL(
        vary(0.58, 0.08, 0.48, 0.68),
        vary(0.80, 0.15, 0.45, 1.00),
        vary(0.15, 0.08, 0.08, 0.30),
      );
      colorLand = new THREE.Color().setHSL(
        vary(0.55, 0.08, 0.45, 0.65),
        vary(0.60, 0.20, 0.30, 1.00),
        vary(0.42, 0.10, 0.25, 0.60),
      );
      colorHigh = new THREE.Color().setHSL(
        vary(0.00, 0.05, 0.90, 1.00),
        vary(0.10, 0.10, 0.00, 0.30),
        vary(0.80, 0.10, 0.65, 0.95),
      );
    } else if (klass === "brown") {
      // Пустынная / ржавая
      colorWater = new THREE.Color().setHSL(
        vary(0.06, 0.05, 0.00, 0.15),
        vary(0.60, 0.15, 0.35, 0.90),
        vary(0.15, 0.07, 0.08, 0.28),
      );
      colorLand = new THREE.Color().setHSL(
        vary(0.08, 0.06, 0.02, 0.18),
        vary(0.70, 0.15, 0.40, 1.00),
        vary(0.32, 0.10, 0.20, 0.50),
      );
      colorHigh = new THREE.Color().setHSL(
        vary(0.12, 0.06, 0.05, 0.22),
        vary(0.50, 0.15, 0.25, 0.80),
        vary(0.52, 0.12, 0.35, 0.70),
      );
    } else if (klass === "vivid") {
      // Туризм: яркие «психоделические» миры
      const h = rng();
      colorWater = new THREE.Color().setHSL(
        (h + 0.00) % 1,
        vary(0.85, 0.10, 0.60, 1.00),
        vary(0.20, 0.08, 0.10, 0.35),
      );
      colorLand = new THREE.Color().setHSL(
        (h + 0.33) % 1,
        vary(0.85, 0.10, 0.60, 1.00),
        vary(0.42, 0.10, 0.25, 0.60),
      );
      colorHigh = new THREE.Color().setHSL(
        (h + 0.66) % 1,
        vary(0.85, 0.10, 0.60, 1.00),
        vary(0.62, 0.10, 0.45, 0.80),
      );
    } else if (klass === "rocky-dark") {
      // Промышленная: тёмная, кровавая
      colorWater = new THREE.Color().setHSL(
        vary(0.00, 0.04, 0.00, 0.08),
        vary(0.80, 0.15, 0.50, 1.00),
        vary(0.10, 0.05, 0.04, 0.20),
      );
      colorLand = new THREE.Color().setHSL(
        vary(0.05, 0.05, 0.00, 0.12),
        vary(0.30, 0.15, 0.10, 0.55),
        vary(0.15, 0.07, 0.08, 0.28),
      );
      colorHigh = new THREE.Color().setHSL(
        vary(0.08, 0.05, 0.02, 0.15),
        vary(0.40, 0.15, 0.20, 0.65),
        vary(0.30, 0.10, 0.18, 0.45),
      );
    } else {
      // rocky (по умолчанию): серо-каменная
      colorWater = new THREE.Color().setHSL(
        vary(0.60, 0.10, 0.45, 0.72),
        vary(0.30, 0.15, 0.10, 0.55),
        vary(0.15, 0.07, 0.08, 0.28),
      );
      colorLand = new THREE.Color().setHSL(
        vary(0.08, 0.06, 0.02, 0.18),
        vary(0.20, 0.15, 0.05, 0.45),
        vary(0.32, 0.10, 0.20, 0.50),
      );
      colorHigh = new THREE.Color().setHSL(
        vary(0.10, 0.05, 0.04, 0.18),
        vary(0.10, 0.10, 0.00, 0.30),
        vary(0.52, 0.12, 0.35, 0.70),
      );
    }

    // Применяем уникальный tint (hueShift / satBoost / lightBoost)
    colorWater = tint(colorWater);
    colorLand  = tint(colorLand);
    colorHigh  = tint(colorHigh);

    // Небольшой контрастный «разброс» между водой и сушей
    // (чтобы у одних планет вода была темнее суши, у других — наоборот)
    {
      const wl = { h: 0, s: 0, l: 0 };
      const ll = { h: 0, s: 0, l: 0 };
      colorWater.getHSL(wl);
      colorLand.getHSL(ll);
      wl.l = Math.min(1, Math.max(0.02, wl.l * (2 - contrast)));
      ll.l = Math.min(1, Math.max(0.02, ll.l * contrast));
      colorWater.setHSL(wl.h, wl.s, wl.l);
      colorLand.setHSL(ll.h,  ll.s, ll.l);
    }

    // ---------------------------------------------------------------
    //  Размер планеты
    // ---------------------------------------------------------------
    const epic      = !!opts.epic;
    const pop       = Math.max(0, star.population || 0);
    const popFactor = Math.min(1, Math.log10(pop + 1) / 10);
    const heroMin   = SCALE ? SCALE.HERO_RADIUS_MIN : 4600;
    const heroMax   = SCALE ? SCALE.HERO_RADIUS_MAX : 5800;
    const radius    = epic
      ? heroMin + rng() * (heroMax - heroMin)
      : 50 + popFactor * 170 + rng() * 200;

    // ---------------------------------------------------------------
    //  Атмосфера
    // ---------------------------------------------------------------
    const hasAtmosphere = epic ? true : klass !== "rocky-dark" && rng() > 0.25;

    // Оттенок атмосферы зависит от класса + случайный сдвиг,
    // но НЕ совпадает с цветом воды (иначе сливается)
    let atmoHue;
    if (klass === "green") atmoHue = 0.55 + (rng() - 0.5) * 0.06;
    else if (klass === "blue") atmoHue = 0.58 + (rng() - 0.5) * 0.06;
    else if (klass === "brown") atmoHue = 0.08 + (rng() - 0.5) * 0.08;
    else if (klass === "vivid") atmoHue = rng();
    else atmoHue = 0.55 + (rng() - 0.5) * 0.2;

    const atmosphereColor = new THREE.Color().setHSL(
      (atmoHue + 1) % 1,
      0.5 + rng() * 0.4,
      0.55 + rng() * 0.2,
    );
    const atmosphereScale     = (epic ? 1.025 + rng() * 0.015 : 1.04 + rng() * 0.04);
    const atmosphereIntensity = hasAtmosphere
      ? (epic ? 0.85 + tech * 0.02 : 0.4 + tech * 0.03)
      : 0;

    // ---------------------------------------------------------------
    //  Кольца
    // ---------------------------------------------------------------
    const hasRings  = !epic && rng() > 0.78 && radius > 200;
    const ringInner = radius * 1.6 + rng() * 20;
    const ringOuter = ringInner + 40 + rng() * 80;

    // Цвет кольца: смесь суши и гор, но со своим hue-сдвигом
    const ringHSL = { h: 0, s: 0, l: 0 };
    colorLand.getHSL(ringHSL);
    const ringColor = new THREE.Color().setHSL(
      (ringHSL.h + 0.5 + (rng() - 0.5) * 0.3 + 1) % 1,
      0.3 + rng() * 0.4,
      0.5 + rng() * 0.3,
    );
    const ringTilt = (rng() - 0.5) * 0.6;

    // ---------------------------------------------------------------
    //  Прочие параметры
    // ---------------------------------------------------------------
    const spinSpeed         = epic ? 0.045 + rng() * 0.025 : 0.02 + rng() * 0.06;
    const dangerRangeFactor = epic ? 1.2 : 2 + rng() * 2;
    const noiseSeed         = (seed >>> 0) % 10000;
    // Огни городов — только у героической планеты, и то сдержанно:
    // ночная сторона должна читаться как тёмная, а не как звёздное поле.
    const cityLights        = epic ? 0.6 : 0.0;

    // Уникальный сид для текстуры
    const texSeed = (
      (seed ^ Math.imul(planetIndex + 1, 0x27d4eb2d)) >>> 0
    ) % 1_000_000;

    const textureSize = Math.max(
      64,
      Math.min(2048, (opts.textureSize | 0) || 512),
    );

    return {
      seed, klass, radius,
      colorWater, colorLand, colorHigh,
      // 🔽 новые поля — для уникальности цвета
      hueShift, satBoost, lightBoost, contrast,
      hasAtmosphere, atmosphereColor, atmosphereScale, atmosphereIntensity,
      hasRings, ringInner, ringOuter, ringColor, ringTilt,
      spinSpeed, noiseSeed, texSeed, textureSize, dangerRangeFactor,
      epic, cityLights,
    };
  }

  // ===============================================================
  //  Одноразовая генерация карты высот 512x512 (CanvasTexture)
  // ===============================================================
  function makePlanetTexture(params) {
    const SIZE = params.textureSize || 512;

    // Быстрый детерминированный value-noise
    const hash2 = (x, y, s) => {
      let h = (x | 0) ^ Math.imul(y | 0, 0x27d4eb2d) ^ Math.imul(s | 0, 0x165667b1);
      h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
      h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
      h = h ^ (h >>> 16);
      return (h >>> 0) / 4294967296;
    };

    const smooth = (t) => t * t * (3 - 2 * t);

    const valueNoise = (x, y, s) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const a = hash2(xi,     yi,     s);
      const b = hash2(xi + 1, yi,     s);
      const c = hash2(xi,     yi + 1, s);
      const d = hash2(xi + 1, yi + 1, s);
      const u = smooth(xf), v = smooth(yf);
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    };

    const fbm2 = (x, y, s, octaves = 5) => {
      let v = 0, amp = 0.5, freq = 1;
      for (let i = 0; i < octaves; i++) {
        v += amp * valueNoise(x * freq, y * freq, s + i * 17);
        freq *= 2;
        amp *= 0.5;
      }
      return v;
    };

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(SIZE, SIZE);

    const s = params.texSeed | 0;

    for (let y = 0; y < SIZE; y++) {
      const v = y / (SIZE - 1);
      const theta = v * Math.PI;

      for (let x = 0; x < SIZE; x++) {
        const u = x / (SIZE - 1);
        const phi = u * Math.PI * 2;

        // Сферические координаты — шум без шва и полюсных артефактов
        const nx = Math.sin(theta) * Math.cos(phi);
        const ny = Math.cos(theta);
        const nz = Math.sin(theta) * Math.sin(phi);

        const continents = fbm2(nx * 2.0 + s, ny * 2.0 + s, s, 4);
        const detail     = fbm2(nx * 8.0 + s, nz * 8.0 + s, s + 99, 3);
        let elev = continents * 0.75 + detail * 0.25;
        elev = Math.max(0, Math.min(1, elev));

        const e = Math.round(elev * 255);
        const idx = (y * SIZE + x) * 4;
        img.data[idx + 0] = e;
        img.data[idx + 1] = e;
        img.data[idx + 2] = e;
        img.data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  // ===============================================================
  //  Шейдеры планеты
  // ===============================================================
  const planetVert = /* glsl */ `
    varying vec3 vWorldPos;
    varying vec3 vWorldNormal;
    varying vec2 vUv;

    void main() {
      vUv = uv;
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPos.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const planetFrag = /* glsl */ `
    precision highp float;

    varying vec3 vWorldPos;
    varying vec3 vWorldNormal;
    varying vec2 vUv;

    uniform sampler2D uElevTex;
    uniform vec3  uColorWater;
    uniform vec3  uColorLand;
    uniform vec3  uColorHigh;
    uniform vec3  uAtmosphereColor;
    uniform float uAtmosphereIntensity;
    uniform vec3  uLightDir;
    uniform vec3  uLightColor;
    uniform float uCityLights;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      // Карта высот: красный канал
      float elev = texture2D(uElevTex, vUv).r;

      // Широта для полярных шапок (vUv.y: 0 = полюс, 1 = полюс)
      float lat = abs(cos(vUv.y * 3.14159265));

      // Выбор биома по высоте
      vec3 color;
      float waterLevel    = 0.42;
      float beachLevel    = waterLevel + 0.05;
      float mountainLevel = 0.75;

      if (elev < waterLevel) {
        float depth = smoothstep(0.1, waterLevel, elev);
        color = mix(uColorWater * 0.3, uColorWater, depth);
      } else if (elev < beachLevel) {
        float t = (elev - waterLevel) / (beachLevel - waterLevel);
        color = mix(uColorWater * 1.2, uColorLand, t);
      } else if (elev < mountainLevel) {
        float t = (elev - beachLevel) / (mountainLevel - beachLevel);
        color = mix(uColorLand, uColorHigh * 0.8, t);
      } else {
        float t = (elev - mountainLevel) / (1.0 - mountainLevel);
        color = mix(uColorHigh, vec3(0.9, 0.95, 1.0), t * 0.5);
      }

      // Полярные шапки: компактнее и не белоснежные, чтобы не «выжигать»
      // половину диска и не прятать рельеф.
      float iceCap = smoothstep(0.82, 0.97, lat + elev * 0.22);
      color = mix(color, vec3(0.72, 0.80, 0.86), iceCap);

      vec3 N = normalize(vWorldNormal);
      vec3 L = normalize(uLightDir);
      vec3 V = normalize(cameraPosition - vWorldPos);

      // Свет приходит строго от звезды: N·L. Ночь почти без засветки.
      float NdotL = dot(N, L);
      float lit = smoothstep(-0.08, 0.16, NdotL);
      float diffuse = max(NdotL, 0.0);

      float spec = 0.0;
      if (elev < waterLevel) {
        vec3 H = normalize(L + V);
        spec = pow(max(dot(N, H), 0.0), 84.0) * 0.18;
      }

      float city = 0.0;
      if (elev > waterLevel + 0.015) {
        vec2 cityCell = floor(vUv * vec2(900.0, 450.0));
        city = smoothstep(0.9975, 1.0, hash21(cityCell));
      }

      float nightMask = 1.0 - smoothstep(-0.18, 0.04, NdotL);

      // Дневная сторона: мягкий ламбертовский свет, максимум ~0.75 от альбедо —
      // текстура читается, а планета не уходит в белый и не блумит как звезда.
      vec3 dayColor = color * (0.035 + diffuse * 0.72) * uLightColor + spec * uLightColor;

      // Ночная сторона: почти чёрная. Только редкие огни городов на суше.
      vec3 nightColor = color * 0.006 + uColorWater * 0.005;
      nightColor += vec3(1.0, 0.72, 0.36) * city * nightMask * uCityLights * 1.2;

      float rim = 1.0 - max(dot(N, V), 0.0);
      rim = pow(rim, 3.0) * uAtmosphereIntensity;
      vec3 rimColor = uAtmosphereColor * rim * (0.04 + 0.96 * smoothstep(-0.1, 0.4, NdotL));

      vec3 finalColor = mix(nightColor, dayColor, lit) + rimColor;

      gl_FragColor = vec4(finalColor, 1.0);
    }
  `;

  // ===============================================================
  //  Шейдеры атмосферы
  // ===============================================================
  const atmosVert = /* glsl */ `
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPos.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const atmosFrag = /* glsl */ `
    precision highp float;
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    uniform vec3 uAtmosphereColor;
    uniform vec3 uLightDir;
    uniform float uIntensity;

    void main() {
      vec3 N = normalize(vWorldNormal);
      vec3 V = normalize(cameraPosition - vWorldPos);
      vec3 L = normalize(uLightDir);

      float rim = 1.0 - max(dot(N, V), 0.0);
      rim = pow(rim, 2.5);

      // Атмосфера светится только дневным лимбом. Ночью — практически чёрная.
      float sunAlignment = max(dot(N, L), 0.0);
      float sunScatter = 0.03 + pow(sunAlignment, 1.5);

      float alpha = rim * uIntensity * sunScatter;
      vec3 color = uAtmosphereColor * alpha * 1.15;

      gl_FragColor = vec4(color, alpha * 0.75);
    }
  `;

  // ===============================================================
  //  Шейдеры колец
  // ===============================================================
  const ringVert = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorldNormal;
    void main() {
      vUv = uv;
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const ringFrag = /* glsl */ `
    precision highp float;
    varying vec2 vUv;
    varying vec3 vWorldNormal;
    uniform vec3 uRingColor;
    uniform vec3 uLightDir;
    uniform float uSeed;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                 mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }

    void main() {
      float r = vUv.x;

      float bands = noise(vec2(r * 50.0, uSeed)) * 0.5 + 0.5;
      float gaps  = smoothstep(0.3, 0.35, noise(vec2(r * 20.0, uSeed * 0.5)));
      float alpha = bands * gaps;

      alpha *= smoothstep(0.0, 0.1, r) * smoothstep(1.0, 0.9, r);

      vec3 N = normalize(vWorldNormal);
      vec3 L = normalize(uLightDir);
      // Кольца, как и планета, освещены только звездой (ночная сторона темнеет).
      float diff = max(dot(N, L), 0.0) * 0.75 + 0.04;

      vec3 color = uRingColor * diff;
      gl_FragColor = vec4(color, alpha * 0.7);
    }
  `;

  // ===============================================================
  //  Создание мешей
  // ===============================================================
  function makePlanetMesh(params, lightDir, lightColor, elevTex) {
    const geo = new THREE.SphereGeometry(params.radius, 64, 64);
    const mat = new THREE.ShaderMaterial({
      vertexShader: planetVert,
      fragmentShader: planetFrag,
      uniforms: {
        uElevTex:            { value: elevTex },
        uColorWater:         { value: params.colorWater },
        uColorLand:          { value: params.colorLand },
        uColorHigh:          { value: params.colorHigh },
        uAtmosphereColor:    { value: params.atmosphereColor },
        uAtmosphereIntensity:{ value: params.atmosphereIntensity },
        uLightDir:           { value: lightDir },
        uLightColor:         { value: lightColor },
        uCityLights:         { value: params.cityLights ?? 0.3 },
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.radius = params.radius;
    mesh.userData.klass = params.klass;
    return mesh;
  }

  function makeAtmosphere(params, lightDir) {
    if (!params.hasAtmosphere || params.atmosphereIntensity <= 0) return null;
    const geo = new THREE.SphereGeometry(
      params.radius * params.atmosphereScale,
      48,
      48,
    );
    const mat = new THREE.ShaderMaterial({
      vertexShader: atmosVert,
      fragmentShader: atmosFrag,
      uniforms: {
        uAtmosphereColor: { value: params.atmosphereColor },
        uLightDir:        { value: lightDir },
        uIntensity:       { value: params.atmosphereIntensity },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.isAtmosphere = true;
    return mesh;
  }

  function makeRings(params, lightDir) {
    if (!params.hasRings) return null;
    const geo = new THREE.RingGeometry(
      params.ringInner,
      params.ringOuter,
      128,
      4,
    );

    // UV.x = 0 (внутренний край) → 1 (внешний край)
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const v3 = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v3.fromBufferAttribute(pos, i);
      const len = v3.length();
      uv.setXY(
        i,
        (len - params.ringInner) / (params.ringOuter - params.ringInner),
        1,
      );
    }

    const mat = new THREE.ShaderMaterial({
      vertexShader: ringVert,
      fragmentShader: ringFrag,
      uniforms: {
        uRingColor: { value: params.ringColor },
        uLightDir:  { value: lightDir },
        uSeed:      { value: params.noiseSeed * 0.01 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = Math.PI / 2 + params.ringTilt;
    return mesh;
  }

  // ===============================================================
  //  Публичное API
  // ===============================================================
  return {
    getParams(star) {
      return computeParams(star);
    },

    generate(star, id, opts = {})
    {
      let params = null;

      switch(id)
      {
        case  0: params = computeParams1(star, id, opts);
        case  1: params = computeParams2(star, id, opts);
        default: params = computeParams2(star, id, opts);
      }

      // Направление на звезду для освещения
      let lightDir   = new THREE.Vector3(1, 0.5, 0.7).normalize();
      let lightColor = new THREE.Color(1, 1, 1);

      if (opts.starPosition && opts.position) {
        lightDir = new THREE.Vector3()
          .subVectors(opts.starPosition, opts.position)
          .normalize();
      } else if (opts.starPosition) {
        lightDir = new THREE.Vector3()
          .subVectors(opts.starPosition, new THREE.Vector3(0, 0, 0))
          .normalize();
      }

      if (opts.starLightColor) {
        lightColor = opts.starLightColor;
      }

      // ★ Один раз генерируем текстуру 512x512
      const elevTex = makePlanetTexture(params);

      const mesh = makePlanetMesh(params, lightDir, lightColor, elevTex);
      const atmosphere = makeAtmosphere(params, lightDir);
      if (atmosphere) mesh.add(atmosphere);

      const rings = makeRings(params, lightDir);
      if (rings) mesh.add(rings);

      const update = (dt) => {
        mesh.rotation.y += params.spinSpeed * dt;
      };

      const getDangerLevel = (playerPosition) => {
        if (!playerPosition) return 0;
        const worldPos = new THREE.Vector3();
        mesh.getWorldPosition(worldPos);

        const dist = playerPosition.distanceTo(worldPos);
        const r = params.radius;
        const outer = r * params.dangerRangeFactor;

        if (dist <= r) return 1.0;
        if (dist >= outer) return 0.0;

        const t = (dist - r) / (outer - r);
        const s = t * t * (3 - 2 * t);
        return 1.0 - s;
      };

      return {
        mesh,
        atmosphere,
        rings,
        params,
        update,
        getDangerLevel,
        elevTex, // ★ чтобы можно было dispose-нуть
      };
    },

    dispose(handle) {
      if (!handle) return;
      const objs = [handle.mesh, handle.atmosphere, handle.rings];
      for (const obj of objs) {
        if (!obj) continue;
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.());
        else obj.material?.dispose?.();
      }
      handle.elevTex?.dispose?.();
    },
  };
})();


///----------------------------------------------------------------------------|
/// Все планеты в текущей Звёздной системе.
///   <--- galaxy.js
///----------------------------------------------------------------------------:
class PlanetsManager
{
    #planets = [];    // массив хэндлов PLANET.generate(...)
    #scene   = null;  // ссылка на сцену THREE
    #starPos = null;  // позиция текущей звезды (THREE.Vector3)

    // Космический масштаб:
    //   #arrivalDir — направление ОТ звезды К точке выхода из гиперпрыжка;
    //   #revealScale — текущий визуальный масштаб планет (0..1), растёт при подлёте.
    #arrivalDir  = null;
    #revealScale = 0;
    // «Система проявлена»: после первого полного раскрытия планеты больше не
    // сжимаются и не исчезают, даже если улететь от звезды или облететь планету
    // с ночной стороны. Сбрасывается только при новом кадре прибытия.
    #revealed    = false;

    get planets(){ return this.#planets; }
    get revealScale(){ return this.#revealScale; }

    /// Направление от звезды к точке выхода. Нужно EPIC.frameArrival().
    getArrivalDirection()
    {   return this.#arrivalDir ? this.#arrivalDir.clone() : null;
    }

    getStarPos()
    {   return this.#starPos;
    }

    /// Сбросить «проявленность» системы (новый выход из прыжка / рестарт).
    restartReveal()
    {
        this.#revealed = false;
        this.#revealScale = 0;
        for (const p of this.#planets) p.mesh.visible = false;
    }

    constructor(scene)
    {
        this.#scene = scene;
    }

    ///----------------------------------------------------
    /// Создание всех планет для заданной звезды.
    ///----------------------------------------------------
    initStar(star, starPos)
    {
        if (!star || !starPos) return;

        this.#starPos = starPos;

        const S = (typeof COSMOS !== "undefined" && COSMOS) ? COSMOS : null;
        const num = (key, fallback) => (S && typeof S[key] === "number") ? S[key] : fallback;
        const deg = THREE.MathUtils.degToRad;

        // ------------------------------------------------------------------
        //  Точка выхода из гиперпрыжка (детерминированная для этой звезды).
        //  От неё строим систему: героическая планета должна лежать ЗА звездой,
        //  чтобы при подлёте она вырастала на фоне, не перекрывая курс к звезде.
        // ------------------------------------------------------------------
        const arrivalRng = UniverseJS.utils.mulberry32(
            ((star.seed | 0) ^ 0x9e3779b9) >>> 0
        );
        const arrivalY  = (arrivalRng() - 0.5) * 0.7;
        const arrivalAz = arrivalRng() * Math.PI * 2;
        const arrivalR  = Math.sqrt(Math.max(0, 1 - arrivalY * arrivalY));
        const n = new THREE.Vector3(
            Math.cos(arrivalAz) * arrivalR,
            arrivalY,
            Math.sin(arrivalAz) * arrivalR
        ).normalize();
        this.#arrivalDir = n.clone();

        // Базис вокруг оси «звезда → камера»: u, v задают плоскости орбит.
        const rng = UniverseJS.utils.mulberry32(star.seed);
        const u = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0));
        if (u.lengthSq() < 1e-6) {
            u.crossVectors(n, new THREE.Vector3(0, 0, 1));
        }
        u.normalize();
        u.applyAxisAngle(n, rng() * Math.PI * 2);
        const v = new THREE.Vector3().crossVectors(n, u).normalize();

        const dirFromAngles = (theta, phi) => {
            const s = Math.sin(theta);
            return new THREE.Vector3()
                .copy(n)
                .multiplyScalar(Math.cos(theta))
                .addScaledVector(u, s * Math.cos(phi))
                .addScaledVector(v, s * Math.sin(phi))
                .normalize();
        };

        // Планеты: число зависит от tech
        const count = Math.min(5, 1 + Math.floor((star.tech || 1) / 4));

        // Свет для планет берём от цвета этой звезды (чуть разбавленный,
        // чтобы альбедо не тонуло): день освещён светилом, ночь — тёмная.
        let starLightColor = null;
        try {
            if (typeof StarA !== "undefined" && StarA && typeof StarA.getParams === "function") {
                const sp = StarA.getParams(star);
                if (sp && sp.lightColor) {
                    const hsl = { h: 0, s: 0, l: 0 };
                    sp.lightColor.getHSL(hsl);
                    starLightColor = new THREE.Color().setHSL(
                        hsl.h,
                        Math.min(0.35, hsl.s * 0.35),
                        0.94
                    );
                }
            }
        } catch (_) {
            starLightColor = null;
        }

        const heroTheta = deg(
            num("HERO_FAR_ANGLE_MIN_DEG", 140) +
            rng() * (num("HERO_FAR_ANGLE_MAX_DEG", 158) - num("HERO_FAR_ANGLE_MIN_DEG", 140))
        );
        const heroPhi = rng() * Math.PI * 2;
        const heroDir = dirFromAngles(heroTheta, heroPhi);

        let heroOrbit = 0;

        for (let i = 0; i < count; i++)
        {
            const isHero = i === 0;

            let theta, phi, planetDir, orbit;

            if (isHero) {
                theta     = heroTheta;
                phi       = heroPhi;
                planetDir = heroDir;
                orbit     = 20000; // предварительно; уточним после генерации радиуса
            } else {
                theta = deg(
                    num("OTHER_ANGLE_MIN_DEG", 52) +
                    rng() * (num("OTHER_ANGLE_MAX_DEG", 168) - num("OTHER_ANGLE_MIN_DEG", 52))
                );
                phi       = rng() * Math.PI * 2;
                planetDir = dirFromAngles(theta, phi);
                orbit     = heroOrbit +
                    num("OTHER_ORBIT_OFFSET", 2600) +
                    (i - 1) * num("OTHER_ORBIT_STEP", 1950) +
                    rng() * num("OTHER_ORBIT_JITTER", 900);
            }

            const pos = planetDir.clone().multiplyScalar(orbit);

            const p = PLANET.generate(star, i, {
                position    :     pos, // направление от звезды для света
                starPosition: starPos,
                textureSize : isHero ? 1024 : 512,
                epic        : isHero,
                starLightColor,
                seed        : star.seed
            });

            // Героическая планета: орбита привязана к её огромному радиусу.
            // Станция на орбите 2.6–3.0 R остаётся далеко от светила.
            if (isHero) {
                orbit = p.params.radius * num("HERO_ORBIT_MULT", 3.6) +
                        num("HERO_ORBIT_ADD", 2500);
                heroOrbit = orbit;
                pos.copy(planetDir).multiplyScalar(orbit);
            }

            // =========================================================
            // Рандомная ориентация планеты (кватернион)
            // =========================================================
            const q = new THREE.Quaternion();
            const rotDir = new THREE.Vector3(
              rng() * 2 - 1,
              rng() * 2 - 1,
              rng() * 2 - 1
            ).normalize();

            const up   = new THREE.Vector3(0, 1, 0);
            const axis = new THREE.Vector3().crossVectors(rotDir, up).normalize();
            if (axis.length() < 0.1) {
              p.mesh.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
            } else {
              const angle = rng() * Math.PI * 2;
              q.setFromAxisAngle(axis, angle);
              p.mesh.quaternion.copy(q);
            }
            // =========================================================

            p.mesh.position.copy(pos);
            this.#scene.add(p.mesh);
            this.#planets.push(p);
        }

        // Гарантируем корректный boundingSphere для всех планет
        for (const p of this.planets)
        {   if (p.mesh.geometry && !p.mesh.geometry.boundingSphere)
            {   p.mesh.geometry.computeBoundingSphere();
            }
        }
    }

    ///----------------------------------------------------
    /// Видимость планет по расстоянию до звезды.
    ///   В точке выхода (36 000) планет нет — только спичечная головка звезды.
    ///   При подлёте (33 000 → 21 000) они плавно «проявляются»: реальный размер
    ///   растёт от 2% до 100%, поэтому на горизонте не возникает внезапного
    ///   гигантского диска. Готовая планета в ~110–280 раз больше станции
    ///   (станция — точка на её фоне). Столкновения используют полный радиус.
    ///   hidden === true — прыжок: система полностью скрыта.
    ///----------------------------------------------------
    applyVisibility(viewerPos, hidden = false)
    {
        const S = (typeof COSMOS !== "undefined" && COSMOS) ? COSMOS : null;
        const num = (key, fallback) => (S && typeof S[key] === "number") ? S[key] : fallback;

        const hideAll = () => {
            this.#revealScale = 0;
            for (const p of this.#planets) p.mesh.visible = false;
        };

        if (hidden || !viewerPos || !this.#starPos) {
            hideAll();
            return;
        }

        // Система уже была раскрыта при подлёте — держим полный размер.
        if (this.#revealed) {
            this.#revealScale = 1;
            for (const p of this.#planets) {
                p.mesh.visible = true;
                p.mesh.scale.setScalar(1);
            }
            return;
        }

        const distToStar = viewerPos.distanceTo(this.#starPos);
        const far  = num("PLANET_REVEAL_FAR", 33000);
        const near = num("PLANET_REVEAL_NEAR", 21000);
        const k    = THREE.MathUtils.clamp((far - distToStar) / (far - near), 0, 1);

        if (k <= 0.0001) {
            hideAll();
            return;
        }

        if (k >= 1) {
            this.#revealed = true;
        }

        const minScale = num("PLANET_REVEAL_MIN_SCALE", 0.02);
        const scale    = minScale + (1 - minScale) * Math.pow(k, 2.2);
        this.#revealScale = scale;

        for (const p of this.#planets) {
            p.mesh.visible = true;
            p.mesh.scale.setScalar(scale);
        }
    }

    ///----------------------------------------------------
    /// Обновление всех планет (вызывать каждый кадр).
    ///   viewerPos — позиция камеры для проявления планет;
    ///   hidden    — идёт гиперпрыжок (система не показывается).
    ///----------------------------------------------------
    update(dt, viewerPos = null, hidden = false)
    {
        if (viewerPos || hidden) this.applyVisibility(viewerPos, hidden);
        for (const p of this.#planets) p.update(dt);
    }

    ///----------------------------------------------------
    /// Проверка столкновения с планетами.
    ///   Возвращает { killed, danger, reason } — убит ли игрок и уровень
    ///   опасности (для щита / вспышки урона).
    ///----------------------------------------------------
    checkCollision(playerWorldPos, dt)
    {
        let killed = false;
        let reason = null;
        let maxDanger = 0;

        for (const p of this.#planets)
        {
            const dangerLevel = p.getDangerLevel(playerWorldPos);

            if (dangerLevel > 0.99)
            {
                killed = true;
                reason = { text: "СГОРЕЛ В АТМОСФЕРЕ ПЛАНЕТЫ", scarf: 100 };
                break;
            }
            else if (dangerLevel > 0.1)
            {
                maxDanger = Math.max(maxDanger, dangerLevel);
            }
        }

        return { killed, reason, danger: maxDanger };
    }

    ///----------------------------------------------------
    /// Контакты для радара.
    ///----------------------------------------------------
    getRadarContacts()
    {
        const contacts = [];
        for (let i = 0; i < this.#planets.length; i++) {
            contacts.push({
                id:   "pl_" + i,
                pos:  this.#planets[i].mesh.position,
                kind: "planet",
            });
        }
        return contacts;
    }

    ///----------------------------------------------------
    /// Очистка всех планет со сцены и освобождение ресурсов.
    ///----------------------------------------------------
    clear()
    {
        for (const p of this.#planets)
        {
            this.#scene.remove(p.mesh);
            if (p.atmosphere) this.#scene.remove(p.atmosphere);
            if (p.rings)      this.#scene.remove(p.rings);
            PLANET.dispose(p);
        }
        this.#planets.length = 0;
        this.#starPos = null;
        this.#arrivalDir = null;
        this.#revealScale = 0;
        this.#revealed = false;
    }

    getMaxDanger(pos)
    {
        let worst = 0;
        for (const p of this.#planets) {
            if (p.getDangerLevel) {
                worst = Math.max(worst, p.getDangerLevel(pos));
            }
        }
        return worst;
    }

    ///----------------------------------------------------
    /// Отладочная информация о планетах текущей системы.
    ///----------------------------------------------------
    debug()
    {
        const arr = this.#planets;

        if (!arr.length) {
            console.log("[PlanetsManager] планет нет");
            return;
        }

        console.group(`[PlanetsManager] планет: ${arr.length}`);
        console.table(
            arr.map((p, i) => ({
              //"#":         i,
                pos:      `(${p.mesh.position.x.toFixed(0)},` + 
                          ` ${p.mesh.position.y.toFixed(0)},` + 
                          ` ${p.mesh.position.z.toFixed(0)})`,
                radius:     Math.round(this.radiusOf(p) * 10) / 10,
                distToStar: this.#starPos
                          ? p.mesh.position.distanceTo(this.#starPos).toFixed(0)
                          : "—",
                visible:    p.mesh.visible,
                hasAtmo:  !!p.atmosphere,
                hasRings: !!p.rings,
                rotY:      (p.mesh.rotation.y * 180 / Math.PI).toFixed(1) + "°",
                scale:      p.mesh.scale.x.toFixed(2),
            }))
        );

        // Сводка по опасности от текущей позиции камеры (если есть scene/camera)
        console.log("starPos:", this.#starPos
            ? `(${this.#starPos.x.toFixed(0)},` + 
              ` ${this.#starPos.y.toFixed(0)},` + 
              ` ${this.#starPos.z.toFixed(0)})`
            : "—");

        console.groupEnd();
    }

    /// Радиус планеты в мировых координатах (с учётом scale).
    radiusOf = (p) =>
    {   // 1) если хэндл сам хранит радиус — берём его
        if (typeof p.radius === "number") return p.radius * p.mesh.scale.x;

        // 2) если есть boundingSphere у геометрии
        const bs = p.mesh.geometry && p.mesh.geometry.boundingSphere;
        if (bs) return bs.radius * p.mesh.scale.x;

        // 3) fallback — через Box3
        const box = new THREE.Box3().setFromObject(p.mesh);
        const size = new THREE.Vector3();
        box.getSize(size);
        return Math.max(size.x, size.y, size.z) * 0.5;
    };

    getPosition(p)
    {
        const planet = this.#resolve(p);
        if (!planet) return null;

        return planet.mesh.position;
    }

    /// Внутренний резолвер: id → объект, объект → объект.
    #resolve(p)
    {
        // null / undefined
        if (p == null) return null;

        // число или строка → id
        if (typeof p === "number" || typeof p === "string") {
            const id = Number(p);
            if (!Number.isInteger(id) || id < 0 || id >= this.#planets.length)
            {   console.warn(`[PlanetsManager] planet id=${p} не найден`);
                return null;
            }
            return this.#planets[id];
        }

        // объект — проверяем, что это похоже на хэндл планеты
        if (typeof p === "object" && p.mesh) {
            return p;
        }

        console.warn("[PlanetsManager] некорректный аргумент:", p);
        return null;
    }
}

window.PLANET = PLANET;
window.PlanetsManager = PlanetsManager;