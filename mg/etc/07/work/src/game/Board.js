import { CELL } from '../config.js';

export class Board {
  constructor({ width, height, depth, count }) {
    this.width = width;
    this.height = height;
    this.depth = depth;
    this.count = count;
    this.grid = new Array(width * height * depth).fill(null);
    this.dirs = this._buildDirs();
  }

  _buildDirs() {
    const dirs = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dy && !dz) continue;
          if (dx < 0 || (dx === 0 && dy < 0) || (dx === 0 && dy === 0 && dz < 0)) continue;
          if (this.depth === 1 && dz !== 0) continue;
          dirs.push([dx, dy, dz]);
        }
      }
    }
    return dirs;
  }

  idx(x, y, z) {
    return (z * this.width + x) * this.height + y;
  }

  unidx(i) {
    const y = i % this.height;
    const t = (i - y) / this.height;
    const x = t % this.width;
    const z = (t - x) / this.width;
    return { x, y, z };
  }

  cellAt(x, y, z) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height || z < 0 || z >= this.depth) return null;
    return this.grid[this.idx(x, y, z)];
  }

  wx(x) { return (x - (this.width - 1) / 2) * CELL; }
  wz(z) { return (z - (this.depth - 1) / 2) * CELL; }
  wy(y) { return y * CELL + CELL / 2; }

  canOccupy(x, z, row) {
    if (x < 0 || x >= this.width || z < 0 || z >= this.depth || row < 0) return false;
    for (let i = 0; i < this.count; i++) {
      const y = row + i;
      if (y < this.height && this.grid[this.idx(x, y, z)]) return false;
    }
    return true;
  }

  landingRow(x, z, start) {
    let row = start;
    while (this.canOccupy(x, z, row - 1)) row--;
    return row;
  }

  findMatches() {
    const found = new Set();
    const { width: W, height: H, depth: D } = this;
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        for (let y = 0; y < H; y++) {
          const cell = this.cellAt(x, y, z);
          if (!cell) continue;
          for (const d of this.dirs) {
            const prev = this.cellAt(x - d[0], y - d[1], z - d[2]);
            if (prev && prev.color === cell.color) continue;
            let n = 1;
            while (true) {
              const next = this.cellAt(x + d[0] * n, y + d[1] * n, z + d[2] * n);
              if (next && next.color === cell.color) n++; else break;
            }
            if (n >= 3) {
              for (let k = 0; k < n; k++) found.add(this.idx(x + d[0] * k, y + d[1] * k, z + d[2] * k));
            }
          }
        }
      }
    }
    return [...found];
  }

  takeCells(indices) {
    const taken = [];
    for (const i of indices) {
      const cell = this.grid[i];
      if (!cell) continue;
      taken.push(cell);
      this.grid[i] = null;
    }
    return taken;
  }

  collapse() {
    const moves = [];
    for (let z = 0; z < this.depth; z++) {
      for (let x = 0; x < this.width; x++) {
        let ptr = 0;
        for (let y = 0; y < this.height; y++) {
          const i = this.idx(x, y, z);
          const cell = this.grid[i];
          if (!cell) continue;
          if (y !== ptr) {
            this.grid[this.idx(x, ptr, z)] = cell;
            this.grid[i] = null;
            moves.push({ cell, fromY: y, toY: ptr });
          }
          ptr++;
        }
      }
    }
    return moves;
  }

  clear() {
    this.grid.fill(null);
  }
}
