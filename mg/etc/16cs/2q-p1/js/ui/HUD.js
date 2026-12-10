/* ═══════════════════════════════════════════════════════════════
   ДИРИЖЁР ПРИБОРОВ
   Собирает все панели и каждый кадр показывает вам правду о
   корабле и о себе: цифры, полосы, схему, радар, подсказку «[E] …»
   у предмета, вспышки боли и щитов, зелёную дымку радиации,
   маску шлема и экран отдыха.
   ═══════════════════════════════════════════════════════════════ */
IKAR.HUD = class HUD {
  constructor(game) {
    this.game = game;
    this.panels = [
      new IKAR.TopBar(game), new IKAR.StatusPanel(), new IKAR.PilotPanel(),
      new IKAR.SchematicPanel(), new IKAR.RadarPanel(game),
      new IKAR.HintsPanel(game), new IKAR.ContextBar(game), new IKAR.ToastFeed(game),
    ];
    this.toasts = this.panels.find(p => p instanceof IKAR.ToastFeed);
    this.prompt = document.getElementById('interact-prompt');
    this.dmg = document.getElementById('damage-flash');
    this.shd = document.getElementById('shield-flash');
    this.rad = document.getElementById('rad-overlay');
    this.rest = document.getElementById('rest-overlay');
    this._dmg = 0; this._shd = 0;
    game.bus.on('flash', kind => { if (kind === 'damage') this._dmg = 1; else this._shd = 1; });
    game.bus.on('suit', on => document.body.classList.toggle('suit-on', on));
  }

  update(dt) {
    const g = this.game;
    for (const p of this.panels) p.update(dt, g);

    this._dmg = Math.max(0, this._dmg - dt * 2.4);
    this._shd = Math.max(0, this._shd - dt * 2.8);
    this.dmg.style.opacity = this._dmg * .9;
    this.shd.style.opacity = this._shd * .8;
    this.rad.style.opacity = g.player.irradiated ? .8 : 0;
    this.rest.classList.toggle('on', g.resting);

    if (g.state === 'walk' && !g.resting) {
      const e = g.ship.nearestInteractable(g.player, g);
      if (e) { this.prompt.textContent = e.prompt(g); this.prompt.classList.remove('hidden'); }
      else this.prompt.classList.add('hidden');
    } else this.prompt.classList.add('hidden');
  }
};