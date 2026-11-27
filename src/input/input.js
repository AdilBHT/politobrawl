// Regroupe toutes les façons de jouer (clavier, tactile) en une seule lecture.
// Le reste du jeu ne sait pas si le joueur utilise un clavier ou un écran tactile.

import { createKeyboard } from './keyboard.js';
import { createTouchControls } from './touch.js';

function clamp1(v) {
  return Math.max(-1, Math.min(1, v));
}

export function createInput() {
  const keyboard = createKeyboard();
  const touch = createTouchControls(document.getElementById('touch'));

  // On affiche les commandes tactiles sur les appareils tactiles,
  // ou dès qu'un doigt touche l'écran (ex. : ordinateur avec écran tactile).
  const setTouchMode = (on) => document.body.classList.toggle('touch', on);
  setTouchMode(window.matchMedia('(hover: none) and (pointer: coarse)').matches);
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') setTouchMode(true);
  });
  window.addEventListener('keydown', () => setTouchMode(false));

  return {
    setReady: touch.setReady,
    read() {
      const k = keyboard.read();
      const t = touch.read();
      return {
        moveX: clamp1(k.moveX + t.moveX),
        moveZ: clamp1(k.moveZ + t.moveZ),
        jumpHeld: k.jumpHeld || t.jumpHeld,
        jumpPressed: k.jumpPressed || t.jumpPressed,
        punchPressed: k.punchPressed || t.punchPressed,
        kickPressed: k.kickPressed || t.kickPressed,
        specialPressed: k.specialPressed || t.specialPressed,
        superPressed: k.superPressed || t.superPressed,
        guardHeld: k.guardHeld || t.guardHeld,
        confirmPressed: k.confirmPressed || t.confirmPressed,
      };
    },
  };
}
