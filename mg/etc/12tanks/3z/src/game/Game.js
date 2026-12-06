// ===== Главный класс игры: сцена, свет, постобработка, цикл, состояния =====
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { CONFIG } from '../config.js';
import { clamp, rand } from '../utils.js';
import { Input } from '../engine/Input.js';
import { CameraRig } from '../engine/CameraRig.js';
import { SoundManager } from '../engine/SoundManager.js';
import { Environment } from './Environment.js';
import { EffectsManager } from './EffectsManager.js';
import { ProjectilePool } from './ProjectilePool.js';
import { PlayerTank } from './PlayerTank.js';
import { WaveManager } from './WaveManager.js';
import { PowerUpManager } from './PowerUpManager.js';
import { HUD } from './HUD.js';

const KILL_SCORE = { tank: 100, turret: 75, drone: 25, boss: 1000 };

/** Предпросмотр траектории: пунктирная дуга из светящихся точек */
class AimPreview {
  constructor(game) {
    this.game = game;
    this.dots = [];
    const tex = this._dotTexture();
    for (let i = 0; i < 22; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, color: 0x8fe8ff, transparent: true, opacity: 0.7, depthWrite: false });
      const s = new THREE.Sprite(mat);
      s.scale.setScalar(0.34);
      s.visible = false;
      game.scene.add(s);
      this.dots.push(s);
    }
    this.vel = new THREE.Vector3();
    this.pos = new THREE.Vector3();
  }

  _dotTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  update(show, origin, dir, speed) {
    if (!show) {
      for (const d of this.dots) d.visible = false;
      return;
    }
    const g = this.game;
    this.pos.copy(origin);
    this.vel.copy(dir).multiplyScalar(speed);
    const dt = 0.055;
    let dotIdx = 0;
    for (let step = 0; step < 60 && dotIdx < this.dots.length; step++) {
      this.vel.y -= CONFIG.physics.gravity * dt;
      this.pos.addScaledVector(this.vel, dt);
      if (this.pos.y < 0.2) break;
      const hit = g.environment.hitTestProjectile(this.pos.x, this.pos.y, this.pos.z, 0.16);
      if (hit) break;
      // Каждые 3 шага — одна точка (пунктир)
      if (step % 3 === 0) {
        const d = this.dots[dotIdx++];
        d.visible = true;
        d.position.copy(this.pos);
        d.material.opacity = 0.75 * (1 - dotIdx / this.dots.length * 0.7);
      }
    }
    for (; dotIdx < this.dots.length; dotIdx++) this.dots[dotIdx].visible = false;
  }

  hide() { for (const d of this.dots) d.visible = false; }
}

export class Game {
  constructor(container) {
    this.container = container;
    this.state = 'menu';           // menu | playing | paused | upgrade | gameover
    this.time = 0;
    this.clockTime = 0;
    this.score = 0;
    this.kills = 0;
    this.comboChain = 0;
    this.comboTimer = 0;
    this.comboMult = 1;
    this.enemies = [];
    this.boss = null;
    this.playerVel = { x: 0, z: 0 };
    this._projVec = new THREE.Vector3();
    this._planeY1 = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();      // NDC-координаты мыши для рейкаста
    this._aimHit = new THREE.Vector3();   // буфер точки пересечения луча с плоскостью
    this.mouseWorld = new THREE.Vector3(0, 1, -10);
    this.bestScore = 0;
    try { this.bestScore = parseInt(localStorage.getItem('kb_best') || '0', 10) || 0; } catch (e) { /* приватный режим */ }

    this.initRenderer();
    this.initScene();
    this.initManagers();
    this.bindGlobalEvents();

    // Главный цикл
    this._last = performance.now();
    this.tick = (now) => {
      requestAnimationFrame(this.tick);
      this.frame(now);
    };
    requestAnimationFrame(this.tick);
  }

