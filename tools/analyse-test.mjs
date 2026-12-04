// Analyse des parties enregistrées en mode test (voir src/dev/playtest.js).
//
//   node tools/analyse-test.mjs              -> la dernière session
//   node tools/analyse-test.mjs <session>    -> une session précise (nom du dossier dans logs/)
//   node tools/analyse-test.mjs --toutes     -> toutes les sessions ensemble
//
// Écrit un rapport lisible dans la console.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../logs/', import.meta.url));
const LEVEL = { easy: 'Stagiaire', medium: 'Député', hard: 'Président' };
// Ce que prévoient les simulations pour un joueur qui appuie en ~0,46 s (CLAUDE.md, lot 2 et 4)
const PREDICTED = {
  easy: { dodge: 82, win: 100 },
  medium: { dodge: 65, win: 77 },
  hard: { dodge: 37, win: 26 },
};

// --- Lecture des fichiers ---
if (!fs.existsSync(ROOT)) {
  console.log('Aucun dossier logs/ : aucune partie enregistrée pour l’instant.');
  process.exit(0);
}
const sessions = fs.readdirSync(ROOT).filter((d) => fs.statSync(path.join(ROOT, d)).isDirectory()).sort();
const arg = process.argv[2];
const chosen = arg === '--toutes' ? sessions : arg ? [arg] : sessions.slice(-1);
if (!chosen.length || chosen.some((s) => !sessions.includes(s))) {
  console.log(`Session introuvable. Sessions disponibles :\n  ${sessions.join('\n  ') || '(aucune)'}`);
  process.exit(1);
}
const matches = [];
for (const s of chosen) {
  for (const f of fs.readdirSync(path.join(ROOT, s)).filter((f) => f.endsWith('.json')).sort()) {
    matches.push(JSON.parse(fs.readFileSync(path.join(ROOT, s, f), 'utf8')));
  }
}
if (!matches.length) {
  console.log('Session vide.');
  process.exit(0);
}

