// ===== Пул снарядов: шары с процедурной текстурой и PBR-освещением =====
// Шары отбрасывают настоящие тени на стол и предметы, покрытие — мраморный металл
// с прозрачным лаком, отражения из процедурного окружения, светящиеся жилы под bloom.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { dist2 } from '../utils.js';
import { initShellAssets, getShellMaterial } from './ShellMaterials.js';

const MAX_SHELLS = 72;

export class ProjectilePool {
  constructor(game) {
    this.game = game;
    this.items = [];
    initShellAssets(game.renderer);       // процедурные карты + окружение генерируются один раз
    const geo = new THREE.SphereGeometry(1, 24, 18); // гладкая сфера под PBR-блики

    for (let i = 0; i < MAX_SHELLS; i++) {
      const mesh = new THREE.Mesh(geo, getShellMaterial(0x64e0ff));
      mesh.visible = false;
      mesh.castShadow = true;             // шар отбрасывает настоящую тень на стол и предметы
      game.scene.add(mesh);
      this.items.push({
        mesh, active: false,
        trailColor: 0x64e0ff,
        pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        owner: 'player', damage: 0, splash: 0, bounces: 0, radius: 0.18,
        trailTimer: 0, life: 0, spin: Math.random() * 7,
      });
    }
  }

  spawn({ pos, vel, owner, damage, splashRadius, color, bounces, radius = 0.18 }) {
    let s = null;
    for (const it of this.items) if (!it.active) { s = it; break; }
    if (!s) s = this.items[(Math.random() * this.items.length) | 0]; // пул полон — переиспользуем

    s.active = true;
    s.pos.copy(pos);
    s.vel.copy(vel);
    s.owner = owner;
    s.damage = damage;
    s.splash = splashRadius;
    s.bounces = bounces;
    s.radius = radius;
    s.life = 5;
    s.trailTimer = 0;
    s.trailColor = color;
    s.mesh.material = getShellMaterial(color); // кешированный PBR-материал под цвет снаряда
    s.mesh.scale.setScalar(radius / 0.18);
    s.mesh.visible = true;
    s.mesh.position.copy(pos);
  }

  update(dt) {
    const g = this.game;
    for (const s of this.items) {
      if (!s.active) continue;

      // Интеграция с гравитацией
      s.vel.y -= CONFIG.physics.gravity * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.life -= dt;
      s.spin += dt * 9;
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.set(s.spin * 0.6, s.spin, 0);

      // Светящийся след
      s.trailTimer -= dt;
      if (s.trailTimer <= 0) {
        s.trailTimer = 0.024;
        g.effects.trail(s.pos.x, s.pos.y, s.pos.z, s.trailColor, s.owner === 'player' ? 0.52 : 0.42);
      }

      // Время жизни истекло
      if (s.life <= 0) { this.explode(s); continue; }

      // Пол под столом — снаряд упал за край
      if (s.pos.y < -1) { s.active = false; s.mesh.visible = false; continue; }

      // Препятствия (посуда, стены)
      const hit = g.environment.hitTestProjectile(s.pos.x, s.pos.y, s.pos.z, s.radius);
      if (hit) {
        if (s.owner === 'player' && s.bounces > 0 && !s._lastPropHit) {
          // Рикошет: отражаем скорость по нормали
          s.bounces--;
          const dot = s.vel.x * hit.normal.x + s.vel.z * hit.normal.z;
          s.vel.x -= 2 * dot * hit.normal.x;
          s.vel.z -= 2 * dot * hit.normal.z;
          s.vel.multiplyScalar(0.62);
          // Выталкиваем из препятствия
          s.pos.x += hit.normal.x * (s.radius + 0.08);
          s.pos.z += hit.normal.z * (s.radius + 0.08);
          if (s.pos.y < s.radius + 0.05) s.pos.y = s.radius + 0.05;
          g.effects.sparks(s.pos.x, s.pos.y, s.pos.z, 6, 0xffe2a8, 7, 0.26);
          g.sound.ricochet();
          if (hit.prop) g.environment.damageProp(hit.prop, s.damage * 0.5, g.effects, g.sound);
          continue;
        }
        if (hit.prop) g.environment.damageProp(hit.prop, s.damage, g.effects, g.sound);
        this.explode(s);
        continue;
      }
      s._lastPropHit = false;

      // Земля (стол): игрок — рикошет, враг — взрыв
      if (s.pos.y <= s.radius) {
        if (s.owner === 'player' && s.bounces > 0) {
          s.bounces--;
          s.pos.y = s.radius + 0.02;
          s.vel.y = Math.abs(s.vel.y) * 0.5;
          s.vel.x *= 0.75; s.vel.z *= 0.75;
          if (Math.abs(s.vel.y) < 4) { this.explode(s); continue; }
          g.effects.sparks(s.pos.x, 0.2, s.pos.z, 4, 0xffe2a8, 5, 0.22);
          g.sound.ricochet();
          continue;
        }
        this.explode(s);
        continue;
      }

      // Прямое попадание в цель
      const targets = s.owner === 'player' ? g.enemies : [g.player];
      for (const t of targets) {
        if (!t.alive) continue;
        const ty = t.flying ? t.pos.y : 0.8;
        const dy = Math.abs(s.pos.y - ty);
        const hitR = (t.radius || 1) + s.radius;
        if (dy < hitR + (t.flying ? 1.2 : 0.7) && dist2(s.pos.x, s.pos.z, t.pos.x, t.pos.z) < hitR) {
          this.explode(s);
          break;
        }
      }
    }
  }

  /** Взрыв снаряда: сплэш-урон + эффекты */
  explode(s) {
    s.active = false;
    s.mesh.visible = false;
    const g = this.game;
    const p = s.pos;

    g.effects.explosion(p.x, Math.max(p.y, 0.4), p.z, s.owner === 'player' ? (s.splash > 3 ? 1.4 : 0.85) : 0.75, s.trailColor);
    if (s.owner === 'player') g.sound.explosion(0.8);
    else g.sound.explosion(0.5);

    // Урон по площади противоположной стороне
    const targets = s.owner === 'player' ? g.enemies : [g.player];
    for (const t of targets) {
      if (!t.alive) continue;
      const d = dist2(p.x, p.z, t.pos.x, t.pos.z);
      const R = s.splash + (t.radius || 1) * 0.5;
      if (d < R) {
        const falloff = 1 - (d / R) * 0.6; // до 60% спада по краю
        t.takeDamage(s.damage * falloff, p);
      }
    }
    // Взрывы крушат разрушаемый декор вокруг
    for (const o of g.environment.obstacles) {
      if (o.destroyed || !o.destructible) continue;
      if (dist2(p.x, p.z, o.x, o.z) < s.splash + (o.r || 1)) {
        g.environment.damageProp(o, s.damage * 0.7, g.effects, g.sound);
      }
    }
    // Тряска от близких взрывов
    const pd = g.player.alive ? dist2(p.x, p.z, g.player.pos.x, g.player.pos.z) : 999;
    if (pd < 14) g.cameraRig.addShake((1 - pd / 14) * 0.32);
  }

  reset() {
    for (const s of this.items) { s.active = false; s.mesh.visible = false; }
  }
}
