// Poses de boxe : garde avec les mains, esquives, coups forts, pas chassés.
// Elles servent aux deux styles de figurines (dessin animé et carnaval).
//
// Repères (comme dans motion.js) : le perso regarde vers +z, et +x est à SA gauche.
// Le champ `side` d'un bras ou d'une jambe vaut 1 du côté +x et -1 du côté -x.
// Pencher le buste vers +x = rotation z négative.

import * as THREE from 'three';
import { DODGE, dodgeOpensAt } from '../fighters/moves.js';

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

export function poseGuard(fig, f) {
  const knock = clamp01((f.guardFlash ?? 0) / 8);
  const parry = knock > 0 && f.parryFlash;
  crouch(fig, 0.07 + 0.04 * knock);
  fig.torso.rotation.x = parry ? 0.05 : 0.1 - 0.28 * knock;
  fig.torso.rotation.y = parry ? 0.35 * knock : 0;
  fig.neck.rotation.set(GUARD_CHIN, 0, 0);
  raiseHands(fig, { knock, parry });
}

// --- Esquives --------------------------------------------------------------------

// Renvoie l'expression du visage.
export function poseDodge(fig, f) {
  const { kind, side, success } = f.dodge;
  const t = f.stateFrame;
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

// Un coup fort se prépare en deux temps, pour qu'on voie venir le bon moment :
//   1. il ARME : le bras (ou la jambe) part loin derrière ;
//   2. il S'ÉLANCE, bouche ouverte : il se ramasse d'un coup (poing) ou lève très haut
//      le genou (pied). À partir de là, appuyer sur Esquive évite le coup.
// Renvoie { arm, go } : avancement de chaque temps, de 0 à 1.
function windupPhases(f, move) {
  return { arm: clamp01(f.stateFrame / 9), go: clamp01((f.stateFrame - dodgeOpensAt(move) + 1) / 6) };
}

// Grosse droite (ou gauche) : le bras part loin derrière, puis frappe tout droit.
export function poseHeavyPunch(fig, f, ctx) {
  const side = f.attack.arm || -1;
  const arm = fig.arms.find((a) => a.side === side);
  const windup = f.stateFrame <= ctx.move.startup;
  raiseHands(fig, { only: -side });
  if (windup) {
    const { arm: k, go } = windupPhases(f, ctx.move);
    const shake = go === 1 ? Math.sin(ctx.t * 55) * 0.03 : 0;
    crouch(fig, lerp(0.02 * k, 0.24, go));
    fig.root.rotation.x = lerp(-0.16 * k, 0.16, go);
    fig.torso.rotation.set(lerp(-0.2 * k, 0.38, go), side * lerp(0.7 * k, 0.95, go) + shake, 0);
    fig.neck.rotation.set(lerp(0.12 * k, -0.3, go), -side * lerp(0.55 * k, 0.75, go), 0);
    arm.shoulder.rotation.set(lerp(-0.9, 1.0, k), 0, side * (0.1 + 0.55 * k));
    arm.elbow.rotation.set(lerp(-1.7, -1.9, k), 0, 0);
    arm.hand.scale.setScalar(1 + 0.8 * k);
    return go > 0 ? 'shout' : 'angry';
  }
  const e = ctx.ext;
  crouch(fig, 0.12 * e);
  fig.torso.rotation.set(0.22 * e, -side * 0.6 * e, 0);
  fig.neck.rotation.set(-0.1 * e, side * 0.45 * e, 0);
  arm.shoulder.rotation.set(lerp(-0.9, -1.75, e), side * 0.35 * e, 0);
  arm.elbow.rotation.set(lerp(-1.7, -0.05, e), 0, 0);
  arm.shoulder.scale.setScalar(lerp(1, 1.25, e));
  arm.hand.scale.setScalar(1 + 0.8 * e);
  return 'shout';
}

const legTurn = new THREE.Euler(0, 0, 0, 'YXZ');

// Grand coup de pied circulaire, en hauteur.
export function poseHeavyKick(fig, f, ctx) {
  const leg = fig.legs[1]; // jambe gauche du perso (+x)
  const other = fig.legs[0];
  const windup = f.stateFrame <= ctx.move.startup;
  raiseHands(fig);
  if (windup) {
    // 1. la jambe part loin derrière, comme pour tirer dans un ballon ;
    // 2. le genou monte très haut devant, et le buste bascule
    const { arm: k, go } = windupPhases(f, ctx.move);
    const shake = go === 1 ? Math.sin(ctx.t * 55) * 0.03 : 0;
    crouch(fig, lerp(0.05 * k, 0.12, go));
    fig.root.rotation.x = lerp(0.1 * k, -0.14, go);
    leg.hip.quaternion.setFromEuler(legTurn.set(lerp(0.95 * k, -2.05, go), lerp(0, 0.3, go), 0, 'YXZ'));
    leg.knee.rotation.x = lerp(1.0 * k, 1.75, go);
    if (leg.foot) leg.foot.rotation.x = 0.2 * k;
    fig.torso.rotation.set(lerp(0.1 * k, -0.2, go), lerp(-0.35 * k, 0.45, go) + shake, 0.25 * go);
    fig.neck.rotation.set(lerp(-0.12 * k, 0.25, go), lerp(0.3 * k, -0.35, go), -0.15 * go);
    return go > 0 ? 'shout' : 'angry';
  }
  const e = ctx.ext;
  const sweep = lerp(1.35, -0.9, ctx.activeProgress); // de l'extérieur vers l'intérieur
  leg.hip.quaternion.setFromEuler(legTurn.set(-2.15 * e, sweep * e, 0, 'YXZ'));
  leg.hip.scale.setScalar(lerp(1, 1.35 * (fig.legSize?.kickStretch ?? 1), e));
  leg.knee.rotation.x = lerp(0.6, 0.05, e);
  other.knee.rotation.x = 0.12;
  fig.torso.rotation.set(-0.25 * e, sweep * 0.4 * e, 0.4 * e);
  fig.neck.rotation.set(0.15 * e, -sweep * 0.3 * e, -0.25 * e);
  return 'shout';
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
