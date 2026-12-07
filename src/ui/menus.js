// Les menus du jeu : écran titre, choix de la difficulté, du combattant,
// de l'arène, « Comment jouer », pause et fin de match.
//
// Écran titre : le perso « du moment » sur le Plateau Télé (render/menuStage.js), une case
// « À la une » (UN sujet du moment : le classement de la semaine, sinon le tournoi ; plus tard
// un nouveau mode…), le gros bouton « Jouer » (choix du mode), « À deux », « En ligne », et le
// bandeau « en direct » (l'actualité de tout le jeu). Au 1er lancement de la semaine, les
// résultats de la semaine passée sont dévoilés en grand (« Les résultats sont tombés ! »).
//
// Parcours « Contre l'ordi » : titre -> jouer -> difficulté -> combattant -> arène -> combat
// Parcours « Entraînement » : titre -> jouer -> combattant -> arène -> combat
//
// Au clavier : flèches / ZQSD pour choisir, Entrée ou Espace pour valider,
// Échap pour revenir en arrière (ou mettre en pause pendant un combat).

import { CHARACTERS, getCharacter, randomCharacter } from '../fighters/characters.js';
import { ARENAS, randomArena } from '../render/arenas.js';
import {
  createTournament,
  currentOpponent,
  recordResult,
  retry,
  loadTrophies,
  ROUND_NAMES,
  ROUND_LEVELS,
} from '../game/tournament.js';
import { lireClassement, mesVoix, classementOuvert, oublierClassement } from '../net/classement.js';

const PREV_KEYS = new Set(['ArrowUp', 'ArrowLeft', 'KeyW', 'KeyA']);
const NEXT_KEYS = new Set(['ArrowDown', 'ArrowRight', 'KeyS', 'KeyD']);

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

