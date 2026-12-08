/* =========================================================
   ORBITAL STATION — Babylon.js FPS demo
   ========================================================= */

const canvas = document.getElementById("renderCanvas");
const engine = new BABYLON.Engine(canvas, true, {
  preserveDrawingBuffer: true,
  stencil: true,
  antialias: true,
});

/* ---------- HUD helpers ---------- */
const loadBar   = document.getElementById("loadBar");
const loadText  = document.getElementById("loadText");
const loadingEl = document.getElementById("loading");
const startHint = document.getElementById("startHint");

function setProgress(p, text) {
  loadBar.style.width = Math.round(p * 100) + "%";
  if (text) loadText.textContent = text;
}

/* =========================================================
   CREATE SCENE
   ========================================================= */
async function createScene() {
  const scene = new BABYLON.Scene(engine);
  scene.clearColor = new BABYLON.Color4(0.0, 0.01, 0.03, 1);
  scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0025;
  scene.fogColor = new BABYLON.Color3(0.02, 0.05, 0.09);

  /* ---------- HAVOK PHYSICS ---------- */
  setProgress(0.05, "Загрузка физики Havok...");
  const havok = await HavokPhysics();
  const hk = new BABYLON.HavokPlugin(true, havok);
  scene.enablePhysics(new BABYLON.Vector3(0, -9.81, 0), hk);

  /* ---------- LIGHTS ---------- */
  const hemi = new BABYLON.HemisphericLight("hemi",
    new BABYLON.Vector3(0, 1, 0), scene);
  hemi.intensity = 0.35;
  hemi.diffuse  = new BABYLON.Color3(0.5, 0.7, 1.0);
  hemi.groundColor = new BABYLON.Color3(0.05, 0.08, 0.12);

  const sun = new BABYLON.DirectionalLight("sun",
    new BABYLON.Vector3(-0.4, -0.8, -0.6), scene);
  sun.intensity = 1.1;
  sun.diffuse = new BABYLON.Color3(1.0, 0.95, 0.85);

  /* ---------- ENVIRONMENT (space skybox) ---------- */
  setProgress(0.12, "Генерация звёздного неба...");
  buildStarfield(scene);

  /* ---------- STATION ---------- */
  setProgress(0.25, "Строительство станции...");
  const station = buildStation(scene);

  /* ---------- POST-PROCESSING ---------- */
  setProgress(0.7, "Настройка пост-обработки...");
  const pipeline = new BABYLON.DefaultRenderingPipeline(
    "defaultPipeline", true, scene, [scene.activeCamera].filter(Boolean)
  );
  pipeline.samples = 4;
  pipeline.fxaaEnabled = true;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.7;
  pipeline.bloomWeight = 0.55;
  pipeline.bloomKernel = 64;
  pipeline.bloomScale = 0.5;
  pipeline.imageProcessingEnabled = true;
  pipeline.imageProcessing.toneMappingEnabled = true;
  pipeline.imageProcessing.toneMappingType =
    BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
  pipeline.imageProcessing.contrast = 1.3;
  pipeline.imageProcessing.exposure = 1.15;

  /* ---------- PLAYER ---------- */
  setProgress(0.85, "Создание игрока...");
  const player = createPlayer(scene);

  // привязываем pipeline к камере игрока
  pipeline._cameras = [player.camera];

  /* ---------- INTRO CAMERA CINEMATIC ---------- */
  await introCinematic(scene, player);

  setProgress(1, "Готово");
  setTimeout(() => loadingEl.classList.add("hidden"), 400);

  return { scene, player };
}

/* =========================================================
   STARFIELD (skybox with procedural stars)
   ========================================================= */