// --- Petits outils ---
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)} %` : '—');
const sec = (frames) => `${(frames / 60).toFixed(2)} s`;
const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const count = (list, fn) => list.filter(fn).length;
const label = (m) => (m.mode === 'training' ? 'Entraînement' : m.mode === 'tournament' ? `Tournoi (${LEVEL[m.niveau] ?? m.niveau})` : LEVEL[m.niveau] ?? m.niveau ?? m.mode);
const line = (title) => console.log(`\n=== ${title} ${'='.repeat(Math.max(0, 60 - title.length))}`);

// --- Analyse des coups forts reçus ---
function heavyReport(list, levelKey) {
  // (on ne compte pas les coups arrivés pendant qu'on était encore sonné : impossible d'esquiver)
  const all = list.filter((r) => r.type === 'fort' && r.esquive && r.resultat !== 'raté' && r.resultat !== 'interrompu');
  const heavies = all.filter((r) => (r.imagesSonne ?? 0) < r.impactDans - 12);
  if (!heavies.length) return console.log('  Coups forts reçus : aucun (à portée).');
  if (all.length > heavies.length) console.log(`  (${all.length - heavies.length} coup(s) fort(s) ignoré(s) : arrivés pendant que tu étais sonné ou au sol)`);
  const dodged = heavies.filter((r) => r.resultat === 'esquivé');
  const pressed = heavies.filter((r) => r.appui);
  const early = count(heavies, (r) => r.appui?.avantSignal && r.resultat !== 'esquivé');
  const late = count(heavies, (r) => r.appui && r.appui.apres > r.impactDans && r.resultat !== 'esquivé');
  const noPress = count(heavies, (r) => !r.appui && !r.appuiAvant && r.resultat !== 'esquivé');
  const pred = PREDICTED[levelKey];
  console.log(`  Coups forts reçus (à portée) : ${heavies.length}`);
  console.log(`    Esquivés : ${dodged.length} (${pct(dodged.length, heavies.length)})${pred ? `   [simulation : ~${pred.dodge} %]` : ''}`);
  console.log(`      dont parfaits : ${count(dodged, (r) => r.parfaite)} · avec contre gagné (bonne direction) : ${count(dodged, (r) => r.contreGagne)} (${pct(count(dodged, (r) => r.contreGagne), dodged.length)})`);
  const won = dodged.filter((r) => r.contreGagne);
  console.log(`      contre vraiment lancé à temps : ${count(won, (r) => r.contreLance !== false && r.contreLance != null)} sur ${won.length}`);
  console.log(`    Ratés : trop tôt ${early} · trop tard ${late} · sans appuyer ${noPress} · bloqués ${count(heavies, (r) => r.resultat === 'bloqué')}`);
  // Pourquoi pas d'esquive ? D'après ce que faisait le joueur quand le coup est parti.
  const missed = heavies.filter((r) => r.resultat !== 'esquivé');
  const why = {
    'tu attaquais': count(missed, (r) => r.etatJoueur === 'attack'),
    'tu étais en garde': count(missed, (r) => r.etatJoueur === 'block' && !r.appui),
    'tu avais déjà esquivé (trop tôt)': count(missed, (r) => r.etatJoueur === 'dodge'),
    'tu étais sonné': count(missed, (r) => r.etatJoueur === 'hitstun' || r.etatJoueur === 'knockdown'),
    'tu étais libre, sans appuyer': count(missed, (r) => r.etatJoueur === 'free' && !r.appui),
    'tu as appuyé, raté quand même': count(missed, (r) => ['free', 'block'].includes(r.etatJoueur) && r.appui),
  };
  console.log(`    Quand le coup est parti : ${Object.entries(why).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(' · ')}`);
  // Temps de réaction : du départ du coup à l'appui (en temps de JEU : le ralenti de
  // l'entraînement ne fausse rien)
  const reactions = pressed.map((r) => r.appui.apres);
  const okReactions = dodged.filter((r) => r.appui).map((r) => r.appui.apres);
  if (reactions.length) {
    console.log(`    Temps avant d'appuyer (médiane) : ${sec(median(reactions))} · quand ça réussit : ${okReactions.length ? sec(median(okReactions)) : '—'}`);
    const impact = median(heavies.map((r) => r.impactDans));
    const signal = median(heavies.filter((r) => r.signal != null).map((r) => r.signal));
    console.log(`    (repères : appuyer marche dès ${signal != null ? sec(signal) : '?'}, l'impact arrive à ${sec(impact)})`);
  }
  // Direction tenue
  const launched = heavies.filter((r) => r.esquiveLancee);
  if (launched.length) {
    const dir = count(launched, (r) => r.esquiveLancee.dirigee);
    const right = count(launched, (r) => r.esquiveLancee.dirigee && r.esquiveLancee.sens === r.esquive);
    console.log(`    Direction donnée : ${pct(dir, launched.length)} des esquives · la bonne (sens) : ${pct(right, launched.length)}`);
    for (const kind of ['side', 'duck', 'back']) {
      const k = launched.filter((r) => r.esquive === kind);
      if (k.length) {
        const name = { side: 'sur le côté (poings)', duck: 'vers lui (se baisser)', back: 'à l’opposé (reculer)' }[kind];
        console.log(`      il fallait ${name} : ${k.length} fois, bonne direction ${pct(count(k, (r) => r.esquiveLancee.dirigee && r.esquiveLancee.sens === kind), k.length)}`);
      }
    }
  }
}

function quickReport(list) {
  const quick = list.filter((r) => r.type === 'rapide' && r.resultat !== 'raté');
  if (!quick.length) return;
  const by = (res) => count(quick, (r) => r.resultat === res);
  console.log(`  Coups rapides reçus : ${quick.length} · touché ${by('touché') + by('K.O.')} · bloqué ${by('bloqué')} · paré ${by('paré')} · esquivé ${by('esquivé')} · garde cassée ${by('garde cassée')}`);
}

function otherReport(list, waves) {
  const others = list.filter((r) => (r.type === 'spécial' || r.type === 'super') && r.resultat !== 'raté');
  if (others.length) {
    console.log(`  Spéciaux / supers reçus au contact : ${others.length} · esquivés ${count(others, (r) => r.resultat === 'esquivé')} · touché ${count(others, (r) => r.resultat === 'touché' || r.resultat === 'K.O.')}`);
  }
  if (waves.length) console.log(`  Ondes / pièges : ${waves.length} · esquivés ${count(waves, (w) => w.resultat === 'dodge')} · bloqués ${count(waves, (w) => w.resultat === 'block')} · touché ${count(waves, (w) => w.resultat === 'hit' || w.resultat === 'ko')}`);
}

function myReport(mine) {
  if (!mine.length) return;
  const by = (type) => mine.filter((r) => r.type === type);
  const hitRate = (l) => pct(count(l, (r) => ['touché', 'K.O.', 'garde cassée'].includes(r.resultat)), l.length);
  console.log(`  Mes coups : ${mine.length} · rapides ${by('rapide').length} (touchent ${hitRate(by('rapide'))}) · forts ${by('fort').length} (touchent ${hitRate(by('fort'))}) · spéciaux ${by('spécial').length} · supers ${by('super').length}`);
  const counters = mine.filter((r) => r.contre);
  console.log(`    Contres lancés : ${counters.length} (touchent ${hitRate(counters)}) · combos de 3 : ${count(mine, (r) => r.combo >= 3)} · coups donnés à bout de souffle : ${count(mine, (r) => r.aBoutDeSouffle)}`);
}

