// Le perron de l'Élysée, style carnaval : la cour d'honneur du palais, en papier mâché et
// carton peint. On se bat sur le gravier, sur le tapis rouge qui va du portail au perron,
// entre des cordons de velours. Autour : la façade du palais (colonnes, fronton « RF »,
// marquise de verre), le perron où les ministres posent pour la photo de famille, la Garde
// républicaine (qu'il ne faut pas faire rire), l'huissier, l'espace presse, les voitures
// officielles, les orangers en caisse, le portail sur la rue et les toits de Paris.
//
// Repère : la caméra télé regarde vers -z (le « fond » = le palais). Le portail est derrière
// la caméra télé (+z) : on le voit avec la caméra épaule.
// Le danger de l'arène (la meute de photographes) est dessiné par propsView.js avec
// buildPhotographer() et flashTexture().

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '../../game/arena.js';
import { papierMaterial } from '../papier.js';
import {
  seeded, shade, at, part, G, box, cyl, bake, createAtlas, paintText, paintBackground, paintBorder, FONTS,
  buildSky, cutout, cloudShape, flag, waveFlags,
} from './kit.js';
import { createCrowd, rowOfPeople, SKINS, HAIRS } from './crowd.js';

const H = ARENA_HALF_SIZE;

const C = {
  stone: 0xeae1cc,
  stoneLight: 0xf4eedf,
  stoneDark: 0xcfc3a8,
  slate: 0x56606f,
  glass: 0x34465c,
  curtain: 0xe6d3a6,
  gold: 0xd9b048,
  iron: 0x232a2e,
  red: 0xb8202a,
  green: 0x2f5a3c,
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
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (repeat !== 1) tex.repeat.set(repeat, repeat);
  return tex;
}
const texCache = {};

// Gravier de la cour : petits cailloux beiges et gris, traces de râteau
function gravelTexture() {
  return (texCache.gravel ??= canvasTex(1024, (ctx, s) => {
    const rnd = seeded(77);
    ctx.fillStyle = '#c4b596';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(250, 244, 228, 0.18)' : 'rgba(140, 125, 100, 0.1)';
      ctx.beginPath();
      ctx.ellipse(rnd() * s, rnd() * s, rnd.range(30, 110), rnd.range(20, 60), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    const cols = ['#b4a684', '#dcd2b8', '#a2957a', '#e4dcc6', '#988b70', '#c2b594', '#8a7e66'];
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.ellipse(rnd() * s, rnd() * s, rnd.range(1.5, 4.5), rnd.range(1.2, 3.2), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // traces de râteau (lignes droites)
    ctx.strokeStyle = 'rgba(120, 105, 80, 0.07)';
    ctx.lineWidth = 6;
    for (let y = 10; y < s; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y + rnd.range(-3, 3));
      ctx.lineTo(s, y + rnd.range(-3, 3));
      ctx.stroke();
    }
  }, 30));
}

// Tapis rouge : rouge profond, galon doré sur les bords, usure légère
function carpetTexture() {
  return (texCache.carpet ??= canvasTex(256, (ctx, s) => {
    const rnd = seeded(9);
    ctx.fillStyle = '#b3202a';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255, 120, 110, 0.07)' : 'rgba(60, 0, 10, 0.08)';
      ctx.fillRect(rnd() * s, rnd() * s, rnd.range(2, 10), rnd.range(1, 3));
    }
    for (const x of [s * 0.04, s * 0.96]) {
      ctx.fillStyle = '#d9b048';
      ctx.fillRect(x - s * 0.018, 0, s * 0.036, s);
      ctx.fillStyle = '#8a1820';
      ctx.fillRect(x + (x < s / 2 ? 1 : -1) * s * 0.03 - 1.5, 0, 3, s);
    }
  }));
}

// Pierre de taille : rangées de blocs (joints décalés) ; « rustic » = bossages marqués
function stoneTexture(rustic = false) {
  const key = rustic ? 'rustic' : 'stone';
  return (texCache[key] ??= canvasTex(512, (ctx, s) => {
    const rnd = seeded(rustic ? 5 : 3);
    ctx.fillStyle = '#ebe2cd';
    ctx.fillRect(0, 0, s, s);
    const rows = 8; // 8 rangées de 50 cm pour 4 m
    const rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? s / 8 : 0;
      for (let k = -1; k < 4; k++) {
        const x = off + (k * s) / 4;
        const c = new THREE.Color(0xebe2cd).offsetHSL(0, 0, rnd.range(-0.025, 0.02));
        ctx.fillStyle = `#${c.getHexString()}`;
        ctx.fillRect(x + 2, r * rh + 2, s / 4 - 4, rh - 4);
        if (!rustic) {
          ctx.fillStyle = 'rgba(150, 130, 100, 0.35)';
          ctx.fillRect(x, r * rh, 2, rh);
        }
      }
      ctx.fillStyle = rustic ? 'rgba(110, 95, 70, 0.55)' : 'rgba(150, 130, 100, 0.35)';
      ctx.fillRect(0, r * rh, s, rustic ? 6 : 2);
      if (rustic) {
        ctx.fillStyle = 'rgba(255, 255, 245, 0.35)';
        ctx.fillRect(0, r * rh + 6, s, 3);
      }
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = 'rgba(120, 100, 70, 0.05)';
      ctx.beginPath();
      ctx.ellipse(rnd() * s, rnd() * s, rnd.range(10, 50), rnd.range(6, 30), rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }));
}

// Mur de pierre : un plan avec la texture répétée (1 motif = 4 m)
function stonePlane(g, w, h, x, y, z, ry, rustic = false) {
  const tex = stoneTexture(rustic).clone();
  tex.needsUpdate = true;
  tex.repeat.set(w / 4, h / 4);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), papierMaterial(0xffffff, 'decor', { map: tex }));
  at(m, x, y + h / 2, z, ry);
  m.receiveShadow = true;
  g.add(m);
  return m;
}

// Lueur ronde (flash d'appareil photo) : blanc au centre, transparent au bord
export function flashTexture() {
  if (texCache.flash) return texCache.flash;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.45, 'rgba(220,240,255,0.35)');
  grad.addColorStop(1, 'rgba(220,240,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  // rayons
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 3;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(64 - Math.cos(a) * 62, 64 - Math.sin(a) * 62);
    ctx.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62);
    ctx.stroke();
  }
  texCache.flash = new THREE.CanvasTexture(c);
  texCache.flash.colorSpace = THREE.SRGBColorSpace;
  return texCache.flash;
}

