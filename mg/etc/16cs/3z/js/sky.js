/**
 * SkyRig — звёздное небо, HDR-кубическая карта окружения (IBL),
 * планета с облачным слоем и атмосферой, солнце, звёздные частицы.
 */
import {
  RawCubeTexture, DynamicTexture, Texture, Constants, Color3, Color4, Vector3, MeshBuilder,
  StandardMaterial, PBRMaterial, ParticleSystem, Mesh
} from "@babylonjs/core";

const D2R = Math.PI / 180;

export const PLANET_DIR = (() => {
  const a = 120 * Math.PI / 180;
  return new Vector3(Math.sin(a), 0, Math.cos(a)); // модуль «Командный мост» смотрит сюда
})();
export const PLANET_POS = PLANET_DIR.scale(3400).add(new Vector3(0, -650, 0));
// Солнце со стороны планеты (аз ~120°, высота ~22°) — освещает и планетарную сторону станции,
// и сторону, откуда начинается облёт
export const SUN_DIR = new Vector3(
  Math.sin(120 * D2R) * Math.cos(22 * D2R),
  Math.sin(22 * D2R),
  Math.cos(120 * D2R) * Math.cos(22 * D2R)
).normalize();

export class SkyRig {
  constructor(scene, M) {
    this.scene = scene;
    this.M = M;
    this._rngState = 4242;
    this.buildEnvironmentCube();
    this.buildSkybox();
    this.buildPlanet();
    this.buildSun();
    this.buildStarParticles();
  }

  _rand() {
    this._rngState = (this._rngState * 1664525 + 1013904223) >>> 0;
    return this._rngState / 4294967296;
  }

  /**
   * Процедурный HDR-«звёздный куб»: 6 граней RGBA (Uint8), со звёздами и туманностями.
   * Используется и как IBL-окружение для PBR, и как видимое небо.
   */
  buildEnvironmentCube(size = 512) {
    // 6 случайных центров туманностей в 3D (выборка по направлению → идеальная бесшовность
    // между гранями куба, никаких «углов комнаты»)
    const nebulae = [];
    const nebColors = [[0.55, 1.0, 1.45], [1.35, 0.6, 1.5], [0.35, 1.3, 1.2]];
    for (let nb = 0; nb < 12; nb++) {
      let x, y, z, l;
      do { x = this._rand() * 2 - 1; y = this._rand() * 2 - 1; z = this._rand() * 2 - 1; l = x * x + y * y + z * z; } while (l < 0.1 || l > 1);
      l = Math.sqrt(l);
      nebulae.push({
        dir: new Vector3(x / l, y / l, z / l),
        s: 0.35 + this._rand() * 0.3,              // «радиус» на сфере направлений
        col: nebColors[nb % nebColors.length]
      });
    }
    const faces = [];
    for (let f = 0; f < 6; f++) {
      const data = new Uint8Array(size * size * 4);
      const t0 = performance.now();
      for (let py = 0; py < size; py++) {
        const v = (py / (size - 1)) * 2 - 1;
        for (let px = 0; px < size; px++) {
          const u = (px / (size - 1)) * 2 - 1;
          // направление пикселя на кубе (порядок граней Babylon: +X, -X, +Y, -Y, +Z, -Z)
          let dx, dy, dz;
          switch (f) {
            case 0: dx = 1; dy = -v; dz = -u; break;
            case 1: dx = -1; dy = -v; dz = u; break;
            case 2: dx = u; dy = 1; dz = v; break;
            case 3: dx = u; dy = -1; dz = -v; break;
            case 4: dx = u; dy = -v; dz = 1; break;
            default: dx = -u; dy = -v; dz = -1;
          }
          const il = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
          dx *= il; dy *= il; dz *= il;
          const i = (py * size + px) * 4;
          // ровный базовый фон на всех гранях — без «тёмных треугольников» на стыках куба
          let r = 22 + this._rand() * 8, g = 26 + this._rand() * 9, b = 46 + this._rand() * 14;
          for (const n of nebulae) {
            const dot = dx * n.dir.x + dy * n.dir.y + dz * n.dir.z;
            if (dot > 0.25) {
              const ang = Math.acos(Math.min(1, dot));
              const fall = Math.exp(-(ang * ang) / (n.s * n.s) * 2.4);
              r += Math.min(45, n.col[0] * fall * 58);
              g += Math.min(45, n.col[1] * fall * 58);
              b += Math.min(45, n.col[2] * fall * 58);
            }
          }
          data[i] = Math.min(255, r);
          data[i + 1] = Math.min(255, g);
          data[i + 2] = Math.min(255, b);
          data[i + 3] = 255;
        }
      }
      // звёзды: мягкие точки с радиальным спадом — никаких «квадратов»
      for (let s = 0; s < 300; s++) {
        const sx = this._rand() * size, sy = this._rand() * size;
        const bright = 60 + this._rand() * 75;
        const hue = this._rand();
        const cr = bright * (hue < 0.15 ? 1.0 : hue < 0.3 ? 0.8 : hue < 0.45 ? 0.75 : 1.0);
        const cg = bright * (hue < 0.15 ? 0.85 : hue < 0.3 ? 0.85 : hue < 0.45 ? 0.9 : 1.0);
        const cb = bright * (hue < 0.15 ? 0.7 : hue < 0.3 ? 1.0 : hue < 0.45 ? 0.65 : 1.0);
        const rad = this._rand() < 0.12 ? 2.0 : 0.9;   // радиус спада (px)
        const R = Math.ceil(rad + 1);
        const cx = Math.round(sx), cy = Math.round(sy);
        for (let dyy = -R; dyy <= R; dyy++) {
          for (let dxx = -R; dxx <= R; dxx++) {
            const d2 = dxx * dxx + dyy * dyy;
            const fall = Math.exp(-d2 / (rad * rad) * 1.6);
            if (fall < 0.04) continue;
            const px = ((cx + dxx) % size + size) % size;
            const py = ((cy + dyy) % size + size) % size;
            const i = (py * size + px) * 4;
            data[i] = Math.min(255, data[i] + cr * fall);
            data[i + 1] = Math.min(255, data[i + 1] + cg * fall);
            data[i + 2] = Math.min(255, data[i + 2] + cb * fall);
          }
        }
      }
      faces.push(data);
      console.log("[sky] face " + f + ": " + Math.round(performance.now() - t0) + " ms");
    }
    const cube = new RawCubeTexture(this.scene, faces, size,
      Constants.TEXTUREFORMAT_RGBA, Constants.TEXTURETYPE_UNSIGNED_INT,
      Constants.TEXTURE_TRILINEAR_SAMPLINGMODE, true, false);
    cube.name = "envStarsCube";
    this.envCube = cube;
    this.scene.environmentTexture = cube;
    this.scene.environmentIntensity = 0.95;
  }

