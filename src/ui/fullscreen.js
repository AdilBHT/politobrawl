// Bouton plein écran pour téléphone : cache la barre d'adresse du navigateur
// et bloque l'écran en mode paysage (marche sur Android ; l'iPhone ne le permet pas).

export function setupFullscreen() {
  const button = document.getElementById('fullscreen');
  const root = document.documentElement;
  if (!document.fullscreenEnabled || !root.requestFullscreen) return;

  document.body.classList.add('can-fullscreen');

  button.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await root.requestFullscreen({ navigationUI: 'hide' });
        await screen.orientation?.lock?.('landscape');
      }
    } catch {
      // Certains navigateurs refusent : ce n'est pas grave, le jeu marche quand même.
    }
  });

  // On cache le bouton une fois en plein écran.
  document.addEventListener('fullscreenchange', () => {
    button.style.visibility = document.fullscreenElement ? 'hidden' : '';
  });
}
