import * as THREE from 'three';
import { uTime } from '../engine/uniforms.js';

const FISH_UP = new THREE.Vector3(0, 1, 0);

const FGEO = {
  sphere: new THREE.SphereGeometry(1, 24, 16)
};

const fMats = new Map();
function fMat(key, params) {
  if (!fMats.has(key)) fMats.set(key, new THREE.MeshStandardMaterial(params));
  return fMats.get(key);
}

const fPMats = new Map();
function fMatP(key, params) {
  if (!fPMats.has(key)) fPMats.set(key, new THREE.MeshPhysicalMaterial(params));
  return fPMats.get(key);
}

function fPart(parent, geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/* ============================================================
   Общие процедурные помощники (текстуры, силуэты, плавники)
============================================================ */
function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function clampTex(cv, srgb = true) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* плоский силуэт с UV по рамке */
function shapeGeo(shape, divisions = 18) {
  const g = new THREE.ShapeGeometry(shape, divisions);
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const sx = 1 / ((bb.max.x - bb.min.x) || 1);
  const sy = 1 / ((bb.max.y - bb.min.y) || 1);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) * sx, (pos.getY(i) - bb.min.y) * sy);
  }
  uv.needsUpdate = true;
  return g;
}

/* сплюснутое «линзой» тело: силуэт + выпуклые бока */
function lensGeo(shape, t = 0.045, rings = 5, seg = 72) {
  const pts = shape.getPoints(seg);
  if (pts.length > 1 && pts[0].distanceTo(pts[pts.length - 1]) < 1e-6) pts.pop();
  let area = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
    cx += a.x;
    cy += a.y;
  }
  if (area < 0) pts.reverse();
  const N = pts.length;
  cx /= N;
  cy /= N;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of pts) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  const pos = [], uv = [], idx = [];
  const cap = sign => {
    const base = pos.length / 3;
    for (let j = 0; j < rings; j++) {
      const a = j / rings * Math.PI / 2;
      const sc = Math.cos(a), z = sign * t * Math.sin(a);
      for (let i = 0; i < N; i++) {
        const p = pts[i];
        const px = cx + (p.x - cx) * sc, py = cy + (p.y - cy) * sc;
        pos.push(px, py, z);
        uv.push((px - x0) / ((x1 - x0) || 1), (py - y0) / ((y1 - y0) || 1));
      }
    }
    const c = pos.length / 3;
    pos.push(cx, cy, sign * t);
    uv.push((cx - x0) / ((x1 - x0) || 1), (cy - y0) / ((y1 - y0) || 1));
    for (let j = 0; j < rings - 1; j++) {
      const r0 = base + j * N, r1 = base + (j + 1) * N;
      for (let i = 0; i < N; i++) {
        const i2 = (i + 1) % N;
        if (sign > 0) idx.push(r0 + i, r0 + i2, r1 + i, r1 + i, r0 + i2, r1 + i2);
        else idx.push(r0 + i, r1 + i, r0 + i2, r1 + i, r1 + i2, r0 + i2);
      }
    }
    const r0 = base + (rings - 1) * N;
    for (let i = 0; i < N; i++) {
      const i2 = (i + 1) % N;
      if (sign > 0) idx.push(r0 + i, r0 + i2, c);
      else idx.push(r0 + i, c, r0 + i2);
    }
  };
  cap(1);
  cap(-1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* Полупрозрачная текстура плавника: градиент от корня к кромке, лучи, дуги, полосы */
function finTexture(shape, root, o = {}) {
  const S = o.size || 256;
  const cv = canvasOf(S, S);
  const x = cv.getContext('2d');
  const pts = shape.getPoints(o.seg || 48);
  if (pts.length > 1 && pts[0].distanceTo(pts[pts.length - 1]) < 1e-6) pts.pop();
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of pts) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  const sx = S / ((x1 - x0) || 1), sy = S / ((y1 - y0) || 1);
  const X = px => (px - x0) * sx;
  const Y = py => S - (py - y0) * sy;
  const rx = X(root[0]), ry = Y(root[1]);
  const path = new Path2D();
  pts.forEach((p, i) => (i ? path.lineTo(X(p.x), Y(p.y)) : path.moveTo(X(p.x), Y(p.y))));
  path.closePath();
  let R = 1;
  for (const p of pts) R = Math.max(R, Math.hypot(X(p.x) - rx, Y(p.y) - ry));

  x.save();
  x.clip(path);
  const g = x.createRadialGradient(rx, ry, R * 0.04, rx, ry, R);
  g.addColorStop(0, o.inner || 'rgba(225,238,242,0.92)');
  if (o.mid) g.addColorStop(0.5, o.mid);
  g.addColorStop(1, o.outer || 'rgba(240,250,255,0.16)');
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);

  const rayCol = o.ray || 'rgba(66,96,110,0.42)';
  x.strokeStyle = rayCol;
  const rays = o.rays || 24;
  for (let pass = 0; pass < 2; pass++) {
    const n = pass ? rays * 2 : rays;
    for (let i = 0; i < n; i++) {
      const p = pts[Math.floor((i + 0.5) / n * pts.length) % pts.length];
      const jx = (Math.random() - 0.5) * (pass ? 7 : 3);
      const jy = (Math.random() - 0.5) * (pass ? 7 : 3);
      x.globalAlpha = (pass ? 0.22 : 0.46) * (o.rayAlpha ?? 1) * (0.7 + Math.random() * 0.6);
      x.lineWidth = (pass ? 0.8 : 1.2) + Math.random() * 0.9;
      x.beginPath();
      x.moveTo(rx, ry);
      x.quadraticCurveTo((rx + X(p.x)) / 2 + jx, (ry + Y(p.y)) / 2 + jy, X(p.x), Y(p.y));
      x.stroke();
    }
  }
  const arcs = o.arcs ?? 3;
  if (arcs > 0) {
    x.strokeStyle = rayCol;
    x.globalAlpha = 0.16;
    x.lineWidth = 1.1;
    for (let i = 1; i <= arcs; i++) {
      const rr = R * (0.34 + 0.2 * i);
      x.beginPath();
      x.ellipse(rx, ry, rr, rr * 0.86, 0, 0, Math.PI * 2);
      x.stroke();
    }
  }
  x.globalAlpha = 1;
  for (const b of o.bands || []) {
    const bx = b.u * S, bw = Math.max(2, b.w * S);
    const bg = x.createLinearGradient(bx - bw, 0, bx + bw, 0);
    bg.addColorStop(0, 'rgba(14,18,20,0)');
    bg.addColorStop(0.5, `rgba(14,18,20,${b.a})`);
    bg.addColorStop(1, 'rgba(14,18,20,0)');
    x.fillStyle = bg;
    x.fillRect(bx - bw, 0, bw * 2, S);
  }
  for (let i = 0; i < (o.sparks ?? 90); i++) {
    x.fillStyle = `rgba(255,255,255,${(0.05 + Math.random() * 0.18).toFixed(3)})`;
    x.fillRect(Math.random() * S, Math.random() * S, 1.2 + Math.random() * 1.4, 1.2 + Math.random() * 1.4);
  }
  x.restore();
  x.lineWidth = o.edgeW || 2.4;
  x.strokeStyle = o.edge || 'rgba(22,36,46,0.36)';
  x.stroke(path);
  return clampTex(cv);
}

function finMat(key, map, o = {}) {
  return fMatP(key, {
    map,
    color: o.color ?? 0xffffff,
    transparent: true,
    opacity: o.opacity ?? 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
    roughness: o.roughness ?? 0.34,
    metalness: o.metalness ?? 0.06,
    emissive: o.emissive ?? 0x2a3f48,
    emissiveIntensity: o.emissiveIntensity ?? 0.3,
    envMapIntensity: o.envMapIntensity ?? 0.9
  });
}

/* ============================================================
   Скалярия: процедурные текстуры и геометрия
=========================================================== */
function makeShape(fn) {
  const s = new THREE.Shape();
  fn(s);
  return s;
}

let angelGeos = null;

