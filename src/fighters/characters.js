// Les personnages jouables : stats, coup spécial, super et capacité passive.
//
// Jeu satirique : on caricature le PERSONNAGE PUBLIC (petites phrases, image,
// outils politiques connus), jamais la vie privée. Voir « Règles satire » dans CLAUDE.md.
//
// Durées en frames (1/60 s). Les champs des coups sont expliqués dans moves.js ;
// champs en plus pour les coups spéciaux :
//   anim         : animation à jouer (punch, kick, spin, charge, shout, flash, slam, rush, strike)
//   hitAll       : la zone de frappe est centrée sur le perso (frappe tout autour)
//   dash         : { from, to, speed } le perso fonce vers l'avant pendant ces frames
//   armor        : ne peut pas être interrompu (prend les dégâts mais continue)
//   unblockable  : ne peut pas être bloqué
//   breaksGuard  : casse la garde (comme le coup final d'un combo)
//   knockdown    : met au sol
//   dizzy        : étourdit l'adversaire pendant X frames au lieu de le sonner
//   groundOnly   : ne touche pas un adversaire en l'air
//   hits / hitInterval : touche plusieurs fois (toutes les X frames)
//   finalKnockdown     : le dernier coup d'une rafale met au sol
//   projectile   : lance une onde { speed, life, radius, height, ... } au lieu de frapper au contact
//   invulnStartup: invincible pendant la préparation (supers)
//   aiRange      : [min, max] distance où l'ordi aime utiliser ce coup

