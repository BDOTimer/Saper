/* ═══════════════════════════════════════════════════════════════════
   ОТСЕКИ И ОБОРУДОВАНИЕ — вся «жизнь» внутри корабля.

   Здесь собрано всё, с чем игрок взаимодействует по E:
   РЕАКТОР — светящийся столб с кольцами: пуск и остановка;
   КОЙКИ — лечь отдохнуть (экран темнеет, силы восстанавливаются);
   ЯЩИКИ — открываются, внутри что-то лежит;
   АПТЕЧКА — лечит; СКАФАНДР — надевается на голову;
   ЭКРАНЫ — карта отсеков, статус систем, бортовой журнал;
   ПЛАНШЕТЫ, КОНСОЛИ, КРАН, СТЕЛЛАЖИ — обстановка отсеков.
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

/* ═══ РЕАКТОР: «сердце корабля». Гудит, светится, вращает кольцами ═══ */
IKAR.ReactorUnit = class ReactorUnit extends IKAR.Interactable {
  constructor(game, x, z){
    super(game, new THREE.Vector3(x, 1.4, z), 3.0, 'реактор — пуск/остановка');
    const H = game.hull, TZ = IKAR.TextureShop;
    /* разметка опасности на полу вокруг основания */
    const ringFloor = new THREE.Mesh(new THREE.RingGeometry(2.0, 2.4, 40), H.hazardMat);
    ringFloor.rotation.x = -Math.PI / 2; ringFloor.position.set(x, 0.012, z);
    game.shipG.add(ringFloor);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.15, 0.14, 32), H.matWallDark);
    base.position.set(x, 0.07, z); game.shipG.add(base);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.4, 32),
      new THREE.MeshStandardMaterial({ color: 0x333c44, metalness: 0.6, roughness: 0.4 }));
    body.position.set(x, 0.34, z); game.shipG.add(body);
    /* стеклянный кожух и светящееся «плазменное» ядро */
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 2.5, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false }));
    glass.position.set(x, 1.75, z); game.shipG.add(glass);
    this.coreMat = new THREE.MeshStandardMaterial({ color: 0x061018, emissive: 0x66d9ff, emissiveIntensity: 2.4, roughness: 0.3 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.2, 20), this.coreMat);
    core.position.set(x, 1.75, z); game.shipG.add(core);
    /* вращающиеся кольца охлаждения с янтарными маячками */
    this.rings = [];
    [0.9, 1.6, 2.3].forEach((y, i) => {
      const wrap = new THREE.Group();
      wrap.position.set(x, y, z);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.07, 10, 40),
        new THREE.MeshStandardMaterial({ color: 0x4a5666, metalness: 0.7, roughness: 0.35 }));
      torus.rotation.x = Math.PI / 2;
      wrap.add(torus);
      const node = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x11202c, emissive: 0xffb347, emissiveIntensity: 1.2 }));
      node.position.set(1.12, 0, 0);
      wrap.add(node);
      wrap.userData.dir = i % 2 ? -1 : 1;
      game.shipG.add(wrap);
      this.rings.push(wrap);
    });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.0, 0.35, 28), H.matFrame);
    cap.position.set(x, 3.1, z); game.shipG.add(cap);
    /* собственное сияние реакторного зала */
    this.light = new THREE.PointLight(0x66d9ff, 6, 10, 1);
    this.light.position.set(x, 1.7, z);
    game.shipG.add(this.light);
    game.powerGrid.coreMat = this.coreMat;
    game.powerGrid.reactorLight = this.light;
    game.shipG.add(this.group);
    this.takeFloor(x - 1.85, z - 1.85, x + 1.85, z + 1.85);
    this.highlight(core, body);
  }
  act(){ this.game.powerGrid.toggle(); }
  update(dt){
    const spd = this.game.powerGrid.reactorOn ? 1.4 : 0.12;
    for (const r of this.rings){
      r.userData.a = (r.userData.a || 0) + spd * dt * r.userData.dir;
      r.rotation.y = r.userData.a;
    }
  }
};