function getAngelGeos() {
  if (angelGeos) return angelGeos;

  /* жемчужно-серебристое тело с четырьмя чёрными полосами */
  const S = 512, cv = canvasOf(S, S), ctx = cv.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 0, S);
  grd.addColorStop(0, '#8a8b7c');
  grd.addColorStop(0.16, '#b2b2a3');
  grd.addColorStop(0.38, '#cdcdc1');
  grd.addColorStop(0.6, '#d6d6d0');
  grd.addColorStop(0.82, '#c9c9c4');
  grd.addColorStop(1, '#dcdcd8');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 16; i++) {
    const x = Math.random() * S, y = Math.random() * S * 0.55, r = S * (0.06 + Math.random() * 0.14);
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(150,150,92,${(0.035 + Math.random() * 0.045).toFixed(3)})`);
    rg.addColorStop(1, 'rgba(150,150,92,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * S, y = Math.random() * S, light = Math.random() < 0.72;
    ctx.fillStyle = light
      ? `rgba(255,255,255,${(0.04 + Math.random() * 0.12).toFixed(3)})`
      : `rgba(30,34,30,${(0.02 + Math.random() * 0.07).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.4 + Math.random() * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const band = (cx, w, a) => {
    const wl = w * (0.85 + Math.random() * 0.3), wr = w * (0.85 + Math.random() * 0.3);
    ctx.beginPath();
    ctx.moveTo(cx - wl * 0.5, 0);
    ctx.bezierCurveTo(cx - wl * 0.7, S * 0.3, cx - wl * 0.35, S * 0.7, cx - wl * 0.55, S);
    ctx.lineTo(cx + wr * 0.55, S);
    ctx.bezierCurveTo(cx + wr * 0.35, S * 0.7, cx + wr * 0.7, S * 0.3, cx + wr * 0.5, 0);
    ctx.closePath();
    const g = ctx.createLinearGradient(cx - w, 0, cx + w, 0);
    g.addColorStop(0, 'rgba(16,13,9,0)');
    g.addColorStop(0.3, `rgba(16,13,9,${a})`);
    g.addColorStop(0.7, `rgba(16,13,9,${a})`);
    g.addColorStop(1, 'rgba(16,13,9,0)');
    ctx.fillStyle = g;
    ctx.fill();
  };
  band(S * 0.85, S * 0.055, 0.92);
  band(S * 0.63, S * 0.075, 0.88);
  band(S * 0.40, S * 0.090, 0.94);
  band(S * 0.13, S * 0.060, 0.84);

  for (let i = 0; i < 420; i++) {
    const x = Math.random() * S, y = Math.random() * S;
    ctx.fillStyle = `rgba(255,255,255,${(0.03 + Math.random() * 0.08).toFixed(3)})`;
    ctx.fillRect(x, y, 0.8 + Math.random() * 1.4, 0.8 + Math.random() * 1.4);
  }

  const bodyShape = makeShape(s => {
    s.moveTo(0.32, 0.02);
    s.bezierCurveTo(0.30, 0.13, 0.24, 0.23, 0.14, 0.28);
    s.bezierCurveTo(0.04, 0.33, -0.06, 0.32, -0.14, 0.26);
    s.bezierCurveTo(-0.20, 0.21, -0.23, 0.14, -0.245, 0.06);
    s.bezierCurveTo(-0.25, 0.02, -0.25, -0.02, -0.245, -0.06);
    s.bezierCurveTo(-0.23, -0.14, -0.19, -0.21, -0.12, -0.25);
    s.bezierCurveTo(-0.02, -0.30, 0.08, -0.29, 0.16, -0.22);
    s.bezierCurveTo(0.24, -0.15, 0.31, -0.06, 0.32, 0.02);
  });
  const dorsalShape = makeShape(s => {
    s.moveTo(0.13, 0.24);
    s.bezierCurveTo(0.06, 0.42, -0.02, 0.55, -0.13, 0.62);
    s.bezierCurveTo(-0.18, 0.65, -0.24, 0.63, -0.27, 0.55);
    s.bezierCurveTo(-0.30, 0.45, -0.28, 0.29, -0.22, 0.14);
    s.bezierCurveTo(-0.16, 0.24, -0.02, 0.28, 0.13, 0.24);
    s.closePath();
  });
  const analShape = makeShape(s => {
    s.moveTo(0.08, -0.22);
    s.bezierCurveTo(0.02, -0.40, -0.05, -0.52, -0.15, -0.59);
    s.bezierCurveTo(-0.20, -0.62, -0.26, -0.60, -0.28, -0.52);
    s.bezierCurveTo(-0.30, -0.42, -0.26, -0.25, -0.20, -0.10);
    s.bezierCurveTo(-0.14, -0.21, 0.0, -0.27, 0.08, -0.22);
    s.closePath();
  });
  const tailShape = makeShape(s => {
    s.moveTo(0, 0.07);
    s.bezierCurveTo(-0.09, 0.17, -0.22, 0.23, -0.34, 0.25);
    s.bezierCurveTo(-0.31, 0.15, -0.30, 0.06, -0.32, 0);
    s.bezierCurveTo(-0.30, -0.06, -0.31, -0.15, -0.34, -0.25);
    s.bezierCurveTo(-0.22, -0.23, -0.09, -0.17, 0, -0.07);
    s.closePath();
  });
  const pectShape = makeShape(s => {
    s.moveTo(0, 0.04);
    s.bezierCurveTo(0.01, -0.02, -0.04, -0.10, -0.13, -0.16);
    s.bezierCurveTo(-0.10, -0.06, -0.07, 0.02, 0, 0.04);
    s.closePath();
  });

  const finD = finTexture(dorsalShape, [-0.04, 0.2], {
    rays: 30, arcs: 4,
    inner: 'rgba(236,240,234,0.88)', mid: 'rgba(224,232,232,0.55)', outer: 'rgba(240,248,250,0.10)',
    ray: 'rgba(48,66,74,0.5)', edge: 'rgba(30,42,48,0.32)', sparks: 120,
    bands: [{ u: 0.28, w: 0.055, a: 0.42 }, { u: 0.63, w: 0.06, a: 0.42 }]
  });
  const finA = finTexture(analShape, [-0.05, -0.17], {
    rays: 28, arcs: 4,
    inner: 'rgba(236,240,234,0.88)', mid: 'rgba(224,232,232,0.55)', outer: 'rgba(240,248,250,0.10)',
    ray: 'rgba(48,66,74,0.5)', edge: 'rgba(30,42,48,0.32)', sparks: 110,
    bands: [{ u: 0.34, w: 0.055, a: 0.42 }, { u: 0.72, w: 0.06, a: 0.42 }]
  });
  const finT = finTexture(tailShape, [0, 0], {
    rays: 30, arcs: 4,
    inner: 'rgba(232,238,236,0.86)', mid: 'rgba(226,234,236,0.55)', outer: 'rgba(240,248,250,0.10)',
    ray: 'rgba(48,66,74,0.48)', edge: 'rgba(30,42,48,0.3)', sparks: 100,
    bands: [{ u: 0.82, w: 0.065, a: 0.42 }, { u: 0.52, w: 0.05, a: 0.26 }]
  });
  const finP = finTexture(pectShape, [0, 0.03], {
    size: 160, rays: 16, arcs: 1,
    inner: 'rgba(240,244,240,0.85)', outer: 'rgba(244,250,252,0.10)',
    ray: 'rgba(48,66,74,0.42)', edge: 'rgba(30,42,48,0.26)', sparks: 40
  });

  angelGeos = {
    tex: clampTex(cv),
    finD, finA, finT, finP,
    body: lensGeo(bodyShape),
    dorsal: shapeGeo(dorsalShape),
    anal: shapeGeo(analShape),
    tail: shapeGeo(tailShape),
    pect: shapeGeo(pectShape),
    filament: new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.012, -0.12, 0),
      new THREE.Vector3(-0.04, -0.28, 0),
      new THREE.Vector3(-0.09, -0.44, 0),
      new THREE.Vector3(-0.16, -0.58, 0)
    ]), 24, 0.006, 5, false)
  };
  return angelGeos;
}

/* ============================================================
   Неоновая тетра: «линза», светящиеся полосы, вуалевые плавники
============================================================ */
let neonAssets = null;

