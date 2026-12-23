import * as THREE from 'three';
import { texOf } from '../engine/textures.js';
import { uTime } from '../engine/uniforms.js';

const FISH_UP = new THREE.Vector3(0, 1, 0);

const FGEO = {
  sphere: new THREE.SphereGeometry(1, 20, 14),
  box: new THREE.BoxGeometry(1, 1, 1),
  cone3: new THREE.ConeGeometry(1, 1, 3),
  cone4: new THREE.ConeGeometry(1, 1, 4)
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

function fEyes(parent, x, y, z) {
  const eye = fMat('eye', { color: 0x04070a, roughness: 0.15, metalness: 0.3 });
  const hi = fMat('eyeHi', { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.2 });
  for (const s of [-1, 1]) {
    fPart(parent, FGEO.sphere, eye, x, y, s * z, 0.032, 0.032, 0.022);
    fPart(parent, FGEO.sphere, hi, x + 0.006, y + 0.008, s * (z + 0.016), 0.011, 0.011, 0.009);
  }
}

/* ============================================================
   Скалярия: процедурные текстуры и геометрия
=========================================================== */
let angelGeos = null;

function getAngelGeos() {
  if (angelGeos) return angelGeos;

  const canvasOf = size => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return c;
  };
  const clampTex = cv => {
    const t = texOf(cv, true);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  const shapeGeo = fn => {
    const s = new THREE.Shape();
    fn(s);
    const g = new THREE.ShapeGeometry(s, 24);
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
  };

  /* сплюснутое «линзой» тело: силуэт + выпуклые бока */
  const lensGeo = (s, t = 0.045, rings = 5, seg = 72) => {
    const pts = s.getPoints(seg);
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
  };

  /* жемчужно-серебристое тело с четырьмя чёрными полосами */
  const S = 512, cv = canvasOf(S), ctx = cv.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 0, S);
  grd.addColorStop(0, '#bcbba6');
  grd.addColorStop(0.16, '#d9d8c9');
  grd.addColorStop(0.38, '#eaeae1');
  grd.addColorStop(0.6, '#f1f1ec');
  grd.addColorStop(0.82, '#e8e8e4');
  grd.addColorStop(1, '#f6f6f4');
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

  /* полупрозрачные плавники с тонкими лучами */
  const finTex = vertical => {
    const F = 256, c = canvasOf(F), x = c.getContext('2d');
    x.fillStyle = 'rgba(238,244,242,.92)';
    x.fillRect(0, 0, F, F);
    for (let i = 0; i < 44; i++) {
      const p = (i + 0.5) / 44 * F;
      x.strokeStyle = `rgba(52,70,76,${(0.14 + Math.random() * 0.16).toFixed(3)})`;
      x.lineWidth = 1 + Math.random() * 1.2;
      x.beginPath();
      if (vertical) {
        x.moveTo(p, 0);
        x.bezierCurveTo(p + 7, F * 0.33, p - 7, F * 0.66, p, F);
      } else {
        x.moveTo(0, p);
        x.bezierCurveTo(F * 0.33, p + 7, F * 0.66, p - 7, F, p);
      }
      x.stroke();
    }
    for (let i = 0; i < 240; i++) {
      const a = Math.random() * F, b = Math.random() * F;
      x.fillStyle = `rgba(255,255,255,${(0.05 + Math.random() * 0.12).toFixed(3)})`;
      x.fillRect(a, b, 1.2, 1.2);
    }
    if (vertical) {
      for (const [p, a] of [[0.055, 0.20], [0.115, 0.13], [0.885, 0.13], [0.945, 0.20]]) {
        x.fillStyle = `rgba(34,40,42,${a})`;
        x.fillRect(0, p * F, F, F * 0.028);
      }
    }
    const fade = vertical ? x.createLinearGradient(0, 0, 0, F) : x.createLinearGradient(0, 0, F, 0);
    if (vertical) {
      fade.addColorStop(0, 'rgba(40,55,60,.18)');
      fade.addColorStop(0.18, 'rgba(40,55,60,0)');
      fade.addColorStop(0.82, 'rgba(40,55,60,0)');
      fade.addColorStop(1, 'rgba(40,55,60,.18)');
    } else {
      fade.addColorStop(0, 'rgba(40,55,60,0)');
      fade.addColorStop(0.8, 'rgba(40,55,60,0)');
      fade.addColorStop(1, 'rgba(40,55,60,.22)');
    }
    x.fillStyle = fade;
    x.fillRect(0, 0, F, F);
    return clampTex(c);
  };

  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(0.32, 0.02);
  bodyShape.bezierCurveTo(0.30, 0.13, 0.24, 0.23, 0.14, 0.28);
  bodyShape.bezierCurveTo(0.04, 0.33, -0.06, 0.32, -0.14, 0.26);
  bodyShape.bezierCurveTo(-0.20, 0.21, -0.23, 0.14, -0.245, 0.06);
  bodyShape.bezierCurveTo(-0.25, 0.02, -0.25, -0.02, -0.245, -0.06);
  bodyShape.bezierCurveTo(-0.23, -0.14, -0.19, -0.21, -0.12, -0.25);
  bodyShape.bezierCurveTo(-0.02, -0.30, 0.08, -0.29, 0.16, -0.22);
  bodyShape.bezierCurveTo(0.24, -0.15, 0.31, -0.06, 0.32, 0.02);

  angelGeos = {
    tex: clampTex(cv),
    finTexV: finTex(true),
    finTexH: finTex(false),
    body: lensGeo(bodyShape),
    dorsal: shapeGeo(s => {
      s.moveTo(0.13, 0.24);
      s.bezierCurveTo(0.06, 0.42, -0.02, 0.55, -0.13, 0.62);
      s.bezierCurveTo(-0.18, 0.65, -0.24, 0.63, -0.27, 0.55);
      s.bezierCurveTo(-0.30, 0.45, -0.28, 0.29, -0.22, 0.14);
      s.bezierCurveTo(-0.16, 0.24, -0.02, 0.28, 0.13, 0.24);
      s.closePath();
    }),
    anal: shapeGeo(s => {
      s.moveTo(0.08, -0.22);
      s.bezierCurveTo(0.02, -0.40, -0.05, -0.52, -0.15, -0.59);
      s.bezierCurveTo(-0.20, -0.62, -0.26, -0.60, -0.28, -0.52);
      s.bezierCurveTo(-0.30, -0.42, -0.26, -0.25, -0.20, -0.10);
      s.bezierCurveTo(-0.14, -0.21, 0.0, -0.27, 0.08, -0.22);
      s.closePath();
    }),
    tail: shapeGeo(s => {
      s.moveTo(0, 0.07);
      s.bezierCurveTo(-0.09, 0.17, -0.22, 0.23, -0.34, 0.25);
      s.bezierCurveTo(-0.31, 0.15, -0.30, 0.06, -0.32, 0);
      s.bezierCurveTo(-0.30, -0.06, -0.31, -0.15, -0.34, -0.25);
      s.bezierCurveTo(-0.22, -0.23, -0.09, -0.17, 0, -0.07);
      s.closePath();
    }),
    pect: shapeGeo(s => {
      s.moveTo(0, 0.04);
      s.bezierCurveTo(0.01, -0.02, -0.04, -0.10, -0.13, -0.16);
      s.bezierCurveTo(-0.10, -0.06, -0.07, 0.02, 0, 0.04);
      s.closePath();
    }),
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
    /* неоновая тетра */
    const body = fMat('neonBody', { color: 0x9fe4ff, metalness: 0.55, roughness: 0.22, emissive: 0x0a3444, emissiveIntensity: 0.55, envMapIntensity: 1.3 });
    const stripe = fMat('neonStripe', { color: 0x06222c, emissive: 0x2fd4ff, emissiveIntensity: 2, roughness: 0.3, metalness: 0.2 });
    const red = fMat('neonRed', { color: 0x2a0508, emissive: 0xff2b55, emissiveIntensity: 1.5, roughness: 0.3 });
    const fin = fMat('neonFin', { color: 0xff9d8a, transparent: true, opacity: 0.8, side: THREE.DoubleSide, roughness: 0.35, metalness: 0.05, emissive: 0x6a2418, emissiveIntensity: 0.5 });
    fPart(inner, FGEO.sphere, body, 0, 0, 0, 0.2, 0.11, 0.07);
    for (const s of [-1, 1]) {
      fPart(inner, FGEO.box, stripe, -0.01, 0.02, s * 0.064, 0.34, 0.026, 0.012);
      fPart(inner, FGEO.box, red, -0.135, -0.025, s * 0.064, 0.1, 0.022, 0.012);
    }
    tailPivot = new THREE.Group();
    tailPivot.position.set(-0.18, 0, 0);
    inner.add(tailPivot);
    fPart(tailPivot, FGEO.cone4, fin, -0.12, 0, 0, 0.16, 0.26, 0.03, 0, 0, -Math.PI / 2);
    u.finL = fPart(inner, FGEO.cone3, fin, 0.03, -0.03, 0.075, 0.05, 0.11, 0.012, 1.9, 0, 2.2);
    u.finR = fPart(inner, FGEO.cone3, fin, 0.03, -0.03, -0.075, 0.05, 0.11, 0.012, -1.9, 0, 2.2);
    fEyes(inner, 0.13, 0.03, 0.056);
    u.radius = 0.24;
    u.speed = 0.55;
    u.tailSpeed = 9;
  } else if (type === 1) {
    /* скалярия — жемчужное тело, длинные плавники, полосатый окрас */
    const G = getAngelGeos();
    const body = fMatP('angelBody', {
      map: G.tex, color: 0xffffff, metalness: 0.08, roughness: 0.36,
      clearcoat: 0.45, clearcoatRoughness: 0.30,
      iridescence: 0.28, iridescenceIOR: 1.35, iridescenceThicknessRange: [120, 380],
      emissive: 0x0a161c, emissiveIntensity: 0.10, envMapIntensity: 0.8
    });
    const fin = fMat('angelFin', {
      map: G.finTexV, color: 0xf2f6f3, transparent: true, opacity: 0.68,
      side: THREE.DoubleSide, depthWrite: false, roughness: 0.38, metalness: 0.03,
      emissive: 0x22444c, emissiveIntensity: 0.38
    });
    const finTail = fMat('angelFinTail', {
      map: G.finTexH, color: 0xf2f6f3, transparent: true, opacity: 0.68,
      side: THREE.DoubleSide, depthWrite: false, roughness: 0.38, metalness: 0.03,
      emissive: 0x22444c, emissiveIntensity: 0.38
    });
    const pelvicMat = fMat('angelPelvic', {
      color: 0xf4f7f2, transparent: true, opacity: 0.9,
      roughness: 0.32, metalness: 0.04, emissive: 0x203028, emissiveIntensity: 0.2
    });
    const iris = fMat('angelIris', { color: 0xff5a22, metalness: 0.3, roughness: 0.3, emissive: 0xff3a08, emissiveIntensity: 0.75 });
    const pupil = fMat('angelPupil', { color: 0x050607, roughness: 0.1, metalness: 0.25 });
    fPart(inner, G.body, body, 0, 0, 0, 1, 1, 1);
    fPart(inner, G.dorsal, fin, 0, 0, 0, 1, 1, 1);
    fPart(inner, G.anal, fin, 0, 0, 0, 1, 1, 1);
    u.finL = fPart(inner, G.pect, fin, 0.14, 0, 0.038, 0.9, 0.9, 1, 0, 0.5, 0.1);
    u.finR = fPart(inner, G.pect, fin, 0.14, 0, -0.038, 0.9, 0.9, 1, 0, -0.5, -0.1);
    u.finBaseL = 0.5;
    u.finBaseR = -0.5;
    tailPivot = new THREE.Group();
    tailPivot.position.set(-0.22, 0, 0);
    inner.add(tailPivot);
    fPart(tailPivot, G.tail, finTail, 0, 0, 0, 1, 1, 1);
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
    /* золотая рыбка (вуалехвост) */
    const body = fMat('goldBody', { color: 0xffb02e, metalness: 0.45, roughness: 0.24, emissive: 0xff6a00, emissiveIntensity: 0.35, envMapIntensity: 1.2 });
    const fin = fMat('goldFin', { color: 0xff8a3d, transparent: true, opacity: 0.7, side: THREE.DoubleSide, roughness: 0.3, metalness: 0.1, emissive: 0x8a2a00, emissiveIntensity: 0.5 });
    const fin2 = fMat('goldFin2', { color: 0xffd27a, transparent: true, opacity: 0.6, side: THREE.DoubleSide, roughness: 0.3, metalness: 0.1, emissive: 0x6a3a00, emissiveIntensity: 0.5 });
    fPart(inner, FGEO.sphere, body, 0, 0, 0, 0.17, 0.13, 0.1);
    fPart(inner, FGEO.cone3, fin, 0, 0.16, 0, 0.09, 0.2, 0.02, 0, 0, -0.35);
    tailPivot = new THREE.Group();
    tailPivot.position.set(-0.15, 0, 0);
    inner.add(tailPivot);
    fPart(tailPivot, FGEO.cone4, fin, -0.17, 0, 0, 0.16, 0.4, 0.025, 0, 0, -Math.PI / 2 - 0.5);
    fPart(tailPivot, FGEO.cone4, fin2, -0.18, 0, 0, 0.18, 0.42, 0.025, 0, 0, -Math.PI / 2);
    fPart(tailPivot, FGEO.cone4, fin, -0.17, 0, 0, 0.16, 0.4, 0.025, 0, 0, -Math.PI / 2 + 0.5);
    u.finL = fPart(inner, FGEO.cone3, fin, 0.04, -0.03, 0.095, 0.06, 0.13, 0.014, 1.9, 0, 2.2);
    u.finR = fPart(inner, FGEO.cone3, fin, 0.04, -0.03, -0.095, 0.06, 0.13, 0.014, -1.9, 0, 2.2);
    fEyes(inner, 0.11, 0.05, 0.078);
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
    }
  }
}
