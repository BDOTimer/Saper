// enemies/enemy-ai.js — базовый класс ИИ врага и фабрика по типу.
//
// Конкретный ИИ наследуется от EnemyAI и переопределяет update(dt, frame):
//   frame = {
//     playerPos,        // THREE.Vector3 — мировая позиция корабля игрока
//     playerVelocity,   // THREE.Vector3 — сглаженная скорость игрока
//     playerRadius,     // число — радиус корабля игрока
//     enemies,          // EnemyShip[] — все живые враги (для разделения)
//     system,           // EnemySystem — спавн лазеров, события
//     time,             // время кадра
//   }
// Сам EnemyShip.update не вызывается: ИИ обязан двигать корабль
// (ship.steer + ship.applyVelocity) и при необходимости стрелять
// (system.spawnEnemyLaser).
//
// API (GJ.get("EnemyAI")):
//   EnemyAI.register(type, ctor)
//   EnemyAI.create(type, ship, def, system) → экземпляр ИИ
//   EnemyAI.has(type) / EnemyAI.list()

class EnemyAI {
  constructor(ship, def, system) {
    this.ship = ship;
    this.def = def;
    this.system = system;
    this.params = (def && def.ai) || {};
    this.age = 0;
    this._baseDir = new THREE.Vector3();
    this._baseVel = new THREE.Vector3();
  }

  // Базовая реализация (запасной вариант для простых типов врагов):
  // летит на игрока и разворачивает нос к нему.
  update(dt, frame) {
    this.age += dt;
    const ship = this.ship;
    const stats = this.def.stats;
    const speed = Math.max(1, stats.speed);
    const dir = this._baseDir.subVectors(frame.playerPos, ship.position);
    if (dir.lengthSq() > 1e-6) {
      dir.normalize();
      this._baseVel.copy(dir).multiplyScalar(speed);
      ship.steer(this._baseVel, speed * 2.4, dt);
      ship.facePoint(frame.playerPos, 2.5, dt);
    }
    ship.applyVelocity(dt);
  }

  static register(type, ctor) {
    if (!type || typeof ctor !== "function") {
      throw new Error("EnemyAI.register: нужны type и конструктор");
    }
    EnemyAI._types.set(String(type), ctor);
  }

  static has(type) {
    return EnemyAI._types.has(String(type));
  }

  static create(type, ship, def, system) {
    const key = String(type);
    const ctor = EnemyAI._types.get(key);
    if (!ctor) throw new Error(`EnemyAI.create: ИИ "${key}" не зарегистрирован`);
    return new ctor(ship, def, system);
  }

  static list() {
    return Array.from(EnemyAI._types.keys());
  }
}

EnemyAI._types = new Map();

if (typeof window !== "undefined") {
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("EnemyAI", EnemyAI);
  } else {
    window.EnemyAI = EnemyAI;
  }
}
