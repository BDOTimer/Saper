/* ═══════════════════════════════════════════════════════════════════
   ПИЛОТИРОВАНИЕ — поведение корабля в полёте.

   W — тяга (корабль разгоняется), S — тормоз, A/D — курс,
   ↑/↓ — тангаж (нос вверх/вниз), Q и удержание E — крен в стороны,
   ␣ — аварийный стоп. Корабль расходует топливо и греется.
   Звёзды и пыль проносятся мимо окон, планета приближается.
   Автоматика не даст врезаться: у планеты, звезды и станции корабль
   сбросит тягу.

   Важно: без запущенного реактора тяги нет — двигатель молчит.
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

IKAR.FlightModel = class FlightModel {
  constructor(game){
    this.game = game;
    this.state = {
      yaw: 0, pitch: 0, roll: 0,   // положение корабля в космосе
      speed: 0,                    // текущая скорость, м/с
      fuel: 100,                   // топливо
      temp: 22,                    // температура двигателя
      shield: 100                  // щиты — всегда в норме
    };
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this.dir = new THREE.Vector3();
    this.prevSpace = new THREE.Vector3();
    this.noFuelToastAt = -9;
  }

  /* курс «на компасе» — для прибора пилота */
  heading(){
    return ((Math.round(-this.state.yaw * 180 / Math.PI) % 360) + 360) % 360;
  }
  pitchDeg(){ return Math.round(this.state.pitch * 180 / Math.PI); }

  update(dt){
    const game = this.game, st = this.state, F = IKAR.Config.flight, s = game.space;
    /* вне кресла корабль плавно останавливается */
    if (game.mode !== 'pilot'){
      st.speed = Math.max(0, st.speed - dt * 8);
      return;
    }
    const keys = game.input.keys;
    const rollIn = (keys.has('q') ? -1 : 0) + (game.input.eRolling ? 1 : 0);
    const yawIn = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
    const pitchIn = (keys.has('up') ? 1 : 0) - (keys.has('down') ? 1 : 0);
    let thrIn = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);

    /* реактор остановлен — тяги нет, только торможение */
    if (!game.powerGrid.reactorOn && thrIn > 0){
      thrIn = 0;
      if (game.time - this.noFuelToastAt > 4){
        this.noFuelToastAt = game.time;
        game.hud.toast('Реактор остановлен — тяги нет. Запустите реактор (E у колонны).', 'err', 3000);
      }
    }

    st.roll += rollIn * F.rollRate * dt;
    if (!rollIn) st.roll *= Math.exp(-F.rollDamp * dt);   // крен сам выравнивается
    st.yaw -= yawIn * F.yawRate * dt;
    st.pitch = IKAR.Utils.clamp(st.pitch + pitchIn * F.pitchRate * dt, -F.pitchMax, F.pitchMax);

    if (thrIn > 0 && st.fuel > 0) st.speed = Math.min(F.maxSpeed, st.speed + F.accel * dt);
    else if (thrIn < 0) st.speed = Math.max(0, st.speed - F.brake * dt);
    else st.speed = Math.max(0, st.speed - F.coast * dt);

    st.fuel = Math.max(0, st.fuel - dt * (F.fuelBase + F.fuelBurn * st.speed / F.maxSpeed));
    st.temp = IKAR.Utils.lerp(st.temp, F.tempBase + F.tempMax * Math.pow(st.speed / F.maxSpeed, 1.1), dt * 0.5);
    st.shield = 100;

    /* куда летим и на сколько сдвигается космос вокруг корабля */
    this.euler.set(st.pitch, st.yaw, st.roll);
    this.dir.set(0, 0, -1).applyEuler(this.euler);
    this.prevSpace.copy(s.root.position);
    s.root.position.addScaledVector(this.dir, -st.speed * dt);

    /* автоматика безопасности: не даём подлететь вплотную */
    if (s.distTo(new THREE.Vector3(...IKAR.Config.space.planet.pos)) < IKAR.Config.space.planet.r + IKAR.Config.space.clearPlanet){
      s.root.position.copy(this.prevSpace); st.speed = 0;
      game.hud.toast('Стоп! Планета слишком близко — автоматика сбросила тягу', 'err', 2800);
    }
    if (s.distTo(new THREE.Vector3(...IKAR.Config.space.star.pos)) < IKAR.Config.space.star.r + IKAR.Config.space.clearStar){
      s.root.position.copy(this.prevSpace); st.speed = 0;
      game.hud.toast('Перегрев! Слишком близко к звезде', 'err', 2800);
    }
    if (s.distTo(new THREE.Vector3(...IKAR.Config.space.station.pos)) < IKAR.Config.space.clearStation){
      s.root.position.copy(this.prevSpace); st.speed = 0;
      game.hud.toast('Стоп! Станция на траверзе', 'err', 2400);
    }

    /* движение космоса мимо окон */
    const dx = -this.dir.x * st.speed * dt, dy = -this.dir.y * st.speed * dt, dz = -this.dir.z * st.speed * dt;
    s.shift(dx, dy, dz, st.speed > 0.5);
  }
};
