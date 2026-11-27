// Logique d'un combattant : position, vitesse, saut, gravité, attaques, garde.
// Aucun code d'affichage ici : ce fichier ne fait que des calculs.
//
// Un combattant est toujours dans un de ces « états » :
//   - 'free'      : libre, il peut bouger, sauter, attaquer, se protéger
//   - 'attack'    : en train de donner un coup (il ne peut pas bouger)
//   - 'block'     : en garde (immobile, il encaisse sans perdre de vie)
//   - 'hitstun'   : sonné après un coup reçu, ou étourdi (dizzy) après une parade
//   - 'knockdown' : au sol après un coup final, puis se relève
//   - 'ko'        : K.O., la manche est finie pour lui

import { ARENA_HALF_SIZE } from '../game/arena.js';
import { MOVES, COMBO, METERS, moveDuration } from './moves.js';
import { CHARACTERS } from './characters.js';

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
  downFrames: 40, // temps passé au sol après une mise au sol
  getupInvuln: 30, // invincible quelques instants en se relevant
};

export const MAX_HEALTH = 100;
export const FIGHTER_RADIUS = TUNING.radius;
export const DOWN_FRAMES = TUNING.downFrames;

export function createFighter(spawn = {}, char = CHARACTERS[0]) {
  const f = {
    pos: { x: 0, y: 0, z: 0 },
    prevPos: { x: 0, y: 0, z: 0 }, // position au pas précédent (pour l'interpolation)
    vel: { x: 0, y: 0, z: 0 },
    char, // le personnage (stats, coups spéciaux, passif)
  };
  resetFighter(f, spawn);
  return f;
}

// Remet un combattant à neuf (début de manche).
export function setCharacter(f, char) {
  f.char = char;
}

export function resetFighter(f, { x = 0, z = 0, facing = 0 } = {}) {
  Object.assign(f.pos, { x, y: 0, z });
  Object.assign(f.prevPos, f.pos);
  Object.assign(f.vel, { x: 0, y: 0, z: 0 });
  Object.assign(f, {
    facing,
    prevFacing: facing,
    onGround: true,
    health: MAX_HEALTH,
    special: 0, // jauge du coup spécial (0 à 1, se recharge avec le temps)
    superMeter: 0, // jauge du super (0 à 100, se remplit en donnant et recevant des coups)
    pendingProjectile: null, // onde à lancer (le jeu la crée)
    superStarted: false, // vient de lancer son super (le jeu affiche l'effet)
    shake: 0, // frames de tremblement après un coup reçu (affichage)
    sinceHit: 999, // frames depuis le dernier coup reçu (régénération)
    teleported: null, // { from, to } : vient de se téléporter (effet visuel)
    state: 'free',
    stateFrame: 0, // nombre de frames passées dans l'état actuel
    attack: null, // { name, move, hasHit, comboStep }
    hitstunFrames: 0,
    dizzy: false, // étourdi (après une parade ou une garde cassée)
    blockstun: 0, // frames figé en garde après avoir bloqué un coup
    downTimer: 0, // temps passé au sol (mise au sol)
    invuln: 0, // frames d'invincibilité
    hitFlash: 0, // frames de clignotement après un coup reçu (affichage)
    guardFlash: 0, // frames de flash du bouclier (coup bloqué / parade)
    parryFlash: false,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    attackBufferTimer: 0,
    bufferedAttack: null,
    landedTimer: 1, // temps depuis l'atterrissage (pour l'effet d'écrasement)
  });
}

