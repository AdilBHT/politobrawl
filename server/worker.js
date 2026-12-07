// Le compteur de voix du classement mondial (étape 16).
//
// C'est un tout petit serveur, prévu pour Cloudflare Workers (gratuit) avec une base de
// données D1 (SQLite). Le même fichier tourne aussi sur l'ordinateur pendant `npm run dev`
// (voir server/d1-local.mjs et vite.config.js) : on peut tout tester sans compte.
//
// Deux adresses :
//   GET  /classement  -> la semaine en cours, le total depuis le début, les élus passés
//   POST /voix        -> le résultat d'un match qui compte
//
// Règles (décidées avec l'utilisateur) :
//   - seulement des voix en plus : le perdant ne perd rien, on compte juste sa défaite (pour le %)
//   - Député = 1 voix, Président = 2, en ligne = 3 ; les autres matchs ne sont pas envoyés
//   - un match en ligne ne compte que quand les DEUX joueurs ont envoyé le même résultat
//   - la semaine commence le lundi à 0 h, heure de Paris
//
// Contre la triche (on ne peut pas l'empêcher à 100 %, le jeu tourne chez le joueur) :
//   - un appareil : au plus un envoi toutes les 20 s, et 20 par heure
//   - une adresse internet : 40 envois par heure (un Wi-Fi peut être partagé)
//   - l'adresse internet n'est jamais gardée en clair : seulement « brouillée » (hachée),
//     et effacée au bout d'un jour.

