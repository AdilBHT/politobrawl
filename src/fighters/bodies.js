// Corps et allure des persos (style carnaval).
//
// On caricature une ATTITUDE publique et un rôle dans le jeu (le tribun, la
// forteresse…), jamais le physique ou la santé de la personne : voir « Règles
// satire » dans CLAUDE.md. Ces réglages ne changent QUE le dessin : vitesse,
// portée et zone de frappe restent celles de characters.js.
//
//   shape    proportions (voir src/render/body.js), 1 = moyen
//   posture  au repos, gait en marchant (voir src/render/motion.js)
//   fight    garde de combat, face à l'adversaire (DEFAULT_FIGHT dans src/render/fightPoses.js)
//   idle     geste quand il attend ; win : pose de victoire (GESTURES dans motion.js)

export const BODIES = {
  // Le Stratège : taille moyenne, très droit, menton levé, pas posé et assuré.
  macron: {
    shape: { torso: 1.04, chest: 0.97, waist: 0.86 },
    posture: { lean: -0.07, chin: -0.13, feet: 0.05 },
    gait: { cadence: 0.92, relaxed: 0.95, swing: 0.75, elbow: -0.3, twist: 1.5, bounce: 0.7, lean: -0.03 },
    fight: { lean: 0.06, bounce: 0.8 },
    idle: 'talk',
    win: 'triumph',
  },
  // La Forteresse : épaules larges, bien plantée. Pas lourds, d'un pied sur l'autre.
  lepen: {
    shape: { legs: 0.9, shoulders: 1.3, chest: 1.2, waist: 1.1, hips: 1.14, limbs: 1.25, hands: 1.15, feet: 1.2, stance: 1.25 },
    posture: { lean: 0.02, feet: 0.16, toes: 0.25, knees: 0.16, breath: 2.2, guard: [-0.8, -1.75, 0.05] },
    gait: { cadence: 0.78, stride: 0.75, knee: 0.8, sink: 0.07, bounce: 0.4, roll: 0.14, twist: 0.7, relaxed: 0.8, elbow: -0.6, spread: 0.38, swing: 0.9 },
    fight: { crouch: 0.1, bounce: 0.45, rate: 5, wide: 1.5, hands: -0.03 },
    idle: 'hips',
    win: 'nod',
  },
  // Le Tribun : ramassé, grands bras, penché vers la foule. Il fonce.
  melenchon: {
    shape: { legs: 0.76, shoulders: 1.12, chest: 1.26, waist: 1.22, hips: 1.08, arms: 1.14, limbs: 1.1, hands: 1.3 },
    posture: { lean: 0.15, chin: -0.02, feet: 0.1, toes: 0.15 },
    gait: { cadence: 1.05, stride: 0.95, lean: 0.12, relaxed: 0.75, swing: 1.6, elbow: -0.85, spread: 0.25, twist: 1.6 },
    fight: { lean: 0.2, bounce: 0.9, rate: 6 },
    idle: 'harangue',
    win: 'fist',
  },
  // Le Jeune Premier : élancé, toujours en mouvement, il sautille.
  bardella: {
    shape: { legs: 1.24, torso: 1.05, shoulders: 0.96, chest: 0.82, waist: 0.72, hips: 0.82, limbs: 0.78, hands: 0.88, head: 0.92 },
    posture: { lean: 0.03, feet: 0.05, knees: 0.2, breath: 4, hop: 0.035 },
    gait: { cadence: 1.08, stride: 1.15, knee: 1.15, sink: 0.04, bounce: 0.7, hop: 0.05, relaxed: 0.35, swing: 0.9, elbow: -1.2 },
    fight: { bounce: 1.5, rate: 9, lean: 0.08 },
    idle: 'tie',
    win: 'selfie',
  },
  // Le Premier de la classe : compact et vif, petits pas rapides, coudes au corps.
  attal: {
    shape: { legs: 0.84, torso: 0.87, shoulders: 0.86, chest: 0.86, waist: 0.82, hips: 0.88, limbs: 0.86, hands: 0.92, feet: 0.88 },
    posture: { lean: 0.02, chin: -0.05, feet: 0.02, breath: 3.6 },
    gait: { cadence: 1.5, stride: 0.72, knee: 0.85, bounce: 0.8, lean: 0.07, relaxed: 0.7, swing: 0.9, elbow: -1.5, spread: 0.02, twist: 0.8 },
    fight: { crouch: 0.08, rate: 9, turn: 1.2, hands: 0.02 },
    idle: 'crossed',
    win: 'knewIt',
  },
  // Le Gardien de l'ordre : carré et raide, marche au pas, jambes et bras tendus.
  retailleau: {
    shape: { legs: 1.06, torso: 1.12, shoulders: 1.42, chest: 1.16, waist: 0.96, limbs: 1.12, hands: 1.1, feet: 1.12 },
    posture: { lean: -0.05, feet: 0.04, knees: 0.04, breath: 2, guard: [-0.95, -1.8, -0.05] },
    gait: { cadence: 0.82, stride: 1.05, knee: 0.25, sink: 0.03, bounce: 0.2, twist: 0.15, relaxed: 1, swing: 1.5, elbow: -0.05, spread: 0.06 },
    fight: { crouch: 0.03, bounce: 0.3, rate: 4.5, lean: 0.04, turn: 0.6 },
    idle: 'behind',
    win: 'stern',
  },
  // L'Intellectuel : grand, fin, un peu voûté. Longues enjambées nonchalantes.
  glucksmann: {
    shape: { legs: 1.2, torso: 1.04, arms: 1.12, shoulders: 0.88, chest: 0.8, waist: 0.78, hips: 0.84, limbs: 0.76 },
    posture: { lean: 0.13, chin: -0.02, feet: 0.06, toes: 0.12, breath: 2.4, guard: [-0.65, -1.6, -0.05] },
    gait: { cadence: 0.8, stride: 1.2, knee: 0.85, sink: 0.08, bounce: 0.8, roll: 0.05, relaxed: 1, swing: 0.45, elbow: -0.2, spread: 0.1, twist: 0.6 },
    fight: { lean: 0.15, bounce: 0.7, rate: 5.5 },
    idle: 'pockets',
    win: 'conductor',
  },
  // La Militante : énergique, grands gestes, démarche dynamique.
  tondelier: {
    shape: { torso: 0.95, shoulders: 0.92, chest: 0.92, waist: 0.78, limbs: 0.9, hands: 0.96 },
    posture: { lean: 0.05, feet: 0.09, breath: 3.4 },
    gait: { cadence: 1.18, stride: 1.1, knee: 1.1, sink: 0.05, bounce: 1, hop: 0.02, lean: 0.06, relaxed: 0.8, swing: 1.6, elbow: -1, spread: 0.3, twist: 1.5 },
    fight: { bounce: 1.3, rate: 8 },
    idle: 'open',
    win: 'jump',
  },
};
