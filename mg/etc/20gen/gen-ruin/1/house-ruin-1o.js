// ============================================================================
// house-ruin.js — генерация разрушенного здания по сиду.
// Кладка проходит проверку опоры (никаких висящих кирпичей), перекрытия и
// кровля опираются на уцелевшие стены, лестничные марши ведут на верхние этажи.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, ValueNoise } from './gen-textures.js';

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);

function mergeGeos(arr) {
  if (!arr.length) return null;
  const norm = arr.map(g => g.index ? g.toNonIndexed() : g);
  const merged = mergeGeometries(norm, false);
  norm.forEach((g, i) => { if (g !== arr[i]) g.dispose(); arr[i].dispose(); });
  return merged;
}
function addBox(list, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1)
  );
  g.applyMatrix4(m); list.push(g);
}
function addSlopedBox(list, w, h, from, to, extra = 0.15, down = 0) {
  const dir = to.clone().sub(from);
  const len = dir.length() + extra; dir.normalize();
  const g = new THREE.BoxGeometry(w, h, len);
  const mid = from.clone().add(to).multiplyScalar(0.5); mid.y -= down;
  g.applyMatrix4(new THREE.Matrix4().compose(mid,
    new THREE.Quaternion().setFromUnitVectors(FWD, dir), new THREE.Vector3(1, 1, 1)));
  list.push(g);
}

