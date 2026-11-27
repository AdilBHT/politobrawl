// Fiche des coups. Les durées sont en « frames » (1 frame = 1/60 s).
//
// Un coup se déroule en 3 phases :
//   - startup  (préparation) : on arme le coup, il ne touche pas encore
//   - active   (impact)      : le coup peut toucher pendant ces frames
//   - recovery (récupération): on revient en garde, on ne peut rien faire
// Un coup rapide (poing) a une préparation courte ; un coup puissant (pied)
// est plus lent mais fait plus mal.

export const MOVES = {
  punch: {
    isNormal: true, // coup de base (compte dans les combos)
    anim: 'punch',
    startup: 4,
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
    startup: 8,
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
  parryWindow: 8, // frames après avoir levé la garde où un coup reçu = parade parfaite
  parryStun: 45, // l'attaquant est étourdi pendant 45 frames après une parade
  blockstunRatio: 0.6, // un coup bloqué fige le défenseur moins longtemps qu'un coup reçu
  blockPushback: 0.5, // un coup bloqué repousse deux fois moins
  guardBreakStun: 40, // garde cassée par un coup final : étourdi 40 frames
  guardBreakDamage: 0.3, // et prend 30 % des dégâts du coup
  frontAngle: 110, // la garde protège sur 110° de chaque côté (pas dans le dos)
};

// Jauges
export const METERS = {
  specialSeconds: 6, // temps pour recharger le coup spécial
  superMax: 100,
  superGainDealt: 1.0, // jauge super gagnée par point de dégât infligé
  superGainTaken: 0.7, // ... et par point de dégât reçu
  superGainBlock: 2, // coup bloqué (pour les deux combattants)
};

export function moveDuration(move) {
  return move.startup + move.active + move.recovery;
}
