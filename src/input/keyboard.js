// Lecture du clavier -> « actions » du jeu (bouger, sauter, coups...).
//
// On utilise e.code (position PHYSIQUE de la touche) : la touche « Z » d'un
// clavier AZERTY a le même code que la touche « W » d'un QWERTY. Donc ZQSD
// (AZERTY) et WASD (QWERTY) marchent tous les deux automatiquement.
//
// Trois dispositions :
//   - solo : toutes les touches pour un seul joueur
//   - p1 / p2 : le clavier partagé en deux pour jouer à deux

export const LAYOUTS = {
  solo: {
    up: ['KeyW', 'ArrowUp'],
    down: ['KeyS', 'ArrowDown'],
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    dodge: ['Space'],
    jump: ['KeyE'],
    punch: ['KeyJ'],
    kick: ['KeyK'],
    special: ['KeyL'],
    super: ['KeyI'],
    guard: ['ShiftLeft', 'ShiftRight', 'KeyU'],
  },
  // Joueur 1 : côté gauche du clavier
  p1: {
    up: ['KeyW'],
    down: ['KeyS'],
    left: ['KeyA'],
    right: ['KeyD'],
    dodge: ['Space'],
    jump: ['KeyE'],
    punch: ['KeyF'],
    kick: ['KeyG'],
    special: ['KeyH'],
    super: ['KeyT'],
    guard: ['KeyR', 'ShiftLeft'],
  },
  // Joueur 2 : flèches + touches de droite (ou pavé numérique)
  p2: {
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    dodge: ['Enter', 'NumpadEnter', 'Numpad0'],
    jump: ['KeyI', 'Numpad4'],
    punch: ['KeyK', 'Numpad1'],
    kick: ['KeyL', 'Numpad2'],
    special: ['Semicolon', 'Numpad3'], // Semicolon = touche « M » d'un clavier AZERTY
    super: ['KeyO', 'Numpad5'],
    guard: ['KeyP', 'NumpadAdd', 'ShiftRight'],
  },
};

const BLOCKED_DEFAULTS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'NumpadEnter']);

export function createKeyboard() {
  const held = new Set();
  // Touches appuyées depuis le dernier pas de jeu (pour ne rater aucun appui court).
  const pressed = new Set();

  window.addEventListener('keydown', (e) => {
    if (BLOCKED_DEFAULTS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    pressed.add(e.code);
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  // Si la fenêtre perd le focus, on relâche tout (sinon le perso continue de courir).
  window.addEventListener('blur', () => held.clear());

  // Transforme les touches en actions selon une disposition.
  function toInput(layout, pressedNow) {
    const isHeld = (a) => layout[a].some((c) => held.has(c));
    const wasPressed = (a) => layout[a].some((c) => pressedNow.has(c));
    return {
      moveX: (isHeld('right') ? 1 : 0) - (isHeld('left') ? 1 : 0),
      moveZ: (isHeld('down') ? 1 : 0) - (isHeld('up') ? 1 : 0),
      jumpHeld: isHeld('jump'),
      jumpPressed: wasPressed('jump'),
      dodgePressed: wasPressed('dodge'),
      punchPressed: wasPressed('punch'),
      punchHeld: isHeld('punch'), // (appui long = coup fort)
      kickPressed: wasPressed('kick'),
      kickHeld: isHeld('kick'),
      specialPressed: wasPressed('special'),
      superPressed: wasPressed('super'),
      guardHeld: isHeld('guard'),
    };
  }

  return {
    // Appelé une fois par pas de jeu. Renvoie les commandes pour chaque disposition demandée.
    read(layoutNames) {
      const pressedNow = new Set(pressed);
      pressed.clear();
      return layoutNames.map((name) => toInput(LAYOUTS[name], pressedNow));
    },
  };
}
