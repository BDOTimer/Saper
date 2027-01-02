// ============================================================
//  ОРУЖИЕ — всё инкапсулировано в классах.
//    Weapon        — базовый класс (кулдаун, общий для всех)
//    Firearm       — оружие игрока (ружьё/винтовка/автомат/пистолет):
//                    магазин, hitscan, залп дробин, отдача
//    Rifle         — псевдоним Firearm (совместимость)
//    Knife         — нож (конус удара), достаётся при пустом магазине
//    WeaponRig     — вьюмодели на камере для 5 слотов: sway, bob,
//                    отдача, помпа/затвор, анимации смены/удара
//    EnemyWeapon   — оружие врагов: дробовик (залп), автомат
//                    (очередь по 3), пистолет (одиночные)
// ============================================================

window.Weapon = class Weapon {
  constructor(spec) {
    this.spec = spec;
    this.cd = 0; // время до следующего выстрела
  }
  update(dt) { this.cd = Math.max(0, this.cd - dt); }
  get ready() { return this.cd <= 0; }

  // Случайное отклонение луча внутри конуса (гауссоподобное:
  // сумма двух равномерных). dir мутируется и нормализуется.
  static applyCone(dir, ang) {
    if (ang <= 0) return dir;
    const ux = Math.abs(dir.y) > 0.98 ? 1 : 0;
    const uy = 0, uz = Math.abs(dir.y) > 0.98 ? 0 : 1;
    // right = normalize(cross(dir, up))
    let rx = dir.y * uz - dir.z * uy;
    let ry = dir.z * ux - dir.x * uz;
    let rz = dir.x * uy - dir.y * ux;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    // up2 = cross(right, dir)
    const ux2 = ry * dir.z - rz * dir.y;
    const uy2 = rz * dir.x - rx * dir.z;
    const uz2 = rx * dir.y - ry * dir.x;
    const r1 = (Math.random() + Math.random() - 1) * ang;
    const r2 = (Math.random() + Math.random() - 1) * ang;
    dir.x += rx * r1 + ux2 * r2;
    dir.y += ry * r1 + uy2 * r2;
    dir.z += rz * r1 + uz2 * r2;
    return dir.normalize();
  }
  static randRange(a) { return a[0] + Math.random() * (a[1] - a[0]); }
};

// ------------------------------------------------------------
//  Огнестрел игрока: ограниченный магазин, hitscan с разбросом
//  (от бедра / при прицеливании), хитзоны, отдача.
//  kind: 'shotgun' (залп дробин) | 'rifle' | 'assault' | 'pistol'
// ------------------------------------------------------------
window.Firearm = class Firearm extends Weapon {
  constructor(spec) {
    super(spec);
    this.ammo = spec.ammo;
    this._base = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._end = new THREE.Vector3();
  }
  addAmmo(n) { this.ammo = Math.min(this.spec.ammoCap, this.ammo + n); }

  // ctx: {origin, dir, aiming, movePenalty, combat, player, rig, hud}
  tryFire(ctx) {
    if (this.cd > 0 || this.ammo <= 0) return false;
    const s = this.spec;
    this.cd = s.cooldown;
    this.ammo--;

    const pellets = s.pellets || 1;
    const spreadDeg = ctx.aiming ? s.spreadAimDeg : s.spreadHipDeg + ctx.movePenalty;
    const spread = (spreadDeg * Math.PI) / 180;
    const base = this._base.copy(ctx.dir);
    Weapon.applyCone(base, spread);

    // точка вылета и вспышка
    const muzzle = ctx.rig.muzzleWorld(new THREE.Vector3());
    ctx.combat.flash(muzzle, pellets > 1 ? 0.72 : (s.kind === 'pistol' ? 0.38 : 0.5));

    // помпа дробовика / затвор пистолета
    if (s.kind === 'shotgun' && ctx.rig.pump) ctx.rig.pump();
    if (s.kind === 'pistol' && ctx.rig.slideKick) ctx.rig.slideKick();

    const pelletAng = ((s.pelletSpreadDeg || 1.4) * Math.PI) / 180;
    const maxTracers = pellets > 1 ? 4 : 1;
    let anyHit = false, killed = false;
    for (let i = 0; i < pellets; i++) {
      const dir = this._dir.copy(base);
      if (pellets > 1) Weapon.applyCone(dir, pelletAng);
      const hit = ctx.combat.resolveShot(ctx.origin, dir, s.range, 'player');
      const end = hit ? hit.point : this._end.copy(ctx.origin).addScaledVector(dir, s.range);
      if (i < maxTracers) ctx.combat.tracer(muzzle, end);

      if (hit) {
        if (hit.kind === 'enemy') {
          const enemy = hit.enemy;
          const wasDead = enemy.dead;
          // винтовка (oneShot: true) — ваншот: любое попадание убивает врага
          // независимо от хитзоны; остальные оружия — урон × множитель зоны
          const dmg = s.oneShot ? Math.max(1, enemy.health + 1) : s.damage * hit.mul;
          enemy.takeDamage(dmg, hit.point, dir);
          anyHit = true;
          if (enemy.dead && !wasDead) killed = true;
        } else if (hit.kind === 'child') {
          // попадание в ребёнка — провал миссии (ChildMission.onShot)
          if (hit.child) hit.child.onShot(hit);
        } else {
          ctx.combat.impact(hit);
        }
      }
    }

    if (anyHit) {
      ctx.hud.hitmarker(killed);
      if (killed) window.AudioSys.kill();
      else window.AudioSys.hitTick();
    }

    ctx.player.addRecoil(s.recoil !== undefined ? s.recoil : 1);
    window.AudioSys.shot(s.sound || s.kind || 'rifle', 1);
    ctx.hud.setAmmo(this.ammo);
    return true;
  }
};

