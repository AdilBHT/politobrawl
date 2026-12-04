// Le Salon de l'Agriculture, style carnaval : un grand hall d'exposition, en papier mâché et
// carton peint. On se bat dans le ring de présentation des animaux (sciure et paille), entre
// des barrières blanches. Autour : les vaches dans leurs stalles (avec leurs rosettes), la
// vache mascotte sur son estrade, les moutons, les cochons, les poules, le tracteur sur son
// plateau tournant, les stands des régions, le jury, la crêperie, le public.
// Les animaux tournent la tête pour suivre le combat.
//
// Repère : la caméra télé regarde vers -z (le « fond » = les vaches et la mascotte).
// Le danger de l'arène (le taureau échappé) est dessiné par propsView.js avec buildBull().

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '../../game/arena.js';
import { papierMaterial } from '../papier.js';
import {
  seeded, shade, at, part, G, box, cyl, bake, createAtlas, paintText, paintBackground, paintBorder, FONTS, instanced,
} from './kit.js';
import { createCrowd, rowOfPeople } from './crowd.js';

const H = ARENA_HALF_SIZE;
const HALL = { x: 34, back: -34, front: 30, h: 18 };

const C = {
  white: 0xf2efe6,
  wood: 0x9a6a3c,
  woodDark: 0x6e4826,
  straw: 0xe2c270,
  strawDark: 0xc8a050,
  steel: 0x7891a8,
  tube: 0xa8b2b8,
  green: 0x3f8a3a,
  greenDark: 0x2f6a2c,
  red: 0xd23a3a,
  gold: 0xe0b040,
  ink: 0x2a1a14,
};

// --- Textures ----------------------------------------------------------------------

function canvasTex(size, draw, repeat = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat !== 1) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  return tex;
}
const texCache = {};

