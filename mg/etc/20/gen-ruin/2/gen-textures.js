/* gen-textures.js — реализация контракта 1.0 (gen-textures.md)
 * Процедурные бесшовные текстуры: цвет + карта высот. Browser-only, ES-модуль.
 * Peer: three.js >= r152 (colorSpace API).
 */
import * as THREE from 'three';

/* ---------- §4.1 PRNG ---------- */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- §4.2 FNV-1a ---------- */
export function hashString(str) {
  const s = String(str);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ---------- §4.3 Тайлящийся value-noise ---------- */
export class ValueNoise {
  constructor(rand) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = (rand() * (i + 1)) | 0;
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    this.vals = new Float32Array(256);
    for (let i = 0; i < 256; i++) this.vals[i] = rand();
  }
  lat(ix, iy, per) {
    const P = this.perm;
    const x = ((ix % per) + per) % per;
    const y = ((iy % per) + per) % per;
    return this.vals[P[(P[x & 255] + y) & 255]];
  }
  at(x, y, per) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = this.lat(xi, yi, per), b = this.lat(xi + 1, yi, per);
    const c = this.lat(xi, yi + 1, per), d = this.lat(xi + 1, yi + 1, per);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  fbm(u, v, f0, oct = 4) {
    let s = 0, amp = 1, tot = 0, f = f0;
    for (let o = 0; o < oct; o++) {
      s += this.at(u * f, v * f, f) * amp;
      tot += amp; amp *= 0.5; f *= 2;
    }
    return s / tot;
  }
}

/* ---------- §4.4 Каталог ---------- */
export const TEXTURE_DEFS = Object.freeze([
  { id: 'brick',     label: 'Кирпичная кладка', hint: 'стены · трубы' },
  { id: 'brickUnit', label: 'Кирпич (блок)',    hint: 'инстансы кладки' },
  { id: 'concrete',  label: 'Бетон',            hint: 'плиты · перемычки' },
  { id: 'plaster',   label: 'Штукатурка',       hint: 'фасадные панели' },
  { id: 'wood',      label: 'Дерево',           hint: 'балки · рамы' },
  { id: 'sand',      label: 'Песок',            hint: 'наносы' },
  { id: 'gravel',    label: 'Щебень',           hint: 'завалы · насыпи' },
  { id: 'rust',      label: 'Ржавый металл',    hint: 'кровля · бочка' },
  { id: 'dirt',      label: 'Земля',            hint: 'грунт' },
  { id: 'grass',     label: 'Трава',            hint: 'альфа-кусты' },
]);

