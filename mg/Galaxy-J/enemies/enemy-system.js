// enemies/enemy-system.js — менеджер врагов: атака эскадрильей, ИИ, лазеры, урон.
//
// API (GJ.get("EnemySystem")):
//   const es = new EnemySystem({ scene, camera, hooks })
//   hooks (все опциональны):
//     getStar()                    — текущая звезда (для count по star.danger)
//     getStarPos()                 — мировая позиция звезды (спавн роем)
//     onPlayerHit(damage, info)    — вражеский лазер попал в игрока
//     onEnemyKilled(enemy)         — враг уничтожен (взрыв, награда, счёт)
//     onAttackStart(attack) / onAttackEnd(attack, result)
//   es.startAttack(typeId, { star, count, origin, starPos, config }) → Promise<{ok, typeId, count, ...}>
//     config — настраиваемые параметры типа (maxCount, fireRange, speed,
//     spawnDistance); применяются к этой атаке, реестр не меняют.
//   es.clear({ silent })          — убрать всех врагов и лазеры (сброс/гиперпрыжок)
//   es.preloadAll()               — прогреть модели всех типов из EnemyRegistry
//   es.update(dt, { playerPos, playerRadius, time })
//   es.hitTestSegment(a, b, extra) → { enemy, killed } | null
//   es.spawnEnemyLaser({ origin, direction, speed, damage, owner, typeId, life })
//   es.enemies                    — массив живых EnemyShip
//   es.attack                     — { typeId, title, total, alive, spawned, star, startedAt } | null
//   es.count                      — число живых врагов
//
// События GJ.Bus ("enemies:*"):
//   enemies:attack-start { typeId, count, star }
//   enemies:attack-end   { typeId, total, alive, result }
//   enemies:killed       { id, typeId, credits, pos }
//   enemies:player-hit   { damage, ownerId, typeId }
//   enemies:cleared      {}
//   enemies:fire         { id, typeId }  (испускает конкретный ИИ, напр. PirateXAI)

class EnemySystem {
  constructor({ scene, camera = null, hooks = {} } = {}) {
    if (!scene) throw new Error("EnemySystem: нужна сцена");
    this.scene = scene;
    this.camera = camera;
    this.hooks = hooks || {};

    this.enemies = [];
    this.attack = null;

    this._token = 0;
    this._lasers = [];
    this._laserPool = [];
    this._laserGeo = null;
    this._laserMat = null;

    this._prevPlayerPos = new THREE.Vector3();
    this._lastPlayerPos = new THREE.Vector3();
    this._playerVelocity = new THREE.Vector3();
    this._hasPrevPlayer = false;

    this._frame = {
      playerPos: null,
      playerVelocity: this._playerVelocity,
      playerRadius: 16,
      enemies: this.enemies,
      system: this,
      time: 0,
    };

    this._segAB = new THREE.Vector3();
    this._segAP = new THREE.Vector3();
    this._segClosest = new THREE.Vector3();
    this._zAxis = new THREE.Vector3(0, 0, 1);
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._laserPrev = new THREE.Vector3();
    this._zero = new THREE.Vector3();
  }

  get count() {
    return this.enemies.length;
  }

  get laserCount() {
    return this._lasers.length;
  }

  _get(name) {
    return (window.GJ && typeof window.GJ.get === "function" && window.GJ.get(name)) || window[name] || null;
  }

  _emit(event, payload) {
    if (window.GJ && window.GJ.Bus && typeof window.GJ.Bus.emit === "function") {
      window.GJ.Bus.emit(event, payload);
    }
  }

  _callHook(name, ...args) {
    const fn = this.hooks && this.hooks[name];
    if (typeof fn !== "function") return;
    try {
      fn(...args);
    } catch (err) {
      console.error(`[EnemySystem] hook ${name}:`, err);
    }
  }

  // ---------------------------------------------------------------- загрузка
  preloadAll() {
    const reg = this._get("EnemyRegistry");
    const cache = this._get("EnemyModelCache");
    const jobs = [];
    if (reg && cache) {
      for (const def of reg.list()) {
        const path = def.model && def.model.path;
        if (path) jobs.push(cache.preload(path));
      }
    }
    return Promise.all(jobs).then(() => true);
  }

