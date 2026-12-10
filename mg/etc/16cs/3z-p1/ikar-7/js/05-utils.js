/* ═══════════════════════════════════════════════════════════════════
   МАСТЕРСКАЯ МЕЛОЧЕЙ — математика и рисование текстур.
   Игроку она незаметна, но именно здесь «выращиваются» все узоры,
   которые вы видите на стенах, полу, ящиках, на планете и звезде.
   Всё рисуется прямо в игре — никаких скачанных картинок.
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

IKAR.Utils = {
  TAU: Math.PI * 2,
  clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
  lerp: (a, b, t) => a + (b - a) * t,
  smoothstep: (a, b, x) => { const t = IKAR.Utils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); },
  /* плавный поворот в сторону цели — так персонаж «доворачивает корпус» */
  lerpAngle: (a, b, t) => { let d = (b - a) % IKAR.Utils.TAU; if (d > Math.PI) d -= IKAR.Utils.TAU; if (d < -Math.PI) d += IKAR.Utils.TAU; return a + d * IKAR.Utils.clamp(t, 0, 1); },
  fmtKm: n => (n / 1000).toFixed(1),

  /* случайность с фиксированным зерном: корабль всегда один и тот же */
  mulberry32: a => { return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; },

  /* «плавный шум» — основа всех природных узоров (создаётся ниже) */

  mixc: (c1, c2, t) => [c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t, c1[2] + (c2[2] - c1[2]) * t],

  /* точка на «глобусе» — чтобы узор планеты ложился без швов */
  sphereDir(px, py, W, H){
    const lat = (py / (H - 1) - 0.5) * Math.PI, lon = px / W * IKAR.Utils.TAU, cl = Math.cos(lat);
    return [cl * Math.cos(lon), Math.sin(lat), cl * Math.sin(lon)];
  },

  /* холст → текстура движка */
  canvasTex(c){
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    return t;
  }
};

/* общий генератор случайности: раскладка звёзд и деталей всегда одинаковая */
IKAR.Utils.rng = IKAR.Utils.mulberry32(20261210);

/* «плавный шум» — основа всех природных узоров: поверхность планеты,
   облака, кипящая фотосфера звезды. Работает без швов в любых координатах */
