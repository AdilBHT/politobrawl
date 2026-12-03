// Fiche des coups. Les durées sont en « frames » (1 frame = 1/60 s).
//
// Un coup se déroule en 3 phases :
//   - startup  (préparation) : on arme le coup, il ne touche pas encore
//   - active   (impact)      : le coup peut toucher pendant ces frames
//   - recovery (récupération): on revient en garde, on ne peut rien faire
// Deux familles de coups :
//   - coups RAPIDES (appui court) : trop rapides pour être esquivés par réflexe,
//     il faut les bloquer (ou les deviner) ;
//   - coups FORTS (appui long) : le perso arme son coup, on a le temps de le voir
//     et d'esquiver. La parade parfaite ne marche pas contre eux.
//
// Esquive : le bon MOMENT fait éviter le coup, la bonne DIRECTION donne un contre.
// evade = la direction qui donne le contre (null = coup impossible à esquiver :
// il faut sauter ou s'écarter) :
//   'side' (gauche ou droite), 'duck' (se baisser), 'back' (reculer le buste)

export const MOVES = {
  punch: {
    isNormal: true, // coup de base (compte dans les combos)
    anim: 'punch',
    evade: 'side',
    heavy: 'heavyPunch', // le coup fort obtenu en gardant le bouton appuyé
    startup: 7,
    active: 3,
    recovery: 9,
    damage: 5, // points de vie retirés (sur 100)
    reach: 0.95, // distance devant le perso où se trouve la zone de frappe (m)
    height: 1.3, // hauteur de la zone de frappe (m) : visage / torse
    radius: 0.45, // taille de la zone de frappe (m)
    knockback: 1.4, // petit recul (pour pouvoir enchaîner le coup suivant)
    hitstun: 16, // frames pendant lesquelles l'adversaire est sonné
    hitstop: 4, // micro-pause à l'impact (rend le coup « lourd »)
    lunge: 2, // petit élan vers l'avant au moment de frapper
    launch: 3, // (coup final) hauteur de la projection
  },
  kick: {
    isNormal: true,
    anim: 'kick',
    evade: 'back',
    legs: true, // vise les jambes : on peut aussi sauter par-dessus
    heavy: 'heavyKick',
    startup: 10,
    active: 4,
    recovery: 15,
    damage: 8,
    reach: 1.15,
    height: 0.75, // jambes / ventre
    radius: 0.55,
    knockback: 3,
    hitstun: 22,
    hitstop: 6,
    lunge: 3,
    launch: 7,
  },
  // Poing fort : une grosse droite (ou gauche) bien droite -> esquive sur le côté
  heavyPunch: {
    anim: 'heavyPunch',
    evade: 'side',
    isHeavy: true,
    startup: 27, // on peut l'esquiver dès qu'il l'arme (pas de temps mort)
    active: 4,
    recovery: 24,
    track: 19, // pendant ces frames, il suit encore l'adversaire des yeux...
    stalk: 2.4, // ... et avance vers lui (m/s)
    toughFrom: 6, // ensuite, les coups rapides ne l'arrêtent plus : il faut esquiver !
    damage: 20, // dangereux, mais on le voit venir
    reach: 1.05,
    height: 1.3,
    radius: 0.5,
    dash: { from: 22, to: 29, speed: 8 },
    knockback: 8,
    hitstun: 34,
    hitstop: 9,
    launch: 4,
  },
  // Pied fort : grand coup de pied circulaire, en hauteur -> on se baisse
  heavyKick: {
    anim: 'heavyKick',
    evade: 'duck',
    isHeavy: true,
    startup: 25,
    active: 6,
    recovery: 25,
    track: 17,
    stalk: 2.4,
    toughFrom: 6,
    damage: 18,
    reach: 0.85,
    height: 1.4,
    radius: 0.85, // balaie large
    dash: { from: 19, to: 26, speed: 6 },
    knockdown: true,
    knockback: 8,
    hitstun: 30,
    hitstop: 10,
    launch: 5,
  },
};