function approach(current, target, maxDelta) {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Mémorise les appuis (saut, coups). Appelé à chaque pas, même pendant une
// micro-pause d'impact, pour ne jamais « perdre » un appui du joueur.
// frozen = true pendant la micro-pause : les appuis mémorisés n'expirent pas.
export function bufferInput(f, input, dt, frozen = false) {
  const T = TUNING;
  const tick = frozen ? 0 : dt;
  f.jumpBufferTimer = input.jumpPressed ? T.jumpBuffer : Math.max(0, f.jumpBufferTimer - tick);
  // Ordre de priorité si plusieurs touches en même temps : super, spécial, pied, poing.
  let wanted = null;
  if (input.punchPressed) wanted = 'punch';
  if (input.kickPressed) wanted = 'kick';
  if (input.specialPressed && f.special >= 1) wanted = 'special';
  if (input.superPressed && f.superMeter >= METERS.superMax) wanted = 'super';
  if (wanted) {
    f.bufferedAttack = wanted;
    f.attackBufferTimer = T.attackBuffer;
  } else {
    f.attackBufferTimer = Math.max(0, f.attackBufferTimer - tick);
    if (f.attackBufferTimer === 0) f.bufferedAttack = null;
  }
}

// Fige le combattant pendant une micro-pause (pas de saccade à l'affichage).
export function freezeFighter(f) {
  if (f.shake > 0) f.shake--;
  f.prevPos.x = f.pos.x;
  f.prevPos.y = f.pos.y;
  f.prevPos.z = f.pos.z;
  f.prevFacing = f.facing;
}

export function setState(f, state) {
  f.state = state;
  f.stateFrame = 0;
  if (state !== 'attack') f.attack = null;
  if (state !== 'hitstun') f.dizzy = false;
}

function faceTowards(f, opponent, maxTurn = Math.PI) {
  if (!opponent) return;
  const target = Math.atan2(opponent.pos.x - f.pos.x, opponent.pos.z - f.pos.z);
  const d = angleDiff(f.facing, target);
  f.facing += Math.max(-maxTurn, Math.min(maxTurn, d));
}

// Le coup correspondant à un nom : poing, pied, ou ceux du personnage.
export function getMove(f, name) {
  if (name === 'special') return f.char.special.move;
  if (name === 'super') return f.char.super.move;
  return MOVES[name];
}

function startAttack(f, name, opponent, comboStep) {
  const move = getMove(f, name);
  setState(f, 'attack');
  f.attack = { name, move, hasHit: false, hitCount: 0, lastHitFrame: -99, comboStep };
  f.bufferedAttack = null;
  f.attackBufferTimer = 0;
  if (name === 'special') f.special = 0;
  if (name === 'super') {
    f.superMeter = 0;
    f.superStarted = true;
  }

  // Visée automatique : si l'adversaire est proche, on se tourne vers lui.
  if (opponent) {
    const dist = Math.hypot(opponent.pos.x - f.pos.x, opponent.pos.z - f.pos.z);
    if (dist < Math.max(TUNING.autoAimRange, move.aimRange ?? 0)) faceTowards(f, opponent);
  }
}

// Fait avancer le combattant d'un pas de jeu.
export function updateFighter(f, input, dt, opponent = null) {
  const T = TUNING;
  freezeFighter(f); // on garde la position actuelle comme « précédente »
  f.stateFrame++;
  if (f.hitFlash > 0) f.hitFlash--;
  if (f.guardFlash > 0) f.guardFlash--;
  if (f.invuln > 0) f.invuln--;

  // --- Changements d'état automatiques ---
  switch (f.state) {
    case 'hitstun':
      if (f.stateFrame >= f.hitstunFrames) setState(f, 'free');
      break;
    case 'block':
      if (f.blockstun > 0) f.blockstun--;
      else if (!input.guardHeld) setState(f, 'free');
      faceTowards(f, opponent, 0.3); // en garde, on reste face à l'adversaire
      break;
    case 'knockdown':
      if (f.onGround) f.downTimer++;
      if (f.downTimer >= T.downFrames) {
        setState(f, 'free');
        f.invuln = T.getupInvuln;
      }
      break;
    case 'attack': {
      const { move, hasHit, comboStep } = f.attack;
      // Petit élan vers l'avant au moment de l'impact
      if (move.lunge && f.stateFrame === move.startup && f.onGround) {
        f.vel.x += Math.sin(f.facing) * move.lunge;
        f.vel.z += Math.cos(f.facing) * move.lunge;
      }
      // Coup qui lance une onde (le jeu la crée à partir de pendingProjectile)
      if (move.projectile && f.stateFrame === move.startup) f.pendingProjectile = move.projectile;
      // Téléportation dans le dos de l'adversaire
      if (move.teleport && f.stateFrame === move.teleport.frame && opponent) {
        const from = { x: f.pos.x, z: f.pos.z };
        f.pos.x = opponent.pos.x - Math.sin(opponent.facing) * move.teleport.distance;
        f.pos.z = opponent.pos.z - Math.cos(opponent.facing) * move.teleport.distance;
        clampToArena(f);
        faceTowards(f, opponent);
        f.prevPos.x = f.pos.x; // pas d'interpolation : on « disparaît » d'un coup
        f.prevPos.z = f.pos.z;
        f.prevFacing = f.facing;
        f.teleported = { from, to: { x: f.pos.x, z: f.pos.z } };
      }
      // On peut enchaîner dès la fin de la phase d'impact, si le coup a touché.
      // Après un coup de base, on peut aussi enchaîner sur le spécial ou le super.
      const canChain = move.isNormal && hasHit && f.stateFrame >= move.startup + move.active;
      const next = f.bufferedAttack;
      const nextIsNormal = next === 'punch' || next === 'kick';
      if (next && canChain && (!nextIsNormal || comboStep < COMBO.maxSteps)) {
        startAttack(f, next, opponent, nextIsNormal ? comboStep + 1 : 0);
      } else if (f.stateFrame >= moveDuration(move)) {
        setState(f, 'free');
      }
      break;
    }
  }

  if (f.state === 'free') {
    if (input.guardHeld && f.onGround) setState(f, 'block');
    else if (f.bufferedAttack) {
      const isNormal = f.bufferedAttack === 'punch' || f.bufferedAttack === 'kick';
      startAttack(f, f.bufferedAttack, opponent, isNormal ? 1 : 0);
    }
  }

  // --- Régénération (passif) : après 2 s sans être touché ---
  f.sinceHit++;
  if (f.char.passive.regen > 0 && f.sinceHit > 120 && f.health > 0 && f.health < MAX_HEALTH) {
    f.health = Math.min(MAX_HEALTH, f.health + f.char.passive.regen * dt);
  }

  // --- Jauge du coup spécial : se recharge avec le temps ---
  if (!(f.state === 'attack' && f.attack.name === 'special') && f.state !== 'ko') {
    f.special = Math.min(1, f.special + (dt / METERS.specialSeconds) * f.char.passive.specialRate);
  }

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
  else if (free) accel = moving ? T.groundAccel : T.groundFriction;
  else if (f.state === 'attack' || f.state === 'block') accel = T.attackFriction;
  else accel = T.hitstunFriction;
  const speed = T.runSpeed * f.char.stats.speed;
  f.vel.x = approach(f.vel.x, dx * speed, accel * dt);
  f.vel.z = approach(f.vel.z, dz * speed, accel * dt);

  // Coups qui foncent vers l'avant (charge, élan...)
  if (f.state === 'attack' && f.attack.move.dash) {
    const { from, to, speed: dashSpeed } = f.attack.move.dash;
    if (f.stateFrame >= from && f.stateFrame <= to) {
      f.vel.x = Math.sin(f.facing) * dashSpeed;
      f.vel.z = Math.cos(f.facing) * dashSpeed;
    }
  }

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
    else if (free && !input.jumpHeld) g *= T.shortHopMultiplier;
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
