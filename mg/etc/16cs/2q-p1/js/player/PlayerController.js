/* ═══════════════════════════════════════════════════════════════
   ВАШИ НАМЕРЕНИЯ
   Переводит нажатия в действия. Пешком: WASD/ЦЫФВ — шаг, SHIFT —
   бег, мышь — взгляд, колесо — камера, E — действие. В кресле:
   W/S — тяга, A/D — курс, стрелки — тангаж, Q/E — крен, пробел —
   стоп, короткое E — встать. Стрелки пешком тоже поворачивают вас —
   играть можно одной клавиатурой.
   ═══════════════════════════════════════════════════════════════ */
IKAR.PlayerController = class PlayerController {
  constructor(input) { this.input = input; }

  walk(dt, game) {
    const i = this.input, p = game.player, v = i.virtual;
    let fx = (i.isDown('KeyD') ? 1 : 0) - (i.isDown('KeyA') ? 1 : 0) + v.mx;
    let fy = (i.isDown('KeyW') ? 1 : 0) - (i.isDown('KeyS') ? 1 : 0) - v.my;
    if (i.isDown('ArrowLeft')) p.angle -= 2.4 * dt;
    if (i.isDown('ArrowRight')) p.angle += 2.4 * dt;
    if (i.isDown('ArrowUp')) p.lookPitch = Math.min(1, p.lookPitch + 1.4 * dt);
    if (i.isDown('ArrowDown')) p.lookPitch = Math.max(-1, p.lookPitch - 1.4 * dt);

    const look = i.consumeLook();
    p.angle += (look.dx + v.lx) * 0.0026;
    p.lookPitch = Math.max(-1, Math.min(1, p.lookPitch - (look.dy + v.ly) * 0.0022));
    v.lx = v.ly = 0;

    const wheel = i.consumeWheel();
    if (wheel) p.fov = Math.max(50, Math.min(88, p.fov * Math.PI / 180 + wheel * 4)) && (p.fov = Math.max(50, Math.min(88, p.fov * 180 / Math.PI + wheel * 4)) * Math.PI / 180);

    p.move(dt, game.ship, Math.max(-1, Math.min(1, fx)), Math.max(-1, Math.min(1, fy)),
      i.isDown('ShiftLeft') || i.isDown('ShiftRight') || v.sprint, game.audio);

    if (i.wasPressed('KeyE')) game.interactNearest();
  }

  flight(dt, game) {
    const i = this.input, f = game.systems.flight, v = i.virtual;
    const look = i.consumeLook();
    const intent = {
      thrust: (i.isDown('KeyW') ? 1 : 0) - (i.isDown('KeyS') ? 1 : 0) + v.thrust,
      yaw: (i.isDown('KeyD') ? 1 : 0) - (i.isDown('KeyA') ? 1 : 0) + v.mx + look.dx * 0.06,
      pitch: (i.isDown('ArrowUp') ? 1 : 0) - (i.isDown('ArrowDown') ? 1 : 0) - v.my - look.dy * 0.05,
      roll: (i.isDown('KeyE') ? 1 : 0) - (i.isDown('KeyQ') ? 1 : 0),
      brake: i.isDown('Space') || v.brake,
    };
    v.lx = v.ly = 0;
    const wheel = i.consumeWheel();
    if (wheel) game.renderer.zoom = Math.max(0.7, Math.min(1.6, game.renderer.zoom - wheel * 0.08));

    f.update(dt, game, intent);

    // короткое E — встать; долгое E — крен (удержание)
    const held = i.consumeRelease('KeyE');
    if (held !== null && held < 0.28 && game.state === 'flight') game.stand();
  }
};