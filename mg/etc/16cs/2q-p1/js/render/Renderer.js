/* ═══════════════════════════════════════════════════════════════
   ПЕРЕКЛЮЧАТЕЛЬ ВЗГЛЯДА
   Решает, что вы видите сейчас: коридор или космос из кабины.
   Держит картинку чёткой на любом экране, трясёт камеру при
   ударах (больно — значит заметно) и показывает дрейфующий
   коридор за меню, пока вы выбираете сложность.
   ═══════════════════════════════════════════════════════════════ */
IKAR.Renderer = class Renderer {
  constructor(canvas, game) {
    this.canvas = canvas; this.game = game;
    this.ctx = canvas.getContext('2d');
    this.corridor = new IKAR.CorridorRenderer(this.ctx);
    this.cockpit = new IKAR.CockpitRenderer(this.ctx);
    this.mode = 'corridor';
    this.trauma = 0; this.zoom = 1;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    game.bus.on('shake', p => { this.trauma = Math.min(1.4, this.trauma + p); });
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    const cw = this.canvas.clientWidth || innerWidth, ch = this.canvas.clientHeight || innerHeight;
    const w = Math.max(340, Math.min(820, Math.floor(cw * 0.5)));
    const h = Math.max(200, Math.round(w * ch / cw));
    this.canvas.width = w; this.canvas.height = h;
    this.ctx.imageSmoothingEnabled = false;
    this.corridor.resize(w, h); this.cockpit.resize(w, h);
  }

  render(dt) {
    const g = this.game, c = this.ctx;
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    const sh = this.reduced ? 0 : this.trauma * this.trauma * 9;
    c.save();
    c.translate((Math.random() * 2 - 1) * sh, (Math.random() * 2 - 1) * sh);

    if (this.mode === 'cockpit' && (g.state === 'flight' || g.state === 'end' || g.state === 'pause')) {
      this.cockpit.zoom = this.zoom;
      this.cockpit.render(dt, g);
    } else {
      let cam;
      if (g.state === 'menu' || g.state === 'boot') {
        // вахтенный сон: камера медленно гуляет по коридору за меню
        const t = g.animTime;
        cam = { x: 10.5, y: 14 + Math.sin(t * .07) * 2.4, angle: -Math.PI / 2 + Math.sin(t * .13) * .85, fov: 1.15, pitch: Math.sin(t * .09) * .1, bob: 0 };
      } else {
        const p = g.player;
        cam = { x: p.x, y: p.y, angle: p.angle, fov: p.fov, pitch: p.lookPitch,
                bob: Math.sin(p.bobPhase) * 3.2 * p.bobAmp };
      }
      this.corridor.render(dt, g, cam);
    }
    c.restore();
  }
};