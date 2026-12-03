// Logique d'un combattant : position, vitesse, saut, gravité, attaques, garde.
// Aucun code d'affichage ici : ce fichier ne fait que des calculs.
//
// Un combattant est toujours dans un de ces « états » :
//   - 'free'      : libre, il peut bouger, sauter, attaquer, se protéger
//   - 'attack'    : en train de donner un coup (il ne peut pas bouger)
//   - 'block'     : en garde (immobile, il encaisse sans perdre de vie)
//   - 'dodge'     : en train d'esquiver (pencher le buste, se baisser, reculer)
//   - 'hitstun'   : sonné après un coup reçu, ou étourdi (dizzy) après une parade
//   - 'knockdown' : au sol après un coup final, puis se relève
//   - 'ko'        : K.O., la manche est finie pour lui

import { ARENA_HALF_SIZE } from '../game/arena.js';
import { COMBO, COUNTER, DODGE, FEINT, HOLD, KICK_STYLES, METERS, MOVES, STAMINA, moveDuration } from './moves.js';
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
  lockOn: 3.8, // à moins de 3,8 m, on reste face à l'adversaire...
  lockOff: 4.6, // ... jusqu'à ce qu'on s'éloigne à plus de 4,6 m
  sideSpeed: 0.88, // face à l'adversaire, on va un peu moins vite de côté...
  backSpeed: 0.78, // ... et en reculant
  closeRange: 2.4, // tout près : des pas de boxeur, on ne court plus...
  closeSpeed: 0.55, // ... de côté et en arrière (55 % de la vitesse)
  dodgeBuffer: 0.2, // une esquive demandée un peu trop tôt part dès que possible
  contact: 1.15, // l'élan d'un coup fort ralentit puis s'arrête à cette distance (il ne pousse pas l'adversaire)
  contactEase: 9, // plus c'est petit, plus il ralentit tôt en approchant
  stalkAccel: 18, // à quelle vitesse il se met à avancer en armant son coup (m/s²)
  stalkDistance: 1.4, // en armant un coup fort, on avance jusqu'à cette distance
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
    heavyDelay: 0, // frames en plus pour armer ses coups forts (ordi facile, entraînement)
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
    stamina: STAMINA.max, // endurance (0 à 100)
    staminaDelay: 0, // frames avant que l'endurance remonte
    exhausted: false, // à bout de souffle
    flurry: 0, // coups rapides donnés d'affilée, sans pause
    flurryTimer: 0, // frames avant que ce compte reparte de zéro
    feints: 0, // nombre de feintes faites (l'affichage repère ainsi les nouvelles)
    special: 0, // jauge du coup spécial (0 à 1, se recharge avec le temps)
    superMeter: 0, // jauge du super (0 à 100, se remplit en donnant et recevant des coups)
    pendingProjectile: null, // onde à lancer (le jeu la crée)
    superStarted: false, // vient de lancer son super (le jeu affiche l'effet)
    shake: 0, // frames de tremblement après un coup reçu (affichage)
    sinceHit: 999, // frames depuis le dernier coup reçu (régénération)
    teleported: null, // { from, to } : vient de se téléporter (effet visuel)
    state: 'free',
    stateFrame: 0, // nombre de frames passées dans l'état actuel
    prevFrame: 0, // ... au pas précédent (l'affichage s'en sert pour rester fluide)
    attack: null, // { name, move, hasHit, comboStep }
    hitstunFrames: 0,
    dizzy: false, // étourdi (après une parade ou une garde cassée)
    blockstun: 0, // frames figé en garde après avoir bloqué un coup
    downTimer: 0, // temps passé au sol (mise au sol)
    invuln: 0, // frames d'invincibilité
    react: null, // dernier coup reçu : { level, side, power } (pour la réaction du corps)
    reactFrame: 99, // frames depuis ce coup
    hitFlash: 0, // frames de clignotement après un coup reçu (affichage)
    guardFlash: 0, // frames où les bras encaissent un coup bloqué ou paré (affichage)
    parryFlash: false,
    hold: { punch: 0, kick: 0 }, // depuis combien de frames le bouton est appuyé
    lastKick: { kick: null, heavyKick: null }, // dernier geste de chaque coup de pied
    push: null, // direction tenue : { dir, bearing, attack } (voir trackPush)
    dodgeTimer: 0, // temps restant où l'appui sur Esquive compte encore
    dodge: null, // { kind, side, directed, tired, success, successFrame }
    dodgeTired: 0, // frames pendant lesquelles ré-esquiver protège moins
    counterTimer: 0, // frames restantes pour lancer un contre
    counterPerfect: false, // contre gagné grâce à une esquive parfaite
    locked: false, // proche de l'adversaire : on reste face à lui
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
  f.dodgeTimer = input.dodgePressed ? T.dodgeBuffer : Math.max(0, f.dodgeTimer - tick);
  f.hold.punch = input.punchHeld ? f.hold.punch + 1 : 0;
  f.hold.kick = input.kickHeld ? f.hold.kick + 1 : 0;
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
  f.prevFrame = f.stateFrame;
}

