// Maquette de l'écran titre (dev seulement, voir soiree.html). Rien n'est branché.
//
// Idée : l'écran titre garde une place fixe pour jouer (« Jouer », « À deux », « En ligne »),
// et une case « À la une » qui met en avant UN sujet du moment. Pendant la campagne, c'est le
// classement (podium + compte à rebours) ; plus tard, ce pourra être un nouveau mode (Carrière),
// une arène, un tournoi spécial… Le grand tableau des résultats devient un écran à part, joué
// en grand une fois par semaine (1er lancement après lundi 0 h : « Les résultats sont tombés ! »).
//
// Derrière : le vrai Plateau Télé en 3D, avec le perso « du moment » (l'élu de la semaine).

import * as THREE from 'three';
import { createScene } from '../render/scene.js';
import { CHARACTERS, getCharacter } from '../fighters/characters.js';
import { buildGameFigure } from '../render/gameFigure.js';
import { poseFigure } from '../render/figure.js';
import { createPortraits } from '../render/portraits.js';
import { applyCarnivalUi } from '../ui/carnival.js';
import { lireClassement, mesVoix } from '../net/classement.js';
import { loadTrophies } from '../game/tournament.js';

applyCarnivalUi();

const params = new URLSearchParams(location.search);
const empty = params.has('vide');
const subject = params.get('une') === 'carriere' ? 'carriere' : 'classement';
const $ = (id) => document.getElementById(id);
const name = (id) => getCharacter(id).name;
const votesText = (n) => `${n.toLocaleString('fr-FR')} voix`;
const pct = (r) => (r.victoires + r.defaites ? Math.round((100 * r.victoires) / (r.victoires + r.defaites)) : 0);
const rankText = (i) => (i === 0 ? '1ᵉʳ' : `${i + 1}ᵉ`);

// --- Les voix (fausses par défaut) ---
function fakeData() {
  const ids = CHARACTERS.map((c) => c.id).sort(() => Math.random() - 0.5);
  const forced = params.get('tete');
  if (forced && ids.includes(forced)) ids.splice(0, 0, ...ids.splice(ids.indexOf(forced), 1));
  let v = 300 + Math.floor(Math.random() * 160);
  const rows = ids.map((perso, i) => {
    const r = { perso, voix: empty ? 0 : v, victoires: 0, defaites: 0 };
    v = Math.max(4, v - (i === 2 ? 3 : 12 + Math.floor(Math.random() * 55))); // un duel serré pour la 3ᵉ place
    r.victoires = Math.round(r.voix / 1.4);
    r.defaites = Math.round(r.victoires * (0.6 + Math.random() * 0.8));
    return r;
  });
  const others = ids.slice(1);
  return { cetteSemaine: rows, elus: empty ? [] : [{ perso: others[Math.floor(Math.random() * others.length)] }], fin: null };
}
let data = fakeData();
if (params.has('vraies')) {
  const real = await lireClassement({ frais: true });
  if (real) data = { cetteSemaine: real.cetteSemaine, elus: real.elus, fin: real.semaine.fin };
}
const rows = data.cetteSemaine;
const nobody = rows[0].voix === 0;
// sur le plateau : l'élu… sauf s'il n'y en a pas (ou si « À la une » parle d'autre chose)
const hasElected = !nobody && subject === 'classement';
const leader = nobody ? CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id : rows[0].perso;

// --- La scène 3D : le Plateau Télé, le perso du moment au milieu ---
const view = createScene($('game'));
view.setArena('plateau');
const char = getCharacter(leader);
let fig = buildGameFigure(char);
view.scene.add(fig.root);
const fighterLike = { state: 'free', onGround: true, vel: { x: 0, y: 0, z: 0 }, dizzy: false, stateFrame: 10, attack: { comboStep: 1, arm: -1 }, guardFlash: 0, parryFlash: false, dodge: null, stamina: 100, char };
const still = { attacking: false, ext: 1, activeProgress: 0, move: { startup: -1, teleport: { frame: 0 } }, runPhase: 0 };
// Pas d'élu à fêter : aucun favori, les 8 passent à tour de rôle sur le plateau
if (!hasElected) {
  const built = { [leader]: fig };
  let turn = CHARACTERS.findIndex((c) => c.id === leader);
  setInterval(() => {
    turn = (turn + 1) % CHARACTERS.length;
    const c = CHARACTERS[turn];
    view.scene.remove(fig.root);
    fig = built[c.id] ??= buildGameFigure(c);
    fighterLike.char = c;
    view.scene.add(fig.root);
  }, 3500);
}

