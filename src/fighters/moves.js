// Fiche des coups. Les durées sont en « frames » (1 frame = 1/60 s).
//
// Un coup se déroule en 3 phases :
//   - startup  (préparation) : on arme le coup, il ne touche pas encore
//   - active   (impact)      : le coup peut toucher pendant ces frames
//   - recovery (récupération): on revient en garde, on ne peut rien faire
// Un coup rapide (poing) a une préparation courte ; un coup puissant (pied)
// est plus lent mais fait plus mal et repousse plus loin.

export const MOVES = {
  punch: {
    startup: 4,
    active: 3,
    recovery: 9,
    damage: 5, // points de vie retirés (sur 100)
    reach: 0.95, // distance devant le perso où se trouve la zone de frappe (m)
    height: 1.3, // hauteur de la zone de frappe (m) : visage / torse
    radius: 0.45, // taille de la zone de frappe (m)
    knockback: 4, // force du recul infligé
    hitstun: 14, // frames pendant lesquelles l'adversaire est sonné
    hitstop: 4, // micro-pause à l'impact (rend le coup « lourd »)
    lunge: 2, // petit élan vers l'avant au moment de frapper
  },
  kick: {
    startup: 8,
    active: 4,
    recovery: 15,
    damage: 9,
    reach: 1.15,
    height: 0.75, // jambes / ventre
    radius: 0.55,
    knockback: 9,
    hitstun: 22,
    hitstop: 6,
    lunge: 3,
  },
};

export function moveDuration(move) {
  return move.startup + move.active + move.recovery;
}
