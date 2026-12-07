// Allure des figurines de carnaval : posture, marche, attente et victoire de chacun.
// (Les coups, la garde, les chutes… restent communs à tous : voir poseFigure dans figure.js.)
//
// (Garde, esquives, coups forts et pas chassés : voir fightPoses.js.)
// Repères : pour un bras, rotation x négative = vers l'avant ; z × side positif =
// écarté du corps. Buste : x positif = penché en avant. Cou : x négatif = menton levé.
// Réglages de chacun : src/fighters/bodies.js

import { DEFAULT_FIGHT, poseStance, sideSteps } from './fightPoses.js';

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Au repos (et comme base de tout le reste)
export const DEFAULT_POSTURE = {
  lean: 0, // buste penché (+ en avant, - en arrière)
  chin: 0, // tête (+ baissée, - menton levé)
  feet: 0.07, // pieds écartés
  toes: 0, // pointes des pieds vers l'extérieur
  knees: 0.12, // genoux fléchis
  guard: [-0.9, -1.7, -0.15], // poings : épaule, coude, écart
  breath: 3, // vitesse de la respiration
  hop: 0, // sautille sur place (m)
};

// En marchant
export const DEFAULT_GAIT = {
  cadence: 1, // rythme des pas
  stride: 1, // longueur des pas
  knee: 1, // genoux levés
  sink: 0.06, // de combien le corps descend, au plus, à chaque foulée (m)
  bounce: 1, // rebond du buste
  hop: 0, // rebond de tout le corps (m)
  roll: 0, // balancement des épaules, de gauche à droite
  twist: 1, // rotation des épaules
  lean: 0, // buste penché en plus
  relaxed: 0, // bras : 0 = poings levés, 1 = le long du corps
  swing: 1, // balancement des bras
  elbow: -0.4, // coude plié quand les bras sont relâchés
  spread: 0.12, // bras écartés quand ils sont relâchés
};

// --- Gestes ------------------------------------------------------------------
// Un geste = les angles visés, à l'instant t :
//   L / R : bras [épaule x, y, z (écart), coude x, coude z]
//   torso, neck : [x, y, z] ajoutés à la posture ; hop : hauteur (m)

const onHip = [0.12, 0, 0.75, 0, -1.75]; // main sur la hanche
const behindBack = [0.45, -2.4, 0.12, -1.3, 0]; // main dans le dos
const crossed = [-0.6, -1.25, 0.12, -1.55, 0]; // bras croisés

