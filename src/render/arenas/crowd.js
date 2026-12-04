// La foule : des petits personnages en papier mâché à grosse tête (comme des santons),
// tous inventés (aucune vraie personne). Ils regardent le combat, s'agitent un peu,
// et bondissent en levant les bras quand un gros coup tombe.
//
// Pour que ce soit léger, chaque morceau (corps, têtes, cheveux, bras…) est un seul
// objet répété des centaines de fois (« instances ») : ~10 objets pour toute la foule.

import * as THREE from 'three';
import { papierMaterial, papierOutlineMaterial } from '../papier.js';
import { seeded } from './kit.js';

export const SKINS = [0xf2c6a0, 0xe8b48c, 0xd59a6e, 0xb97a50, 0x8d5a3b, 0x6b4029, 0xf5d3b8];
export const HAIRS = [0x2b1d14, 0x4a3020, 0x6e4a2a, 0xa87a4a, 0xd8b070, 0x9a9a9a, 0xdedede, 0x1a1a1a, 0x8a3a1a];

// Formes, dans le repère d'un personnage (pieds en 0, regard vers +z).
// Habillés comme de vrais gens : veste ou haut, pantalon (ou jupe), chaussures, mains.
const HIP = 0.6; // hauteur des hanches
const THIGH = 0.29; // longueur de la cuisse (et du tibia)
const LEG_X = 0.105; // écart des jambes
const ARM = 0.5; // longueur des manches

function lathe(pts, seg = 9, depth = 0.8) {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  g.scale(1, 1, depth);
  return g;
}
// veste / haut : s'arrête aux hanches, un peu évasé en bas
const torsoGeometry = () => lathe([[0.0, 0.52], [0.255, 0.52], [0.27, 0.58], [0.245, 0.72], [0.235, 0.84], [0.25, 0.98], [0.25, 1.08], [0.2, 1.2], [0.09, 1.28], [0.0, 1.3]]);
// jupe : pivot aux hanches (pour pouvoir la plier quand on est assis)
const skirtGeometry = () => lathe([[0.0, -0.3], [0.275, -0.3], [0.24, -0.12], [0.215, 0.02]], 9, 0.85);
// jambe : un cylindre qui part du pivot (hanche ou genou) vers le bas
const legGeometry = (r0, r1) => new THREE.CylinderGeometry(r0, r1, THIGH, 6, 1, true).translate(0, -THIGH / 2, 0);
// plastron de chemise en V, et cravate
const shirtGeometry = () => new THREE.ConeGeometry(0.105, 0.3, 3).rotateZ(Math.PI).rotateY(Math.PI / 3).scale(1, 1, 0.35);
const tieGeometry = () => new THREE.BoxGeometry(0.05, 0.24, 0.025).translate(0, -0.12, 0);
const shoeGeometry = () => new THREE.BoxGeometry(0.12, 0.08, 0.23).translate(0, -0.04, 0.045);
const HEAD_Y = 1.56;