function getNeonAssets() {
  if (neonAssets) return neonAssets;

  const bodyShape = makeShape(s => {
    s.moveTo(0.225, 0.0);
    s.bezierCurveTo(0.215, 0.028, 0.185, 0.05, 0.14, 0.06);
    s.bezierCurveTo(0.09, 0.07, 0.03, 0.07, -0.03, 0.061);
    s.bezierCurveTo(-0.09, 0.052, -0.15, 0.038, -0.195, 0.024);
    s.lineTo(-0.212, 0.018);
    s.lineTo(-0.212, -0.018);
    s.lineTo(-0.195, -0.024);
    s.bezierCurveTo(-0.15, -0.038, -0.09, -0.056, -0.03, -0.066);
    s.bezierCurveTo(0.03, -0.076, 0.09, -0.068, 0.14, -0.048);
    s.bezierCurveTo(0.185, -0.031, 0.215, -0.016, 0.225, 0.0);
  });

  const W = 512, H = 256;
  const cv = canvasOf(W, H), x = cv.getContext('2d');
  const base = x.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#062622');
  base.addColorStop(0.1, '#0c3a34');
  base.addColorStop(0.2, '#12524a');
  base.addColorStop(0.3, '#1a6b62');
  base.addColorStop(0.42, '#2b8e89');
  base.addColorStop(0.5, '#44a8a6');
  base.addColorStop(0.62, '#6fc4c6');
  base.addColorStop(0.78, '#96d2d6');
  base.addColorStop(0.9, '#bfe6e9');
  base.addColorStop(1, '#d8f2f4');
  x.fillStyle = base;
  x.fillRect(0, 0, W, H);

  const ribbon = (ctx, fill, xy) => {
    ctx.beginPath();
    ctx.moveTo(xy[0] * W, xy[1] * H);
    ctx.bezierCurveTo(xy[2] * W, xy[3] * H, xy[4] * W, xy[5] * H, xy[6] * W, xy[7] * H);
    ctx.lineTo(xy[8] * W, xy[9] * H);
    ctx.bezierCurveTo(xy[10] * W, xy[11] * H, xy[12] * W, xy[13] * H, xy[14] * W, xy[15] * H);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  const CYAN = [0.10, 0.275, 0.34, 0.19, 0.64, 0.20, 0.94, 0.255, 0.94, 0.315, 0.64, 0.275, 0.34, 0.285, 0.10, 0.355];
  const RED = [0.07, 0.585, 0.22, 0.52, 0.44, 0.50, 0.62, 0.525, 0.62, 0.605, 0.44, 0.585, 0.24, 0.60, 0.07, 0.665];

  const cg = x.createLinearGradient(0.08 * W, 0, 0.96 * W, 0);
  cg.addColorStop(0, 'rgba(0,190,220,0)');
  cg.addColorStop(0.16, 'rgba(10,205,235,0.92)');
  cg.addColorStop(0.42, 'rgba(30,232,255,1)');
  cg.addColorStop(0.78, 'rgba(10,220,250,0.95)');
  cg.addColorStop(1, 'rgba(30,200,230,0.2)');
  x.save();
  x.shadowColor = 'rgba(30,220,250,0.75)';
  x.shadowBlur = 11;
  ribbon(x, cg, CYAN);
  x.restore();

  x.save();
  x.strokeStyle = 'rgba(200,250,255,0.32)';
  x.shadowColor = 'rgba(110,240,255,0.75)';
  x.shadowBlur = 5;
  x.lineWidth = 1.4;
  x.beginPath();
  x.moveTo(0.16 * W, 0.315 * H);
  x.bezierCurveTo(0.36 * W, 0.24 * H, 0.64 * W, 0.245 * H, 0.90 * W, 0.285 * H);
  x.stroke();
  x.restore();

  const rg = x.createLinearGradient(0.05 * W, 0, 0.66 * W, 0);
  rg.addColorStop(0, 'rgba(235,10,40,0)');
  rg.addColorStop(0.18, 'rgba(235,10,40,1)');
  rg.addColorStop(0.55, 'rgba(240,26,34,0.98)');
  rg.addColorStop(0.68, 'rgba(245,45,35,0)');
  x.save();
  x.shadowColor = 'rgba(255,30,50,0.6)';
  x.shadowBlur = 8;
  ribbon(x, rg, RED);
  x.restore();

  const sheen = x.createRadialGradient(0.45 * W, 0.52 * H, 0, 0.45 * W, 0.52 * H, 0.5 * W);
  sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = sheen;
  x.fillRect(0, 0, W, H);

  for (let i = 0; i < 320; i++) {
    const sx0 = Math.random() * W, sy0 = Math.random() * H;
    x.fillStyle = sy0 < H * 0.5
      ? `rgba(190,250,255,${(0.03 + Math.random() * 0.1).toFixed(3)})`
      : `rgba(255,255,255,${(0.05 + Math.random() * 0.14).toFixed(3)})`;
    x.fillRect(sx0, sy0, 1 + Math.random() * 1.3, 1 + Math.random() * 1.3);
  }

  const ecv = canvasOf(W, H), ex = ecv.getContext('2d');
  ex.fillStyle = '#000';
  ex.fillRect(0, 0, W, H);
  ex.save();
  ex.shadowColor = 'rgba(30,215,250,0.8)';
  ex.shadowBlur = 10;
  ribbon(ex, '#10c6ea', CYAN);
  ex.restore();
  ex.save();
  ex.shadowColor = 'rgba(240,18,45,0.85)';
  ex.shadowBlur = 8;
  ribbon(ex, '#e60f2e', RED);
  ex.restore();

  const tailShape = makeShape(s => {
    s.moveTo(0.012, 0.012);
    s.bezierCurveTo(-0.03, 0.05, -0.09, 0.09, -0.16, 0.105);
    s.bezierCurveTo(-0.135, 0.065, -0.10, 0.03, -0.075, 0.0);
    s.bezierCurveTo(-0.10, -0.03, -0.135, -0.065, -0.16, -0.105);
    s.bezierCurveTo(-0.09, -0.09, -0.03, -0.05, 0.012, -0.012);
    s.closePath();
  });
  const dorsalShape = makeShape(s => {
    s.moveTo(0.055, 0);
    s.bezierCurveTo(0.045, 0.05, 0.015, 0.095, -0.03, 0.112);
    s.bezierCurveTo(-0.05, 0.095, -0.06, 0.052, -0.055, 0);
    s.closePath();
  });
  const adiposeShape = makeShape(s => {
    s.moveTo(0.02, 0);
    s.bezierCurveTo(0.015, 0.02, 0.0, 0.035, -0.02, 0.04);
    s.bezierCurveTo(-0.03, 0.03, -0.03, 0.012, -0.025, 0);
    s.closePath();
  });
  const analShape = makeShape(s => {
    s.moveTo(0.06, 0);
    s.bezierCurveTo(0.03, -0.03, -0.01, -0.055, -0.06, -0.065);
    s.bezierCurveTo(-0.075, -0.045, -0.075, -0.02, -0.06, 0);
    s.closePath();
  });
  const pecShape = makeShape(s => {
    s.moveTo(0.0, 0.012);
    s.bezierCurveTo(-0.03, 0.035, -0.075, 0.025, -0.095, 0.0);
    s.bezierCurveTo(-0.07, -0.02, -0.03, -0.018, 0.0, -0.012);
    s.closePath();
  });

  const finOpts = {
    rays: 26, arcs: 3,
    inner: 'rgba(236,214,206,0.86)', mid: 'rgba(214,232,238,0.5)', outer: 'rgba(242,250,255,0.12)',
    ray: 'rgba(66,96,110,0.48)', edge: 'rgba(30,46,56,0.3)', sparks: 90
  };
  const matBody = fMatP('neonBody2', {
    map: clampTex(cv), emissive: 0xffffff, emissiveMap: clampTex(ecv), emissiveIntensity: 1.0,
    roughness: 0.32, metalness: 0.26, clearcoat: 0.5, clearcoatRoughness: 0.18,
    iridescence: 0.32, iridescenceIOR: 1.3, iridescenceThicknessRange: [120, 320],
    envMapIntensity: 0.95
  });
  const matFin = finMat('neonFin2', finTexture(tailShape, [0, 0], { ...finOpts, rays: 28 }), {
    emissive: 0x2a5560, emissiveIntensity: 0.3
  });
  const matDorsal = finMat('neonDorsal2', finTexture(dorsalShape, [0, 0], { ...finOpts, size: 160, rays: 16, arcs: 2 }), {
    emissive: 0x2a5560, emissiveIntensity: 0.28
  });
  const matAdip = finMat('neonAdip2', finTexture(adiposeShape, [0, 0], { ...finOpts, size: 128, rays: 12, arcs: 1 }), {
    emissive: 0x2a5560, emissiveIntensity: 0.26
  });
  const matAnal = finMat('neonAnal2', finTexture(analShape, [0, 0], { ...finOpts, size: 160, rays: 16, arcs: 2 }), {
    emissive: 0x2a5560, emissiveIntensity: 0.28
  });
  const matPec = finMat('neonPec2', finTexture(pecShape, [0, 0], { ...finOpts, size: 128, rays: 14, arcs: 1 }), {
    emissive: 0x2a5560, emissiveIntensity: 0.26
  });

  neonAssets = {
    body: lensGeo(bodyShape, 0.036, 5, 64),
    bodyMat: matBody,
    tail: shapeGeo(tailShape, 16), tailMat: matFin,
    dorsal: shapeGeo(dorsalShape, 12), dorsalMat: matDorsal,
    adipose: shapeGeo(adiposeShape, 10), adiposeMat: matAdip,
    anal: shapeGeo(analShape, 12), analMat: matAnal,
    pec: shapeGeo(pecShape, 12), pecMat: matPec
  };
  return neonAssets;
}

/* ============================================================
   Золотая рыбка (вуалехвост): чешуя, объёмные вуалевые плавники
============================================================ */
let goldAssets = null;

function getGoldAssets() {
  if (goldAssets) return goldAssets;

  const bodyShape = makeShape(s => {
    s.moveTo(0.185, 0.012);
    s.bezierCurveTo(0.185, 0.07, 0.15, 0.125, 0.085, 0.15);
    s.bezierCurveTo(0.03, 0.17, -0.04, 0.17, -0.09, 0.14);
    s.bezierCurveTo(-0.125, 0.115, -0.15, 0.07, -0.155, 0.03);
    s.lineTo(-0.165, 0.02);
    s.lineTo(-0.165, -0.02);
    s.lineTo(-0.15, -0.03);
    s.bezierCurveTo(-0.145, -0.08, -0.115, -0.125, -0.06, -0.15);
    s.bezierCurveTo(0.0, -0.17, 0.075, -0.165, 0.125, -0.135);
    s.bezierCurveTo(0.165, -0.105, 0.185, -0.055, 0.185, 0.012);
  });

  const S = 512, cv = canvasOf(S, S), x = cv.getContext('2d');
  const base = x.createLinearGradient(0, 0, 0, S);
  base.addColorStop(0, '#b83406');
  base.addColorStop(0.16, '#e14a0a');
  base.addColorStop(0.4, '#ff7c18');
  base.addColorStop(0.62, '#ffa538');
  base.addColorStop(0.82, '#ffd085');
  base.addColorStop(1, '#fff2cf');
  x.fillStyle = base;
  x.fillRect(0, 0, S, S);

  const glow = x.createRadialGradient(0.42 * S, 0.42 * S, 0, 0.42 * S, 0.42 * S, 0.46 * S);
  glow.addColorStop(0, 'rgba(255,215,120,0.38)');
  glow.addColorStop(1, 'rgba(255,215,120,0)');
  x.fillStyle = glow;
  x.fillRect(0, 0, S, S);

  const rowH = S / 23, colW = S / 21;
  x.save();
  x.beginPath();
  x.ellipse(S * 0.49, S * 0.5, S * 0.405, S * 0.365, 0, 0, Math.PI * 2);
  x.clip();
  let row = 0;
  for (let yy = S * 0.1; yy < S * 0.93; yy += rowH, row++) {
    for (let xx = S * 0.03 + (row % 2) * colW * 0.5; xx < S * 0.99; xx += colW) {
      const fade = Math.max(0, 1 - Math.abs(xx - S * 0.45) / (S * 0.5));
      x.strokeStyle = `rgba(255,224,160,${(0.2 + 0.12 * fade).toFixed(3)})`;
      x.lineWidth = 2.4;
      x.beginPath();
      x.arc(xx, yy, colW * 0.42, 0.12 * Math.PI, 0.88 * Math.PI);
      x.stroke();
      x.strokeStyle = `rgba(132,38,0,${(0.16 + 0.1 * fade).toFixed(3)})`;
      x.lineWidth = 1.8;
      x.beginPath();
      x.arc(xx, yy + 2.4, colW * 0.42, 0.16 * Math.PI, 0.84 * Math.PI);
      x.stroke();
    }
  }
  x.restore();

  const belly = x.createLinearGradient(0, S * 0.6, 0, S);
  belly.addColorStop(0, 'rgba(255,240,200,0)');
  belly.addColorStop(1, 'rgba(255,246,220,0.55)');
  x.fillStyle = belly;
  x.fillRect(0, S * 0.6, S, S * 0.4);

  x.strokeStyle = 'rgba(150,48,0,0.42)';
  x.lineWidth = 5;
  x.beginPath();
  x.moveTo(0.78 * S, 0.26 * S);
  x.bezierCurveTo(0.70 * S, 0.40 * S, 0.70 * S, 0.62 * S, 0.78 * S, 0.76 * S);
  x.stroke();
  x.strokeStyle = 'rgba(255,225,160,0.32)';
  x.lineWidth = 2.5;
  x.beginPath();
  x.moveTo(0.795 * S, 0.28 * S);
  x.bezierCurveTo(0.72 * S, 0.42 * S, 0.72 * S, 0.60 * S, 0.795 * S, 0.74 * S);
  x.stroke();

  x.fillStyle = 'rgba(190,70,20,0.35)';
  x.beginPath();
  x.ellipse(0.975 * S, 0.55 * S, 0.02 * S, 0.035 * S, 0, 0, Math.PI * 2);
  x.fill();

  for (let i = 0; i < 420; i++) {
    const sx0 = Math.random() * S, sy0 = Math.random() * S;
    x.fillStyle = Math.random() < 0.65
      ? `rgba(255,245,210,${(0.03 + Math.random() * 0.1).toFixed(3)})`
      : `rgba(120,35,0,${(0.02 + Math.random() * 0.06).toFixed(3)})`;
    x.fillRect(sx0, sy0, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5);
  }

  /* bump-карта чешуи */
  const B = 256, bcv = canvasOf(B, B), bx = bcv.getContext('2d');
  bx.fillStyle = '#808080';
  bx.fillRect(0, 0, B, B);
  bx.save();
  bx.beginPath();
  bx.ellipse(B * 0.49, B * 0.5, B * 0.405, B * 0.365, 0, 0, Math.PI * 2);
  bx.clip();
  const bCol = B / 21, bRow = B / 23;
  let br2 = 0;
  for (let yy = B * 0.1; yy < B * 0.93; yy += bRow, br2++) {
    for (let xx = B * 0.03 + (br2 % 2) * bCol * 0.5; xx < B * 0.99; xx += bCol) {
      bx.strokeStyle = 'rgba(30,30,30,0.85)';
      bx.lineWidth = 3;
      bx.beginPath();
      bx.arc(xx, yy, bCol * 0.42, 0.12 * Math.PI, 0.88 * Math.PI);
      bx.stroke();
      bx.strokeStyle = 'rgba(235,235,235,0.8)';
      bx.lineWidth = 2.4;
      bx.beginPath();
      bx.arc(xx, yy - 2, bCol * 0.42, 0.15 * Math.PI, 0.85 * Math.PI);
      bx.stroke();
    }
  }
  bx.restore();
  bx.strokeStyle = 'rgba(40,40,40,0.85)';
  bx.lineWidth = 4;
  bx.beginPath();
  bx.moveTo(0.78 * B, 0.26 * B);
  bx.bezierCurveTo(0.70 * B, 0.40 * B, 0.70 * B, 0.62 * B, 0.78 * B, 0.76 * B);
  bx.stroke();

  const tailShape = makeShape(s => {
    s.moveTo(0.01, 0.025);
    s.bezierCurveTo(-0.06, 0.09, -0.12, 0.19, -0.26, 0.245);
    s.bezierCurveTo(-0.34, 0.27, -0.43, 0.24, -0.47, 0.19);
    s.bezierCurveTo(-0.42, 0.16, -0.40, 0.10, -0.36, 0.055);
    s.bezierCurveTo(-0.33, 0.015, -0.31, -0.01, -0.30, -0.03);
    s.bezierCurveTo(-0.34, -0.06, -0.40, -0.12, -0.45, -0.19);
    s.bezierCurveTo(-0.39, -0.23, -0.33, -0.26, -0.25, -0.235);
    s.bezierCurveTo(-0.12, -0.18, -0.05, -0.09, 0.01, -0.025);
    s.closePath();
  });
  const dorsalShape = makeShape(s => {
    s.moveTo(0.075, 0.0);
    s.bezierCurveTo(0.07, 0.07, 0.045, 0.15, -0.01, 0.20);
    s.bezierCurveTo(-0.05, 0.235, -0.10, 0.235, -0.13, 0.20);
    s.bezierCurveTo(-0.14, 0.155, -0.125, 0.085, -0.105, 0.02);
    s.bezierCurveTo(-0.06, 0.03, -0.01, 0.025, 0.075, 0.0);
    s.closePath();
  });
  const pecShape = makeShape(s => {
    s.moveTo(0.0, 0.02);
    s.bezierCurveTo(-0.04, 0.06, -0.10, 0.07, -0.145, 0.02);
    s.bezierCurveTo(-0.17, -0.02, -0.13, -0.075, -0.075, -0.07);
    s.bezierCurveTo(-0.035, -0.062, -0.005, -0.025, 0.0, 0.02);
    s.closePath();
  });

  const tailTexA = finTexture(tailShape, [0, 0], {
    size: 256, rays: 34, arcs: 4,
    inner: 'rgba(255,150,48,0.9)', mid: 'rgba(255,176,82,0.72)', outer: 'rgba(255,224,160,0.14)',
    ray: 'rgba(170,62,6,0.55)', edge: 'rgba(150,55,5,0.35)', sparks: 140
  });
  const tailTexB = finTexture(tailShape, [0, 0], {
    size: 256, rays: 28, arcs: 2,
    inner: 'rgba(255,196,110,0.72)', mid: 'rgba(255,214,140,0.5)', outer: 'rgba(255,240,205,0.08)',
    ray: 'rgba(200,90,20,0.4)', edge: 'rgba(180,80,20,0.25)', sparks: 90
  });
  const dorsalTex = finTexture(dorsalShape, [0.0, 0.02], {
    size: 224, rays: 26, arcs: 3,
    inner: 'rgba(255,140,42,0.9)', mid: 'rgba(255,170,74,0.7)', outer: 'rgba(255,220,150,0.12)',
    ray: 'rgba(170,62,6,0.5)', edge: 'rgba(150,55,5,0.32)', sparks: 90
  });
  const pecTex = finTexture(pecShape, [0.0, 0.02], {
    size: 192, rays: 20, arcs: 2,
    inner: 'rgba(255,158,60,0.82)', mid: 'rgba(255,190,100,0.6)', outer: 'rgba(255,230,170,0.1)',
    ray: 'rgba(180,75,12,0.45)', edge: 'rgba(160,65,10,0.28)', sparks: 60
  });

  const bodyMat = fMatP('goldBody2', {
    map: clampTex(cv), bumpMap: clampTex(bcv, false), bumpScale: 0.04,
    roughness: 0.24, metalness: 0.38, clearcoat: 0.9, clearcoatRoughness: 0.1,
    iridescence: 0.3, iridescenceIOR: 1.35, iridescenceThicknessRange: [90, 280],
    emissive: 0xff5a00, emissiveIntensity: 0.08, envMapIntensity: 1.25
  });
  const tailMatA = finMat('goldTailA', tailTexA, { opacity: 0.93, emissive: 0xff6a10, emissiveIntensity: 0.28 });
  const tailMatB = finMat('goldTailB', tailTexB, { opacity: 0.86, emissive: 0xff8a2a, emissiveIntensity: 0.24, color: 0xffe8cc });
  const dorsalMat = finMat('goldDorsal', dorsalTex, { opacity: 0.95, emissive: 0xff6a10, emissiveIntensity: 0.26 });
  const pecMat = finMat('goldPec', pecTex, { opacity: 0.92, emissive: 0xff6a10, emissiveIntensity: 0.24 });

  goldAssets = {
    body: lensGeo(bodyShape, 0.085, 7, 72),
    bodyMat,
    tail: shapeGeo(tailShape, 20), tailMatA, tailMatB,
    dorsal: shapeGeo(dorsalShape, 16), dorsalMat,
    pec: shapeGeo(pecShape, 12), pecMat
  };
  return goldAssets;
}

function makeFish(type) {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  g.add(inner);
  const u = {
    type,
    radius: 0.22,
    speed: 0.45,
    dir: new THREE.Vector3(1, 0, 0),
    wander: new THREE.Vector3(1, 0, 0),
    wt: 0,
    phase: Math.random() * Math.PI * 2,
    tailSpeed: 7,
    tail: null,
    finL: null,
    finR: null,
    inner,
    finBaseL: 0,
    finBaseR: 0,
    esc: 0,
    escDir: new THREE.Vector3()
  };
  let tailPivot = null;

  if (type === 0) {
    /* неоновая тетра: «линза», светящиеся полосы, вуалевые плавники */
    const G = getNeonAssets();
    fPart(inner, G.body, G.bodyMat, 0, 0, 0, 1, 1, 1);
    fPart(inner, G.dorsal, G.dorsalMat, 0, 0.05, 0, 1, 1, 1);
    fPart(inner, G.anal, G.analMat, -0.075, -0.056, 0, 1, 1, 1);
    fPart(inner, G.adipose, G.adiposeMat, -0.118, 0.05, 0, 1, 1, 1);
    tailPivot = new THREE.Group();
    tailPivot.position.set(-0.19, 0, 0);
    inner.add(tailPivot);
    fPart(tailPivot, G.tail, G.tailMat, 0, 0, 0, 1, 1, 1);
    u.finL = new THREE.Group();
    u.finL.position.set(0.085, -0.022, 0.028);
    inner.add(u.finL);
    fPart(u.finL, G.pec, G.pecMat, 0, 0, 0, 0.9, 0.9, 1, 0, 0, 0.3);
    u.finR = new THREE.Group();
    u.finR.position.set(0.085, -0.022, -0.028);
    inner.add(u.finR);
    fPart(u.finR, G.pec, G.pecMat, 0, 0, 0, 0.9, 0.9, 1, 0, 0, 0.3);
    u.finBaseL = 0.85;
    u.finBaseR = -0.85;
    const iris = fMat('neonIris', { color: 0xbfe8f2, metalness: 0.75, roughness: 0.18, emissive: 0x3a8fa8, emissiveIntensity: 0.6, envMapIntensity: 1.4 });
    const pupil = fMat('eye', { color: 0x04070a, roughness: 0.15, metalness: 0.3 });
    const eyeHi = fMat('eyeHi', { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.2 });
    for (const s of [-1, 1]) {
      fPart(inner, FGEO.sphere, iris, 0.152, 0.022, s * 0.023, 0.021, 0.021, 0.012);
      fPart(inner, FGEO.sphere, pupil, 0.158, 0.022, s * 0.031, 0.013, 0.013, 0.007);
      fPart(inner, FGEO.sphere, eyeHi, 0.162, 0.027, s * 0.036, 0.0045, 0.0045, 0.003);
    }
    u.radius = 0.24;
    u.speed = 0.55;
    u.tailSpeed = 9;
  } else if (type === 1) {
    /* скалярия — жемчужное тело, длинные плавники, полосатый окрас */
    const G = getAngelGeos();
    const body = fMatP('angelBody', {
      map: G.tex, color: 0xffffff, metalness: 0.08, roughness: 0.36,
      clearcoat: 0.45, clearcoatRoughness: 0.3,
      iridescence: 0.34, iridescenceIOR: 1.35, iridescenceThicknessRange: [120, 380],
      emissive: 0x0a161c, emissiveIntensity: 0.06, envMapIntensity: 0.9
    });
    const finD = finMat('angelDorsal', G.finD, { opacity: 0.95, emissive: 0x22444c, emissiveIntensity: 0.35 });
    const finA = finMat('angelAnal', G.finA, { opacity: 0.95, emissive: 0x22444c, emissiveIntensity: 0.35 });
    const finT = finMat('angelTail', G.finT, { opacity: 0.95, emissive: 0x22444c, emissiveIntensity: 0.35 });
    const finP = finMat('angelPect', G.finP, { opacity: 0.92, emissive: 0x22444c, emissiveIntensity: 0.32 });
    const pelvicMat = fMat('angelPelvic', {
      color: 0xf4f7f2, transparent: true, opacity: 0.9,
      roughness: 0.32, metalness: 0.04, emissive: 0x203028, emissiveIntensity: 0.2
    });
    const iris = fMat('angelIris', { color: 0xff5a22, metalness: 0.3, roughness: 0.3, emissive: 0xff3a08, emissiveIntensity: 0.75 });
    const pupil = fMat('angelPupil', { color: 0x050607, roughness: 0.1, metalness: 0.25 });
    fPart(inner, G.body, body, 0, 0, 0, 1, 1, 1);
    fPart(inner, G.dorsal, finD, 0, 0, 0, 1, 1, 1);
    fPart(inner, G.anal, finA, 0, 0, 0, 1, 1, 1);
    u.finL = new THREE.Group();
    u.finL.position.set(0.14, 0, 0.038);
    inner.add(u.finL);
    fPart(u.finL, G.pect, finP, 0, 0, 0, 0.9, 0.9, 1, 0, 0, 0.1);
    u.finR = new THREE.Group();
    u.finR.position.set(0.14, 0, -0.038);
    inner.add(u.finR);
    fPart(u.finR, G.pect, finP, 0, 0, 0, 0.9, 0.9, 1, 0, 0, -0.1);
    u.finBaseL = 0.5;
    u.finBaseR = -0.5;
    tailPivot = new THREE.Group();
    tailPivot.position.set(-0.22, 0, 0);
    inner.add(tailPivot);
    fPart(tailPivot, G.tail, finT, 0, 0, 0, 1, 1, 1);
    u.pelvicL = new THREE.Group();
    u.pelvicL.position.set(0.05, -0.24, 0.012);
    u.pelvicL.rotation.y = 0.10;
    inner.add(u.pelvicL);
    fPart(u.pelvicL, G.filament, pelvicMat, 0, 0, 0, 1, 1, 1);
    u.pelvicR = new THREE.Group();
    u.pelvicR.position.set(0.05, -0.24, -0.012);
    u.pelvicR.rotation.y = -0.10;
    inner.add(u.pelvicR);
    fPart(u.pelvicR, G.filament, pelvicMat, 0, 0, 0, 1, 1, 1);
    const eyeHi = fMat('eyeHi', { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.2 });
    for (const s of [-1, 1]) {
      fPart(inner, FGEO.sphere, iris, 0.235, 0.06, s * 0.036, 0.024, 0.024, 0.012);
      fPart(inner, FGEO.sphere, pupil, 0.241, 0.06, s * 0.045, 0.011, 0.011, 0.007);
      fPart(inner, FGEO.sphere, eyeHi, 0.244, 0.064, s * 0.050, 0.005, 0.005, 0.003);
    }
    inner.scale.set(1, 1.12, 1);
    u.radius = 0.32;
    u.speed = 0.38;
    u.tailSpeed = 4.5;
  } else {
    /* золотая рыбка (вуалехвост): чешуйчатое тело, многослойный вуалевый хвост */
    const G = getGoldAssets();
    fPart(inner, G.body, G.bodyMat, 0, 0, 0, 1, 1, 1);
    fPart(inner, G.dorsal, G.dorsalMat, -0.02, 0.132, 0, 1, 1, 1);
    fPart(inner, G.dorsal, G.dorsalMat, -0.066, -0.128, 0, 0.7, -0.78, 1);
    tailPivot = new THREE.Group();
    tailPivot.position.set(-0.15, 0, 0);
    inner.add(tailPivot);
    fPart(tailPivot, G.tail, G.tailMatA, -0.02, 0, -0.012, 1.05, 1.08, 1, 0, 0, 0.05);
    fPart(tailPivot, G.tail, G.tailMatB, 0.0, 0, 0.012, 0.88, 0.92, 1, 0, 0, -0.04);
    fPart(tailPivot, G.tail, G.tailMatA, -0.004, 0, 0, 0.66, 0.72, 1, 0, 0, 0.02);
    u.finL = new THREE.Group();
    u.finL.position.set(0.092, -0.04, 0.068);
    inner.add(u.finL);
    fPart(u.finL, G.pec, G.pecMat, 0, 0, 0, 0.95, 0.9, 1, 0, 0, 0.18);
    u.finR = new THREE.Group();
    u.finR.position.set(0.092, -0.04, -0.068);
    inner.add(u.finR);
    fPart(u.finR, G.pec, G.pecMat, 0, 0, 0, 0.95, 0.9, 1, 0, 0, 0.18);
    u.finBaseL = 0.7;
    u.finBaseR = -0.7;
    fPart(inner, G.pec, G.pecMat, 0.035, -0.135, 0.022, 0.55, 0.5, 1, 0, 0.35, 1.05);
    fPart(inner, G.pec, G.pecMat, 0.035, -0.135, -0.022, 0.55, 0.5, 1, 0, -0.35, 1.05);
    const iris = fMat('goldIris', { color: 0xffc45a, metalness: 0.7, roughness: 0.2, emissive: 0xd06a00, emissiveIntensity: 0.55, envMapIntensity: 1.4 });
    const pupil = fMat('eye', { color: 0x04070a, roughness: 0.15, metalness: 0.3 });
    const eyeHi = fMat('eyeHi', { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.2 });
    for (const s of [-1, 1]) {
      fPart(inner, FGEO.sphere, iris, 0.135, 0.044, s * 0.058, 0.027, 0.027, 0.015);
      fPart(inner, FGEO.sphere, pupil, 0.141, 0.044, s * 0.066, 0.016, 0.016, 0.009);
      fPart(inner, FGEO.sphere, eyeHi, 0.146, 0.051, s * 0.072, 0.006, 0.006, 0.004);
    }
    u.radius = 0.28;
    u.speed = 0.42;
    u.tailSpeed = 6;
  }

  u.tail = tailPivot;
  const s = type === 1 ? 0.72 + Math.random() * 0.12 : 0.85 + Math.random() * 0.25;
  g.scale.setScalar(s);
  u.radius *= s;
  u.speed *= 0.9 + Math.random() * 0.2;
  g.userData = u;
  return g;
}

/* ============================================================
   Навигация рыбок (координаты локальны для арены)
=========================================================== */
const _fishQ = new THREE.Quaternion();
const _fishFwd = new THREE.Vector3(1, 0, 0);
const _fishNext = new THREE.Vector3();
const _fishPushV = new THREE.Vector3();
const _fishDesired = new THREE.Vector3();
const _fishNormal = new THREE.Vector3();
const _fishTan = new THREE.Vector3();
const _fishBit = new THREE.Vector3();
const _fishSkip = new THREE.Vector3();
const _fishNear = { center: new THREE.Vector3(), dist: 0, found: false };
const _elemPos = new THREE.Vector3();

function pieceElemPos(piece, e, out) {
  const g = piece.group.position;
  const m = e.mesh.position;
  return out.set(g.x + m.x, g.y + m.y, g.z + m.z);
}

function fishBounds(board) {
  const W = board.width, H = board.height, D = board.depth;
  const zPad = Math.max(0.05, D / 2 - 0.5);
  return { x0: -W / 2 + 0.5, x1: W / 2 - 0.5, y0: 0.45, y1: H - 0.45, z0: -D / 2 + zPad, z1: D / 2 - zPad };
}

function clampFish(p, b) {
  p.x = THREE.MathUtils.clamp(p.x, b.x0, b.x1);
  p.y = THREE.MathUtils.clamp(p.y, b.y0, b.y1);
  p.z = THREE.MathUtils.clamp(p.z, b.z0, b.z1);
}

function fishPush(board, piece, p, rad, out) {
  const W = board.width, D = board.depth;
  const xi = Math.round(p.x + (W - 1) / 2);
  const yi = Math.floor(p.y);
  const zi = Math.round(p.z + (D - 1) / 2);
  for (let z = zi - 1; z <= zi + 1; z++) {
    for (let x = xi - 1; x <= xi + 1; x++) {
      for (let y = yi - 1; y <= yi + 1; y++) {
        if (!board.cellAt(x, y, z)) continue;
        const dx = p.x - board.wx(x), dy = p.y - board.wy(y), dz = p.z - board.wz(z);
        const R = rad + 0.44, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) || 0.001, w = (R - d) / R;
          out.x += dx / d * w;
          out.y += dy / d * w;
          out.z += dz / d * w;
        }
      }
    }
  }
  if (piece) {
    for (const e of piece.elems) {
      pieceElemPos(piece, e, _elemPos);
      const dx = p.x - _elemPos.x, dy = p.y - _elemPos.y, dz = p.z - _elemPos.z;
      const R = rad + 0.58, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < R * R) {
        const d = Math.sqrt(d2) || 0.001, w = (R - d) / R;
        out.x += dx / d * w;
        out.y += dy / d * w;
        out.z += dz / d * w;
      }
    }
    const lr = board.landingRow(piece.x, piece.z, piece.row);
    for (let i = 0; i < piece.elems.length; i++) {
      const dx = p.x - board.wx(piece.x), dy = p.y - board.wy(lr + i), dz = p.z - board.wz(piece.z);
      const R = rad + 0.72, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < R * R) {
        const d = Math.sqrt(d2) || 0.001, w = (R - d) / R * 0.8;
        out.x += dx / d * w;
        out.y += dy / d * w;
        out.z += dz / d * w;
      }
    }
  }
}

