// Atelier des décors (dev) : une arène vue par les caméras du jeu (télé, épaule dans les
// 4 directions, menus, vue d'ensemble), avec deux persos pour l'échelle.
// La planche est enregistrée dans photos/_decors<arène>.png.
// decors.html?arene=marche | hemicycle | plateau | salon | elysee | metro ; &style=toon = anciennes arènes ;
// &vue=libre = tourner autour à la souris (pas de planche).

import * as THREE from 'three';
import { createScene } from '../render/scene.js';
import { getArena, ARENAS, MARCHE } from '../render/arenas.js';
import * as toon from '../render/arenas/toon.js';
import { CHARACTERS } from '../fighters/characters.js';
import { buildGameFigure } from '../render/gameFigure.js';
import { poseFigure } from '../render/figure.js';

const params = new URLSearchParams(location.search);
const arenaId = params.get('arene') ?? 'hemicycle';
// le Marché n'est plus dans le jeu pour l'instant, mais on peut encore le regarder ici
if (arenaId === 'marche' && !ARENAS.some((a) => a.id === 'marche')) {
  const { buildMarche } = await import('../render/arenas/marche.js');
  ARENAS.push({ ...MARCHE, build: buildMarche });
}
const oldStyle = params.get('style') === 'toon';
const free = params.get('vue') === 'libre';

const container = document.getElementById('view');
const view = createScene(container);
const t0 = performance.now();
if (oldStyle) {
  const old = { marche: toon.buildMarket, hemicycle: toon.buildHemicycle, plateau: toon.buildTvStudio }[arenaId];
  if (old) getArena(arenaId).build = old;
}
view.setArena(arenaId);
const buildMs = performance.now() - t0;

// Deux persos pour l'échelle
const figs = [CHARACTERS[0], CHARACTERS[1]].map((c) => {
  const fig = buildGameFigure(c);
  view.scene.add(fig.root);
  return fig;
});
const fighterLike = { state: 'free', onGround: true, vel: { x: 0, y: 0, z: 0 }, dizzy: false, stateFrame: 10, attack: { comboStep: 1, arm: -1 }, guardFlash: 0, parryFlash: false, dodge: null, stamina: 100 };
function placeFighters(a, b) {
  const pos = [a, b];
  figs.forEach((fig, i) => {
    const me = pos[i];
    const other = pos[1 - i];
    fig.root.position.set(me.x, 0, me.z);
    fig.root.rotation.y = Math.atan2(other.x - me.x, other.z - me.z);
    poseFigure(fig, { ...fighterLike, char: CHARACTERS[i] }, { attacking: false, ext: 1, activeProgress: 0, move: { startup: -1, teleport: { frame: 0 } }, t: 1 + i, runPhase: 0, celebrate: false });
  });
}

const renderer = container.querySelector('canvas');
const info = () => view.renderer?.info;

// Place la caméra comme dans le jeu (on répète pour qu'elle arrive à destination)
function tv(a, b, zoom = 0.8) {
  placeFighters(a, b);
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  for (let i = 0; i < 30; i++) view.followCamera(mid, 0.5, zoom, null);
}
function shoulder(a, b) {
  placeFighters(a, b);
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  for (let i = 0; i < 30; i++) view.followCamera(mid, 0.5, 1, { me: a, opponent: b, close: 1 });
}

const VIEWS = [
  ['Télé, au centre', () => tv({ x: -1.2, z: 0 }, { x: 1.2, z: 0 })],
  ['Télé, au fond', () => tv({ x: -2, z: -7 }, { x: 1, z: -8 }, 1)],
  ['Télé, de loin', () => tv({ x: -6, z: 2 }, { x: 4, z: 3 }, 1.25)],
  ['Épaule, vers le fond', () => shoulder({ x: 0, z: 2 }, { x: 0, z: -0.5 })],
  ['Épaule, vers le devant', () => shoulder({ x: 0, z: -2 }, { x: 0, z: 0.5 })],
  ['Épaule, vers la droite', () => shoulder({ x: -2, z: 0 }, { x: 0.5, z: 0 })],
  ['Épaule, vers la gauche', () => shoulder({ x: 2, z: 0 }, { x: -0.5, z: 0 })],
  ['Menu', () => {
    placeFighters({ x: -1.2, z: 0 }, { x: 1.2, z: 0 });
    view.orbitCamera(5.5);
  }],
  ['Vue d\'ensemble', () => {
    placeFighters({ x: -1.2, z: 0 }, { x: 1.2, z: 0 });
    view.orbitCamera(0.01);
    view.camera.position.set(0, 38, 40);
    view.camera.lookAt(0, 0, -4);
  }],
];

