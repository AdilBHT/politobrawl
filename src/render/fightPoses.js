// Poses de boxe : garde avec les mains, esquives, coups forts, pas chassés.
// Elles servent aux deux styles de figurines (dessin animé et carnaval).
//
// Repères (comme dans motion.js) : le perso regarde vers +z, et +x est à SA gauche.
// Le champ `side` d'un bras ou d'une jambe vaut 1 du côté +x et -1 du côté -x.
// Pencher le buste vers +x = rotation z négative.

import * as THREE from 'three';
import { DODGE, STAMINA, moveDuration } from '../fighters/moves.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;

// --- Placer une main à un endroit précis ---------------------------------------
// « Cinématique inverse » : on choisit où va la main, et le code calcule comment
// plier le coude et tourner l'épaule pour y arriver.

const target = new THREE.Vector3();
const toHand = new THREE.Vector3();
const bend = new THREE.Vector3();
const third = new THREE.Vector3();
const armBasis = new THREE.Matrix4();
const goalBasis = new THREE.Matrix4();
const MAX_STRETCH = 1.35; // les bras peuvent s'étirer un peu (effet dessin animé)

// Repère à 3 axes : le premier suit `dir`, le deuxième s'approche de `hint`
function setBasis(matrix, dir, hint) {
  hint.addScaledVector(dir, -hint.dot(dir)).normalize();
  third.crossVectors(dir, hint);
  matrix.makeBasis(dir, hint, third);
}

// (x, y, z) : position voulue de la main, mesurée depuis le buste
function placeHand(arm, x, y, z) {
  const upper = -arm.elbow.position.y;
  const fore = -arm.hand.position.y;
  target.set(x, y, z).sub(arm.shoulder.position);
  const dist = target.length();
  const stretch = Math.min(MAX_STRETCH, Math.max(1, dist / ((upper + fore) * 0.94)));
  const d = Math.max(Math.abs(upper - fore) + 0.02, Math.min(dist / stretch, upper + fore - 0.001));
  // Angle du coude (loi des cosinus)
  const inner = Math.acos(Math.max(-1, Math.min(1, (upper * upper + fore * fore - d * d) / (2 * upper * fore))));
  const elbow = inner - Math.PI;
  arm.elbow.rotation.set(elbow, 0, 0);
  // Où est la main quand l'épaule ne tourne pas ? Et où doit-elle aller ?
  toHand.set(0, -upper - fore * Math.cos(elbow), -fore * Math.sin(elbow)).normalize();
  setBasis(armBasis, toHand, bend.set(0, -1, -0.001));
  toHand.copy(target).normalize();
  setBasis(goalBasis, toHand, bend.set(arm.side * 0.45, -1, -0.1)); // coudes vers le bas, un peu écartés
  arm.shoulder.quaternion.setFromRotationMatrix(goalBasis.multiply(armBasis.transpose()));
  arm.shoulder.scale.setScalar(stretch);
}

// --- Garde ---------------------------------------------------------------------

// Trouve où mettre les poings pour qu'ils soient bien visibles DEVANT le visage,
// quelle que soit la tête : on « tire un rayon » vers le visage pour mesurer où il
// commence. Calculé une seule fois, à la construction de la figurine.
export function findGuardSpots(fig) {
  const { root, torso, neck, head, arms } = fig;
  const chin = neck.rotation.x;
  neck.rotation.x = GUARD_CHIN;
  root.updateMatrixWorld(true);
  const caster = new THREE.Raycaster();
  const from = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, -1);
  const size = new THREE.Box3();
  const spots = {};
  for (const arm of arms) {
    const fist = size.setFromObject(arm.hand).getSize(from).x / 2 / root.scale.x;
    const radius = Math.min(0.14, fist);
    const x = arm.side * 0.15;
    const y = neck.position.y + 0.1;
    let front = 0.2;
    for (const dx of [-radius, 0, radius]) {
      for (const dy of [-radius, 0, radius, radius * 2]) {
        from.set(x + dx, y + dy, 3);
        torso.localToWorld(from);
        caster.set(from, forward);
        const hit = caster.intersectObject(head, true).find((h) => h.object.visible && !h.object.userData.isOutline);
        if (hit) front = Math.max(front, torso.worldToLocal(hit.point).z);
      }
    }
    spots[arm.side] = { x, y, z: front + radius + 0.03 };
  }
  neck.rotation.x = chin;
  return spots;
}

const GUARD_CHIN = 0.12; // menton rentré