/* ═══ ВЕНТИЛЬ НА СТЕНЕ: стравить давление — поворот и шипение ═══ */
IKAR.ValveUnit = class ValveUnit extends IKAR.Interactable {
  constructor(game, x, y, z){
    super(game, new THREE.Vector3(x, y, z), 1.8, 'вентиль — стравить давление');
    this.spin = new THREE.Group();
    const torus = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0xb98a3a, metalness: 0.6, roughness: 0.4 }));
    this.spin.add(torus);
    this.spin.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 0.06), game.hull.matFrame));
    this.spin.rotation.y = -Math.PI / 2;
    this.spin.position.set(x, y, z);
    game.shipG.add(this.spin);
    this.busy = false;
    this.angle = 0;
    game.shipG.add(this.group);
    this.highlight(torus);
  }
  act(){
    if (this.busy) return;
    this.busy = true;
    this.game.sound.hiss(0.9, 0.14);
    this.game.hud.toast('Давление в контуре: НОРМА', 'ok', 2200);
  }
  update(dt){
    if (!this.busy) return;
    this.angle += dt * 5.2;
    this.spin.rotation.z = this.angle;
    if (this.angle >= IKAR.Utils.TAU * 2){ this.spin.rotation.z = 0; this.angle = 0; this.busy = false; }
  }
};

/* ═══ КОЙКА: «лечь отдохнуть» — экран темнеет, силы возвращаются ═══ */
IKAR.Bunk = class Bunk extends IKAR.Interactable {
  constructor(game, x, z, axis){
    super(game, new THREE.Vector3(x, 0.6, z), 1.7, 'койка — лечь отдохнуть');
    const L = axis === 'x', W = L ? 2.1 : 0.95, D = L ? 0.95 : 2.1;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(W, 0.35, D), game.hull.matWallDark);
    frame.position.y = 0.3; this.group.add(frame);
    const matt = new THREE.Mesh(new THREE.BoxGeometry(L ? 2.0 : 0.85, 0.14, L ? 0.85 : 2.0),
      new THREE.MeshStandardMaterial({ color: 0x3d4a5c, roughness: 0.85 }));
    matt.position.y = 0.55; this.group.add(matt);
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(L ? 0.45 : 0.7, 0.12, L ? 0.7 : 0.45),
      new THREE.MeshStandardMaterial({ color: 0xcfd6dd, roughness: 0.9 }));
    pillow.position.set(L ? -0.75 : 0, 0.68, L ? 0 : -0.75); this.group.add(pillow);
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(L ? 1.1 : 0.87, 0.05, L ? 0.87 : 1.1),
      new THREE.MeshStandardMaterial({ color: 0x2e5f6e, roughness: 0.9 }));
    blanket.position.set(L ? 0.45 : 0, 0.64, L ? 0 : 0.45); this.group.add(blanket);
    /* ночник над изголовьем */
    const lampM = new THREE.Mesh(new THREE.BoxGeometry(L ? 0.5 : 0.6, 0.03, L ? 0.6 : 0.5),
      new THREE.MeshBasicMaterial({ color: 0xffc9a0 }));
    lampM.position.set(L ? -0.75 : 0, 2.05, L ? 0 : -0.75); this.group.add(lampM);
    this.group.position.set(x, 0, z);
    game.shipG.add(this.group);
    if (L) this.takeFloor(x - 1.05, z - 0.48, x + 1.05, z + 0.48);
    else this.takeFloor(x - 0.48, z - 1.05, x + 0.48, z + 1.05);
    this.highlight(frame);
  }
  act(){ this.game.rest(); }
};

/* ═══ ШКАФЧИК — часть обстановки кают и спален ═══ */
IKAR.Locker = class Locker extends IKAR.Entity {
  constructor(game, x, z){
    super(game);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.05, 0.55), game.hull.matWallDark);
    m.position.set(x, 1.02, z); this.group.add(m);
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 0.02), game.hull.matFrame);
    v.position.set(x, 1.4, z + 0.29); this.group.add(v);
    this.group.position.set(0, 0, 0);
    game.shipG.add(this.group);
    this.takeFloor(x - 0.43, z - 0.28, x + 0.43, z + 0.28);
  }
};

