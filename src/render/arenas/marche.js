// Le Marché, style carnaval : une place de village un jour de marché, en papier mâché et
// carton peint. On se bat sur les pavés « en éventail », entre des barrières, devant la
// mairie. Autour : les étals (et leurs ardoises qui se moquent de la politique), le café
// en terrasse, la boulangerie, le tabac, les platanes, la fontaine, les panneaux
// électoraux, l'église et son coq, la foule.
//
// Repère : la caméra télé regarde vers -z (le « fond » = la mairie). Les côtés et le
// devant se voient avec la caméra épaule et dans les menus : tout le tour est décoré.

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '../../game/arena.js';
import { CHARACTERS } from '../../fighters/characters.js';
import { papierMaterial } from '../papier.js';
import {
  seeded, shade, at, part, G, box, cyl, bake, createAtlas, paintText, paintBackground, paintBorder, FONTS,
  buildSky, cutout, cloudShape, hillShape, buildBunting, swayBunting, flag, waveFlags,
} from './kit.js';
import { createCrowd, rowOfPeople } from './crowd.js';

const H = ARENA_HALF_SIZE;

const C = {
  wood: 0x9a6a3c,
  woodDark: 0x6e4826,
  stone: 0xd8ccb4,
  stoneDark: 0xb3a68c,
  metal: 0x5d6a72,
  green: 0x3f7d4a,
  glass: 0x2e3f52,
  tile: 0xb8582f,
  slate: 0x5a6470,
  white: 0xf3ecdc,
  bleu: 0x2a4fa8,
  rouge: 0xd23a3a,
};
const WALLS = [0xe9d3a8, 0xf0e2c4, 0xe7b98e, 0xdcc9a3, 0xf2d79a, 0xe5c2b0, 0xd9d2c0];
const SHUTTERS = [0x5b7f9e, 0x6f8f62, 0x9a3a32, 0x8a7aa8, 0x4f8a8a, 0xc9a13f];

// --- Textures du sol -------------------------------------------------------------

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

// Pavés ordinaires (rangées décalées), pour toute la place
const texCache = {};
function cobbleTexture() {
  return (texCache.cobble ??= canvasTex(512, (ctx, s) => {
    const rnd = seeded(11);
    ctx.fillStyle = '#6f6558';
    ctx.fillRect(0, 0, s, s);
    const n = 12;
    const c = s / n;
    for (let j = 0; j < n; j++) {
      for (let i = -1; i < n; i++) {
        const off = (j % 2) * (c / 2);
        const tone = rnd.range(-0.06, 0.06);
        const base = new THREE.Color(0x9d9282).offsetHSL(rnd.range(-0.02, 0.02), 0, tone);
        ctx.fillStyle = `#${base.getHexString()}`;
        ctx.beginPath();
        ctx.roundRect(i * c + off + 3 + rnd.range(-1, 1), j * c + 3 + rnd.range(-1, 1), c - 6, c - 6, 9);
        ctx.fill();
        // petit reflet peint
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.beginPath();
        ctx.roundRect(i * c + off + 7, j * c + 6, c * 0.45, c * 0.25, 5);
        ctx.fill();
      }
    }
  }, 30));
}

// Pavés « en éventail » (queue de paon), typiques des places françaises, + ligne blanche
function fanTexture() {
  return (texCache.fan ??= canvasTex(2048, (ctx, s) => {
    const rnd = seeded(21);
    ctx.fillStyle = '#857b6b';
    ctx.fillRect(0, 0, s, s);
    const R = s / 16; // rayon d'un éventail : 1,3 m
    // Des cercles de pavés qui se recouvrent : chaque rangée (plus bas) est peinte par-dessus
    // la précédente et cache le bas de ses cercles. On ne voit de chacun que le haut, en
    // forme d'éventail (« queue de paon »).
    const dx = R * 1.3;
    const dy = R * 0.6;
    for (let j = -2; j * dy < s + R; j++) {
      for (let i = -1; i * dx < s + R; i++) {
        const cx = i * dx + (j % 2 ? dx / 2 : 0);
        const cy = j * dy;
        for (let r = R; r > R * 0.1; r -= R * 0.15) {
          const stones = Math.max(4, Math.round((2 * Math.PI * r) / (R * 0.16)));
          const turn = rnd() * 6;
          for (let k = 0; k < stones; k++) {
            const a0 = turn + (2 * Math.PI * k) / stones;
            const a1 = turn + (2 * Math.PI * (k + 1)) / stones;
            const col = new THREE.Color(0xb3a894).offsetHSL(rnd.range(-0.015, 0.015), 0, rnd.range(-0.05, 0.05));
            ctx.fillStyle = `#${col.getHexString()}`;
            ctx.beginPath();
            ctx.arc(cx, cy, r - 1.5, a0 + 0.01, a1 - 0.01);
            ctx.arc(cx, cy, Math.max(0, r - R * 0.15 + 1.5), a1 - 0.01, a0 + 0.01, true);
            ctx.closePath();
            ctx.fill();
          }
        }
        // joint plus foncé au bord de l'éventail
        ctx.strokeStyle = '#71675a';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // ligne peinte (blanc cassé, coup de pinceau irrégulier) à 15 cm du bord
    ctx.strokeStyle = 'rgba(245, 238, 220, 0.92)';
    ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.lineWidth = s * 0.008 + pass * 3;
      ctx.globalAlpha = pass ? 0.35 : 0.95;
      const m = s * 0.0125;
      ctx.beginPath();
      ctx.moveTo(m, m);
      for (const [x, y] of [[s - m, m], [s - m, s - m], [m, s - m], [m, m]]) ctx.lineTo(x + rnd.range(-2, 2), y + rnd.range(-2, 2));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // coins tricolores
    const k = s * 0.05;
    [[0, 0], [s, 0], [0, s], [s, s]].forEach(([x, y]) => {
      ['#2a4fa8', '#f2ede0', '#d23a3a'].forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x, y, k * (1 - i * 0.28), 0, Math.PI * 2);
        ctx.fill();
      });
    });
  }));
}

// --- Morceaux de décor --------------------------------------------------------------

// Barrière de sécurité (type « Vauban »), 2,2 m, face +z
function barrier(g) {
  const b = new THREE.Group();
  const col = 0x9aa6ad;
  const rail = (y) => b.add(at(part(G.cyl(0.03, 0.03, 2.2, 6), col, { outline: 0.012 }), 0, y, 0, 0, 0, Math.PI / 2));
  rail(1.0);
  rail(0.22);
  for (const x of [-1.08, 1.08]) b.add(at(part(G.cyl(0.035, 0.035, 1.02, 6), col, { outline: 0.012 }), x, 0.51, 0));
  for (let i = 1; i < 12; i++) b.add(at(part(G.cyl(0.014, 0.014, 0.78, 5), col, { outline: 0.008 }), -1.08 + (2.16 * i) / 12, 0.61, 0));
  // pieds
  for (const x of [-0.95, 0.95]) b.add(at(part(G.box(0.06, 0.05, 0.8), 0x6d777e, { outline: 0.01 }), x, 0.025, 0));
  g.add(b);
  return b;
}

function crate(g, x, y, z, ry, fill = null, rnd = Math.random) {
  const c = at(new THREE.Group(), x, y, z, ry);
  box(c, 0.62, 0.32, 0.42, C.wood, 0, 0, 0, 0, { outline: 0.012 });
  box(c, 0.64, 0.06, 0.44, C.woodDark, 0, 0.24, 0, 0, { outline: 0 });
  if (fill) {
    for (let i = 0; i < 14; i++) {
      const col = Array.isArray(fill) ? fill[i % fill.length] : fill;
      c.add(at(part(G.sphere(0.075, 5, 4), shade(col, rnd.range(-0.06, 0.06)), { outline: 0 }), -0.22 + (i % 5) * 0.11 + rnd.range(-0.02, 0.02), 0.34 + Math.floor(i / 5) * 0.035 + rnd.range(0, 0.03), -0.12 + Math.floor(i / 5) * 0.1 + rnd.range(-0.03, 0.03)));
    }
  }
  g.add(c);
  return c;
}

