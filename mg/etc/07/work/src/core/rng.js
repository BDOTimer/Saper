export function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeNoise(seed) {
  const r = mulberry32(seed);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const hash = (x, y) => perm[(perm[((x % 256) + 256) % 256] + y) & 255] / 255;

  function noise(x, y, per) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const w = v => ((v % per) + per) % per;
    const a = hash(w(ix), w(iy)), b = hash(w(ix + 1), w(iy));
    const c = hash(w(ix), w(iy + 1)), d = hash(w(ix + 1), w(iy + 1));
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }

  function fbm(x, y, oct, per) {
    let v = 0, a = 0.5, f = 1, tot = 0;
    for (let i = 0; i < oct; i++) {
      v += a * noise(x * f, y * f, per * f);
      tot += a;
      a *= 0.5;
      f *= 2;
    }
    return v / tot;
  }

  return { noise, fbm, hash };
}