export function setState(f, state) {
  f.state = state;
  f.stateFrame = 0;
  f.prevFrame = 0;
  if (state !== 'attack') f.attack = null;
  if (state !== 'hitstun') f.dizzy = false;
  if (state !== 'dodge') f.dodge = null;
}

// Dépense de l'endurance. Déjà à bout de souffle, une action ne coûte plus rien
// (sinon, on ne récupérerait jamais).
export function spendStamina(f, amount) {
  if (f.exhausted || amount <= 0) return;
  f.stamina = Math.max(0, f.stamina - amount);
  f.staminaDelay = STAMINA.delay;
  if (f.stamina === 0) f.exhausted = true;
}

export function gainStamina(f, amount) {
  f.stamina = Math.min(STAMINA.max, f.stamina + amount);
  if (f.stamina >= STAMINA.recover) f.exhausted = false;
}

// Peut-on encore annuler le coup en cours (feinte) ?
export function canFeint(f) {
  if (!FEINT.enabled || f.state !== 'attack' || !f.attack.move.isHeavy) return false;
  return f.stateFrame >= FEINT.first && f.stateFrame <= f.attack.move.startup - FEINT.last;
}

function faceTowards(f, opponent, maxTurn = Math.PI) {
  if (!opponent) return;
  const target = Math.atan2(opponent.pos.x - f.pos.x, opponent.pos.z - f.pos.z);
  const d = angleDiff(f.facing, target);
  f.facing += Math.max(-maxTurn, Math.min(maxTurn, d));
}

// Le coup correspondant à un nom : coups de base, coups forts, ou ceux du personnage.
export function getMove(f, name) {
  if (name === 'special') return f.char.special.move;
  if (name === 'super') return f.char.super.move;
  return MOVES[name];
}

// Le bras qui frappe : 1 = côté gauche du perso, -1 = côté droit, 0 = peu importe.
function pickArm(name, comboStep) {
  if (name === 'punch') return comboStep === 2 ? -1 : 1; // un coup sur deux
  if (name === 'heavyPunch') return Math.random() < 0.5 ? 1 : -1; // il faut regarder le bras !
  return 0;
}

// Choisit le geste et la jambe d'un coup de pied (affichage seulement).
function pickKick(f, name, comboStep) {
  const styles = KICK_STYLES[name];
  if (!styles) return { style: null, leg: 0 };
  let pool = styles.filter((s) => s !== f.lastKick[name]);
  // Le coup final d'un combo est toujours un retourné : on ne le fait pas juste avant
  if (comboStep >= COMBO.maxSteps) pool = ['spin'];
  else if (comboStep === COMBO.maxSteps - 1) pool = pool.filter((s) => s !== 'spin');
  const style = pool[Math.floor(Math.random() * pool.length)];
  f.lastKick[name] = style;
  return { style, leg: Math.random() < 0.5 ? 1 : -1 }; // 1 = jambe gauche, -1 = jambe droite
}

