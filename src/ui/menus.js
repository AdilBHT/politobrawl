// Les menus du jeu : écran titre, choix de la difficulté, du combattant,
// de l'arène, « Comment jouer », pause et fin de match.
//
// Parcours « Contre l'ordi » : titre -> difficulté -> combattant -> arène -> combat
// Parcours « Entraînement » : titre -> combattant -> arène -> combat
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

  // --- Affichage des écrans ---
  function show(name, { remember = true } = {}) {
    if (current && remember) history.push(current);
    Object.values(screens).forEach((el) => el.classList.remove('show'));
    current = name;
    document.body.classList.toggle('menu-open', name !== null);
    document.body.classList.toggle('in-menu', !inMatch || name === 'bracket'); // (cache les barres de vie)
    if (name) {
      screens[name].classList.add('show');
      const first = screens[name].querySelector('button.selected:not([disabled])') ||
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
    }
  }

  function back() {
    if (current === 'pause') return resume();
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

  document.querySelectorAll('.screen button[data-action]').forEach((b) => {
    b.addEventListener('click', () => actions[b.dataset.action]());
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
    const buttons = [...screens[current].querySelectorAll('button:not([disabled]), input[type=range]')];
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

  return {
    // Un portrait vient d'être prêt (ils arrivent un par un après l'ouverture du menu)
    setPortrait(id, image) {
      const card = charCards.querySelector(`.card[data-id="${id}"]`);
      if (card) setCardImage(card, image);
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
