// Les figurines des personnages : grosse tête, petit corps, style dessin animé.
//
// Une figurine est un « squelette » de groupes emboîtés (bassin > torse > épaules >
// coudes > mains, bassin > hanches > genoux > pieds, cou > tête). Pour l'animer, on
// tourne ces articulations : c'est le code qui calcule les poses (pas de fichier
// d'animation).
//
// Chaque personnalité est reconnaissable à sa coiffure, sa tenue et ses accessoires
// (voir `look` dans characters.js). Jeu satirique : on caricature le personnage public.

import * as THREE from 'three';
import { toonMaterial, addOutline } from './toon.js';
import { papierMaterial, papierOutlineMaterial } from './papier.js';
import { buildCarnivalHead, HEAD_R } from './head.js';
import { addCracks } from './cracks.js';
import { buildSculptedHair } from './hair.js';
import { buildGlasses } from './glasses.js';
import { buildCarnivalBody } from './body.js';
import { createMotion, poseBody, poseVictory } from './motion.js';
import { findGuardSpots, poseDodge, poseGuard, poseHeavyPunch, poseKick, poseReaction, poseTired, sideSteps } from './fightPoses.js';

const HIP_Y = 0.74; // hauteur du bassin
const CARNIVAL_HEAD_SCALE = 1.3; // les grosses têtes de carnaval sont… grosses

// Style en cours de construction ('toon' = dessin animé, 'papier' = carnaval)
let buildingStyle = 'toon';

function mesh(geometry, material, { outline = 0, shadow = false } = {}) {
  const m = new THREE.Mesh(geometry, material);
  if (outline) {
    if (buildingStyle === 'papier') addOutline(m, outline * 0.6, papierOutlineMaterial);
    else addOutline(m, outline);
  }
  m.castShadow = shadow;
  return m;
}

// --- Coiffures ---------------------------------------------------------------

