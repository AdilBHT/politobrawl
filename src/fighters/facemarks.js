// Rides et sourcils des persos (têtes de carnaval), réglés à l'œil d'après les photos.
// Ce n'est pas mesuré : l'outil de mesure ne voit ni les rides ni la forme des sourcils.
// Même échelle pour tout le monde, et même exagération (celle de la caricature).
//
//   lines : force des rides, 0 = aucune, 1 = bien marquée
//           (forehead front, frown rides du lion, crow pattes d'oie, bags poches,
//            folds plis nez-bouche, marionette sous la bouche, dimples fossettes)
//   brows : forme des sourcils (voir DEFAULT_BROWS dans src/render/faceMarks.js)
//   glasses : forme des lunettes (voir src/render/glasses.js)

export const FACEMARKS = {
  // Sourcils clairs, plutôt droits et bas ; rides du lion et plis nez-bouche.
  macron: {
    lines: { forehead: 0.3, frown: 0.5, crow: 0.3, bags: 0.3, folds: 0.5 },
    brows: { color: 0x6b4f3c, thick: 0.9, arch: 0.35, peak: 0.7, tilt: 0.15, bushy: 0.2 },
  },
  // Sourcils fins et très arqués, plus foncés que les cheveux.
  lepen: {
    lines: { crow: 0.4, bags: 0.35, folds: 0.55, marionette: 0.25 },
    brows: { color: 0x94714c, thick: 0.6, arch: 1, peak: 0.62, length: 1.05, taper: 0.85 },
  },
  // Sourcils gris, broussailleux, qui tombent vers l'extérieur.
  melenchon: {
    lines: { forehead: 0.35, crow: 0.65, bags: 0.7, folds: 0.7, marionette: 0.5 },
    brows: { color: 0x8d8580, thick: 1.15, arch: 0.45, peak: 0.4, tilt: -0.5, bushy: 0.7, taper: 0.5 },
    // Monture fine en métal, rectangulaire
    glasses: { shape: 'rect', width: 0.074, height: 0.052, thick: 0.0035, color: 0x6f6a68 },
  },
  // Visage lisse, fossettes ; sourcils longs, droits et foncés.
  bardella: {
    lines: { folds: 0.15, dimples: 0.55 },
    brows: { color: 0x4a382e, thick: 1.05, length: 1.15, arch: 0.25, peak: 0.7, taper: 0.6 },
  },
  // Visage lisse ; sourcils épais, foncés, bien dessinés.
  attal: {
    lines: { folds: 0.12 },
    brows: { color: 0x2b1d17, thick: 1.3, length: 1.1, arch: 0.65, peak: 0.6, taper: 0.85 },
  },
  // Front très plissé, rides du lion profondes ; sourcils gris-brun.
  retailleau: {
    lines: { forehead: 0.75, frown: 0.7, crow: 0.5, bags: 0.6, folds: 0.7, marionette: 0.5 },
    brows: { color: 0x4f433b, thick: 1.2, arch: 0.6, peak: 0.45, tilt: -0.2, bushy: 0.4 },
    // Monture ronde, noire, bien visible
    glasses: { shape: 'round', width: 0.07, height: 0.068, thick: 0.0065, color: 0x141214 },
  },
  // Sourcils épais et foncés (bien plus que les cheveux), bas et droits.
  glucksmann: {
    lines: { forehead: 0.4, frown: 0.25, crow: 0.35, bags: 0.35, folds: 0.45 },
    brows: { color: 0x3a2f29, thick: 1.25, length: 1.1, arch: 0.4, peak: 0.55, tilt: -0.15, bushy: 0.3 },
  },
  // Sourcils bruns, arqués ; légère ride entre les sourcils.
  tondelier: {
    lines: { frown: 0.2, bags: 0.15, folds: 0.25 },
    brows: { color: 0x3b261b, thick: 0.8, arch: 0.7, peak: 0.65, taper: 0.8 },
  },
};