// совместимость с прежним именем класса
window.Rifle = window.Firearm;

// ------------------------------------------------------------
//  Нож: конусный удар ближнего боя. Бесконечный.
// ------------------------------------------------------------
window.Knife = class Knife extends Weapon {
  constructor(spec) {
    super(spec);
  }

  // ctx: {origin, dir, combat, player, rig, hud, enemies}
  tryFire(ctx) {
    if (this.cd > 0) return false;
    this.cd = this.spec.cooldown;
    window.AudioSys.knife();
    ctx.rig.swing();

    const origin = ctx.origin, dir = ctx.dir;
    const arcCos = Math.cos((this.spec.arcDeg * Math.PI) / 180);
    const r2max = (this.spec.range + 0.6) * (this.spec.range + 0.6);
    let best = null;
    const list = ctx.enemies.list;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead) continue;
      const ex = e.root.position.x - origin.x;
      const ey = e.root.position.y + 1.1 * e.scaleF - origin.y;
      const ez = e.root.position.z - origin.z;
      const d2 = ex * ex + ey * ey + ez * ez;
      if (d2 > r2max) continue;
      const dist = Math.sqrt(d2) || 0.001;
      const dot = (ex * dir.x + ey * dir.y + ez * dir.z) / dist;
      if (dot < arcCos) continue;
      if (!best || dist < best.dist) best = { e: e, dist: dist };
    }
    if (best) {
      const toE = new THREE.Vector3(
        best.e.root.position.x - origin.x,
        best.e.root.position.y + 1.1 * best.e.scaleF - origin.y,
        best.e.root.position.z - origin.z).normalize();
      const blocked = ctx.combat.raycastWorld(origin, toE, best.dist - 0.3);
      if (!blocked) {
        const point = new THREE.Vector3().copy(origin).addScaledVector(toE, best.dist);
        best.e.takeDamage(this.spec.damage, point, toE);
        ctx.hud.hitmarker(best.e.dead);
        window.AudioSys.knifeHit();
        if (best.e.dead) window.AudioSys.kill();
      }
    }
    // ребёнок из миссии: удар ножом в конусе — провал миссии
    const child = ctx.combat.childRef;
    if (child && child.canBeHit()) {
      child.knifeHit(origin, dir, this.spec.range, arcCos, ctx.combat);
    }
    return true;
  }
};

// ------------------------------------------------------------
//  WeaponRig — вьюмодели от первого лица. Процедурные мешы из
//  примитивов, привязаны к камере. Смена оружия — с анимацией
//  «приседания», у винтовки есть мушка и точка дула.
// ------------------------------------------------------------
const _handQ = new THREE.Quaternion();
const _handE = new THREE.Euler();

