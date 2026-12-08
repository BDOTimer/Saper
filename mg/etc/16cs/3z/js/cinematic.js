/**
 * CinematicDirector — вступительный облёт станции на ArcRotateCamera.
 * Ключевые кадры интерполируются smoothstep; в конце — бесшовная передача
 * управления FPS-камере в точке спауна.
 */
import { Vector3, ArcRotateCamera } from "@babylonjs/core";
import { moduleCenter, dirOf, D2R } from "./station.js";

export class CinematicDirector {
  constructor(scene, canvas, station) {
    const cam = new ArcRotateCamera("cineCam", 2.2, 1.12, 380, new Vector3(0, -6, 0), scene);
    cam.minZ = 0.3;
    cam.maxZ = 40000;
    cam.fov = 0.9;
    cam.wheelPrecision = 100;
    this.camera = cam;

    const spawn = station.spawnPos;
    const fwd = dirOf(station.spawnYaw);
    const eye = spawn.add(new Vector3(0, 0.7, 0));

    // ключевые кадры: [время, target, alpha, beta, radius]
    // старт с солнечной стороны (аз ~126°) — в кадре освещённый борт и планета
    this.keys = [
      { t: 0, target: new Vector3(0, -6, 0), alpha: 2.2, beta: 1.12, radius: 380 },
      { t: 8, target: new Vector3(0, -10, 0), alpha: 3.3, beta: 1.0, radius: 290 },
      { t: 15, target: new Vector3(0, 4, 0), alpha: 4.2, beta: 0.7, radius: 140 },
      { t: 22, target: moduleCenter(2).add(new Vector3(0, 1.5, 0)), alpha: 2.35, beta: 1.32, radius: 62 },
      { t: 29, target: new Vector3(0, 1.4, 0), alpha: station.spawnYaw + Math.PI, beta: 1.45, radius: 60 },
      { t: 34, target: eye.add(fwd.scale(2)), alpha: station.spawnYaw + Math.PI, beta: Math.PI / 2, radius: 4.5 }
    ];

    // проверить согласованность финальной точки взгляда (debug)
    this.duration = this.keys[this.keys.length - 1].t;
    this.t = 0;
    this.playing = false;
    this.finished = false;
    this.onFinish = null;
  }

  play() { this.playing = true; }

  skip() {
    if (this.finished) return;
    this.t = this.duration;
    this._apply(this.keys[this.keys.length - 2], this.keys[this.keys.length - 1], 1);
    this.finished = true;
    this.playing = false;
    this.onFinish && this.onFinish();
  }

  _smooth(u) { return u * u * (3 - 2 * u); }

  _lerp(a, b, u) { return a + (b - a) * u; }

  _apply(a, b, u) {
    const cam = this.camera;
    const s = this._smooth(u);
    cam.target.copyFrom(a.target).addInPlace(b.target.subtract(a.target).scale(s));
    cam.alpha = this._lerp(a.alpha, b.alpha, s);
    cam.beta = this._lerp(a.beta, b.beta, s);
    cam.radius = this._lerp(a.radius, b.radius, s);
  }

  update(dt) {
    if (!this.playing || this.finished) return;
    this.t = Math.min(this.t + dt, this.duration);
    const k = this.keys;
    for (let i = 0; i < k.length - 1; i++) {
      if (this.t >= k[i].t && this.t <= k[i + 1].t) {
        const u = (this.t - k[i].t) / Math.max(0.001, k[i + 1].t - k[i].t);
        this._apply(k[i], k[i + 1], u);
        break;
      }
    }
    if (this.t >= this.duration) {
      this.finished = true;
      this.playing = false;
      this.onFinish && this.onFinish();
    }
  }

  /** Прогресс облёта 0..1 (для HUD) */
  get progress() { return this.t / this.duration; }
}
