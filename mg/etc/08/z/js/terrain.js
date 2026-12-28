// ============================================================
//  Рельеф: детерминированный heightfield (fBm-шум), воронки от
//  снарядов с валами, протоптанные дороги (рельеф выравнивается),
//  выжженные пятна. Коллизия рельефа — аналитическая heightAt(x,z).
//  Количество воронок и детализация сетки масштабируются под
//  размер карты; воронки индексируются пространственным хэшем,
//  чтобы heightAt оставался быстрым на больших картах.
// ============================================================
window.Terrain = (function () {

  function build(ctx) {
    var T = ctx.T, CFG = ctx.CFG, noise = ctx.noise, env = ctx.env;
    var M = window.Mat.get();
    var seed = ctx.seed;
    var size = CFG.map.size, half = size / 2;
    var cell = CFG.map.blockSize + CFG.map.roadWidth;
    var roadW = CFG.map.roadWidth;
    var smooth = window.Util.smoothstep;
    var areaK = ctx.areaK || (size / 256) * (size / 256);

    // ---------- воронки (количество пропорционально площади карты) ----------
    var r = window.RNG.rngAt(seed, 77, 13, 'craters');
    var craters = [];
    var craterCount = Math.round(CFG.craters.count * areaK);
    for (var i = 0; i < craterCount; i++) {
      for (var a = 0; a < 30; a++) {
        var x = window.RNG.range(r, -half * 0.86, half * 0.86);
        var z = window.RNG.range(r, -half * 0.86, half * 0.86);
        var rad = window.RNG.range(r, CFG.craters.minR, CFG.craters.maxR);
        var depth = window.RNG.range(r, 0.7, CFG.craters.maxDepth);
        if (distRoad(x, z) < roadW / 2 + rad + 1.5) continue;
        if (Math.hypot(x - CFG.spawn.x, z - CFG.spawn.z) < 16) continue;
        var ok = true;
        for (var c = 0; c < craters.length; c++) {
          if (Math.hypot(x - craters[c].x, z - craters[c].z) < craters[c].r + rad + 3) { ok = false; break; }
        }
        if (!ok) continue;
        craters.push({ x: x, z: z, r: rad, depth: depth });
        break;
      }
    }
    ctx.craters = craters;

    // Пространственный хэш воронок: ячейка 16 м больше максимального
    // радиуса влияния (1.45 * maxR ≈ 13.8 м), поэтому достаточно 3×3.
    var hCell = 16;
    var cHash = new Map();
    function hKey(cx, cz) { return (cx + 512) * 4096 + (cz + 512); }
    for (var hi = 0; hi < craters.length; hi++) {
      var hc = craters[hi];
      var key = hKey(Math.floor(hc.x / hCell), Math.floor(hc.z / hCell));
      var arr = cHash.get(key);
      if (!arr) { arr = []; cHash.set(key, arr); }
      arr.push(hc);
    }

    // ---------- расстояние до края дороги ----------
    function distRoad(x, z) {
      var lx = (Math.floor(x / cell) + 0.5) * cell;
      var lz = (Math.floor(z / cell) + 0.5) * cell;
      var m = Math.min(Math.abs(x - lx), Math.abs(z - lz));
      return Math.max(0, m - roadW / 2);
    }
    ctx.distRoad = distRoad;

    // ---------- высота рельефа ----------
    function heightAt(x, z) {
      var h = 1.0 + noise.fbm2(x * 0.012, z * 0.012, 4) * 1.05 + noise.fbm2(x * 0.055 + 31.7, z * 0.055 - 12.3, 2) * 0.4;
      // дороги выровнены (асфальт)
      var lx = (Math.floor(x / cell) + 0.5) * cell;
      var lz = (Math.floor(z / cell) + 0.5) * cell;
      var m = Math.min(Math.abs(x - lx), Math.abs(z - lz));
      var mask = 1 - smooth(roadW / 2, roadW / 2 + 2.4, m);
      h *= (1 - mask);
      // воронки: чаша + вал (только из соседних ячеек хэша)
      if (craters.length) {
        var cx0 = Math.floor(x / hCell), cz0 = Math.floor(z / hCell);
        for (var gx = cx0 - 1; gx <= cx0 + 1; gx++) {
          for (var gz = cz0 - 1; gz <= cz0 + 1; gz++) {
            var list = cHash.get(hKey(gx, gz));
            if (!list) continue;
            for (var i = 0; i < list.length; i++) {
              var c = list[i];
              var d = Math.hypot(x - c.x, z - c.z) / c.r;
              if (d < 1.45) {
                if (d < 1) h -= c.depth * (1 - d * d);
                var rim = Math.exp(-((d - 1.12) * (d - 1.12)) / (0.18 * 0.18));
                h += c.depth * 0.32 * rim;
              }
            }
          }
        }
      }
      return h;
    }
    ctx.heightAt = heightAt;

    // ---------- меш земли (детализация растёт с размером карты) ----------
    var seg = Math.round(CFG.quality.terrainSegments * size / 256);
    seg = Math.min(800, Math.max(64, seg));
    var geo = new T.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var cA = new T.Color(0x6e5c46), cB = new T.Color(0x7f6d55), cC = new T.Color(0x5b4c3b), tmp = new T.Color();
    for (var vi = 0; vi < pos.count; vi++) {
      var vx = pos.getX(vi), vz = pos.getZ(vi);
      var vy = heightAt(vx, vz);
      pos.setY(vi, vy);
      var n1 = noise.fbm2(vx * 0.05, vz * 0.05, 3);
      var n2 = noise.fbm2(vx * 0.013 + 8.2, vz * 0.013 - 4.4, 3);
      tmp.copy(cA).lerp(n1 > 0 ? cB : cC, Math.min(1, Math.abs(n1) * 1.6));
      tmp.multiplyScalar(0.86 + 0.14 * n2);
      // закопчённость у воронок (соседние ячейки хэша)
      if (craters.length) {
        var qx = Math.floor(vx / hCell), qz = Math.floor(vz / hCell);
        for (var hx = qx - 1; hx <= qx + 1; hx++) {
          for (var hz = qz - 1; hz <= qz + 1; hz++) {
            var cl = cHash.get(hKey(hx, hz));
            if (!cl) continue;
            for (var ci = 0; ci < cl.length; ci++) {
              var cc = cl[ci];
              var dd = Math.hypot(vx - cc.x, vz - cc.z) / cc.r;
              if (dd < 1.35) tmp.multiplyScalar(0.35 + 0.65 * smooth(0.25, 1.2, dd));
            }
          }
        }
      }
      colors[vi * 3] = tmp.r; colors[vi * 3 + 1] = tmp.g; colors[vi * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    // метрические UV земли: тайл 4 м (число повторов пропорционально размеру карты)
    M.dirt.map.repeat.set(size / 4, size / 4);
    var mesh = new T.Mesh(geo, M.dirt);
    mesh.receiveShadow = true;
    mesh.name = 'Ground';
    env.add(mesh);

    // ---------- дороги (одним мешем: 2*nL полос, разметка вдоль) ----------
    // Линии идут по серединам «квартальных» ячеек: (k+0.5)*cell.
    var nL = Math.floor(half / cell + 0.5);
    var tilesAlong = Math.max(1, Math.round(size / 32));
    M.asphaltLines.map.repeat.set(1, tilesAlong);
    var rp = [], rn = [], ruv = [], ridx = [], rv = 0;
    function roadQuad(x0, x1, z0, z1, y, horizontal) {
      // горизонтальная дорога: u — поперёк (по z), v — вдоль (по x); вертикальная: наоборот
      rp.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
      rn.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      if (horizontal) {
        ruv.push(0, (x0 + half) / size, 0, (x1 + half) / size, 1, (x1 + half) / size, 1, (x0 + half) / size);
      } else {
        ruv.push(0, (z0 + half) / size, 1, (z0 + half) / size, 1, (z1 + half) / size, 0, (z1 + half) / size);
      }
      ridx.push(rv, rv + 2, rv + 1, rv, rv + 3, rv + 2);
      rv += 4;
    }
    var hw = roadW / 2;
    for (var k = -nL; k < nL; k++) {
      var p = (k + 0.5) * cell;
      roadQuad(p - hw, p + hw, -half, half, 0.07, false);
      roadQuad(-half, half, p - hw, p + hw, 0.12, true);
    }
    if (rv) {
      var rg = new T.BufferGeometry();
      rg.setAttribute('position', new T.Float32BufferAttribute(rp, 3));
      rg.setAttribute('normal', new T.Float32BufferAttribute(rn, 3));
      rg.setAttribute('uv', new T.Float32BufferAttribute(ruv, 2));
      rg.setIndex(ridx);
      var roadsMesh = new T.Mesh(rg, M.asphaltLines);
      roadsMesh.receiveShadow = true;
      roadsMesh.matrixAutoUpdate = false;
      roadsMesh.name = 'Roads';
      env.add(roadsMesh);
    }

    // ---------- выжженные пятна вокруг воронок ----------
    if (craters.length) {
      var plane = new T.PlaneGeometry(1, 1);
      plane.rotateX(-Math.PI / 2);
      var decalItems = [];
      for (var di = 0; di < craters.length; di++) {
        var cr = craters[di];
        var fr = [1.18, 1.45];
        for (var fi = 0; fi < fr.length; fi++) {
          var rr = cr.r * fr[fi];
          var y = 0;
          for (var s4 = 0; s4 < 4; s4++) {
            var ax = cr.x + Math.cos(s4 * 1.57) * rr * 0.7;
            var az = cr.z + Math.sin(s4 * 1.57) * rr * 0.7;
            y = Math.max(y, heightAt(ax, az));
          }
          decalItems.push({ x: cr.x, y: y + 0.15, z: cr.z, sx: rr * 2, sy: 1, sz: rr * 2 });
        }
      }
      var dm = new T.InstancedMesh(plane, M.scorch, decalItems.length);
      var m4 = new T.Matrix4(), q4 = new T.Quaternion(), sV = new T.Vector3(), pV = new T.Vector3();
      for (var di2 = 0; di2 < decalItems.length; di2++) {
        var it = decalItems[di2];
        pV.set(it.x, it.y, it.z); sV.set(it.sx, 1, it.sz);
        m4.compose(pV, q4, sV);
        dm.setMatrixAt(di2, m4);
      }
      dm.renderOrder = 2;
      dm.receiveShadow = false;
      dm.castShadow = false;
      dm.frustumCulled = false;
      dm.name = 'Scorch';
      env.add(dm);
    }

    return { craters: craters, heightAt: heightAt, distRoad: distRoad };
  }

  return { build: build };
})();
