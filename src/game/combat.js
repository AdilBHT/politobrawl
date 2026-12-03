// Règles de contact entre deux combattants : est-ce qu'un coup touche,
// est-il bloqué ou paré, qu'est-ce qui se passe quand il touche,
// les ondes (projectiles) et les corps qui se poussent.

import { FIGHTER_RADIUS, clampToArena, setState, angleDiff, gainStamina, spendStamina } from '../fighters/fighter.js';
import { COMBO, COUNTER, DODGE, GUARD, METERS, STAMINA, TOUGH, blockCost, dodgeProtection } from '../fighters/moves.js';
import { ARENA_HALF_SIZE } from './arena.js';

// Le corps d'un combattant, pour les coups reçus : un « cylindre arrondi »
// (capsule) vertical, du bas des jambes au sommet de la tête.
const HURT_BOTTOM = 0.3;
const HURT_TOP = 1.6;

// Position de la zone de frappe d'un coup (devant le perso, ou autour de lui).
export function getHitbox(f) {
  if (f.state !== 'attack') return null;
  const { move } = f.attack;
  if (move.projectile || move.counter) return null; // ondes et contres ne frappent pas au contact
  const active = f.stateFrame > move.startup && f.stateFrame <= move.startup + move.active;
  if (!active) return null;
  const reach = move.hitAll ? 0 : move.reach;
  return {
    x: f.pos.x + Math.sin(f.facing) * reach,
    y: f.pos.y + move.height,
    z: f.pos.z + Math.cos(f.facing) * reach,
    radius: move.radius,
  };
}

// margin : distance en plus (une esquive compte même si le coup passe juste à côté)
function touches(box, target, margin = 0) {
  const dh = Math.hypot(box.x - target.pos.x, box.z - target.pos.z);
  const yMin = target.pos.y + HURT_BOTTOM;
  const yMax = target.pos.y + HURT_TOP;
  const dy = box.y - Math.max(yMin, Math.min(yMax, box.y));
  return Math.hypot(dh, dy) < box.radius + FIGHTER_RADIUS + margin;
}

// Peut-on toucher cette cible en ce moment ?
function canBeHit(target) {
  if (target.invuln > 0 || target.state === 'knockdown' || target.state === 'ko') return false;
  // Invincible pendant la préparation d'un super
  if (target.state === 'attack' && target.attack.move.invulnStartup && target.stateFrame <= target.attack.move.startup) {
    return false;
  }
  return true;
}

// Un coup peut-il encore toucher ? (une fois, ou plusieurs pour les rafales)
function attackCanHit(attack, frame) {
  const { move } = attack;
  if (attack.dodged) return false;
  if (move.hits) return attack.hitCount < move.hits && frame - attack.lastHitFrame >= move.hitInterval;
  return !attack.hasHit;
}

function push(target, dirX, dirZ, force) {
  const f = force * target.char.stats.knockbackTaken;
  target.vel.x = dirX * f;
  target.vel.z = dirZ * f;
}

function stun(f, frames, dizzy = false) {
  setState(f, 'hitstun');
  f.hitstunFrames = dizzy ? frames : Math.round(frames * f.char.passive.hitstunTaken);
  f.dizzy = dizzy;
}

// Le combattant est-il en posture de contre (et prêt à riposter) ?
function isCountering(f) {
  if (f.state !== 'attack' || !f.attack.move.counter) return false;
  const m = f.attack.move;
  return f.stateFrame > m.startup && f.stateFrame <= m.startup + m.active;
}

function gainSuper(f, amount) {
  f.superMeter = Math.min(METERS.superMax, f.superMeter + amount);
}

// La cible est-elle en train d'éviter ce coup ? (peu importe la direction)
function isEvading(target, move) {
  if (target.state !== 'dodge' || !move.evade) return false;
  return target.stateFrame <= dodgeProtection(move, target.dodge.tired);
}