// Ardoise de prix (texte à la craie)
function slate(atlas, lines, seed) {
  return atlas.sign(0.9, 0.62, (ctx, w, h) => {
    paintBackground(ctx, w, h, '#2b2f2c', { strokes: 14, amount: 0.03, seed });
    paintBorder(ctx, w, h, '#8a5a32', 0.07);
    lines.forEach((l, i) => paintText(ctx, l, w / 2, h * (lines.length === 1 ? 0.5 : 0.33 + i * 0.36), h * (i ? 0.24 : 0.28), i ? '#ffe9a0' : '#f4f1e6', { font: FONTS.chalk, weight: '700', maxWidth: w * 0.84, seed: seed + i }));
  }, 110);
}

// Étal du marché (face +z) : table, auvent rayé, marchandises, ardoises
function stall(g, atlas, rnd, x, z, ry, kind, awning) {
  const s = at(new THREE.Group(), x, 0, z, ry);
  g.add(s);
  const W = 4;
  // tréteaux + plateau + nappe
  box(s, W, 0.08, 1.5, C.wood, 0, 0.82, 0, 0, { outline: 0.015 });
  for (const px of [-1.7, 1.7]) {
    s.add(at(part(G.box(0.08, 0.9, 0.08), C.woodDark, { outline: 0.012 }), px, 0.42, 0.55, 0, 0.25));
    s.add(at(part(G.box(0.08, 0.9, 0.08), C.woodDark, { outline: 0.012 }), px, 0.42, -0.55, 0, -0.25));
  }
  const cloth = { fruits: 0xe9e1cf, fromage: 0xd8e4ef, poisson: 0xe3eef2, fleurs: 0xeadff0, pain: 0xefe2c8 }[kind] ?? 0xece2cc;
  box(s, W + 0.06, 0.55, 0.04, cloth, 0, 0.36, 0.76, 0, { outline: 0.012, kind: 'drape' });
  // mâts et auvent
  for (const px of [-1.95, 1.95]) for (const pz of [-0.7, 0.75]) cyl(s, 0.04, pz < 0 ? 2.75 : 2.35, 0x55504a, px, 0, pz, { outline: 0.01 }, 6);
  const stripes = atlas.sign(4.4, 2.0, (ctx, w, h) => {
    for (let k = 0; k < 10; k++) {
      ctx.fillStyle = k % 2 ? '#f5efe2' : awning;
      ctx.fillRect((k * w) / 10, 0, w / 10 + 1, h);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2);
  }, 40);
  s.add(at(stripes, 0, 2.55, 0.05, 0, -Math.PI / 2 + 0.2));
  // lambrequin festonné (bord découpé de l'auvent)
  for (let k = 0; k < 10; k++) {
    const half = new THREE.CircleGeometry(0.22, 8, Math.PI, Math.PI);
    s.add(at(part(half, k % 2 ? 0xf5efe2 : awning, { outline: 0, kind: 'drape' }), -2.0 + k * 0.444, 2.36, 1.04, 0, 0.2));
  }

  // marchandises
  const top = 0.86;
  if (kind === 'fruits') {
    const fills = [[0xe0402a, 0xc8301e], [0xf09a28], [0x8fbf3a, 0x6ea52c], [0xf2cf3a], [0x7a3a8a], [0xe86a3a]];
    for (let i = 0; i < 6; i++) crate(s, -1.6 + (i % 3) * 1.6 / 1.5 + (i >= 3 ? 0.2 : 0), top, i < 3 ? 0.35 : -0.15, 0.05 * (i - 2), fills[i], rnd);
  } else if (kind === 'legumes') {
    const fills = [[0x3f8a3a, 0x5aa04a], [0xe6782a], [0xe8e2c8, 0x7a4a8a], [0x8a5a3a], [0x2f6a2a], [0xd23a3a]];
    for (let i = 0; i < 6; i++) crate(s, -1.6 + (i % 3) * 1.07 + (i >= 3 ? 0.2 : 0), top, i < 3 ? 0.35 : -0.15, 0.04 * (i - 2), fills[i], rnd);
    // poireaux qui dépassent
    for (let i = 0; i < 7; i++) s.add(at(part(G.cyl(0.035, 0.035, 0.6, 6), i % 2 ? 0x5aa04a : 0xe8e8d0, { outline: 0.008 }), 1.2 + i * 0.07, top + 0.4, -0.35, 0, 0, -0.9));
  } else if (kind === 'fromage') {
    for (let i = 0; i < 7; i++) {
      const r = rnd.range(0.16, 0.26);
      const col = rnd.pick([0xf2d27a, 0xf5e6b8, 0xe8b860, 0xf7f0dc]);
      s.add(at(part(G.cyl(r, r, 0.14, 14), col, { outline: 0.01 }), -1.6 + i * 0.52, top + 0.07, rnd.range(-0.3, 0.35)));
      if (i % 2) s.add(at(part(G.cyl(r * 0.9, r * 0.9, 0.12, 14), shade(col, 0.04), { outline: 0.01 }), -1.6 + i * 0.52, top + 0.21, rnd.range(-0.1, 0.1)));
    }
    // cloche + plateau
    s.add(at(part(G.sphere(0.25, 12, 6), 0xdfeaf0, { kind: 'glossy', outline: 0.008 }), 1.4, top + 0.02, 0.4));
  } else if (kind === 'poisson') {
    box(s, 3.6, 0.12, 1.1, 0xeaf6fa, 0, top, 0, 0, { kind: 'glossy', outline: 0.01 });
    for (let i = 0; i < 12; i++) {
      const fish = at(part(G.sphere(0.2, 10, 6), rnd.pick([0x8aa2b4, 0xb7c6cf, 0xd88a6a, 0x9aa8a0]), { kind: 'glossy', outline: 0.01 }), -1.5 + (i % 6) * 0.6, top + 0.15, -0.25 + Math.floor(i / 6) * 0.45, rnd.range(-0.4, 0.4));
      fish.scale.set(1.6, 0.35, 0.55);
      s.add(fish);
      const tail = at(part(G.cone(0.1, 0.16, 4), shade(0x8aa2b4, -0.1), { outline: 0 }), -1.5 + (i % 6) * 0.6 - 0.36, top + 0.15, -0.25 + Math.floor(i / 6) * 0.45, 0, 0, Math.PI / 2);
      s.add(tail);
    }
    for (let i = 0; i < 6; i++) s.add(at(part(G.sphere(0.06, 6, 4), 0xf2e44a, { outline: 0 }), -1.4 + i * 0.55, top + 0.16, 0.42)); // citrons
  } else if (kind === 'fleurs') {
    for (let i = 0; i < 8; i++) {
      const bx = -1.65 + i * 0.47;
      const bz = i % 2 ? -0.2 : 0.3;
      cyl(s, 0.16, 0.35, 0x8a9aa8, bx, top, bz, { outline: 0.01, kind: 'glossy' }, 10, 0.19);
      const col = [0xe0302a, 0xf0c030, 0xe86aa8, 0xffffff, 0x8a5ad0, 0xf08a30][i % 6];
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        s.add(at(part(G.sphere(0.07, 5, 3), shade(col, rnd.range(-0.05, 0.05)), { outline: 0 }), bx + Math.cos(a) * 0.11 * (k % 3 ? 1 : 0.3), top + 0.55 + rnd.range(0, 0.12), bz + Math.sin(a) * 0.11 * (k % 3 ? 1 : 0.3)));
      }
      s.add(at(part(G.cyl(0.13, 0.05, 0.25, 6), 0x4a8a3a, { outline: 0 }), bx, top + 0.45, bz));
    }
  } else if (kind === 'pain') {
    for (let i = 0; i < 3; i++) {
      const bx = -1.3 + i * 1.3;
      cyl(s, 0.32, 0.25, 0xb08a4a, bx, top, 0.1, { outline: 0.01 }, 12, 0.38); // panier
      for (let k = 0; k < 6; k++) {
        const b = at(part(G.sphere(0.08, 8, 5), 0xd9a050, { outline: 0.008 }), bx + (k - 2.5) * 0.08, top + 0.45, 0.1 + rnd.range(-0.05, 0.05), 0, 0.2 + rnd.range(-0.15, 0.15), (k - 2.5) * 0.08);
        b.scale.set(1, 5, 1);
        s.add(b);
      }
    }
    for (let i = 0; i < 5; i++) s.add(at(part(G.cyl(0.13, 0.15, 0.1, 10), 0xc8883a, { outline: 0.008 }), -1.6 + i * 0.8, top + 0.05, -0.45)); // miches
  }

  // ardoises
  return s;
}

