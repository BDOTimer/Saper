/**
 * PlayerController — вид от первого лица.
 *
 * Основной режим: Havok Physics V2 — динамическая капсула, скорость задаётся напрямую,
 * гравитация и прыжок контролируются вручную (gravityFactor = 0).
 * Резервный режим (Havok не загрузился): moveWithCollisions + сцена-коллизии + raycast до пола.
 *
 * Ходьба по пандусам: скорость проецируется на плоскость пола (по нормали из raycast).
 * Ходьба по лестницам/трапам: если движение уперлось в препятствие — пробуем шаг на
 * ступеньку высотой до STEP_HEIGHT (телепорт вверх + проверка поверхности).
 * При спуске — «слип» к полу, чтобы не подпрыгивать на каждой ступени.
 *
 * Камера: НИКОГДА не следует за капсулой 1:1 — физика тикает фиксированными шагами
 * (60 Гц), и прямое копирование позиции даёт дрожание. Вместо этого позиция камеры
 * сглаживается экспоненциальным фильтром с горизонтальным упреждением по скорости.
 * Покачивание при ходьбе — низкочастотное, в такт шагам (~2.2 Гц ходьба, ~3 Гц бег):
 * вертикаль + боковой свей (вдвое медленнее) + лёгкий крен, амплитуда и частота
 * сглаживаются, чтобы ритм не «дёргался» при разгоне и шагах на ступени.
 *
 * Управление: WASD/стрелки — движение, мышь — обзор (PointerLock),
 * Shift — бег, Space — прыжок. Защита от выпадения в космос: респаун.
 */
import {
  Vector3, MeshBuilder,
  UniversalCamera, PhysicsShapeCapsule, PhysicsBody, PhysicsMotionType,
  PhysicsRaycastResult, Ray, Axis
} from "@babylonjs/core";

const WALK_SPEED = 3;
const SPRINT_SPEED = 6;
const JUMP_SPEED = 7.4;
const GRAVITY = 22;
const ACCEL_GROUND = 14;
const ACCEL_AIR = 5;
const STEP_HEIGHT = 0.55; // максимальная высота ступени, на которую умеет шагать перс
const EYE_HEIGHT = 0.8;   // от центра капсулы до глаз (центр на 0.9 над ногами)
const CAPSULE_HALF = 0.9; // половина высоты капсулы

/* --- плавность камеры (анти-дрожание) --- */
const CAM_FOLLOW = 32;     // жёсткость следования (1/с): выше — жёстче, ниже — плавнее
const CAM_PREDICT = 0.035; // упреждение (с) по скорости: компенсирует задержку сглаживания
const BOB_AMP = 0.042;     // вертикальная амплитуда покачивания на беге (м)
const BOB_SIDE = 0.5;      // доля бокового свея от вертикальной амплитуды
const BOB_ROLL = 0.09;     // доля крена (рад на метр амплитуды, ~0.2° максимум)

export class PlayerController {
  constructor(scene, canvas, havokReady, spawnPos, spawnYaw) {
    this.scene = scene;
    this.canvas = canvas;
    this.havokReady = !!havokReady;
    this.spawnPos = spawnPos.clone();
    this.spawnYaw = spawnYaw;
    this.enabled = false;
    this.isLocked = false;

    // ввод
    this.keys = {};
    this.jumpQueued = false;
    this.vel = new Vector3(0, 0, 0);
    this.grounded = false;
    this.bobPhase = 0;
    this.bobAmp = 0;
    this.speedH = 0;
    this._tmpA = new Vector3();
    this._tmpB = new Vector3();
    this._wasGrounded = false;   // статус «на земле» в прошлом кадре
    this._groundN = null;        // нормаль пола (для пандусов, fallback)
    this._lastPos = new Vector3(); // позиция в начале прошлого кадра (детект упора)
    this._lastIntent = 0;          // планируемый горизонтальный шаг прошлого кадра
    this._camBase = this.spawnPos.add(new Vector3(0, EYE_HEIGHT, 0)); // сглаженная база камеры
    this._camInit = false;         // первая привязка камеры — без сглаживания
    this._bobSpeed = 0;            // сглаженная скорость для частоты/амплитуды покачивания

    this._createCamera();
    if (this.havokReady) this._createHavokBody();
    else this._setupFallback();

    this._bindInput();
  }

