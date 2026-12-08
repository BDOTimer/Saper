/**
 * Effects — световая обвязка, пост-обработка, частицы, голограммы, корабли, анимации.
 *   LightingRig   — HDR-свет: hemisphere + направленное «солнце» + точечные источники зон
 *   PostRig       — DefaultRenderingPipeline: bloom, FXAA, ACES, зерно, хроматика; SSAO2/DOF по тумблерам
 *   HoloSystem    — анимированные голографические панели (радар, осциллограмма, схема)
 *   ParticleRig   — пыль в отсеках, искры у реактора и турбины
 *   ShipTraffic   — корабли на фоне с трейлами
 *   AnimationRig  — вращающиеся кольца, пульс огней, парящие элементы
 */
import {
  Vector3, Color3, Color4, Quaternion, Axis,
  MeshBuilder, Mesh, TransformNode, StandardMaterial, DynamicTexture,
  HemisphericLight, DirectionalLight, PointLight,
  DefaultRenderingPipeline, SSAO2RenderingPipeline, ImageProcessingConfiguration,
  ParticleSystem, TrailMesh
} from "@babylonjs/core";
import { moduleCenter, MODULE_AZ, dirOf, D2R, qAxis } from "./station.js";
import { SUN_DIR } from "./sky.js";

/* ================================================================ */

export class LightingRig {
  constructor(scene, M) {
    // окружающий свет
    const hemi = new HemisphericLight("hemi", new Vector3(0.25, 1, 0.15), scene);
    hemi.intensity = 1.15;
    hemi.diffuse = new Color3(0.52, 0.58, 0.78);
    hemi.groundColor = new Color3(0.10, 0.09, 0.14);
    hemi.specular = new Color3(0.12, 0.14, 0.2);

    // «солнце»
    const sun = new DirectionalLight("sun", SUN_DIR.scale(-1), scene);
    sun.intensity = 2.0;
    sun.diffuse = new Color3(1.0, 0.95, 0.87);
    sun.specular = new Color3(0.7, 0.72, 0.8);

    // контровой заполняющий свет с ночной стороны (голубой отблеск планеты)
    const fill = new DirectionalLight("fill", SUN_DIR, scene);
    fill.intensity = 0.45;
    fill.diffuse = new Color3(0.5, 0.62, 0.85);
    fill.specular = new Color3(0.1, 0.12, 0.18);

    // точечные источники зон
    const mk = (name, pos, color, intensity, range) => {
      const l = new PointLight(name, pos, scene);
      l.diffuse = color; l.specular = color.scale(0.5);
      l.intensity = intensity; l.range = range;
      return l;
    };
    mk("plHub", new Vector3(0, 9.5, 0), new Color3(0.75, 0.92, 1.0), 3.4, 50);
    this.reactorLight = mk("plReactor", moduleCenter(1).add(new Vector3(0, 1.4, 0)), new Color3(1.0, 0.55, 0.25), 1.4, 36);
    mk("plBridge", moduleCenter(2).add(new Vector3(0, 1.6, 0)), new Color3(0.55, 0.9, 1.0), 0.9, 28);
    mk("plHangar", moduleCenter(3).add(new Vector3(0, 2.5, 0)), new Color3(1.0, 0.8, 0.55), 1.0, 32);
    mk("plHab", moduleCenter(4).add(new Vector3(0, 1.6, 0)), new Color3(1.0, 0.72, 0.45), 0.85, 28);
    mk("plWorkshop", moduleCenter(5).add(new Vector3(0, 1.6, 0)), new Color3(1.0, 0.7, 0.3), 0.85, 28);
    mk("plDock", moduleCenter(0).add(new Vector3(0, 1.6, 0)), new Color3(0.9, 0.95, 1.0), 0.85, 32);
    this.sun = sun; this.hemi = hemi; this.fill = fill;
  }
}

/* ================================================================ */