if (free) {
  // Vue libre : glisser pour tourner, molette pour avancer
  placeFighters({ x: -1.2, z: 0 }, { x: 1.2, z: 0 });
  let yaw = 0.6;
  let pitch = 0.35;
  let dist = 22;
  let drag = null;
  container.addEventListener('pointerdown', (e) => (drag = { x: e.clientX, y: e.clientY }));
  addEventListener('pointerup', () => (drag = null));
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    yaw -= (e.clientX - drag.x) * 0.005;
    pitch = Math.max(0.02, Math.min(1.5, pitch + (e.clientY - drag.y) * 0.005));
    drag = { x: e.clientX, y: e.clientY };
  });
  container.addEventListener('wheel', (e) => {
    dist = Math.max(3, Math.min(90, dist * (e.deltaY > 0 ? 1.1 : 0.9)));
    e.preventDefault();
  });
  // &cam=x,y,z,cibleX,cibleY,cibleZ : caméra fixe (pour regarder un détail)
  let fixedCam = params.get('cam')?.split(',').map(Number) ?? null;
  window.setCam = (...c) => (fixedCam = c);
  window.excite = () => view.shake(0.7);
  let last = performance.now();
  const loop = () => {
    const now = performance.now();
    view.updateDecor((now - last) / 1000);
    last = now;
    if (fixedCam) {
      view.camera.position.set(fixedCam[0], fixedCam[1], fixedCam[2]);
      view.camera.lookAt(fixedCam[3], fixedCam[4], fixedCam[5]);
    } else {
      view.camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, 1 + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
      view.camera.lookAt(0, 1, 0);
    }
    view.render();
    requestAnimationFrame(loop);
  };
  loop();
  document.getElementById('stats').textContent = `Construction : ${buildMs.toFixed(0)} ms`;
} else {
  // Planche : 3 × 3 vues
  const W = 640;
  const H = 360;
  const sheet = document.createElement('canvas');
  sheet.width = W * 3;
  sheet.height = H * 3;
  const ctx = sheet.getContext('2d');
  let stats = `Arène : ${arenaId}${oldStyle ? ' (ancien style)' : ''}\nConstruction : ${buildMs.toFixed(0)} ms\n`;
  // une image « à blanc » pour compiler les matières
  view.updateDecor(0.016);
  view.render();
  await new Promise((r) => setTimeout(r, 300));
  const timings = [];
  VIEWS.forEach(([label, setup], i) => {
    setup();
    view.updateDecor(0.016);
    const s = performance.now();
    view.render();
    timings.push(performance.now() - s);
    ctx.drawImage(renderer, (i % 3) * W, Math.floor(i / 3) * H, W, H);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect((i % 3) * W, Math.floor(i / 3) * H, 250, 30);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px system-ui';
    ctx.fillText(label, (i % 3) * W + 8, Math.floor(i / 3) * H + 21);
  });
  // Compte des objets et triangles du décor
  let meshes = 0;
  let tris = 0;
  const list = [];
  view.scene.traverse((o) => {
    if (!o.isMesh || figs.some((f) => isChild(o, f.root))) return;
    meshes++;
    const g = o.geometry;
    const n = ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
    tris += n;
    list.push([n, `${o.isInstancedMesh ? 'instances ' : ''}${o.material.name || o.material.type}${o.userData.isOutline ? ' (contour)' : ''} ${o.parent?.name ?? ''}`]);
  });
  stats += `Décor : ${meshes} objets, ${Math.round(tris / 1000)} k triangles\n`;
  list.sort((x, y) => y[0] - x[0]);
  stats += list.slice(0, 14).map(([n, name]) => `  ${(n / 1000).toFixed(1)} k  ${name}`).join('\n') + '\n';
  stats += `Temps d'envoi des images (CPU) : ${timings.map((t) => t.toFixed(1)).join(' / ')} ms\n`;
  document.getElementById('stats').textContent = stats;
  const url = sheet.toDataURL('image/png');
  document.getElementById('sheet').src = url;
  fetch(`/__atelier/snapshot?nom=decors${arenaId}${oldStyle ? 'toon' : ''}`, { method: 'POST', body: url });
}

function isChild(o, root) {
  for (let p = o; p; p = p.parent) if (p === root) return true;
  return false;
}