function fishHits(board, piece, p, rad) {
  const W = board.width, D = board.depth;
  const xi = Math.round(p.x + (W - 1) / 2);
  const yi = Math.floor(p.y);
  const zi = Math.round(p.z + (D - 1) / 2);
  for (let z = zi - 1; z <= zi + 1; z++) {
    for (let x = xi - 1; x <= xi + 1; x++) {
      for (let y = yi - 1; y <= yi + 1; y++) {
        if (!board.cellAt(x, y, z)) continue;
        const dx = p.x - board.wx(x), dy = p.y - board.wy(y), dz = p.z - board.wz(z);
        const R = rad + 0.42;
        if (dx * dx + dy * dy + dz * dz < R * R) return true;
      }
    }
  }
  if (piece) {
    for (const e of piece.elems) {
      pieceElemPos(piece, e, _elemPos);
      const dx = p.x - _elemPos.x, dy = p.y - _elemPos.y, dz = p.z - _elemPos.z;
      const R = rad + 0.42;
      if (dx * dx + dy * dy + dz * dz < R * R) return true;
    }
  }
  return false;
}

function fishNearest(board, piece, p, maxR, out) {
  let bestD2 = maxR * maxR;
  out.found = false;
  const W = board.width, D = board.depth;
  const xi = Math.round(p.x + (W - 1) / 2);
  const yi = Math.floor(p.y);
  const zi = Math.round(p.z + (D - 1) / 2);
  const r = Math.ceil(maxR);
  for (let z = zi - r; z <= zi + r; z++) {
    for (let x = xi - r; x <= xi + r; x++) {
      for (let y = yi - r; y <= yi + r; y++) {
        if (!board.cellAt(x, y, z)) continue;
        const dx = p.x - board.wx(x), dy = p.y - board.wy(y), dz = p.z - board.wz(z);
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          out.center.set(board.wx(x), board.wy(y), board.wz(z));
          out.found = true;
        }
      }
    }
  }
  if (piece) {
    for (const e of piece.elems) {
      pieceElemPos(piece, e, _elemPos);
      const dx = p.x - _elemPos.x, dy = p.y - _elemPos.y, dz = p.z - _elemPos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        out.center.copy(_elemPos);
        out.found = true;
      }
    }
  }
  out.dist = Math.sqrt(bestD2);
  return out.found;
}

