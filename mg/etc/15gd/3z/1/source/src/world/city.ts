/**
 * Сборщик сцены города — ЧИСТОЕ ЧТЕНИЕ data/city.ts.
 * В этом файле нет ни одной игровой координаты: вся геометрия, коллайдеры
 * и (в будущем) мини-карта строятся из данных. Подмена источника на
 * процедурный генератор не потребует правок здесь.
 */
import * as THREE from 'three';
import { CITY, PROP_COLLIDERS } from '../data/city.js';
import type { PropData, PavementData } from '../data/city.js';
import { CONFIG } from '../data/config.js';
import { ColliderGrid, aabbFromCenterSize } from '../physics/collision.js';
import { lambert } from '../render/materials.js';
import type { SceneCtx, Interactable } from '../core/sceneManager.js';

const ROAD_COLOR = 0x4a4f57;
const SIDEWALK_COLOR = 0xb9b3a6;
const DOOR_COLOR = 0x35302b;

export function buildCityScene(): SceneCtx {
  const three = new THREE.Scene();
  three.background = new THREE.Color(CONFIG.render.clearColor);
  three.fog = new THREE.Fog(CONFIG.render.fog.color, CONFIG.render.fog.near, CONFIG.render.fog.far);

  // Свет: полусфера (небо/земля) + «солнце». Без shadowmap — юниты с blob-тенью.
  const hemi = new THREE.HemisphereLight(
    CONFIG.lights.hemisphere.sky,
    CONFIG.lights.hemisphere.ground,
    CONFIG.lights.hemisphere.intensity,
  );
  three.add(hemi);
  const sun = new THREE.DirectionalLight(CONFIG.lights.sun.color, CONFIG.lights.sun.intensity);
  sun.position.set(
    CONFIG.lights.sun.position.x,
    CONFIG.lights.sun.position.y,
    CONFIG.lights.sun.position.z,
  );
  three.add(sun);

  const colliders = new ColliderGrid(8);
  const interactables: Interactable[] = [];

  buildGround(three);
  buildPavements(three);
  buildBoundary(colliders);
  buildBuildings(three, colliders, interactables);
  buildProps(three, colliders);

  return { id: 'city', three, colliders, interactables };
}

function buildGround(three: THREE.Scene): void {
  // Подложка всего мира (за пределами районов).
  const base = new THREE.Mesh(
    new THREE.PlaneGeometry(CITY.size.width + 8, CITY.size.depth + 8),
    lambert(CITY.baseGroundColor),
  );
  base.rotation.x = -Math.PI / 2;
  base.position.y = -0.01;
  three.add(base);

  // Тайл земли на каждый район.
  for (const d of CITY.districts) {
    const w = d.rect.maxX - d.rect.minX;
    const depth = d.rect.maxZ - d.rect.minZ;
    const tile = new THREE.Mesh(new THREE.PlaneGeometry(w, depth), lambert(d.groundColor));
    tile.rotation.x = -Math.PI / 2;
    tile.position.set((d.rect.minX + d.rect.maxX) / 2, 0, (d.rect.minZ + d.rect.maxZ) / 2);
    three.add(tile);
  }
}

function buildPavements(three: THREE.Scene): void {
  for (const p of CITY.pavements) {
    const y = p.kind === 'road' ? 0.026 : 0.012;
    addPavementPlane(three, p, y);
  }
}

function addPavementPlane(three: THREE.Scene, p: PavementData, y: number): void {
  const color = p.color ?? (p.kind === 'road' ? ROAD_COLOR : SIDEWALK_COLOR);
  const w = p.rect.maxX - p.rect.minX;
  const d = p.rect.maxZ - p.rect.minZ;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lambert(color));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((p.rect.minX + p.rect.maxX) / 2, y, (p.rect.minZ + p.rect.maxZ) / 2);
  three.add(mesh);
}

/** Невидимые стены по периметру мира (из CITY.size), чтобы нельзя было убежать. */
function buildBoundary(colliders: ColliderGrid): void {
  const hw = CITY.size.width / 2;
  const hd = CITY.size.depth / 2;
  const outer = 2; // насколько невидимая стена выступает наружу периметра
  colliders.add({ minX: -hw - outer, minZ: -hd - outer, maxX: hw + outer, maxZ: -hd });
  colliders.add({ minX: -hw - outer, minZ: hd, maxX: hw + outer, maxZ: hd + outer });
  colliders.add({ minX: -hw - outer, minZ: -hd, maxX: -hw, maxZ: hd });
  colliders.add({ minX: hw, minZ: -hd, maxX: hw + outer, maxZ: hd });
}

function buildBuildings(
  three: THREE.Scene,
  colliders: ColliderGrid,
  interactables: Interactable[],
): void {
  for (const b of CITY.buildings) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(b.size.x, b.height, b.size.z),
      lambert(b.wallColor),
    );
    mesh.position.set(b.pos.x, b.height / 2, b.pos.z);
    three.add(mesh);

    // Крыша-плита чуть шире основания — силуэт дома читается сверху.
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(b.size.x + 0.6, 0.35, b.size.z + 0.6),
      lambert(b.roofColor ?? 0x777777),
    );
    roof.position.set(b.pos.x, b.height + 0.17, b.pos.z);
    three.add(roof);

    // Коллайдер дома чуть уже меша (0.1 м на сторону) — игрок не цепляет
    // угол при скольжении вдоль фасада.
    colliders.add(
      aabbFromCenterSize(b.pos, { x: b.size.x - 0.2, z: b.size.z - 0.2 }),
    );

    // Входимый дом: визуал двери + interactable «Войти».
    if (b.door && b.interiorId) {
      const interior = CITY.interiors.find((i) => i.id === b.interiorId);
      const doorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 2.2, 0.18),
        lambert(DOOR_COLOR),
      );
      doorMesh.position.set(b.door.pos.x, 1.1, b.door.pos.z - 0.1);
      three.add(doorMesh);

      interactables.push({
        id: `door:${b.id}`,
        pos: { x: b.door.pos.x, z: b.door.pos.z },
        label: `Войти: ${interior?.name ?? 'здание'}`,
        action: 'enter',
        ref: b.interiorId,
        radius: 2.2,
      });
    }
  }
}

function buildProps(three: THREE.Scene, colliders: ColliderGrid): void {
  for (const prop of CITY.props) {
    const group = buildPropMesh(prop);
    group.position.set(prop.pos.x, 0, prop.pos.z);
    const s = prop.scale ?? 1;
    group.scale.setScalar(s);
    three.add(group);

    const half = PROP_COLLIDERS[prop.kind];
    colliders.add(aabbFromCenterSize(prop.pos, { x: half.x * 2, z: half.z * 2 }));
  }
}

function buildPropMesh(prop: PropData): THREE.Group {
  const group = new THREE.Group();
  switch (prop.kind) {
    case 'tree': {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.3, 8), lambert(0x6b4a2f));
      trunk.position.y = 0.65;
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 0), lambert(0x4e8c3a));
      crown.position.y = 1.7;
      group.add(trunk, crown);
      break;
    }
    case 'crate': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), lambert(0x9c6b3c));
      box.position.y = 0.45;
      box.rotation.y = (prop.id.length % 4) * 0.26; // лёгкий «разброс» по id, не по координатам
      group.add(box);
      break;
    }
    case 'lamp': {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.2, 8), lambert(0x3d4450));
      pole.position.y = 1.6;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), lambert(0xffe9a8));
      head.position.y = 3.3;
      group.add(pole, head);
      break;
    }
  }
  return group;
}
