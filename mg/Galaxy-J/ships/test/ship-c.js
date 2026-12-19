/* ship-c.js — SHIP-C "NEURAL CORVETTE" // upgraded visual build
   External API preserved: new ShipC(options) -> makePlayerShip() -> THREE.Group
   userData: engines, muzzles, parts, shipModel, cameraMode, cameraView (+ optional api) */
(function (root) {
"use strict";
const PI = Math.PI;
const TAU = PI * 2;
const C = {
  cyan: 0x35f0ff, magenta: 0xff2e97, amber: 0xffb02e,
  green: 0x6bffb0, red: 0xff3b5c, violet: 0x9d6bff, white: 0xeaffff,
};
const HEX = {
  cyan: "#35f0ff", magenta: "#ff2e97", amber: "#ffb02e",
  green: "#6bffb0", red: "#ff3b5c", violet: "#9d6bff", white: "#eaffff",
};
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
}

/* ============================== texture kit ============================== */
function makeTexture(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  draw(ctx, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
function makeGlowTexture(hex) {
  return makeTexture(128, 128, function (ctx) {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.22, hexA(hex, 0.85));
    g.addColorStop(0.55, hexA(hex, 0.28));
    g.addColorStop(1, hexA(hex, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}
function makeEnvTexture() {
  const faces = [];
  const hues = [
    ["#101638", "#04030c", HEX.cyan], ["#1c0c38", "#05030c", HEX.magenta],
    ["#141a44", "#030208", HEX.violet], ["#060812", "#020106", HEX.cyan],
    ["#180d30", "#04020a", HEX.magenta], ["#0e1830", "#030208", HEX.amber],
  ];
  for (let i = 0; i < 6; i++) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, hues[i][0]); g.addColorStop(1, hues[i][1]);
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.globalAlpha = 0.55; x.fillStyle = hues[i][2]; x.fillRect(0, 60, 128, 3);
    x.globalAlpha = 0.2; x.fillRect(0, 55, 128, 13);
    x.globalAlpha = 0.12; x.fillRect(0, 44, 128, 34);
    x.globalAlpha = 1;
    for (let s = 0; s < 46; s++) {
      x.fillStyle = "rgba(255,255,255," + (Math.random() * 0.7 + 0.15).toFixed(2) + ")";
      x.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
    }
    faces.push(c);
  }
  const t = new THREE.CubeTexture(faces);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}
function glowText(ctx, txt, x, y, color, blur) {
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = blur == null ? 8 : blur;
  ctx.fillStyle = color;
  ctx.fillText(txt, x, y);
  ctx.restore();
}
function paintFrame(ctx, w, h, title, accent, sub) {
  const color = accent || HEX.cyan;
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, "#150b28");
  gradient.addColorStop(0.55, "#080514");
  gradient.addColorStop(1, "#030209");
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(53,240,255,0.05)"; ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 24) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 24) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke(); }
  ctx.fillStyle = "rgba(255,46,151,0.10)"; ctx.fillRect(0, 0, w, 30);
  ctx.fillStyle = color; ctx.fillRect(0, 29, w, 2);
  ctx.fillStyle = "rgba(255,46,151,0.7)"; ctx.fillRect(w - 140, 29, 140, 2);
  ctx.font = "bold 15px Consolas, monospace";
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  glowText(ctx, title, 14, 15, color, 7);
  if (sub) {
    ctx.fillStyle = "rgba(214,240,255,0.66)";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.textAlign = "right";
    ctx.fillText(sub, w - 14, 15);
  }
  ctx.strokeStyle = hexA(color, 0.5); ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);
  ctx.strokeStyle = "rgba(255,46,151,0.28)"; ctx.lineWidth = 1;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  const tick = 14;
  [[8, 8, 1, 1], [w - 8, 8, -1, 1], [8, h - 8, 1, -1], [w - 8, h - 8, -1, -1]].forEach(function (k) {
    ctx.beginPath();
    ctx.moveTo(k[0] + k[2] * tick, k[1]); ctx.lineTo(k[0], k[1]); ctx.lineTo(k[0], k[1] + k[3] * tick);
    ctx.stroke();
  });
}
function paintBar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = "rgba(53,240,255,0.09)"; ctx.fillRect(x, y, w, h);
  const f = Math.max(0, Math.min(1, frac));
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, color); g.addColorStop(1, hexA(color, 0.55));
  ctx.fillStyle = g; ctx.fillRect(x, y, w * f, h);
  ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.fillRect(x, y, w * f, 1);
  ctx.strokeStyle = "rgba(190,240,255,0.4)"; ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  if (label) {
    ctx.fillStyle = "#d8f8ff";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "bottom";
    ctx.fillText(label, x, y - 3);
  }
}
function paintSegBar(ctx, x, y, w, h, frac, color, segs) {
  segs = segs || 24;
  const gap = 2, sw = (w - (segs - 1) * gap) / segs;
  const lit = Math.round(Math.max(0, Math.min(1, frac)) * segs);
  for (let i = 0; i < segs; i++) {
    ctx.fillStyle = i < lit ? color : "rgba(53,240,255,0.08)";
    ctx.fillRect(x + i * (sw + gap), y, sw, h);
    if (i < lit) { ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.fillRect(x + i * (sw + gap), y, sw, 1); }
  }
  ctx.strokeStyle = "rgba(190,240,255,0.3)"; ctx.lineWidth = 1;
  ctx.strokeRect(x - 2.5, y - 2.5, w + 5, h + 5);
}
function paintWave(ctx, x, y, w, h, color, seed) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = "rgba(5,3,12,0.6)"; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(53,240,255,0.12)"; ctx.lineWidth = 1;
  for (let gy = y + 8; gy < y + h; gy += 10) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke(); }
  const mid = y + h * 0.5;
  ctx.beginPath();
  for (let i = 0; i <= 140; i++) {
    const v = Math.sin(i * 0.33 + seed) * 0.34 + Math.sin(i * 0.11 + seed * 2.1) * 0.44 + Math.sin(i * 0.83 + seed * 0.7) * 0.16;
    const px = x + (i / 140) * w, py = mid + v * h * 0.42;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  ctx.shadowColor = color; ctx.shadowBlur = 8;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath();
  const fg = ctx.createLinearGradient(0, y, 0, y + h);
  fg.addColorStop(0, hexA(color, 0.22)); fg.addColorStop(1, hexA(color, 0));
  ctx.fillStyle = fg; ctx.fill();
  ctx.restore();
  ctx.strokeStyle = hexA(color, 0.4); ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function paintTape(ctx, x, y, w, h, value, color, step) {
  ctx.fillStyle = "rgba(4,3,10,0.72)"; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = hexA(color, 0.5); ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.font = "bold 9px Consolas, monospace"; ctx.textBaseline = "middle";
  const mid = y + h / 2;
  for (let i = -4; i <= 4; i++) {
    const yy = mid + i * (h / 9);
    const long = i % 2 === 0;
    ctx.strokeStyle = "rgba(214,240,255,0.55)";
    ctx.beginPath(); ctx.moveTo(x + w - (long ? 12 : 7), yy); ctx.lineTo(x + w - 2, yy); ctx.stroke();
    if (long) {
      ctx.fillStyle = "rgba(214,240,255,0.6)"; ctx.textAlign = "left";
      ctx.fillText(String(Math.max(0, value - i * step)).padStart(3, "0"), x + 4, yy);
    }
  }
  ctx.fillStyle = "#05030c"; ctx.fillRect(x - 2, mid - 10, w + 4, 20);
  ctx.strokeStyle = color; ctx.strokeRect(x - 2.5, mid - 10.5, w + 5, 21);
  ctx.fillStyle = color; ctx.font = "bold 13px Consolas, monospace"; ctx.textAlign = "center";
  glowText(ctx, String(value).padStart(3, "0"), x + w / 2, mid, color, 6);
}

/* ------------------------------- screens -------------------------------- */
function paintFlight(ctx, w, h) {
  paintFrame(ctx, w, h, "SHIP-C // NEURAL FLIGHT", HEX.cyan, "CYBERPUNK DEEP SPACE");
  ctx.textAlign = "right"; ctx.textBaseline = "middle";
  ctx.font = "bold 13px Consolas, monospace";
  glowText(ctx, "LINK 100%", w - 16, 15, HEX.magenta, 8);
  const gauges = [["THR", 0.82, HEX.cyan, "82"], ["SHD", 0.94, HEX.green, "94"], ["FUEL", 0.61, HEX.amber, "61"]];
  for (let i = 0; i < 3; i++) {
    const gx = 26 + i * 54;
    ctx.fillStyle = "#d8f8ff"; ctx.font = "bold 11px Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "bottom";
    ctx.fillText(gauges[i][0], gx + 13, 62);
    paintBar(ctx, gx, 70, 26, 224, gauges[i][1], gauges[i][2]);
    ctx.strokeStyle = "rgba(214,240,255,0.35)"; ctx.lineWidth = 1;
    for (let t = 0; t <= 10; t++) {
      const yy = 70 + t * 22.4;
      ctx.beginPath(); ctx.moveTo(gx + 28, yy); ctx.lineTo(gx + 33, yy); ctx.stroke();
    }
    ctx.textBaseline = "top"; ctx.textAlign = "center"; ctx.font = "bold 14px Consolas, monospace";
    glowText(ctx, gauges[i][3], gx + 13, 302, gauges[i][2], 6);
  }
  const hx = 196, hy = 58, hw = 402, hh = 252;
  ctx.save();
  roundRect(ctx, hx, hy, hw, hh, 10); ctx.clip();
  const horizon = hy + hh * 0.55;
  const sky = ctx.createLinearGradient(0, hy, 0, horizon);
  sky.addColorStop(0, "#31165c"); sky.addColorStop(1, "#101f42");
  ctx.fillStyle = sky; ctx.fillRect(hx, hy, hw, horizon - hy);
  const gnd = ctx.createLinearGradient(0, horizon, 0, hy + hh);
  gnd.addColorStop(0, "#160a26"); gnd.addColorStop(1, "#05030c");
  ctx.fillStyle = gnd; ctx.fillRect(hx, horizon, hw, hy + hh - horizon);
  for (let s = 0; s < 40; s++) {
    ctx.fillStyle = "rgba(255,255,255," + (Math.random() * 0.6 + 0.2).toFixed(2) + ")";
    ctx.fillRect(hx + Math.random() * hw, hy + Math.random() * (horizon - hy - 10), 1.4, 1.4);
  }
  ctx.strokeStyle = hexA(HEX.cyan, 0.9); ctx.lineWidth = 2;
  ctx.shadowColor = HEX.cyan; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.moveTo(hx + 14, horizon); ctx.lineTo(hx + hw - 14, horizon); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.font = "bold 9px Consolas, monospace"; ctx.textBaseline = "middle";
  for (let i = -3; i <= 3; i++) {
    if (!i) continue;
    const yy = horizon + i * 26, ww = 92 - Math.abs(i) * 16;
    ctx.strokeStyle = "rgba(214,240,255,0.6)"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(hx + hw / 2 - ww, yy); ctx.lineTo(hx + hw / 2 + ww, yy); ctx.stroke();
    ctx.fillStyle = "rgba(214,240,255,0.6)"; ctx.textAlign = "right";
    ctx.fillText(String(Math.abs(i) * 5), hx + hw / 2 - ww - 6, yy);
    ctx.textAlign = "left";
    ctx.fillText(String(Math.abs(i) * 5), hx + hw / 2 + ww + 6, yy);
  }
  ctx.strokeStyle = hexA(HEX.magenta, 0.9); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(hx + hw / 2, horizon, 118, -PI * 0.82, -PI * 0.18); ctx.stroke();
  for (let a = -60; a <= 60; a += 15) {
    const r1 = 118, r2 = a % 30 === 0 ? 106 : 111;
    const ang = -PI / 2 + a * PI / 180;
    ctx.beginPath();
    ctx.moveTo(hx + hw / 2 + Math.cos(ang) * r1, horizon + Math.sin(ang) * r1);
    ctx.lineTo(hx + hw / 2 + Math.cos(ang) * r2, horizon + Math.sin(ang) * r2);
    ctx.stroke();
  }
  ctx.fillStyle = HEX.magenta;
  ctx.beginPath();
  ctx.moveTo(hx + hw / 2, horizon - 122); ctx.lineTo(hx + hw / 2 - 6, horizon - 132); ctx.lineTo(hx + hw / 2 + 6, horizon - 132);
  ctx.closePath(); ctx.fill();
  paintTape(ctx, hx + 12, hy + 26, 56, 196, 54, HEX.cyan, 10);
  paintTape(ctx, hx + hw - 68, hy + 26, 56, 196, 184, HEX.green, 20);
  ctx.fillStyle = "rgba(4,3,10,0.78)"; ctx.fillRect(hx + 70, hy + hh - 30, hw - 140, 24);
  ctx.strokeStyle = hexA(HEX.cyan, 0.5); ctx.lineWidth = 1; ctx.strokeRect(hx + 70.5, hy + hh - 30.5, hw - 141, 24);
  ctx.font = "bold 10px Consolas, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#d8f8ff";
  ctx.fillText("240   255   270   285   300", hx + hw / 2, hy + hh - 18);
  ctx.fillStyle = HEX.amber;
  ctx.beginPath();
  ctx.moveTo(hx + hw / 2, hy + hh - 31); ctx.lineTo(hx + hw / 2 - 5, hy + hh - 38); ctx.lineTo(hx + hw / 2 + 5, hy + hh - 38);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.lineWidth = 2.4;
  ctx.shadowColor = HEX.amber; ctx.shadowBlur = 6; ctx.strokeStyle = HEX.amber;
  const fx = hx + hw / 2, fy = horizon;
  ctx.beginPath(); ctx.arc(fx, fy, 7, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(fx - 22, fy); ctx.lineTo(fx - 7, fy);
  ctx.moveTo(fx + 7, fy); ctx.lineTo(fx + 22, fy);
  ctx.moveTo(fx, fy - 14); ctx.lineTo(fx, fy - 7);
  ctx.stroke(); ctx.shadowBlur = 0;
  ctx.strokeStyle = hexA(HEX.cyan, 0.6); ctx.lineWidth = 1.5;
  roundRect(ctx, hx + 0.5, hy + 0.5, hw - 1, hh - 1, 10); ctx.stroke();
  paintWave(ctx, hx, 330, hw, 58, HEX.green, 2.4);
  ctx.fillStyle = "#d8f8ff"; ctx.font = "bold 10px Consolas, monospace";
  ctx.textAlign = "left"; ctx.textBaseline = "top";
  ctx.fillText("NEURAL SYNC 98.2%", hx + 8, 336);
  ctx.fillStyle = HEX.green; ctx.textAlign = "right";
  ctx.fillText("Δ 0.003", hx + hw - 8, 336);
  const rx = 634;
  ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.font = "bold 14px Consolas, monospace";
  glowText(ctx, "CORE SYSTEMS", rx, 52, HEX.cyan, 6);
  const rows = [
    ["REACTOR", "98%", 0.98, HEX.green], ["O2 MIX", "96%", 0.96, HEX.cyan],
    ["COOLANT", "71%", 0.71, HEX.cyan], ["SHIELD", "94%", 0.94, HEX.amber],
    ["DRIVE", "NOMINAL", 1.0, HEX.green], ["CARGO", "63%", 0.63, HEX.magenta],
  ];
  for (let i = 0; i < rows.length; i++) {
    const yy = 84 + i * 38;
    ctx.fillStyle = "#d8f8ff"; ctx.font = "bold 12px Consolas, monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(rows[i][0], rx, yy);
    paintSegBar(ctx, rx + 96, yy + 2, 190, 9, rows[i][2], rows[i][3], 20);
    ctx.fillStyle = rows[i][3]; ctx.font = "bold 11px Consolas, monospace"; ctx.textAlign = "right";
    glowText(ctx, rows[i][1], w - 20, yy, rows[i][3], 5);
  }
  ctx.fillStyle = "rgba(107,255,176,0.12)";
  roundRect(ctx, rx, 322, 172, 26, 4); ctx.fill();
  ctx.strokeStyle = hexA(HEX.green, 0.6); ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = HEX.green; ctx.font = "bold 11px Consolas, monospace";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("REACTOR NOMINAL", rx + 86, 335);
  ctx.fillStyle = "rgba(255,46,151,0.12)";
  roundRect(ctx, rx + 186, 322, 182, 26, 4); ctx.fill();
  ctx.strokeStyle = hexA(HEX.magenta, 0.6); ctx.stroke();
  ctx.fillStyle = HEX.magenta;
  ctx.fillText("GRID SYNC LOCKED", rx + 277, 335);
  ctx.fillStyle = "rgba(255,176,46,0.10)";
  roundRect(ctx, rx, 362, 368, 34, 5); ctx.fill();
  ctx.strokeStyle = hexA(HEX.amber, 0.7); ctx.lineWidth = 1.5; ctx.stroke();
  ctx.font = "bold 13px Consolas, monospace";
  glowText(ctx, "AUTOPILOT // STANDBY", rx + 184, 379, HEX.amber, 7);
  ctx.fillStyle = "rgba(214,240,255,0.4)"; ctx.font = "bold 9px Consolas, monospace";
  ctx.textAlign = "left"; ctx.textBaseline = "bottom";
  ctx.fillText("FLT-CTRL v3.2 // DECK 00", 20, h - 12);
}
function paintSystems(ctx, w, h) {
  paintFrame(ctx, w, h, "SHIP-C // SYSTEMS", HEX.magenta, "DECK STATUS");
  const rows = [
    ["LIVING DECK", "SEALED", 1.0, HEX.green], ["CARGO BAY", "LOCKED", 1.0, HEX.amber],
    ["AIRLOCK", "READY", 0.86, HEX.magenta], ["LIFE SUPPORT", "NOMINAL", 0.96, HEX.cyan],
    ["GRAV PLATES", "92%", 0.92, HEX.cyan], ["NAV CORE", "SYNC", 0.78, HEX.green],
  ];
  for (let i = 0; i < rows.length; i++) {
    const yy = 56 + i * 38;
    ctx.fillStyle = rows[i][3]; ctx.fillRect(22, yy + 2, 10, 10);
    ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.lineWidth = 1; ctx.strokeRect(22.5, yy + 2.5, 9, 9);
    ctx.fillStyle = "#d8f8ff"; ctx.font = "bold 13px Consolas, monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(rows[i][0], 46, yy);
    paintSegBar(ctx, 252, yy + 3, 260, 9, rows[i][2], rows[i][3], 26);
    ctx.fillStyle = rows[i][3]; ctx.font = "bold 12px Consolas, monospace"; ctx.textAlign = "right";
    glowText(ctx, rows[i][1], w - 22, yy, rows[i][3], 5);
  }
  ctx.strokeStyle = "rgba(53,240,255,0.35)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(22, 296); ctx.lineTo(w - 22, 296); ctx.stroke();
  ctx.fillStyle = "#d8f8ff"; ctx.font = "bold 10px Consolas, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "top";
  ctx.fillText("HULL STRESS // LAST 60S", 22, 306);
  ctx.save();
  ctx.beginPath(); ctx.rect(22, 320, 420, 42); ctx.clip();
  ctx.fillStyle = "rgba(5,3,12,0.6)"; ctx.fillRect(22, 320, 420, 42);
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const v = 0.985 - Math.abs(Math.sin(i * 0.4)) * 0.02 - (i === 37 ? 0.05 : 0);
    const px = 22 + i * 7, py = 320 + (1 - v) * 42 * 8;
    if (i) ctx.lineTo(px, Math.min(360, py)); else ctx.moveTo(px, Math.min(360, py));
  }
  ctx.strokeStyle = HEX.cyan; ctx.lineWidth = 2; ctx.shadowColor = HEX.cyan; ctx.shadowBlur = 6; ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = hexA(HEX.cyan, 0.4); ctx.lineWidth = 1; ctx.strokeRect(22.5, 320.5, 419, 41);
  ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.font = "bold 12px Consolas, monospace";
  glowText(ctx, "HULL INTEGRITY 99.2%", 470, 306, HEX.magenta, 6);
  ctx.fillStyle = HEX.cyan; ctx.font = "bold 11px Consolas, monospace";
  ctx.fillText("DECK 03 // SHUTTLE", 470, 330);
  ctx.fillStyle = "#d8f8ff";
  ctx.fillText("PWR DRAW  42.7 kW", 470, 350);
}
function paintNav(ctx, w, h) {
  paintFrame(ctx, w, h, "SHIP-C // NAV", HEX.cyan, "SECTOR PLOT");
  const cx = 152, cy = 202, radius = 128;
  ctx.fillStyle = "rgba(255,46,151,0.07)";
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, TAU); ctx.fill();
  for (let i = 1; i <= 4; i++) {
    ctx.strokeStyle = "rgba(53,240,255," + (i === 4 ? 0.5 : 0.2) + ")"; ctx.lineWidth = i === 4 ? 1.6 : 1;
    ctx.beginPath(); ctx.arc(cx, cy, radius * i / 4, 0, TAU); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(53,240,255,0.4)"; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy); ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius); ctx.lineTo(cx, cy + radius);
  ctx.stroke();
  for (let a = 0; a < 360; a += 30) {
    const ang = a * PI / 180;
    ctx.strokeStyle = "rgba(214,240,255,0.5)";
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius);
    ctx.lineTo(cx + Math.cos(ang) * (radius - 8), cy + Math.sin(ang) * (radius - 8));
    ctx.stroke();
  }
  const sweep = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
  sweep.addColorStop(0, "rgba(255,46,151,0.5)"); sweep.addColorStop(1, "rgba(255,46,151,0)");
  ctx.fillStyle = sweep;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, radius, -0.62, -0.1); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = HEX.magenta; ctx.lineWidth = 2;
  ctx.shadowColor = HEX.magenta; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(-0.1) * radius, cy + Math.sin(-0.1) * radius); ctx.stroke();
  ctx.shadowBlur = 0;
  const blips = [
    [0.48, -0.42, HEX.cyan, "01"], [-0.55, -0.28, HEX.magenta, "02"],
    [0.62, 0.34, HEX.green, "03"], [-0.22, 0.62, HEX.amber, "04"],
  ];
  for (let i = 0; i < blips.length; i++) {
    const bx = cx + blips[i][0] * radius, by = cy + blips[i][1] * radius;
    ctx.fillStyle = blips[i][2]; ctx.shadowColor = blips[i][2]; ctx.shadowBlur = 9;
    ctx.beginPath(); ctx.arc(bx, by, 3.4, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = "bold 9px Consolas, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(blips[i][3], bx + 6, by - 4);
  }
  ctx.fillStyle = "#ffffff"; ctx.shadowColor = "#ffffff"; ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 7); ctx.lineTo(cx - 5, cy + 5); ctx.lineTo(cx + 5, cy + 5);
  ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
  const rx = 322;
  ctx.textAlign = "left"; ctx.textBaseline = "top";
  ctx.font = "bold 14px Consolas, monospace";
  glowText(ctx, "CONTACTS", rx, 50, HEX.cyan, 6);
  const contacts = [
    ["01  CARGO HAULER", "x1.8", HEX.cyan], ["02  UNKNOWN", "x3.6", HEX.magenta],
    ["03  BEACON", "x7.2", HEX.green], ["04  DEBRIS", "x0.9", HEX.amber],
  ];
  for (let i = 0; i < contacts.length; i++) {
    const yy = 84 + i * 30;
    ctx.fillStyle = contacts[i][2];
    ctx.beginPath(); ctx.arc(rx + 5, yy + 7, 3.4, 0, TAU); ctx.fill();
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillStyle = "#d8f8ff"; ctx.fillText(contacts[i][0], rx + 18, yy);
    ctx.fillStyle = contacts[i][2]; ctx.textAlign = "right";
    ctx.fillText(contacts[i][1], w - 24, yy);
    ctx.textAlign = "left";
  }
  ctx.fillStyle = "#d8f8ff"; ctx.font = "bold 11px Consolas, monospace";
  ctx.fillText("RANGE   18.4 KM", rx, 218);
  ctx.fillText("MODE    PULSE", rx, 240);
  ctx.fillText("TARGET  NONE", rx, 262);
  ctx.fillStyle = "rgba(255,46,151,0.12)";
  roundRect(ctx, rx, 292, w - rx - 24, 30, 5); ctx.fill();
  ctx.strokeStyle = hexA(HEX.magenta, 0.6); ctx.lineWidth = 1.4; ctx.stroke();
  paintSegBar(ctx, rx + 10, 299, w - rx - 44, 6, 0.96, HEX.magenta, 18);
  ctx.fillStyle = HEX.magenta; ctx.font = "bold 10px Consolas, monospace";
  ctx.textAlign = "center"; ctx.textBaseline = "bottom";
  glowText(ctx, "JUMP DRIVE // CHARGED", rx + (w - rx - 24) / 2, 318, HEX.magenta, 5);
  ctx.fillStyle = "rgba(214,240,255,0.45)"; ctx.font = "bold 9px Consolas, monospace";
  ctx.textAlign = "left"; ctx.textBaseline = "bottom";
  ctx.fillText("SEC 7G-Δ // 42.771 / -8.034", rx, h - 12);
}
function paintLiving(ctx, w, h) {
  paintFrame(ctx, w, h, "LIVING DECK", HEX.magenta, "CREW 02");
  const crew = [
    ["CMDR NOVA", "RESTING", HEX.green, "NV", 62],
    ["ENG  RAI", "ACTIVE", HEX.cyan, "RA", 84],
  ];
  for (let i = 0; i < 2; i++) {
    const yy = 48 + i * 66;
    ctx.fillStyle = "rgba(53,240,255,0.05)";
    roundRect(ctx, 16, yy, w - 32, 56, 6); ctx.fill();
    ctx.strokeStyle = hexA(crew[i][2], 0.4); ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = hexA(crew[i][2], 0.18);
    ctx.beginPath(); ctx.arc(44, yy + 28, 17, 0, TAU); ctx.fill();
    ctx.strokeStyle = crew[i][2]; ctx.stroke();
    ctx.fillStyle = crew[i][2]; ctx.font = "bold 12px Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(crew[i][3], 44, yy + 28);
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillStyle = "#d8f8ff"; ctx.font = "bold 13px Consolas, monospace";
    ctx.fillText(crew[i][0], 72, yy + 10);
    ctx.fillStyle = crew[i][2]; ctx.font = "bold 10px Consolas, monospace";
    glowText(ctx, crew[i][1], 72, yy + 30, crew[i][2], 5);
    ctx.textAlign = "right";
    ctx.fillStyle = "#d8f8ff";
    ctx.fillText("HR " + crew[i][4], w - 28, yy + 10);
    ctx.strokeStyle = hexA(crew[i][2], 0.8); ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let k = 0; k <= 40; k++) {
      const px = w - 128 + k * 2.4;
      const spike = (k % 12 === 6) ? -10 : (k % 12 === 7 ? 6 : 0);
      const py = yy + 40 + Math.sin(k * 0.9) * 1.5 + spike;
      if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.stroke();
    ctx.textAlign = "left";
  }
  paintBar(ctx, 18, 196, w - 36, 10, 0.88, HEX.magenta, "O2 RESERVE");
  paintBar(ctx, 18, 226, w - 36, 10, 0.72, HEX.cyan, "WATER");
  paintBar(ctx, 18, 256, w - 36, 10, 0.54, HEX.amber, "RATIONS");
  ctx.fillStyle = "#d8f8ff"; ctx.font = "bold 10px Consolas, monospace"; ctx.textAlign = "right"; ctx.textBaseline = "bottom";
  ctx.fillText("88%", w - 18, 194); ctx.fillText("72%", w - 18, 224); ctx.fillText("54%", w - 18, 254);
}
function paintAirlock(ctx, w, h) {
  paintFrame(ctx, w, h, "AIRLOCK CONTROL", HEX.red, "EVA READY");
  ctx.strokeStyle = "rgba(255,59,92,0.5)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(120, 202, 84, 0, TAU); ctx.stroke();
  ctx.strokeStyle = HEX.red; ctx.lineWidth = 4;
  ctx.shadowColor = HEX.red; ctx.shadowBlur = 12;
  ctx.beginPath(); ctx.arc(120, 202, 60, -PI * 0.8, PI * 0.8); ctx.stroke();
  ctx.shadowBlur = 0;
  for (let a = 0; a < 360; a += 45) {
    const ang = a * PI / 180;
    ctx.strokeStyle = "rgba(255,59,92,0.6)"; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(120 + Math.cos(ang) * 84, 202 + Math.sin(ang) * 84);
    ctx.lineTo(120 + Math.cos(ang) * 92, 202 + Math.sin(ang) * 92);
    ctx.stroke();
  }
  ctx.fillStyle = HEX.red; ctx.font = "bold 46px Consolas, monospace";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  glowText(ctx, "!", 120, 202, HEX.red, 14);
  const rx = 250;
  ctx.textAlign = "left"; ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(107,255,176,0.1)"; ctx.fillRect(rx, 52, 150, 64);
  ctx.strokeStyle = hexA(HEX.green, 0.6); ctx.lineWidth = 1.5; ctx.strokeRect(rx, 52, 150, 64);
  ctx.fillStyle = "#d8f8ff"; ctx.font = "bold 12px Consolas, monospace";
  ctx.fillText("INNER DOOR", rx + 12, 62);
  glowText(ctx, "SEALED", rx + 12, 84, HEX.green, 6);
  ctx.fillStyle = "rgba(255,176,46,0.1)"; ctx.fillRect(rx + 170, 52, 150, 64);
  ctx.strokeStyle = hexA(HEX.amber, 0.6); ctx.strokeRect(rx + 170, 52, 150, 64);
  ctx.fillStyle = "#d8f8ff"; ctx.fillText("OUTER HATCH", rx + 182, 62);
  glowText(ctx, "LOCKED", rx + 182, 84, HEX.amber, 6);
  const gx = 660, gy = 118, gr = 54;
  ctx.strokeStyle = "rgba(53,240,255,0.5)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(gx, gy, gr, PI * 0.75, PI * 2.25); ctx.stroke();
  for (let i = 0; i <= 8; i++) {
    const ang = PI * 0.75 + (i / 8) * PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(gx + Math.cos(ang) * gr, gy + Math.sin(ang) * gr);
    ctx.lineTo(gx + Math.cos(ang) * (gr - 7), gy + Math.sin(ang) * (gr - 7));
    ctx.stroke();
  }
  const na = PI * 0.75 + 0.78 * PI * 1.5;
  ctx.strokeStyle = HEX.cyan; ctx.lineWidth = 3; ctx.shadowColor = HEX.cyan; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.moveTo(gx, gy);
  ctx.lineTo(gx + Math.cos(na) * (gr - 12), gy + Math.sin(na) * (gr - 12)); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = HEX.cyan; ctx.font = "bold 12px Consolas, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "top";
  glowText(ctx, "1.00 ATM", gx, gy + 20, HEX.cyan, 6);
  ctx.fillStyle = "rgba(214,240,255,0.5)"; ctx.font = "bold 9px Consolas, monospace";
  ctx.fillText("PRESSURE", gx, gy + 40);
  const steps = [["SUIT CHECK", true], ["PRESSURE MATCH", true], ["INNER SEAL", true], ["CYCLE CHAMBER", false]];
  ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.font = "bold 11px Consolas, monospace";
  for (let i = 0; i < steps.length; i++) {
    const yy = 150 + i * 26;
    ctx.strokeStyle = steps[i][1] ? HEX.green : HEX.red; ctx.lineWidth = 1.5;
    ctx.strokeRect(rx + 0.5, yy + 0.5, 12, 12);
    if (steps[i][1]) {
      ctx.strokeStyle = HEX.green;
      ctx.beginPath(); ctx.moveTo(rx + 3, yy + 7); ctx.lineTo(rx + 6, yy + 10); ctx.lineTo(rx + 11, yy + 3); ctx.stroke();
    }
    ctx.fillStyle = steps[i][1] ? "#d8f8ff" : HEX.red;
    ctx.fillText(steps[i][0], rx + 22, yy);
  }
  ctx.fillStyle = "rgba(255,59,92,0.14)";
  roundRect(ctx, rx, 300, w - rx - 24, 40, 5); ctx.fill();
  ctx.strokeStyle = hexA(HEX.red, 0.75); ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = HEX.red; ctx.font = "bold 14px Consolas, monospace";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  glowText(ctx, "CYCLE REQUIRED BEFORE EVA", rx + (w - rx - 24) / 2, 320, HEX.red, 8);
}
function paintSign(ctx, w, h, text, sub, accent, code) {
  const color = accent || HEX.cyan;
  const gradient = ctx.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, "#0c0716"); gradient.addColorStop(1, "#1c0d2e");
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(255,46,151,0.12)"; ctx.fillRect(0, 0, w, 20);
  const cut = 18;
  ctx.beginPath();
  ctx.moveTo(cut, 3); ctx.lineTo(w - 3, 3); ctx.lineTo(w - 3, h - cut);
  ctx.lineTo(w - cut, h - 3); ctx.lineTo(3, h - 3); ctx.lineTo(3, cut);
  ctx.closePath();
  ctx.strokeStyle = color; ctx.lineWidth = 3;
  ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.stroke(); ctx.shadowBlur = 0;
  ctx.fillStyle = color; ctx.font = "bold 30px Consolas, monospace";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  glowText(ctx, text, w / 2, h * 0.44, color, 10);
  ctx.fillStyle = "rgba(220,245,255,0.75)"; ctx.font = "bold 11px Consolas, monospace";
  ctx.fillText(sub || "", w / 2, h * 0.74);
  ctx.fillStyle = hexA(color, 0.85); ctx.font = "bold 12px Consolas, monospace";
  ctx.textAlign = "left";
  ctx.fillText(code || "D-00", 16, 12);
  for (let i = 0; i < 3; i++) {
    const bx = w - 60 + i * 16;
    ctx.beginPath();
    ctx.moveTo(bx, h * 0.32); ctx.lineTo(bx + 8, h * 0.44); ctx.lineTo(bx, h * 0.56);
    ctx.lineWidth = 3; ctx.strokeStyle = hexA(color, 0.8 - i * 0.22); ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,46,151,0.75)"; ctx.fillRect(w - 76, 3, 73, 4);
}
function paintPoster(ctx, w, h) {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, "#330d42"); gradient.addColorStop(0.55, "#0d0a1e"); gradient.addColorStop(1, "#03020a");
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(255,46,151,0.75)"; ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, w - 16, h - 16);
  ctx.strokeStyle = "rgba(53,240,255,0.4)"; ctx.lineWidth = 1;
  ctx.strokeRect(13, 13, w - 26, h - 26);
  const sun = ctx.createLinearGradient(0, 70, 0, 240);
  sun.addColorStop(0, "#ffb02e"); sun.addColorStop(1, "#ff2e97");
  ctx.save();
  ctx.beginPath(); ctx.arc(w / 2, 158, 74, PI, TAU); ctx.clip();
  ctx.fillStyle = sun; ctx.fillRect(w / 2 - 74, 84, 148, 74);
  ctx.fillStyle = "#0d0a1e";
  for (let i = 0; i < 5; i++) ctx.fillRect(w / 2 - 74, 158 - 4 - i * 13, 148, 3 + i);
  ctx.restore();
  ctx.fillStyle = "#08061a";
  ctx.beginPath();
  ctx.moveTo(16, 160); ctx.lineTo(70, 118); ctx.lineTo(118, 160); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(140, 160); ctx.lineTo(196, 126); ctx.lineTo(244, 160); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(53,240,255,0.55)"; ctx.lineWidth = 1;
  for (let i = 0; i < 9; i++) {
    const yy = 164 + i * i * 1.6;
    ctx.beginPath(); ctx.moveTo(16, yy); ctx.lineTo(w - 16, yy); ctx.stroke();
  }
  for (let i = -6; i <= 6; i++) {
    ctx.beginPath(); ctx.moveTo(w / 2 + i * 10, 164); ctx.lineTo(w / 2 + i * 42, 300); ctx.stroke();
  }
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "bold 23px Consolas, monospace";
  glowText(ctx, "NIGHT CITY", w / 2, 262, "#d8f8ff", 10);
  ctx.font = "bold 11px Consolas, monospace";
  glowText(ctx, "ORBITAL DIVISION", w / 2, 290, HEX.cyan, 7);
  ctx.font = "bold 10px Consolas, monospace";
  glowText(ctx, "NO GODS // ONLY CODE", w / 2, 322, HEX.magenta, 7);
  ctx.fillStyle = "rgba(214,240,255,0.4)"; ctx.font = "bold 8px Consolas, monospace";
  ctx.fillText("PRINT 077 // DECK 01", w / 2, 352);
}
function paintHazard(ctx, w, h) {
  ctx.fillStyle = "#0b0810"; ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(-w, 0);
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = i % 2 ? "#ffb02e" : "#171019";
    ctx.beginPath();
    ctx.moveTo(i * 32, 0); ctx.lineTo(i * 32 + 22, 0);
    ctx.lineTo(i * 32 + 62, h); ctx.lineTo(i * 32 + 40, h);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = "rgba(0,0,0," + (Math.random() * 0.35).toFixed(2) + ")";
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.fillRect(0, h - 7, w, 7); ctx.fillRect(0, 0, w, 4);
  ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fillRect(0, 4, w, 1);
}
function paintDial(ctx, w, h) {
  ctx.fillStyle = "#070510"; ctx.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, r = w * 0.42;
  ctx.strokeStyle = hexA(HEX.cyan, 0.6); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, PI * 0.75, PI * 2.25); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = PI * 0.75 + (i / 10) * PI * 1.5;
    ctx.strokeStyle = i > 7 ? HEX.red : "rgba(214,240,255,0.6)"; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.lineTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
    ctx.stroke();
  }
  const na = PI * 0.75 + 0.68 * PI * 1.5;
  ctx.strokeStyle = HEX.amber; ctx.lineWidth = 4;
  ctx.shadowColor = HEX.amber; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 14), cy + Math.sin(na) * (r - 14)); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = HEX.cyan;
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = "rgba(214,240,255,0.7)"; ctx.font = "bold 13px Consolas, monospace";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("PWR", cx, cy + r * 0.72);
}
function paintHUD(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2 + 6;
  ctx.strokeStyle = hexA(HEX.cyan, 0.9); ctx.lineWidth = 2;
  ctx.shadowColor = HEX.cyan; ctx.shadowBlur = 6;
  ctx.setLineDash([10, 7]);
  ctx.beginPath(); ctx.arc(cx, cy, 62, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(cx - 88, cy); ctx.lineTo(cx - 66, cy);
  ctx.moveTo(cx + 66, cy); ctx.lineTo(cx + 88, cy);
  ctx.moveTo(cx, cy - 84); ctx.lineTo(cx, cy - 66);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, TAU); ctx.stroke();
  ctx.strokeStyle = hexA(HEX.magenta, 0.9);
  ctx.beginPath();
  ctx.moveTo(cx + 34, cy - 30); ctx.lineTo(cx + 42, cy - 22); ctx.lineTo(cx + 34, cy - 14); ctx.lineTo(cx + 26, cy - 22);
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = hexA(HEX.cyan, 0.7);
  [[18, 18, 1, 1], [w - 18, 18, -1, 1], [18, h - 18, 1, -1], [w - 18, h - 18, -1, -1]].forEach(function (k) {
    ctx.beginPath();
    ctx.moveTo(k[0] + k[2] * 22, k[1]); ctx.lineTo(k[0], k[1]); ctx.lineTo(k[0], k[1] + k[3] * 22);
    ctx.stroke();
  });
  for (let i = -2; i <= 2; i++) {
    if (!i) continue;
    const yy = cy + i * 22;
    ctx.beginPath(); ctx.moveTo(cx - 128, yy); ctx.lineTo(cx - 108, yy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 108, yy); ctx.lineTo(cx + 128, yy); ctx.stroke();
  }
  ctx.shadowBlur = 0;
  ctx.font = "bold 12px Consolas, monospace"; ctx.textBaseline = "top";
  ctx.fillStyle = hexA(HEX.cyan, 0.95); ctx.textAlign = "left";
  ctx.fillText("NAV // LOCK 0.00", 26, 24);
  ctx.textAlign = "right";
  ctx.fillText("ALT ---", w - 26, 24);
  ctx.textAlign = "center"; ctx.textBaseline = "bottom";
  ctx.fillStyle = hexA(HEX.magenta, 0.9);
  ctx.fillText("WPN READY", cx, h - 22);
}
function paintCrateLabel(ctx, w, h, label) {
  ctx.fillStyle = "#0a0812"; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = HEX.amber; ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.fillStyle = HEX.amber; ctx.font = "bold 26px Consolas, monospace";
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  glowText(ctx, label, 16, h * 0.38, HEX.amber, 6);
  ctx.fillStyle = "rgba(214,240,255,0.6)"; ctx.font = "bold 10px Consolas, monospace";
  ctx.fillText("MASS 0.84t // SEC-C", 16, h * 0.74);
  let bx = 152;
  while (bx < w - 16) {
    const bw = 2 + Math.floor(Math.random() * 5);
    ctx.fillStyle = Math.random() > 0.3 ? "#d8f8ff" : HEX.amber;
    ctx.fillRect(bx, 16, bw, h - 32);
    bx += bw + 2 + Math.floor(Math.random() * 4);
  }
}

