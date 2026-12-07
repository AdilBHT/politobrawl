// Classement mondial (étape 16) : envoi des voix à la fin d'un match, et lecture du classement.
//
// Seuls les vrais matchs comptent : contre le Député (1 voix), le Président (2) ou un humain
// en ligne (3). On envoie aussi les défaites (sans voix) pour calculer le % de victoires.
//
// Ce qui part sur internet : le perso, l'adversaire, le niveau, le résultat, et un numéro tiré
// au hasard propre à cet appareil (pour limiter la triche). Aucun nom, aucun compte.
// Sans connexion, les voix sont gardées sur l'appareil et envoyées plus tard.

// Adresse du compteur une fois en ligne (voir server/README.md). Vide = classement pas encore ouvert.
const ADRESSE_EN_LIGNE = 'https://politobrawl-classement.politobrawl.workers.dev';

// Pendant `npm run dev`, le compteur tourne sur l'ordinateur (vite.config.js).
const ADRESSE = import.meta.env.DEV ? '/__classement' : ADRESSE_EN_LIGNE;
export const classementOuvert = !!ADRESSE;

export const VOIX = { medium: 1, hard: 2, online: 3 };

const CLE_APPAREIL = 'politobrawl.appareil';
const CLE_FILE = 'politobrawl.voixEnAttente';
const CLE_MES_VOIX = 'politobrawl.mesVoix';
const ECART = 21_000; // le serveur refuse deux envois à moins de 20 s
const FILE_MAX = 10;

function lire(cle, defaut) {
  try {
    return JSON.parse(localStorage.getItem(cle)) ?? defaut;
  } catch {
    return defaut;
  }
}
function ecrire(cle, valeur) {
  try {
    localStorage.setItem(cle, JSON.stringify(valeur));
  } catch {
    // (navigation privée pleine : tant pis)
  }
}

export function hasard(n = 24) {
  const lettres = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => lettres[b % lettres.length]).join('');
}

function appareil() {
  let id = lire(CLE_APPAREIL, null);
  if (typeof id !== 'string' || !/^[a-z0-9]{16,40}$/.test(id)) {
    id = hasard();
    ecrire(CLE_APPAREIL, id);
  }
  return id;
}

// Le match qui vient de finir rapporte-t-il des voix ? Renvoie le niveau ('medium', 'hard',
// 'online') ou null.
export function niveauQuiCompte(mode, level) {
  if (!classementOuvert) return null;
  if (mode === 'online') return 'online';
  if ((mode === 'cpu' || mode === 'tournament') && VOIX[level]) return level;
  return null;
}

// Voix données par cet appareil, perso par perso (affiché sur l'écran du classement)
export function mesVoix() {
  return lire(CLE_MES_VOIX, {});
}
function ajouterMesVoix(perso, n) {
  const m = mesVoix();
  m[perso] = (m[perso] ?? 0) + n;
  ecrire(CLE_MES_VOIX, m);
}

let prochainEnvoi = 0; // pas avant (heure en ms)
let envoiEnCours = false;

async function poster(corps) {
  const attente = prochainEnvoi - Date.now();
  if (attente > 0) return { status: 0, attendre: attente };
  prochainEnvoi = Date.now() + ECART;
  try {
    const res = await fetch(`${ADRESSE}/voix`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...corps, appareil: appareil() }),
    });
    return { status: res.status, reponse: await res.json().catch(() => null) };
  } catch {
    return { status: 0 }; // pas de connexion
  }
}

function garder(corps) {
  const file = lire(CLE_FILE, []).filter((v) => Date.now() - v.t < 6 * 86_400_000);
  file.push({ corps, t: Date.now() });
  ecrire(CLE_FILE, file.slice(-FILE_MAX));
  planifier(ECART);
}

// Envoie le résultat d'un match qui compte.
// Renvoie { etat, reponse } : etat = 'compte' | 'attente' (en ligne, l'autre doit confirmer)
// | 'garde' (envoyé plus tard) | 'refuse'.
export async function envoyerMatch({ perso, adversaire, niveau, gagne, cle }) {
  const corps = { perso, adversaire, niveau, gagne, ...(cle ? { cle } : {}) };
  const { status, reponse } = await poster(corps);
  if (status === 200 && reponse?.ok) {
    if (reponse.gagnees) ajouterMesVoix(perso, reponse.gagnees);
    else if (!reponse.compte && gagne) ajouterMesVoix(perso, VOIX[niveau]); // (en ligne : comptées à la confirmation)
    planifier(ECART);
    return { etat: reponse.compte ? 'compte' : 'attente', reponse };
  }
  if (status === 400 || status === 409) return { etat: 'refuse', reponse };
  garder(corps); // pas de connexion, serveur indisponible ou trop d'envois : on réessaiera
  return { etat: 'garde', reponse };
}

// Envoie, une par une, les voix gardées sans connexion.
let minuterie = null;
function planifier(ms) {
  clearTimeout(minuterie);
  minuterie = setTimeout(viderFile, ms);
}
async function viderFile() {
  if (envoiEnCours || !classementOuvert) return;
  const file = lire(CLE_FILE, []);
  if (!file.length) return;
  envoiEnCours = true;
  const { corps } = file[0];
  const { status, reponse, attendre } = await poster(corps);
  envoiEnCours = false;
  if (attendre) return planifier(attendre + 100);
  if (status === 0 || status === 429 || status >= 500) return planifier(60_000); // on réessaiera dans 1 min
  ecrire(CLE_FILE, lire(CLE_FILE, []).slice(1)); // envoyé (ou refusé pour de bon) : on le retire
  if (status === 200 && reponse?.ok) {
    if (reponse.gagnees) ajouterMesVoix(corps.perso, reponse.gagnees);
    else if (!reponse.compte && corps.gagne) ajouterMesVoix(corps.perso, VOIX[corps.niveau]);
  }
  planifier(ECART);
}
if (classementOuvert) {
  planifier(3000);
  window.addEventListener('online', () => planifier(1000));
}

// Lit le classement (gardé 20 s, pour ne pas redemander à chaque écran).
let memoire = null;
export async function lireClassement({ frais = false } = {}) {
  if (!classementOuvert) return null;
  if (!frais && memoire && Date.now() - memoire.t < 20_000) return memoire.data;
  try {
    const res = await fetch(`${ADRESSE}/classement`, { cache: 'no-store' });
    if (!res.ok) return memoire?.data ?? null;
    const data = await res.json();
    memoire = { t: Date.now(), data };
    return data;
  } catch {
    return memoire?.data ?? null;
  }
}
export function oublierClassement() {
  memoire = null;
}
