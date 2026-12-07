// fps.js — самодостаточный FPS-полигон: передвижение + система оружия.
//
// Архитектура:
//   initScene()        — создаёт рендерер, сцену, свет, пол/стены, мишени и коллайдеры.
//   InputController    — клавиатура, мышь, Pointer Lock, цифровые слоты 1..5.
//   PlayerController   — yaw/pitch, движение WASD, инерция, гравитация, прыжок, коллизии.
//   WeaponSystem       — 5 видов оружия, viewmodel'и на камере, переключение, стрельба, отдача.
//   Effects            — короткоживущие визуальные эффекты (трассеры, вспышки, попадания).
//   HUD                — обновление DOM: слоты, имя оружия, счёт, хитмаркер, пауза.
//
// Внешних ассетов нет — только примитивы Three.js.

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Настройки игрока и сцены
// ---------------------------------------------------------------------------
const CONFIG = {
  player: {
    eyeHeight: 1.7,        // высота глаз над полом, м
    radius: 0.35,          // радиус игрока для коллизий, м
    walkSpeed: 6.0,        // обычная скорость, м/с
    sprintSpeed: 9.5,      // скорость бега, м/с
    accel: 12,             // ускорение на земле
    airAccel: 3,           // ускорение в воздухе
    jumpSpeed: 6.2,        // начальная скорость прыжка
    gravity: 18,           // гравитация, м/с^2
    mouseSensitivity: 0.0022,
    pitchLimit: Math.PI / 2 - 0.05, // ограничение взгляда вверх/вниз
  },
  arena: {
    half: 20,              // половина размера арены (40 x 40)
    wallHeight: 4,
  },
};

// ---------------------------------------------------------------------------
// Конфигурация оружия + простые low-poly модели из примитивов
// ---------------------------------------------------------------------------

// Тёмный корпус с лёгким оттенком акцентного цвета.
function bodyMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color: 0x232f3b,
    roughness: 0.42,
    metalness: 0.8,
    emissive: color,
    emissiveIntensity: 0.06,
  });
}

// Светящиеся детали (энергия оружия).
function accentMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.3,
    metalness: 0.4,
    emissive: color,
    emissiveIntensity: 1.2,
  });
}

function addBox(parent, w, h, d, x, y, z, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// Цилиндр, по умолчанию вытянутый вдоль оси Z (как ствол).
function addCylinder(parent, rTop, rBot, height, x, y, z, material, axis = 'z') {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, height, 16), material);
  if (axis === 'z') mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function addTorus(parent, radius, tube, x, y, z, material) {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 24), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// Финализация модели: точка дула + отключение теней у viewmodel'а.
function finishModel(group, muzzleZ) {
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.01, muzzleZ);
  group.add(muzzle);
  group.userData.muzzle = muzzle;
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  return group;
}

function buildArcProjector(c) {
  const g = new THREE.Group();
  const body = bodyMaterial(c.color);
  const acc = accentMaterial(c.color);
  addBox(g, 0.17, 0.15, 0.46, 0, 0, -0.02, body);
  addBox(g, 0.12, 0.16, 0.16, 0, -0.06, 0.14, body);      // рукоять
  addBox(g, 0.09, 0.05, 0.2, 0, 0.1, 0.02, body);         // верхняя планка
  addCylinder(g, 0.018, 0.018, 0.4, -0.055, 0.02, -0.38, acc);
  addCylinder(g, 0.018, 0.018, 0.4, 0.055, 0.02, -0.38, acc);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), acc);
  orb.position.set(0, 0.02, -0.6);
  g.add(orb);
  return finishModel(g, -0.66);
}

function buildPlasmaRepeater(c) {
  const g = new THREE.Group();
  const body = bodyMaterial(c.color);
  const acc = accentMaterial(c.color);
  addBox(g, 0.15, 0.14, 0.6, 0, 0, -0.1, body);
  addBox(g, 0.12, 0.15, 0.15, 0, -0.055, 0.16, body);     // рукоять
  addCylinder(g, 0.035, 0.035, 0.34, 0, 0.01, -0.55, body);
  addBox(g, 0.05, 0.03, 0.5, 0, 0.09, -0.12, acc);        // светящаяся планка
  addBox(g, 0.02, 0.06, 0.14, -0.085, -0.01, -0.05, acc); // боковые вентиляционные щели
  addBox(g, 0.02, 0.06, 0.14, 0.085, -0.01, -0.05, acc);
  addTorus(g, 0.045, 0.01, 0, 0.01, -0.69, acc);          // кольцо на дуле
  return finishModel(g, -0.74);
}

