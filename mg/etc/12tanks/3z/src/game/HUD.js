// ===== HUD: бары, счёт, комбо, миникарта, стрелки угроз, экраны, апгрейды =====
import { CONFIG } from '../config.js';
import { clamp, fmt } from '../utils.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(game) {
    this.game = game;
    this.bannerTimer = 0;
    this.arrows = [];           // пул DOM-стрелок
    this.popups = [];           // пул всплывающих очков
    this.minimap = $('minimap');
    this.mmCtx = this.minimap.getContext('2d');
    this.comboTimerFill = $('combo-timer-fill');

    for (let i = 0; i < 12; i++) {
      const el = document.createElement('div');
      el.className = 'threat-arrow';
      el.style.display = 'none';
      $('arrows').appendChild(el);
      this.arrows.push(el);
    }

    this.bindButtons();
  }

  bindButtons() {
    $('btn-play').addEventListener('click', () => this.game.startRun());
    $('btn-resume').addEventListener('click', () => this.game.togglePause());
    $('btn-restart-p').addEventListener('click', () => this.game.startRun());
    $('btn-restart').addEventListener('click', () => this.game.startRun());
  }

  // ---------- каждый кадр ----------
  update(dt) {
    const g = this.game;
    const p = g.player;

    // Здоровье и щит
    const hpFrac = clamp(p.hp / p.maxHp, 0, 1);
    const hpFill = $('hp-fill');
    hpFill.style.transform = `scaleX(${hpFrac})`;
    hpFill.classList.toggle('low', hpFrac < 0.35);
    $('hp-text').textContent = `${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}`;
    $('shield-fill').style.transform = `scaleX(${clamp(p.shield / Math.max(1, p.maxShield), 0, 1)})`;

    // Перезарядка
    const rf = $('reload-fill'), rl = $('reload-label');
    if (p.reloadTimer > 0) {
      const t = 1 - p.reloadTimer / p.reloadTime;
      rf.style.transform = `scaleX(${t})`;
      rl.textContent = 'ПЕРЕЗАРЯДКА';
      $('crosshair').classList.remove('ready');
    } else {
      rf.style.transform = 'scaleX(1)';
      rl.textContent = 'ГОТОВ';
      $('crosshair').classList.add('ready');
    }

    // Активные бонусы
    let buffsHtml = '';
    if (p.buffs.rapidfire > 0) buffsHtml += `<div class="buff-chip">⚡ СКОРОСТРЕЛ ${p.buffs.rapidfire.toFixed(0)}с</div>`;
    if (p.buffs.heavyshell > 0) buffsHtml += `<div class="buff-chip">★ ТЯЖЁЛЫЙ СНАРЯД ${p.buffs.heavyshell.toFixed(0)}с</div>`;
    if (p.buffs.nitro > 0) buffsHtml += `<div class="buff-chip">» НИТРО ${p.buffs.nitro.toFixed(0)}с</div>`;
    const buffs = $('buffs');
    if (buffs.dataset.html !== buffsHtml) { buffs.innerHTML = buffsHtml; buffs.dataset.html = buffsHtml; }

    // Счёт и волна
    $('score-val').textContent = fmt(g.score);
    $('wave-val').textContent = Math.max(1, g.waveManager.wave);

    // Комбо
    const box = $('combo-box');
    if (g.comboChain > 0) {
      box.classList.add('show');
      $('combo-val').textContent = `×${g.comboMult.toFixed(2).replace(/\.?0+$/, '')}`;
      this.comboTimerFill.style.transform = `scaleX(${clamp(g.comboTimer / 4, 0, 1)})`;
    } else {
      box.classList.remove('show');
    }

    // Баннер волны
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) $('banner').classList.remove('show');
    }

    // Полоса босса
    if (g.boss && g.boss.alive) {
      $('boss-fill').style.transform = `scaleX(${clamp(g.boss.hp / g.boss.maxHp, 0, 1)})`;
    }

    // Виньетка урона
    if (this.damageFlash > 0) {
      this.damageFlash -= dt;
      $('vignette-damage').style.opacity = clamp(this.damageFlash * 2.2, 0, 0.9);
    }

    // Обновляем миникарту и стрелки
    this.drawMinimap();
    this.updateArrows();

    // Прицел у курсора
    const ch = $('crosshair');
    ch.style.transform = `translate(${g.input.mouse.clientX}px, ${g.input.mouse.clientY}px)`;
  }

  // ---------- миникарта ----------
  drawMinimap() {
    const ctx = this.mmCtx;
    const W = this.minimap.width, H = this.minimap.height;
    const g = this.game;
    const AW = CONFIG.arena.w, AD = CONFIG.arena.d;
    const sx = W / AW, sz = H / AD;
    const tx = (x) => (x + AW / 2) * sx;
    const tz = (z) => (z + AD / 2) * sz;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(24,19,14,0.85)';
    ctx.fillRect(0, 0, W, H);

    // Препятствия
    ctx.fillStyle = 'rgba(160,130,95,0.5)';
    for (const o of g.environment.obstacles) {
      if (o.kind === 'wall' || o.destroyed) continue;
      if (!o.solid && !o.destructible) continue;
      const r = Math.max(1.5, (o.r || 1.5) * sx);
      ctx.beginPath();
      ctx.arc(tx(o.x), tz(o.z), r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Бонусы
    ctx.fillStyle = '#7ee081';
    for (const it of g.powerups.items) {
      ctx.beginPath();
      ctx.arc(tx(it.x), tz(it.z), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Враги
    for (const e of g.enemies) {
      if (!e.alive) continue;
      if (e.kind === 'boss') { ctx.fillStyle = '#b026ff'; ctx.fillRect(tx(e.pos.x) - 5, tz(e.pos.z) - 5, 10, 10); }
      else if (e.kind === 'drone') { ctx.fillStyle = '#ffb020'; ctx.fillRect(tx(e.pos.x) - 2, tz(e.pos.z) - 2, 4, 4); }
      else { ctx.fillStyle = '#ff5040'; ctx.beginPath(); ctx.arc(tx(e.pos.x), tz(e.pos.z), 3.2, 0, Math.PI * 2); ctx.fill(); }
    }

    // Игрок (треугольник по направлению)
    const p = g.player;
    if (p.alive) {
      const x = tx(p.pos.x), z = tz(p.pos.z);
      ctx.save();
      ctx.translate(x, z);
      ctx.rotate(p.yaw);
      ctx.fillStyle = '#5fe0e6';
      ctx.beginPath();
      ctx.moveTo(0, 6); ctx.lineTo(4, -4); ctx.lineTo(-4, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Рамка
    ctx.strokeStyle = 'rgba(46,143,138,0.7)';
    ctx.strokeRect(1, 1, W - 2, H - 2);
  }

  // ---------- стрелки угроз по краям экрана ----------
  updateArrows() {
    const g = this.game;
    const cam = g.camera;
    const v = g._projVec;
    let ai = 0;

    for (const e of g.enemies) {
      if (!e.alive || ai >= this.arrows.length) continue;
      v.set(e.pos.x, e.kind === 'drone' ? e.pos.y : 1.2, e.pos.z);
      v.project(cam);
      const off = v.z > 1 || Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02;
      if (!off) continue;

      // Направление на угрозу от центра экрана
      const cx = v.x, cy = v.y;
      const scale = 0.94 / Math.max(Math.abs(cx), Math.abs(cy));
      const sx = cx * scale, sy = cy * scale;
      // NDC -> пиксели
      const px = (sx * 0.5 + 0.5) * innerWidth;
      const py = (-sy * 0.5 + 0.5) * innerHeight;
      const angle = Math.atan2(cy, cx); // угол в плоскости экрана

      const el = this.arrows[ai++];
      el.style.display = 'block';
      el.className = 'threat-arrow' + (e.kind === 'boss' ? ' boss' : e.kind === 'drone' ? ' drone' : '');
      el.style.transform = `translate(${px - 9}px, ${py - 16}px) rotate(${angle + Math.PI / 2}rad)`;
    }
    for (; ai < this.arrows.length; ai++) this.arrows[ai].style.display = 'none';
  }

  // ---------- события ----------
  showWaveBanner(main, sub, time = 2.6) {
    $('banner-main').textContent = main;
    $('banner-sub').textContent = sub;
    $('banner').classList.add('show');
    this.bannerTimer = time;
  }

  hideBanner() {
    this.bannerTimer = 0;
    $('banner').classList.remove('show');
  }

  showBossBar(boss) {
    this.game.boss = boss;
    $('boss-bar').classList.add('show');
    $('boss-fill').style.transform = 'scaleX(1)';
  }

  hideBossBar() {
    this.game.boss = null;
    $('boss-bar').classList.remove('show');
  }

  flashDamage() {
    this.damageFlash = 0.5;
  }

  toast(text) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 2200);
    // Не больше 4 уведомлений одновременно
    const toasts = $('toasts').children;
    while (toasts.length > 4) toasts[0].remove();
  }

  /** Всплывающие очки над местом убийства */
  scorePopup(text, worldPos) {
    const v = this.game._projVec.set(worldPos.x, 2, worldPos.z);
    v.project(this.game.camera);
    if (v.z > 1) return;
    const px = (v.x * 0.5 + 0.5) * innerWidth;
    const py = (-v.y * 0.5 + 0.5) * innerHeight;
    const el = document.createElement('div');
    el.className = 'score-popup';
    el.textContent = text;
    el.style.left = `${px - 20}px`;
    el.style.top = `${py - 10}px`;
    $('popups').appendChild(el);
    setTimeout(() => el.remove(), 950);
    const pops = $('popups').children;
    while (pops.length > 8) pops[0].remove();
  }

  // ---------- экраны ----------
  showScreen(id) {
    for (const s of ['screen-start', 'screen-pause', 'screen-over', 'screen-upgrade']) {
      $(s).classList.toggle('hidden', s !== id);
    }
  }

  hideScreens() {
    for (const s of ['screen-start', 'screen-pause', 'screen-over', 'screen-upgrade']) $(s).classList.add('hidden');
  }

  setHudVisible(on) {
    document.body.classList.toggle('playing', on);
  }

  setAiming(on) {
    document.body.classList.toggle('aiming', on);
  }

  gameOver(score, best, wave, kills) {
    $('over-score').textContent = fmt(score);
    $('over-best').textContent = fmt(best);
    $('over-wave').textContent = wave;
    $('over-kills').textContent = kills;
    this.showScreen('screen-over');
    this.setHudVisible(false);
    this.setAiming(false);
  }

  /** Карточки улучшений между волнами */
  showUpgradeCards(cards, onPick) {
    const wrap = $('cards');
    wrap.innerHTML = '';
    const icons = { damage: '💥', reload: '⚡', maxhp: '🛠️', shield: '🛡️', speed: '⚙️', splash: '🔥', turret: '🎯' };
    cards.forEach((id, i) => {
      const U = CONFIG.upgrades[id];
      const el = document.createElement('div');
      el.className = 'card';
      el.innerHTML = `
        <div class="card-num">УЛУЧШЕНИЕ ${i + 1}</div>
        <div class="card-icon">${icons[id] || '★'}</div>
        <div class="card-name">${U.label}</div>
        <div class="card-desc">${U.desc}</div>`;
      el.addEventListener('click', () => onPick(id));
      wrap.appendChild(el);
    });
    $('upgrade-title').textContent = `ВОЛНА ${this.game.waveManager.wave} ЗАЧИЩЕНА!`;
    this.showScreen('screen-upgrade');
    this.setHudVisible(false);
    this.setAiming(false);
  }
}