// --- Un moment marqué : qu'est-ce qui s'est passé dans les 3 s d'avant ? ---
function describeMarker(m, mk) {
  const from = mk.t - 180;
  const events = [
    ...m.coupsRecus.filter((r) => r.t >= from && r.t <= mk.t).map((r) => ({ t: r.t, text: `l'ordi : ${r.type} (${r.coup}) → ${r.resultat}${r.appui ? `, tu as appuyé à ${sec(r.appui.apres)} (impact ${sec(r.impactDans)})` : ', pas d’appui'}${r.esquiveLancee ? `, esquive ${r.esquiveLancee.dirigee ? r.esquiveLancee.sens : 'sans direction'} (il fallait ${r.esquive})` : ''}${r.degats ? `, -${r.degats} PV` : ''}` })),
    ...m.mesCoups.filter((r) => r.t >= from && r.t <= mk.t).map((r) => ({ t: r.t, text: `toi : ${r.type} (${r.coup}${r.contre ? ', contre' : ''}${r.combo > 1 ? `, combo ${r.combo}` : ''}) → ${r.resultat}` })),
  ].sort((a, b) => a.t - b.t);
  const sample = mk.avant?.[mk.avant.length - 1];
  console.log(`  ► Marqueur à ${sec(mk.t)} du match${sample ? ` (distance ${sample[1]} m, toi : ${sample[2]}, ordi : ${sample[5]})` : ''}`);
  if (!events.length) console.log('      aucun coup dans les 3 s d’avant (déplacement / attente)');
  for (const e of events) console.log(`      -${((mk.t - e.t) / 60).toFixed(1)} s · ${e.text}`);
}

// --- Rapport ---
line(`Sessions : ${chosen.join(', ')}`);
console.log(`${matches.length} partie(s) enregistrée(s).`);
for (const m of matches) {
  const rounds = m.manches.filter((r) => r.fin).map((r) => `${r.vieJoueur}-${r.vieOrdi}`).join(' / ');
  const q = m.questions ? `difficulté ${m.questions.difficulte}/5 · fun ${m.questions.fun}/5${m.questions.mot ? ` · « ${m.questions.mot} »` : ''}` : m.mode === 'training' ? '' : 'questions passées';
  const result = m.mode === 'training' ? `${sec(m.duree?.images ?? 0)} d'entraînement` : `${m.gagnant ?? m.fin}${rounds ? ` (vie par manche ${rounds})` : ''}`;
  console.log(`  #${m.match} ${label(m)} · ${m.joueur} contre ${m.ordi} · ${m.appareil?.tactile ? 'doigt' : m.appareil?.manettes?.length ? 'manette' : 'clavier'} · caméra ${m.camera} · ${result}${q ? ` · ${q}` : ''}${m.marqueurs.length ? ` · ${m.marqueurs.length} marqueur(s)` : ''}`);
}