function buildRailLance(c) {
  const g = new THREE.Group();
  const body = bodyMaterial(c.color);
  const acc = accentMaterial(c.color);
  addBox(g, 0.13, 0.11, 0.95, 0, 0, -0.3, body);
  addBox(g, 0.12, 0.14, 0.22, 0, -0.01, 0.28, body);      // приклад
  // Два длинных рельса-ускорителя.
  addBox(g, 0.035, 0.035, 0.78, -0.052, 0.02, -0.45, acc);
  addBox(g, 0.035, 0.035, 0.78, 0.052, 0.02, -0.45, acc);
  // Оптика сверху.
  addCylinder(g, 0.045, 0.045, 0.2, 0, 0.11, 0.0, body);
  addTorus(g, 0.05, 0.012, 0, 0.11, -0.1, acc);
  return finishModel(g, -0.86);
}

function buildRocketLauncher(c) {
  const g = new THREE.Group();
  const body = bodyMaterial(c.color);
  const acc = accentMaterial(c.color);
  addCylinder(g, 0.095, 0.095, 0.56, 0, 0, -0.14, body);
  addTorus(g, 0.098, 0.018, 0, 0, -0.42, acc);            // переднее кольцо
  addBox(g, 0.1, 0.14, 0.14, 0, -0.13, 0.02, body);       // рукоять
  addBox(g, 0.07, 0.05, 0.26, 0, 0.11, -0.08, body);      // прицел
  addBox(g, 0.04, 0.04, 0.2, 0, 0.145, -0.1, acc);        // светящийся целик
  return finishModel(g, -0.46);
}

function buildScatterCannon(c) {
  const g = new THREE.Group();
  const body = bodyMaterial(c.color);
  const acc = accentMaterial(c.color);
  addBox(g, 0.22, 0.16, 0.42, 0, 0, -0.05, body);
  addBox(g, 0.18, 0.13, 0.18, 0, -0.02, 0.17, body);      // приклад
  addCylinder(g, 0.05, 0.05, 0.42, -0.06, 0.01, -0.4, body);
  addCylinder(g, 0.05, 0.05, 0.42, 0.06, 0.01, -0.4, body);
  addTorus(g, 0.058, 0.012, -0.06, 0.01, -0.61, acc);
  addTorus(g, 0.058, 0.012, 0.06, 0.01, -0.61, acc);
  addBox(g, 0.16, 0.08, 0.2, 0, -0.1, -0.42, acc);        // помповый кожух
  return finishModel(g, -0.68);
}

// Единый конфиг пяти видов оружия.
// damage — урон за один снаряд; pellets — число снарядов за выстрел.
const WEAPONS = [
  {
    name: 'ARC PROJECTOR', damage: 14, fireRate: 9, range: 26, color: 0x46c6ee,
    spread: 0.012, recoil: 0.7, pellets: 1, build: buildArcProjector,
  },
  {
    name: 'PLASMA REPEATER', damage: 8, fireRate: 14, range: 38, color: 0x7cf2a0,
    spread: 0.03, recoil: 0.5, pellets: 1, build: buildPlasmaRepeater,
  },
  {
    name: 'RAIL LANCE', damage: 85, fireRate: 1.1, range: 120, color: 0xffd166,
    spread: 0, recoil: 2.2, pellets: 1, build: buildRailLance,
  },
  {
    name: 'ROCKET LAUNCHER', damage: 65, fireRate: 1.5, range: 90, color: 0xff6e3c,
    spread: 0.006, recoil: 2.0, pellets: 1, build: buildRocketLauncher,
  },
  {
    name: 'SCATTER CANNON', damage: 11, fireRate: 1.8, range: 20, color: 0xb98bff,
    spread: 0.09, recoil: 2.4, pellets: 7, build: buildScatterCannon,
  },
];

