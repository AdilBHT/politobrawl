// Boucle de jeu à pas fixe.
// La logique du jeu avance toujours par petits pas de 1/60 s, quelle que soit
// la vitesse de l'écran (30, 60, 120 ou 144 images/s). L'affichage, lui,
// dessine aussi souvent que possible et « interpole » entre deux pas pour
// que le mouvement reste parfaitement fluide.
//
// Quand l'onglet est caché (on passe à une autre appli), le navigateur arrête
// d'afficher le jeu. Une petite « horloge de secours » (un Web Worker, que le
// navigateur ne met pas en pause) continue alors de faire avancer la logique :
// indispensable en ligne, sinon le combat se figerait chez l'adversaire.

export const STEP = 1 / 60;

function createBackgroundTicker(onTick) {
  try {
    const code = 'setInterval(function () { postMessage(0); }, 16);';
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = onTick;
    return worker;
  } catch {
    return null; // pas de Worker disponible : tant pis, le jeu se mettra en pause
  }
}

// timeScale : vitesse du jeu (1 = normale, 0,5 = deux fois plus lent). Le ralenti reste fluide,
// car l'affichage continue d'interpoler entre deux pas.
export function startLoop({ update, render, runWhenHidden = () => false, timeScale = () => 1 }) {
  let last = performance.now();
  let accumulator = 0;
  let lastFrame = performance.now(); // dernière image affichée

  function advance(now, maxElapsed) {
    const elapsed = Math.min((now - last) / 1000, maxElapsed);
    last = now;
    accumulator += elapsed * timeScale();
    while (accumulator >= STEP) {
      update(STEP);
      accumulator -= STEP;
    }
  }

  function frame(now) {
    lastFrame = performance.now();
    if (!document.hidden) {
      // Si l'onglet a été mis en pause longtemps, on évite de rattraper des secondes entières.
      advance(now, 0.25);
      // alpha = où on en est entre le dernier pas et le suivant (0 à 1)
      render(accumulator / STEP);
    }
    requestAnimationFrame(frame);
  }

  // Onglet caché, ou affichage arrêté par le navigateur depuis plus de 0,1 s :
  // on continue la logique (sans afficher), au rythme réel — seulement si le jeu
  // le demande (en ligne). Sinon on repart de zéro au retour.
  createBackgroundTicker(() => {
    const now = performance.now();
    const stalled = document.hidden || now - lastFrame > 100;
    if (!stalled) return;
    if (runWhenHidden()) advance(now, 1);
    else last = now;
  });

  requestAnimationFrame(frame);
}