/* ═══ СТОЛ С ЛИЧНЫМИ ВЕЩАМИ: кружка и рабочий планшет с журналом ═══ */
IKAR.TableUnit = class TableUnit extends IKAR.Entity {
  constructor(game, x, z){
    super(game);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 0.75), game.hull.matFrame);
    top.position.set(x, 0.76, z); this.group.add(top);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.73, 0.14), game.hull.matWallDark);
    leg.position.set(x, 0.36, z); this.group.add(leg);
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 12),
      new THREE.MeshStandardMaterial({ color: 0xd06a3a, roughness: 0.6 }));
    mug.position.set(x - 0.25, 0.85, z + 0.1); this.group.add(mug);
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x0a1522, emissive: 0x59d6ff, emissiveIntensity: 0.5, roughness: 0.4 }));
    tab.position.set(x + 0.2, 0.81, z - 0.05); this.group.add(tab);
    this.group.position.set(0, 0, 0);
    game.shipG.add(this.group);
    game.hull.colliders.push({ x1: x - 0.58, z1: z - 0.38, x2: x + 0.58, z2: z + 0.38 });
    /* планшет можно прочитать по E */
    const self = this;
    const tablet = new IKAR.Interactable(game, new THREE.Vector3(x, 0.9, z), 1.5, 'планшет — прочитать журнал');
    tablet.group.position.set(0, 0, 0);
    tablet.act = () => {
      game.hud.toast('ЖУРНАЛ: «Смена 214. Аврора на траверзе. Реактор держит 98%. Скоро стыковка с Меридианом-9.»', 'info', 5200);
      game.sound.blip(660, 880, 0.14);
    };
    tablet.highlight(tab);
  }
};

/* ═══ КОНСОЛЬ С ЭКРАНАМИ — приборная стойка ═══ */
IKAR.ConsoleUnit = class ConsoleUnit extends IKAR.Entity {
  constructor(game, x, z, w, d, h, ry, screens){
    super(game);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), game.hull.matWallDark);
    body.position.y = h / 2; this.group.add(body);
    for (let i = 0; i < screens; i++){
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(0.9, w / screens - 0.08), 0.45),
        new THREE.MeshBasicMaterial({ map: IKAR.TextureShop.screen((i + (IKAR.Utils.rng() * 3 | 0)) % 3) }));
      sc.position.set((i - (screens - 1) / 2) * (w / screens), h * 0.78, d / 2 + 0.012);
      sc.rotation.x = -0.28;
      this.group.add(sc);
    }
    this.group.position.set(x, 0, z);
    this.group.rotation.y = ry;
    game.shipG.add(this.group);
    const c = Math.cos(ry), s = Math.sin(ry);
    const ex = Math.abs(w / 2 * c) + Math.abs(d / 2 * s), ez = Math.abs(w / 2 * s) + Math.abs(d / 2 * c);
    this.takeFloor(x - ex, z - ez, x + ex, z + ez);
  }
};

/* ═══ КРЕСЛО ПИЛОТА: единственное место, откуда управляют кораблём ═══ */
IKAR.PilotSeat = class PilotSeat extends IKAR.Interactable {
  constructor(game, x, z){
    super(game, new THREE.Vector3(x, 1.1, z), IKAR.Config.seat.r, 'сесть за управление');
    const g = this.group;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.55, 12), game.hull.matWallDark);
    ped.position.y = 0.27; g.add(ped);
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.55),
      new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.8 }));
    cushion.position.y = 0.62; g.add(cushion);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.8 }));
    back.position.set(0, 1.05, 0.28); back.rotation.x = 0.14; g.add(back);
    const headr = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.12), game.hull.matWallDark);
    headr.position.set(0, 1.4, 0.33); g.add(headr);
    [-0.32, 0.32].forEach(ax => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.5), game.hull.matWallDark);
      arm.position.set(ax, 0.8, 0); g.add(arm);
    });
    g.position.set(x, 0, z);
    game.shipG.add(g);
    this.takeFloor(x - 0.42, z - 0.42, x + 0.42, z + 0.42);
    this.highlight(cushion, back);
  }
  act(){ this.game.sitDown(); }
};

/* ═══ ГРУЗОВОЙ ЯЩИК — часть обстановки склада ═══ */
IKAR.Crate = class Crate extends IKAR.Entity {
  constructor(game, x, z, s){
    super(game);
    const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), game.crateMat);
    m.position.set(x, s / 2, z); this.group.add(m);
    game.shipG.add(this.group);
    this.takeFloor(x - s / 2, z - s / 2, x + s / 2, z + s / 2);
  }
};

