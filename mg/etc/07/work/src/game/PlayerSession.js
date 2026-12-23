import * as THREE from 'three';
import { PALETTE, SPEED_BASE, LEVEL_CLEAR_STEP } from '../config.js';
import { jewels } from '../engine/JewelFactory.js';
import {
  tween, wait, killTweens,
  easeOutQuad, easeInQuad, easeOutBack
} from '../core/tween.js';
import { randomPiece } from './pieces.js';
import { readNumber, writeNumber } from '../core/storage.js';
import { sfx } from '../audio/audio.js';

const HELD_DELAY = 0.17;
const HELD_RATE = 0.075;

export class PlayerSession {
  constructor({ index, board, view, settings, effects, bestKey, pieceConfig, onKick, onOver }) {
    this.index = index;
    this.board = board;
    this.view = view;
    this.settings = settings;
    this.speedIdx = settings.speedIdx;
    this.effects = effects;
    this.bestKey = bestKey;
    this.pieceConfig = pieceConfig;
    this.onKick = onKick || (() => {});
    this.onOver = onOver || (() => {});

    this.gen = 0;
    this.state = 'boot';
    this.score = 0;
    this.level = 1;
    this.cleared = 0;
    this.best = readNumber(bestKey, 0);
    this.startBest = this.best;

    this.piece = null;
    this.previewData = null;
    this.held = {};
    this.heldSoft = false;
    this.sparkleAcc = 0;

    this.colors = PALETTE.map(hex => new THREE.Color(hex));
    this.white = new THREE.Color(0xffffff);
    this.randColor = new THREE.Color();

    this.previewData = randomPiece(pieceConfig);
    this.view.rebuildPreview(this.previewData);
    this.spawnNext();
  }

  /* ---------------- ввод ---------------- */
  pressDir(dir) {
    if (this.held[dir]) return;
    this.held[dir] = { t: -HELD_DELAY };
    this.applyDir(dir);
  }

  releaseDir(dir) {
    delete this.held[dir];
  }

  applyDir(dir) {
    if (dir === 'L') this.tryMove(-1, 0);
    else if (dir === 'R') this.tryMove(1, 0);
    else if (dir === 'F') this.tryMove(0, -1);
    else if (dir === 'B') this.tryMove(0, 1);
  }

  setSoft(v) {
    this.heldSoft = !!v;
  }

  clearHeld() {
    this.held = {};
    this.heldSoft = false;
  }

  updateHeld(dt) {
    if (this.state !== 'falling') return;
    for (const dir in this.held) {
      const h = this.held[dir];
      h.t += dt;
      while (h.t >= 0) {
        h.t -= HELD_RATE;
        this.applyDir(dir);
      }
    }
  }

  /* ---------------- игровой цикл ---------------- */
  update(dt) {
    this.updateHeld(dt);
    this.updateFalling(dt);

    if (this.piece && this.state === 'falling') {
      this.sparkleAcc += dt;
      const magicElem = this.piece.elems.find(e => e.color === -1);
      if (magicElem && this.sparkleAcc > 0.07) {
        this.sparkleAcc = 0;
        this.randColor.setHSL(Math.random(), 0.8, 0.7);
        this.view.burstAtMesh(magicElem.mesh, this.randColor, 2, 0.35);
      }
    }
    this.view.update(dt, this.piece);
  }

  updateAmbient(dt) {
    this.view.update(dt, this.piece);
  }

  fallSpeed() {
    const base = SPEED_BASE[this.speedIdx] ?? SPEED_BASE[1];
    return Math.min(10, base * (1 + (this.level - 1) * 0.3));
  }

  updateFalling(dt) {
    if (this.state !== 'falling' || !this.piece) return;
    const b = this.board, p = this.piece;
    const speed = this.fallSpeed() * (this.heldSoft ? 8 : 1);
    const target = p.row - 1;
    if (b.canOccupy(p.x, p.z, target)) {
      p.y -= speed * dt;
      if (p.y <= target) {
        p.y = target;
        p.row = target;
        this.syncGhost();
      }
      p.group.position.y = b.wy(p.y);
    } else {
      p.y = p.row;
      p.group.position.y = b.wy(p.row);
      this.lockPiece();
    }
  }

  /* ---------------- фигура ---------------- */
  syncGhost() {
    const show = this.piece && (this.state === 'falling' || this.state === 'dropping');
    this.view.updateGhost(show ? this.piece : null);
  }

  spawnNext() {
    const data = this.previewData;
    this.previewData = randomPiece(this.pieceConfig);
    this.view.rebuildPreview(this.previewData);

    const b = this.board;
    const x = (b.width / 2) | 0;
    const z = (b.depth / 2) | 0;
    const group = new THREE.Group();
    const elems = data.map((e, i) => {
      const mesh = jewels.getMesh(e.color, e.shape);
      mesh.position.set(0, i, 0);
      mesh.scale.setScalar(0.01);
      group.add(mesh);
      tween({
        owner: mesh,
        dur: 0.22,
        ease: easeOutBack,
        up: k => mesh.scale.setScalar(0.01 + 0.99 * k)
      });
      return { ...e, mesh };
    });
    group.position.set(b.wx(x), b.wy(b.height - 1), b.wz(z));
    this.view.root.add(group);
    this.piece = { x, z, row: b.height - 1, y: b.height - 1, elems, group };

    if (!b.canOccupy(x, z, b.height - 1)) {
      this.state = 'over';
      this.gameOver();
      return;
    }
    this.state = 'falling';
    this.syncGhost();
  }

