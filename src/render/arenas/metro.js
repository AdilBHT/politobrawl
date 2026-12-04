// Le quai du métro « Assemblée nationale », style carnaval : une station sous sa voûte de
// carreaux blancs biseautés, en papier mâché et carton peint. On se bat sur le quai ; au fond,
// le bord du quai, les deux voies et le quai d'en face. Autour : les plaques émaillées bleues,
// les affiches (qui se moquent de la politique en général), les sièges colorés, les couloirs
// de sortie, l'écran « prochain train », le plan du métro, l'accordéoniste, les voyageurs.
// Une rame passe de temps en temps sur la voie d'en face (décor).
//
// Repère : la caméra télé regarde vers -z (le « fond » = les voies et le quai d'en face).
// Le danger de l'arène (la rame qui passe sans s'arrêter, sur la voie proche) est dessiné par
// propsView.js avec buildTrain().

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '../../game/arena.js';
import { papierMaterial } from '../papier.js';
import {
  seeded, shade, at, part, G, box, cyl, bake, createAtlas, paintText, paintBackground, paintBorder, FONTS,
} from './kit.js';
import { createCrowd, rowOfPeople, SKINS, HAIRS } from './crowd.js';

const H = ARENA_HALF_SIZE;

// Plan de la station (z) : quai, bord, voies, quai d'en face, voûte
export const STATION = {
  edge: -10.9, // bord du quai (au fond de l'arène)
  trackNear: -13.2, // voie où passe la rame dangereuse
  trackFar: -17.0, // voie d'en face (rames du décor)
  farEdge: -19.2, // bord du quai d'en face
  back: -23.4, // mur du fond (sous la voûte)
  front: 24, // mur de devant (loin : la caméra télé recule jusqu'à ~20 m quand les persos s'écartent)
  half: 44, // les tunnels, de chaque côté
  rail: -0.9, // hauteur du dessus des rails (le quai est à 0)
  pit: -1.05, // fond de la voie
};
const S = STATION;
const LINE_GREEN = 0x0a7a4e;

const C = {
  tile: 0xf1eee6,
  concrete: 0x7c7870,
  steel: 0x9aa4ac,
  blue: 0x1f3f8a,
  green: LINE_GREEN,
  ink: 0x2a1a14,
};

// --- Textures ----------------------------------------------------------------------

function canvasTex(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
const texCache = {};

// Carreaux blancs biseautés (8 × 16 carreaux en quinconce, 1 motif = 2,4 m × 2,4 m)
function tileTexture() {
  return (texCache.tile ??= canvasTex(512, (ctx, s) => {
    const rnd = seeded(12);
    ctx.fillStyle = '#a8a296';
    ctx.fillRect(0, 0, s, s);
    const tw = s / 8;
    const th = s / 16;
    for (let r = 0; r < 16; r++) {
      const off = r % 2 ? tw / 2 : 0;
      for (let k = -1; k < 8; k++) {
        const x = off + k * tw + 2;
        const y = r * th + 2;
        const w = tw - 4;
        const h = th - 4;
        const base = new THREE.Color(0xf3f0e8).offsetHSL(0, 0, rnd.range(-0.03, 0.01));
        ctx.fillStyle = `#${base.getHexString()}`;
        ctx.fillRect(x, y, w, h);
        // biseau : bord clair en haut à gauche, ombre en bas à droite
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(x, y, w, 3);
        ctx.fillRect(x, y, 3, h);
        ctx.fillStyle = 'rgba(120,110,95,0.35)';
        ctx.fillRect(x, y + h - 3, w, 3);
        ctx.fillRect(x + w - 3, y, 3, h);
        // reflet
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(x + w * 0.15, y + h * 0.3, w * 0.35, h * 0.18);
      }
    }
    // un peu de patine
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(140,120,90,0.05)';
      ctx.beginPath();
      ctx.ellipse(rnd() * s, rnd() * s, rnd.range(20, 70), rnd.range(10, 40), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }));
}

// Dalles du quai (grandes dalles grises, 1 motif = 2,4 m)
function floorTexture() {
  return (texCache.floor ??= canvasTex(512, (ctx, s) => {
    const rnd = seeded(21);
    ctx.fillStyle = '#7d786e';
    ctx.fillRect(0, 0, s, s);
    const n = 4;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const c = new THREE.Color((i + j) % 2 ? 0xbdb3a0 : 0xa39a8a).offsetHSL(0, 0, rnd.range(-0.03, 0.02)); // en damier
        ctx.fillStyle = `#${c.getHexString()}`;
        ctx.fillRect((i * s) / n + 3, (j * s) / n + 3, s / n - 6, s / n - 6);
      }
    }
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(40,35,30,0.12)';
      ctx.fillRect(rnd() * s, rnd() * s, rnd.range(1, 3), rnd.range(1, 3));
    }
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = 'rgba(60,50,40,0.06)';
      ctx.beginPath();
      ctx.ellipse(rnd() * s, rnd() * s, rnd.range(10, 60), rnd.range(6, 30), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }));
}

// Ballast de la voie (cailloux gris-brun)
function ballastTexture() {
  return (texCache.ballast ??= canvasTex(256, (ctx, s) => {
    const rnd = seeded(33);
    ctx.fillStyle = '#4a443c';
    ctx.fillRect(0, 0, s, s);
    const cols = ['#5e574c', '#3a352f', '#6e675a', '#544d43', '#2e2a25'];
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.ellipse(rnd() * s, rnd() * s, rnd.range(1.5, 4), rnd.range(1.2, 3), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }));
}

function texturedPlane(g, tex, w, d, x, y, z, rep, kind = 'decor') {
  const t = tex.clone();
  t.needsUpdate = true;
  t.repeat.set(w / rep, d / rep);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), papierMaterial(0xffffff, kind, { map: t }));
  at(m, x, y, z, 0, -Math.PI / 2);
  m.receiveShadow = true;
  g.add(m);
  return m;
}

