// Le « coach » du mode Entraînement : il dit quoi faire au bon moment, explique
// les erreurs (trop tôt, trop tard) et adapte la vitesse au niveau du joueur.
//
// Les directions dépendent de la position de l'adversaire, donc il affiche
// directement la flèche à tenir À L'ÉCRAN pour gagner un contre.

import { DIFFICULTIES } from '../ai/bot.js';
import { FEINT } from '../fighters/moves.js';
import { dodgeCue } from '../game/combat.js';
import { TV_YAW, worldToScreen } from '../render/cameraMath.js';

// Les paliers de l'entraînement : vitesse du jeu pendant que le coup arrive, et
// frames en plus pour armer les coups forts.
// Les trois derniers ont la vitesse des trois niveaux de l'ordi (like = son nom),
// et autant de feintes qu'eux (feint).
const EASY = DIFFICULTIES.easy.heavyDelay;
export const TRAINING_LEVELS = [
  { speed: 0.5, heavyDelay: EASY },
  { speed: 0.7, heavyDelay: EASY },
  { speed: 0.85, heavyDelay: EASY },
  { speed: 1, heavyDelay: DIFFICULTIES.easy.heavyDelay, like: DIFFICULTIES.easy.label },
  { speed: 1, heavyDelay: DIFFICULTIES.medium.heavyDelay, like: DIFFICULTIES.medium.label, feint: DIFFICULTIES.medium.feint },
  { speed: 1, heavyDelay: DIFFICULTIES.hard.heavyDelay, like: DIFFICULTIES.hard.label, feint: DIFFICULTIES.hard.feint },
];
const TO_LEVEL_UP = 3; // esquives réussies pour accélérer (un raté en enlève une)
const TO_LEVEL_DOWN = 2; // ratés d'affilée pour ralentir
const HEAVY_ONLY_UNTIL = 2; // avant ce palier : seulement des coups forts, et pas de flèche
const NOTE_FRAMES = 150; // durée d'affichage d'un conseil
const LATE_FRAMES = 40; // un appui juste après avoir été touché = « trop tard »

const ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];

// Flèche de l'écran qui correspond à une direction de l'arène, selon la caméra.
function arrow(worldX, worldZ, yaw) {
  const { x, z } = worldToScreen(worldX, worldZ, yaw);
  const step = Math.round(Math.atan2(z, x) / (Math.PI / 4));
  return ARROWS[(step + 8) % 8];
}

// Direction à tenir pour gagner un contre contre ce coup.
export function dodgeArrow(me, opponent, { evade, arm = 0 }, yaw = TV_YAW) {
  // Même calcul que l'esquive (voir trackPush dans fighter.js) : tant qu'on tient une
  // direction, la flèche ne bouge plus, même si les persos se déplacent.
  const holding = me.push?.attack && me.push.attack === opponent.attack;
  const bearing = holding ? me.push.bearing : Math.atan2(opponent.pos.x - me.pos.x, opponent.pos.z - me.pos.z);
  const x = Math.sin(bearing);
  const z = Math.cos(bearing);
  if (evade === 'duck') return arrow(x, z, yaw);
  if (evade === 'back') return arrow(-x, -z, yaw);
  const side = arm === 0 ? 1 : -arm; // côté extérieur du bras qui frappe (1 = ma gauche)
  return arrow(z * side, -x * side, yaw);
}

// --- Suivi du joueur (sans affichage) ---------------------------------------

