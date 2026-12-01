// Outil de développement : fait s'affronter l'IA avec chaque paire de persos
// (des dizaines de matchs en accéléré) pour vérifier l'équilibre du jeu.
//
// Utilisation, dans la console du navigateur (jeu ouvert) :
//   const { balance } = await import('/src/dev/balance.js');
//   balance('medium', 40)   // niveau de l'IA, nombre de matchs par paire
//
// Ce fichier n'est jamais chargé par le jeu lui-même.

import * as F from '../fighters/fighter.js';
import * as C from '../game/combat.js';
import { createBot } from '../ai/bot.js';
import { COUNTER } from '../fighters/moves.js';
import { createMatch } from '../game/match.js';
import { CHARACTERS } from '../fighters/characters.js';

const fakeHud = { setTimer() {}, setRounds() {}, showMessage() {}, callout() {} };
const NONE = {
  moveX: 0,
  moveZ: 0,
  jumpHeld: false,
  jumpPressed: false,
  dodgePressed: false,
  punchPressed: false,
  punchHeld: false,
  kickPressed: false,
  kickHeld: false,
  specialPressed: false,
  superPressed: false,
  guardHeld: false,
};

// Joue un match complet entre deux IA. Renvoie 0 (A gagne), 1 (B gagne), -1 (nul) ou null.
// stats (facultatif) : compte les événements (touché, bloqué, esquivé...).
export function playMatch(charA, charB, levelA, levelB = levelA, stats = null) {
  const a = F.createFighter({}, charA);
  const b = F.createFighter({}, charB);
  const botA = createBot(levelA);
  const botB = createBot(levelB);
  a.heavyDelay = botA.heavyDelay;
  b.heavyDelay = botB.heavyDelay;
  const projectiles = [];
  let winner = null;
  const match = createMatch({
    hud: fakeHud,
    onRoundStart() {
      F.resetFighter(a, { x: -2.5, facing: Math.PI / 2 });
      F.resetFighter(b, { x: 2.5, facing: -Math.PI / 2 });
      projectiles.length = 0;
    },
    onMatchOver(w) {
      winner = w;
    },
  });
  match.restart();
  let hitstop = 0;
  let slowmo = 0; // ralenti d'une esquive parfaite (comme dans main.js)
  for (let i = 0; i < 60 * 60 * 6 && winner === null; i++) {
    const fighting = match.fighting;
    const ia = fighting ? botA.think(a, b, projectiles) : NONE;
    const ib = fighting ? botB.think(b, a, projectiles) : NONE;
    const frozen = hitstop > 0 || (slowmo > 0 && slowmo-- % 3 !== 0);
    F.bufferInput(a, ia, 1 / 60, frozen);
    F.bufferInput(b, ib, 1 / 60, frozen);
    if (frozen) {
      if (hitstop > 0) hitstop--;
      continue;
    }
    F.updateFighter(a, ia, 1 / 60, b);
    F.updateFighter(b, ib, 1 / 60, a);
    C.separateFighters(a, b);
    for (const f of [a, b]) {
      if (f.pendingProjectile) {
        projectiles.push(...C.spawnProjectile(f, f.pendingProjectile, projectiles));
        f.pendingProjectile = null;
      }
      f.superStarted = false;
    }
    if (stats) {
      for (const f of [a, b]) {
        if (f.attack?.move.isHeavy && f.stateFrame === 1) stats['coup fort lancé'] = (stats['coup fort lancé'] ?? 0) + 1;
        if (f.state === 'dodge' && f.stateFrame === 1) {
          const other = f === a ? b : a;
          const threat = other.state === 'attack' || projectiles.some((p) => p.owner === other);
          const key = threat ? 'esquive tentée' : 'esquive pour rien';
          stats[key] = (stats[key] ?? 0) + 1;
        }
      }
    }
    const [e1, e2] = C.resolveExchange(a, b);
    hitstop = Math.max(e1?.hitstop ?? 0, e2?.hitstop ?? 0);
    for (const e of [e1, e2]) {
      if (!e) continue;
      if (e.perfect) slowmo = COUNTER.slowmo;
      if (stats) {
        const kind = e.perfect ? 'esquive parfaite' : e.type === 'dodge' ? 'esquive' : e.counterHit ? 'contre' : e.type;
        stats[kind] = (stats[kind] ?? 0) + 1;
      }
    }
    for (const { event } of C.updateProjectiles(projectiles, [a, b], 1 / 60)) {
      hitstop = Math.max(hitstop, event.hitstop);
    }
    match.update(a, b);
  }
  return winner;
}

// Pourcentage de victoires de chaque perso (chaque paire jouée N fois, côtés alternés).
export function balance(level = 'medium', N = 40) {
  const totals = Object.fromEntries(CHARACTERS.map((c) => [c.id, { w: 0, n: 0 }]));
  const table = {};
  for (const A of CHARACTERS) {
    for (const B of CHARACTERS) {
      if (A.id >= B.id) continue;
      let winsA = 0;
      for (let i = 0; i < N; i++) {
        const swap = i % 2 === 1;
        const r = swap ? playMatch(B, A, level) : playMatch(A, B, level);
        if ((!swap && r === 0) || (swap && r === 1)) winsA++;
      }
      table[`${A.id} contre ${B.id}`] = `${Math.round((100 * winsA) / N)}%`;
      totals[A.id].w += winsA;
      totals[A.id].n += N;
      totals[B.id].w += N - winsA;
      totals[B.id].n += N;
    }
  }
  const overall = Object.fromEntries(
    Object.entries(totals).map(([id, t]) => [id, `${Math.round((100 * t.w) / t.n)}%`]),
  );
  return { overall, table };
}
