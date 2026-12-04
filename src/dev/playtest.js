// Mode TEST (« boîte noire ») : enregistre ce que fait le joueur pendant un protocole de test,
// pour que Claude analyse ensuite de vraies parties.
//
// Il ne s'allume QUE si on ouvre le jeu avec ?test dans l'adresse (par ex.
// http://localhost:5173/?test=1 pour le protocole 1), et seulement avec `npm run dev`.
// Sans ça, ce fichier ne fait rien et aucune donnée n'est gardée.
//
// Ce qu'il fait :
//   - note chaque coup de l'ordi (quand il part, quand tu appuies, ce qui se passe) ;
//   - note tes propres coups, ton endurance, les manches ;
//   - touche M (ou bouton « Marquer » au doigt) : marque un moment bizarre ou frustrant ;
//   - après chaque match : 3 petites questions ;
//   - enregistre un fichier par match dans logs/<session>/ (dossier ignoré par git).
//
// Rien n'est envoyé sur Internet : le fichier va seulement du navigateur au `npm run dev`
// qui tourne sur cet ordinateur.

import { dodgeCue } from '../game/combat.js';

const RING = 240; // images gardées pour comprendre un moment marqué (4 s)
const SAMPLE_EVERY = 30; // un relevé toutes les 0,5 s
const COUNTER_WAIT = 60; // (images) pour savoir si un contre a été lancé à temps

// Off : un objet qui ne fait rien (le jeu l'appelle sans se poser de question).
const OFF = {
  active: false,
  startMatch() {},
  frame() {},
  contact() {},
  projectileHit() {},
  trainingLevel() {},
  matchOver() {},
  quit() {},
};

function kindOf(move, name) {
  if (name === 'super') return 'super';
  if (name === 'special') return 'spécial';
  if (move.isHeavy) return 'fort';
  if (move.isNormal) return 'rapide';
  return 'autre';
}

const round2 = (v) => Math.round(v * 100) / 100;

