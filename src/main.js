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
import { createPropsView } from './render/propsView.js';
import { createProps, PICKUPS } from './game/props.js';
import { createEffects } from './render/effects.js';
import { createPortraits } from './render/portraits.js';
import { CHARACTERS } from './fighters/characters.js';
import { createSound } from './audio/sound.js';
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
playerView.setCharacter(player.char);
rivalView.setCharacter(rival.char);
const projectiles = []; // ondes en vol
const projectileView = createProjectileView(view.scene);
const effects = createEffects(view.scene);
const props = createProps(); // caisses, bonus, dangers de l'arène
const propsView = createPropsView(view.scene);

// Réglage « Objets & dangers » (mémorisé dans le navigateur)
const propsSetting = {
  enabled: (() => {
    try {
      return localStorage.getItem('politobrawl.props') !== 'off';
    } catch {
      return true;
    }
  })(),
  setEnabled(on) {
    this.enabled = on;
    try {
      localStorage.setItem('politobrawl.props', on ? 'on' : 'off');
    } catch {
      // stockage indisponible : tant pis
    }
  },
};
const sound = createSound();

// Vibration du téléphone (seulement sur écran tactile, si le téléphone le permet).
function vibrate(ms) {
  // (le navigateur refuse tant que le joueur n'a pas touché l'écran)
  const activated = navigator.userActivation ? navigator.userActivation.hasBeenActive : true;
  if (activated && document.body.classList.contains('touch')) navigator.vibrate?.(ms);
}

// Flash blanc de tout l'écran (K.O., parade).
const screenFlash = document.getElementById('screen-flash');
function flashScreen(strong = false) {
  screenFlash.classList.remove('go', 'strong');
  void screenFlash.offsetWidth; // relance l'animation
  screenFlash.classList.add('go');
  if (strong) screenFlash.classList.add('strong');
}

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
  mode: 'cpu', // 'cpu', 'training' ou 'versus' (2 joueurs)
  arena: 'hemicycle',
  superUser: null, // qui lance son super (la caméra se rapproche de lui)
  koTarget: null, // qui vient d'être mis K.O. (la caméra le suit pendant le ralenti)
};

// Ce qu'on surveille d'une frame à l'autre pour déclencher sons et poussière.
const watch = fighters.map(() => ({ onGround: true, attack: null }));

const match = createMatch({
  hud,
  onRoundStart() {
    resetFighter(player, SPAWNS[0]);
    resetFighter(rival, SPAWNS[1]);
    projectiles.length = 0;
    effects.clear();
    props.reset(game.arena, propsSetting.enabled, fighters);
    game.hitstop = 0;
    game.slowmo = 0;
    game.superFreeze = 0;
    game.superUser = null;
    game.koTarget = null;
  },
  onMatchOver(winner) {
    if (game.mode === 'tournament') {
      sound.play(winner === 0 ? 'victory' : 'defeat');
      menus.tournamentMatchOver(winner === 0);
      return;
    }
    let title;
    if (game.mode === 'versus') {
      title = winner === -1 ? 'MATCH NUL' : `JOUEUR ${winner + 1} GAGNE !`;
      sound.play('victory');
    } else {
      title = winner === 0 ? 'VICTOIRE !' : winner === 1 ? 'DÉFAITE…' : 'MATCH NUL';
      sound.play(winner === 0 ? 'victory' : 'defeat');
    }
    menus.showResult(title);
  },
  sfx: (name) => sound.play(name),
});

const menus = createMenus({
  // Lance un match avec les réglages choisis dans les menus.
  onStart({ mode, level, p1, p2, arena, roundName }) {
    const c1 = getCharacter(p1);
    const c2 = getCharacter(p2);
    setCharacter(player, c1);
    setCharacter(rival, c2);
    view.setArena(arena);
    game.arena = arena;
    playerView.setCharacter(c1);
    // Même perso des deux côtés (possible à 2 joueurs) : on fonce la couleur du joueur 2.
    rivalView.setCharacter(c2, { suitShift: c1.id === c2.id ? -0.12 : 0 });
    playerView.setMarker(mode === 'versus' ? 0x3b6fd8 : null);
    rivalView.setMarker(mode === 'versus' ? 0xd8343a : null);
    game.mode = mode;
    controls.setMode(mode === 'versus' ? 'versus' : 'solo');
    document.body.classList.toggle('versus', mode === 'versus');
    if (mode === 'versus') {
      opponentBrain = null; // le joueur 2 est un humain
      hud.setNames(c1.name, c2.name, ['J1', 'J2']);
    } else if (mode === 'training') {
      opponentBrain = createSparring();
      hud.setNames(c1.name, `${c2.name} · entraînement`);
    } else {
      opponentBrain = createBot(level);
      hud.setNames(c1.name, `${c2.name} · ${roundName ?? opponentBrain.label}`);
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
    controls.setMode('solo');
    document.body.classList.remove('versus');
    match.stop();
    projectiles.length = 0;
    effects.clear();
    props.clear();
    document.body.classList.remove('super-flash');
    hud.clearMessages();
    resetFighter(player, SPAWNS[0]);
    resetFighter(rival, SPAWNS[1]);
  },
  onPreviewArena(id) {
    view.setArena(id);
  },
  onPreviewCharacter(id) {
    if (id !== player.char.id) {
      setCharacter(player, getCharacter(id));
      playerView.setCharacter(player.char);
    }
  },
  canPause: () => game.inMatch && match.state.phase !== 'matchOver',
  sound,
  gamepadNames: () => controls.gamepadNames(),
  portraits: createPortraits(CHARACTERS),
  propsSetting,
});

// Touche H : afficher / cacher les zones de frappe (pratique pour régler les coups).
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyH' && !e.repeat) game.showHitboxes = !game.showHitboxes;
});

