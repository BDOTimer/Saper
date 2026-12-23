let actx = null;
let master = null;
let enabled = true;

function snd(name) {
  if (!enabled) return;
  const kit = window.SNDS;
  const player = kit && kit[name];
  if (player) player.play();
}

export function initAudio() {
  if (actx) {
    if (actx.state === 'suspended') actx.resume();
    return;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    actx = new Ctx();
    master = actx.createGain();
    master.gain.value = enabled ? 0.35 : 0;
    master.connect(actx.destination);
  } catch {
    actx = null;
  }
}

export function setAudioEnabled(value) {
  enabled = !!value;
  if (master) master.gain.value = enabled ? 0.35 : 0;
  if (window.SND_KIT) window.SND_KIT.setMuted(!enabled);
}

export function isAudioEnabled() {
  return enabled;
}

function beep(freq, dur = 0.08, type = 'sine', vol = 0.5, slide = 0, delay = 0) {
  if (!actx || !enabled) return;
  const t = actx.currentTime + delay;
  const osc = actx.createOscillator();
  const gain = actx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(freq * Math.pow(2, slide / 12), t + dur);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

export const sfx = {
  move: () => snd('move'),
  blocked: () => snd('kikside'),
  softStart: () => snd('scratch'),
  drop: bottom => snd(bottom ? 'drop2' : 'drop1'),
  rotate: () => beep(330, 0.06, 'triangle', 0.22, 3),
  hardDrop: () => {
    beep(95, 0.1, 'sine', 0.5, -8);
    snd('space');
  },
  clear: () => snd('clear'),
  level: () => {
    beep(520, 0.1, 'triangle', 0.3);
    beep(780, 0.14, 'triangle', 0.3, 0, 0.1);
  },
  over: () => {
    [400, 300, 220, 150].forEach((f, i) => beep(f, 0.2, 'sawtooth', 0.2, 0, i * 0.16));
  },
  click: () => snd('click')
};