  _createCamera() {
    const cam = new UniversalCamera("fpsCam", this.spawnPos.add(new Vector3(0, EYE_HEIGHT, 0)), this.scene);
    cam.minZ = 0.12;
    cam.maxZ = 24000;
    cam.fov = 0.95;
    cam.rotation.set(0, this.spawnYaw, 0);
    cam.inertia = 0.72;
    cam.angularSensibility = 950;
    cam.checkCollisions = false; // коллизии обрабатывает контроллер
    this.camera = cam;
  }

  /* ---------------- Havok ---------------- */

  _createHavokBody() {
    const scene = this.scene;
    // невидимая капсула-«тело» игрока
    const bodyMesh = MeshBuilder.CreateCapsule("playerBody", { height: 1.8, radius: 0.35, tessellation: 8 }, scene);
    bodyMesh.position.copyFrom(this.spawnPos);
    bodyMesh.isVisible = false;
    bodyMesh.isPickable = false;

    const shape = new PhysicsShapeCapsule(
      new Vector3(0, -CAPSULE_HALF + 0.35, 0), // нижний полюс сферы капсулы
      new Vector3(0, CAPSULE_HALF - 0.35, 0),
      0.35, scene
    );
    // скользкий материал капсулы: трение контакта не «съедает» задаваемую скорость
    shape.material = { friction: 0.02, restitution: 0 };
    const body = new PhysicsBody(bodyMesh, PhysicsMotionType.DYNAMIC, false, scene);
    body.shape = shape;
    body.setMassProperties({ mass: 82, inertia: Vector3.ZeroReadOnly, centerOfMass: Vector3.ZeroReadOnly });
    body.disablePreStep = false; // синхронизация меша→тела: позволяет телепортировать капсулу
    body.setLinearDamping(0);
    body.setAngularDamping(1);
    body.setGravityFactor(0); // гравитация — вручную, для полного контроля
    body.setLinearVelocity(Vector3.Zero());
    this.body = body;
    this.bodyMesh = bodyMesh;
    this.physicsEngine = scene.getPhysicsEngine();
    this._rayResult = new PhysicsRaycastResult();
  }

  /** Есть земля под ногами + нормаль самой «идущей» поверхности (для пандусов) */
  _groundInfoHavok(pos) {
    const out = { hit: false, normal: null };
    const pe = this.physicsEngine;
    if (!pe || !pe.raycastToRef) return out;
    const res = this._rayResult;
    // 4 луча по краям капсулы (вне собственного тела) + центральный
    const feet = pos.y - CAPSULE_HALF;
    const y0 = feet + 0.08, y1 = feet - 0.35;
    const offs = [[0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45], [0, 0]];
    for (const [ox, oz] of offs) {
      res.reset();
      this._tmpA.set(pos.x + ox, y0, pos.z + oz);
      this._tmpB.set(pos.x + ox, y1, pos.z + oz);
      pe.raycastToRef(this._tmpA, this._tmpB, res);
      if (res.hasHit && (!res.body || res.body !== this.body)) {
        out.hit = true;
        const n = res.hitNormal || res.hitNormalWorld;
        if (n && n.y > 0.55 && (!out.normal || n.y > out.normal.y)) {
          if (!out.normal) out.normal = new Vector3();
          out.normal.copyFrom(n);
        }
      }
    }
    return out;
  }

