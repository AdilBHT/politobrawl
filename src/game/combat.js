// Règles de contact entre deux combattants : est-ce qu'un coup touche,
// est-il bloqué ou paré, qu'est-ce qui se passe quand il touche,
// et les corps qui se poussent.

import { FIGHTER_RADIUS, clampToArena, setState, angleDiff } from '../fighters/fighter.js';
import { COMBO, GUARD } from '../fighters/moves.js';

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

function push(target, dirX, dirZ, force) {
  target.vel.x = dirX * force;
  target.vel.z = dirZ * force;
}

function stun(f, frames, dizzy = false) {
  setState(f, 'hitstun');
  f.hitstunFrames = frames;
  f.dizzy = dizzy;
}

// Vérifie si l'attaquant touche la cible.
// Renvoie null si rien ne se passe, sinon { type, hitstop, combo } où type vaut :
// 'hit' (touché), 'block' (bloqué), 'parry' (parade parfaite),
// 'guardbreak' (garde cassée), 'ko'.
export function resolveAttack(attacker, target) {
  const hit = checkHit(attacker, target);
  return hit ? applyHit(attacker, target, hit) : null;
}

// Résout les coups des deux combattants EN MÊME TEMPS : si les deux se
// touchent à la même frame, les deux coups comptent (personne n'est avantagé).
export function resolveExchange(a, b) {
  const hitA = checkHit(a, b);
  const hitB = checkHit(b, a);
  return [hitA ? applyHit(a, b, hitA) : null, hitB ? applyHit(b, a, hitB) : null];
}

// Est-ce que le coup de l'attaquant touche la cible à cette frame ?
// Renvoie les infos du coup (copiées, car l'attaquant peut être touché juste après).
function checkHit(attacker, target) {
  const box = getHitbox(attacker);
  if (!box || attacker.attack.hasHit) return null;
  // On ne frappe pas quelqu'un au sol, K.O. ou qui se relève (invincible).
  if (target.invuln > 0 || target.state === 'knockdown' || target.state === 'ko') return null;
  if (!hitboxTouches(box, target)) return null;
  attacker.attack.hasHit = true; // un coup ne touche qu'une fois
  return { move: attacker.attack.move, comboStep: attacker.attack.comboStep, block: target.state === 'block', blockFrame: target.stateFrame };
}

function applyHit(attacker, target, { move, comboStep, block, blockFrame }) {
  const finisher = comboStep >= COMBO.maxSteps;

  // Direction du recul : de l'attaquant vers la cible.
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

  // --- La cible est-elle en garde, face au coup ? ---
  const towardAttacker = Math.atan2(-dx, -dz);
  const facingHit =
    Math.abs(angleDiff(target.facing, towardAttacker)) < (GUARD.frontAngle * Math.PI) / 180;

  if (block && facingHit) {
    // Parade parfaite : garde levée juste avant l'impact -> l'attaquant est étourdi.
    if (blockFrame <= GUARD.parryWindow && target.blockstun === 0) {
      stun(attacker, GUARD.parryStun, true);
      target.guardFlash = 12;
      target.parryFlash = true;
      return { type: 'parry', hitstop: 10, combo: 0 };
    }
    // Coup final contre une garde : la garde est cassée.
    if (finisher) {
      target.health = Math.max(0, target.health - Math.round(move.damage * GUARD.guardBreakDamage));
      stun(target, GUARD.guardBreakStun, true);
      push(target, dx, dz, move.knockback);
      target.hitFlash = 8;
      return { type: 'guardbreak', hitstop: 8, combo: comboStep };
    }
    // Coup bloqué : pas de dégâts, juste un petit recul.
    target.blockstun = Math.round(move.hitstun * GUARD.blockstunRatio);
    push(target, dx, dz, move.knockback * GUARD.blockPushback);
    target.guardFlash = 8;
    target.parryFlash = false;
    return { type: 'block', hitstop: Math.ceil(move.hitstop / 2), combo: 0 };
  }

  // --- Touché ! ---
  const damage = Math.round(move.damage * (finisher ? COMBO.finisherDamage : 1));
  target.health = Math.max(0, target.health - damage);
  target.hitFlash = 8;
  target.facing = towardAttacker; // la cible se tourne vers celui qui l'a frappée

  const ko = target.health <= 0;
  if (ko || finisher || !target.onGround) {
    // Mise au sol : projeté en arrière (et en l'air pour le pied).
    setState(target, ko ? 'ko' : 'knockdown');
    target.downTimer = 0;
    push(target, dx, dz, finisher || ko ? COMBO.finisherKnockback : move.knockback * 2);
    target.vel.y = move.launch;
    target.onGround = false;
    target.pos.y = Math.max(target.pos.y, 0.01);
    if (ko) return { type: 'ko', hitstop: 14, combo: comboStep };
    return { type: 'hit', hitstop: move.hitstop + 3, combo: comboStep };
  }

  stun(target, move.hitstun);
  push(target, dx, dz, move.knockback);
  return { type: 'hit', hitstop: move.hitstop, combo: comboStep };
}

// Les deux corps ne peuvent pas se traverser : on les écarte s'ils se chevauchent.
export function separateFighters(a, b) {
  if (Math.abs(a.pos.y - b.pos.y) > 1.5) return; // l'un saute par-dessus l'autre
  if (a.state === 'ko' || b.state === 'ko') return;
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  const dist = Math.hypot(dx, dz);
  const minDist = FIGHTER_RADIUS * 2;
  if (dist >= minDist) return;
  const nx = dist > 0.001 ? dx / dist : 1;
  const nz = dist > 0.001 ? dz / dist : 0;
  const overlap = (minDist - dist) / 2;
  a.pos.x -= nx * overlap;
  a.pos.z -= nz * overlap;
  b.pos.x += nx * overlap;
  b.pos.z += nz * overlap;
  clampToArena(a);
  clampToArena(b);
}