// Retient ce que le joueur VEUT faire. En tenant une direction, on se déplace : « sur le
// côté » deviendrait vite « à l'opposé ». Pendant un coup fort, la direction se calcule donc
// par rapport à la place de l'adversaire au début du coup (ou quand on a changé de direction).
function trackPush(f, input, opponent) {
  if (!opponent || Math.hypot(input.moveX, input.moveZ) < 0.35) {
    f.push = null;
    return;
  }
  const dir = Math.atan2(input.moveX, input.moveZ);
  const attack = opponent.state === 'attack' && opponent.attack.move.isHeavy ? opponent.attack : null;
  const same = f.push && attack && f.push.attack === attack && Math.abs(angleDiff(f.push.dir, dir)) < 0.6;
  if (!same) f.push = { dir, attack, bearing: Math.atan2(opponent.pos.x - f.pos.x, opponent.pos.z - f.pos.z) };
}

// Direction tenue par le joueur, par rapport à l'adversaire (null = aucune).
function dodgeDirection(f) {
  if (!f.push) return null;
  const angle = angleDiff(f.push.bearing, f.push.dir); // 0 = vers lui, positif = à gauche
  const away = Math.abs(angle);
  if (away < Math.PI / 4 - 0.05) return { kind: 'duck', side: 0 };
  if (away > (Math.PI * 3) / 4 + 0.05) return { kind: 'back', side: 0 };
  return { kind: 'side', side: Math.sign(angle) }; // 1 = à gauche, -1 = à droite
}

// Lance une esquive. Sans direction, on recule simplement le buste.
function startDodge(f, opponent) {
  faceTowards(f, opponent);
  const direction = dodgeDirection(f);
  const price = STAMINA.dodge * f.char.defense.dodgeCost;
  setState(f, 'dodge');
  f.dodge = {
    ...(direction ?? { kind: 'back', side: 0 }),
    directed: !!direction,
    tired: f.dodgeTired > 0,
    success: false,
    successFrame: 0,
    cost: f.exhausted ? 0 : Math.min(price, f.stamina), // rendu si elle réussit
    wasExhausted: f.exhausted, // (elle ne doit pas nous laisser à bout de souffle non plus)
  };
  f.dodgeTimer = 0;
  spendStamina(f, price);
}

// Le même coup fort, mais plus lent à s'armer (gardé en mémoire pour ne pas le recréer).
const slowedMoves = new Map();
function slowed(move, extra) {
  const key = `${move.anim}+${extra}`;
  if (!slowedMoves.has(key)) {
    const dash = { ...move.dash, from: move.dash.from + extra, to: move.dash.to + extra };
    slowedMoves.set(key, { ...move, startup: move.startup + extra, track: move.track + extra, dash, slow: extra });
  }
  return slowedMoves.get(key);
}

