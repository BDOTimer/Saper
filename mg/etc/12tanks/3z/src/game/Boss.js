// ===== Босс «Шеф-Кастрюля»: гигантская кастрюля с половником-пушкой =====
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { rotateTowards, rand, dist2, clamp } from '../utils.js';
import { EnemyBase } from './EnemyBase.js';

export class Boss extends EnemyBase {
  constructor(game, x, z, wave) {
    super(game, 'boss');
    const C = CONFIG.enemy.boss;
    this.radius = C.radius;
    this.scoreValue = C.score;
    const waveMult = 1 + CONFIG.enemy.hpScalePerWave * Math.max(0, wave - 5);
    this.hp = this.maxHp = C.hp * waveMult;
    this.damage = C.damage * (1 + CONFIG.enemy.dmgScalePerWave * wave);
    this.fireRange = 48;

    const g = new THREE.Group();
    // Тело — стальная кастрюля
    const body = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.9, 4.6, 24),
      new THREE.MeshStandardMaterial({ color: 0x8f9aa3, roughness: 0.4, metalness: 0.7 }));
    body.position.y = 2.3; body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(3.24, 3.24, 1.0, 24),
      new THREE.MeshStandardMaterial({ color: 0xb5493e, roughness: 0.5 }));
    band.position.y = 3.3;
    g.add(band);
    // Крышка с половником-пушкой
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 0.6, 24),
      new THREE.MeshStandardMaterial({ color: 0xaab3bc, roughness: 0.35, metalness: 0.75 }));
    lid.position.y = 4.9;
    g.add(lid);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x3d2416, roughness: 0.6 }));
    knob.position.y = 5.5;
    g.add(knob);
    // Половник вместо пушки (вращающаяся башня)
    this.head = new THREE.Group();
    this.head.position.y = 5.4;
    const ladleArm = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.6, 10),
      new THREE.MeshStandardMaterial({ color: 0x50565c, roughness: 0.4, metalness: 0.6 }));
    ladleArm.rotation.x = Math.PI / 2;
    ladleArm.position.z = 1.1;
    this.head.add(ladleArm);
    const ladleBowl = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x50565c, roughness: 0.4, metalness: 0.6 }));
    ladleBowl.rotation.x = -Math.PI / 2;
    ladleBowl.position.z = 2.4;
    this.head.add(ladleBowl);
    const muzzle = new THREE.Object3D();
    muzzle.position.z = 2.6;
    muzzle.position.y = 0.2;
    this.head.add(muzzle);
    this.muzzleObj = muzzle;
    g.add(this.head);
    // Глаза-огоньки (злой суп)
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xff3010 }));
      eye.position.set(s * 1.1, 4.0, 2.95);
      g.add(eye);
    }
    // Ручки
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.24, 8, 16, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x8f9aa3, metalness: 0.7, roughness: 0.4 }));
      h.position.set(0, 3.4, s * 3.25);
      h.rotation.x = Math.PI / 2;
      g.add(h);
    }

    g.position.set(x, 0, z);
    this.group = g;
    game.scene.add(g);

    this.pos.set(x, 0, z);
    this.yaw = 0;
    this.turretYaw = Math.PI;
    this.fireTimer = C.burstEvery;
    this.novaTimer = C.novaEvery;
    this.droneTimer = C.dronesEvery;
    this.novaWarned = false;
    this.recoil = 0;
    this.firePitch = 0;
    this.burstCount = 0;
  }

  update(dt) {
    if (!this.alive) return;
    const g = this.game;
    const player = g.player;
    const C = CONFIG.enemy.boss;
    if (!player.alive) return;

    // Медленно ползёт к игроку
    const dx = player.pos.x - this.pos.x, dz = player.pos.z - this.pos.z;
    const d = Math.max(0.01, Math.hypot(dx, dz));
    if (d > 14) {
      const nx = this.pos.x + (dx / d) * C.speed * dt;
      const nz = this.pos.z + (dz / d) * C.speed * dt;
      const col = g.environment.collideCircle(nx, nz, this.radius);
      this.pos.x = clamp(col.x, -CONFIG.arena.w / 2 + this.radius, CONFIG.arena.w / 2 - this.radius);
      this.pos.z = clamp(col.z, -CONFIG.arena.d / 2 + this.radius, CONFIG.arena.d / 2 - this.radius);
      this.yaw = rotateTowards(this.yaw, Math.atan2(dx, dz), C.turnSpeed * dt);
    }
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    // Бульканье: лёгкое покачивание
    this.group.position.y = Math.abs(Math.sin(this.game.time * 3)) * 0.12;

    // Половник целится в игрока
    const tFly = d / C.shellSpeed;
    const aimX = player.pos.x + g.playerVel.x * tFly * 0.8;
    const aimZ = player.pos.z + g.playerVel.z * tFly * 0.8;
    const targetYaw = Math.atan2(aimX - this.pos.x, aimZ - this.pos.z);
    this.turretYaw = rotateTowards(this.turretYaw, targetYaw, C.turretSpeed * dt);
    this.head.rotation.y = this.turretYaw - this.yaw;
    this.firePitch = this.solvePitch(Math.hypot(aimX - this.pos.x, aimZ - this.pos.z), C.shellSpeed);
    this.head.rotation.x = -this.firePitch * 0.5;

    // --- очередь прицельных выстрелов ---
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && d < this.fireRange) {
      const muzzlePos = new THREE.Vector3();
      this.muzzleObj.getWorldPosition(muzzlePos);
      this.fireAt(player.pos, { x: g.playerVel.x, z: g.playerVel.z }, {
        speed: C.shellSpeed, damage: this.damage, splash: 2.0,
        color: 0xc43dff, muzzle: muzzlePos,
      });
      this.burstCount++;
      this.fireTimer = this.burstCount % 3 === 0 ? C.burstEvery + 0.6 : 0.35;
      this.recoil = 0.3;
    }

    // --- радиальная нова с предупреждением ---
    this.novaTimer -= dt;
    if (this.novaTimer <= 2 && !this.novaWarned) {
      this.novaWarned = true;
      g.effects.ring(this.pos.x, this.pos.z, 8, 2, 0xff4060);
      g.sound.alarm();
    }
    if (this.novaTimer <= 0) {
      this.novaWarned = false;
      this.novaTimer = C.novaEvery;
      this.fireNova();
    }

    // --- спавн дронов-помощников ---
    this.droneTimer -= dt;
    if (this.droneTimer <= 0) {
      this.droneTimer = C.dronesEvery;
      const dronesAlive = g.enemies.filter(e => e.alive && e.kind === 'drone').length;
      if (dronesAlive < 4) {
        for (let i = 0; i < 2; i++) {
          g.spawnDrone(this.pos.x + rand(-3, 3), this.pos.z + rand(-3, 3), g.waveManager.wave);
        }
        g.hud.toast('Шеф зовет подкрепление!');
      }
    }

    this.recoil = Math.max(0, this.recoil - dt * 1.5);
    this.head.position.y = 5.4 - this.recoil * 0.5;
  }

  fireNova() {
    const g = this.game;
    const C = CONFIG.enemy.boss;
    const muzzlePos = new THREE.Vector3();
    this.muzzleObj.getWorldPosition(muzzlePos);
    for (let i = 0; i < C.novaCount; i++) {
      const a = (i / C.novaCount) * Math.PI * 2 + this.game.time;
      g.projectiles.spawn({
        pos: new THREE.Vector3(this.pos.x + Math.sin(a) * 2.5, 5.6, this.pos.z + Math.cos(a) * 2.5),
        vel: new THREE.Vector3(Math.sin(a) * C.shellSpeed * 0.8, 10, Math.cos(a) * C.shellSpeed * 0.8),
        owner: 'enemy', damage: this.damage * 0.7, splashRadius: 1.8,
        color: 0xff5ad0, bounces: 0, radius: 0.17,
      });
    }
    g.effects.ring(this.pos.x, this.pos.z, 7, 0.5, 0xff5ad0);
    g.sound.explosion(1.2);
    g.cameraRig.addShake(0.4);
  }

  die() {
    super.die();
    const g = this.game;
    // Большой финальный взрыв + гарантированные бонусы
    g.effects.explosion(this.pos.x, 2, this.pos.z, 3.2, 0xff7043);
    g.effects.ring(this.pos.x, this.pos.z, 10, 0.8, 0xffd060);
    g.sound.explosion(1.8);
    g.cameraRig.addShake(0.8);
    g.powerups.drop(this.pos.x + 2.5, this.pos.z, 'repair');
    g.powerups.drop(this.pos.x - 2.5, this.pos.z);
    g.waveManager.onEnemyDead();
    g.hud.hideBossBar();
  }
}
