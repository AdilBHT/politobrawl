// Règles de contact entre deux combattants : est-ce qu'un coup touche,
// est-il bloqué ou paré, qu'est-ce qui se passe quand il touche,
// les ondes (projectiles) et les corps qui se poussent.

import { FIGHTER_RADIUS, clampToArena, setState, angleDiff } from '../fighters/fighter.js';
import { COMBO, GUARD, METERS } from '../fighters/moves.js';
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

function touches(box, target) {
  const dh = Math.hypot(box.x - target.pos.x, box.z - target.pos.z);
  const yMin = target.pos.y + HURT_BOTTOM;
  const yMax = target.pos.y + HURT_TOP;
  const dy = box.y - Math.max(yMin, Math.min(yMax, box.y));
  return Math.hypot(dh, dy) < box.radius + FIGHTER_RADIUS;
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

// Est-ce que le coup de l'attaquant touche la cible à cette frame ?
// Renvoie les infos du coup (copiées, car l'attaquant peut être touché juste après).
function checkHit(attacker, target) {
  const box = getHitbox(attacker);
  if (!box) return null;
  const { attack } = attacker;
  if (!attackCanHit(attack, attacker.stateFrame) || !canBeHit(target)) return null;
  if (attack.move.groundOnly && !target.onGround) return null;
  if (!touches(box, target)) return null;
  attack.hasHit = true;
  attack.hitCount++;
  attack.lastHitFrame = attacker.stateFrame;
  return {
    attacker,
    move: attack.move,
    isSuper: attack.name === 'super',
    comboStep: attack.comboStep,
    lastOfRafale: attack.move.hits ? attack.hitCount >= attack.move.hits : false,
    from: { x: attacker.pos.x, z: attacker.pos.z },
    block: target.state === 'block',
    blockFrame: target.stateFrame,
    projectile: false,
  };
}

// Applique un coup qui a touché la cible.
// Renvoie { type, hitstop, combo } où type vaut :
// 'hit' (touché), 'block' (bloqué), 'parry' (parade parfaite),
// 'guardbreak' (garde cassée), 'armor' (encaissé sans broncher), 'ko'.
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
    heavy: knockdown || !move.isNormal,
  };
  target.shake = 6; // le perso touché tremble pendant la micro-pause

  // --- La cible est-elle en garde, face au coup ? ---
  const towardAttacker = Math.atan2(-dx, -dz);
  const facingHit =
    Math.abs(angleDiff(target.facing, towardAttacker)) < (GUARD.frontAngle * Math.PI) / 180;

  if (block && facingHit && !move.unblockable) {
    // Parade parfaite : garde levée juste avant l'impact -> l'attaquant est étourdi.
    const parryWindow = GUARD.parryWindow + target.char.passive.parryBonus;
    if (blockFrame <= parryWindow && target.blockstun === 0) {
      if (!info.projectile) stun(attacker, GUARD.parryStun, true);
      target.guardFlash = 12;
      target.parryFlash = true;
      return { ...fx, type: 'parry', hitstop: 10, combo: 0 };
    }
    // Coup final (ou coup qui casse la garde) : la garde est cassée.
    if (breaksGuard) {
      const dmg = Math.round(move.damage * GUARD.guardBreakDamage * attacker.char.stats.power);
      target.health = Math.max(0, target.health - dmg);
      stun(target, GUARD.guardBreakStun, true);
      push(target, dx, dz, move.knockback);
      target.hitFlash = 8;
      return { ...fx, type: 'guardbreak', hitstop: 8, combo: comboStep };
    }
    // Coup bloqué : pas de dégâts, juste un petit recul.
    target.blockstun = Math.round(move.hitstun * GUARD.blockstunRatio);
    push(target, dx, dz, move.knockback * GUARD.blockPushback);
    target.guardFlash = 8;
    target.parryFlash = false;
    gainSuper(target, METERS.superGainBlock * target.char.passive.blockSuperBonus);
    if (!info.isSuper) gainSuper(attacker, METERS.superGainBlock);
    return { ...fx, type: 'block', hitstop: Math.ceil(move.hitstop / 2), combo: 0 };
  }

  // --- Touché ! ---
  const damage = Math.max(
    1,
    Math.round(
      move.damage *
        (finisher ? COMBO.finisherDamage * attacker.char.passive.comboBonus : 1) *
        attacker.char.stats.power *
        target.char.stats.defense,
    ),
  );
  target.health = Math.max(0, target.health - damage);
  target.hitFlash = 8;
  target.sinceHit = 0;
  gainSuper(target, damage * METERS.superGainTaken);
  if (!info.isSuper) gainSuper(attacker, damage * METERS.superGainDealt * attacker.char.passive.superRate);

  // Coup encaissé sans broncher (charge « blindée »)
  const armored =
    target.state === 'attack' && target.attack.move.armor && target.stateFrame <= target.attack.move.startup + target.attack.move.active;
  if (armored && target.health > 0) return { ...fx, type: 'armor', hitstop: 5, combo: 0 };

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
  else stun(target, move.hitstun);
  push(target, dx, dz, move.knockback);
  return { ...fx, type: 'hit', hitstop: move.hitstop, combo: comboStep };
}

// Résout les coups des deux combattants EN MÊME TEMPS : si les deux se
// touchent à la même frame, les deux coups comptent (personne n'est avantagé).
export function resolveExchange(a, b) {
  const hitA = checkHit(a, b);
  const hitB = checkHit(b, a);
  return [hitA ? applyHit(b, hitA) : null, hitB ? applyHit(a, hitB) : null];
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
  return hit ? applyHit(target, hit) : null;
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
    }
    if (p.dead || --p.life <= 0 || Math.abs(p.x) > ARENA_HALF_SIZE + 1 || Math.abs(p.z) > ARENA_HALF_SIZE + 1) {
      p.dead = true;
      continue;
    }
    if (p.spec.armDelay && p.age < p.spec.armDelay) continue; // piège pas encore actif
    for (const target of fighters) {
      if (target === p.owner || !canBeHit(target)) continue;
      if (p.spec.groundOnly && !target.onGround) continue; // on l'évite en sautant
      if (!touches({ x: p.x, y: p.y, z: p.z, radius: p.spec.radius }, target)) continue;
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
