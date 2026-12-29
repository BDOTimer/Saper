/* ============================================================
   gen-tree.js · v1.0.0
   Процедурный генератор деревьев и кустов + синтезатор текстур.
   Все текстуры рисуются в canvas — ни одного внешнего ассета.
   Зависимость: THREE (r147+). Подключать после three.js.
   API:
     GenTree.mulberry32(seed) -> rng()
     GenTree.noise2(x,y), GenTree.fbm2(x,y,oct)
     GenTree.textures.bark('oak'|'birch'|'pine', rng)
     GenTree.textures.grass(rng,{base,tip})
     GenTree.textures.leaf(rng,{a,b,shape:'leaf'|'petal'})
     GenTree.textures.flower(rng)
     GenTree.textures.ground({seed,world,pathX,palette})
     GenTree.textures.glow() / radialShadow() / shaft()
     GenTree.generateTree({species,rng,density,colors}) ->
        {trunk,foliage,height,crown,species}
     GenTree.generateBush({kind:'hazel'|'berry'|'juniper',rng,colors}) ->
        {trunk,foliage,berries,height}
   ============================================================ */
(function (global) {
'use strict';

/* ---------- детерминированный ГСЧ и шум ---------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2i(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2i(xi, yi), b = hash2i(xi + 1, yi);
  const c = hash2i(xi, yi + 1), d = hash2i(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm2(x, y, oct) {
  oct = oct || 4;
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += a * noise2(x * f, y * f); f *= 2.02; a *= 0.5; }
  return v;
}
function sstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function hexRGB(h) {
  const n = parseInt(h.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/* ---------- canvas helpers ---------- */
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function toTex(c, clamp) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 4;
  return t;
}

/* ---------- процедурные текстуры ---------- */
const textures = {

  bark(kind, rng) {
    rng = rng || mulberry32(7);
    const c = makeCanvas(256, 512), x = c.getContext('2d');
    if (kind === 'birch') {
      x.fillStyle = '#e9e5da'; x.fillRect(0, 0, 256, 512);
      for (let i = 0; i < 22; i++) {
        const gx = rng() * 256, w = 10 + rng() * 30;
        x.fillStyle = 'rgba(178,170,154,' + (0.10 + rng() * 0.16) + ')';
        x.fillRect(gx, 0, w, 512);
        if (gx < 40) x.fillRect(gx + 256, 0, w, 512);
        if (gx > 216) x.fillRect(gx - 256, 0, w, 512);
      }
      for (let i = 0; i < 14; i++) {
        x.fillStyle = 'rgba(150,143,128,' + (0.15 + rng() * 0.2) + ')';
        x.beginPath();
        x.ellipse(rng() * 256, rng() * 512, 12 + rng() * 26, 5 + rng() * 12, rng() * 3, 0, 6.283);
        x.fill();
      }
      for (let i = 0; i < 130; i++) { // чечевички
        const px = rng() * 256, py = rng() * 512, w = 5 + rng() * 22, h = 1.5 + rng() * 2.6;
        x.fillStyle = 'rgba(35,30,24,' + (0.35 + rng() * 0.5) + ')';
        for (const ox of [-256, 0, 256]) x.fillRect(px + ox, py, w, h);
      }
      const g = x.createLinearGradient(0, 380, 0, 512);
      g.addColorStop(0, 'rgba(45,38,30,0)'); g.addColorStop(1, 'rgba(40,33,26,0.88)');
      x.fillStyle = g; x.fillRect(0, 380, 256, 132);
      for (let i = 0; i < 30; i++) {
        x.fillStyle = 'rgba(20,16,12,' + (0.3 + rng() * 0.4) + ')';
        x.fillRect(rng() * 256, 420 + rng() * 90, 6 + rng() * 18, 2 + rng() * 4);
      }
      for (let i = 0; i < 800; i++) {
        x.fillStyle = 'rgba(120,112,96,' + (0.05 + rng() * 0.1) + ')';
        x.fillRect(rng() * 256, rng() * 512, 1, 1 + rng() * 2);
      }
    } else if (kind === 'pine') {
      x.fillStyle = '#4a3222'; x.fillRect(0, 0, 256, 512);
      const cols = ['#7a5638', '#6b4a30', '#54382a', '#8a6242', '#63452c'];
      for (let i = 0; i < 78; i++) {
        const cx = rng() * 256, cy = rng() * 512;
        const w = 12 + rng() * 24, h = 8 + rng() * 16;
        const pts = [];
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * 6.283;
          pts.push([cx + Math.cos(a) * w * (0.7 + rng() * 0.5), cy + Math.sin(a) * h * (0.7 + rng() * 0.5)]);
        }
        x.fillStyle = cols[(rng() * cols.length) | 0];
        x.strokeStyle = 'rgba(28,17,9,0.6)'; x.lineWidth = 2;
        for (const ox of [-256, 0, 256]) for (const oy of [-512, 0, 512]) {
          x.beginPath();
          pts.forEach((p, j) => j ? x.lineTo(p[0] + ox, p[1] + oy) : x.moveTo(p[0] + ox, p[1] + oy));
          x.closePath(); x.fill(); x.stroke();
        }
      }
      for (let i = 0; i < 1300; i++) {
        x.fillStyle = rng() < 0.5 ? 'rgba(25,14,7,0.14)' : 'rgba(190,140,95,0.10)';
        x.fillRect(rng() * 256, rng() * 512, 1 + rng() * 2, 1 + rng() * 2);
      }
    } else { // oak — глубокие вертикальные борозды
      x.fillStyle = '#5a4531'; x.fillRect(0, 0, 256, 512);
      for (let i = 0; i < 26; i++) {
        const gx = rng() * 256, w = 18 + rng() * 40;
        const g = x.createLinearGradient(gx, 0, gx + w, 0);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, rng() < 0.5 ? 'rgba(28,18,10,0.25)' : 'rgba(150,116,80,0.18)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g; x.fillRect(gx, 0, w, 512);
      }
      for (let i = 0; i < 72; i++) {
        const bx = rng() * 256, w = 1.5 + rng() * 4, ph = rng() * 6.28, amp = 2 + rng() * 5;
        const dark = rng() < 0.6;
        const pts = [];
        for (let yy = -8; yy <= 520; yy += 14)
          pts.push([bx + Math.sin(yy * 0.016 + ph) * amp + (rng() - 0.5) * 2, yy]);
        x.lineWidth = w;
        x.strokeStyle = dark ? 'rgba(24,15,8,' + (0.25 + rng() * 0.3) + ')'
                             : 'rgba(168,132,92,' + (0.12 + rng() * 0.2) + ')';
        for (const ox of [-256, 0, 256]) {
          x.beginPath();
          pts.forEach((p, j) => j ? x.lineTo(p[0] + ox, p[1]) : x.moveTo(p[0] + ox, p[1]));
          x.stroke();
        }
      }
      for (let i = 0; i < 1600; i++) {
        x.fillStyle = rng() < 0.5 ? 'rgba(20,12,6,0.13)' : 'rgba(170,135,95,0.10)';
        x.fillRect(rng() * 256, rng() * 512, 1 + rng() * 2, 1 + rng() * 3);
      }
      for (let i = 0; i < 34; i++) { // мох у корней
        x.fillStyle = 'rgba(96,132,62,' + (0.08 + rng() * 0.13) + ')';
        x.beginPath();
        x.ellipse(rng() * 256, 460 + rng() * 52, 8 + rng() * 22, 4 + rng() * 9, 0, 0, 6.283);
        x.fill();
      }
    }
    return toTex(c);
  },

  grass(rng, pal) {
    const c = makeCanvas(128, 128), x = c.getContext('2d');
    const blade = (x0, lean, h, w0, colA, colB, alpha) => {
      const g = x.createLinearGradient(0, 128, 0, 128 - h);
      g.addColorStop(0, colA); g.addColorStop(1, colB);
      x.globalAlpha = alpha;
      x.fillStyle = g;
      x.beginPath();
      x.moveTo(x0 - w0 / 2, 128);
      x.quadraticCurveTo(x0 - w0 * 0.2 + lean * 0.4, 128 - h * 0.55, x0 + lean, 128 - h);
      x.quadraticCurveTo(x0 + w0 * 0.2 + lean * 0.4, 128 - h * 0.55, x0 + w0 / 2, 128);
      x.closePath(); x.fill();
      x.globalAlpha = 1;
    };
    for (let i = 0; i < 3; i++)
      blade(16 + rng() * 96, (rng() - 0.5) * 30, 55 + rng() * 40, 6, '#1e4a1a', pal.base, 0.8);
    for (let i = 0; i < 7; i++)
      blade(10 + i * 16 + (rng() - 0.5) * 6, (rng() - 0.5) * 26, 70 + rng() * 52,
            5 + rng() * 3, pal.base, pal.tip, 1);
    return toTex(c);
  },

  leaf(rng, opt) {
    const c = makeCanvas(64, 64), x = c.getContext('2d');
    const g = x.createLinearGradient(10, 6, 54, 58);
    g.addColorStop(0, opt.b); g.addColorStop(1, opt.a);
    x.fillStyle = g;
    x.beginPath();
    if (opt.shape === 'petal') {
      x.moveTo(32, 8);
      x.bezierCurveTo(48, 18, 46, 44, 32, 58);
      x.bezierCurveTo(18, 44, 16, 18, 32, 8);
    } else {
      x.moveTo(32, 6);
      x.bezierCurveTo(52, 20, 50, 44, 32, 58);
      x.bezierCurveTo(14, 44, 12, 20, 32, 6);
    }
    x.closePath(); x.fill();
    x.strokeStyle = 'rgba(40,30,10,0.30)'; x.lineWidth = 1.4;
    x.beginPath(); x.moveTo(32, 9); x.lineTo(32, 56); x.stroke();
    if (opt.shape !== 'petal') {
      x.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const yy = 18 + i * 10;
        x.beginPath(); x.moveTo(32, yy); x.quadraticCurveTo(40, yy + 3, 45, yy + 8); x.stroke();
        x.beginPath(); x.moveTo(32, yy); x.quadraticCurveTo(24, yy + 3, 19, yy + 8); x.stroke();
      }
      x.fillStyle = '#6b4a33'; x.fillRect(30, 56, 4, 7);
    }
    return toTex(c);
  },

  flower(rng) {
    const c = makeCanvas(64, 80), x = c.getContext('2d');
    x.strokeStyle = '#3f7d2f'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(32, 78); x.quadraticCurveTo(29, 55, 32, 34); x.stroke();
    x.fillStyle = '#4c8f3d';
    x.beginPath(); x.ellipse(25, 62, 7, 3, -0.5, 0, 6.283); x.fill();
    x.beginPath(); x.ellipse(39, 55, 7, 3, 0.5, 0, 6.283); x.fill();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * 6.283;
      x.fillStyle = '#f7f3e8';
      x.strokeStyle = 'rgba(190,180,150,0.5)'; x.lineWidth = 1;
      x.beginPath();
      x.ellipse(32 + Math.cos(a) * 9, 26 + Math.sin(a) * 9, 7.5, 4.6, a, 0, 6.283);
      x.fill(); x.stroke();
    }
    x.fillStyle = '#ffcf3e';
    x.beginPath(); x.arc(32, 26, 5.6, 0, 6.283); x.fill();
    x.fillStyle = 'rgba(160,110,20,0.6)';
    x.beginPath(); x.arc(33, 27, 2.2, 0, 6.283); x.fill();
    return toTex(c);
  },

  glow() {
    const c = makeCanvas(64, 64), x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return toTex(c, true);
  },

  radialShadow() {
    const c = makeCanvas(64, 64), x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return toTex(c, true);
  },

  shaft() {
    const c = makeCanvas(128, 256), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,236,200,0)');
    g.addColorStop(0.22, 'rgba(255,236,200,0.55)');
    g.addColorStop(0.6, 'rgba(255,236,200,0.32)');
    g.addColorStop(1, 'rgba(255,236,200,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 256);
    const m = x.createLinearGradient(0, 0, 128, 0);
    m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(0.5, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    x.globalCompositeOperation = 'destination-in';
    x.fillStyle = m; x.fillRect(0, 0, 128, 256);
    x.globalCompositeOperation = 'source-over';
    return toTex(c, true);
  },

  /* Почва в мировых координатах: тропинка совпадает с pathX(z) */
  ground(opt) {
    const size = opt.size || 1024, world = opt.world || 240;
    const rng = mulberry32((opt.seed || 1) * 3 + 11);
    const pal = opt.palette, pathX = opt.pathX, pw = opt.pathWidth || 2.4;
    const c = makeCanvas(size, size), x = c.getContext('2d');
    const img = x.createImageData(size, size), d = img.data;
    const off = ((opt.seed || 1) % 997) * 0.61;
    const A = hexRGB(pal.soilA), B = hexRGB(pal.soilB), M = hexRGB(pal.moss);
    const L = hexRGB(pal.litter), P1 = hexRGB(pal.pathA), P2 = hexRGB(pal.pathB);
    for (let py = 0; py < size; py++) {
      const wz = (py / size - 0.5) * world, px = pathX(wz);
      for (let pxi = 0; pxi < size; pxi++) {
        const wx = (pxi / size - 0.5) * world;
        const n = fbm2(wx * 0.045 + off, wz * 0.045 - off, 3);
        const n2 = noise2(wx * 0.33 + off * 2, wz * 0.33);
        let r = A.r + (B.r - A.r) * n, g = A.g + (B.g - A.g) * n, b = A.b + (B.b - A.b) * n;
        const mt = sstep(0.55, 0.8, n2) * 0.55;
        r += (M.r - r) * mt; g += (M.g - g) * mt; b += (M.b - b) * mt;
        const lt = sstep(0.60, 0.85, fbm2(wx * 0.16 - off, wz * 0.16 + off, 2)) * 0.5;
        r += (L.r - r) * lt; g += (L.g - g) * lt; b += (L.b - b) * lt;
        const pd = Math.abs(wx - px) + (n2 - 0.5) * 1.1;
        const pt = 1 - sstep(pw * 0.55, pw, pd);
        if (pt > 0) {
          const pr = P1.r + (P2.r - P1.r) * n2, pg = P1.g + (P2.g - P1.g) * n2, pb = P1.b + (P2.b - P1.b) * n2;
          const k = pt * 0.92;
          r += (pr - r) * k; g += (pg - g) * k; b += (pb - b) * k;
        }
        const idx = (py * size + pxi) * 4;
        d[idx] = r; d[idx + 1] = g; d[idx + 2] = b; d[idx + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0);
    for (let i = 0; i < 24000; i++) { // крапинки
      x.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,' + (0.04 + rng() * 0.09) + ')'
                                : 'rgba(255,255,225,' + (0.03 + rng() * 0.07) + ')';
      x.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
    }
    const litCols = [pal.litter, pal.soilB, pal.moss];
    const nLeaf = pal.litterCount || 500;
    for (let i = 0; i < nLeaf; i++) { // палая листва
      x.save();
      x.translate(rng() * size, rng() * size);
      x.rotate(rng() * 6.283);
      x.globalAlpha = 0.4 + rng() * 0.3;
      x.fillStyle = litCols[(rng() * litCols.length) | 0];
      x.beginPath(); x.ellipse(0, 0, 2 + rng() * 3, 1 + rng() * 1.6, 0, 0, 6.283); x.fill();
      x.restore();
    }
    x.globalAlpha = 1;
    for (let i = 0; i < 280; i++) { // камешки на тропе
      const wz = (rng() - 0.5) * world;
      const wx = pathX(wz) + (rng() - 0.5) * 2.4;
      const px = (wx / world + 0.5) * size, py = (wz / world + 0.5) * size;
      x.fillStyle = 'rgba(150,145,130,' + (0.3 + rng() * 0.35) + ')';
      x.beginPath(); x.arc(px, py, 0.8 + rng() * 1.6, 0, 6.283); x.fill();
    }
    const vg = x.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size * 0.72);
    vg.addColorStop(0, 'rgba(6,12,8,0)'); vg.addColorStop(1, 'rgba(6,12,8,0.42)');
    x.fillStyle = vg; x.fillRect(0, 0, size, size);
    return toTex(c, true);
  }
};