const GESTURES = {
  // Explique avec les mains
  talk: (t) => ({
    L: [-0.55, -0.15, 0.2, -1.35 + Math.sin(t * 2.6) * 0.2, 0],
    R: [-0.75, -0.2, 0.15 + Math.sin(t * 1.3) * 0.12, -1.45 + Math.sin(t * 5.2) * 0.28, 0],
    torso: [0, Math.sin(t * 1.3) * 0.14, 0],
    neck: [Math.sin(t * 2.6) * 0.05, 0, Math.sin(t * 1.3) * 0.06],
  }),
  // Mains sur les hanches, bien plantée
  hips: (t) => ({ L: onHip, R: onHip, torso: [-0.05, 0, 0], neck: [-0.06 + Math.sin(t * 1.4) * 0.03, Math.sin(t * 0.7) * 0.2, 0] }),
  // Harangue la foule, l'index levé
  harangue: (t) => ({
    L: onHip,
    R: [-2.35 + Math.sin(t * 7) * 0.16, 0, 0.25, -0.55 + Math.sin(t * 7) * 0.22, 0],
    torso: [0.08 + Math.sin(t * 3.5) * 0.05, Math.sin(t * 1.7) * 0.2, 0],
    neck: [-0.1 + Math.sin(t * 7) * 0.06, 0, 0],
  }),
  // Rajuste sa cravate
  tie: (t) => ({
    L: [-0.15, 0, 0.12, -0.3, 0],
    R: [-0.95, -0.75, 0.05, -1.95 + Math.sin(t * 9) * 0.07, 0],
    neck: [-0.12, Math.sin(t * 1.6) * 0.18, Math.sin(t * 3.2) * 0.05],
  }),
  // Bras croisés, tape du pied (voir `tap`)
  crossed: (t) => ({ L: crossed, R: crossed, torso: [-0.04, 0, 0], neck: [0.02, Math.sin(t * 1.1) * 0.16, 0.08], tap: Math.max(0, Math.sin(t * 8)) * 0.22 }),
  // Droit, mains dans le dos
  behind: (t) => ({ L: behindBack, R: behindBack, torso: [-0.05, 0, 0], neck: [-0.02, Math.sin(t * 0.8) * 0.28, 0] }),
  // Mains dans les poches, regarde ailleurs
  pockets: (t) => ({
    L: [0.08, 0, 0.3, -0.25, -0.45],
    R: [0.08, 0, 0.3, -0.25, -0.45],
    torso: [0.02, 0, Math.sin(t * 0.9) * 0.04],
    neck: [-0.06, Math.sin(t * 0.6) * 0.25, 0.1 + Math.sin(t * 0.9) * 0.06],
  }),
  // Grands gestes ouverts, passe d'un pied sur l'autre
  open: (t) => ({
    L: [-0.5, 0.2, 0.5 + Math.sin(t * 3) * 0.28, -1.1 + Math.sin(t * 3) * 0.3, 0],
    R: [-0.5, 0.2, 0.5 - Math.sin(t * 3) * 0.28, -1.1 - Math.sin(t * 3) * 0.3, 0],
    torso: [0, Math.sin(t * 1.5) * 0.16, Math.sin(t * 1.5) * 0.07],
    neck: [0, 0, -Math.sin(t * 1.5) * 0.08],
  }),

  // --- Victoires ---
  // Bras ouverts vers le ciel, tête en arrière
  triumph: (t) => ({
    L: [-2.65, 0, 0.55 + Math.sin(t * 9) * 0.05, -0.15, 0],
    R: [-2.65, 0, 0.55 - Math.sin(t * 9) * 0.05, -0.15, 0],
    torso: [-0.16, 0, 0],
    neck: [-0.22, 0, 0],
    mood: 'shout',
  }),
  // Hoche la tête, satisfaite
  nod: (t) => ({ L: onHip, R: onHip, torso: [-0.08, 0, 0], neck: [-0.1 + Math.sin(t * 4) * 0.12, 0, 0], mood: 'smug' }),
  // Poing levé
  fist: (t) => ({
    L: onHip,
    R: [-2.85, 0, 0.1, -0.25 - Math.max(0, Math.sin(t * 7)) * 0.8, 0],
    torso: [0.04, -0.15, 0],
    neck: [-0.12, 0, 0],
    hop: Math.max(0, Math.sin(t * 7)) * 0.03,
    mood: 'shout',
  }),
  // Selfie de la victoire
  selfie: (t) => ({
    L: [-0.6, -0.4, 0.35, -2.2, 0],
    R: [-2.05, 0, 0.4 + Math.sin(t * 2) * 0.1, -0.3, 0],
    torso: [-0.06, -0.15, 0],
    neck: [-0.08, 0.2, -0.18],
    phone: true,
    mood: 'smug',
  }),
  // Bras croisés, il le savait
  knewIt: (t) => ({ L: crossed, R: crossed, torso: [-0.1, 0, 0], neck: [-0.08 + Math.sin(t * 5) * 0.09, 0, 0.1], mood: 'smug' }),
  // Immobile, un signe de tête lent
  stern: (t) => ({ L: behindBack, R: behindBack, torso: [-0.07, 0, 0], neck: [-0.06 + Math.max(0, Math.sin(t * 2)) * 0.22, 0, 0], mood: 'smug' }),
  // Dirige un orchestre
  conductor: (t) => ({
    L: [-1.5 + Math.sin(t * 5) * 0.45, 0, 0.45 + Math.cos(t * 2.5) * 0.3, -0.75 + Math.sin(t * 5) * 0.3, 0],
    R: [-1.5 + Math.sin(t * 5) * 0.45, 0, 0.45 + Math.cos(t * 2.5) * 0.3, -0.75 + Math.sin(t * 5) * 0.3, 0],
    torso: [0.03, Math.sin(t * 2.5) * 0.12, Math.sin(t * 2.5) * 0.06],
    neck: [-0.1, 0, Math.sin(t * 2.5) * 0.14],
    mood: 'happy',
  }),
  // Saute de joie
  jump: (t) => ({
    L: [-2.75 + Math.sin(t * 8) * 0.2, 0, 0.4, -0.2, 0],
    R: [-2.75 - Math.sin(t * 8) * 0.2, 0, 0.4, -0.2, 0],
    torso: [0, Math.sin(t * 4) * 0.12, 0],
    neck: [-0.1, 0, 0],
    hop: Math.abs(Math.sin(t * 5)) * 0.16,
    mood: 'happy',
  }),
};