/* ═══ ОТКРЫВАЕМЫЙ ЯЩИК: E — открыть, внутри что-то лежит ═══ */
IKAR.OpenCrate = class OpenCrate extends IKAR.Interactable {
  constructor(game, x, z, s, content){
    super(game, new THREE.Vector3(x, 0.6, z), 1.8, 'ящик — открыть/закрыть');
    this.content = content;
    const baseM = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.78, s), game.crateMat);
    baseM.position.set(x, s * 0.39, z); this.group.add(baseM);
    /* крыша на петлях у задней кромки */
    this.hinge = new THREE.Group();
    this.hinge.position.set(x, s * 0.78, z + s / 2);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.22, s), game.crateMat);
    lid.position.set(0, s * 0.11, -s / 2);
    this.hinge.add(lid);
    game.shipG.add(this.hinge);
    /* содержимое светится изнутри */
    const item = new THREE.Mesh(new THREE.BoxGeometry(s * 0.34, s * 0.3, s * 0.34),
      new THREE.MeshStandardMaterial({ color: 0x14202c, emissive: 0xffb347, emissiveIntensity: 0.8, roughness: 0.4 }));
    item.position.set(x, s * 0.5, z);
    game.shipG.add(item);
    game.shipG.add(this.group);
    this.takeFloor(x - s / 2, z - s / 2, x + s / 2, z + s / 2);
    this.open = false;
    this.highlight(lid, baseM);
  }
  act(){
    this.open = !this.open;
    this.game.hud.toast(this.open ? 'Внутри: ' + this.content : 'Ящик закрыт', this.open ? 'ok' : 'info', 2600);
    this.game.sound.blip(this.open ? 420 : 320, this.open ? 560 : 240, 0.16, 'triangle', 0.1);
  }
  update(dt){
    this.hinge.rotation.x += IKAR.Utils.clamp((this.open ? -1.85 : 0) - this.hinge.rotation.x, -dt * 2.4, dt * 2.4);
  }
};

/* ═══ АПТЕЧКА: три заряда лечения ═══ */
IKAR.MedStation = class MedStation extends IKAR.Interactable {
  constructor(game, x, y, z){
    super(game, new THREE.Vector3(x, y, z), 1.8, 'аптечка — использовать');
    this.uses = 3;
    this.enabled = () => this.uses > 0;   // пустая аптечка не подсвечивается
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xe4e9ee, roughness: 0.5 }));
    cab.position.set(x, y, z); game.shipG.add(cab);
    const cr1 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.4, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x330d10, emissive: 0xff4455, emissiveIntensity: 0.9 }));
    cr1.position.set(x + 0.1, y, z); game.shipG.add(cr1);
    const cr2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x330d10, emissive: 0xff4455, emissiveIntensity: 0.9 }));
    cr2.position.set(x + 0.1, y, z); game.shipG.add(cr2);
    this.highlight(cab);
    this.cab = cab;
  }
  act(){
    if (this.uses <= 0){ this.game.hud.toast('Аптечка пуста', 'warn', 2000); return; }
    this.uses--;
    this.game.player.heal(35);
    this.game.hud.toast('Аптечка: здоровье восстановлено (осталось зарядов: ' + this.uses + ')', 'ok', 2800);
    this.game.sound.blip(880, 1180, 0.18);
    if (this.uses === 0) this.game.hud.toast('Аптечка пуста — пополните на станции', 'warn', 3000);
  }
  /* пустая аптечка перестаёт подсвечиваться */
  get available(){ return this.uses > 0; }
};

/* ═══ СКАФАНДР НА СТОЙКЕ: надеть — шлем появится на голове ═══ */
IKAR.SuitStand = class SuitStand extends IKAR.Interactable {
  constructor(game, x, z){
    super(game, new THREE.Vector3(x, 1.2, z), 1.8, 'скафандр — надеть/снять');
    const S = game.suitMat;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8), game.hull.matPipe);
    pole.position.y = 0.95; this.group.add(pole);
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.28), S);
    this.torso.position.y = 1.3; this.group.add(this.torso);
    this.helm = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), S);
    this.helm.position.y = 1.72; this.group.add(this.helm);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.3),
      new THREE.MeshStandardMaterial({ color: 0xe8863a, roughness: 0.6 }));
    stripe.position.y = 1.12; this.group.add(stripe);
    this.group.position.set(x, 0, z);
    game.shipG.add(this.group);
    this.takeFloor(x - 0.4, z - 0.3, x + 0.4, z + 0.3);
    this.highlight(this.torso, this.helm);
  }
  act(){ this.game.player.toggleSuit(); }
};

