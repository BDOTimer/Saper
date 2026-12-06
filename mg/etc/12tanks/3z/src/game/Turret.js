// ===== Стационарная турель: вращается к игроку, ведёт огонь =====
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { rotateTowards, rand, dist2 } from '../utils.js';
import { EnemyBase } from './EnemyBase.js';

export class Turret extends EnemyBase {
  constructor(game, x, z, wave) {
    super(game, 'turret');
    const C = CONFIG.enemy.turret;
    this.radius = C.radius;
    this.scoreValue = C.score;
    this.hp = this.maxHp = C.hp * (1 + CONFIG.enemy.hpScalePerWave * (wave - 1));
    this.damage = C.damage * (1 + CONFIG.enemy.dmgScalePerWave * (wave - 1));
    this.fireRange = C.fireRange;

    const g = new THREE.Group();
    // Основание (банка-подставка)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.4, 1.0, 14),
      new THREE.MeshStandardMaterial({ color: 0x5a5f66, roughness: 0.6, metalness: 0.4 }));
    base.position.y = 0.5; base.castShadow = true;
    g.add(base);
    // Вращающаяся голова
    this.head = new THREE.Group();
    this.head.position.y = 1.1;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0xb5493e, roughness: 0.55, metalness: 0.3 }));
    dome.castShadow = true;
    this.head.add(dome);
    const barrelGroup = new THREE.Group();
    barrelGroup.position.set(0, 0.2, 0.2);
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 1.6, 10),
      new THREE.MeshStandardMaterial({ color: 0x50565c, roughness: 0.5, metalness: 0.5 }));
    gun.rotation.x = Math.PI / 2;
    gun.position.z = 0.8;
    barrelGroup.add(gun);
    const muzzle = new THREE.Object3D();
    muzzle.position.z = 1.6;
    barrelGroup.add(muzzle);
    this.muzzleObj = muzzle;
    this.barrelGroup = barrelGroup;
    this.head.add(barrelGroup);
    g.add(this.head);

    // Индикатор-огонёк
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff4030 }));
    eye.position.set(0, 0.35, 0.6);
    this.head.add(eye);

    g.position.set(x, 0, z);
    this.group = g;
    game.scene.add(g);

    this.pos.set(x, 0, z);
    this.turretYaw = rand(Math.PI * 2);
    this.fireTimer = rand(1, 2.5);
    this.firePitch = 0;
    this.recoil = 0;
  }

  update(dt) {
    if (!this.alive) return;
    const g = this.game;
    const player = g.player;
    if (!player.alive) return;

    const d = dist2(this.pos.x, this.pos.z, player.pos.x, player.pos.z);

    // Поворот головы к игроку с упреждением
    const tFly = d / CONFIG.enemy.turret.shellSpeed;
    const aimX = player.pos.x + g.playerVel.x * tFly * 0.8;
    const aimZ = player.pos.z + g.playerVel.z * tFly * 0.8;
    const targetYaw = Math.atan2(aimX - this.pos.x, aimZ - this.pos.z);
    this.turretYaw = rotateTowards(this.turretYaw, targetYaw, CONFIG.enemy.turret.turretSpeed * dt);
    this.head.rotation.y = this.turretYaw;

    // Наклон ствола под баллистику
    this.firePitch = this.solvePitch(Math.hypot(aimX - this.pos.x, aimZ - this.pos.z), CONFIG.enemy.turret.shellSpeed);
    this.barrelGroup.rotation.x = -this.firePitch;

    // Огонёк-«глаз» мигает при готовности
    this.fireTimer -= dt;
    this.head.children[this.head.children.length - 1].material.color.setHex(
      this.fireTimer <= 0 && d < this.fireRange ? 0xff2010 : 0xffa030);

    if (this.fireTimer <= 0 && d < this.fireRange && player.alive) {
      if (g.environment.lineOfSightClear(this.pos.x, this.pos.z, player.pos.x, player.pos.z)) {
        const muzzlePos = new THREE.Vector3();
        this.muzzleObj.getWorldPosition(muzzlePos);
        this.fireAt(player.pos, { x: g.playerVel.x, z: g.playerVel.z }, {
          speed: CONFIG.enemy.turret.shellSpeed, damage: this.damage, splash: 1.5,
          color: 0xff5a3d, muzzle: muzzlePos,
        });
        this.recoil = 0.2;
        this.fireTimer = CONFIG.enemy.turret.reload * rand(0.9, 1.2);
      } else {
        this.fireTimer = 0.4;
      }
    }

    this.recoil = Math.max(0, this.recoil - dt * 1.2);
    this.barrelGroup.position.z = 0.2 - this.recoil;
  }

  die() {
    super.die();
    this.game.waveManager.onEnemyDead();
  }
}
