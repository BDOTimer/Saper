// gen-props/meteors.js
// Asteroid/meteor swarm field.

import * as THREE from "three";
import { mergeVertices, mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const SHAPE_COUNT = 5;

function wrapAround(pos, center, half) {
  if (pos.x - center.x >  half) pos.x -= half * 2;
  if (pos.x - center.x < -half) pos.x += half * 2;
  if (pos.y - center.y >  half) pos.y -= half * 2;
  if (pos.y - center.y < -half) pos.y += half * 2;
  if (pos.z - center.z >  half) pos.z -= half * 2;
  if (pos.z - center.z < -half) pos.z += half * 2;
}

// Weld duplicated vertices so every seam shares one physical vertex.
function weld(geo) {
  geo.deleteAttribute("normal");
  geo.deleteAttribute("uv");
  const welded = mergeVertices(geo, 1e-4);
  welded.computeVertexNormals();
  return welded;
}

// Move each (welded) vertex along its radius: seams stay closed.
function distort(geo, amount) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(1 + (Math.random() * 2 - 1) * amount);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function scaleShape(geo, x, y, z) {
  geo.scale(x, y, z);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// 1. Lumpy boulder: many small facets.
function boulder(size) {
  return distort(weld(new THREE.IcosahedronGeometry(size, 1)), 0.22);
}

// 2. Crystal shard: sharp octahedron stretched along Y.
function shard(size) {
  const geo = weld(new THREE.OctahedronGeometry(size, 1));
  scaleShape(geo, 0.6, 1.7, 0.8);
  return distort(geo, 0.14);
}

// 3. Chunky rock: few large pentagon-ish facets.
function chunk(size) {
  return distort(weld(new THREE.DodecahedronGeometry(size, 0)), 0.3);
}

// 4. Potato: rounded blob with low-frequency lumps.
function potato(size) {
  const geo = weld(new THREE.SphereGeometry(size, 12, 9));
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const waves = [];
  for (let i = 0; i < 3; i++) {
    waves.push({
      dir: new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5,
      ).normalize(),
      freq: 1.2 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      amp: 0.08 + Math.random() * 0.1,
    });
  }
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.copy(v).normalize();
    let d = 0;
    for (const w of waves) d += w.amp * Math.sin(n.dot(w.dir) * w.freq + w.phase);
    v.multiplyScalar(1 + d);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// 5. Fancy cluster: several distorted lobes in a bent, knobby chain.
function doubleLobe(size) {
  const lobes = [
    { x: -0.52, y: -0.06, z: 0.00, r: 0.62, d: 0.20 },
    { x: 0.02, y: 0.16, z: 0.10, r: 0.48, d: 0.24 },
    { x: 0.48, y: 0.02, z: -0.12, r: 0.42, d: 0.26 },
    { x: -0.06, y: 0.52, z: 0.14, r: 0.26, d: 0.30 },
  ];
  const parts = lobes.map((l) => {
    const geo = distort(weld(new THREE.IcosahedronGeometry(size * l.r, 0)), l.d);
    scaleShape(
      geo,
      1 + (Math.random() - 0.5) * 0.45,
      0.92 + Math.random() * 0.30,
      1 + (Math.random() - 0.5) * 0.45,
    );
    geo.translate(size * l.x, size * l.y, size * l.z);
    return geo;
  });
  const geo = mergeGeometries(parts, false);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

const SHAPE_BUILDERS = [boulder, shard, chunk, potato, doubleLobe];

const TEX_DIR = new URL("t-meteor/", import.meta.url);

// Spherical UVs with per-triangle wrap-seam correction. Positions are copied
// untouched, so the mesh stays crack-free; only UV copies differ at the seam.
function withSphericalUV(geo) {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const pos = src.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const len = v.length() || 1;
    uv[i * 2] = 0.5 + Math.atan2(v.z, v.x) / (Math.PI * 2);
    uv[i * 2 + 1] =
      0.5 - Math.asin(THREE.MathUtils.clamp(v.y / len, -1, 1)) / Math.PI;
  }

  for (let t = 0; t < pos.count; t += 3) {
    const u0 = uv[t * 2];
    const u1 = uv[(t + 1) * 2];
    const u2 = uv[(t + 2) * 2];
    if (Math.max(u0, u1, u2) - Math.min(u0, u1, u2) > 0.5) {
      if (u0 < 0.5) uv[t * 2] += 1;
      if (u1 < 0.5) uv[(t + 1) * 2] += 1;
      if (u2 < 0.5) uv[(t + 2) * 2] += 1;
    }
  }

  src.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  src.computeBoundingSphere();
  return src;
}

export class Meteors {
  constructor({ scene, camera, count = 60, radius = 500 } = {}) {
    this.scene = scene;
    this.camera = camera;
    this.count = count;
    this.radius = radius;
    this.items = [];

    const loader = new THREE.TextureLoader();
    this.materials = SHAPE_BUILDERS.map((_, i) => {
      const map = loader.load(
        new URL(`meteor-${i + 1}.jpg`, TEX_DIR).href,
      );
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.anisotropy = 8;
      return new THREE.MeshStandardMaterial({
        map,
        roughness: 0.9,
        metalness: 0.1,
        flatShading: true,
        emissive: 0x221100,
        emissiveIntensity: 0.3,
      });
    });
  }

  createOne(shapeIndex = this.items.length % SHAPE_COUNT) {
    const size = 3 + Math.random() * 12;
    const geo = withSphericalUV(SHAPE_BUILDERS[shapeIndex](size));
    geo.computeBoundingSphere();
    const radius = geo.boundingSphere.radius;

    const mesh = new THREE.Mesh(geo, this.materials[shapeIndex]);
    mesh.rotation.set(
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2,
      Math.random() * Math.PI * 2,
    );
    mesh.userData.shape = shapeIndex;
    mesh.userData.spin = new THREE.Vector3(
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
    );
    mesh.userData.size = radius;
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
