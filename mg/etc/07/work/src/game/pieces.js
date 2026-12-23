import { SHAPES } from '../config.js';

export function shapeForColor(color, shapeMode) {
  return shapeMode === 'mix' ? SHAPES[color % SHAPES.length] : shapeMode;
}

export function randomPiece({ count, colors, shape }) {
  const elems = [];
  for (let i = 0; i < count; i++) {
    const color = (Math.random() * colors) | 0;
    elems.push({ color, shape: shapeForColor(color, shape) });
  }
  if (Math.random() < 0.06) {
    const slot = (Math.random() * count) | 0;
    elems[slot] = { color: -1, shape: 'magic' };
  }
  return elems;
}