// Les deux poings devant le visage. knock : 0 à 1, les bras encaissent un coup.
// up / out : décalage des poings (m), quand la tête change de place par rapport au buste.
function raiseHands(fig, { knock = 0, parry = false, only = null, up = 0, out = 0 } = {}) {
  for (const arm of fig.arms) {
    if (only !== null && arm.side !== only) continue;
    const spot = fig.guardSpots[arm.side];
    if (parry && arm.side === -1) {
      // Parade : la main droite chasse le coup
      placeHand(arm, spot.x - 0.3 * knock, spot.y + 0.08 * knock, spot.z + 0.12 * knock);
    } else {
      const jitter = knock * 0.03 * arm.side;
      placeHand(arm, spot.x + jitter, spot.y + up - 0.03 * knock, spot.z + out - (parry ? 0 : 0.05 * knock));
    }
  }
}

// Plie les jambes pour descendre de `drop` mètres, les pieds restent au sol.
function crouch(fig, drop) {
  const leg = fig.legSize ? fig.legSize.thigh + fig.legSize.shin : 0.67;
  const down = Math.min(drop, leg * 0.6);
  const angle = Math.acos(1 - down / leg);
  fig.hips.position.y -= down;
  for (const l of fig.legs) {
    l.hip.position.y -= down;
    l.hip.rotation.x = -angle;
    l.knee.rotation.x = angle * 2;
    if (l.foot) l.foot.rotation.x = -angle;
  }
}

// Fatigue, de 0 (en forme) à 1 (à bout de souffle).
export function tiredness(f) {
  if (f.exhausted) return 1;
  return clamp01((STAMINA.showFrom - (f.stamina ?? STAMINA.max)) / STAMINA.showFrom) * 0.8;
}

// Debout ou en marchant : les mains descendent, le dos se courbe, il respire fort.
// Aucun effet ajouté : tout passe par les gestes. Renvoie true s'il est à bout de souffle.
export function poseTired(fig, f, t) {
  const k = tiredness(f);
  if (k <= 0) return false;
  const breath = Math.sin(t * (3 + 5 * k)); // plus il est fatigué, plus il respire vite...
  for (const a of fig.arms) {
    // les poings descendent vers les cuisses
    a.shoulder.rotation.x = lerp(a.shoulder.rotation.x, -0.15, k * 0.9) + breath * 0.06 * k;
    a.elbow.rotation.x = lerp(a.elbow.rotation.x, -0.35, k * 0.9);
  }
  fig.torso.rotation.x += 0.42 * k + breath * 0.09 * k; // ... et plus fort
  fig.neck.rotation.x += 0.12 * k - breath * 0.05 * k;
  return f.exhausted;
}

export function poseGuard(fig, f) {
  const knock = clamp01((f.guardFlash ?? 0) / 8);
  const parry = knock > 0 && f.parryFlash;
  const low = tiredness(f);
  crouch(fig, 0.07 + 0.04 * knock + 0.06 * low);
  fig.torso.rotation.x = parry ? 0.05 : 0.1 + 0.12 * low - 0.28 * knock;
  fig.torso.rotation.y = parry ? 0.35 * knock : 0;
  fig.neck.rotation.set(GUARD_CHIN, 0, 0);
  raiseHands(fig, { knock, parry, up: -0.34 * low }); // fatigué, les mains descendent
}

// --- Esquives --------------------------------------------------------------------

// Renvoie l'expression du visage.
export function poseDodge(fig, f, ctx) {
  const { kind, side, success } = f.dodge;
  const t = ctx.frame ?? f.stateFrame;
  // On entre vite dans l'esquive, on en sort plus doucement
  const k = clamp01(t / 4) * clamp01((DODGE.total - t) / 9 + 0.1);
  const { root, torso, neck, hips } = fig;
  if (kind === 'side') {
    // Le bassin et le buste partent sur le côté, les pieds restent au sol
    crouch(fig, 0.16 * k);
    const shift = 0.16 * side * k;
    hips.position.x = shift;
    for (const l of fig.legs) {
      l.hip.position.x += shift;
      l.hip.rotation.z -= Math.atan(shift / 0.55); // les jambes suivent le bassin
    }
    torso.rotation.set(0.14 * k, -side * 0.3 * k, -side * 0.62 * k);
    neck.rotation.set(GUARD_CHIN, side * 0.15 * k, side * 0.12 * k); // le regard reste sur l'adversaire
    raiseHands(fig);
  } else if (kind === 'duck') {
    crouch(fig, 0.4 * k);
    torso.rotation.set(0.5 * k, 0, 0);
    neck.rotation.set(-0.12 * k, 0, 0);
    raiseHands(fig, { up: 0.2 * k, out: -0.1 * k });
  } else {
    crouch(fig, 0.08 * k);
    root.rotation.x = -0.16 * k;
    torso.rotation.set(-0.42 * k, 0, 0);
    neck.rotation.set(0.2 * k, 0, 0);
    // Un pied en arrière pour tenir l'équilibre
    fig.legs[1].hip.rotation.x += 0.55 * k;
    raiseHands(fig, { up: -0.06 * k });
  }
  return success ? 'smug' : 'focus';
}