// pivot de la tête au cou ; les morceaux du visage sont donnés par rapport au centre de la tête
const FACE = {
  head: { y: 0.0, geo: () => new THREE.SphereGeometry(0.3, 11, 8).scale(1, 1.08, 1) },
  hair: { y: 0.04, geo: () => new THREE.SphereGeometry(0.315, 11, 4, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(-0.5).translate(0, 0.02, -0.02) },
  nose: { y: -0.03, z: 0.29, geo: () => new THREE.SphereGeometry(0.075, 6, 4).scale(1, 0.9, 1.1) },
  eyes: { y: 0.05, z: 0.255, x: 0.11, geo: () => new THREE.SphereGeometry(0.038, 5, 3) },
  mouth: { y: -0.14, z: 0.255, geo: () => new THREE.SphereGeometry(0.06, 6, 3).scale(1.5, 0.5, 0.6) },
};

// Couleurs des vêtements du bas : sobres, pour que l'ensemble reste crédible
export const TROUSERS = [0x2b3a55, 0x34466a, 0x1e2a40, 0x2a2a30, 0x4a4a52, 0x6a6a70, 0xb0a07c, 0x4a3828];
const SKIRTS = [0x2a2a30, 0x2b3a55, 0x6a2a3a, 0x4a4a52, 0xb0a07c, 0x3f5a3a];
const SHOES = [0x1a1410, 0x2a1a10, 0x3a2414, 0x1a1a1e];
const SNEAKERS = [0xece8de, 0xd8d8d8];
const SHIRTS = [0xf4f2ec, 0xf4f2ec, 0xf4f2ec, 0xcfe0f0];
const TIES = [0xa82a2a, 0x2a4a9a, 0x6a2a5a, 0x2a6a4a, 0x8a6a2a, 0x1a1a22];

/**
 * people : liste de { x, y, z, ry, s?, type?, clothes?, trousers?, suit?, skirt?, sit? }
 *   type : 'fan' (normal), 'calm' (réagit peu), 'sleepy' (dort, tête penchée)
 *   clothes : couleur du haut ; trousers : du pantalon ; suit : costume (chemise + cravate,
 *   pantalon assorti) ; skirt : jupe ; sit : assis (y = hauteur du siège)
 * options : { clothes: [couleurs du haut], trousers: [couleurs du bas], formal (0-1 : part de
 *   costumes), skirts (0-1 : part de jupes), seed, react (0-1 : force des réactions) }
 *   Sans précision, un haut sombre est le plus souvent un costume.
 */
export function createCrowd(people, {
  clothes = [0x3b5fa8, 0xc8413b, 0x3f8a52, 0xe0a93a, 0x7a4a8a, 0x2f2f3a, 0xe6e0d0],
  trousers = TROUSERS, formal = 0, skirts = 0.22, seed = 5, react = 1, outline = true,
} = {}) {
  const rnd = seeded(seed);
  const N = people.length;
  const group = new THREE.Group();
  const mats = {
    cloth: papierMaterial(0xffffff, 'cloth'),
    paper: papierMaterial(0xffffff, 'paper'),
    hair: papierMaterial(0xffffff, 'hair'),
    dark: new THREE.MeshBasicMaterial({ color: 0x1c1410 }),
    mouth: new THREE.MeshBasicMaterial({ color: 0x5a1a18 }),
  };
  const make = (geo, mat, count) => {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(m);
    return m;
  };
  const outlineGeo = (geo, t) => {
    const g = geo.clone();
    g.computeBoundingBox();
    const c = new THREE.Vector3();
    const s = new THREE.Vector3();
    g.boundingBox.getCenter(c);
    g.boundingBox.getSize(s);
    g.translate(-c.x, -c.y, -c.z);
    g.scale(1 + (2 * t) / s.x, 1 + (2 * t) / s.y, 1 + (2 * t) / s.z);
    g.translate(c.x, c.y, c.z);
    return g;
  };

  const torsoGeo = torsoGeometry();
  const headGeo = FACE.head.geo();
  const skirtGeo = skirtGeometry();
  const thighGeo = legGeometry(0.092, 0.082);
  const shinGeo = legGeometry(0.08, 0.068);
  const armGeo = new THREE.CylinderGeometry(0.062, 0.072, ARM, 5, 1, true).translate(0, -ARM / 2, 0);
  const body = make(torsoGeo, mats.cloth, N);
  const skirt = make(skirtGeo, mats.cloth, N);
  const thighs = make(thighGeo, mats.cloth, N * 2);
  const shins = make(shinGeo, mats.cloth, N * 2);
  const shoes = make(shoeGeometry(), mats.cloth, N * 2);
  const shirt = make(shirtGeometry(), mats.cloth, N);
  const tie = make(tieGeometry(), mats.cloth, N);
  const head = make(headGeo, mats.paper, N);
  const hair = make(FACE.hair.geo(), mats.hair, N);
  const nose = make(FACE.nose.geo(), mats.paper, N);
  const eyes = make(FACE.eyes.geo(), mats.dark, N * 2);
  const mouth = make(FACE.mouth.geo(), mats.mouth, N);
  const arms = make(armGeo, mats.cloth, N * 2);
  const hands = make(new THREE.SphereGeometry(0.068, 6, 4).scale(0.9, 1.1, 0.9), mats.paper, N * 2);
  const bodyLine = outline ? make(outlineGeo(torsoGeo, 0.02), papierOutlineMaterial, N) : null;
  const skirtLine = outline ? make(outlineGeo(skirtGeo, 0.018), papierOutlineMaterial, N) : null;
  const thighLine = outline ? make(outlineGeo(thighGeo, 0.016), papierOutlineMaterial, N * 2) : null;
  const shinLine = outline ? make(outlineGeo(shinGeo, 0.016), papierOutlineMaterial, N * 2) : null;
  const headLine = outline ? make(outlineGeo(headGeo, 0.018), papierOutlineMaterial, N) : null;

  // Matrices de travail
  const P = new THREE.Matrix4();
  const H = new THREE.Matrix4();
  const L = new THREE.Matrix4();
  const M = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const sc = new THREE.Vector3();
  const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
  const history = []; // excitation récente (pour le temps de réaction)

  const local = (x, y, z, rx = 0, ry = 0, rz = 0, s = one) => L.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s);
  const handLocal = local(0, -ARM - 0.03, 0.01).clone();
  const noseLocal = local(0, FACE.nose.y, FACE.nose.z).clone();
  const eyeAt = (k, open) => local((k ? 1 : -1) * FACE.eyes.x, FACE.eyes.y, FACE.eyes.z, 0, 0, 0, sc.set(1, open, 1)).clone();
  const eyeOpen = [eyeAt(0, 1), eyeAt(1, 1)];
  const eyeShut = [eyeAt(0, 0.15), eyeAt(1, 0.15)];

  const color = new THREE.Color();
  const hsl = {};
  const paint = (mesh, i, hex) => mesh.setColorAt(i, color.setHex(hex));
  const data = people.map((p, i) => {
    const skin = rnd.pick(SKINS);
    const cloth = p.clothes ?? rnd.pick(clothes);
    const hairColor = rnd() < 0.12 ? skin : rnd.pick(HAIRS); // quelques chauves
    color.setHex(cloth).getHSL(hsl, THREE.SRGBColorSpace);
    const suit = p.suit ?? (rnd() < formal || (hsl.l < 0.28 && rnd() < 0.75));
    const hasSkirt = p.skirt ?? rnd() < skirts;
    const bottom = p.trousers ?? (suit ? cloth : rnd.pick(trousers));
    const legs = hasSkirt ? rnd.pick([skin, skin, 0x2a2a30]) : bottom;
    const shoe = !suit && rnd() < 0.25 ? rnd.pick(SNEAKERS) : rnd.pick(SHOES);
    paint(head, i, skin);
    paint(nose, i, color.setHex(skin).offsetHSL(0, 0.05, -0.04).getHex());
    paint(hair, i, hairColor);
    paint(body, i, cloth);
    paint(skirt, i, suit ? cloth : rnd.pick(SKIRTS));
    paint(shirt, i, rnd.pick(SHIRTS));
    paint(tie, i, rnd.pick(TIES));
    for (let k = 0; k < 2; k++) {
      paint(arms, i * 2 + k, cloth);
      paint(hands, i * 2 + k, skin);
      paint(thighs, i * 2 + k, legs);
      paint(shins, i * 2 + k, legs);
      paint(shoes, i * 2 + k, shoe);
    }
    const type = p.type ?? (rnd() < 0.07 ? 'sleepy' : rnd() < 0.3 ? 'calm' : 'fan');
    const s = p.s ?? rnd.range(0.88, 1.08);
    // morceaux qui ne bougent pas par rapport au corps : calculés une fois pour toutes
    const sit = !!p.sit;
    const fixed = { thigh: [], shin: [], shoe: [] };
    for (let k = 0; k < 2; k++) {
      const side = k ? 1 : -1;
      const splay = sit ? side * 0.06 : 0;
      const thigh = local(side * LEG_X, HIP, 0, sit ? -Math.PI / 2 : 0, splay, side * (sit ? 0 : 0.02)).clone();
      const shin = thigh.clone().multiply(local(0, -THIGH, 0, sit ? Math.PI / 2 - 0.12 : 0));
      fixed.thigh.push(thigh);
      fixed.shin.push(shin);
      fixed.shoe.push(shin.clone().multiply(local(0, -THIGH + 0.06, 0, sit ? 0.12 : 0, -side * 0.08)));
    }
    fixed.skirt = hasSkirt ? local(0, HIP - 0.06, 0, sit ? -1.15 : 0).clone() : null;
    fixed.shirt = suit ? local(0, 1.04, 0.19, -0.2).clone() : null;
    fixed.tie = suit && rnd() < 0.75 ? local(0, 1.17, 0.2, -0.2).clone() : null;
    return {
      ...p,
      s,
      // assis : les hanches se posent sur le siège (y = hauteur du siège)
      baseY: sit ? p.y + 0.05 - HIP * s : p.y,
      fixed,
      hairLocal: local(0, FACE.hair.y, 0, 0, 0, 0, sc.set(rnd.range(0.95, 1.12), rnd.range(0.8, 1.25), rnd.range(0.95, 1.1))).clone(),
      phase: rnd() * Math.PI * 2,
      speed: rnd.range(0.7, 1.4),
      react: type === 'sleepy' ? 0.05 : type === 'calm' ? rnd.range(0.2, 0.5) : rnd.range(0.6, 1.2),
      type,
      lag: rnd.range(0, 0.25), // temps de réaction (s)
      clap: rnd() < 0.35,
    };
  });
  for (const m of group.children) if (m.instanceColor) m.instanceColor.needsUpdate = true;

  // Le bas du corps (jambes, chaussures, jupe) reste planté au sol : il ne se balance pas avec
  // le buste, et on ne le recalcule que quand la personne saute (le plus souvent, jamais).
  const G = new THREE.Matrix4();
  const UP = new THREE.Vector3(0, 1, 0);
  const lower = [skirt, thighs, shins, shoes, skirtLine, thighLine, shinLine].filter(Boolean);
  const upper = group.children.filter((m) => !lower.includes(m));
  const place = (mesh, line, i, rel, base = P) => {
    if (rel) M.multiplyMatrices(base, rel);
    else M.copy(HIDDEN);
    mesh.setMatrixAt(i, M);
    line?.setMatrixAt(i, M);
  };

  function update(dt, time, focus = { x: 0, z: 0 }, excitement = 0) {
    history.push(excitement);
    if (history.length > 20) history.shift();
    let lowerMoved = false;
    for (let i = 0; i < N; i++) {
      const p = data[i];
      const past = history[Math.max(0, history.length - 1 - Math.round(p.lag * 60))] ?? 0;
      const ex = Math.min(1.3, past * p.react * react);
      const t = time * p.speed + p.phase;
      const jump = Math.max(0, Math.sin(time * 10 + p.phase)) * 0.18 * ex;
      const hop = jump < 0.005 ? 0 : jump; // les tout petits sauts ne se voient pas
      const bob = Math.sin(t * 2) * 0.012;
      // corps
      e.set(0, p.ry + Math.sin(t * 0.7) * 0.05, Math.sin(t * 1.3) * 0.025, 'YXZ');
      P.compose(v.set(p.x, p.baseY + hop + bob, p.z), q.setFromEuler(e), sc.set(p.s, p.s, p.s));
      body.setMatrixAt(i, P);
      bodyLine?.setMatrixAt(i, P);
      const f = p.fixed;
      place(shirt, null, i, f.shirt);
      place(tie, null, i, f.tie);
      if (p.lastHop !== hop) {
        p.lastHop = hop;
        lowerMoved = true;
        G.compose(v.set(p.x, p.baseY + hop, p.z), q.setFromAxisAngle(UP, p.ry), sc.set(p.s, p.s, p.s));
        place(skirt, skirtLine, i, f.skirt, G);
        for (let k = 0; k < 2; k++) {
          place(thighs, thighLine, i * 2 + k, f.thigh[k], G);
          place(shins, shinLine, i * 2 + k, f.shin[k], G);
          place(shoes, null, i * 2 + k, f.shoe[k], G);
        }
      }
      // tête : elle suit le combat (sauf ceux qui dorment)
      let yaw = Math.atan2(focus.x - p.x, focus.z - p.z) - p.ry;
      yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      yaw = Math.max(-1, Math.min(1, yaw));
      const sleepy = p.type === 'sleepy';
      const tilt = sleepy ? 0.45 : Math.sin(t * 0.9) * 0.06;
      const nod = sleepy ? 0.35 + Math.sin(time * 0.8 + p.phase) * 0.05 : -0.05 - ex * 0.15;
      H.multiplyMatrices(P, local(0, HEAD_Y, 0, nod, sleepy ? 0 : yaw, tilt));
      head.setMatrixAt(i, H);
      headLine?.setMatrixAt(i, H);
      M.multiplyMatrices(H, p.hairLocal);
      hair.setMatrixAt(i, M);
      M.multiplyMatrices(H, noseLocal);
      nose.setMatrixAt(i, M);
      const eye = sleepy || Math.sin(time * 0.9 + p.phase * 3) > 0.985 ? eyeShut : eyeOpen;
      for (let k = 0; k < 2; k++) {
        M.multiplyMatrices(H, eye[k]);
        eyes.setMatrixAt(i * 2 + k, M);
      }
      const open = 0.6 + ex * 2.2 + (sleepy ? 0.5 : 0);
      M.multiplyMatrices(H, local(0, FACE.mouth.y, FACE.mouth.z, 0, 0, 0, sc.set(1, open, 1)));
      mouth.setMatrixAt(i, M);
      // bras : le long du corps, qui applaudissent un peu, ou levés quand ça bouge ;
      // assis et calme : les mains sur les genoux
      const up = Math.min(1, ex * 1.3);
      const clap = p.clap && !sleepy ? Math.max(0, Math.sin(time * 14 + p.phase)) * 0.25 * (0.3 + ex) : 0;
      const lap = p.sit ? 0.9 * (1 - up) : 0;
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        const rest = 0.18 + clap;
        const raise = 2.7 + Math.sin(time * 11 + p.phase + k) * 0.25;
        const rz = side * (rest + (raise - rest) * up - lap * 0.12);
        const rx = -0.5 * clap * 2 - up * 0.2 - lap;
        M.multiplyMatrices(P, local(side * 0.24, 1.17, 0, rx, 0, rz));
        arms.setMatrixAt(i * 2 + k, M);
        M.multiply(handLocal);
        hands.setMatrixAt(i * 2 + k, M);
      }
    }
    for (const m of upper) m.instanceMatrix.needsUpdate = true;
    if (lowerMoved) for (const m of lower) m.instanceMatrix.needsUpdate = true;
  }

  update(0, 0);
  return { group, update, count: N };
}

// Rangées de spectateurs le long d'une ligne (de a à b), face à `face` (point regardé).
export function rowOfPeople(a, b, spacing, y, face, opts = {}) {
  const out = [];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const n = Math.max(1, Math.floor(len / spacing));
  const rnd = opts.rnd ?? Math.random;
  for (let i = 0; i <= n; i++) {
    if (opts.skip && rnd() < opts.skip) continue;
    const t = n ? i / n : 0.5;
    const x = a.x + dx * t + (rnd() - 0.5) * (opts.jitter ?? 0.15);
    const z = a.z + dz * t + (rnd() - 0.5) * (opts.jitter ?? 0.15);
    out.push({ x, y, z, ry: Math.atan2(face.x - x, face.z - z), ...opts.extra });
  }
  return out;
}
