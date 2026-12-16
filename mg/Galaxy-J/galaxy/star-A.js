// star.js — генератор уникального светила с анимированным гало
// Зависимости: THREE должен быть доступен глобально (window.THREE)

const StarA = (() => {
  // --- RNG (mulberry32) ---
  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // --- Хэш строки в число ---
  function strHash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // --- Параметры светила из статов звезды ---
  function computeParams(star) {
    if (!star) throw new Error("STAR.computeParams: star is required");

    const seed = ((star.id | 0) * 2654435761) ^ strHash(star.name || "");
    const rng = mulberry32(seed >>> 0);

    const baseHue = typeof star.hue === "number" ? star.hue : (star.id * 0.137) % 1;

    let klass;
         if (baseHue < 0.15) klass = "red-dwarf";
    else if (baseHue < 0.35) klass = "orange";
    else if (baseHue < 0.65) klass = "yellow";
    else if (baseHue < 0.85) klass = "white-blue";
    else                     klass = "blue-giant";

    const tech = Math.max(1, Math.min(15, star.tech | 0));
    const danger = typeof star.danger === "number" ? star.danger : 0;

    const S = (typeof COSMOS !== "undefined" && COSMOS) ? COSMOS : null;
    const num = (key, fallback) => (S && typeof S[key] === "number") ? S[key] : fallback;
    const rMin = num("STAR_RADIUS_MIN", 500);
    const rMax = num("STAR_RADIUS_MAX", 1000);

    const band = {
      "red-dwarf":  [0.00, 0.20],
      orange:       [0.16, 0.40],
      yellow:       [0.36, 0.64],
      "white-blue": [0.60, 0.84],
      "blue-giant": [0.76, 1.00],
    }[klass] || [0.36, 0.64];

    const radius = rMin + (rMax - rMin) * (band[0] + rng() * (band[1] - band[0]));
    
    // Масштаб короны по умолчанию — 1.1 (жёстко, без случайного разброса).
    // Яркость/размер короны не должны превращать светило в «простыню».
    const coronaScale = 1.1;
    const coronaIntensity = 0.75 + danger * 1.7;

    const pulseSpeed = klass === "red-dwarf" ? 3.0 + rng() * 2.0 : 0.8 + rng() * 1.2;
    const pulseAmp = klass === "red-dwarf" ? 0.08 + rng() * 0.06 : 0.03 + rng() * 0.03;

    const coreHue = baseHue;
    const coreSat = klass === "white-blue" || klass === "blue-giant" ? 0.9 : 0.8;
    //const coreLum = klass === "blue-giant" ? 0.85 : klass === "red-dwarf" ? 0.55 : 0.7;
    const coreLum = 0.47;

    const my1 = 0.50; /// гуд: 0.50(красноватый) --- 0.71(желтоватый)

    const coronaHue = (coreHue + my1) % 1; // Слегка смещаем оттенок для гало
    const coronaSat = coreSat * 0.9;
    const coronaLum = Math.min(0.9, coreLum + 0.1);

    const lightColor = new THREE.Color().setHSL(coreHue, coreSat, coreLum);
    const lightIntensity = 1.2 + tech * 0.05 + danger * 0.5;
    //const lightIntensity = 0;
    const lightDistance = radius * 200;

    return {
      seed, klass, radius, baseHue, coreHue, coreSat, coreLum,
      coronaHue, coronaSat, coronaLum, coronaScale, coronaIntensity,
      pulseSpeed, pulseAmp, lightColor, lightIntensity, lightDistance,
    };
  }

  // --- Переопределения параметров (просмотрщик / тюнинг отображения) ---
  function applyOverrides(params, overrides) {
    if (!overrides || typeof overrides !== "object") return params;

    function num(key, min, max) {
      const v = overrides[key];
      if (typeof v !== "number" || !isFinite(v)) return undefined;
      return Math.min(max, Math.max(min, v));
    }

    let coreChanged = false;
    let radiusChanged = false;

    const radius = num("radius", 1, 5000);
    if (radius !== undefined) { params.radius = radius; radiusChanged = true; }

    const coreHue = num("coreHue", 0, 1);
    if (coreHue !== undefined) { params.coreHue = coreHue; coreChanged = true; }
    const coreSat = num("coreSat", 0, 1);
    if (coreSat !== undefined) { params.coreSat = coreSat; coreChanged = true; }
    const coreLum = num("coreLum", 0, 1);
    if (coreLum !== undefined) { params.coreLum = coreLum; coreChanged = true; }

    const coronaHue = num("coronaHue", 0, 1);
    if (coronaHue !== undefined) params.coronaHue = coronaHue;
    const coronaSat = num("coronaSat", 0, 1);
    if (coronaSat !== undefined) params.coronaSat = coronaSat;
    const coronaLum = num("coronaLum", 0, 1);
    if (coronaLum !== undefined) params.coronaLum = coronaLum;

    const coronaScale = num("coronaScale", 1.01, 20);
    if (coronaScale !== undefined) params.coronaScale = coronaScale;
    const coronaIntensity = num("coronaIntensity", 0, 10);
    if (coronaIntensity !== undefined) params.coronaIntensity = coronaIntensity;

    const pulseSpeed = num("pulseSpeed", 0.001, 50);
    if (pulseSpeed !== undefined) params.pulseSpeed = pulseSpeed;
    const pulseAmp = num("pulseAmp", 0, 1);
    if (pulseAmp !== undefined) params.pulseAmp = pulseAmp;

    const lightIntensity = num("lightIntensity", 0, 100);
    if (lightIntensity !== undefined) params.lightIntensity = lightIntensity;

    if (radiusChanged && overrides.lightDistance === undefined) {
      params.lightDistance = params.radius * 200;
    }
    const lightDistance = num("lightDistance", 1, 1e9);
    if (lightDistance !== undefined) params.lightDistance = lightDistance;

    if (coreChanged) {
      params.lightColor = new THREE.Color().setHSL(params.coreHue, params.coreSat, params.coreLum);
    }

    return params;
  }

  // --- Шейдер поверхности звезды ---
  const starVert = /* glsl */ `
    varying vec3 vPos;
    varying vec3 vNormalW;
    varying vec3 vViewDir;

    void main() {
      vPos = position;
      vNormalW = normalize(mat3(modelMatrix) * normal);
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vViewDir = normalize(cameraPosition - worldPos.xyz);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const starFrag = /* glsl */ `
    precision highp float;
    varying vec3 vPos;
    varying vec3 vNormalW;
    varying vec3 vViewDir;

    uniform vec3  uCoreColor;
    uniform vec3  uCoronaColor;
    uniform float uTime;
    uniform float uSeed;
    uniform float uPulseAmp;
    uniform float uPulseSpeed;
    uniform float uActivity;

    vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
    vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

    float snoise(vec3 v) {
      const vec2  C = vec2(1.0/6.0, 1.0/3.0);
      const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);
      vec3 i  = floor(v + dot(v, C.yyy));
      vec3 x0 = v - i + dot(i, C.xxx);
      vec3 g = step(x0.yzx, x0.xyz);
      vec3 l = 1.0 - g;
      vec3 i1 = min(g.xyz, l.zxy);
      vec3 i2 = max(g.xyz, l.zxy);
      vec3 x1 = x0 - i1 + C.xxx;
      vec3 x2 = x0 - i2 + C.yyy;
      vec3 x3 = x0 - D.yyy;
      i = mod289(i);
      vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
      float n_ = 0.142857142857;
      vec3 ns = n_ * D.wyz - D.xzx;
      vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
      vec4 x_ = floor(j * ns.z);
      vec4 y_ = floor(j - 7.0 * x_);
      vec4 x = x_ * ns.x + ns.yyyy;
      vec4 y = y_ * ns.x + ns.yyyy;
      vec4 h = 1.0 - abs(x) - abs(y);
      vec4 b0 = vec4(x.xy, y.xy);
      vec4 b1 = vec4(x.zw, y.zw);
      vec4 s0 = floor(b0)*2.0 + 1.0;
      vec4 s1 = floor(b1)*2.0 + 1.0;
      vec4 sh = -step(h, vec4(0.0));
      vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
      vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
      vec3 p0 = vec3(a0.xy, h.x);
      vec3 p1 = vec3(a0.zw, h.y);
      vec3 p2 = vec3(a1.xy, h.z);
      vec3 p3 = vec3(a1.zw, h.w);
      vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
      p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
      vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
      m = m * m;
      return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
    }

    float fbm(vec3 p) {
      float v = 0.0; float a = 0.5;
      for (int i = 0; i < 5; i++) {
        v += a * snoise(p);
        p *= 2.0; a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 n = normalize(vPos);
      float timeScaled = uTime * 0.15 * uPulseSpeed;
      vec3 noiseCoord = n * 2.5 + vec3(timeScaled, timeScaled * 0.5, 0.0) + uSeed;

      float noiseVal = fbm(noiseCoord) * 0.5 + 0.5;
      float detailNoise = snoise(n * 6.0 + vec3(timeScaled * 2.0)) * 0.5 + 0.5;
      noiseVal = mix(noiseVal, detailNoise, 0.3);

      float pulse = 1.0 + sin(uTime * uPulseSpeed + uSeed) * uPulseAmp;
      float fresnel = pow(1.0 - max(dot(vNormalW, vViewDir), 0.0), 3.0);

      vec3 darkBase = uCoreColor * 0.25;
      vec3 brightSpot = uCoronaColor * 1.8;

      vec3 finalColor = mix(darkBase, uCoreColor, noiseVal);
      finalColor = mix(finalColor, brightSpot, pow(noiseVal, 5.0) * uActivity);
      
      // Плавный переход в цвет короны по краям самой звезды
      finalColor = mix(finalColor, uCoronaColor * 1.4, fresnel * (0.5 + uActivity * 0.5));
      finalColor *= pulse;

      // Мягкое ограничение яркости (защита от белого диска)
      finalColor = finalColor / (finalColor + vec3(1.0));
      finalColor *= 1.8;

      gl_FragColor = vec4(finalColor, 1.0);
    }
  `;

  // --- Шейдер анимированного гало (короны) ---
  const haloVert = /* glsl */ `
    varying vec3 vNormalW;
    varying vec3 vViewDirW;
    varying vec3 vWorldPos;

    void main() {
      vNormalW = normalize(mat3(modelMatrix) * normal);
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPos.xyz;
      vViewDirW = normalize(cameraPosition - worldPos.xyz);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const haloFrag = /* glsl */ `
    precision highp float;
    varying vec3 vNormalW;
    varying vec3 vViewDirW;
    varying vec3 vWorldPos;

    uniform vec3 uColor;
    uniform float uTime;
    uniform float uIntensity;
    uniform float uSeed;

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    float noise(vec3 x) {
      vec3 i = floor(x);
      vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                     mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                     mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
                 f.z);
    }

    void main() {
      // Эффект Френеля: свечение усиливается к краям сферы
      float viewDot = max(dot(vNormalW, vViewDirW), 0.0);
      float glow = pow(1.0 - viewDot, 2.5);

      // Органичное "дыхание" и переливы гало
      float shimmer = noise(vWorldPos * 0.015 + vec3(uTime * 0.15, uTime * 0.1, 0.0) + uSeed) * 0.4 + 0.6;

      // Итоговая прозрачность и цвет
      float alpha = glow * uIntensity * shimmer;
      vec3 finalColor = uColor * alpha * 2.5; // Усиление цвета для эффекта свечения

      gl_FragColor = vec4(finalColor, clamp(alpha, 0.0, 1.0));
    }
  `;

  // --- Создание меша светила ---
  function makeMesh(params) {
    const geo = new THREE.SphereGeometry(params.radius, 64, 64);
    const coreColor = new THREE.Color().setHSL(params.coreHue, params.coreSat, params.coreLum);
    const coronaColor = new THREE.Color().setHSL(params.coronaHue, params.coronaSat, params.coronaLum);

    const mat = new THREE.ShaderMaterial({
      vertexShader: starVert,
      fragmentShader: starFrag,
      uniforms: {
        uCoreColor: { value: coreColor },
        uCoronaColor: { value: coronaColor },
        uTime: { value: 0 },
        uSeed: { value: (params.seed % 1000) * 0.01 },
        uPulseAmp: { value: params.pulseAmp },
        uPulseSpeed: { value: params.pulseSpeed },
        uActivity: { value: Math.max(0.3, Math.min(1.0, params.coronaIntensity / 2.5)) },
      },
      toneMapped: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.params = params;
    return mesh;
  }

  // --- Создание анимированного гало ---
  function makeHalo(params) {
    // 64 сегмента для идеально гладкого градиента свечения
    const geo = new THREE.SphereGeometry(params.radius * params.coronaScale, 64, 64);
    const col = new THREE.Color().setHSL(params.coronaHue, params.coronaSat, params.coronaLum);

    const mat = new THREE.ShaderMaterial({
      vertexShader: haloVert,
      fragmentShader: haloFrag,
      uniforms: {
        uColor: { value: col },
        uTime: { value: 0 },
        uIntensity: { value: Math.min(1.5, 0.4 + params.coronaIntensity * 0.3) },
        uSeed: { value: (params.seed % 1000) * 0.01 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending, // Ключевой момент для эффекта свечения
      depthWrite: false,                // Не перекрывает другие объекты невидимыми гранями
      toneMapped: false,
      side: THREE.BackSide,             // Рендерим внутреннюю сторону сферы для эффекта объема
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.isHalo = true;
    return mesh;
  }

  // --- Публичное API ---
  return {
    getParams(star, opts = {}) {
      return applyOverrides(computeParams(star), opts.overrides);
    },

    generate(star, opts = {}) {
      const params = applyOverrides(computeParams(star), opts.overrides);
      const mesh   = makeMesh(params);
      const corona = makeHalo(params); // Используем новый шейдер гало

      const pos = opts.position || new THREE.Vector3(0, 0, 0);
      mesh.position.copy(pos);
      corona.position.copy(pos);

      const light = new THREE.PointLight(
        params.lightColor,
        params.lightIntensity,
        params.lightDistance,
        2
      );
      light.position.copy(mesh.position);

      mesh.userData.klass = params.klass;

      // Анимация: обновляем время в ОБОИХ шейдерах
      const update = (dt, time) => {
        mesh.material.uniforms.uTime.value = time;
        corona.material.uniforms.uTime.value = time; // <-- Двигаем гало

        const p = 1 + Math.sin(time * params.pulseSpeed) * params.pulseAmp * 0.5;
        corona.scale.setScalar(p);
        light.intensity = params.lightIntensity * (0.9 + 0.1 * p);
      };

      const getDangerLevel = (playerPosition) => {
        if (!playerPosition) return 0;
        const S = (typeof COSMOS !== "undefined" && COSMOS) ? COSMOS : null;
        const DangerRangeFactor = (S && typeof S.STAR_DANGER_RANGE_FACTOR === "number")
          ? S.STAR_DANGER_RANGE_FACTOR
          : 1.25;
        const worldPos = new THREE.Vector3();
        mesh.getWorldPosition(worldPos);

        const dist = playerPosition.distanceTo(worldPos);
        const r = params.radius;
        const outer = r * DangerRangeFactor;

        if (dist <= r) return 1.0;
        if (dist >= outer) return 0.0;

        const t = (dist - r) / (outer - r);
        const s = t * t * (3 - 2 * t); // smoothstep
        return 1.0 - s;
      };

      return { mesh, corona, light, params, update, getDangerLevel };
    },

    dispose(handle) {
      if (!handle) return;
      for (const obj of [handle.mesh, handle.corona]) {
        if (!obj) continue;
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material))
          obj.material.forEach((m) => m.dispose?.());
        else obj.material?.dispose?.();
      }
    },
  };
})();

if (typeof window !== 'undefined') { window.StarA = StarA; }