function fishClearance(board, piece, p, maxR) {
  let best2 = maxR * maxR;
  const W = board.width, D = board.depth;
  const xi = Math.round(p.x + (W - 1) / 2);
  const yi = Math.floor(p.y);
  const zi = Math.round(p.z + (D - 1) / 2);
  const r = Math.ceil(maxR);
  for (let z = zi - r; z <= zi + r; z++) {
    for (let x = xi - r; x <= xi + r; x++) {
      for (let y = yi - r; y <= yi + r; y++) {
        if (!board.cellAt(x, y, z)) continue;
        const dx = p.x - board.wx(x), dy = p.y - board.wy(y), dz = p.z - board.wz(z);
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < best2) best2 = d2;
      }
    }
  }
  if (piece) {
    for (const e of piece.elems) {
      pieceElemPos(piece, e, _elemPos);
      const dx = p.x - _elemPos.x, dy = p.y - _elemPos.y, dz = p.z - _elemPos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < best2) best2 = d2;
    }
  }
  return Math.sqrt(best2);
}

function fishClearanceEx(board, piece, p, maxR, skip) {
  let best2 = maxR * maxR;
  const W = board.width, D = board.depth;
  const xi = Math.round(p.x + (W - 1) / 2);
  const yi = Math.floor(p.y);
  const zi = Math.round(p.z + (D - 1) / 2);
  const r = Math.ceil(maxR);
  for (let z = zi - r; z <= zi + r; z++) {
    for (let x = xi - r; x <= xi + r; x++) {
      for (let y = yi - r; y <= yi + r; y++) {
        if (!board.cellAt(x, y, z)) continue;
        const cx = board.wx(x), cy = board.wy(y), cz = board.wz(z);
        if (skip && Math.abs(cx - skip.x) < 1e-6 && Math.abs(cy - skip.y) < 1e-6 && Math.abs(cz - skip.z) < 1e-6) continue;
        const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < best2) best2 = d2;
      }
    }
  }
  if (piece) {
    for (const e of piece.elems) {
      pieceElemPos(piece, e, _elemPos);
      if (skip && _elemPos.distanceToSquared(skip) < 1e-8) continue;
      const dx = p.x - _elemPos.x, dy = p.y - _elemPos.y, dz = p.z - _elemPos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < best2) best2 = d2;
    }
  }
  return Math.sqrt(best2);
}

