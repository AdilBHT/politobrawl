// Déroulement d'un match : manches, chrono, K.O., victoire.
//
//   waiting   : avant le match (choix de l'adversaire)
//   intro     : « MANCHE 1 » puis « COMBATTEZ ! » (personne ne peut bouger)
//   fight     : le combat, avec le chrono de 60 s
//   roundOver : K.O. ou temps écoulé, petite pause
//   matchOver : un joueur a gagné 2 manches -> écran de fin

export const ROUND_SECONDS = 60;
export const ROUNDS_TO_WIN = 2;

const INTRO_FRAMES = 110;
const ROUND_OVER_FRAMES = 160;

export function createMatch({ hud, onRoundStart, onMatchOver, sfx = () => {} }) {
  const m = {
    phase: 'waiting', // en attente du choix de l'adversaire

    phaseFrame: 0,
    round: 1,
    timer: ROUND_SECONDS * 60, // en frames
    wins: [0, 0], // manches gagnées par joueur 1 et joueur 2
    endless: false, // entraînement : pas de chrono
  };

  function startRound() {
    m.phase = 'intro';
    m.phaseFrame = 0;
    m.timer = ROUND_SECONDS * 60;
    onRoundStart();
    hud.setTimer(m.endless ? '∞' : ROUND_SECONDS);
    hud.setRounds(m.wins, ROUNDS_TO_WIN);
    hud.showMessage(m.round === 3 && m.wins[0] === 1 && m.wins[1] === 1 ? 'MANCHE DÉCISIVE' : `MANCHE ${m.round}`, 1000);
    sfx('round');
  }

  function endRound(winner, reason) {
    m.phase = 'roundOver';
    m.phaseFrame = 0;
    // winner : 0 = joueur 1, 1 = joueur 2, -1 = égalité (chacun gagne la manche)
    if (winner === -1) {
      m.wins[0]++;
      m.wins[1]++;
    } else {
      m.wins[winner]++;
    }
    hud.setRounds(m.wins, ROUNDS_TO_WIN);
    if (reason === 'ko') hud.showMessage('K.O. !', 1500);
    else {
      hud.showMessage(winner === -1 ? 'ÉGALITÉ' : 'TEMPS ÉCOULÉ', 1500);
      sfx('timeUp');
    }
  }

  return {
    state: m,
    // Les combattants peuvent-ils agir ?
    get fighting() {
      return m.phase === 'fight';
    },
    restart() {
      m.round = 1;
      m.wins = [0, 0];
      startRound();
    },
    // Arrête le match (retour au menu).
    stop() {
      m.phase = 'waiting';
    },
    // Appelé à chaque pas de jeu.
    update(p1, p2) {
      if (m.phase === 'waiting' || m.phase === 'matchOver') return;
      m.phaseFrame++;

      if (m.phase === 'intro') {
        if (m.phaseFrame === INTRO_FRAMES - 30) {
          hud.showMessage('COMBATTEZ !', 900);
          sfx('fight');
        }
        if (m.phaseFrame >= INTRO_FRAMES) {
          m.phase = 'fight';
          m.phaseFrame = 0;
        }
        return;
      }

      if (m.phase === 'fight') {
        if (!m.endless) {
          m.timer--;
          hud.setTimer(Math.ceil(m.timer / 60));
        }
        if (m.timer > 0 && m.timer <= 5 * 60 && m.timer % 60 === 0) sfx('tick'); // 5 dernières secondes
        const ko1 = p1.health <= 0;
        const ko2 = p2.health <= 0;
        if (ko1 || ko2) {
          endRound(ko1 && ko2 ? -1 : ko2 ? 0 : 1, 'ko');
        } else if (m.timer <= 0) {
          // Temps écoulé : celui qui a le plus de vie gagne.
          endRound(p1.health === p2.health ? -1 : p1.health > p2.health ? 0 : 1, 'time');
        }
        return;
      }

      if (m.phase === 'roundOver' && m.phaseFrame >= ROUND_OVER_FRAMES) {
        const [w1, w2] = m.wins;
        if (w1 >= ROUNDS_TO_WIN || w2 >= ROUNDS_TO_WIN) {
          m.phase = 'matchOver';
          onMatchOver(w1 === w2 ? -1 : w1 > w2 ? 0 : 1);
        } else {
          m.round++;
          startRound();
        }
      }
    },
  };
}
