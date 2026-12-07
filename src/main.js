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
import { COUNTER, METERS, STAMINA } from './fighters/moves.js';
import {
  resolveExchange,
  separateFighters,
  getHitbox,
  spawnProjectile,
  updateProjectiles,
  dodgeCue,
} from './game/combat.js';
import { createMatch } from './game/match.js';
import { createSparring } from './ai/sparring.js';
import { createBot, DIFFICULTIES } from './ai/bot.js';
import { createScene } from './render/scene.js';
import { createFighterView } from './render/fighterView.js';
import { TV_YAW, controlYaw, screenToWorld } from './render/cameraMath.js';
import { createProjectileView } from './render/projectileView.js';
import { createPropsView } from './render/propsView.js';
import { createProps, PICKUPS } from './game/props.js';
import { createEffects } from './render/effects.js';
import { createPortraits } from './render/portraits.js';
import { createMenuStage, STAGE_ARENA } from './render/menuStage.js';
import { CHARACTERS } from './fighters/characters.js';
import { createSound } from './audio/sound.js';
import { createHud } from './ui/hud.js';
import { createCoach } from './ui/coach.js';
import { createMenus } from './ui/menus.js';
import { applyCarnivalUi } from './ui/carnival.js';
import { setupFullscreen } from './ui/fullscreen.js';
import { createSettings } from './ui/settings.js';
import { createPlaytest } from './dev/playtest.js';
import { ARENAS, randomArena } from './render/arenas.js';
import { createOnline, normalizeCode } from './net/online.js';
import { niveauQuiCompte, envoyerMatch, hasard, VOIX } from './net/classement.js';
import {
  serializeFighter,
  applyFighter,
  serializeProjectiles,
  applyProjectiles,
  serializeProps,
  applyProps,
  serializeInput,
  parseInput,
} from './net/sync.js';

// Version en ligne : on installe le « service worker » (jeu installable, marche sans connexion).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// Pas de menu « clic droit / appui long » sur le jeu.
window.addEventListener('contextmenu', (e) => e.preventDefault());
setupFullscreen();
applyCarnivalUi(); // interface en carton peint (style carnaval)

const view = createScene(document.getElementById('game'));
view.setArena(STAGE_ARENA); // (l'écran titre se passe sur le Plateau Télé)
const controls = createInput();
const hud = createHud();
const coach = createCoach(); // conseils du mode Entraînement
const playtest = createPlaytest(); // mode test (seulement avec ?test dans l'adresse)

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

// Réglages du joueur (volume, qualité graphique)
const settings = createSettings({
  onVolume: (v) => sound.setVolume(v),
  onQuality: (q) => view.setQuality(q),
});
sound.setVolume(settings.volume);
view.setQuality(settings.effectiveQuality);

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
  dodgePressed: false,
  punchPressed: false,
  punchHeld: false,
  kickPressed: false,
  kickHeld: false,
  guardHeld: false,
  confirmPressed: false,
};

const game = {
  hitstop: 0, // frames de micro-pause restantes (tout est figé à l'impact)
  superFreeze: 0, // arrêt sur image au lancement d'un super
  slowmo: 0, // ralenti après un K.O. ou une esquive parfaite
  paused: false,
  inMatch: false,
  showHitboxes: false,
  mode: 'cpu', // 'cpu', 'training' ou 'versus' (2 joueurs)
  arena: 'hemicycle',
  superUser: null, // qui lance son super (la caméra se rapproche de lui)
  koTarget: null, // qui vient d'être mis K.O. (la caméra le suit pendant le ralenti)
  cueSound: false, // petit son au bon moment pour esquiver (Entraînement et Stagiaire)
  cueOpen: false, // le bon moment avait-il déjà commencé ? (pour ne jouer le son qu'une fois)
  localSide: 0, // côté du joueur de cet appareil (en ligne, l'invité joue à droite = 1)
  matchKey: null, // en ligne : numéro du match, le même chez les deux joueurs (classement)
};
let nextProjectileId = 1;

// --- En ligne : l'hôte enregistre tout ce qui doit être rejoué chez l'invité ---
const netEvents = [];
const isHost = () => game.mode === 'online' && online.role === 'host';
const isGuest = () => game.mode === 'online' && online.role === 'guest';
function emit(kind, data) {
  if (isHost()) netEvents.push([kind, data]);
}
// Version « transportable » d'un événement de coup (sans références d'objets)
function slimEvent(e) {
  return {
    type: e.type, combo: e.combo, heavy: e.heavy, point: e.point, dir: e.dir,
    perfect: e.perfect, counter: e.counter, counterHit: e.counterHit,
  };
}

