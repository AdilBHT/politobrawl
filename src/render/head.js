// Tête sculptée façon « grosse tête de carnaval ».
//
// On part d'une boule et on la déforme avec des réglages de visage (champ `face`
// dans characters.js) : forme du crâne, largeur de la mâchoire, longueur du nez, etc.
// Chaque réglage vaut 0 pour un visage « moyen » ; +1 / -1 = nettement plus / moins
// que la moyenne.
//
// Caricature « scientifique » : on garde la même règle pour tout le monde,
//   trait affiché = moyenne + (trait réel - moyenne) × exagération
// Comme 0 = la moyenne, il suffit de multiplier les réglages par `exaggeration`.
// Les réglages peuvent être mesurés sur des photos (atelier caricature : caricature.html).

import * as THREE from 'three';
import { addNormalOutline, papierMaterial, papierOutlineMaterial } from './papier.js';
import { buildWrinkles, createBrow } from './faceMarks.js';

export const HEAD_R = 0.36; // rayon de la tête « moyenne » (avant l'agrandissement carnaval)

// Visage moyen : tous les réglages à 0. (Le texte sert d'aide dans les ateliers.)
export const FACE_PARAMS = {
  // Crâne
  width: 'Visage large (vs étroit)',
  height: 'Tête haute (vs ramassée)',
  square: 'Visage carré (vs rond)',
  pear: 'Bas du visage plus large que le haut',
  crown: 'Haut du crâne haut (vs plat)',
  skullBack: 'Arrière du crâne profond',
  temples: 'Tempes / front larges',
  // Bas du visage
  jaw: 'Mâchoire large / carrée',
  chin: 'Menton long / en avant',
  cheeks: 'Pommettes saillantes',
  jowls: 'Bas des joues plein',
  folds: 'Plis du sourire marqués',
  // Haut du visage
  forehead: 'Front haut / bombé',
  brow: 'Arcade sourcilière marquée',
  browHeight: 'Sourcils hauts (vs bas)',
  // Nez
  noseLength: 'Nez long',
  noseWidth: 'Nez large',
  noseSize: 'Nez avancé',
  noseTip: 'Bout du nez retroussé (vs tombant)',
  // Yeux
  eyeGap: 'Yeux écartés',
  eyeSize: 'Grands yeux',
  eyeHeight: 'Yeux placés haut',
  eyeTilt: 'Coins extérieurs des yeux relevés (vs tombants)',
  lids: 'Paupières lourdes',
  // Bouche, oreilles
  mouthWidth: 'Bouche large',
  lips: 'Lèvres charnues',
  ears: 'Grandes oreilles',
  earsOut: 'Oreilles décollées',
};
export const NEUTRAL_FACE = Object.fromEntries(Object.keys(FACE_PARAMS).map((k) => [k, 0]));