export const PERSOS = ['macron', 'lepen', 'melenchon', 'bardella', 'attal', 'retailleau', 'glucksmann', 'tondelier'];
export const POIDS = { medium: 1, hard: 2, online: 3 };
export const LIMITES = {
  ecart: 20_000, // ms minimum entre deux envois d'un même appareil
  parAppareil: 20, // envois par heure
  parAdresse: 40,
  attenteEnLigne: 30 * 60_000, // un match en ligne doit être confirmé par l'autre joueur dans les 30 min
};

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS scores (
     semaine TEXT NOT NULL, perso TEXT NOT NULL,
     voix INTEGER NOT NULL DEFAULT 0, victoires INTEGER NOT NULL DEFAULT 0, defaites INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (semaine, perso))`,
  `CREATE TABLE IF NOT EXISTS envois (appareil TEXT NOT NULL, adresse TEXT NOT NULL, t INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS envois_appareil ON envois (appareil, t)`,
  `CREATE INDEX IF NOT EXISTS envois_adresse ON envois (adresse, t)`,
  `CREATE TABLE IF NOT EXISTS en_attente (
     cle TEXT NOT NULL, appareil TEXT NOT NULL, perso TEXT NOT NULL, gagne INTEGER NOT NULL, t INTEGER NOT NULL,
     PRIMARY KEY (cle, appareil))`,
];

// --- La semaine (lundi 0 h, heure de Paris) ---
// Renvoie la date du lundi ('2026-11-30') et l'heure de fin de la semaine (en ms).
export function semaineDe(ms) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', hourCycle: 'h23',
    }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]),
  );
  const jour = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday); // 0 = lundi
  // Heure de Paris « comme si c'était UTC », pour calculer facilement
  const local = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  const decalage = local - Math.floor(ms / 1000) * 1000; // avance de Paris sur UTC (1 h ou 2 h)
  const lundi = Date.UTC(+parts.year, +parts.month - 1, +parts.day - jour);
  const finLocale = lundi + 7 * 86_400_000;
  // (approximation : si l'heure change pendant la semaine, la fin peut être décalée d'une heure)
  return { cle: new Date(lundi).toISOString().slice(0, 10), fin: finLocale - decalage };
}

async function hacher(texte, sel) {
  const data = new TextEncoder().encode(`${sel}|${texte}`);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...h.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const ENTETES = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*', // compteur public, sans cookie ni compte
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: ENTETES });

// Crée les tables la première fois (une fois par base de données)
const schemaPret = new WeakMap();
function preparer(db) {
  if (!schemaPret.has(db)) {
    schemaPret.set(db, db.batch(SCHEMA.map((sql) => db.prepare(sql))).catch((e) => {
      schemaPret.delete(db);
      throw e;
    }));
  }
  return schemaPret.get(db);
}

// Ajoute une voix (ou une défaite) à un perso pour la semaine en cours
function compter(db, semaine, perso, gagne, poids) {
  return db
    .prepare(
      `INSERT INTO scores (semaine, perso, voix, victoires, defaites) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (semaine, perso) DO UPDATE SET
         voix = voix + excluded.voix, victoires = victoires + excluded.victoires, defaites = defaites + excluded.defaites`,
    )
    .bind(semaine, perso, gagne ? poids : 0, gagne ? 1 : 0, gagne ? 0 : 1);
}

// Place d'un perso dans la semaine, et qui est juste devant lui
async function place(db, semaine, perso) {
  const { results } = await db.prepare('SELECT perso, voix FROM scores WHERE semaine = ?1').bind(semaine).all();
  const liste = PERSOS.map((id) => ({ perso: id, voix: results.find((r) => r.perso === id)?.voix ?? 0 }));
  liste.sort((a, b) => b.voix - a.voix);
  const i = liste.findIndex((r) => r.perso === perso);
  const moi = liste[i];
  // (ex aequo : même place que celui qui a autant de voix)
  const rang = liste.findIndex((r) => r.voix === moi.voix) + 1;
  const devant = liste.slice(0, i).reverse().find((r) => r.voix > moi.voix);
  return { rang, voixSemaine: moi.voix, devant: devant ? { perso: devant.perso, ecart: devant.voix - moi.voix } : null };
}

async function lireClassement(db, maintenant) {
  const semaine = semaineDe(maintenant);
  const { results } = await db.prepare('SELECT semaine, perso, voix, victoires, defaites FROM scores').all();
  const vide = () => Object.fromEntries(PERSOS.map((id) => [id, { perso: id, voix: 0, victoires: 0, defaites: 0 }]));
  const cette = vide();
  const total = vide();
  // la semaine d'avant (pour dévoiler ses résultats au 1er lancement de la semaine)
  const avant = new Date(Date.parse(`${semaine.cle}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  const derniere = vide();
  const parSemaine = new Map();
  for (const r of results) {
    if (!total[r.perso]) continue;
    for (const k of ['voix', 'victoires', 'defaites']) total[r.perso][k] += r[k];
    if (r.semaine === semaine.cle) Object.assign(cette[r.perso], { voix: r.voix, victoires: r.victoires, defaites: r.defaites });
    if (r.semaine === avant) Object.assign(derniere[r.perso], { voix: r.voix, victoires: r.victoires, defaites: r.defaites });
    if (r.semaine < semaine.cle) {
      const best = parSemaine.get(r.semaine);
      if (r.voix > 0 && (!best || r.voix > best.voix)) parSemaine.set(r.semaine, { semaine: r.semaine, perso: r.perso, voix: r.voix });
    }
  }
  const tri = (o) => Object.values(o).sort((a, b) => b.voix - a.voix || b.victoires - a.victoires);
  const elus = [...parSemaine.values()].sort((a, b) => (a.semaine < b.semaine ? 1 : -1)).slice(0, 12);
  return {
    semaine: { debut: semaine.cle, fin: semaine.fin },
    cetteSemaine: tri(cette),
    semaineDerniere: { debut: avant, lignes: tri(derniere) },
    total: tri(total),
    elus,
  };
}

