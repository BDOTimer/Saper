// ===== Окружение: кухонный стол, посуда-препятствия, разрушаемый декор =====
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { rand, randInt, mulberry32, dist2, clamp, canvasTexture } from '../utils.js';

// ---- общие материалы (создаются один раз) ----
const M = {
  cloth: null, wood: null, woodDark: null,
  ceramicWhite: null, ceramicRed: null, ceramicTeal: null,
  steel: null, metal: null, coffee: null, paper: null,
};

function initMaterials() {
  if (M.cloth) return;
  M.cloth = new THREE.MeshStandardMaterial({
    map: canvasTexture(256, 256, (ctx) => {
      // Клетчатая скатерть
      ctx.fillStyle = '#f2e4cf'; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = 'rgba(199, 74, 58, 0.4)';
      for (let i = 0; i < 256; i += 32) { ctx.fillRect(i, 0, 16, 256); ctx.fillRect(0, i, 256, 16); }
      // Лёгкая текстура ткани
      ctx.fillStyle = 'rgba(120,90,60,0.05)';
      for (let i = 0; i < 900; i++) ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }, 9, 7),
    roughness: 0.95, metalness: 0,
  });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x9a6b42, roughness: 0.8 });
  M.woodDark = new THREE.MeshStandardMaterial({ color: 0x6e4a2c, roughness: 0.85 });
  M.ceramicWhite = new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.35 });
  M.ceramicRed = new THREE.MeshStandardMaterial({ color: 0xd65a4a, roughness: 0.4 });
  M.ceramicTeal = new THREE.MeshStandardMaterial({ color: 0x3a8f8a, roughness: 0.4 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0xb9bdc4, roughness: 0.35, metalness: 0.75 });
  M.metal = new THREE.MeshStandardMaterial({ color: 0xd7dade, roughness: 0.25, metalness: 0.9 });
  M.coffee = new THREE.MeshStandardMaterial({ color: 0x3d2416, roughness: 0.2 });
  M.paper = new THREE.MeshStandardMaterial({ color: 0xfaf6ec, roughness: 0.9 });
}

export class Environment {
  constructor(scene) {
    initMaterials();
    this.scene = scene;
    this.obstacles = [];      // все препятствия: {kind,x,z,r|aabb,height,solid,destructible,hp,...}
    this.spawnPoints = [];    // точки появления врагов
    this.rng = mulberry32(20260601);
    this.edgeStrips = [];

    this.buildTable();
    this.buildBackdrop();
    this.buildSpawnPoints();
    this.buildProps();
  }

  // ---------- стол и границы ----------
  buildTable() {
    const W = CONFIG.arena.w, D = CONFIG.arena.d;
    // Скатерть
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(W + 26, D + 22), M.cloth);
    cloth.rotation.x = -Math.PI / 2;
    cloth.receiveShadow = true;
    this.scene.add(cloth);

