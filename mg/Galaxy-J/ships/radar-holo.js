/* -----------------------------------------------------------------------------
 * radar-holo.js
 * Голографический тактический радар (HUD-оверлей).
 *
 * Идея:
 *   - Радар — это 2D-оверлей поверх основной сцены (свой Scene + ортокамера).
 *   - НЕ привязан к игровой камере — позиция задаётся anchorX/anchorY в долях экрана.
 *   - Внутри радара мир вращается относительно корабля, но сам радар неподвижен.
 *   - Враги — красные точки, станция — зелёная, планеты/звезда — жёлтые.
 *   - Сфера + плоское тактическое кольцо + сетка + "ножки" от точек к плоскости.
 *   - Опционально: тёмная стеклянная рамка/подложка, заголовок, легенда, диапазон.
 *
 * Использование:
 *   const radar = new RadarHolo(renderer, { range: 600 });
 *   radar.applyProfile({
 *     anchorX: 0.5, anchorY: 0.66, sizeRel: 0.138,
 *     theme: "crt",
 *     frame: { style: "crt", title: "TACTICAL RADAR", sub: "SHIP-C // NAV LINK" },
 *   });
 *   radar.applyProfile(null); // вернуть дефолтный вид (центр внизу, size=220, без рамки)
 *   radar.setContacts([...]);
 *   radar.update(dt, shipPos, shipQuat);
 *   radar.render();   // ← ПОСЛЕ composer.render()
 *
 * Зависимости: THREE (глобальный).
 * ---------------------------------------------------------------------------*/

const RADAR_THEMES = {
    cyan: {
        enemy: 0xff3333, station: 0x33ff55, star: 0xffee66, planet: 0xaa7777, other: 0xffffff,
        sphere: 0x44aaff, plane: 0x2255aa, grid: 0x44aaff, ring: 0x66ccff,
        accent: "#7fd0ff", accent2: "#ffd27a", text: "#e8f6ff",
        dim: "rgba(170,220,255,0.72)",
        bgTop: "rgba(5,18,32,0.92)", bgMid: "rgba(3,10,18,0.94)", bgBot: "rgba(1,5,10,0.96)",
        scan: "rgba(127,208,255,0.05)", frameStyle: "glass",
    },
    crt: {
        enemy: 0xff6257, station: 0x4dff8a, star: 0xffc44d, planet: 0xd08a5a, other: 0x9fd4ff,
        sphere: 0x5a9fe0, plane: 0x163a66, grid: 0x4a8fd0, ring: 0x9fd4ff,
        accent: "#9fd4ff", accent2: "#ffa028", text: "#e8f4ff",
        dim: "rgba(159,212,255,0.68)",
        bgTop: "rgba(6,19,34,0.92)", bgMid: "rgba(3,10,18,0.94)", bgBot: "rgba(1,5,10,0.96)",
        scan: "rgba(159,212,255,0.05)", frameStyle: "crt",
    },
    mint: {
        enemy: 0xff6b5e, station: 0x5dffb0, star: 0xffd27a, planet: 0xe0a86a, other: 0xd9ffea,
        sphere: 0x3fe39a, plane: 0x0f5c3b, grid: 0x2fbf83, ring: 0x9dffcf,
        accent: "#5dffb0", accent2: "#ffd27a", text: "#e6fff3",
        dim: "rgba(160,255,214,0.70)",
        bgTop: "rgba(3,21,14,0.92)", bgMid: "rgba(2,12,8,0.94)", bgBot: "rgba(1,6,4,0.96)",
        scan: "rgba(93,255,176,0.04)", frameStyle: "glass",
    },
};

class RadarHolo
{
    #renderer;
    #scene;
    #camera;
    #group;
    #frameGroup;
    #frameMesh;
    #frameCanvas;
    #frameCtx;
    #frameTexture;

    #viewZoom = 1;

    #range;
    #size;
    #flattenY;
    #tiltX;

