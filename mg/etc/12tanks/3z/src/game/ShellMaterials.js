// ===== Процедурные материалы шаров-снарядов =====
// Одна процедурная «мраморная» текстура (цвет + нормали + шероховатость + светящиеся
// жилы) генерируется один раз на canvas; material.color тонирует шар под цвет снаряда.
// Освещение — PBR (MeshPhysicalMaterial): металличность, прозрачный лак, карта окружения
// (PMREM из процедурной «кухонной» сцены) дают качественные блики и отражения.
import * as THREE from 'three';

// ---------- генераторы процедурных карт ----------

/** Плавный value-noise для мраморных разводов */
function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const h = (i, j) => {
    const n = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x, y, seed, oct = 3) {
  let v = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < oct; o++) {
    v += vnoise(x * f, y * f, seed + o * 13.7) * amp;
    norm += amp;
    amp *= 0.5; f *= 2.07;
  }
  return v / norm;
}

/** Поле «высоты» мрамора: скрученные синус-полосы + шум. Возвращает [0..1] */
function marbleField(u, v, seed) {
  const swirl = fbm(u * 3.2, v * 3.2, seed) * 2.6;
  const band = Math.sin((u * 7.0 + v * 2.3 + swirl) * Math.PI * 2);
  const detail = fbm(u * 9, v * 9, seed + 41) * 0.5;
  return 0.5 + 0.5 * (band * (0.72 - detail * 0.5) + (detail - 0.25) * 1.2);
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

const SIZE = 256, SEED = 5.31;

/** Карта цвета: нейтральный светлый металл с тёмными мраморными полосами (тонируется цветом материала) */
function buildColorMap() {
  const c = makeCanvas(SIZE), ctx = c.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE, v = y / SIZE;
      const m = marbleField(u, v, SEED);
      // от 0.34 (тёмные жилы) до 0.94 (почти белые блики) — цвет материала умножится сверху
      const lum = 0.34 + Math.pow(m, 1.1) * 0.6;
      const i = (y * SIZE + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(lum * 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Карта нормалей из того же поля высот (шишки-наплывы по мраморным полосам) */
function buildNormalMap() {
  const H = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      H[y * SIZE + x] = marbleField(x / SIZE, y / SIZE, SEED + 7.7);

  const c = makeCanvas(SIZE), ctx = c.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  const strength = 2.2;
  const at = (x, y) => H[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * SIZE + x) * 4;
      img.data[i] = Math.round((-dx / len * 0.5 + 0.5) * 255);       // X (инверсия не нужна: UV сферы стандартные)
      img.data[i + 1] = Math.round((dy / len * 0.5 + 0.5) * 255);    // Y
      img.data[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);     // Z
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Карта шероховатости: полосы более гладкие (металл), впадины шершавее */
function buildRoughnessMap() {
  const c = makeCanvas(SIZE), ctx = c.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const m = marbleField(x / SIZE, y / SIZE, SEED);
      const r = 0.62 - m * 0.34; // 0.28..0.62
      const g = Math.round(r * 255);
      const i = (y * SIZE + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Карта свечения: тонкие светящиеся трещины-жилы (подхватываются bloom-ом) */
function buildEmissiveMap() {
  const c = makeCanvas(SIZE), ctx = c.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE, v = y / SIZE;
      const m = marbleField(u, v, SEED);
      const near = Math.abs(m - 0.5);                     // близость к центру полосы
      const vein = near < 0.045 ? (1 - near / 0.045) : 0; // тонкая линия
      const mask = fbm(u * 5.5, v * 5.5, SEED + 91);      // рваные, живые жилы
      const e = vein * Math.pow(Math.max(0, mask * 1.6 - 0.45), 1.5);
      const g = Math.round(Math.min(1, e * 1.7) * 255);
      const i = (y * SIZE + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function texFrom(canvas, srgb) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- процедурное окружение для отражений (PMREM) ----------

/** Мини-сцена «кухня днём»: тёплое небо-градиент + яркое окно + стол-отражатель */
function buildEnvTexture(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const c = makeCanvas(256), ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#fff7e8');
  grad.addColorStop(0.55, '#f3e4c8');
  grad.addColorStop(1, '#6e523a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const sky = texFrom(c, true);
  envScene.add(new THREE.Mesh(
    new THREE.SphereGeometry(40, 24, 16),
    new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide })
  ));

  // «окно»: крупное яркое пятно — даёт характерный тёплый блик на лаке
  const win = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 13),
    new THREE.MeshBasicMaterial({ color: 0xfff3d8 })
  );
  win.position.set(-14, 16, 6);
  win.lookAt(0, 0, 0);
  envScene.add(win);

  // тёплый стол-отражатель снизу
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshBasicMaterial({ color: 0xd8b68c })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -10;
  envScene.add(floor);

  const rt = pmrem.fromScene(envScene, 0.05);
  pmrem.dispose();
  sky.dispose();
  return rt.texture;
}

// ---------- кеш карт и материалов ----------

const _shared = { maps: null, env: null, mats: new Map() };
// яркость светящихся жил для конкретных цветов снарядов
const EMISSIVE = { 0x64e0ff: 0.6, 0xff8a3d: 0.95, 0xff5ad0: 0.55 };

/** Вызывается один раз при создании пула снарядов */
export function initShellAssets(renderer) {
  if (_shared.maps) return;
  _shared.maps = {
    color: texFrom(buildColorMap(), true),
    normal: texFrom(buildNormalMap(), false),
    rough: texFrom(buildRoughnessMap(), false),
    emissive: texFrom(buildEmissiveMap(), true),
  };
  _shared.env = buildEnvTexture(renderer);
}

/** Материал шара-снаряда заданного цвета (кеш по цвету — материалы переиспользуются) */
export function getShellMaterial(colorHex) {
  const key = colorHex >>> 0;
  if (_shared.mats.has(key)) return _shared.mats.get(key);

  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(key),
    map: _shared.maps.color,
    normalMap: _shared.maps.normal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: _shared.maps.rough,
    roughness: 0.42,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.22,
    envMap: _shared.env,
    envMapIntensity: 1.15,
    emissive: new THREE.Color(key),
    emissiveMap: _shared.maps.emissive,
    emissiveIntensity: EMISSIVE[key] ?? 0.4,
  });
  _shared.mats.set(key, mat);
  return mat;
}