// Sol du ring : sciure et brins de paille, traces de râteau, ligne blanche peinte
function strawTexture() {
  return (texCache.straw ??= canvasTex(2048, (ctx, s) => {
    const rnd = seeded(31);
    ctx.fillStyle = '#c2a874';
    ctx.fillRect(0, 0, s, s);
    // taches de sciure plus claire / plus foncée
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(236, 218, 170, 0.16)' : 'rgba(140, 110, 60, 0.1)';
      ctx.beginPath();
      ctx.ellipse(rnd() * s, rnd() * s, rnd.range(30, 120), rnd.range(20, 70), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // traces de râteau en cercles
    ctx.strokeStyle = 'rgba(110, 80, 40, 0.06)';
    ctx.lineWidth = 8;
    for (let r = 90; r < s * 0.72; r += 52) {
      ctx.beginPath();
      ctx.arc(s / 2, s / 2, r + rnd.range(-4, 4), 0, Math.PI * 2);
      ctx.stroke();
    }
    // brins de paille
    const strawCols = ['#dcc890', '#d2ba7c', '#e8daa8', '#a88a56', '#cbb27a'];
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < 6500; i++) {
      const x = rnd() * s;
      const y = rnd() * s;
      const a = rnd() * Math.PI;
      const l = rnd.range(4, 15);
      ctx.strokeStyle = strawCols[i % strawCols.length];
      ctx.lineWidth = rnd.range(1.2, 2.6);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // ligne peinte à 15 cm du bord + rosette au centre (le ring des concours)
    ctx.strokeStyle = 'rgba(248, 244, 232, 0.92)';
    for (let pass = 0; pass < 2; pass++) {
      ctx.lineWidth = s * 0.008 + pass * 3;
      ctx.globalAlpha = pass ? 0.35 : 0.9;
      const m = s * 0.0125;
      ctx.beginPath();
      ctx.moveTo(m, m);
      for (const [x, y] of [[s - m, m], [s - m, s - m], [m, s - m], [m, m]]) ctx.lineTo(x + rnd.range(-2, 2), y + rnd.range(-2, 2));
      ctx.stroke();
    }
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = '#7a5a2a';
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(s / 2 + Math.cos(a) * s * 0.075, s / 2 + Math.sin(a) * s * 0.075, s * 0.05, s * 0.022, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }));
}

// Sol du hall : grandes dalles de béton
function concreteTexture() {
  return (texCache.concrete ??= canvasTex(512, (ctx, s) => {
    const rnd = seeded(41);
    ctx.fillStyle = '#9d978b';
    ctx.fillRect(0, 0, s, s);
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        const c = new THREE.Color(0xaaa498).offsetHSL(0, 0, rnd.range(-0.04, 0.04));
        ctx.fillStyle = `#${c.getHexString()}`;
        ctx.fillRect(i * (s / 2) + 3, j * (s / 2) + 3, s / 2 - 6, s / 2 - 6);
      }
    }
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '60,50,40'}, 0.06)`;
      ctx.beginPath();
      ctx.ellipse(rnd() * s, rnd() * s, rnd.range(8, 40), rnd.range(5, 25), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 40));
}

// Moquette verte (les allées du salon)
function carpetTexture() {
  return (texCache.carpet ??= canvasTex(256, (ctx, s) => {
    const rnd = seeded(51);
    ctx.fillStyle = '#4f8a3e';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(120, 180, 90, 0.35)' : 'rgba(30, 70, 30, 0.3)';
      ctx.fillRect(rnd() * s, rnd() * s, 2, 2);
    }
  }, 12));
}

// Bardage métallique ondulé des murs du hall
function wallTexture() {
  return (texCache.wall ??= canvasTex(256, (ctx, s) => {
    for (let x = 0; x < s; x += 16) {
      const g = ctx.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, '#b9c3c8');
      g.addColorStop(0.5, '#d8dfe2');
      g.addColorStop(1, '#a9b3b8');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 16, s);
    }
  }, 1));
}

// --- Les animaux ---------------------------------------------------------------------
// Chaque animal = un corps immobile (fusionné avec le décor) + une tête qui bouge
// (répétée avec `instanced`, pour que toutes les têtes ne fassent que quelques objets).

const COWS = {
  holstein: { base: 0xf4f1ea, spot: 0x2a2421, muzzle: 0xf2b8ae, horn: 0xefe6cf, spots: 7 },
  normande: { base: 0xf1e9dc, spot: 0x7a4a2a, muzzle: 0xeec0b0, horn: 0xefe6cf, spots: 5, glasses: true },
  charolaise: { base: 0xeee0c4, spot: null, muzzle: 0xeec4ae, horn: 0xf3ecd8, spots: 0 },
  bull: { base: 0x3b2b25, spot: null, muzzle: 0x8a5a4a, horn: 0xf3ead2, spots: 0, bull: true },
};
const COW_NECK = new THREE.Vector3(0, 1.38, 1.05); // pivot de la tête dans le repère de la vache

// Taches peintes sur un corps en forme d'œuf (centre, demi-axes a, b, c)
function spots(g, rnd, n, color, center, a, b, c, size) {
  for (let i = 0; i < n; i++) {
    const th = rnd.range(0.35, 1.75);
    const ph = rnd() * Math.PI * 2;
    const nx = Math.sin(th) * Math.cos(ph);
    const ny = Math.cos(th);
    const nz = Math.sin(th) * Math.sin(ph);
    const p = new THREE.Vector3(center.x + a * nx * 0.985, center.y + b * ny * 0.985, center.z + c * nz * 0.985);
    const normal = new THREE.Vector3(nx / a, ny / b, nz / c).normalize();
    const r = rnd.range(size * 0.7, size * 1.25);
    const m = part(G.sphere(1, 10, 6), color, { outline: 0 });
    m.position.copy(p);
    m.scale.set(r, r * rnd.range(0.65, 1), 0.05);
    m.lookAt(p.clone().add(normal));
    g.add(m);
  }
}

function cowBody(kind, rnd) {
  const K = COWS[kind];
  const g = new THREE.Group();
  const big = K.bull ? 1.12 : 1;
  const trunk = at(part(G.sphere(0.5, 16, 10), K.base, { outline: 0.03 }), 0, 1.05, 0);
  trunk.scale.set(1.0 * big, 1.0 * big, 2.15);
  g.add(trunk);
  if (K.bull) g.add(at(part(G.sphere(0.45, 12, 8), K.base, { outline: 0.03 }), 0, 1.35, 0.55)); // bosse
  g.add(at(part(G.cyl(0.26, 0.34, 0.55, 10), K.base, { outline: 0.025 }), 0, 1.24, 0.93, 0, 0.75)); // cou
  for (const sx of [-0.27, 0.27]) {
    for (const sz of [-0.68, 0.68]) {
      g.add(at(part(G.cyl(0.1, 0.12, 0.62, 8), K.base, { outline: 0.02 }), sx, 0.38, sz));
      g.add(at(part(G.cyl(0.125, 0.125, 0.1, 8), 0x2a2420, { outline: 0.015 }), sx, 0.05, sz));
    }
  }
  if (!K.bull) g.add(at(part(G.sphere(0.17, 10, 6), 0xf0b4aa, { outline: 0.015 }), 0, 0.58, -0.45)); // pis
  g.add(at(part(G.cyl(0.03, 0.03, 0.75, 5), K.base, { outline: 0.01 }), 0, 1.0, -1.1, 0, -0.15)); // queue
  g.add(at(part(G.sphere(0.08, 6, 4), K.spot ?? shade(K.base, -0.25), { outline: 0.01 }), 0, 0.64, -1.16));
  if (!K.bull) {
    g.add(at(part(G.torus(0.27, 0.035, 5, 14), 0x8a3a2a, { outline: 0.008 }), 0, 1.13, 1.0, 0, 1.3)); // collier
    g.add(at(part(G.cyl(0.05, 0.08, 0.13, 8), C.gold, { outline: 0.01, kind: 'glossy' }), 0, 0.84, 1.17)); // cloche
  }
  if (K.spot) spots(g, rnd, K.spots, K.spot, new THREE.Vector3(0, 1.05, 0), 0.5, 0.5, 1.075, 0.3);
  return g;
}

function cowHead(kind) {
  const K = COWS[kind];
  const g = new THREE.Group();
  const skull = at(part(G.sphere(0.34, 14, 10), K.base, { outline: 0.025 }), 0, 0.04, 0.2);
  skull.scale.set(1, 0.95, 1.12);
  g.add(skull);
  const muzzle = at(part(G.sphere(0.26, 14, 8), K.muzzle, { outline: 0.02 }), 0, -0.12, 0.5);
  muzzle.scale.set(1.12, 0.78, 0.82);
  g.add(muzzle);
  for (const s of [-1, 1]) {
    g.add(at(part(G.sphere(0.045, 6, 4), 0x3a2420, { outline: 0 }), s * 0.09, -0.07, 0.7));
    g.add(at(part(G.sphere(0.085, 10, 6), 0xfbf8f0, { outline: 0.012 }), s * 0.18, 0.15, 0.42));
    g.add(at(part(G.sphere(0.048, 8, 5), 0x1c1410, { outline: 0 }), s * 0.19, 0.16, 0.495));
    const ear = at(part(G.sphere(0.13, 8, 5), K.base, { outline: 0.015 }), s * 0.4, 0.13, 0.12, 0, 0, -s * 0.35);
    ear.scale.set(1.5, 0.45, 0.85);
    g.add(ear);
    const horn = K.bull ? G.cone(0.085, 0.42, 8) : G.cone(0.055, 0.24, 8);
    g.add(at(part(horn, K.horn, { outline: 0.012 }), s * (K.bull ? 0.3 : 0.24), K.bull ? 0.36 : 0.34, 0.1, 0, 0, -s * (K.bull ? 1.0 : 0.7)));
    if (K.glasses) {
      const patch = at(part(G.sphere(0.13, 10, 6), K.spot, { outline: 0 }), s * 0.18, 0.15, 0.37);
      patch.scale.set(1, 1, 0.45);
      g.add(patch);
    }
    if (K.bull) g.add(at(part(G.box(0.2, 0.05, 0.06), 0x1c1410, { outline: 0 }), s * 0.17, 0.27, 0.46, 0, 0, s * 0.35)); // sourcils
  }
  if (kind === 'holstein') {
    const patch = at(part(G.sphere(0.17, 10, 6), K.spot, { outline: 0 }), 0.17, 0.17, 0.33);
    patch.scale.set(1, 1.1, 0.5);
    g.add(patch);
  }
  const tuft = at(part(G.sphere(0.11, 8, 5), shade(K.base, -0.06), { outline: 0.012 }), 0, 0.34, 0.24);
  tuft.scale.set(1.3, 0.6, 1);
  g.add(tuft);
  if (K.bull) g.add(at(part(G.torus(0.07, 0.016, 5, 12), C.gold, { outline: 0, kind: 'glossy' }), 0, -0.21, 0.69, Math.PI / 2)); // anneau
  return g;
}

// Le taureau échappé (danger de l'arène), en pose de charge : tête baissée
export function buildBull() {
  const root = new THREE.Group();
  const body = cowBody('bull', seeded(7));
  const head = cowHead('bull');
  at(head, COW_NECK.x, COW_NECK.y - 0.08, COW_NECK.z, 0, 0.45);
  head.scale.setScalar(1.15);
  body.add(head);
  root.add(body);
  bake(root, { wobble: 0.01, castShadow: true });
  return root;
}

const SHEEP_NECK = new THREE.Vector3(0, 0.88, 0.5);
function sheepBody(rnd) {
  const g = new THREE.Group();
  for (let i = 0; i < 11; i++) {
    const th = rnd.range(0.2, 2.2);
    const ph = rnd() * Math.PI * 2;
    const r = rnd.range(0.25, 0.3);
    g.add(at(part(G.sphere(r, 9, 6), rnd() < 0.5 ? 0xf4efe2 : 0xe8e0ce, { outline: 0.018 }), Math.sin(th) * Math.cos(ph) * 0.27, 0.72 + Math.cos(th) * 0.2, Math.sin(th) * Math.sin(ph) * 0.4));
  }
  for (const sx of [-0.17, 0.17]) for (const sz of [-0.3, 0.3]) g.add(at(part(G.cyl(0.05, 0.05, 0.5, 6), 0x2b2522, { outline: 0.01 }), sx, 0.25, sz));
  return g;
}
function sheepHead() {
  const g = new THREE.Group();
  const face = at(part(G.sphere(0.17, 10, 7), 0x2e2724, { outline: 0.016 }), 0, -0.02, 0.14);
  face.scale.set(0.85, 0.95, 1.25);
  g.add(face);
  for (const s of [-1, 1]) {
    const ear = at(part(G.sphere(0.07, 6, 4), 0x2e2724, { outline: 0.01 }), s * 0.17, 0.04, 0.06, 0, 0, -s * 0.4);
    ear.scale.set(1.8, 0.5, 0.8);
    g.add(ear);
    g.add(at(part(G.sphere(0.04, 6, 4), 0xfbf8f0, { outline: 0 }), s * 0.08, 0.05, 0.27));
    g.add(at(part(G.sphere(0.022, 5, 3), 0x1c1410, { outline: 0 }), s * 0.085, 0.055, 0.305));
  }
  for (const [x, y, z] of [[0, 0.14, 0.08], [-0.07, 0.12, 0.03], [0.07, 0.12, 0.03]]) g.add(at(part(G.sphere(0.09, 7, 5), 0xf4efe2, { outline: 0.012 }), x, y, z));
  return g;
}

const PIG_NECK = new THREE.Vector3(0, 0.66, 0.68);
function pigBody() {
  const g = new THREE.Group();
  const trunk = at(part(G.sphere(0.45, 14, 9), 0xf2a8a0, { outline: 0.022 }), 0, 0.58, 0);
  trunk.scale.set(1, 0.9, 1.65);
  g.add(trunk);
  for (const sx of [-0.2, 0.2]) for (const sz of [-0.42, 0.42]) g.add(at(part(G.cyl(0.075, 0.075, 0.32, 6), 0xe8968e, { outline: 0.012 }), sx, 0.16, sz));
  g.add(at(part(G.torus(0.06, 0.016, 5, 10, Math.PI * 1.6), 0xe8968e, { outline: 0.006 }), 0, 0.7, -0.75, Math.PI / 2));
  return g;
}
function pigHead() {
  const g = new THREE.Group();
  g.add(at(part(G.sphere(0.27, 12, 8), 0xf2a8a0, { outline: 0.02 }), 0, 0, 0.12));
  g.add(at(part(G.cyl(0.12, 0.12, 0.12, 12), 0xe8888a, { outline: 0.012 }), 0, -0.04, 0.38, 0, Math.PI / 2));
  for (const s of [-1, 1]) {
    g.add(at(part(G.sphere(0.03, 5, 3), 0x5a2a2a, { outline: 0 }), s * 0.045, -0.04, 0.445));
    g.add(at(part(G.sphere(0.035, 6, 4), 0x1c1410, { outline: 0 }), s * 0.11, 0.08, 0.33));
    g.add(at(part(G.cone(0.1, 0.2, 5), 0xf09a94, { outline: 0.01 }), s * 0.16, 0.24, 0.06, 0, 0.6, -s * 0.3));
  }
  return g;
}

function hen(color) {
  const g = new THREE.Group();
  const body = at(part(G.sphere(0.15, 10, 7), color, { outline: 0.012 }), 0, 0.24, 0);
  body.scale.set(1, 0.95, 1.3);
  g.add(body);
  g.add(at(part(G.cone(0.09, 0.2, 6), shade(color, -0.1), { outline: 0.01 }), 0, 0.36, -0.18, 0, -0.7));
  g.add(at(part(G.sphere(0.075, 8, 6), color, { outline: 0.01 }), 0, 0.42, 0.14));
  for (let k = 0; k < 3; k++) g.add(at(part(G.sphere(0.03, 5, 3), 0xd8302a, { outline: 0 }), 0, 0.5, 0.1 + k * 0.035));
  g.add(at(part(G.cone(0.025, 0.07, 5), 0xe8b030, { outline: 0 }), 0, 0.41, 0.225, 0, Math.PI / 2));
  g.add(at(part(G.sphere(0.025, 5, 3), 0xd8302a, { outline: 0 }), 0, 0.37, 0.2));
  for (const s of [-1, 1]) {
    g.add(at(part(G.cyl(0.012, 0.012, 0.14, 4), 0xe8b030, { outline: 0 }), s * 0.05, 0.07, 0));
    g.add(at(part(G.sphere(0.016, 4, 3), 0x1c1410, { outline: 0 }), s * 0.05, 0.44, 0.185));
  }
  return g;
}

// --- Morceaux de décor --------------------------------------------------------------

// Botte de paille (face +z, posée au sol)
function bale(g, x, y, z, ry, rnd) {
  const b = at(new THREE.Group(), x, y, z, ry);
  box(b, 1.1, 0.5, 0.55, shade(C.straw, rnd.range(-0.05, 0.05)), 0, 0, 0, 0, { kind: 'cardboard', outline: 0.015 });
  for (const sx of [-0.3, 0.3]) box(b, 0.03, 0.52, 0.57, 0x8a5a2a, sx, -0.01, 0, 0, { outline: 0 });
  g.add(b);
  return b;
}

// Barrière en tubes (enclos, stalles), longueur L, face +z
function tubeFence(g, x, z, ry, L, h = 1.15) {
  const f = at(new THREE.Group(), x, 0, z, ry);
  for (const y of [h, h * 0.55]) f.add(at(part(G.cyl(0.035, 0.035, L, 6), C.tube, { outline: 0.01 }), 0, y, 0, 0, 0, Math.PI / 2));
  const n = Math.max(1, Math.round(L / 2));
  for (let i = 0; i <= n; i++) f.add(at(part(G.cyl(0.04, 0.04, h + 0.05, 6), C.tube, { outline: 0.01 }), -L / 2 + (L * i) / n, (h + 0.05) / 2, 0));
  g.add(f);
  return f;
}

// Petite barrière de bois (enclos des moutons, cochons, poules), longueur L
function woodFence(g, x, z, ry, L, h = 0.9) {
  const f = at(new THREE.Group(), x, 0, z, ry);
  for (const y of [h - 0.08, h * 0.45]) box(f, L, 0.12, 0.05, C.wood, 0, y, 0, 0, { outline: 0.01 });
  const n = Math.max(1, Math.round(L / 1.2));
  for (let i = 0; i <= n; i++) box(f, 0.1, h + 0.08, 0.1, C.woodDark, -L / 2 + (L * i) / n, 0, 0, 0, { outline: 0.01 });
  g.add(f);
  return f;
}

// Rosette de concours (face +z)
function rosette(g, x, y, z, ry, color, s = 1) {
  const r = at(new THREE.Group(), x, y, z, ry);
  r.scale.setScalar(s);
  r.add(at(part(G.cyl(0.2, 0.2, 0.03, 14), color, { outline: 0.01 }), 0, 0, 0, 0, Math.PI / 2));
  r.add(at(part(G.cyl(0.11, 0.11, 0.04, 12), 0xf6e7b0, { outline: 0.008 }), 0, 0, 0.01, 0, Math.PI / 2));
  for (const s2 of [-1, 1]) r.add(at(part(G.box(0.09, 0.32, 0.015), color, { outline: 0.008, kind: 'drape' }), s2 * 0.07, -0.28, -0.01, 0, 0, s2 * 0.15));
  g.add(r);
  return r;
}

// Ardoise (texte à la craie)
function slate(atlas, lines, seed, w = 1.0, h = 0.68) {
  return atlas.sign(w, h, (ctx, cw, ch) => {
    paintBackground(ctx, cw, ch, '#2b2f2c', { strokes: 14, amount: 0.03, seed });
    paintBorder(ctx, cw, ch, '#8a5a32', 0.07);
    lines.forEach((l, i) => paintText(ctx, l, cw / 2, ch * (lines.length === 1 ? 0.5 : (i + 0.75) / (lines.length + 0.5)), ch * (i ? 0.2 : 0.25), i ? '#ffe9a0' : '#f4f1e6', { font: FONTS.chalk, weight: '700', maxWidth: cw * 0.86, seed: seed + i }));
  }, 110);
}
function slateOnPost(g, atlas, lines, seed, x, z, ry) {
  const p = at(new THREE.Group(), x, 0, z, ry);
  box(p, 0.06, 1.2, 0.06, C.woodDark, 0, 0, -0.04, 0, { outline: 0.01 });
  box(p, 1.08, 0.76, 0.04, 0x8a5a32, 0, 1.0, -0.02, 0, { outline: 0.012 });
  p.add(at(slate(atlas, lines, seed), 0, 1.38, 0.005));
  g.add(p);
}

// Panneau peint (enseigne) : fond, bord, texte (et sous-titre)
function signBoard(atlas, w, h, bg, text, color, { sub = null, subColor = color, ppm = 70, font = FONTS.paint, outline = null } = {}) {
  return atlas.sign(w, h, (ctx, cw, ch) => {
    paintBackground(ctx, cw, ch, bg, { strokes: 30, amount: 0.05, seed: text.length * 3 });
    paintBorder(ctx, cw, ch, '#2a1a14', 0.05);
    paintText(ctx, text, cw / 2, ch * (sub ? 0.4 : 0.52), ch * (sub ? 0.42 : 0.6), color, { maxWidth: cw * 0.9, font, outline, outlineWidth: ch * 0.05 });
    if (sub) paintText(ctx, sub, cw / 2, ch * 0.78, ch * 0.2, subColor, { font: FONTS.chalk, weight: '700', maxWidth: cw * 0.9 });
  }, ppm);
}

// Stand d'une région : panneau du fond, enseigne, comptoir, produits (face +z)
function regionStand(g, atlas, rnd, x, z, ry, { name, color, products, sub }) {
  const s = at(new THREE.Group(), x, 0, z, ry);
  g.add(s);
  box(s, 4.4, 2.8, 0.12, shade(color, 0.25), 0, 0, -1.2, 0, { outline: 0.02, kind: 'cardboard' });
  for (const px of [-2.15, 2.15]) box(s, 0.12, 3.4, 0.12, C.woodDark, px, 0, -1.15, 0, { outline: 0.012 });
  box(s, 4.6, 0.75, 0.16, color, 0, 2.7, -1.05, 0, { outline: 0.02 });
  s.add(at(signBoard(atlas, 4.4, 0.62, `#${new THREE.Color(color).getHexString()}`, name, '#fff6dc', { sub }), 0, 3.07, -0.96));
  // comptoir
  box(s, 3.8, 0.95, 0.8, 0xe8dcc4, 0, 0, 0.2, 0, { outline: 0.018, kind: 'cardboard' });
  box(s, 3.9, 0.06, 0.9, C.wood, 0, 0.95, 0.2, 0, { outline: 0.012 });
  box(s, 3.82, 0.3, 0.02, color, 0, 0.55, 0.61, 0, { outline: 0, kind: 'drape' });
  const top = 1.01;
  if (products === 'fromage') {
    for (let i = 0; i < 6; i++) {
      const r = rnd.range(0.2, 0.3);
      const col = rnd.pick([0xf2d27a, 0xf5e6b8, 0xe8b860]);
      s.add(at(part(G.cyl(r, r, 0.16, 14), col, { outline: 0.012 }), -1.5 + i * 0.6, top + 0.08, 0.2 + rnd.range(-0.1, 0.1)));
      if (i % 2 === 0) s.add(at(part(G.cyl(r * 0.9, r * 0.9, 0.14, 14), shade(col, 0.04), { outline: 0.01 }), -1.5 + i * 0.6, top + 0.24, 0.2));
    }
    // meules sur l'étagère
    for (let i = 0; i < 5; i++) s.add(at(part(G.cyl(0.32, 0.32, 0.2, 14), 0xe0a850, { outline: 0.012 }), -1.6 + i * 0.8, 1.6, -1.0, 0, Math.PI / 2));
    box(s, 4.2, 0.06, 0.4, C.wood, 0, 1.25, -0.95, 0, { outline: 0.01 });
  } else if (products === 'cidre') {
    for (let i = 0; i < 9; i++) {
      const bx = -1.6 + i * 0.4;
      cyl(s, 0.07, 0.3, i % 3 ? 0x3a6a2a : 0x8a5a1a, bx, top, 0.25, { outline: 0.01, kind: 'glossy' }, 8);
      cyl(s, 0.03, 0.12, 0x2a4a1a, bx, top + 0.3, 0.25, { outline: 0.006 }, 6);
    }
    for (const bx of [-1.3, 1.3]) {
      const barrel = at(part(G.cyl(0.42, 0.42, 0.9, 14), C.wood, { outline: 0.018 }), bx, 1.55, -0.9, 0, 0, Math.PI / 2);
      s.add(barrel);
      for (const dx of [-0.3, 0.3]) s.add(at(part(G.torus(0.43, 0.025, 4, 16), 0x5a5a5a, { outline: 0 }), bx + dx, 1.55, -0.9, Math.PI / 2));
    }
    box(s, 4.2, 0.06, 0.6, C.wood, 0, 1.08, -0.9, 0, { outline: 0.01 });
    for (let i = 0; i < 12; i++) s.add(at(part(G.sphere(0.09, 6, 4), rnd.pick([0xd8302a, 0x8fbf3a, 0xe8c030]), { outline: 0 }), -0.4 + (i % 4) * 0.2, top + 0.1 + Math.floor(i / 4) * 0.05, 0.05 + Math.floor(i / 4) * 0.12));
  } else {
    // charcuterie : saucissons suspendus, jambons, planche
    box(s, 4.2, 0.06, 0.06, C.woodDark, 0, 2.35, -0.7, 0, { outline: 0.01 });
    for (let i = 0; i < 11; i++) {
      const sx = -1.9 + i * 0.38;
      const len = rnd.range(0.4, 0.6);
      s.add(at(part(G.cyl(0.006, 0.006, 0.2, 3), 0xd8c8a0, { outline: 0 }), sx, 2.25, -0.7));
      s.add(at(part(G.cyl(0.055, 0.055, len, 7), rnd.pick([0x8a3a2a, 0x7a2a22, 0x9a5a3a]), { outline: 0.01 }), sx, 2.15 - len / 2, -0.7));
    }
    for (const hx of [-1.2, 1.2]) {
      const ham = at(part(G.sphere(0.25, 10, 7), 0x9a3a2a, { outline: 0.014 }), hx, 1.7, -0.95);
      ham.scale.set(0.8, 1.4, 0.7);
      s.add(ham);
    }
    box(s, 1.6, 0.06, 0.5, C.wood, -0.6, top, 0.2, 0.1, { outline: 0.01 });
    for (let i = 0; i < 8; i++) s.add(at(part(G.cyl(0.05, 0.05, 0.02, 8), 0xc86a6a, { outline: 0 }), -1.2 + i * 0.16, top + 0.08, 0.2));
  }
  return s;
}

// Petit stand du fond de hall (face +z) : panneau, enseigne, comptoir, quelques produits
function smallBooth(g, atlas, rnd, x, z, ry, name, color, sub) {
  const s = at(new THREE.Group(), x, 0, z, ry);
  g.add(s);
  box(s, 5, 2.6, 0.12, shade(color, 0.3), 0, 0, -1, 0, { outline: 0.02, kind: 'cardboard' });
  box(s, 5.2, 0.6, 0.14, color, 0, 2.6, -0.9, 0, { outline: 0.02 });
  s.add(at(signBoard(atlas, 5, 0.5, `#${new THREE.Color(color).getHexString()}`, name, '#fff6dc', { sub, ppm: 56 }), 0, 2.9, -0.82));
  for (const px of [-2.45, 2.45]) box(s, 0.1, 3.2, 0.1, C.woodDark, px, 0, -0.95, 0, { outline: 0.01 });
  box(s, 4.4, 0.95, 0.7, 0xece2cc, 0, 0, 0, 0, { outline: 0.018, kind: 'cardboard' });
  box(s, 4.4, 0.25, 0.02, color, 0, 0.6, 0.36, 0, { outline: 0, kind: 'drape' });
  const cols = [0xe0b040, 0xd23a3a, 0x8a5a2a, 0x3f8a3a, 0xf2ead8, 0x7a2a3a];
  for (let i = 0; i < 6; i++) {
    const c = rnd.pick(cols);
    if (rnd() < 0.5) cyl(s, rnd.range(0.12, 0.2), rnd.range(0.15, 0.35), c, -1.8 + i * 0.72, 0.95, rnd.range(-0.15, 0.15), { outline: 0.01 }, 10);
    else box(s, rnd.range(0.25, 0.45), rnd.range(0.15, 0.3), 0.3, c, -1.8 + i * 0.72, 0.95, 0, rnd.range(-0.3, 0.3), { outline: 0.01 });
  }
  box(s, 4.6, 0.06, 0.4, C.wood, 0, 1.5, -0.8, 0, { outline: 0.01 });
  for (let i = 0; i < 8; i++) cyl(s, 0.09, 0.28, rnd.pick(cols), -2 + i * 0.57, 1.56, -0.8, { outline: 0.008 }, 8);
  return s;
}

const BOOTHS = [
  ['MIEL DES CÉVENNES', 0xd8a020, 'Doux comme un discours'], ['LENTILLES DU PUY', 0x3f6a3a, null],
  ['HUÎTRES DE MARENNES', 0x2a6a8a, null], ['VINS DE BORDEAUX', 0x7a2a3a, 'À consommer avec modération'],
  ["PRUNEAUX D'AGEN", 0x5a2a4a, null], ['NOUGAT DE MONTÉLIMAR', 0xc8413b, 'Tendre ou dur ? On vote'],
  ['MOUTARDE DE DIJON', 0xc8a020, 'Elle monte au nez'], ["CALISSONS D'AIX", 0x2a4fa8, null],
  ["CHOUCROUTE D'ALSACE", 0xb83a2a, null], ['BEURRE DE BRETAGNE', 0x2a2a2a, 'Demi-sel, évidemment'],
  ["PIMENT D'ESPELETTE", 0xd23a2a, 'Pour pimenter les débats'], ['COOPÉRATIVE LAITIÈRE', 0x3a7ab8, null],
  ['SEMENCES & GRAINES', 0x6a8a3a, null], ['MACHINES AGRICOLES', 0xe0a020, null],
  ['LAINE DES PYRÉNÉES', 0x8a6a4a, null], ['GALETTES DE PONT-AVEN', 0x2a4fa8, null],
  ["NOIX DU PÉRIGORD", 0x7a4a2a, null], ['FRAISES DE PLOUGASTEL', 0xd23a5a, null],
  ['CANTAL & SALERS', 0x3f6a8a, null], ['POMMES DU LIMOUSIN', 0x6a9a3a, null],
  ["OLIVES DE NYONS", 0x5a6a2a, null], ['FOIE GRAS DES LANDES', 0xb88a3a, null],
  ['CAMEMBERT', 0x8a3a2a, "Coulant, mais pas trop"], ['LAVANDE DE PROVENCE', 0x7a5ab8, 'Calme les nerfs'],
  ['ESCARGOTS DE BOURGOGNE', 0x6a5a2a, 'Ils avancent… lentement'], ['SAFRAN DU GÂTINAIS', 0xc85a2a, null],
  ['BERGAMOTES DE NANCY', 0xd8b020, null], ['TOMATES DE MARMANDE', 0xd23a3a, null],
  ['ASSURANCE RÉCOLTE', 0x2a4a6a, 'Contre la grêle et les sondages'], ['VACHES & CIE', 0x3f8a3a, null],
  ['CAFÉ DES ÉLEVEURS', 0x6a3a2a, null], ['RILLETTES DU MANS', 0x9a5a3a, null],
];

// Le tracteur (face +z), sur un plateau qui tourne
function tractor(g) {
  const t = new THREE.Group();
  const green = 0x3f8a3a;
  box(t, 1.1, 0.8, 2.0, green, 0, 0.9, 0.55, 0, { outline: 0.02, kind: 'glossy' }); // capot
  box(t, 1.0, 0.5, 0.06, 0x2a2a2a, 0, 1.0, 1.56, 0, { outline: 0.01 }); // calandre
  for (const s of [-1, 1]) t.add(at(part(G.sphere(0.09, 8, 6), 0xfff4c0, { kind: 'glow', outline: 0.012 }), s * 0.4, 1.48, 1.55));
  box(t, 1.3, 0.2, 1.4, green, 0, 0.8, -0.85, 0, { outline: 0.02, kind: 'glossy' }); // châssis
  // cabine
  for (const sx of [-0.62, 0.62]) for (const sz of [-1.45, -0.25]) box(t, 0.08, 1.45, 0.08, 0x2a2a2a, sx, 1.0, sz, 0, { outline: 0.01 });
  box(t, 1.38, 0.12, 1.38, green, 0, 2.45, -0.85, 0, { outline: 0.018, kind: 'glossy' });
  box(t, 1.22, 1.2, 1.1, 0x9cc8e0, 0, 1.15, -0.85, 0, { outline: 0, kind: 'glossy' });
  box(t, 0.45, 0.5, 0.45, 0x2a2a2a, 0, 1.0, -0.85, 0, { outline: 0.01 }); // siège
  cyl(t, 0.06, 1.0, 0x3a3a3a, 0.4, 1.7, 0.9, { outline: 0.01 }, 6); // pot d'échappement
  // roues
  for (const s of [-1, 1]) {
    t.add(at(part(G.cyl(0.78, 0.78, 0.48, 18), 0x2a2a2a, { outline: 0.02 }), s * 0.92, 0.78, -0.9, 0, 0, Math.PI / 2));
    t.add(at(part(G.cyl(0.46, 0.46, 0.5, 14), 0xe8c030, { outline: 0.012 }), s * 0.93, 0.78, -0.9, 0, 0, Math.PI / 2));
    t.add(at(part(G.cyl(0.44, 0.44, 0.34, 14), 0x2a2a2a, { outline: 0.016 }), s * 0.75, 0.44, 0.95, 0, 0, Math.PI / 2));
    t.add(at(part(G.cyl(0.26, 0.26, 0.36, 12), 0xe8c030, { outline: 0.01 }), s * 0.76, 0.44, 0.95, 0, 0, Math.PI / 2));
    t.add(at(part(G.torus(0.86, 0.1, 5, 14, Math.PI), green, { outline: 0.012 }), s * 0.92, 0.82, -0.9, Math.PI / 2, 0, 0)); // garde-boue
    // crampons
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      t.add(at(part(G.box(0.5, 0.1, 0.16), 0x1e1e1e, { outline: 0 }), s * 0.92, 0.78 + Math.sin(a) * 0.8, -0.9 + Math.cos(a) * 0.8, 0, -a));
    }
  }
  t.scale.setScalar(1.2);
  g.add(t);
  return t;
}