function buildHair(head, look, mat) {
  const R = 0.36;
  switch (look.hair) {
    // Courts, raie sur le côté, mèche devant (Macron)
    case 'shortPart': {
      const cap = mesh(new THREE.SphereGeometry(R * 1.04, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), mat, { outline: 0.02 });
      cap.rotation.x = -0.25;
      cap.position.y = 0.02;
      head.add(cap);
      const tuft = mesh(new THREE.SphereGeometry(0.14, 12, 8), mat, { outline: 0.015 });
      tuft.scale.set(1.5, 0.55, 0.9);
      tuft.position.set(0.06, R * 0.86, R * 0.55);
      tuft.rotation.z = -0.3;
      head.add(tuft);
      break;
    }
    // Carré blond aux épaules, frange (Le Pen)
    case 'blondBob': {
      // (ouverture devant pour le visage)
      const back = mesh(new THREE.SphereGeometry(R * 1.12, 24, 16, Math.PI * 0.8, Math.PI * 1.4, 0, Math.PI * 0.68), mat, { outline: 0.02 });
      back.position.set(0, 0.02, -0.04);
      head.add(back);
      for (const side of [-1, 1]) {
        const lock = mesh(new THREE.CapsuleGeometry(0.11, 0.22, 4, 10), mat, { outline: 0.015 });
        lock.position.set(side * R * 0.92, -0.12, 0.02);
        lock.rotation.z = side * 0.12;
        head.add(lock);
      }
      const fringe = mesh(new THREE.SphereGeometry(0.2, 14, 8), mat, { outline: 0.015 });
      fringe.scale.set(1.6, 0.45, 0.8);
      fringe.position.set(-0.04, R * 0.78, R * 0.6);
      fringe.rotation.z = 0.25;
      head.add(fringe);
      break;
    }
    // Cheveux gris sur les côtés et derrière, dégarni sur le dessus (Mélenchon)
    case 'greySides': {
      // Couronne de cheveux, ouverte devant (le visage)
      const back = mesh(new THREE.SphereGeometry(R * 1.05, 24, 12, Math.PI * 0.75, Math.PI * 1.5, Math.PI * 0.28, Math.PI * 0.32), mat, {
        outline: 0.015,
      });
      head.add(back);
      const top = mesh(new THREE.SphereGeometry(0.16, 12, 8), mat, { outline: 0.012 });
      top.scale.set(1.4, 0.35, 1.1);
      top.position.set(0, R * 0.95, -0.08);
      head.add(top);
      break;
    }
    // Noirs, plaqués en arrière avec du volume (Bardella)
    case 'slickBack': {
      // Calotte courte (côtés dégagés) + gros volume plaqué vers l'arrière sur le dessus
      const cap = mesh(new THREE.SphereGeometry(R * 1.03, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.4), mat, { outline: 0.018 });
      cap.rotation.x = -0.3;
      cap.position.set(0, 0.02, -0.02);
      head.add(cap);
      const volume = mesh(new THREE.CapsuleGeometry(0.13, 0.32, 4, 12), mat, { outline: 0.015 });
      volume.rotation.x = Math.PI / 2 - 0.35; // couché d'avant en arrière
      volume.scale.set(1.5, 1, 0.75);
      volume.position.set(0, R * 0.9, -0.02);
      head.add(volume);
      const front = mesh(new THREE.SphereGeometry(0.14, 12, 8), mat, { outline: 0.015 });
      front.scale.set(1.6, 0.8, 1);
      front.position.set(0.02, R * 0.88, R * 0.42);
      head.add(front);
      break;
    }
    // Courts et nets, volume coiffé vers le haut (Attal)
    case 'shortNeat': {
      const cap = mesh(new THREE.SphereGeometry(R * 1.03, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.4), mat, { outline: 0.018 });
      cap.rotation.x = -0.3;
      cap.position.y = 0.02;
      head.add(cap);
      // Mèche avant relevée, bien visible
      const quiff = mesh(new THREE.SphereGeometry(0.15, 12, 8), mat, { outline: 0.015 });
      quiff.scale.set(1.7, 0.9, 1);
      quiff.position.set(0.04, R * 1.0, R * 0.5);
      quiff.rotation.set(-0.6, 0, -0.15);
      head.add(quiff);
      break;
    }
    // Gris, courts, coiffés sur le côté (Retailleau)
    case 'greyShort': {
      const cap = mesh(new THREE.SphereGeometry(R * 1.03, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.38), mat, { outline: 0.018 });
      cap.rotation.x = -0.2;
      cap.position.y = 0.02;
      head.add(cap);
      const side = mesh(new THREE.SphereGeometry(0.12, 10, 8), mat, { outline: 0.012 });
      side.scale.set(1.6, 0.45, 1);
      side.position.set(-0.1, R * 0.9, R * 0.4);
      side.rotation.z = 0.25;
      head.add(side);
      break;
    }
    // En bataille, mèches dans tous les sens (Glucksmann)
    case 'tousled': {
      const cap = mesh(new THREE.SphereGeometry(R * 1.04, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), mat, { outline: 0.018 });
      cap.rotation.x = -0.25;
      cap.position.y = 0.02;
      head.add(cap);
      // Mèches placées « au hasard » (mais toujours aux mêmes endroits)
      [
        [-0.16, 0.92, 0.28, 0.5],
        [0.14, 0.95, 0.22, -0.5],
        [0.0, 1.02, 0.05, 0.1],
        [-0.22, 0.84, -0.12, 0.8],
        [0.23, 0.82, -0.1, -0.8],
        [0.06, 0.9, 0.4, 0.3],
        [-0.06, 0.96, -0.22, -0.3],
        [0.15, 0.9, -0.25, 0.6],
      ].forEach(([x, y, z, rot]) => {
        const lock = mesh(new THREE.SphereGeometry(0.07, 8, 6), mat, { outline: 0.008 });
        lock.scale.set(1.6, 0.45, 0.9);
        lock.position.set(x, R * y - 0.02, z);
        lock.rotation.set(rot * 0.4, rot, rot * 0.5);
        head.add(lock);
      });
      break;
    }
    // Châtains mi-longs, raie sur le côté (Tondelier)
    case 'brownLong': {
      const back = mesh(new THREE.SphereGeometry(R * 1.1, 24, 16, Math.PI * 0.8, Math.PI * 1.4, 0, Math.PI * 0.7), mat, { outline: 0.02 });
      back.position.set(0, 0.02, -0.04);
      head.add(back);
      for (const side of [-1, 1]) {
        const lock = mesh(new THREE.CapsuleGeometry(0.11, 0.36, 4, 10), mat, { outline: 0.015 });
        lock.position.set(side * R * 0.88, -0.2, -0.02);
        lock.rotation.z = side * 0.1;
        head.add(lock);
      }
      const fringe = mesh(new THREE.SphereGeometry(0.2, 14, 8), mat, { outline: 0.015 });
      fringe.scale.set(1.5, 0.4, 0.8);
      fringe.position.set(0.08, R * 0.8, R * 0.58);
      fringe.rotation.z = -0.35;
      head.add(fringe);
      break;
    }
    default:
      break;
  }
}

// --- Construction -------------------------------------------------------------

