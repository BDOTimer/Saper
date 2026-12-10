/* ═══════════════════════════════════════════════════════════════
   ТЕЛЕМЕТРИЯ
   Верхняя строка — пульс корабля (отсек, реактор, питание, O2,
   корпус, время смены). Статус — ваше тело. Пульт пилота — цифры
   полёта: скорость, тяга, курс, топливо, температура, щиты и
   расстояние до планеты (появляется, когда вы изучили карту или сели).
   ═══════════════════════════════════════════════════════════════ */
IKAR.TopBar = class TopBar extends IKAR.HUDPanel {
  constructor(game) {
    super('topbar'); this.game = game;
    document.getElementById('sound-toggle').addEventListener('click', () => game.toggleSound());
    document.getElementById('pause-toggle').addEventListener('click', () => game.togglePause());
    game.bus.on('sound', on => this.text('sound-toggle', on ? '▮)) ЗВУК ВКЛ' : '▮)) ЗВУК ВЫКЛ'));
  }
  update(dt, game) {
    const s = game.systems;
    this.text('chip-room', game.state === 'flight' ? 'КОКПИТ · ПОЛЁТ' : game.ship.map.roomAt(game.player.x, game.player.y));
    this.text('chip-reactor', s.reactor.status);
    this.text('chip-power', Math.round(s.reactor.power) + ' %');
    this.text('chip-o2', Math.round(s.life.o2) + ' %');
    this.text('chip-hull', Math.round(s.hull.hull) + ' %');
    const t = Math.floor(game.mission.time);
    this.text('mission-clock', `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
    document.getElementById('chip-o2').parentElement.classList.toggle('alert', s.life.o2 < 25);
    document.getElementById('chip-hull').parentElement.classList.toggle('alert', s.hull.hull < 30);
  }
};

IKAR.StatusPanel = class StatusPanel extends IKAR.HUDPanel {
  constructor() { super('status-panel'); }
  update(dt, game) {
    const p = game.player;
    this.text('hp-val', Math.round(p.health) + '%');
    this.text('sp-val', Math.round(p.strength) + '%');
    document.getElementById('hp-bar').style.width = p.health + '%';
    document.getElementById('sp-bar').style.width = p.strength + '%';
    this.text('suit-word', p.suit ? 'НАДЕТ' : 'СНЯТ');
    document.getElementById('suit-word').className = p.suit ? 'ok' : 'warn';
    const word = document.getElementById('state-word');
    if (p.irradiated) { this.text(word, 'РАДИАЦИЯ'); word.className = 'danger'; }
    else if (p.health < 35) { this.text(word, 'КРИТИЧНО'); word.className = 'danger'; }
    else if (p.health < 70) { this.text(word, 'ПОТРЕПАН'); word.className = 'warn'; }
    else { this.text(word, 'НОМИНАЛ'); word.className = 'ok'; }
  }
};

IKAR.PilotPanel = class PilotPanel extends IKAR.HUDPanel {
  constructor() { super('pilot-panel'); }
  update(dt, game) {
    const f = game.systems.flight;
    this.text('pv-speed', String(Math.round(f.speed)));
    this.text('pv-thrust', Math.round(f.thrust) + '%');
    this.text('pv-heading', String(Math.round(f.heading) % 360).padStart(3, '0') + '°');
    this.text('pv-pitch', (f.pitch >= 0 ? '+' : '') + Math.round(f.pitch) + '°');
    this.text('pv-fuel', Math.round(f.fuel) + ' %');
    this.text('pv-temp', Math.round(f.temp) + ' °C');
    this.text('pv-shields', Math.round(f.shields) + ' %');
    this.text('pv-dist', (game.flags.navKnown || f.seated) ? Math.round(f.distance) + ' м' : '—');
    const temp = document.getElementById('pv-temp');
    temp.className = f.temp >= 110 ? 'hot' : (f.temp >= 90 ? 'warm' : '');
    document.getElementById('pv-fuel').className = f.fuel < 25 ? 'low' : '';
    document.getElementById('pv-shields').className = f.shields < 25 ? 'low' : '';
    const lock = document.getElementById('pilot-lock');
    if (game.flags.codeSolved) { this.text(lock, 'ДОСТУП ОТКРЫТ'); lock.classList.add('open'); }
    else { this.text(lock, 'ЗАМОК КАЛИБРОВКИ'); lock.classList.remove('open'); }
  }
};