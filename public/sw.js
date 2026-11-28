// « Service worker » : un petit programme que le navigateur garde en mémoire pour
// que le jeu se lance même sans connexion (une fois qu'il a été ouvert une fois).
//
// Stratégie :
//   - la page elle-même : on essaie d'abord internet (pour avoir la dernière version),
//     sinon on prend la copie gardée en mémoire
//   - les autres fichiers (code, icônes) : copie en mémoire d'abord (plus rapide)
// Le mode en ligne (PeerJS) a besoin d'internet : on ne touche pas aux autres sites.

const CACHE = 'politobrawl-v1';

self.addEventListener('install', (event) => {
  // Fichiers de base, gardés dès l'installation
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  // On supprime les anciennes versions
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // La page : internet d'abord
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./', copy));
          return response;
        })
        .catch(() => caches.match('./')),
    );
    return;
  }

  // Le reste : mémoire d'abord, sinon internet (et on garde une copie)
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
