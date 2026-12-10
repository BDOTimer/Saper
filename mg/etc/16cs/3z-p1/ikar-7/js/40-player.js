/* ═══════════════════════════════════════════════════════════════════
   ЧЕЛОВЕК НА БОРТУ — вы. Виден целиком со спины: голова, плечи,
   спина с ранцем, руки, ноги. Ходит, поворачивается в сторону
   движения, устаёт и отдыхает, лечится аптечкой, надевает скафандр
   (шлем появляется на голове) и садится в кресло пилота.

   PlayerCharacter — само тело и самочувствие.
   Movement        — ходьба и честные столкновения: сквозь стены,
                     мебель и закрытые двери пройти нельзя.
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

IKAR.PlayerCharacter = class PlayerCharacter {
  constructor(game, shipG){
    this.game = game;
    this.state = {
      x: 0, z: 8,            // где стоите (старт — в коридоре у кормы)
      yaw: 0,                // куда повёрнуты корпусом
      phase: 0,              // «такт» шагов
      health: 100,           // здоровье — восполняется аптечкой
      stam: 100,             // силы — тратятся в пути, отдыхают на койке
      suit: false,           // скафандр: надет ли
      moving: false          // идёте или стоите (для надписи в статусе)
    };
    this.stepT = 0;
    this.group = new THREE.Group();
    shipG.add(this.group);
    this.buildBody();
    this.group.position.set(this.state.x, 0, this.state.z);
  }
  where(){ return { x: this.state.x, z: this.state.z }; }

  /* ── сборка тела: комбинезон, ранец с маячком, шлем в запасе ── */
  buildBody(){
    const mSuit = new THREE.MeshStandardMaterial({ color: 0x5b6d80, roughness: 0.75, metalness: 0.08 });
    const mDark = new THREE.MeshStandardMaterial({ color: 0x242b33, roughness: 0.8, metalness: 0.15 });
    const mAcc = new THREE.MeshStandardMaterial({ color: 0xd8823c, roughness: 0.6 });
    const mSkin = new THREE.MeshStandardMaterial({ color: 0xd8a886, roughness: 0.7 });
    const mHair = new THREE.MeshStandardMaterial({ color: 0x2c2620, roughness: 0.9 });
    const mPack = new THREE.MeshStandardMaterial({ color: 0x39434d, roughness: 0.7, metalness: 0.2 });
    this.bodyG = new THREE.Group();
    this.group.add(this.bodyG);
    /* ноги с ботинками — двигаются при ходьбе */
    this.legL = new THREE.Group(); this.legL.position.set(-0.115, 0.84, 0); this.bodyG.add(this.legL);
    const thL = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.8, 0.18), mSuit); thL.position.y = -0.4; this.legL.add(thL);
    const btL = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.13, 0.27), mDark); btL.position.set(0, -0.78, 0.04); this.legL.add(btL);
    this.legR = new THREE.Group(); this.legR.position.set(0.115, 0.84, 0); this.bodyG.add(this.legR);
    const thR = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.8, 0.18), mSuit); thR.position.y = -0.4; this.legR.add(thR);
    const btR = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.13, 0.27), mDark); btR.position.set(0, -0.78, 0.04); this.legR.add(btR);
    /* корпус с молнией и ремнём */
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.27), mSuit); torso.position.y = 1.13; this.bodyG.add(torso);
    const zip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.02), mAcc); zip.position.set(0, 1.13, 0.145); this.bodyG.add(zip);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.07, 0.29), mDark); belt.position.y = 0.86; this.bodyG.add(belt);
    /* ранец за спиной с янтарным маячком — видно с камера-спины */
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.15), mPack); pack.position.set(0, 1.16, -0.21); this.bodyG.add(pack);
    const packLamp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
    packLamp.position.set(0.1, 1.34, -0.295); this.bodyG.add(packLamp);
    /* плечи и руки с перчатками */
    const shL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.2), mAcc); shL.position.set(-0.3, 1.36, 0); this.bodyG.add(shL);
    const shR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.2), mAcc); shR.position.set(0.3, 1.36, 0); this.bodyG.add(shR);
    this.armL = new THREE.Group(); this.armL.position.set(-0.3, 1.33, 0); this.bodyG.add(this.armL);
    const upL = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.6, 0.13), mSuit); upL.position.y = -0.3; this.armL.add(upL);
    const glL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.15), mDark); glL.position.set(0, -0.65, 0.02); this.armL.add(glL);
    this.armR = new THREE.Group(); this.armR.position.set(0.3, 1.33, 0); this.bodyG.add(this.armR);
    const upR = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.6, 0.13), mSuit); upR.position.y = -0.3; this.armR.add(upR);
    const glR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.15), mDark); glR.position.set(0, -0.65, 0.02); this.armR.add(glR);
    /* голова с волосами */
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 10), mDark); neck.position.y = 1.46; this.bodyG.add(neck);
    this.headG = new THREE.Group(); this.headG.position.y = 1.56; this.bodyG.add(this.headG);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 14), mSkin); this.headG.add(face);
    this.hair = new THREE.Mesh(new THREE.SphereGeometry(0.163, 18, 14), mHair);
    this.hair.scale.set(1, 0.92, 1.02); this.hair.position.z = -0.028; this.headG.add(this.hair);
    /* шлем скафандра — появляется, когда надели скафандр */
    this.helmet = new THREE.Group(); this.headG.add(this.helmet); this.helmet.visible = false;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.215, 20, 16),
      new THREE.MeshStandardMaterial({ color: 0xcfe0f2, roughness: 0.25, metalness: 0.3, transparent: true, opacity: 0.3 }));
    this.helmet.add(dome);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.1, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x0b1420, roughness: 0.2, metalness: 0.6 }));
    visor.position.set(0, 0.02, 0.185); this.helmet.add(visor);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 8, 20), mAcc);
    ring.rotation.x = Math.PI / 2; ring.position.y = -0.16; this.helmet.add(ring);
  }

  /* ── поза «сижу в кресле»: корпус ниже, ноги вперёд, руки к пульту ── */
  poseSit(){
    this.bodyG.position.y = -0.17;
    this.legL.rotation.x = this.legR.rotation.x = -1.38;
    this.armL.rotation.x = this.armR.rotation.x = -0.85;
  }
  /* ── поза «стоя» ── */
  poseStand(){
    this.bodyG.position.y = 0;
    this.legL.rotation.x = this.legR.rotation.x = 0;
    this.armL.rotation.x = this.armR.rotation.x = 0;
  }
  /* ── переместить персонажа (старт, выход из кресла) ── */
  place(x, z, yaw){
    this.state.x = x; this.state.z = z; this.state.yaw = yaw;
    this.group.position.set(x, 0, z);
    this.group.rotation.y = yaw;
  }

  /* ── скафандр: шлем надевается или убирается ── */
  toggleSuit(){
    this.state.suit = !this.state.suit;
    this.helmet.visible = this.state.suit;
    this.hair.visible = !this.state.suit;
    this.game.hud.setSuit(this.state.suit);
    this.game.hud.toast(this.state.suit ? 'Скафандр надет · шлем загерметизирован' : 'Скафандр снят', this.state.suit ? 'ok' : 'info', 2600);
    this.game.sound.blip(this.state.suit ? 500 : 400, this.state.suit ? 760 : 300, 0.2, 'square', 0.07);
  }
  /* ── аптечка ── */
  heal(n){ this.state.health = Math.min(100, this.state.health + n); }
  /* ── отдых: силы полные, чуть подлечился ── */
  rest(){
    this.state.stam = 100;
    this.state.health = Math.min(100, this.state.health + 12);
  }

  /* ── анимация тела: шаг, покачивание, возвращение в позу покоя ── */
  animate(dt, moving){
    const s = this.state;
    this.group.position.set(s.x, 0, s.z);
    this.group.rotation.y = s.yaw;
    if (moving){
      const sw = Math.sin(s.phase) * 0.55;
      this.legL.rotation.x = sw; this.legR.rotation.x = -sw;
      this.armL.rotation.x = -sw * 0.75; this.armR.rotation.x = sw * 0.75;
      this.bodyG.position.y = Math.abs(Math.sin(s.phase)) * 0.045;
    } else {
      const k = dt * 8;
      this.legL.rotation.x = IKAR.Utils.lerp(this.legL.rotation.x, 0, k);
      this.legR.rotation.x = IKAR.Utils.lerp(this.legR.rotation.x, 0, k);
      this.armL.rotation.x = IKAR.Utils.lerp(this.armL.rotation.x, 0, k);
      this.armR.rotation.x = IKAR.Utils.lerp(this.armR.rotation.x, 0, k);
      this.bodyG.position.y = IKAR.Utils.lerp(this.bodyG.position.y, 0, k);
    }
  }
};

