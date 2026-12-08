/**
 * MaterialLibrary — процедурные текстуры (DynamicTexture) и PBR-материалы станции.
 * Все материалы общие (shared) — экономия draw-вызовов и памяти шейдеров.
 */
import {
  DynamicTexture, Color3, Color4, PBRMaterial, StandardMaterial, Material, Texture
} from "@babylonjs/core";

/** Детерминированный ГПСЧ (mulberry32) */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class MaterialLibrary {
  constructor(scene) {
    this.scene = scene;
    this._rng = makeRng(20260212);
    this.buildTextures();
    this.buildMaterials();
  }

  /** Хелпер: canvas-подобный контекст DynamicTexture */
  _tex(name, w, h, draw, invertY = true) {
    const dt = new DynamicTexture(name, { width: w, height: h }, this.scene, true);
    const ctx = dt.getContext();
    draw(ctx, w, h, this._rng);
    dt.update(invertY);
    return dt;
  }

  buildTextures() {
    const rng = this._rng;

    // --- базовые стеновые панели: светло-серый металл с рёбрами и заклёпками ---
    this.texPanel = this._tex("tPanel", 512, 512, (c, w, h) => {
      c.fillStyle = "#6a7480"; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 128) {
        for (let x = 0; x < w; x += 128) {
          const t = 0.82 + rng() * 0.3;
          const r = Math.floor(0x6a * t), g = Math.floor(0x74 * t), b = Math.floor(0x80 * t);
          c.fillStyle = `rgb(${r},${g},${b})`;
          c.fillRect(x + 3, y + 3, 122, 122);
          // тёмный шов
          c.strokeStyle = "rgba(12,16,22,.9)"; c.lineWidth = 2;
          c.strokeRect(x + 3, y + 3, 122, 122);
          // заклёпки
          c.fillStyle = "rgba(18,24,30,.8)";
          [[14, 14], [114, 14], [14, 114], [114, 114]].forEach(([dx, dy]) => {
            c.beginPath(); c.arc(x + dx, y + dy, 3, 0, Math.PI * 2); c.fill();
          });
          // случайные вентиляционные прорези
          if (rng() < 0.3) {
            c.fillStyle = "rgba(14,18,24,.75)";
            const vx = x + 28, vy = y + 44;
            for (let i = 0; i < 5; i++) c.fillRect(vx, vy + i * 8, 68, 3);
          }
          // редкая цветная маркировка
          if (rng() < 0.16) {
            c.fillStyle = rng() < 0.5 ? "rgba(100,232,255,.5)" : "rgba(255,180,84,.5)";
            c.fillRect(x + 16, y + 100, 44, 6);
          }
        }
      }
      // мелкий шум
      for (let i = 0; i < 2600; i++) {
        c.fillStyle = `rgba(${rng() < 0.5 ? "255,255,255" : "0,0,0"},${0.03 + rng() * 0.05})`;
        c.fillRect(rng() * w, rng() * h, 1.5, 1.5);
      }
    });
    this.texPanel.uScale = 3; this.texPanel.vScale = 3;

    // --- тёмный технический металл (потолки, рамы, техкольцо) ---
    this.texDark = this._tex("tDark", 512, 512, (c, w, h) => {
      c.fillStyle = "#3a414c"; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 64) {
        for (let x = 0; x < w; x += 64) {
          const t = 0.85 + rng() * 0.22;
          c.fillStyle = `rgb(${Math.floor(0x3c * t)},${Math.floor(0x42 * t)},${Math.floor(0x4e * t)})`;
          c.fillRect(x + 2, y + 2, 60, 60);
          c.strokeStyle = "rgba(8,10,14,.9)"; c.lineWidth = 2;
          c.strokeRect(x + 2, y + 2, 60, 60);
        }
      }
      for (let i = 0; i < 2000; i++) {
        c.fillStyle = `rgba(255,255,255,${0.02 + rng() * 0.04})`;
        c.fillRect(rng() * w, rng() * h, 1.5, 1.5);
      }
    });
    this.texDark.uScale = 2; this.texDark.vScale = 2;

    // --- пол: тёмные плиты с несущей сеткой ---
    this.texFloor = this._tex("tFloor", 512, 512, (c, w, h) => {
      c.fillStyle = "#5a6370"; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 170) {
        for (let x = 0; x < w; x += 170) {
          const t = 0.85 + rng() * 0.25;
          c.fillStyle = `rgb(${Math.floor(0x63 * t)},${Math.floor(0x6d * t)},${Math.floor(0x7a * t)})`;
          c.fillRect(x + 4, y + 4, 162, 162);
          c.strokeStyle = "rgba(10,13,18,.95)"; c.lineWidth = 3;
          c.strokeRect(x + 4, y + 4, 162, 162);
          // несущая диагональ
          c.strokeStyle = "rgba(16,20,26,.6)"; c.lineWidth = 5;
          c.beginPath(); c.moveTo(x + 4, y + 166); c.lineTo(x + 166, y + 4); c.stroke();
        }
      }
      // точечные индикаторы
      for (let i = 0; i < 14; i++) {
        c.fillStyle = "rgba(100,232,255,.4)";
        c.beginPath(); c.arc(rng() * w, rng() * h, 3, 0, Math.PI * 2); c.fill();
      }
      for (let i = 0; i < 1800; i++) {
        c.fillStyle = `rgba(0,0,0,${0.03 + rng() * 0.06})`;
        c.fillRect(rng() * w, rng() * h, 2, 2);
      }
    });
    this.texFloor.uScale = 4; this.texFloor.vScale = 4;

    // --- внешняя обшивка: крупный броневой лист ---
    this.texHull = this._tex("tHull", 512, 512, (c, w, h) => {
      c.fillStyle = "#8b95a4"; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) {
        const t = 0.85 + rng() * 0.3;
        c.fillStyle = `rgb(${Math.floor(0x8b * t)},${Math.floor(0x95 * t)},${Math.floor(0xa4 * t)})`;
        c.fillRect(rng() * w * 0.7, rng() * h * 0.7, 90 + rng() * 180, 90 + rng() * 180);
      }
      c.strokeStyle = "rgba(20,26,34,.85)"; c.lineWidth = 4;
      for (let i = 0; i < 6; i++) {
        c.beginPath();
        c.moveTo(0, rng() * h); c.lineTo(w, rng() * h); c.stroke();
        c.beginPath();
        c.moveTo(rng() * w, 0); c.lineTo(rng() * w, h); c.stroke();
      }
      // технологические люки
      for (let i = 0; i < 5; i++) {
        const x = 60 + rng() * 380, y = 60 + rng() * 380, s = 34 + rng() * 30;
        c.strokeStyle = "rgba(15,20,26,.9)"; c.lineWidth = 5;
        c.strokeRect(x, y, s, s);
        c.fillStyle = "rgba(100,232,255,.35)";
        c.fillRect(x + s / 2 - 14, y + s - 8, 28, 4);
      }
      for (let i = 0; i < 1500; i++) {
        c.fillStyle = `rgba(255,255,255,${0.015 + rng() * 0.04})`;
        c.fillRect(rng() * w, rng() * h, 2, 2);
      }
    });

    // --- аварийная разметка (жёлто-чёрная диагональ) ---
    this.texHazard = this._tex("tHazard", 256, 128, (c, w, h) => {
      c.fillStyle = "#1a1c20"; c.fillRect(0, 0, w, h);
      c.save();
      c.translate(w / 2, h / 2); c.rotate(-Math.PI / 4); c.translate(-w, -h);
      for (let x = -w; x < w * 2; x += 44) {
        c.fillStyle = "#d9a13c";
        c.fillRect(x, 0, 22, h * 2.5);
      }
      c.restore();
      c.fillStyle = "rgba(10,10,12,.35)"; c.fillRect(0, 0, w, 6); c.fillRect(0, h - 6, w, 6);
    });
    this.texHazard.uScale = 4; this.texHazard.vScale = 1;

    // --- планета: океан + континенты ---
    this.texPlanet = this._tex("tPlanet", 1024, 512, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#0b2f52"); g.addColorStop(0.5, "#1160a0"); g.addColorStop(1, "#0b2f52");
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      // континенты — кластеры перекрывающихся пятен
      const blob = (cx, cy, r, col) => {
        c.fillStyle = col;
        for (let i = 0; i < 34; i++) {
          const a = rng() * Math.PI * 2, d = rng() * r * 0.8;
          const rr = r * (0.28 + rng() * 0.5);
          c.beginPath();
          c.ellipse(cx + Math.cos(a) * d * 1.7, cy + Math.sin(a) * d * 0.6, rr, rr * (0.5 + rng() * 0.5),
            rng() * Math.PI, 0, Math.PI * 2);
          c.fill();
        }
      };
      const land1 = "#2f6b33", land2 = "#9a8a4a", land3 = "#52855a";
      for (let i = 0; i < 11; i++) {
        const cx = rng() * w, cy = h * 0.2 + rng() * h * 0.6;
        blob(cx, cy, 62 + rng() * 85, [land1, land2, land3][Math.floor(rng() * 3)]);
      }
      // облачные полосы (в запечённом виде поверх, полупрозрачно)
      for (let i = 0; i < 26; i++) {
        c.fillStyle = `rgba(255,255,255,${0.04 + rng() * 0.08})`;
        const y = rng() * h, len = 120 + rng() * 380, th = 5 + rng() * 20;
        c.beginPath();
        c.ellipse(rng() * w, y, len / 2, th / 2, 0, 0, Math.PI * 2);
        c.fill();
      }
      // полярные шапки
      const cap = (y0, y1) => {
        c.fillStyle = "#e8f2ff";
        for (let x = 0; x < w; x += 8) {
          const dd = (y1 - y0) * (0.55 + 0.45 * Math.abs(Math.sin(x * 0.05)));
          c.fillRect(x, y0, 8, dd);
        }
      };
      cap(0, 26); cap(h - 30, h - 4);
    }, false);

    // --- облака планеты (отдельный слой с прозрачностью) ---
    this.texClouds = this._tex("tClouds", 1024, 512, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        const a = 0.06 + rng() * 0.14;
        c.fillStyle = `rgba(255,255,255,${a})`;
        const len = 90 + rng() * 320, th = 8 + rng() * 26;
        c.beginPath();
        c.ellipse(rng() * w, h * 0.12 + rng() * h * 0.76, len / 2, th / 2, 0, 0, Math.PI * 2);
        c.fill();
      }
    }, false);

    // --- решётка силового поля / голопанели ---
    this.texField = this._tex("tField", 256, 256, (c, w, h) => {
      c.fillStyle = "#02131c"; c.fillRect(0, 0, w, h);
      c.strokeStyle = "rgba(100,232,255,.85)"; c.lineWidth = 1.5;
      for (let x = 0; x <= w; x += 16) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
      for (let y = 0; y <= h; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      // гексагональные акценты
      c.strokeStyle = "rgba(200,255,255,.9)"; c.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        const hx = 40 + rng() * (w - 80), hy = 40 + rng() * (h - 80), r = 16 + rng() * 14;
        c.beginPath();
        for (let k = 0; k <= 6; k++) {
          const a = k / 6 * Math.PI * 2 + Math.PI / 6;
          const px = hx + Math.cos(a) * r, py = hy + Math.sin(a) * r;
          k === 0 ? c.moveTo(px, py) : c.lineTo(px, py);
        }
        c.stroke();
      }
    }, false);

    // --- радиальная точка для частиц ---
    this.texParticle = this._tex("tPart", 64, 64, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.35, "rgba(255,255,255,.65)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }, false);

    // --- сияние солнца ---
    this.texSun = this._tex("tSun", 256, 256, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, "rgba(255,252,240,1)");
      g.addColorStop(0.12, "rgba(255,244,214,.95)");
      g.addColorStop(0.3, "rgba(255,214,150,.35)");
      g.addColorStop(0.6, "rgba(255,190,120,.12)");
      g.addColorStop(1, "rgba(255,180,100,0)");
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      // лучи
      c.strokeStyle = "rgba(255,240,210,.35)"; c.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2 + 0.3;
        c.beginPath();
        c.moveTo(w / 2 + Math.cos(a) * 40, h / 2 + Math.sin(a) * 40);
        c.lineTo(w / 2 + Math.cos(a) * 118, h / 2 + Math.sin(a) * 118);
        c.stroke();
      }
    }, false);

    // --- солнечные панели ---
    this.texSolar = this._tex("tSolar", 256, 256, (c, w, h) => {
      c.fillStyle = "#0c1e46"; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        for (let x = 0; x < w; x += 16) {
          c.fillStyle = rng() < 0.12 ? "#16368a" : "#0a1a3e";
          c.fillRect(x + 1, y + 1, 14, 14);
          c.strokeStyle = "rgba(90,140,255,.5)"; c.lineWidth = 1;
          c.strokeRect(x + 1, y + 1, 14, 14);
        }
      }
      c.strokeStyle = "rgba(180,210,255,.8)"; c.lineWidth = 4;
      c.strokeRect(2, 2, w - 4, h - 4);
    }, false);
  }

  _pbr(name, opts = {}) {
    const m = new PBRMaterial(name, this.scene);
    m.metallic = opts.metallic ?? 0.85;
    m.roughness = opts.roughness ?? 0.45;
    m.albedoColor = opts.albedo ?? new Color3(0.62, 0.66, 0.72);
    m.albedoTexture = opts.tex ?? null;
    if (opts.emissive) m.emissiveColor = opts.emissive;
    if (opts.emissiveTex) m.emissiveTexture = opts.emissiveTex;
    m.environmentIntensity = 1.0;
    m.maxSimultaneousLights = 6;
    if (opts.doubleSided) { m.backFaceCulling = false; m.twoSidedLighting = true; }
    if (opts.alpha != null) {
      m.alpha = opts.alpha;
      m.transparencyMode = Material.MATERIAL_ALPHABLEND;
    }
    return m;
  }

  buildMaterials() {
    this.matHull = this._pbr("mHull", { tex: this.texHull, metallic: 0.5, roughness: 0.42, albedo: new Color3(0.94, 0.97, 1.0) });
    this.matPanel = this._pbr("mPanel", { tex: this.texPanel, metallic: 0.28, roughness: 0.52, albedo: new Color3(0.86, 0.9, 0.96) });
    this.matDark = this._pbr("mDark", { tex: this.texDark, metallic: 0.4, roughness: 0.55, albedo: new Color3(0.52, 0.56, 0.62) });
    this.matFloor = this._pbr("mFloor", { tex: this.texFloor, metallic: 0.3, roughness: 0.5, albedo: new Color3(0.6, 0.64, 0.7) });
    this.matStructure = this._pbr("mStruct", { metallic: 0.6, roughness: 0.4, albedo: new Color3(0.42, 0.46, 0.53) });

    // стекло смотровых панорам
    this.matGlass = this._pbr("mGlass", {
      metallic: 0.92, roughness: 0.06, alpha: 0.17,
      albedo: new Color3(0.62, 0.82, 0.95), doubleSided: true
    });
    this.matGlass.environmentIntensity = 1.6;

    // неоновые полосы: цветовые группы с HDR-эмиссией (для bloom)
    this.neon = {
      cyan: this._neon("nCyan", new Color3(0.25, 2.6, 3.2)),
      orange: this._neon("nOrange", new Color3(3.4, 1.5, 0.25)),
      warm: this._neon("nWarm", new Color3(3.2, 2.2, 1.1)),
      white: this._neon("nWhite", new Color3(2.6, 2.7, 2.8)),
      green: this._neon("nGreen", new Color3(0.5, 2.9, 0.8)),
      red: this._neon("nRed", new Color3(3.4, 0.35, 0.3))
    };

    // силовое поле шлюза ангара
    this.matField = new StandardMaterial("mField", this.scene);
    this.matField.emissiveTexture = this.texField;
    this.matField.opacityTexture = this.texField;
    this.matField.emissiveColor = new Color3(0.55, 1.4, 1.7);
    this.matField.disableLighting = true;
    this.matField.alpha = 0.42;
    this.matField.backFaceCulling = false;

    // солнечные панели
    this.matSolar = this._pbr("mSolar", { tex: this.texSolar, metallic: 0.6, roughness: 0.25, albedo: new Color3(0.8, 0.85, 1) });
    this.matSolar.emissiveColor = new Color3(0.05, 0.12, 0.38);

    // планета
    this.matPlanet = this._pbr("mPlanet", { tex: this.texPlanet, metallic: 0.0, roughness: 0.95, albedo: new Color3(0.78, 0.8, 0.82) });
    this.matClouds = this._pbr("mClouds", { tex: this.texClouds, metallic: 0, roughness: 1, alpha: 0.35, albedo: new Color3(1, 1, 1) });

    // пульсирующие маячки (анимируются в AnimationRig)
    this.pulseMats = {
      red: this.pulseMarker("pMRed", new Color3(3.4, 0.35, 0.3), 2.2),
      white: this.pulseMarker("pMWhite", new Color3(2.8, 2.9, 3.0), 2.4),
      cyan: this.pulseMarker("pMCyan", new Color3(0.3, 2.6, 3.2), 2.4),
      orange: this.pulseMarker("pMOrange", new Color3(3.4, 1.5, 0.3), 2.6)
    };
    // ходовые огни кораблей
    this.pulseShipMat = this.pulseMarker("pMShip", new Color3(3.2, 1.4, 0.35), 2.8);
  }

  _neon(name, emissive) {
    const m = this._pbr(name, { metallic: 0, roughness: 1, albedo: new Color3(0.02, 0.02, 0.03), emissive });
    return m;
  }

  /** Ненаправленное светящееся тело (голограммы, маркеры) */
  holoBasic(name, color, alpha = 0.8) {
    const m = new StandardMaterial(name, this.scene);
    m.emissiveColor = color;
    m.disableLighting = true;
    m.alpha = alpha;
    m.backFaceCulling = false;
    m.maxSimultaneousLights = 4;
    return m;
  }

  /** Пульсирующий маркер — материал с индивидуальной эмиссией (анимируется effects.js) */
  pulseMarker(name, color, baseIntensity = 2.5) {
    const m = this.holoBasic(name, color.scale(baseIntensity), 1);
    m._baseIntensity = baseIntensity;
    m._baseColor = color;
    return m;
  }
}