// Ancienne tête « dessin animé » (une boule + des formes simples)
function buildToonHead(head, look, mats) {
  head.add(mesh(new THREE.SphereGeometry(0.36, 28, 20), mats.skin, { outline: 0.025, shadow: true }));
  for (const side of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(0.07, 10, 8), mats.skin, { outline: 0.012 });
    ear.scale.set(0.6, 1, 0.8);
    ear.position.set(side * 0.35, 0, 0);
    head.add(ear);
  }
  const nose = mesh(new THREE.SphereGeometry(0.06, 10, 8), mats.skin, { outline: 0.012 });
  nose.scale.set(0.9, 1, 1.1);
  nose.position.set(0, -0.02, 0.35);
  head.add(nose);
  buildHair(head, look, mats.hair);

  // Visage : yeux, sourcils, bouche (ils changent selon l'action)
  const face = { eyes: [], pupils: [], brows: [], xEyes: [] };
  for (const side of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.075, 14, 10), mats.white);
    eye.scale.set(1, 1.15, 0.6);
    eye.position.set(side * 0.13, 0.08, 0.31);
    head.add(eye);
    const pupil = mesh(new THREE.SphereGeometry(0.042, 10, 8), mats.pupil);
    pupil.position.set(0, 0, 0.055);
    eye.add(pupil);
    const brow = mesh(new THREE.BoxGeometry(0.13, 0.03, 0.03), mats.hair);
    brow.position.set(side * 0.13, 0.19, 0.32);
    head.add(brow);
    // Yeux en croix (K.O.)
    const x = new THREE.Group();
    x.position.set(side * 0.13, 0.08, 0.34);
    for (const a of [0.8, -0.8]) {
      const bar = mesh(new THREE.BoxGeometry(0.13, 0.025, 0.02), mats.dark);
      bar.rotation.z = a;
      x.add(bar);
    }
    x.visible = false;
    head.add(x);
    face.eyes.push(eye);
    face.pupils.push(pupil);
    face.brows.push(brow);
    face.xEyes.push(x);
  }
  if (look.glasses) {
    const frame = new THREE.MeshBasicMaterial({ color: 0x1a1214 });
    for (const side of [-1, 1]) {
      const rim = mesh(new THREE.TorusGeometry(0.085, 0.012, 6, 18), frame);
      rim.position.set(side * 0.13, 0.08, 0.345);
      head.add(rim);
    }
    const bridge = mesh(new THREE.BoxGeometry(0.08, 0.015, 0.015), frame);
    bridge.position.set(0, 0.1, 0.35);
    head.add(bridge);
  }
  const mouthLine = mesh(new THREE.BoxGeometry(0.13, 0.022, 0.02), mats.dark);
  mouthLine.position.set(0, -0.15, 0.33);
  head.add(mouthLine);
  const mouthOpen = mesh(new THREE.SphereGeometry(0.06, 12, 8), mats.dark);
  mouthOpen.scale.set(1.2, 1, 0.5);
  mouthOpen.position.set(0, -0.16, 0.32);
  head.add(mouthOpen);
  const smile = mesh(new THREE.TorusGeometry(0.07, 0.016, 6, 14, Math.PI), mats.dark);
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.11, 0.33);
  head.add(smile);
  Object.assign(face, { mouthLine, mouthOpen, smile });
  return face;
}


