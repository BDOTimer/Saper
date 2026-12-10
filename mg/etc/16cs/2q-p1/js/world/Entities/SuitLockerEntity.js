/* ═══════════════════════════════════════════════════════════════
   ШКАФ СКАФАНДРА
   Ваш щит от реакторной радиации. E — надеть, ещё E — снять.
   В шлемe мир звучит глуше, а по краям взгляда появляется маска —
   вы сразу чувствуете, что защищены.
   ═══════════════════════════════════════════════════════════════ */
IKAR.SuitLockerEntity = class SuitLockerEntity extends IKAR.Entity {
  constructor() {
    super({ id: 'locker', x: 16.5, y: 10.6, label: 'ШКАФ СКАФАНДРА', heightScale: 1.15, glow: 'rgba(255,176,46,', radius: 0.38 });
  }

  prompt(game) { return game.player.suit ? '[E] СНЯТЬ СКАФАНДР' : '[E] НАДЕТЬ СКАФАНДР'; }

  interact(game) { game.player.toggleSuit(game); }

  draw(c, t) {
    c.clearRect(0, 0, 64, 96);
    c.fillStyle = '#1c2a44'; c.fillRect(10, 6, 44, 88);
    c.fillStyle = '#2c405f'; c.fillRect(10, 6, 44, 4); c.fillRect(10, 90, 44, 4);
    c.fillStyle = 'rgba(63,217,255,.12)'; c.fillRect(15, 14, 34, 70); // стекло
    const taken = this._taken;
    if (!taken) {                                                   // скафандр на месте
      c.fillStyle = '#e8eef5'; c.fillRect(24, 22, 16, 14);          // шлем
      c.fillStyle = '#ffb02e'; c.fillRect(27, 26, 10, 6);           // визор
      c.fillStyle = '#d7dee8'; c.fillRect(22, 38, 20, 28);          // корпус
      c.fillStyle = '#ffb02e'; c.fillRect(22, 44, 20, 3);
      c.fillStyle = '#c3ccd8'; c.fillRect(22, 66, 8, 16); c.fillRect(34, 66, 8, 16);
    } else {
      c.fillStyle = 'rgba(215,230,247,.25)';
      c.font = '9px monospace'; c.fillText('ПУСТО', 20, 50);
    }
    c.fillStyle = '#43ff9e'; c.fillRect(48, 10, 3, 3);              // лампа готовности
    if (Math.sin(t * 4) > 0) { c.fillStyle = '#ffb02e'; c.fillRect(13, 10, 3, 3); }
  }

  refresh(t, game) { this._taken = game.player.suit; this.draw(this.sctx, t); }
};