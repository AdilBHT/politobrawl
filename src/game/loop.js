// Boucle de jeu à pas fixe.
// La logique du jeu avance toujours par petits pas de 1/60 s, quelle que soit
// la vitesse de l'écran (30, 60, 120 ou 144 images/s). L'affichage, lui,
// dessine aussi souvent que possible et « interpole » entre deux pas pour
// que le mouvement reste parfaitement fluide.

export const STEP = 1 / 60;

export function startLoop({ update, render }) {
  let last = performance.now();
  let accumulator = 0;

  function frame(now) {
    // Si l'onglet a été mis en pause, on évite de rattraper des secondes entières.
    const elapsed = Math.min((now - last) / 1000, 0.25);
    last = now;
    accumulator += elapsed;

    while (accumulator >= STEP) {
      update(STEP);
      accumulator -= STEP;
    }

    // alpha = où on en est entre le dernier pas et le suivant (0 à 1)
    render(accumulator / STEP);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
