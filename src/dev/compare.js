// Planche de comparaison (dev) : photo (si présente dans photos/) à côté de la caricature.
// Ouvrir /compare.html — sert à juger la ressemblance d'un coup d'œil.

import * as THREE from 'three';
import { CHARACTERS } from '../fighters/characters.js';
import { buildFigure, poseFigure, setMood } from '../render/figure.js';

const params = new URLSearchParams(location.search);
const exa = Number(params.get('exa') ?? 1.5);
const mood = params.get('mood'); // ex. : compare.html?mood=angry
const SIZE = 480;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(SIZE, SIZE, false);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xfff2dd, 0x4a3050, 1.3));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(2, 4, 6);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 20);
const views = [
  [0, 1.75, 2.75],
  [1.55, 1.8, 2.3],
];
const idle = { state: 'free', onGround: true, vel: { x: 0, y: 0, z: 0 }, dizzy: false, stateFrame: 0, attack: {} };

const grid = document.getElementById('grid');
for (const c of CHARACTERS) {
  const fig = buildFigure(c.carnivalLook, { badgeColor: c.color, style: 'papier', exaggeration: exa });
  poseFigure(fig, idle, { attacking: false, t: 1, runPhase: 0, celebrate: false });
  if (mood) setMood(fig.face, mood, 1);
  scene.add(fig.root);
  const urls = views.map((v) => {
    camera.position.set(...v);
    camera.lookAt(0, 1.69, 0);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  });
  scene.remove(fig.root);
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<h3>${c.name}</h3><div class="pair"><img class="photo" src="/photos/${c.id}.jpg" onerror="this.remove()">${urls.map((u) => `<img src="${u}">`).join('')}</div>`;
  grid.appendChild(card);
}

// Planche d'ensemble (une image) : photo | face | trois-quarts, 2 persos par ligne.
// Enregistrée dans photos/_compare.png par le serveur de dev (pour la relire facilement).
async function makeSheet() {
  const cell = 320;
  const cards = [...grid.querySelectorAll('.card')];
  const sheet = document.createElement('canvas');
  sheet.width = cell * 6;
  sheet.height = cell * Math.ceil(cards.length / 2);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#1d1424';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  for (const [i, card] of cards.entries()) {
    const x0 = (i % 2) * cell * 3;
    const y0 = Math.floor(i / 2) * cell;
    const imgs = [...card.querySelectorAll('img')];
    for (const [j, img] of imgs.entries()) {
      if (!img.complete) await new Promise((r) => (img.onload = img.onerror = r));
      if (!img.naturalWidth) continue;
      // Recadrage carré, centré en haut (la tête)
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      const sy = img.classList.contains('photo') ? 0 : (img.naturalHeight - s) / 2;
      ctx.drawImage(img, (img.naturalWidth - s) / 2, sy, s, s, x0 + j * cell, y0, cell, cell);
    }
    ctx.fillStyle = '#ffcf3f';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(card.querySelector('h3').textContent, x0 + 6, y0 + 20);
  }
  await fetch('/__atelier/snapshot', { method: 'POST', body: sheet.toDataURL('image/png') });
  document.title = 'Comparaison caricatures ✓';
}
makeSheet();
