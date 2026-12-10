/* ═══════════════════════════════════════════════════════════════════
   КОРПУС КОРАБЛЯ — «железо», внутри которого вы живёте.

   Hull строит всё неподвижное: палубу и потолок, стены отсеков,
   большие обзорные окна, круглые иллюминаторы кают, трубы и люки
   в коридоре, лампы и светящиеся линии.

   Двери отсеков (класс Door) открываются сами, когда вы подходите,
   и по клавише E. Некоторые уже открыты. Пока створка закрыта —
   проход перекрыт: дверь герметична.

   Внешняя дверь шлюза (класс AirlockDoor) — круглая, с силовым
   полем: за ней космос, но выйти без скафандра нельзя.

   Каждая стена честно «твёрдая»: у неё есть габариты, о которые
   персонаж упирается, и камера не проваливается сквозь стены.
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

/* ═══════════════════════════════════════════════════════════════════
   ДВЕРЬ ОТСЕКА. Подойдите — створка разъедется в стену сама.
   Нажмите E рядом — откроется или закроется принудительно.
   Открытая дверь не мешает проходу, закрытая — герметична.
   ═══════════════════════════════════════════════════════════════════ */
IKAR.Door = class Door extends IKAR.Interactable {
  constructor(game, cx, cz, axis, width, label, opts = {}){
    super(game, new THREE.Vector3(cx, 1.2, cz), 2.0, 'дверь — открыть/закрыть');
    this.cx = cx; this.cz = cz;
    this.axis = axis;         // вдоль какой стены стоит дверь
    this.width = width;
    this.auto = opts.auto !== false;       // открывать ли при подходе
    this.manualT = -9;                     // «ручной режим» на пару секунд
    this.t = opts.open ? 1 : 0;            // 0 — закрыта, 1 — открыта
    this.target = this.t;
    this.wasOpen = this.t > 0.5;

    /* створка с текстурой металла и предупреждающими полосами */
    const pm = new THREE.MeshStandardMaterial({ map: IKAR.TextureShop.door(), roughness: 0.6, metalness: 0.35 });
    this.panel = new THREE.Mesh(new THREE.BoxGeometry(axis === 'x' ? width - 0.12 : 0.14, 2.42, axis === 'x' ? 0.14 : width - 0.12), pm);
    this.panel.position.set(cx, 1.21, cz);
    this.group.add(this.panel);
    this.game.shipG.add(this.group);

    /* закрытая створка — твёрдая преграда */
    this.blocker = axis === 'x'
      ? this.takeFloor(cx - width / 2, cz - 0.1, cx + width / 2, cz + 0.1)
      : this.takeFloor(cx - 0.1, cz - width / 2, cx + 0.1, cz + width / 2);
    this.blocker.door = this;
    this.game.hull.doors.push(this);

    /* при подсветке «светится» сама створка */
    this.highlight(this.panel);

    /* светящаяся табличка с названием отсека над проёмом */
    const s = IKAR.TextureShop.sign(label, this.game.signCache);
    if (axis === 'x'){ s.position.set(cx, 2.72, cz + 0.12); }
    else {
      s.position.set(cx + (opts.signDir || 1) * 0.12, 2.72, cz);
      s.rotation.y = (opts.signDir || 1) > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    this.game.shipG.add(s);
    new IKAR.BlinkLight(game, cx + (axis === 'x' ? -width / 2 - 0.15 : 0), 2.5, cz + (axis === 'x' ? 0 : -width / 2 - 0.15), 0xffa040, 1.6);
  }
  /* E у двери: открыть или закрыть */
  act(){
    this.target = this.target > 0.5 ? 0 : 1;
    this.manualT = this.game.time + 3;
    this.game.sound.door();
  }
  /* каждый кадр: авто-открытие при подходе, движение створки, звук */
  update(dt){
    const p = this.game.player.state;
    const dist = Math.hypot(p.x - this.cx, p.z - this.cz);
    if (this.auto && this.game.mode !== 'trans'){
      if (dist < 2.3) this.target = 1;                                        // подошёл — открылась
      else if (dist > 3.2 && this.game.time > this.manualT && !(this.t > 0.5 && dist < 1.5)) this.target = 0; // ушёл — закрылась
    }
    this.t += IKAR.Utils.clamp(this.target - this.t, -dt * 2.4, dt * 2.4);
    const open = this.t > 0.5;
    if (open !== this.wasOpen){ this.game.sound.door(); this.wasOpen = open; }
    /* створка уезжает в «кишман» стены */
    if (this.axis === 'x') this.panel.position.x = this.cx + this.width * 0.96 * this.t;
    else this.panel.position.z = this.cz + this.width * 0.96 * this.t;
  }
  /* открыта настолько, что можно пройти */
  get passable(){ return this.t > 0.7; }
};

/* ═══════════════════════════════════════════════════════════════════
   ВНЕШНЯЯ ДВЕРЬ ШЛЮЗА — круглый гермопортал на обшивку.
   Открывается только по E (с панели или прямо по двери): створка
   уходит в механизм, слышен шум воздуха, а в проёме мерцает силовое
   поле — за ним космос, но без выхода наружу.
   ═══════════════════════════════════════════════════════════════════ */
IKAR.AirlockDoor = class AirlockDoor extends IKAR.Interactable {
  constructor(game, x, y, z){
    super(game, new THREE.Vector3(x, y, z), 1.9, 'внешняя дверь — открыть/закрыть');
    this.t = 0; this.target = 0;
    this.z0 = z; this.x0 = x; this.y0 = y;
    const H = this.game.hull;
    /* стальной обод портала */
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.13, 12, 36), H.matFrame);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(x, y, z);
    this.group.add(ring);
    /* круглая створка, прячущаяся в механизм при открывании */
    const dm = new THREE.MeshStandardMaterial({ map: IKAR.TextureShop.door(), roughness: 0.55, metalness: 0.4 });
    this.disc = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.14, 32), dm);
    this.disc.rotation.z = Math.PI / 2;
    this.disc.position.set(x, y, z);
    this.group.add(this.disc);
    this.highlight(this.disc);
    /* механизм створки */
    H.solidBox(0.7, 2.7, 2.3, x + 0.35, 1.35, z + 2.2, H.matWallDark);
    /* силовое поле: мерцает в проёме и не выпускает наружу */
    this.field = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.3),
      new THREE.MeshBasicMaterial({ color: 0x59d6ff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.field.rotation.y = Math.PI / 2;
    this.field.position.set(x + 0.3, y, z);
    this.game.shipG.add(this.field);
    H.ghostBox(0.3, 2.3, 2.2, x, y, z);   // в проёме всегда «стекло» — выйти нельзя
    this.game.shipG.add(this.group);
  }
  /* E у двери или панели шлюза: цикл открыт/закрыт */
  act(){
    this.target = this.target > 0.5 ? 0 : 1;
    this.game.sound.hiss(1.4, 0.2);
    this.game.hud.toast(this.target > 0.5 ? 'Шлюз открыт · за дверью — вакуум и силовое поле' : 'Шлюз закрыт · герметичность восстановлена', this.target > 0.5 ? 'warn' : 'ok', 3200);
  }
  update(dt){
    this.t += IKAR.Utils.clamp(this.target - this.t, -dt * 1.2, dt * 1.2);
    this.disc.position.z = this.z0 + 2.25 * this.t;
    this.field.material.opacity = this.t * (0.14 + 0.09 * Math.sin(this.game.time * 5));
    this.field.material.color.setHSL(0.53, 0.9, 0.55 + 0.15 * Math.sin(this.game.time * 7));
  }
  get target(){ return this._target || 0; }
  set target(v){ this._target = v; }
};