  /** Подъём по ступеням: маленький «прыжок» на поверхность впереди (лучи вниз на нескольких дистанциях) */
  _probeStepHavok(pos, dir, feetY) {
    const pe = this.physicsEngine;
    if (!pe || !pe.raycastToRef) return 0;
    const res = this._rayResult;
    for (const dist of [0.38, 0.46, 0.54]) {
      const px = pos.x + dir.x * dist, pz = pos.z + dir.z * dist;
      res.reset();
      this._tmpA.set(px, feetY + STEP_HEIGHT + 0.12, pz);
      this._tmpB.set(px, feetY - 0.05, pz);
      pe.raycastToRef(this._tmpA, this._tmpB, res);
      if (!res.hasHit || (res.body && res.body === this.body)) continue;
      const hp = res.hitPoint || res.hitPointWorld;
      const lift = hp.y - feetY;
      if (lift > 0.05 && lift <= STEP_HEIGHT) return lift;
    }
    return 0;
  }

  /** Плавный «слип» на ступеньку ниже при спуске (в пределах 0.5 м) */
  _snapDownHavok(pos, feetY, v) {
    const pe = this.physicsEngine;
    if (!pe || !pe.raycastToRef) return false;
    const res = this._rayResult;
    res.reset();
    this._tmpA.set(pos.x, feetY + 0.05, pos.z);
    this._tmpB.set(pos.x, feetY - 0.55, pos.z);
    pe.raycastToRef(this._tmpA, this._tmpB, res);
    if (!res.hasHit || (res.body && res.body === this.body)) return false;
    const hp = res.hitPoint || res.hitPointWorld;
    const drop = feetY - hp.y;
    if (drop < 0.06 || drop > 0.5) return false;
    pos.y -= drop + 0.01;
    this.bodyMesh.position.copyFrom(pos);
    this.bodyMesh.computeWorldMatrix(true);
    this.vel.set(v.x, -0.4, v.z);
    this.body.setLinearVelocity(this.vel);
    return true;
  }

  /* ---------------- Fallback (без Havok) ---------------- */

  _setupFallback() {
    const scene = this.scene;
    scene.collisionsEnabled = true;
    // невидимое тело-прокси: в Babylon 9 у камер нет moveWithCollisions,
    // поэтому движение делаем меш-капсулой, а камера следует за ней
    const body = MeshBuilder.CreateCapsule("fbBody", { height: 1.8, radius: 0.38, tessellation: 8 }, scene);
    body.isVisible = false;
    body.isPickable = false;
    body.ellipsoid = new Vector3(0.38, 0.9, 0.38);
    body.position.copyFrom(this.spawnPos);
    this._fbBody = body;
    this.feet = this.spawnPos.clone(); // позиция ног
    this.camera.position.copyFrom(this.spawnPos.add(new Vector3(0, EYE_HEIGHT, 0)));
    this.camera.rotation.set(0, this.spawnYaw, 0);
  }

  /* ---------------- Ввод ---------------- */

  _bindInput() {
    window.addEventListener("keydown", (e) => {
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      this.keys[e.code] = true;
      if (e.code === "Space" && !e.repeat) this.jumpQueued = true;
    });
    window.addEventListener("keyup", (e) => { this.keys[e.code] = false; });
    window.addEventListener("blur", () => { this.keys = {}; });
  }

  enable() {
    if (this.enabled) return;
    this.enabled = true;
    const cam = this.camera;
    cam.attachControl(this.canvas, true);
    // убираем встроенное клавиатурное движение — движение делает контроллер
    try { cam.inputs.removeByType("FreeCameraKeyboardMoveInput"); } catch (e) { /* noop */ }
    try { cam.inputs.removeByType("FreeCameraTouchMoveInput"); } catch (e) { /* noop */ }
    this.scene.activeCamera = cam;
    this._onPointerLockChange = () => {
      this.isLocked = (document.pointerLockElement === this.canvas);
      this.onLockChange && this.onLockChange(this.isLocked);
    };
    document.addEventListener("pointerlockchange", this._onPointerLockChange);
  }

