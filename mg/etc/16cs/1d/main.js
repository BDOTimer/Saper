"use strict";

/* ============================================================
   ORBITAL STATION «KEPLER-7»
   Модули: LightingRig, StationBuilder, HoloPanels, ShipFleet,
           PlayerController, CinematicIntro
   Физика игрока: встроенные коллизии Babylon (эллипсоид +
   гравитация) — плагин физики не нужен.
   ============================================================ */

const COLORS = {
  neonCyan:  [0.25, 0.90, 1.00],
  neonRed:   [1.00, 0.15, 0.20],
  neonAmber: [1.00, 0.62, 0.10],
  neonBlue:  [0.20, 0.45, 1.00],
};

// ---------- Утилиты ----------

function makeGlowTexture(scene) {
  const dt = new BABYLON.DynamicTexture("glowTex", { width: 64, height: 64 }, scene, false);
  const ctx = dt.getContext();
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, "rgba(255,255,255,.6)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  dt.update();
  dt.hasAlpha = true;
  return dt;
}

function makeEnvTexture(scene) {
  // Процедурная кубическая карта: 6 граней через canvas → data-URL.
  try {
    const size = 64;
    const faces = [];
    for (let f = 0; f < 6; f++) {
      const cv = document.createElement("canvas");
      cv.width = size; cv.height = size;
      const ctx = cv.getContext("2d");
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        const t = y / size;
        const base = 8 + Math.round(18 * Math.abs(t - 0.5) * 2);
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          let r = base * 0.4, g = base * 0.7, b = base + 12;
          if (Math.random() < 0.004) { // звезда
            const b2 = 140 + Math.random() * 115;
            r = b2; g = b2; b = 255;
          }
          img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      faces.push(cv.toDataURL());
    }
    const env = new BABYLON.CubeTexture("", scene, faces);
    env.coordinatesMode = BABYLON.Texture.CUBIC_MODE;
    return env;
  } catch (e) {
    console.warn("env texture skipped:", e && e.message);
    return null;
  }
}


function makePBR(scene, name, hex, metallic, roughness, maxLights) {
  const m = new BABYLON.PBRMaterial(name, scene);
  m.albedoColor = BABYLON.Color3.FromHexString(hex);
  m.metallic = metallic;
  m.roughness = roughness;
  m.maxSimultaneousLights = maxLights || 8;
  return m;
}

function makeNeon(scene, name, rgb, intensity) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.emissiveColor = new BABYLON.Color3(rgb[0], rgb[1], rgb[2]).scale(intensity || 1);
  m.disableLighting = true;
  return m;
}

function makeGlass(scene, name) {
  const m = new BABYLON.PBRMaterial(name, scene);
  m.albedoColor = new BABYLON.Color3(0.6, 0.8, 1.0);
  m.alpha = 0.16;
  m.metallic = 0;
  m.roughness = 0.05;
  m.backFaceCulling = false;
  m.emissiveColor = new BABYLON.Color3(0.02, 0.05, 0.08);
  return m;
}

// ---------- Освещение ----------

class LightingRig {
  constructor(scene) {
    this.scene = scene;
    this.pulsers = [];

    const hemi = new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 1, 0), scene);
    hemi.intensity = 0.45;
    hemi.diffuse = new BABYLON.Color3(0.55, 0.65, 0.85);
    hemi.groundColor = new BABYLON.Color3(0.08, 0.08, 0.12);

    const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-0.5, -0.7, 0.4), scene);
    sun.intensity = 1.5;
    sun.diffuse = new BABYLON.Color3(1.0, 0.95, 0.85);

    this.coreLight = new BABYLON.PointLight("coreLight", new BABYLON.Vector3(0, 3, 0), scene);
    this.coreLight.diffuse = new BABYLON.Color3(1.0, 0.45, 0.15);
    this.coreLight.intensity = 12;

    const hangar = new BABYLON.PointLight("hangarLight", new BABYLON.Vector3(58, 5, 0), scene);
    hangar.diffuse = new BABYLON.Color3(0.4, 0.7, 1.0);
    hangar.intensity = 8;

    const bridge = new BABYLON.PointLight("bridgeLight", new BABYLON.Vector3(0, 8, 0), scene);
    bridge.diffuse = new BABYLON.Color3(0.35, 0.6, 1.0);
    bridge.intensity = 10;
  }

  addCorridorLight(x, z) {
    const l = new BABYLON.PointLight("corr", new BABYLON.Vector3(x, 2.9, z), this.scene);
    l.diffuse = new BABYLON.Color3(0.3, 0.8, 1.0);
    l.intensity = 5;
    return l;
  }

  registerPulser(material, rgb, speed, phase) {
    this.pulsers.push({
      mat: material,
      base: new BABYLON.Color3(rgb[0], rgb[1], rgb[2]),
      speed: speed || 2, phase: phase || 0,
    });
  }

  update(t) {
    this.coreLight.intensity = 10 + Math.sin(t * 3) * 3;
    for (const p of this.pulsers) {
      const k = 0.55 + 0.45 * Math.sin(t * p.speed + p.phase);
      p.mat.emissiveColor = p.base.scale(k);
    }
  }
}