  // Пользовательские параметры атаки → копия def для кораблей и ИИ.
  _applyAttackConfig(def, cfg) {
    const eff = Object.assign({}, def);
    eff.stats = Object.assign({}, def.stats);
    eff.ai = Object.assign({}, def.ai);
    eff.spawn = Object.assign({}, def.spawn);
    const pick = (v, fallback) => {
      if (v === undefined || v === null || v === "") return fallback;
      const n = Number(v);
      return Number.isFinite(n) ? n : fallback;
    };
    if (cfg.speed !== undefined) {
      eff.stats.speed = Math.max(1, pick(cfg.speed, eff.stats.speed));
    }
    if (cfg.fireRange !== undefined) {
      eff.ai.fireRange = Math.max(1, pick(cfg.fireRange, eff.ai.fireRange));
    }
    if (cfg.spawnDistance !== undefined) {
      eff.spawn.swarmDistance = Math.max(0, pick(cfg.spawnDistance, eff.spawn.swarmDistance));
    }
    return eff;
  }

  _resolveStarPos(opts) {
    let sp = opts && opts.starPos ? opts.starPos : null;
    if (!sp && typeof this.hooks.getStarPos === "function") {
      try {
        sp = this.hooks.getStarPos();
      } catch (err) {
        console.warn("[EnemySystem] getStarPos:", err);
      }
    }
    if (!sp) {
      const pm = this._get("planetsManager");
      if (pm && typeof pm.getStarPos === "function") {
        try { sp = pm.getStarPos(); } catch (_) {}
      }
    }
    if (!sp) {
      const G = this._get("GAME");
      if (G && G.currentStarHandle && G.currentStarHandle.mesh) sp = G.currentStarHandle.mesh.position;
    }
    if (sp && typeof sp.x === "number" && typeof sp.y === "number" && typeof sp.z === "number") return sp;
    return null;
  }

  // Рой между звездой и игроком: якорь на swarmDistance от игрока в сторону
  // звезды, корабли распределяются облаком вокруг якоря.
  // null — если рой не задан/недоступна звезда (тогда старое кольцо).
  _buildSwarm(def, spawnOrigin, count, opts) {
    const swarmDistance = def.spawn.swarmDistance > 0 ? def.spawn.swarmDistance : 0;
    if (!(swarmDistance > 0)) return null;

    const starPos = this._resolveStarPos(opts);
    if (!starPos) return null;

    const toStar = new THREE.Vector3().subVectors(starPos, spawnOrigin);
    const distStar = toStar.length();
    if (distStar < 250) return null; // игрок вплотную к звезде — рой не строим

    toStar.multiplyScalar(1 / distStar); // игрок → звезда
    const towardStar = Math.min(swarmDistance, distStar * 0.75);
    const anchor = new THREE.Vector3().copy(spawnOrigin).addScaledVector(toStar, towardStar);

    // forward — от звезды к игроку (ось коридора).
    const forward = toStar.clone().multiplyScalar(-1);
    const refUp = Math.abs(forward.y) > 0.95
      ? new THREE.Vector3(0, 0, 1)
      : new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(forward, refUp).normalize();
    const up = new THREE.Vector3().crossVectors(side, forward).normalize();

    const radius = Math.min(340, Math.max(45, 38 * Math.sqrt(count) * 1.15));
    const depth = Math.min(160, radius * 0.45);

    return {
      anchor,
      forward,
      side,
      up,
      radius,
      depth,
      distance: towardStar,
      distStar,
    };
  }