  requestLock() {
    if (this.scene.getEngine().enterPointerlock) this.scene.getEngine().enterPointerlock();
  }

  exitLock() {
    if (this.scene.getEngine().exitPointerlock) this.scene.getEngine().exitPointerlock();
  }

  /* ---------------- Кадр ---------------- */

  update(dt) {
    if (!this.enabled) return;
    dt = Math.min(dt, 0.05);
    if (this.havokReady) this._updateHavok(dt);
    else this._updateFallback(dt);
    this._updateFeel(dt);
  }

  _inputDir() {
    const cam = this.camera;
    const fwd = cam.getDirection(Axis.Z);
    fwd.y = 0;
    if (fwd.lengthSquared() < 0.001) fwd.set(0, 0, 1);
    fwd.normalize();
    const right = cam.getDirection(Axis.X);
    right.y = 0; right.normalize();
    const d = new Vector3(0, 0, 0);
    if (this.keys["KeyW"] || this.keys["ArrowUp"]) d.addInPlace(fwd);
    if (this.keys["KeyS"] || this.keys["ArrowDown"]) d.subtractInPlace(fwd);
    if (this.keys["KeyD"] || this.keys["ArrowRight"]) d.addInPlace(right);
    if (this.keys["KeyA"] || this.keys["ArrowLeft"]) d.subtractInPlace(right);
    if (d.lengthSquared() > 0.001) d.normalize();
    return d;
  }

  _sprinting() {
    return !!(this.keys["ShiftLeft"] || this.keys["ShiftRight"]);
  }

  _updateHavok(dt) {
    const dir = this._inputDir();
    const target = this._sprinting() ? SPRINT_SPEED : WALK_SPEED;
    const v = this.body.getLinearVelocity();
    const pos = this.bodyMesh.position;
    const feetY = pos.y - CAPSULE_HALF;
    const wasGrounded = this._wasGrounded;
    const moving = (dir.x !== 0 || dir.z !== 0);

    // земля: лучи + нормаль поверхности
    const g = this._groundInfoHavok(pos);
    this.grounded = g.hit && v.y > -3.2 && v.y < 2.4;
    this._wasGrounded = this.grounded;

    // горизонтальная цель; на склоне — проекция на плоскость пола (ходьба по пандусам)
    let tx = dir.x * target, tz = dir.z * target, ty = 0;
    if (this.grounded && g.normal) {
      const n = g.normal;
      const d = tx * n.x + tz * n.z;
      tx -= n.x * d;
      tz -= n.z * d;
      ty = -n.y * d; // вертикальная составляющая вдоль склона (вверх/вниз)
    }
    // вертикаль: прыжок / прижим / гравитация
    if (this.grounded && this.jumpQueued) {
      ty = JUMP_SPEED;
      this.grounded = false;
    } else if (this.grounded) {
      // прижим ДОБАВЛЯЕТСЯ вдоль нормали пола — ходьба сохраняется, стоя на месте
      // не скользим по склону (прижим чисто нормальный, без тангенциальной составляющей)
      const n = g.normal || Vector3.UpReadOnly;
      const press = ty > -0.35 ? -1.8 : 0;
      tx += n.x * press;
      ty += n.y * press;
      tz += n.z * press;
    } else {
      ty = v.y - GRAVITY * dt;
    }
    this.jumpQueued = false;

    // ступени/лестницы: в прошлом кадре движение упёрлось — пробуем шаг вверх (маленький прыжок)
    let stepped = false;
    if (moving && wasGrounded && this._lastIntent > 0.012) {
      const ax = pos.x - this._lastPos.x, az = pos.z - this._lastPos.z;
      const actual = Math.sqrt(ax * ax + az * az);
      if (actual < this._lastIntent * 0.45) {
        const lift = this._probeStepHavok(pos, dir, feetY);
        if (lift > 0) {
          // телепорт вверх на высоту ступени (disablePreStep=false — смещение меша
          // синхронизируется в физическое тело на след. шаге, без «сервера-макси»)
          pos.y += lift + 0.01;
          this.bodyMesh.position.copyFrom(pos);
          this.bodyMesh.computeWorldMatrix(true);
          this.vel.set(v.x, 0, v.z);
          this.body.setLinearVelocity(this.vel);
          stepped = true;
        }
      }
    }

    if (!stepped) {
      // спуск: плавный слип к полу вместо подпрыгивания на ступенях
      const snapped = (!this.grounded && wasGrounded && v.y <= 0.6 && moving)
        ? this._snapDownHavok(pos, feetY, v) : false;
      if (!snapped) {
        this.vel.set(tx, ty, tz);
        this.body.setLinearVelocity(this.vel);
      }
    }
    // фактическая горизонтальная скорость (для HUD, FOV и покачивания)
    this.speedH = Math.hypot(this.vel.x, this.vel.z);

    // камера: сглаженное следование + покачивание в такт шагам
    this._followCamera(dt, pos.x, pos.y, pos.z, v.x, v.y, v.z);

    // запоминаем план кадра для детекта упора в следующем кадре
    this._lastPos.copyFrom(pos);
    this._lastIntent = moving ? target * dt : 0;

    // защита от выпадения в космос
    if (pos.y < -45 || !isFinite(pos.x + pos.y + pos.z)) this._respawn();
  }