// Confettis (couleurs du drapeau et du perso) : une petite pluie, et une averse au dévoilement
const CONFETTI = 260;
const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.06, 0.09), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CONFETTI);
const bits = [];
const palette = [0x2f5bb5, 0xffffff, 0xd23a3a, 0xf2c440, new THREE.Color(char.color).getHex()];
for (let i = 0; i < CONFETTI; i++) {
  bits.push({ x: 0, y: -10, z: 0, vy: 0, spin: Math.random() * 6, phase: Math.random() * 7, axis: new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize() });
  confetti.setColorAt(i, new THREE.Color(palette[i % palette.length]));
}
confetti.frustumCulled = false;
confetti.visible = hasElected;
view.scene.add(confetti);
const dummy = new THREE.Object3D();
let rainAmount = 0; // part des confettis en l'air (0 à 1)
function dropConfetti(bit, burst) {
  bit.x = (Math.random() - 0.5) * 5;
  bit.z = (Math.random() - 0.5) * 3.2;
  bit.y = burst ? 2.5 + Math.random() * 3 : 4.5 + Math.random() * 2;
  bit.vy = 0.5 + Math.random() * 0.6;
}
function burst() {
  if (!hasElected) return;
  rainAmount = 1;
  bits.forEach((b) => dropConfetti(b, true));
  view.shake(0.8); // (la foule s'agite)
  setTimeout(() => (rainAmount = 0.25), 6000); // puis une petite pluie
}

// La caméra cadre le perso sur la gauche de l'image (les panneaux prennent la droite)
function frame() {
  const w = innerWidth;
  const h = innerHeight;
  view.camera.setViewOffset(w, h, w / h > 1.25 ? w * (h < 500 ? 0.2 : 0.24) : 0, 0, w, h);
  view.camera.updateProjectionMatrix();
}
addEventListener('resize', frame);
frame();

let last = performance.now();
const start = last;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = (now - start) / 1000;
  poseFigure(fig, fighterLike, { ...still, t, celebrate: hasElected });
  const H = fig.height;
  const close = innerHeight < 500 ? 0.86 : 1;
  view.camera.position.set(0.5 + Math.sin(t * 0.21) * 0.5, H * 0.42, (2.7 + Math.sin(t * 0.13) * 0.2) * close + H * 0.45);
  view.camera.lookAt(0, H * 0.6, 0);
  if (rainAmount > 0) {
    bits.forEach((b, i) => {
      b.y -= b.vy * dt;
      b.x += Math.sin(t * 1.7 + b.phase) * dt * 0.25;
      // en petite pluie, seule une partie des confettis repart d'en haut
      if (b.y < 0.02) (i / CONFETTI < rainAmount ? dropConfetti(b, false) : (b.y = -10));
      dummy.position.set(b.x, b.y, b.z);
      dummy.quaternion.setFromAxisAngle(b.axis, t * b.spin + b.phase);
      dummy.updateMatrix();
      confetti.setMatrixAt(i, dummy.matrix);
    });
    confetti.instanceMatrix.needsUpdate = true;
  }
  view.updateDecor(dt);
  view.render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// --- L'étiquette sous le perso ---
if (hasElected) {
  $('elected-name').textContent = char.name;
  $('elected-votes').textContent = votesText(rows[0].voix);
} else if (subject === 'classement') {
  $('elected').classList.add('waiting');
  $('sash-text').textContent = 'Qui sera élu ?';
  $('elected-name').textContent = 'Les bureaux de vote sont ouverts';
  $('elected-votes').textContent = 'La 1ʳᵉ victoire de la semaine met ton perso en tête';
} else {
  $('elected').hidden = true;
}

// --- Les têtes (photographiées en 3D, comme les cartes du menu) : tout <span data-head="id"> ---
const heads = {};
const headHtml = (id) => `<span class="headimg" data-head="${id}" style="--c:${getCharacter(id).color}">${heads[id] ? `<img src="${heads[id]}" alt="" />` : '<span class="dot"></span>'}</span>`;
createPortraits(CHARACTERS, (id, img) => {
  heads[id] = img;
  document.querySelectorAll(`[data-head="${id}"]`).forEach((el) => (el.innerHTML = `<img src="${img}" alt="" />`));
});

