// Point de départ du jeu : on assemble les morceaux et on lance la boucle.

import { startLoop } from './game/loop.js';
import { createInput } from './input/input.js';
import {
  createFighter,
  resetFighter,
  updateFighter,
  bufferInput,
  freezeFighter,
  setCharacter,
  MAX_HEALTH,
} from './fighters/fighter.js';
import { getCharacter } from './fighters/characters.js';
import { METERS } from './fighters/moves.js';
import {
  resolveExchange,
  separateFighters,
  getHitbox,
  spawnProjectile,
  updateProjectiles,
} from './game/combat.js';
import { createMatch } from './game/match.js';
import { createSparring } from './ai/sparring.js';
import { createBot } from './ai/bot.js';
import { createScene } from './render/scene.js';
import { createFighterView } from './render/fighterView.js';
import { createProjectileView } from './render/projectileView.js';
import { createHud } from './ui/hud.js';
import { createMenus } from './ui/menus.js';
import { setupFullscreen } from './ui/fullscreen.js';

// Pas de menu « clic droit / appui long » sur le jeu.
window.addEventListener('contextmenu', (e) => e.preventDefault());
setupFullscreen();

const view = createScene(document.getElementById('game'));
view.setArena('hemicycle');
const controls = createInput();
const hud = createHud();

const SPAWNS = [
  { x: -2.5, z: 0, facing: Math.PI / 2 },
  { x: 2.5, z: 0, facing: -Math.PI / 2 },
];
const player = createFighter(SPAWNS[0], getCharacter('macron'));
const rival = createFighter(SPAWNS[1], getCharacter('melenchon'));
const fighters = [player, rival];
const playerView = createFighterView(view.scene);
const rivalView = createFighterView(view.scene);
playerView.setColor(player.char.color);
rivalView.setColor(rival.char.color);
const projectiles = []; // ondes en vol
const projectileView = createProjectileView(view.scene);

let opponentBrain = createSparring(); // remplacé selon l'adversaire choisi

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
  superFreeze: 0, // arrêt sur image au lancement d'un super
  slowmo: 0, // ralenti après un K.O.
  paused: false,
  inMatch: false,
  showHitboxes: false,
};

const match = createMatch({
  hud,
  onRoundStart() {
    resetFighter(player, SPAWNS[0]);
    resetFighter(rival, SPAWNS[1]);
    projectiles.length = 0;
    game.hitstop = 0;
    game.slowmo = 0;
    game.superFreeze = 0;
  },
  onMatchOver(winner) {
    const title = winner === 0 ? 'VICTOIRE !' : winner === 1 ? 'DÉFAITE…' : 'MATCH NUL';
    menus.showResult(title);
  },
});

const menus = createMenus({
  // Lance un match avec les réglages choisis dans les menus.
  onStart({ mode, level, p1, p2, arena }) {
    const c1 = getCharacter(p1);
    const c2 = getCharacter(p2);
    setCharacter(player, c1);
    setCharacter(rival, c2);
    view.setArena(arena);
    playerView.setColor(c1.color);
    rivalView.setColor(c2.color);
    if (mode === 'training') {
      opponentBrain = createSparring();
      hud.setNames(c1.name, `${c2.name} · entraînement`);
    } else {
      opponentBrain = createBot(level);
      hud.setNames(c1.name, `${c2.name} · ${opponentBrain.label}`);
    }
    game.paused = false;
    game.inMatch = true;
    match.restart();
  },
  onPause() {
    game.paused = true;
  },
  onResume() {
    game.paused = false;
  },
  onQuit() {
    game.paused = false;
    game.inMatch = false;
    match.stop();
    projectiles.length = 0;
    hud.clearMessages();
    resetFighter(player, SPAWNS[0]);
    resetFighter(rival, SPAWNS[1]);
  },
  onPreviewArena(id) {
    view.setArena(id);
  },
  onPreviewCharacter(id) {
    playerView.setColor(getCharacter(id).color);
  },
  canPause: () => game.inMatch && match.state.phase !== 'matchOver',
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
  const raw = controls.read(); // toujours lire, pour vider les appuis
  if (game.paused) {
    fighters.forEach(freezeFighter);
    return;
  }

  const fighting = match.fighting && !menus.open;
  const playerInput = fighting ? raw : NO_INPUT;
  const rivalInput = fighting ? opponentBrain.think(rival, player) : NO_INPUT;

  // Micro-pause à l'impact / arrêt sur image d'un super : tout est figé.
  // Ralenti après un K.O. : le jeu n'avance qu'une frame sur trois.
  const frozen =
    game.superFreeze > 0 || game.hitstop > 0 || (game.slowmo > 0 && game.slowmo-- % 3 !== 0);
  bufferInput(player, playerInput, dt, frozen);
  bufferInput(rival, rivalInput, dt, frozen);

  if (frozen) {
    if (game.superFreeze > 0) {
      if (--game.superFreeze === 0) document.body.classList.remove('super-flash');
    } else if (game.hitstop > 0) game.hitstop--;
    fighters.forEach(freezeFighter);
    projectiles.forEach((p) => {
      p.prevX = p.x;
      p.prevZ = p.z;
    });
    return;
  }

  updateFighter(player, playerInput, dt, rival);
  updateFighter(rival, rivalInput, dt, player);
  separateFighters(player, rival);

  fighters.forEach((f, side) => {
    // Ondes lancées ce tour-ci
    if (f.pendingProjectile) {
      projectiles.push(spawnProjectile(f, f.pendingProjectile));
      f.pendingProjectile = null;
    }
    // Lancement d'un super : arrêt sur image + nom du super à l'écran
    if (f.superStarted) {
      f.superStarted = false;
      game.superFreeze = 32;
      document.body.classList.add('super-flash');
      hud.showMessage(f.char.super.name.toUpperCase(), 1100);
      hud.callout(side, 'SUPER !');
    }
  });

  // Les deux peuvent se toucher en même temps (coups simultanés).
  const [e1, e2] = resolveExchange(player, rival);
  if (e1) announce(e1, 0);
  if (e2) announce(e2, 1);
  let hitstop = Math.max(e1?.hitstop ?? 0, e2?.hitstop ?? 0);

  // Ondes en vol
  for (const { event, attacker } of updateProjectiles(projectiles, fighters, dt)) {
    announce(event, attacker === player ? 0 : 1);
    hitstop = Math.max(hitstop, event.hitstop);
  }
  game.hitstop = hitstop;

  match.update(player, rival);
}

let lastRender = performance.now();

function render(alpha) {
  const now = performance.now();
  const dt = Math.min((now - lastRender) / 1000, 0.1);
  lastRender = now;

  playerView.update(player, alpha, game.showHitboxes ? getHitbox(player) : null);
  rivalView.update(rival, alpha, game.showHitboxes ? getHitbox(rival) : null);

  if (game.inMatch) {
    // La caméra vise le milieu des deux combattants.
    view.followCamera(
      { x: (player.pos.x + rival.pos.x) / 2, z: (player.pos.z + rival.pos.z) / 2 },
      dt,
    );
  } else {
    view.orbitCamera(dt); // menus : la caméra tourne autour de l'arène
  }
  projectileView.update(projectiles, alpha);
  hud.setHealth(player.health / MAX_HEALTH, rival.health / MAX_HEALTH);
  fighters.forEach((f, side) => hud.setMeters(side, f.special, f.superMeter / METERS.superMax));
  controls.setReady({ special: player.special >= 1, superReady: player.superMeter >= METERS.superMax });
  view.render();
}

startLoop({ update, render });

// Pour les tests depuis la console du navigateur.
window.__game = { player, rival, game, match, menus };
