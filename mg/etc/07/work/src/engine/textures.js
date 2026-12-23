import * as THREE from 'three';
import { makeNoise } from '../core/rng.js';

function canvasOf(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function texOf(canvas, srgb, repeat) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.repeat.set(repeat, repeat);
  return t;
}

export function makeJewelMaps(hex, seed) {
  const S = 256;
  const n = makeNoise(seed);
  const base = new THREE.Color(hex);
  const br = base.r * 255, bg = base.g * 255, bb = base.b * 255;

  const ca = canvasOf(S), cb = canvasOf(S), cr = canvasOf(S);
  const xa = ca.getContext('2d'), xb = cb.getContext('2d'), xr = cr.getContext('2d');
  const ia = xa.createImageData(S, S), ib = xb.createImageData(S, S), ir = xr.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, o = (y * S + x) * 4;
      const q = n.fbm(u * 3, v * 3, 4, 3);
      const w = n.fbm(u * 7 + q * 2.4, v * 7 - q * 2.2, 3, 7);
      const rid = n.fbm(u * 5 + w * 1.5, v * 5 + q * 1.2, 2, 5);
      const vein = Math.pow(1 - Math.abs(2 * rid - 1), 3);
      const band = 0.5 + 0.5 * Math.sin((u * 3 + v * 2 + q * 1.8 + w * 0.6) * Math.PI * 2);
      const l = 0.58 + 0.42 * band * (0.4 + 0.6 * w) + 0.2 * vein;
      const sp = n.hash(x * 7 + seed, y * 13 + seed);
      let R = br * l, G = bg * l, B = bb * l;
      const gl = Math.max(0, vein - 0.45) * 1.1;
      R += (255 - R) * gl * 0.42;
      G += (255 - G) * gl * 0.42;
      B += (255 - B) * gl * 0.42;
      if (sp > 0.9962) {
        const k = Math.min(0.95, 0.28 + (sp - 0.9962) * 180);
        R = R * (1 - k) + 255 * k;
        G = G * (1 - k) + 255 * k;
        B = B * (1 - k) + 255 * k;
      }
      ia.data[o] = Math.min(255, R);
      ia.data[o + 1] = Math.min(255, G);
      ia.data[o + 2] = Math.min(255, B);
      ia.data[o + 3] = 255;

      const h = Math.min(255, (0.24 + 0.38 * band * (0.4 + 0.6 * w) + 0.38 * vein) * 255);
      ib.data[o] = ib.data[o + 1] = ib.data[o + 2] = h;
      ib.data[o + 3] = 255;

      const ro = Math.min(255, (0.07 + 0.24 * (1 - vein) * (0.35 + 0.65 * w)) * 255);
      ir.data[o] = ir.data[o + 1] = ir.data[o + 2] = ro;
      ir.data[o + 3] = 255;
    }
  }
  xa.putImageData(ia, 0, 0);
  xb.putImageData(ib, 0, 0);
  xr.putImageData(ir, 0, 0);
  return { map: texOf(ca, true), bump: texOf(cb, false), rough: texOf(cr, false) };
}

export function makeSandCanvas() {
  const S = 256, n = makeNoise(777);
  const c = canvasOf(S), ctx = c.getContext('2d'), im = ctx.createImageData(S, S);
  const c1 = new THREE.Color(0x16222e), c2 = new THREE.Color(0x3d5261);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, o = (y * S + x) * 4;
      const q = n.fbm(u * 4, v * 4, 5, 4), g = n.fbm(u * 32, v * 32, 2, 32);
      const l = 0.3 + 0.45 * q + 0.3 * g;
      const col = c1.clone().lerp(c2, Math.min(1, l));
      const sp = n.hash(x * 3 + 5, y * 11 + 9), add = sp > 0.994 ? 45 : 0;
      im.data[o] = Math.min(255, col.r * 255 + add);
      im.data[o + 1] = Math.min(255, col.g * 255 + add);
      im.data[o + 2] = Math.min(255, col.b * 255 + add);
      im.data[o + 3] = 255;
    }
  }
  ctx.putImageData(im, 0, 0);
  return c;
}

export function makeMetalMaps() {
  const S = 256, n = makeNoise(4242);
  const ca = canvasOf(S), cr = canvasOf(S);
  const xa = ca.getContext('2d'), xr = cr.getContext('2d');
  const ia = xa.createImageData(S, S), ir = xr.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, o = (y * S + x) * 4;
      const st = n.fbm(u * 2, v * 64, 3, 64);
      const l = (0.62 + 0.3 * st) * 255;
      ia.data[o] = l * 0.82;
      ia.data[o + 1] = l * 0.9;
      ia.data[o + 2] = l;
      ia.data[o + 3] = 255;
      const ro = (0.22 + 0.34 * st) * 255;
      ir.data[o] = ir.data[o + 1] = ir.data[o + 2] = ro;
      ir.data[o + 3] = 255;
    }
  }
  xa.putImageData(ia, 0, 0);
  xr.putImageData(ir, 0, 0);
  return { map: texOf(ca, true), rough: texOf(cr, false) };
}

export function makeLabelSprite(text) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const x = c.getContext('2d');
  x.font = '800 64px Rubik, system-ui, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.shadowColor = 'rgba(70,224,255,.95)';
  x.shadowBlur = 26;
  x.fillStyle = '#bfefff';
  x.fillText(text, 256, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(2.6, 0.65, 1);
  return s;
}

export { texOf };
