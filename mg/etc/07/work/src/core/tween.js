export const easeLinear = k => k;
export const easeOutQuad = k => 1 - (1 - k) * (1 - k);
export const easeInQuad = k => k * k;
export const easeOutBack = k => {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
};

export class TweenManager {
  constructor() {
    this.tweens = [];
  }

  add({ owner, dur, ease, up }) {
    if (owner !== undefined) this.kill(owner);
    return new Promise(resolve => {
      this.tweens.push({ owner, dur, ease: ease || easeLinear, up, t: 0, resolve });
    });
  }

  kill(owner) {
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      if (this.tweens[i].owner !== owner) continue;
      const t = this.tweens.splice(i, 1)[0];
      t.resolve();
    }
  }

  wait(seconds) {
    return this.add({ dur: seconds, up: () => {} });
  }

  update(dt) {
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const t = this.tweens[i];
      t.t += dt;
      const k = Math.min(t.t / t.dur, 1);
      t.up(t.ease(k));
      if (k >= 1) {
        this.tweens.splice(i, 1);
        t.resolve();
      }
    }
  }

  clear() {
    for (const t of this.tweens.splice(0)) t.resolve();
  }
}

export const tweens = new TweenManager();
export const tween = options => tweens.add(options);
export const killTweens = owner => tweens.kill(owner);
export const wait = seconds => tweens.wait(seconds);

export function pulseMesh(mesh, dur = 0.18) {
  tween({
    owner: mesh,
    dur,
    up: k => {
      const s = Math.sin(k * Math.PI);
      mesh.scale.set(1 + 0.12 * s, 1 - 0.18 * s, 1 + 0.12 * s);
    }
  });
}
