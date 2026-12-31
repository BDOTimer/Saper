// ============================================================
//  Модульные генераторы объектов: камни, бетонные обломки,
//  кирпичи, доски, арматура, брёвна, деревья (живые/сухие,
//  листва — карточки-кластеры с alpha-test и тенями),
//  кусты, песчаные наносы, трава (чанки с дистанционным culling),
//  мусор, сгоревшие машины, фонари, контактные тени.
//  GPU Instancing. Размещение — через claims-сетку и шумы.
//  Счётчики из CFG заданы на карту 256×256 м и масштабируются
//  по площади (ctx.areaK).
// ============================================================
window.Props = (function () {

  async function build(ctx, city, prog) {
    var T = ctx.T, CFG = ctx.CFG, noise = ctx.noise, grp = ctx.props;
    var claims = ctx.claims, addCollider = ctx.addCollider;
    var heightAt = ctx.heightAt, distRoad = ctx.distRoad, veg = ctx.veg;
    var craters = ctx.craters || [];
    var LAYERS = window.GridLib.LAYERS;
    var M = window.Mat.get();
    var seed = ctx.seed;
    var half = CFG.map.size / 2;
    var SPAWN = CFG.spawn;
    var buildings = city.buildings, mounds = city.mounds, lots = city.lots;
    var areaK = ctx.areaK || 1;
    function kc(n) { return Math.max(1, Math.round(n * areaK)); }
    function kz(n) { return Math.max(0, Math.round(n * areaK)); }

    // ---------- утилиты ----------
    function inst(geo, mat, items, o) {
      o = o || {};
      if (!items.length) return null;
      var m = new T.InstancedMesh(geo, mat, items.length);
      var m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
      var p = new T.Vector3(), s = new T.Vector3(), c = new T.Color();
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.m) { m4.copy(it.m); }
        else {
          if (it.q) q.copy(it.q);
          else { e.set(it.rx || 0, it.ry || 0, it.rz || 0); q.setFromEuler(e); }
          p.set(it.x, it.y, it.z);
          s.set(it.sx === undefined ? 1 : it.sx, it.sy === undefined ? 1 : it.sy, it.sz === undefined ? 1 : it.sz);
          m4.compose(p, q, s);
        }
        m.setMatrixAt(i, m4);
        // instanceColor задаётся ВСЕГДА (белый по умолчанию):
        // в three r149 материал, впервые отрендеренный на InstancedMesh
        // с instanceColor, даёт чёрный цвет на InstancedMesh без него
        m.setColorAt(i, c.set(it.c === undefined ? 0xffffff : it.c));
      }
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = !!o.cast;
      m.receiveShadow = o.recv !== false;
      m.frustumCulled = false;
      m.name = o.name || 'Instanced';
      grp.add(m);
      return m;
    }
    function instVaried(geos, mat, items, o) {
      for (var v = 0; v < geos.length; v++) {
        var list = [];
        for (var i = 0; i < items.length; i++) if (items[i].v === v) list.push(items[i]);
        inst(geos[v], mat, list, o);
      }
    }
    function seamJitter(geo, amp) {
      var p = geo.attributes.position;
      function f(a, b, c2, m) { var h = Math.sin(a * 12.9898 + b * 78.233 + c2 * 37.719 + m) * 43758.5453; return h - Math.floor(h); }
      for (var i = 0; i < p.count; i++) {
        var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        p.setXYZ(i, x + (f(x, y, z, 1) - 0.5) * amp, y + (f(x, y, z, 2) - 0.5) * amp, z + (f(x, y, z, 3) - 0.5) * amp);
      }
      geo.computeVertexNormals();
      return geo;
    }
    function aabb(x0, y0, z0, x1, y1, z1) { return { x0: x0, y0: y0, z0: z0, x1: x1, y1: y1, z1: z1 }; }
    function boxCollider(x, y, z, sx, sy, sz) {
      addCollider(aabb(x - sx / 2, y, z - sz / 2, x + sx / 2, y + sy, z + sz / 2), LAYERS.PROP);
    }
    var shadowItems = [];
    function addShadow(x, z, r, y) {
      if (!CFG.props.contactShadows) return;
      shadowItems.push({ x: x, y: (y === undefined ? heightAt(x, z) + 0.15 : y + 0.02), z: z, sx: r * 2.3, sy: 1, sz: r * 2.3 });
    }

    // Универсальный скаттер: попытки > count, отсев по дороге/claims/шуму
    function scatter(count, fn, o) {
      o = o || {};
      if (count <= 0) return;
      var r = window.RNG.mulberry32(window.RNG.hashCombine(seed, o.tag ? window.RNG.hashStr(o.tag) : 17, 0x1D3A));
      var placed = 0, att = count * 5;
      while (placed < count && att-- > 0) {
        var x, z;
        if (o.near && o.near.length) {
          var b = o.near[(r() * o.near.length) | 0];
          var ang = r() * Math.PI * 2;
          var dd = (o.nearGap || 3) + r() * (o.nearSpread || 8) * Math.max(b.w || 4, b.d || 4) * 0.5;
          x = b.x + Math.cos(ang) * dd; z = b.z + Math.sin(ang) * dd;
        } else if (o.ring && o.ring.length) {
          var c = o.ring[(r() * o.ring.length) | 0];
          var ang2 = r() * Math.PI * 2;
          var dd2 = c.r * (0.95 + r() * 0.55);
          x = c.x + Math.cos(ang2) * dd2; z = c.z + Math.sin(ang2) * dd2;
        } else {
          x = window.RNG.range(r, -half + 3, half - 3);
          z = window.RNG.range(r, -half + 3, half - 3);
        }
        if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < (o.spawnGap || 5)) continue;
        var rg = (o.roadGap === undefined ? 1.0 : o.roadGap);
        if (rg >= 0 && distRoad(x, z) < rg) continue;
        if (o.vegMin !== undefined && veg(x, z) < o.vegMin) continue;
        if (claims.hits(x, z, o.claimR || 0.4, !o.big)) continue;
        if (fn(x, z, r)) {
          placed++;
          if (o.big) claims.insert(x, z, o.claimR || 1, true, o.tag || '');
          if (o.shadow) addShadow(x, z, o.shadow);
        }
      }
      return r;
    }

    // ---------- камни ----------
    var rockGeos = [];
    for (var rv = 0; rv < 3; rv++) rockGeos.push(seamJitter(new T.IcosahedronGeometry(1, 1), 0.55));
    var rockItems = [];
    scatter(Math.round(CFG.props.rocks * 0.4 * areaK), function (x, z, r) {
      var s = window.RNG.range(r, 0.9, 2.4);
      var y = heightAt(x, z);
      rockItems.push({ x: x, y: y + s * 0.3, z: z, sx: s * (0.8 + r() * 0.4), sy: s * 0.72, sz: s * (0.8 + r() * 0.4), ry: r() * 6.28, v: (r() * 3) | 0, c: new T.Color().setHSL(0.08 + r() * 0.03, 0.04 + r() * 0.1, 0.3 + r() * 0.14) });
      boxCollider(x, y, z, s * 1.5, s * 0.75, s * 1.5);
      if (s > 1.2) addShadow(x, z, s * 1.3);
      return true;
    }, { tag: 'rocksBig', claimR: 1.5, big: true, roadGap: 1.2 });
    scatter(Math.round(CFG.props.rocks * 0.6 * areaK), function (x, z, r) {
      var s = window.RNG.range(r, 0.3, 0.85);
      rockItems.push({ x: x, y: heightAt(x, z) + s * 0.28, z: z, sx: s * (0.8 + r() * 0.4), sy: s * 0.7, sz: s * (0.8 + r() * 0.4), ry: r() * 6.28, v: (r() * 3) | 0, c: new T.Color().setHSL(0.08 + r() * 0.03, 0.04 + r() * 0.1, 0.3 + r() * 0.14) });
      return true;
    }, { tag: 'rocksSmall', claimR: 0.4 });

    // ---------- бетонные обломки ----------
    var chunkGeos = [
      seamJitter(new T.BoxGeometry(1.5, 0.75, 1.05), 0.14),
      seamJitter(new T.BoxGeometry(0.9, 0.5, 0.7), 0.12)
    ];
    var chunkItems = [];
    function addChunk(x, z, r) {
      var s = window.RNG.range(r, 0.55, 2.0);
      var y = heightAt(x, z);
      chunkItems.push({ x: x, y: y + 0.36 * s, z: z, sx: s, sy: s * (0.8 + r() * 0.5), sz: s * (0.85 + r() * 0.4), ry: r() * 6.28, v: (r() * 2) | 0, c: new T.Color().setHSL(0.09, r() * 0.06, 0.42 + r() * 0.16) });
      if (s > 0.9) { boxCollider(x, y, z, 1.5 * s * 0.8, 0.75 * s * 0.85, 1.05 * s * 0.8); addShadow(x, z, s); }
      return true;
    }
    scatter(Math.round(CFG.props.chunks * 0.6 * areaK), addChunk, { tag: 'chunksNear', near: buildings, nearGap: 1.5, nearSpread: 7, claimR: 1.1, big: true, roadGap: 0.4 });
    scatter(Math.round(CFG.props.chunks * 0.25 * areaK), addChunk, { tag: 'chunksRim', ring: craters, claimR: 1.1, big: true, roadGap: -1 });
    scatter(Math.round(CFG.props.chunks * 0.15 * areaK), addChunk, { tag: 'chunksRnd', claimR: 1.0, big: true, roadGap: 0.6 });

    // ---------- кирпичи ----------
    var brickGeo = new T.BoxGeometry(0.21, 0.07, 0.1);
    var brickItems = [];
    scatter(Math.round(CFG.props.bricks * areaK), function (x, z, r) {
      brickItems.push({ x: x, y: heightAt(x, z) + 0.05, z: z, ry: r() * 6.28, sx: 0.7 + r() * 0.7, sy: 0.8 + r() * 0.6, sz: 0.7 + r() * 0.7, c: new T.Color().setHSL(0.02 + r() * 0.05, 0.3 + r() * 0.3, 0.2 + r() * 0.14) });
      return true;
    }, { tag: 'bricks', near: buildings, nearGap: 1, nearSpread: 8, claimR: 0.3 });

    // ---------- доски ----------
    var plankGeo = new T.BoxGeometry(1.5, 0.055, 0.19);
    var plankItems = [];
    scatter(Math.round(CFG.props.planks * areaK), function (x, z, r) {
      plankItems.push({ x: x, y: heightAt(x, z) + 0.07, z: z, ry: r() * 6.28, rz: (r() - 0.5) * 0.24, sx: 0.7 + r() * 1.1, sz: 0.8 + r() * 0.8 });
      return true;
    }, { tag: 'planks', near: buildings, nearGap: 1.5, nearSpread: 8, claimR: 0.4 });

    // ---------- арматура на грудках ----------
    var rebarGeo = new T.CylinderGeometry(0.014, 0.014, 1, 5);
    var rebarItems = [];
    var rebarTarget = Math.round(CFG.props.rebar * areaK);
    var rrB = window.RNG.mulberry32(window.RNG.hashCombine(seed, 0xB0BA));
    for (var mi = 0; mi < mounds.length && rebarItems.length < rebarTarget; mi++) {
      var mo = mounds[mi];
      var nb = 1 + ((rrB() * 3) | 0);
      for (var bi = 0; bi < nb && rebarItems.length < rebarTarget; bi++) {
        var q = new T.Quaternion().setFromEuler(new T.Euler((rrB() - 0.5) * 1.6, rrB() * 6.28, (rrB() - 0.5) * 1.6));
        rebarItems.push({
          x: mo.x + (rrB() - 0.5) * mo.sx, y: mo.y + mo.sy * 0.55, z: mo.z + (rrB() - 0.5) * mo.sz,
          q: q, sy: 0.9 + rrB() * 1.1
        });
      }
    }

    // ---------- брёвна (упавшие стволы) ----------
    var logGeo = new T.CylinderGeometry(0.17, 0.28, 1, 7);
    var logItems = [];
    function addLog(x, z, r) {
      var len = window.RNG.range(r, 2.5, 6.5), rad = window.RNG.range(r, 0.7, 1.5);
      var yaw = r() * Math.PI;
      var y = heightAt(x, z) + 0.28 * rad + 0.1;
      logItems.push({ x: x, y: y, z: z, rz: Math.PI / 2 + (r() - 0.5) * 0.2, ry: yaw, sy: len, sx: rad, sz: rad });
      var hl = len / 2;
      addCollider(aabb(
        x - Math.abs(Math.cos(yaw)) * hl - rad * 0.3, y - rad * 0.28, z - Math.abs(Math.sin(yaw)) * hl - rad * 0.3,
        x + Math.abs(Math.cos(yaw)) * hl + rad * 0.3, y + rad * 0.3, z + Math.abs(Math.sin(yaw)) * hl + rad * 0.3), LAYERS.PROP);
      addShadow(x, z, len * 0.5);
      return true;
    }
    scatter(Math.round(CFG.props.logs * 0.7 * areaK), addLog, { tag: 'logs', claimR: 1.8, big: true, roadGap: 1.5, vegMin: 0.4 });
    scatter(Math.round(CFG.props.logs * 0.3 * areaK), addLog, { tag: 'logsRoad', claimR: 1.8, big: true, roadGap: -1 });

    // ---------- деревья и кусты ----------
    // Слияние набора усечённых цилиндров (сегменты ствола/ветвей) в одну
    // BufferGeometry с метрическими UV коры. CylinderGeometry индексированная,
    // поэтому перед выборкой атрибутов переводим её в неиндексированный вид:
    // иначе треугольники соединяют чужие вершины и ствол рассыпается.
    function mergeCylinders(parts) {
      var pos = [], nor = [], uv = [];
      var upV = new T.Vector3(0, 1, 0), dirV = new T.Vector3(), mid = new T.Vector3(), qr = new T.Quaternion(), m = new T.Matrix4(), sc = new T.Vector3(1, 1, 1);
      for (var pi = 0; pi < parts.length; pi++) {
        var pt = parts[pi];
        dirV.set(pt.x1 - pt.x0, pt.y1 - pt.y0, pt.z1 - pt.z0);
        var L = dirV.length();
        if (L < 0.01) continue;
        dirV.multiplyScalar(1 / L);
        qr.setFromUnitVectors(upV, dirV);
        mid.set((pt.x0 + pt.x1) / 2, (pt.y0 + pt.y1) / 2, (pt.z0 + pt.z1) / 2);
        m.compose(mid, qr, sc);
        var g = new T.CylinderGeometry(pt.r1, pt.r0, L, pt.radial || 6, 1, true);
        g.applyMatrix4(m);
        var ng = g.toNonIndexed();
        var gp = ng.attributes.position.array, gn = ng.attributes.normal.array, gu = ng.attributes.uv.array;
        for (var a = 0; a < gp.length; a++) { pos.push(gp[a]); nor.push(gn[a]); }
        var circ = Math.max(0.35, (pt.r0 + pt.r1) * Math.PI * 1.6);
        for (var u = 0; u < gu.length; u += 2) { uv.push(gu[u] * circ, gu[u + 1] * L * 0.7); }
        g.dispose();
        ng.dispose();
      }
      var geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      return geo;
    }

    // Варианты ствола с ветвями (слитая геометрия, метрические UV коры).
    // kind: 0 — высокое живое, 1 — раскидистое живое, 2 — сухое, 3 — сухое корявое.
    function makeTreeGeo(kind, r, big) {
      var H = [7.4, 5.8, 5.0, 4.0][kind] * (0.92 + r() * 0.16) * (big ? 1.12 : 1);
      var baseR = [0.3, 0.34, 0.25, 0.23][kind] * (0.9 + r() * 0.2) * (big ? 1.18 : 1);
      var parts = [], anchors = [];
      var segs = 4;
      var segLen = H * 0.46 / segs;
      var px = 0, py = 0, pz = 0;
      var leanX = (r() - 0.5) * 0.2, leanZ = (r() - 0.5) * 0.2;
      var rad = baseR;
      for (var i = 0; i < segs; i++) {
        var r0 = rad, r1 = rad * 0.78;
        var nx = px + leanX * segLen * (0.6 + r() * 0.8);
        var nz = pz + leanZ * segLen * (0.6 + r() * 0.8);
        var ny = py + segLen * (0.9 + r() * 0.2);
        parts.push({ x0: px, y0: py, z0: pz, x1: nx, y1: ny, z1: nz, r0: r0, r1: r1, radial: 7 });
        px = nx; py = ny; pz = nz; rad = r1;
      }
      var dry = kind >= 2;
      var nb = kind === 3 ? 2 : (2 + ((r() * 3) | 0));
      if (big) nb += 3 + ((r() * 2) | 0);
      var twigR = big ? 1.28 : 1;
      for (var b = 0; b < nb; b++) {
        var ang = r() * Math.PI * 2;
        var up = 0.35 + r() * 0.55;
        var bl = dry ? 1.2 + r() * 1.6 : 1.6 + r() * 1.9;
        if (big) bl *= 1.28 + r() * 0.28;
        var sx = px, sy = py - r() * H * (big ? 0.18 : 0.12), sz = pz;
        var bx = sx + Math.cos(ang) * bl, bz = sz + Math.sin(ang) * bl, by = sy + up * bl;
        parts.push({ x0: sx, y0: sy, z0: sz, x1: bx, y1: by, z1: bz, r0: rad * 0.62, r1: 0.03, radial: 5 });
        if (r() < (big ? 0.85 : 0.5)) {
          var a2 = ang + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6);
          var l2 = bl * (0.45 + r() * 0.3 + (big ? 0.1 : 0));
          var ex = bx + Math.cos(a2) * l2, ez = bz + Math.sin(a2) * l2, ey = by + (0.25 + r() * 0.4) * l2;
          parts.push({ x0: bx, y0: by, z0: bz, x1: ex, y1: ey, z1: ez, r0: rad * 0.3, r1: 0.02, radial: 4 });
          bx = ex; by = ey; bz = ez;
          if (big && r() < 0.6) {
            var a3 = a2 + (r() < 0.5 ? -1 : 1) * (0.55 + r() * 0.5);
            var l3 = l2 * (0.5 + r() * 0.25);
            var fx = bx + Math.cos(a3) * l3, fz = bz + Math.sin(a3) * l3, fy = by + (0.2 + r() * 0.35) * l3;
            parts.push({ x0: bx, y0: by, z0: bz, x1: fx, y1: fy, z1: fz, r0: rad * 0.16, r1: 0.015, radial: 4 });
            anchors.push({ x: fx, y: fy, z: fz, r: (dry ? 0.5 + r() * 0.3 : 0.9 + r() * 0.45) * twigR });
            bx = fx; by = fy; bz = fz;
          }
        }
        anchors.push({ x: bx, y: by, z: bz, r: (dry ? 0.45 + r() * 0.35 : 0.85 + r() * 0.55) * twigR });
      }
      if (!dry) {
        anchors.push({ x: px, y: py + 0.5, z: pz, r: (1.25 + r() * 0.5) * twigR });
        anchors.push({ x: px + (r() - 0.5) * 0.8, y: py + 0.9 + r() * 0.3, z: pz + (r() - 0.5) * 0.8, r: (1.0 + r() * 0.5) * twigR });
        if (kind === 1) anchors.push({ x: -leanX * 3, y: py - 0.3, z: -leanZ * 3, r: (1.0 + r() * 0.4) * twigR });
        if (big) {
          anchors.push({ x: px + (r() - 0.5) * 1.2, y: py + 0.2 + r() * 0.4, z: pz + (r() - 0.5) * 1.2, r: (1.1 + r() * 0.4) * twigR });
          anchors.push({ x: px + (r() - 0.5) * 1.4, y: py + 1.2 + r() * 0.4, z: pz + (r() - 0.5) * 1.4, r: (1.0 + r() * 0.45) * twigR });
        }
      } else {
        anchors.push({ x: px, y: py + 0.25, z: pz, r: (0.55 + r() * 0.3) * twigR });
        if (big) anchors.push({ x: px + (r() - 0.5) * 1.0, y: py + 0.7 + r() * 0.4, z: pz + (r() - 0.5) * 1.0, r: (0.75 + r() * 0.35) * twigR });
      }
      return { geo: mergeCylinders(parts), anchors: anchors, height: H, baseR: baseR };
    }
    var treeDefs = [];
    for (var tv = 0; tv < 8; tv++) {
      var rt = window.RNG.mulberry32(window.RNG.hashCombine(seed, 0x7EE5 + tv, 0x51));
      treeDefs.push(makeTreeGeo(tv % 4, rt, tv >= 4));
    }
    var trunkItems = [], leafGreenItems = [], leafDryItems = [];
    function leafCardColor(r, dry) {
      if (dry) return new T.Color().setHSL(0.07 + r() * 0.03, 0.14 + r() * 0.14, 0.4 + r() * 0.14);
      return new T.Color().setHSL(0.17 + r() * 0.045, 0.08 + r() * 0.12, 0.36 + r() * 0.14);
    }
    function plantTree(x, z, r) {
      var bigCrown = r() < 0.2;
      var kind = r() < 0.42 ? (2 + ((r() * 2) | 0)) : ((r() * 2) | 0);
      var vIdx = bigCrown ? 4 + kind : kind;
      var def = treeDefs[vIdx];
      var dry = kind >= 2;
      var crownW = bigCrown ? 1.18 + r() * 0.18 : 1;
      var crownH = bigCrown ? 1.1 + r() * 0.12 : 1;
      var sc = window.RNG.range(r, 0.85, 1.25);
      var yB = heightAt(x, z);
      var ry = r() * 6.28;
      trunkItems.push({ x: x, y: yB - 0.08, z: z, sx: sc, sy: sc, sz: sc, ry: ry, v: vIdx, c: new T.Color(0.82 + r() * 0.18, 0.82 + r() * 0.18, 0.78 + r() * 0.18) });
      boxCollider(x, yB, z, 0.5 * sc + 0.22, def.height * sc * 0.9, 0.5 * sc + 0.22);
      addShadow(x, z, (1.5 + def.baseR * 3 * sc) * (bigCrown ? 1.3 : 1));
      var cy = Math.cos(ry), sy = Math.sin(ry);
      for (var ai = 0; ai < def.anchors.length; ai++) {
        var an = def.anchors[ai];
        var wx = an.x * sc * crownW, wy = an.y * sc * crownH, wz = an.z * sc * crownW;
        var rx2 = wx * cy + wz * sy, rz2 = -wx * sy + wz * cy;
        var nCards = dry ? (1 + (r() < 0.35 ? 1 : 0)) : 2 + (r() < 0.5 ? 1 : 0);
        if (bigCrown) nCards += 1;
        for (var ci = 0; ci < nCards; ci++) {
          var off = an.r * sc * 0.55 * crownW;
          var lx = x + rx2 + (r() - 0.5) * 2 * off;
          var ly = yB + wy + (r() - 0.5) * 1.4 * off;
          var lz = z + rz2 + (r() - 0.5) * 2 * off;
          var q = new T.Quaternion().setFromEuler(new T.Euler((r() - 0.5) * 1.6, r() * 6.28, (r() - 0.5) * 1.6));
          var cardS = an.r * sc * (1.15 + r() * 0.55) * crownW;
          var item = { x: lx, y: ly, z: lz, q: q, sx: cardS, sy: cardS, sz: 1, c: leafCardColor(r, dry) };
          if (dry) leafDryItems.push(item); else leafGreenItems.push(item);
        }
      }
      return true;
    }
    scatter(Math.round(CFG.props.trees * 0.65 * areaK), plantTree, { tag: 'trees', claimR: 1.7, big: true, roadGap: 2.4, vegMin: 0.45 });
    for (var li = 0; li < lots.length; li++) {
      if (lots[li].type !== 'park') continue;
      var rL = window.RNG.mulberry32(window.RNG.hashCombine(seed, li * 31 + 7, 0x7EE));
      var nt = 3 + ((rL() * 5) | 0);
      for (var tt = 0; tt < nt; tt++) {
        var tx = lots[li].x + (rL() - 0.5) * 26, tz = lots[li].z + (rL() - 0.5) * 26;
        if (distRoad(tx, tz) < 2 || claims.hits(tx, tz, 1.7, false)) continue;
        if (Math.hypot(tx - SPAWN.x, tz - SPAWN.z) < 8) continue;
        plantTree(tx, tz, rL);
        claims.insert(tx, tz, 1.7, true, 'tree');
      }
    }

    // ---------- кусты (стволик + побеги-веточки + листья-карточки) ----------
    // Геометрия куста строится в метрах для масштаба 1 (инстансы
    // масштабируются s = 0.75..1.3): короткий стволик и 4–6 тонких побегов
    // в стороны/вверх; к концам побегов крепятся якоря листьев.
    function makeBushGeo(r) {
      var parts = [], anchors = [];
      var stemH = 0.3 + r() * 0.1;
      parts.push({ x0: 0, y0: -0.05, z0: 0, x1: (r() - 0.5) * 0.08, y1: stemH, z1: (r() - 0.5) * 0.08, r0: 0.05, r1: 0.028, radial: 5 });
      var nb = 4 + ((r() * 3) | 0);
      for (var i = 0; i < nb; i++) {
        var a = (i / nb) * Math.PI * 2 + (r() - 0.5) * 0.9;
        var reach = 0.26 + r() * 0.28;
        var rise = 0.16 + r() * 0.3;
        var y0 = 0.06 + r() * 0.14;
        var ex = Math.cos(a) * reach, ez = Math.sin(a) * reach, ey = 0.1 + rise;
        parts.push({ x0: (r() - 0.5) * 0.05, y0: y0, z0: (r() - 0.5) * 0.05, x1: ex, y1: ey, z1: ez, r0: 0.024, r1: 0.006, radial: 4 });
        anchors.push({ x: ex, y: ey, z: ez, r: 0.28 + r() * 0.16 });
        if (r() < 0.45) {
          var a2 = a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5);
          var l2 = reach * (0.45 + r() * 0.25);
          var tx = ex + Math.cos(a2) * l2, tz = ez + Math.sin(a2) * l2, ty = ey + (0.2 + r() * 0.3) * l2;
          parts.push({ x0: ex, y0: ey, z0: ez, x1: tx, y1: ty, z1: tz, r0: 0.012, r1: 0.004, radial: 4 });
          anchors.push({ x: tx, y: ty, z: tz, r: 0.26 + r() * 0.14 });
        }
      }
      anchors.push({ x: (r() - 0.5) * 0.12, y: stemH + 0.12, z: (r() - 0.5) * 0.12, r: 0.32 + r() * 0.12 });
      return { geo: mergeCylinders(parts), anchors: anchors, height: stemH };
    }
    var bushDefs = [];
    for (var bv = 0; bv < 3; bv++) {
      var rb = window.RNG.mulberry32(window.RNG.hashCombine(seed, 0xB05 + bv, 0x51));
      bushDefs.push(makeBushGeo(rb));
    }
    var bushTwigItems = [];
    scatter(Math.round(CFG.props.bushes * areaK), function (x, z, r) {
      var vIdx = (r() * bushDefs.length) | 0;
      var def = bushDefs[vIdx];
      var s = window.RNG.range(r, 0.75, 1.3);
      var y = heightAt(x, z);
      var dry = r() < 0.5;
      var ry = r() * 6.28;
      bushTwigItems.push({ x: x, y: y - 0.02, z: z, sx: s, sy: s, sz: s, ry: ry, v: vIdx, c: new T.Color(0.8 + r() * 0.2, 0.78 + r() * 0.2, 0.74 + r() * 0.2) });
      var cy = Math.cos(ry), sy = Math.sin(ry);
      for (var ai = 0; ai < def.anchors.length; ai++) {
        var an = def.anchors[ai];
        var wx = an.x * s, wy = an.y * s, wz = an.z * s;
        var rx2 = wx * cy + wz * sy, rz2 = -wx * sy + wz * cy;
        var nCards = dry ? (1 + (r() < 0.35 ? 1 : 0)) : 2 + (r() < 0.4 ? 1 : 0);
        for (var ci = 0; ci < nCards; ci++) {
          var off = an.r * s * 0.45;
          var lx = x + rx2 + (r() - 0.5) * 2 * off;
          var ly = y + wy + (r() - 0.5) * 1.2 * off;
          var lz = z + rz2 + (r() - 0.5) * 2 * off;
          var q = new T.Quaternion().setFromEuler(new T.Euler((r() - 0.5) * 1.0, r() * 6.28, (r() - 0.5) * 1.0));
          var cardS = an.r * s * (1.0 + r() * 0.5);
          var it = { x: lx, y: ly, z: lz, q: q, sx: cardS, sy: cardS, sz: 1, c: leafCardColor(r, dry) };
          if (dry) leafDryItems.push(it); else leafGreenItems.push(it);
        }
      }
      addShadow(x, z, s * 0.75);
      return true;
    }, { tag: 'bushes', claimR: 0.6, roadGap: 1, vegMin: 0.35 });

    // ---------- песчаные наносы (низкие купола у воронок и на пустырях) ----------
    var driftItems = [];
    function addDrift(x, z, r) {
      var s = window.RNG.range(r, 0.9, 2.6);
      var y = heightAt(x, z);
      driftItems.push({
        x: x, y: y - 0.06, z: z, ry: r() * 6.28,
        rx: (r() - 0.5) * 0.1, rz: (r() - 0.5) * 0.1,
        sx: s * (1.0 + r() * 0.7), sy: s * (0.16 + r() * 0.14), sz: s * (0.6 + r() * 0.4),
        c: new T.Color().setHSL(0.09 + r() * 0.02, 0.18 + r() * 0.12, 0.62 + r() * 0.16)
      });
      return true;
    }
    var nDrifts = Math.round(CFG.props.sandDrifts * areaK);
    if (craters.length && nDrifts > 0) {
      scatter(Math.floor(nDrifts * 0.4), addDrift, { tag: 'sandCraters', ring: craters, claimR: 0.3, roadGap: -1 });
    }
    scatter(Math.max(0, nDrifts - Math.floor(nDrifts * 0.45)), addDrift, { tag: 'sandDrifts', claimR: 0.3, roadGap: 0.8, vegMin: 0.3 });

    prog(0.35);
    await new Promise(function (res) { requestAnimationFrame(res); });

    // ---------- трава (чанки 32м с дистанционным culling) ----------
    var tuft = (function () {
      var g = new T.BufferGeometry();
      var w = 0.55, h = 0.62;
      var verts = [-w/2,0,0,  w/2,0,0,  w/2,h,0,  -w/2,h,0,   0,0,-w/2,  0,0,w/2,  0,h,w/2,  0,h,-w/2];
      var uvs = [0,0, 1,0, 1,1, 0,1,  0,0, 1,0, 1,1, 0,1];
      var idx = [0,1,2, 0,2,3, 4,5,6, 4,6,7];
      g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    })();
    var grassCells = [];
    var cellS = 32;
    var rG = window.RNG.mulberry32(window.RNG.hashCombine(seed, 0x625A55));
    var cellsDone = 0, cellsRow = 0;
    var rowsTotal = Math.ceil(CFG.map.size / cellS);
    for (var gx = -half + cellS / 2; gx < half; gx += cellS) {
      for (var gz = -half + cellS / 2; gz < half; gz += cellS) {
        var items = [];
        var target = Math.round(cellS * cellS * CFG.props.grassPerM2);
        for (var gi = 0; gi < target; gi++) {
          var x = gx + (rG() - 0.5) * cellS, z = gz + (rG() - 0.5) * cellS;
          if (veg(x, z) < 0.42) continue;
          if (distRoad(x, z) < 0.8) continue;
          if (claims.hits(x, z, 0.25, true)) continue;
          var gh = rG(), gs = rG(), gl = rG();
          var gc = new T.Color();
          if (gh < 0.34) gc.setHSL(0.07 + gh * 0.12, 0.12 + gs * 0.14, 0.38 + gl * 0.12);
          else gc.setHSL(0.17 + (gh - 0.34) * 0.08, 0.08 + gs * 0.12, 0.38 + gl * 0.12);
          items.push({
            x: x - gx, y: heightAt(x, z), z: z - gz,
            ry: rG() * 3.14, sx: 0.7 + rG() * 0.9, sy: 0.7 + rG() * 0.8, sz: 1,
            c: gc
          });
        }
        cellsDone++;
        if (items.length < 4) continue;
        var mesh = inst(tuft, M.grassBlade, items, { cast: false, name: 'GrassCell' });
        mesh.position.set(gx, 0, gz);
        grassCells.push({ mesh: mesh, x: gx, z: gz });
      }
      cellsRow++;
      prog(0.35 + 0.25 * (cellsRow / rowsTotal));
      await new Promise(function (res) { requestAnimationFrame(res); });
    }

    prog(0.62);
    await new Promise(function (res) { requestAnimationFrame(res); });

    // ---------- мусор ----------
    var paperGeo = new T.PlaneGeometry(0.3, 0.4);
    paperGeo.rotateX(-Math.PI / 2);
    var paperItems = [];
    scatter(Math.round(CFG.props.papers * areaK), function (x, z, r) {
      paperItems.push({ x: x, y: heightAt(x, z) + 0.16, z: z, ry: r() * 6.28, sx: 0.8 + r() * 0.6, sz: 0.8 + r() * 0.6 });
      return true;
    }, { tag: 'papers', near: buildings, nearGap: 0.5, nearSpread: 10, claimR: 0.25 });
    scatter(Math.round(CFG.props.papers * 0.4 * areaK), function (x, z, r) {
      paperItems.push({ x: x, y: heightAt(x, z) + 0.16, z: z, ry: r() * 6.28 });
      return true;
    }, { tag: 'papersRnd', claimR: 0.25 });

    var glassGeo = new T.PlaneGeometry(0.15, 0.15);
    glassGeo.rotateX(-Math.PI / 2);
    var glassItems = [];
    scatter(Math.round(CFG.props.glass * areaK), function (x, z, r) {
      glassItems.push({ x: x, y: heightAt(x, z) + 0.16, z: z, ry: r() * 6.28, c: new T.Color().setHSL(0.5 + r() * 0.06, 0.2, 0.6 + r() * 0.15) });
      return true;
    }, { tag: 'glass', near: buildings, nearGap: 1, nearSpread: 7, claimR: 0.25 });

    var bottleGeo = new T.CylinderGeometry(0.035, 0.042, 0.28, 6);
    var bottleItems = [];
    scatter(Math.round(CFG.props.bottles * areaK), function (x, z, r) {
      var lying = r() < 0.75;
      bottleItems.push({ x: x, y: heightAt(x, z) + (lying ? 0.06 : 0.14), z: z, rz: lying ? Math.PI / 2 : 0, ry: r() * 6.28 });
      return true;
    }, { tag: 'bottles', near: buildings, nearGap: 0.5, nearSpread: 9, claimR: 0.25 });

    var canGeo = new T.CylinderGeometry(0.033, 0.033, 0.12, 8);
    var canItems = [];
    scatter(Math.round(CFG.props.cans * areaK), function (x, z, r) {
      var lying = r() < 0.7;
      canItems.push({ x: x, y: heightAt(x, z) + (lying ? 0.045 : 0.06), z: z, rz: lying ? Math.PI / 2 : 0, ry: r() * 6.28, c: new T.Color().setHSL(0.1 + r() * 0.2, 0.1 + r() * 0.25, 0.4 + r() * 0.2) });
      return true;
    }, { tag: 'cans', near: buildings, nearGap: 0.5, nearSpread: 9, claimR: 0.25 });

    var tireGeo = new T.TorusGeometry(0.34, 0.13, 8, 16);
    tireGeo.rotateX(Math.PI / 2);
    var tireItems = [];
    scatter(Math.round(CFG.props.tires * areaK), function (x, z, r) {
      var flat = r() < 0.8;
      tireItems.push({ x: x, y: heightAt(x, z) + (flat ? 0.14 : 0.36), z: z, rz: flat ? 0 : Math.PI / 2, ry: r() * 6.28 });
      return true;
    }, { tag: 'tires', claimR: 0.7, roadGap: 0.3 });

    var barrelGeo = new T.CylinderGeometry(0.33, 0.33, 0.92, 12);
    var barrelItems = [];
    scatter(Math.round(CFG.props.barrels * 0.7 * areaK), function (x, z, r) {
      var y = heightAt(x, z);
      barrelItems.push({ x: x, y: y + 0.46, z: z, ry: r() * 6.28, c: new T.Color().setHSL(0.05 + r() * 0.05, 0.3 + r() * 0.2, 0.35 + r() * 0.15) });
      boxCollider(x, y, z, 0.7, 0.92, 0.7);
      addShadow(x, z, 0.8);
      return true;
    }, { tag: 'barrelsUp', claimR: 0.8, big: true, roadGap: 0.5 });
    scatter(Math.round(CFG.props.barrels * 0.3 * areaK), function (x, z, r) {
      var y = heightAt(x, z);
      var yaw = r() * Math.PI;
      barrelItems.push({ x: x, y: y + 0.34, z: z, rz: Math.PI / 2, ry: yaw, c: new T.Color().setHSL(0.05 + r() * 0.05, 0.3 + r() * 0.2, 0.35 + r() * 0.15) });
      var ax = Math.cos(yaw) * 0.46, az = Math.sin(yaw) * 0.46;
      addCollider(aabb(x - Math.abs(ax) - 0.33, y, z - Math.abs(az) - 0.33, x + Math.abs(ax) + 0.33, y + 0.66, z + Math.abs(az) + 0.33), LAYERS.PROP);
      addShadow(x, z, 0.9);
      return true;
    }, { tag: 'barrelsLay', claimR: 0.8, big: true, roadGap: 0.5 });

    prog(0.82);
    await new Promise(function (res) { requestAnimationFrame(res); });

    // ---------- сгоревшие машины (models/*.glb упакованы в js/carmodels.js) ----------
    var CM = await window.CarModels.prepare(T);
    var carMat = new T.MeshStandardMaterial({
      map: CM.texture, roughness: 0.84, metalness: 0.16, vertexColors: true
    });
    var carBatches = [];
    for (var cbI = 0; cbI < CM.models.length; cbI++) {
      var cbStates = CM.models[cbI].states;
      var cbArr = [];
      for (var cbS = 0; cbS < cbStates.length; cbS++) cbArr.push([]);
      carBatches.push(cbArr);
    }
    var rC = window.RNG.mulberry32(window.RNG.hashCombine(seed, 0xCA12));
    var cell = CFG.map.blockSize + CFG.map.roadWidth;
    var carTarget = kc(CFG.props.cars);
    var carModelN = CM.models.length;
    var carLeft = [], carOrd = [];
    for (var cm0 = 0; cm0 < carModelN; cm0++) { carLeft.push(Math.floor(carTarget / carModelN)); carOrd.push(cm0); }
    for (var csA = carOrd.length - 1; csA > 0; csA--) {
      var csB = (rC() * (csA + 1)) | 0, csT = carOrd[csA]; carOrd[csA] = carOrd[csB]; carOrd[csB] = csT;
    }
    for (var cmE = 0; cmE < carTarget % carModelN; cmE++) carLeft[carOrd[cmE]]++;
    var carPlan = [];
    while (carPlan.length < carTarget) {
      var cyc = [];
      for (var cm1 = 0; cm1 < carModelN; cm1++) if (carLeft[cm1] > 0) cyc.push(cm1);
      for (var cyA = cyc.length - 1; cyA > 0; cyA--) {
        var cyB = (rC() * (cyA + 1)) | 0, cyT = cyc[cyA]; cyc[cyA] = cyc[cyB]; cyc[cyB] = cyT;
      }
      for (var cyI = 0; cyI < cyc.length; cyI++) { carPlan.push(cyc[cyI]); carLeft[cyc[cyI]]--; }
    }
    var nLR = Math.floor(half / cell + 0.5);
    var laneOffR = CFG.map.roadWidth / 2 - 1.7;
    var alongMinR = -half + 10, alongMaxR = half - 10;
    var alongStepR = 9;
    var nAlongR = Math.max(1, Math.round((alongMaxR - alongMinR) / alongStepR));
    var rCand = window.RNG.mulberry32(window.RNG.hashCombine(seed, 0xCA13));
    var carCands = [];
    for (var ck = -nLR; ck < nLR; ck++) {
      var cline = (ck + 0.5) * cell;
      for (var cside = -1; cside <= 1; cside += 2) {
        var coff = cside * laneOffR;
        for (var cai = 0; cai < nAlongR; cai++) {
          var cal = alongMinR + ((cai + 0.5) / nAlongR) * (alongMaxR - alongMinR);
          var cjV = (rCand() - 0.5) * alongStepR * 0.7;
          var cjH = (rCand() - 0.5) * alongStepR * 0.7;
          var cvx = cline + coff, cvz = cal + cjV;
          var chx = cal + cjH, chz = cline + coff;
          if (Math.abs(cvx) < half - 2 && Math.abs(cvz) < half - 2 && Math.hypot(cvx - SPAWN.x, cvz - SPAWN.z) > 11) {
            carCands.push({ x: cvx, z: cvz, vertical: true });
          }
          if (Math.abs(chx) < half - 2 && Math.abs(chz) < half - 2 && Math.hypot(chx - SPAWN.x, chz - SPAWN.z) > 11) {
            carCands.push({ x: chx, z: chz, vertical: false });
          }
        }
      }
    }
    var carPicked = new Uint8Array(carCands.length);
    var carNear = new Float64Array(carCands.length);
    for (var cnI = 0; cnI < carCands.length; cnI++) carNear[cnI] = Infinity;
    var carSel = -1, carBest = Infinity;
    for (var cn0 = 0; cn0 < carCands.length; cn0++) {
      var cnd0 = carCands[cn0];
      var cd0 = cnd0.x * cnd0.x + cnd0.z * cnd0.z;
      if (cd0 < carBest) { carBest = cd0; carSel = cn0; }
    }
    var placedCars = 0;
    while (carSel >= 0 && placedCars < carTarget) {
      var cnd = carCands[carSel];
      carPicked[carSel] = 1;
      var carMi = carPlan[placedCars];
      var carStates = CM.models[carMi].states;
      var sw = 0, carSi = 0;
      for (var stI = 0; stI < carStates.length; stI++) sw += carStates[stI].userData.weight;
      var sr = rC() * sw;
      for (var stJ = 0; stJ < carStates.length; stJ++) {
        carSi = stJ;
        sr -= carStates[stJ].userData.weight;
        if (sr <= 0) break;
      }
      var carGeo = carStates[carSi];
      var cdims = carGeo.userData.dims;
      var cClaimR = Math.max(cdims.hx, cdims.hz) + 0.35;
      if (!claims.hits(cnd.x, cnd.z, cClaimR, false)) {
        for (var cnU = 0; cnU < carCands.length; cnU++) {
          if (carPicked[cnU]) continue;
          var cdu = carCands[cnU];
          var dxu = cdu.x - cnd.x, dzu = cdu.z - cnd.z;
          var d2u = dxu * dxu + dzu * dzu;
          if (d2u < carNear[cnU]) carNear[cnU] = d2u;
        }
        var cyaw = (cnd.vertical ? 0 : Math.PI / 2) + (rC() < 0.5 ? 0 : Math.PI) + (rC() - 0.5) * 0.24;
        var cy = heightAt(cnd.x, cnd.z);
        var cbk = rC(), cbc;
        if (cbk < 0.45) cbc = new T.Color().setHSL(0.07 + rC() * 0.04, 0.04 + rC() * 0.1, 0.56 + rC() * 0.26);
        else if (cbk < 0.8) cbc = new T.Color().setHSL(0.06 + rC() * 0.05, 0.2 + rC() * 0.2, 0.48 + rC() * 0.2);
        else cbc = new T.Color().setHSL(0.02 + rC() * 0.06, 0.3 + rC() * 0.25, 0.34 + rC() * 0.14);
        var ctilt = carGeo.userData.tilt;
        carBatches[carMi][carSi].push({
          x: cnd.x, y: cy + 0.02, z: cnd.z, ry: cyaw,
          rx: (rC() - 0.5) * ctilt, rz: (rC() - 0.5) * ctilt,
          c: cbc
        });
        claims.insert(cnd.x, cnd.z, cClaimR, true, 'car');
        var ccs = Math.abs(Math.cos(cyaw)), csn = Math.abs(Math.sin(cyaw));
        var cex = ccs * cdims.hx + csn * cdims.hz, cez = csn * cdims.hx + ccs * cdims.hz;
        addCollider(aabb(cnd.x - cex, cy, cnd.z - cez, cnd.x + cex, cy + cdims.hy * 0.92, cnd.z + cez), LAYERS.PROP);
        addShadow(cnd.x, cnd.z, Math.max(cdims.hx, cdims.hz) + 0.35, cy);
        placedCars++;
      }
      carSel = -1; carBest = -1;
      for (var cnN = 0; cnN < carCands.length; cnN++) {
        if (!carPicked[cnN] && carNear[cnN] > carBest) { carBest = carNear[cnN]; carSel = cnN; }
      }
    }

    // ---------- фонари ----------
    var poleGeo = new T.CylinderGeometry(0.07, 0.1, 5.6, 6);
    var armGeo = new T.BoxGeometry(0.09, 0.09, 1.6); armGeo.translate(0, 0, 0.8);
    var headGeo = new T.BoxGeometry(0.55, 0.16, 0.3);
    var lampPole = [], lampArm = [], lampHead = [];
    var rL = window.RNG.mulberry32(window.RNG.hashCombine(seed, 0xDA26));
    var dummy = new T.Object3D();
    var poleObj = new T.Object3D(); poleObj.position.y = 2.8;
    var armObj = new T.Object3D(); armObj.position.y = 5.55;
    var headObj = new T.Object3D(); headObj.position.set(0, 5.5, 1.5);
    dummy.add(poleObj); dummy.add(armObj); dummy.add(headObj);
    var lampTarget = kc(CFG.props.lamps);
    for (var li2 = 0; li2 < lampTarget; li2++) {
      var vertical2 = rL() < 0.5;
      var kL = Math.round(window.RNG.range(rL, -(half / cell - 0.5), (half / cell - 0.5)));
      var line2 = (kL + 0.5) * cell;
      var along2 = window.RNG.range(rL, -half + 8, half - 8);
      var side = rL() < 0.5 ? -1 : 1;
      var off = CFG.map.roadWidth / 2 - 0.6;
      var x2 = vertical2 ? line2 + side * off : along2;
      var z2 = vertical2 ? along2 : line2 + side * off;
      if (Math.hypot(x2 - SPAWN.x, z2 - SPAWN.z) < 8) continue;
      if (claims.hits(x2, z2, 0.8, false)) continue;
      var yB2 = heightAt(x2, z2);
      var fallen = rL() < 0.22;
      dummy.position.set(x2, yB2, z2);
      var ry2;
      if (vertical2) ry2 = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      else ry2 = side > 0 ? Math.PI : 0;
      if (fallen) {
        dummy.rotation.set((rL() - 0.5) * 0.3, ry2, (rL() < 0.5 ? -1 : 1) * window.RNG.range(rL, 1.35, 1.55));
        dummy.position.y = yB2 + 0.32;
      } else {
        dummy.rotation.set(0, ry2, 0);
      }
      dummy.updateMatrixWorld(true);
      lampPole.push({ m: poleObj.matrixWorld.clone() });
      lampArm.push({ m: armObj.matrixWorld.clone() });
      lampHead.push({ m: headObj.matrixWorld.clone() });
      claims.insert(x2, z2, 0.7, false, 'lamp');
      if (!fallen) {
        boxCollider(x2, yB2, z2, 0.32, 5.6, 0.32);
      } else {
        var tip = new T.Vector3(0, 5.6, 0).applyMatrix4(poleObj.matrixWorld);
        addCollider(aabb(Math.min(x2, tip.x) - 0.18, yB2, Math.min(z2, tip.z) - 0.18, Math.max(x2, tip.x) + 0.18, yB2 + 0.4, Math.max(z2, tip.z) + 0.18), LAYERS.PROP);
        addShadow(x2, z2, 2.2, yB2);
      }
    }
    dummy.remove(poleObj); dummy.remove(armObj); dummy.remove(headObj);

    // ---------- сборка всех instanced-мешей ----------
    prog(0.92);
    await new Promise(function (res) { requestAnimationFrame(res); });

    instVaried(rockGeos, M.rock, rockItems, { cast: true, name: 'Rocks' });
    instVaried(chunkGeos, M.rubble, chunkItems, { cast: true, name: 'Chunks' });
    inst(brickGeo, M.brick, brickItems, { name: 'Bricks' });
    inst(plankGeo, M.wood, plankItems, { name: 'Planks' });
    inst(rebarGeo, M.rebar, rebarItems, { cast: false, name: 'Rebar' });
    inst(logGeo, M.bark, logItems, { cast: true, name: 'Logs' });
    instVaried(treeDefs.map(function (d) { return d.geo; }), M.bark, trunkItems, { cast: true, name: 'TreeTrunks' });
    instVaried(bushDefs.map(function (d) { return d.geo; }), M.bark, bushTwigItems, { cast: true, name: 'BushTwigs' });
    // листва: карточки-кластеры с alpha-test; тени — через customDepthMaterial
    var leafGeo = new T.PlaneGeometry(1, 1);
    var leafDepthGreen = new T.MeshDepthMaterial({
      depthPacking: T.RGBADepthPacking, map: M.leafMaps.green, alphaTest: 0.38
    });
    var leafDepthDry = new T.MeshDepthMaterial({
      depthPacking: T.RGBADepthPacking, map: M.leafMaps.dry, alphaTest: 0.38
    });
    var leavesG = inst(leafGeo, M.leafGreen, leafGreenItems, { cast: true, name: 'LeavesGreen' });
    if (leavesG) leavesG.customDepthMaterial = leafDepthGreen;
    var leavesD = inst(leafGeo, M.leafDry, leafDryItems, { cast: true, name: 'LeavesDry' });
    if (leavesD) leavesD.customDepthMaterial = leafDepthDry;
    // песчаные наносы: низкие купола
    var driftGeo = new T.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    inst(driftGeo, M.sand, driftItems, { cast: false, name: 'SandDrifts' });
    inst(paperGeo, M.paper, paperItems, { cast: false, name: 'Papers' });
    inst(glassGeo, M.glassShard, glassItems, { cast: false, name: 'Glass' });
    inst(bottleGeo, M.bottle, bottleItems, { cast: false, name: 'Bottles' });
    inst(canGeo, M.can, canItems, { cast: false, name: 'Cans' });
    inst(tireGeo, M.tire, tireItems, { cast: true, name: 'Tires' });
    inst(barrelGeo, M.barrel, barrelItems, { cast: true, name: 'Barrels' });
    for (var cmI = 0; cmI < CM.models.length; cmI++) {
      var cmStates = CM.models[cmI].states;
      for (var csI = 0; csI < cmStates.length; csI++) {
        inst(cmStates[csI], carMat, carBatches[cmI][csI], { cast: true, name: 'Car_' + CM.models[cmI].id + '_' + csI });
      }
    }
    inst(poleGeo, M.pole, lampPole, { cast: true, name: 'LampPoles' });
    inst(armGeo, M.pole, lampArm, { cast: true, name: 'LampArms' });
    inst(headGeo, M.pole, lampHead, { cast: false, name: 'LampHeads' });

    // груды обломков (купола) из city — коллайдеры добавляются здесь
    var moundGeo = new T.SphereGeometry(1, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    var moundItems = [];
    for (var mi2 = 0; mi2 < mounds.length; mi2++) {
      var m2 = mounds[mi2];
      moundItems.push({ x: m2.x, y: m2.y - 0.05, z: m2.z, sx: m2.sx, sy: m2.sy, sz: m2.sz });
      addCollider(aabb(m2.x - m2.sx * 0.8, m2.y, m2.z - m2.sz * 0.8, m2.x + m2.sx * 0.8, m2.y + m2.sy * 0.72, m2.z + m2.sz * 0.8), LAYERS.PROP);
    }
    inst(moundGeo, M.rubble, moundItems, { cast: true, name: 'RubbleMounds' });

    var blobGeo = new T.PlaneGeometry(1, 1);
    blobGeo.rotateX(-Math.PI / 2);
    var blobMesh = inst(blobGeo, M.shadowBlob, shadowItems, { cast: false, recv: false, name: 'ContactShadows' });
    if (blobMesh) blobMesh.renderOrder = 2;

    prog(1);
    return { grassCells: grassCells };
  }

  return { build: build };
})();