  _updateFallback(dt) {
    const dir = this._inputDir();
    const target = this._sprinting() ? SPRINT_SPEED : WALK_SPEED;
    const cam = this.camera;
    const body = this._fbBody;
    const wasGrounded = this._wasGrounded;
    const accel = this.grounded ? ACCEL_GROUND : ACCEL_AIR;
    const k = 1 - Math.exp(-accel * dt);
    let vx = this.vel.x + (dir.x * target - this.vel.x) * k;
    let vz = this.vel.z + (dir.z * target - this.vel.z) * k;

    // проекция скорости на плоскость пола — ходьба по пандусам
    let vySlope = 0;
    if (this.grounded && this._groundN && this._groundN.y > 0.55 && this._groundN.y < 0.999) {
      const n = this._groundN;
      const d = vx * n.x + vz * n.z;
      vx -= n.x * d;
      vz -= n.z * d;
      vySlope = -n.y * d;
    }

    // прыжок / гравитация
    if (this.grounded && this.jumpQueued) {
      this.vel.y = JUMP_SPEED;
      this.grounded = false;
    } else if (!this.grounded) {
      this.vel.y -= GRAVITY * dt;
    } else {
      this.vel.y = vySlope > -0.35 ? -1.5 : vySlope;
    }
    this.jumpQueued = false;

    const moving = (dir.x !== 0 || dir.z !== 0);
    const intended = moving ? Math.sqrt(vx * vx + vz * vz) * dt : 0;

    // движение с коллизиями: горизонталь + подъём по ступеням
    const bx = body.position.x, bz = body.position.z;
    body.moveWithCollisions(new Vector3(vx * dt, 0, vz * dt));
    if (intended > 0.012 && wasGrounded) {
      const ax = body.position.x - bx, az = body.position.z - bz;
      if (Math.sqrt(ax * ax + az * az) < intended * 0.5) {
        // упёрлись: классический «step-up» — вверх, вперёд, вниз
        const y0 = body.position.y, cx = bx, cz = bz;
        body.moveWithCollisions(new Vector3(0, STEP_HEIGHT, 0));
        body.moveWithCollisions(new Vector3(vx * dt, 0, vz * dt));
        body.moveWithCollisions(new Vector3(0, -STEP_HEIGHT, 0));
        // защита: шаг принимаем только если есть горизонтальный прогресс
        // и подъём ограничен высотой ступени — иначе откат (не «лезем по стене»)
        const hx = body.position.x - cx, hz = body.position.z - cz;
        const progress = Math.sqrt(hx * hx + hz * hz);
        const rise = body.position.y - y0;
        if (progress < intended * 0.35 || rise > STEP_HEIGHT + 0.05 || rise < -0.05) {
          body.position.set(cx, y0, cz);
          body.computeWorldMatrix(true);
        }
      }
    }

    // вертикаль
    body.moveWithCollisions(new Vector3(0, this.vel.y * dt, 0));

    // проверка земли лучом + нормаль + прилепивание к полу
    // (луч до 0.35 м ниже ног: центр капсулы на 0.9 над стопами)
    const from = body.position.add(new Vector3(0, EYE_HEIGHT, 0));
    const down = new Vector3(0, -1, 0);
    const rayLen = EYE_HEIGHT + 1.25;
    const pick = this.scene.pickWithRay(new Ray(from, down, rayLen), (m) => m.checkCollisions && m.isEnabled());
    if (pick && pick.hit) {
      const py = pick.pickedPoint.y;
      // защита от некорректного пика: точка обязана быть ниже уровня глаз
      if (py <= body.position.y + 0.5 && this.vel.y <= 0.1) {
        this.grounded = true;
        if (body.position.y - py < 0.5) body.position.y = py; // слип к полу
        this.vel.y = 0;
        const n = pick.getNormal ? pick.getNormal(true) : null;
        this._groundN = (n && n.y > 0.55) ? n : null;
      } else {
        this.grounded = false;
        this._groundN = null;
      }
    } else {
      this.grounded = false;
      this._groundN = null;
    }
    this._wasGrounded = this.grounded;

    // ноги = позиция тела
    this.feet.set(body.position.x, body.position.y, body.position.z);
    this.speedH = Math.hypot(this.vel.x, this.vel.z);

    // камера: сглаженное следование + покачивание в такт шагам
    this._followCamera(dt, body.position.x, body.position.y, body.position.z,
      this.vel.x, this.vel.y, this.vel.z);

    if (this.feet.y < -45 || !isFinite(this.feet.y)) this._respawnFallback();
  }