function pickEscapeDir(board, piece, p, out) {
  if (!fishNearest(board, piece, p, 2.4, _fishNear)) {
    out.copy(FISH_UP);
    return;
  }
  _fishNormal.copy(p).sub(_fishNear.center);
  if (_fishNormal.lengthSq() < 1e-6) _fishNormal.copy(FISH_UP);
  else _fishNormal.normalize();
  _fishTan.crossVectors(_fishNormal, FISH_UP);
  if (_fishTan.lengthSq() < 1e-6) _fishTan.set(1, 0, 0);
  _fishTan.normalize();
  _fishBit.crossVectors(_fishNormal, _fishTan).normalize();
  let best = -1;
  const L = 0.4;
  const test = (dx, dy, dz) => {
    _fishNext.set(p.x + dx * L, p.y + dy * L, p.z + dz * L);
    const c = fishClearance(board, piece, _fishNext, 1.6);
    if (c > best) {
      best = c;
      out.set(dx, dy, dz);
    }
  };
  test(_fishNormal.x, _fishNormal.y, _fishNormal.z);
  for (const t of [_fishTan, _fishBit]) {
    for (const s of [1, -1]) {
      for (const a of [0.9, 1.5]) {
        const ca = Math.cos(a), sa = Math.sin(a) * s;
        test(
          _fishNormal.x * ca + t.x * sa,
          _fishNormal.y * ca + t.y * sa,
          _fishNormal.z * ca + t.z * sa
        );
      }
    }
  }
  out.normalize();
}

