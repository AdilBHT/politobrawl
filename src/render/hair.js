// Coiffures sculptées (têtes de carnaval).
//
// Une coiffure = une « coque » posée sur le crâne : pour chaque direction autour de
// la tête, on décide s'il y a des cheveux (ligne d'implantation : front, tempes,
// au-dessus des oreilles, nuque), et quelle épaisseur ils ont (volume sur le dessus,
// mèche relevée devant, raie, frange…). Les cheveux longs tombent ensuite à la
// verticale comme un rideau. Des sillons « coups de peigne » suivent le sens de la
// coiffure, comme sur une tête de carnaval sculptée.
//
// Réglages d'une coiffure (champ `hairStyle` du perso dans characters.js) :
//   front      hauteur de la racine des cheveux au milieu du front (plus grand = front haut)
//   recession  tempes dégarnies (golfes) : 0 = aucun, 0.3 = très dégarni
//   side       hauteur de la ligne au-dessus des oreilles
//   nape       hauteur de la ligne dans la nuque
//   top / sides / back   épaisseur (m) sur le dessus, les côtés, l'arrière
//   lift       mèche relevée juste derrière le front (banane, houppe), en m
//   partX      position de la raie (-0.4 = côté gauche de l'écran, 0.4 = droit), null = pas de raie
//   sweep      cheveux poussés d'un côté (-1 / +1) : plus de volume de ce côté
//   fringe     frange : jusqu'où les cheveux descendent sur le front
//   fringeSide frange en biais (+ = plus longue côté droit de l'écran)
//   length     cheveux longs : longueur qui pend (m) ; cut = où ils commencent à tomber
//   flare      pointes qui s'écartent ; waves = ondulations
//   grooves / grooveFreq   profondeur et nombre des sillons de peigne
//   messy      mèches en bataille (0 à 1)
//   bulge      cheveux longs : volume arrondi du « carré » (m)
//   fringeVol  épaisseur de la frange / de la mèche sur le front (m)
//   greyTemples tempes plus claires (grisonnantes), 0 à 1

import * as THREE from 'three';
import { headSurface } from './head.js';
import { papierMaterial, addNormalOutline } from './papier.js';

const DEFAULTS = {
  front: 0.55,
  recession: 0,
  side: 0.2,
  nape: -0.35,
  top: 0.04,
  sides: 0.016,
  back: 0.026,
  lift: 0,
  partX: null,
  sweep: 0,
  fringe: 0,
  fringeSide: 0,
  length: 0,
  cut: -0.05,
  flare: 0,
  waves: 0,
  grooves: 0.006,
  grooveFreq: 24,
  messy: 0,
  bulge: 0,
  fringeVol: 0.02,
  greyTemples: 0,
};

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
function smoothNoise(d, k) {
  // Somme de sinus : doux et toujours identique
  return (
    0.5 +
    0.25 * Math.sin(d.x * k * 1.7 + d.y * k * 0.9 + 1.3) * Math.sin(d.z * k * 1.3 - d.y * k * 1.1) +
    0.25 * Math.sin(d.x * k * 0.7 - d.z * k * 1.9 + d.y * k * 2.3)
  );
}

// Hauteur de la ligne d'implantation selon l'angle autour de la tête (0 = devant)
function hairline(s, a, dx) {
  const hTemple = s.front + s.recession;
  let h;
  if (a < 0.55) h = lerp(s.front, hTemple, smooth(0, 0.55, a));
  else if (a < 1.5) h = lerp(hTemple, s.side, smooth(0.55, 1.5, a));
  else h = lerp(s.side, s.nape, smooth(1.5, Math.PI, a));
  // Frange : les cheveux descendent sur le front
  if (s.fringe) h -= s.fringe * (1 - smooth(0.35, 0.95, a)) * Math.max(0, 1 + s.fringeSide * dx * 2);
  return h;
}