export class PostRig {
  constructor(scene, cameras, opts = {}) {
    this.scene = scene;
    this.cameras = cameras;
    this.lite = !!opts.lite;

    const pipe = new DefaultRenderingPipeline("defaultPipe", true, scene, cameras);
    this.pipe = pipe;
    pipe.samples = this.lite ? 1 : 2;
    pipe.fxaaEnabled = true;
    pipe.bloomEnabled = true;
    pipe.bloomThreshold = 0.72;
    pipe.bloomWeight = 0.62;
    pipe.bloomKernel = 48;
    pipe.bloomScale = 0.5;

    const ip = pipe.imageProcessing;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = 1.5;
    ip.contrast = 1.18;
    ip.vignetteEnabled = true;
    ip.vignetteWeight = 2.4;
    ip.vignetteStretch = 0.4;
    ip.vignetteColor = new Color4(0, 0, 0.06, 0);

    if (!this.lite) {
      pipe.grainEnabled = true;
      pipe.grain.intensity = 4.5;
      pipe.grain.animated = true;
      pipe.chromaticAberrationEnabled = true;
      pipe.chromaticAberration.aberrationAmount = 9;
      pipe.chromaticAberration.radialIntensity = 0.7;
    }

    // SSAO2 (по тумблеру O)
    this.ssaoOn = false;
    const ssao = new SSAO2RenderingPipeline("ssao2", scene, this.lite ? 0.5 : 0.75, cameras);
    ssao.radius = 1.6;
    ssao.totalStrength = 1.0;
    ssao.samples = this.lite ? 8 : 14;
    ssao.maxZ = 120;
    this.ssao = ssao;
    scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline("ssao2", cameras);

    // DOF (по тумблеру F)
    pipe.depthOfFieldEnabled = false;
    pipe.depthOfFieldBlurLevel = 1; // Medium
    pipe.depthOfField.focalLength = 60;
    pipe.depthOfField.fStop = 2.2;
  }

  toggleSSAO() {
    this.ssaoOn = !this.ssaoOn;
    const mgr = this.scene.postProcessRenderPipelineManager;
    if (this.ssaoOn) mgr.attachCamerasToRenderPipeline("ssao2", this.cameras);
    else mgr.detachCamerasFromRenderPipeline("ssao2", this.cameras);
    return this.ssaoOn;
  }

  toggleDOF() {
    this.pipe.depthOfFieldEnabled = !this.pipe.depthOfFieldEnabled;
    if (this.pipe.depthOfFieldEnabled) {
      this.pipe.depthOfField.focusDistance = 2800; // ~2.8 м до «цели»
    }
    return this.pipe.depthOfFieldEnabled;
  }
}

/* ================================================================ */

export class HoloSystem {
  constructor(scene, M, station) {
    this.scene = scene;
    this.M = M;
    this.t = 0;
    this._frame = 0;
    this.panels = [];

    // текстуры-«каналы»
    this.texRadar = this._makeTex("holoRadar");
    this.texWave = this._makeTex("holoWave");
    this.texSchem = this._makeTex("holoSchem");
    this._radarAngle = 0;
    this._blips = Array.from({ length: 6 }, () => ({ a: Math.random() * Math.PI * 2, r: 20 + Math.random() * 90, life: Math.random() }));
    this._waveSeed = Array.from({ length: 64 }, () => Math.random());

    // панели из анкеров станции
    const mats = [this._holoMat("mHoloRadar", this.texRadar), this._holoMat("mHoloWave", this.texWave), this._holoMat("mHoloSchem", this.texSchem)];
    let idx = 0;
    for (const a of station.holoAnchors) {
      const plane = MeshBuilder.CreatePlane("holoPanel" + idx, { width: a.w, height: a.h }, scene);
      plane.position.copyFrom(a.pos);
      plane.rotation.y = a.yaw;
      if (a.tilt) plane.rotation.x = a.tilt;
      plane.material = mats[idx % mats.length];
      plane.isPickable = false;
      this.panels.push(plane);
      idx++;
    }
    // парящие панели на мезонине хаба
    const floatAz = [30, 150, 270, 330];
    for (const deg of floatAz) {
      const az = deg * D2R;
      const plane = MeshBuilder.CreatePlane("holoFloat" + deg, { width: 1.1, height: 2.0 }, scene);
      plane.position.copyFrom(dirOf(az).scale(14.6).add(new Vector3(0, 6.4, 0)));
      plane.rotation.y = az + Math.PI;
      plane.material = mats[(idx++) % mats.length];
      plane.isPickable = false;
      this.panels.push(plane);
    }
    this.mats = mats;
  }

