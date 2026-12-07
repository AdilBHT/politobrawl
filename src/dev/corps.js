// Corps et démarches (dev) : les 8 persos côte à côte, à la même échelle.
// En haut : animés. En bas : une planche fixe (enregistrée dans photos/_corps.png)
// avec repos, silhouettes en ombre, marche, attente et victoire.
// corps.html?planche=coups : les coups et états de combat (photos/_coups.png).
// Ajouter style=toon pour l'apparence dessin animé (photos/_coupstoon.png).

import * as THREE from 'three';
import { CHARACTERS } from '../fighters/characters.js';
import { MOVES } from '../fighters/moves.js';
import { buildFigure, poseFigure } from '../render/figure.js';

const EXAGGERATION = 1.5;
const GAP = 1.25; // distance entre deux persos (m)
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x120c16 });

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xfff2dd, 0x4a3050, 1.3));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(2, 4, 6);
scene.add(sun);

const params = new URLSearchParams(location.search);
const toon = params.get('style') === 'toon'; // l'apparence actuelle du jeu
const makeFigure = (c) =>
  toon
    ? buildFigure(c.look, { badgeColor: c.color })
    : buildFigure(c.carnivalLook, { badgeColor: c.color, style: 'papier', exaggeration: EXAGGERATION });
const fights = params.get('planche') === 'coups';
const sheetName = (fights ? 'coups' : 'corps') + (toon ? 'toon' : '');

const makeFighter = (speed = 0, state = 'free', locked = false) => ({
  state, locked, onGround: true, vel: { x: speed, y: 0, z: 0 }, dizzy: false, stateFrame: 10, attack: { comboStep: 1, arm: -1 },
  guardFlash: 0, parryFlash: false, dodge: null,
});
const pose = (fig, { char = null, t, speed = 0, runPhase = 0, celebrate = false, state, anim, frame = null, kick = null, leg = 1, dodge = null, stamina = 100, exhausted = false, react = null, locked = false }) =>
  poseFigure(fig, { ...makeFighter(speed, anim ? 'attack' : state, locked), char, attack: { comboStep: 1, arm: -1, style: kick, leg }, dodge, stamina, exhausted, react, reactFrame: 3, stateFrame: frame ?? 10 }, {
    attacking: !!anim, anim, ext: 1, activeProgress: 0.5, move: frame !== null ? MOVES[anim] : { startup: -1, teleport: { frame: 0 } }, t, runPhase, celebrate,
  });

