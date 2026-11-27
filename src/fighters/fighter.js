// Logique d'un combattant : position, vitesse, saut, gravité, attaques.
// Aucun code d'affichage ici : ce fichier ne fait que des calculs.
//
// Un combattant est toujours dans un de ces « états » :
//   - 'free'    : libre, il peut bouger, sauter, attaquer
//   - 'attack'  : en train de donner un coup (il ne peut pas bouger)
//   - 'hitstun' : sonné après avoir reçu un coup (il ne contrôle plus rien)

import { ARENA_HALF_SIZE } from '../game/arena.js';
import { MOVES, moveDuration } from './moves.js';

// Réglages du mouvement (on les ajustera pour trouver le bon « ressenti »).
const TUNING = {
  runSpeed: 7, // vitesse de course (mètres / seconde)
  groundAccel: 70, // à quelle vitesse on atteint la vitesse max au sol
  groundFriction: 60, // à quelle vitesse on s'arrête quand on lâche
  airAccel: 25, // contrôle en l'air (plus faible qu'au sol)
  attackFriction: 30, // freinage pendant un coup (l'élan glisse un peu)
  hitstunFriction: 14, // freinage quand on est sonné (on glisse sous le choc)
  jumpSpeed: 11, // impulsion du saut
  gravity: 32, // gravité (plus forte que la réalité = saut plus nerveux)
  fallMultiplier: 1.6, // on retombe plus vite qu'on ne monte
  shortHopMultiplier: 2.5, // relâcher Espace tôt = petit saut
  coyoteTime: 0.08, // on peut encore sauter juste après avoir quitté le sol
  jumpBuffer: 0.12, // un appui juste avant d'atterrir compte quand même
  attackBuffer: 0.15, // un coup demandé pendant un autre part dès que possible
  autoAimRange: 3.5, // en attaquant, on se tourne vers l'adversaire s'il est à moins de 3,5 m
  turnSpeed: 18, // vitesse de rotation vers la direction de marche
  radius: 0.5, // rayon du corps
};

export const MAX_HEALTH = 100;
export const FIGHTER_RADIUS = TUNING.radius;

export function createFighter({ x = 0, z = 0, facing = 0 } = {}) {
  return {
    pos: { x, y: 0, z },
    prevPos: { x, y: 0, z }, // position au pas précédent (pour l'interpolation)
    vel: { x: 0, y: 0, z: 0 },
    facing,
    prevFacing: facing,
    onGround: true,
    health: MAX_HEALTH,
    state: 'free',
    stateFrame: 0, // nombre de frames passées dans l'état actuel
    attack: null, // { name, move, hasHit }
    hitstunFrames: 0,
    hitFlash: 0, // frames de clignotement après un coup reçu (affichage)
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    attackBufferTimer: 0,
    bufferedAttack: null,
    landedTimer: 0, // temps depuis l'atterrissage (pour l'effet d'écrasement)
  };
}

