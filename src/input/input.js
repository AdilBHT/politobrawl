// Regroupe toutes les façons de jouer (clavier, tactile, manettes) en une seule lecture.
// Le reste du jeu ne sait pas d'où viennent les commandes.
//
// Mode solo   : clavier complet + tactile + toutes les manettes -> joueur 1
// Mode versus : clavier partagé (J1 à gauche, J2 à droite) + tactile pour J1
//               1 manette  -> joueur 2 (le joueur 1 garde le clavier)
//               2 manettes -> manette 1 = joueur 1, manette 2 = joueur 2

import { createKeyboard } from './keyboard.js';
import { createTouchControls } from './touch.js';
import { createGamepads } from './gamepad.js';

const BUTTONS = [
  'jumpHeld', 'jumpPressed', 'dodgePressed', 'punchPressed', 'punchHeld', 'kickPressed', 'kickHeld',
  'specialPressed', 'superPressed', 'guardHeld',
];

function clamp1(v) {
  return Math.max(-1, Math.min(1, v));
}

// Additionne plusieurs sources de commandes (ex. : clavier + manette).
function merge(...inputs) {
  const out = {
    moveX: 0,
    moveZ: 0,
    jumpHeld: false,
    jumpPressed: false,
    dodgePressed: false,
    punchPressed: false,
    punchHeld: false,
    kickPressed: false,
    kickHeld: false,
    specialPressed: false,
    superPressed: false,
    guardHeld: false,
  };
  for (const i of inputs) {
    if (!i) continue;
    out.moveX += i.moveX;
    out.moveZ += i.moveZ;
    for (const k of BUTTONS) {
      out[k] = out[k] || !!i[k];
    }
  }
  out.moveX = clamp1(out.moveX);
  out.moveZ = clamp1(out.moveZ);
  return out;
}

// Simule une touche du clavier (pour piloter les menus à la manette).
function tapKey(code) {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
  window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
}

export function createInput() {
  const keyboard = createKeyboard();
  const touch = createTouchControls(document.getElementById('touch'));
  const gamepads = createGamepads();
  let mode = 'solo';
  const stickDirs = new Map(); // dernière direction du stick dans les menus (par manette)

  // On affiche les commandes tactiles sur les appareils tactiles,
  // ou dès qu'un doigt touche l'écran (ex. : ordinateur avec écran tactile).
  const setTouchMode = (on) => document.body.classList.toggle('touch', on);
  setTouchMode(window.matchMedia('(hover: none) and (pointer: coarse)').matches);
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') setTouchMode(true);
  });
  window.addEventListener('keydown', (e) => {
    if (e.isTrusted) setTouchMode(false); // (pas pour les touches simulées par la manette)
  });

  // Navigation dans les menus avec la manette.
  function menuNavigation(pads, menuOpen) {
    pads.forEach(({ menu }, i) => {
      if (menu.start) tapKey('Escape'); // pause / retour
      if (!menuOpen) return;
      // Le stick compte comme la croix, une fois par mouvement.
      const dir = menu.stickY < -0.6 ? 'up' : menu.stickY > 0.6 ? 'down' : menu.stickX < -0.6 ? 'left' : menu.stickX > 0.6 ? 'right' : null;
      const stickEdge = dir && stickDirs.get(i) !== dir ? dir : null;
      stickDirs.set(i, dir);
      if (menu.up || stickEdge === 'up') tapKey('ArrowUp');
      if (menu.down || stickEdge === 'down') tapKey('ArrowDown');
      if (menu.left || stickEdge === 'left') tapKey('ArrowLeft');
      if (menu.right || stickEdge === 'right') tapKey('ArrowRight');
      if (menu.confirm) tapKey('Enter');
      if (menu.back) tapKey('Escape');
    });
  }

  return {
    setMode(m) {
      mode = m;
    },
    get mode() {
      return mode;
    },
    setReady: touch.setReady,
    gamepadNames: () => gamepads.names(),
    // Appelé une fois par pas de jeu. Renvoie [commandes joueur 1, commandes joueur 2].
    read({ menuOpen = false } = {}) {
      const pads = gamepads.read();
      menuNavigation(pads, menuOpen);
      const t = touch.read();
      const padInputs = pads.map((p) => p.input);

      if (mode === 'solo') {
        const [k] = keyboard.read(['solo']);
        return [merge(k, t, ...padInputs), null];
      }
      const [k1, k2] = keyboard.read(['p1', 'p2']);
      if (padInputs.length >= 2) return [merge(k1, t, padInputs[0]), merge(k2, padInputs[1])];
      return [merge(k1, t), merge(k2, padInputs[0])];
    },
  };
}
