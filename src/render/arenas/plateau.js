// Le Plateau Télé, style carnaval : une émission de débat (inventée) en direct, construite
// en carton peint, comme un vrai décor de studio. On se bat sur le plateau brillant. Au fond
// (vue télé) : le mur d'écrans, le bandeau d'infos qui défile, la table des présentateurs et
// les pupitres des invités. Autour : le public sur ses gradins, le panneau « APPLAUDISSEZ »
// qui s'allume sur les gros coups, les caméras qui suivent le combat, la grue, les
// projecteurs sur leur structure métallique, et l'envers du décor (panneaux de carton
// tenus par des tasseaux).

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '../../game/arena.js';
import { papierMaterial } from '../papier.js';
import { seeded, shade, at, part, G, box, cyl, bake, createAtlas, paintText, paintBackground, FONTS } from './kit.js';
import { createCrowd, rowOfPeople } from './crowd.js';

const H = ARENA_HALF_SIZE;
const C = {
  floor: 0x161a30,
  steel: 0x8a929c,
  steelDark: 0x3a3f48,
  black: 0x1a1b22,
  cyan: 0x29d3ff,
  pink: 0xff4fcf,
  gold: 0xf2c440,
  wood: 0xb08a5a,
  card: 0xc8b48a, // carton brut (envers du décor)
};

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
// Sol du plateau : laque sombre, grand logo rond, lignes lumineuses
function stageTexture() {
  return (texCache.stage ??= canvasTex(2048, (ctx, s) => {
    paintBackground(ctx, s, s, '#1b2040', { strokes: 60, amount: 0.03, seed: 2 });
    // dalles
    ctx.strokeStyle = 'rgba(120, 140, 220, 0.16)';
    ctx.lineWidth = 3;
    for (let i = 1; i < 10; i++) {
      const p = (i * s) / 10;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, s);
      ctx.moveTo(0, p);
      ctx.lineTo(s, p);
      ctx.stroke();
    }
    // logo central : cercles et étoile
    const c = s / 2;
    for (const [r, col, w] of [[0.3, 'rgba(41,211,255,0.55)', 14], [0.27, 'rgba(255,79,207,0.45)', 6], [0.16, 'rgba(242,196,64,0.4)', 8]]) {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(c, c, s * r, 0, Math.PI * 2);
      ctx.stroke();
    }
    paintText(ctx, 'LE GRAND DÉBAT', c, c, s * 0.05, 'rgba(255,255,255,0.22)', { jitter: 0.3, seed: 4 });
    // bord lumineux
    ctx.strokeStyle = 'rgba(41,211,255,0.8)';
    ctx.lineWidth = 12;
    ctx.strokeRect(s * 0.012, s * 0.012, s * 0.976, s * 0.976);
  }));
}

// Mur d'écrans : une seule grande image, découpée sur des écrans séparés par des bords noirs
function screenWallImage(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#1f3fbf');
  g.addColorStop(0.55, '#5a2a9a');
  g.addColorStop(1, '#c4237a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // rayons
  ctx.save();
  ctx.translate(w / 2, h * 0.45);
  for (let k = 0; k < 24; k++) {
    ctx.rotate((Math.PI * 2) / 24);
    ctx.fillStyle = k % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, -w * 0.13);
    ctx.lineTo(w, w * 0.13);
    ctx.fill();
  }
  ctx.restore();
  paintText(ctx, 'LE GRAND', w / 2, h * 0.3, h * 0.13, '#ffffff', { outline: '#1a1030', outlineWidth: h * 0.02, seed: 3 });
  paintText(ctx, 'DÉBAT', w / 2, h * 0.5, h * 0.24, '#ffd23f', { outline: '#1a1030', outlineWidth: h * 0.025, seed: 5 });
  paintText(ctx, '— ce soir, on règle ça dehors —', w / 2, h * 0.68, h * 0.055, '#ffffff', { font: FONTS.chalk, weight: '700', seed: 6 });
  // pastille DIRECT
  ctx.fillStyle = '#ff3b3b';
  ctx.beginPath();
  ctx.roundRect(w * 0.04, h * 0.06, w * 0.14, h * 0.09, h * 0.02);
  ctx.fill();
  paintText(ctx, '● DIRECT', w * 0.11, h * 0.105, h * 0.05, '#ffffff', { jitter: 0.2, seed: 1 });
  // temps de parole (pour rire : tout le monde a parlé « trop »)
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(w * 0.74, h * 0.06, w * 0.22, h * 0.2);
  paintText(ctx, 'TEMPS DE PAROLE', w * 0.85, h * 0.1, h * 0.032, '#ffffff', { jitter: 0.1, seed: 2 });
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = i ? '#ff4fcf' : '#29d3ff';
    ctx.fillRect(w * 0.76, h * (0.15 + i * 0.05), w * 0.18 * (i ? 1 : 0.97), h * 0.03);
    paintText(ctx, 'TROP', w * 0.85, h * (0.165 + i * 0.05), h * 0.025, '#1a1030', { jitter: 0.1, seed: 7 + i });
  }
}

