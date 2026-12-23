import * as THREE from 'three';
import { uTime } from './uniforms.js';
import { createParticleMaterial } from './shaders.js';

const CAPACITY = 1600;
const ATTRS = ['position', 'aVel', 'aColor', 'aBirth', 'aLife', 'aSize'];

export class ParticleSystem {
  constructor(scene) {
    this.cursor = 0;
    this.geometry = new THREE.BufferGeometry();

    this.positions = new Float32Array(CAPACITY * 3);
    this.vels = new Float32Array(CAPACITY * 3);
    this.colors = new Float32Array(CAPACITY * 3);
    this.births = new Float32Array(CAPACITY).fill(-1000);
    this.lifes = new Float32Array(CAPACITY).fill(1);
    this.sizes = new Float32Array(CAPACITY);

    const table = [
      ['position', this.positions, 3],
      ['aVel', this.vels, 3],
      ['aColor', this.colors, 3],
      ['aBirth', this.births, 1],
      ['aLife', this.lifes, 1],
      ['aSize', this.sizes, 1]
    ];
    for (const [name, array, itemSize] of table) {
      const attr = new THREE.BufferAttribute(array, itemSize);
      attr.setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, attr);
    }

    this.material = createParticleMaterial();
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  reset() {
    this.births.fill(-1000);
    this.geometry.attributes.aBirth.needsUpdate = true;
  }

  burst(pos, color, count = 24, power = 1) {
    for (let k = 0; k < count; k++) {
      const i = this.cursor++ % CAPACITY;
      const i3 = i * 3;
      this.positions[i3] = pos.x;
      this.positions[i3 + 1] = pos.y;
      this.positions[i3 + 2] = pos.z;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (1.4 + 2.6 * Math.random()) * power;
      this.vels[i3] = Math.sin(phi) * Math.cos(theta) * speed;
      this.vels[i3 + 1] = Math.cos(phi) * speed + 1.4 * power;
      this.vels[i3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

      this.colors[i3] = color.r;
      this.colors[i3 + 1] = color.g;
      this.colors[i3 + 2] = color.b;

      this.births[i] = uTime.value;
      this.lifes[i] = 0.45 + 0.55 * Math.random();
      this.sizes[i] = 0.06 + 0.13 * Math.random();
    }
    for (const name of ATTRS) this.geometry.attributes[name].needsUpdate = true;
  }
}