/* ═══ ЭКРАН НА СТЕНЕ КОРИДОРА: карта отсеков / статус / журнал ═══ */
IKAR.WallScreen = class WallScreen extends IKAR.Interactable {
  constructor(game, x, y, z){
    super(game, new THREE.Vector3(x, y, z), 2.0, 'экран — следующая страница');
    this.page = 0;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256; this.canvas.height = 160;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.redraw();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.16, 1.66), game.hull.matWallDark);
    frame.position.set(x + 0.05, y, z); game.shipG.add(frame);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.0), new THREE.MeshBasicMaterial({ map: this.tex }));
    scr.rotation.y = -Math.PI / 2; scr.position.set(x, y, z); game.shipG.add(scr);
    this.highlight(frame);
  }
  act(){
    this.page = (this.page + 1) % 3;
    this.redraw();
    this.tex.needsUpdate = true;
    this.game.hud.toast(['Экран: карта отсеков', 'Экран: статус систем', 'Экран: бортовой журнал'][this.page], 'info', 1800);
    this.game.sound.blip(700, 940, 0.15);
  }
  redraw(){
    const g = this.canvas.getContext('2d');
    const power = this.game.powerGrid;
    const fuel = this.game.flight ? this.game.flight.state.fuel : 100;
    const suit = this.game.player ? this.game.player.state.suit : false;
    g.fillStyle = '#04101c'; g.fillRect(0, 0, 256, 160);
    g.strokeStyle = '#123252'; g.lineWidth = 2; g.strokeRect(1, 1, 254, 158);
    g.fillStyle = '#59d6ff'; g.font = '700 12px monospace';
    if (this.page === 0){
      g.fillText('КАРТА ОТСЕКОВ', 12, 20);
      const rects = [[14, 34, 60, 26, 'КАБ'], [84, 34, 40, 110, 'КОР'], [14, 68, 60, 24, 'МЕД'], [14, 98, 60, 20, 'К1'], [14, 124, 60, 20, 'К2'], [130, 34, 50, 30, 'РЕАК'], [130, 72, 40, 26, 'ШЛЗ'], [130, 106, 50, 38, 'ГРУЗ']];
      for (const [x, y, w, h, t] of rects){
        g.strokeStyle = '#2a4a74'; g.strokeRect(x, y, w, h);
        g.fillStyle = '#7e95ba'; g.font = '8px monospace'; g.fillText(t, x + 4, y + 12);
      }
      g.fillStyle = '#ffb347'; g.beginPath(); g.arc(104, 130, 4, 0, IKAR.Utils.TAU); g.fill();
    } else if (this.page === 1){
      g.fillText('СТАТУС СИСТЕМ', 12, 20);
      g.font = '10px monospace';
      const rows = [['РЕАКТОР', power.reactorOn ? 'АКТИВЕН' : 'ОСТАНОВЛЕН'], ['ПИТАНИЕ', Math.round(power.power) + '%'], ['O2', '100%'], ['КОРПУС', '100%'], ['ТОПЛИВО', Math.round(fuel) + '%'], ['СКАФАНДР', suit ? 'НАДЕТ' : 'СНЯТ']];
      rows.forEach(([a, b], i) => {
        g.fillStyle = '#7e95ba'; g.fillText(a, 14, 44 + i * 17);
        g.fillStyle = b === 'АКТИВЕН' || b === 'НАДЕТ' ? '#3dff8a' : b === 'ОСТАНОВЛЕН' ? '#ff4d5e' : '#e9f2ff';
        g.fillText(b, 130, 44 + i * 17);
      });
    } else {
      g.fillText('БОРТОВОЙ ЖУРНАЛ · ИКАР-7', 12, 20);
      g.font = '9px monospace'; g.fillStyle = '#7e95ba';
      const lines = ['СМЕНА 214 · КУРС К АВРОРЕ', 'РЕАКТОР: ТИХИЙ ХОД 98%', 'СТЫКОВКА С МЕРИДИАНОМ-9', 'ПЛАНИРУЕТСЯ ЧЕРЕЗ 14 Ч', 'ЭКИПИРАЖ: 3 ЧЕЛ.', 'ПСИХ-КОНТРОЛЬ: НОРМА', 'ПОГОДА НА АВРОРЕ: ШТОРМ', 'В ЮЖНОМ ПОЛУШАРИИ'];
      lines.forEach((l, i) => g.fillText(l, 14, 42 + i * 15));
    }
  }
};

