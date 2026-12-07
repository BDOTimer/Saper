/**
 * Билдер интерьерных сцен — единый конструктор комнаты из InteriorData.
 * Каждая комната — отдельная SceneCtx со своими коллайдерами и interactable
 * выхода. P3+: рабочие места цеха, кровать, терминал, статичные менеджеры.
 */
import * as THREE from 'three';
import type { InteriorData, InteriorPropData } from '../../data/city.js';
import { INTERIOR_PROP_COLLIDERS } from '../../data/city.js';
import { ColliderGrid, aabbFromCenterSize } from '../../physics/collision.js';
import { lambert } from '../../render/materials.js';
import type { SceneCtx, Interactable } from '../../core/sceneManager.js';

const WALL_HEIGHT = 3;
const WALL_THICK = 0.3;
const CEILING_BG = 0x23262d;
const DOOR_COLOR = 0x2c2118;

export function buildInteriorScene(data: InteriorData): SceneCtx {
  const three = new THREE.Scene();
  three.background = new THREE.Color(CEILING_BG);

  // Свет интерьера: мягкая полусфера + «лампа» под потолком.
  three.add(new THREE.HemisphereLight(0xbfc4cc, 0x6a6156, 0.7));
  const lamp = new THREE.PointLight(0xfff2d9, 64, 0, 1.8);
  lamp.position.set(0, WALL_HEIGHT - 0.4, 0);
  three.add(lamp);

  const colliders = new ColliderGrid(Math.max(data.size.x, data.size.z) / 2);

  buildFloor(three, data);
  buildWalls(three, colliders, data);
  buildExitDoor(three, data);
  buildProps(three, colliders, data);
  if (data.npc) buildManager(three, data);

  const interactables: Interactable[] = [
    {
      id: `exit:${data.id}`,
      pos: { x: data.exitDoor.pos.x, z: data.exitDoor.pos.z },
      label: data.exitDoor.label,
      action: 'exit',
      ref: data.buildingId,
      radius: 1.8,
    },
  ];
  // Точки взаимодействия из данных (терминал цеха, кровать, менеджер).
  for (const it of data.interactables ?? []) {
    interactables.push({
      id: it.id,
      pos: it.pos,
      label: it.label,
      action: it.action,
      ref: it.ref,
      radius: it.radius,
    });
  }

  return { id: data.id, three, colliders, interactables };
}

function buildFloor(three: THREE.Scene, data: InteriorData): void {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(data.size.x, data.size.z),
    lambert(data.floorColor),
  );
  floor.rotation.x = -Math.PI / 2;
  three.add(floor);
}

function buildWalls(three: THREE.Scene, colliders: ColliderGrid, data: InteriorData): void {
  const hx = data.size.x / 2;
  const hz = data.size.z / 2;
  // [центр X, центр Z, габарит X, габарит Z]
  const segments: Array<[number, number, number, number]> = [
    [0, -hz, data.size.x + WALL_THICK * 2, WALL_THICK], // север (за дверью)
    [0, hz, data.size.x + WALL_THICK * 2, WALL_THICK], // юг
    [-hx, 0, WALL_THICK, data.size.z], // запад
    [hx, 0, WALL_THICK, data.size.z], // восток
  ];
  for (const [cx, cz, sx, sz] of segments) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(sx, WALL_HEIGHT, sz),
      lambert(data.wallColor),
    );
    wall.position.set(cx, WALL_HEIGHT / 2, cz);
    three.add(wall);
    colliders.add(aabbFromCenterSize({ x: cx, z: cz }, { x: sx, z: sz }));
  }
}

function buildExitDoor(three: THREE.Scene, data: InteriorData): void {
  // Тёмная дверная ниша на северной стене (выход по E).
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 2.2, 0.12),
    lambert(DOOR_COLOR),
  );
  door.position.set(data.exitDoor.pos.x, 1.1, data.exitDoor.pos.z);
  three.add(door);
}

function buildProps(three: THREE.Scene, colliders: ColliderGrid, data: InteriorData): void {
  for (const prop of data.props) {
    const group = buildPropMesh(prop);
    group.position.set(prop.pos.x, 0, prop.pos.z);
    if (prop.rotY) group.rotation.y = prop.rotY;
    three.add(group);

    const half = INTERIOR_PROP_COLLIDERS[prop.kind];
    colliders.add(aabbFromCenterSize(prop.pos, { x: half.x * 2, z: half.z * 2 }));
  }
}

/** Статичный менеджер (издатель/банкир): капсула + голова, без тика. */
function buildManager(three: THREE.Scene, data: InteriorData): void {
  const npc = data.npc;
  if (!npc) return;
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.3, 0.5, 6, 12),
    lambert(npc.color),
  );
  body.position.y = 0.65;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), lambert(0xe3b58c));
  head.position.y = 1.25;

  group.add(body, head);
  group.position.set(npc.pos.x, 0, npc.pos.z);
  three.add(group);
}

function buildPropMesh(prop: InteriorPropData): THREE.Group {
  const group = new THREE.Group();
  switch (prop.kind) {
    case 'desk': {
      const table = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.14, 0.8),
        lambert(0x7a5c3e),
      );
      table.position.y = 0.68;
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.56, 0.06),
        lambert(0x6a4f35),
      );
      panel.position.set(0, 0.34, 0.28);
      const monitor = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.34, 0.06),
        lambert(0x22262c),
      );
      monitor.position.set(0, 0.94, -0.14);
      const stand = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.12, 0.12),
        lambert(0x33383f),
      );
      stand.position.set(0, 0.81, -0.14);
      group.add(table, panel, monitor, stand);
      break;
    }
    case 'shelf': {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 1.8, 0.4),
        lambert(0x8a6d4f),
      );
      body.position.y = 0.9;
      group.add(body);
      break;
    }
    case 'sofa': {
      const seat = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 0.42, 0.8),
        lambert(0x6a7f9a),
      );
      seat.position.y = 0.24;
      const back = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 0.55, 0.24),
        lambert(0x5c7089),
      );
      back.position.set(0, 0.6, -0.28);
      group.add(seat, back);
      break;
    }
    case 'plant': {
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.28, 0.36, 10),
        lambert(0x9a5f4a),
      );
      pot.position.y = 0.18;
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), lambert(0x4e8c3a));
      crown.position.y = 0.62;
      group.add(pot, crown);
      break;
    }
    case 'bed': {
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.28, 2.0),
        lambert(0x6a4f35),
      );
      frame.position.y = 0.14;
      const mattress = new THREE.Mesh(
        new THREE.BoxGeometry(1.0, 0.18, 1.9),
        lambert(0xcfd6e2),
      );
      mattress.position.y = 0.37;
      const pillow = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.12, 0.4),
        lambert(0xeef1f7),
      );
      pillow.position.set(0, 0.47, -0.7);
      group.add(frame, mattress, pillow);
      break;
    }
    case 'terminal': {
      const pedestal = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.9, 0.45),
        lambert(0x3d4450),
      );
      pedestal.position.y = 0.45;
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.42, 0.06),
        lambert(0x35e0a0),
      );
      screen.position.set(0, 1.05, 0.12);
      screen.rotation.x = -0.35;
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.52, 0.08),
        lambert(0x22262c),
      );
      frame.position.set(0, 1.03, 0.1);
      frame.rotation.x = -0.35;
      group.add(pedestal, frame, screen);
      break;
    }
  }
  return group;
}
