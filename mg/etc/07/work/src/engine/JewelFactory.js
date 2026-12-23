import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../config.js';
import { baseMats, ghostMat } from './materials.js';
import { createMagicMaterial } from './shaders.js';
import { tween } from '../core/tween.js';

const FLAT = new Set(['gem', 'dodeca', 'ico']);

/* Огранённый «бриллиант»: ступенчатая корона, рундист и павильон (лате-профиль из 6 колец) */
function makeBrilliantGeometry() {
  const pts = [
    new THREE.Vector2(0.0, -0.34),
    new THREE.Vector2(0.33, -0.18),
    new THREE.Vector2(0.46, -0.03),
    new THREE.Vector2(0.46, 0.05),
    new THREE.Vector2(0.385, 0.185),
    new THREE.Vector2(0.25, 0.32),
    new THREE.Vector2(0.0, 0.32)
  ];
  const g = new THREE.LatheGeometry(pts, 8);
  g.computeVertexNormals();
  return g;
}

export class JewelFactory {
  constructor() {
    this.geoCache = new Map();
    this.pool = new Map();
  }

  geoFor(shape) {
    if (this.geoCache.has(shape)) return this.geoCache.get(shape);
    let geom;
    switch (shape) {
      case 'sphere': geom = new THREE.SphereGeometry(0.42, 56, 36); break;
      case 'cube': geom = new RoundedBoxGeometry(0.64, 0.64, 0.64, 6, 0.11); break;
      case 'gem': geom = makeBrilliantGeometry(); break;
      case 'dodeca': geom = new THREE.DodecahedronGeometry(0.46, 1); break;
      case 'capsule': geom = new THREE.CapsuleGeometry(0.3, 0.34, 10, 28); break;
      case 'torus':
        geom = new THREE.TorusGeometry(0.3, 0.155, 28, 56);
        geom.rotateX(Math.PI / 2);
        break;
      case 'ico': geom = new THREE.IcosahedronGeometry(0.46, 1); break;
      case 'magic': geom = new THREE.IcosahedronGeometry(0.47, 2); break;
      default: geom = new THREE.SphereGeometry(0.42, 56, 36);
    }
    this.geoCache.set(shape, geom);
    return geom;
  }

  ghostMaterial(color) {
    return ghostMat(color);
  }

  reigniteSpin(mesh, scale = 1) {
    const u = mesh.userData;
    const z = Math.random() * 2 - 1;
    const t = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    if (!u.spinAxis) u.spinAxis = new THREE.Vector3();
    u.spinAxis.set(r * Math.cos(t), r * Math.sin(t), z);
    u.spinSpeed = (0.1 + Math.random() * 0.4) * Math.PI * 2 * (Math.random() < 0.5 ? -1 : 1) * scale;
    u.spinK = 1;
    u.settled = false;
  }

  assignSpin(mesh) {
    this.reigniteSpin(mesh, 1);
    mesh.quaternion.random();
  }

  updateSpins(dt, groups = []) {
    const step = mesh => {
      const u = mesh.userData;
      if (!u.spinAxis || !(u.spinK > 0)) return;
      if (u.settled) {
        u.spinK *= Math.exp(-dt * 2.4);
        if (u.spinK < 0.002) { u.spinK = 0; return; }
      }
      mesh.rotateOnWorldAxis(u.spinAxis, u.spinSpeed * u.spinK * dt);
    };
    for (const group of groups) {
      if (!group) continue;
      for (const mesh of group) step(mesh);
    }
  }

  getMesh(color, shape) {
    const key = color + '|' + shape;
    const bucket = this.pool.get(key);
    let mesh;
    if (bucket && bucket.length) {
      mesh = bucket.pop();
      mesh.visible = true;
    } else {
      let material;
      if (color === -1) {
        material = createMagicMaterial();
      } else {
        material = baseMats[color].clone();
        if (FLAT.has(shape)) {
          material.flatShading = true;
          material.bumpScale = 0.022;
          material.iridescence = 0.42;
          material.clearcoatRoughness = 0.05;
          material.envMapIntensity = 1.55;
          material.needsUpdate = true;
        }
      }
      mesh = new THREE.Mesh(this.geoFor(shape), material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = {
        color,
        shape,
        baseColor: color >= 0 ? new THREE.Color(PALETTE[color]) : null
      };
    }
    this.assignSpin(mesh);
    return mesh;
  }

  putMesh(mesh) {
    mesh.scale.setScalar(1);
    mesh.rotation.set(0, 0, 0);
    mesh.visible = true;
    mesh.userData.spinK = 0;
    mesh.userData.settled = true;
    if (mesh.userData.color === -1) {
      mesh.material.uniforms.uBoost.value = 0;
      mesh.material.uniforms.uGray.value = 0;
    } else {
      mesh.material.color.set(0xffffff);
      mesh.material.emissive.copy(mesh.userData.baseColor);
      mesh.material.emissiveIntensity = 0.22;
    }
    mesh.removeFromParent();
    const key = mesh.userData.color + '|' + mesh.userData.shape;
    if (!this.pool.has(key)) this.pool.set(key, []);
    this.pool.get(key).push(mesh);
  }

  pulse(mesh, dur = 0.18) {
    tween({
      owner: mesh,
      dur,
      up: k => {
        const s = Math.sin(k * Math.PI);
        mesh.scale.set(1 + 0.12 * s, 1 - 0.18 * s, 1 + 0.12 * s);
      }
    });
  }
}

export const jewels = new JewelFactory();
