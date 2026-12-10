/* ═══════════════════════════════════════════════════════════════
   ВИД ИЗ КАБИНЫ
   Космос за стеклом: звёзды поворачиваются вместе с вашим курсом,
   тангажом и креном; пыль несётся навстречу на скорости; ЭОС-9
   растёт из точки в огромный полосатый шар с пурпурным кольцом.
   Прицел, шкала курса и ромб цели говорят, куда лететь. Метеориты
   прочерчивают небо за миг до удара — вы успеваете ахнуть.
   ═══════════════════════════════════════════════════════════════ */
IKAR.CockpitRenderer = class CockpitRenderer extends IKAR.ViewRenderer {
  constructor(ctx) {
    super(ctx);
    this.stars = [];
    for (let i = 0; i < 340; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      this.stars.push({ x: r * Math.cos(a), y: u, z: r * Math.sin(a), b: .3 + Math.random() * .7, s: Math.random() < .12 ? 2 : 1 });
    }
    this.dust = [];
    for (let i = 0; i < 60; i++) this.dust.push({ x: (Math.random() * 2 - 1) * 7, y: (Math.random() * 2 - 1) * 5, z: 2 + Math.random() * 38 });
    this.zoom = 1;
  }

  render(dt, game) {
    const c = this.ctx, w = this.w, h = this.h, f = game.systems.flight;
    const yaw = f.heading * Math.PI / 180, pit = f.pitch * Math.PI / 180, rol = f.roll * Math.PI / 180;
    const focal = h * 1.05 * this.zoom;

    // базис камеры: куда смотрит нос корабля
    const r0 = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
    const f0 = { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) };
    const fw = { x: f0.x * Math.cos(pit), y: Math.sin(pit), z: f0.z * Math.cos(pit) };
    const up0 = { x: -f0.x * Math.sin(pit), y: Math.cos(pit), z: -f0.z * Math.sin(pit) };
    const rt = { x: r0.x * Math.cos(rol) + up0.x * Math.sin(rol), y: up0.y * Math.sin(rol), z: r0.z * Math.cos(rol) + up0.z * Math.sin(rol) };
    const up = { x: up0.x * Math.cos(rol) - r0.x * Math.sin(rol), y: up0.y * Math.cos(rol), z: up0.z * Math.cos(rol) - r0.z * Math.sin(rol) };
    const proj = v => {
      const cz = v.x * fw.x + v.y * fw.y + v.z * fw.z;
      if (cz <= 0.03) return null;
      return { x: w / 2 + (v.x * rt.x + v.y * rt.y + v.z * rt.z) / cz * focal,
               y: h / 2 - (v.x * up.x + v.y * up.y + v.z * up.z) / cz * focal, z: cz };
    };

    // ── глубокий космос ──
    const bg = c.createRadialGradient(w * .3, h * .2, 0, w * .5, h * .5, h);
    bg.addColorStop(0, '#0a1226'); bg.addColorStop(.6, '#050a16'); bg.addColorStop(1, '#03060d');
    c.fillStyle = bg; c.fillRect(0, 0, w, h);

    // ── звёзды: на скорости вытягиваются в штрихи — вы чувствуете разгон ──
    const streak = f.speed / 120 * 7;
    for (const s of this.stars) {
      const p = proj(s); if (!p) continue;
      const tw = .75 + .25 * Math.sin(game.animTime * 2 + s.x * 40);
      c.fillStyle = `rgba(215,230,247,${(s.b * tw).toFixed(2)})`;
      if (streak > 1.5) {
        const dx = (p.x - w / 2) / focal * streak, dy = (p.y - h / 2) / focal * streak;
        c.fillRect(p.x - dx, p.y - dy, Math.max(1, Math.abs(dx) + s.s), Math.max(1, Math.abs(dy) + s.s * .5));
      } else c.fillRect(p.x, p.y, s.s, s.s);
    }

    // ── ЭОС-9: растёт по мере сближения, с атмосферой и кольцом ──
    const pd = f.planetDir, pp = proj(pd);
    const pr = Math.max(5, Math.min(h * 1.1, 2600 / Math.max(40, f.distance) * 13));
    if (pp) {
      c.globalCompositeOperation = 'lighter';
      const glow = c.createRadialGradient(pp.x, pp.y, pr * .6, pp.x, pp.y, pr * 1.8);
      glow.addColorStop(0, 'rgba(63,217,255,.25)'); glow.addColorStop(1, 'rgba(63,217,255,0)');
      c.fillStyle = glow; c.fillRect(pp.x - pr * 2, pp.y - pr * 2, pr * 4, pr * 4);
      c.globalCompositeOperation = 'source-over';
      c.save(); c.translate(pp.x, pp.y); c.rotate(-rol * .4);
      c.strokeStyle = 'rgba(255,90,209,.5)'; c.lineWidth = Math.max(1.5, pr * .07);
      c.beginPath(); c.ellipse(0, 0, pr * 1.7, pr * .45, -.35, 0, 7); c.stroke();
      c.restore();
      const sph = c.createRadialGradient(pp.x - pr * .35, pp.y - pr * .35, pr * .1, pp.x, pp.y, pr);
      sph.addColorStop(0, '#7dffc9'); sph.addColorStop(.5, '#1fd07a'); sph.addColorStop(.85, '#0b5a3c'); sph.addColorStop(1, '#062018');
      c.fillStyle = sph; c.beginPath(); c.arc(pp.x, pp.y, pr, 0, 7); c.fill();
      c.save(); c.beginPath(); c.arc(pp.x, pp.y, pr, 0, 7); c.clip();
      c.fillStyle = 'rgba(6,32,24,.5)';
      for (let i = -2; i <= 2; i++) c.fillRect(pp.x - pr, pp.y + i * pr * .3 - pr * .05, pr * 2, pr * .1);
      c.restore();
      // ромб цели и подпись дальности
      c.strokeStyle = '#ffb02e'; c.lineWidth = 1.5;
      const d = pr + 12;
      c.beginPath(); c.moveTo(pp.x, pp.y - d); c.lineTo(pp.x + d, pp.y); c.lineTo(pp.x, pp.y + d); c.lineTo(pp.x - d, pp.y); c.closePath(); c.stroke();
      c.fillStyle = '#ffd97a'; c.font = `${Math.max(9, h * .022)}px monospace`; c.textAlign = 'center';
      c.fillText(`${IKAR.Config.PLANET.name} · ${Math.round(f.distance)} м`, pp.x, pp.y - d - 6);
    } else {
      // цель за кадром — стрелка на краю подсказывает, куда довернуть
      const side = ((pd.x * rt.x + pd.y * rt.y + pd.z * rt.z) > 0) ? 1 : -1;
      c.fillStyle = '#ffb02e'; c.font = `${h * .04}px monospace`; c.textAlign = 'center';
      c.fillText(side > 0 ? 'ЦЕЛЬ →' : '← ЦЕЛЬ', side > 0 ? w - 60 : 60, h / 2);
    }

    // ── встречная пыль: чистое ощущение скорости ──
    c.fillStyle = 'rgba(160,200,235,.5)';
    for (const d of this.dust) {
      d.z -= (2 + f.speed * .16) * dt;
      if (d.z < .5) { d.z = 40; d.x = (Math.random() * 2 - 1) * 7; d.y = (Math.random() * 2 - 1) * 5; }
      const sx = w / 2 + d.x / d.z * focal, sy = h / 2 - d.y / d.z * focal;
      const len = Math.min(14, (2 + f.speed * .16) * dt / d.z * focal);
      c.globalAlpha = Math.min(.6, 2 / d.z);
      c.fillRect(sx, sy, 1.5, Math.max(1, len));
    }
    c.globalAlpha = 1;

    // ── метеориты: росчерк, затем вспышка удара ──
    for (const m of game.mission.meteors) {
      const tx = m.tx * w, ty = m.ty * h;
      if (!m.hit) {
        const k = Math.min(1, (game.simTime - m.bornAt) / Math.max(.1, m.impactAt - m.bornAt));
        const ex = tx + Math.cos(m.edge) * w, ey = ty + Math.sin(m.edge) * h;
        const x = ex + (tx - ex) * k, y = ey + (ty - ey) * k;
        c.strokeStyle = 'rgba(255,200,120,.9)'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(x - (tx - ex) * .06, y - (ty - ey) * .06); c.lineTo(x, y); c.stroke();
      } else if (m.flash > 0) {
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = `rgba(255,176,46,${(m.flash * .7).toFixed(2)})`;
        c.beginPath(); c.arc(tx, ty, (1 - m.flash) * 40 + 6, 0, 7); c.fill();
        c.globalCompositeOperation = 'source-over';
      }
    }

    this._cockpit(c, w, h, f, game, rol, pit);
  }

  /** Рама кабины, прицел, шкала курса и лестница тангажа — ваше рабочее место. */
  _cockpit(c, w, h, f, game, rol, pit) {
    c.save(); c.translate(w / 2, h / 2); c.rotate(-rol);
    c.strokeStyle = 'rgba(63,217,255,.75)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-16, 0); c.lineTo(-5, 0); c.moveTo(5, 0); c.lineTo(16, 0);
    c.moveTo(0, -12); c.lineTo(0, -4); c.stroke();
    c.strokeStyle = 'rgba(63,217,255,.35)';
    for (const deg of [-20, -10, 10, 20]) {
      const y = (f.pitch - deg) * h * .012;
      c.beginPath(); c.moveTo(-46, y); c.lineTo(-18, y); c.moveTo(18, y); c.lineTo(46, y); c.stroke();
    }
    c.restore();

    // шкала курса сверху
    c.fillStyle = 'rgba(7,13,24,.8)'; c.fillRect(w / 2 - 110, 8, 220, 26);
    c.strokeStyle = '#233a55'; c.strokeRect(w / 2 - 110, 8, 220, 26);
    c.font = '10px monospace'; c.textAlign = 'center';
    for (let d = -45; d <= 45; d += 15) {
      let hd = Math.round((f.heading + d) / 15) * 15 % 360; if (hd < 0) hd += 360;
      const x = w / 2 + (hd - f.heading + 540) % 360 - 180 ? 0 : 0; // (метка ниже считается напрямую)
      const rel = ((hd - f.heading + 540) % 360) - 180;
      if (Math.abs(rel) > 50) continue;
      const xx = w / 2 + rel * 2.1;
      c.fillStyle = '#7e95b4'; c.fillRect(xx, 12, 1, 5);
      if (hd % 30 === 0) { c.fillStyle = '#d7e6f7'; c.fillText(String(hd).padStart(3, '0'), xx, 30); }
    }
    c.fillStyle = '#ffb02e'; c.fillRect(w / 2 - 1, 8, 2, 8);

    // индикатор сближения: зелёный — летим К планете
    const good = f.align > 0.92;
    c.fillStyle = good ? '#43ff9e' : (f.align > 0.5 ? '#ffb02e' : '#ff4257');
    c.font = '11px monospace';
    c.fillText(good ? '◈ СБЛИЖЕНИЕ' : '◈ КУРС НЕ НА ЦЕЛЬ', w / 2, 50);

    // силуэт приборной доски: янтарь тяги и краснота перегрева
    const heat = Math.min(1, Math.max(0, (f.temp - 60) / 60));
    c.fillStyle = '#070d18';
    c.beginPath(); c.moveTo(0, h); c.lineTo(0, h * .86); c.lineTo(w * .2, h * .93);
    c.lineTo(w * .8, h * .93); c.lineTo(w, h * .86); c.lineTo(w, h); c.closePath(); c.fill();
    c.strokeStyle = `rgba(${63 + heat * 190},${217 - heat * 150},${255 - heat * 170},.6)`;
    c.beginPath(); c.moveTo(0, h * .86); c.lineTo(w * .2, h * .93); c.lineTo(w * .8, h * .93); c.lineTo(w, h * .86); c.stroke();
    for (let i = 0; i < 8; i++) {
      const on = (Math.sin(game.animTime * 3 + i * 1.7) > 0);
      c.fillStyle = i < f.thrust / 13 ? '#ffb02e' : (on ? '#1a7f9c' : '#12203a');
      c.fillRect(w * .3 + i * w * .05, h * .955, w * .028, 4);
    }
    // боковые стойки кабины
    c.fillStyle = 'rgba(7,13,24,.9)';
    c.beginPath(); c.moveTo(0, 0); c.lineTo(w * .07, 0); c.lineTo(0, h * .5); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(w, 0); c.lineTo(w * .93, 0); c.lineTo(w, h * .5); c.closePath(); c.fill();
  }
};