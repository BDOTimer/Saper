window.GunModels = (function () {
  'use strict';
  const T = window.THREE;

  let MATS = null;
  // Базовые плоские материалы — запасной вариант, если js/gunmats.js не
  // подключён или canvas/PMREM недоступны (например, в Node-тестах).
  function fallbackMats() {
    const std = (color, metalness, roughness, em) => {
      const c = new T.Color(color);
      if (c.convertSRGBToLinear) c.convertSRGBToLinear();
      return new T.MeshStandardMaterial({
        color: c, metalness: metalness, roughness: roughness, side: T.DoubleSide,
        emissive: c.clone().multiplyScalar(em === undefined ? 0.14 : em),
        emissiveIntensity: 1
      });
    };
    return {
      steel:   std(0x5c626a, 0.42, 0.42),
      blue:    std(0x363c44, 0.40, 0.40),
      bright:  std(0xc6ccd2, 0.55, 0.26),
      dark:    std(0x1f2125, 0.20, 0.66),
      polymer: std(0x282a2c, 0.06, 0.80),
      wood:    std(0x59361e, 0.03, 0.52),
      woodDk:  std(0x2f1c0e, 0.03, 0.62),
      leather: std(0x3d2b1b, 0.03, 0.88),
      glove:   std(0x3d342b, 0.02, 0.92),
      gloveLt: std(0x564b3d, 0.02, 0.86),
      pad:     std(0x675744, 0.03, 0.80),
      sleeve:  std(0x4a4d3c, 0.02, 0.90, 0.12),
      cuff:    std(0x27251f, 0.04, 0.82),
      brass:   std(0xcfa551, 0.60, 0.28),
      red:     std(0xa52d21, 0.05, 0.62),
      lens: (() => {
        const c = new T.Color(0x0c252b);
        if (c.convertSRGBToLinear) c.convertSRGBToLinear();
        const e = new T.Color(0x1d4d59);
        if (e.convertSRGBToLinear) e.convertSRGBToLinear();
        return new T.MeshStandardMaterial({
          color: c, emissive: e, emissiveIntensity: 0.55,
          metalness: 0.7, roughness: 0.08, transparent: true, opacity: 0.86, side: T.DoubleSide
        });
      })(),
      sight: new T.MeshBasicMaterial({ color: 0x9df3c4 })
    };
  }

  function getMats() {
    if (MATS) return MATS;
    MATS = (window.GunMats && window.GunMats.get) ? window.GunMats.get() : fallbackMats();
    return MATS;
  }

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

  function rbox(w, h, d, r, b) {
    b = b === undefined ? 0.006 : b;
    b = Math.min(b, d / 2 - 0.0005, w / 2 - 0.0005, h / 2 - 0.0005);
    if (b < 0.0005) b = 0;
    const sw = Math.max(0.001, w - 2 * b), sh = Math.max(0.001, h - 2 * b);
    const rr = Math.max(0.0005, Math.min(r === undefined ? 0.004 : r, sw / 2, sh / 2) - b * 0.5);
    const depth = Math.max(0.001, d - 2 * b);
    const shape = roundedRectShape(sw, sh, rr);
    const g = new T.ExtrudeGeometry(shape, {
      depth: depth, steps: 1, curveSegments: 4,
      bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2
    });
    g.translate(0, 0, -depth / 2);
    return g;
  }

  function sideGeo(shape, thickness, bevel) {
    const b = bevel === undefined ? 0.006 : bevel;
    const depth = Math.max(0.001, thickness - 2 * b);
    const g = new T.ExtrudeGeometry(shape, {
      depth: depth, steps: 1, curveSegments: 8,
      bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2
    });
    g.translate(0, 0, -depth / 2);
    g.rotateY(-Math.PI / 2);
    return g;
  }

  function latheZ(profile, seg) {
    const pts = [];
    for (let i = 0; i < profile.length; i++) {
      pts.push(new T.Vector2(Math.max(0.0005, profile[i][0]), profile[i][1]));
    }
    const g = new T.LatheGeometry(pts, seg || 16);
    g.rotateX(Math.PI / 2);
    return g;
  }

  function addMesh(b, geo, x, y, z, rx, ry, rz) {
    const pos = new T.Vector3(x || 0, y || 0, z || 0);
    const eul = new T.Euler(rx || 0, ry || 0, rz || 0, 'XYZ');
    const q = new T.Quaternion().setFromEuler(eul);
    const m = new T.Matrix4().compose(pos, q, new T.Vector3(1, 1, 1));
    geo.applyMatrix4(m);
    const ni = geo.index ? geo.toNonIndexed() : geo;
    if (ni !== geo) geo.dispose();
    b.parts.push({ geo: ni, mat: geo.userData.mat || '' });
    return ni;
  }

  // Размер тайла текстуры в метрах модели для каждой группы материалов
  // (1 / tile — частота повтора UV на метр).
  const UV_TILE = {
    wood: 0.28, woodDk: 0.28, steel: 0.22, blue: 0.22, bright: 0.22, dark: 0.20,
    polymer: 0.10, leather: 0.12, glove: 0.06, gloveLt: 0.06, pad: 0.08,
    sleeve: 0.10, cuff: 0.09, brass: 0.07, red: 0.08, lens: 0.10, sight: 0.10
  };

  class Builder {
    constructor() { this.parts = []; }

    add(geo, matKey, x, y, z, rx, ry, rz) {
      geo.userData.mat = matKey;
      addMesh(this, geo, x, y, z, rx, ry, rz);
      return this;
    }

    build(name, opts) {
      opts = opts || {};
      const buckets = new Map();
      for (let i = 0; i < this.parts.length; i++) {
        const part = this.parts[i];
        const key = part.mat || 'steel';
        let bucket = buckets.get(key);
        if (!bucket) { bucket = { p: [], n: [], uv: [] }; buckets.set(key, bucket); }
        const tile = 1 / (UV_TILE[key] || 0.15);
        const pa = part.geo.attributes.position.array;
        const na = part.geo.attributes.normal.array;
        const pa3 = pa.length / 3;
        for (let v = 0; v < pa3; v++) {
          const k3 = v * 3;
          const x = pa[k3], y = pa[k3 + 1], z = pa[k3 + 2];
          bucket.p.push(x, y, z);
          bucket.n.push(na[k3], na[k3 + 1], na[k3 + 2]);
          // Коробочная проекция UV по доминирующей оси нормали в модельных
          // координатах: волокно дерева/шлифовка идут вдоль ствола (Z).
          const ax = Math.abs(na[k3]), ay = Math.abs(na[k3 + 1]), az = Math.abs(na[k3 + 2]);
          let u, w;
          if (az > ax && az > ay) { u = x; w = y; }
          else if (ax >= ay) { u = z; w = y; }
          else { u = z; w = x; }
          bucket.uv.push(u * tile, w * tile);
        }
        part.geo.dispose();
      }
      this.parts.length = 0;
      const mats = getMats();
      const group = new T.Group();
      group.name = name || 'Gun';
      buckets.forEach((bucket, key) => {
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(bucket.p, 3));
        geo.setAttribute('normal', new T.Float32BufferAttribute(bucket.n, 3));
        geo.setAttribute('uv', new T.Float32BufferAttribute(bucket.uv, 2));
        geo.computeBoundingSphere();
        geo.computeBoundingBox();
        const mesh = new T.Mesh(geo, mats[key] || mats.steel);
        mesh.name = (name || 'Gun') + '_' + key;
        mesh.castShadow = !!opts.cast;
        mesh.receiveShadow = !!opts.receive;
        if (opts.noCull) mesh.frustumCulled = false;
        group.add(mesh);
      });
      return group;
    }
  }

  // ==========================================================
  //  Сочленённые руки для оружия игрока (от первого лица):
  //  рукав-предплечье, запястье, ладонь, 4 пальца по 3 фаланги
  //  и большой палец. Узлы ArmR/HandR/ArmL/HandL и R_*/L_*
  //  анимируются в WeaponRig.
  // ==========================================================
  const Z_AXIS = new T.Vector3(0, 0, 1);
  const Y_AXIS = new T.Vector3(0, 1, 0);

  function quatZTo(dir) {
    return new T.Quaternion().setFromUnitVectors(Z_AXIS, dir.clone().normalize());
  }

  function noHandCull(g) {
    g.traverse((o) => {
      if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; }
    });
    return g;
  }

  // овальная капсула вдоль +Z: мягкая объёмная фаланга/сегмент перчатки
  function capsuleZ(w, th, len, radialSeg) {
    const r = Math.max(0.0008, Math.min(w, th) * 0.5);
    const body = Math.max(0.0005, len - 2 * r);
    const g = new T.CapsuleGeometry(r, body, 4, radialSeg || 12);
    g.rotateX(Math.PI / 2);
    g.scale(w / (2 * r), th / (2 * r), 1);
    return g;
  }

  // сегмент пальца между суставами 0 и len: сферы-шарниры полного радиуса
  // в обоих суставах (стыки без «перетяжек»), лёгкий выпуск за сустав
  function capsuleSpan(w, th, len, radialSeg) {
    const r = Math.max(0.0008, Math.min(w, th) * 0.5);
    const g = new T.CapsuleGeometry(r, Math.max(0.0005, len), 4, radialSeg || 12);
    g.rotateX(Math.PI / 2);
    g.scale(w / (2 * r), th / (2 * r), 1);
    g.translate(0, 0, len * 0.5);
    return g;
  }

  // концевая фаланга: полный радиус у основания, округлый кончик ровно в len
  function capsuleTip(w, th, len, radialSeg) {
    const r = Math.max(0.0008, Math.min(w, th) * 0.5);
    const body = Math.max(0.0005, len - r);
    const g = new T.CapsuleGeometry(r, body, 4, radialSeg || 12);
    g.rotateX(Math.PI / 2);
    g.scale(w / (2 * r), th / (2 * r), 1);
    g.translate(0, 0, body * 0.5);
    return g;
  }

  // эллипсоид (сглаженный объём ладони/подушечки)
  function ellipsoid(rx, ry, rz, segW, segH) {
    const g = new T.SphereGeometry(1, segW || 16, segH || 12);
    g.scale(rx, ry, rz);
    return g;
  }

  function addSleeveParts(B, L, rW, rE) {
    const rAt = (t) => rW + (rE - rW) * t; // t=0 локоть, t=1 запястье
    // рукав: эллиптический конус от локтя (y=0) к запястью (y=L);
    // длинный (локоть уходит за нижний край экрана) и с мягкими складками
    const mainLen = L * 0.95;
    const main = new T.CylinderGeometry(rW * 1.06, rE, mainLen, 22, 3);
    main.scale(0.84, 1, 1.08);
    B.add(main, 'sleeve', 0, mainLen * 0.5, 0);
    // мягкие складки ткани — широкие овальные валики, плавно выступающие
    // за конус рукава (тор врезан внутрь, наружу видна только мягкая дуга)
    const folds = [
      [0.30, 0.075, 0.0110],
      [0.46, 0.045, 0.0090],
      [0.62, 0.065, 0.0100],
      [0.78, 0.040, 0.0080]
    ];
    for (let i = 0; i < folds.length; i++) {
      const t = folds[i][0], bulge = folds[i][1], tube = folds[i][2];
      const base = rAt(t);
      const outer = base * (1 + bulge);
      const major = Math.max(base * 0.65, outer - tube);
      const fg = new T.TorusGeometry(major, tube, 8, 24);
      fg.rotateX(Math.PI / 2);
      fg.scale(0.84, 1, 1.08);
      B.add(fg, 'sleeve', 0, L * t, 0);
    }
    // кожаная крага у запястья с валиками по краям
    const cuffLen = 0.078;
    const cuff = new T.CylinderGeometry(rW * 1.09, rW * 1.18, cuffLen, 20, 1);
    cuff.scale(0.85, 1, 1.09);
    B.add(cuff, 'leather', 0, L - cuffLen * 0.44, 0);
    const rimLo = new T.TorusGeometry(rW * 1.155, 0.0055, 6, 22);
    rimLo.rotateX(Math.PI / 2);
    rimLo.scale(0.85, 1, 1.09);
    B.add(rimLo, 'cuff', 0, L - cuffLen * 0.92, 0);
    const rimHi = new T.TorusGeometry(rW * 1.075, 0.0045, 6, 22);
    rimHi.rotateX(Math.PI / 2);
    rimHi.scale(0.85, 1, 1.09);
    B.add(rimHi, 'cuff', 0, L - 0.006, 0);
    // ремешок с пряжкой
    const strap = new T.CylinderGeometry(rW * 1.215, rW * 1.215, 0.019, 20, 1);
    strap.scale(0.86, 1, 1.1);
    B.add(strap, 'cuff', 0, L - 0.048, 0);
    B.add(rbox(0.011, 0.022, 0.017, 0.004, 0.002), 'steel', rW * 0.96, L - 0.048, rW * 0.34);
    B.add(rbox(0.012, 0.005, 0.022, 0.002, 0.001), 'bright', rW * 0.97, L - 0.048, rW * 0.35);
    // мягкий внутренний манжет под крагой (переход к кисти)
    const inner = new T.CylinderGeometry(rW * 0.97, rW * 1.01, 0.016, 20, 1);
    inner.scale(0.84, 1, 1.08);
    B.add(inner, 'cuff', 0, L - 0.002, 0);
    // подгиб у локтя с утолщённым валиком (за пределами кадра)
    const hem = new T.CylinderGeometry(rE * 0.99, rE * 1.02, 0.030, 20, 1);
    hem.scale(0.84, 1, 1.08);
    B.add(hem, 'sleeve', 0, 0.016, 0);
    const hemRim = new T.TorusGeometry(rE * 1.01, 0.005, 6, 22);
    hemRim.rotateX(Math.PI / 2);
    hemRim.scale(0.84, 1, 1.08);
    B.add(hemRim, 'sleeve', 0, 0.029, 0);
  }

  // одна фаланга пальца (вдоль +Z, от сустава в 0 до следующего сустава в len)
  // padDir — направление тыльной стороны пальца в осях сустава (для накладки)
  function buildPhalanx(name, len, w, th, tip, prox, padDir) {
    const B = new Builder();
    const s = Math.min(w, th);
    // мягкая капсульная фаланга вместо коробки; на стыках — полная толщина
    B.add(tip ? capsuleTip(w, th, len, 12) : capsuleSpan(w, th, len, 12), 'glove', 0, 0, 0);
    // накладка из кожи на внешней (тыльной) стороне сгиба
    if (padDir && (Math.abs(padDir.x) + Math.abs(padDir.y) > 0.01)) {
      const off = s * 0.22;
      const pw = w * (tip ? 0.74 : 0.80);
      const pt = th * (tip ? 0.68 : 0.74);
      const plen = len * (tip ? 0.54 : 0.58);
      const pz = len * (tip ? 0.58 : 0.48);
      B.add(capsuleZ(pw, pt, plen, 10), 'pad', padDir.x * off, padDir.y * off, pz);
    }
    return noHandCull(B.build(name, { noCull: true }));
  }

  // цепочка из 3 фаланг: pts = [MCP, PIP, DIP, кончик] в осях parent;
  // curlAxis — ось сгибания в осях parent, curlSign: +1/-1 — «сжать»;
  // center — центр хвата в осях parent (для расчёта внешней стороны пальца)
  function buildFingerChain(parent, name, pts, w, th, curlAxis, curlSign, center) {
    const widths = [1, 0.95, 0.88];
    let prevJoint = null, prevQ = null, prevLen = 0;
    for (let i = 0; i < 3; i++) {
      const d = pts[i + 1].clone().sub(pts[i]);
      const len = d.length();
      d.normalize();
      const absQ = quatZTo(d);
      const joint = new T.Group();
      joint.name = name + '_' + (i + 1);
      if (i === 0) {
        joint.position.copy(pts[i]);
        joint.quaternion.copy(absQ);
        parent.add(joint);
      } else {
        joint.position.set(0, 0, prevLen);
        joint.quaternion.copy(prevQ).invert().multiply(absQ);
        prevJoint.add(joint);
      }
      joint.userData.baseQ = joint.quaternion.clone();
      joint.userData.curlAxis = curlAxis.clone().applyQuaternion(absQ.clone().invert()).normalize();
      joint.userData.curlSign = curlSign;
      // внешняя (тыльная) сторона фаланги: от центра хвата через середину сегмента
      const mid = pts[i].clone().add(pts[i + 1]).multiplyScalar(0.5);
      const radial = center ? mid.clone().sub(center) : mid.clone().sub(pts[0]);
      radial.addScaledVector(d, -radial.dot(d));
      if (radial.lengthSq() < 1e-10) radial.set(0, 1, 0).addScaledVector(d, -d.y);
      radial.normalize().applyQuaternion(absQ.clone().invert());
      joint.add(buildPhalanx(name + '_seg' + (i + 1), len, w * widths[i], th * widths[i], i === 2, i === 0, radial));
      prevJoint = joint; prevQ = absQ; prevLen = len;
    }
  }

  // смещение набора точек [x,y,z] на вектор o
  function offPts(arr, o) {
    return arr.map((p) => new T.Vector3(p[0] - o[0], p[1] - o[1], p[2] - o[2]));
  }

  // -------- ладони (в осях кисти, от запястья) --------
  // правая кисть на пистолетной рукояти / шейке приклада;
  // bridge — перемычка между манжетой и ладонью (для тонкой шейки приклада)
  function palmRightGrip(PB, bridge) {
    // объёмная ладонь: мягкая тыльная часть, основание кисти, подушечки
    PB.add(ellipsoid(0.021, 0.054, 0.047, 18, 14), 'glove', -0.002, 0.094, 0.034);
    PB.add(ellipsoid(0.023, 0.030, 0.030, 16, 12), 'glove', 0.001, 0.026, 0.023);
    if (bridge) PB.add(rbox(0.041, 0.040, 0.070, 0.017, 0.008), 'glove', 0.001, 0.032, 0.026);
    // подушечка большого пальца (тенар) и мизинца (гипотенар)
    PB.add(ellipsoid(0.016, 0.023, 0.033, 14, 10), 'gloveLt', -0.011, 0.127, 0.014);
    PB.add(ellipsoid(0.014, 0.022, 0.030, 14, 10), 'gloveLt', -0.009, 0.064, 0.022);
    // кожаная тыльная накладка и ремешки
    PB.add(ellipsoid(0.008, 0.038, 0.032, 16, 10), 'leather', 0.015, 0.096, 0.037);
    PB.add(rbox(0.010, 0.016, 0.060, 0.004, 0.002), 'cuff', 0.018, 0.060, 0.036);
    PB.add(rbox(0.010, 0.016, 0.060, 0.004, 0.002), 'cuff', 0.018, 0.126, 0.034);
    // ряд отдельных накладок на костяшках у основания пальцев
    const kY = [0.126, 0.100, 0.073, 0.048];
    for (let i = 0; i < kY.length; i++) {
      PB.add(ellipsoid(0.010, 0.013, 0.014, 12, 8), 'pad', 0.011, kY[i], 0.058);
    }
    // манжета у запястья
    PB.add(rbox(0.050, 0.050, 0.054, 0.017, 0.008), 'glove', 0.002, 0.012, 0.020);
    PB.add(rbox(0.054, 0.020, 0.060, 0.009, 0.004), 'leather', 0.002, -0.008, 0.018);
  }

  // левая кисть под цевьём
  function palmLeftForend(LB2) {
    // ладонь под цевьём, слегка «чашкой»
    LB2.add(ellipsoid(0.042, 0.021, 0.056, 18, 12), 'glove', -0.038, 0.020, 0.066, -0.04, 0, 0.10);
    // основание ладони/запястье
    LB2.add(ellipsoid(0.026, 0.021, 0.030, 14, 10), 'glove', -0.014, 0.012, 0.028);
    // подушечки тенара (большой палец) и гипотенара (мизинец)
    LB2.add(ellipsoid(0.015, 0.016, 0.026, 12, 8), 'gloveLt', -0.071, 0.010, 0.046);
    LB2.add(ellipsoid(0.020, 0.014, 0.020, 12, 8), 'gloveLt', -0.020, 0.006, 0.030);
    // накладка на тыльной стороне кисти и ремешки
    LB2.add(ellipsoid(0.030, 0.006, 0.034, 16, 8), 'leather', -0.038, 0.002, 0.066);
    LB2.add(rbox(0.084, 0.012, 0.015, 0.004, 0.002), 'cuff', -0.038, 0.004, 0.044);
    LB2.add(rbox(0.084, 0.012, 0.015, 0.004, 0.002), 'cuff', -0.038, 0.005, 0.088);
    // ряд накладок на костяшках у основания пальцев
    const kZ = [0.104, 0.077, 0.050, 0.023];
    for (let i = 0; i < kZ.length; i++) {
      LB2.add(ellipsoid(0.018, 0.008, 0.013, 12, 8), 'pad', -0.006, 0.004, kZ[i]);
    }
    // манжета у запястья
    LB2.add(ellipsoid(0.024, 0.024, 0.026, 14, 10), 'glove', 0.002, 0.010, 0.012);
    LB2.add(rbox(0.054, 0.016, 0.058, 0.007, 0.004), 'leather', 0.002, -0.008, 0.012);
  }

  // -------- пальцы --------
  // запястье правой кисти относительно точки хвата в осях кисти
  const HAND_R_O = [0.052, -0.085, -0.035];
  // запястье левой кисти относительно цевья (основание хвата)
  const HAND_L_O = [0.034, -0.078, -0.064];

  // правая кисть на пистолетной рукояти: указательный на спуске, три обжимают рукоять
  const GRIP_FINGERS_R = {
    R_Index: { pts: offPts([[0.034, 0.042, 0.027], [0.008, 0.060, 0.050], [-0.014, 0.074, 0.054], [-0.002, 0.084, 0.041]], HAND_R_O), w: 0.0205, th: 0.021 },
    R_Middle: { pts: offPts([[0.035, 0.014, 0.027], [0.014, 0.018, 0.048], [-0.016, 0.015, 0.046], [-0.036, 0.008, 0.022]], HAND_R_O), w: 0.0225, th: 0.0225 },
    R_Ring: { pts: offPts([[0.035, -0.013, 0.027], [0.014, -0.009, 0.048], [-0.016, -0.012, 0.046], [-0.036, -0.019, 0.022]], HAND_R_O), w: 0.0215, th: 0.0215 },
    R_Pinky: { pts: offPts([[0.034, -0.038, 0.026], [0.015, -0.034, 0.046], [-0.012, -0.037, 0.044], [-0.031, -0.044, 0.023]], HAND_R_O), w: 0.019, th: 0.0195 },
    R_Thumb: { pts: offPts([[0.032, 0.044, -0.030], [0.004, 0.069, -0.052], [-0.034, 0.072, -0.040], [-0.040, 0.067, -0.004]], HAND_R_O), w: 0.025, th: 0.024 }
  };

  // левая кисть под цевьём: четыре пальца обхватывают цевьё справа, большой слева
  const FOREND_FINGERS_L = {
    L_Index: { pts: offPts([[0.032, -0.064, 0.040], [0.054, -0.030, 0.040], [0.055, 0.002, 0.040], [0.046, 0.028, 0.040]], HAND_L_O), w: 0.021, th: 0.022 },
    L_Middle: { pts: offPts([[0.032, -0.064, 0.013], [0.054, -0.030, 0.013], [0.055, 0.002, 0.013], [0.046, 0.028, 0.013]], HAND_L_O), w: 0.0225, th: 0.0225 },
    L_Ring: { pts: offPts([[0.032, -0.064, -0.014], [0.054, -0.030, -0.014], [0.055, 0.002, -0.014], [0.046, 0.028, -0.014]], HAND_L_O), w: 0.0215, th: 0.0215 },
    L_Pinky: { pts: offPts([[0.032, -0.064, -0.041], [0.054, -0.032, -0.041], [0.054, -0.002, -0.041], [0.045, 0.022, -0.041]], HAND_L_O), w: 0.019, th: 0.0195 },
    L_Thumb: { pts: offPts([[-0.034, -0.060, -0.020], [-0.052, -0.032, -0.004], [-0.054, -0.002, 0.012], [-0.048, 0.022, 0.030]], HAND_L_O), w: 0.025, th: 0.024 }
  };

  // правая кисть на шейке приклада дробовика: пальцы обхватывают снизу,
  // указательный лежит на спуске, большой — сверху (точки в осях модели)
  const STOCK_FINGERS_R = {
    R_Index: { abs: true, axis: Z_AXIS, sign: -1, w: 0.0205, th: 0.021, pts: [[0.045, -0.026, -0.098], [0.031, -0.049, -0.074], [0.014, -0.062, -0.058], [0.000, -0.068, -0.044]] },
    R_Middle: { abs: true, axis: Z_AXIS, sign: -1, w: 0.0225, th: 0.0225, pts: [[0.047, -0.030, -0.122], [0.038, -0.051, -0.115], [0.010, -0.050, -0.110], [-0.018, -0.037, -0.103]] },
    R_Ring: { abs: true, axis: Z_AXIS, sign: -1, w: 0.0215, th: 0.0215, pts: [[0.047, -0.032, -0.146], [0.036, -0.054, -0.144], [0.008, -0.060, -0.139], [-0.016, -0.050, -0.134]] },
    R_Pinky: { abs: true, axis: Z_AXIS, sign: -1, w: 0.019, th: 0.0195, pts: [[0.045, -0.036, -0.170], [0.035, -0.058, -0.168], [0.010, -0.066, -0.164], [-0.012, -0.058, -0.160]] },
    R_Thumb: { abs: true, axis: Z_AXIS, sign: 1, w: 0.025, th: 0.024, pts: [[0.033, 0.045, -0.152], [0.018, 0.074, -0.140], [-0.010, 0.075, -0.132], [-0.034, 0.064, -0.126]] }
  };

  // -------- сборка рук по конфигурации --------
  // right: { grip+euler+wristOffset | wrist, elbow, sleeve:[rW,rE], palm(B), fingers }
  // left:  { wrist, elbow, sleeve:[rW,rE], palm(B), fingers, parent? }
  // fingers[*]: { pts, w, th, abs?, axis?, sign? } — abs: pts в осях модели
  function buildHandsRig(cfg) {
    const root = new T.Group();
    root.name = cfg.name;

    const R = cfg.right;
    if (R) {
      const gq = new T.Quaternion().setFromEuler(new T.Euler(R.euler[0], R.euler[1] || 0, R.euler[2] || 0));
      let WR;
      if (R.wrist) WR = new T.Vector3().fromArray(R.wrist);
      else {
        const G = new T.Vector3().fromArray(R.grip);
        WR = new T.Vector3().fromArray(R.wristOffset).applyQuaternion(gq).add(G);
      }
      const ER = WR.clone().add(new T.Vector3().fromArray(R.elbow));
      const LR = ER.distanceTo(WR);
      const qArmR = new T.Quaternion().setFromUnitVectors(Y_AXIS, WR.clone().sub(ER).normalize());
      const armR = new T.Group();
      armR.name = 'ArmR';
      armR.position.copy(ER);
      armR.quaternion.copy(qArmR);
      armR.userData.baseQ = qArmR.clone();
      const RB = new Builder();
      addSleeveParts(RB, LR, R.sleeve[0], R.sleeve[1]);
      armR.add(noHandCull(RB.build('ForearmR', { noCull: true })));
      const handR = new T.Group();
      handR.name = 'HandR';
      handR.position.set(0, LR, 0);
      const qHandR = qArmR.clone().invert().multiply(gq);
      handR.quaternion.copy(qHandR);
      handR.userData.baseQ = qHandR.clone();
      armR.add(handR);
      root.add(armR);

      const PB = new Builder();
      R.palm(PB);
      handR.add(noHandCull(PB.build('PalmR', { noCull: true })));

      const qInv = gq.clone().invert();
      const centerR = R.center
        ? new T.Vector3().fromArray(R.center).sub(WR).applyQuaternion(qInv)
        : new T.Vector3().fromArray(HAND_R_O).negate();
      for (const key in R.fingers) {
        const f = R.fingers[key];
        const pts = f.abs
          ? f.pts.map((p) => new T.Vector3(p[0], p[1], p[2]).sub(WR).applyQuaternion(qInv))
          : f.pts;
        const axis = f.axis || Y_AXIS;
        const sign = f.sign !== undefined ? f.sign : (key.indexOf('Thumb') >= 0 ? 1 : -1);
        buildFingerChain(handR, key, pts, f.w, f.th, axis, sign, centerR);
      }
    }

    const L = cfg.left;
    if (L) {
      const WL = new T.Vector3().fromArray(L.wrist);
      const EL = WL.clone().add(new T.Vector3().fromArray(L.elbow));
      const LL = EL.distanceTo(WL);
      const qArmL = new T.Quaternion().setFromUnitVectors(Y_AXIS, WL.clone().sub(EL).normalize());
      const armL = new T.Group();
      armL.name = 'ArmL';
      armL.position.copy(EL);
      armL.quaternion.copy(qArmL);
      armL.userData.baseQ = qArmL.clone();
      const LB = new Builder();
      addSleeveParts(LB, LL, L.sleeve[0], L.sleeve[1]);
      armL.add(noHandCull(LB.build('ForearmL', { noCull: true })));
      const handL = new T.Group();
      handL.name = 'HandL';
      handL.position.set(0, LL, 0);
      const qHandL = qArmL.clone().invert();
      handL.quaternion.copy(qHandL);
      handL.userData.baseQ = qHandL.clone();
      armL.add(handL);
      if (L.parent) L.parent.add(armL); else root.add(armL);

      const LB2 = new Builder();
      L.palm(LB2);
      handL.add(noHandCull(LB2.build('PalmL', { noCull: true })));

      const centerL = L.center
        ? new T.Vector3().fromArray(L.center)
        : new T.Vector3().fromArray(HAND_L_O).negate();
      for (const key in L.fingers) {
        const f = L.fingers[key];
        const pts = f.abs
          ? f.pts.map((p) => new T.Vector3(p[0], p[1], p[2]).sub(WL))
          : f.pts;
        const axis = f.axis || Z_AXIS;
        const sign = f.sign !== undefined ? f.sign : (key.indexOf('Thumb') >= 0 ? -1 : 1);
        buildFingerChain(handL, key, pts, f.w, f.th, axis, sign, centerL);
      }
    }

    return root;
  }

  // -------- конфигурации рук по оружию --------
  function buildRifleHands() {
    return buildHandsRig({
      name: 'HandsRifle',
      right: {
        grip: [0, -0.125, -0.115], euler: [0.34, 0, 0], wristOffset: HAND_R_O,
        elbow: [0.085, -0.215, -0.330], sleeve: [0.076, 0.116],
        palm: palmRightGrip, fingers: GRIP_FINGERS_R
      },
      left: {
        wrist: [0.034, -0.083, 0.236], elbow: [-0.260, -0.435, -0.360], sleeve: [0.074, 0.120],
        palm: palmLeftForend, fingers: FOREND_FINGERS_L
      }
    });
  }

  function buildAssaultHands() {
    return buildHandsRig({
      name: 'HandsAssault',
      right: {
        grip: [0, -0.123, -0.12], euler: [0.30, 0, 0], wristOffset: HAND_R_O,
        elbow: [0.085, -0.215, -0.330], sleeve: [0.076, 0.116],
        palm: palmRightGrip, fingers: GRIP_FINGERS_R
      },
      left: {
        wrist: [0.034, -0.098, 0.191], elbow: [-0.260, -0.435, -0.360], sleeve: [0.074, 0.120],
        palm: palmLeftForend, fingers: FOREND_FINGERS_L
      }
    });
  }

  // Дробовик: левая рука держит помпу (Pump), поэтому крепится к её узлу
  function buildShotgunHands(model) {
    const pump = model ? model.getObjectByName('Pump') : null;
    return buildHandsRig({
      name: 'HandsShotgun',
      right: {
        wrist: [0.040, -0.080, -0.192], euler: [0.18, 0, 0],
        center: [0.012, 0.000, -0.135],
        elbow: [0.090, -0.230, -0.350], sleeve: [0.076, 0.116],
        palm: (B) => palmRightGrip(B, true), fingers: STOCK_FINGERS_R
      },
      left: {
        wrist: [0.034, -0.133, 0.231], elbow: [0.105, -0.445, -0.380], sleeve: [0.074, 0.120],
        palm: palmLeftForend, fingers: FOREND_FINGERS_L, parent: pump || null
      }
    });
  }

  // ==========================================================
  //  Винтовка игрока (от первого лица)
  // ==========================================================
  function buildPlayerRifle() {
    const B = new Builder();

    // ствольная коробка
    B.add(rbox(0.078, 0.112, 0.34, 0.02, 0.009), 'steel', 0, 0.015, 0.01);
    B.add(rbox(0.062, 0.028, 0.27, 0.008, 0.005), 'blue', 0, 0.086, -0.01);
    for (let i = 0; i < 9; i++) {
      B.add(new T.BoxGeometry(0.06, 0.012, 0.014), 'steel', 0, 0.105, -0.115 + i * 0.028);
    }
    B.add(new T.BoxGeometry(0.006, 0.036, 0.105), 'dark', 0.0405, 0.042, -0.025);
    B.add(rbox(0.012, 0.028, 0.085, 0.004, 0.003), 'bright', 0.047, 0.043, -0.04);
    B.add(new T.CylinderGeometry(0.0095, 0.0095, 0.075, 10), 'bright', 0.085, 0.048, -0.075, 0, 0, Math.PI / 2);
    B.add(new T.SphereGeometry(0.019, 12, 8), 'blue', 0.125, 0.048, -0.075);
    const pins = [-0.125, -0.06, 0.085, 0.14];
    for (let i = 0; i < pins.length; i++) {
      B.add(new T.CylinderGeometry(0.009, 0.009, 0.007, 10), 'bright', 0.0405, 0.0, pins[i], 0, 0, Math.PI / 2);
      B.add(new T.CylinderGeometry(0.009, 0.009, 0.007, 10), 'bright', -0.0405, 0.0, pins[i], 0, 0, Math.PI / 2);
    }

    // спусковой механизм
    B.add(rbox(0.018, 0.013, 0.12, 0.006, 0.003), 'steel', 0, -0.096, -0.045);
    B.add(rbox(0.018, 0.052, 0.013, 0.006, 0.003), 'steel', 0, -0.072, -0.10);
    B.add(rbox(0.018, 0.048, 0.013, 0.006, 0.003), 'steel', 0, -0.073, 0.012);
    B.add(rbox(0.008, 0.011, 0.036, 0.004, 0.002), 'bright', 0, -0.059, -0.052, 0.38);

    // пистолетная рукоять
    B.add(rbox(0.05, 0.145, 0.07, 0.024, 0.008), 'woodDk', 0, -0.125, -0.115, 0.34);
    B.add(rbox(0.053, 0.018, 0.075, 0.02, 0.006), 'steel', 0, -0.195, -0.135, 0.34);
    for (let i = 0; i < 4; i++) {
      B.add(new T.BoxGeometry(0.054, 0.008, 0.074), 'dark', 0, -0.088 - i * 0.026, -0.106 - i * 0.009, 0.34);
    }

    // магазин
    B.add(rbox(0.04, 0.135, 0.075, 0.014, 0.006), 'steel', 0, -0.105, 0.038, -0.12);
    B.add(rbox(0.047, 0.017, 0.084, 0.01, 0.004), 'bright', 0, -0.176, 0.03, -0.12);

    // приклад
    const stock = new T.Shape();
    stock.moveTo(-0.13, 0.074);
    stock.lineTo(-0.29, 0.09);
    stock.quadraticCurveTo(-0.37, 0.098, -0.44, 0.088);
    stock.quadraticCurveTo(-0.474, 0.082, -0.478, 0.05);
    stock.lineTo(-0.466, -0.07);
    stock.quadraticCurveTo(-0.47, -0.125, -0.436, -0.132);
    stock.lineTo(-0.398, -0.127);
    stock.quadraticCurveTo(-0.30, -0.105, -0.225, -0.068);
    stock.lineTo(-0.13, -0.045);
    stock.closePath();
    B.add(sideGeo(stock, 0.064, 0.008), 'wood');
    B.add(rbox(0.06, 0.02, 0.19, 0.014, 0.006), 'leather', 0, 0.102, -0.29, 0.07);
    B.add(rbox(0.066, 0.215, 0.032, 0.024, 0.008), 'woodDk', 0, -0.022, -0.484, 0.05);
    B.add(rbox(0.069, 0.016, 0.02, 0.007, 0.003), 'steel', 0, 0.055, -0.482, 0.05);
    B.add(new T.CylinderGeometry(0.006, 0.006, 0.072, 8), 'bright', 0, -0.06, -0.487, 0, 0, Math.PI / 2);
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      B.add(rbox(0.004, 0.012, 0.25, 0.002, 0.001), 'woodDk', sgn * 0.0325, -0.002, -0.295, -0.12);
      B.add(rbox(0.004, 0.008, 0.2, 0.002, 0.001), 'woodDk', sgn * 0.0325, -0.05, -0.27, -0.15);
      B.add(rbox(0.004, 0.008, 0.15, 0.002, 0.001), 'woodDk', sgn * 0.0325, 0.045, -0.27, -0.05);
    }

    // цевьё
    const fore = new T.Shape();
    fore.moveTo(0.15, 0.06);
    fore.quadraticCurveTo(0.29, 0.074, 0.43, 0.052);
    fore.quadraticCurveTo(0.465, 0.034, 0.452, 0.0);
    fore.quadraticCurveTo(0.438, -0.033, 0.40, -0.04);
    fore.lineTo(0.17, -0.04);
    fore.lineTo(0.15, 0.06);
    B.add(sideGeo(fore, 0.07, 0.008), 'wood');
    for (let i = 0; i < 4; i++) {
      B.add(new T.BoxGeometry(0.074, 0.007, 0.02), 'woodDk', 0, -0.018, 0.22 + i * 0.052);
    }
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      B.add(rbox(0.004, 0.009, 0.22, 0.002, 0.001), 'woodDk', sgn * 0.0352, 0.016, 0.29, 0.02);
      B.add(rbox(0.004, 0.007, 0.17, 0.002, 0.001), 'woodDk', sgn * 0.0352, -0.008, 0.29, -0.02);
    }
    B.add(rbox(0.076, 0.1, 0.026, 0.022, 0.004), 'steel', 0, 0.006, 0.44);

    // ствол и дульный тормоз
    B.add(latheZ([
      [0.0215, 0.165], [0.021, 0.22], [0.017, 0.38], [0.0145, 0.52],
      [0.0128, 0.62], [0.0128, 0.665]
    ], 18), 'blue', 0, 0.02, 0);
    B.add(latheZ([
      [0.0128, 0.662], [0.023, 0.674], [0.023, 0.704], [0.0205, 0.722],
      [0.0255, 0.732], [0.0255, 0.752], [0.017, 0.752]
    ], 18), 'steel', 0, 0.02, 0);
    B.add(new T.TorusGeometry(0.0245, 0.0032, 6, 18), 'bright', 0, 0.02, 0.672);
    B.add(new T.TorusGeometry(0.0265, 0.0032, 6, 18), 'bright', 0, 0.02, 0.744);
    for (let i = 0; i < 3; i++) {
      B.add(new T.BoxGeometry(0.012, 0.022, 0.011), 'dark', 0, 0.044, 0.684 + i * 0.022);
    }
    B.add(new T.CircleGeometry(0.016, 16), 'dark', 0, 0.02, 0.749);

    // мушка
    B.add(rbox(0.022, 0.02, 0.032, 0.005, 0.003), 'steel', 0, 0.052, 0.618);
    B.add(new T.BoxGeometry(0.007, 0.028, 0.007), 'bright', 0, 0.074, 0.618);
    B.add(new T.SphereGeometry(0.006, 8, 6), 'sight', 0, 0.09, 0.618);

    // оптика
    const sy = 0.148;
    B.add(latheZ([
      [0.022, -0.105], [0.031, -0.105], [0.031, -0.06], [0.025, -0.045],
      [0.025, 0.085], [0.028, 0.125], [0.041, 0.2], [0.045, 0.265],
      [0.046, 0.295], [0.046, 0.32], [0.041, 0.32]
    ], 20), 'blue', 0, sy, 0);
    B.add(new T.CircleGeometry(0.036, 24), 'lens', 0, sy, 0.3206);
    B.add(new T.TorusGeometry(0.046, 0.0042, 8, 24), 'bright', 0, sy, 0.316);
    B.add(new T.TorusGeometry(0.031, 0.0035, 8, 20), 'steel', 0, sy, -0.106);
    B.add(new T.TorusGeometry(0.0242, 0.002, 6, 20), 'bright', 0, sy, -0.107);
    B.add(new T.TorusGeometry(0.0268, 0.0038, 8, 20), 'dark', 0, sy, 0.123);
    const ringZ = [-0.02, 0.13];
    for (let i = 0; i < ringZ.length; i++) {
      B.add(new T.TorusGeometry(0.0268, 0.0055, 8, 20), 'dark', 0, sy, ringZ[i]);
      B.add(rbox(0.032, 0.045, 0.036, 0.008, 0.004), 'steel', 0, 0.098, ringZ[i]);
      B.add(new T.CylinderGeometry(0.0065, 0.0065, 0.016, 8), 'bright', 0.038, sy, ringZ[i], 0, 0, Math.PI / 2);
      B.add(new T.CylinderGeometry(0.0065, 0.0065, 0.016, 8), 'bright', -0.038, sy, ringZ[i], 0, 0, Math.PI / 2);
    }
    B.add(new T.CylinderGeometry(0.02, 0.02, 0.028, 14), 'steel', 0, sy + 0.033, 0.065);
    B.add(new T.CylinderGeometry(0.016, 0.016, 0.011, 14), 'bright', 0, sy + 0.051, 0.065);
    B.add(new T.CylinderGeometry(0.018, 0.018, 0.026, 14), 'steel', 0.038, sy, 0.065, 0, 0, Math.PI / 2);
    B.add(new T.CylinderGeometry(0.014, 0.014, 0.01, 14), 'bright', 0.055, sy, 0.065, 0, 0, Math.PI / 2);

    const g = B.build('PlayerRifle', { noCull: true });
    const mz = new T.Object3D();
    mz.name = 'Muzzle';
    mz.position.set(0, 0.02, 0.752);
    g.add(mz);
    // задняя линза оптики — отдельный меш с UV (в неё выводится увеличенный вид)
    const rearLens = new T.Mesh(new T.CircleGeometry(0.024, 20), getMats().lens);
    rearLens.name = 'ScopeLensRear';
    rearLens.position.set(0, sy, -0.1056);
    rearLens.rotation.y = Math.PI;
    rearLens.frustumCulled = false;
    g.add(rearLens);
    // сочленённые руки, удерживающие винтовку
    g.add(buildRifleHands());
    return g;
  }

  // ==========================================================
  //  Дробовик «Штурмовика» — помповый, по референсу shotgun.jpg:
  //  толстый двучастный кожух ствола с ребристым блоком снизу,
  //  тёмная коробка с барабаном-диском и медальоном по бокам,
  //  рамочный прицел на планке, квадратная скоба под цевьём,
  //  ореховый приклад с приподнятой гребёнкой и чёрной
  //  накладкой-хвостовиком на шейке.
  // ==========================================================
  function buildShotgun() {
    const B = new Builder();
    const BY = 0.032;   // ось ствола

    // ---- ствольная коробка ----
    // задняя часть (до окна помпы), передняя верхняя часть, пятка
    B.add(rbox(0.070, 0.130, 0.175, 0.022, 0.008), 'blue', 0, 0.006, -0.017);
    B.add(rbox(0.066, 0.092, 0.105, 0.018, 0.007), 'blue', 0, 0.025, 0.102);
    B.add(rbox(0.062, 0.106, 0.024, 0.016, 0.005), 'blue', 0, 0.014, -0.108);
    // стальная накладка под планку и нижняя направляющая (в неё входит трубка)
    B.add(rbox(0.052, 0.016, 0.235, 0.007, 0.004), 'steel', 0, 0.076, 0.018);
    B.add(rbox(0.050, 0.030, 0.090, 0.006, 0.003), 'steel', 0, -0.028, 0.103);

    // ---- барабан-диск и круглый медальон по бокам коробки ----
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      B.add(new T.CylinderGeometry(0.027, 0.027, 0.010, 24), 'steel', sgn * 0.039, 0.030, -0.070, 0, 0, Math.PI / 2);
      B.add(new T.TorusGeometry(0.027, 0.0035, 8, 24), 'bright', sgn * 0.0435, 0.030, -0.070, 0, Math.PI / 2, 0);
      B.add(new T.CylinderGeometry(0.018, 0.018, 0.005, 20), 'blue', sgn * 0.045, 0.030, -0.070, 0, 0, Math.PI / 2);
      B.add(new T.CylinderGeometry(0.0075, 0.0075, 0.008, 14), 'bright', sgn * 0.0485, 0.030, -0.070, 0, 0, Math.PI / 2);
      B.add(new T.CylinderGeometry(0.024, 0.024, 0.012, 22), 'blue', sgn * 0.039, -0.046, -0.100, 0, 0, Math.PI / 2);
      B.add(new T.TorusGeometry(0.024, 0.003, 8, 22), 'bright', sgn * 0.0445, -0.046, -0.100, 0, Math.PI / 2, 0);
      B.add(new T.CylinderGeometry(0.015, 0.015, 0.005, 18), 'dark', sgn * 0.046, -0.046, -0.100, 0, 0, Math.PI / 2);
      B.add(new T.BoxGeometry(0.006, 0.024, 0.0045), 'brass', sgn * 0.049, -0.046, -0.100);
      B.add(new T.BoxGeometry(0.006, 0.0045, 0.024), 'brass', sgn * 0.049, -0.046, -0.100);
    }
    // правый борт: окно выброса с затвором
    B.add(rbox(0.008, 0.036, 0.080, 0.005, 0.002), 'dark', 0.036, 0.030, 0.032);
    B.add(rbox(0.007, 0.020, 0.056, 0.004, 0.002), 'steel', 0.0385, 0.030, 0.032);
    // швы, паз переключателя и штифты
    B.add(rbox(0.003, 0.0045, 0.165, 0.002, 0.001), 'dark', -0.0352, 0.057, 0.028);
    B.add(rbox(0.003, 0.0045, 0.165, 0.002, 0.001), 'dark', 0.0352, 0.057, 0.028);
    B.add(rbox(0.006, 0.012, 0.046, 0.004, 0.002), 'dark', -0.034, -0.012, 0.088);
    B.add(new T.CylinderGeometry(0.0055, 0.0055, 0.008, 12), 'bright', -0.036, -0.012, 0.072, 0, 0, Math.PI / 2);
    B.add(new T.CylinderGeometry(0.005, 0.005, 0.008, 12), 'bright', -0.035, 0.012, 0.112, 0, 0, Math.PI / 2);
    B.add(new T.CylinderGeometry(0.005, 0.005, 0.008, 12), 'bright', 0.035, 0.012, 0.112, 0, 0, Math.PI / 2);
    B.add(rbox(0.004, 0.048, 0.004, 0.002, 0.001), 'dark', -0.034, 0.012, 0.128);

    // ---- спусковой механизм и скоба ----
    B.add(rbox(0.034, 0.028, 0.098, 0.008, 0.004), 'steel', 0, -0.066, -0.030);
    B.add(rbox(0.008, 0.034, 0.011, 0.004, 0.002), 'bright', 0, -0.057, -0.055, 0.35);
    B.add(rbox(0.018, 0.009, 0.094, 0.004, 0.002), 'steel', 0, -0.100, -0.040);
    B.add(rbox(0.018, 0.042, 0.011, 0.004, 0.002), 'steel', 0, -0.078, 0.003);
    B.add(rbox(0.018, 0.038, 0.011, 0.004, 0.002), 'steel', 0, -0.080, -0.084);
    // тёмный рычаг вдоль низа шейки приклада
    B.add(rbox(0.020, 0.013, 0.118, 0.006, 0.003), 'dark', 0, -0.062, -0.150, 0.05);
    for (let i = 0; i < 3; i++) {
      B.add(rbox(0.024, 0.010, 0.017, 0.004, 0.002), 'blue', 0, -0.067 - i * 0.003, -0.112 - i * 0.026, 0.05);
    }

    // ---- квадратная скоба-петля под цевьём (низ чуть отведён назад) ----
    (function () {
      const cy = -0.048, cz = 0.172, rx = 0.22;
      const cs = Math.cos(rx), sn = Math.sin(rx);
      const bar = (dy, dz, h, d) => {
        B.add(rbox(0.011, h, d, 0.004, 0.0015), 'blue',
          0, cy + dy * cs - dz * sn, cz + dy * sn + dz * cs, rx);
      };
      bar(0, -0.004, 0.011, 0.094);
      bar(-0.111, -0.004, 0.011, 0.094);
      bar(-0.0555, -0.042, 0.116, 0.011);
      bar(-0.0555, 0.034, 0.116, 0.011);
    })();

    // ---- кожух ствола: задний пояс, труба, толстый передний кожух ----
    B.add(latheZ([[0.0405, 0.146], [0.0445, 0.150], [0.0445, 0.170], [0.0405, 0.178]], 20), 'blue', 0, BY, 0);
    B.add(latheZ([[0.0395, 0.172], [0.040, 0.184], [0.040, 0.468], [0.0392, 0.500]], 20), 'steel', 0, BY, 0);
    B.add(latheZ([
      [0.0392, 0.452], [0.0435, 0.458], [0.0435, 0.588], [0.0425, 0.603],
      [0.038, 0.615], [0.030, 0.623], [0.021, 0.628], [0.0145, 0.629]
    ], 20), 'steel', 0, BY, 0);
    B.add(new T.TorusGeometry(0.0438, 0.0028, 8, 24), 'blue', 0, BY, 0.454);
    B.add(new T.TorusGeometry(0.0442, 0.0018, 6, 24), 'bright', 0, BY, 0.461);
    B.add(new T.TorusGeometry(0.0155, 0.0025, 6, 18), 'bright', 0, BY, 0.629);
    B.add(new T.CircleGeometry(0.0145, 16), 'dark', 0, BY, 0.6295);

    // ---- верхнее ребро ствола со слотами, мушка ----
    B.add(rbox(0.022, 0.009, 0.39, 0.004, 0.002), 'steel', 0, 0.0745, 0.365);
    for (let i = 0; i < 3; i++) {
      B.add(new T.BoxGeometry(0.024, 0.005, 0.030), 'dark', 0, 0.0775, 0.255 + i * 0.115);
    }
    B.add(new T.CylinderGeometry(0.0035, 0.0035, 0.006, 10), 'bright', 0, 0.080, 0.195);
    B.add(new T.CylinderGeometry(0.0035, 0.0035, 0.006, 10), 'bright', 0, 0.080, 0.545);
    B.add(rbox(0.022, 0.010, 0.034, 0.004, 0.002), 'blue', 0, 0.080, 0.578);
    B.add(rbox(0.006, 0.020, 0.012, 0.002, 0.001), 'steel', 0, 0.094, 0.582);

    // ---- магазинная трубка и её передний поясок ----
    B.add(latheZ([[0.014, 0.125], [0.014, 0.470], [0.0165, 0.474], [0.0165, 0.486], [0.011, 0.486]], 14), 'blue', 0, -0.030, 0);
    B.add(latheZ([[0.0155, 0.150], [0.0195, 0.154], [0.0195, 0.168], [0.0155, 0.172]], 14), 'steel', 0, -0.030, 0);

    // ---- ребристый блок под кожухом (перед цевьём) ----
    B.add(rbox(0.058, 0.052, 0.094, 0.012, 0.004), 'steel', 0, -0.030, 0.420);
    for (let i = 0; i < 6; i++) {
      B.add(new T.BoxGeometry(0.062, 0.036, 0.006), 'dark', 0, -0.031, 0.383 + i * 0.0135);
    }
    B.add(rbox(0.064, 0.060, 0.018, 0.012, 0.004), 'steel', 0, -0.028, 0.463);
    B.add(new T.CylinderGeometry(0.007, 0.007, 0.070, 10), 'bright', 0, -0.044, 0.463, 0, 0, Math.PI / 2);
    B.add(new T.TorusGeometry(0.0412, 0.0032, 6, 22), 'blue', 0, BY, 0.371);
    B.add(new T.TorusGeometry(0.0445, 0.0030, 6, 22), 'blue', 0, BY, 0.470);

    // ---- планка Пикатинни и рамочный прицел ----
    B.add(rbox(0.036, 0.010, 0.150, 0.004, 0.002), 'dark', 0, 0.089, 0.048);
    for (let i = 0; i < 6; i++) {
      B.add(rbox(0.038, 0.006, 0.011, 0.002, 0.001), 'blue', 0, 0.0965, 0.002 + i * 0.022);
    }
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      B.add(new T.CylinderGeometry(0.009, 0.009, 0.006, 12), 'dark', sgn * 0.009, 0.097, 0.092);
      B.add(new T.CylinderGeometry(0.006, 0.006, 0.012, 12), 'bright', sgn * 0.009, 0.101, 0.092);
    }
    B.add(rbox(0.042, 0.014, 0.040, 0.006, 0.004), 'steel', 0, 0.105, 0.050);
    B.add(new T.CylinderGeometry(0.005, 0.005, 0.044, 12), 'bright', 0, 0.108, 0.061, 0, 0, Math.PI / 2);
    B.add(rbox(0.007, 0.054, 0.010, 0.003, 0.0015), 'blue', -0.0145, 0.138, 0.046);
    B.add(rbox(0.007, 0.054, 0.010, 0.003, 0.0015), 'blue', 0.0145, 0.138, 0.046);
    B.add(rbox(0.036, 0.008, 0.010, 0.003, 0.0015), 'blue', 0, 0.167, 0.046);
    B.add(rbox(0.006, 0.050, 0.008, 0.002, 0.0015), 'dark', 0, 0.138, 0.046);
    for (let i = 0; i < 3; i++) {
      B.add(new T.BoxGeometry(0.0085, 0.003, 0.010), 'bright', 0, 0.124 + i * 0.011, 0.046);
    }

    // ---- ореховый приклад с приподнятой гребёнкой ----
    const stock = new T.Shape();
    stock.moveTo(-0.100, 0.048);
    stock.lineTo(-0.170, 0.050);
    stock.quadraticCurveTo(-0.215, 0.051, -0.245, 0.056);
    stock.quadraticCurveTo(-0.268, 0.072, -0.300, 0.074);
    stock.quadraticCurveTo(-0.370, 0.070, -0.428, 0.054);
    stock.quadraticCurveTo(-0.436, 0.050, -0.438, 0.040);
    stock.lineTo(-0.440, -0.050);
    stock.quadraticCurveTo(-0.440, -0.116, -0.424, -0.128);
    stock.quadraticCurveTo(-0.358, -0.120, -0.300, -0.088);
    stock.quadraticCurveTo(-0.240, -0.056, -0.190, -0.046);
    stock.lineTo(-0.120, -0.048);
    stock.lineTo(-0.100, -0.056);
    stock.closePath();
    B.add(sideGeo(stock, 0.058, 0.008), 'wood');
    B.add(rbox(0.062, 0.190, 0.007, 0.020, 0.002), 'dark', 0, -0.038, -0.450, 0.03);
    B.add(rbox(0.064, 0.196, 0.026, 0.022, 0.007), 'woodDk', 0, -0.038, -0.463, 0.03);
    // накатка на шейке и боку приклада, линия стыка гребёнки
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      B.add(rbox(0.004, 0.044, 0.058, 0.002, 0.001), 'woodDk', sgn * 0.0305, 0.002, -0.150, 0.03);
      B.add(rbox(0.004, 0.026, 0.070, 0.002, 0.001), 'woodDk', sgn * 0.0305, -0.070, -0.325, 0.24);
    }
    // антабка-медальон на боку приклада
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      B.add(new T.CylinderGeometry(0.012, 0.012, 0.005, 16), 'blue', sgn * 0.032, -0.090, -0.352, 0, 0, Math.PI / 2);
      B.add(new T.TorusGeometry(0.012, 0.0022, 6, 16), 'steel', sgn * 0.0352, -0.090, -0.352, 0, Math.PI / 2, 0);
      B.add(rbox(0.004, 0.0035, 0.012, 0.002, 0.001), 'steel', sgn * 0.036, -0.090, -0.352);
    }
    // чёрный хвостовик-накладка на шейке: рёбра, ползунок, винт
    B.add(rbox(0.034, 0.011, 0.155, 0.006, 0.003), 'dark', 0, 0.064, -0.176, 0.06);
    for (let i = 0; i < 4; i++) {
      B.add(new T.BoxGeometry(0.030, 0.004, 0.006), 'steel', 0, 0.0672 + i * 0.0006, -0.112 - i * 0.012, 0.06);
    }
    B.add(rbox(0.026, 0.011, 0.036, 0.006, 0.003), 'blue', 0, 0.074, -0.166, 0.06);
    B.add(new T.CylinderGeometry(0.0045, 0.0045, 0.005, 12), 'steel', 0, 0.0755, -0.250);
    // стальной рычаг-выбрасыватель у стыка коробки и приклада
    B.add(rbox(0.008, 0.010, 0.070, 0.004, 0.002), 'bright', 0.0315, 0.049, -0.110, 0.45);
    B.add(new T.CylinderGeometry(0.005, 0.005, 0.012, 10), 'steel', 0.032, 0.040, -0.082, 0, 0, Math.PI / 2);

    const g = B.build('Shotgun', { cast: true });

    // ---- ореховое цевьё-помпа (анимируется отдельно) ----
    const P = new Builder();
    const fore = new T.Shape();
    fore.moveTo(0.200, -0.024);
    fore.lineTo(0.200, -0.056);
    fore.quadraticCurveTo(0.203, -0.083, 0.232, -0.089);
    fore.lineTo(0.330, -0.089);
    fore.quadraticCurveTo(0.358, -0.086, 0.366, -0.058);
    fore.lineTo(0.366, -0.024);
    fore.closePath();
    P.add(sideGeo(fore, 0.070, 0.009), 'wood');
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      P.add(rbox(0.004, 0.034, 0.095, 0.002, 0.001), 'woodDk', sgn * 0.0355, -0.052, 0.286);
    }
    for (let i = 0; i < 5; i++) {
      P.add(rbox(0.050, 0.006, 0.014, 0.004, 0.002), 'woodDk', 0, -0.096, 0.234 + i * 0.021);
    }
    P.add(new T.CylinderGeometry(0.0065, 0.0065, 0.078, 12), 'brass', 0, -0.046, 0.214, 0, 0, Math.PI / 2);
    const pump = P.build('Pump', { cast: true });
    g.add(pump);

    const mz = new T.Object3D();
    mz.name = 'Muzzle';
    mz.position.set(0, 0.032, 0.630);
    g.add(mz);
    return g;
  }

  // ==========================================================
  //  Автомат «Автоматчика»
  // ==========================================================
  function buildAssaultRifle() {
    const B = new Builder();

    B.add(rbox(0.058, 0.088, 0.31, 0.014, 0.008), 'steel', 0, 0.006, 0.03);
    B.add(rbox(0.052, 0.032, 0.25, 0.01, 0.006), 'blue', 0, 0.06, 0.02);
    for (let i = 0; i < 5; i++) {
      B.add(new T.BoxGeometry(0.053, 0.008, 0.018), 'steel', 0, 0.078, -0.075 + i * 0.048);
    }
    B.add(new T.BoxGeometry(0.006, 0.03, 0.085), 'dark', 0.03, 0.032, 0.005);
    B.add(rbox(0.01, 0.022, 0.06, 0.004, 0.003), 'bright', 0.035, 0.032, -0.002);
    B.add(rbox(0.007, 0.022, 0.14, 0.003, 0.002), 'bright', 0.032, 0.012, 0.02, 0, 0, -0.12);
    B.add(new T.CylinderGeometry(0.012, 0.012, 0.009, 10), 'bright', 0.034, 0.01, 0.08, 0, 0, Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      B.add(new T.CylinderGeometry(0.006, 0.006, 0.008, 8), 'bright', 0.03, -0.022, -0.06 + i * 0.06, 0, 0, Math.PI / 2);
      B.add(new T.CylinderGeometry(0.006, 0.006, 0.008, 8), 'bright', -0.03, -0.022, -0.06 + i * 0.06, 0, 0, Math.PI / 2);
    }

    // спуск
    B.add(rbox(0.018, 0.012, 0.115, 0.006, 0.003), 'steel', 0, -0.1, -0.045);
    B.add(rbox(0.018, 0.055, 0.013, 0.006, 0.003), 'steel', 0, -0.073, -0.102);
    B.add(rbox(0.018, 0.05, 0.013, 0.006, 0.003), 'steel', 0, -0.075, 0.008);
    B.add(rbox(0.008, 0.011, 0.034, 0.004, 0.002), 'bright', 0, -0.06, -0.055, 0.32);

    // рукоять
    B.add(rbox(0.045, 0.135, 0.062, 0.02, 0.007), 'polymer', 0, -0.123, -0.12, 0.3);
    for (let i = 0; i < 5; i++) {
      B.add(new T.BoxGeometry(0.048, 0.006, 0.064), 'dark', 0, -0.085 - i * 0.02, -0.108 - i * 0.0063, 0.3);
    }
    B.add(rbox(0.047, 0.014, 0.064, 0.01, 0.004), 'steel', 0, -0.188, -0.137, 0.3);

    // приклад
    const stock = new T.Shape();
    stock.moveTo(-0.12, 0.048);
    stock.lineTo(-0.27, 0.054);
    stock.quadraticCurveTo(-0.38, 0.047, -0.43, 0.03);
    stock.lineTo(-0.435, -0.085);
    stock.quadraticCurveTo(-0.43, -0.118, -0.395, -0.122);
    stock.lineTo(-0.345, -0.112);
    stock.quadraticCurveTo(-0.25, -0.105, -0.18, -0.065);
    stock.lineTo(-0.12, -0.038);
    stock.closePath();
    B.add(sideGeo(stock, 0.054, 0.008), 'wood');
    B.add(rbox(0.057, 0.172, 0.022, 0.02, 0.005), 'dark', 0, -0.046, -0.439, 0.02);
    B.add(rbox(0.056, 0.042, 0.14, 0.012, 0.004), 'woodDk', 0, 0.012, -0.27, 0.02);
    B.add(new T.CylinderGeometry(0.006, 0.006, 0.06, 8), 'bright', 0, -0.09, -0.443, 0, 0, Math.PI / 2);
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      B.add(rbox(0.004, 0.01, 0.22, 0.002, 0.001), 'woodDk', sgn * 0.0275, -0.015, -0.28, 0.09);
      B.add(rbox(0.004, 0.008, 0.18, 0.002, 0.001), 'woodDk', sgn * 0.0275, -0.065, -0.29, -0.12);
      B.add(rbox(0.004, 0.008, 0.17, 0.002, 0.001), 'woodDk', sgn * 0.0362, 0.012, 0.285, 0.0);
      B.add(rbox(0.004, 0.008, 0.15, 0.002, 0.001), 'woodDk', sgn * 0.0255, 0.062, 0.285, 0.0);
    }

    // изогнутый магазин
    const mag = new T.Shape();
    mag.moveTo(0.125, -0.005);
    mag.lineTo(0.068, -0.005);
    mag.quadraticCurveTo(0.062, -0.115, 0.108, -0.2);
    mag.lineTo(0.142, -0.262);
    mag.lineTo(0.204, -0.244);
    mag.quadraticCurveTo(0.172, -0.165, 0.146, -0.09);
    mag.quadraticCurveTo(0.131, -0.04, 0.125, -0.005);
    B.add(sideGeo(mag, 0.04, 0.005), 'blue');
    B.add(rbox(0.044, 0.016, 0.07, 0.01, 0.004), 'steel', 0, -0.266, 0.173, -0.28);

    // ствол и газовая трубка
    B.add(latheZ([
      [0.019, 0.18], [0.018, 0.25], [0.0145, 0.4], [0.0125, 0.52], [0.0125, 0.585]
    ], 16), 'blue', 0, 0.018, 0);
    B.add(latheZ([
      [0.013, 0.19], [0.013, 0.40], [0.015, 0.415], [0.015, 0.43]
    ], 12), 'steel', 0, 0.062, 0);
    B.add(rbox(0.034, 0.075, 0.045, 0.01, 0.004), 'steel', 0, 0.04, 0.445);
    B.add(new T.CylinderGeometry(0.012, 0.012, 0.04, 10), 'dark', 0.035, 0.047, 0.445, 0, 0, Math.PI / 2);
    B.add(rbox(0.03, 0.04, 0.07, 0.008, 0.003), 'steel', 0, 0.058, 0.13);
    B.add(new T.BoxGeometry(0.008, 0.028, 0.012), 'dark', 0.0, 0.083, 0.135);

    // цевьё
    const lower = new T.Shape();
    lower.moveTo(0.17, 0.006);
    lower.quadraticCurveTo(0.24, 0.02, 0.31, 0.006);
    lower.quadraticCurveTo(0.325, -0.02, 0.31, -0.045);
    lower.quadraticCurveTo(0.29, -0.058, 0.26, -0.058);
    lower.lineTo(0.2, -0.05);
    lower.quadraticCurveTo(0.17, -0.035, 0.17, 0.006);
    B.add(sideGeo(lower, 0.068, 0.007), 'wood');
    B.add(rbox(0.05, 0.045, 0.19, 0.016, 0.006), 'wood', 0, 0.064, 0.285);
    B.add(rbox(0.072, 0.07, 0.02, 0.018, 0.004), 'steel', 0, 0.006, 0.33);
    B.add(rbox(0.054, 0.05, 0.016, 0.014, 0.003), 'steel', 0, 0.064, 0.195);

    // дульный тормоз
    B.add(latheZ([
      [0.013, 0.581], [0.021, 0.588], [0.021, 0.618], [0.024, 0.624],
      [0.024, 0.648], [0.017, 0.648]
    ], 16), 'steel', 0, 0.018, 0);
    B.add(new T.BoxGeometry(0.03, 0.012, 0.03), 'dark', 0, 0.038, 0.632);
    B.add(new T.TorusGeometry(0.0235, 0.003, 6, 16), 'bright', 0, 0.018, 0.648);
    B.add(new T.CircleGeometry(0.016, 14), 'dark', 0, 0.018, 0.646);

    // мушка
    B.add(rbox(0.03, 0.045, 0.03, 0.008, 0.003), 'steel', 0, 0.044, 0.555);
    B.add(new T.BoxGeometry(0.006, 0.035, 0.006), 'bright', 0, 0.08, 0.555);
    B.add(new T.BoxGeometry(0.004, 0.036, 0.022), 'steel', -0.016, 0.08, 0.555);
    B.add(new T.BoxGeometry(0.004, 0.036, 0.022), 'steel', 0.016, 0.08, 0.555);

    // шомпол
    B.add(new T.CylinderGeometry(0.004, 0.004, 0.37, 6), 'bright', 0, -0.012, 0.37, Math.PI / 2);
    B.add(new T.TorusGeometry(0.013, 0.0035, 6, 12), 'bright', 0, -0.03, 0.31, Math.PI / 2);

    const g = B.build('AssaultRifle', { cast: true });
    const mz = new T.Object3D();
    mz.name = 'Muzzle';
    mz.position.set(0, 0.018, 0.66);
    g.add(mz);
    return g;
  }

  // ==========================================================
  //  Пистолет «Пистолетчика»
  // ==========================================================
  function buildPistol() {
    const B = new Builder();
    const SB = new Builder();

    B.add(rbox(0.036, 0.042, 0.165, 0.01, 0.005), 'steel', 0, 0.004, 0.005);
    B.add(rbox(0.032, 0.026, 0.1, 0.008, 0.004), 'blue', 0, -0.014, 0.045);
    for (let i = 0; i < 4; i++) {
      B.add(new T.BoxGeometry(0.034, 0.006, 0.012), 'dark', 0, -0.028, 0.012 + i * 0.022);
    }

    // спуск
    B.add(rbox(0.014, 0.01, 0.075, 0.004, 0.002), 'steel', 0, -0.066, -0.015);
    B.add(rbox(0.014, 0.042, 0.01, 0.004, 0.002), 'steel', 0, -0.045, -0.052);
    B.add(rbox(0.014, 0.04, 0.01, 0.004, 0.002), 'steel', 0, -0.047, 0.022);
    B.add(rbox(0.007, 0.01, 0.028, 0.003, 0.002), 'bright', 0, -0.04, -0.014, 0.3);

    // курок и хвост
    B.add(rbox(0.018, 0.028, 0.016, 0.006, 0.003), 'bright', 0, 0.028, -0.082, -0.25);
    B.add(rbox(0.03, 0.02, 0.05, 0.01, 0.004), 'steel', 0, 0.026, -0.072, 0.2);
    for (let i = 0; i < 2; i++) {
      B.add(new T.CylinderGeometry(0.005, 0.005, 0.041, 8), 'bright', 0, 0.008, -0.035 + i * 0.07, 0, 0, Math.PI / 2);
    }

    // рукоять
    const grip = new T.Shape();
    grip.moveTo(0.018, -0.016);
    grip.lineTo(-0.052, -0.016);
    grip.lineTo(-0.102, -0.135);
    grip.quadraticCurveTo(-0.104, -0.152, -0.084, -0.155);
    grip.lineTo(-0.05, -0.155);
    grip.quadraticCurveTo(-0.034, -0.152, -0.026, -0.135);
    grip.lineTo(0.018, -0.016);
    grip.closePath();
    B.add(sideGeo(grip, 0.042, 0.006), 'polymer');
    B.add(rbox(0.01, 0.105, 0.062, 0.008, 0.003), 'woodDk', 0.0225, -0.083, -0.047, 0.3);
    B.add(rbox(0.01, 0.105, 0.062, 0.008, 0.003), 'woodDk', -0.0225, -0.083, -0.047, 0.3);
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      for (let i = 0; i < 4; i++) {
        B.add(new T.BoxGeometry(0.004, 0.006, 0.05), 'dark', sgn * 0.0285, -0.045 - i * 0.024, -0.03 - i * 0.011, 0.3);
      }
    }
    B.add(new T.CylinderGeometry(0.005, 0.005, 0.052, 8), 'bright', 0, -0.06, -0.047, 0, 0, Math.PI / 2);
    B.add(new T.CylinderGeometry(0.005, 0.005, 0.052, 8), 'bright', 0, -0.115, -0.062, 0, 0, Math.PI / 2);
    B.add(rbox(0.046, 0.016, 0.062, 0.01, 0.003), 'steel', 0, -0.158, -0.07, 0.2);

    // ствол
    B.add(latheZ([
      [0.0125, 0.055], [0.0125, 0.15], [0.0145, 0.156], [0.0145, 0.168], [0.011, 0.168]
    ], 14), 'blue', 0, 0.045, 0);
    B.add(new T.CircleGeometry(0.0105, 12), 'dark', 0, 0.045, 0.167);

    const g = B.build('Pistol', { cast: true });

    // затвор (анимируется отдельно)
    SB.add(rbox(0.038, 0.05, 0.205, 0.012, 0.006), 'steel', 0, 0.048, 0.022);
    SB.add(rbox(0.028, 0.012, 0.18, 0.005, 0.003), 'blue', 0, 0.077, 0.022);
    for (let i = 0; i < 6; i++) {
      SB.add(new T.BoxGeometry(0.041, 0.04, 0.006), 'dark', 0, 0.048, -0.058 + i * 0.013);
    }
    SB.add(new T.BoxGeometry(0.008, 0.02, 0.06), 'dark', 0.018, 0.058, 0.02);
    SB.add(rbox(0.01, 0.014, 0.048, 0.004, 0.002), 'bright', 0.021, 0.058, 0.02);
    SB.add(new T.BoxGeometry(0.007, 0.016, 0.025), 'bright', 0, 0.09, 0.108);
    SB.add(new T.BoxGeometry(0.026, 0.014, 0.016), 'steel', 0, 0.088, -0.062);
    SB.add(new T.BoxGeometry(0.007, 0.012, 0.016), 'dark', 0, 0.094, -0.062);
    SB.add(latheZ([[0.021, 0.118], [0.021, 0.132], [0.015, 0.142]], 14), 'steel', 0, 0.048, 0);
    const slide = SB.build('Slide', { cast: true });
    g.add(slide);

    const mz = new T.Object3D();
    mz.name = 'Muzzle';
    mz.position.set(0, 0.045, 0.19);
    g.add(mz);
    return g;
  }

  // ==========================================================
  //  Перчатки для оружия игрока (от первого лица)
  // ==========================================================
  function buildHandsPistol() {
    const B = new Builder();
    // правая рука на рукояти
    B.add(rbox(0.062, 0.082, 0.08, 0.02, 0.008), 'glove', 0.047, -0.078, -0.062, 0.3);
    for (let i = 0; i < 3; i++) {
      B.add(rbox(0.06, 0.023, 0.025, 0.009, 0.004), 'glove', 0.008, -0.049 - i * 0.026, 0.021 - i * 0.0095, 0.3);
    }
    B.add(rbox(0.022, 0.058, 0.03, 0.009, 0.004), 'glove', -0.033, -0.035, -0.055, 0.3);
    B.add(rbox(0.056, 0.04, 0.06, 0.012, 0.006), 'leather', 0.054, -0.132, -0.11, 0.35);
    // левая поддерживающая рука
    B.add(rbox(0.064, 0.082, 0.078, 0.02, 0.008), 'glove', -0.048, -0.095, -0.072, 0.32, 0, -0.12);
    for (let i = 0; i < 3; i++) {
      B.add(rbox(0.058, 0.023, 0.026, 0.009, 0.004), 'glove', -0.012, -0.063 - i * 0.026, 0.027 - i * 0.0095, 0.3);
    }
    B.add(rbox(0.022, 0.055, 0.03, 0.009, 0.004), 'glove', 0.036, -0.038, -0.058, 0.45, 0.2, 0);
    B.add(rbox(0.056, 0.04, 0.06, 0.012, 0.006), 'leather', -0.054, -0.148, -0.125, 0.38, 0, 0.15);
    const g = B.build('HandsPistol', { noCull: true });
    g.traverse((o) => { if (o.isMesh) o.castShadow = false; o.frustumCulled = false; });
    return g;
  }

  const builders = { shotgun: buildShotgun, rifle: buildAssaultRifle, pistol: buildPistol };
  const enemyCache = {};
  function enemyTemplate(type) {
    if (!enemyCache[type]) enemyCache[type] = builders[type]();
    return enemyCache[type];
  }

  // Модель оружия для игрока (от первого лица): клон шаблона + перчатки.
  // type: 'shotgun' | 'rifle' | 'assault' | 'pistol'
  function playerWeapon(type) {
    if (type === 'rifle') return buildPlayerRifle();
    const srcType = type === 'assault' ? 'rifle' : type;
    const g = enemyTemplate(srcType).clone(true);
    g.name = 'Player_' + type;
    g.traverse((o) => {
      if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; }
    });
    const hands = type === 'shotgun' ? buildShotgunHands(g)
      : type === 'assault' ? buildAssaultHands() : buildHandsPistol();
    g.add(hands);
    return g;
  }

  return {
    playerRifle: buildPlayerRifle,
    playerWeapon: playerWeapon,
    enemyTemplate: enemyTemplate,
    materials: getMats
  };
})();
