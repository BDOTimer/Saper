import { Board } from './Board.js';
import { ArenaView } from './ArenaView.js';
import { PlayerSession } from './PlayerSession.js';
import { BEST_KEYS, clampSetting } from '../config.js';
import { bubbleMat } from '../engine/materials.js';

export class MatchController {
  constructor({ engine, particles, effects, settings, bus }) {
    this.engine = engine;
    this.particles = particles;
    this.effects = effects;
    this.settings = settings;
    this.bus = bus;

    this.sessions = [];
    this.mode = settings.mode || 'single';
    this.state = 'menu';
    this.fovKick = 0;
    this.W = 6;
    this.H = 13;
    this.D = 1;
  }

  _layout(mode, W) {
    if (mode === 'single') {
      return {
        offsets: [0],
        pedestalSides: [1],
        xFactor: 0.42,
        halfWidth: W / 2 + 4.6,
        maxFish: 10
      };
    }
    const step = W / 2 + 1.2;
    return {
      offsets: [-step, step],
      pedestalSides: [-1, 1],
      xFactor: 0,
      halfWidth: step + W / 2 + 4.6,
      maxFish: 6
    };
  }

  start(mode = this.mode, { asMenu = false } = {}) {
    this.disposeSessions();
    this.mode = mode;
    this.settings.mode = mode;

    const s = this.settings;
    const W = clampSetting('width', s.width);
    const H = clampSetting('height', s.height);
    const D = clampSetting('depth', s.depth);
    const count = clampSetting('count', s.count);
    const colors = clampSetting('colors', s.colors);
    this.W = W;
    this.H = H;
    this.D = D;

    bubbleMat.uniforms.uH.value = H;
    this.particles.reset();
    this.fovKick = 0;
    if (this.engine.camera.fov !== 45) {
      this.engine.camera.fov = 45;
      this.engine.camera.updateProjectionMatrix();
    }

    const layout = this._layout(mode, W);
    const bestKeys = mode === 'single' ? [BEST_KEYS.single] : BEST_KEYS.duo;

    for (let i = 0; i < layout.offsets.length; i++) {
      const board = new Board({ width: W, height: H, depth: D, count });
      const view = new ArenaView({
        scene: this.engine.scene,
        particles: this.particles,
        board,
        config: { count, ghost: s.ghost, fish: s.fish },
        offsetX: layout.offsets[i],
        pedestalSide: layout.pedestalSides[i],
        maxFish: layout.maxFish
      });
      const session = new PlayerSession({
        index: i,
        board,
        view,
        settings: s,
        effects: this.effects,
        bestKey: bestKeys[i],
        pieceConfig: { count, colors, shape: s.shape },
        onKick: amount => { this.fovKick = Math.max(this.fovKick, amount); },
        onOver: who => this._handlePlayerOver(who)
      });
      this.sessions.push(session);
    }

    this.engine.fitLight({ halfSpan: layout.halfWidth, height: H });
    this.engine.fitCamera({ halfWidth: layout.halfWidth, height: H, count, xFactor: layout.xFactor });
    const quality = this.engine.applyQuality(s.quality);
    for (const session of this.sessions) session.view.setBubblesVisible(quality.refraction);

    this.state = asMenu ? 'menu' : 'playing';
    this.bus.emit('match:started', { mode, depth: D, asMenu, sessions: this.sessions });
  }

  enterMenu() {
    this.start(this.mode, { asMenu: true });
  }

  togglePause() {
    if (this.state === 'playing') this.setPaused(true);
    else if (this.state === 'paused') this.setPaused(false);
  }

  setPaused(v) {
    if (v && this.state !== 'playing') return;
    if (!v && this.state !== 'paused') return;
    this.state = v ? 'paused' : 'playing';
    this.bus.emit('match:paused', v);
  }

  update(dt) {
    if (this.state === 'menu') {
      for (const s of this.sessions) s.updateAmbient(dt);
      return;
    }
    for (const s of this.sessions) s.update(dt);
  }

  _handlePlayerOver(session) {
    if (this.state !== 'playing') return;

    if (this.mode === 'single') {
      this.state = 'over';
      this.bus.emit('match:over', { mode: 'single', sessions: this.sessions, loser: session });
      return;
    }

    const other = this.sessions.find(s => s !== session);
    let winner = null;
    if (other && other.state !== 'over') {
      other.freeze();
      winner = other.index;
    } else {
      const [a, b] = this.sessions;
      winner = a.score === b.score ? -1 : (a.score > b.score ? a.index : b.index);
      for (const s of this.sessions) if (s.state !== 'over') s.freeze();
    }
    this.state = 'over';
    this.bus.emit('match:over', { mode: 'duo', sessions: this.sessions, winner, loser: session });
  }

  disposeSessions() {
    for (const session of this.sessions) {
      session.releaseAll();
      session.view.dispose();
    }
    this.sessions = [];
  }
}