// ---------------------------------------------------------------------------
// InputController — весь ввод: клавиши, мышь, Pointer Lock, слоты 1..5
// ---------------------------------------------------------------------------
class InputController {
  constructor(canvas, { onLockChange, onDigit } = {}) {
    this.canvas = canvas;
    this.locked = false;
    this.firing = false;         // зажата ли ЛКМ
    this.keys = new Set();       // коды нажатых клавиш
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.onLockChange = onLockChange || (() => {});
    this.onDigit = onDigit || (() => {});
    this._bind();
  }

  _bind() {
    // Клик мышью: если мышь не захвачена — запрашиваем Pointer Lock,
    // иначе начинаем стрельбу (огонь опрашивается в WeaponSystem.update).
    document.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (!this.locked) {
        this.requestLock();
        return;
      }
      this.firing = true;
    });

    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.firing = false;
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        // При выходе (Esc) сбрасываем ввод, чтобы персонаж не «уезжал».
        this.keys.clear();
        this.firing = false;
        this.mouseDX = this.mouseDY = 0;
      }
      this.onLockChange(this.locked);
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX || 0;
      this.mouseDY += e.movementY || 0;
    });

    window.addEventListener('keydown', (e) => {
      // Не даём странице скроллиться пробелом/стрелками.
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);

      const digit = this._digitFromCode(e.code);
      if (digit !== null && !e.repeat) this.onDigit(digit);
    });

    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    // При потере фокуса окна ввод сбрасывается.
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.firing = false;
    });

    document.addEventListener('contextmenu', (e) => {
      if (this.locked) e.preventDefault();
    });
  }

  // Digit1..Digit5 и Numpad1..Numpad5 -> индексы 0..4
  _digitFromCode(code) {
    const match = /^(?:Digit|Numpad)([1-5])$/.exec(code);
    return match ? Number(match[1]) - 1 : null;
  }

  requestLock() {
    if (this.locked) return;
    try {
      const result = this.canvas.requestPointerLock?.();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      /* браузер может отклонить запрос при слишком частом вызове */
    }
  }

  isDown(code) {
    return this.keys.has(code);
  }

  // Забираем накопленное смещение мыши и обнуляем его.
  consumeMouse() {
    const delta = { x: this.mouseDX, y: this.mouseDY };
    this.mouseDX = this.mouseDY = 0;
    return delta;
  }

  clearMouse() {
    this.mouseDX = this.mouseDY = 0;
  }
}

// ---------------------------------------------------------------------------
// PlayerController — камера от первого лица, движение и коллизии
// ---------------------------------------------------------------------------
class PlayerController {
  constructor(camera, input, world, cfg = CONFIG.player) {
    this.camera = camera;
    this.input = input;
    this.cfg = cfg;
    this.world = world;

    // yaw-объект вращается по горизонтали и держит камеру.
    // Положение yaw — это позиция глаз над полом.
    this.yaw = new THREE.Object3D();
    this.yaw.position.set(0, cfg.eyeHeight, 6);
    this.yaw.add(camera);

    this.pitch = 0;
    this.velocity = new THREE.Vector3();
    this.onGround = true;
  }