// Règle de la caricature : on multiplie l'écart à la moyenne.
export function exaggerate(face = {}, k = 1) {
  const out = {};
  for (const key of Object.keys(NEUTRAL_FACE)) out[key] = (face[key] ?? 0) * k;
  return out;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Bosse en forme de cloche, vue de face : centre (cx, cy), largeur (sx, sy).
// Seulement sur l'avant de la tête (z > 0).
function frontBump(d, cx, cy, sx, sy) {
  const dx = (d.x - cx) / sx;
  const dy = (d.y - cy) / sy;
  return Math.exp(-(dx * dx + dy * dy)) * smooth(0.0, 0.45, d.z);
}

// Position des éléments du visage (en direction depuis le centre de la tête).
export function faceLayout(f) {
  const eyeX = 0.3 + f.eyeGap * 0.04;
  const eyeY = 0.04 + f.eyeHeight * 0.045;
  // Nez : largeur et longueur « amorties » (même très exagéré, il reste un nez)
  const noseY = -0.19 - f.noseLength * 0.03;
  const noseSx = 0.085 * (1 + Math.tanh(f.noseWidth * 0.5) * 0.4);
  const noseSy = 0.2 * (1 + Math.tanh(f.noseLength * 0.5) * 0.35);
  const tipY = noseY - noseSy * 0.55 + f.noseTip * 0.025;
  // La bouche reste toujours sous le nez, et au-dessus du menton
  const mouthY = Math.max(-0.68, Math.min(-0.52 - f.noseLength * 0.04 - f.chin * 0.015, tipY - 0.2));
  return { eyeX, eyeY, noseY, noseSx, noseSy, tipY, mouthY };
}

// Le point de la surface de la tête dans la direction d (vecteur unitaire).
// z = vers l'avant (le visage), y = vers le haut.
export function headSurface(d, f, out = new THREE.Vector3()) {
  const L = faceLayout(f);
  const { noseSx, noseSy, tipY } = L;

  // --- Forme du crâne : une « boule carrée » (superellipse) plus ou moins arrondie ---
  const n = 2 + Math.max(0, 0.9 + f.square * 0.9);
  const ax = Math.abs(d.x) * (1 + f.pear * 0.12 * d.y); // poire : plus large en bas
  const sq = Math.pow(Math.pow(ax, n) + Math.pow(Math.abs(d.y), n) + Math.pow(Math.abs(d.z), n), -1 / n);
  let r = HEAD_R * (0.86 + 0.14 * sq);

  // --- Volumes du visage (bosses vers l'extérieur) ---
  // Nez : plus avancé vers le bas, plus ou moins long / large / gros.
  // Il est ajouté à la fin, droit devant : poussé depuis le centre de la tête, il
  // partirait aussi vers le bas et tomberait sur la bouche.
  const ny = (L.noseY - d.y) / noseSy; // > 0 vers le bas du nez
  const noseShape = 0.55 + 0.45 * smooth(-1.2, 0.7, ny) - smooth(0.6, 1.5, ny) * 0.4;
  const nose = frontBump(d, 0, L.noseY, noseSx, noseSy) * noseShape;
  let noseOut = nose * 0.088 * (1 + Math.tanh(f.noseSize * 0.5) * 0.45);
  // Bout du nez et ailes du nez
  noseOut += frontBump(d, 0, tipY, noseSx * 0.95, 0.075) * 0.036 * (1 + Math.tanh(f.noseSize * 0.3 + f.noseWidth * 0.3) * 0.5);
  for (const side of [-1, 1]) {
    noseOut += frontBump(d, side * noseSx * 1.25, tipY - 0.02, noseSx * 0.6, 0.045) * 0.02;
  }
  for (const side of [-1, 1]) {
    // Pommettes, bas des joues
    r += frontBump(d, side * 0.48, -0.18, 0.22, 0.16) * 0.03 * (1 + f.cheeks * 0.8);
    r += frontBump(d, side * 0.5, -0.55, 0.24, 0.2) * 0.02 * (1 + f.jowls);
    // Creux des yeux
    r -= frontBump(d, side * L.eyeX, L.eyeY, 0.16, 0.12) * 0.05;
    // Tempes : creusées sauf si larges
    r -= frontBump(d, side * 0.72, 0.3, 0.15, 0.2) * 0.02 * (1 - f.temples * 0.8);
    // Pli du sourire (de l'aile du nez au coin de la bouche)
    const fx = side * (noseSx * 1.6 + 0.07);
    const t = smooth(tipY, L.mouthY - 0.06, d.y); // 0 au nez, 1 sous la bouche
    r -= frontBump(d, fx + side * t * 0.07, d.y, 0.03, 10) * smooth(tipY + 0.03, tipY - 0.02, d.y) * smooth(L.mouthY - 0.12, L.mouthY, d.y) * 0.012 * (1 + f.folds);
  }
  // Arcade sourcilière
  r += frontBump(d, 0, L.eyeY + 0.19, 0.48, 0.07) * 0.022 * (1 + f.brow * 0.9);
  // Museau (autour de la bouche) et lèvres
  r += frontBump(d, 0, L.mouthY + 0.03, 0.3 * (1 + f.mouthWidth * 0.2), 0.16) * 0.028;
  // Front bombé
  r += frontBump(d, 0, 0.62, 0.55, 0.28) * 0.022 * f.forehead;

  out.set(d.x * r, d.y * r, d.z * r);

  // --- Proportions générales ---
  // Mâchoire étroite : effet réduit (« pear » la compte déjà), sinon le bas du
  // visage devient une pointe et la bouche déborde.
  const jaw = f.jaw < 0 ? f.jaw * 0.4 : f.jaw;
  const low = smooth(0.05, -0.9, d.y); // 0 en haut, 1 en bas
  // Visage plus étroit vers le bas, sauf mâchoire large
  out.x *= 0.87 * (1 + f.width * 0.09) * (1 - low * 0.14 + low * jaw * 0.13);
  out.x *= 1 + smooth(0.1, 0.6, d.y) * f.temples * 0.06;
  // Bas du visage plus long (proportions d'un vrai visage, pas d'un bébé)
  out.y *= (d.y < 0 ? 1.16 : 1.04) * (1 + f.height * 0.07);
  if (d.y > 0) out.y *= 1 + f.forehead * 0.05 + smooth(0.5, 1, d.y) * f.crown * 0.12;
  // Profondeur : visage un peu aplati devant, crâne plus ou moins profond derrière
  out.z *= d.z > 0 ? 0.96 - smooth(0.6, 1, d.z) * 0.03 : 1.04 + f.skullBack * 0.1;
  out.z += noseOut;
  // Menton : descend et avance
  const chin = frontBump(d, 0, -0.85, 0.3 * (1 + jaw * 0.25), 0.25);
  out.y -= chin * (0.02 + f.chin * 0.03);
  out.z += chin * (0.02 + f.chin * 0.025);
  // Angle de la mâchoire (carré)
  for (const side of [-1, 1]) {
    const dx = (d.x - side * 0.62) / 0.25;
    const dy = (d.y + 0.62) / 0.22;
    out.x += side * Math.exp(-(dx * dx + dy * dy)) * jaw * 0.025;
  }
  return out;
}

// Même éclairage des deux côtés de la couture du maillage (première et dernière
// colonne au même endroit), sinon un trait vertical apparaît.
export function weldSeam(geo, columns, rows) {
  const nor = geo.attributes.normal;
  const n = new THREE.Vector3();
  for (let r = 0; r <= rows; r++) {
    const i0 = r * (columns + 1);
    const i1 = i0 + columns;
    n.set(nor.getX(i0) + nor.getX(i1), nor.getY(i0) + nor.getY(i1), nor.getZ(i0) + nor.getZ(i1));
    if (n.lengthSq() < 1e-9) continue; // point qui ne sert à aucun triangle
    n.normalize();
    nor.setXYZ(i0, n.x, n.y, n.z);
    nor.setXYZ(i1, n.x, n.y, n.z);
  }
}

// Colonnes du maillage de la tête : 2 fois plus serrées sur le visage (nez, bouche)
// que derrière le crâne, qui est lisse et caché par les cheveux. La couture est derrière.
const FACE_FOCUS = 0.5;
function columnAngle(column, columns) {
  const s = (column / columns) * 2 - 1; // -1 et 1 = derrière, 0 = devant
  return Math.PI * (s * (1 - FACE_FOCUS) + s ** 3 * FACE_FOCUS);
}

// Direction unitaire qui « vise » un point du visage vu de face (x, y).
export function faceDir(x, y) {
  const z = Math.sqrt(Math.max(0.05, 1 - x * x - y * y));
  return new THREE.Vector3(x, y, z).normalize();
}

// Point de la peau dans la direction d, et direction qui en sort (la normale).
function surfaceFrame(d, f) {
  const p = headSurface(d, f);
  const e = 0.01;
  const t1 = new THREE.Vector3(0, 1, 0).cross(d).normalize();
  const t2 = d.clone().cross(t1).normalize();
  const pa = headSurface(d.clone().addScaledVector(t1, e).normalize(), f);
  const pb = headSurface(d.clone().addScaledVector(t2, e).normalize(), f);
  const n = pa.sub(p).cross(pb.sub(p)).normalize();
  if (n.dot(d) < 0) n.negate();
  return { p, n };
}

// Pose un objet sur la peau : son axe z suit la normale.
function placeOnSurface(obj, d, f, inset = 0, forward = 0) {
  const { p, n } = surfaceFrame(d, f);
  obj.position.copy(p).addScaledVector(n, -inset);
  // Orientation : la normale, plus ou moins redressée vers l'avant (les yeux regardent
  // droit devant même si la tête est ronde). Le « haut » de l'objet reste en haut.
  const dir = n.clone().lerp(new THREE.Vector3(0, 0, 1), forward).normalize();
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir.negate(), new THREE.Vector3(0, 1, 0));
  obj.quaternion.setFromRotationMatrix(m);
  return { p, n };
}