// --- Planche fixe ---
// Caméra sans perspective : les tailles se comparent vraiment.
function drawSheet() {
  const W = 220;
  const H = 260;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  const height = 2.72;
  const width = (height * W) / H;
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, height - 0.12, -0.12, 0.1, 20);
  // turn : rotation du perso (0 = de face, π/2 = de profil)
  const fightRows = [
    { label: 'Face à face', turn: 0.9, t: 1, state: 'free', locked: true },
    { label: 'Face à face (face)', turn: 0.25, t: 1.2, state: 'free', locked: true },
    { label: 'Garde', turn: 0.6, t: 1, state: 'block' },
    { label: 'Poing', turn: 1.1, t: 1, anim: 'punch' },
    { label: 'Garde (face)', turn: 0, t: 1, state: 'block' },
    { label: 'Garde fatiguée', turn: 0, t: 1, state: 'block', stamina: 20 },
    { label: 'Garde épuisée', turn: 0.6, t: 1, state: 'block', stamina: 5, exhausted: true },
    { label: 'Fatigué', turn: 0.6, t: 1, state: 'free', stamina: 25 },
    { label: 'À bout de souffle', turn: 0.9, t: 1, state: 'free', stamina: 5, exhausted: true },
    { label: 'Esquive gauche', turn: 0, t: 1, state: 'dodge', dodge: { kind: 'side', side: 1 } },
    { label: 'Esquive droite', turn: 0, t: 1, state: 'dodge', dodge: { kind: 'side', side: -1 } },
    { label: 'Se baisser', turn: 1.1, t: 1, state: 'dodge', dodge: { kind: 'duck', side: 0 } },
    { label: 'Reculer', turn: 1.1, t: 1, state: 'dodge', dodge: { kind: 'back', side: 0 } },
    // (frame : image du coup ; un seul mouvement continu)
    { label: 'Poing fort : arme', turn: 1.0, t: 1, anim: 'heavyPunch', frame: 14 },
    { label: 'Poing fort : revient', turn: 1.0, t: 1, anim: 'heavyPunch', frame: 24 },
    { label: 'Poing fort : touche', turn: 0.9, t: 1, anim: 'heavyPunch', frame: 29 },
    { label: 'Charge', turn: 1.1, t: 1, anim: 'charge' },
    { label: 'Massue', turn: 1.1, t: 1, anim: 'hammer' },
    { label: 'Tête vers sa gauche', turn: 0, t: 1, state: 'hitstun', react: { level: 'head', side: 1, power: 1 } },
    { label: 'Tête vers sa droite', turn: 0, t: 1, state: 'hitstun', react: { level: 'head', side: -1, power: 1 } },
    { label: 'Coup au ventre', turn: 1.1, t: 1, state: 'hitstun', react: { level: 'body', side: 0, power: 1 } },
    { label: 'Coup dans les jambes', turn: 0.6, t: 1, state: 'hitstun', react: { level: 'legs', side: 0, power: 1 } },
    { label: 'K.O.', turn: 0.3, t: 1, state: 'ko' },
    // Fissures du papier mâché (vie perdue)
    { label: 'Fissures : 40 % de vie perdue', turn: 0.5, t: 1, state: 'free', crack: 0.36 },
    { label: 'Fissures : 70 %', turn: 0.5, t: 1, state: 'free', crack: 0.74 },
    { label: 'Fissures : au plus', turn: -0.5, t: 1, state: 'free', crack: 1 },
    // Coups de pied : chaque geste, avant l'impact et à l'impact
    ...['direct', 'low', 'spin'].flatMap((kick) =>
      [['part', 8], ['touche', 12]].map(([step, frame]) => ({ label: `Pied ${kick} : ${step}`, turn: 1.1, t: 1, anim: 'kick', kick, frame }))),
    ...['round', 'spin', 'jump'].flatMap((kick) =>
      [['arme', 11], ['revient', 21], ['touche', 28]].map(([step, frame]) => ({ label: `Fort ${kick} : ${step}`, turn: 1.1, t: 1, anim: 'heavyKick', kick, frame }))),
    { label: 'Fort spin, jambe droite', turn: 1.1, t: 1, anim: 'heavyKick', kick: 'spin', leg: -1, frame: 28 },
  ];
  const bodyRows = [
    { label: 'Repos', turn: 0, t: 0.4 },
    { label: 'Ombre', turn: 0.5, t: 0.4, shadow: true },
    { label: 'Marche 1', turn: 1.2, t: 1, speed: 7, phase: 1.35 },
    { label: 'Marche 2', turn: 1.2, t: 1, speed: 7, phase: 4.4 },
    { label: 'Marche de face', turn: 0, t: 1, speed: 7, phase: 1.35 },
    { label: 'Attente', turn: 0.35, t: 3, idle: true },
    { label: 'Face à face', turn: 0.9, t: 1, state: 'free', locked: true },
    { label: 'Face à face, en marchant', turn: 1.1, t: 1, speed: 3, phase: 1.35, state: 'free', locked: true },
    { label: 'Victoire', turn: 0, t: 0.95, celebrate: true },
  ];
  const rows = fights ? fightRows : bodyRows;
  const sheet = document.createElement('canvas');
  sheet.width = W * CHARACTERS.length;
  sheet.height = H * rows.length;
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#3b2c50';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  CHARACTERS.forEach((c, i) => {
    const fig = makeFigure(c);
    scene.add(fig.root);
    rows.forEach((row, r) => {
      fig.idleSince = null;
      if (row.idle) pose(fig, { t: 0 }); // l'attente commence à t = 0
      // La cadence du perso est compensée : tout le monde est au même moment du pas
      const runPhase = (row.phase ?? 0) / (fig.motion?.gait.cadence ?? 1);
      pose(fig, { ...row, runPhase, char: c });
      fig.root.rotation.y = row.turn + fig.turn;
      if (fig.cracks) fig.cracks.value = row.crack ?? 0;
      camera.position.set(0, 0, 8);
      scene.overrideMaterial = row.shadow ? shadowMat : null;
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      ctx.fillStyle = r % 2 ? '#443459' : '#3b2c50';
      ctx.fillRect(i * W, r * H, W, H);
      ctx.drawImage(renderer.domElement, i * W, r * H);
      ctx.fillStyle = '#ffcf3f';
      ctx.font = 'bold 14px sans-serif';
      if (r === 0) ctx.fillText(c.name, i * W + 6, 18);
      else if (i === 0) ctx.fillText(row.label, 6, r * H + 18);
    });
    scene.remove(fig.root);
    fig.root.traverse((o) => o.geometry?.dispose());
  });
  // Lignes du sol
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  rows.forEach((_, r) => {
    const y = r * H + H * (1 - 0.12 / height) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(sheet.width, y);
    ctx.stroke();
  });
  renderer.dispose();
  renderer.forceContextLoss();
  return sheet.toDataURL('image/png');
}

const sheetUrl = drawSheet();
document.getElementById('sheet').src = sheetUrl;
fetch(`/__atelier/snapshot?nom=${sheetName}`, { method: 'POST', body: sheetUrl }).then((res) => {
  document.title = res.ok ? 'Corps et démarches ✓' : 'Corps et démarches (planche non enregistrée)';
});

// --- Vue animée ---
let mode = 'walk';
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(1);
renderer.setSize(1760, 520, false);
document.getElementById('view').appendChild(renderer.domElement);
const span = GAP * CHARACTERS.length;
const camera = new THREE.PerspectiveCamera(16, 1760 / 520, 0.1, 60);
camera.position.set(0, 2.2, 11.8);
camera.lookAt(0, 1.2, 0);

const figures = CHARACTERS.map((c, i) => {
  const fig = makeFigure(c);
  fig.root.position.x = -span / 2 + GAP * (i + 0.5);
  scene.add(fig.root);
  return fig;
});
document.getElementById('modes').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  mode = button.dataset.v;
  document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b === button));
});
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  for (const fig of figures) {
    const walking = mode === 'walk' || mode === 'shadow';
    // Même calcul que dans le jeu (fighterView.js) : vitesse × temps × 1,7
    pose(fig, { t, speed: walking ? 5 : 0, runPhase: t * 5 * 1.7, celebrate: mode === 'win' });
    fig.root.rotation.y = mode === 'walk' || mode === 'shadow' ? 0.8 : 0.2;
  }
  scene.overrideMaterial = mode === 'shadow' ? shadowMat : null;
  renderer.render(scene, camera);
});

window.__corps = { figures, pose, scene };