// Repère pour le joueur : quand appuyer sur Esquive face au coup fort qui arrive ?
// Renvoie null s'il n'y a rien à esquiver, sinon :
//   left   : frames avant l'impact, total : durée complète
//   open   : true = appuyer MAINTENANT évite le coup
//   result : null, ou 'good' / 'bad' si l'esquive est déjà lancée (à temps / trop tôt)
export function dodgeCue(defender, attacker) {
  if (attacker.state !== 'attack' || !canBeHit(defender)) return null;
  const { move, dodged, hasHit } = attacker.attack;
  if (!move.isHeavy || dodged || hasHit || attacker.stateFrame > move.startup) return null;
  const dash = ((move.dash.to - move.dash.from) * move.dash.speed) / 60;
  const distance = Math.hypot(defender.pos.x - attacker.pos.x, defender.pos.z - attacker.pos.z);
  if (distance > move.reach + move.radius + FIGHTER_RADIUS + dash + DODGE.margin) return null;

  const left = move.startup + 1 - attacker.stateFrame;
  // (le coup peut toucher un peu après le début de l'impact : on garde cette marge)
  let result = null;
  if (defender.state === 'dodge') {
    const lastFrame = defender.stateFrame + left + move.active - 1;
    result = lastFrame <= dodgeProtection(move, defender.dodge.tired) ? 'good' : 'bad';
  }
  const open = left + move.active - 2 <= dodgeProtection(move, defender.dodgeTired > 0);
  return { left, total: move.startup, open, result };
}

// Le droit de contre-attaquer, pendant un court instant.
function giveCounter(f, perfect) {
  f.counterTimer = COUNTER.frames + f.char.defense.counterFrames;
  f.counterPerfect = perfect;
}

// La cible a esquivé ! Dans la bonne direction, elle gagne le droit de contre-attaquer.
function applyDodge(target, { attacker, move, arm = 0, projectile = false }) {
  const { kind, side, directed, tired } = target.dodge;
  // Contre un poing, le contre se gagne du côté EXTÉRIEUR du bras qui frappe. Les deux
  // sont face à face : la gauche de l'un est la droite de l'autre, d'où le signe « - ».
  const goodSide = directed && kind === move.evade && (kind !== 'side' || arm === 0 || side === -arm);
  const counter = goodSide && !projectile;
  const perfect = counter && !tired && target.stateFrame <= DODGE.perfect;
  target.dodge.success = true;
  target.dodge.successFrame = target.stateFrame;
  target.dodgeTired = 0;
  // Une esquive réussie ne coûte rien (une parfaite redonne même du souffle)
  if (!target.dodge.wasExhausted) target.exhausted = false;
  const { dodgeStamina, dodgeSpecial } = target.char.defense;
  gainStamina(target, target.dodge.cost + dodgeStamina + (perfect ? STAMINA.perfectGain : 0));
  target.special = Math.min(1, target.special + dodgeSpecial);
  target.dodge.cost = 0;
  gainSuper(target, DODGE.superGain * (perfect ? 2 : 1));
  if (counter) giveCounter(target, perfect);
  if (perfect && attacker.attack) attacker.attack.lag = COUNTER.perfectLag;
  return {
    type: 'dodge',
    perfect,
    counter,
    heavy: false,
    point: { x: target.pos.x, y: target.pos.y + 1.4, z: target.pos.z },
    dir: { x: Math.sin(target.facing), z: Math.cos(target.facing) },
    hitstop: 0,
    combo: 0,
  };
}