  _makeTex(name) {
    const dt = new DynamicTexture(name, { width: 256, height: 256 }, this.scene, true);
    dt.hasAlpha = true;
    const c = dt.getContext();
    c.clearRect(0, 0, 256, 256);
    dt.update();
    return dt;
  }

  _holoMat(name, tex) {
    const m = new StandardMaterial(name, this.scene);
    m.emissiveTexture = tex;
    m.opacityTexture = tex;
    m.disableLighting = true;
    m.alpha = 0.85;
    m.backFaceCulling = false;
    m.emissiveColor = new Color3(0.6, 2.0, 2.4);
    return m;
  }

  update(dt) {
    this.t += dt;
    if ((this._frame++ % 2) !== 0) return;
    this._drawRadar();
    this._drawWave();
    this._drawSchem();
    this.texRadar.update();
    this.texWave.update();
    this.texSchem.update();
  }

  _drawRadar() {
    const c = this.texRadar.getContext();
    c.clearRect(0, 0, 256, 256);
    c.strokeStyle = "rgba(120,240,255,0.85)";
    c.lineWidth = 1.5;
    for (const r of [40, 80, 118]) {
      c.beginPath(); c.arc(128, 128, r, 0, Math.PI * 2); c.stroke();
    }
    c.beginPath(); c.moveTo(128, 8); c.lineTo(128, 248); c.stroke();
    c.beginPath(); c.moveTo(8, 128); c.lineTo(248, 128); c.stroke();
    // луч развёртки
    this._radarAngle += 0.09;
    c.save();
    c.translate(128, 128); c.rotate(this._radarAngle);
    const g = c.createLinearGradient(0, 0, 0, -118);
    g.addColorStop(0, "rgba(120,240,255,0.55)");
    g.addColorStop(1, "rgba(120,240,255,0)");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 118, -Math.PI / 2 - 0.5, -Math.PI / 2);
    c.closePath(); c.fill();
    c.restore();
    // метки
    for (const b of this._blips) {
      b.life -= 0.01;
      if (b.life <= 0) { b.a = Math.random() * Math.PI * 2; b.r = 20 + Math.random() * 90; b.life = 0.6 + Math.random(); }
      const x = 128 + Math.cos(b.a) * b.r, y = 128 + Math.sin(b.a) * b.r;
      c.fillStyle = `rgba(255,200,90,${Math.min(1, b.life)})`;
      c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = "rgba(120,240,255,0.9)";
    c.font = "11px monospace";
    c.fillText("SCN-04 // ПОИСК", 8, 16);
  }

  _drawWave() {
    const c = this.texWave.getContext();
    c.clearRect(0, 0, 256, 256);
    c.strokeStyle = "rgba(120,240,255,0.3)";
    c.lineWidth = 1;
    for (let y = 0; y < 256; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(256, y); c.stroke(); }
    for (let x = 0; x < 256; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 256); c.stroke(); }
    c.strokeStyle = "rgba(140,255,190,0.95)";
    c.lineWidth = 2;
    c.beginPath();
    for (let x = 0; x <= 256; x += 4) {
      const i = x / 4;
      const v = Math.sin(i * 0.22 + this.t * 3) * 0.5 + Math.sin(i * 0.53 + this.t * 5.1 + this._waveSeed[i % 64] * 6) * 0.3;
      const y = 128 + v * 70;
      x === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
    }
    c.stroke();
    c.fillStyle = "rgba(140,255,190,0.9)";
    c.font = "11px monospace";
    c.fillText("ПЛАЗМА-2 // СТАБ.", 8, 16);
    const bars = [0.6 + 0.4 * Math.sin(this.t * 2.2), 0.5 + 0.5 * Math.sin(this.t * 3.7), 0.7 + 0.3 * Math.sin(this.t * 1.3)];
    bars.forEach((b, i) => {
      c.fillStyle = "rgba(255,180,84,0.85)";
      c.fillRect(180 + i * 22, 240 - b * 140, 12, b * 140);
    });
  }

  _drawSchem() {
    const c = this.texSchem.getContext();
    c.clearRect(0, 0, 256, 256);
    c.strokeStyle = "rgba(120,240,255,0.8)";
    c.lineWidth = 1.2;
    // вращающийся «чертёж» станции: кольца и спицы
    const cx = 128, cy = 128, spin = this.t * 0.5;
    for (const r of [30, 62, 92]) {
      c.beginPath(); c.ellipse(cx, cy, r, r * 0.4, spin, 0, Math.PI * 2); c.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const a = spin + i * Math.PI / 3;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 12);
      c.lineTo(cx + Math.cos(a) * 92, cy + Math.sin(a) * 37);
      c.stroke();
      c.fillStyle = "rgba(255,200,90,0.9)";
      c.fillRect(cx + Math.cos(a) * 92 - 2, cy + Math.sin(a) * 37 - 2, 5, 5);
    }
    // сканирующая линия
    const sy = (this.t * 60) % 256;
    const g = c.createLinearGradient(0, sy - 26, 0, sy + 26);
    g.addColorStop(0, "rgba(120,240,255,0)");
    g.addColorStop(0.5, "rgba(120,240,255,0.28)");
    g.addColorStop(1, "rgba(120,240,255,0)");
    c.fillStyle = g;
    c.fillRect(0, sy - 26, 256, 52);
    c.fillStyle = "rgba(120,240,255,0.9)";
    c.font = "11px monospace";
    c.fillText("ГЕЛИОС-9 // СХЕМА", 8, 16);
  }
}

