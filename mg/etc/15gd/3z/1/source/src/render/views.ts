/**
 * Слой представлений (view): маппит данные state/runtime на меши Three.js.
 *
 * Единственный модуль, где state встречается с THREE. Логика (entities/,
 * systems/) пишет только числа в state — view читает их и двигает меши.
 *
 * Интерполяция: каждый тик логики view запоминает prev→curr, а перед рендером
 * лерпит по alpha = acc/STEP. Это устраняет джиттер на мониторах 120 Гц+.
 */
import * as THREE from 'three';
import { lambert, shadowMaterial } from './materials.js';
import type { GameState, Vec2 } from '../types.js';
import type { RuntimeState } from '../state/runtime.js';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class PlayerView {
  readonly group = new THREE.Group();
  readonly shadow: THREE.Mesh;
  #prev: Vec2;
  #curr: Vec2;

  constructor(spawn: Vec2) {
    this.#prev = { ...spawn };
    this.#curr = { ...spawn };

    // Тело: капсула-плейсхолдер (позже заменяется на GLTF-модель).
    const radius = 0.32;
    const length = 0.55;
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(radius, length, 6, 14),
      lambert(0xd9a066),
    );
    body.position.y = (length + 2 * radius) / 2;

    // «Нос» — чтобы был виден поворот юнита. Направлен в +Z при rotation.y = 0.
    const nose = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.3),
      lambert(0x35302b),
    );
    nose.position.set(0, body.position.y + 0.18, radius + 0.1);

    this.group.add(body, nose);

    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), shadowMaterial);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
  }

  /** Добавление в сцену (при смене сцены view перецепляется заново). */
  attachTo(scene: THREE.Scene): void {
    scene.add(this.group, this.shadow);
  }

  /** Мгновенный перенос без интерполяции (телепорт входа/выхода из дома). */
  snap(pos: Vec2): void {
    this.#prev = { ...pos };
    this.#curr = { ...pos };
  }

  /** Снимок позиций после тика логики. */
  tick(state: GameState): void {
    this.#prev = this.#curr;
    this.#curr = { x: state.player.pos.x, z: state.player.pos.z };
  }

  /** Синхронизация мешей с данными перед рендером. */
  sync(state: GameState, alpha: number): void {
    const x = lerp(this.#prev.x, this.#curr.x, alpha);
    const z = lerp(this.#prev.z, this.#curr.z, alpha);
    this.group.position.set(x, 0, z);
    this.shadow.position.set(x, 0.02, z);
    this.group.rotation.y = state.player.facing;
  }
}

/** Пульсирующее кольцо-подсветка под текущей целью взаимодействия. */
class HighlightView {
  readonly mesh: THREE.Mesh;
  #shown = false;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.68, 28),
      new THREE.MeshBasicMaterial({
        color: 0xffc857,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.04;
    this.mesh.visible = false;
  }

  sync(runtime: RuntimeState): void {
    const target = runtime.interactTarget;
    if (!target) {
      if (this.#shown) {
        this.mesh.visible = false;
        this.#shown = false;
      }
      return;
    }
    if (!this.#shown) {
      this.mesh.visible = true;
      this.#shown = true;
    }
    this.mesh.position.x = target.pos.x;
    this.mesh.position.z = target.pos.z;
    const pulse = 1 + 0.08 * Math.sin(performance.now() / 160);
    this.mesh.scale.setScalar(pulse);
  }
}

/** Агрегатор всех представлений (P2 обобщим на реестр id→view для NPC). */
export class Views {
  readonly player: PlayerView;
  #highlight = new HighlightView();
  #runtime: RuntimeState;

  constructor(spawn: Vec2, runtime: RuntimeState) {
    this.player = new PlayerView(spawn);
    this.#runtime = runtime;
  }

  attachTo(scene: THREE.Scene): void {
    this.player.attachTo(scene);
    scene.add(this.#highlight.mesh);
  }

  snap(pos: Vec2): void {
    this.player.snap(pos);
  }

  tick(state: GameState): void {
    this.player.tick(state);
  }

  sync(state: GameState, alpha: number): void {
    this.player.sync(state, alpha);
    this.#highlight.sync(this.#runtime);
  }
}
