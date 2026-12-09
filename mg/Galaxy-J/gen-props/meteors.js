// gen-props/meteors.js
// Asteroid/meteor swarm field.

import * as THREE from "three";

function wrapAround(pos, center, half) {
  if (pos.x - center.x >  half) pos.x -= half * 2;
  if (pos.x - center.x < -half) pos.x += half * 2;
  if (pos.y - center.y >  half) pos.y -= half * 2;
  if (pos.y - center.y < -half) pos.y += half * 2;
  if (pos.z - center.z >  half) pos.z -= half * 2;
  if (pos.z - center.z < -half) pos.z += half * 2;
}

export class Meteors {
  constructor({ scene, camera, count = 60, radius = 500 } = {}) {
    this.scene = scene;
    this.camera = camera;
    this.count = count;
    this.radius = radius;
    this.items = [];
  }

  createOne() {
    const size = 3 + Math.random() * 12;
    const geo = new THREE.IcosahedronGeometry(size, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(
        i,
        pos.getX(i) * (0.7 + Math.random() * 0.6),
        pos.getY(i) * (0.7 + Math.random() * 0.6),
        pos.getZ(i) * (0.7 + Math.random() * 0.6),
      );
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0x776655,
      roughness: 0.9,
      metalness: 0.1,
      flatShading: true,
      emissive: 0x221100,
      emissiveIntensity: 0.3,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.spin = new THREE.Vector3(
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
    );
    mesh.userData.size = size;
    const c = this.camera.position;
    mesh.position.set(
      c.x + (Math.random() - 0.5) * this.radius * 2,
      c.y + (Math.random() - 0.5) * this.radius * 2,
      c.z + (Math.random() - 0.5) * this.radius * 2,
    );
    this.scene.add(mesh);
    this.items.push(mesh);
    return mesh;
  }

  spawnAll() {
    for (let i = 0; i < this.count; i++) this.createOne();
  }

  reseed(center = this.camera.position) {
    for (const m of this.items) {
      m.position.set(
        center.x + (Math.random() - 0.5) * this.radius * 2,
        center.y + (Math.random() - 0.5) * this.radius * 2,
        center.z + (Math.random() - 0.5) * this.radius * 2,
      );
    }
  }

  update(dt, drift, center = this.camera.position) {
    for (const m of this.items) {
      m.position.x += drift.x;
      m.position.y += drift.y;
      m.position.z += drift.z;

      m.rotation.x += m.userData.spin.x * dt;
      m.rotation.y += m.userData.spin.y * dt;
      m.rotation.z += m.userData.spin.z * dt;

      wrapAround(m.position, center, this.radius);
    }
  }

  setVisible(visible) {
    for (const m of this.items) m.visible = visible;
  }
}