// --- Coups forts -------------------------------------------------------------------

// Un coup fort est UN SEUL mouvement continu, jamais figé : on donne quelques poses
// clés [image, valeurs], et une courbe douce passe par toutes. Le bras (ou la jambe)
// part loin derrière, revient et frappe. Dès qu'il part en arrière, on peut esquiver.

// Pente de la courbe à la pose i (nulle aux extrémités et quand le mouvement change de sens).
function slope(keys, i, name) {
  if (i === 0 || i === keys.length - 1) return 0;
  const [t0, a] = keys[i - 1];
  const [t1, b] = keys[i];
  const [t2, c] = keys[i + 1];
  const before = (b[name] - a[name]) / (t1 - t0);
  const after = (c[name] - b[name]) / (t2 - t1);
  if (before * after <= 0) return 0;
  return (2 * before * after) / (before + after); // (ne dépasse jamais les poses clés)
}

// Valeurs à l'image demandée.
export function followKeys(keys, frame) {
  const out = {};
  let i = 0;
  while (i < keys.length - 2 && frame > keys[i + 1][0]) i++;
  const [t0, a] = keys[i];
  const [t1, b] = keys[i + 1];
  const d = t1 - t0;
  const u = clamp01((frame - t0) / d);
  const u2 = u * u;
  const u3 = u2 * u;
  for (const name of Object.keys(a)) {
    out[name] =
      (2 * u3 - 3 * u2 + 1) * a[name] + (u3 - 2 * u2 + u) * d * slope(keys, i, name) +
      (3 * u2 - 2 * u3) * b[name] + (u3 - u2) * d * slope(keys, i + 1, name);
  }
  return out;
}

// Les courbes dépendent des durées du coup : on les garde en mémoire.
const keysCache = new Map();
function cachedKeys(move, build) {
  const id = `${move.anim}|${move.startup}|${move.active}|${move.recovery}`;
  if (!keysCache.has(id)) keysCache.set(id, build(move.startup, move.startup + move.active, moveDuration(move)));
  return keysCache.get(id);
}

// S = impact, E = fin de l'impact, D = fin du coup
const punchKeys = (S, E, D) => {
  const rest = { shoulder: -0.9, turn: 0, out: -0.15, elbow: -1.7, fist: 1, reach: 1, down: 0, root: 0, bend: 0, twist: 0, nod: 0.05, look: 0 };
  return [
    [0, rest],
    [S * 0.55, { shoulder: 1.05, turn: 0, out: 0.65, elbow: -1.95, fist: 1.8, reach: 1, down: 0.07, root: -0.13, bend: -0.14, twist: 0.85, nod: 0.08, look: -0.62 }],
    [S * 0.9, { shoulder: 0.1, turn: 0.1, out: 0.4, elbow: -1.75, fist: 1.8, reach: 1.02, down: 0.18, root: 0.06, bend: 0.18, twist: 0.4, nod: -0.1, look: -0.25 }],
    [S + 2, { shoulder: -1.72, turn: 0.35, out: 0.02, elbow: -0.06, fist: 1.8, reach: 1.25, down: 0.13, root: 0.12, bend: 0.26, twist: -0.6, nod: -0.1, look: 0.45 }],
    [E + 3, { shoulder: -1.6, turn: 0.32, out: 0, elbow: -0.25, fist: 1.6, reach: 1.18, down: 0.12, root: 0.1, bend: 0.24, twist: -0.66, nod: -0.08, look: 0.48 }],
    [D, rest],
  ];
};