  tryMove(dx, dz) {
    if (!this.piece || this.state !== 'falling') return;
    const b = this.board, p = this.piece;
    if (dz !== 0 && b.depth === 1) return;
    const nx = p.x + dx, nz = p.z + dz;
    if (!b.canOccupy(nx, nz, p.row)) {
      sfx.blocked();
      return;
    }
    p.x = nx;
    p.z = nz;
    const grp = p.group;
    const gx = grp.position.x, gz = grp.position.z;
    const tx = b.wx(nx), tz = b.wz(nz);
    tween({
      owner: grp,
      dur: 0.07,
      ease: easeOutQuad,
      up: k => {
        grp.position.x = gx + (tx - gx) * k;
        grp.position.z = gz + (tz - gz) * k;
      }
    });
    this.syncGhost();
    sfx.move();
  }

  rotate() {
    if (!this.piece || this.state !== 'falling') return;
    const p = this.piece;
    p.elems.unshift(p.elems.pop());
    p.elems.forEach((e, i) => {
      const from = e.mesh.position.y, to = i;
      tween({
        owner: e.mesh,
        dur: 0.12,
        ease: easeOutQuad,
        up: k => { e.mesh.position.y = from + (to - from) * k; }
      });
    });
    this.syncGhost();
    sfx.rotate();
  }

  async hardDrop() {
    if (!this.piece || this.state !== 'falling') return;
    const s = this.gen, b = this.board, p = this.piece;
    const r = b.landingRow(p.x, p.z, p.row);
    const dist = p.row - r;
    p.row = r;
    p.y = r;
    this.state = 'dropping';
    this.syncGhost();
    sfx.hardDrop();
    this.onKick(0.9);

    const grp = p.group;
    const from = grp.position.y, to = b.wy(r);
    await tween({
      owner: grp,
      dur: 0.3 + 0.01 * dist,
      ease: easeInQuad,
      up: k => { grp.position.y = from + (to - from) * k; }
    });
    if (s !== this.gen) return;
    this.lockPiece();
  }

  async lockPiece() {
    const s = this.gen, b = this.board, v = this.view;
    this.state = 'resolving';
    v.updateGhost(null);
    sfx.drop(this.piece && this.piece.row === 0);
    v.markerPulse = 1;

    const p = this.piece;
    killTweens(p.group);
    this.piece = null;

    let overflow = false;
    let magic = null;
    let magicY = 0;
    p.elems.forEach((e, i) => {
      const y = p.row + i;
      v.jewelsGroup.add(e.mesh);
      e.mesh.position.set(b.wx(p.x), b.wy(Math.min(y, b.height - 1)), b.wz(p.z));
      jewels.pulse(e.mesh);
      if (y >= b.height) {
        overflow = true;
        jewels.putMesh(e.mesh);
        return;
      }
      if (e.color === -1) {
        magic = e;
        magicY = y;
        return;
      }
      b.grid[b.idx(p.x, y, p.z)] = { color: e.color, shape: e.shape, mesh: e.mesh };
      e.mesh.userData.settled = true;
    });
    p.group.removeFromParent();

    if (overflow) {
      this.state = 'over';
      this.gameOver();
      return;
    }

    const baseColor = p.elems[0].color;
    v.burstAt(
      b.wx(p.x), 0.25, b.wz(p.z),
      baseColor >= 0 ? this.colors[baseColor] : this.white,
      10, 0.45
    );

    let chain = 0;
    if (magic) {
      const below = b.cellAt(p.x, magicY - 1, p.z);
      const targets = [];
      if (below) {
        for (let i = 0; i < b.grid.length; i++) {
          if (b.grid[i] && b.grid[i].color === below.color) targets.push(i);
        }
      }
      v.burstAtMesh(magic.mesh, this.white, 34, 1.3);
      jewels.putMesh(magic.mesh);
      if (targets.length) {
        chain = 1;
        const gained = targets.length * 15 * (1 + Math.floor((this.level - 1) * 0.25));
        this.addScore(gained);
        this.cleared += targets.length;
        this.checkLevel();
        sfx.clear();
        const info = await this.animateClears(targets);
        if (s !== this.gen) return;
        if (info && info.cnt) this.popupAtLocal(info.center, '+' + gained, true);
        await this.collapse();
        if (s !== this.gen) return;
      }
    }

    while (true) {
      const matches = b.findMatches();
      if (!matches.length) break;
      chain++;
      const gained = Math.round(matches.length * 10 * chain * (1 + (this.level - 1) * 0.25));
      this.addScore(gained);
      this.cleared += matches.length;
      this.checkLevel();
      if (chain >= 2) {
        this.effects.chain(this.index, 'ЦЕПЬ ×' + chain + '!');
        this.onKick(Math.min(1.6, 0.5 * chain));
      }
      sfx.clear();
      const info = await this.animateClears(matches);
      if (s !== this.gen) return;
      if (info && info.cnt) this.popupAtLocal(info.center, '+' + gained, chain >= 2);
      await this.collapse();
      if (s !== this.gen) return;
      await wait(0.06);
      if (s !== this.gen) return;
    }
    this.spawnNext();
  }

