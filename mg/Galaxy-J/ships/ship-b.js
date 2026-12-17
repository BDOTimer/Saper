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

      const pfdTex = makeTexture(768, 256, paintPfd);
      const sysTex = makeTexture(512, 256, paintSystems);
      const radarTex = makeTexture(512, 256, paintRadar);
      const auxLeftTex = makeTexture(320, 180, function (ctx, w, h) {
        paintAux(ctx, w, h, "THRUST VECTOR", "#5fe8ff", 0);
      });
      const auxRightTex = makeTexture(320, 180, function (ctx, w, h) {
        paintAux(ctx, w, h, "COMMS // CARGO", "#ffb454", 1);
      });

      addScreen(dashGroup, pfdTex, 0.82, 0.28, mats.frame, 0, -0.575, -1.20, -0.42, 0, 0, mats.glowCyan);
      addScreen(dashGroup, sysTex, 0.54, 0.27, mats.frame, -0.82, -0.59, -1.18, -0.42, 0.30, 0.04, mats.glowCyan);
      addScreen(dashGroup, radarTex, 0.54, 0.27, mats.frame, 0.82, -0.59, -1.18, -0.42, -0.30, -0.04, mats.glowAmber);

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
