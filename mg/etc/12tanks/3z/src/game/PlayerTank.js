// ===== Танк игрока: аркадное управление, башня, стрельба, щит, бонусы =====
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { clamp, damp, DEG2RAD, rotateTowards } from '../utils.js';
import { buildTankMeshes } from './TankParts.js';

export class PlayerTank {
  constructor(game) {
    this.game = game;
    this.kind = 'player';
    this.radius = CONFIG.player.radius;

    const parts = buildTankMeshes({ hull: 0x2e8f8a, track: 0x3a3a3a, accent: 0xf2c14e, turret: 0x24736e, barrel: 0x50565c });
    this.group = parts.group;
    this.turretGroup = parts.turretGroup;
    this.barrelGroup = parts.barrelGroup;
    this.muzzle = parts.muzzle;
    this.wheels = parts.wheels;
    game.scene.add(this.group);

    // Визуальный щит
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.0, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0x5fa8ff, transparent: true, opacity: 0.22, roughness: 0.2, emissive: 0x2a5fd0, emissiveIntensity: 0.4 })
    );
    this.shieldMesh.position.y = 1.1;
    this.shieldMesh.visible = false;
    this.group.add(this.shieldMesh);

    this.trackTimer = 0;
    this.recoil = 0;
    this._muzzleWorld = new THREE.Vector3(); // буфер для мировой позиции дула
    this.upgrades = { damage: 1, reload: 1, maxhp: 0, shield: 0, speed: 1, splash: 1, turret: 1 };
    this.buffs = { rapidfire: 0, heavyshell: 0, nitro: 0 };
    this.reset();
  }

  reset() {
    this.pos = new THREE.Vector3(0, 0, 8);
    this.yaw = Math.PI;              // смотрит в сторону -Z (к «дальнему» краю)
    this.speed = 0;
    this.turretYaw = Math.PI;
    this.gunPitch = 18 * DEG2RAD;
    this.maxHp = CONFIG.player.maxHp + this.upgrades.maxhp;
    this.hp = this.maxHp;
    this.maxShield = CONFIG.player.maxShield + this.upgrades.shield * 15;
    this.shield = this.maxShield;
    this.shieldRegenTimer = 0;
    this.reloadTimer = 0;
    this.alive = true;
    this.recoil = 0;
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    this.shieldMesh.visible = false;
    for (const k in this.buffs) this.buffs[k] = 0;
  }

  get reloadTime() {
    let t = CONFIG.player.reload * this.upgrades.reload;
    if (this.buffs.rapidfire > 0) t *= 0.55;
    return t;
  }

  get damage() {
    let d = CONFIG.player.damage * this.upgrades.damage;
    if (this.buffs.heavyshell > 0) d *= 1.5;
    return d;
  }

  get splashRadius() {
    let r = CONFIG.player.splashRadius * this.upgrades.splash;
    if (this.buffs.heavyshell > 0) r *= 1.45;
    return r;
  }

  get maxSpeed() {
    let s = CONFIG.player.maxSpeed * this.upgrades.speed;
    if (this.buffs.nitro > 0) s *= 1.6;
    return s;
  }

  update(dt) {
    if (!this.alive) return;
    const input = this.game.input;
    const env = this.game.environment;
    const time = this.game.time;

    // ---- движение корпуса (аркадная физика: инерция + трение) ----
    const axes = input.moveAxes();
    this.speed += axes.fwd * CONFIG.player.accel * dt;
    this.speed = clamp(this.speed, -this.maxSpeed * 0.6, this.maxSpeed);
    this.speed *= Math.exp(-CONFIG.player.friction * dt * (axes.fwd === 0 ? 1.6 : 0.5));
    if (Math.abs(this.speed) < 0.05) this.speed = 0;

    // Поворот корпуса (эффективнее на ходу), скорость ограничена turnSpeed
    const turnFactor = 0.55 + 0.45 * Math.min(1, Math.abs(this.speed) / this.maxSpeed + 0.35);
    const turnDir = axes.fwd < 0 ? -1 : 1;   // задним ходом рулим зеркально
    this.yaw += CONFIG.player.turnSpeed * turnFactor * axes.turn * turnDir * dt;

    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let nx = this.pos.x + fx * this.speed * dt;
    let nz = this.pos.z + fz * this.speed * dt;

    // Столкновения с препятствиями и границы стола
    const col = env.collideCircle(nx, nz, this.radius);
    nx = clamp(col.x, -CONFIG.arena.w / 2 + this.radius, CONFIG.arena.w / 2 - this.radius);
    nz = clamp(col.z, -CONFIG.arena.d / 2 + this.radius, CONFIG.arena.d / 2 - this.radius);
    if (col.hit && Math.abs(this.speed) > 6) this.game.effects.sparks(nx + fx, 0.5, nz + fz, 3, 0xffe0a0, 4);
    this.pos.x = nx; this.pos.z = nz;

    // Анимация корпуса
    this.group.position.set(nx, 0, nz);
    this.group.rotation.y = this.yaw;
    this.group.rotation.z = damp(this.group.rotation.z, axes.turn * Math.min(1, Math.abs(this.speed) / this.maxSpeed) * 0.06, 8, dt);
    this.group.position.y = Math.abs(this.speed) > 0.5 ? Math.sin(time * 18) * 0.02 : 0;
    // Катки
    for (const w of this.wheels) w.rotation.x += this.speed * dt * 3.2;

    // Следы гусениц
    this.trackTimer -= dt;
    if (Math.abs(this.speed) > 2.5 && this.trackTimer <= 0) {
      this.trackTimer = 0.22;
      this.game.effects.addTrackMark(nx - fx * 1.1, nz - fz * 1.1, this.yaw);
    }

    // Хруст мелочи под гусеницами
    for (const o of env.crushAt(nx, nz, this.radius)) {
      env.destroyProp(o, this.game.effects, this.game.sound);
      this.game.hud.toast(o.kind === 'plate' ? 'ХРУСТ! Тарелка разбита' : 'Хруст...');
    }

    // ---- башня: прицеливание мышью (пушка всегда следит за прицелом) ----
    const aim = this.game.mouseWorld;
    if (aim) {
      const targetYaw = Math.atan2(aim.x - nx, aim.z - nz);
      const turretSpeed = CONFIG.player.turretSpeed * this.upgrades.turret;
      this.turretYaw = rotateTowards(this.turretYaw, targetYaw, turretSpeed * dt);
    }
    // Башня в локальных координатах корпуса
    this.turretGroup.rotation.y = this.turretYaw - this.yaw;

    // ---- наклон пушки: АВТОПРИЦЕЛ по баллистике ----
    // Решаем задачу от ДУЛА: снаряд должен взорваться в точке под прицелом.
    // Снаряд взрывается при y ≈ 0.22 (уровень стола), дуло на y ≈ 1.6.
    // tan(θ) = (v² − √(v⁴ − g(g·d² + 2·h·v²))) / (g·d) — настильный (нижний) корень
    this.muzzle.getWorldPosition(this._muzzleWorld);
    const aimDistMuzzle = Math.hypot(aim.x - this._muzzleWorld.x, aim.z - this._muzzleWorld.z);
    this.gunPitch = this.aimPitch(aimDistMuzzle, this._muzzleWorld.y - 0.22);
    this.barrelGroup.rotation.x = -this.gunPitch;

    // ---- выстрел ----
    this.reloadTimer -= dt;
    if (input.mouse.down && this.reloadTimer <= 0) this.fire();

    // ---- отдача пушки ----
    this.recoil = damp(this.recoil, 0, 10, dt);
    this.barrelGroup.position.z = 0.3 - this.recoil;

    // ---- щит: регенерация ----
    if (this.shield < this.maxShield) {
      this.shieldRegenTimer -= dt;
      if (this.shieldRegenTimer <= 0) {
        this.shield = Math.min(this.maxShield, this.shield + CONFIG.player.shieldRegenRate * dt);
      }
    }
    this.shieldMesh.visible = this.shield > 0.5;
    if (this.shieldMesh.visible) {
      const pulse = 0.18 + Math.sin(time * 5) * 0.05;
      this.shieldMesh.material.opacity = clamp(0.12 + (this.shield / this.maxShield) * 0.16, 0.1, 0.3);
      this.shieldMesh.scale.setScalar(1 + pulse * 0.04);
    }

    // ---- таймеры бонусов ----
    for (const k in this.buffs) if (this.buffs[k] > 0) this.buffs[k] -= dt;
  }

  /**
   * Угол возвышения пушки (рад): снаряд (скорость v, гравитация g) из дула на высоте h
   * над целью взорвётся на горизонтальной дистанции d. При h > 0 цель ниже дула.
   * Если цель дальше максимальной дальности — задираем пушку до предела (навесная стрельба).
   */
  aimPitch(d, h = 0) {
    const v = CONFIG.player.shellSpeed, g = CONFIG.physics.gravity;
    const pitchMin = CONFIG.player.gunPitchMin * DEG2RAD;
    const pitchMax = CONFIG.player.gunPitchMax * DEG2RAD;
    if (d < 1.2) return 0;                       // в упор — стреляем настильно
    // h — на сколько дуло ВЫШЕ точки взрыва: стрельба вниз облегчает задачу (−2·h·v²)
    const disc = v * v * v * v - g * (g * d * d - 2 * h * v * v);
    if (disc < 0) return pitchMax;               // дальше дальности — максимальный навес
    const tanP = (v * v - Math.sqrt(disc)) / (g * d);
    return clamp(Math.atan(tanP), pitchMin, pitchMax);
  }

  fire() {
    const g = this.game;
    this.reloadTimer = this.reloadTime;
    this.recoil = 0.32;

    // Направление с учётом наклона пушки
    const cp = Math.cos(this.gunPitch), sp = Math.sin(this.gunPitch);
    const dir = new THREE.Vector3(Math.sin(this.turretYaw) * cp, sp, Math.cos(this.turretYaw) * cp);
    const muzzlePos = new THREE.Vector3();
    this.muzzle.getWorldPosition(muzzlePos);

    g.projectiles.spawn({
      pos: muzzlePos,
      vel: dir.multiplyScalar(CONFIG.player.shellSpeed),
      owner: 'player',
      damage: this.damage,
      splashRadius: this.splashRadius,
      color: this.buffs.heavyshell > 0 ? 0xff8a3d : 0x64e0ff,
      bounces: CONFIG.player.bounceCount,
      radius: this.buffs.heavyshell > 0 ? 0.26 : 0.18,
    });

    g.effects.muzzle(muzzlePos.x, muzzlePos.y, muzzlePos.z, dir.x, dir.z);
    g.sound.shot();
    g.cameraRig.addShake(0.16);
    g.noise(this.pos, 34); // выстрел слышат враги
  }

  takeDamage(dmg, hitPos) {
    if (!this.alive) return;
    const g = this.game;
    this.shieldRegenTimer = CONFIG.player.shieldRegenDelay;

    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
      g.effects.sparks(hitPos.x, hitPos.y, hitPos.z, 8, 0x6fc3ff, 8);
    }
    if (dmg > 0) {
      this.hp -= dmg;
      g.effects.sparks(hitPos.x, hitPos.y, hitPos.z, 10, 0xffb36b, 9);
      g.hud.flashDamage();
    }
    g.sound.hitPlayer();
    g.cameraRig.addShake(0.38);

    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      g.effects.explosion(this.pos.x, 1, this.pos.z, 2.2);
      g.effects.addWreck(this.pos.x, this.pos.z, this.yaw, 1.2);
      this.group.visible = false;
      g.gameOver();
    }
  }

  heal(amount) {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  applyPowerUp(kind) {
    const g = this.game;
    const P = CONFIG.powerups.kinds[kind];
    switch (kind) {
      case 'repair': this.heal(40); break;
      case 'rapidfire': this.buffs.rapidfire = P.duration; break;
      case 'heavyshell': this.buffs.heavyshell = P.duration; break;
      case 'nitro': this.buffs.nitro = P.duration; break;
      case 'shield': this.shield = Math.min(this.maxShield, this.shield + 50); break;
    }
    g.sound.pickup();
    g.hud.toast(P.label);
    g.effects.ring(this.pos.x, this.pos.z, 2.4, 0.4, P.color);
  }

  applyUpgrade(id) {
    const U = CONFIG.upgrades[id];
    if (U.mult) this.upgrades[id] *= U.mult;                 // множительные улучшения
    if (id === 'maxhp') { this.upgrades.maxhp += U.flat; this.maxHp = CONFIG.player.maxHp + this.upgrades.maxhp; this.heal(U.flat); }
    if (id === 'shield') { this.maxShield = CONFIG.player.maxShield + this.upgrades.shield * 15; this.shield = this.maxShield; }
  }
}
