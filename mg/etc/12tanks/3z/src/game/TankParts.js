// ===== Общий конструктор низкополигональных танков (игрок и враги) =====
import * as THREE from 'three';

/**
 * Собирает корпус, гусеницы, башню и пушку.
 * Возвращает ссылки на группы для анимации (башня, отдача, колёса).
 */
export function buildTankMeshes(colors) {
  const { hull, track, accent, turret, barrel } = colors;
  const group = new THREE.Group();

  // Корпус
  const hullMat = new THREE.MeshStandardMaterial({ color: hull, roughness: 0.7, metalness: 0.15 });
  const hullMesh = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.75, 2.6), hullMat);
  hullMesh.position.y = 0.62;
  hullMesh.castShadow = true;
  group.add(hullMesh);

  // Лобовой скос
  const noseMat = new THREE.MeshStandardMaterial({ color: hull, roughness: 0.7, metalness: 0.15 });
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.5, 0.7), noseMat);
  nose.position.set(0, 0.52, 1.55);
  nose.rotation.x = 0.5;
  nose.castShadow = true;
  group.add(nose);

  // Гусеницы + катки
  const trackMat = new THREE.MeshStandardMaterial({ color: track, roughness: 0.95 });
  const wheels = [];
  for (const side of [-1, 1]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 2.9), trackMat);
    t.position.set(side * 0.92, 0.3, 0);
    t.castShadow = true;
    group.add(t);
    for (let i = 0; i < 4; i++) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.56, 10),
        new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.8 }));
      w.rotation.z = Math.PI / 2;
      w.position.set(side * 0.92, 0.28, -1.05 + i * 0.7);
      group.add(w);
      wheels.push(w);
    }
  }

  // Башня (вращается независимо)
  const turretGroup = new THREE.Group();
  turretGroup.position.y = 1.05;
  const tMat = new THREE.MeshStandardMaterial({ color: turret, roughness: 0.65, metalness: 0.2 });
  const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.45, 14), tMat);
  turretBase.castShadow = true;
  turretGroup.add(turretBase);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), tMat);
  dome.position.y = 0.2;
  dome.castShadow = true;
  turretGroup.add(dome);
  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 8),
    new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6 }));
  hatch.position.set(0, 0.72, -0.1);
  turretGroup.add(hatch);
  // Антенна
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 4),
    new THREE.MeshStandardMaterial({ color: 0x2b2b2b }));
  antenna.position.set(-0.4, 0.75, -0.3);
  turretGroup.add(antenna);

  // Пушка (отдача двигает barrelGroup по Z)
  const barrelGroup = new THREE.Group();
  barrelGroup.position.set(0, 0.28, 0.3);
  const bMat = new THREE.MeshStandardMaterial({ color: barrel, roughness: 0.5, metalness: 0.4 });
  const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 1.7, 10), bMat);
  gun.rotation.x = Math.PI / 2;
  gun.position.z = 0.85;
  gun.castShadow = true;
  barrelGroup.add(gun);
  const brake = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.3), bMat);
  brake.position.z = 1.6;
  barrelGroup.add(brake);
  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.4), tMat);
  barrelGroup.add(mantlet);
  // Точка дула для вспышек и вылета снарядов
  const muzzle = new THREE.Object3D();
  muzzle.position.z = 1.8;
  barrelGroup.add(muzzle);

  turretGroup.add(barrelGroup);
  group.add(turretGroup);

  // Акцентная полоса на корпусе
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.12, 0.5),
    new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6 }));
  stripe.position.set(0, 0.88, -0.4);
  group.add(stripe);

  return { group, turretGroup, barrelGroup, muzzle, wheels };
}
