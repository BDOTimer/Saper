// ============================================================
//  FPS-контроллер + состояние игрока. WASD + мышь (pointer lock),
//  Shift — бег, Space — прыжок, гравитация. Коллизии — AABB против
//  spatial grid + аналитический heightfield. Автошаг на низкие
//  препятствия, вставание на коробки/груды, head-bob и FOV при беге.
//
//  Боевая часть: здоровье (100), урон от врагов = 20% за попадание,
//  оружие через WeaponRig — 5 слотов: 1 ружьё, 2 винтовка, 3 автомат,
//  4 пистолет, 5 нож (автоматически достаётся на пустом магазине).
//  ЛКМ — огонь, ПКМ — прицеливание, 1–5 / колесо — смена оружия.
// ============================================================
window.Player = (function () {

  function Player(o) {
    this.cfg = o.CFG;
    this.camera = o.camera;
    this.dom = o.dom;
    this.getWorld = o.getWorld;
    var c = this.cfg.player;
    this.pos = new THREE.Vector3();      // pos.y — НОГИ игрока
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.keys = {};
    this.grounded = false;
    this.coyote = 0;
    this._camY = null;         // сглаженная высота камеры (мягкий подъём по ступеням)
    this._wasGrounded = false;
    this.bobT = 0;
    this.stepAcc = 0;
    this.locked = false;
    this._q = [];
    this._q2 = [];
    this._cand = [];
    this._qb = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 };
    this._hr = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 };

    // ---------- боевое состояние ----------
    this.maxHealth = 100;
    this.health = this.maxHealth;
    this.alive = true;
    this.invulnerable = false; // особый режим (панель F5 / F6): урон не наносится
    this._regenT = 0;          // таймер регенерации здоровья (уровни «ЛЁГКИЙ» / «СРЕДНИЙ»)
    this.kills = 0;
    var wc = this.cfg.combat;
    this.slots = ['shotgun', 'rifle', 'assault', 'pistol', 'knife'];
    this.slotKeys = {
      Digit1: 'shotgun', Digit2: 'rifle', Digit3: 'assault', Digit4: 'pistol', Digit5: 'knife',
      Numpad1: 'shotgun', Numpad2: 'rifle', Numpad3: 'assault', Numpad4: 'pistol', Numpad5: 'knife'
    };
    this.weapons = {
      shotgun: new window.Firearm(wc.shotgun),
      rifle: new window.Firearm(wc.rifle),
      assault: new window.Firearm(wc.assault),
      pistol: new window.Firearm(wc.pistol),
      knife: new window.Knife(wc.knife)
    };
    this.shotgun = this.weapons.shotgun;
    this.rifle = this.weapons.rifle;
    this.assault = this.weapons.assault;
    this.pistol = this.weapons.pistol;
    this.knifeW = this.weapons.knife;
    this.mode = 'rifle';
    this.weapon = this.rifle;
    this.rig = new window.WeaponRig(this.camera);
    this.fireHeld = false;
    this.aimHeld = false;
    this.aiming = false;
    this._mdx = 0; this._mdy = 0;
    this._autoKnifeT = -1;
    this._semiLatch = false;
    this._eyeV = new THREE.Vector3();
    this._dirV = new THREE.Vector3();
    this._originV = new THREE.Vector3();
    this.combat = null;
    this.enemies = null;

    var self = this;
    document.addEventListener('keydown', function (e) {
      self.keys[e.code] = true;
      if (e.code === 'Space' && self.locked) e.preventDefault();
      if (!self.locked || !self.alive) return;
      var slot = self.slotKeys[e.code];
      if (slot) self.switchWeapon(slot);
    });
    document.addEventListener('keyup', function (e) { self.keys[e.code] = false; });
    document.addEventListener('mousemove', function (e) {
      if (!self.locked) return;
      self.yaw -= e.movementX * c.mouseSens;
      self.pitch -= e.movementY * c.mouseSens;
      self.pitch = window.Util.clamp(self.pitch, -1.53, 1.53);
      self._mdx += e.movementX;
      self._mdy += e.movementY;
    });
    document.addEventListener('mousedown', function (e) {
      if (!self.locked || !self.alive) return;
      if (e.button === 0) self.fireHeld = true;
      if (e.button === 2) self.aimHeld = true;
    });
    document.addEventListener('mouseup', function (e) {
      if (e.button === 0) self.fireHeld = false;
      if (e.button === 2) self.aimHeld = false;
    });
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('wheel', function (e) {
      if (!self.locked || !self.alive) return;
      var now = performance.now();
      if (now - (self._wheelT || 0) < 300) return;
      self._wheelT = now;
      self.cycleWeapon(e.deltaY > 0 ? 1 : -1);
    });
    document.addEventListener('pointerlockchange', function () {
      self.locked = document.pointerLockElement === self.dom;
      if (!self.locked) { self.fireHeld = false; self.aimHeld = false; }
    });
  }

  // связи с боевыми системами (заполняется после генерации мира)
  Player.prototype.bind = function (deps) {
    this.combat = deps.combat;
    this.enemies = deps.enemies;
  };

  Player.prototype.resetWeapons = function () {
    for (var i = 0; i < this.slots.length; i++) {
      var key = this.slots[i];
      var wpn = this.weapons[key];
      if (wpn.spec.ammo !== undefined) wpn.ammo = wpn.spec.ammo;
      wpn.cd = 0;
    }
    this._autoKnifeT = -1;
    this._semiLatch = true;
    this.fireHeld = false;
    this.aimHeld = false;
    this.aiming = false;
  };

  Player.prototype.reset = function () {
    var w = this.getWorld();
    var c = this.cfg.player;
    this.pos.set(this.cfg.spawn.x, w.heightAt(this.cfg.spawn.x, this.cfg.spawn.z + 2), this.cfg.spawn.z + 2);
    this.vel.set(0, 0, 0);
    this.yaw = 0; this.pitch = 0;
    this._camY = this.pos.y;
    this._wasGrounded = false;
    this.camera.position.set(this.pos.x, this.pos.y + c.eyeHeight, this.pos.z);
    // полное боевое восстановление
    this.health = this.maxHealth;
    this.alive = true;
    this._regenT = 0;
    this.kills = 0;
    this.resetWeapons();
    this.switchWeapon('rifle', true);
    window.HUD.setHealth(this.health, this.maxHealth);
    window.HUD.setStats(this.kills, this.enemies ? this.enemies.aliveCount() : 0);
  };

  // возрождение после смерти: полное восстановление, счёт убийств сохраняется
  Player.prototype.respawn = function () {
    var w = this.getWorld();
    var c = this.cfg.player;
    this.pos.set(this.cfg.spawn.x, w.heightAt(this.cfg.spawn.x, this.cfg.spawn.z + 2), this.cfg.spawn.z + 2);
    this.vel.set(0, 0, 0);
    this.yaw = 0; this.pitch = 0;
    this.health = this.maxHealth;
    this.alive = true;
    this._regenT = 0;
    this._camY = this.pos.y;
    this._wasGrounded = false;
    this.resetWeapons();
    this.switchWeapon('rifle', true);
    this.camera.position.set(this.pos.x, this.pos.y + c.eyeHeight, this.pos.z);
    window.HUD.setHealth(this.health, this.maxHealth);
    window.HUD.setStats(this.kills, this.enemies ? this.enemies.aliveCount() : 0);
  };

  Player.prototype.box = function () {
    var c = this.cfg.player;
    return {
      x0: this.pos.x - c.radius, x1: this.pos.x + c.radius,
      y0: this.pos.y, y1: this.pos.y + c.height,
      z0: this.pos.z - c.radius, z1: this.pos.z + c.radius
    };
  };

  Player.prototype.moveAxis = function (axisIdx, d) {
    if (!d) return;
    var w = this.getWorld();
    var c = this.cfg.player;
    var px0 = this.pos.x, pz0 = this.pos.z;
    if (axisIdx === 0) this.pos.x += d; else this.pos.z += d;
    var b = this.box();
    this._q.length = 0;
    var out = w.grid.query(b, this._q);
    var feet = this.pos.y, head = this.pos.y + c.height;
    for (var i = 0; i < out.length; i++) {
      var bb = out[i].box;
      if (!window.GridLib.overlap(b, bb)) continue;
      // ступени/низкие препятствия игнорируем, сверху висящие — тоже
      if (bb.y1 <= feet + c.stepHeight + 0.02) continue;
      if (bb.y0 >= head - 0.02) continue;
      // бокс уже перекрывал игрока до сдвига по этой оси — не телепортируем
      // его на противоположную грань (например, плита над головой)
      if (axisIdx === 0) { if (bb.x0 < px0 + c.radius && bb.x1 > px0 - c.radius) continue; }
      else { if (bb.z0 < pz0 + c.radius && bb.z1 > pz0 - c.radius) continue; }
      if (axisIdx === 0) {
        if (d > 0) this.pos.x = bb.x0 - c.radius - 0.001;
        else this.pos.x = bb.x1 + c.radius + 0.001;
        this.vel.x = 0;
      } else {
        if (d > 0) this.pos.z = bb.z0 - c.radius - 0.001;
        else this.pos.z = bb.z1 + c.radius + 0.001;
        this.vel.z = 0;
      }
      b.x0 = this.pos.x - c.radius; b.x1 = this.pos.x + c.radius;
      b.z0 = this.pos.z - c.radius; b.z1 = this.pos.z + c.radius;
    }
  };

  // есть ли над уровнем top свободное место под рост игрока (низкие коробки
  // в пределах шага потолком не считаются)
  Player.prototype.headroom = function (w, top) {
    var c = this.cfg.player;
    var r = c.radius - 0.01;
    var q = this._hr;
    q.x0 = this.pos.x - r; q.x1 = this.pos.x + r;
    q.z0 = this.pos.z - r; q.z1 = this.pos.z + r;
    q.y0 = top + 0.05; q.y1 = top + c.height - 0.02;
    this._q2.length = 0;
    var out = w.grid.query(q, this._q2);
    for (var i = 0; i < out.length; i++) {
      var bb = out[i].box;
      if (!window.GridLib.overlap(q, bb)) continue;
      if (bb.y1 <= top + c.stepHeight + 0.02) continue;
      return false;
    }
    return true;
  };

  Player.prototype.moveY = function (dy, dt) {
    var w = this.getWorld();
    var c = this.cfg.player;
    var prevFeet = this.pos.y;
    this.pos.y += dy;

    // земля: рельеф + верхушки коробок в пределах шага; из кандидатов берём
    // самую высокую, над которой хватает места голове
    var ground = w.heightAt(this.pos.x, this.pos.z);
    var qb = this._qb;
    qb.x0 = this.pos.x - c.radius - 0.1; qb.x1 = this.pos.x + c.radius + 0.1;
    qb.z0 = this.pos.z - c.radius - 0.1; qb.z1 = this.pos.z + c.radius + 0.1;
    qb.y0 = this.pos.y - 1.2; qb.y1 = prevFeet + c.stepHeight + 0.05;
    this._q.length = 0;
    var out = w.grid.query(qb, this._q);
    var cand = this._cand;
    cand.length = 0;
    for (var i = 0; i < out.length; i++) {
      var bb = out[i].box;
      if (!window.GridLib.overlapXZ(qb, bb)) continue;
      if (bb.y1 <= prevFeet + c.stepHeight + 0.02 && bb.y1 > ground) cand.push(bb.y1);
    }
    if (cand.length > 1) cand.sort(function (a, b) { return b - a; });
    for (var ci = 0; ci < cand.length; ci++) {
      if (this.headroom(w, cand[ci])) { ground = cand[ci]; break; }
    }

    if (this.pos.y <= ground + 0.001) {
      if (this.vel.y < 0) this.vel.y = 0;
      if (!this.grounded && dy < -4 && window.AudioSys) window.AudioSys.land();
      this.pos.y = ground;
      this.grounded = true;
      this.coyote = 0.12;
    } else {
      this.grounded = false;
      this.coyote = Math.max(0, this.coyote - dt);
    }

    // потолок
    if (this.vel.y > 0) {
      var head = this.pos.y + c.height;
      for (var k = 0; k < out.length; k++) {
        var b2 = out[k].box;
        if (!window.GridLib.overlapXZ(qb, b2)) continue;
        if (b2.y0 >= prevFeet + c.height - 0.05 && b2.y0 <= head) {
          this.pos.y = b2.y0 - c.height - 0.001;
          this.vel.y = 0;
          break;
        }
      }
    }
  };

  // ---------------- оружие ----------------

  Player.prototype.switchWeapon = function (mode, silent) {
    var w = this.weapons[mode];
    if (!w) return;
    if (mode !== 'knife' && w.ammo <= 0 && !silent) {
      if (window.AudioSys && window.AudioSys.empty) window.AudioSys.empty();
      window.HUD.toast(w.spec.name + ': патроны закончились');
      return;
    }
    this.mode = mode;
    this.weapon = w;
    this._autoKnifeT = -1;
    this._semiLatch = true;
    this.rig.setMode(mode);
    window.HUD.setWeapon(w.spec.name);
    window.HUD.setAmmo(mode === 'knife' ? null : w.ammo);
    if (!silent) window.AudioSys.swap();
  };

  Player.prototype.cycleWeapon = function (dir) {
    var n = this.slots.length;
    var idx = this.slots.indexOf(this.mode);
    for (var step = 1; step <= n; step++) {
      var key = this.slots[(idx + (dir >= 0 ? step : n - step)) % n];
      if (key === 'knife' || this.weapons[key].ammo > 0) {
        if (key !== this.mode) this.switchWeapon(key);
        return;
      }
    }
  };

  // подбор патронов: пополняет магазины всего огнестрела
  Player.prototype.addAmmo = function (n) {
    var added = 0;
    for (var i = 0; i < this.slots.length; i++) {
      var key = this.slots[i];
      if (key === 'knife') continue;
      var w = this.weapons[key];
      var before = w.ammo;
      w.addAmmo(n);
      added += w.ammo - before;
    }
    if (this.mode !== 'knife') window.HUD.setAmmo(this.weapon.ammo);
    return added;
  };

  Player.prototype.addRecoil = function (power) {
    var p = (power === undefined ? 1 : power) * (this.aiming ? 0.72 : 1);
    this.pitch += 0.011 * p + (Math.random() - 0.5) * 0.002 * p;
    this.pitch = window.Util.clamp(this.pitch, -1.53, 1.53);
    this.yaw += (Math.random() - 0.5) * 0.004 * p;
    this.rig.kickAdd(0.62 * p);
  };

  Player.prototype.onAmmoEmpty = function () {
    window.HUD.toast('Магазин пуст — нож!');
    this._autoKnifeT = 0.35;
  };

  Player.prototype.eyePoint = function (out) {
    return out.set(this.pos.x, this.pos.y + this.cfg.player.eyeHeight, this.pos.z);
  };

  // Горизонтальные дистанции от камеры до стены/пропса/склона (лучи по yaw
  // на высоте глаз и чуть ниже) — для анти-клиппинга вьюмодели оружия:
  //   fwd — впереди (лучи 0° и 22°), lat — сбоку справа (лучи 65° и 90°,
  //   поперечная координата точки попадания = dist·sinα).
  Player.prototype.weaponClearance = function () {
    var c = this.combat;
    if (!c || !c.raycastWorld) return { fwd: 99, lat: 99 };
    var cam = this.camera;
    var yaw = cam.rotation.y;
    var sy = Math.sin(yaw), cy = Math.cos(yaw);
    var fx = -sy, fz = -cy;       // вперёд по yaw
    var rx = cy, rz = -sy;        // вправо по yaw
    var o = this._eyeV, d = this._dirV;
    var oy = cam.position.y;
    var bestF = 1.6, bestL = 99;
    var angles = [0, 22, 65, 90];
    for (var hi = 0; hi < 2; hi++) {
      o.set(cam.position.x, oy - hi * 0.3, cam.position.z);
      for (var i = 0; i < angles.length; i++) {
        var deg = angles[i];
        var a = deg * Math.PI / 180;
        var ca = Math.cos(a), sa = Math.sin(a);
        var lx = fx * ca + rx * sa, lz = fz * ca + rz * sa;
        var L = Math.hypot(lx, lz) || 1;
        d.set(lx / L, 0, lz / L);
        var lateral = deg >= 65;
        var md = lateral ? 0.9 : bestF;
        var hit = c.raycastWorld(o, d, md);
        if (!hit || hit.dist >= md) continue;
        if (lateral) {
          var lat = hit.dist * sa;
          if (lat < bestL) bestL = lat;
        } else if (hit.dist < bestF) {
          bestF = hit.dist;
        }
      }
    }
    return { fwd: bestF, lat: bestL };
  };

  // ---------------- здоровье ----------------

  Player.prototype.takeDamage = function (percent, fromPos) {
    if (!this.alive) return;
    if (this.invulnerable) return; // особый режим «неуязвимость» (панель F5 / F6)
    this.health -= this.maxHealth * (percent / 100);
    window.AudioSys.hurt(this.health, this.maxHealth);
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.fireHeld = false;
      this.aimHeld = false;
      window.HUD.setHealth(0, this.maxHealth);
      window.HUD.showDeath(this);
      if (document.exitPointerLock) document.exitPointerLock();
      window.AudioSys.playerDown();
    } else {
      window.HUD.setHealth(this.health, this.maxHealth);
      if (fromPos) {
        // направление на стрелка для индикатора урона
        var ang = Math.atan2(fromPos.x - this.pos.x, fromPos.z - this.pos.z);
        window.HUD.damageFlash((ang - this.yaw) * 180 / Math.PI);
      }
    }
  };

  Player.prototype.heal = function (n) {
    if (!this.alive) return;
    this.health = Math.min(this.maxHealth, this.health + n);
    window.HUD.setHealth(this.health, this.maxHealth);
  };

  // Регенерация здоровья по сложности (CFG.difficulty.levels[*].regenEvery /
  // regenMaxPct): «ЛЁГКИЙ» — +1 HP каждые 3 с, «СРЕДНИЙ» — +1 HP каждые 6 с,
  // но не выше 70% maxHealth. На остальных уровнях regenEvery не задан —
  // регенерации нет. Таймер идёт, пока здоровье ниже потолка; на потолке
  // сбрасывается.
  Player.prototype.regenUpdate = function (dt) {
    var lv = window.Difficulty.level();
    var every = lv.regenEvery || 0;
    if (every <= 0 || !this.alive) return;
    var cap = this.maxHealth * (lv.regenMaxPct === undefined ? 1 : lv.regenMaxPct);
    if (this.health >= cap) { this._regenT = 0; return; }
    this._regenT += dt;
    while (this._regenT >= every) {
      this._regenT -= every;
      if (this.health >= cap) break;
      this.health = Math.min(cap, this.health + 1);
      window.HUD.setHealth(this.health, this.maxHealth);
    }
  };

  // ---------------- главный апдейт ----------------

  Player.prototype.update = function (dt) {
    var w = this.getWorld();
    if (!w) return;
    var c = this.cfg.player;
    var k = this.keys;

    // ---------- движение (только живой и в pointer lock) ----------
    var f = 0, s = 0;
    if (this.locked && this.alive) {
      if (k.KeyW) f += 1;
      if (k.KeyS) f -= 1;
      if (k.KeyD) s += 1;
      if (k.KeyA) s -= 1;
    }
    var run = this.locked && this.alive && (k.ShiftLeft || k.ShiftRight) && f > 0;
    var spd = run ? c.runSpeed : c.walkSpeed;

    var sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    var vx = (-sin) * f + cos * s;
    var vz = (-cos) * f + (-sin) * s;
    var len = Math.hypot(vx, vz);
    if (len > 1) { vx /= len; vz /= len; }

    var ak = this.grounded ? 12 : 2.2;
    var a = 1 - Math.exp(-ak * dt);
    this.vel.x += (vx * spd - this.vel.x) * a;
    this.vel.z += (vz * spd - this.vel.z) * a;

    if (this.locked && this.alive && k.Space && (this.grounded || this.coyote > 0)) {
      this.vel.y = c.jumpVel;
      this.grounded = false;
      this.coyote = 0;
    }
    this.vel.y -= c.gravity * dt;
    if (this.vel.y < -30) this.vel.y = -30;

    this.moveAxis(0, this.vel.x * dt);
    this.moveAxis(2, this.vel.z * dt);
    this.moveY(this.vel.y * dt, dt);

    // сглаживание камеры по вертикали: автошаг/ступени лестниц не дёргают вид
    if (this._camY === null) this._camY = this.pos.y;
    if (this.grounded && this._wasGrounded && Math.abs(this.pos.y - this._camY) < 0.7) {
      this._camY += (this.pos.y - this._camY) * Math.min(1, dt * 14);
    } else {
      this._camY = this.pos.y;
    }
    this._wasGrounded = this.grounded;

    // ---------- head-bob + шаги ----------
    var hs = Math.hypot(this.vel.x, this.vel.z);
    var bob = 0;
    if (this.grounded && hs > 0.5) {
      this.stepAcc += hs * dt;
      if (this.stepAcc > 2.3) { this.stepAcc = 0; if (window.AudioSys) window.AudioSys.step(run); }
      this.bobT += dt * (6 + hs * 1.6);
      bob = Math.sin(this.bobT * 2.2) * 0.032 * Math.min(1, hs / c.runSpeed);
    } else {
      this.bobT += dt * 1.4;
      bob = Math.sin(this.bobT * 2.2) * 0.004;
    }

    this.camera.position.set(this.pos.x, this._camY + c.eyeHeight + bob, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    // ---------- боевой блок ----------
    this.aiming = this.aimHeld && this.alive && this.mode !== 'knife' && this.weapon.ammo > 0;
    var fovT = this.aiming ? (this.weapon.spec.aimFov || 56) : (run ? c.runFov : c.fov);
    this.camera.fov += (fovT - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();

    if (this.alive && this.combat) {
      // матрицы камеры актуальны для вьюмодели и дула
      this.camera.updateMatrixWorld(true);
      this.rig.update(dt, {
        move01: Math.min(1, hs / c.runSpeed),
        aiming: this.aiming,
        mdx: this._mdx, mdy: this._mdy,
        clear: this.weaponClearance()
      });
      this._mdx = 0; this._mdy = 0;

      for (var wi = 0; wi < this.slots.length; wi++) {
        this.weapons[this.slots[wi]].update(dt);
      }

      // авто-переключение на нож после пустого магазина
      if (this._autoKnifeT > 0) {
        this._autoKnifeT -= dt;
        if (this._autoKnifeT <= 0) this.switchWeapon('knife');
      }

      if (!this.fireHeld) this._semiLatch = false;

      // стрельба
      if (this.fireHeld && this.locked) {
        var isKnife = this.mode === 'knife';
        var wantFire = isKnife || this.weapon.spec.auto !== false || !this._semiLatch;
        if (wantFire) {
          if (!isKnife && this.weapon.ammo <= 0) {
            this.weapon.cd = 0.3;
            this._semiLatch = true;
            if (window.AudioSys && window.AudioSys.empty) window.AudioSys.empty();
            this.onAmmoEmpty();
            this.fireHeld = false;
          } else {
            this._dirV.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
            this._originV.setFromMatrixPosition(this.camera.matrixWorld);
            var moveSpread = this.weapon.spec.moveSpreadDeg !== undefined ? this.weapon.spec.moveSpreadDeg : 1.2;
            this.weapon.tryFire({
              origin: this._originV, dir: this._dirV,
              aiming: this.aiming,
              movePenalty: Math.min(2.4, hs / c.walkSpeed * moveSpread),
              combat: this.combat, player: this,
              rig: this.rig, hud: window.HUD,
              enemies: this.enemies
            });
            this._semiLatch = true;
          }
        }
      }
    }

    // регенерация здоровья на «ЛЁГКОМ» / «СРЕДНЕМ» уровне — только в игре
    if (this.alive && this.locked) this.regenUpdate(dt);
  };

  return Player;
})();