/* ═══════════════════════════════════════════════════════════════════
   ХОДЬБА И СТОЛКНОВЕНИЯ. Направление шага берётся оттуда, куда
   вы смотрите мышью. Каждый шаг проверяется о все «габариты»
   корабля: стены, мебель, закрытые двери. Силы тратятся в пути
   и восстанавливаются, когда вы стоите.
   ═══════════════════════════════════════════════════════════════════ */
IKAR.Movement = class Movement {
  constructor(game){ this.game = game; }

  /* «толкает» круг персонажа из всех прямоугольников, с которыми он пересёкся */
  resolve(px, pz, colliders){
    const C = IKAR.Config.walk, R = C.radius, R2 = R * R;
    let x = px, z = pz;
    for (let k = 0; k < 2; k++){
      for (const c of colliders){
        if (c.door && c.door.passable) continue;                                  // открытая дверь пропускает
        if (c.y0 !== undefined && c.y0 > C.headHeight) continue;                  // перемычки выше роста — можно пройти под
        const cx = IKAR.Utils.clamp(x, c.x1, c.x2), cz = IKAR.Utils.clamp(z, c.z1, c.z2);
        const dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
        if (d2 < R2){
          if (d2 > 1e-8){
            const dd = Math.sqrt(d2), push = (R - dd) / dd;
            x += dx * push; z += dz * push;
          } else {
            const l = x - c.x1, r = c.x2 - x, t = z - c.z1, b = c.z2 - z;
            const m = Math.min(l, r, t, b);
            if (m === l) x = c.x1 - R; else if (m === r) x = c.x2 + R;
            else if (m === t) z = c.z1 - R; else z = c.z2 + R;
          }
        }
      }
    }
    return [x, z];
  }

  update(dt){
    const game = this.game, s = game.player.state, C = IKAR.Config.walk;
    const moving = game.mode === 'walk' && !game.sleeping;
    if (!moving || game.sleeping){
      s.moving = false;
      game.player.animate(dt, false);
      return;
    }
    const ix = (game.input.keys.has('d') ? 1 : 0) - (game.input.keys.has('a') ? 1 : 0);
    const iz = (game.input.keys.has('w') ? 1 : 0) - (game.input.keys.has('s') ? 1 : 0);
    if (ix || iz){
      const len = Math.hypot(ix, iz);
      const spd = C.speed * (s.stam > 1 ? 1 : C.tired);
      const o = game.camera.orbit;
      /* «вперёд» — это то, куда вы смотрите */
      const fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw);
      const rx = Math.cos(o.yaw), rz = -Math.sin(o.yaw);
      const mx = (fx * iz / len + rx * ix / len) * spd * dt;
      const mz = (fz * iz / len + rz * ix / len) * spd * dt;
      const [nx, nz] = this.resolve(s.x + mx, s.z + mz, game.hull.colliders);
      s.x = nx; s.z = nz;
      s.yaw = IKAR.Utils.lerpAngle(s.yaw, Math.atan2(mx, mz), dt * 10);
      s.phase += dt * 6.6;
      s.moving = true;
      s.stam = Math.max(0, s.stam - dt * C.stamDrain);
      this.stepT -= dt;
      if (this.stepT <= 0){ game.sound.step(); this.stepT = 0.42; }
    } else {
      s.moving = false;
      s.stam = Math.min(100, s.stam + dt * C.stamRegen);
    }
    game.player.animate(dt, s.moving);
  }
};
