// Connexion en ligne entre deux joueurs, avec PeerJS.
//
// Comment ça marche :
//   1. L'hôte crée un « salon » : PeerJS lui donne une adresse (un code à 5 lettres).
//   2. L'invité tape ce code (ou ouvre le lien d'invitation) et se connecte.
//   3. Le service de PeerJS ne sert qu'à se trouver ; ensuite les deux appareils
//      se parlent directement (technologie WebRTC du navigateur).
//
// Les messages reçus viennent d'un autre joueur : on ne leur fait jamais confiance
// aveuglément (le jeu vérifie leur contenu avant de s'en servir).

import Peer from 'peerjs';

// Le numéro change quand les règles du combat changent : deux versions différentes
// du jeu ne peuvent pas se rencontrer (elles ne se comprendraient pas).
const PREFIX = 'politobrawl-salon-v3-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans lettres ambiguës (O/0, I/1, L)

function randomCode() {
  let code = '';
  for (let i = 0; i < 5; i++) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return code;
}

// Messages d'erreur compréhensibles
function explain(err) {
  switch (err?.type) {
    case 'peer-unavailable':
      return 'Salon introuvable. Vérifie le code, ou rechargez le jeu tous les deux pour avoir la même version.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'Impossible de joindre le service de connexion. Vérifie ta connexion internet.';
    case 'browser-incompatible':
      return 'Ce navigateur ne permet pas le jeu en ligne.';
    default:
      return 'La connexion a échoué. Réessaie.';
  }
}

export function normalizeCode(text) {
  return String(text || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5);
}

export function createOnline({ onConnected, onMessage, onDisconnected, onError }) {
  let peer = null;
  let conn = null;
  let role = null; // 'host' (hôte) ou 'guest' (invité)

  function useConnection(c) {
    conn = c;
    c.on('open', () => onConnected(role));
    c.on('data', (data) => onMessage(data));
    c.on('close', () => {
      if (conn === c) {
        conn = null;
        onDisconnected();
      }
    });
    c.on('error', () => {
      if (conn === c) onError('La connexion avec l’autre joueur a été coupée.');
    });
  }

  function close() {
    const c = conn;
    conn = null;
    try {
      c?.close();
    } catch {
      // déjà fermée
    }
    try {
      peer?.destroy();
    } catch {
      // déjà détruit
    }
    peer = null;
    role = null;
  }

  return {
    get role() {
      return role;
    },
    get connected() {
      return !!conn?.open;
    },

    // Crée un salon. Renvoie (via une promesse) le code à partager.
    host() {
      close();
      role = 'host';
      return new Promise((resolve, reject) => {
        const attempt = (triesLeft) => {
          const code = randomCode();
          peer = new Peer(PREFIX + code, { debug: 0 });
          peer.on('open', () => resolve(code));
          peer.on('connection', (c) => {
            if (conn) {
              c.on('open', () => c.close()); // salon déjà complet
              return;
            }
            useConnection(c);
          });
          peer.on('error', (err) => {
            // Code déjà pris par quelqu'un d'autre : on en tire un autre
            if (err.type === 'unavailable-id' && triesLeft > 0) {
              peer.destroy();
              attempt(triesLeft - 1);
            } else if (!conn) {
              reject(new Error(explain(err)));
            } else {
              onError(explain(err));
            }
          });
        };
        attempt(3);
      });
    },

    // Rejoint le salon d'un ami avec son code.
    join(code) {
      close();
      role = 'guest';
      return new Promise((resolve, reject) => {
        peer = new Peer({ debug: 0 });
        let settled = false;
        peer.on('open', () => {
          const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
          useConnection(c);
          c.on('open', () => {
            settled = true;
            resolve();
          });
        });
        peer.on('error', (err) => {
          if (!settled) reject(new Error(explain(err)));
          else onError(explain(err));
        });
        // Pas de réponse au bout de 15 s : on abandonne.
        setTimeout(() => {
          if (!settled) reject(new Error('Pas de réponse du salon. Vérifie le code.'));
        }, 15000);
      });
    },

    send(message) {
      if (conn?.open) conn.send(message);
    },

    close,
  };
}