/* ═══════════════════════════════════════════════════════════════════
   КАРКАС КОРАБЛЯ. Собирает стены с проёмами под двери и окна,
   палубу с направляющей линией, потолок с трубами и лампами,
   обзорные окна с настоящим космосом за ними.
   ═══════════════════════════════════════════════════════════════════ */
IKAR.Hull = class Hull {
  constructor(game, shipG){
    this.game = game;
    game.hull = this;        // регистрируем корпус сразу: двери и мебель на него ссылаются
    this.shipG = shipG;
    this.colliders = [];     // все «твёрдые» габариты корабля
    this.occluders = [];     // стены для камеры (чтобы не «заглядывать» сквозь них)
    this.doors = [];         // все двери
    this.sections = [        // план отсеков — для HUD и схемы корабля
      { x1: -7,   x2: 7,    z1: -24, z2: -12, n: 'КАБИНА УПРАВЛЕНИЯ',   s: 'КАБИНА' },
      { x1: -9.4, x2: -2.4, z1: -11, z2: -4,  n: 'МЕДИЦИНСКИЙ ОТСЕК',  s: 'МЕД' },
      { x1: -9.4, x2: -2.4, z1: -1,  z2: 7,   n: 'КАЮТА 1',            s: 'К1' },
      { x1: -9.4, x2: -2.4, z1: 9,   z2: 17,  n: 'КАЮТА 2',            s: 'К2' },
      { x1: -9.4, x2: -2.4, z1: 19,  z2: 30,  n: 'СПАЛЬНИ',            s: 'СПАЛЬНИ' },
      { x1: 2.4,  x2: 12,   z1: -10, z2: 4,   n: 'ИНЖ. ОТСЕК',         s: 'РЕАКТОР' },
      { x1: 2.4,  x2: 8,    z1: 6,   z2: 12,  n: 'ШЛЮЗ',               s: 'ШЛЮЗ' },
      { x1: 2.4,  x2: 12,   z1: 14,  z2: 26,  n: 'ГРУЗОВОЙ ОТСЕК',     s: 'ГРУЗ' },
      { x1: -2.4, x2: 2.4,  z1: -12, z2: 30,  n: 'ЦЕНТРАЛЬНЫЙ КОРИДОР', s: 'КОРИДОР' }
    ];
    this.signCache = {};
    this.matLampFix = null;
    this.matStripWarm = null;
    this.build();
  }

  /* в каком отсеке находится точка — для надписи в HUD */
  roomAt(x, z){
    for (const r of this.sections){
      if (x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2) return r;
    }
    return this.sections[this.sections.length - 1];
  }

  /* ── «кирпичи» корпуса ── */
  solidBox(w, h, d, x, y, z, mat, opts = {}){
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    this.shipG.add(m);
    /* габарит имеет высоту: перемычки над проёмами не мешают ходить */
    if (opts.collide !== false) this.colliders.push({ x1: x - w / 2, z1: z - d / 2, x2: x + w / 2, z2: z + d / 2, y0: y - h / 2, y1: y + h / 2 });
    if (opts.occlude !== false) this.occluders.push(m);
    return m;
  }
  /* невидимая преграда: держит персонажа и камеру, но не рисуется */
  ghostBox(w, h, d, x, y, z){
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.game.ghostMat);
    m.position.set(x, y, z);
    m.visible = false;
    this.shipG.add(m);
    this.colliders.push({ x1: x - w / 2, z1: z - d / 2, x2: x + w / 2, z2: z + d / 2, y0: y - h / 2, y1: y + h / 2 });
    this.occluders.push(m);
    return m;
  }
  /* стена вдоль оси X с проёмами (двери — до 2.45 м, окна — полосой) */
  wallX(z, x1, x2, holes, mat){
    mat = mat || this.matWall;
    const hs = (holes || []).slice().sort((a, b) => a.a - b.a);
    let cur = x1;
    const seg = (a, b, y0, y1) => { if (b - a > 0.01 && y1 - y0 > 0.01) this.solidBox(b - a, y1 - y0, 0.16, (a + b) / 2, (y0 + y1) / 2, z, mat); };
    for (const h of hs){
      seg(cur, h.a, 0, 3);
      if (h.y0 > 0) seg(h.a, h.b, 0, h.y0);   // подоконник под окном
      if (h.y1 < 3) seg(h.a, h.b, h.y1, 3);   // перемычка над проёмом
      cur = h.b;
    }
    seg(cur, x2, 0, 3);
  }
  /* стена вдоль оси Z с проёмами */
  wallZ(x, z1, z2, holes, mat){
    mat = mat || this.matWall;
    const hs = (holes || []).slice().sort((a, b) => a.a - b.a);
    let cur = z1;
    const seg = (a, b, y0, y1) => { if (b - a > 0.01 && y1 - y0 > 0.01) this.solidBox(0.16, y1 - y0, b - a, x, (y0 + y1) / 2, (a + b) / 2, mat); };
    for (const h of hs){
      seg(cur, h.a, 0, 3);
      if (h.y0 > 0) seg(h.a, h.b, 0, h.y0);
      if (h.y1 < 3) seg(h.a, h.b, h.y1, 3);
      cur = h.b;
    }
    seg(cur, z2, 0, 3);
  }
  /* светящаяся линия на стене или полу */
  strip(x, y, z, w, len, mat){
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, len), mat);
    m.position.set(x, y, z);
    this.shipG.add(m);
    return m;
  }
  /* труба под потолком вдоль коридора */
  pipe(x, y, len, r, mat){
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, 9);
    this.shipG.add(m);
    return m;
  }
  /* круглый иллюминатор: обод, стекло и космос за ним */
  porthole(x, z){
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 10, 24), this.matFrame);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(x, 1.6, z);
    this.shipG.add(ring);
    const gl = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), this.matGlassD);
    gl.rotation.y = Math.PI / 2;
    gl.position.set(x, 1.6, z);
    this.shipG.add(gl);
    this.ghostBox(0.22, 0.62, 0.62, x, 1.6, z);
  }
  /* потолочная лампа: регистрируется в электросети корабля */
  lamp(x, y, z, color, int, dist, warm){
    const pl = new THREE.PointLight(color, int, dist, 1);
    pl.position.set(x, y, z);
    this.shipG.add(pl);
    this.game.powerGrid.registerLamp(pl, int);
    const fx = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.44), this.matLampFix);
    fx.position.set(x, y + 0.28, z);
    this.shipG.add(fx);
    return pl;
  }

  /* ── сборка всего корпуса ── */
  build(){
    const T = IKAR.TextureShop, G = this.game.powerGrid;
    this.matWall = new THREE.MeshStandardMaterial({ map: T.wall(), roughness: 0.85, metalness: 0.15 });
    this.matWallDark = new THREE.MeshStandardMaterial({ color: 0x1a222c, roughness: 0.9, metalness: 0.1 });
    this.matFrame = new THREE.MeshStandardMaterial({ color: 0x39434f, roughness: 0.5, metalness: 0.5 });
    const ft = T.floor(); ft.repeat.set(12, 30);
    this.matFloorM = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.9, metalness: 0.15 });
    const ct = T.ceil(); ct.repeat.set(12, 30);
    this.matCeilM = new THREE.MeshStandardMaterial({ map: ct, roughness: 0.9 });
    this.matStrip = new THREE.MeshBasicMaterial({ color: 0x3fb0cc }); G.registerStrip(this.matStrip, 0x3fb0cc);
    this.matStripWarm = new THREE.MeshBasicMaterial({ color: 0xcf9848 }); G.registerStrip(this.matStripWarm, 0xcf9848);
    const matLampWarm = new THREE.MeshBasicMaterial({ color: 0xffc9a0 }); G.registerStrip(matLampWarm, 0xffc9a0);
    this.matLampFix = new THREE.MeshBasicMaterial({ color: 0x1c5566 });
    this.matPipe = new THREE.MeshStandardMaterial({ color: 0x5a6572, metalness: 0.7, roughness: 0.4 });
    this.matGlass = new THREE.MeshBasicMaterial({ color: 0x8fb8e8, transparent: true, opacity: 0.07, depthWrite: false });
    this.matGlassD = this.matGlass.clone(); this.matGlassD.side = THREE.DoubleSide;
    this.game.hazardMat = new THREE.MeshStandardMaterial({ map: T.hazard(), roughness: 0.7 });
    this.hazardMat = this.game.hazardMat;

    /* палуба с направляющей линией к кабине и потолок */
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(23, 55), this.matFloorM);
    floor.rotation.x = -Math.PI / 2; floor.position.set(1.3, 0, 3);
    this.shipG.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(23, 55), this.matCeilM);
    ceil.rotation.x = Math.PI / 2; ceil.position.set(1.3, 3, 3);
    this.shipG.add(ceil);

    /* ── КАБИНА УПРАВЛЕНИЯ: задняя стенка с дверью, лобовое окно в полный борт ── */
    this.wallX(-12, -7, 7, [{ a: -0.7, b: 0.7, y0: 0, y1: 2.45 }]);
    this.wallZ(-7, -24, -12);
    this.wallZ(7, -24, -12);
    this.wallX(-24, -7, 7, [{ a: -5.5, b: 5.5, y0: 0.85, y1: 2.7 }]);
    const fglass = new THREE.Mesh(new THREE.PlaneGeometry(11, 1.85), this.matGlassD);
    fglass.position.set(0, 1.775, -24);
    this.shipG.add(fglass);
    [-2.75, 0, 2.75].forEach(x => this.solidBox(0.14, 1.85, 0.1, x, 1.775, -24, this.matFrame, { collide: false }));
    this.ghostBox(11, 1.85, 0.2, 0, 1.775, -24);

    /* ── ЦЕНТРАЛЬНЫЙ КОРИДОР: стены с проёмами дверей всех отсеков ── */
    this.wallZ(-2.4, -12, 30, [
      { a: -8.1, b: -6.9, y0: 0, y1: 2.45 },
      { a: 2.4, b: 3.6, y0: 0, y1: 2.45 },
      { a: 12.4, b: 13.6, y0: 0, y1: 2.45 },
      { a: 23.9, b: 25.1, y0: 0, y1: 2.45 }
    ]);
    this.wallZ(2.4, -12, 30, [
      { a: -3.9, b: -2.1, y0: 0, y1: 2.45 },
      { a: 8.4, b: 9.6, y0: 0, y1: 2.45 },
      { a: 19.4, b: 20.6, y0: 0, y1: 2.45 }
    ]);

    /* ── КОРМОВОЙ ТОРЕЦ: большой обзорный иллюминатор с видом на звезду ── */
    this.wallX(30, -2.4, 2.4, [{ a: -2.0, b: 2.0, y0: 0.9, y1: 2.7 }]);
    const aglass = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.8), this.matGlassD);
    aglass.position.set(0, 1.8, 30);
    this.shipG.add(aglass);
    [-1, 0, 1].forEach(x => this.solidBox(0.1, 1.8, 0.1, x, 1.8, 30, this.matFrame, { collide: false }));
    this.ghostBox(4, 1.8, 0.2, 0, 1.8, 30);

    /* ── ЛЕВЫЙ БОРТ: медотсек, две каюты, спальни — круглые иллюминаторы ── */
    this.wallZ(-9.4, -11, 30, [
      { a: -7.85, b: -7.15, y0: 1.3, y1: 1.9 },
      { a: 2.65, b: 3.35, y0: 1.3, y1: 1.9 },
      { a: 12.65, b: 13.35, y0: 1.3, y1: 1.9 },
      { a: 24.15, b: 24.85, y0: 1.3, y1: 1.9 }
    ]);
    this.wallX(-11, -9.4, -2.4);
    this.wallX(-4, -9.4, -2.4);
    this.wallX(-1, -9.4, -2.4);
    this.wallX(7, -9.4, -2.4);
    this.wallX(9, -9.4, -2.4);
    this.wallX(17, -9.4, -2.4);
    this.wallX(19, -9.4, -2.4);
    this.wallX(30, -9.4, -2.4);
    this.porthole(-9.36, -7.5); this.porthole(-9.36, 3); this.porthole(-9.36, 13); this.porthole(-9.36, 24.5);

    /* ── ПРАВЫЙ БОРТ: реакторный, шлюз, грузовой ── */
    this.wallZ(12, -10, 4, [{ a: -3.7, b: -2.3, y0: 1.3, y1: 1.9 }]);
    this.wallX(-10, 2.4, 12);
    this.wallX(4, 2.4, 12);
    this.wallZ(8, 6, 12, [{ a: 7.9, b: 10.1, y0: 0, y1: 2.3 }]);
    this.wallX(6, 2.4, 8);
    this.wallX(12, 2.4, 8);
    this.wallZ(12, 14, 26, [{ a: 19, b: 21, y0: 1.2, y1: 2.4 }]);
    this.wallX(14, 2.4, 12);
    this.wallX(26, 2.4, 12);
    this.porthole(11.96, -3);
    const cglass = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.2), this.matGlassD);
    cglass.rotation.y = -Math.PI / 2; cglass.position.set(12, 1.8, 20);
    this.shipG.add(cglass);
    this.ghostBox(0.22, 1.2, 2, 12, 1.8, 20);

    /* ── ДВЕРИ: подписанные табличками, большинство открываются сами ── */
    new IKAR.Door(this.game, 0, -12, 'x', 1.4, 'КАБИНА УПРАВЛЕНИЯ');
    new IKAR.Door(this.game, -2.4, -7.5, 'z', 1.2, 'МЕДОТСЕК', { signDir: 1 });
    new IKAR.Door(this.game, -2.4, 3, 'z', 1.2, 'КАЮТА 1', { signDir: 1 });
    new IKAR.Door(this.game, -2.4, 13, 'z', 1.2, 'КАЮТА 2', { signDir: 1, open: true, auto: false }); // эта уже открыта
    new IKAR.Door(this.game, -2.4, 24.5, 'z', 1.2, 'СПАЛЬНИ', { signDir: 1 });
    new IKAR.Door(this.game, 2.4, -3, 'z', 1.8, 'РЕАКТОРНЫЙ', { signDir: -1 });
    new IKAR.Door(this.game, 2.4, 9, 'z', 1.2, 'ШЛЮЗ', { signDir: -1 });
    new IKAR.Door(this.game, 2.4, 20, 'z', 1.2, 'ГРУЗОВОЙ', { signDir: -1 });

    /* ── ШЛЮЗ: внешняя круглая дверь ── */
    this.game.airlockDoor = new IKAR.AirlockDoor(this.game, 8, 1.15, 9);
    const ringFloor2 = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.55, 36), this.game.hazardMat);
    ringFloor2.rotation.x = -Math.PI / 2; ringFloor2.position.set(8, 0.012, 9);
    this.shipG.add(ringFloor2);

    /* ── ДЕКОР КОРИДОРА: трубы, линии света, люки, огнетушитель ── */
    this.pipe(0.85, 2.82, 43, 0.13, this.matPipe); this.pipe(-0.85, 2.82, 43, 0.13, this.matPipe);
    this.pipe(1.08, 2.62, 43, 0.06, this.matPipe); this.pipe(-1.08, 2.62, 43, 0.06, this.matPipe);
    this.strip(-2.31, 2.2, 9, 0.05, 42, this.matStrip); this.strip(2.31, 2.2, 9, 0.05, 42, this.matStrip);
    this.strip(0, 0.015, 9, 0.16, 42, this.matStrip);
    this.strip(-6.9, 2.2, -18, 0.05, 11, this.matStrip); this.strip(6.9, 2.2, -18, 0.05, 11, this.matStrip);
    this.strip(-9.3, 2.2, 24.5, 0.05, 9, this.matStripWarm);
    const hatch = (x, z) => {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.15, 0.85), this.matWallDark);
      h.position.set(x, 1.5, z);
      this.shipG.add(h);
      const hd = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.06), this.matStrip);
      hd.position.set(x - Math.sign(x) * 0.05, 1.5, z + 0.28);
      this.shipG.add(hd);
    };
    hatch(-2.31, 0.5); hatch(-2.31, 17); hatch(2.31, 5.5); hatch(2.31, 25.5);
    const ext = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.48, 10),
      new THREE.MeshStandardMaterial({ color: 0xc23b2e, roughness: 0.5 }));
    ext.rotation.z = Math.PI / 2; ext.position.set(2.24, 1.25, 0.2);
    this.shipG.add(ext);
    new IKAR.BlinkLight(this.game, -2.3, 2.5, 10, 0x3dff8a, 1.1);
    new IKAR.BlinkLight(this.game, 2.3, 2.5, -6, 0xffa040, 2.2);
    new IKAR.BlinkLight(this.game, 4.9, 2.1, -9.85, 0xffa040, 3.0);
    new IKAR.BlinkLight(this.game, 9.5, 2.1, -9.85, 0x3dff8a, 0.8);
    new IKAR.BlinkLight(this.game, 7.8, 2.4, 7.0, 0xffa040, 2.8);

    /* ── ОСВЕЩЕНИЕ ОТСЕКОВ ── */
    this.lamp(0, 2.5, -6, 0xe8f0ff, 6.5, 12); this.lamp(0, 2.5, 6, 0xe8f0ff, 6.5, 12);
    this.lamp(0, 2.5, 18, 0xe8f0ff, 6.5, 12); this.lamp(0, 2.5, 28, 0xe8f0ff, 6.5, 12);
    this.lamp(0, 2.5, -18, 0xcfe4ff, 7.5, 13);
    this.lamp(-6, 2.5, -7.5, 0xdfe8ff, 6.5, 11);
    this.lamp(-6, 2.5, 3, 0xdfe8ff, 6.5, 10); this.lamp(-6, 2.5, 13, 0xdfe8ff, 6.5, 10);
    this.lamp(6, 2.5, -3, 0xe8f0ff, 7, 13);
    this.lamp(5, 2.5, 9, 0xdfe8ff, 6, 10);
    this.lamp(7, 2.5, 20, 0xe8f0ff, 7, 13);
    this.lamp(-6, 2.5, 24.5, 0xffc9a0, 4.5, 10, true);
  }
};
