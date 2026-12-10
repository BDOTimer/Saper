/* ═══════════════════════════════════════════════════════════════════
   КОСМОС ЗА ИЛЛЮМИНАТОРАМИ — всё, что видно снаружи корабля.

   Планета АВРОРА: океаны и материки, облачный слой, ночные огни
   городов на тёмной стороне, голубое сияние атмосферы.
   Звезда ГЕЛИОС-9: кипящая фотосфера, оранжевая корона, свет.
   Звёздное небо: тысячи звёзд, которые в полёте проносятся мимо.
   Станция МЕРИДИАН-9 у планеты с мигающим маяком.
   Пыль за бортом: в полёте проносится мимо окон, ощущается скорость.

   Корабль стоит на месте, а движется космос вокруг него — поэтому
   из иллюминаторов всегда видно «путешествие».
   ═══════════════════════════════════════════════════════════════════ */
window.IKAR = window.IKAR || {};

IKAR.SpaceEnvironment = class SpaceEnvironment {
  constructor(game, scene){
    this.game = game;
    const C = IKAR.Config.space;
    const U = IKAR.Utils;
    this.root = new THREE.Group();     // весь космос как единое целое
    scene.add(this.root);

    /* прогрев текстур — на загрузочном экране честно показываем этапы */
    game.hud.boot('ГЕНЕРАЦИЯ ПОВЕРХНОСТИ АВРОРЫ…');
    const planet = IKAR.TextureShop.planetMaps();
    game.hud.boot('ГЕНЕРАЦИЯ ОБЛАЧНОГО СЛОЯ…');
    const clouds = IKAR.TextureShop.clouds();
    game.hud.boot('ФОТОСФЕРА ГЕЛИОСА-9…');
    const starTex = IKAR.TextureShop.starSurface();
    const sprite = IKAR.TextureShop.sprite();
    const sky = IKAR.TextureShop.sky();

    /* небесная дымка — гигантский градиентный кокон вокруг корабля */
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(9000, 32, 20),
      new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    dome.renderOrder = -10;
    scene.add(dome);

    /* ── ЗВЁЗДНОЕ НЕБО: 3200 звёзд вокруг корабля ── */
    const N = C.stars.count;
    this.starHalf = C.stars.half;
    this.starArr = new Float32Array(N * 3);
    const colArr = new Float32Array(N * 3);
    const band = new THREE.Vector3(Math.sin(0.62), Math.cos(0.62), 0.25).normalize();
    const d = new THREE.Vector3();
    for (let i = 0; i < N; i++){
      d.set(U.rng() * 2 - 1, U.rng() * 2 - 1, U.rng() * 2 - 1);
      if (d.lengthSq() < 1e-4) d.set(0, 1, 0);
      d.normalize();
      /* часть звёзд собираем в «галактическую полосу» — как Млечный Путь */
      if (i < 1900){ const hh = d.dot(band); d.addScaledVector(band, -hh * (0.82 + 0.14 * U.rng())).normalize(); }
      const rad = C.stars.inner + (this.starHalf - C.stars.inner) * Math.pow(U.rng(), 0.75);
      this.starArr[i * 3] = d.x * rad; this.starArr[i * 3 + 1] = d.y * rad; this.starArr[i * 3 + 2] = d.z * rad;
      const t = U.rng();
      const col = t < 0.62 ? [0.72, 0.8, 0.92] : t < 0.85 ? [0.9, 0.88, 0.8] : t < 0.96 ? [0.92, 0.78, 0.6] : [0.9, 0.62, 0.5];
      const br = 0.55 + 0.5 * U.rng() * U.rng();
      colArr[i * 3] = col[0] * br; colArr[i * 3 + 1] = col[1] * br; colArr[i * 3 + 2] = col[2] * br;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(this.starArr, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      size: C.stars.size, sizeAttenuation: false, map: sprite, vertexColors: true, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    scene.add(this.stars);

    /* ── ПЫЛЬ ЗА БОРТОМ: в полёте проносится мимо окон ── */
    this.dustHalf = C.dust.half;
    this.dustArr = new Float32Array(C.dust.count * 3);
    for (let i = 0; i < C.dust.count; i++){
      this.dustArr[i * 3] = (U.rng() * 2 - 1) * this.dustHalf;
      this.dustArr[i * 3 + 1] = 1.5 + (U.rng() * 2 - 1) * this.dustHalf;
      this.dustArr[i * 3 + 2] = (U.rng() * 2 - 1) * this.dustHalf;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustArr, 3));
    this.dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      size: C.dust.size, map: sprite, color: 0xaac8ee, transparent: true, opacity: 0.5,
      sizeAttenuation: true, depthWrite: false, fog: false
    }));
    this.dust.frustumCulled = false;
    this.dust.visible = false;
    scene.add(this.dust);

    /* ── ЗВЕЗДА ГЕЛИОС-9: поверхность + корона из сияющих оболочек ── */
    const starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(C.star.r, 48, 32),
      new THREE.MeshBasicMaterial({ map: starTex, fog: false })
    );
    starMesh.material.color.setRGB(3.0, 2.35, 1.75);   // «перегрет» — даёт свечение
    this.starPos = new THREE.Vector3(...C.star.pos);
    starMesh.position.copy(this.starPos);
    this.root.add(starMesh);
    const shell = (r, color, opacity) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(r, 48, 32),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false, fog: false })
      );
      m.position.copy(this.starPos);
      m.renderOrder = 2;
      this.root.add(m);
    };
    shell(C.star.r * 1.33, 0xffa14f, 0.10);
    const HALO = [0xff8a3d, 0xf97038, 0xe85a30, 0xd44a2a, 0xc04024];
    [[1.5, 0.05], [1.9, 0.04], [2.3, 0.03], [2.7, 0.02], [3.1, 0.01]].forEach(([m, o], i) => shell(C.star.r * m, HALO[i], o));

    /* ── ПЛАНЕТА АВРОРА: поверхность, облака, огни, атмосфера ── */
    this.planetPos = new THREE.Vector3(...C.planet.pos);
    this.planetR = C.planet.r;
    const planetG = new THREE.Group();
    planetG.position.copy(this.planetPos);
    planetG.rotation.z = 0.35;                          // планета слегка наклонена
    this.root.add(planetG);
    this.surface = new THREE.Mesh(
      new THREE.SphereGeometry(this.planetR, 96, 64),
      new THREE.MeshStandardMaterial({
        map: planet.day, bumpMap: planet.bump, bumpScale: 0.8,
        emissiveMap: planet.city, emissive: 0xffb36b, emissiveIntensity: 0.75,  // огни городов на ночной стороне
        roughness: 0.95, metalness: 0
      })
    );
    planetG.add(this.surface);
    this.clouds = new THREE.Mesh(
      new THREE.SphereGeometry(this.planetR * 1.018, 72, 48),
      new THREE.MeshLambertMaterial({ map: clouds, transparent: true, depthWrite: false, fog: false })
    );
    this.clouds.renderOrder = 1;
    planetG.add(this.clouds);
    [[1.06, 0.16], [1.11, 0.08]].forEach(([m, o], i) => {   // сияние атмосферы
      const a = new THREE.Mesh(
        new THREE.SphereGeometry(this.planetR * m, 48, 32),
        new THREE.MeshBasicMaterial({ color: 0x4db8ff, transparent: true, opacity: o, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false, fog: false })
      );
      a.renderOrder = 2 + i;
      planetG.add(a);
    });

    /* ── СТАНЦИЯ МЕРИДИАН-9: куб с солнечными панелями и маяком ── */
    this.stationPos = new THREE.Vector3(...C.station.pos);
    const st = new THREE.Group();
    st.position.copy(this.stationPos);
    this.root.add(st);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(22, 22, 22),
      new THREE.MeshStandardMaterial({ map: IKAR.TextureShop.wall(), metalness: 0.35, roughness: 0.55, fog: false }));
    st.add(hull);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(4, 70, 1),
      new THREE.MeshStandardMaterial({ map: IKAR.TextureShop.solar(), metalness: 0.45, roughness: 0.5, emissive: 0x0a1e3c, emissiveIntensity: 0.5, fog: false }));
    panel.rotation.x = Math.PI / 2;
    st.add(panel);
    const nodeMat = new THREE.MeshStandardMaterial({ color: 0x0a2233, emissive: 0x66ccff, emissiveIntensity: 1.0, roughness: 0.4, fog: false });
    [-13, 13].forEach(x => {
      const node = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 12), nodeMat);
      node.position.set(x, 0, 0);
      st.add(node);
    });
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 16, 8),
      new THREE.MeshStandardMaterial({ color: 0x8f9aa8, metalness: 0.5, roughness: 0.5, fog: false }));
    ant.position.set(0, 18, 0);
    st.add(ant);
    new IKAR.BeaconLight(game, 0, 26.5, 0, 0xff4455, 2.4).addTo(st);  // мигающий маяк

    /* солнечный свет от звезды попадает в окна корабля */
    this.sun = new THREE.DirectionalLight(0xffe2b8, 0.55);
    scene.add(this.sun);
    scene.add(this.sun.target);
  }

  /* расстояние до объекта (для радара и «стоп-сигналов» полёта) */
  distTo(v){
    this._tmp = this._tmp || new THREE.Vector3();
    return this._tmp.copy(v).add(this.root.position).length();
  }

  /* полёт: космос уходит назад, звёзды и пыль переносятся вокруг корабля */
  shift(dx, dy, dz, flying){
    if (dx || dy || dz){
      const U = IKAR.Utils, H = this.starHalf;
      for (let i = 0; i < this.starArr.length; i += 3){
        this.starArr[i] = U._wrap(this.starArr[i] + dx, H);
        this.starArr[i + 1] = U._wrap(this.starArr[i + 1] + dy, H);
        this.starArr[i + 2] = U._wrap(this.starArr[i + 2] + dz, H);
      }
      this.stars.geometry.attributes.position.needsUpdate = true;
    }
    /* пыль: видна только в полёте; от камеры отталкивается, чтобы не «размазывалась» */
    this.dust.visible = flying;
    const DH = this.dustHalf;
    let touched = false;
    for (let i = 0; i < this.dustArr.length; i += 3){
      let X = IKAR.Utils._wrap(this.dustArr[i] + dx, DH);
      let Y = IKAR.Utils._wrap(this.dustArr[i + 1] + dy, DH);
      let Z = IKAR.Utils._wrap(this.dustArr[i + 2] + dz, DH);
      if (X * X + Y * Y + Z * Z < 1.44){ X += DH * 0.7; Y += DH * 0.35; touched = true; }
      this.dustArr[i] = X; this.dustArr[i + 1] = Y; this.dustArr[i + 2] = Z;
    }
    if (touched || dx || dy || dz) this.dust.geometry.attributes.position.needsUpdate = true;
  }

  /* жизнь космоса: планета вращается, облака плывут, светит звезда */
  update(dt){
    this.surface.rotation.y += 0.004 * dt;
    this.clouds.rotation.y += 0.006 * dt;
    this.sun.position.copy(this.starPos).add(this.root.position);
    this.sun.target.position.set(0, 0, 0);
  }
};

/* «перенос по кругу»: звёзды всегда остаются вокруг корабля */
IKAR.Utils._wrap = (v, H) => ((v + H) % (2 * H) + 2 * H) % (2 * H) - H;
