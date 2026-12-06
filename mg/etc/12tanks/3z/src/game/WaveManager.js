// ===== Менеджер волн: состав волны, появление врагов, отсчёты между волнами =====
import { CONFIG } from '../config.js';
import { rand } from '../utils.js';
import { EnemyTank } from './EnemyTank.js';
import { Turret } from './Turret.js';
import { Drone } from './Drone.js';
import { Boss } from './Boss.js';

export class WaveManager {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.wave = 0;
    this.state = 'idle';      // idle | countdown | spawning | active | cleared
    this.spawnQueue = [];     // отложенные появления {time, kind}
    this.timer = 0;
    this._lastSec = -1;
    this.isFirst = false;
  }

  /** Начать отсчёт перед волной */
  startCountdown(seconds, isFirst = false) {
    this.state = 'countdown';
    this.timer = seconds;
    this.isFirst = isFirst;
    this.wave = isFirst ? 1 : this.wave + 1;   // волны нумеруются с 1
    const g = this.game;
    g.hud.showWaveBanner(
      isFirst ? 'ПОДГОТОВКА' : `ВОЛНА ${this.wave}`,
      isFirst ? 'Приготовься!' : 'Враги на подходе...'
    );
    g.sound.waveStart();
  }

  /** Состав волны по её номеру */
  buildComposition(wave) {
    const W = CONFIG.waves;
    const comp = [];
    const tanks = Math.min(W.tankCap, Math.round(W.tankBase + wave * W.tankPerWave));
    const turrets = Math.min(W.turretCap, Math.round(wave * W.turretPerWave));
    const drones = Math.min(W.droneCap, Math.max(0, Math.round(W.droneBase + wave * W.dronePerWave)));
    const isBossWave = wave % W.bossEvery === 0;
    for (let i = 0; i < tanks; i++) comp.push('tank');
    for (let i = 0; i < turrets; i++) comp.push('turret');
    for (let i = 0; i < drones; i++) comp.push('drone');
    if (isBossWave) comp.push('boss');
    return comp;
  }

  update(dt) {
    const g = this.game;

    if (this.state === 'countdown') {
      this.timer -= dt;
      const sec = Math.ceil(this.timer);
      if (sec !== this._lastSec && sec > 0 && sec <= 3) {
        this._lastSec = sec;
        g.hud.showWaveBanner(`ВОЛНА ${this.isFirst ? 1 : this.wave}`, `Начало через ${sec}...`);
      }
      if (this.timer <= 0) this.spawnWave();
      return;
    }

    if (this.state === 'spawning') {
      while (this.spawnQueue.length && this.spawnQueue[0].time <= 0) {
        const item = this.spawnQueue.shift();
        this.spawnEnemy(item.kind);
      }
      for (const item of this.spawnQueue) item.time -= dt;
      if (!this.spawnQueue.length) this.state = 'active';
      return;
    }

    if (this.state === 'active') {
      const alive = g.enemies.some(e => e.alive);
      if (!alive) {
        this.state = 'cleared';
        g.onWaveCleared();
      }
    }
  }

  spawnWave() {
    const g = this.game;
    const comp = this.buildComposition(this.wave);
    let delay = 0;
    this.spawnQueue = comp.map(kind => ({ kind, time: (delay += CONFIG.waves.spawnStagger) }));
    this.state = 'spawning';
    this._lastSec = -1;
    const isBoss = this.wave % CONFIG.waves.bossEvery === 0;
    g.hud.showWaveBanner(`ВОЛНА ${this.wave}`, isBoss ? 'ОСТОРОЖНО: БОСС!' : `Врагов: ${comp.length}`);
    g.sound.waveStart();
  }

  /** Появление врага у дальнего края с эффектом десантирования */
  spawnEnemy(kind) {
    const g = this.game;
    const points = g.environment.spawnPoints;
    let best = points[0], bestD = -1;
    for (const p of points) {
      const d = Math.hypot(p.x - g.player.pos.x, p.z - g.player.pos.z) + rand(0, 14);
      if (d > bestD) { bestD = d; best = p; }
    }
    const px = best.x + rand(-2.5, 2.5);
    const pz = best.z + rand(-2.5, 2.5);
    const wave = this.wave;

    let e = null;
    if (kind === 'tank') e = new EnemyTank(g, px, pz, wave);
    else if (kind === 'turret') e = new Turret(g, px, pz, wave);
    else if (kind === 'drone') e = new Drone(g, px, pz, wave);
    else if (kind === 'boss') {
      e = new Boss(g, px, pz, wave);
      g.hud.showBossBar(e);
      g.hud.toast('ШЕФ-КАСТРЮЛЯ ПРИБЫЛ!');
      g.sound.alarm();
    }
    if (!e) return;
    g.enemies.push(e);

    // Десантирование: враг падает на стол
    if (kind !== 'drone') {
      e.dropT = 0.5;                 // время падения (анимируется в Game)
      e.group.position.y = 6;
      g.effects.ring(px, pz, 3, 0.5, 0xffffff);
      g.effects.sparks(px, 0.3, pz, 8, 0xd9c9a8, 6, 0.3);
    }
  }

  spawnDroneAt(x, z, wave) {
    const g = this.game;
    const e = new Drone(g, x, z, wave);
    g.enemies.push(e);
  }

  /** Сигнал о гибели врага (очистка волны проверяется по списку живых) */
  onEnemyDead() {}
}