// Est-ce que le coup de l'attaquant touche la cible à cette frame ?
// Renvoie les infos du coup (copiées, car l'attaquant peut être touché juste après).
function checkHit(attacker, target) {
  const box = getHitbox(attacker);
  if (!box) return null;
  const { attack } = attacker;
  if (!attackCanHit(attack, attacker.stateFrame) || !canBeHit(target)) return null;
  if (attack.move.groundOnly && !target.onGround) return null;
  if (attack.move.legs && attacker.onGround && !target.onGround) return null; // on saute par-dessus
  const evading = isEvading(target, attack.move);
  if (!touches(box, target, evading ? DODGE.margin : 0)) return null;
  if (evading) {
    attack.dodged = true;
    return { dodged: true, attacker, move: attack.move, arm: attack.arm };
  }
  attack.hasHit = true;
  attack.hitCount++;
  attack.lastHitFrame = attacker.stateFrame;
  return {
    attacker,
    move: attack.move,
    isSuper: attack.name === 'super',
    comboStep: attack.comboStep,
    counter: attack.counter,
    arm: attack.arm,
    push: attack.name === 'heavyKick' ? kickPush(attack) : attack.arm,
    lastOfRafale: attack.move.hits ? attack.hitCount >= attack.move.hits : false,
    from: { x: attacker.pos.x, z: attacker.pos.z },
    block: target.state === 'block',
    blockFrame: target.stateFrame,
    projectile: false,
  };
}

// Un pied circulaire de la jambe gauche (1) balaie vers la droite de l'attaquant, donc
// pousse la tête de la cible vers SA gauche (1). Pareil pour le retourné : il tourne du côté
// de la jambe qui frappe, et le talon balaie dans l'autre sens. Le pied sauté pousse tout droit.
function kickPush({ style, leg }) {
  if (style === 'jump') return 0;
  return style === 'spin' ? -leg : leg;
}

// Comment le corps réagit (affichage seulement). level : où le coup arrive ('head', 'body'
// ou 'legs'). side : vers où part la tête (1 = à SA gauche, -1 = à sa droite, 0 = en arrière).
// Les deux sont face à face : un coup du bras droit (-1) arrive sur la gauche de la cible
// et pousse sa tête vers la droite (-1).
function bodyReaction(move, side, damage) {
  const height = move.height ?? 1.1;
  const level = move.legs || height < 0.8 ? 'legs' : height < 1.2 ? 'body' : 'head';
  return { level, side: side ?? 0, power: Math.max(0.25, Math.min(1, damage / 18)) };
}

