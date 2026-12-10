/* ═══════════════════════════════════════════════════════════════
   ВСЁ, К ЧЕМУ МОЖНО ПОДОЙТИ
   Общий «скелет» любого предмета на борту: где стоит, как выглядит
   в коридоре, что подсказать вам при приближении и что произойдёт
   по клавише E. Конкретные предметы наследуются от него.
   ═══════════════════════════════════════════════════════════════ */
IKAR.Entity = class Entity {
  constructor(opts) {
    this.id = opts.id; this.x = opts.x; this.y = opts.y;
    this.label = opts.label;
    this.heightScale = opts.heightScale ?? 1;   // рост предмета относительно стены
    this.zOffset = opts.zOffset ?? 0;           // настенные предметы висят над полом
    this.glow = opts.glow || null;              // цвет лужицы света под предметом
    this.radius = opts.radius ?? 0.34;          // сквозь предметы не пройти
    this.spr = document.createElement('canvas');
    this.spr.width = 64; this.spr.height = 96;
    this.sctx = this.spr.getContext('2d');
  }

  /** Что напишет подсказка, когда вы подойдёте вплотную. */
  prompt() { return `[E] ${this.label}`; }
  canInteract() { return true; }

  /** Ваше действие по E — переопределяется каждым предметом. */
  interact() {}

  /** Предмет живёт: мигает, пульсирует — перерисовываем его «портрет». */
  refresh() { this.draw(this.sctx, 0); }
  draw() {}

  /** Предмет мягко выталкивает вас, если вы пытаетесь пройти сквозь него. */
  pushOut(player) {
    const dx = player.x - this.x, dy = player.y - this.y;
    const d = Math.hypot(dx, dy), min = this.radius + IKAR.Config.WALK.radius;
    if (d > 0.0001 && d < min) { player.x = this.x + dx / d * min; player.y = this.y + dy / d * min; }
  }
};