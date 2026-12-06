// ===== Вражеский танк: патруль, обнаружение, погоня, стрельба с упреждением =====
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { clamp, rotateTowards, rand, dist2 } from '../utils.js';
import { buildTankMeshes } from './TankParts.js';
import { EnemyBase } from './EnemyBase.js';

export class EnemyTank extends EnemyBase {
  constructor(game, x, z, wave) {
    super(game, 'tank');
    const C = CONFIG.enemy.tank;
    this.radius = C.radius;
    this.scoreValue = C.score;

    // Масштабирование сложности по номеру волны
    this.hp = this.maxHp = C.hp * (1 + CONFIG.enemy.hpScalePerWave * (wave - 1));
    this.damage = C.damage * (1 + CONFIG.enemy.dmgScalePerWave * (wave - 1));
    this.speed = C.speed * (1 + Math.min(0.4, 0.03 * (wave - 1)));
    this.shellSpeed = C.shellSpeed;
    this.fireRange = C.fireRange;

    const parts = buildTankMeshes({ hull: 0xb5493e, track: 0x3a3a3a, accent: 0xe8a33d, turret: 0x8f382f, barrel: 0x50565c });
    this.group = parts.group;
    this.turretGroup = parts.turretGroup;
    this.barrelGroup = parts.barrelGroup;
    this.muzzleObj = parts.muzzle;
    this.wheels = parts.wheels;
    game.scene.add(this.group);

    this.pos.set(x, 0, z);
    this.yaw = rand(Math.PI * 2);
    this.turretYaw = this.yaw;
    this.speedCur = 0;
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;

    // Состояние ИИ
    this.state = 'patrol';
    this.alerted = false;
    this.fireTimer = rand(0.8, 2);
    this.strafeDir = rand() < 0.5 ? 1 : -1;
    this.strafeTimer = rand(1.5, 3);
    this.patrolTarget = this.pickPatrolPoint();
    this.hitFlash = 0;
    this.recoil = 0;
    this.trackTimer = 0;
    this.firePitch = 0;
  }

  pickPatrolPoint() {
    const p = this.game.environment.randomFreePoint([this.pos]);
    return p;
  }