/* ---------- слияние геометрии (без внешних утилит) ---------- */
function newBucket() { return { pos: [], nor: [], uv: [], col: [] }; }
const _v = { v: null, n: null, nm: null, c: null };
function mergeInto(bucket, geom, matrix, colorFn) {
  if (!_v.v) {
    _v.v = new THREE.Vector3(); _v.n = new THREE.Vector3();
    _v.nm = new THREE.Matrix3(); _v.c = new THREE.Color();
  }
  const g = geom.index ? geom.toNonIndexed() : geom;
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  _v.nm.getNormalMatrix(matrix);
  for (let i = 0; i < pos.count; i++) {
    _v.v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
    bucket.pos.push(_v.v.x, _v.v.y, _v.v.z);
    _v.n.fromBufferAttribute(nor, i).applyMatrix3(_v.nm).normalize();
    bucket.nor.push(_v.n.x, _v.n.y, _v.n.z);
    bucket.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    const c = colorFn ? colorFn(_v.v, i, _v.c) : _v.c.setRGB(1, 1, 1);
    bucket.col.push(c.r, c.g, c.b);
  }
}
function bucketToGeom(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  return g;
}
function jitterGeom(g, amt, off) { // детерминированно по позиции — без трещин
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const j = 1 + (noise2(v.x * 8.3 + off, v.y * 8.3 + v.z * 6.1) - 0.5) * amt;
    v.multiplyScalar(j);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

const DEFAULT_COLORS = {
  oak: ['#3f7d2f', '#4f8f35', '#61a03f', '#71b04a'],
  birch: ['#6fae4a', '#82bf58', '#95cf68'],
  pine: ['#2f5d3a']
};

/* ---------- дерево ---------- */
function generateTree(opts) {
  opts = opts || {};
  const species = opts.species || 'oak';
  const rng = opts.rng || mulberry32(opts.seed || 1);
  const density = opts.density || 1;
  const pal = opts.colors || DEFAULT_COLORS[species] || DEFAULT_COLORS.oak;
  const pick = () => pal[(rng() * pal.length) | 0];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const UP = V(0, 1, 0), ONE = V(1, 1, 1);
  const segs = [], clusters = [];
  let H = 9, crown = 2;

  if (species === 'pine') {
    H = 11 * (0.88 + rng() * 0.3);
    const r0 = 0.25 * (H / 11);
    let y = 0, r = r0;
    for (let i = 0; i < 4; i++) {
      const len = H / 4;
      segs.push({ p: V(0, y, 0), d: V((rng() - 0.5) * 0.05, 1, (rng() - 0.5) * 0.05).normalize(),
                  len: len * 1.04, r0: r, r1: r * 0.76 });
      y += len; r *= 0.76;
    }
    const tiers = 6 + ((rng() * 2) | 0);
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1);
      const ty = H * (0.26 + 0.66 * f);
      const tr = (2.3 * (1 - f * 0.82) + 0.25) * (H / 11) * Math.sqrt(density);
      const th = 1.75 * (H / 11);
      clusters.push({ pos: V((rng() - 0.5) * 0.2, ty + th * 0.42, (rng() - 0.5) * 0.2),
                      r: tr, h: th, cone: true, col: pick() });
      crown = Math.max(crown, tr);
      for (let k = 0; k < 3; k++) {
        const a = rng() * 6.283;
        segs.push({ p: V(0, ty, 0), d: V(Math.cos(a), -0.3, Math.sin(a)).normalize(),
                    len: tr * 0.7, r0: 0.05, r1: 0.02 });
      }
    }
    clusters.push({ pos: V(0, H + 0.25, 0), r: 0.42, h: 1.1, cone: true, col: pick() });
  } else {
    const cfg = species === 'birch'
      ? { H: 9.5 + rng() * 3, r: 0.15, depth: 3, spread: [0.25, 0.55], lenK: 0.62, radK: 0.55,
          up: 0.42, clR: 1.0, trunkK: 0.42, droop: 0.32, oval: 1.15 }
      : { H: 8 + rng() * 3, r: 0.34, depth: 4, spread: [0.5, 0.95], lenK: 0.66, radK: 0.6,
          up: 0.2, clR: 1.55, trunkK: 0.3, droop: 0, oval: 0.82 };
    H = cfg.H;
    const lean = V((rng() - 0.5) * 0.14, 1, (rng() - 0.5) * 0.14).normalize();
    (function branch(p, d, len, r, depth) {
      segs.push({ p: p, d: d, len: len, r0: r, r1: r * 0.7 });
      const end = p.clone().addScaledVector(d, len);
      const cr = cfg.clR * (0.75 + rng() * 0.55) * Math.sqrt(density);
      if (depth === 0) {
        clusters.push({ pos: end, r: cr, col: pick(), oval: cfg.oval });
        crown = Math.max(crown, Math.hypot(end.x, end.z) + cr);
        return;
      }
      if (depth === 1 && rng() < 0.55)
        clusters.push({ pos: end.clone().addScaledVector(d, 0.3), r: cr * 0.8, col: pick(), oval: cfg.oval });
      const n = depth >= cfg.depth ? 3 : (rng() < 0.72 ? 2 : 3);
      for (let k = 0; k < n; k++) {
        const axis = V(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();
        const ang = cfg.spread[0] + rng() * (cfg.spread[1] - cfg.spread[0]);
        const nd = d.clone().applyAxisAngle(axis, ang);
        nd.y += cfg.up;
        if (depth <= 1) nd.y -= cfg.droop;
        nd.normalize();
        branch(end, nd, len * cfg.lenK * (0.85 + rng() * 0.3), r * cfg.radK, depth - 1);
      }
    })(V(0, 0, 0), lean, H * cfg.trunkK, cfg.r, cfg.depth);
  }

  /* ствол и ветви */
  const tb = newBucket();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (const s of segs) {
    const radial = s.r0 > 0.14 ? 7 : 5;
    const g = new THREE.CylinderGeometry(s.r1, s.r0, s.len, radial, 1, true);
    g.translate(0, s.len / 2, 0);
    q.setFromUnitVectors(UP, s.d);
    m.compose(s.p, q, ONE);
    const tint = 0.9 + rng() * 0.18;
    mergeInto(tb, g, m, (v, i, c) =>
      c.setScalar(tint * (0.78 + 0.22 * Math.min(1, v.y / 2.2))));
  }
  const baseR = segs[0].r0;
  const flare = new THREE.CylinderGeometry(baseR * 1.02, baseR * 1.6, 0.5, 7, 1, true);
  flare.translate(0, 0.1, 0);
  mergeInto(tb, flare, m.identity(), (v, i, c) => c.setScalar(0.8));
  for (let k = 0; k < 3; k++) { // корни
    const a = rng() * 6.283;
    const g = new THREE.CylinderGeometry(0.03, baseR * 0.42, 0.62, 5, 1, true);
    g.translate(0, 0.31, 0);
    q.setFromUnitVectors(UP, V(Math.cos(a), -0.55, Math.sin(a)).normalize());
    m.compose(V(0, 0.3, 0), q, ONE);
    mergeInto(tb, g, m, (v, i, c) => c.setScalar(0.72));
  }

  /* крона */
  const fb = newBucket();
  const ID = new THREE.Matrix4();
  for (const cl of clusters) {
    let g = cl.cone ? new THREE.ConeGeometry(cl.r, cl.h, 8, 1)
                    : new THREE.IcosahedronGeometry(cl.r, 1);
    jitterGeom(g, cl.cone ? 0.22 : 0.34, cl.pos.x * 3.1 + cl.pos.y);
    if (!cl.cone) g.scale(1, cl.oval || 0.82, 1);
    const base = new THREE.Color(cl.col);
    base.offsetHSL((rng() - 0.5) * 0.02, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.06);
    g.translate(cl.pos.x, cl.pos.y, cl.pos.z);
    mergeInto(fb, g, ID, (v, i, c) => {
      const ly = v.y - cl.pos.y;
      const l = Math.min(1.3, Math.max(0.72, 1 + (ly / cl.r) * 0.12 + (rng() - 0.5) * 0.1));
      return c.copy(base).multiplyScalar(l);
    });
  }

  return { trunk: bucketToGeom(tb), foliage: bucketToGeom(fb),
           height: H, crown: crown, species: species };
}