/* ================================================================ */

export class ParticleRig {
  constructor(scene, M, station, lite = false) {
    this.scene = scene;
    const zones = lite ? station.dustZones.slice(0, 3) : station.dustZones;
    // пыль
    for (const z of zones) {
      const ps = new ParticleSystem("dust", 170, scene);
      ps.particleTexture = M.texParticle;
      ps.emitter = z.pos.clone();
      ps.minEmitBox = z.size.scale(-0.5);
      ps.maxEmitBox = z.size.scale(0.5);
      ps.color1 = new Color4(0.75, 0.85, 1.0, 0.16);
      ps.color2 = new Color4(1, 1, 1, 0.10);
      ps.colorDead = new Color4(0.8, 0.85, 1, 0.0);
      ps.minSize = 0.02; ps.maxSize = 0.09;
      ps.minLifeTime = 4; ps.maxLifeTime = 9;
      ps.emitRate = 14;
      ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
      ps.direction1 = new Vector3(-0.05, -0.02, -0.05);
      ps.direction2 = new Vector3(0.05, 0.03, 0.05);
      ps.minEmitPower = 0.1; ps.maxEmitPower = 0.35;
      ps.gravity = new Vector3(0, -0.012, 0);
      ps.updateSpeed = 0.008;
      ps.start();
    }
    // искры
    const sparks = lite ? station.sparkAnchors.slice(0, 1) : station.sparkAnchors;
    for (const s of sparks) {
      const ps = new ParticleSystem("sparks", 240, scene);
      ps.particleTexture = M.texParticle;
      ps.emitter = s.pos.clone();
      ps.minEmitBox = new Vector3(-0.2, 0, -0.2);
      ps.maxEmitBox = new Vector3(0.2, 0.2, 0.2);
      ps.color1 = new Color4(1.0, 0.85, 0.45, 1);
      ps.color2 = new Color4(1.0, 0.45, 0.15, 1);
      ps.colorDead = new Color4(0.6, 0.1, 0.05, 0);
      ps.minSize = 0.018; ps.maxSize = 0.085;
      ps.minLifeTime = 0.3; ps.maxLifeTime = 0.85;
      ps.emitRate = 28;
      ps.blendMode = ParticleSystem.BLENDMODE_ADD;
      ps.direction1 = new Vector3(-0.45, 1.0, -0.45);
      ps.direction2 = new Vector3(0.45, 2.4, 0.45);
      ps.minEmitPower = 1.6; ps.maxEmitPower = 4.6;
      ps.gravity = new Vector3(0, -9.6, 0);
      ps.updateSpeed = 0.012;
      ps.start();
    }
  }
}

/* ================================================================ */