export function generateRuin({ seed = 1, floors = 3, destruction = 0.55, size = 1, rubble = 0.8, mats }) {
  const rand = mulberry32(seed >>> 0);
  const noise = new ValueNoise(mulberry32((seed ^ 0x9e3779b9) >>> 0));
  const group = new THREE.Group();
  group.name = 'ruin-' + seed;
  const internalMats = [];
  const own = m => { internalMats.push(m); return m; };

  // --- габариты ---
  const W = (7 + rand() * 4) * size;
  const D = (6 + rand() * 3) * size;
  const F = clamp(Math.round(floors), 1, 4);
  const floorH = 3.0, H = F * floorH;
  const BL = 0.46, BH = 0.22, BD = 0.24, cell = 0.48, cellY = 0.24;
  const rows = Math.floor(H / cellY);

  const terrainH = (x, z) => {
    const r = Math.hypot(x, z), flat = smoothstep(8, 24, r);
    return (noise.at(x * 0.045 + 40, z * 0.045 + 40, 256) - 0.5) * 1.7 * flat
         + (noise.at(x * 0.35 + 9, z * 0.35 + 9, 256) - 0.5) * 0.22 * flat;
  };

  // --- план лестничной клетки (задний-левый угол) ---
  const stair = (() => {
    const sw = 2.05, laneW = 0.95;
    const xL = -W / 2 + BD + 0.18, zB = -D / 2 + BD + 0.18;
    const landL = 1.05;
    const qd = D / 2 - 0.2;
    const run = clamp(qd - landL - 0.35, 1.55, 2.5);
    const tread = run / 8;
    const sl = landL + run;
    return { sw, laneW, xL, zB, landL, run, tread, sl, x1: xL + sw, z1: zB + sl };
  })();

  // --- стены и проёмы ---
  const mkWall = (axis, len, fixed, rotY, out, interior = false, center = 0) => {
    const collapse = clamp(destruction * (0.5 + rand() * 0.85), 0, 1);
    const phase = rand() * 90;
    const w = { axis, len, fixed, rotY, out, interior, center, collapse, phase, openings: [], breach: null };
    const profile = s => {
      const u = (s + len / 2) / len;
      const base = H * (1 - collapse) * (0.72 + 0.55 * noise.at(u * 3 + phase, phase * 0.7, 256));
      const corner = H * 0.22 * (Math.exp(-Math.pow((s + len / 2) / 1.2, 2)) + Math.exp(-Math.pow((len / 2 - s) / 1.2, 2)));
      return base + corner;
    };
    w.profile = profile;
    let sum = 0; for (let i = 0; i < 9; i++) sum += profile(-len / 2 + (i + 0.5) * len / 9);
    w.meanLimit = sum / 9;
    // есть ли материал стены в точке (s — вдоль стены, y — высота)
    w.solidAt = (s, y) => {
      if (s < -len / 2 || s > len / 2 || y > profile(s)) return false;
      if (w.breach && Math.hypot(s - w.breach.s, y - w.breach.y) < w.breach.r * 0.95) return false;
      return true;
    };
    if (!interior) {
      if (destruction > 0.35 && rand() < 0.75)
        w.breach = { s: (rand() - 0.5) * len * 0.6, y: 0.8 + rand() * Math.min(H * 0.5, 3.5), r: 0.9 + rand() * 1.5 };
      const bays = Math.max(1, Math.round(len / 2.4));
      for (let b = 0; b < bays; b++) {
        const cs = -len / 2 + (b + 0.5) * len / bays;
        for (let f = 0; f < F; f++) {
          if (rand() < 0.85) w.openings.push({ s0: cs - 0.58, s1: cs + 0.58, y0: f * floorH + 0.95, y1: f * floorH + 2.3, door: false, cs });
        }
      }
    }
    return w;
  };
  const walls = [
    mkWall('x', W, D / 2, 0, [0, 0, 1]),
    mkWall('x', W, -D / 2, Math.PI, [0, 0, -1]),
    mkWall('z', D - 2 * BD, -W / 2, Math.PI / 2, [-1, 0, 0]),
    mkWall('z', D - 2 * BD, W / 2, Math.PI / 2, [1, 0, 0]),
  ];
  // внутренняя стена — правее лестничной клетки
  {
    let len = 3.2 + rand() * 2.2;
    const avail = W / 2 - 0.35 - (stair.x1 + 0.25);
    len = Math.min(len, avail);
    if (len >= 1.8) walls.push(mkWall('x', len, (rand() - 0.5) * D * 0.4, 0, [0, 0, 1], true, W / 2 - 0.35 - len / 2));
  }
  const front = walls[0];
  front.openings = front.openings.filter(o => !(o.y0 < 2.4 && Math.abs(o.cs) < 1.2));
  front.openings.push({ s0: -0.65, s1: 0.65, y0: 0.02, y1: 2.27, door: true, cs: 0 });

  // --- кладка: сетка → проверка опоры → инстансы ---
  const brickGeo = new THREE.BoxGeometry(BL, BH, BD);
  let alloc = 0;
  for (const w of walls) alloc += (Math.ceil(w.len / cell) + 1) * rows;
  const wallMesh = new THREE.InstancedMesh(brickGeo, mats.brickUnit, alloc);
  const rubbleMesh = new THREE.InstancedMesh(brickGeo, mats.brickUnit, 5200);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  let wi = 0, ri = 0, maxSurviveY = 0;
  const rubProb = Math.min(0.85, rubble * 0.55);
  const MAX_CANTILEVER = 3; // кирпичей вылета от вертикальной опоры

  const brickColor = (y, dusty) => {
    const t = rand();
    if (t < 0.08) col.setHSL(0.07, 0.12, 0.55 + rand() * 0.1);
    else if (t < 0.14) col.setHSL(0.03, 0.5, 0.15 + rand() * 0.05);
    else col.setHSL(0.02 + rand() * 0.045, 0.42 + rand() * 0.25, 0.3 + rand() * 0.16);
    const grime = 0.82 + 0.18 * Math.min(1, y / 2.2);
    col.multiplyScalar(grime * (dusty ? 1.1 : 1));
    if (dusty) col.offsetHSL(0, -0.08, 0.03);
    return col;
  };

  for (const w of walls) {
    const cols = Math.floor(w.len / cell) + 1;
    const alive = new Uint8Array(rows * cols);
    const sOf = (r, c) => -w.len / 2 + c * cell + cell / 2 + (r & 1) * cell / 2;

    // 1) сырая сетка: проёмы, профиль, пролом, рваная кромка
    for (let r = 0; r < rows; r++) {
      const y = r * cellY + BH / 2;
      for (let c = 0; c < cols; c++) {
        const s = sOf(r, c);
        if (s > w.len / 2 - 0.12 || s < -w.len / 2 + 0.1) continue;
        let inOpening = false;
        for (const o of w.openings)
          if (s > o.s0 - 0.04 && s < o.s1 + 0.04 && y > o.y0 - 0.02 && y < o.y1 + 0.02) { inOpening = true; break; }
        if (inOpening) continue;
        const limit = w.profile(s) + (rand() - 0.5) * 0.35;
        if (y >= limit) continue;
        if (w.breach) {
          const db = Math.hypot(s - w.breach.s, y - w.breach.y);
          if (db < w.breach.r * (0.8 + 0.4 * noise.at(s * 2 + 7, y * 2 + 3, 256))) continue;
        }
        if (y > limit - 0.5 && rand() < 0.15) continue;
        alive[r * cols + c] = 1;
      }
    }

    // 2) опора: снизу вверх + ограниченная горизонталь (перемычки над проёмами)
    const sup = new Uint8Array(rows * cols);
    const dist = new Int16Array(rows * cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (!alive[i]) continue;
        if (r === 0) { sup[i] = 1; continue; }
        const b = (r - 1) * cols;
        if (sup[b + c] || (c > 0 && sup[b + c - 1]) || (c < cols - 1 && sup[b + c + 1])) { sup[i] = 1; dist[i] = 0; }
      }
      for (let c = 1; c < cols; c++) { // вылет слева направо
        const i = r * cols + c;
        if (alive[i] && !sup[i] && sup[i - 1] && dist[i - 1] < MAX_CANTILEVER) { sup[i] = 1; dist[i] = dist[i - 1] + 1; }
      }
      for (let c = cols - 2; c >= 0; c--) { // и справа налево
        const i = r * cols + c;
        if (alive[i] && sup[i + 1] && dist[i + 1] < MAX_CANTILEVER) {
          const d = dist[i + 1] + 1;
          if (!sup[i] || d < dist[i]) { sup[i] = 1; dist[i] = d; }
        }
      }
    }

    // 3) эмиссия: опёртые — в стену, остальные — в завал
    for (let r = 0; r < rows; r++) {
      const y = r * cellY + BH / 2;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (!alive[i]) continue;
        const s = sOf(r, c);
        const px = (w.axis === 'x' ? s + w.center : w.fixed);
        const pz = (w.axis === 'x' ? w.fixed : s + w.center);
        if (sup[i]) {
          const limit = w.profile(s);
          dummy.position.set(px, y, pz);
          dummy.rotation.set(0, w.rotY, 0);
          if (y > limit - 0.5) {
            dummy.rotation.z += (rand() - 0.5) * 0.12;
            dummy.rotation.x += (rand() - 0.5) * 0.08;
            dummy.position.y += (rand() - 0.5) * 0.04;
          }
          dummy.updateMatrix();
          wallMesh.setMatrixAt(wi, dummy.matrix);
          wallMesh.setColorAt(wi, brickColor(y, false));
          wi++;
          if (y > maxSurviveY) maxSurviveY = y;
        } else if (ri < 5200 && rand() < rubProb) {
          const inside = rand() < 0.3 ? -1 : 1;
          const d0 = (0.25 + rand() * 2.6 * (0.5 + rubble * 0.6)) * inside;
          const along = (rand() - 0.5) * 1.4;
          const rx0 = px + w.out[0] * d0 + (w.axis === 'x' ? along : 0);
          const rz0 = pz + w.out[2] * d0 + (w.axis === 'z' ? along : 0);
          const pileH = 0.9 * rubble * Math.exp(-Math.pow(Math.abs(d0) - 0.5, 2) / 2.2);
          dummy.position.set(rx0, terrainH(rx0, rz0) + pileH * rand() + BH / 2 + rand() * 0.1, rz0);
          dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
          dummy.updateMatrix();
          rubbleMesh.setMatrixAt(ri, dummy.matrix);
          rubbleMesh.setColorAt(ri, brickColor(0.4, true));
          ri++;
        }
      }
    }
  }
  wallMesh.count = wi; rubbleMesh.count = ri;
  for (const m of [wallMesh, rubbleMesh]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    group.add(m);
  }

  // --- сборные меши по материалам ---
  const concreteGeos = [], woodGeos = [], rustGeos = [], rebarGeos = [], glassGeos = [], sandGeos = [], gravelGeos = [], silGeos = [];
  const glassMat = own(new THREE.MeshStandardMaterial({ color: 0x9fb6c4, transparent: true, opacity: 0.32, roughness: 0.15, metalness: 0.5, side: THREE.DoubleSide, depthWrite: false }));
  const rebarMat = own(new THREE.MeshStandardMaterial({ color: 0x4a352a, roughness: 0.9, metalness: 0.4 }));
  const barkMat = own(new THREE.MeshStandardMaterial({ map: mats.wood.map, color: 0x6b5a48, roughness: 1 }));
  const charMat = own(new THREE.MeshStandardMaterial({ color: 0x1a130e, roughness: 1 }));
  const emberMat = own(new THREE.MeshStandardMaterial({ color: 0x1a0a04, emissive: 0xff5a1f, emissiveIntensity: 2.4, roughness: 1 }));
  const silMat = own(new THREE.MeshBasicMaterial({ color: 0x1a1714 }));

  addBox(concreteGeos, W + 0.5, 0.35, D + 0.5, 0, 0.17, 0);
  addBox(concreteGeos, 1.7, 0.14, 0.5, 0, 0.07, D / 2 + 0.45);
  addBox(concreteGeos, 2.0, 0.14, 0.9, 0, 0.07, D / 2 + 0.65);

  // --- перемычки / рамы / стёкла: только там, где стена уцелела ---
  for (const w of walls) {
    if (w.interior) continue;
    for (const o of w.openings) {
      const ow = o.s1 - o.s0, oh = o.y1 - o.y0, cs = o.cs, cy = (o.y0 + o.y1) / 2;
      const wx = w.axis === 'x' ? cs : w.fixed, wz = w.axis === 'x' ? w.fixed : cs;
      if (w.solidAt(o.s0 - 0.3, o.y1 + 0.08) && w.solidAt(o.s1 + 0.3, o.y1 + 0.08))
        addBox(concreteGeos, ow + 0.3, 0.16, BD + 0.06, wx, o.y1 + 0.08, wz, 0, w.rotY, 0);
      const framed = w.solidAt(o.s0 - 0.2, cy) && w.solidAt(o.s1 + 0.2, cy) && w.solidAt(cs, o.y1 + 0.2);
      if (!o.door && framed && rand() < 0.45) {
        const tilt = (rand() - 0.5) * 0.14;
        const fw = ow - 0.06, fh = oh - 0.06;
        const parts = [];
        addBox(parts, 0.07, fh, 0.07, -fw / 2, 0, 0);
        addBox(parts, 0.07, fh, 0.07, fw / 2, 0, 0);
        addBox(parts, fw, 0.07, 0.07, 0, fh / 2, 0);
        addBox(parts, fw, 0.07, 0.07, 0, -fh / 2, 0);
        if (rand() < 0.5) addBox(parts, 0.05, fh, 0.05, 0, 0, 0);
        const frameM = new THREE.Matrix4().compose(
          new THREE.Vector3(wx, cy, wz),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, w.rotY, tilt)),
          new THREE.Vector3(1, 1, 1));
        for (const g of parts) { g.applyMatrix4(frameM); woodGeos.push(g); }
        if (rand() < 0.7) {
          const tris = [
            [-fw / 2, -fh / 2, -fw / 2 + 0.34, -fh / 2, -fw / 2, -fh / 2 + 0.5],
            [fw / 2, fh / 2, fw / 2 - 0.4, fh / 2, fw / 2, fh / 2 - 0.3],
            [fw / 2, -fh / 2, fw / 2 - 0.28, -fh / 2, fw / 2, -fh / 2 + 0.36],
          ];
          const nt = 1 + (rand() * 3) | 0, pos = [];
          const v = new THREE.Vector3();
          for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) {
            v.set(tris[i][k * 2], tris[i][k * 2 + 1], 0).applyMatrix4(frameM);
            pos.push(v.x, v.y, v.z);
          }
          const gg = new THREE.BufferGeometry();
          gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          gg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
          gg.computeVertexNormals();
          glassGeos.push(gg);
        }
      }
    }
  }

  // --- дверь: навешена только на уцелевшие косяки, иначе прислонена ---
  if (rand() < 0.8) {
    const dg = new THREE.BoxGeometry(1.2, 2.15, 0.06);
    const jambs = front.solidAt(-0.85, 2.3) && front.solidAt(0.85, 2.3);
    if (jambs && rand() < 0.5) {
      dg.translate(0.6, 0, 0);
      const m = new THREE.Matrix4().makeRotationY(0.5 + rand() * 0.7);
      m.setPosition(-0.65, 1.13, D / 2);
      dg.applyMatrix4(m);
    } else {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(1.6 + rand(), 1.05, D / 2 + 0.45),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.28, (rand() - 0.5) * 0.6, 0.05)),
        new THREE.Vector3(1, 1, 1));
      dg.applyMatrix4(m);
    }
    woodGeos.push(dg);
  }

  // --- перекрытия: квадрант живёт только на уцелевших кромках стен ---
  const edgeSupport = (wall, s0, s1, y) => {
    const a = Math.max(s0, -wall.len / 2 + 0.1), b = Math.min(s1, wall.len / 2 - 0.1);
    if (b <= a) return 0;
    let ok = 0; const n = 7;
    for (let i = 0; i < n; i++) if (wall.solidAt(lerp(a, b, (i + 0.5) / n), y + 0.05)) ok++;
    return ok / n;
  };
  const slabInfo = [];
  const slabKey = (f, ix, iz) => `${f}:${ix}:${iz}`;
  const slabMap = new Map();
  for (let f = 1; f <= F; f++) {
    const y = f * floorH, isRoof = f === F;
    for (let ix = 0; ix < 2; ix++) for (let iz = 0; iz < 2; iz++) {
      const cw = W / 2 - 0.2, cd = D / 2 - 0.2;
      const cx = (ix - 0.5) * W / 2, cz = (iz - 0.5) * D / 2;
      const xWall = ix === 0 ? walls[2] : walls[3];
      const zWall = iz === 0 ? walls[1] : walls[0];
      const sx = edgeSupport(xWall, cz - cd / 2, cz + cd / 2, y);
      const sz = edgeSupport(zWall, cx - cw / 2, cx + cw / 2, y);
      const supported = (sx >= 0.5 && sz >= 0.5) || (sx >= 0.85 && sz >= 0.25) || (sz >= 0.85 && sx >= 0.25);
      let exists = supported && rand() > destruction * (isRoof ? 0.8 : 0.45);
      if (f === 1 && ix === 0 && iz === 0 && F >= 2 && supported) exists = true; // лестничный пролёт
      const rec = { f, ix, iz, exists, supported, cx, cz, y, cw, cd };
      slabInfo.push(rec); slabMap.set(slabKey(f, ix, iz), rec);
    }
  }
  const slabExists = (f, ix, iz) => !!slabMap.get(slabKey(f, ix, iz))?.exists;
  // непрерывная лестничная цепь
  for (let f = 2; f < F; f++) {
    const cur = slabMap.get(slabKey(f, 0, 0)), prev = slabMap.get(slabKey(f - 1, 0, 0));
    if (cur?.exists && prev?.supported) prev.exists = true;
  }
  let stairTo = 0;
  if (F >= 2) for (let f = 1; f < F; f++) { if (slabExists(f, 0, 0)) stairTo = f; else break; }
  const roofSlab = slabInfo.some(s => s.f === F && s.exists);

  // hole лестничной шахты в квадранте (0,0)
  const qx0 = -W / 2 + 0.1, qz0 = -D / 2 + 0.1;
  const hx1 = stair.xL + stair.sw + 0.08, hz1 = stair.zB + stair.sl;

  for (const s of slabInfo) {
    if (s.exists) {
      const holed = s.ix === 0 && s.iz === 0 && s.f <= stairTo;
      if (holed) {
        const x0 = s.cx - s.cw / 2, x1 = s.cx + s.cw / 2, z0 = s.cz - s.cd / 2, z1 = s.cz + s.cd / 2;
        addBox(concreteGeos, x1 - x0, 0.18, z1 - hz1, (x0 + x1) / 2, s.y + 0.09, (hz1 + z1) / 2);
        addBox(concreteGeos, x1 - hx1, 0.18, hz1 - z0, (hx1 + x1) / 2, s.y + 0.09, (z0 + hz1) / 2);
      } else {
        const tilt = rand() < 0.35;
        addBox(concreteGeos, s.cw - rand() * 0.3, 0.18, s.cd - rand() * 0.3, s.cx, s.y + 0.09 - (tilt ? 0.08 : 0), s.cz,
          tilt ? (rand() - 0.5) * 0.24 : 0, 0, tilt ? (rand() - 0.5) * 0.24 : 0);
      }
    } else if (rand() < (s.supported ? 0.5 : 0.75)) { // упавший фрагмент — на земле
      const fx = s.cx + (rand() - 0.5) * 2, fz = s.cz + (rand() - 0.5) * 2;
      addBox(concreteGeos, s.cw * 0.8, 0.18, s.cd * 0.7, fx, 0.42 + rand() * 0.3, fz,
        (rand() - 0.5) * 0.6, rand() * Math.PI, 0.2 + rand() * 0.4);
    }
  }
  // арматура на границах разломов
  for (const s of slabInfo) {
    if (!s.exists) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nb = slabMap.get(slabKey(s.f, s.ix + dx, s.iz + dz));
      if (!nb || nb.exists || rand() > 0.4) continue;
      const ex = s.cx + dx * W / 4, ez = s.cz + dz * D / 4;
      for (let k = 0; k < 3; k++) {
        const ox = (rand() - 0.5) * (dz ? W / 3 : 0.3), oz = (rand() - 0.5) * (dx ? D / 3 : 0.3);
        const len = 0.45 + rand() * 0.45;
        const dir = new THREE.Vector3(dx + (rand() - 0.5) * 0.4, -0.15 - rand() * 0.4, dz + (rand() - 0.5) * 0.4).normalize();
        const g = new THREE.CylinderGeometry(0.014, 0.014, len, 5);
        g.translate(0, len / 2, 0);
        g.applyMatrix4(new THREE.Matrix4().compose(
          new THREE.Vector3(ex + ox, s.y + 0.1, ez + oz),
          new THREE.Quaternion().setFromUnitVectors(UP, dir), new THREE.Vector3(1, 1, 1)));
        rebarGeos.push(g);
      }
    }
  }

  // --- лестница: марши, площадки, колонны, перила ---
  let stairSteps = 0;
  const walking = f => f === 0 ? 0.35 : f * floorH + 0.18;
  const riserOf = f => (walking(f + 1) - walking(f)) / 18;
  const railPost = (x, y0, z, h = 0.85) => {
    const g = new THREE.CylinderGeometry(0.016, 0.016, h, 5);
    g.translate(x, y0 + h / 2, z); rebarGeos.push(g);
  };
  const railBar = (from, to) => addSlopedBox(rustGeos, 0.05, 0.04, from, to, 0.05, 0);
  {
    const { sw, laneW, xL, zB, landL, tread, sl } = stair;
    const xA = xL + laneW / 2, xB = xL + sw - laneW / 2;
    const flights = stairTo; // полных пролётов до этажа stairTo

    const flightA = (f, nSteps, broken) => {
      const base = walking(f), r = riserOf(f);
      for (let i = 0; i < nSteps; i++) {
        const top = base + (i + 1) * r;
        const z = zB + sl - (i + 0.5) * tread;
        const last = broken && i === nSteps - 1;
        addBox(concreteGeos, laneW, r + 0.02, tread + 0.02, xA, top - (r + 0.02) / 2, z, 0, 0, last ? 0.14 : 0);
        stairSteps++;
      }
      const endZ = zB + sl - nSteps * tread;
      addSlopedBox(concreteGeos, laneW, 0.13,
        new THREE.Vector3(xA, base + 0.03, zB + sl),
        new THREE.Vector3(xA, base + nSteps * r + 0.03, endZ), 0.15, 0.10);
      if (broken) { // торчащая арматура излома
        for (let k = 0; k < 3; k++) {
          const len = 0.35 + rand() * 0.3;
          const dir = new THREE.Vector3((rand() - 0.5) * 0.5, 0.5 + rand() * 0.5, -0.6).normalize();
          const g = new THREE.CylinderGeometry(0.013, 0.013, len, 5);
          g.translate(0, len / 2, 0);
          g.applyMatrix4(new THREE.Matrix4().compose(
            new THREE.Vector3(xA + (rand() - 0.5) * laneW * 0.7, base + nSteps * r - 0.05, endZ),
            new THREE.Quaternion().setFromUnitVectors(UP, dir), new THREE.Vector3(1, 1, 1)));
          rebarGeos.push(g);
        }
      }
      return { base, r };
    };
    const flightB = (f) => {
      const base = walking(f), r = riserOf(f);
      for (let i = 0; i < 8; i++) {
        const top = base + (10 + i) * r;
        const z = zB + landL + (i + 0.5) * tread;
        addBox(concreteGeos, laneW, r + 0.02, tread + 0.02, xB, top - (r + 0.02) / 2, z);
        stairSteps++;
      }
      addSlopedBox(concreteGeos, laneW, 0.13,
        new THREE.Vector3(xB, base + 9 * r + 0.03, zB + landL),
        new THREE.Vector3(xB, base + 18 * r + 0.03, zB + sl), 0.15, 0.10);
    };
    const railing = (xs, f, lane, dirSign) => {
      const base = walking(f), r = riserOf(f);
      const pts = [];
      for (let i = 0; i < 8; i += 2) {
        const isA = dirSign < 0;
        const stepTop = base + (isA ? (i + 1) : (10 + i)) * r;
        const z = isA ? zB + sl - (i + 0.5) * tread : zB + landL + (i + 0.5) * tread;
        if (rand() < destruction * 0.45) { pts.push(null); continue; }
        railPost(xs, stepTop, z);
        pts.push(new THREE.Vector3(xs, stepTop + 0.85, z));
      }
      for (let i = 0; i < pts.length - 1; i++)
        if (pts[i] && pts[i + 1]) railBar(pts[i], pts[i + 1]);
    };

    if (F >= 2 && flights === 0) {
      flightA(0, 5, true); // обломанный марш
    } else {
      for (let f = 0; f < flights; f++) {
        const { base, r } = flightA(f, 8, false);
        const landTop = base + 9 * r;
        addBox(concreteGeos, sw, 0.14, landL, xL + sw / 2, landTop - 0.07, zB + landL / 2); // площадка
        flightB(f);
        railing(xL + 0.04, f, 0, -1);
        railing(xL + sw - 0.04, f, 1, 1);
        // перила площадки
        const lp = [];
        for (const px of [xL + 0.15, xL + sw / 2, xL + sw - 0.15]) {
          if (rand() < destruction * 0.4) { lp.push(null); continue; }
          railPost(px, landTop, zB + landL - 0.04);
          lp.push(new THREE.Vector3(px, landTop + 0.85, zB + landL - 0.04));
        }
        for (let i = 0; i < lp.length - 1; i++) if (lp[i] && lp[i + 1]) railBar(lp[i], lp[i + 1]);
        // прибытийная площадка на этаже f+1 (лежит на плите)
        const padTop = walking(f + 1);
        addBox(concreteGeos, sw, 0.14, 0.56, xL + sw / 2, padTop - 0.065, zB + sl + 0.28);
      }
      // колонны под площадки — от фундамента до верхней площадки
      if (flights > 0) {
        const lastBase = walking(flights - 1), lastR = riserOf(flights - 1);
        const colTop = lastBase + 9 * lastR - 0.14;
        for (const px of [xL + 0.12, xL + sw - 0.12]) {
          const h = colTop - 0.35;
          addBox(concreteGeos, 0.16, h, 0.16, px, 0.35 + h / 2, zB + landL - 0.12);
        }
      }
      // обломанное продолжение на верхнем уцелевшем этаже
      if (flights >= 1 && flights < F - 1) {
        const base = walking(flights), r = 3.0 / 18;
        for (let i = 0; i < 2; i++) {
          const top = base + (i + 1) * r;
          addBox(concreteGeos, laneW, r + 0.02, tread + 0.02, xA, top - (r + 0.02) / 2, zB + sl + 0.56 + (i + 0.5) * tread, 0, 0, i === 1 ? 0.12 : 0);
          stairSteps++;
        }
        for (let k = 0; k < 3; k++) {
          const len = 0.3 + rand() * 0.3;
          const dir = new THREE.Vector3((rand() - 0.5) * 0.5, 0.6 + rand() * 0.4, 0.5).normalize();
          const g = new THREE.CylinderGeometry(0.013, 0.013, len, 5);
          g.translate(0, len / 2, 0);
          g.applyMatrix4(new THREE.Matrix4().compose(
            new THREE.Vector3(xA + (rand() - 0.5) * laneW * 0.7, base + 2 * r - 0.04, zB + sl + 0.56 + 2 * tread),
            new THREE.Quaternion().setFromUnitVectors(UP, dir), new THREE.Vector3(1, 1, 1)));
          rebarGeos.push(g);
        }
      }
    }
  }

  // --- кровля: балки и листы только на опорах ---
  const sheetBase = new THREE.PlaneGeometry(1.7, 2.7, 32, 1);
  {
    const p = sheetBase.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / 1.7 + 0.5) * Math.PI * 9) * 0.03);
    sheetBase.computeVertexNormals(); sheetBase.rotateX(-Math.PI / 2);
  }
  const addSheet = (x, y, z, rx, ry, rz) => {
    const g = sheetBase.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    rustGeos.push(g);
  };
  const roofBeams = [];
  if (roofSlab) {
    const nB = Math.max(2, Math.round(W / 1.4));
    for (let i = 0; i < nB; i++) {
      const x = -W / 2 + (i + 0.5) * W / nB;
      const ix = x < 0 ? 0 : 1;
      const qB = slabExists(F, ix, 0), qF = slabExists(F, ix, 1);
      const wB = walls[1].solidAt(x, H - 0.1), wF = walls[0].solidAt(x, H - 0.1);
      if (qB && qF && wB && wF) {
        if (rand() < destruction * 0.5) { // сломанная балка — обе половины с провисом
          addBox(woodGeos, 0.12, 0.15, D * 0.45, x, H + 0.24, -D * 0.22, 0.1, 0, 0.05);
          addBox(woodGeos, 0.12, 0.15, D * 0.4, x, H + 0.2, D * 0.25, -0.16, 0, -0.04);
          roofBeams.push({ x, z0: -D / 2 + 0.2, z1: D / 2 - 0.2 });
        } else {
          addBox(woodGeos, 0.12, 0.15, D - 0.3, x, H + 0.28, 0);
          roofBeams.push({ x, z0: -D / 2 + 0.2, z1: D / 2 - 0.2 });
        }
      } else if (qB && wB) {
        addBox(woodGeos, 0.12, 0.15, D / 2 - 0.3, x, H + 0.22, -D / 4, 0.09, 0, 0.04);
        roofBeams.push({ x, z0: -D / 2 + 0.2, z1: -0.1 });
      } else if (qF && wF) {
        addBox(woodGeos, 0.12, 0.15, D / 2 - 0.3, x, H + 0.22, D / 4, -0.09, 0, -0.04);
        roofBeams.push({ x, z0: 0.1, z1: D / 2 - 0.2 });
      }
    }
    const ns = 2 + (rand() * 3) | 0;
    let placed = 0;
    for (let a = 0; a < 12 && placed < ns; a++) {
      const x = (rand() - 0.5) * (W - 2), z = (rand() - 0.5) * (D - 2.6);
      const ix = x < 0 ? 0 : 1, iz = z < 0 ? 0 : 1;
      if (!slabExists(F, ix, iz)) continue;
      if (!roofBeams.some(b => Math.abs(b.x - x) < 0.95 && z - 1.3 >= b.z0 && z + 1.3 <= b.z1)) continue;
      addSheet(x, H + 0.44 + rand() * 0.06, z, (rand() - 0.5) * 0.1, rand() * 0.4, (rand() - 0.5) * 0.1);
      placed++;
    }
  } else {
    const hw = walls.slice(0, 4).reduce((a, b) => a.meanLimit > b.meanLimit ? a : b);
    const nb = 1 + (rand() * 2) | 0;
    for (let i = 0; i < nb; i++) { // балка с верха уцелевшей стены к земле
      const s = (rand() - 0.5) * hw.len * 0.6;
      const topY = Math.max(1.2, hw.profile(s));
      const top = new THREE.Vector3(hw.axis === 'x' ? s : hw.fixed, topY, hw.axis === 'x' ? hw.fixed : s);
      const gnd = new THREE.Vector3(top.x + hw.out[0] * (2.5 + rand() * 2), 0.1, top.z + hw.out[2] * (2.5 + rand() * 2));
      const dir = gnd.clone().sub(top), len = dir.length(); dir.normalize();
      const g = new THREE.BoxGeometry(0.14, len, 0.18);
      g.applyMatrix4(new THREE.Matrix4().compose(
        top.clone().add(gnd).multiplyScalar(0.5),
        new THREE.Quaternion().setFromUnitVectors(UP, dir), new THREE.Vector3(1, 1, 1)));
      woodGeos.push(g);
    }
  }
  sheetBase.dispose();
  const nf = 1 + (rand() * 3) | 0;
  for (let i = 0; i < nf; i++) { // упавшие листы у стен
    const w = walls[(rand() * 4) | 0];
    const s = (rand() - 0.5) * w.len * 0.7;
    const px = (w.axis === 'x' ? s : w.fixed) + w.out[0] * 1.15;
    const pz = (w.axis === 'x' ? w.fixed : s) + w.out[2] * 1.15;
    addSheet(px, terrainH(px, pz) + 1.05, pz, -1.0 + rand() * 0.3, w.rotY + (rand() - 0.5) * 0.5, 0);
  }

  // --- труба: задний-правый угол, не выше уцелевшего угла стен ---
  {
    const cx = W / 2 - 0.55, cz = -(D / 2 - 0.55);
    const cornerH = Math.min(walls[1].profile(cx), walls[3].profile(cz));
    const hCh = clamp(H * (1.1 - destruction * 0.7) + rand(), 1.0, Math.max(1.2, cornerH + 0.7));
    const g = new THREE.BoxGeometry(0.8, hCh, 0.8);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.21, uv.getY(i) * hCh / 4.1);
    g.translate(cx, hCh / 2, cz);
    const chim = new THREE.Mesh(g, rand() < 0.3 ? mats.plaster : mats.brick);
    chim.castShadow = chim.receiveShadow = true; group.add(chim);
    addBox(concreteGeos, 0.95, 0.14, 0.95, cx, hCh + 0.05, cz, 0.05, rand() * 0.3, 0.07);
  }

  // --- штукатурные панели: верх по профилю, вырезаны проломы ---
  for (const w of walls.slice(0, 4)) {
    if (w.meanLimit < 4 || rand() > 0.8) continue;
    const pw = Math.min(w.len * 0.5, 5), s0 = (rand() - 0.5) * (w.len - pw) * 0.6;
    let avg = 0;
    for (let i = 0; i < 5; i++) avg += w.profile(s0 - pw / 2 + (i + 0.5) * pw / 5);
    if (avg / 5 < 1.2) continue;
    const shape = new THREE.Shape();
    shape.moveTo(s0 - pw / 2, 0.3); shape.lineTo(s0 + pw / 2, 0.3);
    const steps = Math.max(4, Math.round(pw / 0.45));
    for (let i = steps; i >= 0; i--) {
      const s = s0 - pw / 2 + (i / steps) * pw;
      let top = Math.max(0.65, Math.min(w.profile(s) - 0.35, H - 0.25) * (0.75 + 0.25 * noise.at(s * 1.7 + 3, 8, 256)));
      if (w.breach) {
        const dx = Math.abs(s - w.breach.s);
        if (dx < w.breach.r) {
          const bb = w.breach.y - Math.sqrt(w.breach.r * w.breach.r - dx * dx) * 0.9;
          top = Math.min(top, Math.max(0.45, bb));
        }
      }
      shape.lineTo(s, top);
    }
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false });
    const off = BD / 2 + 0.004;
    const mesh = new THREE.Mesh(g, mats.plaster);
    if (w.axis === 'x') { mesh.rotation.y = w.rotY; mesh.position.z = w.fixed + Math.sign(w.fixed) * off; }
    else { mesh.rotation.y = w.fixed > 0 ? -Math.PI / 2 : Math.PI / 2; mesh.position.x = w.fixed + Math.sign(w.fixed) * off; }
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    if (rand() < 0.5) break;
  }

  // --- бетонные обломки ---
  const chunkGeo = new THREE.DodecahedronGeometry(0.3, 0);
  const nChunks = Math.round(40 + rubble * 160);
  const chunks = new THREE.InstancedMesh(chunkGeo, mats.concrete, Math.max(1, nChunks));
  let ci = 0;
  for (let i = 0; i < nChunks; i++) {
    const w = walls[(rand() * 4) | 0];
    const s = (rand() - 0.5) * w.len;
    const dist = 0.3 + rand() * 3.2 * (0.4 + rubble * 0.7);
    const px = (w.axis === 'x' ? s : w.fixed) + w.out[0] * dist;
    const pz = (w.axis === 'x' ? w.fixed : s) + w.out[2] * dist;
    const sc = 0.4 + rand() * 1.3;
    dummy.position.set(px, terrainH(px, pz) + 0.12 * sc + rand() * 0.3 * rubble, pz);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    chunks.setMatrixAt(ci, dummy.matrix);
    col.setHSL(0.08, 0.05 + rand() * 0.06, 0.5 + rand() * 0.25);
    chunks.setColorAt(ci, col); ci++;
  }
  dummy.scale.setScalar(1);
  chunks.count = ci; chunks.instanceMatrix.needsUpdate = true;
  if (chunks.instanceColor) chunks.instanceColor.needsUpdate = true;
  chunks.castShadow = chunks.receiveShadow = true; chunks.frustumCulled = false;
  group.add(chunks);

  // --- насыпи щебня и наносы песка ---
  const mound = (list, n, rMin, rMax, flat) => {
    for (let i = 0; i < n; i++) {
      const w = walls[(rand() * 4) | 0];
      const s = (rand() - 0.5) * w.len;
      const dist = 0.6 + rand() * 2.6;
      const px = (w.axis === 'x' ? s : w.fixed) + w.out[0] * dist * (rand() < 0.25 ? -1 : 1);
      const pz = (w.axis === 'x' ? w.fixed : s) + w.out[2] * dist * (rand() < 0.25 ? -1 : 1);
      const r = rMin + rand() * (rMax - rMin);
      const g = new THREE.SphereGeometry(1, 18, 10);
      g.applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(px, terrainH(px, pz) - 0.06, pz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * 3, 0)),
        new THREE.Vector3(r, r * flat * (0.8 + rand() * 0.5), r * (0.7 + rand() * 0.6))));
      list.push(g);
    }
  };
  mound(gravelGeos, Math.round(2 + rubble * 6), 1.1, 2.4, 0.3);
  mound(sandGeos, Math.round(2 + rubble * 4), 0.9, 1.9, 0.18);

  // --- трава ---
  const gp1 = new THREE.PlaneGeometry(0.55, 0.5); gp1.translate(0, 0.25, 0);
  const gp2 = gp1.clone(); gp2.rotateY(Math.PI / 2);
  const grassGeo = mergeGeos([gp1, gp2]);
  const nGrass = 260 + (rand() * 200) | 0;
  const grass = new THREE.InstancedMesh(grassGeo, mats.grass, nGrass);
  for (let i = 0; i < nGrass; i++) {
    const a = rand() * Math.PI * 2, r = 2.5 + rand() * 18;
    const px = Math.cos(a) * r, pz = Math.sin(a) * r;
    dummy.position.set(px, terrainH(px, pz), pz);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.setScalar(0.6 + rand() * 0.9);
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
    col.setRGB(0.75 + rand() * 0.45, 0.75 + rand() * 0.4, 0.6 + rand() * 0.35);
    grass.setColorAt(i, col);
  }
  dummy.scale.setScalar(1);
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  grass.frustumCulled = false;
  group.add(grass);

  // --- мёртвые деревья ---
  const deadTree = (h) => {
    const geos = [];
    const branch = (pos, dir, len, r, depth) => {
      const g = new THREE.CylinderGeometry(r * 0.62, r, len, 5, 1);
      g.translate(0, len / 2, 0);
      g.applyMatrix4(new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromUnitVectors(UP, dir), new THREE.Vector3(1, 1, 1)));
      geos.push(g);
      if (depth <= 0 || r < 0.02) return;
      const end = pos.clone().addScaledVector(dir, len * 0.96);
      const n = 2 + (rand() < 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const nd = dir.clone().add(new THREE.Vector3((rand() - 0.5) * 1.15, rand() * 0.5, (rand() - 0.5) * 1.15)).normalize();
        branch(end, nd, len * (0.6 + rand() * 0.16), r * 0.62, depth - 1);
      }
    };
    branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3((rand() - 0.5) * 0.3, 1, (rand() - 0.5) * 0.3).normalize(), h * 0.42, 0.15 + h * 0.014, 4);
    return mergeGeos(geos);
  };
  const nTrees = 1 + (rand() < 0.6 ? 1 : 0);
  for (let i = 0; i < nTrees; i++) {
    const a = rand() * Math.PI * 2, r = 9 + rand() * 6;
    const px = Math.cos(a) * r, pz = Math.sin(a) * r;
    const mesh = new THREE.Mesh(deadTree(5 + rand() * 3.5), barkMat);
    mesh.position.set(px, terrainH(px, pz) - 0.05, pz);
    mesh.rotation.z = (rand() - 0.5) * 0.16;
    mesh.castShadow = true; group.add(mesh);
  }

  // --- дальние силуэты ---
  for (let i = 0; i < 5; i++) {
    const w = 8 + rand() * 9, h = 5 + rand() * 8;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.lineTo(w, 0); shape.lineTo(w, h * (0.4 + rand() * 0.5));
    const steps = 6;
    for (let k = steps; k >= 0; k--) shape.lineTo(k / steps * w, h * (0.45 + 0.55 * noise.at(k * 0.8 + i * 9, i * 3, 256)));
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false });
    const a = rand() * Math.PI * 2, r = 42 + rand() * 26;
    const px = Math.cos(a) * r, pz = Math.sin(a) * r;
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(px - w / 2, terrainH(px, pz) - 0.3, pz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a + Math.PI / 2 + (rand() - 0.5), 0)),
      new THREE.Vector3(1, 1, 1)));
    silGeos.push(g);
  }

  // --- земля ---
  {
    const g = new THREE.PlaneGeometry(150, 150, 96, 96);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, terrainH(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, mats.dirt);
    ground.receiveShadow = true; group.add(ground);
  }

  // --- бочка с огнём ---
  const firePos = new THREE.Vector3(-(W / 2 + 1.3 + rand() * 1.2), 0, D / 2 + 0.8 + rand() * 1.4);
  firePos.y = terrainH(firePos.x, firePos.z);
  const barrel = new THREE.Group();
  barrel.position.copy(firePos);
  {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.85, 14, 1, true), mats.rust);
    body.material.side = THREE.DoubleSide;
    body.position.y = 0.425; body.castShadow = true; barrel.add(body);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.3, 14), charMat);
    bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.06; barrel.add(bottom);
    const ember = new THREE.Mesh(new THREE.CircleGeometry(0.27, 14), emberMat);
    ember.rotation.x = -Math.PI / 2; ember.position.y = 0.64; barrel.add(ember);
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.7, 5), charMat);
      log.position.set((rand() - 0.5) * 0.2, 0.75, (rand() - 0.5) * 0.2);
      log.rotation.set((rand() - 0.5) * 0.9, rand() * 3, (rand() - 0.5) * 0.9);
      barrel.add(log);
    }
  }
  const fireLight = new THREE.PointLight(0xff7a30, 16, 12, 2);
  fireLight.position.set(0, 1.2, 0);
  barrel.add(fireLight);
  group.add(barrel);

  // --- сборка merge-мешей ---
  const addMerged = (geos, mat, cast = true, receive = true) => {
    const g = mergeGeos(geos);
    if (!g) return;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast; m.receiveShadow = receive;
    group.add(m);
  };
  addMerged(concreteGeos, mats.concrete);
  addMerged(woodGeos, mats.wood);
  addMerged(rustGeos, mats.rust);
  addMerged(rebarGeos, rebarMat);
  addMerged(glassGeos, glassMat, false, false);
  addMerged(sandGeos, mats.sand);
  addMerged(gravelGeos, mats.gravel);
  addMerged(silGeos, silMat, false, false);

  // --- мета и статистика ---
  const names = ['Заря', 'Прогресс', 'Октябрь', 'Маяк', 'Восход', 'Труд', 'Смена', 'Авангард'];
  const streets = ['ул. Заводская', 'ул. Мира', 'ул. Строителей', 'пр. Индустриальный', 'ул. Полевая', 'ул. Речная'];
  const nm = names[(rand() * names.length) | 0];
  const types = [
    () => 'Жилой дом', () => `Школа №${1 + ((rand() * 40) | 0)}`, () => `Завод «${nm}»`,
    () => `ДК «${nm}»`, () => `Котельная №${1 + ((rand() * 9) | 0)}`, () => `Склад №${1 + ((rand() * 12) | 0)}`,
    () => `Больница №${1 + ((rand() * 6) | 0)}`, () => 'Казармы',
  ];
  const built = 1928 + ((rand() * 50) | 0);
  const meta = {
    code: `ОБЪЕКТ ${10 + (seed % 89)}-${['К', 'Ж', 'П', 'С', 'Т'][(rand() * 5) | 0]}`,
    title: types[(rand() * types.length) | 0](),
    address: `${streets[(rand() * streets.length) | 0]}, ${1 + ((rand() * 120) | 0)}`,
    built, abandoned: Math.min(2019, built + 25 + ((rand() * 45) | 0)),
  };
  const stats = {
    bricks: wi, rubble: ri + ci,
    floorsLeft: maxSurviveY / floorH, floorsTotal: F,
    area: Math.round(W * D),
    stairsTo: stairTo, steps: stairSteps,
  };

  return {
    group, meta, stats,
    fire: { light: fireLight, emberMat, pos: firePos.clone().add(new THREE.Vector3(0, 0.9, 0)) },
    focus: { height: maxSurviveY + 0.8, radius: Math.hypot(W, D) / 2 + 2.2 },
    dispose() {
      group.traverse(o => {
        if (o.isMesh) { o.geometry?.dispose(); if (o.isInstancedMesh && o.dispose) o.dispose(); }
      });
      internalMats.forEach(m => m.dispose());
    },
  };
}