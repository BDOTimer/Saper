/**
 * StationBuilder — процедурная постройка межпланетной станции «ГЕЛИОС-9».
 *
 * Архитектура (радиус от центра, м):
 *   0–22   — центральное ядро-хаб (2 уровня: главная палуба + мезонин, стеклянный купол)
 *   22–48  — 6 радиальных коридоров (восьмигранные туннели, панорамные окна)
 *   47–77  — 6 модулей: стыковочный, реакторный, командный мост, ангар, жилой, технический
 *   r=62   — техническое кольцо обслуживания между модулями
 *   r=90   — внешнее вращающееся кольцо (y=-14)
 *
 * Коллизии: список invisible-боксов {pos,size,quat} → физика Havok (V2) + fallback.
 */
import {
  Scene, Vector3, Quaternion, Matrix, Color3, Color4,
  MeshBuilder, Mesh, TransformNode, Axis, StandardMaterial,
  PBRMaterial, PhysicsShapeBox, PhysicsBody, PhysicsMotionType
} from "@babylonjs/core";

export const D2R = Math.PI / 180;
/** Азимуты 6 модулей (градусы): стыковка, реактор, мост, ангар, жилой, технический */
export const MODULE_AZ = [0, 60, 120, 180, 240, 300].map(d => d * D2R);
export const dirOf = (a) => new Vector3(Math.sin(a), 0, Math.cos(a));
/** Центр модуля i (радиус 62, палуба y=0, ось модуля на y=2) */
export const moduleCenter = (i) => dirOf(MODULE_AZ[i]).scale(62).add(new Vector3(0, 2, 0));

/** Кватернион поворота вокруг оси (совместимо с Babylon 9, где RotationX/Y/Z удалены) */
export const qAxis = (axis, angle) => Quaternion.RotationAxis(axis, angle);
/** FromUnitVectors (в Babylon 9 остался только ToRef) */
export const qFromUnitVectors = (from, to) => Quaternion.FromUnitVectorsToRef(from, to, new Quaternion());

/** Поворот вокруг Y в конвенции Babylon (rotation.y = a): x' = x cos a + z sin a; z' = -x sin a + z cos a */
export function rotY(v, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return new Vector3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}

export class StationBuilder {
  constructor(scene, M) {
    this.scene = scene;
    this.M = M;
    this.spawnPos = dirOf(200 * D2R).scale(13).add(new Vector3(0, 1.0, 0)); // у рампы, лицом к ядру
    this.spawnYaw = 20 * D2R; // взгляд в центр хаба на голосферу

    // анимируемые ссылки (использует effects.js)
    this.rotRing = null;          // внешнее вращающееся кольцо
    this.reactorCore = null;      // пульсирующее ядро реактора
    this.reactorRings = [];       // противовращающиеся кольца
    this.holoGlobe = null;        // голосфера в атриуме хаба
    this.globeRings = [];
    this.bridgeGlobe = null;      // голосфера тактического стола
    this.bridgeRings = [];
    this.fan = null;              // турбина техотсека
    this.fighterRoot = null;      // истребитель в ангаре (парит)
    this.floatingCrates = [];     // парящие ящики {node, baseY, phase}
    this.fieldMesh = null;        // силовое поле шлюза ангара
    this.pulseMats = { red: null, white: null, cyan: null, orange: null };
    this.holoAnchors = [];        // точки для голопанелей {pos, yaw, w, h}
    this.dustZones = [];          // зоны пыли {pos, size}
    this.sparkAnchors = [];       // точки искр {pos}

    this._colliders = [];         // {pos, size, quat}
    this._mergeGroups = new Map();// matName -> Mesh[]
    this._thin = new Map();       // proto -> Matrix[]
    this._statics = [];           // одиночные статичные меши для freeze
  }

  /* ================= ХЕЛПЕРЫ ================= */

  _m(mesh, mat, merge = true) {
    mesh.material = mat;
    mesh.isPickable = false;
    if (merge) {
      const key = mat.name;
      if (!this._mergeGroups.has(key)) this._mergeGroups.set(key, []);
      this._mergeGroups.get(key).push(mesh);
    } else {
      this._statics.push(mesh);
    }
    return mesh;
  }