// Plusieurs gestes pour un même coup de pied (jamais le même deux fois de suite).
// Seul le dessin change : dégâts, portée, vitesse et esquive restent les mêmes.
//   direct = tout droit, pied en avant     low  = circulaire, dans les jambes
//   round  = grand circulaire en hauteur   jump = sauté, pied en avant
//   spin   = retourné : il tourne le dos et frappe du talon
export const KICK_STYLES = {
  kick: ['direct', 'low', 'spin'],
  heavyKick: ['round', 'spin', 'jump'],
};

// Appui court ou appui long ?
// Le perso commence à armer son coup, puis attend (très peu) de savoir si on
// relâche le bouton : relâché = coup rapide, toujours appuyé = coup fort.
export const HOLD = {
  waitFrame: 3, // le coup rapide attend ici tant que le bouton est appuyé
  frames: 10, // appuyé depuis 10 frames (0,17 s) : c'est un coup fort
};

// Un coup fort armé encaisse les coups rapides : il prend moins de dégâts et continue
export const TOUGH = { damage: 0.4 };

// Esquive : un seul bouton. La direction tenue compte, par rapport à l'adversaire :
//   gauche / droite -> on penche le buste ; vers lui -> on se baisse ;
//   à l'opposé (ou sans direction) -> on recule le buste.
export const DODGE = {
  protect: 28, // frames pendant lesquelles on évite les coups (forts, spéciaux, supers, ondes)
  protectQuick: 12, // ... et les coups rapides (beaucoup plus court : il faut les deviner)
  slowRatio: 1, // tout le temps en plus pour voir venir un coup est aussi du temps pour l'esquiver
  perfect: 12, // coup évité moins de 12 frames (0,2 s) après l'appui = esquive parfaite
  total: 44, // durée totale : après la protection, on est à découvert
  steer: 6, // on peut encore donner la direction juste après l'appui (frames)
  moveFrames: 9, // petit déplacement au début de l'esquive
  sideSpeed: 3.2, // (m/s)
  backSpeed: 3.2,
  stillSpeed: 0.8, // sans direction : à peine un pas en arrière (pour ne pas finir dans un coin)
  duckSpeed: 1.5,
  margin: 0.9, // un coup qui passe à moins de 90 cm compte aussi comme esquivé (m)
  punish: 1.25, // touché en pleine esquive (ratée) : 25 % de dégâts en plus
  tiredFrames: 35, // ré-esquiver trop vite après une esquive ratée...
  tiredProtect: 8, // ... protège beaucoup moins longtemps (et jamais parfaite)
  superGain: 4, // jauge super gagnée en esquivant
};

// Contre : après une bonne esquive, le prochain poing ou pied rapide est renforcé
// s'il a été évité dans la bonne direction (pour un poing : du côté EXTÉRIEUR du bras).
export const COUNTER = {
  frames: 45, // temps pour lancer son contre (0,75 s)
  damage: 1.4, // dégâts du contre
  perfectDamage: 1.8, // ... après une esquive parfaite
  skip: 4, // le contre part plus vite (frames de préparation en moins)
  hitstunBonus: 8, // l'adversaire reste sonné plus longtemps
  perfectLag: 12, // esquive parfaite : l'attaquant met plus de temps à se remettre
  slowmo: 33, // ... et court ralenti (frames)
};

// Combos : 3 coups enchaînés (poing ou pied, dans n'importe quel ordre).
// Pour enchaîner, il faut appuyer sur le coup suivant pendant que le précédent
// touche (ou est bloqué). Le 3ᵉ coup est le « coup final ».
export const COMBO = {
  maxSteps: 3,
  finisherDamage: 1.4, // le coup final fait 40 % de dégâts en plus
  finisherKnockback: 10, // et projette l'adversaire au loin, au sol
};

