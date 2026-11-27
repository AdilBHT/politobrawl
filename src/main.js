// Point de départ du jeu : on assemble les morceaux et on lance la boucle.

import { startLoop } from './game/loop.js';
import { createInput } from './input/input.js';
import {
  createFighter,
  resetFighter,
  updateFighter,
  bufferInput,
  freezeFighter,
  MAX_HEALTH,
} from './fighters/fighter.js';
import { resolveExchange, separateFighters, getHitbox } from './game/combat.js';
import { createMatch } from './game/match.js';
import { createSparring } from './ai/sparring.js';
import { createBot } from './ai/bot.js';
import { createDifficultyMenu } from './ui/difficultyMenu.js';
import { createScene } from './render/scene.js';
import { createFighterView } from './render/fighterView.js';
import { createHud } from './ui/hud.js';
import { setupFullscreen } from './ui/fullscreen.js';

// Pas de menu « clic droit / appui long » sur le jeu.
window.addEventListener('contextmenu', (e) => e.preventDefault());
setupFullscreen();

const view = createScene(document.getElementById('game'));
const controls = createInput();
const hud = createHud({ leftName: 'Joueur', rightName: 'Ordinateur' });

const SPAWNS = [
  { x: -2.5, z: 0, facing: Math.PI / 2 },
  { x: 2.5, z: 0, facing: -Math.PI / 2 },
];
const player = createFighter(SPAWNS[0]);
const rival = createFighter(SPAWNS[1]);
const fighters = [player, rival];
const playerView = createFighterView(view.scene, { color: 0x3b6fd8 });
const rivalView = createFighterView(view.scene, { color: 0xd8573b });
let opponentBrain = createSparring(); // remplacé selon l'adversaire choisi
let opponentLevel = 'medium';

const NO_INPUT = {
  moveX: 0,
  moveZ: 0,
  jumpHeld: false,
  jumpPressed: false,
  punchPressed: false,
  kickPressed: false,
  guardHeld: false,
  confirmPressed: false,
};

const game = {
  hitstop: 0, // frames de micro-pause restantes (tout est figé à l'impact)
  slowmo: 0, // ralenti après un K.O.
  showHitboxes: false,
};

const match = createMatch({
  hud,
  onRoundStart() {
    resetFighter(player, SPAWNS[0]);
    resetFighter(rival, SPAWNS[1]);
    game.hitstop = 0;
    game.slowmo = 0;
  },
  onMatchOver(winner) {
    const title = winner === 0 ? 'VICTOIRE !' : winner === 1 ? 'DÉFAITE…' : 'MATCH NUL';
    hud.showResult(title, { onRematch: rematch, onChange: changeOpponent });
  },
});

// Lance un match contre l'adversaire choisi.
function startMatch(level) {
  opponentLevel = level;
  rematch();
}

function rematch() {
  if (opponentLevel === 'training') {
    opponentBrain = createSparring();
    hud.setNames('Joueur', 'Entraînement');
  } else {
    opponentBrain = createBot(opponentLevel);
    hud.setNames('Joueur', `${opponentBrain.label} (ordi)`);
  }
  hud.hideResult();
  match.restart();
}

function changeOpponent() {
  hud.hideResult();
  menu.show();
}

const menu = createDifficultyMenu(startMatch);

// Échap sur l'écran de fin : changer d'adversaire.
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && hud.resultVisible) changeOpponent();
});

// Touche H : afficher / cacher les zones de frappe (pratique pour régler les coups).
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyH' && !e.repeat) game.showHitboxes = !game.showHitboxes;
});

// Annonces à l'écran selon ce qui vient de se passer.
function announce(event, attackerSide) {
  const defenderSide = 1 - attackerSide;
  if (event.type === 'parry') hud.callout(defenderSide, 'PARADE !');
  else if (event.type === 'guardbreak') hud.callout(attackerSide, 'GARDE CASSÉE !');
  else if (event.combo >= 2) hud.callout(attackerSide, `${event.combo} COUPS${event.combo >= 3 ? ' !' : ''}`);
  if (event.type === 'ko') game.slowmo = 60;
}

function update(dt) {
  const fighting = match.fighting;
  const raw = controls.read();
  const playerInput = fighting ? raw : NO_INPUT;
  const rivalInput = fighting ? opponentBrain.think(rival, player) : NO_INPUT;

  if (hud.resultVisible) {
    if (raw.confirmPressed) rematch();
    return;
  }

  // Micro-pause à l'impact : tout est figé quelques frames.
  // Ralenti après un K.O. : le jeu n'avance qu'une frame sur trois.
  const frozen = game.hitstop > 0 || (game.slowmo > 0 && game.slowmo-- % 3 !== 0);
  bufferInput(player, playerInput, dt, frozen);
  bufferInput(rival, rivalInput, dt, frozen);

  if (frozen) {
    if (game.hitstop > 0) game.hitstop--;
    fighters.forEach(freezeFighter);
    return;
  }

  updateFighter(player, playerInput, dt, rival);
  updateFighter(rival, rivalInput, dt, player);
  separateFighters(player, rival);

  // Les deux peuvent se toucher en même temps (coups simultanés).
  const [e1, e2] = resolveExchange(player, rival);
  if (e1) announce(e1, 0);
  if (e2) announce(e2, 1);
  game.hitstop = Math.max(e1?.hitstop ?? 0, e2?.hitstop ?? 0);

  match.update(player, rival);
}

let lastRender = performance.now();

function render(alpha) {
  const now = performance.now();
  const dt = Math.min((now - lastRender) / 1000, 0.1);
  lastRender = now;

  playerView.update(player, alpha, game.showHitboxes ? getHitbox(player) : null);
  rivalView.update(rival, alpha, game.showHitboxes ? getHitbox(rival) : null);
  // La caméra vise le milieu des deux combattants.
  view.followCamera(
    { x: (player.pos.x + rival.pos.x) / 2, z: (player.pos.z + rival.pos.z) / 2 },
    dt,
  );
  hud.setHealth(player.health / MAX_HEALTH, rival.health / MAX_HEALTH);
  view.render();
}

startLoop({ update, render });

// Pour les tests depuis la console du navigateur.
window.__game = { player, rival, game, match, startMatch };