// Regarde ce que fait le joueur, et en déduit le palier et les conseils.
export function createTrainer() {
  const s = { level: 0, wins: 0, misses: 0, note: null, noteFrames: 0, speed: 1 };
  let attack = null; // le coup fort en cours
  let pressed = null; // dernier appui pendant ce coup : 'early' (trop tôt) ou 'open' (au bon moment)
  let lateFrames = 0;

  function say(text) {
    s.note = text;
    s.noteFrames = NOTE_FRAMES;
  }

  function success() {
    s.misses = 0;
    if (++s.wins < TO_LEVEL_UP || s.level === TRAINING_LEVELS.length - 1) return false;
    s.level++;
    s.wins = 0;
    return true;
  }

  function miss() {
    s.wins = Math.max(0, s.wins - 1);
    if (++s.misses < TO_LEVEL_DOWN || s.level === 0) return false;
    s.level--;
    s.wins = 0;
    s.misses = 0;
    return true;
  }

  return {
    state: s,
    get heaviesOnly() {
      return s.level < HEAVY_ONLY_UNTIL;
    },
    get heavyDelay() {
      return TRAINING_LEVELS[s.level].heavyDelay;
    },
    get feintChance() {
      return FEINT.enabled ? (TRAINING_LEVELS[s.level].feint ?? 0) : 0;
    },
    // À chaque pas de jeu, même pendant une micro-pause (pour ne rater aucun appui).
    // Renvoie le repère d'esquive (voir dodgeCue dans combat.js).
    step(me, opponent, dodgePressed) {
      if (s.noteFrames > 0) s.noteFrames--;
      const cue = dodgeCue(me, opponent);
      const current = cue ? opponent.attack : null;
      if (current && current !== attack) {
        attack = current;
        pressed = me.state === 'dodge' ? 'early' : null; // esquive lancée avant même qu'il arme
        lateFrames = 0;
      }
      if (lateFrames > 0) lateFrames--;
      if (dodgePressed) {
        if (cue && me.state !== 'dodge') pressed = cue.open ? 'open' : 'early';
        else if (lateFrames > 0) {
          say('Trop tard ! Appuie dès qu’il arme son coup.');
          lateFrames = 0;
        }
      }
      // Le temps ralentit seulement pendant que le coup arrive
      s.speed = cue ? TRAINING_LEVELS[s.level].speed : 1;
      return cue;
    },
    // Le coup du partenaire est arrivé sur le joueur
    onEvent(event, move) {
      if (event.type === 'dodge') {
        const faster = move?.isHeavy && success();
        if (faster) say('Bravo, 3 esquives ! On accélère un peu.');
        else if (event.perfect) say('Esquive parfaite ! Frappe vite : ton contre est renforcé.');
        else if (event.counter) say('Bien esquivé, et dans la bonne direction ! Frappe vite.');
        else if (s.level < HEAVY_ONLY_UNTIL) say('Bien esquivé ! Continue comme ça.');
        else say('Bien esquivé ! Tiens la flèche en plus pour gagner un contre.');
        return;
      }
      if (!['hit', 'block', 'ko', 'guardbreak'].includes(event.type)) return;
      if (!move?.isHeavy) {
        if (event.type !== 'block') say('Coup rapide : difficile à esquiver, bloque-le avec la Garde.');
        return;
      }
      if (event.type === 'block') {
        say('Bloqué, mais un coup fort fait quand même mal : esquive-le.');
        return;
      }
      const slower = miss();
      if (pressed === 'early') say('Trop tôt ! Attends qu’il arme son coup.');
      else if (pressed === 'open') say('Tu étais occupé : ne frappe pas pendant qu’il arme son coup.');
      else {
        say('Touché ! Appuie sur Esquive dès qu’il arme son coup.');
        lateFrames = LATE_FRAMES; // (s'il appuie maintenant, c'était « trop tard »)
      }
      if (slower) s.note += ' On ralentit un peu.';
    },
    // Quelqu'un vient de feinter (0 = le joueur, 1 = le partenaire)
    onFeint(side) {
      if (side === 0) say('Belle feinte ! S’il esquive pour rien, il est à découvert : frappe !');
      else if (pressed) say('C’était une feinte ! Ça arrive à tout le monde : protège-toi vite.');
      else say('C’était une feinte : bien vu, tu n’as pas bougé !');
    },
    // Le joueur a frappé un coup fort déjà armé
    onArmor() {
      say('Son coup est armé : tes coups rapides ne l’arrêtent plus. Esquive !');
    },
  };
}

// --- Affichage ---------------------------------------------------------------

export function createCoach() {
  const el = document.getElementById('coach');
  const trainer = createTrainer(); // (le palier est gardé d'un match à l'autre)
  let enabled = false;
  let shown = null;

  // look : '' (conseil), 'wait' (prépare-toi), 'go' (maintenant !), 'urgent' (contre)
  function show(text, look = '') {
    const key = `${look}|${text}`;
    if (key === shown) return; // on ne touche au HTML que si ça change
    shown = key;
    el.textContent = text ?? '';
    el.className = text ? `show ${look}` : '';
  }

  const button = () => (document.body.classList.contains('touch') ? 'Esquive' : 'Espace');

  return {
    get heaviesOnly() {
      return trainer.heaviesOnly;
    },
    get heavyDelay() {
      return trainer.heavyDelay;
    },
    get feintChance() {
      return trainer.feintChance;
    },
    get timeScale() {
      return enabled ? trainer.state.speed : 1;
    },
    // Vitesse actuelle, de 1 à 6 (pour le mode test)
    get level() {
      return trainer.state.level + 1;
    },
    setEnabled(on) {
      enabled = on;
      trainer.state.speed = 1;
      trainer.state.noteFrames = 0;
      if (!on) show(null);
    },
    onEvent(event, move) {
      if (enabled) trainer.onEvent(event, move);
    },
    onFeint(side) {
      if (enabled) trainer.onFeint(side);
    },
    onArmor() {
      if (enabled) trainer.onArmor();
    },
    // yaw : direction où regarde la caméra (pour les flèches)
    step(me, opponent, dodgePressed, yaw) {
      if (!enabled) return;
      const cue = trainer.step(me, opponent, dodgePressed);
      const s = trainer.state;
      if (cue) {
        const { evade } = opponent.attack.move;
        const hint = trainer.heaviesOnly ? '' : `  (+ ${dodgeArrow(me, opponent, { evade, arm: opponent.attack.arm }, yaw)} pour contrer)`;
        if (cue.result === 'good') show('Bien joué !', 'go');
        else if (cue.result === 'bad') show('Trop tôt…', 'wait');
        else if (cue.open) show(`MAINTENANT : ${button()} !${hint}`, 'go');
        else show(`Attends…${hint}`, 'wait');
      } else if (me.counterTimer > 0) show('CONTRE : Poing ou Pied !', 'urgent');
      else if (me.exhausted) show('À bout de souffle : arrête de frapper et souffle. Tu peux toujours esquiver !');
      else if (s.noteFrames > 0) show(s.note);
      else {
        const last = s.level === TRAINING_LEVELS.length - 1;
        const { like } = TRAINING_LEVELS[s.level];
        const speed = `Vitesse ${s.level + 1}/${TRAINING_LEVELS.length}${like ? ` (${like})` : ''}`;
        const progress = last ? 'au maximum !' : `esquives : ${s.wins}/${TO_LEVEL_UP}`;
        show(`${speed} · ${progress}\nDès qu’il arme son coup : ${button()}`);
      }
    },
  };
}
