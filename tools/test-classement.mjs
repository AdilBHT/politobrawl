// Tests du compteur de voix (server/worker.js), avec une base SQLite en mémoire.
// Lancer : node tools/test-classement.mjs

import fs from 'node:fs';
import worker, { semaineDe, PERSOS, LIMITES } from '../server/worker.js';
import { localD1 } from '../server/d1-local.mjs';

let ok = 0;
let ko = 0;
function check(nom, condition, detail = '') {
  if (condition) ok++;
  else {
    ko++;
    console.log(`ÉCHEC : ${nom} ${detail}`);
  }
}

const T0 = Date.parse('2026-12-04T15:00:00Z'); // un vendredi
const appareil = (n) => `appareil${String(n).padStart(12, '0')}`;

function nouveau() {
  const env = { DB: localD1(), SEL: 'test' };
  const envoyer = async (corps, t, ip = '1.2.3.4') => {
    const req = new Request('http://local/voix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip },
      body: JSON.stringify(corps),
    });
    const res = await worker.fetch(req, env, null, t);
    return { status: res.status, ...(await res.json()) };
  };
  const lire = async (t) => (await worker.fetch(new Request('http://local/classement'), env, null, t)).json();
  return { env, envoyer, lire };
}
const ligne = (liste, id) => liste.find((r) => r.perso === id);

// --- Les persos du serveur sont bien ceux du jeu ---
{
  const texte = fs.readFileSync(new URL('../src/fighters/characters.js', import.meta.url), 'utf8');
  const ids = [...texte.matchAll(/^ {4}id: '([a-z]+)'/gm)].map((m) => m[1]);
  check('persos identiques au jeu', JSON.stringify(ids) === JSON.stringify(PERSOS), `${ids} / ${PERSOS}`);
}

// --- Semaines (lundi 0 h, heure de Paris) ---
{
  check('vendredi -> lundi précédent', semaineDe(T0).cle === '2026-11-30');
  check('fin = lundi 0 h à Paris', semaineDe(T0).fin === Date.parse('2026-12-06T23:00:00Z'), new Date(semaineDe(T0).fin).toISOString());
  check('dimanche 23 h 30 à Paris', semaineDe(Date.parse('2026-12-06T22:30:00Z')).cle === '2026-11-30');
  check('lundi 0 h 30 à Paris', semaineDe(Date.parse('2026-12-06T23:30:00Z')).cle === '2026-12-07');
  check('été : lundi 0 h 30 à Paris', semaineDe(Date.parse('2026-07-05T22:30:00Z')).cle === '2026-07-06');
  check('été : dimanche 23 h 30 à Paris', semaineDe(Date.parse('2026-07-05T21:30:00Z')).cle === '2026-06-29');
}

// --- Voix et défaites ---
{
  const { envoyer, lire } = nouveau();
  let r = await envoyer({ appareil: appareil(1), perso: 'attal', adversaire: 'macron', niveau: 'medium', gagne: true }, T0);
  check('Député = 1 voix', r.ok && r.compte && r.gagnees === 1 && r.voixSemaine === 1 && r.rang === 1, JSON.stringify(r));
  r = await envoyer({ appareil: appareil(2), perso: 'attal', niveau: 'hard', gagne: true }, T0);
  check('Président = 2 voix', r.gagnees === 2 && r.voixSemaine === 3, JSON.stringify(r));
  r = await envoyer({ appareil: appareil(3), perso: 'lepen', niveau: 'hard', gagne: false }, T0);
  check('défaite = 0 voix', r.ok && r.gagnees === 0, JSON.stringify(r));
  r = await envoyer({ appareil: appareil(4), perso: 'lepen', niveau: 'medium', gagne: true }, T0);
  check('qui est devant', r.rang === 2 && r.devant?.perso === 'attal' && r.devant.ecart === 2, JSON.stringify(r));
  const c = await lire(T0);
  check('8 persos dans le classement', c.cetteSemaine.length === 8 && c.total.length === 8);
  check('Attal 3 voix, 2 victoires', ligne(c.cetteSemaine, 'attal').voix === 3 && ligne(c.cetteSemaine, 'attal').victoires === 2);
  check('Le Pen 1 victoire, 1 défaite', ligne(c.cetteSemaine, 'lepen').victoires === 1 && ligne(c.cetteSemaine, 'lepen').defaites === 1);
  check('trié par voix', c.cetteSemaine[0].perso === 'attal' && c.cetteSemaine[1].perso === 'lepen');

  // La semaine suivante : remise à zéro, mais le total et l'élu restent
  const lundi = Date.parse('2026-12-08T10:00:00Z');
  const s2 = await lire(lundi);
  check('nouvelle semaine à zéro', s2.cetteSemaine.every((l) => l.voix === 0) && s2.semaine.debut === '2026-12-07');
  check('le total reste', ligne(s2.total, 'attal').voix === 3);
  check('élu de la semaine passée', s2.elus.length === 1 && s2.elus[0].perso === 'attal' && s2.elus[0].semaine === '2026-11-30');
  check('résultats complets de la semaine passée', s2.semaineDerniere.debut === '2026-11-30' && s2.semaineDerniere.lignes[0].perso === 'attal' && s2.semaineDerniere.lignes[0].voix === 3 && s2.semaineDerniere.lignes.length === 8);
}