// Ancien corps « dessin animé » (le même pour tout le monde)
function buildToonBody(look, mats) {
  const root = new THREE.Group(); // pieds au sol (y = 0)

  // Bassin et torse
  const hips = new THREE.Group();
  hips.position.y = HIP_Y;
  root.add(hips);
  hips.add(mesh(new THREE.BoxGeometry(0.46, 0.2, 0.28), mats.suit, { outline: 0.02, shadow: true }));

  const torso = new THREE.Group();
  hips.add(torso);
  const chest = mesh(new THREE.CapsuleGeometry(0.27, 0.3, 6, 14), mats.suit, { outline: 0.025, shadow: true });
  chest.scale.set(1.25, 1, 0.85);
  chest.position.y = 0.33;
  torso.add(chest);
  // Chemise (col en V blanc) et cravate
  const vShape = new THREE.Shape();
  vShape.moveTo(-0.11, 0.13);
  vShape.lineTo(0.11, 0.13);
  vShape.lineTo(0, -0.17);
  vShape.closePath();
  const shirt = mesh(new THREE.ShapeGeometry(vShape), mats.shirt);
  shirt.position.set(0, 0.47, 0.235);
  shirt.rotation.x = -0.12;
  torso.add(shirt);
  if (look.tie) {
    const tie = mesh(new THREE.BoxGeometry(0.06, 0.24, 0.02), mats.tie);
    tie.position.set(0, 0.45, 0.245);
    tie.rotation.x = -0.12;
    torso.add(tie);
    const knot = mesh(new THREE.SphereGeometry(0.045, 8, 6), mats.tie);
    knot.position.set(0, 0.57, 0.225);
    torso.add(knot);
  }
  // Petit badge à la couleur du perso (aide à le repérer)
  const badge = mesh(new THREE.SphereGeometry(0.04, 10, 8), mats.badge);
  badge.position.set(0.17, 0.53, 0.2);
  torso.add(badge);

  // Cou et tête
  const neck = new THREE.Group();
  neck.position.y = 0.66;
  torso.add(neck);

  // Bras : épaule > haut du bras > coude > avant-bras > main
  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.37, 0.55, 0);
    torso.add(shoulder);
    const upper = mesh(new THREE.CapsuleGeometry(0.085, 0.18, 4, 10), mats.suit, { outline: 0.018, shadow: true });
    upper.position.y = -0.15;
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.3;
    shoulder.add(elbow);
    const fore = mesh(new THREE.CapsuleGeometry(0.075, 0.16, 4, 10), mats.suit, { outline: 0.016 });
    fore.position.y = -0.13;
    elbow.add(fore);
    const hand = mesh(new THREE.SphereGeometry(0.095, 12, 10), mats.skin, { outline: 0.016 });
    hand.position.y = -0.3;
    elbow.add(hand);
    arms.push({ side, shoulder, elbow, hand });
  }
  // Téléphone dans la main droite (selfie)
  const phone = mesh(new THREE.BoxGeometry(0.1, 0.17, 0.02), mats.dark);
  phone.position.set(0, -0.05, 0.08);
  phone.visible = false;
  arms[1].hand.add(phone);

  // Jambes : hanche > cuisse > genou > tibia > chaussure
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.13, HIP_Y - 0.04, 0);
    root.add(hip);
    const thigh = mesh(new THREE.CapsuleGeometry(0.1, 0.18, 4, 10), mats.suit, { outline: 0.018, shadow: true });
    thigh.position.y = -0.18;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.36;
    hip.add(knee);
    const shin = mesh(new THREE.CapsuleGeometry(0.09, 0.17, 4, 10), mats.suit, { outline: 0.016 });
    shin.position.y = -0.15;
    knee.add(shin);
    const shoe = mesh(new THREE.BoxGeometry(0.15, 0.09, 0.27), mats.shoe, { outline: 0.015 });
    shoe.position.set(0, 0, 0.05);
    const foot = new THREE.Group(); // pivote à la cheville
    foot.position.y = -0.31;
    foot.add(shoe);
    knee.add(foot);
    legs.push({ side, hip, knee, foot });
  }

  return { root, hips, torso, neck, arms, legs, phone, hipY: HIP_Y, legY: HIP_Y - 0.04, headScale: 1 };
}

const guardSpotsOf = new WeakMap(); // apparence -> place des poings en garde

