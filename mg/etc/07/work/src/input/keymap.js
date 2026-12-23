export const GLOBAL_KEYS = { KeyP: 'pause', KeyR: 'restart', KeyM: 'mute' };

/*
 * Раскладка строится под режим и активную глубину корзины.
 * Действия: left, right, depthF, depthB, rotate, soft, hard.
 * При глубине 1 клавиши W/S (P1) и ↑/↓ (P2) освобождаются под вращение и ускорение.
 */
export function buildKeymap(mode, depth) {
  const map = new Map();
  const add = (codes, player, action) => {
    for (const code of codes) map.set(code, { player, action });
  };
  const deep = depth > 1;

  if (mode === 'single') {
    add(['ArrowLeft', 'KeyA'], 0, 'left');
    add(['ArrowRight', 'KeyD'], 0, 'right');
    add(['KeyW'], 0, 'depthF');
    add(['Space'], 0, 'depthB');
    add(['ArrowUp', 'KeyQ', 'KeyE', 'KeyX', 'KeyZ'], 0, 'rotate');
    add(['ArrowDown'], 0, 'soft');
    add(['KeyS'], 0, 'hard');
    return map;
  }

  // Игрок 1 — WASD (+ Q/E, Shift, Space)
  add(['KeyA'], 0, 'left');
  add(['KeyD'], 0, 'right');
  add(['KeyQ', 'KeyE'], 0, 'rotate');
  add(['KeyS'], 0, 'hard');
  if (deep) {
    add(['KeyW'], 0, 'depthF');
    add(['Space'], 0, 'depthB');
    add(['ShiftLeft'], 0, 'soft');
  } else {
    add(['KeyW'], 0, 'rotate');
    add(['Space', 'ShiftLeft'], 0, 'soft');
  }

  // Игрок 2 — стрелки (+ RightShift, RightCtrl, Enter)
  add(['ArrowLeft'], 1, 'left');
  add(['ArrowRight'], 1, 'right');
  add(['ShiftRight'], 1, 'rotate');
  add(['ArrowDown'], 1, 'hard');
  if (deep) {
    add(['ArrowUp'], 1, 'depthF');
    add(['Enter', 'NumpadEnter', 'Numpad0'], 1, 'depthB');
    add(['ControlRight'], 1, 'soft');
  } else {
    add(['ArrowUp'], 1, 'rotate');
    add(['Enter', 'NumpadEnter', 'Numpad0', 'ControlRight'], 1, 'soft');
  }
  return map;
}

export function controlHintHtml(mode, depth) {
  const tail = ' · <b>P</b> пауза · <b>R</b> заново · <b>M</b> звук · 🖱 камера';
  if (mode === 'single') {
    return `<b>A D</b> / <b>← →</b> движение · <b>W Space</b> глубина · <b>↑ Q E X</b> вращение · ` +
      `<b>↓</b> ускорение · <b>S</b> сброс${tail}`;
  }
  const p1 = depth > 1
    ? `<span class="pl p1">P1</span> <b>A D</b> влево/вправо · <b>W Space</b> глубина · <b>Q E</b> вращение · <b>LShift</b> ускорение · <b>S</b> сброс`
    : `<span class="pl p1">P1</span> <b>A D</b> влево/вправо · <b>W</b> вращение · <b>Space</b> ускорение · <b>S</b> сброс`;
  const p2 = depth > 1
    ? `<span class="pl p2">P2</span> <b>← →</b> влево/вправо · <b>↑ Enter</b> глубина · <b>RShift</b> вращение · <b>RCtrl</b> ускорение · <b>↓</b> сброс`
    : `<span class="pl p2">P2</span> <b>← →</b> влево/вправо · <b>↑</b> вращение · <b>Enter</b> ускорение · <b>↓</b> сброс`;
  return `${p1}<br>${p2}<br><span class="dim">${tail.replace(/^ · /, '')}</span>`;
}
