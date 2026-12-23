import { controlHintHtml } from '../input/keymap.js';

export function renderHelp(mode, depth) {
  const el = document.getElementById('help');
  if (el) el.innerHTML = controlHintHtml(mode, depth);
}