// Applique un coup qui a touché la cible.
// Renvoie { type, hitstop, combo } où type vaut :
// 'hit' (touché), 'block' (bloqué), 'parry' (parade parfaite),
// 'guardbreak' (garde cassée), 'armor' (encaissé sans broncher), 'ko', 'counter' (posture de contre).
function applyHit(target, info) {
  const { attacker, move, comboStep, block, blockFrame } = info;

  // Contre : la cible était en posture de contre -> c'est elle qui riposte !
  if (isCountering(target) && !info.projectile && !move.unblockable) {
    const c = target.attack.move.counter;
    setState(target, 'free');
    target.invuln = 12;
    const riposte = applyHit(attacker, {
      attacker: target,
      move: { ...c, height: 1.1, knockdown: true, isNormal: false, hitstun: 30 },
      isSuper: false,
      comboStep: 0,
      lastOfRafale: false,
      from: { x: target.pos.x, z: target.pos.z },
      block: false,
      blockFrame: 99,
      projectile: false,
    });
    return { ...riposte, type: 'counter', counterBy: target };
  }

  const finisher = move.isNormal && comboStep >= COMBO.maxSteps;
  const knockdown = finisher || move.knockdown || (move.finalKnockdown && info.lastOfRafale);
  const breaksGuard = finisher || move.breaksGuard;

  // Direction du recul : de l'origine du coup vers la cible.
  let dx = target.pos.x - info.from.x;
  let dz = target.pos.z - info.from.z;
  const len = Math.hypot(dx, dz);
  if (len > 0.001) {
    dx /= len;
    dz /= len;
  } else {
    dx = Math.sin(attacker.facing);
    dz = Math.cos(attacker.facing);
  }
  // Saisie : l'adversaire est projeté DERRIÈRE l'attaquant
  if (move.throwBehind) {
    dx = -dx;
    dz = -dz;
  }

  // Infos pour les effets visuels et sonores : point d'impact, direction, coup lourd ?
  const fx = {
    point: {
      x: target.pos.x - dx * 0.45,
      y: target.pos.y + Math.max(0.5, Math.min(1.6, move.height ?? 1.1)),
      z: target.pos.z - dz * 0.45,
    },
    dir: { x: dx, z: dz },
    heavy: knockdown || !move.isNormal || info.counter > 0,
    counterHit: info.counter > 0, // contre après une esquive
  };
  target.shake = 6; // le perso touché tremble pendant la micro-pause

  // --- La cible est-elle en garde, face au coup ? ---
  const towardAttacker = Math.atan2(-dx, -dz);
  const facingHit =
    Math.abs(angleDiff(target.facing, towardAttacker)) < (GUARD.frontAngle * Math.PI) / 180;

  if (block && facingHit && !move.unblockable) {
    // Parade parfaite : garde levée juste avant l'impact -> l'attaquant est étourdi.
    const parryWindow = GUARD.parryWindow + target.char.passive.parryBonus;
    // Pas contre un coup fort : celui-là, il faut l'esquiver.
    if (!move.isHeavy && blockFrame <= parryWindow && target.blockstun === 0) {
      if (!info.projectile) stun(attacker, GUARD.parryStun, true);
      target.guardFlash = 12;
      target.parryFlash = true;
      gainStamina(target, STAMINA.parryGain);
      // (pas contre une onde : l'attaquant est trop loin pour être contré)
      const counter = target.char.defense.parryCounter && !info.projectile;
      if (counter) giveCounter(target, false);
      return { ...fx, type: 'parry', counter, hitstop: 10, combo: 0 };
    }
    // Coup final (ou coup qui casse la garde), ou plus assez d'endurance : la garde cède.
    const worn = !breaksGuard && blockCost(move, target) >= target.stamina;
    if (breaksGuard || worn) {
      if (worn) spendStamina(target, STAMINA.max);
      const dmg = Math.round(move.damage * GUARD.guardBreakDamage * attacker.char.stats.power);
      target.health = Math.max(0, target.health - dmg);
      stun(target, GUARD.guardBreakStun, true);
      push(target, dx, dz, move.knockback);
      target.hitFlash = 8;
      return { ...fx, type: 'guardbreak', hitstop: 8, combo: comboStep };
    }
    spendStamina(target, blockCost(move, target));
    // Coup bloqué : juste un petit recul. Un coup fort fait quand même un peu mal.
    if (move.isHeavy) {
      const chip = Math.round(move.damage * GUARD.heavyChip * attacker.char.stats.power * target.char.stats.defense);
      if (target.char.defense.heavyChip > 0) {
        target.health = Math.max(1, target.health - Math.max(1, Math.round(chip * target.char.defense.heavyChip)));
        target.sinceHit = 0;
      }
    }
    target.blockstun = Math.round(move.hitstun * GUARD.blockstunRatio);
    push(target, dx, dz, move.knockback * GUARD.blockPushback);
    target.guardFlash = 8;
    target.parryFlash = false;
    gainSuper(target, METERS.superGainBlock * target.char.passive.blockSuperBonus);
    if (!info.isSuper) gainSuper(attacker, METERS.superGainBlock);
    return { ...fx, type: 'block', hitstop: Math.ceil(move.hitstop / 2), combo: 0 };
  }

  // --- Touché ! ---
  const punished = target.state === 'dodge'; // en pleine esquive ratée
  // Coup fort déjà armé : un coup rapide ne l'arrête plus (sauf un contre)
  const tough =
    target.state === 'attack' && move.isNormal && !info.counter &&
    target.stateFrame >= (target.attack.move.toughFrom ?? Infinity) &&
    target.stateFrame <= target.attack.move.startup + target.attack.move.active;
  const counterDamage = info.counter
    ? (info.counter === 2 ? COUNTER.perfectDamage : COUNTER.damage) * attacker.char.defense.counterDamage
    : 1;
  const damage = Math.max(
    1,
    Math.round(
      move.damage *
        counterDamage *
        (attacker.exhausted && move.isNormal ? STAMINA.damage : 1) *
        (tough ? TOUGH.damage : 1) *
        (punished ? DODGE.punish : 1) *
        (finisher ? COMBO.finisherDamage * attacker.char.passive.comboBonus : 1) *
        attacker.char.stats.power *
        target.char.stats.defense,
    ),
  );
  target.health = Math.max(0, target.health - damage);
  target.hitFlash = 8;
  target.sinceHit = 0;
  target.counterTimer = 0; // touché : contre perdu
  target.react = bodyReaction(move, info.push, damage);
  target.reactFrame = 0;
  gainSuper(target, damage * METERS.superGainTaken);
  if (!info.isSuper) gainSuper(attacker, damage * METERS.superGainDealt * attacker.char.passive.superRate);

  // Coup encaissé sans broncher (charge « blindée », ou coup fort déjà armé)
  const armored =
    target.state === 'attack' && target.attack.move.armor && target.stateFrame <= target.attack.move.startup + target.attack.move.active;
  if ((armored || tough) && target.health > 0) return { ...fx, type: 'armor', hitstop: 5, combo: 0 };

  target.facing = move.throwBehind ? Math.atan2(dx, dz) + Math.PI : towardAttacker; // se tourne vers l'attaquant
  const ko = target.health <= 0;
  if (ko || knockdown || !target.onGround) {
    // Mise au sol : projeté en arrière (et en l'air).
    setState(target, ko ? 'ko' : 'knockdown');
    target.downTimer = 0;
    const force = finisher || ko ? Math.max(COMBO.finisherKnockback, move.knockback) : knockdown ? move.knockback : move.knockback * 2;
    push(target, dx, dz, force);
    target.vel.y = move.launch ?? 4;
    target.onGround = false;
    target.pos.y = Math.max(target.pos.y, 0.01);
    if (ko) return { ...fx, type: 'ko', hitstop: 14, combo: comboStep };
    return { ...fx, type: 'hit', hitstop: move.hitstop + 3, combo: comboStep };
  }

  if (move.dizzy) stun(target, move.dizzy, true);
  else stun(target, move.hitstun + (info.counter ? COUNTER.hitstunBonus : 0));
  push(target, dx, dz, move.knockback);
  return { ...fx, type: 'hit', hitstop: move.hitstop, combo: comboStep };
}

