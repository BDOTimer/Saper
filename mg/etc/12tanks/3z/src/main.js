// ===== Точка входа: создание игры =====
import { Game } from './game/Game.js';

window.__KB_BOOT = 'main-started';
const container = document.getElementById('app');
try {
  const game = new Game(container);
  window.__kb = game;               // хук для отладки
  window.__KB_BOOT = 'game-created';
} catch (err) {
  // Показ ошибки, если WebGL недоступен
  document.body.innerHTML = `
    <div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#1a1512;color:#f7ead8;font-family:Arial,sans-serif;text-align:center;padding:20px;">
      <div>
        <h2>Не удалось запустить игру</h2>
        <p style="opacity:.7">Проверьте, что браузер поддерживает WebGL и JavaScript включён.</p>
        <pre style="color:#e2574c;font-size:12px;text-align:left;max-width:600px;white-space:pre-wrap">${err.message}</pre>
      </div>
    </div>`;
  console.error(err);
}