  update(dt) {
    // 1) Обзор мышью — только при захваченном курсоре.
    if (this.input.locked) {
      const { x, y } = this.input.consumeMouse();
      const sens = this.cfg.mouseSensitivity;
      this.yaw.rotation.y -= x * sens;              // вправо мышью -> поворот вправо
      this.pitch -= y * sens;                       // вверх мышью -> взгляд вверх
      this.pitch = clamp(this.pitch, -this.cfg.pitchLimit, this.cfg.pitchLimit);
      this.camera.rotation.set(this.pitch, 0, 0);
    } else {
      this.input.clearMouse();
    }

    // 2) Направление из клавиш WASD в локальных осях.
    const i = this.input;
    let forward = 0;
    let strafe = 0;
    if (i.isDown('KeyW')) forward += 1;
    if (i.isDown('KeyS')) forward -= 1;
    if (i.isDown('KeyD')) strafe += 1;
    if (i.isDown('KeyA')) strafe -= 1;

    // Пауза ввода: без захвата мыши персонаж не управляется клавишами.
    if (!i.locked) {
      forward = 0;
      strafe = 0;
    }

    const sprinting = i.isDown('ShiftLeft') || i.isDown('ShiftRight');
    const maxSpeed = sprinting ? this.cfg.sprintSpeed : this.cfg.walkSpeed;

    // Переводим локальное направление в мировое через yaw.
    const yaw = this.yaw.rotation.y;
    let dirX = -Math.sin(yaw) * forward + Math.cos(yaw) * strafe;
    let dirZ = -Math.cos(yaw) * forward - Math.sin(yaw) * strafe;
    const dirLength = Math.hypot(dirX, dirZ);
    if (dirLength > 1e-5) {
      dirX /= dirLength;
      dirZ /= dirLength;
    }

    // 3) Плавное ускорение/затухание горизонтальной скорости.
    const targetVX = dirX * maxSpeed;
    const targetVZ = dirZ * maxSpeed;
    const accel = this.onGround ? this.cfg.accel : this.cfg.airAccel;
    const smoothing = 1 - Math.exp(-accel * dt);
    this.velocity.x += (targetVX - this.velocity.x) * smoothing;
    this.velocity.z += (targetVZ - this.velocity.z) * smoothing;

    // 4) Прыжок и гравитация.
    if (i.locked && i.isDown('Space') && this.onGround) {
      this.velocity.y = this.cfg.jumpSpeed;
      this.onGround = false;
    }
    this.velocity.y -= this.cfg.gravity * dt;

    // 5) Интеграция и горизонтальные коллизии.
    const pos = this.yaw.position;
    pos.x += this.velocity.x * dt;
    pos.z += this.velocity.z * dt;
    this._resolveHorizontalCollisions(pos);

    // 6) Вертикаль: пол на y = eyeHeight (пол сцены на y = 0).
    pos.y += this.velocity.y * dt;
    if (pos.y <= this.cfg.eyeHeight) {
      pos.y = this.cfg.eyeHeight;
      this.velocity.y = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }
  }

  // Простейшие коллизии: круг игрока против AABB ящиков + границы арены.
  _resolveHorizontalCollisions(pos) {
    const r = this.cfg.radius;
    const limit = this.world.half - r;

    // Границы арены.
    pos.x = clamp(pos.x, -limit, limit);
    pos.z = clamp(pos.z, -limit, limit);

    // Выталкивание из каждого расширенного на радиус AABB по минимальной оси.
    for (const b of this.world.obstacles) {
      const minX = b.minX - r;
      const maxX = b.maxX + r;
      const minZ = b.minZ - r;
      const maxZ = b.maxZ + r;
      if (pos.x <= minX || pos.x >= maxX || pos.z <= minZ || pos.z >= maxZ) continue;

      const dxLeft = pos.x - minX;
      const dxRight = maxX - pos.x;
      const dzNear = pos.z - minZ;
      const dzFar = maxZ - pos.z;
      const min = Math.min(dxLeft, dxRight, dzNear, dzFar);

      if (min === dxLeft) pos.x = minX;
      else if (min === dxRight) pos.x = maxX;
      else if (min === dzNear) pos.z = minZ;
      else pos.z = maxZ;
    }
  }
}

// ---------------------------------------------------------------------------
// Effects — трассеры, вспышки, следы попаданий и отложенные действия
// ---------------------------------------------------------------------------
class Effects {
  constructor(scene) {
    this.scene = scene;
    this.items = [];   // визуальные объекты с временем жизни
    this.timers = [];  // отложенные колбэки
  }

  // Выполнить fn через seconds секунд (используется для перезарядки мишеней).
  after(seconds, fn) {
    this.timers.push({ time: seconds, fn });
  }