// Une façade de maison (face +z, posée en z = 0), avec fenêtres, volets, toit
function facade(g, atlas, rnd, { x, z, ry = 0, w, floors = 2, wall, shutter, roof = 'tile', shop = null, depth = 6 }) {
  const f = at(new THREE.Group(), x, 0, z, ry);
  g.add(f);
  const groundH = 3.4;
  const floorH = 2.9;
  const h = groundH + floors * floorH;
  box(f, w, h, depth, wall, 0, 0, -depth / 2, 0, { outline: 0.03 });
  box(f, w + 0.04, 0.55, depth + 0.04, shade(wall, -0.14), 0, 0, -depth / 2, 0, { outline: 0 }); // soubassement
  box(f, w + 0.1, 0.16, 0.25, shade(wall, 0.07), 0, groundH - 0.08, 0.05, 0, { outline: 0.012 }); // bandeau
  box(f, w + 0.3, 0.32, 0.45, shade(wall, 0.05), 0, h - 0.32, 0.12, 0, { outline: 0.015 }); // corniche
  // chaînes d'angle en pierre
  for (const sx of [-1, 1]) for (let y = 0.6; y < h - 0.5; y += 0.7) box(f, (y / 0.7) % 2 > 1 ? 0.55 : 0.4, 0.32, 0.06, shade(wall, 0.09), sx * (w / 2 - 0.25), y, 0.02, 0, { outline: 0 });

  const n = Math.max(1, Math.round(w / 2.3));
  for (let k = 0; k < floors; k++) {
    const balconyFloor = k === 0 && rnd() < 0.5;
    for (let i = 0; i < n; i++) {
      const wx = -w / 2 + ((i + 0.5) * w) / n;
      const y0 = groundH + k * floorH + 0.55;
      window_(f, rnd, wx, y0, shutter, { balcony: balconyFloor, flowers: !balconyFloor && rnd() < 0.35, open: rnd() < 0.25 });
    }
  }
  // toit
  const roofCol = roof === 'tile' ? shade(C.tile, rnd.range(-0.05, 0.05)) : C.slate;
  const slope = roof === 'tile' ? 0.45 : 0.9;
  const slab = at(part(G.box(w + 0.5, 0.22, depth * 0.62), roofCol, { outline: 0.03 }), 0, h + Math.sin(slope) * depth * 0.3 - 0.05, -Math.cos(slope) * depth * 0.3 + 0.25, 0, slope);
  f.add(slab);
  if (roof === 'tile') {
    // rangées de tuiles (petites bosses)
    for (let r = 0; r < 4; r++) {
      const d = 0.3 + r * 0.7;
      box(f, w + 0.5, 0.06, 0.08, shade(roofCol, -0.08), 0, h + Math.sin(slope) * d + 0.08, 0.25 - Math.cos(slope) * d + 0.05, 0, { outline: 0 }).rotation.x = slope;
    }
  } else {
    // lucarnes
    for (let i = 0; i < Math.max(1, n - 1); i++) {
      const lx = -w / 2 + ((i + 0.5) * w) / Math.max(1, n - 1);
      box(f, 0.9, 1.1, 0.9, C.white, lx, h + 0.3, -0.6, 0, { outline: 0.012 });
      box(f, 0.55, 0.7, 0.1, C.glass, lx, h + 0.45, -0.12, 0, { outline: 0 });
      f.add(at(part(G.cone(0.75, 0.6, 4), C.slate, { outline: 0.012 }), lx, h + 1.7, -0.6, Math.PI / 4));
    }
  }
  // cheminées
  for (const cx of [-w * 0.3, w * 0.28]) {
    if (rnd() < 0.4) continue;
    box(f, 0.6, 1.6, 0.6, shade(wall, -0.05), cx, h + 0.6, -depth * 0.35, 0, { outline: 0.015 });
    box(f, 0.7, 0.12, 0.7, shade(wall, -0.15), cx, h + 2.2, -depth * 0.35, 0, { outline: 0.01 });
  }
  if (shop) shopfront(f, atlas, rnd, w, shop);
  else {
    // porte + fenêtres du rez-de-chaussée
    box(f, 1.2, 2.4, 0.12, shutter, -w / 2 + 1.2, 0.3, 0.02, 0, { outline: 0.012 });
    box(f, 1.0, 0.1, 0.25, shade(wall, -0.2), -w / 2 + 1.2, 0, 0.1, 0, { outline: 0 });
    for (let i = 1; i < n; i++) window_(f, rnd, -w / 2 + ((i + 0.5) * w) / n, 0.8, shutter, { open: false });
  }
  return f;
}

function window_(f, rnd, x, y0, shutter, { balcony = false, flowers = false, open = false } = {}) {
  const fh = balcony ? 2.1 : 1.55;
  const yb = balcony ? y0 - 0.45 : y0;
  box(f, 1.08, fh + 0.1, 0.08, C.white, x, yb - 0.05, 0.02, 0, { outline: 0.01 }); // encadrement
  box(f, 0.86, fh - 0.1, 0.08, C.glass, x, yb + 0.05, 0.05, 0, { outline: 0, kind: 'glossy' });
  box(f, 0.05, fh - 0.1, 0.1, C.white, x, yb + 0.05, 0.07, 0, { outline: 0 });
  box(f, 0.86, 0.05, 0.1, C.white, x, yb + fh * 0.62, 0.07, 0, { outline: 0 });
  // volets (un peu entrouverts)
  for (const sx of [-1, 1]) {
    const v = at(new THREE.Group(), x + sx * 0.54, yb - 0.05, 0.06, sx * (open ? 0.2 : 0.1));
    box(v, 0.5, fh + 0.1, 0.05, shutter, sx * 0.27, 0, 0, 0, { outline: 0.01 });
    for (let k = 1; k < 4; k++) box(v, 0.44, 0.05, 0.07, shade(shutter, -0.12), sx * 0.27, ((fh + 0.1) * k) / 4, 0, 0, { outline: 0 });
    f.add(v);
  }
  if (balcony) {
    box(f, 1.5, 0.1, 0.7, C.stone, x, yb - 0.1, 0.35, 0, { outline: 0.012 });
    box(f, 1.5, 0.05, 0.05, 0x2d3236, x, yb + 0.85, 0.68, 0, { outline: 0.006 });
    for (let i = 0; i < 9; i++) box(f, 0.025, 0.85, 0.025, 0x2d3236, x - 0.7 + i * 0.175, yb, 0.68, 0, { outline: 0.005 });
  } else {
    box(f, 1.2, 0.08, 0.28, C.stone, x, y0 - 0.12, 0.12, 0, { outline: 0.01 }); // appui
  }
  if (flowers) {
    box(f, 0.9, 0.2, 0.22, 0x9a4a2a, x, y0 - 0.04, 0.2, 0, { outline: 0.01 });
    const col = rnd.pick([0xe0302a, 0xe86aa8, 0xf0c030, 0xffffff]);
    for (let i = 0; i < 6; i++) f.add(at(part(G.sphere(0.08, 6, 4), i % 3 === 1 ? 0x3f7d3a : col, { outline: 0 }), x - 0.36 + i * 0.145, y0 + 0.2 + rnd.range(0, 0.06), 0.22));
  }
}

