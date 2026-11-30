// Atelier caricature (page caricature.html, développement seulement).
// Photo → points du visage (MediaPipe, sur l'ordinateur) → proportions → réglages
// du visage → aperçu 3D → enregistrement dans src/fighters/faces.json.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { CHARACTERS, lookWithFace } from '../fighters/characters.js';
import { buildFigure, poseFigure } from '../render/figure.js';
import { FACE_PARAMS } from '../render/head.js';
import { alignLandmarks, rawMeasures, photoWarnings, populationStats, faceFromRaw, averageRaw, MEASURED_KEYS, MEASURE_LINES } from './faceMeasure.js';
import POPULATION from './facePopulation.json';

// Fichiers de MediaPipe : le moteur (dans node_modules, servi par Vite) et le
// modèle de détection du visage (~4 Mo, téléchargé depuis Google au premier usage).
const WASM_PATH = '/node_modules/@mediapipe/tasks-vision/wasm';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const $ = (id) => document.getElementById(id);
const state = {
  charId: 'macron',
  exa: 1.5,
  saved: {}, // visage enregistré du perso
  face: {}, // visage en cours de réglage
  photos: [],
};

// --- Aperçu 3D (enregistré à gauche, nouveau à droite) ---
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xfff2dd, 0x4a3050, 1.25));
const sun = new THREE.DirectionalLight(0xffffff, 2.3);
sun.position.set(3, 6, 6);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
camera.position.set(0, 1.72, 3.1);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.62, 0);
controls.enableDamping = true;
controls.update();

const slots = [
  { x: -0.6, key: 'saved', fig: null },
  { x: 0.6, key: 'face', fig: null },
];
const idle = { state: 'free', onGround: true, vel: { x: 0, y: 0, z: 0 }, dizzy: false, stateFrame: 0, attack: {} };

function disposeFig(fig) {
  fig.root.traverse((o) => {
    o.geometry?.dispose();
    if (o.material && !o.userData.isOutline) o.material.dispose();
  });
}

let rebuildQueued = false;
function rebuild() {
  if (rebuildQueued) return;
  rebuildQueued = true;
  requestAnimationFrame(() => {
    rebuildQueued = false;
    const char = CHARACTERS.find((c) => c.id === state.charId);
    for (const slot of slots) {
      if (slot.fig) {
        scene.remove(slot.fig.root);
        disposeFig(slot.fig);
      }
      const look = lookWithFace(char.carnivalBase, state[slot.key]);
      slot.fig = buildFigure(look, { badgeColor: char.color, style: 'papier', exaggeration: state.exa });
      slot.fig.root.position.x = slot.x;
      slot.fig.root.rotation.y = slot.x < 0 ? 0.2 : -0.2;
      scene.add(slot.fig.root);
    }
  });
}

function resize() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 45 : 30;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  for (const slot of slots) if (slot.fig) poseFigure(slot.fig, idle, { attacking: false, t, runPhase: 0, celebrate: false });
  controls.update();
  renderer.render(scene, camera);
});

// --- Réglages du visage (curseurs) ---
const paramInputs = {};
function buildParamSliders() {
  const box = $('params');
  box.innerHTML = '';
  for (const [key, label] of Object.entries(FACE_PARAMS)) {
    const row = document.createElement('div');
    row.className = 'param' + (MEASURED_KEYS.includes(key) ? ' measured' : '');
    row.innerHTML = `<label title="${label}">${label}</label><input type="range" min="-3" max="3" step="0.05" /><span class="v"></span>`;
    const input = row.querySelector('input');
    const v = row.querySelector('.v');
    input.addEventListener('input', () => {
      state.face[key] = Number(input.value);
      v.textContent = Number(input.value).toFixed(2);
      rebuild();
    });
    paramInputs[key] = { input, v };
    box.appendChild(row);
  }
}
function refreshSliders() {
  for (const [key, { input, v }] of Object.entries(paramInputs)) {
    const val = state.face[key] ?? 0;
    input.value = val;
    v.textContent = val.toFixed(2);
  }
}