  // ---------- инициализация ----------
  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 400);
    this.camera.position.set(0, 18, 12);
  }

  initScene() {
    this.scene = new THREE.Scene();
    // Тёплый дневной свет из окна
    this.scene.background = new THREE.Color(0xf3e4c8);
    this.scene.fog = new THREE.FogExp2(0xf3e4c8, 0.009);

    const hemi = new THREE.HemisphereLight(0xfff2dd, 0xcaa27a, 0.7);
    this.scene.add(hemi);
    const ambient = new THREE.AmbientLight(0xfff0dc, 0.22);
    this.scene.add(ambient);

    const sun = new THREE.DirectionalLight(0xffe3b3, 2.7);
    sun.position.set(38, 55, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -62; sun.shadow.camera.right = 62;
    sun.shadow.camera.top = 52; sun.shadow.camera.bottom = -52;
    sun.shadow.camera.near = 10; sun.shadow.camera.far = 150;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);
    this.sun = sun;

    // Постобработка: рендер -> мягкий bloom -> вывод
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.65, 0.85);
    this.composer.addPass(bloom);
    this.composer.addPass(new OutputPass());

    this.cameraRig = new CameraRig(this.camera);
  }

  initManagers() {
    this.input = new Input(this.renderer.domElement);
    this.sound = new SoundManager();
    this.environment = new Environment(this.scene);
    this.effects = new EffectsManager(this.scene);
    this.projectiles = new ProjectilePool(this);
    this.player = new PlayerTank(this);
    this.powerups = new PowerUpManager(this);
    this.waveManager = new WaveManager(this);
    this.hud = new HUD(this);
    this.aimPreview = new AimPreview(this);
  }

  bindGlobalEvents() {
    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
      this.composer.setSize(innerWidth, innerHeight);
    });

    // Автопауза при уходе со вкладки
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.togglePause();
    });

    // Звук активируем при первом взаимодействии
    const audioBoot = () => { this.sound.init(); };
    addEventListener('pointerdown', audioBoot, { once: true });
    addEventListener('keydown', audioBoot, { once: true });

    // Горячие клавиши
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.state === 'playing' || this.state === 'paused') this.togglePause();
      }
      if (e.code === 'KeyM') {
        const muted = this.sound.toggleMute();
        this.hud.toast(muted ? 'Звук выключен' : 'Звук включен');
      }
      if (e.code === 'Enter' && this.state === 'gameover') this.startRun();
      if (this.state === 'upgrade' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
        const idx = parseInt(e.code.slice(-1), 10) - 1;
        if (this.pendingCards && this.pendingCards[idx]) this.pickUpgrade(this.pendingCards[idx]);
      }
    });
  }

  // ---------- управление состоянием ----------
  startRun() {
    this.sound.init();
    this.sound.click();

    // Полная очистка предыдущего заезда
    for (const e of this.enemies) {
      this.scene.remove(e.group);
      this._disposeObject(e.group);
    }
    this.enemies = [];
    this.boss = null;
    this.hud.hideBossBar();
    this.projectiles.reset();
    this.powerups.reset();
    this.effects.reset();
    this.environment.resetDestructibles();

    this.player.upgrades = { damage: 1, reload: 1, maxhp: 0, shield: 0, speed: 1, splash: 1, turret: 1 };
    this.player.reset();
    this.player.group.visible = true;
    this.waveManager.reset();
    this.score = 0;
    this.kills = 0;
    this.comboChain = 0;
    this.comboTimer = 0;
    this.comboMult = 1;

    this.state = 'playing';
    this.hud.hideScreens();
    this.hud.setHudVisible(true);
    this.hud.setAiming(true);
    this.cameraRig.focus.set(this.player.pos.x, 0, this.player.pos.z);
    this.waveManager.startCountdown(CONFIG.waves.firstDelay, true);
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.hud.hideBanner();
      this.hud.showScreen('screen-pause');
      this.hud.setAiming(false);
      this.sound.click();
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.hud.hideScreens();
      this.hud.setAiming(true);
      this.sound.click();
    }
  }

  onWaveCleared() {
    // Бонус за волну
    const bonus = this.waveManager.wave * 50;
    this.addScore(bonus, null);
    this.hud.toast(`Волна зачищена! +${bonus}`);
    this.sound.upgrade();

    // Выбор улучшения
    const pool = Object.keys(CONFIG.upgrades);
    const cards = [];
    while (cards.length < 3 && cards.length < pool.length) {
      const c = pool[(Math.random() * pool.length) | 0];
      if (!cards.includes(c)) cards.push(c);
    }
    this.pendingCards = cards;
    this.state = 'upgrade';
    this.hud.hideBanner();
    this.hud.showUpgradeCards(cards, (id) => this.pickUpgrade(id));
  }

  pickUpgrade(id) {
    this.player.applyUpgrade(id);
    this.hud.toast(`Улучшение: ${CONFIG.upgrades[id].label}`);
    this.pendingCards = null;
    this.state = 'playing';
    this.hud.hideScreens();
    this.hud.setHudVisible(true);
    this.hud.setAiming(true);
    this.waveManager.startCountdown(CONFIG.waves.intermission, false);
  }

  gameOver() {
    if (this.state === 'gameover') return;
    this.state = 'gameover';
    this.hud.hideBanner();
    this.sound.explosion(1.4);
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try { localStorage.setItem('kb_best', String(this.bestScore)); } catch (e) { /* игнорируем */ }
    }
    this.aimPreview.hide();
    this.hud.gameOver(this.score, this.bestScore, Math.max(1, this.waveManager.wave), this.kills);
  }

  // ---------- игровые события ----------
  addScore(points, worldPos) {
    this.score += Math.round(points);
    if (worldPos) this.hud.scorePopup(`+${Math.round(points)}`, worldPos);
  }

  /** Убийство врага: очки, комбо, дроп бонуса */
  addKill(kind, pos) {
    this.kills++;
    this.comboChain++;
    this.comboTimer = 4;
    this.comboMult = Math.min(1 + this.comboChain * 0.25, 4);
    const points = (KILL_SCORE[kind] || 10) * this.comboMult;
    this.addScore(points, pos);
    this.powerups.tryDrop(kind, pos.x + rand(-1, 1), pos.z + rand(-1, 1));
    if (kind === 'boss') this.hud.toast('БОСС ПОВЕРЖЕН! Отличная работа!');
  }

  /** Громкий звук привлекает врагов (выстрел, взрыв) */
  noise(pos, radius) {
    for (const e of this.enemies) {
      if (!e.alive || e.kind === 'drone') continue;
      const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
      if (d < radius) e.alerted = true;
    }
  }

  spawnDrone(x, z, wave) {
    this.waveManager.spawnDroneAt(x, z, wave);
  }

  _disposeObject(root) {
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          for (const key in m) {
            const v = m[key];
            if (v && v.isTexture) v.dispose();
          }
          m.dispose();
        }
      }
    });
  }

  // ---------- кадр ----------
  frame(now) {
    const dt = Math.min((now - this._last) / 1000, 0.05);
    this._last = now;
    this.clockTime += dt;

    this.sound.updateMusic();

    if (this.state === 'menu') {
      this.cameraRig.menuOrbit(this.clockTime);
      this.effects.update(dt);
      this.environment.update(dt, null);
    } else if (this.state === 'playing') {
      this.updatePlaying(dt);
    } else if (this.state === 'paused' || this.state === 'upgrade' || this.state === 'gameover') {
      // Симуляция стоит, кадр не обновляется (статичная сцена)
    }

    this.composer.render();
    this.input.endFrame();
  }

  updatePlaying(dt) {
    this.time += dt;
    const p = this.player;

    // Скорость игрока (для упреждения врагов)
    if (dt > 0) {
      const vx = (p.pos.x - (this._lastPX ?? p.pos.x)) / dt;
      const vz = (p.pos.z - (this._lastPZ ?? p.pos.z)) / dt;
      this.playerVel.x = this.playerVel.x * 0.8 + vx * 0.2;
      this.playerVel.z = this.playerVel.z * 0.8 + vz * 0.2;
    }
    this._lastPX = p.pos.x;
    this._lastPZ = p.pos.z;

    // Точка прицеливания на «уровне пушки»: пушка всегда следит за прицелом на экране.
    // ВАЖНО: setFromCamera ждёт {x, y} (NDC), а не объект input.mouse целиком —
    // раньше из-за этого луч был NaN и точка прицеливания никогда не обновлялась.
    this._ndc.set(this.input.mouse.ndcX, this.input.mouse.ndcY);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const aimHit = this._raycaster.ray.intersectPlane(this._planeY1, this._aimHit);
    if (aimHit) this.mouseWorld.copy(aimHit); // при скользящем луче держим последнюю валидную точку

    // Обновление сущностей
    p.update(dt);
    this.updateEnemies(dt);
    this.projectiles.update(dt);
    this.powerups.update(dt);
    this.waveManager.update(dt);
    this.effects.update(dt);

    // Комбо-таймер
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) { this.comboChain = 0; this.comboMult = 1; }
    }

    // Окружение и предупреждение о крае стола
    const edgeWarn = this.environment.update(dt, p.pos);
    document.getElementById('vignette-edge').style.opacity = String(edgeWarn * 0.9);

    // Камера и предпросмотр траектории
    this.cameraRig.update(dt, p.pos, this.mouseWorld);
    const muzzlePos = new THREE.Vector3();
    p.muzzle.getWorldPosition(muzzlePos);
    const dir = new THREE.Vector3(
      Math.sin(p.turretYaw) * Math.cos(p.gunPitch),
      Math.sin(p.gunPitch),
      Math.cos(p.turretYaw) * Math.cos(p.gunPitch)
    );
    this.aimPreview.update(p.alive, muzzlePos, dir, CONFIG.player.shellSpeed);

    // HUD
    this.hud.update(dt);
  }

  updateEnemies(dt) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      // Десантирование: падение на стол
      if (e.dropT > 0) {
        e.dropT -= dt;
        const t = Math.max(0, e.dropT / 0.5);
        e.group.position.y = 6 * t * t;
        if (e.dropT <= 0) {
          e.group.position.y = 0;
          this.effects.sparks(e.pos.x, 0.4, e.pos.z, 8, 0xd9c9a8, 6, 0.3);
          this.effects.ring(e.pos.x, e.pos.z, 2.6, 0.4, 0xffffff);
        }
        continue;
      }
      e.update(dt);
      // Вспышка при попадании (подсветка материала)
      if (e.hitFlash !== undefined && e.hitFlash > 0) e.hitFlash -= dt;
    }
    // Удаляем мёртвых
    if (this.enemies.some(e => !e.alive)) {
      const dead = this.enemies.filter(e => !e.alive);
      for (const d of dead) {
        this.scene.remove(d.group);
        this._disposeObject(d.group);
        if (d === this.boss) { this.boss = null; this.hud.hideBossBar(); }
      }
      this.enemies = this.enemies.filter(e => e.alive);
    }
  }
}