async function recevoirVoix(db, env, request, maintenant) {
  let m;
  try {
    m = await request.json();
  } catch {
    return json({ ok: false, erreur: 'données illisibles' }, 400);
  }
  const appareil = typeof m?.appareil === 'string' && /^[a-z0-9]{16,40}$/.test(m.appareil) ? m.appareil : null;
  const poids = POIDS[m?.niveau];
  const enLigne = m?.niveau === 'online';
  const cle = enLigne && typeof m.cle === 'string' && /^[a-z0-9]{8,40}$/.test(m.cle) ? m.cle : null;
  if (!appareil || !poids || !PERSOS.includes(m.perso) || typeof m.gagne !== 'boolean' || (enLigne && !cle)) {
    return json({ ok: false, erreur: 'données invalides' }, 400);
  }

  // --- Plafonds ---
  const ip = request.headers.get('cf-connecting-ip') ?? 'inconnue';
  const adresse = await hacher(ip, env.SEL ?? 'politobrawl');
  const heure = maintenant - 3_600_000;
  const parAppareil = await db
    .prepare('SELECT COUNT(*) AS n, MAX(t) AS dernier FROM envois WHERE appareil = ?1 AND t > ?2')
    .bind(appareil, heure)
    .first();
  const parAdresse = await db.prepare('SELECT COUNT(*) AS n FROM envois WHERE adresse = ?1 AND t > ?2').bind(adresse, heure).first();
  if ((parAppareil?.dernier ?? 0) > maintenant - LIMITES.ecart || parAppareil.n >= LIMITES.parAppareil || parAdresse.n >= LIMITES.parAdresse) {
    return json({ ok: false, erreur: 'trop d’envois, réessaie plus tard' }, 429);
  }

  const semaine = semaineDe(maintenant).cle;
  const actions = [
    db.prepare('INSERT INTO envois (appareil, adresse, t) VALUES (?1, ?2, ?3)').bind(appareil, adresse, maintenant),
    // ménage : on oublie les envois de plus d'un jour et les matchs en ligne jamais confirmés
    db.prepare('DELETE FROM envois WHERE t < ?1').bind(maintenant - 86_400_000),
    db.prepare('DELETE FROM en_attente WHERE t < ?1').bind(maintenant - LIMITES.attenteEnLigne),
  ];

  let compte = true;
  if (enLigne) {
    // Un match en ligne : on attend que l'autre joueur (un autre appareil) envoie le même résultat.
    const autre = await db
      .prepare('SELECT appareil, perso, gagne FROM en_attente WHERE cle = ?1 AND appareil != ?2 AND t > ?3')
      .bind(cle, appareil, maintenant - LIMITES.attenteEnLigne)
      .first();
    const deja = await db.prepare('SELECT 1 AS x FROM en_attente WHERE cle = ?1 AND appareil = ?2').bind(cle, appareil).first();
    if (deja) return json({ ok: false, erreur: 'déjà envoyé' }, 409);
    if (autre && autre.gagne !== (m.gagne ? 1 : 0)) {
      // Les deux résultats vont ensemble (un gagnant, un perdant) : on compte les deux.
      actions.push(compter(db, semaine, m.perso, m.gagne, poids), compter(db, semaine, autre.perso, autre.gagne === 1, poids));
      actions.push(db.prepare('UPDATE en_attente SET t = 0 WHERE cle = ?1').bind(cle)); // (ne compte plus une 2e fois)
      actions.push(db.prepare('INSERT INTO en_attente (cle, appareil, perso, gagne, t) VALUES (?1, ?2, ?3, ?4, 0)').bind(cle, appareil, m.perso, m.gagne ? 1 : 0));
    } else {
      // Premier des deux à envoyer (ou résultats qui ne vont pas ensemble) : en attente.
      compte = false;
      actions.push(db.prepare('INSERT INTO en_attente (cle, appareil, perso, gagne, t) VALUES (?1, ?2, ?3, ?4, ?5)').bind(cle, appareil, m.perso, m.gagne ? 1 : 0, maintenant));
    }
  } else {
    actions.push(compter(db, semaine, m.perso, m.gagne, poids));
  }
  await db.batch(actions);
  return json({ ok: true, compte, gagnees: compte && m.gagne ? poids : 0, ...(await place(db, semaine, m.perso)) });
}

export default {
  async fetch(request, env, ctx, maintenant = Date.now()) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: ENTETES });
    const db = env.DB;
    try {
      await preparer(db);
      const { pathname } = new URL(request.url);
      if (request.method === 'GET' && pathname.endsWith('/classement')) return json(await lireClassement(db, maintenant));
      if (request.method === 'POST' && pathname.endsWith('/voix')) return await recevoirVoix(db, env, request, maintenant);
      return json({ ok: false, erreur: 'adresse inconnue' }, 404);
    } catch (e) {
      return json({ ok: false, erreur: 'erreur du serveur' }, 500);
    }
  },
};