  // ------------------------------------------------------------------ атака
  async startAttack(typeId, opts = {}) {
    const reg = this._get("EnemyRegistry");
    const def = reg ? reg.get(typeId) : null;
    if (!def) {
      return { ok: false, typeId: String(typeId || ""), error: "НЕИЗВЕСТНЫЙ ТИП ВРАГА" };
    }

    const star = opts.star !== undefined
      ? opts.star
      : (typeof this.hooks.getStar === "function" ? this.hooks.getStar() : null);

    const config = (opts.config && typeof opts.config === "object") ? Object.assign({}, opts.config) : {};

    let count;
    if (opts.count != null && Number.isFinite(Number(opts.count))) {
      count = Math.round(Number(opts.count));
    } else {
      count = reg.computeCount(def.id, star, config) || def.spawn.minCount;
    }
    count = Math.max(1, count);

    const origin = (opts.origin && typeof opts.origin.x === "number")
      ? opts.origin
      : (this._lastPlayerPos.lengthSq() > 0
        ? this._lastPlayerPos
        : (this.camera ? this.camera.position : this._zero));

    // Новая атака отменяет предыдущую и все незавершённые запуски.
    const token = ++this._token;
    this._disposeAll({ silent: true, endAttack: true });

    const spawnOrigin = new THREE.Vector3(origin.x, origin.y, origin.z);
    this._spawnOrigin = spawnOrigin;

    // Параметры атаки: копия def с применёнными пользовательскими значениями.
    const effDef = this._applyAttackConfig(def, config);

    const attack = {
      typeId: def.id,
      title: def.title,
      total: count,
      alive: 0,
      spawned: false,
      star: star || null,
      config,
      spawnMode: "ring",
      startedAt: (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(),
    };
    this.attack = attack;

    // Размещение: «рой» между звездой и игроком либо (фолбэк) кольцо вокруг игрока.
    const swarm = this._buildSwarm(effDef, spawnOrigin, count, opts);
    attack.spawnMode = swarm ? "swarm" : "ring";
    if (swarm) attack.spawnDistance = swarm.distance;

    const cache = this._get("EnemyModelCache");
    const Ship = this._get("EnemyShip");
    const AI = this._get("EnemyAI");
    if (!cache || !Ship || !AI) {
      this.attack = null;
      return { ok: false, typeId: def.id, error: "СИСТЕМА ВРАГОВ НЕ ЗАГРУЖЕНА" };
    }

    const instances = [];
    const ships = [];

    try {
      const jobs = [];
      for (let i = 0; i < count; i++) {
        jobs.push(cache.create(def.model.path, {
          scale: def.model.scale,
          yaw: def.model.yaw,
          pitch: def.model.pitch,
          roll: def.model.roll,
        }));
      }
      const created = await Promise.all(jobs);

      if (token !== this._token) {
        for (const inst of created) {
          if (inst && inst.object3d && inst.object3d.parent) {
            inst.object3d.parent.remove(inst.object3d);
          }
        }
        return { ok: false, cancelled: true, typeId: def.id, error: "АТАКА ОТМЕНЕНА" };
      }

      const spawn = effDef.spawn;
      for (let i = 0; i < count; i++) {
        const inst = created[i];
        if (!inst || !inst.object3d) continue;

        let px, py, pz;
        if (swarm) {
          // Спираль «золотого угла» в диске + разброс вдоль оси к игроку.
          const t = (i + 0.5) / count;
          const rr = swarm.radius * Math.sqrt(t) * (0.85 + Math.random() * 0.3);
          const ang = i * 2.399963229728653 + (Math.random() - 0.5) * 0.7;
          const cu = Math.cos(ang) * rr;
          const cv = Math.sin(ang) * rr;
          const along = (Math.random() * 2 - 1) * swarm.depth;
          px = swarm.anchor.x + swarm.side.x * cu + swarm.up.x * cv + swarm.forward.x * along;
          py = swarm.anchor.y + swarm.side.y * cu + swarm.up.y * cv + swarm.forward.y * along;
          pz = swarm.anchor.z + swarm.side.z * cu + swarm.up.z * cv + swarm.forward.z * along;
        } else {
          const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
          const dist = spawn.distanceMin + Math.random() * (spawn.distanceMax - spawn.distanceMin);
          px = spawnOrigin.x + Math.cos(angle) * dist;
          pz = spawnOrigin.z + Math.sin(angle) * dist;
          py = spawnOrigin.y + (Math.random() * 2 - 1) * spawn.ySpread;
        }

        inst.object3d.position.set(px, py, pz);

        const ship = new Ship({
          system: this,
          def: effDef,
          object3d: inst.object3d,
          modelRadius: inst.radius,
          isFallback: inst.isFallback,
        });
        ship.ai = AI.create(effDef.ai.type || effDef.id, ship, effDef, this);

        // Стартовый импульс к игроку и разворот носом на игрока.
        this._tmp.set(
          spawnOrigin.x - px,
          spawnOrigin.y - py,
          spawnOrigin.z - pz,
        );
        if (this._tmp.lengthSq() > 1e-6) {
          this._tmp.normalize();
          ship.velocity.copy(this._tmp).multiplyScalar(effDef.stats.speed * 0.5);
          ship.faceDirection(this._tmp, 1000, 1);
        }

        this.scene.add(inst.object3d);
        this.enemies.push(ship);
        ships.push(ship);
      }

      attack.alive = this.enemies.length;
      attack.spawned = true;
    } catch (err) {
      console.error("[EnemySystem] startAttack:", err);
      for (const ship of ships) this._despawnSilently(ship);
      if (token === this._token) this.attack = null;
      return { ok: false, typeId: def.id, error: "ОШИБКА ЗАПУСКА АТАКИ" };
    }

    if (this.enemies.length === 0) {
      this.attack = null;
      return { ok: false, typeId: def.id, error: "НЕ УДАЛОСЬ СОЗДАТЬ ВРАГОВ" };
    }

    this._callHook("onAttackStart", attack);
    this._emit("enemies:attack-start", {
      typeId: def.id,
      count: this.enemies.length,
      star: attack.star,
    });

    return {
      ok: true,
      typeId: def.id,
      title: def.title,
      count: this.enemies.length,
    };
  }

  clear(opts = {}) {
    const silent = opts && opts.silent !== false;
    this._token++;
    this._disposeAll({ silent, endAttack: true });
    this._emit("enemies:cleared", {});
  }

  _disposeAll({ silent = false, endAttack = false } = {}) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      this.enemies.splice(i, 1);
      if (e) {
        if (e.object3d && e.object3d.parent) e.object3d.parent.remove(e.object3d);
        e.alive = false;
        e.ai = null;
      }
    }
    this._clearLasers();
    if (this.attack) {
      this.attack.alive = 0;
      if (endAttack && !silent) this._finishAttack("cleared");
      else this.attack = null;
    }
  }

  _despawnSilently(ship) {
    const idx = this.enemies.indexOf(ship);
    if (idx >= 0) this.enemies.splice(idx, 1);
    if (ship) {
      if (ship.object3d && ship.object3d.parent) ship.object3d.parent.remove(ship.object3d);
      ship.alive = false;
      ship.ai = null;
    }
  }

  _finishAttack(result) {
    const done = this.attack;
    if (!done) return;
    this.attack = null;
    this._callHook("onAttackEnd", done, result);
    this._emit("enemies:attack-end", {
      typeId: done.typeId,
      total: done.total,
      alive: done.alive,
      result,
    });
  }

  // Вызывается из EnemyShip.damage() в момент гибели корабля.
  handleEnemyKilled(enemy) {
    const idx = this.enemies.indexOf(enemy);
    if (idx >= 0) this.enemies.splice(idx, 1);
    if (enemy && enemy.object3d && enemy.object3d.parent) {
      enemy.object3d.parent.remove(enemy.object3d);
    }
    if (!enemy) return;
    if (this.attack) this.attack.alive = this.enemies.length;

    this._callHook("onEnemyKilled", enemy);
    this._emit("enemies:killed", {
      id: enemy.id,
      typeId: enemy.typeId,
      credits: enemy.credits,
      pos: enemy.position.clone(),
    });

    if (this.attack && this.attack.spawned && this.enemies.length === 0) {
      this._finishAttack("destroyed");
    }
  }

  // ------------------------------------------------------------------- кадр
  update(dt, ctx = {}) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);

    const playerPos = ctx.playerPos || null;
    const playerRadius = Number(ctx.playerRadius) > 0 ? Number(ctx.playerRadius) : 16;
    const time = typeof ctx.time === "number" ? ctx.time : 0;

    if (playerPos) {
      if (this._hasPrevPlayer) {
        this._tmp.subVectors(playerPos, this._prevPlayerPos).multiplyScalar(1 / dt);
        const k = 1 - Math.exp(-10 * dt);
        this._playerVelocity.lerp(this._tmp, k);
      } else {
        this._playerVelocity.set(0, 0, 0);
        this._hasPrevPlayer = true;
      }
      this._prevPlayerPos.copy(playerPos);
      this._lastPlayerPos.copy(playerPos);
    }

    if (!playerPos) return;

    this._frame.playerPos = playerPos;
    this._frame.playerRadius = playerRadius;
    this._frame.time = time;

    const FAR2 = 4500 * 4500;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        this._despawnSilently(e);
        continue;
      }

      e.age += dt;
      try {
        if (e.ai) e.ai.update(dt, this._frame);
        else e.applyVelocity(dt);
      } catch (err) {
        console.error("[EnemySystem] Ошибка ИИ:", e.typeId, err);
      }

      this._separateFromPlayer(e, playerPos, playerRadius);

      if (e.position.distanceToSquared(playerPos) > FAR2) {
        this._despawnSilently(e);
      }
    }

    if (this.attack && this.attack.spawned && this.enemies.length === 0) {
      this._finishAttack("escaped");
    }

    this._updateLasers(dt, playerPos, playerRadius);
  }

  _separateFromPlayer(e, playerPos, playerRadius) {
    const minDist = e.radius + playerRadius + 2;
    this._tmp.subVectors(e.position, playerPos);
    let d = this._tmp.length();
    if (d >= minDist) return;
    if (d < 1e-4) {
      this._tmp.set(1, 0, 0);
      d = 1;
    } else {
      this._tmp.multiplyScalar(1 / d);
    }
    e.position.addScaledVector(this._tmp, minDist - d);
    const vn = e.velocity.dot(this._tmp);
    if (vn < 0) e.velocity.addScaledVector(this._tmp, -vn);
  }

  // --------------------------------------------------------------- коллизии
  _segDistToPoint(a, b, p) {
    const ab = this._segAB.subVectors(b, a);
    const ap = this._segAP.subVectors(p, a);
    const len2 = ab.lengthSq();
    if (len2 === 0) return p.distanceTo(a);
    const t = Math.max(0, Math.min(1, ap.dot(ab) / len2));
    return this._segClosest.copy(a).addScaledVector(ab, t).distanceTo(p);
  }

  // Лазер игрока: отрезок a→b. Наносит 1 урона первому (ближайшему) врагу.
  hitTestSegment(a, b, extra = 0) {
    if (!this.enemies.length) return null;
    let best = null;
    let bestDist = Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dist = this._segDistToPoint(a, b, e.position);
      if (dist <= e.radius + extra && dist < bestDist) {
        best = e;
        bestDist = dist;
      }
    }
    if (!best) return null;
    const killed = best.damage(1);
    return { enemy: best, killed: !!killed };
  }

  // ----------------------------------------------------------- лазеры врагов
  _ensureLaserAssets() {
    if (this._laserGeo) return true;
    const THREE = window.THREE;
    if (!THREE) return false;
    const geo = new THREE.CylinderGeometry(0.35, 0.35, 26, 6, 1, true);
    geo.rotateX(Math.PI / 2); // ось цилиндра → +Z (по направлению полёта)
    this._laserGeo = geo;
    this._laserMat = new THREE.MeshBasicMaterial({
      color: 0xff3b4d,
      toneMapped: false,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return true;
  }

  _acquireLaserMesh() {
    let mesh = this._laserPool.pop();
    if (!mesh) {
      mesh = new THREE.Mesh(this._laserGeo, this._laserMat);
    }
    if (!mesh.parent) this.scene.add(mesh);
    return mesh;
  }

  _releaseLaserMesh(mesh) {
    if (!mesh) return;
    if (mesh.parent) mesh.parent.remove(mesh);
    if (this._laserPool.length < 256) this._laserPool.push(mesh);
  }

  spawnEnemyLaser(def = {}) {
    if (!def.origin || !def.direction) return null;
    if (!this._ensureLaserAssets()) return null;

    const mesh = this._acquireLaserMesh();
    mesh.position.copy(def.origin);

    this._tmp.copy(def.direction);
    if (this._tmp.lengthSq() < 1e-8) this._tmp.set(0, 0, 1);
    this._tmp.normalize();

    this._quat.setFromUnitVectors(this._zAxis, this._tmp);
    mesh.quaternion.copy(this._quat);

    const speed = Number(def.speed) > 0 ? Number(def.speed) : 500;
    const rec = {
      mesh,
      velocity: new THREE.Vector3().copy(this._tmp).multiplyScalar(speed),
      life: Number(def.life) > 0 ? Number(def.life) : 3.2,
      damage: Number(def.damage) > 0 ? Number(def.damage) : 1,
      owner: def.owner || null,
      typeId: def.typeId || "",
    };
    this._lasers.push(rec);
    return rec;
  }

  _updateLasers(dt, playerPos, playerRadius) {
    const list = this._lasers;
    if (!list.length) return;
    const hitRadius = playerRadius + 2;

    for (let i = list.length - 1; i >= 0; i--) {
      const L = list[i];
      this._laserPrev.copy(L.mesh.position);
      L.mesh.position.addScaledVector(L.velocity, dt);
      L.life -= dt;

      let dead = L.life <= 0;

      if (!dead && playerPos) {
        const dist = this._segDistToPoint(this._laserPrev, L.mesh.position, playerPos);
        if (dist <= hitRadius) {
          dead = true;
          const dmg = L.damage;
          const ownerId = L.owner ? L.owner.id : 0;
          const typeId = L.typeId;
          this._callHook("onPlayerHit", dmg, {
            type: "laser",
            owner: L.owner,
            typeId,
            position: L.mesh.position.clone(),
          });
          this._emit("enemies:player-hit", { damage: dmg, ownerId, typeId });
        }
      }

      if (dead) {
        list.splice(i, 1);
        this._releaseLaserMesh(L.mesh);
      }
    }
  }

  _clearLasers() {
    for (const L of this._lasers) this._releaseLaserMesh(L.mesh);
    this._lasers.length = 0;
  }
}

if (typeof window !== "undefined") {
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("EnemySystem", EnemySystem);
  } else {
    window.EnemySystem = EnemySystem;
  }
}
