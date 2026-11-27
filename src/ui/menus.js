// Les menus du jeu : écran titre, choix de la difficulté, du combattant,
// de l'arène, « Comment jouer », pause et fin de match.
//
// Parcours « Contre l'ordi » : titre -> difficulté -> combattant -> arène -> combat
// Parcours « Entraînement » : titre -> combattant -> arène -> combat
//
// Au clavier : flèches / ZQSD pour choisir, Entrée ou Espace pour valider,
// Échap pour revenir en arrière (ou mettre en pause pendant un combat).

import { ROSTER, randomCharacter } from '../fighters/roster.js';
import { ARENAS, randomArena } from '../render/arenas.js';

const PREV_KEYS = new Set(['ArrowUp', 'ArrowLeft', 'KeyW', 'KeyA']);
const NEXT_KEYS = new Set(['ArrowDown', 'ArrowRight', 'KeyS', 'KeyD']);

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

export function createMenus({ onStart, onPause, onResume, onQuit, onPreviewArena, onPreviewCharacter, canPause }) {
  const screens = {};
  document.querySelectorAll('.screen').forEach((el) => {
    screens[el.id.replace('screen-', '')] = el;
  });

  let current = null; // écran affiché (null = aucun, on joue)
  let history = []; // pour le bouton « Retour »
  let inMatch = false;
  const choice = { mode: 'cpu', level: 'medium', p1: 'random', arena: 'random' };
  let lastMatch = null; // réglages du dernier match lancé (pour la revanche)

  // --- Affichage des écrans ---
  function show(name, { remember = true } = {}) {
    if (current && remember) history.push(current);
    Object.values(screens).forEach((el) => el.classList.remove('show'));
    current = name;
    document.body.classList.toggle('menu-open', name !== null);
    document.body.classList.toggle('in-menu', !inMatch);
    if (name) {
      screens[name].classList.add('show');
      const first = screens[name].querySelector('button.selected:not([disabled])') ||
        screens[name].querySelector('button:not([disabled])');
      first?.focus({ preventScroll: true });
    }
  }

  function back() {
    if (current === 'pause') return resume();
    if (history.length === 0) return;
    show(history.pop(), { remember: false });
  }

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
    const p2 = randomCharacter([p1]).id;
    const arena = choice.arena === 'random' ? randomArena().id : choice.arena;
    return { mode: choice.mode, level: choice.level, p1, p2, arena };
  }

  function resume() {
    show(null, { remember: false });
    history = [];
    onResume();
  }

  // --- Cartes générées : combattants et arènes ---
  function makeCard(container, { id, title, subtitle, color, onPick, onFocus }) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'card';
    b.dataset.id = id;
    b.innerHTML = `<span class="swatch"></span><b></b><small></small>`;
    b.querySelector('.swatch').style.background = color;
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

  const charCards = document.getElementById('character-cards');
  for (const c of ROSTER) {
    makeCard(charCards, {
      id: c.id,
      title: c.name,
      subtitle: c.tagline,
      color: hex(c.color),
      onPick: pickCharacter,
      onFocus: onPreviewCharacter,
    });
  }
  makeCard(charCards, { id: 'random', title: 'Au hasard', subtitle: 'Surprise !', color: 'conic-gradient(#3b6fd8, #d8573b, #3fae5a, #e0b52c, #3b6fd8)', onPick: pickCharacter });

  const arenaCards = document.getElementById('arena-cards');
  for (const a of ARENAS) {
    makeCard(arenaCards, { id: a.id, title: a.name, subtitle: a.desc, color: a.swatch, onPick: pickArena, onFocus: onPreviewArena });
  }
  makeCard(arenaCards, { id: 'random', title: 'Au hasard', subtitle: 'Surprise !', color: 'conic-gradient(#b3262e, #29d3ff, #2f8f4e, #b3262e)', onPick: pickArena });

  function pickCharacter(id) {
    choice.p1 = id;
    show('arena');
  }

  function pickArena(id) {
    choice.arena = id;
    startMatch(resolveChoice());
  }

  // --- Boutons des écrans ---
  const actions = {
    'vs-cpu': () => {
      choice.mode = 'cpu';
      show('level');
    },
    training: () => {
      choice.mode = 'training';
      show('select');
    },
    howto: () => show('howto'),
    resume,
    restart: () => startMatch(lastMatch),
    quit: goHome,
    rematch: () => startMatch(lastMatch),
    'change-character': () => {
      inMatch = false;
      history = ['title'];
      onQuit();
      show('select', { remember: false });
    },
  };

  document.querySelectorAll('.screen button[data-action]').forEach((b) => {
    b.addEventListener('click', () => actions[b.dataset.action]());
  });
  document.querySelectorAll('.screen button[data-level]').forEach((b) => {
    b.addEventListener('click', () => {
      choice.level = b.dataset.level;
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

  // --- Clavier ---
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      if (current) back();
      else if (inMatch && canPause()) openPause();
      return;
    }
    if (!current) return;
    const buttons = [...screens[current].querySelectorAll('button:not([disabled])')];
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
    showResult(title) {
      screens.result.querySelector('.result-title').textContent = title;
      history = [];
      show('result', { remember: false });
    },
    get open() {
      return current !== null;
    },
  };
}