// Bandeau d'infos (défile en boucle)
const HEADLINES = [
  'SONDAGE : 112 % des Français ont un avis',
  'MÉTÉO : averses de petites phrases sur tout le pays',
  'DIRECT : le débat dégénère (encore)',
  'BOURSE : la langue de bois en forte hausse',
  'SPORT : nouveau record du monde de reculade',
  'CULTURE : sortie du 14e livre de mémoires de la semaine',
  'URGENT : un ministre aperçu dans le métro',
];
function tickerTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 4096;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f2c440';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = `900 40px ${FONTS.paint}`;
  ctx.textBaseline = 'middle';
  let x = 20;
  let i = 0;
  while (x < canvas.width) {
    const t = HEADLINES[i % HEADLINES.length];
    ctx.fillStyle = '#c41f3a';
    ctx.fillRect(x, 10, 26, 44);
    x += 40;
    ctx.fillStyle = '#1a1030';
    ctx.fillText(t, x, 34);
    x += ctx.measureText(t).width + 40;
    i++;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// Caméra de studio sur pied (tête orientable, suit le combat)
function studioCamera(g, x, z, heads) {
  const c = at(new THREE.Group(), x, 0, z);
  g.add(c);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    c.add(at(part(G.box(0.08, 0.08, 0.9), C.steelDark, { outline: 0.008 }), Math.sin(a) * 0.4, 0.15, Math.cos(a) * 0.4, a));
    c.add(at(part(G.sphere(0.08, 6, 4), C.black, { outline: 0 }), Math.sin(a) * 0.8, 0.08, Math.cos(a) * 0.8));
  }
  cyl(c, 0.09, 1.2, C.steel, 0, 0.1, 0, { outline: 0.008 }, 8);
  // tête (animée à part : pas fusionnée)
  const head = new THREE.Group();
  head.position.set(x, 1.45, z);
  const body = new THREE.Mesh(G.box(0.45, 0.45, 0.9), papierMaterial(0x2a2d38, 'glossy'));
  const lens = new THREE.Mesh(G.cyl(0.14, 0.17, 0.3, 12), papierMaterial(0x15161c, 'glossy'));
  lens.rotation.x = Math.PI / 2;
  lens.position.z = 0.55;
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.12, 12), new THREE.MeshBasicMaterial({ color: 0x5a7aaa }));
  glass.position.z = 0.71;
  const tally = new THREE.Mesh(G.box(0.12, 0.08, 0.04), new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
  tally.position.set(0, 0.27, 0.3);
  const monitor = new THREE.Mesh(G.box(0.36, 0.26, 0.08), new THREE.MeshBasicMaterial({ color: 0x3a6ad0 }));
  monitor.position.set(0, 0.05, -0.5);
  head.add(body, lens, glass, tally, monitor);
  heads.push(head);
  return c;
}

// Projecteur (sur la structure)
function spotlight(g, x, y, z, color) {
  const s = at(new THREE.Group(), x, y, z);
  g.add(s);
  box(s, 0.06, 0.4, 0.06, C.steelDark, 0, -0.4, 0, 0, { outline: 0 });
  s.add(at(part(G.cyl(0.22, 0.28, 0.6, 10), C.black, { outline: 0.01 }), 0, -0.65, 0, 0, 0.6));
  s.add(at(part(new THREE.CircleGeometry(0.24, 10), color, { kind: 'glow', outline: 0 }), 0, -0.85, 0.2, 0, Math.PI / 2 + 0.6));
}

