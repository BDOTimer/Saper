/**
 * Представления NPC-кандидатов: капсула в цвете специализации + голова +
 * blob-тень. Меши живут только в городской сцене (в интерьерах их нет).
 *
 * Место стояния — getNpcSpot из data/candidates.ts (детерминировано),
 * синхронизация состава — каждый кадр по state.candidates: нанятый кандидат
 * уходит с улицы, приезжие из сейва появляются сами.
 */
import * as THREE from 'three';
import { lambert, shadowMaterial } from './materials.js';
import { SPEC_META, getNpcSpot } from '../data/candidates.js';
import type { Candidate, GameState } from '../types.js';

interface NpcView {
  mesh: THREE.Group;
  shadow: THREE.Mesh;
  /** Фаза idle-покачивания — у каждого своя, чтобы не кивали синхронно. */
  phase: number;
}

const HEAD_COLOR = 0xe3b58c;

export class NpcViews {
  #container = new THREE.Group();
  #scene: THREE.Scene | null = null;
  #views = new Map<string, NpcView>();

  attachTo(scene: THREE.Scene): void {
    this.#scene = scene;
    scene.add(this.#container);
  }

  detach(): void {
    this.#scene?.remove(this.#container);
    this.#scene = null;
  }

  /** Вызывается каждый кадр (onFrame) — состав и позиции по текущему state. */
  sync(state: GameState): void {
    const alive = new Set<string>();

    for (const c of state.candidates) {
      if (c.hired) continue;
      alive.add(c.id);

      let view = this.#views.get(c.id);
      if (!view) {
        view = this.#create(c);
        this.#views.set(c.id, view);
        this.#container.add(view.mesh, view.shadow);
      }

      const spot = getNpcSpot(c, state.candidates);
      const bob = 0.04 * Math.sin(performance.now() / 420 + view.phase);
      view.mesh.position.set(spot.x, bob, spot.z);
      view.shadow.position.set(spot.x, 0.02, spot.z);
    }

    // Нанятые/исчезнувшие — убрать меш.
    for (const [id, view] of this.#views) {
      if (!alive.has(id)) {
        this.#container.remove(view.mesh, view.shadow);
        this.#views.delete(id);
      }
    }
  }

  #create(candidate: Candidate): NpcView {
    const group = new THREE.Group();

    const meta = SPEC_META[candidate.spec];
    const radius = 0.3;
    const length = 0.5;
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(radius, length, 6, 12),
      lambert(meta.color),
    );
    body.position.y = (length + 2 * radius) / 2;

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.21, 12, 10),
      lambert(HEAD_COLOR),
    );
    head.position.y = body.position.y + length / 2 + 0.26;

    group.add(body, head);

    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.38, 18), shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;

    return { mesh: group, shadow, phase: (candidate.id.length * 1.7) % (Math.PI * 2) };
  }
}
