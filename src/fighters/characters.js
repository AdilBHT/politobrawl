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
//   evade        : la direction d'esquive qui donne un contre ('side', 'duck', 'back').
//                  Rien = impossible à esquiver : il faut sauter ou s'écarter.
//                  Pour une onde, elle se règle dans `projectile`.
//   aiRange      : [min, max] distance où l'ordi aime utiliser ce coup

import FACES from './faces.json';
import { HAIRSTYLES } from './hairstyles.js';
import { FACEMARKS } from './facemarks.js';
import { BODIES } from './bodies.js';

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
    stats: { speed: 1.0, power: 1.05, defense: 0.92 },
    passive: {
      name: 'Jupitérien',
      desc: 'Parade parfaite plus facile à réussir.',
      parryBonus: 5, // frames en plus pour réussir une parade
    },
    defense: {
      name: 'Contre-pied',
      desc: 'Une parade parfaite lui donne aussi un contre.',
      parryCounter: true,
      guard: { lead: 0.1, up: -0.03 },
    },
    special: {
      name: 'En même temps',
      desc: 'Une toupie qui frappe devant ET derrière.',
      move: {
        anim: 'spin',
        evade: 'duck',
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
        evade: 'side',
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
    stats: { speed: 0.9, power: 1.03, defense: 0.95, knockbackTaken: 0.6 },
    passive: {
      name: 'Inébranlable',
      desc: 'Recule beaucoup moins sous les coups.',
    },
    defense: {
      name: 'Le mur',
      desc: 'Bloquer lui coûte moins d’endurance : sa garde tient plus longtemps.',
      blockCost: 0.75,
      guard: { spread: -0.05, crouch: 0.04, lean: 0.1 },
    },
    special: {
      name: 'Charge frontale',
      desc: 'Fonce droit devant. Rien ne l’arrête.',
      move: {
        anim: 'charge',
        evade: 'side',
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
    stats: { speed: 0.97, power: 1.01, defense: 1.01 },
    passive: {
      name: 'Tribun',
      desc: 'Sa jauge de super se remplit plus vite.',
      superRate: 1.35,
    },
    defense: {
      name: 'Répartie',
      desc: 'Chaque esquive réussie recharge un peu son coup spécial.',
      dodgeSpecial: 0.2,
      guard: { spread: 0.07, up: -0.06, lean: -0.1 },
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
          evade: 'side',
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
          evade: 'side',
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
    stats: { speed: 1.12, power: 1.0, defense: 1.01 },
    passive: {
      name: 'Hyperactif',
      desc: 'Son coup spécial se recharge plus vite.',
      specialRate: 1.2,
    },
    defense: {
      name: 'Rebond',
      desc: 'Après une esquive réussie, il peut agir plus vite.',
      dodgeLock: 2,
      guard: { lead: 0.06, up: -0.08, lean: -0.06 },
    },
    special: {
      name: 'Selfie flash',
      desc: 'S’élance et éblouit : l’adversaire est étourdi.',
      move: {
        anim: 'flash',
        evade: 'side',
        startup: 6,
        active: 6,
        recovery: 20,
        damage: 6,
        reach: 0.9,
        height: 1.4,
        radius: 0.6,
        dash: { from: 4, to: 10, speed: 12 },
        dizzy: 30,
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
        evade: 'side',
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
  {
    id: 'attal',
    name: 'Attal',
    fullName: 'Gabriel Attal',
    title: 'Le Premier de la classe',
    tagline: 'Toujours une réponse prête.',
    color: 0xf28c28,
    look: { skin: 0xf2c6a4, hair: 'shortNeat', hairColor: 0x5a3b26, suit: 0x1b2340, tie: 0x2b3a6b, eyes: 0x3b2a1e },
    stats: { speed: 1.08, power: 1.06, defense: 0.94 },
    passive: {
      name: 'Premier de la classe',
      desc: 'Le coup final de ses combos fait plus mal.',
      comboBonus: 1.2,
    },
    defense: {
      name: 'Bien préparé',
      desc: 'Il a plus de temps pour lancer son contre, et ses contres font plus mal.',
      counterFrames: 20,
      counterDamage: 1.15,
      guard: { lead: 0.14, spread: -0.03 },
    },
    special: {
      name: 'Contre-proposition',
      desc: 'Posture de contre : si on le frappe, il riposte.',
      move: {
        anim: 'counter',
        startup: 3,
        active: 26,
        recovery: 20,
        counter: { damage: 13, knockback: 9, launch: 5, hitstop: 12 },
        aiRange: [0, 2.2],
      },
    },
    super: {
      name: 'Remaniement',
      desc: 'Se téléporte dans le dos de l’adversaire et frappe.',
      move: {
        anim: 'teleport',
        evade: 'side',
        startup: 12,
        active: 6,
        recovery: 20,
        teleport: { frame: 10, distance: 1.1 },
        damage: 22,
        reach: 0.9,
        height: 1.1,
        radius: 0.75,
        knockdown: true,
        knockback: 10,
        launch: 6,
        hitstun: 28,
        hitstop: 12,
        invulnStartup: true,
        aiRange: [0, 6],
      },
    },
  },
  {
    id: 'retailleau',
    name: 'Retailleau',
    fullName: 'Bruno Retailleau',
    title: 'Le Gardien de l’ordre',
    tagline: 'L’ordre, d’abord. Les questions, après.',
    color: 0x5470d6,
    look: { skin: 0xefc6a8, hair: 'greyShort', hairColor: 0xa9a9ad, suit: 0x1e2533, tie: 0x2d55a8, glasses: true, eyes: 0x3a4a5a },
    stats: { speed: 0.88, power: 1.05, defense: 0.98 },
    passive: {
      name: 'Fermeté',
      desc: 'Reste sonné moins longtemps quand il est touché.',
      hitstunTaken: 0.7,
    },
    defense: {
      name: 'Garde de fer',
      desc: 'Un coup fort bloqué ne lui enlève pas de vie.',
      heavyChip: 0,
      guard: { up: 0.06, crouch: 0.03, lean: 0.06 },
    },
    special: {
      name: 'Tolérance zéro',
      desc: 'Un énorme coup de massue qui casse la garde.',
      move: {
        anim: 'hammer',
        evade: 'side',
        startup: 16,
        active: 5,
        recovery: 20,
        damage: 15,
        reach: 1.15,
        height: 0.9,
        radius: 0.75,
        breaksGuard: true,
        knockdown: true,
        knockback: 8,
        launch: 4,
        hitstun: 26,
        hitstop: 12,
        aiRange: [0.8, 2.2],
      },
    },
    super: {
      name: 'Interpellation',
      desc: 'Une saisie impossible à bloquer : l’adversaire est projeté derrière lui.',
      move: {
        anim: 'grab',
        evade: 'back',
        startup: 8,
        active: 6,
        recovery: 24,
        damage: 24,
        reach: 0.8,
        height: 1.1,
        radius: 0.65,
        dash: { from: 4, to: 12, speed: 8 },
        unblockable: true,
        throwBehind: true,
        knockdown: true,
        knockback: 8,
        launch: 8,
        hitstun: 30,
        hitstop: 14,
        invulnStartup: true,
        aiRange: [0, 2.4],
      },
    },
  },
  {
    id: 'glucksmann',
    name: 'Glucksmann',
    fullName: 'Raphaël Glucksmann',
    title: 'L’Intellectuel',
    tagline: 'Toujours une citation d’avance.',
    color: 0xe85d9b,
    look: { skin: 0xf0c8aa, hair: 'tousled', hairColor: 0x4d443e, suit: 0x2a2c38, tie: null, eyes: 0x4a3a2a },
    stats: { speed: 1.03, power: 0.99, defense: 1.01 },
    passive: {
      name: 'Diplomate',
      desc: 'Bloquer remplit beaucoup sa jauge de super, et son spécial se recharge plus vite.',
      blockSuperBonus: 3,
      specialRate: 1.12, // et son spécial se recharge un peu plus vite
    },
    defense: {
      name: 'Second souffle',
      desc: 'Chaque esquive réussie lui redonne de l’endurance.',
      dodgeStamina: 12,
      guard: { spread: 0.05, lean: -0.04 },
    },
    special: {
      name: 'Plaidoyer européen',
      desc: 'Une couronne d’étoiles qui part… et revient.',
      move: {
        anim: 'throwStar',
        startup: 9,
        active: 1,
        recovery: 15,
        aimRange: 10,
        projectile: {
          evade: 'side',
          kind: 'stars',
          speed: 13,
          life: 56,
          boomerang: true,
          radius: 0.6,
          height: 1.15,
          damage: 9,
          knockback: 4,
          hitstun: 18,
          hitstop: 6,
          launch: 3,
        },
        aiRange: [2, 7],
      },
    },
    super: {
      name: 'Ode à la joie',
      desc: 'Trois couronnes d’étoiles en éventail.',
      move: {
        anim: 'throwStar',
        startup: 12,
        active: 1,
        recovery: 24,
        aimRange: 10,
        invulnStartup: true,
        projectile: {
          evade: 'side',
          kind: 'stars',
          speed: 12,
          life: 60,
          boomerang: true,
          count: 3,
          spread: 0.45,
          radius: 0.6,
          height: 1.15,
          damage: 11,
          knockback: 7,
          hitstun: 24,
          hitstop: 8,
          launch: 5,
          knockdown: true,
          big: true,
        },
        aiRange: [0, 8],
      },
    },
  },
  {
    id: 'tondelier',
    name: 'Tondelier',
    fullName: 'Marine Tondelier',
    title: 'La Militante',
    tagline: 'La veste verte ne recule jamais.',
    color: 0x3fae5a,
    look: { skin: 0xf3cfb3, hair: 'brownLong', hairColor: 0x6b4428, suit: 0x3f9b4b, tie: null, eyes: 0x4a6a3a },
    stats: { speed: 1.0, power: 0.96, defense: 1.02 },
    passive: {
      name: 'Énergie renouvelable',
      desc: 'Récupère lentement de la vie quand elle n’est pas touchée.',
      regen: 0.5, // points de vie par seconde (après 2 s sans être touchée)
    },
    defense: {
      name: 'Économe',
      desc: 'Une esquive ratée la fatigue deux fois moins.',
      dodgeCost: 0.5,
      guard: { up: -0.04, spread: 0.03, crouch: 0.05 },
    },
    special: {
      name: 'Pousse verte',
      desc: 'Plante un piège au sol : l’adversaire qui marche dessus est étourdi.',
      move: {
        anim: 'plant',
        startup: 12,
        active: 1,
        recovery: 14,
        projectile: {
          kind: 'sprout',
          speed: 0,
          offset: 1.3,
          life: 360,
          armDelay: 20,
          maxActive: 1,
          groundOnly: true,
          radius: 0.45,
          height: 0.2,
          damage: 4,
          dizzy: 34,
          knockback: 1,
          hitstun: 20,
          hitstop: 8,
          launch: 2,
        },
        aiRange: [1.5, 6],
      },
    },
    super: {
      name: 'Marée verte',
      desc: 'Une grande vague au ras du sol. Sautez !',
      move: {
        anim: 'wave',
        startup: 14,
        active: 1,
        recovery: 24,
        aimRange: 10,
        invulnStartup: true,
        projectile: {
          kind: 'wave',
          speed: 9,
          life: 70,
          groundOnly: true,
          radius: 1.6,
          height: 0.3,
          damage: 18,
          knockback: 10,
          hitstun: 30,
          hitstop: 12,
          launch: 7,
          knockdown: true,
          unblockable: true,
          big: true,
        },
        aiRange: [0, 8],
      },
    },
  },
];

// Valeurs par défaut des stats et passifs (quand un perso ne les précise pas).
const DEFAULT_STATS = { speed: 1, power: 1, defense: 1, knockbackTaken: 1 };
const DEFAULT_PASSIVE = {
  parryBonus: 0, // frames en plus pour réussir une parade
  superRate: 1, // vitesse de remplissage du super
  specialRate: 1, // vitesse de recharge du spécial
  comboBonus: 1, // dégâts en plus du coup final des combos
  hitstunTaken: 1, // durée pendant laquelle il reste sonné
  blockSuperBonus: 1, // jauge super gagnée en bloquant
  regen: 0, // points de vie récupérés par seconde
};
// Style de défense : toujours un BONUS. Le temps pour esquiver est le même pour tout le
// monde, et aucun perso ne se défend moins bien que ces valeurs.
const DEFAULT_DEFENSE = {
  parryCounter: false, // une parade parfaite donne un contre
  blockCost: 1, // endurance dépensée en bloquant
  heavyChip: 1, // part de vie perdue en bloquant un coup fort
  dodgeCost: 1, // endurance dépensée par une esquive (remboursée si elle réussit)
  dodgeLock: 5, // frames avant de pouvoir agir après une esquive réussie
  dodgeStamina: 0, // endurance gagnée en esquivant
  dodgeSpecial: 0, // part de la jauge du spécial gagnée en esquivant
  counterFrames: 0, // frames en plus pour lancer un contre
  counterDamage: 1, // dégâts des contres
};
// Position de garde (affichage seulement), en mètres : spread = poings plus écartés,
// up = plus haut, lead = le poing gauche plus en avant, crouch = plus accroupi ;
// lean = buste penché (en radians, + = vers l'avant).
const DEFAULT_GUARD = { spread: 0, up: 0, lead: 0, crouch: 0, lean: 0 };
for (const c of CHARACTERS) {
  c.stats = { ...DEFAULT_STATS, ...c.stats };
  c.passive = { ...DEFAULT_PASSIVE, ...c.passive };
  c.defense = { ...DEFAULT_DEFENSE, ...c.defense, guard: { ...DEFAULT_GUARD, ...c.defense?.guard } };
}

// Visages des caricatures, dans faces.json : réglages du visage (0 = visage moyen)
// + couleurs mesurées (skinColor, hairColor, eyeColor). Ce fichier est rempli par
// l'atelier caricature (caricature.html) à partir de photos.
export function lookWithFace(look, faceData = {}) {
  const { skinColor, hairColor, eyeColor, ...face } = faceData;
  const out = { ...look, face };
  if (Number.isFinite(skinColor)) out.skin = skinColor;
  if (Number.isFinite(hairColor)) out.hairColor = hairColor;
  if (Number.isFinite(eyeColor)) out.eyes = eyeColor;
  return out;
}
// Deux apparences bien séparées :
//   look         : celle du jeu (style dessin animé). On n'y touche pas ici.
//   carnivalLook : celle du style carnaval (ateliers, et plus tard le jeu) =
//                  carnivalBase (tenue + corps et allure + coiffure + rides + sourcils + lunettes)
//                  + visage et couleurs mesurés (faceData)
for (const c of CHARACTERS) {
  c.carnivalBase = { ...c.look, hairStyle: HAIRSTYLES[c.id], body: BODIES[c.id], ...FACEMARKS[c.id] };
  c.faceData = { ...(FACES[c.id] ?? {}) };
  c.carnivalLook = lookWithFace(c.carnivalBase, c.faceData);
}

export function getCharacter(id) {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
}

// Un perso au hasard, différent de ceux à exclure.
export function randomCharacter(excludeIds = []) {
  const pool = CHARACTERS.filter((c) => !excludeIds.includes(c.id));
  return pool[Math.floor(Math.random() * pool.length)];
}
