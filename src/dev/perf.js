// Test de fluidité (dev) : compare l'ancien style et le style carnaval.
// À ouvrir aussi sur téléphone (adresse « Network » de npm run dev, puis /perf.html).

import * as THREE from 'three';
import { CHARACTERS } from '../fighters/characters.js';
import { buildFigure, poseFigure } from '../render/figure.js';
import * as papier from '../render/papier.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fighter = { state: 'free', onGround: true, vel: { x: 0, y: 0, z: 0 }, dizzy: false, stateFrame: 0, attack: { comboStep: 1 } };

// Même finesse d'image que le jeu en qualité « haute », à l'horizontale
const ratio = Math.min(window.devicePixelRatio || 1, 2);
// (certains navigateurs de test annoncent un écran de taille 0 : on prend 1600 × 900)
const long = Math.max(screen.width, screen.height) || 1600;
const short = Math.min(screen.width, screen.height) || 900;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(ratio);
renderer.setSize(long, short, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('view').appendChild(renderer.domElement);
const gl = renderer.getContext();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x3b2c50);
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(4, 8, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(50, long / short, 0.1, 50);
camera.position.set(0, 1.6, 2.6);
camera.lookAt(0, 1.35, 0);

// Attend que la carte graphique ait vraiment fini (lire un pixel l'y oblige)
const pixel = new Uint8Array(4);
const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);

const triangles = (root) => {
  let n = 0;
  root.traverse((o) => {
    if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
  });
  return Math.round(n);
};

async function measure(label, build) {
  const pair = ['lepen', 'retailleau'].map((id) => CHARACTERS.find((c) => c.id === id));
  // Construction : moyenne des 8 persos (une première fois « à vide » pour chauffer le moteur)
  build(CHARACTERS[0]);
  const t0 = performance.now();
  let tris = 0;
  for (const c of CHARACTERS) tris += triangles(build(c).root);
  const buildMs = (performance.now() - t0) / CHARACTERS.length;

  const figs = pair.map((c, i) => {
    const fig = build(c);
    fig.root.position.x = i ? 0.75 : -0.75;
    scene.add(fig.root);
    return fig;
  });
  const frame = (t) => {
    for (const fig of figs) poseFigure(fig, fighter, { attacking: false, t, runPhase: 0, celebrate: false });
    renderer.render(scene, camera);
  };
  for (let i = 0; i < 10; i++) frame(i / 60); // prépare les programmes graphiques
  finish();
  await wait(200);
  const calls = renderer.info.render.calls;
  // Plusieurs séries : on garde la médiane (résiste aux à-coups)
  const times = [];
  for (let s = 0; s < 9; s++) {
    const start = performance.now();
    for (let i = 0; i < 12; i++) frame(i / 60);
    finish();
    times.push((performance.now() - start) / 12);
    await wait(30);
  }
  times.sort((a, b) => a - b);
  for (const fig of figs) scene.remove(fig.root);
  const result = { label, triangles: Math.round(tris / CHARACTERS.length), calls, buildMs: +buildMs.toFixed(1), frameMs: +times[4].toFixed(2) };
  const row = document.createElement('tr');
  for (const text of [label, result.triangles.toLocaleString('fr-FR'), calls, `${result.buildMs} ms`, `${result.frameMs} ms`]) {
    const td = document.createElement('td');
    td.textContent = text;
    row.appendChild(td);
  }
  document.getElementById('rows').appendChild(row);
  await wait(50);
  return result;
}

const carnival = (c) => buildFigure(c.carnivalLook, { badgeColor: c.color, style: 'papier', exaggeration: 1.5 });
const results = [];
results.push(await measure('Ancien style', (c) => buildFigure(c.look, { badgeColor: c.color })));
results.push(await measure('Carnaval', carnival));
if (papier.setPaperDetail) {
  papier.setPaperDetail(false);
  results.push(await measure('Carnaval, qualité basse', carnival));
  papier.setPaperDetail(true);
}
window.__perf = { results, size: [long * ratio, short * ratio].map(Math.round) };
document.getElementById('status').textContent = `Terminé. Image de ${window.__perf.size.join(' × ')} pixels.`;
document.title = 'Test de fluidité ✓';
