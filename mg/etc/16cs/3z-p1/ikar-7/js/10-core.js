/* ═══════════════════════════════════════════════════════════════════
   ФУНДАМЕНТ — базовые классы, из которых собран весь корабль.

   Entity        — любая «вещь на сцене»: мебель, приборы, декор.
                   Умеет стоять на месте, регистрировать свои габариты
                   (чтобы персонаж не проходил сквозь неё) и оживать
                   каждый кадр (update).

   Interactable  — «вещь, с которой можно взаимодействовать»: когда
                   персонаж рядом, она подсвечивается, внизу экрана
                   появляется подсказка «E — что произойдёт», а нажатие
                   E выполняет её действие (act).

   BlinkLight    — маленький мигающий индикатор на стенах и приборах.

   PowerGrid     — электросеть корабля: от реактора зависят питание,
                   яркость света и гул. Остановил реактор — корабль
                   погрузился в полумрак резервного питания.
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

/* Базовая сущность сцены */
IKAR.Entity = class Entity {
  constructor(game){
    this.game = game;              // капитанский мостик — связь со всем миром
    this.group = new THREE.Group();// контейнер всех деталей этой вещи
    this.colliders = [];           // «габариты» — что блокирует персонажа
    if (this.game) this.game.entities.push(this);
  }
  /* прикрепить вещь к родителю (корпусу корабля или космосу) */
  addTo(parent){ parent.add(this.group); return this; }
  /* занять место на полу: персонаж обойдёт этот прямоугольник */
  takeFloor(x1, z1, x2, z2){
    const c = { x1, z1, x2, z2 };
    this.colliders.push(c);
    if (this.game) this.game.hull.colliders.push(c);
    return c;
  }
  /* каждый кадр жизни корабля */
  update(dt){}
};

/* Взаимодействие по клавише E */
IKAR.Interactable = class Interactable extends IKAR.Entity {
  constructor(game, pos, radius, label){
    super(game);
    this.pos = pos;        // точка, к которой нужно подойти
    this.r = radius;       // с какого расстояния доступно
    this.label = label;    // текст подсказки: «E — …» (для игрока)
    this.mats = [];        // какие поверхности подсвечивать
    if (this.game) this.game.interactor.register(this);
  }
  /* что произойдёт при нажатии E — переопределяется в наследниках */
  act(){}
  /* перечислить детали, которые будут подсвечиваться при близости */
  highlight(...meshes){
    this.mats = meshes.map(m => {
      const mat = m.material;
      return { m: mat, em: mat.emissive ? mat.emissive.clone() : null, ei: mat.emissiveIntensity !== undefined ? mat.emissiveIntensity : 1, col: mat.color ? mat.color.clone() : null };
    });
    return this;
  }
};

/* Мигающий индикатор на стене или приборе */
IKAR.BlinkLight = class BlinkLight extends IKAR.Entity {
  constructor(game, x, y, z, color, speed){
    super(game);
    this.mat = new THREE.MeshBasicMaterial({ color });
    this.base = new THREE.Color(color);
    this.ph = Math.random() * 6;
    this.sp = speed || 2.2;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), this.mat);
    m.position.set(x, y, z);
    this.group.add(m);
  }
  update(dt){
    const on = Math.sin(this.game.time * this.sp + this.ph) > 0.55;
    if (this.kind === 'em') this.mat.emissiveIntensity = on ? 1 : 0.15;
    else this.mat.color.copy(this.base).multiplyScalar(on ? 1 : 0.15);
  }
};

/* Мигающий маячок с собственным свечением (маяк станции) */
IKAR.BeaconLight = class BeaconLight extends IKAR.BlinkLight {
  constructor(game, x, y, z, color, speed){
    super(game, x, y, z, color, speed);
    this.kind = 'em';
    this.mat = new THREE.MeshStandardMaterial({ color: 0x220a0e, emissive: color, emissiveIntensity: 1.0, fog: false });
    this.group.children[0].material = this.mat;
    this.base = new THREE.Color(1, 0.3, 0.35);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   ЭЛЕКТРОСЕТЬ КОРАБЛЯ — «сердце и свет».
   Реактор даёт питание: лампы горят ярко, приборы гудят.
   Остановил реактор — питание садится, свет меркнет до резервного.
   ═══════════════════════════════════════════════════════════════════ */
IKAR.PowerGrid = class PowerGrid {
  constructor(game){
    this.game = game;
    this.reactorOn = true;       // реактор: активен ли
    this.power = 100;            // текущее питание, %
    this.lightP = 1;             // множитель яркости всего света
    this.lamps = [];             // все лампы корабля
    this.strips = [];            // все светящиеся полосы и приборы
    this.coreMat = null;         // «плазма» реактора (регистрирует реактор)
    this.reactorLight = null;    // сияние реакторного зала
  }
  registerLamp(pl, base){ this.lamps.push({ pl, base }); }
  registerStrip(mat, base){ this.strips.push({ m: mat, base: new THREE.Color(base) }); }
  /* нажал E у реактора: пуск / остановка */
  toggle(){
    this.reactorOn = !this.reactorOn;
    this.game.sound.blip(this.reactorOn ? 90 : 200, this.reactorOn ? 220 : 60, 0.5, 'triangle', 0.14);
    this.game.sound.hiss(0.8, 0.1);
    this.game.hud.toast(this.reactorOn ? 'Реактор запущен · питание восстанавливается' : 'Реактор остановлен · корабль на резервном питании', this.reactorOn ? 'ok' : 'warn', 3400);
    return this.reactorOn;
  }
  update(dt){
    const C = IKAR.Config.power;
    this.power = this.reactorOn
      ? Math.min(100, this.power + dt * C.recover)
      : Math.max(C.floor, this.power - dt * C.drain);
    this.lightP = IKAR.Utils.lerp(this.lightP, 0.3 + 0.7 * this.power / 100, dt * 2);
    /* плавно меняем яркость всей сцены от состояния питания */
    if (this.game.ambLight) this.game.ambLight.intensity = 0.42 + 0.5 * this.lightP;
    if (this.game.hemiLight) this.game.hemiLight.intensity = 0.34 + 0.4 * this.lightP;
    for (const l of this.lamps) l.pl.intensity = l.base * this.lightP;
    for (const s of this.strips) s.m.color.copy(s.base).multiplyScalar(0.35 + 0.65 * this.lightP);
    if (this.coreMat) this.coreMat.emissiveIntensity = IKAR.Utils.lerp(this.coreMat.emissiveIntensity, this.reactorOn ? 2.4 : 0.12, dt * 2);
    if (this.reactorLight) this.reactorLight.intensity = IKAR.Utils.lerp(this.reactorLight.intensity, this.reactorOn ? 6 : 0.4, dt * 2);
  }
};