// Devanture de boutique au rez-de-chaussée
function shopfront(f, atlas, rnd, w, { name, color, text = '#f6e6b8', awning = null, sub = null }) {
  const sw = w - 0.8;
  box(f, sw, 2.7, 0.18, color, 0, 0, 0.06, 0, { outline: 0.015 });
  box(f, sw - 0.5, 2.0, 0.1, C.glass, 0.4, 0.45, 0.12, 0, { outline: 0, kind: 'glossy' });
  box(f, 0.95, 2.3, 0.1, shade(color, -0.15), -sw / 2 + 0.75, 0.15, 0.14, 0, { outline: 0.01 });
  // enseigne
  box(f, sw, 0.62, 0.14, shade(color, -0.1), 0, 2.72, 0.08, 0, { outline: 0.015 });
  const sign = atlas.sign(sw - 0.2, 0.52, (ctx, cw, ch) => {
    paintBackground(ctx, cw, ch, `#${new THREE.Color(shade(color, -0.1)).getHexString()}`, { strokes: 10, seed: name.length });
    paintText(ctx, name, cw / 2, ch * 0.54, ch * 0.62, text, { font: FONTS.serif, weight: '700', maxWidth: cw * 0.92, seed: name.length * 3, jitter: 0.4 });
  }, 90);
  f.add(at(sign, 0, 3.03, 0.16));
  if (sub) {
    const s2 = atlas.sign(sw - 1.6, 0.34, (ctx, cw, ch) => {
      ctx.fillStyle = '#2e3f52';
      ctx.fillRect(0, 0, cw, ch);
      paintText(ctx, sub, cw / 2, ch / 2, ch * 0.6, '#fff8e0', { font: FONTS.chalk, weight: '700', maxWidth: cw * 0.95, seed: 9 });
    }, 80);
    // (écrit sur la vitrine : fond de la couleur du verre)
    f.add(at(s2, 0.4, 1.9, 0.18));
  }
  if (awning) {
    const a = atlas.sign(sw - 0.3, 1.3, (ctx, cw, ch) => {
      for (let k = 0; k < 12; k++) {
        ctx.fillStyle = k % 2 ? '#f5efe2' : awning;
        ctx.fillRect((k * cw) / 12, 0, cw / 12 + 1, ch);
      }
    }, 30);
    f.add(at(a, 0, 2.38, 0.65, 0, -Math.PI / 2 + 0.55));
  }
}

// Platane (tronc tacheté, feuillage en boules de carton)
function platane(g, rnd, x, z, s = 1) {
  const t = at(new THREE.Group(), x, 0, z, rnd() * 6);
  g.add(t);
  const patches = [0xb9b08a, 0x8f8a68, 0xd6ceb0, 0x6f7056];
  for (let i = 0; i < 6; i++) {
    t.add(at(part(G.cyl(0.26 - i * 0.015, 0.28 - i * 0.015, 0.75, 8), patches[(i * 3 + Math.floor(rnd() * 2)) % 4], { outline: 0.02 }), 0, 0.375 + i * 0.75, 0, rnd() * 3));
  }
  // branches
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + rnd();
    t.add(at(part(G.cyl(0.08, 0.13, 2.2, 6), patches[i % 4], { outline: 0.015 }), Math.cos(a) * 0.5, 5.0, Math.sin(a) * 0.5, -a, 0, 0.6).rotateOnAxis(new THREE.Vector3(0, 0, 1), 0));
  }
  const greens = [0x4f8a3a, 0x5f9a44, 0x3f7a34, 0x6aa84c];
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd.range(0.3, 2.0);
    const blob = at(part(new THREE.IcosahedronGeometry(rnd.range(1.2, 1.8), 1), greens[i % 4], { outline: 0.04 }), Math.cos(a) * r, rnd.range(5.6, 7.6), Math.sin(a) * r, rnd() * 3);
    blob.scale.set(1, 0.8, 1);
    t.add(blob);
  }
  t.scale.setScalar(s);
}

function streetLamp(g, x, z, ry = 0) {
  const l = at(new THREE.Group(), x, 0, z, ry);
  g.add(l);
  cyl(l, 0.16, 0.5, 0x2d3a34, 0, 0, 0, { outline: 0.01 }, 8, 0.1);
  cyl(l, 0.06, 3.6, 0x2d3a34, 0, 0.5, 0, { outline: 0.01 }, 6, 0.05);
  l.add(at(part(G.torus(0.35, 0.025, 4, 10, Math.PI), 0x2d3a34, { outline: 0.006 }), 0.35, 4.1, 0));
  cyl(l, 0.15, 0.42, 0xfff0b0, 0.7, 3.62, 0, { kind: 'glow', outline: 0.012 }, 6, 0.22);
  l.add(at(part(G.cone(0.28, 0.25, 6), 0x2d3a34, { outline: 0.01 }), 0.7, 4.17, 0));
}

function bench(g, x, z, ry) {
  const b = at(new THREE.Group(), x, 0, z, ry);
  g.add(b);
  for (let i = 0; i < 3; i++) box(b, 1.8, 0.05, 0.12, 0x3f7a4a, 0, 0.45, -0.15 + i * 0.15, 0, { outline: 0.008 });
  for (let i = 0; i < 2; i++) box(b, 1.8, 0.12, 0.04, 0x3f7a4a, 0, 0.62 + i * 0.18, -0.26, 0, { outline: 0.008 });
  for (const sx of [-0.8, 0.8]) box(b, 0.06, 0.45, 0.45, 0x2d2d2d, sx, 0, -0.05, 0, { outline: 0.008 });
}

