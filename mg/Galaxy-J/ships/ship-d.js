(function (root) {
  "use strict";

  const PI = Math.PI;

  const UI = {
    bgTop: "#061c13",
    bgMid: "#03110c",
    bgBot: "#010805",
    grid: "rgba(120,255,190,0.055)",
    mint: "#5dffb0",
    mintBright: "#d9ffea",
    mintDim: "rgba(190,255,225,0.62)",
    line: "rgba(93,255,176,0.38)",
    warm: "#ffd27a",
    red: "#ff7d6e",
  };

  function makeTexture(w, h, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    draw(ctx, w, h);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  }

  function makeDynamicTexture(w, h, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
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

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }

  function cutPath(ctx, x, y, w, h, c) {
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  function paintFrame(ctx, w, h, title, accent, sub) {
    const color = accent || UI.mint;
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, UI.bgTop);
    gradient.addColorStop(0.55, UI.bgMid);
    gradient.addColorStop(1, UI.bgBot);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = UI.grid;
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(93,255,176,0.10)";
    ctx.fillRect(0, 0, w, 27);
    ctx.fillStyle = color;
    ctx.fillRect(0, 27, w, 2);
    ctx.fillStyle = "rgba(93,255,176,0.32)";
    ctx.fillRect(w - 126, 27, 126, 2);

    ctx.fillStyle = color;
    ctx.font = "bold 14px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(title, 14, 14);

    if (sub) {
      ctx.fillStyle = UI.mintDim;
      ctx.font = "bold 9px Consolas, monospace";
      ctx.textAlign = "right";
      ctx.fillText(sub, w - 14, 14);
    }

    ctx.strokeStyle = "rgba(93,255,176,0.30)";
    ctx.lineWidth = 1;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(1, 17);
    ctx.lineTo(1, 1);
    ctx.lineTo(17, 1);
    ctx.moveTo(w - 17, h - 1);
    ctx.lineTo(w - 1, h - 1);
    ctx.lineTo(w - 1, h - 17);
    ctx.stroke();
  }

  function paintHBar(ctx, x, y, w, h, frac, color) {
    ctx.fillStyle = "rgba(93,255,176,0.09)";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
    ctx.strokeStyle = "rgba(205,255,228,0.30)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  function paintVBar(ctx, x, y, w, h, frac, color, label, value) {
    ctx.fillStyle = "rgba(93,255,176,0.09)";
    ctx.fillRect(x, y, w, h);
    const fh = h * Math.max(0, Math.min(1, frac));
    ctx.fillStyle = color;
    ctx.fillRect(x, y + h - fh, w, fh);
    ctx.strokeStyle = "rgba(205,255,228,0.30)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    for (let i = 1; i < 4; i++) {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(x + 1, Math.round(y + (h * i) / 4), w - 2, 1);
    }
    ctx.fillStyle = UI.mintBright;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText(value, x + w / 2, y + h + 7);
    ctx.fillStyle = color;
    ctx.font = "bold 9px Consolas, monospace";
    ctx.fillText(label, x + w / 2, y - 15);
  }

  function dClamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function dNum(v, def) {
    const n = Number(v);
    return isFinite(n) ? n : def;
  }

  function dShieldStatus(frac) {
    if (frac < 0.25) return { label: "CRITICAL", color: UI.red };
    if (frac < 0.5) return { label: "LOW POWER", color: UI.warm };
    return { label: "NOMINAL", color: UI.mint };
  }

  function dText(ctx, txt, x, y, size, color, align, weight, glow) {
    ctx.save();
    ctx.font = (weight || "bold") + " " + size + "px Consolas, monospace";
    ctx.textAlign = align || "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
    }
    ctx.fillText(String(txt), x, y);
    ctx.restore();
  }

  function dFit(ctx, txt, maxW, startSize, minSize, weight) {
    let size = startSize;
    while (size > minSize) {
      ctx.font = (weight || "bold") + " " + size + "px Consolas, monospace";
      if (ctx.measureText(String(txt)).width <= maxW) break;
      size -= 2;
    }
    return size;
  }

  function dFrame(ctx, w, h, title, sub, accent, padL, padR) {
    const P = accent || UI.mint;
    const L = padL == null ? 16 : padL;
    const R = padR == null ? 16 : padR;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, UI.bgTop);
    g.addColorStop(0.55, UI.bgMid);
    g.addColorStop(1, UI.bgBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const rad = ctx.createRadialGradient(w * 0.5, h * 0.55, 10, w * 0.5, h * 0.55, w * 0.62);
    rad.addColorStop(0, hexA(P, 0.10));
    rad.addColorStop(0.55, hexA(P, 0.025));
    rad.addColorStop(1, "rgba(0,0,0,0.36)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = UI.grid;
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(0,0,0,0.09)";
    for (let y = 33; y < h; y += 3) ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = hexA(P, 0.12);
    ctx.fillRect(0, 0, w, 30);
    ctx.fillStyle = hexA(P, 0.85);
    ctx.fillRect(0, 30, w, 2);
    ctx.fillStyle = hexA(P, 0.32);
    ctx.fillRect(w - 120, 30, 120, 2);
    dText(ctx, title, L, 15, 16, P, "left", "bold", 5);
    if (sub) dText(ctx, sub, w - R, 15, 10, hexA(P, 0.62), "right", "bold", 2);
    ctx.strokeStyle = hexA(P, 0.28);
    ctx.lineWidth = 1;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    ctx.strokeStyle = hexA(P, 0.85);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(1, 17);
    ctx.lineTo(1, 1);
    ctx.lineTo(17, 1);
    ctx.moveTo(w - 17, h - 1);
    ctx.lineTo(w - 1, h - 1);
    ctx.lineTo(w - 1, h - 17);
    ctx.stroke();
  }

  function dCard(ctx, x, y, w, h, accent, title, tag) {
    ctx.save();
    cutPath(ctx, x, y, w, h, 9);
    ctx.fillStyle = hexA(accent, 0.055);
    ctx.fill();
    ctx.strokeStyle = hexA(accent, 0.36);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = hexA(accent, 0.82);
    ctx.fillRect(x + 3, y + 12, 4, 17);
    ctx.fillStyle = hexA(accent, 0.22);
    ctx.fillRect(x + 13, y + 28, w - 26, 1.5);
    dText(ctx, title, x + 12, y + 15, 14, accent, "left", "bold", 4);
    if (tag) dText(ctx, tag, x + w - 12, y + 15, 10, hexA(accent, 0.72), "right", "bold", 0);
    ctx.restore();
  }

  function dSegBar(ctx, x, y, w, h, frac, color, segs) {
    const n = Math.max(1, segs || 18);
    const gap = n > 16 ? 2 : 3;
    const cw = (w - gap * (n - 1)) / n;
    const f = dClamp01(frac);
    const lit = Math.round(f * n);
    for (let i = 0; i < n; i++) {
      const px = x + i * (cw + gap);
      const on = i < lit;
      ctx.fillStyle = on ? hexA(color, 0.86) : hexA(color, 0.10);
      ctx.fillRect(px, y, cw, h);
      ctx.strokeStyle = hexA(color, on ? 0.92 : 0.24);
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, y + 0.5, cw - 1, h - 1);
      if (on) {
        ctx.fillStyle = "rgba(255,255,255,0.20)";
        ctx.fillRect(px + 1, y + 1, cw - 2, 2);
      }
    }
  }

  function dHBar(ctx, x, y, w, h, frac, color) {
    ctx.fillStyle = "rgba(93,255,176,0.08)";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = hexA(color, 0.85);
    ctx.fillRect(x, y, w * dClamp01(frac), h);
    ctx.strokeStyle = "rgba(205,255,228,0.26)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    for (let i = 1; i < 4; i++) {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(x + Math.round((w * i) / 4), y + 1, 1, h - 2);
    }
  }

  function dPips(ctx, x, y, w, h, lit, total, color) {
    const gap = 3;
    const pw = (w - gap * (total - 1)) / total;
    for (let i = 0; i < total; i++) {
      const px = x + i * (pw + gap);
      const on = i < lit;
      ctx.save();
      cutPath(ctx, px, y, pw, h, 3);
      ctx.fillStyle = on ? hexA(color, 0.8) : hexA(color, 0.08);
      ctx.fill();
      ctx.strokeStyle = hexA(color, on ? 0.95 : 0.28);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (on) {
        ctx.fillStyle = "rgba(255,255,255,0.22)";
        ctx.fillRect(px + 2, y + 2, pw - 4, 2);
      }
      ctx.restore();
    }
  }

  function paintLiveFlight(ctx, w, h, d) {
    d = d || {};
    dFrame(ctx, w, h, "SHIP-D // FLIGHT CORE", "D-07 · FLIGHT LINK", UI.mint, 68, 76);

    const speed = Math.round(dNum(d.speed, 0));
    const speedMax = Math.max(1, dNum(d.speedMax, 54));
    const speedFrac = dClamp01(d.speedFrac != null ? d.speedFrac : Math.abs(speed) / speedMax);
    const mode = d.speedMode ? String(d.speedMode) : "THR";
    const boost = /[×xX]/.test(mode);
    const spCol = boost ? UI.warm : UI.mint;

    const shieldMax = Math.max(1, dNum(d.shieldMax, 120));
    const shield = Math.max(0, Math.round(dNum(d.shield, shieldMax)));
    const shieldFrac = dClamp01(d.shieldFrac != null ? d.shieldFrac : shield / shieldMax);
    const st = dShieldStatus(shieldFrac);
    const statusCol = st.color;
    const statusLabel = d.shieldStatus ? String(d.shieldStatus) : st.label;

    const fuel = Math.max(0, Math.min(100, Math.round(dNum(d.fuel, 100))));
    const fuelFrac = dClamp01(d.fuelFrac != null ? d.fuelFrac : fuel / 100);
    const lowFuel = fuelFrac < 0.2;
    const fuelCol = lowFuel ? UI.red : UI.warm;

    const heading = ((Math.round(dNum(d.heading, 0)) % 360) + 360) % 360;
    const headingText = d.headingText ? String(d.headingText) : String(heading).padStart(3, "0") + "°";
    const sector = d.sector == null ? "0,0" : String(d.sector);

    const cy = 38;
    const ch = 108;
    const cw = 206;

    dCard(ctx, 62, cy, cw, ch, spCol, "SPEED", boost ? "BOOST" : mode);
    let txt = String(speed);
    let size = dFit(ctx, txt, 150, 52, 26, "bold");
    ctx.font = "bold " + size + "px Consolas, monospace";
    let tw = ctx.measureText(txt).width;
    dText(ctx, txt, 74, cy + 62, size, spCol, "left", "bold", 10);
    dText(ctx, "M/S", 74 + tw + 6, cy + 72, 15, hexA(spCol, 0.85), "left", "bold", 3);
    dSegBar(ctx, 74, cy + 88, 182, 10, speedFrac, spCol, 18);

    dCard(ctx, 276, cy, cw, ch, statusCol, "SHIELD", statusLabel);
    txt = String(shield);
    size = dFit(ctx, txt, 150, 52, 26, "bold");
    ctx.font = "bold " + size + "px Consolas, monospace";
    tw = ctx.measureText(txt).width;
    dText(ctx, txt, 288, cy + 62, size, statusCol, "left", "bold", 10);
    dText(ctx, "SHD", 288 + tw + 6, cy + 72, 15, hexA(statusCol, 0.85), "left", "bold", 3);
    dSegBar(ctx, 288, cy + 88, 182, 10, shieldFrac, statusCol, 18);

    dCard(ctx, 490, cy, cw, ch, fuelCol, "FUEL", lowFuel ? "LOW" : "PWR");
    txt = String(fuel);
    size = dFit(ctx, txt, 168, 52, 26, "bold");
    ctx.font = "bold " + size + "px Consolas, monospace";
    tw = ctx.measureText(txt).width;
    dText(ctx, txt, 502, cy + 62, size, fuelCol, "left", "bold", 10);
    dText(ctx, "%", 502 + tw + 6, cy + 72, 17, hexA(fuelCol, 0.85), "left", "bold", 3);
    dSegBar(ctx, 502, cy + 88, 182, 10, fuelFrac, fuelCol, 18);

    const LX = 64;
    const LY = 154;
    const LW = 230;
    const LH = 128;
    ctx.save();
    cutPath(ctx, LX, LY, LW, LH, 10);
    ctx.clip();
    const sky = ctx.createLinearGradient(0, LY, 0, LY + LH);
    sky.addColorStop(0, "#08231d");
    sky.addColorStop(0.5, "#051510");
    sky.addColorStop(1, "#020b07");
    ctx.fillStyle = sky;
    ctx.fillRect(LX, LY, LW, LH);
    const pcx = LX + LW * 0.5;
    const pcy = LY + 72;
    ctx.strokeStyle = hexA(UI.mint, 0.1);
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      const yy = LY + 22 + i * 18;
      ctx.beginPath();
      ctx.moveTo(LX, yy);
      ctx.lineTo(LX + LW, yy);
      ctx.stroke();
    }
    ctx.strokeStyle = hexA(UI.mint, 0.7);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(LX + 16, pcy);
    ctx.lineTo(pcx - 46, pcy);
    ctx.lineTo(pcx - 32, pcy - 7);
    ctx.moveTo(LX + LW - 16, pcy);
    ctx.lineTo(pcx + 46, pcy);
    ctx.lineTo(pcx + 32, pcy - 7);
    ctx.stroke();
    ctx.strokeStyle = hexA(UI.mint, 0.34);
    ctx.lineWidth = 1;
    for (let i = -2; i <= 2; i++) {
      if (!i) continue;
      const yy = pcy + i * 15;
      const ww = 24 - Math.abs(i) * 5;
      ctx.beginPath();
      ctx.moveTo(pcx - ww, yy);
      ctx.lineTo(pcx + ww, yy);
      ctx.stroke();
    }
    ctx.strokeStyle = UI.mintBright;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pcx, pcy - 10);
    ctx.lineTo(pcx + 10, pcy);
    ctx.lineTo(pcx, pcy + 10);
    ctx.lineTo(pcx - 10, pcy);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = UI.mint;
    ctx.fillRect(pcx - 1.5, pcy - 1.5, 3, 3);
    ctx.restore();

    ctx.save();
    cutPath(ctx, LX, LY, LW, LH, 10);
    ctx.strokeStyle = hexA(UI.mint, 0.34);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    dText(ctx, "VECTOR " + headingText, LX + 12, LY + 16, 10, hexA(UI.mint, 0.8), "left", "bold", 0);
    const secLabel = "SEC " + sector;
    const secSize = dFit(ctx, secLabel, 80, 10, 8, "bold");
    dText(ctx, secLabel, LX + LW - 12, LY + 16, secSize, hexA(UI.mint, 0.8), "right", "bold", 0);
    dText(ctx, "MODE " + mode, LX + 12, LY + LH - 15, 10, hexA(spCol, 0.85), "left", "bold", 0);
    dText(ctx, "LIVE", LX + LW - 12, LY + LH - 15, 10, hexA(UI.mintBright, 0.7), "right", "bold", 0);

    const RX = 456;
    const RY = 154;
    const RW = 280;
    const RH = 128;
    ctx.save();
    cutPath(ctx, RX, RY, RW, RH, 10);
    ctx.fillStyle = hexA(UI.mint, 0.05);
    ctx.fill();
    ctx.strokeStyle = hexA(UI.mint, 0.34);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    dText(ctx, "FLIGHT BUS", RX + 14, RY + 16, 12, hexA(UI.mint, 0.85), "left", "bold", 3);
    dText(ctx, "LIVE", RX + RW - 14, RY + 16, 9, hexA(UI.mintBright, 0.6), "right", "bold", 0);
    ctx.fillStyle = hexA(UI.mint, 0.2);
    ctx.fillRect(RX + 14, RY + 28, RW - 28, 1.5);
    const rows = [
      ["THRUST", speedFrac, spCol, Math.round(speedFrac * 100) + "%"],
      ["SHIELD", shieldFrac, statusCol, Math.round(shieldFrac * 100) + "%"],
      ["FUEL", fuelFrac, fuelCol, fuel + "%"],
    ];
    for (let i = 0; i < rows.length; i++) {
      const ry = RY + 50 + i * 26;
      dText(ctx, rows[i][0], RX + 14, ry, 10, hexA(UI.mintBright, 0.82), "left", "bold", 0);
      dHBar(ctx, RX + 82, ry - 5, 138, 10, rows[i][1], rows[i][2]);
      dText(ctx, rows[i][3], RX + RW - 14, ry, 10, rows[i][2], "right", "bold", 2);
    }
  }

  function paintLiveOps(ctx, w, h, d) {
    d = d || {};
    const MINT = UI.mint;
    const BRIGHT = UI.mintBright;
    const WARM = UI.warm;
    dFrame(ctx, w, h, "SHIP-D // TACTICAL OPS", "D-07 · CREW LEDGER // NAV", MINT, 68, 76);

    const kills = Math.max(0, Math.floor(dNum(d.kills, 0)));
    const credits = Math.round(dNum(d.credits, 1000));
    const heading = ((Math.round(dNum(d.heading, 0)) % 360) + 360) % 360;
    const headingText = d.headingText ? String(d.headingText) : String(heading).padStart(3, "0") + "°";
    const sector = d.sector == null ? "0,0" : String(d.sector);

    const cy = 38;
    const ch = 108;
    const cw = 206;

    dCard(ctx, 62, cy, cw, ch, MINT, "KILLS", "CTR");
    let txt = String(kills);
    let size = dFit(ctx, txt, 120, 52, 24, "bold");
    ctx.font = "bold " + size + "px Consolas, monospace";
    let tw = ctx.measureText(txt).width;
    dText(ctx, txt, 74, cy + 62, size, MINT, "left", "bold", 10);
    dText(ctx, "FRG", 74 + tw + 6, cy + 72, 15, hexA(MINT, 0.85), "left", "bold", 3);
    dPips(ctx, 74, cy + 86, 182, 12, Math.min(kills, 10), 10, MINT);

    dCard(ctx, 276, cy, cw, ch, WARM, "CREDITS", "FIN");
    txt = String(credits);
    size = dFit(ctx, txt, 132, 44, 20, "bold");
    ctx.font = "bold " + size + "px Consolas, monospace";
    tw = ctx.measureText(txt).width;
    dText(ctx, txt, 288, cy + 62, size, WARM, "left", "bold", 10);
    dText(ctx, "CR", 288 + tw + 6, cy + 72, 15, hexA(WARM, 0.85), "left", "bold", 3);
    const sBars = 10, sGap = 4, sX = 288, sW = (182 - sGap * (sBars - 1)) / sBars, sBase = cy + 98;
    for (let i = 0; i < sBars; i++) {
      const v = Math.abs(Math.sin((Math.abs(credits) % 997) * 0.017 + i * 1.73));
      const bh = 3 + Math.round(v * 9);
      const col = i % 4 === 3 ? MINT : WARM;
      ctx.fillStyle = hexA(col, i % 4 === 3 ? 0.55 : 0.82);
      ctx.fillRect(sX + i * (sW + sGap), sBase - bh, sW, bh);
    }

    dCard(ctx, 490, cy, cw, ch, MINT, "SECTOR", "NAV");
    size = dFit(ctx, sector, 170, 40, 20, "bold");
    dText(ctx, sector, 502, cy + 56, size, BRIGHT, "left", "bold", 10);
    dText(ctx, "BEARING", 502, cy + 88, 9, hexA(MINT, 0.6), "left", "bold", 0);
    dText(ctx, headingText, 684, cy + 88, 12, WARM, "right", "bold", 4);

    const LX = 64;
    const LY = 154;
    const LW = 230;
    const LH = 128;
    ctx.save();
    cutPath(ctx, LX, LY, LW, LH, 10);
    ctx.fillStyle = hexA(MINT, 0.05);
    ctx.fill();
    ctx.strokeStyle = hexA(MINT, 0.34);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    dText(ctx, "NAV PLOT", LX + 12, LY + 16, 10, hexA(MINT, 0.85), "left", "bold", 3);
    dText(ctx, "LOCK", LX + LW - 12, LY + 16, 9, hexA(BRIGHT, 0.65), "right", "bold", 0);

    const dcx = LX + 68;
    const dcy = LY + 76;
    const dr = 34;
    ctx.save();
    ctx.fillStyle = hexA(MINT, 0.05);
    ctx.beginPath();
    ctx.arc(dcx, dcy, dr, 0, PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexA(MINT, 0.85);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(dcx, dcy, dr, 0, PI * 2);
    ctx.stroke();
    ctx.strokeStyle = hexA(MINT, 0.26);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(dcx, dcy, dr - 7, 0, PI * 2);
    ctx.stroke();
    ctx.strokeStyle = hexA(MINT, 0.55);
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 24; i++) {
      const a = (i * PI) / 12;
      const major = i % 6 === 0;
      const r1 = dr - (major ? 8 : 4);
      ctx.beginPath();
      ctx.moveTo(dcx + Math.sin(a) * r1, dcy - Math.cos(a) * r1);
      ctx.lineTo(dcx + Math.sin(a) * dr, dcy - Math.cos(a) * dr);
      ctx.stroke();
    }
    const card = [["N", 0, -1], ["E", 1, 0], ["S", 0, 1], ["W", -1, 0]];
    for (let i = 0; i < card.length; i++) {
      dText(ctx, card[i][0], dcx + card[i][1] * 45, dcy + card[i][2] * 45, 9, hexA(MINT, 0.78), "center", "bold", 0);
    }
    ctx.translate(dcx, dcy);
    ctx.rotate((heading * PI) / 180);
    ctx.strokeStyle = WARM;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(0, -dr * 0.62);
    ctx.stroke();
    ctx.fillStyle = WARM;
    ctx.shadowColor = WARM;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(0, -dr * 0.82);
    ctx.lineTo(-6, -dr * 0.52);
    ctx.lineTo(6, -dr * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = MINT;
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, PI * 2);
    ctx.fill();
    ctx.fillStyle = UI.bgBot;
    ctx.beginPath();
    ctx.arc(0, 0, 1.5, 0, PI * 2);
    ctx.fill();
    ctx.restore();

    const bx = LX + 132;
    const bw = LW - 132 - 12;
    dText(ctx, "SECTOR", bx, LY + 32, 9, hexA(MINT, 0.6), "left", "bold", 0);
    const secSize = dFit(ctx, sector, bw, 18, 10, "bold");
    dText(ctx, sector, bx, LY + 48, secSize, BRIGHT, "left", "bold", 5);
    ctx.fillStyle = hexA(MINT, 0.22);
    ctx.fillRect(bx, LY + 61, bw, 1.5);
    dText(ctx, "BEARING // TRUE", bx, LY + 73, 8, hexA(MINT, 0.6), "left", "bold", 0);
    const hdgSize = dFit(ctx, headingText, bw, 24, 12, "bold");
    dText(ctx, headingText, bx, LY + 95, hdgSize, WARM, "left", "bold", 6);

    const RX = 456;
    const RY = 154;
    const RW = 280;
    const RH = 128;
    ctx.save();
    cutPath(ctx, RX, RY, RW, RH, 10);
    ctx.fillStyle = hexA(MINT, 0.05);
    ctx.fill();
    ctx.strokeStyle = hexA(MINT, 0.34);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    dText(ctx, "FRG TRACK", RX + 14, RY + 16, 10, hexA(MINT, 0.85), "left", "bold", 3);
    dText(ctx, Math.min(kills, 10) + " OF 10", RX + RW - 14, RY + 16, 9, hexA(BRIGHT, 0.65), "right", "bold", 0);
    dPips(ctx, RX + 14, RY + 28, RW - 28, 18, Math.min(kills, 10), 10, MINT);
    ctx.fillStyle = hexA(MINT, 0.2);
    ctx.fillRect(RX + 14, RY + 60, RW - 28, 1.5);
    dText(ctx, "BANK LINK // LIVE", RX + 14, RY + 74, 9, hexA(WARM, 0.62), "left", "bold", 0);
    dText(ctx, credits + " CR", RX + RW - 14, RY + 74, 9, WARM, "right", "bold", 2);
    const nBars = 14, bGap = 3, bX = RX + 14, bW = (RW - 28 - bGap * (nBars - 1)) / nBars, baseY = RY + 114;
    ctx.fillStyle = hexA(WARM, 0.2);
    ctx.fillRect(bX, baseY + 1, RW - 28, 1);
    for (let i = 0; i < nBars; i++) {
      const bxx = bX + i * (bW + bGap);
      const v = Math.abs(Math.sin((Math.abs(credits) % 997) * 0.017 + i * 1.73));
      const bh = 5 + Math.round(v * 19);
      const col = i % 4 === 3 ? MINT : WARM;
      ctx.fillStyle = hexA(col, 0.12);
      ctx.fillRect(bxx, baseY - 24, bW, 24);
      ctx.fillStyle = hexA(col, 0.82);
      ctx.fillRect(bxx, baseY - bh, bW, bh);
      ctx.fillStyle = "rgba(255,255,255,0.24)";
      ctx.fillRect(bxx, baseY - bh, bW, 2);
    }
  }

  function paintFlight(ctx, w, h) {
    paintFrame(ctx, w, h, "SHIP-D // VECTOR CORE", UI.mint, "D-07 · FLIGHT LINK");

    paintVBar(ctx, 22, 70, 19, 150, 0.82, UI.mint, "THR", "82");
    paintVBar(ctx, 52, 70, 19, 150, 0.94, UI.mintBright, "SHD", "94");
    paintVBar(ctx, 82, 70, 19, 150, 0.67, UI.warm, "FUE", "67");

    const px = 124;
    const py = 42;
    const pw = 392;
    const ph = 218;
    ctx.save();
    cutPath(ctx, px, py, pw, ph, 16);
    ctx.clip();
    const sky = ctx.createLinearGradient(0, py, 0, py + ph);
    sky.addColorStop(0, "#0a2630");
    sky.addColorStop(0.48, "#061610");
    sky.addColorStop(1, "#010705");
    ctx.fillStyle = sky;
    ctx.fillRect(px, py, pw, ph);

    ctx.strokeStyle = "rgba(93,255,176,0.10)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      const yy = py + 38 + i * 19;
      ctx.beginPath();
      ctx.moveTo(px, yy);
      ctx.lineTo(px + pw, yy);
      ctx.stroke();
    }
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(px + pw / 2 + i * 44, py);
      ctx.lineTo(px + pw / 2 + i * 76, py + ph);
      ctx.stroke();
    }

    const cx = px + pw / 2;
    const cy = py + 112;
    ctx.strokeStyle = "rgba(93,255,176,0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 18, cy);
    ctx.lineTo(cx - 92, cy);
    ctx.lineTo(cx - 64, cy - 9);
    ctx.moveTo(px + pw - 18, cy);
    ctx.lineTo(cx + 92, cy);
    ctx.lineTo(cx + 64, cy - 9);
    ctx.stroke();

    ctx.strokeStyle = "rgba(93,255,176,0.42)";
    ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i++) {
      if (!i) continue;
      const yy = cy + i * 26;
      const ww = 44 - Math.abs(i) * 6;
      ctx.beginPath();
      ctx.moveTo(cx - ww, yy);
      ctx.lineTo(cx + ww, yy);
      ctx.stroke();
    }

    ctx.strokeStyle = UI.mintBright;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 14);
    ctx.lineTo(cx + 14, cy);
    ctx.lineTo(cx, cy + 14);
    ctx.lineTo(cx - 14, cy);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = UI.mint;
    ctx.fillRect(cx - 2, cy - 2, 4, 4);
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy);
    ctx.lineTo(cx - 20, cy);
    ctx.moveTo(cx + 20, cy);
    ctx.lineTo(cx + 34, cy);
    ctx.stroke();

    ctx.fillStyle = UI.mintDim;
    ctx.font = "bold 9px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("VECTOR 000", px + 16, py + 14);
    ctx.textAlign = "right";
    ctx.fillText("VEL 0.0", px + pw - 16, py + 14);
    ctx.textAlign = "left";
    ctx.fillText("LOCK", px + 16, py + ph - 22);
    ctx.fillStyle = UI.mint;
    ctx.textAlign = "right";
    ctx.fillText("CLEAR", px + pw - 16, py + ph - 22);
    ctx.restore();

    ctx.strokeStyle = "rgba(93,255,176,0.62)";
    ctx.lineWidth = 1.5;
    cutPath(ctx, px, py, pw, ph, 16);
    ctx.stroke();

    const rx = 544;
    ctx.fillStyle = UI.mint;
    ctx.font = "bold 11px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("SUBSYSTEMS", rx, 48);
    const rows = [
      ["REACTOR", "98%", 0.98, UI.mint],
      ["O2 MIX", "97%", 0.97, UI.mint],
      ["COOLANT", "84%", 0.84, UI.mintBright],
      ["GRAV", "96%", 0.96, UI.mint],
      ["CARGO", "63%", 0.63, UI.warm],
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = 72 + i * 30;
      ctx.fillStyle = UI.mintBright;
      ctx.font = "bold 9px Consolas, monospace";
      ctx.fillText(rows[i][0], rx, yy);
      ctx.fillStyle = rows[i][3];
      ctx.textAlign = "right";
      ctx.fillText(rows[i][1], w - 18, yy);
      ctx.textAlign = "left";
      paintHBar(ctx, rx, yy + 12, 184, 6, rows[i][2], rows[i][3]);
    }
    ctx.fillStyle = "rgba(93,255,176,0.12)";
    cutPath(ctx, rx, 236, 204, 28, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(93,255,176,0.42)";
    ctx.lineWidth = 1;
    cutPath(ctx, rx, 236, 204, 28, 6);
    ctx.stroke();
    ctx.fillStyle = UI.mint;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText("AUTOPILOT // STANDBY", rx + 102, 250);
  }

  function paintSystems(ctx, w, h) {
    paintFrame(ctx, w, h, "SHIP-D // SYSTEMS", UI.mint, "BUS A/B");
    const rows = [
      ["REACTOR", "NOMINAL", 0.98, UI.mint],
      ["O2 MIX", "97%", 0.97, UI.mint],
      ["COOLANT", "84%", 0.84, UI.mintBright],
      ["SHIELD", "94%", 0.94, UI.mint],
      ["GRAV PLATES", "96%", 0.96, UI.mint],
      ["CARGO LOCK", "SEALED", 1.0, UI.warm],
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = 46 + i * 30;
      ctx.fillStyle = UI.mintBright;
      ctx.font = "bold 11px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(rows[i][0], 18, yy);
      paintHBar(ctx, 156, yy + 3, 248, 8, rows[i][2], rows[i][3]);
      ctx.fillStyle = rows[i][3];
      ctx.font = "bold 10px Consolas, monospace";
      ctx.textAlign = "right";
      ctx.fillText(rows[i][1], w - 18, yy);
    }
    ctx.strokeStyle = "rgba(93,255,176,0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(18, 232);
    ctx.lineTo(w - 18, 232);
    ctx.stroke();
    ctx.fillStyle = UI.mint;
    ctx.font = "bold 9px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText("HULL 99.4% // DECK 00", 18, h - 10);
    ctx.fillStyle = UI.mintDim;
    ctx.textAlign = "right";
    ctx.fillText("D-07", w - 18, h - 10);
  }

  function polyPath(ctx, cx, cy, radius, sides, rotation) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rotation + (i / sides) * PI * 2;
      const x = cx + Math.cos(a) * radius;
      const y = cy + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function paintNav(ctx, w, h) {
    paintFrame(ctx, w, h, "SHIP-D // NAV PLOT", UI.mint, "SECTOR 04");
    const cx = 116;
    const cy = 134;
    const radius = 88;
    polyPath(ctx, cx, cy, radius, 8, PI / 8);
    ctx.fillStyle = "rgba(93,255,176,0.07)";
    ctx.fill();
    ctx.strokeStyle = "rgba(93,255,176,0.34)";
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      polyPath(ctx, cx, cy, (radius * i) / 4, 8, PI / 8);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();
    const sweep = ctx.createRadialGradient(cx, cy, 6, cx, cy, radius);
    sweep.addColorStop(0, "rgba(93,255,176,0.38)");
    sweep.addColorStop(1, "rgba(93,255,176,0)");
    ctx.fillStyle = sweep;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, -0.62, -0.12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = UI.mint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(-0.12) * radius, cy + Math.sin(-0.12) * radius);
    ctx.stroke();
    const blips = [
      [0.46, -0.36, UI.mint],
      [-0.5, -0.22, UI.warm],
      [0.58, 0.3, UI.mintBright],
      [-0.18, 0.56, UI.mint],
      [0.08, -0.12, "#ffffff"],
    ];
    for (let i = 0; i < blips.length; i++) {
      const bx = cx + blips[i][0] * radius;
      const by = cy + blips[i][1] * radius;
      ctx.fillStyle = blips[i][2];
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(PI / 4);
      ctx.fillRect(-3, -3, 6, 6);
      ctx.restore();
    }
    ctx.fillStyle = UI.mint;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("CONTACTS", 232, 46);
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillStyle = UI.mintBright;
    ctx.fillText("K-17 HAULER      x1.8", 232, 72);
    ctx.fillStyle = UI.warm;
    ctx.fillText("DRIFT UNKNOWN    x3.4", 232, 96);
    ctx.fillStyle = UI.mint;
    ctx.fillText("BEACON MINT      x6.1", 232, 120);
    ctx.fillStyle = UI.mintBright;
    ctx.fillText("RANGE   18.4 KM", 232, 160);
    ctx.fillText("MODE    PULSE", 232, 180);
    ctx.fillText("TARGET  NONE", 232, 200);
    ctx.fillStyle = "rgba(93,255,176,0.13)";
    cutPath(ctx, 232, 226, 250, 22, 5);
    ctx.fill();
    ctx.strokeStyle = "rgba(93,255,176,0.42)";
    ctx.lineWidth = 1;
    cutPath(ctx, 232, 226, 250, 22, 5);
    ctx.stroke();
    ctx.fillStyle = UI.mint;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 9px Consolas, monospace";
    ctx.fillText("JUMP DRIVE // CHARGED", 357, 237);
  }

  function paintHabitat(ctx, w, h) {
    paintFrame(ctx, w, h, "HABITAT // ENV", UI.mint, "CREW 02");
    const rows = [
      ["O2 RESERVE", "96%", 0.96, UI.mint],
      ["WATER", "88%", 0.88, UI.mintBright],
      ["TEMP", "21.4 C", 0.72, UI.mint],
      ["HYDRO RACK", "88%", 0.88, UI.mint],
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = 52 + i * 38;
      ctx.fillStyle = UI.mintBright;
      ctx.font = "bold 11px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(rows[i][0], 18, yy);
      ctx.fillStyle = rows[i][3];
      ctx.textAlign = "right";
      ctx.fillText(rows[i][1], w - 18, yy);
      ctx.textAlign = "left";
      paintHBar(ctx, 18, yy + 16, w - 36, 8, rows[i][2], rows[i][3]);
    }
    ctx.fillStyle = UI.mintDim;
    ctx.font = "bold 9px Consolas, monospace";
    ctx.fillText("BUNK A // SLEEP CYCLE READY", 18, 188);
    ctx.textAlign = "right";
    ctx.fillStyle = UI.mint;
    ctx.fillText("DECK 01", w - 18, 188);
  }

  function paintCargo(ctx, w, h) {
    paintFrame(ctx, w, h, "CARGO BAY // MANIFEST", UI.mint, "LOAD 63%");
    const rows = [
      ["D-01", "MED SUPPLIES", "418 KG", 0.82, UI.mint],
      ["D-02", "SPARE CELLS", "276 KG", 0.64, UI.mintBright],
      ["D-03", "HYDRO CORE", "512 KG", 0.92, UI.mint],
      ["D-04", "SEALED KIT", "184 KG", 0.48, UI.warm],
      ["D-05", "RATION PACK", "126 KG", 0.36, UI.mint],
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = 50 + i * 32;
      ctx.fillStyle = UI.mint;
      ctx.font = "bold 11px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(rows[i][0], 18, yy);
      ctx.fillStyle = UI.mintBright;
      ctx.fillText(rows[i][1], 76, yy);
      paintHBar(ctx, 244, yy + 3, 128, 7, rows[i][3], rows[i][4]);
      ctx.fillStyle = rows[i][4];
      ctx.textAlign = "right";
      ctx.fillText(rows[i][2], w - 18, yy);
    }
    ctx.strokeStyle = "rgba(93,255,176,0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(18, 222);
    ctx.lineTo(w - 18, 222);
    ctx.stroke();
    ctx.fillStyle = UI.mint;
    ctx.font = "bold 9px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText("BAY SECURED // 4 PALLETS", 18, h - 10);
    ctx.fillStyle = UI.mintDim;
    ctx.textAlign = "right";
    ctx.fillText("DECK 02", w - 18, h - 10);
  }

  function paintAirlock(ctx, w, h) {
    paintFrame(ctx, w, h, "EVA AIRLOCK // SEAL", UI.warm, "CYCLE READY");
    const cx = 108;
    const cy = 138;
    polyPath(ctx, cx, cy, 72, 8, PI / 8);
    ctx.fillStyle = "rgba(93,255,176,0.06)";
    ctx.fill();
    ctx.strokeStyle = "rgba(93,255,176,0.34)";
    ctx.lineWidth = 2;
    ctx.stroke();
    polyPath(ctx, cx, cy, 48, 8, PI / 8);
    ctx.strokeStyle = UI.warm;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = UI.mintBright;
    ctx.font = "bold 20px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("1.0", cx, cy - 6);
    ctx.fillStyle = UI.mint;
    ctx.font = "bold 9px Consolas, monospace";
    ctx.fillText("ATM", cx, cy + 16);

    const rows = [
      ["INNER DOOR", "SEALED", UI.mint],
      ["OUTER HATCH", "LOCKED", UI.warm],
      ["PRESSURE", "1.00 ATM", UI.mint],
      ["SUIT BAY", "02 READY", UI.mint],
    ];
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    for (let i = 0; i < rows.length; i++) {
      const yy = 58 + i * 36;
      ctx.fillStyle = UI.mintBright;
      ctx.font = "bold 11px Consolas, monospace";
      ctx.fillText(rows[i][0], 214, yy);
      ctx.fillStyle = rows[i][2];
      ctx.font = "bold 12px Consolas, monospace";
      ctx.fillText(rows[i][1], 214, yy + 15);
    }
    ctx.fillStyle = "rgba(255,210,122,0.12)";
    cutPath(ctx, 214, 212, 270, 24, 5);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,210,122,0.46)";
    ctx.lineWidth = 1;
    cutPath(ctx, 214, 212, 270, 24, 5);
    ctx.stroke();
    ctx.fillStyle = UI.warm;
    ctx.font = "bold 9px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CYCLE REQUIRED BEFORE EVA", 349, 224);
  }

  function paintSign(ctx, w, h, title, sub, accent, code) {
    const color = accent || UI.mint;
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, "#05170f");
    gradient.addColorStop(1, "#0d2a1e");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(4, 30);
    ctx.lineTo(4, 4);
    ctx.lineTo(30, 4);
    ctx.moveTo(w - 30, h - 4);
    ctx.lineTo(w - 4, h - 4);
    ctx.lineTo(w - 4, h - 30);
    ctx.stroke();

    ctx.strokeStyle = "rgba(93,255,176,0.28)";
    ctx.lineWidth = 1;
    ctx.strokeRect(12.5, 12.5, w - 25, h - 25);

    if (code) {
      ctx.fillStyle = "rgba(93,255,176,0.14)";
      ctx.fillRect(18, 18, 48, 22);
      ctx.fillStyle = color;
      ctx.font = "bold 13px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(code, 42, 30);
    }

    ctx.fillStyle = UI.mintBright;
    ctx.font = "bold 38px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, w / 2, h * 0.42);

    ctx.fillStyle = color;
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText(sub || "", w / 2, h * 0.75);

    ctx.fillStyle = color;
    ctx.fillRect(w - 116, 4, 112, 4);
    ctx.fillStyle = "rgba(93,255,176,0.3)";
    ctx.fillRect(4, h - 8, 72, 4);
  }

  function paintHazard(ctx, w, h) {
    ctx.fillStyle = "#04100b";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(-w, 0);
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 2 ? "#8fe8b6" : "#0b2018";
      ctx.beginPath();
      ctx.moveTo(i * 32, 0);
      ctx.lineTo(i * 32 + 22, 0);
      ctx.lineTo(i * 32 + 64, h);
      ctx.lineTo(i * 32 + 42, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(0, 0, w, 4);
    ctx.fillRect(0, h - 6, w, 6);
  }

  function paintCrateLabel(id, tag) {
    return function (ctx, w, h) {
      ctx.fillStyle = "#04120c";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#5dffb0";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(4, 22);
      ctx.lineTo(4, 4);
      ctx.lineTo(22, 4);
      ctx.moveTo(w - 22, h - 4);
      ctx.lineTo(w - 4, h - 4);
      ctx.lineTo(w - 4, h - 22);
      ctx.stroke();
      ctx.fillStyle = "#d9ffea";
      ctx.font = "bold 34px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(id, 18, 38);
      ctx.fillStyle = "#5dffb0";
      ctx.font = "bold 12px Consolas, monospace";
      ctx.fillText(tag, 18, 70);
      ctx.fillStyle = "rgba(93,255,176,0.2)";
      ctx.fillRect(w - 78, 8, 66, 6);
    };
  }

  function paintDecal(ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(214,255,233,0.86)";
    ctx.font = "bold 108px Impact, Arial Black, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("D-07", 16, h * 0.44);
    ctx.fillStyle = "rgba(93,255,176,0.88)";
    ctx.fillRect(18, h - 36, 330, 6);
    ctx.fillRect(356, h - 36, 44, 6);
    ctx.fillStyle = "rgba(214,255,233,0.76)";
    ctx.font = "bold 17px Consolas, monospace";
    ctx.fillText("VEGA DEEP FREIGHT", 18, h - 16);
  }

  function makeTextures() {
    const habitat = makeTexture(384, 192, paintHabitat);
    const cargo = makeTexture(512, 256, paintCargo);
    const airlock = makeTexture(512, 256, paintAirlock);

    const hazard = makeTexture(256, 64, paintHazard);
    hazard.wrapS = THREE.RepeatWrapping;
    hazard.wrapT = THREE.RepeatWrapping;
    hazard.repeat.set(2, 1);

    const signFlight = makeTexture(512, 128, function (ctx, w, h) {
      paintSign(ctx, w, h, "FLIGHT DECK", "COMMAND // DECK 00", UI.mint, "00");
    });
    const signHabitat = makeTexture(512, 128, function (ctx, w, h) {
      paintSign(ctx, w, h, "HABITAT", "CREW DECK // 01", UI.mint, "01");
    });
    const signCargo = makeTexture(512, 128, function (ctx, w, h) {
      paintSign(ctx, w, h, "CARGO BAY", "FREIGHT LOCK // 02", UI.mint, "02");
    });
    const signAirlock = makeTexture(512, 128, function (ctx, w, h) {
      paintSign(ctx, w, h, "AIRLOCK", "EVA HATCH // 03", UI.warm, "03");
    });
    const decal = makeTexture(512, 160, paintDecal);

    const crateLabels = {
      "D-01": makeTexture(256, 96, paintCrateLabel("D-01", "MED SUPPLIES")),
      "D-02": makeTexture(256, 96, paintCrateLabel("D-02", "SPARE CELLS")),
      "D-03": makeTexture(256, 96, paintCrateLabel("D-03", "HYDRO CORE")),
      "D-04": makeTexture(256, 96, paintCrateLabel("D-04", "SEALED KIT")),
      "D-05": makeTexture(256, 96, paintCrateLabel("D-05", "RATION PACK")),
      "D-06": makeTexture(256, 96, paintCrateLabel("D-06", "TOOL CASES")),
      "D-07": makeTexture(256, 96, paintCrateLabel("D-07", "POWER CELLS")),
      "D-08": makeTexture(256, 96, paintCrateLabel("D-08", "SAMPLE SAFE")),
    };

    return {
      habitat,
      cargo,
      airlock,
      hazard,
      decal,
      signs: {
        flight: signFlight,
        habitat: signHabitat,
        cargo: signCargo,
        airlock: signAirlock,
      },
      crateLabels,
    };
  }

  function makeMaterials() {
    const physical = function (params) {
      return new THREE.MeshPhysicalMaterial(params);
    };
    return {
      hull: physical({
        color: 0x123b2b,
        metalness: 0.66,
        roughness: 0.26,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
      }),
      hullShell: physical({
        color: 0x154433,
        metalness: 0.68,
        roughness: 0.24,
        clearcoat: 1,
        clearcoatRoughness: 0.07,
        side: THREE.DoubleSide,
      }),
      hullLight: physical({
        color: 0x2e765d,
        metalness: 0.7,
        roughness: 0.22,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
      }),
      hullDeep: physical({
        color: 0x071c14,
        metalness: 0.62,
        roughness: 0.3,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
      }),
      alloy: physical({
        color: 0xc7e8d7,
        metalness: 0.92,
        roughness: 0.14,
        clearcoat: 0.6,
        clearcoatRoughness: 0.1,
      }),
      alloyDark: new THREE.MeshStandardMaterial({
        color: 0x365548,
        metalness: 0.86,
        roughness: 0.3,
      }),
      frame: new THREE.MeshStandardMaterial({
        color: 0x0e2a21,
        metalness: 0.8,
        roughness: 0.34,
      }),
      panel: new THREE.MeshStandardMaterial({
        color: 0x07140f,
        metalness: 0.48,
        roughness: 0.48,
      }),
      panelSoft: new THREE.MeshStandardMaterial({
        color: 0x0d2018,
        metalness: 0.42,
        roughness: 0.54,
      }),
      panelGloss: physical({
        color: 0x0f2e23,
        metalness: 0.55,
        roughness: 0.3,
        clearcoat: 0.8,
        clearcoatRoughness: 0.15,
      }),
      cushion: new THREE.MeshStandardMaterial({
        color: 0x1c4b3b,
        metalness: 0.16,
        roughness: 0.72,
        emissive: 0x03120c,
        emissiveIntensity: 0.35,
      }),
      cushionLight: new THREE.MeshStandardMaterial({
        color: 0x3a7863,
        metalness: 0.12,
        roughness: 0.66,
        emissive: 0x04160f,
        emissiveIntensity: 0.28,
      }),
      rubber: new THREE.MeshStandardMaterial({
        color: 0x020705,
        metalness: 0.05,
        roughness: 0.9,
      }),
      plant: new THREE.MeshStandardMaterial({
        color: 0x1f9c65,
        metalness: 0.08,
        roughness: 0.55,
        emissive: 0x0b5a39,
        emissiveIntensity: 0.55,
        flatShading: true,
      }),
      glass: physical({
        color: 0xa8ffd1,
        metalness: 0.06,
        roughness: 0.04,
        transparent: true,
        opacity: 0.075,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      canopy: physical({
        color: 0xb6ffd9,
        metalness: 0.06,
        roughness: 0.035,
        transparent: true,
        opacity: 0.052,
        depthWrite: false,
        side: THREE.BackSide,
        flatShading: true,
      }),
      neonMint: new THREE.MeshBasicMaterial({ color: 0x5dffb0, toneMapped: false }),
      neonDim: new THREE.MeshBasicMaterial({ color: 0x2aa876, toneMapped: false }),
      neonWarm: new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false }),
      neonRed: new THREE.MeshBasicMaterial({ color: 0xff7d6e, toneMapped: false }),
      whiteGlow: new THREE.MeshBasicMaterial({ color: 0xe8fff2, toneMapped: false }),
      engine: new THREE.MeshBasicMaterial({ color: 0x666666, toneMapped: false }),
    };
  }

  function addMesh(parent, geometry, material, x, y, z, rx, ry, rz) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) mesh.rotation.set(rx || 0, ry || 0, rz || 0);
    parent.add(mesh);
    return mesh;
  }

  function addBox(parent, w, h, d, material, x, y, z, rx, ry, rz) {
    return addMesh(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z, rx, ry, rz);
  }

  function addCyl(parent, rTop, rBottom, height, radialSegments, material, x, y, z, rx, ry, rz) {
    return addMesh(parent, new THREE.CylinderGeometry(rTop, rBottom, height, radialSegments), material, x, y, z, rx, ry, rz);
  }

  function addSphere(parent, radius, widthSegments, heightSegments, material, x, y, z) {
    return addMesh(parent, new THREE.SphereGeometry(radius, widthSegments, heightSegments), material, x, y, z);
  }

  function addTorus(parent, radius, tube, radialSegments, tubularSegments, material, x, y, z, rx, ry, rz) {
    return addMesh(parent, new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments), material, x, y, z, rx, ry, rz);
  }

  function addBar(parent, a, b, radius, material, radialSegments) {
    const va = new THREE.Vector3(a[0], a[1], a[2]);
    const vb = new THREE.Vector3(b[0], b[1], b[2]);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    if (len < 0.0001) return null;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, len, radialSegments || 6),
      material,
    );
    mesh.position.copy(va).add(vb).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    parent.add(mesh);
    return mesh;
  }

  function addRail(parent, points, radius, material, radialSegments) {
    for (let i = 0; i < points.length - 1; i++) {
      addBar(parent, points[i], points[i + 1], radius, material, radialSegments);
    }
  }

  function addTube(parent, points, radius, material, tubularSegments, radialSegments) {
    const vectors = points.map(function (p) {
      return new THREE.Vector3(p[0], p[1], p[2]);
    });
    const curve = new THREE.CatmullRomCurve3(vectors);
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, tubularSegments || 24, radius, radialSegments || 6, false),
      material,
    );
    parent.add(mesh);
    return mesh;
  }

  function addQuad(parent, pts, material) {
    const geo = new THREE.BufferGeometry();
    const positions = [];
    for (let i = 0; i < pts.length; i++) {
      positions.push(pts[i][0], pts[i][1], pts[i][2]);
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    parent.add(mesh);
    return mesh;
  }

  function addFlatPoly(parent, points, thickness, material, x, y, z, ry, bevel) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
    shape.closePath();
    const b = bevel || 0;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: b > 0,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 1,
      curveSegments: 2,
    });
    geo.rotateX(PI / 2);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x || 0, y || 0, z || 0);
    if (ry) mesh.rotation.y = ry;
    parent.add(mesh);
    return mesh;
  }

  function addScreen(parent, texture, w, h, frameMaterial, x, y, z, rx, ry, rz, accentMaterial) {
    const group = new THREE.Group();
    addBox(group, w + 0.085, h + 0.07, 0.03, frameMaterial, 0, 0, 0);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    face.position.z = 0.022;
    group.add(face);
    if (accentMaterial) {
      addBox(group, w * 0.92, 0.011, 0.014, accentMaterial, 0, -h / 2 - 0.062, 0.02);
      addBox(group, w * 0.92, 0.011, 0.014, accentMaterial, 0, h / 2 + 0.062, 0.02);
    }
    group.position.set(x, y, z);
    group.rotation.set(rx || 0, ry || 0, rz || 0);
    parent.add(group);
    return group;
  }

  function addSign(parent, texture, w, h, x, y, z, ry) {
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      toneMapped: false,
      transparent: true,
      side: THREE.DoubleSide,
    });
    return addMesh(parent, new THREE.PlaneGeometry(w, h), material, x, y, z, 0, ry || 0, 0);
  }

  function buildFloor(parent, mats) {
    const g = new THREE.Group();
    g.name = "ShipD_floor";
    parent.add(g);

    addBox(g, 6.95, 0.18, 22.7, mats.hullDeep, 0, -1.345, 8.7);

    for (let z = -2.15; z <= 19.2; z += 1.32) {
      const i = Math.round((z + 2.15) / 1.32);
      addBox(g, 1.06, 0.025, 1.16, i % 2 ? mats.panelSoft : mats.panel, -0.56, -1.232, z);
      addBox(g, 1.06, 0.025, 1.16, i % 2 ? mats.panel : mats.panelSoft, 0.56, -1.232, z);
      addBox(g, 2.28, 0.03, 0.07, mats.frame, 0, -1.218, z + 0.63);
    }

    addBox(g, 0.032, 0.022, 21.4, mats.neonDim, -1.12, -1.197, 8.55);
    addBox(g, 0.032, 0.022, 21.4, mats.neonDim, 1.12, -1.197, 8.55);
    for (let z = -1.2; z <= 19; z += 2.64) {
      addBox(g, 0.085, 0.026, 0.36, mats.neonMint, -1.12, -1.195, z);
      addBox(g, 0.085, 0.026, 0.36, mats.neonMint, 1.12, -1.195, z);
    }

    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 1.1, 0.03, 4.96, mats.panelSoft, s * 1.69, -1.234, 0.29);
      for (let i = 0; i < 4; i++) {
        addBox(g, 0.96, 0.022, 1.12, i % 2 ? mats.panel : mats.panelSoft, s * 1.7, -1.226, -1.76 + i * 1.24);
      }
      addBox(g, 0.055, 0.03, 4.78, mats.alloyDark, s * 1.19, -1.206, 0.29);

      addBox(g, 1.96, 0.03, 5.21, mats.panelSoft, s * 2.12, -1.234, 5.525);
      for (let i = 0; i < 3; i++) {
        addBox(g, 1.8, 0.022, 1.62, i % 2 ? mats.panel : mats.panelSoft, s * 2.12, -1.226, 3.66 + i * 1.86);
      }
      addBox(g, 0.06, 0.032, 5.0, mats.alloyDark, s * 1.26, -1.205, 5.525);

      addBox(g, 1.98, 0.03, 7.32, mats.panelSoft, s * 2.15, -1.234, 11.95);
      for (let i = 0; i < 5; i++) {
        addBox(g, 1.84, 0.024, 1.36, i % 2 ? mats.panel : mats.panelSoft, s * 2.15, -1.226, 8.98 + i * 1.44);
      }
      addBox(g, 0.085, 0.04, 7.0, mats.alloyDark, s * 1.54, -1.2, 11.95);
      addBox(g, 0.035, 0.022, 6.8, mats.neonDim, s * 1.5, -1.178, 11.95);

      addBox(g, 1.18, 0.03, 3.76, mats.panelSoft, s * 1.74, -1.234, 17.68);
      for (let i = 0; i < 3; i++) {
        addBox(g, 1.04, 0.022, 1.16, i % 2 ? mats.panelGloss : mats.panel, s * 1.74, -1.226, 16.42 + i * 1.26);
      }
      addBox(g, 0.055, 0.03, 3.6, mats.alloyDark, s * 1.23, -1.206, 17.68);
    }

    addBox(g, 1.5, 0.025, 0.26, mats.hazard, 0, -1.194, 2.85);
    addBox(g, 1.5, 0.025, 0.26, mats.hazard, 0, -1.194, 8.2);
    addBox(g, 1.5, 0.025, 0.26, mats.hazard, 0, -1.194, 15.7);
    addBox(g, 2.05, 0.025, 0.32, mats.hazard, 0, -1.194, 19.02);
    return g;
  }

  function buildCeiling(parent, mats) {
    const g = new THREE.Group();
    g.name = "ShipD_ceiling";
    parent.add(g);

    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 1.8, 0.14, 5.3, mats.hull, s * 2.25, 1.76, 5.52);
      for (let i = 0; i < 5; i++) {
        addBox(g, 1.54, 0.04, 0.9, i % 2 ? mats.panel : mats.panelSoft, s * 2.2, 1.675, 3.4 + i * 1.05);
      }
      addBox(g, 0.045, 0.04, 4.95, mats.neonDim, s * 1.43, 1.642, 5.5);
      addBox(g, 0.07, 0.1, 4.9, mats.frame, s * 3.07, 1.69, 5.5);
    }

    addBox(g, 2.72, 0.14, 0.5, mats.hull, 0, 1.76, 3.1);
    addBox(g, 2.72, 0.14, 0.5, mats.hull, 0, 1.76, 7.95);
    addBox(g, 2.36, 0.04, 0.36, mats.panelSoft, 0, 1.675, 3.1);
    addBox(g, 2.36, 0.04, 0.36, mats.panelSoft, 0, 1.675, 7.95);

    addQuad(g, [
      [-1.35, 1.72, 3.3],
      [-0.68, 2.25, 3.3],
      [-0.68, 2.25, 7.7],
      [-1.35, 1.72, 7.7],
    ], mats.glass);
    addQuad(g, [
      [0.68, 2.25, 3.3],
      [1.35, 1.72, 3.3],
      [1.35, 1.72, 7.7],
      [0.68, 2.25, 7.7],
    ], mats.glass);
    addBox(g, 1.36, 0.022, 4.4, mats.glass, 0, 2.25, 5.5);
    addBox(g, 0.1, 0.055, 4.46, mats.hull, 0, 2.3, 5.5);
    addBox(g, 0.1, 0.08, 4.46, mats.hull, -1.37, 1.71, 5.5);
    addBox(g, 0.1, 0.08, 4.46, mats.hull, 1.37, 1.71, 5.5);
    addBox(g, 0.026, 0.024, 3.7, mats.neonDim, -0.57, 2.272, 5.5);
    addBox(g, 0.026, 0.024, 3.7, mats.neonDim, 0.57, 2.272, 5.5);

    for (let z = 3.3; z <= 7.71; z += 1.1) {
      addRail(g, [
        [-1.4, 1.7, z],
        [-0.7, 2.275, z],
        [0.7, 2.275, z],
        [1.4, 1.7, z],
      ], 0.052, mats.hullLight, 6);
      addBox(g, 0.06, 0.05, 0.06, mats.alloyDark, -0.7, 2.275, z);
      addBox(g, 0.06, 0.05, 0.06, mats.alloyDark, 0.7, 2.275, z);
    }

    addBox(g, 6.62, 0.12, 7.44, mats.hull, 0, 2.01, 11.95);
    const cols = [-2.16, 0, 2.16];
    for (let c = 0; c < cols.length; c++) {
      for (let r = 0; r < 5; r++) {
        addBox(g, 2.04, 0.04, 1.32, (c + r) % 2 ? mats.panel : mats.panelSoft, cols[c], 1.94, 8.95 + r * 1.5);
      }
    }
    for (let z = 8.32; z <= 15.55; z += 1.44) {
      addBox(g, 6.5, 0.1, 0.1, mats.frame, 0, 1.925, z);
    }
    addBox(g, 0.18, 0.15, 7.15, mats.hullDeep, 0, 1.83, 11.95);
    addBox(g, 0.05, 0.026, 6.9, mats.neonDim, 0, 1.744, 11.95);
    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.12, 0.1, 7.25, mats.alloyDark, s * 2.42, 1.89, 11.95);
      for (let z = 9.1; z <= 14.6; z += 1.8) {
        addBox(g, 0.11, 0.075, 0.46, mats.frame, s * 2.42, 1.825, z);
        addBox(g, 0.07, 0.025, 0.36, mats.whiteGlow, s * 2.42, 1.782, z);
      }
    }
    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.16, 0.09, 7.2, mats.hullLight, s * 2.86, 2.11, 11.95);
    }

    addBox(g, 4.84, 0.12, 3.98, mats.hull, 0, 1.78, 17.72);
    const airCols = [-1.72, -0.57, 0.57, 1.72];
    for (let c = 0; c < airCols.length; c++) {
      for (let r = 0; r < 3; r++) {
        addBox(g, 1.05, 0.035, 1.08, (c + r) % 2 ? mats.panel : mats.panelSoft, airCols[c], 1.7, 16.42 + r * 1.25);
      }
    }
    for (let z = 15.86; z <= 19.5; z += 1.05) {
      addBox(g, 4.6, 0.08, 0.09, mats.frame, 0, 1.7, z);
    }
    for (let z = 16.42; z <= 19.4; z += 1.5) {
      addBox(g, 0.9, 0.06, 0.2, mats.frame, 0, 1.685, z);
      addBox(g, 0.76, 0.026, 0.12, mats.whiteGlow, 0, 1.65, z);
    }
    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.04, 0.035, 3.5, mats.neonDim, s * 2.13, 1.655, 17.7);
    }
    return g;
  }

  function buildBulkhead(parent, mats, signTex, z, halfW, topY, doorW, doorH) {
    const g = new THREE.Group();
    g.name = "ShipD_bulkhead_" + z;
    parent.add(g);

    const F = -1.22;
    const T = F + doorH;
    const cy = (topY + F) / 2;
    const H = topY - F;
    const sideW = halfW - doorW / 2;

    for (let s = -1; s <= 1; s += 2) {
      const cx = s * (doorW / 2 + sideW / 2);
      addBox(g, sideW, H, 0.14, mats.panelSoft, cx, cy, z);
      addBox(g, sideW - 0.32, H - 0.38, 0.035, mats.panel, cx, cy, z - 0.085);
      addBox(g, sideW - 0.32, H - 0.38, 0.035, mats.panelSoft, cx, cy, z + 0.085);
      addBox(g, 0.035, H - 0.64, 0.045, mats.alloyDark, s * (doorW / 2 + sideW * 0.45), cy, z - 0.115);
      addBox(g, 0.2, 0.14, 0.22, mats.hullLight, s * (halfW - 0.1), cy, z);
      addBox(g, sideW * 0.52, 0.035, 0.045, mats.neonDim, s * (doorW / 2 + sideW * 0.62), topY - 0.28, z - 0.115);
    }

    addBox(g, doorW, topY - T, 0.14, mats.panelSoft, 0, (topY + T) / 2, z);
    addBox(g, doorW - 0.14, topY - T - 0.16, 0.035, mats.panel, 0, (topY + T) / 2, z - 0.085);
    addBox(g, doorW - 0.14, topY - T - 0.16, 0.035, mats.panelSoft, 0, (topY + T) / 2, z + 0.085);

    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.1, doorH + 0.08, 0.22, mats.hullLight, s * (doorW / 2 + 0.01), F + doorH / 2, z);
      addBox(g, 0.028, doorH - 0.2, 0.04, mats.neonMint, s * (doorW / 2 - 0.035), F + doorH / 2, z - 0.1);
      addBox(g, 0.028, doorH - 0.2, 0.04, mats.neonMint, s * (doorW / 2 - 0.035), F + doorH / 2, z + 0.1);
    }
    addBox(g, doorW + 0.26, 0.1, 0.22, mats.hullLight, 0, T + 0.04, z);
    addBox(g, doorW, 0.035, 0.04, mats.neonMint, 0, T - 0.055, z - 0.1);
    addBox(g, doorW, 0.035, 0.04, mats.neonMint, 0, T - 0.055, z + 0.1);
    addBox(g, doorW + 0.08, 0.045, 0.26, mats.alloyDark, 0, F + 0.02, z);
    addBox(g, halfW * 2, 0.1, 0.2, mats.hullDeep, 0, F + 0.07, z);
    addBox(g, halfW * 2 - 0.04, 0.08, 0.18, mats.frame, 0, topY - 0.07, z);
    addBox(g, doorW, 0.022, 0.3, mats.hazard, 0, F + 0.045, z);

    const signY = T + 0.26;
    addSign(g, signTex, 0.9, 0.225, 0, signY, z - 0.093, PI);
    addSign(g, signTex, 0.9, 0.225, 0, signY, z + 0.093, 0);

    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.065, 0.035, 0.025, mats.neonWarm, s * doorW * 0.3, T + 0.085, z - 0.115);
      addBox(g, 0.065, 0.035, 0.025, mats.neonWarm, s * doorW * 0.3, T + 0.085, z + 0.115);
      addBox(g, 0.09, 0.09, 0.03, mats.hullLight, s * (doorW / 2 + 0.42), signY, z - 0.112);
      addBox(g, 0.09, 0.09, 0.03, mats.hullLight, s * (doorW / 2 + 0.42), signY, z + 0.112);
    }
    return g;
  }

  function buildCockpit(parent, mats, tex) {
    const g = new THREE.Group();
    g.name = "ShipD_cockpit";
    parent.add(g);

    const shape = new THREE.Shape();
    shape.moveTo(-2.18, -1.22);
    shape.lineTo(-2.18, -0.64);
    shape.lineTo(-1.68, -0.56);
    shape.lineTo(-1.2, -0.5);
    shape.lineTo(-0.66, -0.38);
    shape.lineTo(-0.3, -0.3);
    shape.lineTo(0.3, -0.3);
    shape.lineTo(0.66, -0.38);
    shape.lineTo(1.2, -0.5);
    shape.lineTo(1.68, -0.56);
    shape.lineTo(2.18, -0.64);
    shape.lineTo(2.18, -1.22);
    shape.closePath();

    const dashGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.58,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.022,
      bevelSegments: 1,
      curveSegments: 2,
    });
    dashGeo.translate(0, 0, -1.95);
    g.add(new THREE.Mesh(dashGeo, mats.panelGloss));

    addBox(g, 1.36, 0.22, 0.16, mats.hullDeep, 0, -0.97, -1.34);
    addBox(g, 1.08, 0.03, 0.04, mats.neonDim, 0, -0.855, -1.425);
    addBox(g, 0.96, 0.05, 0.22, mats.hullDeep, 0, -0.335, -1.46, -0.06, 0, 0);

    const topRail = [
      [-2.15, -0.635, -1.355],
      [-1.67, -0.555, -1.34],
      [-1.19, -0.495, -1.335],
      [-0.65, -0.375, -1.335],
      [-0.28, -0.295, -1.338],
      [0.28, -0.295, -1.338],
      [0.65, -0.375, -1.335],
      [1.19, -0.495, -1.335],
      [1.67, -0.555, -1.34],
      [2.15, -0.635, -1.355],
    ];
    addRail(g, topRail, 0.026, mats.alloy, 6);
    addRail(g, topRail.map(function (p) {
      return [p[0] * 0.97, p[1] - 0.052, p[2] + 0.018];
    }), 0.009, mats.neonMint, 5);

    const radarMount = new THREE.Group();
    radarMount.name = "ShipD_radar_mount";
    radarMount.position.set(0, -0.3955, -1.28);
    radarMount.rotation.x = -0.36;
    g.add(radarMount);
    addBox(radarMount, 1.10, 0.80, 0.12, mats.frame, 0, 0, -0.06);
    addBox(radarMount, 1.06, 0.76, 0.025, mats.alloyDark, 0, 0, 0.002);
    addBox(radarMount, 1.02, 0.72, 0.02, mats.rubber, 0, 0, 0.024);
    addBox(radarMount, 0.56, 0.012, 0.014, mats.neonMint, 0, 0.375, 0.02);
    addBox(radarMount, 0.56, 0.012, 0.014, mats.neonWarm, 0, -0.375, 0.02);
    for (let s = -1; s <= 1; s += 2) {
      addBox(radarMount, 0.045, 0.64, 0.11, mats.hullLight, s * 0.565, 0, -0.005);
      for (let i = 0; i < 4; i++) {
        addBox(radarMount, 0.014, 0.035, 0.014, i % 2 ? mats.neonMint : mats.neonWarm, s * 0.565, -0.21 + i * 0.14, 0.052);
      }
      addCyl(radarMount, 0.013, 0.013, 0.02, 6, mats.alloy, s * 0.505, 0.36, 0.03, PI / 2, 0, 0);
      addCyl(radarMount, 0.013, 0.013, 0.02, 6, mats.alloy, s * 0.505, -0.36, 0.03, PI / 2, 0, 0);
    }
    g.userData.radarMount = radarMount;

    addScreen(g, tex.flight, 1.00, 0.39, mats.frame, -1.25, -0.53, -1.25, -0.36, 0.30, 0, mats.neonMint);
    addScreen(g, tex.ops, 1.00, 0.39, mats.frame, 1.25, -0.53, -1.25, -0.36, -0.30, 0, mats.neonWarm);

    for (let s = -1; s <= 1; s += 2) {
      for (let i = 0; i < 5; i++) {
        const led = i % 3 === 0 ? mats.neonMint : (i % 3 === 1 ? mats.neonDim : mats.neonWarm);
        addBox(g, 0.022, 0.014, 0.012, led, s * (0.72 + i * 0.075), -0.84, -1.335);
      }
    }
    for (let i = 0; i < 6; i++) {
      addBox(g, 0.04, 0.016, 0.018, i % 2 ? mats.neonDim : mats.neonMint, -0.2 + i * 0.08, -0.935, -1.265);
    }

    for (let s = -1; s <= 1; s += 2) {
      const c = new THREE.Group();
      c.name = s < 0 ? "ShipD_console_L" : "ShipD_console_R";
      c.position.set(s * 1.62, -0.94, -1.27);
      c.rotation.y = -s * 0.6;
      g.add(c);
      addBox(c, 0.64, 0.16, 0.66, mats.hullDeep, 0, 0, 0);
      addBox(c, 0.56, 0.05, 0.56, mats.panelSoft, 0, 0.095, 0);
      addBox(c, 0.48, 0.018, 0.08, mats.alloyDark, 0, 0.128, 0.17);
      for (let i = 0; i < 4; i++) {
        addBox(c, 0.055, 0.024, 0.05, i % 2 ? mats.neonMint : mats.neonDim, -0.15 + i * 0.1, 0.135, 0.01);
      }
      addBox(c, 0.32, 0.018, 0.026, mats.neonDim, 0, 0.132, -0.16);
      addCyl(c, 0.028, 0.035, 0.13, 6, mats.hullLight, s * 0.16, 0.17, -0.1, 0, 0, s * -0.25);
      addSphere(c, 0.042, 8, 6, mats.alloy, s * 0.16, 0.24, -0.115);
      addBox(c, 0.5, 0.06, 0.14, mats.hullLight, 0, -0.035, -0.28, 0.1, 0, 0);
    }

    const light = new THREE.PointLight(0xa6ffd4, 1.1, 5.4, 2);
    light.position.set(0, 0.55, 0.15);
    g.add(light);
    g.userData.light = light;
    return g;
  }

  function buildCockpitWalls(parent, mats) {
    const result = {};
    for (let side = -1; side <= 1; side += 2) {
      const g = new THREE.Group();
      g.name = side < 0 ? "ShipD_wall_L" : "ShipD_wall_R";
      parent.add(g);

      const bounds = [-2.16, -1.08, 0, 1.08, 2.12, 2.78];
      for (let i = 0; i < bounds.length - 1; i++) {
        const zc = (bounds[i] + bounds[i + 1]) / 2;
        const len = bounds[i + 1] - bounds[i] - 0.06;
        addMesh(g, new THREE.PlaneGeometry(len, 2.40), mats.canopy, side * 2.22, 0.32, zc, 0, side * PI / 2, 0);
        addBox(g, 0.14, 0.36, len + 0.02, mats.hullDeep, side * 2.26, -1.04, zc);
        addBox(g, 0.10, 0.055, len, mats.alloyDark, side * 2.22, -0.865, zc);
      }
      for (let i = 0; i < bounds.length; i++) {
        const z = bounds[i];
        addBox(g, 0.10, 2.76, 0.10, mats.hullLight, side * 2.19, 0.16, z);
        addBox(g, 0.045, 2.42, 0.04, mats.frame, side * 2.115, 0.32, z);
        if (i > 0 && i < bounds.length - 1) {
          addBox(g, 0.024, 0.72, 0.028, mats.neonDim, side * 2.07, 0.72, z);
        }
      }
      addBox(g, 0.18, 0.16, 4.96, mats.hullDeep, side * 2.21, 1.6, 0.31);
      addBox(g, 0.055, 0.032, 4.82, mats.neonDim, side * 2.12, 1.512, 0.31);
      addBox(g, 0.22, 0.11, 4.96, mats.hullDeep, side * 2.24, -1.18, 0.31);
      addBox(g, 0.06, 0.04, 4.8, mats.alloyDark, side * 2.13, -1.10, 0.31);

      result[side < 0 ? "left" : "right"] = g;
    }
    return result;
  }

  function buildChair(parent, mats) {
    const g = new THREE.Group();
    g.name = "ShipD_chair";
    g.position.set(0, -0.72, 0.82);
    parent.add(g);

    addCyl(g, 0.42, 0.52, 0.1, 8, mats.hullDeep, 0, -0.48, 0);
    addCyl(g, 0.12, 0.16, 0.44, 8, mats.alloyDark, 0, -0.26, 0);
    addTorus(g, 0.26, 0.022, 6, 8, mats.neonDim, 0, -0.41, 0, PI / 2, 0, 0);

    addBox(g, 0.88, 0.14, 0.78, mats.hullDeep, 0, 0, 0.02);
    addBox(g, 0.8, 0.11, 0.7, mats.cushion, 0, 0.12, 0);
    addBox(g, 0.36, 0.05, 0.6, mats.cushionLight, 0, 0.18, -0.02);
    addBox(g, 0.92, 0.055, 0.12, mats.alloyDark, 0, 0.04, -0.385);
    addBox(g, 0.1, 0.24, 0.66, mats.hullLight, -0.45, 0.15, 0);
    addBox(g, 0.1, 0.24, 0.66, mats.hullLight, 0.45, 0.15, 0);

    addBox(g, 0.86, 0.95, 0.16, mats.hullDeep, 0, 0.55, 0.36, -0.14, 0, 0);
    addBox(g, 0.72, 0.8, 0.08, mats.cushion, 0, 0.55, 0.285, -0.14, 0, 0);
    addBox(g, 0.1, 0.66, 0.045, mats.cushionLight, -0.21, 0.55, 0.245, -0.14, 0, 0);
    addBox(g, 0.1, 0.66, 0.045, mats.cushionLight, 0.21, 0.55, 0.245, -0.14, 0, 0);
    addBox(g, 0.48, 0.26, 0.17, mats.hullDeep, 0, 1.12, 0.45, -0.1, 0, 0);
    addBox(g, 0.36, 0.16, 0.08, mats.cushionLight, 0, 1.12, 0.36, -0.1, 0, 0);
    addBox(g, 0.28, 0.035, 0.022, mats.neonMint, 0, 1.13, 0.318, -0.1, 0, 0);

    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.12, 0.08, 0.62, mats.hullLight, s * 0.52, 0.34, 0.02);
      addBar(g, [s * 0.46, 0.18, 0.18], [s * 0.52, 0.29, 0.12], 0.035, mats.alloyDark, 6);
      addBox(g, 0.1, 0.035, 0.18, mats.neonDim, s * 0.52, 0.39, -0.18);
      addBar(g, [s * 0.2, 0.86, 0.31], [s * 0.3, 0.36, 0.1], 0.022, mats.rubber, 5);
      addBox(g, 0.06, 0.5, 0.03, mats.rubber, s * 0.2, 0.6, 0.29, -0.14, 0, -s * 0.08);
    }
    return g;
  }

  function buildCanopy(parent, mats) {
    const g = new THREE.Group();
    g.name = "ShipD_canopy";
    parent.add(g);

    const glass = new THREE.Mesh(new THREE.IcosahedronGeometry(3.9, 2), mats.canopy);
    glass.position.set(0, 0.3, 0.4);
    glass.scale.set(1.04, 0.62, 0.96);
    glass.renderOrder = 6;
    g.add(glass);

    for (let s = -1; s <= 1; s += 2) {
      const pillar = [
        [s * 2.14, -0.58, -1.22],
        [s * 1.92, 0.18, -1.95],
        [s * 1.55, 0.95, -2.42],
        [s * 1.1, 1.36, -2.62],
      ];
      addRail(g, pillar, 0.066, mats.hullDeep, 6);
      addRail(g, pillar.map(function (p) {
        return [p[0] * 0.955, p[1] + 0.01, p[2] + 0.045];
      }), 0.012, mats.neonMint, 5);

      const sideRail = [
        [s * 2.14, -0.58, -1.22],
        [s * 2.38, 0.12, -0.45],
        [s * 2.56, 0.86, 0.55],
        [s * 2.62, 1.42, 1.62],
        [s * 2.3, 1.54, 2.78],
      ];
      addRail(g, sideRail, 0.046, mats.hullDeep, 6);
    }

    const brow = [
      [-1.1, 1.36, -2.62],
      [-0.58, 1.49, -2.72],
      [0, 1.53, -2.75],
      [0.58, 1.49, -2.72],
      [1.1, 1.36, -2.62],
    ];
    addRail(g, brow, 0.062, mats.hullDeep, 6);
    addRail(g, brow.map(function (p) {
      return [p[0] * 0.97, p[1] - 0.045, p[2] + 0.04];
    }), 0.012, mats.neonMint, 5);

    const spine = [
      [0, 1.5, -2.92],
      [0, 2.22, -1.95],
      [0, 2.62, -0.8],
      [0, 2.75, 0.4],
      [0, 2.62, 1.55],
      [0, 2.22, 2.72],
      [0, 1.94, 3.15],
    ];
    addRail(g, spine, 0.07, mats.hullLight, 6);
    addRail(g, spine.map(function (p) {
      return [0, p[1] + 0.062, p[2]];
    }), 0.014, mats.neonDim, 5);

    return g;
  }

  function buildReticle(parent) {
    const g = new THREE.Group();
    g.name = "ShipD_reticle";
    parent.add(g);
    const tex = makeTexture(256, 256, function (ctx, w, h) {
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      ctx.strokeStyle = UI.mint;
      ctx.fillStyle = UI.mint;
      ctx.shadowColor = UI.mint;
      ctx.shadowBlur = 10;
      ctx.lineCap = "round";
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.38;
      ctx.setLineDash([6, 8]);
      ctx.beginPath(); ctx.arc(cx, cy, 96, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx, 14); ctx.lineTo(cx, 78);
      ctx.moveTo(cx, 178); ctx.lineTo(cx, 242);
      ctx.moveTo(14, cy); ctx.lineTo(78, cy);
      ctx.moveTo(178, cy); ctx.lineTo(242, cy);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 44, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.moveTo(cx - 62, cy - 62); ctx.lineTo(cx - 44, cy - 44);
      ctx.moveTo(cx + 62, cy - 62); ctx.lineTo(cx + 44, cy - 44);
      ctx.moveTo(cx - 62, cy + 62); ctx.lineTo(cx - 44, cy + 44);
      ctx.moveTo(cx + 62, cy + 62); ctx.lineTo(cx + 44, cy + 44);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    });
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.52), mat);
    mesh.name = "ShipD_reticle_mesh";
    mesh.position.set(0, 0.2418, -3.05);
    mesh.renderOrder = 12;
    g.add(mesh);
    g.userData.mesh = mesh;
    return g;
  }

  function buildHabitat(parent, mats, tex) {
    const g = new THREE.Group();
    g.name = "ShipD_habitat";
    parent.add(g);

    const F = -1.22;
    const TOP = 1.72;
    const H = TOP - F;
    const CY = (TOP + F) / 2;
    const HALF = 2.5;
    const AL = 3.15;
    const ZA = 3.6;
    const ZB = 7.4;

    function addWall(side, xi, zc, len, y0, y1, innerMat) {
      const h = y1 - y0;
      const yc = (y0 + y1) / 2;
      addBox(g, 0.16, h, len, mats.hull, side * (xi + 0.08), yc, zc);
      if (innerMat) {
        addBox(g, 0.05, h - 0.08, len - 0.09, innerMat, side * (xi - 0.025), yc, zc);
      }
    }

    for (let s = -1; s <= 1; s += 2) {
      addWall(s, HALF, 3.26, 0.66, F, TOP, mats.panelSoft);
      addWall(s, HALF, 7.76, 0.7, F, TOP, mats.panelSoft);
      addBox(g, 0.036, 0.58, 0.036, mats.neonDim, s * (HALF - 0.07), 0.34, 3.26);
      addBox(g, 0.036, 0.58, 0.036, mats.neonDim, s * (HALF - 0.07), 0.34, 7.76);

      for (let k = 0; k < 2; k++) {
        const z = k === 0 ? ZA : ZB;
        addBox(g, 0.65, H, 0.13, mats.hull, s * 2.825, CY, z);
        addBox(g, 0.56, H - 0.2, 0.04, mats.panelSoft, s * 2.825, CY, z - 0.08);
        addBox(g, 0.56, H - 0.2, 0.04, mats.panel, s * 2.825, CY, z + 0.08);
        addBox(g, 0.08, H + 0.05, 0.17, mats.hullLight, s * 3.14, CY, z);
        addBox(g, 0.08, H + 0.05, 0.17, mats.hullLight, s * 2.55, CY, z);
        addBox(g, 0.04, 0.78, 0.035, mats.neonDim, s * 2.64, 0.15, z - 0.11);
        addBox(g, 0.04, 0.78, 0.035, mats.neonDim, s * 2.64, 0.15, z + 0.11);
      }
    }

    const lb = [3.6, 4.55, 5.5, 6.45, 7.4];
    for (let i = 0; i < 4; i++) {
      const zc = (lb[i] + lb[i + 1]) / 2;
      const len = lb[i + 1] - lb[i] - 0.02;
      if (i === 1 || i === 2) {
        addWall(-1, AL, zc, len, F, 1.02, mats.panelSoft);
        addWall(-1, AL, zc, len, 1.44, TOP, mats.panelSoft);
      } else {
        addWall(-1, AL, zc, len, F, TOP, i % 2 ? mats.panel : mats.panelSoft);
      }
    }
    addBox(g, 0.03, 0.42, 1.86, mats.glass, -3.14, 1.23, 5.5);
    addBox(g, 0.11, 0.055, 1.94, mats.alloyDark, -3.125, 1.02, 5.5);
    addBox(g, 0.11, 0.055, 1.94, mats.alloyDark, -3.125, 1.44, 5.5);
    addBox(g, 0.09, 0.46, 0.07, mats.hullLight, -3.12, 1.23, 5.5);

    const rb = [3.6, 4.35, 5.45, 6.55, 7.4];
    for (let i = 0; i < 4; i++) {
      const zc = (rb[i] + rb[i + 1]) / 2;
      const len = rb[i + 1] - rb[i] - 0.02;
      if (i === 1 || i === 2) {
        addWall(1, AL, zc, len, F, 0.68, mats.panelSoft);
        addWall(1, AL, zc, len, 1.42, TOP, mats.panelSoft);
      } else {
        addWall(1, AL, zc, len, F, TOP, i % 2 ? mats.panel : mats.panelSoft);
      }
    }
    addBox(g, 0.03, 0.7, 2.16, mats.glass, 3.14, 1.05, 5.45);
    addBox(g, 0.11, 0.055, 2.24, mats.alloyDark, 3.125, 0.69, 5.45);
    addBox(g, 0.11, 0.055, 2.24, mats.alloyDark, 3.125, 1.43, 5.45);
    addBox(g, 0.09, 0.76, 0.07, mats.hullLight, 3.12, 1.05, 5.45);

    for (let i = 0; i < lb.length; i++) {
      const zb = lb[i];
      addBox(g, 0.08, H + 0.06, 0.12, mats.hullLight, -3.3, CY, zb);
      addBox(g, 0.07, H - 0.1, 0.07, mats.hullLight, -3.115, CY, zb);
    }
    for (let i = 0; i < rb.length; i++) {
      const zb = rb[i];
      addBox(g, 0.08, H + 0.06, 0.12, mats.hullLight, 3.3, CY, zb);
      addBox(g, 0.07, H - 0.1, 0.07, mats.hullLight, 3.115, CY, zb);
    }
    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.06, 0.1, 3.72, mats.hullLight, s * 3.32, 0.58, 5.5);
      addBox(g, 0.026, 0.04, 3.52, mats.neonDim, s * 3.355, 0.77, 5.5);
    }

    const bx = -2.64;
    addBox(g, 0.86, 2.2, 0.07, mats.hullDeep, bx, -0.12, 4.185);
    addBox(g, 0.86, 2.2, 0.07, mats.hullDeep, bx, -0.12, 6.515);
    addBox(g, 0.78, 1.92, 0.04, mats.panelSoft, bx, -0.18, 4.225);
    addBox(g, 0.78, 1.92, 0.04, mats.panelGloss, bx, -0.18, 6.475);
    addBox(g, 0.045, 0.86, 0.035, mats.neonDim, bx + 0.34, -0.16, 4.155);
    addBox(g, 0.045, 0.86, 0.035, mats.neonDim, bx + 0.34, -0.16, 6.545);

    addBox(g, 0.88, 0.15, 2.26, mats.hullDeep, bx, -0.74, 5.35);
    addBox(g, 0.78, 0.12, 2.08, mats.cushion, bx, -0.595, 5.35);
    addBox(g, 0.6, 0.08, 0.36, mats.cushionLight, bx, -0.495, 4.48);
    addBox(g, 0.76, 0.045, 0.95, mats.cushionLight, bx, -0.515, 5.82);
    addBox(g, 0.88, 0.13, 2.26, mats.hullDeep, bx, 0.44, 5.35);
    addBox(g, 0.78, 0.1, 2.08, mats.cushion, bx, 0.56, 5.35);
    addBox(g, 0.6, 0.07, 0.36, mats.cushionLight, bx, 0.635, 4.48);
    addBox(g, 0.76, 0.04, 0.95, mats.cushionLight, bx, 0.625, 5.82);
    addBox(g, 0.035, 0.05, 2.2, mats.alloy, bx + 0.42, -0.68, 5.35);
    addBox(g, 0.035, 0.05, 2.2, mats.alloy, bx + 0.42, 0.46, 5.35);
    addBox(g, 0.36, 0.028, 0.06, mats.whiteGlow, bx, 0.352, 4.55);
    addBox(g, 0.36, 0.028, 0.06, mats.whiteGlow, bx, 0.352, 6.1);

    addBar(g, [-2.2, 0.8, 4.42], [-2.2, 0.8, 6.16], 0.034, mats.hullLight, 6);
    addBar(g, [-2.2, 0.62, 4.42], [-2.2, 0.8, 4.42], 0.03, mats.hullLight, 6);
    addBar(g, [-2.2, 0.62, 6.16], [-2.2, 0.8, 6.16], 0.03, mats.hullLight, 6);
    addBar(g, [-2.2, 0.8, 5.3], [-2.2, 0.64, 5.3], 0.03, mats.hullLight, 6);

    addBar(g, [-2.17, -0.88, 6.1], [-2.17, 0.78, 6.1], 0.03, mats.alloy, 6);
    addBar(g, [-2.17, -0.88, 6.34], [-2.17, 0.78, 6.34], 0.03, mats.alloy, 6);
    for (let y = -0.62; y <= 0.55; y += 0.27) {
      addBar(g, [-2.17, y, 6.1], [-2.17, y, 6.34], 0.024, mats.alloy, 6);
    }

    addBox(g, 0.04, 0.3, 1.7, mats.panelSoft, -2.185, -0.99, 5.35);
    addBox(g, 0.035, 0.035, 0.36, mats.alloyDark, -2.15, -0.96, 4.95);
    addBox(g, 0.035, 0.035, 0.36, mats.alloyDark, -2.15, -0.96, 5.75);

    const topY = -0.42;
    addFlatPoly(g, [
      [-0.5, -0.68],
      [0.34, -0.68],
      [0.5, -0.52],
      [0.5, 0.46],
      [0.3, 0.68],
      [-0.5, 0.68],
    ], 0.07, mats.hullLight, 2.22, topY, 5.3, 0, 0.012);
    addBox(g, 0.78, 0.012, 0.04, mats.alloy, 2.2, topY + 0.022, 5.3);
    addBox(g, 0.05, 0.014, 0.9, mats.alloy, 2.24, topY + 0.023, 5.3);
    addCyl(g, 0.09, 0.13, 0.72, 6, mats.alloyDark, 2.56, -0.84, 5.3);
    addBox(g, 0.35, 0.06, 0.85, mats.hullDeep, 2.45, -0.49, 5.3);
    addBox(g, 0.3, 0.24, 0.065, mats.hullDeep, 2.92, -0.98, 4.55);
    addBox(g, 0.3, 0.24, 0.065, mats.hullDeep, 2.92, -0.98, 6.05);

    addBox(g, 0.42, 0.14, 1.9, mats.hullLight, 2.92, -0.68, 5.3);
    addBox(g, 0.36, 0.1, 0.86, mats.cushion, 2.89, -0.57, 4.855);
    addBox(g, 0.36, 0.1, 0.86, mats.cushion, 2.89, -0.57, 5.745);
    addBox(g, 0.1, 0.72, 1.9, mats.hullDeep, 3.06, -0.23, 5.3);
    addBox(g, 0.075, 0.52, 0.84, mats.cushionLight, 3.01, -0.2, 4.85);
    addBox(g, 0.075, 0.52, 0.84, mats.cushionLight, 3.01, -0.2, 5.75);
    addBox(g, 0.035, 0.035, 1.6, mats.neonDim, 2.94, -0.485, 5.3);

    addCyl(g, 0.05, 0.04, 0.11, 8, mats.alloy, 2.0, -0.353, 5.12);
    addBox(g, 0.28, 0.018, 0.18, mats.panelGloss, 2.36, topY + 0.027, 5.56, 0, 0.15, 0);
    addBox(g, 0.2, 0.008, 0.1, mats.neonDim, 2.36, topY + 0.038, 5.56, 0, 0.15, 0);

    addBox(g, 0.38, 1.72, 0.86, mats.hullDeep, 2.91, -0.34, 6.88);
    addBox(g, 0.05, 1.78, 0.05, mats.alloyDark, 2.7, -0.32, 6.46);
    addBox(g, 0.05, 1.78, 0.05, mats.alloyDark, 2.7, -0.32, 7.3);
    addBox(g, 0.05, 0.05, 0.9, mats.alloyDark, 2.7, 0.56, 6.88);
    const leafGeo = new THREE.IcosahedronGeometry(0.105, 0);
    const shelfY = [-0.88, -0.32, 0.24];
    for (let i = 0; i < 3; i++) {
      addBox(g, 0.34, 0.08, 0.76, mats.panelGloss, 2.89, shelfY[i], 6.88);
      addBox(g, 0.03, 0.03, 0.66, mats.neonDim, 2.71, shelfY[i] + 0.06, 6.88);
      for (let j = 0; j < 3; j++) {
        const leaf = new THREE.Mesh(leafGeo, mats.plant);
        leaf.position.set(2.86, shelfY[i] + 0.13 + (j % 2) * 0.035, 6.62 + j * 0.26);
        leaf.scale.set(1, 0.85 + (j % 2) * 0.25, 1);
        g.add(leaf);
      }
    }

    addScreen(g, tex.habitat, 0.54, 0.27, mats.frame, 2.82, 0.82, 7.28, -0.04, PI, 0, mats.neonMint);
    addBox(g, 0.03, 0.14, 0.03, mats.alloyDark, 2.82, 0.62, 7.33);

    const light = new THREE.PointLight(0xc8ffe0, 1.8, 5.8, 2);
    light.position.set(0, 1.35, 5.5);
    g.add(light);
    g.userData.light = light;
    return g;
  }

  function buildCargo(parent, mats, tex) {
    const g = new THREE.Group();
    g.name = "ShipD_cargo";
    parent.add(g);

    const F = -1.22;
    const TOP = 1.95;
    const CY = (TOP + F) / 2;
    const H = TOP - F;
    const HALF = 3.2;

    function addCrate(x, z, ry, w, h, d, yBase, bodyMat, accent, labelTex) {
      const sub = new THREE.Group();
      sub.position.set(x, F + yBase, z);
      sub.rotation.y = ry;
      g.add(sub);

      addBox(sub, w + 0.06, 0.08, d + 0.06, mats.alloyDark, 0, 0.06, 0);
      addBox(sub, w, h, d, bodyMat, 0, 0.1 + h / 2, 0);
      addBox(sub, w * 0.94, 0.06, d * 0.94, mats.hull, 0, 0.13 + h, 0);
      addBox(sub, w + 0.025, 0.055, d + 0.025, mats.alloyDark, 0, 0.1 + h * 0.3, 0);
      addBox(sub, w + 0.025, 0.055, d + 0.025, mats.alloyDark, 0, 0.1 + h * 0.74, 0);
      const bx = w / 2 - 0.055;
      const bz = d / 2 - 0.055;
      for (let ix = -1; ix <= 1; ix += 2) {
        for (let iz = -1; iz <= 1; iz += 2) {
          addBox(sub, 0.1, h + 0.02, 0.1, mats.hullLight, ix * bx, 0.1 + h / 2, iz * bz);
        }
      }
      addBox(sub, 0.24, 0.036, 0.03, accent, -w * 0.27, 0.1 + h - 0.075, d / 2 + 0.012);
      addBox(sub, 0.24, 0.036, 0.03, accent, w * 0.27, 0.1 + h - 0.075, d / 2 + 0.012);

      const lw = Math.max(0.46, Math.min(0.86, w * 0.5));
      addScreen(sub, labelTex, lw, lw / 2.667, mats.alloyDark, 0, 0.1 + h * 0.53, d / 2 + 0.016, 0, 0, 0, accent);
      return sub;
    }

    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.2, H, 7.5, mats.hull, s * 3.3, CY, 11.95);
      addBox(g, 0.05, 0.92, 7.35, mats.panelSoft, s * 3.175, -0.76, 11.95);
      addBox(g, 0.04, 2.02, 7.35, mats.panel, s * 3.17, 0.71, 11.95);
      addBox(g, 0.09, 0.24, 7.42, mats.hullDeep, s * 3.185, 1.82, 11.95);
      addBox(g, 0.05, 0.055, 7.3, mats.hullLight, s * 3.14, -0.3, 11.95);
      addBox(g, 0.05, 0.06, 7.3, mats.alloyDark, s * 3.14, 0.86, 11.95);
      addCyl(g, 0.034, 0.034, 7.0, 6, mats.alloyDark, s * 3.085, 1.52, 11.95, PI / 2, 0, 0);
    }

    const ribZ = [8.42, 9.86, 11.95, 14.04, 15.48];
    for (let s = -1; s <= 1; s += 2) {
      for (let i = 0; i < ribZ.length; i++) {
        addBox(g, 0.1, H - 0.18, 0.13, mats.hullLight, s * 3.11, CY, ribZ[i]);
        addBox(g, 0.035, H - 0.32, 0.06, mats.alloyDark, s * 3.045, CY, ribZ[i]);
        addBox(g, 0.07, 0.1, 0.18, mats.hullLight, s * 3.1, 1.52, ribZ[i]);
      }
    }

    addCrate(-2.16, 9.35, PI / 2, 1.95, 1.55, 1.72, 0, mats.hullDeep, mats.neonMint, tex.crateLabels["D-01"]);
    addCrate(-1.9, 11.35, PI / 2, 1.85, 1.04, 1.62, 0, mats.hull, mats.neonWarm, tex.crateLabels["D-02"]);
    addCrate(-1.9, 11.35, PI / 2, 1.15, 0.62, 1.02, 1.14, mats.panelGloss, mats.neonWarm, tex.crateLabels["D-03"]);
    addCrate(-2.16, 13.55, PI / 2, 1.95, 1.28, 1.72, 0, mats.panelSoft, mats.neonMint, tex.crateLabels["D-04"]);

    addCrate(2.44, 9.78, -PI / 2, 1.55, 1.21, 1.24, 0, mats.hull, mats.neonMint, tex.crateLabels["D-05"]);
    addCrate(2.42, 11.5, -PI / 2, 1.62, 1.38, 1.28, 0, mats.hullDeep, mats.neonWarm, tex.crateLabels["D-06"]);
    addCrate(2.44, 13.04, -PI / 2, 1.36, 0.88, 1.2, 0, mats.panelGloss, mats.neonMint, tex.crateLabels["D-07"]);
    addCrate(2.44, 13.04, -PI / 2, 1.0, 0.56, 0.95, 0.98, mats.hull, mats.neonWarm, tex.crateLabels["D-08"]);

    function addBarrel(x, z, mat) {
      const h = 0.72;
      const y = F + h / 2;
      addCyl(g, 0.2, 0.22, h, 10, mat, x, y, z);
      addTorus(g, 0.2, 0.028, 6, 12, mats.alloyDark, x, F + h * 0.34, z, PI / 2, 0, 0);
      addTorus(g, 0.2, 0.028, 6, 12, mats.alloyDark, x, F + h * 0.7, z, PI / 2, 0, 0);
      addCyl(g, 0.17, 0.17, 0.03, 12, mats.alloyDark, x, F + h + 0.012, z);
      addCyl(g, 0.055, 0.055, 0.035, 8, mats.alloy, x, F + h + 0.04, z);
    }
    addBarrel(2.6, 14.32, mats.hull);
    addBarrel(2.22, 14.62, mats.panelGloss);

    for (let i = 0; i < 3; i++) {
      const zz = [9.05, 12.95, 14.8][i];
      addBox(g, 6.15, 0.16, 0.16, mats.hullLight, 0, 1.8, zz);
      addBox(g, 2.2, 0.04, 0.11, mats.whiteGlow, 0.25, 1.705, zz);
      addBox(g, 0.12, 0.1, 0.19, mats.alloyDark, 0.25, 1.74, zz);
    }
    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.11, 0.14, 7.1, mats.alloyDark, s * 1.62, 1.63, 11.95);
      addBox(g, 0.045, 0.035, 6.95, mats.alloy, s * 1.57, 1.705, 11.95);
      for (let i = 0; i < 3; i++) {
        addBox(g, 0.08, 0.15, 0.1, mats.hullLight, s * 1.62, 1.74, [9.05, 12.95, 14.8][i]);
      }
    }

    addBox(g, 3.5, 0.15, 0.13, mats.alloyDark, 0, 1.55, 11.45);
    addBox(g, 0.1, 0.2, 0.17, mats.hullLight, -1.74, 1.55, 11.45);
    addBox(g, 0.1, 0.2, 0.17, mats.hullLight, 1.74, 1.55, 11.45);
    addBox(g, 0.08, 0.05, 0.18, mats.neonWarm, -1.74, 1.47, 11.45);
    addBox(g, 0.08, 0.05, 0.18, mats.neonWarm, 1.74, 1.47, 11.45);
    addBox(g, 0.46, 0.2, 0.36, mats.hullLight, -1.55, 1.44, 11.45);
    addBox(g, 0.5, 0.035, 0.4, mats.alloyDark, -1.55, 1.555, 11.45);
    addBox(g, 0.06, 0.035, 0.03, mats.neonWarm, -1.55, 1.34, 11.26);
    addCyl(g, 0.022, 0.022, 0.56, 6, mats.alloyDark, -1.55, 1.05, 11.45);
    addTorus(g, 0.13, 0.03, 6, 12, mats.alloy, -1.55, 0.69, 11.45, 0, 0, 0);

    for (let z = 8.65; z < 15.3; z += 0.85) {
      addBox(g, 0.05, 0.008, 0.44, mats.neonDim, 0.36, F + 0.009, z);
    }

    addScreen(g, tex.cargo, 0.86, 0.4, mats.frame, 3.132, 0.95, 10.9, 0, -PI / 2, 0, mats.neonWarm);
    addBox(g, 0.05, 0.28, 0.3, mats.alloyDark, 3.1, 0.62, 10.9);
    addBox(g, 0.09, 0.08, 0.6, mats.hullDeep, 3.12, 1.22, 10.9);
    addBox(g, 0.04, 0.35, 0.5, mats.panelGloss, -3.14, 1.05, 14.0);
    addBox(g, 0.025, 0.045, 0.36, mats.neonDim, -3.11, 1.16, 14.0);
    addBox(g, 0.035, 0.06, 0.3, mats.neonWarm, -3.11, 1.02, 14.0);

    for (let s = -1; s <= 1; s += 2) {
      const cx = s * 2.78;
      addBox(g, 0.82, H, 0.68, mats.hullDeep, cx, CY, 15.37);
      addBox(g, 0.74, 1.25, 0.035, mats.panelGloss, cx, -0.52, 15.015);
      addBox(g, 0.74, 0.95, 0.035, mats.panelSoft, cx, 0.63, 15.015);
      addBox(g, 0.022, 2.86, 0.045, mats.alloyDark, cx, CY, 15.0);
      addBox(g, 0.76, 0.045, 0.045, mats.alloyDark, cx, 0.13, 15.0);
      addBox(g, 0.76, 0.05, 0.045, mats.hullLight, cx, 1.5, 15.0);
      addBox(g, 0.5, 0.05, 0.045, mats.neonDim, cx, 1.36, 15.0);
      addBox(g, 0.032, 0.26, 0.05, mats.alloy, cx - 0.065, -0.3, 14.985);
      addBox(g, 0.032, 0.26, 0.05, mats.alloy, cx + 0.065, -0.3, 14.985);
      addBox(g, 0.032, 0.22, 0.05, mats.alloy, cx - 0.065, 0.55, 14.985);
      addBox(g, 0.032, 0.22, 0.05, mats.alloy, cx + 0.065, 0.55, 14.985);
      for (let i = 0; i < 3; i++) {
        addBox(g, 0.54, 0.022, 0.03, mats.alloyDark, cx, 1.1 + i * 0.05, 14.992);
      }
    }

    const l1 = new THREE.PointLight(0xd9ecff, 1.15, 7, 2);
    l1.position.set(0.15, 1.48, 9.8);
    g.add(l1);
    const l2 = new THREE.PointLight(0xffe1bd, 1.05, 7, 2);
    l2.position.set(0.15, 1.48, 14.1);
    g.add(l2);
    g.userData.lights = { main: l1, second: l2 };

    return g;
  }

  function buildAirlock(parent, mats, tex) {
    const g = new THREE.Group();
    g.name = "ShipD_airlock";
    parent.add(g);

    const F = -1.22;
    const TOP = 1.72;
    const CY = (TOP + F) / 2;
    const H = TOP - F;

    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.2, H, 4.0, mats.hull, s * 2.45, CY, 17.65);
      addBox(g, 0.05, 1.02, 3.85, mats.panelSoft, s * 2.325, -0.71, 17.65);
      addBox(g, 0.04, 1.7, 3.85, mats.panel, s * 2.32, 0.63, 17.65);
      addBox(g, 0.09, 0.2, 3.92, mats.hullDeep, s * 2.335, 1.6, 17.65);
      addBox(g, 0.05, 0.055, 3.8, mats.hullLight, s * 2.3, -0.2, 17.65);
      addBox(g, 0.04, 0.04, 3.8, mats.alloyDark, s * 2.3, 1.48, 17.65);
      for (let i = 0; i < 4; i++) {
        const z = [15.9, 17.25, 18.55, 19.4][i];
        addBox(g, 0.1, H - 0.12, 0.12, mats.hullLight, s * 2.31, CY, z);
        addBox(g, 0.035, H - 0.3, 0.06, mats.alloyDark, s * 2.25, CY, z);
      }
      addBox(g, 0.03, 0.55, 0.03, mats.neonDim, s * 2.295, 0.42, 16.05);
      addCyl(g, 0.06, 0.06, 3.5, 6, mats.alloyDark, s * 1.9, 1.52, 17.6, PI / 2, 0, 0);
      for (let i = 0; i < 3; i++) {
        addBox(g, 0.08, 0.12, 0.1, mats.hullLight, s * 1.9, 1.46, [16.2, 17.6, 19.0][i]);
      }
    }

    for (let i = 0; i < 4; i++) {
      addBox(g, 4.5, 0.08, 0.1, mats.hullLight, 0, 1.68, [16.0, 17.1, 18.2, 19.3][i]);
    }
    for (let i = 0; i < 3; i++) {
      addBox(g, 0.06, 0.05, 0.65, mats.whiteGlow, 0.22, 1.64, [16.55, 17.65, 18.75][i]);
    }

    addBox(g, 0.46, 0.1, 1.86, mats.alloyDark, -2.14, F + 0.05, 17.1);
    addBox(g, 0.42, 2.28, 1.82, mats.hullDeep, -2.14, 0.02, 17.1);
    addBox(g, 0.46, 0.08, 1.86, mats.hullLight, -2.14, 1.2, 17.1);
    addBox(g, 0.035, 2.04, 0.86, mats.panelGloss, -1.915, -0.03, 16.63);
    addBox(g, 0.035, 2.04, 0.86, mats.panelGloss, -1.915, -0.03, 17.57);
    addBox(g, 0.035, 2.16, 0.035, mats.alloyDark, -1.9, 0.02, 17.1);
    addBox(g, 0.04, 0.32, 0.04, mats.alloy, -1.88, -0.2, 17.02);
    addBox(g, 0.04, 0.32, 0.04, mats.alloy, -1.88, -0.2, 17.18);
    addBox(g, 0.02, 0.05, 0.42, mats.neonDim, -1.89, 0.92, 16.63);
    addBox(g, 0.02, 0.05, 0.42, mats.neonDim, -1.89, 0.92, 17.57);
    for (let i = 0; i < 3; i++) {
      addBox(g, 0.02, 0.018, 0.44, mats.alloyDark, -1.89, -0.85 + i * 0.07, 16.63);
      addBox(g, 0.02, 0.018, 0.44, mats.alloyDark, -1.89, -0.85 + i * 0.07, 17.57);
    }
    addBox(g, 0.4, 0.34, 1.5, mats.hullDeep, -2.2, 1.42, 17.1);
    addBox(g, 0.035, 0.26, 1.38, mats.panelGloss, -1.99, 1.42, 17.1);
    addBox(g, 0.035, 0.03, 0.34, mats.alloy, -1.965, 1.42, 17.1);
    addBox(g, 0.02, 0.045, 0.4, mats.neonWarm, -1.965, 1.53, 17.1);

    addTorus(g, 0.18, 0.035, 6, 16, mats.rubber, -2.27, 0.55, 18.62, 0, PI / 2, 0);
    addBar(g, [-2.27, 0.36, 18.62], [-2.27, 0.08, 18.72], 0.032, mats.rubber, 6);
    addBar(g, [-2.27, 0.08, 18.72], [-2.27, -0.34, 18.66], 0.032, mats.rubber, 6);

    addBox(g, 0.4, 0.08, 0.9, mats.hullDeep, -2.1, F + 0.04, 18.9);
    for (let i = 0; i < 2; i++) {
      const z = 18.66 + i * 0.48;
      addCyl(g, 0.14, 0.14, 1.15, 10, mats.alloyDark, -2.1, -0.545, z);
      addTorus(g, 0.15, 0.02, 6, 12, mats.alloy, -2.1, -0.9, z, PI / 2, 0, 0);
      addTorus(g, 0.15, 0.02, 6, 12, mats.alloy, -2.1, -0.18, z, PI / 2, 0, 0);
      addCyl(g, 0.045, 0.045, 0.08, 8, mats.alloy, -2.1, 0.06, z);
      addCyl(g, 0.085, 0.085, 0.035, 10, mats.neonRed, -2.1, 0.12, z);
    }
    addBox(g, 0.4, 0.06, 0.84, mats.hullLight, -2.1, 0.1, 18.9);

    addBox(g, 0.42, 0.12, 2.4, mats.hullLight, 2.02, -0.72, 17.3);
    addBox(g, 0.36, 0.09, 2.3, mats.cushion, 1.99, -0.62, 17.3);
    addBox(g, 0.1, 0.68, 2.4, mats.hullDeep, 2.29, -0.26, 17.3);
    addBox(g, 0.065, 0.48, 2.28, mats.cushionLight, 2.24, -0.34, 17.3);
    addBox(g, 0.03, 0.03, 2.24, mats.neonDim, 2.11, -0.5, 17.3);
    addBox(g, 0.34, 0.34, 1.1, mats.hullDeep, 2.05, -1.0, 16.75);
    addBox(g, 0.34, 0.34, 1.1, mats.hullDeep, 2.05, -1.0, 17.85);
    addBox(g, 0.03, 0.03, 0.42, mats.alloy, 1.86, -0.97, 16.75);
    addBox(g, 0.03, 0.03, 0.42, mats.alloy, 1.86, -0.97, 17.85);
    addScreen(g, tex.airlock, 0.82, 0.38, mats.frame, 2.333, 0.82, 17.3, 0, -PI / 2, 0, mats.neonWarm);
    addBox(g, 0.04, 0.16, 0.28, mats.alloyDark, 2.32, 0.5, 17.3);

    addBox(g, 0.2, 0.08, 0.7, mats.alloyDark, 2.25, 1.28, 16.15);
    addCyl(g, 0.1, 0.1, 0.46, 10, mats.neonRed, 2.15, -0.58, 16.0);
    addCyl(g, 0.045, 0.045, 0.1, 8, mats.alloyDark, 2.15, -0.3, 16.0);
    addBox(g, 0.06, 0.06, 0.3, mats.alloyDark, 2.28, 0.02, 16.0);
    addBox(g, 0.03, 0.2, 0.25, mats.panelSoft, 2.29, 0.18, 16.0);
    addBox(g, 0.015, 0.035, 0.18, mats.neonRed, 2.27, 0.24, 16.0);

    const HY = -0.15;
    const WZ = 19.66;
    const WD = 0.2;
    const DX = 1.15;
    addBox(g, 1.63, H, WD, mats.hull, -1.535, CY, WZ);
    addBox(g, 1.63, H, WD, mats.hull, 1.535, CY, WZ);
    addBox(g, 1.44, 0.78, WD, mats.hull, 0, 1.33, WZ);
    addBox(g, 1.44, 0.245, WD, mats.hullDeep, 0, F + 0.1225, WZ);
    for (let s = -1; s <= 1; s += 2) {
      addBox(g, 0.18, 0.175, WD, mats.hull, s * 0.63, 0.7325, WZ);
      addBox(g, 0.44, 0.12, WD, mats.hull, s * 0.5, 0.88, WZ);
    }
    addBox(g, 1.5, 2.9, 0.06, mats.panelSoft, -1.85, 0.25, 19.55);
    addBox(g, 1.5, 2.9, 0.06, mats.panelSoft, 1.85, 0.25, 19.55);
    addBox(g, 0.2, H, 0.28, mats.hullLight, -1.36, CY, 19.52);
    addBox(g, 0.2, H, 0.28, mats.hullLight, 1.36, CY, 19.52);
    const hatchRim = new THREE.Group();
    hatchRim.name = "ShipD_hatchRim";
    g.add(hatchRim);
    addTorus(hatchRim, 1.24, 0.08, 8, 24, mats.hullLight, 0, HY, 19.46, 0, 0, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      addBox(g, 0.13, 0.035, 0.035, mats.neonWarm,
        Math.cos(a) * 1.34, HY + Math.sin(a) * 1.34, 19.42, 0, 0, a);
    }
    const hatchPivot = new THREE.Group();
    hatchPivot.name = "ShipD_hatchDoor";
    hatchPivot.position.set(-DX, HY, 19.53);
    g.add(hatchPivot);
    addCyl(hatchPivot, 1.18, 1.18, 0.12, 24, mats.panelGloss, DX, 0, 0, PI / 2, 0, 0);
    addCyl(hatchPivot, 1.1, 1.1, 0.16, 24, mats.hullDeep, DX, 0, 0.135, PI / 2, 0, 0);
    addCyl(hatchPivot, 1.16, 1.16, 0.06, 24, mats.hullLight, DX, 0, 0.24, PI / 2, 0, 0);
    addTorus(hatchPivot, 1.0, 0.05, 8, 24, mats.alloyDark, DX, 0, 0.29, 0, 0, 0);
    addSign(hatchPivot, tex.hazard, 0.9, 0.14, DX, -0.58, 0.31, 0);
    addBox(hatchPivot, 0.3, 0.07, 0.05, mats.alloy, DX, 0.62, 0.3);
    addBox(hatchPivot, 0.12, 0.04, 0.035, mats.neonWarm, DX, 0.62, 0.31);
    addTorus(hatchPivot, 0.9, 0.03, 6, 24, mats.neonWarm, DX, 0, -0.13, 0, 0, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2 + PI / 8;
      addBox(hatchPivot, 0.075, 0.075, 0.06, mats.alloyDark,
        DX + Math.cos(a) * 1.08, Math.sin(a) * 1.08, -0.09, 0, 0, a);
    }
    const hatchWheel = new THREE.Group();
    hatchWheel.name = "ShipD_hatchWheel";
    hatchWheel.position.set(DX, 0, -0.23);
    hatchPivot.add(hatchWheel);
    addTorus(hatchWheel, 0.24, 0.04, 6, 16, mats.alloy, 0, 0, 0, 0, 0, 0);
    addSphere(hatchWheel, 0.075, 10, 8, mats.alloy, 0, 0, -0.02);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * PI * 2 + PI / 6;
      addBar(hatchWheel, [0, 0, -0.01],
        [Math.cos(a) * 0.23, Math.sin(a) * 0.23, -0.01],
        0.028, mats.alloy, 6);
    }
    g.userData.hatchWheel = hatchWheel;
    g.userData.hatchDoor = hatchPivot;
    g.userData.hatchRim = hatchRim;
    for (let s = -1; s <= 1; s += 2) {
      addCyl(g, 0.22, 0.22, 0.05, 16, mats.glass, s * 1.85, 0.86, 19.535, PI / 2, 0, 0);
      addTorus(g, 0.24, 0.04, 6, 20, mats.alloyDark, s * 1.85, 0.86, 19.51, 0, 0, 0);
      addTorus(g, 0.17, 0.018, 5, 20, mats.neonDim, s * 1.85, 0.86, 19.48, 0, 0, 0);
    }
    addBox(g, 2.9, 0.012, 0.34, mats.panelGloss, 0, F + 0.01, 19.26);

    const l1 = new THREE.PointLight(0xb9ffe4, 1.4, 5.4, 2);
    l1.position.set(-0.3, 1.42, 16.5);
    g.add(l1);
    const l2 = new THREE.PointLight(0xb9ffe4, 1.25, 5.4, 2);
    l2.position.set(0.35, 1.42, 18.4);
    g.add(l2);
    g.userData.lights = { main: l1, second: l2 };

    return g;
  }

  function buildExterior(parent, mats, tex) {
    const hull = new THREE.Group();
    hull.name = "ShipD_hull";
    parent.add(hull);

    const podHull = mats.hull.clone();
    podHull.flatShading = true;
    const podLight = mats.hullLight.clone();
    podLight.flatShading = true;
    const podDeep = mats.hullDeep.clone();
    podDeep.flatShading = true;

    let wingL = null;
    let wingR = null;
    let engL = null;
    let engR = null;
    const engines = [];
    const muzzles = [];

    function mirror(points, s) {
      return points.map(function (p) {
        return [s * p[0], p[1]];
      });
    }

    addFlatPoly(hull, [
      [-3.3, -2.55],
      [-2.2, -2.84],
      [2.2, -2.84],
      [3.3, -2.55],
      [3.08, -2.18],
      [2.02, -1.9],
      [-2.02, -1.9],
      [-3.08, -2.18],
    ], 0.62, mats.hull, 0, -1.02, 0, 0, 0.05);
    addFlatPoly(hull, [
      [-1.7, -2.64],
      [1.7, -2.64],
      [1.35, -2.35],
      [0.9, -2.22],
      [-0.9, -2.22],
      [-1.35, -2.35],
    ], 0.15, mats.hullLight, 0, -0.9, 0, 0, 0.025);
    addBox(hull, 3.6, 0.07, 0.07, mats.alloyDark, 0, -0.95, -2.73);
    for (let s = -1; s <= 1; s += 2) {
      addBox(hull, 0.26, 0.2, 20.4, mats.hullDeep, s * 1.82, -1.53, 8.6);
      addBox(hull, 0.14, 0.2, 3.7, mats.hull, s * 3.49, -1.33, 5.5);
      addBox(hull, 0.14, 0.2, 6.0, mats.hull, s * 3.49, -1.33, 11.3);
    }

    for (let s = -1; s <= 1; s += 2) {
      addFlatPoly(hull, mirror([
        [2.32, -2.5],
        [3.0, -2.3],
        [3.4, -1.55],
        [3.56, -0.4],
        [3.58, 1.4],
        [3.48, 2.6],
        [3.26, 3.5],
        [2.56, 3.58],
        [2.46, 2.4],
        [2.4, 0.6],
        [2.36, -1.2],
      ], s), 0.67, mats.hull, 0, -1.05, 0, 0, 0.05);
      addFlatPoly(hull, mirror([
        [2.66, -1.9],
        [3.0, -1.55],
        [3.22, -0.8],
        [3.32, 0.05],
        [3.34, 1.25],
        [3.2, 2.2],
        [2.94, 2.65],
        [2.7, 1.4],
        [2.62, 0.1],
        [2.6, -1.1],
      ], s), 0.25, mats.hullLight, 0, -0.82, 0, 0, 0.035);
      addBox(hull, 0.06, 0.34, 1.6, mats.frame, s * 3.58, -1.26, 1.55);
      for (let i = 0; i < 4; i++) {
        addBox(hull, 0.04, 0.032, 1.42, mats.alloyDark, s * 3.62, -1.36 + i * 0.07, 1.55);
      }
      addRail(hull, [
        [s * 2.48, -1.025, -2.15],
        [s * 2.96, -1.025, -1.78],
        [s * 3.32, -1.025, -0.95],
        [s * 3.45, -1.025, 0.7],
        [s * 3.44, -1.025, 2.3],
        [s * 3.15, -1.025, 3.35],
      ], 0.044, mats.hullLight, 6);
      addRail(hull, [
        [s * 2.94, -0.99, -1.72],
        [s * 3.29, -0.99, -0.9],
        [s * 3.4, -0.99, 0.4],
      ], 0.018, mats.neonDim, 5);

      addFlatPoly(hull, mirror([
        [2.58, 7.0],
        [3.34, 7.0],
        [3.5, 7.4],
        [3.53, 8.42],
        [2.6, 8.42],
      ], s), 0.62, mats.hull, 0, -0.92, 0, 0, 0.045);
      addFlatPoly(hull, mirror([
        [2.76, 7.25],
        [3.27, 7.25],
        [3.4, 7.54],
        [3.41, 8.26],
        [2.76, 8.26],
      ], s), 0.2, mats.hullLight, 0, -0.73, 0, 0, 0.03);

      addFlatPoly(hull, mirror([
        [3.36, 8.15],
        [3.57, 8.45],
        [3.67, 9.5],
        [3.69, 12.9],
        [3.57, 14.32],
        [3.36, 14.6],
      ], s), 1.35, mats.hull, 0, -0.22, 0, 0, 0.05);
      addFlatPoly(hull, mirror([
        [3.36, 8.48],
        [3.55, 8.76],
        [3.61, 9.7],
        [3.62, 12.7],
        [3.5, 14.02],
        [3.36, 14.25],
      ], s), 0.22, mats.hullLight, 0, 0.06, 0, 0, 0.03);
      addBox(hull, 0.05, 0.03, 5.5, mats.alloyDark, s * 3.605, 0.075, 11.3);
      addBox(hull, 0.03, 0.035, 3.6, mats.neonDim, s * 3.695, -0.1, 11.3);
      addSign(hull, tex.decal, 1.35, 0.42, s * 3.708, -0.9, 12.15, s * PI / 2);

      const plateZ = [9.25, 11.95, 14.55];
      const plateL = [1.9, 2.1, 1.9];
      for (let i = 0; i < 3; i++) {
        addBox(hull, 0.09, 1.34, plateL[i], mats.hullLight, s * 3.445, 0.96, plateZ[i]);
        addBox(hull, 0.05, 0.07, plateL[i] - 0.14, mats.hullDeep, s * 3.5, 1.54, plateZ[i]);
        addBox(hull, 0.055, 0.09, plateL[i] - 0.14, mats.hullDeep, s * 3.5, 0.38, plateZ[i]);
        addBox(hull, 0.03, 0.04, plateL[i] - 0.38, mats.neonDim, s * 3.505, 0.47, plateZ[i]);
      }
      addSign(hull, tex.signs.cargo, 1.46, 0.365, s * 3.508, 1.24, 11.95, s * PI / 2);
      for (let i = 0; i < 2; i++) {
        const gz = i === 0 ? 10.55 : 13.3;
        addBox(hull, 0.14, 1.5, 0.18, mats.hullLight, s * 3.435, 0.94, gz);
        addBox(hull, 0.05, 0.36, 0.22, mats.alloyDark, s * 3.51, 1.26, gz);
        addBox(hull, 0.05, 0.14, 0.22, mats.neonWarm, s * 3.51, 0.58, gz);
      }
      addBar(hull, [s * 3.535, 0.24, 8.45], [s * 3.535, 0.24, 15.45], 0.038, mats.alloyDark, 6);
      for (let i = 0; i < 3; i++) {
        addBox(hull, 0.07, 0.11, 0.12, mats.alloyDark, s * 3.535, 0.185, [9.7, 11.95, 14.1][i]);
      }

      for (let i = 0; i < 2; i++) {
        const az = i === 0 ? 16.62 : 18.42;
        addBox(hull, 0.075, 1.16, 1.36, mats.hullLight, s * 2.605, 0.96, az);
        addBox(hull, 0.05, 0.065, 1.24, mats.hullDeep, s * 2.65, 1.49, az);
        addBox(hull, 0.05, 0.08, 1.24, mats.hullDeep, s * 2.65, 0.43, az);
        addBox(hull, 0.03, 0.04, 0.9, mats.neonDim, s * 2.655, 0.512, az);
      }
      addSign(hull, tex.signs.airlock, 1.02, 0.255, s * 2.66, 1.18, 16.62, s * PI / 2);
      addBox(hull, 0.11, 1.42, 0.16, mats.hullLight, s * 2.59, 0.94, 17.52);

      addFlatPoly(hull, mirror([
        [2.5, 14.38],
        [3.18, 14.55],
        [3.58, 15.6],
        [3.68, 16.8],
        [3.68, 18.6],
        [3.55, 19.45],
        [2.95, 20.05],
        [2.52, 20.05],
        [2.48, 18.6],
        [2.48, 15.6],
      ], s), 1.55, mats.hull, 0, -0.12, 0, 0, 0.06);
      addFlatPoly(hull, mirror([
        [2.72, 14.86],
        [3.15, 14.98],
        [3.43, 15.72],
        [3.52, 16.85],
        [3.51, 18.5],
        [3.33, 19.45],
        [2.96, 19.78],
        [2.73, 19.58],
        [2.67, 18.2],
        [2.67, 16.0],
      ], s), 0.28, mats.hullLight, 0, 0.1, 0, 0, 0.035);

      for (let i = 0; i < 2; i++) {
        const zc = i === 0 ? 16.55 : 18.35;
        addBox(hull, 0.4, 0.055, 1.05, mats.hullDeep, s * 3.06, 0.15, zc);
        for (let k = -1; k <= 1; k++) {
          addBox(hull, 0.3, 0.024, 0.075, mats.alloyDark, s * 3.06, 0.187, zc + k * 0.28);
        }
      }
      addBox(hull, 0.3, 0.04, 0.5, mats.panelGloss, s * 2.94, 0.13, 17.45);
      addBox(hull, 0.08, 0.03, 0.1, mats.alloy, s * 2.94, 0.16, 17.25);
      addRail(hull, [
        [s * 2.98, 0.135, 15.05],
        [s * 3.36, 0.135, 15.8],
        [s * 3.48, 0.135, 16.9],
        [s * 3.47, 0.135, 18.48],
        [s * 3.26, 0.135, 19.42],
      ], 0.018, mats.neonDim, 5);
      addBox(hull, 0.03, 0.032, 1.6, mats.neonDim, s * 3.69, -0.04, 17.7);

      addBox(hull, 0.06, 0.36, 0.95, mats.frame, s * 3.655, -0.82, 16.1);
      for (let i = 0; i < 3; i++) {
        addBox(hull, 0.03, 0.032, 0.82, mats.alloyDark, s * 3.695, -0.93 + i * 0.11, 16.1);
      }
      addBox(hull, 0.06, 0.32, 0.85, mats.frame, s * 3.645, -0.82, 18.95);
      for (let i = 0; i < 3; i++) {
        addBox(hull, 0.03, 0.03, 0.72, mats.alloyDark, s * 3.685, -0.92 + i * 0.1, 18.95);
      }

      addBox(hull, 0.9, 0.66, 0.52, mats.hullDeep, s * 1.9, -0.86, 19.98);
      addBox(hull, 0.7, 0.1, 0.48, podLight, s * 1.9, -0.57, 19.99);
      addBar(hull, [s * 1.55, -1.15, 19.82], [s * 1.9, -1.02, 20.55], 0.085, podDeep, 6);
      addBar(hull, [s * 2.24, -0.4, 19.82], [s * 2.3, -0.4, 20.5], 0.07, podLight, 6);

      const wg = new THREE.Group();
      wg.name = s < 0 ? "ShipD_wing_L" : "ShipD_wing_R";
      wg.position.set(s * 3.55, -0.42, 13.05);
      parent.add(wg);

      addFlatPoly(wg, mirror([
        [0, -1.95],
        [0.38, -2.08],
        [2.3, -1.34],
        [3.02, -0.36],
        [2.92, 0.62],
        [2.12, 1.36],
        [0.68, 1.58],
        [0, 1.22],
      ], s), 0.2, mats.hull, 0, 0.06, 0, 0, 0.045);
      addFlatPoly(wg, mirror([
        [0.06, -1.45],
        [0.46, -1.62],
        [2.1, -1.0],
        [2.68, -0.28],
        [2.58, 0.48],
        [1.9, 1.08],
        [0.7, 1.24],
        [0.06, 0.95],
      ], s), 0.12, podLight, 0, 0.115, 0, 0, 0.03);
      addBox(wg, 0.17, 0.22, 3.0, podDeep, s * 0.04, 0.07, 0.02);
      addBox(wg, 2.15, 0.06, 0.22, podDeep, s * 1.46, 0.165, 0.03);
      addBox(wg, 0.09, 0.04, 2.1, mats.alloyDark, s * 0.74, 0.172, 0.03);
      addBox(wg, 0.09, 0.04, 1.72, mats.alloyDark, s * 1.6, 0.172, -0.02);
      addBox(wg, 0.4, 0.03, 0.58, mats.alloyDark, s * 2.1, 0.174, 0.38);
      addRail(wg, [
        [s * 0.42, 0.172, -1.66],
        [s * 1.3, 0.172, -1.38],
        [s * 2.2, 0.172, -0.92],
        [s * 2.76, 0.172, -0.34],
      ], 0.02, mats.neonDim, 5);
      addRail(wg, [
        [s * 0.3, 0.172, 1.14],
        [s * 0.72, 0.172, 1.36],
        [s * 1.95, 0.172, 1.18],
      ], 0.022, podLight, 6);

      const mpX = s * 1.42;
      const mpY = -0.34;
      const mpZ = 0.5;
      addCyl(wg, 0.185, 0.16, 1.02, 8, podDeep, mpX, mpY, mpZ, PI / 2, 0, 0);
      addCyl(wg, 0.16, 0.2, 0.24, 8, podLight, mpX, mpY, mpZ - 0.4, PI / 2, 0, 0);
      addTorus(wg, 0.17, 0.034, 6, 12, podLight, mpX, mpY, mpZ + 0.5, 0, 0, 0);
      addCyl(wg, 0.148, 0.148, 0.02, 10, mats.frame, mpX, mpY, mpZ + 0.514, PI / 2, 0, 0);
      addBox(wg, 0.15, 0.2, 0.6, podDeep, mpX, mpY + 0.2, mpZ - 0.08);
      const mini = new THREE.Mesh(new THREE.CircleGeometry(0.132, 12), mats.engine);
      mini.position.set(mpX, mpY, mpZ + 0.526);
      wg.add(mini);

      const fin = new THREE.Group();
      fin.position.set(s * 2.62, 0.68, -0.04);
      fin.rotation.set(0.05, s * 0.12, s * 0.18);
      wg.add(fin);
      addBox(fin, 0.11, 1.05, 1.42, podLight, 0, 0, 0);
      addBox(fin, 0.15, 0.085, 1.54, podDeep, 0, 0.53, 0);
      addBox(fin, 0.15, 0.16, 1.5, podDeep, 0, -0.5, 0);
      addBox(fin, 0.055, 0.34, 0.72, mats.alloyDark, s * 0.035, -0.18, -0.12);
      addBox(fin, 0.025, 0.08, 0.82, mats.neonDim, s * 0.07, 0.14, -0.14);

      if (s < 0) wingL = wg;
      else wingR = wg;

      const eg = new THREE.Group();
      eg.name = s < 0 ? "ShipD_engine_L" : "ShipD_engine_R";
      eg.position.set(s * 1.92, -0.46, 20.62);
      parent.add(eg);

      addCyl(eg, 0.4, 0.5, 0.4, 8, podHull, 0, 0, -0.5, PI / 2, 0, 0);
      addCyl(eg, 0.54, 0.42, 0.52, 8, podHull, 0, 0, -0.04, PI / 2, 0, 0);
      addCyl(eg, 0.46, 0.54, 0.41, 8, podLight, 0, 0, 0.425, PI / 2, 0, 0);
      addTorus(eg, 0.535, 0.032, 6, 16, podLight, 0, 0, 0.222, 0, 0, 0);
      addCyl(eg, 0.42, 0.46, 0.16, 8, podDeep, 0, 0, 0.7, PI / 2, 0, 0);
      addCyl(eg, 0.44, 0.38, 0.2, 10, mats.alloyDark, 0, 0, 0.87, PI / 2, 0, 0);
      addTorus(eg, 0.44, 0.04, 6, 14, podLight, 0, 0, 0.97, 0, 0, 0);
      addTorus(eg, 0.47, 0.04, 6, 14, podLight, 0, 0, -0.705, 0, 0, 0);
      addCyl(eg, 0.4, 0.4, 0.035, 10, mats.frame, 0, 0, -0.688, PI / 2, 0, 0);
      addCyl(eg, 0.1, 0.12, 0.16, 8, podLight, 0, 0, -0.64, PI / 2, 0, 0);
      addBox(eg, 0.26, 0.1, 0.95, podLight, 0, 0.52, -0.06);
      addBox(eg, 0.28, 0.1, 0.85, podDeep, 0, -0.53, 0.03);
      addBox(eg, 0.1, 0.16, 0.9, podDeep, 0.52, 0.02, 0);
      addBox(eg, 0.1, 0.16, 0.9, podDeep, -0.52, 0.02, 0);
      addBox(eg, 0.045, 0.02, 0.72, mats.neonDim, 0, 0.588, -0.06);
      addBox(eg, 0.5, 0.28, 1.0, podDeep, -s * 0.43, 0.04, -0.05);
      addBox(eg, 0.72, 0.06, 0.5, podLight, -s * 0.5, -0.02, -0.24);

      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 12), mats.engine);
      disc.name = s < 0 ? "ShipD_exhaust_L" : "ShipD_exhaust_R";
      disc.position.set(0, 0, 0.976);
      eg.add(disc);
      engines.push(disc);
      if (s < 0) engL = eg;
      else engR = eg;

      const gp = new THREE.Group();
      gp.name = s < 0 ? "ShipD_gun_L" : "ShipD_gun_R";
      gp.position.set(s * 3.08, -0.76, -1.72);
      gp.rotation.y = -s * 0.055;
      hull.add(gp);
      addBox(gp, 0.56, 0.34, 0.86, mats.hullLight, 0, 0, 0.12);
      addBox(gp, 0.48, 0.075, 0.7, mats.hull, 0, 0.205, 0.1);
      addBox(gp, 0.36, 0.17, 0.44, mats.hullDeep, 0, -0.18, 0.06);
      addBox(gp, 0.06, 0.24, 0.52, mats.hullDeep, 0.29, 0, 0.2);
      addBox(gp, 0.06, 0.24, 0.52, mats.hullDeep, -0.29, 0, 0.2);
      addBox(gp, 0.26, 0.34, 0.32, mats.hullDeep, 0, -0.35, 0.16);
      addBox(gp, 0.14, 0.3, 0.14, mats.alloyDark, 0, -0.31, 0.64);
      addBar(gp, [0, -0.46, 0.38], [0, -0.16, 0.14], 0.042, mats.hullLight, 6);
      addBox(gp, 0.18, 0.04, 0.04, mats.neonWarm, 0, 0.218, -0.12);
      addCyl(gp, 0.125, 0.09, 0.78, 8, mats.alloyDark, 0, 0.03, -0.62, PI / 2, 0, 0);
      addCyl(gp, 0.165, 0.12, 0.3, 8, mats.hullLight, 0, 0.03, -0.45, PI / 2, 0, 0);
      addTorus(gp, 0.135, 0.026, 6, 12, mats.hullLight, 0, 0.03, -0.605, 0, 0, 0);
      addTorus(gp, 0.112, 0.02, 6, 12, mats.neonWarm, 0, 0.03, -0.84, 0, 0, 0);
      addCyl(gp, 0.145, 0.11, 0.22, 8, mats.hullDeep, 0, 0.03, -0.96, PI / 2, 0, 0);
      const flashMat = new THREE.MeshBasicMaterial({
        color: 0xb8ffd6,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), flashMat);
      muzzle.name = s < 0 ? "ShipD_muzzle_L" : "ShipD_muzzle_R";
      muzzle.position.set(0, 0.03, -1.14);
      muzzle.renderOrder = 7;
      gp.add(muzzle);
      muzzles.push(muzzle);
    }

    addBox(hull, 0.34, 0.09, 6.9, mats.hullDeep, 0, 2.11, 11.95);
    addBox(hull, 0.1, 0.04, 6.68, mats.alloyDark, 0, 2.156, 11.95);
    for (let s = -1; s <= 1; s += 2) {
      addBox(hull, 0.14, 0.07, 6.72, mats.hullLight, s * 2.56, 2.1, 11.95);
      addBox(hull, 0.05, 0.035, 6.6, mats.alloyDark, s * 2.54, 2.152, 11.95);
      addBox(hull, 0.04, 0.035, 6.86, mats.neonDim, s * 3.05, 2.085, 11.95);
      for (let i = 0; i < 2; i++) {
        const hz = i === 0 ? 10.4 : 13.5;
        addBox(hull, 1.56, 0.065, 2.08, mats.hullDeep, s * 1.72, 2.1, hz);
        addBox(hull, 1.36, 0.055, 1.86, mats.hull, s * 1.72, 2.15, hz);
        addBox(hull, 0.86, 0.035, 1.22, mats.hullLight, s * 1.72, 2.195, hz);
        addBox(hull, 0.66, 0.028, 0.96, mats.hullDeep, s * 1.72, 2.22, hz);
        addBox(hull, 0.06, 0.04, 1.22, mats.neonDim, s * 1.2, 2.196, hz);
        addBox(hull, 0.16, 0.06, 0.09, mats.alloyDark, s * 1.72, 2.21, hz - 1.07);
        addBox(hull, 0.16, 0.06, 0.09, mats.alloyDark, s * 1.72, 2.21, hz + 1.07);
      }
      addBox(hull, 1.15, 0.06, 0.62, mats.hullDeep, s * 1.82, 2.085, 8.88);
      for (let i = 0; i < 4; i++) {
        addBox(hull, 1.0, 0.028, 0.055, mats.alloyDark, s * 1.82, 2.132, 8.64 + i * 0.12);
      }
      addBox(hull, 0.98, 0.05, 0.72, mats.hullDeep, s * 1.9, 2.08, 15.02);
      for (let i = 0; i < 4; i++) {
        addBox(hull, 0.82, 0.03, 0.06, mats.hullLight, s * 1.9, 2.118, 14.78 + i * 0.13);
      }
      addBox(hull, 0.05, 0.04, 1.02, mats.neonDim, s * 1.32, 2.138, 14.78);
      const dfin = new THREE.Group();
      dfin.position.set(s * 2.78, 2.135, 14.82);
      dfin.rotation.x = 0.24;
      hull.add(dfin);
      addBox(dfin, 0.16, 0.14, 1.5, mats.hullDeep, 0, 0.02, 0);
      addBox(dfin, 0.11, 0.62, 1.32, mats.hullLight, 0, 0.33, 0);
      addBox(dfin, 0.14, 0.08, 1.42, mats.hullDeep, 0, 0.65, 0);
      addBox(dfin, 0.03, 0.05, 0.92, mats.neonDim, s * 0.07, 0.28, 0);
      addBox(dfin, 0.09, 0.06, 0.12, mats.neonRed, 0, 0.6, 0.73);
    }
    addBox(hull, 0.26, 0.12, 0.26, mats.hullDeep, -2.45, 2.13, 15.38);
    addBox(hull, 0.16, 0.62, 0.16, mats.hull, -2.45, 2.47, 15.38);
    addBox(hull, 0.09, 0.28, 0.09, mats.alloyDark, -2.45, 2.86, 15.38);
    addBar(hull, [-2.7, 2.72, 15.38], [-2.2, 2.72, 15.38], 0.026, mats.alloyDark, 6);
    addSphere(hull, 0.062, 10, 8, mats.neonRed, -2.45, 3.04, 15.38);

    addBox(hull, 0.6, 0.5, 0.45, mats.hullDeep, -1.35, -1.06, 19.99);
    addBox(hull, 0.6, 0.5, 0.45, mats.hullDeep, 1.35, -1.06, 19.99);
    addBox(hull, 2.2, 0.09, 0.95, mats.hullDeep, 0, -1.29, 20.5);
    addBox(hull, 1.8, 0.02, 0.08, mats.neonDim, 0, -1.24, 20.9);
    addBox(hull, 2.6, 0.12, 0.16, mats.hullLight, 0, 1.68, 19.78);

    addBox(hull, 0.33, 2.12, 0.06, mats.hullDeep, -1.435, 0.34, 19.795);
    addBox(hull, 0.33, 2.12, 0.06, mats.hullDeep, 1.435, 0.34, 19.795);
    addBox(hull, 2.54, 0.28, 0.06, mats.hullDeep, 0, 1.26, 19.795);
    addBox(hull, 3.1, 0.1, 0.055, mats.hullLight, 0, 1.4, 19.84);
    addBox(hull, 0.33, 0.1, 0.055, mats.hullLight, -1.435, -0.7, 19.84);
    addBox(hull, 0.33, 0.1, 0.055, mats.hullLight, 1.435, -0.7, 19.84);
    addTorus(hull, 1.2, 0.06, 8, 24, mats.hullLight, 0, -0.15, 19.8, 0, 0, 0);
    for (let s = -1; s <= 1; s += 2) {
      addBox(hull, 0.12, 2.02, 0.055, mats.hullLight, s * 1.49, 0.35, 19.84);
      addBox(hull, 0.26, 0.12, 0.05, mats.hullDeep, s * 1.28, 1.46, 19.775);
      addBox(hull, 0.18, 0.045, 0.035, mats.neonRed, s * 1.28, 1.46, 19.808);
      addCyl(hull, 0.024, 0.024, 1.42, 6, mats.alloyDark, s * 1.385, 0.22, 19.84);
    }
    addSign(hull, tex.signs.airlock, 0.9, 0.22, 0, 1.235, 19.855, 0);

    return {
      hull: hull,
      wingL: wingL,
      wingR: wingR,
      engL: engL,
      engR: engR,
      engines: engines,
      muzzles: muzzles,
    };
  }

  const PILOT = {
    floorY: -1.215,
    seat: { hipY: -0.50, z: 0.60, yaw: 0, hip: 1.16, shin: 0.06, chest: 0.14, head: -0.07, arm: 0.38, armOut: 0.06, elbow: 0.90 },
    stand: { x: -0.95, z: 0.42, yaw: -0.35 },
    standCam: { position: [1.35, -0.05, -0.85], target: [-0.62, -0.38, 0.45] },
    sills: [
      { z: 2.85, rise: 0.115, half: 0.27 },
      { z: 8.2, rise: 0.115, half: 0.27 },
      { z: 15.7, rise: 0.115, half: 0.27 },
      { z: 19.66, rise: 0.245, half: 0.4 },
    ],
  };

  class ShipD {
    constructor(options = {}) {
      this.SHIELDMAX = options.SHIELDMAX ?? 120;

      const GJ = (typeof window !== "undefined" && window.GJ) ? window.GJ : (root && root.GJ) || null;
      const CargoA = (GJ && GJ.get("CargoA")) || (root && root.CargoA);
      this.cargo = new CargoA();

      this.shield = options.shield ?? this.SHIELDMAX;
      this.fuel = options.fuel ?? 100;

      this.speed = options.speed ?? 0;
      this.maxSpeed = options.maxSpeed ?? 54;
      this.minSpeed = options.minSpeed ?? -18;

      this.angVel = options.angVel ?? { pitch: 0, yaw: 0, roll: 0 };

      this.THR = options.THR ?? {
        accel: 5.2,
        brake: 0.28,
        drag: 0.12,
      };

      this.ROT = options.ROT ?? {
        accel: 2.8,
        damping: 2.3,
        maxPitch: 1.05,
        maxYaw: 0.95,
        maxRoll: 1.35,
      };

      this.TUNING = options.TUNING ?? {
        fuel_rate: 0.0017,
        fuel_hyper: 2.2,
        fuel_hyper_min: 5,
      };

      const Settings = (GJ && GJ.get("Settings")) || (root && root.Settings);
      if (Settings && !Settings.isSpawnEnemies) {
        this.TUNING.fuel_rate = 0;
      }

      this.load();
    }

    load() {
    }

    save() {
    }

    reset() {
      this.speed = 0;
      this.shield = this.SHIELDMAX;
      this.fuel = 100;
      this.angVel.pitch = 0;
      this.angVel.yaw = 0;
      this.angVel.roll = 0;
    }

    tradeOn(star, credits) {
      const GJ = (typeof window !== "undefined" && window.GJ) ? window.GJ : (root && root.GJ) || null;
      const TRADE = (GJ && GJ.get("TRADE")) || (root && root.TRADE);
      if (!TRADE) return;
      TRADE.introStation();
      TRADE.dock(this.cargo, credits);
    }

    tradeOut() {
      const GJ = (typeof window !== "undefined" && window.GJ) ? window.GJ : (root && root.GJ) || null;
      const TRADE = (GJ && GJ.get("TRADE")) || (root && root.TRADE);
      if (!TRADE) return;
      this.credits = TRADE.getCredits();
      TRADE.undock();
    }

    makePlayerShip() {
      const group = new THREE.Group();
      group.name = "ShipD_player";
      const self = this;
      const mats = makeMaterials();
      const tex = makeTextures();

      const liveFlight = makeDynamicTexture(768, 300, paintLiveFlight);
      const liveOps = makeDynamicTexture(768, 300, paintLiveOps);
      const shieldMaxInit = self.SHIELDMAX > 0 ? self.SHIELDMAX : 120;
      const shieldFracInit = dClamp01(self.shield / shieldMaxInit);
      const initialHud = {
        speed: self.speed,
        speedMax: self.maxSpeed,
        speedFrac: dClamp01(Math.abs(self.speed) / Math.max(1, self.maxSpeed)),
        speedMode: "THR",
        shield: self.shield,
        shieldMax: self.SHIELDMAX,
        shieldFrac: shieldFracInit,
        shieldStatus: dShieldStatus(shieldFracInit).label,
        fuel: self.fuel,
        fuelFrac: dClamp01(self.fuel / 100),
        credits: 1000,
        kills: 0,
        sector: "0,0",
        heading: 0,
        headingText: "000°",
      };
      liveFlight.redraw(initialHud);
      liveOps.redraw(initialHud);
      tex.flight = liveFlight.texture;
      tex.ops = liveOps.texture;

      const floorGroup = buildFloor(group, mats);
      const ceilingGroup = buildCeiling(group, mats);
      const cockpitGroup = buildCockpit(group, mats, tex);
      const radarMount = cockpitGroup.userData.radarMount;
      group.userData.radarMount = radarMount;
      const walls = buildCockpitWalls(group, mats);
      const chairGroup = buildChair(group, mats);
      const canopyGroup = buildCanopy(group, mats);
      const reticleGroup = buildReticle(canopyGroup);
      group.userData.reticle = reticleGroup;
      const habitatGroup = buildHabitat(group, mats, tex);
      const cargoGroup = buildCargo(group, mats, tex);
      const airlockGroup = buildAirlock(group, mats, tex);
      const ext = buildExterior(group, mats, tex);
      const hatchRim = airlockGroup.userData.hatchRim || null;
      if (hatchRim && ext.hull) ext.hull.add(hatchRim);

      buildBulkhead(group, mats, tex.signs.habitat, 2.85, 2.5, 1.72, 1.44, 2.08);
      buildBulkhead(group, mats, tex.signs.cargo, 8.2, 3.2, 1.95, 1.6, 2.08);
      buildBulkhead(group, mats, tex.signs.airlock, 15.7, 2.35, 1.72, 1.44, 2.08);
      addBox(group, 4.8, 0.26, 0.16, mats.panelSoft, 0, 1.83, 15.7);

      const wingLGroup = ext.wingL;
      const wingRGroup = ext.wingR;
      const engLGroup = ext.engL;
      const engRGroup = ext.engR;
      const hullGroup = ext.hull;
      const muzzleL = ext.muzzles[0];
      const muzzleR = ext.muzzles[1];

      group.userData.engines = ext.engines;
      group.userData.muzzles = ext.muzzles;
      group.userData.parts = [
        { id: "cockpit", label: "cockpit", desc: "кабина и приборная панель", obj: cockpitGroup },
        { id: "radar", label: "holo radar", desc: "тактический голорадар", obj: radarMount },
        { id: "chair", label: "pilot chair", desc: "кресло пилота", obj: chairGroup },
        { id: "canopy", label: "canopy", desc: "фонарь и рама", obj: canopyGroup },
        { id: "reticle", label: "reticle", desc: "прицел на фонаре", obj: reticleGroup },
        { id: "floor", label: "floor", desc: "пол и панели", obj: floorGroup },
        { id: "ceiling", label: "ceiling", desc: "потолок и свет", obj: ceilingGroup },
        { id: "wallL", label: "wall L", desc: "левый борт", obj: walls.left },
        { id: "wallR", label: "wall R", desc: "правый борт", obj: walls.right },
        { id: "habitat", label: "habitat", desc: "жилой отсек", obj: habitatGroup },
        { id: "cargo", label: "cargo bay", desc: "грузовой отсек", obj: cargoGroup },
        { id: "airlock", label: "airlock", desc: "шлюзовой отсек", obj: airlockGroup },
        { id: "hull", label: "hull", desc: "внешний корпус и орудия", obj: hullGroup },
        { id: "wingL", label: "wing L", desc: "левое крыло", obj: wingLGroup },
        { id: "wingR", label: "wing R", desc: "правое крыло", obj: wingRGroup },
        { id: "eng1", label: "engine L", desc: "левый двигатель", obj: engLGroup },
        { id: "eng2", label: "engine R", desc: "правый двигатель", obj: engRGroup },
        { id: "muzzle1", label: "muzzle L", desc: "дуло левой пушки", obj: muzzleL },
        { id: "muzzle2", label: "muzzle R", desc: "дуло правой пушки", obj: muzzleR },
      ];
      group.userData.shipModel = "ship-d.js";
      group.userData.cameraMode = "pilot";
      group.userData.cameraView = {
        position: [0, 0, 0],
        target: [0, 0, -10],
      };
      group.userData.pilotView = { seatZoom: true, seatLookYaw: true };
      group.userData.radarPanel = { width: 1.02, height: 0.68, z: 0.05 };
      group.userData.radarLayout = {
        anchorX: 0.5,
        anchorY: 0.66,
        sizeRel: 0.138,
        theme: "mint",
        frame: {
          style: "glass",
          title: "TACTICAL RADAR",
          sub: "SHIP-D // TACTICAL LINK",
          status: "LINK // ACTIVE",
          footerRight: "RNG 600 // SEC 01",
        },
      };

      const HUD_THROTTLE_MS = 70;
      let hudTimer = 0, hudPending = null, hudLastAt = -1e9;
      const hudKeys = { flight: "", ops: "" };
      function normalizeHudData(src) {
        src = src || {};
        const speedMax = Math.max(1, dNum(src.speedMax, self.maxSpeed || 54));
        const speed = dNum(src.speed, 0);
        const shieldMax = Math.max(1, dNum(src.shieldMax, self.SHIELDMAX || 120));
        const shield = Math.max(0, dNum(src.shield, shieldMax));
        const shieldFrac = dClamp01(src.shieldFrac != null ? src.shieldFrac : shield / shieldMax);
        const fuel = Math.max(0, Math.min(100, dNum(src.fuel, 100)));
        const headingRaw = Math.round(dNum(src.heading, 0));
        const heading = ((headingRaw % 360) + 360) % 360;
        return {
          speed: speed,
          speedMax: speedMax,
          speedFrac: dClamp01(src.speedFrac != null ? src.speedFrac : Math.abs(speed) / speedMax),
          speedMode: src.speedMode ? String(src.speedMode) : "THR",
          shield: shield,
          shieldMax: shieldMax,
          shieldFrac: shieldFrac,
          shieldStatus: src.shieldStatus ? String(src.shieldStatus) : dShieldStatus(shieldFrac).label,
          fuel: fuel,
          fuelFrac: dClamp01(src.fuelFrac != null ? src.fuelFrac : fuel / 100),
          credits: Math.round(dNum(src.credits, 1000)),
          kills: Math.max(0, Math.floor(dNum(src.kills, 0))),
          sector: src.sector == null ? "0,0" : String(src.sector),
          heading: heading,
          headingText: src.headingText ? String(src.headingText) : String(heading).padStart(3, "0") + "°",
        };
      }
      function hudKeysFor(d) {
        return {
          flight: [
            Math.round(d.speed), Math.round(d.speedFrac * 100), d.speedMode, Math.round(d.speedMax),
            Math.round(d.shield), Math.round(d.shieldFrac * 100), d.shieldStatus, Math.round(d.shieldMax),
            Math.round(d.fuel), Math.round(d.fuelFrac * 100), d.sector, d.heading, d.headingText,
          ].join("|"),
          ops: d.kills + "|" + Math.round(d.credits) + "|" + d.sector + "|" + d.heading + "|" + d.headingText,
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
        if (k.flight !== hudKeys.flight) { hudKeys.flight = k.flight; liveFlight.redraw(d); }
        if (k.ops !== hudKeys.ops) { hudKeys.ops = k.ops; liveOps.redraw(d); }
      }
      function setHudData(data) {
        if (!data) return;
        hudPending = data;
        const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
        const wait = HUD_THROTTLE_MS - (now - hudLastAt);
        if (wait > 0) {
          if (!hudTimer) hudTimer = setTimeout(function () { hudTimer = 0; applyHudNow(); }, wait);
          return;
        }
        applyHudNow();
      }
      const initHudKeys = hudKeysFor(normalizeHudData(initialHud));
      hudKeys.flight = initHudKeys.flight;
      hudKeys.ops = initHudKeys.ops;
      group.userData.api = {
        setHudData: setHudData,
        setHatch: function (v) {
          const k = Math.max(0, Math.min(1, Number(v) || 0));
          hatchAnim.value = k;
          hatchAnim.target = k;
          hatchAnim.colliderClock = 0;
          applyHatch(k);
          if (pilot && typeof pilot.refreshColliders === "function") pilot.refreshColliders();
          return k;
        },
      };

      const ShipPilot = (root && root.ShipPilot) || (typeof window !== "undefined" && window.ShipPilot) || null;
      let pilot = null;
      if (ShipPilot && typeof ShipPilot.create === "function") {
        pilot = ShipPilot.create(group, PILOT);
        if (pilot) group.userData.pilot = pilot;
      }

      const cockpitLight = cockpitGroup.userData.light || null;
      const habitatLight = habitatGroup.userData.light || null;
      const cargoLights = cargoGroup.userData.lights || {};
      const airlockLights = airlockGroup.userData.lights || {};
      const hatchWheel = airlockGroup.userData.hatchWheel || null;
      const hatchDoor = airlockGroup.userData.hatchDoor || null;
      const HATCH_SWING = -1.52;
      const HATCH_TIME = 1.1;
      const HATCH_WHEEL = (PI * 3) / 4;
      const hatchAnim = { value: 0, target: 0, colliderClock: 0 };
      function applyHatch(k) {
        if (hatchDoor) hatchDoor.rotation.y = HATCH_SWING * k;
        if (hatchWheel) hatchWheel.rotation.z = k * HATCH_WHEEL;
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
          if (!hatchDoor || hatchAnim.value === hatchAnim.target) return;
          const stepDt = Math.max(dt || 0, 0);
          const diff = hatchAnim.target - hatchAnim.value;
          const step = stepDt / HATCH_TIME;
          if (Math.abs(diff) <= step) hatchAnim.value = hatchAnim.target;
          else hatchAnim.value += (diff > 0 ? 1 : -1) * step;
          applyHatch(hatchAnim.value);
          hatchAnim.colliderClock += stepDt;
          const done = hatchAnim.value === hatchAnim.target;
          if (done || hatchAnim.colliderClock >= 0.08) {
            hatchAnim.colliderClock = 0;
            if (pilot && typeof pilot.refreshColliders === "function") pilot.refreshColliders();
          }
        });
        interact.addMany([
          {
            id: "chair", kind: "seat", label: "кресло пилота", hint: "кресло пилота",
            pos: [PILOT.stand.x, -0.35, PILOT.stand.z], radius: 1.15, priority: 5,
          },
          {
            id: "cockpit_light", kind: "toggle", label: "подсветка кабины", hint: "верхняя консоль",
            pos: [-1.05, -0.25, -0.85], radius: 1.15, initial: true,
            prompt: function (ctx) { return ctx.state.on ? "Приглушить свет кабины" : "Включить свет кабины"; },
            onChange: function (on) {
              if (cockpitLight) cockpitLight.intensity = on ? 1.1 : 0.25;
              return on ? "Кабина: свет включён" : "Кабина: свет приглушён";
            },
          },
          {
            id: "radar", kind: "press", label: "тактический радар", hint: "центральный пульт",
            pos: [0, -0.3, -0.85], radius: 1.0,
            prompt: "Проверить тактический радар",
            run: function () { return "Радар: сектор чист · канал активен"; },
          },
          {
            id: "habitat_light", kind: "toggle", label: "свет жилого отсека", hint: "потолочная панель",
            pos: [2.1, 0.0, 5.3], radius: 1.25, initial: true,
            prompt: function (ctx) { return ctx.state.on ? "Приглушить свет жилого отсека" : "Включить свет жилого отсека"; },
            onChange: function (on) {
              if (habitatLight) habitatLight.intensity = on ? 1.8 : 0.3;
              return on ? "Жилой отсек: свет включён" : "Жилой отсек: свет приглушён";
            },
          },
          {
            id: "hydroponics", kind: "press", label: "оранжерея", hint: "стеллаж с растениями",
            pos: [2.6, -0.1, 6.88], radius: 1.3,
            prompt: "Осмотреть оранжерею",
            run: function () { return "Оранжерея: 9 растений · полив в норме"; },
          },
          {
            id: "crate_d02", kind: "press", label: "контейнер D-02", hint: "штабель в грузовом трюме",
            pos: [-1.7, -0.4, 11.35], radius: 1.35,
            prompt: "Осмотреть контейнер D-02",
            run: function () { return "D-02: 180 кг · руда · пломба цела"; },
          },
          {
            id: "crate_d05", kind: "press", label: "контейнер D-05", hint: "ящик в грузовом трюме",
            pos: [2.15, -0.45, 9.78], radius: 1.35,
            prompt: "Осмотреть контейнер D-05",
            run: function () { return "D-05: 96 кг · медоборудование · пломба цела"; },
          },
          {
            id: "cargo_light", kind: "toggle", label: "свет грузового отсека", hint: "потолочные панели",
            pos: [0.25, -0.2, 14.8], radius: 1.15, initial: true,
            prompt: function (ctx) { return ctx.state.on ? "Погасить свет в трюме" : "Включить свет в трюме"; },
            onChange: function (on) {
              const k = on ? 1 : 0.22;
              if (cargoLights.main) cargoLights.main.intensity = 1.15 * k;
              if (cargoLights.second) cargoLights.second.intensity = 1.05 * k;
              return on ? "Грузовой трюм: освещение включено" : "Грузовой трюм: дежурное освещение";
            },
          },
          {
            id: "airlock_locker", kind: "press", label: "шкаф скафандров", hint: "EVA-пост в шлюзе",
            pos: [-1.9, -0.2, 17.1], radius: 1.4,
            prompt: "Проверить скафандр EVA-02",
            run: function () { return "Скафандр EVA-02: кислород 96% · герметичность в норме"; },
          },
          {
            id: "airlock_hatch", kind: "toggle", label: "гермодверь", hint: "кормовой люк",
            pos: [0, -0.25, 19.3], radius: 1.4, initial: false,
            prompt: function (ctx) { return ctx.state.on ? "Закрыть гермодверь" : "Открыть гермодверь"; },
            onChange: function (on) {
              hatchAnim.target = on ? 1 : 0;
              if (airlockLights.main) airlockLights.main.color.set(on ? 0xffe08a : 0xb9ffe4);
              if (airlockLights.second) airlockLights.second.color.set(on ? 0xffe08a : 0xb9ffe4);
              return on ? "Гермодверь: шкив провёрнут · люк открывается" : "Гермодверь: шкив затянут · люк закрывается";
            },
          },
        ]);
        group.userData.interact = interact;
        if (group.userData.api) group.userData.api.interact = interact;
      }

      return group;
    }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = ShipD;
  }
  if (root) {
    root.ShipD = ShipD;
  }
  if (typeof window !== "undefined") {
    if (window.GJ && typeof window.GJ.export === "function") {
      window.GJ.export("ShipD", ShipD);
    }
    if (window.ShipsMan && typeof window.ShipsMan.register === "function") {
      window.ShipsMan.register("ship-d.js", ShipD);
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