function approach(current, target, maxDelta) {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Mémorise les appuis (saut, coups). Appelé à chaque pas, même pendant une
// micro-pause d'impact, pour ne jamais « perdre » un appui du joueur.
export function bufferInput(f, input, dt) {
  const T = TUNING;
  f.jumpBufferTimer = input.jumpPressed ? T.jumpBuffer : Math.max(0, f.jumpBufferTimer - dt);
  if (input.punchPressed || input.kickPressed) {
    f.bufferedAttack = input.kickPressed ? 'kick' : 'punch';
    f.attackBufferTimer = T.attackBuffer;
  } else {
    f.attackBufferTimer = Math.max(0, f.attackBufferTimer - dt);
    if (f.attackBufferTimer === 0) f.bufferedAttack = null;
  }
}

// Fige le combattant pendant une micro-pause (pas de saccade à l'affichage).
export function freezeFighter(f) {
  f.prevPos.x = f.pos.x;
  f.prevPos.y = f.pos.y;
  f.prevPos.z = f.pos.z;
  f.prevFacing = f.facing;
}

function setState(f, state) {
  f.state = state;
  f.stateFrame = 0;
}

function startAttack(f, name, opponent) {
  const move = MOVES[name];
  f.attack = { name, move, hasHit: false };
  setState(f, 'attack');
  f.bufferedAttack = null;
  f.attackBufferTimer = 0;

  // Visée automatique : si l'adversaire est proche, on se tourne vers lui.
  if (opponent) {
    const dx = opponent.pos.x - f.pos.x;
    const dz = opponent.pos.z - f.pos.z;
    if (Math.hypot(dx, dz) < TUNING.autoAimRange) f.facing = Math.atan2(dx, dz);
  }
}

// Fait avancer le combattant d'un pas de jeu.
export function updateFighter(f, input, dt, opponent = null) {
  const T = TUNING;
  freezeFighter(f); // on garde la position actuelle comme « précédente »
  f.stateFrame++;
  if (f.hitFlash > 0) f.hitFlash--;

  // --- Changements d'état automatiques ---
  if (f.state === 'hitstun' && f.stateFrame >= f.hitstunFrames) setState(f, 'free');
  if (f.state === 'attack') {
    const move = f.attack.move;
    // Petit élan vers l'avant au moment de l'impact
    if (f.stateFrame === move.startup && f.onGround) {
      f.vel.x += Math.sin(f.facing) * move.lunge;
      f.vel.z += Math.cos(f.facing) * move.lunge;
    }
    if (f.stateFrame >= moveDuration(move)) {
      f.attack = null;
      setState(f, 'free');
    }
  }
  if (f.state === 'free' && f.bufferedAttack) startAttack(f, f.bufferedAttack, opponent);

  const free = f.state === 'free';

  // --- Direction voulue (diagonales normalisées pour ne pas aller plus vite) ---
  let dx = free ? input.moveX : 0;
  let dz = free ? input.moveZ : 0;
  const len = Math.hypot(dx, dz);
  if (len > 1) {
    dx /= len;
    dz /= len;
  }
  const moving = len > 0.01;

  // --- Vitesse horizontale ---
  let accel;
  if (!f.onGround) accel = free ? T.airAccel : 0; // en l'air, l'élan se conserve
  else if (f.state === 'hitstun') accel = T.hitstunFriction;
  else if (f.state === 'attack') accel = T.attackFriction;
  else accel = moving ? T.groundAccel : T.groundFriction;
  f.vel.x = approach(f.vel.x, dx * T.runSpeed, accel * dt);
  f.vel.z = approach(f.vel.z, dz * T.runSpeed, accel * dt);

  // --- Rotation vers la direction de marche ---
  if (moving) {
    const d = angleDiff(f.facing, Math.atan2(dx, dz));
    f.facing += d * Math.min(1, T.turnSpeed * dt);
  }

  // --- Saut (avec « coyote time » et mémoire d'appui pour un jeu réactif) ---
  f.coyoteTimer = f.onGround ? T.coyoteTime : Math.max(0, f.coyoteTimer - dt);
  if (free && f.jumpBufferTimer > 0 && f.coyoteTimer > 0) {
    f.vel.y = T.jumpSpeed;
    f.onGround = false;
    f.coyoteTimer = 0;
    f.jumpBufferTimer = 0;
  }

  // --- Gravité ---
  if (!f.onGround) {
    let g = T.gravity;
    if (f.vel.y < 0) g *= T.fallMultiplier;
    else if (!input.jumpHeld || !free) g *= T.shortHopMultiplier;
    f.vel.y -= g * dt;
  }

  // --- Déplacement ---
  f.pos.x += f.vel.x * dt;
  f.pos.y += f.vel.y * dt;
  f.pos.z += f.vel.z * dt;

  // --- Sol ---
  if (f.pos.y <= 0) {
    if (!f.onGround) f.landedTimer = 0;
    f.pos.y = 0;
    f.vel.y = 0;
    f.onGround = true;
  } else if (f.pos.y > 0.001) {
    f.onGround = false;
  }
  f.landedTimer += dt;

  clampToArena(f);
}

export function clampToArena(f) {
  const limit = ARENA_HALF_SIZE - TUNING.radius;
  if (Math.abs(f.pos.x) > limit) {
    f.pos.x = Math.sign(f.pos.x) * limit;
    f.vel.x = 0;
  }
  if (Math.abs(f.pos.z) > limit) {
    f.pos.z = Math.sign(f.pos.z) * limit;
    f.vel.z = 0;
  }
}