// Garde
export const GUARD = {
  parryWindow: 8, // frames après avoir levé la garde où un coup reçu = parade parfaite (sauf coups forts)
  parryStun: 45, // l'attaquant est étourdi pendant 45 frames après une parade
  blockstunRatio: 0.6, // un coup bloqué fige le défenseur moins longtemps qu'un coup reçu
  blockPushback: 0.5, // un coup bloqué repousse deux fois moins
  guardBreakStun: 40, // garde cassée par un coup final : étourdi 40 frames
  guardBreakDamage: 0.3, // et prend 30 % des dégâts du coup
  heavyChip: 0.25, // un coup FORT bloqué fait quand même 25 % de ses dégâts (sans mettre K.O.)
  frontAngle: 110, // la garde protège sur 110° de chaque côté (pas dans le dos)
};

// Endurance : une seule jauge pour les coups, les esquives ratées et la garde.
// À zéro, on est « à bout de souffle » : plus lent, coups plus faibles, pas de coup fort.
// Règle d'or : esquiver au bon moment marche TOUJOURS, même à bout de souffle.
export const STAMINA = {
  max: 100,
  // Ce que ça coûte
  quick: 8, // poing ou pied rapide (un contre est gratuit)...
  flurryFree: 3, // ... les 3 premiers d'affilée sont à ce prix (un combo)...
  flurryStep: 4, // ... puis chaque coup sans pause coûte 4 de plus que le précédent
  flurryReset: 40, // frames de pause pour repartir au prix normal
  heavy: 22, // coup fort
  feint: 6, // annuler un coup fort (en plus de son prix)
  dodge: 12, // esquive (remboursée si elle réussit)
  blockQuick: 8, // bloquer un coup rapide
  blockHeavy: 30, // bloquer un coup fort
  blockOther: 20, // bloquer un spécial, un super ou une onde
  // Ce que ça rapporte
  perfectGain: 15, // esquive parfaite
  parryGain: 10, // parade parfaite
  regen: 24, // par seconde, quand on souffle (jamais en garde : il faut baisser les mains)
  delay: 30, // frames sans dépense avant que ça remonte
  // À bout de souffle
  recover: 35, // fini quand on est remonté à 35
  speed: 0.7, // vitesse de déplacement
  damage: 0.5, // dégâts des poings et des pieds
  showFrom: 60, // en dessous, la fatigue commence à se voir sur le corps
};

// Feinte : appuyer sur Garde pendant qu'on arme un coup fort l'annule.
// Désactivées : avec des coups forts plus courts, elles ne servaient presque plus.
export const FEINT = {
  enabled: false, // mettre true pour les remettre (joueur, ordi et entraînement)
  first: 3, // pas tout de suite...
  last: 8, // ... ni dans les 8 dernières frames avant l'impact (le coup part pour de bon)
};

// Jauges
export const METERS = {
  specialSeconds: 6, // temps pour recharger le coup spécial
  superMax: 100,
  superGainDealt: 1.0, // jauge super gagnée par point de dégât infligé
  superGainTaken: 0.7, // ... et par point de dégât reçu
  superGainBlock: 2, // coup bloqué (pour les deux combattants)
};

// Ce que coûte de bloquer ce coup (une rafale partage ce prix entre ses coups).
// f = celui qui bloque (son style de défense peut réduire le prix).
export function blockCost(move, f) {
  const cost = move.isNormal ? STAMINA.blockQuick : move.isHeavy ? STAMINA.blockHeavy : STAMINA.blockOther / (move.hits ?? 1);
  return cost * f.char.defense.blockCost;
}

// Combien de frames une esquive protège contre ce coup.
export function dodgeProtection(move, tired = false) {
  if (tired) return DODGE.tiredProtect;
  if (move.isNormal) return DODGE.protectQuick;
  return DODGE.protect + Math.round((move.slow ?? 0) * DODGE.slowRatio);
}

// Frame d'un coup fort à partir de laquelle appuyer sur Esquive l'évite. C'est presque
// au début : dès qu'on le voit armer son coup, on peut esquiver.
export function dodgeOpensAt(move) {
  return move.startup + move.active - 1 - dodgeProtection(move);
}

export function moveDuration(move) {
  return move.startup + move.active + move.recovery;
}
