// ============================================================
//  Кварталы и руины зданий. Сетка кварталов/дорог параметрична.
//  Здание — полноценная коробка с настоящими проёмами (окна,
//  двери, витрины), плитами перекрытий с отверстиями под лестницы,
//  лестничными маршами (1–3 этажа + чердак с двускатной крышей),
//  цоколем, перемычками/подоконниками, графити на глухих стенах.
//  Рельеф разрушений — профиль высоты вдоль каждой стены
//  (профиль = набор опорных точек + шум), поэтому руины выглядят
//  как обрушенные участки стен, а не случайные дыры.
//
//  Геометрия копится в BoxSink: чанки по 128+ м, внутри — буферы
//  по материалам (метрические UV: u = мир.координата / тайл).
//  На выходе — несколько мешей на чанк/материал (draw calls малы),
//  у каждого твёрдого объёма — AABB-коллайдер; плиты/лестницы/
//  цоколь помечаются noCover (не считаются укрытиями для врагов).
// ============================================================
window.City = (function () {

  // Грани бокса: [nx,ny,nz, c0,c1,c2,c3 (биты x,y,z), uAxis, vAxis]
  // Порядок вершин каждой грани — против часовой стрелки снаружи.
  var FACES = [
    [1, 0, 0, [1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1], 2, 1],
    [-1, 0, 0, [0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], 2, 1],
    [0, 0, 1, [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], 0, 1],
    [0, 0, -1, [1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0], 0, 1],
    [0, 1, 0, [0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0], 0, 2],
    [0, -1, 0, [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], 0, 2]
  ];

  function computeN(a, b, c) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    var l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }

  // ---------------- BoxSink: накопитель статической геометрии ----------------
  function Sink(T, tiles, chunkSize) {
    this.T = T;
    this.tiles = tiles;
    this.cs = chunkSize;
    this.chunks = new Map();
    this.boxCount = 0;
  }
  Sink.prototype._buf = function (x, z, matKey) {
    var key = Math.floor(x / this.cs) + ',' + Math.floor(z / this.cs);
    var ch = this.chunks.get(key);
    if (!ch) { ch = {}; this.chunks.set(key, ch); }
    var b = ch[matKey];
    if (!b) { b = { pos: [], nor: [], uv: [], idx: [], vc: 0 }; ch[matKey] = b; }
    return b;
  };
  Sink.prototype.box = function (matKey, x0, y0, z0, x1, y1, z1) {
    if (x1 - x0 < 0.01 || y1 - y0 < 0.01 || z1 - z0 < 0.01) return;
    var inv = 1 / (this.tiles[matKey] || 2);
    var b = this._buf((x0 + x1) * 0.5, (z0 + z1) * 0.5, matKey);
    var P = b.pos, N = b.nor, U = b.uv, I = b.idx;
    for (var f = 0; f < 6; f++) {
      var F = FACES[f];
      var v = b.vc;
      var nx = F[0], ny = F[1], nz = F[2];
      var ua = F[7], va = F[8];
      for (var q = 0; q < 4; q++) {
        var c = F[3 + q];
        var px = c[0] ? x1 : x0, py = c[1] ? y1 : y0, pz = c[2] ? z1 : z0;
        P.push(px, py, pz);
        N.push(nx, ny, nz);
        var cu = ua === 0 ? px : (ua === 1 ? py : pz);
        var cv = va === 0 ? px : (va === 1 ? py : pz);
        U.push(cu * inv, cv * inv);
      }
      I.push(v, v + 1, v + 2, v, v + 2, v + 3);
      b.vc = v + 4;
    }
    this.boxCount++;
  };
  // Произвольный четырёхугольник (скаты крыши и пр.). p = [A,B,C,D], uv в метрах.
  Sink.prototype.quad = function (matKey, p, uv) {
    var inv = 1 / (this.tiles[matKey] || 2);
    var cx = (p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4;
    var cz = (p[0][2] + p[1][2] + p[2][2] + p[3][2]) / 4;
    var b = this._buf(cx, cz, matKey);
    var n = computeN(p[0], p[1], p[2]);
    if (n[1] < 0 && matKey === 'roof') n = [-n[0], -n[1], -n[2]];
    var v = b.vc;
    for (var i = 0; i < 4; i++) {
      b.pos.push(p[i][0], p[i][1], p[i][2]);
      b.nor.push(n[0], n[1], n[2]);
      b.uv.push(uv[i][0] * inv, uv[i][1] * inv);
    }
    b.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    b.vc = v + 4;
  };
  // Призма из выпуклого 2D-полигона poly=[[a,y],...] (CCW в координатах
  // «вдоль стены, вверх»), выдавленная на толщину thick вдоль оси axis
  // ('z' — стена тянется по Z при x=line; 'x' — по X при z=line).
  Sink.prototype.prism = function (matKey, axis, line, thick, poly) {
    if (!poly || poly.length < 3) return;
    var inv = 1 / (this.tiles[matKey] || 2);
    var aSum = 0, i;
    for (i = 0; i < poly.length; i++) aSum += poly[i][0];
    var ac = aSum / poly.length;
    var b = this._buf(axis === 'z' ? line : ac, axis === 'z' ? ac : line, matKey);
    var lo = line - thick / 2, hi = line + thick / 2;
    function W(a, y, off) { return axis === 'z' ? [off, y, a] : [a, y, off]; }
    var frontRev = axis === 'z';
    this._fan(b, poly, hi, W, frontRev, inv);
    this._fan(b, poly, lo, W, !frontRev, inv);
    for (i = 0; i < poly.length; i++) {
      var e0 = poly[i], e1 = poly[(i + 1) % poly.length];
      var da = e1[0] - e0[0], dy = e1[1] - e0[1];
      if (Math.abs(da) < 1e-6 && Math.abs(dy) < 1e-6) continue;
      // внешняя нормаль CCW-полигона в 2D: (dy, -da)
      var nx, ny, nz;
      if (axis === 'z') { nx = 0; ny = -da; nz = dy; }
      else { nx = dy; ny = -da; nz = 0; }
      var nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      var B0 = W(e0[0], e0[1], lo), B1 = W(e1[0], e1[1], lo);
      var F0 = W(e0[0], e0[1], hi), F1 = W(e1[0], e1[1], hi);
      var quad = axis === 'z' ? [B0, F0, F1, B1] : [F0, B0, B1, F1];
      var u0 = e0[0] * inv, u1 = e1[0] * inv, tv = thick * inv;
      var uvs = axis === 'z'
        ? [[u0, 0], [u0, tv], [u1, tv], [u1, 0]]
        : [[u0, tv], [u0, 0], [u1, 0], [u1, tv]];
      var v = b.vc;
      for (var k = 0; k < 4; k++) {
        b.pos.push(quad[k][0], quad[k][1], quad[k][2]);
        b.nor.push(nx, ny, nz);
        b.uv.push(uvs[k][0], uvs[k][1]);
      }
      b.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      b.vc = v + 4;
    }
  };
  Sink.prototype._fan = function (b, poly, off, W, rev, inv) {
    var n = poly.length;
    var order = [];
    for (var i = 0; i < n; i++) order.push(i);
    if (rev) order.reverse();
    var p0 = W(poly[order[0]][0], poly[order[0]][1], off);
    var p1 = W(poly[order[1]][0], poly[order[1]][1], off);
    var p2 = W(poly[order[2]][0], poly[order[2]][1], off);
    var nrm = computeN(p0, p1, p2);
    var v0 = b.vc;
    for (var k = 0; k < n; k++) {
      var p = poly[order[k]];
      var wa = W(p[0], p[1], off);
      b.pos.push(wa[0], wa[1], wa[2]);
      b.nor.push(nrm[0], nrm[1], nrm[2]);
      b.uv.push(p[0] * inv, p[1] * inv);
    }
    for (var t = 1; t < n - 1; t++) b.idx.push(v0, v0 + t, v0 + t + 1);
    b.vc = v0 + n;
  };
  Sink.prototype.flush = function (grp, materials, name) {
    var T = this.T, count = 0;
    this.chunks.forEach(function (ch, key) {
      for (var matKey in ch) {
        var b = ch[matKey];
        if (!b.idx.length) continue;
        var g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(b.nor, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
        g.setIndex(b.idx);
        g.computeBoundingSphere();
        var m = new T.Mesh(g, materials[matKey]);
        m.castShadow = true;
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        m.name = name + '_' + matKey + '_' + key;
        grp.add(m);
        count++;
      }
    });
    return count;
  };

  // Отсечение выпуклого полигона [[a,y],...] горизонтальной прямой y <= yMax
  function clipTop(poly, yMax) {
    var out = [];
    for (var i = 0; i < poly.length; i++) {
      var A = poly[i], B = poly[(i + 1) % poly.length];
      var ain = A[1] <= yMax, bin = B[1] <= yMax;
      if (ain) out.push(A);
      if (ain !== bin) {
        var t = (yMax - A[1]) / (B[1] - A[1]);
        out.push([A[0] + (B[0] - A[0]) * t, yMax]);
      }
    }
    return out;
  }

  // Отсечение выпуклого полигона [[a,y],...] горизонтальной прямой y >= yMin
  function clipBottom(poly, yMin) {
    var out = [];
    for (var i = 0; i < poly.length; i++) {
      var A = poly[i], B = poly[(i + 1) % poly.length];
      var ain = A[1] >= yMin, bin = B[1] >= yMin;
      if (ain) out.push(A);
      if (ain !== bin) {
        var t = (yMin - A[1]) / (B[1] - A[1]);
        out.push([A[0] + (B[0] - A[0]) * t, yMin]);
      }
    }
    return out;
  }

  async function build(ctx, prog) {
    var T = ctx.T, CFG = ctx.CFG, noise = ctx.noise, grp = ctx.props;
    var claims = ctx.claims, addCollider = ctx.addCollider, heightAt = ctx.heightAt;
    var LAYERS = window.GridLib.LAYERS;
    var RNG = window.RNG;
    var MATS = window.Mat.get();
    var tiles = MATS.tiles;
    var seed = ctx.seed;
    var cell = CFG.map.blockSize + CFG.map.roadWidth;
    var roadW = CFG.map.roadWidth;
    var half = CFG.map.size / 2;
    var buildings = [], mounds = [], lots = [];
    var SPAWN = CFG.spawn;

    // параметры конструкций
    var t = CFG.city.wallThickness;
    var tA = t * 0.9;
    var ts = 0.26;                                 // толщина плит перекрытий
    var fh = CFG.city.floorHeight || 3.0;          // высота этажа
    var atticChance = CFG.city.atticChance === undefined ? 0.62 : CFG.city.atticChance;
    var N_STEPS = 15, RISE = 0.2, TREAD = 0.3;
    var RUN = N_STEPS * TREAD;                      // 4.5 м
    // отверстие в плите над маршем начинается почти от первой ступени: игрок
    // «подтягивается» на ступень впереди центра (радиус+0.1), поэтому голова
    // (1.78) достаёт низ плиты (fh - ts) уже на 4-й ступени, когда центр ещё
    // не дошёл до отверстия — при большем отступе голова бьётся о плиту
    var STAIR_W = 1.15, HEAD_LEAD = 0.25;
    var HK = 2.05, ROOF_SLOPE = 0.62;               // стенка чердака и уклон ската
    var EAVE_OVER = 0.28;                            // свес крыши за внешнюю грань стены
    var GABLE_DROP = 0.07;                           // фронтон чуть ниже ската (крыша лежит на нём, без совпадающих плоскостей)
    var SLAB_PRO = t / 2 + 0.05;                     // плита выступает на 5 см за внешнюю грань стены
    var WALL_TRIM = 0.03;                            // верх стен утоплен в плиту (нет z-fighting с полом)

    var SINK = new Sink(T, tiles, Math.max(128, CFG.map.size / 8));
    var graffitiPlanes = [];
    for (var gv = 0; gv < MATS.graffiti.length; gv++) graffitiPlanes.push([]);
    var GRAF_W = 2.6, GRAF_H = 1.3;

    function moundAt(mx, mz, sx, sz, sy, my) {
      mounds.push({ x: mx, z: mz, y: my, sx: sx, sz: sz, sy: sy });
    }
    function addGraffiti(wl, aMid, yMid, pw, ph, line, thick) {
      var variant = (rrGraf() * graffitiPlanes.length) | 0;
      var off = wl.out * (thick / 2 + 0.03);
      var gx, gz, ry;
      if (wl.ax === 'x') { gx = aMid; gz = line + off; ry = wl.out > 0 ? 0 : Math.PI; }
      else { gx = line + off; gz = aMid; ry = wl.out > 0 ? Math.PI / 2 : -Math.PI / 2; }
      graffitiPlanes[variant].push({ x: gx, y: yMid, z: gz, ry: ry, sx: pw / GRAF_W, sy: ph / GRAF_H });
    }
    // отдельный детерминированный ГПСЧ для графити (не сбивает порядок rr())
    var rGraf = RNG.mulberry32(RNG.hashCombine(seed, 0x67A1));
    function rrGraf() { return rGraf(); }

    // Профиль высоты стены вдоль координаты a: доля выжившей высоты 0..1.
    // Несколько опорных точек + плавная интерполяция; при малом уроне стена целая.
    function wallProfile(rr, dmg) {
      var m = 3 + (rr() * 3 | 0);
      var ctrl = [];
      for (var i = 0; i < m; i++) ctrl.push(rr());
      return function (u) {
        var tt = Math.max(0, Math.min(0.9999, u)) * (m - 1);
        var i0 = Math.floor(tt), fr = tt - i0;
        fr = fr * fr * (3 - 2 * fr);
        var v = ctrl[i0] * (1 - fr) + ctrl[Math.min(m - 1, i0 + 1)] * fr;
        // урон срезает стену по высоте; участки с frac ≥ 0.84 остаются во весь рост —
        // именно они несут плиты, чердак и крышу
        var frac = 1 - dmg * (0.04 + 0.42 * v);
        if (frac >= 0.84) return 1;
        return Math.max(0.03, frac);
      };
    }

    function pickWallMat(rr) {
      var q = rr();
      if (q < 0.28) return 'brickRed';
      if (q < 0.42) return 'brickWhite';
      if (q < 0.58) return 'plasterOchre';
      if (q < 0.72) return 'plasterGrey';
      if (q < 0.82) return 'plasterGreen';
      if (q < 0.92) return 'stone';
      return 'concrete';
    }

    // ---------------- одно здание ----------------
    function makeBuilding(px, pz, w, d, nStoreys, dmg, rr) {
      var hw = w / 2, hd = d / 2;
      // выборки рельефа: центр + 4 угла
      var hMin = Infinity, hMax = -Infinity;
      var smp = [[px, pz], [px - hw, pz - hd], [px + hw, pz - hd], [px - hw, pz + hd], [px + hw, pz + hd]];
      for (var pi = 0; pi < smp.length; pi++) {
        var hh = heightAt(smp[pi][0], smp[pi][1]);
        if (hh < hMin) hMin = hh;
        if (hh > hMax) hMax = hh;
      }
      var Y0 = hMax + 0.14;          // уровень пола 1 этажа
      var yBase = hMin - 0.35;       // подошва цоколя
      var hasAttic = RNG.chance(rr, atticChance * (1 - dmg * 0.5));
      var nLevels = nStoreys + (hasAttic ? 1 : 0);
      var Htot = nStoreys * fh;
      var wallMat = pickWallMat(rr);
      var roofQuads = 0;             // уложенные сегменты скатов (0 — крыши нет)
      var rb = RNG.rngAt(seed, px, pz, 'wallBreach');
      var breachMax = nStoreys >= 3 ? 6 : 4;
      var breachCount = 0;
      var breachList = [];
      var rsl = RNG.rngAt(seed, px, pz, 'atticSlits');
      var atticSlitCount = 0;
      var atticSlitList = [];

      // стены: 0: -Z, 1: +Z (ax 'x'), 2: -X, 3: +X (ax 'z')
      // по всей внешней ширине (включая углы t×t), чтобы на углах не было щелей
      var profs = [wallProfile(rr, dmg), wallProfile(rr, dmg), wallProfile(rr, dmg), wallProfile(rr, dmg)];
      var walls = [
        { ax: 'x', line: pz - hd, out: -1, a0: px - hw - t / 2, L: w + t, prof: profs[0] },
        { ax: 'x', line: pz + hd, out: 1, a0: px - hw - t / 2, L: w + t, prof: profs[1] },
        { ax: 'z', line: px - hw, out: -1, a0: pz - hd - t / 2, L: d + t, prof: profs[2] },
        { ax: 'z', line: px + hw, out: 1, a0: pz - hd - t / 2, L: d + t, prof: profs[3] }
      ];

      // бокс вдоль стены wl на линии line (по умолчанию совпадает с осью стены)
      function wBox(wl, matKey, aMin, aMax, yLo, yHi, thick, line, extra) {
        if (yHi - yLo < 0.02 || aMax - aMin < 0.02) return null;
        var box;
        if (wl.ax === 'x') box = { x0: aMin, y0: yLo, z0: line - thick / 2, x1: aMax, y1: yHi, z1: line + thick / 2 };
        else box = { x0: line - thick / 2, y0: yLo, z0: aMin, x1: line + thick / 2, y1: yHi, z1: aMax };
        SINK.box(matKey, box.x0, box.y0, box.z0, box.x1, box.y1, box.z1);
        if (extra !== false) addCollider(box, LAYERS.BUILDING, extra || null);
        return box;
      }
      function wallSolid(wl, matKey, aMin, aMax, yLo, yHi, thick, extra) {
        return wBox(wl, matKey, aMin, aMax, yLo, yHi, thick, wl.line, extra);
      }
      function wallMound(wl, a, alongLen, across, sy) {
        // груда обломков снаружи стены: купол примыкает к стене, внутрь не заходит
        var off = wl.out * (across * 0.72 + 0.2);
        if (wl.ax === 'x') moundAt(a, wl.line + off, alongLen, across, sy, heightAt(a, wl.line + off));
        else moundAt(wl.line + off, a, across, alongLen, sy, heightAt(wl.line + off, a));
      }
      function addBreachTooth(wl, matKey, poly) {
        SINK.prism(matKey, wl.ax, wl.line, t, poly);
        var aMin = poly[0][0], aMax = poly[0][0], yMin = poly[0][1], yMax = poly[0][1];
        for (var i = 1; i < poly.length; i++) {
          if (poly[i][0] < aMin) aMin = poly[i][0];
          if (poly[i][0] > aMax) aMax = poly[i][0];
          if (poly[i][1] < yMin) yMin = poly[i][1];
          if (poly[i][1] > yMax) yMax = poly[i][1];
        }
        var box = wl.ax === 'x'
          ? { x0: aMin, y0: yMin, z0: wl.line - t / 2, x1: aMax, y1: yMax, z1: wl.line + t / 2 }
          : { x0: wl.line - t / 2, y0: yMin, z0: aMin, x1: wl.line + t / 2, y1: yMax, z1: aMax };
        addCollider(box, LAYERS.BUILDING, { noCover: true });
      }
      function buildBreach(wl, matKey, bfl, topB, yFl, wj, flr) {
        var x0 = bfl.oL, x1 = bfl.oR, bw = x1 - x0;
        var yLo = yFl + RNG.range(rb, 0.58, 0.86);
        var yHi = Math.min(yFl + RNG.range(rb, 2.30, 2.54), topB - 0.20);
        if (bw < 0.9 || yHi - yLo < 1.15) return false;
        wallSolid(wl, matKey, x0, x1, yFl, yLo, t, null);
        wallSolid(wl, matKey, x0, x1, yHi, topB, t, null);

        var minSide = yLo + 0.58, maxSide = yHi - 0.58, spanS = maxSide - minSide;
        if (spanS > 0) {
          for (var side = 0; side < 2; side++) {
            var sc = (spanS > 0.52 && rb() < 0.7) ? 2 : 1;
            for (var sk = 0; sk < sc; sk++) {
              var syc, shh;
              if (sc === 2) {
                shh = RNG.range(rb, 0.07, 0.11);
                syc = sk === 0
                  ? minSide + spanS * RNG.range(rb, 0.05, 0.20)
                  : maxSide - spanS * RNG.range(rb, 0.05, 0.20);
              } else {
                shh = RNG.range(rb, 0.10, 0.19);
                syc = RNG.range(rb, minSide, maxSide);
              }
              var sya = Math.max(yLo + 0.04, syc - shh), syb = Math.min(yHi - 0.04, syc + shh);
              if (syb - sya < 0.10) continue;
              var sdep = RNG.range(rb, 0.10, Math.min(0.36, bw * 0.24));
              var sapy = Math.min(syb - 0.03, Math.max(sya + 0.03, (sya + syb) * 0.5 + RNG.range(rb, -0.07, 0.07)));
              if (side === 0) addBreachTooth(wl, matKey, [[x0, sya], [x0 + sdep, sapy], [x0, syb]]);
              else addBreachTooth(wl, matKey, [[x1, sya], [x1 - sdep, sapy], [x1, syb]]);
            }
          }
        }

        var bc = 1 + (rb() < 0.55 ? 1 : 0);
        for (var btk = 0; btk < bc; btk++) {
          var bsl = bw / bc, bs0 = x0 + bsl * btk;
          var btw = bsl * RNG.range(rb, 0.46, 0.76);
          var btc = bs0 + bsl * RNG.range(rb, 0.25, 0.75) + RNG.range(rb, -bsl * 0.08, bsl * 0.08);
          btc = Math.min(bs0 + bsl - btw / 2 - 0.04, Math.max(bs0 + btw / 2 + 0.04, btc));
          var bxa = btc - btw / 2, bxb = btc + btw / 2;
          var bdep = RNG.range(rb, 0.12, 0.34);
          var bax = Math.min(bxb - 0.04, Math.max(bxa + 0.04, btc + RNG.range(rb, -btw * 0.22, btw * 0.22)));
          addBreachTooth(wl, matKey, [[bxa, yLo], [bxb, yLo], [bax, yLo + bdep]]);
        }

        var tc = 1 + (rb() < 0.55 ? 1 : 0);
        for (var ttk = 0; ttk < tc; ttk++) {
          var tsl = bw / tc, ts0 = x0 + tsl * ttk;
          var ttw = tsl * RNG.range(rb, 0.42, 0.74);
          var ttc = ts0 + tsl * RNG.range(rb, 0.25, 0.75) + RNG.range(rb, -tsl * 0.08, tsl * 0.08);
          ttc = Math.min(ts0 + tsl - ttw / 2 - 0.04, Math.max(ts0 + ttw / 2 + 0.04, ttc));
          var txa = ttc - ttw / 2, txb = ttc + ttw / 2;
          var tdep = RNG.range(rb, 0.14, 0.38);
          var tax = Math.min(txb - 0.04, Math.max(txa + 0.04, ttc + RNG.range(rb, -ttw * 0.22, ttw * 0.22)));
          addBreachTooth(wl, matKey, [[txa, yHi], [tax, yHi - tdep], [txb, yHi]]);
        }

        var am = (x0 + x1) / 2;
        breachList.push({
          wall: wj, floor: flr, ax: wl.ax, out: wl.out,
          x: wl.ax === 'x' ? am : wl.line,
          z: wl.ax === 'x' ? wl.line : am,
          y0: yLo, y1: yHi, y: (yLo + yHi) / 2,
          a0: x0, a1: x1
        });
        return true;
      }
      function atticSlitDims(topCap) {
        var top = RNG.range(rsl, 1.80, Math.min(1.86, topCap));
        var lo = Math.min(RNG.range(rsl, 1.24, 1.34), top - 0.48);
        return { y0: lo, y1: top };
      }
      function addSlitTooth(wl, matKey, line, thick, poly) {
        SINK.prism(matKey, wl.ax, line, thick, poly);
        var aMin = poly[0][0], aMax = poly[0][0], yMin = poly[0][1], yMax = poly[0][1];
        for (var i = 1; i < poly.length; i++) {
          if (poly[i][0] < aMin) aMin = poly[i][0];
          if (poly[i][0] > aMax) aMax = poly[i][0];
          if (poly[i][1] < yMin) yMin = poly[i][1];
          if (poly[i][1] > yMax) yMax = poly[i][1];
        }
        var box = wl.ax === 'x'
          ? { x0: aMin, y0: yMin, z0: line - thick / 2, x1: aMax, y1: yMax, z1: line + thick / 2 }
          : { x0: line - thick / 2, y0: yMin, z0: aMin, x1: line + thick / 2, y1: yMax, z1: aMax };
        addCollider(box, LAYERS.BUILDING, { noCover: true });
      }
      function atticSlitTeeth(wl, matKey, line, thick, a0, a1, yLo, yHi) {
        var w = a1 - a0, h = yHi - yLo;
        if (w < 0.56 || h < 0.42) return;
        var cnt = h >= 0.54 && rsl() < 0.55 ? 2 : 1;
        for (var side = 0; side < 2; side++) {
          for (var k = 0; k < cnt; k++) {
            var th = RNG.range(rsl, 0.055, 0.085);
            var yc = cnt === 1
              ? yLo + h * RNG.range(rsl, 0.38, 0.62)
              : yLo + h * (k === 0 ? RNG.range(rsl, 0.20, 0.34) : RNG.range(rsl, 0.66, 0.80));
            var ya = Math.max(yLo + 0.035, yc - th), yb = Math.min(yHi - 0.035, yc + th);
            if (yb - ya < 0.075) continue;
            var dep = RNG.range(rsl, 0.06, Math.min(0.115, w * 0.15));
            var ym = (ya + yb) * 0.5;
            if (side === 0) addSlitTooth(wl, matKey, line, thick, [[a0, ya], [a0 + dep, ym], [a0, yb]]);
            else addSlitTooth(wl, matKey, line, thick, [[a1, ya], [a1, yb], [a1 - dep, ym]]);
          }
        }
      }
      function registerAtticSlit(wl, wallIdx, kind, line, a0, a1, y0, y1) {
        var am = (a0 + a1) * 0.5;
        atticSlitCount++;
        atticSlitList.push({
          wall: wallIdx, kind: kind, ax: wl.ax, out: wl.out,
          x: wl.ax === 'x' ? am : line,
          z: wl.ax === 'x' ? line : am,
          y0: y0, y1: y1, y: (y0 + y1) * 0.5, a0: a0, a1: a1
        });
      }

      // ----- разметка стен: простенки и пролёты с проёмами (геометрия — по этажам ниже) -----
      var doorWall = (rr() * 4) | 0;
      var layout = [];
      for (var wi = 0; wi < 4; wi++) {
        var wl = walls[wi];
        var L = wl.L, a0 = wl.a0;
        var n = Math.max(2, Math.round(L / 2.9));
        var module = L / n;
        var winW = module * 0.52;
        var pierW = module - winW;
        var doorBay = doorWall === wi ? Math.min(n - 1, (rr() * n) | 0) : -1;
        var piers = [], bays = [];

        // простенки (n+1): крайние — половинной ширины
        for (var p = 0; p <= n; p++) {
          var isEdge = (p === 0 || p === n);
          var pw = isEdge ? pierW / 2 : pierW;
          var pa = isEdge ? (p === 0 ? a0 + pw / 2 : a0 + L - pw / 2) : a0 + p * module;
          var pc = Y0 + Math.min(1, wl.prof((pa - a0) / L) * (0.97 + rr() * 0.06)) * Htot;
          var skipPier = pc < Y0 + 0.45;
          if (skipPier) {
            if (rr() < 0.7) {
              wallMound(wl, pa, pw + module * 0.45, RNG.range(rr, 1.2, 2.0), RNG.range(rr, 0.5, 1.15));
            }
          }
          piers.push({ a0: pa - pw / 2, a1: pa + pw / 2, pc: pc, skip: skipPier });
        }

        // ячейки (пролёты) между простенками
        for (var b = 0; b < n; b++) {
          var bayA0 = a0 + b * module, bayMid = bayA0 + module / 2;
          var oL = bayMid - winW / 2, oR = bayMid + winW / 2;
          var bayCut = Y0 + wl.prof((bayMid - a0) / L) * Htot;
          var floors = [];
          for (var f = 0; f < nStoreys; f++) {
            var yF = Y0 + f * fh;
            if (bayCut <= yF + 0.02) { floors.push(null); continue; }
            var kind;
            if (f === 0) {
              if (doorBay === b) kind = 'door';
              else {
                var q = rr();
                kind = q < 0.2 ? 'shop' : (q < 0.34 ? 'door' : (q < 0.48 ? 'blind' : 'window'));
              }
            } else {
              kind = rr() < 0.14 ? 'blind' : 'window';
            }
            if (kind === 'blind') {
              var graf = f === 0 && bayCut >= yF + 2.5 && rr() < 0.8;
              var gw = Math.min(GRAF_W, module * 0.9), gh = gw * GRAF_H / GRAF_W;
              floors.push({ kind: 'blind', oL: oL, oR: oR, cut: bayCut, bayMid: bayMid, yF: yF, graf: graf, gw: gw, gh: gh });
              continue;
            }
            var sill, openH;
            if (kind === 'window') { sill = 0.9; openH = 1.55; }
            else if (kind === 'shop') { sill = 0.38; openH = 1.98; }
            else { sill = 0; openH = 2.28; }
            if (sill + openH > fh - 0.14) openH = fh - 0.14 - sill;
            var o0 = yF + sill, o1 = o0 + openH;
            floors.push({ kind: kind, oL: oL, oR: oR, cut: bayCut, bayMid: bayMid, yF: yF, sill: sill, o0: o0, o1: o1 });
          }
          bays.push({ oL: oL, oR: oR, bayCut: bayCut, floors: floors });
        }
        layout.push({ piers: piers, bays: bays });
      }

      // ----- цоколь и пол 1 этажа -----
      // пол — до внутренних граней стен (без щели вдоль стен)
      var padX0 = px - hw + t / 2, padX1 = px + hw - t / 2, padZ0 = pz - hd + t / 2, padZ1 = pz + hd - t / 2;
      SINK.box('concrete', padX0, Y0 - 0.25, padZ0, padX1, Y0, padZ1);
      addCollider({ x0: padX0, y0: Y0 - 0.25, z0: padZ0, x1: padX1, y1: Y0, z1: padZ1 }, LAYERS.BUILDING, { noCover: true });
      for (var si = 0; si < 4; si++) {
        wallSolid(walls[si], 'concrete', walls[si].a0, walls[si].a0 + walls[si].L, yBase, Y0, t, { noCover: true });
      }

      // ----- лестницы: геометрия маршей + отверстия в плитах -----
      var side0 = rr() < 0.5 ? 1 : -1;
      var dir0 = rr() < 0.5 ? 1 : -1;
      var nFlights = Math.max(0, nLevels - 1);
      var holes = {}; // f -> {x0,x1,z0,z1} в плите на уровне f
      for (var fl = 0; fl < nFlights; fl++) {
        var sFlight = (fl % 2 === 0) ? side0 : -side0;
        var dir = (fl % 2 === 0) ? dir0 : -dir0;
        var yFlt = Y0 + fl * fh;
        var xBottom = px - dir * RUN / 2;
        var xTop = px + dir * RUN / 2;
        var zInner = pz + sFlight * (hd - t);
        var zLo = sFlight > 0 ? zInner - STAIR_W : zInner;
        var zHi = sFlight > 0 ? zInner : zInner + STAIR_W;
        for (var k = 0; k < N_STEPS; k++) {
          var xa = xBottom + dir * k * TREAD, xb = xBottom + dir * (k + 1) * TREAD;
          var sx0 = Math.min(xa, xb), sx1 = Math.max(xa, xb);
          var top = yFlt + (k + 1) * RISE;
          SINK.box('concrete', sx0, yFlt, zLo, sx1, top, zHi);
          addCollider({ x0: sx0, y0: yFlt, z0: zLo, x1: sx1, y1: top, z1: zHi }, LAYERS.BUILDING, { noCover: true });
        }
        // отверстие в плите fl+1 над маршем (запас над головой по всей длине подъёма)
        var hx0, hx1;
        if (dir > 0) { hx0 = xBottom + HEAD_LEAD; hx1 = xTop; }
        else { hx0 = xTop; hx1 = xBottom - HEAD_LEAD; }
        holes[fl + 1] = { x0: hx0, x1: hx1, z0: zLo, z1: zHi };
      }

      // ----- плиты и опоры -----
      // Плита уровня sf стоит на стенах этажа ниже: куски без двух опор/соседей
      // отваливаются. Стены этажа f ≥ 1 строятся только там, где под ними есть
      // плита. Верх стен утоплен в плиту (WALL_TRIM) — нет совпадающих плоскостей.
      var topF = nStoreys;
      var SX0 = px - hw - SLAB_PRO, SX1 = px + hw + SLAB_PRO;
      var SZ0 = pz - hd - SLAB_PRO, SZ1 = pz + hd + SLAB_PRO;
      var mx = px, mz = pz;
      var wallTop = [];      // wallTop[wi][f] — отрезки стен {a0,a1,top} этажа f
      var alivePier = [], aliveBay = [];
      for (var w0 = 0; w0 < 4; w0++) {
        wallTop.push([]);
        alivePier.push(layout[w0].piers.map(function () { return true; }));
        aliveBay.push(layout[w0].bays.map(function () { return true; }));
        for (var f0 = 0; f0 < nStoreys; f0++) wallTop[w0].push([]);
      }
      var slabRects = [];    // slabRects[sf] — уцелевшие куски плиты уровня sf

      // доля отрезка [a0,a1] стены wi этажа f, доходящая до низа плиты Ys
      function wallFrac(wi2, f2, aMin, aMax, Ys2) {
        var len = aMax - aMin;
        if (len <= 0.001) return 0;
        var segs = wallTop[wi2][f2], s = 0, minTop = Ys2 - ts - 0.005;
        for (var i = 0; i < segs.length; i++) {
          var g = segs[i];
          if (g.top < minTop) continue;
          var lo = Math.max(aMin, g.a0), hi = Math.min(aMax, g.a1);
          if (hi > lo) s += hi - lo;
        }
        return Math.min(1, s / len);
      }
      // доля отрезка стены, под которым есть плита (выборка по линии стены)
      function lineSlabFrac(rects, wl2, aMin, aMax) {
        if (!rects || !rects.length) return 0;
        var M = 5, hit = 0, eps = 0.03;
        for (var i = 0; i < M; i++) {
          var a = aMin + (aMax - aMin) * (i + 0.5) / M;
          var x = wl2.ax === 'x' ? a : wl2.line, z = wl2.ax === 'x' ? wl2.line : a;
          for (var r = 0; r < rects.length; r++) {
            var rc = rects[r];
            if (x >= rc.x0 - eps && x <= rc.x1 + eps && z >= rc.z0 - eps && z <= rc.z1 + eps) { hit++; break; }
          }
        }
        return hit / M;
      }
      function emitSlab(x0, z0, x1, z1, Ys2) {
        if (x1 - x0 < 0.04 || z1 - z0 < 0.04) return;
        SINK.box('concrete', x0, Ys2 - ts, z0, x1, Ys2, z1);
        addCollider({ x0: x0, y0: Ys2 - ts, z0: z0, x1: x1, y1: Ys2, z1: z1 }, LAYERS.BUILDING, { noCover: true });
      }
      // прямоугольные куски плиты с отверстием под лестницу
      function addSlabCands(list, x0, z0, x1, z1, h) {
        function add(ax0, az0, ax1, az1) {
          if (ax1 - ax0 < 0.04 || az1 - az0 < 0.04) return;
          list.push({ x0: ax0, z0: az0, x1: ax1, z1: az1 });
        }
        if (!h || x1 <= h.x0 || x0 >= h.x1 || z1 <= h.z0 || z0 >= h.z1) { add(x0, z0, x1, z1); return; }
        if (x0 < h.x0) add(x0, z0, h.x0, z1);
        if (x1 > h.x1) add(h.x1, z0, x1, z1);
        var cx0 = Math.max(x0, h.x0), cx1 = Math.min(x1, h.x1);
        if (z0 < h.z0) add(cx0, z0, cx1, h.z0);
        if (z1 > h.z1) add(cx0, h.z1, cx1, z1);
      }
      // соседство двух кусков плиты по общей грани (не менее половины меньшей стороны)
      function slabAdjacent(a, b) {
        var ex = 0.005, ov;
        if (Math.abs(a.x1 - b.x0) < ex || Math.abs(b.x1 - a.x0) < ex) {
          ov = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
          if (ov > 0.2 && ov >= 0.5 * Math.min(a.z1 - a.z0, b.z1 - b.z0)) return true;
        }
        if (Math.abs(a.z1 - b.z0) < ex || Math.abs(b.z1 - a.z0) < ex) {
          ov = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
          if (ov > 0.2 && ov >= 0.5 * Math.min(a.x1 - a.x0, b.x1 - b.x0)) return true;
        }
        return false;
      }
      // что из кусков плиты уцелело: нужно ≥2 опорных стен по периметру здания,
      // кусок держится при 2 опорных сторонах, узком свесе ≤1.6 м или
      // соседях (score + 0.6·соседей ≥ 1); одной стены недостаточно — не консоль
      function resolveSlab(cands, f2, Ys2) {
        var n = cands.length, i, j, c;
        if (!n) return [];
        var wFrac = [0, 0, 0, 0], nSup = 0;
        for (i = 0; i < 4; i++) {
          var wa = walls[i];
          wFrac[i] = wallFrac(i, f2, wa.a0, wa.a0 + wa.L, Ys2);
          if (wFrac[i] >= 0.22) nSup++;
        }
        if (nSup < 2) return [];
        for (i = 0; i < n; i++) {
          c = cands[i];
          var s0 = 0, s1 = 0, s2 = 0, s3 = 0;
          if (Math.abs(c.z0 - (pz - hd)) < 0.35) s0 = wallFrac(0, f2, c.x0, c.x1, Ys2);
          if (Math.abs(c.z1 - (pz + hd)) < 0.35) s1 = wallFrac(1, f2, c.x0, c.x1, Ys2);
          if (Math.abs(c.x0 - (px - hw)) < 0.35) s2 = wallFrac(2, f2, c.z0, c.z1, Ys2);
          if (Math.abs(c.x1 - (px + hw)) < 0.35) s3 = wallFrac(3, f2, c.z0, c.z1, Ys2);
          c.score = s0 + s1 + s2 + s3;
          var nFull = 0, minCant = 1e9, dx = c.x1 - c.x0, dz = c.z1 - c.z0;
          if (s0 >= 0.5) { nFull++; minCant = Math.min(minCant, dz); }
          if (s1 >= 0.5) { nFull++; minCant = Math.min(minCant, dz); }
          if (s2 >= 0.5) { nFull++; minCant = Math.min(minCant, dx); }
          if (s3 >= 0.5) { nFull++; minCant = Math.min(minCant, dx); }
          c.alive = (nFull >= 2) || (c.score >= 0.8 && minCant <= 1.6);
        }
        var changed = true, guard = 0;
        while (changed && guard++ < 8) {
          changed = false;
          for (i = 0; i < n; i++) {
            c = cands[i];
            if (c.alive) continue;
            var nb = 0;
            for (j = 0; j < n; j++) if (j !== i && cands[j].alive && slabAdjacent(c, cands[j])) nb++;
            if (c.score + 0.6 * nb >= 1.0) { c.alive = true; changed = true; }
          }
        }
        var out = [];
        for (i = 0; i < n; i++) {
          if (cands[i].alive) out.push({ x0: cands[i].x0, z0: cands[i].z0, x1: cands[i].x1, z1: cands[i].z1 });
        }
        return out;
      }

      // ----- этажи: стены (опираются на плиту снизу) и плиты (опираются на стены снизу) -----
      for (var flr = 0; flr < nStoreys; flr++) {
        var yFl = Y0 + flr * fh;
        var yCeil = yFl + fh - WALL_TRIM;
        for (var wj = 0; wj < 4; wj++) {
          var wlj = walls[wj], lay = layout[wj];
          var segsJ = wallTop[wj][flr];
          var breachBi = -1;
          if (flr >= 1 && breachCount < breachMax) {
            var candB = [];
            for (var cbi = 0; cbi < lay.bays.length; cbi++) {
              if (!aliveBay[wj][cbi]) continue;
              var cbf = lay.bays[cbi].floors[flr];
              if (!cbf || cbf.cut < yFl + 2.72) continue;
              if (lineSlabFrac(slabRects[flr], wlj, cbf.oL, cbf.oR) < 0.5) continue;
              candB.push(cbi);
            }
            if (candB.length) {
              if (breachCount === 0 || rb() < 0.42) breachBi = candB[(rb() * candB.length) | 0];
            }
          }
          for (var pi2 = 0; pi2 < lay.piers.length; pi2++) {
            var pr = lay.piers[pi2];
            if (!alivePier[wj][pi2]) continue;
            if (pr.skip || pr.pc <= yFl + 0.02) { alivePier[wj][pi2] = false; continue; }
            if (flr > 0 && lineSlabFrac(slabRects[flr], wlj, pr.a0, pr.a1) < 0.5) { alivePier[wj][pi2] = false; continue; }
            var topP = Math.min(yCeil, pr.pc);
            wallSolid(wlj, wallMat, pr.a0, pr.a1, yFl, topP, t, null);
            segsJ.push({ a0: pr.a0, a1: pr.a1, top: topP });
          }
          for (var bi = 0; bi < lay.bays.length; bi++) {
            var bay = lay.bays[bi];
            if (!aliveBay[wj][bi]) continue;
            var bfl = bay.floors[flr];
            if (!bfl || bfl.cut <= yFl + 0.02) { aliveBay[wj][bi] = false; continue; }
            if (flr > 0 && lineSlabFrac(slabRects[flr], wlj, bfl.oL, bfl.oR) < 0.5) { aliveBay[wj][bi] = false; continue; }
            var topB = Math.min(yCeil, bfl.cut);
            if (bi === breachBi && topB >= yFl + 2.72 && buildBreach(wlj, wallMat, bfl, topB, yFl, wj, flr)) {
              segsJ.push({ a0: bfl.oL, a1: bfl.oR, top: topB });
              breachCount++;
              continue;
            }
            if (bfl.kind === 'blind') {
              wallSolid(wlj, wallMat, bfl.oL, bfl.oR, yFl, topB, t, null);
              if (bfl.graf) addGraffiti(wlj, bfl.bayMid, yFl + 1.3, bfl.gw, bfl.gh, wlj.line, t);
              segsJ.push({ a0: bfl.oL, a1: bfl.oR, top: topB });
              continue;
            }
            if (bfl.cut < bfl.o1) {
              // срез стены прошёл по проёму — сплошной кусок до среза
              wallSolid(wlj, wallMat, bfl.oL, bfl.oR, yFl, bfl.cut, t, null);
              segsJ.push({ a0: bfl.oL, a1: bfl.oR, top: bfl.cut });
              continue;
            }
            // подоконная часть (до низа проёма)
            if (bfl.sill > 0.02) {
              wallSolid(wlj, wallMat, bfl.oL, bfl.oR, yFl, bfl.o0, t, null);
              // бетонный подоконник: верх на 2 см выше низа проёма — не совпадает с торцом стены
              wallSolid(wlj, 'concrete', bfl.oL - 0.07, bfl.oR + 0.07, bfl.o0 - 0.07, bfl.o0 + 0.02, t + 0.09, false);
            }
            // над проёмом (до потолка этажа / среза); перемычка начинается на 2 см ниже верха проёма
            if (topB > bfl.o1 + 0.02) {
              wallSolid(wlj, wallMat, bfl.oL, bfl.oR, bfl.o1, topB, t, null);
              if (bfl.cut >= bfl.o1 + 0.18) wallSolid(wlj, 'concrete', bfl.oL - 0.07, bfl.oR + 0.07, bfl.o1 - 0.02, bfl.o1 + 0.15, t + 0.08, false);
            }
            segsJ.push({ a0: bfl.oL, a1: bfl.oR, top: topB });
          }
        }
        // плита перекрытия на уровне sf = flr + 1
        var sf = flr + 1;
        var Ys = yFl + fh;
        var hole = holes[sf] || null;
        var cands = [];
        if (sf === topF && !hasAttic) {
          // верхняя плита без чердака: 2×2 куска, часть может быть обрушена
          var keepP = Math.min(0.55, dmg * 0.5);
          var xs = [SX0, mx, SX1], zs = [SZ0, mz, SZ1];
          for (var ix = 0; ix < 2; ix++) for (var iz = 0; iz < 2; iz++) {
            if (rr() < keepP) continue;
            addSlabCands(cands, xs[ix], zs[iz], xs[ix + 1], zs[iz + 1], hole);
          }
        } else {
          addSlabCands(cands, SX0, SZ0, SX1, SZ1, hole);
        }
        var kept = resolveSlab(cands, flr, Ys);
        slabRects[sf] = kept;
        for (var ki = 0; ki < kept.length; ki++) emitSlab(kept[ki].x0, kept[ki].z0, kept[ki].x1, kept[ki].z1, Ys);
      }

      // ----- чердак: стоит на верхней плите; крыша лежит на стенах чердака и фронтонах -----
      var Ytop = Y0 + nStoreys * fh;
      var roofTopY = Ytop;
      var gableCut = [-1e9, -1e9];
      if (hasAttic) {
        var topRects = slabRects[topF] || [];
        var dmgA = Math.min(1, dmg * 1.05 + 0.05);
        var ridgeAlongX = w >= d;
        var shortSpan = ridgeAlongX ? d : w;
        var longSpan = ridgeAlongX ? w : d;
        var halfSpan = shortSpan / 2 + t / 2;       // от конька до внешней грани стены
        var ridgeRise = ROOF_SLOPE * halfSpan;
        var Yridge = Ytop + HK + ridgeRise;
        roofTopY = Yridge;
        var halfSp = halfSpan + EAVE_OVER;           // полуширина ската со свесом
        var Yeave = Yridge - ROOF_SLOPE * halfSp;
        // чердак строится только на уцелевшей верхней плите
        if (topRects.length) {
          // торцевые стены-фронтоны (перпендикулярны коньку): треугольник с вырезом по срезу;
          // верхние углы чуть ниже ската — крыша лежит на фронтоне без совпадающих плоскостей
          var profG0 = wallProfile(rr, dmgA), profG1 = wallProfile(rr, dmgA);
          for (var gw = 0; gw < 2; gw++) {
            var wlG = ridgeAlongX ? walls[2 + gw] : walls[gw];
            var profG = gw === 0 ? profG0 : profG1;
            var gfrac = profG(0.5);
            var cutG = Ytop + (HK + ridgeRise) * gfrac;
            var lineG = wlG.line + wlG.out * (t - tA) / 2;
            var ga0 = wlG.a0, ga1 = wlG.a0 + wlG.L, gam = (ga0 + ga1) / 2;
            if (cutG < Ytop + 0.3 || lineSlabFrac(topRects, wlG, ga0, ga1) < 0.4) continue;
            var poly = [[ga0, Ytop], [ga1, Ytop], [ga1, Ytop + HK - GABLE_DROP], [gam, Yridge], [ga0, Ytop + HK - GABLE_DROP]];
            poly = clipTop(poly, cutG);
            if (poly.length >= 3) {
              var cbh = Math.min(HK, cutG - Ytop);
              var gHasSlit = false, gsX0 = 0, gsX1 = 0, gsY0 = 0, gsY1 = 0;
              if (cutG - Ytop >= 1.98 && ga1 - ga0 >= 2.2) {
                var gd = atticSlitDims(Math.min(HK - GABLE_DROP - 0.02, cutG - Ytop - 0.18));
                var gsw = RNG.range(rsl, 0.78, 0.94);
                var gsc = gam + RNG.range(rsl, -0.22, 0.22);
                gsX0 = Math.max(ga0 + 0.4, gsc - gsw / 2);
                gsX1 = Math.min(ga1 - 0.4, gsc + gsw / 2);
                if (gsX1 - gsX0 >= 0.6) {
                  gHasSlit = true;
                  gsY0 = Ytop + gd.y0;
                  gsY1 = Ytop + gd.y1;
                }
              }
              if (gHasSlit) {
                SINK.prism(wallMat, wlG.ax, lineG, tA, clipTop(poly, gsY0));
                var gTopPoly = clipBottom(poly, gsY1);
                if (gTopPoly.length >= 3) SINK.prism(wallMat, wlG.ax, lineG, tA, gTopPoly);
                wBox(wlG, wallMat, ga0, gsX0, gsY0, gsY1, tA, lineG, null);
                wBox(wlG, wallMat, gsX1, ga1, gsY0, gsY1, tA, lineG, null);
                if (cbh > 0.1) {
                  var gCol = function (xa, xb, ya, yb) {
                    if (xb - xa < 0.02 || yb - ya < 0.02) return;
                    if (wlG.ax === 'x') addCollider({ x0: xa, y0: ya, z0: lineG - tA / 2, x1: xb, y1: yb, z1: lineG + tA / 2 }, LAYERS.BUILDING, null);
                    else addCollider({ x0: lineG - tA / 2, y0: ya, z0: xa, x1: lineG + tA / 2, y1: yb, z1: xb }, LAYERS.BUILDING, null);
                  };
                  gCol(ga0, ga1, Ytop, gsY0);
                  gCol(ga0, gsX0, gsY0, gsY1);
                  gCol(gsX1, ga1, gsY0, gsY1);
                  gCol(ga0, ga1, gsY1, Ytop + cbh);
                }
                atticSlitTeeth(wlG, wallMat, lineG, tA, gsX0, gsX1, gsY0, gsY1);
                registerAtticSlit(wlG, ridgeAlongX ? 2 + gw : gw, 'gable', lineG, gsX0, gsX1, gsY0, gsY1);
              } else {
                SINK.prism(wallMat, wlG.ax, lineG, tA, poly);
                // коллайдер — по высоте карниза (выше всё равно не пройти)
                if (cbh > 0.1) {
                  if (wlG.ax === 'x') addCollider({ x0: ga0, y0: Ytop, z0: lineG - tA / 2, x1: ga1, y1: Ytop + cbh, z1: lineG + tA / 2 }, LAYERS.BUILDING, null);
                  else addCollider({ x0: lineG - tA / 2, y0: Ytop, z0: ga0, x1: lineG + tA / 2, y1: Ytop + cbh, z1: ga1 }, LAYERS.BUILDING, null);
                }
              }
              gableCut[gw] = cutG;
              // графити на целых фронтонах
              if (gfrac >= 0.72 && rr() < 0.6) {
                var gpw = Math.min(2.4, shortSpan - 1.0), gph = Math.min(1.15, gpw * 0.48);
                var gcx = gam;
                if (gHasSlit) {
                  var gsm = (gsX0 + gsX1) * 0.5;
                  var gdir = gsm > gam + 0.02 ? -1 : 1;
                  gcx = gsm + gdir * ((gsX1 - gsX0) / 2 + gpw / 2 + 0.28);
                  gcx = Math.max(ga0 + gpw / 2 + 0.2, Math.min(ga1 - gpw / 2 - 0.2, gcx));
                }
                addGraffiti(wlG, gcx, Ytop + HK * 0.52, gpw, gph, wlG.line, t);
              }
            }
          }
          // модули длинных стен (параллельны коньку): высотой HK, только на плите
          var profE0 = wallProfile(rr, dmgA), profE1 = wallProfile(rr, dmgA);
          var modsE = [[], []];
          for (var ew = 0; ew < 2; ew++) {
            var wlEm = ridgeAlongX ? walls[ew] : walls[2 + ew];
            var nEm = Math.max(2, Math.round(wlEm.L / 2.9));
            // торцы длинных стен утоплены на 1 см — не совпадают с торцами фронтонов на углах
            var spanEm = wlEm.L - 0.02, modEm = spanEm / nEm;
            for (var em2 = 0; em2 < nEm; em2++) {
              var ma0 = wlEm.a0 + 0.01 + em2 * modEm, ma1 = ma0 + modEm;
              modsE[ew].push({ a0: ma0, a1: ma1, ok: lineSlabFrac(topRects, wlEm, ma0, ma1) >= 0.5 });
            }
          }
          // скаты крыши (ржавый гофролист): плоскость ската проходит через конёк и
          // верх внешней грани длинной стены; сегмент кладётся только над целыми
          // модулями стен (или на фронтон на свесе), а стены под ним становятся целыми
          var longHalf = longSpan / 2 + t / 2;
          var alongA = longHalf + EAVE_OVER;
          var alongLen = 2 * alongA;
          var nSeg = Math.max(2, Math.round(alongLen / 3.2));
          var segL = alongLen / nSeg;
          var centerAlong = ridgeAlongX ? px : pz;
          var along0 = centerAlong - alongA;
          var perpC = ridgeAlongX ? pz : px;
          var sLen = Math.hypot(halfSp, Yridge - Yeave);
          var wallSpanA = centerAlong - longHalf, wallSpanB = centerAlong + longHalf;
          var modOkAt = function (ew2, al) {
            var mm = modsE[ew2];
            for (var i = 0; i < mm.length; i++) {
              if (al >= mm[i].a0 - 0.03 && al <= mm[i].a1 + 0.03) return mm[i].ok;
            }
            return false;
          };
          // скат опирается на свою длинную стену (под карнизом) — её модули должны стоять на плите
          var roofSegmentOk = function (rs2, al0, al1) {
            var ia0 = Math.max(al0, wallSpanA), ia1 = Math.min(al1, wallSpanB);
            if (ia1 > ia0 + 0.05) {
              for (var i = 0; i < 5; i++) {
                var a = ia0 + (ia1 - ia0) * (i + 0.5) / 5;
                if (!modOkAt(rs2, a)) return false;
              }
            }
            if (al0 < wallSpanA - 0.02 && gableCut[0] < Ytop + HK - 0.12) return false;
            if (al1 > wallSpanB + 0.02 && gableCut[1] < Ytop + HK - 0.12) return false;
            return true;
          };
          var roofCover = [[], []];   // отрезки длинных стен, на которые опирается уложенный скат
          for (var rs = 0; rs < 2; rs++) {
            var sgn = rs === 0 ? -1 : 1;
            var wlC = ridgeAlongX ? walls[rs] : walls[2 + rs];
            for (var sg = 0; sg < nSeg; sg++) {
              var al0 = along0 + sg * segL, al1 = al0 + segL;
              if (!roofSegmentOk(rs, al0, al1)) continue;
              if (rr() < dmgA * 0.4) continue;
              var A, B, C, D;
              if (ridgeAlongX) {
                if (sgn > 0) { A = [al0, Yeave, perpC + halfSp]; B = [al1, Yeave, perpC + halfSp]; }
                else { A = [al1, Yeave, perpC - halfSp]; B = [al0, Yeave, perpC - halfSp]; }
                C = [B[0], Yridge, perpC]; D = [A[0], Yridge, perpC];
              } else {
                if (sgn > 0) { A = [perpC + halfSp, Yeave, al1]; B = [perpC + halfSp, Yeave, al0]; }
                else { A = [perpC - halfSp, Yeave, al0]; B = [perpC - halfSp, Yeave, al1]; }
                C = [perpC, Yridge, B[2]]; D = [perpC, Yridge, A[2]];
              }
              SINK.quad('roof', [A, B, C, D], [[sg * segL, 0], [(sg + 1) * segL, 0], [(sg + 1) * segL, sLen], [sg * segL, sLen]]);
              roofQuads++;
              var ca0 = Math.max(al0, wallSpanA), ca1 = Math.min(al1, wallSpanB);
              if (ca1 > ca0 + 0.02) roofCover[rs].push({ a0: ca0, a1: ca1 });
              // невидимый «карниз» вдоль свеса этого сегмента: нельзя запрыгнуть/провалиться сквозь скат
              var lineC = wlC.line + wlC.out * 0.1;
              var cth = t + 0.3;
              var cy0 = Ytop + HK - 0.05, cy1 = Ytop + HK + 0.45;
              if (wlC.ax === 'x') addCollider({ x0: al0, y0: cy0, z0: lineC - cth / 2, x1: al1, y1: cy1, z1: lineC + cth / 2 }, LAYERS.BUILDING, { noCover: true });
              else addCollider({ x0: lineC - cth / 2, y0: cy0, z0: al0, x1: lineC + cth / 2, y1: cy1, z1: al1 }, LAYERS.BUILDING, { noCover: true });
            }
          }
          // длинные стены: под уложенным скатом — целые до HK (держат крышу),
          // в обрушенной части — по профилю разрушения; только на плите
          for (var ew3 = 0; ew3 < 2; ew3++) {
            var wlE = ridgeAlongX ? walls[ew3] : walls[2 + ew3];
            var profE = ew3 === 0 ? profE0 : profE1;
            var lineE = wlE.line + wlE.out * (t - tA) / 2;
            var mmE = modsE[ew3];
            var emB = [];
            for (var e3 = 0; e3 < mmE.length; e3++) {
              var me = mmE[e3];
              var eFrac = profE(((me.a0 + me.a1) / 2 - wlE.a0) / wlE.L);
              var eH = HK * Math.min(1, eFrac * (0.97 + rr() * 0.06));
              if (me.ok) {
                var covLen = 0;
                for (var ci = 0; ci < roofCover[ew3].length; ci++) {
                  var cr = roofCover[ew3][ci];
                  var lo = Math.max(me.a0, cr.a0), hi = Math.min(me.a1, cr.a1);
                  if (hi > lo) covLen += hi - lo;
                }
                if (covLen > 0.02) eH = HK;
              }
              emB.push({ me: me, eH: eH });
            }
            var slitPick = [];
            for (var st = 0; st < 2; st++) {
              var targetA = wlE.a0 + wlE.L * (st === 0 ? 0.30 : 0.70);
              var bestI = -1, bestD = 1e9;
              for (var eb = 0; eb < emB.length; eb++) {
                var em = emB[eb];
                if (slitPick[eb] !== undefined || !em.me.ok || em.eH < 2.00) continue;
                var mc = (em.me.a0 + em.me.a1) / 2;
                var dd = Math.abs(mc - targetA);
                if (dd < bestD) { bestD = dd; bestI = eb; }
              }
              if (bestI >= 0) slitPick[bestI] = targetA;
            }
            for (var e3b = 0; e3b < emB.length; e3b++) {
              var meB = emB[e3b].me, eH2 = emB[e3b].eH;
              if (!meB.ok || eH2 < 0.25) continue;
              if (slitPick[e3b] !== undefined) {
                var ld = atticSlitDims(Math.min(HK - 0.16, eH2 - 0.16));
                var lsw = RNG.range(rsl, 0.76, 0.92);
                var lsc = slitPick[e3b] + RNG.range(rsl, -0.16, 0.16);
                var lsA0 = Math.max(meB.a0 + 0.35, lsc - lsw / 2);
                var lsA1 = Math.min(meB.a1 - 0.35, lsc + lsw / 2);
                if (lsA1 - lsA0 >= 0.62) {
                  var lsY0 = Ytop + ld.y0, lsY1 = Ytop + ld.y1;
                  wBox(wlE, wallMat, meB.a0, lsA0, Ytop, Ytop + eH2, tA, lineE, null);
                  wBox(wlE, wallMat, lsA1, meB.a1, Ytop, Ytop + eH2, tA, lineE, null);
                  wBox(wlE, wallMat, lsA0, lsA1, Ytop, lsY0, tA, lineE, null);
                  wBox(wlE, wallMat, lsA0, lsA1, lsY1, Ytop + eH2, tA, lineE, null);
                  atticSlitTeeth(wlE, wallMat, lineE, tA, lsA0, lsA1, lsY0, lsY1);
                  registerAtticSlit(wlE, ridgeAlongX ? ew3 : 2 + ew3, 'eaves', lineE, lsA0, lsA1, lsY0, lsY1);
                  continue;
                }
              }
              wBox(wlE, wallMat, meB.a0, meB.a1, Ytop, Ytop + eH2, tA, lineE, null);
            }
          }
        }
      }

      // груды обломков у сильно разрушенных зданий (снаружи, на рельефе)
      if (dmg > 0.5) {
        var nExt = 1 + (rr() < 0.5 ? 1 : 0);
        for (var em = 0; em < nExt; em++) {
          var sideM = (rr() * 4) | 0;
          var wlM = walls[sideM];
          var aM = wlM.a0 + RNG.range(rr, 0.15, 0.85) * wlM.L;
          var outM = RNG.range(rr, 1.3, 2.6);
          var sxM = RNG.range(rr, 2.0, 3.8), syM = RNG.range(rr, 0.7, 1.35 + dmg * 0.7);
          var offM = wlM.out * outM;
          if (wlM.ax === 'x') moundAt(aM, wlM.line + offM, sxM, RNG.range(rr, 1.6, 2.4), syM, heightAt(aM, wlM.line + offM));
          else moundAt(wlM.line + offM, aM, RNG.range(rr, 1.6, 2.4), sxM, syM, heightAt(wlM.line + offM, aM));
        }
      }

      claims.insert(px, pz, Math.hypot(w, d) / 2 + 1.4, true, 'building');
      buildings.push({
        x: px, z: pz, w: w, d: d, dmg: dmg, y: yBase, y0: Y0,
        floors: nStoreys, storeys: nStoreys, attic: hasAttic, roofSegs: roofQuads,
        top: roofTopY, levels: nLevels,
        breaches: breachCount, breachList: breachList,
        atticSlits: atticSlitCount, atticSlitList: atticSlitList,
        stairX0: px - dir0 * RUN / 2, stairDir: dir0, stairSide: side0
      });
    }

    // ---------- сетка кварталов ----------
    // Кварталы, целиком помещающиеся в карту (крайние дороги ещё внутри границ)
    var nB = Math.floor(half / cell - 0.5 + 1e-6);
    var tasks = [];
    for (var bx = -nB; bx <= nB; bx++) for (var bz = -nB; bz <= nB; bz++) tasks.push([bx, bz]);
    var done = 0;
    var inner = CFG.map.blockSize / 2 - 2;
    var yieldEvery = Math.max(4, Math.ceil(tasks.length / 28));

    for (var ti = 0; ti < tasks.length; ti++) {
      var bxv = tasks[ti][0], bzv = tasks[ti][1];
      var cx = bxv * cell, cz = bzv * cell;
      var rr = RNG.rngAt(seed, bxv * 61 + 17, bzv * 59 - 23, 'block');
      var urban = noise.fbm2(cx * 0.006 + 100, cz * 0.006 - 50, 3) * 0.5 + 0.5;
      var p = CFG.city.buildingDensity * (0.4 + 0.9 * urban);
      var placedHere = 0;

      if (RNG.chance(rr, Math.min(0.94, p))) {
        var nHere = (RNG.chance(rr, 0.42) && inner > 15) ? 2 : 1;
        var maxW = nHere === 2 ? 14.5 : 18;
        for (var ib = 0; ib < nHere; ib++) {
          var w = RNG.range(rr, 10, maxW);
          var d = RNG.range(rr, 10, maxW);
          var floors = 1 + Math.floor(RNG.range(rr, 0, 1) * (CFG.city.maxFloors - 1) * (0.35 + 0.85 * urban));
          floors = Math.max(1, Math.min(CFG.city.maxFloors, floors));
          var px = 0, pz = 0, ok = false;
          for (var att = 0; att < 12; att++) {
            px = cx + RNG.range(rr, -(inner - w / 2), inner - w / 2);
            pz = cz + RNG.range(rr, -(inner - d / 2), inner - d / 2);
            var lx = (Math.floor(px / cell) + 0.5) * cell;
            var lz = (Math.floor(pz / cell) + 0.5) * cell;
            var mx = Math.abs(px - lx), mz = Math.abs(pz - lz);
            if (mx < roadW / 2 + w / 2 + 0.9) continue;
            if (mz < roadW / 2 + d / 2 + 0.9) continue;
            if (Math.hypot(px - SPAWN.x, pz - SPAWN.z) < 13) continue;
            if (claims.hits(px, pz, Math.hypot(w, d) / 2 + 1.6, false)) continue;
            ok = true; break;
          }
          if (!ok) continue;
          var dmg = Math.min(0.96, Math.max(0.06,
            CFG.destruction * (0.35 + 1.3 * (noise.fbm2(px * 0.02 - 7, pz * 0.02 + 9, 3) * 0.5 + 0.5)) +
            RNG.range(rr, -0.12, 0.12)));
          makeBuilding(px, pz, w, d, floors, dmg, rr);
          placedHere++;
        }
      }
      if (!placedHere && RNG.chance(rr, CFG.city.parkChance + (1 - p) * 0.5)) {
        lots.push({ x: cx, z: cz, type: RNG.chance(rr, 0.55) ? 'park' : 'rubble' });
      }
      done++;
      if (done % yieldEvery === 0 && ti < tasks.length - 1) {
        prog(done / tasks.length);
        await new Promise(function (res) { requestAnimationFrame(res); });
      }
    }

    // ---------- сброс накопленной геометрии ----------
    SINK.flush(grp, MATS, 'City');

    // ---------- графити (инстансинг по вариантам) ----------
    var grafGeo = new T.PlaneGeometry(GRAF_W, GRAF_H);
    var gm4 = new T.Matrix4(), gq = new T.Quaternion(), ge = new T.Euler(), gp = new T.Vector3(), gs = new T.Vector3();
    for (var gi = 0; gi < graffitiPlanes.length; gi++) {
      var list = graffitiPlanes[gi];
      if (!list.length) continue;
      var im = new T.InstancedMesh(grafGeo, MATS.graffiti[gi], list.length);
      for (var ii = 0; ii < list.length; ii++) {
        var it = list[ii];
        ge.set(0, it.ry, 0); gq.setFromEuler(ge);
        gp.set(it.x, it.y, it.z); gs.set(it.sx, it.sy, 1);
        gm4.compose(gp, gq, gs);
        im.setMatrixAt(ii, gm4);
      }
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = false;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.name = 'Graffiti' + gi;
      grp.add(im);
    }

    return { buildings: buildings, mounds: mounds, lots: lots, sinkBoxes: SINK.boxCount };
  }

  return { build: build };
})();
