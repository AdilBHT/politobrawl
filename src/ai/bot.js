// L'ordinateur adversaire.
//
// Il joue avec exactement les mêmes commandes qu'un joueur humain (bouger,
// sauter, poing, pied, garde) : il ne triche pas. Ce qui change selon le
// niveau, c'est son temps de réaction, son agressivité et sa précision.
//
// Il fonctionne comme un petit cerveau qui, toutes les X frames, choisit un
// « plan » (s'approcher, attaquer, se protéger, reculer, tourner autour...),
// puis l'exécute jusqu'à la décision suivante.

import { FEINT, HOLD, STAMINA, dodgeOpensAt } from '../fighters/moves.js';

export const DIFFICULTIES = {
  easy: {
    label: 'Stagiaire',
    reaction: 22, // frames entre deux décisions (et pour « voir » un coup arriver)
    aggression: 0.35, // envie d'attaquer quand il est à portée (0 à 1)
    heavyDelay: 12, // frames en plus pour armer ses coups forts (et autant de temps en plus pour les esquiver)
    cueSound: true, // un petit son aide le joueur à esquiver au bon moment
    idle: [75, 125], // pause entre deux attaques (frames, min-max)
    comboLength: [1, 1], // nombre de coups qu'il enchaîne (min-max)
    guard: 0.15, // envie de se protéger quand on est proche
    parry: 0.03, // chance de tenter une parade quand on l'attaque
    punish: 0.1, // chance de punir une erreur (coup raté, étourdi)
    sloppy: 0.12, // chance d'attaquer dans le vide (trop loin)
    dodge: 0.1, // chance de sauter par-dessus une attaque au ras du sol
    useSpecial: 0.15, // chance d'utiliser son coup spécial quand il est prêt et à bonne distance
    useSuper: 0.25, // pareil pour le super
    heavy: 0.75, // part de ses attaques qui sont des coups forts
    slip: 0.15, // chance d'esquiver un coup qu'il a eu le temps de voir
    slipError: 0.8, // ... et de ne pas choisir la bonne direction (donc pas de contre)
    counter: 0.3, // chance de contrer après avoir esquivé
    feint: 0, // part de ses coups forts qui sont des feintes (face à quelqu'un qui esquive 1 fois sur 2)
    patience: 0, // face à quelqu'un qui tape sans arrêt : chance de reculer pour le laisser s'épuiser
    rest: 10, // en dessous de cette endurance, il arrête d'attaquer pour souffler
    stand: 0, // attaqué de près : chance de répondre par des coups rapides au lieu de reculer
    learn: 0, // face à quelqu'un qui commence toujours par des coups rapides : tente plus de parades
    slipLead: [2, 40], // esquive lancée X frames avant l'impact (trop tôt = ratée)
  },
  medium: {
    label: 'Député',
    reaction: 12,
    aggression: 0.55,
    heavyDelay: 6, // calé sur un vrai joueur (environ 1 esquive sur 2)
    idle: [40, 72],
    comboLength: [1, 3],
    guard: 0.35,
    parry: 0.05,
    punish: 0.4,
    sloppy: 0.05,
    dodge: 0.4,
    useSpecial: 0.35,
    useSuper: 0.6,
    heavy: 0.7,
    slip: 0.62,
    slipError: 0.5,
    counter: 0.6,
    feint: 0.1,
    patience: 0.3,
    rest: 16,
    stand: 0.05,
    learn: 0.05,
    slipLead: [3, 32],
  },
  hard: {
    label: 'Président',
    reaction: 6,
    aggression: 0.7,
    heavyDelay: 0,
    idle: [16, 38],
    comboLength: [2, 3],
    guard: 0.45,
    parry: 0.05, // (en plus de ce qu'il apprend, voir learn)
    punish: 0.8,
    sloppy: 0,
    dodge: 0.7,
    useSpecial: 0.55,
    useSuper: 0.9,
    heavy: 0.65,
    slip: 0.75,
    slipError: 0.2,
    counter: 0.9,
    feint: 0.22,
    patience: 0.6,
    rest: 18,
    stand: 0.2,
    learn: 0.1,
    slipLead: [4, 22],
  },
};