    // Деревянные бортики по периметру (непробиваемые стены арены)
    const wallMat = M.wood;
    const mk = (w, d, x, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5, d), wallMat);
      m.position.set(x, 0.75, z);
      m.castShadow = true; m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };
    mk(W + 5, 2, 0, -D / 2 - 1.0);
    mk(W + 5, 2, 0, D / 2 + 1.0);
    mk(2, D + 2, -W / 2 - 1.0, 0);
    mk(2, D + 2, W / 2 + 1.0, 0);

    // Светящиеся предупреждающие полосы у края (пульсируют при приближении игрока)
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xff6a3d, transparent: true, opacity: 0.12 });
    const strip = (w, d, x, z) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), stripMat.clone());
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.04, z);
      this.scene.add(m);
      this.edgeStrips.push(m);
    };
    strip(W - 2, 1.6, 0, -D / 2 + 0.8);
    strip(W - 2, 1.6, 0, D / 2 - 0.8);
    strip(1.6, D - 2, -W / 2 + 0.8, 0);
    strip(1.6, D - 2, W / 2 - 0.8, 0);

    // AABB-стены для коллизий
    const halfW = W / 2 + 1.4, halfD = D / 2 + 1.4;
    const walls = [
      { x: 0, z: -D / 2 - 1.0, hx: halfW, hz: 1.0 },
      { x: 0, z: D / 2 + 1.0, hx: halfW, hz: 1.0 },
      { x: -W / 2 - 1.0, z: 0, hx: 1.0, hz: halfD },
      { x: W / 2 + 1.0, z: 0, hx: 1.0, hz: halfD },
    ];
    for (const w of walls) {
      this.obstacles.push({ kind: 'wall', x: w.x, z: w.z, aabb: { hx: w.hx, hz: w.hz }, height: 1.6, solid: true, destructible: false, destroyed: false });
    }
  }

  // ---------- фон кухни (за столом) ----------
  buildBackdrop() {
    // Пол кухни далеко внизу
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ color: 0x8a5a38, roughness: 0.9 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -7.5;
    this.scene.add(floor);

    // Стена с окном
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe8d9b8, roughness: 0.9 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(160, 46, 3), wallMat);
    wall.position.set(0, 15.5, -84);
    this.scene.add(wall);

    // Окно: рама + светящееся «небо»
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xfaf3e3, roughness: 0.6 });
    const paneMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf });
    const mkFrame = (w, h, x, y) => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1.5), frameMat);
      f.position.set(x, y, -82.2);
      this.scene.add(f);
    };
    mkFrame(42, 3, 0, 12); mkFrame(42, 3, 0, 38);       // низ и верх рамы
    mkFrame(3, 29, -19.5, 25); mkFrame(3, 29, 19.5, 25); // боковины
    mkFrame(2.5, 29, 0, 25);                             // средняя перекладина
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(40, 26), paneMat);
    pane.position.set(0, 25, -82.6);
    this.scene.add(pane);
    // Шторы
    const curtMat = new THREE.MeshStandardMaterial({ color: 0xd9a25f, roughness: 0.95 });
    const curt = (x) => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(8, 32, 2.5), curtMat);
      c.position.set(x, 25, -80.5);
      this.scene.add(c);
    };
    curt(-25); curt(25);

    // Шкафы вдоль стены
    const cabMat = new THREE.MeshStandardMaterial({ color: 0x7fa06a, roughness: 0.7 });
    const cab = (x, w) => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(w, 22, 12), cabMat);
      c.position.set(x, -1, -74);
      c.castShadow = false;
      this.scene.add(c);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 1.2, 13), M.wood);
      top.position.set(x, 10.4, -74);
      this.scene.add(top);
    };
    cab(-45, 30); cab(45, 30);

    // Подвесная лампа над столом
    const lamp = new THREE.Group();
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 16), M.woodDark);
    cord.position.y = 8;
    lamp.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(5.5, 5, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xe86a4a, roughness: 0.6, side: THREE.DoubleSide }));
    shade.position.y = -0.5;
    lamp.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff0c0 }));
    bulb.position.y = -1.6;
    lamp.add(bulb);
    const lampLight = new THREE.PointLight(0xffd9a0, 26, 90, 2);
    lampLight.position.y = -3;
    lamp.add(lampLight);
    lamp.position.set(0, 22, 0);
    this.scene.add(lamp);
  }

  buildSpawnPoints() {
    const W = CONFIG.arena.w, D = CONFIG.arena.d;
    const px = W / 2 - 7, pz = D / 2 - 7;
    this.spawnPoints = [
      { x: -px, z: -pz }, { x: px, z: -pz }, { x: -px, z: pz }, { x: px, z: pz },
      { x: -px, z: 0 }, { x: px, z: 0 }, { x: 0, z: -pz }, { x: 0, z: pz },
    ];
  }

  // ---------- посуда и декор ----------
  buildProps() {
    const rng = this.rng;

    // -- крупные «укрытия» (расставлены вручную) --
    this.addMug(-28, -18, 2.4, M.ceramicRed);
    this.addMug(24, 19, 2.2, M.ceramicTeal);
    this.addTeapot(32, -20);
    this.addPot(-32, 15);
    this.addCerealBox(9, -27);
    this.addBowl(2, 24);
    this.addSalt(14, 5, true);
    this.addSalt(16.6, 7.2, false);
    this.addBook(-19, -27);
    this.addCerealBox(-15, 22);

    // -- разбросанные мелочи (процедурно) --
    const playerStart = { x: 0, z: 8 };
    const tryPlace = (minDist, fn) => {
      for (let i = 0; i < 40; i++) {
        const x = rand(-CONFIG.arena.w / 2 + 5, CONFIG.arena.w / 2 - 5);
        const z = rand(-CONFIG.arena.d / 2 + 5, CONFIG.arena.d / 2 - 5);
        if (dist2(x, z, playerStart.x, playerStart.z) < 9) continue;
        let ok = true;
        for (const o of this.obstacles) {
          const r = o.r || Math.max(o.aabb ? o.aabb.hx : 0, o.aabb ? o.aabb.hz : 0);
          if (dist2(x, z, o.x, o.z) < r + minDist) { ok = false; break; }
        }
        if (ok) for (const p of this.spawnPoints) if (dist2(x, z, p.x, p.z) < 6) { ok = false; break; }
        if (ok) { fn(x, z); return; }
      }
    };

    // Чашки (можно разбить, являются укрытием)
    for (let i = 0; i < 6; i++) tryPlace(2.5, (x, z) => this.addCup(x, z, rng() < 0.5 ? M.ceramicWhite : M.ceramicRed));
    // Тарелки (плоские, можно переехать)
    for (let i = 0; i < 5; i++) tryPlace(1.5, (x, z) => this.addPlate(x, z));
    // Салфетки и приборы
    for (let i = 0; i < 4; i++) tryPlace(1.2, (x, z) => this.addNapkin(x, z, rng() * Math.PI));
    for (let i = 0; i < 5; i++) tryPlace(1.0, (x, z) => this.addCutlery(x, z, rng()));
    // Кубики сахара и крошки
    for (let i = 0; i < 8; i++) tryPlace(0.8, (x, z) => this.addSugarCube(x, z));
    for (let i = 0; i < 22; i++) tryPlace(0.5, (x, z) => this.addCrumb(x, z));
    // Лужицы чая (декали)
    for (let i = 0; i < 3; i++) tryPlace(2, (x, z) => this.addPuddle(x, z, 2 + rng() * 2.2));
  }

  _reg(prop, mesh) {
    prop.destroyed = false;
    prop.mesh = mesh;
    this.obstacles.push(prop);
    this.scene.add(mesh);
    return prop;
  }

  addMug(x, z, r, mat) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.92, 4.2, 24), mat);
    body.position.y = 2.1; body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(r * 0.82, 20), M.coffee);
    coffee.rotation.x = -Math.PI / 2;
    coffee.position.y = 4.22;
    g.add(coffee);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, 0.34, 10, 20), mat);
    handle.position.set(r * 0.98, 2.1, 0);
    handle.rotation.y = Math.PI / 2;
    handle.castShadow = true;
    g.add(handle);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'mug', x, z, r, height: 4.4, solid: true, destructible: false, hp: 9999 }, g);
  }

  addTeapot(x, z) {
    const g = new THREE.Group();
    const mat = M.ceramicWhite;
    const body = new THREE.Mesh(new THREE.SphereGeometry(3.0, 20, 16), mat);
    body.scale.y = 0.85; body.position.y = 2.4; body.castShadow = true;
    g.add(body);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 3.4, 12), mat);
    spout.position.set(3.1, 3.0, 0);
    spout.rotation.z = -0.9;
    spout.castShadow = true;
    g.add(spout);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.4, 10, 20), mat);
    handle.position.set(-3.0, 2.8, 0);
    handle.rotation.y = Math.PI / 2;
    g.add(handle);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 0.7, 16), mat);
    lid.position.y = 4.9;
    g.add(lid);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), mat);
    knob.position.y = 5.5;
    g.add(knob);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'teapot', x, z, r: 3.1, height: 5.8, solid: true, destructible: false, hp: 9999 }, g);
  }

  addPot(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 2.8, 4.4, 24), M.steel);
    body.position.y = 2.2; body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(3.12, 3.12, 0.7, 24),
      new THREE.MeshStandardMaterial({ color: 0xd65a4a, roughness: 0.5 }));
    band.position.y = 3.5;
    g.add(band);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.85, 0.5, 24), M.steel);
    lid.position.y = 4.65;
    g.add(lid);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 10), M.woodDark);
    knob.position.y = 5.2;
    g.add(knob);
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.22, 8, 16, Math.PI), M.steel);
      h.position.set(0, 3.4, s * 3.15);
      h.rotation.x = Math.PI / 2;
      g.add(h);
    }
    g.position.set(x, 0, z);
    return this._reg({ kind: 'pot', x, z, r: 3.2, height: 5.4, solid: true, destructible: false, hp: 9999 }, g);
  }

  addCerealBox(x, z) {
    const g = new THREE.Group();
    const colors = [0xf2b23e, 0xd65a4a, 0x3a8f8a];
    const c = colors[randInt(0, 2)];
    const mat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(4.4, 6.2, 1.5), mat);
    box.position.y = 3.1;
    box.castShadow = true; box.receiveShadow = true;
    g.add(box);
    const label = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.6, 0.12), M.paper);
    label.position.set(0, 3.4, 0.79);
    g.add(label);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'box', x, z, aabb: { hx: 2.3, hz: 0.9 }, height: 6.3, solid: true, destructible: true, hp: 80, maxHp: 80, flatten: true }, g);
  }

  addBowl(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.5, 2.2, 20), M.ceramicTeal);
    body.position.y = 1.1; body.castShadow = true;
    g.add(body);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(2.2, 20), M.ceramicWhite);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 2.05;
    g.add(inner);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'bowl', x, z, r: 2.6, height: 2.3, solid: true, destructible: true, hp: 55, maxHp: 55, flatten: true }, g);
  }

  addSalt(x, z, isSalt) {
    const g = new THREE.Group();
    const mat = isSalt ? M.ceramicWhite : new THREE.MeshStandardMaterial({ color: 0x4a4a52, roughness: 0.4, metalness: 0.3 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 2.6, 14), mat);
    body.position.y = 1.3; body.castShadow = true;
    g.add(body);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    cap.position.y = 2.6;
    g.add(cap);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'shaker', x, z, r: 1.05, height: 3.4, solid: true, destructible: true, hp: 30, maxHp: 30, flatten: true }, g);
  }

  addBook(x, z) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x7a4a8f, roughness: 0.85 });
    const cover = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.5, 3.6), mat);
    cover.position.y = 0.75; cover.castShadow = true;
    g.add(cover);
    const pages = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.1, 3.3), M.paper);
    pages.position.y = 0.75;
    g.add(pages);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'book', x, z, aabb: { hx: 2.6, hz: 1.8 }, height: 1.6, solid: true, destructible: true, hp: 70, maxHp: 70, flatten: true }, g);
  }

  addCup(x, z, mat) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.7, 1.5, 14), mat);
    body.position.y = 0.75; body.castShadow = true;
    g.add(body);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.16, 8, 14), mat);
    handle.position.set(0.95, 0.75, 0);
    handle.rotation.y = Math.PI / 2;
    g.add(handle);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'cup', x, z, r: 0.95, height: 1.6, solid: true, destructible: true, hp: 15, maxHp: 15, shardColor: 0xf2ede2 }, g);
  }

  addPlate(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 1.7, 0.3, 20), M.ceramicWhite);
    body.position.y = 0.15; body.receiveShadow = true;
    g.add(body);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.12, 8, 24), M.ceramicRed);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.28;
    g.add(rim);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'plate', x, z, r: 2.4, height: 0.35, solid: false, destructible: true, hp: 10, maxHp: 10, crushable: true, shardColor: 0xf2ede2 }, g);
  }

  addNapkin(x, z, rot) {
    const g = new THREE.Group();
    const n = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 3.0), M.paper);
    n.position.y = 0.07;
    n.rotation.y = rot;
    n.receiveShadow = true;
    g.add(n);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'napkin', x, z, aabb: { hx: 1.6, hz: 1.6 }, height: 0.15, solid: false, destructible: false, destroyed: false }, g);
  }

  addCutlery(x, z, rng) {
    const g = new THREE.Group();
    const kind = rng < 0.33 ? 'fork' : (rng < 0.66 ? 'knife' : 'spoon');
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 1.6), M.metal);
    handle.position.y = 0.05;
    g.add(handle);
    if (kind === 'fork') {
      for (let i = -1; i <= 1; i++) {
        const t = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.6), M.metal);
        t.position.set(i * 0.18, 0.05, 1.0);
        g.add(t);
      }
    } else if (kind === 'knife') {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 1.5), M.metal);
      blade.position.set(0, 0.05, 1.4);
      g.add(blade);
    } else {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 12), M.metal);
      bowl.scale.z = 1.4;
      bowl.position.set(0, 0.05, 1.2);
      g.add(bowl);
    }
    g.rotation.y = rand(Math.PI * 2);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'cutlery', x, z, aabb: { hx: 0.8, hz: 1.4 }, height: 0.12, solid: false, destructible: false, destroyed: false }, g);
  }

  addSugarCube(x, z) {
    const g = new THREE.Group();
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.75), M.paper);
    cube.position.y = 0.38;
    cube.rotation.y = rand(1.2);
    cube.castShadow = true;
    g.add(cube);
    g.position.set(x, 0, z);
    return this._reg({ kind: 'sugar', x, z, r: 0.55, height: 0.8, solid: false, destructible: true, hp: 6, maxHp: 6, crushable: true, shardColor: 0xfaf6ec }, g);
  }

  addCrumb(x, z) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rand(0.14, 0.3), 6, 5),
      new THREE.MeshStandardMaterial({ color: [0x8a5a2b, 0xa97b3e, 0x6e4a24][randInt(0, 2)], roughness: 1 }));
    m.scale.y = 0.7;
    m.position.set(x, 0.15, z);
    return this._reg({ kind: 'crumb', x, z, r: 0.35, height: 0.3, solid: false, destructible: true, hp: 1, maxHp: 1, crushable: true, shardColor: 0x8a5a2b, meshOverride: m }, m);
  }

  addPuddle(x, z, r) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 22),
      new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.75 }));
    m.rotation.x = -Math.PI / 2;
    m.scale.x = rand(0.8, 1.3);
    m.position.set(x, 0.03, z);
    m.renderOrder = 1;
    this.scene.add(m);
    return this._reg({ kind: 'puddle', x, z, r, height: 0.05, solid: false, destructible: false, destroyed: false }, m);
  }

  // ---------- коллизии ----------
  /** Выталкивает круг (танк) из твёрдых препятствий. Возвращает {x, z, hit} */
  collideCircle(x, z, r) {
    let hit = false;
    for (let iter = 0; iter < 2; iter++) {
      for (const o of this.obstacles) {
        if (!o.solid || o.destroyed) continue;
        if (o.aabb) {
          // Круг против AABB
          const cx = clamp(x, o.x - o.aabb.hx, o.x + o.aabb.hx);
          const cz = clamp(z, o.z - o.aabb.hz, o.z + o.aabb.hz);
          const dx = x - cx, dz = z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 < r * r) {
            hit = true;
            if (d2 < 1e-6) { z = o.z - o.aabb.hz - r - 0.05; continue; }
            const d = Math.sqrt(d2);
            const push = (r - d) / d;
            x += dx * push; z += dz * push;
          }
        } else {
          const d = dist2(x, z, o.x, o.z);
          const minD = r + o.r;
          if (d < minD) {
            hit = true;
            if (d < 1e-6) { x = o.x + minD; continue; }
            const push = (minD - d) / d;
            x += (x - o.x) * push;
            z += (z - o.z) * push;
          }
        }
      }
    }
    return { x, z, hit };
  }

  /** Проверка снаряда: возвращает {normal:{x,z}, prop|null} или null */
  hitTestProjectile(px, py, pz, r) {
    for (const o of this.obstacles) {
      if (o.destroyed || o.kind === 'wall') continue;
      if (py > o.height + r) continue;
      if (o.aabb) {
        if (py > o.height + r) continue;
        const cx = clamp(px, o.x - o.aabb.hx, o.x + o.aabb.hx);
        const cz = clamp(pz, o.z - o.aabb.hz, o.z + o.aabb.hz);
        const dx = px - cx, dz = pz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          let nx, nz;
          if (d2 < 1e-6) { nx = 0; nz = -1; } else { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; }
          return { normal: { x: nx, z: nz }, prop: o.destructible ? o : null };
        }
      } else {
        const d = dist2(px, pz, o.x, o.z);
        if (d < r + o.r) {
          const dd = Math.max(d, 1e-4);
          return { normal: { x: (px - o.x) / dd, z: (pz - o.z) / dd }, prop: o.destructible ? o : null };
        }
      }
    }
    // Стены арены (отдельно: от них рикошетит)
    const W = CONFIG.arena.w / 2, D = CONFIG.arena.d / 2;
    let nx = 0, nz = 0, wallHit = false;
    if (px > W - r) { nx = -1; wallHit = true; }
    else if (px < -W + r) { nx = 1; wallHit = true; }
    if (pz > D - r) { nz = -1; wallHit = true; }
    else if (pz < -D + r) { nz = 1; wallHit = true; }
    if (wallHit) return { normal: { x: nx, z: nz }, prop: null };
    return null;
  }

  /** Разрушаемые предметы, наехавшие на танк (крошки, сахар, тарелки) */
  crushAt(x, z, r) {
    const crushed = [];
    for (const o of this.obstacles) {
      if (o.destroyed || !o.crushable) continue;
      if (dist2(x, z, o.x, o.z) < r + o.r) crushed.push(o);
    }
    return crushed;
  }

  /** Есть ли прямая видимость между двумя точками (для ИИ) */
  lineOfSightClear(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const steps = Math.ceil(dist / 2.2);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = ax + dx * t, pz = az + dz * t;
      for (const o of this.obstacles) {
        if (o.destroyed || !o.solid || o.height < 1.2) continue;
        const rr = (o.r || 0) + 0.5;
        if (o.aabb) {
          if (Math.abs(px - o.x) < o.aabb.hx + 0.5 && Math.abs(pz - o.z) < o.aabb.hz + 0.5) return false;
        } else if (dist2(px, pz, o.x, o.z) < rr) return false;
      }
    }
    return true;
  }

  /** Случайная свободная точка на столе */
  randomFreePoint(avoid = []) {
    for (let i = 0; i < 40; i++) {
      const x = rand(-CONFIG.arena.w / 2 + 6, CONFIG.arena.w / 2 - 6);
      const z = rand(-CONFIG.arena.d / 2 + 6, CONFIG.arena.d / 2 - 6);
      let ok = true;
      for (const o of this.obstacles) {
        if (!o.solid || o.destroyed || o.kind === 'wall') continue;
        if (dist2(x, z, o.x, o.z) < (o.r || 2) + 2.5) { ok = false; break; }
      }
      if (ok) for (const a of avoid) if (dist2(x, z, a.x, a.z) < 7) { ok = false; break; }
      if (ok) return { x, z };
    }
    return { x: 0, z: 0 };
  }

  // ---------- урон и разрушение ----------
  damageProp(prop, dmg, effects, sound) {
    if (!prop.destructible || prop.destroyed) return false;
    prop.hp -= dmg;
    if (prop.hp <= 0) {
      this.destroyProp(prop, effects, sound);
      return true;
    }
    return false;
  }

  destroyProp(prop, effects, sound) {
    prop.destroyed = true;
    prop.solid = false;
    const color = prop.shardColor || 0xd8cfc0;
    effects.shatter(prop.x, 0.8, prop.z, color, prop.r > 1.5 ? 20 : 12, 6);
    if (sound) sound.crush();
    if (prop.flatten) {
      // Разваливающийся предмет: сплющиваем и оставляем на столе
      prop.mesh.scale.y = 0.16;
      prop.mesh.position.y = 0;
    } else {
      prop.mesh.visible = false;
    }
  }

  /** Пульс светящихся полос у края, если игрок близко к границе */
  update(dt, playerPos) {
    this.time = (this.time || 0) + dt;
    const W = CONFIG.arena.w / 2, D = CONFIG.arena.d / 2;
    if (playerPos) {
      const dEdge = Math.min(W - Math.abs(playerPos.x), D - Math.abs(playerPos.z));
      const warn = clamp(1 - dEdge / 9, 0, 1);
      const pulse = 0.14 + warn * (0.5 + Math.sin(this.time * 6) * 0.3);
      for (const s of this.edgeStrips) {
        s.material.opacity = warn > 0.02 ? pulse : 0.1;
        s.material.color.setHex(warn > 0.02 ? 0xff3d20 : 0xff6a3d);
      }
      return warn;
    }
    return 0;
  }

  /** Восстановить разрушенные предметы (новая игра) */
  resetDestructibles() {
    for (const o of this.obstacles) {
      if (!o.destructible) continue;
      o.destroyed = false;
      o.hp = o.maxHp;
      o.solid = o.kind !== 'plate' && o.kind !== 'sugar' && o.kind !== 'crumb';
      o.mesh.visible = true;
      o.mesh.scale.y = 1;
      o.mesh.position.y = o.kind === 'crumb' ? 0.15 : 0;
    }
  }
}
