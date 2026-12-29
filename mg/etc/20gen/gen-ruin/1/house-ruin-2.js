/* house-ruin-2.js — генератор руин, поколение 2.
 * Кирпичный дом с несущей кладкой: послойная опора (кирпич → кирпич → грунт),
 * перемычки над проёмами, плиты по опорным стенам, парапет по кровле,
 * двухмаршевая лестница на верхние этажи. НИКАКИХ висящих кирпичей и крыш:
 * каждый элемент либо стоит на земле, либо на подтверждённой опоре ниже.
 * Контракт — см. house-ruin-1.js (тот же интерфейс).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, hashString, ValueNoise } from './gen-textures.js';

export const RUIN_API = 1;
export const RUIN_ID = 'house-ruin-2';
export const RUIN_LABEL = 'V2 · КЛАДКА';

const P = 0.48;          // горизонтальный модуль кладки
const BL = 0.46, BH = 0.22, BD = 0.24;
const VP = 0.24;         // вертикальный модуль
const ROWS = 12;         // рядов на этаж
const FH = ROWS * VP;    // 2.88 м
const T = 0.25;          // толщина стены
const W = 10.08, D = 6.72;
const BAY = 2.4;         // ширина лестничной клетки
const SX = W / 2 - BAY;  // ось внутренней лестничной стены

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
function planeUV(geo, w, h, tile, ou = 0, ov = 0) {
  const uv = geo.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / tile + ou, uv.getY(k) * h / tile + ov);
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
  const rand = mulberry32((hashString('ruin2') ^ seed) >>> 0);
  const noise = new ValueNoise(mulberry32((hashString('ruin2:n') ^ seed) >>> 0));
  const R = ROWS * floors;
  const geos = [], mats = [];
  const group = new THREE.Group();
  group.name = 'ruin-v2';

  /* ================= стены: сетка ячеек ================= */
  function mkWall(name, bx, bz, dx, dz, ox, oz, len, openings) {
    const cols = Math.round(len / P);
    const pitch = len / cols;
    const cells = new Uint8Array(R * cols);
    for (let i = 0; i < cells.length; i++) cells[i] = 1;
    const ops = [];
    for (let s = 0; s < floors; s++) {
      for (const o of openings(s)) {
        const r0 = s * ROWS + o.r0, r1 = s * ROWS + o.r1;
        ops.push({ ...o, r0, r1, s });
        for (let r = r0; r <= r1; r++)
          for (let c = o.c0; c <= o.c1; c++) cells[r * cols + c] = 0;
        const lr = r1 + 1;
        if (lr < R) for (let c = Math.max(0, o.c0 - 1); c <= Math.min(cols - 1, o.c1 + 1); c++)
          cells[lr * cols + c] = 2; // перемычка (бетон)
      }
    }
    const theta = Math.atan2(-dz, dx);
    return {
      name, cols, pitch, len, cells, ops, theta,
      base: new THREE.Vector3(bx, 0, bz),
      dir: new THREE.Vector3(dx, 0, dz),
      out: new THREE.Vector3(ox, 0, oz),
      sup: new Uint8Array(R * cols),
      init: cells.slice(),
      buckets: new Int16Array(Math.ceil(cols / 3)),
    };
  }
  const win = (c0, c1) => ({ c0, c1, r0: 3, r1: 8 });
  const walls = [
    mkWall('front', -W / 2, D / 2 - T / 2, 1, 0, 0, 1, W, s => [
      ...(s === 0 ? [{ c0: 7, c1: 8, r0: 0, r1: 8 }] : [win(7, 9)]),
      win(2, 4), win(12, 14), win(17, 18),
    ]),
    mkWall('back', W / 2, -D / 2 + T / 2, -1, 0, 0, -1, W, () => [win(3, 5), win(10, 12), win(16, 18)]),
    mkWall('left', -W / 2 + T / 2, D / 2 - T, 0, -1, -1, 0, D - 2 * T, () => [win(2, 4), win(8, 10)]),
    mkWall('right', W / 2 - T / 2, -D / 2 + T, 0, 1, 1, 0, D - 2 * T, () => [win(2, 4), win(8, 10)]),
    mkWall('stair', SX, D / 2 - T, 0, -1, -1, 0, D - 2 * T, () => [{ c0: 6, c1: 7, r0: 0, r1: 8 }]),
  ];
  const colOf = (w, x, z) => ((x - w.base.x) * w.dir.x + (z - w.base.z) * w.dir.z) / w.pitch;

  /* ================= разрушение ================= */
  const epics = [];
  const nE = Math.round(1 + destruction * 4);
  for (let i = 0; i < nE; i++) {
    epics.push({
      w: (rand() * walls.length) | 0,
      c: rand() * 21, r: R * (0.3 + 0.7 * rand()),
      rc: 2 + rand() * 3.5, rr: 3 + rand() * 7,
    });
  }
  for (let wi = 0; wi < walls.length; wi++) {
    const w = walls[wi];
    for (let r = 0; r < R; r++) {
      const hf = 0.4 + 1.3 * Math.pow(r / R, 1.35);
      for (let c = 0; c < w.cols; c++) {
        const k = r * w.cols + c;
        if (!w.cells[k]) continue;
        const n = noise.fbm(c / w.cols * 2, r / R * 2, 4);
        let p = destruction * hf * (0.6 + 0.8 * n);
        for (const e of epics) {
          if (e.w !== wi) continue;
          const dc = (c - e.c) / e.rc, dr = (r - e.r) / e.rr;
          p += 0.95 * Math.exp(-(dc * dc + dr * dr));
        }
        if (r < 2) p *= 0.25;             // фундамент бережём
        if (w.cells[k] === 2) p *= 0.8;
        if (rand() < Math.min(0.985, p)) w.cells[k] = 0;
      }
    }
  }

  /* ================= опора: снизу вверх, без висящих ================= */
  for (const w of walls) {
    const { cols, pitch, cells, sup } = w;
    for (let r = 0; r < R; r++) {
      const off = (r % 2) * pitch / 2;
      const offB = ((r + 1) % 2) * pitch / 2;
      for (let c = 0; c < cols; c++) {
        const k = r * cols + c;
        const code = cells[k];
        if (!code) { sup[k] = 0; continue; }
        if (r === 0) { sup[k] = 1; continue; }
        if (code === 2) {
          if (c > 0 && cells[k - 1] === 2) { sup[k] = sup[k - 1]; continue; }
          let e = c;
          while (e + 1 < cols && cells[r * cols + e + 1] === 2) e++;
          sup[k] = (sup[(r - 1) * cols + c] && sup[(r - 1) * cols + e]) ? 1 : 0;
          continue;
        }
        const x0 = off + c * pitch, x1 = x0 + pitch;
        const k0 = Math.max(0, Math.floor((x0 + 0.06 - offB) / pitch));
        const k1 = Math.min(cols - 1, Math.floor((x1 - 0.06 - offB) / pitch));
        let ok = 0;
        for (let kk = k0; kk <= k1; kk++) {
          const kb = (r - 1) * cols + kk;
          if (cells[kb] && sup[kb]) { ok = 1; break; }
        }
        sup[k] = ok;
      }
    }
    /* учёт обрушений по корзинам → завалы у основания */
    for (let r = 0; r < R; r++) for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      if (w.init[k] && (!w.cells[k] || !w.sup[k])) w.buckets[(c / 3) | 0]++;
    }
  }
  const kept = (w, r, c) => {
    const k = r * w.cols + c;
    return w.cells[k] && w.sup[k];
  };
  function wallFrac(w, f, colA, colB) {
    const rA = Math.max(0, f * ROWS - 4), rB = f * ROWS - 1;
    const cA = Math.max(0, Math.floor(colA)), cB = Math.min(w.cols - 1, Math.ceil(colB) - 1);
    let ini = 0, kp = 0;
    for (let r = rA; r <= rB; r++) for (let c = cA; c <= cB; c++) {
      const k = r * w.cols + c;
      if (w.init[k]) { ini++; if (w.cells[k] && w.sup[k]) kp++; }
    }
    return ini ? kp / ini : 0;
  }

  /* ================= перекрытия / кровля ================= */
  const NX = 3, NZ = 2;
  const mx0 = -W / 2 + T, mx1 = SX - T / 2, mz0 = -D / 2 + T, mz1 = D / 2 - T;
  const levels = [];
  const concParts = [], woodParts = [], rustParts = [];
  const holes = [];
  for (let f = 1; f <= floors; f++) {
    const regions = [];
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const x0 = mx0 + (mx1 - mx0) * i / NX, x1 = mx0 + (mx1 - mx0) * (i + 1) / NX;
      const z0 = mz0 + (mz1 - mz0) * j / NZ, z1 = mz0 + (mz1 - mz0) * (j + 1) / NZ;
      const thr = 0.3 + destruction * 0.22 + rand() * 0.12 + (f === floors ? 0.08 : 0);
      let ok = false;
      const adj = [];
      if (j === NZ - 1) adj.push([walls[0], colOf(walls[0], x0, 0), colOf(walls[0], x1, 0)]);
      if (j === 0) adj.push([walls[1], colOf(walls[1], x0, 0), colOf(walls[1], x1, 0)]);
      if (i === 0) adj.push([walls[2], colOf(walls[2], 0, z0), colOf(walls[2], 0, z1)]);
      if (i === NX - 1) adj.push([walls[4], colOf(walls[4], 0, z0), colOf(walls[4], 0, z1)]);
      for (const [w, a, b] of adj) if (wallFrac(w, f, Math.min(a, b), Math.max(a, b)) >= thr) ok = true;
      ok = ok && rand() > destruction * 0.12;
      regions.push({ i, j, x0, x1, z0, z1, ok });
      const rw = x1 - x0, rd = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      if (ok) {
        concParts.push(place(boxUV(new THREE.BoxGeometry(rw, 0.22, rd), rw, 0.22, rd, 4.8, rand(), rand()), cx, f * FH - 0.11, cz));
        /* деревянные балки под плитой — висят только вместе с плитой */
        for (let b = 0; b < 3; b++) {
          const bx = x0 + rw * (b + 0.5) / 3;
          woodParts.push(place(boxUV(new THREE.BoxGeometry(0.12, 0.18, rd - 0.1), 0.12, 0.18, rd, 0.9, rand(), rand()), bx, f * FH - 0.22 - 0.09, cz));
        }
      } else {
        if (f === floors) holes.push(new THREE.Vector3(cx, f * FH, cz));
        /* арматура из уцелевшего края соседней плиты */
        if (i > 0 && regions.length > 1) {
          const prev = regions[regions.length - 2];
          if (prev && prev.ok && prev.j === j) {
            for (let rb = 0; rb < 3; rb++) {
              const z = z0 + rd * (rb + 0.5) / 3;
              const g = new THREE.CylinderGeometry(0.013, 0.013, 0.55, 5);
              place(g, x0 + 0.2, f * FH - 0.2, z, 0, 0, -1.15);
              rustParts.push(g);
            }
          }
        }
      }
    }
    levels.push(regions);
  }
  const roof = levels[floors - 1];
  const roofAt = (i, j) => roof.find(r => r.i === i && r.j === j);

  /* цокольный пол — всегда на земле */
  concParts.push(place(boxUV(new THREE.BoxGeometry(W - 0.2, 0.15, D - 0.2), W, 0.15, D, 4.8, 0.15, 0.6), 0, 0.075, 0));

  /* ================= парапет и труба (опора — кровля) ================= */
  const paraRows = 3;
  const paraWalls = [walls[0], walls[1], walls[2], walls[3]];
  const paraSup = [];
  for (const w of paraWalls) {
    const sup = new Uint8Array(paraRows * w.cols);
    const cells = new Uint8Array(paraRows * w.cols);
    for (let pr = 0; pr < paraRows; pr++) {
      const gr = R + pr, off = (gr % 2) * w.pitch / 2, offB = ((gr + 1) % 2) * w.pitch / 2;
      for (let c = 0; c < w.cols; c++) {
        const k = pr * w.cols + c;
        cells[k] = rand() < 0.2 + destruction * 0.7 ? 0 : 1;
        if (!cells[k]) continue;
        if (pr === 0) {
          const cx = w.base.x + w.dir.x * (off + (c + 0.5) * w.pitch);
          const cz = w.base.z + w.dir.z * (off + (c + 0.5) * w.pitch);
          let strip = false;
          for (const r of roof) {
            const touch = (w.name === 'front' && r.j === NZ - 1) || (w.name === 'back' && r.j === 0) ||
              (w.name === 'left' && r.i === 0) || (w.name === 'right' && false);
            if (touch && r.ok && cx >= r.x0 - 0.3 && cx <= r.x1 + 0.3 && cz >= r.z0 - 0.3 && cz <= r.z1 + 0.3) strip = true;
            if (w.name === 'right' && r.ok && r.i === NX - 1) strip = true;
          }
          sup[k] = strip ? 1 : 0;
        } else {
          const x0 = off + c * w.pitch, x1 = x0 + w.pitch;
          const k0 = Math.max(0, Math.floor((x0 + 0.06 - offB) / w.pitch));
          const k1 = Math.min(w.cols - 1, Math.floor((x1 - 0.06 - offB) / w.pitch));
          let ok = 0;
          for (let kk = k0; kk <= k1; kk++) {
            const kb = (pr - 1) * w.cols + kk;
            if (cells[kb] && sup[kb]) { ok = 1; break; }
          }
          sup[k] = ok;
        }
      }
    }
    paraSup.push({ w, cells, sup });
  }
  const chimBase = roofAt(NX - 1, 0);
  const chim = { x: SX + 0.5, z: -D / 2 + 1.1, rows: 6, cells: [] };
  if (chimBase && chimBase.ok) {
    for (let r = 0; r < chim.rows; r++) {
      const row = [];
      for (let q = 0; q < 4; q++) {
        const below = r === 0 ? true : chim.cells[r - 1][q];
        row.push(below && rand() > destruction * 0.55 * (0.3 + r / chim.rows) ? 1 : 0);
      }
      chim.cells.push(row);
    }
  }

  /* ================= лестница: двухмаршевая, всё на опорах ================= */
  const stair = { steps: 0, topReach: 0, parts: [] };
  const bayX0 = SX + T / 2 + 0.05, bayX1 = W / 2 - T - 0.05;
  const bayW = bayX1 - bayX0;
  const zf = D / 2 - T, run = 0.28, rise = FH / 16;
  const zRunTop = zf - 1.2;                 // верх марша A / низ марша B по z
  const zMidFront = zRunTop - 8 * run;      // передний край промежуточной площадки
  const flightW = bayW / 2 - 0.06;
  const landingOK = [true], reach = [true];
  for (let f = 1; f < floors; f++) {
    const base = (f - 1) * FH;
    const colOK = rand() > destruction * 0.5 - 0.08;
    const rearFrac = wallFrac(walls[3], f, colOf(walls[3], 0, zMidFront - 1.2), colOf(walls[3], 0, zMidFront));
    const midOK = landingOK[f - 1] && colOK && (rearFrac > 0.12 || rand() > 0.5);
    const fA = midOK;
    let fB = midOK && rand() > destruction * 0.45 - 0.05;
    const bayFrac = wallFrac(walls[4], f, 0, walls[4].cols);
    let land = fB && (bayFrac > 0.15 || colOK);
    let crumble = 0;
    if (land && destruction > 0.4 && rand() < destruction * 0.4) crumble = 2 + ((rand() * 3) | 0);
    landingOK[f] = land;
    reach[f] = land && crumble === 0;
    const step = (x, z, yBase, i, wdt) => {
      const h = rise + 0.14;
      const g = boxUV(new THREE.BoxGeometry(wdt, h, run + 0.02), wdt, h, run, 4.8, rand(), rand());
      place(g, x, yBase + i * rise - 0.14 + h / 2, z);
      stair.parts.push(g);
      stair.steps++;
    };
    if (colOK && landingOK[f - 1]) {
      for (const cx of [bayX0 + 0.12, bayX1 - 0.12]) {
        const g = boxUV(new THREE.BoxGeometry(0.18, FH / 2 - 0.16, 0.18), 0.18, FH / 2, 0.18, 4.8, 0, rand());
        place(g, cx, base + (FH / 2 - 0.16) / 2, zMidFront + 0.12);
        stair.parts.push(g);
      }
    }
    if (midOK) {
      const g = boxUV(new THREE.BoxGeometry(bayW, 0.16, 1.2), bayW, 0.16, 1.2, 4.8, rand(), rand());
      place(g, (bayX0 + bayX1) / 2, base + FH / 2 - 0.08, zMidFront - 0.6);
      stair.parts.push(g);
    }
    if (fA) for (let i = 0; i < 8; i++)
      step(bayX0 + flightW / 2, zRunTop - (i + 0.5) * run, base, i, flightW);
    if (fB) for (let i = 0; i < 8 - crumble; i++)
      step(bayX1 - flightW / 2, zMidFront + (i + 0.5) * run, base + FH / 2, i, flightW);
    if (land) {
      const g = boxUV(new THREE.BoxGeometry(bayW, 0.16, 1.2), bayW, 0.16, 1.2, 4.8, rand(), rand());
      place(g, (bayX0 + bayX1) / 2, f * FH - 0.08, zf - 0.6);
      stair.parts.push(g);
    }
    /* ржавые перила — только на уцелевших маршах */
    if (fA) {
      const g = new THREE.CylinderGeometry(0.02, 0.02, 2.6, 6);
      place(g, bayX0 + 0.05, base + FH / 4 + 0.85, zRunTop - 1.12, Math.atan2(8 * run, FH / 2) - Math.PI / 2 + Math.PI / 2, 0, 0);
      g.applyMatrix4(new THREE.Matrix4());
      rustParts.push(g);
    }
    if (reach[f]) stair.topReach = f;
  }
  concParts.push(...stair.parts);

  /* ================= кирпичные инстансы ================= */
  const brickRec = textures.get('brickUnit');
  const brickMat = new THREE.MeshStandardMaterial({ map: brickRec.map, bumpMap: brickRec.bumpMap, bumpScale: 0.015, roughness: 0.93 });
  mats.push(brickMat);
  let cap = 64;
  for (const w of walls) cap += w.cols * R + Math.ceil(R / 2);
  for (const w of paraWalls) cap += w.cols * paraRows + 4;
  cap += 32;
  const bricks = new THREE.InstancedMesh(new THREE.BoxGeometry(BL, BH, BD), brickMat, cap);
  geos.push(bricks.geometry);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let bi = 0;
  const brickColor = (cr) => {
    const h1 = cr(), h2 = cr(), h3 = cr();
    if (h3 < 0.07) return col.setHSL(0.03, 0.45, 0.14 + h1 * 0.06);
    if (h3 > 0.93) return col.setHSL(0.07, 0.18, 0.5 + h1 * 0.1);
    return col.setHSL(0.02 + h1 * 0.05, 0.38 + h2 * 0.3, 0.26 + h3 * 0.18);
  };
  const putBrick = (w, x, y, z, sx, cr) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, w.theta, 0);
    dummy.scale.set(sx, 1, 1);
    dummy.updateMatrix();
    bricks.setMatrixAt(bi, dummy.matrix);
    bricks.setColorAt(bi, brickColor(cr));
    bi++;
  };
  for (const w of walls) {
    const cr = mulberry32((seed ^ hashString(w.name + ':c')) >>> 0);
    const fit = (w.pitch - 0.02) / BL;
    for (let r = 0; r < R; r++) {
      const off = (r % 2) * w.pitch / 2;
      const y = r * VP + BH / 2;
      if (r % 2 === 1 && r > 0 && kept(w, r - 1, 0)) {
        putBrick(w, w.base.x + w.dir.x * w.pitch / 4, y, w.base.z + w.dir.z * w.pitch / 4, 0.45 * fit, cr);
      }
      for (let c = 0; c < w.cols; c++) {
        if (!kept(w, r, c)) continue;
        if (w.cells[r * w.cols + c] === 2) continue; // перемычки — бетон
        let d = off + (c + 0.5) * w.pitch, sx = fit;
        if (d + w.pitch / 2 > w.len + 0.01) { d = w.len - w.pitch / 4; sx = 0.45 * fit; }
        putBrick(w, w.base.x + w.dir.x * d, y, w.base.z + w.dir.z * d, sx, cr);
      }
    }
  }
  for (const { w, cells, sup } of paraSup) {
    const cr = mulberry32((seed ^ hashString(w.name + ':p')) >>> 0);
    const fit = (w.pitch - 0.02) / BL;
    for (let pr = 0; pr < paraRows; pr++) {
      const gr = R + pr, off = (gr % 2) * w.pitch / 2, y = R * VP + pr * VP + BH / 2;
      for (let c = 0; c < w.cols; c++) {
        const k = pr * w.cols + c;
        if (!cells[k] || !sup[k]) continue;
        let d = off + (c + 0.5) * w.pitch, sx = fit;
        if (d + w.pitch / 2 > w.len + 0.01) { d = w.len - w.pitch / 4; sx = 0.45 * fit; }
        putBrick(w, w.base.x + w.dir.x * d, y, w.base.z + w.dir.z * d, sx, cr);
      }
    }
  }
  if (chim.cells.length) {
    const cr = mulberry32((seed ^ hashString('chim')) >>> 0);
    for (let r = 0; r < chim.rows; r++) for (let q = 0; q < 4; q++) {
      if (!chim.cells[r][q]) continue;
      const odd = r % 2 === 1;
      const ox = odd ? (q % 2 ? 0.12 : -0.12) : (q % 2 ? 0.24 : -0.24);
      const oz = odd ? (q < 2 ? 0.24 : -0.24) : (q < 2 ? 0.12 : -0.12);
      dummy.position.set(chim.x + ox, R * VP + r * VP + BH / 2, chim.z + oz);
      dummy.rotation.set(0, odd ? Math.PI / 2 : 0, 0);
      dummy.scale.set(0.96, 1, 1);
      dummy.updateMatrix();
      bricks.setMatrixAt(bi, dummy.matrix);
      bricks.setColorAt(bi, brickColor(cr));
      bi++;
    }
    if (chim.cells[chim.rows - 1].some(v => v)) {
      concParts.push(place(boxUV(new THREE.BoxGeometry(1.1, 0.08, 1.1), 1.1, 0.08, 1.1, 4.8, 0, 0), chim.x, R * VP + chim.rows * VP + 0.04, chim.z));
    }
  }
  bricks.count = bi;
  bricks.instanceMatrix.needsUpdate = true;
  if (bricks.instanceColor) bricks.instanceColor.needsUpdate = true;
  bricks.castShadow = bricks.receiveShadow = true;
  if (bricks.computeBoundingSphere) bricks.computeBoundingSphere();
  group.add(bricks);

  /* ================= бетон: перемычки, подоконники ================= */
  const windowsMeta = [];
  for (const w of walls) {
    for (const o of w.ops) {
      const lr = o.r1 + 1;
      if (lr >= R) continue;
      const lc0 = Math.max(0, o.c0 - 1), lc1 = Math.min(w.cols - 1, o.c1 + 1);
      if (kept(w, lr, lc0) && w.cells[lr * w.cols + lc0] === 2) {
        const span = (lc1 - lc0 + 1) * w.pitch;
        const d = (lc0 + (lc1 - lc0 + 1) / 2) * w.pitch;
        const g = boxUV(new THREE.BoxGeometry(span, BH, T + 0.06), span, BH, T, 4.8, rand(), rand());
        place(g, w.base.x + w.dir.x * d, lr * VP + BH / 2, w.base.z + w.dir.z * d, 0, w.theta, 0);
        concParts.push(g);
        /* подоконник */
        if (o.r0 > 0) {
          let below = 0;
          for (let c = o.c0; c <= o.c1; c++) if (kept(w, o.r0 - 1, c)) below++;
          if (below >= (o.c1 - o.c0 + 1) / 2) {
            const sw = (o.c1 - o.c0 + 1) * w.pitch + 0.16;
            const sd = (o.c0 + (o.c1 - o.c0 + 1) / 2) * w.pitch;
            const sg = boxUV(new THREE.BoxGeometry(sw, 0.07, T + 0.12), sw, 0.07, T, 4.8, 0, rand());
            place(sg, w.base.x + w.dir.x * sd, o.r0 * VP - 0.035, w.base.z + w.dir.z * sd, 0, w.theta, 0);
            concParts.push(sg);
          }
        }
        /* рама — только при целых простенках и перемычке */
        let jambs = true;
        for (let r = o.r0; r <= o.r1; r++) {
          if (o.c0 > 0 && !kept(w, r, o.c0 - 1)) jambs = false;
          if (o.c1 < w.cols - 1 && !kept(w, r, o.c1 + 1)) jambs = false;
        }
        const midD = (o.c0 + (o.c1 - o.c0 + 1) / 2) * w.pitch;
        const midY = (o.r0 + o.r1 + 1) * VP / 2;
        const px = w.base.x + w.dir.x * midD, pz = w.base.z + w.dir.z * midD;
        if (jambs && rand() < 0.45) {
          const ow = (o.c1 - o.c0 + 1) * w.pitch - 0.06, oh = (o.r1 - o.r0 + 1) * VP - 0.06;
          const frame = (fw, fh, fd, lx, ly) => {
            const g = boxUV(new THREE.BoxGeometry(fw, fh, fd), fw, fh, fd, 0.9, rand(), rand());
            const wx = px + w.dir.x * lx, wz = pz + w.dir.z * lx;
            place(g, wx, ly, wz, 0, w.theta, 0);
            woodParts.push(g);
          };
          frame(ow, 0.07, 0.08, 0, o.r0 * VP + 0.035);
          frame(ow, 0.07, 0.08, 0, (o.r1 + 1) * VP - 0.035);
          frame(0.07, oh, 0.08, -ow / 2 + 0.035, midY);
          frame(0.07, oh, 0.08, ow / 2 - 0.035, midY);
          frame(0.05, oh, 0.05, 0, midY);
        }
        if (w.name !== 'stair') {
          windowsMeta.push({ pos: new THREE.Vector3(px, midY, pz), normal: w.out.clone() });
        }
      }
    }
  }

  /* ================= штукатурные панели фасада ================= */
  const plasterParts = [];
  for (const w of [walls[0], walls[1]]) {
    for (let s = 0; s < floors; s++) {
      for (let seg = 0; seg + 3 <= w.cols; seg += 3) {
        let ini = 0, kp = 0;
        for (let r = s * ROWS; r < (s + 1) * ROWS; r++) for (let c = seg; c < seg + 3; c++) {
          const k = r * w.cols + c;
          if (w.init[k]) { ini++; if (w.cells[k] && w.sup[k]) kp++; }
        }
        if (!ini || kp / ini < 0.7 || rand() < destruction * 0.75) continue;
        const pw = 3 * w.pitch, ph = FH;
        const d = (seg + 1.5) * w.pitch;
        const g = planeUV(new THREE.PlaneGeometry(pw, ph), pw, ph, 3.8, rand(), rand());
        const px = w.base.x + w.dir.x * d + w.out.x * (T / 2 + 0.013);
        const pz = w.base.z + w.dir.z * d + w.out.z * (T / 2 + 0.013);
        place(g, px, s * FH + ph / 2, pz, 0, w.name === 'front' ? 0 : Math.PI, 0);
        plasterParts.push(g);
      }
    }
  }

  /* ================= дерево: дверь, сарай над лестницей ================= */
  {
    const a = 0.44, dl = 2.1, dx = -W / 2 + 7.5 * P + 1.4;
    const z0 = D / 2 + 0.95;
    const g = boxUV(new THREE.BoxGeometry(1.0, dl, 0.06), 1.0, dl, 0.06, 0.9, rand(), rand());
    place(g, dx, dl / 2 * Math.cos(a), z0 - dl / 2 * Math.sin(a), -a, 0, 0);
    woodParts.push(g);
    concParts.push(place(boxUV(new THREE.BoxGeometry(1.3, 0.12, 0.7), 1.3, 0.12, 0.7, 4.8, 0, 0), -W / 2 + 7.5 * P + 0.24, 0.06, D / 2 + 0.35));
  }
  const shedRoofOK = roofAt(NX - 1, NZ - 1);
  if (shedRoofOK && shedRoofOK.ok && rand() > 0.35) {
    const sx0 = SX + 0.35, sx1 = W / 2 - 0.35, sz0 = 0.4, sz1 = D / 2 - 0.5;
    for (const [px, pz, ph] of [[sx0, sz0, 1.35], [sx1, sz0, 1.35], [sx0, sz1, 1.05], [sx1, sz1, 1.05]]) {
      woodParts.push(place(boxUV(new THREE.BoxGeometry(0.09, ph, 0.09), 0.09, ph, 0.09, 0.9, 0, rand()), px, R * VP + ph / 2, pz));
    }
    const rw = sx1 - sx0 + 0.5, rd = sz1 - sz0 + 0.5;
    const g = boxUV(new THREE.BoxGeometry(rw, 0.04, rd), rw, 0.04, rd, 1.2, rand(), rand());
    place(g, (sx0 + sx1) / 2, R * VP + 1.22, (sz0 + sz1) / 2, 0, 0, 0.1);
    rustParts.push(g);
  }

  /* ================= бочка с костром, лист кровли ================= */
  const fbx = -W / 2 + 1.2, fbz = D / 2 + 1.6;
  {
    const g = new THREE.CylinderGeometry(0.32, 0.32, 0.9, 14);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 1.7, uv.getY(k) * 0.75);
    place(g, fbx, 0.45, fbz);
    rustParts.push(g);
    const a = 0.42, sl = 2.2;
    const sheet = boxUV(new THREE.BoxGeometry(1.1, sl, 0.03), 1.1, sl, 0.03, 1.2, rand(), rand());
    place(sheet, W / 2 + 0.95 - sl / 2 * Math.sin(a) + 0.4, sl / 2 * Math.cos(a), -1.2, 0, 0, 0);
    sheet.applyMatrix4(new THREE.Matrix4().makeRotationZ(0));
    place(sheet, 0, 0, 0, 0, 0, -a);
    rustParts.push(sheet);
  }
  const coalMat = new THREE.MeshStandardMaterial({ color: 0x0a0503, emissive: 0xff5a1a, emissiveIntensity: 2.2 });
  mats.push(coalMat);
  const coal = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 12), coalMat);
  coal.position.set(fbx, 0.82, fbz);
  group.add(coal);
  geos.push(coal.geometry);

  /* ================= завалы ================= */
  const piles = [];
  for (const w of walls) {
    if (w.name === 'stair') continue;
    for (let b = 0; b < w.buckets.length; b++) {
      const rem = w.buckets[b];
      if (rem < 6) continue;
      const d = (b * 3 + 1.5) * w.pitch;
      const inside = rand() < 0.35;
      const sgn = inside ? -1 : 1;
      const off = T / 2 + 0.5 + rand() * 0.9;
      piles.push({
        x: w.base.x + w.dir.x * d + w.out.x * off * sgn,
        z: w.base.z + w.dir.z * d + w.out.z * off * sgn,
        r: Math.min(2.6, 0.8 + rem * 0.014),
        h: Math.min(0.9, 0.22 + rem * 0.007),
        y0: inside ? 0.12 : 0,
        w: rem,
      });
    }
  }
  const budget = Math.round(({ low: 600, medium: 1400, high: 2200 }[quality] || 1400) * rubble * (0.3 + destruction));
  const sumW = piles.reduce((s, p) => s + p.w, 0) || 1;
  const brickDebN = Math.round(budget * 0.62), concDebN = Math.round(budget * 0.23), shardN = budget - brickDebN - concDebN;
  const debBrick = new THREE.InstancedMesh(new THREE.BoxGeometry(BL, BH, BD), brickMat, Math.max(1, brickDebN));
  const concMat = new THREE.MeshStandardMaterial({ map: textures.get('concrete').map, bumpMap: textures.get('concrete').bumpMap, bumpScale: 0.03, roughness: 0.92 });
  const plasterMat = new THREE.MeshStandardMaterial({ map: textures.get('plaster').map, bumpMap: textures.get('plaster').bumpMap, bumpScale: 0.02, roughness: 0.95, side: THREE.DoubleSide });
  mats.push(concMat, plasterMat);
  const debConc = new THREE.InstancedMesh(boxUV(new THREE.BoxGeometry(0.34, 0.24, 0.3), 0.34, 0.24, 0.3, 4.8, 0.2, 0.4), concMat, Math.max(1, concDebN));
  const debShard = new THREE.InstancedMesh(planeUV(new THREE.PlaneGeometry(0.3, 0.26), 0.3, 0.26, 3.8, 0.3, 0.5), plasterMat, Math.max(1, shardN));
  geos.push(debBrick.geometry, debConc.geometry, debShard.geometry);
  const scatter = (mesh, n, hh, sMin, sMax, tint) => {
    let idx = 0;
    for (let i = 0; i < n; i++) {
      let x, z, y;
      if (rand() < 0.15 || !piles.length) {
        x = mx0 + rand() * (mx1 - mx0); z = mz0 + rand() * (mz1 - mz0);
        y = 0.12 + hh;
      } else {
        let pick = rand() * sumW, p = piles[0];
        for (const q of piles) { pick -= q.w; if (pick <= 0) { p = q; break; } }
        const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * p.r;
        x = p.x + Math.cos(a) * rr; z = p.z + Math.sin(a) * rr;
        y = p.y0 + p.h * Math.max(0, 1 - rr / p.r) * 0.8 + hh;
      }
      const sc = sMin + rand() * (sMax - sMin);
      dummy.position.set(x, y * 1 + (sc - 1) * hh * 0.5, z);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      mesh.setColorAt(idx, tint());
      idx++;
    }
    mesh.count = idx;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = mesh.receiveShadow = true;
    if (mesh.computeBoundingSphere) mesh.computeBoundingSphere();
    group.add(mesh);
    return idx;
  };
  const nB = scatter(debBrick, brickDebN, BH / 2, 0.35, 1, () => col.setHSL(0.03 + rand() * 0.04, 0.3, 0.18 + rand() * 0.16));
  const nC = scatter(debConc, concDebN, 0.12, 0.3, 0.9, () => col.setHSL(0.08, 0.05, 0.4 + rand() * 0.25));
  const nS = scatter(debShard, shardN, 0.02, 0.5, 1.2, () => col.setHSL(0.09, 0.1, 0.5 + rand() * 0.2));
  const gravParts = [];
  const gravMat = new THREE.MeshStandardMaterial({ map: textures.get('gravel').map, bumpMap: textures.get('gravel').bumpMap, bumpScale: 0.05, roughness: 1 });
  mats.push(gravMat);
  for (const p of piles) {
    if (p.w < 14) continue;
    const g = new THREE.ConeGeometry(p.r, p.h, 10);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * p.r * 4, uv.getY(k) * p.h * 3);
    place(g, p.x, p.y0 + p.h / 2, p.z);
    gravParts.push(g);
  }

  /* ================= песок и трава ================= */
  const sandParts = [];
  const sandMat = new THREE.MeshStandardMaterial({ map: textures.get('sand').map, bumpMap: textures.get('sand').bumpMap, bumpScale: 0.02, roughness: 1 });
  mats.push(sandMat);
  for (let i = 0; i < 4; i++) {
    const r = 0.9 + rand() * 0.8;
    const g = new THREE.SphereGeometry(r, 12, 8);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * r * 2.4, uv.getY(k) * r * 1.2);
    g.applyMatrix4(new THREE.Matrix4().makeScale(1, 0.16, 1));
    const side = rand() < 0.5;
    place(g, side ? -W / 2 + rand() * W : -W / 2 - 0.6 - rand() * 0.5, r * 0.09, side ? D / 2 + 0.5 + rand() * 0.5 : -D / 2 + rand() * D);
    sandParts.push(g);
  }
  const grassMat = new THREE.MeshStandardMaterial({ map: textures.get('grass').map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
  mats.push(grassMat);
  const tuftGeo = mergeGeometries([
    place(new THREE.PlaneGeometry(0.55, 0.5), 0, 0.25, 0),
    place(new THREE.PlaneGeometry(0.55, 0.5), 0, 0.25, 0, 0, Math.PI / 2, 0),
  ]);
  geos.push(tuftGeo);
  const tuftN = { low: 140, medium: 240, high: 340 }[quality] || 240;
  const tufts = new THREE.InstancedMesh(tuftGeo, grassMat, tuftN);
  for (let i = 0; i < tuftN; i++) {
    let x, z, y = 0;
    if (rand() < 0.72) {
      const a = rand() * Math.PI * 2, rr = W / 2 + 0.8 + rand() * 8;
      x = Math.cos(a) * rr; z = Math.sin(a) * rr * 0.75;
    } else {
      x = mx0 + rand() * (mx1 - mx0); z = mz0 + rand() * (mz1 - mz0); y = 0.12;
    }
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.setScalar(0.7 + rand() * 0.9);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
    tufts.setColorAt(i, col.setHSL(0.18 + rand() * 0.08, 0.3 + rand() * 0.2, 0.24 + rand() * 0.16));
  }
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  tufts.receiveShadow = true;
  if (tufts.computeBoundingSphere) tufts.computeBoundingSphere();
  group.add(tufts);

  /* ================= merged-меши ================= */
  const woodMat = new THREE.MeshStandardMaterial({ map: textures.get('wood').map, bumpMap: textures.get('wood').bumpMap, bumpScale: 0.02, roughness: 0.8 });
  const rustMat = new THREE.MeshStandardMaterial({ map: textures.get('rust').map, bumpMap: textures.get('rust').bumpMap, bumpScale: 0.02, roughness: 0.62, metalness: 0.55 });
  mats.push(woodMat, rustMat);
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
  mergeInto(woodParts, woodMat);
  mergeInto(rustParts, rustMat);
  mergeInto(plasterParts, plasterMat);
  mergeInto(gravParts, gravMat);
  mergeInto(sandParts, sandMat);

  /* ================= статистика ================= */
  let floorsSurvived = 0;
  for (let f = 0; f < floors; f++) {
    const lvl = levels[f];
    const okFrac = lvl.filter(r => r.ok).length / lvl.length;
    let ini = 0, kp = 0;
    for (const w of [walls[0], walls[1], walls[2], walls[3]]) {
      for (let r = f * ROWS; r < (f + 1) * ROWS; r++) for (let c = 0; c < w.cols; c++) {
        const k = r * w.cols + c;
        if (w.init[k]) { ini++; if (w.cells[k] && w.sup[k]) kp++; }
      }
    }
    if (okFrac >= 0.5 && ini && kp / ini >= 0.35) floorsSurvived++;
  }
  const h1 = hashString('n2' + seed), h2 = hashString('y2' + seed);
  const built = 1932 + h1 % 36;
  const names = ['ДОМ НА ПУСТЫРЕ', 'КОРПУС «ЗАРЯ»', 'ДОМ СМЕШАННЫХ ТОРГОВ', 'БАРАК 9', 'ДЕПО №3', 'ДОМ С МЕЗОНИНОМ', 'ПОЖАРНАЯ ЧАСТЬ 5', 'КОНТОРА АРТЕЛИ'];
  return {
    group,
    stats: {
      name: names[h1 % names.length] + ' · УЧАСТОК ' + (seed % 97),
      bricks: bi,
      debris: nB + nC + nS,
      floorsTotal: floors,
      floorsSurvived,
      areaM2: W * D,
      stairFloor: floors > 1 ? stair.topReach + (stair.topReach > 0 ? 1 : 0) : 0,
      stairSteps: stair.steps,
      built,
      abandoned: Math.min(2023, built + 28 + h2 % 30),
    },
    meta: {
      fire: new THREE.Vector3(fbx, 1.0, fbz),
      focusY: floors * FH * 0.45,
      radius: Math.max(W, D) * 0.8,
      holes: holes.slice(0, 4),
      windows: windowsMeta.slice(0, 10),
    },
    dispose() {
      geos.forEach(g => g.dispose());
      mats.forEach(m => m.dispose());
    },
  };
}