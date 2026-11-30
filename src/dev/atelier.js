// Atelier de design (page atelier.html, pour le développement seulement : elle
// n'est pas dans le jeu publié). Permet de comparer les styles de figurines,
// de régler l'exagération des caricatures et de voir les expressions et poses.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CHARACTERS } from '../fighters/characters.js';
import { buildFigure, poseFigure, setMood } from '../render/figure.js';

const state = {
  left: 'macron',
  right: 'lepen',
  style: 'papier',
  exa: 1,
  mood: 'auto',
  pose: 'idle',
  cam: 'face',
};

// --- Scène ---
const container = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xfff2dd, 0x4a3050, 1.25));
const sun = new THREE.DirectionalLight(0xffffff, 2.3);
sun.position.set(4, 7, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 20 });
scene.add(sun);

// Petite estrade en bois
const stage = new THREE.Mesh(
  new THREE.CylinderGeometry(2.4, 2.5, 0.2, 48),
  new THREE.MeshToonMaterial({ color: 0x9a5b32 }),
);
stage.position.y = -0.1;
stage.receiveShadow = true;
scene.add(stage);

const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const VIEWS = {
  face: { fov: 32, target: [0, 1.62, 0], pos: [0, 1.7, 3.0] },
  body: { fov: 35, target: [0, 1.0, 0], pos: [0, 1.4, 5.2] },
  // Même angle que la caméra du jeu (en hauteur, derrière)
  game: { fov: 50, target: [0, 1, 0], pos: [0, 1 + 8.5 * 0.8, 13 * 0.8] },
};
function setView(name) {
  const v = VIEWS[name];
  camera.fov = v.fov;
  camera.updateProjectionMatrix();
  controls.target.set(...v.target);
  camera.position.set(...v.pos);
  controls.update();
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// --- Figurines ---
const slots = [
  { side: 'left', x: -0.62, fig: null },
  { side: 'right', x: 0.62, fig: null },
];

function dispose(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose();
    if (o.material && !o.userData.isOutline) o.material.dispose();
  });
}

function rebuild() {
  for (const slot of slots) {
    if (slot.fig) {
      scene.remove(slot.fig.root);
      dispose(slot.fig.root);
    }
    const char = CHARACTERS.find((c) => c.id === state[slot.side]);
    slot.fig = buildFigure(state.style === 'papier' ? char.carnivalLook : char.look, { badgeColor: char.color, style: state.style, exaggeration: state.exa });
    slot.fig.root.position.x = slot.x;
    slot.fig.root.rotation.y = slot.x < 0 ? 0.3 : -0.3;
    slot.fig.root.traverse((o) => {
      if (o.isMesh && !o.userData.isOutline) o.castShadow = true;
    });
    scene.add(slot.fig.root);
  }
}

// Un « faux » combattant pour choisir la pose
function fakeFighter(pose, t) {
  const f = {
    state: 'free',
    onGround: true,
    vel: { x: 0, y: 0, z: 0 },
    dizzy: false,
    stateFrame: 0,
    attack: { comboStep: 1 },
  };
  const ctx = { attacking: false, t, runPhase: t * 9, celebrate: false, anim: null, ext: 0, move: { startup: 6 } };
  if (pose === 'walk') f.vel.x = 5;
  if (pose === 'block') f.state = 'block';
  if (pose === 'punch') {
    f.state = 'attack';
    ctx.attacking = true;
    ctx.anim = 'punch';
    ctx.ext = Math.max(0, Math.sin(t * 4));
  }
  if (pose === 'win') ctx.celebrate = true;
  return { f, ctx };
}

// --- Panneau de réglages ---
function chips(id, key, after) {
  const box = document.getElementById(id);
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    box.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    state[key] = b.dataset.v;
    after?.();
  });
}
chips('style', 'style', rebuild);
chips('mood', 'mood');
chips('pose', 'pose');
chips('cam', 'cam', () => setView(state.cam));

for (const side of ['left', 'right']) {
  const sel = document.getElementById(side);
  for (const c of CHARACTERS) sel.add(new Option(c.name, c.id, false, c.id === state[side]));
  sel.addEventListener('change', () => {
    state[side] = sel.value;
    rebuild();
  });
}
const exa = document.getElementById('exa');
exa.addEventListener('input', () => {
  state.exa = Number(exa.value);
  document.getElementById('exa-val').textContent = `×${state.exa.toFixed(1)}`;
  rebuild();
});
const panel = document.getElementById('panel');
document.getElementById('toggle').addEventListener('click', () => {
  panel.classList.toggle('closed');
  document.getElementById('toggle').textContent = panel.classList.contains('closed') ? '▸' : '▾';
});
if (window.innerHeight < 500 || window.innerWidth < 600) {
  panel.classList.add('closed');
  document.getElementById('toggle').textContent = '▸';
}

// --- Boucle ---
resize();
setView(state.cam);
rebuild();
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  for (const slot of slots) {
    const { f, ctx } = fakeFighter(state.pose, t + slot.x);
    poseFigure(slot.fig, f, ctx);
    if (state.mood !== 'auto') setMood(slot.fig.face, state.mood, t);
  }
  controls.update();
  renderer.render(scene, camera);
});

// Accès depuis la console (tests)
window.__atelier = { state, slots, rebuild, scene, camera, controls, setView };