  /* ---------------- Плавная камера и покачивание ----------------
   *
   * Дрожание при ходьбе возникает из трёх источников, и все три здесь устранены:
   *  1) Физика Havok тикает фиксированными шагами (1/60 с), рендер — со своей частотой.
   *     Прямое копирование позиции капсулы в камеру даёт ступенчатое движение.
   *     → экспоненциальное сглаживание + упреждение по скорости (CAM_PREDICT).
   *  2) Контактный решатель микроколеблет капсулу (прижим −1.8 м/с в пол).
   *     → тот же фильтр глотает микроколебания.
   *  3) Частота покачивания 9–12 Гц — это тремор, а не покачивание.
   *     → частота шагов: ~2.2 Гц ходьба, ~3 Гц бег; боковой свей и крен вдвое
   *       медленнее, амплитуда/частота сглаживаются (без «дёрганья» ритма).
   */

  /** Офферты покачивания: {up, side, roll} — низкочастотные, в такт шагам */
  _bob(dt) {
    // сглаженная скорость: частота и амплитуда не меняются скачком
    // (разгон, ступени, упор в стену — ритм остаётся ровным)
    this._bobSpeed += (this.speedH - this._bobSpeed) * Math.min(1, dt * 6);

    const moving = this.grounded && this._bobSpeed > 0.6;
    const targetAmp = moving
      ? BOB_AMP * (0.5 + 0.5 * Math.min(1, this._bobSpeed / SPRINT_SPEED))
      : 0;
    this.bobAmp += (targetAmp - this.bobAmp) * Math.min(1, dt * 9);

    if (moving) {
      // фаза в «шагах»: прирост = частота шагов (Гц). Ходьба 3 м/с ≈ 2.2 Гц, бег 6 ≈ 3 Гц
      this.bobPhase += dt * (1.4 + this._bobSpeed * 0.26);
      if (this.bobPhase > 1024) this.bobPhase %= 2; // периодичность sin/cos — переход плавный
    } else if (this.bobAmp < 0.0015) {
      this.bobAmp = 0;
      this.bobPhase = 0; // следующая ходьба начнётся с нулевой точки — без рывка
    }

    const a = this.bobPhase * Math.PI * 2;
    const up = Math.sin(a) * this.bobAmp;                     // «шаг»: проседание на каждый шаг
    const side = Math.cos(a * 0.5) * this.bobAmp * BOB_SIDE;  // свей влево-вправо (цикл на два шага)
    const roll = Math.cos(a * 0.5) * this.bobAmp * BOB_ROLL;  // лёгкий крен в такт свею
    return { up, side, roll };
  }

