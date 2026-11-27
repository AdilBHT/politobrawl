// Règles de contact entre deux combattants : est-ce qu'un coup touche,
// qu'est-ce qui se passe quand il touche, et les corps qui se poussent.

import { FIGHTER_RADIUS, clampToArena } from '../fighters/fighter.js';

// Le corps d'un combattant, pour les coups reçus : un « cylindre arrondi »
// (capsule) vertical, du bas des jambes au sommet de la tête.
const HURT_BOTTOM = 0.3;
const HURT_TOP = 1.6;

// Position de la zone de frappe d'un coup (devant le perso).
export function getHitbox(f) {
  if (f.state !== 'attack') return null;
  const { move } = f.attack;
  const active = f.stateFrame > move.startup && f.stateFrame <= move.startup + move.active;
  if (!active) return null;
  return {
    x: f.pos.x + Math.sin(f.facing) * move.reach,
    y: f.pos.y + move.height,
    z: f.pos.z + Math.cos(f.facing) * move.reach,
    radius: move.radius,
  };
}

function hitboxTouches(box, target) {
  const dh = Math.hypot(box.x - target.pos.x, box.z - target.pos.z);
  const yMin = target.pos.y + HURT_BOTTOM;
  const yMax = target.pos.y + HURT_TOP;
  const dy = box.y - Math.max(yMin, Math.min(yMax, box.y));
  return Math.hypot(dh, dy) < box.radius + FIGHTER_RADIUS;
}

// Vérifie si l'attaquant touche la cible. Renvoie la durée de micro-pause
// à appliquer (0 si rien ne touche).
export function resolveAttack(attacker, target) {
  const box = getHitbox(attacker);
  if (!box || attacker.attack.hasHit || !hitboxTouches(box, target)) return 0;

  const { move } = attacker.attack;
  attacker.attack.hasHit = true; // un coup ne touche qu'une fois

  target.health = Math.max(0, target.health - move.damage);

  // Recul : on pousse la cible dans la direction attaquant -> cible.
  let dx = target.pos.x - attacker.pos.x;
  let dz = target.pos.z - attacker.pos.z;
  const len = Math.hypot(dx, dz);
  if (len > 0.001) {
    dx /= len;
    dz /= len;
  } else {
    dx = Math.sin(attacker.facing);
    dz = Math.cos(attacker.facing);
  }
  target.vel.x = dx * move.knockback;
  target.vel.z = dz * move.knockback;
  if (!target.onGround) target.vel.y = Math.max(target.vel.y, 3); // petit rebond en l'air

  // La cible est sonnée et se tourne vers celui qui l'a frappée.
  target.state = 'hitstun';
  target.stateFrame = 0;
  target.hitstunFrames = move.hitstun;
  target.attack = null;
  target.facing = Math.atan2(-dx, -dz);
  target.hitFlash = 8;

  return move.hitstop;
}

// Les deux corps ne peuvent pas se traverser : on les écarte s'ils se chevauchent.
export function separateFighters(a, b) {
  if (Math.abs(a.pos.y - b.pos.y) > 1.5) return; // l'un saute par-dessus l'autre
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  const dist = Math.hypot(dx, dz);
  const minDist = FIGHTER_RADIUS * 2;
  if (dist >= minDist) return;
  const nx = dist > 0.001 ? dx / dist : 1;
  const nz = dist > 0.001 ? dz / dist : 0;
  const push = (minDist - dist) / 2;
  a.pos.x -= nx * push;
  a.pos.z -= nz * push;
  b.pos.x += nx * push;
  b.pos.z += nz * push;
  clampToArena(a);
  clampToArena(b);
}
