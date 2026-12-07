// Apparence 3D d'un combattant : sa figurine (voir figure.js) + les effets qui
// l'accompagnent (étoiles, flash, onde de choc, aura, ombre...).
// Ce fichier lit l'état calculé par fighter.js et l'affiche ; il ne change rien à la logique.

import * as THREE from 'three';
import { DOWN_FRAMES } from '../fighters/fighter.js';
import { crackAmount, followCracks } from './cracks.js';
import { HOLD } from '../fighters/moves.js';
import { poseFigure } from './figure.js';
import { buildGameFigure } from './gameFigure.js';
import { createPoseSmoother } from './fightPoses.js';

// Avancement d'un coup, de 0 (au repos) à 1 (bras / jambe tendu).
// t : image du coup, avec les images intermédiaires (écrans rapides, ralenti).
function attackExtension(f, t) {
  if (f.state !== 'attack') return 0;
  const { move } = f.attack;
  // Coup rapide : le bras ne part qu'une fois sûr que ce n'est pas un appui long
  const wait = move.heavy ? HOLD.waitFrame : 0;
  if (t <= move.startup) return Math.max(0, t - wait) / (move.startup - wait);
  if (t <= move.startup + move.active) return 1;
  return Math.max(0, 1 - (t - move.startup - move.active) / move.recovery);
}

const shineColor = new THREE.Color();

// Ramène un angle entre -π et π.
const shortAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function disposeTree(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose();
    if (o.material && !o.userData.isOutline) o.material.dispose();
  });
}

