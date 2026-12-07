/**
 * Камера: фиксированный ракурс «топдаун наискосок» со сглаженным слежением
 * за игроком. Камера НЕ вращается игроком — по механике так задумано.
 */
import * as THREE from 'three';
import { CONFIG } from '../data/config.js';
import type { Vec2 } from '../types.js';

export class FollowCamera {
  readonly camera: THREE.PerspectiveCamera;
  #offset = new THREE.Vector3(
    CONFIG.camera.offset.x,
    CONFIG.camera.offset.y,
    CONFIG.camera.offset.z,
  );
  #pos = new THREE.Vector3();
  #look = new THREE.Vector3();

  constructor(aspect: number, spawn: Vec2) {
    this.camera = new THREE.PerspectiveCamera(
      CONFIG.camera.fov,
      aspect,
      CONFIG.camera.near,
      CONFIG.camera.far,
    );
    this.#pos.set(spawn.x + this.#offset.x, this.#offset.y, spawn.z + this.#offset.z);
    this.#look.set(spawn.x, 0, spawn.z);
    this.camera.position.copy(this.#pos);
    this.camera.lookAt(this.#look);
  }

  /** Мгновенная установка на цель без сглаживания (телепорт входа/выхода). */
  snap(target: Vec2): void {
    this.#pos.set(target.x + this.#offset.x, this.#offset.y, target.z + this.#offset.z);
    this.#look.set(target.x, 0, target.z);
    this.camera.position.copy(this.#pos);
    this.camera.lookAt(this.#look);
  }

  update(dt: number, target: Vec2): void {
    const k = 1 - Math.exp(-CONFIG.camera.smooth * dt);
    const desiredX = target.x + this.#offset.x;
    const desiredY = this.#offset.y;
    const desiredZ = target.z + this.#offset.z;
    this.#pos.x += (desiredX - this.#pos.x) * k;
    this.#pos.y += (desiredY - this.#pos.y) * k;
    this.#pos.z += (desiredZ - this.#pos.z) * k;
    this.#look.x += (target.x - this.#look.x) * k;
    this.#look.z += (target.z - this.#look.z) * k;
    this.camera.position.copy(this.#pos);
    this.camera.lookAt(this.#look);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