// --- Petits personnages fixes (santons) -------------------------------------------
// Corps, tête à grosse tête, comme la foule, mais peints à la main et figés.
function santon(g, x, y, z, ry, { coat, trousers = coat, skin = SKINS[1], hair = HAIRS[0], s = 1 } = {}) {
  const p = at(new THREE.Group(), x, y, z, ry);
  p.scale.setScalar(s);
  g.add(p);
  for (const sx of [-0.11, 0.11]) {
    cyl(p, 0.085, 0.62, trousers, sx, 0, 0, { outline: 0.01 }, 7);
    p.add(at(part(G.box(0.15, 0.08, 0.26), 0x1a1614, { outline: 0.008 }), sx, 0.04, 0.05)); // chaussures
  }
  cyl(p, 0.27, 0.66, coat, 0, 0.58, 0, { outline: 0.014 }, 9, 0.22);
  p.add(at(part(G.sphere(0.3, 11, 8), skin, { outline: 0.014 }), 0, 1.56, 0));
  p.add(at(part(G.sphere(0.075, 6, 4), shade(skin, -0.04), { outline: 0.006 }), 0, 1.53, 0.29));
  for (const sx of [-0.11, 0.11]) p.add(at(part(G.sphere(0.036, 5, 3), 0x1c1410, { outline: 0 }), sx, 1.61, 0.26));
  const cap = at(part(new THREE.SphereGeometry(0.315, 11, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, { outline: 0.01 }), 0, 1.6, -0.03, 0, -0.45);
  p.add(cap);
  return p;
}
const arm = (p, side, color, rx = 0, rz = 0.15, len = 0.55) =>
  p.add(at(part(new THREE.CylinderGeometry(0.07, 0.075, len, 6).translate(0, -len / 2, 0), color, { outline: 0.01 }), side * 0.25, 1.18, 0, 0, rx, side * rz));

// Garde républicain en grande tenue : casque argent à crinière noire et plumet rouge, sabre
function guard(g, x, z, ry) {
  const p = santon(g, x, 0, z, ry, { coat: 0x1b2036, trousers: 0xf2efe6, hair: 0x1a1a1a });
  // bandes rouges du pantalon, baudriers blancs, épaulettes rouges
  for (const sx of [-0.11, 0.11]) p.add(at(part(G.box(0.03, 0.6, 0.03), 0xc8282e, { outline: 0 }), sx + Math.sign(sx) * 0.075, 0.31, 0));
  p.add(at(part(G.box(0.06, 0.8, 0.02), 0xf8f6ee, { outline: 0.004 }), 0, 0.95, 0.24, 0, 0, 0.55));
  p.add(at(part(G.box(0.06, 0.8, 0.02), 0xf8f6ee, { outline: 0.004 }), 0, 0.95, 0.24, 0, 0, -0.55));
  for (const sx of [-1, 1]) p.add(at(part(G.box(0.16, 0.06, 0.18), 0xd23a3a, { outline: 0.006 }), sx * 0.24, 1.2, 0));
  arm(p, -1, 0x1b2036, 0, 0.08);
  arm(p, 1, 0x1b2036, -0.5, 0.05);
  // gants blancs + sabre tenu droit devant l'épaule
  p.add(at(part(G.sphere(0.07, 6, 4), 0xffffff, { outline: 0.006 }), -0.3, 0.66, 0));
  p.add(at(part(G.sphere(0.07, 6, 4), 0xffffff, { outline: 0.006 }), 0.27, 0.74, 0.22));
  p.add(at(part(G.box(0.03, 1.1, 0.06), 0xdfe4ea, { outline: 0.006, kind: 'glossy' }), 0.27, 1.32, 0.26));
  p.add(at(part(G.box(0.16, 0.03, 0.06), C.gold, { outline: 0.004 }), 0.27, 0.8, 0.26));
  // casque, cimier doré, crinière, plumet
  p.add(at(part(new THREE.SphereGeometry(0.33, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), 0xdfe4ea, { outline: 0.012, kind: 'glossy' }), 0, 1.64, 0));
  p.add(at(part(G.box(0.07, 0.16, 0.5), C.gold, { outline: 0.006 }), 0, 1.98, -0.02));
  const mane = at(part(new THREE.ConeGeometry(0.11, 0.9, 6), 0x161412, { outline: 0.008, kind: 'drape' }), 0, 1.7, -0.38, 0, -0.35);
  p.add(mane);
  p.add(at(part(G.cyl(0.04, 0.07, 0.42, 6), 0xd8262e, { outline: 0.006 }), 0.24, 2.02, 0.02, 0, 0, -0.2));
  p.add(at(part(G.box(0.62, 0.05, 0.1), 0xdfe4ea, { outline: 0.004, kind: 'glossy' }), 0, 1.66, 0.25)); // visière
  return p;
}

// L'huissier : habit noir, chaîne argentée sur la poitrine
function usher(g, x, y, z, ry) {
  const p = santon(g, x, y, z, ry, { coat: 0x15161a, trousers: 0x15161a, hair: 0x9a9a9a });
  arm(p, -1, 0x15161a);
  arm(p, 1, 0x15161a);
  p.add(at(part(G.box(0.16, 0.45, 0.02), 0xffffff, { outline: 0.004 }), 0, 0.95, 0.24)); // plastron
  p.add(at(part(G.torus(0.2, 0.025, 4, 14, Math.PI), 0xd8dde4, { outline: 0, kind: 'glossy' }), 0, 1.15, 0.25, 0, 0, Math.PI));
  p.add(at(part(G.cyl(0.07, 0.07, 0.03, 10), C.gold, { outline: 0.004 }), 0, 0.93, 0.26, 0, Math.PI / 2));
  // basques de l'habit
  for (const sx of [-1, 1]) p.add(at(part(G.box(0.14, 0.5, 0.04), 0x15161a, { outline: 0.006 }), sx * 0.1, 0.42, -0.22, 0, 0.12));
}

// Photographe (le danger de l'arène) : gilet à poches, appareil devant le visage, gros flash.
// Face vers +z. Renvoie un groupe peint (à fusionner avec bake) et la place du flash.
const PHOTOGRAPHER_LOOKS = [
  { coat: 0xc8b48a, trousers: 0x3b5a8a, hair: 0x4a3020, skin: SKINS[0] },
  { coat: 0x2f2f3a, trousers: 0x4a4a52, hair: 0x9a9a9a, skin: SKINS[3] },
  { coat: 0xc8413b, trousers: 0x2f3a4a, hair: 0x1a1a1a, skin: SKINS[5], capColor: 0x2f2f3a },
  { coat: 0x6b7a4a, trousers: 0x3a3226, hair: 0xd8b070, skin: SKINS[6], capColor: 0xe6e0d0 },
];
export const PHOTOGRAPHER_FLASH = new THREE.Vector3(0, 1.84, 0.48);
export function buildPhotographer(variant = 0) {
  const look = PHOTOGRAPHER_LOOKS[variant % PHOTOGRAPHER_LOOKS.length];
  const root = new THREE.Group();
  const p = santon(root, 0, 0, 0, 0, look);
  // poches du gilet, badge presse
  for (const [sx, y] of [[-0.12, 0.82], [0.12, 0.82], [-0.12, 1.0], [0.12, 1.0]]) p.add(at(part(G.box(0.1, 0.09, 0.03), shade(look.coat, -0.08), { outline: 0.004 }), sx, y, 0.255));
  p.add(at(part(G.box(0.1, 0.13, 0.02), 0xffffff, { outline: 0.004 }), 0.14, 1.12, 0.24, 0, 0, 0.15));
  if (look.capColor) {
    p.add(at(part(new THREE.SphereGeometry(0.32, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.42), look.capColor, { outline: 0.01 }), 0, 1.66, 0));
    p.add(at(part(G.box(0.34, 0.03, 0.24), look.capColor, { outline: 0.006 }), 0, 1.76, 0.28, 0, -0.15));
  }
  // bras levés vers l'appareil
  for (const side of [-1, 1]) p.add(at(part(new THREE.CylinderGeometry(0.07, 0.075, 0.5, 6).translate(0, -0.25, 0), look.coat, { outline: 0.01 }), side * 0.25, 1.2, 0, 0, -1.25, side * -0.35));
  // appareil : boîtier, objectif, poignée du flash, flash (sa face blanche brille)
  p.add(at(part(G.box(0.32, 0.2, 0.16), 0x1d1f22, { outline: 0.01 }), 0, 1.54, 0.42));
  p.add(at(part(G.cyl(0.075, 0.085, 0.2, 10), 0x2c2f33, { outline: 0.008 }), 0.03, 1.53, 0.58, 0, Math.PI / 2));
  p.add(at(part(G.cyl(0.06, 0.06, 0.02, 10), 0x6a8aa8, { outline: 0, kind: 'glossy' }), 0.03, 1.53, 0.69, 0, Math.PI / 2));
  p.add(at(part(G.box(0.05, 0.16, 0.05), 0x1d1f22, { outline: 0.006 }), 0, 1.7, 0.44));
  p.add(at(part(G.box(0.16, 0.1, 0.12), 0x1d1f22, { outline: 0.008 }), 0, 1.82, 0.44));
  p.add(at(part(G.box(0.13, 0.07, 0.01), 0xfffbe8, { kind: 'glow', outline: 0 }), 0, 1.82, 0.505));
  // sac en bandoulière
  p.add(at(part(G.box(0.26, 0.2, 0.1), 0x3a3226, { outline: 0.008 }), -0.3, 0.72, -0.05));
  return root;
}

// --- Pièces du décor ----------------------------------------------------------------

// Fenêtre du rez-de-chaussée : grande porte-fenêtre cintrée, rideaux, clé de voûte
function archWindow(g, x, y, w = 1.5, h = 3.0) {
  box(g, w, h, 0.06, C.glass, x, y, 0.02, 0, { kind: 'glossy', outline: 0 });
  g.add(at(part(new THREE.CircleGeometry(w / 2, 14, 0, Math.PI), C.glass, { kind: 'glossy', outline: 0 }), x, y + h, 0.05));
  for (const sx of [-1, 1]) {
    box(g, 0.24, h - 0.2, 0.04, C.curtain, x + sx * (w / 2 - 0.16), y + 0.1, 0.06, 0, { kind: 'drape', outline: 0 });
    box(g, 0.14, h + 0.1, 0.14, C.stoneLight, x + sx * (w / 2 + 0.07), y - 0.05, 0.07, 0, { outline: 0.01 });
  }
  box(g, 0.05, h, 0.05, 0xf4f0e6, x, y, 0.07, 0, { outline: 0 }); // croisillon
  box(g, w, 0.05, 0.05, 0xf4f0e6, x, y + h * 0.62, 0.07, 0, { outline: 0 });
  g.add(at(part(G.torus(w / 2 + 0.07, 0.08, 4, 14, Math.PI), C.stoneLight, { outline: 0.01 }), x, y + h, 0.08));
  box(g, 0.32, 0.42, 0.2, C.stoneLight, x, y + h + w / 2 - 0.12, 0.1, 0, { outline: 0.01 }); // clé de voûte
  box(g, w + 0.4, 0.12, 0.24, C.stoneDark, x, y - 0.12, 0.1, 0, { outline: 0.01 }); // appui
}

// Fenêtre de l'étage : droite, petit balcon de pierre, fronton triangulaire ou bandeau
function upperWindow(g, x, y, pediment, w = 1.35, h = 2.5) {
  box(g, w, h, 0.06, C.glass, x, y, 0.02, 0, { kind: 'glossy', outline: 0 });
  for (const sx of [-1, 1]) {
    box(g, 0.22, h - 0.15, 0.04, C.curtain, x + sx * (w / 2 - 0.15), y + 0.08, 0.06, 0, { kind: 'drape', outline: 0 });
    box(g, 0.14, h + 0.14, 0.14, C.stoneLight, x + sx * (w / 2 + 0.07), y - 0.02, 0.07, 0, { outline: 0.01 });
  }
  box(g, 0.05, h, 0.05, 0xf4f0e6, x, y, 0.07, 0, { outline: 0 });
  box(g, w + 0.3, 0.14, 0.18, C.stoneLight, x, y + h, 0.09, 0, { outline: 0.01 });
  if (pediment) {
    const tri = at(part(cutout([[-(w / 2 + 0.3), 0], [w / 2 + 0.3, 0], [0, 0.5]], 0.2), C.stoneLight, { outline: 0.012 }), x, y + h + 0.14, 0.12);
    g.add(tri);
  } else {
    box(g, w + 0.5, 0.18, 0.24, C.stoneLight, x, y + h + 0.16, 0.11, 0, { outline: 0.01 });
  }
  // balcon : dalle + balustres
  box(g, w + 0.5, 0.12, 0.42, C.stoneDark, x, y - 0.12, 0.2, 0, { outline: 0.01 });
  for (let k = 0; k < 5; k++) cyl(g, 0.055, 0.42, C.stoneLight, x - w / 2 + (w * k) / 4, y, 0.32, { outline: 0.006 }, 6, 0.04);
  box(g, w + 0.4, 0.07, 0.14, C.stoneLight, x, y + 0.42, 0.32, 0, { outline: 0.008 });
}

// Balustrade de pierre (le long d'un toit ou d'un balcon), face +z, centrée en x
function balustrade(g, W, y, z, spacing = 0.34) {
  box(g, W, 0.14, 0.5, C.stoneLight, 0, y, z, 0, { outline: 0.012 });
  const n = Math.floor(W / spacing);
  for (let k = 0; k <= n; k++) {
    const x = -W / 2 + (W * k) / n;
    if (k % 9 === 0) box(g, 0.34, 0.74, 0.42, C.stoneLight, x, y + 0.14, z, 0, { outline: 0.01 });
    else cyl(g, 0.075, 0.6, C.stoneLight, x, y + 0.14, z, { outline: 0.006 }, 6, 0.055);
  }
  box(g, W + 0.1, 0.12, 0.46, C.stoneLight, 0, y + 0.74, z, 0, { outline: 0.012 });
}

// Toit d'ardoise à la Mansart (W de long, face +z), avec lucarnes et cheminées
function mansard(g, W, y, rnd, { depth = 7, roofH = 4.2, dormers = 0, chimneys = 2 } = {}) {
  const geo = cutout([[-depth / 2, 0], [depth / 2, 0], [depth / 2 - 1.8, roofH], [-depth / 2 + 1.8, roofH]], W);
  geo.rotateY(Math.PI / 2);
  g.add(at(part(geo, C.slate, { outline: 0.04 }), 0, y, -depth / 2 - 0.1));
  // lucarnes sur la pente avant
  for (let k = 0; k < dormers; k++) {
    const x = -W / 2 + (W * (k + 0.5)) / dormers;
    const d = at(new THREE.Group(), x, y + roofH * 0.32, -0.75, 0, -0.42);
    g.add(d);
    box(d, 1.1, 1.3, 0.9, C.stoneLight, 0, 0, -0.3, 0, { outline: 0.012 });
    box(d, 0.7, 0.9, 0.04, C.glass, 0, 0.15, 0.16, 0, { kind: 'glossy', outline: 0 });
    d.add(at(part(G.torus(0.42, 0.08, 4, 10, Math.PI), C.stoneLight, { outline: 0.008 }), 0, 1.15, 0.12));
    d.add(at(part(cutout([[-0.65, 0], [0.65, 0], [0, 0.5]], 1.0), C.slate, { outline: 0.01 }), 0, 1.3, -0.3));
  }
  // faîtage en zinc
  box(g, W, 0.12, 3.4, 0x7d8794, 0, y + roofH, -depth / 2 - 0.1, 0, { outline: 0.012 });
  for (let k = 0; k < chimneys; k++) {
    const x = -W / 2 + (W * (k + 0.5)) / chimneys + rnd.range(-1, 1);
    box(g, 1.6, 2.0, 0.8, C.stoneDark, x, y + roofH - 0.2, -depth / 2 - 0.1, 0, { outline: 0.014 });
    box(g, 1.8, 0.16, 1.0, C.stone, x, y + roofH + 1.8, -depth / 2 - 0.1, 0, { outline: 0.01 });
    for (let j = 0; j < 3; j++) cyl(g, 0.12, 0.4, 0xb8582f, x - 0.5 + j * 0.5, y + roofH + 1.96, -depth / 2 - 0.1, { outline: 0.006 }, 6);
  }
}

// Une aile du palais (face +z, centrée en x) : pierre, fenêtres, corniche, balustrade, toit
function facade(g, rnd, W, bays, { h1 = 5.4, h2 = 4.8, skip = [], roof = {} } = {}) {
  stonePlane(g, W, h1, 0, 0, 0, 0, true);
  stonePlane(g, W, h2, 0, h1, 0, 0);
  box(g, W + 0.1, 0.5, 0.3, C.stoneDark, 0, 0, 0.08, 0, { outline: 0.012 }); // soubassement
  box(g, W + 0.1, 0.3, 0.32, C.stoneLight, 0, h1 - 0.15, 0.12, 0, { outline: 0.012 }); // bandeau
  box(g, W + 0.4, 0.42, 0.75, C.stoneLight, 0, h1 + h2, 0.3, 0, { outline: 0.014 }); // corniche
  box(g, W + 0.2, 0.22, 0.5, C.stone, 0, h1 + h2 - 0.22, 0.2, 0, { outline: 0.01 });
  const bw = W / bays;
  for (let i = 0; i <= bays; i++) box(g, 0.42, h1 + h2 - 0.4, 0.14, C.stoneLight, -W / 2 + i * bw, 0.5, 0.07, 0, { outline: 0.01 }); // pilastres
  for (let i = 0; i < bays; i++) {
    if (skip.includes(i)) continue;
    const x = -W / 2 + (i + 0.5) * bw;
    archWindow(g, x, 0.75, 1.5, Math.min(3.0, h1 - 2.0));
    upperWindow(g, x, h1 + 0.55, i % 2 === 0, 1.35, Math.min(2.5, h2 - 1.7));
  }
  balustrade(g, W, h1 + h2 + 0.42, 0.25);
  mansard(g, W, h1 + h2 + 0.42, rnd, roof);
}

// Colonne de pierre (base, fût, chapiteau), posée en (x, y, z), haute de h
function column(g, x, y, z, h, r = 0.3) {
  box(g, r * 2.6, 0.3, r * 2.6, C.stoneDark, x, y, z, 0, { outline: 0.01 });
  cyl(g, r * 1.15, 0.2, C.stoneLight, x, y + 0.3, z, { outline: 0.008 }, 12);
  cyl(g, r, h - 1.0, C.stoneLight, x, y + 0.5, z, { outline: 0.012 }, 12, r * 0.88);
  cyl(g, r * 0.95, 0.22, C.stoneLight, x, y + h - 0.5, z, { outline: 0.008 }, 12, r * 1.25);
  box(g, r * 2.8, 0.28, r * 2.8, C.stoneLight, x, y + h - 0.28, z, 0, { outline: 0.01 });
  for (const sx of [-1, 1]) g.add(at(part(G.cyl(0.12, 0.12, r * 2.6, 8), C.stoneLight, { outline: 0.006 }), x + sx * r * 1.05, y + h - 0.4, z + r * 1.1, 0, Math.PI / 2)); // volutes
}

// Oranger dans sa caisse de Versailles
function orangeTree(g, x, z, rnd) {
  const t = at(new THREE.Group(), x, 0, z, rnd() * 0.3);
  g.add(t);
  box(t, 1.1, 0.95, 1.1, 0x2f5a3c, 0, 0.12, 0, 0, { outline: 0.012 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    box(t, 0.14, 1.25, 0.14, 0xf2efe6, sx * 0.55, 0, sz * 0.55, 0, { outline: 0.008 });
    t.add(at(part(G.sphere(0.1, 8, 6), C.gold, { outline: 0.006 }), sx * 0.55, 1.32, sz * 0.55));
  }
  cyl(t, 0.09, 1.3, 0x6e4826, 0, 1.0, 0, { outline: 0.008 }, 6);
  const crown = at(part(new THREE.IcosahedronGeometry(0.95, 1), 0x3f7a34, { outline: 0.03 }), 0, 2.85, 0, rnd() * 3);
  t.add(crown);
  for (let k = 0; k < 7; k++) {
    const a = rnd() * Math.PI * 2;
    const b = rnd.range(-0.6, 0.7);
    t.add(at(part(G.sphere(0.12, 6, 4), 0xf08a1c, { outline: 0.006 }), Math.cos(a) * Math.cos(b) * 0.92, 2.85 + Math.sin(b) * 0.85, Math.sin(a) * Math.cos(b) * 0.92));
  }
}

// Grand lampadaire à trois lanternes
function candelabra(g, x, z) {
  const l = at(new THREE.Group(), x, 0, z);
  g.add(l);
  cyl(l, 0.32, 0.9, 0x1f2a26, 0, 0, 0, { outline: 0.012 }, 8, 0.2);
  cyl(l, 0.1, 3.6, 0x1f2a26, 0, 0.9, 0, { outline: 0.01 }, 8, 0.07);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const ax = Math.cos(a) * 0.7;
    const az = Math.sin(a) * 0.7;
    l.add(at(part(G.box(1.4, 0.06, 0.06), 0x1f2a26, { outline: 0.006 }), ax / 2, 4.1, az / 2, -a));
    cyl(l, 0.14, 0.5, 0xfff0b8, ax, 4.15, az, { kind: 'glow', outline: 0.012 }, 6, 0.2);
    l.add(at(part(G.cone(0.26, 0.24, 6), 0x1f2a26, { outline: 0.008 }), ax, 4.78, az));
  }
  l.add(at(part(G.cone(0.14, 0.5, 8), C.gold, { outline: 0.008 }), 0, 4.75, 0));
}

// Voiture officielle (berline noire, petits drapeaux tricolores sur les ailes), face +z
function officialCar(g, x, z, ry) {
  const c = at(new THREE.Group(), x, 0, z, ry);
  g.add(c);
  box(c, 1.85, 0.62, 4.7, 0x14161b, 0, 0.3, 0, 0, { kind: 'glossy', outline: 0.016 });
  box(c, 1.62, 0.55, 2.5, 0x14161b, 0, 0.92, -0.3, 0, { kind: 'glossy', outline: 0.014 });
  for (const sx of [-1, 1]) box(c, 0.02, 0.4, 2.2, 0x3a4a5e, sx * 0.82, 0.98, -0.3, 0, { kind: 'glossy', outline: 0 });
  box(c, 1.45, 0.42, 0.02, 0x3a4a5e, 0, 0.98, 0.96, 0, { kind: 'glossy', outline: 0 });
  box(c, 1.2, 0.2, 0.04, 0xcfd6dc, 0, 0.48, 2.36, 0, { kind: 'glossy', outline: 0.006 }); // calandre
  for (const sx of [-0.62, 0.62]) c.add(at(part(G.cyl(0.13, 0.13, 0.04, 10), 0xfff6d8, { kind: 'glow', outline: 0.006 }), sx, 0.62, 2.36, 0, Math.PI / 2));
  for (const [sx, sz] of [[-1, 1.5], [1, 1.5], [-1, -1.5], [1, -1.5]]) c.add(at(part(G.cyl(0.36, 0.36, 0.26, 12), 0x1a1a1a, { outline: 0.01 }), sx * 0.88, 0.36, sz, 0, 0, Math.PI / 2));
  // fanions tricolores
  for (const sx of [-0.8, 0.8]) {
    c.add(at(part(G.cyl(0.012, 0.012, 0.45, 4), 0xcfd6dc, { outline: 0 }), sx, 1.12, 2.1));
    ['#2a4fa8', '#f3efe4', '#d23a3a'].forEach((col, k) => c.add(at(part(G.box(0.1, 0.18, 0.01), new THREE.Color(col).getHex(), { kind: 'drape', outline: 0.003 }), sx + 0.05 + k * 0.1, 1.24, 2.1)));
  }
}

// Cordon de velours rouge entre deux potelets dorés (de a à b)
function velvetRope(g, a, b, posts) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const n = Math.max(1, Math.round(len / posts));
  const ang = Math.atan2(dx, dz);
  for (let k = 0; k <= n; k++) {
    const x = a.x + (dx * k) / n;
    const z = a.z + (dz * k) / n;
    cyl(g, 0.17, 0.06, C.gold, x, 0, z, { outline: 0.006, kind: 'glossy' }, 10);
    cyl(g, 0.04, 0.86, C.gold, x, 0.06, z, { outline: 0.006, kind: 'glossy' }, 6);
    g.add(at(part(G.sphere(0.07, 8, 6), C.gold, { outline: 0.006, kind: 'glossy' }), x, 0.95, z));
    if (k < n) {
      // le cordon pend un peu : 3 morceaux
      const seg = len / n;
      for (let j = 0; j < 3; j++) {
        const t0 = j / 3;
        const t1 = (j + 1) / 3;
        const y0 = 0.86 - 0.22 * 4 * t0 * (1 - t0);
        const y1 = 0.86 - 0.22 * 4 * t1 * (1 - t1);
        const mx = x + (dx / n) * (t0 + t1) / 2;
        const mz = z + (dz / n) * (t0 + t1) / 2;
        const sl = seg / 3;
        const piece = at(part(new THREE.CylinderGeometry(0.035, 0.035, Math.hypot(sl, y1 - y0) + 0.02, 5), C.red, { outline: 0.004, kind: 'drape' }), mx, (y0 + y1) / 2, mz, ang, Math.PI / 2 + Math.atan2(y0 - y1, sl));
        g.add(piece);
      }
    }
  }
}

