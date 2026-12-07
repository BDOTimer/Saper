/**
 * Общие материалы рендера. Все меши берут материалы отсюда — кэш по цвету
 * экономит память, а смена палитры/переезд на GLTF касается только этого слоя.
 */
import * as THREE from 'three';

const cache = new Map<number, THREE.MeshLambertMaterial>();

export function lambert(color: number): THREE.MeshLambertMaterial {
  let mat = cache.get(color);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({ color });
    cache.set(color, mat);
  }
  return mat;
}

/** Blob-тень: плоское тёмное пятно под юнитом вместо дорогих shadowmap. */
export const shadowMaterial = new THREE.MeshBasicMaterial({
  color: 0x000000,
  transparent: true,
  opacity: 0.28,
  depthWrite: false,
});
