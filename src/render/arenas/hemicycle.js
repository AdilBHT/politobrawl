// L'Hémicycle, style carnaval : la salle des séances en papier mâché. On se bat sur le
// parquet « point de Hongrie », entouré d'un cordon de velours. Tout autour, les gradins
// en fer à cheval avec leurs pupitres et les députés (inventés) qui dorment, protestent ou
// s'enflamment. Au fond (vue télé) : la tribune de l'orateur, le perchoir du président,
// la grande tapisserie entre les colonnes de marbre, les drapeaux.
// Sur un gros coup, les députés bondissent et jettent leurs papiers en l'air.

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '../../game/arena.js';
import { papierMaterial } from '../papier.js';
import { seeded, shade, at, part, G, box, cyl, bake, createAtlas, paintText, paintBackground, paintBorder, FONTS, cutout } from './kit.js';
import { createCrowd } from './crowd.js';

const H = ARENA_HALF_SIZE;
const C = {
  wood: 0x8a5530,
  woodLight: 0xb07a45,
  woodDark: 0x5a3420,
  velvet: 0xb3262e,
  velvetDark: 0x7e1a22,
  gold: 0xe0b450,
  marble: 0xeee6d6,
  marbleDark: 0xcfc3ad,
  wall: 0xe8d9b8,
};

const ROWS = 6; // rangées de gradins
// distance de la 1re rangée sur les côtés (dans les coins, elle est plus loin : voir rim)
const R0 = 14.2;
const STEP_R = 1.6; // profondeur d'une rangée
const STEP_Y = 0.6; // hauteur d'une marche
const ARC = (Math.PI * 245) / 180; // les gradins font 245° autour (tout sauf le fond)
const AISLES = 6; // escaliers

// Point de la 1re rangée (+ offset vers l'extérieur) à l'angle a (0 = devant, +z).
// Courbe entre le cercle et le carré (« superellipse ») ; ry = tourné vers le centre.
const SQUARE = 4;
function rimRadius(a) {
  return R0 / (Math.abs(Math.cos(a)) ** SQUARE + Math.abs(Math.sin(a)) ** SQUARE) ** (1 / SQUARE);
}
function rim(a, offset = 0) {
  const r = rimRadius(a) + offset;
  const x = Math.sin(a) * r;
  const z = Math.cos(a) * r;
  // direction de la courbe en ce point
  const e = 0.002;
  const r2 = rimRadius(a + e) + offset;
  const tx = Math.sin(a + e) * r2 - x;
  const tz = Math.cos(a + e) * r2 - z;
  // face vers le centre : l'axe x local suit la courbe
  return { x, z, a, ry: Math.atan2(-tz, tx) + Math.PI };
}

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

