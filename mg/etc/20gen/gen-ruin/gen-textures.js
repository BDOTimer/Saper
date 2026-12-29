// ============================================================================
// gen-textures.js — процедурные текстуры: кирпич, бетон, штукатурка, дерево,
// песок, щебень, ржавчина, земля, трава. Сид-детерминированные, бесшовные.
// ============================================================================
import * as THREE from 'three';

// ---------- утилиты ------------------------------------------------------------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashString(str) {
  str = String(str);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function hash2i(x, y) {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const mkCanvas = s => { const c = document.createElement('canvas'); c.width = c.height = s; return c; };

// Тайлящийся value-noise + fBm
export class ValueNoise {
  constructor(rand) {
    const t = new Uint8Array(256);
    for (let i = 0; i < 256; i++) t[i] = i;
    for (let i = 255; i > 0; i--) { const j = (rand() * (i + 1)) | 0; const k = t[i]; t[i] = t[j]; t[j] = k; }
    this.p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.p[i] = t[i & 255];
    this.v = new Float32Array(256);
    for (let i = 0; i < 256; i++) this.v[i] = rand();
  }
  lat(ix, iy) { return this.v[(this.p[ix & 255] + iy) & 255]; }
  at(x, y, per) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per;
    const x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
    const a = this.lat(x0, y0), b = this.lat(x1, y0), c = this.lat(x0, y1), d = this.lat(x1, y1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  fbm(u, v, f0, oct = 4) {
    let s = 0, a = 1, n = 0, f = f0;
    for (let o = 0; o < oct; o++) { s += a * this.at(u * f, v * f, f); n += a; a *= 0.5; f *= 2; }
    return s / n;
  }
}

// ---------- каркас генераторов --------------------------------------------------
// fn(u,v,x,y,out): out = [r,g,b,height]
function pixelPass(size, fn) {
  const c = mkCanvas(size), b = mkCanvas(size);
  const cx = c.getContext('2d'), bx = b.getContext('2d');
  const ci = cx.createImageData(size, size), bi = bx.createImageData(size, size);
  const cd = ci.data, bd = bi.data, out = [0, 0, 0, 0];
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      fn(x / size, v, x, y, out);
      const i = (y * size + x) * 4;
      cd[i] = out[0]; cd[i + 1] = out[1]; cd[i + 2] = out[2]; cd[i + 3] = 255;
      const h = clamp(out[3], 0, 1) * 255;
      bd[i] = bd[i + 1] = bd[i + 2] = h; bd[i + 3] = 255;
    }
  }
  cx.putImageData(ci, 0, 0); bx.putImageData(bi, 0, 0);
  return { c, b, cx, bx };
}

function drawCracks(cx, bx, rand, count, maxSteps, width, alpha) {
  for (let k = 0; k < count; k++) {
    let x = rand() * cx.canvas.width, y = rand() * cx.canvas.height;
    let a = rand() * Math.PI * 2;
    const steps = 14 + (rand() * maxSteps) | 0;
    for (const [ctx, col, lw] of [[cx, `rgba(28,24,20,${alpha})`, width], [bx, 'rgba(0,0,0,0.85)', width + 0.5]]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y);
      let xx = x, yy = y, aa = a;
      for (let s = 0; s < steps; s++) {
        aa += (rand() - 0.5) * 0.9;
        xx += Math.cos(aa) * (5 + rand() * 9); yy += Math.sin(aa) * (5 + rand() * 9);
        ctx.lineTo(xx, yy);
        if (rand() < 0.12) { ctx.moveTo(xx, yy); aa += (rand() - 0.5) * 2.2; }
      }
      ctx.stroke();
    }
  }
}
function drawStains(cx, rand, count, size, tone) {
  cx.save(); cx.globalCompositeOperation = 'multiply';
  for (let i = 0; i < count; i++) {
    const x = rand() * size, w = 8 + rand() * 30, y0 = rand() * size * 0.4, len = size * (0.25 + rand() * 0.6);
    const g = cx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, `rgba(${tone},${0.16 + rand() * 0.14})`); g.addColorStop(1, `rgba(${tone},0)`);
    cx.fillStyle = g; cx.fillRect(x - w / 2, y0, w, len);
  }
  cx.restore();
}