// ---------- Построение станции ----------

class StationBuilder {
  constructor(scene, rig) {
    this.scene = scene;
    this.rig = rig;
    this.collidables = [];

    this.matHull      = makePBR(scene, "hull",   "#39414d", 0.85, 0.45);
    this.matHullDark  = makePBR(scene, "hullD",  "#20242c", 0.7, 0.6);
    this.matFloor     = makePBR(scene, "floor",  "#2a3039", 0.55, 0.55);
    this.matTrim      = makePBR(scene, "trim",   "#4c5563", 0.9, 0.3);
    this.matGlass     = makeGlass(scene, "glass");
    this.matCyan      = makeNeon(scene, "neonCyan", COLORS.neonCyan, 1.4);
    this.matRed       = makeNeon(scene, "neonRed",  COLORS.neonRed, 1.2);
    this.matAmber     = makeNeon(scene, "neonAmber", COLORS.neonAmber, 1.2);
    this.matCore      = makeNeon(scene, "core", COLORS.neonAmber, 2.2);
    this.rig.registerPulser(this.matCore, COLORS.neonAmber, 1.2);
    this.rig.registerPulser(this.matRed, COLORS.neonRed, 2.4);
  }

  solid(mesh) { mesh.checkCollisions = true; this.collidables.push(mesh); return mesh; }
  decor(mesh) { mesh.checkCollisions = false; return mesh; }

  buildAll() {
    this.buildHub();
    this.buildCorridors();
    this.buildRing();
    this.buildModules();
    this.buildHangar();
    this.buildBridge();
    this.buildExterior();
  }

