// ===== Менеджер эффектов: взрывы, искры, дым, шоквейвы, следы, вспышки =====
// Все частицы — object pooling, единый Points-буфер с кастомным шейдером.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { rand, canvasTexture } from '../utils.js';

// Мягкая круглая текстура частицы (радиальный градиент)
function makeDotTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

const PARTICLE_VERT = `
attribute float aSize;
attribute vec3 aColor;
varying vec3 vColor;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (260.0 / max(1.0, -mv.z));
  gl_Position = projectionMatrix * mv;
}`;

// Аддитивное смешивание: чёрный цвет = невидимая частица (дёшево «гасим» альфу)
const PARTICLE_FRAG = `
uniform sampler2D uMap;
varying vec3 vColor;
void main() {
  vec4 t = texture2D(uMap, gl_PointCoord);
  gl_FragColor = vec4(vColor * t.a, t.a);
}`;

export class EffectsManager {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;

    // --- Пул частиц (искры, огонь, трейлы, обломки) ---
    const MAX = CONFIG.effects.maxParticles;
    this.maxParticles = MAX;
    this.pCount = 0; // указатель кольцевого буфера
    this.pGeo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(MAX * 3);
    this.pCol = new Float32Array(MAX * 3);
    this.pSize = new Float32Array(MAX);
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.pGeo.setAttribute('aColor', new THREE.BufferAttribute(this.pCol, 3));
    this.pGeo.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1));
    this.pData = []; // физика частиц: {vx,vy,vz, life, maxLife, drag, gravity, r,g,b, size, fadeToBlack}
    for (let i = 0; i < MAX; i++) {
      this.pData.push({ vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, drag: 0, gravity: 0, r: 0, g: 0, b: 0, size: 1 });
      this.pPos[i * 3 + 1] = -999;
    }
    this.pMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: makeDotTexture() } },
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.pGeo, this.pMat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    // --- Пул дыма (спрайты с обычным смешиванием) ---
    this.smokePool = [];
    const smokeTex = makeDotTexture();
    for (let i = 0; i < CONFIG.effects.maxSmoke; i++) {
      const mat = new THREE.SpriteMaterial({ map: smokeTex, color: 0x777777, transparent: true, opacity: 0, depthWrite: false });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      scene.add(s);
      this.smokePool.push({ sprite: s, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, grow: 1, opacity: 0.4 });
    }

    // --- Пул ударных волн (кольца на земле) ---
    this.ringPool = [];
    const ringGeo = new THREE.RingGeometry(0.8, 1.0, 32);
    for (let i = 0; i < CONFIG.effects.maxRings; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const m = new THREE.Mesh(ringGeo, mat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      scene.add(m);
      this.ringPool.push({ mesh: m, life: 0, maxLife: 1, maxR: 4 });
    }

    // --- Пул вспышек (яркие спрайты) ---
    this.flashPool = [];
    for (let i = 0; i < CONFIG.effects.maxFlashes; i++) {
      const mat = new THREE.SpriteMaterial({ map: makeDotTexture(), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      scene.add(s);
      this.flashPool.push({ sprite: s, life: 0, maxLife: 1, size: 2 });
    }

    // --- Пул точечных источников света (вспышки взрывов) ---
    this.lightPool = [];
    for (let i = 0; i < CONFIG.effects.maxLights; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 14, 2);
      l.visible = false;
      scene.add(l);
      this.lightPool.push({ light: l, life: 0, maxLife: 1, peak: 0 });
    }

    // --- Пул следов гусениц ---
    const trackGeo = new THREE.PlaneGeometry(1.05, 0.5);
    const trackMat = new THREE.MeshBasicMaterial({ color: 0x35281c, transparent: true, opacity: 0, depthWrite: false });
    this.trackMarks = [];
    this.trackIdx = 0;
    for (let i = 0; i < CONFIG.effects.maxTrackMarks; i++) {
      const m = new THREE.Mesh(trackGeo, trackMat.clone());
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 1;
      scene.add(m);
      this.trackMarks.push({ mesh: m, life: 0 });
    }

    // --- Пул подпалин от взрывов ---
    const scorchGeo = new THREE.CircleGeometry(1, 20);
    this.scorchMarks = [];
    this.scorchIdx = 0;
    for (let i = 0; i < CONFIG.effects.maxScorch; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x1d150e, transparent: true, opacity: 0, depthWrite: false });
      const m = new THREE.Mesh(scorchGeo, mat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 1;
      scene.add(m);
      this.scorchMarks.push({ mesh: m, life: 0, maxLife: 9 });
    }

    // --- Пул обломков-корпусов (сгоревшие танки) ---
    this.wrecks = [];
    for (let i = 0; i < CONFIG.effects.maxWrecks; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.5, 2.4),
        new THREE.MeshStandardMaterial({ color: 0x2b241d, roughness: 1 })
      );
      body.position.y = 0.25;
      body.castShadow = true;
      g.add(body);
      g.visible = false;
      scene.add(g);
      this.wrecks.push({ group: g, life: 0 });
    }
    this.wreckIdx = 0;
  }

  // ---------- частицы ----------
  spawnParticle(x, y, z, vx, vy, vz, color, size, life, drag = 2, gravity = 0) {
    const i = this.pCount;
    this.pCount = (this.pCount + 1) % this.maxParticles;
    const d = this.pData[i];
    d.vx = vx; d.vy = vy; d.vz = vz;
    d.life = life; d.maxLife = life;
    d.drag = drag; d.gravity = gravity;
    d.size = size;
    d.r = ((color >> 16) & 255) / 255;
    d.g = ((color >> 8) & 255) / 255;
    d.b = (color & 255) / 255;
    this.pPos[i * 3] = x; this.pPos[i * 3 + 1] = y; this.pPos[i * 3 + 2] = z;
    this.pSize[i] = size;
  }

  /** Искры (рикошеты, попадания) */
  sparks(x, y, z, n, color, speed = 9, size = 0.34) {
    for (let i = 0; i < n; i++) {
      const a = rand(Math.PI * 2), up = rand(0.2, 1);
      const s = rand(0.4, 1) * speed;
      this.spawnParticle(x, y, z, Math.cos(a) * s, up * s * 0.8, Math.sin(a) * s,
        color, rand(0.6, 1.3) * size, rand(0.25, 0.5), 3.5, 14);
    }
  }

  /** Светящийся след снаряда */
  trail(x, y, z, color, size = 0.5) {
    this.spawnParticle(x, y, z, rand(-0.4, 0.4), rand(0, 0.3), rand(-0.4, 0.4),
      color, size, 0.32, 4, 0);
  }

  /** Обломки при разрушении объекта */
  shatter(x, y, z, color, n = 14, power = 7) {
    for (let i = 0; i < n; i++) {
      const a = rand(Math.PI * 2);
      const s = rand(0.5, 1) * power;
      this.spawnParticle(x, y + rand(0.2, 1.2), z, Math.cos(a) * s, rand(2, 6), Math.sin(a) * s,
        color, rand(0.5, 1.1), rand(0.4, 0.8), 1.2, 20);
    }
  }

  // ---------- составные эффекты ----------
  /** Взрыв: вспышка + огонь + дым + кольцо + свет + подпалина */
  explosion(x, y, z, scale = 1, color = 0xffa03d) {
    // Вспышка
    const f = this._grab(this.flashPool);
    if (f) {
      f.sprite.position.set(x, y + 0.6, z);
      f.sprite.scale.setScalar(4.5 * scale);
      f.sprite.material.opacity = 1;
      f.sprite.material.color.set(0xfff2c0);
      f.life = f.maxLife = 0.16;
      f.sprite.visible = true;
    }
    // Огненные частицы
    for (let i = 0; i < Math.round(16 * scale); i++) {
      const a = rand(Math.PI * 2), s = rand(2, 9) * scale;
      this.spawnParticle(x, y + 0.4, z, Math.cos(a) * s, rand(2, 7) * scale, Math.sin(a) * s,
        i % 3 === 0 ? 0xffdf7e : color, rand(0.8, 1.7) * scale, rand(0.3, 0.6), 2.6, 4);
    }
    // Искры
    this.sparks(x, y + 0.4, z, Math.round(10 * scale), 0xffd28a, 12 * scale, 0.3);
    // Дым
    for (let i = 0; i < Math.round(5 * scale); i++) {
      const s = this._grab(this.smokePool);
      if (!s) break;
      s.sprite.position.set(x + rand(-0.8, 0.8) * scale, y + rand(0.3, 1.2), z + rand(-0.8, 0.8) * scale);
      s.sprite.scale.setScalar(rand(1.4, 2.4) * scale);
      s.sprite.material.opacity = 0.42;
      s.vx = rand(-1, 1); s.vy = rand(1.6, 3); s.vz = rand(-1, 1);
      s.grow = 1.8 * scale;
      s.life = s.maxLife = rand(0.7, 1.2);
      s.sprite.visible = true;
    }
    // Ударная волна
    this.ring(x, z, 4.6 * scale, 0.45, color);
    // Свет
    this.light(x, y + 1.2, z, 0xffb060, 60 * scale, 0.35);
    // Подпалина на столе
    this.scorch(x, z, 1.8 * scale);
  }

  ring(x, z, maxR, life, color) {
    const r = this._grab(this.ringPool);
    if (!r) return;
    r.mesh.position.set(x, 0.12, z);
    r.mesh.scale.setScalar(0.4);
    r.mesh.material.color.set(color);
    r.mesh.material.opacity = 0.85;
    r.maxR = maxR;
    r.life = r.maxLife = life;
    r.mesh.visible = true;
  }

  light(x, y, z, color, intensity, life) {
    let best = null;
    for (const l of this.lightPool) if (l.life <= 0) { best = l; break; }
    if (!best) best = this.lightPool[(Math.random() * this.lightPool.length) | 0];
    best.light.position.set(x, y, z);
    best.light.color.set(color);
    best.light.intensity = intensity;
    best.light.visible = true;
    best.peak = intensity;
    best.life = best.maxLife = life;
  }

  muzzle(x, y, z, dirX, dirZ) {
    const f = this._grab(this.flashPool);
    if (f) {
      f.sprite.position.set(x + dirX * 0.5, y, z + dirZ * 0.5);
      f.sprite.scale.setScalar(1.7);
      f.sprite.material.opacity = 0.95;
      f.sprite.material.color.set(0xffd88a);
      f.life = f.maxLife = 0.09;
      f.sprite.visible = true;
    }
    this.light(x + dirX, y + 0.5, z + dirZ, 0xffc070, 22, 0.12);
    this.spawnParticle(x, y, z, dirX * 3, 0.5, dirZ * 3, 0xffe0a0, 0.7, 0.2, 3, 0);
  }

  scorch(x, z, size) {
    const m = this.scorchMarks[this.scorchIdx];
    this.scorchIdx = (this.scorchIdx + 1) % this.scorchMarks.length;
    m.mesh.position.set(x, 0.055 + Math.random() * 0.01, z);
    m.mesh.scale.setScalar(size);
    m.mesh.material.opacity = 0.55;
    m.mesh.rotation.z = rand(Math.PI * 2);
    m.life = m.maxLife;
    m.mesh.visible = true;
  }

  addTrackMark(x, z, yaw, opacity = 0.34) {
    const m = this.trackMarks[this.trackIdx];
    this.trackIdx = (this.trackIdx + 1) % this.trackMarks.length;
    m.mesh.position.set(x, 0.05, z);
    m.mesh.rotation.z = -yaw;
    m.mesh.material.opacity = opacity;
    m.life = 6;
    m.mesh.visible = true;
  }

  /** Сгоревший корпус на месте гибели танка */
  addWreck(x, z, yaw, scale = 1) {
    const w = this.wrecks[this.wreckIdx];
    this.wreckIdx = (this.wreckIdx + 1) % this.wrecks.length;
    w.group.position.set(x, 0.02, z);
    w.group.rotation.y = yaw;
    w.group.scale.setScalar(scale);
    w.group.visible = true;
    w.life = 12;
    // Дым из-под обломков
    for (let i = 0; i < 3; i++) {
      const s = this._grab(this.smokePool);
      if (!s) break;
      s.sprite.position.set(x + rand(-0.5, 0.5), 0.6, z + rand(-0.5, 0.5));
      s.sprite.scale.setScalar(rand(1, 1.6));
      s.sprite.material.opacity = 0.3;
      s.vx = 0; s.vy = rand(1, 2); s.vz = 0;
      s.grow = 1.4;
      s.life = s.maxLife = rand(0.8, 1.4);
      s.sprite.visible = true;
    }
  }

  _grab(pool) {
    for (const item of pool) if (item.life <= 0) return item;
    return pool[(Math.random() * pool.length) | 0]; // переполнение — переиспользуем случайный
  }

  // ---------- обновление ----------
  update(dt) {
    this.time += dt;

    // Частицы
    const pos = this.pPos, col = this.pCol, size = this.pSize;
    for (let i = 0; i < this.maxParticles; i++) {
      const d = this.pData[i];
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) { pos[i * 3 + 1] = -999; size[i] = 0; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
      // Физика: сопротивление + гравитация
      const dr = Math.exp(-d.drag * dt);
      d.vy -= d.gravity * dt;
      d.vx *= dr; d.vy *= (d.gravity > 0 ? 1 : dr); d.vz *= dr;
      pos[i * 3] += d.vx * dt;
      pos[i * 3 + 1] += d.vy * dt;
      pos[i * 3 + 2] += d.vz * dt;
      // Столкновение с полом — частица гаснет
      if (pos[i * 3 + 1] < 0.05 && d.gravity > 0) { d.life = 0; pos[i * 3 + 1] = -999; size[i] = 0; continue; }
      // Затухание цвета к чёрному (аддитивное смешивание = прозрачность)
      const t = d.life / d.maxLife;
      const fade = t * t;
      col[i * 3] = d.r * fade;
      col[i * 3 + 1] = d.g * fade;
      col[i * 3 + 2] = d.b * fade;
      size[i] = d.size * (0.5 + 0.5 * t);
    }
    this.pGeo.attributes.position.needsUpdate = true;
    this.pGeo.attributes.aColor.needsUpdate = true;
    this.pGeo.attributes.aSize.needsUpdate = true;

    // Дым
    for (const s of this.smokePool) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { s.sprite.visible = false; continue; }
      s.sprite.position.x += s.vx * dt;
      s.sprite.position.y += s.vy * dt;
      s.sprite.position.z += s.vz * dt;
      s.sprite.scale.multiplyScalar(1 + (s.grow - 1) * dt);
      s.sprite.material.opacity = 0.42 * (s.life / s.maxLife);
    }

    // Кольца
    for (const r of this.ringPool) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) { r.mesh.visible = false; continue; }
      const t = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(0.4 + r.maxR * Math.sqrt(t) * 1.1);
      r.mesh.material.opacity = 0.85 * (1 - t);
    }

    // Вспышки
    for (const f of this.flashPool) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) { f.sprite.visible = false; continue; }
      f.sprite.material.opacity = f.life / f.maxLife;
    }

    // Свет
    for (const l of this.lightPool) {
      if (l.life <= 0) continue;
      l.life -= dt;
      if (l.life <= 0) { l.light.visible = false; l.light.intensity = 0; continue; }
      l.light.intensity = l.peak * (l.life / l.maxLife);
    }

    // Следы гусениц и подпалины
    for (const m of this.trackMarks) {
      if (m.life <= 0) continue;
      m.life -= dt;
      m.mesh.material.opacity = Math.min(0.34, m.life * 0.12);
      if (m.life <= 0) m.mesh.visible = false;
    }
    for (const m of this.scorchMarks) {
      if (m.life <= 0) continue;
      m.life -= dt;
      m.mesh.material.opacity = 0.55 * (m.life / m.maxLife);
      if (m.life <= 0) m.mesh.visible = false;
    }

    // Обломки
    for (const w of this.wrecks) {
      if (w.life <= 0) continue;
      w.life -= dt;
      if (w.life <= 0) w.group.visible = false;
    }
  }

  /** Сброс всех активных эффектов (рестарт) */
  reset() {
    for (let i = 0; i < this.maxParticles; i++) {
      this.pData[i].life = 0;
      this.pPos[i * 3 + 1] = -999;
    }
    for (const pool of [this.smokePool, this.ringPool, this.flashPool, this.lightPool]) {
      for (const item of pool) { item.life = 0; if (item.sprite) item.sprite.visible = false; if (item.mesh) item.mesh.visible = false; if (item.light) { item.light.visible = false; item.light.intensity = 0; } }
    }
    for (const m of this.trackMarks) { m.life = 0; m.mesh.visible = false; }
    for (const m of this.scorchMarks) { m.life = 0; m.mesh.visible = false; }
    for (const w of this.wrecks) { w.life = 0; w.group.visible = false; }
  }
}
