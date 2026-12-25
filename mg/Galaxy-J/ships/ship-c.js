/* ship-c.js — SHIP-C "NEURAL CORVETTE" // RETRO REFIT r2 — geometry corrected
   - main engines: lateral nacelles on the flanks (no stern engines blocking the hatch)
   - stern: bi-parting EVA gate + deployable ramp, status lamps, beacons, handrails
   - bow: panoramic curved windshield (glazed area x2+), annunciator hood raised above eye line
   External API preserved: new ShipC(options) -> makePlayerShip() -> THREE.Group
   userData: engines, muzzles, parts, shipModel, cameraMode, cameraView (+ optional api) */
(function (root) {
  "use strict";
  const PI = Math.PI, TAU = PI * 2;

  const C = {
    warm: 0xffe9c4, amber: 0xffa028, orange: 0xff7a1a, red: 0xff4a2a,
    green: 0x7dff9a, blue: 0x9fd4ff, white: 0xfff6e6, rust: 0xc46a3a,
  };
  const HEX = {
    warm: "#ffe9c4", amber: "#ffa028", orange: "#ff7a1a", red: "#ff4a2a",
    green: "#7dff9a", blue: "#9fd4ff", white: "#fff6e6", rust: "#c46a3a",
    bone: "#ded7c6", ink: "#262017", dim: "#5a5244", crt: "#04070a",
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
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }
  function makeDynamicTexture(w, h, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return {
      texture: texture,
      redraw: function (data) {
        ctx.clearRect(0, 0, w, h);
        draw(ctx, w, h, data || {});
        texture.needsUpdate = true;
      },
    };
  }
  function makeGlowTexture(hex) {
    return makeTexture(128, 128, function (ctx) {
      const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
      g.addColorStop(0, "rgba(255,250,235,1)");
      g.addColorStop(0.22, hexA(hex, 0.85));
      g.addColorStop(0.55, hexA(hex, 0.26));
      g.addColorStop(1, hexA(hex, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    });
  }
  function makeEnvTexture() {
    const faces = [];
    const hues = [
      ["#3a2e1e", "#0a0705", HEX.warm], ["#33261a", "#0a0705", HEX.amber],
      ["#fff0d8", "#2a2014", HEX.white], ["#120d08", "#050302", HEX.amber],
      ["#2e2418", "#0a0705", HEX.warm], ["#261c12", "#080503", HEX.orange],
    ];
    for (let i = 0; i < 6; i++) {
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      const x = c.getContext("2d");
      const g = x.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, hues[i][0]); g.addColorStop(1, hues[i][1]);
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      x.globalAlpha = 0.6; x.fillStyle = hues[i][2]; x.fillRect(0, 58, 128, 4);
      x.globalAlpha = 0.22; x.fillRect(0, 50, 128, 18);
      x.globalAlpha = 0.1; x.fillRect(0, 38, 128, 42);
      x.globalAlpha = 1;
      for (let s = 0; s < 30; s++) {
        x.fillStyle = "rgba(255,244,220," + (Math.random() * 0.5 + 0.1).toFixed(2) + ")";
        x.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
      }
      faces.push(c);
    }
    const t = new THREE.CubeTexture(faces);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }
  function makeGrimeTexture() {
    const t = makeTexture(256, 256, function (x, w, h) {
      x.fillStyle = "#ffffff"; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const r = 8 + Math.random() * 30, px = Math.random() * w, py = Math.random() * h;
        const g = x.createRadialGradient(px, py, 1, px, py, r);
        const a = Math.random() * 0.1 + 0.03;
        g.addColorStop(0, "rgba(96,84,60," + a.toFixed(3) + ")");
        g.addColorStop(1, "rgba(96,84,60,0)");
        x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill();
      }
      x.globalAlpha = 0.08; x.fillStyle = "#5c5040";
      for (let i = 0; i < 26; i++) x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 10 + Math.random() * 40);
      x.globalAlpha = 1;
      x.strokeStyle = "rgba(70,60,44,0.16)"; x.lineWidth = 6; x.strokeRect(0, 0, w, h);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1.6, 1.6);
    return t;
  }
  function makeGrateTexture() {
    const t = makeTexture(128, 128, function (x, w, h) {
      x.fillStyle = "#2c2820"; x.fillRect(0, 0, w, h);
      x.strokeStyle = "#3a352a"; x.lineWidth = 3;
      for (let i = -h; i < w + h; i += 10) {
        x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke();
      }
      x.fillStyle = "#1c1913";
      for (let yy = 8; yy < h; yy += 24) for (let xx = 8; xx < w; xx += 24) {
        x.beginPath(); x.arc(xx, yy, 2.2, 0, TAU); x.fill();
      }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 14);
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
    ctx.fillStyle = color; ctx.fillText(txt, x, y);
    ctx.restore();
  }
  function crtNoise(ctx, w, h, color, n) {
    ctx.fillStyle = color;
    for (let i = 0; i < (n || 60); i++) {
      ctx.globalAlpha = Math.random() * 0.12;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
  }
  function paintFrame(ctx, w, h, title, accent, sub) {
    const color = accent || HEX.green;
    ctx.fillStyle = HEX.crt; ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.7);
    g.addColorStop(0, "rgba(20,30,22,0.35)"); g.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = hexA(color, 0.06); ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 26) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke(); }
    ctx.fillStyle = hexA(color, 0.1); ctx.fillRect(0, 0, w, 30);
    ctx.fillStyle = hexA(color, 0.85); ctx.fillRect(0, 29, w, 2);
    ctx.font = "bold 15px Consolas, monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    glowText(ctx, title, 14, 15, color, 7);
    if (sub) {
      ctx.fillStyle = hexA(color, 0.6);
      ctx.font = "bold 10px Consolas, monospace"; ctx.textAlign = "right";
      ctx.fillText(sub, w - 14, 15);
    }
    ctx.strokeStyle = hexA(color, 0.55); ctx.lineWidth = 2; ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.strokeStyle = hexA(color, 0.2); ctx.lineWidth = 1; ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.strokeStyle = color; ctx.lineWidth = 2;
    const tick = 12;
    [[9, 9, 1, 1], [w - 9, 9, -1, 1], [9, h - 9, 1, -1], [w - 9, h - 9, -1, -1]].forEach(function (k) {
      ctx.beginPath();
      ctx.moveTo(k[0] + k[2] * tick, k[1]); ctx.lineTo(k[0], k[1]); ctx.lineTo(k[0], k[1] + k[3] * tick);
      ctx.stroke();
    });
    crtNoise(ctx, w, h, color, 40);
  }
  function paintBar(ctx, x, y, w, h, frac, color, label) {
    ctx.fillStyle = hexA(color, 0.08); ctx.fillRect(x, y, w, h);
    const f = Math.max(0, Math.min(1, frac));
    ctx.fillStyle = hexA(color, 0.85); ctx.fillRect(x, y, w * f, h);
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(x, y, w * f, 1);
    ctx.strokeStyle = hexA(color, 0.45); ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    if (label) {
      ctx.fillStyle = hexA(color, 0.9);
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
      ctx.fillStyle = i < lit ? hexA(color, 0.9) : hexA(color, 0.1);
      ctx.fillRect(x + i * (sw + gap), y, sw, h);
    }
    ctx.strokeStyle = hexA(color, 0.35); ctx.lineWidth = 1;
    ctx.strokeRect(x - 2.5, y - 2.5, w + 5, h + 5);
  }

  /* ------------------------------- screens -------------------------------- */
  function paintFlight(ctx, w, h) {
    const P = HEX.blue;
    ctx.fillStyle = "#030609"; ctx.fillRect(0, 0, w, h);
    const vg = ctx.createRadialGradient(w * 0.42, h * 0.5, 60, w * 0.42, h * 0.5, w * 0.65);
    vg.addColorStop(0, "rgba(24,44,64,0.4)"); vg.addColorStop(1, "rgba(0,0,0,0.6)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = hexA(P, 0.08); ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = hexA(P, 0.12); ctx.fillRect(0, 0, w, 30);
    ctx.fillStyle = hexA(P, 0.9); ctx.fillRect(0, 29, w, 2);
    ctx.font = "bold 15px Consolas, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    glowText(ctx, "SHIP-C // ORBITAL NAV", 14, 15, P, 8);
    ctx.textAlign = "right"; glowText(ctx, "LINK 100%", w - 14, 15, HEX.white, 8);
    const px = 285, py = 640, pr = 400;
    const pg = ctx.createRadialGradient(px, py, pr * 0.7, px, py, pr);
    pg.addColorStop(0, "rgba(10,20,32,0)"); pg.addColorStop(0.92, "rgba(70,130,190,0.25)"); pg.addColorStop(1, "rgba(160,215,255,0.7)");
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.fill();
    ctx.strokeStyle = P; ctx.lineWidth = 2.5; ctx.shadowColor = P; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(px, py, pr, PI * 1.15, PI * 1.85); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = hexA(P, 0.35); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(px, py, pr + 14, PI * 1.15, PI * 1.85); ctx.stroke();
    ctx.save();
    ctx.translate(px, py); ctx.rotate(-0.18);
    ctx.setLineDash([9, 7]); ctx.strokeStyle = hexA(HEX.white, 0.85); ctx.lineWidth = 2;
    ctx.shadowColor = P; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.ellipse(0, 0, pr + 95, pr + 42, 0, PI * 1.1, PI * 1.95); ctx.stroke();
    ctx.setLineDash([]); ctx.shadowBlur = 0;
    ctx.restore();
    const sx = 360, sy = 168;
    ctx.fillStyle = HEX.white; ctx.shadowColor = HEX.white; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.moveTo(sx, sy - 9); ctx.lineTo(sx - 7, sy + 7); ctx.lineTo(sx + 7, sy + 7); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = hexA(P, 0.8); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(sx, sy, 18, 0, TAU); ctx.stroke();
    ctx.font = "bold 10px Consolas, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillStyle = P; ctx.fillText("SHIP-C", sx + 24, sy - 6);
    ctx.strokeStyle = hexA(P, 0.7); ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(500 - 16, 220); ctx.lineTo(500 + 16, 220);
    ctx.moveTo(500, 220 - 16); ctx.lineTo(500, 220 + 16); ctx.stroke();
    const rx = 660;
    ctx.font = "bold 14px Consolas, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "top";
    glowText(ctx, "INSERTION", rx, 52, P, 6);
    const rows = [["APO", "412.6 KM"], ["PER", "388.1 KM"], ["INC", "51.6 DEG"], ["VEL", "7.66 KM/S"], ["DV", "142 M/S"], ["T-BURN", "00:42"]];
    for (let i = 0; i < rows.length; i++) {
      const yy = 84 + i * 34;
      ctx.fillStyle = hexA(P, 0.6); ctx.font = "bold 11px Consolas, monospace";
      ctx.fillText(rows[i][0], rx, yy);
      ctx.fillStyle = HEX.white; ctx.font = "bold 13px Consolas, monospace"; ctx.textAlign = "right";
      glowText(ctx, rows[i][1], w - 24, yy, P, 4);
      ctx.textAlign = "left";
      ctx.strokeStyle = hexA(P, 0.2); ctx.beginPath(); ctx.moveTo(rx, yy + 22); ctx.lineTo(w - 24, yy + 22); ctx.stroke();
    }
    paintSegBar(ctx, rx, 300, w - rx - 24, 10, 0.82, P, 22);
    ctx.fillStyle = hexA(P, 0.8); ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText("FUEL 61%", rx, 322);
    ctx.fillStyle = "rgba(4,8,12,0.85)"; ctx.fillRect(14, h - 44, w - 28, 30);
    ctx.strokeStyle = hexA(P, 0.5); ctx.strokeRect(14.5, h - 44.5, w - 29, 30);
    ctx.fillStyle = P; ctx.font = "bold 12px Consolas, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    glowText(ctx, "BURN T-00:42 // PROGRADE // ATT HOLD", w / 2, h - 29, P, 6);
    ctx.strokeStyle = hexA(P, 0.55); ctx.lineWidth = 2; ctx.strokeRect(2, 2, w - 4, h - 4);
    crtNoise(ctx, w, h, P, 70);
  }
  function paintSystems(ctx, w, h) {
    const P = HEX.green;
    paintFrame(ctx, w, h, "SHIP-C // SYSTEMS", P, "DECK STATUS");
    ctx.save();
    ctx.beginPath(); ctx.rect(20, 44, w - 40, 150); ctx.clip();
    ctx.fillStyle = "#020503"; ctx.fillRect(20, 44, w - 40, 150);
    for (let i = 0; i < 150; i++) {
      ctx.fillStyle = "rgba(200,255,215," + (Math.random() * 0.7 + 0.15).toFixed(2) + ")";
      const s = Math.random() < 0.12 ? 2 : 1;
      ctx.fillRect(20 + Math.random() * (w - 40), 44 + Math.random() * 150, s, s);
    }
    const cx = w / 2, cy = 119;
    ctx.strokeStyle = P; ctx.lineWidth = 1.6; ctx.shadowColor = P; ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 8, cy);
    ctx.moveTo(cx + 8, cy); ctx.lineTo(cx + 26, cy);
    ctx.moveTo(cx, cy - 26); ctx.lineTo(cx, cy - 8);
    ctx.moveTo(cx, cy + 8); ctx.lineTo(cx, cy + 26); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 40, cy - 34); ctx.lineTo(cx + 48, cy - 26); ctx.lineTo(cx + 40, cy - 18); ctx.lineTo(cx + 32, cy - 26);
    ctx.closePath(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = HEX.white; ctx.shadowColor = HEX.white; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(cx + 40, cy - 26, 2.6, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    ctx.font = "bold 10px Consolas, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillStyle = P; ctx.fillText("TRK 02 // 3.6 KM", cx + 56, cy - 32);
    ctx.restore();
    ctx.strokeStyle = hexA(P, 0.4); ctx.lineWidth = 1; ctx.strokeRect(20.5, 44.5, w - 41, 150);
    const rows = [
      ["REACTOR", "98%", 0.98], ["O2 MIX", "96%", 0.96], ["COOLANT", "71%", 0.71],
      ["SHIELD", "94%", 0.94], ["DRIVE", "NOMINAL", 1.0], ["CARGO", "63%", 0.63],
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = 212 + i * 26;
      ctx.fillStyle = P; ctx.font = "bold 12px Consolas, monospace";
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillText(rows[i][0], 26, yy);
      paintSegBar(ctx, 150, yy + 2, w - 300, 9, rows[i][2], P, 24);
      ctx.textAlign = "right";
      glowText(ctx, rows[i][1], w - 26, yy, P, 4);
    }
    ctx.textAlign = "left"; ctx.fillStyle = hexA(P, 0.7); ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText("HULL 99.2% // PWR 42.7 kW // DECK 03", 26, h - 24);
  }
  function paintNav(ctx, w, h) {
    const P = HEX.green;
    paintFrame(ctx, w, h, "SHIP-C // NAV", P, "SECTOR PLOT");
    const cx = 168, cy = 212, radius = 128;
    ctx.fillStyle = "#020503"; ctx.beginPath(); ctx.arc(cx, cy, radius, 0, TAU); ctx.fill();
    for (let i = 1; i <= 4; i++) {
      ctx.strokeStyle = hexA(P, i === 4 ? 0.6 : 0.22); ctx.lineWidth = i === 4 ? 1.6 : 1;
      ctx.beginPath(); ctx.arc(cx, cy, radius * i / 4, 0, TAU); ctx.stroke();
    }
    ctx.strokeStyle = hexA(P, 0.35); ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy); ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius); ctx.lineTo(cx, cy + radius); ctx.stroke();
    for (let a = 0; a < 360; a += 30) {
      const ang = a * PI / 180;
      ctx.strokeStyle = hexA(P, 0.5);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius);
      ctx.lineTo(cx + Math.cos(ang) * (radius - 8), cy + Math.sin(ang) * (radius - 8));
      ctx.stroke();
    }
    const sweep = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
    sweep.addColorStop(0, hexA(P, 0.5)); sweep.addColorStop(1, hexA(P, 0));
    ctx.fillStyle = sweep;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, radius, -0.72, -0.12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = P; ctx.lineWidth = 2; ctx.shadowColor = P; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(-0.12) * radius, cy + Math.sin(-0.12) * radius); ctx.stroke();
    ctx.shadowBlur = 0;
    const blips = [[0.48, -0.42, 1], [-0.55, -0.28, 0], [0.62, 0.34, 0], [-0.22, 0.62, 0]];
    for (let i = 0; i < blips.length; i++) {
      const bx = cx + blips[i][0] * radius, by = cy + blips[i][1] * radius;
      const col = blips[i][2] ? HEX.white : P;
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = blips[i][2] ? 16 : 8;
      ctx.beginPath(); ctx.arc(bx, by, blips[i][2] ? 5 : 3.2, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
      if (blips[i][2]) {
        ctx.strokeStyle = hexA(HEX.white, 0.7); ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(bx, by, 11, 0, TAU); ctx.stroke();
      }
      ctx.font = "bold 9px Consolas, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillStyle = P; ctx.fillText("0" + (i + 1), bx + 8, by - 4);
    }
    ctx.fillStyle = HEX.white; ctx.shadowColor = HEX.white; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.moveTo(cx, cy - 7); ctx.lineTo(cx - 5, cy + 5); ctx.lineTo(cx + 5, cy + 5); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    const rx = 330;
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.font = "bold 14px Consolas, monospace";
    glowText(ctx, "CONTACTS", rx, 50, P, 6);
    const contacts = [["01  CARGO HAULER", "x1.8"], ["02  UNKNOWN", "x3.6"], ["03  BEACON", "x7.2"], ["04  DEBRIS", "x0.9"]];
    for (let i = 0; i < contacts.length; i++) {
      const yy = 84 + i * 30;
      ctx.fillStyle = i === 1 ? HEX.white : P;
      ctx.beginPath(); ctx.arc(rx + 5, yy + 7, 3.2, 0, TAU); ctx.fill();
      ctx.font = "bold 12px Consolas, monospace"; ctx.fillStyle = hexA(P, 0.9);
      ctx.fillText(contacts[i][0], rx + 18, yy);
      ctx.textAlign = "right"; ctx.fillText(contacts[i][1], w - 24, yy); ctx.textAlign = "left";
    }
    ctx.fillStyle = hexA(P, 0.85); ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("RANGE   18.4 KM", rx, 218);
    ctx.fillText("MODE    PULSE", rx, 240);
    ctx.fillText("TARGET  NONE", rx, 262);
    paintSegBar(ctx, rx + 4, 296, w - rx - 34, 8, 0.96, P, 18);
    ctx.fillStyle = P; ctx.font = "bold 10px Consolas, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
    glowText(ctx, "JUMP DRIVE // CHARGED", rx + (w - rx - 24) / 2, 322, P, 5);
    ctx.textAlign = "left"; ctx.fillStyle = hexA(P, 0.55); ctx.font = "bold 9px Consolas, monospace";
    ctx.fillText("SEC 7G-D // 42.771 / -8.034", rx, h - 12);
  }
  function paintLiving(ctx, w, h) {
    const P = HEX.amber, G = HEX.green;
    paintFrame(ctx, w, h, "LIVING DECK", P, "CREW 02");
    const crew = [["CMDR NOVA", "RESTING", G, "NV", 62], ["ENG  RAI", "ACTIVE", P, "RA", 84]];
    for (let i = 0; i < 2; i++) {
      const yy = 46 + i * 62, col = crew[i][2];
      ctx.fillStyle = hexA(col, 0.06);
      roundRect(ctx, 16, yy, w - 32, 54, 4); ctx.fill();
      ctx.strokeStyle = hexA(col, 0.45); ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = hexA(col, 0.16);
      ctx.beginPath(); ctx.arc(42, yy + 27, 16, 0, TAU); ctx.fill();
      ctx.strokeStyle = col; ctx.stroke();
      ctx.fillStyle = col; ctx.font = "bold 12px Consolas, monospace";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(crew[i][3], 42, yy + 27);
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillStyle = hexA(P, 0.95); ctx.font = "bold 13px Consolas, monospace";
      ctx.fillText(crew[i][0], 70, yy + 9);
      ctx.fillStyle = col; ctx.font = "bold 10px Consolas, monospace";
      glowText(ctx, crew[i][1], 70, yy + 29, col, 5);
      ctx.textAlign = "right"; ctx.fillStyle = hexA(P, 0.9);
      ctx.fillText("HR " + crew[i][4], w - 26, yy + 9);
      ctx.strokeStyle = hexA(col, 0.85); ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let k = 0; k <= 40; k++) {
        const pxx = w - 126 + k * 2.4;
        const spike = (k % 12 === 6) ? -10 : (k % 12 === 7 ? 6 : 0);
        const pyy = yy + 40 + Math.sin(k * 0.9) * 1.5 + spike;
        if (k) ctx.lineTo(pxx, pyy); else ctx.moveTo(pxx, pyy);
      }
      ctx.stroke(); ctx.textAlign = "left";
    }
    paintBar(ctx, 18, 196, w - 36, 10, 0.88, P, "O2 RESERVE");
    paintBar(ctx, 18, 226, w - 36, 10, 0.72, G, "WATER");
    paintBar(ctx, 18, 256, w - 36, 10, 0.54, HEX.orange, "RATIONS");
    ctx.fillStyle = hexA(P, 0.9); ctx.font = "bold 10px Consolas, monospace";
    ctx.textAlign = "right"; ctx.textBaseline = "bottom";
    ctx.fillText("88%", w - 18, 194); ctx.fillText("72%", w - 18, 224); ctx.fillText("54%", w - 18, 254);
  }
  function paintAirlock(ctx, w, h) {
    const R = HEX.red, A = HEX.amber, G = HEX.green;
    paintFrame(ctx, w, h, "AIRLOCK CONTROL", R, "EVA GATE");
    ctx.strokeStyle = R; ctx.lineWidth = 4; ctx.shadowColor = R; ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(120, 118); ctx.lineTo(48, 258); ctx.lineTo(192, 258); ctx.closePath(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = R; ctx.font = "bold 52px Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    glowText(ctx, "!", 120, 218, R, 14);
    ctx.font = "bold 11px Consolas, monospace"; ctx.fillStyle = hexA(R, 0.9);
    ctx.fillText("CYCLE REQUIRED", 120, 288);
    const rx = 250;
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillStyle = hexA(G, 0.08); ctx.fillRect(rx, 52, 150, 64);
    ctx.strokeStyle = hexA(G, 0.6); ctx.lineWidth = 1.5; ctx.strokeRect(rx, 52, 150, 64);
    ctx.fillStyle = hexA(HEX.white, 0.85); ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText("INNER DOOR", rx + 12, 62);
    glowText(ctx, "SEALED", rx + 12, 84, G, 6);
    ctx.fillStyle = hexA(A, 0.08); ctx.fillRect(rx + 170, 52, 150, 64);
    ctx.strokeStyle = hexA(A, 0.6); ctx.strokeRect(rx + 170, 52, 150, 64);
    ctx.fillStyle = hexA(HEX.white, 0.85); ctx.fillText("EVA GATE", rx + 182, 62);
    glowText(ctx, "STANDBY", rx + 182, 84, A, 6);
    const gx = 660, gy = 118, gr = 54;
    ctx.strokeStyle = hexA(A, 0.55); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(gx, gy, gr, PI * 0.75, PI * 2.25); ctx.stroke();
    for (let i = 0; i <= 8; i++) {
      const ang = PI * 0.75 + (i / 8) * PI * 1.5;
      ctx.strokeStyle = i > 6 ? R : hexA(A, 0.8);
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(ang) * gr, gy + Math.sin(ang) * gr);
      ctx.lineTo(gx + Math.cos(ang) * (gr - 7), gy + Math.sin(ang) * (gr - 7));
      ctx.stroke();
    }
    const na = PI * 0.75 + 0.78 * PI * 1.5;
    ctx.strokeStyle = HEX.white; ctx.lineWidth = 3; ctx.shadowColor = A; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(na) * (gr - 12), gy + Math.sin(na) * (gr - 12)); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = A; ctx.font = "bold 12px Consolas, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    glowText(ctx, "1.00 ATM", gx, gy + 20, A, 6);
    ctx.fillStyle = hexA(A, 0.6); ctx.font = "bold 9px Consolas, monospace";
    ctx.fillText("PRESSURE", gx, gy + 40);
    const steps = [["SUIT CHECK", true], ["PRESSURE MATCH", true], ["INNER SEAL", true], ["CYCLE CHAMBER", false]];
    ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.font = "bold 11px Consolas, monospace";
    for (let i = 0; i < steps.length; i++) {
      const yy = 150 + i * 26;
      ctx.strokeStyle = steps[i][1] ? G : R; ctx.lineWidth = 1.5;
      ctx.strokeRect(rx + 0.5, yy + 0.5, 12, 12);
      if (steps[i][1]) {
        ctx.strokeStyle = G;
        ctx.beginPath(); ctx.moveTo(rx + 3, yy + 7); ctx.lineTo(rx + 6, yy + 10); ctx.lineTo(rx + 11, yy + 3); ctx.stroke();
      }
      ctx.fillStyle = steps[i][1] ? hexA(HEX.white, 0.85) : R;
      ctx.fillText(steps[i][0], rx + 22, yy);
    }
    ctx.fillStyle = hexA(R, 0.12);
    roundRect(ctx, rx, 300, w - rx - 24, 40, 4); ctx.fill();
    ctx.strokeStyle = hexA(R, 0.8); ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = R; ctx.font = "bold 14px Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    glowText(ctx, "CYCLE REQUIRED BEFORE EVA", rx + (w - rx - 24) / 2, 320, R, 8);
  }
  function paintSign(ctx, w, h, text, sub, accent, code) {
    const color = accent || HEX.amber;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#e6dfcd"); g.addColorStop(1, "#cfc7b2");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    crtNoise(ctx, w, h, "#6b604c", 50);
    ctx.fillStyle = color; ctx.fillRect(0, 0, 12, h);
    ctx.fillStyle = hexA(HEX.ink, 0.85); ctx.fillRect(12, 0, 3, h);
    ctx.strokeStyle = "#8f8672"; ctx.lineWidth = 3; ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = HEX.ink; ctx.font = "bold 34px Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2 + 6, h * 0.42);
    ctx.fillStyle = HEX.dim; ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText(sub || " ", w / 2 + 6, h * 0.74);
    ctx.fillStyle = HEX.ink; ctx.font = "bold 12px Consolas, monospace"; ctx.textAlign = "left";
    ctx.fillText(code || "D-00", 24, 16);
    [[22, h - 14], [w - 16, 14], [w - 16, h - 14]].forEach(function (p) {
      ctx.fillStyle = "#8f8672"; ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, TAU); ctx.fill();
      ctx.fillStyle = "#b5ad9a"; ctx.beginPath(); ctx.arc(p[0] - 1, p[1] - 1, 2, 0, TAU); ctx.fill();
    });
    ctx.fillStyle = color; ctx.fillRect(w - 92, h - 8, 84, 5);
  }
  function paintPlacard(ctx, w, h, text, accent) {
    ctx.fillStyle = "#ddd6c4"; ctx.fillRect(0, 0, w, h);
    crtNoise(ctx, w, h, "#6b604c", 24);
    ctx.strokeStyle = "#8f8672"; ctx.lineWidth = 2; ctx.strokeRect(1, 1, w - 2, h - 2);
    ctx.fillStyle = accent || HEX.amber; ctx.fillRect(0, 0, 8, h);
    ctx.fillStyle = HEX.ink; ctx.font = "bold 26px Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2 + 4, h / 2);
  }
  function paintPoster(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#241610"); g.addColorStop(0.55, "#120b08"); g.addColorStop(1, "#080504");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = "rgba(255,240,214," + (Math.random() * 0.6 + 0.15).toFixed(2) + ")";
      ctx.fillRect(Math.random() * w, Math.random() * h * 0.6, 1.3, 1.3);
    }
    const sun = ctx.createLinearGradient(0, 90, 0, 210);
    sun.addColorStop(0, "#ffc46a"); sun.addColorStop(1, "#c46a3a");
    ctx.fillStyle = sun; ctx.shadowColor = HEX.amber; ctx.shadowBlur = 22;
    ctx.beginPath(); ctx.arc(w / 2, 150, 56, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(20,10,6,0.35)";
    for (let i = 0; i < 4; i++) ctx.fillRect(w / 2 - 56, 128 + i * 16, 112, 5);
    ctx.save();
    ctx.translate(w / 2, 150); ctx.rotate(-0.32);
    ctx.strokeStyle = "#e8d8c4"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(0, 0, 92, 22, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = hexA(HEX.amber, 0.6); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, 102, 27, 0, 0, TAU); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#0a0605";
    ctx.beginPath(); ctx.moveTo(0, 268); ctx.lineTo(64, 216); ctx.lineTo(128, 268); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(110, 268); ctx.lineTo(186, 226); ctx.lineTo(256, 268); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = hexA(HEX.amber, 0.5); ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const yy = 272 + i * i * 1.7;
      ctx.beginPath(); ctx.moveTo(12, yy); ctx.lineTo(w - 12, yy); ctx.stroke();
    }
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "bold 26px Consolas, monospace";
    glowText(ctx, "OUTER RIM", w / 2, 300, "#f2e8d4", 10);
    ctx.font = "bold 11px Consolas, monospace";
    glowText(ctx, "TRANSIT AUTHORITY", w / 2, 326, HEX.amber, 7);
    ctx.font = "bold 10px Consolas, monospace";
    glowText(ctx, "GATEWAY STATION // BERTH 7", w / 2, 348, HEX.green, 6);
    ctx.fillStyle = "rgba(240,228,200,0.4)"; ctx.font = "bold 8px Consolas, monospace";
    ctx.fillText("PRINT 077 // DECK 01", w / 2, 370);
    ctx.strokeStyle = hexA(HEX.amber, 0.7); ctx.lineWidth = 3; ctx.strokeRect(6, 6, w - 12, h - 12);
  }
  function paintHazard(ctx, w, h) {
    ctx.fillStyle = "#241f16"; ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(-w, 0);
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 2 ? "#e8a020" : "#241f16";
      ctx.beginPath();
      ctx.moveTo(i * 32, 0); ctx.lineTo(i * 32 + 22, 0);
      ctx.lineTo(i * 32 + 62, h); ctx.lineTo(i * 32 + 40, h);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = "rgba(0,0,0," + (Math.random() * 0.4).toFixed(2) + ")";
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    ctx.fillStyle = "rgba(255,244,220,0.1)";
    for (let i = 0; i < 12; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 14, 1);
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, h - 7, w, 7); ctx.fillRect(0, 0, w, 4);
  }
  function paintDial(ctx, w, h) {
    ctx.fillStyle = "#171310"; ctx.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, r = w * 0.42;
    ctx.fillStyle = "#e8e2d2"; ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#8f8672"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, TAU); ctx.stroke();
    ctx.strokeStyle = "#c43a24"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, cy, r - 3, PI * 0.75 + PI * 1.5 * 0.78, PI * 2.25); ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = PI * 0.75 + (i / 10) * PI * 1.5;
      ctx.strokeStyle = "#262017"; ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.lineTo(cx + Math.cos(a) * (r - (i % 5 === 0 ? 11 : 7)), cy + Math.sin(a) * (r - (i % 5 === 0 ? 11 : 7)));
      ctx.stroke();
    }
    const na = PI * 0.75 + 0.68 * PI * 1.5;
    ctx.strokeStyle = "#1a150e"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx - Math.cos(na) * 8, cy - Math.sin(na) * 8);
    ctx.lineTo(cx + Math.cos(na) * (r - 13), cy + Math.sin(na) * (r - 13)); ctx.stroke();
    ctx.fillStyle = "#e8a020"; ctx.beginPath(); ctx.arc(cx, cy, 5, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#262017"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = "#262017"; ctx.font = "bold 13px Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("PWR", cx, cy + r * 0.62);
  }
  function paintHUD(ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    const P = HEX.green, cx = w / 2, cy = h / 2 + 6;
    ctx.strokeStyle = hexA(P, 0.9); ctx.lineWidth = 2;
    ctx.shadowColor = P; ctx.shadowBlur = 6;
    ctx.setLineDash([10, 7]);
    ctx.beginPath(); ctx.arc(cx, cy, 62, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(cx - 88, cy); ctx.lineTo(cx - 66, cy);
    ctx.moveTo(cx + 66, cy); ctx.lineTo(cx + 88, cy);
    ctx.moveTo(cx, cy - 84); ctx.lineTo(cx, cy - 66); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 3, 0, TAU); ctx.stroke();
    ctx.strokeStyle = hexA(HEX.amber, 0.95);
    ctx.beginPath();
    ctx.moveTo(cx + 34, cy - 30); ctx.lineTo(cx + 42, cy - 22); ctx.lineTo(cx + 34, cy - 14); ctx.lineTo(cx + 26, cy - 22);
    ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = hexA(P, 0.7);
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
    ctx.fillStyle = hexA(P, 0.95); ctx.textAlign = "left";
    ctx.fillText("NAV // LOCK 0.00", 26, 24);
    ctx.textAlign = "right"; ctx.fillText("ALT ---", w - 26, 24);
    ctx.textAlign = "center"; ctx.textBaseline = "bottom";
    ctx.fillStyle = hexA(HEX.amber, 0.95);
    ctx.fillText("WPN READY", cx, h - 22);
  }
  function paintTopPanel(ctx, w, h, st) {
    st = st || {};
    const D = !!st.D, S = !!st.S;
    const pulseD = !!st.pulseD && D;
    const pulseS = !!st.pulseS && S;
    const hover = !!st.hoverF1;
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
    const P = HEX.green, R = HEX.red;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    roundRect(ctx, 6, 6, w - 12, h - 12, 30);
    const bg = ctx.createLinearGradient(0, 6, 0, h - 6);
    bg.addColorStop(0, "rgba(8,34,22,0.90)");
    bg.addColorStop(0.55, "rgba(3,16,10,0.94)");
    bg.addColorStop(1, "rgba(1,8,5,0.96)");
    ctx.fillStyle = bg; ctx.fill();
    ctx.shadowColor = P; ctx.shadowBlur = hover ? 24 : 14;
    ctx.strokeStyle = hexA(P, hover ? 0.95 : 0.55); ctx.lineWidth = 3; ctx.stroke();
    ctx.shadowBlur = 0;
    roundRect(ctx, 13, 13, w - 26, h - 26, 24);
    ctx.strokeStyle = hexA(P, 0.16); ctx.lineWidth = 1.5; ctx.stroke();
    ctx.save();
    roundRect(ctx, 6, 6, w - 12, h - 12, 30); ctx.clip();
    ctx.fillStyle = hexA(P, 0.035);
    for (let y = 10; y < h; y += 4) ctx.fillRect(6, y, w - 12, 1);
    ctx.restore();
    ctx.strokeStyle = hexA(P, 0.22); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(320, 34); ctx.lineTo(320, h - 34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(704, 34); ctx.lineTo(704, h - 34); ctx.stroke();

    const bx = 24, by = 48, bw = 272, bh = 160;
    roundRect(ctx, bx, by, bw, bh, 24);
    ctx.fillStyle = hover ? hexA(P, 0.24) : hexA(P, 0.09); ctx.fill();
    ctx.shadowColor = P; ctx.shadowBlur = hover ? 20 : 8;
    ctx.strokeStyle = hexA(P, hover ? 1 : 0.62); ctx.lineWidth = hover ? 4 : 3; ctx.stroke();
    ctx.shadowBlur = 0;
    roundRect(ctx, bx + 18, by + 32, 92, 96, 16);
    ctx.fillStyle = hover ? "#c8ffe0" : "#33ff88"; ctx.fill();
    ctx.strokeStyle = "#0a2a18"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = "#03140b";
    ctx.font = "bold 44px Orbitron, 'Share Tech Mono', Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("F1", bx + 64, by + 82);
    ctx.textAlign = "left";
    ctx.font = "bold 32px Orbitron, 'Share Tech Mono', Consolas, monospace";
    glowText(ctx, "ПОМОЩЬ", bx + 128, by + 64, "#e6fff3", 8);
    ctx.font = "bold 15px 'Share Tech Mono', Consolas, monospace";
    ctx.fillStyle = hexA(P, 0.72);
    ctx.fillText("СПРАВКА // HELP", bx + 130, by + 104);

    const cx = 512;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "bold 19px 'Share Tech Mono', Consolas, monospace";
    ctx.fillStyle = hexA(P, 0.72);
    ctx.fillText("ЗВЁЗДНАЯ СИСТЕМА:", cx, 66);
    const sys = (st.system == null || st.system === "") ? " . . ." : String(st.system);
    let fs = 42;
    ctx.font = "bold " + fs + "px Orbitron, 'Share Tech Mono', Consolas, monospace";
    while (fs > 16 && ctx.measureText(sys).width > 330) {
      fs -= 2;
      ctx.font = "bold " + fs + "px Orbitron, 'Share Tech Mono', Consolas, monospace";
    }
    glowText(ctx, sys, cx, 128, "#ecfff4", 10);
    ctx.strokeStyle = hexA(P, 0.35); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - 150, 174); ctx.lineTo(cx + 150, 174); ctx.stroke();
    ctx.font = "bold 14px 'Share Tech Mono', Consolas, monospace";
    ctx.fillStyle = hexA(P, 0.55);
    ctx.fillText("NAV // SYSTEM LINK", cx, 200);

    function drawInd(x, y, letter, caption, on, pulseOn, colorHex) {
      const r = 44 + (pulseOn ? pulse * 3 : 0);
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      if (on) {
        g.addColorStop(0, hexA(colorHex, 0.55));
        g.addColorStop(1, hexA(colorHex, 0.18));
      } else {
        g.addColorStop(0, "rgba(120,120,120,0.35)");
        g.addColorStop(1, "rgba(40,40,40,0.55)");
      }
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = g; ctx.fill();
      ctx.shadowColor = on ? colorHex : "rgba(0,0,0,0.6)";
      ctx.shadowBlur = on ? (pulseOn ? 18 + pulse * 12 : 14) : 6;
      ctx.strokeStyle = on ? colorHex : "rgba(160,160,160,0.55)";
      ctx.lineWidth = on ? 4 : 2;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.font = "bold 40px Orbitron, 'Share Tech Mono', Consolas, monospace";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = on ? (letter === "D" ? "#d6ffe6" : "#ffdede") : "#b9b9b9";
      if (on) { ctx.shadowColor = colorHex; ctx.shadowBlur = 10; }
      ctx.fillText(letter, x, y + 2);
      ctx.shadowBlur = 0;
      ctx.font = "bold 13px 'Share Tech Mono', Consolas, monospace";
      ctx.fillStyle = on ? hexA(colorHex, 0.85) : "rgba(160,160,160,0.55)";
      ctx.fillText(caption, x, y + 68);
    }
    drawInd(800, 112, "D", "DOCK", D, pulseD, P);
    drawInd(924, 112, "S", "SAVE", S, pulseS, R);
    ctx.restore();
  }
  function clamp01(v) {
    const n = Number(v);
    if (!isFinite(n)) return 0;
    return n < 0 ? 0 : (n > 1 ? 1 : n);
  }
  function shieldStatusFor(frac) {
    const f = clamp01(frac);
    if (f < 0.25) return { label: "CRITICAL", color: HEX.red };
    if (f < 0.5) return { label: "LOW POWER", color: HEX.amber };
    return { label: "NOMINAL", color: HEX.green };
  }
  function dashNum(v, def) {
    const n = Number(v);
    return isFinite(n) ? n : def;
  }
  function dashText(ctx, txt, x, y, size, color, align, weight, glow) {
    ctx.font = (weight || "bold") + " " + size + "px Consolas, monospace";
    ctx.textAlign = align || "left";
    ctx.textBaseline = "middle";
    if (glow === 0) {
      ctx.fillStyle = color;
      ctx.fillText(String(txt), x, y);
    } else {
      glowText(ctx, String(txt), x, y, color, glow == null ? 7 : glow);
    }
  }
  function dashFit(ctx, txt, maxW, startSize, minSize, weight) {
    let size = startSize;
    const min = minSize || 14;
    const fontOf = function (s) { return (weight || "bold") + " " + s + "px Consolas, monospace"; };
    ctx.font = fontOf(size);
    while (size > min && ctx.measureText(String(txt)).width > maxW) {
      size -= 2;
      ctx.font = fontOf(size);
    }
    return size;
  }
  function drawDashCell(ctx, x, y, w, h, accent, title, tag) {
    ctx.save();
    roundRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = hexA(accent, 0.055); ctx.fill();
    ctx.strokeStyle = hexA(accent, 0.38); ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = hexA(accent, 0.85); ctx.fillRect(x + 2, y + 18, 5, 44);
    ctx.fillStyle = hexA(accent, 0.18); ctx.fillRect(x + 22, y + 44, w - 44, 1.5);
    dashText(ctx, title, x + 22, y + 24, 20, accent, "left", "bold", 6);
    if (tag) dashText(ctx, tag, x + w - 22, y + 24, 14, hexA(accent, 0.72), "right", "bold", 3);
    ctx.restore();
  }
  function paintDashPips(ctx, x, y, w, h, lit, color) {
    const cols = 5, rows = 2, gap = 8;
    const cw = (w - gap * (cols - 1)) / cols;
    const ch = (h - gap * (rows - 1)) / rows;
    for (let i = 0; i < cols * rows; i++) {
      const r = Math.floor(i / cols), c = i % cols;
      const px = x + c * (cw + gap), py = y + r * (ch + gap);
      const on = i < lit;
      roundRect(ctx, px, py, cw, ch, 5);
      ctx.fillStyle = on ? hexA(color, 0.86) : hexA(color, 0.09); ctx.fill();
      ctx.strokeStyle = hexA(color, on ? 0.95 : 0.32); ctx.lineWidth = 1.5; ctx.stroke();
      if (on) {
        ctx.fillStyle = "rgba(255,255,255,0.24)";
        ctx.fillRect(px + 4, py + 3, cw - 8, 2);
      }
    }
  }
  function paintDashFrame(ctx, w, h, title, sub, accent) {
    const P = accent || HEX.green;
    ctx.fillStyle = "#030609"; ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w * 0.5, h * 0.46, 30, w * 0.5, h * 0.5, w * 0.72);
    g.addColorStop(0, hexA(P, 0.15)); g.addColorStop(0.55, hexA(P, 0.04)); g.addColorStop(1, "rgba(0,0,0,0.62)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = hexA(P, 0.07); ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke(); }
    ctx.fillStyle = hexA(P, 0.14); ctx.fillRect(0, 0, w, 58);
    ctx.fillStyle = hexA(P, 0.9); ctx.fillRect(0, 58, w, 3);
    dashText(ctx, title, 40, 31, 24, P, "left", "bold", 9);
    dashText(ctx, sub, w - 40, 32, 14, hexA(P, 0.78), "right", "bold", 5);
    ctx.strokeStyle = hexA(P, 0.58); ctx.lineWidth = 3; ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.strokeStyle = hexA(P, 0.2); ctx.lineWidth = 1; ctx.strokeRect(10, 10, w - 20, h - 20);
    const corners = [[16, 16, 1, 1], [w - 16, 16, -1, 1], [16, h - 16, 1, -1], [w - 16, h - 16, -1, -1]];
    ctx.strokeStyle = hexA(P, 0.9); ctx.lineWidth = 2.5;
    corners.forEach(function (k) {
      ctx.beginPath();
      ctx.moveTo(k[0] + k[2] * 14, k[1]); ctx.lineTo(k[0], k[1]); ctx.lineTo(k[0], k[1] + k[3] * 14);
      ctx.stroke();
    });
  }
  function paintLiveLeft(ctx, w, h, d) {
    d = d || {};
    const A = HEX.blue;
    paintDashFrame(ctx, w, h, "FLIGHT // HELM", "SHIP-C TELEMETRY", A);
    const X = 24, CW = 720, CH = 216, Y1 = 74, Y2 = 302;
    const HW = (CW - 16) / 2, RX = X + HW + 16;

    const speed = Math.round(dashNum(d.speed, 0));
    const speedMax = Math.max(1, dashNum(d.speedMax, 54));
    const speedFrac = clamp01(d.speedFrac != null ? d.speedFrac : Math.abs(speed) / speedMax);
    const mode = d.speedMode ? String(d.speedMode) : "THR";
    const boost = /[×xX]/.test(mode);
    const speedCol = boost ? HEX.amber : HEX.blue;

    drawDashCell(ctx, X, Y1, CW, CH, A, "SPEED", "THR");
    roundRect(ctx, X + CW - 190, Y1 + 52, 166, 38, 8);
    ctx.fillStyle = hexA(speedCol, boost ? 0.28 : 0.12); ctx.fill();
    ctx.strokeStyle = hexA(speedCol, 0.9); ctx.lineWidth = 2; ctx.stroke();
    dashText(ctx, mode, X + CW - 107, Y1 + 72, 22, speedCol, "center", "bold", 8);

    const spdText = String(speed);
    const spdSize = dashFit(ctx, spdText, 380, 94, 48, "bold");
    ctx.font = "bold " + spdSize + "px Consolas, monospace";
    const spdW = ctx.measureText(spdText).width;
    dashText(ctx, spdText, X + 28, Y1 + 118, spdSize, speedCol, "left", "bold", 14);
    dashText(ctx, "M/S", X + 28 + spdW + 14, Y1 + 136, 26, hexA(speedCol, 0.9), "left", "bold", 6);
    paintSegBar(ctx, X + 28, Y1 + 164, CW - 56, 18, speedFrac, speedCol, 30);
    dashText(ctx, "THRUST VECTOR", X + 28, Y1 + 194, 13, hexA(A, 0.62), "left", "bold", 0);
    dashText(ctx, "MAX " + Math.round(speedMax), X + CW - 28, Y1 + 194, 13, hexA(speedCol, 0.78), "right", "bold", 0);

    const fuel = Math.max(0, Math.min(100, Math.round(dashNum(d.fuel, 100))));
    const fuelFrac = clamp01(d.fuelFrac != null ? d.fuelFrac : fuel / 100);
    const lowFuel = fuelFrac < 0.2;
    const fuelCol = lowFuel ? HEX.red : HEX.amber;
    drawDashCell(ctx, X, Y2, HW, CH, fuelCol, "FUEL", lowFuel ? "LOW" : "PWR");
    roundRect(ctx, X + HW - 142, Y2 + 52, 120, 32, 8);
    ctx.fillStyle = hexA(fuelCol, lowFuel ? 0.26 : 0.12); ctx.fill();
    ctx.strokeStyle = hexA(fuelCol, 0.9); ctx.lineWidth = 2; ctx.stroke();
    dashText(ctx, lowFuel ? "LOW FUEL" : "FEED OK", X + HW - 82, Y2 + 68, 14, fuelCol, "center", "bold", 4);

    const fuelText = String(fuel);
    const fuelSize = dashFit(ctx, fuelText, 170, 64, 34, "bold");
    ctx.font = "bold " + fuelSize + "px Consolas, monospace";
    const fuelW = ctx.measureText(fuelText).width;
    dashText(ctx, fuelText, X + 26, Y2 + 124, fuelSize, fuelCol, "left", "bold", 12);
    dashText(ctx, "%", X + 26 + fuelW + 10, Y2 + 136, 26, hexA(fuelCol, 0.92), "left", "bold", 5);
    paintSegBar(ctx, X + 26, Y2 + 170, HW - 52, 16, fuelFrac, fuelCol, 16);
    dashText(ctx, "H2 FEED // RESERVE", X + 26, Y2 + 200, 12, hexA(fuelCol, 0.64), "left", "bold", 0);
    dashText(ctx, "TANK " + fuel + " / 100", X + HW - 26, Y2 + 200, 12, hexA(fuelCol, 0.8), "right", "bold", 0);

    const shieldMax = Math.max(1, dashNum(d.shieldMax, 120));
    const shield = Math.max(0, Math.round(dashNum(d.shield, shieldMax)));
    const shieldFrac = clamp01(d.shieldFrac != null ? d.shieldFrac : shield / shieldMax);
    const st = shieldStatusFor(shieldFrac);
    const statusCol = st.color;
    const statusLabel = d.shieldStatus ? String(d.shieldStatus) : st.label;
    drawDashCell(ctx, RX, Y2, HW, CH, statusCol, "SHIELD", "DEF");
    roundRect(ctx, RX + HW - 142, Y2 + 52, 120, 32, 8);
    ctx.fillStyle = hexA(statusCol, 0.14); ctx.fill();
    ctx.strokeStyle = hexA(statusCol, 0.9); ctx.lineWidth = 2; ctx.stroke();
    const badgeSize = dashFit(ctx, statusLabel, 102, 14, 11, "bold");
    dashText(ctx, statusLabel, RX + HW - 82, Y2 + 68, badgeSize, statusCol, "center", "bold", 4);

    const shText = String(shield);
    const shSize = dashFit(ctx, shText, 160, 64, 34, "bold");
    ctx.font = "bold " + shSize + "px Consolas, monospace";
    const shW = ctx.measureText(shText).width;
    dashText(ctx, shText, RX + 26, Y2 + 124, shSize, statusCol, "left", "bold", 12);
    dashText(ctx, "SHD", RX + 26 + shW + 10, Y2 + 136, 23, hexA(statusCol, 0.9), "left", "bold", 5);
    paintSegBar(ctx, RX + 26, Y2 + 170, HW - 52, 16, shieldFrac, statusCol, 16);
    dashText(ctx, "GRID // " + statusLabel, RX + 26, Y2 + 200, 12, hexA(statusCol, 0.64), "left", "bold", 0);
    dashText(ctx, "MAX " + Math.round(shieldMax), RX + HW - 26, Y2 + 200, 12, hexA(statusCol, 0.8), "right", "bold", 0);
    crtNoise(ctx, w, h, A, 55);
  }
  function paintLiveRight(ctx, w, h, d) {
    d = d || {};
    const A = HEX.green;
    const B = HEX.amber;
    paintDashFrame(ctx, w, h, "NAV // TACTICAL", "SHIP-C TELEMETRY", A);
    const X = 24, CW = 720, CH = 216, Y1 = 74, Y2 = 302;
    const HW = (CW - 16) / 2, RX = X + HW + 16;

    const heading = ((Math.round(dashNum(d.heading, 0)) % 360) + 360) % 360;
    const headingText = d.headingText ? String(d.headingText) : String(heading).padStart(3, "0") + "°";
    const sector = d.sector == null ? "0,0" : String(d.sector);

    drawDashCell(ctx, X, Y1, CW, CH, A, "SECTOR", "NAV");
    const cx = X + 108, cy = Y1 + 128, r = 54;
    ctx.save();
    ctx.fillStyle = hexA(A, 0.05);
    ctx.beginPath(); ctx.arc(cx, cy, r + 14, 0, TAU); ctx.fill();
    ctx.strokeStyle = hexA(A, 0.85); ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = hexA(A, 0.28); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, r - 10, 0, TAU); ctx.stroke();
    ctx.strokeStyle = hexA(A, 0.55); ctx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      const a = -PI / 2 + (i / 24) * TAU;
      const r1 = r - 2, r2 = r - (i % 6 === 0 ? 13 : 8);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    const card = [["N", 0, -1], ["E", 1, 0], ["S", 0, 1], ["W", -1, 0]];
    for (let i = 0; i < card.length; i++) {
      dashText(ctx, card[i][0], cx + card[i][1] * 70, cy + card[i][2] * 70, 13, hexA(A, 0.72), "center", "bold", 0);
    }
    ctx.translate(cx, cy);
    ctx.rotate(heading * PI / 180);
    ctx.strokeStyle = B; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(0, -r * 0.66); ctx.stroke();
    ctx.fillStyle = B; ctx.shadowColor = B; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.82); ctx.lineTo(-8, -r * 0.56); ctx.lineTo(8, -r * 0.56); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = hexA(A, 0.7); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(0, r * 0.42); ctx.stroke();
    ctx.fillStyle = A; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
    ctx.fillStyle = HEX.crt; ctx.beginPath(); ctx.arc(0, 0, 2, 0, TAU); ctx.fill();
    ctx.restore();

    const xR = X + 236, wR = CW - 236 - 24;
    dashText(ctx, "SECTOR COORDINATES", xR, Y1 + 64, 13, hexA(A, 0.62), "left", "bold", 0);
    const secSize = dashFit(ctx, sector, wR, 62, 28, "bold");
    dashText(ctx, sector, xR, Y1 + 102, secSize, A, "left", "bold", 10);
    ctx.fillStyle = hexA(A, 0.22); ctx.fillRect(xR, Y1 + 134, wR, 1.5);
    dashText(ctx, "BRG", xR, Y1 + 166, 16, hexA(A, 0.68), "left", "bold", 0);
    const hdgSize = dashFit(ctx, headingText, wR * 0.72, 42, 24, "bold");
    dashText(ctx, headingText, xR + wR, Y1 + 166, hdgSize, B, "right", "bold", 8);
    dashText(ctx, "STAR REF // TRUE", xR, Y1 + 190, 13, hexA(A, 0.52), "left", "bold", 0);

    const credits = Math.round(dashNum(d.credits, 1000));
    const crText = String(credits);
    drawDashCell(ctx, X, Y2, HW, CH, B, "CREDITS", "FIN");
    const crSize = dashFit(ctx, crText, 250, 62, 28, "bold");
    ctx.font = "bold " + crSize + "px Consolas, monospace";
    const crW = ctx.measureText(crText).width;
    dashText(ctx, crText, X + 24, Y2 + 110, crSize, B, "left", "bold", 12);
    dashText(ctx, "CR", X + 24 + crW + 10, Y2 + 120, 22, hexA(B, 0.9), "left", "bold", 5);
    const nBars = 10, bGap = 6, bX = X + 26, bW = (HW - 52 - bGap * (nBars - 1)) / nBars, baseY = Y2 + 184;
    ctx.fillStyle = hexA(B, 0.22); ctx.fillRect(bX, baseY + 2, HW - 52, 1.5);
    for (let i = 0; i < nBars; i++) {
      const bx = bX + i * (bW + bGap);
      const v = Math.abs(Math.sin((Math.abs(credits) % 997) * 0.017 + i * 1.73));
      const bh = 8 + Math.round(v * 30);
      const col = i % 3 === 2 ? A : B;
      ctx.fillStyle = hexA(col, 0.14); ctx.fillRect(bx, baseY - 38, bW, 38);
      ctx.fillStyle = hexA(col, 0.86); ctx.fillRect(bx, baseY - bh, bW, bh);
      ctx.fillStyle = "rgba(255,255,255,0.28)"; ctx.fillRect(bx, baseY - bh, bW, 2);
    }
    dashText(ctx, "BANK LINK // LIVE", X + 26, Y2 + 200, 12, hexA(B, 0.66), "left", "bold", 0);
    dashText(ctx, "AVAILABLE FUNDS", X + HW - 26, Y2 + 200, 12, hexA(B, 0.56), "right", "bold", 0);

    const kills = Math.max(0, Math.floor(dashNum(d.kills, 0)));
    drawDashCell(ctx, RX, Y2, HW, CH, A, "KILLS", "CTR");
    const kText = String(kills);
    const kSize = dashFit(ctx, kText, 170, 64, 34, "bold");
    ctx.font = "bold " + kSize + "px Consolas, monospace";
    const kW = ctx.measureText(kText).width;
    dashText(ctx, kText, RX + 26, Y2 + 110, kSize, A, "left", "bold", 12);
    dashText(ctx, "FRG", RX + 26 + kW + 10, Y2 + 120, 22, hexA(A, 0.9), "left", "bold", 5);
    dashText(ctx, "CONFIRMED", RX + HW - 26, Y2 + 110, 13, hexA(A, 0.62), "right", "bold", 0);
    paintDashPips(ctx, RX + 26, Y2 + 146, HW - 52, 44, Math.min(kills, 10), A);
    dashText(ctx, "FRG TRACK // " + Math.min(kills, 10) + " OF 10", RX + 26, Y2 + 202, 12, hexA(A, 0.68), "left", "bold", 0);
    crtNoise(ctx, w, h, A, 55);
  }
  function paintCrateLabel(ctx, w, h, label) {
    ctx.fillStyle = "#ddd6c4"; ctx.fillRect(0, 0, w, h);
    crtNoise(ctx, w, h, "#6b604c", 30);
    ctx.strokeStyle = "#8f8672"; ctx.lineWidth = 3; ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = HEX.amber; ctx.fillRect(3, 3, 10, h - 6);
    ctx.fillStyle = HEX.ink; ctx.font = "bold 26px Consolas, monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(label, 24, h * 0.38);
    ctx.fillStyle = HEX.dim; ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText("MASS 0.84t // SEC-C", 24, h * 0.74);
    let bx = 156;
    while (bx < w - 16) {
      const bw = 2 + Math.floor(Math.random() * 5);
      ctx.fillStyle = Math.random() > 0.25 ? "#262017" : "#c46a3a";
      ctx.fillRect(bx, 16, bw, h - 32);
      bx += bw + 2 + Math.floor(Math.random() * 4);
    }
  }

  /* ============================ shader patches ============================= */
  function makeShipUniforms() {
    return { time: { value: 0 }, neon: { value: 1.1 }, throttle: { value: 0.62 }, screen: { value: 1.05 }, wear: { value: 0.35 } };
  }
  function patchVertex(shader) {
    shader.vertexShader = "varying vec3 vShipPos;\nvarying vec2 vShipUv;\n" +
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
      shader.uniforms.uScreen = U.screen;
      if (opts.uniforms) Object.assign(shader.uniforms, opts.uniforms);
      patchVertex(shader);
      const decl = "uniform float uTime;\nuniform float uNeon;\nuniform float uThrottle;\nuniform float uScreen;\n" +
        "varying vec3 vShipPos;\nvarying vec2 vShipUv;\n" + (opts.decl || "");
      shader.fragmentShader = decl + shader.fragmentShader.replace(
        "#include <map_fragment>",
        opts.replaceMap ? fragBody : "#include <map_fragment>\n" + fragBody
      );
    };
    mat.customProgramCacheKey = function () { return "ShipC:" + key; };
    return mat;
  }
  const LAMP_FRAG = [
    "float fl = 0.94 + 0.06 * sin(uTime * 7.0 + vShipPos.x * 3.0 + vShipPos.z * 2.0);",
    "float warm = 0.97 + 0.03 * sin(uTime * 1.7 + vShipPos.z * 0.8);",
    "diffuseColor.rgb *= fl * warm * (0.7 + uNeon * 0.5);",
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
    "float caA = 0.0015;",
    "vec3 sC;",
    "sC.r = texture2D(map, suv + vec2(caA, 0.0)).r;",
    "sC.g = texture2D(map, suv).g;",
    "sC.b = texture2D(map, suv - vec2(caA, 0.0)).b;",
    "diffuseColor.rgb *= sC;",
    "#endif",
    "float scan = 0.82 + 0.18 * sin(vShipUv.y * 520.0 + uTime * 6.0);",
    "float grille = 0.93 + 0.07 * sin(vShipUv.x * 900.0);",
    "float bandY = fract(uTime * 0.05);",
    "float band = exp(-pow((bandY - vShipUv.y) * 10.0, 2.0)) * 0.10;",
    "float vig = smoothstep(1.05, 0.25, length(vShipUv - 0.5) * 1.5);",
    "float flick = 0.96 + 0.04 * sin(uTime * 37.0 + vShipUv.y * 3.0);",
    "diffuseColor.rgb *= (scan * grille * flick + band) * (0.35 + 0.65 * vig) * (0.55 + uScreen * 0.8);",
    "diffuseColor.rgb += vec3(0.004, 0.006, 0.004) * (1.0 - vig);",
  ].join("\n");
  const HUD_FRAG = [
    "#ifdef USE_MAP",
    "diffuseColor *= texture2D(map, vShipUv);",
    "#endif",
    "float hscan = 0.88 + 0.12 * sin(vShipUv.y * 400.0 + uTime * 7.0);",
    "float hflick = 0.94 + 0.06 * sin(uTime * 39.0);",
    "diffuseColor.rgb *= hscan * hflick * (0.8 + uScreen * 0.9);",
  ].join("\n");
  function patchRim(mat, U, rimColor, power, strength, brush) {
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uTime = U.time;
      shader.uniforms.uWear = U.wear;
      shader.uniforms.uRimColor = { value: new THREE.Color(rimColor) };
      shader.uniforms.uRimPower = { value: power };
      shader.uniforms.uRimStrength = { value: strength };
      patchVertex(shader);
      shader.fragmentShader =
        "uniform float uTime;\nuniform float uWear;\nvarying vec3 vShipPos;\nvarying vec2 vShipUv;\n" +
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
                "float wn = fract(sin(dot(floor(vShipPos * 3.0 + 7.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);\n" +
                "roughnessFactor = clamp(roughnessFactor + (bn - 0.5) * 0.12 + uWear * 0.22, 0.05, 1.0);\n" +
                "diffuseColor.rgb *= 1.0 - uWear * wn * 0.26;"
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
    nostromo: { hull: 0xd8d2c2, mid: 0xc4bcaa, dark: 0x453f33, frame: 0xb2aa96, trim: 0xf2ede0, rough: 0.52, metal: 0.16 },
    ivory:    { hull: 0xe6e1d4, mid: 0xd6d0c0, dark: 0x55503f, frame: 0xc8c2b0, trim: 0xfaf6ea, rough: 0.45, metal: 0.10 },
    olive:    { hull: 0xa8a486, mid: 0x8f8b70, dark: 0x3c3a2c, frame: 0x96927a, trim: 0xd8d4bc, rough: 0.60, metal: 0.20 },
    oxide:    { hull: 0xb06a44, mid: 0x8f5236, dark: 0x3f2a1e, frame: 0x9a6a4a, trim: 0xe8d8c4, rough: 0.58, metal: 0.25 },
  };
  FINISHES.obsidian = FINISHES.nostromo;
  FINISHES.titanium = FINISHES.ivory;
  FINISHES.carmine = FINISHES.oxide;
  FINISHES.aurum = FINISHES.olive;

  function makeMaterials(U, env, grime) {
    const mats = {
      hull: new THREE.MeshStandardMaterial({ color: 0xd8d2c2, map: grime, metalness: 0.16, roughness: 0.52, envMap: env, envMapIntensity: 0.55 }),
      hullMid: new THREE.MeshStandardMaterial({ color: 0xc4bcaa, map: grime, metalness: 0.14, roughness: 0.58, envMap: env, envMapIntensity: 0.45 }),
      hullDark: new THREE.MeshStandardMaterial({ color: 0x453f33, metalness: 0.3, roughness: 0.62, envMap: env, envMapIntensity: 0.4 }),
      panel: new THREE.MeshStandardMaterial({ color: 0xcfc8b6, map: grime, metalness: 0.1, roughness: 0.62, envMap: env, envMapIntensity: 0.4 }),
      panelSoft: new THREE.MeshStandardMaterial({ color: 0xbfb7a4, map: grime, metalness: 0.08, roughness: 0.7, envMap: env, envMapIntensity: 0.35 }),
      frame: new THREE.MeshStandardMaterial({ color: 0xb2aa96, map: grime, metalness: 0.25, roughness: 0.45, envMap: env, envMapIntensity: 0.6 }),
      trim: new THREE.MeshStandardMaterial({ color: 0xf2ede0, metalness: 0.35, roughness: 0.3, envMap: env, envMapIntensity: 0.9 }),
      trimDark: new THREE.MeshStandardMaterial({ color: 0x6b6355, metalness: 0.45, roughness: 0.42, envMap: env, envMapIntensity: 0.6 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x221d16, metalness: 0.05, roughness: 0.95 }),
      cushion: new THREE.MeshStandardMaterial({ color: 0xe9e4d8, map: grime, metalness: 0.02, roughness: 0.82, envMap: env, envMapIntensity: 0.25 }),
      cushionDark: new THREE.MeshStandardMaterial({ color: 0xcfc9bb, metalness: 0.04, roughness: 0.88 }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0xfff4e0, metalness: 0, roughness: 0.08, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, envMap: env, envMapIntensity: 1.4, clearcoat: 1, clearcoatRoughness: 0.1 }),
      canopy: new THREE.MeshPhysicalMaterial({ color: 0xfff4e0, metalness: 0, roughness: 0.06, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.BackSide, envMap: env, envMapIntensity: 1.2 }),
      lampWarm: new THREE.MeshBasicMaterial({ color: C.warm, toneMapped: false }),
      lampAmber: new THREE.MeshBasicMaterial({ color: C.amber, toneMapped: false }),
      lampOrange: new THREE.MeshBasicMaterial({ color: C.orange, toneMapped: false }),
      lampRed: new THREE.MeshBasicMaterial({ color: C.red, toneMapped: false }),
      lampGreen: new THREE.MeshBasicMaterial({ color: C.green, toneMapped: false }),
      lampBlue: new THREE.MeshBasicMaterial({ color: C.blue, toneMapped: false }),
      whiteGlow: new THREE.MeshBasicMaterial({ color: C.white, toneMapped: false }),
      engine: new THREE.MeshBasicMaterial({ color: 0x9a7a55, toneMapped: false }),
    };
    patchRim(mats.hull, U, 0xffd9a0, 3.0, 0.16, true);
    patchRim(mats.hullMid, U, 0xffd9a0, 3.2, 0.1, true);
    patchRim(mats.hullDark, U, 0xffb060, 3.4, 0.07, false);
    patchRim(mats.panel, U, 0xffd9a0, 3.2, 0.07, true);
    patchRim(mats.frame, U, 0xffe9c4, 2.8, 0.14, false);
    patchRim(mats.trim, U, 0xfff6e6, 2.6, 0.16, false);
    patchRim(mats.glass, U, 0xffe9c4, 2.0, 0.3, false);
    patchRim(mats.canopy, U, 0xffe9c4, 2.2, 0.22, false);
    ["lampWarm", "lampAmber", "lampOrange", "lampRed", "lampGreen", "lampBlue", "whiteGlow"].forEach(function (k) {
      patchBasic(mats[k], U, "lamp", LAMP_FRAG);
    });
    patchBasic(mats.engine, U, "engine", ENGINE_FRAG);
    return mats;
  }

  /* ================================ Pilot ================================== */
  const PILOT = {
    floorY: -1.215,
    seat: { hipY: -0.625, z: 0.54, yaw: 0, hip: 1.36, shin: 0.10, chest: 0.12, head: -0.06, arm: 0.38, armOut: 0.06, elbow: 0.90 },
    stand: { x: -0.86, z: 0.42, yaw: -0.35 },
    standCam: { position: [1.15, -0.05, -0.95], target: [-0.55, -0.38, 0.55] },
    sills: [],
  };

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
      this.speed = 0; this.shield = this.SHIELDMAX; this.fuel = 100;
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
      const self = this;
      const group = new THREE.Group();
      group.name = "ShipC_player";
      const U = makeShipUniforms();
      const env = makeEnvTexture();
      const grime = makeGrimeTexture();
      const mats = makeMaterials(U, env, grime);
      const GC = new Map();

      function geo(key, make) { if (!GC.has(key)) GC.set(key, make()); return GC.get(key); }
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
        addBox(g, w + 0.09, h + 0.07, 0.05, frameMaterial, 0, 0, 0);
        addBox(g, w + 0.03, h + 0.03, 0.02, mats.hullDark, 0, 0, 0.028);
        const faceMat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
        patchBasic(faceMat, U, "screen", SCREEN_FRAG, { replaceMap: true });
        const face = new THREE.Mesh(geo("P" + w + "|" + h, function () { return new THREE.PlaneGeometry(w, h); }), faceMat);
        face.position.z = 0.042;
        g.add(face);
        if (accentMaterial) addBox(g, w * 0.94, 0.009, 0.012, accentMaterial, 0, -h / 2 - 0.05, 0.03);
        g.position.set(x, y, z);
        g.rotation.set(rx || 0, ry || 0, rz || 0);
        parent.add(g);
        return g;
      }
      function addCRT(parent, texture, w, h, x, y, z, rx, ry, rz, lampMat) {
        const g = new THREE.Group();
        addBox(g, w + 0.15, h + 0.14, 0.15, mats.frame, 0, 0, -0.02);
        addBox(g, w + 0.06, h + 0.06, 0.03, mats.hullDark, 0, 0, 0.055);
        const faceMat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
        patchBasic(faceMat, U, "screen", SCREEN_FRAG, { replaceMap: true });
        const face = new THREE.Mesh(geo("P" + w + "|" + h, function () { return new THREE.PlaneGeometry(w, h); }), faceMat);
        face.position.z = 0.074;
        g.add(face);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (k) {
          addCyl(g, 0.008, 0.008, 0.012, 6, mats.trimDark, k[0] * (w / 2 + 0.05), k[1] * (h / 2 + 0.045), 0.056, PI / 2, 0, 0);
        });
        addBox(g, 0.05, 0.012, 0.012, lampMat || mats.lampAmber, -w / 2 + 0.04, -h / 2 - 0.048, 0.056);
        addBox(g, 0.02, 0.012, 0.012, mats.lampGreen, w / 2 - 0.07, -h / 2 - 0.048, 0.056);
        addBox(g, 0.02, 0.012, 0.012, mats.lampRed, w / 2 - 0.035, -h / 2 - 0.048, 0.056);
        g.position.set(x, y, z);
        g.rotation.set(rx || 0, ry || 0, rz || 0);
        parent.add(g);
        return g;
      }
      function addSign(parent, texture, w, h, x, y, z, ry) {
        const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, transparent: true, side: THREE.DoubleSide });
        return addMesh(parent, geo("P" + w + "|" + h, function () { return new THREE.PlaneGeometry(w, h); }), material, x, y, z, 0, ry || 0, 0);
      }
      function addKeyboard(parent, x, y, z, ry, cols, rows, kw) {
        const g = new THREE.Group();
        g.position.set(x, y, z); g.rotation.y = ry || 0; g.rotation.x = -0.1;
        parent.add(g);
        const w = cols * kw + 0.06, d = rows * kw + 0.06;
        addBox(g, w, 0.03, d, mats.hullDark, 0, 0, 0);
        addBox(g, w + 0.02, 0.012, d + 0.02, mats.frame, 0, -0.014, 0);
        const keyGeo = geo("KEY" + kw, function () { return new THREE.BoxGeometry(kw * 0.8, 0.024, kw * 0.8); });
        const km = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.05 });
        const inst = new THREE.InstancedMesh(keyGeo, km, cols * rows);
        inst.frustumCulled = false;
        const m4 = new THREE.Matrix4(), col = new THREE.Color();
        let i = 0;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          m4.makeTranslation((c - (cols - 1) / 2) * kw, 0.027, (r - (rows - 1) / 2) * kw);
          inst.setMatrixAt(i, m4);
          const rnd = Math.random();
          if (rnd > 0.95) col.set(C.amber);
          else if (rnd > 0.92) col.set(C.red);
          else if (rnd > 0.88) col.set(C.green);
          else col.set(0xd9d3c2).offsetHSL(0, 0, (Math.random() - 0.5) * 0.07);
          inst.setColorAt(i, col);
          i++;
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        g.add(inst);
        return g;
      }
      function addButtonPanel(parent, w, h, cols, rows, x, y, z, rx, ry, rz) {
        const g = new THREE.Group();
        g.position.set(x, y, z); g.rotation.set(rx || 0, ry || 0, rz || 0);
        parent.add(g);
        addBox(g, w, h, 0.05, mats.frame, 0, 0, 0);
        addBox(g, w - 0.04, h - 0.04, 0.02, mats.panel, 0, 0, 0.026);
        const n = cols * rows;
        const bw = (w - 0.1) / cols, bh = (h - 0.1) / rows;
        const btnGeo = geo("BTN" + bw.toFixed(3) + "|" + bh.toFixed(3), function () { return new THREE.BoxGeometry(bw * 0.62, bh * 0.5, 0.016); });
        const btnMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.08 });
        const btns = new THREE.InstancedMesh(btnGeo, btnMat, n);
        btns.frustumCulled = false;
        const lampGeo = geo("LT" + bw.toFixed(3) + "|" + bh.toFixed(3), function () { return new THREE.BoxGeometry(bw * 0.62, bh * 0.16, 0.01); });
        const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
        const lamps = new THREE.InstancedMesh(lampGeo, lampMat, n);
        lamps.frustumCulled = false;
        const m4 = new THREE.Matrix4(), col = new THREE.Color();
        const palette = [C.amber, C.amber, C.red, C.green, C.warm, C.orange];
        let i = 0;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const px = (c - (cols - 1) / 2) * bw, py = (r - (rows - 1) / 2) * bh;
          m4.makeTranslation(px, py - bh * 0.1, 0.042);
          btns.setMatrixAt(i, m4);
          col.set(0xd9d3c2).offsetHSL(0, 0, (Math.random() - 0.5) * 0.08);
          btns.setColorAt(i, col);
          m4.makeTranslation(px, py + bh * 0.26, 0.04);
          lamps.setMatrixAt(i, m4);
          col.set(Math.random() < 0.42 ? palette[Math.floor(Math.random() * palette.length)] : 0x3a342a);
          lamps.setColorAt(i, col);
          i++;
        }
        btns.instanceMatrix.needsUpdate = true;
        lamps.instanceMatrix.needsUpdate = true;
        if (btns.instanceColor) btns.instanceColor.needsUpdate = true;
        if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
        g.add(btns); g.add(lamps);
        return g;
      }
      function addToggle(parent, x, y, z, on, rx) {
        const g = new THREE.Group();
        g.position.set(x, y, z); g.rotation.x = rx || 0;
        parent.add(g);
        addCyl(g, 0.013, 0.015, 0.012, 8, mats.trimDark, 0, 0, 0);
        addBox(g, 0.008, 0.036, 0.008, mats.trim, 0, 0.018, 0, on ? -0.5 : 0.5, 0, 0);
        addSphere(g, 0.007, 6, 5, mats.trim, 0, 0.034, on ? -0.009 : 0.009);
        return g;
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
      hazardTex.wrapS = hazardTex.wrapT = THREE.RepeatWrapping;
      hazardTex.repeat.set(1.4, 1);
      mats.hazard = new THREE.MeshBasicMaterial({ map: hazardTex, toneMapped: false, side: THREE.DoubleSide });
      const grateTex = makeGrateTexture();
      const grateMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: grateTex, metalness: 0.3, roughness: 0.7, envMap: env, envMapIntensity: 0.3 });
      const liveLeft = makeDynamicTexture(768, 544, paintLiveLeft);
      const liveRight = makeDynamicTexture(768, 544, paintLiveRight);
      const shieldMaxInit = self.SHIELDMAX > 0 ? self.SHIELDMAX : 1;
      const shieldFracInit = clamp01(self.shield / shieldMaxInit);
      const initialHud = {
        speed: self.speed,
        speedMax: self.maxSpeed,
        speedFrac: clamp01(Math.abs(self.speed) / Math.max(1, self.maxSpeed)),
        speedMode: "THR",
        shield: self.shield,
        shieldMax: self.SHIELDMAX,
        shieldFrac: shieldFracInit,
        shieldStatus: shieldStatusFor(shieldFracInit).label,
        fuel: self.fuel,
        fuelFrac: clamp01(self.fuel / 100),
        credits: 1000,
        kills: 0,
        sector: "0,0",
        heading: 0,
        headingText: "000°",
      };
      liveLeft.redraw(initialHud);
      liveRight.redraw(initialHud);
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
      function placardTex(text, accent) {
        return makeTexture(256, 64, function (ctx, w, h) { paintPlacard(ctx, w, h, text, accent); });
      }
      const signLivingTex = signTex("LIVING DECK", "CREW QUARTERS // DECK 01", HEX.amber, "D-01");
      const signCargoTex = signTex("CARGO BAY", "FREIGHT LOCK // DECK 02", HEX.green, "D-02");
      const signAirlockTex = signTex("AIRLOCK", "EVA CHAMBER // DECK 03", HEX.red, "D-03");
      const signCockpitTex = signTex("COCKPIT", "FLIGHT DECK // DECK 00", HEX.warm, "D-00");
      const signGateTex = signTex("EVA GATE", "STERN EXIT // CYCLE FIRST", HEX.red, "G-01");
      const signGateInTex = signTex("EVA EXIT", "KEEP CLEAR WHILE MOVING", HEX.amber, "G-01");
      const placards = [placardTex("ECS", HEX.amber), placardTex("PWR", HEX.orange), placardTex("O2", HEX.green), placardTex("COMM", HEX.blue)];

      /* ------------------------------- floor ------------------------------- */
      const floorGroup = new THREE.Group(); floorGroup.name = "ShipC_floor"; group.add(floorGroup);
      const floorBase = addBox(floorGroup, 4.16, 0.16, 17.4, grateMat, 0, -1.32, 6.0);
      floorBase.receiveShadow = true;
      addBox(floorGroup, 1.1, 0.025, 16.9, mats.panelSoft, 0, -1.225, 6.0);
      for (let z = -2.1; z <= 14.1; z += 1.3) addBox(floorGroup, 3.92, 0.03, 0.05, mats.trimDark, 0, -1.215, z);
      addBox(floorGroup, 0.06, 0.025, 16.8, mats.lampAmber, -1.72, -1.21, 6.0);
      addBox(floorGroup, 0.06, 0.025, 16.8, mats.lampAmber, 1.72, -1.21, 6.0);
      addBox(floorGroup, 0.035, 0.025, 16.6, mats.lampWarm, -0.58, -1.208, 6.0);
      addBox(floorGroup, 0.035, 0.025, 16.6, mats.lampWarm, 0.58, -1.208, 6.0);
      for (let i = 0; i < 7; i++) {
        addBox(floorGroup, 0.65, 0.028, 0.72, i % 2 ? mats.panel : mats.panelSoft, -1.0, -1.205, -1.2 + i * 0.82);
        addBox(floorGroup, 0.65, 0.028, 0.72, i % 2 ? mats.panelSoft : mats.panel, 1.0, -1.205, -1.2 + i * 0.82);
      }
      addBox(floorGroup, 1.3, 0.03, 0.09, mats.lampAmber, 0, -1.205, 6.9);
      addBox(floorGroup, 1.3, 0.03, 0.09, mats.lampOrange, 0, -1.205, 10.9);
      addBox(floorGroup, 1.3, 0.03, 0.09, mats.lampRed, 0, -1.205, 13.7);
      [[6.4, mats.lampAmber], [10.4, mats.lampOrange], [13.2, mats.lampRed]].forEach(function (cfg) {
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
        addBox(ceilingGroup, 0.34, 0.05, 0.1, mats.lampWarm, -1.65, 1.50, z + 0.35);
        addBox(ceilingGroup, 0.34, 0.05, 0.1, mats.lampWarm, 1.65, 1.50, z + 0.35);
      }
      for (let z = 2.55; z <= 13.8; z += 1.15) {
        addBox(ceilingGroup, 3.0, 0.025, 1.02, mats.glass, 0, 1.63, z);
        addBox(ceilingGroup, 3.05, 0.05, 0.08, mats.trimDark, 0, 1.64, z - 0.56);
      }
      [3.2, 6.4, 9.6, 12.8].forEach(function (z, i) {
        addBox(ceilingGroup, 1.56, 0.06, 0.66, mats.frame, 0, 1.52, z);
        addBox(ceilingGroup, 1.4, 0.035, 0.52, i === 3 ? mats.lampAmber : mats.whiteGlow, 0, 1.49, z);
        glowSprite(ceilingGroup, i === 3 ? HEX.amber : HEX.warm, 1.9, 0, 1.38, z, 0.16);
      });
      addBox(ceilingGroup, 0.06, 0.035, 16.7, mats.lampWarm, -1.62, 1.52, 6.0);
      addBox(ceilingGroup, 0.06, 0.035, 16.7, mats.lampWarm, 1.62, 1.52, 6.0);
      addCyl(ceilingGroup, 0.045, 0.045, 16.6, 8, mats.trim, -1.78, 1.44, 6.0, PI / 2, 0, 0);
      addCyl(ceilingGroup, 0.045, 0.045, 16.6, 8, mats.trim, 1.78, 1.44, 6.0, PI / 2, 0, 0);

      /* ------------------------------- walls ------------------------------- */
      const wallLGroup = new THREE.Group(); wallLGroup.name = "ShipC_wall_L"; group.add(wallLGroup);
      const wallRGroup = new THREE.Group(); wallRGroup.name = "ShipC_wall_R"; group.add(wallRGroup);
      function buildSideWall(wall, side) {
        const x = side * 2.05;
        for (let i = 0; i < 10; i++) {
          const z = -2.15 + i * 1.67;
          const zc = z + 0.78;
          addMesh(wall, geo("P1.56|2.31", function () { return new THREE.PlaneGeometry(1.56, 2.31); }), mats.glass, x, 0.28, zc, 0, side * PI / 2, 0);
          addBox(wall, 0.13, 0.34, 1.56, mats.hullDark, x + side * 0.02, -1.055, zc);
          addBox(wall, 0.11, 0.07, 1.56, mats.frame, x, -0.855, zc);
          addBox(wall, 0.09, 0.08, 1.54, mats.frame, x, 1.43, zc);
          addBox(wall, 0.035, 0.03, 1.24, i % 2 ? mats.lampWarm : mats.lampAmber, x - side * 0.105, 0.29, zc);
          if (i % 2 === 0) {
            for (let l = 0; l < 3; l++) {
              addBox(wall, 0.02, 0.02, 0.02, l === 1 ? mats.lampGreen : mats.lampAmber, x - side * 0.1, -0.96, z + 0.52 + l * 0.09);
            }
          }
          if (i < 9) {
            const zr = z + 1.67;
            addBox(wall, 0.11, 2.62, 0.11, mats.frame, x, 0.12, zr);
            addBox(wall, 0.035, 2.31, 0.03, mats.trimDark, x - side * 0.07, 0.28, zr);
            if (i % 3 === 0) addBox(wall, 0.02, 0.72, 0.025, mats.lampWarm, x - side * 0.09, 0.46, zr);
          }
        }
        addCyl(wall, 0.035, 0.035, 16.6, 8, mats.trim, x - side * 0.16, -0.95, 6.0, PI / 2, 0, 0);
        addCyl(wall, 0.022, 0.022, 16.5, 7, mats.trim, x - side * 0.17, -0.83, 6.0, PI / 2, 0, 0);
        for (let z = 2.0; z <= 12.0; z += 2.5) {
          addTorus(wall, 0.055, 0.014, 6, 14, mats.trimDark, x - side * 0.16, -0.95, z, 0, 0, 0);
        }
        for (let z = -1.0; z <= 13.5; z += 2.4) addBox(wall, 0.06, 0.045, 0.22, mats.lampWarm, x - side * 0.1, -0.8, z);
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
      ], 0.011, mats.lampAmber, 32, 5);
      addCRT(cockpitGroup, liveLeft.texture, 0.64, 0.45, -1.08, -0.31, -1.27, -0.36, 0.32, 0, mats.lampBlue);
      addCRT(cockpitGroup, liveRight.texture, 0.64, 0.45, 1.08, -0.31, -1.27, -0.36, -0.32, 0, mats.lampAmber);
      const radarMount = new THREE.Group();
      radarMount.name = "ShipC_radar_mount";
      radarMount.position.set(0, -0.468, -1.28);
      radarMount.rotation.x = -0.36;
      cockpitGroup.add(radarMount);
      group.userData.radarMount = radarMount;
      addBox(radarMount, 1.16, 0.84, 0.14, mats.frame, 0, 0, -0.07);
      addBox(radarMount, 1.10, 0.78, 0.03, mats.hullDark, 0, 0, 0.005);
      addBox(radarMount, 1.02, 0.70, 0.02, mats.rubber, 0, 0, 0.03);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (k) {
        addCyl(radarMount, 0.013, 0.013, 0.02, 6, mats.trimDark, k[0] * 0.53, k[1] * 0.37, 0.045, PI / 2, 0, 0);
      });
      addBox(radarMount, 0.46, 0.014, 0.014, mats.lampBlue, 0, 0.405, 0.046);
      addBox(radarMount, 0.46, 0.014, 0.014, mats.lampAmber, 0, -0.405, 0.046);
      for (let i = 0; i < 6; i++) {
        const lx = -0.47 + i * 0.028;
        addBox(radarMount, 0.016, 0.012, 0.012, i % 2 ? mats.lampBlue : mats.lampAmber, lx, 0.405, 0.046);
        addBox(radarMount, 0.016, 0.012, 0.012, i % 2 ? mats.lampAmber : mats.lampBlue, -lx, -0.405, 0.046);
      }
      /* annunciator hood — raised ABOVE the pilot eye line so the forward view stays clear */
      const hood = addButtonPanel(cockpitGroup, 2.3, 0.34, 18, 3, 0, 0.8, -1.6, 0.95, 0, 0);
      addBox(cockpitGroup, 2.4, 0.06, 0.12, mats.frame, 0, 0.98, -1.66, 0.95, 0, 0);
      for (let i = 0; i < 6; i++) addToggle(hood, -0.95 + i * 0.12, -0.12, 0.05, i % 2 === 0, 0);
      const dialMat = new THREE.MeshBasicMaterial({ map: dialTex, toneMapped: false });
      patchBasic(dialMat, U, "screen", SCREEN_FRAG, { replaceMap: true });
      addMesh(hood, geo("P0.1|0.1", function () { return new THREE.PlaneGeometry(0.1, 0.1); }), dialMat, 0.86, 0, 0.05);
      addMesh(hood, geo("P0.1|0.1", function () { return new THREE.PlaneGeometry(0.1, 0.1); }), dialMat, 1.02, 0, 0.05);
      addBox(cockpitGroup, 2.7, 0.05, 0.62, mats.panel, 0, -0.82, -0.98, -0.06, 0, 0);
      addBox(cockpitGroup, 2.74, 0.04, 0.06, mats.frame, 0, -0.8, -0.68);
      addKeyboard(cockpitGroup, -0.62, -0.78, -0.95, 0.04, 12, 4, 0.046);
      addKeyboard(cockpitGroup, 0.5, -0.78, -0.97, -0.05, 10, 4, 0.046);
      addCyl(cockpitGroup, 0.05, 0.06, 0.03, 12, mats.hullDark, 1.12, -0.78, -0.9);
      addSphere(cockpitGroup, 0.045, 12, 10, mats.trim, 1.12, -0.75, -0.9);
      for (let i = 0; i < 7; i++) {
        const x = 0.82 + i * 0.055;
        const led = i % 3 === 0 ? mats.lampAmber : (i % 3 === 1 ? mats.lampWarm : mats.lampGreen);
        addBox(cockpitGroup, 0.024, 0.014, 0.012, led, x, -0.62, -1.29);
        addBox(cockpitGroup, 0.024, 0.014, 0.012, led, -x, -0.62, -1.29);
      }
      for (let s = -1; s <= 1; s += 2) {
        const consoleGroup = new THREE.Group();
        consoleGroup.position.set(s * 1.42, -0.83, -1.0);
        consoleGroup.rotation.y = -s * 0.68;
        cockpitGroup.add(consoleGroup);
        addBox(consoleGroup, 0.52, 0.12, 0.54, mats.hullDark, 0, 0, 0);
        addBox(consoleGroup, 0.48, 0.04, 0.48, mats.panel, 0, 0.075, -0.01);
        addScreen(consoleGroup, s < 0 ? systemsTex : navTex, 0.34, 0.17, mats.frame, 0, 0.14, -0.1, -0.58, 0, 0, s < 0 ? mats.lampAmber : mats.lampGreen);
        for (let i = 0; i < 5; i++) addToggle(consoleGroup, -0.16 + i * 0.07, 0.1, 0.16, (i + (s > 0 ? 1 : 0)) % 2 === 0, -0.3);
        for (let i = 0; i < 4; i++) {
          addBox(consoleGroup, 0.035, 0.018, 0.028, i % 2 ? mats.lampAmber : mats.lampRed, -0.12 + i * 0.08, 0.1, 0.23, -0.3, 0, 0);
        }
        if (s < 0) {
          addBox(consoleGroup, 0.1, 0.04, 0.16, mats.hullDark, -0.16, 0.1, 0.02);
          addCyl(consoleGroup, 0.014, 0.018, 0.18, 8, mats.trimDark, -0.16, 0.18, -0.01, -0.5, 0, 0);
          addSphere(consoleGroup, 0.032, 10, 8, mats.lampAmber, -0.16, 0.26, -0.05);
        } else {
          for (let i = 0; i < 3; i++) {
            addCyl(consoleGroup, 0.012, 0.012, 0.05, 6, mats.trim, 0.14, 0.12, -0.05 + i * 0.09, 0.4, 0, 0);
            addBox(consoleGroup, 0.02, 0.012, 0.02, i === 1 ? mats.lampRed : mats.lampGreen, 0.14, 0.15, -0.05 + i * 0.09);
          }
        }
      }
      addButtonPanel(cockpitGroup, 1.0, 0.3, 10, 2, 0, 1.3, -0.5, 0.42, 0, 0);
      addBox(cockpitGroup, 0.16, 0.02, 0.22, mats.trimDark, -0.18, -1.12, -0.85, -0.6, 0, 0);
      addBox(cockpitGroup, 0.16, 0.02, 0.22, mats.trimDark, 0.18, -1.12, -0.85, -0.6, 0, 0);
      const holoGroup = new THREE.Group();
      holoGroup.position.set(0, -0.775, -1.06);
      holoGroup.userData.baseY = -0.775;
      cockpitGroup.add(holoGroup);
      addCyl(holoGroup, 0.055, 0.07, 0.035, 12, mats.hullDark, 0, -0.062, 0);
      addTorus(holoGroup, 0.062, 0.008, 6, 18, mats.lampAmber, 0, -0.045, 0, PI / 2, 0, 0);
      for (let i = 0; i < 4; i++) {
        const ha = PI / 4 + i * PI / 2;
        addBox(holoGroup, 0.014, 0.012, 0.014, mats.lampBlue, Math.cos(ha) * 0.058, -0.042, Math.sin(ha) * 0.058);
      }
      const holoMat = new THREE.ShaderMaterial({
        uniforms: { uTime: U.time, uColor: { value: new THREE.Color(C.amber) } },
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
      const holoSphere = new THREE.Mesh(geo("HS_EMITTER", function () { return new THREE.SphereGeometry(0.04, 20, 14); }), holoMat);
      holoGroup.add(holoSphere);
      const holoEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.04, 1)),
        new THREE.LineBasicMaterial({ color: C.amber, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, toneMapped: false })
      );
      holoGroup.add(holoEdges);
      addTorus(holoGroup, 0.058, 0.0045, 6, 24, mats.lampAmber, 0, 0.012, 0, PI / 2.3, 0, 0);
      glowSprite(holoGroup, HEX.amber, 0.22, 0, 0.005, 0, 0.24);
      animated.holo = holoGroup;
      const hudGroup = new THREE.Group(); hudGroup.name = "ShipC_hud"; cockpitGroup.add(hudGroup);
      const hudMat = new THREE.MeshBasicMaterial({
        map: hudTex, transparent: true, opacity: 0.42, toneMapped: false,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      patchBasic(hudMat, U, "hud", HUD_FRAG, { replaceMap: true });
      addMesh(hudGroup, geo("P0.5|0.28", function () { return new THREE.PlaneGeometry(0.5, 0.28); }), hudMat, 0, 0.1, -0.95, -0.06, 0, 0);
      addBox(hudGroup, 0.06, 0.02, 0.04, mats.hullDark, 0, -0.06, -0.93);
      addBox(hudGroup, 0.02, 0.14, 0.015, mats.trimDark, 0, 0.01, -0.945, -0.06, 0, 0);

      /* -------------------- 3D top panel (F1 / system / D-S) ---------------- */
      const topPanelState = { D: false, S: false, pulseD: false, pulseS: false, system: " . . .", hoverF1: false };
      const topPanelCanvas = document.createElement("canvas");
      topPanelCanvas.width = 1024; topPanelCanvas.height = 256;
      const topPanelCtx = topPanelCanvas.getContext("2d");
      const topPanelTex = new THREE.CanvasTexture(topPanelCanvas);
      topPanelTex.colorSpace = THREE.SRGBColorSpace;
      topPanelTex.anisotropy = 8;
      topPanelTex.minFilter = THREE.LinearFilter;
      topPanelTex.magFilter = THREE.LinearFilter;
      topPanelTex.generateMipmaps = false;
      let topPanelDisposed = false;
      let topPanelLastPulseDraw = 0;
      function redrawTopPanel() {
        if (topPanelDisposed || !topPanelCtx || !topPanelTex) return;
        paintTopPanel(topPanelCtx, topPanelCanvas.width, topPanelCanvas.height, topPanelState);
        topPanelTex.needsUpdate = true;
      }
      function topPanelTick() {
        if (topPanelDisposed) return;
        if (!((topPanelState.pulseD && topPanelState.D) || (topPanelState.pulseS && topPanelState.S))) return;
        const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        if (now - topPanelLastPulseDraw < 50) return;
        topPanelLastPulseDraw = now;
        redrawTopPanel();
      }
      redrawTopPanel();
      const topPanelMat = new THREE.MeshBasicMaterial({
        map: topPanelTex, transparent: true, depthTest: false, depthWrite: false,
        toneMapped: false, side: THREE.DoubleSide,
      });
      const topPanelMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.5), topPanelMat);
      topPanelMesh.name = "ShipC_top_panel_mesh";
      topPanelMesh.renderOrder = 100;
      topPanelMesh.frustumCulled = false;
      topPanelMesh.onBeforeRender = topPanelTick;
      const topPanel = new THREE.Group();
      topPanel.name = "ShipC_top_panel";
      topPanel.add(topPanelMesh);
      group.userData.topPanel = topPanel;
      if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === "function") {
        document.fonts.ready.then(function () { redrawTopPanel(); });
      }

      /* -------------------- canopy: panoramic windshield --------------------
         Curved wraparound glazing from dash top (-0.37) to ceiling (1.49),
         ~3.7 m wide — clear forward glass area is more than double r1. */
      const canopyGroup = new THREE.Group(); canopyGroup.name = "ShipC_canopy"; group.add(canopyGroup);
      const bubble = new THREE.Mesh(geo("canopy", function () { return new THREE.SphereGeometry(3.9, 36, 20); }), mats.canopy);
      bubble.position.set(0, 0.05, 0.4);
      bubble.renderOrder = 5;
      canopyGroup.add(bubble);
      const WS_R = 2.35, WS_HALF = 0.92, WS_CZ = 0.35;
      const wsGeo = new THREE.CylinderGeometry(WS_R, WS_R, 1.86, 32, 1, true, PI - WS_HALF, WS_HALF * 2);
      const windshield = new THREE.Mesh(wsGeo, mats.glass);
      windshield.position.set(0, 0.56, WS_CZ);
      windshield.renderOrder = 4;
      canopyGroup.add(windshield);
      function wsPoint(a, y) { return [WS_R * Math.sin(a), y, WS_CZ + WS_R * Math.cos(a)]; }
      for (let s = -1; s <= 1; s += 2) {
        const a = PI + s * WS_HALF;
        const p0 = wsPoint(a, -0.37), p1 = wsPoint(a, 0.56), p2 = wsPoint(a, 1.49);
        addTube(canopyGroup, [p0, p1, p2], 0.05, mats.frame, 12, 7);
        addTube(canopyGroup, [
          [s * 1.8, -0.62, -1.3], [s * 1.86, -0.37, -1.1],
        ], 0.055, mats.hullMid, 8, 6);
        /* slim quarter mullions */
        const am = PI + s * 0.5;
        addTube(canopyGroup, [wsPoint(am, -0.36), wsPoint(am, 1.48)], 0.018, mats.trimDark, 6, 5);
      }
      const topArc = [], lampArc = [], botArc = [];
      for (let i = 0; i <= 10; i++) {
        const a = PI - WS_HALF + (i / 10) * WS_HALF * 2;
        topArc.push(wsPoint(a, 1.49));
        lampArc.push(wsPoint(a, 1.44));
        botArc.push(wsPoint(a, -0.36));
      }
      addTube(canopyGroup, topArc, 0.045, mats.frame, 32, 7);
      addTube(canopyGroup, lampArc, 0.012, mats.lampWarm, 32, 5);
      addTube(canopyGroup, botArc, 0.05, mats.frame, 32, 7);
      addBox(canopyGroup, 0.18, 0.04, 0.09, mats.hullDark, 0, 1.52, -1.98);
      addBox(canopyGroup, 0.07, 0.018, 0.022, mats.lampAmber, 0, 1.49, -1.94);

      /* ------------------------- nose: lowered & shorter -------------------- */
      const noseGroup = new THREE.Group(); noseGroup.name = "ShipC_nose"; group.add(noseGroup);
      const noseGeo = new THREE.CylinderGeometry(0.03, 1.05, 2.8, 4, 1);
      noseGeo.rotateY(PI / 4); noseGeo.rotateX(-PI / 2);
      const nose = new THREE.Mesh(noseGeo, mats.hull);
      nose.scale.set(1.35, 0.3, 1);
      nose.position.set(0, -0.95, -2.7);
      nose.castShadow = true;
      noseGroup.add(nose);
      addTube(noseGroup, [[0, -0.72, -1.35], [0, -0.85, -2.7], [0, -0.93, -4.0]], 0.012, mats.lampAmber, 16, 5);
      addSphere(noseGroup, 0.09, 12, 10, mats.lampAmber, 0, -0.98, -3.3);
      addTorus(noseGroup, 0.1, 0.018, 8, 18, mats.trim, 0, -0.98, -3.3, PI / 2, 0, 0);
      glowSprite(noseGroup, HEX.amber, 0.5, 0, -0.98, -3.35, 0.25);
      addBox(noseGroup, 0.12, 0.03, 0.06, mats.whiteGlow, -0.5, -1.05, -2.4);
      addBox(noseGroup, 0.12, 0.03, 0.06, mats.whiteGlow, 0.5, -1.05, -2.4);
      addBox(noseGroup, 0.05, 0.1, 1.4, mats.hullMid, -0.62, -0.88, -2.1, 0, 0.12, 0);
      addBox(noseGroup, 0.05, 0.1, 1.4, mats.hullMid, 0.62, -0.88, -2.1, 0, -0.12, 0);

      /* ------------------------- chair: ribbed white ------------------------ */
      const chairGroup = new THREE.Group(); chairGroup.name = "ShipC_chair";
      chairGroup.position.set(0, -0.7, 0.72);
      group.add(chairGroup);
      addBox(chairGroup, 0.1, 0.04, 1.1, mats.trimDark, -0.3, -0.68, 0);
      addBox(chairGroup, 0.1, 0.04, 1.1, mats.trimDark, 0.3, -0.68, 0);
      addCyl(chairGroup, 0.28, 0.34, 0.16, 18, mats.hullDark, 0, -0.62, 0);
      addCyl(chairGroup, 0.075, 0.09, 0.46, 12, mats.trimDark, 0, -0.36, 0);
      addTorus(chairGroup, 0.16, 0.018, 8, 20, mats.lampAmber, 0, -0.57, 0, PI / 2, 0, 0);
      addBox(chairGroup, 0.74, 0.14, 0.68, mats.cushionDark, 0, -0.1, 0);
      for (let i = 0; i < 7; i++) addBox(chairGroup, 0.64, 0.055, 0.068, mats.cushion, 0, -0.015, -0.27 + i * 0.09);
      addBox(chairGroup, 0.1, 0.12, 0.62, mats.cushionDark, -0.37, 0.0, 0);
      addBox(chairGroup, 0.1, 0.12, 0.62, mats.cushionDark, 0.37, 0.0, 0);
      const backG = new THREE.Group();
      backG.position.set(0, 0.35, 0.36); backG.rotation.x = -0.13;
      chairGroup.add(backG);
      addBox(backG, 0.68, 0.84, 0.13, mats.cushionDark, 0, 0, 0);
      for (let i = 0; i < 8; i++) addBox(backG, 0.58, 0.068, 0.055, mats.cushion, 0, -0.32 + i * 0.09, -0.085);
      addBox(backG, 0.06, 0.7, 0.03, mats.trimDark, -0.24, 0, -0.1);
      addBox(backG, 0.06, 0.7, 0.03, mats.trimDark, 0.24, 0, -0.1);
      const headG = new THREE.Group();
      headG.position.set(0, 0.88, 0.46); headG.rotation.x = -0.13;
      chairGroup.add(headG);
      addBox(headG, 0.44, 0.24, 0.13, mats.cushionDark, 0, 0, 0);
      for (let i = 0; i < 3; i++) addBox(headG, 0.36, 0.05, 0.05, mats.cushion, 0, -0.07 + i * 0.07, -0.085);
      addBox(headG, 0.12, 0.18, 0.12, mats.cushionDark, -0.27, -0.02, 0, 0, 0.35, 0);
      addBox(headG, 0.12, 0.18, 0.12, mats.cushionDark, 0.27, -0.02, 0, 0, -0.35, 0);
      addBox(chairGroup, 0.56, 0.1, 0.12, mats.hullDark, 0, 0.74, 0.34, -0.13, 0, 0);
      for (let s = -1; s <= 1; s += 2) {
        addBox(chairGroup, 0.11, 0.09, 0.56, mats.cushion, s * 0.44, 0.08, 0.02);
        addBox(chairGroup, 0.08, 0.3, 0.12, mats.hullDark, s * 0.47, 0.22, -0.22);
        addTube(chairGroup, [[s * 0.3, 0.63, 0.37], [s * 0.38, 0.22, 0.08], [s * 0.3, -0.05, -0.16]], 0.018, mats.trimDark, 16, 5);
        addTube(chairGroup, [[s * 0.22, 0.72, 0.4], [s * 0.14, 0.3, 0.12], [s * 0.05, -0.06, -0.1]], 0.024, mats.rubber, 16, 6);
        addBox(chairGroup, 0.06, 0.05, 0.03, mats.lampAmber, s * 0.1, 0.12, 0.02);
      }
      addTube(chairGroup, [[-0.3, 0.55, 0.32], [-0.18, 0.14, 0.18], [0, -0.04, 0.04], [0.18, 0.14, 0.18], [0.3, 0.55, 0.32]], 0.02, mats.rubber, 24, 6);
      addBox(chairGroup, 0.16, 0.04, 0.16, mats.lampWarm, -0.47, 0.38, -0.22);
      addBox(chairGroup, 0.16, 0.04, 0.16, mats.lampAmber, 0.47, 0.38, -0.22);

      /* ------------------------------- living ------------------------------ */
      const livingGroup = new THREE.Group(); livingGroup.name = "ShipC_living"; group.add(livingGroup);
      addBox(livingGroup, 1.0, 0.18, 2.05, mats.hullDark, -1.44, -0.72, 4.85);
      addBox(livingGroup, 0.94, 0.14, 1.95, mats.cushionDark, -1.42, -0.58, 4.85);
      for (let i = 0; i < 6; i++) addBox(livingGroup, 0.88, 0.05, 0.24, mats.cushion, -1.42, -0.49, 4.1 + i * 0.3);
      addBox(livingGroup, 0.72, 0.12, 0.42, mats.panelSoft, -1.42, -0.46, 3.98);
      addBox(livingGroup, 0.5, 0.09, 0.28, mats.cushion, -1.42, -0.44, 4.05);
      addBox(livingGroup, 1.0, 0.06, 2.0, mats.trimDark, -1.44, -0.81, 4.85);
      addBox(livingGroup, 0.04, 0.03, 1.8, mats.lampAmber, -0.93, -0.79, 4.85);
      addBox(livingGroup, 0.72, 0.06, 0.8, mats.hullMid, -1.42, 0.66, 4.85);
      addBox(livingGroup, 0.62, 0.02, 0.68, mats.whiteGlow, -1.42, 0.62, 4.85);
      glowSprite(livingGroup, HEX.warm, 0.9, -1.42, 0.55, 4.85, 0.14);
      addBox(livingGroup, 0.85, 0.08, 1.3, mats.hullMid, 1.3, -0.36, 4.9);
      addBox(livingGroup, 0.78, 0.04, 1.2, mats.panel, 1.3, -0.31, 4.9);
      addCyl(livingGroup, 0.035, 0.04, 0.85, 8, mats.trimDark, 0.96, -0.82, 4.4);
      addCyl(livingGroup, 0.035, 0.04, 0.85, 8, mats.trimDark, 1.64, -0.82, 4.4);
      addCyl(livingGroup, 0.035, 0.04, 0.85, 8, mats.trimDark, 0.96, -0.82, 5.4);
      addCyl(livingGroup, 0.035, 0.04, 0.85, 8, mats.trimDark, 1.64, -0.82, 5.4);
      addCyl(livingGroup, 0.035, 0.03, 0.07, 10, mats.trim, 1.05, -0.25, 4.6);
      addTorus(livingGroup, 0.028, 0.007, 6, 12, mats.trim, 1.09, -0.24, 4.6, 0, 0, PI / 2);
      addCyl(livingGroup, 0.05, 0.06, 0.06, 10, mats.hullMid, 1.5, -0.26, 5.2);
      [[0, 0.07, 0], [0.035, 0.1, 0.02], [-0.03, 0.1, -0.02]].forEach(function (p) {
        addSphere(livingGroup, 0.032, 8, 6, mats.lampGreen, 1.5 + p[0], -0.26 + p[1], 5.2 + p[2]);
      });
      glowSprite(livingGroup, HEX.green, 0.3, 1.5, -0.15, 5.2, 0.2);
      addCRT(livingGroup, livingTex, 0.5, 0.28, 1.22, 0.08, 4.55, -0.1, -1.05, 0, mats.lampAmber);
      addCyl(livingGroup, 0.025, 0.025, 0.45, 8, mats.trimDark, 1.22, 0.31, 4.55);
      [[3.85, mats.lampAmber], [5.95, mats.lampWarm]].forEach(function (cfg) {
        addBox(livingGroup, 0.58, 1.36, 0.12, mats.hullMid, 1.93, -0.5, cfg[0]);
        addBox(livingGroup, 0.5, 1.22, 0.04, mats.panel, 1.87, -0.5, cfg[0]);
        addBox(livingGroup, 0.03, 0.18, 0.03, cfg[1], 1.84, 0.0, cfg[0]);
        addTorus(livingGroup, 0.05, 0.012, 6, 14, mats.trim, 1.84, -0.35, cfg[0] + 0.18, 0, PI / 2, 0);
        for (let v = 0; v < 3; v++) addBox(livingGroup, 0.02, 0.02, 0.3, mats.trimDark, 1.84, -0.95 + v * 0.06, cfg[0]);
      });
      addSign(livingGroup, posterTex, 0.52, 0.78, -2.0, 0.2, 4.9, PI / 2);
      addBox(livingGroup, 1.8, 0.025, 0.06, mats.lampWarm, 0, 1.46, 5.9);
      addBox(livingGroup, 1.5, 0.012, 1.9, mats.panel, 0.55, -1.208, 4.9);
      addBox(livingGroup, 1.5, 0.014, 0.03, mats.lampAmber, 0.55, -1.206, 3.97);
      addBox(livingGroup, 1.5, 0.014, 0.03, mats.lampAmber, 0.55, -1.206, 5.83);

      /* -------------------------------- cargo ------------------------------ */
      const cargoGroup = new THREE.Group(); cargoGroup.name = "ShipC_cargo"; group.add(cargoGroup);
      function buildCrate(x, y, z, w, h, d, accent, label) {
        const body = addBox(cargoGroup, w, h, d, mats.hullMid, x, y, z);
        body.castShadow = true;
        addBox(cargoGroup, w * 0.94, h * 0.86, d * 0.94, mats.panel, x, y, z);
        addBox(cargoGroup, w * 0.84, 0.06, 0.035, accent, x, y + h * 0.28, z - d * 0.49);
        addBox(cargoGroup, w * 0.84, 0.06, 0.035, accent, x, y - h * 0.28, z - d * 0.49);
        addBox(cargoGroup, 0.035, h * 0.72, 0.03, mats.lampWarm, x - w * 0.45, y, z - d * 0.51);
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
      buildCrate(-1.2, -0.56, 8.15, 1.0, 1.2, 1.35, mats.lampAmber, "C-17");
      buildCrate(1.2, -0.7, 8.25, 0.86, 0.9, 1.3, mats.lampOrange, "C-04");
      buildCrate(1.2, -0.08, 8.25, 0.8, 0.34, 1.2, mats.lampOrange, "");
      buildCrate(-1.16, -0.62, 9.85, 0.95, 1.05, 1.35, mats.lampGreen, "C-22");
      buildCrate(1.2, -0.48, 10.0, 0.82, 1.35, 1.2, mats.lampAmber, "C-08");
      addBox(cargoGroup, 0.82, 0.1, 1.05, mats.hullMid, -1.18, -0.02, 8.2);
      addBox(cargoGroup, 0.82, 0.34, 0.05, mats.hullMid, -1.18, 0.15, 7.7);
      addBox(cargoGroup, 0.82, 0.34, 0.05, mats.hullMid, -1.18, 0.15, 8.7);
      addBox(cargoGroup, 0.05, 0.34, 1.05, mats.hullMid, -1.57, 0.15, 8.2);
      addBox(cargoGroup, 0.05, 0.34, 1.05, mats.hullMid, -0.79, 0.15, 8.2);
      const crystal = addMesh(cargoGroup, geo("crystal", function () { return new THREE.IcosahedronGeometry(0.16, 0); }), mats.lampAmber, -1.18, 0.2, 8.2, 0.4, 0.7, 0.2);
      crystal.castShadow = true;
      glowSprite(cargoGroup, HEX.amber, 0.8, -1.18, 0.22, 8.2, 0.3);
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
      addBox(cargoGroup, 1.2, 0.07, 0.1, mats.lampAmber, 0, -1.17, 9.1);
      addBox(cargoGroup, 1.2, 0.07, 0.1, mats.lampAmber, 0, -1.17, 9.8);
      addCyl(cargoGroup, 0.06, 0.06, 2.4, 8, mats.trimDark, 0, 1.4, 9.1, PI / 2, 0, 0);
      addSphere(cargoGroup, 0.09, 10, 8, mats.lampAmber, 0, 1.34, 8.0);
      addSphere(cargoGroup, 0.09, 10, 8, mats.lampAmber, 0, 1.34, 10.2);
      addScreen(cargoGroup, systemsTex, 0.4, 0.2, mats.frame, -1.95, 0.55, 9.3, 0, PI / 2, 0, mats.lampAmber);
      const drone = new THREE.Group();
      drone.position.set(0.55, 0.55, 10.35);
      drone.userData.baseY = 0.55;
      cargoGroup.add(drone);
      addBox(drone, 0.3, 0.12, 0.3, mats.hullMid, 0, 0, 0);
      addBox(drone, 0.22, 0.05, 0.22, mats.panel, 0, 0.08, 0);
      addSphere(drone, 0.045, 10, 8, mats.lampGreen, 0, 0, -0.16);
      for (let s = -1; s <= 1; s += 2) {
        addBox(drone, 0.14, 0.03, 0.06, mats.frame, s * 0.2, 0, 0);
        addTorus(drone, 0.08, 0.016, 6, 16, mats.trimDark, s * 0.28, 0, 0, PI / 2, 0, 0);
        addCyl(drone, 0.05, 0.05, 0.02, 12, mats.engine, s * 0.28, -0.01, 0);
      }
      addBox(drone, 0.05, 0.02, 0.05, mats.lampAmber, 0, -0.07, 0.1);
      glowSprite(drone, HEX.amber, 0.4, 0, -0.12, 0, 0.22);
      animated.drone = drone;

      /* ------------------------- airlock chamber --------------------------- */
      const airlockGroup = new THREE.Group(); airlockGroup.name = "ShipC_airlock"; group.add(airlockGroup);
      addBox(airlockGroup, 0.62, 1.35, 1.15, mats.hullMid, -1.63, -0.48, 12.35);
      addBox(airlockGroup, 0.56, 1.22, 1.05, mats.panel, -1.57, -0.46, 12.35);
      addBox(airlockGroup, 0.62, 1.35, 1.15, mats.hullMid, 1.63, -0.48, 12.35);
      addBox(airlockGroup, 0.56, 1.22, 1.05, mats.panel, 1.57, -0.46, 12.35);
      addBox(airlockGroup, 0.03, 0.22, 0.03, mats.lampRed, -1.28, 0.05, 11.82);
      addBox(airlockGroup, 0.03, 0.22, 0.03, mats.lampRed, 1.28, 0.05, 11.82);
      function buildSuit(sx, accent) {
        const g = new THREE.Group();
        g.position.set(sx, -0.6, 12.5);
        airlockGroup.add(g);
        addCyl(g, 0.16, 0.18, 0.55, 12, mats.cushion, 0, 0, 0);
        addCyl(g, 0.16, 0.16, 0.1, 12, mats.trimDark, 0, 0.3, 0);
        addSphere(g, 0.17, 14, 10, mats.cushion, 0, 0.45, 0);
        const visor = addSphere(g, 0.13, 12, 10, mats.glass, -Math.sign(sx) * 0.06, 0.45, 0);
        visor.scale.set(0.7, 0.85, 0.95);
        addBox(g, 0.02, 0.1, 0.14, accent, -Math.sign(sx) * 0.15, 0.45, 0);
        addSphere(g, 0.1, 10, 8, accent, -Math.sign(sx) * 0.1, 0.45, 0);
        for (let l = 0; l < 3; l++) addBox(g, 0.02, 0.02, 0.02, l === 1 ? mats.lampAmber : mats.lampGreen, -Math.sign(sx) * 0.17, 0.05 - l * 0.06, 0.05);
        addCyl(g, 0.05, 0.05, 0.34, 8, mats.trimDark, Math.sign(sx) * 0.12, 0.08, -0.07);
        addCyl(g, 0.05, 0.05, 0.34, 8, mats.trimDark, Math.sign(sx) * 0.12, 0.08, 0.07);
        addCyl(g, 0.055, 0.06, 0.34, 8, mats.cushionDark, -0.07, -0.45, 0);
        addCyl(g, 0.055, 0.06, 0.34, 8, mats.cushionDark, 0.07, -0.45, 0);
        addTube(g, [[-Math.sign(sx) * 0.14, 0.2, 0.1], [-Math.sign(sx) * 0.24, -0.05, 0.14], [-Math.sign(sx) * 0.2, -0.3, 0.1]], 0.022, mats.rubber, 12, 5);
        return g;
      }
      buildSuit(-1.25, mats.lampAmber);
      buildSuit(1.25, mats.lampRed);
      addCRT(airlockGroup, airlockTex, 0.5, 0.25, 1.9, 0.25, 11.65, -0.08, -1.15, 0, mats.lampRed);
      addBox(airlockGroup, 0.05, 0.32, 0.04, mats.lampRed, 1.68, 0.25, 11.62);
      const gaugeMat = new THREE.MeshBasicMaterial({ map: dialTex, toneMapped: false });
      patchBasic(gaugeMat, U, "screen", SCREEN_FRAG, { replaceMap: true });
      addMesh(airlockGroup, geo("P0.16|0.16", function () { return new THREE.PlaneGeometry(0.16, 0.16); }), gaugeMat, -1.98, 0.45, 11.7, 0, PI / 2, 0);
      addBox(airlockGroup, 0.9, 0.06, 0.05, mats.hazard, 0, -1.15, 13.0);
      addBox(airlockGroup, 0.9, 0.06, 0.05, mats.hazard, 0, -1.15, 13.35);

      /* --------------------- stern EVA gate (ворота шлюза) ------------------
         Bi-parting sliding doors + deployable ramp. api.setGate(0..1).
         Stern is fully clear of engines — the opening leads straight to space. */
      const gateGroup = new THREE.Group(); gateGroup.name = "ShipC_gate"; group.add(gateGroup);
      const GZ = 14.62;
      const gateHeader = addBox(gateGroup, 4.7, 0.5, 0.34, mats.hullMid, 0, 1.42, GZ);
      gateHeader.castShadow = true;
      addBox(gateGroup, 4.7, 0.34, 0.34, mats.hullMid, 0, -1.34, GZ);
      addBox(gateGroup, 0.96, 2.6, 0.3, mats.hull, -1.66, 0.02, GZ);
      addBox(gateGroup, 0.96, 2.6, 0.3, mats.hull, 1.66, 0.02, GZ);
      addBox(gateGroup, 0.1, 2.44, 0.36, mats.frame, -1.18, 0.02, GZ);
      addBox(gateGroup, 0.1, 2.44, 0.36, mats.frame, 1.18, 0.02, GZ);
      addBox(gateGroup, 2.46, 0.1, 0.36, mats.frame, 0, 1.22, GZ);
      addBox(gateGroup, 2.46, 0.1, 0.36, mats.frame, 0, -1.18, GZ);
      addBox(gateGroup, 0.3, 2.6, 0.16, mats.hullMid, -2.3, 0.02, GZ + 0.14);
      addBox(gateGroup, 0.3, 2.6, 0.16, mats.hullMid, 2.3, 0.02, GZ + 0.14);
      const gateLampMat = new THREE.MeshBasicMaterial({ color: C.green, toneMapped: false });
      patchBasic(gateLampMat, U, "lamp", LAMP_FRAG);
      const gateGreen = new THREE.Color(C.green), gateRed = new THREE.Color(C.red);
      function buildGateDoor(side) {
        const d = new THREE.Group();
        d.position.set(side * 0.6, 0.02, GZ + 0.2);
        gateGroup.add(d);
        const panel = addBox(d, 1.2, 2.4, 0.1, mats.hull, 0, 0, 0);
        panel.castShadow = true;
        addBox(d, 1.06, 2.26, 0.03, mats.panel, 0, 0, 0.06);
        for (let i = 0; i < 5; i++) addBox(d, 1.0, 0.05, 0.02, mats.cushionDark, 0, -0.9 + i * 0.45, 0.08);
        addBox(d, 1.1, 0.16, 0.02, mats.hazard, 0, -1.05, 0.08);
        addBox(d, 1.1, 0.16, 0.02, mats.hazard, 0, 1.05, 0.08);
        addCyl(d, 0.16, 0.16, 0.02, 16, mats.trimDark, 0, 0.55, 0.08, PI / 2, 0, 0);
        addCyl(d, 0.12, 0.12, 0.03, 16, mats.glass, 0, 0.55, 0.09, PI / 2, 0, 0);
        addBox(d, 0.05, 2.2, 0.02, gateLampMat, -side * 0.52, 0, 0.08);
        addBox(d, 0.16, 0.05, 0.06, mats.trimDark, side * 0.45, -0.2, 0.1);
        addBox(d, 0.16, 0.05, 0.06, mats.trimDark, side * 0.45, 0.2, 0.1);
        return d;
      }
      const doorL = buildGateDoor(-1), doorR = buildGateDoor(1);
      const ramp = new THREE.Group();
      ramp.position.set(0, -1.21, 14.1);
      gateGroup.add(ramp);
      addBox(ramp, 2.3, 0.06, 1.3, mats.frame, 0, 0, 0);
      addBox(ramp, 2.16, 0.02, 1.18, grateMat, 0, 0.04, 0);
      addBox(ramp, 0.05, 0.03, 1.24, mats.lampAmber, -1.1, 0.05, 0);
      addBox(ramp, 0.05, 0.03, 1.24, mats.lampAmber, 1.1, 0.05, 0);
      addBox(ramp, 2.3, 0.05, 0.06, mats.hazard, 0, 0.02, 0.63);
      /* chamber handrails + status columns */
      for (let s = -1; s <= 1; s += 2) {
        addTube(gateGroup, [[s * 1.72, 0.35, 13.72], [s * 1.72, 0.35, 14.42]], 0.025, mats.trim, 6, 6);
        addCyl(gateGroup, 0.02, 0.02, 0.3, 6, mats.trimDark, s * 1.72, 0.2, 13.78);
        addCyl(gateGroup, 0.02, 0.02, 0.3, 6, mats.trimDark, s * 1.72, 0.2, 14.36);
        addBox(gateGroup, 0.06, 0.5, 0.06, gateLampMat, s * 1.3, 0.9, GZ - 0.12);
        addBox(gateGroup, 0.06, 0.5, 0.06, gateLampMat, s * 1.3, -0.6, GZ - 0.12);
      }
      const gateStrobe = makeStrobe(U, C.red, 0.0, 0.6);
      [[-1.5, 1.3], [1.5, 1.3], [-1.5, -1.2], [1.5, -1.2]].forEach(function (p) {
        addSphere(gateGroup, 0.06, 10, 8, gateStrobe, p[0], p[1], GZ + 0.19);
      });
      addSign(gateGroup, signGateTex, 1.1, 0.275, 0, 1.42, GZ + 0.19, 0);
      addSign(gateGroup, signGateInTex, 1.0, 0.25, 0, 1.42, GZ - 0.19, PI);
      addBox(gateGroup, 2.4, 0.04, 0.06, mats.hazard, 0, -1.16, GZ - 0.2);
      const gateLight = new THREE.PointLight(0x9fc8ff, 0, 6, 2);
      gateLight.position.set(0, 0.2, 15.5);
      gateGroup.add(gateLight);
      gateGroup.userData.open = 0;
      const gateAnim = { value: 0, target: 0, colliderClock: 0 };
      function applyGate(k) {
        const v = Math.max(0, Math.min(1, k));
        gateGroup.userData.open = v;
        doorL.position.x = -(0.6 + v * 1.18);
        doorR.position.x = 0.6 + v * 1.18;
        ramp.position.z = 14.1 + v * 1.15;
        gateLampMat.color.copy(gateGreen).lerp(gateRed, v);
        gateLight.intensity = v * 1.3;
        return v;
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
        addCyl(g, 0.035, 0.035, topY - floorY, 8, mats.trim, -1.84, 0.1, z - 0.14);
        addCyl(g, 0.035, 0.035, topY - floorY, 8, mats.trim, 1.84, 0.1, z - 0.14);
        return g;
      }
      buildBulkhead(2.72, signCockpitTex, mats.lampWarm);
      buildBulkhead(6.92, signLivingTex, mats.lampAmber);
      buildBulkhead(10.92, signCargoTex, mats.lampGreen);
      buildBulkhead(13.6, signAirlockTex, mats.lampRed);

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
      const wingRMesh = new THREE.Mesh(wingGeo, mats.hull); wingRMesh.castShadow = true; wingRGroup.add(wingRMesh);
      const wingLMesh = new THREE.Mesh(wingGeo, mats.hull); wingLMesh.scale.x = -1; wingLMesh.castShadow = true; wingLGroup.add(wingLMesh);
      const strobeRed = makeStrobe(U, C.red, 0.0, 0.8);
      const strobeGreen = makeStrobe(U, C.green, 0.5, 0.8);
      const strobeWhiteA = makeStrobe(U, C.white, 0.25, 0.9);
      const strobeWhiteB = makeStrobe(U, C.white, 0.75, 0.9);
      function decorateWing(wing, side) {
        addTube(wing, [
          [0.12 * side, 0.035, 0.08], [1.22 * side, 0.035, -0.16], [2.5 * side, 0.035, -0.48],
        ], 0.016, side < 0 ? mats.lampOrange : mats.lampAmber, 22, 5);
        addBox(wing, 1.2, 0.025, 0.4, mats.panel, 1.35 * side, 0.028, -0.72, 0, -0.15 * side, 0);
        addBox(wing, 0.55, 0.02, 0.16, mats.hullDark, 1.8 * side, 0.04, -0.88, 0, -0.18 * side, 0);
        addCyl(wing, 0.045, 0.055, 1.2, 12, mats.trimDark, 1.45 * side, 0.045, -0.98, PI / 2, 0, 0);
        for (let k = 0; k < 3; k++) {
          addTorus(wing, 0.062, 0.012, 6, 14, k === 1 ? mats.lampAmber : mats.trim, 1.45 * side, 0.045, -0.62 - k * 0.3);
        }
        addTorus(wing, 0.075, 0.016, 8, 16, mats.trim, 1.45 * side, 0.045, -1.56);
        addTorus(wing, 0.068, 0.016, 8, 16, mats.trim, 1.45 * side, 0.045, -1.58);
        /* small RCS pods (maneuvering, not main drive) */
        addCyl(wing, 0.05, 0.07, 0.18, 10, mats.trimDark, 0.55 * side, -0.05, -0.92, PI / 2, 0, 0);
        addCyl(wing, 0.04, 0.035, 0.03, 10, mats.engine, 0.55 * side, -0.05, -0.82, PI / 2, 0, 0);
        addBox(wing, 0.05, 0.42, 0.5, mats.hull, 2.55 * side, 0.22, -0.5, 0, 0, -0.2 * side);
        addBox(wing, 0.02, 0.36, 0.06, side < 0 ? mats.lampOrange : mats.lampAmber, 2.58 * side, 0.24, -0.72, 0, 0, -0.2 * side);
        addSphere(wing, 0.05, 8, 8, side < 0 ? strobeRed : strobeGreen, 2.56 * side, 0.46, -0.5);
      }
      decorateWing(wingLGroup, -1);
      decorateWing(wingRGroup, 1);
      const muzzleMatL = new THREE.MeshBasicMaterial({ color: 0xffcf9a, toneMapped: false, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      patchBasic(muzzleMatL, U, "muzzle", MUZZLE_FRAG);
      const muzzleMatR = new THREE.MeshBasicMaterial({ color: 0xffcf9a, toneMapped: false, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      patchBasic(muzzleMatR, U, "muzzle", MUZZLE_FRAG);
      const muzzleL = addSphere(wingLGroup, 0.1, 12, 10, muzzleMatL, -1.45, 0.045, -1.63);
      const muzzleR = addSphere(wingRGroup, 0.1, 12, 10, muzzleMatR, 1.45, 0.045, -1.63);

      /* -------------------- main engines: SIDE nacelles --------------------- */
      function buildSideEngine(side) {
        const g = new THREE.Group();
        g.name = side < 0 ? "ShipC_engine_L" : "ShipC_engine_R";
        g.position.set(side * 2.62, -0.42, 9.7);
        group.add(g);
        const body = addCyl(g, 0.34, 0.44, 3.0, 20, mats.hullMid, 0, 0, 0, PI / 2, 0, 0);
        body.castShadow = true;
        addTorus(g, 0.35, 0.03, 8, 24, mats.trim, 0, 0, -1.5);
        addCyl(g, 0.3, 0.34, 0.1, 20, mats.hullDark, 0, 0, -1.52, PI / 2, 0, 0);
        addCyl(g, 0.06, 0.12, 0.22, 12, mats.trimDark, 0, 0, -1.56, PI / 2, 0, 0);
        addTorus(g, 0.44, 0.035, 8, 26, mats.trimDark, 0, 0, 1.5);
        addTorus(g, 0.36, 0.02, 8, 24, side < 0 ? mats.lampOrange : mats.lampAmber, 0, 0, 1.52);
        const glow = addCyl(g, 0.28, 0.24, 0.06, 22, mats.engine, 0, 0, 1.53, PI / 2, 0, 0);
        addCyl(g, 0.2, 0.1, 0.34, 18, mats.engine, 0, 0, 1.42, PI / 2, 0, 0);
        addSphere(g, 0.09, 12, 10, mats.engine, 0, 0, 1.6);
        glowSprite(g, HEX.amber, 1.6, 0, 0, 1.78, 0.35, true);
        addBox(g, 0.05, 0.05, 2.6, side < 0 ? mats.lampOrange : mats.lampAmber, side * 0.4, 0.18, 0);
        addBox(g, 0.5, 0.1, 0.5, mats.hullDark, -side * 0.42, 0.1, -0.9);
        addBox(g, 0.5, 0.1, 0.5, mats.hullDark, -side * 0.42, 0.1, 0.9);
        addBox(g, 0.06, 0.5, 1.4, mats.panel, side * 0.42, -0.05, 0.1);
        addSphere(g, 0.05, 8, 8, side < 0 ? strobeRed : strobeGreen, side * 0.46, 0.1, 1.2);
        return { group: g, engine: glow };
      }
      const engL = buildSideEngine(-1);
      const engR = buildSideEngine(1);

      /* --------------------------- hull & exterior ------------------------- */
      const hullGroup = new THREE.Group(); hullGroup.name = "ShipC_hull"; group.add(hullGroup);
      [[-2.12, 3.8, 0.8, 5.8], [2.12, 3.8, 0.8, 5.8], [-2.12, 10.0, 0.55, 4.2], [2.12, 10.0, 0.55, 4.2]].forEach(function (k) {
        const m = addBox(hullGroup, 0.18, k[2], k[3], mats.hull, k[0], -0.8 - (k[2] < 0.8 ? 0.1 : 0), k[1]);
        m.castShadow = true; m.receiveShadow = true;
      });
      addBox(hullGroup, 0.9, 0.12, 0.32, mats.trimDark, 0, 1.78, 2.65);
      addBox(hullGroup, 0.9, 0.12, 0.32, mats.trimDark, 0, 1.78, 6.85);
      addBox(hullGroup, 0.9, 0.12, 0.32, mats.trimDark, 0, 1.78, 10.85);
      addBox(hullGroup, 0.06, 0.04, 15.2, mats.lampAmber, -2.19, 0.5, 6.0);
      addBox(hullGroup, 0.06, 0.04, 15.2, mats.lampOrange, 2.19, 0.5, 6.0);
      addBox(hullGroup, 0.03, 0.08, 10.0, mats.lampAmber, -2.21, 0.08, 7.0);
      addBox(hullGroup, 0.03, 0.08, 10.0, mats.lampOrange, 2.21, 0.08, 7.0);
      for (let z = -1.2; z <= 13.8; z += 2.0) {
        addBox(hullGroup, 0.28, 0.08, 0.5, mats.trimDark, -2.14, -0.2, z);
        addBox(hullGroup, 0.28, 0.08, 0.5, mats.trimDark, 2.14, -0.2, z);
      }
      for (let s = -1; s <= 1; s += 2) {
        addBox(hullGroup, 0.16, 0.5, 1.2, mats.hullDark, s * 2.16, -0.35, 1.4);
        for (let i = 0; i < 3; i++) addBox(hullGroup, 0.02, 0.36, 0.06, mats.lampAmber, s * 2.25, -0.35, 1.05 + i * 0.32);
        addTube(hullGroup, [[s * 2.2, -1.02, 3.0], [s * 2.24, -1.05, 8.0], [s * 2.2, -1.02, 13.0]], 0.035, mats.trim, 24, 6);
        for (let z = 3.6; z <= 12.6; z += 2.25) addTorus(hullGroup, 0.05, 0.014, 6, 12, mats.trimDark, s * 2.22, -1.03, z, 0, 0, 0);
        for (let i = 0; i < 4; i++) {
          addBox(hullGroup, 0.04, 0.44, 0.8, i % 2 ? mats.panel : mats.panelSoft, s * 2.15, 0.12, 4.2 + i * 2.4);
        }
      }
      const spineGroup = new THREE.Group(); spineGroup.name = "ShipC_spine"; group.add(spineGroup);
      const spine = addBox(spineGroup, 0.46, 0.14, 11.4, mats.hullMid, 0, 1.82, 8.5);
      spine.castShadow = true;
      addTube(spineGroup, [[0, 1.9, 2.9], [0, 1.92, 8.5], [0, 1.9, 14.1]], 0.014, mats.lampAmber, 24, 5);
      [4.6, 8.6, 12.6].forEach(function (z) {
        addBox(spineGroup, 0.04, 0.26, 0.6, mats.hull, 0, 1.98, z);
        addBox(spineGroup, 0.015, 0.2, 0.05, mats.lampOrange, 0, 2.02, z - 0.26);
      });
      addCyl(spineGroup, 0.012, 0.012, 0.5, 6, mats.trimDark, 0, 2.15, 3.4);
      addSphere(spineGroup, 0.03, 8, 6, strobeWhiteA, 0, 2.42, 3.4);
      const finsGroup = new THREE.Group(); finsGroup.name = "ShipC_fins"; group.add(finsGroup);
      for (let s = -1; s <= 1; s += 2) {
        const fin = addBox(finsGroup, 0.05, 0.9, 1.0, mats.hull, s * 2.12, 0.95, 13.7, 0.12, 0, -s * 0.3);
        fin.castShadow = true;
        addTube(finsGroup, [[s * 2.0, 0.62, 13.25], [s * 2.14, 1.05, 13.45], [s * 2.28, 1.38, 13.7]], 0.012, s < 0 ? mats.lampOrange : mats.lampAmber, 12, 5);
        addSphere(finsGroup, 0.04, 8, 6, s < 0 ? strobeWhiteA : strobeWhiteB, s * 2.3, 1.4, 13.75);
      }

      /* -------------------------------- lights ----------------------------- */
      const cockpitLight = new THREE.PointLight(0xffe2b8, 1.1, 4.5, 2);
      cockpitLight.position.set(0, 0.45, 0.35); cockpitGroup.add(cockpitLight);
      const livingLight = new THREE.PointLight(0xffd9a0, 2.1, 5.6, 2);
      livingLight.position.set(0, 1.28, 4.9); livingGroup.add(livingLight);
      const cargoLight = new THREE.PointLight(0xffb45e, 1.9, 5.6, 2);
      cargoLight.position.set(0, 1.28, 9.1); cargoGroup.add(cargoLight);
      const airlockLight = new THREE.PointLight(0xff5a30, 1.4, 4.6, 2);
      airlockLight.position.set(0, 1.25, 12.6); airlockGroup.add(airlockLight);
      const corridorFill = new THREE.PointLight(0xffe8cc, 0.4, 9, 2);
      corridorFill.position.set(0, 0.8, 7); group.add(corridorFill);
      const cabinLights = [
        { l: cockpitLight, base: 1.1 }, { l: livingLight, base: 2.1 },
        { l: cargoLight, base: 1.9 }, { l: corridorFill, base: 0.4 },
      ];
      const warmCol = new THREE.Color(0xffd9a0), coolCol = new THREE.Color(0xcfe0ff);

      /* ------------------------- animation time hook ----------------------- */
      function timeHook() {
        const t = performance.now() * 0.001;
        U.time.value = t;
        const th = U.throttle.value;
        if (animated.holo) {
          animated.holo.rotation.y = t * 0.55;
          animated.holo.position.y = animated.holo.userData.baseY + Math.sin(t * 1.3) * 0.006;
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
      gateHeader.onBeforeRender = timeHook;
      spine.onBeforeRender = timeHook;

      /* ------------------------------- userData ---------------------------- */
      const engIdle = new THREE.Color(0x9a7a55);
      const engHot = new THREE.Color(0xffd9a0).multiplyScalar(2.4);
      let engLast = -1;
      group.userData.engines = [engL.engine, engR.engine];
      group.userData.muzzles = [muzzleL, muzzleR];
      group.userData.parts = [
        { id: "cockpit", label: "cockpit", desc: "кабина и приборная панель", obj: cockpitGroup },
        { id: "chair", label: "pilot chair", desc: "кресло пилота", obj: chairGroup },
        { id: "canopy", label: "canopy", desc: "панорамный фонарь и рама", obj: canopyGroup },
        { id: "floor", label: "floor", desc: "пол и панели", obj: floorGroup },
        { id: "ceiling", label: "ceiling", desc: "потолок и свет", obj: ceilingGroup },
        { id: "wallL", label: "wall L", desc: "левый борт", obj: wallLGroup },
        { id: "wallR", label: "wall R", desc: "правый борт", obj: wallRGroup },
        { id: "living", label: "living deck", desc: "жилой отсек", obj: livingGroup },
        { id: "cargo", label: "cargo bay", desc: "грузовой отсек", obj: cargoGroup },
        { id: "airlock", label: "airlock", desc: "шлюзовая камера", obj: airlockGroup },
        { id: "gate", label: "EVA gate", desc: "кормовые ворота шлюза и трап", obj: gateGroup },
        { id: "wingL", label: "wing L", desc: "левое крыло", obj: wingLGroup },
        { id: "wingR", label: "wing R", desc: "правое крыло", obj: wingRGroup },
        { id: "eng1", label: "engine L", desc: "левая боковая гондола двигателя", obj: engL.group },
        { id: "eng2", label: "engine R", desc: "правая боковая гондола двигателя", obj: engR.group },
        { id: "muzzle1", label: "muzzle L", desc: "дуло левой пушки", obj: muzzleL },
        { id: "muzzle2", label: "muzzle R", desc: "дуло правой пушки", obj: muzzleR },
        { id: "nose", label: "nose", desc: "носовой обтекатель и сенсор", obj: noseGroup },
        { id: "spine", label: "dorsal spine", desc: "дорсальный гребень и антенна", obj: spineGroup },
        { id: "fins", label: "tail fins", desc: "кормовые стабилизаторы", obj: finsGroup },
        { id: "holo", label: "holo emitter", desc: "эмиттер голорадара", obj: holoGroup },
        { id: "radar", label: "holo radar", desc: "тактический голорадар", obj: radarMount },
        { id: "hud", label: "HUD", desc: "проекционный прицел", obj: hudGroup },
        { id: "drone", label: "cargo drone", desc: "грузовой дрон", obj: drone },
        { id: "hull", label: "hull", desc: "внешние панели корпуса", obj: hullGroup },
      ];
      group.userData.shipModel = "ship-c.js";
      group.userData.cameraMode = "pilot";
      group.userData.cameraView = { position: [0, 0, 0], target: [0, 0, -10] };
      group.userData.pilotView = { seatZoom: true, seatLookYaw: true };
      group.userData.radarPanel = { width: 1.02, height: 0.68, z: 0.05 };
      group.userData.radarLayout = {
        anchorX: 0.5,
        anchorY: 0.66,
        sizeRel: 0.138,
        theme: "crt",
        frame: {
          style: "crt",
          title: "TACTICAL RADAR",
          sub: "SHIP-C // NAV LINK",
          status: "ONLINE",
          footerRight: "RNG 600 // SCR 01",
        },
      };
      const HUD_THROTTLE_MS = 70;
      let hudTimer = 0, hudPending = null, hudLastAt = -1e9;
      const hudKeys = { left: "", right: "" };
      function normalizeHudData(src) {
        src = src || {};
        const speedMax = Math.max(1, dashNum(src.speedMax, self.maxSpeed || 54));
        const speed = dashNum(src.speed, 0);
        const shieldMax = Math.max(1, dashNum(src.shieldMax, self.SHIELDMAX || 120));
        const shield = Math.max(0, dashNum(src.shield, shieldMax));
        const shieldFrac = clamp01(src.shieldFrac != null ? src.shieldFrac : shield / shieldMax);
        const fuel = Math.max(0, Math.min(100, dashNum(src.fuel, 100)));
        const headingRaw = Math.round(dashNum(src.heading, 0));
        const heading = ((headingRaw % 360) + 360) % 360;
        return {
          speed: speed,
          speedMax: speedMax,
          speedFrac: clamp01(src.speedFrac != null ? src.speedFrac : Math.abs(speed) / speedMax),
          speedMode: src.speedMode ? String(src.speedMode) : "THR",
          shield: shield,
          shieldMax: shieldMax,
          shieldFrac: shieldFrac,
          shieldStatus: src.shieldStatus ? String(src.shieldStatus) : shieldStatusFor(shieldFrac).label,
          fuel: fuel,
          fuelFrac: clamp01(src.fuelFrac != null ? src.fuelFrac : fuel / 100),
          credits: Math.round(dashNum(src.credits, 1000)),
          kills: Math.max(0, Math.floor(dashNum(src.kills, 0))),
          sector: src.sector == null ? "0,0" : String(src.sector),
          heading: heading,
          headingText: src.headingText ? String(src.headingText) : String(heading).padStart(3, "0") + "°",
        };
      }
      function hudKeysFor(d) {
        return {
          left: Math.round(d.speed) + "|" + Math.round(d.speedFrac * 100) + "|" + d.speedMode + "|" + Math.round(d.speedMax) + "|" + Math.round(d.fuel) + "|" + Math.round(d.fuelFrac * 100) + "|" + Math.round(d.shield) + "|" + Math.round(d.shieldFrac * 100) + "|" + d.shieldStatus + "|" + Math.round(d.shieldMax),
          right: d.sector + "|" + d.heading + "|" + d.headingText + "|" + Math.round(d.credits) + "|" + d.kills,
        };
      }
      function applyHudNow() {
        if (hudTimer) { clearTimeout(hudTimer); hudTimer = 0; }
        const src = hudPending;
        hudPending = null;
        if (!src) return;
        hudLastAt = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        const d = normalizeHudData(src);
        const k = hudKeysFor(d);
        if (k.left !== hudKeys.left) { hudKeys.left = k.left; liveLeft.redraw(d); }
        if (k.right !== hudKeys.right) { hudKeys.right = k.right; liveRight.redraw(d); }
      }
      function setHudData(data) {
        if (!data) return;
        hudPending = data;
        const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        const wait = HUD_THROTTLE_MS - (now - hudLastAt);
        if (wait > 0) {
          if (!hudTimer) {
            hudTimer = setTimeout(function () { hudTimer = 0; applyHudNow(); }, wait);
          }
          return;
        }
        applyHudNow();
      }
      const initHudKeys = hudKeysFor(normalizeHudData(initialHud));
      hudKeys.left = initHudKeys.left;
      hudKeys.right = initHudKeys.right;
      group.userData.api = {
        uniforms: U,
        finishes: FINISHES,
        lights: { cockpit: cockpitLight, living: livingLight, cargo: cargoLight, airlock: airlockLight, fill: corridorFill, gate: gateLight },
        setTime: function (t) { U.time.value = t; },
        setHudData: setHudData,
        topPanel: topPanel,
        setTopPanelState: function (st) {
          if (!st) return;
          let changed = false;
          if (typeof st.D === "boolean" && st.D !== topPanelState.D) { topPanelState.D = st.D; changed = true; }
          if (typeof st.S === "boolean" && st.S !== topPanelState.S) { topPanelState.S = st.S; changed = true; }
          if (typeof st.pulseD === "boolean" && st.pulseD !== topPanelState.pulseD) { topPanelState.pulseD = st.pulseD; changed = true; }
          if (typeof st.pulseS === "boolean" && st.pulseS !== topPanelState.pulseS) { topPanelState.pulseS = st.pulseS; changed = true; }
          if (st.system != null && String(st.system) !== topPanelState.system) { topPanelState.system = String(st.system); changed = true; }
          if (changed) redrawTopPanel();
        },
        setTopPanelHover: function (hover) {
          const h = !!hover;
          if (h === topPanelState.hoverF1) return;
          topPanelState.hoverF1 = h;
          redrawTopPanel();
        },
        hitTopPanel: function (raycaster) {
          if (!raycaster || !topPanelMesh) return { hit: false, f1: false };
          const hits = raycaster.intersectObject(topPanelMesh, false);
          if (!hits.length) return { hit: false, f1: false };
          const uv = hits[0].uv;
          const f1 = !!uv && uv.x >= 0.015 && uv.x <= 0.30 && uv.y >= 0.16 && uv.y <= 0.84;
          return { hit: true, f1: f1 };
        },
        setNeonLevel: function (v) { U.neon.value = v; },
        setScreens: function (v) { U.screen.value = v; },
        setWear: function (v) { U.wear.value = Math.max(0, Math.min(1, v)); },
        setCabin: function (v) {
          const k = Math.max(0, Math.min(2, v));
          cabinLights.forEach(function (e) { e.l.intensity = e.base * k; });
        },
        setWarmth: function (v) {
          const k = Math.max(0, Math.min(1, v));
          cabinLights.forEach(function (e) { e.l.color.copy(coolCol).lerp(warmCol, k); });
        },
        setThrottle: function (v) {
          const t = Math.max(0, Math.min(1, v));
          U.throttle.value = t;
          if (Math.abs(t - engLast) > 0.002) {
            engLast = t;
            mats.engine.color.copy(engIdle).lerp(engHot, t);
          }
        },
        setGate: function (v) {
          const k = Math.max(0, Math.min(1, v));
          gateAnim.value = k;
          gateAnim.target = k;
          gateAnim.colliderClock = 0;
          applyGate(k);
          const pilot = group.userData.pilot;
          if (pilot && typeof pilot.refreshColliders === "function") pilot.refreshColliders();
        },
        setTheme: function (a, b) {
          mats.lampWarm.color.set(a);
          mats.lampAmber.color.set(b);
          cockpitLight.color.set(a);
          livingLight.color.set(b);
          muzzleMatL.color.set(a);
          muzzleMatR.color.set(a);
          holoMat.uniforms.uColor.value.set(b);
          holoEdges.material.color.set(b);
        },
        setFinish: function (name) {
          const f = FINISHES[name] || FINISHES.nostromo;
          mats.hull.color.set(f.hull); mats.hull.roughness = f.rough; mats.hull.metalness = f.metal;
          mats.hullMid.color.set(f.mid);
          mats.hullDark.color.set(f.dark);
          mats.frame.color.set(f.frame);
          mats.trim.color.set(f.trim);
        },
        dispose: function () {
          if (hudTimer) { clearTimeout(hudTimer); hudTimer = 0; }
          hudPending = null;
          topPanelDisposed = true;
          if (topPanel.parent) topPanel.parent.remove(topPanel);
          topPanel.traverse(function (o) {
            if (o.geometry) o.geometry.dispose();
            if (o.material) {
              if (o.material.map) o.material.map.dispose();
              o.material.dispose();
            }
          });
          group.userData.topPanel = null;
          const interact = group.userData.interact;
          if (interact && typeof interact.dispose === "function") interact.dispose();
          group.userData.interact = null;
          if (group.userData.api) group.userData.api.interact = null;
          const pilot = group.userData.pilot;
          if (pilot && typeof pilot.dispose === "function") pilot.dispose();
          group.userData.pilot = null;
          const geos = new Set(), matsSet = new Set(), texs = new Set();
          group.traverse(function (o) {
            if (o.isInstancedMesh && o.dispose) o.dispose();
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
      const ShipPilot = (root && root.ShipPilot) || (typeof window !== "undefined" && window.ShipPilot) || null;
      let pilot = null;
      if (ShipPilot && typeof ShipPilot.create === "function") {
        pilot = ShipPilot.create(group, PILOT);
        if (pilot) group.userData.pilot = pilot;
      }

      const ShipInteract = (root && root.ShipInteract) || (typeof window !== "undefined" && window.ShipInteract) || null;
      let interact = null;
      if (pilot && ShipInteract && typeof ShipInteract.create === "function") {
        const interactFocus = typeof ShipInteract.makeFocus === "function"
          ? ShipInteract.makeFocus()
          : { x: 0, y: 0, z: 0, yaw: 0, seated: false, flying: false, canUse: true };
        interact = ShipInteract.create({
          frame: group,
          focus: function () {
            return ShipInteract.focusFromPilot(pilot, interactFocus);
          },
          toggleSeat: function () { return pilot.toggle(); },
        });
        interact.onUpdate(function (dt) {
          if (gateAnim.value === gateAnim.target) return;
          const dir = gateAnim.target > gateAnim.value ? 1 : -1;
          const step = dt / 0.9;
          gateAnim.value = dir > 0
            ? Math.min(gateAnim.target, gateAnim.value + step)
            : Math.max(gateAnim.target, gateAnim.value - step);
          applyGate(gateAnim.value);
          gateAnim.colliderClock += dt;
          const done = gateAnim.value === gateAnim.target;
          if (done || gateAnim.colliderClock >= 0.08) {
            gateAnim.colliderClock = 0;
            if (typeof pilot.refreshColliders === "function") pilot.refreshColliders();
          }
        });
        interact.addMany([
          {
            id: "chair", kind: "seat", label: "кресло пилота", hint: "кресло пилота",
            pos: [PILOT.stand.x, -0.35, PILOT.stand.z], radius: 1.15, priority: 5,
          },
          {
            id: "holo", kind: "toggle", label: "голосфера", hint: "навигационный голограф",
            pos: [0, -0.2, -0.95], radius: 1.25, initial: true,
            prompt: function (ctx) { return ctx.state.on ? "Свернуть голосферу" : "Развернуть голосферу"; },
            onChange: function (on) {
              if (animated.holo) animated.holo.visible = on;
              return on ? "Голосфера: проекция активна" : "Голосфера: проекция свёрнута";
            },
          },
          {
            id: "light_panel", kind: "toggle", label: "пульт освещения", hint: "щиток у переборки",
            pos: [1.15, -0.2, 2.5], radius: 0.95, initial: true,
            prompt: function (ctx) { return ctx.state.on ? "Приглушить свет отсеков" : "Включить яркий свет"; },
            onChange: function (on) {
              group.userData.api.setCabin(on ? 1 : 0.3);
              return on ? "Освещение отсеков: полная яркость" : "Освещение отсеков: ночной режим";
            },
          },
          {
            id: "living_light", kind: "toggle", label: "светильник жилого отсека", hint: "панель над диваном",
            pos: [-1.3, 0.05, 4.85], radius: 1.4, initial: true,
            prompt: function (ctx) { return ctx.state.on ? "Погасить свет над диваном" : "Включить свет над диваном"; },
            onChange: function (on) {
              livingLight.intensity = on ? 2.1 : 0.25;
              return on ? "Жилой отсек: свет над диваном включён" : "Жилой отсек: свет над диваном погашен";
            },
          },
          {
            id: "climate", kind: "cycle", label: "климат-панель", hint: "термостат жилого отсека",
            pos: [1.1, -0.1, 4.45], radius: 1.2,
            values: [
              { id: "warm", name: "тёплый", value: 1 },
              { id: "neutral", name: "нейтральный", value: 0.55 },
              { id: "cool", name: "холодный", value: 0 },
            ],
            initial: "warm",
            prompt: function (ctx, next, cur) {
              return "Сменить свет: " + (cur ? cur.name : "") + " → " + (next ? next.name : "");
            },
            onChange: function (value, index, ctx) {
              group.userData.api.setWarmth(value);
              return "Температура света: " + ctx.item.values[index].name;
            },
          },
          {
            id: "crate_c17", kind: "press", label: "контейнер C-17", hint: "ящик в грузовом отсеке",
            pos: [-1.2, -0.35, 8.15], radius: 1.3,
            prompt: "Осмотреть контейнер C-17",
            run: function () { return "C-17: 42 кг · пищевые пайки · пломба цела"; },
          },
          {
            id: "drone", kind: "toggle", label: "грузовой дрон", hint: "дрон-погрузчик",
            pos: [0.55, -0.1, 10.35], radius: 1.25, initial: false,
            prompt: function (ctx) { return ctx.state.on ? "Посадить дрона" : "Активировать дрона"; },
            onChange: function (on) {
              if (animated.drone) animated.drone.userData.baseY = on ? 1.05 : 0.55;
              return on ? "Дрон-погрузчик активирован" : "Дрон-погрузчик посажен";
            },
          },
          {
            id: "gate", kind: "toggle", label: "EVA-ворота", hint: "кормовые ворота шлюза",
            pos: [0, -0.25, 14.45], radius: 1.55, priority: 1, initial: false,
            prompt: function (ctx) { return ctx.state.on ? "Закрыть EVA-ворота" : "Открыть EVA-ворота"; },
            onChange: function (on) {
              gateAnim.target = on ? 1 : 0;
              return on ? "EVA-ворота: открытие · трап выдвинут" : "EVA-ворота: закрытие · шлюз загерметизирован";
            },
          },
          {
            id: "suit_locker", kind: "press", label: "шкаф скафандров", hint: "EVA-пост",
            pos: [-1.25, -0.15, 12.5], radius: 1.15,
            prompt: "Проверить скафандр EVA-1",
            run: function () { return "Скафандр EVA-1: кислород 94% · герметичность в норме"; },
          },
          {
            id: "airlock_panel", kind: "toggle", label: "пульт шлюза", hint: "терминал у входа в шлюз",
            pos: [1.65, 0.05, 11.55], radius: 1.25, initial: false,
            prompt: function (ctx) { return ctx.state.on ? "Сбросить цикл шлюза" : "Запустить цикл шлюза"; },
            onChange: function (on) {
              airlockLight.color.set(on ? 0x7dff9a : 0xff5a30);
              airlockLight.intensity = on ? 2.0 : 1.4;
              return on ? "Шлюз: цикл разгерметизации запущен" : "Шлюз: цикл сброшен";
            },
          },
        ]);
        group.userData.interact = interact;
        group.userData.api.interact = interact;
      }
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