// Выпуклая оболочка облака точек [y,z] (монотонная цепочка)
function hull2D(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

window.WeaponRig = class WeaponRig {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.name = 'WeaponRig';
    camera.add(this.root);

    // Нож использует общие «эпичные» материалы оружия (GunMats: текстуры,
    // envMap, fresnel-ободок); без GunMats — прежние плоские.
    const GM = (window.GunMats && window.GunMats.get) ? window.GunMats.get() : null;
    this.mSteel = GM ? GM.bright : new THREE.MeshStandardMaterial({ color: 0xb9c0c5, roughness: 0.28, metalness: 0.68, side: THREE.DoubleSide });
    this.mDark = GM ? GM.polymer : new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide });

    this.rigs = {};
    const types = ['shotgun', 'rifle', 'assault', 'pistol'];
    for (let i = 0; i < types.length; i++) {
      const r = this._buildFirearm(types[i]);
      this.rigs[types[i]] = r;
      this.root.add(r.group);
    }
    this.shotgunG = this.rigs.shotgun.group;
    this.rifleG = this.rigs.rifle.group;
    this.assaultG = this.rigs.assault.group;
    this.pistolG = this.rigs.pistol.group;
    this.rifleMuzzle = this.rigs.rifle.muzzle;
    this.muzzles = {
      shotgun: this.rigs.shotgun.muzzle,
      rifle: this.rigs.rifle.muzzle,
      assault: this.rigs.assault.muzzle,
      pistol: this.rigs.pistol.muzzle
    };

    this.rifleHands = this.rigs.rifle.hand || null;
    this.handRigs = {
      shotgun: this.rigs.shotgun.hand || null,
      rifle: this.rifleHands,
      assault: this.rigs.assault.hand || null
    };
    this.knifeG = this._buildKnife();
    this.root.add(this.knifeG);

    this.mode = 'rifle';
    this._showMode(this.mode);
    this._initScope();

    // 2D-оболочки (y,z) геометрии вьюмоделей в системе координат камеры
    // (для проверки «вылета» вперёд при упоре в стену)
    this.hulls = {};
    for (const t in this.rigs) this.hulls[t] = this._collectHull(this.rigs[t].group);
    this.hulls.knife = this._collectHull(this.knifeG);

    // анти-клиппинг: насколько оружие поднято стволом вверх, отведено
    // назад от фронтальной стены и сдвинуто влево от боковой стены справа
    this.wallTilt = 0; this.wallPull = 0; this.wallShiftX = 0;
    this.wall = { clear: 99, lat: 99, tilt: 0, pull: 0, shiftX: 0, need: 0 };

    // анимационное состояние
    this.bobT = 0;
    this.swayX = 0; this.swayY = 0;
    this.swingT = 1;
    this.switchT = 1;
    this.aim01 = 0;

    // пружинная отдача вьюмодели
    this.recPos = 0; this.recPosVel = 0;
    this.recRot = 0; this.recRotVel = 0;
    this.recRoll = 0; this.recRollVel = 0;
    this.kick = 0;

    // помпа дробовика и затвор пистолета
    this.pumpT = 1; this.pumpOn = false;
    this.slideT = 0;

    // анимация рук винтовки: время, сжатие хвата, спусковой палец
    this.handT = 0; this.gripKick = 0; this.triggerT = 0;

    // позы для каждого ствола: от бедра / прицеливание
    this.POSES = {
      shotgun: {
        hip: { x: 0.235, y: -0.045, z: -0.54, ry: 0.20 },
        aim: { x: 0.0, y: -0.138, z: -0.38, ry: 0.0 }
      },
      rifle: {
        hip: { x: 0.235, y: -0.035, z: -0.55, ry: 0.2 },
        aim: { x: 0.0, y: -0.148, z: -0.35, ry: 0.0 }
      },
      assault: {
        hip: { x: 0.235, y: -0.035, z: -0.55, ry: 0.20 },
        aim: { x: 0.0, y: -0.118, z: -0.37, ry: 0.0 }
      },
      pistol: {
        hip: { x: 0.25, y: -0.225, z: -0.46, ry: 0.045 },
        aim: { x: 0.0, y: -0.118, z: -0.355, ry: 0.0 }
      }
    };
    this.RIFLE_HIP = this.POSES.rifle.hip;
    this.RIFLE_AIM = this.POSES.rifle.aim;
    this.KNIFE_BASE = { x: 0.31, y: -0.31, z: -0.44, ry: -0.2 };
  }

  // Выпуклая оболочка (y,z) всех вершин геометрии группы в координатах камеры
  // (на момент сборки камера в начале координат без поворота, группы — в 0)
  // + боковые габариты по X (для стен сбоку)
  _collectHull(group) {
    const cam = this.camera.position;
    const pts = [];
    let xMax = -Infinity, xMin = Infinity;
    const v = new THREE.Vector3();
    group.updateWorldMatrix(true, true);
    group.traverse((m) => {
      if (!m.isMesh || !m.geometry) return;
      const g = m.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox;
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
        v.applyMatrix4(m.matrixWorld);
        pts.push([v.y - cam.y, v.z - cam.z]);
        const lx = v.x - cam.x;
        if (lx > xMax) xMax = lx;
        if (lx < xMin) xMin = lx;
      }
    });
    return { pts: hull2D(pts), xMax: xMax, xMin: xMin };
  }

  // Максимальный «вылет» вперёд по горизонтали (вдоль взгляда по yaw) точек
  // оболочки при повороте группы на rx (вокруг X) и наклоне камеры pitch
  _hullReach(hull, rx, pitch, bz, by) {
    const ca = Math.cos(rx), sa = Math.sin(rx);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    let best = -Infinity;
    for (let i = 0; i < hull.length; i++) {
      const y = hull[i][0], z = hull[i][1];
      const y1 = by + y * ca - z * sa;
      const z1 = bz + y * sa + z * ca;
      const f = -(y1 * sp + z1 * cp);
      if (f > best) best = f;
    }
    return best;
  }

  // Оптика винтовки: задняя линза получает текстуру с увеличенным видом
  // (рендер отдельной узкоугольной камерой, см. renderScope).
  _initScope() {
    const lens = this.rigs.rifle.model.getObjectByName('ScopeLensRear');
    this.scopeLens = lens || null;
    this.scopeLensMat = lens ? lens.material : null;
    this.scopeOn = false;
    this.scopeRT = new THREE.WebGLRenderTarget(512, 512, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false
    });
    // линза в модели зеркальна по X — разворачиваем текстуру по горизонтали
    this.scopeRT.texture.repeat.set(-1, 1);
    this.scopeRT.texture.offset.set(1, 0);
    this.scopeMat = new THREE.MeshBasicMaterial({
      map: this.scopeRT.texture,
      color: 0xffffff,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false
    });
    const sf = (window.CFG && CFG.combat && CFG.combat.rifle && CFG.combat.rifle.scopeFov) || 4;
    this.scopeCam = new THREE.PerspectiveCamera(sf, 1, 0.1, 900);
    this.scopeCam.name = 'ScopeCam';
    this._scopePos = new THREE.Vector3();
    this._scopeQuat = new THREE.Quaternion();
  }

  // Увеличенный вид в оптический прицел: сцена рендерится в текстуру-линзу
  // узкоугольной камерой из той же точки, что и камера игрока, без вьюмодели.
  // Возвращает true, если проход в текстуру выполнен (тени в нём уже
  // обновлены, и основной проход кадра может их переиспользовать).
  renderScope(renderer, scene, active) {
    const lens = this.scopeLens;
    if (!lens) return false;
    const on = !!(active && this.scopeOn && this.mode === 'rifle');
    const mat = on ? this.scopeMat : this.scopeLensMat;
    if (lens.material !== mat) lens.material = mat;
    if (!on) return false;

    const cam = this.camera;
    cam.getWorldPosition(this._scopePos);
    cam.getWorldQuaternion(this._scopeQuat);
    this.scopeCam.position.copy(this._scopePos);
    this.scopeCam.quaternion.copy(this._scopeQuat);
    this.scopeCam.near = cam.near;
    this.scopeCam.far = cam.far;
    const spec = window.CFG && window.CFG.combat && window.CFG.combat.rifle;
    this.scopeCam.fov = (spec && spec.scopeFov) || 4;
    this.scopeCam.updateProjectionMatrix();
    this.scopeCam.updateMatrixWorld(true);

    // вьюмодель и руки не должны попадать в увеличенный вид
    const prevVis = this.root.visible;
    this.root.visible = false;
    renderer.setRenderTarget(this.scopeRT);
    renderer.render(scene, this.scopeCam);
    renderer.setRenderTarget(null);
    this.root.visible = prevVis;
    return true;
  }

  _box(w, h, d, mat, x, y, z, rx) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    return m;
  }

  _buildFirearm(type) {
    const g = new THREE.Group();
    g.name = 'Gun_' + type;
    const model = window.GunModels.playerWeapon(type);
    // разворачиваем стволом от камеры (-Z), сохраняя правую сторону
    model.rotation.y = Math.PI;
    model.scale.x = -1;
    model.traverse((o) => {
      if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; }
    });
    g.add(model);
    let muzzle = model.getObjectByName('Muzzle');
    if (!muzzle) {
      muzzle = new THREE.Object3D();
      muzzle.position.set(0, 0.02, -0.5);
      g.add(muzzle);
    }
    const r = {
      group: g,
      model: model,
      muzzle: muzzle,
      pump: model.getObjectByName('Pump') || null,
      slide: model.getObjectByName('Slide') || null,
      hand: null
    };
    if (type === 'rifle' || type === 'assault' || type === 'shotgun') r.hand = this._collectRifleHands(model);
    return r;
  }

  // Узлы сочленённых рук оружия (см. GunModels.buildHandsRig)
  _collectRifleHands(model) {
    const get = (n) => model.getObjectByName(n);
    const hand = {
      armR: get('ArmR'), handR: get('HandR'),
      armL: get('ArmL'), handL: get('HandL'),
      fingers: {}
    };
    const keys = ['R_Index', 'R_Middle', 'R_Ring', 'R_Pinky', 'R_Thumb', 'L_Index', 'L_Middle', 'L_Ring', 'L_Pinky', 'L_Thumb'];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      hand.fingers[k] = [get(k + '_1'), get(k + '_2'), get(k + '_3')];
    }
    return hand;
  }

  // поворот узла руки относительно его базовой ориентации (эйлеры в осях узла)
  _wrist(node, x, y, z) {
    if (!node) return;
    _handE.set(x, y, z);
    _handQ.setFromEuler(_handE);
    node.quaternion.copy(node.userData.baseQ).multiply(_handQ);
  }

  // сгибание пальца: a0..a2 — углы трёх суставов (плюс = сжать)
  _curlFinger(list, a0, a1, a2) {
    if (!list) return;
    for (let i = 0; i < 3; i++) {
      const node = list[i];
      if (!node) continue;
      const ang = (i === 0 ? a0 : i === 1 ? a1 : a2) * (node.userData.curlSign || 1);
      _handQ.setFromAxisAngle(node.userData.curlAxis, ang);
      node.quaternion.copy(node.userData.baseQ).multiply(_handQ);
    }
  }

  // Анимация рук оружия игрока: предплечья, кисти, пальцы, спусковой палец,
  // рывок помпы дробовика
  _updateRifleHands(dt, o) {
    this.handT += dt;
    this.gripKick = Math.max(0, this.gripKick - dt * 4.4);
    this.triggerT = Math.max(0, this.triggerT - dt * 6.2);
    const k = Math.min(1.5, this.gripKick);
    const pull = this.triggerT * this.triggerT;
    const t = this.handT;
    const air = o.aiming ? 0.55 : 1;
    const br = Math.sin(t * 1.35) * air;
    const br2 = Math.sin(t * 0.87 + 1.2) * air;
    const br3 = Math.sin(t * 1.9 + 0.4) * air;
    const idle = 0.5 + 0.5 * Math.sin(t * 1.25);

    // помпа дробовика: левая кисть тянет цевьё вместе с узлом Pump
    let pk = 0;
    if (this.pumpOn) {
      const pt = (this.pumpT - 0.1) / 0.34;
      if (pt > 0 && pt < 1) pk = Math.sin(pt * Math.PI);
    }

    this._driveHands(this.handRigs.rifle, k, pull, idle, br, br2, br3, 0);
    this._driveHands(this.handRigs.assault, k, pull, idle, br, br2, br3, 0);
    this._driveHands(this.handRigs.shotgun, k, pull, idle, br, br2, br3, pk);
  }

  // Позы рук конкретного ствола; pk — фаза рывка помпы (0..1)
  _driveHands(h, k, pull, idle, br, br2, br3, pk) {
    if (!h) return;

    // предплечья и кисти: «живой» дрейф + отдача + рывок помпы
    this._wrist(h.armR, 0.011 * k + 0.004 * br, 0, 0.009 * k + 0.005 * br2);
    this._wrist(h.handR, -0.042 * k + 0.010 * br, 0.022 * k + 0.008 * br2, 0.018 * k + 0.007 * br);
    this._wrist(h.armL, 0.010 * pk + 0.009 * k + 0.004 * br2, 0, 0.008 * k + 0.005 * br);
    this._wrist(h.handL, -0.030 * pk - 0.024 * k + 0.008 * br, 0.012 * br2, 0.014 * k + 0.006 * br3);

    const F = h.fingers;
    const gR = k * 1.15 + idle * 0.10;
    // правая кисть: три пальца сжимают рукоять
    this._curlFinger(F.R_Middle, 0.040 * gR, 0.085 * gR, 0.065 * gR);
    this._curlFinger(F.R_Ring, 0.042 * gR, 0.090 * gR, 0.068 * gR);
    this._curlFinger(F.R_Pinky, 0.046 * gR, 0.095 * gR, 0.072 * gR);
    this._curlFinger(F.R_Thumb, 0.022 + 0.030 * k + 0.010 * br, 0.030 + 0.060 * k, 0.025 + 0.050 * k);
    // спусковой палец: в покое чуть разогнут, на выстреле поджимается
    this._curlFinger(F.R_Index,
      -0.020 * (1 - pull) + 0.060 * pull + 0.003 * br3,
      -0.075 * (1 - pull) + 0.250 * pull + 0.006 * br3,
      -0.055 * (1 - pull) + 0.180 * pull);

    // левая кисть: пальцы обхватывают цевьё (помпу) и сжимают его на отдаче/рывке
    const gL = k * 1.15 + idle * 0.10 + pk * 0.55;
    this._curlFinger(F.L_Index, 0.040 * gL, 0.085 * gL, 0.065 * gL);
    this._curlFinger(F.L_Middle, 0.042 * gL, 0.090 * gL, 0.068 * gL);
    this._curlFinger(F.L_Ring, 0.044 * gL, 0.092 * gL, 0.070 * gL);
    this._curlFinger(F.L_Pinky, 0.048 * gL, 0.098 * gL, 0.074 * gL);
    this._curlFinger(F.L_Thumb, 0.020 * gL + 0.010 * br2, 0.030 * gL + 0.012 * br3, 0.025 * gL);
  }

  _buildKnife() {
    const g = new THREE.Group();
    g.add(this._box(0.032, 0.04, 0.15, this.mDark, 0, 0, 0.06));          // рукоять
    g.add(this._box(0.055, 0.014, 0.02, this.mSteel, 0, 0, -0.03));       // гарда
    const blade = this._box(0.014, 0.052, 0.30, this.mSteel, 0, 0.006, -0.19);
    g.add(blade);
    const tip = this._box(0.014, 0.032, 0.06, this.mSteel, 0, 0.016, -0.35);
    tip.rotation.x = 0.18;
    g.add(tip);
    return g;
  }

  _showMode(mode) {
    for (const t in this.rigs) this.rigs[t].group.visible = (t === mode);
    this.knifeG.visible = (mode === 'knife');
  }

  setMode(mode) {
    if (mode !== 'knife' && !this.rigs[mode]) mode = 'rifle';
    if (mode === this.mode) return;
    this.mode = mode;
    this.switchT = 0;
    this.aim01 = 0;
    this.pumpOn = false;
    this.pumpT = 1;
    this.slideT = 0;
    for (const t in this.rigs) {
      const r = this.rigs[t];
      if (r.pump) r.pump.position.z = 0;
      if (r.slide) r.slide.position.z = 0;
    }
    this._showMode(mode);
  }

  swing() { if (this.swingT >= 1) this.swingT = 0; }
  pump() { this.pumpOn = true; this.pumpT = 0; }
  slideKick() { this.slideT = 1; }
  kickAdd(k) {
    k = k === undefined ? 1 : k;
    this.recPosVel += 1.35 * k;
    this.recRotVel += 2.95 * k;
    this.recRollVel += (Math.random() - 0.5) * 1.5 * k;
    this.kick = Math.min(1.6, this.kick + k);
    // руки винтовки: сжатие хвата и рывок спускового пальца
    this.gripKick = Math.min(1.7, this.gripKick + k * 1.15);
    this.triggerT = 1;
  }

  muzzleWorld(out) {
    const m = this.muzzles[this.mode] || this.rifleMuzzle;
    return m.getWorldPosition(out);
  }

  // Цель анти-клиппинга: по дистанции до стены впереди (o.clear) наклоняем
  // ствол вверх (в мировых осях, чтобы не упирался при взгляде вниз) и
  // отводим оружие назад по горизонтали — ни одна точка модели не выходит
  // за плоскость стены.
  _wallTargets(o) {
    const cl = o.clear;
    const clearF = (typeof cl === 'number') ? cl : (cl && cl.fwd !== undefined ? cl.fwd : 99);
    const clearL = (cl && cl.lat !== undefined) ? cl.lat : 99;
    const pitch = this.camera.rotation.x;
    const hull = this.hulls[this.mode] || this.hulls.rifle;
    let baseRx, baseBz, baseBy, baseBx, baseRy, extra = 0;
    if (this.mode === 'knife') {
      const s = Math.sin(Math.min(1, this.swingT) * Math.PI);
      const KB = this.KNIFE_BASE;
      baseRx = -0.25 + this.kick * 0.05;
      baseBz = KB.z - s * 0.26 + this.kick * 0.04;
      baseBy = KB.y;
      baseBx = KB.x;
      baseRy = KB.ry;
      extra = s * 0.26;
    } else {
      const pose = this.POSES[this.mode] || this.POSES.rifle;
      const B = pose.hip, A = pose.aim, t = this.aim01;
      baseRx = (B.rx || 0) * (1 - t) + (A.rx || 0) * t;
      baseBz = B.z + (A.z - B.z) * t;
      baseBy = B.y + (A.y - B.y) * t;
      baseBx = B.x + (A.x - B.x) * t;
      baseRy = (B.ry || 0) * (1 - t) + (A.ry || 0) * t;
    }
    // фронтальная стена: наклон ствола вверх + отвод назад
    const hmax = Math.max(0.12, clearF - 0.09);
    const h0 = this._hullReach(hull.pts, baseRx, pitch, baseBz, baseBy) + extra;
    let tilt = 0, pull = 0;
    if (h0 > hmax) {
      // поднимаем ствол к ~76° вверх в мировых осях (не выше предела)
      tilt = Math.max(0, Math.min(1.45, 1.32 - (pitch + baseRx)));
      const h1 = this._hullReach(hull.pts, baseRx + tilt, pitch, baseBz, baseBy) + extra;
      pull = Math.max(0, h1 - hmax);
    }
    // боковая стена справа: сдвиг оружия влево (учитываем поворот ry,
    // из-за которого вбок уходит и часть продольного вылета)
    let shiftX = 0;
    if (clearL < 50) {
      let zAbs = 0;
      for (let i = 0; i < hull.pts.length; i++) {
        const az = Math.abs(hull.pts[i][1]);
        if (az > zAbs) zAbs = az;
      }
      const latMax = baseBx + hull.xMax * Math.abs(Math.cos(baseRy)) + zAbs * Math.abs(Math.sin(baseRy));
      const latAllow = clearL - 0.09;
      if (latMax > latAllow) shiftX = -Math.max(0, Math.min(latMax - latAllow, baseBx + 0.25));
    }
    return { clear: clearF, lat: clearL, tilt: tilt, pull: pull, shiftX: shiftX, need: Math.max(0, h0 - hmax) };
  }

  // o: {move01, aiming, mdx, mdy, clear}
  update(dt, o) {
    const k = 1 - Math.exp(-10 * dt);

    // анти-клиппинг у стен: плавно к целевой позе
    const wt = this._wallTargets(o);
    const wk = 1 - Math.exp(-14 * dt);
    this.wallTilt += (wt.tilt - this.wallTilt) * wk;
    this.wallPull += (wt.pull - this.wallPull) * wk;
    this.wallShiftX += (wt.shiftX - this.wallShiftX) * wk;
    this.wall.clear = wt.clear;
    this.wall.lat = wt.lat;
    this.wall.tilt = this.wallTilt;
    this.wall.pull = this.wallPull;
    this.wall.shiftX = this.wallShiftX;
    this.wall.need = wt.need;
    const camPitch = this.camera.rotation.x;
    const pullY = this.wallPull * Math.sin(camPitch);
    const pullZ = this.wallPull * Math.cos(camPitch);

    // инерция мыши (sway)
    this.swayX += (Math.max(-0.06, Math.min(0.06, -o.mdx * 0.0016)) - this.swayX) * k;
    this.swayY += (Math.max(-0.05, Math.min(0.05, o.mdy * 0.0013)) - this.swayY) * k;

    // шаг / дыхание
    this.bobT += dt * (4 + 9 * o.move01);
    const bobX = Math.cos(this.bobT) * 0.009 * o.move01;
    const bobY = Math.sin(this.bobT * 2) * 0.011 * o.move01 + Math.sin(this.bobT * 0.6) * 0.0035;

    // пружинная отдача: назад + подброс ствола + крен
    const sub = 4, h = dt / sub;
    for (let i = 0; i < sub; i++) {
      this.recPosVel += (-230 * this.recPos - 20 * this.recPosVel) * h;
      this.recPos += this.recPosVel * h;
      this.recRotVel += (-190 * this.recRot - 17 * this.recRotVel) * h;
      this.recRot += this.recRotVel * h;
      this.recRollVel += (-170 * this.recRoll - 16 * this.recRollVel) * h;
      this.recRoll += this.recRollVel * h;
    }
    if (Math.abs(this.recPos) < 1e-5 && Math.abs(this.recPosVel) < 1e-4) { this.recPos = 0; this.recPosVel = 0; }
    if (Math.abs(this.recRot) < 1e-5 && Math.abs(this.recRotVel) < 1e-4) { this.recRot = 0; this.recRotVel = 0; }
    if (Math.abs(this.recRoll) < 1e-5 && Math.abs(this.recRollVel) < 1e-4) { this.recRoll = 0; this.recRollVel = 0; }
    this.kick = Math.max(0, this.kick - dt * 6.5);

    // прицеливание
    this.aim01 += ((o.aiming ? 1 : 0) - this.aim01) * (1 - Math.exp(-12 * dt));

    // оптика винтовки: увеличенный вид в линзе, когда прицел уже поднят
    const aimFovR = (window.CFG && window.CFG.combat && window.CFG.combat.rifle && window.CFG.combat.rifle.aimFov) || 44;
    this.scopeOn = (this.mode === 'rifle' && !!o.aiming && this.aim01 > 0.9 && Math.abs(this.camera.fov - aimFovR) < 6 &&
      this.wallTilt < 0.12 && this.wallPull < 0.04);

    // смена оружия — «приседание»
    if (this.switchT < 1) this.switchT = Math.min(1, this.switchT + dt / 0.22);
    const dip = Math.sin(Math.min(1, this.switchT) * Math.PI) * 0.3;

    // огнестрел: поза + отдача
    if (this.mode !== 'knife') {
      const r = this.rigs[this.mode] || this.rigs.rifle;
      const pose = this.POSES[this.mode] || this.POSES.rifle;
      const B = pose.hip, A = pose.aim, t = this.aim01;
      const rk = 1 - 0.35 * t;
      r.group.position.set(
        B.x + (A.x - B.x) * t + bobX * (1 - t * 0.8) + this.swayX + this.recRoll * 0.018 + this.wallShiftX,
        B.y + (A.y - B.y) * t + bobY * (1 - t * 0.8) + this.swayY - dip + this.recRot * 0.012 + pullY,
        B.z + (A.z - B.z) * t + this.recPos * rk + pullZ);
      r.group.rotation.set(
        (B.rx || 0) * (1 - t) + (A.rx || 0) * t + this.recRot * rk + this.swayY * 0.9 + Math.sin(this.bobT * 2) * 0.006 * o.move01 + this.wallTilt,
        (B.ry || 0) * (1 - t) + (A.ry || 0) * t,
        (B.rz || 0) * (1 - t) + (A.rz || 0) * t + this.swayX * 1.4 + this.recRoll * rk * 0.6);

      // помпа дробовика
      if (r.pump && this.pumpOn) {
        this.pumpT += dt;
        let off = 0;
        if (this.pumpT > 0.1 && this.pumpT < 0.44) {
          off = Math.sin(((this.pumpT - 0.1) / 0.34) * Math.PI);
        }
        r.pump.position.z = -0.085 * off;
        if (this.pumpT >= 0.44) { this.pumpOn = false; r.pump.position.z = 0; }
      }
      // затвор пистолета
      if (r.slide && this.slideT > 0) {
        this.slideT = Math.max(0, this.slideT - dt * 10);
        let tr = this.slideT > 0.5 ? (1 - this.slideT) * 2 : this.slideT * 2;
        tr = Math.max(0, Math.min(1, tr));
        r.slide.position.z = -0.04 * tr;
        if (this.slideT === 0) r.slide.position.z = 0;
      }
    }

    // нож: замах при ударе
    if (this.swingT < 1) this.swingT = Math.min(1, this.swingT + dt / 0.26);
    const s = Math.sin(Math.min(1, this.swingT) * Math.PI);
    const KB = this.KNIFE_BASE;
    this.knifeG.position.set(
      KB.x + bobX + this.swayX - s * 0.16 + this.wallShiftX,
      KB.y + bobY + this.swayY - dip + s * 0.05 + pullY,
      KB.z - s * 0.26 + this.kick * 0.04 + pullZ);
    this.knifeG.rotation.set(-0.25 - s * 1.15 + this.kick * 0.05 + this.wallTilt, KB.ry + s * 0.4, s * 0.55);

    // сочленённые руки винтовки
    this._updateRifleHands(dt, o);
  }
};

