import { Engine } from './engine/Engine.js';
import { ParticleSystem } from './engine/particles.js';
import { EventBus } from './core/EventBus.js';
import { tweens } from './core/tween.js';
import { DEFAULT_SETTINGS } from './config.js';
import { MatchController } from './game/MatchController.js';
import { InputRouter } from './input/InputRouter.js';
import { ScreenEffects } from './ui/effects.js';
import { Hud } from './ui/hud.js';
import { Overlays } from './ui/overlays.js';
import { Panel } from './ui/panel.js';
import { WaterPanel } from './ui/waterPanel.js';
import { renderHelp } from './ui/help.js';
import { initAudio, setAudioEnabled } from './audio/audio.js';

const $ = id => document.getElementById(id);

function boot() {
  const settings = { ...DEFAULT_SETTINGS };
  const isCoarse = window.matchMedia('(pointer:coarse)').matches;
  if (isCoarse) settings.quality = 'medium';

  const bus = new EventBus();
  const engine = new Engine($('app'));
  const particles = new ParticleSystem(engine.scene);
  const effects = new ScreenEffects(engine.camera);
  const hud = new Hud();
  const match = new MatchController({ engine, particles, effects, settings, bus });
  const waterPanel = new WaterPanel({ material: engine.water.material, engine, settings });

  let firstFrame = true;
  let prevMode = null;
  let panelAutoHidden = false;

  // Вдвоём арены шире: панель настроек по умолчанию убираем, чтобы не закрывала
  // превью второго игрока. Возвращается сама при переходе в одиночный режим.
  function syncPanelForMode(mode) {
    if (isCoarse) {
      panel.panel.classList.add('hidden');
      prevMode = mode;
      return;
    }
    if (mode === 'duo' && prevMode !== 'duo') {
      panel.panel.classList.add('hidden');
      panelAutoHidden = true;
    } else if (mode !== 'duo' && panelAutoHidden) {
      panel.panel.classList.remove('hidden');
      panelAutoHidden = false;
    }
    prevMode = mode;
  }

  function startMatch(mode) {
    settings.mode = mode;
    tweens.clear();
    initAudio();
    match.start(mode);
  }

  function togglePause() {
    match.togglePause();
  }

  function setPaused(v) {
    match.setPaused(v);
  }

  function toggleMute() {
    settings.sound = !settings.sound;
    setAudioEnabled(settings.sound);
    panel.setSound(settings.sound);
  }

  const router = new InputRouter({
    getSessions: () => match.sessions,
    canControl: () => match.state === 'playing',
    onUserGesture: () => initAudio(),
    onGlobal: action => {
      if (action === 'pause') togglePause();
      else if (action === 'restart') startMatch(match.mode);
      else if (action === 'mute') toggleMute();
    }
  });

  const panel = new Panel({
    settings,
    callbacks: {
      onNewGame: () => startMatch(settings.mode),
      onMode: mode => startMatch(mode),
      onQuality: quality => {
        settings.quality = quality;
        const info = engine.applyQuality(quality);
        for (const s of match.sessions) s.view.setBubblesVisible(info.refraction);
        waterPanel.sync();
      },
      onGhost: v => {
        for (const s of match.sessions) {
          s.view.setGhostEnabled(v);
          s.syncGhost();
        }
      },
      onFish: v => {
        for (const s of match.sessions) s.view.setFishVisible(v);
      },
      onSound: v => {
        settings.sound = v;
        setAudioEnabled(v);
      },
      onPause: togglePause,
      onRestart: () => startMatch(match.mode)
    }
  });
  if (isCoarse) panel.panel.classList.add('hidden');

  const overlays = new Overlays({
    onStartMode: mode => startMatch(mode),
    onResume: () => setPaused(false),
    onAgain: () => startMatch(match.mode),
    onMenu: () => {
      tweens.clear();
      match.enterMenu();
    }
  });

  router.bindTouch($('touch'));
  setAudioEnabled(settings.sound);

  bus.on('match:started', info => {
    router.setMode(info.mode, info.depth);
    hud.configure(info.mode, info.depth);
    renderHelp(info.mode, info.depth);
    panel.setMode(info.mode);
    syncPanelForMode(info.mode);
    panel.setPaused(false);
    $('touch').classList.toggle('depth', info.depth > 1);
    effects.reset();
    overlays.showPause(false);
    overlays.hideOver();
    overlays.showStart(info.asMenu);
    document.body.classList.remove('paused');
  });

  bus.on('match:paused', isPaused => {
    overlays.showPause(isPaused);
    panel.setPaused(isPaused);
    document.body.classList.toggle('paused', isPaused);
  });

  bus.on('match:over', payload => {
    document.body.classList.remove('paused');
    overlays.showOver(payload);
  });

  window.addEventListener('resize', () => engine.resize());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && match.state === 'playing') setPaused(true);
  });

  window.addEventListener('keydown', e => {
    if (e.code !== 'F4' || e.repeat) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    waterPanel.toggle();
  });

  match.enterMenu();

  if (new URLSearchParams(location.search).has('debug')) {
    window.__columns = { match, engine, settings, bus, startMatch, panel, overlays, router, waterPanel };
  }

  let last = performance.now();
  engine.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    engine.tick(dt);

    if (match.state !== 'paused') {
      tweens.update(dt);
      match.update(dt);
    }

    if (match.fovKick > 0.0005) {
      match.fovKick *= Math.exp(-dt * 6);
      const fov = 45 + match.fovKick;
      if (Math.abs(engine.camera.fov - fov) > 1e-4) {
        engine.camera.fov = fov;
        engine.camera.updateProjectionMatrix();
      }
    } else if (match.fovKick !== 0) {
      match.fovKick = 0;
      if (engine.camera.fov !== 45) {
        engine.camera.fov = 45;
        engine.camera.updateProjectionMatrix();
      }
    }

    engine.render();
    hud.update(dt, match.sessions);

    if (firstFrame) {
      firstFrame = false;
      overlays.loadingDone();
    }
  });
}

window.addEventListener('error', e => {
  const loading = $('loading');
  if (loading && !loading.classList.contains('gone')) {
    loading.textContent = 'Ошибка: ' + (e.message || 'не удалось загрузить игру');
  }
});

try {
  boot();
} catch (err) {
  console.error(err);
  const loading = $('loading');
  if (loading) loading.textContent = 'Ошибка инициализации: ' + err.message;
}