const PUNCH_RANGE = 1.75; // distance où le poing touche à coup sûr
const KICK_RANGE = 2.0;
const IDEAL_DISTANCE = 1.35; // distance où il aime se placer pour frapper
const HEAVY_RANGE = 2.75; // il arme ses coups forts d'aussi loin (il avance ensuite) : on les voit venir
const DODGE_PUNISH_FROM = 8; // après une feinte, il frappe dès que l'esquive ne protège plus des coups rapides
const READABLE = 12; // il n'esquive que les coups assez lents pour être vus (frames de préparation)

const EMPTY = {
  moveX: 0,
  moveZ: 0,
  jumpHeld: false,
  jumpPressed: false,
  dodgePressed: false,
  punchPressed: false,
  punchHeld: false,
  kickPressed: false,
  kickHeld: false,
  guardHeld: false,
  confirmPressed: false,
};

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const chance = (p) => Math.random() < p;

// À quelle frame annuler ce coup fort ? Après l'élan, quand l'adversaire est tenté d'esquiver.
export function planFeint(move) {
  return randInt(dodgeOpensAt(move) + 4, move.startup - FEINT.last - 1);
}

export function createBot(level = 'medium') {
  const P = DIFFICULTIES[level];
  let plan = { type: 'wait', frames: 30 };
  let thinkTimer = 0;
  let idleTimer = randInt(...P.idle);
  let combo = []; // coups restant à enchaîner
  let comboStarted = false;
  let pressedDuring = null;
  let lastSeenAttack = null; // pour ne réagir qu'une fois à chaque coup adverse
  let strafeSide = 1;
  let pressNext = null; // 'special' ou 'super' à lancer dès que possible
  let lastDodged = null; // dernière attaque au sol déjà « vue » (on ne tente qu'une fois)
  let jumpHold = 0;
  let heavy = null; // { button, frames, pressed } : coup fort en préparation
  let slip = null; // { attack, lead, x, z } : esquive prévue
  let lastJudged = null; // dernier coup lent déjà « vu » (il ne choisit qu'une fois)
  let ownHeavy = null; // son dernier coup fort (il décide une seule fois s'il feinte)
  let feintAt = null; // frame où il annule son coup fort
  let dodgeHabit = 0.5; // l'adversaire esquive-t-il souvent ? (0 = jamais, 1 = toujours)
  let dodgeSeen = false; // a-t-il esquivé pendant ce coup fort ?
  let baitFrames = 0; // après une feinte : temps pour punir l'adversaire qui a esquivé
  let resting = false; // il souffle pour récupérer de l'endurance
  let counterSeen = false; // a déjà décidé quoi faire de son contre
  let quickHabit = 0; // l'adversaire l'ouvre-t-il toujours avec des coups rapides ? (0 à 1)
  let lastOpener = null; // dernier premier coup reçu, ou dernier coup fort vu (compté une fois)

  // Retient comment l'adversaire attaque. Un coup fort le fait douter : il faut varier !
  function watchHabits(self, opp) {
    const attack = opp.state === 'attack' ? opp.attack : null;
    if (!attack || attack === lastOpener) return;
    if (attack.move.isHeavy) {
      lastOpener = attack;
      quickHabit *= 0.6;
    } else if (attack.move.isNormal && attack.comboStep === 1 && !attack.counter && attack.hasHit && self.state === 'hitstun') {
      lastOpener = attack;
      quickHabit += (1 - quickHabit) * 0.25;
    }
  }

  function chooseCombo(punishing) {
    const length = punishing ? P.comboLength[1] : randInt(...P.comboLength);
    const list = [];
    for (let i = 0; i < length; i++) {
      // Le dernier coup d'un combo complet est souvent un pied (plus de dégâts).
      const last = i === 2;
      list.push(last ? (chance(0.6) ? 'kick' : 'punch') : chance(0.75) ? 'punch' : 'kick');
    }
    return list;
  }

  function startHeavy() {
    heavy = { button: chance(0.55) ? 'punch' : 'kick', frames: HOLD.frames + 4, pressed: false };
    idleTimer = randInt(...P.idle);
    plan = { type: 'wait', frames: 10 };
  }

  function startCombo(punishing = false, opponentGuards = false, pressed = false) {
    // De près, il recule d'abord d'un pas pour armer son coup fort : on le voit
    // venir, et on ne peut pas l'interrompre facilement.
    // (attaqué de près, reculer sans se protéger offre un combo : il peut riposter)
    const stand = pressed && chance(P.stand);
    if (!punishing && !stand && chance(opponentGuards ? Math.max(0.8, P.heavy) : P.heavy)) {
      plan = { type: 'retreat', frames: 14, thenHeavy: true };
      idleTimer = 0;
      return;
    }
    combo = chooseCombo(punishing);
    comboStarted = false;
    pressedDuring = null;
    idleTimer = randInt(...P.idle);
    plan = { type: 'combo', frames: 60 };
  }

  // Prévoit une esquive : quand appuyer, et dans quelle direction (pour contrer).
  function planSlip(attack, toOpp) {
    const side = attack.arm ? -attack.arm : chance(0.5) ? 1 : -1; // côté extérieur du bras
    let dir = {
      side: [toOpp.z * side, -toOpp.x * side], // (la gauche, par rapport à l'adversaire)
      duck: [toOpp.x, toOpp.z],
      back: [-toOpp.x, -toOpp.z],
    }[attack.move.evade];
    if (chance(P.slipError)) dir = [0, 0]; // il esquive sans choisir de direction
    slip = { attack, lead: randInt(...P.slipLead), x: dir[0], z: dir[1] };
  }

  // Choisit un nouveau plan selon la situation.
  function decide(self, opp, dist) {
    const oppMove = opp.state === 'attack' ? opp.attack.move : null;
    const oppWhiffed =
      oppMove && !opp.attack.hasHit && opp.stateFrame > oppMove.startup + oppMove.active;
    const oppVulnerable = (opp.state === 'hitstun' && opp.dizzy) || oppWhiffed;

    // L'adversaire est au sol ou invincible : inutile d'attaquer, on se replace.
    if (opp.state === 'knockdown' || opp.invuln > 0) {
      plan = { type: dist < 2.2 ? 'retreat' : 'strafe', frames: randInt(15, 30) };
      return;
    }

    // Coup spécial / super : prêts et à la bonne distance ?
    const inRange = (move) => dist >= move.aiRange[0] && dist <= move.aiRange[1];
    if (self.superMeter >= 100 && inRange(self.char.super.move) && chance(oppVulnerable ? 1 : P.useSuper)) {
      pressNext = 'super';
      return;
    }
    if (self.special >= 1 && inRange(self.char.special.move) && chance(P.useSpecial)) {
      pressNext = 'special';
      return;
    }

    // Fatigué : il prend ses distances pour souffler (sauf belle occasion)
    if (self.exhausted || self.stamina < P.rest) resting = true;
    else if (self.stamina > P.rest + 30) resting = false;
    if (resting && !oppVulnerable) {
      plan = { type: dist < 2.8 ? 'retreat' : 'strafe', frames: randInt(18, 32) };
      return;
    }

    // Il tape sans arrêt : on recule et on le laisse se fatiguer
    if (opp.flurry > STAMINA.flurryFree && !opp.exhausted && dist < 2.6 && chance(P.patience)) {
      if (dist < PUNCH_RANGE && chance(P.stand)) startCombo(true);
      else plan = { type: 'retreat', frames: randInt(14, 24) };
      return;
    }
    // Il est à bout de souffle : c'est le moment d'attaquer
    if (opp.exhausted && chance(P.patience)) idleTimer = 0;

    // Une ouverture ! (adversaire étourdi ou qui a raté son coup)
    if (oppVulnerable && chance(P.punish)) {
      if (dist < PUNCH_RANGE) startCombo(true);
      else plan = { type: 'approach', frames: 20, thenAttack: true };
      return;
    }

    if (dist > KICK_RANGE + 0.3) {
      // À mi-distance : il arme souvent un coup fort, puis avance
      if (idleTimer <= 0 && dist < HEAVY_RANGE && chance(P.heavy)) {
        startHeavy();
        return;
      }
      // Trop loin : on s'approche (parfois en tournant autour pour varier).
      if (chance(0.25)) plan = { type: 'strafe', frames: randInt(15, 35) };
      else plan = { type: 'approach', frames: randInt(20, 40), thenAttack: chance(P.aggression) };
      if (chance(P.sloppy)) startCombo(); // erreur de débutant : frappe dans le vide
      return;
    }

    // À portée : attaquer, se protéger, reculer ou tourner autour.
    // (il attaque plus volontiers un adversaire à bout de souffle)
    const r = Math.random() * (opp.exhausted ? 0.7 : 1);
    if (idleTimer <= 0 && r < P.aggression) {
      if (dist < PUNCH_RANGE) startCombo(false, opp.state === 'block' && opp.stateFrame > P.reaction, opp.flurry > 0);
      else plan = { type: 'approach', frames: 15, thenAttack: true };
    } else if (r < P.aggression + P.guard) {
      plan = { type: 'guard', frames: randInt(20, 45) };
    } else if (r < P.aggression + P.guard + 0.15) {
      plan = { type: 'retreat', frames: randInt(12, 25) };
    } else {
      strafeSide = chance(0.5) ? 1 : -1;
      plan = { type: 'strafe', frames: randInt(15, 30) };
    }
  }

  return {
    level,
    label: P.label,
    heavyDelay: P.heavyDelay,
    think(self, opp, projectiles = [], props = null) {
      const input = { ...EMPTY };
      const dx = opp.pos.x - self.pos.x;
      const dz = opp.pos.z - self.pos.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const toOpp = { x: dx / dist, z: dz / dist };

      if (idleTimer > 0) idleTimer--;
      watchHabits(self, opp);

      // --- Feinte : il annule parfois son coup fort après s'être élancé ---
      if (self.state === 'attack' && self.attack.move.isHeavy) {
        if (self.attack !== ownHeavy) {
          // Il retient si l'adversaire a esquivé le coup fort précédent : feinter
          // quelqu'un qui n'esquive jamais ne sert à rien
          if (ownHeavy) dodgeHabit += ((dodgeSeen ? 1 : 0) - dodgeHabit) * 0.35;
          ownHeavy = self.attack;
          dodgeSeen = false;
          feintAt = FEINT.enabled && chance(P.feint * 2 * dodgeHabit) && self.stamina > STAMINA.feint * 2 ? planFeint(self.attack.move) : null;
        }
        if (opp.state === 'dodge') dodgeSeen = true;
        if (feintAt !== null && self.stateFrame >= feintAt) {
          input.guardHeld = true;
          heavy = null;
          feintAt = null;
          baitFrames = 30;
          return input;
        }
        // Sinon il va au bout de son coup : se mettre en garde maintenant l'annulerait
        heavy = null;
        return input;
      }
      if (baitFrames > 0) {
        baitFrames--;
        // L'adversaire a esquivé pour rien : il est bientôt à découvert
        if (opp.state === 'dodge' && opp.stateFrame >= DODGE_PUNISH_FROM && self.state !== 'attack' && dist < KICK_RANGE) {
          baitFrames = 0;
          if (chance(P.punish)) startCombo(true);
        }
      }

      // Sonné, au sol, K.O. : il ne contrôle rien, il oublie son plan.
      if (self.state === 'hitstun' || self.state === 'knockdown' || self.state === 'ko') {
        combo = [];
        heavy = null;
        slip = null;
        pressNext = null;
        plan = { type: 'wait', frames: 0 };
        thinkTimer = 0;
        // En se relevant d'une série de coups, il pense parfois à se protéger.
        if (self.state === 'hitstun' && !self.dizzy && chance(P.guard * 0.1)) {
          plan = { type: 'guard', frames: randInt(15, 30) };
        }
        return input;
      }

      // --- Réflexe : sortir d'un cercle rouge (un objet va tomber) ---
      if (self.state === 'free' && props) {
        const danger = props.hazards.find((h) => Math.hypot(h.x - self.pos.x, h.z - self.pos.z) < h.radius + 0.7);
        if (danger && chance(0.4 + P.dodge * 0.6)) {
          let ax = self.pos.x - danger.x;
          let az = self.pos.z - danger.z;
          const len = Math.hypot(ax, az) || 1;
          input.moveX = ax / len;
          input.moveZ = az / len;
          return input;
        }
      }

      // --- Réflexe : sauter par-dessus une attaque au ras du sol ---
      // (onde de choc au sol, vague, piège... on ne peut les éviter qu'en sautant)
      if (self.state === 'free' && self.onGround) {
        const groundThreat =
          (opp.state === 'attack' && opp.attack.move.groundOnly && opp.attack !== lastDodged &&
            opp.stateFrame >= opp.attack.move.startup - 6 && dist < opp.attack.move.radius + 1.5) ||
          projectiles.some(
            (p) => p.owner === opp && p.spec.groundOnly && p.spec.speed > 0 && p !== lastDodged &&
              Math.hypot(p.x - self.pos.x, p.z - self.pos.z) < p.spec.radius + 2.2,
          );
        if (groundThreat) {
          const threat = opp.state === 'attack' && opp.attack.move.groundOnly ? opp.attack : projectiles.find((p) => p.owner === opp && p.spec.groundOnly);
          if (threat !== lastDodged) {
            lastDodged = threat;
            if (chance(P.dodge)) {
              input.jumpPressed = true;
              input.jumpHeld = true;
              jumpHold = 20;
              return input;
            }
          }
        }
      }
      if (jumpHold > 0) {
        jumpHold--;
        input.jumpHeld = true; // garde la touche appuyée pour un grand saut
      }

      // --- Réflexe : esquiver un coup qu'il a eu le temps de voir ---
      const attack = opp.state === 'attack' ? opp.attack : null;
      const canDodge = (self.state === 'free' || self.state === 'block') && self.onGround;
      if (
        attack && attack !== lastJudged && attack.move.evade && attack.move.startup >= READABLE &&
        opp.stateFrame >= P.reaction && opp.stateFrame <= attack.move.startup && canDodge
      ) {
        lastJudged = attack;
        const { move } = attack;
        const dash = move.dash ? ((move.dash.to - move.dash.from) * move.dash.speed) / 60 : 0;
        if (dist < move.reach + move.radius + dash + 0.7 && combo.length === 0 && !heavy && chance(P.slip)) planSlip(attack, toOpp);
      }
      if (slip) {
        if (attack !== slip.attack || !canDodge) slip = null;
        else {
          if (opp.stateFrame >= slip.attack.move.startup + 1 - slip.lead) {
            input.dodgePressed = true;
            input.moveX = slip.x;
            input.moveZ = slip.z;
          }
          return input;
        }
      }
      // Onde qui arrive droit sur lui : il peut aussi l'esquiver
      const wave = projectiles.find(
        (p) => p.owner === opp && p.spec.evade === 'side' && p !== lastJudged &&
          Math.hypot(p.x - self.pos.x, p.z - self.pos.z) < p.spec.radius + 0.5 + p.spec.speed * 0.12,
      );
      if (wave && canDodge && combo.length === 0 && !heavy) {
        lastJudged = wave;
        if (chance(P.slip)) {
          const side = chance(0.5) ? 1 : -1;
          input.dodgePressed = true;
          input.moveX = toOpp.z * side;
          input.moveZ = -toOpp.x * side;
          return input;
        }
      }

      // --- Il vient d'esquiver : il contre-attaque ---
      if (self.counterTimer === 0) counterSeen = false;
      else if (!counterSeen) {
        counterSeen = true;
        if (dist < KICK_RANGE + 0.4 && chance(P.counter)) {
          heavy = null;
          startCombo(true);
        }
      }

      // --- Coup fort : il garde le bouton appuyé ---
      if (heavy) {
        if (!heavy.pressed) {
          if (self.state === 'free' && self.onGround) {
            input[`${heavy.button}Pressed`] = true;
            heavy.pressed = true;
          } else if (self.state !== 'attack') heavy = null;
        }
        if (heavy?.pressed) {
          input[`${heavy.button}Held`] = true;
          if (--heavy.frames <= 0) heavy = null;
        }
        return input;
      }

      // --- Réflexe : tentative de parade quand un coup adverse arrive ---
      if (opp.state === 'attack' && opp.attack !== lastSeenAttack && opp.stateFrame >= P.reaction / 3) {
        lastSeenAttack = opp.attack;
        const { move } = opp.attack;
        const framesBeforeImpact = move.startup - opp.stateFrame;
        const threatening = dist < move.reach + move.radius + 0.9;
        // (un coup fort ne se pare pas : il essaie au moins de le bloquer)
        if (threatening && framesBeforeImpact >= 0 && combo.length === 0 && chance(move.isHeavy ? P.guard : P.parry + P.learn * quickHabit)) {
          plan = { type: 'guard', frames: randInt(18, 30) };
          combo = [];
          thinkTimer = plan.frames; // il s'y tient : sinon sa prochaine décision l'annulait avant l'impact
        }
      }

      // --- Lancer le spécial / super décidé ---
      if (pressNext) {
        if (self.state === 'free') {
          input[`${pressNext}Pressed`] = true;
          pressNext = null;
        } else if (self.state !== 'attack') {
          pressNext = null;
        }
        return input;
      }

      // --- Exécution d'un combo ---
      if (combo.length > 0) {
        const press = () => {
          input[`${combo.shift()}Pressed`] = true;
          pressedDuring = self.attack; // pour ne pas appuyer deux fois pendant le même coup
        };
        if (!comboStarted) {
          if (self.state === 'free') {
            press();
            comboStarted = true;
          }
        } else if (self.state === 'attack' && self.attack !== pressedDuring && self.attack.hasHit) {
          press(); // le coup a touché : on enchaîne
        } else if (self.state === 'free') {
          // Le coup précédent a raté. Un bon joueur arrête là, un débutant continue.
          if (P.punish > 0.5) combo = [];
          else press();
        } else if (self.state !== 'attack') {
          combo = []; // en garde, etc. : combo abandonné
        }
        return input;
      }

      // --- Nouvelle décision ? ---
      // (il ne change pas d'avis pendant qu'il recule pour armer son coup)
      if ((--thinkTimer <= 0 && !plan.thenHeavy) || plan.frames <= 0) {
        decide(self, opp, dist);
        thinkTimer = Math.round(P.reaction * rand(0.7, 1.3));
        if (combo.length > 0 || heavy) return input;
      }
      plan.frames--;

      // --- Exécution du plan ---
      switch (plan.type) {
        case 'approach':
          // Il arrive pour attaquer : c'est souvent un coup fort, armé d'un peu plus loin
          if (plan.thenAttack && plan.heavy === undefined && dist < HEAVY_RANGE) {
            plan.heavy = idleTimer <= 0 && chance(P.heavy);
            if (plan.heavy) {
              startHeavy();
              return input;
            }
          }
          if (dist > IDEAL_DISTANCE) {
            input.moveX = toOpp.x;
            input.moveZ = toOpp.z;
          } else if (plan.thenAttack) {
            plan.thenAttack = false;
            startCombo();
          }
          break;
        case 'retreat': {
          if (plan.thenHeavy && (plan.frames <= 1 || dist > 2.1) && self.state === 'free') {
            startHeavy();
            return input;
          }
          // Recule, mais en évitant de se coincer contre les cordes.
          const awayX = -toOpp.x - self.pos.x * 0.08;
          const awayZ = -toOpp.z - self.pos.z * 0.08;
          input.moveX = awayX;
          input.moveZ = awayZ;
          break;
        }
        case 'strafe':
          // Tourne autour de l'adversaire en gardant la distance.
          input.moveX = -toOpp.z * strafeSide + toOpp.x * (dist - IDEAL_DISTANCE - 0.4) * 0.5;
          input.moveZ = toOpp.x * strafeSide + toOpp.z * (dist - IDEAL_DISTANCE - 0.4) * 0.5;
          break;
        case 'guard':
          input.guardHeld = true;
          // Après avoir bloqué un coup, il contre-attaque si l'adversaire est à découvert.
          if (self.state === 'block' && self.blockstun === 0 && opp.state === 'attack' && dist < PUNCH_RANGE) {
            const m = opp.attack.move;
            if (opp.stateFrame > m.startup + m.active && chance(P.punish * 0.5)) {
              input.guardHeld = false;
              startCombo(true);
            }
          }
          break;
        default:
          break;
      }
      return input;
    },
  };
}
