// enemies/enemy-ship.js — корабль-враг (сущность с движением, уроном и ИИ).
//
// EnemyShip не знает о конкретном типе врага: модель, статы и ИИ приходят
// из записей EnemyRegistry / EnemyAI. Экземпляр создаёт EnemySystem.
//
// Модель врага ориентирована «носом» в локальный +Z (как ss-3.glb),
// поэтому facePoint/faceDirection разворачивают +Z к цели.

class EnemyShip {
  constructor({ system, def, object3d, modelRadius = 0, isFallback = false }) {
    if (!system || !def || !object3d) {
      throw new Error("EnemyShip: нужны system, def и object3d");
    }

    this.id = EnemyShip._nextId++;
    this.system = system;
    this.def = def;
    this.typeId = def.id;
    this.title = def.title;

    this.object3d = object3d;
    this.mesh = object3d;
    this.position = object3d.position;
    this.modelRadius = modelRadius;
    this.isFallback = !!isFallback;

    this.velocity = new THREE.Vector3();
    this.radius = def.stats.radius;
    this.maxHp = def.stats.hp;
    this.hp = this.maxHp;
    this.alive = true;
    this.age = 0;
    this.credits = def.stats.credits;
    this.score = def.stats.score;
    this.ai = null;

    this._up = new THREE.Vector3(0, 1, 0);
    this._lookM = new THREE.Matrix4();
    this._lookTarget = new THREE.Vector3();
    this._targetQuat = new THREE.Quaternion();
    this._faceDir = new THREE.Vector3();
    this._dv = new THREE.Vector3();
  }

  get speed() {
    return this.def.stats.speed;
  }

  getForward(out) {
    return out.set(0, 0, 1).applyQuaternion(this.object3d.quaternion);
  }

  getRight(out) {
    return out.set(1, 0, 0).applyQuaternion(this.object3d.quaternion);
  }

  getUp(out) {
    return out.set(0, 1, 0).applyQuaternion(this.object3d.quaternion);
  }

  // Плавно менять скорость к желаемой с ограничением ускорения.
  steer(desiredVelocity, accel, dt) {
    const dv = this._dv.subVectors(desiredVelocity, this.velocity);
    const maxStep = Math.max(0, accel) * dt;
    const len = dv.length();
    if (len > maxStep && len > 1e-6) dv.multiplyScalar(maxStep / len);
    this.velocity.add(dv);
  }

  applyVelocity(dt) {
    this.position.addScaledVector(this.velocity, dt);
  }

  // Развернуть нос (+Z) по направлению dir с ограничением угловой скорости.
  faceDirection(dir, turnRate, dt) {
    if (!dir || dir.lengthSq() < 1e-8) return;
    this._lookTarget.copy(this.position).add(dir);
    // Для не-камеры +Z смотрит на цель: lookAt(eye=target, target=position).
    this._lookM.lookAt(this._lookTarget, this.position, this._up);
    this._targetQuat.setFromRotationMatrix(this._lookM);
    const k = 1 - Math.exp(-Math.max(0, turnRate) * dt);
    this.object3d.quaternion.slerp(this._targetQuat, k);
  }

  facePoint(point, turnRate, dt) {
    this._faceDir.subVectors(point, this.position);
    this.faceDirection(this._faceDir, turnRate, dt);
  }

  // true — корабль уничтожен этим попаданием.
  damage(amount = 1) {
    if (!this.alive) return false;
    const dmg = Math.max(0, Number(amount) || 0);
    this.hp -= dmg;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      if (this.system && typeof this.system.handleEnemyKilled === "function") {
        this.system.handleEnemyKilled(this);
      }
      return true;
    }
    return false;
  }

  // Убрать корабль из сцены (геометрия/материалы общие — не диспоузим).
  dispose() {
    this.alive = false;
    this.ai = null;
    if (this.object3d && this.object3d.parent) {
      this.object3d.parent.remove(this.object3d);
    }
  }
}

EnemyShip._nextId = 1;

if (typeof window !== "undefined") {
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("EnemyShip", EnemyShip);
  } else {
    window.EnemyShip = EnemyShip;
  }
}