function fishEscape(board, piece, f, b, dt) {
  const u = f.userData;
  if (fishNearest(board, piece, f.position, 2.4, _fishNear)) _fishSkip.copy(_fishNear.center);
  else _fishSkip.copy(f.position);
  const d0 = f.position.distanceTo(_fishSkip);
  const s0 = fishClearanceEx(board, piece, f.position, 1.6, _fishSkip);
  pickEscapeDir(board, piece, f.position, _fishPushV);
  if (u.escDir.lengthSq() < 1e-6) u.escDir.copy(_fishPushV);
  else u.escDir.lerp(_fishPushV, Math.min(1, dt * 4)).normalize();
  const ang = u.dir.angleTo(u.escDir);
  if (ang > 1e-4) u.dir.lerp(u.escDir, Math.min(1, (7 * dt) / ang)).normalize();
  u.esc = Math.min(1, u.esc + dt * 5);
  const sp = u.speed * (1 + 0.9 * u.esc);
  _fishNext.copy(f.position).addScaledVector(u.dir, sp * dt);
  clampFish(_fishNext, b);
  const d1 = _fishNext.distanceTo(_fishSkip);
  const s1 = fishClearanceEx(board, piece, _fishNext, 1.6, _fishSkip);
  if (d1 >= d0 - 0.005 && (s1 >= s0 - 0.01 || s1 >= u.radius + 0.44)) f.position.copy(_fishNext);
  if (board.depth === 1) {
    u.dir.z *= 0.15;
    u.dir.normalize();
  }
}

