import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { GROUND_Y, TANK_LIFT } from '../config.js';
import { uTime, uScale } from './uniforms.js';
import { domeMat, sandGroundMat, glassMat, waterMat } from './materials.js';

export class Engine {
  constructor(container) {
    this.clock = new THREE.Clock();
    this.viewLayout = null;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020810);
    this.scene.fog = new THREE.FogExp2(0x04101a, 0.014);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
    this.camera.position.set(9.5, 11.5, 19.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 5.5, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 55;
    this.controls.maxPolarAngle = 1.45;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.6;
    pmrem.dispose();

    this.keyLight = new THREE.DirectionalLight(0xfff2e0, 2.6);
    this.keyLight.position.set(14, 26, 12);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.left = -18;
    this.keyLight.shadow.camera.right = 18;
    this.keyLight.shadow.camera.top = 24;
    this.keyLight.shadow.camera.bottom = -6;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 70;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.03;
    this.keyLight.target.position.set(0, 5.2, 0);
    this.scene.add(this.keyLight, this.keyLight.target);

    const rim = new THREE.DirectionalLight(0x7fd8ff, 1.1);
    rim.position.set(-16, 14, -14);
    this.scene.add(rim);
    this.scene.add(new THREE.HemisphereLight(0x8fd4ff, 0x0a1420, 0.5));

    this.composer = new EffectComposer(
      this.renderer,
      new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
    );
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.65, 0.8);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this._buildDecor();
    this.resize();
  }

  _buildDecor() {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(160, 48, 32), domeMat);
    this.scene.add(dome);

    const ground = new THREE.Mesh(new THREE.CircleGeometry(42, 64), sandGroundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = GROUND_Y;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.water = new THREE.Mesh(new THREE.CircleGeometry(44, 96), waterMat);
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = GROUND_Y + 0.018;
    this.water.renderOrder = 0;
    this.scene.add(this.water);
  }

  fitCamera({ halfWidth, height, count, xFactor = 0.42 }) {
    this.viewLayout = { halfWidth, height, count, xFactor };
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const distV = (height + count + 1) / 2 / tan;
    const distH = halfWidth / (tan * this.camera.aspect);
    const dist = Math.max(distV, distH) * 1.18;

    this.controls.target.set(0, TANK_LIFT + height * 0.45, 0);
    this.camera.position.set(dist * xFactor, TANK_LIFT + height * 0.45 + dist * 0.28, dist * 0.86);
    this.controls.maxDistance = Math.max(55, dist * 2.2);
    this.scene.fog.density = 0.014 * Math.min(1, 24 / dist);
    this.controls.update();
    return dist;
  }

  fitLight({ halfSpan, height }) {
    const k = this.keyLight;
    k.position.set(Math.max(14, halfSpan + 4), Math.max(26, TANK_LIFT + height + 13), 12);
    k.target.position.set(0, TANK_LIFT + height * 0.4, 0);
    const sc = k.shadow.camera;
    const span = Math.max(halfSpan + 3, height * 0.75 + 5);
    sc.left = -span;
    sc.right = span;
    sc.top = span + 8;
    sc.bottom = -10;
    sc.near = 1;
    sc.far = Math.max(70, height * 3 + 40);
    sc.updateProjectionMatrix();
  }

  applyQuality(quality) {
    const pr = quality === 'high'
      ? Math.min(devicePixelRatio, 2)
      : quality === 'medium' ? Math.min(devicePixelRatio, 1.5) : 1;
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);

    const shadowSize = quality === 'high' ? 2048 : 1024;
    if (this.keyLight.shadow.mapSize.x !== shadowSize) {
      this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }

    this.bloomPass.enabled = quality !== 'low';
    this.bloomPass.strength = quality === 'high' ? 0.45 : 0.32;

    waterMat.uniforms.uDetail.value = quality === 'low' ? 0 : 2;
    waterMat.uniforms.uIntensity.value = quality === 'low' ? 0.72 : quality === 'high' ? 0.98 : 0.9;

    const refraction = quality !== 'low';
    if ((glassMat.transmission > 0) !== refraction) {
      glassMat.transmission = refraction ? 1 : 0;
      glassMat.transparent = !refraction;
      glassMat.opacity = refraction ? 1 : 0.16;
      glassMat.needsUpdate = true;
    }

    this.resize();
    return { refraction };
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    uScale.value = h * this.renderer.getPixelRatio() /
      (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    if (this.viewLayout) this.fitCamera(this.viewLayout);
  }

  tick(dt) {
    uTime.value += dt;
    this.controls.update();
  }

  render() {
    this.composer.render();
  }
}
