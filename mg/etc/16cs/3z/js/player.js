/**
 * PlayerController — вид от первого лица.
 *
 * Основной режим: Havok Physics V2 — динамическая капсула, скорость задаётся напрямую,
 * гравитация и прыжок контролируются вручную (gravityFactor = 0).
 * Резервный режим (Havok не загрузился): moveWithCollisions + сцена-коллизии + raycast до пола.
 *
 * Управление: WASD/стрелки — движение, мышь — обзор (PointerLock),
 * Shift — бег, Space — прыжок. Защита от выпадения в космос: респаун.
 */
import {
  Vector3, Quaternion, Color3, MeshBuilder, PBRMaterial,
  UniversalCamera, PhysicsShapeCapsule, PhysicsBody, PhysicsMotionType,
  PhysicsRaycastResult, Ray, Axis
} from "@babylonjs/core";

const WALK_SPEED = 4.2;
const SPRINT_SPEED = 8.2;
const JUMP_SPEED = 7.4;
const GRAVITY = 22;
const ACCEL_GROUND = 14;
const ACCEL_AIR = 5;
const EYE_HEIGHT = 0.8;   // от центра капсулы до глаз (центр на 0.9 над ногами)
const CAPSULE_HALF = 0.9; // половина высоты капсулы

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
    const body = new PhysicsBody(bodyMesh, PhysicsMotionType.DYNAMIC, false, scene);
    body.shape = shape;
    body.setMassProperties({ mass: 82, inertia: Vector3.ZeroReadOnly, centerOfMass: Vector3.ZeroReadOnly });
    body.setLinearDamping(0);
    body.setAngularDamping(1);
    body.setGravityFactor(0); // гравитация — вручную, для полного контроля
    body.setLinearVelocity(Vector3.Zero());
    this.body = body;
    this.bodyMesh = bodyMesh;
    this.physicsEngine = scene.getPhysicsEngine();
    this._rayResult = new PhysicsRaycastResult();
  }

  _groundCheckHavok(pos) {
    const pe = this.physicsEngine;
    if (!pe || !pe.raycastToRef) return false;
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
      if (res.hasHit && (!res.body || res.body !== this.body)) return true;
    }
    return false;
  }

  /* ---------------- Fallback (без Havok) ---------------- */

  _setupFallback() {
    const scene = this.scene;
    scene.collisionsEnabled = true;
    this.camera.ellipsoid = new Vector3(0.38, 0.85, 0.38);
    this.camera.position.copyFrom(this.spawnPos.add(new Vector3(0, EYE_HEIGHT, 0)));
    this.feet = this.spawnPos.clone(); // позиция ног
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

    // проверка земли: лучи по краям капсулы + контактная скорость (пол гасит vy)
    this.grounded = (v.y > -2.2 && v.y < 1.2) && this._groundCheckHavok(pos);

    // горизонтальное движение с ускорением
    const accel = this.grounded ? ACCEL_GROUND : ACCEL_AIR;
    const k = 1 - Math.exp(-accel * dt);
    const tx = dir.x * target, tz = dir.z * target;
    const nx = v.x + (tx - v.x) * k;
    const nz = v.z + (tz - v.z) * k;

    // вертикаль: гравитация / прыжок
    let ny = v.y;
    if (this.grounded) {
      if (this.jumpQueued) { ny = JUMP_SPEED; this.grounded = false; }
      else ny = -1.8; // прижим к полу
    } else {
      ny = v.y - GRAVITY * dt;
    }
    this.jumpQueued = false;

    this.vel.set(nx, ny, nz);
    this.body.setLinearVelocity(this.vel);
    this.speedH = Math.sqrt(nx * nx + nz * nz);

    // камера следует за телом
    const bob = this._bobOffset(dt);
    this.camera.position.set(pos.x, pos.y + EYE_HEIGHT + bob, pos.z);

    // защита от выпадения в космос
    if (pos.y < -45 || !isFinite(pos.x + pos.y + pos.z)) this._respawn();
  }

  _updateFallback(dt) {
    const dir = this._inputDir();
    const target = this._sprinting() ? SPRINT_SPEED : WALK_SPEED;
    const cam = this.camera;
    const accel = this.grounded ? ACCEL_GROUND : ACCEL_AIR;
    const k = 1 - Math.exp(-accel * dt);
    this.vel.x += (dir.x * target - this.vel.x) * k;
    this.vel.z += (dir.z * target - this.vel.z) * k;

    // прыжок / гравитация
    if (this.grounded && this.jumpQueued) {
      this.vel.y = JUMP_SPEED;
      this.grounded = false;
    } else if (!this.grounded) {
      this.vel.y -= GRAVITY * dt;
    } else {
      this.vel.y = -1.5;
    }
    this.jumpQueued = false;

    // движение с коллизиями (горизонталь и вертикаль раздельно)
    const disp = new Vector3(this.vel.x * dt, 0, this.vel.z * dt);
    cam.moveWithCollisions(disp);
    const dy = this.vel.y * dt;
    cam.moveWithCollisions(new Vector3(0, dy, 0));

    // проверка земли лучом
    const from = cam.position.clone();
    const to = from.add(new Vector3(0, -(EYE_HEIGHT + 0.45), 0));
    const pick = this.scene.pickWithRay(new Ray(from, to), (m) => m.checkCollisions && m.isEnabled());
    this.grounded = !!(pick && pick.hit && this.vel.y <= 0);
    if (this.grounded) this.vel.y = 0;

    // ноги = позиция камеры минус высота глаз
    this.feet.set(cam.position.x, cam.position.y - EYE_HEIGHT, cam.position.z);
    this.speedH = Math.sqrt(this.vel.x ** 2 + this.vel.z ** 2);

    const bob = this._bobOffset(dt);
    cam.position.y += bob;

    if (this.feet.y < -45 || !isFinite(this.feet.y)) this._respawnFallback();
  }

  _bobOffset(dt) {
    const moving = this.grounded && this.speedH > 0.6;
    const targetAmp = moving ? 0.032 * Math.min(1, this.speedH / SPRINT_SPEED + 0.35) : 0;
    this.bobAmp += (targetAmp - this.bobAmp) * Math.min(1, dt * 8);
    if (moving) this.bobPhase += dt * (7 + this.speedH * 0.8);
    return Math.sin(this.bobPhase * Math.PI * 2) * this.bobAmp;
  }

  _updateFeel(dt) {
    // лёгкое расширение FOV при спринте
    const cam = this.camera;
    const targetFov = this._sprinting() && this.speedH > 5 ? 1.06 : 0.95;
    cam.fov += (targetFov - cam.fov) * Math.min(1, dt * 5);
  }

  _respawn() {
    this.bodyMesh.position.copyFrom(this.spawnPos);
    this.body.setLinearVelocity(Vector3.Zero());
    this.body.setTargetTransform?.(this.spawnPos, Quaternion.Identity());
    this.onToast && this.onToast("СИСТЕМА БЕЗОПАСНОСТИ: телепорт в спасательную капсулу");
  }

  _respawnFallback() {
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