// (une session par protocole et par testeur : le test d'un ami ne se mélange pas aux tiens)
function sessionName(protocol, tester) {
  const key = `politobrawl.playtest.session.${protocol}.${tester}`;
  try {
    const saved = sessionStorage.getItem(key);
    if (saved) return saved; // rechargement de la page : même session
  } catch {
    // stockage indisponible
  }
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const name = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}${protocol ? `_p${protocol}` : ''}${tester ? `_${tester}` : ''}`;
  try {
    sessionStorage.setItem(key, name);
  } catch {
    // tant pis
  }
  return name;
}

export function createPlaytest() {
  const params = new URLSearchParams(location.search);
  if (!import.meta.env.DEV || !params.has('test')) return OFF;

  const protocol = (params.get('test') || '').replace(/[^a-z0-9]/gi, '').slice(0, 10);
  // ?joueur=ami : qui joue (par défaut, l'utilisateur lui-même)
  const tester = (params.get('joueur') || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
  const session = sessionName(protocol, tester);

  // Début de la session (gardé si on recharge la page) : pour savoir combien de temps
  // un nouveau joueur passe dans les menus avant de jouer.
  const startKey = `politobrawl.playtest.debut.${session}`;
  let sessionStart = Date.now();
  try {
    sessionStart = Number(sessionStorage.getItem(startKey)) || sessionStart;
    sessionStorage.setItem(startKey, String(sessionStart));
  } catch {
    // tant pis
  }
  const sinceStart = () => Date.now() - sessionStart;

  // Écrans de menu ouverts (titre, Comment jouer, choix du perso...) : [ms depuis le début, écran]
  let menuTrail = [];
  const watchScreens = () => {
    for (const el of document.querySelectorAll('.screen')) {
      let shown = el.classList.contains('show');
      new MutationObserver(() => {
        const now = el.classList.contains('show');
        if (now && !shown) menuTrail.push([sinceStart(), el.id.replace(/^screen-/, '')]);
        shown = now;
      }).observe(el, { attributes: true, attributeFilter: ['class'] });
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchScreens);
  else watchScreens();
  // Fermeture d'un menu (retour au combat) : on le note aussi, pour mesurer le temps passé dessus
  new MutationObserver(() => {
    if (!document.body.classList.contains('menu-open')) menuTrail.push([sinceStart(), null]);
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  let matchNumber = 0;
  try {
    matchNumber = Number(sessionStorage.getItem(`politobrawl.playtest.n.${session}`)) || 0;
  } catch {
    // tant pis
  }

  // ---------- Affichage : badge, bouton Marquer, questions ----------
  const style = document.createElement('style');
  style.textContent = `
    #pt-badge { position: fixed; top: max(6px, env(safe-area-inset-top)); left: 50%; transform: translateX(-50%) translateY(58px);
      z-index: 9000; display: flex; gap: 8px; align-items: center; font: 600 12px/1 system-ui, sans-serif;
      color: #fff; background: rgba(150, 20, 30, 0.85); padding: 5px 10px; border-radius: 99px; pointer-events: none; white-space: nowrap; }
    body.pt-fighting #pt-badge { transform: translateX(-50%) translateY(100px); padding: 3px 8px; opacity: 0.8; } /* (sous le bouton Pause) */
    body.touch.pt-fighting #pt-badge { display: none; } /* au doigt, le bouton « Marquer » suffit */
    #pt-badge .dot { width: 8px; height: 8px; border-radius: 50%; background: #ff5a5a; animation: pt-blink 1.2s infinite; }
    @keyframes pt-blink { 50% { opacity: 0.25; } }
    #pt-mark { position: fixed; z-index: 9001; top: max(6px, env(safe-area-inset-top)); right: max(8px, env(safe-area-inset-right));
      transform: translateY(58px); display: none; font: 700 13px system-ui, sans-serif; color: #fff;
      background: rgba(150, 20, 30, 0.9); border: 2px solid #fff; border-radius: 10px; padding: 8px 12px; touch-action: none; }
    body.touch.pt-fighting #pt-mark { display: block; }
    #pt-toast { position: fixed; z-index: 9002; top: 40%; left: 50%; transform: translate(-50%, -50%); font: 700 18px system-ui, sans-serif;
      color: #fff; background: rgba(0,0,0,0.75); padding: 10px 18px; border-radius: 12px; opacity: 0; transition: opacity 0.2s; pointer-events: none; }
    #pt-toast.show { opacity: 1; }
    #pt-quiz { position: fixed; inset: 0; z-index: 9500; display: none; align-items: center; justify-content: center;
      background: rgba(0, 0, 0, 0.6); font-family: system-ui, sans-serif; padding: 16px; }
    #pt-quiz.show { display: flex; }
    #pt-quiz .box { background: #fffaf0; color: #222; border-radius: 16px; padding: 16px 20px; width: min(460px, 100%);
      max-height: 100%; overflow-y: auto; box-shadow: 0 10px 40px rgba(0,0,0,0.5); }
    #pt-quiz h2 { margin: 0 0 4px; font-size: 18px; }
    #pt-quiz .sub { margin: 0 0 10px; font-size: 13px; color: #666; }
    #pt-quiz .q { margin: 10px 0 4px; font-weight: 700; font-size: 14px; }
    #pt-quiz .scale { display: flex; gap: 6px; }
    #pt-quiz .scale button { flex: 1; font: 700 16px system-ui; padding: 10px 0; border-radius: 10px; border: 2px solid #ccc;
      background: #fff; color: #222; cursor: pointer; }
    #pt-quiz .scale button.on { background: #c8202e; border-color: #c8202e; color: #fff; }
    #pt-quiz .ends { display: flex; justify-content: space-between; font-size: 11px; color: #777; margin-top: 2px; }
    #pt-quiz input[type=text] { width: 100%; box-sizing: border-box; font: 15px system-ui; padding: 8px 10px; border-radius: 10px; border: 2px solid #ccc; }
    #pt-quiz .actions { display: flex; gap: 8px; margin-top: 14px; }
    #pt-quiz .actions button { flex: 1; font: 700 15px system-ui; padding: 11px 0; border-radius: 10px; border: none; cursor: pointer; }
    #pt-quiz .send { background: #c8202e; color: #fff; }
    #pt-quiz .send:disabled { background: #bbb; }
    #pt-quiz .skip { background: #e6e0d4; color: #333; }
  `;
  document.head.appendChild(style);

  const badge = document.createElement('div');
  badge.id = 'pt-badge';
  const badgeText = document.createElement('span');
  badge.innerHTML = '<span class="dot"></span>';
  badge.appendChild(badgeText);
  document.body.appendChild(badge);
  const setBadge = (text) => {
    const touch = document.body.classList.contains('touch');
    badgeText.textContent = text ?? `TEST${protocol ? ` ${protocol}` : ''}${tester ? ` (${tester})` : ''} · enregistrement${touch ? '' : ' · M = marquer un moment'}`;
  };
  setBadge();

  const markButton = document.createElement('div');
  markButton.id = 'pt-mark';
  markButton.textContent = 'Marquer';
  document.body.appendChild(markButton);

  const toast = document.createElement('div');
  toast.id = 'pt-toast';
  document.body.appendChild(toast);
  let toastTimer = 0;
  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 900);
  }

  const quiz = document.createElement('div');
  quiz.id = 'pt-quiz';
  quiz.innerHTML = `
    <div class="box">
      <h2>Avant de continuer : 3 questions</h2>
      <p class="sub">Réponds à l'instinct, ça prend 5 secondes.</p>
      <div class="q">Difficulté ressentie</div>
      <div class="scale" data-q="difficulte">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-v="${n}">${n}</button>`).join('')}</div>
      <div class="ends"><span>trop facile</span><span>juste bien = 3</span><span>trop dur</span></div>
      <div class="q">Fun</div>
      <div class="scale" data-q="fun">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-v="${n}">${n}</button>`).join('')}</div>
      <div class="ends"><span>ennuyeux</span><span></span><span>génial</span></div>
      <div class="q">Un mot ? (facultatif)</div>
      <input type="text" maxlength="200" placeholder="ex. : esquives dures à voir, trop de coups forts…" />
      <div class="actions"><button type="button" class="skip">Passer</button><button type="button" class="send" disabled>Envoyer</button></div>
    </div>`;
  document.body.appendChild(quiz);
  const answers = { difficulte: null, fun: null };
  const sendButton = quiz.querySelector('.send');
  const wordInput = quiz.querySelector('input');
  quiz.querySelectorAll('.scale').forEach((row) => {
    row.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      answers[row.dataset.q] = Number(b.dataset.v);
      row.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      sendButton.disabled = !answers.difficulte || !answers.fun;
    });
  });
  let quizDone = null;
  function closeQuiz(answered) {
    quiz.classList.remove('show');
    const done = quizDone;
    quizDone = null;
    done?.(answered ? { ...answers, mot: wordInput.value.trim() || null } : null);
  }
  sendButton.addEventListener('click', () => closeQuiz(true));
  quiz.querySelector('.skip').addEventListener('click', () => closeQuiz(false));
  function askQuestions() {
    answers.difficulte = answers.fun = null;
    wordInput.value = '';
    sendButton.disabled = true;
    quiz.querySelectorAll('.scale button').forEach((x) => x.classList.remove('on'));
    quiz.classList.add('show');
    return new Promise((resolve) => (quizDone = resolve));
  }

  // Pendant les questions, le clavier sert aux questions (pas aux menus derrière).
  // Au clavier : 1-5 pour la difficulté, puis 1-5 pour le fun, Entrée pour envoyer.
  window.addEventListener(
    'keydown',
    (e) => {
      if (!quiz.classList.contains('show')) return;
      e.stopImmediatePropagation();
      if (e.target === wordInput) {
        if (e.code === 'Enter' && !sendButton.disabled) closeQuiz(true);
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= 5) {
        const q = !answers.difficulte ? 'difficulte' : 'fun';
        quiz.querySelector(`.scale[data-q="${q}"] button[data-v="${n}"]`).click();
        e.preventDefault();
      } else if (e.code === 'Enter' && !sendButton.disabled) {
        e.preventDefault();
        closeQuiz(true);
      }
    },
    true,
  );

  // ---------- Enregistrement ----------
  let log = null; // le match en cours
  let saved = true;
  let t = 0; // images de jeu depuis le début du match
  let t0 = 0; // heure réelle du début du match
  let ring = [];
  let lastRival = null; // { obj, rec } : coup de l'ordi en cours
  let lastMine = null; // { obj, rec } : coup du joueur en cours
  let pendingCounter = null; // esquive qui a donné un contre : l'a-t-il lancé ?
  let lastPhase = null;
  let wasExhausted = false;
  let wasGuard = false;
  let guardDown = false;
  let fighters = null;

  const now = () => Math.round(performance.now() - t0);

  function startMatch(info, player, rival, extra = {}) {
    if (log && !saved) save('remplacé');
    fighters = [player, rival];
    t = 0;
    t0 = performance.now();
    ring = [];
    lastRival = lastMine = pendingCounter = null;
    lastPhase = null;
    wasExhausted = wasGuard = guardDown = false;
    saved = false;
    matchNumber++;
    try {
      sessionStorage.setItem(`politobrawl.playtest.n.${session}`, String(matchNumber));
    } catch {
      // tant pis
    }
    log = {
      version: 1,
      session,
      protocole: protocol || null,
      testeur: tester || null,
      match: matchNumber,
      debutDepuisSession: sinceStart(), // ms entre l'ouverture du jeu et ce match
      menusAvant: menuTrail, // écrans ouverts depuis le match précédent
      premiers: {}, // première fois que le joueur utilise chaque action (image du match)
      date: new Date().toISOString(),
      mode: info.mode,
      niveau: info.level ?? null,
      joueur: info.p1,
      ordi: info.p2,
      arene: info.arena,
      appareil: {
        tactile: document.body.classList.contains('touch'),
        manettes: extra.gamepads ?? [],
        ecran: [innerWidth, innerHeight],
      },
      camera: extra.camera ?? null,
      graphismes: extra.quality ?? null,
      coupsRecus: [], // coups de l'ordi (corps à corps)
      ondesRecues: [], // ondes, pièges, boomerangs de l'ordi
      mesCoups: [], // coups du joueur
      appuisEsquive: [], // [image, ms] de chaque appui sur Esquive
      manches: [],
      endurance: { foisABoutDeSouffle: 0, imagesABoutDeSouffle: 0, imagesEnGarde: 0, gardes: 0 },
      releves: [], // toutes les 0,5 s : [image, distance, vie J, vie O, endurance J, endurance O, état J, état O]
      marqueurs: [],
      entrainement: null,
      questions: null,
      fin: null,
    };
    menuTrail = []; // (la suite ira avec le match suivant)
    setBadge();
  }

  function newRivalRecord(a, player, rival) {
    const { move, name } = a;
    return {
      t,
      ms: now(),
      coup: name,
      type: kindOf(move, name),
      esquive: move.evade ?? null, // direction qui donne le contre (null = à sauter / impossible)
      bras: a.arm ?? 0,
      style: a.style ?? null,
      impactDans: move.startup + 1, // images entre le départ et l'impact
      distance: round2(Math.hypot(player.pos.x - rival.pos.x, player.pos.z - rival.pos.z)),
      etatJoueur: player.state,
      enduranceJoueur: Math.round(player.stamina),
      aBoutDeSouffle: player.exhausted,
      signal: null, // image où « appuyer maintenant » commence à marcher (coups forts)
      appui: null, // premier appui sur Esquive après le départ du coup
      appuiAvant: null, // appui dans les 0,25 s AVANT le départ (déjà en train d'esquiver ?)
      esquiveLancee: null, // { sens, cote, dirigee, image }
      imagesSonne: 0, // images où le joueur ne pouvait pas réagir (sonné, au sol)
      enGarde: false,
      resultat: null,
      parfaite: false,
      contreGagne: false,
      contreLance: null,
      degats: 0,
      vieAvant: Math.round(player.health),
    };
  }

  function finishRival(entry, player) {
    const { rec } = entry;
    if (!rec.resultat) {
      const rival = fighters[1];
      if (entry.obj.hasHit) rec.resultat = 'touché';
      else if (rival.state === 'hitstun' || rival.state === 'knockdown' || rival.state === 'ko') rec.resultat = 'interrompu';
      else rec.resultat = 'raté';
    }
    rec.degats = Math.max(0, rec.vieAvant - Math.round(player.health));
    log.coupsRecus.push(rec);
  }

  function finishMine(entry) {
    if (!entry.rec.resultat) entry.rec.resultat = entry.obj.hasHit ? 'touché' : 'raté';
    log.mesCoups.push(entry.rec);
  }

  // Appelé à chaque pas de jeu (60 fois par seconde de jeu), même pendant les micro-pauses.
  function frame(player, rival, input, frozen, match) {
    if (!log) return;
    const phase = match.state.phase;
    // Manches
    if (phase !== lastPhase) {
      if (phase === 'fight') log.manches.push({ manche: match.state.round, debut: t });
      if ((phase === 'roundOver' || phase === 'matchOver') && lastPhase === 'fight') {
        const m = log.manches[log.manches.length - 1];
        if (m) {
          Object.assign(m, {
            fin: t,
            chrono: Math.ceil(match.state.timer ?? 0),
            vieJoueur: Math.round(player.health),
            vieOrdi: Math.round(rival.health),
            victoires: [...match.state.wins],
          });
        }
      }
      lastPhase = phase;
    }
    const fighting = phase === 'fight';
    if (fighting !== document.body.classList.contains('pt-fighting')) {
      document.body.classList.toggle('pt-fighting', fighting);
      setBadge(fighting ? `TEST${protocol ? ` ${protocol}` : ''}` : undefined); // discret pendant le combat
    }
    if (!fighting) return;
    t++;

    // Découverte des commandes (utile pour un nouveau joueur)
    const first = (key, cond) => {
      if (cond && log.premiers[key] == null) log.premiers[key] = t;
    };
    first('bouger', input.moveX || input.moveZ);
    first('poing', input.punchPressed);
    first('pied', input.kickPressed);
    first('garde', input.guardHeld);
    first('esquive', input.dodgePressed);
    first('saut', input.jumpPressed);
    first('special', input.specialPressed);
    first('super', input.superPressed);
    first('coupFort', player.state === 'attack' && player.attack.move.isHeavy);
    first('specialLance', player.state === 'attack' && player.attack.name === 'special');
    first('superLance', player.state === 'attack' && player.attack.name === 'super');

    if (input.dodgePressed) {
      log.appuisEsquive.push([t, now()]);
      const r = lastRival?.rec;
      if (r && !r.appui && !r.resultat) r.appui = { apres: t - r.t, ms: now() - r.ms, avantSignal: r.signal === null };
    }
    if (input.guardHeld && !guardDown) log.endurance.gardes++;
    guardDown = input.guardHeld;

    // --- Coup de l'ordi ---
    const ra = rival.state === 'attack' && !rival.attack.charging ? rival.attack : null;
    if (lastRival && lastRival.obj !== ra) {
      finishRival(lastRival, player);
      lastRival = null;
    }
    if (ra && !lastRival && !ra.move.counter) {
      const rec = newRivalRecord(ra, player, rival);
      // Appui juste avant le départ du coup (15 images = 0,25 s)
      const before = log.appuisEsquive.findLast?.(([pt]) => pt < t && t - pt <= 15);
      if (before) rec.appuiAvant = t - before[0];
      lastRival = { obj: ra, rec };
    }
    if (lastRival) {
      const rec = lastRival.rec;
      if (rec.type === 'fort' && rec.signal === null && player.state !== 'dodge') {
        const cue = dodgeCue(player, rival);
        if (cue?.open) rec.signal = t - rec.t;
      }
      if (player.state === 'dodge' && player.dodge && !rec.esquiveLancee && !rec.resultat) {
        rec.esquiveLancee = { sens: player.dodge.kind, cote: player.dodge.side, dirigee: player.dodge.directed, image: t - rec.t - player.stateFrame };
      }
      if (player.state === 'dodge' && rec.esquiveLancee && !rec.esquiveLancee.dirigee && player.dodge?.directed) {
        Object.assign(rec.esquiveLancee, { sens: player.dodge.kind, cote: player.dodge.side, dirigee: true });
      }
      rec.enGarde = player.state === 'block';
      if (!rec.resultat && ['hitstun', 'knockdown', 'ko'].includes(player.state)) rec.imagesSonne++;
    }

    // --- Coup du joueur ---
    const pa = player.state === 'attack' && !player.attack.charging ? player.attack : null;
    if (lastMine && lastMine.obj !== pa) {
      finishMine(lastMine);
      lastMine = null;
    }
    if (pa && !lastMine) {
      lastMine = {
        obj: pa,
        rec: {
          t,
          coup: pa.name,
          type: kindOf(pa.move, pa.name),
          combo: pa.comboStep,
          contre: pa.counter, // 1 = contre, 2 = après une esquive parfaite
          endurance: Math.round(player.stamina),
          aBoutDeSouffle: player.exhausted,
          resultat: null,
        },
      };
      if (pa.counter && log.premiers.contre == null) log.premiers.contre = t;
      if (pa.counter && pendingCounter) {
        pendingCounter.contreLance = t - pendingCounter.tEsquive;
        pendingCounter = null;
      }
    }
    if (pendingCounter && t - pendingCounter.tEsquive > COUNTER_WAIT) {
      pendingCounter.contreLance = false;
      pendingCounter = null;
    }

    // --- Endurance, garde ---
    if (player.exhausted) {
      log.endurance.imagesABoutDeSouffle++;
      if (!wasExhausted) log.endurance.foisABoutDeSouffle++;
    }
    wasExhausted = player.exhausted;
    if (player.state === 'block') log.endurance.imagesEnGarde++;
    wasGuard = player.state === 'block';

    // --- Relevés et mémoire courte (pour les moments marqués) ---
    const dist = round2(Math.hypot(player.pos.x - rival.pos.x, player.pos.z - rival.pos.z));
    if (t % SAMPLE_EVERY === 0) {
      log.releves.push([t, dist, Math.round(player.health), Math.round(rival.health), Math.round(player.stamina), Math.round(rival.stamina), player.state, rival.state]);
    }
    ring.push([
      t,
      dist,
      player.state,
      player.attack?.name ?? player.dodge?.kind ?? null,
      player.stateFrame,
      rival.state,
      rival.attack?.name ?? null,
      rival.stateFrame,
      (input.moveX || input.moveZ ? 1 : 0) | (input.dodgePressed ? 2 : 0) | (input.guardHeld ? 4 : 0) | (input.punchHeld ? 8 : 0) | (input.kickHeld ? 16 : 0) | (input.jumpHeld ? 32 : 0),
      frozen ? 1 : 0,
    ]);
    if (ring.length > RING) ring.shift();
  }

  // Résultat d'un échange de coups. e1 = coup du joueur, e2 = coup de l'ordi.
  function contact(e1, e2, player) {
    if (!log) return;
    if (e2 && lastRival) {
      const rec = lastRival.rec;
      rec.resultat = e2.type === 'dodge' ? 'esquivé' : { hit: 'touché', block: 'bloqué', parry: 'paré', guardbreak: 'garde cassée', armor: 'encaissé', ko: 'K.O.', counter: 'contré' }[e2.type] ?? e2.type;
      rec.parfaite = !!e2.perfect;
      if (e2.type === 'dodge' && log.premiers.esquiveReussie == null) log.premiers.esquiveReussie = t;
      if (e2.type === 'block' && log.premiers.blocage == null) log.premiers.blocage = t;
      if (e2.type === 'parry' && log.premiers.parade == null) log.premiers.parade = t;
      rec.contreGagne = !!e2.counter;
      if (e2.counter) pendingCounter = Object.assign(rec, { tEsquive: t });
      rec.vieApres = Math.round(player.health);
    }
    if (e1 && lastMine) {
      lastMine.rec.resultat = { hit: 'touché', block: 'bloqué', parry: 'paré', guardbreak: 'garde cassée', armor: 'encaissé', ko: 'K.O.', counter: 'contré', dodge: 'esquivé' }[e1.type] ?? e1.type;
    }
  }

  // Entraînement : on note chaque changement de vitesse du coach.
  function trainingLevel(level) {
    if (!log) return;
    log.entrainement ??= { paliers: [] };
    const p = log.entrainement.paliers;
    if (!p.length || p[p.length - 1][1] !== level) p.push([t, level]);
  }

  // Une onde (ou un piège) de l'ordi a touché ou a été esquivée.
  function projectileHit(event, fromRival) {
    if (!log || !fromRival) return;
    log.ondesRecues.push({ t, resultat: event.type, parfaite: !!event.perfect });
  }

  function mark() {
    if (!log || saved) return;
    log.marqueurs.push({ t, ms: now(), avant: ring.slice(-180) });
    showToast('Moment marqué');
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat && !quiz.classList.contains('show')) mark();
  });
  markButton.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    mark();
  });

  async function save(fin) {
    if (!log || saved) return;
    saved = true;
    if (lastRival) finishRival(lastRival, fighters[0]);
    if (lastMine) finishMine(lastMine);
    lastRival = lastMine = null;
    log.fin = fin;
    log.duree = { images: t, ms: now() };
    const data = log;
    log = null;
    document.body.classList.remove('pt-fighting');
    setBadge();
    const name = `match-${String(data.match).padStart(2, '0')}-${data.mode}${data.niveau ? `-${data.niveau}` : ''}`;
    try {
      const res = await fetch(`/__playtest/save?session=${encodeURIComponent(session)}&nom=${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(await res.text());
      showToast('Match enregistré ✓');
    } catch (err) {
      console.error('Mode test : enregistrement impossible', err);
      setBadge('TEST · ERREUR : match non enregistré');
    }
  }

  return {
    active: true,
    startMatch,
    frame,
    contact,
    projectileHit,
    trainingLevel,
    // Fin du match : les 3 questions, puis enregistrement.
    async matchOver(winner) {
      if (!log || saved) return;
      log.gagnant = winner === 0 ? 'joueur' : winner === 1 ? 'ordi' : 'nul';
      const frozenLog = log;
      const q = await askQuestions();
      if (log === frozenLog) {
        log.questions = q;
        save('fini');
      }
    },
    // Quitter (pause → quitter, ou fin de l'entraînement)
    quit() {
      if (!log || saved) return;
      save(log.mode === 'training' ? 'fini' : 'abandon');
    },
  };
}
