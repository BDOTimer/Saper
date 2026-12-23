import * as THREE from 'three';
import { CELL, PALETTE, GROUND_Y, TANK_LIFT } from '../config.js';
import {
  glassMat,
  frameMat,
  sandBedMat,
  causticInnerMat,
  bubbleMat,
  ghostMat
} from '../engine/materials.js';
import { makeLabelSprite } from '../engine/textures.js';
import { jewels } from '../engine/JewelFactory.js';
import { uTime } from '../engine/uniforms.js';
import { FishSchool } from './FishSchool.js';

const _v = new THREE.Vector3();

export class ArenaView {
  constructor({ scene, particles, board, config, offsetX = 0, pedestalSide = 1, maxFish = 10 }) {
    this.scene = scene;
    this.particles = particles;
    this.board = board;
    this.W = board.width;
    this.H = board.height;
    this.D = board.depth;
    this.count = config.count;
    this.offsetX = offsetX;
    this.pedestalSide = pedestalSide;
    this.ghostEnabled = !!config.ghost;
    this.markerPulse = 0;
    this.bubbles = null;

    this.root = new THREE.Group();
    this.root.position.set(offsetX, TANK_LIFT, 0);
    scene.add(this.root);

    this.jewelsGroup = new THREE.Group();
    this.ghostGroup = new THREE.Group();
    this.previewGroup = new THREE.Group();
    this.root.add(this.jewelsGroup, this.ghostGroup, this.previewGroup);

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.47, 48),
      new THREE.MeshBasicMaterial({
        color: 0x46e0ff,
        transparent: true,
        opacity: 0.4,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.135;
    this.marker.renderOrder = 2;
    this.marker.visible = false;
    this.root.add(this.marker);

    this.tank = this._buildTank();
    this.root.add(this.tank);

    this.fish = new FishSchool(this.root, { maxFish });
    this.fish.rebuild(board, config.fish, maxFish);
  }

  _buildTank() {
    const g = new THREE.Group();
    const W = this.W, H = this.H, D = this.D, t = 0.18;
    const gy = GROUND_Y - TANK_LIFT;
    const add = (geo, mat, x, y, z, cast = false, recv = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = recv;
      g.add(m);
      return m;
    };

    add(new THREE.BoxGeometry(W + 2 * t, t, D + 2 * t), glassMat, 0, -t / 2, 0);
    add(new THREE.BoxGeometry(W + 2 * t, H, t), glassMat, 0, H / 2, (D / 2 + t / 2));
    add(new THREE.BoxGeometry(W + 2 * t, H, t), glassMat, 0, H / 2, -(D / 2 + t / 2));
    add(new THREE.BoxGeometry(t, H, D), glassMat, (W / 2 + t / 2), H / 2, 0);
    add(new THREE.BoxGeometry(t, H, D), glassMat, -(W / 2 + t / 2), H / 2, 0);
    add(new THREE.BoxGeometry(W - 0.02, 0.12, D - 0.02), sandBedMat, 0, 0.06, 0, false, true);

    const px = W / 2 + t + 0.07, pz = D / 2 + t + 0.07;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        add(new THREE.BoxGeometry(0.14, H + 0.28, 0.14), frameMat, sx * px, H / 2, sz * pz, true);
      }
    }
    for (const y of [H + 0.07, -t - 0.02]) {
      for (const sz of [-1, 1]) {
        add(new THREE.BoxGeometry(W + 2 * t + 0.3, 0.14, 0.14), frameMat, 0, y, sz * pz, true);
      }
      for (const sx of [-1, 1]) {
        add(new THREE.BoxGeometry(0.14, 0.14, D + 2 * t + 0.3), frameMat, sx * px, y, 0, true);
      }
    }

    const causticInner = add(new THREE.PlaneGeometry(W - 0.05, D - 0.05), causticInnerMat, 0, 0.125, 0);
    causticInner.rotation.x = -Math.PI / 2;
    causticInner.renderOrder = 1;