  tracer(from, to, color) {
    const geometry = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const material = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geometry, material);
    this.scene.add(line);
    this._add(line, 0.08);
  }

  impact(point, color) {
    const geometry = new THREE.SphereGeometry(0.055, 8, 8);
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(point);
    this.scene.add(mesh);
    this._add(mesh, 0.22);
  }

  flash(point, color) {
    const geometry = new THREE.SphereGeometry(0.09, 10, 10);
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(point);
    mesh.scale.setScalar(1.4);
    this.scene.add(mesh);
    this._add(mesh, 0.06);
  }

  _add(obj, ttl) {
    this.items.push({
      obj,
      life: ttl,
      ttl,
      baseOpacity: obj.material ? obj.material.opacity : 1,
    });
  }

  update(dt) {
    // Отложенные действия.
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const timer = this.timers[i];
      timer.time -= dt;
      if (timer.time <= 0) {
        this.timers.splice(i, 1);
        try {
          timer.fn();
        } catch (err) {
          console.error(err);
        }
      }
    }

    // Затухание и удаление эффектов.
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.life -= dt;
      const k = Math.max(item.life / item.ttl, 0);

      if (item.obj.material) item.obj.material.opacity = item.baseOpacity * k;
      if (item.obj.isMesh) item.obj.scale.multiplyScalar(1 + dt * 3);

      if (item.life <= 0) {
        this.scene.remove(item.obj);
        item.obj.geometry?.dispose();
        item.obj.material?.dispose();
        this.items.splice(i, 1);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// WeaponSystem — viewmodel'и, переключение слотов, стрельба, отдача
// ---------------------------------------------------------------------------
class WeaponSystem {
  constructor({ camera, input, world, effects, hud, player }) {
    this.camera = camera;
    this.input = input;
    this.world = world;
    this.effects = effects;
    this.hud = hud;
    this.player = player;

    this.weapons = WEAPONS;
    this.index = 0;
    this.cooldown = 0;
    this.recoil = 0;
    this.score = 0;

    // Группа, прикреплённая к камере — всё оружие «в руках».
    this.group = new THREE.Group();
    this.basePos = new THREE.Vector3(0.3, -0.26, -0.5);
    this.baseRotX = 0.02;
    this.baseRotY = -0.05;
    this.group.position.copy(this.basePos);
    this.group.rotation.set(this.baseRotX, this.baseRotY, 0);
    camera.add(this.group);

    // Небольшая подсветка, чтобы viewmodel не тонул в тени.
    const weaponLight = new THREE.PointLight(0xbfe6ff, 6, 4, 2);
    weaponLight.position.set(0.35, 0.15, 0.35);
    camera.add(weaponLight);

    // Переиспользуемые объекты для рейкаста.
    this.raycaster = new THREE.Raycaster();
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._v4 = new THREE.Vector3();
    this._v5 = new THREE.Vector3();
    this._q = new THREE.Quaternion();

    this._buildModels();
    this.switchTo(0);
  }

  _buildModels() {
    this.models = this.weapons.map((weapon) => {
      const model = weapon.build(weapon);
      model.visible = false;
      this.group.add(model);
      return model;
    });
  }

  // Мгновенное переключение слота 0..4.
  switchTo(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.weapons.length) return;
    this.index = index;
    this.models.forEach((model, i) => {
      model.visible = i === index;
    });
    this.recoil = 0;
    this.cooldown = 0;
    this.hud?.setWeapon(index, this.weapons[index]);
  }

  // Один выстрел текущего оружия (с учётом кулдауна).
  shoot() {
    if (this.cooldown > 0) return false;

    const weapon = this.weapons[this.index];
    this.cooldown = 1 / weapon.fireRate;
    this.recoil = Math.min(this.recoil + weapon.recoil, 3.2);

    // Мировая позиция дула — от неё рисуем вспышку и трассеры.
    const muzzleWorld = this._v1;
    this.models[this.index].userData.muzzle.getWorldPosition(muzzleWorld);
    this.effects.flash(muzzleWorld, weapon.color);

    const pellets = weapon.pellets || 1;
    let hitAny = false;
    let killedAny = false;

    for (let i = 0; i < pellets; i++) {
      const result = this._castShot(weapon, muzzleWorld);
      if (result?.target) {
        const dmg = this._damageTarget(result.target, weapon.damage);
        hitAny = hitAny || dmg.hit;
        killedAny = killedAny || dmg.killed;
      }
    }

    if (hitAny) this.hud?.hit(killedAny);
    return true;
  }

  // Рейкаст одного снаряда от центра экрана с учётом разброса.
  _castShot(weapon, muzzleWorld) {
    const origin = this.camera.getWorldPosition(this._v2);
    const dir = this.camera.getWorldDirection(this._v3);

    if (weapon.spread > 0) {
      // Смещение направления в плоскости камеры (right/up) в МИРОВЫХ осях.
      // Важно: quaternion камеры локальный (только pitch), поэтому берём мировой.
      const worldQuat = this.camera.getWorldQuaternion(this._q);
      const right = this._v4.set(1, 0, 0).applyQuaternion(worldQuat);
      const up = this._v5.set(0, 1, 0).applyQuaternion(worldQuat);
      const rx = (Math.random() * 2 - 1) * weapon.spread;
      const ry = (Math.random() * 2 - 1) * weapon.spread;
      dir.addScaledVector(right, rx).addScaledVector(up, ry).normalize();
    }

    this.raycaster.set(origin, dir);
    this.raycaster.far = weapon.range;

    const hits = this.raycaster.intersectObjects(this.world.raycastables, false);
    // Мёртвые (скрытые) мишени не должны ловить выстрелы.
    const hit = hits.find((h) => !h.object.userData.dead);
    const endPoint = hit
      ? hit.point
      : origin.clone().addScaledVector(dir, weapon.range);

    this.effects.tracer(muzzleWorld, endPoint, weapon.color);
    if (!hit) return null;

    this.effects.impact(hit.point, weapon.color);
    return hit.object.userData.isTarget
      ? { target: hit.object, point: hit.point }
      : { point: hit.point };
  }

  // Урон мишени, вспышка материала, «смерть» и отложенное возрождение.
  _damageTarget(mesh, amount) {
    const data = mesh.userData;
    if (data.dead) return { hit: false, killed: false };

    data.hp -= amount;

    if (mesh.material) {
      mesh.material.emissiveIntensity = 2.8;
      const material = mesh.material;
      this.effects.after(0.07, () => {
        material.emissiveIntensity = data.baseEmissiveIntensity;
      });
    }

    if (data.hp <= 0) {
      data.dead = true;
      data.hp = data.maxHp;
      mesh.visible = false;
      this.score += 1;
      this.hud?.setScore(this.score);

      // Возвращаем мишень через 1.4 секунды.
      this.effects.after(1.4, () => {
        data.dead = false;
        mesh.visible = true;
        if (mesh.material) {
          mesh.material.emissiveIntensity = data.baseEmissiveIntensity;
        }
      });
      return { hit: true, killed: true };
    }

    return { hit: true, killed: false };
  }

  update(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);

    // Затухание отдачи.
    const damping = 1 - Math.exp(-16 * dt);
    this.recoil += (0 - this.recoil) * damping;

    // Покачивание оружия при ходьбе.
    const speed = this.player
      ? Math.hypot(this.player.velocity.x, this.player.velocity.z)
      : 0;
    const walking = this.player && this.player.onGround ? Math.min(speed / 6, 1) : 0;
    const t = performance.now() / 1000;
    const bobX = Math.sin(t * 9) * 0.012 * walking;
    const bobY = Math.abs(Math.cos(t * 9)) * 0.01 * walking;

    this.group.position.set(
      this.basePos.x + bobX,
      this.basePos.y + bobY - this.recoil * 0.012,
      this.basePos.z + this.recoil * 0.05
    );
    this.group.rotation.set(
      this.baseRotX + this.recoil * 0.12,
      this.baseRotY,
      bobX * 0.4
    );

    // Автоматический огонь при зажатой ЛКМ.
    if (this.input.locked && this.input.firing && this.cooldown <= 0) {
      this.shoot();
    }
  }
}

