const EPIC = (() => {
  "use strict";

  let THREE = null;
  let scene = null;
  let camera = null;
  let bloom = null;

  let skyGroup = null;
  let sunMesh = null;
  let sunMat = null;
  let starWorld = null;
  let starRadius = 120;
  let attached = false;

  let flareEl = null;
  let coreEl = null;
  let streakEl = null;
  let ghostEls = [];
  let flareOpacity = 0;
  let smoothX = 0;
  let smoothY = 0;
  let hue = 0.12;

  const _v = { dir: null, fwd: null, proj: null };

  function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }

  function smoothstep01(edge0, edge1, x) {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  // Общий масштаб (galaxy/cosmos.js). Если EPIC подключат отдельно — работают
  // разумные запасные значения.
  function cosmosNum(key, fallback) {
    const S = (typeof COSMOS !== "undefined" && COSMOS) ? COSMOS : null;
    return S && typeof S[key] === "number" ? S[key] : fallback;
  }

  const skyDistance = () => cosmosNum("STAR_SKY_RADIUS", 12000);

  const SUN_VERT = /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const SUN_FRAG = /* glsl */ `
    precision highp float;
    varying vec2 vUv;

    uniform vec3  uColor;
    uniform vec3  uCoreColor;
    uniform float uTime;
    uniform float uSeed;
    uniform float uIntensity;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 5; i++) {
        v += a * noise(p);
        p *= 2.0;
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      float ang = atan(p.y, p.x);

      // Ядро занимает ~42% ширины билборда (STAR_CORE_FRACTION в cosmos.js).
      // Именно поэтому билборд можно сжать до спичечной головки, не потеряв
      // горячую середину: раньше ядро было ~15% и требовало huge-плоскости.
      float core = smoothstep(0.42, 0.26, r);
      float limb = smoothstep(0.58, 0.40, r) * smoothstep(0.24, 0.40, r);

      float falloff = max(0.0, 1.0 - r);
      float glow  = pow(falloff, 3.2);
      float halo  = exp(-r * 8.0);

      float n1 = fbm(vec2(ang * 2.3 + uSeed, r * 4.2 - uTime * 0.035));
      float n2 = fbm(vec2(ang * 5.6 - uSeed, r * 7.5 + uTime * 0.018));

      float rays = pow(falloff, 1.8) * (0.45 + 0.55 * n1);
      float filaments = smoothstep(0.52, 1.0, n1 * 0.62 + n2 * 0.38);
      filaments *= pow(falloff, 2.6);

      float streak = exp(-abs(p.y) * 46.0) * exp(-abs(p.x) * 1.35);

      vec3 col = uCoreColor * core * 2.6;
      col += uCoreColor * limb * 0.7;
      col += uColor * (glow * 0.55 + halo * 0.52);
      col += uColor * rays * 0.50;
      col += uColor * filaments * 0.65;
      col += uColor * streak * 0.35;

      col *= uIntensity;

      if (max(col.r, max(col.g, col.b)) < 0.003) discard;

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function attach(opts = {}) {
    THREE = opts.THREE || window.THREE;
    if (!THREE) {
      console.warn("EPIC.attach: THREE не найден");
      return;
    }

    scene = opts.scene || null;
    camera = opts.camera || null;
    bloom = opts.bloom || null;

    if (!scene || !camera) {
      console.warn("EPIC.attach: scene и camera обязательны");
      return;
    }

    starWorld = new THREE.Vector3(0, 0, 0);
    _v.dir = new THREE.Vector3();
    _v.fwd = new THREE.Vector3();
    _v.proj = new THREE.Vector3();

    buildSun();
    ensureDom();
    attached = true;
  }

  function buildSun() {
    skyGroup = new THREE.Group();
    skyGroup.name = "epic-sky";
    scene.add(skyGroup);

    sunMat = new THREE.ShaderMaterial({
      vertexShader: SUN_VERT,
      fragmentShader: SUN_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(1.0, 0.82, 0.55) },
        uCoreColor: { value: new THREE.Color(1.0, 0.97, 0.9) },
        uTime: { value: 0 },
        uSeed: { value: 1.37 },
        uIntensity: { value: 1 },
      },
      transparent: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    sunMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sunMat);
    sunMesh.name = "epic-sun-glare";
    sunMesh.frustumCulled = false;
    sunMesh.renderOrder = -1000;
    skyGroup.add(sunMesh);
  }

  function ensureDom() {
    if (flareEl || typeof document === "undefined") return;

    const style = document.createElement("style");
    style.textContent = `
      #epic-flare {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 5;
        mix-blend-mode: screen;
        opacity: 0;
        will-change: opacity;
        contain: strict;
      }
      .epic-flare__core {
        position: absolute;
        left: 0;
        top: 0;
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: radial-gradient(
          circle,
          rgba(255, 255, 255, 0.96),
          rgba(255, 236, 190, 0.38) 26%,
          rgba(255, 174, 88, 0.10) 52%,
          transparent 70%
        );
        filter: blur(2px);
        will-change: transform, width, height;
      }
      .epic-flare__streak {
        position: absolute;
        left: 0;
        height: 2px;
        width: 100%;
        transform: translateY(-50%);
        background: linear-gradient(
          90deg,
          transparent,
          rgba(255, 226, 160, 0.32),
          rgba(255, 255, 255, 0.75),
          rgba(255, 226, 160, 0.32),
          transparent
        );
        filter: blur(0.6px);
        will-change: transform, opacity;
      }
      .epic-flare__ghost {
        position: absolute;
        left: 0;
        top: 0;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        filter: blur(1px);
        will-change: transform, opacity;
      }
    `;
    document.head.appendChild(style);

    flareEl = document.createElement("div");
    flareEl.id = "epic-flare";

    coreEl = document.createElement("div");
    coreEl.className = "epic-flare__core";
    flareEl.appendChild(coreEl);

    streakEl = document.createElement("div");
    streakEl.className = "epic-flare__streak";
    flareEl.appendChild(streakEl);

    for (let i = 0; i < 3; i++) {
      const g = document.createElement("div");
      g.className = "epic-flare__ghost";
      flareEl.appendChild(g);
      ghostEls.push(g);
    }

    document.body.appendChild(flareEl);
    updateDomColors(hue);
  }

  function updateDomColors(h) {
    hue = h;
    const deg = Math.round(h * 360);

    if (coreEl) {
      coreEl.style.background = `radial-gradient(
        circle,
        rgba(255, 255, 255, 0.96),
        hsla(${deg}, 100%, 84%, 0.34) 28%,
        hsla(${deg}, 95%, 62%, 0.10) 54%,
        transparent 71%
      )`;
    }

    const tints = [h + 0.02, h + 0.42, h + 0.78];
    for (let i = 0; i < ghostEls.length; i++) {
      const gh = ((tints[i] % 1) + 1) % 1;
      ghostEls[i].style.background = `radial-gradient(
        circle,
        hsla(${Math.round(gh * 360)}, 90%, 72%, 0.30),
        hsla(${Math.round(gh * 360)}, 90%, 55%, 0.10) 45%,
        transparent 72%
      )`;
    }
  }

  function setStarPosition(pos) {
    if (!THREE || !pos) return;
    if (!starWorld) starWorld = new THREE.Vector3();
    starWorld.set(pos.x || 0, pos.y || 0, pos.z || 0);
  }

  function setSystem(star) {
    if (!THREE) return;

    let params = null;
    try {
      const StarA = (window.GJ && window.GJ.get("StarA")) || window.StarA;
      if (StarA && typeof StarA.getParams === "function") {
        params = StarA.getParams(star);
      }
    } catch (_) {}

    if (params && typeof params.radius === "number" && params.radius > 0) {
      starRadius = params.radius;
    }

    const h =
      params && typeof params.coreHue === "number"
        ? params.coreHue
        : typeof star?.hue === "number"
          ? star.hue
          : 0.12;
    const s = params && typeof params.coreSat === "number" ? params.coreSat : 0.8;
    const l =
      params && typeof params.coreLum === "number"
        ? Math.min(0.9, Math.max(0.55, params.coreLum))
        : 0.68;

    const seedRaw =
      ((star?.id | 0) * 2654435761) ^
      Math.imul((star?.name || "star").length + 1, 0x9e3779b1);

    if (sunMat) {
      sunMat.uniforms.uColor.value.setHSL(h, Math.min(1, s * 0.85), Math.min(0.9, l + 0.16));
      sunMat.uniforms.uCoreColor.value.setHSL(h, Math.max(0, s * 0.35), 0.94);
      sunMat.uniforms.uSeed.value = ((seedRaw >>> 0) % 997) * 0.01;
    }

    updateDomColors(h);
  }

  /// Кадр выхода из гиперпрыжка.
  /// Камера ставится в 36 000 единиц от звезды и смотрит точно на неё.
  /// На таком расстоянии видна только спичечная головка звезды; планеты
  /// скрыты PlanetsManager.applyVisibility(), пока корабль не подлетит.
  /// Станция здесь НЕ переставляется — она уже на своей орбите у планеты.
  function frameArrival(opts = {}) {
    if (!attached || !opts.camera) return false;

    const cam = opts.camera;
    const star = opts.starPos
      ? new THREE.Vector3(opts.starPos.x || 0, opts.starPos.y || 0, opts.starPos.z || 0)
      : new THREE.Vector3(0, 0, 0);

    const pm = opts.planetsManager || null;

    let dir = opts.arrivalDir || null;
    if (!(dir && dir.isVector3) && pm && typeof pm.getArrivalDirection === "function") {
      dir = pm.getArrivalDirection();
    }
    if (!(dir && dir.lengthSq && dir.lengthSq() > 1e-8)) {
      dir = new THREE.Vector3(0.35, 0.12, 1).normalize();
    }
    dir = dir.clone().normalize();

    const distance = (typeof opts.distance === "number" && opts.distance > 0)
      ? opts.distance
      : cosmosNum("ARRIVAL_DISTANCE", 36000);

    cam.position.copy(star).addScaledVector(dir, distance);

    const toStar = new THREE.Vector3().subVectors(star, cam.position).normalize();
    cam.up.set(0, 1, 0);
    if (Math.abs(toStar.y) > 0.98) cam.up.set(0, 0, 1);
    cam.lookAt(star);
    cam.updateMatrixWorld(true);

    setStarPosition(star);

    // Новый кадр прибытия — планеты снова скрыты до подлёта.
    if (pm && typeof pm.restartReveal === "function") {
      pm.restartReveal();
    }

    return true;
  }

  function updateFlare(dt, facing, corePx) {
    if (!flareEl || !THREE) return;

    const w = window.innerWidth;
    const h = window.innerHeight;

    let target = 0;
    let x = smoothX;
    let y = smoothY;
    let onScreen = false;

    if (facing > 0.02) {
      _v.proj.copy(starWorld).project(camera);

      if (_v.proj.z > -1 && _v.proj.z < 1) {
        const sx = (_v.proj.x * 0.5 + 0.5) * w;
        const sy = (-_v.proj.y * 0.5 + 0.5) * h;

        if (sx > -w * 0.35 && sx < w * 1.35 && sy > -h * 0.35 && sy < h * 1.35) {
          x = sx;
          y = sy;
          onScreen = true;

          const edge = Math.max(Math.abs(_v.proj.x), Math.abs(_v.proj.y));
          const edgeK = Math.min(1, Math.max(0.18, 1.3 - edge * 0.65));
          target = Math.pow(Math.max(0, facing), 2.1) * edgeK;
        }
      }
    }

    if (!onScreen) target = 0;

    flareOpacity += (target - flareOpacity) * Math.min(1, dt * 5.5);
    if (!onScreen && flareOpacity < 0.003) flareOpacity = 0;

    smoothX += (x - smoothX) * Math.min(1, dt * 9);
    smoothY += (y - smoothY) * Math.min(1, dt * 9);

    flareEl.style.opacity = (flareOpacity * 0.9).toFixed(3);

    if (flareOpacity <= 0.001) return;

    // Глара масштабируется от реального углового размера звезды.
    // На выходе из прыжка ядро ~8 px — спичечная головка, а не 60-пиксельный шар.
    const coreSize = Math.max(12, corePx * 2.6);

    // Лучи, блики и горизонтальная полоса включаются только у большой звезды.
    // Вдали они бы превратили спичечную головку в «прожектор».
    const glareT = smoothstep01(16, 160, corePx);

    if (coreEl) {
      coreEl.style.width = coreSize.toFixed(0) + "px";
      coreEl.style.height = coreSize.toFixed(0) + "px";
      coreEl.style.transform = `translate(${smoothX.toFixed(1)}px, ${smoothY.toFixed(1)}px) translate(-50%, -50%)`;
    }

    if (streakEl) {
      streakEl.style.top = smoothY.toFixed(1) + "px";
      streakEl.style.opacity = (flareOpacity * 0.65 * glareT).toFixed(3);
    }

    const cx = w * 0.5;
    const cy = h * 0.5;
    const dx = smoothX - cx;
    const dy = smoothY - cy;
    const ks = [-0.55, -0.28, 0.42];

    for (let i = 0; i < ghostEls.length; i++) {
      const k = ks[i];
      const gx = cx + dx * k;
      const gy = cy + dy * k;
      const size = Math.max(6, corePx * (0.85 + i * 0.55));
      const g = ghostEls[i];
      g.style.width = size.toFixed(0) + "px";
      g.style.height = size.toFixed(0) + "px";
      g.style.transform = `translate(${gx.toFixed(1)}px, ${gy.toFixed(1)}px) translate(-50%, -50%)`;
      g.style.opacity = (flareOpacity * glareT * (0.55 - i * 0.12)).toFixed(3);
    }
  }

  function update(dt, time) {
    if (!attached || !camera) return;

    const t = typeof time === "number" && isFinite(time) ? time : performance.now() * 0.001;

    if (skyGroup) skyGroup.position.copy(camera.position);

    _v.dir.copy(starWorld).sub(camera.position);
    const dist = Math.max(1, _v.dir.length());
    _v.dir.multiplyScalar(1 / dist);

    // --- Угловой размер звезды -----------------------------------------
    // Далёкая звезда — не больше спичечной головки (0.65°), но по мере
    // приближения билборд растёт вместе с физическим диском StarA.
    const coreFraction = cosmosNum("STAR_CORE_FRACTION", 0.42);
    const minCoreAngle = THREE.MathUtils.degToRad(cosmosNum("STAR_MATCH_HEAD_DEG", 1.0));
    const maxQuadAngle = THREE.MathUtils.degToRad(cosmosNum("STAR_MAX_QUAD_DEG", 150));

    const trueDia = dist > starRadius
      ? 2 * Math.asin(Math.min(1, starRadius / dist))
      : Math.PI;

    let coreAngle = Math.max(minCoreAngle, trueDia);
    let quadAngle = coreAngle / coreFraction;

    // У самой звезды плоскость не должна «вывернуться» (угол > 180°).
    if (quadAngle > maxQuadAngle) {
      quadAngle = maxQuadAngle;
      coreAngle = quadAngle * coreFraction;
    }

    const skyDist = skyDistance();
    const size = 2 * Math.tan(quadAngle * 0.5) * skyDist;

    if (sunMesh && sunMat) {
      sunMesh.position.copy(_v.dir).multiplyScalar(skyDist);
      sunMesh.quaternion.copy(camera.quaternion);
      sunMesh.scale.set(size, size, 1);
      sunMat.uniforms.uTime.value = t;
    }

    _v.fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const facing = _v.fwd.dot(_v.dir);

    if (sunMat) {
      // Далёкая звезда должна читаться сразу, а не только в блуме.
      sunMat.uniforms.uIntensity.value = 0.92 + 0.34 * Math.max(0, facing);
    }

    const focal = (window.innerHeight * 0.5) / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const corePx = 2 * Math.tan(coreAngle * 0.5) * focal;

    updateFlare(Math.min(dt || 0, 0.05), facing, corePx);

    if (bloom) {
      const hyper = window.HYPERFX;
      const hyperGJ = window.GJ && window.GJ.get ? window.GJ.get("HYPERFX") : null;
      const hyperActive = (hyper && hyper.isActive) || (hyperGJ && hyperGJ.isActive);
      if (!hyperActive) {
        const target = 0.9 + 0.45 * Math.pow(Math.max(0, facing), 2);
        bloom.strength += (target - bloom.strength) * Math.min(1, Math.max(0, dt) * 1.8);
      }
    }
  }

  return {
    attach,
    setSystem,
    setStarPosition,
    frameArrival,
    update,
    get attached() {
      return attached;
    },
  };
})();

if (typeof window !== "undefined") {
  window.EPIC = EPIC;
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("EPIC", EPIC);
  }
}
