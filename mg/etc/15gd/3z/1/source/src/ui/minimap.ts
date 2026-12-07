/**
 * Мини-карта: 2D-canvas, построенный из ТЕХ ЖЕ данных data/city.ts, что и
 * 3D-город (единый источник правды). Статичный слой (районы/дороги/дома)
 * рисуется один раз в offscreen-canvas, каждый кадр — блит + маркеры:
 * двери входных домов, игрок. Маркер цели туториала добавится в P5.
 */
import { CITY } from '../data/city.js';
import type { BuildingKind } from '../data/city.js';
import type { GameState } from '../types.js';

/** Цвет дома на мини-карте по типу здания. */
const KIND_COLORS: Record<BuildingKind, string> = {
  residential: '#c7b8a0',
  workshop: '#e8a34d',
  publisher: '#a97fd1',
  techshop: '#6fb3c9',
  labor: '#7fbf7f',
  bank: '#d1c06f',
  office: '#8fa0b5',
};

const ROAD_COLOR = '#4a4f57';
const SIDEWALK_COLOR = '#b9b3a6';
const ACCENT = '#ffc857';
const CANVAS_PX = 336; // рисуем ×2 и ужимаем CSS — чётко на ретине
const PAD = 14;

const SPAN = Math.max(CITY.size.width, CITY.size.depth);
const SCALE = (CANVAS_PX - PAD * 2) / SPAN;

function px(x: number): number {
  return PAD + (x + CITY.size.width / 2) * SCALE;
}

function py(z: number): number {
  return PAD + (z + CITY.size.depth / 2) * SCALE;
}

function rectW(r: { minX: number; maxX: number }): number {
  return (r.maxX - r.minX) * SCALE;
}

function rectH(r: { minZ: number; maxZ: number }): number {
  return (r.maxZ - r.minZ) * SCALE;
}

/** Длина в мировых метрах → длина в пикселях карты. */
function bSize(worldLen: number): number {
  return worldLen * SCALE;
}

export class Minimap {
  #ctx: CanvasRenderingContext2D;
  #staticLayer: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    canvas.width = CANVAS_PX;
    canvas.height = CANVAS_PX;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D-контекст мини-карты недоступен');
    this.#ctx = ctx;
    this.#staticLayer = document.createElement('canvas');
    this.#staticLayer.width = CANVAS_PX;
    this.#staticLayer.height = CANVAS_PX;
    this.#drawStatic();
  }

  /** Перерисовка динамических маркеров (каждый кадр — дёшево: блит + 2 маркера). */
  sync(state: GameState): void {
    const ctx = this.#ctx;
    ctx.clearRect(0, 0, CANVAS_PX, CANVAS_PX);
    ctx.drawImage(this.#staticLayer, 0, 0);

    // Пульсирующие точки дверей входных домов.
    const pulse = 2.6 + 1.4 * Math.sin(performance.now() / 280);
    ctx.fillStyle = ACCENT;
    for (const b of CITY.buildings) {
      if (!b.door || !b.interiorId) continue;
      ctx.beginPath();
      ctx.arc(px(b.door.pos.x), py(b.door.pos.z), pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    // В интерьере локальные координаты комнаты на карту города не рисуем:
    // маркер стоит на двери здания, в котором находится игрок.
    if (state.scene.startsWith('interior:')) {
      const interior = CITY.interiors.find((i) => i.id === state.scene);
      const building = interior
        ? CITY.buildings.find((b) => b.id === interior.buildingId)
        : undefined;
      if (building) {
        ctx.strokeStyle = 'rgba(255, 200, 87, 0.95)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(
          px(building.pos.x),
          py(building.pos.z),
          Math.max(bSize(building.size.x), bSize(building.size.z)) * 0.72 + pulse * 0.5,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      }
      return;
    }

    // Игрок: треугольник по facing (facing 0 = +Z = вниз карты).
    const player = state.player;
    const angle = Math.atan2(Math.cos(player.facing), Math.sin(player.facing));
    ctx.save();
    ctx.translate(px(player.pos.x), py(player.pos.z));
    ctx.rotate(angle);
    ctx.fillStyle = ACCENT;
    ctx.strokeStyle = 'rgba(20, 24, 30, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, 4.5);
    ctx.lineTo(-5, -4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #drawStatic(): void {
    const ctx = this.#staticLayer.getContext('2d');
    if (!ctx) return;

    // Районы.
    for (const d of CITY.districts) {
      ctx.fillStyle = hex(d.groundColor);
      ctx.fillRect(px(d.rect.minX), py(d.rect.minZ), rectW(d.rect), rectH(d.rect));
    }

    // Тротуары, затем дороги (поверх).
    for (const p of CITY.pavements) {
      ctx.fillStyle = p.kind === 'road' ? ROAD_COLOR : SIDEWALK_COLOR;
      if (p.color) ctx.fillStyle = hex(p.color);
      ctx.fillRect(px(p.rect.minX), py(p.rect.minZ), rectW(p.rect), rectH(p.rect));
    }

    // Дома.
    for (const b of CITY.buildings) {
      ctx.fillStyle = KIND_COLORS[b.kind];
      ctx.fillRect(
        px(b.pos.x - b.size.x / 2),
        py(b.pos.z - b.size.z / 2),
        b.size.x * SCALE,
        b.size.z * SCALE,
      );
    }

    // Подписи районов.
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(20, 24, 30, 0.55)';
    ctx.textAlign = 'center';
    for (const d of CITY.districts) {
      const cx = px((d.rect.minX + d.rect.maxX) / 2);
      const cz = py((d.rect.minZ + d.rect.maxZ) / 2);
      ctx.fillText(d.name, cx, cz);
    }

    // Рамка.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(PAD - 4, PAD - 4, CANVAS_PX - PAD * 2 + 8, CANVAS_PX - PAD * 2 + 8);
  }
}

/** Число three.js → css-hex (#rrggbb). */
function hex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
