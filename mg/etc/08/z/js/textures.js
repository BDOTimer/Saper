// ============================================================
//  Полностью процедурные текстуры (canvas) и материалы.
//  Ни одного внешнего ассета — всё рисуется кодом при старте.
//  Текстуры стен/полов бесшовные (RepeatWrapping), графити и
//  листва — с alpha-test и ClampToEdge. Метрический размер тайла
//  в метрах хранится в lib.tiles: геометрия города раскладывает
//  UV по мировым координатам, поэтому рисунок кладки не плывёт.
// ============================================================
window.Mat = (function () {
  var T = null, lib = null;

  function hsl(h, s, l, a) {
    return 'hsla(' + (h * 360).toFixed(0) + ',' + (s * 100).toFixed(0) + '%,' + (l * 100).toFixed(0) + '%,' + (a === undefined ? 1 : a) + ')';
  }

  // Квадратная бесшовная текстура
  function cv(size, fn) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    fn(g, size);
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    t.encoding = T.sRGBEncoding;
    return t;
  }
  // Текстура произвольного размера (для графити/листвы — ClampToEdge)
  function cvR(w, h, fn) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    fn(g, w, h);
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
    t.anisotropy = 4;
    t.encoding = T.sRGBEncoding;
    return t;
  }
  function speck(g, s, r, n, col0, col1, rMin, rMax, a) {
    for (var i = 0; i < n; i++) {
      var c0 = col0 + (col1 - col0) * r() | 0;
      g.fillStyle = 'rgba(' + c0 + ',' + c0 + ',' + c0 + ',' + a + ')';
      var rr = rMin + r() * (rMax - rMin);
      g.beginPath();
      g.arc(r() * s, r() * s, rr, 0, 6.283);
      g.fill();
    }
  }
  function stains(g, s, r, n, dark, a) {
    for (var i = 0; i < n; i++) {
      var x = r() * s, y = r() * s, rr = s * (0.05 + r() * 0.18);
      var gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, 'rgba(20,16,12,' + (a * dark) + ')');
      gr.addColorStop(1, 'rgba(20,16,12,0)');
      g.fillStyle = gr;
      g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
  }
  function blobs(g, s, r, n, col, rMin, rMax, aMin, aMax) {
    for (var i = 0; i < n; i++) {
      var x = r() * s, y = r() * s, rr = s * (rMin + r() * (rMax - rMin));
      var a = aMin + r() * (aMax - aMin);
      var gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, col.replace('%A', a.toFixed(3)));
      gr.addColorStop(1, col.replace('%A', '0'));
      g.fillStyle = gr;
      g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
  }
  // Вертикальные потёки (грязь/ржавчина/вода)
  function drips(g, s, r, n, col, wMin, wMax, hMin, hMax, a0, a1) {
    function one(x, y, w, len, a) {
      var gr = g.createLinearGradient(0, y, 0, y + len);
      gr.addColorStop(0, 'rgba(' + col + ',' + a + ')');
      gr.addColorStop(1, 'rgba(' + col + ',0)');
      g.fillStyle = gr;
      g.fillRect(x - w / 2, y, w, len);
    }
    for (var i = 0; i < n; i++) {
      var x = r() * s, y = r() * s, len = s * (hMin + r() * (hMax - hMin)), w = wMin + r() * (wMax - wMin);
      var a = a0 + r() * (a1 - a0);
      one(x, y, w, len, a);
      // копия с переносом через верх/низ для бесшовности
      if (y + len > s) one(x, y - s, w, len, a);
    }
  }
  function cracks(g, s, r, n, w, col) {
    g.strokeStyle = col; g.lineWidth = w;
    g.lineCap = 'round';
    for (var i = 0; i < n; i++) {
      var x = r() * s, y = r() * s;
      g.beginPath(); g.moveTo(x, y);
      var steps = 4 + (r() * 6 | 0), a = r() * 6.28;
      for (var k = 0; k < steps; k++) {
        a += (r() - 0.5) * 1.6;
        var len = s * (0.02 + r() * 0.06);
        x += Math.cos(a) * len; y += Math.sin(a) * len;
        g.lineTo(x, y);
      }
      g.stroke();
      if (r() < 0.5) {
        // ответвление
        g.beginPath(); g.moveTo(x, y);
        g.lineTo(x + (r() - 0.5) * s * 0.08, y + (r() - 0.1) * s * 0.08);
        g.stroke();
      }
    }
  }

  // ---------------- кирпичная кладка ----------------
  // Рисует бесшовную кладку (cols×rows кирпичей, перевязка в полкирпича)
  function drawBricks(g, W, H, r, o) {
    var cols = o.cols, rows = o.rows, gap = o.gap;
    var bw = W / cols, bh = H / rows;
    g.fillStyle = o.mortar; g.fillRect(0, 0, W, H);
    for (var i = 0; i < 420; i++) {
      var v = 90 + (r() * 70 | 0);
      g.fillStyle = 'rgba(' + v + ',' + (v - 7) + ',' + (v - 15) + ',0.28)';
      g.fillRect(r() * W, r() * H, 1 + r() * 5, 1 + r() * 2);
    }
    for (var row = 0; row < rows; row++) {
      var off = (row % 2) ? bw * 0.5 : 0;
      for (var col = -1; col < cols; col++) {
        var x = col * bw + off + gap * 0.5;
        var y = row * bh + gap * 0.5;
        var w = bw - gap, h = bh - gap;
        if (r() < (o.miss || 0.012)) {
          // выпавший кирпич — тёмная ниша
          g.fillStyle = o.hole || 'rgba(20,16,13,0.88)';
          g.fillRect(x, y, w, h);
          g.fillStyle = 'rgba(0,0,0,0.35)';
          g.fillRect(x, y, w, 2); g.fillRect(x, y, 2, h);
          g.fillStyle = 'rgba(255,240,220,0.08)';
          g.fillRect(x, y + h - 1.5, w, 1.5);
          continue;
        }
        var hue = o.hue[0] + r() * (o.hue[1] - o.hue[0]);
        var sat = o.sat[0] + r() * (o.sat[1] - o.sat[0]);
        var lig = o.lig[0] + r() * (o.lig[1] - o.lig[0]);
        if (r() < (o.dark || 0.14)) lig *= 0.74;
        if (r() < (o.light || 0.08)) lig *= 1.14;
        // редкий кирпич другого оттенка (пережог/недожог)
        if (r() < 0.07) { hue += 0.02; sat *= 0.8; }
        g.fillStyle = hsl(hue, sat, lig);
        g.fillRect(x, y, w, h);
        // объём: светлая грань сверху/слева, тень снизу/справа
        g.fillStyle = 'rgba(255,240,220,0.10)';
        g.fillRect(x, y, w, 1.6); g.fillRect(x, y, 1.4, h);
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.fillRect(x, y + h - 1.9, w, 1.9); g.fillRect(x + w - 1.4, y, 1.4, h);
        // пятна и сколы
        if (r() < 0.3) {
          g.fillStyle = 'rgba(0,0,0,' + (0.07 + r() * 0.13).toFixed(3) + ')';
          g.fillRect(x + r() * w * 0.5, y + r() * h * 0.4, w * (0.2 + r() * 0.35), h * (0.25 + r() * 0.4));
        }
        if (r() < 0.12) {
          g.fillStyle = 'rgba(235,222,205,0.22)';
          g.fillRect(x + r() * w * 0.4, y + r() * h * 0.3, 3 + r() * 6, 1.5 + r() * 2.5);
        }
        // высолы (белёсый налёт)
        if (r() < 0.05) {
          g.fillStyle = 'rgba(225,220,205,0.16)';
          g.fillRect(x + r() * w * 0.3, y + h * 0.55, w * (0.3 + r() * 0.4), h * 0.4);
        }
      }
    }
  }

  // ---------------- штукатурка с отбитыми кусками ----------------
  // Внутри скола проступает кирпичная кладка; параметры кладки — o.brick
  function chipStucco(g, s, r, cx, cy, rad, o) {
    var n = 10 + (r() * 5 | 0), pts = [], k;
    for (k = 0; k < n; k++) {
      var a = k / n * 6.283;
      var rr = rad * (0.62 + r() * 0.42) * (0.8 + 0.3 * Math.abs(Math.cos(a * 1.5 + 0.6)));
      pts.push([cx + Math.cos(a) * rr * 1.3, cy + Math.sin(a) * rr]);
    }
    function path(scale) {
      g.beginPath();
      for (k = 0; k < n; k++) {
        var p = pts[k];
        var x = cx + (p[0] - cx) * scale, y = cy + (p[1] - cy) * scale;
        if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
    }
    g.save();
    // тень отставшего края (снаружи скола, снизу-справа)
    path(1.07);
    g.fillStyle = 'rgba(25,20,14,0.42)';
    g.fill();
    // скорлупа: светлая кромка штукатурки
    path(1.0);
    g.strokeStyle = 'rgba(250,240,222,0.42)'; g.lineWidth = 4; g.stroke();
    g.strokeStyle = 'rgba(22,17,12,0.55)'; g.lineWidth = 1.3; g.stroke();
    // внутренность: кирпичная кладка
    path(0.97);
    g.clip();
    var br = o.brick;
    var bw = s / br.cols, bh = s / br.rows;
    g.fillStyle = br.mortar;
    g.fillRect(cx - rad * 2.2, cy - rad * 2.2, rad * 4.4, rad * 4.4);
    var r0 = Math.floor((cy - rad * 1.5) / bh), r1 = Math.ceil((cy + rad * 1.5) / bh);
    var c0 = Math.floor((cx - rad * 1.9) / bw), c1 = Math.ceil((cx + rad * 1.9) / bw);
    for (var row = r0; row <= r1; row++) {
      var off = (row % 2) ? bw * 0.5 : 0;
      for (var col = c0; col <= c1; col++) {
        if (r() < br.miss) continue;
        var hue = br.hue[0] + r() * (br.hue[1] - br.hue[0]);
        var sat = br.sat[0] + r() * (br.sat[1] - br.sat[0]);
        var lig = br.lig[0] + r() * (br.lig[1] - br.lig[0]);
        if (r() < 0.18) lig *= 0.74;
        g.fillStyle = hsl(hue, sat, lig);
        g.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
        g.fillStyle = 'rgba(0,0,0,0.2)';
        g.fillRect(col * bw + off + 2, row * bh + bh - 3.2, bw - 4, 1.6);
      }
    }
    // тень под верхним краем скола (глубина ниши)
    var sh = g.createLinearGradient(0, cy - rad, 0, cy + rad);
    sh.addColorStop(0, 'rgba(0,0,0,0.42)');
    sh.addColorStop(0.35, 'rgba(0,0,0,0.05)');
    sh.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = sh;
    g.fillRect(cx - rad * 2, cy - rad * 2, rad * 4, rad * 4);
    g.restore();
    // трещинки-лучи от скола
    g.strokeStyle = 'rgba(30,24,18,0.5)'; g.lineWidth = 1.2;
    var nt = 2 + (r() * 3 | 0);
    for (var t = 0; t < nt; t++) {
      var ta = r() * 6.28, ax = cx + Math.cos(ta) * rad * 1.25, ay = cy + Math.sin(ta) * rad * 1.05;
      g.beginPath(); g.moveTo(ax, ay);
      for (var seg = 0; seg < 4; seg++) {
        ta += (r() - 0.5) * 0.9;
        ax += Math.cos(ta) * (6 + r() * 14); ay += Math.sin(ta) * (6 + r() * 14);
        g.lineTo(ax, ay);
      }
      g.stroke();
    }
  }

  function plasterTex(seedV, o) {
    return cv(512, function (g, s) {
      var r = window.RNG.mulberry32(seedV);
      g.fillStyle = o.base; g.fillRect(0, 0, s, s);
      // разводы и мазки штукатурки
      blobs(g, s, r, 70, 'rgba(255,248,232,%A)', 0.08, 0.28, 0.05, 0.13);
      blobs(g, s, r, 70, 'rgba(40,32,22,%A)', 0.08, 0.3, 0.05, 0.13);
      blobs(g, s, r, 22, o.tint + ',%A)', 0.1, 0.26, 0.07, 0.16);
      // мелкая зернистость
      speck(g, s, r, 2400, 80, 185, 0.6, 2.2, 0.12);
      // мазки кисти/тёрки
      for (var i = 0; i < 90; i++) {
        var x = r() * s, y = r() * s, len = 30 + r() * 90, a = (r() - 0.5) * 0.9 + Math.PI / 2;
        g.strokeStyle = r() < 0.5 ? 'rgba(255,250,236,0.07)' : 'rgba(30,24,18,0.07)';
        g.lineWidth = 3 + r() * 9;
        g.beginPath(); g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a + 0.4) * len * 0.5, y + Math.sin(a + 0.4) * len * 0.5,
          x + Math.cos(a) * len, y + Math.sin(a) * len);
        g.stroke();
      }
      // потёки грязи сверху
      drips(g, s, r, 16, '38,30,22', 2, 9, 0.1, 0.42, 0.18, 0.32);
      // общая запылённость низа и закопчённость
      stains(g, s, r, 20, 0.7, 0.32);
      cracks(g, s, r, 7, 1.4, 'rgba(34,27,20,0.55)');
      cracks(g, s, r, 4, 0.8, 'rgba(34,27,20,0.4)');
      // отбитые куски штукатурки (не задевают швы тайла; мелкие — чтобы
      // пятна кирпича не читались как регулярный узор на фасаде)
      var chips = 1 + (r() * 3 | 0);
      for (var c = 0; c < chips; c++) {
        var cx = s * (0.2 + r() * 0.6), cy = s * (0.2 + r() * 0.6);
        chipStucco(g, s, r, cx, cy, s * (0.045 + r() * 0.06), o);
      }
      // мелкие сколы у нижней части (редко)
      if (o.extra) o.extra(g, s, r);
    });
  }

  function build() {
    T = window.THREE;

    // ============ КЛАДКА / СТЕНЫ ============
    var brickRedOpts = {
      cols: 8, rows: 26, gap: 3.2, mortar: '#857c70',
      hue: [0.012, 0.055], sat: [0.38, 0.62], lig: [0.27, 0.43],
      miss: 0.018, dark: 0.15, light: 0.08
    };
    var texBrickRed = cv(512, function (g, s) {
      var r = window.RNG.mulberry32(201);
      drawBricks(g, s, s, r, brickRedOpts);
      // копоть и грязь
      blobs(g, s, r, 26, 'rgba(18,14,10,%A)', 0.12, 0.4, 0.12, 0.3);
      drips(g, s, r, 14, '30,24,18', 3, 12, 0.12, 0.4, 0.18, 0.32);
      speck(g, s, r, 900, 40, 190, 0.6, 2, 0.1);
      cracks(g, s, r, 4, 1.6, 'rgba(22,16,12,0.55)');
    });

    var brickWhiteOpts = {
      cols: 8, rows: 26, gap: 3.2, mortar: '#9a9489',
      hue: [0.08, 0.14], sat: [0.05, 0.17], lig: [0.56, 0.73],
      miss: 0.015, dark: 0.12, light: 0.06
    };
    var texBrickWhite = cv(512, function (g, s) {
      var r = window.RNG.mulberry32(202);
      drawBricks(g, s, s, r, brickWhiteOpts);
      blobs(g, s, r, 30, 'rgba(70,60,45,%A)', 0.1, 0.36, 0.1, 0.26);
      blobs(g, s, r, 14, 'rgba(30,24,18,%A)', 0.1, 0.3, 0.12, 0.24);
      drips(g, s, r, 18, '46,38,28', 2, 10, 0.1, 0.42, 0.16, 0.3);
      speck(g, s, r, 700, 70, 200, 0.6, 2, 0.1);
      cracks(g, s, r, 5, 1.5, 'rgba(40,32,24,0.5)');
    });

    // кладка внутри сколов в масштабе кирпича (тайл штукатурки 3.4 м: 13×42 кирпича ~0.26×0.08 м)
    var plasterBrick = { cols: 13, rows: 42, mortar: '#857c70', hue: [0.015, 0.05], sat: [0.4, 0.6], lig: [0.27, 0.42], miss: 0.03 };
    var texPlasterOchre = plasterTex(203, {
      base: '#b09467', tint: 'rgba(196,158,92', extra: null,
      brick: plasterBrick
    });
    var texPlasterGrey = plasterTex(204, {
      base: '#98968f', tint: 'rgba(170,166,156',
      brick: plasterBrick
    });
    var texPlasterGreen = plasterTex(205, {
      base: '#87957f', tint: 'rgba(126,148,118',
      brick: plasterBrick
    });

    var texStone = cv(512, function (g, s) {
      var r = window.RNG.mulberry32(206);
      g.fillStyle = '#4f4a43'; g.fillRect(0, 0, s, s);
      function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
      function trace(P, dx, dy) {
        g.beginPath();
        var m0 = mid(P[7], P[0]);
        g.moveTo(m0[0] + dx, m0[1] + dy);
        for (var i = 0; i < 8; i++) {
          var p = P[i], n = P[(i + 1) % 8], m = mid(p, n);
          g.quadraticCurveTo(p[0] + dx, p[1] + dy, m[0] + dx, m[1] + dy);
        }
        g.closePath();
      }
      var y = 0;
      while (y < s - 0.5) {
        var rh = s * (0.135 + r() * 0.105);
        if (s - (y + rh) < s * 0.085) rh = s - y;
        var x = -r() * s * 0.28;
        while (x < s - 1) {
          var sw = s * (0.13 + r() * 0.23);
          var sx = x + 3, sy = y + 3, w = sw - 6, h = rh - 6;
          var hue = 0.065 + r() * 0.06, sat = 0.04 + r() * 0.12, lig = 0.34 + r() * 0.2;
          if (r() < 0.16) lig *= 0.78;
          if (r() < 0.12) { hue -= 0.03; sat += 0.08; }
          // неровный контур камня (общий для копий при переносе)
          var jx = w * 0.14, jy = h * 0.18;
          var P = [
            [sx + jx * r(), sy + jy * r()],
            [sx + w * 0.5 + (r() - 0.5) * jx, sy + jy * r()],
            [sx + w - jx * r(), sy + jy * r()],
            [sx + w - jx * r(), sy + h * 0.5 + (r() - 0.5) * jy],
            [sx + w - jx * r(), sy + h - jy * r()],
            [sx + w * 0.5 + (r() - 0.5) * jx, sy + h - jy * r()],
            [sx + jx * r(), sy + h - jy * r()],
            [sx + jx * r(), sy + h * 0.5 + (r() - 0.5) * jy]
          ];
          var shifts = [0];
          if (sx + w > s) shifts.push(-s);
          if (sx < 0) shifts.push(s);
          var sp = [];
          for (var q = 0; q < 6; q++) sp.push([r(), r(), r()]);
          for (var si = 0; si < shifts.length; si++) {
            var dx = shifts[si];
            trace(P, dx, 0);
            var gr = g.createLinearGradient(sx, sy, sx + w, sy + h);
            gr.addColorStop(0, hsl(hue, sat, lig * 1.24));
            gr.addColorStop(0.5, hsl(hue, sat, lig));
            gr.addColorStop(1, hsl(hue, sat, lig * 0.64));
            g.fillStyle = gr; g.fill();
            g.strokeStyle = 'rgba(16,13,10,0.6)'; g.lineWidth = 2.5; g.stroke();
            // блик сверху-слева
            g.save(); trace(P, dx, 0); g.clip();
            g.strokeStyle = 'rgba(255,248,232,0.16)'; g.lineWidth = 4;
            g.beginPath(); g.moveTo(sx + dx + 4, sy + 8); g.lineTo(sx + dx + w - 6, sy + 8 + (r() - 0.5) * 4); g.stroke();
            for (var k = 0; k < sp.length; k++) {
              g.fillStyle = sp[k][2] < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,245,225,0.12)';
              g.beginPath();
              g.arc(sx + dx + 6 + sp[k][0] * (w - 12), sy + 6 + sp[k][1] * (h - 12), 1.5 + sp[k][2] * 5, 0, 6.283);
              g.fill();
            }
            g.restore();
          }
          x += sw;
        }
        y += rh;
      }
      blobs(g, s, r, 24, 'rgba(22,18,14,%A)', 0.1, 0.34, 0.12, 0.28);
      drips(g, s, r, 12, '36,30,22', 2, 8, 0.1, 0.36, 0.15, 0.28);
      cracks(g, s, r, 5, 1.4, 'rgba(14,12,9,0.5)');
    });

    var texConcrete = cv(512, function (g, s) {
      var r = window.RNG.mulberry32(207);
      g.fillStyle = '#8d8a83'; g.fillRect(0, 0, s, s);
      blobs(g, s, r, 80, 'rgba(165,160,150,%A)', 0.06, 0.24, 0.06, 0.16);
      blobs(g, s, r, 80, 'rgba(60,56,50,%A)', 0.06, 0.26, 0.06, 0.18);
      blobs(g, s, r, 16, 'rgba(120,108,88,%A)', 0.08, 0.24, 0.08, 0.16);
      speck(g, s, r, 3000, 80, 180, 0.6, 2.4, 0.16);
      // поры (мелкие воздушные пузыри)
      for (var p = 0; p < 90; p++) {
        var px = r() * s, py = r() * s, pr = 0.8 + r() * 1.8;
        g.fillStyle = 'rgba(35,32,28,0.5)';
        g.beginPath(); g.arc(px, py, pr, 0, 6.283); g.fill();
        g.fillStyle = 'rgba(225,220,210,0.22)';
        g.beginPath(); g.arc(px + 0.6, py + 0.8, pr * 0.8, 0, 6.283); g.fill();
      }
      // швы опалубки: щиты 1.2×1.2 м (тайл 2.4 м)
      for (var k = 0; k <= 2; k++) {
        var c = k * s / 2;
        g.strokeStyle = 'rgba(38,35,31,0.55)'; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(c, 0); g.lineTo(c, s); g.stroke();
        g.beginPath(); g.moveTo(0, c); g.lineTo(s, c); g.stroke();
        g.strokeStyle = 'rgba(220,214,202,0.2)'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(c + 2.2, 0); g.lineTo(c + 2.2, s); g.stroke();
        g.beginPath(); g.moveTo(0, c + 2.2); g.lineTo(s, c + 2.2); g.stroke();
      }
      // отверстия от стяжек (по 4 на щит)
      for (var py2 = 0; py2 < 2; py2++) for (var px2 = 0; px2 < 2; px2++) {
        var ox = px2 * s / 2, oy = py2 * s / 2;
        var holes = [[24, 24], [s / 2 - 24, 24], [24, s / 2 - 24], [s / 2 - 24, s / 2 - 24]];
        for (var hi = 0; hi < holes.length; hi++) {
          var hx = ox + holes[hi][0], hy = oy + holes[hi][1];
          var gr = g.createRadialGradient(hx, hy, 0, hx, hy, 10);
          gr.addColorStop(0, 'rgba(14,12,10,0.92)');
          gr.addColorStop(0.4, 'rgba(28,25,22,0.78)');
          gr.addColorStop(0.62, 'rgba(205,198,186,0.28)');
          gr.addColorStop(1, 'rgba(205,198,186,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(hx, hy, 10, 0, 6.283); g.fill();
          // потёк под отверстием
          var gd = g.createLinearGradient(0, hy + 4, 0, hy + 4 + 26 + r() * 40);
          gd.addColorStop(0, 'rgba(110,64,36,0.4)');
          gd.addColorStop(1, 'rgba(110,64,36,0)');
          g.fillStyle = gd; g.fillRect(hx - 2.5, hy + 4, 5, 30 + r() * 40);
        }
      }
      drips(g, s, r, 22, '42,34,26', 2, 10, 0.08, 0.4, 0.14, 0.28);
      stains(g, s, r, 16, 0.6, 0.3);
      cracks(g, s, r, 6, 1.5, 'rgba(34,31,27,0.55)');
    });

    // ============ ГРУНТ / ПЕСОК / КАМЕНЬ-ОБЛОМКИ ============
    var texDirt = cv(512, function (g, s) {
      var r = window.RNG.mulberry32(103);
      g.fillStyle = '#8a7760'; g.fillRect(0, 0, s, s);
      // крупные пятна грунта
      for (var i = 0; i < 900; i++) {
        var sh = r();
        g.fillStyle = sh > 0.5 ? 'rgba(160,140,110,0.30)' : 'rgba(88,72,54,0.34)';
        var x = r() * s, y = r() * s, rr = 2 + r() * 28;
        g.beginPath(); g.arc(x, y, rr, 0, 6.283); g.fill();
      }
      // сухие трещины-такыры
      cracks(g, s, r, 14, 1.3, 'rgba(52,42,30,0.42)');
      cracks(g, s, r, 10, 0.8, 'rgba(200,182,150,0.12)');
      // камешки и комья
      for (var k = 0; k < 240; k++) {
        var px = r() * s, py = r() * s, pr = 1 + r() * 4.5;
        var v = 80 + r() * 80 | 0;
        g.fillStyle = 'rgba(' + v + ',' + (v - 8) + ',' + (v - 18) + ',0.55)';
        g.beginPath(); g.ellipse(px, py, pr, pr * (0.6 + r() * 0.4), r() * 3.14, 0, 6.283); g.fill();
        g.fillStyle = 'rgba(235,222,196,0.18)';
        g.beginPath(); g.arc(px - pr * 0.25, py - pr * 0.25, pr * 0.5, 0, 6.283); g.fill();
      }
      speck(g, s, r, 2200, 60, 170, 0.5, 2, 0.24);
      stains(g, s, r, 22, 0.55, 0.3);
    });

    var texRubble = cv(512, function (g, s) {
      var r = window.RNG.mulberry32(104);
      g.fillStyle = '#8d877f'; g.fillRect(0, 0, s, s);
      stains(g, s, r, 18, 0.65, 0.38);
      for (var i = 0; i < 1500; i++) {
        var v = 105 + r() * 100 | 0;
        var w = r() * 18 + 3, h = r() * 12 + 2;
        g.save();
        g.translate(r() * s, r() * s);
        g.rotate(r() * 6.283);
        g.fillStyle = 'rgba(' + v + ',' + (v - 4) + ',' + (v - 11) + ',' + (0.55 + r() * 0.45).toFixed(2) + ')';
        g.fillRect(-w / 2, -h / 2, w, h);
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.fillRect(-w / 2, h / 2 - 1.5, w, 1.5);
        g.fillStyle = 'rgba(255,246,230,0.16)';
        g.fillRect(-w / 2, -h / 2, w, 1.2);
        g.restore();
      }
      // пыль и кирпичная крошка
      for (var j = 0; j < 260; j++) {
        g.fillStyle = 'rgba(' + (130 + r() * 60 | 0) + ',' + (60 + r() * 30 | 0) + ',' + (40 + r() * 20 | 0) + ',' + (0.35 + r() * 0.35).toFixed(2) + ')';
        g.beginPath(); g.arc(r() * s, r() * s, 1 + r() * 4, 0, 6.283); g.fill();
      }
      speck(g, s, r, 1200, 60, 190, 0.5, 1.8, 0.18);
    });

    var texSand = cv(512, function (g, s) {
      var r = window.RNG.mulberry32(303);
      g.fillStyle = '#b7a17b'; g.fillRect(0, 0, s, s);
      blobs(g, s, r, 60, 'rgba(214,196,158,%A)', 0.08, 0.3, 0.08, 0.2);
      blobs(g, s, r, 50, 'rgba(120,100,72,%A)', 0.08, 0.28, 0.08, 0.18);
      // ветровая рябь: гребни (свет) и ложбины (тень), периодична по обеим осям
      var kx = 3, ky = 22, amp = 7;
      for (var pass = 0; pass < 2; pass++) {
        g.strokeStyle = pass === 0 ? 'rgba(255,240,212,0.17)' : 'rgba(72,56,36,0.16)';
        g.lineWidth = pass === 0 ? 2.4 : 3.4;
        for (var j = -1; j <= ky; j++) {
          var y0 = j / ky * s + (pass === 0 ? -3 : 3);
          g.beginPath();
          for (var x = 0; x <= s; x += 8) {
            var y = y0 + Math.sin(x / s * 6.2832 * kx + j * (6.2832 * 3 / ky)) * amp
              + Math.sin(x / s * 6.2832 * (kx * 2) + j * (6.2832 * 5 / ky)) * amp * 0.35;
            if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
          }
          g.stroke();
        }
      }
      speck(g, s, r, 2600, 120, 225, 0.5, 1.6, 0.22);
      // мелкая галька
      for (var k = 0; k < 70; k++) {
        var px = r() * s, py = r() * s, pr = 1 + r() * 3;
        g.fillStyle = 'rgba(92,78,58,0.6)';
        g.beginPath(); g.ellipse(px, py, pr, pr * 0.7, r() * 3, 0, 6.283); g.fill();
        g.fillStyle = 'rgba(238,224,196,0.3)';
        g.beginPath(); g.arc(px - pr * 0.3, py - pr * 0.3, pr * 0.45, 0, 6.283); g.fill();
      }
      stains(g, s, r, 10, 0.4, 0.14);
    });

    // ============ КРОВЛЯ (гофрированный ржавый металл) ============
    var texRoofMetal = cv(512, function (g, s) {
      var r = window.RNG.mulberry32(304);
      var ribs = 16, rw = s / ribs;
      for (var i = 0; i < ribs; i++) {
        var x0 = i * rw;
        var gr = g.createLinearGradient(x0, 0, x0 + rw, 0);
        gr.addColorStop(0.0, '#3a3e44');
        gr.addColorStop(0.16, '#7c8189');
        gr.addColorStop(0.36, '#9ba1a9');
        gr.addColorStop(0.54, '#6b7077');
        gr.addColorStop(0.8, '#42464c');
        gr.addColorStop(1.0, '#3a3e44');
        g.fillStyle = gr; g.fillRect(x0, 0, rw + 0.6, s);
      }
      // ржавчина: пятна
      for (var k = 0; k < 300; k++) {
        var x = r() * s, y = r() * s, rr = 3 + r() * 24;
        var o = 0.12 + r() * 0.36;
        var gr2 = g.createRadialGradient(x, y, 0, x, y, rr);
        gr2.addColorStop(0, 'rgba(' + (118 + r() * 55 | 0) + ',' + (50 + r() * 32 | 0) + ',' + (20 + r() * 18 | 0) + ',' + o.toFixed(3) + ')');
        gr2.addColorStop(1, 'rgba(90,45,20,0)');
        g.fillStyle = gr2; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      }
      // потёки ржавчины вниз по скату
      drips(g, s, r, 30, '116,50,20', 2, 8, 0.08, 0.36, 0.25, 0.5);
      // стыки листов (поперёк рёбер, через каждые 1 м) и болты
      for (var sj = 0; sj < 2; sj++) {
        var y0 = sj * s / 2;
        g.fillStyle = 'rgba(12,12,15,0.6)'; g.fillRect(0, y0 - 1.5, s, 3);
        g.fillStyle = 'rgba(205,210,220,0.2)'; g.fillRect(0, y0 + 1.8, s, 1.5);
        for (var b = 0; b < ribs; b++) {
          var bx = (b + 0.32) * rw;
          g.fillStyle = 'rgba(18,18,20,0.75)';
          g.beginPath(); g.arc(bx, y0 + 9, 2.2, 0, 6.283); g.fill();
          g.fillStyle = 'rgba(170,150,120,0.35)';
          g.beginPath(); g.arc(bx + 0.6, y0 + 9.6, 1, 0, 6.283); g.fill();
        }
      }
      speck(g, s, r, 900, 40, 150, 0.5, 1.6, 0.12);
      cracks(g, s, r, 4, 1.2, 'rgba(20,20,22,0.45)');
    });

    // ============ ПРОЧИЕ ПОВЕРХНОСТИ (без изменений по смыслу) ============
    var texAsphaltLines = cv(512, function (g, s) {
      var r = window.RNG.mulberry32(106);
      g.fillStyle = '#3b3b3d'; g.fillRect(0, 0, s, s);
      speck(g, s, r, 3200, 40, 110, 0.6, 2.4, 0.28);
      stains(g, s, r, 26, 0.9, 0.5);
      cracks(g, s, r, 6, 1.6, 'rgba(12,12,13,0.8)');
      // выцветшая прерывистая разметка (v — вдоль дороги)
      g.fillStyle = 'rgba(176,166,127,0.4)';
      for (var y = 0; y < s; y += s / 4) {
        if (r() < 0.75) g.fillRect(s / 2 - 5, y + 10, 10, s / 8);
      }
      stains(g, s, r, 8, 1.1, 0.45);
    });
    var texWood = cv(256, function (g, s) {
      var r = window.RNG.mulberry32(107);
      g.fillStyle = '#6d5539'; g.fillRect(0, 0, s, s);
      for (var i = 0; i < 40; i++) {
        g.strokeStyle = 'rgba(' + (60 + r() * 50 | 0) + ',' + (45 + r() * 35 | 0) + ',' + (25 + r() * 25 | 0) + ',' + (0.4 + r() * 0.4) + ')';
        g.lineWidth = 1 + r() * 3;
        var x = r() * s;
        g.beginPath(); g.moveTo(x, 0);
        g.bezierCurveTo(x + (r() - 0.5) * 14, s * 0.33, x + (r() - 0.5) * 14, s * 0.66, x + (r() - 0.5) * 10, s);
        g.stroke();
      }
      for (var k = 0; k < 3; k++) {
        var x2 = r() * s, y2 = r() * s;
        g.fillStyle = 'rgba(45,32,18,0.8)';
        g.beginPath(); g.ellipse(x2, y2, 4 + r() * 4, 7 + r() * 6, 0, 0, 6.283); g.fill();
      }
    });
    var texBark = cv(256, function (g, s) {
      var r = window.RNG.mulberry32(108);
      g.fillStyle = '#54463a'; g.fillRect(0, 0, s, s);
      // продольные борозды коры
      for (var i = 0; i < 90; i++) {
        var x = r() * s;
        var dark = r() < 0.55;
        g.strokeStyle = dark ? 'rgba(22,16,12,' + (0.45 + r() * 0.45).toFixed(2) + ')' : 'rgba(128,108,84,' + (0.25 + r() * 0.35).toFixed(2) + ')';
        g.lineWidth = 1 + r() * 5;
        g.beginPath(); g.moveTo(x, -4);
        for (var y = 0; y < s + 8; y += 14) g.lineTo(x + Math.sin(y * 0.11 + i * 1.7) * 6 + (r() - 0.5) * 3, y);
        g.stroke();
      }
      // горизонтальные трещины и чечевички
      for (var t = 0; t < 26; t++) {
        g.strokeStyle = 'rgba(18,13,10,0.6)'; g.lineWidth = 1.2 + r() * 1.5;
        var tx = r() * s, ty = r() * s, tl = 8 + r() * 22;
        g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + tl, ty + (r() - 0.5) * 5); g.stroke();
      }
      for (var k = 0; k < 5; k++) {
        var kx = r() * s, ky = r() * s;
        g.fillStyle = 'rgba(20,14,10,0.85)';
        g.beginPath(); g.ellipse(kx, ky, 3 + r() * 4, 6 + r() * 7, 0, 0, 6.283); g.fill();
        g.strokeStyle = 'rgba(130,110,86,0.4)'; g.lineWidth = 2;
        g.beginPath(); g.ellipse(kx, ky, 5 + r() * 4, 8 + r() * 8, 0, 0, 6.283); g.stroke();
      }
      // лишайник
      for (var l = 0; l < 26; l++) {
        g.fillStyle = 'rgba(' + (140 + r() * 35 | 0) + ',' + (148 + r() * 30 | 0) + ',' + (110 + r() * 25 | 0) + ',' + (0.18 + r() * 0.2).toFixed(2) + ')';
        g.beginPath(); g.arc(r() * s, r() * s, 2 + r() * 9, 0, 6.283); g.fill();
      }
    });
    var texGrass = cv(128, function (g, s) {
      g.clearRect(0, 0, s, s);
      var r = window.RNG.mulberry32(109);
      for (var i = 0; i < 9; i++) {
        var x = 14 + r() * (s - 28);
        var h = s * (0.55 + r() * 0.45);
        var bend = (r() - 0.5) * 34;
        var brn = r() < 0.35;
        var cr = brn ? 92 + r() * 22 : 84 + r() * 22;
        var cg = brn ? 80 + r() * 18 : 92 + r() * 20;
        var cb = brn ? 64 + r() * 16 : 74 + r() * 18;
        g.strokeStyle = 'rgba(' + (cr | 0) + ',' + (cg | 0) + ',' + (cb | 0) + ',' + (0.85 + r() * 0.15) + ')';
        g.lineWidth = 2.4 + r() * 2.2;
        g.beginPath(); g.moveTo(x, s);
        g.quadraticCurveTo(x + bend * 0.4, s - h * 0.6, x + bend, s - h);
        g.stroke();
      }
    });
    var texPaper = cv(64, function (g, s) {
      var r = window.RNG.mulberry32(110);
      g.fillStyle = '#cfc7b4'; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(120,110,90,0.35)';
      g.fillRect(0, s * (0.3 + r() * 0.4), s, 2);
      g.strokeStyle = 'rgba(70,65,55,0.5)';
      for (var i = 0; i < 6; i++) {
        g.beginPath();
        g.moveTo(s * 0.2, s * (0.2 + i * 0.12));
        g.lineTo(s * (0.5 + r() * 0.3), s * (0.2 + i * 0.12));
        g.stroke();
      }
    });
    var texRust = cv(256, function (g, s) {
      var r = window.RNG.mulberry32(111);
      g.fillStyle = '#6f6a62'; g.fillRect(0, 0, s, s);
      for (var i = 0; i < 260; i++) {
        g.fillStyle = 'rgba(' + (120 + r() * 70 | 0) + ',' + (55 + r() * 40 | 0) + ',' + (25 + r() * 25 | 0) + ',' + (0.25 + r() * 0.5) + ')';
        var rr = 4 + r() * 26;
        g.beginPath(); g.arc(r() * s, r() * s, rr, 0, 6.283); g.fill();
      }
      stains(g, s, r, 22, 1, 0.5);
    });
    var texSoot = cv(256, function (g, s) {
      var r = window.RNG.mulberry32(112);
      g.fillStyle = '#232324'; g.fillRect(0, 0, s, s);
      speck(g, s, r, 900, 20, 70, 1, 3, 0.4);
      for (var i = 0; i < 130; i++) {
        g.fillStyle = 'rgba(' + (110 + r() * 60 | 0) + ',' + (55 + r() * 35 | 0) + ',' + (25 + r() * 20 | 0) + ',' + (0.1 + r() * 0.35) + ')';
        g.beginPath(); g.arc(r() * s, r() * s, 3 + r() * 20, 0, 6.283); g.fill();
      }
    });
    var texBlob = cv(256, function (g, s) {
      var gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0.75)');
      gr.addColorStop(0.55, 'rgba(0,0,0,0.4)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    });
    var texGlow = cv(256, function (g, s) {
      var gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.25, 'rgba(255,244,224,0.55)');
      gr.addColorStop(0.6, 'rgba(255,220,170,0.16)');
      gr.addColorStop(1, 'rgba(255,210,160,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    });
    var texShaft = cv(128, function (g, s) {
      var gr = g.createLinearGradient(0, 0, 0, s);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0.35)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      // мягкие края по горизонтали
      var gh = g.createLinearGradient(0, 0, s, 0);
      gh.addColorStop(0, 'rgba(0,0,0,1)');
      gh.addColorStop(0.25, 'rgba(0,0,0,0)');
      gh.addColorStop(0.75, 'rgba(0,0,0,0)');
      gh.addColorStop(1, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = gh; g.fillRect(0, 0, s, s);
      g.globalCompositeOperation = 'source-over';
    });

    // ============ ГРАФФИТИ (6 вариантов, прозрачный фон) ============
    function hexRgb(hex) {
      var n = parseInt(hex.slice(1), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    // Трафаретная надпись «из баллончика»: подложка-ореол, контур,
    // заливка, блик, потёки краски, брызги и потёртости.
    function graffitiTex(seedV, def) {
      return cvR(512, 256, function (g, w, h) {
        var r = window.RNG.mulberry32(seedV);
        g.clearRect(0, 0, w, h);
        var col = hexRgb(def.fill);
        g.save();
        g.translate(w / 2 + (def.dx || 0), h / 2 + (def.dy || 0));
        g.rotate(def.rot);
        if (def.circle) {
          // грубый нарисованный круг поверх надписи
          g.strokeStyle = def.circle; g.lineWidth = 13; g.lineCap = 'round';
          g.beginPath();
          var rr = 92;
          for (var k = 0; k <= 40; k++) {
            var a = k / 40 * 6.283 + 0.3;
            var rad = rr * (1 + Math.sin(a * 3 + 1) * 0.045 + (r() - 0.5) * 0.03);
            var px = Math.cos(a) * rad, py = Math.sin(a) * rad * 0.92;
            if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
          }
          g.stroke();
        }
        g.font = '900 ' + def.size + 'px ' + (def.font || 'Impact, "Arial Black", Arial, sans-serif');
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineJoin = 'round';
        var mw = w * 0.84;
        // грязный ореол-тень
        g.globalAlpha = 0.5;
        g.strokeStyle = 'rgba(8,7,6,0.9)'; g.lineWidth = def.size * 0.21;
        g.strokeText(def.text, 4, 5, mw);
        g.globalAlpha = 1;
        // тёмный контур
        g.strokeStyle = def.outline; g.lineWidth = def.size * 0.16;
        g.strokeText(def.text, 0, 0, mw);
        // заливка
        g.fillStyle = def.fill;
        g.fillText(def.text, 0, 0, mw);
        // цветная тень-сдвиг (второй слой, «двухцветный» стиль)
        if (def.shadow) {
          g.save();
          g.globalCompositeOperation = 'source-atop';
          g.globalAlpha = 0.55;
          g.fillStyle = def.shadow;
          g.fillText(def.text, 8, 9, mw);
          g.restore();
        }
        // блик-обводка
        g.strokeStyle = def.hi; g.lineWidth = def.size * 0.024;
        g.strokeText(def.text, 0, 0, mw);
        g.restore();
        // потёки краски
        var nd = 4 + (r() * 4 | 0);
        for (var d = 0; d < nd; d++) {
          var dx0 = w * (0.2 + r() * 0.6);
          var dy0 = h * (0.56 + r() * 0.14);
          var dl = 16 + r() * 54, dw = 3.5 + r() * 5;
          var gd = g.createLinearGradient(0, dy0, 0, dy0 + dl);
          gd.addColorStop(0, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0.85)');
          gd.addColorStop(1, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0.25)');
          g.fillStyle = gd;
          g.fillRect(dx0 - dw / 2, dy0, dw, dl);
          g.beginPath(); g.arc(dx0, dy0 + dl, dw * 0.62, 0, 6.283); g.fill();
        }
        // брызги
        for (var b = 0; b < 90; b++) {
          var bx = w * (0.04 + r() * 0.92), by = h * (0.08 + r() * 0.84);
          g.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (0.12 + r() * 0.28).toFixed(2) + ')';
          g.beginPath(); g.arc(bx, by, 0.6 + r() * 1.8, 0, 6.283); g.fill();
        }
        // потёртости: стираем часть краски до «дырок» (alpha-test даст рваные края)
        g.globalCompositeOperation = 'destination-out';
        for (var s2 = 0; s2 < 150; s2++) {
          g.fillStyle = 'rgba(0,0,0,' + (0.25 + r() * 0.5).toFixed(2) + ')';
          g.beginPath();
          g.ellipse(r() * w, r() * h, 1 + r() * 5, 0.6 + r() * 2.6, r() * 3.14, 0, 6.283);
          g.fill();
        }
        g.globalCompositeOperation = 'source-over';
      });
    }
    var grafDefs = [
      { text: 'ЗОНА', size: 150, fill: '#b8322a', outline: '#150f0d', hi: '#f0dcc0', shadow: '#5a1410', rot: -0.06, dx: 0, dy: 0 },
      { text: 'ОПАСНО', size: 104, fill: '#d8a326', outline: '#141210', hi: '#fff0c4', shadow: '#4a3408', rot: 0.035, dx: 0, dy: 0 },
      { text: 'ВЫХОД', size: 128, fill: '#e6e0cf', outline: '#1a2618', hi: '#ffffff', shadow: '#2f7a3a', rot: -0.025, dx: 0, dy: 0 },
      { text: 'РУИНЫ', size: 132, fill: '#3f8f9a', outline: '#0c1214', hi: '#bfe6e8', shadow: '#12343a', rot: 0.045, dx: 0, dy: 0 },
      { text: 'НЕ ВХОДИ', size: 92, fill: '#d86a22', outline: '#160f0a', hi: '#ffe2c0', shadow: '#5a2608', rot: -0.035, dx: 0, dy: 0 },
      { text: '13', size: 176, fill: '#c2bcae', outline: '#141210', hi: '#f4efe2', shadow: '#8e2a22', rot: 0.05, dx: 0, dy: 0, circle: '#8e2a22' }
    ];
    var graffiti = [];
    for (var gi = 0; gi < grafDefs.length; gi++) {
      graffiti.push(new T.MeshStandardMaterial({
        map: graffitiTex(9100 + gi * 137, grafDefs[gi]),
        alphaTest: 0.35, side: T.DoubleSide, roughness: 0.95, metalness: 0
      }));
    }

    // ============ ЛИСТВА (карточки-кластеры с alpha-test) ============
    function leafTex(seedV, dry) {
      return cvR(512, 512, function (g, s) {
        var r = window.RNG.mulberry32(seedV);
        g.clearRect(0, 0, s, s);
        g.lineCap = 'round';
        var hueBase = dry ? 0.08 : 0.2;
        function leaf(x, y, len, wid, ang, lig, hue) {
          g.save();
          g.translate(x, y); g.rotate(ang);
          g.strokeStyle = dry ? 'rgba(74,56,38,0.95)' : 'rgba(64,56,34,0.95)';
          g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.22, 0); g.stroke();
          g.translate(len * 0.2, 0);
          var L = len * 0.8, W = wid;
          var l0 = Math.max(0.055, lig * 0.52), l1 = Math.min(0.42, lig * 0.8);
          var grd = g.createLinearGradient(0, 0, L, 0);
          grd.addColorStop(0, hsl(hue, dry ? 0.24 : 0.16, l0));
          grd.addColorStop(0.55, hsl(hue, dry ? 0.3 : 0.22, l1));
          grd.addColorStop(1, hsl(hue - 0.015, dry ? 0.26 : 0.18, l0));
          g.fillStyle = grd;
          g.beginPath(); g.moveTo(0, 0);
          g.bezierCurveTo(L * 0.25, -W, L * 0.72, -W * 0.82, L, 0);
          g.bezierCurveTo(L * 0.72, W * 0.82, L * 0.25, W, 0, 0);
          g.closePath(); g.fill();
          // тёмная нижняя половина (объём)
          g.fillStyle = 'rgba(0,0,0,0.12)';
          g.beginPath(); g.moveTo(0, 0);
          g.bezierCurveTo(L * 0.25, W, L * 0.72, W * 0.82, L, 0);
          g.lineTo(L, 0); g.closePath(); g.fill();
          // жилки
          g.strokeStyle = dry ? 'rgba(52,36,22,0.5)' : 'rgba(26,34,16,0.45)';
          g.lineWidth = Math.max(1.2, L * 0.02);
          g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.96, 0); g.stroke();
          g.lineWidth = Math.max(1, L * 0.012);
          for (var v = 1; v <= 4; v++) {
            var vx = L * v / 5.2, vw = W * 0.55 * (1 - v / 6);
            g.beginPath(); g.moveTo(vx, 0); g.lineTo(vx + L * 0.16, -vw); g.stroke();
            g.beginPath(); g.moveTo(vx, 0); g.lineTo(vx + L * 0.16, vw); g.stroke();
          }
          // край листа
          g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 1.5;
          g.beginPath(); g.moveTo(0, 0);
          g.bezierCurveTo(L * 0.25, -W, L * 0.72, -W * 0.82, L, 0); g.stroke();
          g.restore();
        }
        function twig(bx, by, angBase, len, leaves, lw) {
          var mx = bx + Math.cos(angBase) * len * 0.5 + (r() - 0.5) * 26;
          var my = by + Math.sin(angBase) * len * 0.5 + (r() - 0.5) * 14;
          var ex = bx + Math.cos(angBase) * len, ey = by + Math.sin(angBase) * len;
          g.strokeStyle = 'rgba(56,42,30,0.96)'; g.lineWidth = lw;
          g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
          for (var li = 0; li < leaves; li++) {
            var t = 0.18 + 0.82 * (li + r() * 0.8) / leaves;
            var px = bx + (ex - bx) * t + (r() - 0.5) * 26;
            var py = by + (ey - by) * t + (r() - 0.5) * 26;
            var la = angBase + (r() < 0.5 ? 1 : -1) * (0.45 + r() * 1.0);
            var llen = s * (0.115 + r() * 0.075), lwid = llen * (0.29 + r() * 0.13);
            var hue = hueBase + (r() - 0.5) * 0.075;
            if (dry && r() < 0.28) hue = 0.06 + r() * 0.04;
            leaf(px, py, llen, lwid, la, 0.3 + r() * 0.2, hue);
          }
        }
        // каркас: 3–4 веточки из нижней части карточки
        var branches = 3 + (r() * 2 | 0);
        for (var b = 0; b < branches; b++) {
          var angBase = -Math.PI / 2 + (b - (branches - 1) / 2) * 0.74 + (r() - 0.5) * 0.28;
          var len = s * (0.4 + r() * 0.34);
          var bx = s * 0.5 + (r() - 0.5) * s * 0.16, by = s * 0.9;
          twig(bx, by, angBase, len, 6 + (r() * 5 | 0), 5 + r() * 3);
          // боковые отводки
          if (r() < 0.75) {
            var sa = angBase + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.35);
            twig(bx + Math.cos(angBase) * len * 0.45, by + Math.sin(angBase) * len * 0.45, sa, len * (0.42 + r() * 0.2), 4 + (r() * 4 | 0), 4 + r() * 2);
          }
        }
        // пара отдельных листьев у основания
        for (var k = 0; k < 4; k++) {
          var lx = s * (0.2 + r() * 0.6), ly = s * (0.62 + r() * 0.3);
          leaf(lx, ly, s * (0.1 + r() * 0.06), s * 0.035, r() * 6.28, 0.28 + r() * 0.18, hueBase + (r() - 0.5) * 0.06);
        }
      });
    }
    var texLeafGreen = leafTex(9500, false);
    var texLeafDry = leafTex(9501, true);

    // ============ МАТЕРИАЛЫ ============
    function std(o) { return new T.MeshStandardMaterial(o); }
    lib = {
      // стены и конструкции города
      brickRed: std({ map: texBrickRed, roughness: 0.93, metalness: 0 }),
      brickWhite: std({ map: texBrickWhite, roughness: 0.92, metalness: 0 }),
      plasterOchre: std({ map: texPlasterOchre, roughness: 0.92, metalness: 0 }),
      plasterGrey: std({ map: texPlasterGrey, roughness: 0.92, metalness: 0 }),
      plasterGreen: std({ map: texPlasterGreen, roughness: 0.92, metalness: 0 }),
      concrete: std({ map: texConcrete, roughness: 0.95, metalness: 0 }),
      stone: std({ map: texStone, roughness: 0.96, metalness: 0 }),
      sand: std({ map: texSand, roughness: 1, metalness: 0 }),
      roof: std({ map: texRoofMetal, roughness: 0.62, metalness: 0.35, side: T.DoubleSide }),
      graffiti: graffiti,
      leafGreen: std({ map: texLeafGreen, alphaTest: 0.38, side: T.DoubleSide, roughness: 0.95, metalness: 0 }),
      leafDry: std({ map: texLeafDry, alphaTest: 0.38, side: T.DoubleSide, roughness: 0.95, metalness: 0 }),
      // рельеф и пропсы
      dirt: std({ map: texDirt, vertexColors: true, roughness: 1, metalness: 0 }),
      asphaltLines: std({ map: texAsphaltLines, roughness: 0.96, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      rubble: std({ map: texRubble, color: 0xc9c2b8, roughness: 1 }),
      rock: std({ map: texRubble, color: 0x9d968c, roughness: 1 }),
      wood: std({ map: texWood, roughness: 0.9 }),
      bark: std({ map: texBark, roughness: 1, color: 0xa89886 }),
      grassBlade: std({ map: texGrass, alphaTest: 0.45, side: T.DoubleSide, roughness: 1, color: 0xffffff }),
      paper: std({ map: texPaper, roughness: 1 }),
      glassShard: std({ color: 0xaec3cc, roughness: 0.15, metalness: 0.5, transparent: true, opacity: 0.75 }),
      bottle: std({ color: 0x3f6b52, roughness: 0.15, transparent: true, opacity: 0.85 }),
      can: std({ color: 0xb9b3a4, roughness: 0.35, metalness: 0.75 }),
      tire: std({ color: 0x16171a, roughness: 0.95 }),
      barrel: std({ map: texRust, roughness: 0.8, metalness: 0.3 }),
      car: std({ color: 0xffffff, map: texSoot, roughness: 0.85, metalness: 0.25 }),
      pole: std({ color: 0x585c5e, roughness: 0.55, metalness: 0.6 }),
      rebar: std({ color: 0x5a4030, roughness: 0.6, metalness: 0.7 }),
      brick: std({ color: 0xffffff, roughness: 0.9 }),
      shadowBlob: new T.MeshBasicMaterial({ map: texBlob, transparent: true, opacity: 0.5, depthWrite: false }),
      scorch: new T.MeshBasicMaterial({ map: texBlob, transparent: true, opacity: 0.55, depthWrite: false }),
      glow: texGlow,
      shaft: texShaft,
      // размеры тайлов в метрах (для метрических UV геометрии города)
      tiles: {
        brickRed: 2.08, brickWhite: 2.08,
        plasterOchre: 3.4, plasterGrey: 3.4, plasterGreen: 3.4,
        concrete: 2.4, stone: 2.4, roof: 2.0, sand: 3.0
      },
      // карты для customDepthMaterial (тени листвы с alpha-test)
      leafMaps: { green: texLeafGreen, dry: texLeafDry }
    };
    // повторы по умолчанию (переустанавливаются terrain.js под размер карты)
    texDirt.repeat.set(64, 64);
    texAsphaltLines.repeat.set(1, 8);
    texRubble.repeat.set(3, 3);
    texRust.repeat.set(2, 1);
    texSoot.repeat.set(2, 1);
    texSand.repeat.set(3, 3);
    return lib;
  }

  return { get: function () { if (!lib) lib = build(); return lib; } };
})();