export class ShipTraffic {
  constructor(scene, M, station, lite = false) {
    this.scene = scene;
    this.ships = [];
    this.t = 0;
    this.liteTrails = false;
    const count = lite ? 2 : 3;
    for (let i = 0; i < count; i++) this._spawnFighter(M, i);
    this.freighter = this._spawnFreighter(M);
  }

  _buildFighterMesh(M, name, startPos = null) {
    const root = new TransformNode(name, this.scene);
    const hull = MeshBuilder.CreateCapsule(name + "hull", { height: 4.6, radius: 0.5, tessellation: 10 }, this.scene);
    hull.parent = root; hull.rotation.x = Math.PI / 2;
    hull.material = M.matHull; hull.isPickable = false; hull.applyFog = false;
    // позиция ДО создания трейлов — иначе первый сегмент трейла остаётся в начале координат
    if (startPos) { root.position.copyFrom(startPos); root.computeWorldMatrix(true); }
    for (const sx of [-1, 1]) {
      const w = MeshBuilder.CreateBox(name + "wing" + sx, { width: 2.4, height: 0.1, depth: 1.5 }, this.scene);
      w.parent = root; w.position.set(sx * 1.3, 0, -0.3); w.rotation.z = sx * 0.2;
      w.material = M.matStructure; w.isPickable = false; w.applyFog = false;
      const e = MeshBuilder.CreateSphere(name + "eng" + sx, { diameter: 0.5, segments: 6 }, this.scene);
      e.parent = root; e.position.set(sx * 0.5, 0, -2.5);
      e.material = M.pulseShipMat; e.isPickable = false; e.applyFog = false;
      if (!this.liteTrails) {
        e.computeWorldMatrix(true);
        const trail = new TrailMesh(name + "trail" + sx, e, this.scene, 0.15, 6, true);
        trail.material = M.holoBasic("mTrail", new Color3(1.0, 0.45, 0.12), 0.28);
        trail.isPickable = false; trail.applyFog = false;
      }
    }
    return root;
  }

  _spawnFighter(M, i) {
    // параметры орбиты и стартовая точка — до построения меша (для корректного трейла)
    const p = {
      r: 480 + Math.random() * 280,
      tilt: (Math.random() - 0.5) * 0.55,
      speed: (0.05 + Math.random() * 0.07) * (i % 2 ? 1 : -1),
      theta: Math.random() * Math.PI * 2,
      height: -160 + Math.random() * 380
    };
    const ct = Math.cos(p.theta), sth = Math.sin(p.theta);
    const p0 = new Vector3(
      p.r * ct,
      p.height + sth * p.r * Math.sin(p.tilt) * 0.35,
      p.r * sth * Math.cos(p.tilt)
    );
    const root = this._buildFighterMesh(M, "ship" + i, p0);
    root.scaling.setAll(1.6);
    this.ships.push({ root, ...p });
  }

  _spawnFreighter(M) {
    const root = new TransformNode("freighter", this.scene);
    // траектория и стартовая точка — до построения мешей и трейлов
    const dir = dirOf(Math.random() * Math.PI * 2);
    const perp = new Vector3(dir.z, 0, -dir.x).normalize();
    const side = perp.scale((700 + Math.random() * 900) * (Math.random() < 0.5 ? 1 : -1));
    const yOff = (120 + Math.random() * 280) * (Math.random() < 0.5 ? 1 : -1);
    const pos = dir.scale(-2400).add(side).add(new Vector3(0, yOff, 0));
    root.position.copyFrom(pos);
    const hull = MeshBuilder.CreateBox("frHull", { width: 16, height: 12, depth: 58 }, this.scene);
    hull.parent = root; hull.material = M.matDark; hull.isPickable = false; hull.applyFog = false;
    const nose = MeshBuilder.CreateCylinder("frNose", { diameterTop: 2, diameterBottom: 14, height: 16, tessellation: 10 }, this.scene);
    nose.parent = root; nose.rotation.x = Math.PI / 2; nose.position.set(0, 0, 36);
    nose.material = M.matHull; nose.isPickable = false; nose.applyFog = false;
    for (let i = 0; i < 4; i++) {
      const box = MeshBuilder.CreateBox("frBox" + i, { width: 11, height: 8, depth: 9 }, this.scene);
      box.parent = root; box.position.set(0, 0, -20 + i * 9.4);
      box.material = i % 2 ? M.matPanel : M.matStructure;
      box.isPickable = false; box.applyFog = false;
    }
    for (const sx of [-1, 1]) {
      const e = MeshBuilder.CreateCylinder("frEng" + sx, { diameter: 4.4, height: 3, tessellation: 12 }, this.scene);
      e.parent = root; e.rotation.x = Math.PI / 2; e.position.set(sx * 6.4, 0, -31);
      e.material = M.pulseShipMat; e.isPickable = false; e.applyFog = false;
      if (!this.liteTrails) {
        e.computeWorldMatrix(true);
        const trail = new TrailMesh("frTrail" + sx, e, this.scene, 1.8, 42, true);
        trail.material = M.holoBasic("mTrailBig", new Color3(1.0, 0.5, 0.15), 0.25);
        trail.isPickable = false; trail.applyFog = false;
      }
    }
    root.scaling.setAll(1);
    this.freighterData = { root, dir, side, yOff, pos, speed: 55 };
    return root;
  }

