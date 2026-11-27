// L'ordinateur adversaire.
//
// Il joue avec exactement les mêmes commandes qu'un joueur humain (bouger,
// sauter, poing, pied, garde) : il ne triche pas. Ce qui change selon le
// niveau, c'est son temps de réaction, son agressivité et sa précision.
//
// Il fonctionne comme un petit cerveau qui, toutes les X frames, choisit un
// « plan » (s'approcher, attaquer, se protéger, reculer, tourner autour...),
// puis l'exécute jusqu'à la décision suivante.

export const DIFFICULTIES = {
  easy: {
    label: 'Stagiaire',
    reaction: 22, // frames entre deux décisions (et pour « voir » un coup arriver)
    aggression: 0.35, // envie d'attaquer quand il est à portée (0 à 1)
    idle: [55, 95], // pause entre deux attaques (frames, min-max)
    comboLength: [1, 2], // nombre de coups qu'il enchaîne (min-max)
    guard: 0.15, // envie de se protéger quand on est proche
    parry: 0.03, // chance de tenter une parade quand on l'attaque
    punish: 0.2, // chance de punir une erreur (coup raté, étourdi)
    sloppy: 0.25, // chance d'attaquer dans le vide (trop loin)
    dodge: 0.1, // chance de sauter par-dessus une attaque au ras du sol
    useSpecial: 0.15, // chance d'utiliser son coup spécial quand il est prêt et à bonne distance
    useSuper: 0.25, // pareil pour le super
  },
  medium: {
    label: 'Député',
    reaction: 12,
    aggression: 0.55,
    idle: [28, 55],
    comboLength: [2, 3],
    guard: 0.35,
    parry: 0.12,
    punish: 0.55,
    sloppy: 0.1,
    dodge: 0.4,
    useSpecial: 0.35,
    useSuper: 0.6,
  },
  hard: {
    label: 'Président',
    reaction: 6,
    aggression: 0.7,
    idle: [10, 28],
    comboLength: [3, 3],
    guard: 0.45,
    parry: 0.35,
    punish: 0.9,
    sloppy: 0,
    dodge: 0.7,
    useSpecial: 0.55,
    useSuper: 0.9,
  },
};

const PUNCH_RANGE = 1.75; // distance où le poing touche à coup sûr
const KICK_RANGE = 2.0;
const IDEAL_DISTANCE = 1.35; // distance où il aime se placer pour frapper

const EMPTY = {
  moveX: 0,
  moveZ: 0,
  jumpHeld: false,
  jumpPressed: false,
  punchPressed: false,
  kickPressed: false,
  guardHeld: false,
  confirmPressed: false,
};

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const chance = (p) => Math.random() < p;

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

  function chooseCombo(punishing) {
    const length = punishing ? Math.max(2, P.comboLength[1]) : randInt(...P.comboLength);
    const list = [];
    for (let i = 0; i < length; i++) {
      // Le dernier coup d'un combo complet est souvent un pied (plus de dégâts).
      const last = i === 2;
      list.push(last ? (chance(0.6) ? 'kick' : 'punch') : chance(0.75) ? 'punch' : 'kick');
    }
    return list;
  }

  function startCombo(punishing = false) {
    combo = chooseCombo(punishing);
    comboStarted = false;
    pressedDuring = null;
    idleTimer = randInt(...P.idle);
    plan = { type: 'combo', frames: 60 };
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

    // Une ouverture ! (adversaire étourdi ou qui a raté son coup)
    if (oppVulnerable && chance(P.punish)) {
      if (dist < PUNCH_RANGE) startCombo(true);
      else plan = { type: 'approach', frames: 20, thenAttack: true };
      return;
    }

    if (dist > KICK_RANGE + 0.3) {
      // Trop loin : on s'approche (parfois en tournant autour pour varier).
      if (chance(0.25)) plan = { type: 'strafe', frames: randInt(15, 35) };
      else plan = { type: 'approach', frames: randInt(20, 40), thenAttack: chance(P.aggression) };
      if (chance(P.sloppy)) startCombo(); // erreur de débutant : frappe dans le vide
      return;
    }

    // À portée : attaquer, se protéger, reculer ou tourner autour.
    const r = Math.random();
    if (idleTimer <= 0 && r < P.aggression) {
      if (dist < PUNCH_RANGE) startCombo();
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
    think(self, opp, projectiles = [], props = null) {
      const input = { ...EMPTY };
      const dx = opp.pos.x - self.pos.x;
      const dz = opp.pos.z - self.pos.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const toOpp = { x: dx / dist, z: dz / dist };

      if (idleTimer > 0) idleTimer--;

      // Sonné, au sol, K.O. : il ne contrôle rien, il oublie son plan.
      if (self.state === 'hitstun' || self.state === 'knockdown' || self.state === 'ko') {
        combo = [];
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

      // --- Réflexe : tentative de parade quand un coup adverse arrive ---
      if (opp.state === 'attack' && opp.attack !== lastSeenAttack && opp.stateFrame >= P.reaction / 3) {
        lastSeenAttack = opp.attack;
        const { move } = opp.attack;
        const framesBeforeImpact = move.startup - opp.stateFrame;
        const threatening = dist < move.reach + move.radius + 0.9;
        if (threatening && framesBeforeImpact >= 0 && combo.length === 0 && chance(P.parry)) {
          plan = { type: 'guard', frames: randInt(18, 30) };
          combo = [];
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
      if (--thinkTimer <= 0 || plan.frames <= 0) {
        decide(self, opp, dist);
        thinkTimer = Math.round(P.reaction * rand(0.7, 1.3));
        if (combo.length > 0) return input;
      }
      plan.frames--;

      // --- Exécution du plan ---
      switch (plan.type) {
        case 'approach':
          if (dist > IDEAL_DISTANCE) {
            input.moveX = toOpp.x;
            input.moveZ = toOpp.z;
          } else if (plan.thenAttack) {
            plan.thenAttack = false;
            startCombo();
          }
          break;
        case 'retreat': {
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
