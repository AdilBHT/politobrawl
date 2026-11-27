// Apparence 3D d'un combattant (pour l'instant : une capsule avec des yeux,
// un poing et un pied qui sortent quand il frappe).
// Ce fichier lit l'état calculé par fighter.js et l'affiche ; il ne change rien à la logique.

import * as THREE from 'three';
import { DOWN_FRAMES } from '../fighters/fighter.js';

// Avancement d'un coup, de 0 (au repos) à 1 (bras / jambe tendu).
function attackExtension(f) {
  if (f.state !== 'attack') return 0;
  const { move } = f.attack;
  const t = f.stateFrame;
  if (t <= move.startup) return t / move.startup;
  if (t <= move.startup + move.active) return 1;
  return Math.max(0, 1 - (t - move.startup - move.active) / move.recovery);
}

export function createFighterView(scene, { color = 0x3b6fd8 } = {}) {
  const root = new THREE.Group(); // position + orientation
  const body = new THREE.Group(); // écrasement / étirement / inclinaison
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

  // Poing et pied : cachés au repos, ils sortent pendant un coup.
  const limbMat = new THREE.MeshStandardMaterial({ color: 0xf5f0e6, roughness: 0.4 });
  const fist = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), limbMat);
  fist.castShadow = true;
  root.add(fist);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.42), limbMat);
  foot.castShadow = true;
  root.add(foot);

  // Bouclier de garde, devant le perso.
  const shieldMat = new THREE.MeshBasicMaterial({
    color: 0x7fb2ff,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.6),
    shieldMat,
  );
  shield.rotation.x = Math.PI / 2; // la calotte regarde vers l'avant
  shield.position.set(0, 1.0, 0.05);
  root.add(shield);

  // Étoiles qui tournent au-dessus de la tête quand on est étourdi.
  const stars = new THREE.Group();
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  for (let i = 0; i < 3; i++) {
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), starMat);
    const a = (i / 3) * Math.PI * 2;
    star.position.set(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45);
    stars.add(star);
  }
  stars.position.y = 2.15;
  root.add(stars);

  // Ombre ronde toujours au sol (aide à juger la hauteur pendant un saut).
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.01;
  scene.add(blob);

  // Zone de frappe (visible seulement en mode debug, touche H).
  const hitboxMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  hitboxMesh.visible = false;
  scene.add(hitboxMesh);

  scene.add(root);

  return {
    setColor(hex) {
      bodyMat.color.set(hex);
    },
    // alpha : position entre le pas précédent et l'actuel (0 à 1)
    update(f, alpha, hitbox = null) {
      const x = f.prevPos.x + (f.pos.x - f.prevPos.x) * alpha;
      const y = f.prevPos.y + (f.pos.y - f.prevPos.y) * alpha;
      const z = f.prevPos.z + (f.pos.z - f.prevPos.z) * alpha;
      root.position.set(x, y, z);

      let df = f.facing - f.prevFacing;
      if (df > Math.PI) df -= Math.PI * 2;
      if (df < -Math.PI) df += Math.PI * 2;
      root.rotation.y = f.prevFacing + df * alpha;

      const down = f.state === 'knockdown' || f.state === 'ko';

      // Étirement en l'air, écrasement à l'atterrissage : rend le saut plus vivant.
      let stretch = 1;
      if (down) stretch = 1;
      else if (!f.onGround) stretch = 1 + Math.min(Math.abs(f.vel.y) * 0.012, 0.15);
      else if (f.landedTimer < 0.12) stretch = 1 - 0.18 * (1 - f.landedTimer / 0.12);
      if (f.state === 'block') stretch *= 0.92; // un peu accroupi en garde
      body.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));

      // --- Coups ---
      const ext = attackExtension(f);
      const name = f.state === 'attack' ? f.attack.name : null;
      fist.visible = name === 'punch';
      foot.visible = name === 'kick';
      if (name === 'punch') fist.position.set(0.15, 1.3, 0.35 + ext * 0.75);
      if (name === 'kick') foot.position.set(0.15, 0.35 + ext * 0.4, 0.3 + ext * 0.9);

      // Inclinaison du corps : en avant pour le poing, en arrière pour le pied,
      // et vers l'arrière quand on vient d'encaisser un coup.
      let lean = 0;
      if (name === 'punch') lean = ext * 0.18;
      if (name === 'kick') lean = -ext * 0.22;
      if (f.state === 'hitstun' && !f.dizzy) lean = -0.35 * (1 - f.stateFrame / f.hitstunFrames);

      // Au sol : couché sur le dos, puis on se relève à la fin.
      let lying = 0;
      if (down) {
        lying = Math.min(1, f.stateFrame / 10);
        if (f.state === 'knockdown') lying *= Math.min(1, (DOWN_FRAMES - f.downTimer) / 12);
      }
      body.rotation.x = lean * (1 - lying) - (Math.PI / 2) * lying;
      body.position.y = 0.5 * lying; // pour ne pas s'enfoncer dans le sol

      // Étourdi : le perso vacille et des étoiles tournent au-dessus de sa tête.
      const t = performance.now() / 1000;
      stars.visible = f.dizzy;
      if (f.dizzy) {
        stars.rotation.y = t * 6;
        body.rotation.z = Math.sin(t * 9) * 0.12;
      } else {
        body.rotation.z = 0;
      }

      // Bouclier : bleu en garde, flash blanc si un coup est bloqué, doré si parade.
      shield.visible = f.state === 'block' || f.guardFlash > 0;
      if (f.guardFlash > 0) {
        shieldMat.color.set(f.parryFlash ? 0xffd23f : 0xffffff);
        shieldMat.opacity = 0.35 + 0.4 * (f.guardFlash / 12);
      } else {
        shieldMat.color.set(0x7fb2ff);
        shieldMat.opacity = 0.35;
      }

      // Clignote quand il est invincible (en se relevant).
      root.visible = !(f.invuln > 0 && Math.floor(f.invuln / 4) % 2 === 0);

      // Flash blanc quand on est touché
      bodyMat.emissive.setRGB(1, 1, 1).multiplyScalar(f.hitFlash / 8);

      blob.position.x = x;
      blob.position.z = z;
      const s = Math.max(0.4, 1 - y * 0.12);
      blob.scale.set(s, s, s);

      hitboxMesh.visible = !!hitbox;
      if (hitbox) {
        hitboxMesh.position.set(hitbox.x, hitbox.y, hitbox.z);
        hitboxMesh.scale.setScalar(hitbox.radius);
      }
    },
  };
}