  update(dt) {
    this.t += dt;
    // истребители — орбиты вокруг станции
    for (const s of this.ships) {
      s.theta += s.speed * dt;
      const ct = Math.cos(s.theta), st = Math.sin(s.theta);
      const p = new Vector3(s.r * ct, s.height + st * s.r * Math.sin(s.tilt) * 0.35, s.r * st * Math.cos(s.tilt));
      s.root.position.copyFrom(p);
      const ct2 = Math.cos(s.theta + 0.05 * Math.sign(s.speed) || s.speed);
      const st2 = Math.sin(s.theta + 0.05 * Math.sign(s.speed) || s.speed);
      const pNext = new Vector3(s.r * ct2, s.height + st2 * s.r * Math.sin(s.tilt) * 0.35, s.r * st2 * Math.cos(s.tilt));
      s.root.lookAt(pNext);
    }
    // грузовик — прямой проход мимо станции (вне контура станции)
    const f = this.freighterData;
    f.pos.addInPlace(f.dir.scale(f.speed * dt));
    if (f.pos.length() > 3000) {
      f.dir = dirOf(Math.random() * Math.PI * 2);
      f.side = new Vector3(f.dir.z, 0, -f.dir.x).normalize().scale((700 + Math.random() * 900) * (Math.random() < 0.5 ? 1 : -1));
      f.yOff = (120 + Math.random() * 280) * (Math.random() < 0.5 ? 1 : -1);
      f.pos = f.dir.scale(-2400).add(f.side).add(new Vector3(0, f.yOff, 0));
    }
    f.root.position.copyFrom(f.pos);
    f.root.lookAt(f.pos.add(f.dir));
  }
}

/* ================================================================ */

export class AnimationRig {
  constructor(scene, sky, station, M, lights, holo, ships) {
    this.scene = scene;
    this.sky = sky;
    this.station = station;
    this.M = M;
    this.lights = lights;
    this.holo = holo;
    this.ships = ships;
    this.t = 0;

    // метки на кольцах реактора, чтобы вращение было видно
    station.reactorRings.forEach((ring, i) => {
      ring._baseQuat = ring.rotationQuaternion.clone();
      ring._spinDir = i % 2 ? 1 : -1;
      ring._spinSpeed = 0.5 + i * 0.35;
      for (let m = 0; m < 3; m++) {
        const a = m * Math.PI * 2 / 3;
        const mk = MeshBuilder.CreateBox("reactorMark", { width: 0.5, height: 0.22, depth: 0.22 }, scene);
        mk.parent = ring;
        mk.position.set((6.0 + i * 0.8) / 2 * Math.cos(a), 0, (6.0 + i * 0.8) / 2 * Math.sin(a));
        mk.material = M.holoBasic("mReactorMark", new Color3(3.4, 1.8, 0.6), 1);
        mk.isPickable = false;
      }
    });
    // базовые вращения голосфер-колец
    station.globeRings.forEach((r, i) => { r._w = 0.35 + i * 0.22; });
    station.bridgeRings.forEach((r, i) => { r._w = 0.4 + i * 0.25; r._baseRot = r.rotation.clone(); });
    // база пульсирующих материалов
    this._pulseBase = {};
    for (const [k, mat] of Object.entries(M.pulseMats)) {
      this._pulseBase[k] = { mat, color: mat._baseColor, base: mat._baseIntensity };
    }
    this._coreBase = station.reactorCoreMat.emissiveColor.clone();
    this._fieldBase = M.matField.emissiveColor.clone();
    this._fighterBaseY = station.fighterRoot ? station.fighterRoot.position.y : 0;
    this._fanAz = station.fan ? station.fan.rotation.y : 0;
  }