  async animateClears(indices) {
    const s = this.gen, v = this.view;
    const cells = this.board.takeCells(indices);
    const jobs = [];
    const meshes = [];
    let cx = 0, cy = 0, cz = 0;

    for (const cell of cells) {
      const m = cell.mesh;
      meshes.push(m);
      const color = cell.color >= 0 ? this.colors[cell.color] : this.white;
      v.burstAtMesh(m, color, 26, 1);
      cx += m.position.x;
      cy += m.position.y;
      cz += m.position.z;
      jobs.push((async () => {
        await tween({
          owner: m,
          dur: 0.1,
          ease: easeOutQuad,
          up: k => {
            m.scale.setScalar(1 + 0.35 * k);
            if (m.material.uniforms) m.material.uniforms.uBoost.value = k;
            else m.material.emissiveIntensity = 0.22 + 3.2 * k;
          }
        });
        if (s !== this.gen) return;
        await tween({
          owner: m,
          dur: 0.2,
          ease: easeInQuad,
          up: k => m.scale.setScalar(Math.max(0.001, 1.35 * (1 - k)))
        });
      })());
    }

    await Promise.all(jobs);
    if (s !== this.gen) return null;
    meshes.forEach(m => jewels.putMesh(m));

    const cnt = cells.length;
    return cnt
      ? { cnt, center: new THREE.Vector3(cx / cnt, cy / cnt, cz / cnt) }
      : { cnt: 0, center: new THREE.Vector3(0, this.board.height / 2, 0) };
  }

  async collapse() {
    const s = this.gen, b = this.board;
    const moves = b.collapse();
    const jobs = [];
    for (const { cell, fromY, toY } of moves) {
      const m = cell.mesh;
      const from = m.position.y;
      const to = b.wy(toY);
      const dist = fromY - toY;
      jewels.reigniteSpin(m, 0.7);
      jobs.push(
        tween({
          owner: m,
          dur: 0.1 + 0.055 * dist,
          ease: easeInQuad,
          up: k => { m.position.y = from + (to - from) * k; }
        }).then(() => {
          if (s === this.gen) {
            m.userData.settled = true;
            jewels.pulse(m);
          }
        })
      );
    }
    await Promise.all(jobs);
  }

  addScore(n) {
    this.score += n;
    if (this.score > this.best) {
      this.best = this.score;
      writeNumber(this.bestKey, this.best);
    }
  }

  checkLevel() {
    const next = 1 + Math.floor(this.cleared / LEVEL_CLEAR_STEP);
    if (next > this.level) {
      this.level = next;
      sfx.level();
      this.effects.popupAt(
        this.view.worldOf(0, this.board.height + 0.4, 0),
        'УРОВЕНЬ ' + this.level,
        true,
        { size: '24px' }
      );
    }
  }

  popupAtLocal(localPos, text, gold) {
    this.effects.popupAt(this.view.worldOf(localPos.x, localPos.y, localPos.z), text, gold);
  }

  gameOver() {
    this.state = 'over';
    this.view.updateGhost(null);
    sfx.over();

    const meshes = [];
    for (const cell of this.board.grid) if (cell) meshes.push(cell.mesh);
    if (this.piece) {
      this.piece.elems.forEach(e => {
        meshes.push(e.mesh);
        e.mesh.userData.settled = true;
      });
    }

    for (const m of meshes) {
      if (m.material.uniforms) {
        tween({ owner: m, dur: 0.9, up: k => { m.material.uniforms.uGray.value = k; } });
      } else {
        const from = m.material.color.clone();
        const to = new THREE.Color(0x59636b);
        const cFrom = m.material.emissive.clone();
        const cTo = new THREE.Color(0x1c2228);
        tween({
          owner: m,
          dur: 0.9,
          up: k => {
            m.material.color.lerpColors(from, to, k);
            m.material.emissive.lerpColors(cFrom, cTo, k);
          }
        });
      }
    }
    this.onOver(this);
  }

  /* Победитель замирает: без серого цвета и без новых фигур */
  freeze() {
    this.gen++;
    this.state = 'over';
    this.clearHeld();
    this.view.updateGhost(null);
  }

  /* Возврат всех мешей в общий пул перед пересозданием арены */
  releaseAll() {
    this.gen++;
    if (this.piece) {
      this.piece.group.removeFromParent();
      for (const e of this.piece.elems) jewels.putMesh(e.mesh);
      this.piece = null;
    }
    for (const m of [...this.view.jewelsGroup.children]) jewels.putMesh(m);
    for (const m of [...this.view.previewGroup.children]) jewels.putMesh(m);
    this.view.ghostGroup.clear();
    this.view.marker.visible = false;
    this.board.clear();
    this.state = 'boot';
  }
}