// --- 1. La case « À la une » ---
function uneClassement() {
  const podium = [1, 0, 2].map((i) => {
    const r = rows[i];
    return `<div class="step s${i + 1}">
      ${nobody ? '<span class="headimg mystery">?</span>' : headHtml(r.perso)}
      <div class="block"><b>${nobody ? '–' : i + 1}</b><small>${nobody ? '' : votesText(r.voix)}</small></div>
      <span class="pname">${nobody ? '' : name(r.perso)}</span></div>`;
  }).join('');
  const hook = nobody
    ? 'Personne n’a encore voté : la 1ʳᵉ victoire contre le Député ou le Président met ton perso en tête.'
    : `Duel serré : ${name(rows[2].perso)} n’a que ${votesText(rows[2].voix - rows[3].voix)} d’avance sur ${name(rows[3].perso)}.`;
  return `
    <span class="tag">À la une</span>
    <div class="une-head"><h3>${nobody ? 'Les bureaux de vote sont ouverts' : 'L’élu de la semaine'}</h3>
      <div class="clock mini"><small>Fin du scrutin</small><b class="countdown">–</b></div></div>
    <div class="une-body">
      <div class="podium">${podium}</div>
      <div class="une-side"><p>${hook}</p>
        <button type="button" class="see" data-go="results">Voir les résultats</button></div>
    </div>`;
}
function uneCarriere() {
  const ladder = ['Conseiller municipal', 'Député', 'Ministre', 'L’Élysée ?'];
  return `
    <span class="tag">À la une · bientôt</span>
    <div class="une-head"><h3>Mode Carrière</h3></div>
    <div class="une-body">
      <ol class="ladder">${ladder.map((l, i) => `<li style="--i:${i}">${l}</li>`).join('')}</ol>
      <div class="une-side"><p>Pars de rien, gagne en notoriété combat après combat, et grimpe jusqu’au sommet.</p>
        <button type="button" class="see" data-mock="Mode Carrière">En savoir plus</button></div>
    </div>`;
}
$('une').innerHTML = subject === 'carriere' ? uneCarriere() : uneClassement();

// --- 2. Le grand tableau ---
const chart = $('chart');
const top = Math.max(1, rows[0].voix);
const cols = rows.map((r, i) => {
  const c = getCharacter(r.perso);
  const col = document.createElement('div');
  col.className = 'col' + (i === 0 && !nobody ? ' first' : '');
  col.style.setProperty('--c', c.color);
  col.style.setProperty('--h', nobody ? 0.08 : Math.max(0.06, r.voix / top));
  col.style.setProperty('--d', `${(rows.length - 1 - i) * 0.12}s`); // le 1er arrive en dernier
  col.innerHTML = `
    <div class="bar"><div class="head">${headHtml(r.perso)}</div><b class="n">0</b></div>
    <span class="rank">${nobody ? '–' : i + 1}</span>
    <span class="name">${c.name}</span>
    <small class="pct">${r.victoires + r.defaites ? pct(r) + ' %' : ''}</small>`;
  chart.append(col);
  return col;
});
if (nobody) $('board-title').textContent = 'Personne n’a encore voté';
const mine = Object.entries(mesVoix()).sort((a, b) => b[1] - a[1]);
$('mine').textContent = mine.length ? `Tu as apporté ${votesText(mine[0][1])} à ${name(mine[0][0])}` : 'Gagne contre le Député ou le Président pour voter';

// Dévoilement (comme à 20 h) : les barres montent, le 1er arrive en dernier
let revealTimers = [];
function reveal() {
  revealTimers.forEach(clearTimeout);
  document.body.classList.remove('revealed', 'crowned');
  void chart.offsetHeight; // (repart de zéro)
  document.body.classList.add('revealed');
  rows.forEach((r, i) => countUp(cols[i].querySelector('.n'), r.voix, (rows.length - 1 - i) * 120 + 200));
  revealTimers = [setTimeout(() => {
    if (nobody) return;
    document.body.classList.add('crowned');
    burst();
  }, (rows.length - 1) * 120 + 900)];
}
function countUp(el, to, delay) {
  const t0 = performance.now() + delay;
  const step = (now) => {
    const k = Math.min(1, Math.max(0, (now - t0) / 900));
    el.textContent = Math.round(to * (1 - (1 - k) ** 3)).toLocaleString('fr-FR');
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// --- Navigation entre les écrans ---
function go(screen) {
  document.body.dataset.screen = screen;
  if (screen === 'results') reveal();
}
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-go]');
  if (target) go(target.dataset.go);
});

