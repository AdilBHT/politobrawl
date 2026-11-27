// Logique d'un combattant : position, vitesse, saut, gravité.
// Aucun code d'affichage ici : ce fichier ne fait que des calculs.

import { ARENA_HALF_SIZE } from '../game/arena.js';

// Réglages du mouvement (on les ajustera pour trouver le bon « ressenti »).
const TUNING = {
  runSpeed: 7, // vitesse de course (mètres / seconde)
  groundAccel: 70, // à quelle vitesse on atteint la vitesse max au sol
  groundFriction: 60, // à quelle vitesse on s'arrête quand on lâche
  airAccel: 25, // contrôle en l'air (plus faible qu'au sol)
  jumpSpeed: 11, // impulsion du saut
  gravity: 32, // gravité (plus forte que la réalité = saut plus nerveux)
  fallMultiplier: 1.6, // on retombe plus vite qu'on ne monte
  shortHopMultiplier: 2.5, // relâcher Espace tôt = petit saut
  coyoteTime: 0.08, // on peut encore sauter juste après avoir quitté le sol
  jumpBuffer: 0.12, // un appui juste avant d'atterrir compte quand même
  turnSpeed: 18, // vitesse de rotation vers la direction de marche
  radius: 0.5, // rayon du corps
};

export function createFighter({ x = 0, z = 0, facing = 0 } = {}) {
  return {
    pos: { x, y: 0, z },
    prevPos: { x, y: 0, z }, // position au pas précédent (pour l'interpolation)
    vel: { x: 0, y: 0, z: 0 },
    facing,
    prevFacing: facing,
    onGround: true,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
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

export function updateFighter(f, input, dt) {
  const T = TUNING;
  f.prevPos.x = f.pos.x;
  f.prevPos.y = f.pos.y;
  f.prevPos.z = f.pos.z;
  f.prevFacing = f.facing;

  // --- Direction voulue (diagonales normalisées pour ne pas aller plus vite) ---
  let dx = input.moveX;
  let dz = input.moveZ;
  const len = Math.hypot(dx, dz);
  if (len > 1) {
    dx /= len;
    dz /= len;
  }
  const moving = len > 0.01;

  // --- Vitesse horizontale ---
  const targetX = dx * T.runSpeed;
  const targetZ = dz * T.runSpeed;
  let accel;
  if (f.onGround) accel = moving ? T.groundAccel : T.groundFriction;
  else accel = T.airAccel;
  f.vel.x = approach(f.vel.x, targetX, accel * dt);
  f.vel.z = approach(f.vel.z, targetZ, accel * dt);

  // --- Rotation vers la direction de marche ---
  if (moving) {
    const target = Math.atan2(dx, dz);
    const d = angleDiff(f.facing, target);
    f.facing += d * Math.min(1, T.turnSpeed * dt);
  }

  // --- Saut (avec « coyote time » et mémoire d'appui pour un jeu réactif) ---
  f.coyoteTimer = f.onGround ? T.coyoteTime : Math.max(0, f.coyoteTimer - dt);
  f.jumpBufferTimer = input.jumpPressed ? T.jumpBuffer : Math.max(0, f.jumpBufferTimer - dt);

  if (f.jumpBufferTimer > 0 && f.coyoteTimer > 0) {
    f.vel.y = T.jumpSpeed;
    f.onGround = false;
    f.coyoteTimer = 0;
    f.jumpBufferTimer = 0;
  }

  // --- Gravité ---
  if (!f.onGround) {
    let g = T.gravity;
    if (f.vel.y < 0) g *= T.fallMultiplier;
    else if (!input.jumpHeld) g *= T.shortHopMultiplier;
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
  }
  f.landedTimer += dt;

  // --- Bords de l'arène ---
  const limit = ARENA_HALF_SIZE - T.radius;
  if (Math.abs(f.pos.x) > limit) {
    f.pos.x = Math.sign(f.pos.x) * limit;
    f.vel.x = 0;
  }
  if (Math.abs(f.pos.z) > limit) {
    f.pos.z = Math.sign(f.pos.z) * limit;
    f.vel.z = 0;
  }
}