// Résout les coups des deux combattants EN MÊME TEMPS : si les deux se
// touchent à la même frame, les deux coups comptent (personne n'est avantagé).
export function resolveExchange(a, b) {
  const hitA = checkHit(a, b);
  const hitB = checkHit(b, a);
  return [hitA ? applyContact(b, hitA) : null, hitB ? applyContact(a, hitB) : null];
}

// Le coup arrive sur la cible : touchée, ou esquivé ?
function applyContact(target, info) {
  return info.dodged ? applyDodge(target, info) : applyHit(target, info);
}

// « Attaquant » neutre pour les dangers de l'arène (objets qui tombent).
const ENVIRONMENT = {
  char: { stats: { power: 1 }, passive: { superRate: 0 } },
  facing: 0,
  pos: { x: 0, y: 0, z: 0 },
  superMeter: 0,
};

// Un danger de l'arène touche un combattant (depuis le point « from »).
export function applyEnvironmentHit(target, from, spec) {
  if (!canBeHit(target)) return null;
  return applyHit(target, {
    attacker: ENVIRONMENT,
    move: spec,
    isSuper: true, // ne remplit pas de jauge
    comboStep: 0,
    lastOfRafale: false,
    from,
    block: target.state === 'block',
    blockFrame: 99,
    projectile: true, // (pas de contre, pas d'étourdissement de l'« attaquant »)
  });
}

