// Effets visuels : étincelles à l'impact, anneaux de choc, poussière au sol.
// Ce sont de petites formes qui naissent, bougent et disparaissent en quelques
// dixièmes de seconde. On les réutilise (« pool ») pour ne pas surcharger le téléphone.

import * as THREE from 'three';

const MAX_PARTICLES = 180;
const MAX_RINGS = 16;

const rand = (min, max) => min + Math.random() * (max - min);

export function createEffects(scene) {
  // --- Particules (petites sphères) ---
  const particleGeo = new THREE.SphereGeometry(1, 6, 4);
  const particles = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const mesh = new THREE.Mesh(
      particleGeo,
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    mesh.visible = false;
    scene.add(mesh);
    particles.push({ mesh, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, size: 0.1, grow: 0, gravity: 0, drag: 0 });
  }
  let nextParticle = 0;

  // --- Anneaux (impact face à la caméra, ou à plat au sol) ---
  const ringGeo = new THREE.RingGeometry(0.8, 1, 40);
  const rings = [];
  for (let i = 0; i < MAX_RINGS; i++) {
    const mesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    mesh.visible = false;
    scene.add(mesh);
    rings.push({ mesh, life: 0, maxLife: 1, from: 0.2, to: 1, flat: false });
  }
  let nextRing = 0;

  function spawnParticle({ x, y, z, vx, vy, vz, color, size, life, grow = 0, gravity = 0, drag = 0, additive = false }) {
    const p = particles[nextParticle];
    nextParticle = (nextParticle + 1) % MAX_PARTICLES;
    Object.assign(p, { life, maxLife: life, vx, vy, vz, size, grow, gravity, drag });
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(size);
    p.mesh.material.color.set(color);
    p.mesh.material.opacity = 1;
    p.mesh.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.mesh.visible = true;
  }

  function spawnRing({ x, y, z, color, from, to, life, flat = false, opacity = 0.9 }) {
    const r = rings[nextRing];
    nextRing = (nextRing + 1) % MAX_RINGS;
    Object.assign(r, { life, maxLife: life, from, to, flat, opacity });
    r.mesh.position.set(x, y, z);
    r.mesh.material.color.set(color);
    r.mesh.material.opacity = opacity;
    r.mesh.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0);
    r.mesh.scale.setScalar(from);
    r.mesh.visible = true;
  }

  // Gerbe d'étincelles qui part dans la direction du coup (dir), en éventail.
  function sparks(point, dir, count, colors, speed, size, life) {
    for (let i = 0; i < count; i++) {
      const spread = rand(-1, 1);
      const s = rand(speed * 0.5, speed);
      spawnParticle({
        x: point.x,
        y: point.y,
        z: point.z,
        vx: (dir.x + -dir.z * spread * 0.9 + rand(-0.3, 0.3)) * s,
        vy: rand(-0.2, 1.1) * s * 0.7,
        vz: (dir.z + dir.x * spread * 0.9 + rand(-0.3, 0.3)) * s,
        color: colors[i % colors.length],
        size: rand(size * 0.6, size),
        life: rand(life * 0.6, life),
        gravity: 14,
        drag: 3,
        additive: true,
      });
    }
  }

  // Nuage de poussière au sol.
  function dust(x, z, count = 6, spread = 0.5, color = 0xd8ccb8) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      spawnParticle({
        x: x + Math.cos(a) * spread * 0.4,
        y: 0.15,
        z: z + Math.sin(a) * spread * 0.4,
        vx: Math.cos(a) * rand(0.8, 2) * spread * 2,
        vy: rand(0.3, 1.2),
        vz: Math.sin(a) * rand(0.8, 2) * spread * 2,
        color,
        size: rand(0.12, 0.22),
        grow: 0.6,
        life: rand(0.35, 0.6),
        drag: 4,
      });
    }
  }

  // Effets tout prêts selon ce qui se passe.
  const PRESETS = {
    hit(point, dir) {
      sparks(point, dir, 10, [0xffffff, 0xfff1a8, 0xffc94a], 7, 0.06, 0.25);
      spawnRing({ ...point, color: 0xffffff, from: 0.15, to: 0.8, life: 0.14 });
    },
    heavy(point, dir) {
      sparks(point, dir, 20, [0xffffff, 0xffd23f, 0xff8a3d], 10, 0.09, 0.35);
      spawnRing({ ...point, color: 0xfff1a8, from: 0.2, to: 1.4, life: 0.2 });
      spawnRing({ ...point, color: 0xff8a3d, from: 0.1, to: 0.9, life: 0.26, opacity: 0.6 });
    },
    block(point, dir) {
      sparks(point, dir, 8, [0xbfe0ff, 0x7fb2ff, 0xffffff], 5, 0.05, 0.18);
      spawnRing({ ...point, color: 0x9cc8ff, from: 0.2, to: 0.7, life: 0.12, opacity: 0.7 });
    },
    parry(point, dir) {
      sparks(point, dir, 18, [0xffffff, 0xffe066, 0xffd23f], 9, 0.08, 0.4);
      spawnRing({ ...point, color: 0xffe066, from: 0.2, to: 1.6, life: 0.3 });
      spawnRing({ ...point, color: 0xffffff, from: 0.1, to: 1.0, life: 0.22 });
    },
    // Coup évité : traînées d'air qui filent à côté de la tête
    dodge(point, dir) {
      sparks(point, { x: -dir.x, z: -dir.z }, 7, [0xffffff, 0xd6ecff], 6, 0.045, 0.22);
    },
    perfectDodge(point, dir) {
      sparks(point, { x: -dir.x, z: -dir.z }, 16, [0xffffff, 0xffe066, 0xbfe8ff], 8, 0.07, 0.4);
    },
    ko(point, dir) {
      sparks(point, dir, 34, [0xffffff, 0xffd23f, 0xff5a3d, 0xff8a3d], 13, 0.11, 0.55);
      for (let k = 0; k < 3; k++) {
        spawnRing({ ...point, color: k === 1 ? 0xff5a3d : 0xffffff, from: 0.2, to: 2 + k * 0.8, life: 0.3 + k * 0.1, opacity: 0.8 });
      }
    },
    // Petite bouffée au sol (atterrissage, élan)
    land(x, z) {
      dust(x, z, 5, 0.45);
    },
    // Grosse poussière (chute au sol, onde de choc)
    slam(x, z, radius = 1) {
      dust(x, z, 14, radius);
      spawnRing({ x, y: 0.08, z, color: 0xffffff, from: 0.3, to: radius * 1.6, life: 0.35, flat: true, opacity: 0.5 });
    },
    // Salve de flashs des photographes (Élysée) : éclairs blancs dans le cercle, à hauteur de tête
    flash(x, z, radius = 1.5) {
      for (let i = 0; i < 16; i++) {
        const a = rand(0, Math.PI * 2);
        const r = rand(0, radius);
        spawnParticle({ x: x + Math.cos(a) * r, y: rand(1.2, 2.2), z: z + Math.sin(a) * r, vx: 0, vy: 0, vz: 0, color: i % 3 ? 0xffffff : 0xdff0ff, size: rand(0.1, 0.22), grow: 2.5, life: rand(0.12, 0.3), additive: true });
      }
      spawnRing({ x, y: 0.08, z, color: 0xffffff, from: 0.3, to: radius * 1.3, life: 0.25, flat: true, opacity: 0.8 });
    },
    // Paillettes dorées qui montent autour du perso (lancement d'un super)
    superAura(x, z) {
      for (let i = 0; i < 24; i++) {
        const a = rand(0, Math.PI * 2);
        spawnParticle({
          x: x + Math.cos(a) * 0.8,
          y: rand(0.2, 1.8),
          z: z + Math.sin(a) * 0.8,
          vx: Math.cos(a) * 0.6,
          vy: rand(2, 4),
          vz: Math.sin(a) * 0.6,
          color: i % 2 ? 0xffe066 : 0xffffff,
          size: rand(0.04, 0.08),
          life: rand(0.5, 0.9),
          additive: true,
        });
      }
      spawnRing({ x, y: 0.08, z, color: 0xffd23f, from: 0.4, to: 2.2, life: 0.5, flat: true, opacity: 0.8 });
    },
  };

  return {
    play(name, ...args) {
      PRESETS[name]?.(...args);
    },
    // Appelé à chaque image (dt en secondes).
    update(dt, camera) {
      for (const p of particles) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
          continue;
        }
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vx *= damp;
        p.vz *= damp;
        p.vy = p.vy * damp - p.gravity * dt;
        const pos = p.mesh.position;
        pos.x += p.vx * dt;
        pos.y = Math.max(0.03, pos.y + p.vy * dt);
        pos.z += p.vz * dt;
        const t = p.life / p.maxLife; // 1 -> 0
        p.mesh.scale.setScalar(p.size * (1 + p.grow * (1 - t)));
        p.mesh.material.opacity = Math.min(1, t * 1.6);
      }
      for (const r of rings) {
        if (r.life <= 0) continue;
        r.life -= dt;
        if (r.life <= 0) {
          r.mesh.visible = false;
          continue;
        }
        const t = 1 - r.life / r.maxLife; // 0 -> 1
        const ease = 1 - (1 - t) * (1 - t);
        r.mesh.scale.setScalar(r.from + (r.to - r.from) * ease);
        r.mesh.material.opacity = r.opacity * (1 - t);
        if (!r.flat) r.mesh.quaternion.copy(camera.quaternion); // toujours face à la caméra
      }
    },
    clear() {
      particles.forEach((p) => {
        p.life = 0;
        p.mesh.visible = false;
      });
      rings.forEach((r) => {
        r.life = 0;
        r.mesh.visible = false;
      });
    },
  };
}
