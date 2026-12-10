/* ═══════════════════════════════════════════════════════════════
   СХЕМА И РАДАР
   Схема — план палубы сверху, нос вверху, вы — янтарная точка
   со стрелкой взгляда: никогда не заблудитесь. Радар пешком
   показывает предметы вокруг; в полёте — где планета относительно
   носа и красные всполохи метеоритной тревоги.
   ═══════════════════════════════════════════════════════════════ */
IKAR.SchematicPanel = class SchematicPanel extends IKAR.HUDPanel {
  constructor() {
    super('schematic-panel');
    this.cv = document.getElementById('schematic-canvas');
    this.c = this.cv.getContext('2d');
  }
  update(dt, game) {
    const c = this.c, map = game.ship.map, s = 7;
    c.fillStyle = '#070d18'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    const room = game.ship.map.roomAt(game.player.x, game.player.y);
    for (const r of map.rooms) {
      c.fillStyle = r.name === room ? 'rgba(255,176,46,.12)' : 'rgba(63,217,255,.05)';
      c.fillRect(r.x0 * s, r.y0 * s, (r.x1 - r.x0) * s, (r.y1 - r.y0) * s);
    }
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      const t = map.grid[y][x];
      if (t === 0) continue;
      c.fillStyle = t === 'R' ? '#1a7f9c' : t === 'A' ? '#8a5c12' : t === 'C' ? '#31517a' : t === 'B' ? '#3d5a45' : '#233a55';
      c.fillRect(x * s, y * s, s - 1, s - 1);
    }
    for (const e of game.ship.entities) { c.fillStyle = '#3fd9ff'; c.fillRect(e.x * s - 1.5, e.y * s - 1.5, 3, 3); }
    const p = game.player;
    c.fillStyle = '#ffb02e'; c.beginPath(); c.arc(p.x * s, p.y * s, 3.2, 0, 7); c.fill();
    c.strokeStyle = '#ffd97a'; c.beginPath(); c.moveTo(p.x * s, p.y * s);
    c.lineTo(p.x * s + Math.cos(p.angle) * 8, p.y * s + Math.sin(p.angle) * 8); c.stroke();
  }
};

IKAR.RadarPanel = class RadarPanel extends IKAR.HUDPanel {
  constructor(game) {
    super('radar-panel');
    this.cv = document.getElementById('radar-canvas');
    this.c = this.cv.getContext('2d');
    this.warn = 0;
    game.bus.on('meteor:warn', () => { this.warn = 4; });
  }
  update(dt, game) {
    const c = this.c, W = this.cv.width, cx = W / 2, cy = W / 2, R = W / 2 - 6;
    this.warn = Math.max(0, this.warn - dt);
    c.fillStyle = '#070d18'; c.fillRect(0, 0, W, W);
    c.strokeStyle = '#1b3049';
    for (const r of [R, R * .66, R * .33]) { c.beginPath(); c.arc(cx, cy, r, 0, 7); c.stroke(); }
    c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();

    // луч развёртки — радар живёт
    const a = game.animTime * 1.6;
    const grad = c.createConicGradient ? null : null;
    c.save(); c.translate(cx, cy); c.rotate(a);
    const g = c.createLinearGradient(0, 0, R, 0);
    g.addColorStop(0, 'rgba(63,217,255,.35)'); g.addColorStop(1, 'rgba(63,217,255,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, -.5, 0); c.closePath(); c.fill();
    c.restore();

    if (game.state === 'flight') {
      this.text('radar-caption', 'ЦЕЛЬ И УГРОЗЫ');
      const f = game.systems.flight;
      const yaw = f.heading * Math.PI / 180;
      const pb = IKAR.Config.PLANET.bearing * Math.PI / 180;
      let rel = pb - yaw; while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI;
      const rr = Math.min(R - 6, Math.abs(rel) / Math.PI * R + 10);
      const bx = cx + Math.sin(rel) * rr, by = cy - Math.cos(rel) * rr;
      c.fillStyle = '#43ff9e'; c.beginPath(); c.arc(bx, by, 4, 0, 7); c.fill();
      c.strokeStyle = 'rgba(67,255,158,.5)'; c.beginPath(); c.arc(bx, by, 7 + Math.sin(game.animTime * 4) * 2, 0, 7); c.stroke();
      if (this.warn > 0 && Math.sin(game.animTime * 10) > 0) {
        c.fillStyle = '#ff4257';
        for (let i = 0; i < 5; i++) { const aa = i * 1.3 + game.animTime; c.fillRect(cx + Math.cos(aa) * R * .8 - 2, cy + Math.sin(aa) * R * .8 - 2, 4, 4); }
      }
    } else {
      this.text('radar-caption', 'БЛИЖНИЕ ОБЪЕКТЫ');
      const p = game.player;
      for (const e of game.ship.entities) {
        const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
        if (d > 8) continue;
        let rel = Math.atan2(dy, dx) - p.angle;
        const rr = d / 8 * R;
        c.fillStyle = e.id === 'console' ? '#ffb02e' : '#3fd9ff';
        c.fillRect(cx + Math.sin(rel) * rr - 2, cy - Math.cos(rel) * rr - 2, 4, 4);
      }
    }
    c.fillStyle = '#d7e6f7'; c.beginPath();
    c.moveTo(cx, cy - 5); c.lineTo(cx + 4, cy + 4); c.lineTo(cx - 4, cy + 4); c.closePath(); c.fill();
  }
};