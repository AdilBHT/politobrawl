// Apparence 3D d'un combattant (pour l'instant : une capsule avec des yeux).
// Ce fichier lit l'état calculé par fighter.js et l'affiche ; il ne change rien à la logique.

import * as THREE from 'three';

export function createFighterView(scene, { color = 0x3b6fd8 } = {}) {
  const root = new THREE.Group(); // position + orientation
  const body = new THREE.Group(); // écrasement / étirement
  root.add(body);

  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
  const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.9, 8, 16), bodyMat);
  capsule.position.y = 0.95; // la capsule fait 1,9 m : ses pieds touchent le sol
  capsule.castShadow = true;
  body.add(capsule);

  // Yeux sur l'avant (+Z) pour voir dans quelle direction le perso regarde.
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
  const black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), white);
    eye.position.set(side * 0.18, 1.45, 0.42);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), black);
    pupil.position.set(0, 0, 0.09);
    eye.add(pupil);
    body.add(eye);
  }

  // Ombre ronde toujours au sol (aide à juger la hauteur pendant un saut).
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.01;
  scene.add(blob);

  scene.add(root);

  return {
    // alpha : position entre le pas précédent et l'actuel (0 à 1)
    update(f, alpha) {
      const x = f.prevPos.x + (f.pos.x - f.prevPos.x) * alpha;
      const y = f.prevPos.y + (f.pos.y - f.prevPos.y) * alpha;
      const z = f.prevPos.z + (f.pos.z - f.prevPos.z) * alpha;
      root.position.set(x, y, z);

      let df = f.facing - f.prevFacing;
      if (df > Math.PI) df -= Math.PI * 2;
      if (df < -Math.PI) df += Math.PI * 2;
      root.rotation.y = f.prevFacing + df * alpha;

      // Étirement en l'air, écrasement à l'atterrissage : rend le saut plus vivant.
      let stretch = 1;
      if (!f.onGround) stretch = 1 + Math.min(Math.abs(f.vel.y) * 0.012, 0.15);
      else if (f.landedTimer < 0.12) stretch = 1 - 0.18 * (1 - f.landedTimer / 0.12);
      body.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));

      blob.position.x = x;
      blob.position.z = z;
      const s = Math.max(0.4, 1 - y * 0.12);
      blob.scale.set(s, s, s);
    },
  };
}
