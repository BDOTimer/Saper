// ===== Дрон-разведчик: летит к игроку и таранит (камикадзе) =====
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { dist2, rand, clamp } from '../utils.js';
import { EnemyBase } from './EnemyBase.js';

export class Drone extends EnemyBase {
  constructor(game, x, z, wave) {
    super(game, 'drone');
    const C = CONFIG.enemy.drone;
    this.flying = true;
    this.radius = C.radius;
    this.scoreValue = C.score;
    this.hp = this.maxHp = C.hp * (1 + CONFIG.enemy.hpScalePerWave * (wave - 1) * 0.5);
    this.speed = C.speed * (1 + Math.min(0.5, 0.04 * (wave - 1)));
    this.contactDamage = C.damage * (1 + CONFIG.enemy.dmgScalePerWave * (wave - 1));

    const g = new THREE.Group();
    // Тело — жук-разведчик
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xc46a2a, roughness: 0.5 }));
    body.scale.set(1, 0.75, 1.3);
    body.castShadow = true;
    g.add(body);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe34d }));
    eye.position.set(0, 0.12, 0.5);
    g.add(eye);
    this.wings = [];
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.35),
        new THREE.MeshStandardMaterial({ color: 0x3d3d3d, transparent: true, opacity: 0.75 }));
      wing.position.set(s * 0.55, 0.15, 0);
      g.add(wing);
      this.wings.push(wing);
    }
    // Пропеллер сверху
    this.rotor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x2b2b2b }));
    this.rotor.position.y = 0.45;
    g.add(this.rotor);

    g.position.set(x, CONFIG.enemy.drone.hoverY, z);
    this.group = g;
    game.scene.add(g);

    this.pos.set(x, CONFIG.enemy.drone.hoverY, z);
    this.phase = rand(Math.PI * 2);
    this.detected = true; // дроны всегда знают, где игрок
  }

  update(dt) {
    if (!this.alive) return;
    const g = this.game;
    const player = g.player;
    if (!player.alive) return;

    // Полёт к игроку с лёгкой синусоидой
    const dx = player.pos.x - this.pos.x, dz = player.pos.z - this.pos.z;
    const d = Math.max(0.01, Math.hypot(dx, dz));
    this.phase += dt * 6;

    const speed = this.speed;
    this.pos.x += (dx / d) * speed * dt;
    this.pos.z += (dz / d) * speed * dt;
    this.pos.y = CONFIG.enemy.drone.hoverY + Math.sin(this.phase) * 0.5;

    this.group.position.copy(this.pos);
    this.group.rotation.y = Math.atan2(dx, dz);
    // Машущие крылья и rotor
    const flap = Math.sin(this.phase * 3) * 0.6;
    this.wings[0].rotation.z = flap;
    this.wings[1].rotation.z = -flap;
    this.rotor.rotation.y += dt * 40;

    // Таран: контакт с игроком — взрыв
    if (d < this.radius + player.radius + 0.2) {
      this.kamikaze();
    }
  }

  kamikaze() {
    const g = this.game;
    this.destroySilently();
    g.effects.explosion(this.pos.x, this.pos.y, this.pos.z, 1.1, 0xffa03d);
    g.sound.explosion(0.7);
    g.waveManager.onEnemyDead();
    // Урон игроку, если он рядом
    const p = g.player;
    if (p.alive && dist2(p.pos.x, p.pos.z, this.pos.x, this.pos.z) < 2.6) {
      p.takeDamage(this.contactDamage, this.pos);
    }
    g.cameraRig.addShake(0.3);
  }

  die() {
    super.die();
    this.game.waveManager.onEnemyDead();
  }
}
