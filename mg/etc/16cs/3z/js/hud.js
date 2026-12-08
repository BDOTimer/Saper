/**
 * HUD — DOM-оверлей: экран загрузки, координаты, подсказки, прицел, кинематографичные титры.
 */

const MODULE_NAMES = ["СТЫКОВОЧНЫЙ ОТСЕК", "РЕАКТОРНЫЙ ЗАЛ", "КОМАНДНЫЙ МОСТ", "АНГАР", "ЖИЛЫЕ СЕКЦИИ", "ТЕХНИЧЕСКИЙ ОТСЕК"];

const TIPS = [
  "SHIFT — ускорение. В беге обзор расширяется.",
  "Техническое кольцо соединяет все модули станции.",
  "В реакторном зале соблюдайте дистанцию до ядра.",
  "O — моделирование фонового затенения (SSAO).",
  "F — глубина резкости камеры скафандра.",
  "Смотровое остекление хаба выходит на планету Гелиос-9b.",
  "В ангаре открыт шлюз — силовое поле удерживает атмосферу."
];

export class HUD {
  constructor() {
    this.el = {};
    ["boot", "barFill", "bootLabel", "bootPct", "bootLog", "bootTip", "bootErr",
      "hudBar", "hudTop", "hudStats", "hudCoords", "hudKeys", "crosshair", "clickHint", "toast",
      "cineTitle", "skipHint", "fade", "debug", "stFps", "stMeshes", "stPhys", "stMode",
      "cX", "cY", "cZ", "cSpd", "cSector"].forEach((id) => {
      this.el[id] = document.getElementById(id);
    });
    // кнопки сворачивания панелей (работают, когда курсор не захвачен)
    if (this.el.hudBar) {
      this.el.hudBar.querySelectorAll(".hud-card").forEach((card) => {
        const btn = card.querySelector(".p-btn");
        if (!btn) return;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const collapsed = card.classList.toggle("collapsed");
          btn.textContent = collapsed ? "+" : "–";
        });
      });
    }
    this._statAcc = 0;
    this._coordAcc = 0;
    this._toastTimer = null;
    this._tipTimer = null;
    this._tipIdx = 0;
    this._bootLogLines = [];
  }

  /* ---------- загрузка ---------- */

  setProgress(frac, label) {
    this.el.barFill.style.width = Math.round(frac * 100) + "%";
    this.el.bootPct.textContent = Math.round(frac * 100) + "%";
    if (label) this.el.bootLabel.textContent = label;
  }

  bootLog(msg) {
    this._bootLogLines.push(msg);
    if (this._bootLogLines.length > 3) this._bootLogLines.shift();
    this.el.bootLog.innerHTML = this._bootLogLines.map((l) => `<div>${l}</div>`).join("");
  }

  bootError(msg) {
    this.el.bootErr.style.display = "block";
    this.el.bootErr.textContent = msg;
    this.el.bootLabel.textContent = "ОШИБКА ИНИЦИАЛИЗАЦИИ";
  }

  startTips() {
    this.el.bootTip.textContent = TIPS[0];
    this._tipTimer = setInterval(() => {
      this._tipIdx = (this._tipIdx + 1) % TIPS.length;
      this.el.bootTip.textContent = TIPS[this._tipIdx];
    }, 4200);
  }

  hideBoot() {
    clearInterval(this._tipTimer);
    this.el.boot.style.opacity = "0";
    setTimeout(() => { this.el.boot.style.display = "none"; }, 950);
  }

  /* ---------- режимы ---------- */

  setMode(mode) {
    this._mode = mode;
    const e = this.el;
    const fpsLike = mode === "fps" || mode === "locked";
    e.hudBar.classList.toggle("hidden", !fpsLike);
    e.crosshair.classList.toggle("hidden", !fpsLike);
    e.clickHint.classList.toggle("hidden", !(mode === "fps"));
    e.skipHint.classList.toggle("hidden", mode !== "cine");
    e.stMode.textContent = mode === "cine" ? "ОБЛЁТ" : mode === "locked" ? "1-Е ЛИЦО" : "ОЖИДАНИЕ КУРСОРА";
  }

  cineTitle(visible) {
    this.el.cineTitle.style.opacity = visible ? "1" : "0";
  }

  /* ---------- статистика ---------- */

  updateStats(engine, meshes, physicsLabel) {
    this.el.stFps.textContent = Math.round(engine.getFps());
    this.el.stMeshes.textContent = meshes;
    if (physicsLabel) this.el.stPhys.textContent = physicsLabel;
  }

  updatePlayer(pos, speedH) {
    this.el.cX.textContent = pos.x.toFixed(1);
    this.el.cY.textContent = pos.y.toFixed(1);
    this.el.cZ.textContent = pos.z.toFixed(1);
    this.el.cSpd.textContent = speedH.toFixed(1);
    this.el.cSector.textContent = sectorName(pos);
  }

  /* ---------- служебное ---------- */

  toast(msg, dur = 3200) {
    const t = this.el.toast;
    t.textContent = msg;
    t.style.opacity = "1";
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { t.style.opacity = "0"; }, dur);
  }

  /** Короткое затухание в чёрный и обратно (стыковка кинематика и FPS) */
  async fadeFlash(holdMs = 350) {
    const f = this.el.fade;
    f.style.transitionDuration = "0.28s";
    f.style.opacity = "1";
    await new Promise((r) => setTimeout(r, holdMs));
    f.style.transitionDuration = "0.7s";
    f.style.opacity = "0";
  }

  showDebugError(msg) {
    this.el.debug.style.display = "block";
    this.el.debug.textContent += msg + "\n";
  }

  /** Кадровые обновления с троттлингом */
  frame(dt, player, engine) {
    if (!player || !player.enabled) return;
    this._coordAcc += dt;
    if (this._coordAcc > 0.1) {
      this._coordAcc = 0;
      this.updatePlayer(player.position, player.speedH);
    }
    this._statAcc += dt;
    if (this._statAcc > 0.4) {
      this._statAcc = 0;
      this.updateStats(engine, engine.scenes[0].meshes.length);
    }
  }
}

/** Определение сектора станции по позиции */
export function sectorName(pos) {
  const r = Math.sqrt(pos.x * pos.x + pos.z * pos.z);
  if (pos.y < -8) return "НИЖНЯЯ ПАЛУБА / ШЛЮЗЫ";
  if (r < 21) return "ЯДРО-ХАБ";
  if (r >= 21 && r < 48) return "РАДИАЛЬНЫЙ КОРИДОР";
  if (r > 84) return "ВНЕШНЕЕ КОЛЬЦО (АВТОНОМНОЕ)";
  const az = Math.atan2(pos.x, pos.z);
  const idx = Math.round(az / (Math.PI / 3));
  const modAz = idx * (Math.PI / 3);
  let d = Math.abs(az - modAz);
  if (d > Math.PI) d = Math.PI * 2 - d;
  const i = ((idx % 6) + 6) % 6;
  if (r >= 48 && r < 84) {
    if (d < 15 * Math.PI / 180) return MODULE_NAMES[i];
    return "ТЕХНИЧЕСКОЕ КОЛЬЦО";
  }
  return "ВНЕШНИЙ СЕКТОР";
}