function startAttack(f, name, opponent, comboStep) {
  const base = getMove(f, name);
  const move = base.isHeavy && f.heavyDelay > 0 ? slowed(base, f.heavyDelay) : base;
  setState(f, 'attack');
  f.attack = {
    name,
    move,
    hasHit: false,
    hitCount: 0,
    lastHitFrame: -99,
    comboStep,
    arm: pickArm(name, comboStep),
    ...pickKick(f, name, comboStep), // style, leg
    charging: false, // on ne sait pas encore si c'est un appui court ou long
    counter: 0, // 1 = contre, 2 = contre après une esquive parfaite
    dodged: false, // l'adversaire l'a esquivé : ce coup ne peut plus le toucher
    lag: 0, // frames de récupération en plus
  };
  f.bufferedAttack = null;
  f.attackBufferTimer = 0;
  if (move.heavy) {
    if (f.counterTimer > 0) {
      f.attack.counter = f.counterPerfect ? 2 : 1;
      f.stateFrame = COUNTER.skip; // le contre part plus vite
    } else if (comboStep > 1) {
      f.stateFrame = HOLD.waitFrame; // dans un combo, pas de coup fort : inutile d'attendre
    } else {
      f.attack.charging = f.onGround && !f.exhausted; // à bout de souffle : pas de coup fort
    }
  }
  if (move.isHeavy) spendStamina(f, STAMINA.heavy);
  else if (move.isNormal && !f.attack.counter) {
    // Un combo coûte peu, mais frapper sans jamais faire de pause fatigue de plus en plus
    f.flurry++;
    f.flurryTimer = STAMINA.flurryReset;
    f.attack.cost = STAMINA.quick + Math.max(0, f.flurry - STAMINA.flurryFree) * STAMINA.flurryStep;
    spendStamina(f, f.attack.cost);
  }
  f.counterTimer = 0;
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
  if (f.reactFrame < 99) f.reactFrame++;
  if (f.guardFlash > 0) f.guardFlash--;
  if (f.invuln > 0) f.invuln--;
  if (f.dodgeTired > 0) f.dodgeTired--;
  if (f.counterTimer > 0) f.counterTimer--;
  if (f.flurryTimer > 0 && --f.flurryTimer === 0) f.flurry = 0;

  trackPush(f, input, opponent);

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
    case 'dodge': {
      faceTowards(f, opponent, 0.3);
      // Direction donnée juste après l'appui : elle compte aussi
      if (!f.dodge.directed && !f.dodge.success && f.stateFrame <= DODGE.steer) {
        const direction = dodgeDirection(f);
        if (direction) Object.assign(f.dodge, direction, { directed: true });
      }
      const { success, successFrame } = f.dodge;
      if (success) {
        // Esquive réussie : on peut réagir presque tout de suite
        if (f.stateFrame - successFrame >= f.char.defense.dodgeLock) setState(f, 'free');
      } else if (f.stateFrame >= DODGE.total) {
        setState(f, 'free');
        f.dodgeTired = DODGE.tiredFrames;
      }
      break;
    }
    case 'attack': {
      // Appui court ou long ? Le coup attend un tout petit peu avant de partir.
      if (f.attack.charging) {
        const button = f.attack.name;
        if (f.hold[button] >= HOLD.frames && !f.exhausted) {
          gainStamina(f, f.attack.cost); // (on ne paie que le coup fort)
          f.flurry--;
          startAttack(f, f.attack.move.heavy, opponent, 0);
        } else if (f.exhausted) f.attack.charging = false;
        else if (!input[`${button}Held`]) f.attack.charging = false;
        else f.stateFrame = Math.min(f.stateFrame, HOLD.waitFrame);
      }
      // Feinte : il annule son coup fort (et se retrouve en garde)
      if (input.guardHeld && canFeint(f)) {
        spendStamina(f, STAMINA.feint);
        f.feints++;
        f.bufferedAttack = null;
        setState(f, 'free');
        break;
      }
      const { move, hasHit, comboStep } = f.attack;
      // Un coup fort suit l'adversaire des yeux pendant qu'il s'arme
      if (move.track && f.stateFrame <= move.track) faceTowards(f, opponent, 0.12);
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
      } else if (f.stateFrame >= moveDuration(move) + f.attack.lag) {
        setState(f, 'free');
      }
      break;
    }
  }

  // --- Choix de l'action : contre, esquive, garde ou coup ---
  const ready = f.state === 'free' || (f.state === 'block' && f.blockstun === 0);
  const counterReady = f.counterTimer > 0 && (f.bufferedAttack === 'punch' || f.bufferedAttack === 'kick');
  if (ready && counterReady) {
    startAttack(f, f.bufferedAttack, opponent, 1); // (même si on n'a pas lâché la garde)
  } else if (ready && f.onGround && f.dodgeTimer > 0 && opponent) {
    startDodge(f, opponent); // (en garde ou non)
  } else if (f.state === 'free') {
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

  // --- Endurance : remonte quand on souffle (pas pendant un coup, une esquive, ni en garde) ---
  if (f.staminaDelay > 0) f.staminaDelay--;
  else if (!['attack', 'dodge', 'block', 'ko'].includes(f.state)) gainStamina(f, STAMINA.regen * dt);

  // --- Jauge du coup spécial : se recharge avec le temps ---
  if (!(f.state === 'attack' && f.attack.name === 'special') && f.state !== 'ko') {
    f.special = Math.min(1, f.special + (dt / METERS.specialSeconds) * f.char.passive.specialRate);
  }

  const free = f.state === 'free';

  // --- Face à face : proche de l'adversaire, on ne lui tourne plus le dos ---
  const distance = opponent ? Math.hypot(opponent.pos.x - f.pos.x, opponent.pos.z - f.pos.z) : Infinity;
  f.locked = distance < (f.locked ? T.lockOff : T.lockOn);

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
  else if (f.state === 'attack' || f.state === 'block' || f.state === 'dodge') accel = T.attackFriction;
  else accel = T.hitstunFriction;
  let speed = T.runSpeed * f.char.stats.speed * (f.exhausted ? STAMINA.speed : 1);
  if (f.locked && moving) {
    // 1 = vers l'adversaire, 0 = de côté, -1 = en arrière
    const toward = (dx * (opponent.pos.x - f.pos.x) + dz * (opponent.pos.z - f.pos.z)) / ((distance || 1) * Math.min(1, len));
    // Tout près (au sol), des pas de boxeur ; la vitesse normale revient en s'éloignant
    const near = f.onGround ? 1 - Math.min(1, Math.max(0, (distance - T.closeRange) / (T.lockOn - T.closeRange))) : 0;
    const step = 1 - (1 - T.closeSpeed) * near;
    const side = T.sideSpeed * step;
    const back = T.backSpeed * step;
    speed *= side + (toward > 0 ? (1 - side) * toward : (side - back) * toward);
  }
  const startVel = { x: f.vel.x, z: f.vel.z };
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

  // Il arme un coup fort : il avance vers l'adversaire, et ralentit en arrivant
  if (f.state === 'attack' && f.attack.move.stalk && f.stateFrame <= f.attack.move.track && f.onGround) {
    const room = distance < T.lockOff ? Math.min(1, Math.max(0, (distance - T.stalkDistance) / 0.4)) : 0;
    const step = f.attack.move.stalk * room;
    f.vel.x = approach(startVel.x, Math.sin(f.facing) * step, T.stalkAccel * dt);
    f.vel.z = approach(startVel.z, Math.cos(f.facing) * step, T.stalkAccel * dt);
  }

  // Petit déplacement au début d'une esquive
  if (f.state === 'dodge' && f.stateFrame <= DODGE.moveFrames) {
    const { kind, side, directed } = f.dodge;
    const back = directed ? DODGE.backSpeed : DODGE.stillSpeed;
    const ahead = kind === 'duck' ? DODGE.duckSpeed : kind === 'back' ? -back : 0;
    const left = side * DODGE.sideSpeed;
    f.vel.x = Math.sin(f.facing) * ahead + Math.cos(f.facing) * left;
    f.vel.z = Math.cos(f.facing) * ahead - Math.sin(f.facing) * left;
  }

  // L'élan d'un coup fort ralentit en douceur en approchant du contact. (S'il s'arrêtait
  // d'un coup, il avancerait par à-coups, ou pousserait l'adversaire contre le mur.)
  if (f.state === 'attack' && f.attack.move.isHeavy && f.onGround) {
    const limit = Math.max(0, distance - T.contact) * T.contactEase;
    const forward = Math.hypot(f.vel.x, f.vel.z);
    if (forward > limit) {
      f.vel.x *= limit / forward;
      f.vel.z *= limit / forward;
    }
  }

  // --- Rotation : face à l'adversaire s'il est proche, sinon vers la direction de marche ---
  if (free && f.locked) {
    const target = Math.atan2(opponent.pos.x - f.pos.x, opponent.pos.z - f.pos.z);
    f.facing += angleDiff(f.facing, target) * Math.min(1, T.turnSpeed * dt);
  } else if (moving) {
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
