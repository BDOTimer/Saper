// ============================================================
//  Материалы и текстуры оружия (полностью процедурные, canvas):
//  ореховое дерево с лаковым слоем (clearcoat), воронёная сталь,
//  полированная сталь, полимер, кожа, ткань перчаток, латунь.
//  PBR-карты: color + roughness + bump; карта окружения — закатное
//  небо (PMREM), чтобы металл красиво ловил отражения солнца.
//  Шейдер (onBeforeCompile): тёплый fresnel-ободок по силуэту и
//  импульс свечения при выстреле (uPulse); у мушки — «дыхание»
//  волоконно-оптической точки (uTime).
//  Текстуры нарочно низкоконтрастные: оружие в кадре крупное,
//  поэтому важны мягкие пятна патины и тонкая фактура, а не шум.
//  В Node (без DOM/canvas) текстуры не рисуются — плоские материалы.
// ============================================================
window.GunMats = (function () {
  'use strict';
  const T = window.THREE;
  let MATS = null;
  let envTex = null;
  const uTime = { value: 0 };
  const uPulse = { value: 0 };
  const RIM = new T.Color(0xffb066);
  if (RIM.convertSRGBToLinear) RIM.convertSRGBToLinear();

  function hasCanvas() {
    try {
      if (typeof document === 'undefined') return false;
      const c = document.createElement('canvas');
      return !!(c && c.getContext && c.getContext('2d'));
    } catch (e) { return false; }
  }

  function rng(seed) {
    if (window.RNG && window.RNG.mulberry32) return window.RNG.mulberry32(seed);
    let s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function makeTex(size, srgb, fn) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    fn(g, size);
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.encoding = T.sRGBEncoding;
    t.needsUpdate = true;
    return t;
  }

  // Мягкие бесшовные пятна (рисуются с переносом через край)
  function clouds(g, s, r, n, dark, light, aMin, aMax) {
    for (let i = 0; i < n; i++) {
      const x = r() * s, y = r() * s, rr = s * (0.10 + r() * 0.22);
      const isDark = r() < 0.5, a = aMin + r() * (aMax - aMin);
      const c0 = isDark ? dark : light;
      for (let ox = -s; ox <= s; ox += s) {
        for (let oy = -s; oy <= s; oy += s) {
          const cx = x + ox, cy = y + oy;
          if (cx + rr < 0 || cx - rr > s || cy + rr < 0 || cy - rr > s) continue;
          const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rr);
          gr.addColorStop(0, 'rgba(' + c0 + ',' + a.toFixed(3) + ')');
          gr.addColorStop(0.6, 'rgba(' + c0 + ',' + (a * 0.45).toFixed(3) + ')');
          gr.addColorStop(1, 'rgba(' + c0 + ',0)');
          g.fillStyle = gr; g.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
        }
      }
    }
  }

  // ---------- сталь: нейтральный серый, тонкая шлифовка вдоль U ----------
  function drawSteel(g, s, r) {
    g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, s, s);
    clouds(g, s, r, 14, '48,50,56', '226,231,238', 0.04, 0.085);
    // едва заметная шлифовка вдоль ствола
    for (let i = 0; i < 230; i++) {
      const y = r() * s, x = r() * s, len = s * (0.2 + r() * 0.7), a = 0.02 + r() * 0.045;
      g.strokeStyle = (r() < 0.5 ? 'rgba(255,255,255,' : 'rgba(16,18,22,') + a.toFixed(3) + ')';
      g.lineWidth = 0.5 + r() * 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
      if (x + len > s) { g.beginPath(); g.moveTo(x - s, y); g.lineTo(x - s + len, y); g.stroke(); }
    }
    for (let i = 0; i < 9; i++) {
      const x = r() * s, y = r() * s, a = r() * Math.PI, len = s * (0.05 + r() * 0.12);
      g.strokeStyle = r() < 0.5 ? 'rgba(236,240,246,0.16)' : 'rgba(24,26,30,0.18)';
      g.lineWidth = 0.5 + r() * 0.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
    }
  }
  function drawSteelRough(g, s, r) {
    g.fillStyle = '#969696'; g.fillRect(0, 0, s, s);
    clouds(g, s, r, 14, '30,30,30', '238,238,238', 0.07, 0.15);
    for (let i = 0; i < 130; i++) {
      const y = r() * s, x = r() * s, len = s * (0.2 + r() * 0.7), a = 0.02 + r() * 0.05;
      g.strokeStyle = (r() < 0.5 ? 'rgba(220,220,220,' : 'rgba(30,30,30,') + a.toFixed(3) + ')';
      g.lineWidth = 0.5 + r() * 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
      if (x + len > s) { g.beginPath(); g.moveTo(x - s, y); g.lineTo(x - s + len, y); g.stroke(); }
    }
  }
  function drawSteelBump(g, s, r) {
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    clouds(g, s, r, 12, '40,40,40', '220,220,220', 0.06, 0.12);
    for (let i = 0; i < 140; i++) {
      const y = r() * s, x = r() * s, len = s * (0.2 + r() * 0.7), a = 0.025 + r() * 0.05;
      g.strokeStyle = (r() < 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + a.toFixed(3) + ')';
      g.lineWidth = 0.5 + r() * 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
      if (x + len > s) { g.beginPath(); g.moveTo(x - s, y); g.lineTo(x - s + len, y); g.stroke(); }
    }
    for (let i = 0; i < 22; i++) {
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath(); g.arc(r() * s, r() * s, 0.5 + r() * 0.9, 0, 6.283); g.fill();
    }
  }

  // ---------- орех: мягкие волокна вдоль U, редкий сучок, поры ----------
  function woodWaves(g, s, r, n, aD, aL, lwMax, colD, colL) {
    for (let i = 0; i < n; i++) {
      const y0 = r() * s, amp = 0.6 + r() * 2.6, k = 1 + (r() * 2 | 0), ph = r() * 6.283;
      const dark = r() < 0.6;
      const col = dark ? colD : colL;
      const a = dark ? aD[0] + r() * (aD[1] - aD[0]) : aL[0] + r() * (aL[1] - aL[0]);
      g.strokeStyle = 'rgba(' + col + ',' + a.toFixed(3) + ')';
      g.lineWidth = 0.7 + r() * lwMax;
      g.beginPath();
      for (let x = 0; x <= s; x += 8) {
        const yy = y0 + Math.sin(x / s * 6.283 * k + ph) * amp;
        if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke();
    }
  }
  function drawWood(g, s, r) {
    g.fillStyle = '#a5734a'; g.fillRect(0, 0, s, s);
    clouds(g, s, r, 12, '46,22,8', '214,156,98', 0.07, 0.14);
    woodWaves(g, s, r, 64, [0.08, 0.19], [0.04, 0.09], 1.7, '40,18,6', '228,174,112');
    // один мягкий сучок
    const cx = r() * s, cy = r() * s, rr = 9 + r() * 6;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rr * 1.5);
    gr.addColorStop(0, 'rgba(38,18,6,0.40)'); gr.addColorStop(1, 'rgba(38,18,6,0)');
    g.fillStyle = gr; g.fillRect(cx - rr * 1.5, cy - rr * 1.5, rr * 3, rr * 3);
    for (let j = 4; j >= 1; j--) {
      g.strokeStyle = 'rgba(40,18,6,' + (0.08 + j * 0.035).toFixed(3) + ')';
      g.lineWidth = 1.2;
      g.beginPath(); g.ellipse(cx, cy, rr * j * 0.2 + 2, rr * j * 0.09 + 1.2, 0, 0, 6.283); g.stroke();
    }
    for (let i = 0; i < 130; i++) {
      g.fillStyle = 'rgba(40,20,8,' + (0.05 + r() * 0.08).toFixed(3) + ')';
      g.fillRect(r() * s, r() * s, 1 + r() * 2.6, 0.8);
    }
  }
  function drawWoodRough(g, s, r) {
    g.fillStyle = '#8e8e8e'; g.fillRect(0, 0, s, s);
    clouds(g, s, r, 10, '40,40,40', '225,225,225', 0.07, 0.13);
    woodWaves(g, s, r, 36, [0.04, 0.09], [0.03, 0.06], 1.6, '34,34,34', '232,232,232');
  }
  function drawWoodBump(g, s, r) {
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    woodWaves(g, s, r, 36, [0.05, 0.10], [0.03, 0.06], 1.5, '0,0,0', '255,255,255');
    for (let i = 0; i < 90; i++) {
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(r() * s, r() * s, 1 + r() * 2.4, 0.9);
    }
  }

  // ---------- полимер: мелкая накатка-«шагрень», деликатная ----------
  function drawPolymer(g, s, r) {
    g.fillStyle = '#989a9e'; g.fillRect(0, 0, s, s);
    clouds(g, s, r, 8, '40,42,46', '230,232,236', 0.05, 0.10);
    const step = 5;
    for (let y = 0; y < s; y += step) {
      for (let x = 0; x < s; x += step) {
        const ox = (r() - 0.5) * 1.8, oy = (r() - 0.5) * 1.8;
        const light = ((x / step + y / step) & 1) === 0;
        g.fillStyle = light ? 'rgba(255,255,255,0.075)' : 'rgba(16,16,20,0.09)';
        g.beginPath(); g.arc(x + ox + step / 2, y + oy + step / 2, 1.2 + r() * 0.5, 0, 6.283); g.fill();
      }
    }
    for (let i = 0; i < 7; i++) {
      const x = r() * s, y = r() * s, a = r() * Math.PI, len = s * (0.05 + r() * 0.12);
      g.strokeStyle = 'rgba(232,234,238,0.14)'; g.lineWidth = 0.7;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
    }
  }
  function drawPolymerBump(g, s, r) {
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    const step = 5;
    for (let y = 0; y < s; y += step) {
      for (let x = 0; x < s; x += step) {
        const ox = (r() - 0.5) * 1.8, oy = (r() - 0.5) * 1.8;
        g.fillStyle = ((x / step + y / step) & 1) === 0 ? 'rgba(255,255,255,0.26)' : 'rgba(0,0,0,0.24)';
        g.beginPath(); g.arc(x + ox + step / 2, y + oy + step / 2, 1.3 + r() * 0.5, 0, 6.283); g.fill();
      }
    }
  }

  // ---------- кожа: редкие складки, поры ----------
  function drawLeather(g, s, r) {
    g.fillStyle = '#b08a65'; g.fillRect(0, 0, s, s);
    clouds(g, s, r, 12, '60,36,16', '232,196,150', 0.06, 0.12);
    for (let i = 0; i < 70; i++) {
      const x = r() * s, y = r() * s, len = 5 + r() * 14, a = r() * Math.PI;
      g.strokeStyle = 'rgba(52,32,16,' + (0.05 + r() * 0.08).toFixed(3) + ')';
      g.lineWidth = 0.7 + r() * 0.7;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + (r() - 0.5) * 5, y + Math.sin(a) * len * 0.5 + (r() - 0.5) * 5,
        x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
    for (let i = 0; i < 280; i++) {
      g.fillStyle = r() < 0.6 ? 'rgba(46,28,14,0.10)' : 'rgba(238,206,164,0.07)';
      g.beginPath(); g.arc(r() * s, r() * s, 0.5 + r() * 1.0, 0, 6.283); g.fill();
    }
  }
  function drawLeatherBump(g, s, r) {
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) {
      const x = r() * s, y = r() * s, len = 5 + r() * 12, a = r() * Math.PI;
      g.strokeStyle = 'rgba(0,0,0,' + (0.10 + r() * 0.12).toFixed(3) + ')';
      g.lineWidth = 0.8 + r() * 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
    }
    for (let i = 0; i < 160; i++) {
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.beginPath(); g.arc(r() * s, r() * s, 0.8 + r() * 1.1, 0, 6.283); g.fill();
    }
  }

  // ---------- ткань (перчатки, рукава): тонкое диагональное переплетение ----------
  function weave(g, s, lightA, darkA, lw) {
    g.lineWidth = lw;
    for (let k = -s; k < s * 2; k += 4) {
      g.strokeStyle = 'rgba(255,255,255,' + lightA + ')';
      g.beginPath(); g.moveTo(k, 0); g.lineTo(k + s, s); g.stroke();
      g.strokeStyle = 'rgba(14,12,10,' + darkA + ')';
      g.beginPath(); g.moveTo(k, s); g.lineTo(k + s, 0); g.stroke();
    }
  }
  function drawCloth(g, s, r) {
    g.fillStyle = '#a8a6a0'; g.fillRect(0, 0, s, s);
    clouds(g, s, r, 10, '36,32,26', '240,236,228', 0.06, 0.12);
    weave(g, s, 0.032, 0.04, 1.1);
    for (let i = 0; i < 360; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(20,18,14,0.045)';
      g.fillRect(r() * s, r() * s, 1.3, 1.3);
    }
  }
  function drawClothBump(g, s, r) {
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    weave(g, s, 0.11, 0.10, 1.2);
  }

  // ---------- шейдерный слой: fresnel-ободок + импульс выстрела ----------
  // col — цвет ободка (hex); по умолчанию тёплый RIM, для воронёного
  // металла — холодный сине-стальной блик полировки.
  function enhance(mat, strength, power, basic, col) {
    const rimColor = col === undefined ? RIM : lin(col);
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uRimColor = { value: rimColor };
      shader.uniforms.uRimStrength = { value: strength };
      shader.uniforms.uRimPow = { value: power };
      shader.uniforms.uTime = uTime;
      shader.uniforms.uPulse = uPulse;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>',
          '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uRimPow;\nuniform float uTime;\nuniform float uPulse;');
      if (basic) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <output_fragment>',
          'outgoingLight *= 0.78 + 0.22 * sin(uTime * 2.6);\n#include <output_fragment>');
      } else {
        shader.fragmentShader = shader.fragmentShader.replace('#include <output_fragment>', [
          '{',
          '  vec3 rimV = normalize(vViewPosition);',
          '  float rimF = 1.0 - clamp(dot(normalize(normal), rimV), 0.0, 1.0);',
          '  rimF = pow(rimF, uRimPow);',
          '  outgoingLight += uRimColor * rimF * uRimStrength * (1.0 + uPulse * 2.4);',
          '}',
          '#include <output_fragment>'
        ].join('\n'));
      }
    };
    mat.customProgramCacheKey = function () { return 'gunrim'; };
    return mat;
  }

  function lin(hex) {
    const c = new T.Color(hex);
    if (c.convertSRGBToLinear) c.convertSRGBToLinear();
    return c;
  }

  // opts: color, metalness, roughness, map, roughnessMap, bumpMap, bumpScale,
  //       env, emit, clearcoat, ccRough, transparent, opacity, rim:[strength, power]
  function mk(o) {
    const params = {
      color: lin(o.color),
      metalness: o.metalness || 0,
      roughness: o.roughness !== undefined ? o.roughness : 0.5,
      side: T.DoubleSide
    };
    if (o.map) params.map = o.map;
    if (o.roughnessMap) params.roughnessMap = o.roughnessMap;
    if (o.bumpMap) { params.bumpMap = o.bumpMap; params.bumpScale = o.bumpScale === undefined ? 0.02 : o.bumpScale; }
    if (o.transparent) { params.transparent = true; params.opacity = o.opacity === undefined ? 1 : o.opacity; }
    let m;
    if (o.clearcoat) {
      params.clearcoat = o.clearcoat;
      params.clearcoatRoughness = o.ccRough === undefined ? 0.25 : o.ccRough;
      m = new T.MeshPhysicalMaterial(params);
    } else {
      m = new T.MeshStandardMaterial(params);
    }
    m.envMapIntensity = o.env === undefined ? 1 : o.env;
    if (envTex) m.envMap = envTex;
    if (o.emit !== undefined) {
      m.emissive.copy(params.color);
      m.emissiveIntensity = o.emit;
    }
    if (o.rim) enhance(m, o.rim[0], o.rim[1], false, o.rimCol);
    return m;
  }

  // Плоские материалы-заглушки (Node без canvas или ошибка генерации текстур)
  function flatMats() {
    const std = (color, metalness, roughness, em) => {
      const c = lin(color);
      return new T.MeshStandardMaterial({
        color: c, metalness: metalness, roughness: roughness, side: T.DoubleSide,
        emissive: c.clone().multiplyScalar(em === undefined ? 0.14 : em),
        emissiveIntensity: 1
      });
    };
    const lens = new T.MeshStandardMaterial({
      color: lin(0x0c252b), emissive: lin(0x1d4d59), emissiveIntensity: 0.55,
      metalness: 0.7, roughness: 0.08, transparent: true, opacity: 0.86, side: T.DoubleSide
    });
    return {
      steel: std(0x242b36, 0.92, 0.30), blue: std(0x1a2029, 0.94, 0.26),
      bright: std(0x3a4658, 0.96, 0.18), dark: std(0x12161c, 0.85, 0.36),
      polymer: std(0x282a2c, 0.06, 0.80), wood: std(0x59361e, 0.03, 0.52),
      woodDk: std(0x2f1c0e, 0.03, 0.62), leather: std(0x3d2b1b, 0.03, 0.88),
      glove: std(0x3d342b, 0.02, 0.92), gloveLt: std(0x564b3d, 0.02, 0.86),
      pad: std(0x675744, 0.03, 0.80), sleeve: std(0x4a4d3c, 0.02, 0.90, 0.12),
      cuff: std(0x27251f, 0.04, 0.82), brass: std(0x3d4858, 0.96, 0.20),
      red: std(0xa52d21, 0.05, 0.62), lens: lens,
      sight: new T.MeshBasicMaterial({ color: 0x9df3c4 })
    };
  }

  function build() {
    if (!hasCanvas()) { MATS = flatMats(); return; }
    try {
      const steelMap = makeTex(256, true, (g, s) => drawSteel(g, s, rng(0x51ee1)));
      const steelRough = makeTex(256, false, (g, s) => drawSteelRough(g, s, rng(0x51ee2)));
      const steelBump = makeTex(256, false, (g, s) => drawSteelBump(g, s, rng(0x51ee3)));
      const woodMap = makeTex(256, true, (g, s) => drawWood(g, s, rng(0x700d1)));
      const woodRough = makeTex(256, false, (g, s) => drawWoodRough(g, s, rng(0x700d2)));
      const woodBump = makeTex(256, false, (g, s) => drawWoodBump(g, s, rng(0x700d3)));
      const polyMap = makeTex(256, true, (g, s) => drawPolymer(g, s, rng(0x9011)));
      const polyBump = makeTex(256, false, (g, s) => drawPolymerBump(g, s, rng(0x9012)));
      const leatherMap = makeTex(256, true, (g, s) => drawLeather(g, s, rng(0x1ea1)));
      const leatherBump = makeTex(256, false, (g, s) => drawLeatherBump(g, s, rng(0x1ea2)));
      const clothMap = makeTex(256, true, (g, s) => drawCloth(g, s, rng(0xc107)));
      const clothBump = makeTex(256, false, (g, s) => drawClothBump(g, s, rng(0xc108)));

      MATS = {
        // Все металлические детали — чёрный воронёный металл с блеском:
        // тёмная сине-чёрная основа (color × карта стали), высокая
        // металличность, низкая шероховатость и усиленная карта окружения
        // дают чёрный корпус с яркими холодными бликами; fresnel-ободок
        // у металла холодный сине-стальной (rimCol) — «вороной» отлив.
        steel: mk({
          color: 0x1e252f, metalness: 0.95, roughness: 0.35,
          map: steelMap, roughnessMap: steelRough, bumpMap: steelBump, bumpScale: 0.015,
          env: 1.5, emit: 0.02, rim: [0.32, 2.8], rimCol: 0x9fb8d8
        }),
        blue: mk({
          color: 0x141922, metalness: 0.96, roughness: 0.29,
          map: steelMap, roughnessMap: steelRough, bumpMap: steelBump, bumpScale: 0.013,
          env: 1.6, emit: 0.02, rim: [0.45, 2.6], rimCol: 0x9fb8d8
        }),
        // полированная вороная сталь: винты, штифты, курок, лезвие ножа
        bright: mk({
          color: 0x4f5d71, metalness: 0.97, roughness: 0.17,
          map: steelMap, roughnessMap: steelRough, bumpMap: steelBump, bumpScale: 0.010,
          env: 2.0, emit: 0.02, rim: [0.38, 2.8], rimCol: 0xa8c0e0
        }),
        // глубокий чёрный воронёный металл: каналы стволов, прорези, пазы
        dark: mk({
          color: 0x0c0f14, metalness: 0.85, roughness: 0.43,
          map: steelMap, roughnessMap: steelRough, bumpMap: steelBump, bumpScale: 0.015,
          env: 1.0, emit: 0.02, rim: [0.2, 3.0], rimCol: 0x8fa6c4
        }),
        polymer: mk({
          color: 0x4a4d52, metalness: 0.05, roughness: 0.80,
          map: polyMap, bumpMap: polyBump, bumpScale: 0.03,
          env: 0.25, emit: 0.02, rim: [0.26, 3.0]
        }),
        // орех: лёгкий лаковый слой (clearcoat) даёт тёплый глянец
        wood: mk({
          color: 0xe6d2bc, metalness: 0.0, roughness: 0.62,
          map: woodMap, roughnessMap: woodRough, bumpMap: woodBump, bumpScale: 0.03,
          clearcoat: 0.32, ccRough: 0.4, env: 0.45, emit: 0.012, rim: [0.34, 3.0]
        }),
        woodDk: mk({
          color: 0x8f7460, metalness: 0.0, roughness: 0.68,
          map: woodMap, roughnessMap: woodRough, bumpMap: woodBump, bumpScale: 0.03,
          clearcoat: 0.22, ccRough: 0.45, env: 0.38, emit: 0.012, rim: [0.3, 3.0]
        }),
        leather: mk({
          color: 0x8f7a62, metalness: 0.02, roughness: 0.72,
          map: leatherMap, bumpMap: leatherBump, bumpScale: 0.03,
          env: 0.3, emit: 0.02, rim: [0.24, 3.0]
        }),
        glove: mk({
          color: 0x695b4c, metalness: 0.02, roughness: 0.86,
          map: clothMap, bumpMap: clothBump, bumpScale: 0.018,
          env: 0.2, emit: 0.02, rim: [0.18, 3.0]
        }),
        gloveLt: mk({
          color: 0x8f7f6a, metalness: 0.02, roughness: 0.82,
          map: clothMap, bumpMap: clothBump, bumpScale: 0.018,
          env: 0.22, emit: 0.02, rim: [0.18, 3.0]
        }),
        pad: mk({
          color: 0x86705a, metalness: 0.02, roughness: 0.76,
          map: leatherMap, bumpMap: leatherBump, bumpScale: 0.025,
          env: 0.28, emit: 0.02, rim: [0.18, 3.0]
        }),
        sleeve: mk({
          color: 0x757a5e, metalness: 0.0, roughness: 0.9,
          map: clothMap, bumpMap: clothBump, bumpScale: 0.018,
          env: 0.18, emit: 0.025, rim: [0.16, 3.0]
        }),
        cuff: mk({
          color: 0x45423a, metalness: 0.03, roughness: 0.84,
          map: clothMap, bumpMap: clothBump, bumpScale: 0.018,
          env: 0.2, emit: 0.02, rim: [0.16, 3.0]
        }),
        // акценты (крест медальона, штифт цевья): тоже вороная сталь,
        // чуть светлее и холоднее — «муаровая» синева полировки
        brass: mk({
          color: 0x505c6f, metalness: 0.97, roughness: 0.19,
          map: steelMap, roughnessMap: steelRough, bumpMap: steelBump, bumpScale: 0.008,
          env: 1.9, emit: 0.02, rim: [0.38, 2.8], rimCol: 0xa8c0e0
        }),
        red: mk({
          color: 0xc23a2c, metalness: 0.1, roughness: 0.38,
          map: steelMap, bumpMap: steelBump, bumpScale: 0.01,
          clearcoat: 0.45, ccRough: 0.22, env: 0.6, emit: 0.02, rim: [0.32, 3.0]
        }),
        lens: mk({
          color: 0x0b2229, metalness: 0.55, roughness: 0.06,
          transparent: true, opacity: 0.88, clearcoat: 1, ccRough: 0.05,
          env: 1.5, emit: 0.25, rim: [0.55, 2.5]
        }),
        sight: enhance(new T.MeshBasicMaterial({ color: 0xa9f5c7 }), 0, 0, true)
      };
    } catch (e) {
      if (window.console && console.warn) console.warn('GunMats: процедурные текстуры не созданы:', e && e.message);
      MATS = flatMats();
    }
  }

  function get() {
    if (!MATS) build();
    return MATS;
  }

  // Карта окружения: закатное небо (как в lighting.js) через PMREM —
  // металл оружия получает тёплые отражения горизонта и блик солнца.
  function setupEnv(renderer) {
    if (!renderer || envTex || !renderer.getRenderTarget) return;
    try {
      const L = (window.CFG && window.CFG.light) || {};
      const az = (L.sunAzimuthDeg !== undefined ? L.sunAzimuthDeg : 148) * Math.PI / 180;
      const el = (L.sunElevationDeg !== undefined ? L.sunElevationDeg : 13) * Math.PI / 180;
      const sunDir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
      const envScene = new T.Scene();
      const envMat = new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, fog: false,
        uniforms: {
          top: { value: lin(0x5c6d8a) },
          mid: { value: lin(0xb08a70) },
          hor: { value: lin(0xdcb289) },
          sunDir: { value: sunDir },
          sunCol: { value: lin(0xffd9a8) }
        },
        vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'uniform vec3 top, mid, hor, sunDir, sunCol; varying vec3 vDir;',
          'void main(){',
          '  vec3 d = normalize(vDir);',
          '  float h = d.y;',
          '  vec3 col = mix(hor, mid, smoothstep(0.02, 0.16, h));',
          '  col = mix(col, top, smoothstep(0.14, 0.55, h));',
          '  if (h < 0.02) col = mix(hor, vec3(0.30, 0.24, 0.18), smoothstep(0.0, -0.25, h));',
          '  float s = max(dot(d, sunDir), 0.0);',
          '  col += sunCol * (pow(s, 24.0) * 2.4 + pow(s, 5.0) * 0.5);',
          '  gl_FragColor = vec4(col, 1.0);',
          '}'
        ].join('\n')
      });
      const sphere = new T.Mesh(new T.SphereGeometry(10, 32, 16), envMat);
      envScene.add(sphere);
      const pmrem = new T.PMREMGenerator(renderer);
      const rt = pmrem.fromScene(envScene, 0.035);
      envTex = rt.texture;
      pmrem.dispose();
      sphere.geometry.dispose();
      envMat.dispose();
      const mats = get();
      for (const k in mats) {
        const m = mats[k];
        if (m.isMeshStandardMaterial) { m.envMap = envTex; m.needsUpdate = true; }
      }
    } catch (e) {
      envTex = null;
      if (window.console && console.warn) console.warn('GunMats: карта окружения не создана:', e && e.message);
    }
  }

  function update(t, dt) {
    uTime.value = t || 0;
    uPulse.value = Math.max(0, uPulse.value - (dt === undefined ? 0.016 : dt) * 3.2);
  }

  function pulse(a) {
    uPulse.value = Math.min(1, uPulse.value + (a === undefined ? 0.85 : a));
  }

  function state() {
    const mats = get();
    const keys = Object.keys(mats);
    return {
      textured: keys.some((k) => !!(mats[k].map || mats[k].bumpMap)),
      env: !!envTex,
      rim: keys.some((k) => !!mats[k].onBeforeCompile && mats[k].customProgramCacheKey() === 'gunrim'),
      keys: keys.length
    };
  }

  return { get: get, setupEnv: setupEnv, update: update, pulse: pulse, state: state };
})();