// Escabeau de photographe
function ladder(g, x, z, ry, h = 0.9) {
  const l = at(new THREE.Group(), x, 0, z, ry);
  g.add(l);
  for (const sx of [-0.25, 0.25]) {
    l.add(at(part(G.box(0.05, h + 0.2, 0.05), 0xb8c0c8, { outline: 0.006 }), sx, (h + 0.2) / 2, 0.2, 0, -0.22));
    l.add(at(part(G.box(0.05, h + 0.2, 0.05), 0xb8c0c8, { outline: 0.006 }), sx, (h + 0.2) / 2, -0.2, 0, 0.22));
  }
  for (let k = 1; k <= 2; k++) box(l, 0.55, 0.04, 0.2, 0xb8c0c8, 0, (h * k) / 3, 0.2 - (0.2 * k) / 3 + 0.02, 0, { outline: 0.004 });
  box(l, 0.6, 0.05, 0.36, 0xd23a3a, 0, h, 0, 0, { outline: 0.006 });
}

// Caméra de télé sur trépied (face +z)
function tvCamera(g, x, z, ry) {
  const c = at(new THREE.Group(), x, 0, z, ry);
  g.add(c);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    c.add(at(part(G.box(0.04, 1.5, 0.04), 0x2a2d32, { outline: 0.004 }), Math.sin(a) * 0.3, 0.72, Math.cos(a) * 0.3, a, 0.22));
  }
  box(c, 0.32, 0.38, 0.62, 0x2a2d32, 0, 1.45, 0, 0, { outline: 0.01 });
  c.add(at(part(G.cyl(0.11, 0.13, 0.36, 10), 0x1a1c20, { outline: 0.008 }), 0, 1.64, 0.45, 0, Math.PI / 2));
  box(c, 0.08, 0.06, 0.24, 0xd23a3a, 0.12, 1.86, 0, 0, { kind: 'glow', outline: 0 }); // voyant
  c.add(at(part(G.box(0.3, 0.22, 0.02), 0xe6e0d0, { outline: 0.004 }), 0, 1.5, -0.32));
}