function buildStarfield(scene) {
  // Procedural cubemap via DynamicTexture — быстро и без внешних ассетов.
  const res = 1024;
  const faces = ["_px", "_nx", "_py", "_ny", "_pz", "_nz"];
  const tex = new BABYLON.CubeTexture("", scene); // пустой — заполним ниже

  // Проще: используем большой skybox sphere c emissive-текстурой
  const skyTex = new BABYLON.DynamicTexture("skyTex",
    { width: res, height: res / 2 }, scene, false);
  const ctx = skyTex.getContext();

  // глубокий градиент
  const grad = ctx.createLinearGradient(0, 0, 0, res / 2);
  grad.addColorStop(0, "#000308");
  grad.addColorStop(0.5, "#01080f");
  grad.addColorStop(1, "#000205");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, res, res / 2);

  // туманность
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * res;
    const y = Math.random() * (res / 2);
    const r = 40 + Math.random() * 180;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const hue = 180 + Math.random() * 120;
    g.addColorStop(0, `hsla(${hue}, 90%, 60%, 0.06)`);
    g.addColorStop(1, "hsla(0,0%,0%,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // звёзды
  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * res;
    const y = Math.random() * (res / 2);
    const s = Math.random() < 0.95 ? 1 : 2;
    const a = 0.4 + Math.random() * 0.6;
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.fillRect(x, y, s, s);
  }

  skyTex.update();

  const skybox = BABYLON.MeshBuilder.CreateSphere(
    "skybox", { diameter: 4000, segments: 32 }, scene
  );
  const skyMat = new BABYLON.StandardMaterial("skyMat", scene);
  skyMat.backFaceCulling = false;
  skyMat.disableLighting = true;
  skyMat.emissiveTexture = skyTex;
  skyMat.diffuseColor = BABYLON.Color3.Black();
  skyMat.specularColor = BABYLON.Color3.Black();
  skybox.material = skyMat;
  skybox.infiniteDistance = true;
  skybox.isPickable = false;

  // «Планета» на горизонте
  const planet = BABYLON.MeshBuilder.CreateSphere(
    "planet", { diameter: 900, segments: 64 }, scene
  );
  planet.position = new BABYLON.Vector3(1200, -400, 1400);
  const planetMat = new BABYLON.StandardMaterial("planetMat", scene);
  const planetTex = new BABYLON.DynamicTexture("planetTex",
    { width: 1024, height: 512 }, scene, false);
  const pctx = planetTex.getContext();
  const pg = pctx.createLinearGradient(0, 0, 0, 512);
  pg.addColorStop(0, "#1a4a6e");
  pg.addColorStop(0.5, "#2e7fa8");
  pg.addColorStop(1, "#0d2233");
  pctx.fillStyle = pg;
  pctx.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 30; i++) {
    pctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.15})`;
    pctx.beginPath();
    pctx.ellipse(
      Math.random() * 1024, Math.random() * 512,
      40 + Math.random() * 120, 10 + Math.random() * 40,
      0, 0, Math.PI * 2
    );
    pctx.fill();
  }
  planetTex.update();
  planetMat.emissiveTexture = planetTex;
  planetMat.diffuseColor = BABYLON.Color3.Black();
  planetMat.specularColor = BABYLON.Color3.Black();
  planet.material = planetMat;
  planet.isPickable = false;

  // Атмосферное свечение планеты (bloom-friendly emissive sphere)
  const glow = BABYLON.MeshBuilder.CreateSphere(
    "planetGlow", { diameter: 960, segments: 32 }, scene
  );
  glow.position = planet.position;
  const glowMat = new BABYLON.StandardMaterial("glowMat", scene);
  glowMat.emissiveColor = new BABYLON.Color3(0.15, 0.5, 0.9);
  glowMat.alpha = 0.12;
  glowMat.disableLighting = true;
  glowMat.backFaceCulling = false;
  glow.material = glowMat;
  glow.isPickable = false;

  return skybox;
}

/* =========================================================
   MATERIALS
   ========================================================= */
function makeMaterials(scene) {
  const metal = new BABYLON.PBRMaterial("metal", scene);
  metal.albedoColor = new BABYLON.Color3(0.22, 0.24, 0.28);
  metal.metallic = 0.95;
  metal.roughness = 0.35;

  const metalDark = new BABYLON.PBRMaterial("metalDark", scene);
  metalDark.albedoColor = new BABYLON.Color3(0.08, 0.09, 0.11);
  metalDark.metallic = 0.9;
  metalDark.roughness = 0.5;

  const floor = new BABYLON.PBRMaterial("floor", scene);
  floor.albedoColor = new BABYLON.Color3(0.12, 0.13, 0.16);
  floor.metallic = 0.85;
  floor.roughness = 0.45;

  const neon = new BABYLON.PBRMaterial("neon", scene);
  neon.albedoColor = BABYLON.Color3.Black();
  neon.emissiveColor = new BABYLON.Color3(0.1, 1.0, 0.85);
  neon.metallic = 0;
  neon.roughness = 1;

  const neonOrange = new BABYLON.PBRMaterial("neonOrange", scene);
  neonOrange.albedoColor = BABYLON.Color3.Black();
  neonOrange.emissiveColor = new BABYLON.Color3(1.0, 0.55, 0.15);
  neonOrange.metallic = 0;
  neonOrange.roughness = 1;

  const glass = new BABYLON.PBRMaterial("glass", scene);
  glass.albedoColor = new BABYLON.Color3(0.1, 0.2, 0.25);
  glass.metallic = 0.2;
  glass.roughness = 0.05;
  glass.alpha = 0.18;
  glass.emissiveColor = new BABYLON.Color3(0.05, 0.25, 0.35);
  glass.backFaceCulling = false;

  return { metal, metalDark, floor, neon, neonOrange, glass };
}

/* =========================================================
   STATION BUILDER
   ========================================================= */
function buildStation(scene) {
  const M = makeMaterials(scene);
  const root = new BABYLON.TransformNode("stationRoot", scene);

  // размеры (в метрах, 1 unit = 1 m)
  const HUB_RADIUS    = 26;
  const HUB_HEIGHT    = 14;
  const FLOOR_Y       = 0;
  const CORRIDOR_LEN  = 60;
  const CORRIDOR_W    = 10;
  const CORRIDOR_H    = 10;
  const RING_RADIUS   = HUB_RADIUS + CORRIDOR_LEN + 10;

  /* ---------- HUB (центральный зал) ---------- */
  const hub = BABYLON.MeshBuilder.CreateCylinder("hub", {
    diameter: HUB_RADIUS * 2,
    height: HUB_HEIGHT,
    tessellation: 64,
  }, scene);
  hub.position.y = HUB_HEIGHT / 2 + FLOOR_Y;
  hub.material = M.metal;
  hub.parent = root;
  addPhysicsBox(scene, hub, 0);

  // Пол хаба
  const hubFloor = BABYLON.MeshBuilder.CreateDisc("hubFloor",
    { radius: HUB_RADIUS, tessellation: 64 }, scene);
  hubFloor.rotation.x = Math.PI / 2;
  hubFloor.position.y = FLOOR_Y + 0.01;
  hubFloor.material = M.floor;
  hubFloor.parent = root;
  hubFloor.receiveShadows = true;

  // Потолок хаба
  const hubCeil = BABYLON.MeshBuilder.CreateDisc("hubCeil",
    { radius: HUB_RADIUS, tessellation: 64 }, scene);
  hubCeil.rotation.x = -Math.PI / 2;
  hubCeil.position.y = HUB_HEIGHT + FLOOR_Y;
  hubCeil.material = M.metalDark;
  hubCeil.parent = root;

  // Световое кольцо хаба на потолке
  const ringCeil = BABYLON.MeshBuilder.CreateTorus("ringCeil", {
    diameter: HUB_RADIUS * 1.6, thickness: 0.5, tessellation: 64,
  }, scene);
  ringCeil.position.y = HUB_HEIGHT + FLOOR_Y - 0.5;
  ringCeil.material = M.neon;
  ringCeil.parent = root;

  // Световое кольцо хаба на полу
  const ringFloor = BABYLON.MeshBuilder.CreateTorus("ringFloor", {
    diameter: HUB_RADIUS * 1.6, thickness: 0.3, tessellation: 64,
  }, scene);
  ringFloor.position.y = FLOOR_Y + 0.2;
  ringFloor.material = M.neon;
  ringFloor.parent = root;

  // Центральный «реактор» в хабе
  const reactor = BABYLON.MeshBuilder.CreateCylinder("reactor", {
    diameter: 6, height: 8, tessellation: 32,
  }, scene);
  reactor.position.y = FLOOR_Y + 4;
  reactor.material = M.metalDark;
  reactor.parent = root;
  addPhysicsBox(scene, reactor, 0);

  const reactorCore = BABYLON.MeshBuilder.CreateSphere("reactorCore",
    { diameter: 4, segments: 32 }, scene);
  reactorCore.position.y = FLOOR_Y + 5;
  reactorCore.material = M.neonOrange;
  reactorCore.parent = root;

  // Анимация пульсации ядра
  let t = 0;
  scene.onBeforeRenderObservable.add(() => {
    t += engine.getDeltaTime() * 0.001;
    const s = 1 + Math.sin(t * 2.2) * 0.12;
    reactorCore.scaling.setAll(s);
  });

  /* ---------- 6 РАДИАЛЬНЫХ КОРИДОРОВ ---------- */
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    buildCorridor(scene, root, M, angle,
      HUB_RADIUS, CORRIDOR_LEN, CORRIDOR_W, CORRIDOR_H);
  }

  /* ---------- ВНЕШНЕЕ КОЛЬЦО ---------- */
  buildOuterRing(scene, root, M, RING_RADIUS, HUB_HEIGHT);

  /* ---------- ФОНОВЫЕ ДЕТАЛИ: башни на корпусе ---------- */
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const tower = BABYLON.MeshBuilder.CreateBox("tower" + i, {
      width: 2, height: 6 + Math.random() * 8, depth: 2,
    }, scene);
    tower.position.set(
      Math.cos(a) * (HUB_RADIUS + 6),
      2 + tower.getBoundingInfo().boundingBox.extendSize.y,
      Math.sin(a) * (HUB_RADIUS + 6)
    );
    tower.material = M.metalDark;
    tower.parent = root;

    const tip = BABYLON.MeshBuilder.CreateSphere("tip" + i,
      { diameter: 0.6 }, scene);
    tip.position.set(
      tower.position.x,
      tower.position.y + tower.getBoundingInfo().boundingBox.extendSize.y + 0.4,
      tower.position.z
    );
    tip.material = i % 2 ? M.neon : M.neonOrange;
    tip.parent = root;
  }

  return root;
}

function buildCorridor(scene, root, M, angle, startRadius, len, w, h) {
  const cx = Math.cos(angle);
  const cz = Math.sin(angle);
  const midR = startRadius + len / 2;

  // пол
  const floor = BABYLON.MeshBuilder.CreateBox("corrFloor",
    { width: w, height: 0.4, depth: len }, scene);
  floor.position.set(cx * midR, 0.2, cz * midR);
  floor.rotation.y = -angle;
  floor.material = M.floor;
  floor.parent = root;
  addPhysicsBox(scene, floor, 0);

  // потолок
  const ceil = BABYLON.MeshBuilder.CreateBox("corrCeil",
    { width: w, height: 0.4, depth: len }, scene);
  ceil.position.set(cx * midR, h, cz * midR);
  ceil.rotation.y = -angle;
  ceil.material = M.metalDark;
  ceil.parent = root;
  addPhysicsBox(scene, ceil, 0);

  // стены
  for (const side of [-1, 1]) {
    const wall = BABYLON.MeshBuilder.CreateBox("corrWall",
      { width: 0.4, height: h, depth: len }, scene);
    const offX = Math.cos(angle + Math.PI / 2) * (w / 2) * side;
    const offZ = Math.sin(angle + Math.PI / 2) * (w / 2) * side;
    wall.position.set(cx * midR + offX, h / 2, cz * midR + offZ);
    wall.rotation.y = -angle;
    wall.material = M.metal;
    wall.parent = root;
    addPhysicsBox(scene, wall, 0);

    // неоновая полоса по стене
    const strip = BABYLON.MeshBuilder.CreateBox("strip",
      { width: 0.15, height: 0.15, depth: len - 1 }, scene);
    strip.position.set(
      cx * midR + offX * 0.94,
      h * 0.75,
      cz * midR + offZ * 0.94
    );
    strip.rotation.y = -angle;
    strip.material = M.neon;
    strip.parent = root;
  }

  // панорамное окно в конце коридора (в сторону космоса)
  const windowR = startRadius + len + 0.1;
  const win = BABYLON.MeshBuilder.CreatePlane("corrWin",
    { width: w * 0.7, height: h * 0.6 }, scene);
  win.position.set(cx * windowR, h * 0.5, cz * windowR);
  win.rotation.y = -angle + Math.PI / 2;
  win.material = M.glass;
  win.parent = root;
}

function buildOuterRing(scene, root, M, radius, hubHeight) {
  // внешнее кольцо — медленно вращается
  const ring = new BABYLON.TransformNode("outerRing", scene);
  ring.parent = root;

  const segs = 48;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const seg = BABYLON.MeshBuilder.CreateBox("ringSeg",
      { width: 3, height: 2, depth: radius * 0.14 }, scene);
    seg.position.set(
      Math.cos(a) * radius,
      hubHeight * 0.5,
      Math.sin(a) * radius
    );
    seg.rotation.y = -a + Math.PI / 2;
    seg.rotation.z = 0.15 * Math.sin(a * 3);
    seg.material = (i % 4 === 0) ? M.neon : M.metal;
    seg.parent = ring;
  }

  // анимация вращения кольца
  scene.onBeforeRenderObservable.add(() => {
    ring.rotation.y += 0.0015;
  });
}

/* =========================================================
   PHYSICS HELPERS
   ========================================================= */
function addPhysicsBox(scene, mesh, mass) {
  mesh.physicsImpostor = new BABYLON.PhysicsImpostor(
    mesh,
    BABYLON.PhysicsImpostor.BoxImpostor,
    { mass, restitution: 0, friction: 0.2 },
    scene
  );
}

/* =========================================================
   PLAYER (FPS controller)
   ========================================================= */
function createPlayer(scene) {
  // Камера
  const camera = new BABYLON.UniversalCamera(
    "playerCam", new BABYLON.Vector3(0, 8, 40), scene
  );
  camera.minZ = 0.1;
  camera.speed = 0.35;
  camera.inertia = 0.85;
  camera.fov = 1.0;
  camera.attachControl(canvas, true);
  scene.activeCamera = camera;

  // Прозрачная «капсула» физики (не видна)
  const collider = BABYLON.MeshBuilder.CreateCapsule("playerCollider",
    { radius: 0.5, height: 1.8 }, scene);
  collider.isVisible = false;
  collider.position = new BABYLON.Vector3(0, 8, 40);

  const impostor = new BABYLON.PhysicsImpostor(
    collider,
    BABYLON.PhysicsImpostor.CapsuleImpostor,
    {
      mass: 70,
      friction: 0.0,
      restitution: 0.0,
      fixedRotation: true,
    },
    scene
  );

  // синхронизация камеры с капсулой (камера = глаз игрока)
  const EYE_HEIGHT = 0.85;
  const camOffsetFromBody = 0.0;

  // управление
  const keys = {};
  window.addEventListener("keydown", (e) => keys[e.code] = true);
  window.addEventListener("keyup",   (e) => keys[e.code] = false);

  const forward = new BABYLON.Vector3();
  const right   = new BABYLON.Vector3();
  const move    = new BABYLON.Vector3();

  let onGround = true;
  let jumpImpulse = 0;

  // простая проверка «на земле» через raycast вниз
  const groundRay = new BABYLON.Ray(
    BABYLON.Vector3.Zero(), new BABYLON.Vector3(0, -1, 0), 1.2
  );

  scene.onBeforeRenderObservable.add(() => {
    const dt = engine.getDeltaTime() / 1000;

    // скорость
    const speed = keys["ShiftLeft"] || keys["ShiftRight"] ? 12 : 6;

    // направления относительно камеры (только по Y-плоскости)
    camera.getDirectionToRef(BABYLON.Axis.Z, forward);
    forward.y = 0; forward.normalize();
    BABYLON.Vector3.CrossToRef(BABYLON.Vector3.Up(), forward, right);
    right.normalize();

    move.set(0, 0, 0);
    if (keys["KeyW"]) move.addInPlace(forward);
    if (keys["KeyS"]) move.subtractInPlace(forward);
    if (keys["KeyD"]) move.addInPlace(right);
    if (keys["KeyA"]) move.subtractInPlace(right);

    if (move.lengthSquared() > 0) move.normalize().scaleInPlace(speed);

    // применяем скорость к физическому телу
    const current = impostor.getLinearVelocity();
    impostor.setLinearVelocity(new BABYLON.Vector3(
      move.x,
      current ? current.y : 0,
      move.z
    ));

    // проверка на землю через raycast вниз из коллидера
    groundRay.origin.copyFrom(collider.position);
    const hit = scene.pickWithRay(groundRay, (m) =>
      m.isPickable && m !== collider
    );
    onGround = !!(hit && hit.hit && hit.distance <= 1.15);

    // прыжок
    if (keys["Space"] && onGround) {
      const v = impostor.getLinearVelocity();
      v.y = 6.5;
      impostor.setLinearVelocity(v);
      onGround = false;
    }

    // синхронизация камеры с телом
    camera.position.x = collider.position.x;
    camera.position.z = collider.position.z;
    camera.position.y = collider.position.y + EYE_HEIGHT + camOffsetFromBody;

    // если игрок как-то вылетел за пределы — возврат в хаб
    if (collider.position.y < -30 ||
        Math.abs(collider.position.x) > 400 ||
        Math.abs(collider.position.z) > 400) {
      collider.position.set(0, 8, 40);
      impostor.setLinearVelocity(BABYLON.Vector3.Zero());
    }
  });

  return { camera, collider, impostor };
}

/* =========================================================
   INTRO CINEMATIC (облёт станции -> FPS)
   ========================================================= */
async function introCinematic(scene, player) {
  const introCam = new BABYLON.ArcRotateCamera(
    "introCam",
    -Math.PI / 2, Math.PI / 2.5, 180,
    new BABYLON.Vector3(0, 10, 0), scene
  );
  scene.activeCamera = introCam;

  // PointerLock отключаем на время пролёта
  player.camera.detachControl();
  canvas.style.cursor = "wait";

  // Анимация дуги
  const frames = 180;
  const ease = new BABYLON.QuadraticEase();
  ease.setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEINOUT);

  BABYLON.Animation.CreateAndStartAnimation(
    "introAlpha", introCam, "alpha",
    60, frames, -Math.PI / 2, Math.PI / 2, 0, ease
  );
  BABYLON.Animation.CreateAndStartAnimation(
    "introRadius", introCam, "radius",
    60, frames, 220, 90, 0, ease
  );
  BABYLON.Animation.CreateAndStartAnimation(
    "introBeta", introCam, "beta",
    60, frames, Math.PI / 2.3, Math.PI / 2.1, 0, ease
  );

  await new Promise((r) => setTimeout(r, (frames / 60) * 1000 + 200));

  // Переход на игрока
  scene.activeCamera = player.camera;
  player.camera.attachControl(canvas, true);
  canvas.style.cursor = "none";
  startHint.style.opacity = "0";

  // клик по канвасу — запрос Pointer Lock (стандарт Babylon)
  canvas.addEventListener("click", () => {
    if (document.pointerLockElement !== canvas) {
      canvas.requestPointerLock();
    }
  });
}

/* =========================================================
   BOOTSTRAP
   ========================================================= */
(async () => {
  try {
    const { scene, player } = await createScene();

    engine.runRenderLoop(() => scene.render());

    window.addEventListener("resize", () => engine.resize());

    // ESC — пауза (Pointer Lock сам отпустит)
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement !== canvas) {
        startHint.style.opacity = "1";
      } else {
        startHint.style.opacity = "0";
      }
    });
  } catch (err) {
    console.error(err);
    loadText.textContent = "Ошибка: " + err.message;
    loadText.style.color = "#ff5577";
  }
})();