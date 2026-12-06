// ===== Общая база врагов: здоровье, смерть, награды + баллистика =====
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class EnemyBase {
  constructor(game, kind) {
    this.game = game;
    this.kind = kind;
    this.alive = true;
    this.flying = false;
    this.pos = new THREE.Vector3();
    this.radius = 1.3;
    this.scoreValue = 0;
    this.hpBarScale = 1; // масштаб для полосы над врагом (опционально)
  }

  /** Баллистическое решение: угол возвышения для попадания в цель */
  solvePitch(dist, speed) {
    const g = CONFIG.physics.gravity;
    const s = g * dist / (speed * speed);
    if (s > 1) return Math.PI / 4; // вне дальности — стреляем навесом на максимум
    return 0.5 * Math.asin(s);
  }

  /** Выстрел снарядом по точке с упреждением */
  fireAt(targetPos, targetVel, opts) {
    const g = this.game;
    const { speed, damage, splash, color, muzzle, spinUp } = opts;
    const dist = Math.hypot(targetPos.x - muzzle.x, targetPos.z - muzzle.z);
    // Упреждение: цель успеет сместиться за время полёта
    const tFly = dist / speed;
    const aimX = targetPos.x + targetVel.x * tFly * 0.85;
    const aimZ = targetPos.z + targetVel.z * tFly * 0.85;
    const yaw = Math.atan2(aimX - muzzle.x, aimZ - muzzle.z);
    const pitch = this.solvePitch(Math.hypot(aimX - muzzle.x, aimZ - muzzle.z), speed);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);

    g.projectiles.spawn({
      pos: muzzle.clone(),
      vel: new THREE.Vector3(Math.sin(yaw) * cp * speed, sp * speed, Math.cos(yaw) * cp * speed),
      owner: 'enemy',
      damage,
      splashRadius: splash,
      color,
      bounces: 0,
      radius: 0.17,
    });
    g.effects.muzzle(muzzle.x, muzzle.y, muzzle.z, Math.sin(yaw), Math.cos(yaw));
    g.sound.enemyShot();
    return { yaw, pitch };
  }

  takeDamage(dmg, hitPos) {
    if (!this.alive) return;
    this.hp -= dmg;
    this.alerted = true; // попадание раскрывает игрока
    this.flashHit();
    if (this.hp <= 0) this.die();
  }

  flashHit() {
    if (this.hitFlashMesh) {
      this.hitFlash = 0.12;
    }
    this.game.effects.sparks(this.pos.x, this.flying ? this.pos.y : 1.0, this.pos.z, 5, 0xffd28a, 7, 0.26);
    this.game.sound.hitMetal();
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    const g = this.game;
    g.effects.explosion(this.pos.x, this.flying ? this.pos.y : 1.0, this.pos.z, this.kind === 'boss' ? 3 : 1.3);
    if (this.kind !== 'drone') g.effects.addWreck(this.pos.x, this.pos.z, this.yaw || 0, this.kind === 'boss' ? 2.2 : 1);
    g.sound.explosion(this.kind === 'boss' ? 1.6 : 1);
    g.addKill(this.kind, this.pos);
    if (this.group) this.group.visible = false;
  }

  /** Разрушение без награды (например, самоподрыв дрона) */
  destroySilently() {
    this.alive = false;
    if (this.group) this.group.visible = false;
  }
}
