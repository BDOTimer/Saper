// ============================================================
//  МОДЕЛИ ВРАГОВ — три процедурные фигуры (штурмовик, автоматчик,
//  пистолетчик). Модуль самодостаточен: геометрия собирается из
//  сглаженных примитивов (скруглённые коробки, цилиндры, сферы,
//  лате-профили, торы) в общие буферы по группам материалов;
//  цвета задаются вершинными атрибутами, фактура — процедурными
//  canvas-текстурами (ткань, камуфляж, металл). Геометрия шаблона
//  кэшируется и общая для всех врагов типа, материалы — свои у
//  каждого врага (оттенок, вспышка попадания, растворение).
//
//  API: window.EnemyModels.create(type) ->
//    { root, parts: { torso, armL, armR, elbowL, elbowR, legL, legR,
//      kneeL, kneeR }, mats, flashMats }
//  Скелет: фигура стоит на y = 0 лицом в +Z, рост ~1,8 м; пивоты
//  ног в бедре (y = 0.94) и колене, рук — в плече и локте; позы
//  «держит оружие» / «целится» выставляются из Enemy._animate.
// ============================================================
window.EnemyModels = (function () {
  'use strict';
  const T = window.THREE;

  const PALETTES = {
    // Штурмовик: чёрно-графитовая экипировка, тяжёлые бронеплиты, визор
    shotgun: {
      jacket: 0x383c42, jacket2: 0x2a2d32, pants: 0x30343a, pants2: 0x24262b,
      gear: 0x4c5159, gearDk: 0x30343a, helmet: 0x41464e, buckle: 0x99a2ac, brass: 0xc9a04c,
      leather: 0x1c1d1f, strap: 0x242629, bootC: 0x1d1f22, boot2: 0x2e3237, sole: 0x0e0e0f,
      glove: 0x26282c, accent: 0xa3261c, lens: 0xff8a3a, face: 0x1d1e21
    },
    // Автоматчик: олива и камуфляж, стальная каска, вещмешок с шинелью
    rifle: {
      jacket: 0x575f40, jacket2: 0x474e36, pants: 0x424738, pants2: 0x363b2d,
      gear: 0x3b3f30, gearDk: 0x24271f, helmet: 0x4c5339, buckle: 0x8d8a76, brass: 0xc29a48,
      leather: 0x6b5a3e, strap: 0x7b6d4d, bootC: 0x2a231c, boot2: 0x3b3025, sole: 0x14100c,
      glove: 0x4a3d2b, accent: 0x9c2e25, lens: 0xd6ecff, face: 0x24261f,
      pack: 0x3b4031, pack2: 0x4a4f3b, roll: 0x625d49, camoCol: 0xe6e0cb
    },
    // Пистолетчик: серо-синий капюшон, ржаво-красный шарф, кожаная сумка
    pistol: {
      jacket: 0x4b556c, jacket2: 0x353d51, pants: 0x2f323a, pants2: 0x25272e,
      gear: 0x2c3138, gearDk: 0x1c1f25, helmet: 0x2c3138, buckle: 0x8d8f96, brass: 0xc29a48,
      leather: 0x5e4429, strap: 0x46331f, bootC: 0x241e18, boot2: 0x3a2e22, sole: 0x100d0a,
      glove: 0x3a2c1f, accent: 0x8f3c26, lens: 0x9cecff, face: 0x22252b
    }
  };

  const UV_TILE = { cloth: 0.30, camo: 0.52, hard: 0.22, lens: 0.2 };

  // ---------------- утилиты геометрии ----------------

  function roundedRectShape(w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    const x = -w / 2, y = -h / 2;
    const s = new T.Shape();
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }

  // скруглённая коробка с фаской, центр в начале координат
  function rbox(w, h, d, r, b) {
    b = b === undefined ? 0.006 : b;
    b = Math.min(b, d / 2 - 0.0005, w / 2 - 0.0005, h / 2 - 0.0005);
    if (b < 0.0005) b = 0;
    const sw = Math.max(0.001, w - 2 * b), sh = Math.max(0.001, h - 2 * b);
    const rr = Math.max(0.0005, Math.min(r === undefined ? 0.01 : r, sw / 2, sh / 2) - b * 0.5);
    const depth = Math.max(0.001, d - 2 * b);
    const g = new T.ExtrudeGeometry(roundedRectShape(sw, sh, rr), {
      depth: depth, steps: 1, curveSegments: 3,
      bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 1
    });
    g.translate(0, 0, -depth / 2);
    return g;
  }

  // Сборщик деталей одной части тела: копит неиндексированную геометрию
  // с цветом и ключом материала, затем сливает по ключам.
  class G {
    constructor() { this.items = []; }
    add(geo, mat, col, x, y, z, rx, ry, rz, sx, sy, sz) {
      const q = new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0, 'XYZ'));
      const m = new T.Matrix4().compose(
        new T.Vector3(x || 0, y || 0, z || 0), q,
        new T.Vector3(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz));
      geo.applyMatrix4(m);
      const g = geo.index ? geo.toNonIndexed() : geo;
      if (g !== geo) geo.dispose();
      this.items.push({ geo: g, mat: mat, col: col });
    }
    box(w, h, d, r, b, mat, col, x, y, z, rx, ry, rz, sx, sy, sz) {
      this.add(rbox(w, h, d, r, b), mat, col, x, y, z, rx, ry, rz, sx, sy, sz);
    }
    cyl(rt, rb, h, seg, mat, col, x, y, z, rx, ry, rz, sx, sy, sz) {
      this.add(new T.CylinderGeometry(rt, rb, h, seg || 12, 1), mat, col, x, y, z, rx, ry, rz, sx, sy, sz);
    }
    cap(r, len, mat, col, x, y, z, rx, ry, rz, sx, sy, sz) {
      this.add(new T.CapsuleGeometry(r, len, 4, 10), mat, col, x, y, z, rx, ry, rz, sx, sy, sz);
    }
    // сфера; phiLen === null — полная сфера
    sph(r, ws, hs, phi0, phiLen, th0, thLen, mat, col, x, y, z, rx, ry, rz, sx, sy, sz) {
      this.add(new T.SphereGeometry(r, ws || 14, hs || 9, phi0 || 0, phiLen || Math.PI * 2, th0 || 0, thLen || Math.PI),
        mat, col, x, y, z, rx, ry, rz, sx, sy, sz);
    }
    tor(R, r, mat, col, x, y, z, rx, ry, rz, sx, sy, sz) {
      this.add(new T.TorusGeometry(R, r, 8, 18), mat, col, x, y, z, rx, ry, rz, sx, sy, sz);
    }
    lathe(pts, seg, mat, col, x, y, z, rx, ry, rz, sx, sy, sz) {
      const v = [];
      for (let i = 0; i < pts.length; i++) v.push(new T.Vector2(pts[i][0], pts[i][1]));
      this.add(new T.LatheGeometry(v, seg || 16), mat, col, x, y, z, rx, ry, rz, sx, sy, sz);
    }
  }

  // ---------------- материалы и текстуры ----------------

  function hasCanvas() {
    try {
      if (typeof document === 'undefined') return false;
      const c = document.createElement('canvas');
      return !!(c && c.getContext && c.getContext('2d'));
    } catch (e) { return false; }
  }

  function texRng(seed) {
    if (window.RNG && window.RNG.mulberry32) return window.RNG.mulberry32(seed);
    let s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function makeTex(size, fn) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    fn(g, size);
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    t.encoding = T.sRGBEncoding;
    t.needsUpdate = true;
    return t;
  }

  // нейтральные пятна (см. gunmats.js): умножаются на цвет вершин
  function clouds(g, s, r, n, dark, light, aMin, aMax, rMin, rMax) {
    for (let i = 0; i < n; i++) {
      const x = r() * s, y = r() * s, rr = s * ((rMin || 0.1) + r() * ((rMax || 0.32) - (rMin || 0.1)));
      const isDark = r() < 0.5, a = aMin + r() * (aMax - aMin);
      const c0 = isDark ? dark : light;
      for (let ox = -s; ox <= s; ox += s) {
        for (let oy = -s; oy <= s; oy += s) {
          const cx = x + ox, cy = y + oy;
          if (cx + rr < 0 || cx - rr > s || cy + rr < 0 || cy - rr > s) continue;
          const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rr);
          gr.addColorStop(0, 'rgba(' + c0 + ',' + a.toFixed(3) + ')');
          gr.addColorStop(0.6, 'rgba(' + c0 + ',' + (a * 0.45).toFixed(3) + ')');
          gr.addColorStop(1, 'rgba(' + c0 + ',0)');
          g.fillStyle = gr; g.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
        }
      }
    }
  }

  // ткань: переплетение нитей + лёгкая неоднородность
  function drawCloth(g, s, r) {
    g.fillStyle = '#e9e9e9'; g.fillRect(0, 0, s, s);
    clouds(g, s, r, 8, '150,150,150', '255,255,255', 0.05, 0.1, 0.15, 0.4);
    for (let i = 0; i < s; i += 2) {
      g.fillStyle = 'rgba(40,40,40,' + (0.05 + r() * 0.07).toFixed(3) + ')';
      g.fillRect(0, i, s, 1);
      g.fillStyle = 'rgba(255,255,255,' + (0.05 + r() * 0.08).toFixed(3) + ')';
      g.fillRect(i, 0, 1, s);
    }
    for (let i = 0; i < 70; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(20,20,20,0.10)' : 'rgba(255,255,255,0.10)';
      g.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2);
    }
  }

  // камуфляж: пятна четырёх цветов (умножается на светлый цвет вершин)
  function drawCamo(g, s, r) {
    g.fillStyle = '#8b9565'; g.fillRect(0, 0, s, s);
    const cols = ['#57643e', '#a59a71', '#6c5a41', '#495533', '#98a06f', '#7c8559'];
    for (let i = 0; i < 34; i++) {
      const x = r() * s, y = r() * s, rx = s * (0.06 + r() * 0.13), ry = rx * (0.45 + r() * 0.5);
      const a = r() * Math.PI, c = cols[(r() * cols.length) | 0];
      g.fillStyle = c;
      g.globalAlpha = 0.78 + r() * 0.2;
      for (let ox = -s; ox <= s; ox += s) {
        for (let oy = -s; oy <= s; oy += s) {
          const cx = x + ox, cy = y + oy;
          if (cx + rx < 0 || cx - rx > s || cy + rx < 0 || cy - rx > s) continue;
          g.beginPath(); g.ellipse(cx, cy, rx, ry, a, 0, Math.PI * 2); g.fill();
        }
      }
    }
    g.globalAlpha = 1;
    clouds(g, s, r, 10, '50,55,40', '215,215,190', 0.04, 0.09, 0.15, 0.4);
  }

  // металл: шлифовка, царапины, копоть
  function drawHard(g, s, r) {
    g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, s, s);
    clouds(g, s, r, 10, '90,92,98', '255,255,255', 0.05, 0.12, 0.12, 0.36);
    for (let i = 0; i < 150; i++) {
      const y = r() * s, x = r() * s, len = s * (0.2 + r() * 0.7), a = 0.03 + r() * 0.06;
      g.strokeStyle = (r() < 0.5 ? 'rgba(255,255,255,' : 'rgba(30,32,36,') + a.toFixed(3) + ')';
      g.lineWidth = 0.5 + r() * 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
      if (x + len > s) { g.beginPath(); g.moveTo(x - s, y); g.lineTo(x - s + len, y); g.stroke(); }
    }
    for (let i = 0; i < 14; i++) {
      const x = r() * s, y = r() * s, a = r() * Math.PI, len = s * (0.05 + r() * 0.12);
      g.strokeStyle = r() < 0.5 ? 'rgba(240,244,250,0.22)' : 'rgba(20,22,26,0.22)';
      g.lineWidth = 0.6 + r() * 0.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
    }
  }

  let TEX = null;
  function getTextures() {
    if (TEX) return TEX;
    TEX = { cloth: null, camo: null, hard: null };
    if (hasCanvas()) {
      TEX.cloth = makeTex(64, (g, s) => drawCloth(g, s, texRng(0x51A7)));
      TEX.camo = makeTex(128, (g, s) => drawCamo(g, s, texRng(0xCA30)));
      TEX.hard = makeTex(64, (g, s) => drawHard(g, s, texRng(0x4A2D)));
    }
    return TEX;
  }

  // свои материалы на каждого врага: лёгкий разброс оттенка и отдельные
  // экземпляры для вспышки попадания и растворения после смерти
  function makeMats(type, rng) {
    const P = PALETTES[type];
    const tex = getTextures();
    const rd = rng || Math.random;
    const tint = () => {
      const s = 0.90 + rd() * 0.18;
      return new T.Color().setRGB(s * (0.97 + rd() * 0.06), s, s * (0.97 + rd() * 0.06));
    };
    const cloth = new T.MeshStandardMaterial({
      vertexColors: true, map: tex.cloth, roughness: 0.9, metalness: 0.02, color: tint()
    });
    const hard = new T.MeshStandardMaterial({
      vertexColors: true, map: tex.hard, roughness: 0.5, metalness: 0.3, color: tint()
    });
    const lensCol = new T.Color(P.lens);
    if (lensCol.convertSRGBToLinear) lensCol.convertSRGBToLinear();
    const lens = new T.MeshStandardMaterial({
      color: 0x0b0c0d, emissive: lensCol, emissiveIntensity: 1.9, roughness: 0.3, metalness: 0.3
    });
    const mats = { cloth: cloth, hard: hard, lens: lens };
    const flash = [cloth, hard];
    const all = [cloth, hard, lens];
    if (type === 'rifle') {
      const camo = new T.MeshStandardMaterial({
        vertexColors: true, map: tex.camo, roughness: 0.92, metalness: 0.02, color: tint()
      });
      mats.camo = camo;
      flash.push(camo);
      all.push(camo);
    }
    return { mats: mats, flash: flash, all: all };
  }

  // ---------------- части тела ----------------

  // нога: бедро (в группе бедра, пивот в тазобедренном суставе) и
  // голень с сапогом (в группе колена, пивот в колене)
  function buildLeg(hip, knee, s, o) {
    hip.cyl(0.100, 0.084, 0.46, 12, 'cloth', o.pants, 0, -0.225, 0, 0, 0, 0, 1, 1, 1.1);
    hip.cyl(0.104, 0.098, 0.045, 12, 'cloth', o.pants2, 0, -0.065, 0, 0, 0, 0, 1, 1, 1.1);
    hip.cyl(0.094, 0.091, 0.055, 12, 'cloth', o.pants2, 0, -0.392, 0, 0, 0, 0, 1, 1, 1.1);
    if (o.cargo) {
      hip.box(0.042, 0.13, 0.10, 0.016, 0.01, 'cloth', o.pants2, s * 0.098, -0.235, 0.012);
      hip.box(0.048, 0.036, 0.108, 0.013, 0.008, 'cloth', o.pants, s * 0.099, -0.166, 0.012);
      if (o.gearPocket) hip.box(0.012, 0.024, 0.028, 0.005, 0.002, 'hard', o.buckle, s * 0.122, -0.17, 0.012);
    }
    if (o.thighPouch) {
      hip.box(0.052, 0.09, 0.10, 0.018, 0.01, 'cloth', o.gearDk, s * 0.096, -0.23, 0.03);
      hip.box(0.056, 0.03, 0.105, 0.012, 0.007, 'cloth', o.leather, s * 0.098, -0.185, 0.03);
    }
    if (o.holster) {
      hip.cyl(0.103, 0.103, 0.026, 12, 'cloth', o.strap, 0, -0.10, 0, 0, 0, 0, 1, 1, 1.1);
      hip.cyl(0.095, 0.093, 0.024, 12, 'cloth', o.strap, 0, -0.275, 0, 0, 0, 0, 1, 1, 1.1);
      hip.box(0.058, 0.15, 0.088, 0.02, 0.013, 'cloth', o.leather, s * 0.108, -0.19, 0.028);
      hip.box(0.064, 0.052, 0.094, 0.016, 0.01, 'cloth', o.strap, s * 0.110, -0.128, 0.032);
    }
    // колено
    if (o.knee === 'hard') {
      knee.box(0.118, 0.105, 0.062, 0.034, 0.016, 'hard', o.gear, 0, 0.0, 0.062);
      knee.box(0.10, 0.032, 0.05, 0.012, 0.006, 'hard', o.gearDk, 0, 0.052, 0.05);
      knee.box(0.03, 0.06, 0.02, 0.008, 0.004, 'hard', o.gearDk, 0, 0.0, 0.094);
    } else if (o.knee === 'soft') {
      knee.box(0.112, 0.10, 0.055, 0.03, 0.014, 'cloth', o.pants2, 0, -0.005, 0.058);
    } else {
      knee.sph(0.076, 10, 6, 0, 0, 0, 0, 'cloth', o.pants2, 0, 0, 0.025, 0, 0, 0, 1, 1, 0.8);
    }
    knee.cyl(0.076, 0.064, 0.36, 12, 'cloth', o.pants, 0, -0.185, 0, 0, 0, 0, 1, 1, 1.07);
    // сапоги
    if (o.boot === 'tall') {
      knee.cyl(0.085, 0.076, 0.21, 12, 'cloth', o.bootC, 0, -0.305, 0, 0, 0, 0, 1, 1, 1.12);
      knee.cyl(0.090, 0.088, 0.034, 12, 'cloth', o.boot2, 0, -0.205, 0, 0, 0, 0, 1, 1, 1.12);
      knee.cyl(0.0865, 0.0865, 0.022, 12, 'cloth', o.strap, 0, -0.272, 0, 0, 0, 0, 1, 1, 1.13);
      knee.box(0.022, 0.03, 0.014, 0.004, 0.002, 'hard', o.buckle, 0, -0.272, 0.096);
      if (o.shinPlate) {
        knee.box(0.104, 0.17, 0.036, 0.024, 0.012, 'hard', o.gear, 0, -0.30, 0.076);
        knee.box(0.032, 0.15, 0.02, 0.008, 0.004, 'hard', o.gearDk, 0, -0.30, 0.092);
        knee.box(0.085, 0.03, 0.03, 0.01, 0.005, 'hard', o.gear, 0, -0.425, 0.166);
      }
    } else if (o.boot === 'short') {
      knee.cyl(0.080, 0.074, 0.12, 12, 'cloth', o.bootC, 0, -0.365, 0, 0, 0, 0, 1, 1, 1.1);
      knee.cyl(0.086, 0.084, 0.032, 12, 'cloth', o.bootC, 0, -0.325, 0, 0, 0, 0, 1, 1, 1.1);
      knee.cyl(0.079, 0.080, 0.028, 12, 'cloth', o.strap, 0, -0.312, 0, 0, 0, 0, 1, 1, 1.1);
      knee.box(0.02, 0.024, 0.012, 0.004, 0.002, 'hard', o.buckle, 0, -0.312, 0.088);
    }
    // стопа
    knee.sph(0.072, 10, 6, 0, 0, 0, 0, 'cloth', o.bootC, 0, -0.412, 0.004, 0, 0, 0, 1.0, 0.95, 1.1);
    knee.box(0.104, 0.085, 0.255, 0.03, 0.02, 'cloth', o.bootC, 0, -0.44, 0.062);
    knee.sph(0.058, 10, 6, 0, 0, 0, 0, 'cloth', o.bootC, 0, -0.452, 0.163, 0, 0, 0, 0.9, 0.62, 0.82);
    knee.box(0.098, 0.07, 0.06, 0.02, 0.012, 'cloth', o.boot2, 0, -0.438, -0.052);
    knee.box(0.112, 0.024, 0.288, 0.016, 0.008, 'cloth', o.sole, 0, -0.478, 0.06);
  }

  // рука: плечо с рукавом (группа плеча) и предплечье с кистью (группа локтя)
  function buildArm(arm, elb, s, o) {
    arm.sph(0.084, 12, 8, 0, 0, 0, 0, o.J, o.JC, 0, 0.004, 0, 0, 0, 0, 1.04, 0.95, 1.0);
    arm.cyl(0.064, 0.056, 0.27, 12, o.J, o.JC, 0, -0.135, 0);
    arm.cyl(0.061, 0.059, 0.034, 12, 'cloth', o.J2, 0, -0.212, 0);
    if (o.pauldron) {
      arm.sph(0.110, 14, 8, 0, 0, 0, Math.PI * 0.52, 'hard', o.gear, s * 0.012, 0.018, 0, 0, 0, s * -0.22, 1.12, 0.84, 1.08);
      arm.cyl(0.104, 0.112, 0.03, 14, 'hard', o.gearDk, s * 0.022, -0.028, 0, 0, 0, s * -0.22, 1.12, 1, 1.08);
      arm.box(0.07, 0.024, 0.09, 0.01, 0.005, 'hard', o.buckle, s * 0.07, 0.06, 0.02, 0, 0, s * -0.42);
    } else if (o.shoulderPad) {
      arm.box(0.105, 0.04, 0.125, 0.018, 0.01, 'cloth', o.J2, s * 0.016, 0.066, 0, 0, 0, s * -0.28);
    }
    // повязка — только на левом плече, на правом маленькая нашивка
    if (o.armband && s < 0) {
      arm.cyl(0.066, 0.064, 0.055, 12, 'cloth', o.accent, 0, -0.105, 0);
    } else {
      arm.box(0.014, 0.05, 0.054, 0.004, 0.002, 'cloth', o.accent, s * 0.064, -0.10, 0.0);
    }
    // локоть
    elb.sph(0.057, 10, 8, 0, 0, 0, 0, o.J, o.JC, 0, 0, 0, 0, 0, 0, 1.0, 1.0, 1.05);
    if (o.elbowPad) {
      elb.sph(0.062, 10, 6, 0, 0, 0, Math.PI * 0.55, 'hard', o.gearDk, 0, 0.0, -0.018, -Math.PI / 2, 0, 0, 1.0, 0.95, 0.9);
    }
    elb.cyl(0.056, 0.047, 0.25, 12, o.J, o.JC, 0, -0.125, 0);
    if (o.bracer) {
      elb.cyl(0.060, 0.053, 0.14, 12, 'hard', o.gear, 0, -0.125, 0);
      elb.cyl(0.063, 0.063, 0.018, 12, 'hard', o.gearDk, 0, -0.072, 0);
      elb.cyl(0.058, 0.058, 0.018, 12, 'hard', o.gearDk, 0, -0.18, 0);
    }
    // крага и кисть (сжатый кулак)
    elb.cyl(0.050, 0.055, 0.06, 12, 'cloth', o.glove, 0, -0.262, 0);
    if (o.cuffGuard) elb.cyl(0.058, 0.061, 0.032, 12, 'hard', o.gearDk, 0, -0.236, 0);
    elb.box(0.074, 0.095, 0.088, 0.028, 0.018, 'cloth', o.glove, 0, -0.325, 0.012);
    elb.box(0.076, 0.038, 0.05, 0.014, 0.009, 'cloth', o.glove, 0, -0.36, 0.032);
    elb.box(0.03, 0.056, 0.042, 0.013, 0.008, 'cloth', o.glove, -s * 0.044, -0.318, 0.034, 0, 0, s * 0.3);
    if (o.knuckle) elb.box(0.068, 0.03, 0.042, 0.012, 0.006, 'hard', o.gear, 0, -0.312, 0.05);
  }

  // ---------------- шаблон фигуры ----------------

  function buildTemplate(type) {
    const P = PALETTES[type];
    const heavy = type === 'shotgun', camo = type === 'rifle', scout = type === 'pistol';
    const J = camo ? 'camo' : 'cloth';           // материал куртки (у автоматчика — камуфляж)
    const JC = camo ? P.camoCol : P.jacket;

    const torso = new G(), legL = new G(), legR = new G(), kneeL = new G(), kneeR = new G();
    const armL = new G(), armR = new G(), elbL = new G(), elbR = new G();

    // ----- торс: таз, куртка, ворот, шея, голова -----
    torso.box(0.335, 0.20, 0.225, 0.07, 0.03, 'cloth', P.pants, 0, 0.035, 0);
    torso.lathe([[0.150, 0.06], [0.170, 0.10], [0.174, 0.17], [0.188, 0.26], [0.206, 0.36], [0.212, 0.44], [0.196, 0.50], [0.140, 0.535], [0.085, 0.552]],
      18, J, JC, 0, 0, 0, 0, 0, 0, 1.02, 1, 0.70);
    torso.cyl(0.180, 0.196, 0.11, 14, 'cloth', P.jacket2, 0, 0.055, 0, 0, 0, 0, 1.02, 1, 0.70);
    torso.cyl(0.112, 0.132, 0.075, 12, 'cloth', P.jacket2, 0, 0.548, -0.005, 0, 0, 0, 1.02, 1, 0.82);
    torso.cyl(0.052, 0.058, 0.09, 10, 'cloth', P.face, 0, 0.585, 0.005);
    torso.sph(0.104, 14, 10, 0, 0, 0, 0, 'cloth', P.face, 0, 0.675, 0.012, 0, 0, 0, 0.84, 1.02, 0.92);

    if (heavy) {
      // ===== ШТУРМОВИК: тяжёлая броня, противогаз-шлем, барабан на поясе =====
      torso.box(0.31, 0.25, 0.06, 0.065, 0.024, 'hard', P.gear, 0, 0.365, 0.128);
      torso.box(0.24, 0.05, 0.022, 0.018, 0.008, 'hard', P.gearDk, 0, 0.445, 0.158);
      torso.box(0.07, 0.05, 0.024, 0.014, 0.006, 'hard', P.buckle, 0, 0.30, 0.162);
      torso.box(0.30, 0.26, 0.055, 0.045, 0.02, 'hard', P.gearDk, 0, 0.36, -0.126);
      torso.box(0.052, 0.34, 0.028, 0.012, 0.006, 'cloth', P.leather, -0.105, 0.41, 0.132);
      torso.box(0.052, 0.34, 0.028, 0.012, 0.006, 'cloth', P.leather, 0.105, 0.41, 0.132);
      torso.box(0.056, 0.042, 0.024, 0.01, 0.005, 'hard', P.buckle, -0.105, 0.478, 0.152);
      torso.box(0.056, 0.042, 0.024, 0.01, 0.005, 'hard', P.buckle, 0.105, 0.478, 0.152);
      // патронташ на животе
      for (let i = 0; i < 4; i++) {
        const x = -0.105 + i * 0.07;
        torso.box(0.06, 0.10, 0.052, 0.016, 0.01, 'cloth', P.gearDk, x, 0.205, 0.122);
        torso.box(0.064, 0.032, 0.056, 0.012, 0.008, 'cloth', P.leather, x, 0.245, 0.126);
        torso.cyl(0.012, 0.014, 0.042, 8, 'hard', P.brass, x, 0.262, 0.152, Math.PI / 2, 0, 0);
      }
      // броневоротник
      torso.tor(0.125, 0.038, 'hard', P.gearDk, 0, 0.545, -0.012, Math.PI / 2, 0, 0, 1.12, 1.0, 0.92);
      // пояс, подсумки, барабанный магазин сзади-слева
      torso.cyl(0.172, 0.176, 0.06, 16, 'cloth', P.leather, 0, 0.085, 0, 0, 0, 0, 1.02, 1, 0.69);
      torso.box(0.06, 0.045, 0.02, 0.008, 0.004, 'hard', P.buckle, 0, 0.085, 0.125);
      torso.box(0.075, 0.11, 0.06, 0.022, 0.012, 'cloth', P.gearDk, 0.158, 0.062, 0.10);
      torso.box(0.075, 0.11, 0.06, 0.022, 0.012, 'cloth', P.gearDk, 0.192, 0.07, -0.03);
      torso.cyl(0.088, 0.088, 0.07, 16, 'hard', P.gear, -0.165, 0.10, -0.132, Math.PI / 2, 0, 0);
      torso.cyl(0.032, 0.032, 0.08, 10, 'hard', P.gearDk, -0.165, 0.10, -0.132, Math.PI / 2, 0, 0);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        torso.box(0.022, 0.062, 0.076, 0.006, 0.003, 'hard', P.gearDk,
          -0.165 + Math.cos(a) * 0.058, 0.10 + Math.sin(a) * 0.058, -0.134, 0, 0, a - Math.PI / 2);
      }
      // рация с антенной на спине
      torso.box(0.10, 0.15, 0.055, 0.02, 0.012, 'cloth', P.gearDk, 0.10, 0.40, -0.172);
      torso.cyl(0.007, 0.009, 0.26, 6, 'hard', P.gearDk, 0.135, 0.60, -0.172);
      torso.box(0.03, 0.022, 0.03, 0.006, 0.003, 'hard', P.buckle, 0.075, 0.455, -0.202);
      // голова: закрытый шлем, визор, фильтры
      torso.sph(0.132, 16, 10, 0, 0, 0, Math.PI * 0.47, 'hard', P.helmet, 0, 0.705, 0.008, 0, 0, 0, 0.98, 1.05, 1.10);
      torso.cyl(0.137, 0.140, 0.034, 16, 'hard', P.gearDk, 0, 0.712, 0.008, 0, 0, 0, 0.99, 1, 1.10);
      torso.box(0.20, 0.022, 0.065, 0.01, 0.005, 'hard', P.gearDk, 0, 0.70, 0.132);
      torso.box(0.034, 0.028, 0.24, 0.012, 0.006, 'hard', P.gearDk, 0, 0.822, 0.0);
      torso.cyl(0.018, 0.018, 0.02, 8, 'hard', P.buckle, 0, 0.838, 0.0);
      torso.box(0.16, 0.105, 0.085, 0.036, 0.02, 'hard', P.gearDk, 0, 0.602, 0.07);
      torso.cyl(0.042, 0.046, 0.075, 12, 'hard', P.gear, 0, 0.59, 0.126, Math.PI / 2, 0, 0);
      torso.cyl(0.03, 0.034, 0.022, 10, 'hard', P.gearDk, 0, 0.59, 0.17, Math.PI / 2, 0, 0);
      torso.cyl(0.034, 0.034, 0.06, 10, 'hard', P.gearDk, -0.088, 0.602, 0.07, 0, 0, 1.15);
      torso.cyl(0.034, 0.034, 0.06, 10, 'hard', P.gearDk, 0.088, 0.602, 0.07, 0, 0, -1.15);
      torso.box(0.17, 0.038, 0.05, 0.012, 0.008, 'lens', P.lens, 0, 0.678, 0.116);
      torso.box(0.19, 0.026, 0.05, 0.01, 0.005, 'hard', P.gearDk, 0, 0.652, 0.108);
      torso.cyl(0.03, 0.03, 0.04, 10, 'hard', P.gearDk, -0.122, 0.678, 0.0, 0, 0, Math.PI / 2);
      torso.cyl(0.03, 0.03, 0.04, 10, 'hard', P.gearDk, 0.122, 0.678, 0.0, 0, 0, Math.PI / 2);
      torso.box(0.17, 0.10, 0.04, 0.026, 0.012, 'hard', P.gearDk, 0, 0.598, -0.088);
    } else if (camo) {
      // ===== АВТОМАТЧИК: олива/камуфляж, каска, разгрузка, вещмешок =====
      torso.box(0.30, 0.155, 0.045, 0.024, 0.012, 'cloth', P.strap, 0, 0.33, 0.136);
      for (let i = -1; i <= 1; i++) {
        torso.box(0.066, 0.115, 0.055, 0.018, 0.01, 'cloth', P.gear, i * 0.085, 0.295, 0.158);
        torso.box(0.07, 0.036, 0.06, 0.012, 0.008, 'cloth', P.leather, i * 0.085, 0.338, 0.16);
      }
      torso.box(0.046, 0.21, 0.022, 0.009, 0.005, 'cloth', P.strap, -0.105, 0.445, 0.128);
      torso.box(0.046, 0.21, 0.022, 0.009, 0.005, 'cloth', P.strap, 0.105, 0.445, 0.128);
      torso.box(0.046, 0.22, 0.022, 0.009, 0.005, 'cloth', P.strap, -0.105, 0.43, -0.126);
      torso.box(0.046, 0.22, 0.022, 0.009, 0.005, 'cloth', P.strap, 0.105, 0.43, -0.126);
      torso.box(0.24, 0.04, 0.02, 0.008, 0.004, 'cloth', P.strap, 0, 0.38, -0.13);
      // вещмешок с шинелью
      torso.box(0.30, 0.34, 0.15, 0.055, 0.03, 'cloth', P.pack, 0, 0.335, -0.215);
      torso.box(0.305, 0.095, 0.16, 0.036, 0.02, 'cloth', P.pack2, 0, 0.492, -0.213);
      torso.cyl(0.068, 0.068, 0.33, 12, 'cloth', P.roll, 0, 0.565, -0.208, 0, 0, Math.PI / 2);
      torso.cyl(0.071, 0.071, 0.026, 12, 'cloth', P.leather, -0.095, 0.565, -0.208, 0, 0, Math.PI / 2);
      torso.cyl(0.071, 0.071, 0.026, 12, 'cloth', P.leather, 0.095, 0.565, -0.208, 0, 0, Math.PI / 2);
      torso.box(0.055, 0.17, 0.11, 0.022, 0.012, 'cloth', P.pack2, -0.175, 0.29, -0.21);
      torso.box(0.055, 0.17, 0.11, 0.022, 0.012, 'cloth', P.pack2, 0.175, 0.29, -0.21);
      // пояс, фляга, подсумок
      torso.cyl(0.171, 0.174, 0.055, 16, 'cloth', P.strap, 0, 0.085, 0, 0, 0, 0, 1.02, 1, 0.69);
      torso.box(0.055, 0.042, 0.02, 0.007, 0.004, 'hard', P.buckle, 0, 0.085, 0.126);
      torso.cyl(0.046, 0.046, 0.115, 10, 'cloth', P.gear, -0.195, 0.065, 0.0);
      torso.cyl(0.02, 0.022, 0.03, 8, 'cloth', P.gearDk, -0.195, 0.135, 0.0);
      torso.box(0.08, 0.105, 0.055, 0.022, 0.012, 'cloth', P.gear, 0.195, 0.068, 0.012);
      // голова: каска с чехлом, очки, шемаг
      torso.sph(0.134, 16, 10, 0, 0, 0, Math.PI * 0.50, J, JC, 0, 0.70, 0.006, 0, 0, 0, 1.0, 1.0, 1.10);
      torso.cyl(0.137, 0.140, 0.03, 16, 'cloth', P.jacket2, 0, 0.692, 0.006, 0, 0, 0, 1.0, 1, 1.10);
      torso.box(0.19, 0.02, 0.06, 0.009, 0.004, 'cloth', P.jacket2, 0, 0.694, 0.142);
      torso.box(0.165, 0.048, 0.038, 0.014, 0.008, 'cloth', P.gearDk, 0, 0.672, 0.098);
      torso.box(0.14, 0.028, 0.02, 0.01, 0.005, 'lens', P.lens, 0, 0.672, 0.118);
      torso.cyl(0.108, 0.108, 0.03, 14, 'cloth', P.strap, 0, 0.673, 0.01, 0, 0, 0, 0.86, 1, 0.95);
      torso.sph(0.103, 14, 10, 0, 0, 0, 0, 'cloth', P.face, 0, 0.675, 0.012, 0, 0, 0, 0.85, 1.0, 0.92);
      torso.sph(0.085, 12, 8, 0, 0, 0, 0, 'cloth', P.face, 0, 0.622, 0.062, 0, 0, 0, 0.9, 0.75, 0.75);
      torso.tor(0.09, 0.036, 'cloth', P.jacket2, 0, 0.578, 0.006, Math.PI / 2, 0, 0, 1.12, 1.08, 0.85);
    } else {
      // ===== ПИСТОЛЕТЧИК: капюшон, респиратор, шарф, сумка через плечо =====
      torso.box(0.30, 0.21, 0.055, 0.034, 0.018, 'cloth', P.gear, 0, 0.35, 0.12);
      torso.box(0.075, 0.085, 0.045, 0.018, 0.01, 'cloth', P.gearDk, -0.075, 0.30, 0.148);
      torso.box(0.075, 0.085, 0.045, 0.018, 0.01, 'cloth', P.gearDk, 0.075, 0.30, 0.148);
      torso.box(0.28, 0.21, 0.045, 0.03, 0.016, 'cloth', P.gearDk, 0, 0.36, -0.118);
      torso.box(0.046, 0.54, 0.022, 0.009, 0.005, 'cloth', P.leather, 0.01, 0.335, 0.144, 0, 0, 0.62);
      torso.box(0.046, 0.54, 0.022, 0.009, 0.005, 'cloth', P.leather, 0.01, 0.335, -0.142, 0, 0, -0.62);
      // сумка на левом боку
      torso.box(0.09, 0.20, 0.16, 0.03, 0.016, 'cloth', P.leather, -0.185, 0.035, 0.05);
      torso.box(0.10, 0.075, 0.17, 0.024, 0.014, 'cloth', 0x4a3520, -0.19, 0.115, 0.05);
      torso.box(0.02, 0.045, 0.035, 0.006, 0.003, 'hard', P.buckle, -0.238, 0.085, 0.05);
      torso.box(0.02, 0.085, 0.12, 0.008, 0.004, 'cloth', P.strap, -0.04, 0.45, 0.118, 0, 0, 0.62);
      // накидка капюшона на плечи
      torso.cyl(0.112, 0.205, 0.13, 14, 'cloth', P.jacket2, 0, 0.518, -0.012, 0, 0, 0, 1.04, 1, 0.72);
      // пояс, подсумок, свёрток
      torso.cyl(0.172, 0.175, 0.052, 16, 'cloth', P.leather, 0, 0.085, 0, 0, 0, 0, 1.02, 1, 0.69);
      torso.box(0.055, 0.042, 0.02, 0.007, 0.004, 'hard', P.buckle, 0, 0.085, 0.124);
      torso.box(0.07, 0.095, 0.05, 0.02, 0.01, 'cloth', P.leather, 0.135, 0.06, 0.108);
      torso.cyl(0.02, 0.022, 0.12, 8, 'cloth', P.strap, 0.19, 0.045, -0.06, 0, 0, 0.25);
      // голова: капюшон с вырезом спереди, маска, респиратор, шарф
      torso.sph(0.148, 16, 10, Math.PI / 2 + 0.62, Math.PI * 2 - 1.24, 0, Math.PI * 0.80, 'cloth', P.jacket2, 0, 0.70, 0.0, 0, 0, 0, 1.0, 1.0, 1.08);
      torso.box(0.20, 0.03, 0.10, 0.012, 0.006, 'cloth', P.jacket2, 0, 0.748, 0.128, -0.22, 0, 0);
      torso.box(0.032, 0.15, 0.055, 0.013, 0.007, 'cloth', P.jacket, -0.108, 0.66, 0.082);
      torso.box(0.032, 0.15, 0.055, 0.013, 0.007, 'cloth', P.jacket, 0.108, 0.66, 0.082);
      torso.sph(0.10, 14, 10, 0, 0, 0, 0, 'cloth', P.face, 0, 0.675, 0.022, 0, 0, 0, 0.86, 1.0, 0.92);
      torso.box(0.11, 0.075, 0.07, 0.028, 0.016, 'cloth', P.gearDk, 0, 0.632, 0.098);
      torso.cyl(0.028, 0.028, 0.05, 10, 'cloth', P.gear, -0.058, 0.628, 0.112, 0, 0, Math.PI / 2);
      torso.cyl(0.028, 0.028, 0.05, 10, 'cloth', P.gear, 0.058, 0.628, 0.112, 0, 0, Math.PI / 2);
      torso.box(0.15, 0.036, 0.032, 0.012, 0.007, 'cloth', P.gearDk, 0, 0.698, 0.098);
      torso.box(0.125, 0.022, 0.02, 0.008, 0.004, 'lens', P.lens, 0, 0.698, 0.114);
      torso.tor(0.10, 0.044, 'cloth', P.accent, 0, 0.572, 0.012, Math.PI / 2, 0, 0, 1.1, 1.05, 0.82);
      torso.tor(0.092, 0.032, 'cloth', 0x6e2f1e, 0, 0.604, 0.018, Math.PI / 2, 0, 0, 1.08, 1.02, 0.8);
    }

    // ----- ноги -----
    const legOpt = {
      pants: P.pants, pants2: P.pants2, strap: P.strap, leather: P.leather,
      gear: P.gear, gearDk: P.gearDk, buckle: P.buckle,
      bootC: P.bootC, boot2: P.boot2, sole: P.sole,
      cargo: !scout, gearPocket: heavy, knee: heavy ? 'hard' : (camo ? 'soft' : 'soft'),
      boot: scout ? 'short' : 'tall', shinPlate: heavy,
      thighPouch: camo, holster: scout
    };
    buildLeg(legL, kneeL, -1, legOpt);
    buildLeg(legR, kneeR, 1, legOpt);

    // ----- руки -----
    const armOpt = {
      J: J, JC: JC, J2: P.jacket2, accent: P.accent, glove: P.glove,
      gear: P.gear, gearDk: P.gearDk, buckle: P.buckle,
      pauldron: heavy, shoulderPad: camo, elbowPad: heavy, bracer: heavy,
      cuffGuard: heavy, knuckle: heavy || camo, armband: scout
    };
    buildArm(armL, elbL, -1, armOpt);
    buildArm(armR, elbR, 1, armOpt);

    // ----- сборка узлов и буферов -----
    function finish(name, parent, gb, x, y, z, rx, rz) {
      const buckets = new Map();
      for (let i = 0; i < gb.items.length; i++) {
        const it = gb.items[i];
        const key = it.mat;
        let b = buckets.get(key);
        if (!b) { b = { p: [], n: [], uv: [], c: [] }; buckets.set(key, b); }
        const cc = getCol(it.col);
        const tile = 1 / (UV_TILE[key] || 0.3);
        const pos = it.geo.attributes.position.array;
        const nrm = it.geo.attributes.normal.array;
        const n3 = pos.length / 3;
        for (let v = 0; v < n3; v++) {
          const k = v * 3;
          const px = pos[k], py = pos[k + 1], pz = pos[k + 2];
          const nx = nrm[k], ny = nrm[k + 1], nz = nrm[k + 2];
          b.p.push(px, py, pz);
          b.n.push(nx, ny, nz);
          const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
          let u, w;
          if (az >= ax && az >= ay) { u = px; w = py; }
          else if (ax >= ay) { u = pz; w = py; }
          else { u = pz; w = px; }
          b.uv.push(u * tile, w * tile);
          b.c.push(cc[0], cc[1], cc[2]);
        }
        it.geo.dispose();
      }
      gb.items.length = 0;
      const out = [];
      buckets.forEach((b, key) => {
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
        geo.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3));
        geo.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
        geo.setAttribute('color', new T.Float32BufferAttribute(b.c, 3));
        geo.computeBoundingSphere();
        geo.computeBoundingBox();
        out.push({ mat: key, geo: geo });
      });
      return { name: name, parent: parent || null, x: x || 0, y: y || 0, z: z || 0, rx: rx || 0, rz: rz || 0, buckets: out };
    }

    const HIP_Y = 0.94, KNEE_Y = -0.45, LEG_X = 0.115, ARM_X = 0.245, ARM_Y = 0.47;
    return [
      finish('torso', null, torso, 0, 1.0, 0),
      finish('armL', 'torso', armL, -ARM_X, ARM_Y, 0, -0.36, 0.26),
      finish('elbowL', 'armL', elbL, 0, -0.27, 0, -0.92, 0),
      finish('armR', 'torso', armR, ARM_X, ARM_Y, 0, -0.40, -0.26),
      finish('elbowR', 'armR', elbR, 0, -0.27, 0, -0.98, 0),
      finish('legL', null, legL, -LEG_X, HIP_Y, 0),
      finish('kneeL', 'legL', kneeL, 0, KNEE_Y, 0, 0.06, 0),
      finish('legR', null, legR, LEG_X, HIP_Y, 0),
      finish('kneeR', 'legR', kneeR, 0, KNEE_Y, 0, 0.06, 0)
    ];
  }

  const colCache = {};
  function getCol(hex) {
    let c = colCache[hex];
    if (!c) {
      const col = new T.Color(hex);
      if (col.convertSRGBToLinear) col.convertSRGBToLinear();
      c = colCache[hex] = [col.r, col.g, col.b];
    }
    return c;
  }

  const templates = {};

  function getTemplate(type) {
    if (!templates[type]) {
      if (!PALETTES[type]) throw new Error('EnemyModels: неизвестный тип ' + type);
      templates[type] = buildTemplate(type);
    }
    return templates[type];
  }

  // Создаёт тело врага: узлы-пивоты, меши с общими геометриями шаблона
  // и собственными материалами (оттенок, вспышка, растворение).
  function create(type, rng) {
    const tpl = getTemplate(type);
    const mm = makeMats(type, rng);
    const root = new T.Group();
    root.name = 'Body_' + type;
    const nodes = {};
    for (let i = 0; i < tpl.length; i++) {
      const pd = tpl[i];
      const node = new T.Group();
      node.name = pd.name;
      node.position.set(pd.x, pd.y, pd.z);
      node.rotation.x = pd.rx;
      node.rotation.z = pd.rz;
      for (let j = 0; j < pd.buckets.length; j++) {
        const b = pd.buckets[j];
        const mesh = new T.Mesh(b.geo, mm.mats[b.mat]);
        mesh.name = pd.name + '_' + b.mat;
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        mesh.userData.sharedGeo = true;
        node.add(mesh);
      }
      (pd.parent ? nodes[pd.parent] : root).add(node);
      nodes[pd.name] = node;
    }
    return { root: root, parts: nodes, mats: mm.all, flashMats: mm.flash };
  }

  // только для отладки/тестов: оценки и сброс кэша шаблонов
  function stats(type) {
    const tpl = getTemplate(type);
    let meshes = 0, verts = 0, tris = 0;
    const box = new T.Box3();
    for (let i = 0; i < tpl.length; i++) {
      for (let j = 0; j < tpl[i].buckets.length; j++) {
        const b = tpl[i].buckets[j];
        meshes++; verts += b.geo.attributes.position.count;
        tris += b.geo.attributes.position.count / 3;
        if (b.geo.boundingBox) box.union(b.geo.boundingBox);
      }
    }
    return { meshes: meshes, verts: verts, tris: tris, box: [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z] };
  }

  return { create: create, stats: stats, palettes: PALETTES };
})();
