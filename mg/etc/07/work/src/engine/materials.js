import * as THREE from 'three';
import { PALETTE } from '../config.js';
import { makeJewelMaps, makeSandCanvas, makeMetalMaps, texOf } from './textures.js';
import {
  createDomeMaterial,
  createCausticMaterial,
  createBubbleMaterial,
  createTableWaterMaterial
} from './shaders.js';

const jewelMaps = PALETTE.map((hex, i) => makeJewelMaps(hex, 100 + i * 17));

export const baseMats = jewelMaps.map((maps, i) => new THREE.MeshPhysicalMaterial({
  map: maps.map,
  bumpMap: maps.bump,
  bumpScale: 0.045,
  roughnessMap: maps.rough,
  roughness: 1,
  metalness: 0.12,
  clearcoat: 1,
  clearcoatRoughness: 0.07,
  ior: 1.65,
  specularIntensity: 1,
  iridescence: 0.22,
  iridescenceIOR: 1.5,
  iridescenceThicknessRange: [140, 420],
  emissive: new THREE.Color(PALETTE[i]),
  emissiveIntensity: 0.2,
  envMapIntensity: 1.25
}));

export const glassMat = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  metalness: 0,
  roughness: 0.06,
  transmission: 1,
  thickness: 0.3,
  ior: 1.5,
  attenuationColor: new THREE.Color(0x9fe8ef),
  attenuationDistance: 6,
  clearcoat: 1,
  clearcoatRoughness: 0.08,
  envMapIntensity: 1.3,
  specularIntensity: 1,
  depthWrite: false
});

const metalMaps = makeMetalMaps();

export const frameMat = new THREE.MeshStandardMaterial({
  map: metalMaps.map,
  roughnessMap: metalMaps.rough,
  roughness: 1,
  metalness: 1,
  color: 0xb8c8d4,
  envMapIntensity: 1
});

const sandCanvas = makeSandCanvas();

export const sandBedMat = new THREE.MeshStandardMaterial({
  map: texOf(sandCanvas, true, 3),
  bumpMap: texOf(sandCanvas, false, 3),
  bumpScale: 0.05,
  roughness: 0.95,
  envMapIntensity: 0.25
});

export const sandGroundMat = new THREE.MeshStandardMaterial({
  map: texOf(sandCanvas, true, 12),
  bumpMap: texOf(sandCanvas, false, 12),
  bumpScale: 0.06,
  roughness: 0.95,
  envMapIntensity: 0.2
});

export const domeMat = createDomeMaterial();
export const causticInnerMat = createCausticMaterial(2.4, 1.6, 0x5be9ff);
export const waterMat = createTableWaterMaterial();
export const bubbleMat = createBubbleMaterial(13);

const ghostMats = new Map();

export function ghostMat(color) {
  if (!ghostMats.has(color)) {
    ghostMats.set(color, new THREE.MeshBasicMaterial({
      color: color >= 0 ? PALETTE[color] : 0xffffff,
      transparent: true,
      opacity: 0.13,
      depthWrite: false
    }));
  }
  return ghostMats.get(color);
}