// Gradin droit du public (le long d'un côté), face au centre. Renvoie les places.
function bleachers(g, x, z, ry, length, rows, rnd) {
  const b = at(new THREE.Group(), x, 0, z, ry);
  g.add(b);
  const seats = [];
  for (let r = 0; r < rows; r++) {
    const y = r * 0.55;
    box(b, length, 0.55 + y, 1.1, r % 2 ? 0x2a2f4a : 0x323858, 0, 0, -r * 1.1, 0, { outline: 0.012 });
    box(b, length, 0.08, 0.12, C.cyan, 0, y + 0.5, -r * 1.1 + 0.52, 0, { outline: 0, kind: 'glow' });
    for (let s = -length / 2 + 0.5; s < length / 2 - 0.3; s += 0.8) {
      box(b, 0.6, 0.12, 0.5, 0xd8344a, s, y + 0.55, -r * 1.1 - 0.15, 0, { outline: 0 });
      if (rnd() < 0.55) seats.push(new THREE.Vector3(s + rnd.range(-0.1, 0.1), y + 0.67, -r * 1.1 - 0.25));
    }
  }
  // garde-corps
  box(b, length, 0.06, 0.06, C.steel, 0, 1.05, 0.62, 0, { outline: 0.006 });
  for (let s = -length / 2; s <= length / 2; s += 2) box(b, 0.05, 1.05, 0.05, C.steel, s, 0, 0.62, 0, { outline: 0.006 });
  // envers du décor : dos du gradin en carton tenu par des tasseaux
  box(b, length, rows * 0.55 + 1.6, 0.08, C.card, 0, 0, -rows * 1.1 + 0.4, 0, { outline: 0.015, kind: 'cardboard' });
  // places en coordonnées de l'arène
  b.updateMatrixWorld(true);
  return seats.map((p) => {
    p.applyMatrix4(b.matrixWorld);
    return { x: p.x, y: p.y, z: p.z, ry, sit: true };
  });
}

// Panneau de carton du décor, vu de dos (avec ses tasseaux et son contrepoids)
function flat(g, x, z, ry, w, h, front) {
  const f = at(new THREE.Group(), x, 0, z, ry);
  g.add(f);
  box(f, w, h, 0.1, front, 0, 0, 0, 0, { outline: 0.02, kind: 'cardboard' });
  box(f, w, h, 0.02, C.card, 0, 0, -0.06, 0, { outline: 0, kind: 'cardboard' });
  for (const sx of [-w / 2 + 0.3, w / 2 - 0.3]) {
    // tasseau en biais + sac de sable
    f.add(at(part(G.box(0.08, h * 0.9, 0.08), C.wood, { outline: 0.008 }), sx, h * 0.42, -0.9, 0, -0.55));
    box(f, 0.4, 0.25, 0.5, 0x8a7a5a, sx, 0, -1.75, 0, { outline: 0.008, kind: 'drape' });
  }
  box(f, w, 0.08, 0.08, C.wood, 0, h * 0.5, -0.1, 0, { outline: 0.006 });
}