// Table de café ronde + 2 chaises ; renvoie les places assises (x, z, orientation)
function cafeTable(g, x, z, rnd) {
  const ry = rnd() * 6;
  const t = at(new THREE.Group(), x, 0, z, ry);
  g.add(t);
  cyl(t, 0.35, 0.04, 0xe8e2d0, 0, 0.72, 0, { outline: 0.01, kind: 'glossy' }, 14);
  cyl(t, 0.03, 0.72, 0x2d2d2d, 0, 0, 0, { outline: 0.006 }, 6);
  cyl(t, 0.2, 0.03, 0x2d2d2d, 0, 0, 0, { outline: 0.006 }, 8);
  // tasses
  cyl(t, 0.04, 0.06, 0xffffff, 0.1, 0.76, 0.05, { outline: 0.004 }, 6);
  for (const a of [0, Math.PI]) {
    const c = at(new THREE.Group(), Math.sin(a) * 0.62, 0, Math.cos(a) * 0.62, a + Math.PI);
    box(c, 0.42, 0.05, 0.42, 0xb8402f, 0, 0.45, 0, 0, { outline: 0.008 });
    box(c, 0.42, 0.45, 0.05, 0xb8402f, 0, 0.5, -0.2, 0, { outline: 0.008 });
    for (const [px, pz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) box(c, 0.03, 0.45, 0.03, 0x2d2d2d, px, 0, pz, 0, { outline: 0 });
    t.add(c);
  }
  return [0, Math.PI].map((a) => ({ x: x + Math.sin(a + ry) * 0.66, z: z + Math.cos(a + ry) * 0.66, ry: a + ry + Math.PI }));
}

// Panneaux électoraux numérotés, une affiche par perso (tous traités pareil)
function electionBoards(g, atlas, x, z, ry) {
  const b = at(new THREE.Group(), x, 0, z, ry);
  g.add(b);
  const n = CHARACTERS.length;
  const w = 1.25;
  for (let i = 0; i < n; i++) {
    const c = CHARACTERS[i];
    const px = (i - (n - 1) / 2) * (w + 0.12);
    box(b, w, 1.75, 0.06, 0xd8dcd8, px, 0.75, 0, 0, { outline: 0.012 });
    for (const sx of [-0.45, 0.45]) box(b, 0.06, 0.8, 0.06, 0x7a8288, px + sx, 0, -0.05, 0, { outline: 0.008 });
    const color = `#${new THREE.Color(c.color).getHexString()}`;
    const poster = atlas.sign(w - 0.12, 1.5, (ctx, cw, ch) => {
      paintBackground(ctx, cw, ch, '#f4eedf', { strokes: 8, seed: i + 40 });
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, cw, ch * 0.3);
      ctx.fillRect(0, ch * 0.86, cw, ch * 0.14);
      paintText(ctx, String(i + 1), cw * 0.16, ch * 0.15, ch * 0.2, '#ffffff', { seed: i });
      paintText(ctx, 'VOTEZ', cw * 0.6, ch * 0.15, ch * 0.13, '#ffffff', { seed: i + 3 });
      // silhouette de grosse tête (pas de vrai visage)
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch * 0.5, cw * 0.2, ch * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch * 0.7, cw * 0.3, ch * 0.08, 0, Math.PI, 0);
      ctx.fill();
      ctx.globalAlpha = 1;
      paintText(ctx, c.name.toUpperCase(), cw / 2, ch * 0.79, ch * 0.09, '#222222', { maxWidth: cw * 0.9, seed: i + 5 });
      // coin déchiré, pareil pour tout le monde
      ctx.fillStyle = '#d8dcd8';
      ctx.beginPath();
      ctx.moveTo(cw, ch);
      ctx.lineTo(cw - cw * 0.2, ch);
      ctx.lineTo(cw - cw * 0.1, ch - ch * 0.05);
      ctx.lineTo(cw, ch - ch * 0.12);
      ctx.fill();
    }, 120);
    b.add(at(poster, px, 1.62, 0.035));
  }
  // titre
  const title = atlas.sign(5, 0.45, (ctx, cw, ch) => {
    paintBackground(ctx, cw, ch, '#ffffff', { strokes: 6, seed: 77 });
    paintText(ctx, 'ÉLECTIONS — AFFICHAGE OFFICIEL', cw / 2, ch / 2, ch * 0.55, C_HEX.bleu, { maxWidth: cw * 0.94, seed: 5 });
  }, 90);
  b.add(at(title, 0, 2.8, 0.035));
  box(b, 5.1, 0.5, 0.05, 0xffffff, 0, 2.55, 0, 0, { outline: 0.01 });
}
const C_HEX = { bleu: '#2a4fa8', rouge: '#d23a3a' };

// Fontaine
function fountain(g, x, z) {
  const f = at(new THREE.Group(), x, 0, z);
  g.add(f);
  cyl(f, 2.2, 0.6, C.stone, 0, 0, 0, { outline: 0.02 }, 10);
  cyl(f, 2.0, 0.05, 0x5aa8c8, 0, 0.5, 0, { kind: 'glossy', outline: 0 }, 10);
  cyl(f, 0.35, 1.8, C.stone, 0, 0.5, 0, { outline: 0.015 }, 8, 0.25);
  cyl(f, 0.9, 0.25, C.stone, 0, 2.1, 0, { outline: 0.015 }, 10, 1.1);
  cyl(f, 0.85, 0.04, 0x5aa8c8, 0, 2.3, 0, { kind: 'glossy', outline: 0 }, 10);
  f.add(at(part(G.sphere(0.3, 10, 7), C.stone, { outline: 0.012 }), 0, 2.6, 0));
  // filets d'eau
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    f.add(at(part(G.cyl(0.04, 0.06, 1.8, 6), 0x8ed0e8, { kind: 'glow', outline: 0 }), Math.cos(a) * 1.0, 1.2, Math.sin(a) * 1.0, 0, Math.sin(a) * 0.18, -Math.cos(a) * 0.18));
  }
}

// La mairie (face +z) : pierre claire, fronton, horloge, drapeaux, devise
function mairie(g, atlas, x, z) {
  const m = at(new THREE.Group(), x, 0, z);
  g.add(m);
  const w = 14;
  const h = 10;
  box(m, w, h, 8, 0xf0e6cf, 0, 0, -4, 0, { outline: 0.035 });
  box(m, w + 0.1, 0.8, 8.1, 0xcfc2a2, 0, 0, -4, 0, { outline: 0 });
  // marches
  for (let i = 0; i < 4; i++) box(m, 6 - i * 0.4, 0.18, 1.6 - i * 0.35, 0xd9cfb6, 0, i * 0.18, 0.8 - i * 0.17, 0, { outline: 0.012 });
  // avant-corps central + fronton
  box(m, 6, h + 0.6, 0.8, 0xf5ecd8, 0, 0, 0.0, 0, { outline: 0.025 });
  const fronton = cutout([[-3.4, 0], [3.4, 0], [0, 1.9]], 0.6);
  m.add(at(part(fronton, 0xf5ecd8, { outline: 0.025 }), 0, h + 0.6, 0.15));
  // horloge
  cyl(m, 0.62, 0.12, 0xf9f6ec, 0, 0, 0, { outline: 0.015 }).rotation.x = Math.PI / 2;
  m.children[m.children.length - 1].position.set(0, h + 1.15, 0.5);
  m.add(at(part(G.box(0.06, 0.45, 0.04), 0x222222, { outline: 0 }), 0, h + 1.3, 0.58, 0, 0, 0.3));
  m.add(at(part(G.box(0.05, 0.32, 0.04), 0x222222, { outline: 0 }), 0.09, h + 1.12, 0.58, 0, 0, -1.2));
  // colonnes
  for (const cx of [-2.4, -0.8, 0.8, 2.4]) {
    if (Math.abs(cx) < 1) continue;
    cyl(m, 0.3, 6, 0xfaf3e2, cx, 0.8, 0.6, { outline: 0.015 }, 12);
    box(m, 0.8, 0.3, 0.8, 0xfaf3e2, cx, 6.8, 0.6, 0, { outline: 0.012 });
  }
  // porte
  box(m, 2.0, 3.2, 0.2, 0x5a3a24, 0, 0.8, 0.45, 0, { outline: 0.015 });
  m.add(at(part(new THREE.CylinderGeometry(1, 1, 0.2, 12, 1, false, -Math.PI / 2, Math.PI), 0x5a3a24, { outline: 0.015 }), 0, 4.0, 0.45, 0, -Math.PI / 2, 0));
  // fenêtres hautes
  for (const wx of [-5.6, -3.9, 3.9, 5.6]) {
    box(m, 1.2, 2.6, 0.1, C.white, wx, 1.4, 0.02, 0, { outline: 0.012 });
    box(m, 1.0, 2.4, 0.1, C.glass, wx, 1.5, 0.05, 0, { outline: 0, kind: 'glossy' });
    box(m, 1.2, 2.2, 0.1, C.white, wx, 5.4, 0.02, 0, { outline: 0.012 });
    box(m, 1.0, 2.0, 0.1, C.glass, wx, 5.5, 0.05, 0, { outline: 0, kind: 'glossy' });
    box(m, 1.4, 0.12, 0.3, 0xd9cfb6, wx, 5.3, 0.12, 0, { outline: 0.008 });
  }
  // balcon central + drapeaux
  box(m, 4.4, 0.18, 1.2, 0xd9cfb6, 0, 7.2, 1.0, 0, { outline: 0.015 });
  for (let i = 0; i < 15; i++) box(m, 0.05, 0.8, 0.05, 0x2d3236, -2.1 + i * 0.3, 7.38, 1.55, 0, { outline: 0.005 });
  box(m, 4.4, 0.06, 0.08, 0x2d3236, 0, 8.18, 1.55, 0, { outline: 0.006 });
  // devise et nom
  const name = atlas.sign(5.4, 0.7, (ctx, cw, ch) => {
    paintBackground(ctx, cw, ch, '#f5ecd8', { strokes: 6, seed: 5 });
    paintText(ctx, 'MAIRIE', cw / 2, ch / 2, ch * 0.78, '#2d2a28', { font: FONTS.serif, weight: '700', jitter: 0.2, seed: 2 });
  }, 90);
  m.add(at(name, 0, 9.1, 0.42));
  const devise = atlas.sign(5.6, 0.36, (ctx, cw, ch) => {
    paintBackground(ctx, cw, ch, '#f5ecd8', { strokes: 4, seed: 6 });
    paintText(ctx, 'LIBERTÉ · ÉGALITÉ · FRATERNITÉ', cw / 2, ch / 2, ch * 0.62, '#3a3430', { font: FONTS.serif, weight: '700', jitter: 0.15, maxWidth: cw * 0.96, seed: 3 });
  }, 110);
  m.add(at(devise, 0, 4.65, 0.42));
  return m;
}