  /**
   * Видимое небо — сфера с равнопромежуточной canvas-текстурой:
   * радиальные градиенты дают идеально плавное поле без «треугольников» на стыках граней куба.
   */
  buildSkybox() {
    const W = 2048, H = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext("2d");

    // базовый вертикальный градиент космоса
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#040810");
    bg.addColorStop(0.5, "#050a16");
    bg.addColorStop(1, "#081020");
    c.fillStyle = bg; c.fillRect(0, 0, W, H);

    // туманности — мягкие радиальные пятна (рисуем с горизонтальным заворотом)
    const nebCols = ["90,220,255", "190,110,255", "80,240,190", "110,150,255"];
    for (let i = 0; i < 16; i++) {
      const x = this._rand() * W, y = H * 0.1 + this._rand() * H * 0.8;
      const r = 130 + this._rand() * 300;
      const col = nebCols[Math.floor(this._rand() * nebCols.length)];
      const a = 0.10 + this._rand() * 0.16;
      for (const dx of [0, -W, W]) {
        const g = c.createRadialGradient(x + dx, y, 0, x + dx, y, r);
        g.addColorStop(0, `rgba(${col},${a})`);
        g.addColorStop(0.55, `rgba(${col},${a * 0.35})`);
        g.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g;
        c.beginPath(); c.arc(x + dx, y, r, 0, Math.PI * 2); c.fill();
      }
    }

    // звёзды: точка с мягким спадом
    const star = (x, y, br, hue) => {
      const col = hue < 0.15 ? "255,230,200" : hue < 0.3 ? "200,225,255" : "255,255,255";
      for (const dx of [0, -W, W]) {
        const g = c.createRadialGradient(x + dx, y, 0, x + dx, y, 2.6);
        g.addColorStop(0, `rgba(${col},${br})`);
        g.addColorStop(0.4, `rgba(${col},${br * 0.5})`);
        g.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g;
        c.beginPath(); c.arc(x + dx, y, 2.6, 0, Math.PI * 2); c.fill();
      }
    };
    for (let i = 0; i < 900; i++) {
      star(this._rand() * W, this._rand() * H, 0.25 + this._rand() * 0.6, this._rand());
    }
    // несколько ярких звёзд с «крестом»
    for (let i = 0; i < 14; i++) {
      const x = this._rand() * W, y = this._rand() * H, br = 0.85;
      star(x, y, br, 0.9);
      c.strokeStyle = `rgba(255,255,255,${br * 0.55})`;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x - 7, y); c.lineTo(x + 7, y);
      c.moveTo(x, y - 7); c.lineTo(x, y + 7);
      c.stroke();
    }

