// enemies/types/pirates-x.js — враг «ПИРАТЫ-X».
//
// Модель: ./glb-models/ss-3.glb (нос модели смотрит в локальный +Z).
// Поведение:
//   • держит орбиту вокруг корабля игрока на своей дистанции (340–560 м);
//   • избегает прямого столкновения: прогнозирует точку сближения с учётом
//     скорости игрока, уходит в сторону/назад, а при опасной дистанции
//     переходит в режим жёсткого ухода (escape) и разворачивается по курсу;
//   • стреляет красными лазерами с опережением по скорости игрока и разбросом;
//   • разделяется с соседями по эскадрилье.

const PirateXBase = (window.GJ && window.GJ.get("EnemyAI")) || window.EnemyAI;

function pxNum(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function pxClamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

class PirateXAI extends PirateXBase {
  constructor(ship, def, system) {
    super(ship, def, system);
    const p = this.params;

    const minD = pxNum(p.preferredDistanceMin, 340);
    const maxD = Math.max(minD, pxNum(p.preferredDistanceMax, 560));
    this.preferredDistance = minD + Math.random() * (maxD - minD);
    this.orbitDir = Math.random() < 0.5 ? -1 : 1;
    this.fireCooldown = 0.6 + Math.random() * 1.4;

    this._toPlayer = new THREE.Vector3();
    this._tangent = new THREE.Vector3();
    this._desired = new THREE.Vector3();
    this._sep = new THREE.Vector3();
    this._relPos = new THREE.Vector3();
    this._relVel = new THREE.Vector3();
    this._closest = new THREE.Vector3();
    this._avoid = new THREE.Vector3();
    this._muzzle = new THREE.Vector3();
    this._aim = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._perp = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._zero = new THREE.Vector3();
    this._upv = new THREE.Vector3(0, 1, 0);
  }

  update(dt, frame) {
    this.age += dt;

    const ship = this.ship;
    const p = this.params;
    const stats = this.def.stats;
    const playerPos = frame.playerPos;
    const playerVel = frame.playerVelocity || this._zero;
    const playerRadius = frame.playerRadius || 16;

    // Направление на игрока и дистанция.
    const toPlayer = this._toPlayer.subVectors(playerPos, ship.position);
    const dist = toPlayer.length();
    if (dist > 1e-4) toPlayer.multiplyScalar(1 / dist);
    else toPlayer.set(0, 0, 1);

    // Тангенс орбиты: up × radial, знак — своё направление облёта.
    const tangent = this._tangent.crossVectors(this._upv, toPlayer);
    if (tangent.lengthSq() < 1e-4) {
      tangent.copy(this._perp.set(0, 0, 1).cross(toPlayer));
      if (tangent.lengthSq() < 1e-4) tangent.set(0, 1, 0);
    }
    tangent.normalize().multiplyScalar(this.orbitDir);

    // Радиальная коррекция к предпочитаемой дистанции.
    const radialErr = dist - this.preferredDistance;
    const radialGainDist = Math.max(1, pxNum(p.radialGainDistance, 90));
    const radialWeight = pxClamp(radialErr / radialGainDist, -2.2, 2.2);

    // Разделение с соседями по эскадрилье.
    const sep = this._sep.set(0, 0, 0);
    for (const other of frame.enemies) {
      if (other === ship || !other.alive) continue;
      const otherRadius = other.radius || ship.radius;
      const limit = (ship.radius + otherRadius) * 1.5 + 30;
      this._perp.subVectors(ship.position, other.position);
      const d2 = this._perp.lengthSq();
      if (d2 < 1e-6 || d2 >= limit * limit) continue;
      const d = Math.sqrt(d2);
      sep.addScaledVector(this._perp.multiplyScalar(1 / d), ((limit - d) / limit) * 1.5);
    }

    // Прогноз сближения с игроком (относительное движение).
    const avoidDistance = Math.max(1, pxNum(p.avoidDistance, 190));
    const safeDistance = Math.max(1, pxNum(p.safeDistance, 100));
    const avoidWeightBase = pxNum(p.avoidWeight, 2.6);

    const relPos = this._relPos.subVectors(ship.position, playerPos); // игрок → враг
    const relVel = this._relVel.subVectors(ship.velocity, playerVel);
    const rv2 = relVel.lengthSq();
    let tClose = 0;
    if (rv2 > 1e-4) {
      tClose = pxClamp(-relPos.dot(relVel) / rv2, 0, 3.0);
    }
    const closest = this._closest.copy(relPos).addScaledVector(relVel, tClose);
    const dClose = closest.length();
    const closing = relPos.dot(relVel) < 0;

    let avoidWeight = 0;
    const avoid = this._avoid.set(0, 0, 0);
    if (closing && dClose < avoidDistance) {
      if (dClose > 1e-3) {
        avoid.copy(closest).multiplyScalar(1 / dClose);
      } else {
        avoid.copy(relPos);
        if (avoid.lengthSq() > 1e-6) avoid.normalize();
        else avoid.copy(toPlayer).multiplyScalar(-1);
      }
      // «В лоб» — сильнее примешиваем уход в сторону орбиты.
      const headOn = dClose < ship.radius + playerRadius + 12;
      avoid.addScaledVector(tangent, headOn ? 0.9 : 0.25);
      if (avoid.lengthSq() > 1e-6) avoid.normalize();
      avoidWeight = ((avoidDistance - dClose) / avoidDistance) * avoidWeightBase;
    }

    // Скоростной режим: stats.speed — максимальная скорость корабля.
    const maxSpeed = Math.max(1, stats.speed);
    const cruiseSpeed = maxSpeed;
    const escapeSpeed = maxSpeed;

    const hardEscape = dist < safeDistance
      || (closing && dClose < ship.radius + playerRadius + 14 && tClose < 1.4);

    // Желаемая скорость.
    const desired = this._desired;
    if (hardEscape) {
      desired.copy(relPos);
      if (desired.lengthSq() > 1e-6) desired.normalize();
      else desired.copy(toPlayer).multiplyScalar(-1);
      desired.addScaledVector(tangent, 0.7);
      if (desired.lengthSq() < 1e-6) desired.set(1, 0, 0);
      desired.normalize().multiplyScalar(escapeSpeed);
    } else {
      desired.set(0, 0, 0);
      desired.addScaledVector(toPlayer, radialWeight);
      desired.addScaledVector(tangent, 1.0);
      if (avoidWeight > 0) desired.addScaledVector(avoid, avoidWeight);
      desired.add(sep);
      if (desired.lengthSq() < 1e-6) desired.copy(tangent);
      desired.normalize().multiplyScalar(cruiseSpeed);
    }

    const accel = Math.max(maxSpeed * 2.4, desired.length() * 2.4, pxNum(p.accel, 0));
    ship.steer(desired, accel, dt);
    ship.applyVelocity(dt);

    // Ориентация: в уходе — по курсу, в бою — носом на игрока.
    const turnRate = pxNum(p.turnRate, 3.4);
    const fireRange = pxNum(p.fireRange, 1500);
    if (hardEscape) {
      const v = this._dir.copy(ship.velocity);
      if (v.lengthSq() > 1e-6) ship.faceDirection(v.normalize(), turnRate, dt);
      else ship.faceDirection(tangent, turnRate, dt);
    } else if (dist <= fireRange + 300) {
      ship.faceDirection(toPlayer, turnRate, dt);
    } else {
      const v = this._dir.copy(ship.velocity);
      if (v.lengthSq() > 1e-6) ship.faceDirection(v.normalize(), turnRate, dt);
    }

    // Огонь по игроку с опережением и разбросом.
    this.fireCooldown -= dt;
    if (this.fireCooldown <= 0 && !hardEscape && dist <= fireRange && dist > 40) {
      const forward = ship.getForward(this._forward);
      const aimDot = pxNum(p.aimDot, 0.72);
      if (forward.dot(toPlayer) >= aimDot) {
        this._fire(toPlayer, dist, playerVel);
        const iMin = Math.max(0.2, pxNum(p.fireIntervalMin, 2.4));
        const iMax = Math.max(iMin, pxNum(p.fireIntervalMax, 4.2));
        this.fireCooldown = iMin + Math.random() * (iMax - iMin);
      } else {
        this.fireCooldown = 0.12; // ждём, пока довернёт нос
      }
    }
  }

  _fire(toPlayer, dist, playerVel) {
    const p = this.params;
    const ship = this.ship;
    const system = this.system;

    const laserSpeed = Math.max(1, pxNum(p.laserSpeed, 620));
    const leadFactor = pxNum(p.leadFactor, 0.65);
    const spread = Math.max(0, pxNum(p.aimSpread, 0.035));

    const leadTime = (dist / laserSpeed) * leadFactor;
    const aim = this._aim
      .copy(ship.position)
      .addScaledVector(toPlayer, dist)
      .addScaledVector(playerVel, leadTime);

    const forward = ship.getForward(this._forward);
    const muzzle = this._muzzle
      .copy(ship.position)
      .addScaledVector(forward, ship.radius * 0.9);

    const dir = this._dir.subVectors(aim, muzzle);
    if (dir.lengthSq() < 1e-6) dir.copy(toPlayer);
    dir.normalize();

    if (spread > 0) {
      const right = this._right.crossVectors(dir, this._upv);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      else right.normalize();
      const up = this._perp.crossVectors(right, dir).normalize();
      const sr = (Math.random() * 2 - 1) * spread;
      const su = (Math.random() * 2 - 1) * spread;
      dir.addScaledVector(right, sr).addScaledVector(up, su).normalize();
    }

    system.spawnEnemyLaser({
      origin: muzzle,
      direction: dir,
      speed: laserSpeed,
      damage: Math.max(0, pxNum(p.damage, 4)),
      owner: ship,
      typeId: this.def.id,
    });

    if (window.GJ && window.GJ.Bus && typeof window.GJ.Bus.emit === "function") {
      window.GJ.Bus.emit("enemies:fire", { id: ship.id, typeId: this.def.id });
    }
  }
}

(function registerPiratesX() {
  const AI = (window.GJ && window.GJ.get("EnemyAI")) || window.EnemyAI;
  const Registry = (window.GJ && window.GJ.get("EnemyRegistry")) || window.EnemyRegistry;

  if (AI && typeof AI.register === "function") {
    AI.register("pirates-x", PirateXAI);
  }

  if (Registry && typeof Registry.define === "function") {
    Registry.define({
      id: "pirates-x",
      title: "ПИРАТЫ-X",
      desc: "ПИРАТСКИЙ РЕЙДЕР · УХОД ОТ ТАРАНА · ЛАЗЕРНЫЙ ОГОНЬ",
      model: {
        path: "./glb-models/ss-3.glb",
        scale: 14,
      },
      stats: {
        hp: 3,
        speed: 64,
        radius: 17,
        credits: 10,
        score: 10,
      },
      spawn: {
        minCount: 3,
        maxCount: 30,
        distanceMin: 650,
        distanceMax: 1100,
        ySpread: 280,
        swarmDistance: 900,
      },
      config: [
        {
          key: "maxCount",
          label: "МАКС. КОРАБЛЕЙ",
          hint: "Верхний предел размера эскадрильи (учитывается вместе с опасностью системы)",
          min: 1,
          max: 99,
          step: 1,
          value: 30,
        },
        {
          key: "fireRange",
          label: "ДИСТ. АТАКИ",
          hint: "С какой дистанции пираты открывают лазерный огонь",
          unit: "м",
          min: 100,
          max: 5000,
          step: 50,
          value: 1500,
        },
        {
          key: "speed",
          label: "МАКС. СКОРОСТЬ",
          hint: "Предельная скорость кораблей пиратов",
          unit: "м/с",
          min: 5,
          max: 600,
          step: 5,
          value: 64,
        },
        {
          key: "spawnDistance",
          label: "ДИСТ. СПАВНА",
          hint: "Рой появляется между звездой и кораблём игрока на этой дистанции от игрока",
          unit: "м",
          min: 100,
          max: 5000,
          step: 50,
          value: 900,
        },
      ],
      ai: {
        type: "pirates-x",
        preferredDistanceMin: 340,
        preferredDistanceMax: 560,
        radialGainDistance: 90,
        avoidDistance: 190,
        safeDistance: 100,
        avoidWeight: 2.6,
        fireRange: 1500,
        fireIntervalMin: 3.0,
        fireIntervalMax: 5.2,
        laserSpeed: 620,
        damage: 3,
        aimSpread: 0.05,
        aimDot: 0.72,
        leadFactor: 0.65,
        turnRate: 3.4,
      },
    });
  }

  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("PirateXAI", PirateXAI);
  } else {
    window.PirateXAI = PirateXAI;
  }
})();