/* ---------- внутренние утилиты ---------- */
function mkCanvas(S) {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  return c;
}
function hsl2rgb(h, s, l) {
  h = ((h % 1) + 1) % 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => {
    t = ((t % 1) + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
function pixelPass(S, fn) {
  const c = mkCanvas(S), b = mkCanvas(S);
  const cx = c.getContext('2d'), bx = b.getContext('2d');
  const ci = cx.createImageData(S, S), bi = bx.createImageData(S, S);
  const cd = ci.data, bd = bi.data;
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const px = fn(u, v, x, y);
      const k = (y * S + x) * 4;
      cd[k] = px[0]; cd[k + 1] = px[1]; cd[k + 2] = px[2]; cd[k + 3] = 255;
      const hh = Math.max(0, Math.min(255, px[3] * 255)) | 0;
      bd[k] = bd[k + 1] = bd[k + 2] = hh; bd[k + 3] = 255;
    }
  }
  cx.putImageData(ci, 0, 0); bx.putImageData(bi, 0, 0);
  return { c, b, cx, bx };
}
/* штриховые слои рисуются 9 копиями со сдвигом ±S → бесшовность */
function crackLines(cx, bx, S, rand, count, color, bumpColor, width) {
  for (let i = 0; i < count; i++) {
    let x = rand() * S, y = rand() * S, a = rand() * Math.PI * 2;
    const pts = [[x, y]];
    const steps = 6 + ((rand() * 10) | 0);
    for (let s = 0; s < steps; s++) {
      a += (rand() - 0.5) * 1.1;
      const l = S * (0.02 + rand() * 0.05);
      x += Math.cos(a) * l; y += Math.sin(a) * l;
      pts.push([x, y]);
    }
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      for (const [ctx, st, w] of [[cx, color, width], [bx, bumpColor, width * 1.4]]) {
        ctx.strokeStyle = st; ctx.lineWidth = w; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(pts[0][0] + dx, pts[0][1] + dy);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0] + dx, pts[k][1] + dy);
        ctx.stroke();
      }
    }
  }
}
function scratchLines(cx, bx, S, rand, count, color, width) {
  for (let i = 0; i < count; i++) {
    const x = rand() * S, y = rand() * S, a = rand() * Math.PI;
    const l = S * (0.08 + rand() * 0.22);
    const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      cx.strokeStyle = color; cx.lineWidth = width;
      cx.beginPath(); cx.moveTo(x + dx, y + dy); cx.lineTo(x2 + dx, y2 + dy); cx.stroke();
      bx.strokeStyle = 'rgba(220,220,220,0.35)'; bx.lineWidth = width;
      bx.beginPath(); bx.moveTo(x + dx, y + dy); bx.lineTo(x2 + dx, y2 + dy); bx.stroke();
    }
  }
}
/* ячейки кладки: 8 кирпичей × 17 рядов, перевязка (общий рисунок brick/plaster) */
function brickCells(rand, rows, cols) {
  const t = [];
  for (let i = 0; i < rows * cols; i++) t.push([rand(), rand(), rand(), rand()]);
  return t;
}
function brickPixel(u, v, noise, cells, rows, cols, light) {
  const ry = v * rows, row = Math.floor(ry);
  const off = (row % 2) * 0.5;
  const bx = u * cols + off, col = Math.floor(bx);
  const fx = bx - col, fy = ry - row;
  const cw = ((col % cols) + cols) % cols;
  const cell = cells[(row % rows) * cols + cw];
  const mortar = fx < 0.05 || fx > 0.95 || fy < 0.1 || fy > 0.9;
  const mot = noise.fbm(u, v, 6);
  const chip = !mortar && cell[3] > 0.72 &&
    ((fx < 0.16 || fx > 0.84) && (fy < 0.3 || fy > 0.7));
  if (mortar || chip) {
    const l = (light ? 0.55 : 0.5) + mot * 0.08 - (chip ? 0.1 : 0);
    const [r, g, b] = hsl2rgb(0.08, 0.09, l);
    return [r, g, b, chip ? 0.42 : 0.28];
  }
  const h = 0.02 + cell[0] * 0.045;
  const s = (light ? 0.3 : 0.48) + cell[1] * 0.2;
  let l = (light ? 0.52 : 0.28) + cell[2] * 0.14 + (mot - 0.5) * 0.12;
  if (cell[3] < 0.06) { l *= 0.55; }           // пережжённый
  const [r, g, b] = hsl2rgb(h, s, l);
  return [r, g, b, 0.66 + mot * 0.22];
}