// L'église (face +z) : façade, rosace, clocher, coq
function eglise(g, atlas, x, z, ry) {
  const e = at(new THREE.Group(), x, 0, z, ry);
  g.add(e);
  const stone = 0xd9cdb0;
  box(e, 10, 11, 14, stone, 0, 0, -7, 0, { outline: 0.035 });
  const gable = cutout([[-5.2, 0], [5.2, 0], [0, 4.2]], 0.5);
  e.add(at(part(gable, stone, { outline: 0.03 }), 0, 11, 0.1));
  // toit
  for (const sx of [-1, 1]) e.add(at(part(G.box(7.2, 0.3, 14), C.slate, { outline: 0.03 }), sx * 2.6, 13.1, -7, 0, 0, -sx * 0.68));
  // portail
  box(e, 3.0, 4.2, 0.4, 0xc8bb9c, 0, 0, 0.15, 0, { outline: 0.02 });
  box(e, 2.2, 3.4, 0.2, 0x5a3a24, 0, 0, 0.3, 0, { outline: 0.015 });
  e.add(at(part(new THREE.CylinderGeometry(1.1, 1.1, 0.2, 12, 1, false, -Math.PI / 2, Math.PI), 0x5a3a24, { outline: 0.015 }), 0, 3.4, 0.3, 0, -Math.PI / 2, 0));
  // rosace (vitrail lumineux)
  const rose = new THREE.CircleGeometry(1.3, 16);
  e.add(at(part(rose, 0x3a5a9a, { kind: 'flat', outline: 0 }), 0, 7.6, 0.06));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    e.add(at(part(G.sphere(0.32, 8, 5), [0xd23a3a, 0xf0c030, 0x4a9a5a, 0xe86aa8][i % 4], { kind: 'flat', outline: 0 }), Math.cos(a) * 0.75, 7.6 + Math.sin(a) * 0.75, 0.08));
  }
  e.add(at(part(G.torus(1.35, 0.12, 6, 20), 0xc8bb9c, { outline: 0.01 }), 0, 7.6, 0.1));
  // clocher
  const tx = 0;
  const tz = -3;
  box(e, 4.2, 9, 4.2, stone, tx, 15, tz, 0, { outline: 0.03 });
  for (const sx of [-1, 1]) {
    box(e, 0.9, 2.2, 4.3, 0x2d2a28, tx + sx * 0.8, 19.5, tz, 0, { outline: 0 });
    box(e, 4.3, 2.2, 0.9, 0x2d2a28, tx, 19.5, tz + sx * 0.8, 0, { outline: 0 });
  }
  cyl(e, 0.75, 0.12, 0xf9f6ec, tx, 0, tz + 2.12, { outline: 0.012 }).rotation.x = Math.PI / 2;
  e.children[e.children.length - 1].position.set(tx, 17.2, tz + 2.12);
  e.add(at(part(G.cone(3.2, 7.5, 4), C.slate, { outline: 0.03 }), tx, 24 + 3.75, tz, Math.PI / 4));
  cyl(e, 0.05, 1.6, 0x8a7a40, tx, 31.4, tz, { outline: 0.008 }, 6);
  // coq (silhouette dorée)
  const coq = cutout([[-0.5, 0], [0.4, 0], [0.55, 0.35], [0.4, 0.75], [0.6, 0.95], [0.3, 1.0], [0.15, 0.6], [-0.2, 0.5], [-0.5, 0.9], [-0.7, 0.4]], 0.06);
  e.add(at(part(coq, 0xe0b040, { outline: 0.012, kind: 'glossy' }), tx, 32.9, tz, 0.4));
}

// --- L'arène -------------------------------------------------------------------------