export function buildPlateau(group) {
  const rnd = seeded(2027);
  const atlas = createAtlas(2048);
  const near = new THREE.Group();
  const far = new THREE.Group();
  near.name = 'près';
  far.name = 'loin';
  group.add(near, far);
  const cameraHeads = [];

  // --- Sol ---
  const studioFloor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), papierMaterial(0x0f1120, 'cardboard'));
  studioFloor.rotation.x = -Math.PI / 2;
  studioFloor.receiveShadow = true;
  group.add(studioFloor);
  const stage = new THREE.Mesh(new THREE.PlaneGeometry(H * 2 + 0.8, H * 2 + 0.8), papierMaterial(0xffffff, 'cardboard', { map: stageTexture() }));
  stage.rotation.x = -Math.PI / 2;
  stage.position.y = 0.004;
  stage.receiveShadow = true;
  group.add(stage);
  // bord du plateau : marche lumineuse
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const d = H + 0.65;
    near.add(at(part(G.box(H * 2 + 1.6, 0.14, 0.45), 0x262b48, { outline: 0.012 }), Math.sin(a) * d, 0.07, Math.cos(a) * d, a));
    near.add(at(part(G.box(H * 2 + 1.6, 0.04, 0.06), side % 2 ? C.pink : C.cyan, { kind: 'glow', outline: 0 }), Math.sin(a) * (d + 0.2), 0.12, Math.cos(a) * (d + 0.2), a));
  }

  // --- Le fond (-z) : mur d'écrans, bandeau, table des présentateurs ---
  const zw = -19;
  const wallW = 22;
  const wallH = 9.5;
  const cols = 6;
  const rowsN = 4;
  const tileW = wallW / cols;
  const tileH = wallH / rowsN;
  // on dessine l'image entière puis chaque écran en prend un morceau
  const full = document.createElement('canvas');
  full.width = 1536;
  full.height = Math.round((1536 * wallH) / wallW);
  screenWallImage(full.getContext('2d'), full.width, full.height);
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rowsN; j++) {
      const x = -wallW / 2 + (i + 0.5) * tileW;
      const y = 1.2 + (rowsN - j - 0.5) * tileH;
      // léger arrondi du mur (les écrans des bords avancent)
      const curve = Math.abs(i - (cols - 1) / 2) ** 2 * 0.35;
      const ry = -(i - (cols - 1) / 2) * 0.09;
      far.add(at(part(G.box(tileW, tileH, 0.3), 0x0a0b10, { outline: 0.012 }), x, y, zw + curve - 0.16, ry));
      const tile = atlas.sign(tileW - 0.12, tileH - 0.12, (ctx, w, h) => {
        ctx.drawImage(full, (i * full.width) / cols, (j * full.height) / rowsN, full.width / cols, full.height / rowsN, 0, 0, w, h);
      }, 50, { kind: 'flat' });
      far.add(at(tile, x, y, zw + curve + 0.005, ry));
    }
  }
  // cadre et pied du mur d'écrans
  box(far, wallW + 1.2, 1.2, 1.4, 0x22263a, 0, 0, zw - 0.3, 0, { outline: 0.02 });
  // bandeau d'infos (animé : la texture défile)
  const ticker = tickerTexture();
  const tickerMesh = new THREE.Mesh(new THREE.PlaneGeometry(wallW, 0.75), new THREE.MeshBasicMaterial({ map: ticker }));
  ticker.repeat.set(wallW / 25, 1);
  tickerMesh.position.set(0, 1.55, zw + 0.75);
  group.add(tickerMesh);
  box(far, wallW + 0.4, 0.95, 0.2, 0xc41f3a, 0, 1.08, zw + 0.6, 0, { outline: 0.015 });
  const tag = atlas.sign(2.4, 0.75, (ctx, w, h) => {
    ctx.fillStyle = '#c41f3a';
    ctx.fillRect(0, 0, w, h);
    paintText(ctx, 'INFO', w / 2, h / 2, h * 0.6, '#ffffff', { seed: 2 });
  }, 80, { kind: 'flat' });
  far.add(at(tag, -wallW / 2 - 1.0, 1.55, zw + 0.78));
  box(far, 2.6, 0.95, 0.2, 0xc41f3a, -wallW / 2 - 1.0, 1.08, zw + 0.62, 0, { outline: 0.015 });

  // table des présentateurs (arrondie, laquée) + 2 présentateurs
  const deskZ = zw + 4.2;
  for (let k = 0; k < 9; k++) {
    const a = -0.9 + (k / 8) * 1.8;
    const r = 4.5;
    const seg = at(new THREE.Group(), Math.sin(a) * r, 0, deskZ - 3.6 + Math.cos(a) * r * 0.6, a);
    box(seg, 1.15, 1.0, 0.7, 0xf2f2f6, 0, 0, 0, 0, { outline: 0.012, kind: 'glossy' });
    box(seg, 1.2, 0.08, 1.0, 0x1b1e30, 0, 1.0, -0.1, 0, { outline: 0.01, kind: 'glossy' });
    box(seg, 1.15, 0.08, 0.02, k % 2 ? C.cyan : C.pink, 0, 0.55, 0.36, 0, { outline: 0, kind: 'glow' });
    far.add(seg);
  }
  const hosts = [
    { x: -1.2, y: 0, z: deskZ - 1.3, ry: 0.25, type: 'calm', clothes: 0x2a2f45, suit: true, skirt: false },
    { x: 1.2, y: 0, z: deskZ - 1.3, ry: -0.25, type: 'calm', clothes: 0xc8413b, suit: true, skirt: true },
  ];
  // pupitres des invités, de chaque côté (vides : ils sont sur le ring !)
  for (const sx of [-1, 1]) {
    const p = at(new THREE.Group(), sx * 8.5, 0, zw + 6.2, -sx * 0.5);
    cyl(p, 0.55, 1.2, 0x1d2240, 0, 0, 0, { outline: 0.015 }, 6, 0.4);
    box(p, 1.3, 0.12, 0.8, sx < 0 ? C.cyan : C.pink, 0, 1.2, 0, 0, { outline: 0.01, kind: 'glow' });
    box(p, 0.9, 0.35, 0.05, 0xffffff, 0, 0.6, 0.48, 0, { outline: 0.006 });
    far.add(p);
  }
  // panneau « ANTENNE » (rouge, allumé)
  const onAir = atlas.sign(2.2, 0.6, (ctx, w, h) => {
    ctx.fillStyle = '#ff2a2a';
    ctx.fillRect(0, 0, w, h);
    paintText(ctx, 'ANTENNE', w / 2, h / 2, h * 0.62, '#fff4f0', { seed: 8, jitter: 0.3 });
  }, 90, { kind: 'flat' });
  far.add(at(onAir, wallW / 2 + 1.6, 8.6, zw + 0.6));
  box(far, 2.4, 0.8, 0.2, 0x22263a, wallW / 2 + 1.6, 8.2, zw + 0.45, 0, { outline: 0.012 });

  // --- Public : gradins à gauche, à droite et devant ---
  const audience = [];
  audience.push(...bleachers(far, -16.2, 0, Math.PI / 2, 22, 5, rnd));
  audience.push(...bleachers(far, 16.2, 0, -Math.PI / 2, 22, 5, rnd));
  audience.push(...bleachers(far, -9, 16.5, Math.PI, 11, 4, rnd));
  audience.push(...bleachers(far, 9, 16.5, Math.PI, 11, 4, rnd));
  // panneaux « APPLAUDISSEZ » (s'allument sur les gros coups)
  const applause = [];
  for (const [x, y, z, ry] of [[-16.2, 6.4, 0, Math.PI / 2], [16.2, 6.4, 0, -Math.PI / 2], [0, 7.2, 17.2, Math.PI]]) {
    const holder = at(new THREE.Group(), x, y, z, ry);
    group.add(holder);
    holder.add(at(new THREE.Mesh(G.box(5.4, 1.1, 0.25), papierMaterial(0x15161c, 'glossy')), 0, 0, -0.15));
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const cx = c.getContext('2d');
    cx.fillStyle = '#2a0a12';
    cx.fillRect(0, 0, 512, 96);
    paintText(cx, 'APPLAUDISSEZ !', 256, 50, 60, '#ffffff', { seed: 3, jitter: 0.4 });
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0x553333 });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.1, 0.9), mat);
    holder.add(sign);
    applause.push(mat);
  }

  // --- Devant (+z) et côtés : caméras, grue, envers du décor ---
  for (const [x, z] of [[-4.5, 13.2], [4.5, 13.2], [-13.2, -12.5], [13.2, -12.5]]) studioCamera(near, x, z, cameraHeads);
  // grue (bras articulé avec caméra au bout), au fond à droite, bien au-dessus du ring
  const crane = at(new THREE.Group(), 14.5, 0, 13.5, -2.4);
  far.add(crane);
  cyl(crane, 0.9, 0.4, C.steelDark, 0, 0, 0, { outline: 0.012 }, 10);
  cyl(crane, 0.15, 3.2, C.steel, 0, 0.4, 0, { outline: 0.01 }, 8);
  crane.add(at(part(G.box(0.25, 0.25, 9), C.steelDark, { outline: 0.012 }), 0, 3.9, 2.5, 0, -0.35));
  crane.add(at(part(G.box(0.5, 0.5, 0.7), 0x2a2d38, { outline: 0.01, kind: 'glossy' }), 0, 5.4, 6.7));
  box(crane, 0.7, 0.7, 0.7, 0x5a5a5a, 0, 1.9, -1.8, 0, { outline: 0.012 }); // contrepoids
  // panneaux de décor vus de dos, en coulisses (les coins)
  flat(far, -15.5, 15.5, Math.PI * 0.75, 5, 5.5, 0x3a4a8a);
  flat(far, 15.5, -15.5, -Math.PI * 0.25, 5, 5.5, 0x8a3a6a);
  flat(far, -15.5, -15.5, Math.PI * 0.25, 5, 5.5, 0x3a6a8a);
  // caisses de matériel (« flight cases ») et câbles
  for (const [x, z, ry] of [[-12.6, 15.0, 0.2], [-11.5, 15.3, -0.1], [12.2, 15.2, 0.3], [-17.5, -13, 0.5]]) {
    box(far, 1.0, 0.7, 0.7, 0x2a2b30, x, 0, z, ry, { outline: 0.012 });
    box(far, 1.02, 0.08, 0.72, C.steel, x, 0.35, z, ry, { outline: 0 });
  }
  for (let k = 0; k < 6; k++) {
    const pts = [];
    const sx = rnd.range(-14, 14);
    for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector3(sx + Math.sin(i * 1.3 + k) * 1.2, 0.03, 12.5 + i * 0.6));
    near.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.035, 4), cableMat));
  }
  // équipe technique (cadreurs, régisseuse avec casque)
  const crew = [
    { x: -4.5, y: 0, z: 14.2, ry: Math.PI, type: 'calm', clothes: 0x1a1a1a, suit: false, skirt: false, trousers: 0x1a1a1a },
    { x: 4.5, y: 0, z: 14.2, ry: Math.PI, type: 'calm', clothes: 0x1a1a1a, suit: false, skirt: false, trousers: 0x1a1a1a },
    { x: -13.8, y: 0, z: -13.4, ry: 0.7, type: 'calm', clothes: 0x1a1a1a, suit: false, skirt: false, trousers: 0x1a1a1a },
    { x: 13.8, y: 0, z: -13.4, ry: -0.7, type: 'calm', clothes: 0x1a1a1a, suit: false, skirt: false, trousers: 0x1a1a1a },
    { x: 0, y: 0, z: 13.6, ry: Math.PI, type: 'fan', clothes: 0x3a3a3a, suit: false, skirt: false, trousers: 0x2b3a55 },
  ];

  // --- En haut : structure de projecteurs (au-dessus de la caméra) ---
  const trussY = 11.5;
  const truss = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const ry = Math.atan2(x2 - x1, z2 - z1);
    for (const [dx, dy] of [[-0.25, 0], [0.25, 0], [0, 0.4]]) {
      const tube = at(part(G.box(0.07, 0.07, len), C.steel, { outline: 0.006 }), (x1 + x2) / 2, trussY + dy, (z1 + z2) / 2, ry);
      tube.translateX(dx);
      far.add(tube);
    }
    const n = Math.floor(len / 0.8);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const strut = at(part(G.box(0.04, 0.5, 0.04), C.steel, { outline: 0 }), x1 + (x2 - x1) * t, trussY + 0.2, z1 + (z2 - z1) * t, ry, (i % 2 ? 1 : -1) * 0.6);
      far.add(strut);
    }
  };
  const T = 13;
  truss(-T, -T, T, -T);
  truss(-T, T, T, T);
  truss(-T, -T, -T, T);
  truss(T, -T, T, T);
  truss(-T, 0, T, 0);
  for (const [x, z] of [[-T, -T], [T, -T], [-T, T], [T, T]]) cyl(far, 0.12, trussY, C.steelDark, x, 0, z, { outline: 0.01 }, 6);
  const colors = [0xfff4d8, C.cyan, C.pink, 0xfff4d8, C.gold];
  for (let i = 0; i < 10; i++) spotlight(far, -11 + i * 2.45, trussY - 0.05, i % 2 ? -T : T, colors[i % 5]);
  for (let i = 0; i < 6; i++) spotlight(far, -10 + i * 4, trussY - 0.05, 0, colors[(i + 2) % 5]);

  // Fond du studio : rideaux noirs à plis, tout autour
  const curtainR = 26;
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    box(far, 2.7, 16, 0.6, i % 2 ? 0x15161e : 0x1d1f2a, Math.sin(a) * curtainR, 0, Math.cos(a) * curtainR, a, { outline: 0, kind: 'drape' });
  }
  // néons verticaux
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13;
    box(far, 0.2, 10, 0.2, i % 2 ? C.cyan : C.pink, Math.sin(a) * (curtainR - 0.6), 1, Math.cos(a) * (curtainR - 0.6), a, { outline: 0, kind: 'glow' });
  }
  // plafond noir
  far.add(at(part(new THREE.CircleGeometry(30, 32), 0x0c0d12, { outline: 0, kind: 'flat' }), 0, 16, 0, 0, Math.PI / 2));

  bake(near, { wobble: 0.02, castShadow: true, receiveShadow: true });
  bake(far, { wobble: 0.04, wobbleFreq: 0.6 });
  atlas.finish();
  cameraHeads.forEach((h) => group.add(h));

  // Faisceaux de lumière (cônes transparents)
  const beams = [];
  const beamMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  for (const [x, z, c] of [[-7, -9, C.cyan], [7, -9, C.pink], [-8, 7, C.pink], [8, 7, C.cyan]]) {
    const geo = new THREE.ConeGeometry(2.4, 11, 20, 1, true);
    geo.translate(0, -5.5, 0);
    const beam = new THREE.Mesh(geo, beamMat(c));
    beam.position.set(x * 1.35, trussY - 0.3, z * 1.35);
    beam.userData.base = new THREE.Vector3(x, 0, z);
    group.add(beam);
    beams.push(beam);
  }

  // Le public et l'équipe
  const crowd = createCrowd([...audience, ...hosts, ...crew], {
    clothes: [0x3b5fa8, 0xc8413b, 0x3f8a52, 0xe0a93a, 0x7a4a8a, 0xe6e0d0, 0x2f9ab0, 0xd86a9a],
    seed: 33,
  });
  crowd.group.name = 'foule';
  group.add(crowd.group);

  let lit = 0;
  return {
    background: 0x0b0d18,
    fog: [40, 120],
    hemi: [0xb8c4ff, 0x3a2f4a, 1.35],
    sun: [0xffffff, 2.5],
    sunPosition: [6, 18, 12],
    update(dt, time, focus, excitement) {
      // le public applaudit un peu tout le temps (on est à la télé)
      crowd.update(dt, time, focus, Math.max(excitement, 0.12 + 0.08 * Math.sin(time * 0.3)));
      ticker.offset.x = (time * 0.035) % 1;
      // APPLAUDISSEZ s'allume sur les gros coups (et clignote)
      lit = Math.max(excitement > 0.35 ? 1 : 0, lit - dt * 0.8);
      const blink = lit > 0 && Math.sin(time * 12) > -0.3 ? 1 : 0.25;
      for (const m of applause) m.color.setScalar(0.33 + 0.67 * lit * blink);
      // les caméras visent le combat
      for (const h of cameraHeads) {
        h.rotation.y = Math.atan2(focus.x - h.position.x, focus.z - h.position.z);
        h.rotation.x = -0.08;
      }
      // les faisceaux balaient doucement
      beams.forEach((b, i) => {
        b.rotation.z = Math.sin(time * 0.4 + i * 1.7) * 0.22;
        b.rotation.x = Math.cos(time * 0.33 + i) * 0.18;
      });
    },
  };
}

const cableMat = new THREE.MeshBasicMaterial({ color: 0x0d0d10 });