function selectChar(id) {
  state.charId = id;
  const char = CHARACTERS.find((c) => c.id === id);
  state.saved = { ...char.faceData };
  state.face = { ...state.saved };
  state.photos = [];
  $('photos').innerHTML = '';
  $('status').textContent = '';
  $('save-status').textContent = '';
  refreshSliders();
  refreshColors();
  rebuild();
}

// --- Couleurs (peau, cheveux, yeux) ---
const COLOR_KEYS = { skinColor: 'skin', hairColor: 'hairColor', eyeColor: 'eyes' };
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
function refreshColors() {
  const char = CHARACTERS.find((c) => c.id === state.charId);
  for (const [key, lookKey] of Object.entries(COLOR_KEYS)) {
    $(key).value = hex(state.face[key] ?? char.carnivalBase[lookKey] ?? 0);
  }
}
for (const key of Object.keys(COLOR_KEYS)) {
  $(key).addEventListener('input', (e) => {
    state.face[key] = parseInt(e.target.value.slice(1), 16);
    rebuild();
  });
}

// Couleur « médiane » de petites zones de la photo (résiste aux reflets et aux mèches)
function sampleColors(img, landmarks) {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const px = (l) => [l.x * W, l.y * H];
  const faceH = Math.hypot((landmarks[10].x - landmarks[152].x) * W, (landmarks[10].y - landmarks[152].y) * H);
  const faceW = Math.hypot((landmarks[234].x - landmarks[454].x) * W, (landmarks[234].y - landmarks[454].y) * H);
  const pixels = (points, r) => {
    const vals = [];
    for (const [x, y] of points) {
      const s = Math.max(1, Math.round(r));
      const x0 = Math.max(0, Math.round(x - s));
      const y0 = Math.max(0, Math.round(y - s));
      const w = Math.min(W - x0, 2 * s);
      const h = Math.min(H - y0, 2 * s);
      if (w <= 0 || h <= 0) continue;
      const d = ctx.getImageData(x0, y0, w, h).data;
      for (let i = 0; i < d.length; i += 4) vals.push([d[i], d[i + 1], d[i + 2]]);
    }
    return vals;
  };
  const median = (vals) =>
    [0, 1, 2].map((c) => {
      const a = vals.map((v) => v[c]).sort((p, q) => p - q);
      return a[Math.floor(a.length / 2)] ?? 0;
    });
  // Couleurs de peinture (gouache de carnaval) : saturation et luminosité ajustables
  const paint = ([r, g, b], sat = 1, light = 1) => {
    const c = new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    const hsl = {};
    c.getHSL(hsl, THREE.SRGBColorSpace);
    c.setHSL(hsl.h, Math.min(1, hsl.s * sat), Math.min(0.95, hsl.l * light), THREE.SRGBColorSpace);
    return c.getHex();
  };
  const skin = median(pixels([px(landmarks[50]), px(landmarks[280]), px(landmarks[151])], faceH * 0.025));
  // Cheveux : au-dessus du front et des tempes, en écartant ce qui ressemble à la peau
  const [tx, ty] = px(landmarks[10]);
  const hairPts = [];
  for (const k of [0.12, 0.2, 0.28, 0.36]) for (const dx of [-0.25, 0, 0.25]) hairPts.push([tx + dx * faceW, ty - k * faceH]);
  for (const i of [127, 356]) {
    const [x, y] = px(landmarks[i]);
    hairPts.push([x, y - 0.12 * faceH], [x, y - 0.2 * faceH]);
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const bgSample = median(pixels([[W * 0.03, H * 0.03], [W * 0.97, H * 0.03]], 6));
  const hairVals = pixels(hairPts.filter(([x, y]) => y > 0 && x > 0 && x < W), faceH * 0.02).filter(
    (v) => dist(v, skin) > 45 && dist(v, bgSample) > 40,
  );
  const out = { skinColor: paint(skin, 0.92, 1.04) };
  if (hairVals.length > 50) out.hairColor = paint(median(hairVals), 1.05);
  // Pas de mesure pour les yeux : sous un éclairage chaud, les pixels d'un œil bleu
  // sont gris (c'est la peau autour qui nous le fait voir bleu), même après une balance
  // des blancs. Cette couleur se choisit à l'œil.
  return out;
}

// --- Mesure des photos ---
let landmarkerPromise = null;
function getLandmarker() {
  if (!landmarkerPromise) {
    setStatus('Chargement de l’outil de mesure (MediaPipe, ~4 Mo la première fois)…');
    landmarkerPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
      return FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
    })();
    landmarkerPromise.catch(() => (landmarkerPromise = null));
  }
  return landmarkerPromise;
}