// Parquet « point de Hongrie » (chevrons) + bande de tapis rouge au bord
const texCache = {};
function parquetTexture() {
  return (texCache.parquet ??= canvasTex(2048, (ctx, s) => {
    const rnd = seeded(31);
    ctx.fillStyle = '#4e301a';
    ctx.fillRect(0, 0, s, s);
    const cw = s / 30; // largeur d'une colonne de chevrons (70 cm)
    const ph = cw * 0.3;
    for (let c = 0; c < 30; c++) {
      const x0 = c * cw;
      const d = c % 2 ? 1 : -1;
      for (let y = -cw * 2; y < s + cw; y += ph) {
        const col = new THREE.Color(0x9c6a3c).offsetHSL(rnd.range(-0.01, 0.01), rnd.range(-0.06, 0.02), rnd.range(-0.06, 0.05));
        ctx.fillStyle = `#${col.getHexString()}`;
        const y1 = y + (d > 0 ? 0 : cw * 0.6);
        const y2 = y + (d > 0 ? cw * 0.6 : 0);
        ctx.beginPath();
        ctx.moveTo(x0 + 1, y1 + 1.5);
        ctx.lineTo(x0 + cw - 1, y2 + 1.5);
        ctx.lineTo(x0 + cw - 1, y2 + ph - 1.5);
        ctx.lineTo(x0 + 1, y1 + ph - 1.5);
        ctx.closePath();
        ctx.fill();
        // veinage peint
        ctx.strokeStyle = 'rgba(80, 40, 15, 0.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x0 + 4, y1 + ph * 0.5);
        ctx.lineTo(x0 + cw - 4, y2 + ph * 0.5 + rnd.range(-3, 3));
        ctx.stroke();
      }
    }
    // tapis rouge au bord, liseré doré
    const b = s * 0.035;
    ctx.fillStyle = '#9e2129';
    ctx.fillRect(0, 0, s, b);
    ctx.fillRect(0, s - b, s, b);
    ctx.fillRect(0, 0, b, s);
    ctx.fillRect(s - b, 0, b, s);
    ctx.strokeStyle = '#e0b450';
    ctx.lineWidth = 6;
    ctx.strokeRect(b, b, s - 2 * b, s - 2 * b);
    ctx.strokeStyle = 'rgba(224,180,80,0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(b * 0.35, b * 0.35, s - b * 0.7, s - b * 0.7);
    // grand médaillon central discret (une étoile de marqueterie)
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.globalAlpha = 0.35;
    for (let k = 0; k < 8; k++) {
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = k % 2 ? '#e0b060' : '#6a3a1a';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(s * 0.035, s * 0.04);
      ctx.lineTo(0, s * 0.16);
      ctx.lineTo(-s * 0.035, s * 0.04);
      ctx.fill();
    }
    ctx.restore();
  }));
}