export function createFighterView(scene) {
  const root = new THREE.Group(); // position + orientation
  let shown = true; // (caché sur le plateau de l'écran titre)
  const body = new THREE.Group(); // écrasement / étirement / inclinaison
  root.add(body);
  let fig = null;
  let runPhase = 0;
  let lastTime = performance.now();

  let smoothPose = null;

  // Étoiles qui tournent au-dessus de la tête quand on est étourdi.
  const stars = new THREE.Group();
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  for (let i = 0; i < 3; i++) {
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), starMat);
    const a = (i / 3) * Math.PI * 2;
    star.position.set(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45);
    stars.add(star);
  }
  root.add(stars);

  // Flash du selfie (disque blanc devant le perso)
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  const flashDisc = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), flashMat);
  flashDisc.position.set(0.3, 1.75, 0.8);
  root.add(flashDisc);

  // Onde de choc au sol (super de Le Pen)
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), ringMat);
  shockRing.rotation.x = -Math.PI / 2;
  shockRing.visible = false;
  scene.add(shockRing);

  // Aura dorée pendant la préparation d'un super
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xffd23f,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const aura = new THREE.Mesh(new THREE.CapsuleGeometry(0.75, 1.1, 6, 16), auraMat);
  aura.visible = false;
  root.add(aura);

  // Ombre ronde toujours au sol (aide à juger la hauteur pendant un saut).
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.01;
  scene.add(blob);

  // Anneau de couleur sous les pieds (mode 2 joueurs : bleu = J1, rouge = J2)
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.75, 32), markerMat);
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.02;
  marker.visible = false;
  scene.add(marker);

  // Zone de frappe (visible seulement en mode debug, touche H).
  const hitboxMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  hitboxMesh.visible = false;
  scene.add(hitboxMesh);

  scene.add(root);

  // Matériaux qui deviennent blancs quand le perso est touché
  let flashMats = [];

  let turning = null; // le coup en cours, et...
  let turnLeft = 0; // ... ce qu'il reste à tourner quand un autre coup le remplace

  return {
    // La figurine affichée (pour les tests de fluidité)
    get figure() {
      return fig;
    },
    // Change de personnage (reconstruit la figurine). suitShift fonce/éclaircit le costume.
    setCharacter(char, { suitShift = 0 } = {}) {
      if (fig) {
        body.remove(fig.root);
        disposeTree(fig.root);
      }
      fig = buildGameFigure(char, { suitShift });
      // Étoiles au-dessus des cheveux, aura à la taille du perso
      stars.position.y = fig.height + 0.2;
      aura.position.y = fig.height * 0.5;
      body.add(fig.root);
      smoothPose = createPoseSmoother(fig);
      flashMats = [fig.mats.skin, fig.mats.skinPainted, fig.mats.suit, fig.mats.shirt, fig.mats.hair, fig.mats.hairSculpt].filter(Boolean);
    },
    // Cacher la figurine (écran titre : le plateau n'a qu'un seul perso, voir menuStage.js)
    setVisible(visible) {
      shown = visible;
      root.visible = visible;
    },
    // Couleur de l'anneau sous les pieds, ou null pour le cacher.
    setMarker(hex) {
      marker.visible = hex !== null;
      if (hex !== null) markerMat.color.set(hex);
    },
    // alpha : position entre le pas précédent et l'actuel (0 à 1)
    update(f, alpha, hitbox = null, { celebrate = false } = {}) {
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      const x = f.prevPos.x + (f.pos.x - f.prevPos.x) * alpha;
      const y = f.prevPos.y + (f.pos.y - f.prevPos.y) * alpha;
      const z = f.prevPos.z + (f.pos.z - f.prevPos.z) * alpha;
      root.position.set(x, y, z);
      // Tremblement à l'impact
      if (f.shake > 0) {
        root.position.x += (Math.random() - 0.5) * 0.12;
        root.position.z += (Math.random() - 0.5) * 0.12;
      }

      let df = f.facing - f.prevFacing;
      if (df > Math.PI) df -= Math.PI * 2;
      if (df < -Math.PI) df += Math.PI * 2;
      root.rotation.y = f.prevFacing + df * alpha;

      const down = f.state === 'knockdown' || f.state === 'ko';

      // Étirement en l'air, écrasement à l'atterrissage : rend le saut plus vivant.
      let stretch = 1;
      if (down) stretch = 1;
      else if (!f.onGround) stretch = 1 + Math.min(Math.abs(f.vel.y) * 0.008, 0.1);
      else if (f.landedTimer < 0.12) stretch = 1 - 0.14 * (1 - f.landedTimer / 0.12);
      body.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));

      // --- Coups ---
      const attacking = f.state === 'attack';
      const move = attacking ? f.attack.move : null;
      const anim = move ? move.anim : null;
      // Image de l'animation, entre le pas précédent et l'actuel : fluide même à 144 images/s
      // ou au ralenti (et immobile pendant une micro-pause, où les deux sont égales).
      const prev = f.prevFrame ?? f.stateFrame;
      const frame = prev <= f.stateFrame ? prev + (f.stateFrame - prev) * alpha : f.stateFrame;
      const ext = attackExtension(f, frame);
      const inActive = attacking && f.stateFrame > move.startup && f.stateFrame <= move.startup + move.active;
      const activeProgress = attacking ? Math.max(0, Math.min(1, (frame - move.startup) / move.active)) : 0;

      // Inclinaison du corps selon le coup, et vers l'arrière quand on vient d'encaisser.
      let lean = 0;
      if (anim === 'punch' || anim === 'strike') lean = ext * 0.12;
      if (anim === 'charge' || anim === 'rush') lean = ext * 0.4;
      if (anim === 'shout') lean = f.stateFrame <= move.startup ? -0.2 * ext : 0.25 * ext;
      if (anim === 'hammer') lean = f.stateFrame <= move.startup ? -0.15 * ext : 0.4 * ext;
      if (anim === 'grab' || anim === 'wave') lean = 0.25 * ext;
      if (anim === 'plant') lean = 0.3 * ext;
      if (f.state === 'hitstun' && !f.dizzy && f.react?.level !== 'body') lean = -0.15 * (1 - f.stateFrame / f.hitstunFrames);

      // Au sol : couché sur le dos, puis on se relève à la fin.
      let lying = 0;
      if (down) {
        lying = Math.min(1, f.stateFrame / 10);
        if (f.state === 'knockdown') lying *= Math.min(1, (DOWN_FRAMES - f.downTimer) / 12);
      }
      const { tilt, lift } = fig?.lying ?? { tilt: 0, lift: 0 };
      body.rotation.x = lean * (1 - lying) - (Math.PI / 2 - tilt) * lying;
      body.position.y = lift * lying; // pour ne pas s'enfoncer dans le sol
      body.rotation.z = f.dizzy ? Math.sin((now / 1000) * 9) * 0.1 : 0;

      // Pose de la figurine (bras, jambes, visage)
      const speed = Math.hypot(f.vel.x, f.vel.z);
      // Face à l'adversaire, on marche aussi en arrière et de côté
      let along = 1;
      let across = 0;
      if (f.locked && speed > 0.1) {
        along = (f.vel.x * Math.sin(f.facing) + f.vel.z * Math.cos(f.facing)) / speed;
        across = (f.vel.x * Math.cos(f.facing) - f.vel.z * Math.sin(f.facing)) / speed;
      }
      runPhase += speed * dt * 1.7 * (along < -0.3 ? -1 : 1); // en arrière, les pas s'inversent
      if (fig) {
        poseFigure(fig, f, {
          anim, ext, inActive, attacking, move, activeProgress, frame, t: now / 1000, runPhase, celebrate,
          along: Math.abs(along), across,
        });
        smoothPose(dt, attacking || f.state === 'dodge' ? 55 : 28);
        // Plus il a perdu de vie, plus sa tête en papier se fissure
        if (fig.cracks) fig.cracks.value = followCracks(fig.cracks.value, crackAmount(f.health), dt);
      }

      // Toupie ou coup de pied retourné : le corps tourne sur lui-même. Si le coup est interrompu
      // (ou enchaîné), il finit de se retourner en douceur au lieu de sauter d'un coup.
      const turn = anim === 'spin' && f.stateFrame > move.startup ? activeProgress * Math.PI * 4 : (fig?.turn ?? 0);
      if (f.attack !== turning) {
        turning = f.attack;
        turnLeft = shortAngle(body.rotation.y - turn);
      }
      turnLeft *= Math.exp(-22 * dt);
      body.rotation.y = turn + turnLeft;

      // Onde de choc
      shockRing.visible = anim === 'slam' && inActive;
      if (shockRing.visible) {
        const r = 0.6 + activeProgress * move.radius;
        shockRing.scale.set(r, r, r);
        shockRing.position.set(x, 0.06, z);
        ringMat.opacity = 0.8 * (1 - activeProgress * 0.6);
      }

      // Flash du selfie
      flashMat.opacity = anim === 'flash' && inActive ? 0.9 * (1 - activeProgress * 0.5) : 0;

      // Aura dorée : préparation d'un super (invincible)
      aura.visible = !!(attacking && move.invulnStartup && f.stateFrame <= move.startup);
      if (aura.visible) aura.scale.setScalar(((fig?.height ?? 2.1) / 2.1) * (1 + 0.08 * Math.sin(f.stateFrame * 0.8)));

      // Étoiles quand il est étourdi
      stars.visible = f.dizzy;
      if (f.dizzy) stars.rotation.y = (now / 1000) * 6;

      // Clignote quand il est invincible (en se relevant).
      root.visible = shown && !(f.invuln > 0 && Math.floor(f.invuln / 4) % 2 === 0);

      // Flash blanc quand on est touché
      const flash = f.hitFlash / 8;
      // Charge que rien n'arrête : tout le corps luit, doré
      const charging = anim === 'charge' && f.stateFrame <= move.startup + move.active;
      const shine = charging ? 0.35 + 0.15 * Math.sin((now / 1000) * 24) : 0;
      for (const m of flashMats) m.emissive.setScalar(flash * 0.9).add(shineColor.setRGB(shine, shine * 0.7, 0));

      blob.position.x = x;
      blob.position.z = z;
      marker.position.x = x;
      marker.position.z = z;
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