function setStatus(text, cls = '') {
  $('status').textContent = text;
  $('status').className = cls;
}

async function addPhotos(files) {
  let landmarker;
  try {
    landmarker = await getLandmarker();
  } catch (e) {
    setStatus(`Impossible de charger MediaPipe (connexion internet ?) : ${e.message}`, 'warn');
    return;
  }
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    setStatus(`Analyse de ${file.name}…`);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      setStatus(`${file.name} : image illisible.`, 'warn');
      continue;
    }
    const result = landmarker.detect(img);
    const landmarks = result.faceLandmarks?.[0];
    if (!landmarks) {
      setStatus(`${file.name} : aucun visage trouvé.`, 'warn');
      URL.revokeObjectURL(url);
      continue;
    }
    const matrix = result.facialTransformationMatrixes?.[0]?.data;
    const pts = alignLandmarks(landmarks, img.naturalWidth, img.naturalHeight, matrix);
    const raw = rawMeasures(pts);
    const { messages: warnings, skip } = photoWarnings(pts, matrix, result.faceBlendshapes?.[0]?.categories);
    const colors = sampleColors(img, landmarks);
    const photo = { name: file.name, img, url, landmarks, raw, skip, warnings, colors };
    state.photos.push(photo);
    drawPhoto(photo);
  }
  applyMeasures();
}

// Groupe de comparaison : les autres persos déjà mesurés + celui-ci (photos en cours)
function currentMeasures() {
  return { ...averageRaw(state.photos), photos: state.photos.length };
}
function applyMeasures() {
  if (!state.photos.length) return;
  const mine = currentMeasures();
  const others = Object.entries(POPULATION).filter(([id]) => id !== state.charId).map(([, e]) => e);
  const n = others.length + 1;
  const stats = n >= 3 ? populationStats([...others, mine]) : null;
  setStatus(
    n >= 3 ? `Comparé au groupe de ${n} visages mesurés.` : 'Groupe trop petit (< 3 visages) : comparé au visage moyen de MediaPipe (moins fiable).',
    n >= 3 ? 'ok' : 'warn',
  );
  // Les mesures ignorées (sourire…) gardent leur ancienne valeur
  Object.assign(state.face, faceFromRaw(mine.raw, stats, mine.skip));
  // Couleurs : on ne remplace jamais une couleur déjà choisie (elle a pu être corrigée
  // à la main). Pour reprendre celles de la photo : bouton « Reprendre de la photo ».
  for (const [k, color] of Object.entries(state.photos[0].colors)) state.face[k] ??= color;
  refreshColors();
  refreshSliders();
  rebuild();
}

