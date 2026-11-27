// Lecture du clavier -> « actions » du jeu (bouger, sauter...).
// On utilise e.code (position physique de la touche) : la touche « Z » d'un
// clavier AZERTY a le même code que la touche « W » d'un QWERTY. Donc ZQSD
// (AZERTY) et WASD (QWERTY) marchent tous les deux automatiquement.

const BINDINGS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  punch: ['KeyJ'],
  kick: ['KeyK'],
  special: ['KeyL'],
  super: ['KeyI'],
  guard: ['ShiftLeft', 'ShiftRight', 'KeyU'],
  confirm: ['Enter'],
};

const BLOCKED_DEFAULTS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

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

  const isHeld = (action) => BINDINGS[action].some((c) => held.has(c));
  const wasPressed = (action) => BINDINGS[action].some((c) => pressed.has(c));

  return {
    // Appelé une fois par pas de jeu. Renvoie l'état des commandes.
    read() {
      const input = {
        moveX: (isHeld('right') ? 1 : 0) - (isHeld('left') ? 1 : 0),
        moveZ: (isHeld('down') ? 1 : 0) - (isHeld('up') ? 1 : 0),
        jumpHeld: isHeld('jump'),
        jumpPressed: wasPressed('jump'),
        punchPressed: wasPressed('punch'),
        kickPressed: wasPressed('kick'),
        specialPressed: wasPressed('special'),
        superPressed: wasPressed('super'),
        guardHeld: isHeld('guard'),
        confirmPressed: wasPressed('confirm'),
      };
      pressed.clear();
      return input;
    },
  };
}