// Panneau peint (enseigne) : fond, bord, texte (et sous-titre)
function signBoard(atlas, w, h, bg, text, color, { sub = null, subColor = color, ppm = 80, font = FONTS.paint } = {}) {
  return atlas.sign(w, h, (ctx, cw, ch) => {
    paintBackground(ctx, cw, ch, bg, { strokes: 30, amount: 0.05, seed: text.length * 3 });
    paintBorder(ctx, cw, ch, '#2a1a14', 0.05);
    paintText(ctx, text, cw / 2, ch * (sub ? 0.38 : 0.52), ch * (sub ? 0.36 : 0.6), color, { maxWidth: cw * 0.88, font });
    if (sub) paintText(ctx, sub, cw / 2, ch * 0.74, ch * 0.2, subColor, { font: FONTS.chalk, weight: '700', maxWidth: cw * 0.9 });
  }, ppm);
}
// Panneau sur pied (chevalet ou poteau), face +z
function standingSign(g, atlas, x, z, ry, w, h, bg, text, color, opts = {}) {
  const s = at(new THREE.Group(), x, 0, z, ry);
  g.add(s);
  const top = opts.top ?? 1.9;
  for (const sx of [-w / 2 + 0.12, w / 2 - 0.12]) s.add(at(part(G.box(0.06, top, 0.06), opts.post ?? 0x1f2a26, { outline: 0.006 }), sx, top / 2, -0.06));
  box(s, w + 0.08, h + 0.08, 0.05, opts.post ?? 0x1f2a26, 0, top - h - 0.04, -0.03, 0, { outline: 0.008 });
  s.add(at(signBoard(atlas, w, h, bg, text, color, opts), 0, top - h / 2, 0.005));
}