// Réaction à un coup : annonce, effets visuels, son, tremblement, vibration.
function announce(event, attackerSide) {
  const defenderSide = 1 - attackerSide;
  const playerInvolved = attackerSide === 0 || defenderSide === 0;
  const { point, dir } = event;

  // Contre : c'est le défenseur qui a riposté
  if (event.type === 'counter') {
    hud.callout(defenderSide, 'CONTRE !');
    effects.play('parry', point, dir);
    effects.play('heavy', point, dir);
    sound.play('parry');
    sound.play('heavy');
    view.shake(0.4);
    flashScreen();
    if (playerInvolved) vibrate(50);
    if (fighters[attackerSide].health <= 0) {
      game.slowmo = 60;
      game.koTarget = fighters[attackerSide];
    }
    return;
  }

  if (event.type === 'parry') hud.callout(defenderSide, 'PARADE !');
  else if (event.type === 'guardbreak') hud.callout(attackerSide, 'GARDE CASSÉE !');
  else if (event.combo >= 2) hud.callout(attackerSide, `${event.combo} COUPS${event.combo >= 3 ? ' !' : ''}`);

  switch (event.type) {
    case 'hit':
      effects.play(event.heavy ? 'heavy' : 'hit', point, dir);
      sound.play(event.heavy ? 'heavy' : 'hit');
      view.shake(event.heavy ? 0.35 : 0.12);
      if (playerInvolved) vibrate(event.heavy ? 40 : 15);
      break;
    case 'block':
      effects.play('block', point, dir);
      sound.play('block');
      view.shake(0.05);
      break;
    case 'parry':
      effects.play('parry', point, dir);
      sound.play('parry');
      view.shake(0.2);
      flashScreen();
      if (playerInvolved) vibrate(30);
      break;
    case 'guardbreak':
      effects.play('heavy', point, dir);
      sound.play('guardbreak');
      view.shake(0.35);
      if (playerInvolved) vibrate(50);
      break;
    case 'armor':
      effects.play('block', point, dir);
      sound.play('armor');
      view.shake(0.08);
      break;
    case 'ko':
      effects.play('ko', point, dir);
      sound.play('ko');
      view.shake(0.7);
      flashScreen(true);
      vibrate(150);
      game.slowmo = 60;
      game.koTarget = fighters[defenderSide];
      break;
  }
}

// Sons et poussière liés aux mouvements (coups qui partent, sauts, atterrissages...).
function watchMovement(f, side) {
  const w = watch[side];
  // Un coup vient de partir
  if (f.state === 'attack' && f.attack !== w.attack) {
    const anim = f.attack.move.anim;
    if (anim === 'shout') sound.play('shout');
    else if (anim === 'flash') sound.play('shutter');
    else if (anim !== 'slam') sound.play(anim === 'punch' ? 'whoosh' : 'whooshHeavy');
  }
  w.attack = f.state === 'attack' ? f.attack : null;

  if (f.state === 'attack') {
    const move = f.attack.move;
    // Onde de choc : au moment où le perso frappe le sol
    if (move.anim === 'slam' && f.stateFrame === move.startup + 1) {
      sound.play('slam');
      effects.play('slam', f.pos.x, f.pos.z, move.radius);
      view.shake(0.6);
    }
    // Poussière pendant les élans
    const dash = move.dash;
    if (dash && f.onGround && f.stateFrame >= dash.from && f.stateFrame <= dash.to && f.stateFrame % 3 === 0) {
      effects.play('land', f.pos.x, f.pos.z);
    }
  }

  // Téléportation : nuage de poussière au départ et à l'arrivée
  if (f.teleported) {
    effects.play('slam', f.teleported.from.x, f.teleported.from.z, 0.7);
    effects.play('superAura', f.teleported.to.x, f.teleported.to.z);
    sound.play('whooshHeavy');
    f.teleported = null;
  }

  // Saut
  if (w.onGround && !f.onGround && f.vel.y > 5 && f.state === 'free') sound.play('jump');
  // Atterrissage
  if (!w.onGround && f.onGround) {
    if (f.state === 'knockdown' || f.state === 'ko') {
      sound.play('fall');
      effects.play('slam', f.pos.x, f.pos.z, 0.8);
      view.shake(0.15);
    } else {
      sound.play('land');
      effects.play('land', f.pos.x, f.pos.z);
    }
  }
  w.onGround = f.onGround;
}