export class FishSchool {
  constructor(parent, { maxFish = 10 } = {}) {
    this.maxFish = maxFish;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.fishes = [];
    this.board = null;
  }

  rebuild(board, enabled, maxFish = this.maxFish) {
    this.maxFish = maxFish;
    this.board = board;
    this.group.clear();
    this.fishes = [];
    this.group.visible = enabled !== false;

    const b = fishBounds(board);
    const vol = board.width * board.height * board.depth;
    const n = Math.max(2, Math.min(maxFish, Math.round(2 + vol / 90)));

    for (let i = 0; i < n; i++) {
      const f = makeFish(i % 3);
      const u = f.userData;
      let placed = false;
      for (let tr = 0; tr < 50 && !placed; tr++) {
        const p = new THREE.Vector3(
          THREE.MathUtils.lerp(b.x0, b.x1, Math.random()),
          THREE.MathUtils.lerp(b.y0, b.y1, Math.random()),
          THREE.MathUtils.lerp(b.z0, b.z1, Math.random())
        );
        if (!fishHits(board, null, p, u.radius)) {
          f.position.copy(p);
          placed = true;
        }
      }
      if (!placed) f.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);

      u.dir.set(1, 0, 0).applyAxisAngle(FISH_UP, Math.random() * Math.PI * 2);
      u.dir.y = (Math.random() - 0.5) * 0.2;
      u.dir.normalize();
      if (board.depth === 1) {
        u.dir.z *= 0.15;
        u.dir.normalize();
      }
      f.quaternion.setFromUnitVectors(_fishFwd, u.dir);
      this.fishes.push(f);
      this.group.add(f);
    }
  }

  setVisible(v) {
    this.group.visible = !!v;
  }

  update(dt, piece) {
    if (!this.group.visible || !this.fishes.length || !this.board) return;
    const board = this.board;
    const b = fishBounds(board);
    const t = uTime.value;

    for (const f of this.fishes) {
      const u = f.userData;
      u.wt -= dt;
      if (u.wt <= 0) {
        u.wt = 1.2 + Math.random() * 2.2;
        u.wander.set(Math.random() * 2 - 1, (Math.random() * 2 - 1) * 0.55, Math.random() * 2 - 1).normalize();
      }

      if (fishHits(board, piece, f.position, u.radius)) {
        fishEscape(board, piece, f, b, dt);
      } else {
        u.esc = Math.max(0, u.esc - dt * 2.5);
        _fishPushV.set(0, 0, 0);
        fishPush(board, piece, f.position, u.radius + 0.38, _fishPushV);
        const soft = 0.3;
        if (f.position.x < b.x0 + soft) _fishPushV.x += (b.x0 + soft - f.position.x) * 4;
        if (f.position.x > b.x1 - soft) _fishPushV.x -= (f.position.x - (b.x1 - soft)) * 4;
        if (f.position.y < b.y0 + soft) _fishPushV.y += (b.y0 + soft - f.position.y) * 4;
        if (f.position.y > b.y1 - soft) _fishPushV.y -= (f.position.y - (b.y1 - soft)) * 4;
        if (f.position.z < b.z0 + soft) _fishPushV.z += (b.z0 + soft - f.position.z) * 4;
        if (f.position.z > b.z1 - soft) _fishPushV.z -= (f.position.z - (b.z1 - soft)) * 4;

        _fishDesired.copy(u.wander).multiplyScalar(1.1).addScaledVector(_fishPushV, 3.6);
        if (_fishDesired.lengthSq() < 1e-6) _fishDesired.copy(u.dir);
        _fishDesired.normalize();

        if (fishNearest(board, piece, f.position, u.radius + 1.3, _fishNear) && _fishNear.dist < u.radius + 0.7) {
          _fishNormal.copy(f.position).sub(_fishNear.center);
          if (_fishNormal.lengthSq() < 1e-6) _fishNormal.copy(FISH_UP);
          else _fishNormal.normalize();
          const into = _fishDesired.dot(_fishNormal);
          if (into < 0) _fishDesired.addScaledVector(_fishNormal, -into);
          _fishDesired.addScaledVector(_fishNormal, 0.5).normalize();
        }
        if (board.depth === 1) {
          _fishDesired.z *= 0.15;
          _fishDesired.normalize();
        }

        const ang = u.dir.angleTo(_fishDesired);
        if (ang > 1e-4) u.dir.lerp(_fishDesired, Math.min(1, (4.2 * dt) / ang)).normalize();
        _fishNext.copy(f.position).addScaledVector(u.dir, u.speed * dt);
        clampFish(_fishNext, b);

        const c0 = fishClearance(board, piece, f.position, u.radius + 1.6);
        if (fishClearance(board, piece, _fishNext, u.radius + 1.6) < c0 - 1e-4) {
          if (fishNearest(board, piece, f.position, u.radius + 1.5, _fishNear)) {
            _fishNormal.copy(f.position).sub(_fishNear.center);
            if (_fishNormal.lengthSq() < 1e-6) _fishNormal.copy(FISH_UP);
            else _fishNormal.normalize();
            _fishTan.copy(u.dir).addScaledVector(_fishNormal, -u.dir.dot(_fishNormal));
            if (_fishTan.lengthSq() < 1e-4) {
              _fishTan.crossVectors(_fishNormal, FISH_UP);
              if (_fishTan.lengthSq() < 1e-4) _fishTan.set(1, 0, 0);
            }
            _fishTan.normalize();
            if (_fishTan.dot(u.dir) < 0) _fishTan.negate();
            const ang2 = u.dir.angleTo(_fishTan);
            if (ang2 > 1e-4) u.dir.lerp(_fishTan, Math.min(1, (7 * dt) / ang2)).normalize();
            _fishNext.copy(f.position).addScaledVector(u.dir, u.speed * dt * 0.85);
            clampFish(_fishNext, b);
            if (fishClearance(board, piece, _fishNext, u.radius + 1.6) >= c0 - 1e-4) f.position.copy(_fishNext);
          }
        } else {
          f.position.copy(_fishNext);
        }
      }

      _fishQ.setFromUnitVectors(_fishFwd, u.dir);
      f.quaternion.slerp(_fishQ, Math.min(1, dt * 3.5));
      if (u.tail) u.tail.rotation.y = Math.sin(t * u.tailSpeed + u.phase) * 0.55;
      if (u.finL) u.finL.rotation.y = u.finBaseL + Math.sin(t * u.tailSpeed * 0.9 + u.phase + 1.3) * 0.45;
      if (u.finR) u.finR.rotation.y = u.finBaseR + Math.sin(t * u.tailSpeed * 0.9 + u.phase + 1.3) * 0.45;
      if (u.pelvicL) u.pelvicL.rotation.z = Math.sin(t * 1.4 + u.phase) * 0.07;
      if (u.pelvicR) u.pelvicR.rotation.z = Math.sin(t * 1.4 + u.phase + 0.6) * 0.07;
      u.inner.rotation.x = Math.sin(t * 1.6 + u.phase) * 0.08;
      u.inner.rotation.y = Math.sin(t * 1.15 + u.phase * 1.7) * 0.055;
    }
  }
}