const kickKeys = (S, E, D) => {
  const rest = { hip: 0, yaw: 0, knee: 0.12, reach: 0, foot: 0, down: 0, root: 0, bend: 0, twist: 0, tilt: 0, nod: 0.05, look: 0, roll: 0 };
  return [
    [0, rest],
    // la jambe part loin derrière, comme pour tirer dans un ballon
    [S * 0.5, { hip: 0.95, yaw: 0, knee: 1.1, reach: 0, foot: 0.2, down: 0.06, root: 0.1, bend: 0.12, twist: -0.35, tilt: 0, nod: -0.1, look: 0.3, roll: 0 }],
    // elle revient : genou levé sur le côté
    [S * 0.86, { hip: -1.15, yaw: 0.75, knee: 1.75, reach: 0.15, foot: 0.05, down: 0.09, root: -0.04, bend: -0.06, twist: 0.35, tilt: 0.2, nod: 0.1, look: -0.28, roll: -0.12 }],
    // elle se tend en hauteur et balaie
    [S + 2.5, { hip: -2.08, yaw: 0.7, knee: 0.3, reach: 1, foot: 0, down: 0.03, root: -0.02, bend: -0.22, twist: 0.3, tilt: 0.38, nod: 0.14, look: -0.22, roll: -0.22 }],
    [E + 1, { hip: -2.0, yaw: -0.8, knee: 0.12, reach: 0.95, foot: 0, down: 0.02, root: 0, bend: -0.24, twist: -0.32, tilt: 0.36, nod: 0.14, look: 0.25, roll: -0.22 }],
    [E + (D - E) * 0.45, { hip: -0.95, yaw: -0.42, knee: 1.15, reach: 0.15, foot: 0.05, down: 0.05, root: 0, bend: -0.04, twist: -0.16, tilt: 0.12, nod: 0.08, look: 0.1, roll: -0.08 }],
    [D, rest],
  ];
};

// Grosse droite (ou gauche).
export function poseHeavyPunch(fig, f, ctx) {
  const side = f.attack.arm || -1;
  const arm = fig.arms.find((a) => a.side === side);
  const frame = ctx.frame ?? f.stateFrame;
  const k = followKeys(cachedKeys(ctx.move, punchKeys), frame);
  raiseHands(fig, { only: -side });
  crouch(fig, k.down);
  fig.root.rotation.x = k.root;
  fig.torso.rotation.set(k.bend, side * k.twist, 0);
  fig.neck.rotation.set(k.nod, side * k.look, 0);
  arm.shoulder.rotation.set(k.shoulder, side * k.turn, side * k.out);
  arm.elbow.rotation.set(k.elbow, 0, 0);
  arm.shoulder.scale.setScalar(k.reach);
  arm.hand.scale.setScalar(k.fist);
  return frame < ctx.move.startup * 0.5 ? 'angry' : 'shout';
}

const legTurn = new THREE.Euler(0, 0, 0, 'YXZ');

// Grand coup de pied circulaire, en hauteur.
export function poseHeavyKick(fig, f, ctx) {
  const leg = fig.legs[1]; // jambe gauche du perso (+x)
  const frame = ctx.frame ?? f.stateFrame;
  const k = followKeys(cachedKeys(ctx.move, kickKeys), frame);
  raiseHands(fig);
  crouch(fig, k.down);
  fig.root.rotation.x = k.root;
  leg.hip.quaternion.setFromEuler(legTurn.set(k.hip, k.yaw, 0, 'YXZ'));
  leg.hip.scale.setScalar(1 + (1.35 * (fig.legSize?.kickStretch ?? 1) - 1) * k.reach);
  leg.knee.rotation.x = k.knee;
  if (leg.foot) leg.foot.rotation.x = k.foot;
  fig.torso.rotation.set(k.bend, k.twist, k.tilt);
  fig.neck.rotation.set(k.nod, k.look, k.roll);
  return frame < ctx.move.startup * 0.5 ? 'angry' : 'shout';
}

// --- Pas -----------------------------------------------------------------------------

// Pas chassés : de côté, les jambes s'ouvrent et se referment.
// across : -1 à 1, part du déplacement qui se fait de côté.
export function sideSteps(fig, phase, across, strength) {
  const open = Math.abs(across) * strength * (0.5 + 0.5 * Math.sin(phase * 1.15));
  for (const l of fig.legs) {
    l.hip.rotation.z += l.side * open * 0.42;
    l.knee.rotation.x += open * 0.12;
  }
}

// --- Transitions douces ----------------------------------------------------------------

// Les poses sont calculées d'un coup. Ici, on glisse de l'ancienne vers la nouvelle :
// les mains se lèvent vraiment, au lieu d'apparaître devant le visage.
export function createPoseSmoother(fig) {
  const joints = [
    fig.root,
    fig.hips,
    fig.torso,
    fig.neck,
    ...fig.arms.flatMap((a) => [a.shoulder, a.elbow]),
    ...fig.legs.flatMap((l) => [l.hip, l.knee, l.foot]),
  ].filter(Boolean);
  let memory = null;
  return (dt, speed) => {
    if (!memory) {
      memory = joints.map((o) => ({ o, q: o.quaternion.clone(), p: o.position.clone(), s: o.scale.clone() }));
      return;
    }
    const k = 1 - Math.exp(-speed * dt);
    for (const { o, q, p, s } of memory) {
      o.quaternion.copy(q.slerp(o.quaternion, k));
      o.position.copy(p.lerp(o.position, k));
      o.scale.copy(s.lerp(o.scale, k));
    }
  };
}
