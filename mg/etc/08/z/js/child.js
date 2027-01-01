// ============================================================
//  МИССИЯ «СПАСТИ ДЕВОЧКУ» — CP4 маршрута (см. js/route.js).
//  Процедурная модель девочки-заложницы (жёлтый плащ, красная шапка с
//  помпоном, шарф, рюкзак с плюшевым мишкой) собирается из сглаженных
//  примитивов в общие буферы по группам материалов (vertex colors).
//  Геометрия шаблона кэшируется и общая для всех миров.
//
//  Размещение: детерминированно от seed (отдельный поток ГПСЧ, не
//  сдвигает генерацию мира и врагов) — свободное место не ближе
//  CFG.mission.minDist (200 м) от точки появления игрока; на карте
//  256 м, где 200 м достигаются только в дальнем углу, берётся
//  самый дальний свободный угол. Вблизи девочки — скромное тёплое
//  свечение (мягкий билборд-ореол без граней, пятно на земле, гало),
//  заметное только с близкого расстояния (mission.beaconNear / beaconFar).
//
//  Миссия: подойти и нажать E — успех; любое попадание игрока
//  (пуля/дробь/нож) — провал. Состояние: 'active' | 'rescued' | 'failed'.
//  Пока активен маршрут (игрушки-чекпоинты ещё не собраны), панель
//  задания и подсказку ведёт RouteMission: ChildMission.hudSuppress = true.
//
//  API: new ChildMission(world, combat, player, scene, enemies)
//    update(dt, active), tryInteract(), onShot(hit), knifeHit(...),
//    rayHit(o, d, maxDist), canBeHit(), continueAfterWin(), dispose()
// ============================================================
window.ChildMission = (function () {
  'use strict';
  const T = window.THREE;

  const PAL = {
    skin: 0xf2c7a0, skin2: 0xe3b189, blush: 0xe68977, lip: 0xa84a3e,
    hair: 0x4a3222, eye: 0x2b1c12, white: 0xf7f2e6,
    coat: 0xe6b02e, coat2: 0xc9931c, coatDk: 0xa47816,
    scarf: 0xc23a2d, scarf2: 0xa22c22,
    hat: 0xb6372b, hat2: 0x962a21, pom: 0xf3ebda,
    jeans: 0x3c4a63, jeans2: 0x2f3a50,
    boot: 0xb63229, boot2: 0x8e241d, sole: 0x2a1a14,
    pack: 0x6d5b3b, pack2: 0x56482e, strap: 0x3e3322,
    bear: 0x9c6c40, bearSnout: 0xdbbb8f, bearNose: 0x2a1c14,
    button: 0x5b3a1e, metal: 0xd9c07a
  };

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

  // сборщик деталей одной части тела (как в enemymodels.js)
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
      if (!g.attributes.normal) g.computeVertexNormals();
      this.items.push({ geo: g, mat: mat, col: col });
    }
    box(w, h, d, r, b, mat, col, x, y, z, rx, ry, rz, sx, sy, sz) {
      this.add(rbox(w, h, d, r, b), mat, col, x, y, z, rx, ry, rz, sx, sy, sz);
    }
    cyl(rt, rb, h, seg, mat, col, x, y, z, rx, ry, rz, sx, sy, sz) {
      this.add(new T.CylinderGeometry(rt, rb, h, seg || 12, 1), mat, col, x, y, z, rx, ry, rz, sx, sy, sz);
    }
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

  // ---------------- части модели ----------------

  // нога: пивот в бедре, геометрия вниз от пивота (пол на y = -0.485)
  function buildLeg(s) {
    const g = new G();
    g.cyl(0.070, 0.062, 0.26, 12, 'cloth', PAL.jeans, 0, -0.125, 0);
    g.cyl(0.066, 0.066, 0.035, 12, 'cloth', PAL.jeans2, 0, -0.232, 0, 0, 0, 0, 1, 1, 1.05);
    g.cyl(0.068, 0.062, 0.16, 12, 'gloss', PAL.boot, 0, -0.325, 0, 0, 0, 0, 1, 1, 1.05);
    g.cyl(0.073, 0.073, 0.03, 12, 'gloss', PAL.boot2, 0, -0.252, 0, 0, 0, 0, 1, 1, 1.06);
    g.sph(0.074, 12, 8, 0, 0, 0, 0, 'gloss', PAL.boot, 0, -0.408, 0.02, 0, 0, 0, 1.0, 0.85, 1.15);
    g.box(0.108, 0.08, 0.20, 0.032, 0.02, 'gloss', PAL.boot, 0, -0.435, 0.05);
    g.sph(0.055, 10, 6, 0, 0, 0, 0, 'gloss', PAL.boot, 0, -0.445, 0.145, 0, 0, 0, 0.92, 0.7, 0.85);
    g.box(0.116, 0.026, 0.225, 0.018, 0.008, 'cloth', PAL.sole, 0, -0.472, 0.045);
    return g;
  }

  // рука: пивот в плече, один узел (слегка согнута в локте)
  function buildArm(s) {
    const g = new G();
    g.sph(0.060, 12, 8, 0, 0, 0, 0, 'coat', PAL.coat, 0, 0.0, 0, 0, 0, 0, 1.0, 0.95, 1.0);
    g.cyl(0.052, 0.047, 0.155, 12, 'coat', PAL.coat, 0, -0.08, 0.005);
    g.sph(0.048, 10, 8, 0, 0, 0, 0, 'coat', PAL.coat2, 0, -0.16, 0.012);
    g.cyl(0.046, 0.042, 0.13, 12, 'coat', PAL.coat, 0, -0.225, 0.028, 0.16, 0, 0);
    g.cyl(0.049, 0.049, 0.032, 12, 'coat', PAL.coat2, 0, -0.288, 0.038, 0.16, 0, 0);
    g.sph(0.043, 12, 8, 0, 0, 0, 0, 'cloth', PAL.skin, 0, -0.33, 0.048, 0, 0, 0, 0.95, 1.06, 0.95);
    g.sph(0.019, 8, 6, 0, 0, 0, 0, 'cloth', PAL.skin, -s * 0.032, -0.325, 0.075);
    return g;
  }

  // торс: плащ, шарф, рюкзак с мишкой (координаты от пола)
  function buildTorso() {
    const g = new G();
    g.lathe([[0.222, 0.40], [0.228, 0.425], [0.212, 0.49], [0.188, 0.56], [0.172, 0.66],
      [0.165, 0.75], [0.158, 0.82], [0.134, 0.862], [0.10, 0.878]],
      18, 'coat', PAL.coat, 0, 0, 0, 0, 0, 0, 1.0, 1.0, 0.80);
    g.tor(0.225, 0.021, 'coat', PAL.coat2, 0, 0.408, 0, Math.PI / 2, 0, 0, 1.0, 1.0, 0.80);
    g.box(0.036, 0.43, 0.034, 0.012, 0.007, 'coat', PAL.coat2, 0, 0.60, 0.137);
    const btnY = [0.50, 0.585, 0.67, 0.755], btnZ = [0.172, 0.160, 0.151, 0.146];
    for (let i = 0; i < 4; i++) {
      g.cyl(0.016, 0.016, 0.018, 10, 'gloss', PAL.button, 0, btnY[i], btnZ[i], Math.PI / 2, 0, 0);
    }
    for (let s = -1; s <= 1; s += 2) {
      g.box(0.086, 0.062, 0.028, 0.02, 0.01, 'coat', PAL.coat2, s * 0.112, 0.505, 0.128, 0, s * 0.55, 0);
      g.box(0.092, 0.022, 0.032, 0.01, 0.005, 'coat', PAL.coatDk, s * 0.112, 0.532, 0.130, 0, s * 0.55, 0);
    }
    // капюшон (опущен, за шеей)
    g.sph(0.115, 14, 8, 0, 0, 0, 0, 'coat', PAL.coat2, 0, 0.828, -0.10, 0, 0, 0, 1.15, 0.74, 0.64);
    g.tor(0.108, 0.044, 'coat', PAL.coat2, 0, 0.855, -0.082, 1.05, 0, 0, 1.16, 1.0, 0.9);
    // шарф
    g.tor(0.098, 0.045, 'cloth', PAL.scarf, 0, 0.868, 0.008, Math.PI / 2, 0, 0, 1.06, 1.0, 0.86);
    g.tor(0.090, 0.034, 'cloth', PAL.scarf2, 0, 0.902, 0.012, Math.PI / 2, 0, 0, 1.04, 1.0, 0.84);
    g.box(0.072, 0.17, 0.034, 0.022, 0.012, 'cloth', PAL.scarf, 0.082, 0.788, 0.122, 0.12, 0.25, -0.14);
    g.box(0.018, 0.038, 0.03, 0.009, 0.005, 'cloth', PAL.scarf2, 0.050, 0.704, 0.137, 0.12, 0.25, -0.14);
    g.box(0.018, 0.042, 0.03, 0.009, 0.005, 'cloth', PAL.scarf2, 0.074, 0.702, 0.134, 0.12, 0.25, -0.14);
    g.box(0.018, 0.036, 0.03, 0.009, 0.005, 'cloth', PAL.scarf2, 0.098, 0.706, 0.130, 0.12, 0.25, -0.14);
    // рюкзак
    g.box(0.245, 0.29, 0.13, 0.055, 0.03, 'cloth', PAL.pack, 0, 0.65, -0.178);
    g.box(0.25, 0.095, 0.142, 0.04, 0.022, 'cloth', PAL.pack2, 0, 0.765, -0.176);
    g.box(0.16, 0.10, 0.048, 0.03, 0.016, 'cloth', PAL.pack2, 0, 0.575, -0.245);
    for (let s = -1; s <= 1; s += 2) {
      g.box(0.038, 0.21, 0.024, 0.01, 0.005, 'cloth', PAL.strap, s * 0.088, 0.775, 0.118, 0.1, s * 0.12, 0);
      g.box(0.032, 0.028, 0.014, 0.006, 0.003, 'gloss', PAL.metal, s * 0.088, 0.742, 0.133, 0.1, s * 0.12, 0);
    }
    // плюшевый мишка выглядывает из рюкзака
    g.sph(0.07, 12, 8, 0, 0, 0, 0, 'cloth', PAL.bear, 0.115, 0.855, -0.185, 0, 0, 0, 1.0, 1.0, 0.8);
    g.sph(0.062, 14, 10, 0, 0, 0, 0, 'cloth', PAL.bear, 0.115, 0.935, -0.150, 0, 0, 0, 1.0, 0.95, 0.94);
    g.sph(0.027, 10, 6, 0, 0, 0, 0, 'cloth', PAL.bear, 0.073, 0.985, -0.152, 0, 0, 0, 1.0, 1.0, 0.72);
    g.sph(0.027, 10, 6, 0, 0, 0, 0, 'cloth', PAL.bear, 0.157, 0.985, -0.152, 0, 0, 0, 1.0, 1.0, 0.72);
    g.sph(0.03, 10, 6, 0, 0, 0, 0, 'cloth', PAL.bearSnout, 0.115, 0.922, -0.095, 0, 0, 0, 1.0, 0.85, 0.8);
    g.sph(0.013, 8, 6, 0, 0, 0, 0, 'cloth', PAL.bearNose, 0.115, 0.932, -0.071, 0, 0, 0, 1.15, 0.8, 0.8);
    g.sph(0.009, 8, 6, 0, 0, 0, 0, 'cloth', PAL.bearNose, 0.093, 0.956, -0.096);
    g.sph(0.009, 8, 6, 0, 0, 0, 0, 'cloth', PAL.bearNose, 0.137, 0.956, -0.096);
    g.sph(0.031, 10, 6, 0, 0, 0, 0, 'cloth', PAL.bear, 0.158, 0.858, -0.045, 0, 0, 0, 1.0, 1.05, 0.95);
    g.sph(0.031, 10, 6, 0, 0, 0, 0, 'cloth', PAL.bear, 0.070, 0.852, -0.085, 0, 0, 0, 1.0, 1.05, 0.95);
    return g;
  }

  // голова: пивот в основании шеи (y = 0.875 от пола)
  function buildHead() {
    const g = new G();
    g.cyl(0.05, 0.056, 0.075, 10, 'cloth', PAL.skin2, 0, 0.02, 0.0);
    g.sph(0.138, 18, 12, 0, 0, 0, 0, 'cloth', PAL.skin, 0, 0.155, 0.008, 0, 0, 0, 0.96, 1.0, 0.95);
    g.sph(0.112, 14, 10, 0, 0, 0, 0, 'cloth', PAL.skin, 0, 0.105, 0.03, 0, 0, 0, 0.9, 0.82, 0.86);
    for (let s = -1; s <= 1; s += 2) {
      g.sph(0.034, 10, 8, 0, 0, 0, 0, 'cloth', PAL.skin, s * 0.128, 0.150, 0.0, 0, 0, s * -0.15, 0.62, 1.0, 0.82);
      g.sph(0.032, 12, 8, 0, 0, 0, 0, 'gloss', PAL.white, s * 0.052, 0.160, 0.121, 0, 0, 0, 0.88, 1.06, 0.5);
      g.sph(0.0235, 12, 8, 0, 0, 0, 0, 'gloss', PAL.eye, s * 0.050, 0.158, 0.130, 0, 0, 0, 0.95, 1.05, 0.62);
      g.sph(0.008, 8, 6, 0, 0, 0, 0, 'gloss', PAL.white, s * 0.043, 0.169, 0.144);
      g.box(0.046, 0.012, 0.014, 0.005, 0.003, 'cloth', PAL.hair, s * 0.052, 0.203, 0.121, 0, s * 0.18, -s * 0.14);
      g.sph(0.028, 10, 6, 0, 0, 0, 0, 'cloth', PAL.blush, s * 0.088, 0.122, 0.100, 0, 0, 0, 1.0, 0.7, 0.42);
    }
    g.sph(0.017, 10, 6, 0, 0, 0, 0, 'cloth', PAL.skin2, 0, 0.137, 0.139, 0, 0, 0, 0.9, 0.85, 0.8);
    // улыбка
    g.box(0.032, 0.010, 0.014, 0.005, 0.003, 'cloth', PAL.lip, 0, 0.104, 0.126);
    g.box(0.018, 0.010, 0.013, 0.004, 0.002, 'cloth', PAL.lip, 0.021, 0.110, 0.123, 0, 0, 0.55);
    g.box(0.018, 0.010, 0.013, 0.004, 0.002, 'cloth', PAL.lip, -0.021, 0.110, 0.123, 0, 0, -0.55);
    // волосы: затылок, виски, чёлка
    g.sph(0.118, 14, 10, 0, 0, 0, 0, 'cloth', PAL.hair, 0, 0.155, -0.022, 0, 0, 0, 1.0, 0.97, 0.95);
    g.box(0.03, 0.085, 0.055, 0.014, 0.008, 'cloth', PAL.hair, 0.116, 0.185, 0.058, 0, 0.35, -0.05);
    g.box(0.03, 0.085, 0.055, 0.014, 0.008, 'cloth', PAL.hair, -0.116, 0.185, 0.058, 0, -0.35, 0.05);
    for (let i = -2; i <= 2; i++) {
      const ax = Math.abs(i);
      g.sph(0.047, 12, 8, 0, 0, 0, 0, 'cloth', PAL.hair,
        i * 0.037, 0.252 - (ax % 2) * 0.008, 0.083 - ax * 0.004, 0, 0, 0, 1.02, 0.72, 0.62);
    }
    g.sph(0.045, 12, 8, 0, 0, 0, 0, 'cloth', PAL.hair, 0.100, 0.226, 0.058, 0, 0.4, 0, 0.8, 0.85, 0.62);
    g.sph(0.045, 12, 8, 0, 0, 0, 0, 'cloth', PAL.hair, -0.100, 0.226, 0.058, 0, -0.4, 0, 0.8, 0.85, 0.62);
    // вязаная шапка с отворотом и помпоном
    g.sph(0.150, 18, 10, 0, 0, 0, Math.PI * 0.5, 'cloth', PAL.hat, 0, 0.255, 0.004, 0, 0, 0, 0.99, 0.94, 1.0);
    g.tor(0.134, 0.034, 'cloth', PAL.hat2, 0, 0.258, 0.004, Math.PI / 2, 0, 0, 0.99, 1.0, 1.0);
    g.sph(0.05, 12, 8, 0, 0, 0, 0, 'cloth', PAL.pom, 0, 0.405, 0.0);
    g.sph(0.031, 10, 6, 0, 0, 0, 0, 'cloth', PAL.pom, -0.03, 0.398, 0.02);
    g.sph(0.031, 10, 6, 0, 0, 0, 0, 'cloth', PAL.pom, 0.032, 0.40, -0.018);
    return g;
  }

  // слияние деталей части в буферы по группам материалов (position/normal/color)
  function finishPart(name, gb, x, y, z) {
    const buckets = new Map();
    for (let i = 0; i < gb.items.length; i++) {
      const it = gb.items[i];
      let b = buckets.get(it.mat);
      if (!b) { b = { p: [], n: [], c: [] }; buckets.set(it.mat, b); }
      const cc = getCol(it.col);
      const pos = it.geo.attributes.position.array;
      const nrm = it.geo.attributes.normal.array;
      for (let k = 0; k < pos.length; k += 3) {
        b.p.push(pos[k], pos[k + 1], pos[k + 2]);
        b.n.push(nrm[k], nrm[k + 1], nrm[k + 2]);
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
      geo.setAttribute('color', new T.Float32BufferAttribute(b.c, 3));
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      out.push({ mat: key, geo: geo });
    });
    return { name: name, x: x || 0, y: y || 0, z: z || 0, buckets: out };
  }

  let TPL = null;
  function getTemplate() {
    if (TPL) return TPL;
    TPL = [
      finishPart('torso', buildTorso(), 0, 0, 0),
      finishPart('head', buildHead(), 0, 0.875, 0),
      finishPart('armL', buildArm(-1), -0.168, 0.80, 0),
      finishPart('armR', buildArm(1), 0.168, 0.80, 0),
      finishPart('legL', buildLeg(-1), -0.088, 0.485, 0),
      finishPart('legR', buildLeg(1), 0.088, 0.485, 0)
    ];
    return TPL;
  }

  // только для отладки/тестов: оценка шаблона модели
  function modelStats() {
    const tpl = getTemplate();
    let meshes = 0, verts = 0, tris = 0, nan = 0;
    const box = new T.Box3();
    for (let i = 0; i < tpl.length; i++) {
      const pd = tpl[i];
      for (let j = 0; j < pd.buckets.length; j++) {
        const b = pd.buckets[j];
        meshes++;
        verts += b.geo.attributes.position.count;
        tris += b.geo.attributes.position.count / 3;
        const pa = b.geo.attributes.position.array;
        for (let k = 0; k < pa.length; k++) if (!isFinite(pa[k])) nan++;
        if (b.geo.boundingBox) {
          const bb = b.geo.boundingBox;
          box.expandByPoint(new T.Vector3(bb.min.x + pd.x, bb.min.y + pd.y, bb.min.z + pd.z));
          box.expandByPoint(new T.Vector3(bb.max.x + pd.x, bb.max.y + pd.y, bb.max.z + pd.z));
        }
      }
    }
    return { meshes: meshes, verts: verts, tris: tris, nan: nan, box: [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z] };
  }

  // ---------------- текстура мягкого свечения (эллипс, без краёв) ----------------
  let BEAM_TEX = null;
  function beamTexture() {
    if (BEAM_TEX !== null) return BEAM_TEX || null;
    try {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 128;
      const g = c.getContext('2d');
      // эллиптический радиальный градиент: альфа = 0 на всех краях квада
      g.save();
      g.translate(32, 64);
      g.scale(1, 2.03);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 31);
      gr.addColorStop(0, 'rgba(255,255,255,0.92)');
      gr.addColorStop(0.32, 'rgba(255,255,255,0.48)');
      gr.addColorStop(0.62, 'rgba(255,255,255,0.16)');
      gr.addColorStop(0.85, 'rgba(255,255,255,0.04)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(-32, -32, 64, 64);
      g.restore();
      const t = new T.CanvasTexture(c);
      t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
      t.needsUpdate = true;
      BEAM_TEX = t;
      return t;
    } catch (e) { BEAM_TEX = false; return null; }
  }

  // ---------------- класс миссии ----------------

  class ChildMission {
    constructor(world, combat, player, scene, enemies) {
      const CFG = window.CFG;
      const M = CFG.mission || {};
      this.world = world;
      this.combat = combat;
      this.player = player;
      this.scene = scene;
      this.enemies = enemies || null;
      this.minDist = M.minDist !== undefined ? M.minDist : 200;
      this.interactDist = M.interactDist !== undefined ? M.interactDist : 3.0;
      this.endDelay = (M.endDelay !== undefined ? M.endDelay : 2.0) * 1000;
      this.beaconOn = M.beacon !== false;
      this.beaconNear = M.beaconNear !== undefined ? M.beaconNear : 8;
      this.beaconFar = M.beaconFar !== undefined ? M.beaconFar : 28;
      this.beacon = null;

      this.state = 'active';      // 'active' | 'rescued' | 'failed'
      this.hidden = false;        // скрыт после «Продолжить» (спасён и ушёл)
      this.hudSuppress = false;   // true — панель задания ведёт RouteMission (идут игрушки)
      this.suppressed = false;    // true — скрыта до своего чекпоинта (CP4, пока идут игрушки)
      this.disposed = false;
      this.endShown = false;
      this.time = 0;
      this.missionTime = 0;
      this.doneTime = 0;
      this.fallT = 0;
      this.sparkT = 0;
      this.reveal = 0;
      this.flare = 0;
      this.fade = 1;
      this.dist = 0;
      this._hudKey = '';
      this._promptKey = '';
      this._endTimer = null;
      this._qa = [];
      this._ownMats = [];
      this._beaconMats = [];
      this._ownGeos = [];
      this.pos = new T.Vector3();

      // --- размещение (детерминированно от seed, отдельный поток ГПСЧ) ---
      const rng = window.RNG.mulberry32(window.RNG.hashCombine(world.seed, 0xC41D, 0x51));
      const spot = this._place(rng);
      const y = world.heightAt(spot.x, spot.z);
      this.pos.set(spot.x, y, spot.z);
      this.spawnDist = spot.d;
      this.baseYaw = rng() * Math.PI * 2;
      this.yaw = this.baseYaw;

      // --- модель ---
      this.root = new T.Group();
      this.root.name = 'Child';
      this.root.position.set(spot.x, y, spot.z);
      this.root.rotation.y = this.yaw;
      this.body = new T.Group();
      this.body.name = 'ChildBody';
      this.root.add(this.body);

      const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.0 });
      const coat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.04 });
      const gloss = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.30, metalness: 0.14 });
      this._ownMats.push(cloth, coat, gloss);
      const mats = { cloth: cloth, coat: coat, gloss: gloss };

      const tpl = getTemplate();
      this.parts = {};
      for (let i = 0; i < tpl.length; i++) {
        const pd = tpl[i];
        const node = new T.Group();
        node.name = 'Child_' + pd.name;
        node.position.set(pd.x, pd.y, pd.z);
        for (let j = 0; j < pd.buckets.length; j++) {
          const b = pd.buckets[j];
          const mesh = new T.Mesh(b.geo, mats[b.mat] || cloth);
          mesh.name = 'Child_' + pd.name + '_' + b.mat;
          mesh.castShadow = true;
          mesh.receiveShadow = false;
          mesh.userData.sharedGeo = true;
          node.add(mesh);
        }
        this.body.add(node);
        this.parts[pd.name] = node;
      }
      this.parts.armL.rotation.set(-0.1, 0, -0.24);
      this.parts.armR.rotation.set(-0.1, 0, 0.24);

      if (this.beaconOn) {
        this.beacon = this._buildBeacon();
        this.root.add(this.beacon);
      }
      scene.add(this.root);
    }

    // ----- размещение -----

    _spotFree(x, z, useClaims) {
      const W = this.world;
      const half = window.CFG.map.size / 2 - 4;
      if (Math.abs(x) > half || Math.abs(z) > half) return false;
      const y = W.heightAt(x, z);
      if (!isFinite(y)) return false;
      if (useClaims && W.claims && W.claims.hits(x, z, 1.9, true)) return false;
      const box = { x0: x - 0.55, x1: x + 0.55, z0: z - 0.55, z1: z + 0.55, y0: y + 0.06, y1: y + 1.45 };
      const arr = W.grid.query(box, this._qa);
      let blocked = false;
      for (let i = 0; i < arr.length; i++) {
        if (window.GridLib.overlap(box, arr[i].box)) { blocked = true; break; }
      }
      this._qa.length = 0;
      if (blocked) return false;
      if (this.enemies) {
        const list = this.enemies.list;
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          if (e.dead) continue;
          const ex = e.pos.x - x, ez = e.pos.z - z;
          if (ex * ex + ez * ez < 81) return false;
        }
      }
      return true;
    }

    _place(rng) {
      const CFG = window.CFG;
      const S = { x: CFG.spawn.x, z: CFG.spawn.z + 2 };
      const half = CFG.map.size / 2 - 4.5;
      let far = null, farD = -1;
      // случайные пробы: принимаем первую же свободную точку не ближе minDist
      for (let i = 0; i < 900; i++) {
        const x = (rng() * 2 - 1) * half;
        const z = (rng() * 2 - 1) * half;
        const d = Math.hypot(x - S.x, z - S.z);
        if (d <= farD) continue;
        if (!this._spotFree(x, z, true)) continue;
        if (d >= this.minDist) return { x: x, z: z, d: d };
        far = { x: x, z: z, d: d };
        farD = d;
      }
      // minDist не достижим (малая карта): детерминированный обход сетки
      // и самый дальний свободный угол
      const step = Math.max(4, CFG.map.size / 64);
      let best = far, bestD = farD;
      for (let gx = -half; gx <= half; gx += step) {
        for (let gz = -half; gz <= half; gz += step) {
          const d = Math.hypot(gx - S.x, gz - S.z);
          if (d <= bestD) continue;
          if (!this._spotFree(gx, gz, true)) continue;
          best = { x: gx, z: gz, d: d };
          bestD = d;
        }
      }
      if (best) return best;
      // крайний случай: без claim-сетки, только коллайдеры
      for (let i = 0; i < 600; i++) {
        const x = (rng() * 2 - 1) * half;
        const z = (rng() * 2 - 1) * half;
        const d = Math.hypot(x - S.x, z - S.z);
        if (d <= bestD) continue;
        if (!this._spotFree(x, z, false)) continue;
        best = { x: x, z: z, d: d };
        bestD = d;
      }
      if (best) return best;
      return { x: -half, z: -half, d: Math.hypot(-half - S.x, -half - S.z) };
    }

    // ----- маяк -----

    _buildBeacon() {
      const g = new T.Group();
      g.name = 'ChildBeacon';
      const glowTex = window.Mat.get().glow;
      // мягкое тёплое «дыхание» вокруг фигурки: билборд с эллиптическим
      // градиентом (плавно гаснет к краям — никакого столба и чётких граней)
      const beamMat = new T.SpriteMaterial({
        map: beamTexture() || glowTex, color: 0xffc978, transparent: true, opacity: 0.0,
        blending: T.AdditiveBlending, depthWrite: false, fog: false
      });
      const beam = new T.Sprite(beamMat);
      beam.scale.set(1.7, 3.6, 1);
      beam.position.y = 1.25;
      beam.renderOrder = 3;
      g.add(beam);
      // мягкое тёплое пятно на земле у ног
      const ringMat = new T.MeshBasicMaterial({
        map: glowTex, color: 0xffb86a, transparent: true, opacity: 0.0,
        blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false
      });
      const ringGeo = new T.PlaneGeometry(2.6, 2.6);
      const ring = new T.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      ring.renderOrder = 3;
      g.add(ring);
      // лёгкое гало вокруг фигурки
      const haloMat = new T.SpriteMaterial({
        map: glowTex, color: 0xffcf8c, transparent: true, opacity: 0.0,
        blending: T.AdditiveBlending, depthWrite: false, fog: false
      });
      const halo = new T.Sprite(haloMat);
      halo.scale.set(1.6, 1.6, 1);
      halo.position.y = 0.85;
      halo.renderOrder = 4;
      g.add(halo);
      this.beam = beam;
      this.beamMat = beamMat;
      this.ring = ring;
      this.ringMat = ringMat;
      this.halo = halo;
      this.haloMat = haloMat;
      this._beaconMats.push(beamMat, ringMat, haloMat);
      this._ownGeos.push(ringGeo);
      return g;
    }

    // ----- попадания игрока -----

    canBeHit() {
      return this.state === 'active' && !this.disposed && !this.hidden && !this.suppressed;
    }

    // луч игрока (пули/дробь): цилиндр туловища + сфера головы
    rayHit(o, d, maxDist) {
      if (!this.canBeHit()) return null;
      const C = window.Combat;
      const p = this.pos;
      let best = null;
      const tH = C.raySphere(o, d, p.x, p.y + 1.03, p.z, 0.24, maxDist);
      if (tH !== null) best = { dist: tH, part: 'head' };
      const tB = C.rayCylinder(o, d, p.x, p.z, p.y + 0.04, p.y + 0.92, 0.30,
        best ? Math.min(best.dist, maxDist) : maxDist);
      if (tB !== null && (!best || tB < best.dist)) best = { dist: tB, part: 'body' };
      if (!best) return null;
      return {
        kind: 'child', child: this, part: best.part, mul: 1, dist: best.dist,
        point: new T.Vector3(o.x + d.x * best.dist, o.y + d.y * best.dist, o.z + d.z * best.dist)
      };
    }

    // нож: тот же конус, что и по врагам
    knifeHit(origin, dir, range, arcCos, combat) {
      if (!this.canBeHit()) return false;
      const cx = this.pos.x - origin.x, cy = this.pos.y + 0.62 - origin.y, cz = this.pos.z - origin.z;
      const d2 = cx * cx + cy * cy + cz * cz;
      const rmax = range + 0.5;
      if (d2 > rmax * rmax) return false;
      const dist = Math.sqrt(d2) || 0.001;
      const dot = (cx * dir.x + cy * dir.y + cz * dir.z) / dist;
      if (dot < arcCos) return false;
      const to = new T.Vector3(cx, cy, cz).multiplyScalar(1 / dist);
      if (combat && combat.raycastWorld(origin, to, dist - 0.3)) return false;
      const point = new T.Vector3().copy(origin).addScaledVector(to, dist);
      this.onShot({ point: point });
      return true;
    }

    // попадание по ребёнку (пуля/дробь/нож) — миссия провалена
    onShot(hit) {
      if (this.state !== 'active' || this.disposed) return;
      this.state = 'failed';
      this.doneTime = this.missionTime;
      this.fallT = 0;
      const p = (hit && hit.point) ? hit.point
        : new T.Vector3(this.pos.x, this.pos.y + 0.7, this.pos.z);
      if (this.combat) this.combat.burst(p, { x: 0, y: 0.5, z: 0 }, 0xe7d7b4, 2.2, 0.055);
      if (window.AudioSys && window.AudioSys.missionFail) window.AudioSys.missionFail();
      if (window.HUD) {
        window.HUD.toast('Вы выстрелили в девочку… Миссия провалена');
        window.HUD.redFlash();
        window.HUD.prompt(null);
      }
      this._promptKey = '';
      this._scheduleEnd(false);
    }

    // ----- взаимодействие (E) -----

    tryInteract() {
      if (this.state !== 'active' || this.hidden || this.disposed || this.suppressed) return false;
      const P = this.player;
      if (!P || !P.alive) return false;
      const dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z;
      const dy = P.pos.y - this.pos.y;
      if (Math.abs(dy) > 3.0) return false;
      const lim = this.interactDist + 0.35;
      if (dx * dx + dz * dz > lim * lim) return false;
      this._win();
      return true;
    }

    _win() {
      if (this.state !== 'active' || this.disposed) return;
      this.state = 'rescued';
      this.doneTime = this.missionTime;
      this.sparkT = 0;
      if (window.AudioSys && window.AudioSys.rescue) window.AudioSys.rescue();
      if (window.HUD) {
        window.HUD.toast('Девочка спасена!');
        window.HUD.prompt(null);
        window.HUD.missionSet('rescued', 'Девочка спасена', '');
        window.HUD.killFeed('Миссия выполнена: девочка спасена');
      }
      this._hudKey = 'rescued';
      this._promptKey = '';
      this._scheduleEnd(true);
    }

    _scheduleEnd(ok) {
      if (this.disposed) return;
      const self = this;
      if (this._endTimer) clearTimeout(this._endTimer);
      this._endTimer = setTimeout(function () {
        self._endTimer = null;
        if (self.disposed) return;
        if (ok && self.state !== 'rescued') return;
        if (!ok && self.state !== 'failed') return;
        self._showEnd(ok);
      }, Math.max(0, this.endDelay));
    }

    _showEnd(ok) {
      this.endShown = true;
      const P = this.player;
      if (P) { P.fireHeld = false; P.aimHeld = false; }
      if (window.HUD) {
        window.HUD.prompt(null);
        window.HUD.missionSet('off');
        window.HUD.showMissionEnd(ok, {
          kills: P ? P.kills : 0,
          time: this.doneTime || 0,
          seed: this.world.seed
        });
      }
      this._promptKey = '';
      if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
    }

    // после «Продолжить» на экране успеха: ребёнок в безопасности
    continueAfterWin() {
      if (this.hidden) return;
      this.hidden = true;
      this.root.visible = false;
      this._hudKey = '';
      this._promptKey = '';
      if (window.HUD) {
        window.HUD.prompt(null);
        window.HUD.missionSet('off');
        window.HUD.toast('Девочка в безопасности');
      }
    }

    // CP4 — своё звено цепочки: пока идут игрушки, девочка скрыта со сцены
    // (не видна, не ловит пули/нож и не открывает E)
    setSuppressed(on) {
      on = !!on;
      if (this.suppressed === on) return;
      this.suppressed = on;
      if (!this.root) return;
      if (on) {
        this.root.visible = false;
        if (this.beacon) this.beacon.visible = false;
        this._hudKey = '';
        this._promptKey = '';
      } else if (!this.hidden && !this.disposed) {
        this.root.visible = true;
        this.reveal = 0;
      }
    }

    // ----- покадровое обновление -----

    update(dt, active) {
      if (this.disposed || this.hidden) return;
      if (this.suppressed && this.state === 'active') {
        if (this.root.visible) this.root.visible = false;
        if (this.beacon && this.beacon.visible) this.beacon.visible = false;
        this._hudKey = '';
        this._promptKey = '';
        return;
      }
      this.time += dt;
      const t = this.time;
      const P = this.player;
      const dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      this.dist = dist;
      const st = this.state;
      const near = st === 'active' && dist <= this.interactDist &&
        Math.abs(P.pos.y - this.pos.y) < 3.0 && P.alive;
      const parts = this.parts;

      if (st === 'active' && active) this.missionTime += dt;

      // ----- анимация -----
      if (st === 'active') {
        const close = dist < 30;
        let targetYaw;
        if (close) targetYaw = Math.atan2(dx, dz);
        else targetYaw = this.baseYaw + Math.sin(t * 0.33) * 0.45 + Math.sin(t * 0.17 + 1) * 0.2;
        let dyaw = targetYaw - this.yaw;
        dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
        this.yaw += dyaw * Math.min(1, dt * 4);
        this.root.rotation.y = this.yaw;

        const hop = near ? Math.abs(Math.sin(t * 5.5)) * 0.05
          : (close ? Math.abs(Math.sin(t * 2.6)) * 0.025 : 0);
        this.body.position.y = hop + Math.sin(t * 2.1) * 0.006;
        this.body.rotation.x = 0;
        this.body.rotation.z = near ? Math.sin(t * 2.75) * 0.05 : 0;
        this.body.rotation.y = 0;

        parts.head.rotation.y = close ? Math.sin(t * 1.1) * 0.08
          : Math.sin(t * 0.9) * 0.22 + Math.sin(t * 0.37 + 0.5) * 0.12;
        parts.head.rotation.z = Math.sin(t * 0.8) * 0.06;
        parts.head.rotation.x = near ? -0.1 + Math.sin(t * 2.1) * 0.03 : Math.sin(t * 1.3) * 0.03;

        if (close) {
          // машет рукой, когда игрок приблизился
          const tz = near ? 2.58 : 2.36;
          const wv = near ? 0.32 : 0.25, wf = near ? 10 : 8;
          parts.armR.rotation.z += (tz + Math.sin(t * wf) * wv - parts.armR.rotation.z) * Math.min(1, dt * 9);
          parts.armR.rotation.x += (-0.25 - parts.armR.rotation.x) * Math.min(1, dt * 8);
          parts.armL.rotation.z += (-0.24 + Math.sin(t * 1.9) * 0.05 - parts.armL.rotation.z) * Math.min(1, dt * 6);
          parts.armL.rotation.x += (-0.1 - parts.armL.rotation.x) * Math.min(1, dt * 6);
        } else {
          parts.armR.rotation.z += (0.24 + Math.sin(t * 1.8) * 0.04 - parts.armR.rotation.z) * Math.min(1, dt * 5);
          parts.armR.rotation.x += (-0.1 + Math.sin(t * 1.8 + 0.7) * 0.04 - parts.armR.rotation.x) * Math.min(1, dt * 5);
          parts.armL.rotation.z += (-0.24 - Math.sin(t * 1.8) * 0.04 - parts.armL.rotation.z) * Math.min(1, dt * 5);
          parts.armL.rotation.x += (-0.1 + Math.sin(t * 1.8) * 0.04 - parts.armL.rotation.x) * Math.min(1, dt * 5);
        }
        const sw = Math.sin(t * 2.1) * 0.015;
        parts.legL.rotation.x = sw;
        parts.legR.rotation.x = -sw;
      } else if (st === 'rescued') {
        const hop = Math.abs(Math.sin(t * 6.5)) * 0.17;
        this.body.position.y = hop;
        this.body.rotation.x = 0;
        this.body.rotation.z = 0;
        this.body.rotation.y = Math.sin(t * 3.25) * 0.25;
        parts.armR.rotation.z += (2.5 + Math.sin(t * 13) * 0.35 - parts.armR.rotation.z) * Math.min(1, dt * 12);
        parts.armL.rotation.z += (-2.5 - Math.sin(t * 13) * 0.35 - parts.armL.rotation.z) * Math.min(1, dt * 12);
        parts.armR.rotation.x += (-0.1 - parts.armR.rotation.x) * Math.min(1, dt * 8);
        parts.armL.rotation.x += (-0.1 - parts.armL.rotation.x) * Math.min(1, dt * 8);
        parts.head.rotation.x += (-0.12 - parts.head.rotation.x) * Math.min(1, dt * 6);
        parts.head.rotation.z = Math.sin(t * 3.25) * 0.08;
        if (!this.endShown && this.combat) {
          this.sparkT -= dt;
          if (this.sparkT <= 0) {
            this.sparkT = 0.3;
            this.combat.burst(new T.Vector3(this.pos.x, this.pos.y + 0.55 + hop, this.pos.z),
              { x: 0, y: 0.8, z: 0 }, 0xffd684, 2.4, 0.07);
          }
        }
      } else if (st === 'failed') {
        this.fallT = Math.min(1, this.fallT + dt / 0.55);
        const k = 1 - Math.pow(1 - this.fallT, 3);
        this.body.rotation.z = -1.46 * k;
        this.body.rotation.y = 0;
        this.body.position.y = 0.13 * k + Math.max(0, Math.sin(this.fallT * Math.PI)) * 0.05;
        parts.armR.rotation.z += (0.6 - parts.armR.rotation.z) * Math.min(1, dt * 6);
        parts.armL.rotation.z += (-0.6 - parts.armL.rotation.z) * Math.min(1, dt * 6);
        parts.head.rotation.z = -0.2 * k;
      }

      // ----- подсветка у ребёнка (скромная, только вблизи) -----
      if (this.beamMat) {
        this.reveal = Math.min(1, this.reveal + dt / 1.2);
        const rv = this.reveal * this.reveal * (3 - 2 * this.reveal);
        let k = 1;
        if (st === 'rescued') {
          this.flare = Math.min(1, this.flare + dt * 3);
          k = 1 + this.flare * 1.1 + Math.sin(t * 14) * 0.12;
        } else if (st === 'failed') {
          this.fade = Math.max(0, this.fade - dt / 0.9);
          k = this.fade * this.fade;
        }
        // близость игрока: 1 в пределах beaconNear, 0 дальше beaconFar (плавно)
        let dv = (this.beaconFar - dist) / Math.max(0.001, this.beaconFar - this.beaconNear);
        dv = dv <= 0 ? 0 : (dv >= 1 ? 1 : dv * dv * (3 - 2 * dv));
        const pulse = 0.85 + 0.15 * Math.sin(t * 1.9);
        const s = rv * k * pulse * dv;
        const op = s > 0.001 ? s : 0;
        if (this.beacon) this.beacon.visible = op > 0;
        this.beamMat.opacity = 0.22 * op;
        this.ringMat.opacity = 0.24 * op;
        this.haloMat.opacity = 0.20 * op;
        this.beam.position.y = 1.25 + Math.sin(t * 1.3 + 0.6) * 0.05;
        const bs = 1 + Math.sin(t * 1.9) * 0.05 + this.flare * 0.45;
        this.beam.scale.set(1.7 * bs, 3.6 * bs, 1);
        this.halo.position.y = 0.85 + Math.sin(t * 2.3) * 0.04;
        const hs = 1.6 + Math.sin(t * 2.1) * 0.10 + this.flare * 1.5;
        this.halo.scale.set(hs, hs, 1);
        const gs = 1 + Math.sin(t * 1.7 + 1) * 0.07;
        this.ring.scale.set(gs, gs, 1);
      }

      // ----- HUD миссии и подсказка -----
      const H = window.HUD;
      if (!H) return;
      // экран итога сам скрывает панель задания — не возвращаем её покадрово
      if (this.endShown) { this._promptKey = ''; return; }
      // пока идут игрушки-чекпоинты, панель задания и подсказку ведёт RouteMission
      if (this.hudSuppress && st === 'active') { this._promptKey = ''; this._hudKey = ''; return; }
      if (!active) { this._promptKey = ''; this._hudKey = ''; }
      if (st === 'active') {
        const mode = near ? 'near' : 'active';
        const key = mode + '|' + Math.round(dist);
        if (active && key !== this._hudKey) {
          this._hudKey = key;
          if (near) H.missionSet('near', 'Спасти девочку', 'нажмите E');
          else H.missionSet('active', 'Найти девочку в руинах', 'до цели ' + Math.round(dist) + ' м');
        }
        const pk = (near && active) ? '1' : '';
        if (pk !== this._promptKey) {
          this._promptKey = pk;
          H.prompt(pk ? 'Спасти девочку' : null);
        }
      } else if (st === 'rescued') {
        if (this._hudKey !== 'rescued') {
          this._hudKey = 'rescued';
          H.missionSet('rescued', 'Девочка спасена', '');
          H.prompt(null);
          this._promptKey = '';
        }
      } else {
        if (this._hudKey !== 'failed') {
          this._hudKey = 'failed';
          H.missionSet('failed', 'Миссия провалена', 'девочка ранена');
          H.prompt(null);
          this._promptKey = '';
        }
      }
    }

    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      if (this._endTimer) { clearTimeout(this._endTimer); this._endTimer = null; }
      if (this.root.parent) this.root.parent.remove(this.root);
      for (let i = 0; i < this._ownMats.length; i++) this._ownMats[i].dispose();
      for (let i = 0; i < this._beaconMats.length; i++) this._beaconMats[i].dispose();
      for (let i = 0; i < this._ownGeos.length; i++) this._ownGeos[i].dispose();
      this._ownMats.length = 0;
      this._beaconMats.length = 0;
      this._ownGeos.length = 0;
      this.beamMat = null;
      this.ringMat = null;
      this.haloMat = null;
    }
  }

  ChildMission.stats = modelStats;
  ChildMission.palette = PAL;
  return ChildMission;
})();
