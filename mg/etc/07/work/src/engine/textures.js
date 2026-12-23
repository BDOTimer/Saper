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
      const q = n.fbm(u * 4, v * 4, 4, 4);
      const w = n.fbm(u * 8 + q * 2, v * 8 - q * 2, 3, 8);
      const band = 0.5 + 0.5 * Math.sin((u * 3 + v * 2 + q * 1.6) * Math.PI * 2);
      const l = 0.68 + 0.34 * band * (0.45 + 0.55 * w);
      const sp = n.hash(x * 7 + seed, y * 13 + seed);
      let R = br * l, G = bg * l, B = bb * l;
      if (sp > 0.996) { R = R * 0.3 + 230; G = G * 0.3 + 230; B = B * 0.3 + 230; }
      ia.data[o] = Math.min(255, R);
      ia.data[o + 1] = Math.min(255, G);
      ia.data[o + 2] = Math.min(255, B);
      ia.data[o + 3] = 255;

      const h = (band * 0.55 + w * 0.45) * 255;
      ib.data[o] = ib.data[o + 1] = ib.data[o + 2] = h;
      ib.data[o + 3] = 255;

      const ro = (0.16 + 0.38 * (1 - band) * w) * 255;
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