// Photo recadrée sur le visage, avec les points et les mesures dessinés
function drawPhoto(photo) {
  const { img, landmarks } = photo;
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  let x0 = 1;
  let y0 = 1;
  let x1 = 0;
  let y1 = 0;
  for (const l of landmarks) {
    x0 = Math.min(x0, l.x);
    y0 = Math.min(y0, l.y);
    x1 = Math.max(x1, l.x);
    y1 = Math.max(y1, l.y);
  }
  const pad = 0.25;
  const cw = (x1 - x0) * W;
  const ch = (y1 - y0) * H;
  const sx = Math.max(0, x0 * W - cw * pad);
  const sy = Math.max(0, y0 * H - ch * pad);
  const sw = Math.min(W - sx, cw * (1 + 2 * pad));
  const sh = Math.min(H - sy, ch * (1 + 2 * pad));
  const canvas = document.createElement('canvas');
  canvas.width = 340;
  canvas.height = Math.round((340 * sh) / sw);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const k = canvas.width / sw;
  const px = (l) => [(l.x * W - sx) * k, (l.y * H - sy) * k];
  ctx.fillStyle = 'rgba(127, 224, 160, 0.8)';
  for (const l of landmarks.slice(0, 468)) {
    const [x, y] = px(l);
    ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
  }
  ctx.strokeStyle = '#ffcf3f';
  ctx.lineWidth = 1.5;
  for (const [a, b] of MEASURE_LINES) {
    const [ax, ay] = px(landmarks[a]);
    const [bx, by] = px(landmarks[b]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  const box = document.createElement('div');
  box.className = 'photo';
  box.innerHTML = `<div class="name"><span></span><button type="button" title="Retirer">✕</button></div>`;
  box.querySelector('span').textContent = photo.name;
  box.appendChild(canvas);
  for (const w of photo.warnings) {
    const p = document.createElement('p');
    p.className = 'warn';
    p.textContent = '⚠ ' + w;
    box.appendChild(p);
  }
  if (!photo.warnings.length) {
    const p = document.createElement('p');
    p.className = 'warn ok';
    p.textContent = '✓ Photo de face, expression neutre.';
    box.appendChild(p);
  }
  box.querySelector('button').addEventListener('click', () => {
    state.photos = state.photos.filter((p) => p !== photo);
    URL.revokeObjectURL(photo.url);
    box.remove();
    applyMeasures();
  });
  $('photos').appendChild(box);
}

// --- Enregistrement ---
async function save() {
  const btn = $('save');
  btn.disabled = true;
  try {
    const res = await fetch('/__atelier/face', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: state.charId, face: state.face, measures: state.photos.length ? currentMeasures() : null }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error);
    const char = CHARACTERS.find((c) => c.id === state.charId);
    char.faceData = { ...state.face };
    char.carnivalLook = lookWithFace(char.carnivalBase, char.faceData);
    state.saved = { ...state.face };
    if (state.photos.length) POPULATION[state.charId] = currentMeasures();
    rebuild();
    $('save-status').innerHTML = '<span class="ok">✓ Enregistré dans src/fighters/faces.json.</span> Recharge le jeu ou atelier.html pour le voir.';
  } catch (e) {
    $('save-status').innerHTML = `<span class="warn">Échec : ${e.message} (le serveur « npm run dev » tourne-t-il ?)</span>`;
  } finally {
    btn.disabled = false;
  }
}

// --- Branchements ---
const sel = $('char');
for (const c of CHARACTERS) sel.add(new Option(c.fullName, c.id));
sel.addEventListener('change', () => selectChar(sel.value));
$('files').addEventListener('change', (e) => {
  addPhotos([...e.target.files]);
  e.target.value = '';
});
const drop = $('drop');
drop.addEventListener('dragover', (e) => {
  e.preventDefault();
  drop.classList.add('over');
});
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  addPhotos([...e.dataTransfer.files]);
});
$('exa').addEventListener('input', (e) => {
  state.exa = Number(e.target.value);
  $('exa-v').textContent = `×${state.exa.toFixed(1)}`;
  rebuild();
});
$('photo-colors').addEventListener('click', () => {
  if (!state.photos.length) {
    setStatus('Ajoute d’abord une photo.', 'warn');
    return;
  }
  Object.assign(state.face, state.photos[0].colors);
  refreshColors();
  rebuild();
});
$('save').addEventListener('click', save);
$('reset').addEventListener('click', () => {
  state.face = { ...state.saved };
  refreshSliders();
  rebuild();
});

buildParamSliders();
selectChar(state.charId);
resize();

// Accès depuis la console (tests) : __caricature.addPhotos([...fichiers])
window.__caricature = { state, sampleColors, addPhotos, save, applyMeasures, POPULATION, rebuild, renderer, scene, camera, controls, slots };
