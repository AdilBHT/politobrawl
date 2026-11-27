// Mode tournoi : 8 combattants, quarts de finale -> demi-finales -> finale.
// Le joueur affronte l'ordinateur, de plus en plus fort à chaque tour.
// Les autres matchs du tableau sont tirés au sort.

export const ROUND_NAMES = ['Quart de finale', 'Demi-finale', 'Finale'];
export const ROUND_LEVELS = ['easy', 'medium', 'hard'];

const STORAGE_KEY = 'politobrawl.trophies';

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createTournament(playerId, allIds) {
  const others = shuffle(allIds.filter((id) => id !== playerId)).slice(0, 7);
  return {
    playerId,
    // Le tableau : 8 noms, puis 4, puis 2, puis le champion
    rounds: [shuffle([playerId, ...others]), [null, null, null, null], [null, null], [null]],
    round: 0, // 0 = quarts, 1 = demies, 2 = finale
    status: 'playing', // 'playing', 'lost' (peut réessayer) ou 'champion'
  };
}

// Adversaire du joueur au tour actuel
export function currentOpponent(t) {
  const list = t.rounds[t.round];
  const i = list.indexOf(t.playerId);
  return list[i ^ 1]; // l'autre moitié de la paire (0<->1, 2<->3...)
}

// Résultat du match du joueur
export function recordResult(t, playerWon) {
  if (!playerWon) {
    t.status = 'lost';
    return;
  }
  const list = t.rounds[t.round];
  for (let pair = 0; pair < list.length / 2; pair++) {
    const a = list[pair * 2];
    const b = list[pair * 2 + 1];
    let winner;
    if (a === t.playerId || b === t.playerId) winner = t.playerId;
    else winner = Math.random() < 0.5 ? a : b; // les autres matchs : tirage au sort
    t.rounds[t.round + 1][pair] = winner;
  }
  t.round++;
  t.status = t.round >= 3 ? 'champion' : 'playing';
  if (t.status === 'champion') saveTrophy(t.playerId);
}

// Réessayer après une défaite
export function retry(t) {
  t.status = 'playing';
}

// Trophées gagnés (mémorisés dans le navigateur)
export function loadTrophies() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveTrophy(characterId) {
  try {
    const list = loadTrophies();
    list.push(characterId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // stockage indisponible : le trophée n'est pas mémorisé
  }
}