// Passe progressivement de la pose actuelle au geste (k de 0 à 1)
function applyGesture(fig, name, t, k) {
  const gesture = GESTURES[name]?.(t);
  if (!gesture || k <= 0) return null;
  for (const arm of fig.arms) {
    const [sx, sy, sz, ex, ez] = arm.side < 0 ? gesture.L : gesture.R;
    const s = arm.shoulder.rotation;
    const e = arm.elbow.rotation;
    s.set(lerp(s.x, sx, k), lerp(s.y, sy * arm.side, k), lerp(s.z, sz * arm.side, k));
    e.set(lerp(e.x, ex, k), 0, lerp(e.z, ez * arm.side, k));
  }
  for (const part of ['torso', 'neck']) {
    const [x, y, z] = gesture[part] ?? [0, 0, 0];
    const r = fig[part].rotation;
    r.set(r.x + x * k, r.y + y * k, r.z + z * k);
  }
  if (gesture.hop) lift(fig, gesture.hop * k);
  if (gesture.tap) fig.legs[1].hip.rotation.x -= gesture.tap * k;
  return gesture;
}

// Soulève tout le corps (le bassin ET les jambes)
function lift(fig, height) {
  fig.hips.position.y += height;
  for (const l of fig.legs) l.hip.position.y += height;
}

// Descend (ou remonte) le corps pour que le pied le plus bas touche juste le sol.
// sink = descente maximale (m). En pleine foulée, les deux pieds peuvent donc quitter
// un peu le sol, comme quand on court. Sans cette limite, la tête des persos aux
// longues jambes montait et descendait de plus de 30 cm à chaque pas.
function plantFeet(fig, sink = Infinity) {
  const { thigh, shin, sole, heel, toe } = fig.legSize;
  let lowest = Infinity;
  for (const { hip, knee, foot } of fig.legs) {
    const a = hip.rotation.x; // angle de la cuisse
    const b = a + knee.rotation.x; // du tibia
    const c = b + foot.rotation.x; // du pied
    const ankle = hip.position.y - (thigh * Math.cos(a) + shin * Math.cos(b)) * Math.cos(hip.rotation.z);
    for (const z of [heel, toe]) lowest = Math.min(lowest, ankle - sole * Math.cos(c) - z * Math.sin(c));
  }
  // Limite douce (tanh) : pas d'à-coup quand on l'atteint
  lift(fig, lowest > 0 && sink < Infinity ? -sink * Math.tanh(lowest / sink) : -lowest);
}