  update(dt) {
    this.t += dt;
    const t = this.t;
    const st = this.station;

    // ---- вращающееся внешнее кольцо ----
    if (st.rotRing) st.rotRing.rotation.y += dt * 0.021;

    // ---- реактор ----
    const pulse = 0.72 + 0.28 * Math.sin(t * 2.4) + 0.06 * Math.sin(t * 7.7);
    if (st.reactorCoreMat) st.reactorCoreMat.emissiveColor = this._coreBase.scale(pulse);
    if (this.lights.reactorLight) this.lights.reactorLight.intensity = 0.9 + 1.0 * pulse;
    st.reactorRings.forEach((ring) => {
      ring.rotationQuaternion = ring._baseQuat.multiply(qAxis(Axis.Y, t * ring._spinSpeed * ring._spinDir));
    });

    // ---- голосфера хаба ----
    if (st.holoGlobe) {
      st.holoGlobe.rotation.y += dt * 0.28;
      st.holoGlobe.rotation.x = Math.sin(t * 0.4) * 0.18;
    }
    st.globeRings.forEach((r, i) => {
      r.rotation.z += dt * r._w * (i % 2 ? 1 : -1);
      r.rotation.y += dt * r._w * 0.6;
    });

    // ---- мостик ----
    if (st.bridgeGlobe) st.bridgeGlobe.rotation.y += dt * 0.45;
    st.bridgeRings.forEach((r, i) => {
      const b = r._baseRot;
      r.rotation.set(b.x + Math.sin(t * 0.5 + i) * 0.4, b.y + t * r._w * 0.5, b.z + t * r._w * (i % 2 ? 0.3 : -0.3));
    });

    // турбина (вращение вокруг локальной оси Z модуля)
    if (st.fan) {
      st.fan.rotationQuaternion = Quaternion.RotationYawPitchRoll(this._fanAz, 0, 0)
        .multiply(qAxis(Axis.Z, t * 5.5));
    }

    // ---- парящие элементы ----
    for (const c of st.floatingCrates) {
      c.node.position.y = c.baseY + Math.sin(t * 0.85 + c.phase) * 0.28;
      c.node.rotation.y += dt * 0.35;
    }
    if (st.fighterRoot) {
      st.fighterRoot.position.y = this._fighterBaseY + Math.sin(t * 0.7) * 0.16;
      st.fighterRoot.rotation.z = Math.sin(t * 0.5) * 0.02;
    }

    // ---- силовое поле шлюза ----
    if (st.fieldMesh) {
      const fl = 1 + 0.16 * Math.sin(t * 9.3) + 0.09 * Math.sin(t * 23.7);
      this.M.matField.emissiveColor = this._fieldBase.scale(fl);
    }

    // ---- маячки ----
    const pulses = {
      red: 2.0 + 1.9 * Math.abs(Math.sin(t * 2.1)),
      white: 2.2 + 1.5 * Math.sin(t * 3.2),
      cyan: 2.3 + 1.1 * Math.sin(t * 1.6),
      orange: 2.4 + 1.4 * Math.sin(t * 4.1)
    };
    for (const [k, v] of Object.entries(pulses)) {
      const p = this._pulseBase[k];
      if (p && p.color) p.mat.emissiveColor = p.color.scale(v);
    }
    // ходовые огни кораблей
    if (this.M.pulseShipMat && this._pulseBase.orange) {
      this.M.pulseShipMat.emissiveColor = this._pulseBase.orange.color.scale(2.6 + 0.5 * Math.sin(t * 6));
    }

    // ---- планета / небо / голограммы / корабли ----
    this.sky.update(dt);
    this.holo.update(dt);
    this.ships.update(dt);
  }
}