  buildSegmentedWall(name, radius, yBase, height, segH, gaps, material) {
    const N = 72;
    const step = (Math.PI * 2) / N;
    const arcLen = radius * step;
    const base = BABYLON.MeshBuilder.CreateBox(name + "seg", {
      width: 0.4, height: segH, depth: arcLen * 0.94,
    }, this.scene);
    base.material = material;
    base.isVisible = false;

    for (let i = 0; i < N; i++) {
      const a = i * step;
      const skip = gaps.some(g => {
        let d = Math.abs(((a - g) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
        return d < step * 1.6;
      });
      if (skip) continue;
      const inst = base.createInstance(name + "s" + i);
      inst.position.set(Math.cos(a) * radius, yBase + segH / 2, Math.sin(a) * radius);
      inst.rotation.y = -a + Math.PI / 2;
      inst.checkCollisions = true;
      this.collidables.push(inst);
    }
    return base;
  }

  buildHub() {
    const s = this.scene;
    this.solid(BABYLON.MeshBuilder.CreateCylinder("hubFloor", { diameter: 28, height: 0.3, tessellation: 48 }, s))
      .position.y = -0.15;
    this.solid(BABYLON.MeshBuilder.CreateCylinder("hubCeil", { diameter: 28, height: 0.3, tessellation: 48 }, s))
      .position.y = 6.15;

    const gaps = [];
    for (let i = 0; i < 6; i++) gaps.push(i * Math.PI / 3);
    this.buildSegmentedWall("hubWall", 14, 0, 6, 6, gaps, this.matHull);

    const core = BABYLON.MeshBuilder.CreateCylinder("core", { diameter: 5, height: 6, tessellation: 24 }, s);
    core.position.y = 3;
    core.material = this.matCore;
    this.decor(core);

    const coreShell = BABYLON.MeshBuilder.CreateCylinder("coreShell", { diameter: 7, height: 6, tessellation: 24, cap: BABYLON.Mesh.NO_CAP, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, s);
    coreShell.position.y = 3;
    coreShell.material = this.matHullDark;
    this.decor(coreShell);
  }

  buildCorridors() {
    const s = this.scene;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const dir = new BABYLON.Vector3(Math.cos(a), 0, Math.sin(a));
      const rIn = 13.5, rOut = 45;
      const len = rOut - rIn;
      const mid = (rIn + rOut) / 2;
      const cx = dir.x * mid, cz = dir.z * mid;
      const rotY = -a + Math.PI / 2;

      const mk = (w, h, d, x, y, z, mat) => {
        const b = BABYLON.MeshBuilder.CreateBox("corr" + i, { width: w, height: h, depth: d }, s);
        b.position.set(x, y, z);
        b.rotation.y = rotY;
        b.material = mat;
        return b;
      };

      this.solid(mk(4.2, 0.3, len, cx, -0.15, cz, this.matFloor));
      this.solid(mk(0.35, 3.2, len, cx + dir.z * 2.0, 1.6, cz - dir.x * 2.0, this.matHull));
      this.solid(mk(0.35, 3.2, len, cx - dir.z * 2.0, 1.6, cz + dir.x * 2.0, this.matHull));
      this.solid(mk(4.4, 0.3, len, cx, 3.35, cz, this.matHullDark));

      const strip1 = mk(0.1, 0.12, len, cx + dir.z * 1.8, 0.12, cz - dir.x * 1.8, this.matCyan);
      const strip2 = mk(0.1, 0.12, len, cx - dir.z * 1.8, 0.12, cz + dir.x * 1.8, this.matCyan);
      this.decor(strip1); this.decor(strip2);

      this.decor(mk(0.3, 0.3, len, cx + dir.z * 1.2, 2.9, cz - dir.x * 1.2, this.matTrim));
      this.decor(mk(0.3, 0.3, len, cx - dir.z * 1.2, 2.9, cz + dir.x * 1.2, this.matTrim));

      const lampBase = BABYLON.MeshBuilder.CreateBox("lampBase", { width: 1.2, height: 0.08, depth: 0.5 }, s);
      lampBase.material = this.matCyan;
      lampBase.isVisible = false;
      for (let d = rIn + 4; d < rOut - 2; d += 6) {
        const li = lampBase.createInstance("lamp" + i + d.toFixed(0));
        li.position.set(dir.x * d, 3.18, dir.z * d);
        li.rotation.y = rotY;
        this.decor(li);
      }
      this.rig.addCorridorLight(dir.x * mid, dir.z * mid);
    }
  }

  buildRing() {
    const s = this.scene;
    this.solid(BABYLON.MeshBuilder.CreateCylinder("ringFloor", { diameter: 89.4, height: 0.3, tessellation: 96 }, s)).position.y = -0.15;
    this.solid(BABYLON.MeshBuilder.CreateCylinder("ringCeil", { diameter: 89.4, height: 0.3, tessellation: 96 }, s)).position.y = 5.45;

    const gaps = [];
    for (let i = 0; i < 6; i++) gaps.push(i * Math.PI / 3);
    this.buildSegmentedWall("ringOuterLo", 44.6, 0,   2.5, 2.5, gaps, this.matHull);
    this.buildSegmentedWall("ringOuterHi", 44.6, 2.5, 2.3, 2.3, gaps, this.matGlass);
    this.buildSegmentedWall("ringOuterTop", 44.6, 4.8, 0.4, 0.4, gaps, this.matHull);
    this.buildSegmentedWall("ringInnerLo", 41.4, 0,   2.5, 2.5, gaps, this.matHullDark);
    this.buildSegmentedWall("ringInnerHi", 41.4, 2.5, 2.3, 2.3, gaps, this.matGlass);
    this.buildSegmentedWall("ringInnerTop", 41.4, 4.8, 0.4, 0.4, gaps, this.matHullDark);

    const t1 = BABYLON.MeshBuilder.CreateTorus("ringNeonOut", { diameter: 89, thickness: 0.12, tessellation: 96 }, s);
    t1.position.y = 2.6; t1.material = this.matCyan; this.decor(t1);
    const t2 = BABYLON.MeshBuilder.CreateTorus("ringNeonIn", { diameter: 82.6, thickness: 0.12, tessellation: 96 }, s);
    t2.position.y = 2.6; t2.material = this.matRed; this.decor(t2);

    const greeble = BABYLON.MeshBuilder.CreateBox("greeble", { width: 2.5, height: 1.0, depth: 0.6 }, s);
    greeble.material = this.matHullDark;
    greeble.isVisible = false;
    for (let i = 0; i < 48; i++) {
      const a = i * Math.PI / 24 + Math.random() * 0.1;
      const g = greeble.createInstance("gr" + i);
      g.position.set(Math.cos(a) * 45.4, 2.5 + Math.random() * 2, Math.sin(a) * 45.4);
      g.rotation.y = -a + Math.PI / 2;
      this.decor(g);
    }
  }

  buildModules() {
    const s = this.scene;
    const angles = [Math.PI / 2, Math.PI * 7 / 6];
    angles.forEach((a, k) => {
      const cx = Math.cos(a) * 58, cz = Math.sin(a) * 58;
      const mod = BABYLON.MeshBuilder.CreateCylinder("module" + k, { diameter: 14, height: 22, tessellation: 32 }, s);
      mod.rotation.z = Math.PI / 2;
      mod.rotation.y = -a;
      mod.position.set(cx, 3, cz);
      mod.material = this.matHull;
      this.solid(mod);
      mod.occlusionType = BABYLON.AbstractMesh.OCCLUSION_TYPE_STRICT;

      const port = BABYLON.MeshBuilder.CreateTorus("port" + k, { diameter: 14.4, thickness: 0.5, tessellation: 48 }, s);
      port.position.set(cx, 3, cz);
      port.rotation.y = Math.PI / 2;
      port.rotation.x = a;
      port.material = this.matAmber;
      this.decor(port);

      const gang = BABYLON.MeshBuilder.CreateBox("gang" + k, { width: 3, height: 3.4, depth: 16 }, s);
      gang.position.set(Math.cos(a) * 50, 1.7, Math.sin(a) * 50);
      gang.rotation.y = -a + Math.PI / 2;
      gang.material = this.matHullDark;
      this.solid(gang);
    });
  }

  buildHangar() {
    const s = this.scene;
    const mk = (w, h, d, x, y, z) => {
      const b = BABYLON.MeshBuilder.CreateBox("hg", { width: w, height: h, depth: d }, s);
      b.position.set(x, y, z);
      b.material = this.matHull;
      return b;
    };
    this.solid(mk(30, 0.3, 22, 61, -0.15, 0));
    this.solid(mk(30, 0.3, 22, 61, 8.15, 0));
    this.solid(mk(0.4, 8, 22, 61, 4, -11));
    this.solid(mk(0.4, 8, 22, 61, 4, 11));
    this.solid(mk(0.6, 8, 22.6, 76.2, 4, 0));

    const frame1 = mk(0.8, 8, 1.2, 45.8, 4, -11);
    const frame2 = mk(0.8, 8, 1.2, 45.8, 4, 11);
    this.decor(frame1); this.decor(frame2);
    const gateNeon = BABYLON.MeshBuilder.CreateBox("gateNeon", { width: 0.5, height: 7.8, depth: 0.6 }, s);
    gateNeon.position.set(76.0, 4, 0);
    gateNeon.material = this.matRed;
    this.decor(gateNeon);
    const barrier = BABYLON.MeshBuilder.CreateBox("barrier", { width: 0.5, height: 8, depth: 23 }, s);
    barrier.position.set(75.6, 4, 0);
    barrier.isVisible = false;
    barrier.checkCollisions = true;
    this.collidables.push(barrier);

    const hull = BABYLON.MeshBuilder.CreateCapsule("shuttleHull", { radius: 1.2, height: 6, tessellation: 16 }, s);
    hull.rotation.z = Math.PI / 2;
    hull.position.set(66, 1.6, -3);
    hull.material = this.matHull;
    this.decor(hull);
    const engine = BABYLON.MeshBuilder.CreateCylinder("shuttleEng", { diameterTop: 0.4, diameterBottom: 1.4, height: 1.2, tessellation: 16 }, s);
    engine.rotation.z = Math.PI / 2;
    engine.position.set(68.8, 1.6, -3);
    engine.material = this.matCyan;
    this.decor(engine);
  }

  buildBridge() {
    const s = this.scene;
    const dome = BABYLON.MeshBuilder.CreateSphere("bridgeDome", { diameter: 20, segments: 24, sideOrientation: BABYLON.Mesh.DOUBLESIDE, slice: 0.5 }, s);
    dome.position.y = 6.2;
    dome.material = this.matGlass;
    this.decor(dome);

    const ring = BABYLON.MeshBuilder.CreateTorus("bridgeRing", { diameter: 20.4, thickness: 0.5, tessellation: 64 }, s);
    ring.position.y = 6.2;
    ring.material = this.matCyan;
    this.decor(ring);

    const console_ = BABYLON.MeshBuilder.CreateCylinder("console", { diameterTop: 4, diameterBottom: 2, height: 1.2, tessellation: 24 }, s);
    console_.position.y = 6.8;
    console_.material = this.matHullDark;
    this.decor(console_);
  }

  buildExterior() {
    const s = this.scene;
    this.outerRing = new BABYLON.TransformNode("outerRingGroup", s);
    const torus = BABYLON.MeshBuilder.CreateTorus("outerTorus", { diameter: 132, thickness: 2.2, tessellation: 128 }, s);
    torus.position.y = 3;
    torus.parent = this.outerRing;
    torus.material = this.matHullDark;

    const neon = BABYLON.MeshBuilder.CreateTorus("outerNeon", { diameter: 132.5, thickness: 0.35, tessellation: 128 }, s);
    neon.position.y = 3;
    neon.parent = this.outerRing;
    neon.material = this.matCyan;
    this.rig.registerPulser(neon.material, COLORS.neonCyan, 0.8);

    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const pylon = BABYLON.MeshBuilder.CreateBox("pylon" + i, { width: 0.8, height: 26, depth: 0.8 }, s);
      pylon.position.set(Math.cos(a) * 68, 16, Math.sin(a) * 68);
      pylon.material = this.matTrim;
      this.decor(pylon);
      const tip = BABYLON.MeshBuilder.CreateSphere("tip" + i, { diameter: 1.2, segments: 12 }, s);
      tip.position.set(Math.cos(a) * 68, 29.5, Math.sin(a) * 68);
      tip.material = this.matRed;
      this.decor(tip);
      this.rig.registerPulser(tip.material, COLORS.neonRed, 1.5 + i * 0.3, i);
    }
  }
}

// ---------- Голограммы ----------

class HoloPanels {
  constructor(scene, rig) {
    this.panels = [];
    this.frame = 0;
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 + 0.4;
      const dt = new BABYLON.DynamicTexture("holoTex" + i, { width: 512, height: 256 }, scene, false);
      const mat = new BABYLON.StandardMaterial("holo" + i, scene);
      mat.emissiveTexture = dt;
      mat.opacityTexture = dt;
      mat.disableLighting = true;
      mat.alpha = 0.75;
      mat.emissiveColor = new BABYLON.Color3(0.3, 1.0, 1.2);

      const plane = BABYLON.MeshBuilder.CreatePlane("holoPlane" + i, { width: 6, height: 3 }, scene);
      plane.position.set(Math.cos(a) * 8, 2.8 + i * 0.4, Math.sin(a) * 8);
      plane.rotation.y = -a + Math.PI / 2;
      plane.material = mat;
      this.panels.push({ plane, dt, ctx: dt.getContext(), phase: i * 2 });
      rig.pulsers.push({
        mat, base: new BABYLON.Color3(0.3, 1.0, 1.2),
        speed: 0.7 + i * 0.2, phase: i,
      });
    }
  }