// La voûte : profil (murs droits, puis demi-ellipse) étiré le long de x. Vue de l'intérieur.
const VAULT = { z0: (S.front + S.back) / 2, a: (S.front - S.back) / 2, wallH: 2.6, b: 12 };
function vaultProfile(n = 40) {
  const { z0, a, wallH, b } = VAULT;
  const pts = [[z0 + a, 0], [z0 + a, wallH]];
  for (let i = 1; i < n; i++) {
    const t = (i / n) * Math.PI;
    pts.push([z0 + a * Math.cos(t), wallH + b * Math.sin(t)]);
  }
  pts.push([z0 - a, wallH], [z0 - a, 0]);
  return pts;
}
function vaultGeometry(len) {
  const prof = vaultProfile();
  const seg = 12;
  const pos = [];
  const uv = [];
  const idx = [];
  let acc = 0;
  const lens = prof.map((p, i) => (i ? (acc += Math.hypot(p[0] - prof[i - 1][0], p[1] - prof[i - 1][1])) : 0));
  for (let j = 0; j <= seg; j++) {
    const x = -len / 2 + (len * j) / seg;
    prof.forEach(([z, y], i) => {
      pos.push(x, y, z);
      uv.push(x / 2.4, lens[i] / 2.4);
    });
  }
  const n = prof.length;
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + n;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// --- La rame (aussi utilisée par le danger) -------------------------------------------
// Rame de 4 voitures, face vers +x : l'avant est en x = 0, la rame s'étend vers -x.
export const TRAIN_CAR = 8.6;
export const TRAIN_GAP = 0.4;
export const TRAIN_CARS = 4;
export const TRAIN_LENGTH = TRAIN_CARS * TRAIN_CAR + (TRAIN_CARS - 1) * TRAIN_GAP;

function paintCarSide(ctx, w, h, seed) {
  const rnd = seeded(seed);
  ctx.fillStyle = '#ece6d6';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1f3f8a';
  ctx.fillRect(0, h * 0.68, w, h * 0.32);
  ctx.fillStyle = '#0a7a4e';
  ctx.fillRect(0, h * 0.62, w, h * 0.05);
  const doors = [0.17, 0.5, 0.83];
  const dw = w * 0.14;
  // fenêtres entre les portes, avec les voyageurs serrés
  const winSpots = [[0.04, 0.09], [0.26, 0.4], [0.6, 0.74], [0.91, 0.96]];
  for (const [a, b] of winSpots) {
    const x0 = w * a;
    const x1 = w * b;
    ctx.fillStyle = '#2a3440';
    ctx.fillRect(x0, h * 0.2, x1 - x0, h * 0.3);
    for (let k = 0; k < Math.max(1, Math.round((x1 - x0) / (h * 0.14))); k++) {
      const cx = x0 + (k + 0.5) * ((x1 - x0) / Math.max(1, Math.round((x1 - x0) / (h * 0.14))));
      const cy = h * rnd.range(0.33, 0.4);
      const skin = new THREE.Color(SKINS[Math.floor(rnd() * SKINS.length)]);
      ctx.fillStyle = `#${skin.getHexString()}`;
      ctx.beginPath();
      ctx.arc(cx, cy, h * 0.06, 0, Math.PI * 2);
      ctx.fill();
      const hair = new THREE.Color(HAIRS[Math.floor(rnd() * HAIRS.length)]);
      ctx.fillStyle = `#${hair.getHexString()}`;
      ctx.beginPath();
      ctx.arc(cx, cy - h * 0.012, h * 0.062, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a4a5e';
      ctx.fillRect(cx - h * 0.07, cy + h * 0.06, h * 0.14, h * 0.1);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x0 + 4, h * 0.21, (x1 - x0) * 0.3, h * 0.04);
    ctx.strokeStyle = '#9aa4ac';
    ctx.lineWidth = h * 0.015;
    ctx.strokeRect(x0, h * 0.2, x1 - x0, h * 0.3);
  }
  for (const c of doors) {
    const x = w * c - dw / 2;
    ctx.fillStyle = '#cfd3d6';
    ctx.fillRect(x, h * 0.1, dw, h * 0.86);
    ctx.fillStyle = '#2a3440';
    ctx.fillRect(x + dw * 0.1, h * 0.18, dw * 0.33, h * 0.3);
    ctx.fillRect(x + dw * 0.57, h * 0.18, dw * 0.33, h * 0.3);
    ctx.strokeStyle = '#5a646c';
    ctx.lineWidth = h * 0.012;
    ctx.strokeRect(x, h * 0.1, dw, h * 0.86);
    ctx.beginPath();
    ctx.moveTo(x + dw / 2, h * 0.1);
    ctx.lineTo(x + dw / 2, h * 0.96);
    ctx.stroke();
    // poignée
    ctx.fillStyle = '#2a2d32';
    ctx.fillRect(x + dw * 0.4, h * 0.56, dw * 0.2, h * 0.04);
  }
  // numéro de ligne
  ctx.fillStyle = '#0a7a4e';
  ctx.beginPath();
  ctx.arc(w * 0.985, h * 0.12, h * 0.06, 0, Math.PI * 2);
  ctx.fill();
  paintText(ctx, '12', w * 0.985, h * 0.125, h * 0.07, '#ffffff', { jitter: 0.2 });
}
function paintCabFront(ctx, w, h) {
  ctx.fillStyle = '#ece6d6';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1f3f8a';
  ctx.fillRect(0, h * 0.68, w, h * 0.32);
  ctx.fillStyle = '#0a7a4e';
  ctx.fillRect(0, h * 0.62, w, h * 0.05);
  // pare-brise et conducteur
  ctx.fillStyle = '#2a3440';
  ctx.fillRect(w * 0.08, h * 0.16, w * 0.84, h * 0.36);
  ctx.fillStyle = '#d59a6e';
  ctx.beginPath();
  ctx.arc(w * 0.3, h * 0.38, h * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a4a8a';
  ctx.beginPath();
  ctx.arc(w * 0.3, h * 0.35, h * 0.075, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(w * 0.55, h * 0.17);
  ctx.lineTo(w * 0.7, h * 0.17);
  ctx.lineTo(w * 0.5, h * 0.51);
  ctx.lineTo(w * 0.35, h * 0.51);
  ctx.fill();
  // phares
  for (const x of [0.2, 0.8]) {
    ctx.fillStyle = '#fff6d0';
    ctx.beginPath();
    ctx.arc(w * x, h * 0.8, h * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2a2d32';
    ctx.lineWidth = h * 0.012;
    ctx.stroke();
  }
  // pastille de la ligne
  ctx.fillStyle = '#0a7a4e';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.08, h * 0.055, 0, Math.PI * 2);
  ctx.fill();
  paintText(ctx, '12', w * 0.5, h * 0.085, h * 0.065, '#ffffff', { jitter: 0.2 });
}

// Renvoie un groupe peint (à fusionner avec bake) ; posé sur les rails (y = 0 au niveau du quai).
export function buildTrain() {
  const atlas = createAtlas(1024);
  const root = new THREE.Group();
  const y0 = S.rail + 0.3; // bas de la caisse
  const hgt = 3.15;
  const wid = 2.4;
  const front = atlas.sign(wid, hgt, (ctx, w, h) => paintCabFront(ctx, w, h), 70);
  for (let c = 0; c < TRAIN_CARS; c++) {
    const xc = -TRAIN_CAR / 2 - c * (TRAIN_CAR + TRAIN_GAP);
    const car = at(new THREE.Group(), xc, 0, 0);
    root.add(car);
    box(car, TRAIN_CAR, hgt, wid - 0.04, 0xece6d6, 0, y0, 0, 0, { outline: 0.03, kind: 'glossy' });
    const roof = at(part(G.cyl(wid / 2 - 0.02, wid / 2 - 0.02, TRAIN_CAR, 14), 0xd8d2c2, { outline: 0.02 }), 0, y0 + hgt - 0.02, 0, 0, 0, Math.PI / 2);
    roof.scale.set(0.3, 1, 1); // (couché : on aplatit la hauteur)
    car.add(roof);
    for (const side of [1, -1]) {
      const sideSign = atlas.sign(TRAIN_CAR, hgt, (ctx, w, h) => paintCarSide(ctx, w, h, 5 + c * 3 + (side > 0 ? 0 : 1)), 46);
      car.add(at(sideSign, 0, y0 + hgt / 2, side * (wid / 2 + 0.005), side > 0 ? 0 : Math.PI));
    }
    // bogies et roues
    for (const bx of [-TRAIN_CAR * 0.32, TRAIN_CAR * 0.32]) {
      box(car, 2.2, 0.35, wid - 0.5, 0x2a2d32, bx, S.rail + 0.02, 0, 0, { outline: 0.01 });
      for (const wx of [-0.7, 0.7]) for (const wz of [-0.72, 0.72]) car.add(at(part(G.cyl(0.3, 0.3, 0.12, 10), 0x3a3d42, { outline: 0.008 }), bx + wx, S.rail + 0.25, wz, 0, Math.PI / 2));
    }
    if (c < TRAIN_CARS - 1) box(car, TRAIN_GAP + 0.1, hgt - 0.6, wid - 0.7, 0x2a2d32, -TRAIN_CAR / 2 - TRAIN_GAP / 2, y0 + 0.3, 0, 0, { outline: 0.01 });
  }
  // cabines aux deux bouts
  root.add(at(front, 0.005, y0 + hgt / 2, 0, Math.PI / 2));
  const back = front.clone();
  root.add(at(back, -TRAIN_LENGTH - 0.005, y0 + hgt / 2, 0, -Math.PI / 2));
  for (const z of [-0.75, 0.75]) {
    root.add(at(part(G.cyl(0.14, 0.14, 0.06, 10), 0xfff6d0, { kind: 'glow', outline: 0.006 }), 0.03, y0 + hgt * 0.2, z, 0, 0, Math.PI / 2));
  }
  atlas.finish();
  return root;
}

// --- Pièces du décor ----------------------------------------------------------------

// Plaque émaillée bleue (nom de la station)
function stationPlate(atlas, w = 3.4, h = 0.62) {
  return atlas.sign(w, h, (ctx, cw, ch) => {
    ctx.fillStyle = '#1f3f8a';
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#f4f1e6';
    ctx.lineWidth = ch * 0.07;
    ctx.strokeRect(ch * 0.08, ch * 0.08, cw - ch * 0.16, ch - ch * 0.16);
    paintText(ctx, 'ASSEMBLÉE NATIONALE', cw / 2, ch * 0.54, ch * 0.42, '#ffffff', { maxWidth: cw * 0.88, jitter: 0.3 });
  }, 110);
}

// Affiche dans son cadre : titre, slogan, petit dessin
const POSTERS = [
  { title: 'PROMESSES', sub: 'Garanties 0 an. Voir conditions en magasin.', bg: '#f2c94c', ink: '#2a1a14', art: 'stars' },
  { title: 'SONDAGES', sub: "Aujourd'hui 52 %. Demain, on verra.", bg: '#2a4fa8', ink: '#ffffff', art: 'bars' },
  { title: 'LANGUE DE BOIS', sub: '100 % française. Certifiée sans réponse.', bg: '#8a5a32', ink: '#fff2d0', art: 'log' },
  { title: 'MOTION DE CENSURE', sub: 'La série qui revient chaque saison.', bg: '#1d1f22', ink: '#f2c94c', art: 'tv' },
  { title: 'PROGRAMME 2.0', sub: 'Nouvelle version, même contenu.', bg: '#3f9a6a', ink: '#ffffff', art: 'arrow' },
  { title: 'DÉBAT TÉLÉ', sub: 'Ce soir, tout le monde parle en même temps.', bg: '#d23a3a', ink: '#ffffff', art: 'bubbles' },
  { title: 'COALITION', sub: 'Montez, il reste des places.', bg: '#7a4a8a', ink: '#ffffff', art: 'seats' },
  { title: 'RÉFORME', sub: 'Arrive bientôt. Vraiment.', bg: '#e08a2a', ink: '#2a1a14', art: 'clock' },
];
function poster(atlas, p, w = 3.0, h = 2.0) {
  return atlas.sign(w, h, (ctx, cw, ch) => {
    paintBackground(ctx, cw, ch, p.bg, { strokes: 30, amount: 0.06, seed: p.title.length });
    ctx.fillStyle = p.ink;
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = ch * 0.025;
    const cx = cw * 0.78;
    const cy = ch * 0.62;
    const r = ch * 0.2;
    if (p.art === 'stars') for (let k = 0; k < 5; k++) paintText(ctx, '★', cx + Math.cos(k * 1.26) * r, cy + Math.sin(k * 1.26) * r * 0.8, ch * 0.13, p.ink);
    if (p.art === 'bars') [0.4, 0.7, 0.5, 0.9].forEach((v, k) => ctx.fillRect(cx - r + k * r * 0.55, cy + r - v * r * 2, r * 0.4, v * r * 2));
    if (p.art === 'log') {
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.2, r * 0.45, -0.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx + r * 1.05, cy - r * 0.2, r * 0.2, r * 0.42, -0.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.art === 'tv') {
      ctx.strokeRect(cx - r, cy - r * 0.7, r * 2, r * 1.4);
      paintText(ctx, 'S12', cx, cy, ch * 0.12, p.ink);
    }
    if (p.art === 'arrow') {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0.3, Math.PI * 1.9);
      ctx.stroke();
      paintText(ctx, '↻', cx, cy, ch * 0.2, p.ink);
    }
    if (p.art === 'bubbles') for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.ellipse(cx - r + (k % 2) * r * 1.2, cy - r * 0.6 + Math.floor(k / 2) * r, r * 0.6, r * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.art === 'seats') for (let k = 0; k < 5; k++) ctx.fillRect(cx - r * 1.2 + k * r * 0.5, cy - r * 0.2 + (k % 2) * r * 0.3, r * 0.35, r * 0.35);
    if (p.art === 'clock') {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cy - r * 0.8);
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + r * 0.6, cy);
      ctx.stroke();
    }
    paintText(ctx, p.title, cw * 0.06 + cw * 0.38, ch * 0.24, ch * 0.17, p.ink, { maxWidth: cw * 0.86 });
    paintText(ctx, p.sub, cw * 0.38, ch * 0.62, ch * 0.075, p.ink, { font: FONTS.chalk, weight: '700', maxWidth: cw * 0.56 });
    paintText(ctx, 'Publicité', cw * 0.1, ch * 0.92, ch * 0.05, p.ink, { font: FONTS.serif, weight: '400', jitter: 0.2 });
  }, 80);
}
// Affiche + cadre métallique, posée contre un mur (face +z)
function framedPoster(g, atlas, p, x, y, z, ry = 0) {
  const f = at(new THREE.Group(), x, y, z, ry);
  g.add(f);
  box(f, 3.2, 2.2, 0.08, 0x2f343a, 0, -1.1, 0, 0, { outline: 0.01 });
  f.add(at(poster(atlas, p), 0, 0, 0.045));
}

// Rangée de sièges colorés (coques individuelles sur une poutre), face +z
function seats(g, x, z, ry, n, rnd) {
  const s = at(new THREE.Group(), x, 0, z, ry);
  g.add(s);
  const cols = [0xd23a3a, 0xf2a71a, 0xf2d33a, 0x3f9a4a, 0x2a6ac8];
  box(s, n * 0.55 + 0.1, 0.06, 0.12, 0x5a646c, 0, 0.36, -0.15, 0, { outline: 0.006 });
  for (const sx of [-1, 1]) box(s, 0.06, 0.4, 0.06, 0x5a646c, sx * (n * 0.55) / 2, 0, -0.15, 0, { outline: 0.006 });
  for (let k = 0; k < n; k++) {
    const c = cols[(k + rnd.int(0, 4)) % cols.length];
    const sx = -((n - 1) * 0.55) / 2 + k * 0.55;
    box(s, 0.46, 0.07, 0.42, c, sx, 0.42, 0, 0, { outline: 0.008, kind: 'glossy' });
    s.add(at(part(G.box(0.46, 0.46, 0.06), c, { outline: 0.008, kind: 'glossy' }), sx, 0.72, -0.2, 0, -0.18));
  }
}

// Panneau peint (enseigne) : fond, bord, texte (et sous-titre)
function signBoard(atlas, w, h, bg, text, color, { sub = null, subColor = color, ppm = 90, font = FONTS.paint } = {}) {
  return atlas.sign(w, h, (ctx, cw, ch) => {
    paintBackground(ctx, cw, ch, bg, { strokes: 24, amount: 0.04, seed: text.length * 3 });
    paintBorder(ctx, cw, ch, '#2a1a14', 0.05);
    paintText(ctx, text, cw / 2, ch * (sub ? 0.38 : 0.52), ch * (sub ? 0.36 : 0.56), color, { maxWidth: cw * 0.88, font });
    if (sub) paintText(ctx, sub, cw / 2, ch * 0.74, ch * 0.22, subColor, { font: FONTS.chalk, weight: '700', maxWidth: cw * 0.9 });
  }, ppm);
}

// Couloir de sortie (peint en perspective sur le mur, face +z) + enseigne au-dessus
function corridor(g, atlas, x, z, label, sub) {
  const c = at(new THREE.Group(), x, 0, z, Math.PI);
  g.add(c);
  const w = 3.0;
  const h = 2.5;
  const art = atlas.sign(w, h, (ctx, cw, ch) => {
    ctx.fillStyle = '#d8d2c4';
    ctx.fillRect(0, 0, cw, ch);
    // perspective : murs carrelés qui se rejoignent vers une lumière
    const vx = cw / 2;
    const vy = ch * 0.48;
    const grad = ctx.createRadialGradient(vx, vy, 2, vx, vy, cw * 0.5);
    grad.addColorStop(0, '#fffbe8');
    grad.addColorStop(0.3, '#e8e2d2');
    grad.addColorStop(1, '#9a948a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = 'rgba(90,84,74,0.5)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k <= 10; k++) {
      ctx.beginPath();
      ctx.moveTo((cw * k) / 10, 0);
      ctx.lineTo(vx + ((cw * k) / 10 - vx) * 0.25, vy + (0 - vy) * 0.25);
      ctx.moveTo((cw * k) / 10, ch);
      ctx.lineTo(vx + ((cw * k) / 10 - vx) * 0.25, vy + (ch - vy) * 0.25);
      ctx.stroke();
    }
    for (let k = 1; k < 6; k++) {
      const t = 1 - k * 0.14;
      ctx.strokeRect(vx - (cw / 2) * t, vy - vy * t, cw * t, (ch - vy) * t + vy * t);
    }
    ctx.fillStyle = '#fffbe8';
    ctx.fillRect(vx - cw * 0.12, vy - ch * 0.12, cw * 0.24, ch * 0.24);
    // deux silhouettes qui s'éloignent
    ctx.fillStyle = 'rgba(60,60,80,0.75)';
    for (const [sx, sc] of [[-0.06, 1], [0.05, 0.8]]) {
      ctx.beginPath();
      ctx.arc(vx + cw * sx, vy + ch * 0.02 * sc, ch * 0.025 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(vx + cw * sx - ch * 0.02 * sc, vy + ch * 0.045 * sc, ch * 0.04 * sc, ch * 0.08 * sc);
    }
  }, 70, { kind: 'flat' });
  c.add(at(art, 0, h / 2, 0.03));
  box(c, w + 0.4, 0.2, 0.2, 0xd8d2c4, 0, h, 0.05, 0, { outline: 0.01 });
  for (const sx of [-1, 1]) box(c, 0.2, h, 0.2, 0xd8d2c4, sx * (w / 2 + 0.1), 0, 0.05, 0, { outline: 0.01 });
  c.add(at(signBoard(atlas, 2.8, 0.6, '#1f3f8a', label, '#ffffff', { sub, subColor: '#ffe9a0' }), 0, h + 0.55, 0.06));
}

// L'accordéoniste (santon), face +z, avec son étui ouvert
function busker(g, atlas, x, z, ry) {
  const p = at(new THREE.Group(), x, 0, z, ry);
  g.add(p);
  for (const sx of [-0.11, 0.11]) cyl(p, 0.085, 0.62, 0x2f2f3a, sx, 0, 0, { outline: 0.01 }, 7);
  cyl(p, 0.27, 0.66, 0x7a2a3a, 0, 0.58, 0, { outline: 0.014 }, 9, 0.22);
  p.add(at(part(G.sphere(0.3, 11, 8), SKINS[2], { outline: 0.014 }), 0, 1.56, 0));
  p.add(at(part(G.sphere(0.075, 6, 4), shade(SKINS[2], -0.05), { outline: 0.006 }), 0, 1.53, 0.29));
  for (const sx of [-0.11, 0.11]) p.add(at(part(G.sphere(0.036, 5, 3), 0x1c1410, { outline: 0 }), sx, 1.61, 0.26));
  p.add(at(part(new THREE.CylinderGeometry(0.33, 0.33, 0.12, 12), 0x1a1a1a, { outline: 0.01 }), 0, 1.82, 0)); // béret
  p.add(at(part(G.sphere(0.04, 6, 4), 0x1a1a1a, { outline: 0 }), 0, 1.9, 0));
  p.add(at(part(G.box(0.12, 0.06, 0.03), 0x3a2a20, { outline: 0 }), 0, 1.4, 0.29)); // moustache
  // accordéon : deux boîtiers et le soufflet
  box(p, 0.16, 0.42, 0.3, 0x1d1f22, -0.32, 0.82, 0.28, 0, { outline: 0.008 });
  box(p, 0.16, 0.42, 0.3, 0xd23a3a, 0.32, 0.82, 0.28, 0, { outline: 0.008, kind: 'glossy' });
  for (let k = 0; k < 6; k++) box(p, 0.08, 0.4, 0.28, k % 2 ? 0xe6e0d0 : 0x2f2f3a, -0.2 + k * 0.08, 0.83, 0.28, 0, { outline: 0.003 });
  for (let k = 0; k < 5; k++) box(p, 0.02, 0.05, 0.25, 0xf4f1e6, 0.41, 0.88 + k * 0.06, 0.28, 0, { outline: 0 });
  for (const side of [-1, 1]) p.add(at(part(new THREE.CylinderGeometry(0.07, 0.075, 0.45, 6).translate(0, -0.225, 0), 0x7a2a3a, { outline: 0.01 }), side * 0.25, 1.18, 0, 0, -0.7, side * 0.3));
  // étui ouvert avec quelques pièces + écriteau
  const case_ = at(new THREE.Group(), 0.2, 0, 0.9, 0.3);
  p.add(case_);
  box(case_, 0.7, 0.1, 0.4, 0x2a1a14, 0, 0, 0, 0, { outline: 0.006 });
  box(case_, 0.62, 0.02, 0.32, 0x8a1a2a, 0, 0.08, 0, 0, { outline: 0 });
  for (let k = 0; k < 6; k++) case_.add(at(part(G.cyl(0.035, 0.035, 0.01, 8), 0xe0b040, { outline: 0 }), -0.22 + k * 0.09, 0.105, (k % 2) * 0.08 - 0.04));
  const card = at(new THREE.Group(), -0.5, 0, 0.75, -0.2);
  p.add(card);
  card.add(at(part(G.box(0.03, 0.5, 0.03), 0x6e4826, { outline: 0.004 }), 0, 0.25, -0.02));
  card.add(at(signBoard(atlas, 0.7, 0.42, '#d8b880', 'TUBES DE', '#2a1a14', { sub: 'campagne — 1 €', subColor: '#8a1a2a', ppm: 110, font: FONTS.chalk }), 0, 0.62, 0));
}

// Distributeur de friandises (face +z)
function vending(g, x, z, ry) {
  const v = at(new THREE.Group(), x, 0, z, ry);
  g.add(v);
  box(v, 1.1, 1.9, 0.8, 0xc8413b, 0, 0, 0, 0, { outline: 0.016, kind: 'glossy' });
  box(v, 0.7, 1.3, 0.02, 0x2a3440, -0.12, 0.45, 0.41, 0, { kind: 'glossy', outline: 0 });
  for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) box(v, 0.12, 0.16, 0.02, [0xf2c94c, 0x3f9a4a, 0x2a6ac8, 0xe08a2a][(r + k) % 4], -0.38 + k * 0.17, 0.58 + r * 0.3, 0.42, 0, { outline: 0 });
  box(v, 0.2, 0.5, 0.03, 0x1d1f22, 0.4, 0.95, 0.41, 0, { outline: 0.004 });
  box(v, 0.6, 0.15, 0.03, 0x1d1f22, -0.12, 0.18, 0.41, 0, { outline: 0.004 });
}

// Poubelle « transparente » (cerceau + sac)
function bin(g, x, z) {
  cyl(g, 0.24, 0.9, 0x5a646c, x, 0, z, { outline: 0.008 }, 6, 0.04);
  g.add(at(part(G.torus(0.24, 0.03, 4, 12), 0x3f9a4a, { outline: 0.004 }), x, 0.85, z + 0.05, 0, Math.PI / 2));
  cyl(g, 0.22, 0.6, 0xdfe6ea, x, 0.25, z + 0.05, { outline: 0.006, kind: 'glossy' }, 10, 0.24);
}

// --- L'arène ----------------------------------------------------------------------

export function buildMetro(group) {
  const rnd = seeded(1974);
  const atlas = createAtlas(2048);
  const near = new THREE.Group();
  const far = new THREE.Group();
  near.name = 'près';
  far.name = 'loin';
  group.add(near, far);

  // La voûte carrelée et ses deux bouts (avec la bouche des tunnels)
  const vaultTex = tileTexture().clone();
  vaultTex.needsUpdate = true;
  const vault = new THREE.Mesh(vaultGeometry(S.half * 2), papierMaterial(0xffffff, 'decor', { map: vaultTex, side: THREE.DoubleSide }));
  vault.receiveShadow = true;
  group.add(vault);
  const prof = vaultProfile();
  // on prolonge le bas jusqu'au fond de la voie, et on perce la bouche du tunnel (2 voies)
  const endPts = [[S.front, 0], ...prof.slice(1, -1), [S.back, 0], [S.back, S.pit], [S.front, S.pit]].reverse();
  const shape = new THREE.Shape(endPts.map(([z, y]) => new THREE.Vector2(z, y)));
  const hole = new THREE.Path();
  const hz0 = S.farEdge;
  const hz1 = S.edge;
  hole.moveTo(hz0, S.pit);
  hole.lineTo(hz1, S.pit);
  hole.lineTo(hz1, 2.4);
  hole.absellipse((hz0 + hz1) / 2, 2.4, (hz1 - hz0) / 2, 2.6, 0, Math.PI, false);
  hole.lineTo(hz0, S.pit);
  shape.holes.push(hole);
  const endGeo = new THREE.ShapeGeometry(shape, 12);
  endGeo.rotateY(-Math.PI / 2);
  const endTex = tileTexture().clone();
  endTex.needsUpdate = true;
  endTex.repeat.set(1 / 2.4, 1 / 2.4);
  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(endGeo, papierMaterial(0xffffff, 'decor', { map: endTex, side: THREE.DoubleSide }));
    wall.position.x = sx * S.half;
    group.add(wall);
    // l'intérieur du tunnel : sombre
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(24, 6.4, hz1 - hz0), new THREE.MeshBasicMaterial({ color: 0x0e0c0a, side: THREE.BackSide }));
    tunnel.position.set(sx * (S.half + 12), S.pit + 3.2, (hz0 + hz1) / 2);
    group.add(tunnel);
    // feux de signalisation à l'entrée du tunnel
    const sig = at(new THREE.Group(), sx * (S.half - 0.4), 0, hz1 + 0.5);
    far.add(sig);
    box(sig, 0.4, 1.0, 0.3, 0x1d1f22, 0, 1.8, 0, 0, { outline: 0.008 });
    cyl(sig, 0.04, 1.8, 0x1d1f22, 0, 0, 0, { outline: 0.004 }, 6);
    sig.add(at(part(G.sphere(0.1, 8, 6), sx < 0 ? 0x30d050 : 0xe03030, { kind: 'glow', outline: 0 }), 0, 2.45, 0.16));
    sig.add(at(part(G.sphere(0.1, 8, 6), 0x3a2a20, { outline: 0 }), 0, 2.1, 0.16));
  }

  // Sols : quai, quai d'en face, fond des voies (ballast, traverses, rails)
  texturedPlane(group, floorTexture(), S.half * 2, S.front - S.edge, 0, 0, (S.front + S.edge) / 2, 2.4);
  texturedPlane(group, floorTexture(), S.half * 2, S.farEdge - S.back, 0, 0, (S.farEdge + S.back) / 2, 2.4);
  texturedPlane(group, ballastTexture(), S.half * 2 + 48, S.edge - S.farEdge, 0, S.pit, (S.edge + S.farEdge) / 2, 1.2);
  for (const [z, face] of [[S.edge, -1], [S.farEdge, 1]]) {
    // face du quai (béton) + margelle claire + bande d'éveil + ligne blanche
    box(far, S.half * 2, -S.pit, 0.3, C.concrete, 0, S.pit, z + face * 0.15, 0, { outline: 0.012 });
    box(near, S.half * 2, 0.04, 0.36, 0xdcd6c8, 0, 0, z - face * 0.18, 0, { outline: 0.006 });
    box(near, S.half * 2, 0.03, 0.4, 0xc8c2b4, 0, 0, z - face * 0.56, 0, { outline: 0 });
    box(near, S.half * 2, 0.025, 0.1, 0xf8f6ee, 0, 0, z - face * 0.86, 0, { outline: 0 });
  }
  for (const tz of [S.trackNear, S.trackFar]) {
    for (let x = -S.half - 20; x <= S.half + 20; x += 0.7) box(far, 0.26, 0.14, 2.3, 0x6a6258, x, S.pit, tz, 0, { outline: 0.004 });
    for (const rz of [-0.72, 0.72]) box(far, S.half * 2 + 40, 0.15, 0.08, C.steel, 0, S.pit + 0.14, tz + rz, 0, { outline: 0.004, kind: 'glossy' });
    box(far, S.half * 2 + 40, 0.12, 0.3, 0x8a6a3a, 0, S.pit + 0.1, tz + 1.35, 0, { outline: 0.004 }); // rail de courant (capot)
  }
  // ligne jaune qui marque l'aire de combat sur le quai (côtés et devant)
  const L = H + 0.6;
  for (const [x, z, w, d] of [[-L, 0.2, 0.12, 20.8], [L, 0.2, 0.12, 20.8], [0, L, 2 * L, 0.12]]) {
    box(near, w, 0.02, d, 0xf2c94c, x, 0, z, 0, { outline: 0 });
  }

  // Murs : frise verte, bandeaux lumineux, plaques, affiches, sièges
  for (const [z, ry] of [[S.front - 0.05, Math.PI], [S.back + 0.05, 0]]) {
    const w = at(new THREE.Group(), 0, 0, z, ry);
    far.add(w);
    box(w, S.half * 2, 0.16, 0.06, C.green, 0, 2.42, 0, 0, { outline: 0, kind: 'glossy' });
    box(w, S.half * 2, 0.35, 0.06, 0x5a646c, 0, 0, 0, 0, { outline: 0 }); // plinthe
    // bandeau lumineux
    box(w, S.half * 2, 0.32, 0.55, C.green, 0, 2.95, 0.3, 0, { outline: 0.012 });
    box(w, S.half * 2, 0.04, 0.4, 0xfffbe8, 0, 2.93, 0.32, 0, { kind: 'glow', outline: 0 });
    for (let x = -S.half + 4; x < S.half; x += 8) box(w, 0.06, 0.6, 0.06, 0x5a646c, x, 3.27, 0.3, 0, { outline: 0 });
  }
  // quai d'en face (vu de la caméra télé) : plaques et affiches
  const backWall = at(new THREE.Group(), 0, 0, S.back + 0.08);
  far.add(backWall);
  for (const x of [-30, -15, 0, 15, 30]) backWall.add(at(stationPlate(atlas), x, 2.05, 0.04));
  [-22.5, -7.5, 7.5, 22.5].forEach((x, i) => framedPoster(backWall, atlas, POSTERS[i], x, 1.75, 0.02));
  for (const x of [-26, -11, 3.7, 18.5]) seats(backWall, x, 0.55, 0, 5, rnd);
  for (const x of [-34, 11]) bin(backWall, x, 0.4);
  // côté devant (caméra épaule) : couloirs, plaques, affiches, sièges, distributeur, plan
  const frontWall = at(new THREE.Group(), 0, 0, S.front - 0.08, Math.PI);
  far.add(frontWall);
  for (const x of [-30, 0, 30]) frontWall.add(at(stationPlate(atlas), x, 2.05, 0.04));
  [-22.5, 22.5, -37, 37].forEach((x, i) => framedPoster(frontWall, atlas, POSTERS[4 + i], x, 1.75, 0.02));
  for (const x of [-15, 15]) seats(frontWall, x, 0.55, 0, 5, rnd);
  corridor(far, atlas, 9.5, S.front - 0.1, 'SORTIE', 'Palais Bourbon');
  corridor(far, atlas, -9.5, S.front - 0.1, 'SORTIE', 'Boulevard Saint-Germain');
  vending(frontWall, 4.6, 0.45, 0);
  bin(frontWall, -4.6, 0.35);
  bin(frontWall, 27, 0.35);
  // plan du métro (lignes colorées inventées)
  const plan = atlas.sign(2.4, 1.7, (ctx, w, h) => {
    ctx.fillStyle = '#f4f1e6';
    ctx.fillRect(0, 0, w, h);
    const r2 = seeded(8);
    const cols = ['#f2c94c', '#2a6ac8', '#0a7a4e', '#d23a3a', '#7a4a8a', '#e08a2a', '#6ac0e0'];
    cols.forEach((c, k) => {
      ctx.strokeStyle = c;
      ctx.lineWidth = h * 0.025;
      ctx.beginPath();
      let x = 0;
      let y = r2.range(0.1, 0.9) * h;
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += w / 5;
        y = Math.max(h * 0.05, Math.min(h * 0.95, y + r2.range(-0.25, 0.25) * h));
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      void k;
    });
    ctx.strokeStyle = '#3a8ac8';
    ctx.lineWidth = h * 0.05;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.55);
    ctx.bezierCurveTo(w * 0.3, h * 0.4, w * 0.6, h * 0.75, w, h * 0.5);
    ctx.stroke();
    ctx.fillStyle = '#d23a3a';
    ctx.beginPath();
    ctx.arc(w * 0.48, h * 0.5, h * 0.04, 0, Math.PI * 2);
    ctx.fill();
    paintText(ctx, 'Vous êtes ici', w * 0.48, h * 0.42, h * 0.06, '#2a1a14', { font: FONTS.chalk });
    paintBorder(ctx, w, h, '#2a2d32', 0.03);
  }, 90);
  const planG = at(new THREE.Group(), -19.5, 0, 0);
  frontWall.add(planG);
  box(planG, 2.6, 1.9, 0.08, 0x2f343a, 0, 0.9, 0, 0, { outline: 0.01 });
  planG.add(at(plan, 0, 1.85, 0.045));
  // écrans « prochain train », suspendus aux deux coins du fond
  for (const sx of [-1, 1]) {
    const scr = at(new THREE.Group(), sx * 12.6, 0, S.edge + 1.6, sx * -0.35);
    far.add(scr);
    for (const px of [-0.5, 0.5]) box(scr, 0.04, 1.6, 0.04, 0x2a2d32, px, 3.6, 0, 0, { outline: 0.004 });
    box(scr, 1.9, 0.75, 0.2, 0x1d1f22, 0, 3.0, 0, 0, { outline: 0.01 });
    const panel = atlas.sign(1.75, 0.62, (ctx, w, h) => {
      ctx.fillStyle = '#10161e';
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffd23a';
      ctx.font = `700 ${h * 0.2}px ${FONTS.paint}`;
      ctx.fillText('Prochain train', w * 0.05, h * 0.3);
      ctx.fillText('2 min   6 min', w * 0.05, h * 0.56);
      ctx.fillStyle = '#ff9a3a';
      ctx.font = `700 ${h * 0.13}px ${FONTS.paint}`;
      ctx.fillText('Prochaine réforme : retardée', w * 0.05, h * 0.84);
    }, 120, { kind: 'flat' });
    scr.add(at(panel, 0, 3.375, 0.105));
  }
  // l'accordéoniste
  busker(far, atlas, -12.7, 12.7, Math.PI * 0.78);
  // panneau au bord du quai
  const warn = at(new THREE.Group(), 12.6, 0, S.edge + 0.9, -0.3);
  far.add(warn);
  warn.add(at(part(G.box(0.05, 1.3, 0.05), 0x5a646c, { outline: 0.004 }), 0, 0.65, -0.03));
  warn.add(at(signBoard(atlas, 1.3, 0.55, '#f2c94c', 'ATTENTION', '#2a1a14', { sub: 'Train sans arrêt', subColor: '#8a1a2a' }), 0, 1.15, 0));

  bake(near, { wobble: 0.015, receiveShadow: true });
  bake(far, { wobble: 0.03, wobbleFreq: 0.6 });
  atlas.finish();

  // --- La rame du décor (voie d'en face) ---
  const decoTrain = buildTrain();
  bake(decoTrain, { wobble: 0.01, wobbleFreq: 2 });
  decoTrain.rotation.y = Math.PI; // va vers -x
  decoTrain.position.set(200, 0, S.trackFar);
  group.add(decoTrain);

  // --- Les voyageurs ---
  const people = [];
  const middle = { x: 0, z: 0 };
  for (const [d, skip] of [[13.6, 0.3], [14.8, 0.45]]) {
    for (const sx of [-1, 1]) people.push(...rowOfPeople({ x: sx * d, z: -9.2 }, { x: sx * d, z: 10.5 }, 0.9, 0, middle, { rnd, skip, jitter: 0.4 }));
    people.push(...rowOfPeople({ x: -10.5, z: d }, { x: 10.5, z: d }, 0.9, 0, middle, { rnd, skip, jitter: 0.4 }));
  }
  // quai d'en face : ceux qui attendent, et ceux qui sont assis
  people.push(...rowOfPeople({ x: -24, z: -20.3 }, { x: 24, z: -20.3 }, 1.0, 0, { x: 0, z: 0 }, { rnd, skip: 0.62, jitter: 0.5 }));
  for (const sx of [-26, -11, 3.7, 18.5]) for (let k = 0; k < 5; k++) if (rnd() < 0.55) people.push({ x: sx - 1.1 + k * 0.55, y: 0.49, z: S.back + 0.6, ry: 0, sit: true, type: rnd() < 0.3 ? 'sleepy' : 'calm' });
  // et sur les sièges du côté devant
  for (const sx of [-15, 15]) for (const k of [0, 2, 3]) people.push({ x: -(sx - 1.1 + k * 0.55), y: 0.49, z: S.front - 0.6, ry: Math.PI, sit: true, type: k === 2 ? 'sleepy' : 'calm' });
  // voyageurs devant (entre la foule et les couloirs) et plus loin sur le quai
  for (let i = 0; i < 34; i++) {
    const x = rnd.range(-16, 16);
    const z = rnd.range(16.5, 22.5);
    if (Math.abs(Math.abs(x) - 9.5) < 2 && z > 21) continue; // devant les couloirs
    people.push({ x, y: 0, z, ry: rnd() * 6.28, type: rnd() < 0.8 ? 'calm' : 'fan' });
  }
  for (let i = 0; i < 26; i++) {
    const x = rnd.range(17, 38) * (rnd() < 0.5 ? -1 : 1);
    const z = rnd.range(-9.5, 22);
    people.push({ x, y: 0, z, ry: rnd() * 6.28, type: 'calm' });
  }
  const crowd = createCrowd(people, { seed: 31, clothes: [0x2f2f3a, 0x3b5fa8, 0x8a6a4a, 0xc8413b, 0x3f7d4a, 0xe6e0d0, 0x5a6a7a, 0xe0a93a, 0x15161a] });
  crowd.group.name = 'foule';
  group.add(crowd.group);

  // --- Animation ---
  let trainClock = 14; // la rame du décor passe toutes les 24 s (la 1re fois après 10 s)
  const stop = -TRAIN_LENGTH / 2; // avant de la rame quand elle est à quai (rame centrée)
  const gone = -S.half - 2 - TRAIN_LENGTH; // toute la rame est dans le tunnel
  function update(dt, time, focus = { x: 0, z: 0 }, excitement = 0) {
    crowd.update(dt, time, focus, excitement);
    trainClock += dt;
    const t = trainClock % 24;
    // elle sort du tunnel en ralentissant, s'arrête 4 s, puis repart vers l'autre tunnel.
    // (elle va vers -x : son avant est en x, le reste de la rame derrière, vers +x)
    let x = 200;
    if (t < 3.5) x = S.half + 2 + (stop - S.half - 2) * (1 - (1 - t / 3.5) ** 2);
    else if (t < 8) x = stop;
    else if (t < 11.5) x = stop + (gone - stop) * ((t - 8) / 3.5) ** 2;
    decoTrain.position.x = x;
    decoTrain.visible = t < 11.5;
  }
  update(0, 0);

  return {
    background: 0x15130f,
    fog: [34, 95],
    hemi: [0xfff6e2, 0x6a5a48, 1.15],
    sun: [0xfff8ec, 2.0],
    sunPosition: [3, 20, 5],
    update,
  };
}
