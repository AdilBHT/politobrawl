// Affichage des ondes et objets lancés :
//   - ondes sonores (anneaux qui avancent en grossissant)
//   - couronne d'étoiles (boomerang qui tourne sur lui-même)
//   - pousse verte (piège planté au sol)
//   - vague verte (au ras du sol)

import * as THREE from 'three';
import { toonMaterial, addOutline } from './toon.js';

function additive(color, opacity) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function buildRings(p) {
  const group = new THREE.Group();
  const color = p.owner.char.color;
  const r = p.spec.radius;
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(r * (0.55 + i * 0.25), p.spec.big ? 0.12 : 0.07, 8, 32),
      additive(i === 0 ? 0xffffff : color, 0.85 - i * 0.2),
    );
    ring.position.z = -i * 0.25; // anneaux décalés, comme un écho
    group.add(ring);
  }
  return group;
}

// Couronne de 12 étoiles dorées sur fond bleu (comme un cercle d'étoiles)
function buildStars(p) {
  const group = new THREE.Group();
  const spinner = new THREE.Group();
  const r = p.spec.radius;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 24), additive(0x2a4fd8, 0.45));
  disc.rotation.x = -Math.PI / 2;
  spinner.add(disc);
  const starMat = toonMaterial(0xffd23f, { emissive: 0x664400 });
  for (let i = 0; i < 12; i++) {
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), starMat);
    const a = (i / 12) * Math.PI * 2;
    star.position.set(Math.cos(a) * r * 0.75, 0, Math.sin(a) * r * 0.75);
    spinner.add(star);
  }
  group.add(spinner);
  group.userData.spinner = spinner;
  return group;
}

// Petite pousse verte (tige + 2 feuilles), plantée au sol
function buildSprout() {
  const group = new THREE.Group();
  const green = toonMaterial(0x3fae5a);
  const stem = addOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.35, 6), green), 0.015);
  stem.position.y = 0.0;
  group.add(stem);
  for (const side of [-1, 1]) {
    const leaf = addOutline(new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 6), green), 0.012);
    leaf.scale.set(1.4, 0.35, 0.8);
    leaf.position.set(side * 0.11, 0.12, 0);
    leaf.rotation.z = side * 0.5;
    group.add(leaf);
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.45, 24), additive(0x7dff9a, 0.5));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.17;
  group.add(ring);
  group.userData.ring = ring;
  return group;
}

// Vague verte au ras du sol
function buildWave(p) {
  const group = new THREE.Group();
  const r = p.spec.radius;
  const wave = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, 0.9, 24, 1, true, -Math.PI / 2, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x4fd36a, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }),
  );
  wave.position.y = 0.15;
  group.add(wave);
  const crest = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 6, 24, Math.PI), additive(0xcfffd8, 0.8));
  crest.rotation.x = -Math.PI / 2;
  crest.rotation.z = Math.PI;
  crest.position.y = 0.6;
  group.add(crest);
  return group;
}

export function createProjectileView(scene) {
  const views = new Map(); // onde -> objet 3D

  function makeView(p) {
    let group;
    if (p.spec.kind === 'stars') group = buildStars(p);
    else if (p.spec.kind === 'sprout') group = buildSprout(p);
    else if (p.spec.kind === 'wave') group = buildWave(p);
    else group = buildRings(p);
    group.rotation.y = Math.atan2(p.dirX ?? p.vx, p.dirZ ?? p.vz); // face à sa direction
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
            if (!o.userData.isOutline) o.material?.dispose();
          });
          views.delete(p);
        }
      }
      // Position et animation
      for (const [p, group] of views) {
        group.position.set(p.prevX + (p.x - p.prevX) * alpha, p.y, p.prevZ + (p.z - p.prevZ) * alpha);
        const kind = p.spec.kind;
        if (kind === 'stars') {
          group.userData.spinner.rotation.y += 0.35;
        } else if (kind === 'sprout') {
          // Le piège « pousse » puis clignote quand il est actif
          const grow = Math.min(1, p.age / (p.spec.armDelay || 1));
          group.scale.setScalar(0.3 + 0.7 * grow);
          group.userData.ring.material.opacity = grow >= 1 ? 0.35 + 0.25 * Math.sin(p.age * 0.2) : 0.1;
          if (p.life < 60) group.visible = Math.floor(p.life / 5) % 2 === 0; // va disparaître
        } else if (kind === 'wave') {
          group.scale.set(1, 0.8 + 0.2 * Math.sin(p.age * 0.5), 1);
        } else {
          const pulse = 1 + 0.12 * Math.sin(p.age * 0.9);
          group.scale.setScalar(Math.min(1, 0.4 + p.age / 8) * pulse);
        }
      }
    },
  };
}