    /* две ножки по краям дна аквариума */
    const railBottom = -t - 0.02 - 0.07;
    const footH = 0.055, collarH = 0.06;
    const collarY = railBottom - collarH / 2 + 0.02;
    const colBottom = gy + footH;
    const colTop = collarY - collarH / 2;
    const colH = colTop - colBottom;
    for (const sx of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.19, 0.23, footH, 24), frameMat, sx * px, gy + footH / 2, 0, true, true);
      add(new THREE.CylinderGeometry(0.08, 0.105, colH, 20), frameMat, sx * px, colBottom + colH / 2, 0, true);
      add(new THREE.CylinderGeometry(0.14, 0.14, collarH, 24), frameMat, sx * px, collarY, 0, true);
    }

    const N = 80;
    const bubblePositions = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      bubblePositions[i * 3] = (Math.random() - 0.5) * (W - 0.6);
      bubblePositions[i * 3 + 1] = Math.random();
      bubblePositions[i * 3 + 2] = (Math.random() - 0.5) * Math.max(0.4, D - 0.6);
    }
    const bubbleGeo = new THREE.BufferGeometry();
    bubbleGeo.setAttribute('position', new THREE.BufferAttribute(bubblePositions, 3));
    this.bubbles = new THREE.Points(bubbleGeo, bubbleMat);
    this.bubbles.frustumCulled = false;
    this.bubbles.renderOrder = 4;
    this.bubbles.name = 'bubbles';
    g.add(this.bubbles);

    const pedX = this.pedestalSide * (W / 2 + 2.9);
    add(new THREE.CylinderGeometry(0.95, 1.1, 0.18, 40), frameMat, pedX, gy + 0.09, 0, true);
    add(new THREE.CylinderGeometry(0.8, 0.8, 0.5, 40), glassMat, pedX, gy + 0.43, 0);
    add(new THREE.CylinderGeometry(0.85, 0.85, 0.06, 40), frameMat, pedX, gy + 0.71, 0, true);

    this.pedestalX = pedX;
    this.previewBaseY = gy + 0.74 + 0.7;
    this.previewGroup.position.set(pedX, this.previewBaseY, 0);

    this.labelSprite = makeLabelSprite('ДАЛЬШЕ');
    this.labelSprite.position.set(pedX, this.previewBaseY + this.count + 0.7, 0);
    g.add(this.labelSprite);

    return g;
  }

  rebuildPreview(previewData) {
    for (const m of [...this.previewGroup.children]) jewels.putMesh(m);
    previewData.forEach((e, i) => {
      const m = jewels.getMesh(e.color, e.shape);
      m.position.set(0, i * CELL, 0);
      m.scale.setScalar(0.9);
      this.previewGroup.add(m);
    });
    this.labelSprite.position.y = this.previewBaseY + previewData.length * CELL + 0.7;
  }

  updateGhost(piece) {
    this.ghostGroup.clear();
    if (!piece) {
      this.marker.visible = false;
      return;
    }
    const b = this.board;
    const landing = b.landingRow(piece.x, piece.z, piece.row);

    if (this.ghostEnabled) {
      piece.elems.forEach((e, i) => {
        const m = new THREE.Mesh(jewels.geoFor(e.shape), ghostMat(e.color));
        m.position.set(b.wx(piece.x), b.wy(landing + i), b.wz(piece.z));
        this.ghostGroup.add(m);
      });
    }

    this.marker.visible = true;
    this.marker.position.set(b.wx(piece.x), 0.135, b.wz(piece.z));
    const color = piece.elems[0].color;
    this.marker.material.color.set(color >= 0 ? PALETTE[color] : 0xffffff);
  }

  update(dt, piece) {
    const t = uTime.value;
    this.previewGroup.rotation.y += dt * 0.7;
    this.previewGroup.position.y = this.previewBaseY + Math.sin(t * 1.3) * 0.08;

    this.markerPulse *= Math.exp(-dt * 4);
    this.marker.scale.setScalar(1 + 0.6 * this.markerPulse);
    this.marker.material.opacity = 0.3 + 0.18 * Math.sin(t * 5) + 0.4 * this.markerPulse;

    const spinSources = [this.jewelsGroup.children, this.previewGroup.children];
    if (piece) spinSources.push(piece.elems.map(e => e.mesh));
    jewels.updateSpins(dt, spinSources);

    this.fish.update(dt, piece || null);
  }

  worldOf(x, y, z) {
    return new THREE.Vector3(x + this.offsetX, y + this.root.position.y, z);
  }

  burstAt(x, y, z, color, n, power) {
    _v.set(x + this.offsetX, y + this.root.position.y, z);
    this.particles.burst(_v, color, n, power);
  }

  burstAtMesh(mesh, color, n, power) {
    mesh.getWorldPosition(_v);
    this.particles.burst(_v, color, n, power);
  }

  setGhostEnabled(v) {
    this.ghostEnabled = !!v;
  }

  setBubblesVisible(v) {
    if (this.bubbles) this.bubbles.visible = !!v;
  }

  setFishVisible(v) {
    this.fish.setVisible(v);
  }

  dispose() {
    this.fish.group.clear();
    this.ghostGroup.clear();
    this.root.removeFromParent();
    if (this.tank) {
      this.tank.traverse(o => {
        if (o.isMesh || o.isPoints) o.geometry.dispose();
      });
    }
    if (this.labelSprite) {
      if (this.labelSprite.material.map) this.labelSprite.material.map.dispose();
      this.labelSprite.material.dispose();
    }
    this.marker.geometry.dispose();
    this.marker.material.dispose();
  }
}