// Toits de Paris (silhouette découpée) : immeubles à toit mansardé et cheminées
function rooftopShape(w, rnd) {
  const pts = [[-w / 2, -2]];
  let x = -w / 2;
  while (x < w / 2) {
    const bw = Math.min(rnd.range(6, 12), w / 2 - x);
    const h = rnd.range(14, 22);
    pts.push([x, h - 3]);
    pts.push([x + 0.8, h]);
    const nChim = rnd.int(1, 3);
    for (let k = 0; k < nChim; k++) {
      const cx = x + 1 + (bw - 2) * ((k + 0.5) / nChim);
      pts.push([cx - 0.5, h], [cx - 0.5, h + 1.6], [cx + 0.5, h + 1.6], [cx + 0.5, h]);
    }
    pts.push([x + bw - 0.8, h]);
    pts.push([x + bw, h - 3]);
    x += bw;
  }
  pts.push([w / 2, -2]);
  return pts;
}

// La tour Eiffel au loin (silhouette)
function eiffelShape() {
  return [
    [-6, 0], [-4.4, 0], [-2.4, 5.5], [2.4, 5.5], [4.4, 0], [6, 0], [3.4, 6.5], [2.5, 7.2], [1.6, 13], [2.1, 13], [2.1, 13.8], [1.3, 13.8],
    [0.7, 22], [0.35, 26], [0.15, 29], [-0.15, 29], [-0.35, 26], [-0.7, 22], [-1.3, 13.8], [-2.1, 13.8], [-2.1, 13], [-1.6, 13], [-2.5, 7.2], [-3.4, 6.5],
  ];
}

// --- L'arène ----------------------------------------------------------------------