/* ═══ КАРТА ЗВЁЗД В КАБИНЕ: вид сектора и вид системы ═══ */
IKAR.StarMap = class StarMap extends IKAR.Interactable {
  constructor(game, x, y, z){
    super(game, new THREE.Vector3(x, 1.6, z), 2.2, 'карта звёзд — сменить режим');
    this.view = 0;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256; this.canvas.height = 128;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.redraw();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.9, 0.08), game.hull.matWallDark);
    frame.position.set(x, y, z + 0.04); game.shipG.add(frame);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.7), new THREE.MeshBasicMaterial({ map: this.tex }));
    scr.rotation.y = Math.PI; scr.position.set(x, y, z - 0.02);
    game.shipG.add(scr);
    this.highlight(frame);
  }
  act(){
    this.view = (this.view + 1) % 2;
    this.redraw();
    this.tex.needsUpdate = true;
    this.game.hud.toast(this.view ? 'Карта: система Гелиоса' : 'Карта: сектор Авроры', 'info', 1800);
    this.game.sound.blip(700, 940, 0.15);
  }
  redraw(){
    const g = this.canvas.getContext('2d');
    const rng = IKAR.Utils.rng;
    g.fillStyle = '#020810'; g.fillRect(0, 0, 256, 128);
    if (this.view === 0){
      for (let i = 0; i < 130; i++){
        g.fillStyle = `rgba(180,210,255,${0.3 + rng() * 0.6})`;
        g.fillRect(rng() * 256, rng() * 128, 1.4, 1.4);
      }
      g.strokeStyle = 'rgba(89,214,255,.35)'; g.beginPath();
      g.moveTo(20, 100); g.quadraticCurveTo(120, 20, 230, 70); g.stroke();
      g.fillStyle = '#ffb347'; g.beginPath(); g.arc(60, 56, 5, 0, IKAR.Utils.TAU); g.fill();
      g.fillStyle = '#59d6ff'; g.beginPath(); g.arc(190, 64, 7, 0, IKAR.Utils.TAU); g.fill();
      g.font = '9px monospace'; g.fillStyle = '#7e95ba';
      g.fillText('АВРОРА', 176, 82); g.fillText('ГЕЛИОС-9', 30, 48);
      g.fillStyle = '#3dff8a'; g.fillText('ИКАР-7', 120, 40);
    } else {
      g.fillStyle = '#ffb347'; g.beginPath(); g.arc(128, 64, 10, 0, IKAR.Utils.TAU); g.fill();
      g.strokeStyle = 'rgba(89,214,255,.5)';
      [26, 44, 60].forEach(r => { g.beginPath(); g.ellipse(128, 64, r, r * 0.42, 0, 0, IKAR.Utils.TAU); g.stroke(); });
      g.fillStyle = '#59d6ff'; g.beginPath(); g.arc(128 + 44, 64 - 19, 5, 0, IKAR.Utils.TAU); g.fill();
      g.fillStyle = '#3dff8a'; g.fillRect(128 + 58, 64 + 8, 4, 4);
      g.font = '9px monospace'; g.fillStyle = '#7e95ba';
      g.fillText('АВРОРА · 1 орбита', 14, 118);
      g.fillText('МЕРИДИАН-9', 150, 22);
    }
  }
};

/* ═══════════════════════════════════════════════════════════════════
   БРИГАДА ОБУСТРОЙСТВА — расставляет всё оборудование и мебель
   по отсекам корабля. Именно отсюда складывается «жилой» облик.
   ═══════════════════════════════════════════════════════════════════ */