  /** Камера следует за телом через экспоненциальный фильтр (анти-дрожание).
   *  Телепорты (респаун) дальше 2.5 м — мгновенно, шаги/слипы на лестницах — плавно. */
  _followCamera(dt, px, py, pz, vx, vy, vz) {
    // упреждение: горизонталь всегда, вертикаль только в полёте (прыжок/падение)
    const tx = px + vx * CAM_PREDICT;
    const tz = pz + vz * CAM_PREDICT;
    const ty = py + EYE_HEIGHT + (this.grounded ? 0 : vy * CAM_PREDICT);

    const dx = tx - this._camBase.x;
    const dy = ty - this._camBase.y;
    const dz = tz - this._camBase.z;
    if (!this._camInit || dx * dx + dy * dy + dz * dz > 6.25) {
      // телепорт / первая привязка — без сглаживания
      this._camBase.set(tx, ty, tz);
      this._camInit = true;
    } else {
      const k = 1 - Math.exp(-CAM_FOLLOW * dt); // независимая от FPS жёсткость
      this._camBase.x += dx * k;
      this._camBase.y += dy * k;
      this._camBase.z += dz * k;
    }

    const b = this._bob(dt);
    const cam = this.camera;
    // «право» камеры в горизонте — свей не зависит от наклона взгляда
    const yaw = cam.rotation.y;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    cam.position.set(
      this._camBase.x + rx * b.side,
      this._camBase.y + b.up,
      this._camBase.z + rz * b.side
    );
    cam.rotation.z = b.roll; // мышиный ввод не трогает ось Z — крен только здесь
  }

  _updateFeel(dt) {
    // лёгкое расширение FOV при спринте (само покачивание — в _followCamera)
    const cam = this.camera;
    const targetFov = this._sprinting() && this.speedH > 4.4 ? 1.06 : 0.95;
    cam.fov += (targetFov - cam.fov) * Math.min(1, dt * 5);
  }

  _respawn() {
    // телепорт: disablePreStep=false → смещение меша синхронизируется в тело на след. шаге
    this.bodyMesh.position.copyFrom(this.spawnPos);
    this.bodyMesh.computeWorldMatrix(true);
    this.body.setLinearVelocity(Vector3.Zero());
    this.onToast && this.onToast("СИСТЕМА БЕЗОПАСНОСТИ: телепорт в спасательную капсулу");
  }

  _respawnFallback() {
    const body = this._fbBody;
    if (body) {
      body.position.copyFrom(this.spawnPos);
      body.computeWorldMatrix(true);
    }
    this.camera.position.copyFrom(this.spawnPos.add(new Vector3(0, EYE_HEIGHT, 0)));
    this.vel.setAll(0);
    this.onToast && this.onToast("СИСТЕМА БЕЗОПАСНОСТИ: телепорт в спасательную капсулу");
  }

  /** Позиция ног (для HUD) */
  get position() {
    if (this.havokReady) return this.bodyMesh.position;
    return this.feet;
  }
}