export function buildElysee(group) {
  const rnd = seeded(1958);
  const atlas = createAtlas(2048);
  const near = new THREE.Group();
  const far = new THREE.Group();
  near.name = 'près';
  far.name = 'loin';
  group.add(near, far);
  const flags = [];

  // Ciel, nuages, toits de Paris, tour Eiffel, arbres du parc
  buildSky(group, [[0, 0xeef3f2], [0.08, 0xcfe4f2], [0.35, 0x9cc8ea], [1, 0x6aa4dc]]);
  const backdrop = new THREE.Group();
  backdrop.name = 'fond';
  group.add(backdrop);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rnd.range(-0.12, 0.12);
    const r = i % 2 ? 72 : 82;
    const roofs = at(part(cutout(rooftopShape(r * 0.72, rnd), 0.4), i % 2 ? 0xd9cfba : 0x8a94a2, { kind: 'cardboard', outline: 0.15 }), Math.sin(a) * r, -1, Math.cos(a) * r, a + Math.PI);
    backdrop.add(roofs);
  }
  backdrop.add(at(part(cutout(eiffelShape(), 0.5), 0x7a5a3e, { kind: 'cardboard', outline: 0.12 }), 52, -1, -95, -0.5));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rnd.range(-0.2, 0.2);
    const r = rnd.range(95, 115);
    backdrop.add(at(part(cutout(cloudShape(rnd.range(10, 18), rnd.range(3.5, 6), 4 + (i % 3), rnd), 0.5), 0xfbf8f0, { kind: 'cardboard', outline: 0.15 }), Math.sin(a) * r, rnd.range(26, 44), Math.cos(a) * r, a + Math.PI));
  }
  bake(backdrop, { wobble: 0.6, wobbleFreq: 0.08 });
  // arbres du parc, derrière le palais (on voit leurs cimes au-dessus du toit)
  const greens = [0x4f8a3a, 0x5f9a44, 0x3f7a34, 0x6aa84c];
  for (let i = 0; i < 9; i++) {
    const x = -32 + i * 8 + rnd.range(-2, 2);
    const z = rnd.range(-34, -42);
    const t = at(new THREE.Group(), x, 0, z);
    far.add(t);
    cyl(t, 0.6, 14, 0x6f6a52, 0, 0, 0, { outline: 0.03 }, 8, 0.4);
    for (let k = 0; k < 6; k++) {
      const a = rnd() * Math.PI * 2;
      const r = rnd.range(0.5, 3.4);
      const blob = at(part(new THREE.IcosahedronGeometry(rnd.range(2.6, 3.6), 1), greens[(i + k) % 4], { outline: 0.06 }), Math.cos(a) * r, rnd.range(15, 19.5), Math.sin(a) * r, rnd() * 3);
      blob.scale.set(1, 0.8, 1);
      t.add(blob);
    }
  }

  // Sols : gravier partout, tapis rouge du portail au perron
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), papierMaterial(0xffffff, 'decor', { map: gravelTexture() }));
  ground.material.map.repeat.set(40, 40);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  const carpetLen = 34.5;
  const carpetTex = carpetTexture().clone();
  carpetTex.needsUpdate = true;
  carpetTex.repeat.set(1, carpetLen / 3.2);
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(3.2, carpetLen), papierMaterial(0xffffff, 'cardboard', { map: carpetTex }));
  carpet.rotation.x = -Math.PI / 2;
  at(carpet, 0, 0.012, -15.3 + carpetLen / 2, 0, -Math.PI / 2);
  carpet.receiveShadow = true;
  group.add(carpet);

  // dallage de pierre au pied des façades (il encadre le gravier)
  for (const [x, z, w, dd] of [[0, -19.8, 44, 2.4], [-20.4, -1, 2.4, 40], [20.4, -1, 2.4, 40], [0, 18.2, 44, 2.4]]) {
    const tex = stoneTexture().clone();
    tex.needsUpdate = true;
    tex.repeat.set(w / 2, dd / 2);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, dd), papierMaterial(0xffffff, 'decor', { map: tex }));
    at(m, x, 0.008, z, 0, -Math.PI / 2);
    m.receiveShadow = true;
    group.add(m);
  }

  // --- Le bord de l'aire de combat : cordons de velours sur potelets dorés ---
  const d = H + 0.9;
  velvetRope(near, { x: -d, z: -d }, { x: d, z: -d }, 2.4);
  velvetRope(near, { x: -d, z: d }, { x: -1.9, z: d }, 2.2);
  velvetRope(near, { x: 1.9, z: d }, { x: d, z: d }, 2.2);
  velvetRope(near, { x: -d, z: -d }, { x: -d, z: d }, 2.4);
  velvetRope(near, { x: d, z: -d }, { x: d, z: d }, 2.4);

  // --- Le palais (fond) : deux corps, l'avant-corps central, le perron, la marquise ---
  const FZ = -21; // plan de la façade
  const h1 = 5.6;
  const h2 = 5.0;
  for (const side of [-1, 1]) {
    const wing = at(new THREE.Group(), side * 13.6, 0, FZ);
    far.add(wing);
    facade(wing, rnd, 16.8, 5, { h1, h2, roof: { dormers: 5, chimneys: 2 } });
  }
  // avant-corps central (s'avance de 1,6 m)
  const AZ = FZ + 1.6;
  const center = at(new THREE.Group(), 0, 0, AZ);
  far.add(center);
  stonePlane(center, 10.4, h1, 0, 0, 0, 0, true);
  stonePlane(center, 10.4, h2 + 0.6, 0, h1, 0, 0);
  for (const sx of [-1, 1]) {
    stonePlane(center, 1.6, h1, sx * 5.2, 0, -0.8, sx * Math.PI / 2, true);
    stonePlane(center, 1.6, h2 + 0.6, sx * 5.2, h1, -0.8, sx * Math.PI / 2);
  }
  box(center, 10.5, 0.5, 0.3, C.stoneDark, 0, 0, 0.08, 0, { outline: 0.012 });
  box(center, 10.8, 0.45, 0.85, C.stoneLight, 0, h1 + h2 + 0.6, 0.3, 0, { outline: 0.014 });
  for (const x of [-3.4, 3.4]) {
    archWindow(center, x, 0.75 + 0.85, 1.5, 2.6);
    upperWindow(center, x, h1 + 0.55, true, 1.4, 2.7);
  }
  upperWindow(center, 0, h1 + 0.55, false, 1.6, 2.9);
  // la porte (vitrée, cadre doré)
  box(center, 2.3, 3.2, 0.06, C.glass, 0, 0.85, 0.02, 0, { kind: 'glossy', outline: 0 });
  center.add(at(part(new THREE.CircleGeometry(1.15, 14, 0, Math.PI), C.glass, { kind: 'glossy', outline: 0 }), 0, 4.05, 0.05));
  for (const sx of [-1, 1]) box(center, 0.1, 3.2, 0.08, C.gold, sx * 1.15, 0.85, 0.06, 0, { outline: 0.006 });
  box(center, 0.06, 3.2, 0.08, C.gold, 0, 0.85, 0.06, 0, { outline: 0 });
  center.add(at(part(G.torus(1.2, 0.09, 4, 16, Math.PI), C.stoneLight, { outline: 0.01 }), 0, 4.05, 0.08));
  // fronton triangulaire avec « RF » doré
  const pedY = h1 + h2 + 1.05;
  center.add(at(part(cutout([[-5.6, 0], [5.6, 0], [0, 2.5]], 0.9), C.stoneLight, { outline: 0.025 }), 0, pedY, 0.25));
  center.add(at(part(cutout([[-4.6, 0.25], [4.6, 0.25], [0, 1.95]], 0.2), C.stone, { outline: 0.01 }), 0, pedY, 0.72));
  const rf = atlas.sign(1.8, 1.0, (ctx, w, h) => {
    ctx.fillStyle = '#e6dcc6';
    ctx.fillRect(0, 0, w, h);
    paintText(ctx, 'RF', w / 2, h * 0.55, h * 0.78, '#d9b048', { font: FONTS.serif, weight: '700', outline: '#7a5a1a', outlineWidth: h * 0.03 });
  }, 110);
  center.add(at(rf, 0, pedY + 0.82, 0.84));
  // toit de l'avant-corps, mât et drapeaux
  mansard(center, 10.4, h1 + h2 + 1.05, rnd, { depth: 7, roofH: 4.8, dormers: 0, chimneys: 0 });
  cyl(center, 0.06, 4.5, 0xd8c070, 0, h1 + h2 + 3.4, -1.5, { outline: 0.01 }, 6);
  flag(flags, center, -0.2, h1 + h2 + 7.4, -1.5, 0.2, 2.4);
  flag(flags, center, 0.6, h1 + h2 + 6.2, -1.5, -0.5, 1.8, true);
  // colonnes du rez-de-chaussée (sur le palier) et balcon au-dessus
  const PY = 0.85; // hauteur du palier
  for (const x of [-4.4, -1.9, 1.9, 4.4]) column(center, x, PY, 1.0, h1 - PY - 0.1, 0.3);
  box(center, 10.4, 0.3, 1.6, C.stoneLight, 0, h1 - 0.1, 0.8, 0, { outline: 0.012 });
  const balcony = at(new THREE.Group(), 0, 0, 1.4);
  center.add(balcony);
  balustrade(balcony, 10.2, h1 + 0.2, 0.05, 0.3);
  // la marquise de verre au-dessus de la porte
  const mq = at(new THREE.Group(), 0, 4.1, 0.1);
  center.add(mq);
  mq.add(at(part(G.box(3.2, 0.05, 2.9), 0xcfe6f2, { kind: 'glossy', outline: 0.01 }), 0, 0.15, 1.45, 0, 0.12));
  for (const sx of [-1.6, -0.53, 0.53, 1.6]) mq.add(at(part(G.box(0.05, 0.08, 2.95), C.iron, { outline: 0.004 }), sx, 0.2, 1.45, 0, 0.12));
  mq.add(at(part(G.box(3.3, 0.22, 0.06), C.iron, { outline: 0.006 }), 0, -0.05, 2.9));
  for (let k = 0; k < 8; k++) mq.add(at(part(G.cone(0.04, 0.16, 4), C.gold, { outline: 0 }), -1.55 + k * 0.443, -0.22, 2.9, 0, Math.PI));
  for (const sx of [-1.5, 1.5]) mq.add(at(part(G.torus(1.1, 0.04, 4, 10, Math.PI / 2), C.iron, { outline: 0.004 }), sx, -1.1, 1.15, Math.PI / 2));
  // lanternes de part et d'autre de la porte
  for (const sx of [-3.2, 3.2]) {
    center.add(at(part(G.box(0.05, 0.05, 0.5), C.iron, { outline: 0.004 }), sx * 0.55, 3.6, 0.25));
    cyl(center, 0.14, 0.42, 0xfff0b8, sx * 0.55, 3.2, 0.5, { kind: 'glow', outline: 0.01 }, 6, 0.18);
  }
  // perron : palier + 4 marches, tapis rouge
  const perron = new THREE.Group();
  far.add(perron);
  box(perron, 11.2, PY, 1.8, C.stoneDark, 0, 0, AZ + 0.9, 0, { outline: 0.014 });
  box(perron, 3.2, 0.02, 1.8, C.red, 0, PY, AZ + 0.9, 0, { kind: 'cardboard', outline: 0 });
  const steps = 4;
  for (let k = 0; k < steps; k++) {
    const y = PY * (1 - (k + 1) / (steps + 1));
    const z = AZ + 1.8 + k * 0.45 + 0.225;
    box(perron, 11.2 - k * 0.2, y + 0.001, 0.46, k % 2 ? C.stone : C.stoneDark, 0, 0, z, 0, { outline: 0.01 });
    box(perron, 3.2, 0.02, 0.46, C.red, 0, y, z, 0, { kind: 'cardboard', outline: 0 });
    box(perron, 3.2, PY / (steps + 1), 0.02, C.red, 0, y, z - 0.205, 0, { kind: 'cardboard', outline: 0 });
    if (k === steps - 1) box(perron, 3.2, y, 0.02, C.red, 0, 0, z + 0.245, 0, { kind: 'cardboard', outline: 0 });
  }
  for (const sx of [-1, 1]) {
    // gros vases sur les bords du palier
    cyl(perron, 0.3, 0.3, C.stoneLight, sx * 5.3, PY, AZ + 1.4, { outline: 0.008 }, 10, 0.22);
    cyl(perron, 0.38, 0.55, C.stoneLight, sx * 5.3, PY + 0.3, AZ + 1.4, { outline: 0.01 }, 10, 0.5);
    perron.add(at(part(new THREE.IcosahedronGeometry(0.5, 1), 0x3f7a34, { outline: 0.02 }), sx * 5.3, PY + 1.2, AZ + 1.4));
  }
  const mat = atlas.sign(1.6, 0.7, (ctx, w, h) => {
    paintBackground(ctx, w, h, '#8a6a3a', { strokes: 40, amount: 0.08, seed: 4 });
    paintBorder(ctx, w, h, '#4a3420', 0.08);
    paintText(ctx, 'BIENVENUE', w / 2, h * 0.55, h * 0.4, '#f4e6c0', { maxWidth: w * 0.82 });
  }, 90);
  perron.add(at(mat, 0, PY + 0.025, AZ + 0.6, 0, -Math.PI / 2));
  // l'huissier à la porte, les gardes au pied du perron
  usher(far, 1.75, PY, AZ + 0.55, -0.15);
  for (const sx of [-2.35, 2.35]) guard(far, sx, -14.5, 0);

  // --- Les ailes (côtés) ---
  for (const side of [-1, 1]) {
    const wing = at(new THREE.Group(), side * 21.6, 0, -1.2, -side * Math.PI / 2);
    far.add(wing);
    facade(wing, rnd, 39.6, 11, { h1: 5.0, h2: 4.4, roof: { depth: 6, roofH: 3.6, dormers: 8, chimneys: 3 } });
  }

  // --- Le devant (+z) : colonnade et portail sur la rue ---
  const FRONT = 19.4;
  const front = at(new THREE.Group(), 0, 0, FRONT, Math.PI);
  far.add(front);
  for (const side of [-1, 1]) {
    const cx = side * 12.9;
    const seg = at(new THREE.Group(), cx, 0, 0);
    front.add(seg);
    stonePlane(seg, 17.2, 6.4, 0, 0, 0, 0, true);
    box(seg, 17.4, 0.5, 0.3, C.stoneDark, 0, 0, 0.08, 0, { outline: 0.012 });
    for (let k = 0; k < 5; k++) {
      const x = -6.88 + k * 3.44;
      // arcade aveugle + colonne devant
      box(seg, 2.2, 3.9, 0.08, 0x9a917f, x, 0.5, 0.03, 0, { outline: 0 });
      seg.add(at(part(new THREE.CircleGeometry(1.1, 12, 0, Math.PI), 0x9a917f, { outline: 0 }), x, 4.4, 0.08));
      seg.add(at(part(G.torus(1.18, 0.09, 4, 12, Math.PI), C.stoneLight, { outline: 0.008 }), x, 4.4, 0.1));
      column(seg, x + 1.72, 0, 0.5, 6.2, 0.26);
    }
    box(seg, 17.4, 0.6, 1.2, C.stoneLight, 0, 6.2, 0.4, 0, { outline: 0.014 });
    balustrade(seg, 17.2, 6.8, 0.4);
  }
  // le portail : pavillon avec arche, colonnes jumelées, attique, drapeaux
  const portal = new THREE.Group();
  front.add(portal);
  for (const sx of [-1, 1]) {
    box(portal, 2.2, 7.4, 1.6, C.stone, sx * 3.6, 0, 0.2, 0, { outline: 0.02 });
    column(portal, sx * 3.15, 0, 1.25, 7.4, 0.3);
    column(portal, sx * 4.15, 0, 1.25, 7.4, 0.3);
  }
  box(portal, 9.6, 1.0, 1.8, C.stoneLight, 0, 7.4, 0.5, 0, { outline: 0.02 });
  box(portal, 5.0, 1.4, 1.4, C.stone, 0, 6.0, 0.2, 0, { outline: 0.015 });
  portal.add(at(part(G.torus(2.5, 0.16, 4, 16, Math.PI), C.stoneLight, { outline: 0.01 }), 0, 5.6, 0.95));
  box(portal, 6.4, 1.5, 1.3, C.stone, 0, 8.4, 0.3, 0, { outline: 0.015 });
  const rf2 = atlas.sign(1.4, 0.8, (ctx, w, h) => {
    ctx.fillStyle = '#e6dcc6';
    ctx.fillRect(0, 0, w, h);
    paintText(ctx, 'RF', w / 2, h * 0.55, h * 0.78, '#d9b048', { font: FONTS.serif, weight: '700', outline: '#7a5a1a', outlineWidth: h * 0.03 });
  }, 110);
  portal.add(at(rf2, 0, 9.15, 0.96));
  flag(flags, portal, -2.6, 9.9, 0.3, 0.5, 2.0);
  flag(flags, portal, 2.6, 9.9, 0.3, -0.5, 2.0);
  // grille en fer forgé (pointes dorées)
  for (let k = 0; k <= 20; k++) {
    const x = -2.45 + k * 0.245;
    portal.add(at(part(G.box(0.05, 5.0, 0.05), C.iron, { outline: 0.004 }), x, 2.5, 0.2));
    portal.add(at(part(G.cone(0.06, 0.2, 4), C.gold, { outline: 0 }), x, 5.08, 0.2));
  }
  for (const y of [0.3, 2.6, 4.7]) box(portal, 5.0, 0.1, 0.08, C.iron, 0, y, 0.2, 0, { outline: 0.004 });
  portal.add(at(part(G.torus(0.5, 0.05, 4, 16), C.gold, { outline: 0.004 }), 0, 3.4, 0.24));
  // la plaque de la rue (émail bleu)
  const plate = atlas.sign(1.6, 0.6, (ctx, w, h) => {
    ctx.fillStyle = '#1f3f8a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2f7a4a';
    ctx.lineWidth = h * 0.08;
    ctx.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12);
    paintText(ctx, "PALAIS DE L'ÉLYSÉE", w / 2, h * 0.52, h * 0.3, '#ffffff', { maxWidth: w * 0.86, jitter: 0.3 });
  }, 110);
  portal.add(at(plate, -3.6, 3.4, 1.01));
  // la rue derrière la grille : façades peintes
  const street = atlas.sign(16, 9, (ctx, w, h) => {
    ctx.fillStyle = '#bcd8ec';
    ctx.fillRect(0, 0, w, h);
    const r2 = seeded(12);
    for (let i = 0; i < 4; i++) {
      const x0 = (i * w) / 4;
      ctx.fillStyle = i % 2 ? '#e2d6be' : '#d8cbb0';
      ctx.fillRect(x0, h * 0.18, w / 4 - 2, h);
      ctx.fillStyle = '#6f7a88';
      ctx.fillRect(x0, h * 0.1, w / 4 - 2, h * 0.1);
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = '#4a5a6e';
          ctx.fillRect(x0 + w * 0.025 + c * w * 0.075, h * (0.26 + r * 0.17), w * 0.035, h * 0.1);
          ctx.fillStyle = '#2a2a2a';
          ctx.fillRect(x0 + w * 0.02 + c * w * 0.075, h * (0.37 + r * 0.17), w * 0.045, h * 0.012);
        }
      }
      ctx.fillStyle = ['#8a2a2a', '#2a5a3a', '#2a3a6a', '#7a5a2a'][i];
      ctx.fillRect(x0 + w * 0.02, h * 0.86, w / 4 - w * 0.04, h * 0.14);
      paintText(ctx, ['CAFÉ', 'GALERIE', 'MODE', 'LIBRAIRIE'][i], x0 + w / 8, h * 0.88, h * 0.035, '#f4e6c0', { seed: i + r2.int(1, 9) });
    }
  }, 40, { kind: 'flat' });
  front.add(at(street, 0, 4.5, -9));

  // --- Côté gauche (x < 0) : l'espace presse ---
  for (const z of [-7.5, -2.5, 2.5, 7.5]) tvCamera(near, -12.3, z + rnd.range(-0.6, 0.6), Math.PI / 2 + rnd.range(-0.25, 0.25));
  for (const z of [-9.5, -5, 0, 5, 9.5]) ladder(far, -16.1, z + rnd.range(-0.5, 0.5), Math.PI / 2);
  standingSign(far, atlas, -17.6, -2.5, Math.PI / 2, 3.4, 1.1, '#1f3f8a', 'ESPACE PRESSE', '#ffffff', { sub: 'Une question, une seule. Et pas celle-là.', subColor: '#ffe9a0', top: 2.6 });
  velvetRope(far, { x: -12.6, z: -11 }, { x: -12.6, z: 11 }, 2.75);

  // --- Côté droit (x > 0) : voitures officielles, invités ---
  for (const z of [-8.5, -2.5, 3.5]) officialCar(far, 17.6, z, Math.PI);
  standingSign(far, atlas, 17.6, 8.2, -Math.PI / 2, 2.8, 1.0, '#f4ead6', 'PARKING DES MINISTRES', '#1f3f8a', { sub: 'Places provisoires', subColor: '#b8202a', top: 2.2 });
  santon(far, 15.9, 0, -5.6, -Math.PI / 2, { coat: 0x15161a, hair: 0x2b1d14 }); // chauffeur
  velvetRope(far, { x: 12.6, z: -11 }, { x: 12.6, z: 11 }, 2.75);

  // --- Au pied du perron : chevalet « photo de famille », panneau de la Garde ---
  standingSign(far, atlas, -6.4, -13.6, 0.15, 2.6, 0.95, '#f4ead6', 'PHOTO DE FAMILLE', '#b8202a', { sub: "Souriez, c'est pour l'Histoire", subColor: '#2a1a14', top: 1.7, post: 0x6e4826 });
  standingSign(far, atlas, 6.6, -13.6, -0.15, 2.4, 0.9, '#2b2f2c', 'NE PAS FAIRE', '#f4f1e6', { sub: 'RIRE LA GARDE, MERCI', subColor: '#ffe9a0', top: 1.6, post: 0x6e4826, font: FONTS.chalk });
  standingSign(far, atlas, 6.0, 16.4, Math.PI - 0.1, 3.0, 1.0, '#2f5a3c', 'JOURNÉES DU PATRIMOINE', '#f4ead6', { sub: "Merci de ne pas repartir avec l'argenterie", subColor: '#ffe9a0', top: 2.7 });
  standingSign(far, atlas, 19.2, -14.2, -Math.PI / 4, 1.8, 0.7, '#f4ead6', 'PETITS FOURS →', '#2a1a14', { sub: 'entrée de service', subColor: '#b8202a', top: 1.6 });

  // orangers et lampadaires
  for (const side of [-1, 1]) {
    for (const z of [-15, -9, -3, 3, 9, 15]) orangeTree(far, side * 19.6, z, rnd);
    for (const z of [-14.5, 14.5]) candelabra(far, side * 12.4, z);
  }
  for (const sx of [-9.5, 9.5]) orangeTree(far, sx, -16.2, rnd);

  // Fusion de tout le décor fixe
  bake(near, { wobble: 0.02, castShadow: true, receiveShadow: true });
  bake(far, { wobble: 0.04, wobbleFreq: 0.6 });
  atlas.finish();

  // --- Le public ---
  const people = [];
  const middle = { x: 0, z: 0 };
  const SUITS = [0x23284a, 0x2f2f3a, 0x15161a, 0x3a3f4a];
  // presse (gauche), invités (droite), visiteurs (devant)
  for (const [d, skip] of [[13.6, 0.25], [14.8, 0.4]]) {
    people.push(...rowOfPeople({ x: -d, z: -10.5 }, { x: -d, z: 10.5 }, 0.85, 0, middle, { rnd, skip, jitter: 0.4, extra: { group: 'press' } }));
    people.push(...rowOfPeople({ x: d, z: -10.5 }, { x: d, z: 10.5 }, 0.95, 0, middle, { rnd, skip: skip + 0.15, jitter: 0.4, extra: { group: 'guest' } }));
    people.push(...rowOfPeople({ x: -10.5, z: d }, { x: -2.2, z: d }, 0.9, 0, middle, { rnd, skip, jitter: 0.4 }));
    people.push(...rowOfPeople({ x: 2.2, z: d }, { x: 10.5, z: d }, 0.9, 0, middle, { rnd, skip, jitter: 0.4 }));
  }
  // photographes perchés sur leurs escabeaux
  for (const z of [-9.5, -5, 0, 5, 9.5]) people.push({ x: -16.1, y: 0.95, z, ry: Math.PI / 2, type: 'fan', group: 'press' });
  // les ministres sur le perron (photo de famille) : palier et 2e marche
  for (const x of [-3.55, -2.75, 2.75, 3.55]) people.push({ x, y: PY, z: AZ + 1.2, ry: 0, type: 'calm', clothes: rnd.pick(SUITS), suit: true });
  for (const x of [-4.2, -3.2, -2.2, 2.2, 3.2, 4.2]) people.push({ x, y: PY * 0.6, z: AZ + 2.5, ry: 0, type: 'calm', clothes: rnd.pick(SUITS), suit: true });
  const PRESS = [0xc8b48a, 0x5a6a7a, 0x2f2f3a, 0x8a6a4a, 0x3b5a8a, 0x6b7a4a];
  const GUESTS = [...SUITS, 0x7a2a3a, 0x2a4a6a, 0xe6e0d0];
  const crowdPeople = people.map((p) => ({
    ...p,
    clothes: p.clothes ?? rnd.pick(p.group === 'press' ? PRESS : p.group === 'guest' ? GUESTS : [0x3b5fa8, 0xc8413b, 0x3f8a52, 0xe0a93a, 0x7a4a8a, 0xe6e0d0, 0x5a8ac8]),
  }));
  // quelques passants dans la rue, derrière la grille
  for (let i = 0; i < 6; i++) crowdPeople.push({ x: rnd.range(-6, 6), y: 0, z: FRONT + rnd.range(2, 5), ry: rnd() * 6.28, type: 'calm' });
  const crowd = createCrowd(crowdPeople, { seed: 21 });
  crowd.group.name = 'foule';
  group.add(crowd.group);

  // --- Les flashs de la presse pendant le combat (plus nombreux quand ça cogne) ---
  const flashMat = new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const pressSpots = crowdPeople.filter((p) => p.group === 'press');
  const pops = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Sprite(flashMat);
    s.visible = false;
    group.add(s);
    pops.push({ s, life: 0 });
  }

  // --- Animation ---
  let smoothEx = 0;
  function update(dt, time, focus = { x: 0, z: 0 }, excitement = 0) {
    crowd.update(dt, time, focus, excitement);
    waveFlags(flags, time);
    smoothEx += (excitement - smoothEx) * Math.min(1, dt * 4);
    for (const p of pops) {
      if (p.life > 0) {
        p.life -= dt;
        p.s.scale.setScalar(0.9 * Math.max(0, p.life / 0.09));
        p.s.visible = p.life > 0;
      } else if (dt > 0 && Math.random() < dt * (0.25 + smoothEx * 6)) {
        const who = pressSpots[Math.floor(Math.random() * pressSpots.length)];
        p.s.position.set(who.x + 0.35, who.y + 1.75, who.z);
        p.life = 0.09;
        p.s.visible = true;
      }
    }
  }
  update(0, 0);

  return {
    background: 0xdde9ef,
    fog: [50, 160],
    hemi: [0xeef4ff, 0x9a8a70, 1.25],
    sun: [0xfff4e0, 2.5],
    sunPosition: [-8, 18, 10],
    update,
  };
}
