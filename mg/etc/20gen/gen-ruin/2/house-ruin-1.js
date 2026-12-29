/* house-ruin-1.js — генератор руин, поколение 1 (панельный корпус).
 * Исправлено: плиты только по уцелевшим кромкам стен (без висячих крыш);
 * добавлена наружная бетонная лестница на верхние этажи (колонны от земли,
 * сплошная цепь опор, обрыв выше разрушения).
 * Контракт — идентичен house-ruin-2.js.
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
  geo.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1)));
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

  /* стеки панелей по периметру */
  const stacks = [];
  const walls = [
    { x0: -W / 2, z: D / 2 - T / 2, dx: 1, dz: 0, n: 8 },
    { x0: W / 2, z: -D / 2 + T / 2, dx: -1, dz: 0, n: 8 },
    { x0: -W / 2 + T / 2, z: D / 2 - T, dx: 0, dz: -1, n: 5 },
    { x0: W / 2 - T / 2, z: -D / 2 + T, dx: 0, dz: 1, n: 5 },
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
      const cxp = w.x0 + w.dx * (c + 0.5) * PW, czp = w.z + w.dz * (c + 0.5) * PW;
      const ry = w.dx !== 0 ? 0 : Math.PI / 2;
      stacks.push({ x: cxp, z: czp, h });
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
        const isDoor = wi === 2 && c === 0 && part > 0.95;   // дверь наружной лестницы
        if (isDoor) {
          mk(PW, 0.55, 0, FH - 0.55);
          mk(0.33, FH - 0.55, -(PW / 2 - 0.165), 0);
          mk(0.33, FH - 0.55, PW / 2 - 0.165, 0);
        } else if (part > 0.95 && (f > 0 || c % 3 !== 1)) {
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

  /* плиты: опора — ≥2 стека вдоль одной полной кромки региона */
  const nx = 2, nz = 2;
  const rx0 = -W / 2 + T, rx1 = W / 2 - T, rz0 = -D / 2 + T, rz1 = D / 2 - T;
  const edgeOK = (x0, x1, z0, z1, f) => {
    const edges = [[x0, x1, z1, z1], [x0, x1, z0, z0], [x0, x0, z0, z1], [x1, x1, z0, z1]];
    for (const [ex0, ex1, ez0, ez1] of edges) {
      let sup = 0;
      for (const s of stacks)
        if (s.h >= f - 0.05 && s.x >= ex0 - 0.35 && s.x <= ex1 + 0.35 && s.z >= ez0 - 0.35 && s.z <= ez1 + 0.35) sup++;
      if (sup >= 2) return true;
    }
    return false;
  };
  const holes = [];
  let floorsSurvived = 0;
  for (let f = 1; f <= floors; f++) {
    let okCount = 0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x0 = rx0 + (rx1 - rx0) * i / nx, x1 = rx0 + (rx1 - rx0) * (i + 1) / nx;
      const z0 = rz0 + (rz1 - rz0) * j / nz, z1 = rz0 + (rz1 - rz0) * (j + 1) / nz;
      const ok = edgeOK(x0, x1, z0, z1, f) && rand() > destruction * 0.12;
      const w = x1 - x0, d = z1 - z0;
      if (ok) {
        concParts.push(place(boxUV(new THREE.BoxGeometry(w, 0.22, d), w, 0.22, d, 4.8, rand(), rand()),
          (x0 + x1) / 2, f * FH - 0.11, (z0 + z1) / 2));
        okCount++;
      } else if (f === floors) holes.push(new THREE.Vector3((x0 + x1) / 2, f * FH, (z0 + z1) / 2));
    }
    if (okCount >= 2) floorsSurvived++;
  }
  concParts.push(place(boxUV(new THREE.BoxGeometry(W - 0.2, 0.15, D - 0.2), W, 0.15, D, 4.8, 0.2, 0.7), 0, 0.075, 0));

  /* ================= наружная лестница (левый торец) ================= */
  const stair = { steps: 0, topReach: 0 };
  const run = 4.7 / 8, rise = FH / 16, stepDepth = run + 0.12;
  const laneA = -W / 2 - 1.72, laneB = -W / 2 - 0.62, laneW = 1.05;
  const landX = -W / 2 - 1.225, landW = 2.35;
  const struct = [true], reach = [true];
  let midColH = 0, topColH = 0;
  const addStep = (x, z, yBase, i) => {
    const h = rise + 0.14;
    concParts.push(place(boxUV(new THREE.BoxGeometry(laneW, h, stepDepth), laneW, h, stepDepth, 4.8, rand(), rand()),
      x, yBase + i * rise - 0.14 + h / 2, z));
    stair.steps++;
  };
  const addCol = (x, z, bot, top) => {
    const h = top - bot;
    concParts.push(place(boxUV(new THREE.BoxGeometry(0.24, h, 0.24), 0.24, h, 0.24, 4.8, 0, rand()), x, bot + h / 2, z));
  };
  for (let f = 1; f < floors; f++) {
    const base = (f - 1) * FH, prev = struct[f - 1];
    const colOK = prev && rand() > destruction * 0.45 - 0.05;
    const midOK = colOK && rand() > destruction * 0.3 - 0.05;
    const fA = midOK;
    const fB = midOK && rand() > destruction * 0.35 - 0.05;
    let crumble = 0;
    if (fB && destruction > 0.45 && rand() < destruction * 0.35) crumble = 2 + ((rand() * 3) | 0);
    const topOK = colOK && (fB || rand() > 0.6);
    struct[f] = topOK;
    reach[f] = topOK && fB && crumble === 0 && reach[f - 1];
    if (midOK) {
      const h = base + FH / 2 - 0.16;
      if (h > midColH + 0.01) {
        for (const x of [-W / 2 - 2.25, -W / 2 - 0.25]) addCol(x, -2.8, midColH - 0.05, h);
        midColH = h;
      }
      concParts.push(place(boxUV(new THREE.BoxGeometry(landW, 0.16, 1.25), landW, 0.16, 1.25, 4.8, rand(), rand()),
        landX, base + FH / 2 - 0.08, -2.825));
    }
    if (topOK) {
      const h = f * FH - 0.16;
      if (h > topColH + 0.01) {
        for (const x of [-W / 2 - 2.25, -W / 2 - 0.25]) addCol(x, 2.8, topColH - 0.05, h);
        topColH = h;
      }
      concParts.push(place(boxUV(new THREE.BoxGeometry(landW, 0.16, 1.25), landW, 0.16, 1.25, 4.8, rand(), rand()),
        landX, f * FH - 0.08, 2.825));
    }
    if (fA) for (let i = 0; i < 8; i++) addStep(laneA, 2.35 - (i + 0.5) * run, base, i);
    if (fB) for (let i = 0; i < 8 - crumble; i++) addStep(laneB, -2.35 + (i + 0.5) * run, base + FH / 2, i);
    if (reach[f]) stair.topReach = f;
  }

  /* ================= завалы ================= */
  const budget = Math.round(({ low: 450, medium: 950, high: 1500 }[quality] || 950) * rubble * (0.3 + destruction));
  const chunkGeo = boxUV(new THREE.BoxGeometry(0.42, 0.3, 0.36), 0.42, 0.3, 0.36, 4.8, 0.3, 0.1);
  const chunks = new THREE.InstancedMesh(chunkGeo, concMat, Math.max(1, budget));
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const piles = [];
  for (let i = 0; i < 5; i++) {
    const s = stacks[(rand() * stacks.length) | 0];
    piles.push({ x: s.x + (rand() - 0.5) * 2, z: s.z + (rand() < 0.5 ? 1 : -1) * (1 + rand()), r: 1.2 + rand() * 1.6, h: 0.3 + destruction * 0.7 });
  }
  for (let i = 0; i < budget; i++) {
    const p = piles[(rand() * piles.length) | 0];
    const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * p.r;
    const sc = 0.35 + rand() * 0.8;
    dummy.position.set(p.x + Math.cos(a) * rr, p.h * Math.max(0, 1 - rr / p.r) * 0.8 + 0.15 * sc, p.z + Math.sin(a) * rr);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    chunks.setMatrixAt(i, dummy.matrix);
    chunks.setColorAt(i, col.setHSL(0.08, 0.06, 0.4 + rand() * 0.25));
  }
  chunks.count = budget;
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
    gravParts.push(place(g, p.x, p.h / 2, p.z));
  }

  /* бочка, песок, трава */
  const bx = -W / 2 + 1.4, bz = D / 2 + 1.7;
  const rustParts = [];
  {
    const g = new THREE.CylinderGeometry(0.32, 0.32, 0.9, 14);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 1.7, uv.getY(k) * 0.75);
    rustParts.push(place(g, bx, 0.45, bz));
  }
  const coal = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 12), coalMat);
  coal.position.set(bx, 0.82, bz);
  group.add(coal);
  geos.push(coal.geometry);
  const sandParts = [];
  for (let i = 0; i < 3; i++) {
    const r = 0.9 + rand() * 0.9;
    const g = new THREE.SphereGeometry(r, 12, 8);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * r * 2.4, uv.getY(k) * r * 1.2);
    g.applyMatrix4(new THREE.Matrix4().makeScale(1, 0.16, 1));
    sandParts.push(place(g, -W / 2 + rand() * W, r * 0.09, D / 2 + 0.5 + rand() * 0.6));
  }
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

  const mergeInto = (parts, mat) => {
    if (!parts.length) return;
    const merged = mergeGeometries(parts, false);
    parts.forEach(g => g.dispose());
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = mesh.receiveShadow = true;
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
      bricks: 0, debris: budget,
      floorsTotal: floors, floorsSurvived, areaM2: W * D,
      stairFloor: floors > 1 && stair.topReach > 0 ? stair.topReach + 1 : 0,
      stairSteps: stair.steps,
      built, abandoned: Math.min(2023, built + 25 + h2 % 30),
      panels: panelCount,
    },
    meta: {
      fire: new THREE.Vector3(bx, 1.0, bz),
      focusY: floors * FH * 0.45,
      radius: Math.max(W, D) * 0.8,
      holes, windows: [],
    },
    dispose() { geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose()); },
  };
}