export function buildFigure(look, { badgeColor = 0xffffff, suitShift = 0, style = 'toon', exaggeration = 1, still = false } = {}) {
  buildingStyle = style;
  const papier = style === 'papier';
  const suitColor = new THREE.Color(look.suit).offsetHSL(0, 0, suitShift);
  const mat = papier ? (c, type = 'paper', extra) => papierMaterial(c, type, extra) : (c, _type, extra) => toonMaterial(c, extra);
  const mats = {
    skin: mat(look.skin, 'paper'),
    suit: mat(suitColor, 'cloth'),
    shirt: mat(look.shirt ?? 0xf4f4f0, 'cloth'),
    tie: mat(look.tie ?? 0x222222, 'cloth'),
    hair: mat(look.hairColor, 'hair'),
    shoe: mat(0x1a1a1f, 'glossy'),
    white: mat(papier ? 0xf4eee2 : 0xffffff, 'glossy'),
    pupil: new THREE.MeshBasicMaterial({ color: look.eyes ?? 0x2a1d14 }),
    dark: new THREE.MeshBasicMaterial({ color: 0x1a1214 }),
    badge: mat(badgeColor, 'glossy'),
    gold: mat(0xffd23f, 'glossy', { emissive: 0x553300 }),
  };
  if (papier) {
    // Peau peinte : joues et nez rosés (couleurs posées sur la forme)
    mats.skinPainted = papierMaterial(look.skin, 'paper', { vertexColors: true });
    mats.dark = new THREE.MeshBasicMaterial({ color: 0x2a1418 });
    // Pantalon un peu plus foncé que la veste, revers encore plus foncés
    mats.trousers = papierMaterial(suitColor.clone().multiplyScalar(0.72), 'cloth');
    mats.lapel = papierMaterial(suitColor.clone().multiplyScalar(0.5), 'cloth');
  }

  const carnival = papier && look.body;
  const body = carnival ? buildCarnivalBody(look, mats, mesh) : buildToonBody(look, mats);
  const { root, hips, torso, neck, arms, legs, phone } = body;

  // Tête
  let head;
  let face;
  if (papier) {
    // Grosse tête sculptée (voir head.js)
    const built = buildCarnivalHead(look.face, mats, {
      exaggeration,
      eyeColor: look.eyes,
      lines: look.lines,
      brows: look.brows,
    });
    head = built.head;
    face = built.face;
    const headScale = CARNIVAL_HEAD_SCALE * body.headScale;
    head.scale.setScalar(headScale);
    head.position.y = 0.33 + HEAD_R * (headScale - 1) * 0.85;
    neck.add(head);
    if (look.hairStyle) {
      // Coiffure sculptée, posée exactement sur ce crâne (voir hair.js)
      const hair = buildSculptedHair(look.hairStyle, built.f, look.hairColor);
      head.add(hair.mesh);
      mats.hairSculpt = hair.material;
      // Les cheveux longs couvrent les oreilles (sinon elles les traversent)
      if (look.hairStyle.length) built.ears.forEach((ear) => (ear.visible = false));
    } else {
      // Ancienne coiffure (formes simples) : suit la largeur / hauteur du crâne
      const hairGroup = new THREE.Group();
      hairGroup.scale.set(1 + built.f.width * 0.09, 1 + built.f.height * 0.07, 0.97);
      buildHair(hairGroup, look, mats.hair);
      head.add(hairGroup);
    }
    if (look.glasses) head.add(buildGlasses(look.glasses, built));
  } else {
    head = new THREE.Group();
    head.position.y = 0.33;
    neck.add(head);
    face = buildToonHead(head, look, mats);
  }

  root.scale.setScalar(0.92);
  buildingStyle = 'toon';

  const fig = {
    // Fissures de la tête en papier mâché ({ value: 0 à 1 }), null dans l'ancien style
    cracks: mats.skinPainted ? addCracks(mats.skinPainted) : null,
    root, hips, torso, neck, head, arms, legs, face, phone, mats,
    hipY: body.hipY,
    legY: body.legY,
    legSize: body.legSize,
    // Allure propre au perso (style carnaval) ; null = animations communes
    motion: carnival ? createMotion(look.body) : null,
  };
  for (const l of legs) l.hipX = l.hip.position.x; // place normale (une esquive les décale)
  // Où mettre les poings en garde (inutile pour une simple photo : `still`)
  // et gardée en mémoire : ce calcul est long, et ne dépend que de l'apparence.
  if (!still) {
    const key = `${style} ${exaggeration}`;
    const known = guardSpotsOf.get(look);
    if (known?.key === key) fig.guardSpots = known.spots;
    else {
      fig.guardSpots = findGuardSpots(fig);
      guardSpotsOf.set(look, { key, spots: fig.guardSpots });
    }
  }
  return fig;
}

// --- Poses ------------------------------------------------------------------

const lerp = (a, b, t) => a + (b - a) * t;