  update(frame) {
    this.frame = frame;
    for (const p of this.panels) {
      if (frame % 6 !== p.phase % 6) continue;
      const ctx = p.ctx;
      ctx.clearRect(0, 0, 512, 256);
      ctx.fillStyle = "rgba(80,240,255,0.06)";
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = "rgba(120,245,255,0.9)";
      ctx.strokeRect(4, 4, 504, 248);
      ctx.fillStyle = "#8ff6ff";
      ctx.font = "24px monospace";
      ctx.fillText("СИСТЕМА: НОМИНАЛ", 24, 44);
      ctx.fillText("РЕАКТОР: " + (86 + Math.round(Math.sin(this.frame * 0.05 + p.phase) * 8)) + "%", 24, 80);
      ctx.fillText("ЭКИПАЖ: 147 · ОРБИТА СТАБ.", 24, 116);
      ctx.beginPath();
      for (let x = 0; x < 460; x += 8) {
        const y = 190 + Math.sin(x * 0.08 + this.frame * 0.3 + p.phase) * 22 * Math.sin(x * 0.013);
        x === 0 ? ctx.moveTo(x + 24, y) : ctx.lineTo(x + 24, y);
      }
      ctx.strokeStyle = "rgba(140,250,255,0.95)";
      ctx.lineWidth = 2;
      ctx.stroke();
      p.dt.update();
      p.plane.rotation.z = Math.sin(this.frame * 0.01 + p.phase) * 0.03;
    }
  }
}