/* ============================ shader patches ============================= */
function makeShipUniforms() {
  return { time: { value: 0 }, neon: { value: 1.15 }, throttle: { value: 0.62 } };
}
function patchVertex(shader) {
  shader.vertexShader =
    "varying vec3 vShipPos;\nvarying vec2 vShipUv;\n" +
    shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvShipPos = position;\nvShipUv = uv;"
    );
}
function patchBasic(mat, U, key, fragBody, opts) {
  opts = opts || {};
  mat.onBeforeCompile = function (shader) {
    shader.uniforms.uTime = U.time;
    shader.uniforms.uNeon = U.neon;
    shader.uniforms.uThrottle = U.throttle;
    if (opts.uniforms) Object.assign(shader.uniforms, opts.uniforms);
    patchVertex(shader);
    const decl =
      "uniform float uTime;\nuniform float uNeon;\nuniform float uThrottle;\n" +
      "varying vec3 vShipPos;\nvarying vec2 vShipUv;\n" + (opts.decl || "");
    shader.fragmentShader = decl + shader.fragmentShader.replace(
      "#include <map_fragment>",
      opts.replaceMap ? fragBody : "#include <map_fragment>\n" + fragBody
    );
  };
  mat.customProgramCacheKey = function () { return "ShipC:" + key; };
  return mat;
}
const NEON_FRAG = [
  "float scFlow = sin(vShipPos.z * 1.35 - uTime * 2.6) * 0.5 + 0.5;",
  "float scShim = sin(uTime * 3.1 + vShipPos.x * 4.0 + vShipPos.y * 3.0) * 0.5 + 0.5;",
  "diffuseColor.rgb *= (1.12 + scFlow * 0.55 + scShim * 0.18) * uNeon;",
].join("\n");
const ENGINE_FRAG = [
  "vec2 ep = vShipPos.xz;",
  "float er = length(ep) / 0.16;",
  "float ea = atan(ep.y, ep.x);",
  "float swirl = sin(ea * 5.0 - uTime * 10.0 + er * 14.0);",
  "float core = smoothstep(1.15, 0.1, er);",
  "float flick = 0.86 + 0.14 * sin(uTime * 21.0 + vShipPos.y * 55.0);",
  "float boost = 0.45 + uThrottle * 1.85;",
  "diffuseColor.rgb *= (0.3 + core * 2.1 + swirl * 0.18 * core) * flick * boost;",
].join("\n");
const MUZZLE_FRAG = [
  "float mr = length(vShipPos) / 0.1;",
  "float ma = smoothstep(1.0, 0.05, mr);",
  "diffuseColor.a *= ma;",
  "diffuseColor.rgb *= 1.2 + ma * 2.6;",
].join("\n");
const STROBE_FRAG = [
  "float ph = fract(uTime * uSpeed + uPhase);",
  "float b = step(ph, 0.05) + step(0.11, ph) * step(ph, 0.16);",
  "diffuseColor.rgb *= 0.22 + b * 3.4;",
].join("\n");
const SCREEN_FRAG = [
  "#ifdef USE_MAP",
  "vec2 suv = vShipUv;",
  "float caA = 0.0011;",
  "vec3 sC;",
  "sC.r = texture2D(map, suv + vec2(caA, 0.0)).r;",
  "sC.g = texture2D(map, suv).g;",
  "sC.b = texture2D(map, suv - vec2(caA, 0.0)).b;",
  "diffuseColor.rgb *= sC;",
  "#endif",
  "float scan = 0.93 + 0.07 * sin(vShipUv.y * 640.0 + uTime * 9.0);",
  "float bandY = fract(uTime * 0.045);",
  "float band = exp(-pow((bandY - vShipUv.y) * 16.0, 2.0)) * 0.12;",
  "float vig = smoothstep(1.02, 0.30, length(vShipUv - 0.5) * 1.42);",
  "float flick = 0.968 + 0.032 * sin(uTime * 43.0 + vShipUv.y * 5.0);",
  "diffuseColor.rgb *= (scan * flick + band) * (0.5 + 0.5 * vig) * 1.35;",
  "diffuseColor.rgb += vec3(0.010, 0.028, 0.034) * (1.0 - vig);",
].join("\n");
const HUD_FRAG = [
  "#ifdef USE_MAP",
  "diffuseColor *= texture2D(map, vShipUv);",
  "#endif",
  "float hscan = 0.9 + 0.1 * sin(vShipUv.y * 400.0 + uTime * 7.0);",
  "float hflick = 0.94 + 0.06 * sin(uTime * 39.0);",
  "diffuseColor.rgb *= hscan * hflick * 1.7;",
].join("\n");
function patchRim(mat, U, rimColor, power, strength, brush) {
  mat.onBeforeCompile = function (shader) {
    shader.uniforms.uTime = U.time;
    shader.uniforms.uRimColor = { value: new THREE.Color(rimColor) };
    shader.uniforms.uRimPower = { value: power };
    shader.uniforms.uRimStrength = { value: strength };
    patchVertex(shader);
    shader.fragmentShader =
      "uniform float uTime;\nvarying vec3 vShipPos;\nvarying vec2 vShipUv;\n" +
      "uniform vec3 uRimColor;\nuniform float uRimPower;\nuniform float uRimStrength;\n" +
      shader.fragmentShader
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n" +
          "{ vec3 rv = normalize(vViewPosition);\n" +
          "  float rim = pow(1.0 - saturate(dot(normal, rv)), uRimPower);\n" +
          "  totalEmissiveRadiance += uRimColor * rim * uRimStrength; }"
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\n" +
          (brush
            ? "float bn = fract(sin(dot(floor(vShipPos * 14.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);\n" +
              "roughnessFactor = clamp(roughnessFactor + (bn - 0.5) * 0.10, 0.04, 1.0);"
            : "")
        );
  };
  mat.customProgramCacheKey = function () { return "ShipC:rim:" + (brush ? 1 : 0); };
  return mat;
}
function makeStrobe(U, color, phase, speed) {
  const m = new THREE.MeshBasicMaterial({ color: color, toneMapped: false });
  return patchBasic(m, U, "strobe", STROBE_FRAG, {
    uniforms: { uPhase: { value: phase }, uSpeed: { value: speed } },
    decl: "uniform float uPhase;\nuniform float uSpeed;\n",
  });
}
const FINISHES = {
  obsidian: { hull: 0x232a3e, mid: 0x161b2a, dark: 0x0a0d16, frame: 0x2c3450, trim: 0xd6e4f5, rough: 0.32, metal: 0.9 },
  titanium: { hull: 0x8d99b5, mid: 0x5c6684, dark: 0x2a3046, frame: 0xaab6d4, trim: 0xf2f7ff, rough: 0.24, metal: 1.0 },
  carmine:  { hull: 0x4a1428, mid: 0x2c0c1c, dark: 0x14060e, frame: 0x5c1c34, trim: 0xf0d9e2, rough: 0.34, metal: 0.85 },
  aurum:    { hull: 0x4a3414, mid: 0x2e2010, dark: 0x160e06, frame: 0x6a4c1e, trim: 0xf5e6c8, rough: 0.30, metal: 0.95 },
};
function makeMaterials(U, env) {
  const mats = {
    hull: new THREE.MeshPhysicalMaterial({ color: 0x232a3e, metalness: 0.9, roughness: 0.32, clearcoat: 0.55, clearcoatRoughness: 0.3, envMap: env, envMapIntensity: 1.0 }),
    hullMid: new THREE.MeshPhysicalMaterial({ color: 0x161b2a, metalness: 0.85, roughness: 0.4, clearcoat: 0.3, clearcoatRoughness: 0.35, envMap: env, envMapIntensity: 0.85 }),
    hullDark: new THREE.MeshStandardMaterial({ color: 0x0a0d16, metalness: 0.75, roughness: 0.5, envMap: env, envMapIntensity: 0.6 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x0e0b1a, metalness: 0.45, roughness: 0.6, envMap: env, envMapIntensity: 0.5 }),
    panelSoft: new THREE.MeshStandardMaterial({ color: 0x1a1430, metalness: 0.35, roughness: 0.68, envMap: env, envMapIntensity: 0.45 }),
    frame: new THREE.MeshPhysicalMaterial({ color: 0x2c3450, metalness: 0.95, roughness: 0.22, clearcoat: 0.4, clearcoatRoughness: 0.25, envMap: env, envMapIntensity: 1.1 }),
    trim: new THREE.MeshPhysicalMaterial({ color: 0xd6e4f5, metalness: 1.0, roughness: 0.16, envMap: env, envMapIntensity: 1.5 }),
    trimDark: new THREE.MeshStandardMaterial({ color: 0x46507a, metalness: 0.9, roughness: 0.3, envMap: env, envMapIntensity: 0.9 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x07060c, metalness: 0.1, roughness: 0.95 }),
    cushion: new THREE.MeshStandardMaterial({ color: 0x47103a, metalness: 0.22, roughness: 0.7, emissive: 0x2a0518, emissiveIntensity: 0.5 }),
    cushionDark: new THREE.MeshStandardMaterial({ color: 0x160a1e, metalness: 0.28, roughness: 0.78 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x9be8ff, metalness: 0.0, roughness: 0.06, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide, envMap: env, envMapIntensity: 2.0, clearcoat: 1.0, clearcoatRoughness: 0.08 }),
    canopy: new THREE.MeshPhysicalMaterial({ color: 0x9be8ff, metalness: 0.0, roughness: 0.05, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.BackSide, envMap: env, envMapIntensity: 1.6 }),
    neonCyan: new THREE.MeshBasicMaterial({ color: C.cyan, toneMapped: false }),
    neonMagenta: new THREE.MeshBasicMaterial({ color: C.magenta, toneMapped: false }),
    neonAmber: new THREE.MeshBasicMaterial({ color: C.amber, toneMapped: false }),
    neonGreen: new THREE.MeshBasicMaterial({ color: C.green, toneMapped: false }),
    neonRed: new THREE.MeshBasicMaterial({ color: C.red, toneMapped: false }),
    neonViolet: new THREE.MeshBasicMaterial({ color: C.violet, toneMapped: false }),
    whiteGlow: new THREE.MeshBasicMaterial({ color: C.white, toneMapped: false }),
    engine: new THREE.MeshBasicMaterial({ color: 0x8a8f9a, toneMapped: false }),
  };
  patchRim(mats.hull, U, C.cyan, 3.0, 0.30, true);
  patchRim(mats.hullMid, U, C.cyan, 3.2, 0.18, true);
  patchRim(mats.hullDark, U, C.violet, 3.4, 0.12, false);
  patchRim(mats.frame, U, C.cyan, 2.8, 0.30, false);
  patchRim(mats.trim, U, C.white, 2.6, 0.22, false);
  patchRim(mats.glass, U, C.cyan, 2.0, 0.5, false);
  patchRim(mats.canopy, U, C.cyan, 2.2, 0.35, false);
  ["neonCyan", "neonMagenta", "neonAmber", "neonGreen", "neonRed", "neonViolet", "whiteGlow"].forEach(function (k) {
    patchBasic(mats[k], U, "neon", NEON_FRAG);
  });
  patchBasic(mats.engine, U, "engine", ENGINE_FRAG);
  return mats;
}

