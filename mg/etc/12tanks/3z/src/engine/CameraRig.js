// ===== Камера: плавное следование за танком с инерцией и тряской =====
import * as THREE from 'three';
import { clamp, damp, rand } from '../utils.js';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    // Вид сверху с наклоном ~60°: смещение от цели
    this.height = 17.5;
    this.back = 10.2;
    this.lookAhead = 0.16;            // доля смещения к точке прицеливания
    this.focus = new THREE.Vector3(); // сглаженный центр внимания
    this.shake = 0;                   // текущая амплитуда тряски
    this.tmp = new THREE.Vector3();
  }

  /** Добавить тряску (выстрел, попадание, взрыв рядом) */
  addShake(amount) {
    this.shake = Math.min(this.shake + amount, 1.4);
  }

  update(dt, targetPos, aimPos) {
    // Плавное слежение с инерцией
    const k = 1 - Math.exp(-6.5 * dt);
    this.focus.lerp(targetPos, k);

    // Лёгкий сдвиг в сторону прицеливания (не дальше 4.5 ед.)
    let ax = 0, az = 0;
    if (aimPos) {
      ax = clamp((aimPos.x - targetPos.x) * this.lookAhead, -4.5, 4.5);
      az = clamp((aimPos.z - targetPos.z) * this.lookAhead, -4.5, 4.5);
    }

    const fx = this.focus.x + ax;
    const fz = this.focus.z + az;

    // Затухание тряски
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const s = this.shake * this.shake * 0.9;

    this.camera.position.set(
      fx + rand(-1, 1) * s,
      this.height + rand(-1, 1) * s * 0.6,
      fz + this.back + rand(-1, 1) * s
    );
    this.camera.position.x = clamp(this.camera.position.x, -30, 30);
    this.camera.position.z = clamp(this.camera.position.z, -26, 34);
    this.camera.lookAt(this.tmp.set(fx, 1.1, fz));
    // Небольшой крен при тряске
    this.camera.rotation.z += rand(-1, 1) * s * 0.02;
  }

  /** Кинематографичный облёт стола для меню */
  menuOrbit(time) {
    const r = 34;
    this.camera.position.set(Math.sin(time * 0.12) * r, 20, Math.cos(time * 0.12) * r);
    this.camera.lookAt(0, 1, 0);
  }
}