  _box(name, w, h, d, mat, pos, quat = null, merge = true, az = null) {
    const b = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, this.scene);
    b.position.copyFrom(pos);
    if (quat) b.rotationQuaternion = quat;
    else if (az !== null) b.rotation.y = az;
    return this._m(b, mat, merge);
  }

  _cyl(name, diameter, height, mat, pos, quat = null, merge = true, tess = 16) {
    const c = MeshBuilder.CreateCylinder(name, { diameter, height, tessellation: tess }, this.scene);
    c.position.copyFrom(pos);
    if (quat) c.rotationQuaternion = quat;
    return this._m(c, mat, merge);
  }

  _torus(name, diameter, thickness, mat, pos, quat = null, merge = true, tess = 24) {
    const t = MeshBuilder.CreateTorus(name, { diameter, thickness, tessellation: tess }, this.scene);
    t.position.copyFrom(pos);
    if (quat) t.rotationQuaternion = quat;
    return this._m(t, mat, merge);
  }

  // кватернионы коллайдеров/панелей
  _qYaw(a) { return Quaternion.RotationYawPitchRoll(a, 0, 0); }
  _qYawRoll(a, roll) { return this._qYaw(a).multiply(qAxis(Axis.Z, roll)); }
  _qYawPitch(a, pitch) { return this._qYaw(a).multiply(qAxis(Axis.X, pitch)); }

  /** Коллайдер в локальных координатах узла (az, centerWorld) */
  _colL(az, centerWorld, localPos, size, quat = null) {
    const pos = centerWorld.add(rotY(localPos, az));
    this._colliders.push({ pos, size, quat: quat || this._qYaw(az) });
  }

  /** Тонкий инстанс неоновой полосы от start до end (world) */
  _strip(color, start, end, thickness = 0.08) {
    const proto = this._stripProto(color);
    const dir = end.subtract(start);
    const len = dir.length();
    if (len < 0.01) return;
    dir.normalize();
    const q = qFromUnitVectors(Axis.X, dir);
    const mid = start.add(end).scale(0.5);
    this._thinPush(proto, Matrix.Compose(new Vector3(len, thickness, thickness), q, mid));
  }

  _stripProto(color) {
    if (!this._stripProtos) this._stripProtos = {};
    if (!this._stripProtos[color]) {
      const p = MeshBuilder.CreateBox("strip_" + color, { width: 1, height: 0.08, depth: 0.08 }, this.scene);
      p.material = this.M.neon[color];
      p.isPickable = false;
      p.position.y = -900;
      this._stripProtos[color] = p;
    }
    return this._stripProtos[color];
  }

  _thinPush(proto, matrix) {
    if (!this._thin.has(proto)) this._thin.set(proto, []);
    this._thin.get(proto).push(matrix);
  }

  /** Вертикальная неоновая полоса */
  _vStrip(color, x, y0, y1, z) { this._strip(color, new Vector3(x, y0, z), new Vector3(x, y1, z)); }

  /**
   * Хорда пластины-сегмента кольца: перекрывает дугу halfSpan с запасом,
   * чтобы между соседними плитами не было сквозных щелей.
   * (Плоская пластина на радиусе R «не достаёт» до концов дуги — удлиняем
   * до касательной длины 2(R−t/2)·tan(halfSpan) + 1% перекрытия.)
   */
  _chordSeal(R, t, halfSpan) {
    return 2 * (R - t / 2) * Math.tan(halfSpan) * 1.01;
  }

  /* ================= ЯДРО-ХАБ ================= */

  buildHub() {
    const M = this.M, S = this.scene;
    const R = 22;

    // --- главная палуба ---
    const floor = MeshBuilder.CreateCylinder("hubFloor", { diameter: 47, height: 1, tessellation: 40 }, S);
    floor.position.y = -0.5;
    this._m(floor, M.matFloor);
    this._colliders.push({ pos: new Vector3(0, -0.5, 0), size: new Vector3(44, 1, 44), quat: this._qYaw(0) });

    // центральная эмблема на полу
    const emblem = MeshBuilder.CreateTorus("hubEmblem", { diameter: 6, thickness: 0.06, tessellation: 48 }, S);
    emblem.position.y = 0.04; emblem.rotation.x = Math.PI / 2;
    this._m(emblem, M.neon.cyan, false);

    // --- секции стены с остеклением (12 пролётов между 6 дверями) ---
    const ga = Math.asin(2.6 / R);          // полудуга дверного проёма
    const segCount = 12;
    for (let i = 0; i < segCount; i++) {
      const doorAz = (i >> 1) * (Math.PI / 3);
      const side = (i % 2 === 0) ? 1 : -1;
      const a0 = doorAz + side * ga;
      const a1 = doorAz + side * (Math.PI / 3 - ga);
      const mid = (a0 + a1) / 2;
      const span = Math.abs(a1 - a0);
      const chord = this._chordSeal(R, 0.5, span / 2);   // глухие части (без щелей на стыках)
      const chordG = this._chordSeal(R, 0.22, span / 2); // остекление
      const center = dirOf(mid).scale(R);

      // нижняя и верхняя глухие части
      this._box("hubWallLow" + i, chord, 2.2, 0.5, M.matPanel, center.add(new Vector3(0, 1.1, 0)), this._qYaw(mid));
      this._box("hubWallUp" + i, chord, 5.6, 0.5, M.matPanel, center.add(new Vector3(0, 11.2, 0)), this._qYaw(mid));
      // панорамное остекление (y 2.2–8.4)
      this._box("hubGlass" + i, chordG, 6.2, 0.22, M.matGlass, center.add(new Vector3(0, 5.3, 0)), this._qYaw(mid), false);
      this._colliders.push({ pos: center.add(new Vector3(0, 5.3, 0)), size: new Vector3(chordG, 6.2, 0.24), quat: this._qYaw(mid) });
      this._colliders.push({ pos: center.add(new Vector3(0, 1.1, 0)), size: new Vector3(chord, 2.2, 0.5), quat: this._qYaw(mid) });
      this._colliders.push({ pos: center.add(new Vector3(0, 11.2, 0)), size: new Vector3(chord, 5.6, 0.5), quat: this._qYaw(mid) });

      // неон: верх и низ остекления — вдоль наружной грани стены (без «провисания» хорды)
      const faceC = dirOf(mid).scale(R + 0.3);
      const tvec = new Vector3(Math.cos(mid), 0, -Math.sin(mid));
      const hc = chord / 2 - 0.06;
      const pA = faceC.add(tvec.scale(hc)), pB = faceC.add(tvec.scale(-hc));
      this._strip("cyan", pA.add(new Vector3(0, 8.42, 0)), pB.add(new Vector3(0, 8.42, 0)), 0.07);
      this._strip("white", pA.add(new Vector3(0, 2.18, 0)), pB.add(new Vector3(0, 2.18, 0)), 0.07);
    }

    // --- перемычки над дверями + колонны у проёмов ---
    for (let k = 0; k < 6; k++) {
      const az = MODULE_AZ[k];
      const c = dirOf(az).scale(R);
      this._box("hubLintel" + k, 5.8, 10, 0.6, M.matPanel, c.add(new Vector3(0, 9, 0)), this._qYaw(az));
      this._colliders.push({ pos: c.add(new Vector3(0, 9, 0)), size: new Vector3(5.8, 10, 0.6), quat: this._qYaw(az) });

      for (const side of [-1, 1]) {
        const ca = az + side * (ga + 0.055);
        const cc = dirOf(ca).scale(21.35);
        this._box("hubCol" + k + side, 0.9, 14, 0.7, M.matStructure, cc.add(new Vector3(0, 7, 0)), this._qYaw(ca));
        this._colliders.push({ pos: cc.add(new Vector3(0, 7, 0)), size: new Vector3(0.9, 14, 0.7), quat: this._qYaw(ca) });
        // вертикальная неоновая полоса на колонне
        const inner = dirOf(ca).scale(20.92);
        this._strip("orange", inner.add(new Vector3(0, 0.4, 0)), inner.add(new Vector3(0, 13.6, 0)), 0.1);
      }
    }

    // --- мезонин (кольцевая палуба второго уровня, r13–17, y4.2) ---
    const skipSeg = [6, 7, 15, 16]; // проёмы лестницы (аз ~90°) и пандуса (аз ~240°)
    for (let i = 0; i < 24; i++) {
      if (skipSeg.includes(i)) continue;
      const mid = i * (Math.PI / 12) + Math.PI / 24;
      const chord = this._chordSeal(15, 0.3, Math.PI / 24);
      const c = dirOf(mid).scale(15);
      this._box("mezz" + i, chord, 0.3, 4, M.matFloor, c.add(new Vector3(0, 4.05, 0)), this._qYaw(mid));
      this._colliders.push({ pos: c.add(new Vector3(0, 4.05, 0)), size: new Vector3(chord, 0.3, 4), quat: this._qYaw(mid) });
      // опоры внешней кромки
      const outer = dirOf(mid).scale(16.8);
      this._box("mezzBr" + i, 0.25, 4.2, 0.25, M.matStructure, outer.add(new Vector3(0, 2.05, 0)), this._qYaw(mid));
    }
    // перила мезонина
    const railIn = MeshBuilder.CreateTorus("railIn", { diameter: 26, thickness: 0.07, tessellation: 40 }, S);
    railIn.position.y = 5.15; this._m(railIn, M.matStructure, false);
    const railOut = MeshBuilder.CreateTorus("railOut", { diameter: 34, thickness: 0.07, tessellation: 44 }, S);
    railOut.position.y = 5.15; this._m(railOut, M.matStructure, false);
    const neonIn = MeshBuilder.CreateTorus("railNeonIn", { diameter: 26, thickness: 0.035, tessellation: 40 }, S);
    neonIn.position.y = 5.32; this._m(neonIn, M.neon.cyan, false);
    const neonOut = MeshBuilder.CreateTorus("railNeonOut", { diameter: 34, thickness: 0.035, tessellation: 44 }, S);
    neonOut.position.y = 5.32; this._m(neonOut, M.neon.warm, false);

    // --- пандус на мезонин (аз 200° → 240°) ---
    this._buildRamp();

    // --- лестница на мезонин (аз 90°, честные ступени) ---
    this._buildStairs();

    // --- крыша: кольцо балок + стеклянный купол ---
    for (let i = 0; i < 24; i++) {
      const mid = i * (Math.PI / 12) + Math.PI / 24;
      const chord = this._chordSeal(23.5, 0.5, Math.PI / 24);
      const c = dirOf(mid).scale(23.5);
      this._box("roof" + i, chord, 0.5, 5, M.matDark, c.add(new Vector3(0, 11.6, 0)), this._qYaw(mid));
    }
    const dome = MeshBuilder.CreateSphere("hubDome", { slice: 0.5, diameter: 17, segments: 24 }, S);
    dome.position.y = 11.6;
    this._m(dome, M.matGlass, false);
    const domeRing = MeshBuilder.CreateTorus("domeRing", { diameter: 17.4, thickness: 0.3, tessellation: 40 }, S);
    domeRing.position.y = 11.62;
    this._m(domeRing, M.matStructure, false);

    // --- атриум: парящая голосфера ---
    const globe = MeshBuilder.CreateSphere("holoGlobe", { diameter: 4.4, segments: 18 }, S);
    globe.position.set(0, 6.5, 0);
    const gm = new StandardMaterial("mGlobeWire", S);
    gm.wireframe = true; gm.emissiveColor = new Color3(0.35, 1.1, 1.35);
    gm.disableLighting = true; gm.alpha = 0.6;
    globe.material = gm; globe.isPickable = false;
    this.holoGlobe = globe;

    const core = MeshBuilder.CreateSphere("globeCore", { diameter: 2.6, segments: 12 }, S);
    core.position.set(0, 6.5, 0);
    core.material = M.holoBasic("mGlobeCore", new Color3(0.1, 0.5, 0.7), 0.35);
    core.isPickable = false;
    this._statics.push(core);

    for (const [rr, tilt, tiltz] of [[5.4, 1.05, 0.3], [6.2, 0.6, -0.5]]) {
      const ring = MeshBuilder.CreateTorus("globeRing" + rr, { diameter: rr, thickness: 0.03, tessellation: 48 }, S);
      ring.position.set(0, 6.5, 0);
      ring.rotation.set(tilt, 0, tiltz);
      ring.material = M.holoBasic("mGlobeRing", new Color3(0.25, 1.0, 1.2), 0.8);
      ring.isPickable = false;
      this.globeRings.push(ring);
    }

    // --- телескопы обсерватории на мезонине (смотрят на планету, аз ~120°) ---
    for (const off of [-0.11, 0.11]) {
      const az = 120 * D2R + off;
      const base = dirOf(az).scale(15);
      const tripod = this._box("telescopeTripod", 1.2, 1.1, 1.2, M.matStructure, base.add(new Vector3(0, 4.75, 0)), this._qYaw(az));
      tripod.rotationQuaternion = this._qYaw(az);
      const aim = new Vector3(Math.sin(az) * Math.cos(0.26), Math.sin(0.26), Math.cos(az) * Math.cos(0.26));
      const tube = MeshBuilder.CreateCylinder("telescope", { diameter: 0.55, height: 4.4, tessellation: 16 }, S);
      tube.position.copyFrom(base.add(new Vector3(0, 5.9, 0)));
      tube.rotationQuaternion = qFromUnitVectors(Axis.Y, aim);
      this._m(tube, M.matStructure, false);
    }

    this.dustZones.push({ pos: new Vector3(0, 3.5, 0), size: new Vector3(36, 7, 36) });
  }

  _buildRamp() {
    const M = this.M, S = this.scene;
    const p0 = dirOf(200 * D2R).scale(2); p0.y = 0;
    const p1 = dirOf(240 * D2R).scale(13); p1.y = 4.2;
    const d = p1.subtract(p0);
    const horiz = Math.sqrt(d.x * d.x + d.z * d.z);
    const yaw = Math.atan2(d.x, d.z);
    const pitch = -Math.atan2(d.y, horiz);
    const len = d.length();
    const mid = p0.add(p1).scale(0.5);
    const quat = this._qYawPitch(yaw, pitch);

    this._box("ramp", 3, 0.4, len + 0.3, M.matFloor, mid, quat, false);
    this._colliders.push({ pos: mid, size: new Vector3(3, 0.4, len + 0.3), quat });

    // перила
    const rotM = Matrix.RotationYawPitchRoll(yaw, pitch, 0);
    for (const side of [-1, 1]) {
      const off = Vector3.TransformNormal(new Vector3(side * 1.42, 0.95, 0), rotM);
      this._box("rampRail" + side, 0.07, 0.07, len, M.neon.warm, mid.add(off), quat, false);
      const postOff = Vector3.TransformNormal(new Vector3(side * 1.42, 0.45, 0), rotM);
      this._box("rampPost" + side, 0.08, 0.9, 0.08, M.matStructure, mid.add(postOff), quat, false);
    }
  }

  /**
   * Лестница на мезонин (аз 90°, вдоль +X): 13 честных ступеней 0.3×0.215 + площадка
   * в проёме мезонина (сегменты 6–7 пропущены). Проходима благодаря step-assist
   * контроллера (ступени до 0.55 м).
   */
  _buildStairs() {
    const M = this.M;
    const N = 13, RISE = 0.3, TREAD = 0.215, W = 1.5;
    const x0 = 20.0; // лицевая грань нижней ступени
    for (let i = 0; i < N; i++) {
      const top = RISE * (i + 1);
      const cx = x0 - (i + 0.5) * TREAD;
      this._box("stair" + i, TREAD, top, W, M.matFloor, new Vector3(cx, top / 2, 0));
      this._colliders.push({ pos: new Vector3(cx, top / 2, 0), size: new Vector3(TREAD, top, W), quat: this._qYaw(0) });
      // неоновая кромка проступи
      const xe = x0 - (i + 1) * TREAD;
      this._strip("cyan", new Vector3(xe, top + 0.025, -0.72), new Vector3(xe, top + 0.025, 0.72), 0.05);
    }
    // площадка наверху (в уровне палубы мезонина, y4.2); внешний край не перекрывает
    // верхнюю ступень, чтобы капсула могла стоять и шагнуть на площадку (0.3 м).
    // Верх площадки y=4.21 (на 1 см выше сегментов мезонина): без этого зазора
    // площадка и сегмент №5 копланарны на y=4.2 → Z-fighting на стыке.
    const LW = 7.0, LD = 3.8, LX = 15.0; // x 13.1–16.9, z ±3.5
    this._box("stairLanding", LD, 0.3, LW, M.matFloor, new Vector3(LX, 4.06, 0));
    this._colliders.push({ pos: new Vector3(LX, 4.06, 0), size: new Vector3(LD, 0.3, LW), quat: this._qYaw(0) });
    // неон по кромкам площадки
    this._strip("cyan", new Vector3(13.2, 4.23, -3.45), new Vector3(13.2, 4.23, 3.45), 0.05);
    for (const sz of [-1, 1]) {
      this._strip("cyan", new Vector3(13.2, 4.23, sz * 3.45), new Vector3(16.8, 4.23, sz * 3.45), 0.05);
      // перила площадки
      this._box("landRail" + sz, 3.4, 0.07, 0.07, M.neon.warm, new Vector3(15.0, 5.15, sz * 3.55), null, false);
      for (const px of [13.3, 16.7]) {
        this._box("landPost", 0.08, 0.95, 0.08, M.matStructure, new Vector3(px, 4.675, sz * 3.55), null, false);
      }
    }
    // наклонные перила вдоль лестницы (как у пандуса)
    const p0 = new Vector3(x0 + 0.1, 0, 0);
    const p1 = new Vector3(x0 - N * TREAD + 0.1, N * RISE, 0);
    const d = p1.subtract(p0);
    const horiz = Math.sqrt(d.x * d.x + d.z * d.z);
    const yaw = Math.atan2(d.x, d.z);
    const pitch = -Math.atan2(d.y, horiz);
    const len = d.length();
    const mid = p0.add(p1).scale(0.5);
    const quat = this._qYawPitch(yaw, pitch);
    const rotM = Matrix.RotationYawPitchRoll(yaw, pitch, 0);
    for (const side of [-1, 1]) {
      const off = Vector3.TransformNormal(new Vector3(side * 0.82, 0.95, 0), rotM);
      this._box("stairRail" + side, 0.07, 0.07, len, M.neon.warm, mid.add(off), quat, false);
      const postOff = Vector3.TransformNormal(new Vector3(side * 0.82, 0.45, 0), rotM);
      this._box("stairPost" + side, 0.08, 0.9, 0.08, M.matStructure, mid.add(postOff), quat, false);
    }
  }

  /* ================= КРЫША-ШПИЛЬ И ВНЕШНИЕ ЭЛЕМЕНТЫ (статичные части) ================= */

  buildSpire() {
    const M = this.M, S = this.scene;
    this._cyl("spire", 1.4, 17, M.matStructure, new Vector3(0, 27.5, 0), null, true, 10);
    this._cyl("spireTip", 0.5, 3, M.matStructure, new Vector3(0, 37, 0), null, true, 8);
    const tipGlow = MeshBuilder.CreateSphere("spireTipGlow", { diameter: 1.1, segments: 10 }, S);
    tipGlow.position.set(0, 38.6, 0);
    tipGlow.material = this.pulseMats.cyan; tipGlow.isPickable = false;
    // тарелка антенны
    const dish = MeshBuilder.CreateDisc("dish", { radius: 3.2, tessellation: 32 }, S);
    dish.position.set(0, 33.5, 0);
    dish.rotation.x = -1.1;
    dish.material = M.matSolar; dish.isPickable = false;
    this._statics.push(dish);
    const dishMast = this._cyl("dishMast", 0.3, 2.2, M.matStructure, new Vector3(0, 34.5, 0), null, true, 8);

    // мигающие маячки на шпиле
    for (const [y, mat] of [[23, this.pulseMats.red], [30, this.pulseMats.white]]) {
      const b = MeshBuilder.CreateSphere("beaconSpire" + y, { diameter: 0.9, segments: 8 }, S);
      b.position.set(0, y, 0); b.material = mat; b.isPickable = false;
    }
  }

  /* ================= РАДИАЛЬНЫЕ КОРИДОРЫ ================= */

  buildCorridors() {
    const M = this.M;
    const origin = Vector3.Zero();
    const CC = this._chordSeal(2.6, 0.25, Math.PI / 8); // хорда панелей обшивки (без щелей на стыках)
    const CG = this._chordSeal(2.6, 0.15, Math.PI / 8); // хорда стекол смотровых окон
    for (let k = 0; k < 6; k++) {
      const az = MODULE_AZ[k];
      // пол. ВАЖНО: верхняя грань на y=-0.002, а не y=0 — иначе в зоне перекрытия
      // с полом хаба (r 20.8–23.5) и полом модуля (r 47.5–48.2) две копланарные
      // поверхности дрожат (Z-fighting). Коллайдер остаётся с верхом y=0 — физика не меняется.
      this._box("corFloor" + k, 3.4, 0.35, 27.4, M.matFloor, rotY(new Vector3(0, -0.177, 34.5), az), this._qYaw(az));
      this._colL(az, origin, new Vector3(0, -0.175, 34.5), new Vector3(3.4, 0.35, 27.4));
      // аварийная разметка у входа в модуль (2.2 см над полом — запас от Z-fighting
      // при взгляде снаружи через окна коридора)
      this._box("corHazard" + k, 3.4, 0.05, 2, this._matHazard(), rotY(new Vector3(0, 0.045, 46.5), az), this._qYaw(az));

      // восьмигранная обшивка (центр трубы y=1.9, r=2.6)
      for (let j = 0; j < 8; j++) {
        const th = j * Math.PI / 4;
        const roll = Math.PI / 2 - th;
        const cx = 2.6 * Math.sin(th), cy = 1.9 + 2.6 * Math.cos(th);
        const quat = this._qYawRoll(az, roll);
        if (j === 1) { // правая панель с окном (z 24.3–27.7)
          this._box("corP" + k + "a", 0.25, CC, 3.3, M.matPanel, rotY(new Vector3(cx, cy, 22.65), az), quat);
          this._box("corP" + k + "b", 0.25, CC, 20.3, M.matPanel, rotY(new Vector3(cx, cy, 37.85), az), quat);
          this._box("corWinR" + k, 0.15, CG, 3.4, M.matGlass, rotY(new Vector3(cx, cy, 26), az), quat, false);
          this._corWindowFrame(az, cx, 26);
        } else if (j === 5) { // левая панель с окном (z 36.3–39.7)
          this._box("corP" + k + "c", 0.25, CC, 15.3, M.matPanel, rotY(new Vector3(cx, cy, 28.65), az), quat);
          this._box("corP" + k + "d", 0.25, CC, 8.3, M.matPanel, rotY(new Vector3(cx, cy, 43.85), az), quat);
          this._box("corWinL" + k, 0.15, CG, 3.4, M.matGlass, rotY(new Vector3(cx, cy, 38), az), quat, false);
          this._corWindowFrame(az, cx, 38);
        } else {
          this._box("corP" + k + "_" + j, 0.25, CC, 27, M.matPanel, rotY(new Vector3(cx, cy, 34.5), az), quat);
        }
      }
      // коллайдеры стен/потолка/перемычек
      this._colL(az, origin, new Vector3(2.35, 1.75, 34.5), new Vector3(0.3, 3.5, 26.4));
      this._colL(az, origin, new Vector3(-2.35, 1.75, 34.5), new Vector3(0.3, 3.5, 26.4));
      this._colL(az, origin, new Vector3(0, 4.35, 34.5), new Vector3(4.4, 0.3, 26.4));
      this._colL(az, origin, new Vector3(0, 4.75, 21), new Vector3(6.2, 1.6, 0.6));
      this._colL(az, origin, new Vector3(0, 4.75, 48), new Vector3(6.2, 1.6, 0.6));

      // неон: настенные полосы + потолочные
      for (const sx of [-1, 1]) {
        this._strip("cyan", rotY(new Vector3(sx * 2.42, 1.9, 21.5), az), rotY(new Vector3(sx * 2.42, 1.9, 47.5), az));
        this._strip("warm", rotY(new Vector3(sx * 0.7, 4.42, 21.5), az), rotY(new Vector3(sx * 0.7, 4.42, 47.5), az), 0.06);
      }
      // рёбра-шпангоуты (тонкие инстансы)
      const ribProto = this._ribProto();
      for (const z of [24, 28, 32, 36, 40, 44]) {
        const q = this._qYaw(az).multiply(qAxis(Axis.X, Math.PI / 2));
        this._thinPush(ribProto, Matrix.Compose(Vector3.OneReadOnly, q, rotY(new Vector3(0, 1.9, z), az)));
      }
      // дверные рамы + открытые створки шлюзов + неоновые арки
      for (const [z, side] of [[21, -1], [48, 1]]) {
        for (const sx of [-1, 1]) {
          this._box("corJamb", 0.5, 4.4, 0.5, M.matStructure, rotY(new Vector3(sx * 2.85, 2.2, z), az), this._qYaw(az));
          this._box("corDoorLeaf", 2.5, 4.0, 0.28, M.matDark, rotY(new Vector3(sx * 3.95, 2, z + side * 0.35), az), this._qYaw(az));
          this._strip("cyan", rotY(new Vector3(sx * 2.55, 0.1, z), az), rotY(new Vector3(sx * 2.55, 3.9, z), az), 0.09);
        }
        this._box("corLin", 6.2, 0.5, 0.5, M.matStructure, rotY(new Vector3(0, 4.45, z), az), this._qYaw(az));
        this._strip("cyan", rotY(new Vector3(-2.55, 4.05, z), az), rotY(new Vector3(2.55, 4.05, z), az), 0.09);
      }
    }
  }

  _corWindowFrame(az, cx, z) {
    // рама смотрового окна
    for (const [y0, y1, zz] of [[0.9, 2.9, 24.3], [0.9, 2.9, 27.7]]) {
      if (z === 26) this._strip("cyan", rotY(new Vector3(cx + 0.04, y0, zz), az), rotY(new Vector3(cx + 0.04, y1, zz), az), 0.06);
      else this._strip("cyan", rotY(new Vector3(cx + 0.04, y0, zz), az), rotY(new Vector3(cx + 0.04, y1, zz), az), 0.06);
    }
    for (const yy of [0.9, 2.9]) {
      this._strip("cyan", rotY(new Vector3(cx + 0.04, yy, z - 1.7), az), rotY(new Vector3(cx + 0.04, yy, z + 1.7), az), 0.06);
    }
  }

  _ribProto() {
    if (!this._rib) {
      this._rib = MeshBuilder.CreateTorus("ribProto", { diameter: 5.2, thickness: 0.28, tessellation: 14 }, this.scene);
      this._rib.material = this.M.matDark;
      this._rib.isPickable = false;
      this._rib.position.y = -900;
    }
    return this._rib;
  }

  /* ================= МОДУЛИ ================= */

  buildModules() {
    const M = this.M;
    const CM = this._chordSeal(9.8, 0.4, Math.PI / 5); // хорда плит обшивки (без щелей на стыках)
    for (let k = 0; k < 6; k++) {
      const az = MODULE_AZ[k];
      const center = moduleCenter(k);
      this.dustZones.push({ pos: center.add(new Vector3(0, 2, 0)), size: new Vector3(12, 8, 16) });

      // --- 10-гранная обшивка (ось по Z, центр y=0 локально) ---
      for (let j = 0; j < 10; j++) {
        const th = j * Math.PI / 5;
        const roll = Math.PI / 2 - th;
        const quat = this._qYawRoll(az, roll);
        const lx = 9.8 * Math.sin(th), ly = 9.8 * Math.cos(th);
        if (j === 2) this._moduleSideDoor(az, center, 1);       // +X: к техкольцу
        else if (j === 7) this._moduleSideDoor(az, center, -1); // -X: к техкольцу
        else {
          this._box("modW" + k + "_" + j, 0.4, CM, 30, M.matPanel, center.add(rotY(new Vector3(lx, ly, 0), az)), quat);
          this._colliders.push({ pos: center.add(rotY(new Vector3(lx, ly, 0), az)), size: new Vector3(0.6, CM, 29), quat });
        }
      }
      // внешний обод
      for (const z of [-10, 10]) {
        const q = this._qYaw(az).multiply(qAxis(Axis.X, Math.PI / 2));
        this._torus("modRim" + k + z, 20.8, 0.25, M.matDark, center.add(rotY(new Vector3(0, 0, z), az)), q);
      }

      // --- пол ---
      this._box("modFloor" + k, 8, 0.5, 29, M.matFloor, center.add(rotY(new Vector3(0, -2.25, 0), az)), this._qYaw(az));
      this._colL(az, center, new Vector3(0, -2.25, 0), new Vector3(8, 0.5, 29));

      // --- потолочные полосы ---
      for (const sx of [-1, 1]) {
        this._strip("warm", center.add(rotY(new Vector3(sx * 1.2, 6.8, -11), az)), center.add(rotY(new Vector3(sx * 1.2, 6.8, 11), az)), 0.06);
      }

      // --- внутренняя торцевая стена с проёмом (к коридору, z=-15) ---
      for (const sx of [-1, 1]) {
        this._box("modCapIn", 7.2, 19.6, 0.5, M.matPanel, center.add(rotY(new Vector3(sx * 6.2, 0, -15), az)), this._qYaw(az));
        this._colL(az, center, new Vector3(sx * 6.2, 0, -15), new Vector3(7.2, 19.6, 0.6));
      }
      this._box("modCapInTop", 5.2, 7.8, 0.5, M.matPanel, center.add(rotY(new Vector3(0, 5.9, -15), az)), this._qYaw(az));
      this._colL(az, center, new Vector3(0, 5.9, -15), new Vector3(5.2, 7.8, 0.6));
      this._box("modCapInBot", 5.2, 7.8, 0.5, M.matPanel, center.add(rotY(new Vector3(0, -5.9, -15), az)), this._qYaw(az));
      for (const sx of [-1, 1]) {
        this._strip("cyan", center.add(rotY(new Vector3(sx * 2.55, -1.9, -15.3), az)), center.add(rotY(new Vector3(sx * 2.55, 1.9, -15.3), az)), 0.09);
      }
      this._strip("cyan", center.add(rotY(new Vector3(-2.55, 2.05, -15.3), az)), center.add(rotY(new Vector3(2.55, 2.05, -15.3), az)), 0.09);

      // --- внешняя торцевая стена по варианту ---
      this._moduleOuterCap(k, az, center);
      // --- начинка по варианту ---
      this._moduleProps(k, az, center);
    }
  }

  /** Боковая дверь модуля в техкольцо (сторона sx: +1 → +X, -1 → -X) */
  _moduleSideDoor(az, center, sx) {
    const M = this.M;
    const CM = this._chordSeal(9.8, 0.4, Math.PI / 5);
    const th = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    const roll = Math.PI / 2 - th; // 0 или π
    const quat = this._qYawRoll(az, roll);
    const nx = 9.8 * Math.sin(th), ny = 9.8 * Math.cos(th);
    // проём 2.8 (по оси Z) × 3.2 (по хорде): боковые, верхняя и нижняя части
    this._box("modSDa" + sx, 0.4, CM, 13.6, M.matPanel, center.add(rotY(new Vector3(nx, ny, -8.2 * 1), az)), quat);
    this._box("modSDb" + sx, 0.4, CM, 13.6, M.matPanel, center.add(rotY(new Vector3(nx, ny, 8.2), az)), quat);
    const pieceQ = quat;
    // верхняя и нижняя перемычки проёма (вдоль хорды)
    const upQ = this._qYawRoll(az, roll);
    this._box("modSDc" + sx, 0.4, 1.43, 2.8, M.matPanel, center.add(rotY(new Vector3(nx, ny + 2.31, 0), az)), upQ);
    this._box("modSDd" + sx, 0.4, 1.43, 2.8, M.matPanel, center.add(rotY(new Vector3(nx, ny - 2.31, 0), az)), upQ);
    // коллайдеры проёма
    this._colliders.push({ pos: center.add(rotY(new Vector3(nx, ny, -8.2), az)), size: new Vector3(0.6, CM, 13.6), quat: pieceQ });
    this._colliders.push({ pos: center.add(rotY(new Vector3(nx, ny, 8.2), az)), size: new Vector3(0.6, CM, 13.6), quat: pieceQ });
    this._colliders.push({ pos: center.add(rotY(new Vector3(nx, ny + 2.31, 0), az)), size: new Vector3(0.6, 1.6, 2.8), quat: pieceQ });
    // рама
    for (const dz of [-1.5, 1.5]) {
      this._strip("green", center.add(rotY(new Vector3(nx + sx * 0.3, ny - 1.6, dz), az)), center.add(rotY(new Vector3(nx + sx * 0.3, ny + 1.6, dz), az)), 0.07);
    }
    // переходный туннель к техкольцу (ось вдоль локального X)
    const tunnelQ = this._qYawRoll(az, -Math.PI / 2 * sx);
    const tPos = center.add(rotY(new Vector3(sx * 11.35, 0, 0), az));
    const tube = MeshBuilder.CreateCylinder("modTunnel" + sx, { diameter: 3, height: 3.4, tessellation: 10, cap: Mesh.NO_CAP }, this.scene);
    tube.position.copyFrom(tPos); tube.rotationQuaternion = tunnelQ;
    this._m(tube, M.matDark);
    // пол и стены туннеля
    this._box("modTunFloor" + sx, 3.4, 0.3, 2.2, M.matFloor, center.add(rotY(new Vector3(sx * 10.9, -2.15, 0), az)), this._qYaw(az));
    this._colliders.push({ pos: center.add(rotY(new Vector3(sx * 10.9, -2.15, 0), az)), size: new Vector3(3.4, 0.3, 2.2), quat: this._qYaw(az) });
    for (const sz of [-1, 1]) {
      this._box("modTunWall" + sx + sz, 3.4, 3.0, 0.3, M.matPanel, center.add(rotY(new Vector3(sx * 10.9, -0.5, sz * 1.2), az)), this._qYaw(az));
      this._colliders.push({ pos: center.add(rotY(new Vector3(sx * 10.9, -0.5, sz * 1.2), az)), size: new Vector3(3.4, 3.0, 0.3), quat: this._qYaw(az) });
    }
    this._box("modTunCeil" + sx, 3.4, 0.3, 2.4, M.matPanel, center.add(rotY(new Vector3(sx * 10.9, 1.3, 0), az)), this._qYaw(az));
    this._colliders.push({ pos: center.add(rotY(new Vector3(sx * 10.9, 1.3, 0), az)), size: new Vector3(3.4, 0.3, 2.4), quat: this._qYaw(az) });
  }

  _moduleOuterCap(k, az, center) {
    const M = this.M;
    switch (k) {
      case 2: { // командный мост — панорамное остекление на планету
        this._box("bridgeGlass", 13, 7, 0.3, M.matGlass, center.add(rotY(new Vector3(0, 2.5, 15), az)), this._qYaw(az), false);
        this._colliders.push({ pos: center.add(rotY(new Vector3(0, 2.5, 15), az)), size: new Vector3(13, 7, 0.35), quat: this._qYaw(az) });
        this._box("bridgeCapTop", 13.8, 3.8, 0.5, M.matPanel, center.add(rotY(new Vector3(0, 7.9, 15), az)), this._qYaw(az));
        this._box("bridgeCapBot", 13.8, 7.8, 0.5, M.matPanel, center.add(rotY(new Vector3(0, -5.9, 15), az)), this._qYaw(az));
        for (const sx of [-1, 1]) {
          this._box("bridgeCapSide", 3.3, 19.6, 0.5, M.matPanel, center.add(rotY(new Vector3(sx * 8.15, 0, 15), az)), this._qYaw(az));
          this._colL(az, center, new Vector3(sx * 8.15, 0, 15), new Vector3(3.5, 19.6, 0.6));
          this._strip("cyan", center.add(rotY(new Vector3(sx * 6.6, -1.4, 15.3), az)), center.add(rotY(new Vector3(sx * 6.6, 6.4, 15.3), az)), 0.08);
        }
        this._colL(az, center, new Vector3(0, 7.9, 15), new Vector3(13.8, 3.8, 0.6));
        this._strip("cyan", center.add(rotY(new Vector3(-6.5, 6.15, 15.3), az)), center.add(rotY(new Vector3(6.5, 6.15, 15.3), az)), 0.08);
        this._strip("white", center.add(rotY(new Vector3(-6.5, -1.15, 15.3), az)), center.add(rotY(new Vector3(6.5, -1.15, 15.3), az)), 0.08);
        break;
      }
      case 3: { // ангар — открытый шлюз с силовым полем
        this._box("hangarCapL", 4.8, 19.6, 0.5, M.matPanel, center.add(rotY(new Vector3(-7.4, 0, 15), az)), this._qYaw(az));
        this._box("hangarCapR", 4.8, 19.6, 0.5, M.matPanel, center.add(rotY(new Vector3(7.4, 0, 15), az)), this._qYaw(az));
        this._box("hangarCapTop", 10, 4.8, 0.5, M.matPanel, center.add(rotY(new Vector3(0, 7.4, 15), az)), this._qYaw(az));
        this._box("hangarCapBot", 10, 7.8, 0.5, M.matPanel, center.add(rotY(new Vector3(0, -5.9, 15), az)), this._qYaw(az));
        for (const [pos, size] of [
          [new Vector3(-7.4, 0, 15), new Vector3(5.0, 19.6, 0.6)],
          [new Vector3(7.4, 0, 15), new Vector3(5.0, 19.6, 0.6)],
          [new Vector3(0, 7.4, 15), new Vector3(10, 4.8, 0.6)]
        ]) this._colL(az, center, pos, size);
        // силовое поле
        const field = MeshBuilder.CreatePlane("forceField", { width: 10, height: 7 }, this.scene);
        field.position.copyFrom(center.add(rotY(new Vector3(0, 1.5, 15.25), az)));
        field.rotation.y = az;
        field.material = this.M.matField; field.isPickable = false;
        this.fieldMesh = field;
        this._colliders.push({ pos: center.add(rotY(new Vector3(0, 1.5, 15.25), az)), size: new Vector3(10, 7, 0.5), quat: this._qYaw(az) });
        for (const sx of [-1, 1]) {
          this._strip("orange", center.add(rotY(new Vector3(sx * 5.15, -1.9, 15.3), az)), center.add(rotY(new Vector3(sx * 5.15, 4.9, 15.3), az)), 0.1);
        }
        this._strip("orange", center.add(rotY(new Vector3(-5.15, 5.15, 15.3), az)), center.add(rotY(new Vector3(5.15, 5.15, 15.3), az)), 0.1);
        break;
      }
      default: { // глухая обшивка с ободом
        this._box("modCapOut" + k, 19.6, 19.6, 0.5, M.matPanel, center.add(rotY(new Vector3(0, 0, 15), az)), this._qYaw(az));
        this._colL(az, center, new Vector3(0, 0, 15), new Vector3(19.6, 19.6, 0.6));
        const ring = MeshBuilder.CreateTorus("modDockRing" + k, { diameter: 9, thickness: 0.7, tessellation: 28 }, this.scene);
        ring.position.copyFrom(center.add(rotY(new Vector3(0, 0, 16.2), az)));
        ring.rotationQuaternion = this._qYaw(az).multiply(qAxis(Axis.X, Math.PI / 2));
        this._m(ring, M.matStructure, false);
        if (k === 0) { // стыковочный: маяки и маркировка кольца
          for (const [mx, my] of [[4.5, 0], [-4.5, 0], [0, 4.5], [0, -4.5]]) {
            const mk = MeshBuilder.CreateSphere("dockMark", { diameter: 0.55, segments: 8 }, this.scene);
            mk.position.copyFrom(center.add(rotY(new Vector3(mx, my, 16.3), az)));
            mk.material = this.pulseMats.cyan; mk.isPickable = false;
          }
          const beacon = MeshBuilder.CreateSphere("dockBeacon", { diameter: 1, segments: 10 }, this.scene);
          beacon.position.copyFrom(center.add(rotY(new Vector3(0, 0, 17.4), az)));
          beacon.material = this.pulseMats.white; beacon.isPickable = false;
          for (let s = 0; s < 4; s++) {
            const phi = s * Math.PI / 2;
            const spoke = MeshBuilder.CreateCylinder("dockSpoke", { diameter: 0.35, height: 4.5, tessellation: 8 }, this.scene);
            spoke.position.copyFrom(center.add(rotY(new Vector3(2.25 * Math.sin(phi), 2.25 * Math.cos(phi), 15.9), az)));
            spoke.rotationQuaternion = this._qYawRoll(az, -phi);
            this._m(spoke, M.matStructure, false);
          }
        }
        break;
      }
    }
  }

  /* ================= НАЧИНКА МОДУЛЕЙ ================= */

  _moduleProps(k, az, center) {
    const M = this.M, S = this.scene;
    const L = (v) => center.add(rotY(v, az));

    switch (k) {
      case 0: { // СТЫКОВОЧНЫЙ ОТСЕК
        this._box("dockConsole", 2.2, 1.0, 0.9, M.matDark, L(new Vector3(2.5, -1.5, -10)), this._qYaw(az));
        this._colL(az, center, new Vector3(2.5, -1.4, -10), new Vector3(2.4, 1.2, 1.1));
        this.holoAnchors.push({ pos: L(new Vector3(2.5, -0.4, -9.2)), yaw: az + Math.PI, w: 1.6, h: 1.1 });
        // штабель контейнеров (инстансы)
        const crateProto = this._crateProto();
        const crates = [
          [-4, -1.4, -12], [-2.6, -1.4, -12.4], [-3.3, -1.4, -11.2],
          [-3.6, -0.2, -12], [-3.0, -0.2, -11.7], [-3.3, 1.0, -11.9]
        ];
        for (const [cx, cy, cz] of crates) {
          const inst = crateProto.createInstance("crate");
          inst.position.copyFrom(L(new Vector3(cx, cy, cz)));
          inst.rotation.y = az + (Math.random() - 0.5) * 0.4;
        }
        // кольцо посадочной площадки
        const pad = MeshBuilder.CreateTorus("dockPadRing", { diameter: 7, thickness: 0.05, tessellation: 40 }, S);
        pad.position.copyFrom(L(new Vector3(0, -1.94, 0)));
        pad.rotationQuaternion = this._qYaw(az).multiply(qAxis(Axis.X, Math.PI / 2));
        this._m(pad, M.neon.white, false);
        // разметка
        for (const z of [-11.5, 10.5]) {
          this._box("dockHaz", 6, 0.05, 0.8, this._matHazard(), L(new Vector3(0, -1.96, z)), this._qYaw(az));
        }
        // солнечные батареи снаружи
        for (const sx of [-1, 1]) {
          const arm = MeshBuilder.CreateCylinder("solarArm", { diameter: 0.5, height: 5, tessellation: 8 }, S);
          arm.position.copyFrom(L(new Vector3(sx * 10.5, 1.5, 0)));
          arm.rotation.z = Math.PI / 2; arm.rotation.y = az;
          arm.rotationQuaternion = this._qYaw(az).multiply(qAxis(Axis.Z, Math.PI / 2));
          this._m(arm, M.matStructure, false);
          const wing = MeshBuilder.CreateBox("solarWing", { width: 13, height: 0.22, depth: 5.5 }, S);
          wing.position.copyFrom(L(new Vector3(sx * 15.5, 1.9, 0)));
          wing.rotation.y = az; wing.rotation.x = -0.35;
          wing.material = M.matSolar; wing.isPickable = false;
          this._statics.push(wing);
        }
        break;
      }
      case 1: { // РЕАКТОРНЫЙ ЗАЛ
        this._cyl("reactorPedestal", 5.2, 0.6, M.matStructure, L(new Vector3(0, -1.7, 0)), null, false, 20);
        this._colL(az, center, new Vector3(0, -0.5, 0), new Vector3(5.4, 2.6, 5.4));
        // пульсирующее ядро
        const core = MeshBuilder.CreateSphere("reactorCore", { diameter: 4.4, segments: 24 }, S);
        core.position.copyFrom(L(new Vector3(0, 1.2, 0)));
        const coreMat = new PBRMaterial("mReactorCore", S);
        coreMat.albedoColor = new Color3(0.08, 0.04, 0.02);
        coreMat.metallic = 0; coreMat.roughness = 1;
        coreMat.emissiveColor = new Color3(3.4, 1.55, 0.5);
        core.material = coreMat; core.isPickable = false;
        this.reactorCore = core; this.reactorCoreMat = coreMat;
        // противовращающиеся кольца
        for (const d of [6.0, 6.8, 7.6]) {
          const r = MeshBuilder.CreateTorus("reactorRing" + d, { diameter: d, thickness: 0.16, tessellation: 40 }, S);
          r.position.copyFrom(L(new Vector3(0, 1.2, 0)));
          r.rotationQuaternion = this._qYaw(az).multiply(qAxis(Axis.X, Math.PI / 2));
          r.material = M.neon.orange; r.isPickable = false;
          this.reactorRings.push(r);
        }
        // силовые пилоны
        for (const [px, pz] of [[2.1, 2.1], [-2.1, 2.1], [2.1, -2.1], [-2.1, -2.1]]) {
          this._box("reactorPylon", 0.5, 5.2, 0.5, M.matStructure, L(new Vector3(px, 1.5, pz)), this._qYaw(az));
        }
        // энергетические каналы
        for (let i = 0; i < 6; i++) {
          const phi = i * Math.PI / 3 + Math.PI / 6;
          const cond = MeshBuilder.CreateCylinder("conduit", { diameter: 0.28, height: 5, tessellation: 8 }, S);
          cond.position.copyFrom(L(new Vector3(5.5 * Math.sin(phi), 0.5, 5.5 * Math.cos(phi))));
          cond.material = M.neon.cyan; cond.isPickable = false;
        }
        // пульты
        for (const sx of [-1, 1]) {
          this._box("reactorConsole", 2.2, 1.0, 0.9, M.matDark, L(new Vector3(sx * 3.5, -1.5, -8)), this._qYaw(az));
          this._colL(az, center, new Vector3(sx * 3.5, -1.4, -8), new Vector3(2.4, 1.2, 1.1));
          this.holoAnchors.push({ pos: L(new Vector3(sx * 3.5, -0.4, -7.2)), yaw: az + Math.PI, w: 1.5, h: 1.0 });
        }
        // ограждение ядра
        const ring = MeshBuilder.CreateTorus("reactorFloorRing", { diameter: 8, thickness: 0.08, tessellation: 40 }, S);
        ring.position.copyFrom(L(new Vector3(0, -1.92, 0)));
        ring.rotationQuaternion = this._qYaw(az).multiply(qAxis(Axis.X, Math.PI / 2));
        this._m(ring, M.neon.orange, false);
        this.sparkAnchors.push({ pos: L(new Vector3(1.6, -1.6, 1.6)) });
        this.sparkAnchors.push({ pos: L(new Vector3(-1.6, -1.6, -1.6)) });
        break;
      }
      case 2: { // КОМАНДНЫЙ МОСТ
        for (const x of [-4.8, -1.6, 1.6, 4.8]) {
          this._box("bridgeDesk", 2.1, 0.95, 0.85, M.matDark, L(new Vector3(x, -1.52, 9.5)), this._qYaw(az));
          this.holoAnchors.push({ pos: L(new Vector3(x, -0.55, 9.0)), yaw: az + Math.PI, w: 1.5, h: 0.95, tilt: -0.38 });
        }
        this._colL(az, center, new Vector3(0, -1.42, 9.5), new Vector3(11.2, 1.15, 1.05));
        // кресло капитана
        this._box("capSeat", 0.9, 0.15, 0.9, M.matDark, L(new Vector3(0, -1.55, 4.5)), this._qYaw(az));
        this._box("capBack", 0.9, 1.1, 0.15, M.matDark, L(new Vector3(0, -1.05, 5.0)), this._qYaw(az));
        this._box("capBase", 0.6, 0.5, 0.6, M.matStructure, L(new Vector3(0, -1.75, 4.5)), this._qYaw(az));
        this._colL(az, center, new Vector3(0, -1.3, 4.7), new Vector3(1.1, 1.4, 1.1));
        // тактический голостол
        this._cyl("holoTable", 3.2, 0.9, M.matStructure, L(new Vector3(0, -1.55, 1.5)), null, false, 20);
        this._colL(az, center, new Vector3(0, -1.45, 1.5), new Vector3(3.4, 1.1, 3.4));
        const cone = MeshBuilder.CreateCylinder("holoCone", { diameterTop: 0.35, diameterBottom: 1.7, height: 1.3, tessellation: 20 }, S);
        cone.position.copyFrom(L(new Vector3(0, -0.45, 1.5)));
        cone.material = M.holoBasic("mCone", new Color3(0.2, 0.9, 1.2), 0.22);
        cone.isPickable = false;
        const bg = MeshBuilder.CreateSphere("bridgeGlobe", { diameter: 2.2, segments: 16 }, S);
        bg.position.copyFrom(L(new Vector3(0, 0.5, 1.5)));
        const bgm = new StandardMaterial("mBridgeGlobe", S);
        bgm.wireframe = true; bgm.emissiveColor = new Color3(0.3, 1.0, 1.3);
        bgm.disableLighting = true; bgm.alpha = 0.65;
        bg.material = bgm; bg.isPickable = false;
        this.bridgeGlobe = bg;
        for (const d of [3.0, 3.4, 3.8]) {
          const r = MeshBuilder.CreateTorus("bridgeRing" + d, { diameter: d, thickness: 0.025, tessellation: 40 }, S);
          r.position.copyFrom(L(new Vector3(0, 0.5, 1.5)));
          r.rotation.set(1.2 + d * 0.12, 0, d * 0.2);
          r.material = M.holoBasic("mBridgeRing", new Color3(0.2, 0.8, 1.1), 0.7);
          r.isPickable = false;
          this.bridgeRings.push(r);
        }
        break;
      }
      case 3: { // АНГАР
        this._cyl("hangarPad", 11, 0.14, M.matDark, L(new Vector3(0, -1.93, 3)), null, false, 28);
        const pr = MeshBuilder.CreateTorus("hangarPadRing", { diameter: 12, thickness: 0.06, tessellation: 44 }, S);
        pr.position.copyFrom(L(new Vector3(0, -1.86, 3)));
        pr.rotationQuaternion = this._qYaw(az).multiply(qAxis(Axis.X, Math.PI / 2));
        this._m(pr, M.neon.white, false);
        // истребитель на парковке (парит)
        const root = new TransformNode("fighterRoot", S);
        root.parent = null;
        root.position.copyFrom(L(new Vector3(0, 0.5, 3)));
        root.rotation.y = az;
        const hull = MeshBuilder.CreateCapsule("fighterHull", { height: 5.5, radius: 0.55, tessellation: 12 }, S);
        hull.parent = root; hull.rotation.x = Math.PI / 2;
        hull.material = M.matHull; hull.isPickable = false;
        for (const sx of [-1, 1]) {
          const w = MeshBuilder.CreateBox("fighterWing" + sx, { width: 2.8, height: 0.12, depth: 1.8 }, S);
          w.parent = root; w.position.set(sx * 1.4, 0, -0.4); w.rotation.z = sx * 0.15;
          w.material = M.matStructure; w.isPickable = false;
          const e = MeshBuilder.CreateSphere("fighterEng" + sx, { diameter: 0.6, segments: 8 }, S);
          e.parent = root; e.position.set(sx * 0.55, 0, -2.9);
          e.material = this.pulseMats.orange; e.isPickable = false;
        }
        const fin = MeshBuilder.CreateBox("fighterFin", { width: 0.12, height: 1.3, depth: 1.1 }, S);
        fin.parent = root; fin.position.set(0, 0.85, -2.1);
        fin.material = M.matStructure; fin.isPickable = false;
        const can = MeshBuilder.CreateSphere("fighterCanopy", { diameter: 1, segments: 10 }, S);
        can.parent = root; can.scaling = new Vector3(0.75, 0.55, 1.3); can.position.set(0, 0.5, 0.9);
        can.material = M.matGlass; can.isPickable = false;
        this.fighterRoot = root;
        this._colL(az, center, new Vector3(0, 0.35, 3), new Vector3(2.6, 1.7, 5.8));
        // парящие грузовые контейнеры
        for (const [cx, cy, cz, ph] of [[-3.5, 0.3, -2, 0], [3.4, 0.7, 0.5, 2.1], [-2.9, 1.0, 2.6, 4.2]]) {
          const cr = MeshBuilder.CreateBox("floatCrate", { width: 1.3, height: 1.3, depth: 1.3 }, S);
          cr.position.copyFrom(L(new Vector3(cx, cy, cz)));
          cr.rotation.y = az + ph;
          cr.material = M.matStructure; cr.isPickable = false;
          this.floatingCrates.push({ node: cr, baseY: cr.position.y, phase: ph });
          this._colL(az, center, new Vector3(cx, cy, cz), new Vector3(1.5, 1.5, 1.5));
        }
        // кран-балка
        this._box("craneRail", 0.35, 0.35, 14, M.matStructure, L(new Vector3(0, 6.6, 3)), this._qYaw(az));
        this._box("craneTrolley", 0.9, 0.7, 0.9, M.matDark, L(new Vector3(0, 6.2, 6)), this._qYaw(az));
        this._cyl("craneCable", 0.08, 1.6, M.matStructure, L(new Vector3(0, 5.4, 6)), null, false, 6);
        this._box("craneHook", 0.3, 0.4, 0.3, M.neon.orange, L(new Vector3(0, 4.5, 6)), this._qYaw(az), false);
        break;
      }
      case 4: { // ЖИЛЫЕ СЕКЦИИ
        const podProto = MeshBuilder.CreateBox("podProto", { width: 1.4, height: 2.3, depth: 1.7 }, S);
        podProto.material = M.matDark; podProto.isPickable = false; podProto.position.y = -900;
        const glowProto = MeshBuilder.CreatePlane("podGlowProto", { width: 1.15, height: 1.8 }, S);
        glowProto.material = M.holoBasic("mPodGlow", new Color3(1.6, 1.1, 0.5), 0.9);
        glowProto.isPickable = false; glowProto.position.y = -900;
        let n = 0;
        for (const sx of [-1, 1]) {
          for (const yT of [-0.85, 1.65]) {
            for (const zP of [-9, -3, 3, 9]) {
              const pod = podProto.createInstance("pod" + n);
              pod.position.copyFrom(L(new Vector3(sx * 7.6, yT, zP)));
              const glow = glowProto.createInstance("podGlow" + n);
              glow.position.copyFrom(L(new Vector3(sx * 6.85, yT, zP)));
              glow.rotation.y = az - sx * Math.PI / 2;
              n++;
            }
          }
          this._colL(az, center, new Vector3(sx * 7.9, 0.3, 0), new Vector3(1.6, 5.2, 23));
        }
        for (const zT of [-4, 4]) {
          this._box("habTable", 2.2, 0.08, 1.0, M.matDark, L(new Vector3(0, -1.55, zT)), this._qYaw(az));
          for (const sx of [-1, 1]) {
            this._box("habBench", 0.6, 0.45, 2.0, M.matDark, L(new Vector3(sx * 1.8, -1.78, zT)), this._qYaw(az));
          }
          this._colL(az, center, new Vector3(0, -1.5, zT), new Vector3(3.6, 1.0, 2.2));
        }
        // гидропонная полоса
        for (const sx of [-1, 1]) {
          const t = MeshBuilder.CreateCylinder("hydroTube", { diameter: 0.18, height: 20, tessellation: 8 }, S);
          t.position.copyFrom(L(new Vector3(sx * 4, 6.5, 0)));
          t.rotationQuaternion = this._qYaw(az).multiply(qAxis(Axis.X, Math.PI / 2));
          t.material = M.neon.green; t.isPickable = false;
        }
        break;
      }
      case 5: { // ТЕХНИЧЕСКИЙ ОТСЕК
        const housing = MeshBuilder.CreateCylinder("turbineHouse", { diameter: 4.6, height: 2.8, tessellation: 18, cap: Mesh.CAP_ALL }, S);
        housing.position.copyFrom(L(new Vector3(-4.5, 1.6, -6)));
        housing.rotationQuaternion = this._qYaw(az).multiply(qAxis(Axis.X, Math.PI / 2));
        this._m(housing, M.matStructure, false);
        this._colL(az, center, new Vector3(-4.5, 1.6, -6), new Vector3(4.8, 4.6, 3.6));
        const ringT = MeshBuilder.CreateTorus("turbineRing", { diameter: 3.6, thickness: 0.28, tessellation: 32 }, S);
        ringT.position.copyFrom(L(new Vector3(-4.5, 1.6, -4.45)));
        ringT.rotationQuaternion = this._qYaw(az).multiply(qAxis(Axis.X, Math.PI / 2));
        this._m(ringT, M.neon.orange, false);
        // вентилятор (вращается)
        const fanRoot = new TransformNode("fanRoot", S);
        fanRoot.position.copyFrom(L(new Vector3(-4.5, 1.6, -4.4)));
        fanRoot.rotation.y = az;
        const hubF = MeshBuilder.CreateCylinder("fanHub", { diameter: 0.6, height: 0.3, tessellation: 10 }, S);
        hubF.parent = fanRoot; hubF.rotation.x = Math.PI / 2;
        hubF.material = M.matStructure; hubF.isPickable = false;
        for (let b = 0; b < 6; b++) {
          const phi = b * Math.PI / 3;
          const blade = MeshBuilder.CreateBox("fanBlade" + b, { width: 0.22, height: 1.45, depth: 0.1 }, S);
          blade.parent = fanRoot;
          blade.position.set(0.95 * Math.sin(phi), 0.95 * Math.cos(phi), 0);
          blade.rotation.z = -phi;
          blade.material = M.matStructure; blade.isPickable = false;
        }
        this.fan = fanRoot;
        this.sparkAnchors.push({ pos: L(new Vector3(-4.5, 0.2, -4.2)) });
        // трубы (инстансы)
        const pipeProto = MeshBuilder.CreateCylinder("pipeProto", { diameter: 0.32, height: 1, tessellation: 8 }, S);
        pipeProto.material = M.matStructure; pipeProto.isPickable = false; pipeProto.position.y = -900;
        for (const [px, py] of [[8.6, 2.2], [8.6, 3.4], [-8.6, 2.2], [-8.6, 3.4], [0, 5.4]]) {
          const pipe = pipeProto.createInstance("pipe");
          pipe.position.copyFrom(L(new Vector3(px, py, 0)));
          pipe.rotationQuaternion = qFromUnitVectors(Axis.Y, dirOf(az));
          pipe.scaling.y = 26;
        }
        // охлаждающие резервуары
        for (const zT of [3, 5.5, 8]) {
          const tank = MeshBuilder.CreateCylinder("coolTank", { diameter: 1.6, height: 2.6, tessellation: 14 }, S);
          tank.position.copyFrom(L(new Vector3(-6.5, -0.7, zT)));
          this._m(tank, M.matStructure, false);
          const liq = MeshBuilder.CreateCylinder("coolLiquid", { diameter: 1.64, height: 1.7, tessellation: 14 }, S);
          liq.position.copyFrom(L(new Vector3(-6.5, -0.7, zT)));
          liq.material = M.holoBasic("mCool", new Color3(0.15, 1.0, 1.4), 0.5);
          liq.isPickable = false;
        }
        this._colL(az, center, new Vector3(-6.5, -0.3, 5.5), new Vector3(4.6, 3.2, 7.6));
        for (const [hx, hz] of [[-4.5, -2.6], [2.0, 6]]) {
          this._box("wsHazard", 5, 0.05, 0.7, this._matHazard(), L(new Vector3(hx, -1.96, hz)), this._qYaw(az));
        }
        break;
      }
    }
  }

  _crateProto() {
    if (!this._crate) {
      this._crate = MeshBuilder.CreateBox("crateProto", { width: 1.2, height: 1.2, depth: 1.2 }, this.scene);
      this._crate.material = this.M.matStructure;
      this._crate.isPickable = false;
      this._crate.position.y = -900;
    }
    return this._crate;
  }

  _matHazard() {
    if (!this._mh) {
      this._mh = this.M._pbr("mHazard", { tex: this.M.texHazard, metallic: 0.4, roughness: 0.65, albedo: new Color3(0.9, 0.85, 0.7) });
    }
    return this._mh;
  }

  /* ================= ТЕХНИЧЕСКОЕ КОЛЬЦО ================= */

  buildTechRing() {
    const M = this.M, S = this.scene;
    const R = 62;
    const CT = this._chordSeal(2.2, 0.22, Math.PI / 8); // хорда панелей (без щелей на стыках)
    for (let k = 0; k < 6; k++) {
      const az0 = MODULE_AZ[k];
      // сторона между модулем k и k+1: от az+10° до az+50°, две секции
      for (let sec = 0; sec < 2; sec++) {
        const mid = az0 + (20 + sec * 20) * D2R;
        const center = dirOf(mid).scale(R).add(new Vector3(0, 2, 0));
        // обшивка восьмигранная (r=2.2)
        for (let j = 0; j < 8; j++) {
          const th = j * Math.PI / 4;
          const roll = Math.PI / 2 - th;
          this._box("techP", 0.22, CT, 21.4, M.matDark,
            center.add(rotY(new Vector3(2.2 * Math.sin(th), 2.2 * Math.cos(th), 0), mid)), this._qYawRoll(mid, roll));
        }
        // пол
        this._box("techFloor", 2.0, 0.3, 21.5, M.matFloor, center.add(rotY(new Vector3(0, -2.15, 0), mid)), this._qYaw(mid));
        this._colliders.push({ pos: center.add(rotY(new Vector3(0, -2.15, 0), mid)), size: new Vector3(2.0, 0.3, 21.5), quat: this._qYaw(mid) });
        // стены и потолок (коллайдеры)
        for (const sx of [-1, 1]) {
          this._colliders.push({ pos: center.add(rotY(new Vector3(sx * 1.8, -0.5, 0), mid)), size: new Vector3(0.3, 3.0, 21.3), quat: this._qYaw(mid) });
          const wvis = MeshBuilder.CreateBox("techWallV", { width: 0.3, height: 3.0, depth: 21.3 }, S);
          wvis.position.copyFrom(center.add(rotY(new Vector3(sx * 1.55, -0.5, 0), mid)));
          wvis.rotation.y = mid;
          this._m(wvis, M.matPanel);
        }
        this._colliders.push({ pos: center.add(rotY(new Vector3(0, 2.2, 0), mid)), size: new Vector3(4.0, 0.3, 21.3), quat: this._qYaw(mid) });
        // трубы + амбер-полоса
        const pipeQ = qFromUnitVectors(Axis.Y, dirOf(mid));
        for (const [px, py] of [[-1.45, 2.5], [1.45, 2.5], [0, 3.1]]) {
          const pipe = MeshBuilder.CreateCylinder("techPipe", { diameter: 0.2, height: 20, tessellation: 8 }, S);
          pipe.position.copyFrom(center.add(rotY(new Vector3(px, py, 0), mid)));
          pipe.rotationQuaternion = pipeQ;
          this._m(pipe, M.matStructure, false);
        }
        this._strip("orange", center.add(rotY(new Vector3(-0.6, 3.45, -9.5), mid)), center.add(rotY(new Vector3(-0.6, 3.45, 9.5), mid)), 0.06);
        this._strip("red", center.add(rotY(new Vector3(0.9, 1.0, -9.5), mid)), center.add(rotY(new Vector3(0.9, 1.0, 9.5), mid)), 0.05);
      }
      // муфты на стыках секций и у стен модулей
      for (const cAz of [az0 + 30 * D2R, az0 + 10 * D2R, az0 + 50 * D2R]) {
        const collar = MeshBuilder.CreateCylinder("techCollar", { diameter: 5.0, height: 2.4, tessellation: 10, cap: Mesh.NO_CAP }, S);
        collar.position.copyFrom(dirOf(cAz).scale(R).add(new Vector3(0, 2, 0)));
        collar.rotationQuaternion = this._qYaw(cAz + Math.PI / 2).multiply(qAxis(Axis.X, Math.PI / 2));
        this._m(collar, M.matStructure, false);
      }
    }
  }

  /* ================= ВНЕШНЕЕ ВРАЩАЮЩЕЕСЯ КОЛЬЦО ================= */

  buildOuterRing() {
    const M = this.M, S = this.scene;
    const root = new TransformNode("rotRingRoot", S);
    root.position.y = -14;
    // основной тор
    const tor = MeshBuilder.CreateTorus("ringMain", { diameter: 180, thickness: 3.2, tessellation: 48 }, S);
    tor.parent = root; tor.material = M.matHull; tor.isPickable = false;
    const torIn = MeshBuilder.CreateTorus("ringInner", { diameter: 176, thickness: 1.2, tessellation: 48 }, S);
    torIn.parent = root; torIn.material = M.matDark; torIn.isPickable = false;
    // 8 жилых отсеков на кольце
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const pod = MeshBuilder.CreateCylinder("ringPod" + i, { diameter: 10, height: 14, tessellation: 14, cap: Mesh.CAP_ALL }, S);
      pod.parent = root;
      pod.position.set(90 * Math.sin(a), 0, 90 * Math.cos(a));
      pod.rotation.y = a + Math.PI / 2;
      pod.rotation.x = Math.PI / 2;
      pod.rotationQuaternion = this._qYaw(a + Math.PI / 2).multiply(qAxis(Axis.X, Math.PI / 2));
      pod.material = M.matPanel; pod.isPickable = false;
      // окна отсека
      for (const off of [-4, 0, 4]) {
        const win = MeshBuilder.CreateBox("podWin", { width: 0.15, height: 1.4, depth: 3.4 }, S);
        win.parent = root;
        const tang = new Vector3(Math.cos(a), 0, -Math.sin(a));
        win.position.set(95.06 * Math.sin(a), 1.2, 95.06 * Math.cos(a));
        win.position.addInPlace(tang.scale(off));
        win.rotation.y = a;
        win.material = M.neon.cyan; win.isPickable = false;
      }
    }
    // 6 спиц к хабу
    for (let i = 0; i < 6; i++) {
      const a = MODULE_AZ[i];
      const p0 = new Vector3(8 * Math.sin(a), 12, 8 * Math.cos(a));   // у нижней части хаба (root y=-14 → мир y=-2)
      const p1 = new Vector3(87 * Math.sin(a), 1.4, 87 * Math.cos(a)); // мир y≈-12.6
      const d = p1.subtract(p0);
      const len = d.length();
      const spoke = MeshBuilder.CreateCylinder("ringSpoke" + i, { diameter: 1.6, height: len, tessellation: 10, cap: Mesh.CAP_ALL }, S);
      spoke.parent = root;
      spoke.position.copyFrom(p0.add(p1).scale(0.5));
      spoke.rotationQuaternion = qFromUnitVectors(Axis.Y, d.normalize());
      spoke.material = M.matStructure; spoke.isPickable = false;
    }
    // маячки
    for (const a of [Math.PI / 6, Math.PI / 6 + Math.PI]) {
      const b = MeshBuilder.CreateSphere("ringBeacon", { diameter: 1.6, segments: 8 }, S);
      b.parent = root;
      b.position.set(90 * Math.sin(a), 2.4, 90 * Math.cos(a));
      b.material = this.pulseMats.red; b.isPickable = false;
    }
    this.rotRing = root;
  }

  /* ================= ГРИБЛИ (тонкие инстансы) ================= */

  buildGreebles() {
    const M = this.M;
    const proto = MeshBuilder.CreateBox("greebleProto", { width: 1, height: 1, depth: 1 }, this.scene);
    proto.material = M.matStructure;
    proto.isPickable = false;
    proto.position.y = -900;
    const mats = [];
    // на обшивке модулей
    for (let k = 0; k < 6; k++) {
      const az = MODULE_AZ[k];
      const center = moduleCenter(k);
      for (let i = 0; i < 14; i++) {
        const th = Math.random() * Math.PI * 2;
        const lx = 10.0 * Math.sin(th), ly = 10.0 * Math.cos(th), lz = (Math.random() - 0.5) * 24;
        const wp = center.add(rotY(new Vector3(lx, ly, lz), az));
        const q = this._qYawRoll(az + Math.random() * 0.2, Math.random() * Math.PI);
        const s = new Vector3(0.5 + Math.random() * 1.6, 0.3 + Math.random() * 1.2, 0.5 + Math.random() * 1.8);
        mats.push(Matrix.Compose(s, q, wp));
      }
    }
    // на внешней стене хаба (между дверями)
    for (let i = 0; i < 44; i++) {
      const a = Math.random() * Math.PI * 2;
      const mod60 = a % (Math.PI / 3);
      if (mod60 < 0.16 || mod60 > Math.PI / 3 - 0.16) continue;
      const wp = new Vector3(22.45 * Math.sin(a), 0.6 + Math.random() * 12.8, 22.45 * Math.cos(a));
      const q = this._qYawRoll(a, Math.random() * Math.PI);
      const s = new Vector3(0.5 + Math.random() * 1.4, 0.4 + Math.random() * 2.4, 0.3 + Math.random() * 0.9);
      mats.push(Matrix.Compose(s, q, wp));
    }
    proto.thinInstanceAdd(mats);
    proto.thinInstanceRefreshBoundingInfo(true);
    proto.addLODLevel(230, null);
    this.greebles = proto;
  }

  /* ================= ФИНАЛИЗАЦИЯ ================= */

  finalize() {
    // слияние статичных групп по материалам
    for (const [matName, list] of this._mergeGroups) {
      if (list.length > 1) {
        const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
        if (merged) {
          merged.name = "merged_" + matName;
          merged.freezeWorldMatrix();
          merged.isPickable = false;
        }
      } else if (list.length === 1) {
        list[0].freezeWorldMatrix();
      }
    }
    // тонкие инстансы
    for (const [proto, matrices] of this._thin) {
      proto.thinInstanceAdd(matrices);
      proto.thinInstanceRefreshBoundingInfo(true);
    }
    // одиночные статичные меши
    for (const m of this._statics) m.freezeWorldMatrix();
    // заморозка статичных PBR-материалов
    const M = this.M;
    const toFreeze = [M.matHull, M.matPanel, M.matDark, M.matFloor, M.matStructure, M.matGlass, M.matSolar,
      ...Object.values(M.neon)];
    if (this._mh) toFreeze.push(this._mh);
    for (const m of toFreeze) { try { m.freeze(); } catch (e) { /* noop */ } }
  }

  /** Установка коллайдеров: невидимые боксы + физические тела Havok (если доступна физика) */
  installColliders(scene, havokReady) {
    for (const c of this._colliders) {
      // геометрия сразу нужного размера (не scaling) — корректные пики и коллизии fallback-режима
      const m = MeshBuilder.CreateBox("collider", {
        width: Math.max(0.01, c.size.x),
        height: Math.max(0.01, c.size.y),
        depth: Math.max(0.01, c.size.z)
      }, scene);
      m.position.copyFrom(c.pos);
      m.rotationQuaternion = c.quat ? c.quat.clone() : Quaternion.Identity();
      m.isVisible = false;
      m.checkCollisions = true;
      m.isPickable = false;
      m.doNotSyncBoundingInfo = false;
      if (havokReady) {
        const shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), c.size, scene);
        const body = new PhysicsBody(m, PhysicsMotionType.POSITION, false, scene);
        body.shape = shape;
      }
    }
    this.colliderCount = this._colliders.length;
  }
}