/* ---------- куст ---------- */
function generateBush(opts) {
  opts = opts || {};
  const kind = opts.kind || 'hazel';
  const rng = opts.rng || mulberry32(opts.seed || 2);
  const pal = opts.colors || ['#3a7a33', '#4c8f3d', '#5da047'];
  const pick = () => pal[(rng() * pal.length) | 0];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const UP = V(0, 1, 0), ONE = V(1, 1, 1), ID = new THREE.Matrix4();
  const tb = newBucket(), fb = newBucket(), bb = newBucket();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  let height = 1.3, hasBerries = false;

  if (kind === 'juniper') {
    height = 1.5;
    const tiers = [[0.58, 0.75, 0.32], [0.44, 0.68, 0.78], [0.28, 0.6, 1.18]];
    for (const [r, h, y] of tiers) {
      const g = jitterGeom(new THREE.ConeGeometry(r, h, 8, 1), 0.26, y * 7);
      g.translate((rng() - 0.5) * 0.08, y + h / 2, (rng() - 0.5) * 0.08);
      const base = new THREE.Color(opts.colors ? pick() : '#2f5d46');
      base.offsetHSL(0, 0, (rng() - 0.5) * 0.05);
      mergeInto(fb, g, ID, (v, i, c) =>
        c.copy(base).multiplyScalar(Math.min(1.25, 0.85 + v.y * 0.18 + (rng() - 0.5) * 0.08)));
    }
    const stub = new THREE.CylinderGeometry(0.04, 0.06, 0.35, 5, 1, true);
    stub.translate(0, 0.17, 0);
    mergeInto(tb, stub, ID, (v, i, c) => c.setScalar(0.75));
  } else {
    const nC = kind === 'berry' ? 5 : 7;
    height = kind === 'berry' ? 1.05 : 1.35;
    for (let k = 0; k < 4; k++) { // веточки
      const a = rng() * 6.283;
      const g = new THREE.CylinderGeometry(0.015, 0.035, 0.55, 4, 1, true);
      g.translate(0, 0.27, 0);
      q.setFromUnitVectors(UP, V(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize());
      m.compose(V(0, 0, 0), q, ONE);
      mergeInto(tb, g, m, (v, i, c) => c.setScalar(0.7));
    }
    for (let k = 0; k < nC; k++) {
      const a = (k / nC) * 6.283 + rng();
      const rr = 0.25 + rng() * 0.3;
      const pos = V(Math.cos(a) * rr, 0.45 + rng() * (height - 0.55), Math.sin(a) * rr);
      const cr = (kind === 'berry' ? 0.38 : 0.5) * (0.8 + rng() * 0.45);
      const g = jitterGeom(new THREE.IcosahedronGeometry(cr, 1), 0.36, pos.x * 9 + k);
      g.scale(1, 0.85, 1);
      const base = new THREE.Color(pick());
      base.offsetHSL((rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.06);
      g.translate(pos.x, pos.y, pos.z);
      mergeInto(fb, g, ID, (v, i, c) => {
        const l = Math.min(1.3, Math.max(0.72, 1 + ((v.y - pos.y) / cr) * 0.13 + (rng() - 0.5) * 0.1));
        return c.copy(base).multiplyScalar(l);
      });
      if (kind === 'berry') {
        hasBerries = true;
        for (let b = 0; b < 4; b++) {
          const th = rng() * 6.283, ph = rng() * 2.4;
          const bp = V(pos.x + Math.sin(ph) * Math.cos(th) * cr * 0.95,
                       pos.y + Math.cos(ph) * cr * 0.8,
                       pos.z + Math.sin(ph) * Math.sin(th) * cr * 0.95);
          const bg = new THREE.SphereGeometry(0.05, 6, 5);
          bg.translate(bp.x, bp.y, bp.z);
          mergeInto(bb, bg, ID, (v, i, c) =>
            c.set('#e8404f').offsetHSL(0, 0, (rng() - 0.5) * 0.12));
        }
      }
    }
  }
  return { trunk: bucketToGeom(tb), foliage: bucketToGeom(fb),
           berries: hasBerries ? bucketToGeom(bb) : null, height: height };
}

global.GenTree = {
  VERSION: '1.0.0',
  mulberry32: mulberry32,
  noise2: noise2,
  fbm2: fbm2,
  textures: textures,
  generateTree: generateTree,
  generateBush: generateBush
};
})(window);