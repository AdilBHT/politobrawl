// Mesure d'un visage pour la caricature « scientifique ».
//
// 1. MediaPipe place 478 points sur le visage d'une photo.
// 2. On redresse le visage (on annule l'inclinaison de la tête).
// 3. On calcule des proportions (ex. : largeur de la bouche / largeur du visage).
//    Ce sont des RAPPORTS : la taille de la photo ne compte pas.
// 4. On compare chaque proportion à la MOYENNE D'UN GROUPE de visages mesurés avec
//    le même outil (les persos du jeu, fichier facePopulation.json) :
//      réglage = (proportion mesurée - moyenne du groupe) / écart type du groupe
//    0 = comme la moyenne, +1 = nettement plus que les autres, -1 = nettement moins.
//    On caricature donc ce qui distingue chacun des autres (et les petites erreurs
//    de l'outil, les mêmes pour tout le monde, s'annulent).
//    Tant que le groupe est trop petit (< 3 visages), on compare au visage moyen de
//    MediaPipe (CANONICAL_FACE), moins fiable.

import { CANONICAL_FACE } from './canonicalFace.js';

// Quelques points de MediaPipe (numéros officiels du maillage de 468 points)
const P = {
  top: 10, // haut du front (vers la racine des cheveux)
  glabella: 9, // entre les sourcils
  nasion: 168, // racine du nez
  noseTip: 1,
  subnasale: 2, // sous le nez
  alaR: 129,
  alaL: 358, // ailes du nez
  chin: 152,
  cheekR: 234,
  cheekL: 454, // largeur du visage (pommettes / oreilles)
  jawR: 172,
  jawL: 397, // angles de la mâchoire
  templeR: 54,
  templeL: 284,
  cheekFrontR: 205,
  cheekFrontL: 425,
  eyeOutR: 33,
  eyeInR: 133,
  eyeOutL: 263,
  eyeInL: 362,
  lidUpR: 159,
  lidLowR: 145,
  lidUpL: 386,
  lidLowL: 374,
  browR: 105,
  browL: 334,
  mouthR: 61,
  mouthL: 291,
  lipTop: 0,
  lipUpIn: 13,
  lipLowIn: 14,
  lipBottom: 17,
};

const d2 = (pts, a, b) => Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);

// Les proportions mesurées. kind 'ratio' : comparé en pourcentage ; 'diff' : comparé
// en différence (pour les valeurs proches de 0, comme une inclinaison).
// spread = « écart type » estimé ; sign = -1 si le réglage va dans l'autre sens.
const MEASURES = {
  width: { kind: 'ratio', spread: 0.06, fn: (p, H, W) => W / H },
  jaw: { kind: 'ratio', spread: 0.07, fn: (p, H, W) => d2(p, P.jawR, P.jawL) / W },
  temples: { kind: 'ratio', spread: 0.06, fn: (p, H, W) => d2(p, P.templeR, P.templeL) / W },
  pear: { kind: 'ratio', spread: 0.07, fn: (p) => d2(p, P.jawR, P.jawL) / d2(p, P.templeR, P.templeL) },
  chin: { kind: 'ratio', spread: 0.12, fn: (p, H) => d2(p, P.lipBottom, P.chin) / H },
  forehead: { kind: 'ratio', spread: 0.12, fn: (p, H) => d2(p, P.top, P.glabella) / H },
  noseLength: { kind: 'ratio', spread: 0.08, fn: (p, H) => d2(p, P.nasion, P.subnasale) / H },
  noseWidth: { kind: 'ratio', spread: 0.1, fn: (p, H, W) => d2(p, P.alaR, P.alaL) / W },
  noseSize: {
    kind: 'ratio',
    spread: 0.15,
    fn: (p, H, W) => (p[P.noseTip][2] - (p[P.cheekFrontR][2] + p[P.cheekFrontL][2]) / 2) / W,
  },
  noseTip: { kind: 'diff', spread: 0.012, fn: (p, H) => (p[P.noseTip][1] - p[P.subnasale][1]) / H },
  eyeGap: { kind: 'ratio', spread: 0.07, fn: (p, H, W) => d2(p, P.eyeInR, P.eyeInL) / W },
  eyeSize: { kind: 'ratio', spread: 0.08, fn: (p, H, W) => (d2(p, P.eyeOutR, P.eyeInR) + d2(p, P.eyeOutL, P.eyeInL)) / 2 / W },
  eyeHeight: {
    kind: 'ratio',
    spread: 0.05,
    fn: (p, H) => ((p[P.eyeInR][1] + p[P.eyeInL][1] + p[P.eyeOutR][1] + p[P.eyeOutL][1]) / 4 - p[P.chin][1]) / H,
  },
  eyeTilt: {
    kind: 'diff',
    spread: 0.05,
    fn: (p) => {
      const r = (p[P.eyeOutR][1] - p[P.eyeInR][1]) / Math.abs(p[P.eyeOutR][0] - p[P.eyeInR][0]);
      const l = (p[P.eyeOutL][1] - p[P.eyeInL][1]) / Math.abs(p[P.eyeOutL][0] - p[P.eyeInL][0]);
      return (r + l) / 2;
    },
  },
  lids: {
    kind: 'ratio',
    spread: 0.18,
    sign: -1, // œil peu ouvert = paupières lourdes
    fn: (p) => (d2(p, P.lidUpR, P.lidLowR) / d2(p, P.eyeOutR, P.eyeInR) + d2(p, P.lidUpL, P.lidLowL) / d2(p, P.eyeOutL, P.eyeInL)) / 2,
  },
  browHeight: {
    kind: 'ratio',
    spread: 0.2,
    fn: (p, H) => ((p[P.browR][1] + p[P.browL][1]) / 2 - (p[P.lidUpR][1] + p[P.lidUpL][1]) / 2) / H,
  },
  mouthWidth: { kind: 'ratio', spread: 0.08, fn: (p, H, W) => d2(p, P.mouthR, P.mouthL) / W },
  lips: { kind: 'ratio', spread: 0.2, fn: (p, H) => (d2(p, P.lipTop, P.lipUpIn) + d2(p, P.lipLowIn, P.lipBottom)) / H },
};
export const MEASURED_KEYS = Object.keys(MEASURES);

