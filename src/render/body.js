// Corps des figurines de carnaval : une veste sculptée, aux proportions de chaque perso.
//
// Le squelette est le même que celui de l'ancien style (bassin > torse > épaules >
// coudes > mains ; hanches > genoux > pieds ; cou > tête) : toutes les poses de combat
// marchent donc avec n'importe quel corps. Seul le DESSIN change : la zone où l'on
// peut être touché est la même pour tous (voir game/combat.js).
//
// Réglages (champ `body.shape` dans src/fighters/bodies.js), 1 = moyen :
//   legs / torso / arms   longueur des jambes, du buste, des bras
//   shoulders / chest / waist / hips   largeur des épaules, de la poitrine, de la taille, du bassin
//   limbs / hands / feet / head        épaisseur des membres, taille des mains, des pieds, de la tête
//   stance                écartement des pieds

import * as THREE from 'three';
import { addNormalOutline } from './papier.js';

export const DEFAULT_SHAPE = {
  legs: 1,
  torso: 1,
  arms: 1,
  shoulders: 1,
  chest: 1,
  waist: 1,
  hips: 1,
  limbs: 1,
  hands: 1,
  feet: 1,
  head: 1,
  stance: 1,
};

const lerp = (a, b, t) => a + (b - a) * t;
const BOXY = 2.6; // forme des tranches du buste : 2 = ovale, plus grand = plus carré