// ---------- Корабли на фоне ----------

class ShipFleet {
  constructor(scene) {
    this.ships = [];
    const hullMat = makePBR(scene, "shipHull", "#585f6b", 0.9, 0.35);
    const engMat = makeNeon(scene, "shipEng", COLORS.neonCyan, 3);
    for (let i = 0; i < 3; i++) {
      const body = BABYLON.MeshBuilder.CreateCapsule("ship" + i, { radius: 1.0, height: 7, tessellation: 12 }, scene);
      body.rotation.z = Math.PI / 2;
      body.material = hullMat;
      const wing = BABYLON.MeshBuilder.CreateBox("wing" + i, { width: 6, height: 0.2, depth: 2 }, scene);
      wing.material = hullMat;
      const engine = BABYLON.MeshBuilder.CreateCylinder("eng" + i, { diameterTop: 0.5, diameterBottom: 1.2, height: 1.5, tessellation: 12 }, scene);
      engine.rotation.z = Math.PI / 2;
      engine.position.x = 4;
      engine.material = engMat;
      const merged = BABYLON.Mesh.MergeMeshes([body, wing, engine], true, true, undefined, false, false);
      merged.name = "shipMerged" + i;
      this.ships.push({
        mesh: merged,
        radius: 160 + i * 45,
        y: 25 + i * 30,
        speed: 0.05 + i * 0.02,
        phase: i * 2.1,
      });
    }
  }