/* ---------- генераторы (внутренние, §1) ---------- */
const GEN = {
  brick({ S, rand, noise }) {
    const cells = brickCells(rand, 17, 8);
    const { c, b, cx, bx } = pixelPass(S, (u, v) => brickPixel(u, v, noise, cells, 17, 8, false));
    crackLines(cx, bx, S, rand, 5, 'rgba(30,20,16,0.35)', 'rgba(40,40,40,0.5)', Math.max(1, S / 400));
    return { c, b };
  },
  brickUnit({ S, rand, noise }) {
    const tone = [rand(), rand()];
    const { c, b } = pixelPass(S, (u, v) => {
      const inX = u > 0.045 && u < 0.955, inY = v > 0.09 && v < 0.91;
      const mot = noise.fbm(u, v, 5);
      const chipN = noise.at(u * 22, v * 22, 22);
      const corner = (u < 0.16 || u > 0.84) && (v < 0.26 || v > 0.74);
      if (!inX || !inY || (corner && chipN > 0.74)) {
        const [r, g, bb] = hsl2rgb(0.08, 0.08, 0.48 + mot * 0.08);
        return [r, g, bb, 0.3];
      }
      const ex = Math.min(u - 0.045, 0.955 - u), ey = Math.min(v - 0.09, 0.91 - v);
      const bevel = Math.min(1, Math.min(ex, ey) / 0.05);
      /* намеренно светлый/ненасыщенный — тон задаёт instanceColor */
      const [r, g, bb] = hsl2rgb(0.04 + tone[0] * 0.02, 0.3 + tone[1] * 0.08,
        0.56 + (mot - 0.5) * 0.14 - (1 - bevel) * 0.1);
      return [r, g, bb, 0.55 + bevel * 0.28 + mot * 0.1];
    });
    return { c, b };
  },
  concrete({ S, rand, noise }) {
    const { c, b, cx, bx } = pixelPass(S, (u, v) => {
      const pu = u * 4, pv = v * 4;
      const fx = pu - Math.floor(pu), fy = pv - Math.floor(pv);
      const seam = fx < 0.022 || fx > 0.978 || fy < 0.022 || fy > 0.978;
      const dx = fx - 0.5, fy2 = fy - 0.5;
      const hole = Math.sqrt(dx * dx + fy2 * fy2) < 0.045;
      const stain = noise.fbm(u, v, 3), fine = noise.fbm(u, v, 10);
      let l = 0.52 + (stain - 0.5) * 0.22 + (fine - 0.5) * 0.1;
      let h = 0.6 + stain * 0.25;
      if (seam) { l *= 0.55; h = 0.25; }
      if (hole) { l *= 0.4; h = 0.2; }
      const [r, g, bb] = hsl2rgb(0.08, 0.07 + stain * 0.05, l);
      return [r, g, bb, h];
    });
    crackLines(cx, bx, S, rand, 9, 'rgba(35,30,26,0.5)', 'rgba(30,30,30,0.6)', Math.max(1, S / 420));
    return { c, b };
  },
  plaster({ S, rand, noise }) {
    const cells = brickCells(rand, 17, 8);
    const { c, b } = pixelPass(S, (u, v) => {
      const m = noise.fbm(u, v, 3);
      const fine = noise.fbm(u, v, 9);
      const show = m > 0.62;
      const edge = m > 0.585 && m <= 0.62;
      if (show) return brickPixel(u, v, noise, cells, 17, 8, false);
      let l = 0.66 + (fine - 0.5) * 0.12 + (m - 0.5) * 0.1;
      if (edge) l *= 0.62;
      const [r, g, bb] = hsl2rgb(0.09, 0.12, l);
      return [r, g, bb, edge ? 0.45 : 0.6 + fine * 0.18];
    });
    return { c, b };
  },
  wood({ S, rand, noise }) {
    const planks = [];
    for (let i = 0; i < 6; i++) planks.push([rand(), rand(), rand() * Math.PI * 2, 0.05 + rand() * 0.85, 0.1 + rand() * 0.8]);
    const { c, b, cx, bx } = pixelPass(S, (u, v) => {
      const pu = u * 6, pi = Math.floor(pu), fx = pu - pi;
      const P = planks[pi % 6];
      const gap = fx < 0.035 || fx > 0.965;
      const grain = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 18 + noise.fbm(u, v, 3) * 7 + P[2]);
      const kdx = (fx - 0.5) * 0.55, kdy = v - P[4];
      const kd = Math.sqrt(kdx * kdx + kdy * kdy);
      const knot = kd < 0.07;
      let l = 0.3 + P[0] * 0.12 + grain * 0.09 - (knot ? (0.16 + 0.06 * Math.sin(kd * 220)) : 0);
      let h = 0.55 + grain * 0.15;
      if (gap) { l *= 0.35; h = 0.22; }
      if (knot) h -= 0.12;
      const [r, g, bb] = hsl2rgb(0.06 + P[1] * 0.02, 0.4 - grain * 0.08, l);
      return [r, g, bb, h];
    });
    /* гвозди */
    for (let p = 0; p < 6; p++) for (const vy of [0.055, 0.945]) {
      const x = (p + 0.5) / 6 * S, y = vy * S;
      cx.fillStyle = 'rgba(25,20,16,0.85)';
      cx.beginPath(); cx.arc(x, y, Math.max(1.2, S * 0.006), 0, 7); cx.fill();
      bx.fillStyle = 'rgba(20,20,20,0.9)';
      bx.beginPath(); bx.arc(x, y, Math.max(1.2, S * 0.006), 0, 7); bx.fill();
    }
    return { c, b };
  },
  sand({ S, rand, noise }) {
    const { c, b } = pixelPass(S, (u, v) => {
      const rip = Math.sin(Math.PI * 2 * (v * 13 + u * 2 + noise.fbm(u, v, 2) * 1.2));
      const grain = noise.at(u * 64, v * 64, 64);
      const l = 0.6 + rip * 0.055 + (grain - 0.5) * 0.09;
      const [r, g, bb] = hsl2rgb(0.09, 0.34, l);
      return [r, g, bb, 0.5 + rip * 0.18 + grain * 0.1];
    });
    return { c, b };
  },
  gravel({ S, rand, noise }) {
    const N = 26, pts = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++)
      pts.push([i + 0.15 + rand() * 0.7, j + 0.15 + rand() * 0.7, rand()]);
    const { c, b } = pixelPass(S, (u, v) => {
      const x = u * N, y = v * N;
      const ci = Math.floor(x), cj = Math.floor(y);
      let F1 = 99, F2 = 99, shade = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = ci + di, jj = cj + dj;
        const wi = ((ii % N) + N) % N, wj = ((jj % N) + N) % N;
        const p = pts[wj * N + wi];
        const dx = p[0] + (ii - wi) - x, dy = p[1] + (jj - wj) - y;
        const d = dx * dx + dy * dy;
        if (d < F1) { F2 = F1; F1 = d; shade = p[2]; } else if (d < F2) F2 = d;
      }
      const edge = Math.sqrt(F2) - Math.sqrt(F1);
      const dome = Math.max(0, 1 - Math.sqrt(F1) * 1.55);
      let l = 0.26 + shade * 0.3 + dome * 0.08;
      let h = 0.32 + dome * 0.45 + shade * 0.12;
      if (edge < 0.07) { l *= 0.42; h = 0.14; }
      const [r, g, bb] = hsl2rgb(0.07 + shade * 0.04, 0.1 + shade * 0.12, l);
      return [r, g, bb, h];
    });
    return { c, b };
  },
  rust({ S, rand, noise }) {
    const { c, b, cx, bx } = pixelPass(S, (u, v) => {
      const m = noise.fbm(u, v, 4), fine = noise.fbm(u, v, 12);
      const pit = noise.at(u * 48, v * 48, 48) > 0.8;
      const streak = Math.sin(Math.PI * 2 * u * 22 + noise.fbm(u, v, 3) * 5);
      let h = 0.5 + m * 0.2;
      let rgb;
      if (m > 0.5) {
        const l = 0.28 + fine * 0.16 + streak * 0.03 - (pit ? 0.16 : 0);
        rgb = hsl2rgb(0.045 + fine * 0.02, 0.55 + fine * 0.15, l);
        h -= pit ? 0.3 : 0;
      } else {
        const l = 0.24 + fine * 0.08 + streak * 0.02 - (pit ? 0.12 : 0);
        rgb = hsl2rgb(0.58, 0.08, l);
        h -= pit ? 0.25 : 0;
      }
      return [rgb[0], rgb[1], rgb[2], h];
    });
    scratchLines(cx, bx, S, rand, 14, 'rgba(205,195,185,0.28)', Math.max(1, S / 500));
    return { c, b };
  },
  dirt({ S, rand, noise }) {
    const { c, b, cx, bx } = pixelPass(S, (u, v) => {
      const m = noise.fbm(u, v, 3), fine = noise.fbm(u, v, 11);
      const grassy = m > 0.58;
      const l = (grassy ? 0.26 : 0.2) + (fine - 0.5) * 0.12;
      const [r, g, bb] = hsl2rgb(grassy ? 0.2 : 0.07, grassy ? 0.3 : 0.28, l);
      return [r, g, bb, 0.45 + m * 0.3 + fine * 0.15];
    });
    /* камешки */
    for (let i = 0; i < 60; i++) {
      const x = rand() * S, y = rand() * S, rr = S * (0.004 + rand() * 0.008);
      const g = 90 + rand() * 70;
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        cx.fillStyle = `rgb(${g | 0},${(g * 0.93) | 0},${(g * 0.84) | 0})`;
        cx.beginPath(); cx.ellipse(x + dx, y + dy, rr, rr * 0.7, rand() * 3, 0, 7); cx.fill();
        bx.fillStyle = 'rgba(230,230,230,0.8)';
        bx.beginPath(); bx.ellipse(x + dx, y + dy, rr, rr * 0.7, 0, 0, 7); bx.fill();
      }
    }
    return { c, b };
  },
  grass({ S, rand }) {
    const c = mkCanvas(S), b = mkCanvas(S);
    const cx = c.getContext('2d'), bx = b.getContext('2d');
    bx.fillStyle = '#000'; bx.fillRect(0, 0, S, S);
    const blades = Math.round(S * 0.55);
    for (let i = 0; i < blades; i++) {
      const x0 = rand() * S, y0 = rand() * S;
      const len = S * (0.09 + rand() * 0.13);
      const lean = (rand() - 0.5) * S * 0.09;
      const w = Math.max(1, S * 0.006 * (0.6 + rand()));
      const [r, g, bl] = hsl2rgb(0.2 + rand() * 0.09, 0.3 + rand() * 0.3, 0.18 + rand() * 0.24);
      const gray = (60 + rand() * 140) | 0;
      for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        for (const [ctx, fill] of [[cx, `rgb(${r | 0},${g | 0},${bl | 0})`], [bx, `rgb(${gray},${gray},${gray})`]]) {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.moveTo(x0 - w + dx, y0 + dy);
          ctx.quadraticCurveTo(x0 + lean * 0.4 + dx, y0 - len * 0.6 + dy, x0 + lean + dx, y0 - len + dy);
          ctx.quadraticCurveTo(x0 + lean * 0.4 + w * 0.5 + dx, y0 - len * 0.55 + dy, x0 + w + dx, y0 + dy);
          ctx.closePath(); ctx.fill();
        }
      }
    }
    return { c, b };
  },
};