// Кирпичная кладка (общий паттерн для стены и «проплешин» штукатурки)
function brickPattern(x, y, o) {
  const bw = 64, bh = 30, m = 4;
  const row = Math.floor(y / bh), xo = (row & 1) * (bw / 2);
  const xx = x + xo, bx = xx % bw, by = y % bh, col = Math.floor(xx / bw);
  if (bx < m || by < m) { o[0] = 168; o[1] = 160; o[2] = 150; o[3] = 0.32; return; }
  const h = hash2i(col, row);
  let r, g, b;
  if (h < 0.08) { r = 96; g = 56; b = 46; }
  else if (h < 0.16) { r = 196; g = 150; b = 118; }
  else { const t = (h - 0.16) / 0.84; r = lerp(150, 190, t); g = lerp(64, 96, t); b = lerp(46, 64, t); }
  const edge = Math.min(bx - m, by - m, bw - 1 - bx, bh - 1 - by);
  const dk = edge < 3 ? 0.86 : 1;
  o[0] = r * dk; o[1] = g * dk; o[2] = b * dk; o[3] = 0.72;
}

const GEN = {
  brick(size, rand, noise) {
    const r = pixelPass(size, (u, v, x, y, o) => {
      brickPattern(x, y, o);
      const n = noise.fbm(u, v, 16, 4), g = 0.78 + 0.44 * n;
      o[0] *= g; o[1] *= g; o[2] *= g; o[3] = o[3] * (0.85 + 0.3 * n);
    });
    drawStains(r.cx, rand, 10, size, '60,48,38');
    return r;
  },

  brickUnit(size, rand, noise) { // одна кирпичина — для инстансинга кладки
    const m = Math.max(6, size * 0.055);
    const chips = [];
    const corners = [[0, 0], [size, 0], [0, size], [size, size]];
    const nc = 2 + (rand() * 3) | 0;
    for (let i = 0; i < nc; i++) { const c = corners[(rand() * 4) | 0]; chips.push([c[0], c[1], size * (0.09 + rand() * 0.12)]); }
    return pixelPass(size, (u, v, x, y, o) => {
      const border = x < m || y < m || x > size - 1 - m || y > size - 1 - m;
      let chipped = false;
      for (const [cx0, cy0, cr] of chips) if (Math.hypot(x - cx0, y - cy0) < cr) { chipped = true; break; }
      const n = noise.fbm(u, v, 8, 4), st = 0.5 + 0.5 * Math.sin((v * 24 + n * 3) * Math.PI);
      if (border || chipped) { const g = 0.9 + 0.25 * n; o[0] = 122 * g; o[1] = 117 * g; o[2] = 110 * g; o[3] = 0.3; }
      else {
        const t = 0.8 + 0.2 * n + st * 0.05;
        o[0] = 208 * t; o[1] = 196 * t; o[2] = 184 * t; o[3] = 0.78 + 0.14 * n;
      }
    });
  },

  concrete(size, rand, noise) {
    const r = pixelPass(size, (u, v, x, y, o) => {
      const n = noise.fbm(u, v, 8, 5);
      const sp = noise.at(u * 256, v * 256, 256);
      let base = 148 + n * 52 - 26;
      if (sp > 0.93) base -= 34; else if (sp < 0.05) base += 26;
      o[0] = base * 1.02; o[1] = base; o[2] = base * 0.955;
      o[3] = 0.5 + n * 0.28 - (sp > 0.93 ? 0.18 : 0);
    });
    const q = size / 4;
    for (const ctx of [r.cx, r.bx]) {
      ctx.strokeStyle = ctx === r.cx ? 'rgba(0,0,0,0.14)' : 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 2;
      for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, i * q); ctx.lineTo(size, i * q); ctx.stroke(); }
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const x = (i + 0.5) * q, y = (j + 0.5) * q;
        ctx.fillStyle = ctx === r.cx ? 'rgba(40,36,32,0.55)' : 'rgba(0,0,0,0.8)';
        ctx.beginPath(); ctx.arc(x, y, size * 0.011, 0, 7); ctx.fill();
        ctx.strokeStyle = ctx === r.cx ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, size * 0.016, 0, 7); ctx.stroke();
      }
    }
    drawStains(r.cx, rand, 12, size, '52,46,40');
    drawCracks(r.cx, r.bx, rand, 3, 40, 1.4, 0.7);
    return r;
  },

  plaster(size, rand, noise) {
    const blobs = [];
    const nb = 3 + (rand() * 3) | 0;
    for (let i = 0; i < nb; i++) blobs.push([rand() * size, rand() * size, size * (0.08 + rand() * 0.13)]);
    const r = pixelPass(size, (u, v, x, y, o) => {
      const n = noise.fbm(u, v, 10, 4), fine = noise.fbm(u, v, 40, 3);
      const warp = (noise.fbm(u, v, 6, 3) - 0.5) * 46;
      let inBlob = false, nearEdge = false;
      for (const [bx, by, br] of blobs) {
        const d = Math.hypot(x - bx, y - by) + warp;
        if (d < br) { inBlob = true; nearEdge = d > br - 10; break; }
        if (d < br + 7) { nearEdge = true; break; }
      }
      if (inBlob) {
        brickPattern(x, y, o);
        const g = (0.8 + 0.35 * n) * (nearEdge ? 0.78 : 1);
        o[0] *= g; o[1] *= g; o[2] *= g; o[3] *= 0.8;
      } else {
        const t = 0.86 + 0.2 * n + 0.06 * fine;
        o[0] = 208 * t; o[1] = 200 * t; o[2] = 182 * t;
        if (nearEdge) { o[0] *= 0.8; o[1] *= 0.8; o[2] *= 0.8; o[3] = 0.48; }
        else o[3] = 0.58 + 0.16 * n;
      }
    });
    r.cx.save();
    for (let i = 0; i < 26; i++) { // следы шпателя
      r.cx.strokeStyle = i % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(60,52,44,0.05)';
      r.cx.lineWidth = 6 + rand() * 14;
      r.cx.beginPath();
      r.cx.arc(rand() * size, rand() * size, 30 + rand() * 90, rand() * 6.3, rand() * 6.3 + 1 + rand() * 2);
      r.cx.stroke();
    }
    r.cx.restore();
    drawStains(r.cx, rand, 7, size, '70,60,48');
    drawCracks(r.cx, r.bx, rand, 4, 30, 1, 0.5);
    return r;
  },

  wood(size, rand, noise) {
    const planks = 6, knots = [];
    for (let i = 0; i < 5; i++) knots.push([rand() * size, rand() * size, size * (0.03 + rand() * 0.045)]);
    const r = pixelPass(size, (u, v, x, y, o) => {
      const py = v * planks, plank = Math.floor(py), pf = py - plank;
      const ph = hash2i(plank, 7);
      const warp = noise.fbm(u, v, 4, 4);
      const grain = 0.5 + 0.5 * Math.sin((pf * 2.6 + warp * 2.4 + ph * 9) * Math.PI * 2);
      const fine = noise.fbm(u, v, 24, 3);
      let t = grain * 0.62 + fine * 0.38;
      let rr = lerp(92, 172, t), gg = lerp(60, 126, t), bb = lerp(38, 84, t);
      let h = 0.45 + t * 0.25;
      for (const [kx, ky, kr] of knots) {
        const d = Math.hypot(x - kx, y - ky) / kr;
        if (d < 1) {
          const ring = 0.5 + 0.5 * Math.sin(d * 22 + warp * 5), k = (1 - d) * 0.75;
          rr = lerp(rr, 58 + ring * 22, k); gg = lerp(gg, 38 + ring * 14, k); bb = lerp(bb, 24 + ring * 8, k);
          h -= k * 0.2;
        }
      }
      if (pf < 0.05 || pf > 0.96) { rr = 44; gg = 30; bb = 20; h = 0.22; }
      const tint = 0.9 + ph * 0.2;
      o[0] = rr * tint; o[1] = gg * tint; o[2] = bb * tint; o[3] = h;
    });
    for (const ctx of [r.cx, r.bx]) {
      ctx.fillStyle = ctx === r.cx ? 'rgba(20,14,10,0.8)' : 'rgba(0,0,0,0.9)';
      for (let p = 0; p <= planks; p++) for (let i = 0; i < 6; i++) {
        const x = (i + 0.5) * size / 6, y = clamp(p * size / planks, 3, size - 3);
        ctx.beginPath(); ctx.arc(x, y + 4, 2.2, 0, 7); ctx.fill();
      }
    }
    return r;
  },

  sand(size, rand, noise) {
    return pixelPass(size, (u, v, x, y, o) => {
      const n = noise.fbm(u, v, 32, 4), low = noise.fbm(u, v, 4, 3);
      const ripple = 0.5 + 0.5 * Math.sin((u * 8 + v * 3 + low * 0.9) * Math.PI * 2);
      let base = 196 + n * 36 - 18 + ripple * 10 - 5;
      const sp = hash2i(x, y);
      if (sp < 0.004) base -= 46; else if (sp < 0.009) base += 34;
      o[0] = base * 1.05; o[1] = base * 0.93; o[2] = base * 0.72;
      o[3] = 0.5 + n * 0.2 + ripple * 0.1;
    });
  },

  gravel(size, rand, noise) {
    const c = mkCanvas(size), b = mkCanvas(size);
    const cx = c.getContext('2d'), bx = b.getContext('2d');
    cx.fillStyle = '#3a3733'; cx.fillRect(0, 0, size, size);
    bx.fillStyle = '#222'; bx.fillRect(0, 0, size, size);
    const stone = (px, py, r) => {
      const nv = 5 + (rand() * 3) | 0, pts = [];
      for (let i = 0; i < nv; i++) {
        const a = (i / nv) * Math.PI * 2 + rand() * 0.5, rr = r * (0.7 + rand() * 0.45);
        pts.push([px + Math.cos(a) * rr, py + Math.sin(a) * rr]);
      }
      const warm = rand() * 30, cool = rand() * 24;
      const l = 150 + rand() * 50, d = 62 + rand() * 30;
      const g = cx.createLinearGradient(px - r, py - r, px + r, py + r);
      g.addColorStop(0, `rgb(${l + warm},${l},${l - cool})`);
      g.addColorStop(1, `rgb(${d + warm * 0.4},${d},${d - cool * 0.4})`);
      cx.fillStyle = g; cx.strokeStyle = 'rgba(18,16,14,0.85)'; cx.lineWidth = 2;
      cx.beginPath(); cx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < nv; i++) cx.lineTo(pts[i][0], pts[i][1]);
      cx.closePath(); cx.fill(); cx.stroke();
      const bg = bx.createRadialGradient(px - r * 0.25, py - r * 0.25, r * 0.1, px, py, r * 1.1);
      bg.addColorStop(0, '#f0f0f0'); bg.addColorStop(1, '#2a2a2a');
      bx.fillStyle = bg; bx.beginPath(); bx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < nv; i++) bx.lineTo(pts[i][0], pts[i][1]);
      bx.closePath(); bx.fill();
    };
    for (let i = 0; i < 300; i++) stone(rand() * size, rand() * size, 2.5 + rand() * 4);
    for (let i = 0; i < 420; i++) stone(rand() * size, rand() * size, 6 + rand() * 14);
    // зернистость поверх
    for (const ctx of [cx, bx]) {
      const im = ctx.getImageData(0, 0, size, size), dd = im.data;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const g = 0.82 + 0.36 * noise.fbm(x / size, y / size, 20, 3);
        const i = (y * size + x) * 4;
        dd[i] *= g; dd[i + 1] *= g; dd[i + 2] *= g;
      }
      ctx.putImageData(im, 0, 0);
    }
    return { c, b, cx, bx };
  },

  rust(size, rand, noise) {
    const stops = [[0, 74, 44, 30], [0.35, 140, 70, 34], [0.6, 176, 94, 44], [0.8, 120, 86, 60], [1, 196, 130, 70]];
    const r = pixelPass(size, (u, v, x, y, o) => {
      const t = noise.fbm(u, v, 6, 5) * 0.7 + noise.fbm(u, v, 24, 3) * 0.3;
      let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
      const a = stops[i], b2 = stops[i + 1], k = clamp((t - a[0]) / (b2[0] - a[0]), 0, 1);
      let rr = lerp(a[1], b2[1], k), gg = lerp(a[2], b2[2], k), bb = lerp(a[3], b2[3], k);
      const pit = hash2i(x, y) < 0.012;
      if (pit) { rr *= 0.5; gg *= 0.5; bb *= 0.5; }
      o[0] = rr; o[1] = gg; o[2] = bb; o[3] = (pit ? 0.2 : 0.42 + t * 0.3);
    });
    r.cx.strokeStyle = 'rgba(230,200,170,0.14)'; r.cx.lineWidth = 1;
    for (let i = 0; i < 10; i++) {
      r.cx.beginPath(); const x = rand() * size, y = rand() * size;
      r.cx.moveTo(x, y); r.cx.lineTo(x + (rand() - 0.5) * 90, y + (rand() - 0.5) * 90); r.cx.stroke();
    }
    return r;
  },

  dirt(size, rand, noise) {
    const r = pixelPass(size, (u, v, x, y, o) => {
      const patch = noise.fbm(u, v, 4, 4), fine = noise.fbm(u, v, 24, 4);
      let rr, gg, bb;
      if (patch < 0.45) { const t = patch / 0.45; rr = lerp(78, 120, t); gg = lerp(62, 96, t); bb = lerp(48, 70, t); }
      else { const t = (patch - 0.45) / 0.55; rr = lerp(120, 96, t); gg = lerp(96, 98, t); bb = lerp(70, 74, t); }
      const g = 0.82 + 0.36 * fine;
      rr *= g; gg *= g; bb *= g;
      const sp = hash2i(x, y);
      if (patch > 0.6 && sp < 0.06) { rr = 86 + sp * 300; gg = 110 + sp * 250; bb = 52; }
      else if (sp > 0.995) { rr = 168; gg = 160; bb = 150; }
      o[0] = rr; o[1] = gg; o[2] = bb; o[3] = 0.5 + fine * 0.25;
    });
    for (let i = 0; i < 420; i++) { // штрихи травы
      const x = rand() * size, y = rand() * size;
      if (noise.fbm(x / size, y / size, 4, 4) > 0.58) {
        r.cx.strokeStyle = `rgba(${90 + rand() * 50},${115 + rand() * 40},50,0.7)`;
        r.cx.lineWidth = 1.2; r.cx.beginPath(); r.cx.moveTo(x, y); r.cx.lineTo(x + (rand() - 0.5) * 3, y - 2 - rand() * 3); r.cx.stroke();
      }
    }
    return r;
  },

  grass(size, rand) {
    const c = mkCanvas(size), b = mkCanvas(size);
    const cx = c.getContext('2d'), bx = b.getContext('2d');
    bx.fillStyle = '#000'; bx.fillRect(0, 0, size, size);
    for (let i = 0; i < 15; i++) {
      const bx0 = size * 0.15 + rand() * size * 0.7;
      const h = size * (0.35 + rand() * 0.55), lean = (rand() - 0.5) * size * 0.36;
      const tipx = bx0 + lean, tipy = size - h, ctrlx = bx0 + lean * 0.3;
      const w = size * (0.018 + rand() * 0.02), dry = rand() < 0.35;
      const g = cx.createLinearGradient(0, size, 0, tipy);
      g.addColorStop(0, dry ? 'rgb(118,108,52)' : 'rgb(52,74,34)');
      g.addColorStop(1, dry ? 'rgb(170,152,82)' : 'rgb(128,150,64)');
      cx.fillStyle = g; bx.fillStyle = '#fff';
      for (const ctx of [cx, bx]) {
        ctx.beginPath();
        ctx.moveTo(bx0 - w, size);
        ctx.quadraticCurveTo(ctrlx - w * 0.4, size - h * 0.55, tipx, tipy);
        ctx.quadraticCurveTo(ctrlx + w * 0.4, size - h * 0.5, bx0 + w, size);
        ctx.closePath(); ctx.fill();
      }
    }
    return { c, b, cx, bx, alpha: true };
  },
};

