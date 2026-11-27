// Écran « Choisis ton adversaire » (provisoire : les vrais menus arrivent à l'étape 6).

const KEYS = { Digit1: 'easy', Digit2: 'medium', Digit3: 'hard', Digit4: 'training' };
const NUMPAD = { Numpad1: 'easy', Numpad2: 'medium', Numpad3: 'hard', Numpad4: 'training' };

export function createDifficultyMenu(onPick) {
  const el = document.getElementById('difficulty');

  const pick = (level) => {
    el.classList.remove('show');
    onPick(level);
  };

  el.querySelectorAll('button[data-level]').forEach((b) => {
    b.addEventListener('click', () => pick(b.dataset.level));
  });

  window.addEventListener('keydown', (e) => {
    if (!el.classList.contains('show')) return;
    const level = KEYS[e.code] || NUMPAD[e.code];
    if (level) pick(level);
  });

  return {
    show() {
      el.classList.add('show');
    },
    get visible() {
      return el.classList.contains('show');
    },
  };
}