// ---------------------------------------------------------------------------
// HUD — обновление DOM-элементов (слоты, оружие, счёт, хитмаркер, пауза)
// ---------------------------------------------------------------------------
class HUD {
  constructor(doc = document) {
    this.overlay = doc.getElementById('overlay');
    this.prompt = doc.getElementById('prompt');
    this.nameEl = doc.getElementById('weapon-name');
    this.metaEl = doc.getElementById('weapon-meta');
    this.slotsEl = doc.getElementById('slots');
    this.hitEl = doc.getElementById('hitmarker');
    this.scoreEl = doc.getElementById('score-value');

    this.slotEls = [];
    this.started = false;
    this._hitTimer = 0;
  }

  buildSlots(weapons) {
    this.slotsEl.innerHTML = '';
    this.slotEls = weapons.map((weapon, i) => {
      const el = document.createElement('div');
      el.className = 'slot';
      el.style.setProperty('--c', colorToCss(weapon.color));
      el.innerHTML = `<b>${i + 1}</b><i class="dot"></i><span>${weapon.name}</span>`;
      this.slotsEl.appendChild(el);
      return el;
    });
  }

  setWeapon(index, weapon) {
    this.slotEls.forEach((el, i) => el.classList.toggle('active', i === index));

    const css = colorToCss(weapon.color);
    document.documentElement.style.setProperty('--accent', css);

    this.nameEl.textContent = weapon.name;
    const pellets = weapon.pellets > 1 ? `×${weapon.pellets}` : '';
    this.metaEl.textContent =
      `УРОН ${weapon.damage}${pellets}  ·  ${weapon.fireRate}/С  ·  ${weapon.range} М`;
  }

