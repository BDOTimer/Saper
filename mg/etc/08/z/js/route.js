// ============================================================
//  МАРШРУТ К ЗАЛОЖНИЦЕ — 4 ЧЕКПОИНТА.
//  CP1 — кукла, CP2 — плюшевый медведь, CP3 — детский мячик,
//  CP4 — девочка-заложница (ChildMission).
//
//  Артефакты (кукла, мишка, мячик, девочка) разбросаны по карте
//  детерминированно от seed (отдельный поток ГПСЧ — генерация мира и
//  врагов не сдвигается): расстояние между ЛЮБЫМИ двумя из них
//  (каждый от каждого) — случайное от minDist (300 м) до maxDist (800 м),
//  так что игрок всегда идёт по новой местности; на малой карте 256 м
//  диапазон масштабируется пропорционально. Каждая игрушка — на
//  свободном месте (вне коллайдеров и claims). Подойти к активной игрушке и нажать E —
//  она подобрана, компас показывает координаты следующего
//  чекпоинта. После третьей игрушки компас ведёт на девочку;
//  спасти её можно только пройдя весь маршрут.
//
//  Модели — процедурные (примитивы в общие буферы, vertex colors,
//  шаблоны кэшируются и общие для миров): кукла в платье с косичками,
//  сидящий плюшевый мишка с бантиком, полосатый детский мяч.
//
//  API: new RouteMission(world, combat, player, scene, child)
//    update(dt, active), tryInteract(), compassTarget(),
//    progress(), dispose()
// ============================================================
window.RouteMission = (function () {
  'use strict';
  const T = window.THREE;

  const PAL = {
    // кукла
    skin: 0xf2c7a0, skin2: 0xdfb08a, hair: 0xe3b04a, hair2: 0xc8922f,
    dress: 0xd9567a, dress2: 0xb23e5f, apron: 0xf6ecd4,
    boot: 0xb63229, boot2: 0x8e241d, bow: 0x3d7ec9,
    white: 0xf7f2e6, dark: 0x2b1c12, lip: 0xb63a4a, blush: 0xe68977,
    // плюшевый медведь
    fur: 0x9c6c40, furDark: 0x7d5430, furLight: 0xdbbb8f, furPad: 0xd9b07a,
    ribbon: 0xc23a2d, ribbon2: 0x9a2a20,
    // мячик
    ballRed: 0xd9483b, ballYellow: 0xf2c230, ballBlue: 0x3d7ec9,
    ballWhite: 0xf0e9da, ballGreen: 0x5aa55a, ballOrange: 0xe8863a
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

  // сборщик деталей модели (как в child.js / enemymodels.js)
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

  // ---------------- модели игрушек ----------------

  // Кукла: стоит в платье с фартуком, золотые косички с синими бантами.
  // Начало координат — на земле, высота ≈ 0.67 м.
  function buildDoll() {
    const g = new G();
    // туфельки и ножки в белых гольфах
    for (let s = -1; s <= 1; s += 2) {
      g.sph(0.042, 10, 7, 0, 0, 0, 0, 'gloss', PAL.boot, s * 0.052, 0.045, 0.025, 0, 0, 0, 0.95, 0.75, 1.35);
      g.box(0.08, 0.025, 0.13, 0.02, 0.008, 'gloss', PAL.boot2, s * 0.052, 0.018, 0.03);
      g.cyl(0.024, 0.026, 0.16, 10, 'cloth', PAL.apron, s * 0.052, 0.135, 0.01);
      g.cyl(0.028, 0.028, 0.028, 10, 'cloth', PAL.apron, s * 0.052, 0.205, 0.01);
    }
    // юбка платья (колокол) и лиф
    g.lathe([[0.145, 0.19], [0.14, 0.205], [0.118, 0.25], [0.094, 0.30], [0.072, 0.345], [0.06, 0.365]],
      16, 'coat', PAL.dress, 0, 0, 0, 0, 0, 0, 1.0, 1.0, 0.86);
    g.tor(0.142, 0.012, 'coat', PAL.dress2, 0, 0.196, 0, Math.PI / 2, 0, 0, 1.0, 1.0, 0.86);
    g.lathe([[0.06, 0.36], [0.062, 0.39], [0.068, 0.42], [0.073, 0.448], [0.055, 0.468], [0.032, 0.475]],
      14, 'coat', PAL.dress, 0, 0, 0, 0, 0, 0, 1.0, 1.0, 0.85);
    // поясок, фартук, пуговки
    g.tor(0.062, 0.014, 'coat', PAL.dress2, 0, 0.36, 0, Math.PI / 2, 0, 0, 1.0, 1.0, 0.85);
    g.box(0.095, 0.17, 0.018, 0.03, 0.008, 'cloth', PAL.apron, 0, 0.262, 0.096, -0.2, 0, 0);
    g.sph(0.011, 8, 6, 0, 0, 0, 0, 'gloss', PAL.dress2, 0, 0.428, 0.066);
    g.sph(0.011, 8, 6, 0, 0, 0, 0, 'gloss', PAL.dress2, 0, 0.398, 0.058);
    // руки: пышные рукава и ладошки, разведены в стороны
    for (let s = -1; s <= 1; s += 2) {
      g.sph(0.036, 10, 7, 0, 0, 0, 0, 'coat', PAL.dress, s * 0.077, 0.432, 0);
      g.cyl(0.022, 0.02, 0.13, 10, 'cloth', PAL.skin, s * 0.125, 0.392, 0, 0, 0, s * 1.05);
      g.sph(0.027, 10, 7, 0, 0, 0, 0, 'cloth', PAL.skin, s * 0.172, 0.352, 0);
    }
    // шея и голова
    g.cyl(0.026, 0.03, 0.045, 10, 'cloth', PAL.skin2, 0, 0.487, 0);
    g.sph(0.096, 16, 11, 0, 0, 0, 0, 'cloth', PAL.skin, 0, 0.565, 0.004, 0, 0, 0, 0.96, 1.0, 0.95);
    // волосы: затылок, виски, чёлка, косички с бантами
    g.sph(0.102, 14, 9, 0, 0, 0, 0, 'cloth', PAL.hair, 0, 0.572, -0.016, 0, 0, 0, 1.0, 0.98, 0.94);
    for (let s = -1; s <= 1; s += 2) {
      g.sph(0.036, 10, 7, 0, 0, 0, 0, 'cloth', PAL.hair2, s * 0.118, 0.535, 0.0, 0, 0, s * 0.25, 0.8, 1.35, 0.8);
      g.sph(0.024, 8, 6, 0, 0, 0, 0, 'coat', PAL.bow, s * 0.122, 0.585, 0.005, 0, 0, 0, 1.15, 0.8, 0.8);
    }
    for (let i = -1; i <= 1; i++) {
      g.sph(0.04, 12, 8, 0, 0, 0, 0, 'cloth', PAL.hair, i * 0.045, 0.652 - Math.abs(i) * 0.008, 0.062, 0, 0, 0, 1.05, 0.72, 0.62);
    }
    // лицо: глаза с бликами, румянец, носик, улыбка
    for (let s = -1; s <= 1; s += 2) {
      g.sph(0.025, 10, 7, 0, 0, 0, 0, 'gloss', PAL.white, s * 0.036, 0.572, 0.082, 0, 0, 0, 0.82, 1.05, 0.5);
      g.sph(0.017, 10, 7, 0, 0, 0, 0, 'gloss', PAL.dark, s * 0.035, 0.572, 0.091, 0, 0, 0, 0.95, 1.05, 0.62);
      g.sph(0.006, 6, 5, 0, 0, 0, 0, 'gloss', PAL.white, s * 0.03 - 0.004, 0.58, 0.102);
      g.sph(0.02, 8, 6, 0, 0, 0, 0, 'cloth', PAL.blush, s * 0.062, 0.542, 0.066, 0, 0, 0, 1.0, 0.7, 0.42);
      g.box(0.017, 0.009, 0.012, 0.004, 0.002, 'cloth', PAL.lip, s * 0.017, 0.533, 0.083, 0, 0, s * 0.5);
    }
    g.sph(0.012, 8, 6, 0, 0, 0, 0, 'cloth', PAL.skin2, 0, 0.552, 0.095, 0, 0, 0, 0.9, 0.85, 0.8);
    g.box(0.028, 0.009, 0.012, 0.004, 0.002, 'cloth', PAL.lip, 0, 0.529, 0.084);
    return g;
  }

  // Плюшевый медведь: сидит, лапы вперёд, бантик на шее.
  // Начало координат — на земле, высота ≈ 0.5 м.
  function buildBear() {
    const g = new G();
    // туловище и светлое брюшко
    g.sph(0.14, 16, 11, 0, 0, 0, 0, 'cloth', PAL.fur, 0, 0.155, -0.01, 0, 0, 0, 1.0, 1.08, 0.9);
    g.sph(0.095, 12, 9, 0, 0, 0, 0, 'cloth', PAL.furLight, 0, 0.14, 0.072, 0, 0, 0, 0.9, 1.05, 0.5);
    // задние лапы (сидит) и передние
    for (let s = -1; s <= 1; s += 2) {
      g.sph(0.068, 12, 8, 0, 0, 0, 0, 'cloth', PAL.fur, s * 0.102, 0.075, 0.115, 0, 0, 0, 0.85, 0.88, 1.3);
      g.sph(0.046, 10, 7, 0, 0, 0, 0, 'cloth', PAL.furPad, s * 0.102, 0.082, 0.205, 0, 0, 0, 0.95, 1.0, 0.32);
      g.sph(0.058, 12, 8, 0, 0, 0, 0, 'cloth', PAL.fur, s * 0.155, 0.185, 0.025, 0.2, 0, s * 0.5, 0.78, 1.35, 0.85);
      g.sph(0.034, 10, 7, 0, 0, 0, 0, 'cloth', PAL.furPad, s * 0.19, 0.108, 0.075, 0, 0, 0, 0.95, 0.9, 0.9);
    }
    // голова, уши, морда
    g.sph(0.112, 16, 11, 0, 0, 0, 0, 'cloth', PAL.fur, 0, 0.365, 0.012, 0, 0, 0, 1.0, 0.95, 0.94);
    for (let s = -1; s <= 1; s += 2) {
      g.sph(0.044, 10, 8, 0, 0, 0, 0, 'cloth', PAL.fur, s * 0.084, 0.458, 0.0, 0, 0, 0, 1.0, 1.0, 0.62);
      g.sph(0.024, 8, 6, 0, 0, 0, 0, 'cloth', PAL.furPad, s * 0.084, 0.458, 0.024, 0, 0, 0, 1.0, 1.0, 0.4);
    }
    g.sph(0.05, 12, 9, 0, 0, 0, 0, 'cloth', PAL.furLight, 0, 0.345, 0.098, 0, 0, 0, 1.02, 0.82, 0.78);
    g.sph(0.021, 8, 6, 0, 0, 0, 0, 'gloss', PAL.dark, 0, 0.357, 0.136, 0, 0, 0, 1.25, 0.82, 0.75);
    g.box(0.014, 0.036, 0.012, 0.005, 0.002, 'cloth', PAL.dark, 0, 0.328, 0.133);
    // глаза с бликами
    for (let s = -1; s <= 1; s += 2) {
      g.sph(0.0145, 10, 7, 0, 0, 0, 0, 'gloss', PAL.dark, s * 0.046, 0.392, 0.1, 0, 0, 0, 1, 1, 0.7);
      g.sph(0.0045, 6, 5, 0, 0, 0, 0, 'gloss', PAL.white, s * 0.046 - 0.004, 0.398, 0.108);
    }
    // бантик на шее
    g.sph(0.026, 10, 7, 0, 0, 0, 0, 'cloth', PAL.ribbon, 0, 0.268, 0.078);
    for (let s = -1; s <= 1; s += 2) {
      g.sph(0.034, 10, 7, 0, 0, 0, 0, 'cloth', PAL.ribbon, s * 0.038, 0.27, 0.068, 0, s * 0.3, 0, 1.15, 0.72, 0.5);
      g.box(0.022, 0.05, 0.016, 0.006, 0.003, 'cloth', PAL.ribbon2, s * 0.022, 0.238, 0.078, 0, 0, s * 0.35);
    }
    return g;
  }

  // Детский мячик: полосатый пляжный мяч (6 цветных сегментов) с белыми
  // полюсными заплатками. Начало координат — на земле, радиус 0.16 м.
  function buildBall() {
    const g = new G();
    const R = 0.16;
    const cols = [PAL.ballRed, PAL.ballYellow, PAL.ballBlue, PAL.ballWhite, PAL.ballGreen, PAL.ballOrange];
    const n = cols.length;
    for (let i = 0; i < n; i++) {
      const geo = new T.SphereGeometry(R, 5, 10, i * Math.PI * 2 / n, Math.PI * 2 / n);
      g.add(geo, 'gloss', cols[i], 0, R, 0);
    }
    g.cyl(0.042, 0.042, 0.014, 12, 'gloss', PAL.ballWhite, 0, R * 2 - 0.004, 0);
    g.cyl(0.042, 0.042, 0.014, 12, 'gloss', PAL.ballWhite, 0, 0.006, 0);
    return g;
  }

  // слияние деталей в буферы по группам материалов (position/normal/color)
  function finishTemplate(gb) {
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
    buckets.forEach(function (b, key) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
      geo.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3));
      geo.setAttribute('color', new T.Float32BufferAttribute(b.c, 3));
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      out.push({ mat: key, geo: geo });
    });
    return out;
  }

  const TPL_CACHE = {};
  function getItemTemplate(kind) {
    if (TPL_CACHE[kind]) return TPL_CACHE[kind];
    let gb;
    if (kind === 'doll') gb = buildDoll();
    else if (kind === 'bear') gb = buildBear();
    else gb = buildBall();
    TPL_CACHE[kind] = finishTemplate(gb);
    return TPL_CACHE[kind];
  }

  // только для отладки/тестов: оценка шаблона игрушки
  function itemStats(kind) {
    const tpl = getItemTemplate(kind);
    let meshes = 0, verts = 0, tris = 0, nan = 0;
    const box = new T.Box3();
    for (let j = 0; j < tpl.length; j++) {
      const b = tpl[j];
      meshes++;
      verts += b.geo.attributes.position.count;
      tris += b.geo.attributes.position.count / 3;
      const pa = b.geo.attributes.position.array;
      for (let k = 0; k < pa.length; k++) if (!isFinite(pa[k])) nan++;
      if (b.geo.boundingBox) {
        box.expandByPoint(new T.Vector3(b.geo.boundingBox.min.x, b.geo.boundingBox.min.y, b.geo.boundingBox.min.z));
        box.expandByPoint(new T.Vector3(b.geo.boundingBox.max.x, b.geo.boundingBox.max.y, b.geo.boundingBox.max.z));
      }
    }
    return { meshes: meshes, verts: verts, tris: tris, nan: nan, box: [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z] };
  }

  // ---------------- материалы и текстура свечения ----------------

  let MATS = null;
  function getMats() {
    if (MATS) return MATS;
    MATS = {
      cloth: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0 }),
      coat: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.04 }),
      gloss: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.30, metalness: 0.12 })
    };
    return MATS;
  }

  let BEAM_TEX = null;
  function beamTexture() {
    if (BEAM_TEX !== null) return BEAM_TEX || null;
    try {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 128;
      const g = c.getContext('2d');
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

  let RING_GEO = null;
  function ringGeo() {
    if (!RING_GEO) RING_GEO = new T.PlaneGeometry(2.0, 2.0);
    return RING_GEO;
  }

  // ---------------- описание чекпоинтов ----------------

  const ITEM_DEFS = [
    {
      key: 'doll', name: 'Кукла', acc: 'куклу', build: 'doll', tint: 0xffd08a,
      title: 'Найти куклу в руинах', pick: 'Подобрать куклу',
      takenToast: 'Кукла найдена! Координаты 2-го чекпоинта — на компасе',
      takenFeed: 'Чекпоинт 1/4 пройден · кукла найдена'
    },
    {
      key: 'bear', name: 'Плюшевый медведь', acc: 'плюшевого мишку', build: 'bear', tint: 0xffc27a,
      title: 'Найти плюшевого мишку в руинах', pick: 'Подобрать мишку',
      takenToast: 'Плюшевый мишка найден! Координаты 3-го чекпоинта — на компасе',
      takenFeed: 'Чекпоинт 2/4 пройден · плюшевый мишка найден'
    },
    {
      key: 'ball', name: 'Детский мячик', acc: 'детский мячик', build: 'ball', tint: 0xffd9a0,
      title: 'Найти детский мячик в руинах', pick: 'Подобрать мячик',
      takenToast: 'Детский мячик найден! Координаты 4-го чекпоинта — на компасе',
      takenFeed: 'Чекпоинт 3/4 пройден · мячик найден'
    }
  ];
  const TOTAL = ITEM_DEFS.length + 1; // 3 игрушки + девочка = 4 чекпоинта

  // ---------------- класс маршрута ----------------

  class RouteMission {
    constructor(world, combat, player, scene, child) {
      const CFG = window.CFG;
      const M = CFG.mission || {};
      const R = M.route || {};
      this.world = world;
      this.combat = combat;
      this.player = player;
      this.scene = scene;
      this.child = child || null;
      this.interactDist = R.interactDist !== undefined ? R.interactDist : 2.6;
      this.beaconNear = R.beaconNear !== undefined ? R.beaconNear : 6;
      this.beaconFar = R.beaconFar !== undefined ? R.beaconFar : 24;
      this.minDist = R.minDist !== undefined ? R.minDist : 300;
      this.maxDist = R.maxDist !== undefined ? R.maxDist : 800;

      this.items = [];
      this.stage = 0;            // 0..2 — активная игрушка, 3 — девочка (CP4)
      this.disposed = false;
      this.time = 0;
      this._hudKey = '';
      this._promptKey = '';
      this._qa = [];
      this._beaconMats = [];
      this.pos = new T.Vector3();

      // отдельный поток ГПСЧ — не сдвигает генерацию мира и врагов
      const rng = window.RNG.mulberry32(window.RNG.hashCombine(world.seed, 0x70A7, 0x51));
      const spots = this._plan(rng);
      for (let i = 0; i < ITEM_DEFS.length; i++) {
        this.items.push(this._buildItem(ITEM_DEFS[i], i, spots[i], rng));
      }
      // на сцене — только текущее звено цепочки: CP1 кукла, затем CP2 мишка,
      // CP3 мячик, CP4 девочка (до своего чекпоинта она скрыта)
      this._syncVisibility();
      // пока маршрут не пройден, панель задания и подсказку ведёт RouteMission
      if (this.child) {
        this.child.hudSuppress = true;
        if (this.child.setSuppressed) this.child.setSuppressed(true);
        else if (this.child.root) this.child.root.visible = false;
      }
    }

    // видимость артефактов: только активная игрушка (девочку скрывает/показывает
    // ChildMission.setSuppressed)
    _syncVisibility() {
      const child = this.child;
      const childActive = !!child && child.state === 'active' && !child.hidden;
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        const on = !it.taken && childActive && i === this.stage;
        if (it.root.visible !== on) it.root.visible = on;
        if (!on && it.beacon.group.visible) it.beacon.group.visible = false;
      }
    }

    // ----- размещение артефактов: расстояния minDist..maxDist каждый от каждого -----
    // Девочка (CP4) уже стоит на своём месте (ChildMission); три игрушки
    // ставятся так, чтобы расстояние между ЛЮБЫМИ двумя из четырёх
    // артефактов (кукла, мишка, мячик, девочка) было в [minDist, maxDist] —
    // игрок каждый раз идёт по новой местности. На малой карте 256 м, где
    // такие расстояния не помещаются, диапазон масштабируется под её размер.

    _spotFree(x, z) {
      const W = this.world;
      const half = window.CFG.map.size / 2 - 4;
      if (Math.abs(x) > half || Math.abs(z) > half) return false;
      const y = W.heightAt(x, z);
      if (!isFinite(y)) return false;
      if (W.claims && W.claims.hits(x, z, 1.0, true)) return false;
      const box = { x0: x - 0.55, x1: x + 0.55, z0: z - 0.55, z1: z + 0.55, y0: y + 0.05, y1: y + 1.0 };
      const arr = W.grid.query(box, this._qa);
      let blocked = false;
      for (let i = 0; i < arr.length; i++) {
        if (window.GridLib.overlap(box, arr[i].box)) { blocked = true; break; }
      }
      this._qa.length = 0;
      return !blocked;
    }

    _plan(rng) {
      const CFG = window.CFG;
      const half = CFG.map.size / 2 - 6;
      const S = { x: CFG.spawn.x, z: CFG.spawn.z + 2 };
      const Tp = (this.child && this.child.pos) ? this.child.pos : { x: -S.x, z: -S.z };
      let dmin = this.minDist, dmax = this.maxDist;
      // на карте 256 м четыре точки с попарным расстоянием 300 м не помещаются:
      // сжимаем диапазон пропорционально (≈163..434 м), условие «каждый от каждого» остаётся
      const usable = CFG.map.size - 16;
      if (usable < dmin * 1.5) {
        const k = usable / (dmin * 1.5);
        dmin *= k;
        dmax *= k;
      }
      const spawnClear = Math.min(24, usable * 0.1);
      const self = this;

      // Случайная конфигурация: очередной артефакт ставится на окружности
      // радиуса lo..hi вокруг случайной уже поставленной точки (девочка +
      // предыдущие игрушки) либо равномерно по карте (каждый 4-й проб) и
      // проверяется на расстояние lo..hi до ВСЕХ уже поставленных.
      const sample = function (lo, hi, maxAttempts, triesEach) {
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const placed = [{ x: Tp.x, z: Tp.z }];
          const pts = [];
          let okAll = true;
          for (let k = 0; k < ITEM_DEFS.length && okAll; k++) {
            let found = null;
            for (let t = 0; t < triesEach; t++) {
              let x, z;
              if ((t & 3) === 3) {
                x = -half + rng() * half * 2;
                z = -half + rng() * half * 2;
              } else {
                const a = placed[Math.floor(rng() * placed.length)];
                const ang = rng() * Math.PI * 2;
                const d = lo + rng() * (hi - lo);
                x = a.x + Math.cos(ang) * d;
                z = a.z + Math.sin(ang) * d;
              }
              if (Math.abs(x) > half || Math.abs(z) > half) continue;
              let good = true;
              for (let j = 0; j < placed.length; j++) {
                const dd = Math.hypot(x - placed[j].x, z - placed[j].z);
                if (dd < lo || dd > hi) { good = false; break; }
              }
              if (!good) continue;
              if (Math.hypot(x - S.x, z - S.z) < spawnClear) continue;
              if (!self._spotFree(x, z)) continue;
              found = { x: x, z: z };
              break;
            }
            if (!found) { okAll = false; break; }
            placed.push(found);
            pts.push(found);
          }
          if (okAll) return pts;
        }
        return null;
      };

      // 1) штатный диапазон [minDist, maxDist]; 2-3) ослабление, если на карте тесно
      let spots = sample(dmin, dmax, 24, 420);
      if (!spots) spots = sample(dmin * 0.8, dmax * 1.25, 16, 420);
      if (!spots) spots = sample(dmin * 0.5, dmax * 1.6, 12, 420);
      if (!spots) {
        // крайний случай — свободные точки подальше друг от друга
        spots = [];
        const placed = [{ x: Tp.x, z: Tp.z }];
        for (let k = 0; k < ITEM_DEFS.length; k++) {
          let spot = null;
          for (let t = 0; t < 400; t++) {
            const x = -half + rng() * half * 2;
            const z = -half + rng() * half * 2;
            if (Math.abs(x) > half || Math.abs(z) > half) continue;
            if (Math.hypot(x - S.x, z - S.z) < spawnClear) continue;
            let good = true;
            for (let j = 0; j < placed.length; j++) {
              if (Math.hypot(x - placed[j].x, z - placed[j].z) < 14) { good = false; break; }
            }
            if (!good) continue;
            if (!self._spotFree(x, z)) continue;
            spot = { x: x, z: z };
            break;
          }
          if (!spot) spot = { x: -half + rng() * half * 2, z: -half + rng() * half * 2 };
          placed.push(spot);
          spots.push(spot);
        }
      }
      return spots;
    }

    _buildItem(def, idx, spot, rng) {
      const y = this.world.heightAt(spot.x, spot.z);
      const yaw = rng() * Math.PI * 2;
      const root = new T.Group();
      root.name = 'RouteItem_' + def.key;
      root.position.set(spot.x, y - 0.01, spot.z);
      root.rotation.y = yaw;
      const tpl = getItemTemplate(def.build);
      const mats = getMats();
      for (let i = 0; i < tpl.length; i++) {
        const b = tpl[i];
        const mesh = new T.Mesh(b.geo, mats[b.mat] || mats.cloth);
        mesh.name = 'RouteItem_' + def.key + '_' + b.mat;
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        mesh.userData.sharedGeo = true;
        root.add(mesh);
      }
      const beacon = this._buildBeacon(def.tint);
      root.add(beacon.group);
      this.scene.add(root);
      return {
        def: def, defIndex: idx, key: def.key,
        root: root, beacon: beacon,
        pos: new T.Vector3(spot.x, y, spot.z),
        baseYaw: yaw, taken: false, reveal: 0, phase: rng() * 6.28, dist: 0
      };
    }

    _buildBeacon(tint) {
      const g = new T.Group();
      g.name = 'RouteBeacon';
      g.visible = false;
      const glowTex = window.Mat.get().glow;
      const beamMat = new T.SpriteMaterial({
        map: beamTexture() || glowTex, color: tint, transparent: true, opacity: 0.0,
        blending: T.AdditiveBlending, depthWrite: false, fog: false
      });
      const beam = new T.Sprite(beamMat);
      beam.scale.set(1.25, 2.3, 1);
      beam.position.y = 0.8;
      beam.renderOrder = 3;
      g.add(beam);
      const ringMat = new T.MeshBasicMaterial({
        map: glowTex, color: tint, transparent: true, opacity: 0.0,
        blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false
      });
      const ring = new T.Mesh(ringGeo(), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      ring.renderOrder = 3;
      g.add(ring);
      const haloMat = new T.SpriteMaterial({
        map: glowTex, color: tint, transparent: true, opacity: 0.0,
        blending: T.AdditiveBlending, depthWrite: false, fog: false
      });
      const halo = new T.Sprite(haloMat);
      halo.scale.set(1.15, 1.15, 1);
      halo.position.y = 0.4;
      halo.renderOrder = 4;
      g.add(halo);
      this._beaconMats.push(beamMat, ringMat, haloMat);
      return { group: g, beam: beam, beamMat: beamMat, ring: ring, ringMat: ringMat, halo: halo, haloMat: haloMat };
    }

    // ----- взаимодействие (E) -----

    tryInteract() {
      if (this.disposed) return false;
      const P = this.player, child = this.child;
      if (!P || !P.alive) return false;
      // CP4 — девочка: взаимодействие ведёт ChildMission (только после игрушек)
      if (this.stage >= this.items.length) return child ? child.tryInteract() : false;
      if (!child || child.state !== 'active' || child.hidden) return false;
      const it = this.items[this.stage];
      if (!it || it.taken) return false;
      const dx = P.pos.x - it.pos.x, dz = P.pos.z - it.pos.z;
      const dy = P.pos.y - it.pos.y;
      const lim = this.interactDist + 0.35;
      if (dx * dx + dz * dz <= lim * lim && Math.abs(dy) <= 2.6) {
        this._take(it);
        return true;
      }
      // подсказка, если игрок наткнулся на игрушку будущего чекпоинта
      for (let i = this.stage + 1; i < this.items.length; i++) {
        const o = this.items[i];
        if (o.taken) continue;
        const ox = P.pos.x - o.pos.x, oz = P.pos.z - o.pos.z;
        if (ox * ox + oz * oz <= lim * lim && Math.abs(P.pos.y - o.pos.y) <= 2.6) {
          if (window.HUD) {
            window.HUD.toast('Чекпоинт ' + (i + 1) + '/4 — сначала найдите ' +
              this.items[this.stage].def.acc + ' (чекпоинт ' + (this.stage + 1) + '/4)');
          }
          return true;
        }
      }
      return false;
    }

    _take(it) {
      if (it.taken) return;
      it.taken = true;
      it.root.visible = false;
      it.beacon.group.visible = false;
      const idx = this.stage;
      this.stage = Math.min(this.items.length, this.stage + 1);
      if (this.combat && this.combat.burst) {
        this.combat.burst(new T.Vector3(it.pos.x, it.pos.y + 0.45, it.pos.z),
          { x: 0, y: 0.8, z: 0 }, 0xffd684, 2.2, 0.065);
      }
      if (window.AudioSys && window.AudioSys.pickup) window.AudioSys.pickup();
      if (window.HUD) {
        window.HUD.toast(it.def.takenToast);
        window.HUD.killFeed(it.def.takenFeed);
        window.HUD.prompt(null);
      }
      this._hudKey = '';
      this._promptKey = '';
      // на сцене появляется следующее звено цепочки (или девочка на CP4)
      this._syncVisibility();
      if (this.stage >= this.items.length && this.child) {
        // CP4: девочка — панель задания и подсказку снова ведёт ChildMission
        this.child.hudSuppress = false;
        if (this.child.setSuppressed) this.child.setSuppressed(false);
        else if (this.child.root && !this.child.hidden) this.child.root.visible = true;
        this.child.missionTime = this.time; // таймер миссии идёт с учётом маршрута
        this.child._hudKey = '';
        this.child._promptKey = '';
      }
      return idx;
    }

    // ----- компас: координаты текущего чекпоинта -----

    compassTarget() {
      const child = this.child, P = this.player;
      if (this.disposed || !child || child.state !== 'active' || child.hidden) return null;
      if (this.stage < this.items.length) {
        const it = this.items[this.stage];
        if (!it || it.taken) return null;
        const d = Math.hypot(P.pos.x - it.pos.x, P.pos.z - it.pos.z);
        return {
          x: it.pos.x, z: it.pos.z, stage: this.stage, dist: d,
          near: d <= this.interactDist + 0.05 && Math.abs(P.pos.y - it.pos.y) <= 2.6
        };
      }
      const d = Math.hypot(P.pos.x - child.pos.x, P.pos.z - child.pos.z);
      return { x: child.pos.x, z: child.pos.z, stage: this.items.length, dist: d, near: d <= child.interactDist + 0.05 };
    }

    progress() {
      return { stage: this.stage, total: TOTAL, taken: Math.min(this.stage, this.items.length), done: this.stage >= this.items.length };
    }

    // ----- покадровое обновление -----

    update(dt, active) {
      if (this.disposed) return;
      this.time += dt;
      const t = this.time;
      const P = this.player;
      const child = this.child;
      const childActive = !!child && child.state === 'active' && !child.hidden;
      const st = this.stage;
      const H = window.HUD;

      // игрушки: на сцене только активная (текущее звено цепочки),
      // у неё маяк; мячик медленно вращается
      this._syncVisibility();
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.taken) continue;
        const activeItem = childActive && i === st;
        if (!activeItem) continue;
        if (it.key === 'ball') it.root.rotation.y = it.baseYaw + t * 0.25;
        const dx = P.pos.x - it.pos.x, dz = P.pos.z - it.pos.z;
        const dist = Math.hypot(dx, dz);
        it.dist = dist;
        it.reveal = Math.min(1, it.reveal + dt / 0.9);
        const rv = it.reveal * it.reveal * (3 - 2 * it.reveal);
        let dv = (this.beaconFar - dist) / Math.max(0.001, this.beaconFar - this.beaconNear);
        dv = dv <= 0 ? 0 : (dv >= 1 ? 1 : dv * dv * (3 - 2 * dv));
        const pulse = 0.84 + 0.16 * Math.sin(t * 2.1 + it.phase);
        const s = rv * dv * pulse;
        const op = s > 0.001 ? s : 0;
        const B = it.beacon;
        B.group.visible = op > 0;
        B.beamMat.opacity = 0.22 * op;
        B.ringMat.opacity = 0.24 * op;
        B.haloMat.opacity = 0.20 * op;
        B.beam.position.y = 0.8 + Math.sin(t * 1.4 + it.phase) * 0.05;
        const bs = 1 + Math.sin(t * 2.1 + it.phase) * 0.06;
        B.beam.scale.set(1.25 * bs, 2.3 * bs, 1);
        B.halo.position.y = 0.4 + Math.sin(t * 2.3 + it.phase) * 0.04;
        const hs = 1.15 + Math.sin(t * 2.1 + it.phase) * 0.09;
        B.halo.scale.set(hs, hs, 1);
        const gs = 1 + Math.sin(t * 1.8 + it.phase) * 0.07;
        B.ring.scale.set(gs, gs, 1);
      }

      // ----- HUD задания и подсказка (пока идём по игрушкам) -----
      if (!H) return;
      if (!childActive) {
        // миссия завершена (девочка спасена/ранена) — HUD ведёт ChildMission
        this._hudKey = '';
        if (this._promptKey) { this._promptKey = ''; H.prompt(null); }
        return;
      }
      if (st >= this.items.length) {
        // CP4 — девочка: панель задания и подсказку ведёт ChildMission
        this._hudKey = '';
        if (this._promptKey) { this._promptKey = ''; H.prompt(null); }
        return;
      }
      if (!active) {
        this._hudKey = '';
        if (this._promptKey) { this._promptKey = ''; H.prompt(null); }
        return;
      }
      const it = this.items[st];
      const dist = Math.hypot(P.pos.x - it.pos.x, P.pos.z - it.pos.z);
      const near = dist <= this.interactDist && Math.abs(P.pos.y - it.pos.y) <= 2.6 && P.alive;
      const key = (near ? 'near|' : 'far|') + st + '|' + Math.round(dist);
      if (key !== this._hudKey) {
        this._hudKey = key;
        if (near) H.missionSet('near', it.def.pick, 'нажмите E');
        else H.missionSet('active', it.def.title, 'чекпоинт ' + (st + 1) + '/4 · до цели ' + Math.round(dist) + ' м');
      }
      const pk = near ? ('p' + st) : '';
      if (pk !== this._promptKey) {
        this._promptKey = pk;
        H.prompt(pk ? it.def.pick : null);
      }
    }

    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      if (this.child) {
        this.child.hudSuppress = false;
        if (this.child.setSuppressed) this.child.setSuppressed(false);
        else if (this.child.root && !this.child.hidden) this.child.root.visible = true;
      }
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (it.root.parent) it.root.parent.remove(it.root);
      }
      for (let i = 0; i < this._beaconMats.length; i++) this._beaconMats[i].dispose();
      this._beaconMats.length = 0;
      this.items.length = 0;
      this.child = null;
    }
  }

  RouteMission.itemStats = itemStats;
  RouteMission.itemKinds = ['doll', 'bear', 'ball'];
  RouteMission.palette = PAL;
  return RouteMission;
})();