function update(dt) {
  // Toujours lire les commandes (pour vider les appuis et piloter les menus à la manette).
  const [p1Raw, p2Raw] = controls.read({ menuOpen: menus.open });
  if (game.paused) {
    fighters.forEach(freezeFighter);
    return;
  }

  const fighting = match.fighting && !menus.open;
  const playerInput = fighting ? p1Raw : NO_INPUT;
  let rivalInput = NO_INPUT;
  if (fighting) rivalInput = game.mode === 'versus' ? p2Raw : opponentBrain.think(rival, player, projectiles, props.state);

  // Micro-pause à l'impact / arrêt sur image d'un super : tout est figé.
  // Ralenti après un K.O. : le jeu n'avance qu'une frame sur trois.
  const frozen =
    game.superFreeze > 0 || game.hitstop > 0 || (game.slowmo > 0 && game.slowmo-- % 3 !== 0);
  bufferInput(player, playerInput, dt, frozen);
  bufferInput(rival, rivalInput, dt, frozen);

  if (frozen) {
    if (game.superFreeze > 0) {
      if (--game.superFreeze === 0) {
        document.body.classList.remove('super-flash');
        game.superUser = null;
      }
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
  fighters.forEach(watchMovement);

  fighters.forEach((f, side) => {
    // Ondes lancées ce tour-ci
    if (f.pendingProjectile) {
      projectiles.push(...spawnProjectile(f, f.pendingProjectile, projectiles));
      f.pendingProjectile = null;
    }
    // Lancement d'un super : arrêt sur image + nom du super à l'écran
    if (f.superStarted) {
      f.superStarted = false;
      game.superFreeze = 32;
      game.superUser = f;
      document.body.classList.add('super-flash');
      sound.play('super');
      effects.play('superAura', f.pos.x, f.pos.z);
      view.shake(0.15);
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
  // Objets et dangers de l'arène
  for (const e of props.update(fighters, projectiles, fighting)) {
    switch (e.type) {
      case 'crateHit':
        effects.play('land', e.x, e.z);
        sound.play('armor');
        break;
      case 'crateBreak':
        effects.play('slam', e.x, e.z, 0.9);
        sound.play('guardbreak');
        view.shake(0.12);
        break;
      case 'pickup':
        effects.play('superAura', e.x, e.z);
        sound.play('parry');
        hud.callout(fighters.indexOf(e.fighter), PICKUPS[e.kind].label);
        break;
      case 'hazardWarn':
        sound.play('tick');
        break;
      case 'hazardImpact':
        effects.play('slam', e.x, e.z, e.radius);
        sound.play('slam');
        view.shake(0.3);
        break;
      case 'hazardHit':
        effects.play('heavy', e.event.point, e.event.dir);
        if (e.event.type === 'ko') announce(e.event, 1 - fighters.indexOf(e.fighter));
        break;
    }
  }
  game.hitstop = hitstop;

  match.update(player, rival);
}

let lastRender = performance.now();

function render(alpha) {
  const now = performance.now();
  const dt = Math.min((now - lastRender) / 1000, 0.1);
  lastRender = now;

  // Fin de manche : le gagnant fait sa danse de victoire.
  const roundDone = game.inMatch && ['roundOver', 'matchOver'].includes(match.state.phase) && game.slowmo === 0;
  playerView.update(player, alpha, game.showHitboxes ? getHitbox(player) : null, {
    celebrate: roundDone && player.health > rival.health,
  });
  rivalView.update(rival, alpha, game.showHitboxes ? getHitbox(rival) : null, {
    celebrate: roundDone && rival.health > player.health,
  });

  if (game.inMatch) {
    if (game.superUser) {
      // Lancement d'un super : la caméra se rapproche de celui qui le lance.
      view.followCamera(game.superUser.pos, dt * 2, 0.6);
    } else if (game.slowmo > 0 && game.koTarget) {
      // K.O. : la caméra suit le perso qui tombe, un peu plus près.
      view.followCamera(game.koTarget.pos, dt, 0.8);
    } else {
      // Normal : on vise le milieu des deux combattants, et on recule s'ils sont loin.
      const dist = Math.hypot(player.pos.x - rival.pos.x, player.pos.z - rival.pos.z);
      const zoom = Math.max(0.9, Math.min(1.25, 0.9 + (dist - 3) * 0.05));
      const middle = { x: (player.pos.x + rival.pos.x) / 2, z: (player.pos.z + rival.pos.z) / 2 };
      view.followCamera(middle, dt, zoom);
    }
  } else {
    view.orbitCamera(dt); // menus : la caméra tourne autour de l'arène
  }
  projectileView.update(projectiles, alpha);
  effects.update(dt, view.camera);
  propsView.update(props.state, now / 1000);
  hud.setHealth(player.health / MAX_HEALTH, rival.health / MAX_HEALTH);
  fighters.forEach((f, side) => hud.setMeters(side, f.special, f.superMeter / METERS.superMax));
  controls.setReady({ special: player.special >= 1, superReady: player.superMeter >= METERS.superMax });
  view.render();
}

startLoop({ update, render });

// Pour les tests depuis la console du navigateur.
window.__game = { player, rival, game, match, menus, sound, effects, view, controls, props };