IKAR.Utils.noise = (function(){
  const rng = IKAR.Utils.mulberry32(20261210);
  const P = new Uint8Array(512);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--){ const j = (rng() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  const h3 = (x, y, z) => P[(x + P[(y + P[z & 255]) & 255]) & 255] / 255;
  function n3(x, y, z){
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    const X = xi & 255, Y = yi & 255, Z = zi & 255;
    const a = h3(X, Y, Z), b = h3(X + 1, Y, Z), c = h3(X, Y + 1, Z), d = h3(X + 1, Y + 1, Z);
    const e = h3(X, Y, Z + 1), f = h3(X + 1, Y, Z + 1), g = h3(X, Y + 1, Z + 1), k = h3(X + 1, Y + 1, Z + 1);
    const x00 = a + (b - a) * u, x10 = c + (d - c) * u, x01 = e + (f - e) * u, x11 = g + (k - g) * u;
    const y0 = x00 + (x10 - x00) * v, y1 = x01 + (x11 - x01) * v;
    return y0 + (y1 - y0) * w;
  }
  function fbm(x, y, z, oct){ let s = 0, a = 0.5, t = 0; for (let i = 0; i < oct; i++){ s += a * n3(x, y, z); t += a; x *= 2.02; y *= 2.02; z *= 2.02; a *= 0.5; } return s / t; }
  return { n3, fbm };
})();

/* ═══════════════════════════════════════════════════════════════════
   ЦЕХ ТЕКСТУР — «краски и вывески» корабля и космоса.
   Каждый метод рисует один рисунок: обшивку стен, плитку пола,
   грузовые ящики, предупреждающие полосы, экраны приборов…
   ═══════════════════════════════════════════════════════════════════ */
IKAR.TextureShop = class TextureShop {
  /* поверхность планеты Аврора: океаны, материки, полярные льды, огни городов */
  static planetMaps(){
    const W = 512, H = 256;
    const U = IKAR.Utils, rng = U.mulberry32(20261210);
    const day = document.createElement('canvas'); day.width = W; day.height = H;
    const bmp = document.createElement('canvas'); bmp.width = W; bmp.height = H;
    const cty = document.createElement('canvas'); cty.width = W; cty.height = H;
    const dc = day.getContext('2d'), bc = bmp.getContext('2d'), cc = cty.getContext('2d');
    const di = dc.createImageData(W, H), bi = bc.createImageData(W, H), ci = cc.createImageData(W, H);
    const deepA = [3, 26, 52], deepB = [8, 58, 96], shal = [16, 118, 142];
    const low = [46, 104, 66], mid = [122, 124, 74], high = [158, 146, 112], snow = [228, 234, 240], ice = [222, 232, 240], desert = [176, 152, 92];
    const SEA = 0.52;
    for (let py = 0; py < H; py++){
      for (let px = 0; px < W; px++){
        const [nx, ny, nz] = U.sphereDir(px, py, W, H);
        const cont = U.noise.fbm(nx * 2.1 + 7.3, ny * 2.1 + 1.7, nz * 2.1 + 4.9, 5);
        const det = U.noise.fbm(nx * 5.4 + 31.1, ny * 5.4 + 11.3, nz * 5.4 + 17.7, 4);
        const h = cont * 0.72 + det * 0.28;
        let col;
        if (h < SEA){
          const t = h / SEA;
          col = t < 0.82 ? U.mixc(deepA, deepB, t / 0.82) : U.mixc(deepB, shal, (t - 0.82) / 0.18);
        } else {
          const t = (h - SEA) / (1 - SEA);
          if (t < 0.3) col = U.mixc(low, mid, t / 0.3);
          else if (t < 0.72) col = U.mixc(mid, high, (t - 0.3) / 0.42);
          else col = U.mixc(high, snow, (t - 0.72) / 0.28);
          const dk = (1 - U.smoothstep(0.10, 0.34, Math.abs(ny))) * U.smoothstep(0.52, 0.72, det) * 0.7;
          col = U.mixc(col, desert, dk);
        }
        const polar = U.smoothstep(0.74, 0.9, Math.abs(ny) + (det - 0.5) * 0.14);
        col = U.mixc(col, ice, polar);
        const i = (py * W + px) * 4;
        di.data[i] = col[0]; di.data[i + 1] = col[1]; di.data[i + 2] = col[2]; di.data[i + 3] = 255;
        const bv = Math.round(255 * U.clamp(h < SEA ? 0.35 : 0.35 + (h - SEA) * 1.3, 0, 1));
        bi.data[i] = bv; bi.data[i + 1] = bv; bi.data[i + 2] = bv; bi.data[i + 3] = 255;
        let cr = 0, cg = 0, cb = 0;
        if (h >= SEA && polar < 0.5){
          const t = (h - SEA) / (1 - SEA);
          if (t < 0.5){
            const cluster = U.noise.fbm(nx * 9.2 + 101.7, ny * 9.2 + 51.3, nz * 9.2 + 77.1, 3);
            if (cluster > 0.6 && rng() < (cluster - 0.6) * 3.2 * (1 - t * 2)){ cr = 255; cg = 186; cb = 110; }
          }
        }
        ci.data[i] = cr; ci.data[i + 1] = cg; ci.data[i + 2] = cb; ci.data[i + 3] = 255;
      }
    }
    dc.putImageData(di, 0, 0); bc.putImageData(bi, 0, 0); cc.putImageData(ci, 0, 0);
    return { day: U.canvasTex(day), bump: U.canvasTex(bmp), city: U.canvasTex(cty) };
  }

  /* облачный слой планеты */
  static clouds(){
    const W = 384, H = 192, U = IKAR.Utils;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'), img = ctx.createImageData(W, H);
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++){
      const [nx, ny, nz] = U.sphereDir(px, py, W, H);
      const c1 = U.noise.fbm(nx * 3.1 + 57.7, ny * 6.2 + 23.1, nz * 3.1 + 91.3, 5);
      const c2 = U.noise.fbm(nx * 7.7 + 13.9, ny * 15.4 + 71.2, nz * 7.7 + 37.8, 3);
      const al = U.smoothstep(0.52, 0.74, c1 * 0.72 + c2 * 0.28) * 0.92;
      const i = (py * W + px) * 4;
      img.data[i] = 236; img.data[i + 1] = 243; img.data[i + 2] = 250; img.data[i + 3] = Math.round(al * 255);
    }
    ctx.putImageData(img, 0, 0); return U.canvasTex(c);
  }

  /* «фотосфера» звезды Гелиос-9: кипящая оранжевая поверхность */
  static starSurface(){
    const W = 256, H = 128, U = IKAR.Utils;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'), img = ctx.createImageData(W, H);
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++){
      const [nx, ny, nz] = U.sphereDir(px, py, W, H);
      const g1 = U.noise.fbm(nx * 5.7 + 13.1, ny * 5.7 + 3.3, nz * 5.7 + 27.9, 4);
      const g2 = U.noise.fbm(nx * 12.3 + 41.7, ny * 12.3 + 9.2, nz * 12.3 + 63.4, 3);
      const v = 0.62 + 0.5 * g1 + 0.18 * g2;
      const i = (py * W + px) * 4;
      img.data[i] = Math.round(255 * Math.min(1, v));
      img.data[i + 1] = Math.round(255 * Math.min(1, v * 0.82 + 0.06));
      img.data[i + 2] = Math.round(255 * Math.min(1, v * 0.55));
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); return U.canvasTex(c);
  }

  /* мягкая точка-засветка: из неё собраны звёзды и пыль за бортом */
  static sprite(){
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.9)');
    g.addColorStop(0.5, 'rgba(180,210,255,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    return IKAR.Utils.canvasTex(c);
  }

  /* фоновая «дымка» неба вокруг корабля */
  static sky(){
    const c = document.createElement('canvas'); c.width = 32; c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#05070f'); g.addColorStop(0.42, '#081020'); g.addColorStop(0.5, '#0d1830'); g.addColorStop(0.58, '#081020'); g.addColorStop(1, '#04060c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 256);
    return IKAR.Utils.canvasTex(c);
  }

  /* плитка пола: тёмный металл со швами и направляющей полосой */
  static floor(){
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    const rng = IKAR.Utils.mulberry32(20261211);
    g.fillStyle = '#141a23'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64){
      g.fillStyle = `rgba(255,255,255,${0.012 + rng() * 0.02})`; g.fillRect(x + 1, y + 1, 62, 62);
      g.strokeStyle = '#0b0f16'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, 62, 62);
      g.fillStyle = '#1e2630';
      g.fillRect(x + 8, y + 8, 3, 3); g.fillRect(x + 52, y + 8, 3, 3);
      g.fillRect(x + 8, y + 52, 3, 3); g.fillRect(x + 52, y + 52, 3, 3);
    }
    g.fillStyle = 'rgba(89,214,255,0.06)'; g.fillRect(0, 124, 256, 8);
    return IKAR.Utils.canvasTex(c);
  }

  /* обшивка стен: панели с заклёпками и тёмными нишами */
  static wall(){
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#26313d'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64){
      g.fillStyle = 'rgba(255,255,255,0.03)'; g.fillRect(0, y + 1, 256, 60);
      g.fillStyle = '#1a222c'; g.fillRect(0, y, 256, 3);
    }
    g.fillStyle = '#1a222c';
    g.fillRect(126, 0, 3, 256);
    for (let y = 6; y < 256; y += 64) for (let x = 6; x < 256; x += 128){
      g.fillStyle = '#39465a'; g.beginPath(); g.arc(x, y, 2.5, 0, IKAR.Utils.TAU); g.fill();
      g.beginPath(); g.arc(x + 122, y, 2.5, 0, IKAR.Utils.TAU); g.fill();
    }
    g.fillStyle = '#10161f';
    g.fillRect(20, 80, 60, 40); g.fillRect(160, 170, 70, 34);
    g.fillStyle = '#2a4a74'; g.fillRect(20, 80, 60, 3); g.fillRect(160, 170, 70, 3);
    return IKAR.Utils.canvasTex(c);
  }

  /* потолок: тёмные вентрешётки */
  static ceil(){
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#12161e'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#0c1017';
    for (let y = 10; y < 128; y += 32) g.fillRect(14, y, 100, 8);
    g.strokeStyle = '#1a222c'; g.lineWidth = 2; g.strokeRect(1, 1, 126, 126);
    return IKAR.Utils.canvasTex(c);
  }

  /* створка двери: металл, круглый глазок и предупреждающие полосы */
  static door(){
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#46525e'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#3a4550'; g.fillRect(62, 0, 4, 128);
    g.fillStyle = '#39434f'; g.fillRect(0, 0, 128, 6); g.fillRect(0, 122, 128, 6);
    g.beginPath(); g.arc(64, 34, 15, 0, IKAR.Utils.TAU);
    g.fillStyle = '#0a0f16'; g.fill(); g.strokeStyle = '#2a4a74'; g.lineWidth = 3; g.stroke();
    const hz = g.createLinearGradient(0, 100, 0, 122); hz.addColorStop(0, '#c99a1d'); hz.addColorStop(1, '#8a6a14');
    g.fillStyle = hz; g.fillRect(0, 100, 128, 22);
    g.fillStyle = '#14161a';
    for (let x = -20; x < 140; x += 24){ g.beginPath(); g.moveTo(x, 122); g.lineTo(x + 12, 100); g.lineTo(x + 20, 100); g.lineTo(x + 8, 122); g.fill(); }
    return IKAR.Utils.canvasTex(c);
  }

  /* грузовой ящик: клеймо «ИК-7» */
  static crate(){
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#42503f'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#2c3a2d'; g.lineWidth = 8; g.strokeRect(4, 4, 120, 120);
    g.strokeStyle = '#37453a'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(4, 64); g.lineTo(124, 64); g.stroke();
    g.fillStyle = '#8fa88e'; g.font = '700 22px monospace'; g.textAlign = 'center';
    g.fillText('ИК-7', 64, 44);
    g.font = '400 11px monospace'; g.fillStyle = '#6d8470';
    g.fillText('ГРУЗ 12-А', 64, 86);
    g.fillStyle = '#c99a1d'; g.beginPath(); g.moveTo(4, 4); g.lineTo(40, 4); g.lineTo(4, 40); g.fill();
    return IKAR.Utils.canvasTex(c);
  }

  /* жёлто-чёрная разметка опасности */
  static hazard(){
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#b98f16'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#14161a';
    for (let x = -64; x < 64; x += 24){ g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 32, 0); g.lineTo(x + 44, 0); g.lineTo(x + 12, 64); g.fill(); }
    return IKAR.Utils.canvasTex(c);
  }

  /* экраны консолей: столбики, графики, панели индикаторов */
  static screen(kind){
    const c = document.createElement('canvas'); c.width = 128; c.height = 80;
    const g = c.getContext('2d');
    const rng = IKAR.Utils.mulberry32(20261212 + kind);
    g.fillStyle = '#04101c'; g.fillRect(0, 0, 128, 80);
    g.strokeStyle = '#123252'; g.lineWidth = 2; g.strokeRect(1, 1, 126, 78);
    if (kind === 0){
      for (let i = 0; i < 7; i++){
        const h = 6 + rng() * 40;
        g.fillStyle = i % 3 ? 'rgba(89,214,255,.75)' : 'rgba(255,179,71,.8)';
        g.fillRect(10 + i * 16, 70 - h, 10, h);
      }
    } else if (kind === 1){
      g.strokeStyle = 'rgba(89,214,255,.85)'; g.lineWidth = 2; g.beginPath();
      for (let x = 0; x <= 120; x += 8) g.lineTo(4 + x, 40 - (rng() - 0.5) * 44);
      g.stroke();
      g.strokeStyle = 'rgba(61,255,138,.5)';
      g.beginPath(); g.moveTo(4, 64); g.lineTo(124, 64); g.stroke();
    } else {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++){
        g.fillStyle = rng() > 0.4 ? 'rgba(89,214,255,.5)' : 'rgba(41,64,94,.7)';
        g.fillRect(8 + x * 20, 8 + y * 17, 15, 12);
      }
      g.fillStyle = 'rgba(255,179,71,.9)'; g.fillRect(8, 72, 60, 4);
    }
    return IKAR.Utils.canvasTex(c);
  }

  /* кардиомонитор медотсека */
  static ecg(){
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    const rng = IKAR.Utils.mulberry32(20261213);
    g.fillStyle = '#05140c'; g.fillRect(0, 0, 128, 64);
    g.strokeStyle = 'rgba(61,255,138,.25)'; g.lineWidth = 1;
    for (let x = 0; x < 128; x += 16){ g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke(); }
    for (let y = 0; y < 64; y += 16){ g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
    g.strokeStyle = '#3dff8a'; g.lineWidth = 2; g.beginPath();
    let x = 0;
    while (x < 128){
      const step = 10 + rng() * 14;
      x += step;
      if (rng() > 0.6){ g.lineTo(x - 4, 40); g.lineTo(x - 2, 12); g.lineTo(x, 52); g.lineTo(x + 3, 40); }
      else g.lineTo(x, 38 + (rng() - 0.5) * 10);
    }
    g.stroke();
    return IKAR.Utils.canvasTex(c);
  }

  /* солнечная батарея станции */
  static solar(){
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const rng = IKAR.Utils.mulberry32(20261214);
    g.fillStyle = '#0d1e46'; g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) for (let x = 0; x < 64; x += 8){
      g.fillStyle = `rgba(44,93,168,${0.4 + rng() * 0.45})`; g.fillRect(x + 1, y + 1, 6, 6);
    }
    return IKAR.Utils.canvasTex(c);
  }

  /* таблички над дверями: светящийся текст с названием отсека */
  static sign(text, cache){
    if (!cache[text]){
      const c = document.createElement('canvas'); c.width = 256; c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = 'rgba(7,11,20,.94)'; g.fillRect(0, 0, 256, 64);
      g.strokeStyle = '#2a4a74'; g.lineWidth = 3; g.strokeRect(2, 2, 252, 60);
      g.fillStyle = '#59d6ff';
      g.font = '700 ' + (text.length > 14 ? 20 : 27) + 'px "JetBrains Mono",monospace';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 128, 34);
      g.fillStyle = 'rgba(255,179,71,.9)'; g.fillRect(8, 8, 14, 3); g.fillRect(234, 53, 14, 3);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      cache[text] = tex;
    }
    return new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.36), new THREE.MeshBasicMaterial({ map: cache[text], transparent: true }));
  }
};