export function buildSculptedHair(styleIn, f, color, { segments = 110 } = {}) {
  const s = { ...DEFAULTS, ...styleIn };
  const long = s.length > 0;
  const rows = Math.round(segments * 0.75);
  const geo = new THREE.SphereGeometry(1, segments, rows);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const visible = new Uint8Array(pos.count);
  const outline = new Float32Array(pos.count);
  const d = new THREE.Vector3();
  const q = new THREE.Vector3();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const cutRadius = Math.sqrt(1 - s.cut * s.cut);

  for (let i = 0; i < pos.count; i++) {
    d.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    // Angle autour de la tête, lu sur la colonne du maillage (aux pôles, x = z = 0 :
    // on ne pourrait pas le retrouver à partir de la position)
    const phi = ((i % (segments + 1)) / segments) * Math.PI * 2;
    const az = Math.atan2(-Math.cos(phi), Math.sin(phi));
    const a = Math.abs(az); // 0 devant, π derrière

    // Cheveux longs : sur les côtés et derrière, pas de ligne d'implantation en bas.
    // Sous la hauteur `cut`, ils pendent : q = leur point de départ, à cette hauteur.
    const zone = long ? smooth(0.7, 1.05, a) : 0;
    const hanging = zone > 0 && d.y < s.cut;
    if (hanging) q.set(Math.sin(az) * cutRadius, s.cut, Math.cos(az) * cutRadius);
    else q.copy(d);
    const h = lerp(hairline(s, a, q.x), -1.5, zone);
    const cover = smooth(h - 0.05, h + 0.03, q.y);
    visible[i] = cover > 0.02 ? 1 : 0;

    // --- Épaisseur (calculée en q : le rideau démarre avec celle de la coiffure) ---
    let T = s.sides + (s.top - s.sides) * smooth(0.15, 0.9, q.y);
    T += (s.back - s.sides) * smooth(1.8, 3.0, a) * smooth(-0.4, 0.3, q.y);
    // Mèche relevée juste derrière le front
    const behind = (q.y - (h + 0.13)) / 0.18;
    T += s.lift * Math.exp(-behind * behind) * (1 - smooth(0.35, 1.1, a)) * (1 + s.sweep * q.x * 0.8);
    // Cheveux poussés d'un côté
    T *= 1 + s.sweep * q.x * 0.7;
    // Raie : sillon net du front vers le sommet
    let part = 0;
    if (s.partX !== null) {
      const px = (q.x - s.partX) / 0.05;
      part = Math.exp(-px * px) * smooth(0.25, 0.55, q.y) * smooth(-0.5, 0.2, q.z);
      // Creux peu profond (la peinture sombre fait le reste) : plus étroit que les
      // mailles de la coiffure, un creux profond donne un trait noir en dents de scie
      T -= Math.min(T * 0.6, 0.009) * part;
    }
    outline[i] = 0.012 * (1 - Math.min(1, part * 1.5)); // pas de contour noir dans le creux de la raie
    // Mèches en bataille
    if (s.messy) T += s.messy * (smoothNoise(q, 9) - 0.45) * 0.035;
    // Plus fin à la racine (le bord se fond dans le crâne), sauf la frange qui est
    // une vraie mèche épaisse posée sur le front
    const fringeEdge = s.fringe ? 1 - smooth(0.3, 0.9, a) : 0;
    T *= lerp(smooth(h - 0.05, h + 0.14, q.y), 1, fringeEdge * 0.8);
    if (s.fringe) {
      const hNoFringe = hairline({ ...s, fringe: 0 }, a, q.x);
      const onForehead = smooth(h - 0.02, h + 0.06, q.y) * (1 - smooth(hNoFringe - 0.02, hNoFringe + 0.12, q.y));
      T += s.fringeVol * onForehead * fringeEdge;
    }

    // --- Sillons de peigne ---
    // Sur le dessus : lignes d'avant en arrière ; cheveux qui pendent : lignes
    // verticales. On passe de l'un à l'autre en douceur (sinon, une marche se voit).
    const wobble = smoothNoise(d, 5) * 1.5;
    const gTop = 0.5 + 0.5 * Math.sin(Math.atan2(d.x - (s.partX ?? 0) * 0.5, d.y + 0.6) * s.grooveFreq + wobble);
    const gSide = 0.5 + 0.5 * Math.sin(az * s.grooveFreq + wobble);
    const g = lerp(gTop, gSide, zone * smooth(s.cut + 0.4, s.cut, d.y));
    T -= s.grooves * g * cover;

    // --- Position ---
    headSurface(q, f, p);
    n.copy(p).normalize();
    radial.set(p.x, 0, p.z).normalize();
    p.addScaledVector(n, cover * (Math.max(0, T) + 0.004));
    if (hanging) {
      const drop = (s.cut - d.y) / (s.cut + 1); // 0 au départ, 1 aux pointes
      // Le volume commence à 0 et sans cassure, les pointes rebiquent à la fin
      const bob = s.bulge * Math.sin(Math.PI * Math.min(1, drop)) ** 2;
      p.addScaledVector(radial, bob + s.flare * drop ** 4 + s.waves * Math.sin(drop * 9 + a * 3) * drop);
      p.y -= drop * s.length;
    }
    // Hors de la coiffure : on rentre le bord sous la peau
    if (cover < 0.5) {
      const tuck = lerp(0.97, 1, cover * 2);
      p.x *= tuck;
      p.z *= tuck;
      if (!hanging) p.y *= tuck;
    }
    pos.setXYZ(i, p.x, p.y, p.z);

    // Peinture : sillons et raie plus sombres
    let shade = 1 - 0.22 * g - 0.35 * part;
    if (s.greyTemples) shade *= 1 + s.greyTemples * smooth(0.9, 1.4, a) * (1 - smooth(-0.1, 0.5, d.y)) * 0.6;
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  // On ne garde que les triangles de la coiffure : ceux cachés dans la tête
  // coûteraient du temps de dessin pour rien.
  const all = geo.index.array;
  const kept = [];
  for (let i = 0; i < all.length; i += 3) {
    if (visible[all[i]] || visible[all[i + 1]] || visible[all[i + 2]]) kept.push(all[i], all[i + 1], all[i + 2]);
  }
  geo.setIndex(kept);
  geo.computeVertexNormals();
  // Couture du maillage (première et dernière colonne au même endroit) : même
  // éclairage des deux côtés, sinon un trait vertical apparaît sur la tempe.
  const nor = geo.attributes.normal;
  for (let r = 0; r <= rows; r++) {
    const i0 = r * (segments + 1);
    const i1 = i0 + segments;
    n.set(nor.getX(i0) + nor.getX(i1), nor.getY(i0) + nor.getY(i1), nor.getZ(i0) + nor.getZ(i1));
    if (n.lengthSq() < 1e-9) continue; // point qui ne sert à aucun triangle
    n.normalize();
    nor.setXYZ(i0, n.x, n.y, n.z);
    nor.setXYZ(i1, n.x, n.y, n.z);
  }

  const mat = papierMaterial(color, 'hair', { vertexColors: true, side: long ? THREE.DoubleSide : THREE.FrontSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  addNormalOutline(mesh, outline);
  return { mesh, material: mat };
}