// Pour les tests : un seul attaquant.
export function resolveAttack(attacker, target) {
  const hit = checkHit(attacker, target);
  return hit ? applyContact(target, hit) : null;
}

// --- Ondes (projectiles) ---------------------------------------------------

// Crée l'onde (ou les ondes, en éventail) lancée par un combattant.
// existing : les ondes déjà en jeu (pour limiter le nombre de pièges posés).
export function spawnProjectile(owner, spec, existing = []) {
  // Pièges : on retire le plus ancien si on en a déjà posé le maximum.
  if (spec.maxActive) {
    const mine = existing.filter((p) => p.owner === owner && p.spec === spec);
    mine.slice(0, Math.max(0, mine.length - spec.maxActive + 1)).forEach((p) => (p.dead = true));
  }
  const count = spec.count ?? 1;
  const list = [];
  for (let i = 0; i < count; i++) {
    const angle = owner.facing + (count > 1 ? (i - (count - 1) / 2) * spec.spread : 0);
    const dirX = Math.sin(angle);
    const dirZ = Math.cos(angle);
    const offset = spec.offset ?? 0.8;
    const x = owner.pos.x + dirX * offset;
    const z = owner.pos.z + dirZ * offset;
    list.push({
      owner,
      spec,
      x,
      z,
      y: (spec.speed === 0 ? 0 : owner.pos.y) + spec.height,
      prevX: x,
      prevZ: z,
      vx: dirX * spec.speed,
      vz: dirZ * spec.speed,
      dirX,
      dirZ,
      life: spec.life,
      age: 0,
      dead: false,
    });
  }
  return list;
}

// Fait avancer les ondes et vérifie si elles touchent. Renvoie les événements.
export function updateProjectiles(projectiles, fighters, dt) {
  const events = [];
  for (const p of projectiles) {
    p.prevX = p.x;
    p.prevZ = p.z;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.age++;
    // Boomerang : fait demi-tour à mi-parcours
    if (p.spec.boomerang && p.age === Math.floor(p.spec.life / 2)) {
      p.vx = -p.vx;
      p.vz = -p.vz;
      p.dodgedBy = null; // au retour, il faut l'esquiver à nouveau
    }
    if (p.dead || --p.life <= 0 || Math.abs(p.x) > ARENA_HALF_SIZE + 1 || Math.abs(p.z) > ARENA_HALF_SIZE + 1) {
      p.dead = true;
      continue;
    }
    if (p.spec.armDelay && p.age < p.spec.armDelay) continue; // piège pas encore actif
    for (const target of fighters) {
      if (target === p.owner || !canBeHit(target)) continue;
      if (p.spec.groundOnly && !target.onGround) continue; // on l'évite en sautant
      if (p.dodgedBy === target) continue; // déjà esquivée : elle finit de passer
      if (!touches({ x: p.x, y: p.y, z: p.z, radius: p.spec.radius }, target)) continue;
      if (isEvading(target, p.spec)) {
        p.dodgedBy = target;
        events.push({ event: applyDodge(target, { attacker: p.owner, move: p.spec, projectile: true }), attacker: p.owner });
        continue;
      }
      const event = applyHit(target, {
        attacker: p.owner,
        move: p.spec,
        isSuper: !!p.spec.big,
        comboStep: 0,
        lastOfRafale: false,
        from: { x: p.x - (p.vx || p.dirX), z: p.z - (p.vz || p.dirZ) },
        block: target.state === 'block',
        blockFrame: target.stateFrame,
        projectile: true,
      });
      p.dead = true;
      events.push({ event, attacker: p.owner });
      break;
    }
  }
  // On retire les ondes terminées.
  for (let i = projectiles.length - 1; i >= 0; i--) if (projectiles[i].dead) projectiles.splice(i, 1);
  return events;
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