// Affichage piloté par le match (chrono, manches, messages), recopié chez l'invité
let lastEmittedTimer = null;
const matchHud = {
  setTimer(sec) {
    hud.setTimer(sec);
    if (sec !== lastEmittedTimer) {
      lastEmittedTimer = sec;
      emit('hud', ['setTimer', [sec]]);
    }
  },
  setRounds(wins, toWin) {
    hud.setRounds(wins, toWin);
    emit('hud', ['setRounds', [wins, toWin]]);
  },
  showMessage(text, ms) {
    hud.showMessage(text, ms);
    emit('hud', ['showMessage', [text, ms]]);
  },
};

// Ce qu'on surveille d'une frame à l'autre pour déclencher sons et poussière.
const watch = fighters.map(() => ({ onGround: true, attack: null, dodgeFrame: -1, exhausted: false, pant: 0, feints: 0 }));

const match = createMatch({
  hud: matchHud,
  onRoundStart() {
    emit('roundStart', 0);
    view.resetShoulder();
    resetFighter(player, SPAWNS[0]);
    resetFighter(rival, SPAWNS[1]);
    projectiles.length = 0;
    effects.clear();
    // (pas d'objets ni de dangers à l'entraînement : on se concentre sur les esquives)
    props.reset(game.arena, propsSetting.enabled && game.mode !== 'training', fighters);
    game.hitstop = 0;
    game.slowmo = 0;
    game.superFreeze = 0;
    game.superUser = null;
    game.koTarget = null;
  },
  onMatchOver(winner) {
    playtest.matchOver(winner);
    if (game.mode !== 'online') countVotes(winner);
    if (game.mode === 'online') {
      emit('matchOver', winner);
      onlineMatchOver(winner);
      return;
    }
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
  sfx: (name) => {
    sound.play(name);
    emit('sfx', name);
  },
});

// Fin d'un match en ligne (chez l'hôte comme chez l'invité)
function onlineMatchOver(winner) {
  const won = winner === game.localSide;
  sound.play(won ? 'victory' : 'defeat');
  menus.showResult(winner === -1 ? 'MATCH NUL' : won ? 'VICTOIRE !' : 'DÉFAITE…');
  countVotes(winner);
}

// --- Classement mondial : un vrai match gagné rapporte des voix au perso joué ---
// (Député 1, Président 2, en ligne 3 ; la défaite est comptée sans voix, pour le % de victoires)
let voteSeq = 0; // (une réponse lente du serveur ne doit pas s'afficher sur le match suivant)
function countVotes(winner) {
  const seq = ++voteSeq;
  const niveau = niveauQuiCompte(game.mode, opponentBrain?.level);
  const me = game.localSide === 0 ? player : rival;
  const them = game.localSide === 0 ? rival : player;
  if (winner === -1) return menus.showVotes(null); // match nul : rien
  if (!niveau) {
    // Contre le Stagiaire : on explique comment gagner des voix (seulement en solo)
    const hint = winner === 0 && game.mode === 'cpu' && niveauQuiCompte('cpu', 'medium');
    return menus.showVotes(hint ? { etat: 'astuce' } : null);
  }
  if (niveau === 'online' && !game.matchKey) return menus.showVotes(null);
  const gagne = winner === game.localSide;
  const info = { perso: me.char.id, nom: me.char.name, gagne, voix: gagne ? VOIX[niveau] : 0 };
  menus.showVotes({ ...info, etat: 'envoi' });
  envoyerMatch({ perso: me.char.id, adversaire: them.char.id, niveau, gagne, cle: niveau === 'online' ? game.matchKey : undefined })
    .then((r) => seq === voteSeq && menus.showVotes({ ...info, ...r }));
}

// Le plateau de l'écran titre : un seul perso (le perso « du moment »), les combattants sont cachés.
const stage = createMenuStage(view);
function setStage(on) {
  if (on) stage.enter();
  else stage.leave();
  playerView.setVisible(!on);
  rivalView.setVisible(!on);
}

const startParams = new URLSearchParams(location.search);
const menus = createMenus({
  // Lance un match avec les réglages choisis dans les menus.
  onStart({ mode, level, p1, p2, arena, roundName, cle }) {
    const c1 = getCharacter(p1);
    const c2 = getCharacter(p2);
    setCharacter(player, c1);
    setCharacter(rival, c2);
    view.setArena(arena);
    game.arena = arena;
    playerView.setCharacter(c1);
    // Même perso des deux côtés (possible à 2 joueurs) : on fonce la couleur du joueur 2.
    rivalView.setCharacter(c2, { suitShift: c1.id === c2.id ? -0.12 : 0 });
    const twoHumans = mode === 'versus' || mode === 'online';
    playerView.setMarker(twoHumans ? 0x3b6fd8 : null);
    rivalView.setMarker(twoHumans ? 0xd8343a : null);
    game.mode = mode;
    game.localSide = mode === 'online' && online.role === 'guest' ? 1 : 0;
    game.matchKey = mode === 'online' && typeof cle === 'string' && /^[a-z0-9]{8,40}$/.test(cle) ? cle : null;
    controls.setMode(mode === 'versus' ? 'versus' : 'solo');
    document.body.classList.toggle('versus', mode === 'versus');
    document.body.classList.toggle('online', mode === 'online');
    if (mode === 'online') {
      opponentBrain = null; // l'adversaire est un humain, à distance
      hud.setNames(c1.name, c2.name, game.localSide === 0 ? ['TOI', 'EN LIGNE'] : ['EN LIGNE', 'TOI']);
    } else if (mode === 'versus') {
      opponentBrain = null; // le joueur 2 est un humain
      hud.setNames(c1.name, c2.name, ['J1', 'J2']);
    } else if (mode === 'training') {
      opponentBrain = createSparring({ heaviesOnly: () => coach.heaviesOnly, feintChance: () => coach.feintChance });
      hud.setNames(c1.name, `${c2.name} · entraînement`);
    } else {
      opponentBrain = createBot(level);
      hud.setNames(c1.name, `${c2.name} · ${roundName ?? opponentBrain.label}`);
    }
    player.heavyDelay = 0;
    rival.heavyDelay = opponentBrain?.heavyDelay ?? 0;
    game.cueSound = mode === 'training' || !!DIFFICULTIES[opponentBrain?.level]?.cueSound;
    game.cueOpen = false;
    match.state.endless = mode === 'training';
    coach.setEnabled(mode === 'training');
    document.body.classList.toggle('training', mode === 'training');
    game.paused = false;
    game.inMatch = true;
    playtest.startMatch({ mode, level: mode === 'training' ? null : opponentBrain?.level ?? level, p1, p2, arena }, player, rival, {
      camera: mode === 'versus' ? 'tele' : settings.camera,
      quality: settings.effectiveQuality,
      gamepads: controls.gamepadNames(),
    });
    if (isGuest()) {
      // L'invité ne fait pas tourner le match : il affiche ce que l'hôte envoie.
      resetFighter(player, SPAWNS[0]);
      resetFighter(rival, SPAWNS[1]);
      projectiles.length = 0;
      snapshotQueue.length = 0;
      lastSnapshotAt = performance.now();
      Object.assign(match.state, { phase: 'intro', wins: [0, 0], round: 1 });
    } else {
      guestInputs.length = 0;
      lastEmittedTimer = null;
      match.restart();
    }
  },
  onPause() {
    if (game.mode !== 'online') game.paused = true; // en ligne, le combat continue
  },
  onResume() {
    game.paused = false;
  },
  onQuit() {
    playtest.quit();
    game.paused = false;
    game.inMatch = false;
    controls.setMode('solo');
    document.body.classList.remove('versus', 'online', 'training');
    coach.setEnabled(false);
    lagBanner.classList.remove('show');
    if (online.role) {
      online.send({ t: 'bye' }); // on prévient l'autre joueur
      online.close(); // quitter = quitter le salon
    }
    game.mode = 'cpu';
    game.localSide = 0;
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
  portraits: createPortraits(CHARACTERS, (id, image) => menus.setPortrait(id, image)),
  propsSetting,
  // En ligne
  onlineHost: () => hostRoom(),
  onlineJoin: (code) => joinRoom(code),
  onlinePick: (id) => onlinePick(id),
  onlineRematch: () => onlineRematch(),
  onlineReselect: () => onlineReselect(),
  settings,
  stage,
  onStage: setStage,
  // pas de dévoilement des résultats en arrivant par un lien d'invitation, ni en mode test
  weeklyReveal: !startParams.has('salon') && !startParams.has('test'),
});

// Caméra épaule : seulement quand on joue seul sur l'écran (solo ou en ligne).
const usesShoulder = () => game.inMatch && game.mode !== 'versus' && settings.camera === 'epaule';

// Touche C : changer de caméra en plein combat.
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyC' || e.repeat || !game.inMatch || game.mode === 'versus' || menus.open) return;
  settings.cycleCamera();
  hud.callout(game.localSide, `Caméra : ${settings.cameraLabel}`);
});