// Met une figurine dans la pose qui correspond à l'état du combattant.
// ctx : { anim, ext, inActive, attacking, move, t (secondes), runPhase, celebrate }
export function poseFigure(fig, f, ctx) {
  const { arms, legs, torso, neck, face, phone } = fig;
  const [L, R] = arms; // gauche, droite
  const [LL, RL] = legs;
  const t = ctx.t;
  const speed = Math.hypot(f.vel.x, f.vel.z);

  phone.visible = false;
  fig.mats.skin.emissive?.set(0x000000);
  // Remise à zéro de ce que les esquives et les coups forts déplacent
  // (rotation.y est laissée : les pages de création s'en servent pour tourner le perso)
  fig.root.rotation.x = 0;
  fig.root.rotation.z = 0;
  fig.root.position.y = 0;
  fig.turn = 0;
  fig.hips.position.x = 0;
  for (const l of legs) l.hip.position.x = l.hipX;
  for (const a of arms) a.shoulder.scale.setScalar(1);

  // Expression de base
  let mood = 'neutral';

  if (fig.motion) {
    // Posture, marche et attente propres au perso (voir motion.js)
    poseBody(fig, f, ctx);
  } else {
    // --- Pose de base : garde de boxeur, respiration ---
    const breathe = Math.sin(t * 3) * 0.04;
    for (const a of arms) {
      a.shoulder.rotation.set(-0.9 + breathe, 0, a.side * -0.15);
      a.elbow.rotation.set(-1.7, 0, 0);
      a.hand.scale.setScalar(1);
    }
    for (const l of legs) {
      l.hip.rotation.set(0, 0, l.side * 0.07);
      l.hip.position.y = fig.legY;
      l.hip.scale.setScalar(1);
      l.knee.rotation.set(0.12, 0, 0);
      l.foot.rotation.set(0, 0, 0);
    }
    torso.rotation.set(0, 0, 0);
    neck.rotation.set(0, 0, 0);
    fig.hips.position.y = HIP_Y - 0.03 + breathe * 0.2;

    // --- Course ---
    if (f.state === 'free' && f.onGround && speed > 0.5) {
      const s = Math.min(1, speed / 7);
      const p = ctx.runPhase;
      const along = ctx.along ?? 1; // part du pas qui se fait vers l'avant (ou l'arrière)
      LL.hip.rotation.x = Math.sin(p) * 0.8 * s * along;
      RL.hip.rotation.x = -Math.sin(p) * 0.8 * s * along;
      sideSteps(fig, p, ctx.across ?? 0, s);
      LL.knee.rotation.x = Math.max(0, Math.sin(p + 1.4)) * 1.2 * s + 0.1;
      RL.knee.rotation.x = Math.max(0, -Math.sin(p + 1.4)) * 1.2 * s + 0.1;
      L.shoulder.rotation.x = -0.9 - Math.sin(p) * 0.5 * s;
      R.shoulder.rotation.x = -0.9 + Math.sin(p) * 0.5 * s;
      fig.hips.position.y = HIP_Y - 0.03 + Math.abs(Math.cos(p)) * 0.05 * s;
      torso.rotation.y = Math.sin(p) * 0.15 * s;
    }
  }

  // --- Fatigue : mains basses, dos courbé, souffle court (voir fightPoses.js) ---
  if (f.state === 'free' && f.onGround && !ctx.celebrate && poseTired(fig, f, t)) mood = 'tired';

  // --- En l'air ---
  if (!f.onGround && (f.state === 'free' || f.state === 'attack')) {
    for (const l of legs) {
      l.hip.rotation.x = -0.6;
      l.knee.rotation.x = 1.1;
    }
    if (f.state === 'free') {
      for (const a of arms) a.shoulder.rotation.set(-1.4, 0, a.side * 0.5);
    }
  }

  // --- Garde et esquives (voir fightPoses.js) ---
  if (f.state === 'block') {
    poseGuard(fig, f);
    mood = 'focus';
  } else if (f.state === 'dodge' && f.dodge) {
    mood = poseDodge(fig, f, ctx);
  }

  // --- Coups ---
  if (ctx.attacking) {
    mood = 'angry';
    const e = ctx.ext;
    const p = ctx.activeProgress;
    switch (ctx.anim) {
      case 'punch': {
        // Un coup sur deux avec le bras gauche (combo)
        const arm = f.attack.comboStep === 2 ? L : R;
        arm.shoulder.rotation.set(lerp(-0.9, -1.6, e), 0, arm.side * lerp(-0.15, 0.05, e));
        arm.elbow.rotation.x = lerp(-1.7, -0.05, e);
        torso.rotation.y = -arm.side * 0.35 * e;
        break;
      }
      case 'heavyPunch':
        mood = poseHeavyPunch(fig, f, ctx);
        break;
      case 'kick':
      case 'heavyKick':
        mood = poseKick(fig, f, ctx);
        break;
      case 'spin':
        for (const a of arms) {
          a.shoulder.rotation.set(-0.2, 0, a.side * lerp(0.2, 1.45, e));
          a.elbow.rotation.x = lerp(-1.7, -0.1, e);
        }
        break;
      case 'charge':
        for (const a of arms) {
          a.shoulder.rotation.set(-0.5, 0, a.side * -0.2);
          a.elbow.rotation.x = -1.9;
        }
        neck.rotation.x = 0.35;
        RL.hip.rotation.x = -0.5 * Math.sin(t * 25);
        LL.hip.rotation.x = 0.5 * Math.sin(t * 25);
        break;
      case 'shout': {
        const windup = f.stateFrame <= ctx.move.startup;
        for (const a of arms) {
          a.shoulder.rotation.set(windup ? 0.4 * e : -0.6, 0, a.side * (windup ? 1.0 : 0.6) * Math.max(e, 0.5));
          a.elbow.rotation.x = windup ? -0.3 : -0.6;
        }
        neck.rotation.x = windup ? -0.35 * e : 0.15;
        mood = windup ? 'angry' : 'shout';
        break;
      }
      case 'flash':
        R.shoulder.rotation.set(-2.2, 0, 0.25);
        R.elbow.rotation.x = -0.5;
        phone.visible = true;
        mood = 'smug';
        break;
      case 'slam': {
        const windup = f.stateFrame <= ctx.move.startup;
        for (const a of arms) {
          a.shoulder.rotation.set(windup ? lerp(-0.9, -2.9, e) : -0.4, 0, a.side * 0.25);
          a.elbow.rotation.x = windup ? -0.4 : -0.2;
        }
        for (const l of legs) {
          l.hip.rotation.x = windup ? -0.5 * e : -0.6;
          l.knee.rotation.x = windup ? 0.9 * e : 1.0;
        }
        mood = windup ? 'angry' : 'shout';
        break;
      }
      case 'rush': {
        const right = Math.floor(f.stateFrame / 3) % 2 === 0;
        for (const a of arms) {
          const out = (a.side === 1) === right;
          a.shoulder.rotation.set(out ? -1.6 : -0.8, 0, 0);
          a.elbow.rotation.x = out ? -0.1 : -1.9;
        }
        torso.rotation.y = right ? -0.3 : 0.3;
        break;
      }
      case 'strike': {
        const windup = f.stateFrame <= ctx.move.startup;
        R.shoulder.rotation.set(windup ? lerp(-0.9, 0.9, e) : -1.6, 0, 0.05);
        R.elbow.rotation.x = windup ? -1.2 : -0.05;
        R.hand.scale.setScalar(windup ? 1 + e : 2);
        torso.rotation.y = windup ? 0.4 * e : -0.4;
        mood = 'shout';
        break;
      }
      case 'counter':
        // Posture de contre : garde basse, prêt à riposter
        for (const a of arms) {
          a.shoulder.rotation.set(-1.1, 0, a.side * -0.45);
          a.elbow.rotation.x = -1.3;
        }
        for (const l of legs) {
          l.hip.rotation.x = -0.3;
          l.knee.rotation.x = 0.6;
        }
        mood = 'focus';
        break;
      case 'teleport': {
        const before = f.stateFrame < ctx.move.teleport.frame;
        if (before) {
          for (const a of arms) a.shoulder.rotation.set(-0.3, 0, a.side * -0.3);
          mood = 'focus';
        } else {
          R.shoulder.rotation.set(-1.6, 0, 0.05);
          R.elbow.rotation.x = -0.05;
          torso.rotation.y = -0.35;
          mood = 'shout';
        }
        break;
      }
      case 'hammer': {
        const windup = f.stateFrame <= ctx.move.startup;
        for (const a of arms) {
          a.shoulder.rotation.set(windup ? lerp(-0.9, -3.0, e) : -1.1, 0, a.side * -0.25);
          a.elbow.rotation.x = windup ? -0.5 : -0.1;
        }
        mood = windup ? 'angry' : 'shout';
        break;
      }
      case 'grab':
        for (const a of arms) {
          a.shoulder.rotation.set(-1.5 * Math.max(e, 0.4), 0, a.side * -0.12);
          a.elbow.rotation.x = -0.25;
        }
        mood = 'angry';
        break;
      case 'throwStar': {
        const windup = f.stateFrame <= ctx.move.startup;
        R.shoulder.rotation.set(-1.4, 0, windup ? 1.2 * e : -0.3);
        R.elbow.rotation.x = windup ? -1.2 : -0.1;
        torso.rotation.y = windup ? 0.5 * e : -0.4;
        mood = windup ? 'focus' : 'smug';
        break;
      }
      case 'plant':
        R.shoulder.rotation.set(-0.7, 0, 0.1);
        R.elbow.rotation.x = -0.2;
        neck.rotation.x = 0.35;
        for (const l of legs) {
          l.hip.rotation.x = -0.5;
          l.knee.rotation.x = 1.0;
        }
        mood = 'smug';
        break;
      case 'wave': {
        const windup = f.stateFrame <= ctx.move.startup;
        for (const a of arms) {
          a.shoulder.rotation.set(windup ? 0.6 * e : -1.0, 0, a.side * (windup ? 0.2 : 0.55));
          a.elbow.rotation.x = -0.2;
        }
        mood = windup ? 'angry' : 'shout';
        break;
      }
      default:
        break;
    }
  }

  // --- Touché / étourdi ---
  if (f.state === 'hitstun') {
    if (f.dizzy) {
      for (const a of arms) {
        a.shoulder.rotation.set(0.1, 0, a.side * (0.3 + Math.sin(t * 6 + a.side) * 0.2));
        a.elbow.rotation.x = -0.3;
      }
      neck.rotation.z = Math.sin(t * 5) * 0.25;
      mood = 'dizzy';
    } else {
      // (la tête, le buste et les jambes réagissent selon le coup reçu : voir poseReaction)
      for (const a of arms) {
        a.shoulder.rotation.set(0.1, 0, a.side * 0.5);
        a.elbow.rotation.x = -0.9;
      }
      mood = 'hurt';
    }
  }
  poseReaction(fig, f, ctx);

  // --- Au sol ---
  if (f.state === 'knockdown' || f.state === 'ko') {
    for (const a of arms) {
      a.shoulder.rotation.set(-0.3, 0, a.side * 1.4);
      a.elbow.rotation.x = -0.3;
    }
    for (const l of legs) {
      l.hip.rotation.set(0, 0, l.side * 0.25);
      l.knee.rotation.x = 0.2;
    }
    mood = f.state === 'ko' ? 'ko' : 'hurt';
  }

  // --- Victoire ---
  if (ctx.celebrate && fig.motion) {
    mood = poseVictory(fig, t);
  } else if (ctx.celebrate) {
    const bounce = Math.sin(t * 10);
    for (const a of arms) {
      a.shoulder.rotation.set(-2.9 + (a.side === 1 ? bounce : -bounce) * 0.15, 0, a.side * 0.35);
      a.elbow.rotation.x = -0.2;
    }
    fig.hips.position.y = HIP_Y + Math.abs(bounce) * 0.08;
    mood = 'happy';
  }

  setMood(face, mood, t);
}