  update(t) {
    for (const s of this.ships) {
      const a = t * s.speed + s.phase;
      s.mesh.position.set(Math.cos(a) * s.radius, s.y + Math.sin(a * 2) * 6, Math.sin(a) * s.radius);
      s.mesh.rotation.y = -a;
    }
  }
}

// ---------- Игрок ----------

class PlayerController {
  constructor(scene, canvas) {
    this.scene = scene;
    this.canvas = canvas;
    this.cam = new BABYLON.UniversalCamera("player", new BABYLON.Vector3(0, 3, 6), scene);
    this.cam.minZ = 0.15;
    this.cam.maxZ = 3000;
    this.cam.speed = 0.13;
    this.cam.inertia = 0.75;
    this.cam.angularSensibility = 900;
    this.cam.ellipsoid = new BABYLON.Vector3(0.5, 0.9, 0.5);
    this.cam.checkCollisions = true;
    this.cam.applyGravity = true;
    this.cam.gravity = new BABYLON.Vector3(0, -0.28, 0);
    this.cam.keysUp = [87];
    this.cam.keysDown = [83];
    this.cam.keysLeft = [65];
    this.cam.keysRight = [68];

    this.cam.inputs.removeByType("FreeCameraMouseInput");
    this.yaw = 0; this.pitch = 0;
    document.addEventListener("mousemove", (e) => {
      if (document.pointerLockElement !== canvas) return;
      this.yaw -= e.movementX * 0.0022;
      this.pitch -= e.movementY * 0.0022;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));
      this.cam.rotation.set(this.pitch, this.yaw, 0);
    });

    this.jumping = false;
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" && !this.jumping && this.isGrounded()) {
        this.jumping = true;
        this.cam.cameraDirection.y = 0.7;
      }
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.cam.speed = 0.32;
    });
    window.addEventListener("keyup", (e) => {
      if (e.code === "Space") this.jumping = false;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.cam.speed = 0.13;
    });
  }

  isGrounded() {
    const ray = new BABYLON.Ray(this.cam.position, new BABYLON.Vector3(0, -1, 0), 1.15);
    const hit = this.scene.pickWithRay(ray, m => m.checkCollisions === true);
    return !!hit && !!hit.hit;
  }

  activate() {
    this.scene.activeCamera = this.cam;
    this.cam.rotation.set(this.pitch, this.yaw, 0);
    this.canvas.requestPointerLock();
  }
}

// ---------- Кинематографичный вступительный облёт ----------

class CinematicIntro {
  constructor(scene, done) {
    this.scene = scene;
    this.done = done;
    const cam = new BABYLON.ArcRotateCamera("intro", -2.4, 1.45, 340, new BABYLON.Vector3(0, 3, 0), scene);
    cam.maxZ = 3000;
    this.cam = cam;
    scene.activeCamera = cam;

    const ease = new BABYLON.QuadraticEase();
    ease.setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEINOUT);

    const animAlpha = new BABYLON.Animation("ia", "alpha", 60, BABYLON.Animation.ANIMATIONTYPE_FLOAT, BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT);
    animAlpha.setKeys([{ frame: 0, value: -2.4 }, { frame: 900, value: 0.7 }]);
    animAlpha.setEasingFunction(ease);