function carpetTexture() {
  return (texCache.carpet ??= canvasTex(256, (ctx, s) => {
    paintBackground(ctx, s, s, '#8e1f27', { strokes: 30, amount: 0.04, seed: 4 });
    ctx.fillStyle = 'rgba(224,180,80,0.25)';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      ctx.beginPath();
      ctx.arc(i * 64 + 32, j * 64 + 32, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 40));
}

// La grande tapisserie (une fresque inventée : arcades et petits personnages)
function tapestry(ctx, w, h) {
  const rnd = seeded(8);
  paintBackground(ctx, w, h, '#d9c49a', { strokes: 40, seed: 12 });
  // perspective d'arcades
  ctx.fillStyle = '#c6ab7a';
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
  for (let k = 0; k < 3; k++) {
    const aw = w * (0.5 - k * 0.12);
    const ah = h * (0.7 - k * 0.15);
    ctx.strokeStyle = `rgba(120, 90, 50, ${0.7 - k * 0.15})`;
    ctx.lineWidth = w * 0.02;
    ctx.beginPath();
    ctx.moveTo(w / 2 - aw / 2, h * 0.65);
    ctx.lineTo(w / 2 - aw / 2, h * 0.65 - ah * 0.55);
    ctx.arc(w / 2, h * 0.65 - ah * 0.55, aw / 2, Math.PI, 0);
    ctx.lineTo(w / 2 + aw / 2, h * 0.65);
    ctx.stroke();
  }
  ctx.fillStyle = '#9fc0d8';
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.38, w * 0.1, Math.PI, 0);
  ctx.fillRect(w * 0.4, h * 0.38, w * 0.2, h * 0.22);
  ctx.fill();
  // marches et personnages en toges colorées
  for (let i = 0; i < 26; i++) {
    const x = rnd.range(0.06, 0.94) * w;
    const y = (rnd() < 0.5 ? 0.66 : 0.82) * h + rnd.range(-0.03, 0.03) * h;
    const col = rnd.pick(['#b8402f', '#3a5a9a', '#e0b040', '#4a8a5a', '#f2ead8', '#7a4a8a']);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.012, h * 0.06, rnd.range(-0.2, 0.2), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8c09a';
    ctx.beginPath();
    ctx.arc(x, y - h * 0.07, w * 0.008, 0, Math.PI * 2);
    ctx.fill();
  }
  // bordure tissée
  paintBorder(ctx, w, h, '#7e1a22', 0.05);
  ctx.strokeStyle = '#e0b450';
  ctx.lineWidth = 3;
  ctx.strokeRect(w * 0.05, w * 0.05, w - w * 0.1, h - w * 0.1);
}

// Colonne de marbre avec chapiteau doré
function column(g, x, z, h, r = 0.42) {
  cyl(g, r * 1.4, 0.5, C.marbleDark, x, 0, z, { outline: 0.015 }, 10);
  cyl(g, r, h - 1.2, C.marble, x, 0.5, z, { outline: 0.02 }, 14);
  for (let k = 0; k < 8; k++) cyl(g, r * 0.12, h - 1.3, shade(C.marble, -0.06), x + Math.cos((k / 8) * Math.PI * 2) * r * 0.95, 0.55, z + Math.sin((k / 8) * Math.PI * 2) * r * 0.95, { outline: 0 }, 4);
  cyl(g, r * 1.5, 0.55, C.gold, x, h - 0.7, z, { outline: 0.015, kind: 'glossy' }, 10, r * 1.1);
  box(g, r * 3.2, 0.2, r * 3.2, C.marbleDark, x, h - 0.2, z, 0, { outline: 0.012 });
}

// Pupitre + siège d'une place (face au centre). p = place sur la courbe, y = hauteur du sol
function seatSegment(g, p, y, width) {
  const s = at(new THREE.Group(), p.x, y, p.z, p.ry);
  g.add(s);
  // marche (contremarche en bois)
  box(s, width + 0.02, STEP_Y, STEP_R, C.woodDark, 0, -STEP_Y, 0.05, 0, { outline: 0 });
  // pupitre (devant le siège, côté centre)
  box(s, width, 0.85, 0.12, C.wood, 0, 0, 0.62, 0, { outline: 0.012 });
  box(s, width + 0.04, 0.06, 0.5, C.woodLight, 0, 0.82, 0.45, 0, { outline: 0.01 }).rotation.x = 0.12;
  // fauteuil de velours
  box(s, width * 0.62, 0.42, 0.5, C.velvet, 0, 0, -0.1, 0, { outline: 0.01, kind: 'drape' });
  box(s, width * 0.62, 0.62, 0.12, C.velvet, 0, 0.42, -0.36, 0, { outline: 0.01, kind: 'drape' });
  return s;
}

export function buildHemicycle(group) {
  const rnd = seeded(1789);
  const atlas = createAtlas(2048);
  const near = new THREE.Group();
  const far = new THREE.Group();
  near.name = 'près';
  far.name = 'loin';
  group.add(near, far);

  // --- Sol ---
  const outer = new THREE.Mesh(new THREE.CircleGeometry(60, 48), papierMaterial(0xffffff, 'drape', { map: carpetTexture() }));
  outer.rotation.x = -Math.PI / 2;
  outer.receiveShadow = true;
  group.add(outer);
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(H * 2 + 1.2, H * 2 + 1.2), papierMaterial(0xffffff, 'decor', { map: parquetTexture() }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.004;
  ring.receiveShadow = true;
  group.add(ring);

  // Cordon de velours rouge sur poteaux dorés
  const postD = H + 1.0;
  const posts = [];
  for (let side = 0; side < 4; side++) {
    for (let k = -4; k <= 4; k++) {
      const a = (side * Math.PI) / 2;
      const along = k * 2.5;
      posts.push([Math.sin(a) * postD + Math.cos(a) * along, Math.cos(a) * postD - Math.sin(a) * along, a]);
    }
  }
  for (const [x, z] of posts) {
    cyl(near, 0.2, 0.06, C.gold, x, 0, z, { outline: 0.008, kind: 'glossy' }, 10, 0.16);
    cyl(near, 0.035, 0.95, C.gold, x, 0.05, z, { outline: 0.008, kind: 'glossy' }, 8);
    near.add(at(part(G.sphere(0.07, 8, 6), C.gold, { outline: 0.008, kind: 'glossy' }), x, 1.04, z));
  }
  // cordons (petites courbes entre deux poteaux d'un même côté)
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    for (let k = -4; k < 4; k++) {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const along = (k + t) * 2.5;
        pts.push(new THREE.Vector3(Math.sin(a) * postD + Math.cos(a) * along, 0.95 - Math.sin(t * Math.PI) * 0.25, Math.cos(a) * postD - Math.sin(a) * along));
      }
      near.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.035, 5), paintRope));
    }
  }

  // --- Gradins en fer à cheval ---
  // Les rangées suivent un « carré aux coins arrondis » plutôt qu'un cercle : elles restent
  // près du ring sur les côtés, et assez loin dans les coins (la caméra épaule y passe).
  const deputies = [];
  const aisleAngles = [];
  for (let k = 0; k <= AISLES; k++) aisleAngles.push(-ARC / 2 + (ARC * k) / AISLES);
  // Places réparties régulièrement le long de la courbe, entre deux angles
  const placeAlong = (a0, a1, offset, width) => {
    const N = 64;
    const pts = [];
    let total = 0;
    for (let i = 0; i <= N; i++) {
      const p = rim(a0 + ((a1 - a0) * i) / N, offset);
      if (i) total += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      pts.push({ ...p, len: total });
    }
    const n = Math.max(1, Math.floor(total / width));
    const out = [];
    for (let k = 0; k < n; k++) {
      const target = ((k + 0.5) * total) / n;
      let i = 1;
      while (i < N && pts[i].len < target) i++;
      const t = (target - pts[i - 1].len) / Math.max(1e-6, pts[i].len - pts[i - 1].len);
      const a = pts[i - 1].a + (pts[i].a - pts[i - 1].a) * t;
      out.push({ ...rim(a, offset), w: total / n });
    }
    return out;
  };
  for (let row = 0; row < ROWS; row++) {
    const offset = row * STEP_R;
    const y = row * STEP_Y;
    for (let sec = 0; sec < AISLES; sec++) {
      for (const p of placeAlong(aisleAngles[sec] + 0.03, aisleAngles[sec + 1] - 0.03, offset, 1.4)) {
        seatSegment(far, p, y + STEP_Y, p.w + 0.03);
        if (rnd() < (row === 0 ? 0.3 : 0.42)) {
          deputies.push({ x: p.x - Math.sin(p.ry) * 0.15, y: y + STEP_Y + 0.02, z: p.z - Math.cos(p.ry) * 0.15, ry: p.ry, s: rnd.range(0.85, 1.0) });
        }
      }
    }
    // escaliers dans les allées
    for (const a of aisleAngles.slice(1, -1)) {
      const p = rim(a, offset);
      const st = at(new THREE.Group(), p.x, y, p.z, p.ry);
      box(st, 1.0, STEP_Y * 0.5, STEP_R, C.velvetDark, 0, 0, 0, 0, { outline: 0, kind: 'drape' });
      box(st, 1.0, STEP_Y * 0.5, STEP_R * 0.5, C.velvetDark, 0, STEP_Y * 0.5, -STEP_R * 0.25, 0, { outline: 0, kind: 'drape' });
      far.add(st);
    }
  }
  // Mur derrière les gradins (boiseries + tentures) et galerie du public
  const wallOff = ROWS * STEP_R - 0.4;
  const wallH = 19;
  const wall = placeAlong(-ARC / 2 - 0.35, ARC / 2 + 0.35, wallOff, 2.2);
  wall.forEach((p, i) => {
    const w = p.w + 0.08;
    const s = at(new THREE.Group(), p.x, 0, p.z, p.ry);
    far.add(s);
    box(s, w, ROWS * STEP_Y + 2.6, 0.5, C.woodDark, 0, 0, -0.25, 0, { outline: 0 });
    // boiserie : panneaux
    box(s, w * 0.8, 1.6, 0.06, C.wood, 0, ROWS * STEP_Y + 0.6, 0.02, 0, { outline: 0.01 });
    // galerie du public (balcon)
    box(s, w + 0.02, 0.4, 1.6, C.marble, 0, ROWS * STEP_Y + 2.6, 0.55, 0, { outline: 0.015 });
    box(s, w + 0.02, 0.18, 0.12, C.gold, 0, ROWS * STEP_Y + 3.0, 1.32, 0, { outline: 0.008, kind: 'glossy' });
    for (let b = 0; b < 3; b++) box(s, 0.08, 0.7, 0.08, C.marble, -w / 3 + (b * w) / 3, ROWS * STEP_Y + 3.0, 1.3, 0, { outline: 0.006 });
    box(s, w + 0.02, 0.1, 0.16, C.marbleDark, 0, ROWS * STEP_Y + 3.7, 1.3, 0, { outline: 0.006 });
    box(s, w, wallH - (ROWS * STEP_Y + 2.6), 0.5, i % 2 ? C.wall : shade(C.wall, -0.03), 0, ROWS * STEP_Y + 2.6, -0.25, 0, { outline: 0 });
    // pilastres et tentures rouges
    if (i % 4 === 0) {
      box(s, 0.6, wallH - (ROWS * STEP_Y + 2.6), 0.3, C.marble, -w / 2, ROWS * STEP_Y + 3, 0.05, 0, { outline: 0.012 });
      box(s, 0.8, 0.5, 0.4, C.gold, -w / 2, wallH - 0.6, 0.05, 0, { outline: 0.01, kind: 'glossy' });
    }
    if (i % 4 === 2) {
      for (let f = 0; f < 5; f++) box(s, 0.32, 4.8, 0.25, f % 2 ? C.velvet : C.velvetDark, -0.65 + f * 0.32, ROWS * STEP_Y + 4.2, 0.12, 0, { outline: 0.006, kind: 'drape' });
      box(s, 1.9, 0.35, 0.35, C.gold, 0, ROWS * STEP_Y + 9.0, 0.12, 0, { outline: 0.008, kind: 'glossy' });
    }
  });
  // Public des galeries
  const publicRow = [];
  for (let i = 0; i < 34; i++) {
    const p = rim(-ARC / 2 + ARC * rnd(), wallOff + 0.6);
    publicRow.push({ x: p.x, y: ROWS * STEP_Y + 3.0 - 0.5, z: p.z, ry: p.ry, type: rnd() < 0.5 ? 'calm' : undefined, s: 0.85 });
  }

  // --- Le fond (-z) : tribune, perchoir, tapisserie, colonnes ---
  const back = new THREE.Group();
  far.add(back);
  const zw = -21; // le mur du fond
  box(back, 52, 22, 1, C.wall, 0, 0, zw - 0.5, 0, { outline: 0 });
  box(back, 52, 3.2, 1.2, C.woodDark, 0, 0, zw - 0.3, 0, { outline: 0.02 });
  // estrade à deux niveaux
  box(back, 16, 0.6, 6.5, C.marbleDark, 0, 0, zw + 3.3, 0, { outline: 0.02 });
  box(back, 11, 2.2, 3.6, C.wood, 0, 0.6, zw + 1.9, 0, { outline: 0.02 });
  for (let i = 0; i < 5; i++) box(back, 1.4, 0.44, 0.45, C.velvetDark, -6.5, 0.6 + i * 0.44, zw + 4.6 - i * 0.45, 0, { outline: 0.006, kind: 'drape' });
  for (let i = 0; i < 5; i++) box(back, 1.4, 0.44, 0.45, C.velvetDark, 6.5, 0.6 + i * 0.44, zw + 4.6 - i * 0.45, 0, { outline: 0.006, kind: 'drape' });
  // perchoir (le bureau du président, tout en haut)
  box(back, 6, 1.3, 1.3, C.woodLight, 0, 2.8, zw + 2.9, 0, { outline: 0.02 });
  box(back, 6.2, 0.12, 1.5, C.gold, 0, 4.1, zw + 2.9, 0, { outline: 0.01, kind: 'glossy' });
  for (let i = 0; i < 4; i++) box(back, 1.1, 0.8, 0.06, C.wood, -2.1 + i * 1.4, 3.05, zw + 3.56, 0, { outline: 0.008 });
  // fauteuil du président (grand dossier)
  box(back, 1.1, 2.1, 0.3, C.velvet, 0, 2.8, zw + 1.6, 0, { outline: 0.012, kind: 'drape' });
  box(back, 1.3, 0.25, 0.4, C.gold, 0, 4.9, zw + 1.6, 0, { outline: 0.01, kind: 'glossy' });
  // sonnette du président
  cyl(back, 0.12, 0.18, C.gold, 1.6, 4.22, zw + 3.0, { outline: 0.006, kind: 'glossy' }, 10, 0.05);
  // tribune de l'orateur (en marbre, au pied du perchoir)
  const tz = zw + 7.1;
  box(back, 3.6, 1.35, 1.5, C.marble, 0, 0.6, tz, 0, { outline: 0.02 });
  box(back, 3.8, 0.12, 1.7, C.marbleDark, 0, 1.95, tz, 0, { outline: 0.01 });
  box(back, 1.4, 0.35, 0.8, C.woodLight, 0, 2.05, tz + 0.1, 0, { outline: 0.01 }).rotation.x = -0.25;
  const relief = atlas.sign(3.2, 1.05, (ctx, w, h) => {
    paintBackground(ctx, w, h, '#efe7d6', { strokes: 12, seed: 7 });
    // bas-relief : couronne de laurier et « RF »
    ctx.strokeStyle = '#b8a888';
    ctx.lineWidth = h * 0.05;
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, h * 0.35, h * 0.38, 0, 0.3, Math.PI * 2 - 0.3);
    ctx.stroke();
    for (let k = 0; k < 14; k++) {
      const a = 0.4 + (k / 13) * (Math.PI * 2 - 0.8);
      ctx.fillStyle = '#c8b898';
      ctx.beginPath();
      ctx.ellipse(w / 2 + Math.cos(a) * h * 0.38, h / 2 + Math.sin(a) * h * 0.4, h * 0.05, h * 0.02, a, 0, Math.PI * 2);
      ctx.fill();
    }
    paintText(ctx, 'RF', w / 2, h / 2, h * 0.36, '#a89878', { font: FONTS.serif, weight: '700', jitter: 0.2, seed: 2 });
    for (const sx of [0.13, 0.87]) {
      ctx.fillStyle = '#d8ccb0';
      ctx.fillRect(w * sx - w * 0.04, h * 0.15, w * 0.08, h * 0.7);
    }
  }, 120);
  back.add(at(relief, 0, 1.28, tz + 0.76));
  // micros (cols de cygne)
  for (const sx of [-0.35, 0.35]) {
    back.add(at(part(G.cyl(0.015, 0.015, 0.7, 4), 0x222222, { outline: 0 }), sx, 2.3, tz + 0.45, 0, -0.5, 0));
    back.add(at(part(G.sphere(0.04, 6, 4), 0x222222, { outline: 0 }), sx, 2.6, tz + 0.65));
  }
  // banc du gouvernement (devant)
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = sx * (4.5 + i * 1.4);
      box(back, 1.2, 0.85, 0.12, C.wood, x, 0.6, zw + 8.6, 0, { outline: 0.01 });
      box(back, 0.8, 0.45, 0.5, C.velvet, x, 0.6, zw + 8.0, 0, { outline: 0.01, kind: 'drape' });
    }
  }
  // tapisserie entre des colonnes de marbre
  const tap = atlas.sign(9, 6.2, tapestry, 70);
  back.add(at(tap, 0, 9.4, zw + 0.05));
  box(back, 9.6, 6.8, 0.15, C.gold, 0, 6.0, zw - 0.02, 0, { outline: 0.02, kind: 'glossy' });
  for (const sx of [-6.3, -5.2, 5.2, 6.3]) column(back, sx, zw + 0.7, 14);
  box(back, 16, 1.2, 1.6, C.marble, 0, 14, zw + 0.5, 0, { outline: 0.02 }); // entablement
  box(back, 16.4, 0.3, 1.8, C.gold, 0, 15.2, zw + 0.5, 0, { outline: 0.012, kind: 'glossy' });
  // fronton avec horloge
  back.add(at(part(cutout([[-6, 0], [6, 0], [0, 2.6]], 0.6), C.marble, { outline: 0.02 }), 0, 15.5, zw + 0.5));
  const clock = cyl(back, 0.75, 0.15, 0xf9f6ec, 0, 0, 0, { outline: 0.012 });
  clock.rotation.x = Math.PI / 2;
  clock.position.set(0, 16.5, zw + 0.85);
  back.add(at(part(G.box(0.07, 0.55, 0.04), 0x222222, { outline: 0 }), 0, 16.7, zw + 0.95, 0, 0, 0.2));
  // tentures rouges sur les côtés, drapeaux tricolores
  for (const sx of [-1, 1]) {
    for (let f = 0; f < 7; f++) box(back, 0.5, 11, 0.4, f % 2 ? C.velvet : C.velvetDark, sx * (8.5 + f * 0.48), 3.2, zw + 0.1, 0, { outline: 0.008, kind: 'drape' });
    box(back, 4, 0.8, 0.6, C.gold, sx * 10, 14.2, zw + 0.2, 0, { outline: 0.012, kind: 'glossy' });
    ['#2a4fa8', '#f3efe4', '#d23a3a'].forEach((col, i) => {
      box(back, 0.55, 5.5, 0.12, new THREE.Color(col).getHex(), sx * 7.2 + (i - 1) * 0.55, 6.5, zw + 0.6, 0, { outline: 0.008, kind: 'drape' });
    });
    cyl(back, 0.05, 2.2, C.gold, sx * 7.2, 12.0, zw + 0.6, { outline: 0.006, kind: 'glossy' }, 6).rotation.z = Math.PI / 2;
  }
  // huissiers (au pied de la tribune)
  const ushers = [
    { x: -2.6, y: 0.6, z: tz + 0.2, ry: 0.3, type: 'calm', clothes: 0x1a1a22, suit: true, skirt: false },
    { x: 2.6, y: 0.6, z: tz + 0.2, ry: -0.3, type: 'calm', clothes: 0x1a1a22, suit: true, skirt: false },
  ];
  // Président de séance (assis au perchoir)
  const president = { x: 0, y: 2.8, z: zw + 2.0, ry: 0, type: 'calm', clothes: 0x22222a, s: 1.0, suit: true };

  // Plafond : verrière
  const ceil = new THREE.Group();
  far.add(ceil);
  const roofY = wallH;
  ceil.add(at(part(new THREE.CircleGeometry(45, 40), 0xd8cdb4, { outline: 0, kind: 'cardboard' }), 0, roofY, 0, 0, Math.PI / 2));
  ceil.add(at(part(new THREE.CircleGeometry(9, 24), 0xf6f0d8, { outline: 0, kind: 'glow' }), 0, roofY - 0.05, 0, 0, Math.PI / 2));
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI;
    ceil.add(at(part(G.box(18, 0.25, 0.25), 0x6a5a40, { outline: 0 }), 0, roofY - 0.15, 0, a));
  }

  // Lustres (au-dessus des gradins, assez hauts pour la caméra)
  for (let k = 0; k < 6; k++) {
    const { x, z } = rim(-ARC / 2 + (ARC * (k + 0.5)) / 6, 4.5);
    cyl(far, 0.02, roofY - 10.5, 0x5a4a30, x, 10.5, z, { outline: 0 }, 4);
    far.add(at(part(G.torus(0.7, 0.06, 5, 14), C.gold, { outline: 0.008, kind: 'glossy' }), x, 10.4, z, 0, Math.PI / 2));
    for (let i = 0; i < 6; i++) far.add(at(part(G.sphere(0.12, 6, 4), 0xfff2c0, { outline: 0, kind: 'glow' }), x + Math.cos(i) * 0.7, 10.6, z + Math.sin(i) * 0.7));
  }

  bake(near, { wobble: 0.02, castShadow: true, receiveShadow: true });
  bake(far, { wobble: 0.05, wobbleFreq: 0.6, receiveShadow: true });
  atlas.finish();

  // Députés (tous inventés) : surtout des costumes sombres, quelques vestes de couleur
  const suits = [0x232838, 0x2c2c34, 0x3a3f4a, 0x1d2430, 0x4a4038, 0x6a2a2a, 0x2a4a6a, 0xe6e0d0, 0x7a4a8a, 0x3f6a4a];
  const crowd = createCrowd([...deputies, ...publicRow, ...ushers, president], { clothes: suits, formal: 0.85, skirts: 0.25, seed: 21 });
  crowd.group.name = 'foule';
  group.add(crowd.group);

  // Papiers qui volent quand ça chauffe
  const papers = createPapers(group, deputies, rnd);

  return {
    background: 0x3a2418,
    fog: [50, 140],
    hemi: [0xfff0d8, 0x6a3a28, 1.25],
    sun: [0xfff4e0, 2.1],
    sunPosition: [4, 22, 8],
    update(dt, time, focus, excitement) {
      crowd.update(dt, time, focus, excitement);
      papers.update(dt, excitement);
    },
  };
}