IKAR.Outfitter = class Outfitter {
  constructor(game){
    const G = game.shipG, H = game.hull;
    this.game = game;

    /* ── КАБИНА: кресло пилота, консоли штурмана и инженера, карта звёзд ── */
    new IKAR.PilotSeat(game, 0, -16.5);
    this.console(game, 0, -18.4, 3.4, 0.8, 1.1, 0, 3);
    this.seatSmall(game, -3.3, -16, -0.5);
    this.seatSmall(game, 3.3, -16, 0.5);
    this.console(game, -6.3, -18.2, 0.75, 3.0, 1.1, Math.PI / 2, 2);
    this.console(game, 6.3, -18.2, 0.75, 3.0, 1.1, -Math.PI / 2, 2);
    new IKAR.StarMap(game, -3.4, 1.85, -12.1);
    new IKAR.BlinkLight(game, -6.85, 2.2, -16, 0x3dff8a, 1.3);
    new IKAR.BlinkLight(game, 6.85, 2.2, -16, 0xffa040, 2.6);

    /* ── МЕДОТСЕК: кушетка, аптечка с тремя зарядами, кардиомонитор ── */
    this.couch(game, -8.6, -9.5);
    this.med = new IKAR.MedStation(game, -9.28, 1.55, -6.5);
    const mon = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.5), new THREE.MeshBasicMaterial({ map: IKAR.TextureShop.ecg() }));
    mon.position.set(-6.2, 1.7, -10.85); G.add(mon);
    const monF = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.07), H.matWallDark);
    monF.position.set(-6.2, 1.7, -10.9); G.add(monF);
    new IKAR.BlinkLight(game, -5.4, 2.3, -10.8, 0x3dff8a, 3.4);
    new IKAR.TableUnit(game, -4.9, -9.0);

    /* ── КАЮТА 1 И КАЮТА 2: койки, шкафчики, столы с личными вещами ── */
    new IKAR.Bunk(game, -8.6, 1.8, 'z');
    new IKAR.Locker(game, -3.0, -0.55);
    new IKAR.TableUnit(game, -4.6, 5.0);
    new IKAR.Bunk(game, -8.6, 15.2, 'z');
    new IKAR.Locker(game, -3.0, 9.55);
    new IKAR.TableUnit(game, -4.6, 11.2);
    const mug2 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 12),
      new THREE.MeshStandardMaterial({ color: 0x59d6ff, roughness: 0.5 }));
    mug2.position.set(-2.6, 1.0, 16.4); G.add(mug2);

    /* ── ИНЖЕНЕРНЫЙ ОТСЕК: реактор, вентиль, консоли, трубы ── */
    this.reactor = new IKAR.ReactorUnit(game, 7.2, -3);
    new IKAR.ValveUnit(game, 11.85, 1.25, -6.5);
    this.console(game, 4.2, -9.55, 1.9, 0.6, 1.0, 0, 2);
    this.console(game, 9.8, -9.55, 1.9, 0.6, 1.0, 0, 2);
    const engPipe = (x, y, r) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 13, 10), H.matPipe);
      m.rotation.x = Math.PI / 2; m.position.set(x, y, -3); G.add(m);
    };
    engPipe(11.7, 2.7, 0.15); engPipe(11.7, 2.45, 0.09);
    new IKAR.Crate(game, 3.3, -8.0, 0.9);
    new IKAR.Crate(game, 10.6, 2.6, 0.8);

    /* ── ШЛЮЗ: скафандр на стойке, полка со шлемами, пульт шлюза ── */
    this.suit = new IKAR.SuitStand(game, 6.6, 11.2);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.4), H.matFrame);
    shelf.position.set(4.2, 1.6, 6.25); G.add(shelf);
    [3.9, 4.5].forEach(hx => {
      const hs = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), game.suitMat);
      hs.position.set(hx, 1.78, 6.25); G.add(hs);
    });
    /* пульт с тремя кнопками — тоже открывает внешнюю дверь */
    const panel3 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 0.42), H.matWallDark);
    panel3.position.set(7.85, 1.45, 7.2); G.add(panel3);
    [[0x3dff8a, 1.62], [0xffb347, 1.45], [0xff4455, 1.28]].forEach(([col, y]) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12),
        new THREE.MeshStandardMaterial({ color: 0x11140f, emissive: col, emissiveIntensity: 0.9 }));
      b.rotation.z = Math.PI / 2;
      b.position.set(7.78, y, 7.2); G.add(b);
    });
    const outerBtn = new IKAR.Interactable(game, new THREE.Vector3(7.7, 1.45, 7.2), 1.8, 'шлюз — цикл двери');
    outerBtn.act = () => game.airlockDoor.act();
    outerBtn.highlight(panel3);

    /* ── ГРУЗОВОЙ ОТСЕК: штабеля ящиков, стеллаж, кран, платформа ── */
    [[4.4, 16.9, 1.15], [5.5, 17.5, 0.9], [3.6, 18.3, 0.95], [8.3, 24.5, 1.2], [9.4, 25.0, 0.95], [6.8, 25.2, 1.0]]
      .forEach(([x, z, s]) => new IKAR.Crate(game, x, z, s));
    this.rack(game, 6.5, 14.6);
    const cranePost = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.1, 10), H.matPipe);
    cranePost.position.set(11.2, 1.55, 17.5); G.add(cranePost);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 10), H.matPipe);
    boom.rotation.z = Math.PI / 2; boom.position.set(9.6, 2.95, 17.5); G.add(boom);
    const trolley = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.25), H.matFrame);
    trolley.position.set(8.2, 2.85, 17.5); G.add(trolley);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 6), H.matWallDark);
    cable.position.set(8.2, 2.25, 17.5); G.add(cable);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 8, 14), H.matPipe);
    hook.position.set(8.2, 1.66, 17.5); G.add(hook);
    H.colliders.push({ x1: 11.0, z1: 17.3, x2: 11.4, z2: 17.7 });
    const plat = new THREE.Mesh(new THREE.BoxGeometry(3, 0.12, 3), H.hazardMat);
    plat.position.set(8.8, 0.06, 20.6); G.add(plat);
    new IKAR.OpenCrate(game, 7.0, 22.6, 1.3, 'блок питания «С-12», плазменный предохранитель');
    new IKAR.OpenCrate(game, 10.2, 20.4, 1.1, 'рационы и вода — 12 суток');

    /* ── СПАЛЬНИ: четыре койки в ряд, тумбочки-шкафчики, приглушённый свет ── */
    [20.9, 23.4, 25.9, 28.4].forEach(z => new IKAR.Bunk(game, -8.6, z, 'x'));
    new IKAR.Locker(game, -6.6, 29.5); new IKAR.Locker(game, -5.5, 29.5); new IKAR.Locker(game, -4.4, 29.5);

    /* ── ЭКРАН НА СТЕНЕ КОРИДОРА ── */
    new IKAR.WallScreen(game, 2.26, 1.7, 16.5);
  }

  /* вспомогательные расстановщики мебели */
  console(game, x, z, w, d, h, ry, screens){
    const c = new IKAR.ConsoleUnit(game, x, z, w, d, h, ry, screens);
    return c;
  }
  seatSmall(game, x, z, ry){
    const g = new THREE.Group();
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.35, 12), game.hull.matWallDark);
    ped.position.y = 0.17; g.add(ped);
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.55),
      new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.8 }));
    cushion.position.y = 0.42; g.add(cushion);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.8 }));
    back.position.set(0, 0.75, 0.28); back.rotation.x = 0.14; g.add(back);
    [-0.32, 0.32].forEach(ax => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.5), game.hull.matWallDark);
      arm.position.set(ax, 0.52, 0); g.add(arm);
    });
    g.position.set(x, 0, z); g.rotation.y = ry;
    game.shipG.add(g);
    game.hull.colliders.push({ x1: x - 0.42, z1: z - 0.42, x2: x + 0.42, z2: z + 0.42 });
  }
  couch(game, x, z){
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.45, 1.9),
      new THREE.MeshStandardMaterial({ color: 0x3a5566, roughness: 0.8 }));
    base.position.y = 0.25; g.add(base);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.7, 1.9), game.hull.matWallDark);
    back.position.set(-0.35, 0.75, 0); g.add(back);
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xcfd6dd, roughness: 0.9 }));
    pillow.position.set(-0.1, 0.56, -0.6); g.add(pillow);
    g.position.set(x, 0, z);
    game.shipG.add(g);
    game.hull.colliders.push({ x1: x - 0.6, z1: z - 0.95, x2: x + 0.6, z2: z + 0.95 });
    const exam = new IKAR.Interactable(game, new THREE.Vector3(x, 0.7, z), 1.8, 'кушетка — осмотр');
    exam.act = () => {
      game.hud.toast('Осмотр: признаков цинги нет. Витамины — в аптечке.', 'ok', 2600);
      game.sound.blip(520, 700, 0.15);
    };
    exam.highlight(base);
  }
  rack(game, x, z){
    const G = game.shipG;
    [x - 2.5, x, x + 2.5].forEach(px => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 0.08), game.hull.matPipe);
      post.position.set(px, 1.3, z); G.add(post);
    });
    [0.8, 1.5, 2.2].forEach(sy => {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.06, 0.7), game.hull.matFrame);
      sh.position.set(x, sy, z); G.add(sh);
      for (let i = 0; i < 3; i++){
        const bx = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.45), game.crateMat);
        bx.position.set(x - 1.9 + i * 1.9 + IKAR.Utils.rng() * 0.3, sy + 0.25, z);
        G.add(bx);
      }
    });
    game.hull.colliders.push({ x1: x - 2.6, z1: z - 0.4, x2: x + 2.6, z2: z + 0.4 });
  }
};
