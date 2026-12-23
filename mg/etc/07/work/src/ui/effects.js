import * as THREE from 'three';

const _proj = new THREE.Vector3();

export class ScreenEffects {
  constructor(camera) {
    this.camera = camera;
    this.popupsRoot = document.getElementById('popups');
    this.chains = [document.getElementById('chain0'), document.getElementById('chain1')];
  }

  reset() {
    this.popupsRoot.innerHTML = '';
    for (const el of this.chains) {
      if (!el) continue;
      el.classList.remove('show');
      el.textContent = '';
    }
  }

  popupAt(worldPos, text, gold = false, { size = null } = {}) {
    _proj.copy(worldPos).project(this.camera);
    const el = document.createElement('div');
    el.className = 'pop' + (gold ? ' gold' : '');
    el.textContent = text;
    el.style.left = ((_proj.x * 0.5 + 0.5) * window.innerWidth) + 'px';
    el.style.top = ((-_proj.y * 0.5 + 0.5) * window.innerHeight) + 'px';
    if (size) el.style.fontSize = size;
    this.popupsRoot.appendChild(el);
    setTimeout(() => el.remove(), 1150);
  }

  chain(playerIndex, text) {
    const el = this.chains[playerIndex] || this.chains[0];
    if (!el) return;
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }
}