    #layout = {
        anchorX: 0.5,
        anchorY: 0.85,
        sizeRel: null,
        theme: "cyan",
        frame: null,
    };

    #mats = null;

    #contactMeshes = new Map();
    #contactLines  = new Map();

    #shipPos  = new THREE.Vector3();
    #shipQuat = new THREE.Quaternion();

    constructor(renderer, opts = {})
    {
        if (!renderer) throw new Error("RadarHolo: renderer is required");

        this.#renderer = renderer;

        this.#range    = opts.range    ?? 500;
        this.#size     = opts.size     ?? 220;
        this.#flattenY = opts.flattenY ?? 0.5;
        this.#tiltX    = opts.tiltX    ?? 0.35;

        this.#scene = new THREE.Scene();

        const w = window.innerWidth;
        const h = window.innerHeight;
        this.#camera = new THREE.OrthographicCamera(
            -w / 2, w / 2, h / 2, -h / 2, 0.1, 1000
        );
        this.#camera.position.z = 100;

        this.#group = new THREE.Group();
        this.#group.name = "RadarHolo";
        this.#group.rotation.x = this.#tiltX;
        this.#scene.add(this.#group);

        this.#frameGroup = new THREE.Group();
        this.#frameGroup.name = "RadarHoloFrame";
        this.#frameGroup.position.z = -150;
        this.#scene.add(this.#frameGroup);

        this.#frameCanvas = document.createElement("canvas");
        this.#frameCanvas.width = 960;
        this.#frameCanvas.height = 640;
        this.#frameCtx = this.#frameCanvas.getContext("2d");
        this.#frameTexture = new THREE.CanvasTexture(this.#frameCanvas);
        this.#frameTexture.colorSpace = THREE.SRGBColorSpace;
        this.#frameTexture.minFilter = THREE.LinearFilter;
        this.#frameTexture.magFilter = THREE.LinearFilter;
        this.#frameTexture.generateMipmaps = false;

        const frameMat = new THREE.MeshBasicMaterial({
            map: this.#frameTexture,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
        });
        this.#frameMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(this.#size * 2.4, this.#size * 1.6),
            frameMat
        );
        this.#frameMesh.renderOrder = -10;
        this.#frameGroup.add(this.#frameMesh);

        this.#createRadarSphere();
        this.#createTacticalPlane();
        this.#applyTheme();
        this.#applyLayout();

        this._onResize = () => this.#resize();
        window.addEventListener("resize", this._onResize);
    }

    applyProfile(profile)
    {
        if (!profile) {
            this.#layout = {
                anchorX: 0.5,
                anchorY: 0.85,
                sizeRel: null,
                theme: "cyan",
                frame: null,
            };
        } else {
            const theme = RADAR_THEMES[profile.theme] ? profile.theme : "cyan";
            let frame = null;
            const f = profile.frame;
            if (f && f.enabled !== false) {
                const style = (f.style === "crt" || f.style === "glass")
                    ? f.style
                    : RADAR_THEMES[theme].frameStyle;
                frame = {
                    style,
                    title: f.title ? String(f.title) : "TACTICAL RADAR",
                    sub: f.sub ? String(f.sub) : "",
                    status: f.status ? String(f.status) : "LINK // ACTIVE",
                    footerRight: f.footerRight ? String(f.footerRight) : "",
                    legend: f.legend !== false,
                };
            }
            this.#layout = {
                anchorX: Number.isFinite(+profile.anchorX) ? +profile.anchorX : 0.5,
                anchorY: Number.isFinite(+profile.anchorY) ? +profile.anchorY : 0.85,
                sizeRel: profile.sizeRel != null && Number.isFinite(+profile.sizeRel) && +profile.sizeRel > 0
                    ? +profile.sizeRel
                    : null,
                theme,
                frame,
            };
        }

        this.#applyTheme();
        if (this.#layout.frame) this.#drawFrame();
        this.#applyLayout();
    }

    setLayout(patch)
    {
        if (!patch) return;
        const next = {
            anchorX: this.#layout.anchorX,
            anchorY: this.#layout.anchorY,
            sizeRel: this.#layout.sizeRel,
            theme: this.#layout.theme,
            frame: this.#layout.frame,
        };
        if (Object.prototype.hasOwnProperty.call(patch, "frame")) {
            next.frame = patch.frame;
        }
        if (Object.prototype.hasOwnProperty.call(patch, "anchorX")) next.anchorX = patch.anchorX;
        if (Object.prototype.hasOwnProperty.call(patch, "anchorY")) next.anchorY = patch.anchorY;
        if (Object.prototype.hasOwnProperty.call(patch, "sizeRel")) next.sizeRel = patch.sizeRel;
        if (Object.prototype.hasOwnProperty.call(patch, "theme")) next.theme = patch.theme;
        this.applyProfile(next);
    }

    setViewZoom(zoom)
    {
        const z = Number.isFinite(+zoom) && +zoom > 0.1 ? +zoom : 1;
        if (Math.abs(z - this.#viewZoom) < 1e-4) return;
        this.#viewZoom = z;
        this.#applyLayout();
    }

    setTheme(theme)
    {
        const name = RADAR_THEMES[theme] ? theme : "cyan";
        this.#layout.theme = name;
        this.#layout.frame = this.#layout.frame
            ? Object.assign({}, this.#layout.frame, { style: RADAR_THEMES[name].frameStyle })
            : null;
        this.#applyTheme();
        if (this.#layout.frame) this.#drawFrame();
    }

    // -----------------------------------------------------------------
    //  Геометрия радара
    // -----------------------------------------------------------------
    #createRadarSphere()
    {
        const geo = new THREE.SphereGeometry(this.#size, 8, 8);
        const mat = new THREE.MeshBasicMaterial({
            color: 0x44aaff,
            transparent: true,
            opacity: 0.04,
            wireframe: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
        });
        const sphere = new THREE.Mesh(geo, mat);
        this.#group.add(sphere);

        this.#mats = this.#mats || {};
        this.#mats.sphere = mat;
    }

    #createTacticalPlane()
    {
        const geo = new THREE.CircleGeometry(this.#size, 128);
        const mat = new THREE.MeshBasicMaterial({
            color: 0x2255aa,
            transparent: true,
            opacity: 0.14,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
        });
        const plane = new THREE.Mesh(geo, mat);
        plane.rotation.x = -Math.PI / 2;
        this.#group.add(plane);

        const gridMat = new THREE.LineBasicMaterial({
            color: 0x44aaff,
            transparent: true,
            opacity: 0.25,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });

        for (let i = 1; i <= 4; i++) {
            const r = (this.#size / 4) * i;
            const pts = [];
            for (let a = 0; a <= 64; a++) {
                const t = (a / 64) * Math.PI * 2;
                pts.push(new THREE.Vector3(Math.cos(t) * r, 0, Math.sin(t) * r));
            }
            const g = new THREE.BufferGeometry().setFromPoints(pts);
            this.#group.add(new THREE.Line(g, gridMat));
        }

        for (let i = 0; i < 8; i++) {
            const t = (i / 8) * Math.PI * 2;
            const g = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(
                    Math.cos(t) * this.#size, 0, Math.sin(t) * this.#size
                ),
            ]);
            this.#group.add(new THREE.Line(g, gridMat));
        }

        const ringPts = [];
        for (let a = 0; a <= 96; a++) {
            const t = (a / 96) * Math.PI * 2;
            ringPts.push(new THREE.Vector3(
                Math.cos(t) * this.#size, 0, Math.sin(t) * this.#size
            ));
        }
        const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
        const ringMat = new THREE.LineBasicMaterial({
            color: 0x66ccff,
            transparent: true,
            opacity: 0.6,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });
        this.#group.add(new THREE.Line(ringGeo, ringMat));

        this.#mats.plane = mat;
        this.#mats.grid = gridMat;
        this.#mats.ring = ringMat;
    }

    #applyTheme()
    {
        const pal = RADAR_THEMES[this.#layout.theme] || RADAR_THEMES.cyan;
        if (this.#mats) {
            this.#mats.sphere.color.setHex(pal.sphere);
            this.#mats.plane.color.setHex(pal.plane);
            this.#mats.grid.color.setHex(pal.grid);
            this.#mats.ring.color.setHex(pal.ring);
        }
        for (const [id, mesh] of this.#contactMeshes) {
            const color = this.#getContactColor({ kind: mesh.userData.kind });
            mesh.material.color.setHex(color);
            const line = this.#contactLines.get(id);
            if (line) line.material.color.setHex(color);
        }
    }

    #applyLayout()
    {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const lay = this.#layout;

        const vz = this.#viewZoom || 1;
        const px = (lay.anchorX - 0.5) * w * vz;
        const py = (0.5 - lay.anchorY) * h * vz;
        const radius = lay.sizeRel != null ? Math.max(24, lay.sizeRel * h) : this.#size;
        const k = (radius / this.#size) * vz;

        this.#group.position.set(px, py, -140);
        this.#group.scale.set(k, k * this.#flattenY, k);

        this.#frameGroup.position.set(px, py, -150);
        this.#frameGroup.scale.set(k, k, 1);
        this.#frameGroup.visible = !!lay.frame;
    }

    // -----------------------------------------------------------------
    //  Рамка / подложка
    // -----------------------------------------------------------------
    #framePath(ctx, style, W, H, inset)
    {
        const x = inset, y = inset, w = W - inset * 2, h = H - inset * 2;
        ctx.beginPath();
        if (style === "crt") {
            const r = Math.min(28, w / 8, h / 8);
            ctx.moveTo(x + r, y);
            ctx.lineTo(x + w - r, y);
            ctx.quadraticCurveTo(x + w, y, x + w, y + r);
            ctx.lineTo(x + w, y + h - r);
            ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
            ctx.lineTo(x + r, y + h);
            ctx.quadraticCurveTo(x, y + h, x, y + h - r);
            ctx.lineTo(x, y + r);
            ctx.quadraticCurveTo(x, y, x + r, y);
            ctx.closePath();
        } else {
            const cTL = 32, cTR = 12, cBR = 32, cBL = 12;
            ctx.moveTo(x + cTL, y);
            ctx.lineTo(x + w - cTR, y);
            ctx.lineTo(x + w, y + cTR);
            ctx.lineTo(x + w, y + h - cBR);
            ctx.lineTo(x + w - cBR, y + h);
            ctx.lineTo(x + cBL, y + h);
            ctx.lineTo(x, y + h - cBL);
            ctx.lineTo(x, y + cTL);
            ctx.closePath();
        }
    }

    #drawFrame()
    {
        const f = this.#layout.frame;
        const ctx = this.#frameCtx;
        if (!f || !ctx) return;

        const pal = RADAR_THEMES[this.#layout.theme] || RADAR_THEMES.cyan;
        const W = 960, H = 640;
        const style = f.style === "crt" ? "crt" : "glass";
        const accent = pal.accent, accent2 = pal.accent2, text = pal.text;

        ctx.clearRect(0, 0, W, H);
        ctx.save();
        ctx.textBaseline = "alphabetic";

        this.#framePath(ctx, style, W, H, 8);
        const bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, pal.bgTop);
        bg.addColorStop(0.52, pal.bgMid);
        bg.addColorStop(1, pal.bgBot);
        ctx.fillStyle = bg;
        ctx.fill();

        ctx.save();
        this.#framePath(ctx, style, W, H, 8);
        ctx.clip();
        for (let y = 12; y < H - 12; y += 6) {
            ctx.fillStyle = pal.scan;
            ctx.fillRect(0, y, W, 2);
        }
        if (style === "glass") {
            const sheen = ctx.createLinearGradient(0, 0, 420, 260);
            sheen.addColorStop(0, "rgba(255,255,255,0.055)");
            sheen.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = sheen;
            ctx.fillRect(0, 0, 480, 280);
        }
        ctx.restore();

        ctx.save();
        ctx.shadowColor = accent;
        ctx.shadowBlur = style === "crt" ? 18 : 12;
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.82;
        ctx.lineWidth = 3;
        this.#framePath(ctx, style, W, H, 8);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = 0.26;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.5;
        this.#framePath(ctx, style, W, H, 17);
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = accent;
        ctx.fillStyle = accent;
        if (style === "glass") {
            ctx.globalAlpha = 0.7;
            ctx.fillRect(40, 22, 7, 36);
            ctx.globalAlpha = 0.45;
            ctx.fillRect(880, 22, 7, 36);
            ctx.globalAlpha = 1;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(36, H - 34);
            ctx.lineTo(36, H - 70);
            ctx.lineTo(70, H - 70);
            ctx.moveTo(W - 36, 34);
            ctx.lineTo(W - 36, 70);
            ctx.lineTo(W - 70, 70);
            ctx.stroke();
        } else {
            ctx.globalAlpha = 0.85;
            ctx.fillRect(36, 24, 8, 36);
            ctx.globalAlpha = 0.55;
            ctx.fillRect(916, 24, 8, 36);
            ctx.globalAlpha = 1;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(34, H - 34);
            ctx.lineTo(58, H - 34);
            ctx.moveTo(W - 34, 34);
            ctx.lineTo(W - 58, 34);
            ctx.stroke();
        }

        ctx.globalAlpha = 0.32;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(28, 320);
        ctx.lineTo(62, 320);
        ctx.moveTo(W - 28, 320);
        ctx.lineTo(W - 62, 320);
        ctx.stroke();
        ctx.globalAlpha = 1;

        const titleSize = 40;
        const titleFont = `bold ${titleSize}px Consolas, "Segoe UI", monospace`;
        ctx.font = titleFont;
        ctx.textAlign = "left";
        ctx.fillStyle = text;
        const titleX = 60;
        const titleBase = 55;
        ctx.fillText(f.title, titleX, titleBase);
        const titleW = ctx.measureText(f.title).width;

        const statusFont = 'bold 25px Consolas, "Segoe UI", monospace';
        ctx.font = statusFont;
        ctx.textAlign = "right";
        ctx.fillStyle = accent2;
        const statusX = 912;
        const statusBase = 54;
        ctx.fillText(f.status, statusX, statusBase);
        const statusW = ctx.measureText(f.status).width;

        if (f.sub) {
            ctx.font = 'bold 22px Consolas, "Segoe UI", monospace';
            ctx.textAlign = "left";
            ctx.fillStyle = pal.dim;
            const subX = titleX + titleW + 24;
            const maxW = statusX - statusW - 24 - subX;
            if (maxW > 80) {
                let sub = f.sub;
                while (ctx.measureText(sub).width > maxW && sub.length > 4) {
                    sub = sub.slice(0, -2);
                }
                if (sub !== f.sub) sub += "…";
                ctx.fillText(sub, subX, 53);
            }
        }

        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.30;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(38, 74);
        ctx.lineTo(W - 38, 74);
        ctx.stroke();
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(38, 74);
        ctx.lineTo(122, 74);
        ctx.stroke();
        ctx.globalAlpha = 1;

        if (f.legend) {
            const items = [
                [pal.enemy, "HOSTILE"],
                [pal.station, "STATION"],
                [pal.star, "CELESTIAL"],
            ];
            const legendBase = 611;
            ctx.font = 'bold 23px Consolas, "Segoe UI", monospace';
            let lx = 42;
            for (const [color, label] of items) {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(lx + 7, legendBase - 8, 7, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = pal.dim;
                ctx.textAlign = "left";
                ctx.fillText(label, lx + 24, legendBase);
                lx += 24 + ctx.measureText(label).width + 30;
            }
        }

        if (f.footerRight) {
            ctx.font = 'bold 23px Consolas, "Segoe UI", monospace';
            ctx.textAlign = "right";
            ctx.fillStyle = accent2;
            ctx.fillText(f.footerRight, 920, 611);
        }

        ctx.restore();
        this.#frameTexture.needsUpdate = true;
    }

    // -----------------------------------------------------------------
    //  Контакты
    // -----------------------------------------------------------------
    setContacts(contacts)
    {
        const seen = new Set();

        const invQuat = this.#shipQuat.clone().invert();
        const       R = this.#range;

        for (const c of contacts)
        {
            const dist    = c.pos.distanceTo(this.#shipPos);
            const isShown = this.#contactMeshes.has(c.id);
            if (dist > (isShown ? R * 1.05 : R * 0.95)) continue;

            seen.add(c.id);

            let mesh = this.#contactMeshes.get(c.id);
            let line = this.#contactLines.get(c.id);

            const kind    = c.kind || "other";
            const color   = this.#getContactColor(c);
            const r       = this.#getContactSize(c);
            const opacity = this.#getContactOpacity(c);

            if (!mesh) {
                const geo = new THREE.SphereGeometry(r, 8, 8);
                const mat = new THREE.MeshBasicMaterial({
                    color,
                    transparent: true,
                    opacity,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false,
                    toneMapped: false,
                });
                mesh = new THREE.Mesh(geo, mat);
                mesh.userData.kind = kind;

                this.#group.add(mesh);
                this.#contactMeshes.set(c.id, mesh);

                const lineGeo = new THREE.BufferGeometry();
                lineGeo.setAttribute("position",
                    new THREE.BufferAttribute(new Float32Array(6), 3));
                const lineMat = new THREE.LineBasicMaterial({
                    color,
                    transparent: true,
                    opacity: opacity * 0.6,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false,
                });
                line = new THREE.Line(lineGeo, lineMat);
                line.userData.kind = kind;
                this.#group.add(line);
                this.#contactLines.set(c.id, line);
            } else {
                mesh.userData.kind = kind;
                mesh.material.color.setHex(color);
                if (line) {
                    line.userData.kind = kind;
                    line.material.color.setHex(color);
                }
            }

            const rel = c.pos.clone().sub(this.#shipPos);
            rel.applyQuaternion(invQuat);
            rel.multiplyScalar(this.#size / R);
            if (rel.length() > this.#size) rel.setLength(this.#size);

            mesh.position.copy(rel);

            const arr = line.geometry.attributes.position.array;
            arr[0] = rel.x; arr[1] = 0;     arr[2] = rel.z;
            arr[3] = rel.x; arr[4] = rel.y; arr[5] = rel.z;
            line.geometry.attributes.position.needsUpdate = true;
            line.geometry.computeBoundingSphere();
        }

        for (const [id, mesh] of this.#contactMeshes) {
            if (seen.has(id)) continue;

            this.#group.remove(mesh);
            mesh.geometry.dispose();
            mesh.material.dispose();
            this.#contactMeshes.delete(id);

            const line = this.#contactLines.get(id);
            if (line) {
                this.#group.remove(line);
                line.geometry.dispose();
                line.material.dispose();
                this.#contactLines.delete(id);
            }
        }
    }

    #getContactColor(c)
    {
        const pal = RADAR_THEMES[this.#layout.theme] || RADAR_THEMES.cyan;
        if (c.kind === "enemy")   return pal.enemy;
        if (c.kind === "station") return pal.station;
        if (c.kind === "star")    return pal.star;
        if (c.kind === "planet")  return pal.planet;
        return pal.other;
    }

    #getContactSize(c)
    {
        if (c.kind === "enemy")   return 5;
        if (c.kind === "station") return 4;
        if (c.kind === "star")    return 5;
        if (c.kind === "planet")  return 4;
        return 3;
    }

    #getContactOpacity(c)
    {
        if (c.kind === "star")   return 1.0;
        if (c.kind === "planet") return 0.9;
        return 0.9;
    }

    // -----------------------------------------------------------------
    //  Обновление / рендер
    // -----------------------------------------------------------------
    update(dt, shipPos, shipQuat)
    {
        if (shipPos)  this.#shipPos.copy(shipPos);
        if (shipQuat) this.#shipQuat.copy(shipQuat);
    }

    render()
    {
        const r = this.#renderer;
        r.autoClear = false;
        r.clearDepth();
        r.render(this.#scene, this.#camera);
        r.autoClear = true;
    }

    renderToTarget(renderer, target, width, height)
    {
        if (!renderer || !target) return;
        const w = Math.max(1, width || 960);
        const h = Math.max(1, height || 640);
        const cam = this.#camera;
        const oldLeft = cam.left, oldRight = cam.right, oldTop = cam.top, oldBottom = cam.bottom;

        cam.left = -w / 2;
        cam.right = w / 2;
        cam.top = h / 2;
        cam.bottom = -h / 2;
        cam.updateProjectionMatrix();

        const k = w / (2.4 * this.#size);
        this.#group.position.set(0, 0, -140);
        this.#group.scale.set(k, k * this.#flattenY, k);
        this.#frameGroup.position.set(0, 0, -150);
        this.#frameGroup.scale.set(k, k, 1);
        this.#frameGroup.visible = !!this.#layout.frame;

        const prevTarget = renderer.getRenderTarget();
        const prevAutoClear = renderer.autoClear;
        const prevClearColor = new THREE.Color();
        renderer.getClearColor(prevClearColor);
        const prevClearAlpha = renderer.getClearAlpha();

        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 0);
        renderer.autoClear = false;
        renderer.clear();
        renderer.render(this.#scene, cam);
        renderer.setRenderTarget(prevTarget);
        renderer.setClearColor(prevClearColor, prevClearAlpha);
        renderer.autoClear = prevAutoClear;

        cam.left = oldLeft;
        cam.right = oldRight;
        cam.top = oldTop;
        cam.bottom = oldBottom;
        cam.updateProjectionMatrix();
        this.#applyLayout();
    }

    dispose()
    {
        window.removeEventListener("resize", this._onResize);
        this.#frameMesh.geometry.dispose();
        this.#frameMesh.material.dispose();
        this.#frameTexture.dispose();
        for (const [, mesh] of this.#contactMeshes) {
            this.#group.remove(mesh);
            mesh.geometry.dispose();
            mesh.material.dispose();
        }
        for (const [, line] of this.#contactLines) {
            this.#group.remove(line);
            line.geometry.dispose();
            line.material.dispose();
        }
        this.#contactMeshes.clear();
        this.#contactLines.clear();
        this.#scene.remove(this.#frameGroup);
        this.#scene.remove(this.#group);
    }

    #resize()
    {
        const w = window.innerWidth;
        const h = window.innerHeight;

        this.#camera.left   = -w / 2;
        this.#camera.right  =  w / 2;
        this.#camera.top    =  h / 2;
        this.#camera.bottom = -h / 2;
        this.#camera.updateProjectionMatrix();

        this.#applyLayout();
    }
}

window.RadarHolo = RadarHolo;
