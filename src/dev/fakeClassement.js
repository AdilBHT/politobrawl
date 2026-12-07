// Fausses voix, pour voir l'écran titre et le classement « en vrai » (dev seulement).
// Dans l'adresse : ?demo=classement (une semaine en cours + l'élu de la semaine passée),
// ?demo=lundi (pareil, et les résultats de la semaine passée sont dévoilés au lancement),
// ?demo=vide (personne n'a encore voté cette semaine ; il y a quand même un élu).
// Même forme que la réponse du serveur (server/worker.js, GET /classement).

import { CHARACTERS } from '../fighters/characters.js';
import { semaineDe } from '../../server/worker.js';

function week(ids, empty) {
  let v = 300 + Math.floor(Math.random() * 160);
  return ids.map((perso, i) => {
    const voix = empty ? 0 : v;
    v = Math.max(4, v - (i === 2 ? 3 : 12 + Math.floor(Math.random() * 55))); // un duel serré pour la 3ᵉ place
    const victoires = Math.round(voix / 1.4);
    return { perso, voix, victoires, defaites: Math.round(victoires * (0.6 + Math.random() * 0.8)) };
  });
}
const shuffled = () => CHARACTERS.map((c) => c.id).sort(() => Math.random() - 0.5);

export function fakeClassement(kind) {
  const now = semaineDe(Date.now());
  const before = new Date(Date.parse(`${now.cle}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  const last = week(shuffled(), false);
  const current = week(shuffled(), kind === 'vide');
  const total = CHARACTERS.map((c) => {
    const a = last.find((r) => r.perso === c.id);
    const b = current.find((r) => r.perso === c.id);
    return { perso: c.id, voix: a.voix + b.voix, victoires: a.victoires + b.victoires, defaites: a.defaites + b.defaites };
  }).sort((x, y) => y.voix - x.voix);
  return {
    semaine: { debut: now.cle, fin: now.fin },
    cetteSemaine: current,
    semaineDerniere: { debut: before, lignes: last },
    total,
    elus: [{ semaine: before, perso: last[0].perso, voix: last[0].voix }],
  };
}