// --- L'arène --------------------------------------------------------------------------

export function buildSalon(group) {
  const rnd = seeded(1964);
  const atlas = createAtlas(2048);
  const near = new THREE.Group();
  const far = new THREE.Group();
  near.name = 'près';
  far.name = 'loin';
  group.add(near, far);

  // Sols : béton du hall, moquette verte des allées, ring en sciure et paille
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), papierMaterial(0xffffff, 'decor', { map: concreteTexture() }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), papierMaterial(0xffffff, 'cardboard', { map: carpetTexture() }));
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.y = 0.003;
  carpet.receiveShadow = true;
  group.add(carpet);
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(H * 2 + 0.8, H * 2 + 0.8), papierMaterial(0xffffff, 'cardboard', { map: strawTexture() }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.006;
  ring.receiveShadow = true;
  group.add(ring);

  // --- Le ring : barrière blanche, bandeaux du concours, bottes de paille aux coins ---
  const banners = [
    ['GRAND CONCOURS DE LA FERME', '#2f6a2c'],
    ["SALON DE L'AGRICULTURE", '#c8413b'],
    ['PRODUITS DE NOS RÉGIONS', '#2a4fa8'],
  ];
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const d = H + 0.95;
    const f = at(new THREE.Group(), Math.sin(a) * d, 0, Math.cos(a) * d, a + Math.PI); // face vers le centre
    near.add(f);
    const L = 2 * d + 0.2;
    box(f, L, 0.32, 0.06, C.white, 0, 0, 0, 0, { outline: 0.012 }); // plinthe
    for (const y of [0.62, 1.08]) box(f, L, 0.12, 0.07, C.white, 0, y, 0, 0, { outline: 0.012 });
    for (let k = 0; k <= 10; k++) box(f, 0.12, 1.25, 0.12, 0xe6e2d6, -L / 2 + (L * k) / 10, 0, -0.02, 0, { outline: 0.012 });
    [-7.2, 0, 7.2].forEach((along, i) => {
      const [text, bg] = banners[(i + side) % 3];
      const sign = signBoard(atlas, 4.6, 0.36, bg, text, '#fff6dc', { ppm: 90 });
      f.add(at(sign, along, 0.88, 0.045));
    });
  }
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const cx = sx * (H + 1.9);
    const cz = sz * (H + 1.9);
    bale(near, cx, 0, cz, sx * sz > 0 ? 0.785 : -0.785, rnd);
    bale(near, cx - sx * 0.9, 0, cz + sz * 0.1, rnd.range(-0.2, 0.2), rnd);
    bale(near, cx + sx * 0.1, 0, cz - sz * 0.9, Math.PI / 2 + rnd.range(-0.2, 0.2), rnd);
    bale(near, cx - sx * 0.3, 0.5, cz - sz * 0.3, sx * sz > 0 ? 0.6 : -0.6, rnd);
  }

  // Le jury (au fond, à droite), assis derrière sa table
  const jury = at(new THREE.Group(), 5.3, 0, -12.35);
  far.add(jury);
  box(jury, 4.4, 0.07, 0.75, C.wood, 0, 0.74, 0, 0, { outline: 0.012 });
  box(jury, 4.4, 0.7, 0.04, 0x2f6a2c, 0, 0.05, 0.36, 0, { outline: 0.012, kind: 'drape' });
  jury.add(at(signBoard(atlas, 1.6, 0.42, '#f4ead6', 'JURY', '#2f6a2c'), 0, 0.42, 0.39));
  for (const jx of [-1.4, 0, 1.4]) {
    jury.add(at(part(G.box(0.3, 0.02, 0.22), 0xf8f4ea, { outline: 0.004 }), jx, 0.79, 0.05, rnd.range(-0.3, 0.3)));
    rosette(jury, jx + 0.35, 0.82, 0.12, 0, [0xd23a3a, 0x2a4fa8, 0x3f8a3a][Math.round(jx / 1.4) + 1], 0.5).rotation.x = -1.4;
  }

  // --- Le fond : stalles des vaches, estrade de la mascotte, grand panneau ---
  const herd = { cows: [], sheep: [], pigs: [] };
  const COW_NAMES = [
    ['MARGUERITE', 'normande', 0xd23a3a],
    ['GINETTE', 'holstein', 0x2a4fa8],
    ['DUCHESSE', 'charolaise', null],
    ['PÂQUERETTE', 'holstein', null],
    ['NOISETTE', 'normande', 0x3f8a3a],
    ['BELLE-ÎLE', 'charolaise', 0xd23a3a],
    ['PAILLETTE', 'normande', null],
    ['VIOLETTE', 'holstein', 0xe0b040],
  ];
  const stallX = [-19, -15, -11, -7, 7, 11, 15, 19];
  stallX.forEach((x, i) => {
    const [name, kind, prize] = COW_NAMES[i];
    // sol de paille, séparations, fond, plaque du nom
    box(far, 3.9, 0.06, 6, C.straw, x, 0, -19.2, 0, { outline: 0, kind: 'cardboard' });
    box(far, 4, 2.4, 0.12, C.wood, x, 0, -22.2, 0, { outline: 0.015 });
    tubeFence(far, x - 2, -19.2, Math.PI / 2, 6, 1.2);
    far.add(at(signBoard(atlas, 2.4, 0.5, '#f4ead6', name, '#2a1a14', { sub: kind === 'holstein' ? 'Prim’Holstein' : kind === 'normande' ? 'Normande' : 'Charolaise', subColor: '#7a4a2a' }), x, 2.0, -22.12));
    if (prize) rosette(far, x + 1.5, 2.0, -22.08, 0, prize, 1.1);
    const ry = rnd.range(-0.12, 0.12);
    const body = cowBody(kind, rnd);
    at(body, x, 0, -19.4, ry);
    far.add(body);
    const neck = COW_NECK.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    herd.cows.push({ kind, x: x + neck.x, y: neck.y, z: -19.4 + neck.z, ry, s: 1, phase: rnd() * 6, look: rnd() });
  });
  tubeFence(far, -5, -19.2, Math.PI / 2, 6, 1.2);
  tubeFence(far, 21, -19.2, Math.PI / 2, 6, 1.2);
  tubeFence(far, -13, -16.2, 0, 16, 1.2);
  tubeFence(far, 13, -16.2, 0, 16, 1.2);
  // seaux et fourche
  for (const x of [-17, -9, 9, 17]) cyl(far, 0.2, 0.32, 0x8aa0b0, x, 0, -16.8, { outline: 0.01, kind: 'glossy' }, 10, 0.24);
  const fork = at(new THREE.Group(), -4.6, 0, -20.6, 0, 0, 0.25);
  fork.add(at(part(G.cyl(0.025, 0.025, 1.6, 5), C.wood, { outline: 0.008 }), 0, 0.8, 0));
  for (const dx of [-0.08, 0, 0.08]) fork.add(at(part(G.cyl(0.012, 0.006, 0.35, 4), 0x8a8a8a, { outline: 0 }), dx, 1.75, 0));
  far.add(fork);

  // Estrade de la mascotte : une énorme vache normande avec son écharpe
  box(far, 6.4, 1.2, 4.6, 0x2f6a2c, 0, 0, -25.5, 0, { outline: 0.03 });
  box(far, 6.6, 0.12, 4.8, C.gold, 0, 1.2, -25.5, 0, { outline: 0.015, kind: 'glossy' });
  for (let k = 0; k < 4; k++) box(far, 4, (k + 1) * 0.3, 0.45, 0x2f6a2c, 0, 0, -23.2 + (4 - k) * 0.45 - 0.225, 0, { outline: 0.012 }); // marches
  const mascot = cowBody('normande', seeded(99));
  const mascotHead = cowHead('normande');
  at(mascotHead, COW_NECK.x, COW_NECK.y + 0.05, COW_NECK.z, 0.25, -0.15);
  mascot.add(mascotHead);
  // écharpe « Miss Salon » et grosse rosette
  mascot.add(at(part(G.torus(0.55, 0.06, 5, 18), 0xd23a3a, { outline: 0.01, kind: 'drape' }), 0, 1.1, 0.25, 0, 0.3, 0.9));
  rosette(mascot, 0.52, 1.15, 0.45, Math.PI / 2, C.gold, 1.4);
  at(mascot, 0, 1.32, -25.6, 0.12);
  mascot.scale.setScalar(2.3);
  far.add(mascot);
  // grand panneau du fond
  for (const px of [-12.5, 12.5]) box(far, 0.5, 9, 0.5, C.steel, px, 0, -29.2, 0, { outline: 0.02 });
  box(far, 25.4, 4.4, 0.25, 0xf4ead6, 0, 4.4, -29.3, 0, { outline: 0.04, kind: 'cardboard' });
  far.add(at(atlas.sign(25, 4.0, (ctx, w, h) => {
    paintBackground(ctx, w, h, '#f4ead6', { strokes: 60, amount: 0.05, seed: 8 });
    // champ de blé stylisé en bas, soleil
    ctx.fillStyle = '#e8b840';
    ctx.beginPath();
    ctx.arc(w * 0.9, h * 0.32, h * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7fb24a';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 12) ctx.quadraticCurveTo(x + w / 24, h * 0.8, x + w / 12, h * 0.9);
    ctx.lineTo(w, h);
    ctx.fill();
    paintText(ctx, "SALON DE L'AGRICULTURE", w / 2, h * 0.38, h * 0.36, '#2f6a2c', { maxWidth: w * 0.8, outline: '#fff6dc', outlineWidth: h * 0.04 });
    paintText(ctx, "On y serre des mains depuis l'aube", w / 2, h * 0.72, h * 0.15, '#7a4a2a', { font: FONTS.chalk, weight: '700', maxWidth: w * 0.6 });
  }, 40), 0, 6.6, -29.15));

  // --- Côté gauche (x < 0) : moutons, stands des régions ---
  // enclos des moutons
  const sheepPen = { x0: -22.5, x1: -16.8, z0: -10.5, z1: -1.5 };
  box(far, sheepPen.x1 - sheepPen.x0, 0.05, sheepPen.z1 - sheepPen.z0, C.straw, (sheepPen.x0 + sheepPen.x1) / 2, 0, (sheepPen.z0 + sheepPen.z1) / 2, 0, { outline: 0, kind: 'cardboard' });
  woodFence(far, sheepPen.x1, (sheepPen.z0 + sheepPen.z1) / 2, Math.PI / 2, sheepPen.z1 - sheepPen.z0);
  woodFence(far, sheepPen.x0, (sheepPen.z0 + sheepPen.z1) / 2, Math.PI / 2, sheepPen.z1 - sheepPen.z0);
  woodFence(far, (sheepPen.x0 + sheepPen.x1) / 2, sheepPen.z0, 0, sheepPen.x1 - sheepPen.x0);
  woodFence(far, (sheepPen.x0 + sheepPen.x1) / 2, sheepPen.z1, 0, sheepPen.x1 - sheepPen.x0);
  for (let i = 0; i < 10; i++) {
    const x = rnd.range(sheepPen.x0 + 0.8, sheepPen.x1 - 0.8);
    const z = sheepPen.z0 + 0.9 + (i / 9) * (sheepPen.z1 - sheepPen.z0 - 1.8) + rnd.range(-0.3, 0.3);
    const ry = rnd.range(0.6, 2.4);
    const b = sheepBody(rnd);
    at(b, x, 0, z, ry);
    far.add(b);
    const neck = SHEEP_NECK.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    herd.sheep.push({ x: x + neck.x, y: neck.y, z: z + neck.z, ry, phase: rnd() * 6, graze: rnd() });
  }
  slateOnPost(far, atlas, ['MOUTONS', 'Ici, tout le monde', 'suit le mouvement'], 3, -16.3, -1.0, Math.PI / 2);
  // stands des régions (face +x)
  regionStand(far, atlas, rnd, -19.8, 3.2, Math.PI / 2, { name: "FROMAGES D'AUVERGNE", color: 0x2a4fa8, products: 'fromage', sub: 'Affinés comme un mandat' });
  regionStand(far, atlas, rnd, -19.8, 8.4, Math.PI / 2, { name: 'CIDRE DE NORMANDIE', color: 0xc8413b, products: 'cidre', sub: 'Brut, doux… ou en même temps' });
  regionStand(far, atlas, rnd, -19.8, 13.6, Math.PI / 2, { name: 'CHARCUTERIE DE SAVOIE', color: 0x7a4a2a, products: 'charcuterie', sub: '100 % pur sondage' });
  slateOnPost(far, atlas, ['DÉGUSTATION', 'gratuite', '(devant les caméras)'], 5, -16.6, 6.0, Math.PI / 2);

  // --- Côté droit (x > 0) : tracteur, cochons, poules ---
  const turntable = new THREE.Group();
  turntable.name = 'plateau tournant';
  turntable.position.set(19.6, 0.3, -6.5);
  group.add(turntable);
  cyl(far, 3.1, 0.3, 0x5a5f66, 19.6, 0, -6.5, { outline: 0.03 }, 28);
  cyl(far, 3.15, 0.05, C.gold, 19.6, 0.28, -6.5, { outline: 0, kind: 'glossy' }, 28, 3.15);
  tractor(turntable);
  slateOnPost(far, atlas, ['TRACTEUR DE L’ANNÉE', 'Recule aussi bien', "qu'il avance"], 9, 16.2, -3.2, -Math.PI / 2);
  // enclos des cochons
  const pigPen = { x0: 16.8, x1: 22.4, z0: 1.5, z1: 8.5 };
  box(far, pigPen.x1 - pigPen.x0, 0.05, pigPen.z1 - pigPen.z0, 0x8a6a4a, (pigPen.x0 + pigPen.x1) / 2, 0, (pigPen.z0 + pigPen.z1) / 2, 0, { outline: 0, kind: 'cardboard' });
  box(far, 2.2, 0.04, 1.6, 0x6a4a2a, 20.6, 0.02, 6.6, 0.3, { outline: 0, kind: 'glossy' }); // flaque de boue
  for (const [x, z, ry, L] of [[pigPen.x0, 5, Math.PI / 2, 7], [pigPen.x1, 5, Math.PI / 2, 7], [19.6, pigPen.z0, 0, 5.6], [19.6, pigPen.z1, 0, 5.6]]) woodFence(far, x, z, ry, L);
  for (let i = 0; i < 5; i++) {
    const x = rnd.range(pigPen.x0 + 0.9, pigPen.x1 - 0.9);
    const z = pigPen.z0 + 1 + i * 1.25;
    const ry = rnd.range(-2.6, -0.6);
    const b = pigBody();
    at(b, x, 0, z, ry);
    far.add(b);
    const neck = PIG_NECK.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    herd.pigs.push({ x: x + neck.x, y: neck.y, z: z + neck.z, ry, phase: rnd() * 6 });
  }
  slateOnPost(far, atlas, ['COCHONS', 'Interdit de se rouler', 'dans la boue (sauf en campagne)'], 11, 16.3, 1.0, -Math.PI / 2);
  // poulailler
  const coop = { x0: 16.8, x1: 22.4, z0: 10.5, z1: 16 };
  box(far, coop.x1 - coop.x0, 0.05, coop.z1 - coop.z0, C.straw, (coop.x0 + coop.x1) / 2, 0, (coop.z0 + coop.z1) / 2, 0, { outline: 0, kind: 'cardboard' });
  for (const [x, z, ry, L] of [[coop.x0, 13.25, Math.PI / 2, 5.5], [coop.x1, 13.25, Math.PI / 2, 5.5], [19.6, coop.z0, 0, 5.6], [19.6, coop.z1, 0, 5.6]]) woodFence(far, x, z, ry, L, 0.7);
  const house = at(new THREE.Group(), 21.3, 0, 15.0, -Math.PI / 2);
  far.add(house);
  box(house, 1.6, 1.1, 1.2, 0xe8d0a0, 0, 0.3, 0, 0, { outline: 0.015 });
  for (const s of [-1, 1]) house.add(at(part(G.box(1.8, 0.08, 0.95), C.red, { outline: 0.012 }), 0, 1.65, s * 0.32, 0, s * 0.62));
  for (const sx of [-0.65, 0.65]) box(house, 0.1, 0.3, 0.1, C.woodDark, sx, 0, 0, 0, { outline: 0.01 });
  box(house, 0.36, 0.42, 0.04, 0x3a2a1a, 0, 0.45, 0.61, 0, { outline: 0 });
  slateOnPost(far, atlas, ["L'ŒUF OU LA POULE ?", 'Débat en cours', 'depuis 3 heures'], 13, 16.3, 11.0, -Math.PI / 2);

  // --- Le devant (+z) : photo avec une vache, crêpes, frites, entrée ---
  const photo = at(new THREE.Group(), -9, 0, 18.6, Math.PI);
  far.add(photo);
  box(photo, 3.6, 2.6, 0.1, 0xf2c440, 0, 0.3, 0, 0, { outline: 0.03, kind: 'cardboard' });
  box(photo, 2.2, 1.4, 0.12, 0x5aa0d8, 0, 0.9, 0.01, 0, { outline: 0.01, kind: 'cardboard' });
  photo.add(at(signBoard(atlas, 3.4, 0.55, '#d23a3a', 'VOTRE PHOTO AVEC UNE VACHE', '#fff6dc', { sub: '+3 points dans les sondages' }), 0, 2.55, 0.07));
  for (const px of [-1.5, 1.5]) box(photo, 0.12, 0.4, 0.5, C.woodDark, px, 0, -0.2, 0, { outline: 0.01 });
  const photoCow = cowBody('charolaise', rnd);
  at(photoCow, -11.8, 0, 18.4, Math.PI - 0.5);
  far.add(photoCow);
  const pcNeck = COW_NECK.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI - 0.5);
  herd.cows.push({ kind: 'charolaise', x: -11.8 + pcNeck.x, y: pcNeck.y, z: 18.4 + pcNeck.z, ry: Math.PI - 0.5, s: 1, phase: 2, look: 0.5 });
  tubeFence(far, -12.4, 16.6, 0.2, 3, 1.0);
  // stands à manger
  for (const [x, name, bg, sub] of [[7.5, 'CRÊPES', '#c8413b', 'Sucre, beurre, promesses'], [13.5, 'FRITES — SAUCISSES', '#e0a020', 'Le menu du militant']]) {
    const s = at(new THREE.Group(), x, 0, 18.8, Math.PI);
    far.add(s);
    box(s, 4.2, 1.0, 1.0, 0xf2ead8, 0, 0, 0, 0, { outline: 0.02, kind: 'cardboard' });
    box(s, 4.4, 0.08, 1.1, C.wood, 0, 1.0, 0, 0, { outline: 0.012 });
    for (const px of [-2.0, 2.0]) box(s, 0.1, 2.6, 0.1, C.woodDark, px, 0, -0.45, 0, { outline: 0.01 });
    box(s, 4.6, 0.12, 1.6, bg === '#c8413b' ? C.red : 0xe0a020, 0, 2.6, -0.2, 0, { outline: 0.02, kind: 'drape' });
    s.add(at(signBoard(atlas, 3.8, 0.6, bg, name, '#fff6dc', { sub }), 0, 2.45, 0.62));
    box(s, 3.8, 1.4, 0.1, 0xe8dcc4, 0, 1.08, -0.6, 0, { outline: 0.012, kind: 'cardboard' });
    for (let k = 0; k < 3; k++) cyl(s, 0.28, 0.06, 0x3a3a3a, -1.2 + k * 1.2, 1.04, 0.1, { outline: 0.01 }, 14);
  }
  // l'entrée du hall (arche, panneau lumineux)
  for (const px of [-6, 6]) box(far, 0.8, 7, 0.8, C.steel, px, 0, 29.4, 0, { outline: 0.025 });
  box(far, 13, 1.2, 0.8, C.steel, 0, 7, 29.4, 0, { outline: 0.025 });
  far.add(at(signBoard(atlas, 5, 0.9, '#2f8a3a', 'SORTIE', '#ffffff', { ppm: 60 }), 0, 7.6, 28.95, Math.PI));
  box(far, 11.2, 7, 0.1, 0xe8eef2, 0, 0, 29.9, 0, { outline: 0, kind: 'glow' }); // la lumière du jour

  // --- Le tour du hall : une rangée de petits stands le long des murs ---
  const boothSpots = [];
  for (const x of [-29, -23.5, -18, 18, 23.5, 29]) boothSpots.push([x, -31.5, 0]);
  for (let z = -24; z <= 24; z += 6) boothSpots.push([-31.2, z, Math.PI / 2], [31.2, z, -Math.PI / 2]);
  for (const x of [-29, -23.5, -18, -12.5, 12.5, 18, 23.5, 29]) boothSpots.push([x, 27.2, Math.PI]);
  boothSpots.forEach(([x, z, ry], i) => {
    const [name, color, sub] = BOOTHS[i % BOOTHS.length];
    smallBooth(far, atlas, rnd, x, z, ry, name, color, sub);
  });

  // --- Le hall : murs, piliers, charpente, verrières, bannières des régions, lampes ---
  const walls = [
    [0, HALL.back, 0, HALL.x * 2],
    [0, HALL.front, Math.PI, HALL.x * 2],
    [-HALL.x, (HALL.back + HALL.front) / 2, Math.PI / 2, HALL.front - HALL.back],
    [HALL.x, (HALL.back + HALL.front) / 2, -Math.PI / 2, HALL.front - HALL.back],
  ];
  for (const [x, z, ry, w] of walls) {
    const tex = wallTexture().clone();
    tex.needsUpdate = true;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(w / 4, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, HALL.h), papierMaterial(0xffffff, 'decor', { map: tex }));
    at(m, x, HALL.h / 2, z, ry);
    group.add(m);
    // bande vitrée en haut
    const strip = at(part(G.box(w - 2, 1.6, 0.1), 0xeaf4ff, { kind: 'glow', outline: 0 }), x + Math.sin(ry) * 0.1, 14.5, z + Math.cos(ry) * 0.1, ry);
    far.add(strip);
    // soubassement peint
    far.add(at(part(G.box(w, 1.2, 0.1), 0x3f6a4a, { outline: 0 }), x + Math.sin(ry) * 0.06, 0.6, z + Math.cos(ry) * 0.06, ry));
  }
  far.add(at(signBoard(atlas, 18, 2.4, '#2f6a2c', 'HALL 1 — ÉLEVAGE', '#fff6dc', { ppm: 34 }), -HALL.x + 0.15, 10.5, -4, Math.PI / 2));
  far.add(at(signBoard(atlas, 18, 2.4, '#2a4fa8', 'HALL 4 — LES RÉGIONS', '#fff6dc', { ppm: 34 }), HALL.x - 0.15, 10.5, -4, -Math.PI / 2));
  // piliers
  for (const px of [-27, 27]) for (const pz of [-26, -10, 6, 22]) box(far, 0.7, HALL.h, 0.7, C.steel, px, 0, pz, 0, { outline: 0.025 });
  // plafond + fermes de charpente + verrières
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(HALL.x * 2, HALL.front - HALL.back), papierMaterial(0x46505e, 'cardboard'));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, HALL.h, (HALL.back + HALL.front) / 2);
  group.add(ceiling);
  for (let tz = HALL.back + 4; tz < HALL.front; tz += 8) {
    const tr = at(new THREE.Group(), 0, 0, tz);
    far.add(tr);
    tr.add(at(part(G.box(HALL.x * 2, 0.3, 0.3), C.steel, { outline: 0.02 }), 0, 15.4, 0));
    tr.add(at(part(G.box(HALL.x * 2, 0.3, 0.3), C.steel, { outline: 0.02 }), 0, 17.7, 0));
    for (let k = 0; k < 17; k++) {
      const x0 = -HALL.x + (k * HALL.x * 2) / 17;
      const x1 = x0 + (HALL.x * 2) / 17;
      const mx = (x0 + x1) / 2;
      const len = Math.hypot(x1 - x0, 2.3);
      const ang = Math.atan2(2.3, x1 - x0) * (k % 2 ? 1 : -1);
      tr.add(at(part(G.box(len, 0.16, 0.16), C.steel, { outline: 0.012 }), mx, 16.55, 0, 0, 0, ang));
    }
    if (tz + 4 < HALL.front) far.add(at(part(G.box(HALL.x * 2 - 6, 0.1, 2.4), 0xf2f6ff, { kind: 'glow', outline: 0 }), 0, HALL.h - 0.08, tz + 4));
  }
  // bannières des régions, suspendues à la charpente
  const REGIONS = [
    ['NORMANDIE', '#c8312b', '#f2c440'], ['BRETAGNE', '#2a2a2a', '#f4f1ea'], ['AUVERGNE', '#2a4fa8', '#f2c440'],
    ['OCCITANIE', '#c8312b', '#f2c440'], ['ALSACE', '#d23a3a', '#f4f1ea'], ['PROVENCE', '#e8b840', '#c8312b'],
    ['CORSE', '#f4f1ea', '#2a2a2a'], ['SAVOIE', '#c8312b', '#f4f1ea'], ['BOURGOGNE', '#7a2a3a', '#f2c440'],
    ['BEAUCE', '#3f8a3a', '#f2c440'],
  ];
  const bannerSpots = [[-20, -18], [-20, -2], [-20, 14], [20, -18], [20, -2], [20, 14], [-11, -27], [11, -27], [-12, 23], [12, 23]];
  bannerSpots.forEach(([x, z], i) => {
    const [name, bg, fg] = REGIONS[i];
    const ry = Math.atan2(-x, -z);
    const banner = atlas.sign(2.3, 4.2, (ctx, w, h) => {
      paintBackground(ctx, w, h, bg, { strokes: 20, amount: 0.05, seed: i + 20 });
      ctx.fillStyle = fg;
      for (let k = 0; k < 3; k++) ctx.fillRect(0, h * (0.62 + k * 0.1), w, h * 0.035);
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.36, w * 0.24, 0, Math.PI * 2);
      ctx.lineWidth = w * 0.05;
      ctx.strokeStyle = fg;
      ctx.stroke();
      paintText(ctx, name, w / 2, h * 0.14, h * 0.07, fg, { maxWidth: w * 0.88 });
      paintText(ctx, '★', w / 2, h * 0.37, w * 0.26, fg, { jitter: 0 });
    }, 50, { kind: 'drape' });
    far.add(at(banner, x, 12.6, z, ry));
    far.add(at(part(G.cyl(0.04, 0.04, 2.6, 5), C.woodDark, { outline: 0.008 }), x, 14.75, z, ry, 0, Math.PI / 2));
    for (const s of [-1, 1]) far.add(at(part(G.cyl(0.01, 0.01, 2.6, 3), 0x3a3a3a, { outline: 0 }), x + Math.cos(ry) * s * 1.1, 16.1, z - Math.sin(ry) * s * 1.1));
  });
  // lampes suspendues au-dessus du ring
  for (const [x, z] of [[-8, -8], [8, -8], [-8, 8], [8, 8], [0, -12], [0, 12], [-12, 0], [12, 0]]) {
    far.add(at(part(G.cyl(0.015, 0.015, 3.6, 3), 0x2a2a2a, { outline: 0 }), x, 15.4, z));
    far.add(at(part(G.cone(0.75, 0.6, 12), 0x2f6a4a, { outline: 0.02 }), x, 13.4, z));
    far.add(at(part(G.sphere(0.25, 8, 6), 0xfff4d0, { kind: 'glow', outline: 0 }), x, 13.05, z));
  }

  // Fusion de tout le décor fixe
  bake(near, { wobble: 0.025, castShadow: true, receiveShadow: true });
  bake(far, { wobble: 0.05, wobbleFreq: 0.6 });
  bake(turntable, { wobble: 0.01, castShadow: true });
  atlas.finish();

  // --- Les têtes d'animaux qui bougent ---
  const cowHeads = {};
  for (const kind of ['holstein', 'normande', 'charolaise']) {
    const list = herd.cows.filter((c) => c.kind === kind);
    if (!list.length) continue;
    cowHeads[kind] = { rep: instanced(cowHead(kind), list.length), list };
    group.add(cowHeads[kind].rep.group);
  }
  const sheepHeads = instanced(sheepHead(), herd.sheep.length);
  const pigHeads = instanced(pigHead(), herd.pigs.length);
  group.add(sheepHeads.group, pigHeads.group);
  // poules (entières) : elles se promènent et picorent
  const hens = [];
  const henReps = [instanced(hen(0xa8582a), 5), instanced(hen(0xf2ece0), 4)];
  henReps.forEach((r) => group.add(r.group));
  for (let i = 0; i < 9; i++) hens.push({ rep: i < 5 ? 0 : 1, i: i < 5 ? i : i - 5, cx: rnd.range(coop.x0 + 1, coop.x1 - 1.6), cz: rnd.range(coop.z0 + 1, coop.z1 - 1), r: rnd.range(0.3, 0.9), phase: rnd() * 6, speed: rnd.range(0.2, 0.5) });

  // --- Le public ---
  const people = [];
  const center = { x: 0, z: 0 };
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const rows = side === 2 ? [[13.6, 0.5]] : [[13.6, 0.45], [14.8, 0.6]];
    for (const [d, skip] of rows) {
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const from = { x: sa * d + ca * -11, z: ca * d - sa * -11 };
      const to = { x: sa * d + ca * 11, z: ca * d - sa * 11 };
      people.push(...rowOfPeople(from, to, 0.9, 0, center, { rnd, skip, jitter: 0.5 }));
    }
  }
  const crowdPeople = people.filter((p) => !(p.z < -12 && p.x > 2.4 && p.x < 8.4)); // place du jury
  for (const jx of [-1.4, 0, 1.4]) crowdPeople.push({ x: 5.3 + jx, y: 0.47, z: -12.95, ry: 0, type: 'calm', clothes: 0xf0ece0, sit: true });
  // éleveurs, marchands, visiteurs dans les allées
  for (const [x, z, ry] of [[-13.2, -15.3, 0.4], [9.2, -15.3, -0.3], [-3.6, -17.2, 0.6], [17.1, -15.4, 0]]) crowdPeople.push({ x, y: 0, z, ry, type: 'calm', clothes: 0x2f5aa8, trousers: 0x2f5aa8, suit: false, skirt: false });
  for (const z of [3.2, 8.4, 13.6]) crowdPeople.push({ x: -21.4, y: 0, z, ry: Math.PI / 2, type: 'calm', clothes: rnd.pick([0xf0ece0, 0x8a6a4a]) });
  for (const x of [7.5, 13.5]) crowdPeople.push({ x, y: 0, z: 19.9, ry: Math.PI, type: 'calm', clothes: 0xf0ece0 });
  const visitorSpots = [[-15.5, 2], [-15.8, 7], [-15.2, 11.5], [-15.6, -6], [15.5, -9], [15.2, -4.5], [15.6, 4], [15.4, 12.5], [-8.5, 16.8], [-7.2, 17], [8, 16.9], [12.8, 16.6], [3, 17.5], [-3, 18], [0, 22], [-4, 24], [4.5, 23.5], [-22, -14], [22, -14], [-17, 18]];
  // visiteurs dans les allées du fond du hall (devant les petits stands)
  for (let i = 0; i < 46; i++) {
    const side = i % 4;
    const t = rnd.range(-26, 26);
    const d = rnd.range(24.5, 28.5);
    const [x, z] = side === 0 ? [t, -d] : side === 1 ? [t * 0.95, Math.min(d, 25.5)] : side === 2 ? [-d, t] : [d, t];
    if (Math.abs(x) < 7 && z > 20) continue; // l'entrée
    if (Math.abs(x) < 13.5 && z < -26) continue; // l'estrade
    crowdPeople.push({ x, y: 0, z, ry: rnd() * 6.28, type: rnd() < 0.7 ? 'calm' : 'fan' });
  }
  for (const [x, z] of visitorSpots) crowdPeople.push({ x: x + rnd.range(-0.3, 0.3), y: 0, z: z + rnd.range(-0.3, 0.3), ry: rnd() * 6.28, type: rnd() < 0.5 ? 'calm' : 'fan' });
  const crowd = createCrowd(crowdPeople, { seed: 13, clothes: [0x2f5aa8, 0x2f5aa8, 0x3f7d4a, 0xc8413b, 0xe6e0d0, 0x8a6a4a, 0x2f2f3a, 0xe0a93a, 0x5a8ac8] });
  crowd.group.name = 'foule';
  group.add(crowd.group);

  // --- Animation ---
  const M = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const yawTo = (a, focus, ry, limit) => {
    let y = Math.atan2(focus.x - a.x, focus.z - a.z) - ry;
    y = Math.atan2(Math.sin(y), Math.cos(y));
    return Math.max(-limit, Math.min(limit, y));
  };
  let smoothEx = 0;
  function update(dt, time, focus = { x: 0, z: 0 }, excitement = 0) {
    crowd.update(dt, time, focus, excitement);
    smoothEx += (excitement - smoothEx) * Math.min(1, dt * 4);
    // vaches : elles suivent le combat, mâchent, baissent parfois la tête vers la paille
    for (const { rep, list } of Object.values(cowHeads)) {
      list.forEach((c, i) => {
        const t = time * 0.6 + c.phase;
        const eat = Math.max(0, Math.sin(t * 0.35 + c.look * 6)) ** 6 * (1 - smoothEx);
        const yaw = yawTo(c, focus, c.ry, 0.9) * (1 - eat);
        const pitch = -0.1 + eat * 0.9 - smoothEx * 0.15 + Math.sin(time * 5 + c.phase) * 0.025; // (mâche)
        const roll = Math.sin(time * 2.6 + c.phase) * 0.06;
        M.compose(v.set(c.x, c.y, c.z), q.setFromEuler(e.set(pitch, c.ry + yaw, roll, 'YXZ')), sc.setScalar(1.25 * c.s));
        rep.set(i, M);
      });
      rep.done();
    }
    // moutons : broutent, relèvent la tête quand ça cogne
    herd.sheep.forEach((s, i) => {
      const t = time * 0.8 + s.phase;
      const graze = Math.max(0, Math.sin(t * 0.5 + s.graze * 6)) * (1 - smoothEx);
      const yaw = yawTo(s, focus, s.ry, 0.7) * (1 - graze);
      M.compose(v.set(s.x, s.y - graze * 0.25 + Math.max(0, Math.sin(time * 9 + s.phase)) * smoothEx * 0.08, s.z), q.setFromEuler(e.set(graze * 1.0 - 0.1, s.ry + yaw, 0, 'YXZ')), sc.setScalar(1.3));
      sheepHeads.set(i, M);
    });
    sheepHeads.done();
    // cochons : fouillent la paille du groin, regardent le combat
    herd.pigs.forEach((p, i) => {
      const t = time + p.phase;
      const dig = Math.max(0, Math.sin(t * 0.7)) ** 2 * (1 - smoothEx);
      const yaw = yawTo(p, focus, p.ry, 0.8) * (1 - dig) + Math.sin(t * 3) * 0.1 * dig;
      M.compose(v.set(p.x, p.y - dig * 0.12, p.z), q.setFromEuler(e.set(dig * 0.6, p.ry + yaw, 0, 'YXZ')), sc.setScalar(1.25));
      pigHeads.set(i, M);
    });
    pigHeads.done();
    // poules : tournent en rond et picorent ; elles sautent quand ça cogne
    for (const h of hens) {
      const a = time * h.speed + h.phase;
      const x = h.cx + Math.cos(a) * h.r;
      const z = h.cz + Math.sin(a) * h.r;
      const peck = Math.max(0, Math.sin(time * 4 + h.phase * 3)) ** 6;
      const hop = Math.max(0, Math.sin(time * 12 + h.phase)) * smoothEx * 0.25;
      M.compose(v.set(x, hop, z), q.setFromEuler(e.set(peck * 0.7, a + Math.PI, 0, 'YXZ')), sc.setScalar(1.3));
      henReps[h.rep].set(h.i, M);
    }
    henReps.forEach((r) => r.done());
    turntable.rotation.y = time * 0.25;
  }
  update(0, 0);

  return {
    background: 0x9a917f,
    fog: [40, 110],
    hemi: [0xfff4e0, 0x8a7458, 1.3],
    sun: [0xfff0d8, 2.3],
    sunPosition: [6, 20, 10],
    update,
  };
}