// Expressions du visage
export function setMood(face, mood, t) {
  const { brows, xEyes, eyes, pupils, mouthLine, mouthOpen, smile } = face;
  let browAngle = 0; // > 0 : air fâché (sourcils froncés)
  let browY = 0.19;
  let mouth = 'line';
  let ko = false;
  let pupilScale = 1;
  switch (mood) {
    case 'angry':
      browAngle = 0.4;
      browY = 0.17;
      break;
    case 'focus':
      browAngle = 0.25;
      break;
    case 'shout':
      browAngle = 0.45;
      browY = 0.17;
      mouth = 'open';
      break;
    case 'hurt':
      browAngle = -0.35;
      browY = 0.21;
      mouth = 'open';
      pupilScale = 0.7;
      break;
    case 'tired':
      browAngle = -0.3;
      mouth = 'open';
      break;
    case 'dizzy':
      browAngle = -0.3;
      mouth = 'open';
      pupilScale = 0.6;
      break;
    case 'ko':
      ko = true;
      mouth = 'open';
      break;
    case 'smug':
      browAngle = -0.15;
      mouth = 'smile';
      break;
    case 'happy':
      browY = 0.22;
      mouth = 'smile';
      break;
    default:
      break;
  }
  brows.forEach((b, i) => {
    const side = i === 0 ? -1 : 1;
    // Tête de carnaval : le sourcil se remodèle pour épouser la peau
    if (b.userData.setPose) {
      b.userData.setPose(browAngle, browY - 0.19);
      return;
    }
    b.rotation.z = side * browAngle;
    b.position.y = browY;
  });
  // Rides d'expression (tête de carnaval) : front plissé, rides du lion
  face.setWrinkles?.(mood);
  // Paupières (tête de carnaval) : plus ou moins fermées selon l'humeur, clignement
  if (face.lids) {
    const upMood = { tired: 0.3, angry: 0.22, focus: 0.18, shout: -0.05, hurt: -0.2, dizzy: 0.35, smug: 0.3, happy: 0.05 }[mood] ?? 0;
    const lowMood = { angry: 0.3, focus: 0.3, shout: 0.05, hurt: 0, dizzy: 0.2, smug: 0.45, happy: 0.6 }[mood] ?? 0;
    const blink = t % 4.3 < 0.12 ? 1 : 0;
    face.lids.forEach((lid, i) => {
      const side = i === 0 ? -1 : 1;
      const up = Math.min(1, lid.userData.base + upMood);
      lid.userData.setClose(up + blink);
      // L'œil garde toujours une ouverture minimale (sauf clignement) : si la paupière
      // du haut descend, celle du bas remonte moins. Les chiffres viennent de la taille
      // des paupières dans head.js (lidGeometry).
      const lower = face.lowerLids[i];
      const lowMax = Math.max(0, (0.64 - 0.15 - 0.44 * up) / 0.32);
      lower.userData.setClose(Math.min(lowMax, lower.userData.base + lowMood) + blink * 0.3);
      lower.visible = !ko;
      lid.rotation.set(0, 0, side * browAngle * 0.5);
      lid.visible = !ko;
    });
    eyes.forEach((e) => e.userData.glint && (e.userData.glint.visible = !ko));
  }
  eyes.forEach((e) => (e.visible = !ko));
  xEyes.forEach((x) => (x.visible = ko));
  pupils.forEach((p, i) => {
    p.scale.setScalar(pupilScale);
    // Yeux qui tournent quand il est étourdi
    p.position.x = mood === 'dizzy' ? Math.cos(t * 8 + i * Math.PI) * 0.02 : 0;
    p.position.y = mood === 'dizzy' ? Math.sin(t * 8 + i * Math.PI) * 0.02 : 0;
    // Tête de carnaval : petits mouvements du regard (le regard paraît vivant)
    if (face.lids && mood !== 'dizzy') {
      const k = Math.floor(t / 1.7);
      p.position.x = (((Math.sin(k * 12.9898) * 43758.5453) % 1) - 0.0) * 0.012;
      p.position.y = ((Math.sin(k * 78.233) * 12543.123) % 1) * 0.006;
    }
  });
  mouthLine.visible = mouth === 'line';
  mouthOpen.visible = mouth === 'open';
  mouthOpen.scale.y = mood === 'shout' ? 1.6 : 1;
  smile.visible = mouth === 'smile';
}