// ------------------------------------------------------------
//  EnemyWeapon — оружие врагов. Стрельба по игроку с разбросом,
//  который растёт с дистанцией и движением игрока.
//  shotgun: залп из N дробин (попадание любой = одно событие урона)
//  rifle:   очередь из 3 выстрелов
//  pistol:  одиночные выстрелы
// ------------------------------------------------------------
window.EnemyWeapon = class EnemyWeapon {
  constructor(type, spec, enemy) {
    this.type = type;
    // «Автоматчик» (тип rifle, очередь по 3) стреляет звуком автомата игрока.
    this.sound = type === 'rifle' ? 'assault' : type;
    this.spec = spec;
    this.enemy = enemy;
    this.cd = 0;
    this.burstLeft = 0;
    this._mz = new THREE.Vector3();
    this._tg = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._end = new THREE.Vector3();
  }
  update(dt) { this.cd = Math.max(0, this.cd - dt); }

  // Возвращает true, если выстрел(ы) произошли
  tryFire(ctx) {
    if (this.cd > 0) return false;
    if (this.type === 'shotgun') {
      this._volley(ctx, this.spec.pellets);
      this.cd = Weapon.randRange(this.spec.cooldown);
    } else if (this.type === 'pistol') {
      this._singleShot(ctx);
      this.cd = Weapon.randRange(this.spec.cooldown);
    } else { // автомат — очередь
      if (this.burstLeft <= 0) this.burstLeft = this.spec.burst;
      this._singleShot(ctx);
      this.burstLeft--;
      this.cd = this.burstLeft > 0 ? this.spec.burstInterval : Weapon.randRange(this.spec.cooldown);
    }
    return true;
  }

  _gain(ctx, muzzle) {
    const cam = ctx.player.camera.position;
    const d = cam.distanceTo(muzzle);
    return Math.max(0.12, Math.min(1, 1 - d / 150));
  }

  // Направление на игрока с учётом разброса; возвращает позицию дула
  _aim(ctx, spreadDeg, out) {
    const enemy = this.enemy;
    const muzzle = enemy.getMuzzle(this._mz);
    this._tg.set(ctx.player.pos.x, ctx.player.pos.y + 1.3, ctx.player.pos.z);
    out.subVectors(this._tg, muzzle).normalize();
    const dist = muzzle.distanceTo(this._tg);
    const v = ctx.player.vel;
    const movePen = v ? Math.min(1.7, Math.hypot(v.x, v.z) * 0.15) : 0;
    const err = (spreadDeg * Math.PI / 180) * (1 + movePen) * (0.55 + dist / (this.spec.range * 1.5));
    Weapon.applyCone(out, err);
    return muzzle;
  }

  _finishShot(ctx, muzzle, hit, maxRange) {
    const end = hit ? hit.point : this._end.copy(muzzle).addScaledVector(this._dir, maxRange);
    ctx.combat.tracer(muzzle, end);
    if (hit && hit.kind !== 'player') ctx.combat.impact(hit);
    if (hit && hit.kind === 'player') {
      ctx.player.takeDamage(window.CFG.combat.playerDamagePercent * window.Difficulty.level().damageMul, muzzle);
    }
    return hit;
  }

  _kick() {
    const p = this.spec.recoil !== undefined ? this.spec.recoil : 0.65;
    if (this.enemy.onWeaponFired) this.enemy.onWeaponFired(p);
  }

  _singleShot(ctx) {
    const muzzle = this._aim(ctx, this.spec.spreadDeg, this._dir);
    ctx.combat.flash(muzzle, 0.45);
    window.AudioSys.enemyShot(this.sound, this._gain(ctx, muzzle));
    this._kick();
    const hit = ctx.combat.resolveShot(muzzle, this._dir, this.spec.range, this.enemy);
    this._finishShot(ctx, muzzle, hit, this.spec.range);
  }

  _volley(ctx, pellets) {
    const muzzle = this._aim(ctx, this.spec.spreadDeg, this._dir);
    const base = new THREE.Vector3().copy(this._dir);
    ctx.combat.flash(muzzle, 0.6);
    window.AudioSys.enemyShot('shotgun', this._gain(ctx, muzzle));
    this._kick();
    let playerHit = false, fx = 0;
    for (let i = 0; i < pellets; i++) {
      // каждая дробина — свой малый конус вокруг общего направления
      const dir = new THREE.Vector3().copy(base);
      Weapon.applyCone(dir, 0.013);
      const hit = ctx.combat.resolveShot(muzzle, dir, this.spec.range, this.enemy);
      if (hit && hit.kind === 'player') playerHit = true;
      else if (hit && fx < 3) { ctx.combat.impact(hit); fx++; }
      const end = hit ? hit.point : this._end.copy(muzzle).addScaledVector(dir, this.spec.range);
      if (i < 4) ctx.combat.tracer(muzzle, end.clone());
    }
    if (playerHit) ctx.player.takeDamage(window.CFG.combat.playerDamagePercent * window.Difficulty.level().damageMul, muzzle);
  }
};
