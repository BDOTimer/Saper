// ===== Подбираемые бонусы, выпадающие из врагов =====
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { dist2, rand } from '../utils.js';

// Иконки бонусов из простых фигур
function buildIcon(kind, color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.35 });
  switch (kind) {
    case 'repair': {
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.3), mat);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.3), mat);
      g.add(a, b); // зелёный крест
      break;
    }
    case 'rapidfire': {
      const a = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 4), mat);
      a.rotation.z = -Math.PI / 2;
      a.position.x = 0.15;
      const b = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 4), mat);
      b.rotation.z = -Math.PI / 2;
      b.position.x = -0.3;
      g.add(a, b); // «молния» из двух конусов
      break;
    }
    case 'heavyshell': {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), mat);
      g.add(s);
      break;
    }
    case 'shield': {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0),
        new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.85, roughness: 0.2, emissive: color, emissiveIntensity: 0.5 }));
      g.add(s);
      break;
    }
    case 'nitro': {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 8), mat);
      c.rotation.x = Math.PI / 2;
      g.add(c);
      break;
    }
  }
  return g;
}

export class PowerUpManager {
  constructor(game) {
    this.game = game;
    this.items = [];
  }

  /** Бонус выпадает из врага (kind=null — случайный) */
  drop(x, z, kind = null) {
    const kinds = Object.keys(CONFIG.powerups.kinds);
    const k = kind || kinds[(Math.random() * kinds.length) | 0];
    const P = CONFIG.powerups.kinds[k];

    const g = new THREE.Group();
    // Кольцо-подставка
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.1, 8, 20),
      new THREE.MeshBasicMaterial({ color: P.color }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    g.add(ring);
    // Парящая иконка
    const icon = buildIcon(k, P.color);
    icon.position.y = 1.1;
    g.add(icon);
    g.position.set(x, 0, z);
    this.game.scene.add(g);

    this.items.push({ kind: k, x, z, mesh: g, icon, life: CONFIG.powerups.lifeTime, phase: rand(Math.PI * 2) });
  }

  /** Бонус из врага с учётом шанса дропа */
  tryDrop(kind, x, z) {
    if (Math.random() < CONFIG.powerups.dropChance[kind]) this.drop(x, z);
  }

  update(dt) {
    const g = this.game;
    const player = g.player;

    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      it.phase += dt * 3;

      // Анимация: вращение + покачивание
      it.mesh.rotation.y += dt * 2;
      it.icon.position.y = 1.1 + Math.sin(it.phase) * 0.18;
      if (it.life < 4) it.mesh.visible = Math.sin(it.life * 12) > -0.4; // мигание перед исчезновением

      // Магнитное притяжение и подбор
      if (player.alive) {
        const d = dist2(player.pos.x, player.pos.z, it.x, it.z);
        if (d < CONFIG.powerups.magnetRadius + player.radius) {
          // Притягиваем к игроку
          it.x += (player.pos.x - it.x) * dt * 4;
          it.z += (player.pos.z - it.z) * dt * 4;
          it.mesh.position.set(it.x, 0, it.z);
        }
        if (d < CONFIG.powerups.pickupRadius + player.radius) {
          player.applyPowerUp(it.kind);
          g.effects.sparks(it.x, 1, it.z, 10, CONFIG.powerups.kinds[it.kind].color, 6, 0.3);
          this.removeAt(i);
          continue;
        }
      }

      if (it.life <= 0) this.removeAt(i);
    }
  }

  removeAt(i) {
    const it = this.items[i];
    this.game.scene.remove(it.mesh);
    this.items.splice(i, 1);
  }

  reset() {
    while (this.items.length) this.removeAt(0);
  }
}
