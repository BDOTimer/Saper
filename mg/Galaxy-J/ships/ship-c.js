(function (root) {
  "use strict";

  const PI = Math.PI;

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

  function paintFrame(ctx, w, h, title, accent, sub) {
    const color = accent || "#2ff4ff";
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, "#11091d");
    gradient.addColorStop(0.55, "#070510");
    gradient.addColorStop(1, "#020108");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(47,244,255,0.055)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 26) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(255,47,159,0.10)";
    ctx.fillRect(0, 0, w, 26);
    ctx.fillStyle = color;
    ctx.fillRect(0, 25, w, 2);
    ctx.fillStyle = "rgba(255,47,159,0.65)";
    ctx.fillRect(w - 116, 25, 116, 2);

    ctx.fillStyle = color;
    ctx.font = "bold 14px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(title, 12, 13);

    if (sub) {
      ctx.fillStyle = "rgba(210,240,255,0.62)";
      ctx.font = "bold 9px Consolas, monospace";
      ctx.textAlign = "right";
      ctx.fillText(sub, w - 12, 13);
    }

    ctx.strokeStyle = "rgba(47,244,255,0.42)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    ctx.strokeStyle = "rgba(255,47,159,0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(5, 5, w - 10, h - 10);
  }

  function paintBar(ctx, x, y, w, h, frac, color, label) {
    ctx.fillStyle = "rgba(47,244,255,0.10)";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
    ctx.strokeStyle = "rgba(190,240,255,0.42)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    if (label) {
      ctx.fillStyle = "#d8f8ff";
      ctx.font = "bold 10px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(label, x, y - 3);
    }
  }

  function paintFlight(ctx, w, h) {
    paintFrame(ctx, w, h, "SHIP-C // NEURAL FLIGHT", "#2ff4ff", "CYBERPUNK DEEP SPACE");
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillStyle = "#ff2f9f";
    ctx.fillText("LINK 100%", w - 14, 12);

    paintBar(ctx, 18, 58, 20, 154, 0.82, "#2ff4ff", "THR");
    paintBar(ctx, 60, 58, 20, 154, 0.94, "#79ffb0", "SHD");
    paintBar(ctx, 102, 58, 20, 154, 0.61, "#ffb02e", "FUEL");
    ctx.fillStyle = "#d8f8ff";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("82", 23, 216);
    ctx.fillText("94", 65, 216);
    ctx.fillText("61", 107, 216);

    const hx = 150;
    const hy = 42;
    const hw = 330;
    const hh = 186;
    ctx.save();
    roundRect(ctx, hx, hy, hw, hh, 7);
    ctx.clip();
    const sky = ctx.createLinearGradient(0, hy, 0, hy + hh);
    sky.addColorStop(0, "#28113b");
    sky.addColorStop(0.5, "#0b1730");
    sky.addColorStop(1, "#02040b");
    ctx.fillStyle = sky;
    ctx.fillRect(hx, hy, hw, hh);
    ctx.strokeStyle = "rgba(255,47,159,0.18)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 16; i++) {
      const yy = hy + 16 + i * 11;
      ctx.beginPath();
      ctx.moveTo(hx, yy);
      ctx.lineTo(hx + hw, yy);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(47,244,255,0.75)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx + 20, hy + hh * 0.55);
    ctx.lineTo(hx + hw - 20, hy + hh * 0.55);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,47,159,0.9)";
    ctx.beginPath();
    ctx.arc(hx + hw * 0.5, hy + hh * 0.55, 58, -PI * 0.78, -PI * 0.22);
    ctx.stroke();
    ctx.strokeStyle = "rgba(210,240,255,0.65)";
    ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i++) {
      if (!i) continue;
      const yy = hy + hh * 0.55 + i * 18;
      const ww = 26 - Math.abs(i) * 3;
      ctx.beginPath();
      ctx.moveTo(hx + hw * 0.5 - ww, yy);
      ctx.lineTo(hx + hw * 0.5 + ww, yy);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx + hw / 2 - 20, hy + hh / 2);
    ctx.lineTo(hx + hw / 2 - 6, hy + hh / 2);
    ctx.moveTo(hx + hw / 2 + 6, hy + hh / 2);
    ctx.lineTo(hx + hw / 2 + 20, hy + hh / 2);
    ctx.moveTo(hx + hw / 2, hy + hh / 2 - 10);
    ctx.lineTo(hx + hw / 2, hy + hh / 2 - 4);
    ctx.stroke();

    ctx.strokeStyle = "rgba(47,244,255,0.55)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(hx + 0.5, hy + 0.5, hw - 1, hh - 1);

    ctx.fillStyle = "#2ff4ff";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("CORE SYSTEMS", 500, 42);
    const rows = [
      ["REACTOR", "98%", 0.98, "#79ffb0"],
      ["O2 MIX", "96%", 0.96, "#2ff4ff"],
      ["COOLANT", "71%", 0.71, "#2ff4ff"],
      ["SHIELD", "94%", 0.94, "#ffb02e"],
      ["DRIVE", "NOMINAL", 1.0, "#79ffb0"],
      ["CARGO", "63%", 0.63, "#ff2f9f"],
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = 66 + i * 27;
      ctx.fillStyle = "#d8f8ff";
      ctx.font = "bold 10px Consolas, monospace";
      ctx.fillText(rows[i][0], 500, yy);
      paintBar(ctx, 582, yy + 1, 108, 7, rows[i][2], rows[i][3]);
      ctx.fillStyle = rows[i][3];
      ctx.font = "bold 9px Consolas, monospace";
      ctx.textAlign = "right";
      ctx.fillText(rows[i][1], w - 18, yy + 1);
      ctx.textAlign = "left";
    }

    ctx.fillStyle = "rgba(255,47,159,0.16)";
    roundRect(ctx, 500, 236, 204, 30, 4);
    ctx.fill();
    ctx.fillStyle = "#ff2f9f";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("AUTOPILOT // STANDBY", 602, 251);
  }

  function paintSystems(ctx, w, h) {
    paintFrame(ctx, w, h, "SHIP-C // SYSTEMS", "#ff2f9f", "DECK STATUS");
    const rows = [
      ["LIVING DECK", "SEALED", 1.0, "#79ffb0"],
      ["CARGO BAY", "LOCKED", 1.0, "#ffb02e"],
      ["AIRLOCK", "READY", 0.86, "#ff2f9f"],
      ["LIFE SUPPORT", "NOMINAL", 0.96, "#2ff4ff"],
      ["GRAV PLATES", "92%", 0.92, "#2ff4ff"],
      ["NAV CORE", "SYNC", 0.78, "#79ffb0"],
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = 44 + i * 30;
      ctx.fillStyle = "#d8f8ff";
      ctx.font = "bold 11px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(rows[i][0], 18, yy);
      paintBar(ctx, 170, yy + 3, 150, 8, rows[i][2], rows[i][3]);
      ctx.fillStyle = rows[i][3];
      ctx.font = "bold 10px Consolas, monospace";
      ctx.textAlign = "right";
      ctx.fillText(rows[i][1], w - 18, yy);
    }
    ctx.strokeStyle = "rgba(47,244,255,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(18, 232);
    ctx.lineTo(w - 18, 232);
    ctx.stroke();
    ctx.fillStyle = "#ff2f9f";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("HULL INTEGRITY 99.2%", 18, 242);
    ctx.fillStyle = "#2ff4ff";
    ctx.textAlign = "right";
    ctx.fillText("DECK 03 // SHUTTLE", w - 18, 242);
  }

  function paintNav(ctx, w, h) {
    paintFrame(ctx, w, h, "SHIP-C // NAV", "#2ff4ff", "SECTOR PLOT");
    const cx = 128;
    const cy = 130;
    const radius = 94;
    ctx.fillStyle = "rgba(255,47,159,0.08)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, PI * 2);
    ctx.fill();
    for (let i = 1; i <= 4; i++) {
      ctx.strokeStyle = "rgba(47,244,255,0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * i / 4, 0, PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(47,244,255,0.42)";
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();
    const sweep = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
    sweep.addColorStop(0, "rgba(255,47,159,0.45)");
    sweep.addColorStop(1, "rgba(255,47,159,0)");
    ctx.fillStyle = sweep;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, -0.55, -0.1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#ff2f9f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(-0.1) * radius, cy + Math.sin(-0.1) * radius);
    ctx.stroke();
    const blips = [
      [0.48, -0.42, "#2ff4ff"],
      [-0.55, -0.28, "#ff2f9f"],
      [0.62, 0.34, "#79ffb0"],
      [-0.22, 0.62, "#ffb02e"],
      [0.1, -0.18, "#ffffff"],
    ];
    for (let i = 0; i < blips.length; i++) {
      ctx.fillStyle = blips[i][2];
      ctx.beginPath();
      ctx.arc(cx + blips[i][0] * radius, cy + blips[i][1] * radius, i === 4 ? 4 : 2.8, 0, PI * 2);
      ctx.fill();
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#2ff4ff";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText("CONTACTS", 260, 44);
    ctx.fillStyle = "#d8f8ff";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText("01  CARGO HAULER  x1.8", 260, 70);
    ctx.fillStyle = "#ff2f9f";
    ctx.fillText("02  UNKNOWN       x3.6", 260, 92);
    ctx.fillStyle = "#79ffb0";
    ctx.fillText("03  BEACON        x7.2", 260, 114);
    ctx.fillStyle = "#ffb02e";
    ctx.fillText("04  DEBRIS        x0.9", 260, 136);
    ctx.fillStyle = "#d8f8ff";
    ctx.fillText("RANGE   18.4 KM", 260, 176);
    ctx.fillText("MODE    PULSE", 260, 198);
    ctx.fillText("TARGET  NONE", 260, 220);
    ctx.fillStyle = "rgba(255,47,159,0.14)";
    roundRect(ctx, 260, 238, 230, 20, 4);
    ctx.fill();
    ctx.fillStyle = "#ff2f9f";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("JUMP DRIVE // CHARGED", 375, 248);
  }

  function paintLiving(ctx, w, h) {
    paintFrame(ctx, w, h, "LIVING DECK", "#ff2f9f", "CREW 02");
    ctx.fillStyle = "#d8f8ff";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("CREW STATUS", 18, 42);
    const rows = [
      ["CMDR  NOVA", "RESTING", "#79ffb0"],
      ["ENG   RAI", "ACTIVE", "#2ff4ff"],
    ];
    for (let i = 0; i < rows.length; i++) {
      const yy = 70 + i * 34;
      ctx.fillStyle = rows[i][2];
      ctx.beginPath();
      ctx.arc(26, yy + 7, 5, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d8f8ff";
      ctx.font = "bold 11px Consolas, monospace";
      ctx.fillText(rows[i][0], 40, yy);
      ctx.fillStyle = rows[i][2];
      ctx.font = "bold 10px Consolas, monospace";
      ctx.textAlign = "right";
      ctx.fillText(rows[i][1], w - 18, yy);
      ctx.textAlign = "left";
    }
    paintBar(ctx, 18, 146, w - 36, 10, 0.88, "#ff2f9f", "O2 RESERVE");
    paintBar(ctx, 18, 186, w - 36, 10, 0.72, "#2ff4ff", "WATER");
    paintBar(ctx, 18, 226, w - 36, 10, 0.54, "#ffb02e", "RATIONS");
    ctx.fillStyle = "#ff2f9f";
    ctx.font = "bold 9px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("QUARTERS // DECK 1", 18, 250);
  }

  function paintAirlock(ctx, w, h) {
    paintFrame(ctx, w, h, "AIRLOCK CONTROL", "#ff3b5c", "EVA READY");
    ctx.strokeStyle = "rgba(255,59,92,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(92, 130, 56, 0, PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#ff3b5c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(92, 130, 34, -PI * 0.8, PI * 0.8);
    ctx.stroke();
    ctx.fillStyle = "#ff3b5c";
    ctx.font = "bold 24px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", 92, 130);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#d8f8ff";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.fillText("INNER DOOR", 180, 52);
    ctx.fillStyle = "#79ffb0";
    ctx.fillText("SEALED", 180, 72);
    ctx.fillStyle = "#d8f8ff";
    ctx.fillText("OUTER HATCH", 180, 104);
    ctx.fillStyle = "#ffb02e";
    ctx.fillText("LOCKED", 180, 124);
    ctx.fillStyle = "#d8f8ff";
    ctx.fillText("PRESSURE", 180, 156);
    ctx.fillStyle = "#2ff4ff";
    ctx.fillText("1.00 ATM", 180, 176);
    ctx.fillStyle = "rgba(255,59,92,0.16)";
    roundRect(ctx, 180, 210, 260, 32, 4);
    ctx.fill();
    ctx.fillStyle = "#ff3b5c";
    ctx.font = "bold 12px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CYCLE REQUIRED BEFORE EVA", 310, 226);
  }

  function paintSign(ctx, w, h, text, sub, accent) {
    const color = accent || "#2ff4ff";
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, "#0a0612");
    gradient.addColorStop(1, "#180b25");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,47,159,0.12)";
    ctx.fillRect(0, 0, w, 20);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = color;
    ctx.font = "bold 28px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h * 0.44);
    ctx.fillStyle = "rgba(220,245,255,0.72)";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText(sub || "", w / 2, h * 0.72);
    ctx.fillStyle = "rgba(255,47,159,0.75)";
    ctx.fillRect(w - 76, 3, 73, 4);
  }

  function paintPoster(ctx, w, h) {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, "#2a0b34");
    gradient.addColorStop(0.55, "#0c0a1a");
    gradient.addColorStop(1, "#03020a");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,47,159,0.7)";
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.strokeStyle = "rgba(47,244,255,0.5)";
    ctx.lineWidth = 1;
    for (let y = 60; y < h - 60; y += 24) {
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(w - 20, y);
      ctx.stroke();
    }
    const sun = ctx.createLinearGradient(0, 70, 0, 250);
    sun.addColorStop(0, "#ffb02e");
    sun.addColorStop(1, "#ff2f9f");
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(w / 2, 160, 72, PI, PI * 2);
    ctx.fill();
    ctx.fillStyle = "#070510";
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(w / 2 - 72, 160 + i * 13, 144, 5);
    }
    ctx.fillStyle = "#d8f8ff";
    ctx.font = "bold 20px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText("NIGHT CITY", w / 2, 268);
    ctx.fillStyle = "#2ff4ff";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillText("ORBITAL DIVISION", w / 2, 292);
    ctx.fillStyle = "#ff2f9f";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText("NO GODS // ONLY CODE", w / 2, 324);
  }

  function paintHazard(ctx, w, h) {
    ctx.fillStyle = "#09070d";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(-w, 0);
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 2 ? "#ffb02e" : "#151019";
      ctx.beginPath();
      ctx.moveTo(i * 32, 0);
      ctx.lineTo(i * 32 + 22, 0);
      ctx.lineTo(i * 32 + 62, h);
      ctx.lineTo(i * 32 + 40, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(0, h - 8, w, 8);
    ctx.fillRect(0, 0, w, 4);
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
    addBox(group, w + 0.09, h + 0.07, 0.028, frameMaterial, 0, 0, 0);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    face.position.z = 0.022;
    group.add(face);
    if (accentMaterial) {
      addBox(group, w * 0.94, 0.009, 0.012, accentMaterial, 0, -h / 2 - 0.06, 0.02);
      addBox(group, w * 0.94, 0.009, 0.012, accentMaterial, 0, h / 2 + 0.06, 0.02);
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

  function makeMaterials() {
    return {
      hull: new THREE.MeshStandardMaterial({ color: 0x222535, metalness: 0.86, roughness: 0.31 }),
      hullMid: new THREE.MeshStandardMaterial({ color: 0x161a28, metalness: 0.8, roughness: 0.38 }),
      hullDark: new THREE.MeshStandardMaterial({ color: 0x090b12, metalness: 0.7, roughness: 0.48 }),
      panel: new THREE.MeshStandardMaterial({ color: 0x0c0a16, metalness: 0.42, roughness: 0.58 }),
      panelSoft: new THREE.MeshStandardMaterial({ color: 0x171224, metalness: 0.36, roughness: 0.64 }),
      frame: new THREE.MeshStandardMaterial({ color: 0x262b3e, metalness: 0.92, roughness: 0.23 }),
      trim: new THREE.MeshStandardMaterial({ color: 0xcdd9ea, metalness: 0.96, roughness: 0.18 }),
      trimDark: new THREE.MeshStandardMaterial({ color: 0x3a4258, metalness: 0.9, roughness: 0.28 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x050509, metalness: 0.1, roughness: 0.92 }),
      cushion: new THREE.MeshStandardMaterial({ color: 0x3a0d2f, metalness: 0.22, roughness: 0.72, emissive: 0x18000f, emissiveIntensity: 0.24 }),
      cushionDark: new THREE.MeshStandardMaterial({ color: 0x120817, metalness: 0.28, roughness: 0.76 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0x9be8ff,
        metalness: 0.12,
        roughness: 0.04,
        transparent: true,
        opacity: 0.065,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      canopy: new THREE.MeshPhysicalMaterial({
        color: 0x9be8ff,
        metalness: 0.08,
        roughness: 0.03,
        transparent: true,
        opacity: 0.045,
        depthWrite: false,
        side: THREE.BackSide,
      }),
      neonCyan: new THREE.MeshBasicMaterial({ color: 0x2ff4ff, toneMapped: false }),
      neonMagenta: new THREE.MeshBasicMaterial({ color: 0xff2f9f, toneMapped: false }),
      neonAmber: new THREE.MeshBasicMaterial({ color: 0xffb02e, toneMapped: false }),
      neonGreen: new THREE.MeshBasicMaterial({ color: 0x79ffb0, toneMapped: false }),
      neonRed: new THREE.MeshBasicMaterial({ color: 0xff3b5c, toneMapped: false }),
      neonViolet: new THREE.MeshBasicMaterial({ color: 0xa86bff, toneMapped: false }),
      whiteGlow: new THREE.MeshBasicMaterial({ color: 0xeaffff, toneMapped: false }),
      engine: new THREE.MeshBasicMaterial({ color: 0x666666, toneMapped: false }),
    };
  }

  class ShipC
  {
    constructor(options = {})
    {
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
      const group = new THREE.Group();
      group.name = "ShipC_player";
      const mats = makeMaterials();
      const hazardTex = makeTexture(256, 64, paintHazard);
      hazardTex.wrapS = THREE.RepeatWrapping;
      hazardTex.wrapT = THREE.RepeatWrapping;
      hazardTex.repeat.set(1.4, 1);
      mats.hazard = new THREE.MeshBasicMaterial({ map: hazardTex, toneMapped: false, side: THREE.DoubleSide });

      const flightTex = makeTexture(768, 320, paintFlight);
      const systemsTex = makeTexture(512, 256, paintSystems);
      const navTex = makeTexture(512, 256, paintNav);
      const livingTex = makeTexture(320, 180, paintLiving);
      const airlockTex = makeTexture(512, 256, paintAirlock);
      const posterTex = makeTexture(256, 384, paintPoster);
      const signLivingTex = makeTexture(512, 128, function (ctx, w, h) {
        paintSign(ctx, w, h, "LIVING DECK", "CREW QUARTERS // DECK 01", "#ff2f9f");
      });
      const signCargoTex = makeTexture(512, 128, function (ctx, w, h) {
        paintSign(ctx, w, h, "CARGO BAY", "FREIGHT LOCK // DECK 02", "#ffb02e");
      });
      const signAirlockTex = makeTexture(512, 128, function (ctx, w, h) {
        paintSign(ctx, w, h, "AIRLOCK", "EVA HATCH // DECK 03", "#ff3b5c");
      });
      const signCockpitTex = makeTexture(512, 128, function (ctx, w, h) {
        paintSign(ctx, w, h, "COCKPIT", "FLIGHT DECK // DECK 00", "#2ff4ff");
      });

      const floorGroup = new THREE.Group();
      floorGroup.name = "ShipC_floor";
      group.add(floorGroup);
      addBox(floorGroup, 4.16, 0.16, 17.4, mats.hullDark, 0, -1.32, 6.0);
      addBox(floorGroup, 1.1, 0.025, 16.9, mats.panelSoft, 0, -1.225, 6.0);
      for (let z = -2.1; z <= 14.1; z += 1.3) {
        addBox(floorGroup, 3.92, 0.03, 0.05, mats.frame, 0, -1.215, z);
      }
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

      const ceilingGroup = new THREE.Group();
      ceilingGroup.name = "ShipC_ceiling";
      group.add(ceilingGroup);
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

      const wallLGroup = new THREE.Group();
      wallLGroup.name = "ShipC_wall_L";
      group.add(wallLGroup);
      const wallRGroup = new THREE.Group();
      wallRGroup.name = "ShipC_wall_R";
      group.add(wallRGroup);

      const buildSideWall = (wall, side) => {
        const x = side * 2.05;
        for (let i = 0; i < 10; i++) {
          const z = -2.15 + i * 1.67;
          const mat = i % 3 === 0 ? mats.hullMid : (i % 3 === 1 ? mats.panel : mats.panelSoft);
          addBox(wall, 0.12, 1.6, 1.56, mat, x, -0.38, z + 0.78);
          addBox(wall, 0.05, 0.1, 1.42, mats.frame, x - side * 0.08, 0.34, z + 0.78);
          addBox(wall, 0.035, 0.035, 1.28, i % 2 ? mats.neonCyan : mats.neonMagenta, x - side * 0.105, 0.29, z + 0.78);
          addBox(wall, 0.19, 2.92, 0.13, mats.hull, x + side * 0.06, -0.28, z);
          addBox(wall, 0.26, 0.1, 1.35, mats.hullDark, x + side * 0.02, -1.12, z + 0.78);
          addBox(wall, 0.08, 1.0, 0.08, mats.trimDark, x - side * 0.04, -0.12, z + 0.1);
          addBox(wall, 0.08, 1.0, 0.08, mats.trimDark, x - side * 0.04, -0.12, z + 1.46);
          addBox(wall, 0.025, 1.02, 1.4, mats.glass, x, 0.92, z + 0.78);
          addBox(wall, 0.09, 0.08, 1.52, mats.frame, x, 0.41, z + 0.78);
          addBox(wall, 0.09, 0.08, 1.52, mats.frame, x, 1.43, z + 0.78);
        }
        addCyl(wall, 0.035, 0.035, 16.6, 8, mats.trimDark, x - side * 0.15, -0.83, 6.0, PI / 2, 0, 0);
        addCyl(wall, 0.022, 0.022, 16.5, 7, mats.trim, x - side * 0.18, -0.68, 6.0, PI / 2, 0, 0);
        addCyl(wall, 0.05, 0.05, 4.8, 8, mats.trimDark, x - side * 0.14, 0.05, 4.1, PI / 2, 0, 0);
        addCyl(wall, 0.04, 0.04, 4.2, 8, mats.trimDark, x - side * 0.14, 0.05, 9.1, PI / 2, 0, 0);
        for (let z = -1.0; z <= 13.5; z += 2.4) {
          addBox(wall, 0.06, 0.05, 0.22, mats.neonCyan, x - side * 0.12, 0.62, z);
        }
      };
      buildSideWall(wallLGroup, -1);
      buildSideWall(wallRGroup, 1);

      const cockpitGroup = new THREE.Group();
      cockpitGroup.name = "ShipC_cockpit";
      group.add(cockpitGroup);

      const dashShape = new THREE.Shape();
      dashShape.moveTo(-2.0, -1.14);
      dashShape.lineTo(-2.0, -0.58);
      dashShape.lineTo(-1.42, -0.49);
      dashShape.lineTo(-0.78, -0.41);
      dashShape.lineTo(-0.32, -0.36);
      dashShape.lineTo(0.32, -0.36);
      dashShape.lineTo(0.78, -0.41);
      dashShape.lineTo(1.42, -0.49);
      dashShape.lineTo(2.0, -0.58);
      dashShape.lineTo(2.0, -1.14);
      dashShape.closePath();
      const dashGeo = new THREE.ExtrudeGeometry(dashShape, {
        depth: 0.54,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.025,
        bevelSegments: 2,
        curveSegments: 8,
      });
      dashGeo.translate(0, 0, -1.88);
      cockpitGroup.add(new THREE.Mesh(dashGeo, mats.panel));
      addBox(cockpitGroup, 2.3, 0.04, 0.28, mats.hullMid, 0, -0.4, -1.35);
      addTube(cockpitGroup, [
        [-1.98, -0.575, -1.34],
        [-1.42, -0.485, -1.36],
        [-0.78, -0.405, -1.375],
        [-0.32, -0.35, -1.38],
        [0, -0.345, -1.38],
        [0.32, -0.35, -1.38],
        [0.78, -0.405, -1.375],
        [1.42, -0.485, -1.36],
        [1.98, -0.575, -1.34],
      ], 0.028, mats.frame, 40, 7);
      addTube(cockpitGroup, [
        [-1.7, -0.56, -1.335],
        [-1.1, -0.47, -1.355],
        [-0.5, -0.39, -1.37],
        [0, -0.36, -1.375],
        [0.5, -0.39, -1.37],
        [1.1, -0.47, -1.355],
        [1.7, -0.56, -1.335],
      ], 0.011, mats.neonMagenta, 32, 5);
      addScreen(cockpitGroup, flightTex, 0.94, 0.34, mats.frame, 0, -0.57, -1.23, -0.42, 0, 0, mats.neonCyan);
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
        addScreen(consoleGroup, s < 0 ? systemsTex : navTex, 0.34, 0.19, mats.frame, 0, 0.14, -0.04, -0.58, 0, 0, s < 0 ? mats.neonMagenta : mats.neonAmber);
        addBox(consoleGroup, 0.4, 0.018, 0.07, mats.trimDark, 0, 0.135, 0.2);
        for (let i = 0; i < 4; i++) {
          addBox(consoleGroup, 0.035, 0.018, 0.028, i % 2 ? mats.neonCyan : mats.neonMagenta, -0.12 + i * 0.08, 0.14, 0.21, -0.3, 0, 0);
        }
      }

      const yokeGroup = new THREE.Group();
      yokeGroup.position.set(0, -0.73, -1.02);
      cockpitGroup.add(yokeGroup);
      addCyl(yokeGroup, 0.045, 0.055, 0.24, 10, mats.hullDark, 0, -0.02, 0);
      addSphere(yokeGroup, 0.075, 12, 10, mats.hullMid, 0, 0.11, 0);
      addBox(yokeGroup, 0.72, 0.055, 0.1, mats.hullDark, 0, 0.16, -0.02);
      addBox(yokeGroup, 0.18, 0.1, 0.13, mats.hullMid, -0.37, 0.16, -0.02, 0, 0, -0.12);
      addBox(yokeGroup, 0.18, 0.1, 0.13, mats.hullMid, 0.37, 0.16, -0.02, 0, 0, 0.12);
      addBox(yokeGroup, 0.09, 0.025, 0.04, mats.neonMagenta, -0.37, 0.21, -0.02);
      addBox(yokeGroup, 0.09, 0.025, 0.04, mats.neonCyan, 0.37, 0.21, -0.02);
      addCyl(yokeGroup, 0.03, 0.03, 0.16, 8, mats.trimDark, -0.37, 0.26, -0.02);
      addCyl(yokeGroup, 0.03, 0.03, 0.16, 8, mats.trimDark, 0.37, 0.26, -0.02);

      const canopyGroup = new THREE.Group();
      canopyGroup.name = "ShipC_canopy";
      group.add(canopyGroup);
      const glass = new THREE.Mesh(new THREE.SphereGeometry(3.55, 36, 20), mats.canopy);
      glass.position.set(0, 0.02, 0.3);
      glass.renderOrder = 5;
      canopyGroup.add(glass);
      for (let s = -1; s <= 1; s += 2) {
        addTube(canopyGroup, [
          [s * 1.75, -0.62, -1.3],
          [s * 1.68, -0.1, -1.62],
          [s * 1.55, 0.45, -1.9],
          [s * 1.35, 0.96, -2.12],
          [s * 1.1, 1.22, -2.18],
        ], 0.05, mats.frame, 26, 7);
        addTube(canopyGroup, [
          [s * 1.72, -0.56, -1.34],
          [s * 1.64, -0.06, -1.65],
          [s * 1.51, 0.47, -1.93],
          [s * 1.31, 0.94, -2.15],
          [s * 1.07, 1.18, -2.2],
        ], 0.012, s < 0 ? mats.neonMagenta : mats.neonCyan, 22, 5);
        addTube(canopyGroup, [
          [s * 1.8, -0.7, -1.36],
          [s * 2.02, -0.6, -1.05],
          [s * 2.18, -0.54, -0.62],
        ], 0.06, mats.hullMid, 16, 6);
      }
      addTube(canopyGroup, [
        [-1.1, 1.22, -2.18],
        [-0.58, 1.38, -2.25],
        [0, 1.46, -2.28],
        [0.58, 1.38, -2.25],
        [1.1, 1.22, -2.18],
      ], 0.045, mats.frame, 30, 7);
      addTube(canopyGroup, [
        [-0.88, 1.16, -2.21],
        [-0.46, 1.29, -2.27],
        [0, 1.34, -2.29],
        [0.46, 1.29, -2.27],
        [0.88, 1.16, -2.21],
      ], 0.012, mats.neonCyan, 26, 5);
      addBox(canopyGroup, 0.18, 0.04, 0.09, mats.hullDark, 0, 1.42, -2.26);
      addBox(canopyGroup, 0.07, 0.018, 0.022, mats.neonMagenta, 0, 1.39, -2.2);

      const chairGroup = new THREE.Group();
      chairGroup.name = "ShipC_chair";
      chairGroup.position.set(0, -0.7, 0.72);
      group.add(chairGroup);
      addCyl(chairGroup, 0.28, 0.34, 0.16, 18, mats.hullDark, 0, -0.62, 0);
      addCyl(chairGroup, 0.075, 0.09, 0.46, 12, mats.trimDark, 0, -0.36, 0);
      addTorus(chairGroup, 0.16, 0.018, 8, 20, mats.neonMagenta, 0, -0.57, 0, PI / 2, 0, 0);
      addBox(chairGroup, 0.76, 0.15, 0.68, mats.cushionDark, 0, -0.12, -0.02);
      addBox(chairGroup, 0.68, 0.08, 0.6, mats.cushion, 0, -0.03, -0.03);
      addBox(chairGroup, 0.76, 0.86, 0.16, mats.cushionDark, 0, 0.35, 0.34, -0.13, 0, 0);
      addBox(chairGroup, 0.6, 0.64, 0.06, mats.cushion, 0, 0.38, 0.42, -0.13, 0, 0);
      addBox(chairGroup, 0.46, 0.24, 0.14, mats.cushionDark, 0, 0.88, 0.46, -0.13, 0, 0);
      addBox(chairGroup, 0.34, 0.12, 0.04, mats.neonMagenta, 0, 0.9, 0.535, -0.13, 0, 0);
      addBox(chairGroup, 0.56, 0.1, 0.12, mats.hullDark, 0, 0.74, 0.34, -0.13, 0, 0);
      for (let s = -1; s <= 1; s += 2) {
        addBox(chairGroup, 0.1, 0.1, 0.58, mats.hullMid, s * 0.44, 0.08, 0.02);
        addBox(chairGroup, 0.08, 0.3, 0.12, mats.hullDark, s * 0.47, 0.22, -0.22);
        addTube(chairGroup, [
          [s * 0.3, 0.63, 0.37],
          [s * 0.38, 0.22, 0.08],
          [s * 0.3, -0.05, -0.16],
        ], 0.018, mats.neonCyan, 16, 5);
      }
      addTube(chairGroup, [
        [-0.3, 0.55, 0.32],
        [-0.18, 0.14, 0.18],
        [0, -0.04, 0.04],
        [0.18, 0.14, 0.18],
        [0.3, 0.55, 0.32],
      ], 0.02, mats.rubber, 24, 6);
      addBox(chairGroup, 0.16, 0.04, 0.16, mats.neonCyan, -0.47, 0.38, -0.22);
      addBox(chairGroup, 0.16, 0.04, 0.16, mats.neonMagenta, 0.47, 0.38, -0.22);

      const livingGroup = new THREE.Group();
      livingGroup.name = "ShipC_living";
      group.add(livingGroup);
      addBox(livingGroup, 1.0, 0.18, 2.05, mats.hullDark, -1.44, -0.72, 4.85);
      addBox(livingGroup, 0.94, 0.16, 1.95, mats.cushion, -1.42, -0.57, 4.85);
      addBox(livingGroup, 0.72, 0.12, 0.42, mats.panelSoft, -1.42, -0.46, 3.98);
      addBox(livingGroup, 0.9, 0.16, 0.7, mats.cushionDark, -1.42, -0.47, 5.66);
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
      addScreen(livingGroup, livingTex, 0.54, 0.3, mats.frame, 1.22, 0.08, 4.55, -0.1, -1.05, 0, mats.neonMagenta);
      addBox(livingGroup, 0.08, 0.06, 0.08, mats.neonCyan, 1.22, 0.31, 4.55);
      addCyl(livingGroup, 0.025, 0.025, 0.45, 8, mats.trimDark, 1.22, 0.31, 4.55);
      addBox(livingGroup, 0.58, 1.36, 0.12, mats.hullMid, 1.93, -0.5, 3.85);
      addBox(livingGroup, 0.5, 1.22, 0.04, mats.panel, 1.87, -0.5, 3.85);
      addBox(livingGroup, 0.58, 1.36, 0.12, mats.hullMid, 1.93, -0.5, 5.95);
      addBox(livingGroup, 0.5, 1.22, 0.04, mats.panel, 1.87, -0.5, 5.95);
      addBox(livingGroup, 0.03, 0.18, 0.03, mats.neonCyan, 1.84, 0.0, 3.85);
      addBox(livingGroup, 0.03, 0.18, 0.03, mats.neonMagenta, 1.84, 0.0, 5.95);
      addSign(livingGroup, posterTex, 0.52, 0.78, -2.0, 0.2, 4.9, PI / 2);
      addBox(livingGroup, 1.8, 0.025, 0.06, mats.neonViolet, 0, 1.46, 5.9);

      const cargoGroup = new THREE.Group();
      cargoGroup.name = "ShipC_cargo";
      group.add(cargoGroup);
      const buildCrate = (x, y, z, w, h, d, accent, label) => {
        addBox(cargoGroup, w, h, d, mats.hullMid, x, y, z);
        addBox(cargoGroup, w * 0.94, h * 0.86, d * 0.94, mats.panel, x, y, z);
        addBox(cargoGroup, w * 0.84, 0.06, 0.035, accent, x, y + h * 0.28, z - d * 0.49);
        addBox(cargoGroup, w * 0.84, 0.06, 0.035, accent, x, y - h * 0.28, z - d * 0.49);
        addBox(cargoGroup, 0.035, h * 0.72, 0.03, mats.neonCyan, x - w * 0.45, y, z - d * 0.51);
        addBox(cargoGroup, w * 0.42, 0.11, 0.03, mats.hazard, x, y + h * 0.4, z - d * 0.52);
        addBox(cargoGroup, w * 0.42, 0.11, 0.03, mats.hazard, x, y - h * 0.4, z - d * 0.52);
        if (label) {
          const labelTex = makeTexture(256, 96, function (ctx, cw, ch) {
            ctx.fillStyle = "#09070d";
            ctx.fillRect(0, 0, cw, ch);
            ctx.strokeStyle = "#ffb02e";
            ctx.lineWidth = 3;
            ctx.strokeRect(4, 4, cw - 8, ch - 8);
            ctx.fillStyle = "#ffb02e";
            ctx.font = "bold 22px Consolas, monospace";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(label, cw / 2, ch / 2);
          });
          addSign(cargoGroup, labelTex, w * 0.55, h * 0.24, x, y, z - d * 0.54, 0);
        }
      };
      buildCrate(-1.2, -0.56, 8.15, 1.0, 1.2, 1.35, mats.neonAmber, "C-17");
      buildCrate(-1.18, 0.23, 8.2, 0.82, 0.42, 1.05, mats.neonAmber, "");
      buildCrate(1.2, -0.7, 8.25, 0.86, 0.9, 1.3, mats.neonMagenta, "C-04");
      buildCrate(1.2, -0.08, 8.25, 0.8, 0.34, 1.2, mats.neonMagenta, "");
      buildCrate(-1.16, -0.62, 9.85, 0.95, 1.05, 1.35, mats.neonCyan, "C-22");
      buildCrate(1.2, -0.48, 10.0, 0.82, 1.35, 1.2, mats.neonAmber, "C-08");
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

      const airlockGroup = new THREE.Group();
      airlockGroup.name = "ShipC_airlock";
      group.add(airlockGroup);
      addBox(airlockGroup, 0.62, 1.35, 1.15, mats.hullMid, -1.63, -0.48, 12.35);
      addBox(airlockGroup, 0.56, 1.22, 1.05, mats.panel, -1.57, -0.46, 12.35);
      addBox(airlockGroup, 0.62, 1.35, 1.15, mats.hullMid, 1.63, -0.48, 12.35);
      addBox(airlockGroup, 0.56, 1.22, 1.05, mats.panel, 1.57, -0.46, 12.35);
      addBox(airlockGroup, 0.03, 0.22, 0.03, mats.neonRed, -1.28, 0.05, 11.82);
      addBox(airlockGroup, 0.03, 0.22, 0.03, mats.neonRed, 1.28, 0.05, 11.82);
      addCyl(airlockGroup, 0.16, 0.16, 0.7, 12, mats.hullDark, -1.25, -0.6, 12.5);
      addSphere(airlockGroup, 0.2, 14, 10, mats.hullMid, -1.25, -0.2, 12.5);
      addSphere(airlockGroup, 0.14, 12, 10, mats.neonCyan, -1.25, -0.2, 12.5);
      addCyl(airlockGroup, 0.13, 0.16, 0.62, 10, mats.hullDark, 1.25, -0.62, 12.5);
      addSphere(airlockGroup, 0.19, 14, 10, mats.hullMid, 1.25, -0.24, 12.5);
      addSphere(airlockGroup, 0.13, 12, 10, mats.neonMagenta, 1.25, -0.24, 12.5);
      addTube(airlockGroup, [
        [-1.15, -0.38, 12.5],
        [-1.05, -0.15, 12.3],
        [-0.95, -0.35, 12.0],
      ], 0.025, mats.rubber, 14, 5);
      addTube(airlockGroup, [
        [1.15, -0.4, 12.5],
        [1.05, -0.16, 12.3],
        [0.95, -0.36, 12.0],
      ], 0.025, mats.rubber, 14, 5);
      addScreen(airlockGroup, airlockTex, 0.52, 0.26, mats.frame, 1.9, 0.25, 11.65, -0.08, -1.15, 0, mats.neonRed);
      addBox(airlockGroup, 0.05, 0.32, 0.04, mats.neonRed, 1.68, 0.25, 11.62);
      addBox(airlockGroup, 0.9, 0.06, 0.05, mats.hazard, 0, -1.15, 12.9);
      addBox(airlockGroup, 0.9, 0.06, 0.05, mats.hazard, 0, -1.15, 13.6);
      const hatch = new THREE.Group();
      hatch.position.set(0, 0.05, 14.56);
      airlockGroup.add(hatch);
      addCyl(hatch, 1.18, 1.18, 0.18, 28, mats.hullDark, 0, 0, 0, PI / 2, 0, 0);
      addCyl(hatch, 1.04, 1.04, 0.08, 28, mats.hullMid, 0, 0, -0.11, PI / 2, 0, 0);
      addTorus(hatch, 1.17, 0.06, 10, 32, mats.frame, 0, 0, -0.2);
      addTorus(hatch, 1.0, 0.035, 8, 28, mats.neonRed, 0, 0, -0.23);
      addBox(hatch, 1.65, 0.12, 0.08, mats.trimDark, 0, 0, -0.2, 0, 0, 0.58);
      addBox(hatch, 1.65, 0.12, 0.08, mats.trimDark, 0, 0, -0.2, 0, 0, -0.58);
      addTorus(hatch, 0.3, 0.045, 8, 20, mats.trim, 0, 0, -0.28);
      addBox(hatch, 0.55, 0.07, 0.07, mats.trim, 0, 0, -0.28);
      addBox(hatch, 0.07, 0.55, 0.07, mats.trim, 0, 0, -0.28);
      addSphere(hatch, 0.07, 10, 8, mats.neonRed, 0.78, 0.78, -0.28);
      addSphere(hatch, 0.07, 10, 8, mats.neonRed, -0.78, 0.78, -0.28);
      addSphere(hatch, 0.07, 10, 8, mats.neonRed, 0.78, -0.78, -0.28);
      addSphere(hatch, 0.07, 10, 8, mats.neonRed, -0.78, -0.78, -0.28);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * PI * 2;
        addBox(hatch, 0.3, 0.12, 0.04, i % 2 ? mats.hazard : mats.neonAmber, Math.cos(a) * 1.1, Math.sin(a) * 1.1, -0.22, 0, 0, a);
      }

      const buildBulkhead = (z, signTex, accent) => {
        const g = new THREE.Group();
        g.name = "ShipC_bulkhead_" + z;
        group.add(g);
        const doorW = 1.34;
        const doorH = 2.08;
        const floorY = -1.22;
        const topY = 1.56;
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
        addSign(g, signTex, 0.9, 0.225, 0, 1.22, z - 0.09, PI);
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
      };
      buildBulkhead(2.72, signCockpitTex, mats.neonCyan);
      buildBulkhead(6.92, signLivingTex, mats.neonMagenta);
      buildBulkhead(10.92, signCargoTex, mats.neonAmber);
      buildBulkhead(14.32, signAirlockTex, mats.neonRed);

      const wingLGroup = new THREE.Group();
      wingLGroup.name = "ShipC_wing_L";
      wingLGroup.position.set(-2.02, -0.66, -0.62);
      wingLGroup.rotation.z = 0.035;
      group.add(wingLGroup);
      const wingRGroup = new THREE.Group();
      wingRGroup.name = "ShipC_wing_R";
      wingRGroup.position.set(2.02, -0.66, -0.62);
      wingRGroup.rotation.z = -0.035;
      group.add(wingRGroup);
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0.22);
      wingShape.lineTo(1.4, 0.04);
      wingShape.lineTo(2.6, -0.38);
      wingShape.lineTo(2.05, -0.9);
      wingShape.lineTo(0.92, -1.18);
      wingShape.lineTo(0.06, -0.78);
      wingShape.closePath();
      const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.08,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.018,
        bevelSegments: 2,
        curveSegments: 3,
      });
      wingGeo.rotateX(PI / 2);
      wingGeo.computeVertexNormals();
      const wingRMesh = new THREE.Mesh(wingGeo, mats.hullMid);
      wingRGroup.add(wingRMesh);
      const wingLMesh = new THREE.Mesh(wingGeo, mats.hullMid);
      wingLMesh.scale.x = -1;
      wingLGroup.add(wingLMesh);
      const decorateWing = (wing, side) => {
        addTube(wing, [
          [0.12 * side, 0.035, 0.08],
          [1.22 * side, 0.035, -0.16],
          [2.5 * side, 0.035, -0.48],
        ], 0.016, side < 0 ? mats.neonMagenta : mats.neonCyan, 22, 5);
        addBox(wing, 1.2, 0.025, 0.4, mats.panel, 1.35 * side, 0.028, -0.72, 0, -0.15 * side, 0);
        addBox(wing, 0.55, 0.02, 0.16, mats.hullDark, 1.8 * side, 0.04, -0.88, 0, -0.18 * side, 0);
        addCyl(wing, 0.045, 0.055, 1.2, 12, mats.trimDark, 1.45 * side, 0.045, -0.98, PI / 2, 0, 0);
        addTorus(wing, 0.068, 0.016, 8, 16, mats.trim, 1.45 * side, 0.045, -1.58);
        addSphere(wing, 0.05, 8, 8, mats.neonRed, 2.52 * side, 0.06, -0.46);
      };
      decorateWing(wingLGroup, -1);
      decorateWing(wingRGroup, 1);
      const muzzleMatL = new THREE.MeshBasicMaterial({
        color: 0x2ff4ff,
        toneMapped: false,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const muzzleMatR = muzzleMatL.clone();
      const muzzleL = addSphere(wingLGroup, 0.1, 12, 10, muzzleMatL, -1.45, 0.045, -1.63);
      const muzzleR = addSphere(wingRGroup, 0.1, 12, 10, muzzleMatR, 1.45, 0.045, -1.63);

      const buildThruster = (side) => {
        const g = new THREE.Group();
        g.name = side < 0 ? "ShipC_engine_L" : "ShipC_engine_R";
        g.position.set(side * 2.56, -0.36, -0.66);
        group.add(g);
        addCyl(g, 0.18, 0.23, 1.22, 18, mats.hullMid, 0, 0, 0, PI / 2, 0, 0);
        addTorus(g, 0.185, 0.028, 8, 20, mats.trim, 0, 0, -0.56);
        addTorus(g, 0.225, 0.02, 8, 20, mats.trimDark, 0, 0, 0.56);
        addBox(g, 0.06, 0.12, 0.92, mats.hullDark, side * 0.19, 0.06, 0.04);
        addBox(g, 0.03, 0.03, 0.68, side < 0 ? mats.neonMagenta : mats.neonCyan, side * 0.22, 0.13, -0.06);
        addBox(g, 0.04, 0.04, 0.2, mats.neonAmber, side * 0.08, -0.18, -0.2);
        const glow = addCyl(g, 0.15, 0.13, 0.045, 20, mats.engine, 0, 0, 0.61, PI / 2, 0, 0);
        addSphere(g, 0.07, 12, 10, mats.engine, 0, 0, 0.66);
        return { group: g, engine: glow };
      };
      const engL = buildThruster(-1);
      const engR = buildThruster(1);

      const rearEngineGroup = new THREE.Group();
      rearEngineGroup.name = "ShipC_rear_engines";
      group.add(rearEngineGroup);
      const buildRearEngine = (side) => {
        addCyl(rearEngineGroup, 0.3, 0.42, 1.3, 18, mats.hullDark, side * 1.3, -0.5, 14.7, PI / 2, 0, 0);
        addTorus(rearEngineGroup, 0.31, 0.05, 8, 22, mats.trimDark, side * 1.3, -0.5, 15.36);
        addTorus(rearEngineGroup, 0.24, 0.04, 8, 20, mats.trim, side * 1.3, -0.5, 15.4);
        addCyl(rearEngineGroup, 0.22, 0.2, 0.05, 20, mats.engine, side * 1.3, -0.5, 15.43, PI / 2, 0, 0);
        addBox(rearEngineGroup, 0.34, 0.08, 0.9, mats.hullMid, side * 1.3, -0.16, 14.6);
        addBox(rearEngineGroup, 0.05, 0.03, 0.62, side < 0 ? mats.neonMagenta : mats.neonCyan, side * 1.32, -0.11, 14.7);
      };
      buildRearEngine(-1);
      buildRearEngine(1);

      const hullGroup = new THREE.Group();
      hullGroup.name = "ShipC_hull";
      group.add(hullGroup);
      addBox(hullGroup, 0.18, 0.8, 5.8, mats.hull, -2.12, -0.8, 3.8);
      addBox(hullGroup, 0.18, 0.8, 5.8, mats.hull, 2.12, -0.8, 3.8);
      addBox(hullGroup, 0.18, 0.55, 4.2, mats.hull, -2.12, -0.9, 10.0);
      addBox(hullGroup, 0.18, 0.55, 4.2, mats.hull, 2.12, -0.9, 10.0);
      addBox(hullGroup, 4.25, 0.18, 0.4, mats.hullMid, 0, 1.72, 14.45);
      addBox(hullGroup, 4.25, 0.18, 0.4, mats.hullMid, 0, -1.38, 14.45);
      addBox(hullGroup, 4.2, 2.2, 0.16, mats.hullDark, 0, 0.1, 14.68);
      addBox(hullGroup, 0.9, 0.12, 0.32, mats.trimDark, 0, 1.78, 2.65);
      addBox(hullGroup, 0.9, 0.12, 0.32, mats.trimDark, 0, 1.78, 6.85);
      addBox(hullGroup, 0.9, 0.12, 0.32, mats.trimDark, 0, 1.78, 10.85);
      addBox(hullGroup, 0.06, 0.04, 15.2, mats.neonCyan, -2.19, 0.5, 6.0);
      addBox(hullGroup, 0.06, 0.04, 15.2, mats.neonMagenta, 2.19, 0.5, 6.0);
      for (let z = -1.2; z <= 13.8; z += 2.0) {
        addBox(hullGroup, 0.28, 0.08, 0.5, mats.trimDark, -2.14, -0.2, z);
        addBox(hullGroup, 0.28, 0.08, 0.5, mats.trimDark, 2.14, -0.2, z);
      }

      const cockpitLight = new THREE.PointLight(0x2ff4ff, 0.7, 4.5, 2);
      cockpitLight.position.set(0, 0.45, 0.35);
      cockpitGroup.add(cockpitLight);
      const livingLight = new THREE.PointLight(0xff2f9f, 2.1, 5.6, 2);
      livingLight.position.set(0, 1.28, 4.9);
      livingGroup.add(livingLight);
      const cargoLight = new THREE.PointLight(0xffb02e, 1.9, 5.6, 2);
      cargoLight.position.set(0, 1.28, 9.1);
      cargoGroup.add(cargoLight);
      const airlockLight = new THREE.PointLight(0xff3b5c, 1.3, 4.6, 2);
      airlockLight.position.set(0, 1.25, 12.4);
      airlockGroup.add(airlockLight);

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
      ];
      group.userData.shipModel = "ship-c.js";
      group.userData.cameraMode = "orbit";
      group.userData.cameraView = {
        position: [8.4, 6.6, 12.8],
        target: [0, -0.3, 6.4],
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
