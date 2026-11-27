// Point de départ du jeu : on assemble les morceaux et on lance la boucle.

import { startLoop } from './game/loop.js';
import { createKeyboard } from './input/keyboard.js';
import { createFighter, updateFighter } from './fighters/fighter.js';
import { createScene } from './render/scene.js';
import { createFighterView } from './render/fighterView.js';

const view = createScene(document.getElementById('game'));
const keyboard = createKeyboard();

const player = createFighter({ x: 0, z: 0, facing: 0 });
const playerView = createFighterView(view.scene, { color: 0x3b6fd8 });

let lastRender = performance.now();

startLoop({
  // Logique : 60 fois par seconde, toujours.
  update(dt) {
    updateFighter(player, keyboard.read(), dt);
  },
  // Affichage : à chaque image de l'écran.
  render(alpha) {
    const now = performance.now();
    const dt = Math.min((now - lastRender) / 1000, 0.1);
    lastRender = now;

    playerView.update(player, alpha);
    view.followCamera(player.pos, dt);
    view.render();
  },
});

// Pour les tests depuis la console du navigateur.
window.__game = { player };
