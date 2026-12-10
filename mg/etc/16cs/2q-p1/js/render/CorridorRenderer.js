/* ═══════════════════════════════════════════════════════════════
   ВАШИ ГЛАЗА В КОРИДОРЕ
   Превращает план палубы в живой вид от первого лица: стальные
   переборки, циановое дыхание реакторных стен, янтарная разметка
   склада, звёзды в иллюминаторах кокпита. Предметы стоят на своих
   местах и честно заслоняются стенами. Пока вы в меню — камера
   медленно дрейфует по коридору, как сон вахтенного.
   ═══════════════════════════════════════════════════════════════ */
IKAR.CorridorRenderer = class CorridorRenderer extends IKAR.ViewRenderer {
  constructor(ctx) {
    super(ctx);
    this.zbuf = new Float32Array(0);
    // Палитры стен: 32 ступени затемнения на тип — быстро и фосфорно
    this.base = { '#': [42, 61, 92], C: [8, 12, 26], R: [16, 42, 54], A: [44, 56, 78], B: [48, 40, 38] };
    this.palettes = {};
    for (const k in this.base) {
      this.palettes[k] = []; this.palettes[k + 'd'] = [];
      for (let i = 0; i < 32; i++) {
        const f = i / 31, [r, g, b] = this.base[k];
        this.palettes[k].push(`rgb(${r * f | 0},${g * f | 0},${b * f | 0})`);
        this.palettes[k + 'd'].push(`rgb(${r * f * .5 | 0},${g * f * .5 | 0},${b * f * .5 | 0})`);
      }
    }
  }

  resize(w, h) { super.resize(w, h); this.zbuf = new Float32Array(w); }

  render(dt, game, cam) {
    const c = this.ctx, w = this.w, h = this.h;
    const px = cam.x, py = cam.y, ang = cam.angle;
    const dirX = Math.cos(ang), dirY = Math.sin(ang);
    const planeLen = Math.tan((cam.fov || 1.15) / 2);
    const planeX = -dirY * planeLen, planeY = dirX * planeLen;
    const horizon = h / 2 + (cam.pitch || 0) * h * 0.33 + (cam.bob || 0);
    const map = game.ship.map, t = game.animTime;

    // ── потолок и пол: холодная глубина сверху, светлая палуба снизу ──
    let g = c.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, '#04060c'); g.addColorStop(1, '#0b1526');
    c.fillStyle = g; c.fillRect(0, 0, w, Math.max(0, horizon));
    g = c.createLinearGradient(0, horizon, 0, h);
    g.addColorStop(0, '#0a1120'); g.addColorStop(1, '#182741');
    c.fillStyle = g; c.fillRect(0, Math.max(0, horizon), w, h);

    // ── стены: луч на каждый столбик экрана ──
    for (let x = 0; x < w; x++) {
      const cx = 2 * x / w - 1;
      const rdx = dirX + planeX * cx, rdy = dirY + planeY * cx;
      let mx = Math.floor(px), my = Math.floor(py);
      const ddx = Math.abs(1 / (rdx || 1e-9)), ddy = Math.abs(1 / (rdy || 1e-9));
      const sx = rdx < 0 ? -1 : 1, sy = rdy < 0 ? -1 : 1;
      let sdx = (rdx < 0 ? px - mx : mx + 1 - px) * ddx;
      let sdy = (rdy < 0 ? py - my : my + 1 - py) * ddy;
      let side = 0, type = '#', guard = 0;
      while (guard++ < 64) {
        if (sdx < sdy) { sdx += ddx; mx += sx; side = 0; } else { sdy += ddy; my += sy; side = 1; }
        const cell = map.wallAt(mx + .5, my + .5);
        if (cell !== 0 && cell !== '.') { type = cell; break; }
      }
      const dist = side === 0 ? (mx - px + (1 - sx) / 2) / (rdx || 1e-9) : (my - py + (1 - sy) / 2) / (rdy || 1e-9);
      const perp = Math.max(0.05, dist);
      this.zbuf[x] = perp;
      const lineH = h / perp;
      const y0 = horizon - lineH / 2;
      let wallX = side === 0 ? py + perp * rdy : px + perp * rdx;
      wallX -= Math.floor(wallX);

      const shade = Math.max(0, Math.min(31, Math.round((1 - perp / 15) * (side ? 24 : 31))));
      c.fillStyle = this.palettes[type][shade];
      c.fillRect(x, y0, 1, lineH);

      // швы панелей — корабль собран из плит, и это видно
      if (wallX < 0.04 || wallX > 0.96) { c.fillStyle = this.palettes[type + 'd'][shade]; c.fillRect(x, y0, 1, lineH); }

      // фирменное свечение каждого отсека
      if (type === 'R') {
        c.globalAlpha = (0.45 + 0.35 * Math.sin(t * 3 + wallX * 6)) * Math.min(1, 1.4 - perp / 12);
        c.fillStyle = '#3fd9ff'; c.fillRect(x, y0 + lineH * 0.6, 1, Math.max(1, lineH * 0.05));
        c.globalAlpha = 1;
      } else if (type === 'A' && Math.floor(wallX * 10) % 2 === 0) {
        c.fillStyle = this.palettes.A[Math.min(31, shade + 6)];
        c.fillStyle = shade > 8 ? '#8a5c12' : '#3a2606';
        c.fillRect(x, y0 + lineH * 0.82, 1, lineH * 0.12);
      } else if (type === 'B') {
        c.globalAlpha = Math.min(1, 1.3 - perp / 10);
        c.fillStyle = '#43ff9e'; c.fillRect(x, y0 + lineH * 0.3, 1, Math.max(1, lineH * 0.02));
        c.globalAlpha = 1;
      } else if (type === 'C') {
        // звёзды за стеклом кокпита — детерминированные, не мерцают хаотично
        const seed = Math.sin(wallX * 97.3 + mx * 13.7) * 43758.5;
        for (let k = 0; k < 3; k++) {
          const f = seed + k * 17.1, fr = f - Math.floor(f);
          if (fr > 0.72) { c.fillStyle = 'rgba(215,230,247,.9)'; c.fillRect(x, y0 + lineH * ((fr * 7) % 1), 1, 1); }
        }
        c.globalAlpha = 0.25; c.fillStyle = '#3fd9ff'; c.fillRect(x, y0, 1, Math.max(1, lineH * 0.015)); c.globalAlpha = 1;
      }
    }

    // ── предметы: дальние первыми, с честным заслонением стенами ──
    const ents = game.ship.entities
      .map(e => ({ e, d: (e.x - px) ** 2 + (e.y - py) ** 2 }))
      .sort((a, b) => b.d - a.d);
    const invDet = 1 / (planeX * dirY - dirX * planeY);
    for (const { e } of ents) {
      const rx = e.x - px, ry = e.y - py;
      const tx = invDet * (dirY * rx - dirX * ry);
      const ty = invDet * (-planeY * rx + planeX * ry);
      if (ty <= 0.15) continue;
      const sx = (w / 2) * (1 + tx / ty);
      const lineH = h / ty;
      const sh = lineH * e.heightScale, sw = sh * (64 / 96);
      const bottom = horizon + lineH / 2 - lineH * e.zOffset;
      const top = bottom - sh;
      const x0 = Math.floor(sx - sw / 2), x1 = Math.ceil(sx + sw / 2);
      if (x1 < 0 || x0 >= w) continue;
      const alpha = Math.max(0.15, Math.min(1, 1.35 - ty / 12));

      if (e.glow) { // лужица света под предметом — реактор видно издалека
        const gr = c.createRadialGradient(sx, bottom, 0, sx, bottom, sw * 0.8);
        gr.addColorStop(0, e.glow + (0.28 * alpha) + ')'); gr.addColorStop(1, e.glow + '0)');
        c.globalCompositeOperation = 'lighter'; c.fillStyle = gr;
        c.fillRect(sx - sw, bottom - sw * 0.3, sw * 2, sw * 0.6);
        c.globalCompositeOperation = 'source-over';
      }
      c.globalAlpha = alpha;
      for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) {
        if (ty >= this.zbuf[x]) continue;
        const texX = Math.max(0, Math.min(63, Math.floor((x - (sx - sw / 2)) / sw * 64)));
        c.drawImage(e.spr, texX, 0, 1, 96, x, top, 1, sh);
      }
      c.globalAlpha = 1;
    }
  }
};