  setLocked(locked) {
    if (locked) {
      this.started = true;
      this.overlay.classList.add('hidden');
    } else {
      this.overlay.classList.remove('hidden');
      if (this.started) {
        this.prompt.textContent = 'Пауза — кликните, чтобы продолжить';
      }
    }
  }

  hit(killed) {
    this.hitEl.classList.add('show');
    this.hitEl.classList.toggle('kill', !!killed);

    clearTimeout(this._hitTimer);
    this._hitTimer = setTimeout(() => {
      this.hitEl.classList.remove('show');
      this.hitEl.classList.remove('kill');
    }, killed ? 260 : 110);
  }

  setScore(value) {
    this.scoreEl.textContent = String(value);
  }
}

// ---------------------------------------------------------------------------
// initScene — рендерер, свет, пол, стены, ящики, мишени, коллайдеры
// ---------------------------------------------------------------------------
function initScene(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04080d);
  scene.fog = new THREE.Fog(0x04080d, 22, 55);

  const camera = new THREE.PerspectiveCamera(
    72,
    window.innerWidth / window.innerHeight,
    0.08,
    200
  );

  // --- Освещение ---
  scene.add(new THREE.HemisphereLight(0x9fd8ff, 0x0a0f16, 0.85));

  const keyLight = new THREE.DirectionalLight(0xbfe6ff, 2.2);
  keyLight.position.set(10, 16, 8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  const shadowCam = keyLight.shadow.camera;
  shadowCam.left = -24;
  shadowCam.right = 24;
  shadowCam.top = 24;
  shadowCam.bottom = -24;
  shadowCam.near = 0.5;
  shadowCam.far = 60;
  shadowCam.updateProjectionMatrix();
  scene.add(keyLight);

  const fillLight = new THREE.PointLight(0x2c6cff, 30, 40, 2);
  fillLight.position.set(-12, 6, -10);
  scene.add(fillLight);

  const rimLight = new THREE.PointLight(0xff5a36, 18, 30, 2);
  rimLight.position.set(14, 4, 8);
  scene.add(rimLight);

  const half = CONFIG.arena.half;
  const wallHeight = CONFIG.arena.wallHeight;
  const raycastables = []; // всё, во что попадают пули
  const obstacles = [];    // AABB для коллизий игрока

  // --- Пол ---
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(half * 2, half * 2),
    new THREE.MeshStandardMaterial({ color: 0x0e151d, roughness: 0.95, metalness: 0.1 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  raycastables.push(floor);

  const grid = new THREE.GridHelper(half * 2, half * 2, 0x2b5566, 0x142430);
  grid.position.y = 0.02;
  grid.material.transparent = true;
  grid.material.opacity = 0.5;
  scene.add(grid);

  // --- Стены по периметру арены ---
  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x1a2733,
    roughness: 0.7,
    metalness: 0.3,
    emissive: 0x0a1a24,
    emissiveIntensity: 0.6,
  });

  function addWall(w, h, d, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMaterial);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    raycastables.push(mesh);
  }

  const thickness = 0.5;
  addWall(half * 2 + thickness * 2, wallHeight, thickness, 0, wallHeight / 2, -half - thickness / 2);
  addWall(half * 2 + thickness * 2, wallHeight, thickness, 0, wallHeight / 2, half + thickness / 2);
  addWall(thickness, wallHeight, half * 2 + thickness * 2, -half - thickness / 2, wallHeight / 2, 0);
  addWall(thickness, wallHeight, half * 2 + thickness * 2, half + thickness / 2, wallHeight / 2, 0);

  // --- Светящиеся полосы на полу для ориентации ---
  const stripMaterial = new THREE.MeshBasicMaterial({
    color: 0x2f7f9c,
    transparent: true,
    opacity: 0.35,
  });
  for (let i = -1; i <= 1; i++) {
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(half * 2 - 2, 0.12),
      stripMaterial
    );
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(0, 0.03, i * 6);
    scene.add(strip);
  }

  // --- Ящики-препятствия (с коллизиями и попаданием пуль) ---
  function addCrate(w, h, d, x, z, color) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color: 0x1d2a36,
        roughness: 0.75,
        metalness: 0.35,
        emissive: color,
        emissiveIntensity: 0.12,
      })
    );
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    raycastables.push(mesh);
    obstacles.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  }

  addCrate(2.4, 1.4, 2.4, -6, -3, 0x2f7f9c);
  addCrate(1.6, 2.8, 1.6, 6, 5, 0xff5a36);
  addCrate(3.2, 0.9, 3.2, 11, -11, 0x2f7f9c);
  addCrate(2.0, 2.0, 2.0, -9, 9, 0xb98bff);
  addCrate(1.4, 4.2, 1.4, 13, 3, 0x2f7f9c);

  // --- Тестовые мишени ---
  const targets = [];

  function addTarget(x, z, color) {
    const material = new THREE.MeshStandardMaterial({
      color: 0xdbe7f0,
      emissive: color,
      emissiveIntensity: 0.22,
      roughness: 0.45,
      metalness: 0.5,
    });
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.9, 6, 14), material);
    mesh.position.set(x, 0.98, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = {
      isTarget: true,
      hp: 100,
      maxHp: 100,
      dead: false,
      baseEmissiveIntensity: 0.22,
      color,
    };
    scene.add(mesh);
    raycastables.push(mesh);
    targets.push(mesh);

    // Постамент (не мишень, но пули в него тоже попадают).
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.5, 0.16, 16),
      new THREE.MeshStandardMaterial({
        color: 0x131d26,
        roughness: 0.8,
        metalness: 0.4,
        emissive: color,
        emissiveIntensity: 0.15,
      })
    );
    base.position.set(x, 0.08, z);
    base.castShadow = true;
    base.receiveShadow = true;
    scene.add(base);
    raycastables.push(base);

    return mesh;
  }

  addTarget(0, -9, 0x46c6ee);
  addTarget(-8, -5, 0x7cf2a0);
  addTarget(8, -3, 0xffd166);
  addTarget(-6, 7, 0xff6e3c);
  addTarget(8, 9, 0xb98bff);

  return { renderer, scene, camera, raycastables, obstacles, targets, half };
}