// Forme lisse qui passe par des tranches [y, demi-largeur, demi-épaisseur]
function createLoft(slices) {
  // Largeur et épaisseur à la hauteur y (transitions douces entre les tranches)
  const at = (y) => {
    let i = 0;
    while (i < slices.length - 2 && y > slices[i + 1][0]) i++;
    const [y0, w0, d0] = slices[i];
    const [y1, w1, d1] = slices[i + 1];
    const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
    const k = t * t * (3 - 2 * t);
    return { w: lerp(w0, w1, k), d: lerp(d0, d1, k) };
  };
  // Profondeur de la surface devant, au point (x, y)
  const frontZ = (x, y) => {
    const { w, d } = at(y);
    return d * (1 - Math.min(0.98, Math.abs(x) / w) ** BOXY) ** (1 / BOXY);
  };
  const build = (rings = 14, around = 20) => {
    const yMin = slices[0][0];
    const yMax = slices[slices.length - 1][0];
    const positions = [];
    const indices = [];
    for (let r = 0; r <= rings; r++) {
      const y = lerp(yMin, yMax, r / rings);
      const { w, d } = at(y);
      for (let j = 0; j < around; j++) {
        const a = (j / around) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const x = Math.sign(c) * Math.abs(c) ** (2 / BOXY) * w;
        const z = Math.sign(s) * Math.abs(s) ** (2 / BOXY) * d;
        positions.push(x, y, z);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let j = 0; j < around; j++) {
        const a = r * around + j;
        const b = r * around + ((j + 1) % around);
        indices.push(a, a + around, b, b, a + around, b + around);
      }
    }
    // Fond et dessus fermés
    const bottom = positions.length / 3;
    positions.push(0, yMin, 0, 0, yMax, 0);
    const top = rings * around;
    for (let j = 0; j < around; j++) {
      const next = (j + 1) % around;
      indices.push(bottom, j, next, bottom + 1, top + next, top + j);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };
  return { frontZ, build };
}

// Morceau de tissu posé sur le devant du buste.
//   edges(t) → [x gauche, x droite, y] ; t de 0 (en haut) à 1 (en bas)
function createPatch(frontZ, edges, offset, rows = 8, cols = 4) {
  const positions = [];
  const indices = [];
  for (let r = 0; r <= rows; r++) {
    const [x0, x1, y] = edges(r / rows);
    for (let c = 0; c <= cols; c++) {
      const x = lerp(x0, x1, c / cols);
      positions.push(x, y, frontZ(x, y) + offset);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + cols + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Construit le corps. mesh(géométrie, matière, { outline, shadow }) vient de figure.js.
export function buildCarnivalBody(look, mats, mesh) {
  const b = { ...DEFAULT_SHAPE, ...look.body?.shape };
  const root = new THREE.Group(); // pieds au sol (y = 0)

  // Hauteurs calculées pour que les semelles touchent exactement le sol
  const legY = 0.67 * b.legs + 0.045 * b.feet;
  const hipY = legY + 0.04;

  // --- Bassin et veste ---
  const hips = new THREE.Group();
  hips.position.y = hipY;
  root.add(hips);
  const pelvis = createLoft([
    [-0.17, 0.17 * b.hips, 0.13 * b.hips],
    [-0.06, 0.23 * b.hips, 0.16 * b.hips],
    [0.06, 0.22 * b.hips, 0.15 * b.hips],
  ]);
  hips.add(addNormalOutline(mesh(pelvis.build(4, 16), mats.trousers, { shadow: true }), 0.012));

  const torso = new THREE.Group();
  hips.add(torso);
  const T = b.torso;
  const jacket = createLoft([
    [-0.1, 0.265 * b.hips, 0.19 * b.hips],
    [0.12 * T, 0.25 * b.waist, 0.18 * b.waist],
    [0.38 * T, 0.31 * b.chest, 0.225 * b.chest],
    [0.54 * T, lerp(0.31 * b.chest, 0.35 * b.shoulders, 0.75), 0.18 * b.chest],
    [0.62 * T, 0.27 * b.shoulders, 0.14],
    [0.69 * T, 0.11, 0.1],
  ]);
  torso.add(addNormalOutline(mesh(jacket.build(), mats.suit, { shadow: true }), 0.015));
  const onChest = (edges, offset, mat) => torso.add(mesh(createPatch(jacket.frontZ, edges, offset), mat));
  // Chemise en V, revers de la veste, cravate, boutons
  const vTop = 0.62 * T;
  const vBottom = 0.27 * T;
  const vHalf = (t) => 0.1 * (1 - t);
  const vY = (t) => lerp(vTop, vBottom, t);
  onChest((t) => [-vHalf(t), vHalf(t), vY(t)], 0.004, mats.shirt);
  for (const side of [-1, 1]) {
    const lapel = (t) => 0.055 * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.75)) + 0.008;
    onChest(
      (t) => {
        const inner = side * vHalf(t);
        const outer = side * (vHalf(t) + lapel(t));
        return side < 0 ? [outer, inner, vY(t)] : [inner, outer, vY(t)];
      },
      0.009,
      mats.lapel,
    );
  }
  if (look.tie !== null && look.tie !== undefined) {
    const half = (t) => (t < 0.12 ? lerp(0.026, 0.017, t / 0.12) : t < 0.85 ? lerp(0.017, 0.034, (t - 0.12) / 0.73) : lerp(0.034, 0, (t - 0.85) / 0.15));
    onChest((t) => [-half(t), half(t), lerp(vTop - 0.01, vBottom - 0.01, t)], 0.012, mats.tie);
  }
  for (const y of [0.2 * T, 0.11 * T]) {
    const button = mesh(new THREE.SphereGeometry(0.016, 8, 6), mats.lapel);
    button.position.set(0, y, jacket.frontZ(0, y) + 0.006);
    torso.add(button);
  }
  // Petit badge à la couleur du perso (aide à le repérer)
  const badge = mesh(new THREE.SphereGeometry(0.036, 10, 8), mats.badge);
  badge.position.set(0.19 * b.chest, 0.45 * T, jacket.frontZ(0.19 * b.chest, 0.45 * T) + 0.01);
  torso.add(badge);

  const neck = new THREE.Group();
  neck.position.y = 0.66 * T;
  torso.add(neck);

  // --- Bras : épaule > haut du bras > coude > avant-bras > main ---
  const arms = [];
  for (const side of [-1, 1]) {
    const A = b.arms;
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (0.35 * b.shoulders + 0.005), 0.53 * T, 0);
    torso.add(shoulder);
    shoulder.add(mesh(new THREE.SphereGeometry(0.093 * b.limbs, 14, 10), mats.suit, { outline: 0.018 }));
    const upper = mesh(new THREE.CapsuleGeometry(0.085, 0.18, 4, 10), mats.suit, { outline: 0.018, shadow: true });
    upper.position.y = -0.15 * A;
    upper.scale.set(b.limbs, A, b.limbs);
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.3 * A;
    shoulder.add(elbow);
    const fore = mesh(new THREE.CapsuleGeometry(0.075, 0.16, 4, 10), mats.suit, { outline: 0.016 });
    fore.position.y = -0.12 * A;
    fore.scale.set(b.limbs, A * 0.95, b.limbs);
    elbow.add(fore);
    const cuff = mesh(new THREE.CylinderGeometry(0.066 * b.limbs, 0.07 * b.limbs, 0.035, 12), mats.shirt);
    cuff.position.y = -0.232 * A;
    elbow.add(cuff);
    // La main est un groupe : certains coups la grossissent
    const hand = new THREE.Group();
    hand.position.y = -0.3 * A;
    elbow.add(hand);
    const palm = mesh(new THREE.SphereGeometry(0.095 * b.hands, 12, 10), mats.skin, { outline: 0.016 });
    hand.add(palm);
    const thumb = mesh(new THREE.SphereGeometry(0.04 * b.hands, 8, 6), mats.skin, { outline: 0.01 });
    thumb.position.set(-side * 0.075 * b.hands, 0.01, 0.055 * b.hands);
    hand.add(thumb);
    arms.push({ side, shoulder, elbow, hand });
  }
  // Téléphone dans la main droite (selfie)
  const phone = mesh(new THREE.BoxGeometry(0.1, 0.17, 0.02), mats.dark);
  phone.position.set(0, -0.05, 0.08);
  phone.visible = false;
  arms[1].hand.add(phone);

  // --- Jambes : hanche > cuisse > genou > tibia > chaussure ---
  const legs = [];
  for (const side of [-1, 1]) {
    const L = b.legs;
    const hip = new THREE.Group();
    hip.position.set(side * 0.125 * b.hips * b.stance, legY, 0);
    root.add(hip);
    const thigh = mesh(new THREE.CapsuleGeometry(0.1, 0.18, 4, 10), mats.trousers, { outline: 0.018, shadow: true });
    thigh.position.y = -0.18 * L;
    thigh.scale.set(b.limbs, L, b.limbs);
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.36 * L;
    hip.add(knee);
    const shin = mesh(new THREE.CapsuleGeometry(0.09, 0.17, 4, 10), mats.trousers, { outline: 0.016 });
    shin.position.y = -0.15 * L;
    shin.scale.set(b.limbs, L, b.limbs);
    knee.add(shin);
    // Chaussure arrondie : semelle à plat, bout bombé
    const shoe = mesh(new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.shoe, { outline: 0.012 });
    shoe.scale.set(0.082 * b.feet, 0.105 * b.feet, 0.155 * b.feet);
    shoe.position.set(0, -0.045 * b.feet, 0.055 * b.feet);
    const foot = new THREE.Group(); // pivote à la cheville
    foot.position.y = -0.31 * L;
    foot.add(shoe);
    knee.add(foot);
    legs.push({ side, hip, knee, foot });
  }

  // Mesures pour poser les pieds au sol (voir plantFeet dans motion.js)
  const legSize = {
    thigh: 0.36 * b.legs,
    shin: 0.31 * b.legs,
    sole: 0.045 * b.feet,
    heel: -0.1 * b.feet,
    toe: 0.21 * b.feet,
    // Étirement de la jambe à l'impact d'un coup de pied (effet dessin animé) : la zone
    // de frappe est la même pour tous, donc une jambe courte doit paraître porter aussi loin.
    kickStretch: Math.max(1, 1 / b.legs),
  };
  return { root, hips, torso, neck, arms, legs, phone, hipY, legY, legSize, headScale: b.head };
}
