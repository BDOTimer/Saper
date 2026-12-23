import { PLAYER_NAMES } from '../config.js';

const $ = id => document.getElementById(id);

export class Overlays {
  constructor({ onStartMode, onResume, onAgain, onMenu }) {
    this.startOv = $('startOv');
    this.pauseOv = $('pauseOv');
    this.overOv = $('overOv');

    for (const btn of document.querySelectorAll('#startOv [data-mode]')) {
      btn.addEventListener('click', e => {
        e.currentTarget.blur();
        onStartMode(btn.dataset.mode);
      });
    }
    $('bResume').addEventListener('click', e => { e.currentTarget.blur(); onResume(); });
    $('bAgain').addEventListener('click', e => { e.currentTarget.blur(); onAgain(); });
    const toMenu = e => { if (e) e.currentTarget.blur(); onMenu(); };
    $('bPauseMenu').addEventListener('click', toMenu);
    $('bOverMenu').addEventListener('click', toMenu);
  }

  showStart(v) {
    this.startOv.classList.toggle('hidden', !v);
  }

  showPause(v) {
    this.pauseOv.classList.toggle('hidden', !v);
  }

  hideOver() {
    this.overOv.classList.add('hidden');
  }

  showOver(payload) {
    const [s0, s1] = payload.sessions;
    const title = $('oTitle');
    const sub = $('oSub');
    const row0 = $('oRow0'), row1 = $('oRow1');

    if (payload.mode === 'single') {
      title.textContent = 'ИГРА ОКОНЧЕНА';
      title.className = 'lose';
      sub.classList.add('hidden');
      row0.classList.remove('hidden', 'win');
      row1.classList.add('hidden');
      $('oName0').textContent = 'СЧЁТ';
      $('oScore0').textContent = s0.score;
      $('oBest0').textContent = s0.best;
      $('oNew0').classList.toggle('hidden', !(s0.score > s0.startBest && s0.score > 0));
    } else {
      const winner = payload.winner;
      title.textContent = winner === -1 ? 'НИЧЬЯ' : 'ПОБЕДА — ' + PLAYER_NAMES[winner].toUpperCase();
      title.className = winner === -1 ? 'draw' : (winner === 0 ? 'p1' : 'p2');
      sub.classList.remove('hidden');
      sub.textContent = winner === -1
        ? 'Оба аквариума переполнены — счёт равный'
        : 'Аквариум игрока ' + (payload.loser.index + 1) + ' переполнен';
      row0.classList.remove('hidden');
      row1.classList.remove('hidden');
      row0.classList.toggle('win', winner === 0);
      row1.classList.toggle('win', winner === 1);
      $('oName0').textContent = 'ИГРОК 1';
      $('oName1').textContent = 'ИГРОК 2';
      [s0, s1].forEach((s, i) => {
        $('oScore' + i).textContent = s.score;
        $('oBest' + i).textContent = s.best;
        $('oNew' + i).classList.toggle('hidden', !(s.score > s.startBest && s.score > 0));
      });
    }
    this.overOv.classList.remove('hidden');
  }

  loadingDone() {
    $('loading').classList.add('gone');
  }

  loadingError(message) {
    $('loading').textContent = 'Ошибка: ' + message;
  }
}