export function buildMarche(group) {
  const rnd = seeded(2026);
  const atlas = createAtlas(2048);
  const near = new THREE.Group(); // près du ring : projette des ombres
  const far = new THREE.Group();
  near.name = 'près';
  far.name = 'loin';
  group.add(near, far);
  const flags = [];

  // Ciel, collines, nuages
  buildSky(group, [[0, 0xe8f1f2], [0.08, 0xbfe0f2], [0.35, 0x8cc4ea], [1, 0x5f9fdc]]);
  const backdrop = new THREE.Group();
  backdrop.name = 'fond';
  group.add(backdrop);
  const hillColors = [0x8fb86a, 0x7aa35a, 0x9cc27a, 0x6f9a50];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd.range(-0.1, 0.1);
    const r = i % 2 ? 84 : 100;
    const h = rnd.range(9, 18);
    const hill = at(part(cutout(hillShape(r * 0.95, h, 2 + (i % 2), rnd), 0.4), hillColors[i % 4], { kind: 'cardboard', outline: 0.15 }), Math.sin(a) * r, -1, Math.cos(a) * r, a + Math.PI);
    backdrop.add(hill);
  }
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + rnd.range(-0.2, 0.2);
    const r = rnd.range(80, 110);
    const cloud = at(part(cutout(cloudShape(rnd.range(10, 18), rnd.range(3.5, 6), 4 + (i % 3), rnd), 0.5), 0xfbf8f0, { kind: 'cardboard', outline: 0.15 }), Math.sin(a) * r, rnd.range(22, 42), Math.cos(a) * r, a + Math.PI);
    backdrop.add(cloud);
  }
  bake(backdrop, { wobble: 0.6, wobbleFreq: 0.08 });

  // Sol : pavés + éventails dans la zone de combat
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), papierMaterial(0xffffff, 'decor', { map: cobbleTexture() }));
  ground.material.map.repeat.set(50, 50);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(H * 2 + 0.6, H * 2 + 0.6), papierMaterial(0xffffff, 'decor', { map: fanTexture() }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.004;
  ring.receiveShadow = true;
  group.add(ring);
  // bordure de pierre (caniveau) autour des éventails
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const b = at(part(G.box(H * 2 + 1.2, 0.06, 0.3), 0xcfc5ae, { outline: 0.01 }), Math.sin(a) * (H + 0.45), 0.03, Math.cos(a) * (H + 0.45), a);
    near.add(b);
  }

  // Barrières tout autour (avec une ouverture aux coins)
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    for (let k = -3; k <= 3; k++) {
      const along = k * 2.3;
      const d = H + 0.95;
      const b = barrier(near);
      at(b, Math.sin(a) * d + Math.cos(a) * along, 0, Math.cos(a) * d - Math.sin(a) * along, a + rnd.range(-0.04, 0.04));
    }
  }

  // --- Le fond (-z) : étals, mairie, maisons, café ---
  const stallsDef = [
    [-13.5, -16.2, 0, 'fleurs', '#c8413b', ['FLEURS', 'Pots de départ']],
    [-7.2, -16.6, 0.08, 'fruits', '#2f8f4e', ['PROMESSES', '0,00 € le kilo']],
    [7.2, -16.6, -0.08, 'legumes', '#e08a1e', ['SALADES', '1,50 € (les vraies)']],
    [13.5, -16.2, 0, 'fromage', '#2a4fa8', ['LE PLATEAU', '49,30 €']],
    [-16.6, -7, Math.PI / 2, 'poisson', '#3a8ab8', ['NOYER LE POISSON', 'gratuit']],
    [-16.6, 6, Math.PI / 2, 'pain', '#b8702a', ['LANGUE DE BOIS', 'EN PROMO !']],
    [16.6, -7, -Math.PI / 2, 'legumes', '#7a4a8a', ['CAROTTES', "c'est cuit"]],
    [16.6, 6, -Math.PI / 2, 'fruits', '#c8413b', ['PETITES PHRASES', '2 € les 3']],
    [-7, 16.6, Math.PI, 'fromage', '#e08a1e', ['DÉBAT', 'à point']],
    [7, 16.6, Math.PI, 'pain', '#2f8f4e', ['BAGUETTE', '1,10 €']],
  ];
  const merchants = [];
  stallsDef.forEach(([x, z, ry, kind, awning, lines], i) => {
    const s = stall(far, atlas, rnd, x, z, ry, kind, awning);
    const sl = slate(atlas, lines, i * 7 + 1);
    // ardoise posée de biais sur le devant
    const board = at(new THREE.Group(), 1.35, 0.95, 0.95, 0, -0.25);
    board.add(at(part(G.box(0.98, 0.7, 0.04), 0x8a5a32, { outline: 0.012 }), 0, 0.3, -0.03));
    board.add(at(sl, 0, 0.3, 0.0));
    s.add(board);
    // le marchand derrière l'étal
    const local = new THREE.Vector3(rnd.range(-1, 1), 0, -1.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    merchants.push({ x: x + local.x, y: 0, z: z + local.z, ry, type: 'calm', clothes: rnd.pick([0xe6e0d0, 0x3b5fa8, 0x8a6a4a]) });
  });

  mairie(far, atlas, 0, -26);
  flag(flags, far, -1.6, 8.6, -24.6, 0.5);
  flag(flags, far, 1.6, 8.6, -24.6, -0.5, 1.6, true);
  const left = [
    { w: 6.5, floors: 2, shop: { name: 'Café de la Mairie', color: 0x8a2a2a, awning: '#b8402f', sub: 'Plat du jour : la soupe à la grimace' } },
    { w: 5.5, floors: 3, shop: { name: 'Boulangerie', color: 0x3a5a8a, awning: '#e0b040', sub: 'Pain au chocolat (ou chocolatine)' } },
    { w: 5, floors: 2 },
  ];
  const right = [
    { w: 5.5, floors: 2, shop: { name: 'Tabac — Presse', color: 0x2f5a3a, awning: null, sub: 'Les sondages du jour' } },
    { w: 6, floors: 3, shop: { name: 'Pharmacie', color: 0x2a8a5a, awning: null } },
    { w: 5, floors: 2, roof: 'slate' },
  ];
  let xl = -7.5;
  for (const def of left) {
    facade(far, atlas, rnd, { x: xl - def.w / 2, z: -24, wall: rnd.pick(WALLS), shutter: rnd.pick(SHUTTERS), ...def });
    xl -= def.w + 0.05;
  }
  let xr = 7.5;
  for (const def of right) {
    facade(far, atlas, rnd, { x: xr + def.w / 2, z: -24, wall: rnd.pick(WALLS), shutter: rnd.pick(SHUTTERS), ...def });
    xr += def.w + 0.05;
  }
  // carotte du tabac (losange rouge) et croix de pharmacie (verte, lumineuse)
  far.add(at(part(G.cone(0.4, 0.6, 4), 0xd23a3a, { outline: 0.012 }), 7.5 + 5.5 / 2 + 2.3, 3.75, -23.3, Math.PI / 4));
  far.add(at(part(G.cone(0.4, 0.6, 4), 0xd23a3a, { outline: 0.012 }), 7.5 + 5.5 / 2 + 2.3, 3.15, -23.3, Math.PI / 4, Math.PI));
  const px = 7.5 + 5.55 + 3;
  for (const [w, h] of [[0.9, 0.3], [0.3, 0.9]]) far.add(at(part(G.box(w, h, 0.12), 0x3ad06a, { kind: 'glow', outline: 0.015 }), px + 2.75, 4.7, -23.15, Math.PI / 2));
  box(far, 0.06, 0.06, 0.5, 0x2d2d2d, px + 2.75, 4.65, -23.75, 0, { outline: 0 });

  // Terrasse du café (devant le café, à gauche de la mairie)
  const cafeSeats = [];
  for (let i = 0; i < 4; i++) cafeSeats.push(cafeTable(far, -12 + (i % 2) * 2.1 + rnd.range(-0.2, 0.2), -21.2 + Math.floor(i / 2) * 1.6, rnd));
  for (const px2 of [-13, -10.6]) {
    cyl(far, 0.03, 2.4, 0x2d2d2d, px2, 0, -20.3, { outline: 0.006 }, 6);
    far.add(at(part(G.cone(1.25, 0.6, 8), 0xb8402f, { outline: 0.015, kind: 'drape' }), px2, 2.6, -20.3));
  }

  // Maisons sur les côtés et derrière (tout le tour de la place)
  const ring2 = [
    // côté gauche (x < 0), face +x
    ...[[-25, -15], [-25, -8.5], [-25, -2.5], [-25, 4], [-25, 10.5], [-25, 17]].map(([x, z], i) => ({ x, z, ry: Math.PI / 2, w: 6.4, floors: 2 + (i % 2), roof: i === 3 ? 'slate' : 'tile', shop: i === 1 ? { name: 'Quincaillerie', color: 0x6a4a2a, awning: '#3a6a8a' } : i === 4 ? { name: "L'Hair du temps", color: 0x8a4a7a, awning: null, sub: 'Coupe au carré : 15 €' } : null })),
    // côté droit (x > 0), face -x
    ...[[25, -15], [25, -8.5], [25, -2.5], [25, 4], [25, 10.5], [25, 17]].map(([x, z], i) => ({ x, z, ry: -Math.PI / 2, w: 6.4, floors: 2 + ((i + 1) % 2), roof: i === 2 ? 'slate' : 'tile', shop: i === 3 ? { name: 'Boucherie', color: 0x9a2a2a, awning: '#c8413b' } : i === 0 ? { name: 'Librairie', color: 0x2a4a6a, awning: '#2f8f4e', sub: 'Mémoires de ministres : -70 %' } : null })),
    // devant (z > 0), face -z, de part et d'autre de l'église
    ...[[-20, 26], [-13.5, 26], [13.5, 26], [20, 26]].map(([x, z], i) => ({ x, z, ry: Math.PI, w: 6.4, floors: 2 + (i % 2), shop: i === 2 ? { name: 'Crêperie', color: 0xb86a2a, awning: '#f0c030' } : null })),
  ];
  for (const def of ring2) facade(far, atlas, rnd, { wall: rnd.pick(WALLS), shutter: rnd.pick(SHUTTERS), ...def });
  eglise(far, atlas, 0, 27.5, Math.PI);

  // Platanes, lampadaires, bancs, fontaine, panneaux électoraux
  for (const [x, z] of [[-19.5, -12], [-19.5, -1], [-19.5, 10], [19.5, -12], [19.5, -1], [19.5, 10], [-11, 20.5], [11, 20.5]]) platane(far, rnd, x, z, rnd.range(0.95, 1.15));
  for (const [x, z, ry] of [[-15, -19.5, 0], [15, -19.5, 0], [-18.2, 9.2, Math.PI / 2], [19.5, 4.5, -Math.PI / 2], [-15, 19.5, Math.PI], [15, 19.5, Math.PI]]) streetLamp(far, x, z, ry);
  for (const [x, z, ry] of [[-21.5, -6.5, Math.PI / 2], [-21.5, 15, Math.PI / 2], [21.5, -6.5, -Math.PI / 2]]) bench(far, x, z, ry);
  fountain(far, -21, 3);
  electionBoards(far, atlas, 21.6, 14, -Math.PI / 2);

  // Guirlandes de fanions au-dessus de la place
  const tricolore = [0x2a4fa8, 0xf3efe4, 0xd23a3a];
  const fete = [0xd23a3a, 0xf0c030, 0x2f8f4e, 0x2a4fa8, 0xe86aa8];
  const bunting = [
    buildBunting(new THREE.Vector3(-24.5, 9.5, -17), new THREE.Vector3(24.5, 9.5, -17), tricolore, { sag: 1.4 }),
    buildBunting(new THREE.Vector3(-24.5, 10.2, -5), new THREE.Vector3(24.5, 10.2, -5), fete, { sag: 1.8 }),
    buildBunting(new THREE.Vector3(-24.5, 10.2, 7), new THREE.Vector3(24.5, 10.2, 7), tricolore, { sag: 1.8 }),
    buildBunting(new THREE.Vector3(-24.5, 9.5, 22), new THREE.Vector3(24.5, 9.5, 22), fete, { sag: 1.4 }),
  ];
  bunting.forEach((b) => group.add(b));

  // Fusion de tout le décor fixe
  bake(near, { wobble: 0.025, castShadow: true, receiveShadow: true });
  bake(far, { wobble: 0.07, wobbleFreq: 0.5 });
  atlas.finish();

  // La foule, derrière les barrières (assez loin pour que la caméra épaule ne la traverse pas)
  const people = [...merchants];
  const center = { x: 0, z: 0 };
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    for (const [d, skip] of [[13, 0.5], [14.2, 0.65]]) {
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const from = { x: sa * d + ca * -11.5, z: ca * d - sa * -11.5 };
      const to = { x: sa * d + ca * 11.5, z: ca * d - sa * 11.5 };
      people.push(...rowOfPeople(from, to, 0.9, 0, center, { rnd, skip, jitter: 0.6 }));
    }
  }
  // clients du café (assis)
  cafeSeats.forEach((pair, i) => {
    for (const [k, seat] of pair.entries()) if (k === 0 || i % 2) people.push({ ...seat, y: 0.475, sit: true, type: 'calm' });
  });
  // passants devant les maisons
  for (let i = 0; i < 10; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd.range(18.5, 22);
    const x = Math.max(-22, Math.min(22, Math.sin(a) * r));
    const z = Math.max(-22, Math.min(22, Math.cos(a) * r));
    people.push({ x, y: 0, z, ry: rnd() * 6, type: 'calm' });
  }
  const crowd = createCrowd(people, { seed: 9 });
  crowd.group.name = 'foule';
  group.add(crowd.group);

  // Pigeons : picorent, s'envolent sur les gros coups
  const pigeons = createPigeons(group, rnd);

  return {
    background: 0xd9ebf2,
    fog: [45, 150],
    hemi: [0xe4f0ff, 0x8a7a60, 1.25],
    sun: [0xfff2da, 2.5],
    sunPosition: [10, 18, 9],
    update(dt, time, focus, excitement) {
      crowd.update(dt, time, focus, excitement);
      swayBunting(bunting, time);
      waveFlags(flags, time);
      pigeons.update(dt, time, excitement);
    },
  };
}