// Paupières : calottes de sphère plus ou moins grandes (0 = ouverte, max = fermée).
// Partagées entre toutes les têtes (petites et peu nombreuses).
const LID_LEVELS = 16;
const lidCache = new Map();
function lidGeometry(r, level, maxTheta) {
  const key = `${r.toFixed(4)}:${level}:${maxTheta}`;
  if (!lidCache.has(key)) {
    const theta = Math.PI * (0.18 + (maxTheta - 0.18) * (level / (LID_LEVELS - 1)));
    const g = new THREE.SphereGeometry(r, 14, 7, 0, Math.PI * 2, 0, theta);
    g.dispose = () => {}; // partagée : on ne la libère jamais
    lidCache.set(key, g);
  }
  return lidCache.get(key);
}
function makeLid(r, mat, maxTheta) {
  const lid = new THREE.Mesh(lidGeometry(r, 0, maxTheta), mat);
  lid.userData.setClose = (c) => {
    lid.geometry = lidGeometry(r, Math.round(Math.min(1, Math.max(0, c)) * (LID_LEVELS - 1)), maxTheta);
  };
  return lid;
}

// Construit la tête : renvoie le groupe et les pièces du visage animées.
// mats : { skin, skinPainted, white, pupil, dark, hair }
export function buildCarnivalHead(faceIn, mats, { exaggeration = 1, segments = 72, eyeColor = 0x3b2a1e, lines = null, brows = null } = {}) {
  const f = exaggerate(faceIn, exaggeration);
  const head = new THREE.Group();
  const L = faceLayout(f);
  const skinColor = mats.skin.color.clone();
  const lipMat = papierMaterial(skinColor.clone().lerp(new THREE.Color(0xb24a4a), 0.4), 'glossy');
  const creaseMat = new THREE.MeshBasicMaterial({ color: skinColor.clone().multiplyScalar(0.45) });
  const irisMat = papierMaterial(eyeColor, 'glossy');
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const browMat = brows?.color !== undefined ? papierMaterial(brows.color, 'hair') : mats.hair;
  const lineMat = papierMaterial(skinColor.clone().lerp(new THREE.Color(0x5a2418), 0.55), 'paper');
  const extraMats = [lipMat, creaseMat, irisMat, catchMat, browMat, lineMat];

  // Repères du visage pour placer sourcils et rides (coordonnées x, y vues de face)
  const marks = {
    eyeX: L.eyeX * 0.88,
    eyeY: L.eyeY,
    // Toujours au-dessus de la paupière (sinon le perso a l'air fâché au repos)
    browY: L.eyeY + 0.25 + Math.max(-1.5, Math.min(2.5, f.browHeight)) * 0.022 + (brows?.y ?? 0),
    tipY: L.tipY,
    noseHalf: L.noseSx * 1.25 + 0.05,
    mouthY: L.mouthY,
    mouthHalf: 0.25 * (1 + f.mouthWidth * 0.22),
  };
  const frame = (x, y) => surfaceFrame(faceDir(x, y), f);

  // --- La peau : une boule déformée ---
  const rows = Math.round(segments * 0.8);
  const geo = new THREE.SphereGeometry(1, segments, rows);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const outline = new Float32Array(pos.count);
  const d = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const around = columnAngle(i % (segments + 1), segments);
    const down = (Math.floor(i / (segments + 1)) / rows) * Math.PI;
    d.set(Math.sin(around) * Math.sin(down), Math.cos(down), Math.cos(around) * Math.sin(down));
    headSurface(d, f, p);
    pos.setXYZ(i, p.x, p.y, p.z);
    // Contour presque nul autour du nez : sinon, de trois quarts, un gros trait noir
    // apparaît dans le creux entre le nez et la joue
    outline[i] = 0.014 - 0.0125 * Math.min(1, frontBump(d, 0, L.noseY - 0.08, L.noseSx * 3.2, 0.42) * 1.6);
    // Peinture : joues roses, bout du nez rosé, ombre sous les sourcils
    let blush = 0;
    for (const side of [-1, 1]) blush += frontBump(d, side * 0.48, -0.28, 0.2, 0.14) * 0.7;
    blush += frontBump(d, 0, L.noseY - 0.12, 0.07, 0.07) * 0.4;
    blush = Math.min(1, blush);
    let shade = 0;
    for (const side of [-1, 1]) shade += frontBump(d, side * L.eyeX, L.eyeY + 0.03, 0.13, 0.07) * 0.18;
    colors[i * 3] = 1 - shade * 0.6;
    colors[i * 3 + 1] = (1 - blush * 0.28) * (1 - shade);
    colors[i * 3 + 2] = (1 - blush * 0.28) * (1 - shade);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  weldSeam(geo, segments, rows);
  const skin = new THREE.Mesh(geo, mats.skinPainted);
  skin.castShadow = true;
  addNormalOutline(skin, outline);
  head.add(skin);

  // --- Oreilles ---
  const ears = [];
  for (const side of [-1, 1]) {
    const size = 1 + f.ears * 0.3;
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.08 * size, 10, 8), mats.skin);
    ear.scale.set(0.45, 1.05, 0.75);
    const ed = new THREE.Vector3(side, 0.0, -0.08).normalize();
    const ep = headSurface(ed, f);
    ear.position.copy(ep).addScaledVector(ed, -0.015);
    ear.rotation.y = side * (0.25 + f.earsOut * 0.3);
    addNormalOutline(ear, 0.01);
    head.add(ear);
    ears.push(ear);
  }

  // --- Yeux ---
  // Globe + iris + pupille ; paupières du haut et du bas (forme en amande, expressions) ;
  // pli de la paupière et petit reflet de lumière (donne de la vie au regard).
  const face = { eyes: [], pupils: [], brows: [], xEyes: [], lids: [], lowerLids: [], extraMats };
  // (limites : des yeux trop petits ou trop fermés ne montrent plus les expressions)
  const eyeR = 0.052 * Math.max(0.78, 1 + f.eyeSize * 0.2);
  for (const side of [-1, 1]) {
    const socket = new THREE.Group();
    placeOnSurface(socket, faceDir(side * L.eyeX * 0.88, L.eyeY), f, -eyeR * 0.2, 0.8);
    socket.rotateZ(side * f.eyeTilt * 0.12);
    socket.scale.set(1.22, 1, 1); // œil en amande, plus large que haut
    head.add(socket);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 14, 10), mats.white);
    socket.add(eye);
    const iris = new THREE.Group();
    iris.position.z = eyeR * 0.9;
    eye.add(iris);
    const irisDisc = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.46, 12, 6), irisMat);
    irisDisc.scale.set(0.82, 1, 0.32);
    iris.add(irisDisc);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.2, 8, 6), mats.pupil);
    pupil.scale.set(0.82, 1, 0.4);
    pupil.position.z = eyeR * 0.07;
    iris.add(pupil);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.075, 6, 4), catchMat);
    glint.position.set(eyeR * 0.22, eyeR * 0.3, eyeR * 1.02);
    socket.add(glint);
    // Paupières (couleur peau) : celle du haut descend, celle du bas remonte
    const lidR = eyeR * 1.1;
    const lid = makeLid(lidR, mats.skin, 0.62);
    lid.userData.base = Math.min(0.62, 0.5 + f.lids * 0.15);
    socket.add(lid);
    const lower = makeLid(lidR * 0.99, mats.skin, 0.5);
    lower.rotation.z = Math.PI; // calotte vue d'en bas
    lower.userData.base = 0.42;
    socket.add(lower);
    // Pli de la paupière (trait peint au-dessus de l'œil)
    const crease = new THREE.Mesh(new THREE.TorusGeometry(eyeR * 1.05, eyeR * 0.06, 4, 16, Math.PI * 0.75), creaseMat);
    crease.rotation.z = Math.PI * 0.125;
    crease.position.set(0, eyeR * 0.28, eyeR * 0.5);
    crease.rotation.x = -0.55;
    socket.add(crease);
    // Sourcil : boudin de papier qui épouse le front, quelle que soit l'expression
    const brow = createBrow(brows, side, frame, marks, browMat, papierOutlineMaterial);
    brow.mesh.userData.setPose = brow.setPose;
    head.add(brow.mesh);
    // Yeux en croix (K.O.)
    const x = new THREE.Group();
    x.position.z = eyeR * 1.1;
    for (const a of [0.8, -0.8]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(eyeR * 1.8, 0.02, 0.02), mats.dark);
      bar.rotation.z = a;
      x.add(bar);
    }
    x.visible = false;
    socket.add(x);
    face.eyes.push(eye);
    face.pupils.push(iris);
    face.brows.push(brow.mesh);
    face.xEyes.push(x);
    face.lids.push(lid);
    face.lowerLids.push(lower);
    eye.userData.glint = glint;
  }

  // --- Bouche : lèvres (ellipsoïdes), intérieur sombre, dents ---
  const mouth = new THREE.Group();
  placeOnSurface(mouth, faceDir(0, L.mouthY), f, -0.006);
  head.add(mouth);
  const mw = 0.075 * (1 + f.mouthWidth * 0.22); // demi-largeur
  const lipT = 0.013 * (1 + f.lips * 0.45); // épaisseur des lèvres
  const ellipsoid = (rx, ry, rz, mat) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), mat);
    m.scale.set(rx, ry, rz);
    return m;
  };
  // Bouche fermée
  const mouthLine = new THREE.Group();
  const upperLip = ellipsoid(mw, lipT * 0.8, 0.02, lipMat);
  upperLip.position.y = lipT * 0.55;
  const lowerLip = ellipsoid(mw * 0.86, lipT, 0.022, lipMat);
  lowerLip.position.y = -lipT * 0.75;
  const seam = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, mw * 1.9, 2, 4, 8), mats.dark);
  seam.rotation.z = Math.PI / 2;
  seam.position.z = 0.016;
  mouthLine.add(upperLip, lowerLip, seam);
  mouth.add(mouthLine);
  // Bouche ouverte (cri, douleur)
  const mouthOpen = new THREE.Group();
  const hole = ellipsoid(mw * 0.85, 0.042, 0.012, mats.dark);
  const teethTop = ellipsoid(mw * 0.62, 0.012, 0.01, mats.white);
  teethTop.position.set(0, 0.026, 0.006);
  const openTop = ellipsoid(mw * 0.9, lipT * 0.7, 0.018, lipMat);
  openTop.position.y = 0.042;
  const openBottom = ellipsoid(mw * 0.8, lipT * 0.9, 0.02, lipMat);
  openBottom.position.y = -0.044;
  mouthOpen.add(hole, teethTop, openTop, openBottom);
  mouth.add(mouthOpen);
  // Sourire (dents visibles, coins relevés)
  const smile = new THREE.Group();
  const smileHole = ellipsoid(mw * 0.95, 0.024, 0.01, mats.dark);
  smileHole.position.y = -0.006;
  const smileTeeth = ellipsoid(mw * 0.8, 0.013, 0.01, mats.white);
  smileTeeth.position.set(0, 0.002, 0.005);
  const smileLower = new THREE.Mesh(new THREE.TorusGeometry(mw, lipT * 0.85, 8, 20, Math.PI), lipMat);
  smileLower.rotation.z = Math.PI;
  smileLower.scale.set(1, 0.42, 0.9);
  smileLower.position.y = 0.006;
  const smileUpper = ellipsoid(mw * 1.02, lipT * 0.6, 0.018, lipMat);
  smileUpper.position.y = 0.017;
  smile.add(smileHole, smileTeeth, smileLower, smileUpper);
  mouth.add(smile);
  // Les lèvres suivent l'arrondi du visage (plates, elles dépasseraient de profil,
  // en « bec de canard ») : on recule chaque point selon sa distance au milieu.
  mouth.updateMatrix();
  const toMouth = mouth.matrix.clone().invert();
  const corner = frame(marks.mouthHalf, L.mouthY).p;
  // Courbe qui amène les coins à la hauteur voulue (dy, par rapport au milieu)
  const bendTo = (dy) => {
    const c = new THREE.Vector3(corner.x, mouth.position.y + dy, corner.z).applyMatrix4(toMouth);
    return { y: c.y / c.x ** 2, z: Math.min(0, c.z) / c.x ** 2 };
  };
  // Au repos : coins un peu plus bas que le milieu, car la caméra du jeu regarde d'en
  // haut, et vue d'en haut une bouche courbée paraît sourire.
  const neutralBend = bendTo(-0.3 * (mouth.position.z - corner.z));
  // Sourire : coins relevés de 4 cm, quelle que soit la forme du menton
  const smileBend = bendTo(0.04 * (corner.x / mw) ** 2);
  for (const part of [mouthLine, mouthOpen, smile]) {
    const bend = part === smile ? smileBend : neutralBend;
    for (const piece of part.children) {
      piece.updateMatrix();
      piece.geometry.applyMatrix4(piece.matrix);
      piece.position.set(0, 0, 0);
      piece.rotation.set(0, 0, 0);
      piece.scale.set(1, 1, 1);
      const at = piece.geometry.attributes.position;
      for (let i = 0; i < at.count; i++) {
        const x2 = at.getX(i) ** 2;
        at.setY(i, at.getY(i) + bend.y * x2);
        at.setZ(i, at.getZ(i) + bend.z * x2);
      }
      piece.geometry.computeVertexNormals();
    }
  }
  // Un peu en avant : sinon, les dents et les coins s'enfoncent dans les joues
  smile.position.set(0, -0.012, 0.012);
  Object.assign(face, { mouthLine, mouthOpen, smile });

  // --- Rides (traits peints + rouleaux de papier) ---
  const wrinkles = buildWrinkles(lines, exaggeration, frame, marks, { lineMat, skinMat: mats.skin });
  head.add(wrinkles.group);
  face.setWrinkles = wrinkles.setMood;

  return { head, face, f, ears, marks, frame };
}