// ---------- фабрика --------------------------------------------------------------
export const TEXTURE_DEFS = [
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
];

export class TextureFactory {
  constructor({ size = 512, seed = 20261228 } = {}) {
    this.size = size; this.seed = seed >>> 0; this.tex = new Map();
  }
  async generateAll(onProgress) {
    let i = 0;
    for (const def of TEXTURE_DEFS) {
      await new Promise(r => requestAnimationFrame(r));
      this.get(def.id);
      if (onProgress) onProgress(def, ++i, TEXTURE_DEFS.length);
    }
    return this;
  }
  get(id) {
    if (this.tex.has(id)) return this.tex.get(id);
    const size = (id === 'brickUnit' || id === 'grass') ? Math.max(128, this.size >> 2) : this.size;
    const rand = mulberry32((hashString(id) ^ this.seed) >>> 0);
    const noise = new ValueNoise(mulberry32((hashString(id + ':n') ^ this.seed) >>> 0));
    const { c, b, alpha } = GEN[id](size, rand, noise);
    const map = new THREE.CanvasTexture(c);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const bumpMap = new THREE.CanvasTexture(b);
    bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping; bumpMap.anisotropy = 4;
    const rec = { map, bumpMap, canvas: c, size, alpha: !!alpha };
    this.tex.set(id, rec);
    return rec;
  }
}

// ---------- сервисные спрайты -----------------------------------------------------
export function makeDotTexture() {
  const c = mkCanvas(64), x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function makeBeamTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 256);
  x.globalCompositeOperation = 'destination-in';
  const v = x.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.18, 'rgba(0,0,0,1)'); v.addColorStop(0.82, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = v; x.fillRect(0, 0, 128, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function makeGrainURL() {
  const c = mkCanvas(96), x = c.getContext('2d');
  const im = x.createImageData(96, 96), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const v = 110 + Math.random() * 90; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 26; }
  x.putImageData(im, 0, 0);
  return c.toDataURL();
}