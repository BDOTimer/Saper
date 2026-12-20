(function (root) {
  "use strict";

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

  const BCOL = {
    cyan: "#5fe8ff",
    green: "#72ffc0",
    amber: "#ffbd5c",
    red: "#ff5d70",
    soft: "#bfefff",
    ink: "#03090f",
  };

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function paintFrame(ctx, w, h, title, accent) {
    const color = accent || "#5fe8ff";
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, "#06131c");
    gradient.addColorStop(1, "#02070b");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(95,232,255,0.07)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(95,232,255,0.12)";
    ctx.fillRect(0, 0, w, 24);
    ctx.fillStyle = color;
    ctx.fillRect(0, 23, w, 2);
    ctx.fillStyle = color;
    ctx.font = "bold 13px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(title, 10, 12);
    ctx.strokeStyle = "rgba(95,232,255,0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  }

  function paintBar(ctx, x, y, w, h, frac, color, label) {
    ctx.fillStyle = "rgba(95,232,255,0.12)";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
    ctx.strokeStyle = "rgba(95,232,255,0.42)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    if (label) {
      ctx.fillStyle = "#bfefff";
      ctx.font = "bold 11px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(label, x, y - 3);
    }
  }

  function paintPfd(ctx, w, h) {
    paintFrame(ctx, w, h, "SHIP-B // FLIGHT CORE");
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillStyle = "#ffbd5c";
    ctx.fillText("NAV LOCK", w - 10, 12);

    paintBar(ctx, 18, 52, 18, 146, 0.74, "#5fe8ff", "THR");
    paintBar(ctx, 58, 52, 18, 146, 0.86, "#72ffc0", "SHD");
    paintBar(ctx, 98, 52, 18, 146, 0.64, "#ffbd5c", "FUEL");
    ctx.fillStyle = "#bfefff";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("74", 21, 204);
    ctx.fillText("86", 61, 204);
    ctx.fillText("64", 101, 204);

    const hx = 148;
    const hy = 38;
    const hw = 322;
    const hh = 184;
    ctx.save();
    roundRect(ctx, hx, hy, hw, hh, 6);
    ctx.clip();
    ctx.fillStyle = "#0b2b38";
    ctx.fillRect(hx, hy, hw, hh * 0.5);
    ctx.fillStyle = "#050d14";
    ctx.fillRect(hx, hy + hh * 0.5, hw, hh * 0.5);
    ctx.strokeStyle = "rgba(95,232,255,0.16)";
    ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i++) {
      const yy = hy + hh / 2 + i * 18;
      ctx.beginPath();
      ctx.moveTo(hx + 46, yy);
      ctx.lineTo(hx + hw - 46, yy);
      ctx.stroke();
    }
    ctx.strokeStyle = "#5fe8ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx + 28, hy + hh / 2);
    ctx.lineTo(hx + hw - 28, hy + hh / 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(95,232,255,0.68)";
    ctx.lineWidth = 1.5;
    for (let i = -3; i <= 3; i++) {
      if (!i) continue;
      const yy = hy + hh / 2 + i * 24;
      const ww = 30 - Math.abs(i) * 4;
      ctx.beginPath();
      ctx.moveTo(hx + hw / 2 - ww, yy);
      ctx.lineTo(hx + hw / 2 + ww, yy);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(95,232,255,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx + hw / 2, hy + hh / 2, 66, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.stroke();
    for (let i = 0; i < 11; i++) {
      const xx = hx + hw / 2 - 120 + i * 24;
      ctx.strokeStyle = "rgba(190,240,255,0.62)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(xx, hy + 8);
      ctx.lineTo(xx, hy + (i % 5 === 0 ? 19 : 14));
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = "#eaffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx + hw / 2 - 17, hy + hh / 2);
    ctx.lineTo(hx + hw / 2 - 5, hy + hh / 2);
    ctx.moveTo(hx + hw / 2 + 5, hy + hh / 2);
    ctx.lineTo(hx + hw / 2 + 17, hy + hh / 2);
    ctx.moveTo(hx + hw / 2, hy + hh / 2 - 9);
    ctx.lineTo(hx + hw / 2, hy + hh / 2 - 3);
    ctx.stroke();
    ctx.strokeStyle = "rgba(95,232,255,0.55)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(hx + 0.5, hy + 0.5, hw - 1, hh - 1);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#5fe8ff";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText("SUBSYSTEMS", 490, 40);
    const rows = [
      ["PWR BUS", "98%", 0.98, "#72ffc0"],
      ["O2 MIX", "100%", 1.0, "#5fe8ff"],
      ["COOLANT", "72%", 0.72, "#5fe8ff"],
      ["SHIELD", "86%", 0.86, "#ffbd5c"],
      ["DRIVE", "NOMINAL", 1.0, "#72ffc0"],
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = 68 + i * 30;
      ctx.fillStyle = "#bfefff";
      ctx.font = "bold 10px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.fillText(rows[i][0], 490, yy);
      ctx.textAlign = "right";
      ctx.fillStyle = rows[i][3];
      ctx.fillText(rows[i][1], w - 18, yy);
      ctx.textAlign = "left";
      paintBar(ctx, 490, yy + 14, w - 508, 7, rows[i][2], rows[i][3]);
    }
    ctx.fillStyle = "rgba(95,232,255,0.10)";
    roundRect(ctx, 490, 222, w - 508, 22, 4);
    ctx.fill();
    ctx.fillStyle = "#9fe8ff";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("AUTOPILOT STANDBY // VECTOR 274", 622, 233);
  }

  function paintSystems(ctx, w, h) {
    paintFrame(ctx, w, h, "SYSTEMS // POWER BUS");
    ctx.textAlign = "right";
    ctx.fillStyle = "#72ffc0";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.textBaseline = "middle";
    ctx.fillText("ONLINE", w - 10, 12);

    const rows = [
      ["REACTOR A", "98%", 0.98, "#72ffc0"],
      ["REACTOR B", "94%", 0.94, "#72ffc0"],
      ["CAPACITOR", "81%", 0.81, "#5fe8ff"],
      ["LIFE SUPPORT", "100%", 1.0, "#5fe8ff"],
      ["GRAV RING", "76%", 0.76, "#5fe8ff"],
      ["SENSOR ARRAY", "88%", 0.88, "#ffbd5c"],
      ["NAV CORE", "97%", 0.97, "#72ffc0"],
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = 42 + i * 29;
      ctx.fillStyle = "#bfefff";
      ctx.font = "bold 11px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(rows[i][0], 16, yy);
      ctx.textAlign = "right";
      ctx.fillStyle = rows[i][3];
      ctx.fillText(rows[i][1], 274, yy);
      ctx.textAlign = "left";
      paintBar(ctx, 16, yy + 14, 256, 6, rows[i][2], rows[i][3]);
    }

    ctx.strokeStyle = "rgba(95,232,255,0.35)";
    ctx.strokeRect(294.5, 40.5, 200, 116);
    ctx.fillStyle = "rgba(95,232,255,0.05)";
    ctx.fillRect(295, 41, 199, 115);
    ctx.fillStyle = "#5fe8ff";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("BUS WAVEFORM", 304, 48);
    ctx.strokeStyle = "#5fe8ff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const xx = 304 + i;
      const yy = 112 + Math.sin(i * 0.17) * 16 + Math.sin(i * 0.41) * 7;
      if (i === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,180,84,0.72)";
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const xx = 304 + i;
      const yy = 118 + Math.sin(i * 0.09 + 1.7) * 9 + Math.cos(i * 0.31) * 5;
      if (i === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();

    ctx.fillStyle = "rgba(95,232,255,0.08)";
    roundRect(ctx, 294, 168, 200, 70, 5);
    ctx.fill();
    ctx.fillStyle = "#bfefff";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("DISTRIBUTION", 304, 176);
    const bars = [0.82, 0.64, 0.91, 0.55, 0.72];
    for (let i = 0; i < bars.length; i++) {
      paintBar(ctx, 304 + i * 36, 200, 24, 24, bars[i], i === 3 ? "#ffbd5c" : "#5fe8ff");
    }
  }

  function paintRadar(ctx, w, h) {
    paintFrame(ctx, w, h, "TACTICAL // SCAN", "#ffbd5c");
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffbd5c";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.textBaseline = "middle";
    ctx.fillText("ACTIVE", w - 10, 12);

    const cx = 370;
    const cy = 132;
    const radius = 82;
    ctx.fillStyle = "rgba(43,130,155,0.10)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(95,232,255,0.55)";
    ctx.lineWidth = 1.5;
    for (let i = 1; i <= 4; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * i / 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(95,232,255,0.34)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    const sweep = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
    sweep.addColorStop(0, "rgba(95,232,255,0.32)");
    sweep.addColorStop(1, "rgba(95,232,255,0)");
    ctx.fillStyle = sweep;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, -0.42, -0.06);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#5fe8ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(-0.06) * radius, cy + Math.sin(-0.06) * radius);
    ctx.stroke();

    const blips = [
      [0.42, -0.68, "#ffbd5c"],
      [-0.56, -0.32, "#5fe8ff"],
      [0.63, 0.33, "#72ffc0"],
      [-0.25, 0.58, "#ff5d70"],
      [0.12, -0.22, "#eaffff"],
    ];
    for (let i = 0; i < blips.length; i++) {
      const bx = cx + blips[i][0] * radius;
      const by = cy + blips[i][1] * radius;
      ctx.fillStyle = blips[i][2];
      ctx.beginPath();
      ctx.arc(bx, by, i === 4 ? 3.5 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#5fe8ff";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText("CONTACTS", 16, 42);
    ctx.fillStyle = "#bfefff";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("01  CARGO  x2.4", 16, 66);
    ctx.fillStyle = "#ffbd5c";
    ctx.fillText("02  UNKNOWN x4.8", 16, 88);
    ctx.fillStyle = "#72ffc0";
    ctx.fillText("03  BEACON  x6.1", 16, 110);
    ctx.fillStyle = "#bfefff";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText("RANGE  12.0 KM", 16, 146);
    ctx.fillText("MODE   PULSE", 16, 164);
    ctx.fillText("TARGET NONE", 16, 182);
    ctx.fillStyle = "rgba(255,180,84,0.12)";
    roundRect(ctx, 16, 204, 210, 26, 4);
    ctx.fill();
    ctx.fillStyle = "#ffbd5c";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("SHIELD ARC 86%", 121, 217);
  }

  function paintAux(ctx, w, h, title, accent, variant) {
    paintFrame(ctx, w, h, title, accent);
    if (variant === 0) {
      const gx = 94;
      const gy = 100;
      ctx.strokeStyle = "rgba(95,232,255,0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(gx, gy, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx - 54, gy);
      ctx.lineTo(gx + 54, gy);
      ctx.moveTo(gx, gy - 54);
      ctx.lineTo(gx, gy + 54);
      ctx.stroke();
      ctx.strokeStyle = "#5fe8ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gx, gy, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#ffbd5c";
      ctx.beginPath();
      ctx.arc(gx + 9, gy - 11, 4, 0, Math.PI * 2);
      ctx.fill();
      const bars = [
        ["YAW", 0.32, "#5fe8ff"],
        ["PITCH", 0.68, "#5fe8ff"],
        ["ROLL", 0.46, "#ffbd5c"],
        ["THR", 0.74, "#72ffc0"],
      ];
      for (let i = 0; i < bars.length; i++) {
        const yy = 52 + i * 31;
        ctx.fillStyle = "#bfefff";
        ctx.font = "bold 11px Consolas, monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(bars[i][0], 174, yy);
        paintBar(ctx, 174, yy + 14, 126, 8, bars[i][1], bars[i][2]);
      }
    } else {
      const rows = [
        ["CH 01  FLEET", 0.84, "#72ffc0"],
        ["CH 02  DOCK", 0.62, "#5fe8ff"],
        ["CH 03  TRADE", 0.74, "#ffbd5c"],
        ["CH 04  RESCUE", 0.38, "#ff5d70"],
      ];
      for (let i = 0; i < rows.length; i++) {
        const yy = 40 + i * 28;
        ctx.fillStyle = "#bfefff";
        ctx.font = "bold 11px Consolas, monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(rows[i][0], 16, yy);
        paintBar(ctx, 154, yy + 3, 112, 8, rows[i][1], rows[i][2]);
        ctx.fillStyle = rows[i][2];
        ctx.fillRect(280, yy + 3, 24, 8);
      }
      ctx.fillStyle = "#5fe8ff";
      ctx.font = "bold 11px Consolas, monospace";
      ctx.fillText("CARGO BAYS", 16, 160);
      for (let i = 0; i < 8; i++) {
        const filled = i < 5;
        ctx.fillStyle = filled ? "rgba(95,232,255,0.72)" : "rgba(95,232,255,0.16)";
        ctx.fillRect(110 + i * 24, 158, 18, 15);
        ctx.strokeStyle = "rgba(95,232,255,0.55)";
        ctx.strokeRect(110.5 + i * 24, 158.5, 17, 14);
      }
    }
  }

  function clamp01B(v) {
    const n = Number(v);
    if (!isFinite(n)) return 0;
    return n < 0 ? 0 : (n > 1 ? 1 : n);
  }

  function shieldStatusForB(frac) {
    const f = clamp01B(frac);
    if (f < 0.25) return { label: "CRITICAL", color: BCOL.red };
    if (f < 0.5) return { label: "LOW POWER", color: BCOL.amber };
    return { label: "NOMINAL", color: BCOL.green };
  }

  function hudNum(v, def) {
    const n = Number(v);
    return isFinite(n) ? n : def;
  }

  function bText(ctx, txt, x, y, size, color, align, weight, glow) {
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

  function bFit(ctx, txt, maxW, startSize, minSize, weight) {
    let size = startSize;
    const min = minSize || 14;
    const fontOf = function (s) {
      return (weight || "bold") + " " + s + "px Consolas, monospace";
    };
    ctx.font = fontOf(size);
    while (size > min && ctx.measureText(String(txt)).width > maxW) {
      size -= 2;
      ctx.font = fontOf(size);
    }
    return size;
  }

  function bFrame(ctx, w, h, title, sub, accent) {
    const P = accent || BCOL.cyan;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#06131c");
    g.addColorStop(1, "#02070b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const rad = ctx.createRadialGradient(w * 0.5, h * 0.55, 12, w * 0.5, h * 0.55, w * 0.62);
    rad.addColorStop(0, hexA(P, 0.12));
    rad.addColorStop(0.6, hexA(P, 0.03));
    rad.addColorStop(1, "rgba(0,0,0,0.42)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = hexA(P, 0.07);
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
    ctx.fillStyle = "rgba(0,0,0,0.1)";
    for (let y = 38; y < h; y += 3) ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = hexA(P, 0.13);
    ctx.fillRect(0, 0, w, 34);
    ctx.fillStyle = hexA(P, 0.9);
    ctx.fillRect(0, 34, w, 2.5);
    ctx.strokeStyle = hexA(P, 0.72);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(22, 39);
    ctx.lineTo(w - 22, 39);
    ctx.stroke();
    bText(ctx, title, 22, 18, 19, P, "left", "bold", 6);
    bText(ctx, sub, w - 22, 18, 12, hexA(P, 0.72), "right", "bold", 3);
    ctx.strokeStyle = hexA(P, 0.58);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.strokeStyle = hexA(P, 0.18);
    ctx.lineWidth = 1;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    const corners = [[8, 8, 1, 1], [w - 8, 8, -1, 1], [8, h - 8, 1, -1], [w - 8, h - 8, -1, -1]];
    ctx.strokeStyle = hexA(P, 0.9);
    ctx.lineWidth = 2;
    for (let i = 0; i < corners.length; i++) {
      const k = corners[i];
      ctx.beginPath();
      ctx.moveTo(k[0] + k[2] * 10, k[1]);
      ctx.lineTo(k[0], k[1]);
      ctx.lineTo(k[0], k[1] + k[3] * 10);
      ctx.stroke();
    }
  }

  function bCell(ctx, x, y, w, h, accent, title, tag) {
    ctx.save();
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = hexA(accent, 0.06);
    ctx.fill();
    ctx.strokeStyle = hexA(accent, 0.38);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = hexA(accent, 0.88);
    ctx.fillRect(x + 2, y + 12, 4, Math.min(26, h * 0.16));
    ctx.fillStyle = hexA(accent, 0.2);
    ctx.fillRect(x + 14, y + 34, w - 28, 1.5);
    bText(ctx, title, x + 14, y + 19, 17, accent, "left", "bold", 5);
    if (tag) bText(ctx, tag, x + w - 14, y + 19, 12, hexA(accent, 0.72), "right", "bold", 2);
    ctx.restore();
  }

  function bSegBar(ctx, x, y, w, h, frac, color, segs) {
    const n = Math.max(1, segs || 18);
    const gap = n > 18 ? 2 : 3;
    const cw = (w - gap * (n - 1)) / n;
    const f = clamp01B(frac);
    const lit = Math.round(f * n);
    for (let i = 0; i < n; i++) {
      const px = x + i * (cw + gap);
      const on = i < lit;
      roundRect(ctx, px, y, cw, h, 3);
      ctx.fillStyle = on ? hexA(color, 0.86) : hexA(color, 0.1);
      ctx.fill();
      ctx.strokeStyle = hexA(color, on ? 0.94 : 0.28);
      ctx.lineWidth = 1;
      ctx.stroke();
      if (on) {
        ctx.fillStyle = "rgba(255,255,255,0.22)";
        ctx.fillRect(px + 2, y + 2, Math.max(1, cw - 4), 2);
      }
    }
  }

  function bPips(ctx, x, y, w, h, lit, total, color) {
    const n = Math.max(1, total || 10);
    const gap = 3;
    const cw = (w - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const px = x + i * (cw + gap);
      const on = i < lit;
      roundRect(ctx, px, y, cw, h, 3);
      ctx.fillStyle = on ? hexA(color, 0.88) : hexA(color, 0.1);
      ctx.fill();
      ctx.strokeStyle = hexA(color, on ? 0.95 : 0.3);
      ctx.lineWidth = 1;
      ctx.stroke();
      if (on) {
        ctx.fillStyle = "rgba(255,255,255,0.25)";
        ctx.fillRect(px + 2, y + 2, cw - 4, 2);
      }
    }
  }

  function paintLivePfd(ctx, w, h, d) {
    d = d || {};
    const CY = BCOL.cyan, AM = BCOL.amber;
    bFrame(ctx, w, h, "FLIGHT // CORE", "SHIP-B TELEMETRY", CY);
    const X = 14, GAP = 10;
    const cw = (w - X * 2 - GAP * 2) / 3;
    const y = 44, ch = h - y - 12;
    const x1 = X, x2 = X + cw + GAP, x3 = X + (cw + GAP) * 2;

    const speed = Math.round(hudNum(d.speed, 0));
    const speedMax = Math.max(1, hudNum(d.speedMax, 60));
    const speedFrac = clamp01B(d.speedFrac != null ? d.speedFrac : Math.abs(speed) / speedMax);
    const mode = d.speedMode ? String(d.speedMode) : "THR";
    const boost = /[×xX]/.test(mode);
    const spCol = boost ? AM : CY;
    bCell(ctx, x1, y, cw, ch, spCol, "SPEED", boost ? "BOOST" : "THR");
    const spText = String(speed);
    const spSize = bFit(ctx, spText, 160, 68, 34, "bold");
    ctx.font = "bold " + spSize + "px Consolas, monospace";
    const spW = ctx.measureText(spText).width;
    bText(ctx, spText, x1 + 14, y + 82, spSize, spCol, "left", "bold", 12);
    bText(ctx, "M/S", x1 + 14 + spW + 8, y + 96, 18, hexA(spCol, 0.9), "left", "bold", 5);
    bSegBar(ctx, x1 + 14, y + 136, cw - 28, 14, speedFrac, spCol, 24);
    roundRect(ctx, x1 + 14, y + 162, 62, 22, 6);
    ctx.fillStyle = hexA(spCol, boost ? 0.26 : 0.12);
    ctx.fill();
    ctx.strokeStyle = hexA(spCol, 0.88);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    bText(ctx, mode, x1 + 45, y + 173, 13, spCol, "center", "bold", boost ? 7 : 3);
    bText(ctx, "MAX " + Math.round(speedMax), x1 + cw - 14, y + 173, 12, hexA(spCol, 0.72), "right", "bold", 0);

    const shieldMax = Math.max(1, hudNum(d.shieldMax, 100));
    const shield = Math.max(0, Math.round(hudNum(d.shield, shieldMax)));
    const shieldFrac = clamp01B(d.shieldFrac != null ? d.shieldFrac : shield / shieldMax);
    const st = shieldStatusForB(shieldFrac);
    const statusCol = st.color;
    const statusLabel = d.shieldStatus ? String(d.shieldStatus) : st.label;
    bCell(ctx, x2, y, cw, ch, statusCol, "SHIELD", "DEF");
    const shText = String(shield);
    const shSize = bFit(ctx, shText, 156, 68, 34, "bold");
    ctx.font = "bold " + shSize + "px Consolas, monospace";
    const shW = ctx.measureText(shText).width;
    bText(ctx, shText, x2 + 14, y + 82, shSize, statusCol, "left", "bold", 12);
    bText(ctx, "SHD", x2 + 14 + shW + 8, y + 96, 16, hexA(statusCol, 0.9), "left", "bold", 5);
    bSegBar(ctx, x2 + 14, y + 136, cw - 28, 14, shieldFrac, statusCol, 24);
    const stSize = bFit(ctx, statusLabel, 96, 13, 10, "bold");
    bText(ctx, statusLabel, x2 + 14, y + 173, stSize, statusCol, "left", "bold", 4);
    const pct = Math.round(shieldFrac * 100);
    bText(ctx, pct + "% INTEGRITY", x2 + cw - 14, y + 173, 11, hexA(statusCol, 0.8), "right", "bold", 0);

    const fuel = Math.max(0, Math.min(100, Math.round(hudNum(d.fuel, 100))));
    const fuelFrac = clamp01B(d.fuelFrac != null ? d.fuelFrac : fuel / 100);
    const lowFuel = fuelFrac < 0.2;
    const fuelCol = lowFuel ? BCOL.red : AM;
    bCell(ctx, x3, y, cw, ch, fuelCol, "FUEL", lowFuel ? "LOW" : "PWR");
    const fText = String(fuel);
    const fSize = bFit(ctx, fText, 172, 68, 34, "bold");
    ctx.font = "bold " + fSize + "px Consolas, monospace";
    const fW = ctx.measureText(fText).width;
    bText(ctx, fText, x3 + 14, y + 82, fSize, fuelCol, "left", "bold", 12);
    bText(ctx, "%", x3 + 14 + fW + 8, y + 96, 22, hexA(fuelCol, 0.9), "left", "bold", 5);
    bSegBar(ctx, x3 + 14, y + 136, cw - 28, 14, fuelFrac, fuelCol, 24);
    bText(ctx, lowFuel ? "LOW FUEL" : "FEED OK", x3 + 14, y + 173, 13, fuelCol, "left", "bold", 4);
    bText(ctx, "TANK " + fuel + "/100", x3 + cw - 14, y + 173, 11, hexA(fuelCol, 0.72), "right", "bold", 0);
  }

  function paintLiveNav(ctx, w, h, d) {
    d = d || {};
    const CY = BCOL.cyan, GR = BCOL.green, AM = BCOL.amber;
    bFrame(ctx, w, h, "NAV // SECTOR", "SHIP-B TELEMETRY", CY);
    const X = 14, GAP = 10, y = 44;
    const cwL = 232, cwR = w - X * 2 - GAP - cwL;
    const ch = h - y - 12;
    const xL = X, xR = X + cwL + GAP;

    const heading = ((Math.round(hudNum(d.heading, 0)) % 360) + 360) % 360;
    const headingText = d.headingText ? String(d.headingText) : String(heading).padStart(3, "0") + "°";
    const sector = d.sector == null ? "0,0" : String(d.sector);

    bCell(ctx, xL, y, cwL, ch, CY, "SECTOR DIAL", "NAV");
    const cx = xL + cwL * 0.5, cy = y + 122, r = 46;
    ctx.save();
    ctx.fillStyle = hexA(CY, 0.05);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexA(CY, 0.85);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = hexA(CY, 0.26);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = hexA(CY, 0.55);
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 24; i++) {
      const a = -Math.PI / 2 + (i / 24) * Math.PI * 2;
      const r1 = r - 1.5, r2 = r - (i % 6 === 0 ? 11 : 7);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    const card = [["N", 0, -1], ["E", 1, 0], ["S", 0, 1], ["W", -1, 0]];
    for (let i = 0; i < card.length; i++) {
      bText(ctx, card[i][0], cx + card[i][1] * 62, cy + card[i][2] * 62, 12, hexA(CY, 0.78), "center", "bold", 0);
    }
    ctx.translate(cx, cy);
    ctx.rotate(heading * Math.PI / 180);
    ctx.strokeStyle = AM;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(0, -r * 0.62);
    ctx.stroke();
    ctx.fillStyle = AM;
    ctx.shadowColor = AM;
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.8);
    ctx.lineTo(-7, -r * 0.5);
    ctx.lineTo(7, -r * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = CY;
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = BCOL.ink;
    ctx.beginPath();
    ctx.arc(0, 0, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    bCell(ctx, xR, y, cwR, ch, CY, "SECTOR", "COORD");
    bText(ctx, "COORDINATES", xR + 14, y + 58, 12, hexA(CY, 0.62), "left", "bold", 0);
    const secSize = bFit(ctx, sector, cwR - 28, 52, 24, "bold");
    bText(ctx, sector, xR + 14, y + 96, secSize, GR, "left", "bold", 9);
    ctx.fillStyle = hexA(CY, 0.22);
    ctx.fillRect(xR + 14, y + 122, cwR - 28, 1.5);
    bText(ctx, "BEARING", xR + 14, y + 144, 12, hexA(CY, 0.65), "left", "bold", 0);
    const hdgSize = bFit(ctx, headingText, 132, 38, 22, "bold");
    bText(ctx, headingText, xR + cwR - 14, y + 144, hdgSize, AM, "right", "bold", 8);
    bText(ctx, "STAR REF // TRUE", xR + 14, y + 176, 11, hexA(CY, 0.52), "left", "bold", 0);
    bText(ctx, "LOCK", xR + cwR - 14, y + 176, 11, hexA(GR, 0.7), "right", "bold", 0);
  }

  function paintLiveTac(ctx, w, h, d) {
    d = d || {};
    const CY = BCOL.cyan, GR = BCOL.green, AM = BCOL.amber;
    bFrame(ctx, w, h, "TACTICAL // LOG", "SHIP-B TELEMETRY", AM);
    const X = 14, GAP = 10, y = 44;
    const cw = (w - X * 2 - GAP) / 2;
    const ch = h - y - 12;
    const x1 = X, x2 = X + cw + GAP;

    const kills = Math.max(0, Math.floor(hudNum(d.kills, 0)));
    const lit = Math.min(kills, 10);
    bCell(ctx, x1, y, cw, ch, GR, "KILLS", "CTR");
    const kText = String(kills);
    const kSize = bFit(ctx, kText, 158, 64, 30, "bold");
    ctx.font = "bold " + kSize + "px Consolas, monospace";
    const kW = ctx.measureText(kText).width;
    bText(ctx, kText, x1 + 14, y + 74, kSize, GR, "left", "bold", 11);
    bText(ctx, "FRG", x1 + 14 + kW + 8, y + 88, 16, hexA(GR, 0.9), "left", "bold", 5);
    bText(ctx, "CONFIRMED", x1 + 14, y + 108, 11, hexA(GR, 0.56), "left", "bold", 0);
    bPips(ctx, x1 + 14, y + 122, cw - 28, 20, lit, 10, GR);
    bText(ctx, "FRG TRACK // " + lit + " OF 10", x1 + 14, y + 172, 11, hexA(GR, 0.66), "left", "bold", 0);

    const credits = Math.round(hudNum(d.credits, 1000));
    bCell(ctx, x2, y, cw, ch, CY, "CREDITS", "FIN");
    const crText = String(credits);
    const crSize = bFit(ctx, crText, 176, 60, 28, "bold");
    ctx.font = "bold " + crSize + "px Consolas, monospace";
    const crW = ctx.measureText(crText).width;
    bText(ctx, crText, x2 + 14, y + 74, crSize, CY, "left", "bold", 11);
    bText(ctx, "CR", x2 + 14 + crW + 8, y + 88, 16, hexA(CY, 0.9), "left", "bold", 5);
    bText(ctx, "AVAILABLE FUNDS", x2 + 14, y + 108, 11, hexA(CY, 0.56), "left", "bold", 0);

    const nBars = 7, bGap = 5;
    const wB = cw - 28;
    const bW = (wB - bGap * (nBars - 1)) / nBars;
    const baseY = y + 160;
    ctx.fillStyle = hexA(CY, 0.22);
    ctx.fillRect(x2 + 14, baseY + 2, wB, 1.5);
    for (let i = 0; i < nBars; i++) {
      const bx = x2 + 14 + i * (bW + bGap);
      const v = Math.abs(Math.sin((Math.abs(credits) % 997) * 0.017 + i * 1.73));
      const bh = 8 + Math.round(v * 30);
      const col = i % 3 === 2 ? AM : CY;
      ctx.fillStyle = hexA(col, 0.12);
      ctx.fillRect(bx, baseY - 38, bW, 38);
      ctx.fillStyle = hexA(col, 0.86);
      ctx.fillRect(bx, baseY - bh, bW, bh);
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillRect(bx, baseY - bh, bW, 2);
    }
    bText(ctx, "BANK LINK // LIVE", x2 + 14, y + 176, 11, hexA(CY, 0.62), "left", "bold", 0);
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

  function addScreen(parent, texture, w, h, frameMaterial, x, y, z, rx, ry, rz, accentMaterial) {
    const group = new THREE.Group();
    addBox(group, w + 0.07, h + 0.055, 0.026, frameMaterial, 0, 0, 0);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    face.position.z = 0.021;
    group.add(face);
    if (accentMaterial) {
      addBox(group, w * 0.96, 0.008, 0.01, accentMaterial, 0, -h / 2 - 0.05, 0.018);
    }
    group.position.set(x, y, z);
    group.rotation.set(rx || 0, ry || 0, rz || 0);
    parent.add(group);
    return group;
  }

  function makeMaterials() {
    return {
      hull: new THREE.MeshStandardMaterial({ color: 0x2a3646, metalness: 0.86, roughness: 0.3 }),
      hullMid: new THREE.MeshStandardMaterial({ color: 0x1a2533, metalness: 0.82, roughness: 0.36 }),
      hullDark: new THREE.MeshStandardMaterial({ color: 0x0c131c, metalness: 0.72, roughness: 0.46 }),
      panel: new THREE.MeshStandardMaterial({ color: 0x0a1018, metalness: 0.42, roughness: 0.58 }),
      panelSoft: new THREE.MeshStandardMaterial({ color: 0x111a25, metalness: 0.35, roughness: 0.66 }),
      frame: new THREE.MeshStandardMaterial({ color: 0x1b2634, metalness: 0.9, roughness: 0.25 }),
      trim: new THREE.MeshStandardMaterial({ color: 0xc7d6e8, metalness: 0.96, roughness: 0.2 }),
      trimDark: new THREE.MeshStandardMaterial({ color: 0x3d4d63, metalness: 0.9, roughness: 0.3 }),
      wing: new THREE.MeshStandardMaterial({ color: 0x202c3c, metalness: 0.86, roughness: 0.32, side: THREE.DoubleSide }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0x8fd8ff,
        metalness: 0.1,
        roughness: 0.04,
        transparent: true,
        opacity: 0.05,
        depthWrite: false,
        side: THREE.BackSide,
      }),
      glowCyan: new THREE.MeshBasicMaterial({ color: 0x5fe8ff, toneMapped: false }),
      glowSoft: new THREE.MeshBasicMaterial({ color: 0x1d7f9f, toneMapped: false }),
      glowAmber: new THREE.MeshBasicMaterial({ color: 0xffb454, toneMapped: false }),
      glowRed: new THREE.MeshBasicMaterial({ color: 0xff5d70, toneMapped: false }),
      glowGreen: new THREE.MeshBasicMaterial({ color: 0x72ffc0, toneMapped: false }),
      engine: new THREE.MeshBasicMaterial({ color: 0x666666, toneMapped: false }),
    };
  }

  class ShipB
  {
    constructor(options = {})
    {
      this.SHIELDMAX = options.SHIELDMAX ?? 100;

      const GJ = (typeof window !== "undefined" && window.GJ) ? window.GJ : (root && root.GJ) || null;
      const CargoA = (GJ && GJ.get("CargoA")) || (root && root.CargoA);
      this.cargo = new CargoA();

      this.shield = options.shield ?? this.SHIELDMAX;
      this.fuel = options.fuel ?? 100;

      this.speed = options.speed ?? 0;
      this.maxSpeed = options.maxSpeed ?? 60;
      this.minSpeed = options.minSpeed ?? -20;

      this.angVel = options.angVel ?? { pitch: 0, yaw: 0, roll: 0 };

      this.THR = options.THR ?? {
        accel: 6,
        brake: 0.3,
        drag: 0.1,
      };

      this.ROT = options.ROT ?? {
        accel: 3.2,
        damping: 2.6,
        maxPitch: 1.2,
        maxYaw: 1.1,
        maxRoll: 1.6,
      };

      this.TUNING = options.TUNING ?? {
        fuel_rate: 0.0015,
        fuel_hyper: 2,
        fuel_hyper_min: 5,
      };

      const Settings = (GJ && GJ.get("Settings")) || (root && root.Settings);
      if (Settings && !Settings.isSpawnEnemies) {
        this.TUNING.fuel_rate = 0;
      }

      this.load();
    }

    load()
    {
    }

    save()
    {
    }

    reset()
    {
      this.speed = 0;
      this.shield = this.SHIELDMAX;
      this.fuel = 100;
      this.angVel.pitch = 0;
      this.angVel.yaw = 0;
      this.angVel.roll = 0;
    }

    tradeOn(star, credits)
    {
      const GJ = (typeof window !== "undefined" && window.GJ) ? window.GJ : (root && root.GJ) || null;
      const TRADE = (GJ && GJ.get("TRADE")) || (root && root.TRADE);
      if (!TRADE) return;
      TRADE.introStation();
      TRADE.dock(this.cargo, credits);
    }

    tradeOut()
    {
      const GJ = (typeof window !== "undefined" && window.GJ) ? window.GJ : (root && root.GJ) || null;
      const TRADE = (GJ && GJ.get("TRADE")) || (root && root.TRADE);
      if (!TRADE) return;
      this.credits = TRADE.getCredits();
      TRADE.undock();
    }

    makePlayerShip()
    {
      const self = this;
      const group = new THREE.Group();
      group.name = "ShipB_player";
      const mats = makeMaterials();

      const dashGroup = new THREE.Group();
      dashGroup.name = "ShipB_dash";
      group.add(dashGroup);

      const dashShape = new THREE.Shape();
      dashShape.moveTo(-2.15, -1.0);
      dashShape.lineTo(-2.15, -0.62);
      dashShape.quadraticCurveTo(-1.35, -0.55, -0.78, -0.45);
      dashShape.quadraticCurveTo(-0.38, -0.40, 0, -0.40);
      dashShape.quadraticCurveTo(0.38, -0.40, 0.78, -0.45);
      dashShape.quadraticCurveTo(1.35, -0.55, 2.15, -0.62);
      dashShape.lineTo(2.15, -1.0);
      dashShape.closePath();

      const dashGeo = new THREE.ExtrudeGeometry(dashShape, {
        depth: 0.46,
        bevelEnabled: true,
        bevelThickness: 0.022,
        bevelSize: 0.022,
        bevelSegments: 2,
        curveSegments: 18,
      });
      dashGeo.translate(0, 0, -1.79);
      dashGroup.add(new THREE.Mesh(dashGeo, mats.panel));

      addBox(dashGroup, 1.95, 0.035, 0.22, mats.hullMid, 0, -0.415, -1.36);

      addTube(dashGroup, [
        [-2.02, -0.585, -1.335],
        [-1.35, -0.505, -1.35],
        [-0.78, -0.405, -1.36],
        [-0.38, -0.35, -1.365],
        [0, -0.345, -1.365],
        [0.38, -0.35, -1.365],
        [0.78, -0.405, -1.36],
        [1.35, -0.505, -1.35],
        [2.02, -0.585, -1.335],
      ], 0.024, mats.hull, 36, 6);

      addTube(dashGroup, [
        [-1.28, -0.505, -1.327],
        [-0.8, -0.435, -1.337],
        [-0.38, -0.392, -1.342],
        [0, -0.388, -1.342],
        [0.38, -0.392, -1.342],
        [0.8, -0.435, -1.337],
        [1.28, -0.505, -1.327],
      ], 0.009, mats.glowCyan, 32, 5);

      const livePfd = makeDynamicTexture(768, 256, paintLivePfd);
      const liveNav = makeDynamicTexture(512, 256, paintLiveNav);
      const liveTac = makeDynamicTexture(512, 256, paintLiveTac);
      const shieldMaxInit = self.SHIELDMAX > 0 ? self.SHIELDMAX : 100;
      const shieldFracInit = clamp01B(self.shield / shieldMaxInit);
      const initialHud = {
        speed: self.speed,
        speedMax: self.maxSpeed,
        speedFrac: clamp01B(Math.abs(self.speed) / Math.max(1, self.maxSpeed)),
        speedMode: "THR",
        shield: self.shield,
        shieldMax: self.SHIELDMAX,
        shieldFrac: shieldFracInit,
        shieldStatus: shieldStatusForB(shieldFracInit).label,
        fuel: self.fuel,
        fuelFrac: clamp01B(self.fuel / 100),
        credits: 1000,
        kills: 0,
        sector: "0,0",
        heading: 0,
        headingText: "000°",
      };
      livePfd.redraw(initialHud);
      liveNav.redraw(initialHud);
      liveTac.redraw(initialHud);
      const auxLeftTex = makeTexture(320, 180, function (ctx, w, h) {
        paintAux(ctx, w, h, "THRUST VECTOR", "#5fe8ff", 0);
      });
      const auxRightTex = makeTexture(320, 180, function (ctx, w, h) {
        paintAux(ctx, w, h, "COMMS // CARGO", "#ffb454", 1);
      });

      addScreen(dashGroup, livePfd.texture, 0.82, 0.28, mats.frame, 0, -0.575, -1.20, -0.42, 0, 0, mats.glowCyan);
      addScreen(dashGroup, liveNav.texture, 0.54, 0.27, mats.frame, -0.82, -0.59, -1.18, -0.42, 0.30, 0.04, mats.glowCyan);
      addScreen(dashGroup, liveTac.texture, 0.54, 0.27, mats.frame, 0.82, -0.59, -1.18, -0.42, -0.30, -0.04, mats.glowAmber);

      for (let i = 0; i < 6; i++) {
        const x = 0.78 + i * 0.06;
        const led = i % 3 === 0 ? mats.glowAmber : (i % 3 === 1 ? mats.glowCyan : mats.glowGreen);
        addBox(dashGroup, 0.026, 0.014, 0.012, led, x, -0.79, -1.285);
        addBox(dashGroup, 0.026, 0.014, 0.012, led, -x, -0.79, -1.285);
      }

      for (let s = -1; s <= 1; s += 2) {
        for (let j = 0; j < 3; j++) {
          addBox(dashGroup, 0.34, 0.012, 0.01, mats.hullDark, s * 1.38, -0.80 - j * 0.035, -1.285);
        }
        addBox(dashGroup, 0.045, 0.18, 0.045, mats.trimDark, s * 1.93, -0.76, -1.28, 0, 0, s * 0.08);
      }

      const buildSideConsole = (side, texture) => {
        const g = new THREE.Group();
        g.position.set(side * 1.25, -0.82, -0.98);
        g.rotation.y = -side * 0.66;
        dashGroup.add(g);
        addBox(g, 0.5, 0.11, 0.52, mats.hullDark, 0, 0, 0);
        addBox(g, 0.46, 0.04, 0.46, mats.hullMid, 0, 0.07, -0.01);
        addScreen(g, texture, 0.34, 0.19, mats.frame, 0, 0.135, -0.04, -0.58, 0, 0, side < 0 ? mats.glowCyan : mats.glowAmber);
        addBox(g, 0.38, 0.018, 0.07, mats.trimDark, 0, 0.13, 0.19);
        for (let i = 0; i < 4; i++) {
          const buttonMat = i === 0 ? mats.glowAmber : (i % 2 ? mats.glowCyan : mats.glowSoft);
          addBox(g, 0.035, 0.018, 0.028, buttonMat, -0.12 + i * 0.08, 0.135, 0.20, -0.3, 0, 0);
        }
        return g;
      };
      buildSideConsole(-1, auxLeftTex);
      buildSideConsole(1, auxRightTex);

      addCyl(dashGroup, 0.024, 0.03, 0.24, 8, mats.trimDark, -1.02, -0.70, -0.86, 0.28, 0, 0.22);
      addBox(dashGroup, 0.075, 0.06, 0.11, mats.hullDark, -1.06, -0.575, -0.9, 0.28, 0, 0.22);
      addBox(dashGroup, 0.022, 0.016, 0.03, mats.glowCyan, -1.075, -0.54, -0.925, 0.28, 0, 0.22);

      addCyl(dashGroup, 0.042, 0.05, 0.07, 10, mats.hullDark, 1.05, -0.74, -0.88);
      addCyl(dashGroup, 0.018, 0.024, 0.22, 8, mats.trimDark, 1.05, -0.63, -0.90, 0.18, 0, -0.12);
      addSphere(dashGroup, 0.052, 12, 10, mats.hullMid, 1.02, -0.52, -0.92);
      addSphere(dashGroup, 0.02, 8, 8, mats.glowAmber, 1.02, -0.50, -0.95);

      const canopyGroup = new THREE.Group();
      canopyGroup.name = "ShipB_canopy";
      group.add(canopyGroup);

      const glass = new THREE.Mesh(new THREE.SphereGeometry(3.6, 32, 18), mats.glass);
      glass.position.set(0, -0.05, 0.35);
      glass.renderOrder = 5;
      canopyGroup.add(glass);

      for (let s = -1; s <= 1; s += 2) {
        addTube(canopyGroup, [
          [s * 1.62, -0.55, -1.25],
          [s * 1.55, -0.15, -1.46],
          [s * 1.48, 0.35, -1.72],
          [s * 1.32, 0.80, -1.95],
          [s * 1.18, 1.05, -2.04],
        ], 0.045, mats.frame, 24, 7);
        addTube(canopyGroup, [
          [s * 1.60, -0.48, -1.29],
          [s * 1.52, -0.11, -1.49],
          [s * 1.45, 0.37, -1.75],
          [s * 1.29, 0.80, -1.98],
          [s * 1.15, 1.03, -2.07],
        ], 0.012, mats.glowSoft, 20, 5);
        addTube(canopyGroup, [
          [s * 1.66, -0.62, -1.32],
          [s * 1.88, -0.52, -1.05],
          [s * 2.06, -0.48, -0.62],
        ], 0.052, mats.hullMid, 16, 6);
      }

      addTube(canopyGroup, [
        [-1.18, 1.05, -2.04],
        [-0.64, 1.24, -2.14],
        [0, 1.33, -2.18],
        [0.64, 1.24, -2.14],
        [1.18, 1.05, -2.04],
      ], 0.04, mats.frame, 28, 7);
      addTube(canopyGroup, [
        [-0.95, 1.0, -2.07],
        [-0.52, 1.14, -2.13],
        [0, 1.20, -2.15],
        [0.52, 1.14, -2.13],
        [0.95, 1.0, -2.07],
      ], 0.011, mats.glowCyan, 24, 5);
      addBox(canopyGroup, 0.16, 0.035, 0.08, mats.hullDark, 0, 1.29, -2.15);
      addBox(canopyGroup, 0.06, 0.016, 0.02, mats.glowAmber, 0, 1.26, -2.09);

      const wingShape = new THREE.Shape();
      wingShape.moveTo(0.0, 0.10);
      wingShape.lineTo(2.75, -0.35);
      wingShape.lineTo(3.10, -1.05);
      wingShape.lineTo(1.40, -1.44);
      wingShape.lineTo(0.05, -1.02);
      wingShape.closePath();
      const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.07,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
        curveSegments: 4,
      });
      wingGeo.rotateX(Math.PI / 2);
      wingGeo.computeVertexNormals();

      const wingRGroup = new THREE.Group();
      wingRGroup.name = "ShipB_wing_R";
      wingRGroup.position.set(1.55, -0.42, -1.65);
      wingRGroup.rotation.z = -0.04;
      group.add(wingRGroup);
      const wingLGroup = new THREE.Group();
      wingLGroup.name = "ShipB_wing_L";
      wingLGroup.position.set(-1.55, -0.42, -1.65);
      wingLGroup.rotation.z = 0.04;
      group.add(wingLGroup);

      const wingRMesh = new THREE.Mesh(wingGeo, mats.wing);
      wingRGroup.add(wingRMesh);
      const wingLMesh = new THREE.Mesh(wingGeo, mats.wing);
      wingLMesh.scale.x = -1;
      wingLGroup.add(wingLMesh);

      const decorateWing = (wing, side) => {
        addTube(wing, [
          [0.12 * side, 0.03, 0.04],
          [1.25 * side, 0.03, -0.20],
          [2.72 * side, 0.03, -0.42],
        ], 0.014, mats.glowCyan, 20, 5);
        addBox(wing, 1.1, 0.02, 0.32, mats.hullMid, 1.35 * side, 0.012, -0.66, 0, -0.14 * side, 0);
        addBox(wing, 0.55, 0.016, 0.14, mats.hullDark, 1.82 * side, 0.022, -0.84, 0, -0.2 * side, 0);
        addSphere(wing, 0.04, 8, 8, mats.glowRed, 2.98 * side, 0.045, -0.94);
        addCyl(wing, 0.04, 0.055, 1.15, 12, mats.trimDark, 1.45 * side, 0.04, -0.88, Math.PI / 2, 0, 0);
        addTorus(wing, 0.062, 0.015, 8, 16, mats.trim, 1.45 * side, 0.04, -1.42);
        addTorus(wing, 0.058, 0.012, 8, 16, mats.trimDark, 1.45 * side, 0.04, -1.08);
      };
      decorateWing(wingRGroup, 1);
      decorateWing(wingLGroup, -1);

      const muzzleMatL = new THREE.MeshBasicMaterial({
        color: 0x66eaff,
        toneMapped: false,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const muzzleMatR = muzzleMatL.clone();
      const muzzleL = addSphere(wingLGroup, 0.09, 12, 10, muzzleMatL, -1.45, 0.04, -1.53);
      const muzzleR = addSphere(wingRGroup, 0.09, 12, 10, muzzleMatR, 1.45, 0.04, -1.53);

      const buildEngine = (side) => {
        const g = new THREE.Group();
        g.name = side < 0 ? "ShipB_engine_L" : "ShipB_engine_R";
        g.position.set(side * 1.72, -0.30, -1.60);
        group.add(g);
        addBox(g, 0.20, 0.07, 0.55, mats.hullDark, -side * 0.18, -0.15, -0.32);
        addCyl(g, 0.14, 0.21, 1.15, 18, mats.hullMid, 0, 0, -0.58, Math.PI / 2, 0, 0);
        addTorus(g, 0.137, 0.026, 8, 20, mats.trim, 0, 0, 0.015);
        addTorus(g, 0.19, 0.018, 8, 20, mats.trimDark, 0, 0, -0.98);
        addBox(g, 0.028, 0.016, 0.42, mats.glowSoft, side * 0.095, 0.135, -0.42, 0, 0, side * 0.28);
        addBox(g, 0.02, 0.012, 0.24, mats.glowCyan, side * 0.175, 0.03, -0.55);
        const glow = addCyl(g, 0.115, 0.095, 0.035, 20, mats.engine, 0, 0, 0.03, Math.PI / 2, 0, 0);
        addSphere(g, 0.055, 12, 10, mats.engine, 0, 0, 0.062);
        return { group: g, engine: glow };
      };
      const engL = buildEngine(-1);
      const engR = buildEngine(1);

      group.userData.engines = [engL.engine, engR.engine];
      group.userData.muzzles = [muzzleL, muzzleR];
      group.userData.parts = [
        { id: "dash", label: "dashboard", desc: "приборная панель и консоли", obj: dashGroup },
        { id: "canopy", label: "canopy", desc: "фонарь и рама кабины", obj: canopyGroup },
        { id: "wingL", label: "wing L", desc: "левое крыло", obj: wingLGroup },
        { id: "wingR", label: "wing R", desc: "правое крыло", obj: wingRGroup },
        { id: "eng1", label: "engine L", desc: "левый двигатель", obj: engL.group },
        { id: "eng2", label: "engine R", desc: "правый двигатель", obj: engR.group },
        { id: "muzzle1", label: "muzzle L", desc: "дуло левой пушки", obj: muzzleL },
        { id: "muzzle2", label: "muzzle R", desc: "дуло правой пушки", obj: muzzleR },
      ];
      group.userData.shipModel = "ship-b.js";

      const HUD_THROTTLE_MS = 70;
      let hudTimer = 0, hudPending = null, hudLastAt = -1e9;
      const hudKeys = { pfd: "", nav: "", tac: "" };
      function normalizeHudData(src) {
        src = src || {};
        const speedMax = Math.max(1, hudNum(src.speedMax, self.maxSpeed || 60));
        const speed = hudNum(src.speed, 0);
        const shieldMax = Math.max(1, hudNum(src.shieldMax, self.SHIELDMAX || 100));
        const shield = Math.max(0, hudNum(src.shield, shieldMax));
        const shieldFrac = clamp01B(src.shieldFrac != null ? src.shieldFrac : shield / shieldMax);
        const fuel = Math.max(0, Math.min(100, hudNum(src.fuel, 100)));
        const headingRaw = Math.round(hudNum(src.heading, 0));
        const heading = ((headingRaw % 360) + 360) % 360;
        return {
          speed: speed,
          speedMax: speedMax,
          speedFrac: clamp01B(src.speedFrac != null ? src.speedFrac : Math.abs(speed) / speedMax),
          speedMode: src.speedMode ? String(src.speedMode) : "THR",
          shield: shield,
          shieldMax: shieldMax,
          shieldFrac: shieldFrac,
          shieldStatus: src.shieldStatus ? String(src.shieldStatus) : shieldStatusForB(shieldFrac).label,
          fuel: fuel,
          fuelFrac: clamp01B(src.fuelFrac != null ? src.fuelFrac : fuel / 100),
          credits: Math.round(hudNum(src.credits, 1000)),
          kills: Math.max(0, Math.floor(hudNum(src.kills, 0))),
          sector: src.sector == null ? "0,0" : String(src.sector),
          heading: heading,
          headingText: src.headingText ? String(src.headingText) : String(heading).padStart(3, "0") + "°",
        };
      }
      function hudKeysFor(d) {
        return {
          pfd: [
            Math.round(d.speed), Math.round(d.speedFrac * 100), d.speedMode, Math.round(d.speedMax),
            Math.round(d.shield), Math.round(d.shieldFrac * 100), d.shieldStatus, Math.round(d.shieldMax),
            Math.round(d.fuel), Math.round(d.fuelFrac * 100),
          ].join("|"),
          nav: d.sector + "|" + d.heading + "|" + d.headingText,
          tac: d.kills + "|" + Math.round(d.credits),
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
        if (k.pfd !== hudKeys.pfd) { hudKeys.pfd = k.pfd; livePfd.redraw(d); }
        if (k.nav !== hudKeys.nav) { hudKeys.nav = k.nav; liveNav.redraw(d); }
        if (k.tac !== hudKeys.tac) { hudKeys.tac = k.tac; liveTac.redraw(d); }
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
      hudKeys.pfd = initHudKeys.pfd;
      hudKeys.nav = initHudKeys.nav;
      hudKeys.tac = initHudKeys.tac;
      group.userData.api = {
        setHudData: setHudData,
      };

      return group;
    }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = ShipB;
  }
  if (typeof window !== "undefined") {
    if (window.GJ && typeof window.GJ.export === "function") {
      window.GJ.export("ShipB", ShipB);
    } else {
      window.ShipB = ShipB;
    }
    if (window.ShipsMan && typeof window.ShipsMan.register === "function") {
      window.ShipsMan.register("ship-b.js", ShipB);
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