// ---------------------------------------------------------------------------
// Вспомогательные функции
// ---------------------------------------------------------------------------
function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function colorToCss(color) {
  return '#' + color.toString(16).padStart(6, '0');
}

// ---------------------------------------------------------------------------
// Точка входа
// ---------------------------------------------------------------------------
function main() {
  const canvas = document.getElementById('view');
  const world = initScene(canvas);

  const hud = new HUD();
  hud.buildSlots(WEAPONS);
  hud.setScore(0);

  const effects = new Effects(world.scene);

  // WeaponSystem создаётся ниже, но коллбэк слотов ссылается на него через замыкание.
  let weaponSystem = null;

  const input = new InputController(canvas, {
    onLockChange: (locked) => hud.setLocked(locked),
    onDigit: (index) => weaponSystem?.switchTo(index),
  });

  const player = new PlayerController(world.camera, input, world);
  world.scene.add(player.yaw);

  weaponSystem = new WeaponSystem({
    camera: world.camera,
    input,
    world,
    effects,
    hud,
    player,
  });

  // Ресайз окна.
  window.addEventListener('resize', () => {
    world.camera.aspect = window.innerWidth / window.innerHeight;
    world.camera.updateProjectionMatrix();
    world.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    world.renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Главный цикл.
  const clock = new THREE.Clock();

  function frame() {
    // Ограничиваем dt, чтобы после сворачивания окна физика не «прыгала».
    const dt = Math.min(clock.getDelta(), 0.05);

    player.update(dt);
    weaponSystem.update(dt);
    effects.update(dt);

    world.renderer.render(world.scene, world.camera);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

main();