const paintRope = papierMaterial(0x9e1f28, 'drape');

// Feuilles de papier lancées en l'air par les députés (sur les gros coups)
function createPapers(group, deputies, rnd) {
  const N = 70;
  const geo = new THREE.PlaneGeometry(0.3, 0.4);
  const mat = papierMaterial(0xf6f2e6, 'cardboard', { side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.frustumCulled = false;
  group.add(mesh);
  const sheets = Array.from({ length: N }, () => ({ alive: false, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, a: 0, b: 0 }));
  const M = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  let cooldown = 0;
  let next = 0;
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < N; i++) mesh.setMatrixAt(i, hide);
  return {
    update(dt, excitement) {
      cooldown -= dt;
      if (excitement > 0.6 && cooldown <= 0 && deputies.length) {
        cooldown = 1.2;
        for (let k = 0; k < 24; k++) {
          const s = sheets[next];
          next = (next + 1) % N;
          const d = deputies[Math.floor(rnd() * deputies.length)];
          Object.assign(s, { alive: true, x: d.x, y: d.y + 2.2, z: d.z, vx: rnd.range(-1, 1), vy: rnd.range(3, 6), vz: rnd.range(-1, 1), spin: rnd.range(-6, 6), a: rnd() * 6, b: rnd() * 6 });
        }
      }
      for (let i = 0; i < N; i++) {
        const s = sheets[i];
        if (!s.alive) continue;
        s.vy -= 6 * dt;
        s.vy = Math.max(s.vy, -1.2); // le papier plane
        s.x += s.vx * dt + Math.sin(s.a * 3) * dt * 0.8;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        s.a += s.spin * dt;
        if (s.y < 0.3) {
          s.alive = false;
          mesh.setMatrixAt(i, hide);
          continue;
        }
        M.compose(v.set(s.x, s.y, s.z), q.setFromEuler(e.set(s.a, s.b, Math.sin(s.a) * 0.8)), one);
        mesh.setMatrixAt(i, M);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