  update(dt) {
    if (!this.alive) return;
    const g = this.game;
    const player = g.player;
    const C = CONFIG.enemy.tank;
    if (!player.alive) return;

    const dPlayer = dist2(this.pos.x, this.pos.z, player.pos.x, player.pos.z);

    // --- обнаружение игрока ---
    if (!this.alerted && dPlayer < C.detectRange) this.alerted = true;
    if (this.state === 'patrol' && this.alerted) this.state = 'chase';
    if (this.alerted && dPlayer > C.detectRange * 1.8) { this.alerted = false; this.state = 'patrol'; }

    // --- выбор направления движения ---
    let moveX = 0, moveZ = 0;
    if (this.state === 'patrol') {
      const dx = this.patrolTarget.x - this.pos.x, dz = this.patrolTarget.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 3) this.patrolTarget = this.pickPatrolPoint();
      else { moveX = dx / d; moveZ = dz / d; }
    } else {
      // Погоня: держим дистанцию + стрейф
      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) { this.strafeTimer = rand(1.5, 3.2); this.strafeDir *= -1; }
      const dx = player.pos.x - this.pos.x, dz = player.pos.z - this.pos.z;
      const d = Math.max(0.001, Math.hypot(dx, dz));
      const ux = dx / d, uz = dz / d;
      if (d > C.rangeMax) { moveX = ux; moveZ = uz; }
      else if (d < C.rangeMin) { moveX = -ux; moveZ = -uz; }
      else { moveX = -uz * this.strafeDir; moveZ = ux * this.strafeDir; }
    }

    // Отталкивание от других врагов (чтобы не слипались)
    for (const e of g.enemies) {
      if (e === this || !e.alive || e.flying) continue;
      const d = dist2(this.pos.x, this.pos.z, e.pos.x, e.pos.z);
      if (d < 3.2 && d > 0.01) {
        moveX += (this.pos.x - e.pos.x) / d * 1.2;
        moveZ += (this.pos.z - e.pos.z) / d * 1.2;
      }
    }
    // Простейшее избегание препятствий: проб впереди
    const len = Math.hypot(moveX, moveZ);
    if (len > 0.01) {
      moveX /= len; moveZ /= len;
      const probeX = this.pos.x + moveX * 3.2, probeZ = this.pos.z + moveZ * 3.2;
      const col = g.environment.collideCircle(probeX, probeZ, this.radius + 0.3);
      if (col.hit) { const tx = moveX; moveX = -moveZ; moveZ = tx; } // поворот в сторону
    }

    // --- движение корпуса ---
    const targetSpeed = len > 0.01 ? this.speed : 0;
    this.speedCur += clamp(targetSpeed - this.speedCur, -30 * dt, 22 * dt);
    if (len > 0.01) {
      const targetYaw = Math.atan2(moveX, moveZ);
      this.yaw = rotateTowards(this.yaw, targetYaw, CONFIG.enemy.tank.turnSpeed * dt);
    }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const col = g.environment.collideCircle(this.pos.x + fx * this.speedCur * dt, this.pos.z + fz * this.speedCur * dt, this.radius);
    this.pos.x = clamp(col.x, -CONFIG.arena.w / 2 + this.radius, CONFIG.arena.w / 2 - this.radius);
    this.pos.z = clamp(col.z, -CONFIG.arena.d / 2 + this.radius, CONFIG.arena.d / 2 - this.radius);

    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    for (const w of this.wheels) w.rotation.x += this.speedCur * dt * 3;

    // Следы
    this.trackTimer -= dt;
    if (this.speedCur > 2 && this.trackTimer <= 0) {
      this.trackTimer = 0.3;
      g.effects.addTrackMark(this.pos.x - fx * 1.1, this.pos.z - fz * 1.1, this.yaw, 0.26);
    }

    // --- башня и стрельба с упреждением ---
    const aimX = player.pos.x + (player.velX || 0) * 0.5;
    const aimZ = player.pos.z + (player.velZ || 0) * 0.5;
    const targetYaw = Math.atan2(aimX - this.pos.x, aimZ - this.pos.z);
    this.turretYaw = rotateTowards(this.turretYaw, targetYaw, C.turretSpeed * dt);
    this.turretGroup.rotation.y = this.turretYaw - this.yaw;
    this.barrelGroup.rotation.x = -this.firePitch;

    this.fireTimer -= dt;
    if (this.alerted && this.fireTimer <= 0 && dPlayer < this.fireRange) {
      // Стреляем, только если есть прямая видимость
      if (g.environment.lineOfSightClear(this.pos.x, this.pos.z, player.pos.x, player.pos.z)) {
        this.fire(player);
        this.fireTimer = C.reload * (1 + CONFIG.enemy.dmgScalePerWave * 0.5 * (g.waveManager.wave - 1)) * rand(0.9, 1.15);
      } else {
        this.fireTimer = 0.3;
      }
    }

    // Отдача
    this.recoil = Math.max(0, this.recoil - dt * 1.4);
    this.barrelGroup.position.z = 0.3 - this.recoil;
    this.firePitch = Math.max(0, this.firePitch - dt * 1.5);
  }

  fire(player) {
    const C = CONFIG.enemy.tank;
    const muzzlePos = new THREE.Vector3();
    this.muzzleObj.getWorldPosition(muzzlePos);
    const res = this.fireAt(player.pos, { x: this.game.playerVel.x, z: this.game.playerVel.z }, {
      speed: this.shellSpeed, damage: this.damage, splash: 1.6,
      color: 0xff7043, muzzle: muzzlePos,
    });
    this.recoil = 0.25;
    this.firePitch = res.pitch;
  }

  die() {
    super.die();
    this.game.waveManager.onEnemyDead();
  }
}