// Pose de base + marche + attente. Remplace la partie « commune » de poseFigure.
export function poseBody(fig, f, ctx) {
  const { t } = ctx;
  const posture = fig.motion.posture;
  const gait = fig.motion.gait;
  const [guardShoulder, guardElbow, guardSpread] = posture.guard;
  const breathe = Math.sin(t * posture.breath) * 0.04;

  // --- Posture au repos ---
  for (const a of fig.arms) {
    a.shoulder.rotation.set(guardShoulder + breathe, 0, a.side * guardSpread);
    a.elbow.rotation.set(guardElbow, 0, 0);
    a.hand.scale.setScalar(1);
  }
  for (const l of fig.legs) {
    l.hip.rotation.set(0, l.side * posture.toes, l.side * posture.feet);
    l.hip.position.y = fig.legY;
    l.knee.rotation.set(posture.knees, 0, 0);
    l.foot.rotation.set(0, 0, 0);
    l.hip.scale.setScalar(1);
  }
  fig.torso.rotation.set(posture.lean, 0, 0);
  fig.neck.rotation.set(posture.chin - posture.lean * 0.6, 0, 0); // le regard reste devant
  fig.hips.position.y = fig.hipY - 0.03 + breathe * 0.2;

  const speed = Math.hypot(f.vel.x, f.vel.z);
  const standing = f.state === 'free' && f.onGround && !ctx.celebrate;
  const moving = standing && speed > 0.5;
  // Face à l'adversaire : garde de boxeur (voir poseStance), pas de geste d'attente
  const fighting = standing && f.locked;

  // --- Marche ---
  if (moving) {
    const s = Math.min(1, speed / 7);
    const p = ctx.runPhase * gait.cadence;
    const swing = Math.sin(p);
    const [LL, RL] = fig.legs;
    const along = ctx.along ?? 1; // part du pas qui se fait vers l'avant (ou l'arrière)
    LL.hip.rotation.x = swing * 0.8 * gait.stride * s * along;
    RL.hip.rotation.x = -swing * 0.8 * gait.stride * s * along;
    sideSteps(fig, p, ctx.across ?? 0, s);
    LL.knee.rotation.x = Math.max(0, Math.sin(p + 1.4)) * 1.2 * gait.knee * s + 0.1;
    RL.knee.rotation.x = Math.max(0, -Math.sin(p + 1.4)) * 1.2 * gait.knee * s + 0.1;
    // Bras : des poings levés vers les bras relâchés, en opposition avec les jambes
    const r = gait.relaxed * s;
    for (const a of fig.arms) {
      a.shoulder.rotation.x = lerp(guardShoulder, 0, r) + a.side * swing * 0.5 * gait.swing * s;
      a.shoulder.rotation.z = a.side * lerp(guardSpread, gait.spread, r);
      a.elbow.rotation.x = lerp(guardElbow, gait.elbow, r);
    }
    const roll = swing * gait.roll * s;
    fig.torso.rotation.x += gait.lean * s;
    fig.torso.rotation.y = swing * 0.15 * gait.twist * s;
    fig.torso.rotation.z = roll;
    fig.neck.rotation.z = -roll * 0.7; // la tête reste plus droite que les épaules
    fig.neck.rotation.x -= gait.lean * 0.6 * s;
    const step = Math.abs(Math.cos(p));
    fig.hips.position.y = fig.hipY - 0.03 + step * 0.05 * gait.bounce * s;
    // Les chevilles gardent les pieds plus à plat
    for (const l of fig.legs) l.foot.rotation.x = -(l.hip.rotation.x + l.knee.rotation.x) * 0.65;
    if (fighting) {
      fig.torso.rotation.y *= 0.4; // en garde, les épaules tournent moins
      poseStance(fig, t, s);
    }
    plantFeet(fig, gait.sink);
    if (gait.hop) lift(fig, step * gait.hop * s);
  }

  // --- Attente ---
  // Au bout d'une seconde sans bouger, le perso fait son geste habituel par moments
  // (il revient en garde entre deux).
  if (fighting && !moving) {
    poseStance(fig, t, 0);
    plantFeet(fig);
    if (posture.hop) lift(fig, Math.abs(Math.sin(t * 6)) * posture.hop);
    fig.idleSince = null;
  } else if (standing && !moving) {
    plantFeet(fig);
    if (posture.hop) lift(fig, Math.abs(Math.sin(t * 6)) * posture.hop);
    fig.idleSince ??= t;
    const waited = t - fig.idleSince;
    const cycle = (waited - 1) % 6.5;
    if (waited > 1) applyGesture(fig, fig.motion.idle, t, smooth(0, 0.35, cycle) * (1 - smooth(4, 4.4, cycle)));
  } else {
    fig.idleSince = null;
  }
}

// Pose de victoire. Renvoie l'expression du visage.
export function poseVictory(fig, t) {
  const gesture = applyGesture(fig, fig.motion.win, t, 1);
  fig.phone.visible = !!gesture?.phone;
  return gesture?.mood ?? 'happy';
}

// Complète les réglages d'un perso
export function createMotion(body = {}) {
  return {
    posture: { ...DEFAULT_POSTURE, ...body.posture },
    gait: { ...DEFAULT_GAIT, ...body.gait },
    fight: { ...DEFAULT_FIGHT, ...body.fight },
    idle: body.idle ?? 'talk',
    win: body.win ?? 'triumph',
  };
}
