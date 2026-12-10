/* ═══════════════════════════════════════════════════════════════════
   ВЗГЛЯД ИГРОКА — куда и как смотрит камера.

   ХОДЬБА: камера летает вокруг персонажа на Orbit-нити (мышь —
   поворот, колесо — приближение). Камера честно прячется за стены:
   если между вами и ней стена, она подтягивается ближе.

   КРЕСЛО ПИЛОТА: камера пересаживается в кабину — вид через
   лобовое стекло на планету, голова и руки перед глазами.
   Мышь оглядывает кабину.

   Все переезды камеры — плавные, с разгоном и торможением.
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

IKAR.CameraDirector = class CameraDirector {
  constructor(game, camera){
    this.game = game;
    this.camera = camera;
    const O = IKAR.Config.orbit;
    this.orbit = { yaw: O.yaw, pitch: O.pitch, dist: O.dist };  // «нить» камеры при ходьбе
    this.seatYaw = 0; this.seatPitch = 0;                       // оглядывание кабины мышью
    this.trans = null;                                          // плавный переезд
    this.lookTgt = new THREE.Vector3(0, 1.3, 8);
    this.ray = new THREE.Raycaster();
    this._v1 = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._v3 = new THREE.Vector3();
  }

  /* место камеры в кабине (в «локальных» координатах корабля) */
  seatCamPos(){
    const S = IKAR.Config.seat;
    return new THREE.Vector3(Math.sin(this.seatYaw) * 1.45, S.camHeight + this.seatPitch * 1.05, S.z + Math.cos(this.seatYaw) * S.camBack);
  }
  seatCamTgt(){
    const S = IKAR.Config.seat;
    return new THREE.Vector3(Math.sin(this.seatYaw) * -7, S.lookHeight + this.seatPitch * 4.2, S.lookAheadZ);
  }

  /* плавный переезд камеры: from → to, с плавным «дотягиванием» взгляда */
  startTransition(fromP, fromT, toP, toT, dur, done){
    this.trans = { t: 0, dur, fromP, fromT, toP, toT, done };
  }

  /* мышь во время ходьбы: вращение камеры вокруг персонажа */
  rotateOrbit(dx, dy){
    const O = IKAR.Config.orbit;
    this.orbit.yaw -= dx * 0.0042;
    this.orbit.pitch = IKAR.Utils.clamp(this.orbit.pitch + dy * 0.0042, O.minPitch, O.maxPitch);
  }
  /* мышь в кресле: оглядывание кабины */
  rotateSeat(dx, dy){
    this.seatYaw = IKAR.Utils.clamp(this.seatYaw - dx * 0.0035, -1.3, 1.3);
    this.seatPitch = IKAR.Utils.clamp(this.seatPitch + dy * 0.0035, -0.4, 0.55);
  }
  /* колесо: приближение/отдаление */
  zoom(delta){
    const O = IKAR.Config.orbit;
    this.orbit.dist = IKAR.Utils.clamp(this.orbit.dist * Math.exp(delta * 0.0009), O.minDist, O.maxDist);
  }

  /* куда встанет камера при ходьбе (учитывая стены) */
  walkCamPos(out){
    const p = this.game.player.state;
    const head = out.set(p.x, 1.38, p.z);
    this.game.shipG.localToWorld(head);
    const cp = Math.cos(this.orbit.pitch), sp = Math.sin(this.orbit.pitch);
    const dir = this._v2.set(Math.sin(this.orbit.yaw) * cp, sp, Math.cos(this.orbit.yaw) * cp);
    let d = this.orbit.dist;
    this.ray.set(head, dir);
    this.ray.far = d;
    const hits = this.ray.intersectObjects(this.game.hull.occluders, false);
    if (hits.length) d = Math.max(0.7, hits[0].distance - 0.3);   // камера прячется за стену
    const pos = this._v3.copy(head).addScaledVector(dir, d);
    pos.y = IKAR.Utils.clamp(pos.y, 0.35, 2.62);                  // не под потолок и не под палубу
    return { head, pos };
  }

  update(dt){
    const cam = this.camera, game = this.game;
    game.shipG.updateMatrixWorld(true);

    /* плавный переезд (посадка/вставание) */
    if (this.trans){
      const tr = this.trans;
      tr.t += dt / tr.dur;
      const k = IKAR.Utils.smoothstep(0, 1, IKAR.Utils.clamp(tr.t, 0, 1));
      cam.position.lerpVectors(tr.fromP, tr.toP(), k);
      this._v1.lerpVectors(tr.fromT, tr.toT(), k);
      cam.lookAt(this._v1);
      this.lookTgt.copy(this._v1);
      if (tr.t >= 1){ this.trans = null; if (tr.done) tr.done(); }
      return;
    }

    if (game.mode === 'pilot'){
      /* камера в кресле: наклоняется вместе с корпусом (локально) */
      cam.position.copy(game.shipG.localToWorld(this.seatCamPos()));
      cam.lookAt(game.shipG.localToWorld(this.seatCamTgt()));
      return;
    }

    /* ходьба: облёт персонажа */
    const { head, pos } = this.walkCamPos(this._v1);
    cam.position.copy(pos);
    cam.lookAt(head);
    this.lookTgt.copy(head);
  }
};