// --- Pigeons -------------------------------------------------------------------------
function createPigeons(group, rnd) {
  const N = 16;
  const bodyGeo = new THREE.SphereGeometry(0.13, 8, 6).scale(1, 0.85, 1.5);
  const headGeo = new THREE.SphereGeometry(0.075, 7, 5);
  const wingGeo = new THREE.SphereGeometry(0.12, 6, 4).scale(1.6, 0.2, 0.9).translate(0.17, 0, 0);
  const grey = papierMaterial(0x8f949c, 'paper');
  const dark = papierMaterial(0x5d6470, 'paper');
  const body = new THREE.InstancedMesh(bodyGeo, grey, N);
  const head = new THREE.InstancedMesh(headGeo, dark, N);
  const wings = new THREE.InstancedMesh(wingGeo, grey, N * 2);
  for (const m of [body, head, wings]) {
    m.frustumCulled = false;
    group.add(m);
  }
  // perchoirs : marches de la mairie, bord de la fontaine, pavés entre les étals
  const spots = [];
  for (let i = 0; i < N; i++) {
    const r = rnd();
    if (r < 0.35) spots.push({ x: rnd.range(-2.6, 2.6), y: 0.72, z: rnd.range(-25.2, -24.8) });
    else if (r < 0.6) spots.push({ x: -21 + Math.cos(i) * 2.1, y: 0.6, z: 3 + Math.sin(i) * 2.1 });
    else spots.push({ x: rnd.range(-6, 6), y: 0, z: rnd.range(-19, -17.5) });
  }
  const birds = spots.map((s) => ({ home: s, x: s.x, y: s.y, z: s.z, ry: rnd() * 6, fly: 0, t: rnd() * 10, phase: rnd() * 6 }));
  const M = new THREE.Matrix4();
  const P = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  let scared = 0;
  return {
    update(dt, time, excitement) {
      if (excitement > 0.55 && scared <= 0) scared = 7; // ils s'envolent et reviennent 7 s plus tard
      scared -= dt;
      birds.forEach((b, i) => {
        const flying = scared > 0;
        b.fly += ((flying ? 1 : 0) - b.fly) * Math.min(1, dt * (flying ? 3 : 0.8));
        // en vol : cercle au-dessus de la place
        const a = time * 0.6 + b.phase;
        const fx = Math.cos(a) * 12;
        const fz = Math.sin(a) * 12 - 5;
        const fy = 11 + Math.sin(time + b.phase) * 1.5;
        const k = b.fly * b.fly * (3 - 2 * b.fly);
        b.x = b.home.x + (fx - b.home.x) * k;
        b.y = b.home.y + (fy - b.home.y) * k;
        b.z = b.home.z + (fz - b.home.z) * k;
        const peck = b.fly < 0.05 ? Math.max(0, Math.sin(time * 3 + b.phase * 2)) ** 8 : 0;
        const ry = b.fly > 0.3 ? -a : b.ry + Math.sin(time * 0.5 + b.phase) * 0.6;
        P.compose(v.set(b.x, b.y + 0.12, b.z), q.setFromEuler(e.set(0, ry, 0)), one);
        body.setMatrixAt(i, P);
        M.multiplyMatrices(P, new THREE.Matrix4().compose(v.set(0, 0.1 - peck * 0.12, 0.17 + peck * 0.05), q.identity(), one));
        head.setMatrixAt(i, M);
        const flap = b.fly > 0.1 ? Math.sin(time * 18 + b.phase) * 0.9 : -0.1;
        for (const s of [0, 1]) {
          const side = s ? 1 : -1;
          M.multiplyMatrices(P, new THREE.Matrix4().compose(v.set(side * 0.08, 0.05, 0), q.setFromEuler(e.set(0, s ? 0 : Math.PI, flap)), one));
          wings.setMatrixAt(i * 2 + s, M);
        }
      });
      body.instanceMatrix.needsUpdate = true;
      head.instanceMatrix.needsUpdate = true;
      wings.instanceMatrix.needsUpdate = true;
    },
  };
}