/* ================================ ShipC ================================== */
class ShipC {
  constructor(options = {}) {
    this.SHIELDMAX = options.SHIELDMAX ?? 120;
    const GJ = (typeof window !== "undefined" && window.GJ) ? window.GJ : (root && root.GJ) || null;
    const CargoA = (GJ && GJ.get && GJ.get("CargoA")) || (root && root.CargoA);
    this.cargo = CargoA ? new CargoA() : { items: [], capacity: 24, add() {}, remove() {} };
    this.shield = options.shield ?? this.SHIELDMAX;
    this.fuel = options.fuel ?? 100;
    this.speed = options.speed ?? 0;
    this.maxSpeed = options.maxSpeed ?? 54;
    this.minSpeed = options.minSpeed ?? -18;
    this.angVel = options.angVel ?? { pitch: 0, yaw: 0, roll: 0 };
    this.THR = options.THR ?? { accel: 5.2, brake: 0.28, drag: 0.12 };
    this.ROT = options.ROT ?? { accel: 2.8, damping: 2.3, maxPitch: 1.05, maxYaw: 0.95, maxRoll: 1.35 };
    this.TUNING = options.TUNING ?? { fuel_rate: 0.0017, fuel_hyper: 2.2, fuel_hyper_min: 5 };
    const Settings = (GJ && GJ.get && GJ.get("Settings")) || (root && root.Settings);
    if (Settings && !Settings.isSpawnEnemies) this.TUNING.fuel_rate = 0;
    this.load();
  }
  load() {}
  save() {}
  reset() {
    this.speed = 0;
    this.shield = this.SHIELDMAX;
    this.fuel = 100;
    this.angVel.pitch = 0; this.angVel.yaw = 0; this.angVel.roll = 0;
  }
  tradeOn(star, credits) {
    const GJ = (typeof window !== "undefined" && window.GJ) ? window.GJ : (root && root.GJ) || null;
    const TRADE = (GJ && GJ.get && GJ.get("TRADE")) || (root && root.TRADE);
    if (!TRADE) return;
    TRADE.introStation();
    TRADE.dock(this.cargo, credits);
  }
  tradeOut() {
    const GJ = (typeof window !== "undefined" && window.GJ) ? window.GJ : (root && root.GJ) || null;
    const TRADE = (GJ && GJ.get && GJ.get("TRADE")) || (root && root.TRADE);
    if (!TRADE) return;
    this.credits = TRADE.getCredits();
    TRADE.undock();
  }

