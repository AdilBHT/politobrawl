// Point de départ du jeu : on assemble les morceaux et on lance la boucle.

import { startLoop } from './game/loop.js';
import { createInput } from './input/input.js';
import {
  createFighter,
  updateFighter,
  bufferInput,
  freezeFighter,
  MAX_HEALTH,
} from './fighters/fighter.js';
import { resolveAttack, separateFighters, getHitbox } from './game/combat.js';
import { createScene } from './render/scene.js';
import { createFighterView } from './render/fighterView.js';
import { createHud } from './ui/hud.js';
import { setupFullscreen } from './ui/fullscreen.js';

// Pas de menu « clic droit / appui long » sur le jeu.
window.addEventListener('contextmenu', (e) => e.preventDefault());
setupFullscreen();

const view = createScene(document.getElementById('game'));
const controls = createInput();
const hud = createHud({ leftName: 'Joueur', rightName: 'Punching-ball' });

const player = createFighter({ x: -2.5, z: 0, facing: Math.PI / 2 });
const dummy = createFighter({ x: 2.5, z: 0, facing: -Math.PI / 2 });
const playerView = createFighterView(view.scene, { color: 0x3b6fd8 });
const dummyView = createFighterView(view.scene, { color: 0xd8573b });

const NO_INPUT = { moveX: 0, moveZ: 0, jumpHeld: false, jumpPressed: false };

const game = {
  hitstop: 0, // frames de micro-pause restantes (tout est figé à l'impact)
  koTimer: 0, // le punching-ball se « recharge » après un K.O.
  showHitboxes: false,
};

// Touche H : afficher / cacher les zones de frappe (pratique pour régler les coups).
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyH' && !e.repeat) game.showHitboxes = !game.showHitboxes;
});

function update(dt) {
  const input = controls.read();
  bufferInput(player, input, dt);

  // Micro-pause à l'impact : tout est figé quelques frames.
  if (game.hitstop > 0) {
    game.hitstop--;
    freezeFighter(player);
    freezeFighter(dummy);
    return;
  }

  updateFighter(player, input, dt, dummy);
  updateFighter(dummy, NO_INPUT, dt, player);
  separateFighters(player, dummy);

  const hitstop = Math.max(resolveAttack(player, dummy), resolveAttack(dummy, player));
  game.hitstop = hitstop;

  // Le punching-ball tombe à 0 : K.O. puis il récupère toute sa vie.
  if (dummy.health <= 0 && game.koTimer === 0) {
    game.koTimer = 90;
    hud.showMessage('K.O. !');
  }
  if (game.koTimer > 0 && --game.koTimer === 0) dummy.health = MAX_HEALTH;
}

let lastRender = performance.now();

function render(alpha) {
  const now = performance.now();
  const dt = Math.min((now - lastRender) / 1000, 0.1);
  lastRender = now;

  playerView.update(player, alpha, game.showHitboxes ? getHitbox(player) : null);
  dummyView.update(dummy, alpha, game.showHitboxes ? getHitbox(dummy) : null);
  // La caméra vise le milieu des deux combattants.
  view.followCamera(
    { x: (player.pos.x + dummy.pos.x) / 2, z: (player.pos.z + dummy.pos.z) / 2 },
    dt,
  );
  hud.setHealth(player.health / MAX_HEALTH, dummy.health / MAX_HEALTH);
  view.render();
}

startLoop({ update, render });

// Pour les tests depuis la console du navigateur.
window.__game = { player, dummy, game };
