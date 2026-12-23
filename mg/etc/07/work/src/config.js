export const PALETTE = [0xff3b57, 0xffb02e, 0x35e08c, 0x2fd4ff, 0x4f7bff, 0xb45bff, 0xff5bd0];
export const SHAPES = ['sphere', 'cube', 'gem', 'dodeca', 'capsule', 'torus', 'ico'];

export const CELL = 1;
export const GROUND_Y = -0.2;
export const TANK_LIFT = 0.72;
export const LEVEL_CLEAR_STEP = 30;
export const SPEED_BASE = [1.15, 1.75, 2.5];

export const BEST_KEYS = {
  single: 'columns3d_best',
  duo: ['columns3d_best_p1', 'columns3d_best_p2']
};

export const PLAYER_NAMES = ['Игрок 1', 'Игрок 2'];

export const DEFAULT_SETTINGS = {
  mode: 'single',
  width: 6,
  height: 13,
  depth: 1,
  count: 3,
  colors: 5,
  shape: 'mix',
  speedIdx: 1,
  quality: 'high',
  ghost: false,
  fish: true,
  sound: true
};

export const LIMITS = {
  width: [4, 12],
  height: [8, 20],
  depth: [1, 3],
  count: [2, 5],
  colors: [3, 7]
};

export function clampSetting(key, value) {
  const lim = LIMITS[key];
  const n = Number(value);
  if (!lim) return value;
  if (!Number.isFinite(n)) return lim[0];
  return Math.min(lim[1], Math.max(lim[0], Math.round(n)));
}