  makePlayerShip() {
    const group = new THREE.Group();
    group.name = "ShipC_player";
    const U = makeShipUniforms();
    const env = makeEnvTexture();
    const mats = makeMaterials(U, env);
    const GC = new Map();
    function geo(key, make) {
      if (!GC.has(key)) GC.set(key, make());
      return GC.get(key);
    }
    function addMesh(parent, geometry, material, x, y, z, rx, ry, rz) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x || 0, y || 0, z || 0);
      if (rx || ry || rz) mesh.rotation.set(rx || 0, ry || 0, rz || 0);
      parent.add(mesh);
      return mesh;
    }
    function addBox(parent, w, h, d, material, x, y, z, rx, ry, rz) {
      return addMesh(parent, geo("B" + w + "|" + h + "|" + d, function () { return new THREE.BoxGeometry(w, h, d); }), material, x, y, z, rx, ry, rz);
    }
    function addCyl(parent, rT, rB, h, seg, material, x, y, z, rx, ry, rz) {
      return addMesh(parent, geo("C" + rT + "|" + rB + "|" + h + "|" + seg, function () { return new THREE.CylinderGeometry(rT, rB, h, seg); }), material, x, y, z, rx, ry, rz);
    }
    function addSphere(parent, r, ws, hs, material, x, y, z) {
      return addMesh(parent, geo("S" + r + "|" + ws + "|" + hs, function () { return new THREE.SphereGeometry(r, ws, hs); }), material, x, y, z);
    }
    function addTorus(parent, r, t, rs, ts, material, x, y, z, rx, ry, rz) {
      return addMesh(parent, geo("T" + r + "|" + t + "|" + rs + "|" + ts, function () { return new THREE.TorusGeometry(r, t, rs, ts); }), material, x, y, z, rx, ry, rz);
    }
    function addTube(parent, points, radius, material, tubularSegments, radialSegments) {
      const vectors = points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
      const curve = new THREE.CatmullRomCurve3(vectors);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegments || 24, radius, radialSegments || 6, false), material);
      parent.add(mesh);
      return mesh;
    }
    function addScreen(parent, texture, w, h, frameMaterial, x, y, z, rx, ry, rz, accentMaterial) {
      const g = new THREE.Group();
      addBox(g, w + 0.09, h + 0.07, 0.028, frameMaterial, 0, 0, 0);
      const faceMat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
      patchBasic(faceMat, U, "screen", SCREEN_FRAG, { replaceMap: true });
      const face = new THREE.Mesh(geo("P" + w + "|" + h, function () { return new THREE.PlaneGeometry(w, h); }), faceMat);
      face.position.z = 0.022;
      g.add(face);
      if (accentMaterial) {
        addBox(g, w * 0.94, 0.009, 0.012, accentMaterial, 0, -h / 2 - 0.06, 0.02);
        addBox(g, w * 0.94, 0.009, 0.012, accentMaterial, 0, h / 2 + 0.06, 0.02);
      }
      g.position.set(x, y, z);
      g.rotation.set(rx || 0, ry || 0, rz || 0);
      parent.add(g);
      return g;
    }
    function addSign(parent, texture, w, h, x, y, z, ry) {
      const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, transparent: true, side: THREE.DoubleSide });
      return addMesh(parent, geo("P" + w + "|" + h, function () { return new THREE.PlaneGeometry(w, h); }), material, x, y, z, 0, ry || 0, 0);
    }
    const animated = { holo: null, drone: null, glows: [] };
    const glowTexCache = {};
    function glowSprite(parent, hex, scale, x, y, z, opacity, engine) {
      if (!glowTexCache[hex]) glowTexCache[hex] = makeGlowTexture(hex);
      const sm = new THREE.SpriteMaterial({
        map: glowTexCache[hex], color: 0xffffff, transparent: true,
        opacity: opacity == null ? 0.3 : opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const s = new THREE.Sprite(sm);
      s.position.set(x, y, z);
      s.scale.set(scale, scale, 1);
      s.userData.base = scale;
      s.userData.baseOp = s.material.opacity;
      s.userData.ph = Math.random() * TAU;
      s.userData.engine = !!engine;
      parent.add(s);
      animated.glows.push(s);
      return s;
    }

    /* textures */
    const hazardTex = makeTexture(256, 64, paintHazard);
    hazardTex.wrapS = THREE.RepeatWrapping; hazardTex.wrapT = THREE.RepeatWrapping;
    hazardTex.repeat.set(1.4, 1);
    mats.hazard = new THREE.MeshBasicMaterial({ map: hazardTex, toneMapped: false, side: THREE.DoubleSide });
    const flightTex = makeTexture(1024, 448, paintFlight);
    const systemsTex = makeTexture(768, 384, paintSystems);
    const navTex = makeTexture(768, 384, paintNav);
    const livingTex = makeTexture(512, 288, paintLiving);
    const airlockTex = makeTexture(768, 384, paintAirlock);
    const posterTex = makeTexture(256, 384, paintPoster);
    const dialTex = makeTexture(128, 128, paintDial);
    const hudTex = makeTexture(512, 288, paintHUD);
    function signTex(text, sub, accent, code) {
      return makeTexture(512, 128, function (ctx, w, h) { paintSign(ctx, w, h, text, sub, accent, code); });
    }
    const signLivingTex = signTex("LIVING DECK", "CREW QUARTERS // DECK 01", HEX.magenta, "D-01");
    const signCargoTex = signTex("CARGO BAY", "FREIGHT LOCK // DECK 02", HEX.amber, "D-02");
    const signAirlockTex = signTex("AIRLOCK", "EVA HATCH // DECK 03", HEX.red, "D-03");
    const signCockpitTex = signTex("COCKPIT", "FLIGHT DECK // DECK 00", HEX.cyan, "D-00");

    /* ------------------------------- floor ------------------------------- */
    const floorGroup = new THREE.Group(); floorGroup.name = "ShipC_floor"; group.add(floorGroup);
    const floorBase = addBox(floorGroup, 4.16, 0.16, 17.4, mats.hullDark, 0, -1.32, 6.0);
    floorBase.receiveShadow = true;
    addBox(floorGroup, 1.1, 0.025, 16.9, mats.panelSoft, 0, -1.225, 6.0);
    for (let z = -2.1; z <= 14.1; z += 1.3) addBox(floorGroup, 3.92, 0.03, 0.05, mats.frame, 0, -1.215, z);
    addBox(floorGroup, 0.06, 0.025, 16.8, mats.neonCyan, -1.72, -1.21, 6.0);
    addBox(floorGroup, 0.06, 0.025, 16.8, mats.neonMagenta, 1.72, -1.21, 6.0);
    addBox(floorGroup, 0.035, 0.025, 16.6, mats.neonViolet, -0.58, -1.208, 6.0);
    addBox(floorGroup, 0.035, 0.025, 16.6, mats.neonViolet, 0.58, -1.208, 6.0);
    for (let i = 0; i < 7; i++) {
      addBox(floorGroup, 0.65, 0.028, 0.72, i % 2 ? mats.panel : mats.panelSoft, -1.0, -1.205, -1.2 + i * 0.82);
      addBox(floorGroup, 0.65, 0.028, 0.72, i % 2 ? mats.panelSoft : mats.panel, 1.0, -1.205, -1.2 + i * 0.82);
    }
    addBox(floorGroup, 1.3, 0.03, 0.09, mats.neonMagenta, 0, -1.205, 6.9);
    addBox(floorGroup, 1.3, 0.03, 0.09, mats.neonAmber, 0, -1.205, 10.9);
    addBox(floorGroup, 1.3, 0.03, 0.09, mats.neonRed, 0, -1.205, 14.0);
    [[6.4, mats.neonMagenta], [10.4, mats.neonAmber], [13.5, mats.neonRed]].forEach(function (cfg) {
      for (let i = 0; i < 3; i++) {
        const zz = cfg[0] + i * 0.16;
        addBox(floorGroup, 0.3, 0.02, 0.045, cfg[1], -0.13, -1.204, zz, 0, 0.6, 0);
        addBox(floorGroup, 0.3, 0.02, 0.045, cfg[1], 0.13, -1.204, zz, 0, -0.6, 0);
      }
    });

    /* ------------------------------ ceiling ------------------------------ */
    const ceilingGroup = new THREE.Group(); ceilingGroup.name = "ShipC_ceiling"; group.add(ceilingGroup);
    addBox(ceilingGroup, 0.18, 0.2, 17.1, mats.frame, -1.88, 1.57, 6.0);
    addBox(ceilingGroup, 0.18, 0.2, 17.1, mats.frame, 1.88, 1.57, 6.0);
    addBox(ceilingGroup, 0.16, 0.22, 17.2, mats.hullMid, 0, 1.68, 6.0);
    for (let z = -2.0; z <= 14.2; z += 1.55) {
      addBox(ceilingGroup, 3.78, 0.14, 0.16, mats.frame, 0, 1.58, z);
      addBox(ceilingGroup, 0.34, 0.05, 0.1, mats.neonCyan, -1.65, 1.50, z + 0.35);
      addBox(ceilingGroup, 0.34, 0.05, 0.1, mats.neonMagenta, 1.65, 1.50, z + 0.35);
    }
    for (let z = 2.55; z <= 13.8; z += 1.15) {
      addBox(ceilingGroup, 3.0, 0.025, 1.02, mats.glass, 0, 1.63, z);
      addBox(ceilingGroup, 3.05, 0.05, 0.08, mats.trimDark, 0, 1.64, z - 0.56);
    }
    addBox(ceilingGroup, 0.06, 0.035, 16.7, mats.neonCyan, -1.62, 1.52, 6.0);
    addBox(ceilingGroup, 0.06, 0.035, 16.7, mats.neonMagenta, 1.62, 1.52, 6.0);
    addCyl(ceilingGroup, 0.045, 0.045, 16.6, 8, mats.trimDark, -1.78, 1.44, 6.0, PI / 2, 0, 0);
    addCyl(ceilingGroup, 0.045, 0.045, 16.6, 8, mats.trimDark, 1.78, 1.44, 6.0, PI / 2, 0, 0);
    addBox(ceilingGroup, 1.05, 0.035, 0.13, mats.whiteGlow, 0, 1.49, 4.75);
    addBox(ceilingGroup, 1.05, 0.035, 0.13, mats.neonAmber, 0, 1.49, 8.85);
    addBox(ceilingGroup, 0.9, 0.035, 0.13, mats.neonRed, 0, 1.49, 12.55);
    glowSprite(ceilingGroup, HEX.white, 1.5, 0, 1.4, 4.75, 0.14);
    glowSprite(ceilingGroup, HEX.amber, 1.5, 0, 1.4, 8.85, 0.14);
    glowSprite(ceilingGroup, HEX.red, 1.3, 0, 1.4, 12.55, 0.13);

    /* ------------------------------- walls ------------------------------- */
    const wallLGroup = new THREE.Group(); wallLGroup.name = "ShipC_wall_L"; group.add(wallLGroup);
    const wallRGroup = new THREE.Group(); wallRGroup.name = "ShipC_wall_R"; group.add(wallRGroup);
    function buildSideWall(wall, side) {
      const x = side * 2.05;
      for (let i = 0; i < 10; i++) {
        const z = -2.15 + i * 1.67;
        const mat = i % 3 === 0 ? mats.hullMid : (i % 3 === 1 ? mats.panel : mats.panelSoft);
        const p = addBox(wall, 0.12, 1.6, 1.56, mat, x, -0.38, z + 0.78);
        p.receiveShadow = true;
        addBox(wall, 0.05, 0.1, 1.42, mats.frame, x - side * 0.08, 0.34, z + 0.78);
        addBox(wall, 0.035, 0.035, 1.28, i % 2 ? mats.neonCyan : mats.neonMagenta, x - side * 0.105, 0.29, z + 0.78);
        addBox(wall, 0.19, 2.92, 0.13, mats.hull, x + side * 0.06, -0.28, z);
        addBox(wall, 0.26, 0.1, 1.35, mats.hullDark, x + side * 0.02, -1.12, z + 0.78);
        addBox(wall, 0.08, 1.0, 0.08, mats.trimDark, x - side * 0.04, -0.12, z + 0.1);
        addBox(wall, 0.08, 1.0, 0.08, mats.trimDark, x - side * 0.04, -0.12, z + 1.46);
        addBox(wall, 0.025, 1.02, 1.4, mats.glass, x, 0.92, z + 0.78);
        addBox(wall, 0.09, 0.08, 1.52, mats.frame, x, 0.41, z + 0.78);
        addBox(wall, 0.09, 0.08, 1.52, mats.frame, x, 1.43, z + 0.78);
        if (i % 3 === 1) {
          addTorus(wall, 0.14, 0.02, 8, 20, mats.trimDark, x - side * 0.09, -0.62, z + 0.78, 0, PI / 2, 0);
          for (let s = -1; s <= 1; s++) addBox(wall, 0.02, 0.2, 0.03, mats.trimDark, x - side * 0.09, -0.62, z + 0.78 + s * 0.07);
        }
        if (i % 2 === 0) {
          for (let l = 0; l < 3; l++) {
            addBox(wall, 0.02, 0.02, 0.02, l === 1 ? mats.neonGreen : mats.neonCyan, x - side * 0.1, -0.95, z + 0.4 + l * 0.09);
          }
        }
      }
      addCyl(wall, 0.035, 0.035, 16.6, 8, mats.trimDark, x - side * 0.15, -0.83, 6.0, PI / 2, 0, 0);
      addCyl(wall, 0.022, 0.022, 16.5, 7, mats.trim, x - side * 0.18, -0.68, 6.0, PI / 2, 0, 0);
      addCyl(wall, 0.05, 0.05, 4.8, 8, mats.trimDark, x - side * 0.14, 0.05, 4.1, PI / 2, 0, 0);
      addCyl(wall, 0.04, 0.04, 4.2, 8, mats.trimDark, x - side * 0.14, 0.05, 9.1, PI / 2, 0, 0);
      for (let z = 2.0; z <= 12.0; z += 2.5) {
        addTorus(wall, 0.055, 0.014, 6, 14, mats.trim, x - side * 0.14, 0.05, z, 0, 0, 0);
      }
      for (let z = -1.0; z <= 13.5; z += 2.4) addBox(wall, 0.06, 0.05, 0.22, mats.neonCyan, x - side * 0.12, 0.62, z);
    }
    buildSideWall(wallLGroup, -1);
    buildSideWall(wallRGroup, 1);

    /* ------------------------------ cockpit ------------------------------ */
    const cockpitGroup = new THREE.Group(); cockpitGroup.name = "ShipC_cockpit"; group.add(cockpitGroup);
    const dashShape = new THREE.Shape();
    dashShape.moveTo(-2.0, -1.14); dashShape.lineTo(-2.0, -0.58);
    dashShape.lineTo(-1.42, -0.49); dashShape.lineTo(-0.78, -0.41);
    dashShape.lineTo(-0.32, -0.36); dashShape.lineTo(0.32, -0.36);
    dashShape.lineTo(0.78, -0.41); dashShape.lineTo(1.42, -0.49);
    dashShape.lineTo(2.0, -0.58); dashShape.lineTo(2.0, -1.14);
    dashShape.closePath();
    const dashGeo = new THREE.ExtrudeGeometry(dashShape, { depth: 0.54, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2, curveSegments: 8 });
    dashGeo.translate(0, 0, -1.88);
    cockpitGroup.add(new THREE.Mesh(dashGeo, mats.panel));
    addBox(cockpitGroup, 2.3, 0.04, 0.28, mats.hullMid, 0, -0.4, -1.35);
    addTube(cockpitGroup, [
      [-1.98, -0.575, -1.34], [-1.42, -0.485, -1.36], [-0.78, -0.405, -1.375],
      [-0.32, -0.35, -1.38], [0, -0.345, -1.38], [0.32, -0.35, -1.38],
      [0.78, -0.405, -1.375], [1.42, -0.485, -1.36], [1.98, -0.575, -1.34],
    ], 0.028, mats.frame, 40, 7);
    addTube(cockpitGroup, [
      [-1.7, -0.56, -1.335], [-1.1, -0.47, -1.355], [-0.5, -0.39, -1.37],
      [0, -0.36, -1.375], [0.5, -0.39, -1.37], [1.1, -0.47, -1.355], [1.7, -0.56, -1.335],
    ], 0.011, mats.neonMagenta, 32, 5);
    addScreen(cockpitGroup, flightTex, 0.98, 0.427, mats.frame, 0, -0.545, -1.225, -0.42, 0, 0, mats.neonCyan);
    addScreen(cockpitGroup, systemsTex, 0.56, 0.28, mats.frame, -0.94, -0.6, -1.2, -0.42, 0.31, 0.04, mats.neonMagenta);
    addScreen(cockpitGroup, navTex, 0.56, 0.28, mats.frame, 0.94, -0.6, -1.2, -0.42, -0.31, -0.04, mats.neonAmber);
    for (let i = 0; i < 7; i++) {
      const x = 0.82 + i * 0.055;
      const led = i % 3 === 0 ? mats.neonMagenta : (i % 3 === 1 ? mats.neonCyan : mats.neonGreen);
      addBox(cockpitGroup, 0.024, 0.014, 0.012, led, x, -0.82, -1.29);
      addBox(cockpitGroup, 0.024, 0.014, 0.012, led, -x, -0.82, -1.29);
    }
    for (let s = -1; s <= 1; s += 2) {
      const consoleGroup = new THREE.Group();
      consoleGroup.position.set(s * 1.28, -0.83, -1.0);
      consoleGroup.rotation.y = -s * 0.68;
      cockpitGroup.add(consoleGroup);
      addBox(consoleGroup, 0.52, 0.12, 0.54, mats.hullDark, 0, 0, 0);
      addBox(consoleGroup, 0.48, 0.04, 0.48, mats.hullMid, 0, 0.075, -0.01);
      addScreen(consoleGroup, s < 0 ? systemsTex : navTex, 0.34, 0.17, mats.frame, 0, 0.14, -0.04, -0.58, 0, 0, s < 0 ? mats.neonMagenta : mats.neonAmber);
      addBox(consoleGroup, 0.4, 0.018, 0.07, mats.trimDark, 0, 0.135, 0.2);
      for (let i = 0; i < 4; i++) {
        addBox(consoleGroup, 0.035, 0.018, 0.028, i % 2 ? mats.neonCyan : mats.neonMagenta, -0.12 + i * 0.08, 0.14, 0.21, -0.3, 0, 0);
      }
      if (s < 0) {
        addBox(consoleGroup, 0.1, 0.04, 0.16, mats.hullDark, -0.16, 0.1, 0.05);
        addCyl(consoleGroup, 0.014, 0.018, 0.18, 8, mats.trimDark, -0.16, 0.18, 0.02, -0.5, 0, 0);
        addSphere(consoleGroup, 0.032, 10, 8, mats.neonAmber, -0.16, 0.26, -0.02);
      } else {
        for (let i = 0; i < 3; i++) {
          addCyl(consoleGroup, 0.012, 0.012, 0.05, 6, mats.trim, 0.14, 0.12, -0.05 + i * 0.09, 0.4, 0, 0);
          addBox(consoleGroup, 0.02, 0.012, 0.02, i === 1 ? mats.neonRed : mats.neonGreen, 0.14, 0.15, -0.05 + i * 0.09);
        }
      }
    }
    const overhead = addBox(cockpitGroup, 0.9, 0.05, 0.36, mats.panel, 0, 1.3, -0.5, 0.42, 0, 0);
    overhead.receiveShadow = true;
    for (let i = 0; i < 8; i++) {
      addBox(cockpitGroup, 0.03, 0.014, 0.02, i % 3 ? mats.neonCyan : mats.neonAmber, -0.32 + i * 0.09, 1.27, -0.36, 0.42, 0, 0);
    }
    const yokeGroup = new THREE.Group();
    yokeGroup.position.set(0, -0.73, -1.02);
    cockpitGroup.add(yokeGroup);
    addCyl(yokeGroup, 0.045, 0.055, 0.24, 10, mats.hullDark, 0, -0.02, 0);
    addSphere(yokeGroup, 0.075, 12, 10, mats.hullMid, 0, 0.11, 0);
    addBox(yokeGroup, 0.72, 0.055, 0.1, mats.hullDark, 0, 0.16, -0.02);
    const dialMat = new THREE.MeshBasicMaterial({ map: dialTex, toneMapped: false });
    patchBasic(dialMat, U, "screen", SCREEN_FRAG, { replaceMap: true });
    addMesh(yokeGroup, geo("P0.08|0.08", function () { return new THREE.PlaneGeometry(0.08, 0.08); }), dialMat, 0, 0.16, 0.031);
    for (let s = -1; s <= 1; s += 2) {
      addBox(yokeGroup, 0.18, 0.1, 0.13, mats.hullMid, s * 0.37, 0.16, -0.02, 0, 0, s * 0.12);
      addBox(yokeGroup, 0.09, 0.025, 0.04, s < 0 ? mats.neonMagenta : mats.neonCyan, s * 0.37, 0.21, -0.02);
      addCyl(yokeGroup, 0.03, 0.03, 0.16, 8, mats.trimDark, s * 0.37, 0.26, -0.02);
      for (let f = 0; f < 3; f++) addSphere(yokeGroup, 0.016, 8, 6, mats.rubber, s * 0.37, 0.24 + f * 0.035, 0.045);
      addSphere(yokeGroup, 0.018, 8, 6, s < 0 ? mats.neonRed : mats.neonGreen, s * 0.37, 0.345, -0.02);
    }
    addBox(cockpitGroup, 0.16, 0.02, 0.22, mats.trimDark, -0.18, -1.12, -1.05, -0.6, 0, 0);
    addBox(cockpitGroup, 0.16, 0.02, 0.22, mats.trimDark, 0.18, -1.12, -1.05, -0.6, 0, 0);
    /* holographic nav globe */
    const holoGroup = new THREE.Group();
    holoGroup.position.set(0, -0.15, -1.02);
    holoGroup.userData.baseY = -0.15;
    cockpitGroup.add(holoGroup);
    addCyl(cockpitGroup, 0.05, 0.065, 0.03, 12, mats.hullDark, 0, -0.335, -1.02);
    addTorus(cockpitGroup, 0.05, 0.008, 6, 16, mats.neonCyan, 0, -0.32, -1.02, PI / 2, 0, 0);
    const holoMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uColor: { value: new THREE.Color(C.cyan) } },
      vertexShader: [
        "varying vec3 vN; varying vec3 vP; varying vec3 vV;",
        "void main(){",
        " vN = normalize(normalMatrix * normal); vP = position;",
        " vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz;",
        " gl_Position = projectionMatrix * mv; }",
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime; uniform vec3 uColor;",
        "varying vec3 vN; varying vec3 vP; varying vec3 vV;",
        "void main(){",
        " float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.8);",
        " float lat = 0.5 + 0.5 * sin(vP.y * 140.0 - uTime * 4.0);",
        " float lon = 0.5 + 0.5 * sin(atan(vP.z, vP.x) * 10.0 + uTime * 1.5);",
        " float a = (fr * 0.85 + lat * lon * 0.22 + 0.05) * (0.9 + 0.1 * sin(uTime * 31.0));",
        " gl_FragColor = vec4(uColor * (1.2 + fr * 1.8), a * 0.8); }",
      ].join("\n"),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const holoSphere = new THREE.Mesh(geo("HS", function () { return new THREE.SphereGeometry(0.085, 24, 16); }), holoMat);
    holoGroup.add(holoSphere);
    const holoEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.085, 1)),
      new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, toneMapped: false })
    );
    holoGroup.add(holoEdges);
    addTorus(holoGroup, 0.11, 0.004, 6, 24, mats.neonCyan, 0, -0.02, 0, PI / 2.3, 0, 0);
    glowSprite(holoGroup, HEX.cyan, 0.34, 0, 0, 0, 0.22);
    animated.holo = holoGroup;
    /* HUD combiner */
    const hudGroup = new THREE.Group(); hudGroup.name = "ShipC_hud"; cockpitGroup.add(hudGroup);
    const hudMat = new THREE.MeshBasicMaterial({
      map: hudTex, transparent: true, opacity: 0.55, toneMapped: false,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    patchBasic(hudMat, U, "hud", HUD_FRAG, { replaceMap: true });
    addMesh(hudGroup, geo("P0.5|0.28", function () { return new THREE.PlaneGeometry(0.5, 0.28); }), hudMat, 0, 0.04, -0.95, -0.06, 0, 0);
    addBox(hudGroup, 0.06, 0.02, 0.04, mats.hullDark, 0, -0.12, -0.93);
    addBox(hudGroup, 0.02, 0.14, 0.015, mats.trimDark, 0, -0.05, -0.945, -0.06, 0, 0);

    /* ------------------------------- canopy ------------------------------ */
    const canopyGroup = new THREE.Group(); canopyGroup.name = "ShipC_canopy"; group.add(canopyGroup);
    const glass = new THREE.Mesh(geo("canopy", function () { return new THREE.SphereGeometry(3.55, 36, 20); }), mats.canopy);
    glass.position.set(0, 0.02, 0.3);
    glass.renderOrder = 5;
    canopyGroup.add(glass);
    for (let s = -1; s <= 1; s += 2) {
      addTube(canopyGroup, [
        [s * 1.75, -0.62, -1.3], [s * 1.68, -0.1, -1.62], [s * 1.55, 0.45, -1.9],
        [s * 1.35, 0.96, -2.12], [s * 1.1, 1.22, -2.18],
      ], 0.05, mats.frame, 26, 7);
      addTube(canopyGroup, [
        [s * 1.72, -0.56, -1.34], [s * 1.64, -0.06, -1.65], [s * 1.51, 0.47, -1.93],
        [s * 1.31, 0.94, -2.15], [s * 1.07, 1.18, -2.2],
      ], 0.012, s < 0 ? mats.neonMagenta : mats.neonCyan, 22, 5);
      addTube(canopyGroup, [
        [s * 1.8, -0.7, -1.36], [s * 2.02, -0.6, -1.05], [s * 2.18, -0.54, -0.62],
      ], 0.06, mats.hullMid, 16, 6);
    }
    addTube(canopyGroup, [
      [-1.1, 1.22, -2.18], [-0.58, 1.38, -2.25], [0, 1.46, -2.28], [0.58, 1.38, -2.25], [1.1, 1.22, -2.18],
    ], 0.045, mats.frame, 30, 7);
    addTube(canopyGroup, [
      [-0.88, 1.16, -2.21], [-0.46, 1.29, -2.27], [0, 1.34, -2.29], [0.46, 1.29, -2.27], [0.88, 1.16, -2.21],
    ], 0.012, mats.neonCyan, 26, 5);
    addBox(canopyGroup, 0.18, 0.04, 0.09, mats.hullDark, 0, 1.42, -2.26);
    addBox(canopyGroup, 0.07, 0.018, 0.022, mats.neonMagenta, 0, 1.39, -2.2);

    /* -------------------------------- nose ------------------------------- */
    const noseGroup = new THREE.Group(); noseGroup.name = "ShipC_nose"; group.add(noseGroup);
    const noseGeo = new THREE.CylinderGeometry(0.03, 1.1, 3.2, 4, 1);
    noseGeo.rotateY(PI / 4); noseGeo.rotateX(-PI / 2);
    const nose = new THREE.Mesh(noseGeo, mats.hull);
    nose.scale.set(1.35, 0.42, 1);
    nose.position.set(0, -0.78, -2.9);
    nose.castShadow = true;
    noseGroup.add(nose);
    addTube(noseGroup, [[0, -0.565, -1.35], [0, -0.655, -2.9], [0, -0.755, -4.4]], 0.012, mats.neonCyan, 16, 5);
    addSphere(noseGroup, 0.09, 12, 10, mats.neonCyan, 0, -0.82, -3.55);
    addTorus(noseGroup, 0.1, 0.018, 8, 18, mats.trim, 0, -0.82, -3.55, PI / 2, 0, 0);
    glowSprite(noseGroup, HEX.cyan, 0.5, 0, -0.82, -3.6, 0.25);
    addBox(noseGroup, 0.12, 0.03, 0.06, mats.whiteGlow, -0.5, -0.95, -2.6);
    addBox(noseGroup, 0.12, 0.03, 0.06, mats.whiteGlow, 0.5, -0.95, -2.6);
    addBox(noseGroup, 0.05, 0.1, 1.6, mats.hullMid, -0.62, -0.72, -2.2, 0, 0.12, 0);
    addBox(noseGroup, 0.05, 0.1, 1.6, mats.hullMid, 0.62, -0.72, -2.2, 0, -0.12, 0);

    /* ------------------------------- chair ------------------------------- */
    const chairGroup = new THREE.Group(); chairGroup.name = "ShipC_chair";
    chairGroup.position.set(0, -0.7, 0.72);
    group.add(chairGroup);
    addBox(chairGroup, 0.1, 0.04, 1.1, mats.trimDark, -0.3, -0.68, 0);
    addBox(chairGroup, 0.1, 0.04, 1.1, mats.trimDark, 0.3, -0.68, 0);
    addCyl(chairGroup, 0.28, 0.34, 0.16, 18, mats.hullDark, 0, -0.62, 0);
    addCyl(chairGroup, 0.075, 0.09, 0.46, 12, mats.trimDark, 0, -0.36, 0);
    addTorus(chairGroup, 0.16, 0.018, 8, 20, mats.neonMagenta, 0, -0.57, 0, PI / 2, 0, 0);
    addBox(chairGroup, 0.76, 0.15, 0.68, mats.cushionDark, 0, -0.12, -0.02);
    addBox(chairGroup, 0.68, 0.08, 0.6, mats.cushion, 0, -0.03, -0.03);
    addBox(chairGroup, 0.1, 0.1, 0.6, mats.cushionDark, -0.36, 0.0, -0.02);
    addBox(chairGroup, 0.1, 0.1, 0.6, mats.cushionDark, 0.36, 0.0, -0.02);
    addBox(chairGroup, 0.76, 0.86, 0.16, mats.cushionDark, 0, 0.35, 0.34, -0.13, 0, 0);
    addBox(chairGroup, 0.6, 0.64, 0.06, mats.cushion, 0, 0.38, 0.42, -0.13, 0, 0);
    addBox(chairGroup, 0.05, 0.6, 0.02, mats.neonViolet, -0.2, 0.38, 0.455, -0.13, 0, 0);
    addBox(chairGroup, 0.05, 0.6, 0.02, mats.neonViolet, 0.2, 0.38, 0.455, -0.13, 0, 0);
    addBox(chairGroup, 0.46, 0.24, 0.14, mats.cushionDark, 0, 0.88, 0.46, -0.13, 0, 0);
    addBox(chairGroup, 0.12, 0.2, 0.12, mats.cushionDark, -0.26, 0.86, 0.45, -0.13, 0.35, 0);
    addBox(chairGroup, 0.12, 0.2, 0.12, mats.cushionDark, 0.26, 0.86, 0.45, -0.13, -0.35, 0);
    addBox(chairGroup, 0.34, 0.12, 0.04, mats.neonMagenta, 0, 0.9, 0.535, -0.13, 0, 0);
    addBox(chairGroup, 0.56, 0.1, 0.12, mats.hullDark, 0, 0.74, 0.34, -0.13, 0, 0);
    for (let s = -1; s <= 1; s += 2) {
      addBox(chairGroup, 0.1, 0.1, 0.58, mats.hullMid, s * 0.44, 0.08, 0.02);
      addBox(chairGroup, 0.08, 0.3, 0.12, mats.hullDark, s * 0.47, 0.22, -0.22);
      addTube(chairGroup, [[s * 0.3, 0.63, 0.37], [s * 0.38, 0.22, 0.08], [s * 0.3, -0.05, -0.16]], 0.018, mats.neonCyan, 16, 5);
      addTube(chairGroup, [[s * 0.22, 0.72, 0.4], [s * 0.14, 0.3, 0.12], [s * 0.05, -0.06, -0.1]], 0.024, mats.rubber, 16, 6);
      addBox(chairGroup, 0.06, 0.05, 0.03, mats.neonAmber, s * 0.1, 0.12, 0.02);
    }
    addTube(chairGroup, [[-0.3, 0.55, 0.32], [-0.18, 0.14, 0.18], [0, -0.04, 0.04], [0.18, 0.14, 0.18], [0.3, 0.55, 0.32]], 0.02, mats.rubber, 24, 6);
    addBox(chairGroup, 0.16, 0.04, 0.16, mats.neonCyan, -0.47, 0.38, -0.22);
    addBox(chairGroup, 0.16, 0.04, 0.16, mats.neonMagenta, 0.47, 0.38, -0.22);

    /* ------------------------------- living ------------------------------ */
    const livingGroup = new THREE.Group(); livingGroup.name = "ShipC_living"; group.add(livingGroup);
    addBox(livingGroup, 1.0, 0.18, 2.05, mats.hullDark, -1.44, -0.72, 4.85);
    addBox(livingGroup, 0.94, 0.16, 1.95, mats.cushion, -1.42, -0.57, 4.85);
    addBox(livingGroup, 0.72, 0.12, 0.42, mats.panelSoft, -1.42, -0.46, 3.98);
    addBox(livingGroup, 0.5, 0.09, 0.28, mats.cushionDark, -1.42, -0.44, 4.05);
    addBox(livingGroup, 0.9, 0.16, 0.7, mats.cushionDark, -1.42, -0.47, 5.66);
    addBox(livingGroup, 0.92, 0.02, 0.85, mats.panelSoft, -1.42, -0.475, 5.2);
    addBox(livingGroup, 0.92, 0.015, 0.04, mats.neonViolet, -1.42, -0.462, 4.8);
    addBox(livingGroup, 1.0, 0.06, 2.0, mats.trimDark, -1.44, -0.81, 4.85);
    addBox(livingGroup, 0.04, 0.03, 1.8, mats.neonMagenta, -0.93, -0.79, 4.85);
    addBox(livingGroup, 0.72, 0.06, 0.8, mats.hullMid, -1.42, 0.66, 4.85);
    addBox(livingGroup, 0.62, 0.02, 0.68, mats.whiteGlow, -1.42, 0.62, 4.85);
    addBox(livingGroup, 0.85, 0.08, 1.3, mats.hullDark, 1.3, -0.36, 4.9);
    addBox(livingGroup, 0.78, 0.04, 1.2, mats.panelSoft, 1.3, -0.31, 4.9);
    addCyl(livingGroup, 0.035, 0.04, 0.85, 8, mats.trimDark, 0.96, -0.82, 4.4);
    addCyl(livingGroup, 0.035, 0.04, 0.85, 8, mats.trimDark, 1.64, -0.82, 4.4);
    addCyl(livingGroup, 0.035, 0.04, 0.85, 8, mats.trimDark, 0.96, -0.82, 5.4);
    addCyl(livingGroup, 0.035, 0.04, 0.85, 8, mats.trimDark, 1.64, -0.82, 5.4);
    addCyl(livingGroup, 0.035, 0.03, 0.07, 10, mats.trim, 1.05, -0.25, 4.6);
    addTorus(livingGroup, 0.028, 0.007, 6, 12, mats.trim, 1.09, -0.24, 4.6, 0, 0, PI / 2);
    addCyl(livingGroup, 0.05, 0.06, 0.06, 10, mats.hullMid, 1.5, -0.26, 5.2);
    [[0, 0.07, 0], [0.035, 0.1, 0.02], [-0.03, 0.1, -0.02]].forEach(function (p) {
      addSphere(livingGroup, 0.032, 8, 6, mats.neonGreen, 1.5 + p[0], -0.26 + p[1], 5.2 + p[2]);
    });
    glowSprite(livingGroup, HEX.green, 0.3, 1.5, -0.15, 5.2, 0.2);
    addScreen(livingGroup, livingTex, 0.54, 0.3, mats.frame, 1.22, 0.08, 4.55, -0.1, -1.05, 0, mats.neonMagenta);
    addBox(livingGroup, 0.08, 0.06, 0.08, mats.neonCyan, 1.22, 0.31, 4.55);
    addCyl(livingGroup, 0.025, 0.025, 0.45, 8, mats.trimDark, 1.22, 0.31, 4.55);
    [[3.85, mats.neonCyan], [5.95, mats.neonMagenta]].forEach(function (cfg) {
      addBox(livingGroup, 0.58, 1.36, 0.12, mats.hullMid, 1.93, -0.5, cfg[0]);
      addBox(livingGroup, 0.5, 1.22, 0.04, mats.panel, 1.87, -0.5, cfg[0]);
      addBox(livingGroup, 0.03, 0.18, 0.03, cfg[1], 1.84, 0.0, cfg[0]);
      addTorus(livingGroup, 0.05, 0.012, 6, 14, mats.trim, 1.84, -0.35, cfg[0] + 0.18, 0, PI / 2, 0);
      for (let v = 0; v < 3; v++) addBox(livingGroup, 0.02, 0.02, 0.3, mats.trimDark, 1.84, -0.95 + v * 0.06, cfg[0]);
    });
    addSign(livingGroup, posterTex, 0.52, 0.78, -2.0, 0.2, 4.9, PI / 2);
    addBox(livingGroup, 1.8, 0.025, 0.06, mats.neonViolet, 0, 1.46, 5.9);
    addBox(livingGroup, 1.5, 0.012, 1.9, mats.panel, 0.55, -1.208, 4.9);
    addBox(livingGroup, 1.5, 0.014, 0.03, mats.neonViolet, 0.55, -1.206, 3.97);
    addBox(livingGroup, 1.5, 0.014, 0.03, mats.neonViolet, 0.55, -1.206, 5.83);

    /* -------------------------------- cargo ------------------------------ */
    const cargoGroup = new THREE.Group(); cargoGroup.name = "ShipC_cargo"; group.add(cargoGroup);
    function buildCrate(x, y, z, w, h, d, accent, label) {
      const body = addBox(cargoGroup, w, h, d, mats.hullMid, x, y, z);
      body.castShadow = true;
      addBox(cargoGroup, w * 0.94, h * 0.86, d * 0.94, mats.panel, x, y, z);
      addBox(cargoGroup, w * 0.84, 0.06, 0.035, accent, x, y + h * 0.28, z - d * 0.49);
      addBox(cargoGroup, w * 0.84, 0.06, 0.035, accent, x, y - h * 0.28, z - d * 0.49);
      addBox(cargoGroup, 0.035, h * 0.72, 0.03, mats.neonCyan, x - w * 0.45, y, z - d * 0.51);
      addBox(cargoGroup, w * 0.42, 0.11, 0.03, mats.hazard, x, y + h * 0.4, z - d * 0.52);
      addBox(cargoGroup, w * 0.42, 0.11, 0.03, mats.hazard, x, y - h * 0.4, z - d * 0.52);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (k) {
        addBox(cargoGroup, 0.06, h * 0.98, 0.06, mats.frame, x + k[0] * w * 0.48, y, z + k[1] * d * 0.48);
      });
      if (label) {
        const labelTex = makeTexture(256, 96, function (ctx, cw, ch) { paintCrateLabel(ctx, cw, ch, label); });
        addSign(cargoGroup, labelTex, w * 0.55, h * 0.24, x, y, z - d * 0.54, PI);
      }
    }
    buildCrate(-1.2, -0.56, 8.15, 1.0, 1.2, 1.35, mats.neonAmber, "C-17");
    buildCrate(1.2, -0.7, 8.25, 0.86, 0.9, 1.3, mats.neonMagenta, "C-04");
    buildCrate(1.2, -0.08, 8.25, 0.8, 0.34, 1.2, mats.neonMagenta, "");
    buildCrate(-1.16, -0.62, 9.85, 0.95, 1.05, 1.35, mats.neonCyan, "C-22");
    buildCrate(1.2, -0.48, 10.0, 0.82, 1.35, 1.2, mats.neonAmber, "C-08");
    /* open crate with energy crystal */
    addBox(cargoGroup, 0.82, 0.1, 1.05, mats.hullMid, -1.18, -0.02, 8.2);
    addBox(cargoGroup, 0.82, 0.34, 0.05, mats.hullMid, -1.18, 0.15, 7.7);
    addBox(cargoGroup, 0.82, 0.34, 0.05, mats.hullMid, -1.18, 0.15, 8.7);
    addBox(cargoGroup, 0.05, 0.34, 1.05, mats.hullMid, -1.57, 0.15, 8.2);
    addBox(cargoGroup, 0.05, 0.34, 1.05, mats.hullMid, -0.79, 0.15, 8.2);
    const crystal = addMesh(cargoGroup, geo("crystal", function () { return new THREE.IcosahedronGeometry(0.16, 0); }), mats.neonViolet, -1.18, 0.2, 8.2, 0.4, 0.7, 0.2);
    crystal.castShadow = true;
    glowSprite(cargoGroup, HEX.violet, 0.8, -1.18, 0.22, 8.2, 0.3);
    addBox(cargoGroup, 0.8, 0.05, 1.0, mats.hullMid, -1.05, 0.42, 8.85, 0.9, 0.15, 0);
    addTube(cargoGroup, [[-1.62, 0.1, 8.2], [-1.18, 0.55, 8.2], [-0.74, 0.1, 8.2]], 0.02, mats.rubber, 14, 5);
    addTube(cargoGroup, [[1.62, -0.2, 10.0], [1.2, 0.35, 10.0], [0.78, -0.2, 10.0]], 0.02, mats.rubber, 14, 5);
    addBox(cargoGroup, 0.14, 1.65, 0.14, mats.frame, -1.92, -0.42, 8.2);
    addBox(cargoGroup, 0.14, 1.65, 0.14, mats.frame, -1.92, -0.42, 10.4);
    addBox(cargoGroup, 0.14, 1.65, 0.14, mats.frame, 1.92, -0.42, 8.2);
    addBox(cargoGroup, 0.14, 1.65, 0.14, mats.frame, 1.92, -0.42, 10.4);
    addBox(cargoGroup, 0.16, 0.1, 2.3, mats.trimDark, -1.92, 0.4, 9.3);
    addBox(cargoGroup, 0.16, 0.1, 2.3, mats.trimDark, 1.92, 0.4, 9.3);
    for (let z = 7.65; z <= 10.5; z += 0.72) {
      addTorus(cargoGroup, 0.12, 0.02, 8, 16, mats.trim, -1.55, -1.18, z, PI / 2, 0, 0);
      addTorus(cargoGroup, 0.12, 0.02, 8, 16, mats.trim, 1.55, -1.18, z, PI / 2, 0, 0);
    }
    addBox(cargoGroup, 1.2, 0.07, 0.1, mats.neonAmber, 0, -1.17, 9.1);
    addBox(cargoGroup, 1.2, 0.07, 0.1, mats.neonAmber, 0, -1.17, 9.8);
    addCyl(cargoGroup, 0.06, 0.06, 2.4, 8, mats.trimDark, 0, 1.4, 9.1, PI / 2, 0, 0);
    addSphere(cargoGroup, 0.09, 10, 8, mats.neonAmber, 0, 1.34, 8.0);
    addSphere(cargoGroup, 0.09, 10, 8, mats.neonAmber, 0, 1.34, 10.2);
    addScreen(cargoGroup, systemsTex, 0.4, 0.2, mats.frame, -1.95, 0.55, 9.3, 0, PI / 2, 0, mats.neonAmber);
    /* hover drone */
    const drone = new THREE.Group();
    drone.position.set(0.55, 0.55, 10.35);
    drone.userData.baseY = 0.55;
    cargoGroup.add(drone);
    addBox(drone, 0.3, 0.12, 0.3, mats.hullMid, 0, 0, 0);
    addBox(drone, 0.22, 0.05, 0.22, mats.panel, 0, 0.08, 0);
    addSphere(drone, 0.045, 10, 8, mats.neonCyan, 0, 0, -0.16);
    for (let s = -1; s <= 1; s += 2) {
      addBox(drone, 0.14, 0.03, 0.06, mats.frame, s * 0.2, 0, 0);
      addTorus(drone, 0.08, 0.016, 6, 16, mats.trimDark, s * 0.28, 0, 0, PI / 2, 0, 0);
      addCyl(drone, 0.05, 0.05, 0.02, 12, mats.engine, s * 0.28, -0.01, 0);
    }
    addBox(drone, 0.05, 0.02, 0.05, mats.neonAmber, 0, -0.07, 0.1);
    glowSprite(drone, HEX.amber, 0.4, 0, -0.12, 0, 0.22);
    animated.drone = drone;

    /* ------------------------------- airlock ----------------------------- */
    const airlockGroup = new THREE.Group(); airlockGroup.name = "ShipC_airlock"; group.add(airlockGroup);
    addBox(airlockGroup, 0.62, 1.35, 1.15, mats.hullMid, -1.63, -0.48, 12.35);
    addBox(airlockGroup, 0.56, 1.22, 1.05, mats.panel, -1.57, -0.46, 12.35);
    addBox(airlockGroup, 0.62, 1.35, 1.15, mats.hullMid, 1.63, -0.48, 12.35);
    addBox(airlockGroup, 0.56, 1.22, 1.05, mats.panel, 1.57, -0.46, 12.35);
    addBox(airlockGroup, 0.03, 0.22, 0.03, mats.neonRed, -1.28, 0.05, 11.82);
    addBox(airlockGroup, 0.03, 0.22, 0.03, mats.neonRed, 1.28, 0.05, 11.82);
    function buildSuit(sx, accent) {
      const g = new THREE.Group();
      g.position.set(sx, -0.6, 12.5);
      airlockGroup.add(g);
      addCyl(g, 0.16, 0.18, 0.55, 12, mats.hullDark, 0, 0, 0);
      addCyl(g, 0.16, 0.16, 0.1, 12, mats.trimDark, 0, 0.3, 0);
      addSphere(g, 0.17, 14, 10, mats.hullMid, 0, 0.45, 0);
      const visor = addSphere(g, 0.13, 12, 10, mats.glass, -Math.sign(sx) * 0.06, 0.45, 0);
      visor.scale.set(0.7, 0.85, 0.95);
      addBox(g, 0.02, 0.1, 0.14, accent, -Math.sign(sx) * 0.15, 0.45, 0);
      addSphere(g, 0.1, 10, 8, accent, -Math.sign(sx) * 0.1, 0.45, 0);
      for (let l = 0; l < 3; l++) addBox(g, 0.02, 0.02, 0.02, l === 1 ? mats.neonAmber : mats.neonGreen, -Math.sign(sx) * 0.17, 0.05 - l * 0.06, 0.05);
      addCyl(g, 0.05, 0.05, 0.34, 8, mats.trimDark, Math.sign(sx) * 0.12, 0.08, -0.07);
      addCyl(g, 0.05, 0.05, 0.34, 8, mats.trimDark, Math.sign(sx) * 0.12, 0.08, 0.07);
      addCyl(g, 0.055, 0.06, 0.34, 8, mats.hullDark, -0.07, -0.45, 0);
      addCyl(g, 0.055, 0.06, 0.34, 8, mats.hullDark, 0.07, -0.45, 0);
      addTube(g, [[-Math.sign(sx) * 0.14, 0.2, 0.1], [-Math.sign(sx) * 0.24, -0.05, 0.14], [-Math.sign(sx) * 0.2, -0.3, 0.1]], 0.022, mats.rubber, 12, 5);
      return g;
    }
    buildSuit(-1.25, mats.neonCyan);
    buildSuit(1.25, mats.neonMagenta);
    addScreen(airlockGroup, airlockTex, 0.52, 0.26, mats.frame, 1.9, 0.25, 11.65, -0.08, -1.15, 0, mats.neonRed);
    addBox(airlockGroup, 0.05, 0.32, 0.04, mats.neonRed, 1.68, 0.25, 11.62);
    const gaugeMat = new THREE.MeshBasicMaterial({ map: dialTex, toneMapped: false });
    patchBasic(gaugeMat, U, "screen", SCREEN_FRAG, { replaceMap: true });
    addMesh(airlockGroup, geo("P0.16|0.16", function () { return new THREE.PlaneGeometry(0.16, 0.16); }), gaugeMat, -1.98, 0.45, 11.7, 0, PI / 2, 0);
    addBox(airlockGroup, 0.9, 0.06, 0.05, mats.hazard, 0, -1.15, 12.9);
    addBox(airlockGroup, 0.9, 0.06, 0.05, mats.hazard, 0, -1.15, 13.6);
    const hatch = new THREE.Group();
    hatch.position.set(0, 0.05, 14.56);
    airlockGroup.add(hatch);
    addCyl(hatch, 1.18, 1.18, 0.18, 28, mats.hullDark, 0, 0, 0, PI / 2, 0, 0);
    addCyl(hatch, 1.04, 1.04, 0.08, 28, mats.hullMid, 0, 0, -0.11, PI / 2, 0, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      addBox(hatch, 0.62, 0.16, 0.03, mats.trimDark, Math.cos(a) * 0.52, Math.sin(a) * 0.52, -0.16, 0, 0, a + 0.55);
    }
    addTorus(hatch, 1.17, 0.06, 10, 32, mats.frame, 0, 0, -0.2);
    addTorus(hatch, 1.0, 0.035, 8, 28, mats.neonRed, 0, 0, -0.23);
    addBox(hatch, 1.65, 0.12, 0.08, mats.trimDark, 0, 0, -0.2, 0, 0, 0.58);
    addBox(hatch, 1.65, 0.12, 0.08, mats.trimDark, 0, 0, -0.2, 0, 0, -0.58);
    addTorus(hatch, 0.3, 0.045, 8, 20, mats.trim, 0, 0, -0.28);
    addBox(hatch, 0.55, 0.07, 0.07, mats.trim, 0, 0, -0.28);
    addBox(hatch, 0.07, 0.55, 0.07, mats.trim, 0, 0, -0.28);
    const hatchStrobe = makeStrobe(U, C.red, 0.0, 0.5);
    [[0.78, 0.78], [-0.78, 0.78], [0.78, -0.78], [-0.78, -0.78]].forEach(function (p) {
      addSphere(hatch, 0.07, 10, 8, hatchStrobe, p[0], p[1], -0.28);
    });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      addBox(hatch, 0.3, 0.12, 0.04, i % 2 ? mats.hazard : mats.neonAmber, Math.cos(a) * 1.1, Math.sin(a) * 1.1, -0.22, 0, 0, a);
    }

    /* ------------------------------ bulkheads ---------------------------- */
    function buildBulkhead(z, signTexture, accent) {
      const g = new THREE.Group();
      g.name = "ShipC_bulkhead_" + z;
      group.add(g);
      const doorW = 1.34, doorH = 2.08, floorY = -1.22, topY = 1.56;
      const sideW = 2.05 - doorW * 0.5;
      const sideX = doorW * 0.5 + sideW * 0.5;
      addBox(g, sideW, topY - floorY, 0.13, mats.panel, -sideX, (topY + floorY) * 0.5, z);
      addBox(g, sideW, topY - floorY, 0.13, mats.panel, sideX, (topY + floorY) * 0.5, z);
      addBox(g, doorW, topY - (floorY + doorH), 0.13, mats.panelSoft, 0, (topY + floorY + doorH) * 0.5, z);
      addBox(g, 0.1, doorH + 0.14, 0.19, mats.frame, -doorW * 0.5, floorY + doorH * 0.5, z);
      addBox(g, 0.1, doorH + 0.14, 0.19, mats.frame, doorW * 0.5, floorY + doorH * 0.5, z);
      addBox(g, doorW + 0.2, 0.1, 0.19, mats.frame, 0, floorY + doorH + 0.04, z);
      addBox(g, 0.04, doorH, 0.05, accent, -doorW * 0.5 - 0.07, floorY + doorH * 0.5, z - 0.08);
      addBox(g, 0.04, doorH, 0.05, accent, doorW * 0.5 + 0.07, floorY + doorH * 0.5, z - 0.08);
      addBox(g, doorW + 0.1, 0.04, 0.05, accent, 0, floorY + doorH + 0.1, z - 0.08);
      addSign(g, signTexture, 0.9, 0.225, 0, 1.22, z - 0.09, PI);
      addBox(g, 0.72, doorH - 0.12, 0.07, mats.hullMid, -1.02, floorY + doorH * 0.5, z - 0.12);
      addBox(g, 0.72, doorH - 0.12, 0.07, mats.hullMid, 1.02, floorY + doorH * 0.5, z - 0.12);
      addBox(g, 0.64, 0.1, 0.03, mats.hazard, -1.02, floorY + 0.22, z - 0.16);
      addBox(g, 0.64, 0.1, 0.03, mats.hazard, 1.02, floorY + 0.22, z - 0.16);
      addBox(g, doorW + 0.12, 0.05, 0.24, mats.trimDark, 0, floorY + 0.01, z);
      addSphere(g, 0.06, 10, 8, accent, -doorW * 0.5 - 0.22, 0.72, z - 0.1);
      addSphere(g, 0.06, 10, 8, accent, doorW * 0.5 + 0.22, 0.72, z - 0.1);
      addCyl(g, 0.035, 0.035, topY - floorY, 8, mats.trimDark, -1.84, 0.1, z - 0.14);
      addCyl(g, 0.035, 0.035, topY - floorY, 8, mats.trimDark, 1.84, 0.1, z - 0.14);
      return g;
    }
    buildBulkhead(2.72, signCockpitTex, mats.neonCyan);
    buildBulkhead(6.92, signLivingTex, mats.neonMagenta);
    buildBulkhead(10.92, signCargoTex, mats.neonAmber);
    buildBulkhead(14.32, signAirlockTex, mats.neonRed);

    /* -------------------------------- wings ------------------------------ */
    const wingLGroup = new THREE.Group(); wingLGroup.name = "ShipC_wing_L";
    wingLGroup.position.set(-2.02, -0.66, -0.62); wingLGroup.rotation.z = 0.035;
    group.add(wingLGroup);
    const wingRGroup = new THREE.Group(); wingRGroup.name = "ShipC_wing_R";
    wingRGroup.position.set(2.02, -0.66, -0.62); wingRGroup.rotation.z = -0.035;
    group.add(wingRGroup);
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.22); wingShape.lineTo(1.4, 0.04); wingShape.lineTo(2.6, -0.38);
    wingShape.lineTo(2.05, -0.9); wingShape.lineTo(0.92, -1.18); wingShape.lineTo(0.06, -0.78);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.018, bevelSegments: 2, curveSegments: 3 });
    wingGeo.rotateX(PI / 2);
    wingGeo.computeVertexNormals();
    const wingRMesh = new THREE.Mesh(wingGeo, mats.hullMid); wingRMesh.castShadow = true; wingRGroup.add(wingRMesh);
    const wingLMesh = new THREE.Mesh(wingGeo, mats.hullMid); wingLMesh.scale.x = -1; wingLMesh.castShadow = true; wingLGroup.add(wingLMesh);
    const strobeRed = makeStrobe(U, C.red, 0.0, 0.8);
    const strobeGreen = makeStrobe(U, C.green, 0.5, 0.8);
    const strobeWhiteA = makeStrobe(U, C.white, 0.25, 0.9);
    const strobeWhiteB = makeStrobe(U, C.white, 0.75, 0.9);
    function decorateWing(wing, side) {
      addTube(wing, [
        [0.12 * side, 0.035, 0.08], [1.22 * side, 0.035, -0.16], [2.5 * side, 0.035, -0.48],
      ], 0.016, side < 0 ? mats.neonMagenta : mats.neonCyan, 22, 5);
      addBox(wing, 1.2, 0.025, 0.4, mats.panel, 1.35 * side, 0.028, -0.72, 0, -0.15 * side, 0);
      addBox(wing, 0.55, 0.02, 0.16, mats.hullDark, 1.8 * side, 0.04, -0.88, 0, -0.18 * side, 0);
      addCyl(wing, 0.045, 0.055, 1.2, 12, mats.trimDark, 1.45 * side, 0.045, -0.98, PI / 2, 0, 0);
      for (let k = 0; k < 3; k++) {
        addTorus(wing, 0.062, 0.012, 6, 14, k === 1 ? mats.neonAmber : mats.trim, 1.45 * side, 0.045, -0.62 - k * 0.3);
      }
      addTorus(wing, 0.075, 0.016, 8, 16, mats.trim, 1.45 * side, 0.045, -1.56);
      addTorus(wing, 0.068, 0.016, 8, 16, mats.trim, 1.45 * side, 0.045, -1.58);
      addBox(wing, 0.05, 0.42, 0.5, mats.hull, 2.55 * side, 0.22, -0.5, 0, 0, -0.2 * side);
      addBox(wing, 0.02, 0.36, 0.06, side < 0 ? mats.neonMagenta : mats.neonCyan, 2.58 * side, 0.24, -0.72, 0, 0, -0.2 * side);
      addSphere(wing, 0.05, 8, 8, side < 0 ? strobeRed : strobeGreen, 2.56 * side, 0.46, -0.5);
    }
    decorateWing(wingLGroup, -1);
    decorateWing(wingRGroup, 1);
    const muzzleMatL = new THREE.MeshBasicMaterial({ color: C.cyan, toneMapped: false, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    patchBasic(muzzleMatL, U, "muzzle", MUZZLE_FRAG);
    const muzzleMatR = new THREE.MeshBasicMaterial({ color: C.cyan, toneMapped: false, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    patchBasic(muzzleMatR, U, "muzzle", MUZZLE_FRAG);
    const muzzleL = addSphere(wingLGroup, 0.1, 12, 10, muzzleMatL, -1.45, 0.045, -1.63);
    const muzzleR = addSphere(wingRGroup, 0.1, 12, 10, muzzleMatR, 1.45, 0.045, -1.63);

    /* ------------------------------- engines ----------------------------- */
    function buildThruster(side) {
      const g = new THREE.Group();
      g.name = side < 0 ? "ShipC_engine_L" : "ShipC_engine_R";
      g.position.set(side * 2.56, -0.36, -0.66);
      group.add(g);
      const body = addCyl(g, 0.18, 0.23, 1.22, 18, mats.hullMid, 0, 0, 0, PI / 2, 0, 0);
      body.castShadow = true;
      addTorus(g, 0.19, 0.02, 8, 20, side < 0 ? mats.neonMagenta : mats.neonCyan, 0, 0, -0.58);
      addTorus(g, 0.185, 0.028, 8, 20, mats.trim, 0, 0, -0.56);
      addTorus(g, 0.225, 0.02, 8, 20, mats.trimDark, 0, 0, 0.56);
      addBox(g, 0.06, 0.12, 0.92, mats.hullDark, side * 0.19, 0.06, 0.04);
      addBox(g, 0.03, 0.03, 0.68, side < 0 ? mats.neonMagenta : mats.neonCyan, side * 0.22, 0.13, -0.06);
      addBox(g, 0.04, 0.04, 0.2, mats.neonAmber, side * 0.08, -0.18, -0.2);
      const glow = addCyl(g, 0.15, 0.13, 0.045, 20, mats.engine, 0, 0, 0.61, PI / 2, 0, 0);
      addSphere(g, 0.07, 12, 10, mats.engine, 0, 0, 0.66);
      glowSprite(g, HEX.cyan, 0.85, 0, 0, 0.8, 0.35, true);
      return { group: g, engine: glow };
    }
    const engL = buildThruster(-1);
    const engR = buildThruster(1);
    const rearEngineGroup = new THREE.Group(); rearEngineGroup.name = "ShipC_rear_engines"; group.add(rearEngineGroup);
    function buildRearEngine(side) {
      const body = addCyl(rearEngineGroup, 0.3, 0.42, 1.3, 18, mats.hullDark, side * 1.3, -0.5, 14.7, PI / 2, 0, 0);
      body.castShadow = true;
      addTorus(rearEngineGroup, 0.31, 0.05, 8, 22, mats.trimDark, side * 1.3, -0.5, 15.36);
      addTorus(rearEngineGroup, 0.24, 0.04, 8, 20, mats.trim, side * 1.3, -0.5, 15.4);
      addTorus(rearEngineGroup, 0.3, 0.015, 8, 22, side < 0 ? mats.neonMagenta : mats.neonCyan, side * 1.3, -0.5, 15.42);
      addCyl(rearEngineGroup, 0.22, 0.2, 0.05, 20, mats.engine, side * 1.3, -0.5, 15.43, PI / 2, 0, 0);
      addCyl(rearEngineGroup, 0.16, 0.09, 0.3, 16, mats.engine, side * 1.3, -0.5, 15.32, PI / 2, 0, 0);
      addBox(rearEngineGroup, 0.34, 0.08, 0.9, mats.hullMid, side * 1.3, -0.16, 14.6);
      addBox(rearEngineGroup, 0.05, 0.03, 0.62, side < 0 ? mats.neonMagenta : mats.neonCyan, side * 1.32, -0.11, 14.7);
      glowSprite(rearEngineGroup, HEX.cyan, 1.5, side * 1.3, -0.5, 15.65, 0.35, true);
    }
    buildRearEngine(-1);
    buildRearEngine(1);

    /* --------------------------- hull & exterior ------------------------- */
    const hullGroup = new THREE.Group(); hullGroup.name = "ShipC_hull"; group.add(hullGroup);
    [[-2.12, 3.8, 0.8, 5.8], [2.12, 3.8, 0.8, 5.8], [-2.12, 10.0, 0.55, 4.2], [2.12, 10.0, 0.55, 4.2]].forEach(function (k) {
      const m = addBox(hullGroup, 0.18, k[2], k[3], mats.hull, k[0], -0.8 - (k[2] < 0.8 ? 0.1 : 0), k[1]);
      m.castShadow = true; m.receiveShadow = true;
    });
    addBox(hullGroup, 4.25, 0.18, 0.4, mats.hullMid, 0, 1.72, 14.45);
    addBox(hullGroup, 4.25, 0.18, 0.4, mats.hullMid, 0, -1.38, 14.45);
    const hullRear = addBox(hullGroup, 4.2, 2.2, 0.16, mats.hullDark, 0, 0.1, 14.68);
    addBox(hullGroup, 0.9, 0.12, 0.32, mats.trimDark, 0, 1.78, 2.65);
    addBox(hullGroup, 0.9, 0.12, 0.32, mats.trimDark, 0, 1.78, 6.85);
    addBox(hullGroup, 0.9, 0.12, 0.32, mats.trimDark, 0, 1.78, 10.85);
    addBox(hullGroup, 0.06, 0.04, 15.2, mats.neonCyan, -2.19, 0.5, 6.0);
    addBox(hullGroup, 0.06, 0.04, 15.2, mats.neonMagenta, 2.19, 0.5, 6.0);
    addBox(hullGroup, 0.03, 0.08, 10.0, mats.neonCyan, -2.21, 0.08, 7.0);
    addBox(hullGroup, 0.03, 0.08, 10.0, mats.neonMagenta, 2.21, 0.08, 7.0);
    for (let z = -1.2; z <= 13.8; z += 2.0) {
      addBox(hullGroup, 0.28, 0.08, 0.5, mats.trimDark, -2.14, -0.2, z);
      addBox(hullGroup, 0.28, 0.08, 0.5, mats.trimDark, 2.14, -0.2, z);
    }
    for (let s = -1; s <= 1; s += 2) {
      addBox(hullGroup, 0.16, 0.5, 1.2, mats.hullDark, s * 2.16, -0.35, 1.4);
      for (let i = 0; i < 3; i++) addBox(hullGroup, 0.02, 0.36, 0.06, mats.neonAmber, s * 2.25, -0.35, 1.05 + i * 0.32);
      addTube(hullGroup, [[s * 2.2, -1.02, 3.0], [s * 2.24, -1.05, 8.0], [s * 2.2, -1.02, 13.0]], 0.035, mats.trimDark, 24, 6);
      for (let z = 3.6; z <= 12.6; z += 2.25) addTorus(hullGroup, 0.05, 0.014, 6, 12, mats.trim, s * 2.22, -1.03, z, 0, 0, 0);
      for (let i = 0; i < 4; i++) {
        addBox(hullGroup, 0.04, 0.44, 0.8, i % 2 ? mats.panel : mats.panelSoft, s * 2.15, 0.12, 4.2 + i * 2.4);
      }
    }
    /* dorsal spine */
    const spineGroup = new THREE.Group(); spineGroup.name = "ShipC_spine"; group.add(spineGroup);
    const spine = addBox(spineGroup, 0.46, 0.14, 11.4, mats.hullMid, 0, 1.82, 8.5);
    spine.castShadow = true;
    addTube(spineGroup, [[0, 1.9, 2.9], [0, 1.92, 8.5], [0, 1.9, 14.1]], 0.014, mats.neonCyan, 24, 5);
    [4.6, 8.6, 12.6].forEach(function (z) {
      addBox(spineGroup, 0.04, 0.26, 0.6, mats.hull, 0, 1.98, z);
      addBox(spineGroup, 0.015, 0.2, 0.05, mats.neonMagenta, 0, 2.02, z - 0.26);
    });
    addCyl(spineGroup, 0.012, 0.012, 0.5, 6, mats.trimDark, 0, 2.15, 3.4);
    addSphere(spineGroup, 0.03, 8, 6, strobeWhiteA, 0, 2.42, 3.4);
    /* tail fins */
    const finsGroup = new THREE.Group(); finsGroup.name = "ShipC_fins"; group.add(finsGroup);
    for (let s = -1; s <= 1; s += 2) {
      const fin = addBox(finsGroup, 0.05, 0.9, 1.0, mats.hullMid, s * 2.12, 0.95, 13.7, 0.12, 0, -s * 0.3);
      fin.castShadow = true;
      addTube(finsGroup, [[s * 2.0, 0.62, 13.25], [s * 2.14, 1.05, 13.45], [s * 2.28, 1.38, 13.7]], 0.012, s < 0 ? mats.neonMagenta : mats.neonCyan, 12, 5);
      addSphere(finsGroup, 0.04, 8, 6, s < 0 ? strobeWhiteA : strobeWhiteB, s * 2.3, 1.4, 13.75);
    }

    /* -------------------------------- lights ----------------------------- */
    const cockpitLight = new THREE.PointLight(C.cyan, 0.8, 4.5, 2);
    cockpitLight.position.set(0, 0.45, 0.35); cockpitGroup.add(cockpitLight);
    const livingLight = new THREE.PointLight(C.magenta, 2.2, 5.6, 2);
    livingLight.position.set(0, 1.28, 4.9); livingGroup.add(livingLight);
    const cargoLight = new THREE.PointLight(C.amber, 2.0, 5.6, 2);
    cargoLight.position.set(0, 1.28, 9.1); cargoGroup.add(cargoLight);
    const airlockLight = new THREE.PointLight(C.red, 1.4, 4.6, 2);
    airlockLight.position.set(0, 1.25, 12.4); airlockGroup.add(airlockLight);
    const corridorFill = new THREE.PointLight(0xbfd8ff, 0.35, 9, 2);
    corridorFill.position.set(0, 0.8, 7); group.add(corridorFill);

    /* ------------------------- animation time hook -----------------------
       Attached to several meshes across independent part groups so the ship
       keeps animating even when some modules are hidden by an external editor. */
    function timeHook() {
      const t = performance.now() * 0.001;
      U.time.value = t;
      const th = U.throttle.value;
      if (animated.holo) {
        animated.holo.rotation.y = t * 0.55;
        animated.holo.position.y = animated.holo.userData.baseY + Math.sin(t * 1.3) * 0.012;
      }
      if (animated.drone) {
        animated.drone.position.y = animated.drone.userData.baseY + Math.sin(t * 1.7) * 0.04;
        animated.drone.rotation.y = Math.sin(t * 0.6) * 0.3;
      }
      for (let i = 0; i < animated.glows.length; i++) {
        const s = animated.glows[i];
        if (s.userData.engine) {
          s.material.opacity = (0.16 + th * 0.5) * (0.9 + 0.12 * Math.sin(t * 17 + s.userData.ph));
          const sc = s.userData.base * (0.55 + th * 0.85);
          s.scale.set(sc, sc, 1);
        } else {
          s.material.opacity = s.userData.baseOp * (0.85 + 0.15 * Math.sin(t * 2.1 + s.userData.ph));
        }
      }
    }
    floorBase.onBeforeRender = timeHook;
    hullRear.onBeforeRender = timeHook;
    spine.onBeforeRender = timeHook;

    /* ------------------------------- userData ---------------------------- */
    const engIdle = new THREE.Color(0x8a8f9a);
    const engHot = new THREE.Color(0xbfefff).multiplyScalar(2.4);
    let engLast = -1;
    group.userData.engines = [engL.engine, engR.engine];
    group.userData.muzzles = [muzzleL, muzzleR];
    group.userData.parts = [
      { id: "cockpit", label: "cockpit", desc: "кабина и приборная панель", obj: cockpitGroup },
      { id: "chair", label: "pilot chair", desc: "кресло пилота", obj: chairGroup },
      { id: "canopy", label: "canopy", desc: "фонарь и рама", obj: canopyGroup },
      { id: "floor", label: "floor", desc: "пол и панели", obj: floorGroup },
      { id: "ceiling", label: "ceiling", desc: "потолок и свет", obj: ceilingGroup },
      { id: "wallL", label: "wall L", desc: "левый борт", obj: wallLGroup },
      { id: "wallR", label: "wall R", desc: "правый борт", obj: wallRGroup },
      { id: "living", label: "living deck", desc: "жилой отсек", obj: livingGroup },
      { id: "cargo", label: "cargo bay", desc: "грузовой отсек", obj: cargoGroup },
      { id: "airlock", label: "airlock", desc: "шлюзовой отсек", obj: airlockGroup },
      { id: "wingL", label: "wing L", desc: "левое крыло", obj: wingLGroup },
      { id: "wingR", label: "wing R", desc: "правое крыло", obj: wingRGroup },
      { id: "eng1", label: "engine L", desc: "левый двигатель", obj: engL.group },
      { id: "eng2", label: "engine R", desc: "правый двигатель", obj: engR.group },
      { id: "muzzle1", label: "muzzle L", desc: "дуло левой пушки", obj: muzzleL },
      { id: "muzzle2", label: "muzzle R", desc: "дуло правой пушки", obj: muzzleR },
      { id: "nose", label: "nose", desc: "носовой обтекатель и сенсор", obj: noseGroup },
      { id: "spine", label: "dorsal spine", desc: "дорсальный гребень и антенна", obj: spineGroup },
      { id: "fins", label: "tail fins", desc: "кормовые стабилизаторы", obj: finsGroup },
      { id: "holo", label: "holo globe", desc: "голографический навигатор", obj: holoGroup },
      { id: "hud", label: "HUD", desc: "проекционный прицел", obj: hudGroup },
      { id: "drone", label: "cargo drone", desc: "грузовой дрон", obj: drone },
    ];
    group.userData.shipModel = "ship-c.js";
    group.userData.cameraMode = "pilot";
    group.userData.cameraView = { position: [0, 0, 0], target: [0, 0, -10] };
    group.userData.api = {
      uniforms: U,
      finishes: FINISHES,
      setTime: function (t) { U.time.value = t; },
      setNeonLevel: function (v) { U.neon.value = v; },
      setThrottle: function (v) {
        const t = Math.max(0, Math.min(1, v));
        U.throttle.value = t;
        if (Math.abs(t - engLast) > 0.002) {
          engLast = t;
          mats.engine.color.copy(engIdle).lerp(engHot, t);
        }
      },
      setTheme: function (a, b) {
        mats.neonCyan.color.set(a);
        mats.neonMagenta.color.set(b);
        cockpitLight.color.set(a);
        livingLight.color.set(b);
        muzzleMatL.color.set(a);
        muzzleMatR.color.set(a);
        holoMat.uniforms.uColor.value.set(a);
        holoEdges.material.color.set(a);
      },
      setFinish: function (name) {
        const f = FINISHES[name] || FINISHES.obsidian;
        mats.hull.color.set(f.hull); mats.hull.roughness = f.rough; mats.hull.metalness = f.metal;
        mats.hullMid.color.set(f.mid);
        mats.hullDark.color.set(f.dark);
        mats.frame.color.set(f.frame);
        mats.trim.color.set(f.trim);
      },
      dispose: function () {
        const geos = new Set(), matsSet = new Set(), texs = new Set();
        group.traverse(function (o) {
          if (o.geometry && !o.isSprite) geos.add(o.geometry);
          if (o.material) {
            (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) {
              matsSet.add(m);
              ["map", "envMap", "alphaMap", "emissiveMap"].forEach(function (k) { if (m[k]) texs.add(m[k]); });
            });
          }
        });
        geos.forEach(function (g) { g.dispose(); });
        matsSet.forEach(function (m) { m.dispose(); });
        texs.forEach(function (t) { t.dispose(); });
        env.dispose();
        GC.clear();
        if (group.parent) group.parent.remove(group);
      },
    };
    return group;
  }
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = ShipC;
}
if (typeof window !== "undefined") {
  if (window.GJ && typeof window.GJ.export === "function") {
    window.GJ.export("ShipC", ShipC);
  } else {
    window.ShipC = ShipC;
  }
  if (window.ShipsMan && typeof window.ShipsMan.register === "function") {
    window.ShipsMan.register("ship-c.js", ShipC);
  }
}
})(typeof window !== "undefined" ? window : globalThis);