/* ---------- §4.5 Фабрика ---------- */
export class TextureFactory {
  constructor(options = {}) {
    this.size = options.size !== undefined ? options.size : 512;
    this.seed = (options.seed !== undefined ? options.seed : 20261228) >>> 0;
    this.tex = new Map();
  }
  get(id) {
    const hit = this.tex.get(id);
    if (hit) return hit;
    const gen = GEN[id];
    if (typeof gen !== 'function') throw new TypeError(`GEN[${String(id)}] is not a function`);
    const S = (id === 'brickUnit' || id === 'grass') ? Math.max(128, this.size >> 2) : this.size;
    const rand = mulberry32(hashString(id) ^ this.seed);
    const noise = new ValueNoise(mulberry32(hashString(id + ':n') ^ this.seed));
    const { c, b } = gen({ S, rand, noise });
    const map = new THREE.CanvasTexture(c);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const bumpMap = new THREE.CanvasTexture(b);
    bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.anisotropy = 4;
    const rec = { map, bumpMap, canvas: c, size: S, alpha: id === 'grass' };
    this.tex.set(id, rec);
    return rec;
  }
  async generateAll(onProgress) {
    const total = TEXTURE_DEFS.length;
    for (let i = 0; i < total; i++) {
      const def = TEXTURE_DEFS[i];
      this.get(def.id);
      if (onProgress) onProgress(def, i + 1, total);
      await new Promise(r => requestAnimationFrame(r));
    }
    return this;
  }
}

/* ---------- §4.7 Сервисные спрайты ---------- */
export function makeDotTexture() {
  const c = mkCanvas(64), cx = c.getContext('2d');
  const g = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  cx.fillStyle = g; cx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function makeBeamTexture() {
  const W = 128, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const cx = c.getContext('2d');
  const img = cx.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) {
    const fade = Math.pow(1 - y / H, 1.5);
    for (let x = 0; x < W; x++) {
      const a = Math.pow(Math.sin(Math.PI * x / W), 1.6) * fade;
      const k = (y * W + x) * 4;
      d[k] = d[k + 1] = d[k + 2] = 255;
      d[k + 3] = Math.min(255, a * 255) | 0;
    }
  }
  cx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function makeGrainURL() {
  const S = 96, c = mkCanvas(S), cx = c.getContext('2d');
  const img = cx.createImageData(S, S), d = img.data;
  for (let i = 0; i < S * S; i++) {
    const k = i * 4, g = (Math.random() * 255) | 0;
    d[k] = d[k + 1] = d[k + 2] = g;
    d[k + 3] = Math.random() < 0.5 ? 0 : (10 + Math.random() * 26) | 0;
  }
  cx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}