/* ═══════════════════════════════════════════════════════════════════
   ЭКРАНЫ И ПРИБОРЫ — весь интерфейс на экране игрока.

   Hud       — панели по углам: состояние систем, схема корабля с вашей
               точкой, подсказки «что можно сделать рядом», самочувствие,
               пульт пилота и радар в полёте, всплывающие сообщения,
               затемнение при отдыхе, загрузочный экран.

   Interactor— «рука на плече»: следит, к чему вы подошли, подсвечивает
               объект и показывает подсказку «E — действие».
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

IKAR.Hud = class Hud {
  constructor(){
    const ids = ['view','roomName','stReactor','stPower','hintList','mapC','stState','stHp','hpFill','stSp','spFill','stSuit',
      'pilotHud','pilotRadar','pSpd','pThrust','pCourse','pPitch','pFuel','pTemp','pShield','pDist','radarC',
      'hintE','hudBC','hudBL','hudBR','toasts','fade','boot','bootMsg','sndBtn'];
    this.el = {};
    ids.forEach(id => this.el[id] = document.getElementById(id));
    this.acc = 1;          // накопитель «тика» интерфейса (обновляем панели 8 раз в секунду)
    this.mapAcc = 0;
  }
  boot(msg){ this.el.bootMsg.textContent = msg; }
  hideBoot(){
    this.el.boot.classList.add('hide');
    setTimeout(() => { if (this.el.boot.parentNode) this.el.boot.remove(); }, 900);
  }
  /* всплывающее сообщение о событии */
  toast(msg, kind = 'info', dur = 3000){
    const t = document.createElement('div');
    t.className = 'toast t-' + kind;
    t.textContent = msg;
    this.el.toasts.appendChild(t);
    requestAnimationFrame(() => t.classList.add('on'));
    setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.remove(), 350); }, dur);
    while (this.el.toasts.children.length > 4) this.el.toasts.firstChild.remove();
  }
  /* затемнение при отдыхе */
  fade(on){ this.el.fade.classList.toggle('on', on); }
  /* подсказка «E — действие» у объекта */
  showHint(text){ this.el.hintE.textContent = 'E — ' + text; this.el.hintE.classList.remove('hidden'); }
  hideHint(){ this.el.hintE.classList.add('hidden'); }
  /* скафандр в статусе */
  setSuit(on){
    this.el.stSuit.textContent = on ? 'НАДЕТ' : 'СНЯТ';
    this.el.stSuit.classList.toggle('ok', on);
  }
  /* смена набора панелей: ходьба ↔ кресло пилота */
  setPilotMode(on){
    this.el.pilotHud.classList.toggle('hidden', !on);
    this.el.pilotRadar.classList.toggle('hidden', !on);
    this.el.hudBL.classList.toggle('hidden', on);
    this.el.hudBR.classList.toggle('hidden', on);
    this.el.hudBC.innerHTML = on
      ? '<b>W/S</b> — тяга · <b>A/D</b> — курс · <b>↑/↓</b> — тангаж · <b>Q/E</b> — крен (E коротко — встать)'
      : '<b>WASD / ЦЫФВ</b> — идти · <b>E</b> — взаимодействовать · <b>МЫШЬ</b> — обзор · <b>КОЛЕСО</b> — камера';
  }

  /* левый низ: список действий рядом */
  updateHints(game){
    const lines = [];
    if (game.mode === 'pilot'){
      lines.push('<b>E</b> коротко — встать с кресла');
      lines.push('<b>E</b> удерживать — крен вправо, <b>Q</b> — влево');
      lines.push('<b>␣</b> — аварийный стоп');
    } else {
      const near = game.interactor.list
        .filter(it => !it.enabled || it.enabled())
        .map(it => ({ it, d: Math.hypot(game.player.state.x - it.pos.x, game.player.state.z - it.pos.z) }))
        .filter(o => o.d < 5.5)
        .sort((a, b) => a.d - b.d)
        .slice(0, 3);
      for (const o of near) lines.push('<b>E</b> — ' + o.it.label);
      lines.push('Двери открываются автоматически при подходе');
    }
    this.el.hintList.innerHTML = lines.map(l => '<div class="hintline">▸ ' + l + '</div>').join('');
  }

  /* левый верх + правый низ: системы корабля и самочувствие */
  updateSystems(game){
    const room = game.hull.roomAt(game.player.state.x, game.player.state.z);
    this.el.roomName.textContent = room.n;
    const sr = this.el.stReactor;
    const on = game.powerGrid.reactorOn;
    sr.textContent = on ? 'АКТИВЕН' : 'ОСТАНОВЛЕН';
    sr.classList.toggle('ok', on); sr.classList.toggle('bad', !on);
    this.el.stPower.textContent = Math.round(game.powerGrid.power);
    this.el.stState.textContent = game.mode === 'pilot' ? 'У ПУЛЬТА' : (game.player.state.moving ? 'ИДУ' : 'СТОЮ');
    this.el.stHp.textContent = Math.round(game.player.state.health);
    this.el.hpFill.style.width = game.player.state.health + '%';
    this.el.stSp.textContent = Math.round(game.player.state.stam);
    this.el.spFill.style.width = game.player.state.stam + '%';
  }

  /* пульт пилота */
  updatePilot(game){
    const st = game.flight.state;
    this.el.pSpd.textContent = Math.round(st.speed);
    const thr = Math.round(st.speed / IKAR.Config.flight.maxSpeed * 100);
    this.el.pThrust.textContent = 'ТЯГА ' + thr + '%';
    this.el.pThrust.style.color = thr > 2 ? '#3dff8a' : '#59d6ff';
    this.el.pCourse.textContent = String(game.flight.heading()).padStart(3, '0') + '°';
    const pd = game.flight.pitchDeg();
    this.el.pPitch.textContent = (pd >= 0 ? '+' : '') + pd + '°';
    this.el.pFuel.textContent = Math.round(st.fuel);
    this.el.pTemp.textContent = Math.round(st.temp);
    this.el.pShield.textContent = Math.round(st.shield);
    this.el.pDist.textContent = IKAR.Utils.fmtKm(Math.max(0, game.space.distTo(new THREE.Vector3(...IKAR.Config.space.planet.pos)) - IKAR.Config.space.planet.r)) + ' КМ';
    this.drawRadar(game);
  }

  /* ── схема корабля: отсеки, двери, ваша точка и направление взгляда ── */
  drawMap(game){
    const c = this.el.mapC, g = c.getContext('2d');
    const W = c.width, H = c.height, s = IKAR.Config.map.scale;
    g.clearRect(0, 0, W, H);
    const ox = (W - 23 * s) / 2 + 10 * s, oy = 25 * s;
    const px = x => ox + x * s, py = z => oy + z * s;
    const p = game.player.state;
    const cur = game.hull.roomAt(p.x, p.z);
    for (const r of game.hull.sections){
      const x = px(r.x1), y = py(r.z1), w = (r.x2 - r.x1) * s, h = (r.z2 - r.z1) * s;
      g.fillStyle = r === cur ? 'rgba(89,214,255,.14)' : 'rgba(10,18,34,.6)';
      g.fillRect(x, y, w, h);
      g.strokeStyle = r === cur ? '#59d6ff' : '#2a4a74';
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, w, h);
      if (w > 34 && h > 12){
        g.fillStyle = r === cur ? '#9fdcff' : '#5a739c';
        g.font = '7px monospace'; g.textAlign = 'center';
        g.fillText(r.s, x + w / 2, y + h / 2 + 2);
      }
    }
    g.textAlign = 'left';
    g.fillStyle = '#ffb347'; g.font = '7px monospace';
    g.fillText('НОС ▲', px(-2), py(-24.7));
    for (const d of game.hull.doors){
      g.fillStyle = d.t > 0.5 ? '#3dff8a' : '#ffb347';
      if (d.axis === 'x') g.fillRect(px(d.cx) - 3, py(d.cz) - 1.5, 6, 3);
      else g.fillRect(px(d.cx) - 1.5, py(d.cz) - 3, 3, 6);
    }
    const mx = px(p.x), my = py(p.z);
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 4);
    g.strokeStyle = 'rgba(255,179,71,' + (0.8 - pulse * 0.5) + ')';
    g.beginPath(); g.arc(mx, my, 4 + pulse * 4, 0, IKAR.Utils.TAU); g.stroke();
    g.fillStyle = '#ffb347';
    g.beginPath(); g.arc(mx, my, 3.2, 0, IKAR.Utils.TAU); g.fill();
    g.strokeStyle = '#ffb347'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(mx, my);
    g.lineTo(mx + Math.sin(p.yaw) * 9, my + Math.cos(p.yaw) * 9);
    g.stroke();
  }

  /* ── радар: планета, звезда и станция относительно курса корабля ── */
  drawRadar(game){
    const c = this.el.radarC, g = c.getContext('2d');
    const W = c.width, H = c.height, cx = W / 2, cy = H / 2;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(3,8,16,.85)'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(42,74,116,.8)';
    [22, 44, 66].forEach(r => { g.beginPath(); g.arc(cx, cy, r, 0, IKAR.Utils.TAU); g.stroke(); });
    g.beginPath(); g.moveTo(cx, 6); g.lineTo(cx, H - 6); g.moveTo(6, cy); g.lineTo(W - 6, cy); g.stroke();
    const sweep = game.time * 1.6;
    g.strokeStyle = 'rgba(89,214,255,.5)';
    g.beginPath(); g.moveTo(cx, cy);
    g.lineTo(cx + Math.sin(sweep) * 66, cy - Math.cos(sweep) * 66); g.stroke();
    const blip = (key, color, rad) => {
      const cfg = IKAR.Config.space[key];
      const dist = game.space.distTo(new THREE.Vector3(...cfg.pos));
      game.flight.euler.set(game.flight.state.pitch, game.flight.state.yaw, game.flight.state.roll);
      this._q = this._q || new THREE.Quaternion();
      this._q.setFromEuler(game.flight.euler).invert();
      this._rv = this._rv || new THREE.Vector3();
      this._rv.copy(cfg.pos).add(game.space.root.position);
      this._rv.applyQuaternion(this._q);
      const ang = Math.atan2(this._rv.x, -this._rv.z);
      const r = Math.min(66, 66 * Math.log10(1 + dist) / Math.log10(1 + 7000));
      const bx = cx + Math.sin(ang) * r, by = cy - Math.cos(ang) * r;
      g.fillStyle = color;
      g.beginPath(); g.arc(bx, by, rad, 0, IKAR.Utils.TAU); g.fill();
    };
    blip('planet', '#59d6ff', 4);
    blip('star', '#ffb347', 3.4);
    blip('station', '#3dff8a', 2.6);
    g.fillStyle = '#e9f2ff';
    g.beginPath(); g.moveTo(cx, cy - 6); g.lineTo(cx - 4, cy + 4); g.lineTo(cx + 4, cy + 4); g.fill();
  }

  /* обновление интерфейса — 8 раз в секунду, чтобы не мерцало */
  update(game, dt){
    this.acc += dt;
    if (this.acc < 0.12) return;
    this.acc = 0;
    this.updateSystems(game);
    if (game.mode === 'pilot') this.updatePilot(game);
    this.updateHints(game);
    this.drawMap(game);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   ВЗАИМОДЕЙСТВИЕ: подсветка ближайшего объекта и подсказка «E — …»
   ═══════════════════════════════════════════════════════════════════ */
IKAR.Interactor = class Interactor {
  constructor(game){
    this.game = game;
    this.list = [];          // всё, с чем можно взаимодействовать
    this.current = null;     // к чему вы сейчас ближе всего
    this._pulse = new THREE.Color(0x8fdfff);
  }
  register(it){ this.list.push(it); }
  /* добавить взаимодействие «на месте» (кушетка, планшет, кнопка шлюза) */
  add(pos, r, label, meshes, act, enabled){
    const it = new IKAR.Interactable(this.game, pos, r, label);
    it.act = act;
    if (enabled) it.enabled = enabled;
    if (meshes) it.highlight(...meshes);
    return it;
  }
  /* найти ближайший доступный объект */
  scan(){
    let best = null, bd = 1e9;
    if (this.game.mode === 'walk'){
      const p = this.game.player.state;
      for (const it of this.list){
        if (it.enabled && !it.enabled()) continue;
        const d = Math.hypot(p.x - it.pos.x, p.z - it.pos.z);
        if (d < it.r && d < bd){ bd = d; best = it; }
      }
    }
    this.current = best;
    if (best && this.game.mode === 'walk') this.game.hud.showHint(best.label);
    else this.game.hud.hideHint();
  }
  /* подсветка: объект «дышит» голубым, пока вы рядом */
  update(){
    const pulse = 0.5 + 0.5 * Math.sin(this.game.time * 5);
    for (const it of this.list){
      if (!it.mats) continue;
      const on = it === this.current && this.game.mode === 'walk';
      for (const h of it.mats){
        if (!h.m) continue;
        if (h.m.emissive && h.em){
          if (on){ h.m.emissive.setHex(0x59d6ff); h.m.emissiveIntensity = 0.35 + 0.45 * pulse; }
          else { h.m.emissive.copy(h.em); h.m.emissiveIntensity = h.ei; }
        } else if (h.col){
          if (on) h.m.color.copy(h.col).lerp(this._pulse, 0.45 + 0.25 * pulse);
          else h.m.color.copy(h.col);
        }
      }
    }
  }
};