export function rawMeasures(pts) {
  const H = d2(pts, P.top, P.chin);
  const W = d2(pts, P.cheekR, P.cheekL);
  const out = {};
  for (const [k, m] of Object.entries(MEASURES)) out[k] = m.fn(pts, H, W);
  return out;
}

// Visage moyen : points en tableau [x, y, z]
const canonicalPts = [];
for (let i = 0; i < CANONICAL_FACE.length; i += 3) canonicalPts.push([CANONICAL_FACE[i], CANONICAL_FACE[i + 1], CANONICAL_FACE[i + 2]]);
export const MEAN_MEASURES = rawMeasures(canonicalPts);

// Redresse les points de la photo : x droite, y haut, z vers l'appareil, centrés,
// puis on annule la rotation de la tête (matrice donnée par MediaPipe).
export function alignLandmarks(landmarks, imgW, imgH, matrix) {
  let pts = landmarks.slice(0, 468).map((l) => [l.x * imgW, -l.y * imgH, -l.z * imgW]);
  const c = [0, 0, 0];
  for (const p of pts) for (let i = 0; i < 3; i++) c[i] += p[i] / pts.length;
  pts = pts.map((p) => [p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
  if (matrix) {
    // Matrice 4×4 rangée par colonnes : la partie 3×3 = rotation (× échelle)
    const m = matrix;
    const cols = [
      [m[0], m[1], m[2]],
      [m[4], m[5], m[6]],
      [m[8], m[9], m[10]],
    ].map((v) => {
      const n = Math.hypot(...v);
      return v.map((x) => x / n);
    });
    // On applique la rotation inverse (transposée) : coordonnée = produit par chaque colonne
    pts = pts.map((p) => cols.map((col) => col[0] * p[0] + col[1] * p[1] + col[2] * p[2]));
  } else {
    // Secours : on remet juste les yeux à l'horizontale
    const a = Math.atan2(pts[P.eyeOutL][1] - pts[P.eyeOutR][1], pts[P.eyeOutL][0] - pts[P.eyeOutR][0]);
    const cos = Math.cos(-a);
    const sin = Math.sin(-a);
    pts = pts.map(([x, y, z]) => [x * cos - y * sin, x * sin + y * cos, z]);
  }
  return pts;
}

// Mesure un visage aligné : renvoie les réglages (0 = moyenne) et les détails.
export function measureFace(pts) {
  const raw = rawMeasures(pts);
  const face = {};
  const details = {};
  for (const [k, m] of Object.entries(MEASURES)) {
    const mean = MEAN_MEASURES[k];
    let v = m.kind === 'ratio' ? (raw[k] / mean - 1) / m.spread : (raw[k] - mean) / m.spread;
    v *= m.sign ?? 1;
    face[k] = Math.max(-3, Math.min(3, Math.round(v * 100) / 100));
    details[k] = { raw: raw[k], mean, value: face[k] };
  }
  return { face, details };
}

// Contrôles de qualité de la photo (tête tournée, expression pas neutre).
// Renvoie les messages et les mesures faussées à ignorer (skip).
export function photoWarnings(pts, matrix, blendshapes) {
  const messages = [];
  const skip = new Set();
  if (matrix) {
    // Angle de la tête : regard (axe z du visage) par rapport à l'appareil
    const zAxis = [matrix[8], matrix[9], matrix[10]];
    const n = Math.hypot(...zAxis);
    const yaw = (Math.atan2(zAxis[0] / n, zAxis[2] / n) * 180) / Math.PI;
    const pitch = (Math.asin(-zAxis[1] / n) * 180) / Math.PI;
    if (Math.abs(yaw) > 15) messages.push(`Tête tournée de ${Math.round(Math.abs(yaw))}° : prends une photo plus de face.`);
    if (Math.abs(pitch) > 15) messages.push(`Tête penchée de ${Math.round(Math.abs(pitch))}° (haut / bas).`);
  }
  const bs = Object.fromEntries((blendshapes ?? []).map((c) => [c.categoryName, c.score]));
  const smile = Math.max(bs.mouthSmileLeft ?? 0, bs.mouthSmileRight ?? 0);
  if (smile > 0.35) {
    messages.push('Sourire : largeur de bouche et lèvres ignorées (préférer un visage neutre).');
    ['mouthWidth', 'lips', 'lids'].forEach((k) => skip.add(k));
  }
  if ((bs.jawOpen ?? 0) > 0.2) {
    messages.push('Bouche ouverte : menton et lèvres ignorés.');
    ['chin', 'lips', 'mouthWidth'].forEach((k) => skip.add(k));
  }
  if ((bs.browInnerUp ?? 0) > 0.4 || Math.max(bs.browOuterUpLeft ?? 0, bs.browOuterUpRight ?? 0) > 0.4) {
    messages.push('Sourcils levés : leur hauteur est ignorée.');
    skip.add('browHeight');
  }
  if (Math.max(bs.eyeBlinkLeft ?? 0, bs.eyeBlinkRight ?? 0) > 0.5) {
    messages.push('Yeux mi-clos : paupières ignorées.');
    skip.add('lids');
  }
  return { messages, skip: [...skip] };
}

// --- Comparaison à un groupe de visages ---
// entries : [{ raw: {mesure: valeur}, skip: [mesures ignorées] }]
export function populationStats(entries) {
  const stats = {};
  for (const k of MEASURED_KEYS) {
    const vals = entries.filter((e) => !e.skip?.includes(k) && Number.isFinite(e.raw?.[k])).map((e) => e.raw[k]);
    if (vals.length < 3) continue;
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length - 1));
    // Écart type minimum (évite d'exagérer des différences minuscules)
    const floor = MEASURES[k].kind === 'ratio' ? Math.abs(mean) * 0.02 : 0.005;
    stats[k] = { mean, sd: Math.max(sd, floor), n: vals.length };
  }
  return stats;
}

