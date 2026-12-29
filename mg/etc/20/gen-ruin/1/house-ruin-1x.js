/* house-ruin-1.js — генератор руин, поколение 1 (эталонная реализация для переключателя).
 * Панельный корпус: стеки панелей + плиты по углам. Грубая блочная руина, БЕЗ лестниц.
 * Контракт (общий с house-ruin-2.js):
 *   export generateRuin({ textures, seed, floors, destruction, rubble, quality }) →
 *   { group, stats:{name,bricks,debris,floorsTotal,floorsSurvived,areaM2,stairFloor,stairSteps,built,abandoned},
 *     meta:{fire,focusY,radius,holes,windows}, dispose() }
 * Текстуры принадлежат фабрике — dispose() их не трогает.
 * Замените этот файл своим house-ruin-1.js с тем же контрактом — переключатель подхватит.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, hashString, ValueNoise } from './gen-textures.js';

export const RUIN_API = 1;
export const RUIN_ID = 'house-ruin-1';
export const RUIN_LABEL = 'V1 · ПАНЕЛЬ';

const FH = 3.0, PW = 1.5, T = 0.3;

function boxUV(geo, w, h, d, tile, ou = 0, ov = 0) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = dims[f];
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * fw / tile + ou, uv.getY(k) * fh / tile + ov);
    }
  }
  return geo;
}
function place(geo, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

export function generateRuin(ctx) {
  const { textures, seed, floors, destruction, rubble, quality } = ctx;
  const rand = mulberry32((hashString('ruin1') ^ seed) >>> 0);
  const noise = new ValueNoise(mulberry32((hashString('ruin1:n') ^ seed) >>> 0));
  const W = 12, D = 7.5;
  const geos = [], mats = [];
  const group = new THREE.Group();
  group.name = 'ruin-v1';

  const conc = textures.get('concrete'), plas = textures.get('plaster'),
        grav = textures.get('gravel'), rust = textures.get('rust'),
        sand = textures.get('sand'), grass = textures.get('grass');
  const concMat = new THREE.MeshStandardMaterial({ map: conc.map, bumpMap: conc.bumpMap, bumpScale: 0.03, roughness: 0.92 });
  const plasMat = new THREE.MeshStandardMaterial({ map: plas.map, bumpMap: plas.bumpMap, bumpScale: 0.02, roughness: 0.95 });
  const gravMat = new THREE.MeshStandardMaterial({ map: grav.map, bumpMap: grav.bumpMap, bumpScale: 0.05, roughness: 1 });
  const rustMat = new THREE.MeshStandardMaterial({ map: rust.map, bumpMap: rust.bumpMap, bumpScale: 0.02, roughness: 0.62, metalness: 0.55 });
  const sandMat = new THREE.MeshStandardMaterial({ map: sand.map, bumpMap: sand.bumpMap, bumpScale: 0.02, roughness: 1 });
  const grassMat = new THREE.MeshStandardMaterial({ map: grass.map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
  const coalMat = new THREE.MeshStandardMaterial({ color: 0x0a0503, emissive: 0xff5a1a, emissiveIntensity: 2.2 });
  mats.push(concMat, plasMat, gravMat, rustMat, sandMat, grassMat, coalMat);

  /* стеки панелей по периметру: высота стека от сида → ничего не висит */
  const stacks = [];
  const walls = [
    { x0: -W / 2, z: D / 2 - T / 2, dx: 1, dz: 0, n: 8, out: [0, 0, 1] },
    { x0: W / 2, z: -D / 2 + T / 2, dx: -1, dz: 0, n: 8, out: [0, 0, -1] },
    { x0: -W / 2 + T / 2, z: D / 2 - T, dx: 0, dz: -1, n: 5, out: [-1, 0, 0] },
    { x0: W / 2 - T / 2, z: -D / 2 + T, dx: 0, dz: 1, n: 5, out: [1, 0, 0] },
  ];
  const concParts = [], plasParts = [];
  let panelCount = 0;
  for (let wi = 0; wi < walls.length; wi++) {
    const w = walls[wi];
    for (let c = 0; c < w.n; c++) {
      const n = noise.fbm((wi * 8 + c) / 26, 0.31, 4);
      let h = floors * (1 - destruction * (0.3 + 1.1 * n));
      h = Math.max(destruction > 0.9 ? 0 : 0.2, Math.min(floors, h));
      const full = Math.floor(h), frac = h - full;
      const cxp = w.x0 + w.dx * (c + 0.5) * PW;
      const czp = w.z + w.dz * (c + 0.5) * PW;
      const ry = w.dx !== 0 ? 0 : Math.PI / 2;
      stacks.push({ x: cxp, z: czp, h, wi });
      const list = rand() < 0.55 ? plasParts : concParts;
      for (let f = 0; f < full + 1; f++) {
        const part = f === full ? (frac > 0.25 ? frac : 0) : 1;
        if (!part) continue;
        const y0 = f * FH, ph = FH * part;
        const mk = (bw, bh, ox, oy) => {
          const g = boxUV(new THREE.BoxGeometry(bw, bh, T), bw, bh, T, 4.8, rand(), rand());
          place(g, cxp + w.dx * ox, y0 + oy + bh / 2, czp + w.dz * ox, 0, ry, 0);
          list.push(g);
        };
        if (part > 0.95 && f > 0 || (part > 0.95 && f === 0 && c % 3 !== 1)) {
          /* панель с окном: подоконная часть, перемычка, простенки */
          mk(PW, 0.9, 0, 0);
          mk(PW, 0.55, 0, FH - 0.55);
          mk(0.33, 1.55, -(PW / 2 - 0.165), 0.9);
          mk(0.33, 1.55, PW / 2 - 0.165, 0.9);
        } else {
          mk(PW, ph, 0, 0);
        }
        panelCount++;
      }
    }
  }
  /* плиты: регион жив, если ≥3 угловых стека дотянулись до уровня */
  const nx = 2, nz = 2;
  const rx0 = -W / 2 + T, rx1 = W / 2 - T, rz0 = -D / 2 + T, rz1 = D / 2 - T;
  const nearStack = (x, z) => {
    let best = null, bd = 1e9;
    for (const s of stacks) { const d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < bd) { bd = d; best = s; } }
    return best ? best.h : 0;
  };
  const holes = [];
  let floorsSurvived = 0;
  for (let f = 1; f <= floors; f++) {
    let okCount = 0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x0 = rx0 + (rx1 - rx0) * i / nx, x1 = rx0 + (rx1 - rx0) * (i + 1) / nx;
      const z0 = rz0 + (rz1 - rz0) * j / nz, z1 = rz0 + (rz1 - rz0) * (j + 1) / nz;
      const corners = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]];
      let sup = 0;
      for (const [x, z] of corners) if (nearStack(x, z) >= f - 0.05) sup++;
      const ok = sup >= 3 && rand() > destruction * 0.12;
      const w = x1 - x0, d = z1 - z0;
      if (ok) {
        const g = boxUV(new THREE.BoxGeometry(w, 0.22, d), w, 0.22, d, 4.8, rand(), rand());
        place(g, (x0 + x1) / 2, f * FH - 0.11, (z0 + z1) / 2);
        concParts.push(g);
        okCount++;
      } else if (f === floors) {
        holes.push(new THREE.Vector3((x0 + x1) / 2, f * FH, (z0 + z1) / 2));
      }
    }
    if (okCount >= 2) floorsSurvived++;
  }
  /* цокольный пол — всегда на земле */
  {
    const g = boxUV(new THREE.BoxGeometry(W - 0.2, 0.15, D - 0.2), W, 0.15, D, 4.8, 0.2, 0.7);
    place(g, 0, 0.075, 0);
    concParts.push(g);
  }

  /* завалы */
  const budget = Math.round(({ low: 450, medium: 950, high: 1500 }[quality] || 950) * rubble * (0.3 + destruction));
  const chunkGeo = boxUV(new THREE.BoxGeometry(0.42, 0.3, 0.36), 0.42, 0.3, 0.36, 4.8, 0.3, 0.1);
  const chunks = new THREE.InstancedMesh(chunkGeo, concMat, Math.max(1, budget));
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const piles = [];
  for (let i = 0; i < 5; i++) {
    const s = stacks[(rand() * stacks.length) | 0];
    piles.push({ x: s.x + (rand() - 0.5) * 2, z: s.z + (rand() < 0.5 ? 1 : -1) * (1 + rand()), r: 1.2 + rand() * 1.6, h: 0.3 + destruction * 0.7 });
  }
  let ci = 0;
  for (let i = 0; i < budget; i++) {
    const p = piles[(rand() * piles.length) | 0];
    const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * p.r;
    const x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr;
    const ph = p.h * Math.max(0, 1 - rr / p.r);
    const sc = 0.35 + rand() * 0.8;
    dummy.position.set(x, ph * 0.8 + 0.15 * sc + 0.02, z);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    chunks.setMatrixAt(ci, dummy.matrix);
    chunks.setColorAt(ci, col.setHSL(0.08, 0.06, 0.4 + rand() * 0.25));
    ci++;
  }
  chunks.count = ci;
  chunks.instanceMatrix.needsUpdate = true;
  if (chunks.instanceColor) chunks.instanceColor.needsUpdate = true;
  chunks.castShadow = chunks.receiveShadow = true;
  if (chunks.computeBoundingSphere) chunks.computeBoundingSphere();
  group.add(chunks);
  geos.push(chunkGeo);
  const gravParts = [];
  for (const p of piles) {
    const g = new THREE.ConeGeometry(p.r, p.h, 10);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * p.r * 4, uv.getY(k) * p.h * 3);
    place(g, p.x, p.h / 2, p.z);
    gravParts.push(g);
  }

  /* бочка с костром */
  const bx = -W / 2 + 1.4, bz = D / 2 + 1.7;
  const rustParts = [];
  {
    const g = new THREE.CylinderGeometry(0.32, 0.32, 0.9, 14);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 1.7, uv.getY(k) * 0.75);
    place(g, bx, 0.45, bz);
    rustParts.push(g);
  }
  const coal = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 12), coalMat);
  coal.position.set(bx, 0.82, bz);
  group.add(coal);
  geos.push(coal.geometry);

  /* наносы песка */
  const sandParts = [];
  for (let i = 0; i < 3; i++) {
    const r = 0.9 + rand() * 0.9;
    const g = new THREE.SphereGeometry(r, 12, 8);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * r * 2.4, uv.getY(k) * r * 1.2);
    g.applyMatrix4(new THREE.Matrix4().makeScale(1, 0.16, 1));
    place(g, -W / 2 + rand() * W, r * 0.09, D / 2 + 0.5 + rand() * 0.6);
    sandParts.push(g);
  }
  /* трава */
  const tuftGeo = mergeGeometries([
    place(new THREE.PlaneGeometry(0.55, 0.5), 0, 0.25, 0),
    place(new THREE.PlaneGeometry(0.55, 0.5), 0, 0.25, 0, 0, Math.PI / 2, 0),
  ]);
  const tuftN = { low: 90, medium: 160, high: 240 }[quality] || 160;
  const tufts = new THREE.InstancedMesh(tuftGeo, grassMat, tuftN);
  for (let i = 0; i < tuftN; i++) {
    const a = rand() * Math.PI * 2, rr = W / 2 + 0.8 + rand() * 8;
    dummy.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr * 0.8);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.setScalar(0.7 + rand() * 0.9);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
    tufts.setColorAt(i, col.setHSL(0.19 + rand() * 0.07, 0.32, 0.3 + rand() * 0.16));
  }
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  tufts.receiveShadow = true;
  if (tufts.computeBoundingSphere) tufts.computeBoundingSphere();
  group.add(tufts);
  geos.push(tuftGeo);

  /* сборка merged-мешей */
  const mergeInto = (parts, mat, cast = true) => {
    if (!parts.length) return;
    const merged = mergeGeometries(parts, false);
    parts.forEach(g => g.dispose());
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    group.add(mesh);
    geos.push(merged);
  };
  mergeInto(concParts, concMat);
  mergeInto(plasParts, plasMat);
  mergeInto(gravParts, gravMat);
  mergeInto(rustParts, rustMat);
  mergeInto(sandParts, sandMat);

  const h1 = hashString('y1' + seed), h2 = hashString('y2' + seed);
  const built = 1955 + h1 % 20;
  const names = ['ПАНЕЛЬНЫЙ КОРПУС', 'СЕКЦИЯ Б-2', 'ОБЩЕЖИТИЕ КОРИДОРНОГО ТИПА', 'ПРОМБАЗА 17'];
  return {
    group,
    stats: {
      name: names[h1 % names.length] + ' · УЧАСТОК ' + (seed % 97),
      bricks: 0,
      debris: ci,
      floorsTotal: floors,
      floorsSurvived,
      areaM2: W * D,
      stairFloor: 0,
      stairSteps: 0,
      built,
      abandoned: Math.min(2023, built + 25 + h2 % 30),
      panels: panelCount,
    },
    meta: {
      fire: new THREE.Vector3(bx, 1.0, bz),
      focusY: floors * FH * 0.45,
      radius: Math.max(W, D) * 0.8,
      holes,
      windows: [],
    },
    dispose() {
      geos.forEach(g => g.dispose());
      mats.forEach(m => m.dispose());
    },
  };
}