    const dt = new DynamicTexture("tSkyEquirect", { width: W, height: H }, this.scene, false);
    dt.getContext().drawImage(canvas, 0, 0);
    dt.update(false);
    const skybox = MeshBuilder.CreateSphere("skybox", { diameter: 14000, segments: 24, sideOrientation: Mesh.BACKSIDE }, this.scene);
    const mat = new StandardMaterial("mSky", this.scene);
    mat.emissiveTexture = dt;
    mat.disableLighting = true;
    mat.backFaceCulling = false;
    skybox.material = mat;
    skybox.isPickable = false;
    skybox.applyFog = false;
    this.skybox = skybox;
  }

  buildPlanet() {
    const M = this.M;
    // поверхность
    const planet = MeshBuilder.CreateSphere("planet", { diameter: 1520, segments: 48 }, this.scene);
    planet.position.copyFrom(PLANET_POS);
    planet.material = M.matPlanet;
    planet.isPickable = false;
    planet.applyFog = false;
    planet.freezeWorldMatrix();

    // облачный слой
    const clouds = MeshBuilder.CreateSphere("planetClouds", { diameter: 1548, segments: 40 }, this.scene);
    clouds.position.copyFrom(PLANET_POS);
    clouds.material = M.matClouds;
    clouds.isPickable = false;
    clouds.applyFog = false;
    clouds.freezeWorldMatrix();

    // атмосфера — мягкое свечение по кромке
    const atmo = MeshBuilder.CreateSphere("planetAtmo", { diameter: 1640, segments: 32 }, this.scene);
    atmo.position.copyFrom(PLANET_POS);
    const atmoMat = new StandardMaterial("mAtmo", this.scene);
    atmoMat.emissiveColor = new Color3(0.22, 0.5, 0.95);
    atmoMat.alpha = 0.16;
    atmoMat.disableLighting = true;
    atmoMat.backFaceCulling = true;
    atmo.material = atmoMat;
    atmo.isPickable = false;
    atmo.applyFog = false;
    atmo.freezeWorldMatrix();

    // маленькая луна — далеко за планетой, чтобы не сливалась с атмосферой и станцией
    const moon = MeshBuilder.CreateSphere("moon", { diameter: 150, segments: 24 }, this.scene);
    moon.position.copyFrom(PLANET_DIR.scale(5800).add(new Vector3(-900, 1500, 2200)));
    const moonMat = new PBRMaterial("mMoon", this.scene);
    moonMat.metallic = 0.05; moonMat.roughness = 0.95;
    moonMat.albedoColor = new Color3(0.55, 0.55, 0.58);
    moonMat.environmentIntensity = 0.9;
    moon.material = moonMat;
    moon.isPickable = false;
    moon.applyFog = false;
    moon.freezeWorldMatrix();

    this.planet = planet;
    this.clouds = clouds;
  }

  buildSun() {
    // билборд-сияние на стороне источника света
    const glow = MeshBuilder.CreatePlane("sunGlow", { size: 1150 }, this.scene);
    glow.position.copyFrom(SUN_DIR.scale(5200));
    glow.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const mat = new StandardMaterial("mSunGlow", this.scene);
    mat.emissiveTexture = this.M.texSun;
    mat.opacityTexture = this.M.texSun;
    mat.disableLighting = true;
    mat.backFaceCulling = false;
    glow.material = mat;
    glow.isPickable = false;
    glow.applyFog = false;
    // ВАЖНО: не замораживаем мировую матрицу — billboard должен поворачиваться к камере
    this.sunGlow = glow;
  }

  buildStarParticles() {
    const tex = this.M.texParticle;
    const ps = new ParticleSystem("stars", 2600, this.scene);
    ps.particleTexture = tex;
    ps.emitter = new Vector3(0, 0, 0);
    ps.minSize = 1.8; ps.maxSize = 6;
    ps.minLifeTime = 100000; ps.maxLifeTime = 100000;
    ps.emitRate = 0;
    ps.manualEmitCount = 2400;
    ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    ps.color1 = new Color4(1, 1, 1, 0.95);
    ps.color2 = new Color4(0.7, 0.82, 1, 0.75);
    ps.colorDead = new Color4(1, 0.9, 0.75, 0.9);
    ps.minEmitPower = 0; ps.maxEmitPower = 0;
    ps.updateSpeed = 0.004;
    ps.gravity = Vector3.Zero();
    ps.direction1 = Vector3.Zero(); ps.direction2 = Vector3.Zero();
    // звёзды живут на оболочке вокруг станции — самописный позиционер
    ps.startPositionFunction = (worldMatrix, positionToUpdate, particle) => {
      let x = 0, y = 0, z = 0, l = 0;
      do {
        x = this._rand() * 2 - 1; y = this._rand() * 2 - 1; z = this._rand() * 2 - 1;
        l = x * x + y * y + z * z;
      } while (l > 1 || l < 0.05);
      l = Math.sqrt(l);
      const r = 1700 + this._rand() * 1500;
      positionToUpdate.x = (x / l) * r;
      positionToUpdate.y = (y / l) * r * 0.75;
      positionToUpdate.z = (z / l) * r;
    };
    ps.applyFog = false;
    ps.start();
    this.starPS = ps;
  }

  update(dt) {
    // медленное вращение планеты и облаков
    if (this.planet) {
      this.planet.rotation.y += dt * 0.004;
      this.clouds.rotation.y += dt * 0.0052;
    }
  }
}
