// gen-props/dust.js
// Космическая пыль: облако точек вокруг центра, дрейф + бесшовное заворачивание.
// Используется в g-start-loop.html и в view/view.html.

import * as THREE from "three";

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toVec3(v, fallback) {
  if (!v) return fallback;
  if (v.isVector3) return { x: v.x, y: v.y, z: v.z };
  return { x: v.x || 0, y: v.y || 0, z: v.z || 0 };
}

const ZERO = { x: 0, y: 0, z: 0 };

// Круглая частица с альфа-каналом (64x64), убирает квадратные точки.
const PARTICLE_URL = new URL("./dust-particle.png", import.meta.url).href;

let particleTexture = null;
let particleTextureLoading = false;
let particleTextureFailed = false;
const pendingMaterials = new Set();

function applyParticleTexture(mat) {
  if (!mat || particleTextureFailed) return;
  if (particleTexture) {
    mat.map = particleTexture;
    mat.needsUpdate = true;
    return;
  }
  pendingMaterials.add(mat);
  if (particleTextureLoading) return;
  particleTextureLoading = true;
  new THREE.TextureLoader().load(
    PARTICLE_URL,
    function (tex) {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.LinearFilter;
      particleTexture = tex;
      pendingMaterials.forEach(function (m) {
        m.map = tex;
        m.needsUpdate = true;
      });
      pendingMaterials.clear();
    },
    undefined,
    function () {
      particleTextureFailed = true;
      pendingMaterials.clear();
    },
  );
}

export class Dust {
  constructor({
    scene = null,
    center = null,
    count = 3000,
    radius = 800,
    color = 0xccaaaa,
    size = 2.0,
    opacity = 0.8,
    seed = null,
  } = {}) {
    this.count = Math.max(1, Math.floor(count) || 3000);
    this.radius = Math.max(1, Number(radius) || 800);
    this._rng = mulberry32(
      (seed == null ? Math.floor(Math.random() * 0xffffffff) : seed) >>> 0,
    );

    const c = toVec3(center, ZERO);
    const positions = new Float32Array(this.count * 3);
    this._fill(positions, c);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.computeBoundingSphere();

    const mat = new THREE.PointsMaterial({
      color,
      size,
      sizeAttenuation: true,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    applyParticleTexture(mat);

    this.points = new THREE.Points(geo, mat);
    this.points.name = "Dust";
    this.points.frustumCulled = false;
    if (scene) scene.add(this.points);
  }

  _fill(arr, center) {
    const H = this.radius;
    for (let i = 0; i < this.count; i++) {
      const ix = i * 3;
      arr[ix + 0] = center.x + (this._rng() - 0.5) * H * 2;
      arr[ix + 1] = center.y + (this._rng() - 0.5) * H * 2;
      arr[ix + 2] = center.z + (this._rng() - 0.5) * H * 2;
    }
  }

  // Полностью перераспределить пыль вокруг центра (как при респавне).
  reseed(center = null) {
    const c = toVec3(center, this.points ? this.points.position : ZERO);
    const attr = this.points.geometry.attributes.position;
    this._fill(attr.array, c);
    attr.needsUpdate = true;
    this.points.geometry.computeBoundingSphere();
  }

  // Сдвиг дрейфа + заворачивание в куб [центр ± radius].
  update(dt, drift, center = null) {
    if (!this.points) return;
    const attr = this.points.geometry.attributes.position;
    const arr = attr.array;
    const H = this.radius;
    const c = toVec3(center, this.points.position);
    const dx = drift ? drift.x || 0 : 0;
    const dy = drift ? drift.y || 0 : 0;
    const dz = drift ? drift.z || 0 : 0;

    for (let i = 0; i < this.count; i++) {
      const ix = i * 3;
      arr[ix + 0] += dx;
      arr[ix + 1] += dy;
      arr[ix + 2] += dz;

      const px = arr[ix + 0] - c.x;
      const py = arr[ix + 1] - c.y;
      const pz = arr[ix + 2] - c.z;
      if (px > H) arr[ix + 0] -= H * 2;
      if (px < -H) arr[ix + 0] += H * 2;
      if (py > H) arr[ix + 1] -= H * 2;
      if (py < -H) arr[ix + 1] += H * 2;
      if (pz > H) arr[ix + 2] -= H * 2;
      if (pz < -H) arr[ix + 2] += H * 2;
    }
    attr.needsUpdate = true;
  }

  // Формула из игрового цикла: прозрачность/размер растут со скоростью.
  setSpeedFactor(speedFactor) {
    if (!this.points) return;
    const sf = Math.min(1, Math.max(0, Number(speedFactor) || 0));
    this.points.material.opacity = 0.35 + sf * 0.65;
    this.points.material.size = 1.2 + sf * 2.0;
  }

  dispose() {
    if (!this.points) return;
    if (this.points.parent) this.points.parent.remove(this.points);
    this.points.geometry?.dispose?.();
    pendingMaterials.delete(this.points.material);
    this.points.material?.dispose?.();
    this.points = null;
  }
}
