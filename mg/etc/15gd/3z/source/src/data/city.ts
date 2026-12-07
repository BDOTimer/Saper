/**
 * КАРТА ГОРОДА — ТОЛЬКО ДАННЫЕ.
 *
 * Никаких захардкоженных координат в коде мира: world/city.ts строит
 * геометрию, коллайдеры и мини-карту исключительно из этого файла.
 *
 * Оси: X — вправо, Z — «вниз экрана» (к камере). Единица = 1 м.
 * Rect задаётся как { minX, minZ, maxX, maxZ }.
 *
 * P6: четыре района — спальный (СЗ), элитный (СВ), деловой (ЮЗ),
 * промышленный (ЮВ). Сеть дорог: авеню + центральная вертикаль + две боковых.
 */

export interface Vec2 {
  x: number;
  z: number;
}

export interface Rect {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export type DistrictId = 'sleep' | 'business' | 'industrial' | 'elite';

export interface DistrictData {
  id: DistrictId;
  name: string;
  groundColor: number;
  rect: Rect;
}

export type BuildingKind =
  | 'residential'
  | 'workshop'
  | 'publisher'
  | 'techshop'
  | 'labor'
  | 'bank'
  | 'office';

export interface BuildingData {
  id: string;
  kind: BuildingKind;
  /** Центр основания дома. */
  pos: Vec2;
  /** Габариты основания (X/Z). */
  size: { x: number; z: number };
  height: number;
  wallColor: number;
  roofColor?: number;
  /** Если задан — дом входится внутрь (триггер двери создаёт interactable). */
  interiorId?: string;
  /** Точка двери у фасада: pos — чуть снаружи, facing — угол наружной нормали. */
  door?: { pos: Vec2; facing: number };
}

export type PropKind = 'tree' | 'crate' | 'lamp';

export interface PropData {
  id: string;
  kind: PropKind;
  pos: Vec2;
  /** Множитель масштаба, по умолчанию 1. */
  scale?: number;
}

/** Дорожно-тротуарная сеть: плоские прямоугольники поверх земли района. */
export type PavementKind = 'road' | 'sidewalk';

export interface PavementData {
  id: string;
  kind: PavementKind;
  rect: Rect;
  /** Цвет по умолчанию задаёт world/city.ts. */
  color?: number;
}

// ---------- Интерьеры ----------

export type InteriorPropKind = 'desk' | 'shelf' | 'sofa' | 'plant' | 'bed' | 'terminal';

export interface InteriorPropData {
  id: string;
  kind: InteriorPropKind;
  pos: Vec2;
  /** Поворот, радианы (для коллайдеров берутся осевые габариты). */
  rotY?: number;
}

export interface InteriorInteractableData {
  id: string;
  pos: Vec2;
  label: string;
  /** 'sleep' | 'workshop' | 'publisher' | 'bank' */
  action: string;
  ref?: string;
  radius?: number;
}

export interface InteriorData {
  id: string; // 'interior:workshop_1' — совпадает с building.interiorId
  buildingId: string;
  name: string;
  /** Комната: пол size.x × size.z, центр в (0,0) локальных координат. */
  size: { x: number; z: number };
  wallColor: number;
  floorColor: number;
  /** Где появляется игрок при входе (локальные координаты комнаты). */
  spawn: Vec2;
  /** Дверь наружу: точка у северной стены. */
  exitDoor: { pos: Vec2; label: string };
  props: InteriorPropData[];
  /** Статичный NPC-менеджер (издатель/банкир) — только визуал. */
  npc?: { pos: Vec2; color: number };
  /** Постоянные точки взаимодействия интерьера (терминал, кровать, менеджер). */
  interactables?: InteriorInteractableData[];
}

/** Габарит коллайдера пропа (полуразмеры), по видам. */
export const PROP_COLLIDERS: Record<PropKind, { x: number; z: number }> = {
  tree: { x: 0.25, z: 0.25 },
  crate: { x: 0.45, z: 0.45 },
  lamp: { x: 0.12, z: 0.12 },
};

/** Габарит коллайдера мебели в интерьерах (полуразмеры). */
export const INTERIOR_PROP_COLLIDERS: Record<InteriorPropKind, { x: number; z: number }> = {
  desk: { x: 0.8, z: 0.45 },
  shelf: { x: 0.6, z: 0.25 },
  sofa: { x: 0.9, z: 0.45 },
  plant: { x: 0.35, z: 0.35 },
  bed: { x: 0.55, z: 1.0 },
  terminal: { x: 0.4, z: 0.3 },
};

export interface CityData {
  /** Полные размеры мира. */
  size: { width: number; depth: number };
  /** Цвет «земли-подложки» (виден за пределами районов). */
  baseGroundColor: number;
  districts: DistrictData[];
  pavements: PavementData[];
  buildings: BuildingData[];
  props: PropData[];
  interiors: InteriorData[];
  /** Точка спавна игрока. */
  spawn: Vec2;
}

/** Район, в котором стоит здание (по прямоугольнику района). */
export function districtOfBuilding(b: BuildingData): DistrictId {
  for (const d of CITY.districts) {
    const r = d.rect;
    if (b.pos.x >= r.minX && b.pos.x <= r.maxX && b.pos.z >= r.minZ && b.pos.z <= r.maxZ) {
      return d.id;
    }
  }
  return 'sleep';
}

// ---------------------------------------------------------------------------
// P6: четыре района. Сеть улиц: главная авеню (горизонталь), центральная
// вертикальная улица и две боковых. Прямоугольники не перекрываются.
// ---------------------------------------------------------------------------

export const CITY: CityData = {
  size: { width: 96, depth: 96 },
  baseGroundColor: 0x86a35f,

  districts: [
    {
      id: 'sleep',
      name: 'Спальный район',
      groundColor: 0x8fae72,
      rect: { minX: -48, minZ: -48, maxX: 0, maxZ: 0 },
    },
    {
      id: 'elite',
      name: 'Элитный квартал',
      groundColor: 0xa4b47c,
      rect: { minX: 0, minZ: -48, maxX: 48, maxZ: 0 },
    },
    {
      id: 'business',
      name: 'Деловой квартал',
      groundColor: 0x9aa88f,
      rect: { minX: -48, minZ: 0, maxX: 0, maxZ: 48 },
    },
    {
      id: 'industrial',
      name: 'Промышленная зона',
      groundColor: 0x909990,
      rect: { minX: 0, minZ: 0, maxX: 48, maxZ: 48 },
    },
  ],

  pavements: [
    // Авеню (горизонталь).
    { id: 'r_avenue', kind: 'road', rect: { minX: -48, minZ: -4, maxX: -4, maxZ: 4 } },
    { id: 'r_avenue_e', kind: 'road', rect: { minX: 4, minZ: -4, maxX: 48, maxZ: 4 } },
    // Центральная вертикальная (разорвана у авеню).
    { id: 'r_center_t', kind: 'road', rect: { minX: -4, minZ: -48, maxX: 4, maxZ: -4 } },
    { id: 'r_center_b', kind: 'road', rect: { minX: -4, minZ: 4, maxX: 4, maxZ: 48 } },
    // Боковые вертикальные (разорваны у авеню).
    { id: 'r_v1_t', kind: 'road', rect: { minX: -22, minZ: -48, maxX: -14, maxZ: -4 } },
    { id: 'r_v1_b', kind: 'road', rect: { minX: -22, minZ: 4, maxX: -14, maxZ: 48 } },
    { id: 'r_v2_t', kind: 'road', rect: { minX: 14, minZ: -48, maxX: 22, maxZ: -4 } },
    { id: 'r_v2_b', kind: 'road', rect: { minX: 14, minZ: 4, maxX: 22, maxZ: 48 } },

    // Тротуары вдоль авеню.
    { id: 's_av_top', kind: 'sidewalk', rect: { minX: -48, minZ: -5.6, maxX: 48, maxZ: -4 } },
    { id: 's_av_bot', kind: 'sidewalk', rect: { minX: -48, minZ: 4, maxX: 48, maxZ: 5.6 } },
    // Тротуары вдоль центральной.
    { id: 's_c_lt', kind: 'sidewalk', rect: { minX: -5.6, minZ: -48, maxX: -4, maxZ: -5.6 } },
    { id: 's_c_lb', kind: 'sidewalk', rect: { minX: -5.6, minZ: 5.6, maxX: -4, maxZ: 48 } },
    { id: 's_c_rt', kind: 'sidewalk', rect: { minX: 4, minZ: -48, maxX: 5.6, maxZ: -5.6 } },
    { id: 's_c_rb', kind: 'sidewalk', rect: { minX: 4, minZ: 5.6, maxX: 5.6, maxZ: 48 } },
    // Тротуары вдоль западной вертикали.
    { id: 's_v1_lt', kind: 'sidewalk', rect: { minX: -23.6, minZ: -48, maxX: -22, maxZ: -5.6 } },
    { id: 's_v1_lb', kind: 'sidewalk', rect: { minX: -23.6, minZ: 5.6, maxX: -22, maxZ: 48 } },
    { id: 's_v1_rt', kind: 'sidewalk', rect: { minX: -14, minZ: -48, maxX: -12.4, maxZ: -5.6 } },
    { id: 's_v1_rb', kind: 'sidewalk', rect: { minX: -14, minZ: 5.6, maxX: -12.4, maxZ: 48 } },
    // Тротуары вдоль восточной вертикали.
    { id: 's_v2_lt', kind: 'sidewalk', rect: { minX: 12.4, minZ: -48, maxX: 14, maxZ: -5.6 } },
    { id: 's_v2_lb', kind: 'sidewalk', rect: { minX: 12.4, minZ: 5.6, maxX: 14, maxZ: 48 } },
    { id: 's_v2_rt', kind: 'sidewalk', rect: { minX: 22, minZ: -48, maxX: 23.6, maxZ: -5.6 } },
    { id: 's_v2_rb', kind: 'sidewalk', rect: { minX: 22, minZ: 5.6, maxX: 23.6, maxZ: 48 } },
  ],

  buildings: [
    // --- Спальный район (северо-запад): дома кандидатов и дом игрока ---
    {
      id: 'b_home_1', kind: 'residential',
      pos: { x: -38, z: -30 }, size: { x: 12, z: 9 }, height: 6.5,
      wallColor: 0xd8c9b0, roofColor: 0x9a5f4a,
    },
    {
      id: 'b_home_2', kind: 'residential',
      pos: { x: -24, z: -32 }, size: { x: 12, z: 10 }, height: 8,
      wallColor: 0xc7b8a0, roofColor: 0x8a5a48,
    },
    {
      id: 'b_home_3', kind: 'residential',
      pos: { x: -10, z: -30 }, size: { x: 11, z: 9 }, height: 7,
      wallColor: 0xd8c9b0, roofColor: 0x9a5f4a,
    },
    {
      id: 'b_home_4', kind: 'residential',
      pos: { x: -38, z: -12 }, size: { x: 10, z: 8 }, height: 5.5,
      wallColor: 0xcbb9a4, roofColor: 0x8f5f4e,
    },
    {
      id: 'b_home_5', kind: 'residential',
      pos: { x: -24, z: -13 }, size: { x: 10, z: 8 }, height: 6,
      wallColor: 0xd0c1ab, roofColor: 0x965f4c,
    },
    {
      id: 'b_home_7', kind: 'residential',
      pos: { x: -36, z: -42 }, size: { x: 10, z: 8 }, height: 6,
      wallColor: 0xc7b8a0, roofColor: 0x8a5a48,
    },
    {
      id: 'b_home_6', kind: 'residential',
      pos: { x: -10, z: -12 }, size: { x: 11, z: 9 }, height: 6.5,
      wallColor: 0xd8c9b0, roofColor: 0x9a5f4a,
      interiorId: 'interior:home_1',
      door: { pos: { x: -10, z: -7.1 }, facing: 0 },
    },

    // --- Элитный квартал (северо-восток): виллы топ-кандидатов, МегаПаб ---
    {
      id: 'b_villa_1', kind: 'residential',
      pos: { x: 26, z: -32 }, size: { x: 14, z: 11 }, height: 9,
      wallColor: 0xe6dcc4, roofColor: 0x6d5f86,
    },
    {
      id: 'b_villa_2', kind: 'residential',
      pos: { x: 40, z: -14 }, size: { x: 12, z: 10 }, height: 8,
      wallColor: 0xd9d0b8, roofColor: 0x6d5f86,
    },
    {
      id: 'b_publisher_2', kind: 'publisher',
      pos: { x: 10, z: -22 }, size: { x: 12, z: 12 }, height: 16,
      wallColor: 0xc8b8d8, roofColor: 0x5f4a7a,
      interiorId: 'interior:publisher_2',
      door: { pos: { x: 10, z: -15.6 }, facing: 0 },
    },

    // --- Деловой квартал (юго-запад): издательство, банк, офисы ---
    {
      id: 'b_publisher_1', kind: 'publisher',
      pos: { x: -30, z: 22 }, size: { x: 14, z: 11 }, height: 13,
      wallColor: 0xcfc0d8, roofColor: 0x6a5a7a,
      interiorId: 'interior:publisher_1',
      door: { pos: { x: -30, z: 27.9 }, facing: 0 },
    },
    {
      id: 'b_bank_1', kind: 'bank',
      pos: { x: -30, z: 38 }, size: { x: 12, z: 8 }, height: 8,
      wallColor: 0xd6c98e, roofColor: 0x8a7d4a,
      interiorId: 'interior:bank_1',
      door: { pos: { x: -30, z: 42.4 }, facing: 0 },
    },
    {
      id: 'b_office_1', kind: 'office',
      pos: { x: -6, z: 38 }, size: { x: 12, z: 8 }, height: 10,
      wallColor: 0x9fb0c4, roofColor: 0x5f6f83,
    },
    {
      id: 'b_techshop_1', kind: 'techshop',
      pos: { x: -8, z: 20 }, size: { x: 12, z: 10 }, height: 5,
      wallColor: 0xa9c0cf, roofColor: 0x54718a,
    },

    // --- Промышленная зона (юго-восток): цех, офисы, фабрика ---
    {
      id: 'b_workshop_1', kind: 'workshop',
      pos: { x: 31, z: 20 }, size: { x: 14, z: 12 }, height: 6,
      wallColor: 0xb8c4d0, roofColor: 0x5a6a7a,
      interiorId: 'interior:workshop_1',
      door: { pos: { x: 31, z: 26.4 }, facing: 0 },
    },
    {
      id: 'b_office_2', kind: 'office',
      pos: { x: 30, z: 38 }, size: { x: 12, z: 8 }, height: 9,
      wallColor: 0xa8b8c9, roofColor: 0x5f6f83,
    },
    {
      id: 'b_factory_1', kind: 'labor',
      pos: { x: 14, z: 40 }, size: { x: 14, z: 10 }, height: 7,
      wallColor: 0x9aa0a8, roofColor: 0x55606a,
    },
  ],

  props: [
    { id: 'p_tree_1', kind: 'tree', pos: { x: -6, z: -6 } },
    { id: 'p_tree_2', kind: 'tree', pos: { x: 6, z: -10 }, scale: 1.2 },
    { id: 'p_tree_3', kind: 'tree', pos: { x: -12, z: 6 }, scale: 0.9 },
    { id: 'p_tree_4', kind: 'tree', pos: { x: 30, z: 7 }, scale: 1.1 },
    { id: 'p_tree_5', kind: 'tree', pos: { x: -34, z: -8 }, scale: 1.3 },
    { id: 'p_tree_6', kind: 'tree', pos: { x: 6, z: 32 }, scale: 0.8 },
    { id: 'p_tree_7', kind: 'tree', pos: { x: -24.8, z: -10 } },
    { id: 'p_tree_8', kind: 'tree', pos: { x: 24.8, z: 10 }, scale: 1.1 },
    { id: 'p_tree_9', kind: 'tree', pos: { x: 11.2, z: -20 } },
    { id: 'p_tree_10', kind: 'tree', pos: { x: -11.2, z: 12 }, scale: 0.9 },
    { id: 'p_tree_11', kind: 'tree', pos: { x: -44, z: 8 }, scale: 1.2 },
    { id: 'p_tree_12', kind: 'tree', pos: { x: 40, z: -8 } },
    { id: 'p_tree_14', kind: 'tree', pos: { x: -44, z: -40 }, scale: 1.3 },
    { id: 'p_tree_15', kind: 'tree', pos: { x: 44, z: 44 }, scale: 1.2 },
    { id: 'p_tree_16', kind: 'tree', pos: { x: -9, z: -44 }, scale: 1.1 },
    { id: 'p_tree_17', kind: 'tree', pos: { x: 9, z: 44 } },
    { id: 'p_tree_18', kind: 'tree', pos: { x: -44, z: 44 }, scale: 1.2 },
    { id: 'p_tree_19', kind: 'tree', pos: { x: 20, z: -42 } },
    { id: 'p_tree_20', kind: 'tree', pos: { x: 44, z: -30 }, scale: 1.1 },
    { id: 'p_tree_21', kind: 'tree', pos: { x: 38, z: 44 }, scale: 0.9 },
    { id: 'p_crate_1', kind: 'crate', pos: { x: 38.6, z: 30.6 } },
    { id: 'p_crate_2', kind: 'crate', pos: { x: 39.5, z: 29.6 }, scale: 0.9 },
    { id: 'p_crate_3', kind: 'crate', pos: { x: 38.2, z: 31.6 }, scale: 0.8 },
    { id: 'p_crate_4', kind: 'crate', pos: { x: 24, z: 26 }, scale: 1.1 },
    { id: 'p_lamp_1', kind: 'lamp', pos: { x: -40, z: -4.8 } },
    { id: 'p_lamp_2', kind: 'lamp', pos: { x: -26, z: 4.8 } },
    { id: 'p_lamp_3', kind: 'lamp', pos: { x: -6.5, z: -4.8 } },
    { id: 'p_lamp_4', kind: 'lamp', pos: { x: 26, z: 4.8 } },
    { id: 'p_lamp_5', kind: 'lamp', pos: { x: 40, z: -4.8 } },
    { id: 'p_lamp_6', kind: 'lamp', pos: { x: -12.8, z: -16 } },
    { id: 'p_lamp_7', kind: 'lamp', pos: { x: 12.8, z: 12 } },
    { id: 'p_lamp_8', kind: 'lamp', pos: { x: -23, z: 12 } },
    { id: 'p_lamp_9', kind: 'lamp', pos: { x: 23, z: -12 } },
    { id: 'p_lamp_10', kind: 'lamp', pos: { x: 6.5, z: 12 } },
    { id: 'p_lamp_11', kind: 'lamp', pos: { x: -6.5, z: 24 } },
    { id: 'p_lamp_12', kind: 'lamp', pos: { x: 6.5, z: -24 } },
  ],

  interiors: [
    {
      id: 'interior:workshop_1',
      buildingId: 'b_workshop_1',
      name: 'Цех «Пиксель»',
      size: { x: 14, z: 10 },
      wallColor: 0xb0bcc8,
      floorColor: 0x8a8072,
      spawn: { x: 0, z: -2 },
      exitDoor: { pos: { x: 0, z: -4.7 }, label: 'Выйти на улицу' },
      props: [
        { id: 'w_desk_1', kind: 'desk', pos: { x: -4.8, z: -1.4 } },
        { id: 'w_desk_2', kind: 'desk', pos: { x: -1.6, z: -1.4 } },
        { id: 'w_desk_3', kind: 'desk', pos: { x: 1.6, z: -1.4 } },
        { id: 'w_desk_4', kind: 'desk', pos: { x: 4.8, z: -1.4 } },
        { id: 'w_shelf_1', kind: 'shelf', pos: { x: 6.2, z: 1.5 } },
        { id: 'w_shelf_2', kind: 'shelf', pos: { x: -6.2, z: 1.5 } },
        { id: 'w_plant_1', kind: 'plant', pos: { x: -6.5, z: -4.3 } },
        { id: 'w_plant_2', kind: 'plant', pos: { x: 6.5, z: -4.3 } },
        { id: 'w_sofa_1', kind: 'sofa', pos: { x: 0, z: 3.8 }, rotY: Math.PI },
        { id: 'w_terminal_1', kind: 'terminal', pos: { x: 5.9, z: -3.9 } },
      ],
      interactables: [
        {
          id: 'wshop:terminal',
          pos: { x: 5.9, z: -3.9 },
          label: 'Планшет управления цехом',
          action: 'workshop',
          ref: 'workshop_1',
          radius: 1.7,
        },
      ],
    },
    {
      id: 'interior:home_1',
      buildingId: 'b_home_6',
      name: 'Дом на Кленовой',
      size: { x: 9, z: 7 },
      wallColor: 0xd0c0a8,
      floorColor: 0x9c8f7a,
      spawn: { x: 0, z: -1.1 },
      exitDoor: { pos: { x: 0, z: -3.3 }, label: 'Выйти на улицу' },
      props: [
        { id: 'h_bed_1', kind: 'bed', pos: { x: -3.5, z: 1.6 } },
        { id: 'h_desk_1', kind: 'desk', pos: { x: 1.5, z: 1.4 } },
        { id: 'h_sofa_1', kind: 'sofa', pos: { x: -2.6, z: -2.2 } },
        { id: 'h_shelf_1', kind: 'shelf', pos: { x: 3.7, z: -2.6 } },
        { id: 'h_plant_1', kind: 'plant', pos: { x: 3.7, z: 2.4 } },
        { id: 'h_plant_2', kind: 'plant', pos: { x: 0.6, z: -2.9 } },
      ],
      interactables: [
        {
          id: 'home:bed',
          pos: { x: -3.5, z: 1.6 },
          label: 'Поспать до утра',
          action: 'sleep',
          radius: 1.6,
        },
      ],
    },
    {
      id: 'interior:publisher_1',
      buildingId: 'b_publisher_1',
      name: 'Издательство «Контент+»',
      size: { x: 12, z: 9 },
      wallColor: 0xcfc0d8,
      floorColor: 0x8f8494,
      spawn: { x: 0, z: -2 },
      exitDoor: { pos: { x: 0, z: -4.2 }, label: 'Выйти на улицу' },
      npc: { pos: { x: 0, z: 1.6 }, color: 0xa97fd1 },
      props: [
        { id: 'pb1_desk_1', kind: 'desk', pos: { x: -4.2, z: 0.4 } },
        { id: 'pb1_desk_2', kind: 'desk', pos: { x: 4.2, z: 0.4 } },
        { id: 'pb1_shelf_1', kind: 'shelf', pos: { x: -5.4, z: 3.6 } },
        { id: 'pb1_shelf_2', kind: 'shelf', pos: { x: 5.4, z: 3.6 } },
        { id: 'pb1_plant_1', kind: 'plant', pos: { x: -5.4, z: -3.8 } },
        { id: 'pb1_plant_2', kind: 'plant', pos: { x: 5.4, z: -3.8 } },
      ],
      interactables: [
        {
          id: 'mgr:pub_kontent',
          pos: { x: 0, z: 1.6 },
          label: 'Поговорить с издателем',
          action: 'publisher',
          ref: 'pub_kontent',
          radius: 1.9,
        },
      ],
    },
    {
      id: 'interior:publisher_2',
      buildingId: 'b_publisher_2',
      name: 'МегаПаб Групп',
      size: { x: 12, z: 9 },
      wallColor: 0xc8b8d8,
      floorColor: 0x84788e,
      spawn: { x: 0, z: -2 },
      exitDoor: { pos: { x: 0, z: -4.2 }, label: 'Выйти на улицу' },
      npc: { pos: { x: 0, z: 1.6 }, color: 0x8a6fb8 },
      props: [
        { id: 'pb2_desk_1', kind: 'desk', pos: { x: -4.2, z: 0.4 } },
        { id: 'pb2_desk_2', kind: 'desk', pos: { x: 4.2, z: 0.4 } },
        { id: 'pb2_shelf_1', kind: 'shelf', pos: { x: -5.4, z: 3.6 } },
        { id: 'pb2_shelf_2', kind: 'shelf', pos: { x: 5.4, z: 3.6 } },
        { id: 'pb2_plant_1', kind: 'plant', pos: { x: -5.4, z: -3.8 } },
        { id: 'pb2_plant_2', kind: 'plant', pos: { x: 5.4, z: -3.8 } },
      ],
      interactables: [
        {
          id: 'mgr:pub_mega',
          pos: { x: 0, z: 1.6 },
          label: 'Поговорить с менеджером',
          action: 'publisher',
          ref: 'pub_mega',
          radius: 1.9,
        },
      ],
    },
    {
      id: 'interior:bank_1',
      buildingId: 'b_bank_1',
      name: 'Банк «Кредит-26»',
      size: { x: 10, z: 8 },
      wallColor: 0xd6c98e,
      floorColor: 0x9a8f6a,
      spawn: { x: 0, z: -1.6 },
      exitDoor: { pos: { x: 0, z: -3.7 }, label: 'Выйти на улицу' },
      npc: { pos: { x: 0, z: 1.4 }, color: 0xd1c06f },
      props: [
        { id: 'bk_desk_1', kind: 'desk', pos: { x: -3, z: 0.2 } },
        { id: 'bk_desk_2', kind: 'desk', pos: { x: 3, z: 0.2 } },
        { id: 'bk_plant_1', kind: 'plant', pos: { x: -4.4, z: -3.2 } },
        { id: 'bk_plant_2', kind: 'plant', pos: { x: 4.4, z: -3.2 } },
      ],
      interactables: [
        {
          id: 'mgr:bank',
          pos: { x: 0, z: 1.4 },
          label: 'Поговорить с банкиром',
          action: 'bank',
          ref: 'bank_main',
          radius: 1.9,
        },
      ],
    },
  ],

  spawn: { x: -10, z: -6.6 },
};