// 1er lancement de la semaine (ici simulé par ?lundi=1 ; dans le jeu : la semaine vue en dernier,
// gardée sur l'appareil) : le grand moment, puis l'écran titre.
if (params.has('lundi') && subject === 'classement' && !nobody) {
  $('board-title').textContent = 'Les résultats sont tombés !';
  $('results-back').textContent = 'Continuer';
  setTimeout(() => go('results'), 400);
} else {
  go('title');
  setTimeout(() => {
    document.body.classList.add('crowned');
    if (hasElected) {
      rainAmount = 0.25;
      bits.forEach((b) => dropConfetti(b, false));
    }
  }, 500);
}

// --- Compte à rebours jusqu'à lundi 0 h (heure de Paris) ---
function nextMonday() {
  if (data.fin) return data.fin;
  const now = new Date();
  // l'heure de Paris, lue comme si c'était de l'UTC
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
  const paris = Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const day = new Date(paris).getUTCDay(); // 0 = dimanche
  const midnight = Date.UTC(+p.year, p.month - 1, +p.day);
  const monday = midnight + ((8 - day) % 7 || 7) * 86_400_000;
  return now.getTime() + (monday - paris);
}
const end = nextMonday();
function tick() {
  const s = Math.max(0, Math.floor((end - Date.now()) / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const text = d ? `${d} j ${h} h ${String(m).padStart(2, '0')}` : `${h} h ${String(m).padStart(2, '0')} min ${String(s % 60).padStart(2, '0')}`;
  document.querySelectorAll('.countdown').forEach((el) => (el.textContent = text));
  document.querySelectorAll('.clock').forEach((el) => el.classList.toggle('hurry', d === 0));
}
tick();
setInterval(tick, 1000);

// --- Le bandeau « en direct » : l'actualité de TOUT le jeu, pas seulement du classement ---
function news() {
  const out = [];
  if (nobody) out.push('Les bureaux de vote sont ouverts : chaque victoire contre le Député ou le Président compte');
  else {
    out.push(`${name(rows[0].perso)} en tête avec ${votesText(rows[0].voix)}`);
    let best = 1; // le duel le plus serré
    for (let i = 1; i < rows.length; i++) if (rows[i - 1].voix - rows[i].voix < rows[best - 1].voix - rows[best].voix) best = i;
    out.push(`Duel serré : ${name(rows[best - 1].perso)} et ${name(rows[best].perso)} à ${votesText(rows[best - 1].voix - rows[best].voix)} d’écart`);
  }
  if (data.elus[0]) out.push(`La semaine dernière, l’élu était ${name(data.elus[0].perso)}`);
  const trophies = loadTrophies();
  out.push(trophies.length ? `Tournoi : tu as ${trophies.length} trophée${trophies.length > 1 ? 's' : ''} sur 8` : 'Tournoi : 8 persos, 3 combats, un trophée à gagner');
  out.push('Astuce : esquiver au bon moment marche toujours, même à bout de souffle');
  if (mine.length) out.push(`Tu as apporté ${votesText(mine[0][1])} à ${name(mine[0][0])}`);
  out.push('Astuce : garde les poings levés face aux photographes de l’Élysée');
  return out;
}
const items = news().map((t) => `<span class="item">${t}</span>`).join('<span class="sep">★</span>');
// deux fois la même suite, pour que la boucle ne se voie pas
$('ticker').innerHTML = `<div class="run">${items}<span class="sep">★</span></div><div class="run" aria-hidden="true">${items}<span class="sep">★</span></div>`;

// --- Boutons pas encore branchés ---
let toastTimer;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mock]');
  if (!b) return;
  $('toast').textContent = `Maquette : « ${b.dataset.mock} » n’est pas encore branché`;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 1800);
});
window.__soiree = { view, rows, go };
