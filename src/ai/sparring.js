// Partenaire d'entraînement : il vient vers le joueur et donne surtout des coups
// forts, pour apprendre à esquiver. Au début, il ne donne QUE des coups forts
// (le « coach » choisit le palier et affiche quoi faire, voir ui/coach.js).

import { HOLD } from '../fighters/moves.js';
import { planFeint } from './bot.js';

// Ce qu'il peut faire, et à quelle fréquence (les poids font 100 en tout)
const LESSONS = [
  { weight: 36, heavy: 'punch' },
  { weight: 30, heavy: 'kick' },
  { weight: 8, combo: ['punch'] },
  { weight: 10, combo: ['kick'] },
  { weight: 8, combo: ['punch', 'punch', 'kick'] },
  { weight: 8, combo: ['kick', 'punch', 'punch'] },
];
const RANGE = 2.2; // distance à laquelle il attaque (m)
const WALK = 0.55; // vitesse quand il s'approche (1 = il court)

const EMPTY = {
  moveX: 0,
  moveZ: 0,
  jumpHeld: false,
  jumpPressed: false,
  punchPressed: false,
  punchHeld: false,
  kickPressed: false,
  kickHeld: false,
  guardHeld: false,
  confirmPressed: false,
};

function pickLesson(heaviesOnly) {
  const list = heaviesOnly ? LESSONS.filter((l) => l.heavy) : LESSONS;
  let r = Math.random() * list.reduce((sum, l) => sum + l.weight, 0);
  return list.find((l) => (r -= l.weight) < 0) ?? list[0];
}

// heaviesOnly : fonction qui dit s'il faut se limiter aux coups forts
// feintChance : fonction qui donne la part de ses coups forts qui sont des feintes
export function createSparring({ heaviesOnly = () => false, feintChance = () => 0 } = {}) {
  let cooldown = 90; // frames avant la prochaine attaque
  let queue = []; // coups restants du combo en cours
  let nextPress = 0;
  let hold = null; // { button, frames } : appui long en cours
  let seen = null; // son dernier coup fort (il décide une seule fois s'il feinte)
  let feintAt = null; // frame où il annule son coup fort

  return {
    think(self, opponent) {
      const input = { ...EMPTY };
      const dist = Math.hypot(opponent.pos.x - self.pos.x, opponent.pos.z - self.pos.z);

      // Touché ou au sol : il abandonne.
      if (self.state === 'hitstun' || self.state === 'knockdown' || self.state === 'ko') {
        queue = [];
        hold = null;
      }

      if (self.state === 'attack' && self.attack.move.isHeavy) {
        if (self.attack !== seen) {
          seen = self.attack;
          feintAt = Math.random() < feintChance() ? planFeint(self.attack.move) : null;
        }
        if (feintAt !== null && self.stateFrame >= feintAt) {
          input.guardHeld = true;
          hold = null;
          return input;
        }
      }

      if (hold) {
        input[`${hold.button}Held`] = true;
        if (--hold.frames <= 0) hold = null;
        return input;
      }

      if (queue.length > 0) {
        // On appuie sur le coup suivant un peu avant la fin du précédent.
        if (--nextPress <= 0) {
          input[`${queue.shift()}Pressed`] = true;
          nextPress = 11;
        }
        return input;
      }

      if (self.state !== 'free') return input;
      // Trop loin : il s'approche (sans se coller au joueur qui est au sol)
      if (dist > RANGE - 0.2 && opponent.state !== 'knockdown') {
        input.moveX = ((opponent.pos.x - self.pos.x) / dist) * WALK;
        input.moveZ = ((opponent.pos.z - self.pos.z) / dist) * WALK;
      }
      if (cooldown > 0) {
        cooldown--;
        return input;
      }
      const down = opponent.state === 'knockdown' || opponent.state === 'hitstun' || opponent.invuln > 0;
      if (dist < RANGE && !down) {
        const lesson = pickLesson(heaviesOnly());
        if (lesson.heavy) {
          input[`${lesson.heavy}Pressed`] = true;
          input[`${lesson.heavy}Held`] = true;
          hold = { button: lesson.heavy, frames: HOLD.frames + 4 };
        } else {
          queue = [...lesson.combo];
          nextPress = 0;
        }
        cooldown = 70 + Math.floor(Math.random() * 60);
      }
      return input;
    },
  };
}