// --- Données refusées ---
{
  const { envoyer } = nouveau();
  const base = { appareil: appareil(1), perso: 'attal', niveau: 'medium', gagne: true };
  for (const [nom, corps] of [
    ['perso inconnu', { ...base, perso: 'inconnu' }],
    ['Stagiaire', { ...base, niveau: 'easy' }],
    ['appareil manquant', { ...base, appareil: undefined }],
    ['gagne pas booléen', { ...base, gagne: 'oui' }],
    ['en ligne sans clé', { ...base, niveau: 'online' }],
  ]) {
    const r = await envoyer(corps, T0);
    check(`refusé : ${nom}`, r.status === 400, JSON.stringify(r));
  }
}

// --- Plafonds contre la triche ---
{
  const { envoyer } = nouveau();
  const v = (n = 1) => ({ appareil: appareil(n), perso: 'macron', niveau: 'medium', gagne: true });
  check('1er envoi', (await envoyer(v(), T0)).status === 200);
  check('trop rapide (10 s)', (await envoyer(v(), T0 + 10_000)).status === 429);
  let t = T0;
  let refus = 0;
  for (let i = 0; i < 25; i++) {
    t += LIMITES.ecart + 1000;
    if ((await envoyer(v(), t)).status === 429) refus++;
  }
  check('20 par heure et par appareil', refus === 25 - (LIMITES.parAppareil - 1), `refus = ${refus}`);
  // Même adresse internet, appareils différents
  const { envoyer: e2 } = nouveau();
  let acceptes = 0;
  for (let i = 0; i < 50; i++) if ((await e2(v(100 + i), T0 + i)).status === 200) acceptes++;
  check('40 par heure et par adresse', acceptes === LIMITES.parAdresse, `acceptés = ${acceptes}`);
  check('une autre adresse passe', (await e2(v(999), T0 + 60, '5.6.7.8')).status === 200);
}

// --- En ligne : les deux joueurs doivent envoyer le même résultat ---
{
  const { envoyer, lire } = nouveau();
  const hote = { appareil: appareil(1), perso: 'bardella', niveau: 'online', cle: 'salonabc12345', gagne: true };
  const invite = { appareil: appareil(2), perso: 'melenchon', niveau: 'online', cle: 'salonabc12345', gagne: false };
  let r = await envoyer(hote, T0, '1.1.1.1');
  check('en ligne : le 1er attend', r.ok && r.compte === false, JSON.stringify(r));
  let c = await lire(T0);
  check('en ligne : rien de compté avant confirmation', ligne(c.cetteSemaine, 'bardella').voix === 0);
  r = await envoyer(invite, T0 + 2000, '2.2.2.2');
  check('en ligne : le 2e confirme', r.ok && r.compte === true, JSON.stringify(r));
  c = await lire(T0);
  check('en ligne = 3 voix au gagnant', ligne(c.cetteSemaine, 'bardella').voix === 3, JSON.stringify(ligne(c.cetteSemaine, 'bardella')));
  check('en ligne : défaite du perdant', ligne(c.cetteSemaine, 'melenchon').defaites === 1 && ligne(c.cetteSemaine, 'melenchon').voix === 0);
  r = await envoyer(hote, T0 + 60_000, '1.1.1.1');
  check('en ligne : pas deux fois', r.status === 409, JSON.stringify(r));

  // Deux « gagnants » pour le même match : rien n'est compté
  await envoyer({ ...hote, cle: 'autrematch999' }, T0 + 100_000, '1.1.1.1');
  r = await envoyer({ ...invite, cle: 'autrematch999', gagne: true }, T0 + 100_000, '2.2.2.2');
  c = await lire(T0);
  check('en ligne : résultats contradictoires', r.compte === false && ligne(c.cetteSemaine, 'bardella').voix === 3);

  // Le même appareil ne peut pas confirmer son propre match
  const { envoyer: e2 } = nouveau();
  await e2({ ...hote, cle: 'soloxxxx1234' }, T0);
  r = await e2({ ...hote, cle: 'soloxxxx1234', gagne: false }, T0 + 30_000);
  check('en ligne : pas avec soi-même', r.status === 409 || r.compte === false, JSON.stringify(r));
}

console.log(`${ok} tests réussis, ${ko} échecs`);
process.exit(ko ? 1 : 0);
