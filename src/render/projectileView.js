// Affichage des ondes (projectiles) : des anneaux qui avancent en grossissant.

import * as THREE from 'three';

export function createProjectileView(scene) {
  const views = new Map(); // onde -> objet 3D

  function makeView(p) {
    const group = new THREE.Group();
    const color = p.owner.char.color;
    const r = p.spec.radius;
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r * (0.55 + i * 0.25), p.spec.big ? 0.12 : 0.07, 8, 32),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? 0xffffff : color,
          transparent: true,
          opacity: 0.85 - i * 0.2,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      ring.position.z = -i * 0.25; // anneaux décalés, comme un écho
      group.add(ring);
    }
    group.rotation.y = Math.atan2(p.vx, p.vz); // les anneaux font face à leur direction
    scene.add(group);
    return group;
  }

  return {
    update(projectiles, alpha) {
      // Nouvelles ondes
      for (const p of projectiles) {
        if (!views.has(p)) views.set(p, makeView(p));
      }
      // Ondes disparues
      for (const [p, group] of views) {
        if (!projectiles.includes(p)) {
          scene.remove(group);
          group.traverse((o) => {
            o.geometry?.dispose();
            o.material?.dispose();
          });
          views.delete(p);
        }
      }
      // Position et pulsation
      for (const [p, group] of views) {
        group.position.set(p.prevX + (p.x - p.prevX) * alpha, p.y, p.prevZ + (p.z - p.prevZ) * alpha);
        const pulse = 1 + 0.12 * Math.sin(p.age * 0.9);
        group.scale.setScalar(Math.min(1, 0.4 + p.age / 8) * pulse);
      }
    },
  };
}