    const animRadius = new BABYLON.Animation("ir", "radius", 60, BABYLON.Animation.ANIMATIONTYPE_FLOAT, BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT);
    animRadius.setKeys([{ frame: 0, value: 340 }, { frame: 900, value: 95 }]);
    animRadius.setEasingFunction(ease);

    const animBeta = new BABYLON.Animation("ib", "beta", 60, BABYLON.Animation.ANIMATIONTYPE_FLOAT, BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT);
    animBeta.setKeys([{ frame: 0, value: 1.45 }, { frame: 450, value: 1.05 }, { frame: 900, value: 1.25 }]);
    animBeta.setEasingFunction(ease);

    cam.animations = [animAlpha, animRadius, animBeta];
    scene.beginAnimation(cam, 0, 900, false);
    this.timer = setTimeout(() => this.finish(), 15000);
    this.onSkip = () => this.finish();
    window.addEventListener("keydown", this.onSkip);
    window.addEventListener("pointerdown", this.onSkip);
  }

  finish() {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
    window.removeEventListener("keydown", this.onSkip);
    window.removeEventListener("pointerdown", this.onSkip);
    this.done(this.cam);
  }
}

// ---------- Сборка ----------

async function main() {
  const canvas = document.getElementById("renderCanvas");
  const engine = new BABYLON.Engine(canvas, true);
  const scene = new BABYLON.Scene(engine);

  scene.clearColor = new BABYLON.Color4(0.004, 0.006, 0.015, 1);
  scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
  scene.fogColor = new BABYLON.Color3(0.01, 0.02, 0.04);
  scene.fogDensity = 0.0035;
  scene.collisionsEnabled = true;

  const rig = new LightingRig(scene);
  scene.environmentTexture = makeEnvTexture(scene);
  scene.environmentIntensity = 0.65;

  const builder = new StationBuilder(scene, rig);

  // Если env-текстура не создалась — приглушаем металл, иначе PBR темнеет
  if (!scene.environmentTexture) {
    [builder.matHull, builder.matHullDark, builder.matTrim].forEach(m => m.metallic = 0.35);
  }

  const holos = new HoloPanels(scene, rig);
  const fleet = new ShipFleet(scene);
  builder.buildAll();

  const player = new PlayerController(scene, canvas);

  // Планета за стеклом
  const planet = BABYLON.MeshBuilder.CreateSphere("planet", { diameter: 260, segments: 48 }, scene);
  planet.position.set(320, 60, -480);
  const pMat = new BABYLON.StandardMaterial("planetMat", scene);
  const pt = new BABYLON.DynamicTexture("planetTex", { width: 256, height: 128 }, scene, false);
  const pctx = pt.getContext();
  const grad = pctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "#1a3a5c");
  grad.addColorStop(0.5, "#3a7ea8");
  grad.addColorStop(1, "#0d2438");
  pctx.fillStyle = grad;
  pctx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 60; i++) {
    pctx.fillStyle = "rgba(255,255,255," + (0.03 + Math.random() * 0.08) + ")";
    pctx.beginPath();
    pctx.ellipse(Math.random() * 256, Math.random() * 128, 10 + Math.random() * 30, 3 + Math.random() * 7, Math.random() * 3, 0, 7);
    pctx.fill();
  }
  pt.update();
  pMat.diffuseTexture = pt;
  pMat.emissiveColor = new BABYLON.Color3(0.04, 0.1, 0.16);
  pMat.specularColor = new BABYLON.Color3(0, 0, 0);
  planet.material = pMat;
  planet.fogEnabled = false;

  // Звёздное небо
  const stars = new BABYLON.ParticleSystem("stars", 4000, scene);
  stars.particleTexture = makeGlowTexture(scene);
  stars.emitter = new BABYLON.Vector3(0, 0, 0);
  stars.emitterType = new BABYLON.SphereParticleEmitter(900, 300);
  stars.minSize = 0.5; stars.maxSize = 2.2;
  stars.color1 = new BABYLON.Color4(1, 1, 1, 1);
  stars.color2 = new BABYLON.Color4(0.7, 0.8, 1, 0.9);
  stars.emitRate = 0;
  stars.manualEmitCount = 4000;
  stars.minLifetime = 1e9; stars.maxLifetime = 1e9;
  stars.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
  stars.start();
  stars.fogEnabled = false;

  // Пыль в коридорах
  const dust = new BABYLON.ParticleSystem("dust", 600, scene);
  dust.particleTexture = makeGlowTexture(scene);
  dust.emitter = new BABYLON.Vector3(0, 2, 30);
  dust.minEmitBox = new BABYLON.Vector3(-70, 0, -70);
  dust.maxEmitBox = new BABYLON.Vector3(70, 4, 70);
  dust.minSize = 0.02; dust.maxSize = 0.1;
  dust.color1 = new BABYLON.Color4(0.7, 0.85, 1, 0.15);
  dust.color2 = new BABYLON.Color4(0.5, 0.7, 0.9, 0.08);
  dust.emitRate = 80;
  dust.minLifetime = 6; dust.maxLifetime = 14;
  dust.gravity = new BABYLON.Vector3(0, -0.004, 0);
  dust.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
  dust.start();

  // Искры у реактора
  const sparks = new BABYLON.ParticleSystem("sparks", 300, scene);
  sparks.particleTexture = makeGlowTexture(scene);
  sparks.emitter = new BABYLON.Vector3(0, 2.5, 0);
  sparks.minEmitBox = new BABYLON.Vector3(-3.6, -2, -3.6);
  sparks.maxEmitBox = new BABYLON.Vector3(3.6, 2, 3.6);
  sparks.minSize = 0.05; sparks.maxSize = 0.2;
  sparks.color1 = new BABYLON.Color4(1, 0.7, 0.2, 1);
  sparks.color2 = new BABYLON.Color4(1, 0.4, 0.1, 0.8);
  sparks.emitRate = 120;
  sparks.minLifetime = 0.4; sparks.maxLifetime = 1.2;
  sparks.direction1 = new BABYLON.Vector3(-0.2, 1, -0.2);
  sparks.direction2 = new BABYLON.Vector3(0.2, 2.5, 0.2);
  sparks.minEmitPower = 0.5; sparks.maxEmitPower = 1.5;
  sparks.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
  sparks.start();

  // Пост-обработка и свечение — под страховкой
  let pipeline = null, glow = null;
  try {
    pipeline = new BABYLON.DefaultRenderingPipeline("pipe", true, scene, [scene.activeCamera]);
    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 0.75;
    pipeline.bloomWeight = 0.55;
    pipeline.bloomKernel = 64;
    pipeline.bloomScale = 0.5;
    pipeline.fxaaEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipeline.imageProcessing.exposure = 1.1;
  } catch (e) {
    console.warn("pipeline skipped:", e && e.message);
  }
  try {
    glow = new BABYLON.GlowLayer("glow", scene);
    glow.intensity = 0.9;
  } catch (e) {
    console.warn("glow skipped:", e && e.message);
  }

  // Игровой цикл
  let t = 0, frame = 0;
  const coords = document.getElementById("coords");
  scene.registerBeforeRender(() => {
    const dt = scene.getAnimationRatio();
    t += dt * 0.016;
    frame++;
    builder.outerRing.rotation.y += 0.0008 * dt;
    rig.update(t);
    holos.update(frame);
    fleet.update(t);
    coords.textContent =
      "X " + player.cam.position.x.toFixed(1) +
      "  Y " + player.cam.position.y.toFixed(1) +
      "  Z " + player.cam.position.z.toFixed(1);
  });

  engine.runRenderLoop(() => scene.render());
  window.addEventListener("resize", () => engine.resize());

  // Загрузка → кинематика → игра
  const loadfill = document.getElementById("loadfill");
  loadfill.style.width = "100%";
  const loadingEl = document.getElementById("loading");
  const clickEl = document.getElementById("clickToPlay");
  const hudEl = document.getElementById("hud");

  setTimeout(() => {
    loadingEl.style.display = "none";
    new CinematicIntro(scene, (introCam) => {
      clickEl.style.display = "flex";
      clickEl.onclick = () => {
        clickEl.style.display = "none";
        player.activate();
        hudEl.classList.add("visible");
      };
    });
  }, 900);

  // Пауза при потере pointer lock
  document.addEventListener("pointerlockchange", () => {
    const locked = document.pointerLockElement === canvas;
    if (!locked && clickEl.style.display === "none") {
      clickEl.style.display = "flex";
    } else if (locked) {
      clickEl.style.display = "none";
      hudEl.classList.add("visible");
    }
  });
}

main().catch(err => {
  console.error(err);
  const box = document.getElementById("errorBox");
  box.style.display = "block";
  const stack = err && err.stack ? String(err.stack).split("\n").slice(0, 5).join("\n") : "";
  box.textContent = "Ошибка инициализации: " + (err && err.message ? err.message : err) + "\n" + stack;
});
