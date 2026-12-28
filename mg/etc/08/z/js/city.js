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
    var OVER = 0.16;                                 // свес крыши
    var SLAB_PRO = 0.05;                             // выступ плит за фасад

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
        var frac = 1 - dmg * (0.18 + 0.95 * v);
        if (frac >= 0.86) return 1;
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

      // стены: 0: -Z, 1: +Z (ax 'x'), 2: -X, 3: +X (ax 'z')
      var profs = [wallProfile(rr, dmg), wallProfile(rr, dmg), wallProfile(rr, dmg), wallProfile(rr, dmg)];
      var walls = [
        { ax: 'x', line: pz - hd, out: -1, a0: px - hw, L: w, prof: profs[0] },
        { ax: 'x', line: pz + hd, out: 1, a0: px - hw, L: w, prof: profs[1] },
        { ax: 'z', line: px - hw, out: -1, a0: pz - hd, L: d, prof: profs[2] },
        { ax: 'z', line: px + hw, out: 1, a0: pz - hd, L: d, prof: profs[3] }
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

      // ----- стены с проёмами -----
      var doorWall = (rr() * 4) | 0;
      for (var wi = 0; wi < 4; wi++) {
        var wl = walls[wi];
        var L = wl.L, a0 = wl.a0;
        var n = Math.max(2, Math.round(L / 2.9));
        var module = L / n;
        var winW = module * 0.52;
        var pierW = module - winW;
        var doorBay = doorWall === wi ? Math.min(n - 1, (rr() * n) | 0) : -1;

        // простенки (n+1): крайние — половинной ширины
        var pierCut = [];
        for (var p = 0; p <= n; p++) {
          var isEdge = (p === 0 || p === n);
          var pw = isEdge ? pierW / 2 : pierW;
          var pa = isEdge ? (p === 0 ? a0 + pw / 2 : a0 + L - pw / 2) : a0 + p * module;
          var pc = Y0 + Math.min(1, wl.prof((pa - a0) / L) * (0.97 + rr() * 0.06)) * Htot;
          pierCut.push(pc);
          if (pc < Y0 + 0.45) {
            if (rr() < 0.7) {
              wallMound(wl, pa, pw + module * 0.45, RNG.range(rr, 1.2, 2.0), RNG.range(rr, 0.5, 1.15));
            }
            continue;
          }
          for (var pf = 0; pf < nStoreys; pf++) {
            var pyLo = Y0 + pf * fh;
            if (pc <= pyLo + 0.02) break;
            wallSolid(wl, wallMat, pa - pw / 2, pa + pw / 2, pyLo, Math.min(pyLo + fh, pc), t, null);
          }
        }

        // ячейки (пролёты) между простенками
        for (var b = 0; b < n; b++) {
          var bayA0 = a0 + b * module, bayMid = bayA0 + module / 2;
          var oL = bayMid - winW / 2, oR = bayMid + winW / 2;
          var bayCut = Y0 + wl.prof((bayMid - a0) / L) * Htot;
          for (var f = 0; f < nStoreys; f++) {
            var yF = Y0 + f * fh;
            if (bayCut <= yF + 0.02) break;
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
              wallSolid(wl, wallMat, oL, oR, yF, Math.min(yF + fh, bayCut), t, null);
              if (f === 0 && bayCut >= yF + 2.5 && rr() < 0.8) {
                var gw = Math.min(GRAF_W, module * 0.9), gh = gw * GRAF_H / GRAF_W;
                addGraffiti(wl, bayMid, yF + 1.3, gw, gh, wl.line, t);
              }
              continue;
            }
            var sill, openH;
            if (kind === 'window') { sill = 0.9; openH = 1.55; }
            else if (kind === 'shop') { sill = 0.38; openH = 1.98; }
            else { sill = 0; openH = 2.28; }
            if (sill + openH > fh - 0.14) openH = fh - 0.14 - sill;
            var o0 = yF + sill, o1 = o0 + openH;
            if (bayCut < o1) {
              // срез стены прошёл по проёму — сплошной кусок до среза
              wallSolid(wl, wallMat, oL, oR, yF, bayCut, t, null);
              continue;
            }
            // подоконная часть (до низа проёма)
            if (sill > 0.02) wallSolid(wl, wallMat, oL, oR, yF, o0, t, null);
            // над проёмом (до потолка этажа / среза)
            var yTopPiece = Math.min(yF + fh, bayCut);
            if (yTopPiece > o1 + 0.02) wallSolid(wl, wallMat, oL, oR, o1, yTopPiece, t, null);
            // бетонные подоконник и перемычка (выступают на 4–5 см, без коллайдеров)
            if (sill > 0.02) wallSolid(wl, 'concrete', oL - 0.07, oR + 0.07, o0 - 0.07, o0, t + 0.09, false);
            if (bayCut >= o1 + 0.18) wallSolid(wl, 'concrete', oL - 0.07, oR + 0.07, o1, o1 + 0.15, t + 0.08, false);
          }
        }
      }

      // ----- цоколь и пол 1 этажа -----
      var padX0 = px - hw + t, padX1 = px + hw - t, padZ0 = pz - hd + t, padZ1 = pz + hd - t;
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

      // ----- плиты перекрытий -----
      var topF = nStoreys;
      var SX0 = px - hw - SLAB_PRO, SX1 = px + hw + SLAB_PRO;
      var SZ0 = pz - hd - SLAB_PRO, SZ1 = pz + hd + SLAB_PRO;
      function emitSlab(x0, z0, x1, z1, Ys) {
        if (x1 - x0 < 0.04 || z1 - z0 < 0.04) return;
        SINK.box('concrete', x0, Ys - ts, z0, x1, Ys, z1);
        addCollider({ x0: x0, y0: Ys - ts, z0: z0, x1: x1, y1: Ys, z1: z1 }, LAYERS.BUILDING, { noCover: true });
      }
      function slabWithHole(x0, z0, x1, z1, Ys, h) {
        if (!h || x1 <= h.x0 || x0 >= h.x1 || z1 <= h.z0 || z0 >= h.z1) { emitSlab(x0, z0, x1, z1, Ys); return; }
        if (x0 < h.x0) emitSlab(x0, z0, h.x0, z1, Ys);
        if (x1 > h.x1) emitSlab(h.x1, z0, x1, z1, Ys);
        var cx0 = Math.max(x0, h.x0), cx1 = Math.min(x1, h.x1);
        if (z0 < h.z0) emitSlab(cx0, z0, cx1, h.z0, Ys);
        if (z1 > h.z1) emitSlab(cx0, h.z1, cx1, z1, Ys);
      }
      var mx = px, mz = pz;
      for (var sf = 1; sf <= topF; sf++) {
        var Ys = Y0 + sf * fh;
        var hole = holes[sf] || null;
        if (sf === topF && !hasAttic) {
          // верхняя плита без чердака: 2×2 куска, часть может быть обрушена
          var keepP = Math.min(0.55, dmg * 0.5);
          var xs = [SX0, mx, SX1], zs = [SZ0, mz, SZ1];
          for (var ix = 0; ix < 2; ix++) for (var iz = 0; iz < 2; iz++) {
            if (rr() < keepP) continue;
            slabWithHole(xs[ix], zs[iz], xs[ix + 1], zs[iz + 1], Ys, hole);
          }
        } else {
          slabWithHole(SX0, SZ0, SX1, SZ1, Ys, hole);
        }
      }

      // ----- чердак: фронтоны, стены под скатами, двускатная крыша -----
      var Ytop = Y0 + nStoreys * fh;
      var ridgeAlongX = w >= d;
      var shortSpan = ridgeAlongX ? d : w;
      var longSpan = ridgeAlongX ? w : d;
      var ridgeRise = (shortSpan / 2) * ROOF_SLOPE;
      var roofTopY = Ytop;
      if (hasAttic) {
        var dmgA = Math.min(1, dmg * 1.05 + 0.05);
        var Yridge = Ytop + HK + ridgeRise;
        roofTopY = Yridge;
        // длинные стены (параллельны коньку) — глухие, высотой HK
        var profE0 = wallProfile(rr, dmgA), profE1 = wallProfile(rr, dmgA);
        for (var ew = 0; ew < 2; ew++) {
          var wlE = ridgeAlongX ? walls[ew] : walls[2 + ew];
          var profE = ew === 0 ? profE0 : profE1;
          var lineE = wlE.line + wlE.out * (t - tA) / 2;
          var nE = Math.max(2, Math.round(wlE.L / 2.9));
          var modE = wlE.L / nE;
          for (var e = 0; e < nE; e++) {
            var ea0 = wlE.a0 + e * modE, ea1 = ea0 + modE;
            var eFrac = profE(((ea0 + ea1) / 2 - wlE.a0) / wlE.L);
            var eH = HK * Math.min(1, eFrac * (0.97 + rr() * 0.06));
            if (eH < 0.25) continue;
            wBox(wlE, wallMat, ea0, ea1, Ytop, Ytop + eH, tA, lineE, null);
          }
        }
        // торцевые стены-фронтоны (перпендикулярны коньку): треугольник с вырезом по срезу
        var profG0 = wallProfile(rr, dmgA), profG1 = wallProfile(rr, dmgA);
        for (var gw = 0; gw < 2; gw++) {
          var wlG = ridgeAlongX ? walls[2 + gw] : walls[gw];
          var profG = gw === 0 ? profG0 : profG1;
          var gfrac = profG(0.5);
          var cutG = Ytop + (HK + ridgeRise) * gfrac;
          var lineG = wlG.line + wlG.out * (t - tA) / 2;
          var ga0 = wlG.a0, ga1 = wlG.a0 + wlG.L, gam = (ga0 + ga1) / 2;
          var poly = [[ga0, Ytop], [ga1, Ytop], [ga1, Ytop + HK], [gam, Ytop + HK + ridgeRise], [ga0, Ytop + HK]];
          poly = clipTop(poly, cutG);
          if (poly.length >= 3) {
            SINK.prism(wallMat, wlG.ax, lineG, tA, poly);
            // коллайдер — по высоте карниза (выше всё равно не пройти)
            var cbh = Math.min(HK, cutG - Ytop);
            if (cbh > 0.1) {
              if (wlG.ax === 'x') addCollider({ x0: ga0, y0: Ytop, z0: lineG - tA / 2, x1: ga1, y1: Ytop + cbh, z1: lineG + tA / 2 }, LAYERS.BUILDING, null);
              else addCollider({ x0: lineG - tA / 2, y0: Ytop, z0: ga0, x1: lineG + tA / 2, y1: Ytop + cbh, z1: ga1 }, LAYERS.BUILDING, null);
            }
            // графити на целых фронтонах
            if (gfrac >= 0.72 && rr() < 0.6) {
              var gpw = Math.min(2.4, shortSpan - 1.0), gph = Math.min(1.15, gpw * 0.48);
              addGraffiti(wlG, gam, Ytop + HK * 0.52, gpw, gph, wlG.line, t);
            }
          }
        }
        // скаты крыши (ржавый гофролист), вдоль конька — сегменты с обрушением
        var Yeave = Ytop + HK - 0.06;
        var halfSp = shortSpan / 2 + OVER;
        var dYr = Yridge - Yeave;
        var sLen = Math.hypot(halfSp, dYr);
        var nSeg = Math.max(2, Math.round((longSpan + 2 * OVER) / 3.2));
        var segL = (longSpan + 2 * OVER) / nSeg;
        var along0 = (ridgeAlongX ? px : pz) - longSpan / 2 - OVER;
        var perpC = ridgeAlongX ? pz : px;
        for (var rs = 0; rs < 2; rs++) {
          var sgn = rs === 0 ? -1 : 1;
          for (var sg = 0; sg < nSeg; sg++) {
            if (rr() < dmgA * 0.85) continue;
            var al0 = along0 + sg * segL, al1 = al0 + segL;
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
          }
        }
        // невидимые «карнизы» вдоль длинных стен: нельзя запрыгнуть/провалиться сквозь скат
        for (var sc = 0; sc < 2; sc++) {
          var wlC = ridgeAlongX ? walls[sc] : walls[2 + sc];
          var lineC = wlC.line + wlC.out * 0.1;
          var cth = t + 0.3;
          var cy0 = Ytop + HK - 0.05, cy1 = Ytop + HK + 0.45;
          if (wlC.ax === 'x') addCollider({ x0: wlC.a0 - OVER, y0: cy0, z0: lineC - cth / 2, x1: wlC.a0 + wlC.L + OVER, y1: cy1, z1: lineC + cth / 2 }, LAYERS.BUILDING, { noCover: true });
          else addCollider({ x0: lineC - cth / 2, y0: cy0, z0: wlC.a0 - OVER, x1: lineC + cth / 2, y1: cy1, z1: wlC.a0 + wlC.L + OVER }, LAYERS.BUILDING, { noCover: true });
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
        floors: nStoreys, storeys: nStoreys, attic: hasAttic,
        top: roofTopY, levels: nLevels,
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