// Avec la caméra épaule, les directions suivent la caméra : haut = vers l'adversaire,
// gauche / droite = tourner autour de lui. Le reste du jeu n'a rien à savoir.
function inputYaw() {
  if (!usesShoulder()) return TV_YAW;
  return controlYaw(view.yaw, fighters[game.localSide].pos, fighters[1 - game.localSide].pos);
}
function followView(input) {
  if (!usesShoulder() || (!input.moveX && !input.moveZ)) return input;
  const { x, z } = screenToWorld(input.moveX, input.moveZ, inputYaw());
  return { ...input, moveX: x, moveZ: z };
}

// Touche H : afficher / cacher les zones de frappe (pratique pour régler les coups).
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyH' && !e.repeat) game.showHitboxes = !game.showHitboxes;
});

// Réaction à un coup : annonce, effets visuels, son, tremblement, vibration.
function announce(event, attackerSide) {
  emit('announce', [slimEvent(event), attackerSide]);
  const defenderSide = 1 - attackerSide;
  const playerInvolved = attackerSide === game.localSide || defenderSide === game.localSide;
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

  // Esquive réussie
  if (event.type === 'dodge') {
    hud.callout(defenderSide, event.perfect ? 'ESQUIVE PARFAITE !' : event.counter ? 'ESQUIVÉ ! À TOI !' : 'ESQUIVÉ');
    effects.play(event.perfect ? 'perfectDodge' : 'dodge', point, dir);
    sound.play(event.perfect ? 'perfectDodge' : 'dodged');
    if (event.perfect) {
      game.slowmo = Math.max(game.slowmo, COUNTER.slowmo);
      if (defenderSide === game.localSide) vibrate(25);
    }
    return;
  }

  if (event.type === 'parry') hud.callout(defenderSide, event.counter ? 'PARADE ! À TOI !' : 'PARADE !');
  else if (event.type === 'guardbreak') hud.callout(attackerSide, 'GARDE CASSÉE !');
  else if (event.counterHit) hud.callout(attackerSide, 'CONTRE !');
  else if (event.combo >= 2) hud.callout(attackerSide, `${event.combo} COUPS${event.combo >= 3 ? ' !' : ''}`);

  switch (event.type) {
    case 'hit':
      effects.play(event.heavy ? 'heavy' : 'hit', point, dir);
      sound.play(event.heavy ? 'heavy' : 'hit');
      view.shake(event.heavy ? 0.35 : 0.12);
      if (defenderSide === game.localSide) view.kick(-(fighters[defenderSide].react?.side ?? 0) * (event.heavy ? 0.09 : 0.04));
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

function teleportEffect({ from, to }) {
  effects.play('slam', from.x, from.z, 0.7);
  effects.play('superAura', to.x, to.z);
  sound.play('whooshHeavy');
}

// Lancement d'un super : arrêt sur image + nom du super à l'écran
function superStart(side) {
  const f = fighters[side];
  game.superUser = f;
  document.body.classList.add('super-flash');
  sound.play('super');
  effects.play('superAura', f.pos.x, f.pos.z);
  view.shake(0.15);
  hud.showMessage(f.char.super.name.toUpperCase(), 1100);
  hud.callout(side, 'SUPER !');
}

// Objets et dangers de l'arène : effets et sons. replay = rejoué chez l'invité.
function handlePropEvent(e, replay = false) {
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
      if (PICKUPS[e.kind]) hud.callout(e.fi === 1 ? 1 : 0, PICKUPS[e.kind].label);
      break;
    case 'hazardWarn':
      sound.play('tick');
      break;
    case 'hazardCharge':
      sound.play(e.kind === 'train' ? 'metro' : 'moo');
      view.shake(e.kind === 'train' ? 0.3 : 0.15);
      break;
    case 'hazardFlash':
      effects.play('flash', e.x, e.z, e.radius);
      sound.play('paparazzi');
      view.shake(0.1);
      break;
    case 'flashBlocked':
      hud.callout(e.fi === 1 ? 1 : 0, 'PAS DE PHOTO !');
      break;
    case 'hazardImpact':
      effects.play('slam', e.x, e.z, e.radius);
      sound.play('slam');
      view.shake(0.3);
      break;
    case 'hazardHit':
      if (e.event?.point) effects.play('heavy', e.event.point, e.event.dir);
      // (chez l'invité, l'annonce du K.O. arrive dans son propre message)
      if (!replay && e.event?.type === 'ko') announce(e.event, 1 - e.fi);
      break;
  }
}

// Sons et poussière liés aux mouvements (coups qui partent, sauts, atterrissages...).
function watchMovement(f, side) {
  const w = watch[side];
  // Un coup vient de partir (on attend de savoir s'il est rapide ou fort)
  const started = f.state === 'attack' && !f.attack.charging ? f.attack : null;
  if (started && started !== w.attack) {
    const { anim, isHeavy } = started.move;
    if (isHeavy) sound.play('windup'); // il arme son coup : attention !
    else if (anim === 'shout') sound.play('shout');
    else if (anim === 'flash') sound.play('shutter');
    else if (anim !== 'slam') sound.play(anim === 'punch' ? 'whoosh' : 'whooshHeavy');
  }
  w.attack = started;

  // Une esquive commence
  const dodgeFrame = f.state === 'dodge' ? f.stateFrame : -1;
  if (dodgeFrame >= 0 && (w.dodgeFrame < 0 || dodgeFrame < w.dodgeFrame)) {
    sound.play('dodge');
    effects.play('land', f.pos.x, f.pos.z);
  }
  w.dodgeFrame = dodgeFrame;

  // À bout de souffle : il halète (un souffle toutes les 0,75 s)
  if (f.exhausted && !w.exhausted && f.state !== 'ko') hud.callout(side, 'À BOUT DE SOUFFLE');
  w.exhausted = f.exhausted;
  w.pant = f.exhausted && f.state !== 'ko' ? w.pant + 1 : 0;
  if (w.pant % 45 === 20) sound.play('pant');

  // Feinte : le message n'apparaît que si l'adversaire s'est fait avoir
  if (f.feints > w.feints) {
    sound.play('feint');
    if (fighters[1 - side].state === 'dodge') hud.callout(side, 'FEINTE !');
    coach.onFeint(side);
  }
  w.feints = f.feints;

  if (f.state === 'attack') {
    const move = f.attack.move;
    // Coup fort : le « fouit » arrive quand le coup part vraiment
    if (move.isHeavy && f.stateFrame === move.startup) sound.play('whooshHeavy');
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
    teleportEffect(f.teleported);
    emit('teleport', f.teleported);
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
  const [p1Screen, p2Raw] = controls.read({ menuOpen: menus.open });
  const p1Raw = followView(p1Screen);
  if (isGuest()) {
    guestUpdate(p1Raw);
    return;
  }
  simulate(dt, p1Raw, p2Raw);
  if (isHost() && game.inMatch) sendSnapshot();
}

// Fait avancer le combat d'un pas (en solo, à 2, ou chez l'hôte en ligne).
function simulate(dt, p1Raw, p2Raw) {
  if (game.paused) {
    fighters.forEach(freezeFighter);
    return;
  }

  // En ligne, le combat continue même si un menu est ouvert (pas de pause à distance).
  const fighting = match.fighting && (game.mode === 'online' || !menus.open);
  const playerInput = fighting && !menus.open ? p1Raw : NO_INPUT;
  let rivalInput = NO_INPUT;
  if (fighting) {
    if (game.mode === 'versus') rivalInput = p2Raw;
    else if (game.mode === 'online') rivalInput = takeGuestInput();
    else rivalInput = opponentBrain.think(rival, player, projectiles, props.state);
  }

  // Micro-pause à l'impact / arrêt sur image d'un super : tout est figé.
  // Ralenti après un K.O. : le jeu n'avance qu'une frame sur trois.
  const frozen =
    game.superFreeze > 0 || game.hitstop > 0 || (game.slowmo > 0 && game.slowmo-- % 3 !== 0);
  // Entraînement : le coach suit le joueur (même pendant une micro-pause)
  if (game.mode === 'training' && fighting) {
    coach.step(player, rival, playerInput.dodgePressed, inputYaw());
    rival.heavyDelay = coach.heavyDelay;
    playtest.trainingLevel(coach.level);
  }
  // Petit son quand c'est le moment d'esquiver
  const cueOpen = game.cueSound && player.state !== 'dodge' && !!dodgeCue(player, rival)?.open;
  if (cueOpen && !game.cueOpen) sound.play('now');
  game.cueOpen = cueOpen;

  bufferInput(player, playerInput, dt, frozen);
  bufferInput(rival, rivalInput, dt, frozen);
  if (game.mode !== 'online' && game.mode !== 'versus') playtest.frame(player, rival, playerInput, frozen, match);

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
  // Entraînement : la vie remonte toute seule au bout de 1,5 s sans être touché
  if (game.mode === 'training') {
    for (const f of fighters) if (f.sinceHit > 90 && f.state !== 'ko') f.health = Math.min(MAX_HEALTH, f.health + 1);
  }
  separateFighters(player, rival);
  fighters.forEach(watchMovement);

  fighters.forEach((f, side) => {
    // Ondes lancées ce tour-ci
    if (f.pendingProjectile) {
      const specKey = f.attack?.name === 'super' ? 'super' : 'special';
      for (const p of spawnProjectile(f, f.pendingProjectile, projectiles)) {
        p.id = nextProjectileId++;
        p.specKey = specKey;
        projectiles.push(p);
      }
      f.pendingProjectile = null;
    }
    // Lancement d'un super
    if (f.superStarted) {
      f.superStarted = false;
      game.superFreeze = 32;
      superStart(side);
      emit('super', side);
    }
  });

  // Les deux peuvent se toucher en même temps (coups simultanés).
  const rivalMove = rival.attack?.move; // (pour le coach : le coup peut s'arrêter à l'impact)
  const [e1, e2] = resolveExchange(player, rival);
  playtest.contact(e1, e2, player);
  if (e1) {
    announce(e1, 0);
    if (e1.type === 'armor' && rivalMove?.isHeavy) coach.onArmor();
  }
  if (e2) {
    announce(e2, 1);
    coach.onEvent(e2, rivalMove);
  }
  let hitstop = Math.max(e1?.hitstop ?? 0, e2?.hitstop ?? 0);

  // Ondes en vol
  for (const { event, attacker } of updateProjectiles(projectiles, fighters, dt)) {
    announce(event, attacker === player ? 0 : 1);
    playtest.projectileHit(event, attacker === rival);
    hitstop = Math.max(hitstop, event.hitstop);
  }
  // Objets et dangers de l'arène
  for (const raw of props.update(fighters, projectiles, fighting)) {
    const e = {
      type: raw.type,
      x: raw.x,
      z: raw.z,
      radius: raw.radius,
      kind: raw.kind,
      fi: raw.fighter ? fighters.indexOf(raw.fighter) : -1,
      event: raw.event ? slimEvent(raw.event) : undefined,
    };
    handlePropEvent(e);
    emit('prop', e);
  }
  game.hitstop = hitstop;

  match.update(player, rival);
}

// ===================== EN LIGNE =====================

const snapshotQueue = []; // photos reçues de l'hôte (chez l'invité)
const guestInputs = []; // commandes reçues de l'invité (chez l'hôte)
let lastGuestInput = { ...NO_INPUT };
let framesWithoutGuestInput = 0;
let lastSnapshotAt = 0; // (chez l'invité) pour afficher « Connexion lente… »
const lagBanner = document.getElementById('net-lag');
const lobby = { myPick: null, theirPick: null, myRematch: false, theirRematch: false };

// Chez l'hôte : commandes de l'invité pour ce pas de jeu.
// (on additionne les appuis reçus, et on garde la dernière direction)
function takeGuestInput() {
  if (guestInputs.length === 0) {
    // Plus de nouvelles de l'invité depuis 15 frames : on considère qu'il a tout lâché
    // (sinon son perso continuerait de marcher tout seul).
    if (++framesWithoutGuestInput > 15) lastGuestInput = { ...NO_INPUT };
    return { ...lastGuestInput, jumpPressed: false, dodgePressed: false, punchPressed: false, kickPressed: false, specialPressed: false, superPressed: false };
  }
  framesWithoutGuestInput = 0;
  const merged = { ...guestInputs[guestInputs.length - 1] };
  for (const i of guestInputs) {
    for (const k of ['jumpPressed', 'dodgePressed', 'punchPressed', 'kickPressed', 'specialPressed', 'superPressed']) merged[k] = merged[k] || i[k];
  }
  guestInputs.length = 0;
  lastGuestInput = merged;
  return merged;
}

// Chez l'hôte : envoie la photo du combat.
function sendSnapshot() {
  online.send({
    t: 's',
    f: fighters.map(serializeFighter),
    p: serializeProjectiles(projectiles, fighters),
    pr: serializeProps(props.state),
    g: [game.hitstop, game.superFreeze, game.slowmo, fighters.indexOf(game.superUser), fighters.indexOf(game.koTarget)],
    m: [match.state.phase, match.state.timer, match.state.round, match.state.wins],
    ev: netEvents.splice(0),
  });
}

const PHASES = new Set(['waiting', 'intro', 'fight', 'roundOver', 'matchOver']);
const HUD_METHODS = new Set(['setTimer', 'setRounds', 'showMessage']);
const EVENT_TYPES = new Set(['hit', 'block', 'parry', 'guardbreak', 'armor', 'ko', 'counter', 'dodge']);

// Chez l'invité : envoie ses commandes, puis affiche les photos reçues.
function guestUpdate(input) {
  if (game.inMatch) online.send({ t: 'in', i: serializeInput(menus.open ? NO_INPUT : input) });
  if (snapshotQueue.length) lastSnapshotAt = performance.now();
  while (snapshotQueue.length) applySnapshot(snapshotQueue.shift());
  // Rien reçu depuis 1 s pendant un combat : on prévient le joueur
  const lagging = game.inMatch && !menus.open && performance.now() - lastSnapshotAt > 1000;
  lagBanner.classList.toggle('show', lagging);
}

function applySnapshot(snap) {
  if (!Array.isArray(snap.f) || snap.f.length !== 2) return;
  applyFighter(player, snap.f[0]);
  applyFighter(rival, snap.f[1]);
  applyProjectiles(projectiles, snap.p, fighters);
  applyProps(props.state, snap.pr);
  if (Array.isArray(snap.g)) {
    [game.hitstop, game.superFreeze, game.slowmo] = snap.g.map((v) => (Number.isFinite(v) ? v : 0));
    game.superUser = fighters[snap.g[3]] ?? null;
    game.koTarget = fighters[snap.g[4]] ?? null;
    if (!game.superFreeze) document.body.classList.remove('super-flash');
  }
  if (Array.isArray(snap.m) && PHASES.has(snap.m[0])) {
    match.state.phase = snap.m[0];
    match.state.timer = Number(snap.m[1]) || 0;
    match.state.round = Number(snap.m[2]) || 1;
    if (Array.isArray(snap.m[3])) match.state.wins = snap.m[3].map((v) => Number(v) || 0);
  }
  fighters.forEach(watchMovement); // sons de pas, de saut, de coups...
  for (const ev of Array.isArray(snap.ev) ? snap.ev : []) replayEvent(ev);
}

// Chez l'invité : rejoue un événement envoyé par l'hôte.
function replayEvent([kind, data]) {
  switch (kind) {
    case 'announce': {
      const [e, side] = data || [];
      if (e && EVENT_TYPES.has(e.type) && (side === 0 || side === 1) && e.point && e.dir) announce(e, side);
      break;
    }
    case 'hud': {
      const [method, args] = data || [];
      if (HUD_METHODS.has(method) && Array.isArray(args)) hud[method](...args);
      break;
    }
    case 'sfx':
      if (typeof data === 'string') sound.play(data);
      break;
    case 'super':
      if (data === 0 || data === 1) superStart(data);
      break;
    case 'prop':
      if (data && typeof data.type === 'string') handlePropEvent(data, true);
      break;
    case 'teleport':
      if (data?.from && data?.to) teleportEffect(data);
      break;
    case 'roundStart':
      view.resetShoulder();
      effects.clear();
      projectiles.length = 0;
      break;
    case 'matchOver':
      if (data === -1 || data === 0 || data === 1) onlineMatchOver(data);
      break;
  }
}

// --- Salon ---
const online = createOnline({
  onConnected() {
    lastHeard = performance.now();
    Object.assign(lobby, { myPick: null, theirPick: null, myRematch: false, theirRematch: false });
    game.mode = 'online';
    menus.onlineConnected();
  },
  onMessage(m) {
    if (!m || typeof m !== 'object') return;
    lastHeard = performance.now();
    switch (m.t) {
      case 'bye': // l'autre joueur a fermé sa page ou quitté
        opponentLeft();
        break;
      case 's': // photo du combat (chez l'invité)
        if (online.role === 'guest') {
          snapshotQueue.push(m);
          if (snapshotQueue.length > 120) snapshotQueue.splice(0, snapshotQueue.length - 120);
        }
        break;
      case 'in': // commandes de l'invité (chez l'hôte)
        if (online.role === 'host') {
          guestInputs.push(parseInput(m.i));
          if (guestInputs.length > 30) guestInputs.shift();
        }
        break;
      case 'pick': // l'adversaire a choisi son combattant
        lobby.theirPick = getCharacter(m.id).id;
        menus.onlineOpponentPicked(getCharacter(m.id).name);
        maybeStartOnline();
        break;
      case 'start': // l'hôte lance le combat (chez l'invité)
        if (online.role === 'guest') {
          menus.startOnline({ mode: 'online', p1: getCharacter(m.p1).id, p2: getCharacter(m.p2).id, arena: randomArenaOr(m.arena), cle: m.cle });
        }
        break;
      case 'rematch':
        lobby.theirRematch = true;
        maybeRematch();
        break;
      case 'reselect':
        Object.assign(lobby, { myPick: null, theirPick: null, myRematch: false, theirRematch: false });
        menus.onlineSelect();
        break;
    }
  },
  onDisconnected() {
    opponentLeft();
  },
  onError(message) {
    menus.onlineError(message);
  },
});

// --- Signes de vie : on s'envoie un petit message chaque seconde ---
let lastHeard = 0;
function opponentLeft() {
  if (!online.role) return;
  online.close();
  stopOnlineMatch();
  menus.onlineError('L’adversaire s’est déconnecté.');
}
setInterval(() => {
  if (!online.connected) return;
  online.send({ t: 'ping' });
  // Plus de nouvelles depuis 6 s : l'autre est parti (page fermée, réseau coupé...)
  if (performance.now() - lastHeard > 6000) opponentLeft();
}, 1000);
// En fermant la page, on prévient l'autre joueur tout de suite.
window.addEventListener('pagehide', () => {
  if (online.connected) online.send({ t: 'bye' });
});

function randomArenaOr(id) {
  return ARENAS.some((a) => a.id === id) ? id : randomArena().id;
}

function stopOnlineMatch() {
  game.inMatch = false;
  lagBanner.classList.remove('show');
  match.stop();
  projectiles.length = 0;
  props.clear();
  document.body.classList.remove('super-flash');
}

function hostRoom() {
  menus.onlineStatus('Création du salon…');
  online
    .host()
    .then((code) => {
      const link = `${location.origin}${location.pathname}?salon=${code}`;
      menus.onlineWaiting(code, link);
    })
    .catch((err) => menus.onlineError(err.message));
}

function joinRoom(rawCode) {
  const code = normalizeCode(rawCode);
  if (code.length !== 5) {
    menus.onlineError('Le code du salon fait 5 caractères.');
    return;
  }
  menus.onlineStatus(`Connexion au salon ${code}…`);
  online.join(code).catch((err) => menus.onlineError(err.message));
}

function onlinePick(id) {
  lobby.myPick = getCharacter(id).id;
  online.send({ t: 'pick', id: lobby.myPick });
  maybeStartOnline();
}

// Chez l'hôte : quand les deux ont choisi, on lance le combat.
function maybeStartOnline() {
  if (online.role !== 'host' || !lobby.myPick || !lobby.theirPick) return;
  // (cle : numéro du match, envoyé par les deux joueurs au classement pour qu'il le confirme)
  const settings = { mode: 'online', p1: lobby.myPick, p2: lobby.theirPick, arena: randomArena().id, cle: hasard(16) };
  Object.assign(lobby, { myRematch: false, theirRematch: false });
  online.send({ t: 'start', ...settings });
  menus.startOnline(settings);
}

function onlineRematch() {
  lobby.myRematch = true;
  online.send({ t: 'rematch' });
  maybeRematch();
}

function maybeRematch() {
  if (lobby.myRematch && lobby.theirRematch) maybeStartOnline();
}

function onlineReselect() {
  Object.assign(lobby, { myPick: null, theirPick: null, myRematch: false, theirRematch: false });
  online.send({ t: 'reselect' });
  stopOnlineMatch();
}

// Lien d'invitation : ?salon=CODE dans l'adresse -> on rejoint directement.
const invite = new URLSearchParams(location.search).get('salon');
if (invite) {
  history.replaceState(null, '', location.pathname); // (pour ne pas rejoindre à nouveau en rechargeant)
  menus.openOnlineJoin(normalizeCode(invite));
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

  // Position affichée d'un combattant (entre deux pas de jeu : pas de saccade)
  const shown = (f) => ({ x: f.prevPos.x + (f.pos.x - f.prevPos.x) * alpha, z: f.prevPos.z + (f.pos.z - f.prevPos.z) * alpha });
  const over = usesShoulder()
    ? {
        me: shown(fighters[game.localSide]),
        opponent: shown(fighters[1 - game.localSide]),
        close: game.superUser ? 0.85 : game.slowmo > 0 ? 0.9 : 1,
      }
    : null;

  // Les deux combattants : la caméra télé monte quand l'un cache l'autre
  const pair = [shown(player), shown(rival)];
  if (game.inMatch) {
    if (game.superUser) {
      // Lancement d'un super : la caméra se rapproche de celui qui le lance.
      view.followCamera(game.superUser.pos, dt * 2, 0.75, over, pair);
    } else if (game.slowmo > 0 && game.koTarget) {
      // K.O. : la caméra suit le perso qui tombe, un peu plus près.
      view.followCamera(game.koTarget.pos, dt, 0.8, over, pair);
    } else {
      // Normal : on vise le milieu des deux combattants. De près, la caméra s'approche
      // (pour bien voir les coups venir) ; s'ils sont loin, elle recule.
      // Pendant le ralenti d'une esquive parfaite, elle s'approche encore.
      const dist = Math.hypot(player.pos.x - rival.pos.x, player.pos.z - rival.pos.z);
      const zoom = Math.max(0.66, Math.min(1.25, 0.66 + (dist - 1.5) * 0.09)) * (game.slowmo > 0 ? 0.85 : 1);
      const middle = { x: (player.pos.x + rival.pos.x) / 2, z: (player.pos.z + rival.pos.z) / 2 };
      view.followCamera(middle, dt, zoom, over, pair);
    }
  } else if (stage.active) {
    stage.update(dt); // écran titre : le perso du moment sur le plateau
  } else {
    view.orbitCamera(dt); // choix du perso et de l'arène : la caméra tourne autour de l'arène
  }
  projectileView.update(projectiles, alpha);
  effects.update(dt, view.camera);
  view.updateDecor(dt);
  propsView.update(props.state, now / 1000);
  hud.setHealth(player.health / MAX_HEALTH, rival.health / MAX_HEALTH);
  fighters.forEach((f, side) => {
    hud.setMeters(side, f.special, f.superMeter / METERS.superMax);
    hud.setStamina(side, f.stamina / STAMINA.max, f.exhausted);
  });
  const me = fighters[game.localSide];
  controls.setReady({ special: me.special >= 1, superReady: me.superMeter >= METERS.superMax });
  view.render();
}

startLoop({
  update,
  render,
  runWhenHidden: () => game.mode === 'online' && game.inMatch,
  timeScale: () => (game.paused || game.mode !== 'training' ? 1 : coach.timeScale),
});

// En solo / à 2 : quitter l'onglet (ou l'appli sur téléphone) met le jeu en pause.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.inMatch && game.mode !== 'online') menus.pause();
});

// Pour les tests depuis la console du navigateur.
window.__game = { player, rival, game, match, menus, stage, sound, effects, view, controls, props, online, net: { snapshotQueue, guestInputs, lobby } };