// Réglages du visage à partir des mesures brutes : comparé au groupe si possible,
// sinon au visage moyen de MediaPipe.
export function faceFromRaw(raw, stats, skip = []) {
  const face = {};
  for (const [k, m] of Object.entries(MEASURES)) {
    if (skip.includes(k) || !Number.isFinite(raw[k])) continue;
    let v;
    if (stats?.[k]) v = (raw[k] - stats[k].mean) / stats[k].sd;
    else {
      const mean = MEAN_MEASURES[k];
      v = m.kind === 'ratio' ? (raw[k] / mean - 1) / m.spread : (raw[k] - mean) / m.spread;
    }
    v *= m.sign ?? 1;
    face[k] = Math.max(-3, Math.min(3, Math.round(v * 100) / 100));
  }
  return face;
}

// Moyenne des mesures brutes de plusieurs photos (en ignorant les mesures faussées)
export function averageRaw(photos) {
  const raw = {};
  const skip = [];
  for (const k of MEASURED_KEYS) {
    const vals = photos.filter((p) => !p.skip.includes(k)).map((p) => p.raw[k]);
    if (vals.length) raw[k] = vals.reduce((a, b) => a + b, 0) / vals.length;
    else skip.push(k);
  }
  return { raw, skip };
}

// Pour dessiner les mesures sur la photo : paires de points reliés
export const MEASURE_LINES = [
  [P.top, P.chin],
  [P.cheekR, P.cheekL],
  [P.jawR, P.jawL],
  [P.templeR, P.templeL],
  [P.nasion, P.subnasale],
  [P.alaR, P.alaL],
  [P.eyeOutR, P.eyeInR],
  [P.eyeOutL, P.eyeInL],
  [P.eyeInR, P.eyeInL],
  [P.mouthR, P.mouthL],
  [P.lipTop, P.lipBottom],
  [P.lipBottom, P.chin],
];
