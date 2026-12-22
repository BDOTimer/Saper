// enemies/enemy-model-cache.js — ленивый кэш GLB-моделей врагов.
//
// GLTFLoader и SkeletonUtils появляются только после запуска ES-модуля игры,
// поэтому берём их из window лениво — в момент загрузки/клонирования.
// Если модель не загрузилась (нет файла/лондера), создаётся примитив-fallback,
// чтобы враг всё равно появился и игра не падала.
//
// API (GJ.get("EnemyModelCache")):
//   preload(path)          — загрузить модель в кэш (Promise<boolean>)
//   preloadAll(paths)      — загрузить несколько
//   create(path, opts)     — создать экземпляр (Promise):
//       opts: { scale, yaw, pitch, roll, fallback, glow }
//       → { object3d, radius, isFallback }
//       glow (по умолчанию true) — аддитивные спрайты свечения сопел.
//   getError(path)         — текст последней ошибки загрузки (или "")
//   clear()                — сбросить кэш (для отладки/перезагрузки)

const EnemyModelCache = (() => {
  "use strict";

  const cache = new Map();      // path → Promise<gltf|null>
  const templates = new Map();  // path → { center, radiusRaw }
  const errors = new Map();     // path → string

  // Визуальная подсветка врагов в космосе.
  // PBR-материалы GLB без окружения и вдали от звезды выглядят почти чёрными:
  // добавляем тёплую самоподсветку по альбедо-текстуре, ослабляем металличность
  // и рисуем мягкий френель-контур (rim light) тёплого оттенка.
  const LOOK = {
    colorBoost: 1.15,
    metalnessMax: 0.25,
    roughnessMin: 0.45,
    emissiveTint: 0xfff1e6,
    emissiveIntensity: 0.34,
    fillTop: 0x9db8d6,
    fillBottom: 0xff8a52,
    fillStrength: 0.6,
    rimColor: 0xff6a2c,
    rimPower: 3.0,
    rimStrength: 0.7,
    rimProgramKey: "enemy-look-rim-v2",
  };

  // Мягкое аддитивное свечение сопел двигателей (спрайты, общие текстура/материал).
  let glowAssets = null;

  function ensureGlowAssets() {
    if (glowAssets) return glowAssets;
    const THREE = window.THREE;
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, "rgba(255, 232, 190, 0.95)");
    grad.addColorStop(0.14, "rgba(255, 185, 105, 0.85)");
    grad.addColorStop(0.36, "rgba(255, 115, 45, 0.46)");
    grad.addColorStop(0.68, "rgba(255, 74, 28, 0.14)");
    grad.addColorStop(1.0, "rgba(255, 60, 20, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({
      map: texture,
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
    });
    glowAssets = { texture, material };
    return glowAssets;
  }

  function addEngineGlow(wrapper, radius) {
    if (!radius || radius <= 0 || typeof document === "undefined") return;
    const THREE = window.THREE;
    const assets = ensureGlowAssets();
    const group = new THREE.Group();
    group.name = "enemyEngineGlow";
    const size = radius * 0.56;
    const offX = radius * 0.27;
    const offZ = -radius * 0.80;
    const offY = radius * 0.02;
    for (const side of [-1, 1]) {
      const sprite = new THREE.Sprite(assets.material);
      sprite.position.set(side * offX, offY, offZ);
      sprite.scale.set(size, size, 1);
      group.add(sprite);
    }
    wrapper.add(group);
  }

  function applyEnemyLook(root) {
    const THREE = window.THREE;
    if (!THREE || !root || typeof root.traverse !== "function") return;
    const rimColor = new THREE.Color(LOOK.rimColor);
    const fillTop = new THREE.Color(LOOK.fillTop);
    const fillBottom = new THREE.Color(LOOK.fillBottom);
    root.traverse((obj) => {
      if (!obj || !obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || mat.userData.__enemyLook || !mat.isMeshStandardMaterial) continue;
        mat.userData.__enemyLook = true;

        if (mat.color) {
          mat.color.multiplyScalar(LOOK.colorBoost);
        }
        if (Number.isFinite(mat.metalness)) {
          mat.metalness = Math.min(mat.metalness, LOOK.metalnessMax);
        }
        if (Number.isFinite(mat.roughness)) {
          mat.roughness = Math.max(mat.roughness, LOOK.roughnessMin);
        }

        if (mat.map) {
          mat.emissiveMap = mat.map;
          mat.emissive.set(LOOK.emissiveTint);
          mat.emissiveIntensity = LOOK.emissiveIntensity;
        } else if (mat.color) {
          mat.emissive.copy(mat.color).multiplyScalar(LOOK.emissiveIntensity * 0.35);
          mat.emissiveIntensity = 1;
        }

        mat.onBeforeCompile = (shader) => {
          shader.uniforms.enemyRimColor = { value: rimColor };
          shader.uniforms.enemyRimPower = { value: LOOK.rimPower };
          shader.uniforms.enemyRimStrength = { value: LOOK.rimStrength };
          shader.uniforms.enemyFillTop = { value: fillTop };
          shader.uniforms.enemyFillBottom = { value: fillBottom };
          shader.uniforms.enemyFillStrength = { value: LOOK.fillStrength };
          shader.fragmentShader = shader.fragmentShader
            .replace(
              "void main() {",
              "uniform vec3 enemyRimColor;\nuniform float enemyRimPower;\nuniform float enemyRimStrength;\nuniform vec3 enemyFillTop;\nuniform vec3 enemyFillBottom;\nuniform float enemyFillStrength;\nvoid main() {",
            )
            .replace(
              "#include <emissivemap_fragment>",
              "#include <emissivemap_fragment>\n\t{\n\t\tfloat enemyRim = 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );\n\t\ttotalEmissiveRadiance += enemyRimColor * ( pow( enemyRim, enemyRimPower ) * enemyRimStrength );\n\t\tvec3 enemyFill = mix( enemyFillBottom, enemyFillTop, normal.y * 0.5 + 0.5 );\n\t\ttotalEmissiveRadiance += diffuseColor.rgb * enemyFill * enemyFillStrength;\n\t}",
            );
        };
        mat.customProgramCacheKey = () => LOOK.rimProgramKey;
        mat.needsUpdate = true;
      }
    });
  }

  let fallbackAssets = null;
  let warnedFallback = false;

  function waitForGlobal(name, timeoutMs = 4000) {
    return new Promise((resolve) => {
      if (window[name]) {
        resolve(window[name]);
        return;
      }
      const started = Date.now();
      const timer = setInterval(() => {
        if (window[name]) {
          clearInterval(timer);
          resolve(window[name]);
          return;
        }
        if (Date.now() - started >= timeoutMs) {
          clearInterval(timer);
          resolve(null);
        }
      }, 25);
    });
  }

  function loadGLTF(path) {
    const key = String(path || "");
    if (!key) return Promise.resolve(null);
    if (cache.has(key)) return cache.get(key);

    const promise = (async () => {
      if (!window.THREE) {
        errors.set(key, "THREE не загружен");
        return null;
      }
      const Loader = window.GLTFLoader || await waitForGlobal("GLTFLoader");
      if (!Loader) {
        errors.set(key, "GLTFLoader недоступен");
        return null;
      }
      try {
        const gltf = await new Promise((resolve, reject) => {
          const loader = new Loader();
          loader.load(key, resolve, undefined, reject);
        });
        if (!gltf || !gltf.scene) {
          errors.set(key, "GLTF без scene");
          return null;
        }
        errors.delete(key);
        return gltf;
      } catch (err) {
        errors.set(key, String(err && err.message ? err.message : err));
        console.warn("[EnemyModelCache] не удалось загрузить", key, err);
        return null;
      }
    })();

    cache.set(key, promise);
    return promise;
  }

  async function getTemplate(path) {
    const key = String(path || "");
    if (!key) return null;
    const gltf = await loadGLTF(key);
    if (!gltf || !gltf.scene) return null;

    let tpl = templates.get(key);
    if (!tpl) {
      const THREE = window.THREE;
      const root = gltf.scene;
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
      root.scale.set(1, 1, 1);
      applyEnemyLook(root);
      root.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(root);
      const sphere = new THREE.Sphere();
      box.getBoundingSphere(sphere);
      tpl = {
        center: box.getCenter(new THREE.Vector3()),
        radiusRaw: sphere.radius,
      };
      templates.set(key, tpl);
    }
    return { gltf, tpl };
  }

  function preload(path) {
    return getTemplate(path).then((data) => !!(data && data.gltf));
  }

  function preloadAll(paths) {
    const arr = Array.isArray(paths) ? paths : [];
    return Promise.all(arr.map((p) => preload(p).catch(() => false)));
  }

  async function create(path, opts = {}) {
    if (!window.THREE) throw new Error("EnemyModelCache.create: THREE не загружен");

    const scale = Math.max(0.0001, Number(opts.scale) || 1);
    const yaw = Number(opts.yaw) || 0;
    const pitch = Number(opts.pitch) || 0;
    const roll = Number(opts.roll) || 0;

    if (path) {
      const data = await getTemplate(path);
      if (data && data.gltf) {
        try {
          const THREE = window.THREE;
          const { gltf, tpl } = data;
          const SK = window.SkeletonUtils;
          const model = SK && typeof SK.clone === "function"
            ? SK.clone(gltf.scene)
            : gltf.scene.clone(true);

          model.position.set(0, 0, 0);
          model.rotation.set(0, 0, 0);
          model.scale.set(1, 1, 1);
          model.position.copy(tpl.center).multiplyScalar(-1);

          const pivot = new THREE.Group();
          pivot.add(model);
          pivot.rotation.set(pitch, yaw, roll);
          pivot.scale.setScalar(scale);

          const wrapper = new THREE.Group();
          wrapper.add(pivot);
          try {
            if (opts.glow !== false) addEngineGlow(wrapper, tpl.radiusRaw * scale);
          } catch (glowErr) {
            console.warn("[EnemyModelCache] engine glow:", glowErr);
          }

          return {
            object3d: wrapper,
            radius: tpl.radiusRaw * scale,
            isFallback: false,
          };
        } catch (err) {
          console.warn("[EnemyModelCache] clone failed:", path, err);
        }
      } else if (!warnedFallback) {
        warnedFallback = true;
        console.warn(
          "[EnemyModelCache] модель недоступна, используется примитив:",
          path,
          errors.get(String(path)) || "",
        );
      }
    }

    if (opts.fallback === false) return null;
    return createFallback(scale);
  }

  function ensureFallbackAssets() {
    if (fallbackAssets) return fallbackAssets;
    const THREE = window.THREE;
    const geoBody = new THREE.ConeGeometry(0.88, 2.5, 4);
    geoBody.rotateX(Math.PI / 2); // нос конуса → +Z (как у ss-3.glb)
    const geoWing = new THREE.BoxGeometry(1.9, 0.16, 1.0);
    const geoFin = new THREE.BoxGeometry(0.16, 0.9, 0.9);
    const matBody = new THREE.MeshStandardMaterial({
      color: 0xff4d5a,
      metalness: 0.5,
      roughness: 0.45,
      emissive: 0x550a12,
      emissiveIntensity: 0.7,
    });
    const matWing = new THREE.MeshStandardMaterial({
      color: 0x992230,
      metalness: 0.6,
      roughness: 0.5,
    });
    fallbackAssets = { geoBody, geoWing, geoFin, matBody, matWing };
    return fallbackAssets;
  }

  function createFallback(scale = 1) {
    const THREE = window.THREE;
    const a = ensureFallbackAssets();

    const model = new THREE.Group();
    const body = new THREE.Mesh(a.geoBody, a.matBody);
    const wing = new THREE.Mesh(a.geoWing, a.matWing);
    wing.position.z = -0.45;
    const fin = new THREE.Mesh(a.geoFin, a.matWing);
    fin.position.set(0, 0.42, -0.55);

    model.add(body);
    model.add(wing);
    model.add(fin);
    model.scale.setScalar(scale);

    const wrapper = new THREE.Group();
    wrapper.add(model);
    return {
      object3d: wrapper,
      radius: 1.65 * scale,
      isFallback: true,
    };
  }

  function getError(path) {
    return errors.get(String(path || "")) || "";
  }

  function clear() {
    cache.clear();
    templates.clear();
    errors.clear();
    warnedFallback = false;
  }

  return {
    preload,
    preloadAll,
    create,
    loadGLTF,
    getError,
    clear,
  };
})();

if (typeof window !== "undefined") {
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("EnemyModelCache", EnemyModelCache);
  } else {
    window.EnemyModelCache = EnemyModelCache;
  }
}