// --- Découverte : comment un nouveau joueur apprend les commandes ---
const ACTIONS = [
  ['bouger', 'bouger'], ['poing', 'poing'], ['pied', 'pied'], ['coupFort', 'coup fort'], ['garde', 'garde'],
  ['esquive', 'appui Esquive'], ['esquiveReussie', '1re esquive réussie'], ['contre', '1er contre'],
  ['blocage', '1er coup bloqué'], ['parade', '1re parade'], ['saut', 'saut'],
  ['special', 'appui Spécial'], ['specialLance', 'spécial lancé'], ['super', 'appui Super'], ['superLance', 'super lancé'],
];
const SCREENS = { title: 'titre', howto: 'Comment jouer', level: 'choix du niveau', select: 'choix du perso', arena: 'choix de l’arène', pause: 'pause', result: 'résultat', options: 'options', about: 'à propos' };
const withFirsts = matches.filter((m) => m.premiers);
if (withFirsts.length) {
  line(`Découverte${matches[0].testeur ? ` (${matches[0].testeur})` : ''}`);
  // Temps passé sur chaque écran de menu, d'après les ouvertures successives
  const trail = matches.flatMap((m) => m.menusAvant ?? []);
  const spent = {};
  trail.forEach(([at, screen], i) => {
    const next = trail[i + 1]?.[0];
    if (screen && next != null) spent[screen] = (spent[screen] ?? 0) + (next - at);
  });
  const first = matches[0];
  console.log(`  Avant le 1er combat : ${((first.debutDepuisSession ?? 0) / 1000).toFixed(0)} s dans les menus · 1er mode choisi : ${label(first)}`);
  console.log(`  « Comment jouer » : ${spent.howto ? `ouvert, ${(spent.howto / 1000).toFixed(0)} s de lecture au total` : 'jamais ouvert'}`);
  const pauses = trail.filter(([, s]) => s === 'pause').length;
  if (pauses) console.log(`  Pauses : ${pauses}${spent.pause ? ` (${(spent.pause / 1000).toFixed(0)} s)` : ''}`);
  const order = [...new Set(trail.map(([, s]) => s).filter(Boolean))].map((s) => SCREENS[s] ?? s);
  if (order.length) console.log(`  Écrans visités : ${order.join(' → ')}`);
  for (const m of withFirsts) {
    const used = ACTIONS.filter(([k]) => m.premiers[k] != null).sort((a, b) => m.premiers[a[0]] - m.premiers[b[0]]);
    const never = ACTIONS.filter(([k]) => m.premiers[k] == null).map(([, n]) => n);
    console.log(`  #${m.match} ${label(m)} (${sec(m.duree?.images ?? 0)}) : ${used.map(([k, n]) => `${n} ${(m.premiers[k] / 60).toFixed(0)} s`).join(' · ') || 'rien'}`);
    if (never.length) console.log(`      pas encore : ${never.join(', ')}`);
  }
  const neverAll = ACTIONS.filter(([k]) => withFirsts.every((m) => m.premiers[k] == null)).map(([, n]) => n);
  console.log(`  Jamais de toute la session : ${neverAll.join(', ') || 'rien, tout a été essayé'}`);
}

// Regroupé par niveau d'adversaire
const groups = new Map();
for (const m of matches) {
  const key = m.mode === 'training' ? 'training' : m.niveau ?? m.mode;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(m);
}
for (const [key, list] of groups) {
  line(key === 'training' ? 'Entraînement' : `Contre le ${LEVEL[key] ?? key}`);
  const finished = list.filter((m) => m.fin === 'fini' && m.mode !== 'training');
  if (finished.length) {
    const wins = count(finished, (m) => m.gagnant === 'joueur');
    console.log(`  Matchs gagnés : ${wins}/${finished.length} (${pct(wins, finished.length)})${PREDICTED[key] ? `   [simulation : ~${PREDICTED[key].win} %]` : ''}`);
    const answered = finished.filter((m) => m.questions);
    if (answered.length) {
      const avg = (k) => (answered.reduce((s, m) => s + m.questions[k], 0) / answered.length).toFixed(1);
      console.log(`  Ressenti moyen : difficulté ${avg('difficulte')}/5 (3 = juste bien) · fun ${avg('fun')}/5`);
    }
  }
  if (key === 'training') {
    for (const m of list) {
      const p = m.entrainement?.paliers ?? [];
      if (p.length) console.log(`  Vitesses du coach : ${p.map(([t, l]) => `${l} (à ${sec(t)})`).join(' → ')} · vitesse finale ${p[p.length - 1][1]}/6`);
    }
  }
  const received = list.flatMap((m) => m.coupsRecus);
  heavyReport(received, key);
  quickReport(received);
  otherReport(received, list.flatMap((m) => m.ondesRecues));
  myReport(list.flatMap((m) => m.mesCoups));
  const total = list.reduce((s, m) => s + (m.duree?.images ?? 0), 0);
  const e = list.reduce((s, m) => ({ fois: s.fois + m.endurance.foisABoutDeSouffle, imgs: s.imgs + m.endurance.imagesABoutDeSouffle, garde: s.garde + m.endurance.imagesEnGarde }), { fois: 0, imgs: 0, garde: 0 });
  console.log(`  Endurance : à bout de souffle ${e.fois} fois (${pct(e.imgs, total)} du temps) · en garde ${pct(e.garde, total)} du temps`);
}

const markers = matches.flatMap((m) => m.marqueurs.map((mk) => [m, mk]));
if (markers.length) {
  line('Moments marqués');
  for (const [m, mk] of markers) {
    console.log(`  (match #${m.match}, ${label(m)})`);
    describeMarker(m, mk);
  }
}
const words = matches.filter((m) => m.questions?.mot);
if (words.length) {
  line('Tes mots');
  for (const m of words) console.log(`  #${m.match} (${label(m)}) : « ${m.questions.mot} »`);
}
console.log('');