export function createMenus({
  onStart,
  onPause,
  onResume,
  onQuit,
  onPreviewArena,
  onPreviewCharacter,
  canPause,
  sound,
  gamepadNames,
  portraits = {},
  propsSetting,
  onlineHost,
  onlineJoin,
  onlinePick,
  onlineRematch,
  onlineReselect,
  settings,
  stage, // le plateau de l'écran titre (render/menuStage.js)
  onStage = () => {}, // appelé avec true / false quand le plateau doit s'afficher ou non
  weeklyReveal = true, // dévoiler les résultats au 1er lancement de la semaine
}) {
  const screens = {};
  document.querySelectorAll('.screen').forEach((el) => {
    screens[el.id.replace('screen-', '')] = el;
  });

  let current = null; // écran affiché (null = aucun, on joue)
  let history = []; // pour le bouton « Retour »
  let inMatch = false;
  const choice = { mode: 'cpu', level: 'medium', p1: 'random', p2: 'random', arena: 'random' };
  let selecting = 'p1'; // en mode 2 joueurs : quel joueur choisit son combattant
  let lastMatch = null; // réglages du dernier match lancé (pour la revanche)
  let tour = null; // tournoi en cours
  const portraitImages = { ...portraits }; // portraits des persos (ils arrivent un par un)
  let rankingTab = 'week'; // classement : 'week' (cette semaine), 'total', ou 'reveal' (dévoilement du lundi)
  let homeData; // dernier classement lu (undefined = pas encore lu, null = injoignable)

  // --- Affichage des écrans ---
  function show(name, { remember = true } = {}) {
    if (current && remember) history.push(current);
    Object.values(screens).forEach((el) => el.classList.remove('show'));
    current = name;
    document.body.classList.toggle('menu-open', name !== null);
    document.body.classList.toggle('in-menu', !inMatch || name === 'bracket'); // (cache les barres de vie)
    // Le plateau 3D (le perso du moment) derrière les écrans du menu, sauf le choix du perso
    // et de l'arène (qui montrent leur aperçu) et pendant un match.
    onStage(!!name && !inMatch && name !== 'select' && name !== 'arena');
    if (name) {
      screens[name].classList.add('show');
      const first = screens[name].querySelector('[data-autofocus]:not([disabled])') ||
        screens[name].querySelector('button.selected:not([disabled])') ||
        screens[name].querySelector('button:not([disabled])');
      first?.focus({ preventScroll: true });
      if (name === 'select') {
        showCharacterInfo(first?.dataset.id ?? CHARACTERS[0].id);
        document.getElementById('select-title').textContent =
          choice.mode !== 'versus' ? 'Choisis ton combattant' : selecting === 'p1' ? 'Joueur 1 : choisis ton combattant' : 'Joueur 2 : choisis ton combattant';
        document.getElementById('select-title').className = choice.mode === 'versus' ? `for-${selecting}` : '';
      }
      if (name === 'versus') refreshPads();
      if (name === 'bracket') renderBracket();
      if (name === 'title') renderHome();
      if (name === 'ranking') renderRanking();
    }
  }

  function back() {
    if (current === 'pause') return resume();
    if (current === 'ranking') rankingTab = 'week';
    // En ligne : revenir en arrière = quitter le salon
    if (current === 'online' || (choice.mode === 'online' && current === 'select')) return goHome();
    if (history.length === 0) return;
    // Retour depuis le choix du joueur 2 : on revient au choix du joueur 1.
    if (current === 'select' && choice.mode === 'versus' && selecting === 'p2') selecting = 'p1';
    sound.play('uiBack');
    show(history.pop(), { remember: false });
  }

  // Bouton « Son : activé / coupé »
  function refreshSoundLabels() {
    document.querySelectorAll('.sound-toggle').forEach((b) => {
      b.textContent = sound.enabled ? 'Son : activé' : 'Son : coupé';
    });
  }
  refreshSoundLabels();

  // Bouton « Objets & dangers : oui / non »
  function refreshPropsLabel() {
    document.querySelectorAll('.props-toggle').forEach((b) => {
      b.textContent = `Objets & dangers : ${propsSetting.enabled ? 'oui' : 'non'}`;
    });
  }
  refreshPropsLabel();

  // Options : volume et qualité graphique
  const volumeInput = document.getElementById('opt-volume');
  const volumeValue = document.getElementById('opt-volume-value');
  function refreshOptions() {
    volumeInput.value = Math.round(settings.volume * 100);
    volumeValue.textContent = `${volumeInput.value} %`;
    const q = settings.quality === 'auto' ? `auto (${settings.effectiveQuality})` : settings.quality;
    document.querySelectorAll('.quality-toggle').forEach((b) => (b.textContent = `Graphismes : ${q}`));
    document.querySelectorAll('.camera-toggle').forEach((b) => (b.textContent = `Caméra : ${settings.cameraLabel}`));
  }
  volumeInput.addEventListener('input', () => {
    settings.setVolume(Number(volumeInput.value) / 100);
    volumeValue.textContent = `${volumeInput.value} %`;
  });
  refreshOptions();

  function goHome() {
    inMatch = false;
    history = [];
    onQuit();
    show('title', { remember: false });
  }

  function startMatch(settings) {
    lastMatch = settings;
    inMatch = true;
    history = [];
    show(null, { remember: false });
    onStart(settings);
  }

  // Transforme les choix (« au hasard » compris) en réglages précis.
  function resolveChoice() {
    const p1 = choice.p1 === 'random' ? randomCharacter().id : choice.p1;
    let p2;
    if (choice.mode === 'versus') p2 = choice.p2 === 'random' ? randomCharacter().id : choice.p2;
    else p2 = randomCharacter([p1]).id;
    const arena = choice.arena === 'random' ? randomArena().id : choice.arena;
    return { mode: choice.mode, level: choice.level, p1, p2, arena };
  }

  function resume() {
    show(null, { remember: false });
    history = [];
    onResume();
  }

  // Remplace la pastille de couleur d'une carte par une image
  function setCardImage(card, image) {
    const swatch = card.querySelector('.swatch');
    swatch.style.backgroundImage = `url("${image}")`;
    swatch.style.backgroundSize = 'cover';
    swatch.style.backgroundPosition = 'center';
    swatch.classList.add('portrait');
  }

  // --- Cartes générées : combattants et arènes ---
  function makeCard(container, { id, title, subtitle, color, image, onPick, onFocus }) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'card';
    b.dataset.id = id;
    b.innerHTML = `<span class="swatch"></span><b></b><small></small>`;
    const swatch = b.querySelector('.swatch');
    swatch.style.background = color;
    if (image) setCardImage(b, image);
    b.querySelector('b').textContent = title;
    b.querySelector('small').textContent = subtitle;
    b.addEventListener('click', () => {
      container.querySelectorAll('.card').forEach((c) => c.classList.remove('selected'));
      b.classList.add('selected');
      onPick(id);
    });
    if (onFocus) {
      b.addEventListener('focus', () => onFocus(id));
      b.addEventListener('pointerenter', () => onFocus(id));
    }
    container.appendChild(b);
  }

  // Fiche détaillée du perso survolé : stats, spécial, super, passif.
  const charInfo = document.getElementById('character-info');
  function showCharacterInfo(id) {
    if (id === 'random') {
      charInfo.innerHTML = '';
      return;
    }
    const c = getCharacter(id);
    const stat = (label, v) => `<div class="stat"><span>${label}</span><i style="--v:${Math.round(Math.min(1, v / 1.25) * 100)}%"></i></div>`;
    charInfo.innerHTML = `
      <div class="who">
        <b></b><em></em><q></q>
        ${stat('Vitesse', c.stats.speed)}
        ${stat('Puissance', c.stats.power)}
        ${stat('Solidité', 2 - c.stats.defense)}
      </div>
      <div class="moves">
        <div><span class="tag">Spécial</span> <b class="sp-name"></b> — <span class="sp-desc"></span></div>
        <div><span class="tag">Super</span> <b class="su-name"></b> — <span class="su-desc"></span></div>
        <div><span class="tag">Passif</span> <b class="pa-name"></b> — <span class="pa-desc"></span></div>
        <div><span class="tag">Défense</span> <b class="de-name"></b> — <span class="de-desc"></span></div>
      </div>`;
    // Textes insérés avec textContent (jamais de HTML venant des données)
    charInfo.querySelector('.who b').textContent = c.fullName;
    charInfo.querySelector('.who em').textContent = c.title;
    charInfo.querySelector('.who q').textContent = c.tagline;
    charInfo.querySelector('.sp-name').textContent = c.special.name;
    charInfo.querySelector('.sp-desc').textContent = c.special.desc;
    charInfo.querySelector('.su-name').textContent = c.super.name;
    charInfo.querySelector('.su-desc').textContent = c.super.desc;
    charInfo.querySelector('.pa-name').textContent = c.passive.name;
    charInfo.querySelector('.pa-desc').textContent = c.passive.desc;
    charInfo.querySelector('.de-name').textContent = c.defense.name;
    charInfo.querySelector('.de-desc').textContent = c.defense.desc;
  }

  const charCards = document.getElementById('character-cards');
  for (const c of CHARACTERS) {
    makeCard(charCards, {
      id: c.id,
      title: c.name,
      subtitle: c.title,
      color: hex(c.color),
      image: portraits[c.id],
      onPick: pickCharacter,
      onFocus: (id) => {
        showCharacterInfo(id);
        onPreviewCharacter(id);
      },
    });
  }
  const randomColors = CHARACTERS.map((c) => hex(c.color));
  makeCard(charCards, {
    id: 'random',
    title: 'Au hasard',
    subtitle: 'Surprise !',
    color: `conic-gradient(${[...randomColors, randomColors[0]].join(', ')})`,
    onPick: pickCharacter,
    onFocus: showCharacterInfo,
  });

  const arenaCards = document.getElementById('arena-cards');
  for (const a of ARENAS) {
    makeCard(arenaCards, { id: a.id, title: a.name, subtitle: a.desc, color: a.swatch, onPick: pickArena, onFocus: onPreviewArena });
  }
  makeCard(arenaCards, { id: 'random', title: 'Au hasard', subtitle: 'Surprise !', color: `conic-gradient(${[...ARENAS, ARENAS[0]].map((a) => a.swatch).join(', ')})`, onPick: pickArena });

  function pickCharacter(id) {
    if (choice.mode === 'online') {
      const myId = id === 'random' ? randomCharacter().id : id;
      // (d'abord le message d'attente : si l'adversaire a déjà choisi, le combat le remplace aussitôt)
      onlineScreen('status', 'En attente du choix de ton adversaire…');
      onlinePick(myId);
      return;
    }
    if (choice.mode === 'tournament') {
      const playerId = id === 'random' ? randomCharacter().id : id;
      tour = createTournament(playerId, CHARACTERS.map((c) => c.id));
      history = [];
      show('bracket', { remember: false });
      return;
    }
    if (choice.mode === 'versus' && selecting === 'p1') {
      choice.p1 = id;
      selecting = 'p2';
      show('select'); // au tour du joueur 2
      return;
    }
    if (choice.mode === 'versus') choice.p2 = id;
    else choice.p1 = id;
    show('arena');
  }

  // --- Tournoi : affichage du tableau ---
  function renderBracket() {
    const name = (id) => getCharacter(id).name;
    const title = document.getElementById('bracket-title');
    const msg = document.getElementById('bracket-msg');
    const fight = document.getElementById('bracket-fight');
    const quit = document.getElementById('bracket-quit');
    const me = tour.playerId;

    if (tour.status === 'champion') {
      title.textContent = 'Champion !';
      msg.textContent = `${name(me)} remporte le tournoi ! Tournois gagnés : ${loadTrophies().length}`;
      fight.style.display = 'none';
      quit.textContent = 'Menu principal';
    } else if (tour.status === 'lost') {
      title.textContent = 'Éliminé…';
      msg.textContent = `${ROUND_NAMES[tour.round]} perdue contre ${name(currentOpponent(tour))}. On retente ?`;
      fight.style.display = '';
      fight.textContent = 'Réessayer';
      quit.textContent = 'Abandonner';
    } else {
      const levelName = { easy: 'Stagiaire', medium: 'Député', hard: 'Président' }[ROUND_LEVELS[tour.round]];
      title.textContent = 'Tournoi';
      msg.textContent = `${ROUND_NAMES[tour.round]} : ${name(me)} contre ${name(currentOpponent(tour))} (niveau ${levelName})`;
      fight.style.display = '';
      fight.textContent = 'Combattre !';
      quit.textContent = 'Abandonner';
    }

    // Colonnes : quarts, demies, finale, champion
    const bracket = document.getElementById('bracket');
    bracket.innerHTML = '';
    ['Quarts', 'Demies', 'Finale', 'Champion'].forEach((label, r) => {
      const col = document.createElement('div');
      col.className = 'bracket-col';
      const h = document.createElement('h3');
      h.textContent = label;
      col.appendChild(h);
      tour.rounds[r].forEach((id, i) => {
        const cell = document.createElement('div');
        cell.className = 'bracket-cell';
        if (i % 2 === 0 && r < 3) cell.classList.add('pair-top');
        if (id) {
          const next = tour.rounds[r + 1];
          const out = next && next[Math.floor(i / 2)] && next[Math.floor(i / 2)] !== id;
          if (out) cell.classList.add('out');
          if (id === me) cell.classList.add('me');
          if (portraits[id]) {
            const img = document.createElement('img');
            img.src = portraits[id];
            img.alt = '';
            cell.appendChild(img);
          }
          const span = document.createElement('span');
          span.textContent = name(id);
          cell.appendChild(span);
        } else {
          cell.classList.add('empty');
          cell.textContent = '?';
        }
        col.appendChild(cell);
      });
      bracket.appendChild(col);
    });
  }

  function startTournamentMatch() {
    if (tour.status === 'lost') retry(tour);
    startMatch({
      mode: 'tournament',
      level: ROUND_LEVELS[tour.round],
      p1: tour.playerId,
      p2: currentOpponent(tour),
      arena: randomArena().id,
      roundName: ROUND_NAMES[tour.round],
    });
  }

  // --- Classement mondial ---
  const rankText = (n) => (n === 1 ? '1ᵉʳ' : `${n}ᵉ`);
  const votesText = (n) => `${n.toLocaleString('fr-FR')} voix`;
  const ofName = (name) => (/^[AEIOUÉH]/.test(name) ? `d’${name}` : `de ${name}`); // « d’Attal », « de Le Pen »
  const dayText = (key) => new Date(`${key}T00:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const nameOf = (id) => getCharacter(id).name;
  // Données venues d'internet : on ne garde que des persos connus et des nombres.
  const cleanRows = (rows) =>
    (Array.isArray(rows) ? rows : [])
      .filter((r) => CHARACTERS.some((c) => c.id === r?.perso))
      .map((r) => ({ perso: r.perso, voix: Number(r.voix) || 0, victoires: Number(r.victoires) || 0, defaites: Number(r.defaites) || 0 }));
  const winRate = (r) => (r.victoires + r.defaites ? Math.round((100 * r.victoires) / (r.victoires + r.defaites)) : null);

  // Dev seulement : ?demo=classement | lundi | vide = fausses voix (pour voir l'écran titre complet),
  // ?demo=ferme = comme le jeu publié tant que le serveur du classement n'est pas en ligne.
  const demoParam = import.meta.env.DEV ? new URLSearchParams(location.search).get('demo') : null;
  const demoData = demoParam && demoParam !== 'ferme' ? import('../dev/fakeClassement.js').then((m) => m.fakeClassement(demoParam)) : null;
  const readRanking = (options) => demoData ?? lireClassement(options);
  const showRanking = demoParam === 'ferme' ? false : classementOuvert || !!demoParam;

  // L'élu de la semaine passée (le perso « à l'honneur » sur le plateau toute la semaine)
  function lastElected(data) {
    const e = data?.elus?.[0];
    return e && data.semaineDerniere && e.semaine === data.semaineDerniere.debut && CHARACTERS.some((c) => c.id === e.perso) ? e : null;
  }

  // Une tête de perso (photo 3D, ou pastille de couleur en attendant la photo)
  const headHtml = (id) =>
    `<span class="headimg" data-head="${id}" style="--c:${hex(getCharacter(id).color)}">${
      portraitImages[id] ? `<img src="${portraitImages[id]}" alt="" />` : '<span class="dot"></span>'
    }</span>`;

  // --- Écran titre ---
  async function renderHome() {
    renderUne();
    renderTicker();
    refreshStar();
    if (!showRanking) return;
    homeData = await readRanking();
    if (current === 'title') {
      renderUne();
      renderTicker();
    }
    refreshStar();
  }

  // Le perso sur le plateau : l'élu de la semaine passée (qui fête sa victoire), sinon les 8
  // à tour de rôle (personne n'est mis en avant).
  function refreshStar() {
    const e = showRanking ? lastElected(homeData) : null;
    const box = document.getElementById('home-star');
    box.hidden = !e;
    if (e) {
      stage?.setStar({ id: e.perso, celebrate: true });
      document.getElementById('home-star-sash').textContent = 'L’élu de la semaine';
      document.getElementById('home-star-name').textContent = nameOf(e.perso);
      document.getElementById('home-star-sub').textContent = `élu avec ${votesText(Number(e.voix) || 0)}`;
    } else stage?.setStar({ rotate: true });
  }

  // La case « À la une »
  function renderUne() {
    const une = document.getElementById('une');
    if (showRanking && homeData === undefined) {
      une.innerHTML = '<span class="tag">À la une</span><div class="une-head"><h3>Dépouillement en cours…</h3></div>';
    } else if (showRanking && homeData) une.innerHTML = uneRanking(homeData);
    else une.innerHTML = uneTournament();
    tickClocks();
  }

  function uneRanking(data) {
    const rows = cleanRows(data.cetteSemaine);
    const nobody = !rows.length || rows[0].voix === 0;
    const podium = [1, 0, 2]
      .filter((i) => rows[i])
      .map((i) => {
        const r = rows[i];
        return `<div class="step s${i + 1}">
          ${nobody ? '<span class="headimg mystery">?</span>' : headHtml(r.perso)}
          <div class="block"><b>${nobody ? '–' : i + 1}</b><small>${nobody ? '' : votesText(r.voix)}</small></div>
          <span class="pname">${nobody ? '' : nameOf(r.perso)}</span></div>`;
      })
      .join('');
    let hook = 'Personne n’a encore voté : la 1ʳᵉ victoire contre le Député ou le Président met ton perso en tête.';
    if (!nobody) {
      // le duel le plus serré parmi les 4 premiers
      let best = 1;
      for (let i = 2; i < Math.min(4, rows.length); i++) if (rows[i - 1].voix - rows[i].voix < rows[best - 1].voix - rows[best].voix) best = i;
      const [a, b] = [rows[best - 1], rows[best]];
      if (b) {
        const gap = a.voix - b.voix;
        hook = gap === 0
          ? `Égalité parfaite : ${nameOf(a.perso)} et ${nameOf(b.perso)} ont ${votesText(a.voix)} chacun.`
          : `Duel serré : ${nameOf(a.perso)} n’a que ${votesText(gap)} d’avance sur ${nameOf(b.perso)}.`;
      }
    }
    return `
      <span class="tag">À la une</span>
      <div class="une-head"><h3>${nobody ? 'Les bureaux de vote sont ouverts' : 'En tête cette semaine'}</h3>
        <div class="clock mini"><small>Fin du scrutin</small><b class="countdown">–</b></div></div>
      <div class="une-body">
        <div class="podium">${podium}</div>
        <div class="une-side"><p>${hook}</p>
          <button type="button" data-action="ranking" class="see">Voir le classement</button></div>
      </div>`;
  }

  // Sans classement (pas encore en ligne, ou pas de connexion) : le tournoi est à la une.
  function uneTournament() {
    const won = new Set(loadTrophies());
    const n = CHARACTERS.filter((c) => won.has(c.id)).length;
    const text = n
      ? `${n} perso${n > 1 ? 's' : ''} sur 8 déjà champion${n > 1 ? 's' : ''}. Remporte le tournoi avec chacun !`
      : '8 persos, 3 combats contre un ordi de plus en plus fort : remporte ton premier trophée !';
    return `
      <span class="tag">À la une</span>
      <div class="une-head"><h3>Le grand tournoi</h3></div>
      <div class="une-body">
        <div class="trophies">${CHARACTERS.map((c) => `<span class="trophy${won.has(c.id) ? ' won' : ''}" title="${c.name}">${headHtml(c.id)}</span>`).join('')}</div>
        <div class="une-side"><p>${text}</p>
          <button type="button" data-action="tournament" class="see">Lancer un tournoi</button></div>
      </div>`;
  }

  // Le bandeau « en direct » : l'actualité de tout le jeu (jamais de parti pris)
  const TIPS = [
    'Astuce : esquiver au bon moment marche toujours, même à bout de souffle',
    'Astuce : garde levée au dernier moment = parade parfaite',
    'Astuce : garde poing ou pied appuyé pour un coup fort',
    'Astuce : 3 coups qui touchent = un combo, et le 3ᵉ met au sol',
    'Astuce : à l’Élysée, lève ta garde face aux photographes',
    'Astuce : au Salon de l’Agriculture, gare au taureau échappé',
    'Astuce : dans le métro, ne reste pas au bord du quai quand la rame arrive',
  ];
  function renderTicker() {
    const out = [];
    const data = showRanking ? homeData : null;
    if (data) {
      const rows = cleanRows(data.cetteSemaine);
      if (rows[0]?.voix > 0) out.push(`${nameOf(rows[0].perso)} en tête cette semaine avec ${votesText(rows[0].voix)}`);
      else out.push('Les bureaux de vote sont ouverts : chaque victoire contre le Député ou le Président compte');
      const e = lastElected(data);
      if (e) out.push(`L’élu de la semaine : ${nameOf(e.perso)}, avec ${votesText(Number(e.voix) || 0)}`);
      const best = rows.filter((r) => r.victoires + r.defaites >= 10).sort((a, b) => winRate(b) - winRate(a))[0];
      if (best) out.push(`Meilleur taux de victoires cette semaine : ${nameOf(best.perso)} (${winRate(best)} %)`);
      const given = Object.values(mesVoix()).reduce((n, v) => n + (Number(v) || 0), 0);
      if (given) out.push(`Tu as apporté ${votesText(given)} depuis le début`);
      out.push('Une victoire contre le Député rapporte 1 voix, contre le Président 2, en ligne 3');
    }
    const trophies = new Set(loadTrophies()).size;
    out.push(trophies ? `Tournoi : ${trophies} perso${trophies > 1 ? 's' : ''} champion${trophies > 1 ? 's' : ''} sur 8` : 'Tournoi : 8 persos, 3 combats, un trophée à gagner');
    const tips = [...TIPS].sort(() => Math.random() - 0.5).slice(0, 4);
    // une astuce entre deux nouvelles
    const items = [];
    out.forEach((t, i) => items.push(t, ...(tips[i] ? [tips[i]] : [])));
    items.push(...tips.slice(out.length));
    const run = items.map((t) => `<span class="item">${t}</span><span class="sep">★</span>`).join('');
    // deux fois la même suite, pour que la boucle ne se voie pas
    const track = document.getElementById('ticker');
    track.innerHTML = `<div class="run">${run}</div><div class="run">${run}</div>`;
    track.style.animationDuration = `${Math.max(30, items.length * 7)}s`;
  }

  // Les comptes à rebours « Fin du scrutin » (lundi 0 h, heure de Paris)
  function tickClocks() {
    const end = homeData?.semaine?.fin;
    const s = end ? Math.max(0, Math.floor((end - Date.now()) / 1000)) : null;
    let text = '–';
    if (s !== null) {
      const d = Math.floor(s / 86400);
      const h = Math.floor((s % 86400) / 3600);
      const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
      text = d ? `${d} j ${h} h ${m}` : `${h} h ${m} min ${String(s % 60).padStart(2, '0')}`;
    }
    document.querySelectorAll('.countdown').forEach((el) => (el.textContent = text));
    document.querySelectorAll('.clock').forEach((el) => {
      el.hidden = s === null;
      el.classList.toggle('hurry', s !== null && s < 86400);
    });
  }
  if (showRanking) setInterval(() => current && tickClocks(), 1000);
  document.getElementById('home-not-poll').hidden = !showRanking;
  document.getElementById('mode-cpu-sub').textContent = showRanking
    ? 'Une victoire = des voix pour ton perso au classement'
    : 'Stagiaire, Député ou Président';

  // --- Classement : le grand tableau ---
  // Les barres montent, le 1er arrive en dernier (comme à 20 h à la télé).
  let crownTimer = null;
  function renderChart(rows, { onCrown } = {}) {
    const chart = document.getElementById('ranking-chart');
    const nobody = !rows.length || rows[0].voix === 0;
    const top = Math.max(1, rows[0]?.voix ?? 0);
    chart.classList.remove('revealed', 'crowned');
    chart.innerHTML = rows
      .map((r, i) => {
        const rank = rows.findIndex((o) => o.voix === r.voix) + 1; // (ex aequo : même place)
        const rate = winRate(r);
        return `<div class="col${i === 0 && !nobody ? ' first' : ''}" style="--c:${hex(getCharacter(r.perso).color)};--h:${nobody ? 0.08 : Math.max(0.06, r.voix / top)};--d:${(rows.length - 1 - i) * 0.12}s">
          <div class="bar"><div class="head">${headHtml(r.perso)}</div><b class="n">0</b></div>
          <span class="rank">${nobody ? '–' : rank}</span>
          <span class="name">${nameOf(r.perso)}</span>
          <small class="pct">${rate === null ? '' : `${rate} %`}</small></div>`;
      })
      .join('');
    void chart.offsetHeight; // (les barres repartent de zéro)
    chart.classList.add('revealed');
    chart.querySelectorAll('.n').forEach((el, i) => countUp(el, rows[i].voix, (rows.length - 1 - i) * 120 + 200));
    clearTimeout(crownTimer);
    crownTimer = setTimeout(() => {
      if (nobody || current !== 'ranking') return;
      chart.classList.add('crowned');
      onCrown?.();
    }, (rows.length - 1) * 120 + 900);
  }
  function countUp(el, to, delay) {
    const t0 = performance.now() + delay;
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - t0) / 900));
      el.textContent = Math.round(to * (1 - (1 - k) ** 3)).toLocaleString('fr-FR');
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  async function renderRanking({ fresh = false } = {}) {
    const screen = screens.ranking;
    const reveal = rankingTab === 'reveal';
    screen.dataset.tab = rankingTab;
    screen.querySelector('.tab-week').classList.toggle('selected', rankingTab === 'week');
    screen.querySelector('.tab-total').classList.toggle('selected', rankingTab === 'total');
    document.getElementById('ranking-title').textContent = reveal ? 'Les résultats sont tombés !' : 'Classement des voix';
    const close = document.getElementById('ranking-close');
    close.textContent = reveal ? 'Continuer' : 'Retour';
    if (reveal) close.focus({ preventScroll: true });
    const sub = document.getElementById('ranking-sub');
    const list = document.getElementById('ranking-list');
    const elected = document.getElementById('ranking-elected');
    const mine = document.getElementById('ranking-mine');
    if (!homeData) sub.textContent = 'Dépouillement en cours…';
    const data = reveal ? homeData : await readRanking({ frais: fresh });
    if (current !== 'ranking') return;
    if (!data) {
      sub.textContent = 'Impossible de joindre le classement (pas de connexion ?).';
      list.innerHTML = '';
      document.getElementById('ranking-chart').innerHTML = '';
      elected.hidden = true;
      return;
    }
    homeData = data;
    tickClocks();

    const e = lastElected(data);
    if (reveal) {
      const rows = cleanRows(data.semaineDerniere?.lignes);
      sub.textContent = rows[0]
        ? `Semaine du ${dayText(data.semaineDerniere.debut)} : ${nameOf(rows[0].perso)} l’emporte avec ${votesText(rows[0].voix)} !`
        : '';
      // le nouvel élu monte sur le plateau, et la foule l'acclame quand sa barre arrive
      refreshStar();
      renderChart(rows, { onCrown: () => stage?.burst() });
    } else if (rankingTab === 'week') {
      sub.textContent = `Semaine du ${dayText(data.semaine.debut)}`;
      renderChart(cleanRows(data.cetteSemaine));
    } else {
      const rows = cleanRows(data.total);
      sub.textContent = `Depuis le début · ${votesText(rows.reduce((n, r) => n + r.voix, 0))} au total`;
      // Les 8 persos, du premier au dernier
      const max = Math.max(1, ...rows.map((r) => r.voix));
      list.innerHTML = '';
      rows.forEach((r, i) => {
        const rank = rows.findIndex((o) => o.voix === r.voix) + 1;
        const li = document.createElement('li');
        if (i === 0 && r.voix > 0) li.classList.add('first');
        li.innerHTML = '<span class="rank"></span><span class="face"></span><b></b><span class="bar"><i></i></span><span class="votes"></span><small></small>';
        li.querySelector('.rank').textContent = rankText(rank);
        const face = li.querySelector('.face');
        if (portraitImages[r.perso]) face.style.backgroundImage = `url("${portraitImages[r.perso]}")`;
        else face.style.background = hex(getCharacter(r.perso).color);
        li.querySelector('b').textContent = nameOf(r.perso);
        li.querySelector('.bar i').style.setProperty('--v', `${(r.voix / max) * 100}%`);
        li.querySelector('.votes').textContent = votesText(r.voix);
        const rate = winRate(r);
        li.querySelector('small').textContent = rate === null ? '—' : `${rate} %`;
        li.querySelector('small').title = 'part des matchs gagnés';
        list.appendChild(li);
      });
    }

    // Élu(s) des semaines passées
    const elus = (Array.isArray(data.elus) ? data.elus : []).filter((x) => CHARACTERS.some((c) => c.id === x.perso));
    if (rankingTab === 'week') elected.textContent = e ? `L’élu de la semaine : ${nameOf(e.perso)} (${votesText(Number(e.voix) || 0)})` : '';
    else if (rankingTab === 'total') elected.textContent = elus.length ? `Élus des semaines passées : ${elus.slice(0, 6).map((x) => `${nameOf(x.perso)} (${dayText(x.semaine)})`).join(' · ')}` : '';
    else elected.textContent = '';
    elected.hidden = !elected.textContent;

    // Ce que ce joueur a apporté
    const given = Object.entries(mesVoix()).filter(([id, n]) => n > 0 && CHARACTERS.some((c) => c.id === id)).sort((a, b) => b[1] - a[1]);
    const total = given.reduce((n, [, v]) => n + v, 0);
    mine.textContent = total ? `Tu as apporté ${votesText(total)} : ${given.map(([id, n]) => `${nameOf(id)} ${n}`).join(', ')}.` : '';
    mine.hidden = !total || reveal;
  }

  // Au 1er lancement de la semaine : les résultats de la semaine passée, en grand.
  // (Le tout premier lancement va directement à l'écran titre.)
  const SEEN_KEY = 'politobrawl.resultatsVus';
  async function maybeReveal() {
    if (!weeklyReveal || !showRanking) return;
    const data = await readRanking();
    const key = data?.semaineDerniere?.debut;
    if (!key || current !== 'title') return;
    let seen = null;
    try {
      seen = localStorage.getItem(SEEN_KEY);
      localStorage.setItem(SEEN_KEY, key);
    } catch {
      return; // (sans mémoire, on ne saurait pas s'il les a déjà vus)
    }
    const force = demoParam === 'lundi';
    if (!force && (seen === null || seen === key)) return;
    if (!(cleanRows(data.semaineDerniere.lignes)[0]?.voix > 0)) return;
    homeData = data;
    rankingTab = 'reveal';
    show('ranking');
  }

  // Liste des manettes branchées (écran 2 joueurs)
  function refreshPads() {
    const names = gamepadNames();
    document.getElementById('pad-list').textContent = names.length
      ? names.map((n, i) => `Manette ${i + 1} : ${n}`).join(' · ')
      : 'Aucune manette détectée (appuie sur un bouton de la manette).';
  }
  window.addEventListener('gamepadconnected', () => current === 'versus' && refreshPads());
  window.addEventListener('gamepaddisconnected', () => current === 'versus' && refreshPads());

  function pickArena(id) {
    choice.arena = id;
    startMatch(resolveChoice());
  }

  // --- En ligne ---
  const onlineEl = document.getElementById('screen-online');
  const codeInput = document.getElementById('online-code');
  let inviteLink = '';

  // Affiche l'écran « en ligne » dans un de ses 3 états : choose, waiting, status
  function onlineScreen(part, message = '') {
    onlineEl.dataset.part = part;
    document.getElementById('online-status').textContent = message;
    history = [];
    show('online', { remember: false });
    if (part === 'choose') codeInput.value = '';
  }

  function joinFromInput() {
    onlineJoin(codeInput.value);
  }

  // Le navigateur sait-il « partager » (menu de partage du téléphone) ?
  document.getElementById('online-share').hidden = !navigator.share;

  // --- Boutons des écrans ---
  const actions = {
    online: () => {
      choice.mode = 'online';
      onlineScreen('choose');
      codeInput.focus({ preventScroll: true });
    },
    'online-host': () => onlineHost(),
    'online-join': joinFromInput,
    'online-leave': goHome,
    'online-copy': async () => {
      const b = document.getElementById('online-copy');
      try {
        await navigator.clipboard.writeText(inviteLink);
        b.textContent = 'Lien copié !';
      } catch {
        // Méthode de secours (adresses locales non sécurisées, vieux navigateurs)
        const temp = document.createElement('textarea');
        temp.value = inviteLink;
        document.body.appendChild(temp);
        temp.select();
        const ok = document.execCommand('copy');
        temp.remove();
        b.textContent = ok ? 'Lien copié !' : 'Copie impossible';
      }
      setTimeout(() => (b.textContent = 'Copier le lien'), 1800);
    },
    'online-share': () => {
      navigator.share?.({ title: 'Politobrawl', text: 'Viens te battre contre moi sur Politobrawl !', url: inviteLink }).catch(() => {});
    },
    'vs-cpu': () => {
      choice.mode = 'cpu';
      show('level');
    },
    training: () => {
      choice.mode = 'training';
      selecting = 'p1';
      show('select');
    },
    tournament: () => {
      choice.mode = 'tournament';
      selecting = 'p1';
      show('select');
    },
    'tournament-fight': () => startTournamentMatch(),
    'tournament-quit': goHome,
    versus: () => {
      choice.mode = 'versus';
      show('versus');
    },
    'versus-go': () => {
      selecting = 'p1';
      show('select');
    },
    howto: () => show('howto'),
    resume,
    restart: () => startMatch(lastMatch),
    quit: goHome,
    rematch: () => {
      if (choice.mode === 'online') {
        // (d'abord le message d'attente : si l'adversaire avait déjà accepté, le combat le remplace aussitôt)
        onlineScreen('status', 'En attente de la réponse de ton adversaire…');
        onlineRematch();
      } else startMatch(lastMatch);
    },
    options: () => {
      refreshOptions();
      show('options');
    },
    about: () => show('about'),
    play: () => show('modes'),
    ranking: () => {
      rankingTab = 'week';
      show('ranking');
    },
    'ranking-close': back,
    'ranking-week': () => {
      rankingTab = 'week';
      renderRanking();
    },
    'ranking-total': () => {
      rankingTab = 'total';
      renderRanking();
    },
    'cycle-quality': () => {
      settings.cycleQuality();
      refreshOptions();
    },
    'toggle-camera': () => {
      settings.cycleCamera();
      refreshOptions();
    },
    'toggle-props': () => {
      propsSetting.setEnabled(!propsSetting.enabled);
      refreshPropsLabel();
    },
    'toggle-sound': () => {
      sound.setEnabled(!sound.enabled);
      refreshSoundLabels();
    },
    'change-character': () => {
      if (choice.mode === 'online') {
        onlineReselect();
        selectOnline();
        return;
      }
      inMatch = false;
      selecting = 'p1';
      history = ['title'];
      onQuit();
      show('select', { remember: false });
    },
  };

  // (un seul écouteur pour tous les boutons, même ceux créés plus tard, comme dans « À la une »)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.screen button[data-action]');
    if (b && !b.disabled) actions[b.dataset.action]?.();
  });
  // Petit son à chaque choix validé, et au passage d'un bouton à l'autre.
  document.querySelectorAll('.screen').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('button:not(.back)')) sound.play('uiSelect');
    });
    el.addEventListener('focusin', () => sound.play('uiMove'));
  });
  document.querySelectorAll('.screen button[data-level]').forEach((b) => {
    b.addEventListener('click', () => {
      choice.level = b.dataset.level;
      selecting = 'p1';
      show('select');
    });
  });
  document.querySelectorAll('.screen button.back').forEach((b) => b.addEventListener('click', back));

  document.getElementById('pause-button').addEventListener('click', () => {
    if (inMatch && current === null && canPause()) openPause();
  });

  function openPause() {
    history = [];
    show('pause', { remember: false });
    onPause();
  }

  // Choix du perso en ligne
  function selectOnline() {
    choice.mode = 'online';
    selecting = 'p1';
    inMatch = false;
    history = [];
    show('select', { remember: false });
    document.getElementById('select-title').textContent = 'Choisis ton combattant (en ligne)';
  }

  // --- Clavier ---
  window.addEventListener('keydown', (e) => {
    // On tape le code du salon : les touches servent à écrire, pas à naviguer.
    if (e.target === codeInput) {
      if (e.code === 'Enter') joinFromInput();
      if (e.code === 'Escape') goHome();
      e.stopImmediatePropagation();
      return;
    }
    if (e.code === 'Escape') {
      if (current) back();
      else if (inMatch && canPause()) openPause();
      return;
    }
    if (!current) return;
    if (document.activeElement === volumeInput && ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) {
      e.preventDefault();
      const step = e.code === 'ArrowLeft' || e.code === 'KeyA' ? -5 : 5;
      volumeInput.value = Math.max(0, Math.min(100, Number(volumeInput.value) + step));
      volumeInput.dispatchEvent(new Event('input'));
      return;
    }
    const buttons = [...screens[current].querySelectorAll('button:not([disabled]), input[type=range]')].filter((b) => b.getClientRects().length); // (boutons visibles)
    const index = buttons.indexOf(document.activeElement);
    if (PREV_KEYS.has(e.code) || NEXT_KEYS.has(e.code)) {
      e.preventDefault();
      const step = PREV_KEYS.has(e.code) ? -1 : 1;
      const next = index < 0 ? 0 : (index + step + buttons.length) % buttons.length;
      buttons[next].focus({ preventScroll: true });
    } else if ((e.code === 'Enter' || e.code === 'Space') && index >= 0) {
      e.preventDefault();
      if (!e.repeat) buttons[index].click();
    }
  });

  show('title', { remember: false });
  maybeReveal();

  return {
    // Un portrait vient d'être prêt (ils arrivent un par un après l'ouverture du menu)
    setPortrait(id, image) {
      portraitImages[id] = image;
      const card = charCards.querySelector(`.card[data-id="${id}"]`);
      if (card) setCardImage(card, image);
      document.querySelectorAll(`[data-head="${id}"]`).forEach((el) => (el.innerHTML = `<img src="${image}" alt="" />`));
    },
    // Fin d'un match du tournoi : on met le tableau à jour.
    tournamentMatchOver(playerWon) {
      recordResult(tour, playerWon);
      history = [];
      show('bracket', { remember: false });
    },
    // --- En ligne (appelé par main.js) ---
    onlineStatus(message) {
      onlineScreen('status', message);
    },
    onlineWaiting(code, link) {
      inviteLink = link;
      document.getElementById('online-localhost-hint').hidden = !['localhost', '127.0.0.1'].includes(location.hostname);
      document.getElementById('online-room-code').textContent = code;
      onlineScreen('waiting');
    },
    onlineError(message) {
      inMatch = false;
      onlineScreen('status', message);
    },
    onlineConnected() {
      selectOnline();
    },
    onlineSelect() {
      selectOnline();
    },
    onlineOpponentPicked(name) {
      if (current === 'online' && onlineEl.dataset.part === 'status') {
        document.getElementById('online-status').textContent = `${name} est prêt. Lancement…`;
      }
    },
    startOnline(settings) {
      choice.mode = 'online';
      startMatch(settings);
    },
    // Lien d'invitation ouvert : on rejoint directement le salon
    openOnlineJoin(code) {
      choice.mode = 'online';
      onlineScreen('choose');
      codeInput.value = code;
      onlineJoin(code);
    },
    // Ligne « +2 voix pour Attal ! » (fin de match et tableau du tournoi). v = null : rien.
    showVotes(v) {
      let text = '';
      if (v?.etat === 'astuce') text = 'Contre le Député ou le Président, une victoire rapporte des voix à ton perso au classement !';
      else if (v && !v.gagne) text = v.etat === 'refuse' ? '' : `Pas de voix cette fois pour ${v.nom}.`;
      else if (v) {
        const plus = `+${v.voix} voix pour ${v.nom} !`;
        const r = v.reponse;
        if (v.etat === 'envoi') text = plus;
        else if (v.etat === 'compte' && r?.rang === 1) text = `${plus} ${v.nom} est 1ᵉʳ cette semaine !`;
        else if (v.etat === 'compte' && r?.devant) text = `${plus} ${rankText(r.rang)} cette semaine, à ${votesText(r.devant.ecart)} ${ofName(getCharacter(r.devant.perso).name)}.`;
        else if (v.etat === 'compte') text = plus;
        else if (v.etat === 'attente') text = `${plus} (comptées dès que ton adversaire aura envoyé son résultat)`;
        else if (v.etat === 'garde') text = `${plus} (envoyées dès que possible)`;
        else text = 'Voix non comptées.';
      }
      document.querySelectorAll('.result-votes').forEach((el) => {
        el.textContent = text;
        el.hidden = !text;
      });
      if (v?.etat === 'compte' || v?.etat === 'attente') oublierClassement();
    },
    showResult(title) {
      screens.result.querySelector('.result-title').textContent = title;
      history = [];
      show('result', { remember: false });
    },
    get open() {
      return current !== null;
    },
    // Met le jeu en pause (si un combat est en cours et qu'aucun menu n'est ouvert)
    pause() {
      if (inMatch && current === null && canPause()) openPause();
    },
  };
}