export const CHARACTERS = [
  {
    id: 'macron',
    name: 'Macron',
    fullName: 'Emmanuel Macron',
    title: 'Le Stratège',
    tagline: 'En même temps, il frappe.',
    color: 0xf2b134,
    // Apparence de la figurine (voir render/figure.js)
    look: { skin: 0xf2c9a8, hair: 'shortPart', hairColor: 0x4a3426, suit: 0x23305a, tie: 0x141c33, eyes: 0x3270b8 },
    stats: { speed: 1.0, power: 1.0, defense: 1.0 },
    passive: {
      name: 'Jupitérien',
      desc: 'Parade parfaite plus facile à réussir.',
      parryBonus: 5, // frames en plus pour réussir une parade
    },
    special: {
      name: 'En même temps',
      desc: 'Une toupie qui frappe devant ET derrière.',
      move: {
        anim: 'spin',
        startup: 7,
        active: 8,
        recovery: 16,
        damage: 9,
        hitAll: true,
        reach: 0,
        height: 1.0,
        radius: 1.2,
        knockback: 6,
        hitstun: 22,
        hitstop: 6,
        launch: 4,
        aiRange: [0, 1.8],
      },
    },
    super: {
      name: '49.3',
      desc: 'Un coup imparable : la garde ne sert à rien.',
      move: {
        anim: 'strike',
        startup: 12,
        active: 5,
        recovery: 22,
        damage: 26,
        reach: 1.1,
        height: 1.1,
        radius: 0.75,
        dash: { from: 9, to: 16, speed: 9 },
        unblockable: true,
        knockdown: true,
        knockback: 12,
        launch: 6,
        hitstun: 30,
        hitstop: 14,
        invulnStartup: true,
        aiRange: [0, 2.6],
      },
    },
  },
  {
    id: 'lepen',
    name: 'Le Pen',
    fullName: 'Marine Le Pen',
    title: 'La Forteresse',
    tagline: 'Inébranlable, ou presque.',
    color: 0x1f3f8f,
    look: { skin: 0xf4d0b4, hair: 'blondBob', hairColor: 0xe8c45e, suit: 0x1d3a7a, tie: null, eyes: 0x3a6ea8 },
    stats: { speed: 0.9, power: 1.06, defense: 0.93, knockbackTaken: 0.6 },
    passive: {
      name: 'Inébranlable',
      desc: 'Recule beaucoup moins sous les coups.',
    },
    special: {
      name: 'Charge frontale',
      desc: 'Fonce droit devant. Rien ne l’arrête.',
      move: {
        anim: 'charge',
        startup: 8,
        active: 14,
        recovery: 18,
        damage: 10,
        reach: 0.8,
        height: 1.1,
        radius: 0.6,
        dash: { from: 8, to: 22, speed: 11 },
        armor: true,
        knockdown: true,
        knockback: 9,
        launch: 3,
        hitstun: 24,
        hitstop: 8,
        aiRange: [1.6, 5],
      },
    },
    super: {
      name: 'Le Grand Rassemblement',
      desc: 'Onde de choc au sol tout autour. Sautez !',
      move: {
        anim: 'slam',
        startup: 14,
        active: 6,
        recovery: 24,
        damage: 22,
        hitAll: true,
        reach: 0,
        height: 0.4,
        radius: 3.3,
        groundOnly: true,
        breaksGuard: true,
        knockdown: true,
        knockback: 11,
        launch: 7,
        hitstun: 30,
        hitstop: 12,
        invulnStartup: true,
        aiRange: [0, 3.4],
      },
    },
  },
  {
    id: 'melenchon',
    name: 'Mélenchon',
    fullName: 'Jean-Luc Mélenchon',
    title: 'Le Tribun',
    tagline: 'Il ne parle pas, il tonne.',
    color: 0xd8343a,
    look: { skin: 0xefc3a2, hair: 'greySides', hairColor: 0xd6d6d6, suit: 0x3b3e47, tie: 0xc8202a, glasses: true, eyes: 0x4a3a2a },
    stats: { speed: 0.97, power: 1.04, defense: 1.0 },
    passive: {
      name: 'Tribun',
      desc: 'Sa jauge de super se remplit plus vite.',
      superRate: 1.35,
    },
    special: {
      name: 'Coup de gueule',
      desc: 'Une onde sonore qui frappe à distance.',
      move: {
        anim: 'shout',
        startup: 11,
        active: 1,
        recovery: 17,
        aimRange: 10,
        projectile: {
          speed: 14,
          life: 40,
          radius: 0.6,
          height: 1.2,
          damage: 10,
          knockback: 5,
          hitstun: 20,
          hitstop: 6,
          launch: 3,
        },
        aiRange: [2.5, 9],
      },
    },
    super: {
      name: 'Révolution citoyenne',
      desc: 'Une onde géante qui casse la garde.',
      move: {
        anim: 'shout',
        startup: 14,
        active: 1,
        recovery: 26,
        aimRange: 10,
        invulnStartup: true,
        projectile: {
          speed: 10,
          life: 60,
          radius: 1.3,
          height: 1.0,
          damage: 22,
          knockback: 11,
          hitstun: 30,
          hitstop: 12,
          launch: 6,
          knockdown: true,
          breaksGuard: true,
          big: true,
        },
        aiRange: [0, 9],
      },
    },
  },
  {
    id: 'bardella',
    name: 'Bardella',
    fullName: 'Jordan Bardella',
    title: 'Le Jeune Premier',
    tagline: 'Plus rapide que ses stories.',
    color: 0x37a6e0,
    look: { skin: 0xf0c4a2, hair: 'slickBack', hairColor: 0x1b1b1e, suit: 0x26282e, tie: 0x0f0f12, eyes: 0x3b2a1e },
    stats: { speed: 1.12, power: 0.96, defense: 1.04 },
    passive: {
      name: 'Hyperactif',
      desc: 'Son coup spécial se recharge plus vite.',
      specialRate: 1.4,
    },
    special: {
      name: 'Selfie flash',
      desc: 'S’élance et éblouit : l’adversaire est étourdi.',
      move: {
        anim: 'flash',
        startup: 6,
        active: 6,
        recovery: 20,
        damage: 6,
        reach: 0.9,
        height: 1.4,
        radius: 0.6,
        dash: { from: 4, to: 10, speed: 12 },
        dizzy: 34,
        knockback: 2,
        hitstun: 20,
        hitstop: 8,
        launch: 2,
        aiRange: [1.2, 3.8],
      },
    },
    super: {
      name: 'Buzz viral',
      desc: 'Une rafale de coups en fonçant.',
      move: {
        anim: 'rush',
        startup: 8,
        active: 26,
        recovery: 20,
        damage: 6,
        reach: 0.9,
        height: 1.2,
        radius: 0.65,
        dash: { from: 8, to: 34, speed: 9 },
        hits: 5,
        hitInterval: 5,
        finalKnockdown: true,
        knockback: 2.5,
        launch: 6,
        hitstun: 18,
        hitstop: 4,
        invulnStartup: true,
        aiRange: [0, 3.2],
      },
    },
  },
];

// Valeurs par défaut des stats et passifs (quand un perso ne les précise pas).
const DEFAULT_STATS = { speed: 1, power: 1, defense: 1, knockbackTaken: 1 };
for (const c of CHARACTERS) {
  c.stats = { ...DEFAULT_STATS, ...c.stats };
  c.passive = { parryBonus: 0, superRate: 1, specialRate: 1, ...c.passive };
}

export function getCharacter(id) {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
}

// Un perso au hasard, différent de ceux à exclure.
export function randomCharacter(excludeIds = []) {
  const pool = CHARACTERS.filter((c) => !excludeIds.includes(c.id));
  return pool[Math.floor(Math.random() * pool.length)];
}
